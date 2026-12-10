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

export function isArabic(text: string): boolean {
  return /[؀-ۿ]/.test(text);
}

export function truncate(text: string, n: number): string {
  return text.length > n ? `${text.slice(0, n - 1)}…` : text;
}

/** Customers write their own names and addresses: stop spreadsheet apps from running them as formulas. */
export function csvSafe(text: string | null | undefined): string {
  if (!text) return "";
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}
