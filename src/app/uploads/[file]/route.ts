import { readFile } from "node:fs/promises";
import path from "node:path";
import { getUser } from "@/lib/auth";
import { UPLOAD_DIR } from "@/lib/uploads";

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  ogg: "audio/ogg",
  wav: "audio/wav",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  amr: "audio/amr",
  webm: "audio/webm",
};

/**
 * Product photos are public (WhatsApp downloads them from here).
 * Customers' voice notes are private: only signed-in team members can play them.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const match = /^[0-9a-f-]{36}\.([a-z0-9]{3,4})$/.exec(file);
  const type = match ? TYPES[match[1]] : undefined;
  if (!match || !type) return new Response("Not found", { status: 404 });
  const audio = type.startsWith("audio/");
  if (audio && !(await getUser())) return new Response("Not found", { status: 404 });
  try {
    const data = await readFile(path.join(/* turbopackIgnore: true */ UPLOAD_DIR, file));
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": type,
        "Cache-Control": audio ? "private, max-age=3600" : "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
