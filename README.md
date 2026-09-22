# ds-lint

Scan your codebase for hardcoded colors, spacing, font sizes, and border-radius values that should use design tokens.

A design system leaks when a component next to the tokens still writes a raw color or spacing value. ds-lint finds those values and, when a token file is nearby, suggests the system name.

## Install

```bash
npm i -g ds-lint
# or run directly
npx ds-lint src/
```

## Usage

```bash
# Scan a directory
ds-lint src/

# Scan with token definitions (suggests replacements)
ds-lint src/ --tokens tokens.css

# Output as markdown
ds-lint src/ --format markdown --out report.md

# Fail in CI if violations found
ds-lint src/ --tokens tokens.css --strict
```

## What it detects

| Category | Patterns |
|----------|----------|
| **Colors** | `#hex`, `rgb()`, `rgba()`, `hsl()`, `hsla()`, named CSS colors |
| **Spacing** | `padding`, `margin`, `gap`, `top/right/bottom/left`, `width/height` in `px`/`rem` |
| **Font sizes** | `font-size`, `line-height`, `letter-spacing` in `px`/`rem` |
| **Radius** | `border-radius` in `px`/`rem` |

## Token sources

Provide a token file with `--tokens` to get replacement suggestions:

- **CSS** — reads `--custom-property` declarations
- **JSON** — reads `{ "$value": "..." }` or `{ "value": "..." }` format (DTCG compatible)
- **Markdown** — reads tables from `figma-to-design-md` output

## Inline ignore

```css
/* ds-lint-ignore */
.special { color: #ff0000; }
```

## Output formats

- `terminal` (default) — colored terminal output
- `markdown` — table format for PRs and docs
- `json` — machine-readable for CI pipelines

## Pipeline

ds-lint is the check that blocks raw values in code:

```
figma-to-design-md extracts the spec
ds-context packs it for the model
ui-repair patches design-system violations
ds-eval scores whether the agent followed the system
prompt-regress diffs two prompt versions

ds-lint blocks raw values  ← you are here
ds-coverage measures adoption
ds-health checks the live page
```

## License

MIT
