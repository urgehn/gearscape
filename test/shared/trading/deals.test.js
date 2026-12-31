// What the Grand Exchange offers PvMCore saw come to. The books here are made by the function the app makes them with, one look
// at the slots after the other, so that what is tested is what happens when the game is played.
import { describe, expect, it } from 'vitest';
import { emptyBook, seeOffers } from '../../../src/shared/portfolio/book.js';
import { dayOf } from '../../../src/shared/portfolio/days.js';
import { positionOf } from '../../../src/shared/portfolio/cost.js';
import { countsOf, dealStatistics, dealsOf, isUnderWay, limitLedger } from '../../../src/shared/trading/deals.js';
import { addFill, closeTrade, emptyLedger, limitUsed, startTrade } from '../../../src/shared/trading/ledger.js';
import { sellTax } from '../../../src/shared/ge.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = new Date(2026, 11, 31, 12).getTime();
const ESSENCE = 27616;
const WHIP = 4151;
const NAMES = { [ESSENCE]: 'Ancient essence', [WHIP]: 'Abyssal whip' };

const buy = (itemId, done, total, price, over = {}) => ({ slot: 0, side: 'buy', itemId, listed: price, total, done, spent: done * price, state: done === total ? 'finished' : 'running', ...over });
const sell = (...given) => ({ ...buy(...given), side: 'sell' });

// looks: [time, [what the slots show]], one after the other. → the book after them.
function bookAfter(looks, start = emptyBook()) {
  let [book, before, ids] = [start, [], start.offers.length];
  for (const [at, offers] of looks) {
    book = seeOffers(book, { at, offers }, { before, newId: () => `o${(ids += 1)}` });
    before = offers;
  }
  return book;
}

const NO_DOUBTS = { repeats: new Map(), twins: new Map(), chosen: new Map() };
const deal = (book, { trades = [], countOf = null, bankAt = null, slots = null, sellOf = () => null, now = NOW } = {}) => dealsOf(
  { book, trades, ...NO_DOUBTS },
  { countOf, bankAt, slots, infoOf: (id) => (NAMES[id] === undefined ? null : { name: NAMES[id], icon: null }), sellOf, now },
);
const only = (...given) => deal(...given).deals[0];

