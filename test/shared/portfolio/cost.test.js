import { describe, expect, it } from 'vitest';
import { addEntry, emptyBook, seeOffers } from '../../../src/shared/portfolio/book.js';
import { positionOf } from '../../../src/shared/portfolio/cost.js';
import { addDays, timeOfDay } from '../../../src/shared/portfolio/days.js';
import { addFill, closeTrade, emptyLedger, startTrade } from '../../../src/shared/trading/ledger.js';

const M = 1_000_000;
const WHIP = 4151;
const TODAY = '2026-12-20';
const NOW = timeOfDay(TODAY, 'end');
const HOUR = 60 * 60 * 1000;
// A moment of a day here: the hour of it, noon when left out.
const at = (day, hour = 12) => timeOfDay(day, 'start') + hour * HOUR;

// A typed record. more: what the player answered (counted), the day or time it was typed (typedOn), of how many owned ones the
// price was not known then (ofOwned), and how many there were (ownedThen), no more than these when left out.
let lastId = 0;
const nextId = () => `x${(lastId += 1)}`;
function typed(side, quantity, price, day, { counted = 'auto', typedOn = TODAY, ofOwned = 0, ownedThen, id = nextId() } = {}) {
  const now = typeof typedOn === 'number' ? typedOn : at(typedOn);
  const { entry } = addEntry(emptyBook(), { side, itemId: WHIP, quantity, price, day, ofOwned, ownedThen }, { now, id });
  return { ...entry, counted };
}

// A Grand Exchange offer that was seen from `from` to `to` and is out of its slot. spent: before tax. asked: per item, the
// average paid when left out.
function seen(side, done, spent, from, { to = from, asked = Math.round(spent / done), begun = true, inSlot = false, counted = 'auto', id = nextId() } = {}) {
  const seenNow = { slot: 0, side, itemId: WHIP, listed: asked, total: done, done, spent, state: 'finished' };
  const time = typeof from === 'number' ? from : at(from);
  const [offer] = seeOffers(emptyBook(), { at: time, offers: [seenNow] }, { before: begun ? [] : null, newId: () => id }).offers;
  return { ...offer, lastAt: typeof to === 'number' ? to : at(to), inSlot, counted };
}

// A trade of My Trades. fills: [side, quantity, price, day or time].
function trade(fills, { closed = false } = {}) {
  const id = nextId();
  let { ledger, trade: made } = startTrade(emptyLedger(), { itemId: WHIP, name: 'Abyssal whip' }, { now: NOW, id });
  for (const [side, quantity, price, when] of fills) {
    const time = typeof when === 'number' ? when : at(when);
    ({ ledger, trade: made } = addFill(ledger, id, side, { quantity, price, at: time }, { now: NOW, id: nextId() }));
  }
  return closed ? closeTrade(ledger, id, { now: NOW }).trade : made;
}

const position = ({ entries = [], offers = [], trades = [], owned = 0, bankAt = null, heldSince = null }) =>
  positionOf({ entries, offers, trades, owned, bankAt, heldSince });
const rowOf = ({ history }, record) => history.find(({ id }) => id === record.id);

describe('positionOf: what the owned ones cost', () => {
  it('knows nothing without a record, and does not call it 0', () => {
    expect(position({ owned: 2 })).toEqual({
      known: 0, cost: null, average: null, missing: 2, onTheWay: 0, unaccounted: 0, realized: null, soldUnknown: 0,
      firstBought: null, lastBought: null, sources: [], history: [],
    });
  });

  it('averages over several buys, and takes a sale out at the average of its moment', () => {
    const entries = [
      typed('buy', 1, 100 * M, '2026-01-10'),
      typed('buy', 2, 130 * M, '2026-02-10'),
      typed('sell', 1, 150 * M, '2026-03-10'),
      typed('buy', 1, 180 * M, '2026-04-10'),
    ];
    // 100 + 260 = 360M for 3, 120M each. Sold for 150M less 3M tax: 27M earned. Left: 240M for 2, then 420M for 3.
    expect(position({ entries, owned: 3 })).toMatchObject({
      known: 3, cost: 420 * M, average: 140 * M, missing: 0, unaccounted: 0, realized: 27 * M, soldUnknown: 0,
      firstBought: '2026-01-10', lastBought: '2026-04-10', sources: ['typed'],
    });
  });

  it('does not lose a gp to rounding: the last item takes what is left', () => {
    const buys = [typed('buy', 2, 33, '2026-01-01'), typed('buy', 1, 34, '2026-01-01')];
    const sale = (day) => typed('sell', 1, 50, day); // 1 gp of tax: 49 each
    // 100 for 3: the first sale takes 33, the second 34 of the 67 left, the third the 33 that remain.
    const after = (count, owned) => position({ entries: [...buys, ...['2026-01-02', '2026-01-03', '2026-01-04'].slice(0, count).map(sale)], owned });
    expect(after(1, 2)).toMatchObject({ cost: 67, realized: 16 });
    expect(after(2, 1)).toMatchObject({ cost: 33, realized: 31 });
    expect(after(3, 0)).toMatchObject({ cost: null, realized: 47 });
  });

  it('gives an average that is no whole number as it is', () => {
    expect(position({ entries: [typed('buy', 2, 33, '2026-01-01'), typed('buy', 1, 34, '2026-01-01')], owned: 3 }).average).toBeCloseTo(100 / 3, 10);
  });

  it('does not know the cost of what was sold beyond the pool', () => {
    const entries = [typed('buy', 1, 100 * M, '2026-01-10'), typed('sell', 3, 120 * M, '2026-02-10')];
    // One of the three has a cost: 120M less 2.4M tax less 100M.
    expect(position({ entries })).toMatchObject({ known: 0, cost: null, realized: 17_600_000, soldUnknown: 2 });
    expect(position({ entries: entries.slice(1) })).toMatchObject({ realized: null, soldUnknown: 3 });
  });

  it('counts an undated purchase first of all', () => {
    const entries = [
      typed('sell', 1, 120 * M, '2026-01-05'),
      typed('buy', 1, 110 * M, '2026-01-10'),
      typed('buy', 1, 90 * M, null),
    ];
    // The sale takes the undated one: 117.6M less 90M.
    expect(position({ entries, owned: 1 })).toMatchObject({ cost: 110 * M, realized: 27_600_000, soldUnknown: 0, firstBought: '2026-01-10' });
    expect(position({ entries: entries.slice(1), owned: 2 })).toMatchObject({
      cost: 200 * M, firstBought: '2026-01-10', lastBought: '2026-01-10',
    });
    expect(position({ entries: entries.slice(2), owned: 1 })).toMatchObject({ cost: 90 * M, firstBought: null, lastBought: null });
  });

  it('counts an undated sale when it was typed, the latest it can have been', () => {
    const entries = [
      typed('buy', 1, 100 * M, '2026-01-10'),
      typed('sell', 1, 120 * M, null, { typedOn: '2026-02-01' }),
      typed('buy', 1, 140 * M, '2026-03-01'),
    ];
    expect(position({ entries, owned: 1 })).toMatchObject({ cost: 140 * M, realized: 17_600_000, soldUnknown: 0 });
  });

  it('counts a purchase before a sale of the same day', () => {
    const entries = [typed('sell', 1, 120 * M, '2026-01-10'), typed('buy', 1, 100 * M, '2026-01-10')];
    expect(position({ entries })).toMatchObject({ realized: 17_600_000, soldUnknown: 0 });
    // Also one that was seen in the evening, against a sale of which only the day is known.
    const evening = seen('buy', 1, 100 * M, at('2026-01-10', 22));
    expect(position({ entries: entries.slice(0, 1), offers: [evening] })).toMatchObject({ realized: 17_600_000, soldUnknown: 0 });
  });

  it('counts a seen purchase when it was first seen and a seen sale when it last grew', () => {
    const bought = seen('buy', 8, 800, at('2026-01-10', 10), { to: at('2026-01-10', 18) });
    const sold = seen('sell', 3, 600, at('2026-01-10', 12), { to: at('2026-01-10', 17) });
    // 200 each less 4 of tax less 100, three times.
    expect(position({ offers: [bought, sold], owned: 5 })).toMatchObject({ known: 5, cost: 500, realized: 288, soldUnknown: 0 });
    const goesOn = seen('sell', 3, 600, at('2026-01-10', 9), { to: at('2026-01-10', 17) });
    expect(position({ offers: [bought, goesOn], owned: 5 })).toMatchObject({ realized: 288, soldUnknown: 0 });
  });

  it('knows the cost of 1 of 2 when one more is owned than the records hold', () => {
    expect(position({ entries: [typed('buy', 1, 100 * M, '2026-01-10')], owned: 2 })).toMatchObject({
      known: 1, missing: 1, unaccounted: 0, cost: 100 * M, average: 100 * M,
    });
  });
});

