import { and, desc, eq, gt, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db, schema } from "@/db";
import { apiUser } from "@/lib/auth";
import { money } from "@/lib/format";

export interface AlertItem {
  key: string;
  type: "order" | "handoff" | "message";
  /** Customer name or number */
  who: string;
  /** Order number, for orders */
  number?: number;
  /** Order total + city, handoff reason, or message preview */
  detail: string;
  href: string;
  at: number;
}

/** New orders, chats handed to the team, and new customer messages in team-handled chats since `since`. */
export async function GET(req: NextRequest) {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const now = Date.now();
  const sinceParam = Number(req.nextUrl.searchParams.get("since"));
  // First call (or a stale cursor): start from now, so old events don't ring
  const since = new Date(Number.isFinite(sinceParam) && sinceParam > now - 10 * 60_000 ? sinceParam : now);

  const [orders, handoffs, waiting, [inbox], [pending]] = await Promise.all([
    db.query.orders.findMany({ where: gt(schema.orders.createdAt, since), orderBy: desc(schema.orders.createdAt), limit: 10 }),
    db
      .select({ id: schema.conversations.id, name: schema.customers.name, phone: schema.customers.phone, reason: schema.conversations.handoffReason, at: schema.conversations.handoffAt })
      .from(schema.conversations)
      .innerJoin(schema.customers, eq(schema.customers.id, schema.conversations.customerId))
      .where(gt(schema.conversations.handoffAt, since))
      .limit(10),
    db
      .select({ id: schema.conversations.id, name: schema.customers.name, phone: schema.customers.phone, preview: schema.conversations.lastMessagePreview, at: schema.conversations.lastCustomerMessageAt })
      .from(schema.conversations)
      .innerJoin(schema.customers, eq(schema.customers.id, schema.conversations.customerId))
      .where(and(eq(schema.conversations.mode, "human"), eq(schema.conversations.status, "open"), gt(schema.conversations.lastCustomerMessageAt, since)))
      .limit(10),
    db
      .select({ n: sql<number>`count(*)` })
      .from(schema.conversations)
      .where(and(gt(schema.conversations.unread, 0), eq(schema.conversations.status, "open"))),
    db.select({ n: sql<number>`count(*)` }).from(schema.orders).where(eq(schema.orders.status, "pending")),
  ]);

  const handedNow = new Set(handoffs.map((h) => h.id));
  const items: AlertItem[] = [
    ...orders.map((o) => ({
      key: `order-${o.id}`,
      type: "order" as const,
      who: o.customerName,
      number: o.number,
      detail: `${money(o.total, o.currency)} · ${o.city}`,
      href: `/dashboard/orders/${o.id}`,
      at: o.createdAt.getTime(),
    })),
    ...handoffs.map((h) => ({
      key: `handoff-${h.id}-${h.at?.getTime()}`,
      type: "handoff" as const,
      who: h.name || `+${h.phone}`,
      detail: h.reason ?? "",
      href: `/dashboard/inbox?c=${h.id}`,
      at: h.at?.getTime() ?? now,
    })),
    ...waiting
      .filter((w) => !handedNow.has(w.id))
      .map((w) => ({
        key: `msg-${w.id}-${w.at?.getTime()}`,
        type: "message" as const,
        who: w.name || `+${w.phone}`,
        detail: w.preview.replace(/[*_~]/g, ""),
        href: `/dashboard/inbox?c=${w.id}`,
        at: w.at?.getTime() ?? now,
      })),
  ].sort((a, b) => a.at - b.at);

  return Response.json({ now, items, counts: { inbox: Number(inbox.n), orders: Number(pending.n) } });
}
