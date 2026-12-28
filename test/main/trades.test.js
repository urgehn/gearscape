import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeJsonAtomic } from '../../src/main/jsonFile.js';
import { createTrades } from '../../src/main/trades.js';
import { LedgerError, addFill, deleteTrade, emptyLedger, removeFill, startTrade } from '../../src/shared/trading/ledger.js';

// The one function that writes is wrapped, so that a test can make it fail. Unless a test says so it is
// the real one, working in a temp folder. Reading, renaming and removing are spied on in `fs` itself.
vi.mock('../../src/main/jsonFile.js', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, writeJsonAtomic: vi.fn(real.writeJsonAtomic) };
});

const T0 = Date.UTC(2026, 11, 20, 12, 0, 0);
const HASH = '4821973650127784531';
const MAIN = { id: HASH, rsn: 'Test Main' };
const NAMED = { id: 'rsn:test main', rsn: 'Test Main' };
const HASH_FILE = `${HASH}.json`;
const NAMED_FILE = 'rsn_test_main.json';
const RUNE = { itemId: 561, name: 'Nature rune' };

let dir;
let clock;
let trades;
let lastId;
const consoles = ['log', 'info', 'warn', 'error', 'debug'];

const newStore = (options = {}) => createTrades({ dir, now: () => clock, newId: () => `id${(lastId += 1)}`, ...options });
const at = (name) => path.join(dir, name);
const files = async () => (await fs.readdir(dir)).sort();
const readText = (name) => fs.readFile(at(name), 'utf8');
const readDoc = async (name) => JSON.parse(await readText(name));
const fsError = (code) => Object.assign(new Error(`${code}: simulated, open '${at(HASH_FILE)}'`), { code, path: at(HASH_FILE) });
const doc = (accountId, ledger, version = 1) => ({ version, accountId, trades: ledger.trades });
const put = (name, value) => fs.writeFile(at(name), typeof value === 'string' ? value : JSON.stringify(value));

// The changes the tests make, as a caller writes them.
const start = (item = RUNE) => (ledger, { now, newId }) => startTrade(ledger, item, { now, id: newId() });
const buy = (tradeId, quantity, price = 100) => (ledger, { now, newId }) =>
  addFill(ledger, tradeId, 'buy', { quantity, price }, { now, id: newId() });
const sell = (tradeId, quantity, price = 200) => (ledger, { now, newId }) =>
  addFill(ledger, tradeId, 'sell', { quantity, price }, { now, id: newId() });

// A ledger made without the store: one trade for each [id, number of buys].
function ledgerOf(...specs) {
  let ledger = emptyLedger();
  for (const [id, buys] of specs) {
    ({ ledger } = startTrade(ledger, RUNE, { now: T0, id }));
    for (let i = 0; i < buys; i += 1) ({ ledger } = addFill(ledger, id, 'buy', { quantity: 1, price: 100 }, { now: T0, id: `${id}-${i}` }));
  }
  return ledger;
}
const idsOf = (ledger) => ledger.trades.map(({ id }) => id).sort();

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-trades-'));
  clock = T0;
  lastId = 0;
  trades = newStore();
  for (const name of consoles) vi.spyOn(console, name);
});

afterEach(async () => {
  // Nothing about a player's trades goes to a log, whatever went wrong.
  for (const name of consoles) expect(console[name]).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.mocked(writeJsonAtomic).mockReset(); // back to the pass-through given to vi.fn above
  await fs.rm(dir, { recursive: true, force: true });
});

