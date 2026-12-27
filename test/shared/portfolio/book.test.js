import { describe, expect, it } from 'vitest';
import {
  BOOK_ERRORS,
  BOOK_LIMITS,
  BOOK_VERSION,
  BookError,
  addEntry,
  cleanBook,
  emptyBook,
  mergeBooks,
  removeEntry,
  seeOffers,
  setCounted,
  setMark,
} from '../../../src/shared/portfolio/book.js';
import { cutsOf } from '../../../src/shared/portfolio/cuts.js';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const NOW = new Date(2026, 11, 20, 12).getTime();
const WHIP = 4151;
const BOW = 20997;
const BRONZE_ARROW = 882; // gear the Grand Exchange takes no tax for
const LOBSTER = 379;
const isGear = (id) => [WHIP, BOW, BRONZE_ARROW].includes(id);

// Ids in the order they are asked for, so that a run is the same every time.
function counter(prefix) {
  let last = 0;
  return () => `${prefix}${(last += 1)}`;
}

const PAID = { side: 'buy', itemId: WHIP, quantity: 1, price: 2_000_000, day: '2026-12-01' };
const add = (book, fields = {}, id = 'e1') => addEntry(book, { ...PAID, ...fields }, { now: NOW, id });

// The code of the BookError that `work` throws; anything else it throws, or nothing, is a failure.
function codeOf(work) {
  try {
    work();
  } catch (error) {
    if (error instanceof BookError) return error.code;
    throw error;
  }
  return 'nothing thrown';
}

// One filled slot of a snapshot: 10 whips asked for at 2M each, `done` of them bought.
const buying = (done, fields = {}) => ({
  slot: 0, side: 'buy', itemId: WHIP, listed: 2_000_000, total: 10, done, spent: done * 2_000_000, state: 'running', ...fields,
});

// GearScape looking at the Grand Exchange, minute after minute. looks: the filled slots of each snapshot, LOGIN
// standing between two that do not follow on each other. → the book.
const LOGIN = Symbol('login');
// A slot is empty for sure once two snapshots in a row show it so.
const EMPTIED = [[], []];
// isSpokenFor: given on to seeOffers() where a test has one, so that the others show what holds without it.
function watch(looks, { book = emptyBook(), newId = counter('o'), from = NOW, isSpokenFor } = {}) {
  const more = isSpokenFor === undefined ? {} : { isSpokenFor };
  return looks.reduce((seen, offers, index) => {
    if (offers === LOGIN) return seen;
    const isFirst = (place) => place === 0 || looks[place - 1] === LOGIN;
    const before = isFirst(index) ? null : looks[index - 1];
    const loginBefore = before !== null && isFirst(index - 1);
    return seeOffers(seen, { at: from + index * MINUTE, offers }, { before, loginBefore, isGear, newId, ...more });
  }, book);
}

describe('BookError', () => {
  it('carries a code of the list, and says no more than that', () => {
    expect(BOOK_ERRORS).toEqual(['no-entry', 'no-item', 'bad-quantity', 'bad-price', 'bad-day', 'full']);
    const error = new BookError('full');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('BookError');
    expect(error.code).toBe('full');
  });
});

describe('emptyBook', () => {
  it('holds nothing', () => {
    expect(BOOK_VERSION).toBe(1);
    expect(emptyBook()).toEqual({ entries: [], offers: [], marks: {} });
  });
});

describe('addEntry', () => {
  it('writes down a purchase and leaves the book it was given alone', () => {
    const before = emptyBook();
    const { book, entry } = add(before);
    expect(entry).toEqual({
      id: 'e1', side: 'buy', itemId: WHIP, quantity: 1, price: 2_000_000, day: '2026-12-01', tax: 0, recordedAt: NOW, ofOwned: 0, ownedThen: 0, counted: 'auto',
    });
    expect(book).toEqual({ entries: [entry], offers: [], marks: {} });
    expect(before).toEqual(emptyBook());
  });

  it('fixes the tax of a sale for the whole sale, by the rule of the game', () => {
    const taxOf = (fields) => add(emptyBook(), { side: 'sell', ...fields }).entry.tax;
    expect(taxOf({ quantity: 3, price: 2_000_000 })).toBe(120_000); // 3 x 40,000
    expect(taxOf({ itemId: BOW, quantity: 2, price: 1_500_000_000 })).toBe(10_000_000); // 5M is the most for one
    expect(taxOf({ itemId: BRONZE_ARROW, quantity: 1000, price: 100 })).toBe(0);
  });

  it('takes a purchase and a sale without a day', () => {
    expect(add(emptyBook(), { day: null }).entry.day).toBeNull();
    expect(add(emptyBook(), { day: undefined, side: 'sell' }).entry.day).toBeNull();
  });

  it('takes every day from the first of the game to today', () => {
    for (const day of ['2013-02-22', '2026-12-20']) expect(add(emptyBook(), { day }).entry.day).toBe(day);
    for (const day of ['2013-02-21', '2026-12-21', '2026-02-30', '20.12.2026', '', 20261220]) {
      expect(codeOf(() => add(emptyBook(), { day })), String(day)).toBe('bad-day');
    }
  });

  it('refuses what is no item, no quantity and no price', () => {
    for (const itemId of [0, -1, 1.5, '4151', null, undefined]) expect(codeOf(() => add(emptyBook(), { itemId }))).toBe('no-item');
    for (const quantity of [0, -1, 1.5, '1', null, BOOK_LIMITS.quantity + 1]) {
      expect(codeOf(() => add(emptyBook(), { quantity })), String(quantity)).toBe('bad-quantity');
    }
    for (const price of [0, -1, 1.5, '1', null, BOOK_LIMITS.price + 1]) {
      expect(codeOf(() => add(emptyBook(), { price })), String(price)).toBe('bad-price');
    }
    expect(codeOf(() => add(emptyBook(), { quantity: 2, price: BOOK_LIMITS.worth }))).toBe('bad-price');
    expect(add(emptyBook(), { quantity: BOOK_LIMITS.quantity, price: 1 }).entry.quantity).toBe(BOOK_LIMITS.quantity);
    expect(add(emptyBook(), { price: BOOK_LIMITS.price }).entry.price).toBe(BOOK_LIMITS.price);
  });

  it('keeps of how many owned ones a purchase gives the price, at most its quantity', () => {
    const kept = (fields) => add(emptyBook(), fields).entry.ofOwned;
    expect([0, 1, 2, 3, 50].map((ofOwned) => kept({ quantity: 2, ofOwned }))).toEqual([0, 1, 2, 2, 2]);
    // A sale is of none that are there.
    expect(kept({ side: 'sell', quantity: 2, ofOwned: 2 })).toBe(0);
    for (const ofOwned of [-1, 1.5, null, '1']) expect(() => kept({ ofOwned }), String(ofOwned)).toThrow(TypeError);
  });

  it('keeps how many were there when a purchase was typed, however many it is of', () => {
    const kept = (fields) => add(emptyBook(), fields).entry.ownedThen;
    expect([0, 1, 5].map((ownedThen) => kept({ quantity: 2, ownedThen }))).toEqual([0, 1, 5]);
    // At least those that it gives the price of.
    expect(kept({ quantity: 2, ofOwned: 3 })).toBe(3);
    expect(kept({ side: 'sell', ofOwned: 2, ownedThen: 5 })).toBe(0);
    for (const ownedThen of [-1, 1.5, null, '1']) expect(() => kept({ ownedThen }), String(ownedThen)).toThrow(TypeError);
  });

  it('is a mistake in the code without a side, a time or an id', () => {
    expect(() => add(emptyBook(), { side: 'gift' })).toThrow(TypeError);
    for (const stamp of [{ now: NOW, id: '' }, { now: NOW }, { now: 1.5, id: 'e1' }, { id: 'e1' }]) {
      expect(() => addEntry(emptyBook(), PAID, stamp)).toThrow(TypeError);
    }
  });

  it('refuses one record more than a book may hold', () => {
    const { entry } = add(emptyBook());
    const entries = Array.from({ length: BOOK_LIMITS.entries }, (_, index) => ({ ...entry, id: `n${index}` }));
    expect(codeOf(() => add({ ...emptyBook(), entries }))).toBe('full');
    expect(add({ ...emptyBook(), entries: entries.slice(1) }).book.entries).toHaveLength(BOOK_LIMITS.entries);
  });
});

describe('removeEntry', () => {
  it('takes one typed record out', () => {
    const both = add(add(emptyBook()).book, { price: 5 }, 'e2').book;
    expect(removeEntry(both, 'e1').book.entries.map(({ id }) => id)).toEqual(['e2']);
    expect(both.entries).toHaveLength(2);
  });

  it('refuses a record that is not there, and an offer, which can only be left out', () => {
    const book = watch([[buying(1)]]);
    expect(codeOf(() => removeEntry(book, 'e9'))).toBe('no-entry');
    expect(codeOf(() => removeEntry(book, 'o1'))).toBe('no-entry');
  });
});

describe('setCounted', () => {
  it('keeps what the player said of a typed record and of a seen offer', () => {
    const book = watch([[buying(1)]], { book: add(emptyBook()).book });
    expect(setCounted(book, 'e1', 'no').book.entries[0].counted).toBe('no');
    expect(setCounted(book, 'o1', 'yes').book.offers[0].counted).toBe('yes');
    expect(book.entries[0].counted).toBe('auto');
    expect(book.offers[0].counted).toBe('auto');
  });

  it('is the book itself when it is so already', () => {
    const { book } = add(emptyBook());
    expect(setCounted(book, 'e1', 'auto').book).toBe(book);
  });

  it('refuses a record that is not there, and an answer that is none', () => {
    expect(codeOf(() => setCounted(emptyBook(), 'e1', 'yes'))).toBe('no-entry');
    expect(() => setCounted(add(emptyBook()).book, 'e1', 'maybe')).toThrow(TypeError);
  });
});

