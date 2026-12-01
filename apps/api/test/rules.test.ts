import { describe, it, expect } from "vitest";
import { BUILTIN_RULES } from "../src/engine/rules/builtin.js";
import { runRules } from "../src/engine/rules/engine.js";
import type { AnalyzedFile } from "../src/engine/types.js";

function file(path: string, lines: string[]): AnalyzedFile {
  return {
    path,
    status: "modified",
    addedLines: lines.map((content, i) => ({ newLine: i + 1, content })),
  };
}

function ruleIds(path: string, lines: string[]): string[] {
  return runRules([file(path, lines)], BUILTIN_RULES).map((f) => f.ruleId);
}

describe("built-in rules", () => {
  it("has unique, stable rule IDs", () => {
    const ids = BUILTIN_RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  const cases: { rule: string; path: string; hit: string; miss: string }[] = [
    {
      rule: "RP-CONFIG-001",
      path: "src/settings.ts",
      hit: `const password = "hunter2hunter2";`,
      miss: `const password = process.env.DB_PASSWORD;`,
    },
    { rule: "RP-CODE-001", path: "src/calc.js", hit: "return eval(expr);", miss: "return evaluate(expr);" },
    {
      rule: "RP-SQL-001",
      path: "src/repo.ts",
      hit: "db.query(`SELECT * FROM users WHERE id = ${id}`);",
      miss: `db.query("SELECT * FROM users WHERE id = ?", [id]);`,
    },
    {
      rule: "RP-NET-001",
      path: "src/client.ts",
      hit: `const base = "http://api.example.com";`,
      miss: `const base = "http://localhost:3000";`,
    },
    { rule: "RP-ERR-001", path: "src/a.ts", hit: "try { run(); } catch (e) {}", miss: "catch (e) { log(e); }" },
    { rule: "RP-ERR-002", path: "app/main.py", hit: "    except:", miss: "    except ValueError:" },
    { rule: "RP-TYPE-001", path: "src/a.ts", hit: "function f(x: any) {}", miss: "function f(x: unknown) {}" },
    { rule: "RP-LOG-001", path: "src/a.ts", hit: `console.log("here");`, miss: `logger.info("here");` },
    { rule: "RP-TODO-001", path: "src/a.go", hit: "// TODO: handle retries", miss: "// handles retries" },
  ];

  for (const c of cases) {
    it(`${c.rule} flags "${c.hit}" but not "${c.miss}"`, () => {
      expect(ruleIds(c.path, [c.hit])).toContain(c.rule);
      expect(ruleIds(c.path, [c.miss])).not.toContain(c.rule);
    });
  }

  it("flags credentials in camelCase and snake_case identifiers", () => {
    expect(ruleIds("src/a.ts", [`const stripeSecret = "s3cr3t-demo-0001";`])).toContain("RP-CONFIG-001");
    expect(ruleIds("src/a.ts", [`db_password: "s3cr3t-demo-0001",`])).toContain("RP-CONFIG-001");
    // A keyword that is only a prefix of a longer word is not a credential name.
    expect(ruleIds("src/a.ts", [`const secretsManager = "aws-secrets-manager";`])).not.toContain("RP-CONFIG-001");
  });

  it("skips placeholder credentials", () => {
    expect(ruleIds("src/a.ts", [`const apiKey = "your-api-key-here";`])).not.toContain("RP-CONFIG-001");
  });

  it("respects file scoping", () => {
    // `any` is a TypeScript concept; the rule must not fire on Python.
    expect(ruleIds("src/a.py", ["x: any = 1"])).not.toContain("RP-TYPE-001");
    // Debug logging in tests is fine.
    expect(ruleIds("src/a.test.ts", [`console.log("debug");`])).not.toContain("RP-LOG-001");
  });
});

describe("runRules", () => {
  it("reports the new-file line number and full finding metadata", () => {
    const [finding] = runRules([file("src/a.ts", ["const ok = 1;", "eval(code);"])], BUILTIN_RULES);
    expect(finding).toMatchObject({
      ruleId: "RP-CODE-001",
      source: "rule",
      category: "security",
      severity: "high",
      filePath: "src/a.ts",
      line: 2,
    });
  });

  it("caps repeated hits of one rule per file", () => {
    const lines = Array.from({ length: 10 }, (_, i) => `// TODO item ${i}`);
    expect(runRules([file("src/a.ts", lines)], BUILTIN_RULES, { maxPerRulePerFile: 2 })).toHaveLength(2);
  });

  it("is safe with stateful global regexes", () => {
    const rule = { ...BUILTIN_RULES[0]!, id: "G", pattern: /x/g, appliesTo: undefined, skipPaths: undefined, ignoreLine: undefined };
    expect(runRules([file("a.ts", ["x", "x", "x"])], [rule])).toHaveLength(3);
  });
});
