import { ApiError, GoogleGenAI, type Content, type Part } from "@google/genai";
import { MAX_STEPS, ProviderError, type Provider, type RunInput, type RunResult } from "./types";

function wrap(err: unknown): never {
  if (err instanceof ApiError) {
    if (err.status === 400 && /api key/i.test(err.message)) throw new ProviderError("The Gemini API key is invalid.", "auth");
    if (err.status === 401 || err.status === 403) throw new ProviderError("The Gemini API key is invalid or not allowed.", "auth");
    if (err.status === 404) throw new ProviderError("The selected Gemini model was not found.", "bad_request");
    if (err.status === 429) throw new ProviderError("Gemini rate limit or free-tier quota reached. Try again shortly.", "rate_limit");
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

    for (let step = 0; step < (input.maxSteps ?? MAX_STEPS); step++) {
      let response;
      try {
        response = await ai.models.generateContent({
          model: input.model,
          contents,
          config: {
            systemInstruction: `${input.system}\n\n${input.context}`,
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
                }
              : {}),
          },
        });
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
    throw new ProviderError("The assistant took too many steps to answer.", "unknown");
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
