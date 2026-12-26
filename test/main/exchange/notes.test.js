import { existsSync, readFileSync, readdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExchangeNotes } from '../../../src/main/exchange/notes.js';
import { monthOf, readNotes } from '../../../src/shared/exchange/notes.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const T0 = Date.UTC(2026, 11, 20, 12);
const RETRY_MS = 20;

const HASH = '4821973650127784531';
const MAIN = { id: HASH, rsn: 'Test Main' };
const IRON = { id: '-7719305526684410289', rsn: 'Iron Tester' };
const NAMED = { id: 'rsn:test main', rsn: 'Test Main' };
const [MAIN_FILE, NAMED_FILE] = [`${HASH}.2026-12.jsonl`, 'rsn_test_main.2026-12.jsonl'];

const offer = (slot, done, fields = {}) =>
  ({ slot, side: 'buy', itemId: 385, listed: 700, total: 1000, done, spent: done * 690, state: 'running', ...fields });

let dir;
let notes;
let known; // the ids the account store has
const open = []; // every one that was made, to be closed

function newNotes({ retryMs = RETRY_MS } = {}) {
  const made = createExchangeNotes({ dir, app: '2.4.2-beta.15', isKnown: (id) => known.has(id), retryMs });
  open.push(made);
  return made;
}
const folder = () => path.join(dir, 'ge-notes');
const names = () => (existsSync(folder()) ? readdirSync(folder()).sort() : []);
const textIn = (name) => readFileSync(path.join(folder(), name), 'utf8');
const read = (name = MAIN_FILE) => readNotes(textIn(name));
const doneIn = (name) => read(name).sights.map(({ offers }) => offers.map(({ done }) => done).join('+') || '-');

const snapshot = (at, offers, live = {}) => ({ timestamp: at, live: { xp: 1000, skills: { attack: 1000 }, world: 302, region: 12598, offers, ...live } });
const see = (seconds, offers, { account = MAIN, by = notes, ...live } = {}) => by.seen(account, snapshot(T0 + seconds * SECOND, offers, live));

// Something else stands where the folder should be, so nothing can be written.
const block = () => fs.writeFile(folder(), 'in the way');
const free = () => fs.rm(folder());

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-notes-'));
  known = new Set([MAIN.id, IRON.id]);
  notes = newNotes();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  for (const made of open.splice(0)) made.close();
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

describe('createExchangeNotes', () => {
  it('refuses to be built without what it needs', () => {
    const parts = { dir, app: '1', isKnown: () => true };
    for (const name of Object.keys(parts)) expect(() => createExchangeNotes({ ...parts, [name]: undefined }), name).toThrow(TypeError);
  });
});

