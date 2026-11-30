import type { Overview } from "../types.js";

function pct(value: number | null): string {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

function ms(value: number | null): string {
  return value === null ? "—" : value < 1000 ? `${value}ms` : `${(value / 1000).toFixed(1)}s`;
}

export function StatCards({ overview }: { overview: Overview }) {
  const cards = [
    { label: "Reviews", value: overview.totalReviews, sub: `${overview.failedReviews} failed` },
    {
      label: "Findings",
      value: overview.totalFindings,
      sub: overview.avgFindingsPerReview === null ? "—" : `${overview.avgFindingsPerReview.toFixed(1)} / review`,
    },
    { label: "Open findings", value: overview.openFindings, sub: `${overview.acceptedFindings} accepted` },
    { label: "Acceptance rate", value: pct(overview.acceptanceRate), sub: `${overview.dismissedFindings} dismissed` },
    { label: "Avg duration", value: ms(overview.avgDurationMs), sub: "per review" },
  ];

  return (
    <div className="grid cards">
      {cards.map((c) => (
        <div className="card" key={c.label}>
          <div className="label">{c.label}</div>
          <div className="value">{c.value}</div>
          <div className="sub">{c.sub}</div>
        </div>
      ))}
    </div>
  );
}
