# Brand — AlphaCN

_Status: implemented. This replaces the earlier deferred note._

## Concept

A print catalogue of screens. Mat-board paper, printer's-black ink, hairlines as
index rules, white plates holding each specimen, and one ultramarine stamp. The
exhibits inside the plates keep their own soft, light UI; that contrast between
printed frame and lit screen is the point, not an inconsistency.

## Colour

Defined as CSS custom properties at the top of `src/styles.css` and
`nextjs/app/globals.css`.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--paper` | `#f3f4f1` | `#0b0e0d` | Page ground |
| `--sheet` | `#ffffff` | `#141917` | Sheets, dialogs, menus |
| `--ink` | `#111613` | `#eceee8` | Headings and primary text |
| `--graphite` | `#454d48` | `#b8bfba` | Body text |
| `--muted` / `--subtle` | `#5c645f` / `#666e69` | `#9aa29c` / `#8b938d` | Secondary and tertiary text |
| `--rule` / `--rule-soft` / `--rule-strong` | `#d8dcd5` / `#e7eae4` / `#b5bcb4` | `#252b28` / `#1b201e` / `#39413c` | Hairlines and index rules |
| `--accent` | `#2b3ed4` | `#97a1ff` | The one ultramarine stamp |
| `--positive` | `#1d6b46` | `#7ddba6` | Success and live state |
| `--warning` | `#9a6512` | `#e6b45c` | Limits and cautions |
| `--flag` | `#a8331f` | `#f2a294` | Rejections and destructive actions |

`--plate-ink`, `--plate-line`, `--plate-graphite`, and `--plate-accent` keep the
previews' fixed tones: a white plate stays light in both themes, so exhibit colours
must not follow the surrounding theme.

## Typography

| Role | Family | Notes |
| --- | --- | --- |
| Interface | **Archivo** | Variable width and weight (`wdth 62..125`, `wght 400..700`); loaded from Google Fonts |
| Labels and data | **IBM Plex Mono** 400/500 | Uppercase micro-labels, slugs, counts, prices, and file names |

Radii stay small and printed — `2px` to `6px` — and shadows are shallow plates,
not glowing cards.

## Logo and icons

| Asset | Use |
| --- | --- |
| `alphacn-mark.png`, `alphacn-mark-dark.png` | Top-bar mark, light and dark |
| `alphacn-lockup.png`, `alphacn-lockup-inverse.png` | Mark with wordmark, for the catalogue imprint |
| `favicon-32.png`, `icon-192.png` | Browser icons |
| `apple-touch-icon.png` | Home-screen icon |
| `og-image.png` | Social preview card |

The mark is a black plate cut with the a-slash; the wordmark sits beside it in
Archivo. `index.html` and `app/layout.jsx` link the fonts, icons, theme colour
(`#f3f4f1`), and the social preview image.

## Voice

Short, concrete, and measured. Say what a thing does and what it does not do, and
name limits plainly: the catalogue is illustrative, drafts are starters rather than
verified packages, and local settlement moves no funds. No superlatives, no invented
statistics, no engagement numbers as claims.

## Where it lives

- `src/styles.css` and `nextjs/app/globals.css` hold the tokens, type, and plate styles.
- `index.html` and `src/main.jsx`, or `nextjs/app/layout.jsx`, load the fonts and theme.
- `public/` holds the mark, lockup, icon, and preview image files.