describe('get and change', () => {
  it('starts an account without a file with an empty ledger, and writes nothing for it', async () => {
    await expect(trades.get(MAIN)).resolves.toEqual(emptyLedger());
    expect(await files()).toEqual([]);
  });

  it('stores a change and answers what the change answered', async () => {
    const { trade, ledger } = await trades.change(MAIN, start());

    expect(trade).toMatchObject({ id: 'id1', itemId: 561, createdAt: T0 });
    expect(await trades.get(MAIN)).toEqual(ledger);
    expect(await readDoc(HASH_FILE)).toEqual({ version: 1, accountId: HASH, trades: [trade] });
    expect(await newStore().get(MAIN)).toEqual(ledger);
  });

  it('creates the folder with the first write', async () => {
    const deeper = createTrades({ dir: at('trades') });
    const { trade } = await deeper.change(MAIN, start());
    expect(trade.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await fs.readdir(at('trades'))).toEqual([HASH_FILE]);
  });

  it('keeps each account in a file of its own', async () => {
    const other = { id: '-7719305526684410289', rsn: 'Iron Tester' };
    await trades.change(MAIN, start());
    await trades.change(other, start({ itemId: 2, name: 'Cannonball' }));
    await trades.change({ id: 'rsn:some one', rsn: 'Some One' }, start());

    expect(await files()).toEqual(['-7719305526684410289.json', HASH_FILE, 'rsn_some_one.json']);
    expect((await trades.get(MAIN)).trades.map(({ itemId }) => itemId)).toEqual([561]);
    expect((await trades.get(other)).trades.map(({ itemId }) => itemId)).toEqual([2]);
  });

  it('reads the file at the first use only', async () => {
    await put(HASH_FILE, doc(HASH, ledgerOf(['a', 1])));
    const first = await trades.get(MAIN);
    await put(HASH_FILE, 'something else');
    expect(await trades.get(MAIN)).toBe(first);
  });

  it('stores nothing when the ledger refuses the change', async () => {
    const { ledger, trade } = await trades.change(MAIN, start());
    const before = await readText(HASH_FILE);

    await expect(trades.change(MAIN, sell(trade.id, 1))).rejects.toBeInstanceOf(LedgerError);
    await expect(trades.change(MAIN, sell(trade.id, 1))).rejects.toMatchObject({ code: 'too-many-sold' });

    expect(await trades.get(MAIN)).toBe(ledger);
    expect(await readText(HASH_FILE)).toBe(before);
  });

  it('writes nothing when the change left the ledger as it was', async () => {
    const { trade } = await trades.change(MAIN, start());
    vi.mocked(writeJsonAtomic).mockClear();
    await trades.change(MAIN, (ledger) => removeFill(ledger, trade.id, 'gone'));
    expect(writeJsonAtomic).not.toHaveBeenCalled();
  });

  it('runs the changes of one account one after the other, each on the result of the one before', async () => {
    const { trade } = await trades.change(MAIN, start());
    await Promise.all(Array.from({ length: 25 }, (_, index) => trades.change(MAIN, buy(trade.id, index + 1))));

    const [stored] = (await readDoc(HASH_FILE)).trades;
    expect(stored.buys.map(({ quantity }) => quantity)).toEqual(Array.from({ length: 25 }, (_, index) => index + 1));
    expect((await trades.get(MAIN)).trades).toEqual([stored]);
  });

  it('answers a get with the changes that were asked for before it', async () => {
    const changed = trades.change(MAIN, start());
    expect((await trades.get(MAIN)).trades).toHaveLength(1);
    await changed;
  });

  it('refuses what names no account', async () => {
    for (const account of [undefined, null, {}, { id: '' }, { id: 5 }]) {
      await expect(trades.get(account)).rejects.toThrow(TypeError);
      await expect(trades.change(account, start())).rejects.toThrow(TypeError);
    }
  });
});

