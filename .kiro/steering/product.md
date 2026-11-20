---
inclusion: always
---

# Product: Knock & Know

The working names live only in `src/config/brand.ts`: product **Knock & Know**, host **Mortimer Quill, the late encyclopedia salesman**, course **World Foundations**. Never hard-code them elsewhere; HTML uses `{{productName}}`, `{{hostName}}`, `{{tagline}}`, and `{{courseName}}` tokens.

## The idea

The printed encyclopedia used to come to the door with a salesman. Knock & Know resurrects both: a friendly ghost salesman knocks once a day (a Web Push notification) and brings a five-minute lesson about how the world works. Search engines and chatbots wait to be asked; Knock & Know comes to you every day.

Audience: adults who want to understand the news, conversations, and the world around them, and who will not sit down with reference books.

## The daily loop (five minutes)

1. **Learn**: a short, sourced explanation (Wikipedia-derived, CC BY-SA, cited to a pinned revision).
2. **Play**: one of four accessible mini-games: map, timeline, connections, recall.
3. **Why it matters**: one short, cited paragraph.
4. **Use it**: one sentence the user can say in conversation (with a Copy button).
5. **Recall later**: spaced repetition brings facts back in a different game type.

A streak with freezes rewards showing up. Progress stays on the device (IndexedDB).

## Positioning and tone

- Promise: feel more informed, ask better questions, understand the world around you.
- Never promise to make anyone "smart" or "intelligent". Never shame, guilt, or blame the user.
- The host is funny and warm. Knock lines escalate in comic drama when the user is away, never in pressure.
- No third-party marks, TV references, or competitor names anywhere (see `no-third-party-ip.md`).

## Business model (shown on the pricing page, no real billing)

- Free: the first chapter, limited daily challenges, sample games.
- Premium, $5/month early-member price: all chapters, personalised path, review mode, interest packs, progress history.
- Annual: $40/year.

## Hard constraints

- $0 to run: static hosting + Cloudflare Workers Free + D1 Free. No paid services, no runtime AI, no analytics.
- WCAG AA, keyboard play for every game, screen-reader labels, reduced motion.
