import { beforeAll, describe, expect, it } from "vitest";
import type { Provider, RunInput } from "@/lib/ai/types";
import { migrateAndSeed, setupTestDatabase } from "./setup-db";

setupTestDatabase("agent");

/** A fake AI that runs a fixed script of tool calls, like a real model would. */
function scripted(steps: ((input: RunInput) => Promise<string>)[]): Provider & { inputs: RunInput[] } {
  const inputs: RunInput[] = [];
  let turn = 0;
  return {
    inputs,
    async run(input) {
      inputs.push(input);
      const text = await steps[Math.min(turn++, steps.length - 1)](input);
      return { text, inputTokens: 100, outputTokens: 20, toolCalls: [] };
    },
    async listModels() {
      return [];
    },
  };
}

let ctx: Awaited<ReturnType<typeof migrateAndSeed>> & {
  agent: typeof import("@/lib/agent");
  ai: typeof import("@/lib/ai");
  store: typeof import("@/lib/store");
  messaging: typeof import("@/lib/messaging");
  settings: typeof import("@/lib/settings");
};

beforeAll(async () => {
  const base = await migrateAndSeed();
  ctx = {
    ...base,
    agent: await import("@/lib/agent"),
    ai: await import("@/lib/ai"),
    store: await import("@/lib/store"),
    messaging: await import("@/lib/messaging"),
    settings: await import("@/lib/settings"),
  };
  await ctx.settings.setSecrets({ anthropicKey: "sk-test-key" });
});

async function say(phone: string, text: string) {
  const { conversation } = await ctx.store.getOrCreateConversation(phone, "simulator", "Test");
  await ctx.messaging.recordIncoming(conversation.id, text);
  await ctx.agent.replyToCustomer(conversation.id);
  const { eq, asc } = await import("drizzle-orm");
  const msgs = await ctx.db.query.messages.findMany({
    where: eq(ctx.schema.messages.conversationId, conversation.id),
    orderBy: asc(ctx.schema.messages.id),
  });
  const conv = await ctx.db.query.conversations.findFirst({ where: eq(ctx.schema.conversations.id, conversation.id) });
  return { msgs, conv: conv! };
}