describe('a write that fails', () => {
  it('rejects, keeps the ledger and the file as they were, and does not block the next change', async () => {
    const { ledger, trade } = await trades.change(MAIN, start());
    const before = await readText(HASH_FILE);
    const { writeJsonAtomic: real } = await vi.importActual('../../src/main/jsonFile.js');
    vi.mocked(writeJsonAtomic).mockImplementation(async (file, value) => {
      if (file === at(HASH_FILE)) throw fsError('ENOSPC');
      return real(file, value);
    });

    const failed = trades.change(MAIN, buy(trade.id, 5));
    await expect(failed).rejects.toMatchObject({ code: 'ENOSPC' });
    expect(await trades.get(MAIN)).toBe(ledger);
    expect(await readText(HASH_FILE)).toBe(before);

    vi.mocked(writeJsonAtomic).mockImplementation(real);
    const next = await trades.change(MAIN, buy(trade.id, 7));
    expect(next.trade.buys.map(({ quantity }) => quantity)).toEqual([7]);
  });

  it('does not write over the file while the backup cannot be written', async () => {
    const { trade } = await trades.change(MAIN, start());
    const before = await readText(HASH_FILE);
    vi.mocked(writeJsonAtomic).mockRejectedValueOnce(fsError('EPERM'));

    await expect(trades.change(MAIN, buy(trade.id, 5))).rejects.toMatchObject({ code: 'EPERM' });
    expect(await readText(HASH_FILE)).toBe(before);
  });

  it('gives an error that names no account and no file', async () => {
    vi.mocked(writeJsonAtomic).mockRejectedValueOnce(fsError('ENOSPC'));
    const error = await trades.change(MAIN, start()).catch((caught) => caught);
    expect(error.code).toBe('ENOSPC');
    expect(error).not.toHaveProperty('path');
    expect(error).not.toHaveProperty('cause');
    expect(`${error.message}\n${error.stack}`).not.toMatch(new RegExp(`${HASH}|gearscape-trades-|simulated`));
  });
});

describe('the backup', () => {
  it('is the file as it was before the last write', async () => {
    const { trade } = await trades.change(MAIN, start());
    expect(await files()).toEqual([HASH_FILE]);
    const first = await readText(HASH_FILE);
    await trades.change(MAIN, buy(trade.id, 5));
    expect(await readText(`${HASH_FILE}.bak`)).toBe(first);
    const second = await readText(HASH_FILE);
    await newStore().change(MAIN, buy(trade.id, 6));
    expect(await readText(`${HASH_FILE}.bak`)).toBe(second);
  });
});

describe('a damaged file', () => {
  const good = ledgerOf(['a', 2]);
  const ASIDE = `${HASH}.damaged-${T0}.json`;

  it.each([
    ['is not valid JSON', '{"version":1,"accountId":"48219'],
    ['is empty', ''],
    ['is no document', 'null'],
    ['names another account', JSON.stringify(doc('999', ledgerOf(['x', 1])))],
    ['names no account', JSON.stringify({ version: 1, trades: [] })],
    ['has no list of trades', JSON.stringify({ version: 1, accountId: HASH, trades: {} })],
  ])('that %s is set aside as it is, and the backup is read', async (_label, text) => {
    await put(HASH_FILE, text);
    await put(`${HASH_FILE}.bak`, doc(HASH, good));

    expect(await trades.get(MAIN)).toEqual(good);
    expect(await files()).toEqual([ASIDE, `${HASH_FILE}.bak`].sort());
    expect(await readText(ASIDE)).toBe(text);
  });

  it('without a backup leaves an empty ledger, which can be written to again', async () => {
    await put(HASH_FILE, 'garbage');
    expect(await trades.get(MAIN)).toEqual(emptyLedger());
    await trades.change(MAIN, start());
    expect(await files()).toEqual([ASIDE, HASH_FILE].sort());
    expect(await readText(ASIDE)).toBe('garbage');
  });

  it('is set aside together with a damaged backup, neither over the other', async () => {
    await put(HASH_FILE, 'garbage 1');
    await put(`${HASH_FILE}.bak`, 'garbage 2');
    expect(await trades.get(MAIN)).toEqual(emptyLedger());
    expect((await Promise.all((await files()).map(readText))).sort()).toEqual(['garbage 1', 'garbage 2']);
    expect((await files()).every((name) => name.includes('.damaged-') && name.endsWith('.json'))).toBe(true);
  });

  it('does not replace one that was set aside before at the same time', async () => {
    await put(ASIDE, 'older');
    await put(HASH_FILE, 'garbage');
    await trades.get(MAIN);
    expect((await Promise.all((await files()).map(readText))).sort()).toEqual(['garbage', 'older']);
  });

  it('that went missing after it was set aside leaves the backup to be read', async () => {
    await put(`${HASH_FILE}.bak`, doc(HASH, good));
    expect(await trades.get(MAIN)).toEqual(good);
    await trades.change(MAIN, start());
    expect((await readDoc(`${HASH_FILE}.bak`)).trades).toEqual(good.trades);
    expect((await readDoc(HASH_FILE)).trades).toHaveLength(2);
  });

  it('that lost only some of its trades gives the others, and is copied before it is written over', async () => {
    const text = JSON.stringify({ ...doc(HASH, good), trades: [...good.trades, { id: 'half' }] });
    await put(HASH_FILE, text);
    expect(await trades.get(MAIN)).toEqual(good);
    expect(await files()).toEqual([HASH_FILE]);

    await trades.change(MAIN, start());
    await trades.change(MAIN, start());
    expect(await files()).toEqual([ASIDE, HASH_FILE, `${HASH_FILE}.bak`].sort());
    expect(await readText(ASIDE)).toBe(text);
  });
});

