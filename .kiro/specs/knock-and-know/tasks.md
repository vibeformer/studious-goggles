# Tasks: Knock & Know

Each FEAT ticks its own tasks when they are done and verified.

## FEAT-001 Foundation (tooling, Kiro steering and specs, engines)

- [x] 1. Scaffold the project and tooling (package.json, tsconfigs, ESLint, Vitest, Vite with brandHtml + CSP, placeholder pages, brand and runtime config, LICENSE, .gitignore).
- [x] 2. Write the Kiro steering files and this spec (requirements, design, tasks).
- [x] 3. Implement `src/shared/time.ts` with example and property tests.
- [x] 4. Implement `src/engine/streak.ts` with property tests.
- [x] 5. Create `src/content/schema.ts`; implement `src/engine/srs.ts` and `src/engine/session.ts` with tests.
- [x] 6. Implement `src/engine/rng.ts`, `rounds.ts`, and `answer.ts` with quiz-generation property tests.
- [x] 7. Write the host line bank and picker, and the IP/tone guard test.
- [x] 8. Add the property-test hook and commit.

## FEAT-002 Content engine + Chapter 1

- [x] 9. Generate the map data (`npm run map:build`).
- [x] 10. Build the Wikipedia fetcher with an offline cache (plus `npm run content:image` for public-domain Commons artworks).
- [x] 11. Implement the fact-check (normalize, validateCourse, CLI), including teaser, recommend, and image checks.
- [x] 12. Build the content packs.
- [x] 13. Write `content/course.json`, the lesson-workflow steering, the lesson-writer agent, and the fact-check hook.
- [x] 14. Author chapter 1 (maps-01..05).

## FEAT-003 PWA app

- [x] 15. Build storage and the app store.
- [x] 16. Build the app shell, styles, host, and router.
- [x] 17. Build the four games with DOM tests.
- [x] 18. Build the screens (home bookshelf, volume, level, session, credits).
- [x] 19. Build onboarding, settings, and the local/mock knock.
- [x] 20. Finish the PWA (service worker, manifest, icons, offline).

## FEAT-004 Content chapters 2–5 (+6 stretch)

- [x] 21. Author chapter `rulers`.
- [x] 22. Author chapter `films`.
- [x] 23. Author chapter `writers`.
- [x] 24. Author chapter `painters`; stretch: author `internet` (skipped: left `stretch: true` and unshipped).

## FEAT-005 Daily knock via Web Push

- [ ] 25. Build the Worker.
- [ ] 26. Write the Worker tests.
- [ ] 27. Build the client real-push path.

## FEAT-006 Pricing, landing, E2E, docs

- [ ] 28. Build `pricing.html`.
- [ ] 29. Build `index.html` as the landing page.
- [ ] 30. Build the Playwright E2E suite.
- [ ] 31. Write the documentation and do the final checks.