describe('setMark', () => {
  it('changes only what is given', () => {
    const kept = setMark(emptyBook(), WHIP, { keep: true }).book;
    expect(kept.marks).toEqual({ [WHIP]: { keep: true, cost: null } });
    const both = setMark(kept, WHIP, { cost: 'drop' }).book;
    expect(both.marks).toEqual({ [WHIP]: { keep: true, cost: 'drop' } });
    expect(setMark(both, WHIP, { keep: false }).book.marks).toEqual({ [WHIP]: { keep: false, cost: 'drop' } });
    expect(setMark(both, BOW, { cost: 'forgotten' }).book.marks).toEqual({
      [WHIP]: { keep: true, cost: 'drop' }, [BOW]: { keep: false, cost: 'forgotten' },
    });
  });

  it('takes a mark away once nothing is in it', () => {
    const kept = setMark(emptyBook(), WHIP, { keep: true }).book;
    expect(setMark(kept, WHIP, { keep: false }).book.marks).toEqual({});
    expect(kept.marks).toEqual({ [WHIP]: { keep: true, cost: null } });
  });

  it('is the book itself when nothing changes', () => {
    const book = emptyBook();
    expect(setMark(book, WHIP, { keep: false }).book).toBe(book);
    const kept = setMark(book, WHIP, { keep: true }).book;
    expect(setMark(kept, WHIP, { keep: true, cost: null }).book).toBe(kept);
  });

  it('refuses what is no item, and a mark that is none', () => {
    expect(codeOf(() => setMark(emptyBook(), 0, { keep: true }))).toBe('no-item');
    expect(() => setMark(emptyBook(), WHIP, { keep: 'yes' })).toThrow(TypeError);
    expect(() => setMark(emptyBook(), WHIP, { cost: 'gift' })).toThrow(TypeError);
  });
});

