// A portfolio desk over an invented account, for the tests of the desk itself. The files are held in memory and the past
// prices are those of past.js over answers of its own.
import { vi } from 'vitest';
import { createPortfolioDesk } from '../../../src/main/portfolio/desk.js';
import { createPastPrices } from '../../../src/main/portfolio/past.js';
import { emptyBook } from '../../../src/shared/portfolio/book.js';
import { PORTFOLIO_DEFAULTS } from '../../../src/shared/portfolio/settings.js';
import { emptyLedger } from '../../../src/shared/trading/ledger.js';
import { playsIn as playsAt } from '../../shared/market/playsIn.js';
import { openGate } from '../market/open.js';
import { NOW, SKILLING, accountOf, bankOf, index, mapping, past as pastPrices, prices, usedOf } from '../../shared/portfolio/data.js';

export const ID = 'hash:1';
export const MINUTE = 60 * 1000;
export const settle = async () => {
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

const averaged = ({ high, low }) => ({ avgHighPrice: high, avgLowPrice: low, highPriceVolume: 10, lowPriceVolume: 10 });
// An hour of the prices API: a hundred other items, below which it counts as broken, and those of the account.
const hourOf = (url) => ({
  timestamp: Number(url.split('timestamp=')[1]),
  data: Object.fromEntries([...Array.from({ length: 100 }, (_, i) => [i + 1, averaged({ high: 100, low: 90 })]), ...Object.entries(pastPrices).map(([id, price]) => [id, averaged(price)])]),
});

const fileError = (code) => Object.assign(new Error(`The file could not be used: ${code}`), { code });

// A file of an account in memory. state.broken: what cannot be read, state.full: what cannot be written, each with a code. One
// change goes after the other, as those of an account do (main/accountFiles.js), however long one of them takes.
function memoryFile(name, content, state) {
  let ids = 0;
  let last = Promise.resolve();
  const file = { content };
  const inTurn = (work) => {
    const run = last.then(work);
    last = run.catch(() => {});
    return run;
  };
  return Object.assign(file, {
    get: vi.fn(async () => {
      if (state.broken[name]) throw fileError(state.broken[name]);
      return file.content;
    }),
    change: vi.fn((_account, fn) => inTurn(async () => {
      const { [name]: next, ...rest } = await fn(file.content, { now: state.now, newId: () => `n${(ids += 1)}` });
      const code = state.broken[name] ?? state.full[name];
      if (code) throw fileError(code);
      file.content = next;
      return { ...rest, [name]: next };
    })),
  });
}

// What the engines answer of the needs of an account while nothing is wanted of them.
export const NO_NEED = { state: 'ready', needs: new Map(), unchecked: [], done: null };

export const playsIn = (...markets) => playsAt(NOW, ...markets);

// file: the market file of the account, that of one that always played in the main game unless told otherwise.
export function world({ held = { bank: [], inventory: [], equipment: [] }, mode = 'main', unlocked = true, book = emptyBook(), use = usedOf({}), trades = [], settings = {}, file = playsIn(['main']) } = {}) {
  const state = { now: NOW, unlocked, broken: {}, full: {}, offline: false, needs: NO_NEED, setups: [], leftOut: [], isOther: false, keptOut: [], canClaim: true, file, latest: prices, settings: { ...PORTFOLIO_DEFAULTS, ...settings } };
  const accounts = new Map([[ID, accountOf(held, { mode })]]);
  const files = { book: memoryFile('book', book, state), use: memoryFile('use', use, state) };
  const ledger = memoryFile('ledger', { ...emptyLedger(), trades }, state);
  const [waiting, patient] = [[], []];
  const http = {
    getJson: vi.fn(async (url) => {
      if (state.hold) await new Promise((resolve) => waiting.push(resolve));
      if (state.offline) throw new Error('offline');
      return hourOf(url);
    }),
  };
  const past = createPastPrices({ http, now: () => state.now });
  const needs = vi.fn(async () => state.needs);
  const gate = openGate({ datasets: { get: async () => null }, pastPrices: past });
  // The prices of now, as the gate lets them through.
  const latestNow = () => (gate.pricesOf(ID).none === null ? state.latest : null);
  // What runs while the item data is read, once.
  const itemData = vi.fn(async () => {
    const meanwhile = state.meanwhile;
    state.meanwhile = undefined;
    await settle();
    meanwhile?.();
    return { index: state.index ?? index, mapping: state.mapping === undefined ? mapping : state.mapping, latest: latestNow() };
  });
  const setupsOf = vi.fn(() => state.setups);
  // Whose save RuneLite shows, as the judge says it.
  const saves = {
    isOther: () => state.isOther, keptOut: () => state.keptOut, claim: vi.fn(async () => state.canClaim), unclaim: vi.fn(async () => state.canClaim),
  };
  const wait = vi.fn(() => new Promise((resolve) => patient.push(resolve)));
  const emit = vi.fn();
  const store = { get: (id) => accounts.get(id) ?? null };
  // As the market store has it (main/market/store.js): what is held changes at once, also where the disk says no.
  const changeMarket = vi.fn(async (_id, fn) => {
    if (state.broken.market) throw fileError(state.broken.market);
    state.file = fn(state.file);
    const isSaved = !state.full.market;
    await settle();
    return { file: state.file, isSaved };
  });
  const desk = createPortfolioDesk({
    gate, marketFile: () => state.file, changeMarket, store, settings: { get: () => ({ portfolio: state.settings }) }, isUnlocked: () => state.unlocked, itemData, skilling: SKILLING, needs, files, trades: ledger,
    bank: async (id) => (accounts.has(id) ? bankOf(accounts.get(id), { latest: latestNow() }) : null),
    setupsOf, leftOut: () => state.leftOut, saves, emit, now: () => state.now, wait,
  });
  const change = (fields) => accounts.set(ID, { ...accounts.get(ID), ...fields });
  // Lets the hours that were asked for arrive, one after the other as they are asked for.
  const release = async () => {
    state.hold = false;
    waiting.splice(0).forEach((go) => go());
    await settle();
  };
  // Lets the time pass that a page waits at most.
  const runOut = () => patient.splice(0).forEach((go) => go());
  // Where the account plays from now on, as playsIn() takes it: the file, and the gate by the last of its markets.
  const play = (...markets) => {
    state.file = playsIn(...markets);
    gate.set(markets.at(-1)[0] ?? 'unknown');
    gate.touch();
  };
  return { desk, gate, play, state, accounts, change, changeMarket, files, ledger, http, needs, setupsOf, saves, itemData, emit, release, wait, runOut };
}
