import { readFileSync, statSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeJsonAtomic } from '../../../src/main/jsonFile.js';
import { createMarketStore } from '../../../src/main/market/store.js';
import { emptyMarket } from '../../../src/shared/market/file.js';
import { sayOfRecord } from '../../../src/shared/market/settle.js';
import { stampOf } from '../../../src/shared/market/records.js';

// The one function that writes while the app runs is wrapped, so that a test can make it fail. Unless a test says so it
// is the real one, working in a temp folder.
vi.mock('../../../src/main/jsonFile.js', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, writeJsonAtomic: vi.fn(real.writeJsonAtomic) };
});

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const T0 = Date.UTC(2026, 11, 27, 12);
const HASH = '4821973650127784531';
const MAIN = { id: HASH, rsn: 'Test Main' };
const NAMED = { id: 'rsn:test main', rsn: 'Test Main' };
const OTHER = { id: '7', rsn: 'Someone Else' };
const HASH_FILE = `${HASH}.json`;
const NAMED_FILE = 'rsn_test_main.json';
const ASIDE = `${HASH}.damaged-${T0}.json`;
const TORN = `{"version":1,"accountId":"${HASH}","periods":[{"id":"p1","market":"main"`;
const SPAN = { after: T0 - DAY, by: T0 - DAY + MIN };

const period = (fields = {}) => ({
  id: 'p1', market: 'main', life: 1, from: { after: null, by: T0 }, to: null, basis: 'seen', last: T0, watchedAt: null, ...fields,
});
const market = (fields = {}) => ({ ...emptyMarket(), ...fields });
const SAVE = { xp: 91_000_000, day: '2026-12-27', skills: { attack: 13_034_431 }, other: 400_000, otherDay: '2026-12-20' };
const SETTLED = market({ periods: [period()], judgedAt: T0 });
const HARDCORE = market({ periods: [period({ market: 'hardcore' })], judgedAt: T0 });
const TOLD = [HASH, { isNewMarket: true, isNewStamp: true }];
const NO_STAMP = stampOf(emptyMarket());

// Changes as the judge and the desk make them: pure, and with the same object back where nothing is new.
const settle = (marketOf) => (file, { newId }) => ({ ...file, periods: [period({ id: newId(), market: marketOf })], judgedAt: T0 });
const sight = (at) => (file) => ({ ...file, periods: file.periods.map((one) => ({ ...one, last: at })), judgedAt: at });
const answer = (file) => ({ ...file, asked: { at: T0, answer: 'unsure', doubt: null } });
const same = (file) => file;

let dir;
let clock;
let lastId;
let told;
let store;
const consoles = ['log', 'info', 'warn', 'error', 'debug'];

const newStore = (options = {}) =>
  createMarketStore({ dir, now: () => clock, newId: () => `id${(lastId += 1)}`, onChange: (id, what) => told.push([id, what]), ...options });
const at = (name) => path.join(dir, 'market', name);
const names = async () => (await fs.readdir(path.join(dir, 'market')).catch(() => [])).sort();
const readText = (name) => fs.readFile(at(name), 'utf8');
const readDoc = async (name) => JSON.parse(await readText(name));
const doc = (accountId, content, version = 1) => ({ version, accountId, ...content });
const put = async (name, value) => {
  await fs.mkdir(path.join(dir, 'market'), { recursive: true });
  await fs.writeFile(at(name), typeof value === 'string' ? value : JSON.stringify(value));
};
const fsError = (code) => Object.assign(new Error(`${code}: simulated, open '${at(HASH_FILE)}'`), { code, path: at(HASH_FILE) });

// Holds the next write: begun resolves once it is under way, and goOn() lets it through.
async function holdNextWrite() {
  const { writeJsonAtomic: write } = await vi.importActual('../../../src/main/jsonFile.js');
  let begin;
  let goOn;
  const begun = new Promise((resolve) => { begin = resolve; });
  const held = new Promise((resolve) => { goOn = resolve; });
  vi.mocked(writeJsonAtomic).mockImplementationOnce(async (...given) => {
    begin();
    await held;
    return write(...given);
  });
  return { begun, goOn };
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-market-'));
  clock = T0;
  lastId = 0;
  told = [];
  store = newStore();
  for (const name of consoles) vi.spyOn(console, name);
});

afterEach(async () => {
  // Nothing about a player goes to a log, whatever went wrong.
  for (const name of consoles) expect(console[name]).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.mocked(writeJsonAtomic).mockReset(); // back to the pass-through given to vi.fn above
  await fs.rm(dir, { recursive: true, force: true });
});

describe('the stamp of what is worked out for an account', () => {
  const RECORD = { id: 'r1', side: 'buy', itemId: 4151, price: 2_000_000, total: 1, at: T0 - DAY };
  const say = (periodId) => (file) => sayOfRecord(file, RECORD, periodId);

  it('is another one where the player says of which period a record is, though the market is the same', async () => {
    await put(HASH_FILE, doc(HASH, SETTLED));
    await store.know(MAIN);
    const before = store.stampOf(HASH);
    await store.change(MAIN, say('p1'));
    expect(told).toEqual([[HASH, { isNewMarket: false, isNewStamp: true }]]);
    expect(store.stampOf(HASH)).not.toBe(before);
    await store.change(MAIN, say(null));
    expect(store.stampOf(HASH)).toBe(before);
    expect(told).toHaveLength(2);
  });

  it('is the same after another look of the same market, and nobody is told', async () => {
    await put(HASH_FILE, doc(HASH, SETTLED));
    await store.know(MAIN);
    const before = store.stampOf(HASH);
    await store.change(MAIN, sight(T0 + MIN));
    await store.change(MAIN, answer);
    expect([store.stampOf(HASH), told]).toEqual([before, []]);
  });
});

