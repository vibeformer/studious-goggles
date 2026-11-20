/**
 * The only place the guarded term lists are written. The guard test, the fact-check,
 * and the host tests all import these. This file is excluded from the guard scan.
 */

/** Third-party marks that must never appear in the product (case-insensitive). */
export const IP_TERMS: readonly RegExp[] = [
  /\bfriends\b/i,
  /\bjoey\b/i,
  /central perk/i,
  /encarta/i,
  /mindmaze/i,
  /britannica/i,
  /world book/i,
  /duolingo/i,
  /chatgpt/i,
  /openai/i,
];

/** Words that shame the user or promise intelligence (case-insensitive). */
export const TONE_TERMS = /\b(lazy|disappoint\w*|shame|ashamed|guilt\w*|stupid|dumb|idiot|failure|smart|intelligent|genius)\b/i;

/** Every IP term found in a text, as the matched strings. */
export function findIpTerms(text: string): string[] {
  return IP_TERMS.flatMap((re) => {
    const m = re.exec(text);
    return m ? [m[0]] : [];
  });
}

/** The first tone term found in a text, or null. */
export function findToneTerm(text: string): string | null {
  return TONE_TERMS.exec(text)?.[0] ?? null;
}
