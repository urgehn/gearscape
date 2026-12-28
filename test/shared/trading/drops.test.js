import { describe, expect, it } from 'vitest';
import { REBOUND_KEPT, describeDrop, dropCandidates, dropOf } from '../../../src/shared/trading/drops.js';
import { describeItem } from '../../../src/shared/trading/signals.js';
import { MINUTE, NOW, avg, inputs, prefs } from './data.js';

const HOUR = 3600;
// A week in steps of an hour, oldest first. at(hoursAgo) → the price in the middle; it trades 2% apart, 200 an hour on each side.
const week = (at, { units = 200 } = {}) => Array.from({ length: 168 }, (_, i) => {
  const ago = 167 - i;
  return { timestamp: Math.floor(NOW / 1000) - ago * HOUR - 60, ...avg(at(ago) * 1.01, at(ago) * 0.99, units, units) };
});
// The price wobbles by 1% from day to day, which is what is usual for it.
const wobble = (ago) => 1_000_000 * (1 + (Math.floor(ago / 12) % 2 === 0 ? 0.005 : -0.005));
const read = (at, over) => dropOf({ points: week(at, over), now: NOW });

describe('dropOf', () => {
  it('sees a fall that goes on, and one that has stood still for hours', () => {
    const going = read((ago) => (ago < 9 ? wobble(ago) * (0.8 + ago * 0.02) : wobble(ago)));
    expect(going).toMatchObject({ state: 'falling' });
    expect(going.fall).toBeGreaterThan(0.12);
    const stopped = read((ago) => (ago < 16 ? 850_000 : wobble(ago)));
    expect(stopped).toMatchObject({ state: 'steady' });
    expect(stopped.fall).toBeCloseTo(0.154, 2);
    expect(stopped.price).toBeCloseTo(850_000, 0);
    expect(stopped.before).toBeCloseTo(1_005_000, -3);
    expect(stopped.volumePerHour).toEqual({ low: 200, high: 200 });
  });

  it('calls a price that has just crashed falling, however still it stood before', () => {
    expect(read((ago) => (ago < 3 ? 800_000 : wobble(ago)))).toMatchObject({ state: 'falling' });
  });

  it('calls one that slips again after a pause falling', () => {
    expect(read((ago) => (ago < 2 ? 820_000 : ago < 20 ? 860_000 : wobble(ago)))).toMatchObject({ state: 'falling' });
  });

  it('says nothing of a small fall, nor of one that is usual for the item', () => {
    expect(read((ago) => (ago < 16 ? 950_000 : wobble(ago)))).toBeNull();
    const wild = (ago) => 1_000_000 * (Math.floor(ago / 24) % 2 === 0 ? 0.88 : 1);
    expect(read(wild)).toBeNull();
  });

  it('says nothing where it trades too rarely, or too little of it is known', () => {
    expect(read((ago) => (ago < 16 ? 850_000 : wobble(ago)), { units: 0 })).toBeNull();
    expect(dropOf({ points: [], now: NOW })).toBeNull();
    expect(dropOf({ points: week((ago) => (ago < 16 ? 850_000 : wobble(ago))).slice(-40), now: NOW })).toBeNull();
  });
});

const spec = (id, over = {}) => ({ id, name: `Item ${id}`, low: 842_000, high: 858_000, limit: 70, highAgeMs: MINUTE, lowAgeMs: MINUTE, avg5m: avg(858_000, 842_000, 20, 20), avg1h: avg(858_000, 842_000, 200, 200), ...over });
const rowOf = (item, budget = 300_000_000) => describeItem(item.id, { ...inputs([item]), prefs: prefs({ budget }) });
const steady = { state: 'steady', fall: 0.15, usual: 0.01, before: 1_000_000, price: 850_000, volumePerHour: { low: 200, high: 200 } };
const describeIt = (drop, { item = spec(1), budget = 300_000_000 } = {}) => describeDrop({ row: rowOf(item, budget), drop, budget });

