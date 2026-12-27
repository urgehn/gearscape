// A trading desk over invented prices and an invented account, for the tests of the desk itself and of
// the page that shows its answers.
import { vi } from 'vitest';
import { createTradingDesk } from '../../../src/main/trading/desk.js';
import { addFill, emptyLedger, startTrade } from '../../../src/shared/trading/ledger.js';
import { emptyMarket } from '../../../src/shared/market/file.js';
import { TRADING_DEFAULTS } from '../../../src/shared/trading/prefs.js';
import { MINUTE, NOW, avg, inputs, series } from '../../shared/trading/data.js';
import { openGate } from '../market/open.js';

export const ID = 'hash:1';
export const settle = () => new Promise((resolve) => setImmediate(resolve));

// Items that trade the same all day long, at 1,000 and 1,200, the first ones the most often.
export const specs = (count) => Array.from({ length: count }, (_, i) => {
  const units = 500 - i;
  return { id: i + 1, name: `Item ${i + 1}`, low: 1000, high: 1200, limit: 10_000, avg5m: avg(1200, 1000, units, units), avg1h: avg(1200, 1000, units * 12, units * 12) };
});

// The market file of a character by its markets in their order, each with the time from which it plays there: [market, from].
export function playsIn(...markets) {
  const spans = markets.map(([, from]) => ({ after: from === undefined ? null : from, by: from ?? NOW - 365 * 24 * 60 * MINUTE }));
  return {
    ...emptyMarket(),
    periods: markets.map(([market], index) => ({ id: `p${index + 1}`, market, life: 1, from: spans[index], to: spans[index + 1] ?? null, basis: 'seen', last: NOW, watchedAt: null })),
  };
}

// file: the market file of the account, that of one that always played in the main game unless told otherwise. The gate goes by
// `market`, which is that of the last period.
export function world({ items = specs(3), mode = 'main', unlocked = true, prefs = {}, ledger = emptyLedger(), hold = false, source, file = playsIn(['main']) } = {}) {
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
  const state = { unlocked, file, broken: new Set(), stale: new Set(), ledger, prefs: { ...TRADING_DEFAULTS, budget: 100_000_000, ...prefs } };
  const waiting = [];
  const held = new Map();
  const fetchSeries = async (id) => {
    if (hold) await new Promise((resolve) => waiting.push(resolve));
    if (state.broken.has(id)) throw new Error('offline');
    // past: what it traded at during the day, where that is not what it trades at now.
    const { low, high, avg5m, past = { low, high } } = items.find((item) => item.id === id);
    const answer = { timestep: 300, points: series(() => avg(past.high, past.low, avg5m?.highPriceVolume ?? 0, avg5m?.lowPriceVolume ?? 0), clock.now) };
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
  // source: a data registry to read from instead, { read, status }.
  const read = vi.fn(source?.read ?? (async (names) => Object.fromEntries(names.map((name) => [name, data[name] ?? null]))));
  const status = source?.status ?? (() => Object.keys(data).map((name) => ({ name, ttlMs: name === 'prices-1h' ? 3_600_000 : 300_000, stale: state.stale.has(name), error: null })));
  const datasets = { get: async (name, options) => (await read([name], options))[name], refresh: async () => {}, status };
  const gate = openGate({ datasets, timeseries, market: file.periods.at(-1)?.market ?? 'unknown' });
  // What the player or a look at the game says of where the character plays: the file and the gate go together.
  const play = (...markets) => {
    state.file = playsIn(...markets);
    gate.set(markets.at(-1)?.[0] ?? 'unknown');
    gate.touch();
  };
  const desk = createTradingDesk({
    gate, marketFile: () => state.file, store: { get: (id) => accounts.get(id) ?? null },
    settings: { get: () => ({ tradingPrefs: state.prefs, ...state.other }) }, trades, isUnlocked: () => state.unlocked, emit, now: () => clock.now, waitMs: 20,
  });
  const asked = () => timeseries.get.mock.calls.map(([id]) => id);
  return { desk, gate, play, clock, data, accounts, account, state, timeseries, trades, emit, read, asked, release: () => waiting.splice(0).forEach((go) => go()) };
}

// A ledger with one open trade in an item: `quantity` bought at 1,000 an hour ago.
export function holding(itemId, quantity = 100, over = {}) {
  const at = NOW - 60 * MINUTE;
  const started = startTrade(emptyLedger(), { itemId, name: `Item ${itemId}`, icon: null, exempt: false, plan: { buy: 1000, sell: 1200, quantity }, ...over }, { now: at, id: 't1' }).ledger;
  return addFill(started, 't1', 'buy', { quantity, price: 1000 }, { now: at, id: 'b1' }).ledger;
}
