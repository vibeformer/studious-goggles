# Design: Knock & Know

## Architecture

```
                 content authoring (offline, Kiro)
  Wikipedia ──fetch once──► content/sources/ (pinned oldid text cache)
                                   │
  lesson-writer agent ──► content/lessons/*.json ──► factcheck (hook + CLI)
                                   │
                          content:build ──► public/packs/*.json
                                   │
 ┌─────────────────────────────── static hosting ($0) ────────────────────────────┐
 │ index.html (landing)   pricing.html   app/ (Preact PWA)        sw.js (Workbox) │
 │                                         │  engines (pure TS)     │ precache    │
 │                                         │  src/shared/time.ts    │ showKnock   │
 │                                         ▼  src/engine/*          │             │
 │                                    IndexedDB kk-v1 ◄─────────────┘             │
 └───────────────────────────────────────────┬────────────────────────────────────┘
                                             │ PUT/DELETE subscription, POST knock
                                             ▼
                         Cloudflare Worker (Free) ── D1 subscriptions (Free)
                         cron */15 ── runDue(): ≤20 Web Push sends per run
                                             │
                                             ▼
                              browser push service ──► sw.js push ──► notification
```

## D1. Stack

One root `package.json` (ESM, private, MIT, Node >= 22.12). Runtime: Preact 10, idb 8, Workbox 7, `@block65/webcrypto-web-push` (Worker). Dev: TypeScript ~6.0.3, Vite 8, `@preact/preset-vite`, `vite-plugin-pwa` 2, Vitest 5, jsdom, Testing Library, fake-indexeddb, fast-check 4, ESLint 9 + typescript-eslint + jsx-a11y, zod 4, tsx, d3-geo, topojson-client, world-atlas, Playwright 1.65.1 + axe, Wrangler 4. Worker tests use a `node:sqlite` D1 adapter.

## D2. Layout

See `.kiro/steering/structure.md`. `public/packs/`, `dist/`, `.wrangler/`, `.dev.vars`, `test-results/`, `playwright-report/` are gitignored.

## D3. Scripts

`dev`, `build`, `build:e2e`, `preview`, `typecheck`, `lint`, `test`, `test:props`, `factcheck`, `content:fetch`, `content:build`, `map:build`, `icons:build`, `worker:build`, `worker:dev`, `vapid:generate`, `e2e`, `check`. Each is added by the item that creates its target (see `.kiro/steering/tech.md`).

## D4. Tooling

Four tsconfigs (app, sw, node, worker), each with every option explicit. Flat ESLint config. Vitest in node env. `vite.config.ts` sets `base` from `BASE_PATH`, has three HTML inputs, and a `brandHtml()` plugin that replaces `{{productName}}`-style tokens and, in builds only, injects a strict CSP meta tag (`default-src 'self'`, `connect-src 'self'` plus the push API origin if set, `form-action 'none'`) and `referrer: no-referrer`.

## D5. Content schema

`src/content/schema.ts` (zod 4) defines GameType (`map | timeline | connections | recall`), Interest (6), Citation (`article, oldid, url, quote 20..300`), Claim, TextBlock (`text ≤ 600, claimIds ≥ 1`), Fact (`recall` with 3..5 options and optional `acceptable`; optional `timeline`, `map` with 3..6 candidates, `connection`), Lesson (host patter, 1..4 learn blocks, whyItMatters, useIt ≤ 200, play, 3..8 facts, claims), and Course. The app imports types only.

## D6. Fact-check

Pure `validateCourse(input) → Issue[]` in `src/content/factcheck.ts`, wrapped by an offline CLI. Errors include schema, duplicate ids, game-type mismatch, uncited blocks, unknown claims, missing sources, bad URLs, quote not found in the normalized cached revision, answer not in options, duplicate options, every fact needing an alternate representation, timeline and connections minimums, map features, play coverage and counts, banned words, and IP terms. Optional lesson fields are checked too: `teaser` (the daily knock question; ends with "?", never contains its answer, answered by a fact), `recommend` (a spoiler-free watch/read/see question whose title a cited quote names), and `image` on a learn block (a self-hosted public-domain or CC0 Commons file recorded in `content/sources/commons.json` by `npm run content:image`, with alt text and full credit). Incomplete chapters are a warning and are skipped by the pack builder.

## D7. Engines (pure, property-tested)

- `time.ts`: cached `Intl.DateTimeFormat` parts, civil-day numbers, `localToUtc` (DST gap → first instant after the gap; repeated time → earlier instant), HH:MM parsing, quiet hours (wrap past midnight; start == end means none), and `nextReminderAt` (the reminder, or quiet end, strictly after now: today or tomorrow).
- `streak.ts`: `{count, best, freezes, last}`; `dayGap` is the minimum of the day gaps in the last and current zones; freezes start at 1, cap at 2, +1 every 7 days.
- `srs.ts`: intervals `[1, 3, 7, 14, 30]`; a miss resets to stage 0; `pickReviewType` never repeats the last type; `dueFacts` sorts by due day, interest score, id, capped at 6.
- `session.ts`: interest-ordered chapters, `nextLevel`, `planSession`, `DailyState`, `isGoalMet`.
- `rounds.ts`: seeded builders for recall, timeline, connections, map (viewBox = candidate bbox + 40%), and review rounds; graders return per-fact results.
- `answer.ts`: `normalizeAnswer` (idempotent) and `isAcceptable`.

## D8. Host

`src/host/lines.ts` holds the line bank with per-category minimums (≥ 180 total). `src/host/pick.ts`: `knockTier` (≤1 day1, 2 day2, 3–6 day3, 7–29 day7, ≥30 day30), `pickLine` (seeded, avoids the last 5), `composeKnock` (title "{host} is at your door").

## D9. Guards

`src/content/guard-terms.ts` holds `IP_TERMS` and `TONE_TERMS`. `tests/guards.test.ts` applies IP terms to the pages, `src/**`, `public/**` (not packs), content, README, and CONTENT-LICENSE; tone terms to the pages, brand config, and host lines.

## D10. Storage, app, accessibility

IndexedDB `kk-v1` stores profile, streak, levels, facts, daily, knockLog, meta. Hash routes: `#/`, `#/start`, `#/onboarding`, `#/session`, `#/level/:id`, `#/volume/:chapterId`, `#/settings`, `#/credits`. Level flow Learn → Play → Why it matters → Use it → Done. Bookshelf of gilded volume spines. Keyboard-first games with live regions; the map has roving-focus radios and a list alternative. Dark leather-and-gold tokens, system fonts only, reduced motion.

## D11. Push

`VITE_PUSH_MODE` is `real | mock | off`. `PushApi` has Http, Mock, and Off implementations; any failure falls back to a local SW knock, then an in-app knock. The SW precaches the app, shows knocks from `composeKnock`, and handles `push`, `message`, and `notificationclick`. The Worker (`wrangler.toml`, D1 `subscriptions` table, cron every 15 minutes) exposes `PUT/DELETE /v1/subscriptions/:id`, `POST /v1/subscriptions/:id/knock`, and `GET /v1/health` with exact-origin CORS and strict validation. `runDue` claims at most 5 due rows per run (advancing `next_send_at` in one batch before sending, so a run cut short never resends), then sends them and deletes 404/410 subscriptions in a second batch, which fits the free plans.
