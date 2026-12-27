import { describe, expect, it } from 'vitest';
import { randomCourse } from '../../../scripts/ge-check/courses.mjs';
import { followLooks } from '../../../scripts/ge-check/measure.mjs';
import { REOPENED_MS } from '../../../src/shared/portfolio/book.js';
import { repeatsOf } from '../../../src/shared/portfolio/repeats.js';
import { STATES, stateOf, twinsOf } from '../../../src/shared/portfolio/states.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const T = Date.UTC(2026, 11, 20, 12);
const WHIP = 4151;
const BOW = 20997;
const LONG = 240_000;

// One Whip bought for 2,000,000 in slot 0: seen complete at `at`, and out of its slot a minute later unless told otherwise.
const bought = (id, at, fields = {}) => ({
  id, slot: 0, side: 'buy', itemId: WHIP, listed: 2_000_000, total: 1, done: 1, spent: 2_000_000, tax: 0, state: 'finished',
  at, lastAt: at, begun: true, inSlot: false, closedAt: at + MINUTE, counted: 'auto', ...fields,
});
const A = bought('a', T - 10 * MINUTE, { closedAt: T });
const twins = (offers) => Object.fromEntries(twinsOf(offers));
// What B, the one offer after `a`, is the twin of.
const twinOf = (b, a = A) => twins([a, b])[b.id] ?? null;

describe('twinsOf', () => {
  it('finds none in a book of offers that have nothing to do with each other', () => {
    expect(twinsOf([])).toEqual(new Map());
    expect(twins([A, bought('b', T + 40 * SECOND, { itemId: BOW })])).toEqual({});
  });

  // Collected and given again at once, or one offer that GearScape wrote down twice after the slots looked empty: nobody can
  // tell the two apart.
  it('a finished offer that is there again, complete, soon after it left its slot, may be the same one', () => {
    expect(twins([A, bought('b', T + 40 * SECOND)])).toEqual({ b: 'a' });
    expect(twinOf(bought('b', T + 40 * SECOND, { begun: false, inSlot: true, closedAt: null }))).toBe('a');
    expect(twinOf(bought('b', T + 40 * SECOND), { ...A, state: 'cancelled' })).toBe('a');
  });

  it('counts from when the one before left its slot: at once, up to five minutes, and not a millisecond more', () => {
    expect(twinOf(bought('b', T))).toBe('a');
    expect(twinOf(bought('b', T + REOPENED_MS))).toBe('a');
    expect(twinOf(bought('b', T + REOPENED_MS + 1))).toBeNull();
    expect(twinOf(bought('b', T - 1))).toBeNull();
    expect(twinOf(bought('b', T + 40 * SECOND), { ...A, closedAt: null })).toBeNull();
    // Nor where nobody knows when it left, however the numbers of the two times fall.
    expect(twinOf(bought('b', SECOND), { ...A, at: 0, lastAt: 0, closedAt: null })).toBeNull();
  });

  it('is none where the later one has an answer, is still running, or was watched while it filled', () => {
    expect(twinOf(bought('b', T + 40 * SECOND, { counted: 'yes' }))).toBeNull();
    expect(twinOf(bought('b', T + 40 * SECOND, { counted: 'no' }))).toBeNull();
    expect(twinOf(bought('b', T + 40 * SECOND, { state: 'running' }))).toBeNull();
    expect(twinOf(bought('b', T + 40 * SECOND, { lastAt: T + 50 * SECOND }))).toBeNull();
  });

  it('is none where the one before was running, or was left out', () => {
    expect(twinOf(bought('b', T + 40 * SECOND), { ...A, state: 'running' })).toBeNull();
    expect(twinOf(bought('b', T + 40 * SECOND), { ...A, counted: 'no' })).toBeNull();
    // One the player said to count is still one that may be there twice with the next.
    expect(twinOf(bought('b', T + 40 * SECOND), { ...A, counted: 'yes' })).toBe('a');
  });

  it('is none where the two do not ask the same, or ended with another count or for other money', () => {
    for (const other of [{ side: 'sell' }, { itemId: BOW }, { listed: 2_000_001 }, { total: 2 }, { done: 2 }, { spent: 1_999_999 }]) {
      expect(twinOf(bought('b', T + 40 * SECOND, other)), JSON.stringify(other)).toBeNull();
    }
  });

  it('goes by the slot: another offer in between ends it, and another slot is another place', () => {
    const bow = bought('x', T + 20 * SECOND, { itemId: BOW, closedAt: T + 30 * SECOND });
    expect(twins([A, bow, bought('b', T + 40 * SECOND)])).toEqual({});
    expect(twins([A, bought('x', T + 20 * SECOND, { slot: 1, itemId: BOW }), bought('b', T + 40 * SECOND)])).toEqual({ b: 'a' });
    expect(twinOf(bought('b', T + 40 * SECOND, { slot: 1 }))).toBeNull();
  });

  it('each is held against the one just before it, in the order they were first seen, not the one of the book', () => {
    const b = bought('b', T + 40 * SECOND);
    const c = bought('c', b.closedAt + 40 * SECOND);
    for (const offers of [[A, b, c], [c, b, A], [b, c, A]]) expect(twins(offers)).toEqual({ b: 'a', c: 'b' });
  });

  // One purchase that was written down three times. The player leaves out the one in the middle: the other two still count, and
  // are still the same one.
  it('of three, leaving out the middle one keeps the question at the third, now about the first', () => {
    const b = bought('b', T + 2 * MINUTE, { counted: 'no' });
    const c = bought('c', b.closedAt + 2 * MINUTE);
    const d = bought('d', c.closedAt + 2 * MINUTE);
    expect(twins([A, b, c, d])).toEqual({ c: 'a', d: 'c' });
    expect(twins([A, b, { ...c, counted: 'no' }, d])).toEqual({ d: 'a' });
    // With all before it left out there is none that it could be the same as.
    expect(twins([{ ...A, counted: 'no' }, b, c])).toEqual({});
  });

  it('it goes over one that was left out only where each of them came just after the one before', () => {
    const b = bought('b', T + 2 * MINUTE, { counted: 'no' });
    const c = bought('c', b.closedAt + 2 * MINUTE);
    const of = (first, middle, last) => twins([first, middle, last])[last.id] ?? null;
    expect(of(A, b, c)).toBe('a');
    // Five minutes are counted from the one that left the slot last, and not from the first.
    expect(of(A, { ...b, closedAt: T + 4 * MINUTE }, { ...c, at: T + 9 * MINUTE, lastAt: T + 9 * MINUTE })).toBe('a');
    expect(of(A, b, bought('c', b.closedAt + REOPENED_MS + 1))).toBeNull();
    // The one in the middle is another purchase, was running, or was watched while it filled.
    const late = bought('b', T + REOPENED_MS + 1, { counted: 'no' });
    expect(of(A, late, bought('c', late.closedAt + 2 * MINUTE))).toBeNull();
    for (const other of [{ itemId: BOW }, { state: 'running' }, { lastAt: T + 3 * MINUTE - 1 }, { closedAt: null }]) expect(of(A, { ...b, ...other }, c), JSON.stringify(other)).toBeNull();
  });

  it('refuses what is no list of offers, and changes nothing it is given', () => {
    expect(() => twinsOf(null)).toThrow(TypeError);
    expect(() => twinsOf({})).toThrow(TypeError);
    const offers = Object.freeze([A, bought('b', T + 40 * SECOND)].map(Object.freeze));
    expect(twinsOf(offers)).toBeInstanceOf(Map);
  });
});