describe('where an account plays, as the store answers it', () => {
  it('is unknown for an account nobody loaded, never the main game', async () => {
    await put(HASH_FILE, doc(HASH, SETTLED));
    expect(store.isLoaded(HASH)).toBe(false);
    expect(store.marketOf(HASH)).toBe('unknown');
    expect(store.held(HASH)).toEqual(emptyMarket());
    expect(store.stampOf(HASH)).toBe(NO_STAMP);

    expect(await store.know(MAIN)).toBe(true);
    expect(store.isLoaded(HASH)).toBe(true);
    expect(store.marketOf(HASH)).toBe('main');
    expect(store.held(HASH)).toEqual(SETTLED);
    expect(store.stampOf(HASH)).toBe(stampOf(SETTLED));
    // Reading a file is no change of it.
    expect(told).toEqual([]);
  });

  it('is what the file says', async () => {
    await put(HASH_FILE, doc(HASH, HARDCORE));
    await store.load([MAIN]);
    expect(store.marketOf(HASH)).toBe('hardcore');
  });

  it('is unknown for an account without a file, and nothing is written for it', async () => {
    expect(await store.know(MAIN)).toBe(true);
    expect(store.marketOf(HASH)).toBe('unknown');
    expect(store.held(HASH)).toEqual(emptyMarket());
    store.close();
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it.each([
    ['is empty', ''],
    ['is torn', TORN],
    ['names another account', JSON.stringify(doc('999', SETTLED))],
    ['is a list', JSON.stringify([doc(HASH, SETTLED)])],
    ['has no list of periods', JSON.stringify(doc(HASH, { ...SETTLED, periods: undefined }))],
    ['has a table for its periods', JSON.stringify(doc(HASH, { ...SETTLED, periods: { 0: period() } }))],
    ['has no names', JSON.stringify(doc(HASH, { ...SETTLED, names: undefined }))],
    ['names no version', JSON.stringify({ accountId: HASH, ...SETTLED })],
    ['is of a version before the first', JSON.stringify(doc(HASH, SETTLED, 0))],
    ['has a word for its version', JSON.stringify(doc(HASH, SETTLED, '1'))],
    ['has a table for its cuts', JSON.stringify(doc(HASH, { ...SETTLED, cuts: { r2: 'r1' } }))],
    ['has a word for the times its clock was wrong', JSON.stringify(doc(HASH, { ...SETTLED, clockOff: 'often' }))],
    ['is of a newer version', JSON.stringify(doc(HASH, SETTLED, 2))],
    ['is of a version between two', JSON.stringify(doc(HASH, SETTLED, 1.5))],
    ['has a present period that is torn', JSON.stringify(doc(HASH, { ...SETTLED, periods: [period(), { id: 'p2', market: 'hardcore' }] }))],
    ['has a present period that ended', JSON.stringify(doc(HASH, { ...SETTLED, periods: [period({ to: SPAN })] }))],
    ['has a present period nobody said the market of', JSON.stringify(doc(HASH, { ...SETTLED, periods: [period({ market: null })] }))],
    ['has a present period of a market nobody knows', JSON.stringify(doc(HASH, { ...SETTLED, periods: [period({ market: 'league' })] }))],
  ])('is unknown for a file that %s, though it says the main game', async (_label, text) => {
    await put(HASH_FILE, text);
    await store.load([MAIN]);
    expect(store.marketOf(HASH)).toBe('unknown');
    expect(store.held(HASH).periods.filter(({ to }) => to === null).map((one) => one.market)).not.toContain('main');
    // And a second start reads the same.
    const again = newStore();
    await again.load([MAIN]);
    expect(again.marketOf(HASH)).toBe('unknown');
  });

  it('is unknown while the file cannot be read', async () => {
    await put(HASH_FILE, doc(HASH, SETTLED));
    vi.spyOn(fs, 'readFile').mockRejectedValue(fsError('EACCES'));
    await store.load([MAIN]);
    expect(store.marketOf(HASH)).toBe('unknown');
  });

  it('answers from memory for anything it is asked, and never throws', () => {
    for (const id of [undefined, null, 7, {}, '', 'nobody', HASH]) {
      expect(store.isLoaded(id)).toBe(false);
      expect(store.held(id)).toEqual(emptyMarket());
      expect(store.marketOf(id)).toBe('unknown');
      expect(store.stampOf(id)).toBe(NO_STAMP);
    }
    // What it hands out for an account it does not know cannot be filled by mistake.
    expect(() => store.held('nobody').periods.push(period())).toThrow(TypeError);
    expect(() => { store.held('nobody').names.x = {}; }).toThrow(TypeError);
    expect(store.marketOf('somebody else')).toBe('unknown');
  });

  it('reads the files of all accounts at the start, and one that cannot be read does not keep the others out', async () => {
    await put(HASH_FILE, doc(HASH, SETTLED));
    await put('7.json', doc('7', HARDCORE));
    const { readFile } = fs;
    vi.spyOn(fs, 'readFile').mockImplementation(async (file, ...rest) => {
      if (String(file).includes(HASH)) throw fsError('EBUSY');
      return readFile(file, ...rest);
    });
    expect(await store.load([MAIN, OTHER, { id: 'rsn:nobody', rsn: 'Nobody' }])).toBeUndefined();
    const known = [HASH, '7', 'rsn:nobody'].map((id) => [store.isLoaded(id), store.marketOf(id)]);
    expect(known).toEqual([[false, 'unknown'], [true, 'hardcore'], [true, 'unknown']]);
  });

  it('takes nothing for an account that has no id', async () => {
    for (const account of [undefined, null, {}, { id: '' }, { id: 7 }, 'x']) {
      await expect(store.know(account)).rejects.toThrow(TypeError);
      await expect(store.change(account, same)).rejects.toThrow(TypeError);
    }
    await expect(store.change(MAIN, 'main')).rejects.toThrow(TypeError);
  });
});

describe('a change of what is known of an account', () => {
  it('goes to a file of its own in market, and is on disk when it is answered', async () => {
    const { file, isSaved } = await store.change(MAIN, settle('main'));
    expect(file).toEqual(market({ periods: [period({ id: 'id1' })], judgedAt: T0 }));
    expect(isSaved).toBe(true);
    expect(await fs.readdir(dir)).toEqual(['market']);
    expect(await names()).toEqual([HASH_FILE]);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));
    expect(Object.keys(await readDoc(HASH_FILE))).toEqual(['version', 'accountId', ...Object.keys(emptyMarket())]);
    expect(store.held(HASH)).toBe(file);
    expect(store.isLoaded(HASH)).toBe(true);
  });

  it('writes the fields of a market file and nothing else of what it is given', async () => {
    const { file } = await store.change(MAIN, (held) => ({ ...settle('main')(held, { newId: () => 'p9' }), version: 9, accountId: 'x', more: [1] }));
    const written = await readDoc(HASH_FILE);
    expect(file.more).toEqual([1]);
    expect(written).toEqual(doc(HASH, market({ periods: [period({ id: 'p9' })], judgedAt: T0 })));
    expect(Object.keys(written)).toEqual(['version', 'accountId', ...Object.keys(emptyMarket())]);
    expect(await newStore().know(MAIN)).toBe(true);

    // The end of the app writes the same.
    clock += MIN;
    await store.change(MAIN, sight(clock));
    expect((await readDoc(HASH_FILE)).judgedAt).toBe(T0);
    expect(store.held(HASH)).toMatchObject({ version: 9, more: [1] });
    store.close();
    const last = JSON.parse(readFileSync(at(HASH_FILE), 'utf8'));
    expect(last).toMatchObject({ version: 1, accountId: HASH, judgedAt: clock });
    expect(Object.keys(last)).toEqual(Object.keys(written));
  });

  it('is read back as it was written', async () => {
    const { file } = await store.change(MAIN, settle('hardcore'));
    const again = newStore();
    expect(await again.know(MAIN)).toBe(true);
    expect(again.held(HASH)).toEqual(file);
    expect(again.marketOf(HASH)).toBe('hardcore');
  });

  it('is handed a maker of new ids, and no clock', async () => {
    const given = vi.fn(same);
    await store.change(MAIN, given);
    expect(given).toHaveBeenCalledTimes(1);
    const [file, help] = given.mock.calls[0];
    expect(file).toEqual(emptyMarket());
    expect(Object.keys(help)).toEqual(['newId']);
    expect([help.newId(), help.newId()]).toEqual(['id1', 'id2']);
  });

  it('writes nothing when the same file comes back', async () => {
    const { file } = await store.change(MAIN, settle('main'));
    vi.mocked(writeJsonAtomic).mockClear();
    told.length = 0;
    expect(await store.change(MAIN, same)).toEqual({ file, isSaved: true });
    expect((await store.change(MAIN, same)).file).toBe(file);
    expect(writeJsonAtomic).not.toHaveBeenCalled();
    expect(told).toEqual([]);
  });

  it('is in memory at once for an account that is known', async () => {
    await store.know(MAIN);
    const first = store.change(MAIN, settle('main'));
    expect(store.marketOf(HASH)).toBe('main');
    const second = store.change(MAIN, answer);
    expect(store.held(HASH).asked).toEqual({ at: T0, answer: 'unsure', doubt: null });
    await Promise.all([first, second]);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, store.held(HASH)));
  });

  it('is written too when it comes while the one before it is being written', async () => {
    const { begun, goOn } = await holdNextWrite();
    const first = store.change(MAIN, settle('main'));
    await begun;
    const second = store.change(MAIN, answer);
    goOn();
    expect([await first, await second].map(({ isSaved }) => isSaved)).toEqual([true, true]);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, store.held(HASH)));
    expect(store.held(HASH).asked).toEqual({ at: T0, answer: 'unsure', doubt: null });
  });

  it('follows the one before it, also for an account that is read first', async () => {
    await put(HASH_FILE, doc(HASH, HARDCORE));
    const results = await Promise.all([store.change(MAIN, answer), store.change(MAIN, sight(T0 + MIN)), store.change(MAIN, settle('main'))]);
    expect(results.map(({ isSaved }) => isSaved)).toEqual([true, true, true]);
    expect(store.held(HASH)).toEqual(market({ periods: [period({ id: 'id1' })], asked: { at: T0, answer: 'unsure', doubt: null }, judgedAt: T0 }));
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, store.held(HASH)));
  });

  it('is a mistake in the code when it gives no file back, and changes nothing', async () => {
    const { file } = await store.change(MAIN, settle('main'));
    const before = await readText(HASH_FILE);
    const none = [() => undefined, () => null, () => 'main', () => [], async () => file];
    // A file on disk can leave out its cuts and the times its clock was wrong. What a change gives back cannot: whoever reads
    // what is held relies on both.
    const parts = [{ records: undefined }, { cuts: 'none' }, { cuts: null }, { cuts: undefined }, { clockOff: null }, { clockOff: undefined }];
    for (const wrong of [...none, ...parts.map((part) => () => ({ ...file, ...part }))]) {
      const error = await store.change(MAIN, wrong).catch((caught) => caught);
      expect(error).toBeInstanceOf(TypeError);
      expect(error.message).toBe('market: a change has to give the file back');
    }
    expect(store.held(HASH)).toBe(file);
    expect(await readText(HASH_FILE)).toBe(before);
  });

  it('changes nothing when it throws', async () => {
    const { file } = await store.change(MAIN, settle('main'));
    await expect(store.change(MAIN, () => { throw new RangeError('refused'); })).rejects.toThrow(RangeError);
    expect(store.held(HASH)).toBe(file);
  });

  it('tells of a new market while the store already answers it, and of nothing else', async () => {
    const seen = [];
    store = newStore({ onChange: (id, what) => seen.push([id, what, store.marketOf(id)]) });
    await store.change(MAIN, settle('main'));
    expect(seen).toEqual([[...TOLD, 'main']]);
    await store.change(MAIN, sight(T0 + MIN));
    await store.change(MAIN, answer);
    await store.change(MAIN, same);
    expect(seen).toHaveLength(1);
    await store.change(MAIN, (file) => ({ ...file, periods: [period({ market: null })] }));
    await store.change(MAIN, settle('hardcore'));
    expect(seen.slice(1)).toEqual([[...TOLD, 'unknown'], [...TOLD, 'hardcore']]);
  });

  it('needs nobody to tell', async () => {
    const quiet = createMarketStore({ dir });
    const before = Date.now();
    const { file, isSaved } = await quiet.change(MAIN, (held, { newId }) => ({ ...held, periods: [period({ id: newId() })] }));
    expect(isSaved).toBe(true);
    expect(file.periods[0].id).toMatch(/^[0-9a-f-]{36}$/);
    // A file that was lost is given the time of this computer.
    await put('7.json', 'garbage');
    await quiet.know(OTHER);
    expect(quiet.held('7').lostAt).toBeGreaterThanOrEqual(before);
  });

  it.each([
    ['fails', () => { throw new Error('no good'); }],
    ['fails later', async () => { throw new Error('no good'); }],
  ])('is written and holds where whoever is told %s', async (_label, onChange) => {
    store = newStore({ onChange });
    const { file, isSaved } = await store.change(MAIN, settle('main'));
    expect(isSaved).toBe(true);
    expect(store.marketOf(HASH)).toBe('main');
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));
    expect(vi.mocked(console.error).mock.calls).toEqual([['A change of market was not passed on:', 'no good']]);
    vi.mocked(console.error).mockClear();
  });

  it('is not made without a folder to keep the files in', () => {
    expect(() => createMarketStore({})).toThrow(TypeError);
    expect(() => createMarketStore({ dir, mayJoin: true })).toThrow(TypeError);
    expect(() => createMarketStore({ dir, onChange: 'x' })).toThrow(TypeError);
  });
});

