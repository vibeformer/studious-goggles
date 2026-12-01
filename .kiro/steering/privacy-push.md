---
inclusion: fileMatch
fileMatchPattern: ["worker/**", "src/push/**", "src/sw.ts", "src/storage/**"]
---

# Privacy and push

- Progress (profile, streak, levels, facts, daily state, knock log) stays on the device in IndexedDB `kk-v1`. It is never uploaded.
- The Worker stores only: the anonymous id (random UUID v4), the push endpoint and keys, the reminder time, the time zone, quiet hours, and the derived `next_send_at` and `last_knock_at`. Nothing else: no names, emails, IPs, user agents, or progress.
- No analytics, telemetry, or logging of personal data. Worker logs must not include endpoints or keys.
- "Delete my data" removes the server record (`DELETE /v1/subscriptions/:id`), unsubscribes, deletes the IndexedDB database, and clears `kk-*` localStorage keys.
- The VAPID private key is only ever a Worker secret (`wrangler secret put VAPID_PRIVATE_KEY`) or the gitignored `worker/.dev.vars`. Never commit it, print it in logs, or write it to a file from scripts.
- CORS allows only the exact origins in `ALLOWED_ORIGINS`. Validate every request body at the boundary (UUID v4 id, https push-service endpoint, key lengths, HH:MM on the quarter hour, valid IANA zone, body <= 4 KB).
- Stay inside the free plans: cron every 15 minutes, at most 5 pushes per run (`CRON_BATCH_SIZE`). Claim first: advance `next_send_at` in one `db.batch()` before sending, so a run cut short never resends; delete 404/410 rows in a second batch.
- A failed push must never break the app: fall back to a local service-worker knock, then to an in-app knock.
- Ask for notification permission only on a user gesture. On iOS outside an installed Home Screen app, show the Add to Home Screen guidance instead of prompting.
