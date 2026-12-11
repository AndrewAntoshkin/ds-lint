import { readFileSync } from "node:fs";
import {
  HEX_3, HEX_4, HEX_6, HEX_8, RGB, HSL,
  SPACING_PROPS, FONT_PROPS, RADIUS_PROPS,
  IGNORE_COMMENT, NAMED_COLORS,
} from "./patterns.js";
import { normalizeColor, findNearestColor } from "./tokens.js";

/**
 * Scan a single file and return an array of violations.
 * Each violation: { file, line, col, raw, category, suggestion, matchType }
 */
export function scanFile(filePath, tokens) {
  const content = readFileSync(filePath, "utf8");
  return scanContent(content, filePath, tokens);
}

export function scanContent(content, filePath, tokens) {
  const lines = content.split("\n");
  const violations = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const prevLine = i > 0 ? lines[i - 1] : "";

    if (IGNORE_COMMENT.test(line) || IGNORE_COMMENT.test(prevLine)) continue;
    if (isCommentLine(line)) continue;
    if (isVarDeclaration(line)) continue;

    findColors(line, i + 1, filePath, tokens, violations);
    findSpacing(line, i + 1, filePath, tokens, violations);
    findFonts(line, i + 1, filePath, tokens, violations);
    findRadii(line, i + 1, filePath, tokens, violations);
  }

  return violations;
}

function isCommentLine(line) {
  const t = line.trim();
  return t.startsWith("//") || t.startsWith("/*") || t.startsWith("*") || t.startsWith("<!--");
}

function isInsideUrlFragment(line, index) {
  const before = line.slice(Math.max(0, index - 8), index);
  return /url\(\s*["']?$/i.test(before) || /href\s*=\s*["']$/i.test(before);
}

function isInsideVarFallback(line, index) {
  const before = line.slice(0, index);
  const lastVar = before.lastIndexOf("var(");
  if (lastVar === -1) return false;
  const between = before.slice(lastVar);
  return !between.includes(")");
}

function findColors(line, lineNum, file, tokens, out) {
  const seen = new Set();
  const colorPatterns = [HEX_8, HEX_6, HEX_4, HEX_3, RGB, HSL];
  for (const pat of colorPatterns) {
    pat.lastIndex = 0;
    let m;
    while ((m = pat.exec(line)) !== null) {
      if (seen.has(m.index)) continue;
      if (isInsideUrlFragment(line, m.index) || isInsideVarFallback(line, m.index)) continue;
      seen.add(m.index);
      const raw = m[0];
      const match = matchColor(raw, tokens.colors);
      out.push({
        file,
        line: lineNum,
        col: m.index + 1,
        raw,
        category: "color",
        suggestion: match.token,
        matchType: match.type,
      });
    }
  }

  const words = line.match(/(?:color|background|fill|stroke|border)[\s:]*["']?(\w+)["']?/gi);
  if (words) {
    for (const w of words) {
      const parts = w.replace(/["']/g, "").split(/[\s:]+/);
      const val = parts[parts.length - 1]?.toLowerCase();
      if (val && NAMED_COLORS.has(val)) {
        const idx = line.toLowerCase().lastIndexOf(val);
        if (seen.has(idx) || isInsideVarFallback(line, idx)) continue;
        seen.add(idx);
        const match = matchColor(val, tokens.colors);
        out.push({
          file,
          line: lineNum,
          col: idx + 1,
          raw: val,
          category: "color",
          suggestion: match.token,
          matchType: match.type,
        });
      }
    }
  }
}

function propAliases(props) {
  const all = new Set();
  for (const p of props) {
    all.add(p);
    // Support React camelCase inline styles (e.g. fontSize, borderRadius, paddingTop)
    all.add(p.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase()));
  }
  return [...all];
}

const SPACING_ALL = propAliases(SPACING_PROPS);
const FONT_ALL = propAliases(FONT_PROPS);
const RADIUS_ALL = propAliases(RADIUS_PROPS);

function findNumericProp(line, lineNum, file, props, tokenMap, category, skipZero, out) {
  for (const prop of props) {
    const re = new RegExp(`\\b${prop}\\s*:\\s*["']?(-?\\d+(?:\\.\\d+)?)(px|rem)["']?`, "g");
    let m;
    while ((m = re.exec(line)) !== null) {
      const raw = `${m[1]}${m[2]}`;
      if (skipZero && (raw === "0px" || raw === "0rem")) continue;
      const valIndex = line.indexOf(raw, m.index);
      if (isInsideVarFallback(line, valIndex)) continue;
      const match = matchNumeric(raw.toLowerCase(), tokenMap);
      out.push({
        file,
        line: lineNum,
        col: valIndex + 1,
        raw,
        category,
        suggestion: match.token,
        matchType: match.type,
      });
    }
  }
}

function findSpacing(line, lineNum, file, tokens, out) {
  findNumericProp(line, lineNum, file, SPACING_ALL, tokens.spacing, "spacing", true, out);
}

function findFonts(line, lineNum, file, tokens, out) {
  findNumericProp(line, lineNum, file, FONT_ALL, tokens.fonts, "font", false, out);
}

function findRadii(line, lineNum, file, tokens, out) {
  findNumericProp(line, lineNum, file, RADIUS_ALL, tokens.radii, "radius", true, out);
}

function isVarDeclaration(line) {
  return /^\s*--[\w-]+\s*:/.test(line) || /[:{]\s*--[\w-]+\s*:/.test(line);
}

function matchColor(raw, tokenMap) {
  if (!tokenMap.size) return { token: null, type: null };
  const norm = normalizeColor(raw);
  const exact = tokenMap.get(norm) || tokenMap.get(raw.toLowerCase());
  if (exact) return { token: exact, type: "exact" };
  const nearest = findNearestColor(norm, tokenMap);
  if (nearest) return { token: nearest, type: "nearest" };
  return { token: null, type: null };
}

function matchNumeric(value, tokenMap) {
  if (!tokenMap.size) return { token: null, type: null };
  const exact = tokenMap.get(value);
  if (exact) return { token: exact, type: "exact" };

  const unit = value.endsWith("rem") ? "rem" : "px";
  const numVal = parseFloat(value);
  if (Number.isNaN(numVal)) return { token: null, type: null };

  let closest = null;
  let minDist = Infinity;
  for (const [tv, tn] of tokenMap) {
    if (!tv.endsWith(unit)) continue;
    const tvNum = parseFloat(tv);
    if (Number.isNaN(tvNum)) continue;
    const d = Math.abs(tvNum - numVal);
    if (d < minDist) {
      minDist = d;
      closest = tn;
    }
  }
  if (closest && minDist <= Math.max(2, Math.abs(numVal) * 0.3)) {
    return { token: closest, type: "nearest" };
  }
  return { token: null, type: null };
}
