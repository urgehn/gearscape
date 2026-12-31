import { describe, expect, it } from 'vitest';
import { checkTrade } from '../../../src/shared/trading/check.js';
import { netSell } from '../../../src/shared/ge.js';
import { rankOpportunities } from '../../../src/shared/trading/signals.js';
import { MINUTE, NOW, avg, inputs, prefs, week } from './data.js';

const LOW = 1000;
const HIGH = 1100;
const DAY = 24;
const spec = (over = {}) => ({ id: 1, name: 'Steady', low: LOW, high: HIGH, limit: 10_000, avg5m: avg(HIGH, LOW, 100, 100), avg1h: avg(HIGH, LOW, 1200, 1200), ...over });
const rowOf = (over, wanted) => rankOpportunities({ ...inputs([spec(over)]), prefs: prefs(wanted) }).rows[0];
const steady = () => week(() => avg(HIGH, LOW, 1200, 1200));
const check = (points, { row = rowOf(), ...rest } = {}) => checkTrade({ row, points, now: NOW, budget: 100_000_000, risk: 'medium', ...rest });

describe('checkTrade on a market that stands still', () => {
  const result = check(steady());

  it('plans at the prices of the last day, less the caution the player set', () => {
    // 5% of the 100 between the prices, half on each side.
    expect(result).toMatchObject({ buy: 1002, sell: 1098, netPerUnit: netSell(1098) - 1002 });
    expect(check(steady(), { risk: 'low' }).netPerUnit).toBeLessThan(result.netPerUnit);
  });

  it('sizes the trade to what one player can buy and sell in half a working day', () => {
    // 1,200 an hour on each side: 10% of it, one after the other, is 60 an hour for 6 hours.
    expect(result.quantity).toBe(360);
    expect(result.capital).toBe(360 * result.buy);
    expect(result.volumePerHour).toEqual({ low: 1200, high: 1200 });
  });

  it('wins every try and keeps the whole plan', () => {
    expect(result).toMatchObject({ tries: 67, acted: 67, wins: 67, kept: 1, filled: 1, soldOut: 67, traded: 67 });
    expect(result.expectedProfit).toBe(result.potentialProfit);
    expect(result.potentialProfit).toBe(result.quantity * result.netPerUnit);
  });

  it('gives the time its own tries took', () => {
    expect(result.hours).toEqual({ buy: 3, sell: 3 });
    // Buyers only every fourth hour: it is not sold in the three hours that the volumes alone would say.
    const waits = check(week((i) => avg(HIGH, LOW, i % 4 === 3 ? 4800 : 0, 1200)));
    expect(waits.hours.sell).toBeGreaterThan(1);
    expect(waits.hours.buy).toBe(3);
  });

  it('says what selling everything at once would cost', () => {
    expect(result.atRisk).toBe(result.quantity * (result.buy - netSell(LOW)));
  });
});

describe('checkTrade with offers that wait for their price', () => {
  // Both prices swing by 60 over the day, as those of most items do.
  const swing = (i) => 60 * Math.sin((i / DAY) * 2 * Math.PI);
  const swinging = () => week((i) => avg(1030 + swing(i), 1000 + swing(i), 1200, 1200));

  it('finds the profit of a day in which the prices of any one hour leave none', () => {
    const waited = check(swinging(), { row: rowOf({ low: 1000, high: 1030, avg5m: avg(1030, 1000, 100, 100), avg1h: avg(1030, 1000, 1200, 1200) }, { minProfit: 0 }) });
    expect(netSell(1030) - 1000).toBeLessThan(11);
    expect(waited.buy).toBeLessThan(975);
    expect(waited.sell).toBeGreaterThan(1050);
    expect(waited.netPerUnit).toBeGreaterThan(50);
  });

  it('counts a try that bought nothing as nothing won, and not as a loss', () => {
    const waited = check(swinging());
    expect(waited.acted).toBeLessThan(waited.tries);
    expect(waited.expectedProfit).toBeLessThan(waited.potentialProfit);
  });

  it('is not led by one lucky sale', () => {
    const spiked = check(week((i) => avg(i === 160 ? 3000 : HIGH, LOW, i === 160 ? 5 : 1200, 1200)));
    expect(spiked.sell).toBeLessThanOrEqual(HIGH);
  });
});

