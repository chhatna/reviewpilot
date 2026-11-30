import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app.js";
import { FINDING_STATUSES } from "../domain/types.js";
import { Metrics } from "../metrics/metrics.js";
import { parsePullRequestEvent, verifySignature } from "../github/webhook.js";

const repoSchema = z
  .string()
  .regex(/^[^/\s]+\/[^/\s]+$/, 'repo must be "owner/name"')
  .transform((value) => {
    const [owner, name] = value.split("/");
    return { owner: owner!, name: name! };
  });

const manualReviewSchema = z.object({
  repo: repoSchema,
  number: z.number().int().positive(),
  dryRun: z.boolean().optional(),
});

const findingUpdateSchema = z.object({ status: z.enum(FINDING_STATUSES) });

export function registerRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { service, store, config } = ctx;
  const metrics = new Metrics(store);

  app.get("/health", async () => ({ status: "ok", service: "reviewpilot" }));

  // --- GitHub webhook -------------------------------------------------------
  app.post("/api/webhook/github", async (request, reply) => {
    const signature = request.headers["x-hub-signature-256"];
    const raw = request.rawBody ?? Buffer.from(JSON.stringify(request.body ?? {}));
    if (!verifySignature(config.GITHUB_WEBHOOK_SECRET, raw, Array.isArray(signature) ? signature[0] : signature)) {
      return reply.code(401).send({ error: "invalid signature" });
    }

    if (request.headers["x-github-event"] !== "pull_request") {
      return reply.code(202).send({ accepted: false, reason: "event ignored" });
    }

    const event = parsePullRequestEvent(request.body);
    if (!event.shouldReview) {
      return reply.code(202).send({ accepted: false, reason: `action ignored` });
    }

    // Respond immediately; review asynchronously so GitHub is not kept waiting.
    void service
      .review(event.repo, event.number)
      .catch((err) => app.log.error({ err }, "async webhook review failed"));

    return reply.code(202).send({ accepted: true, repo: event.repo, number: event.number });
  });

  // --- Manual review trigger ------------------------------------------------
  app.post("/api/reviews", async (request, reply) => {
    const parsed = manualReviewSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }
    const { repo, number, dryRun } = parsed.data;
    const run = await service.review(repo, number, { dryRun });
    return reply.code(201).send({
      reviewId: run.reviewId,
      posted: run.posted,
      summary: run.result.summary,
      findings: run.result.findings,
    });
  });

  // --- Review history -------------------------------------------------------
  app.get("/api/reviews", async () => ({ reviews: metrics.recentReviews(50) }));

  app.get("/api/reviews/:id", async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const review = store.getReview(id);
    if (!review) return reply.code(404).send({ error: "review not found" });
    return { review, findings: store.getFindings(id) };
  });

  // --- Finding triage (drives acceptance rate) ------------------------------
  app.patch("/api/findings/:id", async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const parsed = findingUpdateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const updated = store.updateFindingStatus(id, parsed.data.status);
    if (!updated) return reply.code(404).send({ error: "finding not found" });
    return { id, status: parsed.data.status };
  });

  // --- Metrics --------------------------------------------------------------
  app.get("/api/metrics", async () => metrics.all());
}
