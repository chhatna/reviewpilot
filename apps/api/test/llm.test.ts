import { describe, it, expect } from "vitest";
import { analyzeFile } from "../src/engine/diff.js";
import { MockProvider } from "../src/engine/llm/mock.js";
import { OpenAiProvider, buildPrompt } from "../src/engine/llm/openai.js";
import { LlmError, type LlmReviewRequest } from "../src/engine/llm/provider.js";
import type { ChangedFile } from "../src/engine/types.js";

function request(files: ChangedFile[]): LlmReviewRequest {
  return {
    pr: { repo: { owner: "acme", name: "widget" }, number: 1, title: "Add feature" },
    files,
    analyzed: files.map(analyzeFile),
    ruleFindings: [],
  };
}

function patchWithLines(n: number): string {
  return `@@ -0,0 +1,${n} @@\n` + Array.from({ length: n }, (_, i) => `+line ${i}`).join("\n");
}

describe("MockProvider", () => {
  it("flags source changes without tests", async () => {
    const res = await new MockProvider().review(
      request([{ path: "src/a.ts", status: "modified", additions: 1, deletions: 0, patch: patchWithLines(1) }]),
    );
    expect(res.findings.map((f) => f.title)).toContain("Source changed without tests");
  });

  it("does not flag when tests change alongside source", async () => {
    const res = await new MockProvider().review(
      request([
        { path: "src/a.ts", status: "modified", additions: 1, deletions: 0, patch: patchWithLines(1) },
        { path: "test/a.test.ts", status: "modified", additions: 1, deletions: 0, patch: patchWithLines(1) },
      ]),
    );
    expect(res.findings).toEqual([]);
    expect(res.summary).toContain("No structural concerns");
  });

  it("flags large PRs and large single-file changes", async () => {
    const provider = new MockProvider({ maxFiles: 2, maxAddedLinesPerFile: 5 });
    const files: ChangedFile[] = [
      { path: "src/big.ts", status: "added", additions: 10, deletions: 0, patch: patchWithLines(10) },
      { path: "test/b.test.ts", status: "added", additions: 1, deletions: 0, patch: patchWithLines(1) },
      { path: "README.md", status: "modified", additions: 1, deletions: 0, patch: patchWithLines(1) },
    ];
    const titles = (await provider.review(request(files))).findings.map((f) => f.title);
    expect(titles).toEqual(["Large pull request", "Large change to a single file"]);
  });
});

function fakeFetch(body: unknown, status = 200): typeof fetch {
  return (async () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status })) as typeof fetch;
}

function completion(content: unknown) {
  return { choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }] };
}

const baseOptions = { baseUrl: "https://llm.test/v1", apiKey: "test-key", model: "test-model" };
const oneFile = request([
  { path: "src/a.ts", status: "modified", additions: 1, deletions: 0, patch: patchWithLines(1) },
]);

describe("OpenAiProvider", () => {
  it("requires an API key", () => {
    expect(() => new OpenAiProvider({ ...baseOptions, apiKey: "" })).toThrow(LlmError);
  });

  it("parses and normalizes a valid response", async () => {
    let captured: { url: string; body: { model: string } } | undefined;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      captured = { url, body: JSON.parse(init.body as string) };
      return new Response(
        JSON.stringify(
          completion({
            summary: "Looks reasonable.",
            findings: [
              {
                category: "architecture",
                severity: "medium",
                title: "Leaky abstraction",
                message: "The handler reaches into storage internals.",
                filePath: "src/a.ts",
                line: 1,
                suggestion: "Go through the repository interface.",
              },
            ],
          }),
        ),
      );
    }) as unknown as typeof fetch;

    const res = await new OpenAiProvider({ ...baseOptions, fetch: fetchImpl }).review(oneFile);
    expect(captured?.url).toBe("https://llm.test/v1/chat/completions");
    expect(captured?.body.model).toBe("test-model");
    expect(res.summary).toBe("Looks reasonable.");
    expect(res.findings[0]).toMatchObject({ ruleId: "LLM-ARCHITECTURE", source: "llm", line: 1 });
  });

  it("raises LlmError on HTTP errors, invalid JSON, and schema violations", async () => {
    const cases: typeof fetch[] = [
      fakeFetch("rate limited", 429),
      fakeFetch(completion("not json")),
      fakeFetch(completion({ summary: "x", findings: [{ category: "nonsense" }] })),
      fakeFetch({ choices: [] }),
    ];
    for (const fetchImpl of cases) {
      await expect(new OpenAiProvider({ ...baseOptions, fetch: fetchImpl }).review(oneFile)).rejects.toThrow(LlmError);
    }
  });
});

describe("buildPrompt", () => {
  it("lists already-reported findings and truncates diffs to the budget", () => {
    const req = request([
      { path: "a.ts", status: "modified", additions: 50, deletions: 0, patch: patchWithLines(50) },
      { path: "b.ts", status: "modified", additions: 50, deletions: 0, patch: patchWithLines(50) },
    ]);
    req.ruleFindings = [
      {
        ruleId: "RP-TODO-001",
        source: "rule",
        category: "maintainability",
        severity: "info",
        title: "Unresolved TODO/FIXME",
        message: "",
        filePath: "a.ts",
        line: 3,
        suggestion: null,
      },
    ];
    const prompt = buildPrompt(req, 100);
    expect(prompt).toContain("[RP-TODO-001] a.ts:3");
    expect(prompt).toContain("(truncated)");
    expect(prompt).toContain("1 more file diff(s) omitted");
  });
});
