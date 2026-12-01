# Knock & Know

**The encyclopedia that comes to your door.**

Printed encyclopedias used to arrive with a door-to-door salesman. Knock & Know brings both back from the dead: Mortimer Quill, the
late encyclopedia salesman, is a friendly ghost who knocks once a day (a Web Push notification) with a five-minute lesson about how
the world works. Search engines and chatbots wait to be asked; Knock & Know comes to you every day.

Each day is one loop:

1. **Learn**: a short explanation adapted from Wikipedia, cited to a pinned revision.
2. **Play**: one of four keyboard-friendly games: map, timeline, connections, or recall.
3. **Why it matters**: one short, cited paragraph.
4. **Use it**: one sentence you could say in conversation, with a Copy button.
5. **Recall later**: spaced review brings facts back in a different game type.

A streak with freezes rewards showing up. Progress stays on the device. The first course, World Foundations, ships five volumes:
maps, kings and queens, classic films, writers and poets, and painters, plus a "My list" of classics to watch and read.

It costs $0 to run: a static site on GitHub Pages, plus (optionally, for the scheduled daily knock) one Cloudflare Worker
and one D1 database on the free plans. There are no accounts, no
analytics, and no runtime AI.

The names (product, host, course, tagline) live only in `src/config/brand.ts`. HTML pages use `{{productName}}`-style tokens.

## Quick start

Requires Node 22.12 or later (developed on Node 26.5, npm 11).

```sh
npm ci
npx playwright install chromium   # once, for the E2E suite and the icon renderer
npm run dev                       # builds the content packs, then starts Vite on http://localhost:5173
npm run check                     # lint + typecheck + unit/property/worker/guard tests + fact-check + build + worker dry-run build
npm run e2e                       # Playwright on desktop and mobile Chromium (builds with --mode e2e and serves on :4173)
```

The landing page is `/`, the pricing page is `/pricing.html`, and the app is `/app/`. The "Open the app" link goes to
`app/#/start`, which opens the first level directly.

## Architecture

```
                 build time                                        run time (browser)
┌──────────────────────────────────────┐        ┌──────────────────────────────────────────────────────┐
│ content/lessons/*.json  (CC BY-SA)   │        │ index.html, pricing.html   static, no framework JS   │
│ content/sources/enwiki/<oldid>.txt   │        │ app/index.html  Preact PWA                           │
│        │  npm run factcheck          │        │   src/app (router, store) ── src/engine (pure:       │
│        ▼  npm run content:build      │ packs  │   src/ui  (screens, games)    streak, srs, session,  │
│ public/packs/*.json ─────────────────┼───────►│                               rounds, rng)           │
│ src/generated/world-map.json         │        │   src/storage/db.ts ── IndexedDB kk-v1 (all progress)│
│ public/art (original SVG, PD art)    │        │   src/sw.ts service worker: precache, offline,       │
└──────────────────────────────────────┘        │     push listener, local knocks (src/sw-knock.ts)    │
                                                └───────────────┬──────────────────────────▲───────────┘
                                                  PUT/DELETE    │ subscription, schedule   │ Web Push {v:1,kind}
                                                  POST knock    ▼                          │ (encrypted, aes128gcm)
                                                ┌──────────────────────────────────────────┴───────────┐
                                                │ worker/  Cloudflare Worker (Workers Free)            │
                                                │   routes: /v1/subscriptions/:id, /:id/knock, health  │
                                                │   cron */15: claim up to 5 due rows, then send       │
                                                │   D1 Free: one `subscriptions` table                 │
                                                └──────────────────────────────────────────────────────┘
```

- The engines in `src/engine` and the time math in `src/shared/time.ts` are pure: time is passed in, and randomness comes from a
  seeded `mulberry32`. Streaks and reviews use civil-day numbers in the user's time zone, never 24-hour arithmetic.
- The push payload is a constant `{v:1, kind}`. The device composes the message from local progress, so the server never learns
  streaks or lessons.
- Push modes (`VITE_PUSH_MODE`): `real` (the Worker), `mock` (E2E: a fake server record in localStorage, the knock goes through the
  service worker), and `off` (local knocks only). Any knock failure falls back to a local service-worker knock, then an in-app knock.

## Content pipeline

```
npm run content:fetch -- "Title" ...   # cache pinned Wikipedia revisions (network, once per chapter batch)
npm run content:image -- "File:X.jpg"  # self-host a public-domain or CC0 Commons artwork (refuses other licences)
npm run factcheck                      # offline: schema, quotes, citations, IP and tone terms, teasers
npm run content:build                  # validate and write public/packs/ (run by dev and build)
npm run map:build                      # regenerate the world map and content/map-index.json
```

### Adding a lesson

