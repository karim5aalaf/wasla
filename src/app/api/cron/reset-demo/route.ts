import type { NextRequest } from "next/server";
import { db } from "@/db";
import { safeEqual } from "@/lib/crypto";
import { DEMO_MODE } from "@/lib/demo";
import { loadDemoStore } from "@/lib/demo-store";

export const maxDuration = 60;

/**
 * Public demo only: puts the demo store back the way it started (visitors can add, edit and delete
 * things). Run once a day, e.g. by Vercel Cron (see vercel.json), with the header
 * "Authorization: Bearer <CRON_SECRET>". AI keys must come from environment variables on a demo,
 * because the reset also clears keys saved in Settings.
 */
export async function GET(req: NextRequest) {
  if (!DEMO_MODE) return new Response("Not found", { status: 404 });
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return new Response("Unauthorized", { status: 401 });
  const started = Date.now();
  await loadDemoStore(db, { reset: true });
  return Response.json({ ok: true, ms: Date.now() - started });
}
