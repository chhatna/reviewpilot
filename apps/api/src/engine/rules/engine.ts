import type { Finding } from "../../domain/types.js";
import type { AnalyzedFile } from "../types.js";
import type { Rule } from "./rule.js";

export interface RuleEngineOptions {
  /**
   * Maximum findings a single rule may report per file. Repeated hits of the
   * same rule add little signal, and a bot that floods a PR gets ignored.
   */
  maxPerRulePerFile?: number;
}

function ruleApplies(rule: Rule, path: string): boolean {
  if (rule.appliesTo && !rule.appliesTo.test(path)) return false;
  if (rule.skipPaths && rule.skipPaths.test(path)) return false;
  return true;
}

function matches(pattern: RegExp, text: string): boolean {
  // Stateful (global/sticky) regexes carry lastIndex between calls.
  pattern.lastIndex = 0;
  return pattern.test(text);
}

export function runRules(
  files: readonly AnalyzedFile[],
  rules: readonly Rule[],
  options: RuleEngineOptions = {},
): Finding[] {
  const cap = options.maxPerRulePerFile ?? 3;
  const findings: Finding[] = [];

  for (const file of files) {
    for (const rule of rules) {
      if (!ruleApplies(rule, file.path)) continue;

      let hits = 0;
      for (const line of file.addedLines) {
        if (hits >= cap) break;
        if (!matches(rule.pattern, line.content)) continue;
        if (rule.ignoreLine && matches(rule.ignoreLine, line.content)) continue;

        findings.push({
          ruleId: rule.id,
          source: "rule",
          category: rule.category,
          severity: rule.severity,
          title: rule.title,
          message: rule.message,
          filePath: file.path,
          line: line.newLine,
          suggestion: rule.suggestion,
        });
        hits++;
      }
    }
  }

  return findings;
}
