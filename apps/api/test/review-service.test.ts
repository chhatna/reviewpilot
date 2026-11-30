import { describe, it, expect } from "vitest";
import { Store } from "../src/db/store.js";
import { MockProvider } from "../src/engine/llm/mock.js";
import type { RepoRef } from "../src/domain/types.js";
import type { GitHubGateway, PullRequestData, ReviewSubmission } from "../src/github/gateway.js";
import { ReviewService } from "../src/service/review-service.js";

const REPO: RepoRef = { owner: "acme", name: "widget" };

/** In-memory GitHub gateway: canned PR data in, captured submissions out. */
class FakeGateway implements GitHubGateway {
  posted: { number: number; review: ReviewSubmission }[] = [];
  fetchCalls = 0;
  constructor(private readonly data: PullRequestData, private readonly failPost = false) {}

  async fetchPullRequest(): Promise<PullRequestData> {
    this.fetchCalls++;
    return this.data;
  }

  async postReview(_repo: RepoRef, number: number, review: ReviewSubmission): Promise<void> {
    if (this.failPost) throw new Error("GitHub 403");
    this.posted.push({ number, review });
  }
}

function prData(): PullRequestData {
  return {
    ref: { repo: REPO, number: 7, title: "Add parser", author: "octocat" },
    headSha: "deadbeef",
    files: [
      {
        path: "src/parser.ts",
        status: "modified",
        additions: 2,
        deletions: 0,
        patch: "@@ -1 +1,3 @@\n const a = 1;\n+const r = eval(x);\n+const p = 2;",
      },
    ],
  };
}

describe("ReviewService", () => {
  it("fetches, analyzes, persists, and posts a review", async () => {
    const store = new Store();
    const gateway = new FakeGateway(prData());
    const service = new ReviewService({ gateway, provider: new MockProvider(), store });

    const run = await service.review(REPO, 7);

    expect(gateway.fetchCalls).toBe(1);
    expect(run.posted).toBe(true);
    expect(gateway.posted).toHaveLength(1);
    expect(gateway.posted[0]?.review.commitId).toBe("deadbeef");
    // eval → high severity → request changes, with an inline comment.
    expect(gateway.posted[0]?.review.event).toBe("REQUEST_CHANGES");
    expect(gateway.posted[0]?.review.comments.some((c) => c.path === "src/parser.ts" && c.line === 2)).toBe(true);

    const review = store.getReview(run.reviewId);
    expect(review?.status).toBe("completed");
    expect(store.getFindings(run.reviewId).some((f) => f.ruleId === "RP-CODE-001")).toBe(true);
    store.close();
  });

  it("does not post in dry-run mode but still persists findings", async () => {
    const store = new Store();
    const gateway = new FakeGateway(prData());
    const service = new ReviewService({ gateway, provider: new MockProvider(), store });

    const run = await service.review(REPO, 7, { dryRun: true });

    expect(run.posted).toBe(false);
    expect(gateway.posted).toHaveLength(0);
    expect(store.getFindings(run.reviewId).length).toBeGreaterThan(0);
    expect(store.getReview(run.reviewId)?.status).toBe("completed");
    store.close();
  });

  it("marks the review failed when posting throws", async () => {
    const store = new Store();
    const gateway = new FakeGateway(prData(), true);
    const service = new ReviewService({ gateway, provider: new MockProvider(), store });

    await expect(service.review(REPO, 7)).rejects.toThrow("GitHub 403");

    // The failed review row should be recorded, not left pending.
    const reviews = store.handle.prepare("SELECT status FROM reviews").all() as { status: string }[];
    expect(reviews).toEqual([{ status: "failed" }]);
    store.close();
  });
});
