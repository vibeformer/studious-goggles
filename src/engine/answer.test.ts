import { describe, expect, it } from 'vitest';
import { isAcceptable, normalizeAnswer } from './answer';

describe('normalizeAnswer', () => {
  it('casefolds, strips diacritics and punctuation, and collapses spaces', () => {
    expect(normalizeAnswer('  São   Paulo! ')).toBe('sao paulo');
    expect(normalizeAnswer('U.S.')).toBe('us');
    expect(normalizeAnswer("Côte d’Ivoire")).toBe('cote divoire');
    expect(normalizeAnswer('rock-and-roll')).toBe('rock and roll');
    expect(normalizeAnswer('ＴＯＫＹＯ')).toBe('tokyo');
  });

  it('is stable on already-normalized text', () => {
    expect(normalizeAnswer('sao paulo')).toBe('sao paulo');
  });
});

describe('isAcceptable', () => {
  const recall = { answer: 'The Pacific Ocean', acceptable: ['Pacific', 'pacific ocean'] };

  it('accepts the answer or an alternative after normalization', () => {
    expect(isAcceptable('the pacific ocean', recall)).toBe(true);
    expect(isAcceptable('PACIFIC!', recall)).toBe(true);
    expect(isAcceptable('Atlantic', recall)).toBe(false);
  });

  it('rejects blank input', () => {
    expect(isAcceptable('   ', { answer: '...' })).toBe(false);
  });
});
