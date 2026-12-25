import { describe, expect, it, vi } from 'vitest';
import { createTradingDesk } from '../../../src/main/trading/desk.js';
import { LedgerError, addFill, emptyLedger, startTrade } from '../../../src/shared/trading/ledger.js';
import { TRADING_DEFAULTS } from '../../../src/shared/trading/prefs.js';
import { MINUTE, NOW, avg, inputs, series } from '../../shared/trading/data.js';

const ID = 'hash:1';
const settle = () => new Promise((resolve) => setImmediate(resolve));

// Items that trade the same all day long, at 1,000 and 1,200, the first ones the most often.
const specs = (count) => Array.from({ length: count }, (_, i) => {
  const units = 500 - i;
  return { id: i + 1, name: `Item ${i + 1}`, low: 1000, high: 1200, limit: 10_000, avg5m: avg(1200, 1000, units, units), avg1h: avg(1200, 1000, units * 12, units * 12) };
});

function world({ items = specs(3), mode = 'main', unlocked = true, prefs = {}, ledger = emptyLedger(), hold = false } = {}) {
  const clock = { now: NOW };
  const given = inputs(items);
  const data = {
    mapping: { value: given.mapping, fetchedAt: NOW },
    prices: { value: given.latest, fetchedAt: NOW },
    'prices-5m': { value: given.avg5m, fetchedAt: NOW },
    'prices-1h': { value: given.avg1h, fetchedAt: NOW },
  };
  const account = { id: ID, rsn: 'Test Main', mode, manual: { trading: { watchlist: [] } } };
  const accounts = new Map([[ID, account]]);
  const state = { unlocked, broken: new Set(), ledger, prefs: { ...TRADING_DEFAULTS, budget: 100_000_000, ...prefs } };
  const waiting = [];
  const held = new Map();
  const fetchSeries = async (id) => {
    if (hold) await new Promise((resolve) => waiting.push(resolve));
    if (state.broken.has(id)) throw new Error('offline');
    const { low, high, avg5m } = items.find((item) => item.id === id);
    const answer = { timestep: 300, points: series(() => avg(high, low, avg5m.highPriceVolume, avg5m.lowPriceVolume), clock.now) };
    held.set(id, answer);
    return answer;
  };
  const timeseries = { get: vi.fn(fetchSeries), held: vi.fn((id) => held.get(id) ?? null) };
  let ids = 0;
  const trades = {
    get: vi.fn(async () => state.ledger),
    change: vi.fn(async (_account, fn) => {
      const { ledger: next, ...rest } = fn(state.ledger, { now: clock.now, newId: () => `n${(ids += 1)}` });
      state.ledger = next;
      return { ledger: next, ...rest };
    }),
  };
  const emit = vi.fn();
  const read = vi.fn(async (names) => Object.fromEntries(names.map((name) => [name, data[name] ?? null])));
  const status = () => Object.keys(data).map((name) => ({ name, ttlMs: name === 'prices-1h' ? 3_600_000 : 300_000, stale: false, error: null }));
  const desk = createTradingDesk({
    read, status, store: { get: (id) => accounts.get(id) ?? null }, settings: { get: () => ({ tradingPrefs: state.prefs }) },
    timeseries, trades, isUnlocked: () => state.unlocked, emit, now: () => clock.now, waitMs: 20,
  });
  const asked = () => timeseries.get.mock.calls.map(([id]) => id);
  return { desk, clock, data, accounts, account, state, timeseries, trades, emit, read, asked, release: () => waiting.splice(0).forEach((go) => go()) };
}

// A ledger with one open trade in an item: `quantity` bought at 1,000 an hour ago.
function holding(itemId, quantity = 100, over = {}) {
  const at = NOW - 60 * MINUTE;
  const started = startTrade(emptyLedger(), { itemId, name: `Item ${itemId}`, icon: null, exempt: false, plan: { buy: 1000, sell: 1200, quantity }, ...over }, { now: at, id: 't1' }).ledger;
  return addFill(started, 't1', 'buy', { quantity, price: 1000 }, { now: at, id: 'b1' }).ledger;
}

describe('the best trade of the desk', () => {
  it('is picked from the best rows, each checked once against its last 24 hours', async () => {
    const { desk, asked, timeseries } = world({ items: specs(20) });
    const view = await desk.view(ID);
    expect(view.best).toMatchObject({ state: 'ready', checked: 12, reason: null });
    expect(view.best.best.id).toBe(1);
    expect(view.best.alternatives).toHaveLength(3);
    expect(view.rows).toHaveLength(20);
    expect(asked()).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(timeseries.get).toHaveBeenCalledWith(1, '24h', { maxAgeMs: 10 * MINUTE });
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

  it('answers with the same view until something changes', async () => {
    const { desk } = world();
    const first = await desk.view(ID);
    expect(await desk.view(ID)).toBe(first);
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

  it('gives none to an account that may not use it, or while there is no current list', async () => {
    expect(await world({ mode: 'ironman' }).desk.look(ID)).toEqual([]);
    expect(await world({ unlocked: false }).desk.look(ID)).toEqual([]);
    const paused = world();
    paused.data['prices-5m'] = null;
    expect(await paused.desk.look(ID)).toEqual([]);
  });
});
