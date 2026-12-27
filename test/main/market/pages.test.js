// What the player says of where a character plays, or of where one record was, by the buttons as they stand on the pages: from the
// page over the channels to the files, and back to the page. The parts are those of the app (test/main/app.js).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHANNELS } from '../../../src/main/ipc.js';
import { toString } from '../../../src/renderer/html.js';
import account from '../../../src/renderer/views/account.js';
import bank from '../../../src/renderer/views/bank.js';
import geTrading from '../../../src/renderer/views/geTrading.js';
import { FIELD, HARDCORE, ORDINARY, TOWN, openApp, saveRunelite, writeSnapshot } from '../app.js';

const SEC = 1000;
const MIN = 60 * SEC;
const DAY = 24 * 60 * MIN;
const M = 1_000_000;
const T0 = Date.UTC(2026, 11, 28, 12);
const [ID, NAME] = ['4821190337705318402', 'Test Main'];
const SKILLS = { Attack: 40 * M, Magic: 20 * M };
const [WHIP, FURY, BOOTS, RING] = [4151, 6585, 11840, 6737];

let dir;
let app;
let time; // by the clock of the computer
let isWrong; // whether a server said that it is wrong
let history; // the prices of an item over time, as the wiki has them

const open = async () => {
  app = await openApp({ dir, now: () => time, isWrong: () => isWrong, history: (...asked) => history(...asked) });
};
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-pages-'));
  [time, isWrong] = [T0, false];
  history = vi.fn(async () => ({ timestep: '24h', points: [] }));
  await saveRunelite(dir, T0 - MIN, [[ID, NAME]]);
  await open();
});
afterEach(async () => {
  app.quit();
  await fs.rm(dir, { recursive: true, force: true });
});

// --- what is played -------------------------------------------------------------------------------

const offer = (done, total) => ({ slot: 1, state: done === total ? 'BOUGHT' : 'BUYING', itemId: WHIP, listedPrice: 2 * M, totalQuantity: total, completedQuantity: done, spent: done * 2 * M });
let steps = 0;
// Some looks ten seconds apart, unless told otherwise. isWalking: whether the character goes about, by which its world is a proof.
async function looks(count, { world = ORDINARY, offers = [], after = 10 * SEC, isWalking = true } = {}) {
  for (let index = 0; index < count; index += 1) {
    time += index === 0 ? after : 10 * SEC;
    steps += 1;
    await writeSnapshot(dir, time, { rsn: NAME, skills: SKILLS, world, region: isWalking && steps % 2 === 0 ? TOWN : FIELD, offers, bank: [WHIP, WHIP, FURY, BOOTS, RING] });
    await app.look();
  }
}

// --- the page -------------------------------------------------------------------------------------

// The bridge of the window, straight to the channels.
const GROUPS = { geTrading: 'trading' };
const nameOf = (group, method) => `${GROUPS[group] ?? group}${method[0].toUpperCase()}${method.slice(1)}`;
const api = new Proxy({}, {
  get: (_api, group) => new Proxy({}, {
    get: (_group, method) => {
      const name = nameOf(group, method);
      if (!Object.hasOwn(CHANNELS, name)) throw new Error(`no channel ${name}`);
      return (asked) => app.ask(name, asked);
    },
  }),
});

