import "server-only";
import { providerKey, providers } from "./ai";
import { ProviderError } from "./ai/types";
import { addSystemNote, setMessageBody } from "./messaging";
import { note } from "./notes";
import { getSecret, getSettings, type AiProvider } from "./settings";
import { saveAudio } from "./uploads";

/** What the assistant sees when a voice note couldn't be turned into text. */
export const VOICE_UNREADABLE = "[The customer sent a voice note that couldn't be understood. Ask them kindly to type their message.]";

/** Pick an AI that can listen: the main provider if it can, otherwise any other one with a saved key. */
export async function pickTranscriber(): Promise<{ provider: AiProvider; apiKey: string; model: string; backup: string } | null> {
  const ai = await getSettings("ai");
  const order: AiProvider[] = [ai.provider, "gemini", "openai"];
  for (const p of order) {
    if (!providers[p].transcribe) continue;
    const apiKey = await getSecret(providerKey[p]);
    if (apiKey) return { provider: p, apiKey, model: ai.models[p], backup: ai.backupModels[p]?.trim() ?? "" };
  }
  return null;
}

/**
 * Save the recording of an already-stored customer message, transcribe it, then store the
 * recording link and the transcript together. Until then the message has no audio link,
 * which the dashboard shows as "voice note…" (in progress), not as a failure.
 */
export async function processVoiceNote(opts: { messageId: number; conversationId: number; audio: Buffer; mimeType: string }) {
  const { messageId, conversationId, audio, mimeType } = opts;
  const ai = await getSettings("ai");
  let audioUrl: string | null = null;
  try {
    audioUrl = await saveAudio(audio, mimeType);
  } catch (e) {
    console.error("[wasla] could not save voice note", e);
  }
  const finish = (body: string) => setMessageBody(messageId, conversationId, body, `🎤 ${body}`.trim(), audioUrl);

  if (!ai.voiceNotes) return finish("");
  const who = await pickTranscriber();
  if (!who) {
    await finish("");
    await addSystemNote(conversationId, note("note.voiceFailed", { e: "no Gemini or OpenAI key" }));
    return;
  }
  const transcribe = (model: string) => providers[who.provider].transcribe!({ apiKey: who.apiKey, model, audio, mimeType });
  try {
    let transcript: string;
    try {
      transcript = await transcribe(who.model);
    } catch (err) {
      // Main model busy or over its limit: try the backup model once, like text replies do
      const transient = err instanceof ProviderError && (err.kind === "rate_limit" || err.kind === "unavailable");
      if (!transient || !who.backup || who.backup === who.model) throw err;
      transcript = await transcribe(who.backup);
    }
    await finish(transcript);
    if (!transcript) await addSystemNote(conversationId, note("note.voiceFailed", { e: "no clear speech" }));
  } catch (err) {
    const msg = err instanceof ProviderError ? err.message : "transcription failed";
    if (!(err instanceof ProviderError)) console.error("[wasla] voice note", err);
    await finish("");
    await addSystemNote(conversationId, note("note.voiceFailed", { e: msg }));
  }
}