// The player sold one of three long ago, and nobody knows what it cost. Then the price of the two that are left is typed.
describe('positionOf: a price that is typed for the ones the player has', () => {
  const soldBefore = seen('sell', 1, 120 * M, '2026-12-01');
  const soldLater = seen('sell', 1, 150 * M, '2026-12-22');
  // Typed on 20 December, as undated or as bought in June.
  const priced = (day, quantity = 2, ofOwned = quantity) => typed('buy', quantity, 100 * M, day, { ofOwned });

  it.each([[null], ['2026-06-10']])('is not used up by a sale from before, with the day %s', (day) => {
    expect(position({ entries: [priced(day)], offers: [soldBefore], owned: 2 })).toMatchObject({
      known: 2, missing: 0, cost: 200 * M, average: 100 * M, unaccounted: 0, realized: null, soldUnknown: 1, firstBought: day,
    });
    // One more is sold afterwards: 150M less 3M of tax less the 100M it cost.
    expect(position({ entries: [priced(day)], offers: [soldBefore, soldLater], owned: 1 })).toMatchObject({
      known: 1, missing: 0, cost: 100 * M, unaccounted: 0, realized: 47 * M, soldUnknown: 1,
    });
    expect(position({ entries: [priced(day)], offers: [soldBefore, soldLater, seen('sell', 1, 150 * M, '2026-12-23')], owned: 0 })).toMatchObject({
      known: 0, missing: 0, cost: null, unaccounted: 0, realized: 94 * M, soldUnknown: 1,
    });
  });

  it('would be used up by it, were it not known that the price is theirs', () => {
    // 120M less 2.4M of tax less 100M.
    expect(position({ entries: [priced(null, 2, 0)], offers: [soldBefore], owned: 2 })).toMatchObject({ known: 1, missing: 1, realized: 17_600_000, soldUnknown: 0 });
  });

  it('pays for the sale where the record holds that one too', () => {
    // One is left of the two that were bought.
    for (const day of [null, '2026-06-10']) {
      expect(position({ entries: [priced(day, 2, 1)], offers: [soldBefore], owned: 1 })).toMatchObject({
        known: 1, missing: 0, cost: 100 * M, unaccounted: 0, realized: 17_600_000, soldUnknown: 0,
      });
    }
    // Three were bought, two are left, and one was sold that none of the three was.
    expect(position({ entries: [priced(null, 3, 2)], offers: [soldBefore, seen('sell', 1, 120 * M, '2026-11-01')], owned: 2 })).toMatchObject({
      known: 2, missing: 0, cost: 200 * M, unaccounted: 0, realized: 17_600_000, soldUnknown: 1,
    });
  });

  it('is not used up either by a sale that was typed the same day, but before it', () => {
    const [sale, later] = [9, 15].map((hour) => typed('sell', 1, 120 * M, TODAY, { typedOn: at(TODAY, hour) }));
    const price = typed('buy', 2, 100 * M, null, { typedOn: at(TODAY, 10), ofOwned: 2 });
    expect(position({ entries: [sale, price], owned: 2 })).toMatchObject({ known: 2, missing: 0, cost: 200 * M, realized: null, soldUnknown: 1 });
    expect(position({ entries: [sale, price, later], owned: 1 })).toMatchObject({ known: 1, missing: 0, cost: 100 * M, realized: 17_600_000, soldUnknown: 1 });
  });

  it('counts like any other once the purchase of the one that was sold is typed as well', () => {
    const sale = typed('sell', 1, 120 * M, '2026-11-15', { typedOn: at(TODAY, 13) });
    const old = typed('buy', 1, 50 * M, '2024-12-10', { typedOn: at(TODAY, 14) });
    const [undated, today] = [null, TODAY].map((day) => typed('buy', 1, 100 * M, day, { ofOwned: 1 }));
    // Before that the sale has no known price, whatever day the one that is owned was bought.
    for (const mine of [undated, today]) expect(position({ entries: [mine, sale], owned: 1 })).toMatchObject({ known: 1, cost: 100 * M, realized: null, soldUnknown: 1 });
    // 150M were paid for both. One without a day may have been the one that was sold, so it goes at the average of 75M.
    expect(position({ entries: [undated, sale, old], owned: 1 })).toMatchObject({ known: 1, missing: 0, cost: 75 * M, unaccounted: 0, realized: 42_600_000, soldUnknown: 0 });
    // One that was bought after the sale was not.
    expect(position({ entries: [today, sale, old], owned: 1 })).toMatchObject({ known: 1, missing: 0, cost: 100 * M, unaccounted: 0, realized: 67_600_000, soldUnknown: 0 });
  });

  it('leaves alone what was bought and sold again beside it', () => {
    const flip = [seen('buy', 1, 80 * M, '2026-12-02'), seen('sell', 1, 90 * M, '2026-12-03')];
    // 90M less 1.8M of tax less 80M, for the one of the flip alone.
    expect(position({ entries: [typed('buy', 1, 100 * M, TODAY, { ofOwned: 1 })], offers: flip, owned: 1 })).toMatchObject({ known: 1, cost: 100 * M, realized: 8_200_000, soldUnknown: 0 });
    // Without a day it counts as bought before the flip, and both go at the average of 90M.
    expect(position({ entries: [typed('buy', 1, 100 * M, null, { ofOwned: 1 })], offers: flip, owned: 1 })).toMatchObject({ known: 1, cost: 90 * M, realized: -1_800_000, soldUnknown: 0 });
  });

  it('counts what is on its way among those that are there', () => {
    // One is owned and priced, one was sold before, and another one stands in the slot: 1 + 1 + 1 against the 2 that were bought.
    const coming = seen('buy', 1, 110 * M, '2026-12-19', { inSlot: true });
    const given = { entries: [typed('buy', 1, 100 * M, null, { ofOwned: 1, ownedThen: 2 })], heldSince: '2026-06-10' };
    expect(position({ ...given, offers: [soldBefore, coming], owned: 1 })).toMatchObject({
      known: 1, missing: 0, cost: 100 * M, onTheWay: 1, unaccounted: 0, realized: null, soldUnknown: 1,
    });
    // It is in the bank now.
    expect(position({ ...given, offers: [soldBefore, { ...coming, inSlot: false }], owned: 2 })).toMatchObject({
      known: 2, missing: 0, cost: 210 * M, onTheWay: 0, unaccounted: 0, realized: null, soldUnknown: 1,
    });
  });

  it('is still that of its own day where the newest ones count', () => {
    // Bought in January and typed last, beside one of June. Two were sold before, and one is gone without a record.
    const january = typed('buy', 1, 60 * M, '2026-01-10', { typedOn: at(TODAY, 15), ofOwned: 1 });
    const june = typed('buy', 1, 100 * M, '2026-06-10', { typedOn: at(TODAY, 14), ofOwned: 1 });
    expect(position({ entries: [january, june], offers: [soldBefore, seen('sell', 1, 120 * M, '2026-11-20')], owned: 1 })).toMatchObject({
      known: 1, cost: 100 * M, unaccounted: 1, realized: null, soldUnknown: 2, firstBought: '2026-06-10',
    });
  });

  it('splits what one record cost without losing a gp', () => {
    // 5 for 505, of which 3 were owned. Four were sold before and four are owned: 4 + 4 against 5. The other 2 pay for two of the sales.
    const five = typed('buy', 5, 101, '2026-06-10', { ofOwned: 3 });
    const sold = seen('sell', 4, 480, '2026-12-01'); // 2 gp of tax each: 118
    expect(position({ entries: [five], offers: [sold], owned: 4 })).toMatchObject({ known: 3, missing: 1, cost: 303, realized: 34, soldUnknown: 2 });
  });

  it('is none that the player left out, or that stands in My Trades', () => {
    expect(position({ entries: [{ ...priced(null), counted: 'no' }], offers: [soldBefore], owned: 2 })).toMatchObject({ known: 0, missing: 2, realized: null, soldUnknown: 1 });
    const trades = [trade([['buy', 2, 100 * M, '2026-06-10']])];
    expect(position({ entries: [priced('2026-06-10')], trades, offers: [soldBefore], owned: 2 })).toMatchObject({ known: 1, missing: 1, realized: 17_600_000, sources: ['trade'] });
  });
});

