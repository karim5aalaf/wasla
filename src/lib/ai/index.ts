import "server-only";
import type { AiProvider, SecretName } from "../settings";
import { claude } from "./claude";
import { gemini } from "./gemini";
import { openai } from "./openai";
import type { Provider } from "./types";

export const providers: Record<AiProvider, Provider> = { claude, openai, gemini };

export const providerKey: Record<AiProvider, SecretName> = {
  claude: "anthropicKey",
  openai: "openaiKey",
  gemini: "geminiKey",
};

export const providerLabel: Record<AiProvider, string> = {
  claude: "Claude (Anthropic)",
  openai: "OpenAI",
  gemini: "Google Gemini",
};
