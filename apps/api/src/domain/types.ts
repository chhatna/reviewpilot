/**
 * Core domain vocabulary shared across the pipeline, store, and API.
 * Keeping these as `const` tuples lets us derive both the TypeScript union
 * types and runtime validators (zod) from a single source of truth.
 */

export const SEVERITIES = ["info", "low", "medium", "high", "critical"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** Ordinal weight for sorting and "highest severity" calculations. */
export const SEVERITY_RANK: Record<Severity, number> = {
  info: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export const CATEGORIES = [
  "security",
  "architecture",
  "performance",
  "maintainability",
  "bug",
  "style",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Whether a finding came from the deterministic rule engine or the LLM. */
export const FINDING_SOURCES = ["rule", "llm"] as const;
export type FindingSource = (typeof FINDING_SOURCES)[number];

/** Lifecycle of a finding once surfaced to the author. */
export const FINDING_STATUSES = ["open", "accepted", "dismissed"] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

export const REVIEW_STATUSES = ["pending", "completed", "failed"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export interface RepoRef {
  owner: string;
  name: string;
}

export interface PullRequestRef {
  repo: RepoRef;
  number: number;
  title?: string;
  author?: string;
}

/** A finding as produced by the engine, before it is persisted. */
export interface Finding {
  ruleId: string;
  source: FindingSource;
  category: Category;
  severity: Severity;
  title: string;
  message: string;
  filePath: string | null;
  line: number | null;
  suggestion: string | null;
}

/** A finding after persistence, with identity and lifecycle fields. */
export interface StoredFinding extends Finding {
  id: number;
  reviewId: number;
  status: FindingStatus;
  createdAt: string;
}

export interface Review {
  id: number;
  pullRequestId: number;
  headSha: string | null;
  provider: string;
  llmModel: string | null;
  status: ReviewStatus;
  summary: string | null;
  durationMs: number | null;
  createdAt: string;
}
