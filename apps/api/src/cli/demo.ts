import { MockProvider } from "../engine/llm/mock.js";
import { runReview } from "../engine/pipeline.js";
import type { ReviewInput } from "../engine/types.js";
import { toReviewSubmission } from "../github/format.js";

/**
 * Self-contained, offline demonstration of the review pipeline. Feeds a
 * synthetic pull request through the exact same engine the server uses and
 * prints the findings plus the review that would be posted to GitHub.
 */

const DEMO: ReviewInput = {
  pr: { repo: { owner: "chhatna", name: "payments-service" }, number: 128, title: "Add Stripe webhook handler", author: "alice" },
  headSha: "a1b2c3d",
  files: [
    {
      path: "src/payments/webhook.ts",
      status: "added",
      additions: 6,
      deletions: 0,
      patch: [
        "@@ -0,0 +1,6 @@",
        '+const stripeSecret = "s3cr3t-demo-value-0001";',
        "+export function handle(req) {",
        "+  const amount = eval(req.query.amount);",
        '+  const url = "http://ledger.internal/charge";',
        "+  try { charge(amount, url); } catch (e) {}",
        '+  console.log("charged", amount);',
      ].join("\n"),
    },
    {
      path: "src/users/repo.ts",
      status: "modified",
      additions: 2,
      deletions: 0,
      patch: [
        "@@ -10,2 +10,4 @@ export class UserRepo {",
        "   constructor(private db: Db) {}",
        "   // existing methods",
        "+  byStatus(status: any) {",
        "+    return this.db.query(`SELECT * FROM users WHERE status = ${status}`);",
      ].join("\n"),
    },
  ],
};

const RULE = "\n" + "─".repeat(72) + "\n";

async function main(): Promise<void> {
  console.log(`reviewpilot demo — reviewing ${DEMO.pr.repo.owner}/${DEMO.pr.repo.name}#${DEMO.pr.number}: "${DEMO.pr.title}"`);
  console.log(`(offline mock provider; ${DEMO.files.length} changed files)`);

  const result = await runReview(DEMO, { provider: new MockProvider() });

  console.log(RULE + "FINDINGS" + RULE);
  for (const f of result.findings) {
    const where = f.filePath ? `${f.filePath}${f.line ? `:${f.line}` : ""}` : "(general)";
    console.log(`[${f.severity.toUpperCase()}] ${f.title}  <${where}>  (${f.ruleId}, ${f.source})`);
    console.log(`   ${f.message}`);
    if (f.suggestion) console.log(`   → ${f.suggestion}`);
    console.log();
  }

  const submission = toReviewSubmission(result, DEMO.headSha ?? "");
  console.log(RULE + `REVIEW POSTED TO GITHUB  (event: ${submission.event}, ${submission.comments.length} inline comments)` + RULE);
  console.log(submission.body);

  console.log(RULE + "INLINE COMMENTS" + RULE);
  for (const c of submission.comments) {
    console.log(`@ ${c.path}:${c.line}`);
    console.log(c.body.split("\n").map((l) => "   " + l).join("\n"));
    console.log();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
