import { readFileSync, existsSync, statSync } from "node:fs";
import { resolve, extname, dirname, join } from "node:path";

const AUTO_TOKEN_FILES = [
  "tokens.css",
  "src/tokens.css",
  "styles/tokens.css",
  "design-tokens.css",
  "tokens.json",
  "design-tokens.json",
  "DESIGN.md",
];

/**
 * Load token definitions from various sources.
 * Returns { colors: Map<value, name>, spacing: Map<value, name>, fonts: Map<value, name>, radii: Map<value, name>, source }
 */
export function loadTokens(source) {
  if (!source) return defaultTokens();
  const p = resolve(source);
  if (!existsSync(p)) {
    console.error(`Token source not found: ${p}`);
    return defaultTokens();
  }
  const ext = extname(p).toLowerCase();
  const raw = readFileSync(p, "utf8");

  let parsed;
  if (ext === ".css") parsed = parseCSS(raw);
  else if (ext === ".json") parsed = parseJSON(raw);
  else if (ext === ".md") parsed = parseMD(raw);
  else {
    console.error(`Unsupported token format: ${ext} (use .css, .json, or .md)`);
    return defaultTokens();
  }
  parsed.source = p;
  return parsed;
}

/**
 * Auto-discover a token file starting from a target file or directory.
 */
export function discoverTokens(targetPath) {
  const base = existsSync(targetPath) && statSync(targetPath).isDirectory()
    ? targetPath
    : dirname(targetPath);
  for (const rel of AUTO_TOKEN_FILES) {
    const cand = join(base, rel);
    if (existsSync(cand)) return loadTokens(cand);
  }
  return defaultTokens();
}

export function defaultTokens() {
  return { colors: new Map(), spacing: new Map(), fonts: new Map(), radii: new Map(), source: null };
}

function normalize(v) {
  return v.trim().toLowerCase();
}

export function normalizeColor(raw) {
  const s = normalize(raw);
  if (/^#[0-9a-f]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  }
  const rgb = s.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/);
  if (rgb) {
    const hex = [rgb[1], rgb[2], rgb[3]]
      .map(n => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0"))
      .join("");
    return `#${hex}`;
  }
  return s;
}

function hexToRgb(hex) {
  const m = hex.match(/^#([0-9a-f]{6})$/);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function findNearestColor(normColor, colorMap, maxDistance = 28) {
  const rgb = hexToRgb(normColor);
  if (!rgb) return null;
  let best = null;
  let bestDist = Infinity;
  for (const [tv, tn] of colorMap) {
    const tRgb = hexToRgb(normalizeColor(tv));
    if (!tRgb) continue;
    // Weighted perceptual RGB distance (redmean approximation)
    const rMean = (rgb[0] + tRgb[0]) / 2;
    const dr = rgb[0] - tRgb[0];
    const dg = rgb[1] - tRgb[1];
    const db = rgb[2] - tRgb[2];
    const dist = Math.sqrt(
      (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
    );
    if (dist < bestDist) {
      bestDist = dist;
      best = tn;
    }
  }
  return bestDist <= maxDistance ? best : null;
}

function parseCSS(raw) {
  const tokens = defaultTokens();
  const varRegex = /--([\w-]+)\s*:\s*([^;}\n]+)/g;
  let m;
  while ((m = varRegex.exec(raw)) !== null) {
    const name = `var(--${m[1]})`;
    const val = normalize(m[2]);
    categorize(tokens, name, val);
  }
  return tokens;
}

function parseJSON(raw) {
  const tokens = defaultTokens();
  try {
    const obj = JSON.parse(raw);
    walkJSON(tokens, obj, []);
  } catch { /* ignore parse errors */ }
  return tokens;
}

function walkJSON(tokens, obj, path) {
  if (obj && typeof obj === "object" && "$value" in obj) {
    const name = path.join(".");
    categorize(tokens, name, normalize(String(obj.$value)));
    return;
  }
  if (obj && typeof obj === "object" && "value" in obj && typeof obj.value === "string") {
    const name = path.join(".");
    categorize(tokens, name, normalize(String(obj.value)));
    return;
  }
  if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      walkJSON(tokens, v, [...path, k]);
    }
  }
}

function parseMD(raw) {
  const tokens = defaultTokens();
  const lines = raw.split("\n");
  for (const line of lines) {
    const cells = line.split("|").map(c => c.trim().replace(/^`|`$/g, "")).filter(Boolean);
    if (cells.length >= 2) {
      const name = cells[0].startsWith("--") ? `var(${cells[0]})` : cells[0];
      for (let i = 1; i < cells.length; i++) {
        const val = normalize(cells[i]);
        if (val.startsWith("#") || val.match(/^\d+(\.\d+)?(px|rem)$/)) {
          categorize(tokens, name, val);
        }
      }
    }
  }
  return tokens;
}

function categorize(tokens, name, val) {
  if (val.startsWith("#") || val.startsWith("rgb") || val.startsWith("hsl")) {
    const norm = normalizeColor(val);
    tokens.colors.set(norm, name);
    if (norm !== val) tokens.colors.set(val, name);
  } else if (val.match(/^\d+(\.\d+)?px$/) || val.match(/^\d+(\.\d+)?rem$/)) {
    const nameLower = name.toLowerCase();
    if (nameLower.includes("radius") || nameLower.includes("round") || nameLower.includes("corner")) {
      tokens.radii.set(val, name);
    } else if (nameLower.includes("font") || nameLower.includes("text") || nameLower.includes("size")) {
      tokens.fonts.set(val, name);
    } else {
      tokens.spacing.set(val, name);
    }
  }
}