describe('dealsOf', () => {
  it('has a purchase with its item, how many, what was really paid and when', () => {
    const at = NOW - HOUR;
    // Asked for at 12, and filled for less in part.
    const { deals, log } = deal(bookAfter([[at, [buy(ESSENCE, 1000, 1000, 12, { spent: 11_500 })]]]));
    expect(deals).toHaveLength(1);
    expect(deals[0]).toMatchObject({ itemId: ESSENCE, name: 'Ancient essence', bought: 1000, spent: 11_500, sold: 0, held: 1000, cost: 11_500, average: 11.5, realized: null, lastAt: at });
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ side: 'buy', itemId: ESSENCE, name: 'Ancient essence', quantity: 1000, price: 11.5, total: 11_500, at, source: 'seen' });
  });

  it('works out what buying and selling one item earned, after tax', () => {
    const book = bookAfter([
      [NOW - 2 * HOUR, [buy(WHIP, 2, 2, 1_500_000)]],
      [NOW - HOUR, []],
      [NOW - 50 * MINUTE, []],
      [NOW - 40 * MINUTE, [sell(WHIP, 2, 2, 1_600_000)]],
    ]);
    const tax = 2 * sellTax(1_600_000);
    const found = only(book);
    expect(found).toMatchObject({ bought: 2, sold: 2, held: 0, cost: 0, average: null, received: 3_200_000 - tax, tax, realized: 200_000 - tax, soldUnknown: 0 });
    expect(found.round).toMatchObject({ bought: 2, sold: 2, earned: 200_000 - tax, soldUnknown: 0 });
  });

  it('follows an offer that fills bit by bit as one purchase, and a sale the same way', () => {
    const start = NOW - 5 * HOUR;
    const buying = bookAfter([
      [start, [buy(ESSENCE, 0, 1000, 12)]],
      [start + MINUTE, [buy(ESSENCE, 200, 1000, 12)]],
      [start + 2 * MINUTE, [buy(ESSENCE, 650, 1000, 12)]],
    ]);
    expect(deal(buying).log).toHaveLength(1);
    expect(only(buying)).toMatchObject({ bought: 650, held: 650, buying: { done: 650, total: 1000, price: 12, isRunning: true }, selling: null });

    let book = bookAfter([[start + 3 * MINUTE, [buy(ESSENCE, 1000, 1000, 12)]], [start + 4 * MINUTE, [sell(ESSENCE, 0, 1000, 14)]]], buying);
    // Out of its slot by now, so nothing is being bought any more.
    expect(only(book, { slots: [sell(ESSENCE, 0, 1000, 14)] })).toMatchObject({ held: 1000, buying: null, selling: { done: 0, total: 1000, price: 14, isRunning: true } });
    book = bookAfter([[start + 5 * MINUTE, [sell(ESSENCE, 400, 1000, 14)]]], book);
    const each = 14 - sellTax(14) - 12;
    expect(only(book)).toMatchObject({ bought: 1000, sold: 400, held: 600, realized: 400 * each, selling: { done: 400, total: 1000, isRunning: true } });
    book = bookAfter([[start + 6 * MINUTE, [sell(ESSENCE, 1000, 1000, 14)]]], book);
    expect(only(book)).toMatchObject({ sold: 1000, held: 0, realized: 1000 * each });
    expect(deal(book).log).toHaveLength(2);
  });

  it('counts purchases at several prices at their average, as Bank does', () => {
    const book = bookAfter([
      [NOW - 3 * HOUR, [buy(WHIP, 10, 10, 1000), buy(WHIP, 30, 30, 1200, { slot: 1 })]],
      [NOW - 2 * HOUR, [sell(WHIP, 20, 20, 1500, { slot: 2 })]],
    ]);
    const [cost, tax] = [10 * 1000 + 30 * 1200, 20 * sellTax(1500)];
    expect(only(book)).toMatchObject({ bought: 40, held: 20, average: cost / 40, cost: cost / 2, realized: 20 * 1500 - tax - cost / 2 });
    const { realized } = positionOf({ entries: [], offers: book.offers, trades: [], owned: 0, bankAt: null, heldSince: null });
    expect(only(book).realized).toBe(realized);
  });

  it('has a quick trade of a few seconds, bought and sold between two looks at the page', () => {
    const at = NOW - MINUTE;
    const book = bookAfter([[at, [buy(ESSENCE, 5000, 5000, 12)]], [at + 3000, []], [at + 6000, []], [at + 9000, [sell(ESSENCE, 5000, 5000, 13)]]]);
    expect(only(book)).toMatchObject({ bought: 5000, sold: 5000, held: 0, realized: 5000 * (13 - sellTax(13) - 12) });
  });

  it('does not count an offer again that is seen again, also after a restart', () => {
    const at = NOW - HOUR;
    const once = bookAfter([[at, [buy(ESSENCE, 1000, 1000, 12)]], [at + 3000, [buy(ESSENCE, 1000, 1000, 12)]]]);
    // A new run of the app reads the file and does not know what the look before showed.
    const again = seeOffers(JSON.parse(JSON.stringify(once)), { at: at + HOUR / 2, offers: [buy(ESSENCE, 1000, 1000, 12)] }, { before: null, newId: () => 'again' });
    expect(deal(again)).toEqual(deal(once));
    expect(only(again).bought).toBe(1000);
  });

  it('begins a new round once everything was sold, and keeps what the ones before earned', () => {
    const book = bookAfter([
      [NOW - 9 * HOUR, [buy(WHIP, 1, 1, 1000)]], [NOW - 8 * HOUR, [sell(WHIP, 1, 1, 1500)]],
      [NOW - 2 * HOUR, [buy(WHIP, 3, 3, 1100)]], [NOW - HOUR, [sell(WHIP, 1, 3, 1500)]],
    ]);
    const net = 1500 - sellTax(1500);
    const found = only(book);
    expect(found.realized).toBe(net - 1000 + net - 1100);
    expect(found.round).toMatchObject({ bought: 3, sold: 1, earned: net - 1100, since: NOW - 2 * HOUR });
  });

  it('says of a sale without a known purchase that its cost is not known, and gives it no profit', () => {
    const book = bookAfter([[NOW - 2 * HOUR, [buy(WHIP, 1, 1, 1000)]], [NOW - HOUR, [sell(WHIP, 3, 3, 1500)]]]);
    const found = deal(book);
    expect(found.deals[0]).toMatchObject({ sold: 3, soldUnknown: 2, held: 0, realized: 1500 - sellTax(1500) - 1000 });
    expect(found.log[0]).toMatchObject({ side: 'sell', quantity: 3, earnedOn: 1 });
    expect(only(bookAfter([[NOW - HOUR, [sell(WHIP, 3, 3, 1500)]]]))).toMatchObject({ realized: null, soldUnknown: 3 });
  });

  it('knows an offer from its slot before anything of it is done', () => {
    const { deals, log } = deal(emptyBook(), { slots: [buy(ESSENCE, 0, 179_340, 12)] });
    expect(deals).toHaveLength(1);
    expect(deals[0]).toMatchObject({ itemId: ESSENCE, bought: 0, held: 0, buying: { done: 0, total: 179_340, price: 12, isRunning: true }, round: null });
    expect(log).toEqual([]);
    expect(isUnderWay(deals[0], NOW)).toBe(true);
  });

  it('adds up several slots of one item, and tells what waits to be collected from what still runs', () => {
    const slots = [buy(ESSENCE, 100, 100, 12), buy(ESSENCE, 50, 300, 11, { slot: 1 }), sell(WHIP, 1, 1, 1500, { slot: 2 }), { ...buy(WHIP, 1, 4, 900, { slot: 3 }), state: 'cancelled' }];
    const { deals } = deal(bookAfter([[NOW - HOUR, slots]]), { slots });
    const of = (id) => deals.find(({ itemId }) => itemId === id);
    expect(of(ESSENCE).buying).toEqual({ done: 150, total: 400, price: 11, isRunning: true });
    expect(of(WHIP)).toMatchObject({ selling: { done: 1, total: 1, isRunning: false }, buying: { done: 1, total: 4, isRunning: false } });
  });

  it('goes by the slots of the book where this run has not seen any yet, and just after a login, when all of them look empty', () => {
    const book = bookAfter([[NOW - HOUR, [buy(ESSENCE, 50, 300, 11)]]]);
    expect(only(book).buying).toMatchObject({ done: 50, total: 300 });
    expect(only(bookAfter([[NOW - HOUR, [buy(ESSENCE, 50, 300, 11)]], [NOW, []]]), { slots: [] }).buying).toMatchObject({ done: 50, total: 300 });
    // Another offer in its place says that it is gone.
    expect(deal(book, { slots: [buy(WHIP, 0, 1, 900)] }).deals.find(({ itemId }) => itemId === ESSENCE).buying).toBeNull();
  });

  it('knows what an item could be sold for now, and what that would leave after tax', () => {
    const book = bookAfter([[NOW - HOUR, [buy(WHIP, 2, 2, 1000)]]]);
    expect(only(book, { sellOf: () => ({ sell: 1300, ageMs: 5 }) })).toMatchObject({ now: { sell: 1300, ageMs: 5 }, paper: 2 * (1300 - sellTax(1300)) - 2000, breakEven: 1020 });
    expect(only(book)).toMatchObject({ now: null, paper: null });
  });

  it('leaves out what the player said does not count, and says so in the list', () => {
    const book = bookAfter([[NOW - HOUR, [buy(WHIP, 2, 2, 1000)]]]);
    book.offers[0] = { ...book.offers[0], counted: 'no' };
    const { deals, log } = deal(book);
    expect(deals[0]).toMatchObject({ bought: 0, held: 0, realized: null });
    expect(log).toHaveLength(1);
    expect(log[0].isOut).toBe(true);
  });

  it('does not show an offer that is one of those left out, seen again', () => {
    const book = bookAfter([[NOW - HOUR, [buy(WHIP, 2, 2, 1000)]]]);
    const { deals, log } = dealsOf({ book, trades: [], ...NO_DOUBTS, repeats: new Map([['o1', { of: 'o0', isOut: true }]]) }, { countOf: null, bankAt: null, slots: [], infoOf: () => null, sellOf: () => null, now: NOW });
    expect({ deals, log }).toEqual({ deals: [], log: [] });
  });
});

