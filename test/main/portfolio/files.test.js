import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeJsonAtomic } from '../../../src/main/jsonFile.js';
import { createPortfolioFiles } from '../../../src/main/portfolio/files.js';
import { BookError, addEntry, emptyBook, removeEntry, seeOffers, setMark } from '../../../src/shared/portfolio/book.js';
import { emptyUse, markTold, observe, setSave } from '../../../src/shared/portfolio/use.js';

// The one function that writes is wrapped, so that a test can make it fail. Unless a test says so it is
// the real one, working in a temp folder.
vi.mock('../../../src/main/jsonFile.js', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, writeJsonAtomic: vi.fn(real.writeJsonAtomic) };
});

const T0 = Date.UTC(2026, 11, 20, 12, 0, 0);
const HASH = '4821973650127784531';
const MAIN = { id: HASH, rsn: 'Test Main' };
const NAMED = { id: 'rsn:test main', rsn: 'Test Main' };
const HASH_FILE = `${HASH}.json`;
const NAMED_FILE = 'rsn_test_main.json';
const ASIDE = `${HASH}.damaged-${T0}.json`;
const WHIP = 4151;
const BOW = 20997;
const isGear = (id) => id === WHIP || id === BOW;

let dir;
let lastId;
let files;
const consoles = ['log', 'info', 'warn', 'error', 'debug'];

const newFiles = (options = {}) => createPortfolioFiles({ dir, now: () => T0, newId: () => `id${(lastId += 1)}`, ...options });

// Books and uses made without the store.
const bought = (book, id, itemId = WHIP) =>
  addEntry(book, { side: 'buy', itemId, quantity: 1, price: 2_000_000, day: '2026-12-01', ofOwned: 1, ownedThen: 3 }, { now: T0, id }).book;
const seen = (day, fields = {}) => ({ day, worn: [WHIP], carried: [], fighting: true, held: [WHIP], bankDay: null, ...fields });
const used = (use, day, fields) => observe(use, seen(day, fields), { isGear });

const FULL_BOOK = setMark(
  seeOffers(
    bought(emptyBook(), 'e1'),
    { at: T0, offers: [{ slot: 2, side: 'buy', itemId: BOW, listed: 1_500_000_000, total: 1, done: 1, spent: 1_490_000_000, state: 'finished' }] },
    { before: [], isGear, newId: () => 'o1' },
  ),
  WHIP,
  { keep: true },
).book;
const FULL_USE = setSave(
  markTold(used(emptyUse(), '2026-12-19', { held: [WHIP, BOW], inBank: [BOW], bankDay: '2026-12-18' }), ['fall:whip'], '2026-12-19'),
  { xp: 200_000_000, day: '2026-12-19', skills: { attack: 150_000_000, hitpoints: 50_000_000 }, other: 5_000_000, otherDay: '2026-12-18' },
);