describe('checkTrade held to the last week', () => {
  it('expects little of a margin that has only just appeared', () => {
    const widened = check(week((i) => avg(i >= 150 ? 1200 : 1010, LOW, 6000, 6000)));
    expect(widened.netPerUnit).toBeGreaterThan(100);
    expect(widened.kept).toBeLessThan(0.3);
    expect(widened.expectedProfit).toBeLessThan(widened.potentialProfit * 0.3);
  });

  it('never expects more than the plan of now, however good the week was', () => {
    const narrowed = check(week((i) => avg(i >= 140 ? HIGH : 1300, LOW, 1200, 1200)));
    expect(narrowed.expectedProfit).toBeLessThanOrEqual(narrowed.potentialProfit);
  });

  it('counts a loss in full, however much larger it was than the profit of now', () => {
    // 15% higher until three days ago: the tries before the fall bought there and had to sell below.
    const dropped = check(week((i) => (i < 96 ? avg(1190, 1150, 6000, 6000) : avg(1040, LOW, 6000, 6000))));
    expect(dropped.wins).toBeLessThan(dropped.acted);
    expect(dropped.kept).toBeLessThan(dropped.wins / dropped.tries);
  });

  it('counts a sale only where buyers paid the price', () => {
    const dry = check(week((i) => avg(HIGH, LOW, i < 60 || i >= 90 ? 1200 : 0, 1200)));
    expect(dry.soldOut).toBeLessThan(dry.traded);
  });

  it('takes the lower of the last day and the whole week for the volumes', () => {
    expect(check(week((i) => avg(HIGH, LOW, i >= 144 ? 120 : 1200, 1200))).volumePerHour.high).toBe(120);
    expect(check(week((i) => avg(HIGH, LOW, i >= 144 ? 12_000 : 1200, 1200))).volumePerHour.high).toBeLessThan(3000);
  });
});

describe('the trend of checkTrade', () => {
  const now = (low, high) => ({ row: rowOf({ low, high, avg5m: avg(high, low, 100, 100), avg1h: avg(high, low, 1200, 1200) }) });

  it('is none where the price stands', () => {
    expect(check(steady()).trend).toBe(0);
  });

  it('sees a fall of hours, one that has only begun, and one of this moment', () => {
    expect(check(week((i) => (i >= 160 ? avg(900, 800, 1200, 1200) : avg(HIGH, LOW, 1200, 1200))), now(800, 900)).trend).toBeLessThan(-0.15);
    expect(check(week((i) => (i >= 167 ? avg(1000, 900, 1200, 1200) : avg(HIGH, LOW, 1200, 1200))), now(900, 1000)).trend).toBeLessThan(-0.08);
    // No whole hour has it yet: the 5-minute averages do.
    expect(check(steady(), now(900, 1000)).trend).toBeLessThan(-0.08);
  });

  it('sees a fall that goes on slowly for days', () => {
    const slow = (i) => 0.998 ** i;
    expect(check(week((i) => avg(HIGH * slow(i), LOW * slow(i), 1200, 1200)), now(Math.round(LOW * slow(167)), Math.round(HIGH * slow(167)))).trend).toBeLessThanOrEqual(-0.03);
  });

  it('still counts a price that came down during the last day: the day it goes by was another one', () => {
    expect(check(week((i) => (i < 155 ? avg(HIGH, LOW, 1200, 1200) : avg(1045, 940, 1200, 1200))), now(940, 1045)).trend).toBeLessThanOrEqual(-0.03);
  });

  it('is no fall where it is higher than before, nor where less than 1 gp is gone', () => {
    expect(check(week((i) => (i >= 160 ? avg(1150, 1050, 1200, 1200) : avg(HIGH, LOW, 1200, 1200))), now(1050, 1150)).trend).toBeGreaterThanOrEqual(0);
    const rune = (low, high) => ({ row: rowOf({ low, high, avg5m: avg(high, low, 90_000, 90_000), avg1h: avg(high, low, 1_000_000, 1_000_000) }) });
    expect(check(week((i) => avg(6, i < 160 ? 5 : 4.2, 90_000, 90_000)), rune(5, 6)).trend).toBe(0);
    expect(check(week((i) => (i < 160 ? avg(6, 5, 90_000, 90_000) : avg(5, 4, 90_000, 90_000))), rune(4, 5)).trend).toBeLessThan(-0.1);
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
    const tight = check(week(() => avg(6, 5, 1200, 1200)), { row: rowOf({ low: 5, high: 6, avg5m: avg(6, 5, 100, 100), avg1h: avg(6, 5, 1200, 1200) }) });
    expect(tight).toMatchObject({ netPerUnit: 1, share: 0.05, quantity: 180, hours: { buy: 3, sell: 3 }, filled: 1 });
  });

  it('takes no tax for an item that has none', () => {
    expect(check(steady(), { row: rowOf({ id: 379 }) }).netPerUnit).toBe(1098 - 1002);
  });
});

describe('checkTrade without enough to go by', () => {
  it('says nothing of an item that did not trade on both sides in the last three hours', () => {
    expect(check([])).toBeNull();
    expect(check(week((i) => (i < 160 ? avg(HIGH, LOW, 1200, 1200) : null)))).toBeNull();
    expect(check(week((i) => avg(i < 160 ? HIGH : null, LOW, 1200, 1200)))).toBeNull();
  });

  it('has fewer tries for an item with a short history', () => {
    expect(check(week((i) => (i >= 100 ? avg(HIGH, LOW, 1200, 1200) : null))).tries).toBeLessThan(20);
  });

  it('is not moved by points out of order, doubled or from the future', () => {
    const points = steady();
    const mixed = [...points].reverse().concat(points[5], { ...points[5], timestamp: Math.floor(NOW / 1000) + 36_000, avgHighPrice: 9e9 });
    expect(check(mixed)).toEqual(check(points));
  });

  it('reads an old series as old', () => {
    const old = steady().map((point) => ({ ...point, timestamp: point.timestamp - (300 * MINUTE) / 1000 }));
    expect(check(old)).toBeNull();
  });
});