describe('what is still there', () => {
  const at = NOW - 5 * HOUR;
  const bought = bookAfter([[at, [buy(ESSENCE, 1000, 1000, 12)]], [at + MINUTE, []], [at + 2 * MINUTE, []]]);
  const having = (count) => (itemId) => (itemId === ESSENCE ? count : 0);

  it('is what the containers show, once the bank was opened after the last trade', () => {
    const found = only(bought, { countOf: having(300), bankAt: NOW - HOUR, slots: [] });
    expect(found).toMatchObject({ bought: 1000, held: 300, gone: 700, cost: 3600, realized: null });
    // What was used is no loss, as nothing was sold.
    expect(only(bought, { countOf: having(0), bankAt: NOW - HOUR, slots: [] })).toMatchObject({ held: 0, gone: 1000, cost: 0, realized: null });
  });

  it('is what was bought as long as the bank was not opened since, or was never read', () => {
    expect(only(bought, { countOf: having(0), bankAt: at - HOUR, slots: [] })).toMatchObject({ held: 1000, gone: 0 });
    expect(only(bought, { countOf: having(0), bankAt: null, slots: [] })).toMatchObject({ held: 1000, gone: 0 });
    expect(only(bought, { countOf: null, bankAt: NOW, slots: [] })).toMatchObject({ held: 1000, gone: 0 });
  });

  it('counts what stands in a slot: to be sold, or bought and not collected', () => {
    expect(only(bought, { countOf: having(0), bankAt: NOW - HOUR, slots: [sell(ESSENCE, 0, 1000, 14)] })).toMatchObject({ held: 1000, gone: 0 });
    const inSlot = bookAfter([[at, [buy(ESSENCE, 1000, 1000, 12)]]]);
    expect(only(inSlot, { countOf: having(0), bankAt: NOW - HOUR })).toMatchObject({ held: 1000, gone: 0 });
  });

  it('does not take what was there before for bought', () => {
    expect(only(bought, { countOf: having(9000), bankAt: NOW - HOUR, slots: [] })).toMatchObject({ held: 1000, cost: 12_000 });
  });
});

