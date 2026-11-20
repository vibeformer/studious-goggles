---
inclusion: always
---

# No third-party IP

The product was inspired by an old TV scene about an encyclopedia salesman. That is internal context only.

- Never mention, quote, depict, or allude to that show, its characters, episodes, dialogue, or images, in the product, landing page, pricing page, assets, README, or commit messages.
- Never name other encyclopedias, learning apps, or AI products: Encarta, MindMaze, Britannica, World Book, Duolingo, ChatGPT, OpenAI, and the like.
- The only third-party name allowed is "Wikipedia", where the CC BY-SA attribution requires it (and in source URLs).
- Comparisons are generic: "search engines and chatbots wait to be asked; {product} comes to you every day."
- All art is original SVG/CSS. No stock images, no fonts from third parties, no icons from icon packs.
- `tests/guards.test.ts` enforces this with `IP_TERMS` from `src/content/guard-terms.ts` over the pages, `src/**`, `public/**` (except packs), `content/`, `README.md`, and `CONTENT-LICENSE.md`. The fact-check also rejects these terms in lessons. Do not add exceptions to the guard to make something pass.
