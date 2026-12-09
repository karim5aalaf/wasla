export function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** Keep digits only; WhatsApp IDs are international numbers without "+". */
export function normalizePhone(input: string): string {
  return input.replace(/\D/g, "").replace(/^00/, "");
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function timeAgo(date: Date | number): string {
  const ms = Date.now() - (typeof date === "number" ? date : date.getTime());
  const s = Math.round(ms / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function isArabic(text: string): boolean {
  return /[؀-ۿ]/.test(text);
}

export function truncate(text: string, n: number): string {
  return text.length > n ? `${text.slice(0, n - 1)}…` : text;
}
