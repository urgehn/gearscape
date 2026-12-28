// What the player says of where a character plays, from the call of the page to the file on disk. The store of the market files
// is the real one over a temp folder. Whoever judges the snapshots, the clock and the records are stand-ins, and every
// character is made up.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeJsonAtomic } from '../../../src/main/jsonFile.js';
import { createMarketDesk } from '../../../src/main/market/desk.js';
import { createMarketStore } from '../../../src/main/market/store.js';
import { emptyMarket } from '../../../src/shared/market/file.js';
import { marketOfRecord } from '../../../src/shared/market/records.js';
import { settle } from '../../../src/shared/market/settle.js';
import { playsIn } from '../../shared/market/playsIn.js';

// The one function that writes while the app runs is wrapped, so that a test can make it fail or wait. Unless a test says so
// it is the real one, working in a temp folder.
vi.mock('../../../src/main/jsonFile.js', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, writeJsonAtomic: vi.fn(real.writeJsonAtomic) };
});

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 27, 12);
const ACCOUNT = { id: '4821973650127784531', rsn: 'Test Main' };
const OTHER = { id: '7', rsn: 'Someone Else' };
const ID = ACCOUNT.id;
const FILE = `${ID}.json`;

const FIRST_SIGHT = { why: 'first-sight', canClaim: true, isKnown: false, name: ACCOUNT.rsn };
const PLAYING = { isPlaying: true, showsPlace: true, withoutProofMs: 0, settingsLooked: true };
const SINCE = (market) => ({ market, when: 'since' });

// A purchase of a whip, as the book holds an offer, and one the player typed.
const offer = (fields = {}) => ({
  id: 'o1', slot: 0, side: 'buy', itemId: 4151, listed: 2_000_000, total: 3, done: 3, spent: 5_900_000, tax: 0, state: 'finished',
  at: T0 - DAY, lastAt: T0 - DAY + MIN, begun: true, inSlot: false, closedAt: T0 - DAY + HOUR, counted: 'auto', ...fields,
});
const ENTRY = {
  id: 'e1', side: 'buy', itemId: 4151, quantity: 3, price: 2_000_000, day: '2026-12-26', tax: 0, recordedAt: T0 - DAY, ofOwned: 0, ownedThen: 0, counted: 'auto',
};
const TRADE = { id: 't1', itemId: 4151, createdAt: T0 - DAY, buys: [], sells: [] };

let dir;
let clock;
let lastId;
let book;
let accounts;
let isOther; // what the judge answers, by the account
let played;
let listed;
let isClockWrong;
let emit;
let judge;
let look;
let markets;
let desk;
const consoles = ['log', 'info', 'warn', 'error', 'debug'];

const at = (name) => path.join(dir, 'market', name);
const names = async () => (await fs.readdir(path.join(dir, 'market')).catch(() => [])).sort();
const readDoc = async (name) => JSON.parse(await fs.readFile(at(name), 'utf8'));
const put = async (name, value) => {
  await fs.mkdir(path.join(dir, 'market'), { recursive: true });
  await fs.writeFile(at(name), JSON.stringify(value));
};
const fsError = (code) => Object.assign(new Error(`${code}: simulated, open '${at(FILE)}'`), { code, path: at(FILE) });
const told = () => emit.mock.calls.map(([event, payload]) => [event, payload.accountId, payload.isNewMarket]);
const toldOf = (isNewMarket, id = ID) => ['market-changed', id, isNewMarket];
const held = () => markets.held(ID);
const reject = (code) => async () => { throw fsError(code); };

// Whoever keeps the records, as the head of desk.js asks for it.
async function recordOf(_accountId, recordId) {
  const seen = book.offers.find(({ id }) => id === recordId);
  if (seen !== undefined) return { side: seen.side, itemId: seen.itemId, price: seen.listed, total: seen.total, at: seen.at, offer: seen, book };
  const typed = book.entries.find(({ id }) => id === recordId);
  if (typed !== undefined) return { side: typed.side, itemId: typed.itemId, price: typed.price, total: typed.quantity, at: null, offer: null, book };
  return recordId === TRADE.id ? { side: null, itemId: TRADE.itemId, price: null, total: null, at: null, offer: null, book: null } : null;
}

const parts = (options = {}) => ({
  store: { get: (id) => accounts.get(id) ?? null },
  markets, judge, recordOf, listedOf: (id) => listed.get(id) ?? null, look, emit, clock: { now: () => null, isWrong: () => isClockWrong }, now: () => clock, ...options,
});

// isWired: whether the store tells the desk what changed, as the app has it.
function open({ isWired = true, ...options } = {}) {
  markets = createMarketStore({ dir, now: () => clock, newId: () => `id${(lastId += 1)}`, onChange: (id) => (isWired ? desk.changed(id) : undefined) });
  desk = createMarketDesk(parts(options));
}

// The app over a market file that was there when it started.
async function openWith(file, options) {
  await put(FILE, { version: 1, accountId: ID, ...file });
  open(options);
  await markets.load([ACCOUNT]);
}