1. Add the level to `content/course.json` (id, order, title, game type, suggested articles).
2. In Kiro, open the **lesson-writer** agent (`.kiro/agents/lesson-writer.md`) and give it the level id, or follow the
   `/lesson-workflow` steering (`.kiro/steering/lesson-workflow.md`) by hand.
3. Fetch only the articles not yet in `content/sources/sources.json`: `npm run content:fetch -- "Article" ...`.
4. Write `content/lessons/<chapter>/<level>.json`. Every learn, whyItMatters, and useIt block and every fact lists `claimIds`;
   every claim cites `{article, oldid, url, quote}` with a quote copied from the cached revision text.
5. Run `npm run factcheck` until it exits 0. The content fact-check hook also runs it on every save.
6. Keep `reviewed: false` until a person has done the review checklist below.

### Fact-check

`src/content/factcheck.ts` is a pure `validateCourse()`; `scripts/content/factcheck.ts` is the CLI. It is fully offline. Errors
include: a schema failure, a citation URL that does not match its article and oldid, a quote that does not appear verbatim (after
normalisation) in `content/sources/enwiki/<oldid>.txt`, an unknown claim id, a fact without a second game representation, a teaser
that gives away its answer, a third-party mark, or a banned tone word. Warnings flag incomplete chapters. The build refuses to
write packs while there are errors.

### Human review checklist (for `reviewed: true`)

- [ ] Each quote supports the claim that cites it, and the lesson text says no more than the quotes do.
- [ ] The wording is neutral: it explains rather than advocates, and contested points are attributed.
- [ ] The facts are current as of the cited revision (check the date of anything that changes, such as populations or records).
- [ ] Quiz distractors are plausible but clearly wrong.
- [ ] The "Use it" sentence is plain, accurate, and something a person could say at dinner.
- [ ] No third-party marks, film stills, posters, covers, lyrics, or spoilers.
- [ ] The tone is kind: no shaming, and the host's jokes are about himself.

## Deploy

Nothing deploys from automation except the GitHub Pages workflow below, which runs when you push to `main`.

### GitHub Pages (the static site)

`.github/workflows/pages.yml` runs `npm ci` and `npm run build` with `BASE_PATH=/<repo>/` on Node 22, then publishes `dist/` with
`actions/deploy-pages`. The build needs no network beyond npm: the content packs are built from the committed lessons and
Wikipedia cache, and the map data and icons are committed. It does not run the tests or Playwright.

1. Push the repository to GitHub.
2. In the repository, Settings, Pages, set **Source** to **GitHub Actions**.
3. Push to `main` (or run the workflow by hand from the Actions tab). The site is at `https://<user>.github.io/<repo>/`, and the
   app at `https://<user>.github.io/<repo>/app/`.

Without the Worker (no `VITE_PUSH_API_URL` and `VITE_VAPID_PUBLIC_KEY` repository variables), the build runs in push mode `off`:

- The scheduled daily knock is not available. Settings shows "Daily knocks are off.", and pressing "Turn on daily knocks" says the
  build has no knock server yet, so knocks come when you press "Hear a knock now".
- "Knock now" and "Hear a knock now" still show a real notification from the service worker once notifications are allowed (or an
  in-app knock if they are not).

Limits of GitHub Pages:

- It cannot set HTTP headers, so `public/_headers` is ignored there. The Content Security Policy comes only from the meta tag the
  build injects, and `frame-ancestors` (clickjacking protection) cannot be set in a meta tag, so it is not enforced.
- GitHub Pages is not meant for a paid SaaS. A paid launch should move the site to another static host, for example Cloudflare
  Pages (`npx wrangler pages deploy dist --project-name <name>`, built without `BASE_PATH`), where `_headers` applies.

### Optional: the push Worker for the scheduled daily knock

These steps are for the owner of a Cloudflare account (Workers Free and D1 Free).

1. `npx wrangler login`
2. `npx wrangler d1 create knock-and-know`, then paste the database id into `worker/wrangler.toml` in place of
   `REPLACE_WITH_YOUR_D1_DATABASE_ID`.
3. `npx wrangler d1 migrations apply knock-and-know --remote --config worker/wrangler.toml`
4. `npm run vapid:generate` prints a key pair to the terminal (it never writes a file). Put the public key in `worker/wrangler.toml`
   `[vars] VAPID_PUBLIC_KEY`, then run `npx wrangler secret put VAPID_PRIVATE_KEY --config worker/wrangler.toml` and paste the
   private key. Never commit the private key.
5. In `worker/wrangler.toml` `[vars]`, set `VAPID_SUBJECT` to your site's https URL (for example `https://<user>.github.io/<repo>/`)
   and add the site origin to `ALLOWED_ORIGINS` (exact, comma separated, no path and no trailing slash, for example
   `https://<user>.github.io`).