// One that is lost, stands unsold in the Grand Exchange or was sold on mobile is not among the owned ones any more. No record says so.
describe('positionOf: what was earned, however many are left', () => {
  const soldBefore = seen('sell', 1, 40 * M, '2026-12-01');
  const two = typed('buy', 2, 50 * M, null, { typedOn: '2026-12-03', ofOwned: 2 });

  it('stays unknown when one of those whose price was typed is out of sight', () => {
    expect(position({ entries: [two], offers: [soldBefore], owned: 2 })).toMatchObject({ known: 2, cost: 100 * M, realized: null, soldUnknown: 1, unaccounted: 0 });
    expect(position({ entries: [two], offers: [soldBefore], owned: 1 })).toMatchObject({ known: 1, cost: 50 * M, realized: null, soldUnknown: 1, unaccounted: 1 });
    // It is sold for 60M, less 1.2M of tax and the 50M it cost.
    const offers = [soldBefore, seen('sell', 1, 60 * M, '2026-12-10')];
    expect(position({ entries: [two], offers, owned: 1 })).toMatchObject({ known: 1, cost: 50 * M, realized: 8_800_000, soldUnknown: 1, unaccounted: 0 });
    expect(position({ entries: [two], offers, owned: 0 })).toMatchObject({ known: 0, cost: null, realized: 8_800_000, soldUnknown: 1, unaccounted: 1 });
  });

  // One was bought on the 1st and sold on the 5th, another one bought on the 10th. The page asks for one price.
  describe('where the price of the one that was sold is typed first', () => {
    const sold = seen('sell', 1, 120 * M, '2026-12-05');
    const first = typed('buy', 1, 100 * M, '2026-12-01', { typedOn: '2026-12-12', ofOwned: 1 });
    const second = typed('buy', 1, 80 * M, '2026-12-10', { typedOn: '2026-12-13', ofOwned: 0, ownedThen: 1 });

    it('takes it for the one that is there until the other price is typed too', () => {
      expect(position({ entries: [first], offers: [sold], owned: 1 })).toMatchObject({ known: 1, cost: 100 * M, realized: null, soldUnknown: 1 });
      // 120M less 2.4M of tax less 100M.
      for (const owned of [1, 0]) expect(position({ entries: [first, second], offers: [sold], owned })).toMatchObject({ known: owned, realized: 17_600_000, soldUnknown: 0, unaccounted: 1 - owned });
      expect(position({ entries: [first, second], offers: [sold], owned: 1 }).cost).toBe(80 * M);
    });

    it('does not take that back when a trade beside it sells what it holds', () => {
      // Two more were bought in My Trades on the 8th, at 90M: three were there when the prices were typed.
      const entries = [{ ...first, ownedThen: 3 }, { ...second, ownedThen: 3 }];
      const bought = ['buy', 2, 90 * M, '2026-12-08'];
      expect(position({ entries, offers: [sold], trades: [trade([bought])], owned: 3 })).toMatchObject({ known: 3, cost: 260 * M, realized: 17_600_000, soldUnknown: 0 });
      // They bring 100M each on the 18th, less 2M of tax: 16M more.
      const after = trade([bought, ['sell', 2, 100 * M, '2026-12-18']]);
      expect(position({ entries, offers: [sold], trades: [after], owned: 1 })).toMatchObject({ known: 1, cost: 80 * M, realized: 33_600_000, soldUnknown: 0 });
    });
  });

  it('is known once the purchase of what was sold is typed, however many are left by then', () => {
    const old = typed('buy', 1, 30 * M, '2024-12-10', { typedOn: '2026-12-08', ownedThen: 2 });
    // 130M were paid for three, and one of them, for 43.3M on average, brought 39.2M after tax.
    for (const owned of [2, 1, 0]) expect(position({ entries: [two, old], offers: [soldBefore], owned })).toMatchObject({ known: owned, soldUnknown: 0, unaccounted: 2 - owned, realized: 39_200_000 - 43_333_333 });
  });

  // Nobody saw it come, and the player does not remember the day: three are there now, and one was sold before.
  it('is not changed by the price of one that came later', () => {
    const later = (day) => typed('buy', 1, 70 * M, day, { typedOn: '2026-12-15', ofOwned: 1, ownedThen: 3 });
    for (const day of [null, '2026-11-20', '2026-12-14']) {
      expect(position({ entries: [two, later(day)], offers: [soldBefore], owned: 3 }), String(day)).toMatchObject({ known: 3, cost: 170 * M, realized: null, soldUnknown: 1 });
    }
  });

  it('is known once every price is typed, whichever of them was typed first', () => {
    // Bought at 100M and sold on the 5th; two more bought at 80M and at 70M. Of the two that are there none has a price.
    const sold = seen('sell', 1, 120 * M, '2026-12-05');
    const entries = [
      typed('buy', 1, 100 * M, '2026-12-01', { typedOn: '2026-12-12', ofOwned: 1, ownedThen: 2 }),
      typed('buy', 1, 80 * M, '2026-12-10', { typedOn: '2026-12-13', ofOwned: 1, ownedThen: 2 }),
      typed('buy', 1, 70 * M, '2026-12-11', { typedOn: '2026-12-14', ofOwned: 0, ownedThen: 2 }),
    ];
    expect(position({ entries: entries.slice(0, 2), offers: [sold], owned: 2 })).toMatchObject({ known: 2, cost: 180 * M, realized: null, soldUnknown: 1 });
    expect(position({ entries, offers: [sold], owned: 2 })).toMatchObject({ known: 2, cost: 150 * M, realized: 17_600_000, soldUnknown: 0 });
  });

  it('is not changed by a price without a day for one that is on its way', () => {
    // One of unknown price is in the bank, one was sold before, and the price that is typed is that of the one in the slot.
    const coming = seen('buy', 1, 50 * M, '2026-12-19', { inSlot: true });
    const entries = [typed('buy', 1, 50 * M, null, { ofOwned: 1, ownedThen: 2 })];
    const given = { entries, offers: [soldBefore, coming], heldSince: '2026-06-10' };
    expect(position({ ...given, owned: 1 })).toMatchObject({ known: 0, missing: 1, onTheWay: 1, realized: null, soldUnknown: 1 });
    // It was collected, and the bank was read.
    const collected = { ...given, offers: [soldBefore, { ...coming, inSlot: false }], bankAt: at('2026-12-20') };
    expect(position({ ...collected, owned: 2 })).toMatchObject({ known: 1, missing: 1, cost: 50 * M, onTheWay: 0, realized: null, soldUnknown: 1 });
  });
});

describe('positionOf: more in the records than is owned', () => {
  const january = typed('buy', 1000, 3000, '2026-01-10');
  const december = typed('buy', 1000, 1500, '2026-12-10');

  it('takes what left without a record for the oldest', () => {
    expect(position({ entries: [january, december], owned: 1000 })).toMatchObject({
      known: 1000, missing: 0, unaccounted: 1000, cost: 1_500_000, average: 1500, realized: null,
      firstBought: '2026-12-10', lastBought: '2026-12-10',
    });
  });

  it('takes a part of the purchase it ends in', () => {
    expect(position({ entries: [january, december], owned: 1500 })).toMatchObject({
      known: 1500, unaccounted: 500, cost: 3_000_000, firstBought: '2026-01-10', // 1.5M and half of 3M
    });
    expect(position({ entries: [january, december], owned: 250 })).toMatchObject({ known: 250, unaccounted: 1750, cost: 375_000 });
  });

  it('has no cost for an item that is all gone', () => {
    expect(position({ entries: [january], owned: 0 })).toMatchObject({
      known: 0, missing: 0, unaccounted: 1000, cost: null, average: null, firstBought: null, sources: [],
    });
  });

  // A sale at the average takes the same part of every purchase, so what is left of the new ones keeps its price.
  it('still finds the newest ones after a sale', () => {
    const sale = typed('sell', 500, 2500, '2026-12-15');
    const { cost, realized, unaccounted } = position({ entries: [january, december, sale], owned: 500 });
    expect(cost).toBe(750_000);
    expect(unaccounted).toBe(1000);
    expect(realized).toBe(500 * (2450 - 2250));
    // 750 of each are left, 3,375,000 gp in all: 750 at 1,500 and 250 at 3,000.
    expect(position({ entries: [january, december, sale], owned: 1000 }).cost).toBe(1_875_000);
    expect(position({ entries: [january, december, sale], owned: 1500 }).cost).toBe(3_375_000);
  });

  it('never says that the ones left cost more than all of them', () => {
    const entries = [typed('buy', 10, 100, '2026-01-01'), typed('buy', 10, 200, '2026-06-01'), typed('sell', 10, 300, '2026-07-01')];
    // 10 left for 1,500: five at 100 and five at 200.
    const costs = [10, 9, 5, 1].map((owned) => position({ entries, owned }).cost);
    expect(costs).toEqual([1500, 1400, 1000, 200]);
  });

  it('takes the one that was typed last for the newer of two on one day', () => {
    const first = typed('buy', 1, 90 * M, '2026-01-10', { typedOn: '2026-01-10', id: 'z' });
    const second = typed('buy', 1, 110 * M, '2026-01-10', { typedOn: '2026-01-11', id: 'a' });
    expect(position({ entries: [second, first], owned: 1 }).cost).toBe(110 * M);
  });

  it('counts an undated purchase as the oldest', () => {
    const entries = [typed('buy', 1, 90 * M, null), typed('buy', 1, 110 * M, '2026-01-10')];
    expect(position({ entries, owned: 1 })).toMatchObject({ cost: 110 * M });
  });
});

