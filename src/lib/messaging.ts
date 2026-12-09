import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Conversation, Message, MessageRole } from "@/db/schema";
import { truncate } from "./format";
import { sendImage, sendText, whatsappConfig, WhatsAppError, WINDOW_MS } from "./whatsapp";

export function publicUrl(path: string): string | null {
  if (/^https?:\/\//.test(path)) return path;
  const base = process.env.PUBLIC_URL?.replace(/\/$/, "");
  return base ? `${base}${path.startsWith("/") ? "" : "/"}${path}` : null;
}

async function touchConversation(conversationId: number, preview: string, opts: { fromCustomer?: boolean } = {}) {
  await db
    .update(schema.conversations)
    .set({
      lastMessageAt: new Date(),
      lastMessagePreview: truncate(preview.replace(/\s+/g, " "), 120),
      updatedAt: new Date(),
      ...(opts.fromCustomer
        ? { lastCustomerMessageAt: new Date(), unread: sql`${schema.conversations.unread} + 1`, status: "open" as const }
        : {}),
    })
    .where(eq(schema.conversations.id, conversationId));
}

/** Save a customer's incoming message. Returns null if it was already stored (WhatsApp retries). */
export async function recordIncoming(
  conversationId: number,
  text: string,
  waMessageId?: string,
  opts: { kind?: "text" | "voice"; audioUrl?: string } = {},
): Promise<Message | null> {
  const [msg] = await db
    .insert(schema.messages)
    .values({
      conversationId,
      role: "customer",
      body: text,
      waMessageId: waMessageId ?? null,
      status: "received",
      kind: opts.kind ?? "text",
      audioUrl: opts.audioUrl ?? null,
    })
    .onConflictDoNothing()
    .returning();
  if (!msg) return null;
  await touchConversation(conversationId, opts.kind === "voice" ? `🎤 ${text}`.trim() : text, { fromCustomer: true });
  return msg;
}

/** Update a message's text after the fact (voice note transcript + recording link) and the chat preview. */
export async function setMessageBody(messageId: number, conversationId: number, body: string, preview: string, audioUrl?: string | null) {
  await db
    .update(schema.messages)
    .set({ body, ...(audioUrl !== undefined ? { audioUrl } : {}) })
    .where(eq(schema.messages.id, messageId));
  await db
    .update(schema.conversations)
    .set({ lastMessagePreview: truncate(preview.replace(/\s+/g, " "), 120) })
    .where(eq(schema.conversations.id, conversationId));
}

export interface Outgoing {
  text?: string;
  imageUrl?: string;
  kind?: "text" | "reminder";
}

/**
 * Store an outgoing message and, for WhatsApp conversations, send it.
 * Never throws for delivery problems: the message is saved with status "failed" and the reason.
 */
export async function deliver(
  conversation: Conversation,
  customerPhone: string,
  role: Exclude<MessageRole, "customer">,
  out: Outgoing,
  senderUserId?: number,
): Promise<Message> {
  const body = out.text?.trim() ?? "";
  let status: Message["status"] = "sent";
  let error: string | null = null;
  let waMessageId: string | null = null;

  if (conversation.channel === "whatsapp" && role !== "system") {
    const cfg = await whatsappConfig();
    const lastIn = conversation.lastCustomerMessageAt?.getTime() ?? 0;
    if (!cfg) {
      status = "failed";
      error = "WhatsApp is not connected (Settings → WhatsApp).";
    } else if (Date.now() - lastIn > WINDOW_MS) {
      status = "failed";
      error = "More than 24 hours since the customer's last message: WhatsApp only allows template messages now.";
    } else {
      try {
        if (out.imageUrl) {
          const link = publicUrl(out.imageUrl);
          waMessageId = link ? await sendImage(cfg, customerPhone, link, body) : await sendText(cfg, customerPhone, body);
        } else {
          waMessageId = await sendText(cfg, customerPhone, body);
        }
      } catch (e) {
        status = "failed";
        error = e instanceof WhatsAppError ? e.message : "Could not reach WhatsApp.";
      }
    }
  }

  const [msg] = await db
    .insert(schema.messages)
    .values({
      conversationId: conversation.id,
      role,
      body,
      imageUrl: out.imageUrl ?? null,
      waMessageId,
      status,
      error,
      senderUserId: senderUserId ?? null,
      kind: out.kind ?? "text",
    })
    .returning();
  await touchConversation(conversation.id, body || "📷 Photo");
  return msg;
}

export async function addSystemNote(conversationId: number, text: string) {
  await db.insert(schema.messages).values({ conversationId, role: "system", body: text, status: "sent" });
}
