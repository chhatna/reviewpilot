# reviewpilot — resume & LinkedIn copy

Drop-in text matching the style of your existing resume projects. Everything
below is backed by code in this repository.

## Resume entry (matches your `llmserve` / `raftkv` format)

**reviewpilot: AI pull-request review assistant**
TypeScript, Node.js, Fastify, React, SQLite, GitHub API, Zod, Docker · github.com/chhatna/reviewpilot

- Built from scratch: a GitHub pull-request reviewer that parses diffs, runs a
  deterministic rule engine for code-quality checks, layers LLM architectural
  review on top, and posts a consolidated review with inline comments back to
  the PR — wired to GitHub via HMAC-verified (`X-Hub-Signature-256`) webhooks.
- Designed a provider abstraction (deterministic offline mock + any
  OpenAI-compatible endpoint) and treat model output as untrusted: schema-validated,
  de-duplicated against rule hits, and anchored to diff lines, with graceful
  degradation to rule findings when the model call fails.
- Persisted every review and finding in an embedded store (Node's built-in
  `node:sqlite`, zero native deps) with migrations, and surfaced a metrics API +
  React/Recharts dashboard tracking review volume, severity/category mix, and
  finding acceptance rate.
- ~3,000 lines of strict TypeScript across an npm-workspaces monorepo, 59 unit/
  integration tests (Vitest), and GitHub Actions CI running lint, type-check,
  tests, and build.

## Shorter two-line variant

**reviewpilot — AI PR review assistant** (TypeScript, Fastify, React, SQLite, GitHub API) · github.com/chhatna/reviewpilot
Webhook-driven GitHub reviewer: diff parsing, a deterministic rule engine plus a swappable LLM provider, inline review comments, and a metrics dashboard (review volume, severity mix, acceptance rate). npm-workspaces monorepo, 59 tests, CI, Docker.

## LinkedIn "Projects" description

reviewpilot is an AI-powered GitHub pull-request review assistant I built from
scratch in TypeScript. It receives signed GitHub webhooks, pulls the PR diff,
and produces a review in two layers: a deterministic rule engine that flags
code-quality issues (credential literals, dynamic eval, string-built SQL, empty
catch blocks, and more) with stable rule IDs, plus an LLM layer that adds
architecture and maintainability feedback. Model output is schema-validated and
anchored to the diff, so the bot never posts invalid or hallucinated inline
comments, and it degrades gracefully to rule findings if the model is
unavailable. Reviews and findings are persisted and rolled up into a React +
Recharts dashboard showing review volume, severity/category breakdowns, and the
rate at which developers accept the bot's suggestions. It runs fully offline
with a mock provider and an embedded SQLite database, ships with a CLI, Docker
packaging, and GitHub Actions CI (lint, type-check, 59 tests, build).

Tech: TypeScript, Node.js, Fastify, Octokit, Zod, node:sqlite, React, Vite,
Recharts, Vitest, Docker.

## Talking points for interviews

- **Why a rule engine *and* an LLM?** Deterministic rules give reproducible,
  explainable, zero-cost results with stable IDs; the LLM adds judgement the
  rules can't. The two are combined, de-duplicated, and sorted by severity.
- **Trusting model output:** `zod` schema validation → anchor to diff lines
  (GitHub rejects inline comments off the diff) → demote out-of-diff comments to
  file/PR level → drop duplicates of rule hits. See `engine/pipeline.ts`.
- **Security of the webhook:** constant-time HMAC-SHA256 comparison over the raw
  request body; a custom Fastify content-type parser preserves the exact bytes.
- **Testability:** GitHub access sits behind a `GitHubGateway` interface, so the
  whole fetch→analyze→persist→post flow runs against an in-memory fake; the
  OpenAI provider is tested with an injected `fetch`.
- **Zero-friction setup:** `node:sqlite` removes the native-build pain of
  `better-sqlite3`; a mock provider means it clones-and-runs with no API keys.