// What was bought lies in the Grand Exchange until it is collected, and where it lies then is known once the bank was read.
describe('positionOf: a purchase that is on its way', () => {
  const held = typed('buy', 1, 100 * M, '2026-06-10');
  const buys = (fields) => seen('buy', 1, 150 * M, at('2026-12-19'), fields);

  it('is left out first while it stands in its slot, and is not counted as missing', () => {
    expect(position({ entries: [held], offers: [buys({ inSlot: true })], owned: 1 })).toMatchObject({
      known: 1, cost: 100 * M, missing: 0, onTheWay: 1, unaccounted: 0, lastBought: '2026-06-10', sources: ['typed'],
    });
    // Out of its slot and with the bank not read at any time known: something else is gone.
    expect(position({ entries: [held], offers: [buys()], owned: 1 })).toMatchObject({ cost: 150 * M, onTheWay: 0, unaccounted: 1 });
  });

  it('is on its way too where it grew after the bank was read', () => {
    const wayOf = (bankAt) => {
      const { cost, onTheWay, unaccounted } = position({ entries: [held], offers: [buys()], owned: 1, bankAt });
      return [cost, onTheWay, unaccounted];
    };
    expect(wayOf(at('2026-12-19') - 1)).toEqual([100 * M, 1, 0]);
    expect(wayOf(at('2026-12-19'))).toEqual([150 * M, 0, 1]);
    // Of an offer that went on after it, nothing says what was collected before.
    const goesOn = buys({ to: at('2026-12-20') });
    expect(position({ entries: [held], offers: [goesOn], owned: 1, bankAt: at('2026-12-19', 20) })).toMatchObject({ cost: 100 * M, onTheWay: 1 });
  });

  it('counts as soon as it is among what is owned', () => {
    const offers = [buys({ inSlot: true })];
    expect(position({ entries: [held], offers, owned: 2 })).toMatchObject({ known: 2, cost: 250 * M, onTheWay: 0, unaccounted: 0 });
    // The first of a larger offer were collected already: one of June and two of the four.
    const running = seen('buy', 4, 600 * M, '2026-12-19', { inSlot: true });
    expect(position({ entries: [held], offers: [running], owned: 3 })).toMatchObject({ known: 3, cost: 400 * M, onTheWay: 2, unaccounted: 0 });
  });

  it('leaves out no more than what is on its way', () => {
    const more = typed('buy', 2, 90 * M, '2026-05-10');
    expect(position({ entries: [more, held], offers: [buys({ inSlot: true })], owned: 1 })).toMatchObject({ known: 1, cost: 100 * M, onTheWay: 1, unaccounted: 2 });
    expect(position({ entries: [held], offers: [buys({ inSlot: true })], owned: 0 })).toMatchObject({ known: 0, cost: null, onTheWay: 1, unaccounted: 1 });
  });

  it('is on its way under the record that was made of it as well', () => {
    const offers = [buys({ inSlot: true })];
    const written = typed('buy', 1, 151 * M, '2026-12-19');
    expect(position({ entries: [held, written], offers, owned: 1 })).toMatchObject({ known: 1, cost: 100 * M, onTheWay: 1, unaccounted: 0, sources: ['typed'] });
    const trades = [trade([['buy', 1, 149 * M, '2026-12-19']])];
    expect(position({ entries: [held], trades, offers, owned: 1 })).toMatchObject({ known: 1, cost: 100 * M, onTheWay: 1, unaccounted: 0, sources: ['typed'] });
    // Three were written down, and one of them is the one in the slot.
    const three = typed('buy', 3, 150 * M, '2026-12-19');
    expect(position({ entries: [held, three], offers, owned: 2 })).toMatchObject({ known: 2, cost: 300 * M, onTheWay: 1, unaccounted: 1 });
  });

  it('is not what the player left out, and not a sale', () => {
    expect(position({ entries: [held], offers: [buys({ inSlot: true, counted: 'no' })], owned: 0 })).toMatchObject({ onTheWay: 0, unaccounted: 1 });
    const selling = seen('sell', 1, 150 * M, at('2026-12-19'), { inSlot: true });
    expect(position({ entries: [typed('buy', 2, 100 * M, '2026-06-10')], offers: [selling], owned: 0 })).toMatchObject({ onTheWay: 0, unaccounted: 1 });
  });

  it('stays a whole number after a sale', () => {
    // Three for 350M, of which one goes at the average. Two are left, one of them in the slot.
    const sale = typed('sell', 1, 160 * M, '2026-12-20');
    const result = position({ entries: [typed('buy', 2, 100 * M, '2026-06-10'), sale], offers: [buys({ inSlot: true })], owned: 1 });
    expect(result).toMatchObject({ known: 1, cost: 100 * M, onTheWay: 1, unaccounted: 0 });
  });
});

// One that lay in the bank before the offer for another began is not the one that was bought.
describe('positionOf: a purchase on its way, beside what was there before it', () => {
  const LONG_AGO = '2026-11-09';
  const second = (fields) => seen('buy', 1, 30 * M, '2026-12-19', fields);
  // One is owned that no record tells of, unless told otherwise.
  const beside = (offer, given = {}) => position({ offers: [offer], owned: 1, heldSince: LONG_AGO, ...given });

  it('is not the one that is owned, whose price stays unknown', () => {
    expect(beside(second({ inSlot: true }))).toMatchObject({
      known: 0, missing: 1, cost: null, average: null, onTheWay: 1, unaccounted: 0, firstBought: null, lastBought: null, sources: [],
    });
    // The same once it is out of its slot, until the bank is read.
    expect(beside(second(), { bankAt: at('2026-12-18') })).toMatchObject({ known: 0, missing: 1, cost: null, onTheWay: 1 });
    expect(beside(second(), { bankAt: at('2026-12-19', 13), owned: 2 })).toMatchObject({ known: 1, missing: 1, cost: 30 * M, onTheWay: 0, sources: ['offer'] });
  });

  it('may be the one that is owned where that was not there on an earlier day, or nobody knows since when', () => {
    const knownSince = (heldSince) => beside(second({ inSlot: true }), { heldSince }).known;
    expect(['2026-12-18', '2026-12-19', '2026-12-20', null].map(knownSince)).toEqual([0, 1, 1, 1]);
  });

  it('may be so for two weeks longer when nobody saw the offer begin', () => {
    const knownSince = (heldSince) => beside(second({ inSlot: true, begun: false }), { heldSince }).known;
    expect(['2026-12-04', '2026-12-05'].map(knownSince)).toEqual([0, 1]);
  });

  it('leaves the price of the others as it is', () => {
    const held = typed('buy', 1, 100 * M, '2026-06-10');
    const given = { entries: [held], heldSince: '2026-06-10' };
    // Two are owned, and of one nobody knows the price.
    expect(beside(second({ inSlot: true }), { ...given, owned: 2 })).toMatchObject({ known: 1, missing: 1, cost: 100 * M, onTheWay: 1, lastBought: '2026-06-10' });
    // What was collected of an offer that goes on is not known, so all of it waits.
    const running = seen('buy', 4, 600 * M, '2026-12-19', { inSlot: true });
    expect(beside(running, { ...given, owned: 3 })).toMatchObject({ known: 1, missing: 2, cost: 100 * M, onTheWay: 4, unaccounted: 0 });
  });

  it('is not owned under the record that was made of it either', () => {
    const offer = second({ inSlot: true });
    const three = typed('buy', 3, 30 * M, '2026-12-19');
    expect(beside(offer, { entries: [typed('buy', 1, 30 * M, '2026-12-19')] })).toMatchObject({ known: 0, cost: null, onTheWay: 1, sources: [] });
    expect(beside(offer, { trades: [trade([['buy', 1, 30 * M, '2026-12-19']])] })).toMatchObject({ known: 0, cost: null, onTheWay: 1, sources: [] });
    // Of three that were written down one is in the slot.
    expect(beside(offer, { entries: [three], owned: 3 })).toMatchObject({ known: 2, missing: 1, cost: 60 * M, onTheWay: 1, unaccounted: 0 });
  });

  it('goes after one whose offer began before', () => {
    const earlier = seen('buy', 1, 28 * M, '2026-12-01', { inSlot: true });
    expect(position({ offers: [earlier, second({ inSlot: true })], owned: 1, heldSince: '2026-12-05' })).toMatchObject({ known: 1, cost: 28 * M, onTheWay: 1, unaccounted: 0 });
  });

  it('stays a whole number after a sale', () => {
    // Four for 330M, of which one goes at the average. Of the three left one is in the slot; the others cost 100M each.
    const entries = [typed('buy', 3, 100 * M, '2026-06-10'), typed('sell', 1, 160 * M, '2026-12-20')];
    expect(beside(second({ inSlot: true }), { entries, owned: 3, heldSince: '2026-06-10' })).toMatchObject({ known: 2, missing: 1, cost: 200 * M, onTheWay: 1, unaccounted: 0 });
    // More was sold than was there by the records.
    const sold = typed('sell', 1, 160 * M, '2026-12-20');
    expect(beside(second({ inSlot: true }), { entries: [sold] })).toMatchObject({ known: 0, missing: 1, cost: null, onTheWay: 0, unaccounted: 0 });
  });
});

