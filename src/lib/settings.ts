import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { decrypt, encrypt } from "./crypto";

export type AiProvider = "claude" | "openai" | "gemini";

export interface StoreSettings {
  name: string;
  description: string;
  currency: string;
  shippingFee: number;
  freeShippingOver: number | null;
  deliveryTime: string;
  shipsTo: string;
  paymentMethods: string;
  contactPhone: string;
  website: string;
  timezone: string;
}

export interface AiSettings {
  enabled: boolean;
  provider: AiProvider;
  models: Record<AiProvider, string>;
  /** Used automatically when the main model is rate-limited or unavailable. Empty = none. */
  backupModels: Record<AiProvider, string>;
  assistantName: string;
  tone: "friendly" | "professional" | "playful";
  language: "auto" | "ar" | "en";
  greeting: string;
  instructions: string;
  handoffOnRequest: boolean;
  historyMessages: number;
  /** Understand customers' voice notes (needs a Gemini or OpenAI key). */
  voiceNotes: boolean;
  /** One friendly reminder when a customer got a price summary but didn't confirm. */
  reminders: { enabled: boolean; delayHours: number };
}

export interface WhatsAppSettings {
  phoneNumberId: string;
  displayNumber: string;
  verifyToken: string;
  graphVersion: string;
}

export type SecretName = "anthropicKey" | "openaiKey" | "geminiKey" | "whatsappToken" | "whatsappAppSecret";

const SECRET_ENV: Record<SecretName, string> = {
  anthropicKey: "ANTHROPIC_API_KEY",
  openaiKey: "OPENAI_API_KEY",
  geminiKey: "GEMINI_API_KEY",
  whatsappToken: "WHATSAPP_ACCESS_TOKEN",
  whatsappAppSecret: "WHATSAPP_APP_SECRET",
};

export const DEFAULT_MODELS: Record<AiProvider, string> = {
  claude: "claude-opus-5-5",
  openai: "gpt-5-mini",
  gemini: "gemini-3.5-flash-lite",
};

export const DEFAULT_BACKUP_MODELS: Record<AiProvider, string> = {
  claude: "claude-sonnet-5-5",
  openai: "",
  gemini: "gemini-3.1-flash-lite",
};

export const defaults = {
  store: {
    name: "WEARSO",
    description:
      "Men's and women's clothing, watches and accessories. Quality basics and statement pieces at fair prices.",
    currency: "USD",
    shippingFee: 3,
    freeShippingOver: 100,
    deliveryTime: "2-4 business days",
    shipsTo: "All cities in Egypt",
    paymentMethods: "Cash on delivery",
    contactPhone: "",
    website: "",
    timezone: "Africa/Cairo",
  } satisfies StoreSettings,
  ai: {
    enabled: true,
    provider: "claude",
    models: { ...DEFAULT_MODELS },
    backupModels: { ...DEFAULT_BACKUP_MODELS },
    assistantName: "Salma",
    tone: "friendly",
    language: "auto",
    greeting: "",
    instructions: "",
    handoffOnRequest: true,
    historyMessages: 30,
    voiceNotes: true,
    reminders: { enabled: true, delayHours: 3 },
  } satisfies AiSettings,
  whatsapp: {
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || "",
    displayNumber: process.env.WHATSAPP_DISPLAY_NUMBER || "",
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || "",
    graphVersion: "v23.0",
  } satisfies WhatsAppSettings,
};

type SettingsMap = { store: StoreSettings; ai: AiSettings; whatsapp: WhatsAppSettings };

export async function getSettings<K extends keyof SettingsMap>(key: K): Promise<SettingsMap[K]> {
  const row = await db.query.settings.findFirst({ where: eq(schema.settings.key, key) });
  const base = defaults[key] as SettingsMap[K];
  if (!row) return structuredClone(base);
  try {
    const saved = JSON.parse(row.value);
    const merged = { ...base, ...saved };
    if (key === "ai") {
      (merged as AiSettings).models = { ...DEFAULT_MODELS, ...(saved.models ?? {}) };
      (merged as AiSettings).backupModels = { ...DEFAULT_BACKUP_MODELS, ...(saved.backupModels ?? {}) };
      (merged as AiSettings).reminders = { ...defaults.ai.reminders, ...(saved.reminders ?? {}) };
    }
    return merged;
  } catch {
    return structuredClone(base);
  }
}

export async function saveSettings<K extends keyof SettingsMap>(key: K, value: SettingsMap[K]) {
  const json = JSON.stringify(value);
  await db
    .insert(schema.settings)
    .values({ key, value: json })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: json, updatedAt: new Date() } });
}

/* ---------- Secrets: environment variable wins, otherwise encrypted DB value ---------- */

async function secretStore(): Promise<Partial<Record<SecretName, string>>> {
  const row = await db.query.settings.findFirst({ where: eq(schema.settings.key, "secrets") });
  if (!row) return {};
  try {
    return JSON.parse(row.value);
  } catch {
    return {};
  }
}

export async function getSecret(name: SecretName): Promise<string | null> {
  const env = process.env[SECRET_ENV[name]];
  if (env) return env;
  const stored = (await secretStore())[name];
  return stored ? decrypt(stored) : null;
}

export async function secretStatus(): Promise<Record<SecretName, { set: boolean; fromEnv: boolean; last4: string }>> {
  const store = await secretStore();
  const out = {} as Record<SecretName, { set: boolean; fromEnv: boolean; last4: string }>;
  for (const name of Object.keys(SECRET_ENV) as SecretName[]) {
    const env = process.env[SECRET_ENV[name]];
    const value = env || (store[name] ? decrypt(store[name]!) : null);
    out[name] = { set: !!value, fromEnv: !!env, last4: value ? value.slice(-4) : "" };
  }
  return out;
}

/** Set (string) or clear (empty string) secrets. Undefined values are left unchanged. */
export async function setSecrets(values: Partial<Record<SecretName, string | undefined>>) {
  const store = await secretStore();
  for (const [name, value] of Object.entries(values) as [SecretName, string | undefined][]) {
    if (value === undefined) continue;
    if (value.trim() === "") delete store[name];
    else store[name] = encrypt(value.trim());
  }
  const json = JSON.stringify(store);
  await db
    .insert(schema.settings)
    .values({ key: "secrets", value: json })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: json, updatedAt: new Date() } });
}

export function secretEnvName(name: SecretName) {
  return SECRET_ENV[name];
}
