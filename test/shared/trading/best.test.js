import { describe, expect, it } from 'vitest';
import { SHORTLIST, describeTrade, judge, judgeTrades, leastWorth, pickTrades, shortlist } from '../../../src/shared/trading/best.js';
import { checkTrade } from '../../../src/shared/trading/check.js';
import { describeItem, rankOpportunities } from '../../../src/shared/trading/signals.js';
import { MINUTE, NOW, avg, inputs, prefs, week } from './data.js';

const BUDGET = 100_000_000;
// An item that trades the same all week, at `low` and `high`, `units` each five minutes on each side.
const steady = (id, { low = 1000, high = 1200, units = 500, limit = 10_000, ...over } = {}) => ({
  spec: { id, name: `Item ${id}`, low, high, limit, avg5m: avg(high, low, units, units), avg1h: avg(high, low, units * 12, units * 12), ...over },
  points: week(() => avg(high, low, units * 12, units * 12)),
});
// The same prices now, but for most of the week there was nothing in it.
const lucky = (id) => ({ ...steady(id), points: week((i) => (i < 150 ? avg(1005, 1000, 6000, 6000) : avg(1200, 1000, 6000, 6000))) });

function ask(items, { open = new Set(), budget = BUDGET, failed = [], limitUsed, least = 0 } = {}) {
  const wanted = prefs({ budget });
  const { rows } = rankOpportunities({ ...inputs(items.map(({ spec }) => spec)), prefs: wanted, limitUsed });
  const checks = new Map(items.filter(({ spec }) => !failed.includes(spec.id)).map(({ spec, points }) => {
    const row = rows.find(({ id }) => id === spec.id);
    return [spec.id, row === undefined ? null : checkTrade({ row, points, now: NOW, budget, risk: 'medium' })];
  }));
  const chosen = shortlist(rows, { open });
  return { rows, checks, picked: pickTrades({ ...judgeTrades({ rows: chosen, checks, open, budget, least }), listed: rows.length, failed: failed.length }) };
}

describe('shortlist', () => {
  const rows = (count, over = {}) => Array.from({ length: count }, (_, i) => ({ id: i + 1, score: 100 - i, averaged: true, limitLeft: 5, ...over }));
  const ids = (...asked) => shortlist(...asked).map(({ id }) => id);

  it('takes the first rows of the ranking, 36 at a time, whatever each could bring', () => {
    expect(SHORTLIST).toBe(36);
    expect(ids(rows(60, { potentialProfit: 5 }))).toEqual(Array.from({ length: SHORTLIST }, (_, i) => i + 1));
  });

  it('leaves out what cannot be recommended whatever its week says', () => {
    expect(ids(rows(3), { open: new Set([2]) })).toEqual([1, 3]);
    expect(ids(rows(3, { score: 0 }))).toEqual([]);
    expect(ids(rows(3, { limitLeft: 0 }))).toEqual([]);
    expect(ids(rows(3, { limitLeft: null }))).toHaveLength(3);
  });

  it('looks at an item that was quiet for five minutes too: its week is what it is held to', () => {
    expect(ids(rows(3, { averaged: false }))).toHaveLength(3);
  });

  it('goes further down the list past those that did not pass, and keeps the ones that did', () => {
    const skip = new Set([1, 2, 3, 5]);
    expect(ids(rows(9), { first: new Set([4, 8]), skip, size: 4 })).toEqual([4, 8, 6, 7]);
    // One that passed the last time is looked at again, also where it is among those to skip.
    expect(ids(rows(3), { first: new Set([2]), skip: new Set([2, 1]) })).toEqual([2, 3]);
  });
});

describe('leastWorth', () => {
  it('asks more of a larger budget, between 1,000 and 5,000 gp', () => {
    expect([1e4, 2e5, 6e5, 1e6, Infinity].map(leastWorth)).toEqual([1000, 1000, 3000, 5000, 5000]);
  });
});

