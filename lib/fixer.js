import { readFileSync, writeFileSync } from "node:fs";

/**
 * Deterministically replace hardcoded design values with matched tokens.
 * By default only applies exact token matches; pass `includeNearest: true` to also apply nearest suggestions.
 * Returns { filesModified, totalFixed, edits: [{ file, line, from, to, matchType }] }.
 */
export function applyFixes(violations, { dryRun = false, includeNearest = false } = {}) {
  const byFile = new Map();
  for (const v of violations) {
    if (!v.suggestion) continue;
    if (!includeNearest && v.matchType !== "exact") continue;
    if (!byFile.has(v.file)) byFile.set(v.file, []);
    byFile.get(v.file).push(v);
  }

  let filesModified = 0;
  let totalFixed = 0;
  const edits = [];

  for (const [file, items] of byFile) {
    const original = readFileSync(file, "utf8");
    const lines = original.split("\n");

    // Apply edits from right to left on each line so column offsets remain valid
    const sorted = [...items].sort((a, b) => (b.line - a.line) || (b.col - a.col));
    let changed = false;

    for (const v of sorted) {
      const idx = v.line - 1;
      const line = lines[idx];
      if (line === undefined) continue;
      const start = v.col - 1;
      if (line.slice(start, start + v.raw.length) !== v.raw) continue;

      lines[idx] = line.slice(0, start) + v.suggestion + line.slice(start + v.raw.length);
      changed = true;
      totalFixed++;
      edits.push({
        file,
        line: v.line,
        from: v.raw,
        to: v.suggestion,
        matchType: v.matchType,
      });
    }

    if (changed) {
      filesModified++;
      if (!dryRun) {
        writeFileSync(file, lines.join("\n"), "utf8");
      }
    }
  }

  return { filesModified, totalFixed, edits };
}