describe('what is written at once, and what waits', () => {
  const BASE = market({
    periods: [period()],
    save: SAVE,
    names: { 'test main': { last: T0, word: null, apart: false } },
    strangeAt: T0 - DAY,
    judgedAt: T0,
    cuts: [['r2', 'r1']],
    clockOff: [{ after: T0 - DAY, by: T0 - DAY + MIN }, { after: T0 - MIN, by: T0 }],
  });
  const withPeriod = (fields) => (file) => ({ ...file, periods: [{ ...file.periods[0], ...fields }] });
  const withOff = (fields) => (file) => ({ ...file, clockOff: [file.clockOff[0], { ...file.clockOff[1], ...fields }] });
  const withName = (fields) => (file) => ({ ...file, names: { ...file.names, 'test main': { ...file.names['test main'], ...fields } } });
  const about = { side: 'buy', itemId: 4151, price: 2_000_000, total: 1, at: T0 };
  const MOVE = { after: T0, by: T0 + MIN };

  beforeEach(async () => {
    await put(HASH_FILE, doc(HASH, BASE));
    await store.know(MAIN);
    clock += MIN;
  });

  it.each([
    ['a new period', (file) => ({ ...file, periods: [period({ to: MOVE }), period({ id: 'p2', market: null, from: MOVE })] })],
    ['another market', withPeriod({ market: 'hardcore' })],
    ['what a period rests on', withPeriod({ basis: 'player' })],
    ['that the exchange was watched', withPeriod({ watchedAt: T0 + MIN })],
    ['a proof that is earlier than the last', withPeriod({ last: T0 - 1 })],
    ['an event', (file) => ({ ...file, events: [{ id: 'e1', kind: 'correction', span: null, undone: false, was: null }] })],
    ['a word about a record', (file) => ({ ...file, records: { r1: { leftOut: T0, about } } })],
    ['a new name', (file) => ({ ...file, names: { ...file.names, 'new name': { last: T0 + MIN, word: null, apart: false } } })],
    ['a word for a name', withName({ word: T0 + MIN })],
    ['a name that turned out to be another player', withName({ apart: true })],
    ['"This is my own save"', (file) => ({ ...file, claimed: { name: 'test main', at: T0 + MIN, before: null } })],
    ['an answer', answer],
    ['a lost past', (file) => ({ ...file, lostAt: T0 })],
    ['an answer of the hiscores', (file) => ({ ...file, heard: { table: 'main', at: T0 + MIN } })],
    ['that the save was seen', (file) => ({ ...file, isSaveSeen: true })],
    ['that nothing proved the save', (file) => ({ ...file, guess: { before: null } })],
    ['a save with less experience', (file) => ({ ...file, save: { ...file.save, xp: file.save.xp - 1 } })],
    ['a save that is gone', (file) => ({ ...file, save: null })],
    ['a save with less in a skill, whatever it has in all', (file) => ({ ...file, save: { ...file.save, xp: file.save.xp + 500, skills: { attack: 13_034_430 } } })],
    ['a save that knows less of the other one', (file) => ({ ...file, save: { ...file.save, other: 399_999 } })],
    ['a cut', (file) => ({ ...file, cuts: [...file.cuts, ['r3', 'r2']] })],
    ['a cut that is another one', (file) => ({ ...file, cuts: [['r2', 'r0']] })],
    ['a time of a wrong clock', (file) => ({ ...file, clockOff: [...file.clockOff, { after: T0 + MIN, by: T0 + MIN }] })],
    ['a time of a wrong clock that began earlier', withOff({ after: T0 - 2 * MIN })],
    ['a time of a wrong clock that got shorter', withOff({ by: T0 - 1 })],
    ['a time of a wrong clock that is taken back', (file) => ({ ...file, clockOff: file.clockOff.slice(1) })],
    ['a judgement that is earlier than the last', (file) => ({ ...file, judgedAt: T0 - 1 })],
    ['a sight of another save that is taken back', (file) => ({ ...file, strangeAt: 0 })],
    ['a sight of another save that is earlier than the last', (file) => ({ ...file, strangeAt: file.strangeAt - 1 })],
  ])('writes %s at once', async (_label, change) => {
    const { file, isSaved } = await store.change(MAIN, change);
    expect(isSaved).toBe(true);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));
  });

  it('writes the first cut and the first time of a wrong clock at once', async () => {
    const { file } = await store.change(OTHER, (held) => ({ ...held, cuts: [['r2', 'r1']] }));
    expect(await readDoc('7.json')).toEqual(doc('7', file));
    const next = await store.change(OTHER, (held) => ({ ...held, clockOff: [{ after: T0, by: T0 }] }));
    expect(await readDoc('7.json')).toEqual(doc('7', next.file));
    const again = newStore();
    await again.know(OTHER);
    expect(again.held('7')).toStrictEqual(market({ cuts: [['r2', 'r1']], clockOff: [{ after: T0, by: T0 }] }));
  });

  it('writes at once what is there for the first time', async () => {
    const { file } = await store.change(OTHER, (held) => ({ ...held, save: SAVE }));
    expect(await readDoc('7.json')).toEqual(doc('7', file));
    const next = await store.change(OTHER, (held) => ({ ...held, strangeAt: T0 }));
    expect(await readDoc('7.json')).toEqual(doc('7', next.file));
    const last = await store.change(OTHER, (held) => ({ ...held, judgedAt: T0 }));
    expect(await readDoc('7.json')).toEqual(doc('7', last.file));
  });

  it.each([
    ['proof of a period', { periods: [period({ basis: 'player', last: null })] }, (file) => ({ ...file, periods: [{ ...file.periods[0], last: T0 }] })],
    ['time a name wrote its file', { names: { x: { last: null, word: T0, apart: false } } }, (file) => ({ ...file, names: { x: { ...file.names.x, last: T0 } } })],
  ])('writes the first %s at once', async (_label, fields, change) => {
    await store.change(OTHER, (held) => ({ ...held, ...fields }));
    const { file } = await store.change(OTHER, change);
    expect(await readDoc('7.json')).toEqual(doc('7', file));
  });

  it.each([
    ['a later proof', withPeriod({ last: T0 + MIN })],
    ['more experience', (file) => ({ ...file, save: { ...file.save, xp: file.save.xp + 500, day: '2026-12-28', skills: { attack: 13_034_931 } } })],
    ['what the other save has now', (file) => ({ ...file, save: { ...file.save, other: 900_000, otherDay: '2026-12-28' } })],
    ['a later judgement', (file) => ({ ...file, judgedAt: T0 + MIN })],
    ['a name that wrote its file again', withName({ last: T0 + MIN })],
    ['a newer sight of another save', (file) => ({ ...file, strangeAt: T0 + MIN })],
    ['a clock that is wrong for longer', withOff({ by: T0 + MIN })],
    ['all of these together', (file) => sight(T0 + MIN)(withName({ last: T0 + MIN })(withOff({ by: T0 + MIN })({ ...file, strangeAt: T0 + MIN })))],
  ])('lets %s wait, and has it in memory all the same', async (_label, change) => {
    const before = await readText(HASH_FILE);
    const { file, isSaved } = await store.change(MAIN, change);
    // Nothing of it has to be on disk yet.
    expect(isSaved).toBe(true);
    expect(file).not.toEqual(BASE);
    expect(store.held(HASH)).toBe(file);
    expect(await readText(HASH_FILE)).toBe(before);
    expect(await names()).toEqual([HASH_FILE]);
  });

  it('writes what waited ten minutes after the last write, and not before', async () => {
    const first = await readText(HASH_FILE);
    clock = T0 + 10 * MIN - 1;
    await store.change(MAIN, sight(clock));
    expect(await readText(HASH_FILE)).toBe(first);

    clock = T0 + 10 * MIN;
    const { file } = await store.change(MAIN, sight(clock));
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));

    // From that write on it is ten minutes again.
    clock += 10 * MIN - 1;
    await store.change(MAIN, sight(clock));
    expect((await readDoc(HASH_FILE)).judgedAt).toBe(T0 + 10 * MIN);
    clock += 1;
    await store.change(MAIN, sight(clock));
    expect((await readDoc(HASH_FILE)).judgedAt).toBe(clock);
  });

  // No clock wakes the store: ten minutes alone write nothing.
  it('writes what waited with a look after those ten minutes too, and not by itself', async () => {
    const { file } = await store.change(MAIN, sight(clock));
    clock = T0 + 10 * MIN;
    expect((await readDoc(HASH_FILE)).judgedAt).toBe(T0);
    await store.know(MAIN);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));
  });

  it('writes what waited together with the next thing that is new', async () => {
    await store.change(MAIN, sight(clock));
    const { file } = await store.change(MAIN, answer);
    expect(file.judgedAt).toBe(clock);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));
  });

  it('does not wait for a day because the clock was set back', async () => {
    clock = T0 - DAY;
    const { file } = await store.change(MAIN, withName({ last: T0 + MIN }));
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));
  });
});

