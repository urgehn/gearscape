import { describe, expect, it } from 'vitest';
import { describeItem, rankOpportunities } from '../../../src/shared/trading/signals.js';
import { netSell, roi, scenarioProfit } from '../../../src/shared/ge.js';
import { MINUTE, NOW, SECOND, avg, inputs, prefs } from './data.js';

// Rank a list of item specs and return the rows keyed by id for easy assertions.
function rank(items, over = {}, extra = {}) {
  const { latest, avg5m, avg1h, mapping, now } = inputs(items);
  return rankOpportunities({ latest, avg5m, avg1h, mapping, now, prefs: prefs(over), ...extra });
}
const byId = (result) => Object.fromEntries(result.rows.map((row) => [row.id, row]));
const ids = (result) => result.rows.map((row) => row.id);

// A healthy, liquid, fresh item used as a baseline in many tests.
const liquid = (over = {}) => ({
  id: 1,
  name: 'Liquid',
  low: 1000,
  high: 1100,
  avg1h: avg(1100, 1000, 800, 800),
  ...over,
});

describe('rankOpportunities — shape and basics', () => {
  it('returns { rows, asOf } with asOf echoing now', () => {
    const result = rank([liquid()]);
    expect(Array.isArray(result.rows)).toBe(true);
    expect(result.asOf).toBe(NOW);
  });

  it('returns [] for empty inputs', () => {
    expect(rankOpportunities({ latest: {}, avg5m: {}, avg1h: {}, mapping: {}, now: NOW, prefs: prefs() }).rows).toEqual([]);
    expect(rankOpportunities({ mapping: {}, now: NOW, prefs: prefs() }).rows).toEqual([]);
  });

  it('builds the documented Opportunity shape', () => {
    const row = byId(rank([liquid()]))[1];
    expect(row).toMatchObject({
      id: 1,
      name: 'Liquid',
      icon: '1.png',
      buy: expect.any(Number),
      sell: expect.any(Number),
      spread: expect.any(Number),
      tax: expect.any(Number),
      netPerUnit: expect.any(Number),
      roi: expect.any(Number),
      volumeHigh: 800,
      volumeLow: 800,
      liquidity: expect.any(Number),
      unitsPerCycle: expect.any(Number),
      scenarioProfitPerCycle: expect.any(Number),
      momentum: expect.any(Number),
      confidence: expect.stringMatching(/^(high|medium|low)$/),
      score: expect.any(Number),
      watched: false,
    });
    expect(row.scenarios.base).toMatchObject({ netPerUnit: expect.any(Number) });
    expect(row.scenarios.conservative).toMatchObject({ netPerUnit: expect.any(Number) });
    expect(row.freshness).toMatchObject({ highAgeMs: expect.any(Number), lowAgeMs: expect.any(Number), score: expect.any(Number) });
    expect(Array.isArray(row.reasons)).toBe(true);
    expect(Array.isArray(row.caveats)).toBe(true);
    expect(row.liquidity).toBeGreaterThan(0);
    expect(row.liquidity).toBeLessThanOrEqual(1);
    expect(row.freshness.score).toBeGreaterThan(0);
    expect(row.freshness.score).toBeLessThanOrEqual(1);
  });
});

describe('rankOpportunities — the ranking rule (owner quality bar)', () => {
  it('ranks a liquid, modest-margin item ABOVE a fat-margin item with near-zero bottleneck volume', () => {
    const result = rank([
      liquid(), // 100 gp gross spread, 800/800 per hour
      { id: 2, name: 'Fat but thin', low: 1_000_000, high: 1_500_000, avg1h: avg(1_500_000, 1_000_000, 2, 2) },
    ]);
    expect(ids(result)).toEqual([1, 2]);
    const rows = byId(result);
    // The fat item has a vastly larger per-unit margin yet a crushed liquidity.
    expect(rows[2].netPerUnit).toBeGreaterThan(rows[1].netPerUnit * 1000);
    expect(rows[2].liquidity).toBeLessThan(rows[1].liquidity);
    expect(rows[2].score).toBeLessThan(rows[1].score);
  });

  it('ranks a stale item below a fresh one at equal spread and flags the stale prices', () => {
    const result = rank([
      { id: 11, name: 'Stale', low: 1000, high: 1100, avg1h: avg(1100, 1000, 500, 500), highAgeMs: 30 * MINUTE, lowAgeMs: 30 * MINUTE },
      { id: 10, name: 'Fresh', low: 1000, high: 1100, avg1h: avg(1100, 1000, 500, 500), highAgeMs: 5 * SECOND, lowAgeMs: 5 * SECOND },
    ]);
    expect(ids(result)).toEqual([10, 11]);
    const rows = byId(result);
    expect(rows[10].score).toBeGreaterThan(rows[11].score);
    expect(rows[11].freshness.score).toBeLessThan(rows[10].freshness.score);
    expect(rows[11].caveats.some((c) => /old/.test(c))).toBe(true);
    expect(rows[10].caveats.some((c) => /old/.test(c))).toBe(false);
  });
});

