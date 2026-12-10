import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

// The folder is only known at runtime: tell the bundler not to trace (copy) the whole project for it.
export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), "data", "uploads");
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const MAX_UPLOAD = 5 * 1024 * 1024;

/** message is a translation key (see i18n "upload.*") */
export class UploadError extends Error {}

const AUDIO: Record<string, string> = {
  "audio/ogg": "ogg",
  "audio/opus": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/amr": "amr",
  "audio/webm": "webm",
};
export const MAX_AUDIO = 16 * 1024 * 1024;

/** Save a voice note and return its URL (served by /uploads). */
export async function saveAudio(bytes: Buffer, mimeType: string): Promise<string> {
  const ext = AUDIO[mimeType.split(";")[0].trim().toLowerCase()];
  if (!ext) throw new UploadError(`Unsupported audio type ${mimeType}`);
  if (bytes.length > MAX_AUDIO) throw new UploadError("Voice note is too large.");
  await mkdir(UPLOAD_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(/* turbopackIgnore: true */ UPLOAD_DIR, name), bytes);
  return `/uploads/${name}`;
}

/** Save an uploaded product photo and return its public URL. */
export async function saveImage(file: File): Promise<string> {
  const ext = TYPES[file.type];
  if (!ext) throw new UploadError("upload.type");
  if (file.size > MAX_UPLOAD) throw new UploadError("upload.size");
  const bytes = Buffer.from(await file.arrayBuffer());
  // Check the file really is the image type it claims to be
  const sig = bytes.subarray(0, 12);
  const isJpg = sig[0] === 0xff && sig[1] === 0xd8;
  const isPng = sig.subarray(0, 4).toString("hex") === "89504e47";
  const isWebp = sig.subarray(0, 4).toString() === "RIFF" && sig.subarray(8, 12).toString() === "WEBP";
  if (!((ext === "jpg" && isJpg) || (ext === "png" && isPng) || (ext === "webp" && isWebp)))
    throw new UploadError("upload.invalid");
  await mkdir(UPLOAD_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(/* turbopackIgnore: true */ UPLOAD_DIR, name), bytes);
  return `/uploads/${name}`;
}