describe('what is written', () => {
  it('is one line at the first look, none while nothing changes, and one for a change', async () => {
    await see(0, [offer(0, 10)]);
    expect(names()).toEqual([MAIN_FILE]);
    const first = textIn(MAIN_FILE);
    expect(first).toMatch(/^\{.*\}\n$/);
    const { mtimeMs } = await fs.stat(path.join(folder(), MAIN_FILE));
    await see(3, [offer(0, 10)]);
    expect([textIn(MAIN_FILE), (await fs.stat(path.join(folder(), MAIN_FILE))).mtimeMs]).toEqual([first, mtimeMs]);
    await see(6, [offer(0, 20)]);
    expect(textIn(MAIN_FILE).startsWith(first)).toBe(true);
    expect(read()).toMatchObject({
      broken: 0,
      sights: [
        { at: T0, last: null, app: '2.4.2-beta.15', id: HASH, rsn: 'Test Main', world: 302, region: 12598, xp: 1000, skills: { attack: 1000 }, own: null, offers: [offer(0, 10)] },
        { at: T0 + 6 * SECOND, last: T0 + 3 * SECOND, offers: [offer(0, 20)] },
      ],
    });
  });

  it('is of every item and every world', async () => {
    await see(0, [offer(0, 10, { itemId: 995 }), offer(1, 1, { itemId: 4151 })], { world: 420 });
    expect(read().sights).toMatchObject([{ world: 420, offers: [{ itemId: 995 }, { itemId: 4151 }] }]);
  });

  it('is nothing where the snapshot did not show the Grand Exchange, or has no time', async () => {
    await see(0, null);
    await notes.seen(MAIN, snapshot(NaN, [offer(0, 1)]));
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('keeps the accounts apart, and gives each month its own file', async () => {
    const midnight = (Date.UTC(2027, 0, 1) - T0) / SECOND;
    await see(midnight - 5, [offer(0, 1)]);
    await see(midnight - 4, [offer(0, 7)], { account: IRON });
    await see(midnight - 2, [offer(0, 2)]);
    await see(midnight, [offer(0, 2)]);
    await see(midnight + 3, [offer(0, 3)]);
    expect(names()).toEqual([`${IRON.id}.2026-12.jsonl`, `${HASH}.2026-12.jsonl`, `${HASH}.2027-01.jsonl`].sort());
    expect([doneIn(`${HASH}.2026-12.jsonl`), doneIn(`${HASH}.2027-01.jsonl`), doneIn(`${IRON.id}.2026-12.jsonl`)]).toEqual([['1', '2'], ['2', '3'], ['7']]);
  });

  it('goes on in the same file after a restart, also after a torn line', async () => {
    await see(0, [offer(0, 1)]);
    await see(3, [offer(0, 2)]);
    await fs.truncate(path.join(folder(), MAIN_FILE), textIn(MAIN_FILE).length - 15);
    notes = newNotes();
    await see(60, [offer(0, 3)]);
    await see(63, [offer(0, 4)]);
    expect([doneIn(), read().broken]).toEqual([['1', '3', '4'], 1]);
    expect(read().sights[1].last).toBeNull();
  });

  it('keeps the order of looks that come all at once', async () => {
    await Promise.all(Array.from({ length: 30 }, (_, index) => see(index, [offer(0, index)])));
    expect([doneIn(), read().broken]).toEqual([Array.from({ length: 30 }, (_, index) => String(index)), 0]);
  });
});

describe('a look that comes while another is being written', () => {
  it('is written after it', async () => {
    await see(0, [offer(0, 1)]);
    const real = fs.open;
    let release;
    const appended = new Promise((resolve) => { release = resolve; });
    let isWriting = false;
    vi.spyOn(fs, 'open').mockImplementationOnce(async (...given) => {
      const handle = await real(...given);
      const { appendFile } = handle;
      vi.spyOn(handle, 'appendFile').mockImplementation(async (text) => {
        await appendFile.call(handle, text);
        isWriting = true;
        await appended;
      });
      return handle;
    });
    const first = see(3, [offer(0, 2)]);
    await vi.waitFor(() => expect(isWriting).toBe(true));
    const second = see(6, [offer(0, 3)]);
    release();
    await Promise.all([first, second]);
    expect([doneIn(), read().broken]).toEqual([['1', '2', '3'], 0]);
  });
});

describe('whose save it was', () => {
  it('goes into the file, for the whole stay', async () => {
    await see(0, [offer(0, 1)]);
    await see(3, [offer(0, 2)]);
    await notes.answered(HASH, { at: T0, own: true, by: 'hiscores' });
    expect(read()).toMatchObject({ broken: 0, sights: [{ own: true, by: 'hiscores' }, { own: true, by: 'hiscores' }] });
  });

  // The sync and the notes read the files each at their own pace.
  it('waits for the look it is about, when it is told first', async () => {
    await notes.answered(HASH, { at: T0, own: false, by: 'guess' });
    expect(names()).toEqual([]);
    await see(0, [offer(0, 1)]);
    await notes.answered(HASH, { at: T0 + 6 * SECOND, own: true, by: 'player' });
    await see(3, [offer(0, 1)], { world: 303 });
    await see(6, [offer(0, 1)], { world: 303 });
    expect(read().sights).toMatchObject([{ world: 302, own: false, by: 'guess' }, { world: 303, own: true, by: 'player' }]);
  });

  it('is nothing for an account that is not known', async () => {
    await notes.answered('rsn:nobody', { at: T0, own: true, by: 'guess' });
    expect(names()).toEqual([]);
  });
});

describe('when nothing can be written', () => {
  const steps = async () => {
    await see(3, [offer(0, 1000, { state: 'finished' })]);
    await see(6, []);
    await see(9, [offer(0, 5, { itemId: 379 })]);
  };

  it('every look waits, and is on disk soon after it can be, without another snapshot', async () => {
    await block();
    await see(0, [offer(0, 10)]);
    await steps();
    await free();
    await vi.waitFor(() => expect(doneIn()).toEqual(['10', '1000', '-', '5']));
    expect(read().broken).toBe(0);
  });

  it('says so once in the log, with the code alone, and again only after it worked', async () => {
    await see(0, [offer(0, 10)]);
    const real = fs.open;
    const failing = () => vi.spyOn(fs, 'open').mockRejectedValue(Object.assign(new Error(`EBUSY: ${dir}`), { code: 'EBUSY' }));
    failing();
    await steps();
    expect(vi.mocked(console.error).mock.calls).toEqual([[expect.any(String), 'EBUSY']]);
    expect(vi.mocked(console.error).mock.calls[0][0]).not.toMatch(/Test Main|4821973650127784531/);
    vi.mocked(fs.open).mockImplementation(real);
    await vi.waitFor(() => expect(doneIn()).toEqual(['10', '1000', '-', '5']));
    failing();
    await see(12, []);
    expect(console.error).toHaveBeenCalledTimes(2);
  });

  it('goes on after a write that stopped half way', async () => {
    await see(0, [offer(0, 10)]);
    const real = fs.open;
    vi.spyOn(fs, 'open').mockImplementationOnce(async (...given) => {
      const handle = await real(...given);
      vi.spyOn(handle, 'appendFile').mockImplementation(async (text) => {
        await fs.appendFile(given[0], text.slice(0, 40));
        throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' });
      });
      return handle;
    });
    await steps();
    await vi.waitFor(() => expect(doneIn()).toEqual(['10', '1000', '-', '5']));
    expect(read().broken).toBe(1);
  });

  it('writes at the end of the app what still waits', async () => {
    await see(0, [offer(0, 10)]);
    const real = fs.open;
    vi.spyOn(fs, 'open').mockRejectedValue(Object.assign(new Error('EBUSY'), { code: 'EBUSY' }));
    await steps();
    vi.mocked(fs.open).mockImplementation(real);
    notes.close();
    expect([doneIn(), read().broken]).toEqual([['10', '1000', '-', '5'], 0]);
  });
});

describe('when the notes are deleted while GearScape runs', () => {
  it('begins again with a line that stands by itself', async () => {
    await see(0, [offer(0, 10)]);
    await notes.answered(HASH, { at: T0, own: true, by: 'hiscores' });
    await see(3, [offer(0, 20)]);
    await fs.rm(folder(), { recursive: true });
    await see(6, [offer(0, 30)]);
    await see(9, [offer(0, 40)]);
    expect([doneIn(), read().broken]).toEqual([['30', '40'], 0]);
    expect(read().sights[0]).toMatchObject({ at: T0 + 6 * SECOND, last: T0 + 3 * SECOND, own: true });
  });
});

describe('at the end of the app', () => {
  it('says until when it looked, of each account, at once', async () => {
    await see(0, [offer(0, 10)]);
    await see(0, [offer(0, 10)], { account: IRON });
    await see(60, [offer(0, 10)]);
    notes.close();
    expect(read().sights.map(({ at }) => at)).toEqual([T0, T0 + MINUTE]);
    expect(read(`${IRON.id}.2026-12.jsonl`).sights.map(({ at }) => at)).toEqual([T0]);
  });

  it('writes nothing afterwards, and nothing twice', async () => {
    await see(0, [offer(0, 10)]);
    await see(60, [offer(0, 10)]);
    notes.close();
    const text = textIn(MAIN_FILE);
    notes.close();
    await see(63, [offer(0, 11)]);
    await notes.answered(HASH, { at: T0, own: true, by: 'guess' });
    expect(textIn(MAIN_FILE)).toBe(text);
  });

  it('does not throw where nothing can be written', async () => {
    await block();
    await see(0, [offer(0, 10)]);
    expect(() => notes.close()).not.toThrow();
  });

  it('leaves no folder where nothing was seen', async () => {
    notes.close();
    expect(await fs.readdir(dir)).toEqual([]);
  });
});

// The exporter's file comes within seconds of a login, with the name alone. RuneLite's config names the number minutes later.
describe('an account that was known by its name first', () => {
  beforeEach(() => { known = new Set([NAMED.id]); });
  const getsNumber = () => { known = new Set([HASH]); };
  const FIRST = `${HASH}.2026-12.1.jsonl`;

  it('keeps its notes beside those under its number, and nothing stays under the name', async () => {
    await see(0, [offer(0, 10)], { account: NAMED });
    await see(3, [offer(0, 20)], { account: NAMED });
    getsNumber();
    await see(6, [offer(0, 30)]);
    await see(9, [offer(0, 40)]);
    expect(names()).toEqual([FIRST, MAIN_FILE]);
    expect([doneIn(FIRST), doneIn(), read(FIRST).broken, read().broken]).toEqual([['10', '20'], ['30', '40'], 0, 0]);
    // GearScape was looking all the while.
    expect(read().sights[0]).toMatchObject({ id: HASH, last: T0 + 3 * SECOND });
    expect(read(FIRST).sights[0].id).toBe(NAMED.id);
  });

  it('takes the next number that is free, for each month', async () => {
    await fs.mkdir(folder());
    const files = { [NAMED_FILE]: 'a', 'rsn_test_main.2026-12.3.jsonl': 'b', 'rsn_test_main.2026-11.jsonl': 'c', [FIRST]: 'd', [`${HASH}.2026-11.jsonl`]: 'e', 'rsn_test_main_2.2026-12.jsonl': 'f' };
    for (const [name, text] of Object.entries(files)) await fs.writeFile(path.join(folder(), name), text);
    getsNumber();
    await see(0, [offer(0, 10)]);
    expect(names()).toEqual([FIRST, `${HASH}.2026-12.2.jsonl`, `${HASH}.2026-12.3.jsonl`, `${HASH}.2026-11.1.jsonl`, `${HASH}.2026-11.jsonl`, MAIN_FILE, 'rsn_test_main_2.2026-12.jsonl'].sort());
    expect([textIn(FIRST), textIn(`${HASH}.2026-11.1.jsonl`), textIn(`${HASH}.2026-12.2.jsonl`) + textIn(`${HASH}.2026-12.3.jsonl`)]).toEqual(['d', 'c', expect.toSatisfy((text) => ['ab', 'ba'].includes(text))]);
  });

  it('writes the lines that wait under the name first, and moves the file then', async () => {
    await see(0, [offer(0, 100)], { account: NAMED });
    const real = fs.open;
    vi.spyOn(fs, 'open').mockRejectedValue(Object.assign(new Error('EBUSY'), { code: 'EBUSY' }));
    await see(3, [offer(0, 1000, { state: 'finished' })], { account: NAMED });
    await see(6, [], { account: NAMED });
    getsNumber();
    await see(9, [offer(0, 5)]);
    expect(names()).toEqual([NAMED_FILE]);
    vi.mocked(fs.open).mockImplementation(real);
    await vi.waitFor(() => expect(names()).toEqual([FIRST, MAIN_FILE]));
    await vi.waitFor(() => expect(doneIn()).toEqual(['5']));
    expect([doneIn(FIRST), read(FIRST).broken, read().broken]).toEqual([['100', '1000', '-'], 0, 0]);
  });

  it('leaves the file of the name alone while the store has an account of that name', async () => {
    await see(0, [offer(0, 10)], { account: NAMED });
    known.add(HASH);
    await see(3, [offer(0, 20)]);
    expect(names()).toEqual([MAIN_FILE, NAMED_FILE]);
    known.delete(NAMED.id);
    await see(6, [offer(0, 20)]);
    await vi.waitFor(() => expect(names()).toEqual([FIRST, MAIN_FILE]));
  });

  // It could not be moved, the account was renamed meanwhile, and another player took the name.
  it('never mixes its notes with those of another player who takes the name', async () => {
    await see(0, [offer(0, 200)], { account: NAMED });
    getsNumber();
    const real = fs.rename;
    vi.spyOn(fs, 'rename').mockRejectedValue(Object.assign(new Error('EPERM'), { code: 'EPERM' }));
    await see(3, [offer(0, 300)]);
    known.add(NAMED.id);
    await see(6, [offer(0, 300)], { account: { id: HASH, rsn: 'Beta' } });
    await see(6, [offer(0, 7)], { account: NAMED });
    expect(names()).toEqual([MAIN_FILE, NAMED_FILE]);
    vi.mocked(fs.rename).mockImplementation(real);
    await vi.waitFor(() => expect(names()).toEqual([FIRST, MAIN_FILE, NAMED_FILE]));
    await vi.waitFor(() => expect(doneIn(NAMED_FILE)).toEqual(['7']));
    expect([doneIn(FIRST), doneIn()]).toEqual([['200'], ['300', '300']]);
  });

  it('is moved by the next run, when this one could not', async () => {
    await see(0, [offer(0, 10)], { account: NAMED });
    notes.close();
    getsNumber();
    notes = newNotes();
    await see(3, [offer(0, 20)]);
    expect(names()).toEqual([FIRST, MAIN_FILE]);
  });
});

// Criterion 3 of the design, through real files that fail in every way a disk can.
describe('from any run of looks', () => {
  function random(seed) {
    let state = seed;
    return () => {
      state = (state + 0x6D2B79F5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const all = () => names().map((name) => read(name));

  async function play(seed, { kills }) {
    const next = random(seed);
    const real = fs.open;
    vi.spyOn(fs, 'open').mockImplementation(async (...given) => {
      const what = next();
      const fail = () => { throw Object.assign(new Error('EIO'), { code: 'EIO' }); };
      if (what < 0.1) fail();
      const handle = await real(...given);
      if (what < 0.3) {
        const { appendFile } = handle;
        vi.spyOn(handle, 'appendFile').mockImplementation(async (text) => {
          await appendFile.call(handle, text.slice(0, what < 0.2 ? Math.floor(next() * text.length) : text.length));
          fail();
        });
      }
      return handle;
    });

    known = new Set([NAMED.id]);
    let account = NAMED;
    let world = 302;
    let [at, done, lost] = [Date.UTC(2026, 11, 31, 23, 50), 0, 0];
    const looks = new Map(); // at → what stood in the slots
    // None tries again by itself, so one that was killed does nothing more.
    const start = () => newNotes({ retryMs: 60 * MINUTE });
    notes = start();
    for (let step = 0; step < 60; step += 1) {
      at += 3 * SECOND + Math.floor(next() * 20 * SECOND);
      const what = next();
      if (step === 25) { account = MAIN; known = new Set([HASH]); }
      if (what < 0.05) world = 300 + Math.floor(next() * 4);
      if (what > 0.6) done += 1 + Math.floor(next() * 9);
      if (what > 0.95) {
        if (kills) lost += 1; // what waits in memory goes with it
        else notes.close();
        open.splice(open.indexOf(notes), 1);
        notes = start();
      }
      const offers = what > 0.9 ? [] : [offer(0, done), offer(1, step)].slice(0, 1 + Math.floor(next() * 2));
      looks.set(at, offers);
      await notes.seen(account, snapshot(at, offers, { world }));
    }
    notes.close();
    vi.mocked(fs.open).mockRestore();
    return { looks, lost, sights: all().flatMap(({ sights }) => sights).sort((a, b) => a.at - b.at) };
  }

  it('loses nothing without a kill', async () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const { looks, sights } = await play(seed, { kills: false });
      let index = -1;
      for (const [at, offers] of looks) {
        while (sights[index + 1]?.at <= at) index += 1;
        expect(sights[index]?.offers, `${seed}: ${at}`).toEqual(offers);
      }
      await fs.rm(folder(), { recursive: true });
    }
  });

  it('reads nothing that was not looked at, whatever was lost in a kill', async () => {
    let lost = 0;
    for (let seed = 101; seed <= 130; seed += 1) {
      const run = await play(seed, { kills: true });
      lost += run.lost;
      expect(run.sights.length).toBeGreaterThan(10);
      for (const { at, offers } of run.sights) expect(offers, `${seed}: ${at}`).toEqual(run.looks.get(at));
      await fs.rm(folder(), { recursive: true });
    }
    expect(lost).toBeGreaterThan(20);
  });

  it('keeps each month to its own file', async () => {
    await play(1, { kills: false });
    for (const name of names()) {
      const month = /\.(\d{4}-\d{2})\./.exec(name)[1];
      for (const { at } of read(name).sights) expect(monthOf(at)).toBe(month);
    }
  });
});