// Everything the two stores have in common is asked of both.
const STORES = [
  {
    store: 'book',
    folder: 'portfolio',
    empty: emptyBook(),
    full: FULL_BOOK,
    fields: ['entries', 'offers', 'marks'],
    change: (book) => ({ book: bought(book, 'added'), note: 'kept' }),
    // What an account known by name only holds, and both together.
    named: bought(emptyBook(), 'n1', BOW),
    both: { ...FULL_BOOK, entries: [...FULL_BOOK.entries, ...bought(emptyBook(), 'n1', BOW).entries] },
    damaged: [
      ['has no list of purchases', { offers: [], marks: {} }],
      ['has no list of offers', { entries: [], marks: {} }],
      ['has a list for its marks', { entries: [], offers: [], marks: [] }],
    ],
    // One record of the file is lost, the others are not.
    spoil: (doc) => ({ ...doc, entries: [...doc.entries, { id: 'half' }] }),
  },
  {
    store: 'use',
    folder: 'gear-use',
    empty: emptyUse(),
    full: FULL_USE,
    fields: ['days', 'fights', 'bankDays', 'items', 'told', 'save'],
    change: (use) => ({ use: used(use, '2026-12-20'), note: 'kept' }),
    named: used(emptyUse(), '2026-12-10'),
    both: {
      ...FULL_USE,
      days: ['2026-12-10', '2026-12-19'],
      fights: ['2026-12-10', '2026-12-19'],
      items: {
        ...FULL_USE.items,
        [WHIP]: { first: '2026-12-10', gone: null, banked: null, worn: ['2026-12-10', '2026-12-19'], fight: ['2026-12-10', '2026-12-19'], carried: [] },
      },
    },
    damaged: [
      ['has no list of days', { fights: [], bankDays: [], items: {}, told: {}, save: null }],
      ['has no list of fights', { days: [], bankDays: [], items: {}, told: {}, save: null }],
      ['has no list of bank days', { days: [], fights: [], items: {}, told: {}, save: null }],
      ['has no items', { days: [], fights: [], bankDays: [], told: {}, save: null }],
      ['has a list for its items', { days: [], fights: [], bankDays: [], items: [], told: {}, save: null }],
      ['has nothing on its alerts', { days: [], fights: [], bankDays: [], items: {}, save: null }],
    ],
    spoil: (doc) => ({ ...doc, days: [...doc.days, 'someday'] }),
  },
];

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-portfolio-'));
  lastId = 0;
  files = newFiles();
  for (const name of consoles) vi.spyOn(console, name);
});

afterEach(async () => {
  // Nothing about a player's gear goes to a log, whatever went wrong.
  for (const name of consoles) expect(console[name]).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.mocked(writeJsonAtomic).mockReset(); // back to the pass-through given to vi.fn above
  await fs.rm(dir, { recursive: true, force: true });
});

