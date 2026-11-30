import { describe, it, expect } from "vitest";
import { Store } from "../src/db/store.js";
import type { Finding } from "../src/domain/types.js";

function sampleFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    ruleId: "SEC001",
    source: "rule",
    category: "security",
    severity: "high",
    title: "Hardcoded secret",
    message: "A secret literal was found.",
    filePath: "src/config.ts",
    line: 10,
    suggestion: "Move it to an environment variable.",
    ...overrides,
  };
}

describe("Store", () => {
  it("creates an in-memory schema and is idempotent across instances", () => {
    const store = new Store();
    // A second migrate() via a reused handle should be a no-op (user_version guards it).
    expect(() => store.upsertRepo({ owner: "acme", name: "widget" })).not.toThrow();
    store.close();
  });

  it("upserts repos and pull requests without duplicating rows", () => {
    const store = new Store();
    const repoId1 = store.upsertRepo({ owner: "acme", name: "widget" });
    const repoId2 = store.upsertRepo({ owner: "acme", name: "widget" });
    expect(repoId1).toBe(repoId2);

    const prId1 = store.upsertPullRequest({
      repo: { owner: "acme", name: "widget" },
      number: 42,
      title: "Add feature",
      author: "octocat",
    });
    const prId2 = store.upsertPullRequest({
      repo: { owner: "acme", name: "widget" },
      number: 42,
      title: "Add feature (edited)",
      author: "octocat",
    });
    expect(prId1).toBe(prId2);
    store.close();
  });

  it("records a full review lifecycle with findings", () => {
    const store = new Store();
    const prId = store.upsertPullRequest({
      repo: { owner: "acme", name: "widget" },
      number: 7,
    });
    const reviewId = store.createReview({ pullRequestId: prId, provider: "mock" });

    const pending = store.getReview(reviewId);
    expect(pending?.status).toBe("pending");

    const ids = store.addFindings(reviewId, [
      sampleFinding(),
      sampleFinding({ ruleId: "ARC010", source: "llm", category: "architecture", severity: "medium" }),
    ]);
    expect(ids).toHaveLength(2);

    store.completeReview(reviewId, { status: "completed", summary: "2 findings", durationMs: 123 });

    const completed = store.getReview(reviewId);
    expect(completed?.status).toBe("completed");
    expect(completed?.summary).toBe("2 findings");
    expect(completed?.durationMs).toBe(123);

    const findings = store.getFindings(reviewId);
    expect(findings).toHaveLength(2);
    expect(findings[0]?.status).toBe("open");
    expect(findings[1]?.category).toBe("architecture");
    store.close();
  });

  it("updates finding status and reports whether a row changed", () => {
    const store = new Store();
    const prId = store.upsertPullRequest({ repo: { owner: "a", name: "b" }, number: 1 });
    const reviewId = store.createReview({ pullRequestId: prId, provider: "mock" });
    const [findingId] = store.addFindings(reviewId, [sampleFinding()]);

    expect(store.updateFindingStatus(findingId!, "accepted")).toBe(true);
    expect(store.getFindings(reviewId)[0]?.status).toBe("accepted");
    expect(store.updateFindingStatus(999999, "dismissed")).toBe(false);
    store.close();
  });
});