describe('seeOffers', () => {
  it('writes an offer down once something of it was bought', () => {
    const before = emptyBook();
    expect(watch([[buying(0)]], { book: before })).toBe(before);
    const book = watch([[buying(0)], [buying(3, { spent: 5_900_000 })]]);
    expect(book.offers).toEqual([{
      id: 'o1', slot: 0, side: 'buy', itemId: WHIP, listed: 2_000_000, total: 10, done: 3, spent: 5_900_000, tax: 0, state: 'running',
      at: NOW + MINUTE, lastAt: NOW + MINUTE, begun: true, inSlot: true, closedAt: null, counted: 'auto',
    }]);
    expect(before).toEqual(emptyBook());
  });

  it('is the same book as long as the offers show the same', () => {
    const book = watch([[buying(3)]]);
    expect(watch([[buying(3)], [buying(3)]], { book, from: NOW + DAY })).toBe(book);
    const done = watch([[buying(10, { state: 'finished' })]]);
    expect(watch([[buying(10, { state: 'finished' })]], { book: done, from: NOW + DAY })).toBe(done);
  });

  it('follows an offer as it grows, and keeps when it was first seen', () => {
    const { offers } = watch([[buying(3)], [buying(3)], [buying(7)], [buying(10, { state: 'finished' })]]);
    expect(offers).toHaveLength(1);
    expect(offers[0]).toMatchObject({ id: 'o1', done: 10, spent: 20_000_000, state: 'finished', at: NOW, lastAt: NOW + 3 * MINUTE });
  });

  it('does not take the end of an offer for growth', () => {
    const { offers } = watch([[buying(3)], [buying(3, { state: 'cancelled' })]]);
    expect(offers).toEqual([expect.objectContaining({ done: 3, state: 'cancelled', at: NOW, lastAt: NOW, inSlot: true })]);
  });

  it('knows that an offer began when the snapshot before shows its slot empty, or nothing done of it', () => {
    const begun = (looks) => watch(looks).offers.at(-1).begun;
    expect(begun([[], [], [buying(3)]])).toBe(true);
    expect(begun([[buying(1, { slot: 5 })], [buying(1, { slot: 5 }), buying(3)]])).toBe(true);
    expect(begun([[buying(0)], [buying(3)]])).toBe(true);
    // The price can be modified while nothing was bought yet.
    expect(begun([[buying(0, { listed: 1_900_000 })], [buying(3)]])).toBe(true);
    // It stays so as the offer grows.
    expect(begun([[], [], [buying(3)], LOGIN, [buying(4)]])).toBe(true);
  });

  // After a login every slot looks empty for a moment, also that of an offer which stood there for months.
  it('does not take the empty Grand Exchange of a login for proof that an offer began afterwards', () => {
    const begun = (looks) => watch(looks).offers.at(-1).begun;
    expect(begun([[], [buying(3)]])).toBe(false);
    expect(begun([[], [], LOGIN, [], [buying(3)]])).toBe(false);
    // A slot that is filled in it shows that it was no such moment, whatever stands there.
    expect(begun([[buying(0, { slot: 5, itemId: LOBSTER })], [buying(3)]])).toBe(true);
    expect(begun([[buying(1, { slot: 5, state: 'EMPTY' })], [buying(3)]])).toBe(true);
    // Nor does it close the offer that is known from the slot, as long as it is the only one that says so.
    expect(watch([[buying(3)], LOGIN, [], [buying(4)]]).offers).toMatchObject([{ id: 'o1', done: 4, inSlot: true }]);
  });

  // It may have stood there for months.
  it('says that it did not see an offer begin which is there in the first snapshot of a session', () => {
    expect(watch([[buying(3)], [buying(4)]]).offers).toEqual([expect.objectContaining({ done: 4, begun: false })]);
    expect(watch([[], LOGIN, [buying(3)]]).offers).toMatchObject([{ begun: false }]);
    expect(watch([[buying(0)], LOGIN, [buying(3)]]).offers).toMatchObject([{ begun: false }]);
  });

  it('does not know that an offer began where the snapshot before shows something else in the slot, or nothing readable', () => {
    for (const other of [buying(0, { side: 'sell' }), buying(0, { itemId: LOBSTER }), buying(2, { itemId: BOW }), buying(0, { total: 0 })]) {
      expect(watch([[other], [buying(3)]]).offers.at(-1)).toMatchObject({ itemId: WHIP, side: 'buy', begun: false });
    }
  });

  it('knows an offer again whose price or total was modified', () => {
    const { offers } = watch([[buying(4)], [buying(4, { listed: 2_100_000, total: 12 })], [buying(5, { listed: 2_100_000, total: 12, spent: 10_100_000 })]]);
    expect(offers).toEqual([expect.objectContaining({ id: 'o1', listed: 2_100_000, total: 12, done: 5, spent: 10_100_000 })]);
  });

  it('takes an offer that shows less than before for a new one', () => {
    const fewer = watch([[buying(4)], [buying(3)]]).offers;
    expect(fewer).toMatchObject([{ id: 'o1', done: 4, inSlot: false }, { id: 'o2', done: 3, inSlot: true, begun: false }]);
    const cheaper = watch([[buying(4)], [buying(4, { spent: 7_000_000 })]]).offers;
    expect(cheaper).toMatchObject([{ id: 'o1', spent: 8_000_000, inSlot: false }, { id: 'o2', spent: 7_000_000, inSlot: true }]);
  });

  it('takes the other side and another item in the slot for a new one', () => {
    for (const other of [{ side: 'sell' }, { itemId: BOW }]) {
      expect(watch([[buying(4)], [buying(5, other)]]).offers).toMatchObject([{ id: 'o1', done: 4, inSlot: false }, { id: 'o2', done: 5 }]);
    }
  });

  it('takes a finished offer with other numbers for a new one', () => {
    const { offers } = watch([[buying(10, { state: 'finished' })], [buying(10, { state: 'finished', spent: 19_000_000 })]]);
    expect(offers).toMatchObject([{ id: 'o1', spent: 20_000_000, inSlot: false }, { id: 'o2', spent: 19_000_000, inSlot: true }]);
  });

  it('counts an order that is given again after the first was taken out of its slot', () => {
    const bought = [buying(10, { state: 'finished' })];
    const { offers } = watch([bought, ...EMPTIED, bought]);
    expect(offers).toMatchObject([{ id: 'o1', done: 10, inSlot: false, closedAt: NOW + 2 * MINUTE }, { id: 'o2', done: 10, inSlot: true, begun: true }]);
  });

  it('counts an order that is given again and seen running, also where the slot was never seen empty', () => {
    const { offers } = watch([[buying(10, { state: 'finished' })], [buying(0)], [buying(10, { state: 'finished' })]]);
    expect(offers).toMatchObject([{ id: 'o1', inSlot: false }, { id: 'o2', inSlot: true }]);
    // Seen again only when more was bought than before.
    const cancelled = watch([[buying(4, { state: 'cancelled' })], [buying(5)]]).offers;
    expect(cancelled).toMatchObject([{ id: 'o1', done: 4, inSlot: false }, { id: 'o2', done: 5, inSlot: true }]);
  });

  // A known limit: nothing in the snapshots tells the two apart.
  it('takes the same order given again while GearScape was closed for the first one', () => {
    const bought = [buying(10, { state: 'finished' })];
    const book = watch([bought]);
    expect(watch([[], LOGIN, bought, bought], { book, from: NOW + 7 * DAY })).toBe(book);
  });

  // RuneLite fills the slots a moment after the login, and one snapshot can fall in between.
  it('does not take a single empty Grand Exchange for the end of an offer', () => {
    for (const looks of [[[buying(4)], [], [buying(5)]], [[buying(4)], LOGIN, [], [buying(5)]], [[buying(4)], LOGIN, [], LOGIN, [], LOGIN, [buying(5)]]]) {
      expect(watch([[], [], ...looks]).offers).toEqual([expect.objectContaining({ id: 'o1', done: 5, inSlot: true, begun: true })]);
    }
    const finished = [buying(10, { state: 'finished' })];
    expect(watch([finished, [], finished]).offers).toEqual([expect.objectContaining({ id: 'o1', inSlot: true })]);
  });

  it('closes an offer when its slot is empty twice in a row', () => {
    const { offers } = watch([[buying(4)], ...EMPTIED]);
    expect(offers).toEqual([expect.objectContaining({ id: 'o1', done: 4, state: 'running', inSlot: false, closedAt: NOW + 2 * MINUTE })]);
  });

  // After a login every slot looks empty. So this tells one that was collected from one that only looked gone (repeats.js).
  it('says of an offer that it left its slot alone, where another slot was filled at that look', () => {
    const lobsters = { slot: 3, side: 'buy', itemId: LOBSTER, listed: 150, total: 100, done: 3, spent: 450, state: 'running' };
    const last = (looks) => watch(looks).offers.find(({ id }) => id === 'o1');
    expect(last([[buying(4), lobsters], [lobsters], [lobsters]])).toMatchObject({ inSlot: false, leftAlone: true });
    expect(last([[buying(10, { state: 'finished' })], [], [lobsters]])).toMatchObject({ inSlot: false, leftAlone: true });
    // Something else in the very slot is another one as well.
    expect(last([[buying(10, { state: 'finished' })], [{ ...lobsters, slot: 0 }]])).toMatchObject({ inSlot: false, leftAlone: true });
    for (const looks of [[[buying(4), lobsters], ...EMPTIED], [[buying(4)], ...EMPTIED], [[buying(4)]]]) expect(last(looks)).not.toHaveProperty('leftAlone');
  });

  it('says so no more of an offer that stands there again', () => {
    const lobsters = { slot: 3, side: 'buy', itemId: LOBSTER, listed: 150, total: 100, done: 3, spent: 450, state: 'running' };
    const { offers } = watch([[buying(4), lobsters], [lobsters], [lobsters], [buying(4), lobsters]]);
    expect(offers).toMatchObject([{ id: 'o1', inSlot: true, closedAt: null }]);
    expect(offers[0]).not.toHaveProperty('leftAlone');
  });

  it('keeps the moment an offer was closed, and is the same book while the slot stays empty', () => {
    const closed = watch([[buying(4)], ...EMPTIED]);
    expect(watch([[], [], [], [buying(1, { slot: 5, itemId: LOBSTER })]], { book: closed, from: NOW + DAY })).toBe(closed);
  });

  // Whether it was cancelled or went on filling first, nobody saw. So it is not called cancelled: it stays a running offer
  // that is out of its slot and has no moment at which it left.
  it('something else in the slot closes a running offer at once, and says that its end was not seen', () => {
    const taken = watch([[buying(4)], [buying(2, { itemId: BOW })]]).offers[0];
    expect(taken).toMatchObject({ id: 'o1', done: 4, state: 'running', inSlot: false, closedAt: null });
    // Also where the slot was seen empty before.
    const closed = watch([[buying(4)], ...EMPTIED]);
    const later = watch([[buying(2, { itemId: BOW })]], { book: closed, from: NOW + DAY }).offers[0];
    expect(later).toMatchObject({ id: 'o1', done: 4, state: 'running', inSlot: false, closedAt: null });
    // One that had ended is known to be over, and keeps the moment it left.
    const finished = watch([[buying(10, { state: 'finished' })], [buying(2, { itemId: BOW })]]).offers[0];
    expect(finished).toMatchObject({ state: 'finished', inSlot: false, closedAt: NOW + MINUTE });
    const aborted = watch([[buying(4, { state: 'cancelled' })], [buying(2, { itemId: BOW })]]).offers[0];
    expect(aborted).toMatchObject({ state: 'cancelled', inSlot: false, closedAt: NOW + MINUTE });
  });

  it('is the same book while something else goes on standing there, and when the slot is empty afterwards', () => {
    const bow = [buying(2, { itemId: BOW })];
    const taken = watch([[buying(4)], bow]);
    expect(watch([bow, bow], { book: taken, newId: counter('x'), from: NOW + 2 * MINUTE }).offers[0]).toBe(taken.offers[0]);
    const emptied = watch([bow, ...EMPTIED], { book: taken, newId: counter('x'), from: NOW + 2 * MINUTE });
    expect(emptied.offers[0]).toBe(taken.offers[0]);
  });

  // Something else stood in the slot, so the order that is there now was given anew.
  it('does not open such an offer again, however soon the same order comes', () => {
    const whips = (looks, follows) => watch(looks, follows).offers.filter(({ itemId }) => itemId === WHIP);
    const again = whips([[buying(4)], [buying(2, { itemId: BOW })], [buying(4)]]);
    expect(again).toMatchObject([
      { id: 'o1', done: 4, state: 'running', inSlot: false, closedAt: null },
      { id: 'o3', done: 4, state: 'running', inSlot: true, begun: false },
    ]);
    // Nor as one that ended with as much as was last seen, where the slots are said to have only looked empty.
    const looks = [[buying(4)], [buying(2, { itemId: BOW })], [buying(4, { state: 'cancelled' })]];
    const ended = looks.reduce((book, offers, index) => seeOffers(book, { at: NOW + index * 10_000, offers }, {
      before: index === 0 ? null : looks[index - 1], loginBefore: index === 1, mayStillStand: () => true, isGear, newId: counter(`p${index}-`),
    }), emptyBook()).offers.filter(({ itemId }) => itemId === WHIP);
    expect(ended).toMatchObject([
      { id: 'p0-1', done: 4, state: 'running', inSlot: false, closedAt: null },
      { id: 'p2-1', done: 4, state: 'cancelled', inSlot: true },
    ]);
  });

  it('leaves an offer of the version before as it is, which called such an end cancelled', () => {
    const before = { ...buying(4), id: 'o1', tax: 0, state: 'cancelled', at: NOW, lastAt: NOW, begun: true, inSlot: false, closedAt: NOW + MINUTE, counted: 'auto' };
    const book = { ...emptyBook(), offers: [before] };
    expect(cleanBook(JSON.parse(JSON.stringify(book)))).toEqual({ book, dropped: 0 });
    const bow = [buying(2, { itemId: BOW })];
    expect(watch([bow, bow, []], { book, newId: counter('x'), from: NOW + DAY }).offers[0]).toBe(before);
  });

  it('an offer has the sixteen fields it had, and the version before reads one whose end was not seen', () => {
    const book = watch([[buying(4)], [buying(2, { itemId: BOW })]]);
    expect(Object.keys(book.offers[0]).sort()).toEqual([
      'at', 'begun', 'closedAt', 'counted', 'done', 'id', 'inSlot', 'itemId', 'lastAt', 'listed', 'side', 'slot', 'spent', 'state', 'tax', 'total',
    ]);
    expect(cleanBook(JSON.parse(JSON.stringify(book)))).toEqual({ book, dropped: 0 });
  });

  it('closes an offer at once when its slot is empty while another one is filled as before', () => {
    const beside = buying(1, { slot: 5 });
    expect(watch([[buying(4), beside], [beside]]).offers).toMatchObject([{ slot: 0, inSlot: false }, { slot: 5, inSlot: true }]);
    // The other one was not there before: the slots may be about to be filled again.
    expect(watch([[buying(4)], [beside]]).offers).toMatchObject([{ slot: 0, inSlot: true }, { slot: 5, inSlot: true }]);
    // What stands in the other slot does not matter, be it no gear or not readable.
    const lobster = buying(0, { slot: 5, itemId: LOBSTER });
    expect(watch([[buying(4), lobster], [lobster]]).offers).toMatchObject([{ slot: 0, inSlot: false }]);
  });

  it('opens a running offer again that stands there a moment after it was closed, and does not count it twice', () => {
    expect(watch([[buying(4)], ...EMPTIED, [buying(4)]]).offers).toEqual([expect.objectContaining({ id: 'o1', done: 4, inSlot: true, closedAt: null })]);
    expect(watch([[buying(4)], ...EMPTIED, [buying(10, { state: 'finished' })]]).offers).toEqual([
      expect.objectContaining({ id: 'o1', done: 10, state: 'finished', inSlot: true, at: NOW, lastAt: NOW + 3 * MINUTE }),
    ]);
  });

  // 300 of 1,000 were bought before it was cancelled on a phone. Three weeks later the same order fills at once: 1,300 in all.
  it('takes the same order for a new one when the slot was empty for more than five minutes', () => {
    const ordered = (fields) => ({ ...buying(0), listed: 3000, total: 1000, ...fields });
    const first = ordered({ done: 300, spent: 900_000 });
    const second = ordered({ done: 1000, spent: 3_000_000, state: 'finished' });
    const book = watch([[first], ...EMPTIED]);
    expect(watch([[], [], [second]], { book, from: NOW + 21 * DAY, newId: counter('n') }).offers).toMatchObject([
      { id: 'o1', done: 300, spent: 900_000, inSlot: false }, { id: 'n1', done: 1000, spent: 3_000_000, begun: true, inSlot: true },
    ]);
    // It was closed two minutes after the start.
    const againAfter = (ms) => seeOffers(book, { at: NOW + 2 * MINUTE + ms, offers: [second] }, { before: [], loginBefore: false, isGear, newId: counter('n') }).offers;
    expect(againAfter(5 * MINUTE)).toMatchObject([{ id: 'o1', done: 1000 }]);
    expect(againAfter(5 * MINUTE + 1)).toMatchObject([{ id: 'o1', done: 300 }, { id: 'n1', done: 1000 }]);
    // The clock was set back since: that says nothing of a moment ago.
    expect(againAfter(-DAY)).toMatchObject([{ id: 'o1', done: 300 }, { id: 'n1', done: 1000 }]);
  });

  // After a login the slots can stay empty for two snapshots, and a finished offer comes back as it was.
  describe('a finished offer that was closed and stands there again', () => {
    const CLOSED = NOW + 2 * MINUTE;
    const bought = buying(10, { state: 'finished' });
    // mayStillStand: as blank.js would say it of the offer that was closed.
    const comesBack = (offer, { after = 3000, mayStillStand = () => true, ...context } = {}) => {
      const at = CLOSED + after;
      return seeOffers(watch([[offer], ...EMPTIED]), { at, offers: [offer] }, { before: [], loginBefore: false, mayStillStand, isGear, newId: counter('n'), ...context }).offers;
    };
    const ONCE = [{ id: 'o1', inSlot: true, closedAt: null }];
    const TWICE = [{ id: 'o1', inSlot: false, closedAt: CLOSED }, { id: 'n1', inSlot: true, begun: true }];

    it('is the same one when the Grand Exchange only looked empty', () => {
      expect(comesBack(bought)).toMatchObject(ONCE);
      expect(comesBack(buying(4, { state: 'cancelled' }))).toMatchObject([{ ...ONCE[0], done: 4, state: 'cancelled' }]);
    });

    it('is a new one when nothing says so: the player collected it and gave the same order again', () => {
      expect(comesBack(bought, { mayStillStand: () => false })).toMatchObject(TWICE);
      const { offers } = seeOffers(watch([[bought], ...EMPTIED]), { at: CLOSED + 3000, offers: [bought] }, { before: [], loginBefore: false, isGear, newId: counter('n') });
      expect(offers).toMatchObject(TWICE);
    });

    it('is asked about as the book has it', () => {
      const about = [];
      comesBack(bought, { mayStillStand: (offer) => about.push(offer) > 0 });
      expect(about).toEqual([expect.objectContaining({ id: 'o1', slot: 0, inSlot: false, closedAt: CLOSED })]);
    });

    it('is the same one for thirty seconds from when it was closed', () => {
      expect(comesBack(bought, { after: 30_000 })).toMatchObject(ONCE);
      expect(comesBack(bought, { after: 30_001 })).toMatchObject(TWICE);
      // The clock was set back since: that says nothing of a moment ago.
      expect(comesBack(bought, { after: -DAY })).toMatchObject(TWICE);
    });

    it('is a new one when it shows other numbers', () => {
      const cheaper = { ...bought, spent: 19_000_000 };
      const { offers } = seeOffers(watch([[bought], ...EMPTIED]), { at: CLOSED + 3000, offers: [cheaper] }, { before: [], loginBefore: false, mayStillStand: () => true, isGear, newId: counter('n') });
      expect(offers).toMatchObject(TWICE);
    });
  });

  it('opens it again though another one was first seen in another slot as it was closed, or it was closed as it was first seen', () => {
    const beside = buying(1, { slot: 5, itemId: BOW });
    const looks = [[buying(4), buying(0, { slot: 6 })], [beside, buying(0, { slot: 6 })], [buying(5), beside]];
    expect(watch(looks).offers).toMatchObject([{ id: 'o1', done: 5, inSlot: true }, { id: 'o2', slot: 5, at: NOW + MINUTE }]);
    // The clock went back in between, to the very moment.
    const [offer] = watch([[buying(4)], ...EMPTIED]).offers;
    const book = { ...emptyBook(), offers: [{ ...offer, closedAt: offer.at }] };
    expect(watch([[buying(5)]], { book, from: NOW + 1000 }).offers).toMatchObject([{ id: 'o1', done: 5, inSlot: true }]);
  });

  it('takes an order at another price for a new one once the first was closed', () => {
    const { offers } = watch([[buying(4)], ...EMPTIED, [buying(6, { listed: 2_100_000 })]]);
    expect(offers).toMatchObject([{ id: 'o1', done: 4 }, { id: 'o2', done: 6 }]);
  });

  it('does not open an offer again once something else stood in its slot', () => {
    const lobsters = { ...buying(0), itemId: LOBSTER };
    for (const between of [lobsters, buying(0)]) {
      const { offers } = watch([[buying(3)], ...EMPTIED, [between], ...EMPTIED, [buying(4)]]);
      expect(offers).toMatchObject([{ id: 'o1', done: 3, inSlot: false }, { id: 'o2', done: 4, inSlot: true }]);
    }
  });

  it('keeps the slots apart', () => {
    const { offers } = watch([[buying(3), buying(2, { slot: 5 })], [buying(3), buying(6, { slot: 5 })], [buying(6, { slot: 5 })]]);
    expect(offers).toMatchObject([{ slot: 0, done: 3, inSlot: false }, { slot: 5, done: 6, inSlot: true }]);
  });

  it('writes down gear alone', () => {
    const before = emptyBook();
    expect(watch([[{ ...buying(5), itemId: LOBSTER }]], { book: before })).toBe(before);
  });

  it('works out the tax of a sale per item, from the gp before tax', () => {
    const taxOf = (fields) => watch([[buying(1, { side: 'sell', ...fields })]]).offers[0].tax;
    expect(taxOf({ done: 3, spent: 300_000_000 })).toBe(6_000_000);
    expect(taxOf({ itemId: BOW, done: 2, spent: 3_000_000_000 })).toBe(10_000_000); // 5M is the most for one
    expect(taxOf({ done: 2, spent: 199 })).toBe(2); // 99.5 each, 1 gp of tax each
    expect(taxOf({ itemId: BRONZE_ARROW, done: 1000, spent: 100_000 })).toBe(0);
    const grown = watch([[buying(1, { side: 'sell' })], [buying(4, { side: 'sell' })]]).offers;
    expect(grown).toMatchObject([{ done: 4, spent: 8_000_000, tax: 160_000 }]);
  });

  it('works out the tax of each step by the price of that step', () => {
    // One for 300M is taxed with 5M, the most for one; the next one goes for 200M and is taxed with 4M.
    const bow = (done, spent) => [buying(done, { side: 'sell', itemId: BOW, total: 2, spent, listed: 200_000_000 })];
    expect(watch([[], bow(1, 300_000_000), bow(2, 500_000_000)]).offers).toMatchObject([{ done: 2, spent: 500_000_000, tax: 9_000_000 }]);
    // Seen in one step, nothing but the average is known.
    expect(watch([[], bow(2, 500_000_000)]).offers).toMatchObject([{ tax: 10_000_000 }]);
    // More gp for as many: the whole anew.
    expect(watch([[], bow(1, 100_000_000), bow(1, 200_000_000)]).offers).toMatchObject([{ done: 1, tax: 4_000_000 }]);
  });

  it('leaves the tax of a sale as it was worked out while nothing more is sold', () => {
    const book = watch([[buying(2, { side: 'sell' })]]);
    const older = { ...book, offers: [{ ...book.offers[0], tax: 7 }] };
    expect(watch([[buying(2, { side: 'sell', state: 'cancelled' })]], { book: older }).offers).toMatchObject([{ state: 'cancelled', tax: 7 }]);
  });

  it('learns nothing from a slot it cannot read', () => {
    const book = watch([[buying(3)]]);
    const unreadable = [
      { done: 4, spent: 0 }, { done: 4.5 }, { done: -1 }, { listed: 0 }, { total: 0 }, { state: 'EMPTY' }, { side: null }, { itemId: 0 },
      { spent: BOOK_LIMITS.worth + 1 },
    ];
    for (const fields of unreadable) expect(watch([[buying(4, fields)]], { book })).toBe(book);
    expect(watch([[buying(4, { slot: -1 })]], { book })).toBe(book);
  });

  it('does not let an offer end before it began when the clock was set back', () => {
    const book = watch([[buying(3)]]);
    expect(watch([[buying(4)]], { book, from: NOW - DAY }).offers).toMatchObject([{ done: 4, at: NOW, lastAt: NOW }]);
  });

  it('writes down nothing that would not be read back as it is', () => {
    const book = watch([[buying(3), buying(1, { slot: 7, side: 'sell' })], ...EMPTIED]);
    expect(cleanBook(JSON.parse(JSON.stringify(book)))).toEqual({ book, dropped: 0 });
    expect(() => watch([[buying(3)]], { newId: () => '' })).toThrow(TypeError);
    expect(() => watch([[buying(3)]], { from: Number.NaN })).toThrow(TypeError);
  });

  it('lets the oldest offer go when the book is full, but none that stands in its slot', () => {
    const [offer] = watch([[buying(10, { state: 'finished' })], ...EMPTIED]).offers;
    const full = Array.from({ length: BOOK_LIMITS.offers }, (_, index) => ({ ...offer, id: `n${index}`, slot: 7, lastAt: NOW - index }));
    const oldest = full.length - 1;
    full[oldest] = { ...full[oldest], inSlot: true };
    const { offers } = watch([[buying(1), buying(10, { slot: 7, state: 'finished' })]], { book: { ...emptyBook(), offers: full } });
    expect(offers).toHaveLength(BOOK_LIMITS.offers);
    expect(offers.some(({ id }) => id === `n${oldest}`)).toBe(true);
    expect(offers.some(({ id }) => id === `n${oldest - 1}`)).toBe(false);
    expect(offers.at(-1)).toMatchObject({ id: 'o1', slot: 0 });
  });

  // Two markets have two sets of prices, so no record runs from the one into the other (portfolio/cuts.js).
  describe('an offer of the book that is from another market than the present one', () => {
    const LATER = NOW + 30 * MINUTE;
    const lobster = buying(1, { itemId: LOBSTER });
    // One look at an offer that is known from the look before. before: what the look before showed, null where it says nothing.
    const cut = (book, offers, { at = LATER, before = null, isFromBefore = () => true, ...more } = {}) => {
      const pairs = [];
      const next = seeOffers(book, { at, offers }, {
        before, loginBefore: false, isGear, newId: counter('n'), isFromBefore, onCut: (...pair) => pairs.push(pair), ...more,
      });
      return { book: next, offers: next.offers, pairs };
    };

    it('ends as it was last seen, and what stands there is a record of its own from that moment on', () => {
      const book = watch([[buying(3)]]);
      const { offers, pairs } = cut(book, [buying(4)]);
      expect(offers).toEqual([
        { ...book.offers[0], inSlot: false, closedAt: LATER },
        { ...buying(4), id: 'n1', tax: 0, at: LATER, lastAt: LATER, begun: false, inSlot: true, closedAt: null, counted: 'auto' },
      ]);
      expect(offers[0]).toMatchObject({ id: 'o1', done: 3, state: 'running', at: NOW, lastAt: NOW });
      expect(pairs).toEqual([['n1', 'o1']]);
      expect(cutsOf(offers, pairs)).toEqual(new Map([['n1', 'o1']]));
    });

    it('also where nothing more was bought, where it ended meanwhile, and where its price was changed', () => {
      const book = watch([[buying(3)]]);
      for (const now of [buying(3), buying(10, { state: 'finished' }), buying(3, { state: 'cancelled' }), buying(5, { listed: 2_100_000, total: 12 })]) {
        const { offers, pairs } = cut(book, [now]);
        expect(offers, JSON.stringify(now)).toMatchObject([{ id: 'o1', done: 3, state: 'running', closedAt: LATER }, { id: 'n1', done: now.done, state: now.state, begun: false }]);
        expect(cutsOf(offers, pairs).size).toBe(1);
      }
    });

    it('one that had ended and was not collected is cut as well', () => {
      for (const ended of [buying(10, { state: 'finished' }), buying(4, { state: 'cancelled' })]) {
        const { offers, pairs } = cut(watch([[ended]]), [ended]);
        expect(offers).toMatchObject([{ id: 'o1', state: ended.state, inSlot: false, closedAt: LATER }, { id: 'n1', state: ended.state, begun: false, inSlot: true }]);
        expect(cutsOf(offers, pairs)).toEqual(new Map([['n1', 'o1']]));
      }
    });

    it('the tax of the second part is that of all it shows, which joinCuts() takes the first part off', () => {
      const { offers } = cut(watch([[buying(3, { side: 'sell' })]]), [buying(4, { side: 'sell' })]);
      expect(offers.map(({ tax }) => tax)).toEqual([120_000, 160_000]);
    });

    it('is not opened again at the looks that follow, neither beside its second part nor once that one is gone', () => {
      const first = cut(watch([[buying(3)]]), [buying(4)]);
      const isFromBefore = ({ id }) => id === 'o1';
      let { book } = first;
      let before = [buying(4)];
      for (const [index, offers] of [[buying(5)], [buying(5)], [], [], [buying(5)]].entries()) {
        const next = cut(book, offers, { at: LATER + (index + 1) * MINUTE, before, isFromBefore, newId: counter(`x${index}-`) });
        expect(next.pairs).toEqual([]);
        expect(next.offers[0]).toBe(first.offers[0]);
        [book, before] = [next.book, offers];
      }
      // The second part is what came back after the slots looked empty for two looks.
      expect(book.offers).toMatchObject([{ id: 'o1', done: 3 }, { id: 'n1', done: 5, inSlot: true, closedAt: null }]);
      expect(book.offers).toHaveLength(2);
    });

    // Whoever moves logs in again, and after a login the slots can look empty for two looks. So the offer was closed already.
    it('is cut as well where the slots only looked empty before, and then counts from that later moment', () => {
      const ended = buying(10, { state: 'finished' });
      for (const [seen, now] of [[buying(3), buying(4)], [ended, ended]]) {
        const book = watch([[seen], ...EMPTIED]);
        expect(book.offers).toMatchObject([{ id: 'o1', inSlot: false, closedAt: NOW + 2 * MINUTE }]);
        const at = NOW + 2 * MINUTE + 20_000;
        const { offers, pairs } = cut(book, [now], { at, before: [], mayStillStand: () => true });
        expect(offers).toMatchObject([{ id: 'o1', done: seen.done, inSlot: false, closedAt: at }, { id: 'n1', done: now.done, begun: false, inSlot: true }]);
        expect(cutsOf(offers, pairs)).toEqual(new Map([['n1', 'o1']]));
      }
      // Too long after, or not known to have only looked empty: another order.
      expect(cut(watch([[buying(3)], ...EMPTIED]), [buying(4)], { at: NOW + 7 * MINUTE + 1, before: [] })).toMatchObject({ pairs: [], offers: [{ id: 'o1', done: 3 }, { id: 'n1', done: 4, begun: true }] });
      expect(cut(watch([[ended], ...EMPTIED]), [ended], { at: NOW + 2 * MINUTE + 20_000, before: [] }).pairs).toEqual([]);
    });

    it('is cut once: its second part ended and the same order was given again within five minutes', () => {
      const first = cut(watch([[buying(3)]]), [buying(10, { state: 'finished' })]);
      let { book } = first;
      const looks = [[buying(10, { state: 'finished' })], [], [], [buying(5)], [buying(6)]];
      for (const [index, offers] of looks.entries()) {
        const next = cut(book, offers, { at: LATER + (index + 1) * 30_000, before: looks[index - 1] ?? null, isFromBefore: ({ id }) => id === 'o1', newId: counter(`x${index}-`) });
        expect(next.pairs).toEqual([]);
        book = next.book;
      }
      expect(book.offers).toMatchObject([{ id: 'o1', done: 3, closedAt: LATER }, { id: 'n1', done: 10, inSlot: false }, { id: 'x3-1', done: 6, begun: true }]);
      expect(cutsOf(book.offers, first.pairs)).toEqual(new Map([['n1', 'o1']]));
    });

    // An answer that was taken back makes the period the old one again, and the first part is not from before it any more.
    it('stays cut when nobody calls it from before any more', () => {
      const first = cut(watch([[buying(3)]]), [buying(4)]);
      const after = watch([[buying(5)], ...EMPTIED, [buying(6)], [buying(1, { itemId: BOW })]], { book: first.book, from: LATER + 1000, newId: counter('x') });
      expect(after.offers).toMatchObject([{ id: 'o1', done: 3, closedAt: LATER }, { id: 'n1', done: 6, inSlot: false, closedAt: null }, { itemId: BOW }]);
      expect(cutsOf(after.offers, first.pairs)).toEqual(new Map([['n1', 'o1']]));
    });

    it('where something else stands in its slot it ends as any other does, and nothing is said to be its second part', () => {
      const [running, ended] = [watch([[buying(4)]]), watch([[buying(10, { state: 'finished' })]])];
      for (const other of [lobster, buying(1), buying(4, { itemId: BOW }), buying(4, { side: 'sell' })]) {
        const now = cut(running, [other]);
        // Its end was not seen, so that is what the book says of it.
        expect(now.offers[0], JSON.stringify(other)).toMatchObject({ id: 'o1', state: 'running', inSlot: false, closedAt: null });
        expect(now.pairs).toEqual([]);
        expect(cut(ended, [other]).offers[0]).toMatchObject({ id: 'o1', state: 'finished', inSlot: false, closedAt: LATER });
      }
      // The same order given again after one that had ended: running, so it is no part of it.
      expect(cut(ended, [buying(10)]).pairs).toEqual([]);
    });

    it('leaves its slot like any other where that is empty, and stays where that is not sure', () => {
      const book = watch([[buying(3)]]);
      expect(cut(book, [], { before: [] }).offers).toMatchObject([{ id: 'o1', inSlot: false, closedAt: LATER }]);
      expect(cut(book, []).book).toBe(book);
      expect(cut(book, [buying(4, { spent: 0 })]).book).toBe(book);
    });

    it('is no new one with nothing seen of it before, though the look before showed its slot empty', () => {
      const { offers } = cut(watch([[buying(3)]]), [buying(4)], { before: [] });
      expect(offers[1]).toMatchObject({ id: 'n1', begun: false });
    });

    it('its second part is written down though the item data does not know it as gear any more', () => {
      expect(cut(watch([[buying(3)]]), [buying(4)], { isGear: () => false }).offers).toHaveLength(2);
    });

    it('cuts each slot by itself, and only the offers it is told of', () => {
      const both = [buying(3), buying(2, { slot: 5, itemId: BOW })];
      const { offers, pairs } = cut(watch([both]), both, { isFromBefore: ({ slot }) => slot === 5 });
      expect(offers).toMatchObject([{ id: 'o1', inSlot: true }, { id: 'o2', inSlot: false }, { id: 'n1', slot: 5, inSlot: true }]);
      expect(pairs).toEqual([['n1', 'o2']]);
      const all = cut(watch([both]), both);
      expect(all.pairs).toEqual([['n1', 'o1'], ['n2', 'o2']]);
    });

    it('can be cut more than once', () => {
      const once = cut(watch([[buying(3)]]), [buying(4)]);
      const twice = cut(once.book, [buying(6)], { at: LATER + MINUTE, newId: counter('m') });
      expect(twice.offers.map(({ id, done, inSlot }) => [id, done, inSlot])).toEqual([['o1', 3, false], ['n1', 4, false], ['m1', 6, true]]);
      expect(cutsOf(twice.offers, [...once.pairs, ...twice.pairs])).toEqual(new Map([['n1', 'o1'], ['m1', 'n1']]));
    });

    it('is asked of the offers as the book has them, and only a plain yes cuts one', () => {
      const book = watch([[buying(3)]]);
      const asked = [];
      cut(book, [buying(3)], { isFromBefore: (offer) => asked.push(offer) > 99 });
      expect(new Set(asked)).toEqual(new Set(book.offers));
      expect(cut(book, [buying(3)], { isFromBefore: () => 'yes' }).book).toBe(book);
      for (const wrong of [{ isFromBefore: true }, { onCut: null }]) expect(() => cut(book, [buying(3)], wrong)).toThrow(TypeError);
    });

    it('nobody has to listen for the cuts, and without a word of another market nothing is cut', () => {
      const book = watch([[buying(3)]]);
      const context = { before: [buying(3)], loginBefore: false, isGear, newId: counter('n') };
      expect(seeOffers(book, { at: LATER, offers: [buying(3)] }, context)).toBe(book);
      expect(seeOffers(book, { at: LATER, offers: [buying(3)] }, { ...context, isFromBefore: () => true }).offers).toHaveLength(2);
    });

    it('writes down nothing that would not be read back as it is', () => {
      const { book } = cut(watch([[buying(3), buying(10, { slot: 5, state: 'finished' })]]), [buying(4), buying(10, { slot: 5, state: 'finished' })]);
      expect(cleanBook(JSON.parse(JSON.stringify(book)))).toEqual({ book, dropped: 0 });
    });
  });

  describe('when the book is full', () => {
    const [BOUGHT] = watch([[buying(1, { state: 'finished' })], ...EMPTIED]).offers;
    // Offers that came a minute after each other, the first a year ago. each: [side, itemId, done], more fields where given.
    const past = (each) => each.map(([side, itemId, done, fields], index) => {
      const at = NOW - 365 * DAY + index * MINUTE;
      return { ...BOUGHT, id: `n${index}`, slot: 7, side, itemId, done, at, lastAt: at, closedAt: at, ...fields };
    });
    // The ids that went for one new offer.
    const goneFrom = (offers, isSpokenFor) => {
      const next = watch([[buying(1)]], { book: { ...emptyBook(), offers }, isSpokenFor }).offers;
      const left = new Set(next.map(({ id }) => id));
      expect(left.has('o1')).toBe(true);
      return offers.map(({ id }) => id).filter((id) => !left.has(id));
    };
    const filled = (first, next) => past([...first, ...Array.from({ length: BOOK_LIMITS.offers - first.length }, (_, index) => next(index))]);
    const flips = (index) => [index % 2 === 0 ? 'buy' : 'sell', WHIP, 1];

    it('what was bought and sold again goes first, both together, and never the price of what is still there', () => {
      expect(goneFrom(filled([['buy', BOW, 1]], flips))).toEqual(['n1', 'n2']);
      // One of two was sold: the average of what is left hangs on both of them.
      expect(goneFrom(filled([['buy', BOW, 2], ['sell', BOW, 1]], flips))).toEqual(['n2', 'n3']);
      // Sold in two parts, with something else in between.
      expect(goneFrom(filled([['buy', BOW, 2], ['sell', BOW, 1], ['buy', BRONZE_ARROW, 9], ['sell', BOW, 1]], flips))).toEqual(['n0', 'n1', 'n3']);
      // Bought before GearScape was there to see it.
      expect(goneFrom(filled([['buy', BOW, 1], ['sell', WHIP, 3]], flips))).toEqual(['n1']);
    });

    it('one that is kept of what is bought and sold again and again keeps its price', () => {
      expect(goneFrom(filled([['buy', WHIP, 1]], flips))).toEqual(['n1', 'n2']);
      // Two more bought, sold one by one, with another bought and sold in between.
      const steps = [['buy', WHIP, 1], ['buy', WHIP, 2], ['sell', WHIP, 1], ['buy', WHIP, 1], ['sell', WHIP, 1], ['sell', WHIP, 1]];
      expect(goneFrom(filled(steps, flips))).toEqual(['n3', 'n4']);
      expect(goneFrom(filled([...steps.slice(0, 3), ...steps.slice(5)], flips))).toEqual(['n1', 'n2', 'n3']);
      // Sold down to fewer than there were before: what is left of the first three hangs on all of these.
      expect(goneFrom(filled([['buy', WHIP, 3], ['buy', WHIP, 1], ['sell', WHIP, 2]], flips))).toEqual(['n3', 'n4']);
    });

    // What the player said of a record is the one thing GearScape cannot see again. So such a record never makes room.
    it('what the player left out says nothing of what is there, and never goes', () => {
      const leftOut = { counted: 'no' };
      // The oldest pair of what was bought and sold again goes, and not the sale that was left out before them.
      expect(goneFrom(filled([['buy', BOW, 1], ['sell', BOW, 1, leftOut]], flips))).toEqual(['n2', 'n3']);
      expect(goneFrom(filled([['buy', BOW, 1], ['buy', WHIP, 1], ['sell', WHIP, 1], ['buy', WHIP, 1, leftOut]], flips))).toEqual(['n1', 'n2']);
      // Two bought and two sold are over with, whatever the sale in between that was left out would have made of them.
      expect(goneFrom(filled([['buy', BOW, 2], ['sell', BOW, 1, leftOut], ['sell', BOW, 2]], flips))).toEqual(['n0', 'n2']);
    });

    it('what the player said to count never goes, nor what was bought or sold together with it', () => {
      const counted = { counted: 'yes' };
      expect(goneFrom(filled([['buy', BOW, 1, counted], ['sell', BOW, 1]], flips))).toEqual(['n2', 'n3']);
      expect(goneFrom(filled([['buy', BOW, 1], ['sell', BOW, 1, counted]], flips))).toEqual(['n2', 'n3']);
      // It is still one of those that were there: the Bow bought before it and sold after it hangs on it, and both stay.
      expect(goneFrom(filled([['buy', BOW, 1], ['buy', BOW, 1, counted], ['sell', BOW, 2]], flips))).toEqual(['n3', 'n4']);
      // The pair around it is bought and sold again without it, and goes.
      expect(goneFrom(filled([['buy', BOW, 1, counted], ['buy', BOW, 1], ['sell', BOW, 1]], flips))).toEqual(['n1', 'n2']);
    });

    // Gear that is only ever bought, so that one offer goes for the new one, and the oldest are the corrected ones.
    const arrows = (corrected) => filled([], (index) => ['buy', BRONZE_ARROW, 500, corrected(index)]);

    it('5,001 offers: the corrected ones are all there', () => {
      const offers = arrows((index) => (index < 80 ? { counted: index % 2 === 0 ? 'no' : 'yes' } : {}));
      expect(offers.filter(({ counted }) => counted === 'no')).toHaveLength(40);
      expect(offers.filter(({ counted }) => counted === 'yes')).toHaveLength(40);
      expect(goneFrom(offers)).toEqual(['n80']);
      const next = watch([[buying(1)]], { book: { ...emptyBook(), offers } }).offers;
      expect(next).toHaveLength(BOOK_LIMITS.offers);
      expect(next.slice(0, 80)).toEqual(offers.slice(0, 80));
    });

    it('a book of corrected offers only grows past its limit, and is read as it is', () => {
      for (const counted of ['no', 'yes']) {
        const offers = arrows(() => ({ counted }));
        expect(goneFrom(offers), counted).toEqual([]);
        const book = watch([[buying(1)]], { book: { ...emptyBook(), offers } });
        expect(book.offers, counted).toHaveLength(BOOK_LIMITS.offers + 1);
        expect(cleanBook(JSON.parse(JSON.stringify(book))), counted).toEqual({ book, dropped: 0 });
        // The next new one finds the book over its limit already, and still takes none of them.
        const later = watch([[buying(1), buying(2, { slot: 1 })]], { book, newId: counter('x'), from: NOW + MINUTE });
        expect(later.offers, counted).toHaveLength(BOOK_LIMITS.offers + 2);
      }
      // One that may go is among them: it goes, and the book stays as long as it was.
      const mixed = arrows((index) => (index === 4999 ? {} : { counted: 'no' }));
      expect(goneFrom(mixed)).toEqual(['n4999']);
    });

    it('does not drop one the player said a market of', () => {
      const isSpokenFor = ({ id }) => id === 'n1';
      // By itself it is the oldest sale of a Bow that was bought and sold again, and would go with its purchase.
      const sold = filled([['buy', BOW, 1], ['sell', BOW, 1]], flips);
      expect(goneFrom(sold)).toEqual(['n0', 'n1']);
      expect(goneFrom(sold, isSpokenFor)).toEqual(['n2', 'n3']);
      // Nor as the oldest of what there is most of.
      expect(goneFrom(arrows(() => ({})), ({ id }) => ['n0', 'n1'].includes(id))).toEqual(['n2']);
      expect(goneFrom(arrows(() => ({})), () => true)).toEqual([]);
      // It is asked of the offers of the book as they are, and only a plain yes keeps one.
      expect(goneFrom(arrows(() => ({})), () => 'yes')).toEqual(['n0']);
      const asked = [];
      goneFrom(arrows(() => ({})), (offer) => {
        asked.push(offer);
        return false;
      });
      expect(asked.length).toBeGreaterThan(0);
      expect(asked.every((offer) => Object.keys(offer).length === 16 && offer.itemId === BRONZE_ARROW)).toBe(true);
      expect(() => watch([[buying(1)]], { isSpokenFor: 'yes' })).toThrow(TypeError);
    });

    it('nothing goes with a sale that still stands in its slot', () => {
      expect(goneFrom(filled([['buy', BOW, 1], ['sell', BOW, 1, { slot: 5, inSlot: true, closedAt: null }]], flips))).toEqual(['n2', 'n3']);
    });

    it('of gear that is only ever bought, as arrows are, the oldest goes of what there is most of', () => {
      expect(goneFrom(filled([['buy', BOW, 1], ['buy', WHIP, 1], ['buy', WHIP, 1]], () => ['buy', BRONZE_ARROW, 500]))).toEqual(['n3']);
    });

    it('keeps them all where every one still stands in a slot', () => {
      expect(goneFrom(filled([], () => ['buy', BOW, 1, { inSlot: true, closedAt: null }]))).toEqual([]);
    });
  });
});

