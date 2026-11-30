import { SEVERITIES, type Finding, type Severity } from "../domain/types.js";
import type { ReviewResult } from "../engine/types.js";
import type { ReviewComment, ReviewEvent, ReviewSubmission } from "./gateway.js";

const SEVERITY_LABEL: Record<Severity, string> = {
  critical: "🔴 Critical",
  high: "🟠 High",
  medium: "🟡 Medium",
  low: "🔵 Low",
  info: "⚪ Info",
};

const SOURCE_LABEL = { rule: "best-practice rule", llm: "AI reviewer" } as const;

/** Markdown body for a single inline comment. */
export function formatComment(finding: Finding): string {
  const lines = [`**${SEVERITY_LABEL[finding.severity]} · ${finding.title}**`, "", finding.message];
  if (finding.suggestion) lines.push("", `> **Suggestion:** ${finding.suggestion}`);
  lines.push("", `<sub>${finding.ruleId} · ${SOURCE_LABEL[finding.source]}</sub>`);
  return lines.join("\n");
}

/** Inline comments for findings that anchor to a specific added line. */
export function toReviewComments(findings: readonly Finding[]): ReviewComment[] {
  return findings
    .filter((f): f is Finding & { filePath: string; line: number } => f.filePath !== null && f.line !== null)
    .map((f) => ({ path: f.filePath, line: f.line, side: "RIGHT", body: formatComment(f) }));
}

/** Findings without a line anchor are summarized in the review body instead. */
export function formatBody(result: ReviewResult): string {
  const unanchored = result.findings.filter((f) => f.filePath === null || f.line === null);
  const lines: string[] = ["## 🤖 reviewpilot", "", result.summary];

  if (unanchored.length > 0) {
    lines.push("", "### General observations", "");
    for (const f of unanchored) {
      const where = f.filePath ? ` _(${f.filePath})_` : "";
      lines.push(`- ${SEVERITY_LABEL[f.severity]} **${f.title}**${where} — ${f.message}`);
      if (f.suggestion) lines.push(`  - _Suggestion:_ ${f.suggestion}`);
    }
  }

  const counts = countBySeverity(result.findings);
  const table = SEVERITIES.filter((s) => counts[s] > 0)
    .map((s) => `${SEVERITY_LABEL[s]}: ${counts[s]}`)
    .join(" · ");
  if (table) lines.push("", "---", "", table);

  lines.push(
    "",
    `<sub>reviewpilot · ${result.provider}${result.llmModel ? ` (${result.llmModel})` : ""} · ${result.durationMs}ms</sub>`,
  );
  return lines.join("\n");
}

function countBySeverity(findings: readonly Finding[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;
  return counts;
}

/** Recommend REQUEST_CHANGES only when something high/critical was found. */
export function recommendEvent(findings: readonly Finding[]): ReviewEvent {
  return findings.some((f) => f.severity === "high" || f.severity === "critical")
    ? "REQUEST_CHANGES"
    : "COMMENT";
}

export function toReviewSubmission(
  result: ReviewResult,
  commitId: string,
  options: { event?: ReviewEvent } = {},
): ReviewSubmission {
  return {
    commitId,
    event: options.event ?? recommendEvent(result.findings),
    body: formatBody(result),
    comments: toReviewComments(result.findings),
  };
}