describe('describeDrop', () => {
  it('names a careful price, a target halfway back and what it brings after tax', () => {
    const plan = describeIt(steady);
    expect(plan).toMatchObject({ kind: 'steady', id: 1, name: 'Item 1', sell: 925_000, quantity: 70, riskLevel: { level: 'high' } });
    expect(plan.buy).toBeGreaterThanOrEqual(842_000);
    expect(plan.netPerUnit).toBe(925_000 - Math.floor(925_000 * 0.02) - plan.buy);
    expect(plan.potentialProfit).toBe(plan.netPerUnit * 70);
    expect(plan.capital).toBe(plan.buy * 70);
    expect(plan.roi).toBeCloseTo(plan.netPerUnit / plan.buy, 6);
  });

  it('counts on a part of that alone, since many such prices do not come back', () => {
    const plan = describeIt(steady);
    expect(REBOUND_KEPT).toBeLessThanOrEqual(0.25);
    expect(plan.expectedProfit).toBe(Math.round(plan.potentialProfit * REBOUND_KEPT));
    expect(plan.why.join(' ')).toMatch(/fell 15%/);
    expect(`${plan.why.join(' ')} ${plan.riskLevel.why}`).not.toMatch(/guarantee|safe|certain|sure/i);
  });

  it('has no price to buy at, no target and no profit while the price is falling', () => {
    const plan = describeIt({ ...steady, state: 'falling' });
    expect(plan).toMatchObject({ kind: 'falling', buy: null, sell: null, netPerUnit: null, quantity: null, capital: null, expectedProfit: null, potentialProfit: null, roi: null, riskLevel: { level: 'high' } });
    expect(plan.why.join(' ')).toMatch(/still falling/i);
    expect(plan.why.join(' ')).toMatch(/not a reason to buy/i);
    expect(plan.reach).toBeGreaterThan(0);
  });

  it('is sized to the budget, the buy limit and what really trades', () => {
    expect(describeIt(steady, { budget: 9_000_000 }).quantity).toBe(10);
    expect(describeIt({ ...steady, volumePerHour: { low: 10, high: 10 } }).quantity).toBe(8);
    expect(describeIt(steady, { item: spec(1, { limit: 5 }) }).quantity).toBe(5);
  });

  it('is nothing where it leaves no profit, or not even one can be bought', () => {
    expect(describeIt({ ...steady, before: 860_000 })).toBeNull();
    expect(describeIt(steady, { budget: 100_000 })).toBeNull();
    expect(describeIt({ ...steady, volumePerHour: { low: 0, high: 200 } })).toBeNull();
  });
});

describe('dropCandidates', () => {
  const dayAgo = (price) => ({ high: price * 1.01, low: price * 0.99 });
  const find = (items, before, over = {}) => dropCandidates({ ...inputs(items), prefs: prefs({ budget: 300_000_000 }), before, least: 1_000_000, ...over });

  it('takes items that stand well below their price of a day ago and could bring the least profit', () => {
    const before = { 1: dayAgo(1_000_000), 2: dayAgo(870_000), 3: dayAgo(1_000_000) };
    expect(find([spec(1), spec(2), spec(3, { limit: 1 })], before)).toEqual([1]);
    expect(find([spec(1), spec(3, { limit: 1 })], before, { least: 0 })).toEqual([1, 3]);
  });

  it('leaves out items without a price of a day ago, and those the player has an open trade in', () => {
    expect(find([spec(1)], {})).toEqual([]);
    expect(find([spec(1)], { 1: dayAgo(1_000_000) }, { open: new Set([1]) })).toEqual([]);
  });

  it('checks a few at the most, those with the most in them first', () => {
    const items = Array.from({ length: 20 }, (_, i) => spec(i + 1, { limit: 50 + i }));
    const found = find(items, Object.fromEntries(items.map(({ id }) => [id, dayAgo(1_000_000)])));
    expect(found).toHaveLength(8);
    expect(found[0]).toBe(20);
  });
});
