import Anthropic from "@anthropic-ai/sdk";
import { MAX_STEPS, ProviderError, tooManySteps, type Provider, type RunInput, type RunResult } from "./types";

// Models that accept server-side refusal fallbacks and the effort setting.
const FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);
const supportsEffort = (model: string) => /^claude-(opus|sonnet|haiku|fable)-5/.test(model);

function wrap(err: unknown): never {
  if (err instanceof Anthropic.AuthenticationError) throw new ProviderError("The Claude API key is invalid.", "auth");
  if (err instanceof Anthropic.PermissionDeniedError)
    throw new ProviderError("This Claude API key has no access to the selected model.", "auth");
  if (err instanceof Anthropic.NotFoundError) throw new ProviderError("The selected Claude model was not found.", "bad_request");
  if (err instanceof Anthropic.RateLimitError)
    throw new ProviderError("Claude rate limit reached or credit exhausted. Try again shortly.", "rate_limit");
  if (err instanceof Anthropic.BadRequestError) throw new ProviderError(`Claude rejected the request: ${err.message}`, "bad_request");
  if (err instanceof Anthropic.APIError) throw new ProviderError(`Claude is unavailable (${err.status ?? "network"}).`, "unavailable");
  throw err;
}

export const claude: Provider = {
  async run(input: RunInput): Promise<RunResult> {
    const client = new Anthropic({ apiKey: input.apiKey, maxRetries: 2, timeout: 90_000 });
    const tools: Anthropic.Beta.BetaTool[] = input.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters as Anthropic.Beta.BetaTool.InputSchema,
    }));
    const messages: Anthropic.Beta.BetaMessageParam[] = input.history.map((h) => ({ role: h.role, content: h.text }));
    const useFallback = FALLBACK_MODELS.has(input.model);
    const result: RunResult = { text: "", inputTokens: 0, outputTokens: 0, toolCalls: [] };

    const maxSteps = input.maxSteps ?? MAX_STEPS;
    for (let step = 0; step < maxSteps; step++) {
      const last = step === maxSteps - 1 && step > 0;
      let response: Anthropic.Beta.BetaMessage;
      try {
        response = await client.beta.messages.create({
          model: input.model,
          max_tokens: 16000,
          ...(useFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
          ...(supportsEffort(input.model) ? { output_config: { effort: "low" as const } } : {}),
          system: [
            { type: "text", text: input.system, cache_control: { type: "ephemeral" } },
            { type: "text", text: input.context },
          ],
          ...(tools.length ? { tools, ...(last ? { tool_choice: { type: "none" as const } } : {}) } : {}),
          messages,
        });
      } catch (err) {
        wrap(err);
      }
      result.inputTokens += response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0);
      result.outputTokens += response.usage.output_tokens;

      if (response.stop_reason === "refusal") return { ...result, refused: true };

      const text = response.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      const toolUses = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");

      if (response.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: response.content });
        continue;
      }
      if (toolUses.length === 0) return { ...result, text };

      messages.push({ role: "assistant", content: response.content });
      const toolResults: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const call of toolUses) {
        result.toolCalls.push(call.name);
        let content: string;
        let isError = false;
        try {
          content = await input.execute(call.name, (call.input ?? {}) as Record<string, unknown>);
        } catch (e) {
          content = e instanceof Error ? e.message : "Tool failed";
          isError = true;
        }
        toolResults.push({ type: "tool_result", tool_use_id: call.id, content, ...(isError ? { is_error: true } : {}) });
      }
      messages.push({ role: "user", content: toolResults });
    }
    throw tooManySteps(result.toolCalls);
  },

  async listModels(apiKey: string) {
    try {
      const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 20_000 });
      const ids: string[] = [];
      for await (const m of client.models.list()) ids.push(m.id);
      return ids;
    } catch (err) {
      wrap(err);
    }
  },
};
