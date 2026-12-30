import { describe, expect, it, vi } from 'vitest';
import { LedgerError, addFill, closeTrade, emptyLedger, startTrade } from '../../../src/shared/trading/ledger.js';
import { ALERT_DEFAULTS } from '../../../src/shared/trading/alerts.js';
import { TRADING_DEFAULTS } from '../../../src/shared/trading/prefs.js';
import { createDatasets } from '../../../src/main/wiki/index.js';
import { createTradingDesk } from '../../../src/main/trading/desk.js';
import { MINUTE, NOW, avg, inputs, week } from '../../shared/trading/data.js';
import { openGate } from '../market/open.js';
import { ID, holding, playsIn, settle, specs, world } from './world.js';

const HOUR = 60 * MINUTE;

describe('the best trade of the desk', () => {
  it('is picked from the best rows, each checked once against its last week', async () => {
    const { desk, asked, timeseries } = world({ items: specs(20) });
    const view = await desk.view(ID);
    expect(view.best).toMatchObject({ state: 'ready', checked: 20, reason: null });
    expect(view.best.best.id).toBe(1);
    expect(view.best.alternatives).toHaveLength(11);
    expect(view.rows).toHaveLength(20);
    expect(asked()).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(timeseries.get).toHaveBeenCalledWith(1, '7d', { maxAgeMs: 20 * MINUTE });
  });

  it('asks for nothing more while the averages, the preferences and the open trades stay the same', async () => {
    const { desk, asked, clock, data, state } = world();
    await desk.view(ID);
    clock.now += 2 * MINUTE;
    await desk.view(ID);
    expect(asked()).toEqual([1, 2, 3]);

    data['prices-5m'] = { ...data['prices-5m'], fetchedAt: clock.now };
    await desk.view(ID);
    expect(asked()).toHaveLength(6); // the cache answers those out of memory
    state.prefs = { ...state.prefs, budget: 50_000_000 };
    await desk.view(ID);
    expect(asked()).toHaveLength(9);
  });

  it('does not hold the list up: it says that it is checking, and tells the page when it is through', async () => {
    const { desk, emit, release } = world({ hold: true });
    const first = await desk.view(ID);
    expect(first.rows).toHaveLength(3);
    expect(first.best).toMatchObject({ state: 'checking', best: null, alternatives: [] });
    expect(emit).not.toHaveBeenCalled();

    release();
    await settle();
    expect(emit).toHaveBeenCalledExactlyOnceWith('trading-checked', { accountId: ID });
    expect((await desk.view(ID)).best.state).toBe('ready');
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('says nothing afterwards to a page that has its answer already', async () => {
    const { desk, emit } = world();
    await desk.view(ID);
    await settle();
    expect(emit).not.toHaveBeenCalled();
  });

  it('tells checks that failed apart from trades that are no good, and asks again with the next averages alone', async () => {
    const { desk, state, asked, data, clock } = world();
    for (const id of [1, 2, 3]) state.broken.add(id);
    expect((await desk.view(ID)).best).toMatchObject({ state: 'unavailable', best: null, checked: 0 });
    await desk.view(ID);
    expect(asked()).toHaveLength(3);

    state.broken.clear();
    clock.now += 5 * MINUTE;
    data['prices-5m'] = { ...data['prices-5m'], fetchedAt: clock.now };
    data.prices.value = Object.fromEntries(Object.entries(data.prices.value).map(([id, entry]) => [id, { ...entry, highTime: clock.now / 1000 - 60, lowTime: clock.now / 1000 - 60 }]));
    expect((await desk.view(ID)).best.state).toBe('ready');
  });

  it('waits for the hourly volumes, and calls nothing bad before they are in', async () => {
    const { desk, data, asked } = world();
    const volumes = data['prices-1h'];
    data['prices-1h'] = null;
    const early = await desk.view(ID);
    expect(early.rows).toHaveLength(3);
    expect(early.best).toMatchObject({ state: 'paused', best: null, reason: null });
    expect(asked()).toEqual([]);
    data['prices-1h'] = volumes;
    expect((await desk.view(ID)).best.state).toBe('ready');
  });

  it('is chosen again once the latest prices are in, where it was chosen by old ones, and once only', async () => {
    const { desk, data, state, clock, asked } = world();
    const now = data.prices.value;
    // The first three prices are from before a rise: nothing to earn at them.
    data.prices = { ...data.prices, value: Object.fromEntries(Object.entries(now).map(([id, entry]) => [id, { ...entry, low: 1190, high: 1200 }])) };
    state.stale.add('prices');
    expect((await desk.view(ID)).best.state).toBe('none');
    const before = asked().length;

    data.prices = { value: now, fetchedAt: clock.now + 1 };
    state.stale.clear();
    expect((await desk.view(ID)).best).toMatchObject({ state: 'ready', best: { id: 1 } });
    expect(asked().length).toBe(before + 3);
    state.stale.add('prices');
    await desk.view(ID);
    state.stale.clear();
    await desk.view(ID);
    expect(asked().length).toBe(before + 3);
  });

  it('is chosen again once the hourly figures of now are in, where it was chosen by old ones', async () => {
    const { desk, data, state, clock, asked } = world();
    const volumes = data['prices-1h'];
    // Hours ago there was nothing in them.
    data['prices-1h'] = { ...volumes, value: Object.fromEntries(Object.entries(volumes.value).map(([id, entry]) => [id, { ...entry, avgLowPrice: 1190 }])) };
    state.stale.add('prices-1h');
    expect((await desk.view(ID)).best.state).toBe('none');
    await desk.view(ID);
    data['prices-1h'] = { ...volumes, fetchedAt: clock.now + 1 };
    state.stale.clear();
    expect((await desk.view(ID)).best).toMatchObject({ state: 'ready', best: { id: 1 } });
    expect(asked()).toHaveLength(3);
  });

  it('is chosen again once the latest prices are in, also while the hourly figures stay old', async () => {
    const { desk, data, state, clock } = world();
    const now = data.prices.value;
    data.prices = { ...data.prices, value: Object.fromEntries(Object.entries(now).map(([id, entry]) => [id, { ...entry, low: 1190, high: 1200 }])) };
    for (const name of ['prices', 'prices-1h']) state.stale.add(name);
    expect((await desk.view(ID)).best.state).toBe('none');
    data.prices = { value: now, fetchedAt: clock.now + 1 };
    state.stale.delete('prices');
    expect((await desk.view(ID)).best).toMatchObject({ state: 'ready', best: { id: 1 } });
  });

  it('is chosen again once the list of items is in', async () => {
    const { desk, data, clock } = world();
    const { mapping } = data;
    data.mapping = null;
    expect((await desk.view(ID)).best.state).toBe('none');
    data.mapping = { ...mapping, fetchedAt: clock.now + 1 };
    expect((await desk.view(ID)).best.state).toBe('ready');
  });

  it('takes no history for the last week of an item that lacks its last hours', async () => {
    const { desk, timeseries } = world();
    await desk.view(ID);
    for (const [, lookback, options] of timeseries.held.mock.calls) {
      expect(lookback).toBe('7d');
      expect(options.maxAgeMs).toBeLessThanOrEqual(HOUR);
    }
    expect(timeseries.held).toHaveBeenCalled();
  });

  it('is paused with the list, and asks for no history then', async () => {
    const { desk, data, asked } = world();
    delete data['prices-5m'];
    data['prices-5m'] = null;
    const view = await desk.view(ID);
    expect(view).toMatchObject({ rows: [], best: { state: 'paused', best: null, alternatives: [] } });
    expect(asked()).toEqual([]);
  });

  it('leaves out an item the player has an open trade in, and what the buy limit is used up for', async () => {
    const open = world({ ledger: holding(1) });
    expect((await open.desk.view(ID)).best.best.id).toBe(2);
    expect(open.asked()).toEqual([2, 3]);

    const spent = holding(1, 10_000);
    const done = { ...spent, trades: spent.trades.map((trade) => ({ ...trade, status: 'done', closedAt: NOW - MINUTE })) };
    const used = world({ ledger: done });
    const view = await used.desk.view(ID);
    expect(view.rows.find(({ id }) => id === 1)).toMatchObject({ limitLeft: 0 });
    expect(view.best.best.id).toBe(2);
  });

  it('goes on without the trades when their file cannot be read, and says so', async () => {
    const { desk, trades } = world();
    trades.get.mockRejectedValue(Object.assign(new Error('locked'), { code: 'EBUSY' }));
    const view = await desk.view(ID);
    expect(view.best.state).toBe('ready');
    expect(view.tradesFailed).toBe(true);
  });

  it('comes with the settings of the alerts and whether the introduction was seen', async () => {
    const { desk, state } = world();
    expect(await desk.view(ID)).toMatchObject({ introSeen: false, alerts: ALERT_DEFAULTS });
    state.other = { tradingIntroSeen: true, tradingAlerts: { ...ALERT_DEFAULTS, enabled: true } };
    expect(await desk.view(ID)).toMatchObject({ introSeen: true, alerts: { ...ALERT_DEFAULTS, enabled: true }, best: { state: 'ready' } });
  });

  it('answers with the same view until something changes', async () => {
    const { desk } = world();
    const first = await desk.view(ID);
    expect(await desk.view(ID)).toBe(first);
  });
});

// What the player asked for: a million by default is what a trade should bring, and the best there are are shown all the same.
describe('the profit wanted of a trade', () => {
  const least = TRADING_DEFAULTS.minTradeProfit;
  // Trades like the ones above, but of a thousand times the price.
  const dear = (id, units) => ({ id, name: `Dear ${id}`, low: 1_000_000, high: 1_100_000, limit: 100, avg5m: avg(1_100_000, 1_000_000, units, units), avg1h: avg(1_100_000, 1_000_000, units * 12, units * 12) });

  it('keeps no good trade from being checked and shown: it says which ones reach it', async () => {
    const { desk, asked } = world({ items: specs(3), prefs: { minTradeProfit: 100_000_000 } });
    const { best } = await desk.view(ID);
    expect(asked()).toEqual([1, 2, 3]);
    expect(best).toMatchObject({ state: 'ready', best: { id: 1, reaches: false }, checked: 3, reason: null });
    expect(best.alternatives.map(({ id, reaches }) => [id, reaches])).toEqual([[2, false], [3, false]]);
  });

  it('puts the trade that brings the most gp first, not the one with the best return', async () => {
    const { desk } = world({ items: [...specs(3), dear(9, 20)], prefs: { budget: 300_000_000, minTradeProfit: least } });
    const { best } = await desk.view(ID);
    expect(best.best).toMatchObject({ id: 9, profitPerHour: expect.any(Number), riskLevel: { level: expect.any(String), why: expect.any(String) } });
    expect(best.best.expectedProfit).toBeGreaterThanOrEqual(least);
    expect(best.best.capital).toBeLessThanOrEqual(300_000_000);
  });

  it('is looked for again as soon as a price that moved leaves a profit', async () => {
    const { desk, data, clock, asked } = world({ items: [{ ...dear(9, 20), high: 1_021_000, past: { low: 1_000_000, high: 1_100_000 } }], prefs: { budget: 300_000_000, minTradeProfit: least } });
    expect((await desk.view(ID)).best.state).toBe('none');
    expect(asked()).toEqual([]);
    clock.now += MINUTE;
    data.prices = { value: inputs([dear(9, 20)], clock.now).latest, fetchedAt: clock.now };
    expect((await desk.view(ID)).best).toMatchObject({ state: 'ready', best: { id: 9 } });
    expect(asked()).toEqual([9]);
  });

  it('is no reason to call one item bad that is looked up', async () => {
    const { desk } = world({ prefs: { minTradeProfit: 100_000_000 } });
    expect(await desk.item(ID, 1)).toMatchObject({ verdict: { good: true, code: null }, trade: { reaches: false } });
  });
});

// Before, the same first rows were checked over and over, and the rest of the list never.
describe('the rounds of checks', () => {
  // The first `bad` of them look best and had no margin until a day ago.
  const items = (count, bad) => specs(count).map((item, i) => (i < bad ? { ...item, days: week((hour) => (hour < 150 ? avg(1005, 1000, 6000, 6000) : avg(1200, 1000, 6000, 6000))) } : item));
  const nextRound = ({ clock, data }, ms = 5 * MINUTE) => {
    clock.now += ms;
    data['prices-5m'] = { ...data['prices-5m'], fetchedAt: clock.now };
    const time = clock.now / 1000 - 60;
    data.prices = { value: Object.fromEntries(Object.entries(data.prices.value).map(([id, entry]) => [id, { ...entry, highTime: time, lowTime: time }])), fetchedAt: clock.now };
  };

  it('go further down the list each time, past what did not pass, and count all of it', async () => {
    const at = world({ items: items(80, 36) });
    expect((await at.desk.view(ID)).best).toMatchObject({ state: 'none', checked: 36, refused: { new: 36 } });
    expect(at.asked()).toHaveLength(36);
    nextRound(at);
    const { best } = await at.desk.view(ID);
    expect(at.asked().slice(36)).toEqual(Array.from({ length: 36 }, (_, i) => i + 37));
    expect(best).toMatchObject({ state: 'ready', best: { id: 37 }, checked: 72, refused: { new: 36 } });
    // Those that passed keep their place, and the rest of the list follows. None is looked for twice in half an hour.
    nextRound(at);
    await at.desk.view(ID);
    expect(at.asked().slice(72)).toEqual(Array.from({ length: 36 }, (_, i) => i + 37));
  });

  it('look again after half an hour at what did not pass', async () => {
    const at = world({ items: items(40, 36) });
    await at.desk.view(ID);
    nextRound(at);
    await at.desk.view(ID);
    expect(at.asked().slice(36)).toEqual([37, 38, 39, 40]);
    nextRound(at, 31 * MINUTE);
    await at.desk.view(ID);
    expect(at.asked().slice(40)).toEqual([37, 38, 39, 40, ...Array.from({ length: 32 }, (_, i) => i + 1)]);
  });

  it('do not hold a refusal by old prices against an item', async () => {
    const at = world({ items: items(3, 3) });
    at.state.stale.add('prices');
    await at.desk.view(ID);
    at.state.stale.clear();
    nextRound(at);
    await at.desk.view(ID);
    expect(at.asked()).toEqual([1, 2, 3, 1, 2, 3]);
  });

  it('start anew for another budget', async () => {
    const at = world({ items: items(40, 36) });
    await at.desk.view(ID);
    at.state.prefs = { ...at.state.prefs, budget: 50_000_000 };
    expect((await at.desk.view(ID)).best.checked).toBe(36);
    expect(at.asked().slice(36, 40)).toEqual([1, 2, 3, 4]);
  });

  it('leave what passed on the page while the next one is on its way, and tell the page when it is through', async () => {
    const at = world({ hold: true });
    await at.desk.view(ID);
    at.release();
    await settle();
    expect((await at.desk.view(ID)).best).toMatchObject({ state: 'ready', renewing: false });
    at.emit.mockClear();

    nextRound(at);
    expect((await at.desk.view(ID)).best).toMatchObject({ state: 'ready', best: { id: 1 }, renewing: true });
    at.release();
    await settle();
    expect(at.emit).toHaveBeenCalledExactlyOnceWith('trading-checked', { accountId: ID });
    expect((await at.desk.view(ID)).best).toMatchObject({ state: 'ready', renewing: false });
  });
});

// A trade is for hours, and what was recommended this morning may be on its way down by noon.
describe('what was recommended and falls since', () => {
  const at = async (over = {}) => {
    const made = world({ ...over });
    await made.desk.view(ID);
    // What it costs now is said by the 5-minute averages and those of the last hour.
    const put = (name, id, low, high) => { made.data[name] = { value: { ...made.data[name].value, [id]: avg(high, low, 6000, 6000) }, fetchedAt: made.clock.now }; };
    const price = (id, low, high, ms = 5 * MINUTE) => {
      made.clock.now += ms;
      for (const name of ['prices-5m', 'prices-1h']) put(name, id, low, high);
    };
    return { ...made, price, put };
  };

  it('is told with how far, from the price it was recommended at', async () => {
    const { desk, price, clock } = await at();
    expect(await desk.sinking(ID)).toEqual([]);
    price(1, 900, 1080);
    const found = await desk.sinking(ID);
    expect(found).toMatchObject([{ id: 1, kind: 'sinking', name: 'Item 1', before: 1100, price: 990, since: NOW }]);
    expect(found[0].fall).toBeCloseTo(0.1);
    expect(clock.now).toBeGreaterThan(NOW);
  });

  it('is measured from the highest price it was recommended at in the last half day', async () => {
    const { desk, price } = await at();
    price(1, 965, 1158);
    await desk.view(ID);
    // By the lower price it was recommended at last it would be down 4%.
    price(1, 926, 1112);
    expect(await desk.sinking(ID)).toMatchObject([{ id: 1, before: 1100, price: 1019, since: NOW }]);
  });

  // Many an item swings that far within the hour, and was recommended for it.
  it('is told where five minutes and the last hour both say so, and not where one of them does', async () => {
    for (const name of ['prices-5m', 'prices-1h']) {
      const { desk, put } = await at();
      put(name, 1, 850, 1020);
      expect(await desk.sinking(ID), name).toEqual([]);
    }
    const { desk, put, price } = await at();
    // Nor from the top of a swing: the hour said 1,100 when these five minutes said 1,200.
    price(1, 1000, 1200);
    put('prices-5m', 1, 1000, 1400);
    const { best, alternatives } = (await desk.view(ID)).best;
    expect([best, ...alternatives].map(({ id }) => id)).toContain(1);
    price(1, 935, 1125);
    expect(await desk.sinking(ID)).toEqual([]);
  });

  it('is not told for less than 1 gp, which is a large part of a cheap item', async () => {
    const cheap = { ...specs(1)[0], low: 4, high: 6, limit: 50_000, avg5m: avg(6, 4, 50_000, 50_000), avg1h: avg(6, 4, 600_000, 600_000), days: week(() => avg(6, 4, 600_000, 600_000)) };
    const { desk, price } = await at({ items: [cheap] });
    expect((await desk.view(ID)).best.best).toMatchObject({ id: 1 });
    price(1, 3.6, 5);
    expect(await desk.sinking(ID)).toEqual([]);
    price(1, 3, 5);
    expect(await desk.sinking(ID)).toMatchObject([{ id: 1, before: 5, price: 4 }]);
  });

  it('is not measured from a price it was recommended at before that', async () => {
    // Its week goes on, so that it is recommended again in the evening.
    const days = week(() => avg(1200, 1000, 6000, 6000), NOW + 13 * HOUR);
    const { desk, price, data, clock } = await at({ items: specs(1).map((item) => ({ ...item, days })) });
    price(1, 965, 1158, 13 * HOUR);
    const seconds = Math.floor(clock.now / 1000);
    data.prices = { value: { 1: { ...data.prices.value[1], highTime: seconds, lowTime: seconds } }, fetchedAt: clock.now };
    expect((await desk.view(ID)).best.best).toMatchObject({ id: 1 });
    price(1, 926, 1112);
    expect(await desk.sinking(ID)).toEqual([]);
  });

  it('is not told for less than 7%, nor for an item that was never recommended', async () => {
    const { desk, price } = await at({ items: [...specs(2), { ...specs(3)[2], days: week((hour) => (hour < 150 ? avg(1005, 1000, 6000, 6000) : avg(1200, 1000, 6000, 6000))) }] });
    price(1, 935, 1125);
    price(3, 500, 600);
    expect(await desk.sinking(ID)).toEqual([]);
  });

  it('is told of an item the player has bought since as well, and of none that was recommended a day ago', async () => {
    const { desk, price, state } = await at();
    state.ledger = holding(1);
    price(1, 900, 1080);
    expect((await desk.sinking(ID)).map(({ id }) => id)).toEqual([1]);
    price(1, 900, 1080, 25 * HOUR);
    expect(await desk.sinking(ID)).toEqual([]);
  });

  it('is not told while the prices of now are not there, nor to one who may not trade', async () => {
    const { desk, price, state } = await at();
    price(1, 900, 1080);
    state.stale.add('prices-5m');
    expect(await desk.sinking(ID)).toEqual([]);
    state.stale.clear();
    state.unlocked = false;
    expect(await desk.sinking(ID)).toEqual([]);
  });
});

describe('the prices that fell', () => {
  // A price over the last week in steps of an hour: 1,000,000 until `since` hours ago, then what at(hours ago) says.
  const days = (at, since) => Array.from({ length: 168 }, (_, i) => {
    const ago = 167 - i;
    const price = ago < since ? at(ago) : 1_000_000 * (Math.floor(ago / 12) % 2 === 0 ? 1.005 : 0.995);
    return { timestamp: Math.floor(NOW / 1000) - ago * 3600 - 60, ...avg(price * 1.01, price * 0.99, 200, 200) };
  });
  const fallen = (id, over = {}) => ({ id, name: `Fallen ${id}`, low: 842_000, high: 858_000, limit: 70, avg5m: avg(858_000, 842_000, 20, 20), avg1h: avg(858_000, 842_000, 240, 240), days: days(() => 850_000, 16), ...over });
  const day = Object.fromEntries([1, 2, 3, 4].map((id) => [id, { high: 1_010_000, low: 990_000 }]));
  const prefs = { budget: 300_000_000, minTradeProfit: 1_000_000 };

  it('are told apart: one that still falls has no price to buy at, one that has steadied is a possible buy', async () => {
    const items = [fallen(1), fallen(2, { days: days((ago) => 850_000 + ago * 15_000, 9) }), fallen(3, { days: days(() => 990_000, 1) })];
    const { desk, asked } = world({ items, day, prefs });
    const found = await desk.drops(ID);
    expect(found.map(({ id, kind }) => [id, kind]).toSorted()).toEqual([[1, 'steady'], [2, 'falling']]);
    const [steady, falling] = [1, 2].map((id) => found.find((drop) => drop.id === id));
    expect(steady.potentialProfit).toBeGreaterThanOrEqual(prefs.minTradeProfit);
    expect(steady.capital).toBeLessThanOrEqual(prefs.budget);
    expect(falling).toMatchObject({ buy: null, sell: null, quantity: null, expectedProfit: null });
    expect(asked().toSorted()).toEqual([1, 2, 3]);
  });

  it('are asked for their last days only where the price is well below that of a day ago', async () => {
    const { desk, timeseries } = world({ items: [fallen(1), ...specs(1).map((item) => ({ ...item, id: 4 }))], day: { ...day, 4: { high: 1200, low: 1000 } }, prefs });
    await desk.drops(ID);
    expect(timeseries.get.mock.calls).toEqual([[1, '7d', { maxAgeMs: 20 * MINUTE }]]);
  });

  it('are left out where they cannot bring the least profit, and where the player has an open trade in them', async () => {
    const small = world({ items: [fallen(1)], day, prefs: { ...prefs, budget: 2_000_000 } });
    expect(await small.desk.drops(ID)).toEqual([]);
    const open = world({ items: [fallen(1)], day, prefs, ledger: holding(1) });
    expect(await open.desk.drops(ID)).toEqual([]);
    expect(open.asked()).toEqual([]);
  });

  it('are none while they cannot be told: without the prices of a day ago or of now, and where the days do not come', async () => {
    expect(await world({ items: [fallen(1)], prefs }).desk.drops(ID)).toEqual([]);
    const old = world({ items: [fallen(1)], day, prefs });
    old.state.stale.add('prices');
    expect(await old.desk.drops(ID)).toEqual([]);
    const offline = world({ items: [fallen(1)], day, prefs });
    offline.state.broken.add(1);
    expect(await offline.desk.drops(ID)).toEqual([]);
  });

  it('are nobody\'s who may not trade: nothing is asked for', async () => {
    for (const over of [{ mode: 'ironman' }, { unlocked: false }, { file: playsIn(['hardcore']) }]) {
      const { desk, dayPrices, asked } = world({ items: [fallen(1)], day, prefs, ...over });
      expect(await desk.drops(ID)).toEqual([]);
      expect(dayPrices.ask).not.toHaveBeenCalled();
      expect(asked()).toEqual([]);
    }
  });

  it('come with the alerts that were sent, the newest first and twenty at the most, on the page of that account alone', async () => {
    const { desk } = world();
    expect((await desk.view(ID)).recentAlerts).toEqual([]);
    for (let i = 0; i < 25; i += 1) desk.noteAlert(ID, { key: `flip-1-${i}` });
    desk.noteAlert('hash:2', { key: 'other' });
    const { recentAlerts } = await desk.view(ID);
    expect(recentAlerts).toHaveLength(20);
    expect([recentAlerts[0].key, recentAlerts.at(-1).key]).toEqual(['flip-1-24', 'flip-1-5']);
  });
});

describe('who the desk answers', () => {
  const calls = (desk) => [desk.view(ID), desk.item(ID, 1), desk.search(ID, 'item'), desk.trades(ID), desk.series(ID, 1, '24h'), desk.start(ID, { itemId: 1 }), desk.record(ID, { tradeId: 't1', side: 'buy', quantity: 1, price: 1 })];

  it.each(['ironman', 'hardcore', 'ultimate', 'group'])('no %s account, whether or not the app is unlocked', async (mode) => {
    for (const unlocked of [true, false]) {
      const { desk, read, timeseries, trades } = world({ mode, unlocked });
      for (const answer of await Promise.all(calls(desk))) expect(answer).toEqual({ ironman: true });
      for (const spy of [read, timeseries.get, trades.get, trades.change]) expect(spy).not.toHaveBeenCalled();
    }
  });

  it('not while the app is locked', async () => {
    const { desk, read, timeseries, trades } = world({ unlocked: false });
    for (const answer of await Promise.all(calls(desk))) expect(answer).toEqual({ locked: true });
    for (const spy of [read, timeseries.get, trades.get, trades.change]) expect(spy).not.toHaveBeenCalled();
  });

  it('with null for an account there is none of', async () => {
    const { desk } = world();
    expect(await desk.view('hash:2')).toBeNull();
    expect(await desk.trades('hash:2')).toBeNull();
  });
});

describe('one item', () => {
  it('comes with its checked plan and a verdict in words, also where the filters hide it', async () => {
    const { desk } = world({ prefs: { minProfit: 1_000_000 } });
    expect((await desk.view(ID)).rows).toEqual([]);
    const answer = await desk.item(ID, 2);
    expect(answer).toMatchObject({ accountId: ID, item: { id: 2, name: 'Item 2', geLimit: 10_000 }, verdict: { good: true, code: null } });
    expect(answer.trade).toMatchObject({ id: 2, buy: expect.any(Number), sell: expect.any(Number), quantity: expect.any(Number) });
  });

  it('comes without a plan where there are no prices, or its history cannot be fetched', async () => {
    const silent = world({ items: [...specs(1), { id: 9, name: 'Quiet', low: null, high: null }] });
    expect(await silent.desk.item(ID, 9)).toMatchObject({ item: { id: 9, name: 'Quiet' }, trade: null, verdict: { good: false, code: 'no-price' } });

    const offline = world();
    offline.state.broken.add(1);
    const answer = await offline.desk.item(ID, 1);
    expect(answer).toMatchObject({ trade: null, verdict: { good: false, code: 'unchecked' }, prices: { buy: expect.any(Number), sell: expect.any(Number) } });
  });

  it('asks for a history that failed again after a while, not at every reload of the page', async () => {
    const { desk, state, asked, clock } = world();
    state.broken.add(1);
    for (let i = 0; i < 4; i += 1) {
      expect((await desk.item(ID, 1)).verdict.code).toBe('unchecked');
      clock.now += 20_000;
    }
    expect(asked()).toEqual([1]);
    state.broken.clear();
    clock.now += MINUTE;
    expect((await desk.item(ID, 1)).verdict.good).toBe(true);
    expect(asked()).toEqual([1, 1]);
  });

  it('is judged by the history the list goes by where a newer one does not come', async () => {
    const { desk, state, clock } = world();
    expect((await desk.view(ID)).best.best.id).toBe(1);
    state.broken.add(1);
    for (let i = 0; i < 3; i += 1) {
      expect((await desk.item(ID, 1)).verdict).toMatchObject({ good: true });
      clock.now += 30_000;
    }
  });

  it('names the prices of the plan, where there is one', async () => {
    // The last ones were sold cheaper than they have been all day.
    const { desk } = world({ items: [{ ...specs(1)[0], low: 960, past: { low: 1000, high: 1200 } }] });
    const { prices, trade } = await desk.item(ID, 1);
    expect(trade.buy).toBeGreaterThanOrEqual(1000);
    expect(prices).toEqual({ buy: trade.buy, sell: trade.sell });
  });

  it('is null for one the game does not trade', async () => {
    const { desk } = world();
    for (const id of [77, 0]) expect(await desk.item(ID, id)).toBeNull();
  });
});

describe('search', () => {
  it('finds items by a part of their name: those that start with it first, then the shorter names', async () => {
    const names = ['Rune platebody', 'Nature rune', 'Runite ore', 'Lobster'];
    const { desk } = world({ items: names.map((name, i) => ({ id: i + 1, name, low: 1, high: 2, limit: 5 })) });
    expect((await desk.search(ID, ' RUN ')).map(({ name }) => name)).toEqual(['Runite ore', 'Rune platebody', 'Nature rune']);
    expect(await desk.search(ID, 'zzz')).toEqual([]);
    expect(await desk.search(ID, '  ')).toEqual([]);
  });

  it('gives twenty at the most', async () => {
    const { desk } = world({ items: specs(50) });
    const found = await desk.search(ID, 'item');
    expect(found).toHaveLength(20);
    expect(found[0]).toEqual({ id: 1, name: 'Item 1', icon: expect.anything() });
  });
});

describe('the recorded trades', () => {
  it('come with what they earned, what they are worth now and the price that breaks even', async () => {
    const { desk } = world({ ledger: holding(1, 100) });
    const { open, finished, statistics, accountId } = await desk.trades(ID);
    expect(accountId).toBe(ID);
    expect(finished).toEqual([]);
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ id: 't1', itemId: 1, figures: { held: 100, heldCost: 100_000, breakEven: 1020 } });
    // The cautious sell price of the list, after tax.
    expect(open[0].now.sell).toBeLessThanOrEqual(1200);
    expect(open[0].figures.unrealized).toBe(100 * (open[0].now.sell - Math.floor(open[0].now.sell / 50)) - 100_000);
    expect(statistics).toMatchObject({ open: 1, completed: 0, tiedUp: 100_000, realized: { today: 0, all: 0 } });
  });

  it('do not know what is held is worth without current prices, and never call it nothing', async () => {
    const { desk, data } = world({ ledger: holding(1) });
    data.prices = null;
    data['prices-5m'] = null;
    const { open, statistics } = await desk.trades(ID);
    expect(open[0]).toMatchObject({ now: null, figures: { unrealized: null } });
    expect(statistics).toMatchObject({ unrealized: null, unpriced: 1 });
  });

  it('are started from the plan the page showed, with the name and the tax rule of the item itself', async () => {
    const { desk, state } = world();
    const { trade } = await desk.start(ID, { itemId: 2, plan: { buy: 1010, sell: 1190, quantity: 50 } });
    expect(trade).toMatchObject({ itemId: 2, name: 'Item 2', exempt: false, status: 'open', plan: { buy: 1010, sell: 1190, quantity: 50 } });
    expect(state.ledger.trades).toHaveLength(1);
    expect(await desk.start(ID, { itemId: 77 })).toEqual({ error: 'no-item' });
  });

  it('take buys and sales, one back at a time, and are finished, opened again and deleted', async () => {
    const { desk, state } = world();
    const { trade } = await desk.start(ID, { itemId: 1, plan: null });
    const change = async (work) => (await work).trade;
    const bought = await change(desk.record(ID, { tradeId: trade.id, side: 'buy', quantity: 10, price: 1000 }));
    expect(bought.figures).toMatchObject({ bought: 10, breakEven: 1020 });
    await change(desk.record(ID, { tradeId: trade.id, side: 'sell', quantity: 4, price: 1100 }));
    const [sale] = state.ledger.trades[0].sells;
    expect((await change(desk.takeBack(ID, { tradeId: trade.id, fillId: sale.id }))).figures.sold).toBe(0);
    expect((await change(desk.finish(ID, { tradeId: trade.id }))).status).toBe('done');
    expect((await change(desk.reopen(ID, { tradeId: trade.id }))).status).toBe('open');
    await desk.remove(ID, { tradeId: trade.id });
    expect(state.ledger.trades).toEqual([]);
  });

  it('say why a change was refused, by a code, and keep other faults apart', async () => {
    const { desk, trades } = world({ ledger: holding(1, 5) });
    expect(await desk.record(ID, { tradeId: 't1', side: 'sell', quantity: 6, price: 1100 })).toEqual({ error: 'too-many-sold' });
    trades.change.mockRejectedValueOnce(Object.assign(new Error('refused'), { code: 'newer-file' }));
    expect(await desk.finish(ID, { tradeId: 't1' })).toEqual({ error: 'newer-file' });
    trades.change.mockRejectedValueOnce(Object.assign(new Error('C:/somewhere/secret.json'), { code: 'EBUSY' }));
    expect(await desk.finish(ID, { tradeId: 't1' })).toEqual({ error: 'not-saved' });
    expect(new LedgerError('full').code).toBe('full');
  });

  it('keep every open one in the list and in the count, whatever item the history is narrowed to', async () => {
    const first = holding(1);
    const { desk } = world({ ledger: { ...first, trades: [...first.trades, { ...first.trades[0], id: 't2' }] } });
    expect((await desk.trades(ID, { itemId: 2 })).open.map(({ id }) => id).toSorted()).toEqual(['t1', 't2']);
    expect(await desk.view(ID)).toMatchObject({ openItems: [1], openTrades: 2 });
  });

  it('list the last finished ones, and all of one item when asked', async () => {
    let ledger = emptyLedger();
    for (let i = 0; i < 60; i += 1) {
      const at = NOW - (100 - i) * MINUTE;
      ledger = startTrade(ledger, { itemId: 1 + (i % 2), name: `Item ${1 + (i % 2)}` }, { now: at, id: `t${i}` }).ledger;
      ledger = addFill(ledger, `t${i}`, 'buy', { quantity: 1, price: 1000 }, { now: at, id: `b${i}` }).ledger;
      ledger = { ...ledger, trades: ledger.trades.map((trade) => ({ ...trade, status: 'done', closedAt: trade.closedAt ?? at })) };
    }
    const { desk } = world({ ledger });
    const all = await desk.trades(ID);
    expect(all.finished).toHaveLength(50);
    expect(all.finished[0].id).toBe('t59');
    expect(all).toMatchObject({ finishedCount: 60, itemId: null });
    const one = await desk.trades(ID, { itemId: 2 });
    expect(one).toMatchObject({ finishedCount: 30, itemId: 2 });
    expect(one.finished.every(({ itemId }) => itemId === 2)).toBe(true);
    expect(one.statistics.completed).toBe(60);
    expect((await desk.trades(ID, { all: true })).finished).toHaveLength(60);

    // The one that is open on the page is always there, whatever the history is narrowed to.
    const shown = async (options) => (await desk.trades(ID, options)).finished.map(({ id }) => id);
    expect((await shown({ itemId: 2, tradeId: 't0' })).at(-1)).toBe('t0');
    expect(await shown({ itemId: 2, tradeId: 't0' })).toHaveLength(31);
    expect(await shown({ tradeId: 't3' })).toHaveLength(51);
    expect(await shown({ tradeId: 't59' })).toHaveLength(50);
    expect(await shown({ tradeId: 'gone' })).toHaveLength(50);
    expect(await desk.trades(ID, { itemId: 2, tradeId: 't0' })).toMatchObject({ finishedCount: 30, itemId: 2 });
  });
});