// Holds the next write: begun resolves once it is under way, and goOn() lets it through.
async function holdNextWrite() {
  const { writeJsonAtomic: write } = await vi.importActual('../../../src/main/jsonFile.js');
  let begin;
  let goOn;
  const begun = new Promise((resolve) => { begin = resolve; });
  const isLet = new Promise((resolve) => { goOn = resolve; });
  vi.mocked(writeJsonAtomic).mockImplementationOnce(async (...given) => {
    begin();
    await isLet;
    return write(...given);
  });
  return { begun, goOn };
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-market-desk-'));
  clock = T0;
  lastId = 0;
  book = { entries: [ENTRY], offers: [offer()], marks: {} };
  accounts = new Map([ACCOUNT, OTHER].map((account) => [account.id, account]));
  isOther = new Map();
  played = new Map();
  listed = new Map();
  isClockWrong = false;
  emit = vi.fn();
  look = vi.fn(async () => {});
  judge = {
    isOther: vi.fn((id) => isOther.get(id) ?? false),
    claim: vi.fn(async (id) => { isOther.delete(id); }),
    playing: vi.fn((id) => played.get(id) ?? PLAYING),
  };
  open();
  for (const name of consoles) vi.spyOn(console, name).mockImplementation(() => {});
});

let isLogExpected = false;
afterEach(async () => {
  // Nothing about a player goes to a log, whatever went wrong.
  const logged = consoles.flatMap((name) => console[name].mock.calls);
  if (!isLogExpected) expect(logged).toEqual([]);
  expect(JSON.stringify(logged)).not.toMatch(/Test Main|4821973650127784531|gearscape-market-desk|[a-z]:\\\\/i);
  isLogExpected = false;
  vi.restoreAllMocks();
  vi.mocked(writeJsonAtomic).mockReset(); // back to the pass-through given to vi.fn above
  await fs.rm(dir, { recursive: true, force: true });
});

describe('createMarketDesk', () => {
  it.each(['store', 'markets', 'judge', 'recordOf', 'listedOf', 'look', 'emit', 'clock'])('throws without %s', (missing) => {
    expect(() => createMarketDesk(parts())).not.toThrow();
    expect(() => createMarketDesk(parts({ [missing]: undefined }))).toThrow(TypeError);
    expect(() => createMarketDesk(parts({ [missing]: undefined }))).toThrow(missing);
  });

  it.each([
    ['store', 'get'], ['markets', 'know'], ['markets', 'held'], ['markets', 'change'], ['markets', 'stampOf'], ['judge', 'isOther'],
    ['judge', 'claim'], ['judge', 'playing'], ['clock', 'isWrong'],
  ])('throws where %s cannot %s', (name, method) => {
    const whole = parts()[name];
    expect(() => createMarketDesk(parts({ [name]: { ...whole, [method]: undefined } }))).toThrow(`${name} must have ${method}()`);
  });

  it('throws where the time is no function', () => {
    expect(() => createMarketDesk(parts({ now: T0 }))).toThrow(TypeError);
  });
});

describe('what the page is told', () => {
  it('is nothing of an account that is not there', () => {
    expect(desk.view('8')).toBeNull();
  });

  it('is what the file, the sync, the hiscores and the clock say of that account', async () => {
    expect(desk.view(ID)).toMatchObject({ name: 'Test Main', market: 'unknown', ask: 'waiting', listed: false, isFirstSight: false, isClockWrong: false });
    played.set(ID, { ...PLAYING, isPlaying: false });
    listed.set(ID, true);
    isOther.set(ID, FIRST_SIGHT);
    isClockWrong = true;
    expect(desk.view(ID)).toMatchObject({ ask: 'now', listed: true, isFirstSight: true, isClockWrong: true });
    expect(desk.view(OTHER.id)).toMatchObject({ name: 'Someone Else', ask: 'waiting', listed: false, isFirstSight: false });
  });

  it.each(['two-names', 'no-experience', 'experience', 'in-doubt', 'other-mode', 'not-asked'])('is no first sight where the save is another one because of %s', (why) => {
    isOther.set(ID, { ...FIRST_SIGHT, why });
    expect(desk.view(ID).isFirstSight).toBe(false);
  });

  it('reads the market from the file of the account', async () => {
    await openWith(playsIn(T0, ['hardcore']));
    expect(desk.view(ID)).toMatchObject({ market: 'hardcore', basis: 'seen', ask: null });
    expect(desk.view(OTHER.id)).toMatchObject({ market: 'unknown' });
  });
});

