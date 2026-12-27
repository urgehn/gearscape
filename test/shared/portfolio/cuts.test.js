import { describe, expect, it } from 'vitest';
import { randomCourse } from '../../../scripts/ge-check/courses.mjs';
import { followLooks } from '../../../scripts/ge-check/measure.mjs';
import { cutsOf, isRestOf, joinCuts } from '../../../src/shared/portfolio/cuts.js';

const MINUTE = 60_000;
const T = Date.UTC(2026, 11, 20, 12);
// The character was last seen in the one market at G1 and first in the other at G2.
const [G1, G2] = [T + 10 * MINUTE, T + 70 * MINUTE];
const [SHARK, WHIP] = [385, 4151];
const LONG = 240_000;

// 1,000 Sharks at 700 in slot 0, `done` of them bought.
const sharks = (id, done, fields = {}) => ({
  id, slot: 0, side: 'buy', itemId: SHARK, listed: 700, total: 1000, done, spent: done * 700, tax: 0, state: done === 1000 ? 'finished' : 'running',
  at: T, lastAt: T, begun: true, inSlot: true, closedAt: null, counted: 'auto', ...fields,
});
// The offer as it stood when the market changed: closed at the first look after, as it was last seen.
const FIRST = sharks('first', 300, { lastAt: G1, inSlot: false, closedAt: G2 });
// What stands in the slot since: a record of its own, not seen to begin.
const REST = sharks('rest', 400, { at: G2, lastAt: G2 + 5 * MINUTE, begun: false });
// What was written down when the cut was made, and for an offer that was cut twice.
const SAID = [['rest', 'first']];
const TWICE = [['rest', 'first'], ['last', 'rest']];
const marketsOf = (markets) => (offer) => markets[offer.id];
const figures = (offers) => offers.map(({ id, done, spent, counted }) => [id, done, spent, counted]);

describe('isRestOf', () => {
  it('knows the offer that stood there when the market changed, and what stands there since', () => {
    expect(isRestOf(REST, FIRST)).toBe(true);
    expect(isRestOf(FIRST, REST)).toBe(false);
    // Nothing more was bought meanwhile, or it ended meanwhile.
    expect(isRestOf({ ...REST, done: 300, spent: 210_000 }, FIRST)).toBe(true);
    expect(isRestOf({ ...REST, done: 1000, spent: 700_000, state: 'finished' }, FIRST)).toBe(true);
    expect(isRestOf({ ...REST, state: 'cancelled' }, FIRST)).toBe(true);
  });

  it('goes by the moment: the first left its slot exactly when the rest was first seen', () => {
    expect(isRestOf({ ...REST, at: G2 + 1 }, FIRST)).toBe(false);
    expect(isRestOf({ ...REST, at: G2 - 1 }, FIRST)).toBe(false);
    expect(isRestOf(REST, { ...FIRST, closedAt: null })).toBe(false);
    expect(isRestOf(REST, { ...FIRST, inSlot: true })).toBe(false);
    // A time of 0 is a time, and no time is none.
    expect(isRestOf({ ...REST, at: 0 }, { ...FIRST, closedAt: null })).toBe(false);
  });

  it('is none where the later one was seen to begin: that is a new offer', () => {
    expect(isRestOf({ ...REST, begun: true }, FIRST)).toBe(false);
  });

  it('is none in another slot, of another side or item, or with less done or spent', () => {
    for (const other of [{ slot: 1 }, { side: 'sell' }, { itemId: WHIP }, { done: 299 }, { spent: 209_999 }]) {
      expect(isRestOf({ ...REST, ...other }, FIRST), JSON.stringify(other)).toBe(false);
    }
  });

  // The price and the amount of a running offer can be changed in the game.
  it('a running offer may ask another price or amount since', () => {
    expect(isRestOf({ ...REST, listed: 701 }, FIRST)).toBe(true);
    expect(isRestOf({ ...REST, total: 2000 }, FIRST)).toBe(true);
  });

  it('of one that had ended, only what ended the same way with the same amount', () => {
    const done = sharks('first', 1000, { lastAt: G1, inSlot: false, closedAt: G2 });
    const there = sharks('rest', 1000, { at: G2, lastAt: G2, begun: false });
    expect(isRestOf(there, done)).toBe(true);
    const stopped = { ...FIRST, state: 'cancelled' };
    expect(isRestOf({ ...REST, done: 300, spent: 210_000, state: 'cancelled' }, stopped)).toBe(true);
    // The same order given again shows as running, and may by chance have as much done at its first look.
    expect(isRestOf({ ...REST, done: 300, spent: 210_000, state: 'running' }, stopped)).toBe(false);
    expect(isRestOf({ ...REST, done: 400, spent: 280_000, state: 'cancelled' }, stopped)).toBe(false);
    expect(isRestOf({ ...there, state: 'cancelled' }, done)).toBe(false);
    // One that had ended cannot have changed: another price, amount or sum is another order.
    for (const other of [{ listed: 701 }, { total: 2000 }, { spent: 699_999 }, { spent: 700_001 }, { done: 999 }]) expect(isRestOf({ ...there, ...other }, done), JSON.stringify(other)).toBe(false);
  });
});

