import { beforeAll, describe, expect, it } from "vitest";
import { migrateAndSeed, setupTestDatabase } from "./setup-db";

setupTestDatabase("features");

let m: Awaited<ReturnType<typeof migrateAndSeed>> & {
  store: typeof import("@/lib/store");
  messaging: typeof import("@/lib/messaging");
  reminders: typeof import("@/lib/reminders");
  voice: typeof import("@/lib/voice");
  ai: typeof import("@/lib/ai");
  settings: typeof import("@/lib/settings");
  tools: typeof import("@/lib/ai/tools");
};

beforeAll(async () => {
  const base = await migrateAndSeed();
  m = {
    ...base,
    store: await import("@/lib/store"),
    messaging: await import("@/lib/messaging"),
    reminders: await import("@/lib/reminders"),
    voice: await import("@/lib/voice"),
    ai: await import("@/lib/ai"),
    settings: await import("@/lib/settings"),
    tools: await import("@/lib/ai/tools"),
  };
});

const HOUR = 3600_000;

/** A customer who wrote at `wroteAt` and got a quote at `quotedAt`. */
async function quotedChat(phone: string, text: string, wroteAt: number, quotedAt: number) {
  const { eq } = await import("drizzle-orm");
  const { conversation, customer } = await m.store.getOrCreateConversation(phone, "simulator", "Mona Adel");
  await m.messaging.recordIncoming(conversation.id, text);
  const ctx = { conversation, customer, store: await m.settings.getSettings("store"), photos: [], handoff: null, createdOrders: [] };
  await m.tools.makeExecutor(ctx)("quote_order", { items: [{ sku: "A-BELT", size: "90", quantity: 1 }] });
  const conv = await m.db.query.conversations.findFirst({ where: eq(m.schema.conversations.id, conversation.id) });
  await m.db
    .update(m.schema.conversations)
    .set({ lastCustomerMessageAt: new Date(wroteAt), draft: { ...conv!.draft!, quotedAt } })
    .where(eq(m.schema.conversations.id, conversation.id));
  return conversation.id;
}

async function messagesOf(conversationId: number) {
  const { eq, asc } = await import("drizzle-orm");
  return m.db.query.messages.findMany({ where: eq(m.schema.messages.conversationId, conversationId), orderBy: asc(m.schema.messages.id) });
}

describe("unfinished-basket reminders", () => {
  it("sends one reminder in the customer's language after the delay, then never again", async () => {
    const now = Date.now();
    const id = await quotedChat("201700000001", "عايز حزام 90", now - 4 * HOUR - 60_000, now - 4 * HOUR);
    expect(await m.reminders.sendDueReminders(now)).toBe(1);
    const msgs = await messagesOf(id);
    const reminder = msgs.find((x) => x.kind === "reminder")!;
    expect(reminder.role).toBe("ai");
    expect(reminder.body).toContain("Leather Belt (90)");
    expect(reminder.body).toContain("أكد");
    expect(msgs.some((x) => x.role === "system" && x.body.includes("note.reminder"))).toBe(true);
    expect(await m.reminders.sendDueReminders(now + HOUR)).toBe(0);
  });

  it("waits until the delay has passed", async () => {
    const now = Date.now();
    await quotedChat("201700000002", "belt please", now - HOUR, now - HOUR + 60_000);
    expect(await m.reminders.sendDueReminders(now)).toBe(0);
  });

  it("skips customers who already answered after the quote", async () => {
    const now = Date.now();
    await quotedChat("201700000003", "belt please", now - 3 * HOUR, now - 5 * HOUR);
    expect(await m.reminders.sendDueReminders(now)).toBe(0);
  });

  it("skips chats where WhatsApp's 24-hour window is almost over", async () => {
    const now = Date.now();
    await quotedChat("201700000004", "belt please", now - 23.8 * HOUR, now - 23.7 * HOUR);
    expect(await m.reminders.sendDueReminders(now)).toBe(0);
  });

  it("does nothing when reminders are switched off", async () => {
    const now = Date.now();
    await quotedChat("201700000005", "belt please", now - 5 * HOUR - 60_000, now - 5 * HOUR);
    const ai = await m.settings.getSettings("ai");
    await m.settings.saveSettings("ai", { ...ai, reminders: { enabled: false, delayHours: 3 } });
    expect(await m.reminders.sendDueReminders(now)).toBe(0);
    await m.settings.saveSettings("ai", { ...ai, reminders: { enabled: true, delayHours: 3 } });
    expect(await m.reminders.sendDueReminders(now)).toBe(1);
  });

  it("writes English reminders for English customers", () => {
    const text = m.reminders.reminderText(
      { items: [{ sku: "X", name: "Silk Scarf", size: null, color: null, quantity: 2 }], total: "$70", quotedAt: 0 },
      "James Brown",
      "en",
    );
    expect(text).toMatch(/^Hi James 👋/);
    expect(text).toContain("2 × Silk Scarf");
    expect(text).toContain("*$70*");
  });
});