describe('an answer', () => {
  it('settles the market of that account alone', async () => {
    expect(await desk.answer(ID, SINCE('main'))).toEqual({ ok: true });
    expect([markets.marketOf(ID), markets.marketOf(OTHER.id)]).toEqual(['main', 'unknown']);
    expect(desk.view(ID)).toMatchObject({ market: 'main', basis: 'player', ask: null });
    expect(held().asked).toEqual({ at: T0, answer: 'main', doubt: null });
  });

  it('is on disk before it is answered', async () => {
    const { begun, goOn } = await holdNextWrite();
    let answered = null;
    const answering = desk.answer(ID, SINCE('hardcore')).then((result) => { answered = result; });
    await begun;
    await new Promise((resolve) => { setImmediate(resolve); });
    expect([answered, await names()]).toEqual([null, []]);
    goOn();
    await answering;
    expect(answered).toEqual({ ok: true });
    expect((await readDoc(FILE)).periods).toMatchObject([{ market: 'hardcore', basis: 'player' }]);
  });

  it('counts with a full disk: the prices come, and the page is told that it was not saved', async () => {
    desk.view(ID);
    vi.mocked(writeJsonAtomic).mockImplementation(reject('ENOSPC'));
    expect(await desk.answer(ID, SINCE('main'))).toEqual({ ok: false, error: 'not-saved' });
    expect(markets.marketOf(ID)).toBe('main');
    expect(told()).toEqual([toldOf(true)]);
  });

  it('is taken by nobody while the file cannot be understood, and that file stays', async () => {
    const newer = { version: 2, accountId: ID, ...playsIn(T0, ['hardcore']) };
    await put(FILE, newer);
    expect(await desk.answer(ID, SINCE('main'))).toEqual({ ok: false, error: 'unavailable' });
    expect(await desk.undo(ID, { eventId: 'e1' })).toEqual({ ok: false, error: 'unavailable' });
    expect(await desk.record(ID, { recordId: 'o1', market: 'main' })).toEqual({ ok: false, error: 'unavailable' });
    expect([markets.marketOf(ID), await readDoc(FILE), told()]).toEqual(['unknown', newer, []]);
  });

  it('is null for an account that is not there, and no file is written', async () => {
    expect(await desk.answer('8', SINCE('main'))).toBeNull();
    expect(await desk.undo('8', { eventId: 'e1' })).toBeNull();
    expect(await desk.record('8', { recordId: 'o1', market: 'main' })).toBeNull();
    expect([await names(), told()]).toEqual([[], []]);
  });

  it.each([
    [{ market: 'other', when: 'since' }], [{ when: 'always' }], [{ market: 'unknown', when: 'since' }],
  ])('is refused where it names no market: %j', async (asked) => {
    await expect(desk.answer(ID, asked)).rejects.toThrow(TypeError);
    expect([held(), await names(), told()]).toEqual([emptyMarket(), [], []]);
  });

  it('is not taken where it speaks of a doubt that there is not any more', async () => {
    await openWith(playsIn(T0, ['main']));
    const before = held();
    expect(await desk.answer(ID, { market: 'hardcore', when: 'moved' })).toEqual({ ok: false, error: 'not-now' });
    expect([held(), told()]).toEqual([before, []]);
    expect(held()).toBe(before);
  });

  it('that says what is known already is done, and changes nothing', async () => {
    await openWith(playsIn(T0, ['main']));
    isClockWrong = true;
    const before = held();
    expect(await desk.answer(ID, SINCE('main'))).toEqual({ ok: true });
    expect(held()).toBe(before);
    expect(told()).toEqual([]);
  });

  it('that nobody knows is kept, so that the player is not asked again', async () => {
    played.set(ID, { ...PLAYING, isPlaying: false });
    expect(desk.view(ID).ask).toBe('now');
    expect(await desk.answer(ID, SINCE('unsure'))).toEqual({ ok: true });
    expect(desk.view(ID)).toMatchObject({ market: 'unknown', ask: 'unsure' });
    expect((await readDoc(FILE)).asked.answer).toBe('unsure');
  });

  // Only a page from before the answer can still send that. It would take the place of the answer, and what was seen before
  // the answer would speak against it again.
  it.each(['main', 'hardcore'])('that nobody knows is not taken any more where it is known by now: %s', async (market) => {
    await desk.answer(ID, SINCE(market));
    const before = held();
    emit.mockClear();
    clock += MIN;
    expect(await desk.answer(ID, SINCE('unsure'))).toEqual({ ok: false, error: 'not-now' });
    expect(held()).toBe(before);
    expect(told()).toEqual([]);
  });

  // The one before counts and still waits for the disk. Of this one the page must not hear that it counts too.
  it.each([
    ['not-now', { market: 'main', when: 'moved' }, false], ['clock-wrong', { market: 'main', when: 'now' }, true],
  ])('that is refused is told as %s also where an earlier one could not be saved', async (error, asked, isWrong) => {
    vi.mocked(writeJsonAtomic).mockImplementation(reject('ENOSPC'));
    expect(await desk.answer(ID, SINCE('hardcore'))).toEqual({ ok: false, error: 'not-saved' });
    const before = held();
    isClockWrong = isWrong;
    expect(await desk.answer(ID, asked)).toEqual({ ok: false, error });
    expect(held()).toBe(before);
  });
});