describe('cutsOf', () => {
  it('names the first of each rest that was written down', () => {
    expect(cutsOf([], [])).toEqual(new Map());
    expect(cutsOf([FIRST, REST], SAID)).toEqual(new Map(SAID));
    expect(cutsOf([REST, FIRST], new Map(SAID))).toEqual(new Map(SAID));
    expect(cutsOf([FIRST, REST], [...SAID, ...SAID])).toEqual(new Map(SAID));
  });

  it('takes nothing for a cut that was not written down, however much it looks like one', () => {
    expect(cutsOf([FIRST, REST], [])).toEqual(new Map());
    expect(cutsOf([FIRST, REST], [['other', 'first'], ['rest', 'other']])).toEqual(new Map());
  });

  it('nor one that was written down and does not look like it any more, or whose records are gone', () => {
    expect(cutsOf([FIRST, { ...REST, begun: true }], SAID)).toEqual(new Map());
    expect(cutsOf([FIRST, { ...REST, done: 200, spent: 140_000 }], SAID)).toEqual(new Map());
    expect(cutsOf([FIRST], SAID)).toEqual(new Map());
    expect(cutsOf([REST], SAID)).toEqual(new Map());
    expect(cutsOf([], SAID)).toEqual(new Map());
    expect(cutsOf([sharks('other', 5)], SAID)).toEqual(new Map());
    // The wrong way round.
    expect(cutsOf([FIRST, REST], [['first', 'rest']])).toEqual(new Map());
  });

  it('follows an offer that was cut twice', () => {
    const middle = { ...REST, inSlot: false, closedAt: G2 + 60 * MINUTE };
    const last = sharks('last', 600, { at: G2 + 60 * MINUTE, lastAt: G2 + 61 * MINUTE, begun: false });
    expect(cutsOf([FIRST, middle, last], TWICE)).toEqual(new Map(TWICE));
    expect(cutsOf([FIRST, middle, last], SAID)).toEqual(new Map(SAID));
  });

  it('is not sure where a record is said to be the rest of two, or the first of two, and then names none of them', () => {
    const [first2, rest2] = [{ ...FIRST, id: 'first2' }, { ...REST, id: 'rest2' }];
    expect(cutsOf([FIRST, first2, REST], [['rest', 'first'], ['rest', 'first2']])).toEqual(new Map());
    expect(cutsOf([FIRST, REST, rest2], [['rest', 'first'], ['rest2', 'first']])).toEqual(new Map());
    // The others stay.
    const beside = [sharks('a', 300, { slot: 1, lastAt: G1, inSlot: false, closedAt: G2 }), sharks('b', 400, { slot: 1, at: G2, lastAt: G2, begun: false })];
    expect(cutsOf([FIRST, REST, rest2, ...beside], [['rest', 'first'], ['rest2', 'first'], ['b', 'a']])).toEqual(new Map([['b', 'a']]));
  });

  it('takes no record for its own rest', () => {
    const blink = sharks('blink', 300, { at: G2, lastAt: G2, begun: false, inSlot: false, closedAt: G2 });
    expect(isRestOf(blink, blink)).toBe(true);
    expect(cutsOf([blink], [['blink', 'blink']])).toEqual(new Map());
  });

  it('refuses what is no list of offers or of pairs, and skips what is no pair', () => {
    expect(() => cutsOf(null, [])).toThrow(TypeError);
    expect(() => cutsOf({}, [])).toThrow(TypeError);
    for (const said of [undefined, null, 7, {}]) expect(() => cutsOf([FIRST, REST], said)).toThrow(/the pairs that were written down/);
    expect(cutsOf([FIRST, REST], [null, 'rest', ['rest'], ['rest', 'first', 'x'], ...SAID])).toEqual(new Map(SAID));
  });

  // Made-up evenings, not a real client. No change of market happens in them. The two records of a cut are there all the
  // same: a finished offer, and the same order given again in its slot and filled later. Those are two purchases. So the
  // look of the records is never taken for a cut: it has to be written down when the cut is made.
  it('the look of a cut comes up in made-up evenings without any change of market, and is taken for none', async () => {
    let [offers, lookalikes] = [0, 0];
    for (let seed = 1; seed <= 300; seed += 1) {
      const book = await followLooks(randomCourse(seed).looks);
      offers += book.offers.length;
      lookalikes += book.offers.filter((rest) => book.offers.some((first) => first !== rest && isRestOf(rest, first))).length;
      expect(cutsOf(book.offers, []).size, `seed ${seed}`).toBe(0);
      expect(joinCuts(book.offers, [], () => 'main')).toBe(book.offers);
    }
    expect(offers).toBeGreaterThan(1000);
    expect(lookalikes).toBeGreaterThan(0);
  }, LONG);
});

