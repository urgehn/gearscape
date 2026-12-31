// What the owner asked of GE Trading: "I play, PvMCore follows my trades". From the file RuneLite writes, over the watch, the book and
// the channels, to what the page is told, with the parts of the app as they are (test/main/app.js). Nothing is typed or pressed here.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sellTax } from '../../../src/shared/ge.js';
import { TRADING_DEFAULTS } from '../../../src/shared/trading/prefs.js';
import * as fx from '../../shared/setup/data.js';
import { avg, inputs, series, week } from '../../shared/trading/data.js';
import { FIELD, ORDINARY, TOWN, openApp, saveRunelite, writeSnapshot } from '../app.js';

const SEC = 1000;
const MIN = 60 * SEC;
const T0 = Date.UTC(2026, 11, 28, 12);
const [ID, NAME] = ['4821190337705318402', 'Test Main'];
const [ESSENCE, RUNE, BAR] = [27616, 556, 2351];
const items = [ESSENCE, RUNE, BAR].map((id, i) => {
  const units = 500 - 100 * i;
  return { id, name: ['Ancient essence', 'Air rune', 'Iron bar'][i], low: 1000, high: 1200, limit: 100_000, avg5m: avg(1200, 1000, units, units), avg1h: avg(1200, 1000, units * 12, units * 12) };
});

let dir;
let app;
let time;

const open = async () => {
  const given = inputs(items, time);
  const asked = new Map();
  app = await openApp({
    dir, now: () => time, fetchedAt: () => time, values: { equipment: fx.equipment(), aliases: fx.aliases(), mapping: given.mapping, prices: given.latest, 'prices-5m': given.avg5m, 'prices-1h': given.avg1h },
    async history(id, lookback) {
      const { avg5m: { highPriceVolume: units } } = items.find((item) => item.id === id);
      asked.set(`${id} ${lookback}`, lookback === '7d'
        ? { timestep: 3600, points: week(() => avg(1200, 1000, units * 12, units * 12), time) }
        : { timestep: 300, points: series(() => avg(1200, 1000, units, units), time) });
      return asked.get(`${id} ${lookback}`);
    },
    held: (id, lookback) => asked.get(`${id} ${lookback}`) ?? null,
  });
  await app.settings.set({ tradingPrefs: { ...TRADING_DEFAULTS, budget: 100_000_000, minTradeProfit: 0 } });
};
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-automatic-'));
  time = T0;
  await saveRunelite(dir, T0 - MIN, [[ID, NAME]]);
  await open();
  await looks([]);
  await looks([]);
});
afterEach(async () => {
  app.quit();
  await fs.rm(dir, { recursive: true, force: true });
});

const offer = (slot, state, itemId, done, total, price, spent = done * price) => ({ slot, state, itemId, listedPrice: price, totalQuantity: total, completedQuantity: done, spent });
let steps = 0;
async function looks(offers, { after = 10 * SEC, bank = [] } = {}) {
  time += after;
  steps += 1;
  await writeSnapshot(dir, time, { rsn: NAME, skills: { Attack: 40_000_000 }, world: ORDINARY, region: steps % 2 === 0 ? TOWN : FIELD, offers, bank });
  await app.look();
}

const page = async () => {
  let view = await app.ask('tradingGet');
  for (let tries = 0; view.best.state === 'checking' && tries < 50; tries += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    view = await app.ask('tradingGet');
  }
  expect(view.best).toMatchObject({ state: 'ready' });
  return view;
};
const recommended = ({ best }) => [best.best, ...best.alternatives].map(({ id }) => id);
const trades = () => app.ask('tradingTrades', { all: true });
const told = () => app.sent.filter(({ event }) => event === 'trades-seen').length;