describe('an answer while the clock of the computer is wrong', () => {
  it('is refused where it is about a time, and changes nothing', async () => {
    await openWith(playsIn(T0, ['main']));
    isClockWrong = true;
    const before = held();
    expect(await desk.answer(ID, { market: 'hardcore', when: 'now' })).toEqual({ ok: false, error: 'clock-wrong' });
    expect(held()).toBe(before);
    expect(told()).toEqual([]);
    isClockWrong = false;
    expect(await desk.answer(ID, { market: 'hardcore', when: 'now' })).toEqual({ ok: true });
    expect(held().clockOff).toEqual([]);
  });

  it.each([['since', 'main'], ['always', 'hardcore'], ['since', 'unsure']])('is taken where it says %s %s, and the time of it counts for nothing', async (when, market) => {
    isClockWrong = true;
    expect(await desk.answer(ID, { market, when })).toEqual({ ok: true });
    expect(held()).toMatchObject({ asked: { answer: market, at: T0 }, clockOff: [{ after: T0, by: T0 }] });
    expect((await readDoc(FILE)).clockOff).toEqual([{ after: T0, by: T0 }]);
  });

  // What the clock said then is no time at which anything began. So a purchase of that moment can be of either market.
  it('leaves a record of that moment to the player', async () => {
    await openWith(playsIn(T0, ['hardcore'], [null, T0 - 2 * DAY]));
    isClockWrong = true;
    await desk.answer(ID, SINCE('main'));
    const bought = offer({ at: T0, lastAt: T0 });
    expect(marketOfRecord(held(), bought, { entries: [], offers: [bought] })).toBe('unknown');
    expect(marketOfRecord({ ...held(), clockOff: [] }, bought, { entries: [], offers: [bought] })).toBe('main');
  });

  it('asks once more after "not sure" when the clock is right again', async () => {
    await openWith(playsIn(T0, ['hardcore'], [null, T0 - 2 * DAY]));
    await markets.change(ACCOUNT, (file) => ({ ...file, events: [{ id: 'e1', kind: 'left-hardcore', span: file.periods[1].from, undone: false, was: null }] }));
    isClockWrong = true;
    clock = T0 + 365 * DAY;
    await desk.answer(ID, SINCE('unsure'));
    expect(desk.view(ID)).toMatchObject({ ask: 'unsure', doubt: 'moved' });
    isClockWrong = false;
    clock = T0 + HOUR;
    expect(desk.view(ID).ask).toBe('now');
    await desk.answer(ID, SINCE('unsure'));
    expect(desk.view(ID).ask).toBe('unsure');
  });

  it('notes nothing while the clock is right', async () => {
    await desk.answer(ID, SINCE('main'));
    expect(held().clockOff).toEqual([]);
  });

  // The time of that answer is a year from now, so nothing would be newer than it before then.
  it.each([['main', 'hardcore'], ['hardcore', 'main']])('is asked about again when the clock is right and the game shows the other market: %s', async (market, sign) => {
    isClockWrong = true;
    clock = T0 + 365 * DAY;
    await desk.answer(ID, SINCE(market));
    isClockWrong = false;
    clock = T0 + HOUR;
    expect(desk.view(ID)).toMatchObject({ market, ask: null });
    await markets.change(ACCOUNT, (file, { newId }) => settle(file, { at: clock, sign, isNewCharacter: false, wasThere: false }, { newId }).file);
    expect(desk.view(ID)).toMatchObject({ market: 'unknown', ask: 'now', doubt: `said-${market}` });
  });
});

