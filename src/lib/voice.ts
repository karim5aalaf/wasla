import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { providerKey, providers } from "./ai";
import { ProviderError } from "./ai/types";
import { addSystemNote, setMessageBody } from "./messaging";
import { note } from "./notes";
import { getSecret, getSettings, type AiProvider } from "./settings";
import { saveAudio } from "./uploads";

/** What the assistant sees when a voice note couldn't be turned into text. */
export const VOICE_UNREADABLE = "[The customer sent a voice note that couldn't be understood. Ask them kindly to type their message.]";

/** Pick an AI that can listen: the main provider if it can, otherwise any other one with a saved key. */
export async function pickTranscriber(): Promise<{ provider: AiProvider; apiKey: string; model: string } | null> {
  const ai = await getSettings("ai");
  const order: AiProvider[] = [ai.provider, "gemini", "openai"];
  for (const p of order) {
    if (!providers[p].transcribe) continue;
    const apiKey = await getSecret(providerKey[p]);
    if (apiKey) return { provider: p, apiKey, model: ai.models[p] };
  }
  return null;
}

/**
 * Save the recording on an already-stored customer message, transcribe it, and put the
 * transcript in the message body so both the team and the assistant can read it.
 */
export async function processVoiceNote(opts: { messageId: number; conversationId: number; audio: Buffer; mimeType: string; audioUrl?: string }) {
  const { messageId, conversationId, audio, mimeType } = opts;
  const ai = await getSettings("ai");
  if (!opts.audioUrl) {
    const url = await saveAudio(audio, mimeType);
    await db.update(schema.messages).set({ audioUrl: url }).where(eq(schema.messages.id, messageId));
  }
  if (!ai.voiceNotes) {
    await setMessageBody(messageId, conversationId, "", "🎤");
    return;
  }
  const who = await pickTranscriber();
  if (!who) {
    await addSystemNote(conversationId, note("note.voiceFailed", { e: "no Gemini or OpenAI key" }));
    return;
  }
  try {
    const transcript = await providers[who.provider].transcribe!({ apiKey: who.apiKey, model: who.model, audio, mimeType });
    await setMessageBody(messageId, conversationId, transcript, `🎤 ${transcript}`);
    if (!transcript) await addSystemNote(conversationId, note("note.voiceFailed", { e: "no clear speech" }));
  } catch (err) {
    const msg = err instanceof ProviderError ? err.message : "transcription failed";
    if (!(err instanceof ProviderError)) console.error("[wasla] voice note", err);
    await addSystemNote(conversationId, note("note.voiceFailed", { e: msg }));
  }
}
