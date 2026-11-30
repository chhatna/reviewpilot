import { parseArgs } from "node:util";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import { SEVERITY_RANK, type Finding } from "../domain/types.js";

const USAGE = `Usage: npm run review -- --repo <owner/name> --pr <number> [--dry-run] [--post]

Reviews a pull request and prints the findings.

Options:
  --repo     Repository in "owner/name" form (required)
  --pr       Pull request number (required)
  --dry-run  Analyze and store results but do not post to GitHub (default)
  --post     Post the review back to the pull request (requires GITHUB_TOKEN)
  --help     Show this message`;

function parseRepo(value: string): { owner: string; name: string } {
  const [owner, name] = value.split("/");
  if (!owner || !name) throw new Error(`--repo must be "owner/name", got "${value}"`);
  return { owner, name };
}

const BADGE: Record<string, string> = {
  critical: "[CRIT]",
  high: "[HIGH]",
  medium: "[MED ]",
  low: "[LOW ]",
  info: "[INFO]",
};

function printFinding(f: Finding): void {
  const where = f.filePath ? `${f.filePath}${f.line ? `:${f.line}` : ""}` : "(general)";
  console.log(`  ${BADGE[f.severity]} ${f.title}  ${where}  (${f.ruleId})`);
  console.log(`         ${f.message}`);
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      repo: { type: "string" },
      pr: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      post: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });

  if (values.help || !values.repo || !values.pr) {
    console.log(USAGE);
    process.exit(values.help ? 0 : 1);
  }

  const repo = parseRepo(values.repo);
  const prNumber = Number(values.pr);
  if (!Number.isInteger(prNumber) || prNumber <= 0) throw new Error(`--pr must be a positive integer`);

  const config = loadConfig();
  const { service, store } = createApp(config);
  const dryRun = !values.post;

  console.log(`Reviewing ${repo.owner}/${repo.name}#${prNumber} (provider: ${config.LLM_PROVIDER}, ${dryRun ? "dry-run" : "will post"})\n`);

  const { result, posted } = await service.review(repo, prNumber, { dryRun });

  console.log(result.summary + "\n");
  const sorted = [...result.findings].sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
  for (const f of sorted) printFinding(f);

  console.log(`\n${result.findings.length} finding(s) in ${result.durationMs}ms. ${posted ? "Review posted." : "Not posted (dry-run)."}`);
  store.close();
}

main().catch((err) => {
  console.error(`\nerror: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
