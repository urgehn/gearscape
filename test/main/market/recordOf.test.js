// What a word of the player about one record is found again by, read from the files of the account. The files are the app's own
// over a temp folder, and every record is made up.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRecordFinder } from '../../../src/main/market/recordOf.js';
import { createPortfolioFiles } from '../../../src/main/portfolio/files.js';
import { createTrades } from '../../../src/main/trades.js';
import { addEntry, seeOffers } from '../../../src/shared/portfolio/book.js';
import { addFill, startTrade } from '../../../src/shared/trading/ledger.js';

const NOW = Date.UTC(2026, 11, 27, 12);
const MIN = 60_000;
const ACCOUNT = { id: '4821973650127784531', rsn: 'Test Main' };
const OTHER = { id: '7', rsn: 'Someone Else' };
const ID = ACCOUNT.id;
const WHIP = 4151;

let dir;
let files;
let trades;
let recordOf;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-record-of-'));
  let last = 0;
  const parts = { now: () => NOW, newId: () => `n${(last += 1)}` };
  files = createPortfolioFiles({ dir, ...parts });
  trades = createTrades({ dir: path.join(dir, 'trades'), ...parts });
  const accounts = new Map([ACCOUNT, OTHER].map((account) => [account.id, account]));
  recordOf = createRecordFinder({ store: { get: (id) => accounts.get(id) ?? null }, files, trades });
  await files.book.change(ACCOUNT, (book, { now, newId }) =>
    addEntry(book, { side: 'buy', itemId: WHIP, quantity: 3, price: 2_000_000, day: '2026-12-26' }, { now, id: newId() }));
  const asked = { slot: 0, side: 'buy', itemId: WHIP, listed: 2_100_000, total: 2, done: 1, spent: 2_050_000, state: 'running' };
  await files.book.change(ACCOUNT, (book, { newId }) =>
    ({ book: seeOffers(book, { at: NOW - MIN, offers: [asked] }, { before: [], loginBefore: false, isGear: () => true, newId }) }));
  await trades.change(ACCOUNT, (ledger, { now, newId }) => {
    const started = startTrade(ledger, { itemId: WHIP, name: 'Abyssal whip', icon: null, exempt: false, plan: null }, { now, id: newId() }).ledger;
    const { id } = started.trades[0];
    const bought = addFill(started, id, 'buy', { quantity: 4, price: 1_900_000 }, { now, id: newId() }).ledger;
    return addFill(bought, id, 'sell', { quantity: 1, price: 2_200_000 }, { now, id: newId() });
  });
});

afterEach(() => fs.rm(dir, { recursive: true, force: true }));

describe('createRecordFinder', () => {
  it('finds what the player typed, which names no time', async () => {
    const book = await files.book.get(ACCOUNT);
    expect(await recordOf(ID, book.entries[0].id)).toEqual({ side: 'buy', itemId: WHIP, price: 2_000_000, total: 3, at: null, offer: null, book });
  });

  it('finds an offer that was seen, with the offer itself', async () => {
    const book = await files.book.get(ACCOUNT);
    const [offer] = book.offers;
    expect(await recordOf(ID, offer.id)).toEqual({ side: 'buy', itemId: WHIP, price: 2_100_000, total: 2, at: offer.at, offer, book });
  });

  it('finds a trade, and each purchase and sale of it', async () => {
    const [trade] = (await trades.get(ACCOUNT)).trades;
    const book = await files.book.get(ACCOUNT);
    const none = { at: null, offer: null, book };
    expect(await recordOf(ID, trade.id)).toEqual({ side: null, itemId: WHIP, price: null, total: null, ...none });
    expect(await recordOf(ID, trade.buys[0].id)).toEqual({ side: 'buy', itemId: WHIP, price: 1_900_000, total: 4, ...none });
    expect(await recordOf(ID, trade.sells[0].id)).toEqual({ side: 'sell', itemId: WHIP, price: 2_200_000, total: 1, ...none });
  });

  it('is null for a record of nobody, of another account, and for an account that is not there', async () => {
    const { entries } = await files.book.get(ACCOUNT);
    expect(await Promise.all([recordOf(ID, 'gone'), recordOf(OTHER.id, entries[0].id), recordOf('8', entries[0].id)])).toEqual([null, null, null]);
  });

  // Who asks says that the records cannot be read. "There is no such record" would be wrong.
  it('rejects where the book cannot be read', async () => {
    const { entries } = await files.book.get(ACCOUNT);
    const fails = createRecordFinder({ store: { get: () => ACCOUNT }, trades, files: { book: { get: () => Promise.reject(Object.assign(new Error('no'), { code: 'EBUSY' })) } } });
    await expect(fails(ID, entries[0].id)).rejects.toMatchObject({ code: 'EBUSY' });
  });

  // A trade stands in a file of its own, so what is wrong with that one is no reason to refuse a purchase of gear.
  it('finds a purchase of gear also where the trades cannot be read, and rejects for all others', async () => {
    const { entries } = await files.book.get(ACCOUNT);
    const fails = createRecordFinder({ store: { get: () => ACCOUNT }, files, trades: { get: () => Promise.reject(Object.assign(new Error('no'), { code: 'EBUSY' })) } });
    expect(await fails(ID, entries[0].id)).toMatchObject({ itemId: WHIP, total: 3 });
    await expect(fails(ID, 'gone')).rejects.toMatchObject({ code: 'EBUSY' });
  });
});
