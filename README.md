# Playground

A small Vue 3 + Vite SPA that hosts stupid-simple tools. Each tool is its own
route under hash routing, and the whole thing ships to GitHub Pages on every
push to `main`.

## Tools

- **`/copilot-json`** — paste the NDJSON stream from
  `copilot -p "..." --output-format json --stream on` and see what the CLI is
  actually doing (assistant message, tool calls, MCP load, final usage).
- _Token cost calculator_ — planned.

Add a new tool by:

1. Drop a view in `src/views/`.
2. Register it in `src/router/index.ts` (both `routes` and the `tools` list
   that powers the home page).

## Develop

```sh
pnpm install
pnpm dev
```

## Build

```sh
pnpm build       # type-check + bundle to dist/
pnpm preview     # serve dist/ locally
```

## Deploy

`.github/workflows/deploy.yml` builds and deploys to GitHub Pages on push to
`main`. The site uses `base: './'` and hash routing, so it works at any GH
Pages subpath without configuration. Enable Pages in repo settings (source:
GitHub Actions) once.
