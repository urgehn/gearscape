// The parts as the app puts them together (main/assemble.js), over real files. What each part does by itself is tested beside it.
// Here it is held to that each was given the right other one: nothing of that shows in a test of one part.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOOK_LIMITS } from '../../src/shared/portfolio/book.js';
import { FIELD, HARDCORE, TOWN, openApp, saveRunelite, writeSnapshot } from './app.js';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const M = 1_000_000;
const T0 = Date.UTC(2026, 11, 28, 12);
const [ID, OTHER_ID, NAME, OTHER_NAME] = ['4821190337705318402', '4821190337705318403', 'Test Main', 'Test Alt'];
const NAMED = 'rsn:test main';
const WHIP = 4151;
const MAIN = { Attack: 40 * M, Magic: 20 * M };
const ALT = { Attack: 1 * M, Magic: 50 * M };
const [MAIN_TABLE, HARDCORE_TABLE] = ['hiscore_oldschool', 'hiscore_oldschool_hardcore_mains'];

let dir;
let time;
let isWrong;
let asked;
let app;

const open = async (more = {}) => {
  app = await openApp({ dir, now: () => time, isWrong: () => isWrong, asked, ...more });
};
async function restart(more) {
  app.quit();
  await open(more);
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-assemble-'));
  [time, isWrong, asked] = [T0, false, []];
  await saveRunelite(dir, T0 - HOUR, [[ID, NAME]]);
  await open();
});
afterEach(async () => {
  app.quit();
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

async function writes(at, given = {}) {
  time = at;
  await writeSnapshot(dir, at, { rsn: NAME, skills: MAIN, ...given });
}
async function shows(at, given) {
  await writes(at, given);
  await app.look();
}
async function walks(at, given) {
  await shows(at, { ...given, region: TOWN });
  await shows(at + 30 * SEC, { ...given, region: FIELD });
}
const buying = (fields = {}) => ({ slot: 1, state: 'BUYING', itemId: WHIP, listedPrice: 2 * M, totalQuantity: 3, completedQuantity: 1, spent: 2 * M, ...fields });
const events = (name) => app.sent.filter(({ event }) => event === name).map(({ payload }) => payload);
const viewOf = () => app.ask('marketGet');
const bankPage = () => app.ask('portfolioGet');
const answers = (market, when = 'since') => app.ask('marketAnswer', { accountId: ID, market, when });

describe('where an account plays', () => {
  it('decides what the page gets: prices of the main game for a main alone', async () => {
    await shows(T0, { bank: [WHIP] });
    expect(await viewOf()).toMatchObject({ name: NAME, market: 'unknown' });
    expect(await bankPage()).toMatchObject({ noPrices: { market: 'unknown' } });
    await shows(T0 + 30 * SEC, { bank: [WHIP], region: FIELD });
    expect(await viewOf()).toMatchObject({ market: 'main', ask: null });
    expect((await bankPage()).noPrices).toBeNull();
    await restart();
    await app.look();
    expect(await viewOf()).toMatchObject({ market: 'main' });
  });

  it('is told to the page when it is known, also where no page asked for it', async () => {
    await walks(T0);
    expect(events('market-changed')).toContainEqual({ accountId: ID, isNewMarket: true });
  });

  it('decides which table of the hiscores is asked', async () => {
    await walks(T0, { world: HARDCORE });
    expect(app.markets.marketOf(ID)).toBe('hardcore');
    asked.length = 0;
    await restart();
    time = T0 + HOUR;
    await app.look();
    expect(asked.map((url) => /\/m=(\w+)\//.exec(url)[1])).toEqual([HARDCORE_TABLE]);
  });

  it('is asked of the player while nobody knows it, by whichever look finds that it is time, and the answer counts at once', async () => {
    await shows(T0);
    expect(await viewOf()).toMatchObject({ market: 'unknown', ask: 'waiting' });
    for (let minute = 1; minute <= 9; minute += 1) await shows(T0 + minute * MIN);
    app.sent.length = 0;
    // The quick look between two cycles of the sync.
    await writes(T0 + 11 * MIN);
    const seen = vi.spyOn(app.marketDesk, 'looked');
    await app.sync.look();
    expect(events('market-changed')).toEqual([{ accountId: ID, isNewMarket: false }]);
    expect(await viewOf()).toMatchObject({ market: 'unknown', ask: 'now' });
    expect(await answers('main')).toEqual({ ok: true });
    expect((await bankPage()).noPrices).toBeNull();
    seen.mockRestore();
  });

  it('is asked beside what the hiscores of Hardcore Worlds say, which are asked for whoever is asked, and the page hears of that', async () => {
    await restart({ ranked: (table) => (table === HARDCORE_TABLE ? MAIN : null) });
    await shows(T0);
    expect((await viewOf()).listed).toBe(false);
    expect(asked.some((url) => url.includes(HARDCORE_TABLE))).toBe(false);
    for (let minute = 1; minute <= 8; minute += 1) await shows(T0 + minute * MIN);
    app.sent.length = 0;
    await shows(T0 + 9 * MIN);
    expect((await viewOf()).listed).toBe(true);
    // The question is not due yet, so this is what the page was told of.
    expect((await viewOf()).ask).toBe('waiting');
    expect(events('market-changed')).toEqual([{ accountId: ID, isNewMarket: false }]);
  });

  it('settles whose save it is too where the player answers at first sight', async () => {
    // The hiscores call it somebody else's, so it is held.
    await restart({ ranked: () => ({ Attack: 90 * M, Magic: 90 * M }) });
    await shows(T0);
    expect([app.judge.isOther(ID).why, app.store.get(ID).sections.bank]).toEqual(['first-sight', undefined]);
    expect(await answers('main')).toEqual({ ok: true });
    // Without waiting for the next cycle.
    await vi.waitFor(() => expect(app.store.get(ID).sections.bank?.at).toBe(T0));
    expect(app.judge.isOther(ID)).toBe(false);
  });

  it('is not said from now on while the clock is known to be wrong', async () => {
    await walks(T0);
    isWrong = true;
    expect(await answers('hardcore', 'now')).toEqual({ ok: false, error: 'clock-wrong' });
  });
});

describe('another save than the one of the account', () => {
  it('is told on the page of the gear, where the player can say that it is their own, and it is in the account by then', async () => {
    await shows(T0);
    await shows(T0 + HOUR, { skills: ALT, bank: [WHIP] });
    expect((await bankPage()).watch.otherSave).toMatchObject({ why: 'experience', canClaim: true });
    expect(await app.ask('portfolioOwnSave', { accountId: ID, isOwn: true })).toEqual({ ok: true });
    expect(app.store.get(ID).sections.bank.at).toBe(T0 + HOUR);
    expect((await bankPage()).watch.otherSave).toBe(false);
    expect(await app.ask('portfolioOwnSave', { accountId: ID, isOwn: false })).toEqual({ ok: true });
    expect((await bankPage()).watch.otherSave).toMatchObject({ why: 'experience' });
  });

  it('is told there too where its bank may be what the plugin still has a copy of', async () => {
    await shows(T0, { bank: [WHIP] });
    await shows(T0 + HOUR, { skills: ALT, bank: [WHIP] });
    // Logged in to the account's own again: the bank was not opened since.
    time = T0 + 2 * HOUR;
    await writeSnapshot(dir, time, { rsn: NAME, skills: MAIN, bank: [WHIP], bankAt: T0 + HOUR });
    await app.look();
    expect((await bankPage()).watch).toMatchObject({ otherSave: false, keptOut: ['bank'] });
  });
});

describe('what the player says of a record', () => {
  async function bought() {
    await walks(T0);
    await shows(T0 + MIN, { offers: [buying({ totalQuantity: 1, state: 'BOUGHT' })], bank: [WHIP] });
    const { offers } = await app.files.book.get({ id: ID });
    return offers[0].id;
  }

  it('is counted by the page of the gear: of another market it has no part in the sums', async () => {
    const recordId = await bought();
    const costOf = async () => JSON.stringify((await bankPage()).items['abyssal whip'].cost);
    const before = await costOf();
    expect(before).toContain(String(2 * M));
    await answers('hardcore');
    await answers('main', 'now');
    expect(await app.ask('marketRecord', { accountId: ID, recordId, market: 'hardcore' })).toEqual({ ok: true });
    expect(await costOf()).not.toContain(String(2 * M));
  });

  it('is kept with the time where they leave it out, in the market file', async () => {
    const recordId = await bought();
    time = T0 + 2 * MIN;
    expect(await app.ask('portfolioCount', { accountId: ID, id: recordId, counted: 'no' })).toEqual({ ok: true });
    const [word] = Object.values(app.markets.held(ID).records);
    expect(word.leftOut).toBeGreaterThan(0);
  });
});

describe('what is seen of the Grand Exchange', () => {
  // → [[id, own of the newest sight], …] of everyone something was noted of.
  async function noted() {
    const { accounts } = await app.notes.read({ from: T0 - DAY, to: time });
    return accounts.map(({ id, sights }) => [id, sights.at(-1).own]).toSorted();
  }

  it('is of the period it was seen in: an offer that stands while the market changes is cut in two, and the market file knows it', async () => {
    await shows(T0, { offers: [buying()] });
    await shows(T0 + 30 * SEC, { offers: [buying()], region: FIELD });
    time = T0 + MIN;
    expect(await answers('hardcore', 'now')).toEqual({ ok: true });
    await shows(T0 + 2 * MIN, { world: HARDCORE, offers: [buying({ completedQuantity: 2, spent: 4 * M })] });
    const { offers } = await app.files.book.get({ id: ID });
    expect(offers).toHaveLength(2);
    expect(app.markets.held(ID).cuts).toEqual([[offers[1].id, offers[0].id]]);
  });

  it('is watched for ten minutes before what is missing counts for nothing, and the market file knows since when', async () => {
    for (let index = 0; index <= 24; index += 1) await shows(T0 + index * 30 * SEC, { offers: [buying()], region: index % 2 === 0 ? TOWN : FIELD });
    const [period] = app.markets.held(ID).periods;
    expect(period.watchedAt).toBeGreaterThanOrEqual(T0 + 10 * MIN);
  });

  it('is not made room for by an offer the player gave a market', async () => {
    await walks(T0);
    const old = (index) => ({
      id: `o${index}`, slot: 1, side: 'buy', itemId: WHIP, listed: 1000 + index, total: 1, done: 1, spent: 1000, tax: 0, state: 'finished',
      at: T0 - 9000 * MIN + index * MIN, lastAt: T0 - 9000 * MIN + index * MIN, begun: true, inSlot: false, closedAt: T0 - 3000 * MIN, counted: 'auto',
    });
    const offers = Array.from({ length: BOOK_LIMITS.offers }, (_, index) => old(index));
    await app.files.book.change({ id: ID }, (book) => ({ book: { ...book, offers } }));
    expect(await app.ask('marketRecord', { accountId: ID, recordId: 'o0', market: 'main' })).toEqual({ ok: true });
    await shows(T0 + MIN, { offers: [buying()] });
    const kept = (await app.files.book.get({ id: ID })).offers.map(({ id }) => id);
    expect([kept.length, kept.slice(0, 2)]).toEqual([BOOK_LIMITS.offers, ['o0', 'o2']]);
  });

  it('is noted under the number while it is known whose it is, and under the name alone while it is not', async () => {
    await saveRunelite(dir, T0 - 2 * DAY, [[ID, NAME], [OTHER_ID, OTHER_NAME]]);
    await shows(T0 - DAY, { rsn: OTHER_NAME, skills: ALT });
    await walks(T0 - HOUR, { offers: [buying()] });
    expect(await noted()).toEqual([[ID, true], [OTHER_ID, true]]);
    // The two names were swapped, and the settings were not saved since.
    await shows(T0, { skills: { ...ALT, Attack: ALT.Attack + 10_000 }, offers: [buying({ slot: 2 })] });
    expect(app.judge.isOther(ID).why).toBe('two-names');
    expect(await noted()).toEqual([[ID, true], [OTHER_ID, true], [NAMED, null]]);
  });

  it('is not noted for an account the player hid, nor for a name that may be of a hidden one', async () => {
    await saveRunelite(dir, T0 - 2 * DAY, [[ID, NAME], [OTHER_ID, OTHER_NAME]]);
    await shows(T0 - DAY, { rsn: OTHER_NAME, skills: ALT });
    await walks(T0 - HOUR);
    await app.sync.hide([ID]);
    const before = await noted();
    const see = vi.spyOn(app.notes, 'seen');
    await shows(T0 - 50 * MIN, { offers: [buying()] });
    await shows(T0, { skills: { ...ALT, Attack: ALT.Attack + 10_000 }, offers: [buying()] });
    expect([see.mock.calls, await noted()]).toEqual([[], before]);
  });

  it('is not noted under the name either where the player hides the account while it is not known whose it is', async () => {
    await saveRunelite(dir, T0 - 2 * DAY, [[ID, NAME], [OTHER_ID, OTHER_NAME]]);
    await shows(T0 - DAY, { rsn: OTHER_NAME, skills: ALT });
    await walks(T0 - HOUR);
    const swapped = { skills: { ...ALT, Attack: ALT.Attack + 10_000 }, offers: [buying()] };
    await shows(T0, swapped);
    expect(app.judge.isOther(ID).why).toBe('two-names');
    await app.sync.hide([ID]);
    const see = vi.spyOn(app.notes, 'seen');
    await shows(T0 + 30 * SEC, swapped);
    expect(see).not.toHaveBeenCalled();
  });

  it('is held back while two numbers have the name, and stands under the name', async () => {
    await saveRunelite(dir, T0 - HOUR, [[ID, NAME], [OTHER_ID, NAME]]);
    await shows(T0, { offers: [buying()] });
    expect(await noted()).toEqual([[NAMED, null]]);
    // Hidden by the name alone.
    await app.settings.set({ hiddenAccountIds: [NAMED] });
    const see = vi.spyOn(app.notes, 'seen');
    await shows(T0 + MIN, { offers: [buying({ completedQuantity: 2, spent: 4 * M })] });
    expect(see).not.toHaveBeenCalled();
  });
});

describe('the file for a test against the game', () => {
  const saved = [];
  const place = 'somewhere/check.json';
  const asking = () => app.ask('checkFileSave', { from: T0 - HOUR, to: T0 + HOUR });
  beforeEach(async () => {
    saved.length = 0;
    await restart({ pickFile: async (name) => { saved.push(name); return place; }, writeFile: async (where, text) => { saved.push([where, JSON.parse(text)]); } });
  });

  it('holds what was seen of the offers and what the book made of them, by name and with how sure it is', async () => {
    await walks(T0, { offers: [buying()], bank: [WHIP] });
    expect(await asking()).toEqual({ saved: true });
    const [name, [where, file]] = saved;
    expect([name, where, file.version]).toEqual(['gearscape-check.json', place, '2.4.2-beta.16']);
    expect(file.readings[0]).toMatchObject({ account: 1, world: 'ordinary', taken: 'yes' });
    expect(file.records).toHaveLength(1);
    expect(file.records[0]).toMatchObject({ account: 1, item: 'Abyssal whip' });
    expect(JSON.stringify(file)).not.toMatch(new RegExp(`${NAME}|${ID}|302`));
  });

  it('is not made of an account the player hid', async () => {
    await walks(T0, { offers: [buying()] });
    await app.sync.hide([ID]);
    expect([await asking(), saved]).toEqual([{ error: 'nothing-seen' }, []]);
  });

  it('holds what nobody could tell the player of, unless that can be an account the player hid', async () => {
    await saveRunelite(dir, T0 - HOUR, [[ID, NAME], [OTHER_ID, NAME]]);
    await shows(T0, { offers: [buying()] });
    expect(await asking()).toEqual({ saved: true });
    expect(saved.at(-1)[1].readings).toMatchObject([{ account: 1, taken: 'waiting' }]);
    await app.sync.hide([ID]);
    expect(app.sync.isHidden({ id: NAMED, rsn: NAME })).toBe(true);
    expect(await asking()).toEqual({ error: 'nothing-seen' });
  });

  it('names the items as numbers where their names are not there, and is made all the same', async () => {
    await restart({ values: {}, pickFile: async () => place, writeFile: async (where, text) => { saved.push([where, JSON.parse(text)]); } });
    await walks(T0, { offers: [buying()] });
    expect(await asking()).toEqual({ saved: true });
  });
});

describe('the start and the end', () => {
  it('has whoever follows the account hear of each event of the sync, after the page did', async () => {
    const order = [];
    await restart({ onSync: () => order.push(app.sent.at(-1)?.event) });
    await shows(T0);
    expect(order).toContain('sync-status');
    expect(order.every((event) => event !== undefined)).toBe(true);
  });

  it('looks at nothing any more once it was stopped', async () => {
    const running = new Set();
    vi.spyOn(globalThis, 'setInterval').mockImplementation((work) => {
      running.add(work);
      return work;
    });
    vi.spyOn(globalThis, 'clearInterval').mockImplementation((timer) => running.delete(timer));
    await restart();
    app.sync.start();
    app.exchangeWatch.start();
    await app.look();
    expect(running.size).toBe(3);
    app.stop();
    expect(running.size).toBe(0);
  });

  it('writes down what waited, as the last thing of all', async () => {
    await walks(T0, { offers: [buying()] });
    await shows(T0 + MIN, { offers: [buying()], region: TOWN });
    app.quit();
    const file = JSON.parse(await fs.readFile(path.join(dir, 'market', `${ID}.json`), 'utf8'));
    expect(JSON.stringify(file)).toContain(String(T0 + MIN));
  });
});