describe('a file of a newer version', () => {
  it('is read as far as it is understood and never written over', async () => {
    const good = ledgerOf(['a', 2]);
    const text = JSON.stringify({ ...doc(HASH, good, 2), more: { new: true } });
    await put(HASH_FILE, text);
    const change = vi.fn(start());

    expect(await trades.get(MAIN)).toEqual(good);
    await expect(trades.change(MAIN, change)).rejects.toMatchObject({ code: 'newer-file' });
    expect(change).not.toHaveBeenCalled();
    expect(await files()).toEqual([HASH_FILE]);
    expect(await readText(HASH_FILE)).toBe(text);
  });

  it('shows nothing of another account, and stays where it is', async () => {
    await put(HASH_FILE, doc('999', ledgerOf(['a', 2]), 2));
    expect(await trades.get(MAIN)).toEqual(emptyLedger());
    await expect(trades.change(MAIN, start())).rejects.toMatchObject({ code: 'newer-file' });
    expect(await files()).toEqual([HASH_FILE]);
  });
});

describe('a file that cannot be read', () => {
  it('rejects, writes nothing, and is read once it can be', async () => {
    const good = ledgerOf(['a', 2]);
    await put(HASH_FILE, doc(HASH, good));
    const read = vi.spyOn(fs, 'readFile').mockRejectedValue(fsError('EBUSY'));

    const error = await trades.get(MAIN).catch((caught) => caught);
    expect(error.code).toBe('EBUSY');
    expect(`${error.message}\n${error.stack}`).not.toMatch(new RegExp(`${HASH}|gearscape-trades-|simulated`));
    await expect(trades.change(MAIN, start())).rejects.toMatchObject({ code: 'EBUSY' });

    read.mockRestore();
    expect(await files()).toEqual([HASH_FILE]);
    expect(await trades.get(MAIN)).toEqual(good);
  });

  it('is not taken for a damaged one when it cannot be set aside', async () => {
    await put(HASH_FILE, 'garbage');
    vi.spyOn(fs, 'rename').mockRejectedValueOnce(fsError('EPERM'));
    await expect(trades.change(MAIN, start())).rejects.toMatchObject({ code: 'EPERM' });
    expect(await readText(HASH_FILE)).toBe('garbage');
  });
});

