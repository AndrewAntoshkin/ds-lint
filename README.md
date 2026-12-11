# ds-lint

Zero-dependency scanner and deterministic auto-fixer for hardcoded colors, spacing, font sizes, and border radii that should use design tokens.

Built both for **CI PR gates** (SARIF 2.1.0 / Markdown / JSON) and as a **post-edit hook for AI coding agents** (Cursor, Claude Code) so generated UI stays locked to your tokens.

## Features

- **Auto-discovers token files** (`tokens.css`, `src/tokens.css`, `tokens.json` DTCG, `DESIGN.md`) or accepts `--tokens <file>`.
- **Perceptual color matching:** normalizes `#fff` ↔ `#ffffff` / `rgb()` and suggests exact or perceptually nearest color tokens.
- **Deterministic `--fix` & `--dry-run`:** safely replaces exact token matches in-place (opt into nearest suggestions with `--fix-nearest`).
- **CSS, SCSS, JSX/TSX, Vue & Svelte:** catches CSS properties and React camelCase inline styles (`fontSize`, `borderRadius`, `padding`).
- **CI & agent-ready outputs:** `terminal`, `markdown`, `json` (clean stdout for pipes), and **`sarif`** (GitHub Code Scanning inline PR annotations).

## Install & Usage

```bash
npm i -g @andrewaitken/ds-lint
# or
npx @andrewaitken/ds-lint src/ --tokens tokens.css
```

### Auto-fix hardcoded values

```bash
# Preview fixes first
ds-lint src/ --tokens tokens.css --fix --dry-run

# Apply exact token replacements in-place
ds-lint src/ --tokens tokens.css --fix
```

### Use as an AI coding-agent post-edit hook

Run on any single file touched by Cursor or Claude Code and return clean JSON:

```bash
ds-lint src/components/Card.tsx --tokens src/tokens.css --format json --strict
```

### GitHub Actions (SARIF inline PR annotations)

```yaml
- run: npx @andrewaitken/ds-lint src/ --tokens src/tokens.css --format sarif --out ds-lint.sarif --strict
- uses: github/codeql-action/upload-sarif@v3
  if: always()
  with:
    sarif_file: ds-lint.sarif
```

## Suppressing intentional exceptions

Add `/* ds-lint-ignore */` on the same line or the line above.

## License

MIT · Part of the [design-system & AI tooling suite](https://antoshkin.tech/en/projects).
