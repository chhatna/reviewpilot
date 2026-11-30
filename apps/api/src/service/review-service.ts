import type { RepoRef } from "../domain/types.js";
import type { Store } from "../db/store.js";
import type { LlmProvider } from "../engine/llm/provider.js";
import { runReview } from "../engine/pipeline.js";
import type { Rule } from "../engine/rules/rule.js";
import type { ReviewResult } from "../engine/types.js";
import { toReviewSubmission } from "../github/format.js";
import type { GitHubGateway, ReviewEvent } from "../github/gateway.js";

export interface ReviewServiceDeps {
  gateway: GitHubGateway;
  provider: LlmProvider;
  store: Store;
  rules?: readonly Rule[];
  logger?: { info: (o: unknown, m?: string) => void; error: (o: unknown, m?: string) => void };
}

export interface RunOptions {
  /** Analyze and persist, but do not post the review back to GitHub. */
  dryRun?: boolean;
  /** Override the recommended review event. */
  event?: ReviewEvent;
}

export interface ReviewRun {
  reviewId: number;
  result: ReviewResult;
  posted: boolean;
}

/**
 * Orchestrates one end-to-end review: fetch the PR, record a pending review,
 * run the pipeline, persist findings, optionally post back to GitHub, and
 * finalize the review's status. A failure marks the review `failed` rather
 * than leaving a dangling `pending` row.
 */
export class ReviewService {
  constructor(private readonly deps: ReviewServiceDeps) {}

  async review(repo: RepoRef, number: number, options: RunOptions = {}): Promise<ReviewRun> {
    const { gateway, provider, store, rules, logger } = this.deps;

    const pr = await gateway.fetchPullRequest(repo, number);
    const pullRequestId = store.upsertPullRequest(pr.ref);
    const reviewId = store.createReview({
      pullRequestId,
      provider: provider.name,
      headSha: pr.headSha,
      llmModel: provider.model,
    });

    try {
      const result = await runReview(
        { pr: pr.ref, headSha: pr.headSha, files: pr.files },
        { provider, rules, onLlmError: (err) => logger?.error({ err }, "LLM review failed; using rules only") },
      );

      store.addFindings(reviewId, result.findings);

      let posted = false;
      if (!options.dryRun) {
        const submission = toReviewSubmission(result, pr.headSha, { event: options.event });
        await gateway.postReview(repo, number, submission);
        posted = true;
      }

      store.completeReview(reviewId, {
        status: "completed",
        summary: result.summary,
        durationMs: result.durationMs,
      });
      logger?.info({ reviewId, findings: result.findings.length, posted }, "review completed");

      return { reviewId, result, posted };
    } catch (err) {
      store.completeReview(reviewId, { status: "failed", summary: String(err) });
      logger?.error({ err, reviewId }, "review failed");
      throw err;
    }
  }
}