describe('countsOf', () => {
  const sections = { bank: { value: { items: [{ id: ESSENCE, qty: 5 }, { id: 12_004, qty: 1 }] } }, inventory: { value: { items: [{ id: ESSENCE + 1, qty: 20 }] } } };
  it('counts bank notes, which have the next number, and gear by its family', () => {
    const countOf = countsOf(sections, (id) => ([WHIP, 12_004].includes(id) ? 'whip' : null));
    expect(countOf(ESSENCE)).toBe(25);
    expect(countOf(WHIP)).toBe(1);
    expect(countOf(999)).toBe(0);
  });
});

describe('what was written down by hand before', () => {
  const HOURS_AGO = NOW - 6 * HOUR;
  function written(fills, { closed = false } = {}) {
    let ledger = startTrade(emptyLedger(), { itemId: ESSENCE, name: 'Ancient essence', icon: null, exempt: false, plan: null }, { now: HOURS_AGO, id: 't1' }).ledger;
    fills.forEach(([side, quantity, price, at], i) => {
      ledger = addFill(ledger, 't1', side, { quantity, price, at }, { now: at, id: `f${i + 1}` }).ledger;
    });
    return closed ? closeTrade(ledger, 't1', { now: NOW }).ledger.trades : ledger.trades;
  }

  it('stays in the history, and its sales in the profit, where PvMCore did not see it', () => {
    const { deals, log } = deal(emptyBook(), { trades: written([['buy', 100, 10, HOURS_AGO], ['sell', 60, 20, HOURS_AGO + MINUTE]], { closed: true }) });
    expect(deals[0]).toMatchObject({ bought: 100, sold: 60, held: 40, realized: 60 * (20 - sellTax(20) - 10) });
    expect(log.map(({ side, source, at, recordId }) => ({ side, source, at, recordId }))).toEqual([
      { side: 'sell', source: 'written', at: HOURS_AGO + MINUTE, recordId: 't1' }, { side: 'buy', source: 'written', at: HOURS_AGO, recordId: 't1' },
    ]);
  });

  it('counts once what was written down and seen as well, by what was seen', () => {
    const seen = bookAfter([[HOURS_AGO, [buy(ESSENCE, 179_340, 179_340, 12, { spent: 179_340 * 11 })]]]);
    const trades = written([['buy', 173_865, 12, HOURS_AGO + 5 * MINUTE]]);
    const { deals, log } = deal(seen, { trades });
    expect(deals[0]).toMatchObject({ bought: 179_340, spent: 179_340 * 11, held: 179_340 });
    expect(log).toHaveLength(1);
    expect(log[0].source).toBe('seen');
  });

  it('is what an offer that is seen later sells, so that the sale has its cost', () => {
    const seen = bookAfter([[NOW - HOUR, [sell(ESSENCE, 100, 100, 20)]]]);
    expect(deal(seen, { trades: written([['buy', 100, 10, HOURS_AGO]]) }).deals[0]).toMatchObject({ bought: 100, sold: 100, held: 0, soldUnknown: 0, realized: 100 * (20 - sellTax(20) - 10) });
  });

  it('is not taken for the next purchase of the same item, which PvMCore saw begin later', () => {
    const seen = bookAfter([[NOW - 2 * HOUR, [buy(ESSENCE, 0, 100, 10)]], [NOW - 2 * HOUR + MINUTE, [buy(ESSENCE, 100, 100, 10)]]]);
    const trades = written([['buy', 100, 10, HOURS_AGO], ['sell', 100, 20, HOURS_AGO + MINUTE]], { closed: true });
    expect(deal(seen, { trades }).deals[0]).toMatchObject({ bought: 200, sold: 100, held: 100, soldUnknown: 0, realized: 100 * (20 - sellTax(20) - 10) });
  });

  it('keeps the part of it that was not seen, and what is too far away in time or price', () => {
    const seen = bookAfter([[HOURS_AGO, [buy(ESSENCE, 100, 100, 10)]]]);
    expect(deal(seen, { trades: written([['buy', 150, 10, HOURS_AGO]]) }).deals[0].bought).toBe(150);
    expect(deal(seen, { trades: written([['buy', 100, 20, HOURS_AGO]]) }).deals[0].bought).toBe(200);
    const long = bookAfter([[NOW - 40 * 24 * HOUR, [buy(ESSENCE, 100, 100, 10)]]]);
    expect(deal(long, { trades: written([['buy', 100, 10, HOURS_AGO]]) }).deals[0].bought).toBe(200);
  });

  it('does not count twice what was typed in Bank as well', () => {
    const entry = { id: 'e1', side: 'buy', itemId: ESSENCE, quantity: 100, price: 10, day: dayOf(HOURS_AGO), tax: 0, recordedAt: NOW, ofOwned: 0, ownedThen: 0, counted: 'auto' };
    expect(deal({ ...emptyBook(), entries: [entry] }, { trades: written([['buy', 100, 10, HOURS_AGO], ['sell', 100, 20, NOW - HOUR]]) }).deals[0]).toMatchObject({ bought: 100, sold: 100, held: 0 });
  });
});