describe("assistant conversation flow", () => {
  it("searches, sends photos and replies; then orders after confirmation", async () => {
    const fake = scripted([
      async (i) => {
        const found = JSON.parse(await i.execute("search_products", { query: "evening dress" }));
        await i.execute("send_product_photos", { skus: [found.results[0].sku] });
        return `We have the ${found.results[0].name} for ${found.results[0].price}. Which size?`;
      },
      async (i) => {
        const out = JSON.parse(
          await i.execute("create_order", {
            items: [{ sku: "W-DRESS", size: "M", color: "Black", quantity: 1 }],
            customer_name: "Mona Adel",
            address: "15 Fouad St",
            city: "Alexandria",
          }),
        );
        return `Done! Order #${out.order_number}`;
      },
    ]);
    ctx.ai.providers.claude = fake;

    const first = await say("201555000001", "عندكم فستان سهرة؟");
    const roles = first.msgs.map((m) => m.role);
    expect(roles).toEqual(["customer", "ai", "ai"]); // photo, then text
    expect(first.msgs[1].imageUrl).toContain("satin-wrap-dress");
    expect(first.msgs[2].body).toContain("$89");
    // The model received the system prompt with store facts and the customer's message
    expect(fake.inputs[0].system).toContain("WEARSO");
    expect(fake.inputs[0].history.at(-1)).toEqual({ role: "user", text: "عندكم فستان سهرة؟" });

    const second = await say("201555000001", "M, Mona Adel, 15 Fouad St, Alexandria. Confirm");
    expect(second.msgs.at(-2)!.body).toContain("Order #1001");
    expect(second.msgs.at(-1)!.role).toBe("system");
    // History given to the model alternates correctly and includes earlier replies
    expect(fake.inputs[1].history.map((h) => h.role)).toEqual(["user", "assistant", "user"]);
  });

  it("blocks a made-up order confirmation and makes the AI really place the order", async () => {
    let call = 0;
    const fake = scripted([
      async (i) => {
        await i.execute("quote_order", { items: [{ sku: "A-BELT", size: "90", quantity: 1 }] });
        return "Total $42. Shall I confirm?";
      },
      async () => {
        call++;
        return "تم تأكيد طلبك بنجاح! رقم الطلب: #1010"; // invented, no tool call
      },
      async (i) => {
        call++;
        expect(i.context).toContain("CORRECTION");
        expect(i.context).toContain("NOT ordered yet"); // the quoted basket is shown to the model
        const out = JSON.parse(
          await i.execute("create_order", { items: [{ sku: "A-BELT", size: "90", quantity: 1 }], customer_name: "Sara", address: "2 Nile St, floor 3", city: "Cairo" }),
        );
        return `تم ✅ رقم طلبك #${out.order_number}`;
      },
    ]);
    ctx.ai.providers.claude = fake;
    await say("201555000006", "I want the belt in 90");
    const r = await say("201555000006", "أكد");
    expect(call).toBe(2);
    const replies = r.msgs.filter((m) => m.role === "ai").map((m) => m.body);
    expect(replies.some((b) => b.includes("#1010"))).toBe(false);
    expect(replies.at(-1)).toMatch(/#10\d\d/);
    expect(r.conv.mode).toBe("ai");
  });

  it("hands off instead of sending a made-up order if the AI insists", async () => {
    ctx.ai.providers.claude = scripted([
      async (i) => {
        await i.execute("quote_order", { items: [{ sku: "A-BELT", size: "95", quantity: 1 }] });
        return "Total $42. Confirm?";
      },
      async () => "Your order #9999 has been placed!",
    ]);
    await say("201555000007", "belt 95 please");
    const r = await say("201555000007", "yes");
    // Nothing the customer sees mentions the invented order (the team note may name it)
    expect(r.msgs.some((m) => m.role !== "system" && m.body.includes("#9999"))).toBe(false);
    expect(r.conv.mode).toBe("human");
    expect(r.msgs.some((m) => m.role === "system" && /blocked/.test(m.body))).toBe(true);
  });

  it("hands the chat to the team and then stays quiet", async () => {
    const fake = scripted([
      async (i) => {
        await i.execute("handoff_to_human", { reason: "Asked for a refund" });
        return "A team member will help you shortly.";
      },
    ]);
    ctx.ai.providers.claude = fake;
    const r = await say("201555000002", "I want a refund");
    expect(r.conv.mode).toBe("human");
    expect(r.conv.handoffReason).toBe("Asked for a refund");

    await say("201555000002", "hello??");
    expect(fake.inputs).toHaveLength(1); // the AI was not called again
  });

  it("switches to the backup model when the main one is over its limit", async () => {
    const { ProviderError } = await import("@/lib/ai/types");
    const used: string[] = [];
    ctx.ai.providers.claude = {
      async run(input) {
        used.push(input.model);
        if (input.model === "claude-opus-5-5") throw new ProviderError("limit", "rate_limit");
        return { text: "Hello from the backup!", inputTokens: 1, outputTokens: 1, toolCalls: [] };
      },
      async listModels() {
        return [];
      },
    };
    const r = await say("201555000008", "Hi");
    expect(used).toEqual(["claude-opus-5-5", "claude-sonnet-5-5"]);
    expect(r.conv.mode).toBe("ai");
    expect(r.msgs.at(-1)!.body).toBe("Hello from the backup!");
    expect(r.msgs.some((m) => m.role === "system" && m.body.includes('"note.backup"'))).toBe(true);
  });

  it("falls back politely and hands off when the AI fails", async () => {
    const { ProviderError } = await import("@/lib/ai/types");
    ctx.ai.providers.claude = {
      async run() {
        throw new ProviderError("The Claude API key is invalid.", "auth");
      },
      async listModels() {
        return [];
      },
    };
    const r = await say("201555000003", "Hi");
    expect(r.conv.mode).toBe("human");
    expect(r.msgs.some((m) => m.role === "ai" && /team will reply/.test(m.body))).toBe(true);
    expect(r.msgs.some((m) => m.role === "system" && /invalid/.test(m.body))).toBe(true);
    const run = await ctx.db.query.aiRuns.findFirst({ orderBy: (t, { desc }) => desc(t.id) });
    expect(run!.error).toMatch(/invalid/);
  });

  it("answers in Arabic when the AI is down and the customer wrote Arabic", async () => {
    const r = await say("201555000004", "مرحبا");
    expect(r.msgs.find((m) => m.role === "ai")!.body).toMatch(/شكرًا/);
  });

  it("does not answer when the assistant is switched off", async () => {
    const fake = scripted([async () => "should not be sent"]);
    ctx.ai.providers.claude = fake;
    const ai = await ctx.settings.getSettings("ai");
    await ctx.settings.saveSettings("ai", { ...ai, enabled: false });
    const r = await say("201555000005", "Hi");
    expect(fake.inputs).toHaveLength(0);
    expect(r.msgs.map((m) => m.role)).toEqual(["customer"]);
    expect(r.conv.unread).toBe(1);
    await ctx.settings.saveSettings("ai", { ...ai, enabled: true });
  });
});
