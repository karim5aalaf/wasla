import { after, type NextRequest } from "next/server";
import { replyToCustomer } from "@/lib/agent";
import { apiUser } from "@/lib/auth";
import { normalizePhone } from "@/lib/format";
import { recordIncoming } from "@/lib/messaging";
import { demoAiLimit } from "@/lib/demo-limits";
import { allow } from "@/lib/rate-limit";
import { getOrCreateConversation } from "@/lib/store";
import { MAX_AUDIO } from "@/lib/uploads";
import { processVoiceNote } from "@/lib/voice";

export const maxDuration = 60;

/** A voice note recorded in the simulator (WAV from the browser), handled exactly like one from WhatsApp. */
export async function POST(req: NextRequest) {
  const user = await apiUser();
  if (user instanceof Response) return user;
  if (!allow(`sim:${user.id}`, 20, 60_000)) return Response.json({ error: "Slow down a little: at most 20 messages per minute." }, { status: 429 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("audio");
  const phone = normalizePhone(String(form?.get("phone") ?? ""));
  const name = String(form?.get("name") ?? "").trim().slice(0, 60);
  if (!(file instanceof File) || file.size < 1000) return Response.json({ error: "The voice note is empty." }, { status: 400 });
  if (file.size > MAX_AUDIO) return Response.json({ error: "The voice note is too long." }, { status: 400 });
  if (phone.length < 6) return Response.json({ error: "Invalid phone number" }, { status: 400 });

  const limited = await demoAiLimit();
  if (limited) return Response.json({ error: limited }, { status: 429 });

  const audio = Buffer.from(await file.arrayBuffer());
  const { conversation } = await getOrCreateConversation(phone, "simulator", name || undefined);
  const msg = await recordIncoming(conversation.id, "", undefined, { kind: "voice" });
  if (msg)
    after(async () => {
      await processVoiceNote({ messageId: msg.id, conversationId: conversation.id, audio, mimeType: file.type || "audio/wav" });
      await replyToCustomer(conversation.id).catch((e) => console.error("[wasla] reply failed", e));
    });
  return Response.json({ conversationId: conversation.id, messageId: msg?.id });
}