describe('positionOf: trades of My Trades', () => {
  it('counts what a finished trade kept, at its cost, and what it earned', () => {
    const kept = trade([['buy', 10, 100, '2026-01-10'], ['sell', 4, 120, '2026-01-12']], { closed: true });
    // Four at 118 after tax: 472 less 400.
    expect(position({ trades: [kept], owned: 6 })).toMatchObject({
      known: 6, cost: 600, realized: 72, soldUnknown: 0, sources: ['trade'], firstBought: '2026-01-10',
    });
  });

  it('counts what an open trade holds', () => {
    const open = trade([['buy', 10, 100, '2026-01-10'], ['sell', 4, 120, '2026-01-12']]);
    expect(position({ trades: [open], owned: 6 })).toMatchObject({ known: 6, cost: 600, realized: 72 });
  });

  it('knows nothing of a trade that is sold out but what it earned', () => {
    const flip = trade([['buy', 10, 100, '2026-12-10'], ['sell', 10, 120, '2026-12-12']], { closed: true });
    expect(position({ trades: [flip], owned: 1 })).toMatchObject({ known: 0, missing: 1, cost: null, realized: 180, lastBought: null, sources: [] });
    expect(position({ trades: [trade([])], owned: 1 })).toMatchObject({ known: 0, realized: null, history: [] });
  });

  it('puts a trade that was bought in steps at the time of each step', () => {
    const steps = trade([['buy', 4, 100, '2026-01-01'], ['buy', 6, 200, '2026-01-10']]);
    const sold = seen('sell', 2, 600, '2026-01-05');
    // The trade holds 10 for 1,600, 160 each. On 5 January four of them were there: two go for 320, and bring
    // 600 less 12 of tax. Eight are left for 1,280.
    expect(position({ trades: [steps], offers: [sold], owned: 8 })).toMatchObject({ known: 8, cost: 1280, realized: 268, soldUnknown: 0 });
  });

  it('puts what a trade still holds at its newest purchase', () => {
    // January's was sold in February, for 100M after tax and so without a profit. June's is held.
    const june = trade([['buy', 1, 100 * M, '2026-01-10'], ['sell', 1, 102_040_816, '2026-02-10'], ['buy', 1, 140 * M, '2026-06-10']]);
    const entries = [typed('buy', 1, 120 * M, '2026-03-10'), typed('sell', 1, 130 * M, '2026-04-10')];
    // The one bought in March is sold in April: 130M less 2.6M less 120M.
    expect(position({ trades: [june], entries, owned: 1 })).toMatchObject({ known: 1, cost: 140 * M, realized: 7_400_000, soldUnknown: 0, firstBought: '2026-06-10' });
  });

  it('splits a cost that does not divide over the steps, without losing a gp', () => {
    const steps = trade([['buy', 2, 33, '2026-01-01'], ['buy', 1, 34, '2026-01-10']]);
    // 100 for 3. The newest takes 33, the two before it the 67 that are left.
    expect(position({ trades: [steps], owned: 3 }).cost).toBe(100);
    expect(position({ trades: [steps], owned: 1 }).cost).toBe(33);
  });

  it('counts two fills of the same moment in the order they were recorded', () => {
    const steps = trade([['buy', 1, 100, '2026-01-10'], ['sell', 1, 200, '2026-01-10'], ['buy', 1, 300, '2026-01-10']]);
    expect(position({ trades: [steps], owned: 1 })).toMatchObject({ cost: 300, realized: 96 });
  });
});

describe('positionOf: a typed record that stands in My Trades too', () => {
  const fills = (price = 100 * M, quantity = 1) => trade([['buy', quantity, price, '2026-06-10']]);

  it('counts once, and the one of My Trades stands', () => {
    const mine = typed('buy', 1, 100 * M, '2026-06-10');
    const result = position({ entries: [mine], trades: [fills()], owned: 2 });
    expect(result).toMatchObject({ known: 1, missing: 1, cost: 100 * M, sources: ['trade'] });
    expect(rowOf(result, mine)).toMatchObject({ kind: 'typed', counts: 0, same: 'trade', near: false });
  });

  it('is the same one up to 3 days away', () => {
    const knownOn = (day) => position({ entries: [typed('buy', 1, 100 * M, day)], trades: [fills()], owned: 2 }).known;
    expect(['2026-06-06', '2026-06-07', '2026-06-13', '2026-06-14'].map(knownOn)).toEqual([2, 1, 1, 2]);
  });

  it('is the same one at a price within 2%, and asked about up to 25% away', () => {
    const at100M = (price) => {
      const mine = typed('buy', 1, price, '2026-06-10');
      const result = position({ entries: [mine], trades: [fills()], owned: 2 });
      return [result.known, rowOf(result, mine).near];
    };
    expect(at100M(98 * M)).toEqual([1, false]);
    expect(at100M(98 * M - 1)).toEqual([2, true]);
    expect(at100M(102_040_816)).toEqual([1, false]);
    expect(at100M(102_040_817)).toEqual([2, true]);
    expect(at100M(75 * M)).toEqual([2, true]);
    expect(at100M(75 * M - 1)).toEqual([2, false]);
  });

  it('needs the same quantity and the same side', () => {
    expect(position({ entries: [typed('buy', 2, 100 * M, '2026-06-10')], trades: [fills()], owned: 5 }).known).toBe(3);
    expect(position({ entries: [typed('buy', 1, 100 * M, '2026-06-10')], trades: [fills(100 * M, 2)], owned: 5 }).known).toBe(3);
    const sale = typed('sell', 1, 100 * M, '2026-06-10');
    expect(rowOf(position({ entries: [sale], trades: [fills()] }), sale)).toMatchObject({ counts: 1, same: null });
  });

  it('matches a sale with a sale, which then earns once', () => {
    const sold = trade([['buy', 1, 100 * M, '2026-06-10'], ['sell', 1, 120 * M, '2026-06-20']]);
    const mine = typed('sell', 1, 120 * M, '2026-06-20');
    expect(position({ entries: [mine], trades: [sold] })).toMatchObject({ realized: 17_600_000, soldUnknown: 0 });
  });

  it('goes with a trade of any day when it has none of its own', () => {
    expect(position({ entries: [typed('buy', 1, 100 * M, null)], trades: [fills()], owned: 2 }).known).toBe(1);
  });

  it('is the same one as the fills of a trade that add up to it', () => {
    const mine = typed('buy', 10, 2 * M, '2026-06-11');
    const steps = (...given) => trade(given.map(([quantity, price, day]) => ['buy', quantity, price, day]));
    const result = position({ entries: [mine], trades: [steps([4, 2 * M, '2026-06-10'], [6, 2 * M, '2026-06-12'])], owned: 12 });
    expect(result).toMatchObject({ known: 10, missing: 2, cost: 20 * M, sources: ['trade'] });
    expect(rowOf(result, mine)).toMatchObject({ counts: 0, same: 'trade', near: false });

    const knownWith = (...given) => position({ entries: [mine], trades: [steps(...given)], owned: 50 }).known;
    // The price is that of all of them together: 4 at 1.9M and 6 at 2.05M make 19.9M.
    expect(knownWith([4, 1_900_000, '2026-06-10'], [6, 2_050_000, '2026-06-10'])).toBe(10);
    // One before them and one after them have nothing to do with it.
    expect(knownWith([3, 2 * M, '2026-06-10'], [4, 2 * M, '2026-06-10'], [6, 2 * M, '2026-06-10'], [5, 2 * M, '2026-06-10'])).toBe(18);
    // One after the other means by their time, however they are listed.
    const three = steps([4, 2 * M, '2026-06-10'], [6, 2 * M, '2026-06-11'], [5, 2 * M, '2026-06-12']);
    const listed = { ...three, buys: [three.buys[0], three.buys[2], three.buys[1]] };
    expect(position({ entries: [mine], trades: [listed], owned: 50 }).known).toBe(15);
    // They do not add up, and one of them is too far away.
    expect(knownWith([4, 2 * M, '2026-06-10'], [5, 2 * M, '2026-06-10'])).toBe(19);
    expect(knownWith([4, 2 * M, '2026-06-07'], [6, 2 * M, '2026-06-10'])).toBe(20);
    // Without a day it goes with those of any.
    const undated = typed('buy', 10, 2 * M, null);
    expect(position({ entries: [undated], trades: [steps([4, 2 * M, '2026-01-10'], [6, 2 * M, '2026-06-10'])], owned: 50 }).known).toBe(10);
  });

  it('does not add up the fills of two trades, or buys and sells', () => {
    const mine = typed('buy', 10, 2 * M, '2026-06-10');
    const two = [trade([['buy', 4, 2 * M, '2026-06-10']]), trade([['buy', 6, 2 * M, '2026-06-10']])];
    expect(position({ entries: [mine], trades: two, owned: 50 }).known).toBe(20);
    const both = trade([['buy', 6, 2 * M, '2026-06-10'], ['sell', 4, 2 * M, '2026-06-10']]);
    expect(rowOf(position({ entries: [mine], trades: [both] }), mine)).toMatchObject({ counts: 10, same: null });
  });

  it('takes a fill once, be it alone or with others', () => {
    const [five, ten] = [typed('buy', 5, 2 * M, '2026-06-10'), typed('buy', 10, 2 * M, '2026-06-10')];
    const steps = trade([['buy', 4, 2 * M, '2026-06-10'], ['buy', 5, 2 * M, '2026-06-10'], ['buy', 6, 2 * M, '2026-06-10']]);
    const result = position({ entries: [five, ten], trades: [steps], owned: 50 });
    // The fill of 5 is the one of 5, and the two beside it make up the 10.
    expect(result.known).toBe(15);
    expect([rowOf(result, five).same, rowOf(result, ten).same]).toEqual(['trade', 'trade']);
    // A second record of 10 finds nothing more.
    expect(position({ entries: [five, ten, typed('buy', 10, 2 * M, '2026-06-10')], trades: [steps], owned: 50 }).known).toBe(25);
  });

  it('is asked about when the fills that add up to it had another price', () => {
    const mine = typed('buy', 10, 2 * M, '2026-06-10');
    const at80 = trade([['buy', 4, 1_600_000, '2026-06-10'], ['buy', 6, 1_600_000, '2026-06-10']]);
    expect(rowOf(position({ entries: [mine], trades: [at80] }), mine)).toMatchObject({ counts: 10, same: null, near: true });
    // Not when it is found in another trade, nor when these are those of another record.
    const exact = trade([['buy', 10, 2 * M, '2026-06-10']]);
    expect(rowOf(position({ entries: [mine], trades: [at80, exact] }), mine)).toMatchObject({ same: 'trade', near: false });
    const theirs = typed('buy', 10, 1_600_000, '2026-06-10');
    expect(rowOf(position({ entries: [mine, theirs], trades: [at80] }), mine)).toMatchObject({ counts: 10, near: false });
  });

  it('is matched one by one: two typed ones against one trade leave one', () => {
    const near = typed('buy', 1, 100 * M, '2026-06-12');
    const nearer = typed('buy', 1, 100 * M, '2026-06-11');
    const result = position({ entries: [near, nearer], trades: [fills()], owned: 2 });
    expect(result.known).toBe(2);
    expect([rowOf(result, near).counts, rowOf(result, nearer).counts]).toEqual([1, 0]);
    // The price goes before the time, and a day that is known before one that is not.
    const exact = typed('buy', 1, 100 * M, '2026-06-13');
    const close = typed('buy', 1, 101 * M, '2026-06-10');
    const byPrice = position({ entries: [close, exact], trades: [fills()], owned: 2 });
    expect([rowOf(byPrice, close).counts, rowOf(byPrice, exact).counts]).toEqual([1, 0]);
    const undated = typed('buy', 1, 100 * M, null, { typedOn: '2026-06-10' });
    const byDay = position({ entries: [undated, exact], trades: [fills()], owned: 2 });
    expect([rowOf(byDay, undated).counts, rowOf(byDay, exact).counts]).toEqual([1, 0]);
  });

  it('counts beside the trade when the player says so, and not at all when left out', () => {
    const separate = typed('buy', 1, 100 * M, '2026-06-10', { counted: 'yes' });
    const result = position({ entries: [separate], trades: [fills()], owned: 2 });
    expect(result).toMatchObject({ known: 2, cost: 200 * M, sources: ['typed', 'trade'] });
    expect(rowOf(result, separate)).toMatchObject({ counts: 1, same: null, near: false, counted: 'yes' });
    const out = typed('buy', 1, 50 * M, '2026-06-10', { counted: 'no' });
    const without = position({ entries: [out], trades: [fills()], owned: 2 });
    expect(without).toMatchObject({ known: 1, cost: 100 * M });
    expect(rowOf(without, out)).toMatchObject({ counts: 0, same: null, near: false, counted: 'no' });
  });
});

