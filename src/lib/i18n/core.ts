import { ar } from "./ar";
import { en, type Dict } from "./en";

export type Locale = "en" | "ar";
export type TKey = keyof Dict;
export type TParams = Record<string, string | number>;
export type T = (key: TKey, params?: TParams) => string;

export const LOCALE_COOKIE = "wasla_lang";
const STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled"];
export const dictionaries: Record<Locale, Dict> = { en, ar };

export function isLocale(v: unknown): v is Locale {
  return v === "en" || v === "ar";
}

export function translator(locale: Locale): T {
  const dict = dictionaries[locale];
  return (key, params) => {
    let s: string = dict[key] ?? en[key] ?? key;
    if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}

/** Locale tag for dates and relative times, always with Latin digits. */
export function intlTag(locale: Locale): string {
  return locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB";
}

export function formatDate(d: Date | number | string, locale: Locale, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  return new Date(d).toLocaleDateString(intlTag(locale), opts);
}

export function formatTime(d: Date | number, locale: Locale) {
  return new Date(d).toLocaleTimeString(intlTag(locale), { hour: "2-digit", minute: "2-digit" });
}

export function formatDateTime(d: Date | number, locale: Locale) {
  return new Date(d).toLocaleString(intlTag(locale), { dateStyle: "medium", timeStyle: "short" });
}

/** "just now", "5m ago" / "الآن", "منذ ٥ دقائق" (Latin digits). */
export function timeAgo(date: Date | number, locale: Locale, now = Date.now()): string {
  const ms = now - (typeof date === "number" ? date : date.getTime());
  const s = Math.round(ms / 1000);
  if (s < 45) return translator(locale)("time.justNow");
  const rtf = new Intl.RelativeTimeFormat(intlTag(locale), { numeric: "always", style: "short" });
  const m = Math.round(s / 60);
  if (m < 60) return rtf.format(-m, "minute");
  const h = Math.round(m / 60);
  if (h < 24) return rtf.format(-h, "hour");
  const d = Math.round(h / 24);
  if (d < 7) return rtf.format(-d, "day");
  return formatDate(date, locale);
}

/**
 * System notes are stored as JSON {"k": key, "p": params} so each reader sees them in their own language.
 * Older notes stored as plain text are shown as they are.
 */
export function noteText(body: string, t: T): string {
  if (!body.startsWith("{")) return body;
  try {
    const { k, p } = JSON.parse(body) as { k: TKey; p?: TParams };
    // Order statuses inside notes are shown in the reader's language too
    const params = p && typeof p.s === "string" && STATUSES.includes(p.s) ? { ...p, s: t(`status.${p.s}` as TKey) } : p;
    return t(k, params);
  } catch {
    return body;
  }
}
