// What was bought and sold of an account's gear, beside what stands in My Trades: the records the player typed,
// the Grand Exchange offers GearScape saw in the exporter's snapshots, and what the player said of an item. Pure
// bookkeeping like trading/ledger.js: `now`, times and new ids are arguments, and a book is never changed in
// place. What it adds up to is worked out in cost.js.
//
//   { entries: [{ id, side: 'buy'|'sell', itemId, quantity, price, day | null, tax, recordedAt, ofOwned, ownedThen, counted }],
//     offers:  [{ id, slot, side, itemId, listed, total, done, spent, tax, state: 'running'|'finished'|'cancelled',
//       at, lastAt, begun, inSlot, closedAt, counted }],
//     marks: { [itemId]: { keep, cost: 'drop'|'forgotten'|null } },
//     stock: how many of an item there were before its offers, see stock.js; only there while something is to be said }
//
// An entry knows only its day, null for one the player does not remember. ownedThen: how many the player had when a purchase
// was typed, those on their way included. ofOwned: how many of the purchase are of these, and had no price before. listed,
// total: the price asked per item and how many, as last seen. done, spent: how many were bought or sold and the gp that
// changed hands for them, before tax. tax: of all that was sold, fixed when recorded. at: when something of the offer was
// first seen done, lastAt: when that last grew. begun: GearScape was watching when it began. inSlot: it stands in its slot as
// far as is known. closedAt: when it was seen to have left it, else null. counted: 'auto', or what the player answered:
// 'yes' counts it separately, 'no' leaves it out.
// A running offer that is out of its slot and has no closedAt is one whose end was not seen: something else stood in its slot
// since, and whether it was cancelled or filled further first, nobody knows (endOf).

import { sellTax } from '../ge.js';
import { isTaxExempt } from '../trading/exempt.js';
import { LEDGER_LIMITS } from '../trading/ledger.js';
import { dayOf, isDay } from './days.js';
import { cleanStock, withStock } from './stock.js';

export const BOOK_VERSION = 1;

// worth: price x quantity of one record. offers: when there are more, the oldest that are over with make room for new ones
// (withRoomFor). One the player said something of never does, so a book that holds enough of those is longer than this.
export const BOOK_LIMITS = Object.freeze({
  entries: 5000, offers: 20_000, quantity: LEDGER_LIMITS.quantity, price: LEDGER_LIMITS.price, worth: LEDGER_LIMITS.worth,
});

export const BOOK_ERRORS = Object.freeze(['no-entry', 'no-item', 'bad-quantity', 'bad-price', 'bad-day', 'full']);

const SIDES = ['buy', 'sell'];
const STATES = ['running', 'finished', 'cancelled'];
const COUNTED = ['auto', 'yes', 'no'];
const COST_MARKS = ['drop', 'forgotten', null];

// The day Old School RuneScape opened.
const FIRST_DAY = '2013-02-22';

// An offer that stands in its slot again this soon after it was closed was never gone: the slots only looked empty, as
// they do for a moment after a login. Later it is the same order given again.
export const REOPENED_MS = 5 * 60 * 1000;

// The same for one that had ended. Shorter, and only where something says that the slots only looked empty (blank.js): a player
// who collects an offer and gives the same order again shows the very same.
const BLANK_MS = 30 * 1000;

// A change the book refuses. `code` is one of BOOK_ERRORS; the words for the player are the page's.
export class BookError extends Error {
  constructor(code) {
    super(`The book refused a change: ${code}`);
    this.name = 'BookError';
    this.code = code;
  }
}

