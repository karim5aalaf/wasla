import { eq } from "drizzle-orm";
import { after, type NextRequest } from "next/server";
import { db, schema } from "@/db";
import { replyToCustomer } from "@/lib/agent";
import { safeEqual } from "@/lib/crypto";
import { recordIncoming } from "@/lib/messaging";
import { getSecret, getSettings } from "@/lib/settings";
import { getOrCreateConversation } from "@/lib/store";
import { processVoiceNote } from "@/lib/voice";
import { downloadMedia, markReadAndTyping, parseWebhook, validSignature, whatsappConfig } from "@/lib/whatsapp";

export const maxDuration = 60;

/** Meta calls this once when you save the webhook URL. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const { verifyToken } = await getSettings("whatsapp");
  if (p.get("hub.mode") === "subscribe" && verifyToken && safeEqual(p.get("hub.verify_token") ?? "", verifyToken)) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const appSecret = await getSecret("whatsappAppSecret");
  if (!appSecret) return new Response("Webhook not configured: set the WhatsApp App secret", { status: 503 });
  if (!validSignature(raw, req.headers.get("x-hub-signature-256"), appSecret)) {
    return new Response("Invalid signature", { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const { phoneNumberId } = await getSettings("whatsapp");
  const { messages, statuses } = parseWebhook(body, phoneNumberId || undefined);

  for (const s of statuses) {
    await db
      .update(schema.messages)
      .set({ status: s.status, error: s.status === "failed" ? s.error || "Delivery failed" : null })
      .where(eq(schema.messages.waMessageId, s.id));
  }

  const toAnswer = new Set<number>();
  const voices: { messageId: number; conversationId: number; mediaId: string }[] = [];
  const cfg = messages.length ? await whatsappConfig() : null;
  for (const m of messages) {
    if (!m.text && !m.audio) continue;
    const { conversation } = await getOrCreateConversation(m.from, "whatsapp", m.name);
    const saved = await recordIncoming(conversation.id, m.text, m.id, m.audio ? { kind: "voice" } : {});
    if (!saved) continue; // duplicate delivery from Meta
    if (cfg) await markReadAndTyping(cfg, m.id);
    if (m.audio) voices.push({ messageId: saved.id, conversationId: conversation.id, mediaId: m.audio.id });
    toAnswer.add(conversation.id);
  }

  // Work after responding 200, so Meta doesn't retry while we download, transcribe and think.
  if (toAnswer.size) {
    after(async () => {
      // Voice notes first: the assistant should read what the customer said
      for (const v of voices) {
        try {
          if (!cfg) throw new Error("WhatsApp is not connected");
          const media = await downloadMedia(cfg, v.mediaId);
          await processVoiceNote({ messageId: v.messageId, conversationId: v.conversationId, audio: media.bytes, mimeType: media.mimeType });
        } catch (e) {
          console.error("[wasla] voice note download failed", e);
        }
      }
      await Promise.all([...toAnswer].map((id) => replyToCustomer(id).catch((e) => console.error("[wasla] reply failed", e))));
    });
  }
  return Response.json({ ok: true });
}
