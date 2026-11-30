import type { Finding, PullRequestRef } from "../domain/types.js";

export type FileStatus = "added" | "modified" | "removed" | "renamed";

/** A file changed by a pull request, as reported by the GitHub API. */
export interface ChangedFile {
  path: string;
  status: FileStatus;
  additions: number;
  deletions: number;
  /** Unified-diff hunks for this file. Absent for binary or very large files. */
  patch?: string;
}

/** Everything the engine needs to review one pull request. */
export interface ReviewInput {
  pr: PullRequestRef;
  headSha?: string;
  files: ChangedFile[];
}

/** A line introduced by the pull request, addressed by its line number in the new file. */
export interface AddedLine {
  newLine: number;
  content: string;
}

/** A changed file after diff parsing; rules only inspect lines the PR added. */
export interface AnalyzedFile {
  path: string;
  status: FileStatus;
  addedLines: AddedLine[];
}

export interface ReviewResult {
  findings: Finding[];
  summary: string;
  provider: string;
  llmModel: string | null;
  durationMs: number;
}