describe.each(STORES)('the $store of an account', ({ store, folder, empty, full, fields, change, named, both, damaged, spoil }) => {
  const at = (name) => path.join(dir, folder, name);
  const names = async () => (await fs.readdir(path.join(dir, folder)).catch(() => [])).sort();
  const readText = (name) => fs.readFile(at(name), 'utf8');
  const readDoc = async (name) => JSON.parse(await readText(name));
  const doc = (accountId, content, version = 1) => ({ version, accountId, ...content });
  const put = async (name, value) => {
    await fs.mkdir(path.join(dir, folder), { recursive: true });
    await fs.writeFile(at(name), typeof value === 'string' ? value : JSON.stringify(value));
  };
  const fsError = (code) => Object.assign(new Error(`${code}: simulated, open '${at(HASH_FILE)}'`), { code, path: at(HASH_FILE) });

  it('is empty without a file, and nothing is written for it', async () => {
    expect(await files[store].get(MAIN)).toEqual(empty);
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it(`goes to a file of its own in ${folder}, and the change answers what it was answered`, async () => {
    const answer = await files[store].change(MAIN, change);
    expect(answer).toEqual(change(empty));
    expect(await fs.readdir(dir)).toEqual([folder]);
    expect(await names()).toEqual([HASH_FILE]);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, answer[store]));
    expect(Object.keys(await readDoc(HASH_FILE))).toEqual(['version', 'accountId', ...fields]);
  });

  it('is read back as it was written', async () => {
    await files[store].change(MAIN, () => ({ [store]: full }));
    expect(await files[store].get(MAIN)).toBe(full);
    expect(await newFiles()[store].get(MAIN)).toEqual(full);
  });

  it('hands the time and new ids to a change', async () => {
    const given = vi.fn((content, { now, newId }) => ({ [store]: content, now, id: newId() }));
    expect(await files[store].change(MAIN, given)).toEqual({ [store]: empty, now: T0, id: 'id1' });
  });

  it('is not written when nothing changed', async () => {
    await files[store].change(MAIN, change);
    vi.mocked(writeJsonAtomic).mockClear();
    await files[store].change(MAIN, (content) => ({ [store]: content }));
    expect(writeJsonAtomic).not.toHaveBeenCalled();
  });

  it('is not written by a change that gives no content back, which is a mistake in the code', async () => {
    await files[store].change(MAIN, change);
    const before = await readText(HASH_FILE);
    for (const wrong of [() => undefined, () => ({}), () => ({ value: full }), async () => ({ [store]: null })]) {
      await expect(files[store].change(MAIN, wrong)).rejects.toThrow(TypeError);
    }
    expect(await names()).toEqual([HASH_FILE]);
    expect(await readText(HASH_FILE)).toBe(before);
    expect(await files[store].get(MAIN)).toEqual(change(empty)[store]);
  });

  it('keeps the file as it was before the last write beside it', async () => {
    await files[store].change(MAIN, () => ({ [store]: full }));
    const first = await readText(HASH_FILE);
    await files[store].change(MAIN, change);
    expect(await readText(`${HASH_FILE}.bak`)).toBe(first);
  });

  it('stays as it was when it cannot be written, and the next change goes through', async () => {
    await files[store].change(MAIN, () => ({ [store]: full }));
    const before = await readText(HASH_FILE);
    vi.mocked(writeJsonAtomic).mockRejectedValueOnce(fsError('ENOSPC'));

    const error = await files[store].change(MAIN, change).catch((caught) => caught);
    expect(error.code).toBe('ENOSPC');
    expect(error).not.toHaveProperty('path');
    expect(`${error.message}\n${error.stack}`).not.toMatch(new RegExp(`${HASH}|gearscape-portfolio-|simulated`));
    expect(await files[store].get(MAIN)).toBe(full);
    expect(await readText(HASH_FILE)).toBe(before);

    await files[store].change(MAIN, change);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, change(full)[store]));
  });

  it.each([
    ['is not valid JSON', '{"version":1,"accountId":"48219'],
    ['is empty', ''],
    ['names another account', JSON.stringify(doc('999', full))],
    ...damaged.map(([label, content]) => [label, JSON.stringify(doc(HASH, content))]),
  ])('sets aside a file that %s, and reads the backup', async (_label, text) => {
    await put(HASH_FILE, text);
    await put(`${HASH_FILE}.bak`, doc(HASH, full));
    expect(await files[store].get(MAIN)).toEqual(full);
    expect(await names()).toEqual([ASIDE, `${HASH_FILE}.bak`].sort());
    expect(await readText(ASIDE)).toBe(text);
  });

  it('keeps a copy of a file of which only a part was understood, before it is written over', async () => {
    const text = JSON.stringify(spoil(doc(HASH, full)));
    await put(HASH_FILE, text);
    expect(await files[store].get(MAIN)).toEqual(full);
    expect(await names()).toEqual([HASH_FILE]);
    await files[store].change(MAIN, change);
    expect(await readText(ASIDE)).toBe(text);
  });

  it('is read from a file of a newer version and never written over it', async () => {
    const text = JSON.stringify({ ...doc(HASH, full, 2), more: { new: true } });
    await put(HASH_FILE, text);
    expect(await files[store].get(MAIN)).toEqual(full);
    await expect(files[store].change(MAIN, change)).rejects.toMatchObject({ code: 'newer-file' });
    expect(await names()).toEqual([HASH_FILE]);
    expect(await readText(HASH_FILE)).toBe(text);
  });

  it('is an error, not an empty answer, while the file cannot be read', async () => {
    await put(HASH_FILE, doc(HASH, full));
    const read = vi.spyOn(fs, 'readFile').mockRejectedValue(fsError('EBUSY'));
    await expect(files[store].get(MAIN)).rejects.toMatchObject({ code: 'EBUSY' });
    await expect(files[store].change(MAIN, change)).rejects.toMatchObject({ code: 'EBUSY' });
    read.mockRestore();
    expect(await files[store].get(MAIN)).toEqual(full);
  });

  // RuneLite's plugin gives an account by name first; its number comes when RuneLite saves its settings.
  it('takes in what was recorded while the account was known by name only', async () => {
    await files[store].change(NAMED, () => ({ [store]: named }));
    expect(await names()).toEqual([NAMED_FILE]);
    expect(await files[store].get(MAIN)).toEqual(named);
    expect(await names()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
    // The same recorded under the name once more is there already.
    await files[store].change(NAMED, () => ({ [store]: named }));
    expect(await files[store].get(MAIN)).toEqual(named);
    expect(await names()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
  });

  it('is both together for an account that has a file under its name and one of its own', async () => {
    await put(HASH_FILE, doc(HASH, full));
    await put(NAMED_FILE, doc(NAMED.id, named));
    expect(await files[store].get(MAIN)).toEqual(both);
    expect(await names()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
    expect(await newFiles()[store].get(MAIN)).toEqual(both);
  });

  // Two characters can have had one name.
  it('stays that of each where the one under the name is another character, byte for byte', async () => {
    const mayJoin = vi.fn(() => false);
    files = newFiles({ mayJoin });
    await put(HASH_FILE, doc(HASH, full));
    await put(NAMED_FILE, doc(NAMED.id, named));
    const before = await Promise.all([HASH_FILE, NAMED_FILE].map(readText));

    expect(await files[store].get(MAIN)).toEqual(full);
    expect(await files[store].get(NAMED)).toEqual(named);
    expect(mayJoin.mock.calls).toEqual([[HASH, NAMED.id]]);
    expect(await names()).toEqual([HASH_FILE, NAMED_FILE]);
    expect(await Promise.all([HASH_FILE, NAMED_FILE].map(readText))).toEqual(before);

    // What is recorded for the one is not in the file of the other.
    expect((await files[store].change(MAIN, change))[store]).toEqual(change(full)[store]);
    expect(await readText(NAMED_FILE)).toBe(before[1]);
    expect(await newFiles({ mayJoin })[store].get(MAIN)).toEqual(change(full)[store]);
    expect(await names()).toEqual([HASH_FILE, `${HASH_FILE}.bak`, NAMED_FILE]);
  });

  it('is both together at the first use after a no became a yes', async () => {
    let may = false;
    files = newFiles({ mayJoin: () => may });
    await put(HASH_FILE, doc(HASH, full));
    await put(NAMED_FILE, doc(NAMED.id, named));
    for (let time = 0; time < 2; time += 1) expect(await files[store].get(MAIN)).toEqual(full);
    may = true;
    expect(await files[store].get(MAIN)).toEqual(both);
    expect(await names()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
  });
});

describe('the two stores beside each other', () => {
  it('do not get into each other\'s way', async () => {
    await files.book.change(MAIN, () => ({ book: FULL_BOOK }));
    await files.use.change(MAIN, () => ({ use: FULL_USE }));
    expect((await fs.readdir(dir)).sort()).toEqual(['gear-use', 'portfolio']);
    expect(await newFiles().book.get(MAIN)).toEqual(FULL_BOOK);
    expect(await newFiles().use.get(MAIN)).toEqual(FULL_USE);
  });

  it('leave the one readable whose neighbour cannot be read', async () => {
    await files.book.change(MAIN, () => ({ book: FULL_BOOK }));
    await fs.mkdir(path.join(dir, 'gear-use'), { recursive: true });
    await fs.writeFile(path.join(dir, 'gear-use', HASH_FILE), 'garbage');
    expect(await newFiles().book.get(MAIN)).toEqual(FULL_BOOK);
    expect(await newFiles().use.get(MAIN)).toEqual(emptyUse());
  });

  it('give new ids and the time of their own where none are given', async () => {
    const own = createPortfolioFiles({ dir });
    const before = Date.now();
    const { now, id } = await own.book.change(MAIN, (book, help) => ({ book, now: help.now, id: help.newId() }));
    expect(now).toBeGreaterThanOrEqual(before);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('a change the book refuses', () => {
  it('stores nothing', async () => {
    await files.book.change(MAIN, () => ({ book: FULL_BOOK }));
    const before = await fs.readFile(path.join(dir, 'portfolio', HASH_FILE), 'utf8');
    const refused = await files.book.change(MAIN, (book) => removeEntry(book, 'nobody')).catch((caught) => caught);
    expect(refused).toBeInstanceOf(BookError);
    expect(refused.code).toBe('no-entry');
    expect(await fs.readFile(path.join(dir, 'portfolio', HASH_FILE), 'utf8')).toBe(before);
  });
});
