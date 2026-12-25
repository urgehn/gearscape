import { describe, expect, it } from 'vitest';
import { checkTrade } from '../../../src/shared/trading/check.js';
import { netSell } from '../../../src/shared/ge.js';
import { rankOpportunities } from '../../../src/shared/trading/signals.js';
import { MINUTE, NOW, avg, inputs, prefs, series } from './data.js';

const LOW = 1000;
const HIGH = 1100;
const spec = (over = {}) => ({ id: 1, name: 'Steady', low: LOW, high: HIGH, limit: 10_000, avg5m: avg(HIGH, LOW, 100, 100), avg1h: avg(HIGH, LOW, 1200, 1200), ...over });
const rowOf = (over, wanted) => rankOpportunities({ ...inputs([spec(over)]), prefs: prefs(wanted) }).rows[0];
const steady = () => series(() => avg(HIGH, LOW, 100, 100));
const check = (points, { row = rowOf(), ...rest } = {}) => checkTrade({ row, points, now: NOW, budget: 100_000_000, risk: 'medium', ...rest });

describe('checkTrade on a market that stands still', () => {
  const result = check(steady());

  it('plans at the cautious prices of the row', () => {
    const row = rowOf();
    expect(result).toMatchObject({ buy: row.buy, sell: row.sell, netPerUnit: netSell(row.sell) - row.buy });
  });

  it('sizes the trade by the volumes of the day', () => {
    // 1,200 an hour on each side: 10% of it, one after the other, is 60 an hour for 3 hours.
    expect(result.quantity).toBe(180);
    expect(result.capital).toBe(180 * result.buy);
    expect(result.hours).toEqual({ buy: 1.5, sell: 1.5 });
    expect(result.volumePerHour).toEqual({ low: 1200, high: 1200 });
  });

  it('wins every try and keeps the whole plan', () => {
    expect(result).toMatchObject({ tries: 39, wins: 39, kept: 1, filled: 1, soldOut: 39, traded: 39 });
    expect(result.expectedProfit).toBe(result.potentialProfit);
    expect(result.potentialProfit).toBe(result.quantity * result.netPerUnit);
  });

  it('says what selling everything at once would cost', () => {
    expect(result.atRisk).toBe(result.quantity * (result.buy - netSell(LOW)));
  });
});

describe('checkTrade held to the last 24 hours', () => {
  it('expects little of a margin that was only there now and then', () => {
    // A margin in every sixth point only; the rest of the day both sides trade at the low price.
    const now = check(series((i) => (i % 6 === 0 ? avg(HIGH, LOW, 100, 100) : avg(LOW + 2, LOW, 100, 100))));
    expect(now === null || now.expectedProfit < now.potentialProfit * 0.35).toBe(true);
  });

  it('holds the profit of now to what the tries of the day really made', () => {
    // 40 gp between the prices all day, 200 for the last 75 minutes: a try of the day made a tenth of the plan of now.
    const row = rowOf({ high: 1200, avg5m: avg(1200, LOW, 500, 500), avg1h: avg(1200, LOW, 6000, 6000) });
    const widened = check(series((i) => avg(i >= 273 ? 1200 : 1040, LOW, 500, 500)), { row });
    expect(widened).toMatchObject({ wins: 39, tries: 39 });
    expect(widened.kept).toBeLessThan(0.2);
    expect(widened.expectedProfit).toBeLessThan(widened.potentialProfit * 0.2);
    // One large sale far below the price of the day is no margin either.
    const dumped = check(series((i) => (i === 287 ? avg(1040, 900, 500, 20_000) : avg(1040, LOW, 500, 500))), { row: rowOf({ low: 900, high: 1040, avg5m: avg(1040, 900, 500, 20_000), avg1h: avg(1040, 920, 6000, 25_500) }) });
    expect(dumped.netPerUnit).toBeGreaterThan(80);
    expect(dumped.kept).toBeLessThan(0.35);
    // A day that was better than now is no reason to expect more than the plan of now.
    const narrowed = check(series((i) => avg(i >= 250 ? HIGH : 1200, LOW, 100, 100)));
    expect(narrowed.expectedProfit).toBeLessThanOrEqual(narrowed.potentialProfit);
  });

  it('sees a fall that has only begun, and one that has been there for an hour', () => {
    const at = (price) => ({ row: rowOf({ low: price, high: price + 100, avg5m: avg(price + 100, price, 100, 100), avg1h: avg(price + 100, price, 1200, 1200) }) });
    const crashed = check(series((i) => (i >= 274 ? avg(900, 800, 100, 100) : avg(HIGH, LOW, 100, 100))), at(800));
    expect(crashed.trend).toBeLessThan(-0.15);
    const begun = check(series((i) => (i >= 283 ? avg(1050, 950, 100, 100) : avg(HIGH, LOW, 100, 100))), at(950));
    expect(begun.trend).toBeLessThan(-0.04);
    expect(check(steady()).trend).toBe(0);
    const risen = check(series((i) => (i >= 283 ? avg(1150, 1050, 100, 100) : avg(HIGH, LOW, 100, 100))), at(1050));
    expect(risen.trend).toBeGreaterThanOrEqual(0);
  });

  it('loses the tries before a fall, and expects less for it', () => {
    const falling = check(series((i) => avg(HIGH - i, LOW - i, 100, 100)), { row: rowOf({ low: LOW - 287, high: HIGH - 287, avg5m: avg(HIGH - 287, LOW - 287, 100, 100), avg1h: avg(HIGH - 280, LOW - 280, 1200, 1200) }) });
    expect(falling.kept).toBeLessThan(1);
    expect(falling.trend).toBeLessThan(-0.05);
  });

  it('counts a sale only where buyers paid the price', () => {
    // Ten hours without a buyer: a try that starts just before them buys and cannot sell.
    const dry = check(series((i) => avg(HIGH, LOW, i < 100 || i >= 220 ? 100 : 0, 100)));
    expect(dry.traded).toBeGreaterThan(0);
    expect(dry.soldOut).toBeLessThan(dry.traded);
  });

  it('holds the prices to the middle of the last two hours, not to one lucky trade', () => {
    const row = rowOf({ high: 1500, avg5m: avg(1500, LOW, 100, 100) });
    const spiked = check(series((i) => avg(i === 287 ? 1500 : HIGH, LOW, 100, 100)), { row });
    expect(row.sell).toBeGreaterThan(1400);
    expect(spiked.sell).toBeLessThanOrEqual(HIGH);
  });

  it('takes the lower of the last three hours and the whole day for the volumes', () => {
    const quiet = check(series((i) => avg(HIGH, LOW, i >= 252 ? 10 : 100, 100)));
    expect(quiet.volumePerHour.high).toBe(120);
    const busy = check(series((i) => avg(HIGH, LOW, i >= 252 ? 1000 : 100, 100)));
    expect(busy.volumePerHour.high).toBeLessThan(2600);
  });
});

