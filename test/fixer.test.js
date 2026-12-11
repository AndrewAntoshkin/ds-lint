import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, readFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { scanFile } from "../lib/scanner.js";
import { applyFixes } from "../lib/fixer.js";
import { loadTokens } from "../lib/tokens.js";
import { formatSARIF } from "../lib/reporter.js";

const TMP = join(import.meta.dirname, "__tmp_fixer");

describe("ds-lint v0.2 fixer, perceptual color matching & SARIF", () => {
  before(() => mkdirSync(TMP, { recursive: true }));
  after(() => rmSync(TMP, { recursive: true, force: true }));

  it("matches 3-digit hex and near colors perceptually", () => {
    const tokFile = join(TMP, "tokens.css");
    writeFileSync(tokFile, `:root { --fg: #ffffff; --primary: #3b82f6; --space-4: 16px; }\n`);
    const tokens = loadTokens(tokFile);

    const css = join(TMP, "card.css");
    writeFileSync(css, `.card { color: #fff; background: #3a80f5; padding: 16px; }\n`);
    const v = scanFile(css, tokens);

    const white = v.find(x => x.raw === "#fff");
    assert.equal(white?.suggestion, "var(--fg)");
    assert.equal(white?.matchType, "exact");

    const nearBlue = v.find(x => x.raw === "#3a80f5");
    assert.equal(nearBlue?.suggestion, "var(--primary)");
    assert.equal(nearBlue?.matchType, "nearest");
  });

  it("does not skip hardcoded values on lines that also contain var()", () => {
    const tokens = { colors: new Map([["#ff0000", "var(--danger)"]]), spacing: new Map(), fonts: new Map(), radii: new Map() };
    const f = join(TMP, "mixed.css");
    writeFileSync(f, `.box { color: var(--fg); border: 1px solid #ff0000; }\n`);
    const v = scanFile(f, tokens);
    assert.equal(v.length, 1);
    assert.equal(v[0].raw, "#ff0000");
    assert.equal(v[0].suggestion, "var(--danger)");
  });

  it("fixes exact matches safely and leaves nearest untouched unless requested", () => {
    const tokFile = join(TMP, "t2.css");
    writeFileSync(tokFile, `:root { --primary: #3b82f6; --space-4: 16px; }\n`);
    const tokens = loadTokens(tokFile);

    const f = join(TMP, "fixme.css");
    writeFileSync(f, `.btn { color: #3b82f6; background: #3a80f5; padding: 16px; }\n`);
    const v = scanFile(f, tokens);

    const res = applyFixes(v, { dryRun: false, includeNearest: false });
    assert.equal(res.totalFixed, 2);
    const updated = readFileSync(f, "utf8");
    assert.ok(updated.includes("color: var(--primary);"));
    assert.ok(updated.includes("padding: var(--space-4);"));
    assert.ok(updated.includes("#3a80f5"));
  });

  it("emits valid SARIF 2.1.0 output", () => {
    const f = join(TMP, "sarif.css");
    writeFileSync(f, `.x { color: #ff0000; }\n`);
    const v = scanFile(f, { colors: new Map([["#ff0000", "var(--red)"]]), spacing: new Map(), fonts: new Map(), radii: new Map() });
    const sarif = JSON.parse(formatSARIF(v, { baseDir: TMP }));
    assert.equal(sarif.version, "2.1.0");
    assert.equal(sarif.runs[0].results.length, 1);
    assert.equal(sarif.runs[0].results[0].ruleId, "ds-lint/color");
    assert.equal(sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri, "sarif.css");
  });
});