// A view as the window has it: loaded, drawn, and with its buttons, of which one is used by what it reads.
async function shows(view, given = {}) {
  const state = { ...given };
  let [data, markup] = [null, ''];
  const patched = [];
  const reload = async () => {
    state.now = time;
    data = await view.load(api, state);
    markup = toString(view.render(data, state));
  };
  const focus = vi.fn((selector) => markup.includes(selector.slice(1, -1)));
  // As in the window: what is written into an element that is not there any more goes nowhere.
  const patch = (selector, safe) => {
    const isThere = markup.includes(`id="${selector.slice(1)}"`);
    if (isThere) patched.push(toString(safe));
    return isThere;
  };
  await reload();
  const buttons = () => [...markup.matchAll(/<button ([^>]*)>([^<]*)</g)].map(([, attributes, label]) => ({
    label, data: Object.fromEntries([...attributes.matchAll(/data-([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])),
  }));
  const labels = (action) => buttons().filter(({ data: { action: its } }) => its === action).map(({ label }) => label);
  return {
    labels,
    markup: () => markup,
    reload,
    patched,
    async clicks(label, action) {
      const found = buttons().filter((button) => button.label === label && button.data.action === action);
      expect(found.map(({ label: its }) => its), `"${label}" on ${view.id}`).toEqual([label]);
      const { action: _action, ...dataset } = found[0].data;
      await view.actions[action]({ api, state, data, reload, focus, patch, seen: () => true, navigate: async () => {} }, dataset, { detail: 1, timeStamp: (time += SEC) });
      expect(state.marketProblem ?? 'saved').toBe('saved');
    },
  };
}
const rowsOf = async (key) => (await app.ask('portfolioItem', { accountId: ID, key })).history.map(({ market = 'main', quantity, wordId }) => [market, quantity, wordId !== null]);
const paid = async () => (await app.ask('portfolioGet')).totals.paid;

const trades = () => app.ask('tradingTrades', {});
// A whip for 2M that brought 3M, written down now. → its id
async function traded() {
  const { trade: { id: tradeId } } = await app.ask('tradingStart', { accountId: ID, itemId: WHIP, plan: null });
  for (const [side, price] of [['buy', 2 * M], ['sell', 3 * M]]) await app.ask('tradingRecord', { accountId: ID, tradeId, side, quantity: 1, price });
  await app.ask('tradingFinish', { accountId: ID, tradeId });
  return tradeId;
}

describe('an offer that a change of market cut in two', () => {
  beforeEach(async () => {
    await looks(3);
    await looks(3, { offers: [offer(1, 2)] });
    // On Hardcore Worlds from here on, and what the same offer brought since can be of either.
    expect(await app.ask('marketAnswer', { accountId: ID, market: 'hardcore', when: 'now' })).toEqual({ ok: true });
    await looks(3, { world: HARDCORE, offers: [offer(2, 2)], isWalking: false });
    expect(await rowsOf('abyssal whip')).toEqual([['unknown', 1, false], ['main', 1, false]]);
  });

  it('is one again where the player says so, and that word is taken back from the row that is left', async () => {
    const page = await shows(bank, { gear: 'abyssal whip' });
    expect(page.labels('market-record')).toEqual(['Main game', 'Hardcore Worlds']);
    await page.clicks('Main game', 'market-record');
    expect(await rowsOf('abyssal whip')).toEqual([['main', 2, true]]);
    expect(page.labels('market-record')).toEqual(['Take it back']);
    await page.clicks('Take it back', 'market-record');
    expect(await rowsOf('abyssal whip')).toEqual([['unknown', 1, false], ['main', 1, false]]);
    expect(page.labels('market-record')).toEqual(['Main game', 'Hardcore Worlds']);
  });

  it('stays two where the second part was on Hardcore Worlds, also after a start', async () => {
    const page = await shows(bank, { gear: 'abyssal whip' });
    await page.clicks('Hardcore Worlds', 'market-record');
    const parted = [['hardcore', 1, true], ['main', 1, false]];
    expect(await rowsOf('abyssal whip')).toEqual(parted);
    app.quit();
    await open();
    await app.look();
    expect(await rowsOf('abyssal whip')).toEqual(parted);
    const again = await shows(bank, { gear: 'abyssal whip' });
    expect(again.labels('market-record')).toEqual(['Take it back']);
  });
});

describe('a market file that was lost', () => {
  const KEYS = { 'abyssal whip': WHIP, 'amulet of fury': FURY, 'dragon boots': BOOTS, 'berserker ring': RING };
  const COUNT = 400;
  const ALL = COUNT + 2; // with the purchase and the sale of a trade
  const marketsOf = async () => {
    const rows = (await Promise.all(Object.keys(KEYS).map(rowsOf))).flat();
    return Object.fromEntries(Object.entries(Object.groupBy(rows, ([market]) => market)).map(([market, its]) => [market, its.length]));
  };

  it('with 400 records is put right with one click on Bank, and set aside again where that is taken back', async () => {
    await looks(3);
    const at = (index) => T0 - (COUNT - index) * 60 * MIN;
    const ids = Object.values(KEYS);
    const offers = Array.from({ length: COUNT }, (_, index) => ({
      id: `old-${index}`, slot: index % 8, side: 'buy', itemId: ids[index % 4], listed: M + index, total: 1, done: 1, spent: M + index, tax: 0, state: 'finished',
      at: at(index), lastAt: at(index), begun: true, inSlot: false, closedAt: at(index) + MIN, counted: 'auto',
    }));
    await app.files.book.change({ id: ID }, (book) => ({ book: { ...book, offers } }));
    await traded();
    const earned = async () => (await app.ask('tradingTrades', {})).statistics?.realized.all;
    const [sum, profit] = [await paid(), await earned()];
    expect([await marketsOf(), sum > 0, profit > 0]).toEqual([{ main: ALL }, true, true]);

    app.quit();
    const folder = path.join(dir, 'market');
    for (const name of await fs.readdir(folder)) await fs.writeFile(path.join(folder, name), '{ torn');
    await open();
    await looks(3, { after: DAY });
    // The market of now is known by what the game shows, and that alone says nothing of what is older.
    const page = await shows(bank);
    expect(page.markup()).toContain('GearScape lost what it knew about where Test Main played.');
    const aside = [{ unknown: ALL }, null, 0];
    expect([await marketsOf(), await paid(), await earned()]).toEqual(aside);

    await page.clicks('It was always the main game', 'market-answer');
    expect([await marketsOf(), await paid(), await earned()]).toEqual([{ main: ALL }, sum, profit]);
    expect(page.markup()).not.toContain('GearScape lost');
    expect(page.markup()).toContain('Saved. You can change it on the Account page.');

    const ofAccount = await shows(account);
    await ofAccount.clicks('Take it back', 'market-undo');
    expect([await marketsOf(), await paid(), await earned()]).toEqual(aside);
    expect((await shows(bank)).markup()).toContain('GearScape lost');
  });
});

describe('prices of the main game that are open', () => {
  const PRICE = 1_234_567;
  const series = { timestep: '24h', points: Array.from({ length: 30 }, (_, index) => ({ timestamp: (T0 - (30 - index) * DAY) / SEC, avgHighPrice: PRICE, avgLowPrice: PRICE, highPriceVolume: 9, lowPriceVolume: 9 })) };
  const REASON = 'GearScape has no prices for Hardcore Worlds yet.';
  const moves = () => app.ask('marketAnswer', { accountId: ID, market: 'hardcore', when: 'always' });

  it('are gone from the page of an item of Bank once the character turns out to play elsewhere, also where they come late', async () => {
    await looks(3);
    await looks(3, { offers: [offer(2, 2)] });
    history = vi.fn(async () => series);
    const page = await shows(bank, { gear: 'abyssal whip' });
    await page.clicks('6m', 'gear-range');
    expect(page.patched.at(-1)).toContain('1.23M');
    await page.reload();
    expect(page.markup()).toContain('1.23M');

    // Another period is asked for, and the answer comes when the page is that of a character on Hardcore Worlds.
    let come;
    history = vi.fn(() => new Promise((resolve) => { come = () => resolve(series); }));
    const clicked = page.clicks('1y', 'gear-range');
    await vi.waitFor(() => expect(history).toHaveBeenCalled());
    expect(await moves()).toEqual({ ok: true });
    await page.reload();
    const before = page.patched.length;
    come();
    await clicked;
    await page.reload();
    expect(page.patched).toHaveLength(before);
    expect(page.markup()).toContain(REASON);
    expect(page.markup()).not.toContain('1.23M');
    expect(page.markup()).not.toContain('gear-chart');
  });

  it('are not shown by an alert that was clicked after the character was found elsewhere', async () => {
    await looks(3);
    expect((await shows(geTrading, geTrading.opened(WHIP))).markup()).not.toContain(REASON);
    expect(await moves()).toEqual({ ok: true });
    const page = await shows(geTrading, geTrading.opened(WHIP));
    expect(page.markup()).toContain(REASON);
    expect(page.markup()).toContain('Abyssal whip');
    expect(page.markup()).not.toMatch(/\d(\.\d+)?[KM]\b|\d,\d{3}/);
  });
});

describe('a trade of My Trades', () => {
  it('of an unknown market counts once the player says it was in the main game, here and in Bank', async () => {
    await looks(3, { world: HARDCORE });
    // Written down after GearScape last saw it there, and before it first saw it in the main game.
    time += 10 * MIN;
    const tradeId = await traded();
    await looks(3, { after: 10 * MIN });
    expect(await app.ask('marketAnswer', { accountId: ID, market: 'main', when: 'since' })).toEqual({ ok: true });
    expect((await trades()).elsewhere).toMatchObject([{ id: tradeId, market: 'unknown', wordId: null }]);
    expect((await shows(bank, { gear: 'abyssal whip' })).markup()).toContain('You can say where this was in My Trades.');

    const page = await shows(geTrading, { tradingTab: 'mine' });
    await page.clicks('Main game', 'market-record');
    expect(await trades()).toMatchObject({ elsewhereCount: 0, finished: [{ id: tradeId, market: 'main', wordId: tradeId }], statistics: { realized: { all: 940_000 } } });
    expect(await rowsOf('abyssal whip')).toEqual([['main', 1, false], ['main', 1, false]]);
    await page.clicks('Take it back', 'market-record');
    expect(await trades()).toMatchObject({ elsewhereCount: 1, finishedCount: 0 });
  });

  // Its time is that of the computer, and nothing else says when it was.
  it('that is written down while the clock is wrong is of no known market, also with RuneLite closed', async () => {
    await looks(3, { world: HARDCORE });
    await looks(3, { after: 10 * MIN });
    expect(await app.ask('marketAnswer', { accountId: ID, market: 'main', when: 'since' })).toEqual({ ok: true });
    const starts = async () => (await app.ask('tradingStart', { accountId: ID, itemId: WHIP, plan: null })).trade;
    const before = await starts();
    expect(before).toMatchObject({ market: 'main' });
    const right = time;
    [time, isWrong] = [time - 2 * DAY, true];
    // One that was started in time and bought for now, and later one that is only started.
    expect((await app.ask('tradingRecord', { accountId: ID, tradeId: before.id, side: 'buy', quantity: 1, price: 2 * M })).trade).toMatchObject({ market: 'unknown' });
    time += 10 * MIN;
    const then = await starts();
    expect(then).toMatchObject({ market: 'unknown' });
    [time, isWrong] = [right, false];
    app.quit();
    await open();
    await app.look();
    const { elsewhere, open: counted } = await trades();
    expect([elsewhere.map(({ id, market }) => [id, market]).toSorted(), counted]).toEqual([[[before.id, 'unknown'], [then.id, 'unknown']].toSorted(), []]);
  });

  it('stays as it was where the character plays elsewhere from now on', async () => {
    await looks(3, { world: HARDCORE });
    await looks(3, { after: 20 * MIN });
    expect(await app.ask('marketAnswer', { accountId: ID, market: 'main', when: 'since' })).toEqual({ ok: true });
    await looks(3, { after: DAY });
    const tradeId = await traded();
    const before = await trades();
    expect(before).toMatchObject({ finishedCount: 1, elsewhereCount: 0 });

    const ofAccount = await shows(account);
    await ofAccount.clicks('Change', 'market-open');
    await ofAccount.clicks('Hardcore Worlds', 'market-open');
    await ofAccount.clicks('From now on', 'market-answer');
    expect(await trades()).toMatchObject({ statistics: null, elsewhereCount: 1, elsewhere: [{ id: tradeId, market: 'main', wordId: null }] });
    expect((await shows(geTrading)).labels('market-record')).toEqual([]);
    await ofAccount.clicks('Take it back', 'market-undo');
    expect((await trades()).statistics.realized).toEqual(before.statistics.realized);
  });
});
