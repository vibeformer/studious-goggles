---
inclusion: always
---

# Repository structure

```
index.html  pricing.html  app/index.html          # Vite multi-page inputs (landing, pricing, PWA)
src/config/brand.ts  src/config/runtime.ts        # single brand source; push mode from env
src/shared/time.ts                                # pure tz/day math shared by app, SW, and Worker
src/engine/{rng,streak,srs,session,rounds,answer}.ts   # pure, property-tested engines
src/host/{lines,pick}.ts                          # host line bank + deterministic selection
src/content/{schema,normalize,factcheck,loader,guard-terms}.ts
src/storage/db.ts  src/lib/clock.ts  src/push/{api,client}.ts
src/sw.ts                                         # service worker (injectManifest)
src/app/{main.tsx,App.tsx,router.ts,store.tsx}
src/ui/{screens,games,host,components}/*.tsx  src/styles/{tokens,app,landing}.css
src/generated/world-map.json                      # committed output of map:build
content/course.json  content/map-index.json  content/lessons/<chapter>/<level>.json
content/sources/sources.json  content/sources/enwiki/<oldid>.txt   # committed Wikipedia cache
scripts/                                          # map, icons, content fetch/factcheck/packs (tsx)
public/                                           # icons, art, _headers (public/packs/ is generated)
worker/                                           # Cloudflare Worker: wrangler.toml, migrations, src, test
e2e/                                              # Playwright specs
tests/guards.test.ts                              # IP + tone guard
.kiro/                                            # specs, steering, hooks, agents (committed)
```

## Conventions

- Tests sit next to their module (`foo.ts` + `foo.test.ts`; property tests `foo.prop.test.ts`). Cross-cutting tests go in `tests/`.
- Shared code for the app, the SW, and the Worker goes in `src/shared` or `src/engine` and must not touch the DOM, IndexedDB, or the clock.
- Generated and not committed: `public/packs/`, `dist/`, `worker/dist/`, `.wrangler/`, `test-results/`, `playwright-report/`.
- Committed generated files: `src/generated/world-map.json`, `content/map-index.json`, `public/icons/*.png`, and the `content/sources/` cache.
- Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`). Stage files by name.
