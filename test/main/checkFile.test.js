import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHECK_SPAN_MS } from '../../src/shared/exchange/checkFile.js';
import { createCheckFile } from '../../src/main/checkFile.js';

const FROM = Date.UTC(2026, 11, 20, 18);
const MINUTE = 60_000;
const TO = FROM + 60 * MINUTE;
const ID = '4821973650127784531';
const HIDDEN = '-7300125546018823941';
const PLACE = 'C:/made/up/check.json';

const offer = { slot: 0, side: 'buy', itemId: 4151, listed: 2_000_000, total: 1, done: 1, spent: 1_990_000, state: 'bought' };
const sight = (id, at) => ({ id, at, last: null, from: at, world: 302, own: true, offers: [offer] });
const record = { id: 'a', ...offer, at: FROM + 5 * MINUTE, lastAt: FROM + 5 * MINUTE, inSlot: true, closedAt: null, counted: 'auto', mark: 'confirmed' };

const failure = (code) => Object.assign(new Error(`${code}: no such luck, open '${PLACE}'`), { code });

// The parts of a check file, as src/main/index.js puts them together, with one account that was seen.
function made(changes = {}) {
  const parts = {
    read: vi.fn(async () => ({ accounts: [{ id: ID, sights: [sight(ID, FROM + 5 * MINUTE)] }], unread: 2 })),
    books: vi.fn(async (ids) => new Map(ids.map((id) => [id, [record]]))),
    names: vi.fn(async () => (itemId) => (itemId === 4151 ? 'Abyssal whip' : null)),
    isShown: (id) => id !== HIDDEN,
    worldAt: () => 'ordinary',
    version: '2.4.2-beta.16',
    pickFile: vi.fn(async () => PLACE),
    writeFile: vi.fn(async () => {}),
    ...changes,
  };
  return { ...parts, file: createCheckFile(parts) };
}

let logged;
beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const logs = () => logged.mock.calls.map((line) => line.map(String).join(' ')).join('\n');

describe('createCheckFile', () => {
  it.each(['read', 'books', 'names', 'isShown', 'worldAt', 'pickFile', 'writeFile'])('is not made without %s', (name) => {
    expect(() => made({ [name]: undefined })).toThrow(TypeError);
    expect(() => made({ [name]: undefined })).toThrow(name);
  });

  it('writes what was seen and what Bank made of it to the place that was picked', async () => {
    const { file, read, writeFile } = made();
    expect(await file.save({ from: FROM, to: TO })).toEqual({ saved: true });
    expect(read.mock.calls).toEqual([[{ from: FROM, to: TO }]]);
    expect(writeFile).toHaveBeenCalledTimes(1);
    const [place, text] = writeFile.mock.calls[0];
    expect(place).toBe(PLACE);
    expect(JSON.parse(text)).toMatchObject({
      kind: 'gearscape-check', version: '2.4.2-beta.16', unread: 2, leftOut: 0,
      readings: [{ account: 1, m: 5, world: 'ordinary', taken: 'yes', offers: [{ item: 'Abyssal whip', gp: 1_990_000 }] }],
      records: [{ account: 1, m: 5, item: 'Abyssal whip', mark: 'confirmed' }],
    });
    // Whoever is about to hand it to somebody can read it first.
    expect(text.split('\n').length).toBeGreaterThan(20);
    expect(logged).not.toHaveBeenCalled();
  });

  it('offers a name that says no date', async () => {
    const { file, pickFile } = made();
    await file.save({ from: FROM, to: TO });
    expect(pickFile.mock.calls).toEqual([['gearscape-check.json']]);
  });

  it('asks for no place when nothing was seen', async () => {
    const { file, pickFile, writeFile } = made({ read: async () => ({ accounts: [], unread: 0 }) });
    expect(await file.save({ from: FROM, to: TO })).toEqual({ error: 'nothing-seen' });
    expect(pickFile).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it.each([[null], [undefined], ['']])('writes nothing when the dialog was closed (%s)', async (picked) => {
    const { file, writeFile } = made({ pickFile: async () => picked });
    expect(await file.save({ from: FROM, to: TO })).toEqual({ saved: false });
    expect(writeFile).not.toHaveBeenCalled();
    expect(logged).not.toHaveBeenCalled();
  });

  it('reads no book of an account that is hidden, and says how many of its looks were left out', async () => {
    const at = FROM + 6 * MINUTE;
    const { file, books, writeFile } = made({
      read: async () => ({ accounts: [{ id: HIDDEN, sights: [sight(HIDDEN, at), sight(HIDDEN, at + MINUTE)] }, { id: ID, sights: [sight(ID, at)] }], unread: 0 }),
    });
    expect(await file.save({ from: FROM, to: TO })).toEqual({ saved: true });
    expect(books.mock.calls).toEqual([[[ID]]]);
    const written = JSON.parse(writeFile.mock.calls[0][1]);
    expect([written.leftOut, written.readings.length]).toEqual([2, 1]);
  });

  it.each([
    ['the notes', { read: async () => { throw failure('EACCES'); } }],
    ['a book', { books: async () => { throw failure('EACCES'); } }],
    ['the names of the items', { names: async () => { throw failure('EACCES'); } }],
  ])('says so when %s could not be read, and logs only what kind of error it was', async (_what, changes) => {
    const { file, pickFile } = made(changes);
    expect(await file.save({ from: FROM, to: TO })).toEqual({ error: 'not-read' });
    expect(pickFile).not.toHaveBeenCalled();
    expect(logs()).toContain('EACCES');
    expect(logs()).not.toContain('made/up');
  });

  it.each([
    ['a full disk', { writeFile: async () => { throw failure('ENOSPC'); } }],
    ['a dialog that could not be opened', { pickFile: async () => { throw failure('ENOSPC'); } }],
  ])('is told of %s, and the log holds no folder', async (_what, changes) => {
    expect(await made(changes).file.save({ from: FROM, to: TO })).toEqual({ error: 'not-saved' });
    expect(logs()).toContain('ENOSPC');
    expect(logs()).not.toContain('made/up');
  });

  // The channel holds the times as well (ipc.js). Whoever goes past it reads nothing.
  it.each([[{ from: TO, to: FROM }], [{ from: FROM, to: FROM }], [{ from: FROM, to: FROM + CHECK_SPAN_MS + 1 }], [{ from: '1', to: 2 }], [undefined]])(
    'refuses times that are none: %j', async (span) => {
      const { file, read } = made();
      await expect(file.save(span)).rejects.toThrow(TypeError);
      expect(read).not.toHaveBeenCalled();
    },
  );
});
