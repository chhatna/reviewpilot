/**
 * Database schema, expressed as ordered migrations. Each migration bumps
 * `PRAGMA user_version`; `migrate()` applies only the ones not yet applied,
 * so the same code path initializes a fresh database and upgrades an old one.
 */
export const MIGRATIONS: readonly string[] = [
  // v1 — initial schema
  `
  CREATE TABLE repos (
    id         INTEGER PRIMARY KEY,
    owner      TEXT NOT NULL,
    name       TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (owner, name)
  );

  CREATE TABLE pull_requests (
    id         INTEGER PRIMARY KEY,
    repo_id    INTEGER NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
    number     INTEGER NOT NULL,
    title      TEXT,
    author     TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (repo_id, number)
  );

  CREATE TABLE reviews (
    id              INTEGER PRIMARY KEY,
    pull_request_id INTEGER NOT NULL REFERENCES pull_requests(id) ON DELETE CASCADE,
    head_sha        TEXT,
    provider        TEXT NOT NULL,
    llm_model       TEXT,
    status          TEXT NOT NULL,
    summary         TEXT,
    duration_ms     INTEGER,
    created_at      TEXT NOT NULL
  );

  CREATE TABLE findings (
    id         INTEGER PRIMARY KEY,
    review_id  INTEGER NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
    rule_id    TEXT NOT NULL,
    source     TEXT NOT NULL,
    category   TEXT NOT NULL,
    severity   TEXT NOT NULL,
    title      TEXT NOT NULL,
    message    TEXT NOT NULL,
    file_path  TEXT,
    line       INTEGER,
    suggestion TEXT,
    status     TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL
  );

  CREATE INDEX idx_reviews_pr ON reviews(pull_request_id);
  CREATE INDEX idx_findings_review ON findings(review_id);
  CREATE INDEX idx_findings_category ON findings(category);
  CREATE INDEX idx_findings_severity ON findings(severity);
  `,
];