describe('an answer about a character whose save is seen for the first time', () => {
  beforeEach(() => isOther.set(ID, FIRST_SIGHT));

  it.each(['main', 'hardcore'])('settles both at once: %s', async (market) => {
    let marketThen = null;
    judge.claim.mockImplementation(async (id) => { marketThen = markets.marketOf(id); isOther.delete(id); });
    expect(await desk.answer(ID, SINCE(market))).toEqual({ ok: true });
    expect(judge.claim.mock.calls).toEqual([[ID]]);
    // The save is judged by the market that was said, so that one is there first.
    expect(marketThen).toBe(market);
    expect(desk.view(ID)).toMatchObject({ market, isFirstSight: false });
    expect(look).toHaveBeenCalledTimes(1);
  });

  it('has the snapshot looked at once the save is claimed, and the player does not wait for that', async () => {
    const order = [];
    judge.claim.mockImplementation(async () => {
      await new Promise((resolve) => { setImmediate(resolve); });
      order.push('claimed');
    });
    look.mockImplementation(() => {
      order.push('looked');
      return new Promise(() => {}); // it never comes back
    });
    expect(await desk.answer(ID, SINCE('main'))).toEqual({ ok: true });
    expect(order).toEqual(['claimed', 'looked']);
  });

  it.each([['rejects', reject('EBUSY')], ['throws', () => { throw fsError('EBUSY'); }]])('is done where that look %s, and the log names nobody', async (_how, fails) => {
    isLogExpected = true;
    look.mockImplementation(fails);
    expect(await desk.answer(ID, SINCE('main'))).toEqual({ ok: true });
    await vi.waitFor(() => expect(console.error).toHaveBeenCalledTimes(1));
    expect(console.error.mock.calls[0].at(-1)).toBe('EBUSY');
  });

  it('stands where the save could not be claimed, and the log names nobody', async () => {
    isLogExpected = true;
    judge.claim.mockImplementation(reject('EPERM'));
    expect(await desk.answer(ID, SINCE('main'))).toEqual({ ok: true });
    expect(markets.marketOf(ID)).toBe('main');
    expect(look).not.toHaveBeenCalled();
    expect(console.error.mock.calls).toEqual([[expect.any(String), 'EPERM']]);
  });

  it('claims the save also where the answer could not be saved', async () => {
    vi.mocked(writeJsonAtomic).mockImplementation(reject('ENOSPC'));
    expect(await desk.answer(ID, SINCE('main'))).toEqual({ ok: false, error: 'not-saved' });
    expect(judge.claim).toHaveBeenCalledTimes(1);
  });

  it('claims nothing where the player is not sure', async () => {
    expect(await desk.answer(ID, SINCE('unsure'))).toEqual({ ok: true });
    expect([judge.claim, look].map((spy) => spy.mock.calls.length)).toEqual([0, 0]);
  });

  it('claims nothing where the answer was refused', async () => {
    isClockWrong = true;
    expect(await desk.answer(ID, { market: 'main', when: 'now' })).toEqual({ ok: false, error: 'clock-wrong' });
    expect(judge.claim).not.toHaveBeenCalled();
  });

  it.each(['two-names', 'experience', 'in-doubt', 'no-experience'])('claims nothing where the save is held because of %s', async (why) => {
    isOther.set(ID, { ...FIRST_SIGHT, why });
    expect(await desk.answer(ID, SINCE('main'))).toEqual({ ok: true });
    expect([judge.claim, look].map((spy) => spy.mock.calls.length)).toEqual([0, 0]);
  });

  it('claims nothing where nothing is held', async () => {
    isOther.delete(ID);
    await desk.answer(ID, SINCE('main'));
    expect(judge.claim).not.toHaveBeenCalled();
  });

  // The answer was about the character the page showed. What RuneLite shows by the time it is written can be another one.
  it.each([
    ['first-sight', 'two-names'], ['two-names', 'first-sight'],
  ])('claims nothing where that changed while it was written: %s, then %s', async (before, why) => {
    isOther.set(ID, { ...FIRST_SIGHT, why: before });
    const { begun, goOn } = await holdNextWrite();
    const answering = desk.answer(ID, SINCE('main'));
    await begun;
    isOther.set(ID, { ...FIRST_SIGHT, why });
    goOn();
    expect(await answering).toEqual({ ok: true });
    expect(judge.claim).not.toHaveBeenCalled();
  });
});

describe('taking an answer back', () => {
  beforeEach(async () => {
    await openWith(playsIn(T0, ['main']));
    await desk.answer(ID, SINCE('hardcore'));
    emit.mockClear();
  });

  it('brings back what there was, under the id the page has', async () => {
    const { canUndo } = desk.view(ID);
    clock += MIN;
    expect(await desk.undo(ID, { eventId: canUndo })).toEqual({ ok: true });
    expect(desk.view(ID)).toMatchObject({ market: 'main', basis: 'seen', canUndo: null });
    expect(held().events.at(-1)).toMatchObject({ kind: 'undo', span: { after: T0 + MIN, by: T0 + MIN } });
    expect((await readDoc(FILE)).periods).toMatchObject([{ market: 'main' }]);
    expect(told()).toEqual([toldOf(true)]);
  });

  it('is refused for an event that is not there, and for one that was taken back', async () => {
    const before = held();
    expect(await desk.undo(ID, { eventId: 'someone elses' })).toEqual({ ok: false, error: 'not-now' });
    expect(held()).toBe(before);
    const { canUndo } = desk.view(ID);
    await desk.undo(ID, { eventId: canUndo });
    emit.mockClear();
    expect(await desk.undo(ID, { eventId: canUndo })).toEqual({ ok: false, error: 'not-now' });
    expect(told()).toEqual([]);
  });

  it('counts where it could not be saved', async () => {
    vi.mocked(writeJsonAtomic).mockImplementation(reject('ENOSPC'));
    expect(await desk.undo(ID, { eventId: desk.view(ID).canUndo })).toEqual({ ok: false, error: 'not-saved' });
    expect(markets.marketOf(ID)).toBe('main');
  });
});

