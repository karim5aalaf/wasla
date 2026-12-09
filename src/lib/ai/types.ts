export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema for the tool input (type: "object"). */
  parameters: Record<string, unknown>;
}

export type ToolExecutor = (name: string, input: Record<string, unknown>) => Promise<string>;

export interface RunInput {
  apiKey: string;
  model: string;
  /** Stable instructions (cacheable). */
  system: string;
  /** Per-conversation context that changes between requests. */
  context: string;
  history: ChatTurn[];
  tools: ToolSpec[];
  execute: ToolExecutor;
  maxSteps?: number;
}

export interface RunResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  toolCalls: string[];
  /** The provider declined to answer (safety). */
  refused?: boolean;
}

export interface Provider {
  run(input: RunInput): Promise<RunResult>;
  listModels(apiKey: string): Promise<string[]>;
  /** Voice note → text in the speaker's own language/dialect. Missing = this provider can't listen. */
  transcribe?(input: { apiKey: string; model: string; audio: Buffer; mimeType: string }): Promise<string>;
}

export const TRANSCRIBE_PROMPT =
  "Transcribe this WhatsApp voice note from a shop customer exactly as spoken, in the original language and dialect (for example Egyptian Arabic in Arabic script). Return only the transcript, no notes. If there is no clear speech, return an empty string.";

/** Error with a message that is safe to show the store owner. */
export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly kind: "auth" | "rate_limit" | "bad_request" | "unavailable" | "unknown",
    /** How long the provider asked us to wait before retrying, if it said. */
    public readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

/** Model calls per customer message. On the last one, tools are switched off so the model must answer in words. */
export const MAX_STEPS = 8;

export function tooManySteps(toolCalls: string[]) {
  return new ProviderError(`The assistant used too many steps without answering (${toolCalls.join(", ")}).`, "unknown");
}