describe('positionOf: an offer that was written down too', () => {
  const offer = (options) => seen('buy', 1, 100 * M, '2026-12-10', { to: '2026-12-12', ...options });

  it('counts once, and what is written down stands', () => {
    const mine = typed('buy', 1, 100_500_000, '2026-12-10');
    const watched = offer();
    const result = position({ entries: [mine], offers: [watched], owned: 2 });
    expect(result).toMatchObject({ known: 1, missing: 1, cost: 100_500_000, sources: ['typed'] });
    expect(rowOf(result, watched)).toMatchObject({ kind: 'offer', counts: 0, same: 'typed', near: false });
    expect(rowOf(result, mine)).toMatchObject({ counts: 1, same: null });
  });

  it('is the same one from 3 days before it was seen to 7 days after it last grew', () => {
    const typedOn = (day) => position({ entries: [typed('buy', 1, 100 * M, day)], offers: [offer()], owned: 2 }).known;
    expect(['2026-12-06', '2026-12-07', '2026-12-19', '2026-12-20'].map(typedOn)).toEqual([2, 1, 1, 2]);
    const tradedOn = (day) => position({ trades: [trade([['buy', 1, 100 * M, day]])], offers: [offer()], owned: 2 }).known;
    expect(['2026-12-06', '2026-12-07', '2026-12-19', '2026-12-20'].map(tradedOn)).toEqual([2, 1, 1, 2]);
  });

  it('may be up to 14 days older when GearScape did not see it begin', () => {
    const typedOn = (day) => position({ entries: [typed('buy', 1, 100 * M, day)], offers: [offer({ begun: false })], owned: 2 }).known;
    expect(['2026-11-25', '2026-11-26', '2026-12-19', '2026-12-20'].map(typedOn)).toEqual([2, 1, 1, 2]);
  });

  // The same item a year ago for nearly the same price is another purchase.
  it('is not taken for one of last year', () => {
    const lastYear = typed('buy', 1, 100 * M, null, { typedOn: '2025-12-20' });
    const now = seen('buy', 1, 101 * M, '2026-03-10', { begun: false });
    expect(position({ entries: [lastYear], offers: [now], owned: 2 })).toMatchObject({ known: 2, cost: 201 * M });
  });

  it('goes with an undated record by the day that was typed', () => {
    const typedOn = (day, begun = true) =>
      position({ entries: [typed('buy', 1, 100 * M, null, { typedOn: day })], offers: [offer({ begun })], owned: 2 }).known;
    expect(['2026-12-06', '2026-12-07', '2026-12-19', '2026-12-20'].map((day) => typedOn(day))).toEqual([2, 1, 1, 2]);
    expect(['2026-11-25', '2026-11-26'].map((day) => typedOn(day, false))).toEqual([2, 1]);
  });

  it('is the same one within 2% of what was paid or of what was asked, and asked about up to 25% away', () => {
    const watched = offer({ asked: 110 * M }); // asked 110M, paid 100M
    const typedAt = (price) => {
      const result = position({ entries: [typed('buy', 1, price, '2026-12-10')], offers: [watched], owned: 2 });
      return [result.known, rowOf(result, watched).near];
    };
    expect(typedAt(98 * M)).toEqual([1, false]);
    expect(typedAt(98 * M - 1)).toEqual([2, true]);
    expect(typedAt(105 * M)).toEqual([2, true]);
    expect(typedAt(107_800_000)).toEqual([1, false]); // 2.2M below 110M
    expect(typedAt(107_799_999)).toEqual([2, true]);
    expect(typedAt(110 * M)).toEqual([1, false]);
    expect(typedAt(75 * M)).toEqual([2, true]);
    expect(typedAt(75 * M - 1)).toEqual([2, false]);
    expect(typedAt(146_666_666)).toEqual([2, true]); // 110M is 75% of 146,666,667
    expect(typedAt(146_666_667)).toEqual([2, false]);
  });

  it('is not asked about at the wrong time, on the other side or once the record is used up', () => {
    const watched = offer();
    const nearOf = (given) => rowOf(position({ offers: [watched], owned: 3, ...given }), watched).near;
    expect(nearOf({ entries: [typed('buy', 1, 90 * M, '2026-12-10')] })).toBe(true);
    expect(nearOf({ entries: [typed('buy', 1, 90 * M, '2026-11-10')] })).toBe(false);
    expect(nearOf({ entries: [typed('sell', 1, 90 * M, '2026-12-10')] })).toBe(false);
    expect(nearOf({ entries: [typed('buy', 1, 90 * M, '2026-12-10')], offers: [watched, seen('buy', 1, 90 * M, '2026-12-10')] })).toBe(false);
  });

  it('counts beside the record when the player says so, and not at all when left out', () => {
    const mine = typed('buy', 1, 100 * M, '2026-12-10');
    const separate = offer({ counted: 'yes' });
    expect(position({ entries: [mine], offers: [separate], owned: 2 })).toMatchObject({ known: 2, cost: 200 * M });
    const out = offer({ counted: 'no' });
    const without = position({ offers: [out], owned: 2 });
    expect(without).toMatchObject({ known: 0, cost: null });
    expect(rowOf(without, out)).toMatchObject({ counts: 0, near: false, counted: 'no' });
    // One that is left out does not use the record up.
    expect(position({ entries: [mine], offers: [out, offer()], owned: 2 }).known).toBe(1);
    // A typed one that counts beside My Trades is still the offer, and one that is left out stands for nothing.
    expect(position({ entries: [{ ...mine, counted: 'yes' }], offers: [offer()], owned: 2 }).known).toBe(1);
    expect(position({ entries: [{ ...mine, counted: 'no' }], offers: [offer()], owned: 2 })).toMatchObject({ known: 1, sources: ['offer'] });
  });

  it('counts what is left of two offers against one fill', () => {
    const filled = trade([['buy', 10, 100, '2026-12-10']]);
    const same = seen('buy', 6, 600, '2026-12-10');
    const dearer = seen('buy', 6, 606, '2026-12-10');
    const result = position({ trades: [filled], offers: [dearer, same], owned: 20 });
    // The one at 100 goes first with all 6, the one at 101 with 4 of its 6. Its other 2 cost 202.
    expect([rowOf(result, same).counts, rowOf(result, dearer).counts]).toEqual([0, 2]);
    expect(rowOf(result, dearer)).toMatchObject({ same: 'trade', quantity: 6 });
    expect(result).toMatchObject({ known: 12, cost: 1202, sources: ['trade', 'offer'] });
  });

  it('counts what is left of one offer against two fills', () => {
    const filled = trade([['buy', 4, 100, '2026-12-10'], ['buy', 3, 100, '2026-12-11']]);
    const watched = seen('buy', 10, 1000, '2026-12-10');
    const result = position({ trades: [filled], offers: [watched], owned: 20 });
    expect(rowOf(result, watched)).toMatchObject({ counts: 3, same: 'trade' });
    expect(result).toMatchObject({ known: 10, cost: 1000 });
    // An offer smaller than the two of them is used up, and does not go below nothing.
    const smaller = seen('buy', 5, 500, '2026-12-10');
    const less = position({ trades: [filled], offers: [smaller], owned: 20 });
    expect(rowOf(less, smaller).counts).toBe(0);
    expect(less).toMatchObject({ known: 7, cost: 700 });
  });

  it('names the record it goes with first when there are two', () => {
    const watched = seen('buy', 10, 1000, '2026-12-10');
    const given = { entries: [typed('buy', 4, 100, '2026-12-10')], trades: [trade([['buy', 6, 101, '2026-12-10']])], offers: [watched], owned: 20 };
    const result = position(given);
    expect(rowOf(result, watched)).toMatchObject({ counts: 0, same: 'typed' });
    expect(result).toMatchObject({ known: 10, cost: 1006 });
  });

  it('goes with the nearest time where the prices are the same', () => {
    const early = seen('buy', 1, 100 * M, '2026-12-01');
    const late = seen('buy', 1, 100 * M, '2026-12-05');
    const result = position({ entries: [typed('buy', 1, 100 * M, '2026-12-04')], offers: [early, late], owned: 2 });
    expect([rowOf(result, early).counts, rowOf(result, late).counts]).toEqual([1, 0]);
    // Written down for the day before the nearer of the two, and three days before the other.
    const [far, near] = [seen('buy', 1, 100 * M, '2026-12-13', { id: 'a' }), seen('buy', 1, 100 * M, '2026-12-11', { id: 'b' })];
    const before = position({ entries: [typed('buy', 1, 100 * M, '2026-12-10')], offers: [far, near], owned: 2 });
    expect([rowOf(before, far).counts, rowOf(before, near).counts]).toEqual([1, 0]);
  });

  it('shares out the gp and the tax of a sale of which a part was written down', () => {
    const entries = [typed('buy', 10, 100, '2026-12-01'), typed('sell', 4, 200, '2026-12-10')];
    const sold = seen('sell', 10, 2000, '2026-12-10'); // 4 gp of tax each
    // Four as typed, six as seen: ten at 196 less 1,000.
    expect(position({ entries, offers: [sold] })).toMatchObject({ known: 0, realized: 960, soldUnknown: 0 });
  });
});

