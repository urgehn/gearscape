import { describe, expect, it } from 'vitest';
import { alertText, toldKey, worthTelling } from '../../../src/shared/portfolio/alerts.js';
import { addDays } from '../../../src/shared/portfolio/days.js';
import { PORTFOLIO_DEFAULTS } from '../../../src/shared/portfolio/settings.js';
import { changeOf, moveOf } from '../../../src/shared/portfolio/trend.js';

const TODAY = '2026-12-26';
const IDLE = { state: 'idle', seenBefore: true };
// Gear in use, at a price that stands still. A move is given as what one was worth and is worth, in millions.
const item = (key, { move = [10, 10], qty = 1, ...over } = {}) => {
  const month = move === null ? null : changeOf(move[0] * 1e6, move[1] * 1e6);
  return { key, name: `Item ${key}`, value: (move?.[1] ?? 10) * 1e6 * qty, use: { state: 'recent', seenBefore: true }, month, monthGp: month === null ? null : month.gp * qty, blind: null, spent: false, keep: false, ...over };
};
const settings = (over) => ({ ...PORTFOLIO_DEFAULTS, alerts: true, ...over });
const found = (items, over, told = {}, today = TODAY) => worthTelling(items, settings(over), told, today).map(toldKey);

describe('what the player is told of', () => {
  it('nothing while alerts are off, which they are until turned on', () => {
    const items = [item('a', { move: [10, 5] }), item('b', { use: IDLE })];
    expect(worthTelling(items, PORTFOLIO_DEFAULTS, {}, TODAY)).toEqual([]);
    expect(found(items)).toHaveLength(2);
  });

  it('a fall or a rise by as much as was asked for, in share and in gp', () => {
    expect(worthTelling([item('a', { move: [20, 17] })], settings(), {}, TODAY)).toEqual([{ key: 'a', name: 'Item a', kind: 'fall', gp: -3_000_000, share: -0.15, value: 17_000_000 }]);
    expect(worthTelling([item('a', { move: [20, 23] })], settings(), {}, TODAY)).toEqual([{ key: 'a', name: 'Item a', kind: 'rise', gp: 3_000_000, share: 0.15, value: 23_000_000 }]);
  });

  it('not one of the two alone', () => {
    expect(found([item('share', { move: [2, 1.5] }), item('gp', { move: [100, 90] })])).toEqual([]);
    expect(found([item('share', { move: [2, 1.5] })], { moveGp: 500_000 })).toEqual(['fall:share']);
    expect(found([item('gp', { move: [100, 90] })], { moveShare: 0.1 })).toEqual(['fall:gp']);
  });

  it('by the gp of all copies together', () => {
    expect(found([item('a', { move: [2, 1.5], qty: 2 })])).toEqual(['fall:a']);
  });

  it('gear that turned idle after it was seen in use, from the value the player set', () => {
    expect(worthTelling([item('a', { use: IDLE })], settings(), {}, TODAY)).toEqual([{ key: 'a', name: 'Item a', kind: 'idle', gp: null, share: null, value: 10_000_000 }]);
    expect(found([item('a', { use: { state: 'idle', seenBefore: false } })])).toEqual([]);
    expect(found([item('a', { use: { state: 'unknown', seenBefore: true } })])).toEqual([]);
    expect(found([item('a', { use: IDLE, value: 999_999 }), item('b', { use: IDLE, value: 1_000_000 }), item('c', { use: IDLE, value: null })])).toEqual(['idle:b']);
  });

  it('each kind only while it is turned on', () => {
    const items = [item('a', { move: [20, 10] }), item('b', { move: [20, 40] }), item('c', { use: IDLE })];
    expect(found(items).sort()).toEqual(['fall:a', 'idle:c', 'rise:b']);
    expect(found(items, { alertDrop: false }).sort()).toEqual(['idle:c', 'rise:b']);
    expect(found(items, { alertRise: false }).sort()).toEqual(['fall:a', 'idle:c']);
    expect(found(items, { alertUnused: false }).sort()).toEqual(['fall:a', 'rise:b']);
  });

  it('nothing of what the player keeps, or of what GearScape cannot judge', () => {
    expect(found([item('a', { move: [20, 10], use: IDLE, keep: true }), item('b', { move: [20, 10], use: IDLE, blind: 'wilderness' })])).toEqual([]);
  });

  // The mark may say that the player keeps it. A price that moved is true either way.
  it('of gear whose marks could not be read its price alone', () => {
    expect(found([item('a', { move: [20, 10], use: IDLE, keep: null })])).toEqual(['fall:a']);
  });

  it('of ammunition its price alone', () => {
    expect(found([item('a', { move: [20, 10], use: IDLE, spent: true })])).toEqual(['fall:a']);
  });

  it('nothing of a price that is not known for 30 days', () => {
    expect(found([item('a', { move: null })])).toEqual([]);
  });

  it('nothing of the spread of an item that traded at one side only 30 days ago', () => {
    const now = { high: 10_000_000, low: 6_900_000 };
    const month = moveOf({ high: 10_000_000, low: null }, now);
    expect(found([item('a', { month, monthGp: month.gp })])).toEqual([]);
    const fallen = moveOf({ high: 14_000_000, low: null }, now);
    expect(found([item('a', { month: fallen, monthGp: fallen.gp })])).toEqual(['fall:a']);
  });

  it('nothing of a price that stood still, with both limits at nothing', () => {
    expect(found([item('a')], { moveShare: 0, moveGp: 0 })).toEqual([]);
  });

  it('the largest first', () => {
    expect(found([item('a', { move: [20, 15] }), item('b', { use: IDLE }), item('c', { move: [20, 40] })])).toEqual(['rise:c', 'idle:b', 'fall:a']);
  });
});

