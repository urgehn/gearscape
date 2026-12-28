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

function newNotes({ retryMs = RETRY_MS, ...options } = {}) {
  const made = createExchangeNotes({ dir, app: '2.4.2-beta.15', isKnown: (id) => known.has(id), retryMs, ...options });
  open.push(made);
  return made;
}
const folder = () => path.join(dir, 'ge-notes');
const names = () => (existsSync(folder()) ? readdirSync(folder()).sort() : []);
const textIn = (name) => readFileSync(path.join(folder(), name), 'utf8');
const read = (name = MAIN_FILE) => readNotes(textIn(name));
const ownIn = (name) => read(name).sights.map(({ world, own }) => [world, own]);
const doneIn = (name) => read(name).sights.map(({ offers }) => offers.map(({ done }) => done).join('+') || '-');

const snapshot = (at, offers, live = {}) => ({ timestamp: at, live: { xp: 1000, skills: { attack: 1000 }, world: 302, outside: true, offers, ...live } });
const see = (seconds, offers, { account = MAIN, by = notes, ...live } = {}) => by.seen(account, snapshot(T0 + seconds * SECOND, offers, live));

// Something else stands where the folder should be, so nothing can be written.
const block = () => fs.writeFile(folder(), 'in the way');
const free = () => fs.rm(folder());

