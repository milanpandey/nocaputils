# Design: nocaputils

The locked system. Every page and studio shares these tokens, surfaces, motion rules, and agentic DOM contracts.

## System
- **Material**: Brutal (brand-kept) — warm paper stock, deep ink borders, zero radius, one acid-yellow fill (`#F2EF13` / `oklch(92% 0.2 107)`).
- **Type**: `Space Grotesk` for display and body. Display headings are uppercase `900`-weight with tight tracking (`-0.04em` to `-0.06em`). Labels, captions, tags, table headers, and navigation links are sentence case, untracked, in body weight `500–700`. Counts, bytes, timestamps, and percentages use `tabular-nums`.
- **Icons**: `lucide-react` 2px stroke SVGs via `ToolIcon`. Never use emoji as UI chrome (emoji stay strictly as content inside `/games/*` and `/personality/*`).

## Tokens
Defined in `src/app/globals.css`:
- Surfaces: `--color-paper`, `--color-paper-2`, `--color-paper-3`, `--bg-panel`
- Ink & rules: `--color-ink`, `--color-muted`, `--color-rule`, `--rule-bar` (3px), `--rule-hair` (1px)
- Brand & focus: `--color-accent` (`oklch(92% 0.2 107)`), `--color-accent-ink`, `--color-focus`
- Category markers (used only as 3px bar/dot markers, never as page backgrounds): `--cat-images`, `--cat-creator`, `--cat-workplace`, `--cat-developer`, `--cat-security`, `--cat-design`, `--cat-games`, `--cat-personality`
- Motion: `--dur-micro` (120ms), `--dur-short` (220ms), `--dur-long` (420ms), `--ease-out`, `--ease-in`, `--ease-in-out`

## Surfaces & Depth
- **Passive surfaces** (`.neo-panel`, `.brutal-index`, badges, pills, chips): crisp border (`--rule-bar` or `--rule-hair`), zero radius, **zero offset shadow**. Depth comes from fill and border.
- **Interactive pressable controls** (`.neo-button`, `.neo-dropzone`): keep `--shadow-press` (`5px 5px 0 0 var(--color-rule)`), collapsing smoothly on `:hover` / `:active`.
- **Index tables** (`.brutal-index`): shared `3px` outer border, `1px` internal row hairlines, hover fills row with `--color-accent` under `--color-accent-ink`.

## Controls & States
Every interactive element defines all applicable states: default, `:hover`, instant `:focus-visible` (`3px solid var(--color-focus)`), `:active`, `:disabled` / `[aria-disabled="true"]`, `[aria-busy="true"]`, `[aria-invalid="true"]`, and selected (`[aria-pressed="true"]` / `[aria-current]`). Never use `transition: all` / `transition-all`.

## Motion Budget
- Max 3 primitives per surface, animating `transform` and `opacity` only.
- Wrap all GSAP animations in `useMotion` / `gsap.matchMedia()` so `prefers-reduced-motion: reduce` collapses motion to instant state changes.
- Static HTML renders complete and visible with JavaScript disabled.
- Never use scroll-jacking, parallax, cursor followers, hover-zooming images, bounce easing on UI state, or decorative infinite loops.

## Agentic DOM & Privacy Contract
- **Zero network processing**: Every tool runs 100% locally in the browser under `COEP: require-corp` with zero CDN dependencies.
- **WebMCP**: Every tool registers structured `useWebMCP` actions (including Base64/text file injection via `createAgentFileLoadTool` for file-based tools).
- **Semantic DOM**: Wrap studios in `<ToolPageShell>` providing `data-tool-id`, `data-tool-state="idle|processing|ready|error"`, `<script id="nocap-tool-spec" type="application/json">`, Schema.org `@graph` JSON-LD, `role="status"` live telemetry, and explicit `<label htmlFor>` / `aria-label` attributes.
