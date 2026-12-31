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
import { openGate } from '../../main/market/open.js';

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
// A block of averages began some minutes before it is answered.
const averaged = (price, startedAgo = 8) => ({ timestamp: Math.floor(Date.now() / 1000) - startedAgo * 60, data: { ...many(100, { avgHighPrice: 10, avgLowPrice: 9, highPriceVolume: 1, lowPriceVolume: 1 }), [WHIP]: { avgHighPrice: price, avgLowPrice: price - 200_000, highPriceVolume: 400, lowPriceVolume: 400 } } });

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
  // what the network gives from the start on, in place of the wiki's own answers. opensIn: how long the
  // page takes to open where an answer does not come at once.
  async function start({ cached = {}, answer = null, opensIn = 0, watchlist = [] } = {}) {
    const requests = [];
    const network = { price: 2_000_000, answer };
    // The hour the app names is that of its request, so an answer of it is as good as the wiki's.
    const http = { getJson: vi.fn(async (url) => {
      const name = url.split('/').at(-1).split('?')[0];
      requests.push({ name, at: (Date.now() - NOW) / MINUTE });
      if (network.answer !== null) return network.answer(name);
      return name === 'latest' ? latest(network.price) : averaged(network.price);
    }) };
    const disk = { mapping: { value: { [WHIP]: { id: WHIP, name: 'Abyssal whip', icon: null, limit: 70 } }, fetchedAt: NOW }, ...cached };
    const page = { markup: '', error: null, hidden: false, busy: false, history: [] };

    const listeners = [];
    const datasets = createDatasets({
      http,
      cache: { get: async (name) => disk[name] ?? null, set: async () => {}, remove: async () => {} },
      defs: Object.fromEntries(TRADING.map((name) => [name, DATASETS[name]])),
      emit: (event) => listeners.forEach((listener) => listener(event)),
    });
    const account = { id: ID, rsn: 'Tester', mode: 'main', sections: {}, manual: { trading: { watchlist } }, revision: 1 };
    const engines = createEngines({ gate: openGate({ datasets }), store: { get: (id) => (id === ID ? account : null) }, settings: { get: () => DEFAULT_SETTINGS }, isUnlocked: () => true });
    // What crosses to the page is a copy, as over IPC.
    const api = {
      accounts: { state: async () => ({ activeId: ID }) },
      geTrading: { get: vi.fn(async () => structuredClone(await engines.geTrading(ID))) },
      data: { status: async () => datasets.status() },
    };
    const loader = createLoader({
      api,
      show: (safe, force) => {
        if (!force && renewal.defers()) return;
        Object.assign(page, { markup: toString(safe), error: null });
        page.history.push({ at: Date.now() - NOW, markup: page.markup });
        renewal.drawn();
      },
      showLoading: () => Object.assign(page, { markup: 'Loading', error: null }),
      showError: (_view, error) => Object.assign(page, { markup: '', error }),
    });
    listeners.push((event) => {
      if (reloadsOn(loader.shown().view, event) && !renewal.holds()) loader.reloadSoon();
    });
    const renewal = createRenewal({ loader, isHidden: () => page.hidden, isBusy: () => page.busy });

    const open = async (view = geTrading) => {
      const done = loader.navigate(view, {});
      renewal.navigated();
      await vi.advanceTimersByTimeAsync(opensIn);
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
      averages: box('5-minute averages')?.[0],
      averagesOld: box('5-minute averages')?.[1].includes('Out of date'),
      volumes: box('Hourly volumes')?.[0],
      volumesOld: box('Hourly volumes')?.[1].includes('Out of date'),
      trade: page.markup.match(/<td><span class="chip[^"]*">([^<]*)<\/span><\/td>/)?.[1],
    });
    const asked = () => requests.splice(0).map(({ name }) => name).sort();
    const pass = (minutes) => vi.advanceTimersByTimeAsync(minutes * MINUTE);

    await open();
    return { page, network, requests, api, open, hide, seen, asked, pass, state: () => loader.shown().state };
  }

  it('lets every shown age go on, and asks the wiki for nothing, while the prices are fresh', async () => {
    const { seen, asked, pass } = await start();
    expect(asked()).toEqual(['1h', '5m', 'latest']);
    expect(seen()).toEqual({ latest: '&lt;1 min ago', latestOld: false, averages: '&lt;1 min ago', averagesOld: false, volumes: '&lt;1 min ago', volumesOld: false, trade: '&lt;1 min ago' });

    for (const minutes of [1, 2, 3, 4]) {
      await pass(1);
      expect(seen()).toMatchObject({ latest: `${minutes} min ago`, latestOld: false, averages: `${minutes} min ago`, averagesOld: false, volumes: `${minutes} min ago` });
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

    await pass(14);
    const inBetween = asked();
    expect(inBetween).not.toContain('1h');
    expect(inBetween).not.toContain('mapping');
    // About every five minutes, not every time the page is renewed.
    expect(inBetween.filter((name) => name === 'latest')).toHaveLength(2);
    expect(seen()).toMatchObject({ latestOld: false, volumes: '14 min ago', volumesOld: false });
    expect(Number.parseInt(seen().latest.replace('&lt;', ''), 10)).toBeLessThanOrEqual(5);

    await pass(1.6);
    expect(asked().filter((name) => name === '1h')).toHaveLength(1);
    expect(seen()).toMatchObject({ volumes: '&lt;1 min ago', volumesOld: false });
  });

  it.each([
    ['fails', async () => {
      throw new Error('offline');
    }],
    ['is malformed', async () => ({ data: {} })],
  ])('keeps the ages of the last good data, marked as old, where every refresh %s, and backs off', async (_label, answer) => {
    const { page, network, requests, seen, pass } = await start();
    requests.length = 0;
    network.answer = answer;

    await pass(12);
    expect(page.error).toBeNull();
    expect(seen()).toMatchObject({ latest: '12 min ago', latestOld: true, averages: '12 min ago', averagesOld: true, volumes: '12 min ago', volumesOld: false });
    expect(page.markup).toContain('Flips are paused');
    expect(page.markup).not.toContain('getrade-row');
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
    expect(asked()).toEqual(['1h', '5m', 'latest']);
    expect(seen()).toMatchObject({ latest: '&lt;1 min ago', volumes: '&lt;1 min ago' });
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
    expect(asked()).toEqual(['1h', '5m', 'latest']);
    api.geTrading.get.mockClear();
    await pass(3);
    expect(api.geTrading.get).toHaveBeenCalledTimes(alone);
    expect(asked()).toEqual([]);
  });

  // The 5-minute averages hold the buy and sell prices to cautious levels, so no flip is listed
  // without a current copy of them. The page says why, and goes on by itself.
  describe('where the 5-minute averages are missing', () => {
    const offline = async () => {
      throw new Error('offline');
    };
    // The wiki's own answers, with that of the averages in the hands of the test.
    const wiki = (averages) => async (name) => {
      if (name === '5m') return averages();
      return name === 'latest' ? latest(2_000_000) : averaged(2_000_000);
    };
    const expectPaused = (page, title) => {
      expect(page.error).toBeNull();
      expect(page.markup).toContain(title);
      expect(page.markup).toContain('Flips are paused');
      expect(page.markup).not.toMatch(/getrade-row|No good trades|No flips pass|No data yet/);
    };
    const expectListed = (page) => {
      expect(page.markup).toContain('getrade-row');
      expect(page.markup).toContain('getrade-row');
      expect(page.markup).not.toMatch(/paused|5-minute averages are/i);
    };
    const UNAVAILABLE = 'The 5-minute averages are unavailable';
    const LOADING = 'The 5-minute averages are still loading';
    const OLD = 'The 5-minute averages are out of date';

    it('lists nothing where they cannot be fetched on the first start, and lists the flips once they can', async () => {
      const { page, network, requests, seen, pass } = await start({ answer: wiki(offline) });
      expectPaused(page, UNAVAILABLE);
      expect(seen()).toMatchObject({ latest: '&lt;1 min ago', latestOld: false, averages: 'Unavailable', volumes: '&lt;1 min ago', volumesOld: false });

      await pass(4);
      expectPaused(page, UNAVAILABLE);
      // The pauses of the registry: one minute, then two.
      expect(requests.filter(({ name }) => name === '5m').map(({ at }) => Math.floor(at))).toEqual([0, 1, 3]);

      network.answer = null;
      await pass(4);
      expectListed(page);
      expect(seen()).toMatchObject({ averagesOld: false });
      expect(Number.parseInt(seen().averages.replace('&lt;', ''), 10)).toBeLessThanOrEqual(1);
    });

    it('says they are loading while the first answer is on its way, with the other data on screen, and goes on once it is there', async () => {
      let deliver;
      const held = new Promise((resolve) => {
        deliver = resolve;
      });
      const { page, seen } = await start({ answer: wiki(() => held), opensIn: 5000 });
      expectPaused(page, LOADING);
      expect(seen()).toMatchObject({ latest: '&lt;1 min ago', averages: 'Loading…', volumes: '&lt;1 min ago' });

      deliver(averaged(2_000_000));
      await vi.advanceTimersByTimeAsync(1000);
      expectListed(page);
    });

    it('pauses once they run out and no newer ones come, while the latest prices and the hourly volumes go on by their own times', async () => {
      const { page, network, requests, seen, pass, state } = await start();
      expectListed(page);
      state().chart = { id: WHIP, lookback: '24h' };
      network.answer = wiki(offline);
      requests.length = 0;

      await pass(4.4);
      expectListed(page);
      await pass(1.2);
      expectPaused(page, OLD);
      expect(seen()).toMatchObject({ latest: '&lt;1 min ago', latestOld: false, averages: '5 min ago', averagesOld: true, volumes: '5 min ago', volumesOld: false });

      await pass(56);
      expectPaused(page, OLD);
      expect(seen()).toMatchObject({ latestOld: false, averages: '1 h ago', averagesOld: true, volumesOld: false });
      expect(Number.parseInt(seen().volumes.replace('&lt;', ''), 10)).toBeLessThanOrEqual(15);
      const times = (name) => requests.filter((request) => request.name === name).length;
      expect(times('latest')).toBeGreaterThanOrEqual(10);
      expect(times('1h')).toBe(4);

      // The wiki is back: the list returns untouched, with the chart that was open.
      network.answer = null;
      await pass(5.6);
      expectListed(page);
      expect(seen()).toMatchObject({ averagesOld: false });
      expect(page.markup).toContain('id="trading-chart"');
    });

    it('goes on listing flips, marked, where the latest prices or the hourly volumes are the ones that fail', async () => {
      const { page, network, seen, pass } = await start();
      network.answer = async (name) => (name === '5m' ? averaged(2_000_000) : offline());

      await pass(62);
      expect(page.markup).toContain('getrade-row');
      expect(page.markup).not.toMatch(/Flips are paused/);
      expect(seen()).toMatchObject({ latestOld: true, averagesOld: false, volumesOld: true });
    });

    // None of these is an answer that says nothing traded.
    it.each([
      ['no data', () => ({ data: {} })],
      ['nothing at all', () => null],
      ['a list in place of the items', () => ({ data: [] })],
      ['prices of 0', () => ({ data: many(500, { avgHighPrice: 0, avgLowPrice: 0, highPriceVolume: 0, lowPriceVolume: 0 }) })],
      ['no prices', () => ({ data: many(500, { avgHighPrice: null, avgLowPrice: null, highPriceVolume: 0, lowPriceVolume: 0 }) })],
      ['averages of three hours ago', () => averaged(2_000_000, 180)],
      ['a handful of items', () => ({ data: many(5, { avgHighPrice: 10, avgLowPrice: 9, highPriceVolume: 1, lowPriceVolume: 1 }) })],
    ])('takes an answer with %s for a failure, first or later', async (_label, answer) => {
      const first = await start({ answer: wiki(async () => answer()) });
      expectPaused(first.page, UNAVAILABLE);

      const later = await start();
      expectListed(later.page);
      later.network.answer = wiki(async () => answer());
      await later.pass(5.6);
      expectPaused(later.page, OLD);
    });

    it('keeps the list on screen while they are only being renewed', async () => {
      const { page, network, asked, seen, pass } = await start();
      asked();
      network.answer = wiki(() => new Promise((resolve) => {
        setTimeout(() => resolve(averaged(2_000_000)), 1000);
      }));
      page.history.length = 0;

      await pass(16);
      expect(asked().filter((name) => name === '5m')).toHaveLength(3);
      expect(page.history.length).toBeGreaterThan(10);
      for (const { markup } of page.history) expect(markup).toContain('getrade-row');
      expect(seen()).toMatchObject({ averagesOld: false });
    });

    // How long after the averages ran out rows were last on screen, in ms.
    const overrun = ({ page }) => {
      const at = page.history.findIndex(({ markup }) => markup.includes('Flips are paused'));
      return at === -1 ? null : page.history[at].at - 5 * MINUTE;
    };

    it('takes the list off the screen within two seconds of their time, whenever the page was opened', async () => {
      for (const later of [0, 11_000, 29_000]) {
        vi.setSystemTime(NOW);
        const made = await start();
        await made.open(plain);
        await vi.advanceTimersByTimeAsync(later);
        await made.open();
        made.network.answer = wiki(() => new Promise(() => {}));
        await made.pass(6);
        expectPaused(made.page, OLD);
        expect(overrun(made)).toBeGreaterThanOrEqual(0);
        expect(overrun(made)).toBeLessThanOrEqual(2000);
      }
    });

    it('waits no more than a few seconds longer for an open dropdown', async () => {
      const made = await start();
      made.network.answer = wiki(offline);
      made.page.busy = true;
      await made.pass(5.5);
      expectPaused(made.page, OLD);
      expect(overrun(made)).toBeLessThanOrEqual(7000);
    });

    it('shows an old list for no more than two seconds once a hidden window is seen again', async () => {
      const { page, network, hide, pass } = await start();
      hide(true);
      await pass(8 * 60);
      network.answer = () => new Promise(() => {});
      hide(false);
      await vi.advanceTimersByTimeAsync(2000);
      expectPaused(page, OLD);
    });

    // The hourly volumes have no say in the state of the averages, there or not.
    it('pauses and goes on in time while the hourly volumes hang', async () => {
      const never = () => new Promise(() => {});
      let averages = async () => averaged(2_000_000);
      const made = await start({ opensIn: 6000, answer: (name) => (name === '1h' ? never() : wiki(() => averages())(name)) });
      expect(made.page.markup).toContain('getrade-row');
      expect(made.seen()).toMatchObject({ volumes: 'Loading…', averagesOld: false });

      averages = offline;
      await made.pass(5);
      expectPaused(made.page, OLD);
      expect(overrun(made)).toBeLessThanOrEqual(2000);

      averages = async () => averaged(2_000_000);
      await made.pass(1.1);
      expect(made.page.markup).toContain('getrade-row');
    });

    it('says the hourly volumes are unavailable where they cannot be fetched, and shows no volume of 0', async () => {
      const { page, seen, pass, network } = await start({ answer: async (name) => (name === '1h' ? offline() : wiki(async () => averaged(2_000_000))(name)) });
      for (const minutes of [0, 240]) {
        await pass(minutes);
        expect(seen()).toMatchObject({ volumes: 'Unavailable', averagesOld: false });
        expect(page.markup).toContain('getrade-row');
        expect(page.markup).toContain('hourly volume unknown');
        expect(page.markup).not.toMatch(/0 \/ 0|0\/hr|0 bought|still loading|getrade-best-title/);
      }
      network.answer = null;
      await pass(61);
      expectListed(page);
    });

    it('keeps the filter for watched items through a pause', async () => {
      const { page, network, pass } = await start({ watchlist: [{ id: WHIP, addedAt: 1 }] });
      expect(page.markup).toContain('id="trading-watched"');
      network.answer = wiki(offline);
      await pass(6);
      expectPaused(page, OLD);
      expect(page.markup).toContain('id="trading-watched"');
    });

    it('pauses where the renewal is slow, and goes on once it is through', async () => {
      const { page, network, pass } = await start();
      network.answer = wiki(() => new Promise((resolve) => {
        setTimeout(() => resolve(averaged(2_000_000)), 15_000);
      }));

      await pass(5);
      await vi.advanceTimersByTimeAsync(5000);
      expectPaused(page, OLD);
      await vi.advanceTimersByTimeAsync(11_000);
      expectListed(page);
    });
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
      const { page, seen, asked } = await start({ cached: legacy(), opensIn: 5000, answer: async (name) => (name === 'latest' ? held : averaged(2_400_000)) });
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
