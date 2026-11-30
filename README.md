# reviewpilot

An AI-powered GitHub pull-request review assistant. It gathers context from a pull
request, runs **deterministic security and quality checks**, asks an LLM for
**context-aware architectural suggestions**, posts a consolidated review back to the
PR, and records every finding so a **metrics dashboard** can show review volume,
finding categories, severity mix, and acceptance rate over time.

> Built from scratch as a systems/product project. Runs fully offline with a
> deterministic mock LLM provider (no API key required) and an embedded SQLite
> database, so it clones-and-runs with a single `npm install`.

## Why it is designed this way

- **Security findings are real, not "ask the model."** A rule engine performs
  deterministic static checks (hardcoded secrets, dangerous APIs, injection-prone
  patterns) with stable rule IDs and severities. The LLM adds judgement on
  architecture and maintainability on top of that deterministic base. This keeps
  results reproducible and explainable.
- **Provider abstraction.** The LLM layer has a `mock` provider (deterministic,
  offline, used in tests and demos) and an `openai` provider (any
  OpenAI-compatible endpoint). Swapping providers never touches the pipeline.
- **Everything is persisted.** Reviews and findings are stored in SQLite, which
  powers the metrics API and dashboard. The schema is portable to Postgres.

## Architecture

```
GitHub webhook / CLI
        │
        ▼
  Review pipeline ──► context builder ──► rule engine (deterministic)
        │                               └► LLM provider (architecture)
        ▼
  SQLite (reviews, findings) ──► metrics API ──► React + Recharts dashboard
        │
        ▼
  GitHub review (summary + inline comments)
```

## Monorepo layout

| Path       | Description                                        |
| ---------- | -------------------------------------------------- |
| `apps/api` | Fastify API, review pipeline, GitHub client, CLI   |
| `apps/web` | Vite + React + Recharts metrics dashboard          |

## Quick start

```bash
npm install
cp .env.example .env     # defaults work offline (LLM_PROVIDER=mock)
npm run dev              # starts the API on http://localhost:3000
npm run dev:web          # starts the dashboard (in a second terminal)
```

Review a pull request from the command line:

```bash
npm run review -- --repo owner/name --pr 42
```

## Scripts

| Command            | Description                          |
| ------------------ | ------------------------------------ |
| `npm run dev`      | Run the API in watch mode            |
| `npm run dev:web`  | Run the dashboard in watch mode      |
| `npm test`         | Run the API test suite (Vitest)      |
| `npm run lint`     | Lint the whole repo                  |
| `npm run typecheck`| Type-check all workspaces            |
| `npm run build`    | Build all workspaces                 |

## License

MIT
