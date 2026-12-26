import { describe, expect, it } from 'vitest';
import { timeOfDay } from '../../../src/shared/portfolio/days.js';
import { FLAT, changeOf, combineHours, lookbackFor, moveOf, percentOf, priceNear, saleOf } from '../../../src/shared/portfolio/trend.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const averaged = (avgHighPrice, highPriceVolume, avgLowPrice, lowPriceVolume) => ({ avgHighPrice, highPriceVolume, avgLowPrice, lowPriceVolume });

describe('changeOf', () => {
  it('gives the gp, the share of what it was, and which way it went', () => {
    expect(changeOf(50_000_000, 62_000_000)).toEqual({ gp: 12_000_000, share: 0.24, tone: 'up' });
    expect(changeOf(2_000_000, 1_500_000)).toEqual({ gp: -500_000, share: -0.25, tone: 'down' });
  });

  it('calls it up or down from one percent either way, and flat in between', () => {
    expect(FLAT).toBe(0.01);
    expect([1010, 1009, 1000, 991, 990].map((after) => changeOf(1000, after).tone)).toEqual(['up', 'flat', 'flat', 'flat', 'down']);
  });

  it('is unknown where either is unknown or there was nothing to change from', () => {
    for (const [before, after] of [[null, 100], [100, null], [undefined, 100], [0, 100], [NaN, 100]]) expect(changeOf(before, after)).toBeNull();
  });
});

describe('moveOf', () => {
  it('compares the middle of both sides where both are known then and now', () => {
    expect(moveOf({ high: 110, low: 90 }, { high: 123, low: 97 })).toEqual({ gp: 10, share: 0.1, tone: 'up' });
    expect(moveOf({ high: 10_000_000, low: 9_000_000 }, { high: 8_000_000, low: 7_200_000 })).toEqual({ gp: -1_900_000, share: -0.2, tone: 'down' });
  });

  it('compares one side with the same side where the other is not known then', () => {
    // The high side stood still: that the low side is 600K under it is the spread, and no fall.
    expect(moveOf({ high: 10_000_000, low: null }, { high: 10_000_000, low: 9_400_000 })).toEqual({ gp: 0, share: 0, tone: 'flat' });
    expect(moveOf({ high: null, low: 9_400_000 }, { high: 10_000_000, low: 9_400_000 })).toEqual({ gp: 0, share: 0, tone: 'flat' });
    expect(moveOf({ high: 10_000_000, low: null }, { high: 12_000_000, low: 6_000_000 })).toEqual({ gp: 2_000_000, share: 0.2, tone: 'up' });
  });

  it('does the same where a side is not known now', () => {
    expect(moveOf({ high: 10_000_000, low: 5_000_000 }, { high: 9_000_000, low: null })).toEqual({ gp: -1_000_000, share: -0.1, tone: 'down' });
  });

  it('is unknown where they have no side in common', () => {
    expect(moveOf({ high: 100, low: null }, { high: null, low: 90 })).toBeNull();
    for (const [then, now] of [[undefined, { high: 100, low: 90 }], [{ high: 100, low: 90 }, undefined], [null, null], [{ high: 0, low: null }, { high: 100, low: 90 }]]) expect(moveOf(then, now)).toBeNull();
  });

  it('takes the past hours as they were combined', () => {
    const past = combineHours([{ 7: averaged(10_000_000, 2, null, 0) }, {}]);
    expect(moveOf(past[7], { high: 10_000_000, low: 6_900_000 }).tone).toBe('flat');
    expect(moveOf(past[8], { high: 10_000_000, low: 6_900_000 })).toBeNull();
  });
});

describe('percentOf', () => {
  it('reads a share to one decimal, whichever way it went', () => {
    expect([0.15, -0.15, 1.5, 0.1234, 0.004].map(percentOf)).toEqual(['15%', '15%', '150%', '12.3%', '0.4%']);
  });
});

describe('combineHours', () => {
  it('weighs the price of each side by how many traded in the hour', () => {
    // high: (100 x 1 + 200 x 3) / 4. low: (90 x 3 + 50 x 1) / 4.
    expect(combineHours([{ 4151: averaged(100, 1, 90, 3) }, { 4151: averaged(200, 3, 50, 1) }])).toEqual({ 4151: { high: 175, low: 80 } });
  });

  it('goes by the hours in which a side traded', () => {
    expect(combineHours([{ 1: averaged(100, 5, null, 0) }, { 1: averaged(null, 0, 80, 2) }, {}])).toEqual({ 1: { high: 100, low: 80 } });
    expect(combineHours([{ 1: averaged(100, 5, null, 0) }])).toEqual({ 1: { high: 100, low: null } });
  });

  it('leaves out an item that did not trade', () => {
    expect(combineHours([{ 1: averaged(100, 5, 90, 5) }, {}])).not.toHaveProperty('2');
    expect(combineHours([{ 1: averaged(null, 0, null, 0) }])).toEqual({});
    expect(combineHours([])).toEqual({});
  });

  it('counts a price that comes without its number of trades as one trade', () => {
    expect(combineHours([{ 1: averaged(100, null, 90, 1) }, { 1: averaged(200, 3, 90, 1) }])).toEqual({ 1: { high: 175, low: 90 } });
  });
});

