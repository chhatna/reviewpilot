import { Octokit } from "@octokit/rest";
import type { RepoRef } from "../domain/types.js";
import type { ChangedFile, FileStatus } from "../engine/types.js";
import type { GitHubGateway, PullRequestData, ReviewSubmission } from "./gateway.js";

function mapStatus(status: string): FileStatus {
  switch (status) {
    case "added":
    case "removed":
    case "renamed":
      return status;
    default:
      return "modified";
  }
}

/** GitHub-backed gateway using Octokit. */
export class OctokitGateway implements GitHubGateway {
  private readonly octokit: Octokit;

  constructor(options: { token: string; baseUrl?: string }) {
    this.octokit = new Octokit({ auth: options.token, baseUrl: options.baseUrl });
  }

  async fetchPullRequest(repo: RepoRef, number: number): Promise<PullRequestData> {
    const { data: pr } = await this.octokit.pulls.get({
      owner: repo.owner,
      repo: repo.name,
      pull_number: number,
    });

    const rawFiles = await this.octokit.paginate(this.octokit.pulls.listFiles, {
      owner: repo.owner,
      repo: repo.name,
      pull_number: number,
      per_page: 100,
    });

    const files: ChangedFile[] = rawFiles.map((f) => ({
      path: f.filename,
      status: mapStatus(f.status),
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch,
    }));

    return {
      ref: {
        repo,
        number,
        title: pr.title,
        author: pr.user?.login,
      },
      headSha: pr.head.sha,
      files,
    };
  }

  async postReview(repo: RepoRef, number: number, review: ReviewSubmission): Promise<void> {
    await this.octokit.pulls.createReview({
      owner: repo.owner,
      repo: repo.name,
      pull_number: number,
      commit_id: review.commitId,
      event: review.event,
      body: review.body,
      comments: review.comments.map((c) => ({ path: c.path, line: c.line, side: c.side, body: c.body })),
    });
  }
}
