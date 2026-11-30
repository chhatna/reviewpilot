import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { createHmac } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { buildServer } from "../src/server.js";
import { makeContext, type TestApp } from "./support.js";

describe("HTTP API", () => {
  let harness: TestApp;
  let app: FastifyInstance;

  beforeEach(async () => {
    harness = makeContext();
    app = buildServer(harness.ctx);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    harness.store.close();
  });

  it("runs a manual review and returns findings", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/reviews",
      payload: { repo: "acme/widget", number: 7, dryRun: true },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.posted).toBe(false);
    expect(body.findings.some((f: { ruleId: string }) => f.ruleId === "RP-CODE-001")).toBe(true);
    expect(harness.gateway.posted).toHaveLength(0);
  });

  it("validates the manual review payload", async () => {
    const res = await app.inject({ method: "POST", url: "/api/reviews", payload: { repo: "bad", number: 1 } });
    expect(res.statusCode).toBe(400);
  });

  it("lists reviews and fetches one with findings", async () => {
    await app.inject({ method: "POST", url: "/api/reviews", payload: { repo: "acme/widget", number: 7, dryRun: true } });

    const list = await app.inject({ method: "GET", url: "/api/reviews" });
    expect(list.json().reviews).toHaveLength(1);
    const reviewId = list.json().reviews[0].id;

    const detail = await app.inject({ method: "GET", url: `/api/reviews/${reviewId}` });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().review.status).toBe("completed");
    expect(detail.json().findings.length).toBeGreaterThan(0);

    expect((await app.inject({ method: "GET", url: "/api/reviews/9999" })).statusCode).toBe(404);
  });

  it("updates finding status and reflects it in acceptance rate", async () => {
    const review = await app.inject({ method: "POST", url: "/api/reviews", payload: { repo: "acme/widget", number: 7, dryRun: true } });
    const findingId = review.json().findings.find((f: { source: string }) => f.source === "rule");
    // Resolve the detail to get a stored finding id.
    const list = await app.inject({ method: "GET", url: "/api/reviews" });
    const detail = await app.inject({ method: "GET", url: `/api/reviews/${list.json().reviews[0].id}` });
    const storedId = detail.json().findings[0].id;
    expect(findingId).toBeTruthy();

    const patch = await app.inject({ method: "PATCH", url: `/api/findings/${storedId}`, payload: { status: "accepted" } });
    expect(patch.statusCode).toBe(200);

    const metrics = await app.inject({ method: "GET", url: "/api/metrics" });
    expect(metrics.json().overview.acceptedFindings).toBe(1);
    expect(metrics.json().overview.acceptanceRate).toBe(1);

    expect((await app.inject({ method: "PATCH", url: "/api/findings/9999", payload: { status: "accepted" } })).statusCode).toBe(404);
    expect((await app.inject({ method: "PATCH", url: `/api/findings/${storedId}`, payload: { status: "nope" } })).statusCode).toBe(400);
  });

  it("aggregates metrics across categories and severities", async () => {
    await app.inject({ method: "POST", url: "/api/reviews", payload: { repo: "acme/widget", number: 7, dryRun: true } });
    const metrics = (await app.inject({ method: "GET", url: "/api/metrics" })).json();
    expect(metrics.overview.totalReviews).toBe(1);
    expect(metrics.byCategory.some((b: { key: string }) => b.key === "security")).toBe(true);
    expect(metrics.bySeverity.reduce((n: number, b: { count: number }) => n + b.count, 0)).toBe(metrics.overview.totalFindings);
    expect(metrics.topRules[0].count).toBeGreaterThan(0);
    expect(metrics.timeline).toHaveLength(1);
  });

  describe("webhook", () => {
    const payload = {
      action: "opened",
      number: 7,
      pull_request: { number: 7, title: "Add parser", user: { login: "octocat" } },
      repository: { name: "widget", owner: { login: "acme" } },
    };

    function sign(body: string, secret: string): string {
      return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
    }

    it("rejects an invalid signature", async () => {
      const body = JSON.stringify(payload);
      const res = await app.inject({
        method: "POST",
        url: "/api/webhook/github",
        headers: { "content-type": "application/json", "x-github-event": "pull_request", "x-hub-signature-256": "sha256=bad" },
        payload: body,
      });
      expect(res.statusCode).toBe(401);
    });

    it("accepts a valid signature and triggers a review", async () => {
      const body = JSON.stringify(payload);
      const res = await app.inject({
        method: "POST",
        url: "/api/webhook/github",
        headers: {
          "content-type": "application/json",
          "x-github-event": "pull_request",
          "x-hub-signature-256": sign(body, harness.secret),
        },
        payload: body,
      });
      expect(res.statusCode).toBe(202);
      expect(res.json().accepted).toBe(true);

      // The review runs asynchronously; wait briefly for it to land.
      await new Promise((r) => setTimeout(r, 50));
      expect(harness.gateway.posted).toHaveLength(1);
    });

    it("ignores non-pull_request events", async () => {
      const body = JSON.stringify(payload);
      const res = await app.inject({
        method: "POST",
        url: "/api/webhook/github",
        headers: {
          "content-type": "application/json",
          "x-github-event": "push",
          "x-hub-signature-256": sign(body, harness.secret),
        },
        payload: body,
      });
      expect(res.statusCode).toBe(202);
      expect(res.json().accepted).toBe(false);
    });
  });
});