describe('what the player says of one record', () => {
  const HARDCORE_THEN_MAIN = playsIn(T0, ['hardcore'], ['main', T0 - 2 * DAY]);
  const say = (recordId, market) => desk.record(ID, { recordId, market });
  const marketOf = (record) => marketOfRecord(held(), record, book);
  const ABOUT = { side: 'buy', itemId: 4151, price: 2_000_000, total: 3, at: T0 - DAY };

  it('gives it that market, on disk and at once, and is taken back whole', async () => {
    await openWith(HARDCORE_THEN_MAIN);
    expect(marketOf(book.offers[0])).toBe('main');
    expect(await say('o1', 'hardcore')).toEqual({ ok: true });
    expect(marketOf(book.offers[0])).toBe('hardcore');
    expect((await readDoc(FILE)).records).toEqual({ o1: { period: 'p1', about: ABOUT } });
    expect(await say('o1', null)).toEqual({ ok: true });
    expect([marketOf(book.offers[0]), held().records]).toEqual(['main', {}]);
    // The records of the page are of other markets now, though the character still plays in the main game.
    expect(told()).toEqual([toldOf(true), toldOf(true)]);
  });

  // An offer that looks like a purchase the player typed would take the word of that one.
  it('names no time of a record that is no offer, whatever it is given', async () => {
    const timed = async (id, recordId) => ({ ...(await recordOf(id, recordId)), at: T0 - DAY });
    await openWith(HARDCORE_THEN_MAIN, { recordOf: timed });
    expect(await say('e1', 'hardcore')).toEqual({ ok: true });
    expect(await say('t1', 'hardcore')).toEqual({ ok: true });
    expect(held().records).toEqual({
      e1: { period: 'p1', about: { ...ABOUT, at: null } },
      t1: { period: 'p1', about: { side: null, itemId: 4151, price: null, total: null, at: null } },
    });
    book.entries = [];
    expect(marketOf(book.offers[0])).toBe('main');
  });

  it('is refused for a record that is not there, and no word is written', async () => {
    await openWith(HARDCORE_THEN_MAIN);
    expect(await say('gone', 'hardcore')).toEqual({ ok: false, error: 'no-record' });
    expect(await say('gone', null)).toEqual({ ok: false, error: 'no-record' });
    expect([held().records, told()]).toEqual([{}, []]);
  });

  // Such a word would be thrown away when the file is read the next time, or never be found again.
  it.each([
    ['o1', { price: null }], ['o1', { total: 1 }], ['o1', { side: null }], ['o1', { at: null }], ['o1', { at: T0 - 2 * DAY }], ['o1', { itemId: null }],
    ['e1', { itemId: undefined }], ['e1', { itemId: '4151' }], ['e1', { side: 'both' }], ['e1', { price: -1 }], ['e1', { total: 0.5 }],
  ])('is refused for a record that lacks what it is found again by: %s, %j', async (recordId, lacks) => {
    await openWith(HARDCORE_THEN_MAIN, { recordOf: async (id, asked) => ({ ...(await recordOf(id, asked)), ...lacks }) });
    expect(await say(recordId, 'hardcore')).toEqual({ ok: false, error: 'no-record' });
    expect(held().records).toEqual({});
  });

  it('is refused where the character has no period of that market', async () => {
    await openWith(playsIn(T0, ['main'], [null, T0 - DAY]));
    const before = held();
    expect(await say('o1', 'hardcore')).toEqual({ ok: false, error: 'no-period' });
    expect(held()).toBe(before);
    expect(await say('o1', 'main')).toEqual({ ok: true });
  });

  it('counts where it could not be saved', async () => {
    await openWith(HARDCORE_THEN_MAIN);
    vi.mocked(writeJsonAtomic).mockImplementation(reject('ENOSPC'));
    expect(await say('o1', 'hardcore')).toEqual({ ok: false, error: 'not-saved' });
    expect(marketOf(book.offers[0])).toBe('hardcore');
    expect(told()).toEqual([toldOf(true)]);
  });

  it('is not taken while the records cannot be read, and the log names nobody', async () => {
    isLogExpected = true;
    await openWith(HARDCORE_THEN_MAIN, { recordOf: reject('EBUSY') });
    expect(await say('o1', 'hardcore')).toEqual({ ok: false, error: 'unavailable' });
    expect(held().records).toEqual({});
    expect(console.error.mock.calls).toEqual([[expect.any(String), 'EBUSY']]);
  });

  describe('of which there are several periods', () => {
    const BACK_AND_FORTH = playsIn(T0, ['main'], ['hardcore', T0 - 10 * DAY], ['main', T0 - 5 * DAY], ['hardcore', T0 - 2 * DAY]);
    const periodOf = (id) => held().records[id].period;

    it('is of the one of that market that can hold the time of the offer', async () => {
      await openWith(BACK_AND_FORTH);
      book.offers = [[20, 'o1'], [8, 'o2'], [4, 'o3'], [1, 'o4']].map(([days, id]) => offer({ id, at: T0 - days * DAY, lastAt: T0 - days * DAY }));
      for (const id of ['o1', 'o3']) await say(id, 'main');
      for (const id of ['o2', 'o4']) await say(id, 'hardcore');
      expect(['o1', 'o2', 'o3', 'o4'].map(periodOf)).toEqual(['p1', 'p2', 'p3', 'p4']);
    });

    // An answer about the present period changes the market of what is of it. So a record with no time goes to an older one.
    it('is of the oldest one where the record has no time, or none of them can hold it', async () => {
      await openWith(BACK_AND_FORTH);
      // Both were seen while it played on Hardcore Worlds, the first one between its two times in the main game.
      book.offers = [8, 1].map((days) => offer({ id: `o${days}`, at: T0 - days * DAY, lastAt: T0 - days * DAY }));
      await say('e1', 'hardcore');
      for (const id of ['o8', 'o1']) await say(id, 'main');
      expect(['e1', 'o8', 'o1'].map(periodOf)).toEqual(['p2', 'p1', 'p1']);
    });

    // Where one period ends the next one begins, and what began in that very moment is of the next, as by its time alone.
    it.each(['hardcore', 'main'])('is of the one that began in the same moment as the offer, after a period of the market %s', async (before) => {
      await openWith(playsIn(T0, ['main'], [before, T0 - 10 * DAY], ['main', T0 - 5 * DAY]));
      book.offers = [offer({ at: T0 - 5 * DAY, lastAt: T0 - 5 * DAY })];
      await say('o1', 'main');
      expect(periodOf('o1')).toBe('p3');
    });
  });

  // Two books of one account were joined, and the offer kept another id than the one its word was said under.
  describe('that lies under an id that is gone', () => {
    const goneOf = (period) => ({ ...HARDCORE_THEN_MAIN, records: { old: { period, about: ABOUT } } });
    const GONE = goneOf('p1');

    it.each([['hardcore', 'p1'], ['unknown', null]])('is taken back under that id: %s', async (market, period) => {
      await openWith(goneOf(period));
      expect(marketOf(book.offers[0])).toBe(market);
      expect(await say('o1', null)).toEqual({ ok: true });
      expect([marketOf(book.offers[0]), held().records]).toEqual(['main', {}]);
    });

    it('is changed there, so that the old word does not come back when the new one is taken back', async () => {
      await openWith(GONE);
      await say('o1', 'main');
      expect(held().records).toEqual({ old: { period: 'p2', about: ABOUT } });
      expect(marketOf(book.offers[0])).toBe('main');
      await say('o1', null);
      expect(held().records).toEqual({});
    });

    it('is left alone where it is about another offer that is still there', async () => {
      await openWith(GONE);
      book.offers = [offer(), offer({ id: 'old' })];
      const before = held();
      expect(await say('o1', null)).toEqual({ ok: true });
      expect(held()).toBe(before);
      await say('o1', 'hardcore');
      expect(Object.keys(held().records)).toEqual(['old', 'o1']);
    });

    it('stays where it only says that the offer is left out', async () => {
      await openWith({ ...HARDCORE_THEN_MAIN, records: { old: { leftOut: T0, about: ABOUT } } });
      await say('o1', 'hardcore');
      expect(held().records).toEqual({ old: { leftOut: T0, about: ABOUT }, o1: { period: 'p1', about: ABOUT } });
      await say('o1', null);
      expect(held().records).toEqual({ old: { leftOut: T0, about: ABOUT } });
    });
  });
});

