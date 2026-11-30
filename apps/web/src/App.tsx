import { useCallback, useEffect, useState } from "react";
import { fetchMetrics } from "./api.js";
import { CategoryChart, SeverityChart, TimelineChart } from "./components/Charts.js";
import { ReviewForm } from "./components/ReviewForm.js";
import { StatCards } from "./components/StatCards.js";
import type { MetricsResponse } from "./types.js";

export function App() {
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setMetrics(await fetchMetrics(signal));
      setError(null);
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>🤖 reviewpilot</h1>
          <p>AI pull-request review — findings, trends, and acceptance over time</p>
        </div>
        <ReviewForm onDone={() => void load()} />
      </header>

      {loading && <div className="state">Loading metrics…</div>}
      {error && <div className="state">Failed to load metrics: {error}</div>}

      {metrics && (
        <>
          <StatCards overview={metrics.overview} />

          <div className="grid panels">
            <section className="panel" style={{ gridColumn: "1 / -1" }}>
              <h2>Activity over time</h2>
              {metrics.timeline.length === 0 ? (
                <Empty />
              ) : (
                <TimelineChart data={metrics.timeline} />
              )}
            </section>

            <section className="panel">
              <h2>Findings by severity</h2>
              {metrics.bySeverity.length === 0 ? <Empty /> : <SeverityChart data={metrics.bySeverity} />}
            </section>

            <section className="panel">
              <h2>Findings by category</h2>
              {metrics.byCategory.length === 0 ? <Empty /> : <CategoryChart data={metrics.byCategory} />}
            </section>

            <section className="panel">
              <h2>Top rules</h2>
              <TopRules rules={metrics.topRules} />
            </section>

            <section className="panel">
              <h2>Recent reviews</h2>
              <RecentReviews reviews={metrics.recentReviews} />
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Empty() {
  return <div className="state">No data yet — review a pull request to get started.</div>;
}

function TopRules({ rules }: { rules: MetricsResponse["topRules"] }) {
  if (rules.length === 0) return <Empty />;
  return (
    <table>
      <thead>
        <tr>
          <th>Rule</th>
          <th>Title</th>
          <th style={{ textAlign: "right" }}>Count</th>
        </tr>
      </thead>
      <tbody>
        {rules.map((r) => (
          <tr key={`${r.ruleId}-${r.title}`}>
            <td>
              <code>{r.ruleId}</code>
            </td>
            <td>{r.title}</td>
            <td style={{ textAlign: "right" }}>{r.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RecentReviews({ reviews }: { reviews: MetricsResponse["recentReviews"] }) {
  if (reviews.length === 0) return <Empty />;
  return (
    <table>
      <thead>
        <tr>
          <th>PR</th>
          <th>Title</th>
          <th>Status</th>
          <th style={{ textAlign: "right" }}>Findings</th>
        </tr>
      </thead>
      <tbody>
        {reviews.map((r) => (
          <tr key={r.id}>
            <td>
              {r.owner}/{r.name}#{r.number}
            </td>
            <td>{r.title ?? "—"}</td>
            <td>
              <span className={`badge ${r.status}`}>{r.status}</span>
            </td>
            <td style={{ textAlign: "right" }}>{r.findings}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