const isAmount = (value) => Number.isSafeInteger(value) && value >= 0;
const isCount = (value, max) => Number.isSafeInteger(value) && value >= 1 && value <= max;
const isQuantity = (value) => isCount(value, BOOK_LIMITS.quantity);
const isPrice = (value) => isCount(value, BOOK_LIMITS.price);
const isWorth = (value) => isCount(value, BOOK_LIMITS.worth);
const isItemId = (value) => Number.isSafeInteger(value) && value > 0;
const isSlot = (value) => Number.isSafeInteger(value) && value >= 0;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isId = (value) => typeof value === 'string' && value !== '';
// Every time is used as a day later on, so it has to fall on one.
const isTime = (value) => Number.isSafeInteger(value) && value >= 0 && isDay(dayOf(value));
const isTaxOf = (tax, worth) => Number.isSafeInteger(tax) && tax >= 0 && tax <= worth;

export function emptyBook() {
  return { entries: [], offers: [], marks: {} };
}

function refuse(code) {
  throw new BookError(code);
}

// The object with these fields, the object itself where it has them already.
const withFields = (object, fields) =>
  (Object.keys(fields).every((key) => object[key] === fields[key]) ? object : { ...object, ...fields });

// Per item, rounded down, as the game takes it.
const taxOf = (side, itemId, price, quantity) =>
  (side === 'sell' ? sellTax(price, { exempt: isTaxExempt(itemId) }) * quantity : 0);

// What a record says of the ones that were there: a purchase gives the price of no more than it holds, a sale of none.
const ownedOf = ({ side, quantity, ofOwned, ownedThen }) =>
  (side === 'buy' ? { ofOwned: Math.min(quantity, ofOwned), ownedThen } : { ofOwned: 0, ownedThen: 0 });

// --- what the player says -----------------------------------------------------------------------

// Writes down a purchase or a sale. price: of one, before tax. day: null where the player does not remember it. ofOwned: how
// many are owned now whose price is not known. ownedThen: how many are owned now, with those on their way.
export function addEntry(book, { side, itemId, quantity, price, day, ofOwned = 0, ownedThen = ofOwned }, { now, id }) {
  if (!SIDES.includes(side)) throw new TypeError("addEntry: expected the side 'buy' or 'sell'");
  if (!isAmount(ofOwned) || !isAmount(ownedThen)) throw new TypeError('addEntry: expected how many are owned, and of how many no price is known');
  if (!isTime(now) || !isId(id)) throw new TypeError('addEntry: expected the time and a new id');
  if (!isItemId(itemId)) refuse('no-item');
  if (!isQuantity(quantity)) refuse('bad-quantity');
  if (!isPrice(price) || !isWorth(price * quantity)) refuse('bad-price');
  const known = (day ?? null) !== null;
  if (known && (!isDay(day) || day < FIRST_DAY || day > dayOf(now))) refuse('bad-day');
  if (book.entries.length >= BOOK_LIMITS.entries) refuse('full');
  const entry = {
    id, side, itemId, quantity, price, day: known ? day : null, tax: taxOf(side, itemId, price, quantity), recordedAt: now,
    ...ownedOf({ side, quantity, ofOwned, ownedThen }), counted: 'auto',
  };
  return { book: { ...book, entries: [...book.entries, entry] }, entry };
}

// Takes a typed record out. An offer can only be left out: it would be seen again.
export function removeEntry(book, id) {
  const entries = book.entries.filter((entry) => entry.id !== id);
  if (entries.length === book.entries.length) refuse('no-entry');
  return { book: { ...book, entries } };
}

export function setCounted(book, id, counted) {
  if (!COUNTED.includes(counted)) throw new TypeError("setCounted: expected 'auto', 'yes' or 'no'");
  const list = ['entries', 'offers'].find((name) => book[name].some((record) => record.id === id)) ?? refuse('no-entry');
  const record = book[list].find((other) => other.id === id);
  const next = withFields(record, { counted });
  if (next === record) return { book };
  return { book: { ...book, [list]: book[list].map((other) => (other === record ? next : other)) } };
}

const NO_MARK = Object.freeze({ keep: false, cost: null });
const isMark = (mark) => typeof mark.keep === 'boolean' && COST_MARKS.includes(mark.cost);
const saysNothing = ({ keep, cost }) => !keep && cost === null;