describe('telling the page that something changed', () => {
  const idle = { ...PLAYING, withoutProofMs: 10 * MIN };

  // The app has the store tell the desk. Where it does not, the desk finds out by itself.
  it.each([[true], [false]])('is done once for each change, with the store wired to it: %s', async (isWired) => {
    open({ isWired });
    desk.view(ID);
    await desk.answer(ID, SINCE('main'));
    desk.looked();
    expect(told()).toEqual([toldOf(true)]);
    await desk.answer(ID, { market: 'hardcore', when: 'since' });
    desk.looked();
    expect(told()).toEqual([toldOf(true), toldOf(true)]);
    await desk.undo(ID, { eventId: desk.view(ID).canUndo });
    desk.looked();
    expect(told()).toHaveLength(3);
    // What says nothing new is no change.
    await desk.answer(ID, SINCE('main'));
    desk.looked();
    expect(told()).toHaveLength(3);
  });

  it.each([[true], [false]])('is done also where no page has asked yet, with the store wired to it: %s', async (isWired) => {
    open({ isWired });
    await desk.answer(ID, SINCE('main'));
    expect(told()).toEqual([toldOf(true)]);
  });

  it('is done for a change that the sync made, once', async () => {
    desk.view(ID);
    await markets.change(ACCOUNT, () => playsIn(T0, ['main']));
    desk.looked();
    expect(told()).toEqual([toldOf(true)]);
  });

  it('says so where only the question changed', async () => {
    desk.view(ID);
    desk.looked();
    expect(told()).toEqual([]);
    played.set(ID, idle);
    desk.looked();
    desk.looked();
    expect(told()).toEqual([toldOf(false)]);
    await desk.answer(ID, SINCE('unsure'));
    desk.looked();
    expect(told()).toEqual([toldOf(false), toldOf(false)]);
  });

  it('says so where only the doubt is another one', async () => {
    const inDoubt = (market) => {
      const was = { periods: playsIn(T0, [market]).periods, lostAt: null, asked: null };
      return { ...playsIn(T0, [null]), events: [{ id: 'e1', kind: 'doubt', span: { after: T0 - HOUR, by: T0 }, undone: false, was }] };
    };
    await openWith(inDoubt('main'));
    expect(desk.view(ID).doubt).toBe('said-main');
    await markets.change(ACCOUNT, () => inDoubt('hardcore'));
    desk.looked();
    expect([desk.view(ID).doubt, told()]).toEqual(['said-hardcore', [toldOf(false)]]);
  });

  it('says so where the hiscores of Hardcore Worlds have answered', () => {
    desk.view(ID);
    listed.set(ID, false);
    desk.looked();
    expect(told()).toEqual([]);
    listed.set(ID, true);
    desk.looked();
    expect(told()).toEqual([toldOf(false)]);
  });

  // The words on the page can hang on it, and a server that answers changes no file.
  it('says so where the clock is found to be wrong, and where it is right again', () => {
    desk.view(ID);
    isClockWrong = true;
    desk.looked();
    desk.looked();
    expect(told()).toEqual([toldOf(false)]);
    isClockWrong = false;
    desk.looked();
    expect(told()).toEqual([toldOf(false), toldOf(false)]);
  });

  it('says nothing of the clock where the market is known', async () => {
    await openWith(playsIn(T0, ['main']));
    desk.view(ID);
    isClockWrong = true;
    desk.looked();
    expect(told()).toEqual([]);
  });

  // To read a file is no change of it.
  it('is not done for a refused answer that is the first to have the file read', async () => {
    await put(FILE, { version: 1, accountId: ID, ...playsIn(T0, ['main']) });
    expect(await desk.answer(ID, { market: 'hardcore', when: 'moved' })).toEqual({ ok: false, error: 'not-now' });
    expect([markets.marketOf(ID), told()]).toEqual(['main', []]);
  });

  // The page asks for several things at once. One of them can be from before the change and another one from after it.
  it('is done also where a page was given the change already', () => {
    desk.view(ID);
    played.set(ID, idle);
    expect(desk.view(ID).ask).toBe('now');
    desk.looked();
    expect(told()).toEqual([toldOf(false)]);
  });

  it('is done for each account by itself, and not for one that no page has asked for', () => {
    desk.looked();
    played.set(ID, idle);
    played.set(OTHER.id, idle);
    desk.looked();
    expect(told()).toEqual([]);
    played.clear();
    desk.view(ID);
    desk.view(OTHER.id);
    played.set(OTHER.id, idle);
    desk.looked();
    expect(told()).toEqual([toldOf(false, OTHER.id)]);
    played.set(ID, idle);
    desk.looked();
    expect(told()).toEqual([toldOf(false, OTHER.id), toldOf(false)]);
  });

  it('is not done for an account that is gone, and starts anew where it comes back', () => {
    desk.view(ID);
    played.set(ID, idle);
    accounts.delete(ID);
    desk.looked();
    accounts.set(ID, ACCOUNT);
    desk.looked();
    expect(told()).toEqual([]);
  });

  // The app calls looked() after every event, and this is one of them.
  it('does not go round where the event itself leads to the next look', async () => {
    emit.mockImplementation(() => desk.looked());
    desk.view(ID);
    played.set(ID, idle);
    desk.looked();
    await desk.answer(ID, SINCE('main'));
    expect(told()).toEqual([toldOf(false), toldOf(true)]);
  });
});

describe('whose name is looked for on the hiscores of Hardcore Worlds', () => {
  it('is nobody who is settled', async () => {
    played.set(ID, { ...PLAYING, isPlaying: false, withoutProofMs: HOUR });
    expect(desk.wantsListed(ID)).toBe(true);
    for (const market of ['main', 'hardcore']) {
      await desk.answer(ID, SINCE(market));
      expect(desk.wantsListed(ID)).toBe(false);
    }
  });

  it('is one that is asked, or will be within a minute', () => {
    const wants = (withoutProofMs) => {
      played.set(ID, { ...PLAYING, withoutProofMs });
      return [desk.view(ID).ask, desk.wantsListed(ID)];
    };
    expect(wants(9 * MIN - 1)).toEqual(['waiting', false]);
    expect(wants(9 * MIN)).toEqual(['waiting', true]);
    expect(wants(10 * MIN)).toEqual(['now', true]);
  });

  it('is nobody who was not sure, and no account that is not there', async () => {
    played.set(ID, { ...PLAYING, withoutProofMs: HOUR });
    await desk.answer(ID, SINCE('unsure'));
    expect([desk.wantsListed(ID), desk.wantsListed('8')]).toEqual([false, false]);
  });
});