describe('the end of the app', () => {
  it('writes what still waits, at once and without being waited for', async () => {
    await store.change(MAIN, settle('main'));
    await store.change(OTHER, settle('hardcore'));
    clock += MIN;
    const { file } = await store.change(MAIN, sight(clock));
    expect((await readDoc(HASH_FILE)).judgedAt).toBe(T0);
    const other = statSync(at('7.json')).mtimeMs;

    store.close();
    expect(JSON.parse(readFileSync(at(HASH_FILE), 'utf8'))).toEqual(doc(HASH, file));
    // No file but those that were there, and the one nothing waited for was not touched.
    expect(await names()).toEqual([HASH_FILE, '7.json']);
    expect(statSync(at('7.json')).mtimeMs).toBe(other);
    expect(await newStore().know(MAIN)).toBe(true);
  });

  it('can come twice', async () => {
    await store.change(MAIN, settle('main'));
    store.close();
    expect(() => store.close()).not.toThrow();
    expect(await names()).toEqual([HASH_FILE]);
  });

  it('lets nothing wait that comes after it', async () => {
    await store.change(MAIN, settle('main'));
    store.close();
    clock += MIN;
    // The app may be gone before anything that is waited for comes back.
    const answer = store.change(MAIN, sight(clock));
    expect(JSON.parse(readFileSync(at(HASH_FILE), 'utf8')).judgedAt).toBe(clock);
    const { file, isSaved } = await answer;
    expect(isSaved).toBe(true);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));
    expect(await names()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
  });

  it('has the last word over a write that was on its way', async () => {
    await store.know(MAIN);
    const { begun, goOn } = await holdNextWrite();

    const first = store.change(MAIN, settle('main'));
    await begun;
    const second = store.change(MAIN, answer);
    store.close();
    const ended = readFileSync(at(HASH_FILE), 'utf8');
    expect(JSON.parse(ended)).toEqual(doc(HASH, store.held(HASH)));

    // The older write comes through now. When its change is answered, the file says again what the end wrote.
    goOn();
    expect((await first).isSaved).toBe(true);
    expect(readFileSync(at(HASH_FILE), 'utf8')).toBe(ended);
    expect((await second).isSaved).toBe(true);
    expect(await readText(HASH_FILE)).toBe(ended);
  });

  it('writes what a full disk kept out before', async () => {
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));
    const { file, isSaved } = await store.change(MAIN, settle('main'));
    expect(isSaved).toBe(false);
    store.close();
    expect(JSON.parse(readFileSync(at(HASH_FILE), 'utf8'))).toEqual(doc(HASH, file));
  });

  // The copy beside the file is from before what the disk kept out. Read in the place of the file it would bring that back.
  it('writes it to the copy beside the file too', async () => {
    await store.change(MAIN, settle('main'));
    await store.change(MAIN, answer);
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));
    const { file } = await store.change(MAIN, settle('hardcore'));
    store.close();
    for (const name of [HASH_FILE, `${HASH_FILE}.bak`]) expect(JSON.parse(readFileSync(at(name), 'utf8')), name).toEqual(doc(HASH, file));
    expect(await names()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
  });

  it('leaves the copy beside the file alone where only what grew had to wait', async () => {
    await store.change(MAIN, settle('main'));
    await store.change(MAIN, answer);
    const copy = await readText(`${HASH_FILE}.bak`);
    clock += MIN;
    await store.change(MAIN, sight(clock));
    store.close();
    expect((await readDoc(HASH_FILE)).judgedAt).toBe(clock);
    expect(await readText(`${HASH_FILE}.bak`)).toBe(copy);
  });
});

describe('an end of the app at which nothing can be written', () => {
  it('breaks nothing, and says so once with the code of the error alone', async () => {
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));
    await store.change(MAIN, settle('main'));
    await store.change(OTHER, settle('hardcore'));
    // A file stands where the folder of the market files has to be.
    await fs.writeFile(path.join(dir, 'market'), 'in the way');

    expect(() => store.close()).not.toThrow();
    const said = vi.mocked(console.error).mock.calls;
    expect(said).toHaveLength(1);
    expect(said[0]).toEqual(['What is known of a market could not be written at the end:', expect.stringMatching(/^E[A-Z]+$/)]);
    expect(store.marketOf(HASH)).toBe('main');
    expect(await fs.readFile(path.join(dir, 'market'), 'utf8')).toBe('in the way');
    vi.mocked(console.error).mockClear();
  });
});