describe('checkTrade within the player\'s own limits', () => {
  it('never plans past what is left of the buy limit, the budget or the own maximum', () => {
    expect(check(steady(), { limitLeft: 12 }).quantity).toBe(12);
    expect(check(steady(), { budget: 50_500 }).quantity).toBe(50);
    expect(check(steady(), { maxPerItem: 5 }).quantity).toBe(5);
  });

  it('says what the quantity was held back by', () => {
    expect(check(steady()).bound).toBe('market');
    expect(check(steady(), { limitLeft: 12 }).bound).toBe('limit');
    expect(check(steady(), { budget: 50_500 }).bound).toBe('budget');
  });

  it('counts on half as much where the profit is 1 gp, and tries it that way too', () => {
    const tight = check(series(() => avg(6, 5, 100, 100)), { row: rowOf({ low: 5, high: 6, avg5m: avg(6, 5, 100, 100), avg1h: avg(6, 5, 1200, 1200) }) });
    expect(tight).toMatchObject({ netPerUnit: 1, share: 0.05, quantity: 90, hours: { buy: 1.5, sell: 1.5 }, filled: 1 });
  });

  it('takes no tax for an item that has none', () => {
    const row = rowOf({ id: 379 });
    expect(check(steady(), { row }).netPerUnit).toBe(row.sell - row.buy);
  });
});

describe('checkTrade without enough to go by', () => {
  it('says nothing of an item that did not trade on both sides in the last two hours', () => {
    expect(check([])).toBeNull();
    expect(check(series((i) => (i < 200 ? avg(HIGH, LOW, 100, 100) : null)))).toBeNull();
    expect(check(series((i) => avg(i < 200 ? HIGH : null, LOW, 100, 100)))).toBeNull();
  });

  it('has fewer tries for an item with a short history', () => {
    const young = check(series((i) => (i >= 180 ? avg(HIGH, LOW, 100, 100) : null)));
    expect(young.tries).toBeLessThan(15);
  });

  it('is not moved by points out of order, doubled or from the future', () => {
    const points = steady();
    const mixed = [...points].reverse().concat(points[5], { ...points[5], timestamp: Math.floor(NOW / 1000) + 3600, avgHighPrice: 9e9 });
    expect(check(mixed)).toEqual(check(points));
  });

  it('reads an old series as old, not as the last two hours', () => {
    const old = steady().map((point) => ({ ...point, timestamp: point.timestamp - (180 * MINUTE) / 1000 }));
    expect(check(old)).toBeNull();
  });
});
