import { ApiError, FunctionCallingConfigMode, GoogleGenAI, ThinkingLevel, type Content, type Part } from "@google/genai";
import { MAX_STEPS, ProviderError, tooManySteps, TRANSCRIBE_PROMPT, type Provider, type RunInput, type RunResult } from "./types";

/** Gemini says how long to wait, e.g. "retryDelay":"16s" or "Please retry in 16.6s". */
export function retryDelayMs(message: string): number | undefined {
  const m = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(message) ?? /retry in (\d+(?:\.\d+)?)s/i.exec(message);
  return m ? Math.ceil(Number(m[1]) * 1000) : undefined;
}

/** True only when every quota Gemini reports as exceeded is a per-day quota (waiting won't help). */
export function isDailyQuota(message: string): boolean {
  const ids = [...message.matchAll(/"quotaId"\s*:\s*"([^"]+)"/g)].map((m) => m[1]);
  return ids.length > 0 && ids.every((id) => /PerDay/i.test(id));
}

const MAX_WAIT_MS = 45_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Free-tier keys have low per-minute limits: wait as Gemini asks, up to MAX_WAIT_MS in total. */
async function withRetry<T>(fn: () => Promise<T>, budget: { waitedMs: number }): Promise<T> {
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      const transient = err instanceof ApiError && (err.status === 429 || err.status === 503 || err.status === 500);
      if (!transient || isDailyQuota(err.message)) throw err;
      console.warn(`[wasla] Gemini ${err.status}, retrying: ${err.message.match(/"quotaId"\s*:\s*"([^"]+)"/)?.[1] ?? err.message.slice(0, 120)}`);
      const wait = Math.min(retryDelayMs(err.message) ?? 5_000, 30_000) + 500;
      if (budget.waitedMs + wait > MAX_WAIT_MS) throw err;
      budget.waitedMs += wait;
      await sleep(wait);
    }
  }
}

function wrap(err: unknown): never {
  if (err instanceof ApiError) {
    if (err.status === 400 && /api key/i.test(err.message)) throw new ProviderError("The Gemini API key is invalid.", "auth");
    if (err.status === 401 || err.status === 403) throw new ProviderError("The Gemini API key is invalid or not allowed.", "auth");
    if (err.status === 404) throw new ProviderError("The selected Gemini model was not found.", "bad_request");
    if (err.status === 429)
      throw new ProviderError(
        isDailyQuota(err.message)
          ? "Gemini's daily free-tier limit is used up. It resets tomorrow, or add billing to your Google AI key."
          : "Gemini's per-minute limit was reached and didn't clear in time. Try again in a minute.",
        "rate_limit",
        retryDelayMs(err.message),
      );
    if (err.status === 400) throw new ProviderError(`Gemini rejected the request: ${err.message}`, "bad_request");
    throw new ProviderError(`Gemini is unavailable (${err.status}).`, "unavailable");
  }
  throw err;
}

export const gemini: Provider = {
  async run(input: RunInput): Promise<RunResult> {
    const ai = new GoogleGenAI({ apiKey: input.apiKey });
    const contents: Content[] = input.history.map((h) => ({
      role: h.role === "assistant" ? "model" : "user",
      parts: [{ text: h.text }],
    }));
    const result: RunResult = { text: "", inputTokens: 0, outputTokens: 0, toolCalls: [] };
    const budget = { waitedMs: 0 };

    const maxSteps = input.maxSteps ?? MAX_STEPS;
    for (let step = 0; step < maxSteps; step++) {
      const last = step === maxSteps - 1 && step > 0;
      let response;
      try {
        response = await withRetry(() => ai.models.generateContent({
          model: input.model,
          contents,
          config: {
            systemInstruction: `${input.system}\n\n${input.context}`,
            // Gemini 3 models think before answering; "low" keeps chat replies quick.
            ...(/^gemini-3/.test(input.model) ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            ...(input.tools.length
              ? {
                  tools: [
                    {
                      functionDeclarations: input.tools.map((t) => ({
                        name: t.name,
                        description: t.description,
                        parametersJsonSchema: t.parameters,
                      })),
                    },
                  ],
                  ...(last ? { toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.NONE } } } : {}),
                }
              : {}),
          },
        }), budget);
      } catch (err) {
        wrap(err);
      }
      result.inputTokens += response.usageMetadata?.promptTokenCount ?? 0;
      result.outputTokens += response.usageMetadata?.candidatesTokenCount ?? 0;

      const candidate = response.candidates?.[0];
      if (!candidate?.content) {
        const blocked = response.promptFeedback?.blockReason || candidate?.finishReason === "SAFETY";
        if (blocked) return { ...result, refused: true };
        throw new ProviderError("Gemini returned an empty answer.", "unknown");
      }
      const calls = response.functionCalls ?? [];
      if (calls.length === 0) return { ...result, text: (response.text ?? "").trim() };

      // Keep the model turn exactly as returned (it may carry thought signatures).
      contents.push(candidate.content);
      const parts: Part[] = [];
      for (const call of calls) {
        const name = call.name ?? "";
        result.toolCalls.push(name);
        let output: string;
        try {
          output = await input.execute(name, (call.args ?? {}) as Record<string, unknown>);
        } catch (e) {
          output = `Error: ${e instanceof Error ? e.message : "tool failed"}`;
        }
        parts.push({ functionResponse: { id: call.id, name, response: { result: output } } });
      }
      contents.push({ role: "user", parts });
    }
    throw tooManySteps(result.toolCalls);
  },

  async transcribe({ apiKey, model, audio, mimeType }) {
    const ai = new GoogleGenAI({ apiKey });
    try {
      const response = await withRetry(
        () =>
          ai.models.generateContent({
            model,
            contents: [
              {
                role: "user",
                parts: [{ inlineData: { mimeType: mimeType.split(";")[0], data: audio.toString("base64") } }, { text: TRANSCRIBE_PROMPT }],
              },
            ],
            config: /^gemini-3/.test(model) ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {},
          }),
        { waitedMs: 0 },
      );
      return (response.text ?? "").trim();
    } catch (err) {
      wrap(err);
    }
  },

  async listModels(apiKey: string) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const ids: string[] = [];
      const pager = await ai.models.list();
      for await (const m of pager) {
        if (m.name && (m.supportedActions ?? []).includes("generateContent")) ids.push(m.name.replace(/^models\//, ""));
      }
      return ids.filter((id) => id.startsWith("gemini")).sort();
    } catch (err) {
      wrap(err);
    }
  },
};
