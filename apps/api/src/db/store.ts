import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "./schema.js";
import type {
  Finding,
  FindingStatus,
  PullRequestRef,
  RepoRef,
  Review,
  ReviewStatus,
  StoredFinding,
} from "../domain/types.js";

/** Monotonic clock for timestamps; injectable so tests are deterministic. */
export type Clock = () => string;

interface ReviewRow {
  id: number;
  pull_request_id: number;
  head_sha: string | null;
  provider: string;
  llm_model: string | null;
  status: string;
  summary: string | null;
  duration_ms: number | null;
  created_at: string;
}

interface FindingRow {
  id: number;
  review_id: number;
  rule_id: string;
  source: string;
  category: string;
  severity: string;
  title: string;
  message: string;
  file_path: string | null;
  line: number | null;
  suggestion: string | null;
  status: string;
  created_at: string;
}

function toReview(row: ReviewRow): Review {
  return {
    id: row.id,
    pullRequestId: row.pull_request_id,
    headSha: row.head_sha,
    provider: row.provider,
    llmModel: row.llm_model,
    status: row.status as ReviewStatus,
    summary: row.summary,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
  };
}

function toFinding(row: FindingRow): StoredFinding {
  return {
    id: row.id,
    reviewId: row.review_id,
    ruleId: row.rule_id,
    source: row.source as StoredFinding["source"],
    category: row.category as StoredFinding["category"],
    severity: row.severity as StoredFinding["severity"],
    title: row.title,
    message: row.message,
    filePath: row.file_path,
    line: row.line,
    suggestion: row.suggestion,
    status: row.status as FindingStatus,
    createdAt: row.created_at,
  };
}

/**
 * Synchronous SQLite-backed store for repos, pull requests, reviews, and
 * findings. Built on Node's built-in `node:sqlite`, so there is no native
 * build step. The schema is intentionally portable to PostgreSQL.
 */
export class Store {
  private readonly db: DatabaseSync;
  private readonly now: Clock;

  constructor(path = ":memory:", now: Clock = () => new Date().toISOString()) {
    this.db = new DatabaseSync(path);
    this.now = now;
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.migrate();
  }

  /** Apply any migrations beyond the current `user_version`. */
  private migrate(): void {
    const row = this.db.prepare("PRAGMA user_version").get() as { user_version: number };
    const current = row.user_version;
    for (let version = current; version < MIGRATIONS.length; version++) {
      this.transaction(() => {
        this.db.exec(MIGRATIONS[version]!);
        // user_version does not accept bound parameters.
        this.db.exec(`PRAGMA user_version = ${version + 1}`);
      });
    }
  }

  /** Run `fn` inside a transaction, rolling back on any error. */
  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  upsertRepo(ref: RepoRef): number {
    this.db
      .prepare(
        `INSERT INTO repos (owner, name, created_at) VALUES (?, ?, ?)
         ON CONFLICT (owner, name) DO NOTHING`,
      )
      .run(ref.owner, ref.name, this.now());
    const row = this.db
      .prepare("SELECT id FROM repos WHERE owner = ? AND name = ?")
      .get(ref.owner, ref.name) as { id: number };
    return row.id;
  }

  upsertPullRequest(ref: PullRequestRef): number {
    const repoId = this.upsertRepo(ref.repo);
    this.db
      .prepare(
        `INSERT INTO pull_requests (repo_id, number, title, author, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (repo_id, number) DO UPDATE SET
           title = excluded.title,
           author = excluded.author`,
      )
      .run(repoId, ref.number, ref.title ?? null, ref.author ?? null, this.now());
    const row = this.db
      .prepare("SELECT id FROM pull_requests WHERE repo_id = ? AND number = ?")
      .get(repoId, ref.number) as { id: number };
    return row.id;
  }

  createReview(input: {
    pullRequestId: number;
    provider: string;
    headSha?: string | null;
    llmModel?: string | null;
    status?: ReviewStatus;
  }): number {
    const result = this.db
      .prepare(
        `INSERT INTO reviews (pull_request_id, head_sha, provider, llm_model, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.pullRequestId,
        input.headSha ?? null,
        input.provider,
        input.llmModel ?? null,
        input.status ?? "pending",
        this.now(),
      );
    return Number(result.lastInsertRowid);
  }

  completeReview(
    id: number,
    input: { status: ReviewStatus; summary?: string | null; durationMs?: number | null },
  ): void {
    this.db
      .prepare(
        `UPDATE reviews SET status = ?, summary = ?, duration_ms = ? WHERE id = ?`,
      )
      .run(input.status, input.summary ?? null, input.durationMs ?? null, id);
  }

  addFindings(reviewId: number, findings: readonly Finding[]): number[] {
    return this.transaction(() => {
      const stmt = this.db.prepare(
        `INSERT INTO findings
           (review_id, rule_id, source, category, severity, title, message, file_path, line, suggestion, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      );
      const ids: number[] = [];
      for (const f of findings) {
        const result = stmt.run(
          reviewId,
          f.ruleId,
          f.source,
          f.category,
          f.severity,
          f.title,
          f.message,
          f.filePath,
          f.line,
          f.suggestion,
          this.now(),
        );
        ids.push(Number(result.lastInsertRowid));
      }
      return ids;
    });
  }

  getReview(id: number): Review | undefined {
    const row = this.db.prepare("SELECT * FROM reviews WHERE id = ?").get(id) as
      | ReviewRow
      | undefined;
    return row ? toReview(row) : undefined;
  }

  getFindings(reviewId: number): StoredFinding[] {
    const rows = this.db
      .prepare("SELECT * FROM findings WHERE review_id = ? ORDER BY id")
      .all(reviewId) as unknown as FindingRow[];
    return rows.map(toFinding);
  }

  updateFindingStatus(id: number, status: FindingStatus): boolean {
    const result = this.db
      .prepare("UPDATE findings SET status = ? WHERE id = ?")
      .run(status, id);
    return result.changes > 0;
  }

  /** Expose the underlying handle for read-only metrics queries. */
  get handle(): DatabaseSync {
    return this.db;
  }

  close(): void {
    this.db.close();
  }
}
