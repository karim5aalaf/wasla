import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Order, OrderStatus } from "@/db/schema";
import { isArabic, money } from "./format";
import { deliver } from "./messaging";
import { getSettings } from "./settings";

function text(status: OrderStatus, o: Order, lang: "ar" | "en", store: string, deliveryTime: string): string | null {
  const n = `#${o.number}`;
  if (lang === "ar") {
    switch (status) {
      case "confirmed":
        return `✅ تم تأكيد طلبك ${n} (${money(o.total, o.currency)}). هنبلغك أول ما يتشحن.`;
      case "shipped":
        return `🚚 طلبك ${n} اتشحن وفي الطريق ليك! التوصيل المتوقع: ${deliveryTime}. المندوب هيكلمك قبل ما يوصل.`;
      case "delivered":
        return `📦 تم توصيل طلبك ${n}. شكرًا إنك اخترت ${store} 🤍 لو محتاج أي حاجة إحنا هنا.`;
      case "cancelled":
        return `تم إلغاء طلبك ${n}${o.cancelReason ? ` (${o.cancelReason})` : ""}. لو ده حصل بالغلط أو محتاج مساعدة، ابعتلنا هنا.`;
      default:
        return null;
    }
  }
  switch (status) {
    case "confirmed":
      return `✅ Your order ${n} (${money(o.total, o.currency)}) is confirmed! We'll message you as soon as it ships.`;
    case "shipped":
      return `🚚 Your order ${n} is on its way! Expected delivery: ${deliveryTime}. The courier will call before arriving.`;
    case "delivered":
      return `📦 Your order ${n} has been delivered. Thank you for shopping with ${store}! We're here if you need anything.`;
    case "cancelled":
      return `Your order ${n} has been cancelled${o.cancelReason ? ` (${o.cancelReason})` : ""}. If this was a mistake or you need help, just reply here.`;
    default:
      return null;
  }
}

/** Tell the customer about a status change in their chat. Returns a short result for the UI. */
export async function notifyOrderStatus(order: Order): Promise<{ sent: boolean; reason?: string }> {
  // Prefer the chat the order came from; otherwise the customer's most recent chat.
  const conversation =
    (order.conversationId && (await db.query.conversations.findFirst({ where: eq(schema.conversations.id, order.conversationId) }))) ||
    (await db.query.conversations.findFirst({
      where: eq(schema.conversations.customerId, order.customerId),
      orderBy: desc(schema.conversations.lastMessageAt),
    }));
  if (!conversation) return { sent: false, reason: "The customer has no chat to send to." };
  const customer = await db.query.customers.findFirst({ where: eq(schema.customers.id, order.customerId) });
  if (!customer) return { sent: false, reason: "Customer not found." };

  const lastCustomerMsg = await db.query.messages.findFirst({
    where: and(eq(schema.messages.conversationId, conversation.id), eq(schema.messages.role, "customer")),
    orderBy: desc(schema.messages.id),
  });
  const lang = lastCustomerMsg && isArabic(lastCustomerMsg.body) ? "ar" : "en";
  const store = await getSettings("store");
  const body = text(order.status, order, lang, store.name, store.deliveryTime);
  if (!body) return { sent: false };
  const msg = await deliver(conversation, customer.phone, "agent", { text: body });
  return msg.status === "failed" ? { sent: false, reason: msg.error ?? "Delivery failed" } : { sent: true };
}
