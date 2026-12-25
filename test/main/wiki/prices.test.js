import { describe, expect, it } from 'vitest';
import {
  PRICES_BASE,
  parse1h,
  parse5m,
  parseLatest,
  parseMapping,
  parseTimeseries,
} from '../../../src/main/wiki/prices.js';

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
  it('keeps high, low and the two trade times per id', () => {
    const prices = parseLatest(latestAnswer({
      4151: { high: 790237, highTime: 1791834702, low: 782016, lowTime: 1791834713 },
      385: { high: 965, highTime: 1791834700, low: 941, lowTime: 1791834701 },
    }));
    expect(prices[4151]).toEqual({ high: 790237, low: 782016, highTime: 1791834702, lowTime: 1791834713 });
    expect(prices[385]).toEqual({ high: 965, low: 941, highTime: 1791834700, lowTime: 1791834701 });
    expect(prices[100000]).toEqual({ high: 800, low: 700, highTime: 1791834700, lowTime: 1791834701 });
    expect(Object.keys(prices)).toHaveLength(1002);
  });

  it('keeps a one-sided entry with the missing side as null', () => {
    const prices = parseLatest(latestAnswer({ 22636: { high: null, highTime: null, low: 20001, lowTime: 1770319835 } }));
    expect(prices[22636]).toEqual({ high: null, low: 20001, highTime: null, lowTime: 1770319835 });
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
    expect(prices[5]).toEqual({ high: 10, low: 9, highTime: null, lowTime: null });
    for (const dropped of [1, 2, 3, 4, 'abc']) expect(prices[dropped]).toBeUndefined();
  });

  it('records an absent or non-numeric trade time as null', () => {
    const prices = parseLatest(latestAnswer({ 5: { high: 10, low: 9, highTime: '1791834700' } }));
    expect(prices[5]).toEqual({ high: 10, low: 9, highTime: null, lowTime: null });
  });

  it('keeps a price above 2^31 unchanged', () => {
    const prices = parseLatest(latestAnswer({ 5: { high: 3000000001, low: 2999999999 } }));
    expect(prices[5]).toMatchObject({ high: 3000000001, low: 2999999999 });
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

// An averaged answer in the shape of /5m and /1h: `extra` first, then `size`
// generated rows that each carry a price. 100 of those are the minimum accepted.
function averageAnswer(extra = {}, size = 100) {
  const filler = Object.fromEntries(
    Array.from({ length: size }, (_, i) => [String(100000 + i), { avgHighPrice: 800 + i, highPriceVolume: 3, avgLowPrice: 700 + i, lowPriceVolume: 4 }]),
  );
  return { data: { ...extra, ...filler } };
}

// The answer says when its five minutes began. A block that is hours old is no current average, however
// new the answer itself is.
describe('parse5m: the time of the block', () => {
  const NOW = 1_800_000_000_000;
  const startedAgo = (minutes) => ({ ...averageAnswer(), timestamp: NOW / 1000 - minutes * 60 });

  it('takes the blocks the wiki answers with, which began five to fifteen minutes ago', () => {
    for (const minutes of [5, 10, 15, 30]) expect(Object.keys(parse5m(startedAgo(minutes), NOW))).toHaveLength(100);
  });

  it('refuses an old block, and says how old it is', () => {
    expect(() => parse5m(startedAgo(31), NOW)).toThrow('5m prices: the newest averages began 31 minutes ago');
    expect(() => parse5m(startedAgo(180), NOW)).toThrow(/180 minutes ago/);
  });

  it('takes a block that says no time, or one ahead of the clock', () => {
    for (const timestamp of [undefined, null, 'soon', NOW / 1000 + 600]) expect(Object.keys(parse5m({ ...averageAnswer(), timestamp }, NOW))).toHaveLength(100);
  });

  it('is not asked of the hourly averages', () => {
    expect(Object.keys(parse1h({ ...averageAnswer(), timestamp: NOW / 1000 - 3 * 3600 }))).toHaveLength(100);
  });
});

describe.each([
  ['parse5m', parse5m, '5m prices'],
  ['parse1h', parse1h, '1h prices'],
])('%s', (_name, parse, label) => {
  it('keeps the average prices and volumes per id, fractions included', () => {
    const prices = parse(averageAnswer({
      2: { avgHighPrice: 239.33, highPriceVolume: 56354, avgLowPrice: 233.05, lowPriceVolume: 45301 },
    }));
    expect(prices[2]).toEqual({ avgHighPrice: 239.33, avgLowPrice: 233.05, highPriceVolume: 56354, lowPriceVolume: 45301 });
    expect(Object.keys(prices)).toHaveLength(101);
  });

  it('keeps a volume of 0 and records an absent average or volume as null', () => {
    const prices = parse(averageAnswer({
      8: { avgHighPrice: null, highPriceVolume: 0, avgLowPrice: 192872, lowPriceVolume: 1 },
      9: { avgHighPrice: 50 },
    }));
    expect(prices[8]).toEqual({ avgHighPrice: null, avgLowPrice: 192872, highPriceVolume: 0, lowPriceVolume: 1 });
    expect(prices[9]).toEqual({ avgHighPrice: 50, avgLowPrice: null, highPriceVolume: null, lowPriceVolume: null });
  });

  it('keeps a price above 2^31 unchanged', () => {
    const prices = parse(averageAnswer({ 5: { avgHighPrice: 3000000001, avgLowPrice: 2999999999 } }));
    expect(prices[5]).toMatchObject({ avgHighPrice: 3000000001, avgLowPrice: 2999999999 });
  });

  it('drops rows without a price or a numeric id', () => {
    const prices = parse(averageAnswer({
      1: { avgHighPrice: null, highPriceVolume: 0, avgLowPrice: null, lowPriceVolume: 0 },
      2: null,
      abc: { avgHighPrice: 10 },
    }));
    expect(Object.keys(prices)).toHaveLength(100);
  });

  it('throws when fewer than 100 rows carry a price', () => {
    expect(() => parse(averageAnswer({ 1: { avgHighPrice: null, avgLowPrice: null } }, 99)))
      .toThrow(`${label}: 99 priced items, expected at least 100`);
  });

  it('throws when data is not an object', () => {
    for (const broken of [{}, { data: [] }, { data: 'x' }, null]) {
      expect(() => parse(broken)).toThrow(`${label}: missing data`);
    }
  });
});

describe('parseTimeseries', () => {
  const point = (timestamp, extra = {}) => ({ timestamp, avgHighPrice: 738779.4, avgLowPrice: 726279, highPriceVolume: 30, lowPriceVolume: 3, ...extra });
  // The top level of a live /timeseries answer, beside data.
  const answer = (data) => ({ data, itemId: 4151, startTimestamp: 1798072800, endTimestamp: 1798159200, timestep: 300 });

  it('returns the points oldest first with the timestep', () => {
    expect(parseTimeseries(answer([point(1798073100), point(1798072800)]))).toEqual({
      timestep: 300,
      points: [point(1798072800), point(1798073100)],
    });
  });

  it('keeps a point whose side did not trade, and a price above 2^31', () => {
    const data = [point(1798072800, { avgHighPrice: null, highPriceVolume: 0, avgLowPrice: 3000000001 })];
    expect(parseTimeseries(answer(data)).points).toEqual(data);
  });

  it('drops a malformed point and keeps the others', () => {
    const { lowPriceVolume, ...missingField } = point(1798073400);
    const result = parseTimeseries(answer([
      point(1798072800),
      missingField,
      point('1798073700'),
      null,
      'not a point',
      point(1798074000),
    ]));
    expect(result.points.map((p) => p.timestamp)).toEqual([1798072800, 1798074000]);
  });

  it('records a missing or non-numeric timestep as null', () => {
    expect(parseTimeseries({ data: [] }).timestep).toBeNull();
    expect(parseTimeseries({ data: [], timestep: '5m' }).timestep).toBeNull();
  });

  it('accepts an item with no trades', () => {
    expect(parseTimeseries({ data: [] })).toEqual({ timestep: null, points: [] });
  });

  it('throws when data is not an array', () => {
    for (const broken of [{}, { data: {} }, { error: 'lookback must be a valid value' }, null]) {
      expect(() => parseTimeseries(broken)).toThrow('timeseries: missing data');
    }
  });
});

// The hourly answer is asked for its volumes. One that carries prices but no counts is none: read as an
// answer, it would say that nothing was traded.
describe('parse1h: the volumes', () => {
  const without = (left, size = 150) => {
    const answer = averageAnswer({}, size);
    Object.values(answer.data).slice(left).forEach((entry, i) => {
      if (i % 2) delete entry.highPriceVolume;
      else entry.lowPriceVolume = 'many';
    });
    return answer;
  };

  it('refuses an answer with fewer than 100 items whose volumes are counts', () => {
    expect(() => parse1h(without(0))).toThrow('1h prices: 0 items with volumes, expected at least 100');
    expect(() => parse1h(without(99))).toThrow('1h prices: 99 items with volumes, expected at least 100');
    expect(Object.keys(parse1h(without(100)))).toHaveLength(150);
  });

  it('asks none of the 5-minute averages, which are read for their prices', () => {
    expect(Object.keys(parse5m(without(0)))).toHaveLength(150);
  });
});
