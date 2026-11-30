import { z } from "zod";
import { CATEGORIES, SEVERITIES } from "../../domain/types.js";
import type { Finding, PullRequestRef } from "../../domain/types.js";
import type { AnalyzedFile, ChangedFile } from "../types.js";

export interface LlmReviewRequest {
  pr: PullRequestRef;
  files: readonly ChangedFile[];
  analyzed: readonly AnalyzedFile[];
  /** Findings already produced by the rule engine, so the model does not repeat them. */
  ruleFindings: readonly Finding[];
}

export interface LlmReviewResponse {
  /** Short narrative overview of the change. */
  summary: string;
  findings: Finding[];
}

export interface LlmProvider {
  readonly name: string;
  readonly model: string | null;
  review(request: LlmReviewRequest): Promise<LlmReviewResponse>;
}

export class LlmError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "LlmError";
  }
}

/** Shape the model is asked to return; validated before anything is trusted. */
export const llmOutputSchema = z.object({
  summary: z.string(),
  findings: z
    .array(
      z.object({
        category: z.enum(CATEGORIES),
        severity: z.enum(SEVERITIES),
        title: z.string().min(1).max(200),
        message: z.string().min(1),
        filePath: z.string().nullish(),
        line: z.number().int().positive().nullish(),
        suggestion: z.string().nullish(),
      }),
    )
    .default([]),
});

export type LlmOutput = z.infer<typeof llmOutputSchema>;

/** Convert validated model output into engine findings with stable rule IDs. */
export function toLlmFindings(output: LlmOutput): Finding[] {
  return output.findings.map((f) => ({
    ruleId: `LLM-${f.category.toUpperCase()}`,
    source: "llm",
    category: f.category,
    severity: f.severity,
    title: f.title,
    message: f.message,
    filePath: f.filePath ?? null,
    line: f.line ?? null,
    suggestion: f.suggestion ?? null,
  }));
}