// Such a trade has its own account, as it had before PvMCore followed the Grand Exchange, and as Bank has it still.
describe('a trade that was written down by hand, beside other purchases of the item', () => {
  const DAY = 24 * HOUR;
  const THEN = NOW - 6 * HOUR;
  // Three Abyssal whips, bought and sold in two goes. Tax: 27,000 on the first and 2 x 26,980 on the others.
  const WHIPS = [['buy', 3, 1_199_000], ['sell', 1, 1_350_000], ['sell', 2, 1_349_000]];
  const PROFIT = 370_040;
  // Two more, bought weeks before for more than those three were sold for.
  const typed = (over) => ({ id: 'e1', side: 'buy', itemId: WHIP, quantity: 2, price: 1_650_000, day: '2026-11-02', tax: 0, recordedAt: NOW - 20 * DAY, ofOwned: 0, ownedThen: 0, counted: 'auto', ...over });
  const older = [[NOW - 50 * DAY, [buy(WHIP, 2, 2, 1_650_000)]], [NOW - 50 * DAY + MINUTE, []], [NOW - 50 * DAY + 2 * MINUTE, []]];
  // The three as the slots showed them.
  const seenToo = [
    [THEN, [buy(WHIP, 3, 3, 1_199_000)]], [THEN + MINUTE, [sell(WHIP, 1, 1, 1_350_000)]], [THEN + 2 * MINUTE, []], [THEN + 3 * MINUTE, [sell(WHIP, 2, 2, 1_349_000)]],
  ];
  function handWritten(fills) {
    let ledger = startTrade(emptyLedger(), { itemId: WHIP, name: 'Abyssal whip', icon: null, exempt: false, plan: null }, { now: THEN, id: 't1' }).ledger;
    fills.forEach(([side, quantity, price], i) => {
      ledger = addFill(ledger, 't1', side, { quantity, price }, { now: THEN + i * MINUTE, id: `f${i + 1}` }).ledger;
    });
    return ledger.trades;
  }
  const inBank = ({ entries, offers }, trades, owned) => positionOf({ entries, offers, trades, owned, bankAt: NOW, heldSince: null });
  const OTHERS = [
    ['typed in Bank', { ...emptyBook(), entries: [typed()] }],
    ['seen by PvMCore', bookAfter(older)],
  ];

  it.each([['no others', emptyBook()], ...OTHERS])('keeps its profit, with %s', (_, book) => {
    const trades = handWritten(WHIPS);
    const { deals, log } = deal(book, { trades });
    expect(deals[0]).toMatchObject({ sold: 3, soldUnknown: 0, realized: PROFIT });
    expect(dealStatistics(deals, NOW).realized.all).toBe(PROFIT);
    // 1,350,000 - 27,000 - 1,199,000, and twice 1,349,000 - 26,980 - 1,199,000.
    expect(log.filter(({ side }) => side === 'sell').map(({ earned, earnedOn }) => [earned, earnedOn])).toEqual([[246_040, 2], [124_000, 1]]);
    expect(inBank(book, trades, deals[0].held).realized).toBe(PROFIT);
  });

  it.each(OTHERS)('leaves the others at what they cost, %s', (_, book) => {
    const trades = handWritten(WHIPS);
    const [whips] = deal(book, { trades }).deals;
    expect(whips).toMatchObject({ bought: 5, sold: 3, held: 2, cost: 3_300_000, average: 1_650_000 });
    expect(inBank(book, trades, 2)).toMatchObject({ known: 2, cost: 3_300_000 });
  });

  it('keeps it too where PvMCore saw the same purchase and the same sales', () => {
    const { deals, log } = deal(bookAfter([...older, ...seenToo]), { trades: handWritten(WHIPS) });
    expect(deals[0]).toMatchObject({ bought: 5, sold: 3, held: 2, cost: 3_300_000, soldUnknown: 0, realized: PROFIT });
    expect(log.map(({ side, quantity, source, earned }) => [side, quantity, source, earned])).toEqual([
      ['sell', 2, 'seen', 246_040], ['sell', 1, 'seen', 124_000], ['buy', 3, 'seen', null], ['buy', 2, 'seen', null],
    ]);
  });

  it('keeps it where only the purchase was seen, and typed in Bank as well', () => {
    const book = { ...bookAfter([...older, seenToo[0]]), entries: [typed({ id: 'e2', quantity: 3, price: 1_199_000, day: dayOf(THEN) })] };
    expect(deal(book, { trades: handWritten(WHIPS) }).deals[0]).toMatchObject({ bought: 5, sold: 3, held: 2, cost: 3_300_000, soldUnknown: 0, realized: PROFIT });
  });

  it('hands on what is left of it at the average of its own purchases', () => {
    const trades = handWritten([['buy', 1, 1_000_000], ['buy', 1, 1_200_000], ['sell', 1, 1_300_000]]);
    const own = 1_300_000 - sellTax(1_300_000) - 1_100_000;
    const book = bookAfter(older);
    expect(deal(book, { trades }).deals[0]).toMatchObject({ held: 3, cost: 3_300_000 + 1_100_000, realized: own });
    expect(inBank(book, trades, 3)).toMatchObject({ known: 3, cost: 3_300_000 + 1_100_000, realized: own });
    // A sale PvMCore sees later is no part of that trade: it goes by the average of all that is there.
    const later = bookAfter([[NOW - HOUR, [sell(WHIP, 3, 3, 1_500_000)]]], book);
    expect(deal(later, { trades }).deals[0]).toMatchObject({ held: 0, realized: own + 3 * (1_500_000 - sellTax(1_500_000)) - 4_400_000 });
  });

  it('changes nothing of what PvMCore follows by itself: those go by the average of all purchases', () => {
    const book = bookAfter([...older, ...seenToo]);
    const pooled = 3 * 1_349_000 + 1000 - 27_000 - 2 * 26_980 - (6_897_000 - 2 * 1_379_400);
    expect(deal(book).deals[0]).toMatchObject({ bought: 5, sold: 3, held: 2, cost: 2 * 1_379_400, realized: pooled });
    expect(inBank(book, [], 2)).toMatchObject({ realized: pooled, cost: 2 * 1_379_400 });
  });
});