6. `npx wrangler deploy --config worker/wrangler.toml`. It prints `https://knock-and-know-push.<subdomain>.workers.dev`.
7. In the GitHub repository, Settings, Secrets and variables, Actions, **Variables**, add `VITE_PUSH_API_URL` (the Worker URL) and
   `VITE_VAPID_PUBLIC_KEY` (the public key). Both are public values. Re-run the Pages workflow. The build switches to push mode
   `real` and adds the Worker origin to the CSP `connect-src`.

To build by hand instead: `BASE_PATH=/<repo>/ VITE_PUSH_API_URL=<worker url> VITE_VAPID_PUBLIC_KEY=<public key> npm run build`.

**Local Worker:** `npx wrangler d1 migrations apply knock-and-know --local --config worker/wrangler.toml`, put
`VAPID_PRIVATE_KEY` (and `PUSH_MODE=mock` to log pushes instead of sending them) in the gitignored `worker/.dev.vars`, then
`npm run worker:dev`.

### iPhone and iPad notes

Web Push on iOS and iPadOS needs version 16.4 or later and the app added to the Home Screen (Share, then Add to Home Screen). The
app detects Safari outside the Home Screen and shows that guidance instead of asking for permission. Everything else, including
"Hear a knock now" as an in-app knock, works without notifications.

## Privacy model

- No accounts, email, analytics, ads, CDNs, web fonts, or third-party scripts. A strict CSP meta tag is injected at build time.
- On the device (IndexedDB `kk-v1`): profile (interests, reminder time, quiet hours, voice, reduced motion, time zone, whether
  knocks are on, the anonymous id), streak, completed levels, review state for each fact, today's plan, the knock log, the last
  activity time, and My list.
- On the server, only when daily knocks are on (D1 table `subscriptions`): `id` (a random UUID), `endpoint`, `p256dh`, `auth`,
  `reminder_time`, `time_zone`, `quiet_start`, `quiet_end`, and the derived `next_send_at` and `last_knock_at`. No progress,
  streak, lesson, IP address, or user agent is stored.
- The push payload is `{v:1, kind:"daily"|"knock"}`, encrypted end to end by the Web Push standard.
- Settings, "Delete my data": deletes the server row (`DELETE /v1/subscriptions/:id`), unsubscribes from push, deletes the
  IndexedDB database, and clears `kk-*` localStorage keys. If the server cannot be reached, it offers "Delete on this device anyway".

## Costs: $0

Limits checked on 2026-12-02 against the cited pages.

| Service | Free limit | What happens when exceeded | Our budget |
| --- | --- | --- | --- |
| GitHub Pages (static hosting, used for the hackathon) | 1 GB site, soft 100 GB/month bandwidth, soft 10 builds/hour ([GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)) | GitHub may stop serving the site or ask you to reduce usage. GitHub Pages is not meant for commercial SaaS, so a paid launch should move to Cloudflare Pages. | The site is about 1.6 MB; one build per push to `main`. |
| GitHub Actions (the Pages build) | Free for standard GitHub-hosted runners in public repositories ([Actions billing](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions)) | Not applicable for a public repository. | One short build per push. |
| Cloudflare Pages (static hosting for a paid launch) | 500 builds/month, 1 build at a time, 20,000 files, 25 MiB per file ([Pages limits](https://developers.cloudflare.com/pages/platform/limits/)). We use no Pages Functions, so no requests count against Workers. | Builds over the monthly quota are refused until the next month; the deployed site keeps serving. | About 30 files and 1.6 MB in total, none over 1 MiB; a few builds a day at most. |
| Cloudflare Workers Free | 100,000 requests/day, 10 ms CPU per invocation, 50 subrequests per invocation ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/)) | Over the daily requests: error 1027 (or the Worker is bypassed) until midnight UTC. Over CPU: that invocation is stopped. | 96 cron runs/day plus API calls (a subscription update and an occasional "Knock now" per user). Each run sends at most `CRON_BATCH_SIZE` = 5 pushes, about 1 ms CPU each measured locally, so about 5 ms; 5 push fetches plus 3 D1 queries is far under 50 subrequests. |
| Cron Triggers | 5 per account on the free plan; a cron invocation may run for 15 minutes of wall time ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/)) | A sixth trigger cannot be added. | 1 trigger, every 15 minutes. |
| Cloudflare D1 Free | 5 million rows read/day, 100,000 rows written/day, 5 GB storage, 500 MB per database, 10 databases, 50 queries per invocation (a `batch()` counts as one) ([D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)) | Queries return errors until the daily reset at 00:00 UTC; at the storage limit, new writes fail. | Per daily knock: about 1 row read and 2 rows written (the row and its `next_send_at` index). Rows are about 500 bytes, so 500 MB holds about a million subscriptions. |
| Browser push services (FCM, Mozilla, Apple, Windows) | No charge to the sender. | Not applicable; a 404 or 410 response deletes the subscription. | At most one daily push per user, plus "Knock now" (limited to one a minute). |