describe('the best trade right now', () => {
  it('is the one with the most profit to expect, with the other good ones behind it', () => {
    const { picked } = ask([steady(1, { units: 300 }), steady(2), steady(3, { units: 400 }), steady(4, { units: 200 }), steady(5, { units: 100 })]);
    expect(picked.state).toBe('ready');
    expect([picked.best, ...picked.alternatives].map(({ id }) => id)).toEqual([2, 3, 1, 4, 5]);
    expect(ask(Array.from({ length: 20 }, (_, i) => steady(i + 1, { units: 500 - i }))).picked.alternatives).toHaveLength(11);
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
    expect(ask([steady(1), steady(2, { units: 300 })]).picked.best.why[0]).toBe('It came out best of the 2 items checked against their last week.');
    expect(ask([steady(1)]).picked.best.why[0]).toBe('It is the one item that was checked, and it passed.');
    expect(ask([steady(1), steady(2, { units: 300 })]).picked.alternatives[0].why).toHaveLength(2);
  });

  it('gives the time in hours and minutes, and never cuts it short', () => {
    // Six hours in all: what the market lets one player trade is sized to that.
    expect(ask([steady(1)]).picked.best.timeText).toBe('3 h to buy, 3 h to sell');
    const timed = (hours) => describeTrade({ id: 1, name: 'x', freshness: {}, limitLeft: null, geLimit: null }, { ...ask([steady(1)]).checks.get(1), hours }, { profitConfidence: { level: 'high', factors: [] }, fillConfidence: { level: 'high', factors: [] } }).timeText;
    expect(timed({ buy: 1.99, sell: 0.7 })).toBe('2 h to buy, 42 min to sell');
    expect(timed({ buy: 2, sell: 0.001 })).toBe('2 h to buy, 1 min to sell');
    expect(timed({ buy: null, sell: 1 })).toBeNull();
  });

  it('says what the quantity goes by', () => {
    const why = (item, over) => ask([item], over).picked.best.why.join(' ');
    expect(why(steady(1))).toMatch(/one player can hope to get of that in half a day/);
    expect(why(steady(1, { limit: 200 }))).toMatch(/200 is all its buy limit lets you buy now/);
    expect(why(steady(1), { budget: 300_000 })).toMatch(/is what your budget covers/);
  });

  it('is less sure of a profit of 1 gp, where nobody can be outbid', () => {
    const { best } = ask([steady(1, { low: 5, high: 6, units: 100_000, limit: 100_000 })]).picked;
    expect(best).toMatchObject({ netPerUnit: 1, profitConfidence: { level: 'high' }, fillConfidence: { level: 'medium' } });
    expect(best.risks.join(' ')).toMatch(/only 1 gp/);
  });

  it('is never an item whose margin was not there for most of the week', () => {
    const { rows, picked } = ask([lucky(1)]);
    expect(rows[0].id).toBe(1);
    expect(picked).toMatchObject({ state: 'none', best: null, alternatives: [], refused: { new: 1 } });
    expect(picked.reason).toMatch(/last week/);
  });

  it('is never an item with old prices, few trades or a profit not worth the trouble', () => {
    expect(ask([steady(1, { highAgeMs: 130 * MINUTE })]).picked).toMatchObject({ best: null, refused: { old: 1 } });
    expect(ask([steady(1, { low: 10, high: 12, units: 40 })]).picked).toMatchObject({ best: null, refused: { small: 1 } });
  });

  it('is never an item whose margin has only just appeared, whatever it would bring', () => {
    const widened = { ...steady(1, { high: 1200 }), points: week((i) => avg(i >= 150 ? 1200 : 1010, 1000, 6000, 6000)) };
    const { rows, picked } = ask([widened, steady(2, { high: 1100 })]);
    expect(rows[0].id).toBe(1);
    expect(picked).toMatchObject({ state: 'ready', best: { id: 2 }, alternatives: [], refused: { new: 1 } });
  });

  it('is never an item that made next to nothing all week for each it is said to make now', () => {
    const grown = { ...steady(1), points: week((i) => avg(i >= 150 ? 1200 : 1026, 1000, 6000, 6000)) };
    const { picked, checks } = ask([grown]);
    expect(checks.get(1).wins).toBeGreaterThan(checks.get(1).tries * 0.9);
    expect(picked).toMatchObject({ state: 'none', best: null, refused: { history: 1 } });
  });

  it('is never an item whose price is falling, however well the week went before', () => {
    const crashed = { ...steady(1, { low: 800, high: 880 }), points: week((i) => (i >= 164 ? avg(880, 800, 6000, 6000) : avg(1100, 1000, 6000, 6000))) };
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

// The case the player reported: a budget of hundreds of millions, 3,199 flips found and nothing recommended, since none
// reached the least profit.
describe('a least profit for a trade is a goal', () => {
  const feather = steady(1, { name: 'Feather', low: 2, high: 4, units: 40_000, limit: 30_000 });
  // Dearer items that trade often enough: 20 an hour on each side and more.
  const claws = steady(2, { name: 'Dear claws', low: 40_000_000, high: 42_000_000, units: 2, limit: 8 });
  const ring = steady(3, { name: 'Dear ring', low: 3_000_000, high: 3_200_000, units: 9, limit: 70 });
  const budget = 300_000_000;

  it('and never the reason to recommend nothing', () => {
    const { picked } = ask([feather], { budget, least: 1_000_000 });
    expect(picked).toMatchObject({ state: 'ready', best: { name: 'Feather', reaches: false }, checked: 1 });
    expect(picked.best.expectedProfit).toBeLessThan(1_000_000);
  });

  it('that larger trades reach which really fill, and they come first, by the profit in gp and not by the return', () => {
    const { picked } = ask([feather, ring, claws], { budget, least: 1_000_000 });
    const all = [picked.best, ...picked.alternatives];
    expect(all.map(({ name, reaches }) => [name, reaches])).toEqual([['Dear claws', true], ['Dear ring', true], ['Feather', false]]);
    expect(all[2].roi).toBeGreaterThan(all[0].roi);
    for (const { expectedProfit, capital } of all.slice(0, 2)) {
      expect(expectedProfit).toBeGreaterThanOrEqual(1_000_000);
      expect(capital).toBeLessThanOrEqual(budget);
    }
  });

  it('that is measured by the profit to expect, not by what everything would bring', () => {
    const { rows, checks } = ask([ring], { budget });
    const check = { ...checks.get(3), expectedProfit: 999_999, potentialProfit: 5_000_000 };
    expect(judgeTrades({ rows, checks: new Map([[3, check]]), budget, least: 1_000_000 }).good[0]).toMatchObject({ reaches: false, potentialProfit: 5_000_000 });
  });
});

describe('the trades to stay away from', () => {
  // 20M on each on paper, and one an hour at the most.
  const rare = { ...steady(4, { name: 'Rare', low: 100_000_000, high: 130_000_000, units: 3, limit: 8 }), points: week((i) => (i % 3 === 2 ? avg(130_000_000, 100_000_000, 1, 1) : null)) };

  it('are named with why, the ones that look best on paper first, and never above a good one', () => {
    const { picked } = ask([steady(1), lucky(2), rare], { budget: 300_000_000 });
    expect(picked.best).toMatchObject({ id: 1 });
    expect(picked.alternatives).toEqual([]);
    expect(picked.avoid.map(({ name, code }) => [name, code])).toEqual([['Rare', 'fill'], ['Item 2', 'new']]);
    expect(picked.avoid[0].text).toBe('It trades too little to count on both buying and selling it in time.');
    expect(picked.avoid[1].text).toBe('Its margin is new: for most of the last week there was no profit in it.');
    expect(picked.avoid[0].onPaper).toBeGreaterThan(picked.avoid[1].onPaper);
  });

  it('come with how often such trades won, where they lost', () => {
    const { rows, checks } = ask([steady(1)]);
    const { refused } = judgeTrades({ rows, checks: new Map([[1, { ...checks.get(1), wins: 12 }]]) });
    expect(refused).toMatchObject([{ code: 'history', text: 'Of 67 such trades in the last week, 12 would have made a profit.' }]);
  });

  it('are there as well where nothing is good', () => {
    expect(ask([lucky(1)]).picked).toMatchObject({ state: 'none', best: null, avoid: [{ id: 1 }] });
  });

  it('do not hold an item the player is in already', () => {
    const { rows, checks } = ask([steady(1)]);
    expect(pickTrades({ ...judgeTrades({ rows, checks, open: new Set([1]) }), listed: 1 })).toMatchObject({ avoid: [], against: {} });
  });

  it('are six at the most', () => {
    const { picked } = ask(Array.from({ length: 9 }, (_, i) => lucky(i + 1)));
    expect(picked.avoid).toHaveLength(6);
    // The list of all flips says it of each of them.
    expect(Object.keys(picked.against)).toHaveLength(9);
    expect(picked.against[picked.avoid[0].id]).toBe(picked.avoid[0].text);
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
    expect(describeIt({ atRisk: 10, expectedProfit: 1000 }).riskLevel).toEqual({ level: 'low', why: 'Both sides trade often, and such trades held up through the last week.' });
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
    expect(picked).toEqual({ state: 'none', best: null, alternatives: [], avoid: [], against: {}, checked: 0, refused: {}, reason: expect.stringMatching(/budget and filters/) });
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
    expect(verdict(2)).toMatchObject({ good: false, code: 'new' });
    expect(verdict(1, { open: new Set([1]) })).toMatchObject({ good: false, code: 'open' });
    expect(judge(rows[0], undefined, { budget: BUDGET })).toMatchObject({ good: false, code: 'unchecked' });
    expect(judge(rows[0], null, { budget: BUDGET })).toMatchObject({ good: false, code: 'silent' });
    expect(verdict(2).text).toMatch(/\.$/);
  });

  // One item: what is wrong with it now, over a week that would have passed. → the verdict
  const verdictOn = ({ spec, points }, { budget = BUDGET } = {}) => {
    const row = describeItem(spec.id, { ...inputs([spec]), prefs: prefs({ budget }) });
    return judge(row, checkTrade({ row, points, now: NOW, budget, risk: 'medium' }), { budget });
  };

  it('is less sure of an item without its own 5-minute averages, and says why', () => {
    for (const avg5m of [undefined, avg(1200, null, 500, 0)]) {
      const verdict = verdictOn(steady(1, { avg5m }));
      expect(verdict).toMatchObject({ good: true, profitConfidence: { level: 'medium' } });
      const said = verdict.profitConfidence.factors.map(({ text }) => text).join(' ');
      expect(said).not.toMatch(/agree/);
      expect(said).toMatch(/no 5-minute average on both sides/);
    }
  });

  it('does not go by one odd price of this minute: the plan is made of the last day', () => {
    const plain = verdictOn(steady(1));
    const { spec, points } = steady(1, { high: 5000 });
    const odd = { spec, points: steady(1).points };
    expect(plain.good).toBe(true);
    const row = describeItem(1, { ...inputs([spec]), prefs: prefs() });
    expect(checkTrade({ row, points: odd.points, now: NOW, budget: BUDGET, risk: 'medium' }).sell).toBeLessThanOrEqual(1200);
    expect(points).toHaveLength(168);
  });

  it('names the real reason: a price that falls, or offers that were hardly ever met', () => {
    const slipping = { ...steady(1, { low: 960, high: 1160 }), points: week((i) => (i >= 160 ? avg(1160, 960, 6000, 6000) : avg(1200, 1000, 6000, 6000))) };
    expect(verdictOn(slipping)).toMatchObject({ good: false, code: 'falling', text: expect.stringMatching(/falling/) });
    const row = { freshness: { highAgeMs: MINUTE, lowAgeMs: MINUTE }, averaged: true, geLimit: 100, limitLeft: 100, buy: 1000 };
    const seen = { buy: 1000, sell: 1200, netPerUnit: 100, quantity: 50, tries: 67, acted: 60, wins: 55, kept: 0.7, traded: 67, filled: 1, soldOut: 55, trend: 0, volumePerHour: { low: 900, high: 900 }, expectedProfit: 50_000, capital: 50_000 };
    expect(judge(row, seen, { budget: BUDGET })).toMatchObject({ good: true });
    expect(judge(row, { ...seen, acted: 20, wins: 20, soldOut: 20 }, { budget: BUDGET })).toMatchObject({ good: false, code: 'unmet', text: expect.stringMatching(/met too rarely/) });
    expect(judge(row, { ...seen, wins: 30 }, { budget: BUDGET })).toMatchObject({ good: false, code: 'history' });
    expect(judge(row, { ...seen, soldOut: 20 }, { budget: BUDGET })).toMatchObject({ good: false, code: 'fill' });
    expect(judge(row, { ...seen, tries: 12, acted: 12, wins: 12, soldOut: 12 }, { budget: BUDGET })).toMatchObject({ good: false, code: 'history' });
  });

  it('says that such trades lost money where they did, and not that they made 0%', () => {
    // It fell all week long: what was bought had to be sold for less.
    const fallen = { ...steady(1, { low: 1000, high: 1100 }), points: week((i) => avg(3103 - i * 12, 3003 - i * 12, 6000, 6000)) };
    const { profitConfidence: { factors } } = verdictOn(fallen);
    expect(factors).toContainEqual({ good: false, text: 'On average they lost money' });
    expect(factors.map(({ text }) => text).join(' ')).not.toMatch(/ 0%/);
  });

  it('measures no tries against a profit that is not there', () => {
    // A margin all week, and none for the last day: every try before won, and nothing is planned now.
    const narrowed = { ...steady(1, { low: 1000, high: 1015 }), points: week((i) => avg(i < 144 ? 1100 : 1015, 1000, 6000, 6000)) };
    const verdict = verdictOn(narrowed);
    expect(verdict).toMatchObject({ good: false, code: 'margin' });
    expect(verdict.profitConfidence.factors.map(({ text }) => text).join(' ')).not.toMatch(/planned now|lost money/);
  });

  it('holds the budget to the price of the plan, not to the last cheap sale', () => {
    // The last one went for 1,000,000; all week they have cost 1,040,000.
    const dear = { ...steady(1, { low: 1_000_000, high: 1_200_000, units: 50 }), points: week(() => avg(1_200_000, 1_040_000, 600, 600)) };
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
