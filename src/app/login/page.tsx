import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { getUser } from "@/lib/auth";
import { DEMO_LOGIN, DEMO_MODE } from "@/lib/demo";
import { LanguageSwitch } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("login.submit") };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getUser()) redirect("/dashboard");
  const { t } = await getT();
  const { next } = await searchParams;
  return (
    <main className="relative flex min-h-screen flex-1 items-center justify-center bg-gradient-to-br from-brand-50 via-white to-zinc-50 px-4">
      <LanguageSwitch className="absolute end-4 top-4" />
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 flex justify-center">
          <Logo />
        </Link>
        <div className="card p-6 sm:p-8">
          <h1 className="text-xl font-semibold">{t("login.title")}</h1>
          <p className="mt-1 mb-6 text-sm text-zinc-500">{t("login.subtitle")}</p>
          {DEMO_MODE && <div className="mb-5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2.5 text-sm text-brand-900">{t("login.demo")}</div>}
          <LoginForm next={typeof next === "string" ? next : undefined} demo={DEMO_MODE ? DEMO_LOGIN : undefined} />
        </div>
      </div>
    </main>
  );
}