describe('rankOpportunities — freshness', () => {
  it('treats a missing highTime as not-fresh and adds an unknown-time caveat', () => {
    const row = byId(rank([{ id: 5, low: 1000, high: 1100, avg1h: avg(1100, 1000, 500, 500), highTime: null, lowAgeMs: 5 * SECOND }]))[5];
    expect(row.freshness.highAgeMs).toBeNull();
    expect(row.freshness.score).toBeLessThan(0.5);
    expect(row.caveats.some((c) => /unknown/.test(c))).toBe(true);
  });

  it('reports per-side ages in ms from seconds timestamps', () => {
    const row = byId(rank([{ id: 5, low: 1000, high: 1100, avg1h: avg(1100, 1000, 500, 500), highAgeMs: 2 * MINUTE, lowAgeMs: 1 * MINUTE }]))[5];
    expect(row.freshness.highAgeMs).toBeGreaterThanOrEqual(2 * MINUTE - SECOND);
    expect(row.freshness.highAgeMs).toBeLessThanOrEqual(2 * MINUTE + SECOND);
    expect(row.freshness.lowAgeMs).toBeGreaterThanOrEqual(1 * MINUTE - SECOND);
  });
});

describe('rankOpportunities — liquidity', () => {
  it('gives a one-sided (thin sell) item low liquidity and a thin-side caveat', () => {
    const row = byId(rank([{ id: 7, low: 1000, high: 1100, avg1h: avg(1100, 1000, 2, 600) }]))[7];
    expect(row.volumeHigh).toBe(2);
    expect(row.volumeLow).toBe(600);
    expect(row.liquidity).toBeLessThan(0.3);
    expect(row.caveats.some((c) => /thin sell side/.test(c))).toBe(true);
  });

  it('uses the bottleneck (min) side, not the fat side, to gauge liquidity', () => {
    const rows = byId(rank([
      { id: 20, low: 1000, high: 1100, avg1h: avg(1100, 1000, 900, 900) },
      { id: 21, low: 1000, high: 1100, avg1h: avg(1100, 1000, 900, 3) }, // fat buy, thin sell-through
    ]));
    expect(rows[20].liquidity).toBeGreaterThan(rows[21].liquidity);
  });
});

describe('rankOpportunities — averaged-data fallback', () => {
  it('falls back to latest when avg5m is absent, empty or partial', () => {
    const absent = byId(rank([{ id: 30, low: 1000, high: 1100, avg1h: avg(1100, 1000, 500, 500) }]))[30];
    const empty = byId(rank([{ id: 30, low: 1000, high: 1100, avg5m: {}, avg1h: avg(1100, 1000, 500, 500) }]))[30];
    const partial = byId(rank([{ id: 30, low: 1000, high: 1100, avg5m: { avgLowPrice: 1000 }, avg1h: avg(1100, 1000, 500, 500) }]))[30];
    // Base scenario is anchored on the raw latest low/high in every case.
    for (const row of [absent, empty, partial]) {
      expect(row.scenarios.base.netPerUnit).toBe(scenarioProfit(1000, 1100));
    }
  });

  it('never treats a missing average as a price of 0', () => {
    // avgHighPrice missing must NOT drag the conservative sell to ~0.
    const row = byId(rank([{ id: 31, low: 1000, high: 1100, avg5m: { avgLowPrice: 1000 }, avg1h: avg(1100, 1000, 500, 500) }]))[31];
    expect(row.sell).toBeGreaterThan(1000);
    expect(row.netPerUnit).toBeGreaterThan(0);
  });
});

