// The market file of a character by its markets in their order, each with the time from which it plays there: [market, from].
import { emptyMarket } from '../../../src/shared/market/file.js';

const YEAR = 365 * 24 * 60 * 60 * 1000;

// now: the time of the test. The first market is that of all the time before, and was first seen a year ago.
export function playsIn(now, ...markets) {
  const spans = markets.map(([, from]) => ({ after: from ?? null, by: from ?? now - YEAR }));
  return {
    ...emptyMarket(),
    periods: markets.map(([market], index) => ({ id: `p${index + 1}`, market, life: 1, from: spans[index], to: spans[index + 1] ?? null, basis: 'seen', last: now, watchedAt: null })),
  };
}
