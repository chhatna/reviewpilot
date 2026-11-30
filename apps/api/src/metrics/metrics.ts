import type { DatabaseSync } from "node:sqlite";
import type { Store } from "../db/store.js";
import type { Category, Severity } from "../domain/types.js";

export interface Overview {
  totalReviews: number;
  completedReviews: number;
  failedReviews: number;
  totalFindings: number;
  openFindings: number;
  acceptedFindings: number;
  dismissedFindings: number;
  /** accepted / (accepted + dismissed); null until findings are triaged. */
  acceptanceRate: number | null;
  avgDurationMs: number | null;
  avgFindingsPerReview: number | null;
}

export interface CountBucket<K extends string = string> {
  key: K;
  count: number;
}

export interface TimelinePoint {
  date: string;
  reviews: number;
  findings: number;
}

export interface TopRule {
  ruleId: string;
  title: string;
  count: number;
}

export interface ReviewSummaryRow {
  id: number;
  owner: string;
  name: string;
  number: number;
  title: string | null;
  status: string;
  findings: number;
  createdAt: string;
}

/** Read-only metric aggregations over the review history. */
export class Metrics {
  private readonly db: DatabaseSync;
  constructor(store: Store) {
    this.db = store.handle;
  }

  overview(): Overview {
    const row = this.db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM reviews) AS total_reviews,
           (SELECT COUNT(*) FROM reviews WHERE status = 'completed') AS completed_reviews,
           (SELECT COUNT(*) FROM reviews WHERE status = 'failed') AS failed_reviews,
           (SELECT COUNT(*) FROM findings) AS total_findings,
           (SELECT COUNT(*) FROM findings WHERE status = 'open') AS open_findings,
           (SELECT COUNT(*) FROM findings WHERE status = 'accepted') AS accepted_findings,
           (SELECT COUNT(*) FROM findings WHERE status = 'dismissed') AS dismissed_findings,
           (SELECT AVG(duration_ms) FROM reviews WHERE duration_ms IS NOT NULL) AS avg_duration_ms`,
      )
      .get() as Record<string, number | null>;

    const accepted = Number(row.accepted_findings ?? 0);
    const dismissed = Number(row.dismissed_findings ?? 0);
    const resolved = accepted + dismissed;
    const totalReviews = Number(row.total_reviews ?? 0);
    const totalFindings = Number(row.total_findings ?? 0);

    return {
      totalReviews,
      completedReviews: Number(row.completed_reviews ?? 0),
      failedReviews: Number(row.failed_reviews ?? 0),
      totalFindings,
      openFindings: Number(row.open_findings ?? 0),
      acceptedFindings: accepted,
      dismissedFindings: dismissed,
      acceptanceRate: resolved === 0 ? null : accepted / resolved,
      avgDurationMs: row.avg_duration_ms === null ? null : Math.round(Number(row.avg_duration_ms)),
      avgFindingsPerReview: totalReviews === 0 ? null : totalFindings / totalReviews,
    };
  }

  private groupBy(column: string): CountBucket[] {
    const rows = this.db
      .prepare(`SELECT ${column} AS key, COUNT(*) AS count FROM findings GROUP BY ${column} ORDER BY count DESC`)
      .all() as { key: string; count: number }[];
    return rows.map((r) => ({ key: r.key, count: Number(r.count) }));
  }

  byCategory(): CountBucket<Category>[] {
    return this.groupBy("category") as CountBucket<Category>[];
  }

  bySeverity(): CountBucket<Severity>[] {
    return this.groupBy("severity") as CountBucket<Severity>[];
  }

  bySource(): CountBucket[] {
    return this.groupBy("source");
  }

  timeline(): TimelinePoint[] {
    const reviews = this.db
      .prepare(`SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS c FROM reviews GROUP BY date`)
      .all() as { date: string; c: number }[];
    const findings = this.db
      .prepare(`SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS c FROM findings GROUP BY date`)
      .all() as { date: string; c: number }[];

    const byDate = new Map<string, TimelinePoint>();
    for (const r of reviews) byDate.set(r.date, { date: r.date, reviews: Number(r.c), findings: 0 });
    for (const f of findings) {
      const point = byDate.get(f.date) ?? { date: f.date, reviews: 0, findings: 0 };
      point.findings = Number(f.c);
      byDate.set(f.date, point);
    }
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  topRules(limit = 10): TopRule[] {
    const rows = this.db
      .prepare(
        `SELECT rule_id AS ruleId, title, COUNT(*) AS count
         FROM findings GROUP BY rule_id, title ORDER BY count DESC LIMIT ?`,
      )
      .all(limit) as { ruleId: string; title: string; count: number }[];
    return rows.map((r) => ({ ruleId: r.ruleId, title: r.title, count: Number(r.count) }));
  }

  recentReviews(limit = 20): ReviewSummaryRow[] {
    const rows = this.db
      .prepare(
        `SELECT r.id, repos.owner, repos.name, pr.number, pr.title, r.status,
                (SELECT COUNT(*) FROM findings f WHERE f.review_id = r.id) AS findings,
                r.created_at AS createdAt
         FROM reviews r
         JOIN pull_requests pr ON pr.id = r.pull_request_id
         JOIN repos ON repos.id = pr.repo_id
         ORDER BY r.id DESC LIMIT ?`,
      )
      .all(limit) as unknown as ReviewSummaryRow[];
    return rows.map((r) => ({ ...r, number: Number(r.number), findings: Number(r.findings) }));
  }

  all() {
    return {
      overview: this.overview(),
      byCategory: this.byCategory(),
      bySeverity: this.bySeverity(),
      bySource: this.bySource(),
      timeline: this.timeline(),
      topRules: this.topRules(),
      recentReviews: this.recentReviews(),
    };
  }
}
