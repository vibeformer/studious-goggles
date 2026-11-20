---
inclusion: always
---

# No third-party IP

The product was inspired by an old TV scene about an encyclopedia salesman. That is internal context only.

- Never mention, quote, depict, or allude to that show, its characters, episodes, dialogue, or images, in the product, landing page, pricing page, assets, README, or commit messages.
- Never name other encyclopedias, learning apps, or AI products: Encarta, MindMaze, Britannica, World Book, Duolingo, ChatGPT, OpenAI, and the like.
- The only third-party names allowed are "Wikipedia" and "Wikimedia Commons", where attribution requires them (and in source URLs).
- Comparisons are generic: "search engines and chatbots wait to be asked; {product} comes to you every day."
- All product art is original SVG/CSS. No stock images, no fonts from third parties, no icons from icon packs.
- One exception, approved by the user: lessons may show public-domain paintings, drawings, and prints (for example the Mona Lisa, or old painted portraits of rulers and writers) from Wikimedia Commons.
  - Only files whose Commons page marks them public domain (for example PD-Art, PD-old, PD-US-expired) or CC0. Record the license tag from the Commons API.
  - Self-host every image (download at authoring time, resize, commit). Never hotlink; the CSP allows images from 'self' only.
  - Every image shows a credit: title, artist, date, license, and a link to its Commons file page. Every image has meaningful alt text.
  - Never use film posters, film stills, book covers, album art, screenshots, or photographs of living people. For films and books, use facts and spoiler-free questions instead of images.
- `tests/guards.test.ts` enforces this with `IP_TERMS` from `src/content/guard-terms.ts` over the pages, `src/**`, `public/**` (except packs), `content/`, `README.md`, and `CONTENT-LICENSE.md`. The fact-check also rejects these terms in lessons. Do not add exceptions to the guard to make something pass.
