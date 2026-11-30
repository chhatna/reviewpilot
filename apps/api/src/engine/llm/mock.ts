import type { Finding } from "../../domain/types.js";
import type { LlmProvider, LlmReviewRequest, LlmReviewResponse } from "./provider.js";

const SOURCE_FILE = /\.(c|m)?[jt]sx?$|\.(py|go|rs|java|kt|cs|cpp|cc|c|h|hpp|rb|php|swift)$/;
const TEST_FILE = /(^|\/)(test|tests|__tests__|spec)\/|[._-](test|spec)\.[a-z]+$|_test\.(go|py)$/;

export interface MockProviderOptions {
  /** PRs touching more files than this get a "split the PR" suggestion. */
  maxFiles?: number;
  /** Files adding more lines than this get a "decompose" suggestion. */
  maxAddedLinesPerFile?: number;
}

/**
 * Deterministic, offline reviewer. It applies architecture-level heuristics
 * instead of calling a model, which makes demos and tests reproducible and
 * gives a useful baseline when no LLM is configured.
 */
export class MockProvider implements LlmProvider {
  readonly name = "mock";
  readonly model = null;
  private readonly maxFiles: number;
  private readonly maxAddedLinesPerFile: number;

  constructor(options: MockProviderOptions = {}) {
    this.maxFiles = options.maxFiles ?? 15;
    this.maxAddedLinesPerFile = options.maxAddedLinesPerFile ?? 300;
  }

  async review(request: LlmReviewRequest): Promise<LlmReviewResponse> {
    const findings: Finding[] = [];
    const { files, analyzed } = request;

    if (files.length > this.maxFiles) {
      findings.push({
        ruleId: "LLM-ARCHITECTURE",
        source: "llm",
        category: "architecture",
        severity: "low",
        title: "Large pull request",
        message: `This pull request changes ${files.length} files. Large PRs are reviewed less thoroughly and are harder to revert.`,
        filePath: null,
        line: null,
        suggestion: "Split it into smaller PRs that each deliver one logical change.",
      });
    }

    for (const file of analyzed) {
      if (file.addedLines.length > this.maxAddedLinesPerFile) {
        findings.push({
          ruleId: "LLM-ARCHITECTURE",
          source: "llm",
          category: "architecture",
          severity: "low",
          title: "Large change to a single file",
          message: `${file.path} gains ${file.addedLines.length} lines in this PR, which suggests the module may be taking on too many responsibilities.`,
          filePath: file.path,
          line: file.addedLines[0]?.newLine ?? null,
          suggestion: "Consider extracting cohesive pieces into separate modules.",
        });
      }
    }

    const changedSource = files.filter(
      (f) => f.status !== "removed" && SOURCE_FILE.test(f.path) && !TEST_FILE.test(f.path),
    );
    const changedTests = files.filter((f) => TEST_FILE.test(f.path));
    if (changedSource.length > 0 && changedTests.length === 0) {
      findings.push({
        ruleId: "LLM-MAINTAINABILITY",
        source: "llm",
        category: "maintainability",
        severity: "medium",
        title: "Source changed without tests",
        message: `${changedSource.length} source file(s) changed but no test files were added or updated.`,
        filePath: null,
        line: null,
        suggestion: "Add or update tests that cover the new behavior.",
      });
    }

    const additions = files.reduce((sum, f) => sum + f.additions, 0);
    const deletions = files.reduce((sum, f) => sum + f.deletions, 0);
    const summary =
      `Heuristic review of ${files.length} file(s) (+${additions}/-${deletions}). ` +
      (findings.length === 0
        ? "No structural concerns detected."
        : `${findings.length} structural observation(s).`);

    return { summary, findings };
  }
}