describe('cleanBook', () => {
  const GOOD = (() => {
    let book = add(emptyBook(), { ofOwned: 1, ownedThen: 4 }).book;
    book = add(book, { side: 'sell', price: 3_000_000, day: null }, 'e2').book;
    book = setCounted(book, 'e2', 'no').book;
    book = watch([[buying(3), buying(2, { slot: 1, side: 'sell' })]], { book });
    return setMark(setMark(book, WHIP, { keep: true }).book, BOW, { cost: 'forgotten' }).book;
  })();
  const [BUY, SALE] = GOOD.entries;
  const [BOUGHT, SOLD] = GOOD.offers;

  it('keeps what the book itself wrote, unchanged, also after a trip through a file', () => {
    expect(cleanBook(JSON.parse(JSON.stringify(GOOD)))).toEqual({ book: GOOD, dropped: 0 });
    // The first day there is, and a sale without tax.
    const { book } = add(emptyBook(), { side: 'sell', itemId: BRONZE_ARROW, day: '2013-02-22' });
    expect(cleanBook(book)).toEqual({ book, dropped: 0 });
  });

  it('reads anything that is no book as an empty one', () => {
    for (const raw of [undefined, null, 7, 'x', [], {}, { entries: {}, offers: null, marks: [] }]) {
      expect(cleanBook(raw)).toEqual({ book: emptyBook(), dropped: 0 });
    }
  });

  it('drops a typed record that is not well formed and keeps the others', () => {
    const bad = [
      null, 7, [], {},
      { ...BUY, id: '' }, { ...BUY, id: 5 }, { ...BUY, id: 'n1', side: 'gift' }, { ...BUY, id: 'n2', itemId: 0 }, { ...BUY, id: 'n3', quantity: 0 },
      { ...BUY, id: 'n13', quantity: 1.5 },
      { ...BUY, id: 'n4', price: 1.5 }, { ...BUY, id: 'n5', quantity: 2, price: BOOK_LIMITS.worth }, { ...BUY, id: 'n6', day: '2026-02-30' },
      { ...BUY, id: 'n7', day: undefined }, { ...BUY, id: 'n8', day: '2012-01-01' }, { ...BUY, id: 'n9', recordedAt: -1 },
      { ...BUY, id: 'n10', recordedAt: 9e15 }, { ...SALE, id: 'n11', tax: undefined }, { ...SALE, id: 'n12', tax: 3_000_001 },
    ];
    expect(cleanBook({ ...GOOD, entries: [...bad, ...GOOD.entries] })).toEqual({ book: GOOD, dropped: bad.length });
  });

  it('drops a seen offer that is not well formed and keeps the others', () => {
    const bad = [
      null, 'x', { ...BOUGHT, id: '' }, { ...BOUGHT, id: 'n1', slot: -1 }, { ...BOUGHT, id: 'n2', side: null }, { ...BOUGHT, id: 'n3', itemId: '4151' },
      { ...BOUGHT, id: 'n4', listed: 0 }, { ...BOUGHT, id: 'n5', total: 0 }, { ...BOUGHT, id: 'n6', done: 0 }, { ...BOUGHT, id: 'n7', spent: 0 },
      { ...BOUGHT, id: 'n8', state: 'lost' }, { ...BOUGHT, id: 'n9', at: null }, { ...BOUGHT, id: 'n10', lastAt: BOUGHT.at - 1 },
      { ...SOLD, id: 'n11', tax: -1 }, { ...SOLD, id: 'n12', tax: SOLD.spent + 1 },
    ];
    expect(cleanBook({ ...GOOD, offers: [...GOOD.offers, ...bad] })).toEqual({ book: GOOD, dropped: bad.length });
  });

  it('knows that an offer left its slot alone only of one that left it, and where it says just so', () => {
    const cleaned = (fields) => cleanBook({ ...GOOD, offers: [{ ...BOUGHT, ...fields }] }).book.offers[0];
    expect(cleaned({ inSlot: false, closedAt: NOW, leftAlone: true })).toMatchObject({ leftAlone: true });
    expect(cleaned({ inSlot: true, closedAt: null, leftAlone: true })).not.toHaveProperty('leftAlone');
    for (const leftAlone of [undefined, false, 'yes', 1]) expect(cleaned({ inSlot: false, closedAt: NOW, leftAlone })).not.toHaveProperty('leftAlone');
  });

  it('knows no moment an offer was closed for one that stands in its slot, or where it is damaged', () => {
    const closedAtOf = (fields) => cleanBook({ ...GOOD, offers: [{ ...BOUGHT, ...fields }] }).book.offers[0].closedAt;
    expect(closedAtOf({ inSlot: false, closedAt: NOW })).toBe(NOW);
    expect(closedAtOf({ inSlot: true, closedAt: NOW })).toBeNull();
    for (const closedAt of [undefined, null, 'x', -1, 1.5]) expect(closedAtOf({ inSlot: false, closedAt })).toBeNull();
  });

  it('drops a mark that is not well formed and keeps the others', () => {
    const bad = { 0: { keep: true, cost: null }, x: { keep: true, cost: null }, '01': { keep: true, cost: null }, 5: null, 6: { keep: 'yes', cost: null }, 7: { keep: true, cost: 'gift' }, 8: { keep: false, cost: null } };
    expect(cleanBook({ ...GOOD, marks: { ...bad, ...GOOD.marks } })).toEqual({ book: GOOD, dropped: Object.keys(bad).length });
  });

  it('keeps the first of two records with the same id, also of a typed one and an offer', () => {
    const { book, dropped } = cleanBook({ ...GOOD, entries: [BUY, { ...BUY, price: 9 }, SALE], offers: [{ ...BOUGHT, id: BUY.id }, SOLD] });
    expect(book.entries).toEqual([BUY, SALE]);
    expect(book.offers).toEqual([SOLD]);
    expect(dropped).toBe(2);
  });

  it('keeps a record whose small print is damaged, without that part', () => {
    const { book, dropped } = cleanBook({
      ...GOOD,
      entries: [{ ...BUY, counted: 'perhaps', tax: 7, note: 'x' }, SALE],
      offers: [{ ...BOUGHT, counted: undefined, begun: 'yes', inSlot: 1, tax: null }, SOLD],
    });
    expect(book.entries[0]).toEqual({ ...BUY, counted: 'auto', tax: 0 });
    expect(book.offers[0]).toEqual({ ...BOUGHT, counted: 'auto', begun: false, inSlot: false, tax: 0 });
    expect(dropped).toBe(0);
  });

  // Those of before it was noted have none, which is no damage.
  it('takes a price for none of the owned ones where that is not said, or cannot be', () => {
    const read = (fields) => {
      const { book, dropped } = cleanBook({ ...GOOD, entries: [{ ...BUY, quantity: 2, ...fields }] });
      expect(dropped).toBe(0);
      return book.entries[0].ofOwned;
    };
    expect([0, 1, 2].map((ofOwned) => read({ ofOwned }))).toEqual([0, 1, 2]);
    for (const ofOwned of [undefined, null, 'x', -1, 1.5]) expect(read({ ofOwned }), String(ofOwned)).toBe(0);
    expect(read({ ofOwned: 7 })).toBe(2);
    expect(read({ ...SALE, quantity: 2, ofOwned: 1 })).toBe(0);
  });

  it('knows of none that were there where that is not said, or cannot be', () => {
    const read = (fields) => {
      const { book, dropped } = cleanBook({ ...GOOD, entries: [{ ...BUY, ...fields }] });
      expect(dropped).toBe(0);
      return book.entries[0].ownedThen;
    };
    expect([0, 1, 9].map((ownedThen) => read({ ownedThen }))).toEqual([0, 1, 9]);
    for (const ownedThen of [undefined, null, 'x', -1, 1.5]) expect(read({ ownedThen }), String(ownedThen)).toBe(0);
    expect(read({ ...SALE, ownedThen: 1 })).toBe(0);
  });

  it('keeps more records than may be added, so that a fold loses nothing', () => {
    const entries = Array.from({ length: BOOK_LIMITS.entries + 1 }, (_, index) => ({ ...BUY, id: `n${index}` }));
    expect(cleanBook({ ...GOOD, entries }).book.entries).toHaveLength(BOOK_LIMITS.entries + 1);
  });
});