describe('look, for the alerts', () => {
  it('waits for the checks and gives the trades that passed', async () => {
    const { desk, release } = world({ hold: true });
    const looking = desk.look(ID);
    const late = setTimeout(release, 60); // longer than a page waits
    expect((await looking).map(({ id }) => id)).toEqual([1, 2, 3]);
    clearTimeout(late);
  });

  it('gives none to an account that may not use it, or where nothing is good enough', async () => {
    expect(await world({ mode: 'ironman' }).desk.look(ID)).toEqual([]);
    expect(await world({ unlocked: false }).desk.look(ID)).toEqual([]);
    expect(await world({ prefs: { minProfit: 1_000_000 } }).desk.look(ID)).toEqual([]);
  });

  it('says that it cannot tell while there is no list, or only one by old prices', async () => {
    for (const missing of ['prices-5m', 'prices-1h', 'prices']) {
      const paused = world();
      paused.data[missing] = null;
      expect(await paused.desk.look(ID), missing).toBeNull();
    }
    const old = world();
    old.state.stale.add('prices');
    expect(await old.desk.look(ID)).toBeNull();
    // A history would be of no use to it then.
    expect(old.asked()).toEqual([]);
  });

  // The registry of the app itself, whose copies run out: every download takes a moment, and that of the
  // latest prices the longest.
  it('judges by prices of now, also when nothing else has asked for any since the last look', async () => {
    const good = world({ items: specs(4) });
    const { clock } = good;
    const at = (value) => Object.fromEntries(Object.entries(value).map(([id, entry]) => [id, { ...entry, highTime: Math.floor(clock.now / 1000) - 60, lowTime: Math.floor(clock.now / 1000) - 60 }]));
    const after = (ms, make) => () => new Promise((resolve) => { setTimeout(() => resolve(make()), ms); });
    const defs = {
      mapping: { ttlMs: 24 * 60 * MINUTE, load: async () => good.data.mapping.value },
      prices: { ttlMs: 5 * MINUTE, load: after(40, () => at(good.data.prices.value)) },
      'prices-1h': { ttlMs: 60 * MINUTE, load: after(5, () => good.data['prices-1h'].value) },
      'prices-5m': { ttlMs: 5 * MINUTE, load: after(5, () => good.data['prices-5m'].value) },
    };
    const registry = createDatasets({ http: {}, cache: { get: async () => null, set: async () => {}, remove: async () => {} }, now: () => clock.now, defs });
    const read = async (names, options) => Object.fromEntries(await Promise.all(names.map(async (name) => [name, await registry.get(name, options)])));
    const { desk, clock: moving } = world({ items: specs(4), source: { read, status: registry.status } });
    for (let i = 0; i < 4; i += 1) {
      const found = await desk.look(ID);
      expect(found.map(({ id }) => id), `look ${i}`).toEqual([1, 2, 3, 4]);
      expect(Math.max(found[0].freshness.highAgeMs, found[0].freshness.lowAgeMs)).toBeLessThan(2 * MINUTE);
      clock.now += 60 * MINUTE;
      moving.now += 60 * MINUTE;
    }
  });
});