describe('what was typed in Bank', () => {
  it('gives a sale its cost, and is no trade by itself', () => {
    const entry = { id: 'e1', side: 'buy', itemId: WHIP, quantity: 1, price: 1000, day: dayOf(NOW - 90 * 24 * HOUR), tax: 0, recordedAt: NOW - 2 * HOUR, ofOwned: 1, ownedThen: 1, counted: 'auto' };
    expect(deal({ ...emptyBook(), entries: [entry] }).deals).toEqual([]);
    const sold = bookAfter([[NOW - HOUR, [sell(WHIP, 1, 1, 1500)]]]);
    expect(deal({ ...sold, entries: [entry] }).deals[0]).toMatchObject({ sold: 1, soldUnknown: 0, realized: 1500 - sellTax(1500) - 1000 });
  });
});

describe('isUnderWay', () => {
  const at = (time) => only(bookAfter([[time, [buy(WHIP, 1, 1, 1000)]], [time + 1, []], [time + 2, []]]));
  it('is a trade with an offer in a slot, or with something left of a purchase of the last week', () => {
    expect(isUnderWay(at(NOW - HOUR), NOW)).toBe(true);
    expect(isUnderWay(at(NOW - 8 * 24 * HOUR), NOW)).toBe(false);
    const sold = only(bookAfter([[NOW - 2 * HOUR, [buy(WHIP, 1, 1, 1000)]], [NOW - HOUR, [sell(WHIP, 1, 1, 1500)]], [NOW - HOUR + 1, []], [NOW - HOUR + 2, []]]));
    expect(isUnderWay(sold, NOW)).toBe(false);
  });
});