describe('the trades of an account that was known by name only', () => {
  const own = ledgerOf(['a', 1], ['both', 1]);
  const named = ledgerOf(['both', 2], ['n', 1]);
  const bothFiles = async () => {
    await put(HASH_FILE, doc(HASH, own));
    await put(NAMED_FILE, doc(NAMED.id, named));
  };

  it('are folded into the account once it is known, and their file goes', async () => {
    await bothFiles();
    await put(`${NAMED_FILE}.bak`, doc(NAMED.id, ledgerOf(['n', 1])));

    const ledger = await trades.get({ id: HASH, rsn: ' TEST_main ' });
    expect(idsOf(ledger)).toEqual(['a', 'both', 'n']);
    expect(ledger.trades.find(({ id }) => id === 'both').buys).toHaveLength(2);
    expect(await files()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
    // Whichever of the two files is read from here on, nothing of the folded trades is missing.
    for (const name of await files()) expect((await readDoc(name)).trades).toEqual(ledger.trades);
    expect(await newStore().get(MAIN)).toEqual(ledger);
  });

  it('become the whole ledger of an account that had none, also when a change comes first', async () => {
    await put(NAMED_FILE, doc(NAMED.id, named));
    const { ledger } = await trades.change(MAIN, start());
    expect(idsOf(ledger)).toEqual(['both', 'id1', 'n']);
    expect((await files()).filter((name) => name.startsWith('rsn_'))).toEqual([]);
  });

  it('stay with the name while the account has no other id, and with a different name', async () => {
    await bothFiles();
    expect(await trades.get(NAMED)).toEqual(named);
    expect(await trades.get({ id: HASH, rsn: 'Someone Else' })).toEqual(own);
    expect(await trades.get({ id: HASH, rsn: '' })).toEqual(own);
    expect(await trades.get({ id: HASH })).toEqual(own);
    expect(await files()).toEqual([HASH_FILE, NAMED_FILE]);
  });

  it('are neither lost nor doubled by a crash after the write and before the file went', async () => {
    await bothFiles();
    const remove = vi.spyOn(fs, 'rm').mockRejectedValue(fsError('EBUSY'));
    await expect(trades.get(MAIN)).rejects.toMatchObject({ code: 'EBUSY' });
    remove.mockRestore();
    expect(await files()).toContain(NAMED_FILE);

    const again = newStore();
    const ledger = await again.get(MAIN);
    expect(idsOf(ledger)).toEqual(['a', 'both', 'n']);
    expect(await files()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
    // The first store, still running, gets there too.
    expect(await trades.get(MAIN)).toEqual(ledger);
  });

  it('are still under the name when the folded ledger could not be written', async () => {
    await bothFiles();
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));
    await expect(trades.get(MAIN)).rejects.toMatchObject({ code: 'ENOSPC' });
    expect(await files()).toEqual([HASH_FILE, NAMED_FILE]);
    expect((await readDoc(HASH_FILE)).trades).toEqual(own.trades);
    expect((await readDoc(NAMED_FILE)).trades).toEqual(named.trades);
  });

  it('do not bring back what was taken back, should only one of their two files be gone', async () => {
    // The player deleted trade n last, so only the backup under the name still has it.
    await put(HASH_FILE, doc(HASH, own));
    await put(NAMED_FILE, doc(NAMED.id, deleteTrade(named, 'n').ledger));
    await put(`${NAMED_FILE}.bak`, doc(NAMED.id, named));
    const { rm } = fs;
    let calls = 0;
    const remove = vi.spyOn(fs, 'rm').mockImplementation(async (...args) => {
      calls += 1;
      if (calls > 1) throw fsError('EBUSY');
      return rm(...args);
    });
    await expect(trades.get(MAIN)).rejects.toMatchObject({ code: 'EBUSY' });
    remove.mockRestore();

    expect(idsOf(await newStore().get(MAIN))).toEqual(['a', 'both']);
  });

  it('are folded also when they are recorded after the account was first read', async () => {
    await trades.change(MAIN, start());
    await trades.change(NAMED, start());
    expect(idsOf(await trades.get(MAIN))).toEqual(['id1', 'id2']);
    expect(await trades.get(NAMED)).toEqual(emptyLedger());
    expect(await files()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
  });

  it('wait for a change under the name that is still being written', async () => {
    const pending = trades.change(NAMED, start());
    expect((await trades.get(MAIN)).trades).toHaveLength(1);
    await pending;
    expect((await files()).filter((name) => name.startsWith('rsn_'))).toEqual([]);
  });

  it('are read from their backup when their file is damaged, which stays set aside', async () => {
    await put(NAMED_FILE, 'garbage');
    await put(`${NAMED_FILE}.bak`, doc(NAMED.id, named));
    expect(idsOf(await trades.get(MAIN))).toEqual(['both', 'n']);
    expect((await files()).filter((name) => name.startsWith('rsn_'))).toEqual([`rsn_test_main.damaged-${T0}.json`]);
  });

  it('leave a copy of their file behind when a part of it could not be read', async () => {
    const text = JSON.stringify({ ...doc(NAMED.id, named), trades: [...named.trades, { id: 'half' }] });
    await put(NAMED_FILE, text);
    expect(idsOf(await trades.get(MAIN))).toEqual(['both', 'n']);
    expect(await readText(`rsn_test_main.damaged-${T0}.json`)).toBe(text);
  });

  it.each([
    ['the file under the name', 1, 2],
    ['the file of the account', 2, 1],
  ])('stay where they are when %s is of a newer version', async (_label, ownVersion, namedVersion) => {
    await put(HASH_FILE, doc(HASH, own, ownVersion));
    await put(NAMED_FILE, doc(NAMED.id, named, namedVersion));
    expect(await trades.get(MAIN)).toEqual(own);
    expect(await files()).toEqual([HASH_FILE, NAMED_FILE]);
  });

  // Two characters can have had one name. The same courses as above, where the one under the name is another player.
  describe('and is another character than the numbered one', () => {
    let may;
    let mayJoin;
    const namedFiles = async () => {
      const names = (await files()).filter((name) => name.startsWith('rsn_'));
      return Object.fromEntries(await Promise.all(names.map(async (name) => [name, await readText(name)])));
    };

    beforeEach(() => {
      may = false;
      mayJoin = vi.fn(() => may);
      trades = newStore({ mayJoin });
    });

    it.each([
      ['whole', { [NAMED_FILE]: doc(NAMED.id, named), [`${NAMED_FILE}.bak`]: doc(NAMED.id, ledgerOf(['n', 1])) }],
      ['damaged, with a backup', { [NAMED_FILE]: 'garbage', [`${NAMED_FILE}.bak`]: doc(NAMED.id, named) }],
      ['partly understood', { [NAMED_FILE]: { ...doc(NAMED.id, named), trades: [...named.trades, { id: 'half' }] } }],
      ['of a newer version', { [NAMED_FILE]: doc(NAMED.id, named, 2) }],
    ])('stay where they are, byte for byte, in a file that is %s', async (_label, held) => {
      await put(HASH_FILE, doc(HASH, own));
      for (const [name, value] of Object.entries(held)) await put(name, value);
      const before = await namedFiles();
      expect(Object.keys(before)).toEqual(Object.keys(held));

      expect(await trades.get(MAIN)).toEqual(own);
      expect(idsOf((await trades.change(MAIN, start())).ledger)).toEqual(['a', 'both', 'id1']);

      expect(await namedFiles()).toEqual(before);
      expect(mayJoin.mock.calls).toEqual([[HASH, NAMED.id], [HASH, NAMED.id]]);
      // Nor after a new start.
      expect(idsOf(await newStore({ mayJoin }).get(MAIN))).toEqual(['a', 'both', 'id1']);
      expect(await namedFiles()).toEqual(before);
    });

    it('are recorded each in its own file, also while the other is being written', async () => {
      const pending = trades.change(NAMED, start());
      expect((await trades.change(MAIN, start({ itemId: 2, name: 'Cannonball' }))).ledger.trades.map(({ itemId }) => itemId)).toEqual([2]);
      await pending;
      await trades.change(NAMED, start());
      expect((await readDoc(HASH_FILE)).trades.map(({ itemId }) => itemId)).toEqual([2]);
      expect((await readDoc(NAMED_FILE)).trades.map(({ itemId }) => itemId)).toEqual([561, 561]);
    });

    it('are folded in at the first use after the answer became yes', async () => {
      await bothFiles();
      for (let time = 0; time < 3; time += 1) expect(await trades.get(MAIN)).toEqual(own);
      expect(mayJoin).toHaveBeenCalledTimes(3);

      may = true;
      expect(idsOf(await trades.get(MAIN))).toEqual(['a', 'both', 'n']);
      expect(await files()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
      // The answer is not kept: what comes under the name from here on is asked about anew.
      may = false;
      await trades.change(NAMED, start());
      expect(idsOf(await trades.get(MAIN))).toEqual(['a', 'both', 'n']);
      expect(idsOf(await trades.get(NAMED))).toEqual(['id1']);
    });
  });
});
