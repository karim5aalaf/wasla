import { and, desc, eq, gt, like, or, type SQL } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db, schema } from "@/db";
import { apiUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const filter = req.nextUrl.searchParams.get("filter") ?? "all";
  const q = req.nextUrl.searchParams.get("q")?.trim();
  const where: SQL[] = [];
  if (filter === "human") where.push(eq(schema.conversations.mode, "human"));
  if (filter === "ai") where.push(eq(schema.conversations.mode, "ai"));
  if (filter === "unread") where.push(gt(schema.conversations.unread, 0));
  if (filter === "resolved") where.push(eq(schema.conversations.status, "resolved"));
  if (filter === "whatsapp" || filter === "simulator") where.push(eq(schema.conversations.channel, filter));
  if (q) {
    const pattern = `%${q}%`;
    where.push(or(like(schema.customers.name, pattern), like(schema.customers.phone, pattern))!);
  }

  const rows = await db
    .select({
      id: schema.conversations.id,
      channel: schema.conversations.channel,
      mode: schema.conversations.mode,
      status: schema.conversations.status,
      unread: schema.conversations.unread,
      handoffReason: schema.conversations.handoffReason,
      preview: schema.conversations.lastMessagePreview,
      lastMessageAt: schema.conversations.lastMessageAt,
      customerName: schema.customers.name,
      phone: schema.customers.phone,
    })
    .from(schema.conversations)
    .innerJoin(schema.customers, eq(schema.customers.id, schema.conversations.customerId))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(schema.conversations.lastMessageAt))
    .limit(200);

  return Response.json({
    conversations: rows.map((r) => ({ ...r, lastMessageAt: r.lastMessageAt.getTime() })),
  });
}
