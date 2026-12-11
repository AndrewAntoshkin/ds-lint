#!/usr/bin/env node

import { resolve } from "node:path";
import { existsSync, statSync, writeFileSync, readFileSync } from "node:fs";
import { walkDir } from "../lib/walk.js";
import { scanFile } from "../lib/scanner.js";
import { loadTokens, discoverTokens } from "../lib/tokens.js";
import { applyFixes } from "../lib/fixer.js";
import { formatTerminal, formatMarkdown, formatJSON, formatSARIF } from "../lib/reporter.js";

const args = process.argv.slice(2);
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

if (args.includes("--help") || args.includes("-h")) {
  console.log(`
  ds-lint v${pkg.version} — Scan and auto-fix hardcoded design values

  Usage:
    ds-lint [file-or-dir] [options]

  Options:
    --tokens <file>    Token source (.css, .json, or .md; auto-discovered if omitted)
    --format <type>    Output: terminal (default), markdown, json, sarif
    --out <file>       Write report to file
    --fix              Auto-replace exact token matches in-place
    --fix-nearest      Also auto-replace nearest token matches (implies --fix)
    --dry-run          Preview --fix edits without modifying files
    --strict           Exit with code 1 if violations remain
    --version          Print version
    --help             Print this help

  Examples:
    ds-lint src/
    ds-lint src/Button.tsx --tokens tokens.css --fix
    ds-lint src/ --format sarif --out ds-lint.sarif --strict
    ds-lint src/ --tokens design-tokens.json --format json
`);
  process.exit(0);
}

if (args.includes("--version")) {
  console.log(pkg.version);
  process.exit(0);
}

function getFlagValue(flag) {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : null;
}

const VALUE_FLAGS = new Set(["--tokens", "--format", "--out"]);
let targetArg = null;
for (let i = 0; i < args.length; i++) {
  if (VALUE_FLAGS.has(args[i])) { i++; continue; }
  if (!args[i].startsWith("-")) { targetArg = args[i]; break; }
}
const target = targetArg ? resolve(targetArg) : resolve(".");

const tokensPath = getFlagValue("--tokens");
const format = (getFlagValue("--format") || "terminal").toLowerCase();
const outPath = getFlagValue("--out");
const strict = args.includes("--strict");
const fixNearest = args.includes("--fix-nearest");
const fix = args.includes("--fix") || fixNearest;
const dryRun = args.includes("--dry-run");
const isMachine = format === "json" || format === "sarif";

if (!existsSync(target)) {
  console.error(`Path not found: ${target}`);
  process.exit(1);
}

const tokens = tokensPath ? loadTokens(tokensPath) : discoverTokens(target);
const files = statSync(target).isFile() ? [target] : walkDir(target);

if (!files.length) {
  if (isMachine) console.log(format === "sarif" ? formatSARIF([], { version: pkg.version }) : formatJSON([]));
  else console.log("No source files found.");
  process.exit(0);
}

if (!isMachine) {
  const tokenNote = tokens.source ? ` (tokens: ${tokens.source})` : "";
  console.error(`Scanning ${files.length} file(s)...${tokenNote}`);
}

let allViolations = [];
for (const f of files) {
  if (tokens.source && resolve(f) === resolve(tokens.source)) continue;
  try {
    allViolations.push(...scanFile(f, tokens));
  } catch {
    // skip unreadable files
  }
}

if (fix && allViolations.length > 0) {
  const res = applyFixes(allViolations, { dryRun, includeNearest: fixNearest });
  if (!isMachine) {
    const mode = dryRun ? "[dry-run] Would fix" : "Fixed";
    console.error(`${mode} ${res.totalFixed} value(s) across ${res.filesModified} file(s).`);
  }
  if (!dryRun && res.totalFixed > 0) {
    // Re-scan to report only remaining unfixed violations
    allViolations = [];
    for (const f of files) {
      if (tokens.source && resolve(f) === resolve(tokens.source)) continue;
      try {
        allViolations.push(...scanFile(f, tokens));
      } catch { /* skip */ }
    }
  }
}

let output;
if (format === "markdown" || format === "md") output = formatMarkdown(allViolations);
else if (format === "json") output = formatJSON(allViolations);
else if (format === "sarif") output = formatSARIF(allViolations, { version: pkg.version });
else output = formatTerminal(allViolations);

if (outPath) {
  writeFileSync(resolve(outPath), output, "utf8");
  if (!isMachine) console.error(`Report written to ${outPath}`);
} else {
  console.log(output);
}

if (strict && allViolations.length > 0) {
  process.exit(1);
}
