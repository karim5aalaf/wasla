import { eq } from "drizzle-orm";
import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { replyToCustomer } from "@/lib/agent";
import { apiUser } from "@/lib/auth";
import { normalizePhone } from "@/lib/format";
import { recordIncoming } from "@/lib/messaging";
import { demoAiLimit } from "@/lib/demo-limits";
import { allow } from "@/lib/rate-limit";
import { getOrCreateConversation } from "@/lib/store";

export const maxDuration = 60;

const sendSchema = z.object({
  phone: z.string().min(6).max(20),
  name: z.string().max(60).optional(),
  text: z.string().trim().min(1).max(1000),
});

/** Send a message as a test customer. The assistant answers in the background; the page polls for the reply. */
export async function POST(req: NextRequest) {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const parsed = sendSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid message" }, { status: 400 });
  if (!allow(`sim:${user.id}`, 20, 60_000))
    return Response.json({ error: "Slow down a little: at most 20 messages per minute." }, { status: 429 });
  const limited = await demoAiLimit();
  if (limited) return Response.json({ error: limited }, { status: 429 });

  const phone = normalizePhone(parsed.data.phone);
  if (phone.length < 6) return Response.json({ error: "Invalid phone number" }, { status: 400 });
  const { conversation } = await getOrCreateConversation(phone, "simulator", parsed.data.name?.trim() || undefined);
  const msg = await recordIncoming(conversation.id, parsed.data.text);
  if (msg) after(() => replyToCustomer(conversation.id).catch((e) => console.error("[wasla] reply failed", e)));
  return Response.json({ conversationId: conversation.id, messageId: msg?.id });
}

/** Start the test chat over (keeps the customer's orders). */
export async function DELETE(req: NextRequest) {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const phone = normalizePhone(req.nextUrl.searchParams.get("phone") ?? "");
  const customer = await db.query.customers.findFirst({ where: eq(schema.customers.phone, phone) });
  if (!customer) return Response.json({ ok: true });
  const conv = (await db.query.conversations.findMany({ where: eq(schema.conversations.customerId, customer.id) })).find(
    (c) => c.channel === "simulator",
  );
  if (conv) {
    await db.delete(schema.messages).where(eq(schema.messages.conversationId, conv.id));
    await db
      .update(schema.conversations)
      // A clean start: no old basket, reminder or handoff carries over into the new test chat
      .set({ mode: "ai", status: "open", unread: 0, handoffReason: null, handoffAt: null, draft: null, remindedAt: null, lastMessagePreview: "", updatedAt: new Date() })
      .where(eq(schema.conversations.id, conv.id));
  }
  return Response.json({ ok: true });
}
