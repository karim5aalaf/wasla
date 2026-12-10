"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { createSession, destroySession, hashPassword, verifyPassword } from "@/lib/auth";
import { DEMO_LOGIN, DEMO_MODE } from "@/lib/demo";
import { getT } from "@/lib/i18n/server";
import { record, underLimit } from "@/lib/rate-limit";

let dummy: Promise<string> | null = null;
const dummyHash = () => (dummy ??= hashPassword("not-a-real-password"));

export interface LoginState {
  error?: string;
  email?: string;
}

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const { t } = await getT();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "");
  if (!email || !password) return { error: t("login.enterBoth"), email };

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  // Only wrong passwords count, so many people can share the public demo login. The demo password is public,
  // so locking that account would only let one visitor lock everyone else out: the per-IP limit still applies.
  const keys = DEMO_MODE && email === DEMO_LOGIN.email.toLowerCase() ? [`login:${ip}`] : [`login:${ip}`, `login:${email}`];
  if (!keys.every((k) => underLimit(k, 10, 10 * 60_000))) return { error: t("login.tooMany"), email };

  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  // Compare against a dummy hash when the user doesn't exist, so timing doesn't reveal valid emails.
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash()));
  if (!user || !ok) {
    keys.forEach(record);
    return { error: t("login.wrong"), email };
  }
  if (!user.active) return { error: t("login.disabled"), email };

  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
  await createSession(user.id);
  redirect(next.startsWith("/dashboard") ? next : "/dashboard");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