describe('rankOpportunities — conservatism / adverse movement', () => {
  it('uses the lower 5m average when the latest high is an outlier, so conservative net < base net', () => {
    const row = byId(rank([{ id: 40, low: 1000, high: 1400, avg5m: avg(1100, 1000, 0, 0), avg1h: avg(1200, 1000, 500, 500) }]))[40];
    expect(row.scenarios.conservative.netPerUnit).toBeLessThan(row.scenarios.base.netPerUnit);
    // Reported headline net is the conservative one.
    expect(row.netPerUnit).toBe(row.scenarios.conservative.netPerUnit);
    expect(row.caveats.some((c) => /average/.test(c))).toBe(true);
  });

  it('compares the latest prices with the averages, and not with its own careful prices', () => {
    // Tax takes most of the spread, so the careful prices alone take half of the profit. The averages say the same as the latest.
    const same = { id: 42, name: 'Dear', low: 100_000, high: 102_500, limit: 70, avg5m: avg(102_500, 100_000, 50, 50), avg1h: avg(102_500, 100_000, 600, 600) };
    for (const riskTolerance of ['low', 'medium', 'high']) {
      const row = byId(rank([same], { riskTolerance }))[42];
      expect(row.gap).toBe(0);
      expect(row.profitConfidence.factors).toContainEqual({ good: true, text: 'The latest price and the 5-minute average agree' });
    }
    expect(byId(rank([{ ...same, avg5m: avg(102_250, 100_000, 50, 50) }], { riskTolerance: 'high' }))[42].gap).toBeCloseTo(0.55, 1);
  });

  it('does not say that they agree where there is no profit to compare', () => {
    const jumped = { id: 43, name: 'Jumped', low: 12_000, high: 12_100, limit: 70, avg5m: avg(10_100, 10_000, 50, 50), avg1h: avg(10_100, 10_000, 600, 600) };
    const row = describeItem(43, { ...inputs([jumped]), prefs: prefs() });
    expect(row.profitConfidence.factors.map(({ text }) => text).join(' ')).not.toMatch(/agree|leaves less than half/);
  });

  it('applies a larger haircut for low risk tolerance than for high', () => {
    const spec = { id: 41, low: 1000, high: 2000, avg1h: avg(2000, 1000, 500, 500) };
    const low = byId(rank([spec], { riskTolerance: 'low' }))[41];
    const high = byId(rank([spec], { riskTolerance: 'high' }))[41];
    expect(low.netPerUnit).toBeLessThan(high.netPerUnit);
  });
});

describe('rankOpportunities — units per cycle', () => {
  it('bounds units by the GE buy limit and flags it', () => {
    const row = byId(rank([{ id: 50, low: 1000, high: 1100, limit: 2, avg1h: avg(1100, 1000, 500, 500) }], { budget: 100_000_000 }))[50];
    expect(row.unitsPerCycle).toBe(2);
    expect(row.caveats.some((c) => /buy limit/.test(c))).toBe(true);
  });

  it('bounds units by the budget when the buy limit is 0/missing', () => {
    // buy ~= 1000, budget 5000 -> at most 5 units, limit absent.
    const row = byId(rank([{ id: 51, low: 1000, high: 1100, avg1h: avg(1100, 1000, 500, 500) }], { budget: 5000 }))[51];
    expect(row.unitsPerCycle).toBeLessThanOrEqual(5);
    expect(row.unitsPerCycle).toBeGreaterThanOrEqual(1);
  });

  it('bounds units by maxPerItem', () => {
    const row = byId(rank([{ id: 52, low: 1000, high: 1100, limit: 1000, avg1h: avg(1100, 1000, 500, 500) }], { budget: 100_000_000, maxPerItem: 3 }))[52];
    expect(row.unitsPerCycle).toBe(3);
  });

  it('drops an item that cannot afford even one unit', () => {
    const result = rank([{ id: 53, low: 1_000_000, high: 1_100_000, avg1h: avg(1_100_000, 1_000_000, 500, 500) }], { budget: 500_000 });
    expect(ids(result)).toEqual([]);
  });
});

