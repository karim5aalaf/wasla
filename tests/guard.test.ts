import { describe, expect, it } from "vitest";
import { checkReply, claimsPlacedOrder, orderNumbersIn, toWhatsApp } from "@/lib/ai/guard";

describe("order-claim guard", () => {
  it("finds order numbers in Arabic and English", () => {
    expect(orderNumbersIn("*رقم الطلب:* #1010")).toEqual([1010]);
    expect(orderNumbersIn("Your order number is 1016.")).toEqual([1016]);
    expect(orderNumbersIn("طلب رقم ١٠١٧")).toEqual([1017]);
    expect(orderNumbersIn("The dress is $89, size 38")).toEqual([]);
    // Real reply from Gemini during testing
    expect(orderNumbersIn("رقم الأوردر بتاعك هو *1018* وإجمالي المبلغ 58$")).toEqual([1018]);
    expect(claimsPlacedOrder("تم تأكيد الأوردر بتاعك")).toBe(true);
  });

  it("recognises 'order placed' claims", () => {
    expect(claimsPlacedOrder("تم تأكيد طلبك بنجاح! 🎉")).toBe(true);
    expect(claimsPlacedOrder("Done, your order has been placed.")).toBe(true);
    expect(claimsPlacedOrder("Shall I confirm the order?")).toBe(false);
    expect(claimsPlacedOrder("تحبي أأكد الطلب؟")).toBe(false);
  });

  it("blocks the real failure we saw: a confirmation with a made-up number", () => {
    const v = checkReply({ text: "تم تأكيد طلبك بنجاح! *رقم الطلب:* #1010", createdOrders: [], knownOrderNumbers: [], hadPendingBasket: true });
    expect(v.ok).toBe(false);
  });

  it("blocks 'order confirmed' with no number when nothing was created", () => {
    expect(checkReply({ text: "Your order has been confirmed!", createdOrders: [], knownOrderNumbers: [], hadPendingBasket: true }).ok).toBe(false);
  });

  it("allows real orders and order tracking", () => {
    expect(checkReply({ text: "Done ✅ order #1016", createdOrders: [1016], knownOrderNumbers: [], hadPendingBasket: true }).ok).toBe(true);
    expect(checkReply({ text: "Your order #1005 has been confirmed and ships soon", createdOrders: [], knownOrderNumbers: [1005], hadPendingBasket: false }).ok).toBe(true);
    expect(checkReply({ text: "Shall I confirm the order? Total $72", createdOrders: [], knownOrderNumbers: [], hadPendingBasket: true }).ok).toBe(true);
  });
});

describe("WhatsApp formatting", () => {
  it("converts Markdown to WhatsApp style", () => {
    expect(toWhatsApp("**Total:** $72\n### Summary\n* Dress\n\n\n\nThanks")).toBe("*Total:* $72\n*Summary*\n• Dress\n\nThanks");
  });
});