// keep: the item is not for sale. cost: 'drop' for one that was not bought, 'forgotten' for a price the player does
// not remember. Only what is given changes.
export function setMark(book, itemId, { keep, cost }) {
  if (!isItemId(itemId)) refuse('no-item');
  const before = book.marks[itemId] ?? NO_MARK;
  const mark = withFields(before, { keep: keep ?? before.keep, cost: cost === undefined ? before.cost : cost });
  if (!isMark(mark)) throw new TypeError('setMark: expected a mark');
  if (mark === before) return { book };
  const { [itemId]: gone, ...marks } = book.marks;
  return { book: { ...book, marks: saysNothing(mark) ? marks : { ...marks, [itemId]: mark } } };
}

// --- what GearScape sees ------------------------------------------------------------------------

// Whether two offers are the same order, by what was asked for.
export const asksTheSame = (a, b) => a.side === b.side && a.itemId === b.itemId && a.listed === b.listed && a.total === b.total;

// Whether an offer that showed `before` can show `after` later on. One that ended stays as it is.
const canBecome = (before, after) =>
  (before.state === 'running' ? after.done >= before.done && after.spent >= before.spent : after.done === before.done && after.spent === before.spent);

const isWithin = (span, time, at) => time !== null && Math.abs(at - time) <= span;

// Whether what stands in a slot at that time is the offer known from it. The price and the total of a running offer
// can be modified. mayStillStand: as seeOffers() is given it.
function isSeenAgain(known, seen, at, mayStillStand) {
  if (known.side !== seen.side || known.itemId !== seen.itemId || !canBecome(known, seen)) return false;
  if (known.state === 'running') return known.inSlot || (isWithin(REOPENED_MS, known.closedAt, at) && asksTheSame(known, seen));
  const isThere = known.inSlot || (isWithin(BLANK_MS, known.closedAt, at) && mayStillStand(known));
  return isThere && seen.state !== 'running' && asksTheSame(known, seen);
}

const isSeenOffer = ({ side, itemId, listed, total, done, spent, state }) =>
  SIDES.includes(side) && isItemId(itemId) && isPrice(listed) && isQuantity(total) && STATES.includes(state)
  && ((done === 0 && spent === 0) || (isQuantity(done) && isWorth(spent)));

// The tax of a sale that grew: what it was, and that of the items sold since by what those went for. An average over
// all of them would be wrong where the most for one item is reached.
function taxOnceGrown({ side, itemId, done, spent, tax }, now) {
  const more = now.done - done;
  return more > 0 ? tax + taxOf(side, itemId, (now.spent - spent) / more, more) : taxOf(side, itemId, now.spent / now.done, now.done);
}

// The offer with that said of it, or with nothing said (close()). The same object where it says so already.
function withLeftAlone(offer, isSo) {
  if (isSo === (offer.leftAlone === true)) return offer;
  const { leftAlone: _gone, ...others } = offer;
  return isSo ? { ...others, leftAlone: true } : others;
}

function follow(known, { listed, total, done, spent, state }, at) {
  const grew = done !== known.done || spent !== known.spent;
  return withLeftAlone(withFields(known, {
    listed,
    total,
    done,
    spent,
    // Left as it was worked out for what was sold before: the rule may have been another one then.
    tax: grew ? taxOnceGrown(known, { done, spent }) : known.tax,
    state,
    lastAt: grew ? Math.max(known.lastAt, at) : known.lastAt,
    inSlot: true,
    closedAt: null,
  }), false);
}

// leftAlone: whether another slot was filled at the look that showed this one without the offer. It is there only where that is so. A login
// makes every slot look empty, so such an offer was taken out of its slot and did not only look gone (repeats.js).
const close = (known, at, leftAlone) =>
  (known.inSlot ? withLeftAlone({ ...known, inSlot: false, closedAt: at }, leftAlone) : known);

// Whether the end of an offer was not seen: it was running when something else took its slot.
export const isEndUnseen = ({ state, inSlot, closedAt }) => state === 'running' && !inSlot && closedAt === null;