describe('rankOpportunities — tax', () => {
  it('nets with netSell(sell) - buy, never sell - buy', () => {
    const buy = 1000;
    const sell = 1100;
    const row = byId(rank([{ id: 60, low: buy, high: sell, avg1h: avg(sell, buy, 500, 500) }]))[60];
    // Base scenario uses raw latest; it must equal the ge.js arithmetic exactly.
    expect(row.scenarios.base.netPerUnit).toBe(netSell(sell) - buy);
    expect(row.scenarios.base.netPerUnit).not.toBe(sell - buy);
    expect(row.tax).toBe(row.sell - netSell(row.sell));
  });

  it('respects the tax-free-below-50 boundary', () => {
    // sell 49 is tax-free; sell 50 pays 1 gp. Verified against ge.js directly.
    expect(netSell(49)).toBe(49);
    expect(netSell(50)).toBe(49);
  });

  it('respects the 5,000,000 tax cap on a whale sell', () => {
    expect(netSell(250_000_000)).toBe(245_000_000);
    expect(netSell(1_000_000_000)).toBe(995_000_000);
  });

  it('drops an item whose positive spread vanishes after tax', () => {
    // Gross spread is +1, but netSell(101) - 100 = -1, so minProfit 0 drops it.
    expect(scenarioProfit(100, 101)).toBe(-1);
    const result = rank([{ id: 61, low: 100, high: 101, avg1h: avg(101, 100, 500, 500) }], { minProfit: 0 });
    expect(ids(result)).toEqual([]);
  });
});

describe('rankOpportunities — pref gates', () => {
  const ok = { id: 70, low: 1000, high: 1200, avg1h: avg(1200, 1000, 500, 500) };

  it('drops items below minProfit', () => {
    expect(ids(rank([ok], { minProfit: 1_000_000 }))).toEqual([]);
    expect(ids(rank([ok], { minProfit: 1 }))).toEqual([70]);
  });

  it('drops items below minRoi', () => {
    expect(ids(rank([ok], { minRoi: 10 }))).toEqual([]);
    expect(ids(rank([ok], { minRoi: 0 }))).toEqual([70]);
  });

  it('drops items below minVolume on the bottleneck side', () => {
    const thin = { id: 71, low: 1000, high: 1200, avg1h: avg(1200, 1000, 500, 5) };
    expect(ids(rank([thin], { minVolume: 100 }))).toEqual([]);
    expect(ids(rank([thin], { minVolume: 5 }))).toEqual([71]);
  });

  it('drops an item with no usable both-side price', () => {
    expect(ids(rank([{ id: 72, high: 1100, low: null, avg1h: avg(1100, 1000, 500, 500) }]))).toEqual([]);
    expect(ids(rank([{ id: 73, latest: false, avg1h: avg(1100, 1000, 500, 500) }]))).toEqual([]);
  });
});

describe('rankOpportunities — watchlist', () => {
  it('marks watched items', () => {
    const watchlist = [{ id: 1, addedAt: 1 }];
    const rows = byId(rank([liquid(), { id: 2, low: 1000, high: 1100, avg1h: avg(1100, 1000, 500, 500) }], {}, { watchlist }));
    expect(rows[1].watched).toBe(true);
    expect(rows[2].watched).toBe(false);
  });

  it('tolerates an absent watchlist', () => {
    expect(byId(rank([liquid()]))[1].watched).toBe(false);
  });
});

