import { describe, it, expect } from "vitest";
import type { Finding } from "../src/domain/types.js";
import { MockProvider } from "../src/engine/llm/mock.js";
import { LlmError, type LlmProvider } from "../src/engine/llm/provider.js";
import { anchorFindings, dedupeFindings, runReview, sortFindings } from "../src/engine/pipeline.js";
import type { AnalyzedFile, ReviewInput } from "../src/engine/types.js";

const input: ReviewInput = {
  pr: { repo: { owner: "acme", name: "widget" }, number: 9, title: "Parser changes" },
  files: [
    {
      path: "src/parser.ts",
      status: "modified",
      additions: 2,
      deletions: 0,
      patch: "@@ -1,1 +1,3 @@\n const a = 1;\n+const r = eval(src);\n+// TODO: cache results",
    },
  ],
};

function llmFinding(overrides: Partial<Finding>): Finding {
  return {
    ruleId: "LLM-ARCHITECTURE",
    source: "llm",
    category: "architecture",
    severity: "low",
    title: "t",
    message: "m",
    filePath: null,
    line: null,
    suggestion: null,
    ...overrides,
  };
}

function stubProvider(review: LlmProvider["review"]): LlmProvider {
  return { name: "stub", model: "stub-1", review };
}

describe("runReview", () => {
  it("combines rule and heuristic findings, sorted by severity", async () => {
    let t = 0;
    const result = await runReview(input, { provider: new MockProvider(), now: () => (t += 25) });

    expect(result.findings.map((f) => f.ruleId)).toEqual([
      "RP-CODE-001", // high
      "LLM-MAINTAINABILITY", // medium: source changed without tests
      "RP-TODO-001", // info
    ]);
    expect(result.findings[0]?.line).toBe(2);
    expect(result.summary).toMatch(/^3 finding\(s\): 1 high, 1 medium, 1 info\./);
    expect(result.provider).toBe("mock");
    expect(result.durationMs).toBe(25);
  });

  it("falls back to rule findings when the LLM fails", async () => {
    const errors: unknown[] = [];
    const result = await runReview(input, {
      provider: stubProvider(async () => {
        throw new LlmError("boom");
      }),
      onLlmError: (err) => errors.push(err),
    });

    expect(errors).toHaveLength(1);
    expect(result.findings.every((f) => f.source === "rule")).toBe(true);
    expect(result.summary).toContain("AI review was unavailable");
  });

  it("anchors and dedupes untrusted model output", async () => {
    const result = await runReview(input, {
      provider: stubProvider(async () => ({
        summary: "ok",
        findings: [
          // Same location and category as the eval rule hit: dropped as a duplicate.
          llmFinding({ category: "security", filePath: "src/parser.ts", line: 2 }),
          // Line outside the diff: kept, but demoted to a file-level comment.
          llmFinding({ title: "outside diff", filePath: "src/parser.ts", line: 99 }),
          // File not in the PR: demoted to a PR-level comment.
          llmFinding({ title: "unknown file", filePath: "src/other.ts", line: 1 }),
        ],
      })),
    });

    const llm = result.findings.filter((f) => f.source === "llm");
    expect(llm).toHaveLength(2);
    expect(llm.find((f) => f.title === "outside diff")).toMatchObject({ filePath: "src/parser.ts", line: null });
    expect(llm.find((f) => f.title === "unknown file")).toMatchObject({ filePath: null, line: null });
  });

  it("reports no findings for a clean change", async () => {
    const result = await runReview(
      {
        ...input,
        files: [
          { path: "src/a.ts", status: "modified", additions: 1, deletions: 0, patch: "@@ -1 +1,2 @@\n x\n+const y = 2;" },
          { path: "test/a.test.ts", status: "modified", additions: 1, deletions: 0, patch: "@@ -1 +1,2 @@\n x\n+it();" },
        ],
      },
      { provider: new MockProvider() },
    );
    expect(result.findings).toEqual([]);
    expect(result.summary).toMatch(/^No findings\./);
  });
});

describe("pipeline helpers", () => {
  const files: AnalyzedFile[] = [{ path: "a.ts", status: "modified", addedLines: [{ newLine: 5, content: "x" }] }];

  it("anchorFindings keeps valid anchors untouched", () => {
    const f = llmFinding({ filePath: "a.ts", line: 5 });
    expect(anchorFindings([f], files)).toEqual([f]);
  });

  it("dedupeFindings keeps general comments", () => {
    const general = llmFinding({});
    expect(dedupeFindings([], [general])).toEqual([general]);
  });

  it("sortFindings orders by severity, then path, then line", () => {
    const sorted = sortFindings([
      llmFinding({ severity: "low", filePath: "b.ts", line: 1 }),
      llmFinding({ severity: "high", filePath: "z.ts", line: 9 }),
      llmFinding({ severity: "low", filePath: "a.ts", line: 2 }),
      llmFinding({ severity: "low", filePath: "a.ts", line: 1 }),
    ]);
    expect(sorted.map((f) => `${f.severity}:${f.filePath}:${f.line}`)).toEqual([
      "high:z.ts:9",
      "low:a.ts:1",
      "low:a.ts:2",
      "low:b.ts:1",
    ]);
  });
});
