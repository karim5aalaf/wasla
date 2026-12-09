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
}

/** Error with a message that is safe to show the store owner. */
export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly kind: "auth" | "rate_limit" | "bad_request" | "unavailable" | "unknown",
  ) {
    super(message);
  }
}

export const MAX_STEPS = 8;
