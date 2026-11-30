import type { Category, Severity } from "../../domain/types.js";

/**
 * A declarative, line-level check. Rules are plain data so they can be
 * listed, documented, unit-tested in isolation, and toggled per repository.
 */
export interface Rule {
  /** Stable identifier; persisted with every finding, so never reuse one. */
  id: string;
  category: Category;
  severity: Severity;
  title: string;
  message: string;
  suggestion: string;
  /** Matched against each added line. */
  pattern: RegExp;
  /** If set, the rule only runs on files whose path matches. */
  appliesTo?: RegExp;
  /** If set, files whose path matches are skipped (e.g. tests). */
  skipPaths?: RegExp;
  /** If set, lines matching this are not reported even when `pattern` matches. */
  ignoreLine?: RegExp;
}