describe('rankOpportunities — determinism and overflow', () => {
  it('is stable across runs and breaks ties by id ascending', () => {
    const items = [
      { id: 200, low: 1000, high: 1100, avg1h: avg(1100, 1000, 500, 500) },
      { id: 100, low: 1000, high: 1100, avg1h: avg(1100, 1000, 500, 500) }, // identical -> tie
    ];
    const a = rankOpportunities({ ...inputs(items), prefs: prefs() });
    const b = rankOpportunities({ ...inputs(items), prefs: prefs() });
    expect(ids(a)).toEqual(ids(b));
    expect(ids(a)).toEqual([100, 200]); // tie broken by id asc
    expect(a).toEqual(b);
  });

  it('handles prices above 2^31 without overflow', () => {
    const buy = 2_000_000_000;
    const sell = 2_100_000_000;
    const row = byId(rank([{ id: 300, low: buy, high: sell, avg1h: avg(sell, buy, 500, 500) }], { budget: 1e13 }))[300];
    expect(Number.isFinite(row.score)).toBe(true);
    expect(row.score).toBeGreaterThan(0);
    expect(row.netPerUnit).toBe(row.scenarios.conservative.netPerUnit);
    expect(Number.isFinite(row.scenarioProfitPerCycle)).toBe(true);
    expect(row.unitsPerCycle).toBeGreaterThanOrEqual(1);
  });

  it('never emits NaN in a score or a non-finite roi', () => {
    const result = rank([
      liquid(),
      { id: 2, low: 1000, high: 5000, avg1h: avg(5000, 1000, 1, 1) },
      { id: 3, low: 1000, high: 1100, avg1h: avg(1100, 1000, 300, 300), highAgeMs: 45 * MINUTE, lowAgeMs: 45 * MINUTE },
    ]);
    for (const row of result.rows) {
      expect(Number.isFinite(row.score)).toBe(true);
      expect(Number.isFinite(row.roi)).toBe(true);
      expect(Number.isFinite(row.liquidity)).toBe(true);
    }
  });
});

// No hourly answer at all (it has not arrived, or could not be fetched) says nothing of any item. An
// item that is missing from an answer did not trade in that hour.
describe('without the hourly figures', () => {
  const item = { id: 80, low: 1000, high: 1200, avg5m: avg(1200, 1000, 500, 500), avg1h: avg(1200, 1000, 500, 500) };
  const without = (over) => rank([item], over, { avg1h: undefined });

  it('knows no volume, and claims none', () => {
    const [row] = without().rows;
    expect(row).toMatchObject({ volumeHigh: null, volumeLow: null, confidence: 'low', score: 0 });
    expect(row.reasons.join()).not.toMatch(/bought|sold/);
    expect(row.caveats.join()).not.toMatch(/thin/);
    expect(row.caveats).toContain('hourly volume unknown');
  });

  it('lets no item through a volume filter it cannot be held to', () => {
    expect(without({ minVolume: 1 }).rows).toEqual([]);
    expect(without({ minVolume: 0 }).rows).toHaveLength(1);
  });

  it('knows no volume of an item whose own counts are missing either', () => {
    const [row] = rank([item], {}, { avg1h: { 80: avg(1200, 1000, null, 500) } }).rows;
    expect(row).toMatchObject({ volumeHigh: null, volumeLow: null, confidence: 'low' });
    expect(row.caveats).toContain('hourly volume unknown');
  });

  it('counts an item the answer leaves out as not traded', () => {
    const [row] = rank([item], {}, { avg1h: {} }).rows;
    expect(row).toMatchObject({ volumeHigh: 0, volumeLow: 0 });
    expect(row.caveats.join()).toMatch(/thin sell side/);
  });
});

