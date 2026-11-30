import { createApp, type AppContext } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { Store } from "../src/db/store.js";
import type { RepoRef } from "../src/domain/types.js";
import type { GitHubGateway, PullRequestData, ReviewSubmission } from "../src/github/gateway.js";

/** In-memory GitHub gateway for route/service tests. */
export class FakeGateway implements GitHubGateway {
  posted: { number: number; review: ReviewSubmission }[] = [];
  constructor(public data: PullRequestData) {}
  async fetchPullRequest(): Promise<PullRequestData> {
    return this.data;
  }
  async postReview(_repo: RepoRef, number: number, review: ReviewSubmission): Promise<void> {
    this.posted.push({ number, review });
  }
}

const REPO: RepoRef = { owner: "acme", name: "widget" };

export function samplePr(number = 7): PullRequestData {
  return {
    ref: { repo: REPO, number, title: "Add parser", author: "octocat" },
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

export interface TestApp {
  ctx: AppContext;
  gateway: FakeGateway;
  store: Store;
  secret: string;
}

export function makeContext(overrides: { secret?: string; pr?: PullRequestData } = {}): TestApp {
  const secret = overrides.secret ?? "s3cr3t";
  const config = loadConfig({ GITHUB_WEBHOOK_SECRET: secret, LLM_PROVIDER: "mock" });
  const store = new Store(":memory:");
  const gateway = new FakeGateway(overrides.pr ?? samplePr());
  const ctx = createApp(config, { store, gateway });
  return { ctx, gateway, store, secret };
}
