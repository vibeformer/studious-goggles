import type { Interest, RecommendKind } from '../../content/schema';

/** Interest labels (the app never imports the zod schema at runtime, so the list lives here too). */
export const INTEREST_LABELS: Record<Interest, string> = {
  geography: 'Geography',
  history: 'History',
  technology: 'Technology',
  science: 'Science',
  numbers: 'Numbers',
  culture: 'Culture',
};

export const INTEREST_IDS = Object.keys(INTEREST_LABELS) as Interest[];

export const KIND_LABEL: Record<RecommendKind, { noun: string; done: string; heading: string }> = {
  film: { noun: 'film', done: 'watched', heading: 'Something to watch' },
  play: { noun: 'play', done: 'watched', heading: 'Something to watch' },
  book: { noun: 'book', done: 'read', heading: 'Something to read' },
  poem: { noun: 'poem', done: 'read', heading: 'Something to read' },
  painting: { noun: 'painting', done: 'seen', heading: 'Something to look at' },
};

export const LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';
