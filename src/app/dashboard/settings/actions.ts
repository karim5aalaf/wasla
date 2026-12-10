"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { providerKey, providers } from "@/lib/ai";
import { ProviderError } from "@/lib/ai/types";
import { hashPassword, requireOwner, requireUser, verifyPassword } from "@/lib/auth";
import { DEMO_MODE } from "@/lib/demo";
import { demoAiLimit } from "@/lib/demo-limits";
import { getT } from "@/lib/i18n/server";
import { getSecret, saveSettings, setSecrets, type AiProvider } from "@/lib/settings";
import { whatsappConfig } from "@/lib/whatsapp";

export type Result = { ok: boolean; message: string };

/* ---------------- Store ---------------- */

const storeSchema = z.object({
  name: z.string().trim().min(1, "Store name is required").max(80),
  description: z.string().trim().max(1500),
  currency: z.string().trim().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code like USD or EGP"),
  shippingFee: z.number().min(0).max(100000),
  freeShippingOver: z.number().min(0).max(10000000).nullable(),
  deliveryTime: z.string().trim().min(1, "Delivery time is required").max(120),
  shipsTo: z.string().trim().max(200),
  paymentMethods: z.string().trim().min(1, "Payment methods are required").max(200),
  contactPhone: z.string().trim().max(40),
  website: z.string().trim().max(200),
  timezone: z.string().trim().max(60),
});

export async function saveStoreSettings(raw: z.infer<typeof storeSchema>): Promise<Result> {
  const me = await requireUser();
  const { t } = await getT();
  if (me.role !== "owner") return { ok: false, message: t("settings.ownerOnly") };
  const parsed = storeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  try {
    new Intl.DateTimeFormat("en", { timeZone: parsed.data.timezone });
  } catch {
    return { ok: false, message: t("settings.store.badTz") };
  }
  await saveSettings("store", parsed.data);
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: t("settings.store.saved") };
}

/* ---------------- AI ---------------- */

const aiSchema = z.object({
  enabled: z.boolean(),
  provider: z.enum(["claude", "openai", "gemini"]),
  models: z.object({ claude: z.string().trim().min(1).max(80), openai: z.string().trim().min(1).max(80), gemini: z.string().trim().min(1).max(80) }),
  backupModels: z.object({ claude: z.string().trim().max(80), openai: z.string().trim().max(80), gemini: z.string().trim().max(80) }),
  assistantName: z.string().trim().min(1, "Give the assistant a name").max(40),
  tone: z.enum(["friendly", "professional", "playful"]),
  language: z.enum(["auto", "ar", "en"]),
  greeting: z.string().trim().max(300),
  instructions: z.string().trim().max(3000),
  handoffOnRequest: z.boolean(),
  historyMessages: z.number().int().min(4).max(100),
  voiceNotes: z.boolean(),
  reminders: z.object({ enabled: z.boolean(), delayHours: z.number().min(1).max(20) }),
  keys: z.object({ claude: z.string().optional(), openai: z.string().optional(), gemini: z.string().optional() }),
});

export async function saveAiSettings(raw: z.infer<typeof aiSchema>): Promise<Result> {
  const me = await requireUser();
  const { t } = await getT();
  if (me.role !== "owner") return { ok: false, message: t("settings.ownerOnly") };
  const parsed = aiSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { keys, ...ai } = parsed.data;
  const changingKeys = Object.values(keys).some((k) => k !== undefined);
  // In the public demo every visitor must try the same assistant, so nothing here can change
  if (DEMO_MODE) return { ok: false, message: t("demo.aiLocked") };
  await saveSettings("ai", ai);
  if (changingKeys) await setSecrets({ anthropicKey: keys.claude, openaiKey: keys.openai, geminiKey: keys.gemini });
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: t("settings.ai.saved") };
}

export async function testAi(provider: AiProvider, model: string): Promise<Result> {
  await requireUser();
  const { t } = await getT();
  const key = await getSecret(providerKey[provider]);
  if (!key) return { ok: false, message: t("settings.ai.needKey") };
  const limited = await demoAiLimit();
  if (limited) return { ok: false, message: limited };
  const started = Date.now();
  try {
    const r = await providers[provider].run({
      apiKey: key,
      model,
      system: "You are a connection test. Reply with exactly: OK",
      context: "",
      history: [{ role: "user", text: "Test" }],
      tools: [],
      execute: async () => "",
      maxSteps: 1,
    });
    return { ok: true, message: t("settings.ai.connected", { model, s: ((Date.now() - started) / 1000).toFixed(1), r: r.text.slice(0, 40) }) };
  } catch (e) {
    return { ok: false, message: e instanceof ProviderError ? e.message : t("settings.ai.failed") };
  }
}

export async function listModels(provider: AiProvider): Promise<{ ok: boolean; models: string[]; message?: string }> {
  await requireUser();
  const { t } = await getT();
  const key = await getSecret(providerKey[provider]);
  if (!key) return { ok: false, models: [], message: t("settings.ai.needKey") };
  try {
    return { ok: true, models: await providers[provider].listModels(key) };
  } catch (e) {
    return { ok: false, models: [], message: e instanceof ProviderError ? e.message : t("settings.ai.modelsFailed") };
  }
}

