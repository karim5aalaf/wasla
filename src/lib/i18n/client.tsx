"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo, useTransition } from "react";
import { LOCALE_COOKIE, translator, type Locale, type T } from "./core";

const Ctx = createContext<{ locale: Locale; t: T }>({ locale: "en", t: translator("en") });

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, t: translator(locale) }), [locale]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useT() {
  return useContext(Ctx);
}

/** Switch language: saved for a year in a cookie, then the page re-renders on the server. */
export function useSetLocale() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (locale: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
    start(() => router.refresh());
  };
  return { set, pending };
}

export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { locale } = useT();
  const { set, pending } = useSetLocale();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => set(locale === "ar" ? "en" : "ar")}
      className={`btn-ghost px-2.5 py-1.5 text-sm ${className}`}
      aria-label={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
    >
      {locale === "ar" ? "English" : "العربية"}
    </button>
  );
}
