/**
 * Checks on the assistant's reply before it is sent. The model must never tell a customer
 * that an order exists unless the create_order tool really created it.
 */

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const toLatinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));

/** Order numbers the reply mentions: "#1016", "order 1016", "order number: 1016", "رقم الطلب 1016", "طلب رقم ١٠١٦". */
export function orderNumbersIn(text: string): number[] {
  const t = toLatinDigits(text);
  const found = new Set<number>();
  const patterns = [
    /#\s*(\d{3,7})\b/g,
    /\border\s*(?:number|no\.?|num|#)?(?:\s+is)?\s*[:：]?\s*#?\s*(\d{3,7})\b/gi,
    /(?:رقم\s*(?:ال)?(?:طلب|أوردر|اوردر|طلبية)(?:ك|كم|ي)?(?:\s*(?:بتاعك|بتاعتك|هو|هي))*|(?:طلب|أوردر|اوردر)\s*رقم)\s*[:：]?\s*[*_]*#?\s*(\d{3,7})/g,
  ];
  for (const re of patterns) for (const m of t.matchAll(re)) found.add(Number(m[1]));
  return [...found];
}

/** Does the reply say an order was placed / confirmed / registered? */
export function claimsPlacedOrder(text: string): boolean {
  return (
    /\border\b[^.\n]{0,40}\b(?:has been|is|was)\s+(?:placed|confirmed|created|registered|received)\b/i.test(text) ||
    /\b(?:placed|confirmed|created)\s+your\s+order\b/i.test(text) ||
    /(?:تم|اتعمل|اتسجل)\s*(?:تأكيد|تسجيل|إنشاء|انشاء|عمل)?\s*(?:ال)?(?:طلب|أوردر|اوردر)/.test(text) ||
    /(?:طلبك|أوردرك|اوردرك)\s*(?:اتأكد|اتسجل|تم)/.test(text)
  );
}

export type GuardVerdict = { ok: true } | { ok: false; reason: string };

export function checkReply(opts: {
  text: string;
  createdOrders: number[];
  knownOrderNumbers: number[];
  hadPendingBasket: boolean;
}): GuardVerdict {
  const valid = new Set([...opts.createdOrders, ...opts.knownOrderNumbers]);
  const numbers = orderNumbersIn(opts.text);
  const unknown = numbers.filter((n) => !valid.has(n));
  if (unknown.length) return { ok: false, reason: `mentions order number #${unknown[0]}, which does not exist for this customer` };
  // "Your order is confirmed" with no number, right after quoting a basket, but nothing was created
  if (opts.createdOrders.length === 0 && opts.hadPendingBasket && numbers.length === 0 && claimsPlacedOrder(opts.text))
    return { ok: false, reason: "says the order was placed, but create_order was not called" };
  return { ok: true };
}

/** Convert common Markdown to WhatsApp formatting. */
export function toWhatsApp(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    .replace(/__(.+?)__/g, "_$1_")
    .replace(/^#{1,6}\s+(.*)$/gm, "*$1*")
    .replace(/^\s*\*\s+/gm, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
