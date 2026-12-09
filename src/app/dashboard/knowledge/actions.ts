"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export interface EntryInput {
  id: number | null;
  title: string;
  content: string;
  category: "policy" | "faq" | "info";
  active: boolean;
}

export async function saveEntry(raw: EntryInput): Promise<{ ok: boolean; error?: string }> {
  await requireUser();
  const { t } = await getT();
  const entry = z.object({
    id: z.number().int().nullable(),
    title: z.string().trim().min(2, t("kb.err.title")).max(120),
    content: z.string().trim().min(5, t("kb.err.content")).max(4000),
    category: z.enum(["policy", "faq", "info"]),
    active: z.boolean(),
  });
  const parsed = entry.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { id, ...values } = parsed.data;
  if (id) await db.update(schema.knowledge).set({ ...values, updatedAt: new Date() }).where(eq(schema.knowledge.id, id));
  else await db.insert(schema.knowledge).values(values);
  revalidatePath("/dashboard/knowledge");
  return { ok: true };
}

export async function deleteEntry(id: number) {
  await requireUser();
  await db.delete(schema.knowledge).where(eq(schema.knowledge.id, id));
  revalidatePath("/dashboard/knowledge");
}