// What becomes of an offer when something else stands in its slot: it is over. One that had ended keeps the moment it left.
// One that was running may have been cancelled, or have filled further first: its end was not seen, and it is not called
// cancelled for it. It stays running, out of its slot and without a moment it left. That says just this, and nothing can
// open it again, however soon the same order stands there (isWithin). The version before reads it as it is.
const endOf = (known, at) => (known.state === 'running' ? withFields(known, { inSlot: false, closedAt: null }) : close(known, at, true));

// Whether an offer left its slot at the very moment another one was first seen there. Nothing opens it again then. A running
// one leaves like that only where it was cut in two (seeOffers), and by that moment its second part is known (cuts.js).
const hasLeftTo = (known, offers) =>
  offers.some((other) => other !== known && other.slot === known.slot && other.at === known.closedAt);

// When an offer counts, as cost.js has it: a purchase from when it was first seen, a sale once it last grew.
const timeOf = ({ side, at, lastAt }) => (side === 'sell' ? lastAt : at);
const inTime = (a, b) => timeOf(a) - timeOf(b) || Number(a.side === 'sell') - Number(b.side === 'sell') || a.lastAt - b.lastAt;
const byItem = (offers) => [...Map.groupBy(offers, ({ itemId }) => itemId).values()].map((own) => own.sort(inTime));

// The offers that can go and leave what is still there its price: runs of one item after which there are as many as before
// and never fewer in between, as what was bought and sold again is. One that the player left out is in none and changes
// nothing of how many there are. A run with one in it that is kept, or that still stands in its slot, is not given.
// → a list of them for each run, the one that ended first in front.
function endedRuns(offers, isKept) {
  const runs = byItem(offers).flatMap((own) => {
    const ended = [];
    const open = []; // the offers of no run yet, each with how many there were before it
    let left = 0;
    for (const offer of own) {
      if (offer.counted === 'no') continue;
      const before = left;
      left = offer.side === 'buy' ? left + offer.done : Math.max(0, left - offer.done);
      const start = left === 0 ? 0 : open.findLastIndex((other) => other.before <= left);
      if (offer.side === 'sell' && (left === 0 || open[start].before === left)) ended.push([...open.splice(start).map((other) => other.offer), offer]);
      else open.push({ offer, before });
    }
    return ended;
  });
  return runs.filter((run) => run.every((offer) => !offer.inSlot && !isKept(offer))).sort((a, b) => timeOf(a.at(-1)) - timeOf(b.at(-1)));
}

// Makes room for the new ones that no longer fit, out of those that left their slots. What was bought and sold again goes
// first. Where that is not enough, it is the oldest of the item there is most of: arrows, and not the one Scythe.
// An offer the player said something of is kept, whatever else has to stay for it: whether it counts, or (isSpokenFor) which
// market it was of. GearScape can see an offer again, never that word. Where only such ones are left, the book grows past
// its limit. Nothing cuts it when it is read, and the version before reads it as well.
function withRoomFor(count, offers, isSpokenFor) {
  const tooMany = Math.min(count, offers.length + count - BOOK_LIMITS.offers);
  if (tooMany <= 0) return offers;
  const kept = new Set(offers.filter((offer) => offer.counted !== 'auto' || isSpokenFor(offer) === true));
  const isKept = (offer) => kept.has(offer);
  const gone = new Set();
  for (const run of endedRuns(offers, isKept)) {
    if (gone.size >= tooMany) break;
    for (const offer of run) gone.add(offer);
  }
  while (gone.size < tooMany) {
    const most = byItem(offers.filter((offer) => !offer.inSlot && !isKept(offer) && !gone.has(offer))).sort((a, b) => b.length - a.length)[0];
    if (most === undefined) break;
    gone.add(most[0]);
  }
  return offers.filter((offer) => !gone.has(offer));
}

