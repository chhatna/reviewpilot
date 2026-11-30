import { describe, it, expect } from "vitest";
import { analyzeFile, parseAddedLines } from "../src/engine/diff.js";

describe("parseAddedLines", () => {
  it("tracks new-file line numbers across context, removed, and added lines", () => {
    const patch = [
      "@@ -10,4 +10,5 @@ function main() {",
      " const a = 1;", // new line 10
      "-const b = 2;", // removed: not in new file
      "+const b = 3;", // new line 11
      "+const c = 4;", // new line 12
      " return a;", // new line 13
    ].join("\n");

    expect(parseAddedLines(patch)).toEqual([
      { newLine: 11, content: "const b = 3;" },
      { newLine: 12, content: "const c = 4;" },
    ]);
  });

  it("handles multiple hunks and resets the counter at each header", () => {
    const patch = ["@@ -1,1 +1,2 @@", " x", "+y", "@@ -50,1 +51,2 @@", " p", "+q"].join("\n");
    expect(parseAddedLines(patch)).toEqual([
      { newLine: 2, content: "y" },
      { newLine: 52, content: "q" },
    ]);
  });

  it("ignores file headers, no-newline markers, and CRLF endings", () => {
    const patch = [
      "--- a/file.ts",
      "+++ b/file.ts",
      "@@ -0,0 +1,1 @@\r",
      "+only line\r",
      "\\ No newline at end of file",
    ].join("\n");
    expect(parseAddedLines(patch)).toEqual([{ newLine: 1, content: "only line" }]);
  });

  it("supports hunk headers without explicit counts", () => {
    expect(parseAddedLines("@@ -3 +3 @@\n+z")).toEqual([{ newLine: 3, content: "z" }]);
  });
});

describe("analyzeFile", () => {
  it("returns no added lines for removed files or files without a patch", () => {
    expect(
      analyzeFile({ path: "a.ts", status: "removed", additions: 0, deletions: 3, patch: "@@ -1,1 +0,0 @@\n-x" })
        .addedLines,
    ).toEqual([]);
    expect(analyzeFile({ path: "img.png", status: "added", additions: 0, deletions: 0 }).addedLines).toEqual([]);
  });
});
