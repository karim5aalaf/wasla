import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const UPLOAD_DIR = path.join(process.cwd(), "data", "uploads");
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const MAX_UPLOAD = 5 * 1024 * 1024;

export class UploadError extends Error {}

/** Save an uploaded product photo and return its public URL. */
export async function saveImage(file: File): Promise<string> {
  const ext = TYPES[file.type];
  if (!ext) throw new UploadError("Photos must be JPG, PNG or WebP (WhatsApp can't show other formats).");
  if (file.size > MAX_UPLOAD) throw new UploadError("Photos must be 5 MB or smaller.");
  const bytes = Buffer.from(await file.arrayBuffer());
  // Check the file really is the image type it claims to be
  const sig = bytes.subarray(0, 12);
  const isJpg = sig[0] === 0xff && sig[1] === 0xd8;
  const isPng = sig.subarray(0, 4).toString("hex") === "89504e47";
  const isWebp = sig.subarray(0, 4).toString() === "RIFF" && sig.subarray(8, 12).toString() === "WEBP";
  if (!((ext === "jpg" && isJpg) || (ext === "png" && isPng) || (ext === "webp" && isWebp)))
    throw new UploadError("That file doesn't look like a valid image.");
  await mkdir(UPLOAD_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(UPLOAD_DIR, name), bytes);
  return `/uploads/${name}`;
}