// The 5-minute averages as a whole can be current while an item has none, or one for only one side: it
// did not trade on the other in those five minutes. The price of such a side is that of its last trade,
// held to nothing.
describe('an item without its own 5-minute average', () => {
  const both = avg(1200, 1000, 500, 500);
  const item = { id: 90, low: 1000, high: 1200, avg1h: avg(1200, 1000, 5000, 5000) };
  const rowWith = (avg5m) => byId(rank([{ ...item, avg5m }]))[90];

  it('can be a flip of medium confidence with both averages, and never above low without', () => {
    expect(rowWith(both).confidence).toBe('medium');
    for (const missing of [undefined, {}, avg(1200, null, 500, 0), avg(null, 1000, 0, 500)]) {
      expect(rowWith(missing).confidence).toBe('low');
    }
  });

  it('says which price could not be checked', () => {
    const said = (avg5m) => rowWith(avg5m).caveats.filter((caveat) => /no recent 5-min average/.test(caveat));
    expect(said(both)).toEqual([]);
    expect(said(undefined)).toEqual(['no recent 5-min average to check the prices against']);
    expect(said(avg(null, 1000, 0, 500))).toEqual(['no recent 5-min average to check the sell price against']);
    expect(said(avg(1200, null, 500, 0))).toEqual(['no recent 5-min average to check the buy price against']);
    // Ahead of the other things to be wary of.
    const thin = { ...item, limit: 2, highAgeMs: 30 * MINUTE, avg1h: avg(1200, 1000, 2, 2) };
    for (const extra of [{}, { avg1h: undefined }]) {
      const { caveats } = byId(rank([thin], {}, extra))[90];
      expect(caveats.length).toBeGreaterThan(2);
      expect(caveats[0]).toMatch(/^no recent 5-min average/);
    }
  });

  it('is listed after every item that has both, however well it scores', () => {
    const items = [
      { ...item, id: 91, avg5m: avg(null, 1000, 0, 500) },
      { ...item, id: 92, high: 1300 },
      { id: 93, low: 1000, high: 1100, avg5m: avg(1100, 1000, 1, 1), avg1h: avg(1100, 1000, 2, 2) },
      { ...item, id: 94, avg5m: both },
    ];
    const result = rank(items);
    const rows = byId(result);
    // Among those with both, and among those without, the score decides as ever.
    expect(ids(result)).toEqual([94, 93, 92, 91]);
    expect(rows[91].score).toBeGreaterThan(rows[93].score);
    expect(rows[92].score).toBeGreaterThan(rows[91].score);
    expect(result.rows.map((row) => row.averaged)).toEqual([true, true, false, false]);
  });

  it('keeps the prices and the score it had: they are doubted, not made up', () => {
    const without = rowWith(undefined);
    const held = rowWith(both);
    for (const field of ['buy', 'sell', 'netPerUnit', 'scenarioProfitPerCycle', 'score']) expect(without[field]).toBe(held[field]);
  });

  it('is told by what a price is, not by an entry being there', () => {
    expect(rowWith(avg(0, 1000, 5, 5))).toMatchObject({ averaged: false, confidence: 'low' });
    expect(rowWith(avg(1200, 1000, null, null))).toMatchObject({ averaged: true, confidence: 'medium' });
  });
});

// What can realistically be traded, beside what a full buy limit would give.
describe('the realistic size of a trade', () => {
  const item = (over = {}) => ({ id: 1, low: 1000, high: 1200, limit: 10_000, avg5m: avg(1200, 1000, 90, 90), avg1h: avg(1200, 1000, 1200, 1200), ...over });
  const rowFor = (over, wanted, extra) => rank([item(over)], wanted, extra).rows[0];

  it('is what the volumes of both sides fill, with the money and the time it takes', () => {
    const row = rowFor();
    expect(row.quantity).toBe(360);
    expect(row.unitsPerCycle).toBe(10_000);
    expect(row.capital).toBe(360 * row.buy);
    expect(row.potentialProfit).toBe(360 * row.netPerUnit);
    expect(row.hours).toEqual({ buy: 3, sell: 3 });
  });

  it('is half as much where the profit is 1 gp, and says why', () => {
    const row = rowFor({ low: 5, high: 6, avg5m: avg(6, 5, 90, 90), avg1h: avg(6, 5, 1200, 1200) });
    expect(row).toMatchObject({ netPerUnit: 1, quantity: 180, hours: { buy: 3, sell: 3 } });
    expect(row.fillConfidence.factors.map(({ text }) => text).join()).toMatch(/only 1 gp/);
    expect(rowFor().fillConfidence.factors.map(({ text }) => text).join()).not.toMatch(/only 1 gp/);
  });

  it('is not known without volumes, and 0 for an item that trades too rarely', () => {
    expect(rowFor({}, {}, { avg1h: undefined })).toMatchObject({ quantity: null, capital: null, potentialProfit: null, score: 0 });
    const rare = rowFor({ avg1h: avg(1200, 1000, 3, 3) });
    expect(rare).toMatchObject({ quantity: 0, score: 0, fillConfidence: { level: 'low' } });
    expect(rare.caveats.join()).toMatch(/trades too rarely/);
  });

  it('counts what the player has already bought of the buy limit', () => {
    const used = { 1: { quantity: 9_950, resetsAt: NOW + MINUTE } };
    expect(rowFor({}, {}, { limitUsed: used })).toMatchObject({ limitLeft: 50, quantity: 50, geLimit: 10_000 });
    expect(rowFor({}, {}, { limitUsed: { 1: { quantity: 12_000, resetsAt: NOW } } })).toMatchObject({ limitLeft: 0, quantity: 0 });
    expect(rowFor({ limit: null }, {}, { limitUsed: used }).limitLeft).toBeNull();
  });
});

