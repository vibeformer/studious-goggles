---
inclusion: manual
---

# Lesson workflow (/lesson-workflow)

Write one lesson file per level in `content/lessons/<chapterId>/<levelId>.json`, shaped by `src/content/schema.ts`. Every step is offline except step 2.

1. **Pick a level** from `content/course.json`. Note its `gameType` and `suggestedArticles`. The `play.type` must equal the `gameType`.
2. **Fetch the sources once per chapter.** Run `npm run content:fetch -- "Article A" "Article B" ...` with every suggested article of the chapter you have not fetched yet, in one call. The script resolves redirects, pins the current revision in `content/sources/sources.json`, and writes `content/sources/enwiki/<oldid>.txt`. Titles that are already pinned are skipped.
3. **Find supporting sentences with grep**, for example `grep -n "largest" content/sources/enwiki/<oldid>.txt`. Do not read whole articles.
4. **Copy quotes verbatim** (20 to 300 characters) from the cached text. Never type a quote from memory.
5. **Write the lesson in this order:**
   - `claims`: one claim per quote, with `citation {article, oldid, url, quote}`. The `article` is the pinned title in `sources.json`; the `url` is `https://en.wikipedia.org/w/index.php?title=<Title_with_underscores, URI-encoded>&oldid=<oldid>`.
   - `learn` (1 to 4 blocks), `whyItMatters`, and `useIt` (one sentence, at most 200 characters), each citing `claimIds`. Use your own plain words, and no number, date, or name that a cited quote does not contain.
   - `facts` (3 to 8): every fact has `recall` (3 to 5 options including the answer) plus at least one alternate representation (`timeline`, `map`, or `connection`), so a later review can use a different game.
   - `play`: `factIds` lists every fact. Counts: recall 3 to 5 facts; timeline 4 to 6 facts with distinct years; connections 4 to 9 items in 2 to 3 groups of at least 2; map 3 to 5 facts whose `featureId` and `candidates` come from `content/map-index.json`.
   - `host.intro` and `host.outro`: salesman patter only, never a fact.
   - Optional `teaser` (the daily knock question) and `recommend` (a spoiler-free "watch it / read it / see it" question), as described in `sourced-facts.md`.
6. **Set `reviewed: false`.** A human flips it after reading the lesson against its sources.
7. **Run `npm run factcheck -- content/lessons/<chapterId>/<levelId>.json`** and fix every error until it is clean. Never weaken a fact-check rule.
8. **Wording rules:**
   - Neutral wording, and no opinions on contested topics. Host lines carry no facts.
   - Wikidata (CC0) may be cited only through the Wikipedia article that states the same fact.
   - Spoiler-free: never state endings, twists, or the fate of main characters; plot only up to the premise.
   - Living people: only their public work and career facts, never their personal life.
   - No film stills, posters, clips, lyrics, book covers, or long quotes from works; titles are fine.
   - Spread rulers and artists across regions and eras, and describe rulers with cited facts only, without praise or condemnation.
   - Images only through `npm run content:image -- "File:<name>"` (public domain or CC0 paintings, drawings, and prints), each with full credit and meaningful alt text.
   - No third-party marks (see `no-third-party-ip.md`) and none of the banned words (see `neutral-language.md`).