describe('joinCuts', () => {
  it('without a cut the same array comes back, and no market is asked for', () => {
    const offers = [sharks('a', 300), sharks('b', 400, { slot: 1 })];
    expect(joinCuts(offers, [], () => { throw new Error('asked'); })).toBe(offers);
    expect(joinCuts(offers, [['b', 'a']], () => { throw new Error('asked'); })).toBe(offers);
    expect(joinCuts([], [], () => 'main')).toEqual([]);
    // Two purchases that only look like a cut stay two.
    const same = [FIRST, REST];
    expect(joinCuts(same, [], () => 'main')).toBe(same);
  });

  it('300 on Hardcore Worlds, 400 in all after an answer: the rest stands for what is beyond the first', () => {
    const joined = joinCuts([FIRST, REST], SAID, marketsOf({ first: 'hardcore', rest: 'unknown' }));
    expect(joined[0]).toBe(FIRST);
    expect(joined[1]).toEqual({ ...REST, done: 100, spent: 70_000 });
    expect(joinCuts([FIRST, REST], SAID, marketsOf({ first: 'hardcore', rest: 'main' })).map(({ done }) => done)).toEqual([300, 100]);
  });

  it('put right to one market, the two are one offer under the id of the first', () => {
    const joined = joinCuts([FIRST, REST], SAID, marketsOf({ first: 'main', rest: 'main' }));
    expect(joined).toEqual([{ ...REST, id: 'first', at: T, begun: true }]);
    expect(joined[0]).toMatchObject({ done: 400, spent: 280_000, inSlot: true, closedAt: null, lastAt: G2 + 5 * MINUTE });
  });

  it('a market nobody knows is not one market: the two stay two', () => {
    expect(figures(joinCuts([FIRST, REST], SAID, marketsOf({ first: 'unknown', rest: 'unknown' })))).toEqual([['first', 300, 210_000, 'auto'], ['rest', 100, 70_000, 'auto']]);
  });

  it('finished and not collected is there once: 1,000 and not 2,000', () => {
    const done = sharks('first', 1000, { lastAt: G1, inSlot: false, closedAt: G2 });
    const there = sharks('rest', 1000, { at: G2, lastAt: G2, begun: false });
    const apart = joinCuts([done, there], SAID, marketsOf({ first: 'hardcore', rest: 'main' }));
    expect(apart).toEqual([done]);
    expect(apart[0]).toBe(done);
    expect(figures(joinCuts([done, there], SAID, marketsOf({ first: 'main', rest: 'main' })))).toEqual([['first', 1000, 700_000, 'auto']]);
  });

  describe('cut twice', () => {
    const middle = { ...REST, inSlot: false, closedAt: G2 + 60 * MINUTE };
    const last = sharks('last', 600, { at: G2 + 60 * MINUTE, lastAt: G2 + 61 * MINUTE, begun: false });
    const cut = (markets) => figures(joinCuts([FIRST, middle, last], TWICE, marketsOf(markets))).map(([id, done]) => [id, done]);

    it('each part stands for what came in its own time', () => {
      expect(cut({ first: 'hardcore', rest: 'unknown', last: 'main' })).toEqual([['first', 300], ['rest', 100], ['last', 200]]);
    });

    it('all in one market is one offer', () => {
      expect(cut({ first: 'main', rest: 'main', last: 'main' })).toEqual([['first', 600]]);
      expect(joinCuts([FIRST, middle, last], TWICE, marketsOf({ first: 'main', rest: 'main', last: 'main' }))[0]).toEqual({ ...last, id: 'first', at: T, begun: true });
    });

    it('those next to each other in one market are one, the others stay', () => {
      expect(cut({ first: 'hardcore', rest: 'main', last: 'main' })).toEqual([['first', 300], ['rest', 300]]);
      expect(cut({ first: 'hardcore', rest: 'hardcore', last: 'main' })).toEqual([['first', 400], ['last', 200]]);
      // Back in the first market, with another one in between: three.
      expect(cut({ first: 'hardcore', rest: 'main', last: 'hardcore' })).toEqual([['first', 300], ['rest', 100], ['last', 200]]);
    });

    it('a part in which nothing more came gives no row', () => {
      const still = { ...middle, done: 300, spent: 210_000 };
      expect(figures(joinCuts([FIRST, still, last], TWICE, marketsOf({ first: 'hardcore', rest: 'unknown', last: 'main' }))).map(([id, done]) => [id, done])).toEqual([['first', 300], ['last', 300]]);
    });
  });

  describe('left out before the cut', () => {
    const out = { ...FIRST, counted: 'no' };

    it('takes the rest with it, in another market and in the same one', () => {
      expect(figures(joinCuts([out, REST], SAID, marketsOf({ first: 'hardcore', rest: 'main' })))).toEqual([['first', 300, 210_000, 'no'], ['rest', 100, 70_000, 'no']]);
      expect(figures(joinCuts([out, REST], SAID, marketsOf({ first: 'main', rest: 'main' })))).toEqual([['first', 400, 280_000, 'no']]);
    });

    it('not where the rest has an answer of its own', () => {
      const said = { ...REST, counted: 'yes' };
      expect(figures(joinCuts([out, said], SAID, marketsOf({ first: 'hardcore', rest: 'main' })))).toEqual([['first', 300, 210_000, 'no'], ['rest', 100, 70_000, 'yes']]);
      // In one market too they stay two then, each with its answer.
      expect(figures(joinCuts([out, said], SAID, marketsOf({ first: 'main', rest: 'main' })))).toEqual([['first', 300, 210_000, 'no'], ['rest', 100, 70_000, 'yes']]);
    });

    it('and through a second cut, until one has an answer of its own', () => {
      const middle = { ...REST, inSlot: false, closedAt: G2 + 60 * MINUTE };
      const last = sharks('last', 600, { at: G2 + 60 * MINUTE, lastAt: G2 + 61 * MINUTE, begun: false });
      const markets = marketsOf({ first: 'hardcore', rest: 'unknown', last: 'main' });
      expect(figures(joinCuts([out, middle, last], TWICE, markets)).map(([id, , , counted]) => [id, counted])).toEqual([['first', 'no'], ['rest', 'no'], ['last', 'no']]);
      expect(figures(joinCuts([out, { ...middle, counted: 'yes' }, last], TWICE, markets)).map(([id, , , counted]) => [id, counted])).toEqual([['first', 'no'], ['rest', 'yes'], ['last', 'auto']]);
    });

    it('two with the same answer in one market are one offer with that answer', () => {
      for (const counted of ['no', 'yes']) {
        expect(figures(joinCuts([{ ...FIRST, counted }, { ...REST, counted }], SAID, marketsOf({ first: 'main', rest: 'main' })))).toEqual([['first', 400, 280_000, counted]]);
      }
    });

    it('a rest that was left out leaves the first alone', () => {
      expect(figures(joinCuts([FIRST, { ...REST, counted: 'no' }], SAID, marketsOf({ first: 'main', rest: 'main' })))).toEqual([['first', 300, 210_000, 'auto'], ['rest', 100, 70_000, 'no']]);
    });

    it('a first that was said to count is one with its rest, and still said so', () => {
      expect(figures(joinCuts([{ ...FIRST, counted: 'yes' }, REST], SAID, marketsOf({ first: 'main', rest: 'main' })))).toEqual([['first', 400, 280_000, 'yes']]);
      expect(figures(joinCuts([{ ...FIRST, counted: 'yes' }, REST], SAID, marketsOf({ first: 'hardcore', rest: 'main' })))).toEqual([['first', 300, 210_000, 'yes'], ['rest', 100, 70_000, 'auto']]);
    });
  });

  it('of a sale the tax beyond the first too, and never less than nothing', () => {
    const sold = { ...FIRST, side: 'sell', tax: 4_200 };
    const more = { ...REST, side: 'sell', tax: 5_600 };
    expect(joinCuts([sold, more], SAID, marketsOf({ first: 'hardcore', rest: 'main' }))[1]).toMatchObject({ done: 100, spent: 70_000, tax: 1_400 });
    expect(joinCuts([sold, { ...more, tax: 0 }], SAID, marketsOf({ first: 'hardcore', rest: 'main' }))[1].tax).toBe(0);
    expect(joinCuts([sold, more], SAID, marketsOf({ first: 'main', rest: 'main' }))[0].tax).toBe(5_600);
  });

  it('keeps every other offer as it is, where it stood', () => {
    const [before, beside] = [sharks('before', 5, { slot: 2 }), sharks('beside', 7, { slot: 1, itemId: WHIP })];
    const joined = joinCuts([before, REST, beside, FIRST], SAID, marketsOf({ first: 'hardcore', rest: 'main' }));
    expect(joined.map(({ id }) => id)).toEqual(['before', 'rest', 'beside', 'first']);
    expect(joined[0]).toBe(before);
    expect(joined[2]).toBe(beside);
    // Joined, the one offer stands where its first stood.
    expect(joinCuts([before, REST, beside, FIRST], SAID, marketsOf({ first: 'main', rest: 'main' })).map(({ id }) => id)).toEqual(['before', 'beside', 'first']);
  });

  it('asks for the market of the stored records, once each, and of no other', () => {
    const asked = [];
    joinCuts([sharks('other', 5, { slot: 2 }), FIRST, REST], SAID, (offer) => asked.push(offer) && 'main');
    expect(asked).toEqual([FIRST, REST]);
    expect(asked[0]).toBe(FIRST);
  });

  it('refuses what it cannot work with, and changes nothing it is given', () => {
    expect(() => joinCuts(null, SAID, () => 'main')).toThrow(TypeError);
    expect(() => joinCuts([FIRST, REST], SAID, 'main')).toThrow(TypeError);
    expect(() => joinCuts([FIRST, REST], null, () => 'main')).toThrow(TypeError);
    expect(() => joinCuts([], [], null)).toThrow(TypeError);
    const offers = Object.freeze([Object.freeze({ ...FIRST }), Object.freeze({ ...REST })]);
    expect(joinCuts(offers, Object.freeze(SAID.map(Object.freeze)), marketsOf({ first: 'main', rest: 'main' }))).toHaveLength(1);
  });
});
