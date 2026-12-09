import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

function appSecret(): string {
  const s = process.env.APP_SECRET;
  if (!s || s.length < 32) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("APP_SECRET must be set to a random string of at least 32 characters.");
    }
    return "dev-only-insecure-secret-change-me-please-0123456789";
  }
  return s;
}

function key(label: string): Buffer {
  return createHash("sha256").update(`${label}:${appSecret()}`).digest();
}

/** Key used to sign login sessions. */
export function sessionKey(): Uint8Array {
  return new Uint8Array(key("session"));
}

/** Encrypt a secret (API key, token) for storage in the database. */
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key("secrets"), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${data.toString("base64")}`;
}

export function decrypt(stored: string): string | null {
  try {
    const [v, iv, tag, data] = stored.split(":");
    if (v !== "v1") return null;
    const decipher = createDecipheriv("aes-256-gcm", key("secrets"), Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** Show only the last 4 characters of a secret. */
export function mask(secret: string | null | undefined): string {
  if (!secret) return "";
  return secret.length <= 8 ? "••••" : `••••••••${secret.slice(-4)}`;
}