describe('what was told before', () => {
  const fallen = [item('a', { move: [20, 10] })];

  it('is told again after 30 days at the earliest', () => {
    expect(found(fallen, {}, { 'fall:a': addDays(TODAY, -29) })).toEqual([]);
    expect(found(fallen, {}, { 'fall:a': addDays(TODAY, -30) })).toEqual(['fall:a']);
  });

  it('holds back neither another kind nor another item', () => {
    expect(found(fallen, {}, { 'rise:a': addDays(TODAY, -3), 'fall:b': addDays(TODAY, -3) })).toEqual(['fall:a']);
  });

  it('holds back everything for the rest of the day', () => {
    expect(found(fallen, {}, { 'idle:b': TODAY })).toEqual([]);
    expect(found(fallen, {}, { 'idle:b': addDays(TODAY, -1) })).toEqual(['fall:a']);
  });

  it('does not count where it lies ahead, the clock having been set back', () => {
    expect(found(fallen, {}, { 'fall:a': addDays(TODAY, 3) })).toEqual(['fall:a']);
  });
});

describe('the words of an alert', () => {
  const words = (items, over) => alertText(worthTelling(items, settings(over), {}, TODAY));

  it('say of one item what happened and what it is worth', () => {
    expect(words([item('a', { move: [20, 17] })])).toEqual({ title: 'Item a: down 15% in 30 days', body: "That's 3M less. You have 17M of it now." });
    expect(words([item('a', { move: [20, 25] })])).toEqual({ title: 'Item a: up 25% in 30 days', body: "That's 5M more. You have 25M of it now." });
    expect(words([item('a', { use: IDLE })])).toEqual({ title: 'Item a: not seen in use lately', body: "It's worth 10M. Open Bank to have a look." });
  });

  it('put several in one, a line each', () => {
    expect(words([item('a', { move: [20, 10] }), item('b', { use: IDLE })])).toEqual({
      title: '2 things about your gear',
      body: 'Item a: down 50% in 30 days (-10M)\nItem b: not seen in use lately (10M)',
    });
  });

  it('name four at most, and how many more there are', () => {
    const many = (count) => Array.from({ length: count }, (_each, index) => item(`${index}`, { move: [100, 50 + index] }));
    expect(words(many(4)).body.split('\n')).toHaveLength(4);
    expect(words(many(6)).body.split('\n')).toEqual([
      'Item 0: down 50% in 30 days (-50M)', 'Item 1: down 49% in 30 days (-49M)', 'Item 2: down 48% in 30 days (-48M)', 'And 3 more in Bank',
    ]);
    expect(words(many(6)).title).toBe('6 things about your gear');
  });

  it('put a sign on a rise', () => {
    expect(words([item('a', { move: [20, 40] }), item('b', { move: [20, 10] })]).body.split('\n')[0]).toBe('Item a: up 100% in 30 days (+20M)');
  });

  it('never tell the player to sell', () => {
    const { title, body } = words([item('a', { move: [20, 10] }), item('b', { use: IDLE })]);
    expect(`${title} ${body}`).not.toMatch(/sell|not used|unused|guarantee/i);
  });
});