describe("voice notes", () => {
  it("transcribes with a provider that can listen and shows the transcript to the assistant", async () => {
    await m.settings.setSecrets({ geminiKey: "test-gemini" });
    const heard: { mimeType: string; size: number }[] = [];
    m.ai.providers.gemini = {
      ...m.ai.providers.gemini,
      async transcribe({ audio, mimeType }) {
        heard.push({ mimeType, size: audio.length });
        return "عايز فستان أسود مقاس M";
      },
    };
    const { conversation } = await m.store.getOrCreateConversation("201700000010", "simulator", "Voice");
    const msg = await m.messaging.recordIncoming(conversation.id, "", undefined, { kind: "voice" });
    const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4000)]);
    await m.voice.processVoiceNote({ messageId: msg!.id, conversationId: conversation.id, audio: wav, mimeType: "audio/wav" });

    const msgs = await messagesOf(conversation.id);
    expect(heard).toEqual([{ mimeType: "audio/wav", size: wav.length }]);
    expect(msgs[0].body).toBe("عايز فستان أسود مقاس M");
    expect(msgs[0].audioUrl).toMatch(/^\/uploads\/[0-9a-f-]{36}\.wav$/);
    const { eq } = await import("drizzle-orm");
    const conv = await m.db.query.conversations.findFirst({ where: eq(m.schema.conversations.id, conversation.id) });
    expect(conv!.lastMessagePreview).toBe("🎤 عايز فستان أسود مقاس M");
  });

  it("uses the backup model when the main one is over its limit", async () => {
    const { ProviderError } = await import("@/lib/ai/types");
    const ai = await m.settings.getSettings("ai");
    await m.settings.saveSettings("ai", { ...ai, provider: "gemini", models: { ...ai.models, gemini: "main-model" }, backupModels: { ...ai.backupModels, gemini: "backup-model" } });
    const tried: string[] = [];
    m.ai.providers.gemini = {
      ...m.ai.providers.gemini,
      async transcribe({ model }) {
        tried.push(model);
        if (model === "main-model") throw new ProviderError("limit", "rate_limit");
        return "hello from the backup";
      },
    };
    const { conversation } = await m.store.getOrCreateConversation("201700000012", "simulator", "Voice 3");
    const msg = await m.messaging.recordIncoming(conversation.id, "", undefined, { kind: "voice" });
    // Before processing there is no recording link: the dashboard shows "in progress", not "failed"
    expect(msg!.audioUrl).toBeNull();
    await m.voice.processVoiceNote({ messageId: msg!.id, conversationId: conversation.id, audio: Buffer.alloc(3000), mimeType: "audio/ogg" });
    const msgs = await messagesOf(conversation.id);
    expect(tried).toEqual(["main-model", "backup-model"]);
    expect(msgs[0].body).toBe("hello from the backup");
    expect(msgs[0].audioUrl).toMatch(/\.ogg$/);
    await m.settings.saveSettings("ai", ai);
  });

  it("leaves a team note when the voice note can't be transcribed", async () => {
    const { ProviderError } = await import("@/lib/ai/types");
    m.ai.providers.gemini = {
      ...m.ai.providers.gemini,
      async transcribe() {
        throw new ProviderError("quota", "rate_limit");
      },
    };
    const { conversation } = await m.store.getOrCreateConversation("201700000011", "simulator", "Voice 2");
    const msg = await m.messaging.recordIncoming(conversation.id, "", undefined, { kind: "voice" });
    await m.voice.processVoiceNote({ messageId: msg!.id, conversationId: conversation.id, audio: Buffer.alloc(3000), mimeType: "audio/ogg" });
    const msgs = await messagesOf(conversation.id);
    expect(msgs[0].body).toBe("");
    expect(msgs.some((x) => x.role === "system" && x.body.includes("note.voiceFailed"))).toBe(true);
  });
});

