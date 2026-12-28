import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExchangeNotes } from '../../../src/main/exchange/notes.js';
import { LOOK_MS, createExchangeWatch } from '../../../src/main/exchange/watch.js';
import { exporterDirs } from '../../../src/main/sync/runeliteDir.js';
import { readNotes } from '../../../src/shared/exchange/notes.js';

const FIXTURE = JSON.parse(readFileSync(new URL('../../fixtures/exporter-logged-in.json', import.meta.url), 'utf8'));
const T0 = Date.UTC(2026, 11, 20, 12);
const SECOND = 1000;
const MAIN = { id: '4821973650127784531', rsn: 'Test Main' };
const IRON = { id: 'rsn:iron tester', rsn: 'Iron Tester' };

let home; // the folder of this test alone, the only one that is ever removed
let runeliteDir; // what the settings say
let accounts; // what is shown: by name
let told; // [account id, time] of every snapshot handed over
let notes;
let watch;
let ticks; // what the timer was given

const newWatch = (more = {}) => createExchangeWatch({
  dir: () => runeliteDir,
  accountOf: ({ rsn }) => accounts.get(rsn) ?? null,
  notes,
  setIntervalImpl: (work, ms) => ticks.push({ work, ms }),
  clearIntervalImpl: (timer) => { ticks[timer - 1] = null; },
  ...more,
});

const [OLD, NEW] = [0, 1];
// The file of the plugin with a time of its own, which is the file's too: a file is read again only when that changed, and the
// tests write faster than Windows counts.
async function write(at, { rsn = 'Test Main', place = OLD, name = rsn, ...fields } = {}) {
  const folder = exporterDirs(home)[place];
  await fs.mkdir(folder, { recursive: true });
  const file = path.join(folder, `${name}.json`);
  await fs.writeFile(file, JSON.stringify({ ...FIXTURE, rsn, timestamp: at, ...fields }));
  await fs.utimes(file, at / SECOND, at / SECOND);
}

beforeEach(async () => {
  home = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-exchange-'));
  runeliteDir = home;
  accounts = new Map([['Test Main', MAIN], ['Iron Tester', IRON]]);
  told = [];
  ticks = [];
  notes = { seen: vi.fn(async (account, { timestamp }) => { told.push([account.id, timestamp]); }) };
  watch = newWatch();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(home, { recursive: true, force: true });
});

describe('createExchangeWatch', () => {
  it('refuses to be built without what it needs', () => {
    for (const name of ['dir', 'accountOf', 'notes']) expect(() => newWatch({ [name]: undefined }), name).toThrow(TypeError);
  });
});