// Whether an offer that is new to the book began after the snapshot before: that one shows its slot empty, or the
// offer with nothing done. Without one it may have stood there for months, and one that shows no offer at all just
// after a login proves nothing.
function isSeenToBegin(offer, before, loginBefore) {
  if (before === null || (loginBefore && before.size === 0)) return false;
  const then = before.get(offer.slot);
  return then === undefined || (isSeenOffer(then) && then.done === 0 && then.side === offer.side && then.itemId === offer.itemId);
}

// Whether a slot that shows nothing now is empty. After a login every slot looks empty for a moment, so it takes two
// snapshots in a row, or another slot that is filled in both.
const isEmptied = (slot, now, before) =>
  before !== null && !now.has(slot) && (!before.has(slot) || [...now.keys()].some((other) => before.has(other)));

const bySlot = (offers) => new Map(offers.map((offer) => [offer.slot, offer]));

// Follows the Grand Exchange from one snapshot to the next.
// at: the time of the snapshot. offers: [{ slot, side, itemId, listed, total, done, spent, state }], every slot that is
//   filled, the state in the words of this book. A slot whose offer makes no sense is left as it was.
// before: the offers of the snapshot before this one, null where none belongs to it: at the first one after a login,
//   or after a while without any. loginBefore: whether that one was itself such a first one.
// mayStillStand(offer): whether a finished one of the book that was closed may have been in its slot all the time. Unless given,
//   none was.
// Every item is written down, gear or not, once something of it is done. Anything in a slot ends the offer that was there.
// isSpokenFor(offer): whether the player said something of that offer of the book that the book does not hold, as which
//   market it was of. Such a one never makes room for a new one, like one the player said to count or to leave out.
// isFromBefore(offer): whether that offer of the book is from a period of the character before the present one, in which it
//   can have played in another market. No record runs from the one into the other, so where such an offer still stands there
//   it is cut in two: its record ends at this look as it was last seen, and what stands there is a new one.
// onCut(id of the new one, id of the one that ended): told of each of these, since the records alone do not show it (cuts.js).
// → the book, the same object when nothing changed.
export function seeOffers(book, { at, offers }, {
  before, loginBefore, mayStillStand = () => false, isSpokenFor = () => false, isFromBefore = () => false, onCut = () => {}, newId,
}) {
  if (!isTime(at)) throw new TypeError('seeOffers: expected the time of the snapshot');
  for (const [name, given] of Object.entries({ isSpokenFor, isFromBefore, onCut })) {
    if (typeof given !== 'function') throw new TypeError(`seeOffers: ${name} must be a function`);
  }
  const slots = bySlot(offers);
  const slotsBefore = before === null ? null : bySlot(before);
  const again = new Map(); // known offer → what is seen of it now
  const cut = new Set(); // the known offers that are cut in two here
  const added = [];
  for (const [slot, seen] of slots) {
    if (!isSlot(slot) || !isSeenOffer(seen)) continue;
    const known = book.offers
      .filter((offer) => offer.slot === slot && isSeenAgain(offer, seen, at, mayStillStand) && !hasLeftTo(offer, book.offers))
      .map((offer) => ({ offer, isPast: isFromBefore(offer) === true }))
      .sort((a, b) => Number(b.offer.inSlot) - Number(a.offer.inSlot) || b.offer.lastAt - a.offer.lastAt)[0];
    if (known && !known.isPast) {
      again.set(known.offer, seen);
    } else if (known || seen.done > 0) {
      const { side, itemId, listed, total, done, spent, state } = seen;
      const id = newId();
      if (!isId(id)) throw new TypeError('seeOffers: expected a new id');
      added.push({
        id, slot, side, itemId, listed, total, done, spent, tax: taxOf(side, itemId, spent / done, done), state,
        at, lastAt: at, begun: !known && isSeenToBegin(seen, slotsBefore, loginBefore), inSlot: true, closedAt: null, counted: 'auto',
      });
      if (known) {
        cut.add(known.offer);
        onCut(id, known.offer.id);
      }
    }
  }
  const next = book.offers.map((known) => {
    if (again.has(known)) return follow(known, again.get(known), at);
    if (cut.has(known)) return { ...known, inSlot: false, closedAt: at };
    const seen = slots.get(known.slot);
    if (seen === undefined) return isEmptied(known.slot, slots, slotsBefore) ? close(known, at, slots.size > 0) : known;
    // What left its slot before and has its end needs no other look: a full book has thousands of those.
    const isOver = !known.inSlot && (known.state !== 'running' || known.closedAt === null);
    if (isOver || !isSeenOffer(seen) || hasLeftTo(known, book.offers)) return known;
    return endOf(known, at);
  });
  if (added.length === 0 && next.every((offer, index) => offer === book.offers[index])) return book;
  return { ...book, offers: [...withRoomFor(added.length, next, isSpokenFor), ...added] };
}