describe('dealStatistics', () => {
  it('adds up what was earned by when it was sold, and what the rest is worth', () => {
    const DAY = 24 * HOUR;
    const book = bookAfter([
      [NOW - 60 * DAY, [buy(WHIP, 10, 10, 1000), buy(ESSENCE, 100, 100, 10, { slot: 1 })]],
      [NOW - 40 * DAY, [sell(WHIP, 1, 1, 2000)]], [NOW - 10 * DAY, [sell(WHIP, 1, 1, 1900)]],
      [NOW - 3 * DAY, [sell(WHIP, 1, 1, 1800)]], [NOW - HOUR, [sell(WHIP, 1, 1, 900)]],
    ]);
    const profit = (price) => price - sellTax(price) - 1000;
    const { deals } = deal(book, { sellOf: (id) => (id === WHIP ? { sell: 1100, ageMs: 0 } : null) });
    const [today, days3, days10, days40] = [900, 1800, 1900, 2000].map(profit);
    expect(dealStatistics(deals, NOW)).toEqual({
      realized: { today, week: today + days3, month: today + days3 + days10, all: today + days3 + days10 + days40 },
      tiedUp: 6000 + 1000, paper: 6 * profit(1100), unpriced: 1, soldUnknown: 0,
    });
    expect(deals.map(({ itemId }) => itemId)).toEqual([WHIP, ESSENCE]);
  });

  it('is all zeroes without a trade', () => {
    expect(dealStatistics([], NOW)).toEqual({ realized: { today: 0, week: 0, month: 0, all: 0 }, tiedUp: 0, paper: 0, unpriced: 0, soldUnknown: 0 });
  });
});

describe('limitLedger', () => {
  it('has the purchases as limitUsed() reads them, a long one by when it last filled', () => {
    const book = bookAfter([[NOW - 6 * HOUR, [buy(WHIP, 1, 70, 1000)]], [NOW - HOUR, [buy(WHIP, 40, 70, 1000)]]]);
    const { log } = deal(book);
    expect(limitUsed(limitLedger(log), WHIP, NOW)).toEqual({ quantity: 40, resetsAt: NOW + 3 * HOUR });
    expect(limitUsed(limitLedger(log), ESSENCE, NOW).quantity).toBe(0);
  });
});
