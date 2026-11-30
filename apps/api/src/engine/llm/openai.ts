import {
  LlmError,
  llmOutputSchema,
  toLlmFindings,
  type LlmProvider,
  type LlmReviewRequest,
  type LlmReviewResponse,
} from "./provider.js";

export interface OpenAiProviderOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Upper bound on diff characters sent to the model. */
  maxPatchChars?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

const SYSTEM_PROMPT = `You are a senior software engineer reviewing a GitHub pull request.
Focus on architecture and design, maintainability, performance, and correctness.
Do not repeat issues listed under "Already reported"; add only new, specific observations.
Prefer a few high-value comments over many minor ones. Do not comment on formatting.
Respond with JSON only, matching:
{"summary": string, "findings": [{"category": "architecture"|"performance"|"maintainability"|"bug"|"security"|"style",
 "severity": "info"|"low"|"medium"|"high"|"critical", "title": string, "message": string,
 "filePath": string|null, "line": number|null, "suggestion": string|null}]}
"line" must be a line number in the new version of the file, taken from the diff.`;

/** Build the user message, truncating patches so the prompt stays within budget. */
export function buildPrompt(request: LlmReviewRequest, maxPatchChars: number): string {
  const parts: string[] = [];
  parts.push(`Pull request #${request.pr.number}: ${request.pr.title ?? "(untitled)"}`);
  parts.push(`Repository: ${request.pr.repo.owner}/${request.pr.repo.name}`);

  if (request.ruleFindings.length > 0) {
    parts.push("\nAlready reported:");
    for (const f of request.ruleFindings) {
      parts.push(`- [${f.ruleId}] ${f.filePath ?? "(general)"}:${f.line ?? "-"} ${f.title}`);
    }
  }

  parts.push("\nChanged files:");
  let budget = maxPatchChars;
  let omitted = 0;
  for (const file of request.files) {
    const header = `\n--- ${file.path} (${file.status}, +${file.additions}/-${file.deletions})`;
    if (!file.patch) {
      parts.push(`${header}\n(no textual diff)`);
      continue;
    }
    if (budget <= 0) {
      omitted++;
      continue;
    }
    const patch = file.patch.length > budget ? `${file.patch.slice(0, budget)}\n…(truncated)` : file.patch;
    budget -= patch.length;
    parts.push(`${header}\n${patch}`);
  }
  if (omitted > 0) {
    parts.push(`\n(${omitted} more file diff(s) omitted to stay within the input budget)`);
  }

  return parts.join("\n");
}

export class OpenAiProvider implements LlmProvider {
  readonly name = "openai";
  readonly model: string;
  private readonly options: Required<Omit<OpenAiProviderOptions, "fetch">> & { fetch: typeof fetch };

  constructor(options: OpenAiProviderOptions) {
    if (!options.apiKey) {
      throw new LlmError("LLM_API_KEY is required for the openai provider");
    }
    this.model = options.model;
    this.options = {
      maxPatchChars: 60_000,
      timeoutMs: 60_000,
      ...options,
      fetch: options.fetch ?? fetch,
    };
  }

  async review(request: LlmReviewRequest): Promise<LlmReviewResponse> {
    const url = `${this.options.baseUrl.replace(/\/$/, "")}/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs);

    let response: Response;
    try {
      response = await this.options.fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.options.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: buildPrompt(request, this.options.maxPatchChars) },
          ],
        }),
      });
    } catch (err) {
      throw new LlmError("LLM request failed", { cause: err });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new LlmError(`LLM request returned HTTP ${response.status}: ${body.slice(0, 500)}`);
    }

    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      throw new LlmError("LLM response contained no message content");
    }

    let json: unknown;
    try {
      json = JSON.parse(content);
    } catch (err) {
      throw new LlmError("LLM response was not valid JSON", { cause: err });
    }

    const parsed = llmOutputSchema.safeParse(json);
    if (!parsed.success) {
      throw new LlmError(`LLM response did not match the expected schema: ${parsed.error.message}`);
    }

    return { summary: parsed.data.summary, findings: toLlmFindings(parsed.data) };
  }
}