describe('mergeBooks', () => {
  const twice = (own, other) => {
    const once = mergeBooks(own, other);
    expect(mergeBooks(once, other)).toBe(once);
    return once;
  };

  it('takes every record and mark of both', () => {
    const own = setMark(add(emptyBook()).book, WHIP, { keep: true }).book;
    const other = setMark(setMark(add(emptyBook(), { price: 7 }, 'e2').book, WHIP, { cost: 'drop' }).book, BOW, { keep: true }).book;
    const merged = twice(own, other);
    expect(merged.entries).toEqual([...own.entries, ...other.entries]);
    expect(merged.marks).toEqual({ [WHIP]: { keep: true, cost: 'drop' }, [BOW]: { keep: true, cost: null } });
    expect(own.entries).toHaveLength(1);
  });

  it('is its own book itself when the other adds nothing', () => {
    const own = setMark(watch([[buying(3)]], { book: add(emptyBook()).book }), WHIP, { cost: 'drop' }).book;
    expect(mergeBooks(own, emptyBook())).toBe(own);
    expect(mergeBooks(own, structuredClone(own))).toBe(own);
    // What the player said last stands in its own book.
    expect(mergeBooks(setCounted(own, 'e1', 'no').book, own).entries[0].counted).toBe('no');
    expect(mergeBooks(own, setMark(emptyBook(), WHIP, { cost: 'forgotten' }).book)).toBe(own);
  });

  // The player takes another name with 3 of 10 bought. The plugin writes a file under the new name at once,
  // and the offer is seen there as well until RuneLite says that both names are one account.
  it('takes an offer that was seen under the old and the new name for one', () => {
    const own = watch([[], [], [buying(2)], [buying(3)]]);
    const renamed = watch([[buying(3)], [buying(8)]], { newId: counter('r'), from: NOW + 10 * MINUTE });
    const merged = twice(own, renamed);
    expect(merged.offers).toEqual([{
      ...own.offers[0], done: 8, spent: 16_000_000, at: NOW + 2 * MINUTE, lastAt: NOW + 11 * MINUTE, begun: true, inSlot: true,
    }]);
    // Folded the other way round it is the same purchase under the other id.
    expect(twice(renamed, own).offers).toEqual([{ ...merged.offers[0], id: 'r1' }]);
  });

  it('keeps the tax and the end of the offer that got further, and what the player said', () => {
    const own = watch([[buying(1, { side: 'sell' })]]);
    const renamed = watch([[buying(10, { side: 'sell', state: 'finished' })], ...EMPTIED], { newId: counter('r'), from: NOW + MINUTE });
    const merged = twice(own, setCounted(renamed, 'r1', 'no').book);
    expect(merged.offers).toEqual([expect.objectContaining({
      id: 'o1', done: 10, tax: 400_000, state: 'finished', inSlot: false, closedAt: NOW + 3 * MINUTE, counted: 'no',
    })]);
    // Closed in both, it was closed when the last of them saw it go.
    const closed = watch([[buying(1, { side: 'sell' })], [], [buying(2, { side: 'sell' })], ...EMPTIED]);
    expect(closed.offers).toMatchObject([{ id: 'o1', inSlot: false, closedAt: NOW + 4 * MINUTE }]);
    for (const both of [twice(closed, renamed), twice(renamed, closed)]) expect(both.offers).toMatchObject([{ done: 10, inSlot: false, closedAt: NOW + 4 * MINUTE }]);
  });

  // One book saw something else take the slot. The other saw the slot empty, and by itself would let the offer come back.
  it('keeps it known that the end of an offer was not seen, whichever book saw that', () => {
    const own = watch([[buying(3)], [buying(4)], [buying(2, { itemId: BOW })]]);
    expect(own.offers[0]).toMatchObject({ id: 'o1', state: 'running', inSlot: false, closedAt: null });
    const renamed = watch([[buying(4)], ...EMPTIED], { newId: counter('r'), from: NOW + 30_000 });
    expect(renamed.offers).toMatchObject([{ id: 'r1', state: 'running', inSlot: false, closedAt: NOW + 30_000 + 2 * MINUTE }]);
    for (const both of [twice(own, renamed), twice(renamed, own)]) {
      expect(both.offers.filter(({ itemId }) => itemId === WHIP)).toMatchObject([{ done: 4, state: 'running', inSlot: false, closedAt: null }]);
    }
    // The other book saw it still standing: the end was not seen all the same.
    const standing = watch([[buying(4)]], { newId: counter('r'), from: NOW + 30_000 });
    for (const both of [twice(own, standing), twice(standing, own)]) {
      expect(both.offers.filter(({ itemId }) => itemId === WHIP)).toMatchObject([{ done: 4, state: 'running', inSlot: false, closedAt: null }]);
    }
    // The other book saw how it ended: that is known then, with the moment it left.
    const ended = watch([[buying(4)], [buying(10, { state: 'finished' })], ...EMPTIED], { newId: counter('r'), from: NOW + 30_000 });
    for (const both of [twice(own, ended), twice(ended, own)]) {
      expect(both.offers.filter(({ itemId }) => itemId === WHIP)).toMatchObject([{ done: 10, state: 'finished', inSlot: false, closedAt: NOW + 30_000 + 3 * MINUTE }]);
    }
  });

  // The times of both touch the one offer of this book. It can be one of them, not both.
  it('does not melt two offers of the other book into one', () => {
    const [cancelled, base] = [{ state: 'cancelled', inSlot: false, begun: true, counted: 'auto', tax: 0 }, buying(0)];
    const seen = (id, done, from, to) => ({ ...base, ...cancelled, id, done, spent: done * 2_000_000, at: NOW + from * 1000, lastAt: NOW + to * 1000, closedAt: NOW + to * 1000 });
    const own = { ...emptyBook(), offers: [seen('o1', 3, 0, 100)] };
    const other = { ...emptyBook(), offers: [seen('r1', 4, 50, 120), seen('r2', 5, 110, 200)] };
    const { offers } = twice(own, other);
    expect(offers.map(({ id, done, spent }) => [id, done, spent])).toEqual([['o1', 4, 8_000_000], ['r2', 5, 10_000_000]]);
  });

  it('goes by the book that saw an offer leave last, for whether it left alone', () => {
    const [offer] = watch([[buying(10, { state: 'finished' })]]).offers;
    const left = (id, minutes, fields = {}) => ({ ...offer, id, inSlot: false, closedAt: NOW + minutes * MINUTE, ...fields });
    const both = (own, other) => mergeBooks({ ...emptyBook(), offers: [own] }, { ...emptyBook(), offers: [other] }).offers;
    expect(both(left('a', 5), left('b', 9, { leftAlone: true }))).toMatchObject([{ id: 'a', leftAlone: true }]);
    expect(both(left('a', 9), left('b', 5, { leftAlone: true }))[0]).not.toHaveProperty('leftAlone');
    expect(both(left('a', 5, { leftAlone: true }), left('b', 9))[0]).not.toHaveProperty('leftAlone');
    expect(both(left('a', 9, { leftAlone: true }), left('b', 5))).toMatchObject([{ id: 'a', leftAlone: true }]);
  });

  it('takes a finished offer that still stands in its slot for one', () => {
    const own = watch([[buying(10, { state: 'finished' })]]);
    const renamed = watch([[buying(10, { state: 'finished' })]], { newId: counter('r'), from: NOW + 10 * MINUTE });
    expect(twice(own, renamed).offers).toHaveLength(1);
  });

  it('keeps an order apart that was given anew under the new name', () => {
    const finished = [buying(10, { state: 'finished' })];
    const own = watch([finished]);
    // Seen from its beginning, so it is not the one that stood there.
    const begun = watch([[], [], finished], { newId: counter('r'), from: NOW + 10 * MINUTE });
    expect(twice(own, begun).offers).toHaveLength(2);
    // The old one is seen again, taken out, and the order given again: two in all.
    const both = watch([finished, ...EMPTIED, finished], { newId: counter('r'), from: NOW + 10 * MINUTE });
    expect(twice(own, both).offers.map(({ id }) => id)).toEqual(['o1', 'r2']);
    // The first one was taken out of its slot before the name was changed.
    const closed = watch([finished, ...EMPTIED]);
    expect(twice(closed, watch([finished], { newId: counter('r'), from: NOW + 10 * MINUTE })).offers).toHaveLength(2);
  });

  it('keeps offers apart that differ in slot, side or item', () => {
    const own = watch([[buying(3)]]);
    for (const fields of [{ slot: 1 }, { side: 'sell' }, { itemId: BOW }]) {
      for (const from of [NOW, NOW + MINUTE]) {
        const other = watch([[buying(3, fields)]], { newId: counter('r'), from });
        expect(twice(own, other).offers, JSON.stringify(fields)).toHaveLength(2);
      }
    }
  });

  it('takes the first of two for the one that stood there, in whatever order they are listed', () => {
    const finished = [buying(10, { state: 'finished' })];
    const own = watch([finished]);
    const both = watch([finished, ...EMPTIED, LOGIN, finished], { newId: counter('r'), from: NOW + 10 * MINUTE });
    const turned = { ...both, offers: both.offers.toReversed() };
    for (const other of [both, turned]) expect(twice(own, other).offers.map(({ id }) => id)).toEqual(['o1', 'r2']);
  });

  it('follows the newer one when both books say that something stands in a slot', () => {
    const own = watch([[buying(3)]]);
    const anew = watch([[], [], [buying(2)]], { newId: counter('r'), from: NOW + 10 * MINUTE });
    for (const merged of [mergeBooks(own, anew), mergeBooks(anew, own)]) {
      const { offers } = watch([[buying(4)]], { book: merged, from: NOW + 20 * MINUTE });
      expect(offers.find(({ id }) => id === 'r1')).toMatchObject({ done: 4, inSlot: true });
      expect(offers.find(({ id }) => id === 'o1')).toMatchObject({ done: 3, inSlot: false });
    }
  });

  // As it would be in one book: a running offer is the same one with another price, one that ended is not.
  it('takes a running offer for one that was modified after the name was changed', () => {
    const own = watch([[buying(3)]]);
    const modified = { listed: 2_100_000, total: 12 };
    const renamed = watch([[buying(3)], [buying(5, { ...modified, spent: 10_200_000 })]], { newId: counter('r'), from: NOW + 10 * MINUTE });
    expect(twice(own, renamed).offers).toEqual([expect.objectContaining({ id: 'o1', ...modified, done: 5, spent: 10_200_000 })]);
    expect(twice(renamed, own).offers).toEqual([expect.objectContaining({ id: 'r1', ...modified, done: 5, spent: 10_200_000 })]);

    const finished = watch([[buying(10, { state: 'finished' })]]);
    const dearer = watch([[buying(10, { state: 'finished', listed: 2_100_000 })]], { newId: counter('r'), from: NOW + 10 * MINUTE });
    expect(twice(finished, dearer).offers).toHaveLength(2);
  });

  it('keeps an offer apart that shows less than the one before it', () => {
    const own = watch([[buying(3)]]);
    const other = watch([[buying(2)]], { newId: counter('r'), from: NOW + MINUTE });
    expect(twice(own, other).offers).toHaveLength(2);
  });
});