describe('a market file that cannot be written', () => {
  it('holds what was concluded for this run, and is written with the next change', async () => {
    vi.mocked(writeJsonAtomic).mockRejectedValueOnce(fsError('ENOSPC'));
    const { file, isSaved } = await store.change(MAIN, settle('main'));
    expect(isSaved).toBe(false);
    // Prices must not vanish because a disk is full.
    expect(store.marketOf(HASH)).toBe('main');
    expect(store.held(HASH)).toBe(file);
    expect(told).toEqual([TOLD]);
    expect(await names()).toEqual([]);

    // The next one only grew, and would wait by itself.
    clock += MIN;
    const next = await store.change(MAIN, sight(clock));
    expect(next.isSaved).toBe(true);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, next.file));
    expect(told).toEqual([TOLD]);
  });

  it('is tried again by a change that changes nothing', async () => {
    await store.change(MAIN, settle('main'));
    const before = await readText(HASH_FILE);
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('EIO'));
    const { file, isSaved } = await store.change(MAIN, answer);
    expect(isSaved).toBe(false);
    expect((await store.change(MAIN, same)).isSaved).toBe(false);
    expect(await readText(HASH_FILE)).toBe(before);

    vi.mocked(writeJsonAtomic).mockReset();
    expect(await store.change(MAIN, same)).toEqual({ file, isSaved: true });
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));
  });

  it('names neither the account nor a folder in what it answers', async () => {
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));
    const result = await store.change(MAIN, settle('main'));
    expect(JSON.stringify(result)).not.toMatch(new RegExp(`${HASH}|gearscape-market-|simulated`));
  });
});

describe('a market file that is there and cannot be read', () => {
  it('is not written over, and is tried again', async () => {
    const text = JSON.stringify(doc(HASH, HARDCORE));
    await put(HASH_FILE, text);
    const read = vi.spyOn(fs, 'readFile').mockRejectedValue(fsError('EBUSY'));

    expect(await store.know(MAIN)).toBe(false);
    expect(store.isLoaded(HASH)).toBe(false);
    expect(store.marketOf(HASH)).toBe('unknown');
    const error = await store.change(MAIN, settle('main')).catch((caught) => caught);
    expect(error.code).toBe('EBUSY');
    expect(error).not.toHaveProperty('path');
    expect(`${error.message}\n${error.stack}`).not.toMatch(new RegExp(`${HASH}|gearscape-market-|simulated`));
    // Nothing was concluded of it, so nothing waits to be written either.
    expect(store.marketOf(HASH)).toBe('unknown');
    expect(told).toEqual([]);
    expect(await names()).toEqual([HASH_FILE]);
    expect(readFileSync(at(HASH_FILE), 'utf8')).toBe(text);

    read.mockRestore();
    expect(await store.know(MAIN)).toBe(true);
    expect(store.marketOf(HASH)).toBe('hardcore');
    expect(store.held(HASH)).toEqual(HARDCORE);
  });

  it('is not written over at the end of the app either', async () => {
    const text = JSON.stringify(doc(HASH, HARDCORE));
    await put(HASH_FILE, text);
    vi.spyOn(fs, 'readFile').mockRejectedValue(fsError('EBUSY'));
    await store.load([MAIN]);
    await store.change(MAIN, settle('main')).catch(() => {});
    store.close();
    expect(readFileSync(at(HASH_FILE), 'utf8')).toBe(text);
  });

  it('is read by the next change once it can be', async () => {
    await put(HASH_FILE, doc(HASH, HARDCORE));
    const read = vi.spyOn(fs, 'readFile').mockRejectedValue(fsError('EBUSY'));
    await store.load([MAIN]);
    read.mockRestore();
    const { file } = await store.change(MAIN, answer);
    expect(file).toEqual(market({ ...HARDCORE, asked: { at: T0, answer: 'unsure', doubt: null } }));
    expect(told).toEqual([TOLD]);
  });

  // Whoever asked at the start was told that nothing is known, and goes on with that until he is told otherwise.
  it.each([
    ['tells once that its market is known now', HARDCORE, 'hardcore', [TOLD]],
    ['tells nobody of a file that says no market either', market({ strangeAt: T0 }), 'unknown', []],
  ])('%s', async (_label, content, marketOf, expected) => {
    await put(HASH_FILE, doc(HASH, content));
    const seen = [];
    store = newStore({ onChange: (id, what) => seen.push([id, what, store.marketOf(id)]) });
    const read = vi.spyOn(fs, 'readFile').mockRejectedValue(fsError('EBUSY'));
    await store.load([MAIN]);
    await store.know(MAIN);
    expect(seen).toEqual([]);
    read.mockRestore();
    await store.know(MAIN);
    await store.know(MAIN);
    expect(seen).toEqual(expected.map((news) => [...news, marketOf]));
  });
});

describe('a market file of a newer version', () => {
  it('says nothing here, and is never written over', async () => {
    const text = JSON.stringify({ ...doc(HASH, SETTLED, 2), more: { new: true } });
    await put(HASH_FILE, text);
    expect(await store.know(MAIN)).toBe(false);
    expect(store.isLoaded(HASH)).toBe(false);
    expect(store.marketOf(HASH)).toBe('unknown');
    expect(store.held(HASH)).toEqual(emptyMarket());
    await expect(store.change(MAIN, settle('hardcore'))).rejects.toMatchObject({ code: 'newer-file' });
    expect(store.marketOf(HASH)).toBe('unknown');
    expect(await store.know(MAIN)).toBe(false);
    store.close();
    expect(told).toEqual([]);
    expect(await names()).toEqual([HASH_FILE]);
    expect(await readText(HASH_FILE)).toBe(text);
  });
});

