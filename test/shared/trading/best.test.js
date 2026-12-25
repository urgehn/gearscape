import { describe, expect, it } from 'vitest';
import { SHORTLIST, judge, leastWorth, pickTrades, shortlist } from '../../../src/shared/trading/best.js';
import { checkTrade } from '../../../src/shared/trading/check.js';
import { describeItem, rankOpportunities } from '../../../src/shared/trading/signals.js';
import { MINUTE, NOW, avg, inputs, prefs, series } from './data.js';

const BUDGET = 100_000_000;
// An item that trades the same all day, at `low` and `high`, `units` a step on each side.
const steady = (id, { low = 1000, high = 1200, units = 500, limit = 10_000, ...over } = {}) => ({
  spec: { id, name: `Item ${id}`, low, high, limit, avg5m: avg(high, low, units, units), avg1h: avg(high, low, units * 12, units * 12), ...over },
  points: series(() => avg(high, low, units, units)),
});
// The same prices now, but for most of the day there was nothing in it.
const lucky = (id) => ({ ...steady(id), points: series((i) => (i < 260 ? avg(1005, 1000, 500, 500) : avg(1200, 1000, 500, 500))) });

function ask(items, { open = new Set(), budget = BUDGET, failed = [], limitUsed } = {}) {
  const wanted = prefs({ budget });
  const { rows } = rankOpportunities({ ...inputs(items.map(({ spec }) => spec)), prefs: wanted, limitUsed });
  const checks = new Map(items.filter(({ spec }) => !failed.includes(spec.id)).map(({ spec, points }) => {
    const row = rows.find(({ id }) => id === spec.id);
    return [spec.id, row === undefined ? null : checkTrade({ row, points, now: NOW, budget, risk: 'medium' })];
  }));
  return { rows, checks, picked: pickTrades({ rows, checks, open, budget }) };
}

describe('shortlist', () => {
  const rows = (count, over = {}) => Array.from({ length: count }, (_, i) => ({ id: i + 1, score: 100 - i, averaged: true, limitLeft: 5, ...over }));

  it('takes the first rows of the ranking', () => {
    expect(shortlist(rows(40)).map(({ id }) => id)).toEqual(Array.from({ length: SHORTLIST }, (_, i) => i + 1));
  });

  it('leaves out what cannot be recommended whatever its last day says', () => {
    expect(shortlist(rows(3), { open: new Set([2]) }).map(({ id }) => id)).toEqual([1, 3]);
    expect(shortlist(rows(3, { score: 0 }))).toEqual([]);
    expect(shortlist(rows(3, { averaged: false }))).toEqual([]);
    expect(shortlist(rows(3, { limitLeft: 0 }))).toEqual([]);
    expect(shortlist(rows(3, { limitLeft: null }))).toHaveLength(3);
  });
});

describe('leastWorth', () => {
  it('asks more of a larger budget, between 1,000 and 10,000 gp', () => {
    expect([1e4, 2e5, 1e6, 1e7, Infinity].map(leastWorth)).toEqual([1000, 1000, 5000, 10_000, 10_000]);
  });
});

