import { relative } from "node:path";

/**
 * Format violations into terminal, markdown, JSON, or SARIF 2.1.0 output.
 */

const CATEGORY_LABEL = { color: "Color", spacing: "Spacing", font: "Font Size", radius: "Radius" };

export function formatTerminal(violations, { baseDir = process.cwd() } = {}) {
  if (!violations.length) return "\n  No hardcoded values found. Your codebase is clean.\n";

  const grouped = groupByFile(violations);
  const lines = [""];

  for (const [file, items] of grouped) {
    const rel = relative(baseDir, file) || file;
    lines.push(`  ${rel}`);
    for (const v of items) {
      const tag = v.matchType === "nearest" ? " (~)" : "";
      const arrow = v.suggestion ? ` -> ${v.suggestion}${tag}` : "";
      lines.push(`    L${v.line}:${v.col}  ${v.raw}${arrow}  (${CATEGORY_LABEL[v.category]})`);
    }
    lines.push("");
  }

  const stats = computeStats(violations);
  lines.push("  ─────────────────────────────────");
  lines.push(`  Total: ${violations.length} hardcoded values in ${grouped.size} files`);
  lines.push(`  Colors: ${stats.color}  Spacing: ${stats.spacing}  Fonts: ${stats.font}  Radius: ${stats.radius}`);
  lines.push(`  Auto-fixable (exact): ${stats.exact}  Suggested (nearest): ${stats.nearest}`);
  lines.push("");

  return lines.join("\n");
}

export function formatMarkdown(violations, { baseDir = process.cwd() } = {}) {
  if (!violations.length) return "# ds-lint Report\n\nNo hardcoded values found.\n";

  const grouped = groupByFile(violations);
  const stats = computeStats(violations);
  const lines = [
    "# ds-lint Report\n",
    `**${violations.length}** hardcoded values in **${grouped.size}** files\n`,
    "| Category | Count |",
    "|----------|------:|",
    `| Color | ${stats.color} |`,
    `| Spacing | ${stats.spacing} |`,
    `| Font Size | ${stats.font} |`,
    `| Radius | ${stats.radius} |`,
    `| **Auto-fixable (exact)** | **${stats.exact}** |`,
    `| **Nearest suggestion** | **${stats.nearest}** |`,
    "",
  ];

  for (const [file, items] of grouped) {
    const rel = relative(baseDir, file) || file;
    lines.push(`## \`${rel}\`\n`);
    lines.push("| Line | Value | Suggestion | Category |");
    lines.push("|------|-------|------------|----------|");
    for (const v of items) {
      const sug = v.suggestion ? `\`${v.suggestion}\`${v.matchType === "nearest" ? " *(nearest)*" : ""}` : "—";
      lines.push(`| ${v.line}:${v.col} | \`${v.raw}\` | ${sug} | ${CATEGORY_LABEL[v.category]} |`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

export function formatJSON(violations) {
  const stats = computeStats(violations);
  return JSON.stringify({ total: violations.length, stats, violations }, null, 2);
}

/**
 * Standard SARIF 2.1.0 output for GitHub Code Scanning and PR inline annotations.
 */
export function formatSARIF(violations, { baseDir = process.cwd(), version = "0.2.0" } = {}) {
  const rules = [
    { id: "ds-lint/color", name: "NoHardcodedColor", shortDescription: { text: "Avoid hardcoded colors; use a design token." } },
    { id: "ds-lint/spacing", name: "NoHardcodedSpacing", shortDescription: { text: "Avoid hardcoded spacing; use a spacing token." } },
    { id: "ds-lint/font", name: "NoHardcodedFontSize", shortDescription: { text: "Avoid hardcoded font metrics; use a typography token." } },
    { id: "ds-lint/radius", name: "NoHardcodedRadius", shortDescription: { text: "Avoid hardcoded border-radius; use a radius token." } },
  ];

  const results = violations.map(v => {
    const uri = (relative(baseDir, v.file) || v.file).replaceAll("\\", "/");
    const sug = v.suggestion ? ` Replace with ${v.suggestion}${v.matchType === "nearest" ? " (nearest token)" : ""}.` : "";
    return {
      ruleId: `ds-lint/${v.category}`,
      level: "warning",
      message: {
        text: `Hardcoded ${CATEGORY_LABEL[v.category].toLowerCase()} value '${v.raw}'.${sug}`,
      },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri },
            region: {
              startLine: v.line,
              startColumn: v.col,
              endColumn: v.col + v.raw.length,
            },
          },
        },
      ],
    };
  });

  return JSON.stringify(
    {
      $schema: "https://json.schemastore.org/sarif-2.1.0.json",
      version: "2.1.0",
      runs: [
        {
          tool: {
            driver: {
              name: "ds-lint",
              version,
              informationUri: "https://github.com/AndrewAntoshkin/ds-lint",
              rules,
            },
          },
          results,
        },
      ],
    },
    null,
    2
  );
}

function groupByFile(violations) {
  const map = new Map();
  for (const v of violations) {
    if (!map.has(v.file)) map.set(v.file, []);
    map.get(v.file).push(v);
  }
  return map;
}

export function computeStats(violations) {
  const s = { color: 0, spacing: 0, font: 0, radius: 0, fixable: 0, exact: 0, nearest: 0 };
  for (const v of violations) {
    s[v.category] = (s[v.category] || 0) + 1;
    if (v.suggestion) {
      s.fixable++;
      if (v.matchType === "exact") s.exact++;
      else s.nearest++;
    }
  }
  return s;
}