// The prices are those of the main game. A character of the Hardcore Worlds, and one of whom nobody knows where it plays, gets
// no advice from them, and what it traded is counted nowhere.
describe('an account outside the main game', () => {
  const ELSEWHERE = [['hardcore'], ['unknown']];
  const inHardcore = { file: playsIn(['hardcore']) };
  // A trade of 100 items bought at 1,000 and sold at `sell`, begun and over at \`at\`.
  const done = (ledger, id, { at, itemId = 1, sell }) => {
    const started = startTrade(ledger, { itemId, name: `Item ${itemId}`, icon: null, exempt: false, plan: { buy: 1000, sell, quantity: 100 } }, { now: at, id }).ledger;
    const bought = addFill(started, id, 'buy', { quantity: 100, price: 1000 }, { now: at, id: `${id}b` }).ledger;
    return addFill(bought, id, 'sell', { quantity: 100, price: sell }, { now: at + 1, id: `${id}s` }).ledger;
  };

  it('cannot be asked about without a gate or without the market files', () => {
    const parts = { gate: openGate({ datasets: { get: async () => null, refresh: async () => {}, status: () => [] } }), marketFile: () => playsIn(['main']) };
    expect(() => createTradingDesk({ ...parts })).not.toThrow();
    for (const name of Object.keys(parts)) expect(() => createTradingDesk({ ...parts, [name]: undefined }), name).toThrow(TypeError);
  });

  it.each(ELSEWHERE)('is told so in the market %s, before the lock and after the ironman', async (market) => {
    for (const unlocked of [true, false]) {
      const { desk, read, timeseries } = world({ file: playsIn([market]), unlocked });
      const told = { noPrices: expect.objectContaining({ market }) };
      expect(await desk.view(ID)).toEqual(told);
      expect(await desk.series(ID, 1, '24h')).toEqual(told);
      expect(desk.refusal(ID)).toEqual(told);
      expect(await desk.look(ID)).toEqual([]);
      for (const spy of [read, timeseries.get, timeseries.held]) expect(spy).not.toHaveBeenCalled();
    }
    expect(await world({ file: playsIn([market]), mode: 'ironman' }).desk.view(ID)).toEqual({ ironman: true });
  });

  it('is a matter of premium where nothing is said of prices: the trades, an item, the search', async () => {
    const { desk } = world({ ...inHardcore, unlocked: false });
    for (const answer of await Promise.all([desk.trades(ID), desk.item(ID, 1), desk.search(ID, 'item'), desk.start(ID, { itemId: 1 })])) expect(answer).toEqual({ locked: true });
  });

  it.each(ELSEWHERE)('has a page for each item, where a trade is written down, without a word of prices: %s', async (market) => {
    const { desk, read, asked } = world({ file: playsIn([market]) });
    expect(await desk.item(ID, 2)).toEqual({
      accountId: ID, item: { id: 2, name: 'Item 2', icon: '2.png', geLimit: 10_000, limitLeft: null }, prices: null, trade: null, verdict: null,
      noPrices: expect.objectContaining({ market }),
    });
    expect(await desk.item(ID, 77)).toBeNull();
    expect(await desk.search(ID, 'item 2')).toHaveLength(1);
    expect(new Set(read.mock.calls.flatMap(([names]) => names))).toEqual(new Set(['mapping']));
    // One of the main game asks for the last day of the item here.
    expect(asked()).toEqual([]);
    const main = world();
    await main.desk.item(ID, 2);
    expect(main.asked()).toContain(2);
  });

  it('is refused after the wait for the list of items as before it', async () => {
    const { desk, read, state } = world(inHardcore);
    const real = read.getMockImplementation();
    read.mockImplementationOnce(async (...asked) => {
      state.unlocked = false;
      return real(...asked);
    });
    expect(await desk.item(ID, 2)).toEqual({ locked: true });
  });

  it('says where the character plays beside the trades, and of each whether the player named its market', async () => {
    const ledger = done(holding(1, 100), 't2', { at: NOW - HOUR, itemId: 2, sell: 1200 });
    const { desk, state, play } = world({ ledger });
    const about = (itemId) => ({ side: null, itemId, price: null, total: null, at: null });
    const wordsIn = (answer) => Object.fromEntries([...answer.open, ...answer.finished, ...answer.elsewhere].map(({ id, wordId }) => [id, wordId]));
    const before = await desk.trades(ID);
    expect(before).toMatchObject({ noPrices: null, marketView: { market: 'main' } });
    expect(wordsIn(before)).toEqual({ t1: null, t2: null });
    play(['hardcore'], ['main', NOW - 30 * MINUTE]);
    state.file = { ...state.file, records: { t1: { period: 'p2', about: about(1) }, t2: { period: 'gone', about: about(2) } } };
    const moved = await desk.trades(ID);
    expect(moved.open.map(({ id }) => id)).toEqual(['t1']);
    expect(moved.elsewhere.map(({ id }) => id)).toEqual(['t2']);
    expect(wordsIn(moved)).toEqual({ t1: 't1', t2: null });
    // Of a trade that stands beside the sums as well: the player said it was on Hardcore Worlds.
    state.file = { ...state.file, records: { t2: { period: 'p1', about: about(2) } } };
    const said = await desk.trades(ID);
    expect(said.elsewhere.map(({ id, market }) => [id, market])).toContainEqual(['t2', 'hardcore']);
    expect(wordsIn(said).t2).toBe('t2');
    play(['hardcore']);
    expect((await desk.trades(ID)).marketView).toMatchObject({ market: 'hardcore' });
  });

  it('has every trade beside the sums, with what was paid and no figure', async () => {
    const { desk, read } = world({ ...inHardcore, ledger: done(holding(1, 100), 't2', { at: NOW - HOUR, itemId: 2, sell: 1200 }) });
    const answer = await desk.trades(ID);
    expect(answer).toMatchObject({ accountId: ID, noPrices: { market: 'hardcore' }, open: [], finished: [], finishedCount: 0, statistics: null, elsewhereCount: 2 });
    expect(answer.elsewhere.map(({ id, market, status }) => [id, market, status])).toEqual([['t1', 'hardcore', 'open'], ['t2', 'hardcore', 'done']]);
    for (const trade of answer.elsewhere) expect(trade).toMatchObject({ plan: null, now: null, figures: null });
    expect(answer.elsewhere[1].buys).toEqual([expect.objectContaining({ quantity: 100, price: 1000 })]);
    expect(answer.elsewhere[1].sells).toEqual([expect.objectContaining({ quantity: 100, price: 1200, tax: null })]);
    expect(read).not.toHaveBeenCalled();
  });

  it('keeps the plan of a trade in the file, and shows it again in the main game', async () => {
    const { desk, state, play } = world({ ...inHardcore, ledger: holding(1, 100) });
    expect((await desk.trades(ID)).elsewhere[0].plan).toBeNull();
    expect(state.ledger.trades[0].plan).toEqual({ buy: 1000, sell: 1200, quantity: 100 });
    play(['main']);
    expect((await desk.trades(ID)).open[0].plan).toEqual({ buy: 1000, sell: 1200, quantity: 100 });
  });

  it('goes on writing trades down, and stores no plan the page sent', async () => {
    const { desk, state } = world(inHardcore);
    const { trade } = await desk.start(ID, { itemId: 2, plan: { buy: 1010, sell: 1190, quantity: 50 } });
    expect(trade).toMatchObject({ itemId: 2, name: 'Item 2', status: 'open', market: 'hardcore', plan: null, now: null, figures: null });
    expect(state.ledger.trades[0].plan).toBeNull();
    const change = async (work) => (await work).trade;
    const about = { tradeId: trade.id };
    expect((await change(desk.record(ID, { ...about, side: 'buy', quantity: 10, price: 1000 }))).buys).toHaveLength(1);
    const sold = await change(desk.record(ID, { ...about, side: 'sell', quantity: 4, price: 1100 }));
    expect(sold.sells).toEqual([expect.objectContaining({ quantity: 4, price: 1100, tax: null })]);
    expect(state.ledger.trades[0].sells[0].tax).toBeGreaterThan(0);
    expect((await change(desk.takeBack(ID, { ...about, fillId: sold.sells[0].id }))).sells).toEqual([]);
    expect((await change(desk.finish(ID, about))).status).toBe('done');
    expect((await change(desk.reopen(ID, about))).status).toBe('open');
    expect((await change(desk.remove(ID, about))).id).toBe(trade.id);
    expect(state.ledger.trades).toEqual([]);
  });
});