**Push capacity.** The cron runs 96 times a day and claims at most 5 due rows per run, so it delivers about 480 daily knocks a day.
Above that, knocks arrive later than the chosen time rather than being lost. Each run first moves every claimed row's
`next_send_at` to the next reminder in one D1 batch, then sends; a run cut short by the CPU limit therefore never sends a knock
twice (it may skip one). Subscriptions that the push service reports gone (404 or 410) are deleted in a second batch. To grow, check
the CPU time per cron run in the Cloudflare dashboard first, then raise `CRON_BATCH_SIZE` in `worker/wrangler.toml` (the Worker
caps it at 45) or run the cron more often.

## Licences

- Code and original art: MIT (`LICENSE`).
- Lesson text and the cached Wikipedia revisions: CC BY-SA 4.0, attributed per lesson with links to the exact revisions.
- Paintings and prints: public domain, from Wikimedia Commons, credited in each lesson and on the Credits screen.
- Map: Natural Earth (public domain) via world-atlas (ISC).

Details and the full source list are in `CONTENT-LICENSE.md`.

**Trademark note.** "Knock & Know", "Mortimer Quill", and "World Foundations" are working names. Before a public launch, run a
trademark search (for example the USPTO, EUIPO, and UK IPO databases) in the education and software classes, and rename in
`src/config/brand.ts` if needed.

## Accessibility

The target is WCAG 2.2 AA.

- Every game is playable with the keyboard alone and has a Check button and a polite live region for the result. The map is an SVG
  radio group with arrow-key roving focus and a "Use a list instead" alternative; the timeline uses Move up and Move down buttons;
  connections use toggle buttons and group buttons, each with a Remove button.
- Focus moves to each step's heading. Right and wrong are shown with text and symbols, never colour alone.
- Colour pairs meet 4.5:1, focus rings are 3 px gold, and touch targets are at least 44 by 44 px.
- `prefers-reduced-motion` and the in-app reduced-motion setting turn off animation. The host can speak his lines
  (`speechSynthesis`) when voice is on.
- The E2E suite runs axe (wcag2a, wcag2aa, wcag21a, wcag21aa) on the landing page, pricing, every onboarding step, home, every game
  type (and the map's list mode), Why it matters, Use it, Done, settings, and credits, and expects zero violations.

## How we used Kiro

- **Specs.** `.kiro/specs/knock-and-know/` holds the requirements (EARS-style acceptance criteria for the host, the daily loop,
  games, review, streaks, push, pricing, and the landing page), the design (stack, schema, fact-check rules, engines, push), and the
  task list that each feature ticked off.
- **Steering.** `.kiro/steering/` keeps the rules in front of every session: the product and tone, the host's voice, neutral
  language, sourced facts, no third-party IP, accessibility, privacy for push, the tech stack, the repository structure, and the
  `/lesson-workflow`.
- **Hooks.** `.kiro/hooks/content-factcheck.json` runs `npm run factcheck` whenever a lesson, source, or the course file is saved or
  created. `.kiro/hooks/engine-property-tests.json` runs the fast-check suites whenever an engine, the time math, or the Worker's
  schedule or cron code changes.
- **Custom agent.** `.kiro/agents/lesson-writer.md` writes lessons from pinned revisions with a narrow tool set, and loops on the
  fact-check until it is clean.
- **Property tests.** fast-check suites (`*.prop.test.ts`, run with `npm run test:props`) cover the civil-day time math (time
  zones, DST), the streak and its freezes, spaced repetition (a review always uses a new game type), round building and grading,
  the fact-check's text normalisation, and the Worker's reminder and quiet-hours schedule.

## Verified vs not verified

Verified in this repository:

- `npm run check`: lint, four TypeScript projects, the unit, DOM, property, Worker, and guard tests, the offline fact-check, the
  static build, and the Worker dry-run bundle.
- `npm run e2e` on desktop and mobile (Pixel 7) Chromium: onboarding and a level of every game type, the map by keyboard, a
  review on the next civil day in a different game type with the streak reaching 2, "Knock now" producing a real service-worker
  notification (mock push mode), My list across a reload, offline play after the first load, the landing-to-first-level path, the
  pricing page, and axe with zero violations.
- The Worker's routes, validation, CORS, rate limit, cron claiming and batching, 404/410 cleanup, and Web Push request headers, in
  Node against a `node:sqlite` D1 adapter.

Not verified:

- Real push delivery on an iPhone or Android phone, and through each browser's push service.
- A real Cloudflare deploy, the remote D1 migration, and CORS against the deployed origin.
- Production CPU time per cron run (measured locally at about 1 ms per push in Node, not in the Workers runtime).
- Manual screen reader passes with VoiceOver and TalkBack.