const failure = (code) => Object.assign(new Error(`${code}: ${dir}`), { code });
// No file can be opened, as when a virus scanner holds them. → what lets it go
function hold() {
  const real = fs.open;
  vi.spyOn(fs, 'open').mockRejectedValue(failure('EBUSY'));
  return () => vi.mocked(fs.open).mockImplementation(real);
}
// The next `times` flushes to the disk fail, and with `isLost` what was just written is gone, with `isTorn` its second half. → what waits until all have failed
function failFlush(code, { times = 1, isLost = false, isTorn = false } = {}) {
  const real = fs.open;
  let left = times;
  let failed = 0;
  vi.spyOn(fs, 'open').mockImplementation(async (...given) => {
    const handle = await real(...given);
    const { size } = await handle.stat();
    if (left > 0) {
      left -= 1;
      vi.spyOn(handle, 'sync').mockImplementation(async () => {
        if (isLost) await fs.truncate(given[0], size);
        if (isTorn) await fs.truncate(given[0], Math.floor((size + (await handle.stat()).size) / 2));
        throw failure(code);
      });
      const { close } = handle;
      vi.spyOn(handle, 'close').mockImplementation(async () => {
        await close.call(handle);
        failed += 1;
      });
    }
    return handle;
  });
  return () => vi.waitFor(() => expect(failed).toBe(times), { timeout: 20_000 });
}
const written = (name = MAIN_FILE) => textIn(name).split('\n').filter((row) => row !== '');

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

  it('refuses an answer in the place of somebody to ask', () => {
    for (const mayJoin of [null, true, 'yes']) expect(() => createExchangeNotes({ dir, app: '1', isKnown: () => true, mayJoin })).toThrow(TypeError);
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
        { at: T0, last: null, app: '2.4.2-beta.15', id: HASH, world: 302, outside: true, xp: 1000, own: null, offers: [offer(0, 10)] },
        { at: T0 + 6 * SECOND, last: T0 + 3 * SECOND, offers: [offer(0, 20)] },
      ],
    });
  });

  // What the files say of the player is told in README and Help, and nothing else may get into them.
  it('has neither the name of the player nor the skills in it', async () => {
    await see(0, [offer(0, 10)], { skills: { attack: 987_654 } });
    await see(3, []);
    await notes.answered(HASH, { at: T0, own: true, by: 'player' });
    notes.close();
    expect(textIn(MAIN_FILE)).not.toMatch(/Test Main|rsn|skills|attack|987654/i);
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

  it('is not taken for that of the next stay, where the lines were written twice', async () => {
    await see(0, [offer(0, 1)]);
    const letGo = hold();
    await notes.answered(HASH, { at: T0, own: true, by: 'hiscores' });
    await see(3, [offer(0, 1)], { world: 555 });
    letGo();
    // All of it reaches the disk but for the end of the last line.
    const real = fs.open;
    vi.mocked(fs.open).mockImplementationOnce(async (...given) => {
      const handle = await real(...given);
      vi.spyOn(handle, 'appendFile').mockImplementation(async (text) => {
        await fs.appendFile(given[0], text.slice(0, -5));
        throw failure('ENOSPC');
      });
      return handle;
    });
    await see(6, [offer(0, 2)], { world: 555 });
    await vi.waitFor(() => expect(ownIn()).toEqual([[302, true], [555, null], [555, null]]));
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

  it('writes once more what a drive says at the flush that it lost', async () => {
    await see(0, [offer(0, 10)]);
    failFlush('EIO', { isLost: true });
    await steps();
    await vi.waitFor(() => expect(doneIn()).toEqual(['10', '1000', '-', '5']));
    expect(read().broken).toBe(0);
    expect(vi.mocked(console.error).mock.calls).toEqual([[expect.any(String), 'EIO']]);
  });

  // The lines may be there or not, so nothing may go on from them: here a new world, whose line is gone.
  it('begins anew after a line that a drive says twice that it lost', async () => {
    await see(0, [offer(0, 100), offer(1, 7)], { world: 600 });
    let bothFailed = failFlush('EIO', { times: 2, isLost: true });
    await see(3, [offer(1, 7)]);
    await bothFailed();
    await see(6, [offer(1, 8)]);
    expect(read()).toMatchObject({ broken: 0, sights: [{ world: 600 }, { at: T0 + 6 * SECOND, world: 302, offers: [{ slot: 1, done: 8 }] }] });
    // The same where the app ends before another look.
    vi.mocked(fs.open).mockRestore();
    bothFailed = failFlush('EIO', { times: 2, isLost: true });
    await see(9, [], { world: 303 });
    await bothFailed();
    await see(12, [], { world: 303 });
    notes.close();
    expect(read().broken).toBe(0);
    expect(read().sights.at(-1)).toMatchObject({ at: T0 + 12 * SECOND, world: 303, offers: [] });
  });

  it('begins a new line after half a line that a drive kept', async () => {
    await see(0, [offer(0, 100), offer(1, 7)], { world: 600 });
    const bothFailed = failFlush('EIO', { times: 2, isTorn: true });
    await see(3, [offer(1, 7)]);
    await bothFailed();
    await see(6, [offer(1, 8)]);
    await see(9, [offer(1, 9)]);
    // Two halves of one line, and nothing that goes on from the old world.
    expect(read()).toMatchObject({ broken: 2, sights: [{ world: 600 }, { at: T0 + 6 * SECOND, world: 302 }, { at: T0 + 9 * SECOND, world: 302 }] });
    expect(doneIn()).toEqual(['100+7', '8', '9']);
  });

  // Else the file of such a drive would grow for ever.
  it('writes nothing over and over where a drive never flushes', async () => {
    failFlush('EINVAL', { times: Infinity });
    await see(0, [offer(0, 10)]);
    await steps();
    expect([written().length, doneIn()]).toEqual([4, ['10', '1000', '-', '5']]);
    expect(console.error).not.toHaveBeenCalled();
    vi.mocked(fs.open).mockRestore();
    // One that says so in words nobody foresaw gets the first lines twice, and that is all.
    failFlush('UNKNOWN', { times: Infinity });
    await see(12, []);
    await vi.waitFor(() => expect(written()).toHaveLength(6));
    await see(15, [offer(0, 1)]);
    await new Promise((resolve) => { setTimeout(resolve, 5 * RETRY_MS); });
    expect([written().length, doneIn(), read().broken]).toEqual([7, ['10', '1000', '-', '5', '-', '1'], 0]);
    expect(console.error).toHaveBeenCalledTimes(1);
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
  // It is the only proof of the market, and the line that said so is gone.
  it('says anew that the player was seen on the surface', async () => {
    await see(0, [offer(0, 10)]);
    await fs.rm(folder(), { recursive: true });
    await see(3, [offer(0, 20)], { outside: false });
    await see(6, [offer(0, 20)]);
    await see(9, [offer(0, 20)]);
    expect(read().sights.map(({ at, outside }) => [at - T0, outside])).toEqual([[3 * SECOND, false], [6 * SECOND, true]]);
    // Where the line that follows says so itself, no other is due.
    await fs.rm(folder(), { recursive: true });
    await see(12, [offer(0, 30)]);
    await see(15, [offer(0, 30)]);
    expect(read().sights.map(({ at, outside }) => [at - T0, outside])).toEqual([[12 * SECOND, true]]);
  });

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

  // Somebody makes room on a full disk, say. What GearScape still has in memory is all there is of it.
  it('keeps every look that still waits, and whose save it was', async () => {
    await see(0, [offer(0, 10)]);
    const letGo = hold();
    await see(3, [offer(0, 1000, { state: 'finished' })]);
    await notes.answered(HASH, { at: T0, own: true, by: 'hiscores' });
    await see(6, [], { world: 555 });
    await see(9, [offer(0, 5)], { world: 555 });
    await see(12, [offer(0, 5)], { world: 555 });
    await fs.rm(folder(), { recursive: true });
    letGo();
    await vi.waitFor(() => expect(doneIn()).toEqual(['1000', '-', '5']));
    expect(ownIn()).toEqual([[302, true], [555, null], [555, null]]);
    await see(15, [offer(0, 6)], { world: 555 });
    expect([doneIn(), read().broken]).toEqual([['1000', '-', '5', '6'], 0]);
    expect(read().sights.at(-1).last).toBe(T0 + 12 * SECOND);
  });

  it('keeps them at the end of the app too', async () => {
    await see(0, [offer(0, 10)]);
    hold();
    await see(3, [offer(0, 20)]);
    await see(6, [offer(0, 30)]);
    await fs.rm(folder(), { recursive: true });
    notes.close();
    expect([doneIn(), read().broken]).toEqual([['20', '30'], 0]);
  });

  // The file is there again, and empty: the first write since is only just opening it.
  it('keeps the look whose write the end of the app came upon', async () => {
    await see(0, [offer(0, 10)]);
    await fs.rm(folder(), { recursive: true });
    const real = fs.open;
    let release;
    const isLetGo = new Promise((resolve) => { release = resolve; });
    let isOpen = false;
    vi.spyOn(fs, 'open').mockImplementation(async (...given) => {
      const handle = await real(...given);
      const { stat } = handle;
      vi.spyOn(handle, 'stat').mockImplementation(async () => {
        const answer = await stat.call(handle);
        isOpen = true;
        await isLetGo;
        return answer;
      });
      return handle;
    });
    const looks = [see(3, [offer(0, 20)]), see(6, [offer(0, 30)])];
    await vi.waitFor(() => expect(isOpen).toBe(true));
    notes.close();
    release();
    await expect(Promise.all(looks)).resolves.toBeDefined();
    expect([doneIn(), read().broken]).toEqual([['20', '30'], 0]);
  });

  it('keeps those of the month before, and goes on with the new month', async () => {
    const midnight = (Date.UTC(2027, 0, 1) - T0) / SECOND;
    const [december, january] = [MAIN_FILE, `${HASH}.2027-01.jsonl`];
    await see(midnight - 9, [offer(0, 1)]);
    const real = fs.open;
    vi.spyOn(fs, 'open').mockImplementation(async (file, ...given) => {
      if (file.endsWith(december)) throw failure('EBUSY');
      return real(file, ...given);
    });
    await see(midnight - 6, [offer(0, 2)]);
    await see(midnight - 3, [offer(0, 3)]);
    await see(midnight, [offer(0, 4)]);
    await fs.rm(path.join(folder(), december));
    vi.mocked(fs.open).mockImplementation(real);
    await vi.waitFor(() => expect(doneIn(december)).toEqual(['2', '3']));
    await see(midnight + 3, [offer(0, 5)]);
    expect([doneIn(january), read(december).broken, read(january).broken]).toEqual([['4', '5'], 0, 0]);
    expect(written(january).map((row) => JSON.parse(row).n)).toEqual([0, 1]);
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

  it('keeps the lines that wait where the file of the name was deleted meanwhile', async () => {
    await see(0, [offer(0, 100)], { account: NAMED });
    const letGo = hold();
    await see(3, [offer(0, 300)], { account: NAMED });
    await see(6, [offer(0, 400)], { account: NAMED });
    await fs.rm(folder(), { recursive: true });
    getsNumber();
    await see(9, [offer(0, 500)]);
    letGo();
    await vi.waitFor(() => expect(names()).toEqual([FIRST, MAIN_FILE]));
    await vi.waitFor(() => expect(doneIn()).toEqual(['500']));
    expect([doneIn(FIRST), read(FIRST).broken, read().broken]).toEqual([['300', '400'], 0, 0]);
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
    expect([doneIn(FIRST), doneIn()]).toEqual([['200'], ['300']]);
  });

  it('is moved by the next run, when this one could not', async () => {
    await see(0, [offer(0, 10)], { account: NAMED });
    notes.close();
    getsNumber();
    notes = newNotes();
    await see(3, [offer(0, 20)]);
    expect(names()).toEqual([FIRST, MAIN_FILE]);
  });

  // Two characters can have had one name. The account of the name is not in the store any more in these courses, as after it was
  // removed there, so that nothing but the answer keeps the two apart.
  describe('and is another character than the numbered one', () => {
    let may;
    let mayJoin;
    beforeEach(() => {
      may = false;
      mayJoin = vi.fn(() => may);
      notes = newNotes({ mayJoin });
    });

    it('keeps its files as they are, and nothing of its looks goes to the other', async () => {
      await see(0, [offer(0, 10)], { account: NAMED });
      await see(3, [offer(0, 20)], { account: NAMED });
      const before = textIn(NAMED_FILE);
      getsNumber();
      await see(6, [offer(0, 30)]);
      await see(9, [offer(0, 40)]);
      expect(names()).toEqual([MAIN_FILE, NAMED_FILE]);
      expect(textIn(NAMED_FILE)).toBe(before);
      expect([doneIn(), read().broken]).toEqual([['30', '40'], 0]);
      // Nobody looked at the numbered one before.
      expect(read().sights[0]).toMatchObject({ id: HASH, last: null, from: T0 + 6 * SECOND });
      expect(mayJoin.mock.calls).toEqual([[HASH, NAMED.id], [HASH, NAMED.id]]);
      const { accounts } = await notes.read({ from: T0, to: T0 + MINUTE });
      expect(accounts.map(({ id, sights }) => [id, sights.length])).toEqual([[HASH, 2], [NAMED.id, 2]]);
    });

    it('gets the lines that wait for it into its own file', async () => {
      await see(0, [offer(0, 100)], { account: NAMED });
      const letGo = hold();
      await see(3, [offer(0, 300)], { account: NAMED });
      getsNumber();
      await see(6, [offer(0, 5)]);
      letGo();
      await vi.waitFor(() => expect(doneIn(NAMED_FILE)).toEqual(['100', '300']), { timeout: 20_000 });
      await vi.waitFor(() => expect(doneIn()).toEqual(['5']), { timeout: 20_000 });
      expect(names()).toEqual([MAIN_FILE, NAMED_FILE]);
    });

    it('goes on being noted under its name beside the other', async () => {
      getsNumber();
      for (const second of [0, 6, 12]) {
        await see(second, [offer(0, 10 + second)], { account: NAMED });
        await see(second + 3, [offer(0, 500 + second)]);
      }
      expect([doneIn(NAMED_FILE), doneIn()]).toEqual([['10', '16', '22'], ['500', '506', '512']]);
      // Each look follows the last one at the same character, however often the other was asked about in between.
      const lastOf = (name) => read(name).sights.map(({ last }) => (last === null ? null : (last - T0) / SECOND));
      expect([lastOf(NAMED_FILE), lastOf(MAIN_FILE)]).toEqual([[null, 0, 6], [null, 3, 9]]);
      // At the end of the app too.
      await see(20, [offer(0, 22)], { account: NAMED });
      notes.close();
      expect([read(NAMED_FILE).sights.at(-1).at, read().sights.at(-1).at]).toEqual([T0 + 20 * SECOND, T0 + 15 * SECOND]);
    });

    it('is moved with the first look after the answer became yes', async () => {
      await see(0, [offer(0, 10)], { account: NAMED });
      getsNumber();
      await see(3, [offer(0, 30)]);
      expect(names()).toEqual([MAIN_FILE, NAMED_FILE]);
      may = true;
      // Nothing is new in this look, and the files are moved all the same.
      await see(6, [offer(0, 30)]);
      expect(names()).toEqual([FIRST, MAIN_FILE]);
      expect([doneIn(FIRST), doneIn(), read(FIRST).broken, read().broken]).toEqual([['10'], ['30'], 0, 0]);
    });

    it('is asked about anew by the next run', async () => {
      await see(0, [offer(0, 10)], { account: NAMED });
      notes.close();
      getsNumber();
      notes = newNotes({ mayJoin });
      await see(3, [offer(0, 20)]);
      notes.close();
      expect(names()).toEqual([MAIN_FILE, NAMED_FILE]);
      may = true;
      notes = newNotes({ mayJoin });
      await see(60, [offer(0, 30)]);
      expect(names()).toEqual([FIRST, MAIN_FILE]);
    });

    it('is not moved for anything but a plain yes', async () => {
      await see(0, [offer(0, 10)], { account: NAMED });
      getsNumber();
      let second = 0;
      for (const said of [async () => true, () => 'yes', () => 1, () => undefined, () => null]) {
        second += 3;
        await see(second, [offer(0, second)], { by: newNotes({ mayJoin: said }) });
      }
      expect(names()).toEqual([MAIN_FILE, NAMED_FILE]);
    });

    // The store asks the same question of its own accord, and the notes follow it.
    it('nobody is asked while the store has an account of that name', async () => {
      may = true;
      await see(0, [offer(0, 10)], { account: NAMED });
      known.add(HASH);
      await see(3, [offer(0, 20)]);
      expect(names()).toEqual([MAIN_FILE, NAMED_FILE]);
      expect(mayJoin).not.toHaveBeenCalled();
    });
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
      const fail = () => { throw failure('EIO'); };
      if (what < 0.1) fail();
      const handle = await real(...given);
      // Thousands of real flushes would only wait for the disk of the computer.
      vi.spyOn(handle, 'sync').mockImplementation(async () => { if (what > 0.9) fail(); });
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
    const isOwn = (number) => number % 2 === 0; // of what is seen on that world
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
      if (next() < 0.3) await notes.answered(account.id, { at, own: isOwn(world), by: 'hiscores' });
    }
    notes.close();
    vi.mocked(fs.open).mockRestore();
    const sights = all().flatMap((file) => file.sights).sort((a, b) => a.at - b.at);
    for (const { at: time, world: seenOn, own } of sights) if (own !== null) expect(own, `${seed}: ${time}`).toBe(isOwn(seenOn));
    return { looks, lost, sights };
  }

  // A test for each run: each opens hundreds of files, which takes twenty times as long where others write to the disk too.
  const runsFrom = (first) => Array.from({ length: 30 }, (_, index) => first + index);
  const met = { owns: new Set(), lost: 0 };

  it.each(runsFrom(1))('loses nothing without a kill: run %i', async (seed) => {
    const { looks, sights } = await play(seed, { kills: false });
    for (const { own } of sights) met.owns.add(own);
    let index = -1;
    for (const [at, offers] of looks) {
      while (sights[index + 1]?.at <= at) index += 1;
      expect(sights[index]?.offers, String(at)).toEqual(offers);
    }
  });

  it.each(runsFrom(101))('reads nothing that was not looked at, whatever was lost in a kill: run %i', async (seed) => {
    const { looks, lost, sights } = await play(seed, { kills: true });
    met.lost += lost;
    expect(sights.length).toBeGreaterThan(10);
    for (const { at, offers } of sights) expect(offers, String(at)).toEqual(looks.get(at));
  });

  it('met every kind of answer, and enough kills, in the runs above', () => {
    expect(met.owns).toEqual(new Set([true, false, null]));
    expect(met.lost).toBeGreaterThan(20);
  });

  it('keeps each month to its own file', async () => {
    await play(1, { kills: false });
    for (const name of names()) {
      const month = /\.(\d{4}-\d{2})\./.exec(name)[1];
      for (const { at } of read(name).sights) expect(monthOf(at)).toBe(month);
    }
  });
});

describe('reading them again', () => {
  const HOUR = 60 * MINUTE;
  const MIDNIGHT = Date.UTC(2027, 0, 1);
  const midnight = (MIDNIGHT - T0) / SECOND;
  const doneOf = ({ sights }) => sights.map(({ offers }) => offers.map(({ done }) => done).join('+') || '-');
  const put = async (name, text) => {
    await fs.mkdir(folder(), { recursive: true });
    await fs.writeFile(path.join(folder(), name), text);
  };

  it('reads what still waits to be written', async () => {
    see(0, [offer(0, 1)]);
    see(3, [offer(0, 2)]);
    const { accounts, unread } = await notes.read({ from: T0, to: T0 + HOUR });
    expect(accounts).toHaveLength(1);
    expect(accounts[0].id).toBe(HASH);
    expect(accounts[0].sights).toEqual(read().sights);
    expect([doneOf(accounts[0]), unread]).toEqual([['1', '2'], 0]);
    expect(accounts[0].sights.map(({ at, last }) => [at, last])).toEqual([[T0, null], [T0 + 3 * SECOND, T0]]);
  });

  it('gives each account its own sights, the accounts by their files', async () => {
    await see(0, [offer(0, 1)]);
    await see(2, [offer(0, 7)], { account: IRON });
    await see(4, [offer(0, 2)]);
    const { accounts } = await notes.read({ from: T0, to: T0 + HOUR });
    expect(accounts.map((account) => [account.id, doneOf(account)])).toEqual([[IRON.id, ['7']], [HASH, ['1', '2']]]);
  });

  it('gives everything of the months it reads, also what lies outside the two times', async () => {
    await see(0, [offer(0, 1)]);
    await see(3, [offer(0, 2)]);
    await see(600, [offer(0, 3)]);
    const { accounts } = await notes.read({ from: T0 + 2 * SECOND, to: T0 + 4 * SECOND });
    expect(doneOf(accounts[0])).toEqual(['1', '2', '3']);
  });

  describe('an account that was known by its name first', () => {
    beforeEach(() => { known = new Set([NAMED.id]); });
    const FIRST = `${HASH}.2026-12.1.jsonl`;

    it('is one account once it got its number', async () => {
      await see(0, [offer(0, 10)], { account: NAMED });
      await see(3, [offer(0, 20)], { account: NAMED });
      known = new Set([HASH]);
      await see(6, [offer(0, 30)]);
      await see(9, [offer(0, 40)]);
      expect(names()).toEqual([FIRST, MAIN_FILE]);
      const { accounts, unread } = await notes.read({ from: T0, to: T0 + HOUR });
      expect(accounts.map((account) => [account.id, doneOf(account)])).toEqual([[HASH, ['10', '20', '30', '40']]]);
      expect(unread).toBe(0);
    });

    it('is the account of its number where only the notes under the name are of that time', async () => {
      await see(0, [offer(0, 10)], { account: NAMED });
      await fs.rename(path.join(folder(), NAMED_FILE), path.join(folder(), FIRST));
      const { accounts } = await notes.read({ from: T0, to: T0 + HOUR });
      expect(accounts.map((account) => [account.id, doneOf(account)])).toEqual([[HASH, ['10']]]);
      expect(accounts[0].sights[0].id).toBe(NAMED.id);
    });

    it('is the account of its name while it has no number', async () => {
      await see(0, [offer(0, 10)], { account: NAMED });
      const { accounts } = await notes.read({ from: T0, to: T0 + HOUR });
      expect(accounts.map((account) => [account.id, doneOf(account)])).toEqual([[NAMED.id, ['10']]]);
    });

    it('has the sights of all its files by their time, whatever the files are called', async () => {
      // Under the name again after the number was known, as an older GearScape could leave it: the file that is moved
      // then holds later looks than the one under the number.
      known = new Set([HASH]);
      await see(0, [offer(0, 30)]);
      await see(3, [offer(0, 40)]);
      notes.close();
      known = new Set([NAMED.id]);
      notes = newNotes();
      await see(60, [offer(0, 50)], { account: NAMED });
      await fs.rename(path.join(folder(), NAMED_FILE), path.join(folder(), FIRST));
      const { accounts } = await notes.read({ from: T0, to: T0 + HOUR });
      expect(accounts).toHaveLength(1);
      expect(doneOf(accounts[0])).toEqual([...doneIn(), '50']);
      expect(accounts[0].sights.map(({ at }) => at)).toEqual(accounts[0].sights.map(({ at }) => at).toSorted((a, b) => a - b));
    });
  });

  describe('over the end of a month', () => {
    beforeEach(async () => {
      await see(midnight - 5, [offer(0, 1)]);
      await see(midnight - 2, [offer(0, 2)]);
      await see(midnight, [offer(0, 2)]);
      await see(midnight + 3, [offer(0, 3)]);
    });

    it('reads both months', async () => {
      const { accounts, unread } = await notes.read({ from: MIDNIGHT - 10 * SECOND, to: MIDNIGHT + 10 * SECOND });
      expect(accounts.map((account) => [account.id, doneOf(account)])).toEqual([[HASH, ['1', '2', '2', '3']]]);
      expect(unread).toBe(0);
    });

    it('reads the month before the first time too, for what stood in the slots then', async () => {
      const { accounts } = await notes.read({ from: MIDNIGHT + SECOND, to: MIDNIGHT + 10 * SECOND });
      expect(doneOf(accounts[0])).toEqual(['1', '2', '2', '3']);
    });

    it('reads the month before the first time where the two times lie in different months', async () => {
      const { accounts } = await notes.read({ from: MIDNIGHT + SECOND, to: Date.UTC(2027, 1, 2) });
      expect(doneOf(accounts[0])).toEqual(['1', '2', '2', '3']);
    });

    it('reads no month after the second time', async () => {
      const { accounts } = await notes.read({ from: MIDNIGHT - 10 * SECOND, to: MIDNIGHT - SECOND });
      expect(doneOf(accounts[0])).toEqual(['1', '2']);
    });

    it('reads no month that lies further back, and counts nothing of it', async () => {
      await put(`${HASH}.2026-10.jsonl`, 'torn\n');
      await put(`${HASH}.2026-11.jsonl`, 'torn\n');
      const later = await notes.read({ from: MIDNIGHT + SECOND, to: MIDNIGHT + 10 * SECOND });
      expect([doneOf(later.accounts[0]), later.unread]).toEqual([['1', '2', '2', '3'], 0]);
      const earlier = await notes.read({ from: MIDNIGHT - 10 * SECOND, to: MIDNIGHT - SECOND });
      expect([doneOf(earlier.accounts[0]), earlier.unread]).toEqual([['1', '2'], 1]);
    });

    it('reads the one month before, where nothing was noted since', async () => {
      const { accounts } = await notes.read({ from: Date.UTC(2027, 1, 1) + SECOND, to: Date.UTC(2027, 1, 2) });
      expect(doneOf(accounts[0])).toEqual(['2', '3']);
    });
  });

  it('a torn line costs itself, and is counted', async () => {
    await see(0, [offer(0, 1)]);
    await see(3, [offer(0, 2)]);
    await fs.truncate(path.join(folder(), MAIN_FILE), textIn(MAIN_FILE).length - 15);
    notes = newNotes();
    await see(60, [offer(0, 3)]);
    await see(63, [offer(0, 4)]);
    const { accounts, unread } = await notes.read({ from: T0, to: T0 + HOUR });
    expect([doneOf(accounts[0]), unread]).toEqual([['1', '3', '4'], 1]);
  });

  it('counts the torn lines of every file, and a file with nothing left in it is no account', async () => {
    await see(0, [offer(0, 1)]);
    await put(`${IRON.id}.2026-12.jsonl`, 'torn\n{"n":\n');
    await put(`${HASH}.2026-12.4.jsonl`, 'torn\n');
    const { accounts, unread } = await notes.read({ from: T0, to: T0 + HOUR });
    expect([accounts.map(({ id }) => id), unread]).toEqual([[HASH], 3]);
  });

  it('without a folder there is nothing, and none is made', async () => {
    expect(await notes.read({ from: T0, to: T0 + HOUR })).toEqual({ accounts: [], unread: 0 });
    expect(existsSync(folder())).toBe(false);
  });

  it('passes over what is no file of notes', async () => {
    await see(0, [offer(0, 1)]);
    const others = ['notes.txt', `${HASH}.2026-12.json`, `${HASH}.2026-12.jsonl.tmp`, `${HASH}.jsonl`, '.2026-12.jsonl', `${HASH}.2026-12.x.jsonl`, `a b.2026-12.jsonl`, `${HASH}.26-12.jsonl`];
    for (const name of others) await put(name, 'torn\n');
    const { accounts, unread } = await notes.read({ from: T0, to: T0 + HOUR });
    expect([accounts.map((account) => [account.id, doneOf(account)]), unread]).toEqual([[[HASH, ['1']]], 0]);
  });

  // Between two times in one year such a name is shut out by the months alone, since '203-01' does not stand between
  // '2026-11' and '2026-12'. At the turn of a decade it does stand between: after '2029-11' and before '2030-01'.
  it('takes no year that is not of four digits, also at the turn of a decade', async () => {
    await put(`${HASH}.203-01.jsonl`, 'torn\n');
    await put(`${HASH}.2030-01.jsonl`, 'torn\n');
    const turn = Date.UTC(2030, 0, 1);
    expect(await notes.read({ from: turn - HOUR, to: turn + HOUR })).toEqual({ accounts: [], unread: 1 });
  });

  it('throws where a file cannot be read, and gives nothing in its place', async () => {
    await see(0, [offer(0, 1)]);
    await fs.mkdir(path.join(folder(), `${IRON.id}.2026-12.jsonl`));
    await expect(notes.read({ from: T0, to: T0 + HOUR })).rejects.toHaveProperty('code', expect.any(String));
  });

  it('throws where the folder cannot be read', async () => {
    await fs.writeFile(folder(), 'in the way');
    await expect(notes.read({ from: T0, to: T0 + HOUR })).rejects.toHaveProperty('code', expect.any(String));
  });

  it.each([
    ['no times', {}],
    ['the second before the first', { from: T0 + 1, to: T0 }],
    ['a second time that is a text', { from: T0, to: String(T0 + 1) }],
    ['a first time that is a text', { from: String(T0), to: T0 + 1 }],
    ['a first time that is nothing', { from: null, to: T0 }],
    ['a second time that is nothing', { from: T0 }],
    ['a time that is not finite', { from: -Infinity, to: T0 }],
    ['a time that no date has', { from: T0, to: 9e15 }],
  ])('refuses %s', async (_label, times) => {
    await expect(notes.read(times)).rejects.toThrow(TypeError);
  });

  it('takes one moment for both times', async () => {
    await see(0, [offer(0, 1)]);
    expect((await notes.read({ from: T0, to: T0 })).accounts.map(({ id }) => id)).toEqual([HASH]);
  });

  it('changes nothing, and the notes go on as before', async () => {
    await see(0, [offer(0, 1)]);
    const before = textIn(MAIN_FILE);
    await notes.read({ from: T0, to: T0 + HOUR });
    expect([names(), textIn(MAIN_FILE)]).toEqual([[MAIN_FILE], before]);
    await see(3, [offer(0, 2)]);
    expect([doneIn(), read().broken, read().sights[1].last]).toEqual([['1', '2'], 0, T0]);
  });

  it('reads after the end of the app as well', async () => {
    await see(0, [offer(0, 1)]);
    notes.close();
    const { accounts } = await notes.read({ from: T0, to: T0 + HOUR });
    expect(accounts[0].sights).toEqual(read().sights);
  });
});
