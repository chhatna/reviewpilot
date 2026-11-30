import type { MetricsResponse } from "./types.js";

/**
 * In dev, Vite proxies `/api` to the Fastify server (see vite.config.ts).
 * In production the dashboard is served by Fastify itself, so a relative
 * path works in both cases.
 */
export async function fetchMetrics(signal?: AbortSignal): Promise<MetricsResponse> {
  const res = await fetch("/api/metrics", { signal });
  if (!res.ok) throw new Error(`GET /api/metrics failed: HTTP ${res.status}`);
  return (await res.json()) as MetricsResponse;
}

export interface ManualReviewRequest {
  repo: string;
  number: number;
  dryRun: boolean;
}

export async function triggerReview(req: ManualReviewRequest): Promise<{ reviewId: number; findings: unknown[] }> {
  const res = await fetch("/api/reviews", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Review failed: HTTP ${res.status} ${body}`);
  }
  return (await res.json()) as { reviewId: number; findings: unknown[] };
}