describe('look', () => {
  it('hands each new snapshot over once, with what it says of this moment', async () => {
    await write(T0);
    await watch.look();
    await watch.look();
    await write(T0 + 3 * SECOND);
    await watch.look();
    expect(told).toEqual([[MAIN.id, T0], [MAIN.id, T0 + 3 * SECOND]]);
    expect(notes.seen.mock.calls[0]).toEqual([MAIN, expect.objectContaining({ live: expect.objectContaining({ world: FIXTURE.world }) })]);
  });

  it('takes the newest file of an account, wherever the plugin keeps it', async () => {
    await write(T0);
    await write(T0 + 9 * SECOND, { place: NEW });
    await write(T0 + 6 * SECOND, { place: NEW, name: 'latest' });
    await write(T0 + SECOND, { rsn: 'Iron Tester' });
    await watch.look();
    expect(told.sort()).toEqual([[MAIN.id, T0 + 9 * SECOND], [IRON.id, T0 + SECOND]].sort());
  });

  it('leaves out who is not logged in', async () => {
    await write(T0, { gameState: 'LOGIN_SCREEN' });
    await watch.look();
    expect(told).toEqual([]);
  });

  it('waits for an account that is not there yet, and leaves out one that is not shown', async () => {
    accounts.delete('Test Main');
    await write(T0);
    await watch.look();
    expect(told).toEqual([]);
    accounts.set('Test Main', MAIN);
    await watch.look();
    expect(told).toEqual([[MAIN.id, T0]]);
  });

  // The plugin replaces its files one after the other, and one that is being replaced cannot be read.
  it('does not go back to an older file for a moment', async () => {
    await write(T0, { name: 'latest' });
    await write(T0 + 3 * SECOND);
    await watch.look();
    await fs.writeFile(path.join(exporterDirs(home)[OLD], 'Test Main.json'), '{');
    await watch.look();
    await watch.look();
    await write(T0 + 6 * SECOND);
    await watch.look();
    expect(told).toEqual([[MAIN.id, T0 + 3 * SECOND], [MAIN.id, T0 + 6 * SECOND]]);
  });

  it('goes on when the clock was set back', async () => {
    await write(T0);
    await watch.look();
    for (const seconds of [-3600, -3597, -3594]) {
      await write(T0 + seconds * SECOND);
      await watch.look();
    }
    expect(told).toEqual([[MAIN.id, T0], [MAIN.id, T0 - 3597 * SECOND], [MAIN.id, T0 - 3594 * SECOND]]);
  });

  it('finds nothing where there is no folder, and says nothing of it', async () => {
    await watch.look();
    runeliteDir = null;
    await watch.look();
    expect(told).toEqual([]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it('is not held up by a slow disk, and goes on after a mistake', async () => {
    notes.seen.mockImplementationOnce(() => new Promise(() => {}));
    await write(T0);
    await watch.look();
    notes.seen.mockRejectedValueOnce(new Error('a mistake'));
    await write(T0 + 3 * SECOND);
    await watch.look();
    await vi.waitFor(() => expect(console.error).toHaveBeenCalledTimes(1));
    accounts.get = () => { throw new Error('another mistake'); };
    await write(T0 + 6 * SECOND);
    await expect(watch.look()).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledTimes(2);
  });

  it('is one at a time', async () => {
    await write(T0);
    const [one, two] = [watch.look(), watch.look()];
    expect(two).toBe(one);
    await one;
    expect(told).toHaveLength(1);
  });
});

// The sync comes for them, and lays what it missed before what it reads itself.
describe('missed', () => {
  const timesOf = (name = 'test main', before = Infinity) => watch.missed(name, before).map(({ timestamp }) => timestamp);

  it('gives each snapshot once, the oldest first, also of who is not logged in or not known yet', async () => {
    accounts.clear();
    for (const [seconds, gameState] of [[0, 'LOGGED_IN'], [3, 'LOGIN_SCREEN'], [6, 'LOGGED_IN']]) {
      await write(T0 + seconds * SECOND, { gameState });
      await watch.look();
      await watch.look();
    }
    await write(T0 + SECOND, { rsn: 'Iron Tester' });
    await watch.look();
    expect(timesOf()).toEqual([T0, T0 + 3 * SECOND, T0 + 6 * SECOND]);
    expect(timesOf()).toEqual([]);
    expect(timesOf('iron tester')).toEqual([T0 + SECOND]);
    expect(timesOf('nobody')).toEqual([]);
    await watch.look();
    expect(timesOf()).toEqual([]);
  });

  it('gives those from before a time, and keeps the later ones for the next call', async () => {
    for (const seconds of [0, 3, 6, 9]) {
      await write(T0 + seconds * SECOND);
      await watch.look();
    }
    expect(timesOf('test main', T0 + 6 * SECOND)).toEqual([T0, T0 + 3 * SECOND]);
    expect(timesOf()).toEqual([T0 + 9 * SECOND]);
  });

  it('gives none from before the clock was set back', async () => {
    for (const seconds of [0, -3600, -3597, -3594]) {
      await write(T0 + seconds * SECOND);
      await watch.look();
    }
    expect(timesOf()).toEqual([T0 - 3597 * SECOND, T0 - 3594 * SECOND]);
  });

  it('keeps the last hundred where nobody comes for them', async () => {
    for (let count = 0; count <= 100; count += 1) {
      await write(T0 + count * 3 * SECOND);
      await watch.look();
    }
    const kept = timesOf();
    expect([kept.length, kept[0], kept.at(-1)]).toEqual([100, T0 + 3 * SECOND, T0 + 300 * SECOND]);
  });
});

describe('the timer', () => {
  it('looks at once and then every two seconds, until it is stopped', async () => {
    expect(LOOK_MS).toBe(2000);
    await write(T0);
    watch.start();
    watch.start();
    expect(ticks).toEqual([{ work: expect.any(Function), ms: LOOK_MS }]);
    await vi.waitFor(() => expect(told).toHaveLength(1));
    await write(T0 + 3 * SECOND);
    await ticks[0].work();
    expect(told).toHaveLength(2);
    watch.stop();
    expect(ticks).toEqual([null]);
  });

  it('hands nothing over that is read after it was stopped', async () => {
    await write(T0);
    const looking = watch.look();
    watch.stop();
    await looking;
    expect(told).toEqual([]);
  });
});

describe('with the notes themselves', () => {
  it('writes down what the plugin wrote', async () => {
    const real = createExchangeNotes({ dir: home, app: '1', isKnown: () => false });
    watch = newWatch({ notes: real });
    const running = (completedQuantity) => ({
      location: { x: 3164, y: 3487, plane: 0, regionId: 12598 },
      grandExchange: { loaded: true, activeCount: 1, offers: [{ slot: 2, state: 'BUYING', itemId: 385, listedPrice: 700, totalQuantity: 100, completedQuantity, spent: completedQuantity * 690 }] },
    });
    await write(T0, running(0));
    await watch.look();
    await write(T0 + 3 * SECOND, running(40));
    await watch.look();
    real.close();
    const { sights, broken } = readNotes(readFileSync(path.join(home, 'ge-notes', `${MAIN.id}.2026-12.jsonl`), 'utf8'));
    expect(broken).toBe(0);
    expect(sights).toMatchObject([
      { at: T0, world: 302, outside: true, xp: FIXTURE.totalXp, offers: [{ slot: 2, done: 0 }] },
      { at: T0 + 3 * SECOND, last: T0, offers: [{ slot: 2, side: 'buy', itemId: 385, listed: 700, total: 100, done: 40, spent: 27_600, state: 'running' }] },
    ]);
  });
});
