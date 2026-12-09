import OpenAI, { toFile } from "openai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";
import { MAX_STEPS, ProviderError, tooManySteps, type Provider, type RunInput, type RunResult } from "./types";

function wrap(err: unknown): never {
  if (err instanceof OpenAI.AuthenticationError) throw new ProviderError("The OpenAI API key is invalid.", "auth");
  if (err instanceof OpenAI.PermissionDeniedError)
    throw new ProviderError("This OpenAI key has no access to the selected model.", "auth");
  if (err instanceof OpenAI.NotFoundError) throw new ProviderError("The selected OpenAI model was not found.", "bad_request");
  if (err instanceof OpenAI.RateLimitError)
    throw new ProviderError("OpenAI rate limit reached or quota exhausted. Try again shortly.", "rate_limit");
  if (err instanceof OpenAI.BadRequestError) throw new ProviderError(`OpenAI rejected the request: ${err.message}`, "bad_request");
  if (err instanceof OpenAI.APIError) throw new ProviderError(`OpenAI is unavailable (${err.status ?? "network"}).`, "unavailable");
  throw err;
}

export const openai: Provider = {
  async run(input: RunInput): Promise<RunResult> {
    const client = new OpenAI({ apiKey: input.apiKey, maxRetries: 2, timeout: 90_000 });
    const tools: ChatCompletionTool[] = input.tools.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: `${input.system}\n\n${input.context}` },
      ...input.history.map((h): ChatCompletionMessageParam => ({ role: h.role, content: h.text })),
    ];
    const result: RunResult = { text: "", inputTokens: 0, outputTokens: 0, toolCalls: [] };

    const maxSteps = input.maxSteps ?? MAX_STEPS;
    for (let step = 0; step < maxSteps; step++) {
      const last = step === maxSteps - 1 && step > 0;
      let completion: OpenAI.Chat.Completions.ChatCompletion;
      try {
        completion = await client.chat.completions.create({
          model: input.model,
          messages,
          ...(tools.length ? { tools, ...(last ? { tool_choice: "none" as const } : {}) } : {}),
          max_completion_tokens: 16000,
        });
      } catch (err) {
        wrap(err);
      }
      result.inputTokens += completion.usage?.prompt_tokens ?? 0;
      result.outputTokens += completion.usage?.completion_tokens ?? 0;
      const choice = completion.choices[0];
      if (!choice) throw new ProviderError("OpenAI returned no answer.", "unknown");
      const msg = choice.message;
      if (msg.refusal) return { ...result, refused: true };
      const calls = (msg.tool_calls ?? []).filter((c) => c.type === "function");
      if (calls.length === 0) return { ...result, text: (msg.content ?? "").trim() };

      messages.push({ role: "assistant", content: msg.content ?? null, tool_calls: calls });
      for (const call of calls) {
        result.toolCalls.push(call.function.name);
        let content: string;
        try {
          const args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
          content = await input.execute(call.function.name, args);
        } catch (e) {
          content = `Error: ${e instanceof Error ? e.message : "tool failed"}`;
        }
        messages.push({ role: "tool", tool_call_id: call.id, content });
      }
    }
    throw tooManySteps(result.toolCalls);
  },

  async transcribe({ apiKey, audio, mimeType }) {
    try {
      const client = new OpenAI({ apiKey, maxRetries: 2, timeout: 60_000 });
      const ext = mimeType.includes("ogg") ? "ogg" : mimeType.includes("wav") ? "wav" : mimeType.includes("mpeg") ? "mp3" : mimeType.includes("webm") ? "webm" : "m4a";
      const result = await client.audio.transcriptions.create({
        file: await toFile(audio, `voice.${ext}`, { type: mimeType.split(";")[0] }),
        model: "gpt-transcribe",
        // A short context hint only: these models treat the prompt as earlier transcript text
        prompt: "A customer's voice note to an online shop, in Arabic (any dialect) or English.",
      });
      return result.text.trim();
    } catch (err) {
      wrap(err);
    }
  },

  async listModels(apiKey: string) {
    try {
      const client = new OpenAI({ apiKey, maxRetries: 1, timeout: 20_000 });
      const ids: string[] = [];
      for await (const m of client.models.list()) ids.push(m.id);
      return ids.filter((id) => /^(gpt|o\d|chatgpt)/.test(id)).sort();
    } catch (err) {
      wrap(err);
    }
  },
};