describe('a damaged market file', () => {
  it('is not lost where the copy beside it is good', async () => {
    await put(HASH_FILE, TORN);
    await put(`${HASH_FILE}.bak`, doc(HASH, SETTLED));
    expect(await store.know(MAIN)).toBe(true);
    expect(store.marketOf(HASH)).toBe('main');
    expect(store.held(HASH)).toEqual(SETTLED);
    expect(await names()).toEqual([ASIDE, `${HASH_FILE}.bak`].sort());
    expect(await readText(ASIDE)).toBe(TORN);
  });

  it.each([
    ['there is no copy of it', null],
    ['the copy beside it is damaged too', 'garbage'],
  ])('is a lost one where %s: that is noted with its time, and written at once', async (_label, copy) => {
    await put(HASH_FILE, TORN);
    if (copy !== null) await put(`${HASH_FILE}.bak`, copy);
    clock = T0 + MIN;
    expect(await store.know(MAIN)).toBe(true);
    expect(store.marketOf(HASH)).toBe('unknown');
    expect(store.held(HASH)).toEqual(market({ lostAt: T0 + MIN }));
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, market({ lostAt: T0 + MIN })));
    // What was damaged is still there, under another name.
    expect(await readText(`${HASH}.damaged-${T0 + MIN}.json`)).toBe(TORN);
    expect(told).toEqual([]);

    // The time stays the one of the loss.
    clock += DAY;
    await store.know(MAIN);
    expect(store.held(HASH).lostAt).toBe(T0 + MIN);
    const again = newStore();
    await again.know(MAIN);
    expect(again.held(HASH).lostAt).toBe(T0 + MIN);
  });

  it('is a lost one too where only a damaged copy was left of it', async () => {
    await put(`${HASH_FILE}.bak`, 'garbage');
    await store.know(MAIN);
    expect(store.held(HASH).lostAt).toBe(T0);
  });

  it('is noted for the file under a name too, though the account is asked for by its number', async () => {
    await put(NAMED_FILE, 'garbage');
    expect(await store.know(MAIN)).toBe(true);
    expect(store.held(NAMED.id).lostAt).toBe(T0);
    expect(store.held(HASH).lostAt).toBeNull();
    expect(await names()).toEqual([`rsn_test_main.damaged-${T0}.json`, NAMED_FILE]);
    expect(await readDoc(NAMED_FILE)).toEqual(doc(NAMED.id, market({ lostAt: T0 })));
  });

  it('is noted as lost for the run where that cannot be written, and written with the next change', async () => {
    await put(HASH_FILE, 'garbage');
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));
    expect(await store.know(MAIN)).toBe(true);
    expect(store.held(HASH).lostAt).toBe(T0);
    expect(await names()).toEqual([ASIDE]);
    expect((await store.change(MAIN, same)).isSaved).toBe(false);

    vi.mocked(writeJsonAtomic).mockReset();
    clock += DAY;
    expect((await store.change(MAIN, same)).isSaved).toBe(true);
    expect((await readDoc(HASH_FILE)).lostAt).toBe(T0);
  });

  // The file is set aside first and the loss noted afterwards. Without that note the next sight would say its market of all
  // the past, which the lost file may have said otherwise.
  it.each([
    ['the app died', async () => {}],
    ['the end of the app could not write it either', async () => {
      await fs.mkdir(at(HASH_FILE)); // in the way of the file
      store.close();
      await fs.rmdir(at(HASH_FILE));
      expect(vi.mocked(console.error)).toHaveBeenCalledTimes(1);
      vi.mocked(console.error).mockClear();
    }],
  ])('is still a lost one at the next start where %s before that could be noted', async (_label, end) => {
    await put(HASH_FILE, TORN);
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));
    await store.load([MAIN]);
    expect(store.held(HASH).lostAt).toBe(T0);
    await end();
    expect(await names()).toEqual([ASIDE]);

    vi.mocked(writeJsonAtomic).mockReset();
    clock += DAY;
    const again = newStore();
    await again.load([MAIN]);
    expect(again.held(HASH)).toEqual(market({ lostAt: clock }));
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, market({ lostAt: clock })));
    // It is on disk now, and the time stays that one.
    clock += DAY;
    const last = newStore();
    await last.load([MAIN]);
    expect(last.held(HASH).lostAt).toBe(clock - DAY);
  });

  // The copy beside a file is one write older with the other files of an account. Here that write can be a correction.
  it('brings nothing back that the last write corrected, where the copy beside it is read', async () => {
    await store.change(MAIN, settle('main'));
    const { file } = await store.change(MAIN, settle('hardcore'));
    await put(HASH_FILE, TORN);
    const again = newStore();
    await again.load([MAIN]);
    expect(again.marketOf(HASH)).toBe('hardcore');
    expect(again.held(HASH)).toEqual(file);
  });

  // The time of an earlier loss closes the past. Without it the next sight would open it again.
  it('has lost its past again where the time of a loss in it cannot be read', async () => {
    const text = JSON.stringify(doc(HASH, market({ judgedAt: T0, lostAt: 'x' })));
    await put(HASH_FILE, text);
    clock = T0 + MIN;
    await store.know(MAIN);
    expect(store.held(HASH)).toEqual(market({ judgedAt: T0, lostAt: T0 + MIN }));
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, store.held(HASH)));
    expect(await readText(`${HASH}.damaged-${T0 + MIN}.json`)).toBe(text);
  });

  it('is kept whole where only a part of it was understood, before it is written over', async () => {
    const text = JSON.stringify(doc(HASH, { ...SETTLED, events: [{ id: 'half' }] }));
    await put(HASH_FILE, text);
    await store.know(MAIN);
    expect(store.marketOf(HASH)).toBe('main');
    expect(store.held(HASH).lostAt).toBeNull();
    expect(await names()).toEqual([HASH_FILE]);
    await store.change(MAIN, answer);
    expect(await readText(ASIDE)).toBe(text);
  });

  // Without its period the file says nothing of where the character played, and nothing of having said it. The next sight
  // would open the first period into all of the past, and that may have been spent in the other market.
  it.each([
    ['its only period', [{ ...period({ market: 'hardcore' }), life: 'x' }], []],
    ['the last of its periods', [period({ market: 'hardcore', to: SPAN }), { id: 'p2' }], [period({ market: 'hardcore', to: SPAN })]],
  ])('has lost a part of its past where %s cannot be read, and says so at once', async (_label, periods, left) => {
    const text = JSON.stringify(doc(HASH, { ...SETTLED, periods }));
    await put(HASH_FILE, text);
    clock = T0 + MIN;
    expect(await store.know(MAIN)).toBe(true);
    expect(store.marketOf(HASH)).toBe('unknown');
    expect(store.held(HASH)).toEqual(market({ periods: left, judgedAt: T0, lostAt: T0 + MIN }));
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, store.held(HASH)));
    expect(await readText(`${HASH}.damaged-${T0 + MIN}.json`)).toBe(text);

    clock += DAY;
    const again = newStore();
    await again.know(MAIN);
    expect(again.held(HASH).lostAt).toBe(T0 + MIN);
  });

  // The end of the app makes no copies, so nothing may be left for it to write over such a file.
  it('lets nothing wait where only a part of it was understood', async () => {
    const text = JSON.stringify(doc(HASH, { ...SETTLED, events: [{ id: 'half' }] }));
    await put(HASH_FILE, text);
    await store.know(MAIN);
    clock += MIN;
    const { file } = await store.change(MAIN, sight(clock));
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));
    expect(await readText(`${HASH}.damaged-${clock}.json`)).toBe(text);

    // From then on it is a file like any other.
    clock += MIN;
    await store.change(MAIN, sight(clock));
    expect((await readDoc(HASH_FILE)).judgedAt).toBe(clock - MIN);
    store.close();
    expect(JSON.parse(readFileSync(at(HASH_FILE), 'utf8')).judgedAt).toBe(clock);
  });

  it('is not written over at the end of the app where no copy of it could be kept', async () => {
    const text = JSON.stringify(doc(HASH, { ...SETTLED, events: [{ id: 'half' }] }));
    await put(HASH_FILE, text);
    await store.know(MAIN);
    const copying = vi.spyOn(fs, 'copyFile').mockRejectedValue(fsError('ENOSPC'));
    expect((await store.change(MAIN, answer)).isSaved).toBe(false);
    store.close();
    expect(await readText(HASH_FILE)).toBe(text);
    expect(await names()).toEqual([HASH_FILE]);
    expect(copying).toHaveBeenCalled();
    // What was concluded in this run is gone with it, and somebody has to say so.
    expect(vi.mocked(console.error).mock.calls).toEqual([['What is known of a market could not be written at the end:', 'no-copy']]);
    vi.mocked(console.error).mockClear();
  });
});

