import "server-only";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DraftBasket } from "@/db/schema";
import { isArabic } from "./format";
import { addSystemNote, deliver } from "./messaging";
import { note } from "./notes";
import { getSettings } from "./settings";
import { WINDOW_MS } from "./whatsapp";

/** Don't send closer than this to the end of WhatsApp's 24-hour window. */
const WINDOW_MARGIN_MS = 30 * 60_000;

export function reminderText(draft: DraftBasket, name: string | null, lang: "ar" | "en"): string {
  const items = draft.items.map((i) => `${i.quantity > 1 ? `${i.quantity} × ` : ""}${i.name}${i.size ? ` (${i.size})` : ""}`).join("، ");
  const first = name?.trim().split(/\s+/)[0];
  if (lang === "ar")
    return `أهلًا${first ? ` ${first}` : ""} 👋 لسه طلبك مستنيك: ${items}\nالإجمالي *${draft.total}*\nتحب أأكده لك؟ رد بـ *أكد* وهنجهزه فورًا، ولو حابب تغيّر أي حاجة قولي 🙏`;
  return `Hi${first ? ` ${first}` : ""} 👋 Your order is still waiting: ${items.replaceAll("، ", ", ")}\nTotal *${draft.total}*\nShall I confirm it for you? Just reply *confirm*, or tell me what you'd like to change 🙏`;
}

/**
 * Send one reminder for each basket that was quoted but not confirmed:
 * the customer has been silent since the quote for `delayHours`, the chat is with the AI,
 * and WhatsApp's 24-hour window is still open. Returns how many were sent.
 */
export async function sendDueReminders(now = Date.now()): Promise<number> {
  const ai = await getSettings("ai");
  if (!ai.enabled || !ai.reminders.enabled) return 0;
  const delay = ai.reminders.delayHours * 3600_000;

  const candidates = await db.query.conversations.findMany({
    where: and(isNotNull(schema.conversations.draft), eq(schema.conversations.mode, "ai"), eq(schema.conversations.status, "open")),
  });
  let sent = 0;
  for (const c of candidates) {
    const draft = c.draft;
    if (!draft) continue;
    if (c.remindedAt && c.remindedAt.getTime() >= draft.quotedAt) continue; // already reminded for this basket
    if (now - draft.quotedAt < delay) continue; // too early
    const lastIn = c.lastCustomerMessageAt?.getTime() ?? 0;
    if (lastIn > draft.quotedAt) continue; // the customer answered after the quote
    if (now - lastIn > WINDOW_MS - WINDOW_MARGIN_MS) continue; // too late for a free-form WhatsApp message

    const customer = await db.query.customers.findFirst({ where: eq(schema.customers.id, c.customerId) });
    if (!customer) continue;
    const lastText = await db.query.messages.findFirst({
      where: and(eq(schema.messages.conversationId, c.id), eq(schema.messages.role, "customer")),
      orderBy: desc(schema.messages.id),
    });
    const lang = lastText && isArabic(lastText.body) ? "ar" : "en";

    // Claim it first so two servers can't both send
    const claimed = await db
      .update(schema.conversations)
      .set({ remindedAt: new Date(now) })
      .where(and(eq(schema.conversations.id, c.id), eq(schema.conversations.updatedAt, c.updatedAt)))
      .returning({ id: schema.conversations.id });
    if (!claimed.length) continue;

    await deliver(c, customer.phone, "ai", { text: reminderText(draft, customer.name, lang), kind: "reminder" });
    await addSystemNote(c.id, note("note.reminder", { total: draft.total }));
    sent++;
  }
  return sent;
}
