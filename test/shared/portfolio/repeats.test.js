import { describe, expect, it } from 'vitest';
import { REOPENED_MS } from '../../../src/shared/portfolio/book.js';
import { repeatsOf } from '../../../src/shared/portfolio/repeats.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const T = Date.UTC(2026, 11, 20, 12);
const WHIP = 4151;
const BOW = 20997;

// One Whip bought for 2,000,000 in slot 0: seen complete at `at`, and out of its slot a minute later unless told otherwise.
const bought = (id, at, fields = {}) => ({
  id, slot: 0, side: 'buy', itemId: WHIP, listed: 2_000_000, total: 1, done: 1, spent: 2_000_000, tax: 0, state: 'finished',
  at, lastAt: at, begun: true, inSlot: false, closedAt: at + MINUTE, counted: 'auto', ...fields,
});
// Ten asked for, `done` of them bought, and still being bought when it was last seen.
const buying = (id, at, done, fields = {}) => bought(id, at, { total: 10, done, spent: done * 2_000_000, state: 'running', ...fields });

// The player left A out while it stood in its slot, ten seconds before that was seen empty at T.
const A = bought('a', T - 10 * MINUTE, { closedAt: T, counted: 'no' });
const WORD = T - 10 * SECOND;
const repeats = (offers, words = { a: WORD }) => Object.fromEntries(repeatsOf(offers, { leftOutAt: (offer) => words[offer.id] ?? null }));
// What becomes of B, the one offer after A.
const after = (b, a = A, words) => repeats([a, b], words)[b.id] ?? null;