describe('positionOf: typed, traded and seen together', () => {
  const day = '2026-12-10';
  const mine = typed('buy', 1, 100 * M, day);
  const bought = trade([['buy', 1, 100 * M, day]]);
  const watched = seen('buy', 1, 100 * M, day);

  it('counts one purchase once that stands in all three', () => {
    const result = position({ entries: [mine], trades: [bought], offers: [watched], owned: 3 });
    expect(result).toMatchObject({ known: 1, missing: 2, cost: 100 * M, sources: ['trade'] });
    expect(rowOf(result, watched)).toMatchObject({ counts: 0, same: 'trade' });
    expect(rowOf(result, mine)).toMatchObject({ counts: 0, same: 'trade' });
  });

  it('counts two purchases of which the player wrote down one and My Trades holds the other', () => {
    // The player said that they are two. The offer is the one of My Trades, the nearer in price, and not a third.
    const separate = typed('buy', 1, 100_500_000, day, { counted: 'yes' });
    const result = position({ entries: [separate], trades: [bought], offers: [watched], owned: 3 });
    expect(result).toMatchObject({ known: 2, missing: 1, cost: 200_500_000, sources: ['typed', 'trade'] });
    expect(rowOf(result, separate)).toMatchObject({ counts: 1, same: null, near: false, counted: 'yes' });
  });

  it('does not let one record stand for two offers', () => {
    const second = seen('buy', 1, 100 * M, '2026-12-11');
    expect(position({ entries: [mine], trades: [bought], offers: [watched, second], owned: 3 }).known).toBe(2);
  });

  it('counts the same with and without the licence', () => {
    const locked = position({ entries: [mine], offers: [watched], owned: 1 });
    const open = position({ entries: [mine], trades: [bought], offers: [watched], owned: 1 });
    expect([locked.cost, open.cost]).toEqual([100 * M, 100 * M]);
  });

  it('does not take the purchase of another time for the one that was typed without a day', () => {
    // January's stands in My Trades, December's was seen. The typed one is one of the two.
    const january = trade([['buy', 1, 100 * M, '2026-01-10']]);
    const undated = typed('buy', 1, 100 * M, null, { typedOn: day });
    expect(position({ entries: [undated], trades: [january], offers: [watched], owned: 3 }).known).toBe(2);
  });

  it('lists every record with its source, the newest first and the undated last', () => {
    const given = {
      entries: [typed('buy', 2, 90 * M, null, { id: 'undated' }), typed('sell', 1, 120 * M, '2026-12-15', { id: 'typed' })],
      trades: [trade([['buy', 1, 100 * M, '2026-11-01'], ['sell', 1, 110 * M, '2026-12-01']])],
      offers: [seen('buy', 3, 200, '2026-12-05', { to: '2026-12-18', id: 'seen', asked: 70 })],
      owned: 4,
    };
    const [made] = given.trades;
    expect(position(given).history).toEqual([
      { kind: 'typed', id: 'typed', tradeId: null, side: 'sell', itemId: WHIP, quantity: 1, price: 120 * M, total: 120 * M, tax: 2_400_000, day: '2026-12-15', at: null, counts: 1, same: null, near: false, counted: 'auto', market: 'main', earned: 117_600_000 - (180 * M + 200) / 5, earnedOn: 1 },
      { kind: 'offer', id: 'seen', tradeId: null, side: 'buy', itemId: WHIP, quantity: 3, price: 200 / 3, total: 200, tax: 0, day: '2026-12-05', at: at('2026-12-05'), counts: 3, same: null, near: false, counted: 'auto', market: 'main', earned: null, earnedOn: 0 },
      { kind: 'trade', id: made.sells[0].id, tradeId: made.id, side: 'sell', itemId: WHIP, quantity: 1, price: 110 * M, total: 110 * M, tax: 2_200_000, day: '2026-12-01', at: at('2026-12-01'), counts: 1, same: null, near: false, counted: null, market: 'main', earned: null, earnedOn: 0 },
      { kind: 'trade', id: made.buys[0].id, tradeId: made.id, side: 'buy', itemId: WHIP, quantity: 1, price: 100 * M, total: 100 * M, tax: 0, day: '2026-11-01', at: at('2026-11-01'), counts: 1, same: null, near: false, counted: null, market: 'main', earned: null, earnedOn: 0 },
      { kind: 'typed', id: 'undated', tradeId: null, side: 'buy', itemId: WHIP, quantity: 2, price: 90 * M, total: 180 * M, tax: 0, day: null, at: null, counts: 2, same: null, near: false, counted: 'auto', market: 'main', earned: null, earnedOn: 0 },
    ]);
  });

  it('gives a sale the day it last grew', () => {
    const sold = seen('sell', 2, 400, '2026-12-05', { to: '2026-12-18' });
    expect(rowOf(position({ offers: [sold] }), sold)).toMatchObject({ day: '2026-12-18', at: at('2026-12-18'), tax: 8 });
  });
});

