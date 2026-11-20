---
inclusion: always
---

# Tech stack and commands

## Stack (pinned; do not upgrade majors)

- Node >= 22.12 (developed on 26.5), npm 11, ESM (`"type": "module"`), one root `package.json`, no workspaces.
- **TypeScript ~6.0.3** (not 7: typescript-eslint 8.73 needs `<6.1.0`). Every tsconfig sets every option explicitly, including `types`, because TS 6 changed defaults.
- **Preact ^10.29.8** (not 11) with `@preact/preset-vite`; **Vite ^8.3.8** multi-page (`index.html`, `pricing.html`, `app/index.html`).
- `vite-plugin-pwa` 2 with `injectManifest` (compiles `src/sw.ts`), Workbox 7, `idb` 8 for IndexedDB.
- **Vitest 5** (node env; DOM tests use `// @vitest-environment jsdom` + `import 'fake-indexeddb/auto'`), `@testing-library/preact`, **fast-check 4** property tests named `*.prop.test.ts`.
- **ESLint ^9.39.5** flat config (not 10: `eslint-plugin-jsx-a11y` 6.10 lacks ESLint 10 support) + typescript-eslint + jsx-a11y on `src/ui/**/*.tsx`.
- zod 4 for content schemas (scripts only; the app uses `import type`). tsx runs scripts.
- Playwright 1.65.1 with `channel: 'chromium'` + `@axe-core/playwright` for E2E.
- Cloudflare Worker (Wrangler 4, D1, Cron Trigger) with `@block65/webcrypto-web-push`. Worker tests run in plain Node against a `node:sqlite` D1 adapter, not `@cloudflare/vitest-pool-workers`.

## TypeScript projects

| Config | Covers | Lib / types |
|---|---|---|
| `tsconfig.app.json` | `src/**` except `src/sw.ts` and tests | DOM, `vite/client`, `vite-plugin-pwa/client` |
| `tsconfig.sw.json` | `src/sw.ts` | WebWorker, `vite/client` |
| `tsconfig.node.json` | scripts, tests, e2e, worker tests, `src/**/*.test.*`, `*.config.ts` | DOM + `node` |
| `worker/tsconfig.json` | `worker/src/**`, `src/shared/**` | ES2023, `@cloudflare/workers-types` |

Only `worker/src/index.ts` may use Cloudflare-specific types.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server (`npm run content:build && vite` from FEAT-002) |
| `npm run build` | Static bundle in `dist/` (`npm run content:build && vite build` from FEAT-002) |
| `npm run build:e2e` | Build with `--mode e2e` (mock push) (added in FEAT-002) |
| `npm run preview` | Serve `dist/` on :4173 |
| `npm run typecheck` | `tsc` over all four projects |
| `npm run lint` | `eslint .` |
| `npm test` | `vitest run` (all unit, DOM, property, worker, guard tests) |
| `npm run test:props` | Only the fast-check suites (`*.prop.test.ts`) |
| `npm run factcheck` | Offline quote fact-check of all lessons (added in FEAT-002) |
| `npm run content:fetch -- "Title" ...` | Fetch and cache pinned Wikipedia revisions (added in FEAT-002) |
| `npm run content:build` | Validate content and write `public/packs/` (added in FEAT-002) |
| `npm run content:image -- "File:Name.jpg"` | Self-host a public-domain/CC0 Commons artwork in `public/art/commons/` and record it in `content/sources/commons.json` (added in FEAT-002) |
| `npm run map:build` | Generate `src/generated/world-map.json` + `content/map-index.json` (added in FEAT-002) |
| `npm run icons:build` | Render `public/icons/*.png` from `public/art/host.svg` (added in FEAT-003) |
| `npm run worker:build` | `wrangler deploy --dry-run --outdir worker/dist` (no login needed) (added in FEAT-005) |
| `npm run worker:dev` | Local Worker with `wrangler dev` (added in FEAT-005) |
| `npm run vapid:generate` | Print a new VAPID key pair; never written to disk (added in FEAT-005) |
| `npm run e2e` | Playwright, desktop + mobile projects (added in FEAT-006) |
| `npm run check` | lint + typecheck + test + factcheck + build + worker:build (added in FEAT-005) |

## Rules

- Engines (`src/engine`, `src/shared`) are pure: no `Date.now()`, no `Math.random()`. Time is passed in; randomness comes from the seeded `mulberry32` in `src/engine/rng.ts`.
- Use civil-day numbers (`civilDayNumber`) for streaks and reviews, never 24-hour arithmetic.
- No CDNs, web fonts, analytics, or third-party runtime scripts. The build injects a strict CSP meta tag; keep HTML free of inline scripts and `style=""` attributes.
- Never run `wrangler login` or deploy from automation; the user deploys.
