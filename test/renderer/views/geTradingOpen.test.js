// The GE Trading page while it stays open: the real view, loader, renewal, engine and dataset
// registry, over a clock the test moves and a network it answers. What is read is the page.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEngines } from '../../../src/main/engines.js';
import { DEFAULT_SETTINGS } from '../../../src/main/settings.js';
import { DATASETS, createDatasets } from '../../../src/main/wiki/index.js';
import { reloadsOn } from '../../../src/renderer/frame.js';
import { toString } from '../../../src/renderer/html.js';
import { createLoader } from '../../../src/renderer/loader.js';
import { createRenewal } from '../../../src/renderer/renewal.js';
import geTrading from '../../../src/renderer/views/geTrading.js';

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const ID = 'rsn:tester';
const WHIP = 4151;
const TRADING = ['mapping', 'prices', 'prices-5m', 'prices-1h'];

const many = (count, entry) => Object.fromEntries(Array.from({ length: count }, (_, i) => [String(100_000 + i), entry]));

// The wiki's answers, with the whip at `price` and traded half a minute before now.
const latest = (price) => {
  const time = Math.floor(Date.now() / 1000) - 30;
  return { data: { ...many(1000, { high: 10, low: 9, highTime: time, lowTime: time }), [WHIP]: { high: price, low: price - 200_000, highTime: time, lowTime: time } } };
};
// The price an item is said to sell at: the engine quotes a little under the last trade.
const SOLD_AT = '1,995,000';
const SOLD_LATER_AT = '2,395,000';
const averaged = (price) => ({ data: { ...many(100, { avgHighPrice: 10, avgLowPrice: 9, highPriceVolume: 1, lowPriceVolume: 1 }), [WHIP]: { avgHighPrice: price, avgLowPrice: price - 200_000, highPriceVolume: 400, lowPriceVolume: 400 } } });

const plain = { id: 'bank', title: 'Bank', load: async () => null, render: () => '' };

