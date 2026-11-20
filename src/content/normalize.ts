/**
 * Text normalization for quote matching (plan D6): NFKC, curly quotes to straight,
 * en/em dashes and minus to "-", NBSP to space, whitespace collapsed, trimmed.
 * Matching stays case-sensitive. Repeats to a fixpoint, so normalize is idempotent.
 */

function once(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201a\u201b\u2032\u02bc]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f\u2033]/g, '"')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g, '-')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalize(input: string): string {
  let cur = once(input);
  for (let i = 0; i < 4; i++) {
    const next = once(cur);
    if (next === cur) break;
    cur = next;
  }
  return cur;
}

/** The option comparison key: normalized, casefolded. */
export function optionKey(input: string): string {
  return normalize(input).toLowerCase();
}

/** True when the normalized quote appears in the normalized source text. */
export function quoteFound(quote: string, normalizedSource: string): boolean {
  const q = normalize(quote);
  return q.length > 0 && normalizedSource.includes(q);
}
