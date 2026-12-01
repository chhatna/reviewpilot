import type { Rule } from "./rule.js";

const JS_TS = /\.(c|m)?[jt]sx?$/;
const TS = /\.tsx?$/;
const PYTHON = /\.py$/;
const TEST_FILES = /(^|\/)(test|tests|__tests__)\/|\.(test|spec)\.[a-z]+$/;

export const BUILTIN_RULES: readonly Rule[] = [
  {
    id: "RP-CONFIG-001",
    category: "security",
    severity: "high",
    title: "Credential committed as a string literal",
    message:
      "A credential-like value is assigned from a string literal. Values in source control are visible to everyone with repository access and are hard to rotate.",
    suggestion:
      "Read the value from configuration (an environment variable or your secrets manager) and rotate the committed value.",
    // `\w*?` admits identifier prefixes so camelCase/snake_case names (stripeSecret, db_password) match.
    pattern:
      /\b\w*?(password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token)\b["']?\s*[:=]\s*["'][^"'\s]{8,}["']/i,
    ignoreLine: /(example|placeholder|changeme|dummy|your[_-]|<[^>]+>|\*{3,})/i,
    skipPaths: TEST_FILES,
  },
  {
    id: "RP-CODE-001",
    category: "security",
    severity: "high",
    title: "Dynamic code evaluation",
    message:
      "Evaluating strings as code makes behavior hard to reason about, defeats static analysis and type checking, and is a frequent source of defects.",
    suggestion: "Replace it with explicit logic or a lookup table; use JSON.parse for data.",
    pattern: /\beval\s*\(|\bnew\s+Function\s*\(/,
    appliesTo: JS_TS,
  },
  {
    id: "RP-SQL-001",
    category: "security",
    severity: "medium",
    title: "SQL assembled from strings",
    message:
      "This query appears to be built by string interpolation or concatenation, which is fragile with quoting and makes queries harder to review and cache.",
    suggestion: "Use a parameterized query or prepared statement and pass values as bound parameters.",
    pattern:
      /`[^`]*\b(SELECT|INSERT|UPDATE|DELETE)\b[^`]*\$\{[^`]*`|["'][^"']*\b(SELECT|INSERT|UPDATE|DELETE)\b[^"']*["']\s*\+/i,
  },
  {
    id: "RP-NET-001",
    category: "security",
    severity: "low",
    title: "Plain HTTP URL for a remote endpoint",
    message: "A non-local endpoint is referenced over http://, so the traffic is not encrypted in transit.",
    suggestion: "Use https:// for remote endpoints.",
    pattern: /["'`]http:\/\/(?!localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])[^"'`\s]+/i,
    skipPaths: TEST_FILES,
  },
  {
    id: "RP-ERR-001",
    category: "bug",
    severity: "medium",
    title: "Empty catch block",
    message:
      "An empty catch block silently discards errors, hiding failures and making incidents hard to diagnose.",
    suggestion: "Log, rethrow, or handle the error explicitly; add a comment if ignoring it is intentional.",
    pattern: /\bcatch\s*(\([^)]*\))?\s*\{\s*\}/,
    appliesTo: JS_TS,
  },
  {
    id: "RP-ERR-002",
    category: "bug",
    severity: "medium",
    title: "Bare except clause",
    message:
      "A bare `except:` also catches SystemExit and KeyboardInterrupt, masking unrelated failures.",
    suggestion: "Catch a specific exception type, or at least `except Exception:`.",
    pattern: /^\s*except\s*:/,
    appliesTo: PYTHON,
  },
  {
    id: "RP-TYPE-001",
    category: "maintainability",
    severity: "low",
    title: "Explicit `any` type",
    message: "`any` turns off type checking for this value, so type errors here are not caught at compile time.",
    suggestion: "Use a specific type, a generic, or `unknown` with narrowing.",
    pattern: /:\s*any\b|\bas\s+any\b|<any>/,
    appliesTo: TS,
  },
  {
    id: "RP-LOG-001",
    category: "maintainability",
    severity: "info",
    title: "Debug logging left in code",
    message: "Debug logging in application code adds noise to production logs.",
    suggestion: "Remove it or route it through the application's structured logger.",
    pattern: /\bconsole\.(log|debug)\s*\(/,
    appliesTo: JS_TS,
    skipPaths: TEST_FILES,
  },
  {
    id: "RP-TODO-001",
    category: "maintainability",
    severity: "info",
    title: "Unresolved TODO/FIXME",
    message: "A TODO/FIXME marker was added; untracked follow-ups tend to be forgotten.",
    suggestion: "Link it to an issue, or resolve it before merging.",
    pattern: /\b(TODO|FIXME|HACK)\b/,
  },
];