// --- two books of one account -------------------------------------------------------------------

// A renamed account has a book under each name for a while, and an offer that stood in its slot over the change is
// in both. There is one offer in a slot at a time, so two that were there at the same time are one. So is a later
// one that was not seen to begin, where one book alone would have taken it for the earlier one.
function isSeenInBoth(one, two) {
  if (one.slot !== two.slot || one.side !== two.side || one.itemId !== two.itemId) return false;
  const [earlier, later] = one.at <= two.at ? [one, two] : [two, one];
  return later.at <= earlier.lastAt || (earlier.inSlot && !later.begun && isSeenAgain(earlier, later, later.at, () => false));
}

const laterOf = (a, b) => (a === null || (b !== null && b > a) ? b : a);

// `own` with what the other book saw more of the same offer.
function joinOffers(own, other) {
  const further = other.done > own.done ? other : own;
  const first = other.at < own.at ? other : own;
  const state = own.state === 'running' ? other.state : own.state;
  // Where one book saw something else take the slot, the offer is not one that may come back, whatever the other saw.
  const closedAt = state === 'running' && (isEndUnseen(own) || isEndUnseen(other)) ? null : laterOf(own.closedAt, other.closedAt);
  const { leftAlone = false } = closedAt === own.closedAt ? own : other;
  return withLeftAlone(withFields(own, {
    listed: further.listed,
    total: further.total,
    done: further.done,
    spent: further.spent,
    tax: further.tax,
    state,
    at: first.at,
    lastAt: Math.max(own.lastAt, other.lastAt),
    begun: first.begun,
    inSlot: own.inSlot && other.inSlot,
    closedAt,
    counted: own.counted === 'auto' ? other.counted : own.counted,
  }), leftAlone && closedAt !== null);
}

const idsOf = (records) => new Set(records.map(({ id }) => id));

function mergeEntries(own, other) {
  const ids = idsOf(own);
  const added = other.filter(({ id }) => !ids.has(id));
  return added.length > 0 ? [...own, ...added] : own;
}

function mergeOffers(own, other) {
  const ids = idsOf(own);
  const joined = new Set(); // ids of own offers that were found in the other book
  const added = [];
  let merged = own;
  for (const offer of other.filter(({ id }) => !ids.has(id)).sort((a, b) => a.at - b.at)) {
    const same = merged.filter((known) => isSeenInBoth(known, offer));
    if (same.some((known) => joinOffers(known, offer) === known)) continue; // it is in there already
    const known = same.find(({ id }) => !joined.has(id));
    if (known === undefined) {
      added.push(offer);
      continue;
    }
    joined.add(known.id);
    merged = merged.map((one) => (one === known ? joinOffers(known, offer) : one));
  }
  return added.length > 0 ? [...merged, ...added] : merged;
}

function mergeMarks(own, other) {
  let merged = own;
  for (const [itemId, mark] of Object.entries(other)) {
    const known = own[itemId] ?? NO_MARK;
    const both = withFields(known, { keep: known.keep || mark.keep, cost: known.cost ?? mark.cost });
    if (both !== known) merged = { ...merged, [itemId]: both };
  }
  return merged;
}