describe('stateOf', () => {
  const IN_SLOT = bought('o', T, { inSlot: true, closedAt: null });
  const GONE = bought('o', T, { total: 10, done: 4, spent: 8_000_000, state: 'running', closedAt: T + MINUTE });
  const UNSEEN = { ...GONE, closedAt: null };
  // A row of the history as cost.js gives it, of an offer unless told otherwise.
  const row = (fields = {}) => ({ kind: 'offer', counted: 'auto', near: false, ...fields });
  const of = (rowFields, { offer = A, repeat = null, isTwin = false, hasWord = false } = {}) => stateOf(row(rowFields), { offer, repeat, isTwin, hasWord });

  it('knows four states', () => {
    expect(STATES).toEqual(['confirmed', 'twice', 'missing', 'corrected']);
    expect(Object.isFrozen(STATES)).toBe(true);
  });

  it('typed by the player, in Bank or in My Trades: corrected', () => {
    expect(stateOf(row({ kind: 'typed' }), {})).toBe('corrected');
    expect(stateOf(row({ kind: 'trade', counted: null }), {})).toBe('corrected');
    expect(stateOf(row({ kind: 'typed', near: true }), {})).toBe('corrected');
    expect(stateOf(row({ kind: 'typed', counted: 'no' }))).toBe('corrected');
  });

  it('an offer the player answered about, or chose a market for: corrected', () => {
    expect(of({ counted: 'yes' })).toBe('corrected');
    expect(of({ counted: 'no' })).toBe('corrected');
    expect(of({}, { hasWord: true })).toBe('corrected');
    // Whatever else is true of it.
    expect(of({ counted: 'no', near: true }, { isTwin: true, repeat: { of: 'x', isOut: true }, offer: GONE })).toBe('corrected');
    expect(of({ near: true }, { hasWord: true, isTwin: true, offer: GONE })).toBe('corrected');
  });

  // GearScape left it out by itself, the player said nothing of it. So it is not called corrected: a purchase may be missing.
  it('left out by itself as one that was left out before: missing', () => {
    expect(of({}, { repeat: { of: 'a', isOut: true } })).toBe('missing');
    expect(of({ near: true }, { repeat: { of: 'a', isOut: true }, isTwin: true })).toBe('missing');
  });

  it('one that may be the one the player added, a twin, or one that is asked about: twice', () => {
    expect(of({ near: true })).toBe('twice');
    expect(of({}, { isTwin: true })).toBe('twice');
    expect(of({}, { repeat: { of: 'a', isOut: false } })).toBe('twice');
  });

  it('one that may be the one you added is twice, also when its end was not seen', () => {
    expect(of({ near: true }, { offer: UNSEEN })).toBe('twice');
    expect(of({}, { offer: UNSEEN, isTwin: true })).toBe('twice');
    expect(of({}, { offer: GONE, repeat: { of: 'a', isOut: false } })).toBe('twice');
  });

  it('still being bought when it was last seen, and gone from its slot: missing', () => {
    expect(of({}, { offer: GONE })).toBe('missing');
    expect(of({}, { offer: UNSEEN })).toBe('missing');
  });

  it('everything else: confirmed', () => {
    expect(of({})).toBe('confirmed');
    expect(of({}, { offer: IN_SLOT })).toBe('confirmed');
    expect(of({}, { offer: { ...GONE, inSlot: true, closedAt: null } })).toBe('confirmed');
    expect(of({}, { offer: { ...GONE, state: 'cancelled' } })).toBe('confirmed');
    expect(of({}, { offer: A, repeat: null, isTwin: false, hasWord: false })).toBe('confirmed');
  });

  it('refuses a row of a kind it does not know, and an offer row without its offer', () => {
    expect(() => stateOf(row({ kind: 'gift' }), { offer: A })).toThrow(TypeError);
    expect(() => stateOf(null, { offer: A })).toThrow(TypeError);
    expect(() => stateOf(row(), {})).toThrow(/needs the offer of the book/);
    expect(() => stateOf(row())).toThrow(/needs the offer of the book/);
    expect(() => stateOf(row({ kind: 'gift' }), { offer: A })).toThrow(/a row of the history/);
  });

  // Made-up evenings, not a real client: this says that the rules hold for every record such evenings leave, not that the
  // records are right.
  it('every record of 300 made-up evenings is in exactly one state, and three of the four are met', async () => {
    const met = Object.fromEntries(STATES.map((state) => [state, 0]));
    let records = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      const { offers } = await followLooks(randomCourse(seed).looks);
      const [twinned, repeats] = [twinsOf(offers), repeatsOf(offers, { leftOutAt: () => null })];
      expect(repeats.size).toBe(0);
      for (const offer of offers) {
        const state = stateOf(row({ counted: offer.counted }), { offer, repeat: repeats.get(offer.id) ?? null, isTwin: twinned.has(offer.id), hasWord: false });
        expect(STATES).toContain(state);
        met[state] += 1;
        records += 1;
      }
      // A twin names a record of the same book, of the same slot, that stands before it.
      for (const [id, before] of twinned) {
        const [later, earlier] = [offers.find((offer) => offer.id === id), offers.find((offer) => offer.id === before)];
        expect(earlier.slot).toBe(later.slot);
        expect(later.at - earlier.closedAt).toBeGreaterThanOrEqual(0);
        expect(later.at - earlier.closedAt).toBeLessThanOrEqual(REOPENED_MS);
      }
    }
    expect(records).toBeGreaterThan(1000);
    expect(Object.values(met).reduce((sum, count) => sum + count, 0)).toBe(records);
    // Nobody presses anything in these evenings, so nothing is corrected. The other three all occur.
    expect(met.corrected).toBe(0);
    for (const state of ['confirmed', 'twice', 'missing']) expect(met[state], state).toBeGreaterThan(0);
  }, LONG);
});
