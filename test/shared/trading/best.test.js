import { describe, expect, it } from 'vitest';
import { SHORTLIST, describeTrade, judge, leastWorth, pickTrades, shortlist } from '../../../src/shared/trading/best.js';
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

function ask(items, { open = new Set(), budget = BUDGET, failed = [], limitUsed, least = 0 } = {}) {
  const wanted = prefs({ budget });
  const { rows } = rankOpportunities({ ...inputs(items.map(({ spec }) => spec)), prefs: wanted, limitUsed });
  const checks = new Map(items.filter(({ spec }) => !failed.includes(spec.id)).map(({ spec, points }) => {
    const row = rows.find(({ id }) => id === spec.id);
    return [spec.id, row === undefined ? null : checkTrade({ row, points, now: NOW, budget, risk: 'medium' })];
  }));
  return { rows, checks, picked: pickTrades({ rows, checks, open, budget, least }) };
}

describe('shortlist', () => {
  const rows = (count, over = {}) => Array.from({ length: count }, (_, i) => ({ id: i + 1, score: 100 - i, averaged: true, limitLeft: 5, ...over }));

  it('gives no place to a row that cannot bring the least profit, and one to a row that came close in the last hour', () => {
    const some = rows(3).map((row, i) => ({ ...row, potentialProfit: [100_000, 500_000, 3_000_000][i] }));
    expect(shortlist(some, { least: 1_000_000 }).map(({ id }) => id)).toEqual([2, 3]);
    expect(shortlist(some).map(({ id }) => id)).toEqual([1, 2, 3]);
  });

  it('looks at three times as many as the twelve of before', () => {
    expect(SHORTLIST).toBe(36);
  });

  it('takes the first rows of the ranking', () => {
    expect(shortlist(rows(60)).map(({ id }) => id)).toEqual(Array.from({ length: SHORTLIST }, (_, i) => i + 1));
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

  it('gives the time in hours and minutes, and never cuts it short', () => {
    // Three hours in all: what the market lets one player trade is sized to that.
    expect(ask([steady(1)]).picked.best.timeText).toBe('1 h 30 min to buy, 1 h 30 min to sell');
    const timed = (hours) => describeTrade({ id: 1, name: 'x', freshness: {}, limitLeft: null, geLimit: null }, { ...ask([steady(1)]).checks.get(1), hours }, { profitConfidence: { level: 'high', factors: [] }, fillConfidence: { level: 'high', factors: [] } }).timeText;
    expect(timed({ buy: 1.99, sell: 0.7 })).toBe('2 h to buy, 42 min to sell');
    expect(timed({ buy: 2, sell: 0.001 })).toBe('2 h to buy, 1 min to sell');
    expect(timed({ buy: null, sell: 1 })).toBeNull();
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

  it('is never an item whose margin has only just appeared, whatever it would bring', () => {
    const widened = { ...steady(1, { high: 1200 }), points: series((i) => avg(i >= 273 ? 1200 : 1040, 1000, 500, 500)) };
    const { rows, picked } = ask([widened, steady(2, { high: 1100 })]);
    expect(rows[0].id).toBe(1);
    expect(picked).toMatchObject({ state: 'ready', best: { id: 2 }, alternatives: [], refused: { history: 1 } });
  });

  it('is never an item whose price is falling, however well the day went before', () => {
    const crashed = { ...steady(1, { low: 800, high: 880 }), points: series((i) => (i >= 274 ? avg(880, 800, 500, 500) : avg(1100, 1000, 500, 500))) };
    const { picked, checks } = ask([crashed]);
    expect(checks.get(1).wins / checks.get(1).tries).toBeGreaterThan(0.9);
    expect(picked).toMatchObject({ state: 'none', best: null, refused: { falling: 1 } });
    expect(picked.reason).toMatch(/price is falling/);
  });

  it('is never one the player already trades, or cannot buy more of', () => {
    const others = { open: new Set([1]) };
    expect(ask([steady(1)], others).picked).toMatchObject({ state: 'none', best: null, checked: 0 });
    expect(ask([steady(1)], { limitUsed: { 1: { quantity: 10_000 } } }).picked.best).toBeNull();
  });
});

// The case the player reported: a budget of hundreds of millions, and Feather as the best trade.
describe('a least profit for a trade', () => {
  const feather = steady(1, { name: 'Feather', low: 2, high: 4, units: 40_000, limit: 30_000 });
  // Dearer items that trade often enough: 20 an hour on each side and more.
  const claws = steady(2, { name: 'Dear claws', low: 40_000_000, high: 42_000_000, units: 2, limit: 8 });
  const ring = steady(3, { name: 'Dear ring', low: 3_000_000, high: 3_200_000, units: 9, limit: 70 });
  const budget = 300_000_000;

  it('no small trade is the best one, however sure it is', () => {
    expect(ask([feather], { budget }).picked.best).toMatchObject({ name: 'Feather' });
    const { picked } = ask([feather], { budget, least: 1_000_000 });
    expect(picked).toMatchObject({ state: 'none', best: null, alternatives: [], checked: 0 });
    expect(picked.reason).toBe('One flip was looked through, and it cannot bring the 1M gp after tax you want at a size that really trades. The most to be had is about 60K gp, if all of it is sold.');
  });

  it('larger trades that really fill come first, by the profit in gp and not by the return', () => {
    const { picked } = ask([feather, ring, claws], { budget, least: 1_000_000 });
    expect([picked.best, ...picked.alternatives].map(({ name }) => name)).toEqual(['Dear claws', 'Dear ring']);
    expect(picked.best.expectedProfit).toBeGreaterThan(picked.alternatives[0].expectedProfit);
    expect(ask([feather], { budget }).picked.best.roi).toBeGreaterThan(picked.best.roi);
    for (const { expectedProfit, capital } of [picked.best, ...picked.alternatives]) {
      expect(expectedProfit).toBeGreaterThanOrEqual(1_000_000);
      expect(capital).toBeLessThanOrEqual(budget);
    }
  });

  it('a dear item that hardly trades is not among them, whatever its margin', () => {
    const rare = { ...steady(4, { low: 100_000_000, high: 120_000_000, units: 1, limit: 8 }), points: series((i) => (i % 24 === 0 ? avg(120_000_000, 100_000_000, 1, 1) : null)) };
    rare.spec.avg1h = avg(120_000_000, 100_000_000, 1, 1);
    expect(ask([rare], { budget, least: 1_000_000 }).picked.best).toBeNull();
  });

  it('holds for the profit to expect, not for what everything would bring', () => {
    const { rows, checks } = ask([ring], { budget });
    const check = checks.get(3);
    expect(judge(rows[0], check, { budget, least: check.expectedProfit })).toMatchObject({ good: true });
    const short = { ...check, expectedProfit: 999_999, potentialProfit: 5_000_000 };
    expect(judge(rows[0], short, { budget, least: 1_000_000 })).toMatchObject({ good: false, code: 'least', text: 'The profit to expect is below the least you want from a trade.' });
  });

  it('says so where the budget is what makes it out of reach', () => {
    expect(ask([feather], { budget: 10_000_000, least: 1_000_000 }).picked.reason).toMatch(/With your budget of 10M gp that takes a return of 10\.0% on one trade\. Set the budget you really trade with, or a lower least profit, in the fields below\.$/);
  });
});

describe('what a trade brings for its time, and its risk', () => {
  it('counts the profit an hour over buying and selling', () => {
    const { best } = ask([steady(1)]).picked;
    expect(best.profitPerHour).toBe(Math.round(best.expectedProfit / (best.hours.buy + best.hours.sell)));
  });

  const describeIt = (check, levels = ['high', 'high'], factors = []) => describeTrade(
    { id: 1, name: 'x', freshness: {}, limitLeft: null, geLimit: null }, { ...ask([steady(1)]).checks.get(1), ...check },
    { profitConfidence: { level: levels[0], factors }, fillConfidence: { level: levels[1], factors: [] } },
  );

  it('is of low risk only where both labels are high and a quick sale would not cost more than it brings', () => {
    expect(describeIt({ atRisk: 10, expectedProfit: 1000 }).riskLevel).toEqual({ level: 'low', why: 'Both sides trade often, and such trades held up through the last 24 hours.' });
    expect(describeIt({ atRisk: 1000, expectedProfit: 1000 }).riskLevel).toMatchObject({ level: 'medium', why: expect.stringMatching(/sell everything at once/) });
    expect(describeIt({ atRisk: 3000, expectedProfit: 1000 }).riskLevel).toMatchObject({ level: 'high' });
    expect(describeIt({ atRisk: 0 }, ['high', 'medium'], [{ good: false, text: 'It is thin' }]).riskLevel).toEqual({ level: 'medium', why: 'It is thin.' });
    expect(describeIt({ atRisk: 0 }, ['low', 'high']).riskLevel.level).toBe('high');
  });

  it('has no profit an hour where the time is not known', () => {
    expect(describeIt({ hours: { buy: null, sell: null } }).profitPerHour).toBeNull();
  });
});

describe('when there is no best trade', () => {
  it('says that nothing came close when no item was worth a check', () => {
    const { picked } = ask([]);
    expect(picked).toEqual({ state: 'none', best: null, alternatives: [], checked: 0, refused: {}, reason: expect.stringMatching(/budget and filters/) });
  });

  it('does not say that a good item trades too little when it was left out for another reason', () => {
    for (const over of [{ open: new Set([1]) }, { limitUsed: { 1: { quantity: 10_000 } } }]) {
      const { reason } = ask([steady(1)], over).picked;
      expect(reason).toMatch(/already trade in, or whose buy limit you have used up, are left out/);
      expect(reason).not.toMatch(/trades often enough|a profit after tax/);
    }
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

  // One item: what is wrong with it now, over a day that would have passed. → the verdict
  const verdictOn = ({ spec, points }, { budget = BUDGET } = {}) => {
    const row = describeItem(spec.id, { ...inputs([spec]), prefs: prefs({ budget }) });
    return judge(row, checkTrade({ row, points, now: NOW, budget, risk: 'medium' }), { budget });
  };

  it('never passes an item without its own 5-minute averages, and does not say that they agree', () => {
    for (const avg5m of [undefined, avg(1200, null, 500, 0)]) {
      const verdict = verdictOn(steady(1, { avg5m }));
      expect(verdict).toMatchObject({ good: false, code: 'unaveraged' });
      const said = verdict.profitConfidence.factors.map(({ text }) => text).join(' ');
      expect(said).not.toMatch(/agree/);
      expect(said).toMatch(/no 5-minute average on both sides/);
      // It may well have traded since that average was made.
      expect(verdict.text).toBe('It has no 5-minute average on both sides, so its latest prices could not be checked.');
      expect(verdict.profitConfidence.level).toBe('low');
    }
  });

  it('names the real reason: a price that falls, or a last price nothing else bears out', () => {
    const slipping = { ...steady(1, { low: 960, high: 1160 }), points: series((i) => (i >= 262 ? avg(1160, 960, 500, 500) : avg(1200, 1000, 500, 500))) };
    expect(verdictOn(slipping)).toMatchObject({ good: false, code: 'falling', text: expect.stringMatching(/falling/) });
    // Won often enough and kept enough, but no more than that; and the latest high is far above the average.
    const row = { freshness: { highAgeMs: MINUTE, lowAgeMs: MINUTE }, averaged: true, gap: 0.8, geLimit: 100, limitLeft: 100, buy: 1000 };
    const day = { buy: 1000, sell: 1200, netPerUnit: 100, quantity: 50, tries: 39, wins: 30, kept: 0.7, traded: 39, filled: 1, soldOut: 39, trend: 0, volumePerHour: { low: 900, high: 900 }, expectedProfit: 50_000, capital: 50_000 };
    expect(judge(row, day, { budget: BUDGET })).toMatchObject({ good: false, code: 'gap', text: expect.stringMatching(/5-minute average/) });
  });

  it('says that such trades lost money where they did, and not that they made 0%', () => {
    // It fell all day long: what was bought had to be sold for less.
    const fallen = { ...steady(1, { low: 1000, high: 1100 }), points: series((i) => avg(3100 - i * 7, 3000 - i * 7, 500, 500)) };
    const { profitConfidence: { factors } } = verdictOn(fallen);
    expect(factors).toContainEqual({ good: false, text: 'On average they lost money' });
    expect(factors.map(({ text }) => text).join(' ')).not.toMatch(/ 0%/);
  });

  it('measures no tries against a profit that is not there', () => {
    // A margin all day, and none for the last 75 minutes: every try won, and nothing is planned now.
    const narrowed = { ...steady(1, { low: 1000, high: 1015 }), points: series((i) => avg(i < 273 ? 1100 : 1015, 1000, 500, 500)) };
    const verdict = verdictOn(narrowed);
    expect(verdict).toMatchObject({ good: false, code: 'margin' });
    expect(verdict.profitConfidence.factors.map(({ text }) => text).join(' ')).not.toMatch(/planned now|lost money/);
  });

  it('holds the budget to the price of the plan, not to the last cheap sale', () => {
    // The last one went for 1,000,000; for two hours they have cost 1,040,000.
    const dear = { ...steady(1, { low: 1_000_000, high: 1_200_000, units: 50 }), points: series(() => avg(1_200_000, 1_040_000, 50, 50)) };
    const verdict = verdictOn(dear, { budget: 1_020_000 });
    expect(verdict).toMatchObject({ good: false, code: 'budget' });
    expect(verdict.fillConfidence.factors[0].text).toMatch(/more than your budget/);
    expect(verdictOn(dear, { budget: 3_000_000 })).toMatchObject({ good: true });
  });

  it('says so when one costs more than the budget', () => {
    const { spec, points } = steady(1);
    const row = describeItem(1, { ...inputs([spec]), prefs: prefs({ budget: 500 }) });
    const verdict = judge(row, checkTrade({ row, points, now: NOW, budget: 500, risk: 'medium' }), { budget: 500 });
    expect(verdict).toMatchObject({ good: false, code: 'budget' });
    expect(verdict.fillConfidence.factors[0].text).toMatch(/more than your budget/);
  });
});