describe('a trade that is made in the game', () => {
  it('is followed from the offer to the profit without a word of the player, and makes way for the next one', async () => {
    const before = await page();
    expect(before.following).toEqual([]);
    expect(recommended(before)[0]).toBe(ESSENCE);

    // The offer is put in. Nothing is bought yet, and it is not recommended any more.
    const news = told();
    await looks([offer(0, 'BUYING', ESSENCE, 0, 1000, 1000)]);
    expect(told()).toBe(news + 1);
    // An alert that recommended it goes from the page by this.
    expect(app.sent.filter(({ event }) => event === 'trades-seen').at(-1).payload).toEqual({ accountId: expect.any(String), itemIds: [ESSENCE] });
    const asked = await page();
    expect(recommended(asked)).not.toContain(ESSENCE);
    expect(recommended(asked)[0]).toBe(RUNE);
    expect(asked.following).toMatchObject([{ itemId: ESSENCE, name: 'Ancient essence', held: 0, buying: { done: 0, total: 1000 } }]);

    // Bit by bit, some of it for less than was asked.
    await looks([offer(0, 'BUYING', ESSENCE, 400, 1000, 1000, 396_000)]);
    expect((await page()).following).toMatchObject([{ held: 400, average: 990, buying: { done: 400, total: 1000, isRunning: true } }]);
    await looks([offer(0, 'BOUGHT', ESSENCE, 1000, 1000, 1000, 996_000)]);
    await looks([]);
    await looks([]);
    expect((await page()).following).toMatchObject([{ held: 1000, average: 996, buying: null }]);

    // And sold, in two goes as well.
    await looks([offer(3, 'SELLING', ESSENCE, 250, 1000, 1200)]);
    const each = 1200 - sellTax(1200) - 996;
    expect((await page()).following).toMatchObject([{ held: 750, selling: { done: 250, total: 1000 }, round: { earned: 250 * each } }]);
    await looks([offer(3, 'SOLD', ESSENCE, 1000, 1000, 1200)]);
    await looks([]);
    await looks([]);
    expect((await page()).following).toMatchObject([{ held: 0, round: { bought: 1000, sold: 1000, earned: 1000 * each } }]);

    const all = await trades();
    expect(all.log.map(({ side, quantity, price, total, tax, earned }) => [side, quantity, price, total, tax, earned])).toEqual([
      ['sell', 1000, 1200, 1_200_000, 1000 * sellTax(1200), 1000 * each], ['buy', 1000, 996, 996_000, 0, null],
    ]);
    expect(all.statistics.realized).toEqual({ today: 1000 * each, week: 1000 * each, month: 1000 * each, all: 1000 * each });
  });

  it('is there also where it is bought and sold within seconds', async () => {
    await looks([offer(0, 'BOUGHT', RUNE, 10, 10, 1000)], { after: 3 * SEC });
    await looks([offer(0, 'SOLD', RUNE, 10, 10, 1200)], { after: 3 * SEC });
    await looks([], { after: 3 * SEC });
    expect((await trades()).deals).toMatchObject([{ itemId: RUNE, bought: 10, sold: 10, held: 0, realized: 10 * (1200 - sellTax(1200) - 1000) }]);
  });

  it('is not counted twice after PvMCore was closed and opened again, and goes on from there', async () => {
    const running = [offer(0, 'BUYING', ESSENCE, 400, 1000, 1000), offer(1, 'BOUGHT', BAR, 50, 50, 1000)];
    await looks(running);
    const before = await trades();
    for (let turn = 0; turn < 3; turn += 1) {
      app.quit();
      await open();
      await looks(running, { after: MIN });
      expect((await page()).following.map(({ itemId }) => itemId).toSorted()).toEqual([BAR, ESSENCE].toSorted());
    }
    const after = await trades();
    expect(after.log.map(({ id, quantity, total }) => [id, quantity, total])).toEqual(before.log.map(({ id, quantity, total }) => [id, quantity, total]));
    // What filled while it was closed is in the slot when it is opened again.
    app.quit();
    await open();
    await looks([offer(0, 'BOUGHT', ESSENCE, 1000, 1000, 1000), running[1]], { after: 30 * MIN });
    const { deals, logCount } = await trades();
    expect(deals.find(({ itemId }) => itemId === ESSENCE)).toMatchObject({ bought: 1000, held: 1000 });
    expect(logCount).toBe(2);
  });

  it('counts several purchases at different prices at their average', async () => {
    await looks([offer(0, 'BOUGHT', RUNE, 100, 100, 900)]);
    await looks([offer(0, 'BOUGHT', RUNE, 100, 100, 900), offer(1, 'BOUGHT', RUNE, 300, 300, 1100)]);
    await looks([offer(0, 'BOUGHT', RUNE, 100, 100, 900), offer(1, 'BOUGHT', RUNE, 300, 300, 1100), offer(2, 'SOLD', RUNE, 200, 200, 1200)]);
    expect((await trades()).deals).toMatchObject([{ bought: 400, sold: 200, held: 200, average: 1050, realized: 200 * (1200 - sellTax(1200) - 1050) }]);
  });
});
