// The records that no sum counts, as the rows that show them.
import { describe, expect, it } from 'vitest';
import { asideRows } from '../../../src/shared/portfolio/aside.js';
import { addEntry, emptyBook, seeOffers } from '../../../src/shared/portfolio/book.js';
import { historyOf, positionOf } from '../../../src/shared/portfolio/cost.js';
import { addFill } from '../../../src/shared/trading/ledger.js';
import { playsIn } from '../market/playsIn.js';
import { HOUR, NOW, WHIP, ago, at, bookOf, offerOf, tradeOf } from './data.js';

const DAY = 24 * HOUR;
const NONE = { entries: [], offers: [], trades: [] };
// Hardcore Worlds until ten days ago, the main game since.
const MOVED = playsIn(NOW, ['hardcore'], ['main', NOW - 10 * DAY]);
const FIELDS = ['kind', 'id', 'tradeId', 'side', 'itemId', 'quantity', 'price', 'total', 'tax', 'day', 'at', 'counts', 'same', 'near', 'counted', 'market', 'earned', 'earnedOn'];

describe('the rows of records that no sum counts', () => {
  it('show what was bought and sold, of which market it was, and that none of it counts', () => {
    const { entries } = bookOf(['buy', WHIP, 2, 1_000_000, ago(30)]);
    const offer = { ...offerOf(WHIP, 1, 900_000, ago(20)), side: 'sell', tax: 18_000 };
    const trade = addFill({ v: 1, trades: [tradeOf(WHIP, 3, 800_000, ago(25), { closed: false })] }, `t${WHIP}`, 'sell', { quantity: 1, price: 850_000, at: at(ago(24)) }, { now: NOW, id: 's1' }).trade;
    const rows = historyOf(asideRows(MOVED, { entries, offers: [offer], trades: [trade] }, { bankAt: null }));

    expect(rows).toMatchObject([
      { kind: 'offer', id: 'o1', side: 'sell', quantity: 1, price: 900_000, total: 900_000, day: ago(20) },
      { kind: 'trade', tradeId: `t${WHIP}`, side: 'sell', quantity: 1, price: 850_000, day: ago(24) },
      { kind: 'trade', tradeId: `t${WHIP}`, side: 'buy', quantity: 3, price: 800_000, total: 2_400_000, day: ago(25) },
      { kind: 'typed', id: 'e1', side: 'buy', quantity: 2, price: 1_000_000, total: 2_000_000, day: ago(30) },
    ]);
    for (const row of rows) {
      expect(Object.keys(row)).toEqual(FIELDS);
      // The tax there is not known to be that of the main game.
      expect(row).toMatchObject({ counts: 0, same: null, near: false, tax: null, market: 'hardcore' });
    }
  });

  it('are of no known market where nobody can tell', () => {
    const { entries } = bookOf(['buy', WHIP, 1, 1_000_000, null], ['buy', WHIP, 1, 2_000_000, ago(5)], ['buy', WHIP, 1, 3_000_000, ago(20)]);
    const marketsBy = (file) => Object.fromEntries(asideRows(file, { ...NONE, entries }, { bankAt: null }).map(({ price, market }) => [price, market]));
    expect(marketsBy(MOVED)).toEqual({ 1_000_000: 'unknown', 2_000_000: 'main', 3_000_000: 'hardcore' });
    expect(new Set(Object.values(marketsBy(playsIn(NOW, [null]))))).toEqual(new Set(['unknown']));
  });

  it('are not taken for another record that looks like them and still is in the book', () => {
    const [counted, aside] = [ago(5), ago(20)].map((day, i) => ({ ...offerOf(WHIP, 1, 900_000, day), id: `o${i + 1}` }));
    // The word is about the first one, which began before anyone saw it. It was seen until the day after the second.
    const seen = { ...counted, at: aside.at, begun: false };
    const file = { ...MOVED, records: { o1: { period: 'p2', about: { side: 'buy', itemId: WHIP, price: 900_000, total: 1, at: aside.at } } } };
    const rowsWith = (book) => asideRows(file, { ...NONE, offers: [aside] }, { bankAt: null, book }).map(({ market }) => market);
    expect(rowsWith({ entries: [], offers: [seen, aside] })).toEqual(['hardcore']);
    expect(rowsWith({ entries: [], offers: [aside] })).toEqual(['main']);
  });

  it('keep what the player said of them', () => {
    const { offers } = seeOffers(emptyBook(), { at: at(ago(20)), offers: [{ slot: 0, side: 'buy', itemId: WHIP, listed: 5, total: 1, done: 1, spent: 5, state: 'finished' }] }, { before: [], newId: () => 'o1' });
    expect(asideRows(MOVED, { ...NONE, offers: [{ ...offers[0], counted: 'no' }] }, { bankAt: null })).toMatchObject([{ counted: 'no', counts: 0 }]);
  });

  it('say which purchase had not come out of the Grand Exchange when the bank was last read', () => {
    const offer = { ...offerOf(WHIP, 1, 900_000, ago(20)), inSlot: false };
    const isOnTheWay = (bankAt) => asideRows(MOVED, { ...NONE, offers: [offer] }, { bankAt })[0].isOnTheWay;
    expect([isOnTheWay(at(ago(21))), isOnTheWay(at(ago(19)))]).toEqual([true, false]);
  });
});

describe('beside the records that count', () => {
  it('they stand in the history by their time, and change no figure', () => {
    const book = [['buy', WHIP, 1, 2_000_000, ago(5)], ['sell', WHIP, 1, 3_000_000, ago(2)]].reduce((all, [side, itemId, quantity, price, day], i) =>
      addEntry(all, { side, itemId, quantity, price, day }, { now: NOW, id: `m${i}` }).book, emptyBook());
    const given = { entries: book.entries, offers: [], trades: [], owned: 1, bankAt: NOW, heldSince: null };
    const aside = asideRows(MOVED, { ...NONE, entries: bookOf(['buy', WHIP, 1, 1_000_000, ago(30)], ['buy', WHIP, 1, 1_500_000, null]).entries }, { bankAt: NOW });
    const { history, ...figures } = positionOf({ ...given, aside });
    const { history: alone, ...before } = positionOf(given);

    expect(figures).toEqual(before);
    expect(history.map(({ price, market }) => [price, market])).toEqual([[3_000_000, 'main'], [2_000_000, 'main'], [1_000_000, 'hardcore'], [1_500_000, 'unknown']]);
    expect(history.filter(({ market }) => market === 'main')).toEqual(alone);
  });
});