describe('positionOf: what each sale earned', () => {
  const earnedBy = (given, ...rows) => {
    const result = position(given);
    return [...rows.map((row) => { const { earned, earnedOn } = rowOf(result, row); return [earned, earnedOn]; }), result.realized];
  };

  it('is what it brought after tax without the average paid until then, and adds up to what the item earned', () => {
    const buys = [seen('buy', 6, 6 * M, '2026-12-01'), seen('buy', 4, 6 * M, '2026-12-02')]; // ten for 12m
    const first = seen('sell', 4, 8 * M, '2026-12-05');
    const more = seen('buy', 6, 12 * M, '2026-12-06'); // twelve for 19.2m
    const second = seen('sell', 3, 3 * M, '2026-12-08');
    const [one, two] = [8 * M - first.tax - 4_800_000, 3 * M - second.tax - 4_800_000];
    expect(two).toBeLessThan(0);
    expect(earnedBy({ offers: [...buys, first, more, second], owned: 9 }, first, more, second)).toEqual([[one, 4], [null, 0], [two, 3], one + two]);
  });

  it('is told of the ones whose price is known, and of none where no price is', () => {
    const [bought, sold] = [seen('buy', 1, 1 * M, '2026-12-01'), seen('sell', 3, 6 * M, '2026-12-05')];
    const one = Math.round((6 * M - sold.tax) / 3) - 1 * M;
    expect(earnedBy({ offers: [bought, sold] }, sold)).toEqual([[one, 1], one]);
    expect(earnedBy({ offers: [sold] }, sold)).toEqual([[null, 0], null]);
  });

  it('is nothing for a sale that is left out or stands in another record', () => {
    const [bought, left] = [seen('buy', 1, 1 * M, '2026-12-01'), seen('sell', 1, 2 * M, '2026-12-05', { counted: 'no' })];
    expect(earnedBy({ offers: [bought, left], owned: 1 }, left)).toEqual([[null, 0], null]);
    const written = typed('sell', 1, 2 * M, '2026-12-05');
    const same = seen('sell', 1, 2 * M, '2026-12-05');
    expect(earnedBy({ entries: [written], offers: [bought, same] }, same)[0]).toEqual([null, 0]);
  });
});

// Histories nobody would think of, the same ones at every run. Each is of a hundred days, with records of all three kinds, some
// with a price typed for ones that were owned, and prices so close together that some records are the same purchase.
describe('positionOf: whatever is recorded', () => {
  // mulberry32, a small generator that starts from a seed. → a number from 0 up to 1.
  function numbersFrom(seed) {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }
  const START = '2026-09-01';

  function historyFrom(random) {
    const int = (low, high) => low + Math.floor(random() * (high - low + 1));
    const chance = (part) => random() < part;
    const side = () => (chance(0.6) ? 'buy' : 'sell');
    const price = () => int(80, 130) * 1000 + int(0, 9);
    const records = { entries: [], offers: [], trades: [] };
    for (let count = int(3, 10); count > 0; count -= 1) {
      const [day, quantity] = [int(0, 90), int(1, 3)];
      const later = day + int(0, 10);
      const kind = chance(0.5) ? 'typed' : ['seen', 'trade'][int(0, 1)];
      if (kind === 'typed') {
        const ofOwned = int(0, quantity);
        const more = { typedOn: at(addDays(START, later), int(1, 23)), ofOwned, ownedThen: ofOwned + int(0, 3) };
        records.entries.push(typed(side(), quantity, price(), chance(0.4) ? null : addDays(START, day), more));
      } else if (kind === 'seen') {
        const more = { to: addDays(START, later), begun: chance(0.7), inSlot: chance(0.3) };
        records.offers.push(seen(side(), quantity, quantity * price() + int(0, quantity - 1), addDays(START, day), more));
      } else {
        const sale = ['sell', int(1, quantity), price(), addDays(START, later)];
        records.trades.push(trade([['buy', quantity, price(), addDays(START, day)], ...(chance(0.5) ? [sale] : [])], { closed: chance(0.5) }));
      }
    }
    return records;
  }
  const random = numbersFrom(20261226);
  const histories = Array.from({ length: 400 }, () => historyFrom(random));

  it('earned the same however many are owned, whenever the bank was read and whenever the first one was seen', () => {
    const met = { earned: 0, unknown: 0, onTheWay: 0, theirs: 0 };
    for (const records of histories) {
      const { realized, soldUnknown } = position(records);
      for (const owned of [0, 1, 2, 5, 30]) {
        for (const bankAt of [null, at(addDays(START, 40))]) {
          for (const heldSince of [null, addDays(START, 20), addDays(START, 70)]) {
            const result = position({ ...records, owned, bankAt, heldSince });
            expect({ realized: result.realized, soldUnknown: result.soldUnknown }).toEqual({ realized, soldUnknown });
            if (result.onTheWay > 0) met.onTheWay += 1;
          }
        }
      }
      if (realized !== null) met.earned += 1;
      if (soldUnknown > 0) met.unknown += 1;
      const ofNone = records.entries.map((entry) => ({ ...entry, ofOwned: 0 }));
      if (position({ ...records, entries: ofNone }).realized !== realized) met.theirs += 1;
    }
    // Or it would say nothing.
    for (const [what, times] of Object.entries(met)) expect(times, what).toBeGreaterThan(40);
  });

  it('loses no gp: what was paid is in what is there, or in what was sold', () => {
    let checked = 0;
    for (const { entries, offers } of histories) {
      const all = position({ entries, offers, owned: 1000 });
      // A part of a record is a rounded part of its gp.
      if (all.soldUnknown > 0 || all.history.some(({ counts, quantity }) => counts > 0 && counts < quantity)) continue;
      const gpOf = (side) => all.history.filter((row) => row.side === side && row.counts > 0).reduce((sum, { total, tax }) => sum + total - tax, 0);
      expect(gpOf('buy')).toBe((all.cost ?? 0) + gpOf('sell') - (all.realized ?? 0));
      checked += 1;
    }
    expect(checked).toBeGreaterThan(40);
  });
});

describe('positionOf: whatever it is given', () => {
  const given = {
    entries: [
      typed('buy', 5, 100, '2026-12-01'), typed('buy', 5, 101, '2026-12-02'), typed('sell', 3, 150, '2026-12-08'),
      typed('sell', 3, 160, '2026-12-08'), typed('buy', 2, 99, null),
    ],
    offers: [seen('buy', 6, 600, '2026-12-01'), seen('buy', 6, 606, '2026-12-01'), seen('sell', 4, 640, '2026-12-08'), seen('buy', 5, 500, '2026-12-03')],
    trades: [trade([['buy', 5, 100, '2026-12-01'], ['buy', 4, 110, '2026-12-04']]), trade([['buy', 5, 100, '2026-12-01']])],
  };

  it('does not depend on the order of the records', () => {
    const turned = { entries: given.entries.toReversed(), offers: given.offers.toReversed(), trades: given.trades.toReversed() };
    for (const owned of [0, 3, 12, 50]) expect(position({ ...turned, owned })).toEqual(position({ ...given, owned }));
  });

  it('settles by itself which of two that are the same is taken', () => {
    const [one, two] = [typed('buy', 1, 100, '2026-12-01'), typed('buy', 1, 100, '2026-12-01')];
    const trades = [trade([['buy', 1, 100, '2026-12-01']])];
    expect(position({ entries: [one, two], trades, owned: 2 })).toEqual(position({ entries: [two, one], trades, owned: 2 }));
  });

  it('leaves the records alone', () => {
    const copy = structuredClone(given);
    position({ ...given, owned: 7 });
    expect(given).toEqual(copy);
  });

  it('stays a whole number for the largest amounts there are', () => {
    const entries = Array.from({ length: 5 }, () => typed('buy', 2_147_483_647, 1001, '2026-12-01'));
    const sale = typed('sell', 2_147_483_646, 1001, '2026-12-02');
    const { cost, realized, known } = position({ entries: [...entries, sale], owned: 5 * 2_147_483_647 - 2_147_483_646 });
    // Every one cost 1,001, and brings 1,001 less 20 of tax.
    expect(cost).toBe(known * 1001);
    expect(realized).toBe(-20 * 2_147_483_646);
  });

  it('is not put off by a fill whose time falls on no day', () => {
    const made = trade([['buy', 1, 100, '2026-12-01']]);
    const damaged = { ...made, buys: [{ ...made.buys[0], at: 9e15 }] };
    const result = position({ entries: [typed('buy', 1, 100, '2026-12-01')], offers: [seen('buy', 1, 100, '2026-12-01')], trades: [damaged], owned: 2 });
    expect(result).toMatchObject({ known: 2, cost: 200, lastBought: '2026-12-01' });
  });
});