// The records of both books, each once; where both have an answer of the player, `own` stands. Safe to do again
// after a crash, and `own` itself where the other adds nothing.
export function mergeBooks(own, other) {
  return withFields(withStock(own, { ...other.stock, ...own.stock }), {
    entries: mergeEntries(own.entries, other.entries),
    offers: mergeOffers(own.offers, other.offers),
    marks: mergeMarks(own.marks, other.marks),
  });
}

// --- reading what a file holds ------------------------------------------------------------------

const cleanCounted = (counted) => (COUNTED.includes(counted) ? counted : 'auto');

// The tax a record was fixed with, null for a sale without a sound one: it is not worked out again, as it may have
// been another one when the sale was recorded.
function cleanTax({ side, tax }, worth) {
  if (side === 'buy') return 0;
  return isTaxOf(tax, worth) ? tax : null;
}

function cleanEntry(raw) {
  const { id, side, itemId, quantity, price, day, recordedAt, counted } = raw;
  if (!SIDES.includes(side) || !isItemId(itemId) || !isQuantity(quantity) || !isPrice(price) || !isWorth(price * quantity)) return null;
  if ((day !== null && !(isDay(day) && day >= FIRST_DAY)) || !isTime(recordedAt)) return null;
  const tax = cleanTax(raw, price * quantity);
  if (tax === null) return null;
  // Records from before these were noted do not say them.
  const [ofOwned, ownedThen] = [raw.ofOwned, raw.ownedThen].map((count) => (isAmount(count) ? count : 0));
  return { id, side, itemId, quantity, price, day, tax, recordedAt, ...ownedOf({ side, quantity, ofOwned, ownedThen }), counted: cleanCounted(counted) };
}

function cleanOffer(raw) {
  const { id, slot, side, itemId, listed, total, done, spent, state, at, lastAt, closedAt, counted } = raw;
  const [begun, inSlot] = [raw.begun === true, raw.inSlot === true];
  if (!isSlot(slot) || !isSeenOffer(raw) || done === 0 || !isTime(at) || !isTime(lastAt) || lastAt < at) return null;
  const tax = cleanTax(raw, spent);
  if (tax === null) return null;
  const left = !inSlot && isTime(closedAt);
  return {
    id, slot, side, itemId, listed, total, done, spent, tax, state, at, lastAt, begun, inSlot,
    closedAt: left ? closedAt : null, counted: cleanCounted(counted), ...(left && raw.leftAlone === true && { leftAlone: true }),
  };
}

const ITEM_KEY = /^[1-9]\d*$/;

function cleanMark(key, raw) {
  if (!ITEM_KEY.test(key) || !isItemId(Number(key)) || !isObject(raw) || !isMark(raw) || saysNothing(raw)) return null;
  return { keep: raw.keep, cost: raw.cost };
}

// The well-formed records and marks of whatever a file held → { book, dropped }, `dropped` counting what was not
// kept. Never throws. The limits on the number of records are for adding them: what is written down is read however
// much it is.
export function cleanBook(raw) {
  const book = emptyBook();
  let dropped = 0;
  const seen = new Set();
  for (const [name, clean] of [['entries', cleanEntry], ['offers', cleanOffer]]) {
    for (const value of isObject(raw) && Array.isArray(raw[name]) ? raw[name] : []) {
      const record = isObject(value) && isId(value.id) && !seen.has(value.id) ? clean(value) : null;
      if (record === null) {
        dropped += 1;
        continue;
      }
      seen.add(record.id);
      book[name].push(record);
    }
  }
  for (const [key, value] of Object.entries(isObject(raw) && isObject(raw.marks) ? raw.marks : {})) {
    const mark = cleanMark(key, value);
    if (mark === null) dropped += 1;
    else book.marks[key] = mark;
  }
  return { book: withStock(book, cleanStock(raw?.stock)), dropped };
}
