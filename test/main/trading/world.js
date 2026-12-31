// A trading desk over invented prices and an invented account, for the tests of the desk itself and of
// the page that shows its answers.
import { vi } from 'vitest';
import { createTradingDesk } from '../../../src/main/trading/desk.js';
import { emptyBook, seeOffers } from '../../../src/shared/portfolio/book.js';
import { addFill, emptyLedger, startTrade } from '../../../src/shared/trading/ledger.js';
import { marketView } from '../../../src/shared/market/view.js';
import { TRADING_DEFAULTS } from '../../../src/shared/trading/prefs.js';
import { playsIn as playsAt } from '../../shared/market/playsIn.js';
import { MINUTE, NOW, avg, inputs, series, week } from '../../shared/trading/data.js';
import { openGate } from '../market/open.js';

export const ID = 'hash:1';
export const settle = () => new Promise((resolve) => setImmediate(resolve));

// Items that trade the same all week long, at 1,000 and 1,200, the first ones the most often.
export const specs = (count) => Array.from({ length: count }, (_, i) => {
  const units = 500 - i;
  return { id: i + 1, name: `Item ${i + 1}`, low: 1000, high: 1200, limit: 10_000, avg5m: avg(1200, 1000, units, units), avg1h: avg(1200, 1000, units * 12, units * 12) };
});

export const playsIn = (...markets) => playsAt(NOW, ...markets);

// day: what the items cost a day ago, { [id]: { high, low } }, or null for a world that does not know. An item can bring the last
// days of its price as `days`, and what it traded at all week as `past`, where that is not what it trades at now. file: the market file of the account, that of one that always played in the main game unless told otherwise. The gate goes by
// `market`, which is that of the last period. book: what was seen in the Grand Exchange, as bookOf() makes it. slots: what stands in it
// now, null where nobody looked yet. ledger: what an earlier version let the player write down.
export function world({ items = specs(3), mode = 'main', unlocked = true, prefs = {}, book = emptyBook(), slots = null, ledger = emptyLedger(), hold = false, source, file = playsIn(['main']), day = null } = {}) {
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
  const state = { unlocked, file, broken: new Set(), stale: new Set(), book, slots, holdings: { countOf: null, bankAt: null }, ledger, prefs: { ...TRADING_DEFAULTS, budget: 100_000_000, minTradeProfit: 0, ...prefs }, day };
  const waiting = [];
  const held = new Map();
  const fetchSeries = async (id, lookback) => {
    if (hold) await new Promise((resolve) => waiting.push(resolve));
    if (state.broken.has(id)) throw new Error('offline');
    const { low, high, avg5m, days, past = { low, high } } = items.find((item) => item.id === id);
    const [bought, sold] = [avg5m?.highPriceVolume ?? 0, avg5m?.lowPriceVolume ?? 0];
    const answer = lookback === '7d'
      ? { timestep: 3600, points: days ?? week(() => avg(past.high, past.low, bought * 12, sold * 12), clock.now) }
      : { timestep: 300, points: series(() => avg(past.high, past.low, bought, sold), clock.now) };
    held.set(`${id} ${lookback}`, answer);
    return answer;
  };
  const timeseries = { get: vi.fn(fetchSeries), held: vi.fn((id, lookback) => held.get(`${id} ${lookback}`) ?? null) };
  let ids = 0;
  const trades = {
    get: vi.fn(async () => state.ledger),
    change: vi.fn(async (_account, fn) => {
      const { ledger: next, ...rest } = fn(state.ledger, { now: clock.now, newId: () => `n${(ids += 1)}` });
      state.ledger = next;
      return { ledger: next, ...rest };
    }),
  };
  const books = { get: vi.fn(async () => state.book) };
  const emit = vi.fn();
  // source: a data registry to read from instead, { read, status }.
  const read = vi.fn(source?.read ?? (async (names) => Object.fromEntries(names.map((name) => [name, data[name] ?? null]))));
  const status = source?.status ?? (() => Object.keys(data).map((name) => ({ name, ttlMs: name === 'prices-1h' ? 3_600_000 : 300_000, stale: state.stale.has(name), error: null })));
  const datasets = { get: async (name, options) => (await read([name], options))[name], refresh: async () => {}, status };
  // Of which markets a record can be said to be is a matter of the file.
  const viewOver = () => ({ canSay: marketView(state.file, { name: null, listed: null, isFirstSight: false, isClockWrong: false }).canSay });
  const dayPrices = { ask: vi.fn(async () => state.day !== null), held: () => (state.day === null ? null : { at: clock.now, prices: state.day }), state: () => (state.day === null ? 'failed' : 'ready') };
  const gate = openGate({ datasets, timeseries, dayPrices, market: file.periods.at(-1)?.market ?? 'unknown', viewOver });
  // What the player or a look at the game says of where the character plays: the file and the gate go together.
  const play = (...markets) => {
    state.file = playsIn(...markets);
    gate.set(markets.at(-1)?.[0] ?? 'unknown');
    gate.touch();
  };
  const desk = createTradingDesk({
    gate, marketFile: () => state.file, store: { get: (id) => accounts.get(id) ?? null },
    settings: { get: () => ({ tradingPrefs: state.prefs, ...state.other }) }, books, slotsOf: () => state.slots, holdingsOf: async () => state.holdings, trades, isUnlocked: () => state.unlocked, emit, now: () => clock.now, waitMs: 20,
  });
  const asked = () => timeseries.get.mock.calls.map(([id]) => id);
  return { desk, gate, play, clock, data, accounts, account, state, timeseries, dayPrices, books, trades, emit, read, asked, release: () => waiting.splice(0).forEach((go) => go()) };
}

// An offer as the slots show it.
export const buying = (itemId, done, total = done, price = 1000, over = {}) =>
  ({ slot: 0, side: 'buy', itemId, listed: price, total, done, spent: done * price, state: done === total ? 'finished' : 'running', ...over });
export const selling = (itemId, done, total = done, price = 1200, over = {}) => ({ ...buying(itemId, done, total, price), side: 'sell', ...over });

// The book after looks at the slots, [time, [offer]], one after the other.
export function bookOf(...looks) {
  let [book, before, ids] = [emptyBook(), [], 0];
  for (const [at, offers] of looks) {
    book = seeOffers(book, { at, offers }, { before, newId: () => `o${(ids += 1)}` });
    before = offers;
  }
  return book;
}

// A ledger with one open trade in an item: `quantity` bought at 1,000 an hour ago.
export function holding(itemId, quantity = 100, over = {}) {
  const at = NOW - 60 * MINUTE;
  const started = startTrade(emptyLedger(), { itemId, name: `Item ${itemId}`, icon: null, exempt: false, plan: { buy: 1000, sell: 1200, quantity }, ...over }, { now: at, id: 't1' }).ledger;
  return addFill(started, 't1', 'buy', { quantity, price: 1000 }, { now: at, id: 'b1' }).ledger;
}
