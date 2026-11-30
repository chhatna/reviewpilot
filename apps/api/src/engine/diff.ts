import type { AddedLine, AnalyzedFile, ChangedFile } from "./types.js";

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/**
 * Extract the lines a unified diff adds, each tagged with its line number in
 * the new version of the file. Context lines advance the new-file counter;
 * removed lines do not exist in the new file, so they do not.
 */
export function parseAddedLines(patch: string): AddedLine[] {
  const added: AddedLine[] = [];
  let newLine = 0;
  let inHunk = false;

  for (const raw of patch.split("\n")) {
    const line = raw.replace(/\r$/, "");
    const header = HUNK_HEADER.exec(line);
    if (header) {
      newLine = Number(header[1]);
      inHunk = true;
      continue;
    }
    if (!inHunk || line.startsWith("+++") || line.startsWith("---")) {
      continue;
    }
    if (line.startsWith("+")) {
      added.push({ newLine, content: line.slice(1) });
      newLine++;
    } else if (line.startsWith(" ")) {
      newLine++;
    }
    // "-" lines and "\ No newline at end of file" markers do not advance the counter.
  }

  return added;
}

export function analyzeFile(file: ChangedFile): AnalyzedFile {
  return {
    path: file.path,
    status: file.status,
    addedLines: file.patch && file.status !== "removed" ? parseAddedLines(file.patch) : [],
  };
}
