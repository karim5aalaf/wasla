import "server-only";
import { and, eq, gt, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db, schema } from "@/db";
import { DEMO_MODE } from "@/lib/demo";
import { getT } from "@/lib/i18n/server";
import { allow } from "@/lib/rate-limit";

/** Customer messages one visitor can send the AI per hour in the public demo. */
export const DEMO_VISITOR_PER_HOUR = Number(process.env.DEMO_VISITOR_MESSAGES_PER_HOUR) || 20;
/** Customer messages all visitors together can send the AI per 24 hours (one shared AI key). */
export const DEMO_DAILY_MESSAGES = Number(process.env.DEMO_MESSAGES_PER_DAY) || 150;

export async function visitorIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

/** Customer messages written in the last 24 hours (in the demo they all come from the simulator). */
export async function messagesLast24h(now = Date.now()): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.messages)
    .where(and(eq(schema.messages.role, "customer"), gt(schema.messages.createdAt, new Date(now - 24 * 3600_000))));
  return Number(row.n);
}

/**
 * In the public demo every visitor shares one AI key, so AI use is capped per visitor and per day.
 * Returns a message for the visitor when a limit is reached, or null when the AI may answer.
 * Outside demo mode it always returns null.
 */
export async function demoAiLimit(): Promise<string | null> {
  if (!DEMO_MODE) return null;
  const { t } = await getT();
  if ((await messagesLast24h()) >= DEMO_DAILY_MESSAGES) return t("demo.limitDay");
  if (!allow(`demo-ai:${await visitorIp()}`, DEMO_VISITOR_PER_HOUR, 3600_000)) return t("demo.limitVisitor", { n: DEMO_VISITOR_PER_HOUR });
  return null;
}
