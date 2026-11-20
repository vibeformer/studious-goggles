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

## Works, people, and images
- Spoiler-free: never state endings, twists, or the fate of main characters. Describe a plot only up to its premise.
- Living people: cite only their public work and career facts, never their personal life.
- No film stills, posters, clips, lyrics, book covers, or long quotes from the works themselves. Titles are fine.
- Spread rulers and artists across regions and eras. Describe rulers with cited facts only, with no praise or condemnation.
- Optional `teaser` (`question` of at most 120 characters ending in "?", `claimId`): the daily knock asks it, so it must not contain its answer, and a fact must cite the same claim.
- Optional `recommend` (`kind` film | book | poem | play | painting, `title`, `prompt` of at most 160 characters ending in "?", `claimIds`): a spoiler-free question to keep in mind while watching, reading, or looking. A cited quote must name the title.
- Images (optional `image` on a learn block) are public-domain or CC0 paintings, drawings, and prints from Wikimedia Commons only. Add them with `npm run content:image -- "File:<name>"`, which refuses other licenses, self-hosts a resized copy in `public/art/commons/`, and records the metadata in `content/sources/commons.json`. Copy `license` and `commonsUrl` from that record, fill every credit field, and write meaningful alt text. Never photographs of living people.
