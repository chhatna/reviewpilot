import type { PullRequestRef, RepoRef } from "../domain/types.js";
import type { ChangedFile } from "../engine/types.js";

/** Pull-request data needed to review it, normalized away from the GitHub wire format. */
export interface PullRequestData {
  ref: PullRequestRef;
  headSha: string;
  files: ChangedFile[];
}

export type ReviewEvent = "COMMENT" | "REQUEST_CHANGES" | "APPROVE";

export interface ReviewComment {
  path: string;
  line: number;
  side: "RIGHT";
  body: string;
}

export interface ReviewSubmission {
  commitId: string;
  event: ReviewEvent;
  body: string;
  comments: ReviewComment[];
}

/**
 * Everything reviewpilot needs from GitHub, expressed as a narrow interface.
 * The pipeline and service depend on this, not on Octokit, so the whole flow
 * is testable with an in-memory fake and the transport can be swapped.
 */
export interface GitHubGateway {
  fetchPullRequest(repo: RepoRef, number: number): Promise<PullRequestData>;
  postReview(repo: RepoRef, number: number, review: ReviewSubmission): Promise<void>;
}
