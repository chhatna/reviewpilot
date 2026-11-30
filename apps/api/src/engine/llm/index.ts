import type { Config } from "../../config.js";
import { MockProvider } from "./mock.js";
import { OpenAiProvider } from "./openai.js";
import type { LlmProvider } from "./provider.js";

export function createProvider(config: Config): LlmProvider {
  switch (config.LLM_PROVIDER) {
    case "openai":
      return new OpenAiProvider({
        baseUrl: config.LLM_BASE_URL,
        apiKey: config.LLM_API_KEY,
        model: config.LLM_MODEL,
      });
    case "mock":
      return new MockProvider();
  }
}

export { MockProvider } from "./mock.js";
export { OpenAiProvider } from "./openai.js";
export { LlmError } from "./provider.js";
export type { LlmProvider, LlmReviewRequest, LlmReviewResponse } from "./provider.js";