describe('an account that was known by its name first', () => {
  const NOTED = market({ ...SETTLED, names: { 'test main': { last: T0, word: null, apart: false } } });
  const WORD = { leftOut: T0, about: { side: 'buy', itemId: 4151, price: 2_000_000, total: 1, at: T0 } };
  const bytes = async () => Object.fromEntries(await Promise.all((await names()).map(async (name) => [name, await readText(name)])));

  it('takes in what stood under its name, where it may', async () => {
    const mayJoin = vi.fn(() => true);
    store = newStore({ mayJoin });
    await put(NAMED_FILE, doc(NAMED.id, NOTED));

    vi.mocked(writeJsonAtomic).mockClear();
    expect(await store.know(MAIN)).toBe(true);
    expect(mayJoin).toHaveBeenCalledWith(HASH, NAMED.id);
    expect(store.marketOf(HASH)).toBe('main');
    expect(store.held(HASH)).toEqual(NOTED);
    expect(told).toEqual([TOLD]);
    // The file and the copy beside it, once each: what the fold wrote is not written again.
    expect(writeJsonAtomic).toHaveBeenCalledTimes(2);
    expect(await names()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, NOTED));
    // Nothing stands under the name any more.
    expect(store.marketOf(NAMED.id)).toBe('unknown');
    expect(await newStore().know(NAMED)).toBe(true);
    expect((await names()).filter((name) => name.startsWith('rsn_'))).toEqual([]);
  });

  it('leaves both files as they are, byte for byte, where it may not', async () => {
    const mayJoin = vi.fn(() => false);
    store = newStore({ mayJoin });
    await put(HASH_FILE, doc(HASH, market({ strangeAt: T0 })));
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    const before = await bytes();

    await store.load([MAIN]);
    await store.change(MAIN, same);
    expect(mayJoin).toHaveBeenCalledWith(HASH, NAMED.id);
    expect(store.marketOf(HASH)).toBe('unknown');
    // The one under the name is known as an account of its own.
    expect(store.marketOf(NAMED.id)).toBe('main');
    expect(await bytes()).toEqual(before);
    expect(told).toEqual([]);
  });

  it('joins nothing unless it is told that it may', async () => {
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    const before = await bytes();
    await store.know(MAIN);
    await store.change(MAIN, answer);
    expect(store.marketOf(HASH)).toBe('unknown');
    expect((await bytes())[NAMED_FILE]).toBe(before[NAMED_FILE]);
  });

  it('takes anything but a plain yes for a no', async () => {
    for (const said of [async () => true, () => 'yes', () => 1, () => undefined]) {
      store = newStore({ mayJoin: said });
      await put(NAMED_FILE, doc(NAMED.id, NOTED));
      const before = await bytes();
      await store.know(MAIN);
      expect(store.marketOf(HASH)).toBe('unknown');
      expect(await bytes()).toEqual(before);
    }
  });

  it('never joins two that contradict each other, whoever says that they may', async () => {
    store = newStore({ mayJoin: () => true });
    await put(HASH_FILE, doc(HASH, HARDCORE));
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    const before = await bytes();
    await store.know(MAIN);
    await store.change(MAIN, same);
    expect(store.marketOf(HASH)).toBe('hardcore');
    expect(store.marketOf(NAMED.id)).toBe('main');
    expect(await bytes()).toEqual(before);
  });

  it('is joined at the first use after the answer became yes', async () => {
    let may = false;
    store = newStore({ mayJoin: () => may });
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    await store.know(MAIN);
    await store.change(MAIN, same);
    expect(store.marketOf(HASH)).toBe('unknown');

    may = true;
    const { file, isSaved } = await store.change(MAIN, same);
    expect(file).toEqual(NOTED);
    expect(isSaved).toBe(true);
    expect(store.marketOf(HASH)).toBe('main');
    expect(told).toEqual([TOLD]);
    expect(await names()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
  });

  it('is one with what stood under its name for this run, also where the disk says no', async () => {
    store = newStore({ mayJoin: () => true });
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    const before = await bytes();
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));

    // Nothing of it is on disk, and whoever changes the account is told so, though the change itself was none.
    expect(await store.change(MAIN, same)).toEqual({ file: NOTED, isSaved: false });
    expect(store.marketOf(HASH)).toBe('main');
    expect(told).toEqual([TOLD]);
    expect(await bytes()).toEqual(before);
    expect(await store.know(MAIN)).toBe(true);
    expect(await store.change(MAIN, same)).toEqual({ file: NOTED, isSaved: false });
    expect(store.marketOf(NAMED.id)).toBe('main');

    vi.mocked(writeJsonAtomic).mockReset();
    expect(await store.change(MAIN, same)).toEqual({ file: NOTED, isSaved: true });
    expect(await names()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, NOTED));
    expect(store.marketOf(NAMED.id)).toBe('unknown');
    expect(told).toEqual([TOLD]);
  });

  it('stays two files where the answer became no before the disk could follow', async () => {
    let may = true;
    store = newStore({ mayJoin: () => may });
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    const before = await bytes();
    vi.mocked(writeJsonAtomic).mockRejectedValueOnce(fsError('ENOSPC'));
    await store.know(MAIN);

    may = false;
    await store.change(MAIN, same);
    expect(store.held(NAMED.id)).toEqual(NOTED);
    expect((await bytes())[NAMED_FILE]).toBe(before[NAMED_FILE]);
    // And two in memory: the account has nothing of the other one any more, on disk neither.
    expect(store.marketOf(HASH)).toBe('unknown');
    expect(store.held(HASH)).toEqual(emptyMarket());
    expect(await bytes()).toEqual(before);
    expect(told).toEqual([TOLD, TOLD]);

    // A yes that comes back is a yes like the first one, also where the disk still says no.
    may = true;
    vi.mocked(writeJsonAtomic).mockRejectedValueOnce(fsError('ENOSPC'));
    expect(await store.change(MAIN, same)).toEqual({ file: NOTED, isSaved: false });
    expect(await store.change(MAIN, same)).toEqual({ file: NOTED, isSaved: true });
    expect(await names()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);

    // From here on the two are one, whatever is answered.
    may = false;
    expect((await store.change(MAIN, same)).file).toEqual(NOTED);
  });

  it('is alone again too where more came under its name before the answer became no', async () => {
    let may = true;
    store = newStore({ mayJoin: () => may });
    await put(HASH_FILE, doc(HASH, market({ strangeAt: T0 })));
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));
    await store.know(MAIN);
    await store.change(NAMED, (file) => ({ ...file, records: { r1: WORD } }));
    expect((await store.change(MAIN, same)).file).toEqual(market({ ...NOTED, strangeAt: T0, records: { r1: WORD } }));
    may = false;
    expect((await store.change(MAIN, same)).file).toEqual(market({ strangeAt: T0 }));
  });

  // What is its own cannot be told from the rest any more, and nothing that the player said may go with it.
  it('keeps what it took in where more was noted of the account before the answer became no', async () => {
    let may = true;
    store = newStore({ mayJoin: () => may });
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));
    await store.know(MAIN);
    const { file } = await store.change(MAIN, answer);
    may = false;
    expect((await store.change(MAIN, same)).file).toBe(file);
    expect(file).toEqual(answer(NOTED));
  });

  // Whole, that file would have kept the two apart, or not. Nobody knows what it said of the time before.
  it('stays two where the file under its name was lost and its own says a market of that time', async () => {
    store = newStore({ mayJoin: () => true });
    await put(HASH_FILE, doc(HASH, SETTLED));
    await put(NAMED_FILE, 'garbage');
    await store.know(MAIN);
    await store.change(MAIN, same);
    expect(store.held(HASH)).toEqual(SETTLED);
    expect(store.held(NAMED.id)).toEqual(market({ lostAt: T0 }));
    expect(await readDoc(NAMED_FILE)).toEqual(doc(NAMED.id, market({ lostAt: T0 })));
    expect(await names()).toEqual([HASH_FILE, `rsn_test_main.damaged-${T0}.json`, NAMED_FILE]);

    // The player said it for that one too: now the two are one.
    await store.change(NAMED, (file, { newId }) => ({ ...settle('main')(file, { newId }), lostAt: null }));
    await store.change(MAIN, same);
    expect((await names()).filter((name) => name.startsWith('rsn_'))).toEqual([]);
    expect(store.held(HASH)).toEqual(SETTLED);
  });

  it('is one with a file that was lost where its own begins after that', async () => {
    store = newStore({ mayJoin: () => true });
    const own = market({ periods: [period({ from: { after: T0, by: T0 + MIN } })] });
    await put(HASH_FILE, doc(HASH, own));
    await put(NAMED_FILE, 'garbage');
    await store.know(MAIN);
    expect(store.held(HASH)).toEqual(own);
    expect(store.held(NAMED.id)).toEqual(emptyMarket());
    expect((await names()).filter((name) => name.startsWith('rsn_'))).toEqual([]);
  });

  // The file under the name is gone after the join, and what was set aside of it must not look like a new loss.
  it('says of a loss under its name once when it was, and not again at every start', async () => {
    store = newStore({ mayJoin: () => true });
    await put(NAMED_FILE, 'garbage');
    await store.know(MAIN);
    expect(store.held(HASH)).toEqual(market({ lostAt: T0 }));
    expect(await names()).toEqual([ASIDE, HASH_FILE, `${HASH_FILE}.bak`].sort());

    clock += DAY;
    const again = newStore({ mayJoin: () => true });
    await again.load([MAIN]);
    expect(again.held(HASH)).toEqual(market({ lostAt: T0 }));
    expect(again.held(NAMED.id)).toEqual(emptyMarket());
  });

  // The fold goes by the files, and a file that was lost says nothing before the loss is noted in it. One write more or less
  // would then decide whether the market under the name is that of all the past.
  it('waits with it until the loss of its own file is on disk', async () => {
    store = newStore({ mayJoin: () => true });
    await put(HASH_FILE, 'garbage');
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    const { writeJsonAtomic: write } = await vi.importActual('../../../src/main/jsonFile.js');
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));
    await store.know(MAIN);
    expect(store.held(HASH)).toEqual(market({ lostAt: T0 }));
    // The disk takes one write and no more, and the app dies.
    vi.mocked(writeJsonAtomic).mockImplementationOnce(write);
    await store.change(MAIN, same);
    vi.mocked(writeJsonAtomic).mockReset();

    clock += DAY;
    const again = newStore({ mayJoin: () => true });
    await again.know(MAIN);
    expect(again.marketOf(HASH)).toBe('unknown');
    expect(again.held(HASH)).toEqual(market({ ...NOTED, periods: [], lostAt: T0 }));
    expect((await names()).filter((name) => name.startsWith('rsn_'))).toEqual([]);
  });

  it('waits with it until the loss of the file under its name is on disk', async () => {
    store = newStore({ mayJoin: () => true });
    await put(HASH_FILE, doc(HASH, market({ strangeAt: T0 })));
    await put(NAMED_FILE, 'garbage');
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));
    await store.know(MAIN);
    await store.change(MAIN, same);
    expect([HASH, NAMED.id].map((id) => store.held(id).lostAt)).toEqual([null, T0]);

    // It is tried again whenever the account is used, and then the two are one.
    vi.mocked(writeJsonAtomic).mockReset();
    await store.change(MAIN, same);
    await store.change(MAIN, same);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, market({ strangeAt: T0, lostAt: T0 })));
    expect((await names()).filter((name) => name.startsWith('rsn_'))).toEqual([]);
  });

  it('keeps what waited in memory when the file under its name is taken in', async () => {
    let may = false;
    store = newStore({ mayJoin: () => may });
    await put(HASH_FILE, doc(HASH, SETTLED));
    await store.know(MAIN);
    await store.change(NAMED, (file) => ({ ...file, names: { 'test main': { last: T0, word: null, apart: false } }, strangeAt: T0 - DAY }));
    clock += MIN;
    const waiting = await store.change(MAIN, sight(clock));
    expect((await readDoc(HASH_FILE)).judgedAt).toBe(T0);

    may = true;
    const { file, isSaved } = await store.change(MAIN, same);
    expect(file).toEqual({ ...waiting.file, names: { 'test main': { last: T0, word: null, apart: false } }, strangeAt: T0 - DAY });
    expect(isSaved).toBe(true);
    expect(store.held(HASH)).toBe(file);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));
    expect(await names()).toEqual([HASH_FILE, `${HASH_FILE}.bak`]);
  });

  // The files of the disk are older than memory where a write failed. What they still say must not come back with the join.
  it('brings back nothing that was taken back while the disk was full', async () => {
    let may = false;
    store = newStore({ mayJoin: () => may });
    await put(HASH_FILE, doc(HASH, market({ records: { r1: WORD, r2: WORD } })));
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    await store.know(MAIN);
    vi.mocked(writeJsonAtomic).mockRejectedValueOnce(fsError('ENOSPC'));
    expect((await store.change(MAIN, (file) => ({ ...file, records: { r2: WORD } }))).isSaved).toBe(false);

    may = true;
    const { file, isSaved } = await store.change(MAIN, same);
    expect(isSaved).toBe(true);
    expect(file).toEqual(market({ ...NOTED, records: { r2: WORD } }));
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));
    // The files followed, so the two are one, whatever is answered from here on.
    may = false;
    expect((await store.change(MAIN, same)).file).toBe(file);
  });

  it('brings back nothing from under its name that was taken back while the two files could not be joined', async () => {
    store = newStore({ mayJoin: () => true });
    await put(NAMED_FILE, doc(NAMED.id, market({ ...NOTED, names: { 'test main': { last: T0, word: T0, apart: false } } })));
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('ENOSPC'));
    await store.know(MAIN);
    expect(store.held(HASH).names['test main'].word).toBe(T0);
    const { file } = await store.change(MAIN, (held) => ({ ...held, names: NOTED.names }));
    expect(file.names['test main'].word).toBeNull();
    expect((await store.change(MAIN, same)).file).toBe(file);

    vi.mocked(writeJsonAtomic).mockReset();
    expect(await store.change(MAIN, same)).toEqual({ file, isSaved: true });
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));
  });

  // Everybody else who asks whether the two may be joined can go by both files only while both are known.
  it('leaves the name known, as one under which nothing stands', async () => {
    store = newStore({ mayJoin: () => true });
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    await store.know(MAIN);
    expect(store.isLoaded(NAMED.id)).toBe(true);
    expect(store.held(NAMED.id)).toEqual(emptyMarket());

    // Somebody else can be noted under the name from here on.
    const { file, isSaved } = await store.change(NAMED, answer);
    expect(file).toEqual(answer(emptyMarket()));
    expect(isSaved).toBe(true);
    expect(await readDoc(NAMED_FILE)).toEqual(doc(NAMED.id, file));
  });

  it('loses nothing that is noted under the name while the two files become one', async () => {
    let may = false;
    store = newStore({ mayJoin: () => may });
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    await store.know(MAIN);
    may = true;
    const { begun, goOn } = await holdNextWrite();

    const joining = store.change(MAIN, same);
    await begun;
    const noting = store.change(NAMED, (file) => ({ ...file, records: { r1: WORD } }));
    goOn();
    await joining;
    // It is in the file of the account, and whoever noted it under the name is not told that it is in the file of the name.
    expect((await noting).isSaved).toBe(false);
    expect(store.held(HASH)).toEqual(market({ ...NOTED, records: { r1: WORD } }));
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, store.held(HASH)));
    // And it does not stand under the name once more.
    expect((await names()).filter((name) => name.startsWith('rsn_'))).toEqual([]);
  });

  it('writes what waits at the end of the app also where a file that was partly understood was joined', async () => {
    store = newStore({ mayJoin: () => true });
    await put(HASH_FILE, doc(HASH, { ...market(), events: [{ id: 'half' }] }));
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    await store.know(MAIN);
    clock += MIN;
    await store.change(MAIN, sight(clock));
    expect((await readDoc(HASH_FILE)).judgedAt).toBe(T0);
    store.close();
    expect(JSON.parse(readFileSync(at(HASH_FILE), 'utf8')).judgedAt).toBe(clock);
  });

  it('is not joined while the file under its name cannot be read', async () => {
    store = newStore({ mayJoin: () => true });
    await put(HASH_FILE, doc(HASH, market({ strangeAt: T0 })));
    await put(NAMED_FILE, doc(NAMED.id, NOTED));
    const { readFile } = fs;
    const read = vi.spyOn(fs, 'readFile').mockImplementation(async (file, ...rest) => {
      if (String(file).includes('rsn_')) throw fsError('EBUSY');
      return readFile(file, ...rest);
    });
    expect(await store.know(MAIN)).toBe(true);
    expect(store.isLoaded(NAMED.id)).toBe(false);
    expect(store.held(HASH)).toEqual(market({ strangeAt: T0 }));
    // The account goes on by itself meanwhile.
    const { file, isSaved } = await store.change(MAIN, (held) => ({ ...held, heard: { table: 'main', at: T0 } }));
    expect(isSaved).toBe(true);
    expect(await readDoc(HASH_FILE)).toEqual(doc(HASH, file));

    read.mockRestore();
    await store.change(MAIN, same);
    expect(store.held(HASH)).toEqual(market({ ...NOTED, strangeAt: T0, heard: { table: 'main', at: T0 } }));
  });

  it('is not joined with a file of a newer version, which stays as it is', async () => {
    const mayJoin = vi.fn(() => true);
    store = newStore({ mayJoin });
    await put(NAMED_FILE, doc(NAMED.id, NOTED, 2));
    const before = await bytes();
    expect(await store.know(MAIN)).toBe(true);
    await store.change(MAIN, same);
    expect(mayJoin).not.toHaveBeenCalled();
    expect(store.marketOf(HASH)).toBe('unknown');
    expect(store.isLoaded(NAMED.id)).toBe(false);
    await expect(store.change(NAMED, answer)).rejects.toMatchObject({ code: 'newer-file' });
    expect(await bytes()).toEqual(before);
  });

  it('stays with the name while the account has no other id', async () => {
    store = newStore({ mayJoin: () => true });
    const { file } = await store.change(NAMED, settle('main'));
    expect(await names()).toEqual([NAMED_FILE]);
    expect(store.held(NAMED.id)).toBe(file);
    expect(store.marketOf(HASH)).toBe('unknown');
  });
});
