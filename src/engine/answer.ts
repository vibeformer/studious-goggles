import type { Recall } from '../content/schema';

function once(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’‘`.]/gu, '')
    .replace(/[\p{P}\p{S}]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * Normalizes a typed answer: casefold, strip diacritics, strip punctuation, collapse spaces.
 * Apostrophes and dots are removed outright ("U.S." -> "us"); other punctuation becomes a space.
 * Repeats until stable, so the result is idempotent even for odd Unicode.
 */
export function normalizeAnswer(input: string): string {
  let cur = once(input);
  for (let i = 0; i < 4; i++) {
    const next = once(cur);
    if (next === cur) break;
    cur = next;
  }
  return cur;
}

/** True when a fill-in answer matches the answer or any acceptable alternative. */
export function isAcceptable(input: string, recall: Pick<Recall, 'answer' | 'acceptable'>): boolean {
  const got = normalizeAnswer(input);
  if (got === '') return false;
  return [recall.answer, ...(recall.acceptable ?? [])].some((a) => normalizeAnswer(a) === got);
}
