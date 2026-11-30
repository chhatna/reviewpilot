import { SEVERITY_RANK, type Finding, type Severity } from "../domain/types.js";
import { analyzeFile } from "./diff.js";
import type { LlmProvider } from "./llm/provider.js";
import { BUILTIN_RULES } from "./rules/builtin.js";
import { runRules, type RuleEngineOptions } from "./rules/engine.js";
import type { Rule } from "./rules/rule.js";
import type { AnalyzedFile, ReviewInput, ReviewResult } from "./types.js";

export interface PipelineDeps {
  provider: LlmProvider;
  rules?: readonly Rule[];
  ruleOptions?: RuleEngineOptions;
  /** Millisecond clock; injectable for deterministic tests. */
  now?: () => number;
  onLlmError?: (err: unknown) => void;
}

/**
 * GitHub only accepts inline comments on lines that are part of the diff.
 * Model output is untrusted, so any location outside the diff is demoted to
 * a file-level (or PR-level) comment instead of failing the whole review.
 */
export function anchorFindings(findings: readonly Finding[], files: readonly AnalyzedFile[]): Finding[] {
  const addedByPath = new Map(files.map((f) => [f.path, new Set(f.addedLines.map((l) => l.newLine))]));
  return findings.map((f) => {
    if (f.filePath === null) return { ...f, line: null };
    const added = addedByPath.get(f.filePath);
    if (!added) return { ...f, filePath: null, line: null };
    if (f.line !== null && !added.has(f.line)) return { ...f, line: null };
    return f;
  });
}

/** Drop model findings that duplicate a rule finding at the same location and category. */
export function dedupeFindings(ruleFindings: readonly Finding[], llmFindings: readonly Finding[]): Finding[] {
  const key = (f: Finding) => `${f.filePath ?? ""}:${f.line ?? ""}:${f.category}`;
  const seen = new Set(ruleFindings.filter((f) => f.line !== null).map(key));
  return llmFindings.filter((f) => f.line === null || !seen.has(key(f)));
}

export function sortFindings(findings: readonly Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      (a.filePath ?? "").localeCompare(b.filePath ?? "") ||
      (a.line ?? 0) - (b.line ?? 0),
  );
}

export function countBySeverity(findings: readonly Finding[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;
  return counts;
}

export async function runReview(input: ReviewInput, deps: PipelineDeps): Promise<ReviewResult> {
  const now = deps.now ?? (() => performance.now());
  const started = now();

  const analyzed = input.files.map(analyzeFile);
  const ruleFindings = runRules(analyzed, deps.rules ?? BUILTIN_RULES, deps.ruleOptions);

  let narrative: string;
  let llmFindings: Finding[] = [];
  try {
    const response = await deps.provider.review({
      pr: input.pr,
      files: input.files,
      analyzed,
      ruleFindings,
    });
    narrative = response.summary;
    llmFindings = dedupeFindings(ruleFindings, anchorFindings(response.findings, analyzed));
  } catch (err) {
    deps.onLlmError?.(err);
    narrative = "AI review was unavailable for this run; showing rule-based findings only.";
  }

  const findings = sortFindings([...ruleFindings, ...llmFindings]);
  const counts = countBySeverity(findings);
  const breakdown = (Object.keys(counts) as Severity[])
    .filter((s) => counts[s] > 0)
    .map((s) => `${counts[s]} ${s}`)
    .join(", ");
  const headline =
    findings.length === 0 ? "No findings." : `${findings.length} finding(s): ${breakdown}.`;

  return {
    findings,
    summary: `${headline} ${narrative}`,
    provider: deps.provider.name,
    llmModel: deps.provider.model,
    durationMs: Math.round(now() - started),
  };
}
