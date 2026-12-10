import { and, asc, desc, eq, gt } from "drizzle-orm";
import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { replyToCustomer } from "@/lib/agent";
import { apiUser } from "@/lib/auth";
import { demoAiLimit } from "@/lib/demo-limits";
import { addSystemNote } from "@/lib/messaging";
import { note } from "@/lib/notes";
import { messageDTO } from "@/lib/serialize";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const id = Number((await params).id);
  const afterId = Number(req.nextUrl.searchParams.get("after") ?? 0);

  const conversation = await db.query.conversations.findFirst({ where: eq(schema.conversations.id, id) });
  if (!conversation) return Response.json({ error: "Not found" }, { status: 404 });
  const customer = await db.query.customers.findFirst({ where: eq(schema.customers.id, conversation.customerId) });

  const messages = afterId
    ? await db.query.messages.findMany({
        where: and(eq(schema.messages.conversationId, id), gt(schema.messages.id, afterId)),
        orderBy: asc(schema.messages.id),
      })
    : (
        await db.query.messages.findMany({
          where: eq(schema.messages.conversationId, id),
          orderBy: desc(schema.messages.id),
          limit: 300,
        })
      ).reverse();

  const orders = await db.query.orders.findMany({
    where: eq(schema.orders.customerId, conversation.customerId),
    orderBy: desc(schema.orders.createdAt),
    limit: 10,
  });

  return Response.json({
    conversation: {
      id: conversation.id,
      channel: conversation.channel,
      mode: conversation.mode,
      status: conversation.status,
      unread: conversation.unread,
      handoffReason: conversation.handoffReason,
      lastCustomerMessageAt: conversation.lastCustomerMessageAt?.getTime() ?? null,
    },
    customer: customer && {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      city: customer.city,
      address: customer.address,
      notes: customer.notes,
      createdAt: customer.createdAt.getTime(),
    },
    orders: orders.map((o) => ({ id: o.id, number: o.number, status: o.status, total: o.total, currency: o.currency, createdAt: o.createdAt.getTime() })),
    messages: messages.map(messageDTO),
    serverNow: Date.now(),
  });
}

const patchSchema = z.object({
  mode: z.enum(["ai", "human"]).optional(),
  status: z.enum(["open", "resolved"]).optional(),
  markRead: z.boolean().optional(),
  notes: z.string().max(2000).optional(),
});

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const id = Number((await params).id);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  const conversation = await db.query.conversations.findFirst({ where: eq(schema.conversations.id, id) });
  if (!conversation) return Response.json({ error: "Not found" }, { status: 404 });
  const { mode, status, markRead, notes } = parsed.data;

  await db
    .update(schema.conversations)
    .set({
      ...(mode ? { mode, handoffReason: mode === "ai" ? null : conversation.handoffReason ?? `Taken over by ${user.name}` } : {}),
      ...(status ? { status } : {}),
      ...(markRead ? { unread: 0 } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.conversations.id, id));

  if (notes !== undefined)
    await db.update(schema.customers).set({ notes, updatedAt: new Date() }).where(eq(schema.customers.id, conversation.customerId));

  if (mode && mode !== conversation.mode) {
    await addSystemNote(id, note(mode === "human" ? "note.tookOver" : "note.handedBack", { name: user.name }));
    // If the customer is waiting for an answer, let the assistant reply now.
    if (mode === "ai" && !(await demoAiLimit())) after(() => replyToCustomer(id).catch((e) => console.error("[wasla] reply failed", e)));
  }
  if (status && status !== conversation.status)
    await addSystemNote(id, note(status === "resolved" ? "note.resolved" : "note.reopened", { name: user.name }));

  return Response.json({ ok: true });
}
