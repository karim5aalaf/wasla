import "server-only";
import { and, desc, eq, gt, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { buildContext, buildSystemPrompt } from "./ai/prompt";
import { providerKey, providers } from "./ai";
import { checkReply, toWhatsApp } from "./ai/guard";
import { makeExecutor, toolSpecs, type ToolContext } from "./ai/tools";
import { ProviderError, type ChatTurn } from "./ai/types";
import { addSystemNote, deliver } from "./messaging";
import { note } from "./notes";
import { getSecret, getSettings } from "./settings";
import { VOICE_UNREADABLE } from "./voice";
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
    if (m.kind === "voice") text = text ? `[Voice note] ${text}` : m.audioUrl ? VOICE_UNREADABLE : "[The customer sent a voice note that is still being processed]";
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
  let model = ai.models[ai.provider];
  const backup = ai.backupModels[ai.provider]?.trim();

  const handOff = async (reason: string, note: string) => {
    await db
      .update(schema.conversations)
      .set({ mode: "human", handoffReason: reason, handoffAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.conversations.id, conversationId));
    await addSystemNote(conversationId, note);
    await deliver({ ...conversation, mode: "human" }, customer.phone, "ai", { text: FALLBACK_REPLY[lang] });
  };

  if (!apiKey) {
    await handOff("AI not configured", note("note.noKey", { p: ai.provider }));
    return;
  }

  const ctx: ToolContext = { conversation, customer, store, photos: [], handoff: null, createdOrders: [] };
  const [knowledge, categories] = await Promise.all([
    db.query.knowledge.findMany({ where: eq(schema.knowledge.active, true), orderBy: schema.knowledge.id }),
    listCategories(),
  ]);

  const system = buildSystemPrompt({ store, ai, knowledge, categories });
  const hadPendingBasket = !!conversation.draft;
  let started = Date.now();
  const call = (correction?: string) =>
    providers[ai.provider].run({
      apiKey,
      model,
      system,
      context: buildContext({ customer, store, channel: conversation.channel, draft: conversation.draft }) + (correction ? `\n\n${correction}` : ""),
      history: turns,
      tools: toolSpecs,
      execute: makeExecutor(ctx),
    });
  const attempt = async (correction?: string) => {
    started = Date.now();
    let result;
    try {
      result = await call(correction);
    } catch (err) {
      // Main model busy or over its limit: switch to the backup model once
      const transient = err instanceof ProviderError && (err.kind === "rate_limit" || err.kind === "unavailable");
      if (!transient || !backup || backup === model) throw err;
      await db.insert(schema.aiRuns).values({ conversationId, provider: ai.provider, model, latencyMs: Date.now() - started, error: err.message });
      await addSystemNote(conversationId, note("note.backup", { model, e: err.message, backup }));
      model = backup;
      started = Date.now();
      result = await call(correction);
    }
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
    return result;
  };
  const verdict = async (text: string) => {
    const known = await db.query.orders.findMany({ where: eq(schema.orders.customerId, customer.id), columns: { number: true } });
    return checkReply({ text, createdOrders: ctx.createdOrders, knownOrderNumbers: known.map((o) => o.number), hadPendingBasket });
  };

  try {
    let result = await attempt();
    if (result.refused) {
      await handOff("AI declined to answer", note("note.declined"));
      return;
    }

    // Never let the assistant claim an order that wasn't created
    let check = await verdict(result.text);
    if (!check.ok) {
      result = await attempt(
        `# CORRECTION\nYour previous draft reply ${check.reason}. No order exists unless create_order succeeds. If the customer has clearly confirmed the basket, call create_order now and only use the number it returns. If they haven't confirmed, ask them to confirm instead of saying the order is placed.`,
      );
      check = result.refused ? { ok: false, reason: "declined" } : await verdict(result.text);
      if (!check.ok) {
        await handOff("AI reply blocked", note("note.blocked", { r: check.reason }));
        return;
      }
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
    const text = toWhatsApp(result.text) || (ctx.handoff ? FALLBACK_REPLY[lang] : "");
    if (text) await deliver(fresh, customer.phone, "ai", { text });

    for (const n of ctx.createdOrders) await addSystemNote(conversationId, note("note.orderPlaced", { n }));
    if (ctx.handoff) {
      await db
        .update(schema.conversations)
        .set({ mode: "human", handoffReason: ctx.handoff.reason, handoffAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.conversations.id, conversationId));
      await addSystemNote(conversationId, note("note.handed", { r: ctx.handoff.reason }));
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
    await handOff("AI error", note("note.failed", { e: message }));
  }
}
