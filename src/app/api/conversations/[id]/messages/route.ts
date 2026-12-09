import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { apiUser } from "@/lib/auth";
import { addSystemNote, deliver } from "@/lib/messaging";
import { note } from "@/lib/notes";
import { messageDTO } from "@/lib/serialize";

const bodySchema = z.object({ text: z.string().trim().min(1).max(4000) });

/** A team member replies. Replying takes the conversation over from the assistant. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const id = Number((await params).id);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Write a message first." }, { status: 400 });

  let conversation = await db.query.conversations.findFirst({ where: eq(schema.conversations.id, id) });
  if (!conversation) return Response.json({ error: "Not found" }, { status: 404 });
  const customer = await db.query.customers.findFirst({ where: eq(schema.customers.id, conversation.customerId) });
  if (!customer) return Response.json({ error: "Customer not found" }, { status: 404 });

  if (conversation.mode === "ai") {
    await db
      .update(schema.conversations)
      .set({ mode: "human", handoffReason: `Taken over by ${user.name}`, updatedAt: new Date() })
      .where(eq(schema.conversations.id, id));
    await addSystemNote(id, note("note.tookOver", { name: user.name }));
    conversation = { ...conversation, mode: "human" };
  }
  await db.update(schema.conversations).set({ unread: 0 }).where(eq(schema.conversations.id, id));

  const msg = await deliver(conversation, customer.phone, "agent", { text: parsed.data.text }, user.id);
  return Response.json({ message: messageDTO(msg) });
}
