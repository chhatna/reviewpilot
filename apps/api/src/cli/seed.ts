import { Store } from "../db/store.js";
import type { RepoRef } from "../domain/types.js";
import { MockProvider } from "../engine/llm/mock.js";
import type { GitHubGateway, PullRequestData, ReviewSubmission } from "../github/gateway.js";
import { ReviewService } from "../service/review-service.js";

/**
 * Populate a database with synthetic reviews so the dashboard has data to
 * show in demos. Not used in production. Reviews are spread across several
 * days via an injected clock so the timeline chart is meaningful.
 */

const REPO: RepoRef = { owner: "chhatna", name: "payments-service" };

interface Seed {
  number: number;
  title: string;
  author: string;
  files: PullRequestData["files"];
}

function patch(lines: string[]): string {
  return `@@ -1 +1,${lines.length + 1} @@\n const existing = true;\n` + lines.map((l) => `+${l}`).join("\n");
}

const SEEDS: Seed[] = [
  {
    number: 101,
    title: "Add Stripe webhook handler",
    author: "alice",
    files: [
      {
        path: "src/payments/webhook.ts",
        status: "added",
        additions: 4,
        deletions: 0,
        patch: patch([
          `const secret = "sk_live_51H8xk2eZvKYlo2C";`,
          `const r = eval(payload.expr);`,
          `const url = "http://payments.internal/charge";`,
          `console.log("received", payload);`,
        ]),
      },
    ],
  },
  {
    number: 102,
    title: "Refactor ledger module",
    author: "bob",
    files: [
      {
        path: "src/ledger/ledger.ts",
        status: "modified",
        additions: 3,
        deletions: 1,
        patch: patch([`function post(x: any) {`, `  try { apply(x); } catch (e) {}`, `  // TODO: handle partial failures`]),
      },
    ],
  },
  {
    number: 103,
    title: "Query users by status",
    author: "alice",
    files: [
      {
        path: "src/users/repo.ts",
        status: "modified",
        additions: 2,
        deletions: 0,
        patch: patch(["const q = `SELECT * FROM users WHERE status = ${status}`;", "return db.query(q);"]),
      },
      {
        path: "src/users/repo.test.ts",
        status: "added",
        additions: 1,
        deletions: 0,
        patch: patch(["it('queries by status', () => expect(true).toBe(true));"]),
      },
    ],
  },
  {
    number: 104,
    title: "Tidy logging and config",
    author: "carol",
    files: [
      {
        path: "src/config.ts",
        status: "modified",
        additions: 2,
        deletions: 0,
        patch: patch([`const apiKey = "your-api-key-here";`, `const timeout = 30000;`]),
      },
    ],
  },
  {
    number: 105,
    title: "Add retry helper with tests",
    author: "bob",
    files: [
      {
        path: "src/util/retry.ts",
        status: "added",
        additions: 1,
        deletions: 0,
        patch: patch(["export const retry = async (f) => f();"]),
      },
      {
        path: "src/util/retry.test.ts",
        status: "added",
        additions: 1,
        deletions: 0,
        patch: patch(["it('retries', () => {});"]),
      },
    ],
  },
  {
    number: 106,
    title: "Large refactor of settlement engine",
    author: "carol",
    files: Array.from({ length: 18 }, (_, i) => ({
      path: `src/settlement/mod${i}.ts`,
      status: "modified" as const,
      additions: 2,
      deletions: 0,
      patch: patch([`// TODO: revisit module ${i}`, `export const v${i} = ${i};`]),
    })),
  },
];

class SeedGateway implements GitHubGateway {
  constructor(private readonly byNumber: Map<number, PullRequestData>) {}
  async fetchPullRequest(_repo: RepoRef, number: number): Promise<PullRequestData> {
    const data = this.byNumber.get(number);
    if (!data) throw new Error(`no seed for #${number}`);
    return data;
  }
  async postReview(_r: RepoRef, _n: number, _review: ReviewSubmission): Promise<void> {}
}

async function main(): Promise<void> {
  const path = process.env.DATABASE_PATH ?? "./reviewpilot.db";

  // Clock starts six days ago and advances one day per pull request.
  let cursor = Date.now() - 6 * 86_400_000;
  const store = new Store(path, () => new Date(cursor).toISOString());

  const byNumber = new Map<number, PullRequestData>();
  for (const s of SEEDS) {
    byNumber.set(s.number, { ref: { repo: REPO, number: s.number, title: s.title, author: s.author }, headSha: `sha${s.number}`, files: s.files });
  }

  const service = new ReviewService({ gateway: new SeedGateway(byNumber), provider: new MockProvider(), store });

  const reviewIds: number[] = [];
  for (const s of SEEDS) {
    const run = await service.review(REPO, s.number, { dryRun: true });
    reviewIds.push(run.reviewId);
    cursor += 86_400_000;
  }

  // Triage a deterministic subset so the acceptance rate is non-trivial.
  let i = 0;
  for (const reviewId of reviewIds) {
    for (const f of store.getFindings(reviewId)) {
      const bucket = i % 3;
      if (bucket === 0) store.updateFindingStatus(f.id, "accepted");
      else if (bucket === 1) store.updateFindingStatus(f.id, "dismissed");
      i++;
    }
  }

  const reviews = store.handle.prepare("SELECT COUNT(*) AS c FROM reviews").get() as { c: number };
  const findings = store.handle.prepare("SELECT COUNT(*) AS c FROM findings").get() as { c: number };
  console.log(`Seeded ${reviews.c} reviews and ${findings.c} findings into ${path}`);
  store.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
