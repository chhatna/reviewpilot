# reviewpilot

An AI-powered GitHub pull-request review assistant. It gathers context from a pull
request, runs **deterministic code-quality checks**, asks an LLM for
**context-aware architectural suggestions**, posts a consolidated review back to the
PR, and records every finding so a **metrics dashboard** can show review volume,
finding categories, severity mix, and acceptance rate over time.

> Built from scratch. Runs fully offline with a deterministic mock LLM provider
> (no API key required) and an embedded SQLite database (Node's built-in
> `node:sqlite`, no native build step), so it clones-and-runs with one
> `npm install`.

![reviewpilot dashboard](docs/dashboard.png)

## Why it is designed this way

- **Checks are real and deterministic, not just "ask the model."** A rule engine
  performs line-level static checks (credential literals, dynamic `eval`,
  string-built SQL, empty catch blocks, plain-HTTP endpoints, `any` types, stray
  debug logs, TODOs) with stable rule IDs and severities. The LLM adds judgement
  on architecture and maintainability on top of that reproducible base.
- **Untrusted model output is contained.** LLM responses are schema-validated,
  de-duplicated against rule findings, and *anchored*: a comment on a line that
  is not part of the diff is demoted to a file-level or PR-level comment rather
  than failing the review (GitHub rejects inline comments off the diff).
- **Provider abstraction.** A `mock` provider (deterministic, offline) and an
  `openai` provider (any OpenAI-compatible endpoint) implement one interface, so
  swapping providers never touches the pipeline. If the model call fails, the
  review degrades gracefully to rule findings only.
- **Everything is persisted.** Reviews and findings live in SQLite, powering the
  metrics API and dashboard. The schema is portable to PostgreSQL.

## Architecture

```
GitHub webhook / CLI / REST
          │
          ▼
   Review pipeline ──► diff parser ──► rule engine (deterministic)
          │                         └► LLM provider (architecture/maintainability)
          │                            → schema-validate → anchor → dedupe
          ▼
   SQLite (reviews, findings) ──► metrics API ──► React + Recharts dashboard
          │
          ▼
   GitHub review (summary + inline comments)
```

## Monorepo layout

| Path                     | Description                                              |
| ------------------------ | -------------------------------------------------------- |
| `apps/api/src/engine`    | Diff parser, rule engine, LLM providers, review pipeline |
| `apps/api/src/github`    | Gateway, webhook verification, review formatting         |
| `apps/api/src/db`        | `node:sqlite` store and migrations                       |
| `apps/api/src/metrics`   | Aggregation queries                                      |
| `apps/api/src/routes`    | Fastify REST + webhook routes                            |
| `apps/web`               | Vite + React + Recharts metrics dashboard                |

## Quick start

```bash
npm install
cp .env.example .env         # defaults work offline (LLM_PROVIDER=mock)

# See the dashboard with sample data:
npm run seed --workspace apps/api   # writes a demo database
npm run dev                          # API + dashboard on http://localhost:3000

# Dashboard in dev/hot-reload mode (second terminal), proxying /api to the API:
npm run dev:web                      # http://localhost:5173
```

Review a pull request from the command line:

```bash
# Analyze only (default): prints findings, does not comment on the PR.
npm run review --workspace apps/api -- --repo owner/name --pr 42

# Post the review back to GitHub (needs GITHUB_TOKEN with pull_requests:write):
npm run review --workspace apps/api -- --repo owner/name --pr 42 --post
```

Run with Docker:

```bash
docker compose up --build        # http://localhost:3000
```

## Connecting it to GitHub

1. Create a repository webhook (or GitHub App) pointing at
   `POST /api/webhook/github`, content type `application/json`, event
   **Pull requests**.
2. Set the same secret in the webhook and in `GITHUB_WEBHOOK_SECRET`; the server
   verifies the `X-Hub-Signature-256` HMAC and rejects anything that does not match.
3. Provide a `GITHUB_TOKEN` so reviewpilot can read diffs and post reviews.

On `opened` / `reopened` / `synchronize` / `ready_for_review` the server queues a
review asynchronously and responds `202` immediately.

## HTTP API

| Method & path             | Description                                             |
| ------------------------- | ------------------------------------------------------- |
| `GET /health`             | Liveness probe                                          |
| `POST /api/webhook/github`| Signed GitHub webhook receiver                          |
| `POST /api/reviews`       | Trigger a review `{ repo, number, dryRun? }`            |
| `GET /api/reviews`        | Recent reviews                                          |
| `GET /api/reviews/:id`    | A review and its findings                               |
| `PATCH /api/findings/:id` | Set a finding's status (`accepted` / `dismissed`)       |
| `GET /api/metrics`        | Aggregated metrics for the dashboard                    |

## Rule catalog

| ID            | Category        | Severity | Flags                                   |
| ------------- | --------------- | -------- | --------------------------------------- |
| RP-CONFIG-001 | security        | high     | Credential assigned from a string literal |
| RP-CODE-001   | security        | high     | `eval` / `new Function` dynamic code    |
| RP-SQL-001    | security        | medium   | SQL assembled by interpolation/concatenation |
| RP-NET-001    | security        | low      | Plain `http://` remote endpoint         |
| RP-ERR-001    | bug             | medium   | Empty `catch {}` block                  |
| RP-ERR-002    | bug             | medium   | Bare `except:` (Python)                 |
| RP-TYPE-001   | maintainability | low      | Explicit `any` type (TypeScript)        |
| RP-LOG-001    | maintainability | info     | Debug logging left in code              |
| RP-TODO-001   | maintainability | info     | Unresolved TODO/FIXME/HACK              |

Each rule is declarative data (`apps/api/src/engine/rules/builtin.ts`) with file
scoping and ignore patterns, so the set is easy to extend and unit-test.

## Scripts

| Command             | Description                           |
| ------------------- | ------------------------------------- |
| `npm run dev`       | Run the API (serves the dashboard)    |
| `npm run dev:web`   | Run the dashboard with hot reload     |
| `npm test`          | API test suite (Vitest)               |
| `npm run lint`      | Lint the whole repo                   |
| `npm run typecheck` | Type-check all workspaces             |
| `npm run build`     | Build all workspaces                  |

## Tech

TypeScript · Node.js (`node:sqlite`) · Fastify · Octokit · Zod · Vitest ·
React · Vite · Recharts · Docker · GitHub Actions CI.

## License

MIT