describe('the order of the list', () => {
  const base = { low: 1000, high: 1200, limit: 100_000, avg5m: avg(1200, 1000, 90, 90) };

  it('goes by what can be earned with the realistic size, not by a full buy limit', () => {
    const result = rank([
      { ...base, id: 1, avg1h: avg(1200, 1000, 60, 60) }, // a wide margin on few trades
      { ...base, id: 2, high: 1100, avg5m: avg(1100, 1000, 90, 90), avg1h: avg(1100, 1000, 6000, 6000) },
    ]);
    const rows = byId(result);
    expect(rows[1].scenarioProfitPerCycle).toBeGreaterThan(rows[2].scenarioProfitPerCycle);
    expect(ids(result)).toEqual([2, 1]);
  });

  it('puts a margin the last hour does not show behind one it does', () => {
    const result = rank([
      { ...base, id: 1, avg1h: avg(1020, 1000, 1200, 1200) },
      { ...base, id: 2, avg1h: avg(1200, 1000, 300, 300) },
    ]);
    expect(ids(result)).toEqual([2, 1]);
    expect(byId(result)[1]).toMatchObject({ score: 0, profitConfidence: { level: 'low' } });
  });

  // Fire rune on 30 December 2026: 5 and 6 gp, sold for 5.64 on average. An average between two prices says that both were
  // paid, and it was never looked at, though it was among the best trades there were.
  it('does not take an average less than 1 gp away for another price', () => {
    const cheap = (low, high) => rank([{ id: 1, low: 5, high: 6, limit: 50_000, avg5m: avg(6, 5, 90_000, 90_000), avg1h: avg(high, low, 1_200_000, 1_200_000) }]).rows[0];
    const same = cheap(5, 6);
    expect(same.score).toBeGreaterThan(0);
    for (const [low, high] of [[4.77, 5.64], [5.3, 6.2], [5.9, 5.1]]) {
      expect(cheap(low, high).score, `${low} and ${high}`).toBe(same.score);
      expect(cheap(low, high).profitConfidence.factors).toEqual(same.profitConfidence.factors);
    }
    for (const [low, high] of [[5, 5], [6, 7], [6.5, 6], [4, 4.9]]) expect(cheap(low, high).score, `${low} and ${high}`).toBe(0);
  });

  it('charges for tied-up money, so a thin return on a large sum ranks behind a small good one', () => {
    const result = rank([
      { ...base, id: 1, low: 100_000_000, high: 102_150_000, limit: 8, avg5m: avg(102_150_000, 100_000_000, 9, 9), avg1h: avg(102_150_000, 100_000_000, 300, 300) },
      { ...base, id: 2, avg1h: avg(1200, 1000, 1200, 1200) },
    ], { budget: 1e9, riskTolerance: 'high' });
    const rows = byId(result);
    expect(rows[1].potentialProfit).toBeGreaterThan(0);
    expect(rows[1].score).toBe(0);
    expect(ids(result)).toEqual([2, 1]);
  });
});

describe('the tax of an item that has none', () => {
  it('is 0 in the prices, the profit and the return', () => {
    const lobster = { id: 379, low: 100, high: 130, avg5m: avg(130, 100, 50, 50), avg1h: avg(130, 100, 5000, 5000) };
    const row = rank([lobster, { ...lobster, id: 380 }]).rows;
    const [free, taxed] = [379, 380].map((id) => row.find((each) => each.id === id));
    expect(free).toMatchObject({ exempt: true, tax: 0, netPerUnit: free.sell - free.buy });
    expect(taxed).toMatchObject({ exempt: false, tax: 2 });
    expect(free.roi).toBeGreaterThan(taxed.roi);
  });
});

