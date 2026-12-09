import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseWebhook, validSignature } from "@/lib/whatsapp";
import { decrypt, encrypt } from "@/lib/crypto";
import { isDailyQuota, retryDelayMs } from "@/lib/ai/gemini";

describe("Gemini rate limits", () => {
  it("reads the wait time Gemini asks for", () => {
    expect(retryDelayMs('... "retryDelay":"16s" ...')).toBe(16000);
    expect(retryDelayMs("Please retry in 16.656753114s.")).toBe(16657);
    expect(retryDelayMs("no hint")).toBeUndefined();
  });
  it("tells per-minute limits (wait) from daily limits (don't wait)", () => {
    expect(isDailyQuota('"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"')).toBe(false);
    expect(isDailyQuota('"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"')).toBe(true);
    expect(isDailyQuota('"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier" "quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"')).toBe(false);
    expect(isDailyQuota("You exceeded your current quota per day")).toBe(false);
  });
});

const body = {
  object: "whatsapp_business_account",
  entry: [
    {
      changes: [
        {
          value: {
            metadata: { phone_number_id: "111" },
            contacts: [{ wa_id: "201000000001", profile: { name: "Mona" } }],
            messages: [
              { id: "wamid.1", from: "201000000001", timestamp: "1765000000", type: "text", text: { body: "Hi" } },
              { id: "wamid.2", from: "201000000001", type: "interactive", interactive: { button_reply: { title: "Yes" } } },
              { id: "wamid.3", from: "201000000001", type: "audio", audio: { id: "media-77", mime_type: "audio/ogg; codecs=opus", voice: true } },
            ],
            statuses: [{ id: "wamid.out", status: "read" }],
          },
        },
      ],
    },
  ],
};

describe("WhatsApp webhook", () => {
  it("parses messages, contact names and statuses", () => {
    const r = parseWebhook(body, "111");
    expect(r.messages.map((m) => m.text)).toEqual(["Hi", "Yes", ""]);
    expect(r.messages[2].audio).toEqual({ id: "media-77", mimeType: "audio/ogg; codecs=opus" });
    expect(r.messages[0].name).toBe("Mona");
    expect(r.messages[0].timestamp).toBe(1765000000000);
    expect(r.statuses).toEqual([{ id: "wamid.out", status: "read", error: undefined }]);
  });

  it("ignores events for another phone number and other objects", () => {
    expect(parseWebhook(body, "222").messages).toHaveLength(0);
    expect(parseWebhook({ object: "page" }).messages).toHaveLength(0);
    expect(parseWebhook(null).messages).toHaveLength(0);
  });

  it("verifies Meta's signature", () => {
    const raw = JSON.stringify(body);
    const sig = `sha256=${createHmac("sha256", "app-secret").update(raw).digest("hex")}`;
    expect(validSignature(raw, sig, "app-secret")).toBe(true);
    expect(validSignature(raw, sig, "wrong")).toBe(false);
    expect(validSignature(`${raw} `, sig, "app-secret")).toBe(false);
    expect(validSignature(raw, null, "app-secret")).toBe(false);
  });
});

describe("secret storage", () => {
  it("encrypts and decrypts, and rejects tampering", () => {
    const enc = encrypt("sk-live-123");
    expect(enc).not.toContain("sk-live");
    expect(decrypt(enc)).toBe("sk-live-123");
    const parts = enc.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(decrypt(parts.join(":"))).toBeNull();
  });
});
