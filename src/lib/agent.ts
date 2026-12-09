import "server-only";
import { and, desc, eq, gt, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { buildContext, buildSystemPrompt } from "./ai/prompt";
import { providerKey, providers } from "./ai";
import { makeExecutor, toolSpecs, type ToolContext } from "./ai/tools";
import { ProviderError, type ChatTurn } from "./ai/types";
import { addSystemNote, deliver } from "./messaging";
import { getSecret, getSettings } from "./settings";
import { listCategories } from "./store";

const FALLBACK_REPLY: Record<"ar" | "en", string> = {
  en: "Thanks for your message! A member of our team will reply to you shortly.",
  ar: "شكرًا لرسالتك! حد من فريقنا هيرد عليك في أقرب وقت.",
};

/** One assistant run per conversation at a time; extra messages trigger one follow-up run. */
const running = new Map<number, { again: boolean }>();

export async function replyToCustomer(conversationId: number): Promise<void> {
  const state = running.get(conversationId);
  if (state) {
    state.again = true;
    return;
  }
  const mine = { again: false };
  running.set(conversationId, mine);
  try {
    do {
      mine.again = false;
      await runOnce(conversationId);
    } while (mine.again);
  } finally {
    running.delete(conversationId);
  }
}

async function history(conversationId: number, limit: number): Promise<{ turns: ChatTurn[]; lastId: number }> {
  const rows = await db.query.messages.findMany({
    where: and(eq(schema.messages.conversationId, conversationId), ne(schema.messages.role, "system")),
    orderBy: desc(schema.messages.id),
    limit,
  });
  rows.reverse();
  const turns: ChatTurn[] = [];
  for (const m of rows) {
    const role = m.role === "customer" ? "user" : "assistant";
    let text = m.body.trim();
    if (m.role === "agent") text = `[Team member] ${text}`;
    if (m.imageUrl && m.role !== "customer") text = `[Sent a product photo] ${text}`.trim();
    if (!text) continue;
    const last = turns.at(-1);
    if (last && last.role === role) last.text += `\n${text}`;
    else turns.push({ role, text });
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  return { turns, lastId: rows.at(-1)?.id ?? 0 };
}

async function runOnce(conversationId: number) {
  const conversation = await db.query.conversations.findFirst({ where: eq(schema.conversations.id, conversationId) });
  if (!conversation || conversation.mode !== "ai") return;
  const customer = await db.query.customers.findFirst({ where: eq(schema.customers.id, conversation.customerId) });
  if (!customer) return;
  const [store, ai] = await Promise.all([getSettings("store"), getSettings("ai")]);
  if (!ai.enabled) return;

  const { turns, lastId } = await history(conversationId, ai.historyMessages);
  if (turns.length === 0 || turns.at(-1)!.role !== "user") return; // nothing new to answer

  const lastCustomerText = turns.at(-1)!.text;
  const lang = /[؀-ۿ]/.test(lastCustomerText) ? "ar" : "en";
  const apiKey = await getSecret(providerKey[ai.provider]);
  const model = ai.models[ai.provider];

  const handOff = async (reason: string, note: string) => {
    await db
      .update(schema.conversations)
      .set({ mode: "human", handoffReason: reason, updatedAt: new Date() })
      .where(eq(schema.conversations.id, conversationId));
    await addSystemNote(conversationId, note);
    await deliver({ ...conversation, mode: "human" }, customer.phone, "ai", { text: FALLBACK_REPLY[lang] });
  };

  if (!apiKey) {
    await handOff("AI not configured", `The assistant is off: no API key for ${ai.provider}. Add it in Settings → AI.`);
    return;
  }

  const ctx: ToolContext = { conversation, customer, store, photos: [], handoff: null, createdOrders: [] };
  const [knowledge, categories] = await Promise.all([
    db.query.knowledge.findMany({ where: eq(schema.knowledge.active, true), orderBy: schema.knowledge.id }),
    listCategories(),
  ]);

  const started = Date.now();
  try {
    const result = await providers[ai.provider].run({
      apiKey,
      model,
      system: buildSystemPrompt({ store, ai, knowledge, categories }),
      context: buildContext({ customer, store, channel: conversation.channel }),
      history: turns,
      tools: toolSpecs,
      execute: makeExecutor(ctx),
    });
    await db.insert(schema.aiRuns).values({
      conversationId,
      provider: ai.provider,
      model,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      toolCalls: result.toolCalls,
      latencyMs: Date.now() - started,
      error: result.refused ? "refused" : null,
    });

    if (result.refused) {
      await handOff("AI declined to answer", "The AI declined to answer this message. Please take over.");
      return;
    }

    // If the owner took over while the AI was thinking, don't send anything.
    const fresh = await db.query.conversations.findFirst({ where: eq(schema.conversations.id, conversationId) });
    if (!fresh || fresh.mode !== "ai") return;
    // If a team member replied meanwhile, drop this answer.
    const agentReply = await db.query.messages.findFirst({
      where: and(eq(schema.messages.conversationId, conversationId), gt(schema.messages.id, lastId), eq(schema.messages.role, "agent")),
    });
    if (agentReply) return;

    for (const photo of ctx.photos) await deliver(fresh, customer.phone, "ai", { imageUrl: photo.imageUrl, text: photo.caption });
    const text = result.text || (ctx.handoff ? FALLBACK_REPLY[lang] : "");
    if (text) await deliver(fresh, customer.phone, "ai", { text });

    for (const n of ctx.createdOrders) await addSystemNote(conversationId, `🛒 New order #${n} placed by the assistant.`);
    if (ctx.handoff) {
      await db
        .update(schema.conversations)
        .set({ mode: "human", handoffReason: ctx.handoff.reason, updatedAt: new Date() })
        .where(eq(schema.conversations.id, conversationId));
      await addSystemNote(conversationId, `🙋 Handed to the team: ${ctx.handoff.reason}`);
    }
  } catch (err) {
    const message = err instanceof ProviderError ? err.message : "Unexpected error while generating the reply.";
    if (!(err instanceof ProviderError)) console.error("[wasla] assistant error", err);
    await db.insert(schema.aiRuns).values({
      conversationId,
      provider: ai.provider,
      model,
      latencyMs: Date.now() - started,
      error: message,
    });
    await handOff("AI error", `The assistant failed: ${message}`);
  }
}