// Two labels: whether there is a profit in it, and whether it can be bought and sold. From the lists of
// all items alone neither can be high: the item's own last week has not been looked at.
describe('the two confidence labels of a row', () => {
  const good = { id: 1, low: 1000, high: 1200, limit: 10_000, avg5m: avg(1200, 1000, 90, 90), avg1h: avg(1200, 1000, 1200, 1200) };
  const labels = (over = {}, wanted, extra) => {
    const { profitConfidence, fillConfidence, confidence } = rank([{ ...good, ...over }], wanted, extra).rows[0];
    return { profit: profitConfidence.level, fill: fillConfidence.level, both: confidence, said: [...profitConfidence.factors, ...fillConfidence.factors] };
  };
  const bad = ({ said }) => said.filter((factor) => !factor.good).map((factor) => factor.text).join(' | ');

  it('are medium at best, and say what was not checked', () => {
    const result = labels();
    expect(result).toMatchObject({ profit: 'medium', fill: 'medium', both: 'medium' });
    expect(bad(result)).toMatch(/last week has not been checked/);
  });

  it('say apart what is wrong with the price and what is wrong with the trade', () => {
    const old = labels({ highAgeMs: 45 * MINUTE, lowAgeMs: 45 * MINUTE });
    expect(old).toMatchObject({ profit: 'low', fill: 'medium', both: 'low' });
    expect(bad(old)).toMatch(/45 min/);
    const thin = labels({ avg1h: avg(1200, 1000, 12, 1200) });
    expect(thin).toMatchObject({ profit: 'medium', fill: 'low', both: 'low' });
  });

  it('name a one-sided market and a buy limit nobody knows', () => {
    expect(bad(labels({ avg1h: avg(1200, 1000, 200, 5000) }))).toMatch(/25 times as many/);
    expect(bad(labels({ limit: null }))).toMatch(/buy limit is not known/);
  });

  it('fall when the 5-minute averages leave little of the margin of the latest price', () => {
    const result = labels({ high: 1600 });
    expect(result.profit).toBe('low');
    expect(bad(result)).toMatch(/5-minute average/);
  });
});

describe('an item that cannot be sold on', () => {
  it('is no flip: a bond that is bought cannot be sold again without a fee', () => {
    const bond = { id: 13190, low: 10_000_000, high: 11_000_000, limit: 100, avg5m: avg(11_000_000, 10_000_000, 50, 50), avg1h: avg(11_000_000, 10_000_000, 600, 600) };
    expect(rank([bond]).rows).toEqual([]);
    expect(describeItem(13190, { ...inputs([bond]), prefs: prefs() })).toBeNull();
  });
});

describe('describeItem', () => {
  const given = (spec, over) => ({ ...inputs([spec]), prefs: prefs(over) });

  it('gives the row of the list', () => {
    const spec = liquid({ limit: 100, avg5m: avg(1100, 1000, 60, 60) });
    expect(describeItem(1, given(spec))).toEqual(rank([spec]).rows[0]);
  });

  it('gives one for an item without a profit, or that the filters hide', () => {
    expect(describeItem(1, given(liquid({ high: 1001 })))).toMatchObject({ id: 1, score: 0 });
    expect(describeItem(1, given(liquid(), { minProfit: 1e9 }))).toMatchObject({ id: 1 });
  });

  it('gives null for an item without prices, and for one there is none of', () => {
    expect(describeItem(1, given(liquid({ high: null })))).toBeNull();
    for (const id of [2, 'constructor', undefined]) expect(describeItem(id, given(liquid()))).toBeNull();
  });
});

describe('a buy limit that is used up', () => {
  it('is said as that, not as an item that trades too rarely', () => {
    const spec = { id: 1, low: 1000, high: 1200, limit: 100, avg5m: avg(1200, 1000, 90, 90), avg1h: avg(1200, 1000, 1200, 1200) };
    const row = rank([spec], {}, { limitUsed: { 1: { quantity: 100 } } }).rows[0];
    const said = [...row.caveats, ...row.fillConfidence.factors.map(({ text }) => text)].join(' | ');
    expect(said).toMatch(/used up/);
    expect(said).not.toMatch(/too rarely/);
  });
});
