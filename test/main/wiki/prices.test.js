import { describe, expect, it } from 'vitest';
import { PRICES_BASE, parseLatest, parseMapping } from '../../../src/main/wiki/prices.js';

// Two rows copied from the live mapping, then enough generated rows to pass the
// minimum row count. `extra` is appended last.
function mappingRows(extra = []) {
  const real = [
    { examine: 'A weapon from the Abyss.', id: 4151, members: true, lowalch: 48000, limit: 70, value: 120001, highalch: 72000, icon: 'Abyssal whip.png', name: 'Abyssal whip' },
    // The API leaves limit and highalch out for some items.
    { members: true, name: 'Archaic emblem (tier 1)', examine: 'An emblem of ancient times, now superseded.', id: 12746, value: 50000, icon: 'Archaic emblem (tier 1).png' },
  ];
  const filler = Array.from({ length: 2998 }, (_, i) => ({ id: 100000 + i, name: `Filler ${i}`, icon: 'Filler.png', members: false, limit: 100, highalch: 1 }));
  return [...real, ...filler, ...extra];
}

// A price answer in the shape of the API: `extra` first, then `size` generated
// entries that each carry a price. 1000 of those are the minimum parseLatest accepts.
function latestAnswer(extra = {}, size = 1000) {
  const filler = Object.fromEntries(
    Array.from({ length: size }, (_, i) => [String(100000 + i), { high: 800 + i, highTime: 1791834700, low: 700 + i, lowTime: 1791834701 }]),
  );
  return { data: { ...extra, ...filler } };
}

describe('PRICES_BASE', () => {
  it('is the v2 real-time prices API', () => {
    expect(PRICES_BASE).toBe('https://prices.runescape.wiki/api/v2/osrs');
  });
});

describe('parseMapping', () => {
  it('keys rows by id and keeps only the six fields the app uses', () => {
    const mapping = parseMapping(mappingRows());
    expect(mapping[4151]).toEqual({ id: 4151, name: 'Abyssal whip', icon: 'Abyssal whip.png', members: true, limit: 70, highalch: 72000 });
    expect(Object.keys(mapping)).toHaveLength(3000);
  });

  it('records a missing buy limit or alch value as null, not 0', () => {
    const mapping = parseMapping(mappingRows());
    expect(mapping[12746]).toEqual({ id: 12746, name: 'Archaic emblem (tier 1)', icon: 'Archaic emblem (tier 1).png', members: true, limit: null, highalch: null });
  });

  it('drops rows without a numeric id or a string name', () => {
    const mapping = parseMapping(mappingRows([
      { id: '4153', name: 'String id' },
      { id: 4155, name: null },
      { name: 'No id' },
      null,
      'not a row',
    ]));
    expect(Object.keys(mapping)).toHaveLength(3000);
    expect(mapping[4153]).toBeUndefined();
    expect(mapping[4155]).toBeUndefined();
  });

  it('throws when fewer than 3000 usable rows remain', () => {
    const rows = mappingRows().slice(0, 2999);
    expect(() => parseMapping(rows)).toThrow(/2999 usable rows/);
    // Dropped rows and repeated ids do not count toward the minimum.
    expect(() => parseMapping([...rows, { id: 'x', name: 'Bad id' }])).toThrow(/2999 usable rows/);
    expect(() => parseMapping([...rows, rows[0]])).toThrow(/2999 usable rows/);
  });

  it('throws when the response is not an array', () => {
    expect(() => parseMapping({ error: 'rate limited' })).toThrow(/expected an array/);
    expect(() => parseMapping(null)).toThrow(/expected an array/);
  });
});

describe('parseLatest', () => {
  it('keeps high and low per id and drops the timestamps', () => {
    const prices = parseLatest(latestAnswer({
      4151: { high: 790237, highTime: 1791834702, low: 782016, lowTime: 1791834713 },
      385: { high: 965, highTime: 1791834700, low: 941, lowTime: 1791834701 },
    }));
    expect(prices[4151]).toEqual({ high: 790237, low: 782016 });
    expect(prices[385]).toEqual({ high: 965, low: 941 });
    expect(prices[100000]).toEqual({ high: 800, low: 700 });
    expect(Object.keys(prices)).toHaveLength(1002);
  });

  it('keeps a one-sided entry with the missing side as null', () => {
    const prices = parseLatest(latestAnswer({ 22636: { high: null, highTime: null, low: 20001, lowTime: 1770319835 } }));
    expect(prices[22636]).toEqual({ high: null, low: 20001 });
  });

  it('drops entries that carry no usable price', () => {
    const prices = parseLatest(latestAnswer({
      1: { high: null, low: null },
      2: { high: 0, low: -5 },
      3: { high: '100', low: '90' },
      4: null,
      abc: { high: 10, low: 9 },
      5: { high: 10, low: 9 },
    }));
    expect(Object.keys(prices)).toHaveLength(1001);
    expect(prices[5]).toEqual({ high: 10, low: 9 });
    for (const dropped of [1, 2, 3, 4, 'abc']) expect(prices[dropped]).toBeUndefined();
  });

  it('accepts an answer with exactly 1000 priced items', () => {
    expect(Object.keys(parseLatest(latestAnswer()))).toHaveLength(1000);
  });

  // An answer this small is a broken one. Returned, it would replace the last good prices.
  it('throws when fewer than 1000 items carry a price', () => {
    expect(() => parseLatest({ data: {} })).toThrow('latest prices: 0 priced items, expected at least 1000');
    expect(() => parseLatest(latestAnswer({}, 999))).toThrow('latest prices: 999 priced items, expected at least 1000');
    // Entries without a price do not count toward the minimum.
    const unpriced = Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [String(5000 + i), { high: null, low: null }]));
    expect(() => parseLatest(latestAnswer(unpriced, 999))).toThrow('latest prices: 999 priced items, expected at least 1000');
  });

  it('throws when data is missing', () => {
    expect(() => parseLatest({})).toThrow(/missing data/);
    expect(() => parseLatest({ error: 'bad request' })).toThrow(/missing data/);
    expect(() => parseLatest({ data: [] })).toThrow(/missing data/);
    expect(() => parseLatest(null)).toThrow(/missing data/);
  });
});