describe('repeatsOf', () => {
  it('says nothing of a book in which nothing was left out', () => {
    expect(repeatsOf([], { leftOutAt: () => null })).toEqual(new Map());
    expect(repeats([bought('a', T - HOUR), bought('b', T)])).toEqual({});
  });

  // After a login the slots look empty for a moment, and the offer that still stands there is written down anew.
  it('the same offer seen again 40 seconds after it left is left out too', () => {
    expect(repeats([A, bought('b', T + 40 * SECOND)])).toEqual({ b: { of: 'a', isOut: true } });
    // Whether GearScape believed to see it begin does not matter that soon: the slots looked empty just before.
    expect(after(bought('b', T + 40 * SECOND, { begun: false }))).toEqual({ of: 'a', isOut: true });
    expect(after(bought('b', T + 40 * SECOND, { inSlot: true, closedAt: null }))).toEqual({ of: 'a', isOut: true });
  });

  it('counts five minutes from when the one before left its slot, to the millisecond', () => {
    const late = { begun: true };
    expect(after(bought('b', T + REOPENED_MS, late))).toEqual({ of: 'a', isOut: true });
    expect(after(bought('b', T + REOPENED_MS + 1, late))).toBeNull();
    expect(REOPENED_MS).toBe(5 * MINUTE);
  });

  it('a third one goes back to the first', () => {
    const b = bought('b', T + 40 * SECOND);
    const c = bought('c', b.closedAt + 40 * SECOND);
    expect(repeats([A, b, c])).toEqual({ b: { of: 'a', isOut: true }, c: { of: 'a', isOut: true } });
    // The third is held against the second, and not against the first, which left long before.
    const far = bought('c', b.closedAt + REOPENED_MS + 1);
    expect(repeats([A, b, far])).toEqual({ b: { of: 'a', isOut: true } });
  });

  // It may be the same offer after a long time away, or the same order given again. Nobody can tell, so it counts, and its
  // row asks.
  it('a month later the same offer, not seen to begin: it counts, and is asked about', () => {
    const b = bought('b', T + 30 * DAY, { begun: false });
    expect(repeats([A, b])).toEqual({ b: { of: 'a', isOut: false } });
    // What comes after one that counts is not left out by it.
    expect(repeats([A, b, bought('c', b.closedAt + 40 * SECOND)])).toEqual({ b: { of: 'a', isOut: false } });
  });

  it('the same order a day later counts', () => {
    expect(after(bought('b', T + DAY, { begun: true }))).toBeNull();
  });

  // Of two rows the player left out the earlier. The later one was there and stays.
  it('one that was there before the player left the other out still counts', () => {
    const b = bought('b', T + 40 * SECOND);
    expect(after(b, A, { a: b.at + MINUTE })).toBeNull();
    expect(after(b, A, { a: b.at })).toBeNull();
    expect(after(b, A, { a: b.at - 1 })).toEqual({ of: 'a', isOut: false });
  });

  // It was gone when the player said that. What comes after is most likely the same order given again.
  it('one that had left its slot when the player left it out: the next counts, and is asked about', () => {
    const b = bought('b', T + 40 * SECOND);
    expect(after(b, A, { a: T })).toEqual({ of: 'a', isOut: false });
    expect(after(b, A, { a: T - 1 })).toEqual({ of: 'a', isOut: true });
  });

  // A login makes every slot look empty at once. Where another one was filled at that very look, this one was emptied.
  it('one that left its slot while another was filled: the next counts, and is asked about', () => {
    const b = bought('b', T + 40 * SECOND);
    expect(after(b, { ...A, leftAlone: true })).toEqual({ of: 'a', isOut: false });
    // Also where the one that left like that was left out by this rule.
    const alone = { ...b, leftAlone: true };
    expect(repeats([A, alone, bought('c', b.closedAt + 40 * SECOND)])).toEqual({ b: { of: 'a', isOut: true }, c: { of: 'a', isOut: false } });
  });

  // A login brings back all that stood there. Where the player collected them all, one that comes back alone was given again.
  describe('where others left their slots at the same look', () => {
    const b = bought('b', T + 40 * SECOND);
    const other = bought('x', T - HOUR, { slot: 1, itemId: BOW, closedAt: T });
    const back = bought('y', T + 45 * SECOND, { slot: 1, itemId: BOW });

    it('and one of them came back too, it is left out', () => {
      expect(repeats([A, other, b, back])).toEqual({ b: { of: 'a', isOut: true } });
      expect(repeats([A, other, bought('z', T - HOUR, { slot: 2, closedAt: T }), b, back])).toEqual({ b: { of: 'a', isOut: true } });
    });

    it('and none came back, it counts, and is asked about', () => {
      expect(repeats([A, other, b])).toEqual({ b: { of: 'a', isOut: false } });
      expect(repeats([A, other, b, { ...back, listed: 3 }])).toEqual({ b: { of: 'a', isOut: false } });
      expect(repeats([A, other, b, bought('y', T + REOPENED_MS + 1, { slot: 1, itemId: BOW })])).toEqual({ b: { of: 'a', isOut: false } });
    });

    it('is not asked of what left at another moment', () => {
      expect(repeats([A, { ...other, closedAt: T - SECOND }, b])).toEqual({ b: { of: 'a', isOut: true } });
      expect(repeats([A, { ...other, closedAt: null, inSlot: true }, b])).toEqual({ b: { of: 'a', isOut: true } });
    });
  });

  it('one that was watched while it filled is a new one', () => {
    expect(after(bought('b', T + 40 * SECOND, { lastAt: T + 60 * SECOND }))).toBeNull();
    expect(after(bought('b', T + 40 * SECOND, { total: 1, done: 1, state: 'running' }))).toBeNull();
    // Nor one that ended with another count, or for other money.
    const two = bought('a', T - 10 * MINUTE, { total: 2, done: 2, spent: 4_000_000, closedAt: T, counted: 'no' });
    expect(after(bought('b', T + 40 * SECOND, { total: 2, done: 1, spent: 2_000_000 }), two)).toBeNull();
    expect(after(bought('b', T + 40 * SECOND, { total: 2, done: 2, spent: 3_999_999 }), two)).toBeNull();
    expect(after(bought('b', T + 40 * SECOND, { total: 2, done: 1, spent: 4_000_000 }), two)).toBeNull();
    expect(after(bought('b', T + 40 * SECOND, { total: 2, done: 2, spent: 4_000_000 }), two)).toEqual({ of: 'a', isOut: true });
  });

  it('is another order where it asks for something else', () => {
    for (const other of [{ side: 'sell' }, { itemId: BOW }, { listed: 2_000_001 }, { total: 2 }]) {
      expect(after(bought('b', T + 40 * SECOND, other)), JSON.stringify(other)).toBeNull();
    }
  });

  it('another offer in the slot in between ends it', () => {
    const bow = bought('x', T + 20 * SECOND, { itemId: BOW, closedAt: T + 30 * SECOND });
    expect(repeats([A, bow, bought('b', T + 40 * SECOND)])).toEqual({});
  });

  it('an offer in another slot is not in between, and is none of them', () => {
    const elsewhere = bought('x', T + 20 * SECOND, { slot: 1 });
    expect(repeats([A, elsewhere, bought('b', T + 40 * SECOND)])).toEqual({ b: { of: 'a', isOut: true } });
    expect(after(bought('b', T + 40 * SECOND, { slot: 1 }))).toBeNull();
  });

  it("the player's own answer about it goes first", () => {
    expect(after(bought('b', T + 40 * SECOND, { counted: 'yes' }))).toBeNull();
    expect(after(bought('b', T + 40 * SECOND, { counted: 'no' }))).toBeNull();
    // One the player said to count leaves nothing out, and what follows one the player left out goes by that word.
    const yes = bought('b', T + 40 * SECOND, { counted: 'yes' });
    expect(repeats([A, yes, bought('c', yes.closedAt + 40 * SECOND)])).toEqual({});
    const no = bought('b', T + 40 * SECOND, { counted: 'no' });
    const c = bought('c', no.closedAt + 40 * SECOND);
    expect(repeats([A, no, c])).toEqual({});
    expect(repeats([A, no, c], { a: WORD, b: no.closedAt - SECOND })).toEqual({ c: { of: 'b', isOut: true } });
  });

  it('undone, all of them count', () => {
    const b = bought('b', T + 40 * SECOND);
    const undone = { ...A, counted: 'auto' };
    expect(repeats([undone, b, bought('c', b.closedAt + 40 * SECOND)])).toEqual({});
    // Said to count after all, the time of the old word is still known. It leaves nothing out.
    expect(repeats([{ ...A, counted: 'yes' }, b])).toEqual({});
  });

  // A word of the version before has no time. Then nobody knows what was there when it was said.
  it('nothing repeats one that was left out at a time nobody knows', () => {
    expect(repeats([A, bought('b', T + 40 * SECOND)], {})).toEqual({});
    for (const none of [undefined, Number.NaN, '5', -1, 1.5]) {
      expect(repeats([A, bought('b', T + 40 * SECOND)], { a: none }), String(none)).toEqual({});
    }
  });

  describe('where the one that was left out was still being bought', () => {
    const RUNNING = buying('a', T - 10 * MINUTE, 4, { closedAt: T, counted: 'no' });

    // Within five minutes the book itself takes the same order for the same offer. Later it is written down anew.
    it('the same order with as much or more done, not seen to begin: it counts, and is asked about', () => {
      const later = T + REOPENED_MS + SECOND;
      expect(after(buying('b', later, 4, { begun: false }), RUNNING)).toEqual({ of: 'a', isOut: false });
      expect(after(buying('b', later, 10, { begun: false, state: 'finished' }), RUNNING)).toEqual({ of: 'a', isOut: false });
      expect(after(buying('b', later, 7, { begun: false, lastAt: later + MINUTE }), RUNNING)).toEqual({ of: 'a', isOut: false });
      expect(after(buying('b', later, 7, { begun: true }), RUNNING)).toBeNull();
    });

    it('is another order with less done, or less paid', () => {
      const later = T + REOPENED_MS + SECOND;
      expect(after(buying('b', later, 3, { begun: false }), RUNNING)).toBeNull();
      expect(after(buying('b', later, 4, { begun: false, spent: 7_999_999 }), RUNNING)).toBeNull();
      expect(after(buying('b', later, 3, { begun: false, spent: 8_000_000 }), RUNNING)).toBeNull();
    });

    // Cancelled and given again for another price while the slots looked empty, or bought up to there at once: nobody can
    // tell, so nothing is left out without a question.
    it('changed its price while the slots looked empty: it counts, and is asked about', () => {
      const soon = T + 40 * SECOND;
      expect(after(buying('b', soon, 4, { listed: 2_100_000 }), RUNNING)).toEqual({ of: 'a', isOut: false });
      expect(after(buying('b', soon, 6, { listed: 1_900_000, total: 8, begun: false }), RUNNING)).toEqual({ of: 'a', isOut: false });
      // Not after more than five minutes, and never as another item or the other side.
      expect(after(buying('b', T + REOPENED_MS + 1, 4, { listed: 2_100_000, begun: false }), RUNNING)).toBeNull();
      expect(after(buying('b', soon, 4, { listed: 2_100_000, itemId: BOW }), RUNNING)).toBeNull();
      expect(after(buying('b', soon, 4, { listed: 2_100_000, side: 'sell' }), RUNNING)).toBeNull();
      expect(after(buying('b', soon, 3, { listed: 2_100_000 }), RUNNING)).toBeNull();
      // Nor where its time says it was there before the other one left: then nothing says that it came soon.
      expect(after(buying('b', T - MINUTE, 4, { listed: 2_100_000, inSlot: true, closedAt: null }), RUNNING)).toBeNull();
    });

    // Something else stood in its slot since. Whatever stands there now was given after that.
    it('has no repeat where its end was not seen', () => {
      const unseen = { ...RUNNING, closedAt: null };
      expect(after(buying('b', T + 40 * SECOND, 4, { begun: false }), unseen)).toBeNull();
      expect(after(buying('b', T + DAY, 4, { begun: false }), unseen)).toBeNull();
    });
  });

  describe('the order of a slot', () => {
    const b = bought('b', T + 40 * SECOND);
    const c = bought('c', b.closedAt + 40 * SECOND);

    // Two books of one account that were joined have what the other one saw at the end, however old.
    it('is the order in which they were first seen, not the one of the book', () => {
      const expected = { b: { of: 'a', isOut: true }, c: { of: 'a', isOut: true } };
      for (const offers of [[A, b, c], [c, b, A], [b, A, c], [c, A, b]]) expect(repeats(offers)).toEqual(expected);
    });

    // By the clock it was there an hour before the other one. But it stands in the slot now, so it is the last of them.
    it('the clock went back an hour: the one in the slot is the last, it counts, and is asked about', () => {
      const back = bought('b', T - HOUR, { inSlot: true, closedAt: null });
      expect(repeats([A, back])).toEqual({ b: { of: 'a', isOut: false } });
      expect(repeats([back, A])).toEqual({ b: { of: 'a', isOut: false } });
      // Set back by five minutes only, its time lies between the two times of the other one.
      const little = bought('b', T - 5 * MINUTE, { inSlot: true, closedAt: null });
      expect(repeats([A, little])).toEqual({ b: { of: 'a', isOut: false } });
      expect(repeats([A, bought('b', T - 5 * MINUTE)])).toEqual({ b: { of: 'a', isOut: false } });
      // Out of its slot there is nothing to say that it came later: it was there before, as its time says.
      expect(repeats([A, bought('b', T - HOUR, { closedAt: T - HOUR + MINUTE })])).toEqual({});
    });

    it('where the one before left its slot at a time nobody knows, the next counts, and is asked about unless seen to begin', () => {
      const lost = { ...A, closedAt: null };
      expect(after(bought('b', T + 40 * SECOND, { begun: false }), lost)).toEqual({ of: 'a', isOut: false });
      expect(after(bought('b', T + 40 * SECOND, { begun: true }), lost)).toBeNull();
    });
  });

  it('refuses what is no list of offers, and what cannot say when one was left out', () => {
    expect(() => repeatsOf(null, { leftOutAt: () => null })).toThrow(TypeError);
    expect(() => repeatsOf([A])).toThrow(TypeError);
    expect(() => repeatsOf([A], {})).toThrow(TypeError);
    expect(() => repeatsOf([A], { leftOutAt: WORD })).toThrow(TypeError);
  });

  it('changes nothing it is given, and asks for the time of those only that were left out', () => {
    const offers = Object.freeze([A, bought('b', T + 40 * SECOND), bought('x', T, { slot: 3 })].map(Object.freeze));
    const asked = [];
    const found = repeatsOf(offers, {
      leftOutAt: (offer) => {
        asked.push(offer.id);
        return WORD;
      },
    });
    expect(found).toBeInstanceOf(Map);
    expect([...found.keys()]).toEqual(['b']);
    expect(new Set(asked)).toEqual(new Set(['a']));
  });
});
