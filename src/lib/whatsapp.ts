import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "./crypto";
import { getSecret, getSettings } from "./settings";

export const WINDOW_MS = 24 * 60 * 60 * 1000;

export interface WhatsAppConfig {
  token: string;
  phoneNumberId: string;
  graphVersion: string;
}

export async function whatsappConfig(): Promise<WhatsAppConfig | null> {
  const s = await getSettings("whatsapp");
  const token = await getSecret("whatsappToken");
  if (!token || !s.phoneNumberId) return null;
  return { token, phoneNumberId: s.phoneNumberId, graphVersion: s.graphVersion || "v23.0" };
}

/** Meta signs each webhook POST with the app secret (header X-Hub-Signature-256). */
export function validSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`;
  return safeEqual(expected, header);
}

export class WhatsAppError extends Error {}

async function call(cfg: WhatsAppConfig, body: Record<string, unknown>): Promise<string | null> {
  const res = await fetch(`https://graph.facebook.com/${cfg.graphVersion}/${cfg.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    messages?: { id: string }[];
    error?: { message?: string; code?: number };
  };
  if (!res.ok) {
    const code = json.error?.code;
    let msg = json.error?.message || `WhatsApp API error ${res.status}`;
    if (code === 131047) msg = "More than 24 hours since the customer's last message: WhatsApp only allows template messages now.";
    if (code === 190) msg = "The WhatsApp access token is invalid or expired.";
    throw new WhatsAppError(msg);
  }
  return json.messages?.[0]?.id ?? null;
}

export function sendText(cfg: WhatsAppConfig, to: string, text: string) {
  return call(cfg, { to, type: "text", text: { body: text.slice(0, 4096), preview_url: false } });
}

export function sendImage(cfg: WhatsAppConfig, to: string, link: string, caption?: string) {
  return call(cfg, { to, type: "image", image: { link, caption: caption?.slice(0, 1024) } });
}

/** Blue ticks + "typing…" while the assistant works. Errors are ignored. */
export async function markReadAndTyping(cfg: WhatsAppConfig, messageId: string) {
  try {
    await fetch(`https://graph.facebook.com/${cfg.graphVersion}/${cfg.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
        typing_indicator: { type: "text" },
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    /* not important */
  }
}

/** Download a media file a customer sent (voice note). Meta gives a short-lived URL that needs the token. */
export async function downloadMedia(cfg: WhatsAppConfig, mediaId: string): Promise<{ bytes: Buffer; mimeType: string }> {
  const metaRes = await fetch(`https://graph.facebook.com/${cfg.graphVersion}/${mediaId}`, {
    headers: { Authorization: `Bearer ${cfg.token}` },
    signal: AbortSignal.timeout(15_000),
  });
  const meta = (await metaRes.json().catch(() => ({}))) as { url?: string; mime_type?: string; file_size?: number; error?: { message?: string } };
  if (!metaRes.ok || !meta.url) throw new WhatsAppError(meta.error?.message || `Could not get media ${mediaId}`);
  if (meta.file_size && meta.file_size > 16 * 1024 * 1024) throw new WhatsAppError("Media file is too large.");
  const fileRes = await fetch(meta.url, { headers: { Authorization: `Bearer ${cfg.token}` }, signal: AbortSignal.timeout(30_000) });
  if (!fileRes.ok) throw new WhatsAppError(`Could not download media (${fileRes.status})`);
  return { bytes: Buffer.from(await fileRes.arrayBuffer()), mimeType: meta.mime_type || fileRes.headers.get("content-type") || "audio/ogg" };
}

/* ---------- Webhook payload parsing ---------- */

export interface IncomingMessage {
  id: string;
  from: string;
  name?: string;
  timestamp: number;
  text: string;
  type: string;
  /** Voice notes and other audio: WhatsApp media id to download */
  audio?: { id: string; mimeType: string };
}

export interface StatusUpdate {
  id: string;
  status: "sent" | "delivered" | "read" | "failed";
  error?: string;
}

interface WebhookBody {
  object?: string;
  entry?: {
    changes?: {
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: {
          id: string;
          from: string;
          timestamp?: string;
          type: string;
          text?: { body?: string };
          button?: { text?: string };
          interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
          image?: { caption?: string };
          location?: { latitude?: number; longitude?: number; name?: string; address?: string };
          audio?: { id?: string; mime_type?: string; voice?: boolean };
        }[];
        statuses?: { id: string; status: string; errors?: { title?: string; message?: string }[] }[];
      };
    }[];
  }[];
}

export function parseWebhook(body: unknown, phoneNumberId?: string) {
  const messages: IncomingMessage[] = [];
  const statuses: StatusUpdate[] = [];
  const b = body as WebhookBody;
  if (b?.object !== "whatsapp_business_account") return { messages, statuses };
  for (const entry of b.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (!v) continue;
      if (phoneNumberId && v.metadata?.phone_number_id && v.metadata.phone_number_id !== phoneNumberId) continue;
      const names = new Map((v.contacts ?? []).map((c) => [c.wa_id, c.profile?.name]));
      for (const m of v.messages ?? []) {
        let text = "";
        switch (m.type) {
          case "text":
            text = m.text?.body ?? "";
            break;
          case "button":
            text = m.button?.text ?? "";
            break;
          case "interactive":
            text = m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "";
            break;
          case "image":
            text = m.image?.caption ? `[Photo] ${m.image.caption}` : "[The customer sent a photo]";
            break;
          case "location":
            text = `[Location] ${[m.location?.name, m.location?.address].filter(Boolean).join(", ") || `${m.location?.latitude}, ${m.location?.longitude}`}`;
            break;
          case "audio":
            text = ""; // filled in with the transcript
            break;
          default:
            text = `[The customer sent a ${m.type} message]`;
        }
        messages.push({
          id: m.id,
          from: m.from,
          name: names.get(m.from) ?? undefined,
          timestamp: Number(m.timestamp ?? 0) * 1000 || Date.now(),
          text,
          type: m.type,
          ...(m.type === "audio" && m.audio?.id ? { audio: { id: m.audio.id, mimeType: m.audio.mime_type || "audio/ogg" } } : {}),
        });
      }
      for (const s of v.statuses ?? []) {
        if (["sent", "delivered", "read", "failed"].includes(s.status))
          statuses.push({
            id: s.id,
            status: s.status as StatusUpdate["status"],
            error: s.errors?.[0]?.message || s.errors?.[0]?.title,
          });
      }
    }
  }
  return { messages, statuses };
}
