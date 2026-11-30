import { describe, it, expect } from "vitest";
import type { Finding } from "../src/domain/types.js";
import type { ReviewResult } from "../src/engine/types.js";
import { formatBody, recommendEvent, toReviewComments, toReviewSubmission } from "../src/github/format.js";

function finding(overrides: Partial<Finding>): Finding {
  return {
    ruleId: "RP-X",
    source: "rule",
    category: "security",
    severity: "medium",
    title: "Title",
    message: "Message.",
    filePath: "src/a.ts",
    line: 3,
    suggestion: "Do the thing.",
    ...overrides,
  };
}

function result(findings: Finding[]): ReviewResult {
  return { findings, summary: "Summary.", provider: "mock", llmModel: null, durationMs: 12 };
}

describe("toReviewComments", () => {
  it("keeps only line-anchored findings and renders suggestion + attribution", () => {
    const comments = toReviewComments([
      finding({ line: 3 }),
      finding({ title: "no line", line: null }),
      finding({ title: "no file", filePath: null }),
    ]);
    expect(comments).toHaveLength(1);
    expect(comments[0]).toMatchObject({ path: "src/a.ts", line: 3, side: "RIGHT" });
    expect(comments[0]?.body).toContain("Suggestion:");
    expect(comments[0]?.body).toContain("RP-X");
  });
});

describe("formatBody", () => {
  it("summarizes general observations and a severity tally", () => {
    const body = formatBody(
      result([
        finding({ title: "anchored" }),
        finding({ title: "general", filePath: null, line: null, severity: "high" }),
      ]),
    );
    expect(body).toContain("## 🤖 reviewpilot");
    expect(body).toContain("### General observations");
    expect(body).toContain("general");
    expect(body).not.toContain("- 🟡 Medium **anchored**"); // anchored ones are inline, not in the body
    expect(body).toContain("mock");
  });
});

describe("recommendEvent", () => {
  it("requests changes only for high/critical findings", () => {
    expect(recommendEvent([finding({ severity: "low" })])).toBe("COMMENT");
    expect(recommendEvent([finding({ severity: "high" })])).toBe("REQUEST_CHANGES");
    expect(recommendEvent([])).toBe("COMMENT");
  });
});

describe("toReviewSubmission", () => {
  it("assembles commit id, event, body, and comments", () => {
    const submission = toReviewSubmission(result([finding({ severity: "critical" })]), "abc123");
    expect(submission).toMatchObject({ commitId: "abc123", event: "REQUEST_CHANGES" });
    expect(submission.comments).toHaveLength(1);
    expect(toReviewSubmission(result([finding({})]), "abc123", { event: "COMMENT" }).event).toBe("COMMENT");
  });
});
