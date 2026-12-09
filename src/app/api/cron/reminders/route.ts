import type { NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { sendDueReminders } from "@/lib/reminders";

/**
 * For hosts that run the app as serverless functions (e.g. Vercel Cron): call this every 10 minutes
 * with the header "Authorization: Bearer <CRON_SECRET>". Long-running servers don't need it:
 * the built-in timer in instrumentation.ts does the same.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return new Response("Unauthorized", { status: 401 });
  const sent = await sendDueReminders();
  return Response.json({ sent });
}
