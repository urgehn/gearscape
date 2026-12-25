import { describe, expect, it } from 'vitest';
import { MAX_WATCHLIST, cleanTrading, emptyTrading, mergeTrading } from '../../../src/shared/trading/model.js';

const entry = (id, extra = {}) => ({ id, addedAt: 1000 + id, ...extra });
const list = (...watchlist) => ({ watchlist });
const range = (from, count) => Array.from({ length: count }, (_, i) => entry(from + i));

describe('emptyTrading', () => {
  it('is an empty watchlist, a fresh object each time', () => {
    expect(emptyTrading()).toEqual({ watchlist: [] });
    expect(emptyTrading().watchlist).not.toBe(emptyTrading().watchlist);
  });
});

describe('cleanTrading', () => {
  it('revives anything that is not a trading object to the empty shape', () => {
    for (const value of [undefined, null, 7, 'x', [], {}, { watchlist: 'x' }]) {
      expect(cleanTrading(value)).toEqual(emptyTrading());
    }
  });

  it('drops an entry that is no object or has a bad id or addedAt', () => {
    const bad = [
      null,
      4151,
      { addedAt: 1 },
      { id: 0, addedAt: 1 },
      { id: -4, addedAt: 1 },
      { id: 1.5, addedAt: 1 },
      { id: '4151', addedAt: 1 },
      { id: Number.MAX_SAFE_INTEGER + 1, addedAt: 1 },
      { id: 2 },
      { id: 3, addedAt: -1 },
      { id: 4, addedAt: Infinity },
      { id: 5, addedAt: '1' },
    ];
    expect(cleanTrading(list(...bad, entry(6))).watchlist).toEqual([entry(6)]);
  });

  it('keeps the optional fields and nothing else', () => {
    const full = entry(4151, { note: 'flip', targetBuy: 1000, targetSell: 1200 });
    expect(cleanTrading({ watchlist: [{ ...full, junk: true }], trades: [] })).toEqual(list(full));
  });

  it('drops a wrong-typed optional field and keeps the entry', () => {
    const wrong = entry(4151, { note: 5, targetBuy: '1000', targetSell: NaN });
    expect(cleanTrading(list(wrong))).toEqual(list(entry(4151)));
  });

  it('keeps the first entry seen for an id', () => {
    expect(cleanTrading(list(entry(1, { note: 'first' }), entry(2), entry(1, { note: 'second' }))))
      .toEqual(list(entry(1, { note: 'first' }), entry(2)));
  });

  it('caps the watchlist, dropping from the front', () => {
    const { watchlist } = cleanTrading(list(...range(1, MAX_WATCHLIST + 3)));
    expect(watchlist).toHaveLength(MAX_WATCHLIST);
    expect(watchlist[0]).toEqual(entry(4));
    expect(watchlist.at(-1)).toEqual(entry(MAX_WATCHLIST + 3));
  });
});

describe('mergeTrading', () => {
  const a = list(entry(1, { note: 'target' }), entry(2));
  const b = list(entry(3), entry(1, { note: 'shadow', targetBuy: 9 }));

  it('unions by id without duplicates, the target entry winning a clash whole', () => {
    const { watchlist } = mergeTrading(a, b);
    expect(watchlist.map((e) => e.id).sort()).toEqual([1, 2, 3]);
    expect(watchlist.find((e) => e.id === 1)).toEqual(entry(1, { note: 'target' }));
  });

  it('is idempotent', () => {
    const once = mergeTrading(a, b);
    expect(mergeTrading(once, b)).toEqual(once);
    expect(mergeTrading(once, once)).toEqual(once);
  });

  it('keeps the target entries and stays idempotent over the cap', () => {
    for (const [targetCount, shadowCount] of [[MAX_WATCHLIST, 10], [MAX_WATCHLIST - 5, 20], [3, MAX_WATCHLIST]]) {
      const target = list(...range(1, targetCount));
      const shadow = list(...range(1000, shadowCount));
      const once = mergeTrading(target, shadow);
      expect(once.watchlist).toHaveLength(MAX_WATCHLIST);
      expect(once.watchlist).toEqual(expect.arrayContaining(target.watchlist));
      expect(mergeTrading(once, shadow)).toEqual(once);
    }
  });

  it('drops only shadow-only entries over the cap when the ids overlap', () => {
    const target = list(...range(1, MAX_WATCHLIST));
    const shadow = list(entry(1, { note: 'shadow' }), entry(1000));
    const once = mergeTrading(target, shadow);
    expect(once).toEqual(target);
    expect(mergeTrading(once, shadow)).toEqual(once);

    const roomy = list(...range(1, MAX_WATCHLIST - 1));
    const wider = list(entry(1000), entry(1), entry(1001));
    const merged = mergeTrading(roomy, wider);
    expect(merged).toEqual(list(entry(1001), ...roomy.watchlist));
    expect(mergeTrading(merged, wider)).toEqual(merged);
  });

  it('revives a missing side as empty', () => {
    expect(mergeTrading(undefined, a)).toEqual(a);
    expect(mergeTrading(a, undefined)).toEqual(a);
  });
});