describe('the best trade right now', () => {
  it('is the one with the most profit to expect, with up to three others behind it', () => {
    const { picked } = ask([steady(1, { units: 300 }), steady(2), steady(3, { units: 400 }), steady(4, { units: 200 }), steady(5, { units: 100 })]);
    expect(picked.state).toBe('ready');
    expect([picked.best, ...picked.alternatives].map(({ id }) => id)).toEqual([2, 3, 1, 4]);
  });

  it('says what to do, what it can bring, what it ties up and why', () => {
    const { best } = ask([steady(1)]).picked;
    expect(best).toMatchObject({ id: 1, name: 'Item 1', buy: expect.any(Number), sell: expect.any(Number), profitConfidence: { level: 'high' }, fillConfidence: { level: 'high' }, confidence: 'high' });
    expect(best.capital).toBe(best.buy * best.quantity);
    expect(best.expectedProfit).toBeLessThanOrEqual(best.potentialProfit);
    expect(best.why).toHaveLength(3);
    expect(best.why.join(' ')).toMatch(/after tax/);
    expect(best.risks.join(' ')).toMatch(/at once/);
  });

  it('says what it was chosen from', () => {
    expect(ask([steady(1), steady(2, { units: 300 })]).picked.best.why[0]).toBe('It came out best of the 2 items checked against their last 24 hours.');
    expect(ask([steady(1)]).picked.best.why[0]).toBe('It is the one item that was checked, and it passed.');
    expect(ask([steady(1), steady(2, { units: 300 })]).picked.alternatives[0].why).toHaveLength(2);
  });

  it('says what the quantity goes by', () => {
    const why = (item, over) => ask([item], over).picked.best.why.join(' ');
    expect(why(steady(1))).toMatch(/one player can hope to get of that in a few hours/);
    expect(why(steady(1, { limit: 200 }))).toMatch(/200 is all its buy limit lets you buy now/);
    expect(why(steady(1), { budget: 300_000 })).toMatch(/is what your budget covers/);
  });

  it('is less sure of a profit of 1 gp, where nobody can be outbid', () => {
    const { best } = ask([steady(1, { low: 5, high: 6, units: 100_000, limit: 100_000 })]).picked;
    expect(best).toMatchObject({ netPerUnit: 1, profitConfidence: { level: 'high' }, fillConfidence: { level: 'medium' } });
    expect(best.risks.join(' ')).toMatch(/only 1 gp/);
  });

  it('is never an item whose margin was not there for most of the day', () => {
    const { rows, picked } = ask([lucky(1)]);
    expect(rows[0].id).toBe(1);
    expect(picked).toMatchObject({ state: 'none', best: null, alternatives: [], refused: { history: 1 } });
    expect(picked.reason).toMatch(/24 hours/);
  });

  it('is never an item with old prices, few trades or a profit not worth the trouble', () => {
    expect(ask([steady(1, { highAgeMs: 40 * MINUTE })]).picked).toMatchObject({ best: null, refused: { old: 1 } });
    expect(ask([steady(1, { low: 10, high: 12, units: 40 })]).picked).toMatchObject({ best: null, refused: { small: 1 } });
  });

  it('is never one the player already trades, or cannot buy more of', () => {
    const others = { open: new Set([1]) };
    expect(ask([steady(1)], others).picked).toMatchObject({ state: 'none', best: null, checked: 0 });
    expect(ask([steady(1)], { limitUsed: { 1: { quantity: 10_000 } } }).picked.best).toBeNull();
  });
});

describe('when there is no best trade', () => {
  it('says that nothing came close when no item was worth a check', () => {
    const { picked } = ask([]);
    expect(picked).toEqual({ state: 'none', best: null, alternatives: [], checked: 0, refused: {}, reason: expect.stringMatching(/budget and filters/) });
  });

  it('does not call the trades bad when none of them could be checked', () => {
    const { picked } = ask([steady(1), steady(2)], { failed: [1, 2] });
    expect(picked).toMatchObject({ state: 'unavailable', best: null, checked: 0 });
  });

  it('still picks from those that could be', () => {
    const { picked } = ask([steady(1), steady(2, { units: 300 })], { failed: [1] });
    expect(picked).toMatchObject({ state: 'ready', best: { id: 2 }, checked: 1 });
  });
});

describe('judge', () => {
  it('gives a verdict on any item, with the reason in words', () => {
    const { rows, checks } = ask([steady(1), lucky(2)]);
    const verdict = (id, over) => judge(rows.find((row) => row.id === id), checks.get(id), { budget: BUDGET, open: new Set(), ...over });
    expect(verdict(1)).toMatchObject({ good: true, code: null, text: null });
    expect(verdict(2)).toMatchObject({ good: false, code: 'history' });
    expect(verdict(1, { open: new Set([1]) })).toMatchObject({ good: false, code: 'open' });
    expect(judge(rows[0], undefined, { budget: BUDGET })).toMatchObject({ good: false, code: 'unchecked' });
    expect(judge(rows[0], null, { budget: BUDGET })).toMatchObject({ good: false, code: 'silent' });
    expect(verdict(2).text).toMatch(/\.$/);
  });

  it('says so when one costs more than the budget', () => {
    const { spec, points } = steady(1);
    const row = describeItem(1, { ...inputs([spec]), prefs: prefs({ budget: 500 }) });
    const verdict = judge(row, checkTrade({ row, points, now: NOW, budget: 500, risk: 'medium' }), { budget: 500 });
    expect(verdict).toMatchObject({ good: false, code: 'budget' });
    expect(verdict.fillConfidence.factors[0].text).toMatch(/more than your budget/);
  });
});
