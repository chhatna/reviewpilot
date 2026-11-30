import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/**
 * Verify a GitHub webhook signature (`X-Hub-Signature-256`). Uses HMAC-SHA256
 * over the exact raw body and a constant-time comparison to avoid timing leaks.
 */
export function verifySignature(secret: string, rawBody: string | Buffer, signatureHeader: string | undefined): boolean {
  if (!secret || !signatureHeader) return false;
  const expected = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader);
  // timingSafeEqual throws on length mismatch, so guard first.
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Minimal slice of the pull_request webhook payload that we act on. */
const pullRequestEventSchema = z.object({
  action: z.string(),
  number: z.number().int().positive(),
  pull_request: z.object({
    number: z.number().int().positive(),
    title: z.string().nullish(),
    user: z.object({ login: z.string() }).nullish(),
  }),
  repository: z.object({
    name: z.string(),
    owner: z.object({ login: z.string() }),
  }),
});

export type PullRequestEvent = z.infer<typeof pullRequestEventSchema>;

/** Actions that warrant a (re)review. */
const REVIEWABLE_ACTIONS = new Set(["opened", "reopened", "synchronize", "ready_for_review"]);

export interface ParsedWebhook {
  shouldReview: boolean;
  repo: { owner: string; name: string };
  number: number;
  title?: string;
  author?: string;
}

/** Parse a `pull_request` event, deciding whether it should trigger a review. */
export function parsePullRequestEvent(payload: unknown): ParsedWebhook {
  const event = pullRequestEventSchema.parse(payload);
  return {
    shouldReview: REVIEWABLE_ACTIONS.has(event.action),
    repo: { owner: event.repository.owner.login, name: event.repository.name },
    number: event.pull_request.number,
    title: event.pull_request.title ?? undefined,
    author: event.pull_request.user?.login,
  };
}