/* ---------------- WhatsApp ---------------- */

const waSchema = z.object({
  phoneNumberId: z.string().trim().regex(/^\d*$/, "The Phone number ID contains digits only").max(30),
  displayNumber: z.string().trim().max(30),
  verifyToken: z.string().trim().max(100),
  graphVersion: z.string().trim().regex(/^v\d+\.\d+$/, "Graph API version looks like v23.0"),
  token: z.string().optional(),
  appSecret: z.string().optional(),
});

export async function saveWhatsAppSettings(raw: z.infer<typeof waSchema>): Promise<Result> {
  const me = await requireUser();
  const { t } = await getT();
  if (me.role !== "owner") return { ok: false, message: t("settings.ownerOnly") };
  if (DEMO_MODE) return { ok: false, message: t("common.demoDisabled") };
  const parsed = waSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { token, appSecret, ...wa } = parsed.data;
  await saveSettings("whatsapp", wa);
  await setSecrets({ whatsappToken: token, whatsappAppSecret: appSecret });
  revalidatePath("/dashboard/settings");
  return { ok: true, message: t("settings.wa.saved") };
}

export async function testWhatsApp(): Promise<Result> {
  await requireUser();
  const { t } = await getT();
  const cfg = await whatsappConfig();
  if (!cfg) return { ok: false, message: t("settings.wa.needIds") };
  try {
    const res = await fetch(
      `https://graph.facebook.com/${cfg.graphVersion}/${cfg.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`,
      { headers: { Authorization: `Bearer ${cfg.token}` }, signal: AbortSignal.timeout(15_000) },
    );
    const json = (await res.json()) as { display_phone_number?: string; verified_name?: string; quality_rating?: string; error?: { message?: string } };
    if (!res.ok) return { ok: false, message: json.error?.message ?? `Meta answered ${res.status}` };
    return { ok: true, message: t("settings.wa.connected", { name: json.verified_name ?? "?", number: json.display_phone_number ?? "?", q: json.quality_rating ?? "?" }) };
  } catch {
    return { ok: false, message: t("settings.wa.unreachable") };
  }
}

/* ---------------- Team ---------------- */

const newUser = z.object({
  name: z.string().trim().min(2, "Name is too short").max(60),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
  role: z.enum(["owner", "agent"]),
});

export async function addUser(raw: z.infer<typeof newUser>): Promise<Result> {
  await requireOwner();
  const { t } = await getT();
  if (DEMO_MODE) return { ok: false, message: t("common.demoDisabled") };
  const parsed = newUser.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const exists = await db.query.users.findFirst({ where: eq(schema.users.email, parsed.data.email) });
  if (exists) return { ok: false, message: t("settings.team.exists") };
  await db.insert(schema.users).values({ ...parsed.data, passwordHash: await hashPassword(parsed.data.password) });
  revalidatePath("/dashboard/settings");
  return { ok: true, message: t("settings.team.added", { name: parsed.data.name }) };
}

export async function updateUser(id: number, change: { active?: boolean; role?: "owner" | "agent"; password?: string }): Promise<Result> {
  const me = await requireOwner();
  const { t } = await getT();
  if (DEMO_MODE) return { ok: false, message: t("common.demoDisabled") };
  if (id === me.id && (change.active === false || change.role === "agent")) return { ok: false, message: t("settings.team.self") };
  if (change.role === "agent" || change.active === false) {
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)` })
      .from(schema.users)
      .where(and(eq(schema.users.role, "owner"), eq(schema.users.active, true), ne(schema.users.id, id)));
    if (Number(n) === 0) return { ok: false, message: t("settings.team.lastOwner") };
  }
  if (change.password !== undefined && change.password.length < 8) return { ok: false, message: t("settings.team.short") };
  await db
    .update(schema.users)
    .set({
      ...(change.active !== undefined ? { active: change.active } : {}),
      ...(change.role ? { role: change.role } : {}),
      ...(change.password ? { passwordHash: await hashPassword(change.password) } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.users.id, id));
  revalidatePath("/dashboard/settings");
  return { ok: true, message: change.password ? t("settings.team.changed") : t("settings.team.savedOk") };
}

export async function changeMyPassword(current: string, next: string): Promise<Result> {
  const me = await requireUser();
  const { t } = await getT();
  if (DEMO_MODE) return { ok: false, message: t("common.demoDisabled") };
  if (next.length < 8) return { ok: false, message: t("settings.team.short") };
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, me.id) });
  if (!user || !(await verifyPassword(current, user.passwordHash))) return { ok: false, message: t("settings.team.wrongCurrent") };
  await db.update(schema.users).set({ passwordHash: await hashPassword(next), updatedAt: new Date() }).where(eq(schema.users.id, me.id));
  return { ok: true, message: t("settings.team.changed") };
}
