import { and, desc, eq, inArray, type SQL } from "drizzle-orm";
import type { NextRequest } from "next/server";
import Papa from "papaparse";
import { db, schema } from "@/db";
import { orderStatuses } from "@/db/schema";
import { apiUser } from "@/lib/auth";
import { csvSafe } from "@/lib/format";

export async function GET(req: NextRequest) {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const status = req.nextUrl.searchParams.get("status");
  const where: SQL[] = [];
  if (status && (orderStatuses as readonly string[]).includes(status)) where.push(eq(schema.orders.status, status as never));

  const orders = await db.query.orders.findMany({ where: where.length ? and(...where) : undefined, orderBy: desc(schema.orders.createdAt) });
  const items = orders.length
    ? await db.query.orderItems.findMany({ where: inArray(schema.orderItems.orderId, orders.map((o) => o.id)) })
    : [];
  const byOrder = new Map<number, typeof items>();
  for (const it of items) byOrder.set(it.orderId, [...(byOrder.get(it.orderId) ?? []), it]);

  const csv = Papa.unparse(
    orders.map((o) => ({
      order: o.number,
      date: o.createdAt.toISOString(),
      status: o.status,
      customer: csvSafe(o.customerName),
      phone: `+${o.phone}`,
      city: csvSafe(o.city),
      address: csvSafe(o.address),
      items: csvSafe((byOrder.get(o.id) ?? []).map((i) => `${i.quantity}x ${i.name}${i.size ? ` (${i.size})` : ""}`).join("; ")),
      subtotal: o.subtotal,
      delivery: o.shippingFee,
      total: o.total,
      currency: o.currency,
      payment: o.paymentMethod,
      notes: csvSafe(o.notes),
      source: o.source,
    })),
  );
  // Excel needs the BOM to read Arabic correctly
  return new Response(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="orders-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