describe('priceNear', () => {
  // Points carry seconds, as parseTimeseries() gives them.
  const point = (day, high, low, part = 'noon') => ({ timestamp: timeOfDay(day, part) / 1000, ...averaged(high, 1, low, 1) });

  it('gives what each side was at on that day', () => {
    const points = [point('2026-12-09', 500, 400), point('2026-12-10', 110, 90), point('2026-12-11', 700, 600)];
    expect(priceNear(points, '2026-12-10')).toEqual({ high: 110, low: 90 });
  });

  it('takes all the points of the day together', () => {
    expect(priceNear([point('2026-12-10', 110, 90, 'start'), point('2026-12-10', 210, 190)], '2026-12-10')).toEqual({ high: 160, low: 140 });
  });

  it('leaves the side that did not trade then unknown, so that it is not compared', () => {
    const then = priceNear([point('2026-12-10', 110, null)], '2026-12-10');
    expect(then).toEqual({ high: 110, low: null });
    expect(moveOf(then, { high: 110, low: 90 }).tone).toBe('flat');
  });

  it('takes the nearest day with a price, two days off at most', () => {
    const points = [point('2026-12-07', 900, 900), point('2026-12-09', null, null), point('2026-12-12', 110, 90)];
    expect(priceNear(points, '2026-12-10')).toEqual({ high: 110, low: 90 });
    expect(priceNear(points, '2026-12-14')).toEqual({ high: 110, low: 90 });
    expect(priceNear(points, '2026-12-15')).toBeNull();
    expect(priceNear(points, '2026-12-15', { within: 3 })).toEqual({ high: 110, low: 90 });
  });

  it('takes the day before and the day after together where both are as near', () => {
    expect(priceNear([point('2026-12-09', 100, 100), point('2026-12-11', 200, 200)], '2026-12-10')).toEqual({ high: 150, low: 150 });
  });

  it('is unknown without points', () => {
    expect(priceNear([], '2026-12-10')).toBeNull();
  });
});

describe('lookbackFor', () => {
  it('is the shortest period that has the day in it', () => {
    expect(lookbackFor('2026-12-26', '2026-12-26')).toBe('30d');
    expect(lookbackFor('2026-11-27', '2026-12-26')).toBe('30d'); // 29 days
    expect(lookbackFor('2026-11-26', '2026-12-26')).toBe('6m'); // 30 days
    expect(lookbackFor('2026-06-29', '2026-12-26')).toBe('6m'); // 180 days
    expect(lookbackFor('2026-06-28', '2026-12-26')).toBe('1y'); // 181 days
  });

  it('is a year for anything longer ago, and 30 days where no day is known', () => {
    expect(lookbackFor('2019-01-01', '2026-12-26')).toBe('1y');
    expect(lookbackFor(null, '2026-12-26')).toBe('30d');
  });
});

describe('saleOf', () => {
  const price = (over) => ({ high: 10_400_000, low: 10_000_000, highTime: NOW / 1000 - 60, lowTime: NOW / 1000 - 3600, ...over });

  it('is what one brings at the last instant-sell price, after tax, and what buying it back costs', () => {
    expect(saleOf(price(), { itemId: 4151, now: NOW })).toEqual({
      sell: 10_000_000, tax: 200_000, net: 9_800_000, buyBack: 10_400_000, loss: 600_000 / 10_400_000, ageMs: 3_600_000,
    });
  });

  it('takes no more than 5M of tax from one item, and none from an exempt one', () => {
    expect(saleOf(price({ low: 400_000_000, high: 410_000_000 }), { itemId: 20997, now: NOW })).toMatchObject({ tax: 5_000_000, net: 395_000_000 });
    expect(saleOf(price({ low: 1000, high: 1100 }), { itemId: 2552, now: NOW })).toMatchObject({ tax: 0, net: 1000 });
  });

  it('is unknown where nobody has sold at once', () => {
    expect(saleOf(price({ low: null, lowTime: null }), { itemId: 4151, now: NOW })).toBeNull();
    expect(saleOf(undefined, { itemId: 4151, now: NOW })).toBeNull();
  });

  it('leaves unknown what buying back costs, and how old the sale is, where the prices do not say', () => {
    expect(saleOf(price({ high: null }), { itemId: 4151, now: NOW })).toMatchObject({ net: 9_800_000, buyBack: null, loss: null });
    expect(saleOf({ high: 10_400_000, low: 10_000_000 }, { itemId: 4151, now: NOW + DAY_MS })).toMatchObject({ net: 9_800_000, ageMs: null });
  });
});