describe('the GE Trading page while it is open', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // cached: what the disk holds beside the item list, { name: { value, fetchedAt } }. answer(name):
  // what the network gives from the start on, in place of the wiki's own answers.
  async function start({ cached = {}, answer = null } = {}) {
    const requests = [];
    const network = { price: 2_000_000, answer };
    const http = { getJson: vi.fn(async (url) => {
      const name = url.split('/').at(-1);
      requests.push({ name, at: (Date.now() - NOW) / MINUTE });
      if (network.answer !== null) return network.answer(name);
      return name === 'latest' ? latest(network.price) : averaged(network.price);
    }) };
    const disk = { mapping: { value: { [WHIP]: { id: WHIP, name: 'Abyssal whip', icon: null, limit: 70 } }, fetchedAt: NOW }, ...cached };
    const page = { markup: '', error: null, hidden: false };

    const listeners = [];
    const datasets = createDatasets({
      http,
      cache: { get: async (name) => disk[name] ?? null, set: async () => {}, remove: async () => {} },
      defs: Object.fromEntries(TRADING.map((name) => [name, DATASETS[name]])),
      emit: (event) => listeners.forEach((listener) => listener(event)),
    });
    const account = { id: ID, rsn: 'Tester', mode: 'main', sections: {}, manual: {}, revision: 1 };
    const engines = createEngines({ datasets, store: { get: (id) => (id === ID ? account : null) }, settings: { get: () => DEFAULT_SETTINGS }, isUnlocked: () => true });
    // What crosses to the page is a copy, as over IPC.
    const api = {
      accounts: { state: async () => ({ activeId: ID }) },
      geTrading: { get: vi.fn(async () => structuredClone(await engines.geTrading(ID))) },
      data: { status: async () => datasets.status() },
    };
    const loader = createLoader({
      api,
      show: (safe) => Object.assign(page, { markup: toString(safe), error: null }),
      showLoading: () => Object.assign(page, { markup: 'Loading', error: null }),
      showError: (_view, error) => Object.assign(page, { markup: '', error }),
    });
    listeners.push((event) => {
      if (reloadsOn(loader.shown().view, event)) loader.reloadSoon();
    });
    const renewal = createRenewal({ loader, isHidden: () => page.hidden, isBusy: () => false });

    const open = async (view = geTrading) => {
      const done = loader.navigate(view, {});
      renewal.navigated();
      await vi.advanceTimersByTimeAsync(0);
      await done;
      // The reload that answers the events of the first downloads.
      await vi.advanceTimersByTimeAsync(1000);
    };
    const hide = (hidden) => {
      page.hidden = hidden;
      renewal.visibilityChanged();
    };
    const box = (label) => page.markup.match(new RegExp(`<div class="stat-label">${label}</div><div class="stat-val">([^<]*)</div><div class="stat-sub">(.*?)</div>`))?.slice(1) ?? null;
    const seen = () => ({
      latest: box('Latest prices')?.[0],
      latestOld: box('Latest prices')?.[1].includes('Out of date'),
      volumes: box('Hourly volumes')?.[0],
      volumesOld: box('Hourly volumes')?.[1].includes('Out of date'),
      trade: page.markup.match(/<td><span class="chip[^"]*">([^<]*)<\/span><\/td>/)?.[1],
    });
    const asked = () => requests.splice(0).map(({ name }) => name).sort();
    const pass = (minutes) => vi.advanceTimersByTimeAsync(minutes * MINUTE);

    await open();
    return { page, network, requests, api, open, hide, seen, asked, pass };
  }

  it('lets every shown age go on, and asks the wiki for nothing, while the prices are fresh', async () => {
    const { seen, asked, pass } = await start();
    expect(asked()).toEqual(['1h', '5m', 'latest']);
    expect(seen()).toEqual({ latest: '&lt;1 min ago', latestOld: false, volumes: '&lt;1 min ago', volumesOld: false, trade: '&lt;1 min ago' });

    for (const minutes of [1, 2, 3, 4]) {
      await pass(1);
      expect(seen()).toMatchObject({ latest: `${minutes} min ago`, latestOld: false, volumes: `${minutes} min ago` });
    }
    expect(seen().trade).toBe('4 min ago');
    expect(asked()).toEqual([]);
  });

  it('asks for new prices when theirs run out, once, and shows them without being touched', async () => {
    const { page, network, seen, asked, pass } = await start();
    asked();
    expect(page.markup).toContain(SOLD_AT);
    network.price = 2_400_000;

    await pass(4.9);
    expect(asked()).toEqual([]);
    await pass(0.7);

    expect(asked()).toEqual(['5m', 'latest']);
    expect(page.markup).toContain(SOLD_LATER_AT);
    expect(page.markup).not.toContain(SOLD_AT);
    // Fetched half a minute ago, the last trade half a minute older.
    expect(seen()).toMatchObject({ latest: '&lt;1 min ago', latestOld: false, trade: '1 min ago' });
  });

  it('lets the prices and the hourly volumes age apart, each asked for by its own time', async () => {
    const { seen, asked, pass } = await start();
    asked();

    await pass(50);
    const inBetween = asked();
    expect(inBetween).not.toContain('1h');
    expect(inBetween).not.toContain('mapping');
    // About every five minutes, not every time the page is renewed.
    expect(inBetween.filter((name) => name === 'latest').length).toBeGreaterThanOrEqual(8);
    expect(inBetween.filter((name) => name === 'latest').length).toBeLessThanOrEqual(10);
    expect(seen()).toMatchObject({ latestOld: false, volumes: '50 min ago', volumesOld: false });
    expect(Number.parseInt(seen().latest.replace('&lt;', ''), 10)).toBeLessThanOrEqual(5);

    await pass(10.6);
    expect(asked().filter((name) => name === '1h')).toHaveLength(1);
    expect(seen()).toMatchObject({ volumes: '&lt;1 min ago', volumesOld: false });
  });

  it.each([
    ['fails', async () => {
      throw new Error('offline');
    }],
    ['is malformed', async () => ({ data: {} })],
  ])('keeps the last good prices, marked as old, where the refresh %s, and backs off', async (_label, answer) => {
    const { page, network, requests, seen, pass } = await start();
    requests.length = 0;
    network.answer = answer;

    await pass(12);
    expect(page.error).toBeNull();
    expect(page.markup).toContain(SOLD_AT);
    expect(seen()).toMatchObject({ latest: '12 min ago', latestOld: true, volumes: '12 min ago', volumesOld: false, trade: '12 min ago' });
    // Tried when the prices ran out, then after pauses of one, two and four minutes: the registry's
    // own, not every time the page is renewed.
    expect(requests.filter(({ name }) => name === 'latest').map(({ at }) => at)).toEqual([5, 6, 8, 12]);

    // The wiki is back: the next try that is due brings the page up to date.
    network.answer = null;
    network.price = 2_400_000;
    await pass(5.1);
    expect(page.markup).toContain(SOLD_LATER_AT);
    expect(seen()).toMatchObject({ latestOld: false });
  });

  it('does nothing while the window is hidden, and is up to date a moment after it is seen again', async () => {
    const { api, network, seen, asked, hide, pass } = await start();
    asked();
    api.geTrading.get.mockClear();

    hide(true);
    await pass(30);
    expect(api.geTrading.get).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(asked()).toEqual([]);

    network.price = 2_400_000;
    hide(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(asked()).toEqual(['5m', 'latest']);
    expect(seen()).toMatchObject({ latest: '&lt;1 min ago', volumes: '30 min ago' });
    expect(vi.getTimerCount()).toBe(1);
  });

  it('is not renewed once another view is open, nor twice as often once it is opened again', async () => {
    const { api, asked, open, pass } = await start();
    api.geTrading.get.mockClear();
    await pass(3);
    const alone = api.geTrading.get.mock.calls.length;

    await open(plain);
    expect(vi.getTimerCount()).toBe(0);
    api.geTrading.get.mockClear();
    asked();
    await pass(30);
    expect(api.geTrading.get).not.toHaveBeenCalled();
    expect(asked()).toEqual([]);

    for (let n = 0; n < 4; n += 1) await open();
    expect(vi.getTimerCount()).toBe(1);
    expect(asked()).toEqual(['5m', 'latest']);
    api.geTrading.get.mockClear();
    await pass(3);
    expect(api.geTrading.get).toHaveBeenCalledTimes(alone);
    expect(asked()).toEqual([]);
  });

  describe('over a stored copy of the prices without the times of the trades', () => {
    const legacy = () => {
      const value = Object.fromEntries(Object.entries(latest(2_000_000).data).map(([id, { high, low }]) => [id, { high, low }]));
      return { prices: { value, fetchedAt: NOW - MINUTE } };
    };

    it('says nothing has loaded until the live prices are there, then shows those by itself', async () => {
      let deliver;
      const held = new Promise((resolve) => {
        deliver = resolve;
      });
      const { page, seen, asked } = await start({ cached: legacy(), answer: async (name) => (name === 'latest' ? held : averaged(2_400_000)) });
      expect(asked()).toEqual(['1h', '5m', 'latest']);
      expect(page.markup).toContain('No data yet');
      expect(page.markup).not.toMatch(/getrade-row|Time unknown|ago/);

      deliver(latest(2_400_000));
      await vi.advanceTimersByTimeAsync(1000);
      expect(page.markup).toContain(SOLD_LATER_AT);
      expect(page.markup).not.toMatch(/No data yet|Time unknown/);
      expect(seen()).toMatchObject({ latest: '&lt;1 min ago', latestOld: false, trade: '&lt;1 min ago' });
    });

    it('goes on saying so where the download fails, until one succeeds', async () => {
      const { page, network, pass } = await start({ cached: legacy(), answer: async () => {
        throw new Error('offline');
      } });
      for (let n = 0; n < 6; n += 1) {
        expect(page.markup).toContain('No data yet');
        expect(page.markup).not.toMatch(/getrade-row|Time unknown|ago/);
        await pass(1);
      }

      network.answer = null;
      await pass(5);
      expect(page.markup).toContain('getrade-row');
      expect(page.markup).not.toMatch(/No data yet|Time unknown/);
    });
  });
});