describe('an account that played elsewhere before', () => {
  const MOVED = NOW - 90 * MINUTE;
  const file = playsIn(['hardcore'], ['main', MOVED]);
  const trade = (ledger, id, { at, itemId = 1, sell }) => {
    const started = startTrade(ledger, { itemId, name: `Item ${itemId}`, icon: null, exempt: false, plan: null }, { now: at, id }).ledger;
    const bought = addFill(started, id, 'buy', { quantity: 100, price: 1000 }, { now: at, id: `${id}b` }).ledger;
    return sell === undefined ? bought : closeTrade(addFill(bought, id, 'sell', { quantity: 100, price: sell }, { now: at + 1, id: `${id}s` }).ledger, id, { now: at + 2 }).ledger;
  };

  it('has those trades as rows without a sum, and nothing of them in its profit', async () => {
    const ledger = trade(trade(emptyLedger(), 'h', { at: MOVED - HOUR, sell: 10_000 }), 'm', { at: MOVED + MINUTE, sell: 1200 });
    const alone = trade(emptyLedger(), 'm', { at: MOVED + MINUTE, sell: 1200 });
    const [both, own] = [await world({ ledger, file }).desk.trades(ID), await world({ ledger: alone, file }).desk.trades(ID)];
    expect(both.statistics).toEqual(own.statistics);
    expect(both.statistics.realized.all).toBeGreaterThan(0);
    expect(both.finished).toEqual(own.finished);
    expect(own).toMatchObject({ elsewhere: [], elsewhereCount: 0, noPrices: null });
    expect(both.elsewhere).toEqual([expect.objectContaining({ id: 'h', market: 'hardcore', figures: null, plan: null })]);
    expect(both).toMatchObject({ finishedCount: 1, elsewhereCount: 1, noPrices: null });
  });

  it('has the buy limit and the items it holds counted for the main game alone', async () => {
    const at = NOW - 2 * HOUR; // within the four hours of the limit
    const elsewhere = await world({ ledger: trade(emptyLedger(), 'h', { at }), file }).desk.view(ID);
    expect(elsewhere).toMatchObject({ openItems: [], openTrades: 0 });
    expect(elsewhere.rows.find(({ id }) => id === 1).limitLeft).toBe(10_000);
    const main = await world({ ledger: trade(emptyLedger(), 'h', { at }) }).desk.view(ID);
    expect(main).toMatchObject({ openItems: [1], openTrades: 1 });
    expect(main.rows.find(({ id }) => id === 1).limitLeft).toBe(9_900);

    const item = await world({ ledger: trade(emptyLedger(), 'h', { at }), file }).desk.item(ID, 1);
    expect(item).toMatchObject({ noPrices: null, item: { limitLeft: 10_000 }, verdict: { good: true } });
  });

  it('has the open ones first and then the newest, the last fifty finished ones, whatever item the history is narrowed to', async () => {
    let ledger = emptyLedger();
    for (let i = 0; i < 60; i += 1) ledger = trade(ledger, `f${i}`, { at: MOVED - HOUR - (60 - i) * MINUTE, itemId: 1 + (i % 2), sell: 1100 });
    ledger = trade(trade(ledger, 'o1', { at: MOVED - 5 * HOUR }), 'o2', { at: MOVED - 4 * HOUR, itemId: 2 });
    const { desk } = world({ ledger, file });
    const ids = async (options) => (await desk.trades(ID, options)).elsewhere.map(({ id }) => id);
    expect((await ids()).slice(0, 4)).toEqual(['o2', 'o1', 'f59', 'f58']);
    expect(await ids()).toHaveLength(52);
    expect(await ids({ all: true })).toHaveLength(62);
    expect(await desk.trades(ID)).toMatchObject({ elsewhereCount: 62, finishedCount: 0 });
    expect(await ids({ itemId: 2 })).toEqual(await ids());
    expect(await desk.trades(ID, { itemId: 2 })).toMatchObject({ elsewhereCount: 62 });
    // The one that is open on the page is there in any case.
    expect(await ids({ tradeId: 'f0' })).toContain('f0');
    expect(await ids({ tradeId: 'f59' })).toHaveLength(52);
  });

  it('has its trades of the main game beside the sums as well, once nobody knows where it plays', async () => {
    const ledger = trade(trade(emptyLedger(), 'm', { at: MOVED - HOUR }), 'u', { at: MOVED + MINUTE });
    const { desk } = world({ ledger, file: playsIn(['main'], ['unknown', MOVED]) });
    const answer = await desk.trades(ID);
    expect(answer).toMatchObject({ open: [], finished: [], statistics: null, elsewhereCount: 2 });
    expect(answer.elsewhere.map(({ id, market, figures }) => [id, market, figures])).toEqual([['u', 'unknown', null], ['m', 'main', null]]);
    expect((await desk.finish(ID, { tradeId: 'm' })).trade).toMatchObject({ id: 'm', market: 'main', figures: null, plan: null });
  });

  it('answers a change with the form the trade has in the list', async () => {
    const { desk } = world({ ledger: trade(trade(emptyLedger(), 'h', { at: MOVED - HOUR }), 'm', { at: MOVED + MINUTE }), file });
    expect((await desk.finish(ID, { tradeId: 'h' })).trade).toMatchObject({ id: 'h', market: 'hardcore', figures: null, plan: null, now: null });
    expect((await desk.finish(ID, { tradeId: 'm' })).trade).toMatchObject({ id: 'm', market: 'main', figures: { bought: 100 } });
  });
});