describe("translations", () => {
  it("has every English sentence in Arabic, and notes render in both languages", async () => {
    const { en } = await import("@/lib/i18n/en");
    const { ar } = await import("@/lib/i18n/ar");
    const { noteText, translator, timeAgo } = await import("@/lib/i18n/core");
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
    for (const [k, v] of Object.entries(ar)) expect(v.length, k).toBeGreaterThan(0);

    const body = JSON.stringify({ k: "note.orderStatus", p: { name: "Mariam", n: 1016, s: "confirmed" } });
    expect(noteText(body, translator("en"))).toBe("Mariam marked order #1016 as Confirmed.");
    expect(noteText(body, translator("ar"))).toBe("غيّر Mariam حالة الطلب #1016 إلى مؤكد.");
    expect(noteText("plain old note", translator("ar"))).toBe("plain old note");
    expect(timeAgo(Date.now() - 5 * 60_000, "ar")).toMatch(/5/);
  });

  it("formats times in the shop's time zone, whatever the server's zone is", async () => {
    const { formatTime, tzOffsetMinutes } = await import("@/lib/i18n/core");
    const at = Date.UTC(2026, 11, 9, 21, 30); // 21:30 UTC on 9 Dec
    expect(tzOffsetMinutes("UTC", at)).toBe(0);
    expect(tzOffsetMinutes("Asia/Riyadh", at)).toBe(180);
    expect(tzOffsetMinutes("Asia/Kolkata", at)).toBe(330);
    expect(tzOffsetMinutes("Not/AZone", at)).toBe(0);
    expect(formatTime(at, "en", "Asia/Riyadh")).toBe("00:30");
    expect(formatTime(at, "en", "UTC")).toBe("21:30");
    expect(formatTime(at, "en", "bad zone")).toMatch(/\d\d:\d\d/); // falls back instead of crashing
  });
});

describe("orders export", () => {
  it("stops customer-written text from running as a spreadsheet formula", async () => {
    const { csvSafe } = await import("@/lib/format");
    expect(csvSafe('=HYPERLINK("http://x","click")')).toBe(`'=HYPERLINK("http://x","click")`);
    expect(csvSafe("+20 street")).toBe("'+20 street");
    expect(csvSafe("-1")).toBe("'-1");
    expect(csvSafe("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvSafe("مريم فوزي")).toBe("مريم فوزي");
    expect(csvSafe("12 Tahrir St.")).toBe("12 Tahrir St.");
    expect(csvSafe(null)).toBe("");
  });
});

describe("sign-in limit", () => {
  it("blocks after 10 wrong tries, but successful sign-ins never count", async () => {
    const { underLimit, record } = await import("@/lib/rate-limit");
    const key = `login:test-${Date.now()}`;
    for (let i = 0; i < 50; i++) expect(underLimit(key, 10, 600_000)).toBe(true); // checking alone counts nothing
    for (let i = 0; i < 9; i++) record(key);
    expect(underLimit(key, 10, 600_000)).toBe(true);
    record(key);
    expect(underLimit(key, 10, 600_000)).toBe(false);
    expect(underLimit(`${key}-other`, 10, 600_000)).toBe(true);
  });
});
