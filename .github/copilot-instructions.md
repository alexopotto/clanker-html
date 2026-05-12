# Copilot Instructions

## Commands

```sh
pnpm dev          # dev server
pnpm build        # type-check + vite build (parallel via npm-run-all2)
pnpm type-check   # vue-tsc --build only
pnpm lint         # oxlint --fix, then eslint --fix (sequential)
pnpm format       # oxfmt src/
pnpm preview      # serve dist/ locally
```

No test suite exists in this project.

## Architecture

Vue 3 + Vite + TypeScript SPA deployed to GitHub Pages via `.github/workflows/deploy.yml` on every push to `main`. Uses `base: './'` and hash routing (`createWebHashHistory`) so the build works at any GitHub Pages subpath without config.

**Source layout:**
- `src/lib/` — framework-free pure logic: Zod schemas (`copilotSchemas.ts`), parsing/aggregation helpers (`copilotEvents.ts`), sample data (`sampleStream.ts`)
- `src/components/` — reusable Vue components (currently `EventCard.vue`)
- `src/views/` — page-level route components
- `src/router/index.ts` — route definitions **and** the `tools` array that powers the home page
- `src/styles/global.css` — global CSS variables and base styles (dark-only)

**Adding a new tool:**
1. Create a view in `src/views/`
2. Register it in `src/router/index.ts` in **both** the `routes` array and the exported `tools` array

## Key Conventions

**Zod schemas** (`src/lib/copilotSchemas.ts`): Every event-specific `data` object uses `.loose()` so new fields from CLI updates don't break parsing. `CopilotEvent` is a discriminated union on the `type` field. Event types use dot-namespaced strings (`session.*`, `user.*`, `assistant.*`, `tool.*`, `result`).

**`summarize()` exhaustiveness**: The switch in `copilotEvents.ts` uses a `never` check on the default branch. When adding a new event type to the Zod union, you must also add a case to `summarize()` or TypeScript will error.

**`@` alias** resolves to `src/` — use it for all cross-directory imports.

**CSS theming**: All colors are CSS custom properties defined in `src/styles/global.css` (`--bg`, `--text`, `--accent`, `--green`, `--orange`, `--purple`, `--blue`, `--gray`, `--red`, etc.). Dark-only — no light mode.

**`EventCard` categories**: The component sets `data-cat` to one of `session | user | assistant | tool | result | other` and uses that attribute for border/dot colors. New event categories need corresponding CSS rules in `EventCard.vue`.

**Package manager**: always use `pnpm`.