describe('a market that changes while the desk works', () => {
  it('gives no figure of the main game, and tells no page that its checks are through', async () => {
    const { desk, play, emit, release } = world({ hold: true });
    expect((await desk.view(ID)).best.state).toBe('checking');
    play(['hardcore']);
    release();
    await settle();
    expect(emit).not.toHaveBeenCalled();
    expect(await desk.view(ID)).toEqual({ noPrices: expect.objectContaining({ market: 'hardcore' }) });
  });

  it.each(['view', 'item', 'series', 'trades', 'look'])('is seen by %s after the wait as before it', async (method) => {
    const { desk, play, read, timeseries } = world({ ledger: holding(1) });
    const turn = (spy) => {
      const real = spy.getMockImplementation();
      spy.mockImplementationOnce(async (...asked) => {
        play(['hardcore']);
        return real(...asked);
      });
    };
    turn(method === 'series' ? timeseries.get : read);
    const answer = await desk[method](ID, ...{ item: [1], series: [1, '24h'] }[method] ?? []);
    if (method === 'look') expect(answer ?? []).toEqual([]);
    else expect(answer.noPrices).toMatchObject({ market: 'hardcore' });
    expect(JSON.stringify(answer)).not.toMatch(/"(?:buy|sell|unrealized)":\d/);
  });

  it('works an answer out again where the same market counts for other records now', async () => {
    const ledger = holding(1, 100); // an hour ago
    const { desk, play, trades, state } = world({ ledger });
    trades.get.mockImplementationOnce(async () => {
      play(['hardcore'], ['main', NOW - 30 * MINUTE]);
      return state.ledger;
    });
    // The gate stands at the main game all the time, but its stamp is another one.
    const view = await desk.view(ID);
    expect(view).toMatchObject({ openItems: [], openTrades: 0 });
    expect(view.rows.find(({ id }) => id === 1).limitLeft).toBe(10_000);
  });

  it('has the histories asked for anew, and tells the page when those are through', async () => {
    const { desk, play, emit, asked, release } = world({ hold: true });
    expect((await desk.view(ID)).best.state).toBe('checking');
    play(['hardcore'], ['main', NOW - 30 * MINUTE]);
    expect((await desk.view(ID)).best.state).toBe('checking');
    expect(asked()).toEqual([1, 2, 3, 1, 2, 3]);
    release();
    await settle();
    expect(emit).toHaveBeenCalledExactlyOnceWith('trading-checked', { accountId: ID });
  });

  it('does not count as a history that could not be fetched', async () => {
    const { desk, play, trades, state } = world();
    trades.get.mockImplementationOnce(async () => {
      play(['hardcore'], ['main', NOW - 30 * MINUTE]);
      return state.ledger;
    });
    expect(await desk.item(ID, 1)).toMatchObject({ trade: { id: 1 }, verdict: { good: true }, noPrices: null });
  });

  it('is asked for in vain where it never rests', async () => {
    const { desk, play, trades, state } = world();
    let turns = 0;
    trades.get.mockImplementation(async () => {
      turns += 1;
      play(['hardcore'], ['main', NOW - turns * MINUTE]);
      return state.ledger;
    });
    await expect(desk.view(ID)).rejects.toThrow(/market/);
    expect(turns).toBe(3);
  });
});
