---
inclusion: fileMatch
fileMatchPattern: "content/**"
---

# Every fact is sourced

- Every learn, whyItMatters, and useIt block lists `claimIds`. Every fact lists `claimIds`. Every claim has a `citation`.
- A citation pins one Wikipedia revision: `{article, oldid, url, quote}`. The URL is exactly `https://en.wikipedia.org/w/index.php?title=<Article_With_Underscores, URI-encoded>&oldid=<oldid>`.
- The `quote` (20 to 300 characters) must appear verbatim, after normalization, in the cached revision text `content/sources/enwiki/<oldid>.txt`. Copy it from the cached file; never type it from memory.
- Write lesson text in your own words based on the quoted passages. Do not add facts the quotes do not support. No numbers, dates, or names that are not in a cited quote.
- Fetch sources only with `npm run content:fetch -- "Title" ...`, one batch per chapter, only for titles not already in `content/sources/sources.json`.
- Run `npm run factcheck` after every edit. It is offline and must exit 0. Never weaken a fact-check rule to make content pass.
- Lesson text and cached sources are CC BY-SA 4.0. The app shows per-lesson attribution ("Text adapted from Wikipedia ... (CC BY-SA 4.0)").
- Set `reviewed: false` until a human has read the lesson against its sources.
