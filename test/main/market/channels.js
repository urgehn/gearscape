// The main process behind its channels, for one account of one market with one set of prices, so that a test can hold the
// answers of two such worlds against each other (channels.test.js). Everything between the page and the files is the app's
// own and put together as src/main/index.js does it: the channels, the engines and their desks, the alerts, the settings,
// the accounts, the records and what is known of the market. Stand-ins are the wiki, whose data are the fixtures and the
// prices of odd.js, the sync, which here only says which account is in use, and the licence. What the engines send to the page
// by themselves is kept as well.
//
// Two worlds of one market differ in their prices and in nothing else: the time stands still, new ids are counted, and the
// account and its records are written the same way each time.

import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { datasetValues, readQuestNames, readTravelList } from '../../../scripts/data/seed-cache.mjs';
import { SMOKE_SLAYER_TASK, profileRaw, testAccount } from '../../../scripts/smoke-profile.mjs';
import { fileNameOf } from '../../../src/main/accountFiles.js';
import { createCheckFile } from '../../../src/main/checkFile.js';
import { createEngines } from '../../../src/main/engines.js';
import { CHANNELS, registerIpc } from '../../../src/main/ipc.js';
import { GATED, createPriceGate } from '../../../src/main/market/gate.js';
import { createMarketDesk } from '../../../src/main/market/desk.js';
import { createRecordFinder } from '../../../src/main/market/recordOf.js';
import { createMarketStore } from '../../../src/main/market/store.js';
import { createPortfolioAlerts } from '../../../src/main/portfolio/alerts.js';
import { createPortfolioFiles } from '../../../src/main/portfolio/files.js';
import { DAY_AGO, createPastPrices } from '../../../src/main/portfolio/past.js';
import { createGearWatch } from '../../../src/main/portfolio/watch.js';
import { createSettings } from '../../../src/main/settings.js';
import { createAccountStore } from '../../../src/main/sync/accountStore.js';
import { createTrades } from '../../../src/main/trades.js';
import { createTradeAlerts } from '../../../src/main/trading/alerts.js';
import { createDatasets, createTimeseriesCache } from '../../../src/main/wiki/index.js';
import { PRICES_BASE } from '../../../src/main/wiki/prices.js';
import { MARKET_VERSION, emptyMarket } from '../../../src/shared/market/file.js';
import { addEntry, seeOffers } from '../../../src/shared/portfolio/book.js';
import { PORTFOLIO_DEFAULTS, readPortfolioSettings } from '../../../src/shared/portfolio/settings.js';
import { ALERT_DEFAULTS } from '../../../src/shared/trading/alerts.js';
import { TRADING_DEFAULTS } from '../../../src/shared/trading/prefs.js';
import { addFill, closeTrade, startTrade } from '../../../src/shared/trading/ledger.js';
import { milestones, transports } from '../../shared/progress/goalData.js';
import * as fx from '../../shared/setup/data.js';
import { numbersIn } from './odd.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// The moment at which every world stands. Parts of the app read the computer's clock themselves, so a test holds it here
// before it opens one.
export const NOW = fx.FIXTURE_NOW;

export const ACCOUNT = '111';

const FURY = 6585; // Amulet of fury
const GODSWORD = 11804; // Bandos godsword
const ROBETOP = 4712; // Ahrim's robetop
const SHARK = 385;
const MONKFISH = 7946;
const COMBAT_POTION = 12695; // Super combat potion(4)
const RESTORE = 3024; // Super restore(4)

// --- the game's own data --------------------------------------------------------------------------

let made = null;
// → { values: what a download of each dataset would have stored, tables }, the same for every world
const gameData = () => {
  made ??= datasetValues(profileRaw(), { slices: true, now: NOW }).then((values) => ({
    values,
    tables: { ...fx.tables(), milestones: milestones(), questNames: readQuestNames(), transports: transports(), travelPages: readTravelList() },
  }));
  return made;
};

// → the ids of the items that have a price in the fixtures: what the prices of odd.js are made for
export const pricedIds = async () => Object.keys((await gameData()).values.prices).map(Number);

// → every number of the game's own data, which are all files but those that hold prices or rest on them, and the tables that
// come with the app
export async function gameNumbers() {
  const { values, tables } = await gameData();
  return numbersIn([Object.entries(values).filter(([name]) => !GATED.includes(name)), tables]);
}

// --- what the account is and did ------------------------------------------------------------------

const totalXp = ({ skills }) => Object.values(skills.value).reduce((sum, { xp }) => sum + xp, 0);

// Of an account known by its number, with everything the exporter tells, and kills at bosses that have a guide.
function accountPartial() {
  const told = { slayer: structuredClone(SMOKE_SLAYER_TASK), progress: 'full', questNames: readQuestNames() };
  const partial = testAccount('skiller', NOW - 2 * MINUTE, told);
  const activities = { value: { Vorkath: 127, Zulrah: 45, 'Giant Mole': 60 }, at: NOW - 30 * MINUTE, source: 'hiscores' };
  return { ...partial, accountHash: ACCOUNT, sections: { ...partial.sections, activities } };
}

const period = (market) => ({
  id: 'p1', market, life: 1, from: { after: null, by: NOW - 9 * DAY }, to: null, basis: 'seen', last: NOW - 2 * MINUTE, watchedAt: null,
});

// What market/<account>.json can say of the account. save: what the account was like when it was last seen.
const MARKET_FILES = {
  main: (save) => ({
    periods: [period('main')], save, isSaveSeen: true, judgedAt: NOW - 2 * MINUTE,
    heard: { table: 'main', at: NOW - 30 * MINUTE },
  }),
  hardcore: (save) => ({
    periods: [{ ...period('hardcore'), watchedAt: NOW - 9 * DAY + 10 * MINUTE }], save, isSaveSeen: true, judgedAt: NOW - 2 * MINUTE,
    heard: { table: 'hardcoreWorlds', at: NOW - 30 * MINUTE },
  }),
  unknown: (save) => ({ save }),
  // Seen in a League and nowhere else: nothing was seen of the save the account has.
  league: () => ({ strangeAt: NOW - 2 * MINUTE, judgedAt: NOW - 2 * MINUTE }),
};
const MARKETS_OF = { main: 'main', hardcore: 'hardcore', unknown: 'unknown', league: 'unknown' };

async function writeMarket(dir, market, { sections, rsn }) {
  const skills = Object.fromEntries(Object.entries(sections.skills.value).map(([name, { xp }]) => [name, xp]));
  const save = { xp: totalXp(sections), day: '2026-10-13', skills, other: null, otherDay: null };
  const names = { [rsn.toLowerCase()]: { last: NOW - 2 * MINUTE, word: null, apart: false } };
  await mkdir(path.join(dir, 'market'), { recursive: true });
  const file = { version: MARKET_VERSION, accountId: ACCOUNT, ...emptyMarket(), names, ...MARKET_FILES[market](save) };
  await writeFile(path.join(dir, 'market', `${fileNameOf(ACCOUNT)}.json`), JSON.stringify(file));
}

// A purchase and a sale the player typed, and an offer that was seen from its start to its end.
async function writeGear(files, account) {
  await files.book.change(account, (book) => {
    let seen = 0;
    const newId = () => `seen-${(seen += 1)}`;
    const typed = [
      ['record-bought', { side: 'buy', itemId: FURY, quantity: 1, price: 2_450_000, day: '2026-08-20' }],
      ['record-sold', { side: 'sell', itemId: GODSWORD, quantity: 1, price: 18_400_000, day: '2026-09-23' }],
    ];
    let next = typed.reduce((held, [id, entry]) => addEntry(held, entry, { now: NOW - DAY, id }).book, book);
    const asked = { slot: 2, side: 'buy', itemId: ROBETOP, listed: 1_300_000, total: 1, done: 0, spent: 0, state: 'running' };
    const bought = { ...asked, done: 1, spent: 1_284_500, state: 'finished' };
    const at = NOW - 6 * DAY;
    next = seeOffers(next, { at, offers: [bought] }, { before: [asked], loginBefore: false, newId });
    return { book: seeOffers(next, { at: at + MINUTE, offers: [] }, { before: [bought], loginBefore: false, newId }) };
  });
}

// A trade that is open and one that is over, both with the plan they were begun with.
async function writeTrades(trades, account, mapping) {
  const about = (itemId) => ({ itemId, name: mapping[itemId].name, icon: mapping[itemId].icon, exempt: false });
  await trades.change(account, (ledger) => {
    const [then, lately] = [NOW - 5 * DAY, NOW - HOUR];
    const over = { ...about(RESTORE), plan: { buy: 11_000, sell: 12_000, quantity: 200 } };
    const open = { ...about(COMBAT_POTION), plan: { buy: 12_500, sell: 13_100, quantity: 60 } };
    let next = startTrade(ledger, over, { now: then, id: 'trade-over' }).ledger;
    next = addFill(next, 'trade-over', 'buy', { quantity: 150, price: 11_010 }, { now: then, id: 'fill-over-bought' }).ledger;
    next = addFill(next, 'trade-over', 'sell', { quantity: 150, price: 11_940 }, { now: then + HOUR, id: 'fill-over-sold' }).ledger;
    next = closeTrade(next, 'trade-over', { now: then + HOUR }).ledger;
    next = startTrade(next, open, { now: lately, id: 'trade-open' }).ledger;
    next = addFill(next, 'trade-open', 'buy', { quantity: 40, price: 12_490 }, { now: lately, id: 'fill-open-bought' }).ledger;
    next = addFill(next, 'trade-open', 'sell', { quantity: 10, price: 13_050 }, { now: lately + 10 * MINUTE, id: 'fill-open-sold' }).ledger;
    return { ledger: next };
  });
}

// What makes a price show wherever one can: both kinds of alerts are on, no trade is too small, and the gear has to move by little to be told of.
const SETTINGS = {
  selectedAccountId: ACCOUNT,
  tradingPrefs: { ...TRADING_DEFAULTS, minTradeProfit: 0 },
  tradingAlerts: ALERT_DEFAULTS,
  portfolio: { ...PORTFOLIO_DEFAULTS, alerts: true, moveGp: 100_000 },
};

// --- what every channel is asked ------------------------------------------------------------------

const OF_ACCOUNT = { accountId: ACCOUNT };

// What the player says of the market has to be another one than it is, and is taken back at once, so that the world is as it was.
const OTHER_MARKET = { main: 'hardcore', hardcore: 'main' };

// The argument of each channel that takes one. A function is given the market store of the world, and says it when it is asked.
export const ASKED = {
  // What is only read. The setup for Zulrah is free without premium, so that a locked player is answered too.
  setupGet: { activityId: 'boss:zulrah', variantId: null, onTask: false, monster: null },
  skillingGet: { skill: 'mining' }, // a dragon pickaxe is within reach, and the bank holds a rune one
  travelGet: { activityId: 'boss:zulrah', options: {} },
  progressGoal: { goalId: 'farm:vorkath' },
  tradingSeries: { id: SHARK, lookback: '24h' },
  tradingItem: { itemId: COMBAT_POTION }, // no trade worth making, so its two prices are shown as they are
  tradingSearch: 'shark',
  tradingTrades: { all: true },
  portfolioItem: { key: 'amulet of fury' },
  // What changes something.
  setupChoose: { ...OF_ACCOUNT, activityId: 'boss:zulrah', variantId: 'Zulrah/Strategies#g0' },
  setupCopy: 'banktags,1,Test,4151,-4151,layout,0,4151',
  slayerChoose: { ...OF_ACCOUNT, choice: 'generic' },
  accountSetManual: { ...OF_ACCOUNT, patch: { owned: [GODSWORD] } },
  accountSetUnlock: { ...OF_ACCOUNT, id: 'travel:fairy-rings', have: true },
  accountSetQuest: { ...OF_ACCOUNT, name: 'Dragon Slayer II', state: 'IN_PROGRESS' },
  accountSetFocus: { ...OF_ACCOUNT, target: { kind: 'goal', goalId: 'unlock:imbued-heart' } },
  playstyleSetPreferences: { ...OF_ACCOUNT, preferences: { style: 'ranged', length: 'short', rewards: ['gp'] } },
  playstyleDecide: { ...OF_ACCOUNT, target: 'zulrah', action: 'accept' },
  playstyleSetDoing: { ...OF_ACCOUNT, key: 'vorkath', on: true },
  playstyleSetFavourites: { ...OF_ACCOUNT, keys: ['vorkath', 'zulrah'] },
  playstyleUndecide: { ...OF_ACCOUNT, target: 'zulrah', actions: ['accept'] },
  playstyleClear: { ...OF_ACCOUNT, scope: 'preferences' },
  tradingWatch: { itemId: SHARK, note: 'for the raids', targetBuy: 700, targetSell: 900 },
  tradingUnwatch: { itemId: MONKFISH },
  tradingStart: { ...OF_ACCOUNT, itemId: SHARK, plan: { buy: 700, sell: 900, quantity: 500 } },
  tradingRecord: { ...OF_ACCOUNT, tradeId: 'trade-open', side: 'sell', quantity: 5, price: 13_070 },
  tradingTakeBack: { ...OF_ACCOUNT, tradeId: 'trade-open', fillId: 'fill-open-sold' },
  tradingFinish: { ...OF_ACCOUNT, tradeId: 'trade-open' },
  tradingReopen: { ...OF_ACCOUNT, tradeId: 'trade-over' },
  tradingRemove: { ...OF_ACCOUNT, tradeId: 'trade-over' },
  portfolioOwnSave: OF_ACCOUNT,
  portfolioRecord: { ...OF_ACCOUNT, side: 'buy', itemId: FURY, quantity: 1, price: 2_390_000, day: '2026-10-01' },
  portfolioCount: { ...OF_ACCOUNT, id: 'seen-1', counted: 'no' },
  portfolioMark: { ...OF_ACCOUNT, itemId: FURY, keep: true },
  portfolioRemove: { ...OF_ACCOUNT, id: 'record-sold' },
  marketAnswer: ({ marketOf }) => {
    const other = OTHER_MARKET[marketOf(ACCOUNT)];
    return { ...OF_ACCOUNT, market: other ?? 'unsure', when: other === undefined ? 'since' : 'now' };
  },
  marketRecord: { ...OF_ACCOUNT, recordId: 'record-bought', market: 'main' },
  marketUndo: ({ held }) => ({ ...OF_ACCOUNT, eventId: held(ACCOUNT).events.at(-1)?.id ?? 'none' }),
  checkFileSave: { from: NOW - 6 * 60 * 60_000, to: NOW },
  settingsSet: { bossSort: 'tier' },
  licenseActivate: 'NOT-A-KEY',
  licenseOverride: 'not the words',
  accountsAdd: 'Test Alt',
  accountsHide: ACCOUNT,
  accountsShow: ACCOUNT,
  accountsSelect: ACCOUNT,
  accountsRemove: ACCOUNT,
};

// The channels that change something, in an order in which each still finds what it asks for. They are asked after all
// others, or those would answer for an account that has changed.
export const CHANGES = [
  'setupChoose', 'setupCopy', 'slayerChoose', 'accountSetManual', 'accountSetUnlock', 'accountSetQuest', 'accountSetFocus',
  'playstyleSetPreferences', 'playstyleDecide', 'playstyleSetDoing', 'playstyleSetFavourites', 'playstyleUndecide', 'playstyleClear',
  'tradingWatch', 'tradingUnwatch', 'tradingStart', 'tradingRecord', 'tradingTakeBack', 'tradingFinish', 'tradingReopen',
  'tradingRemove', 'tradingTestAlert',
  'portfolioOwnSave', 'portfolioRecord', 'portfolioCount', 'portfolioMark', 'portfolioRemove',
  'marketAnswer', 'marketRecord', 'marketUndo',
  'settingsSet', 'licenseActivate', 'licenseOverride', 'syncRefresh',
  'accountsAdd', 'accountsHide', 'accountsShow', 'accountsSelect', 'accountsRemove',
];

const setupAt = (activityId, variantId = null) => ({ activityId, variantId, onTask: false, monster: null });
const LAVA_DRAGONS = setupAt('slayer:lava dragons', 'Slayer training#g3');
const RULE_OFF = { wildernessRiskOff: ['skilling:chaos-temple', 'slayer:lava dragons'] };
const AS_LISTED = { setupMode: 'recommended' };

// Two channels show their prices in more than one way, and one question does not bring out all of them. A setup says what an item
// costs that is missing. In the Wilderness it also says what is at stake and what stays at home for that, and with the rule
// switched off what everything is worth that would be lost. As the wiki lists it, it says what each alternative costs. When this
// list was made, every setup of the fixtures was asked for, in both modes, with the rule on and off and on a task or not: each part
// of an answer that followed the prices in one of them follows them in one of these. And a goal asks to buy things, beside what a
// boss earns.
// set: what the player has set while it is asked.
export const ASKED_TOO = [
  { name: 'setupGet', about: 'as the wiki lists it', asked: setupAt('boss:zulrah'), set: AS_LISTED },
  { name: 'setupGet', about: 'in the Wilderness', asked: setupAt('skilling:chaos-temple') },
  { name: 'setupGet', about: 'in the Wilderness with the rule off', asked: setupAt('skilling:chaos-temple'), set: RULE_OFF },
  { name: 'setupGet', about: 'in the Wilderness as the wiki lists it', asked: setupAt('skilling:chaos-temple'), set: AS_LISTED },
  { name: 'setupGet', about: 'for a task in the Wilderness with the rule off', asked: LAVA_DRAGONS, set: RULE_OFF },
  { name: 'setupGet', about: 'with more than there is room for', asked: setupAt('skilling:black-chinchompas') },
  { name: 'setupGet', about: 'at a boss in the Wilderness', asked: setupAt('boss:callisto') }, // the prices choose its bolts
  { name: 'setupGet', about: 'at a boss with more inventories', asked: setupAt('boss:calvarion') },
  { name: 'setupGet', about: 'at a boss where something stays at home', asked: setupAt('boss:chaos-elemental') },
  { name: 'progressGoal', about: 'with things to buy', asked: { goalId: 'unlock:imbued-heart' } },
];

// --- the parts ------------------------------------------------------------------------------------

// The engines over the parts of a world, with the one way to a price before them.
function enginesOf({ datasets, timeseries, pastPrices, dayPrices, marketStore, marketDesk, ...parts }) {
  const { marketOf, stampOf, held, change } = marketStore;
  const gate = createPriceGate({ datasets, timeseries, pastPrices, dayPrices, marketOf, stampOf, viewOf: marketDesk.view });
  return createEngines({ gate, marketFile: held, changeMarket: (id, fn) => change(parts.store.get(id), fn), ...parts });
}

// The registry of the app over the values of the fixtures and the prices of the world, each file there from the start.
// They keep for an hour, so that both sets of prices are as current as each other. asked(name): told of each file that is
// asked for by its name, whatever becomes of it.
function openDatasets(values, prices, asked) {
  const lacking = prices === null ? undefined : GATED.find((name) => !Object.hasOwn(prices, name));
  if (lacking !== undefined) throw new Error(`the prices of odd.js have no ${lacking}`);
  const copyOf = (name) => {
    if (!GATED.includes(name)) return { value: values[name], fetchedAt: NOW - 20 * MINUTE - 7_919 };
    return prices === null ? null : { value: prices[name], fetchedAt: prices.fetchedAt };
  };
  const registry = createDatasets({
    http: {}, cache: { get: async (name) => copyOf(name), set: async () => {} }, now: () => NOW,
    defs: Object.fromEntries(Object.keys(values).map((name) => [name, {
      ttlMs: HOUR,
      load: async () => {
        const copy = copyOf(name);
        if (copy === null) throw new Error(`this world has no ${name}`);
        return copy.value;
      },
    }])),
  });
  return {
    ...registry,
    get(name, options) {
      asked(name);
      return registry.get(name, options);
    },
    refresh(name) {
      if (name !== undefined) asked(name);
      return registry.refresh(name);
    },
  };
}

// What the wiki answers beside its files: the history of an item, and an hour of 30 days ago. Everything else is a request
// nobody expected: it is noted by its address, since whoever asked may keep the fault to itself.
function openWiki(prices, asked, unexpected) {
  return {
    async getJson(url) {
      const [, ask] = url.split(`${PRICES_BASE}/`);
      const history = /^timeseries\?id=(\d+)&lookback=(\w+)$/.exec(ask ?? '');
      const isPast = /^1h\?timestamp=\d+$/.test(ask ?? '');
      if (history === null && !isPast) {
        unexpected.push(url);
        throw new Error(`nobody expected a request to ${url}`);
      }
      asked(url);
      if (prices === null) throw new Error('this world has no prices');
      return isPast ? prices.past : prices.series(Number(history[1]), history[2]);
    },
  };
}

async function readFiles(dir) {
  const files = {};
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  for (const entry of entries.filter((each) => each.isFile())) {
    const file = path.join(entry.parentPath, entry.name);
    files[path.relative(dir, file).replaceAll('\\', '/')] = await readFile(file, 'utf8');
  }
  return files;
}

// What the two desks call the parts of their answers that have not come yet.
const ON_THE_WAY = ['waiting', 'renewing', 'checking'];

// --- a world --------------------------------------------------------------------------------------

// market: 'main', 'hardcore' or 'unknown', or 'league' for an account that was seen in a League alone.
// prices: of oddPrices(), or null for a world in which no price ever came. unlocked: whether the player has premium.
// → { ask(name, asked, set), files(), notified, sent, requested, tick(), close(), markets }
//   ask(name, asked, set): calls the channel of that name as the page would, with ASKED[name] if nothing else is given. → what
//     the page gets. set: settings the player changes before it and changes back after it, none if nothing is given.
//   files(): → { [path]: content } of everything the app wrote
//   notified: what the player was told outside the window, [{ title, body, … }]
//   sent: what the engines sent to the page without being asked, [{ event, payload }]
//   requested: the name of each file that was asked for, and the address of each request
//   tick(): the minute of the alerts, both kinds, over once whatever it began is over
//   close(): takes the files away. Throws where the app asked for something nobody expected, with the address.
//   markets: createMarketStore() over the files of the world
export async function openChannels({ market, prices, unlocked = true }) {
  if (Date.now() !== NOW) throw new Error('hold the clock at NOW before a world is opened');
  const dir = await mkdtemp(path.join(tmpdir(), 'gearscape-channels-'));
  try {
    return await openIn(dir, { market, prices, unlocked });
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}

async function openIn(dir, { market, prices, unlocked }) {
  const { values, tables } = await gameData();
  const now = () => NOW;
  let lastId = 0;
  const newId = () => `new-${(lastId += 1)}`;
  const [requested, unexpected, notified, sent] = [[], [], [], []];

  const settings = createSettings(path.join(dir, 'settings.json'));
  await settings.set(SETTINGS);
  const store = createAccountStore(path.join(dir, 'accounts'), { now });
  await store.apply(accountPartial());
  await store.setTradeWatch(ACCOUNT, MONKFISH, { note: 'for the next trip', targetBuy: 140 });
  await store.setFocus(ACCOUNT, { kind: 'boss', key: 'yama' }); // not ready, and Upgrades knows items for it
  await writeMarket(dir, market, store.get(ACCOUNT));
  const marketStore = createMarketStore({ dir, now, newId });
  await marketStore.load(store.list());
  const known = marketStore.marketOf(ACCOUNT);
  if (known !== MARKETS_OF[market]) throw new Error(`the file of the world "${market}" says ${known}`);

  const datasets = openDatasets(values, prices, (name) => requested.push(name));
  const http = openWiki(prices, (url) => requested.push(url), unexpected);
  const portfolioFiles = createPortfolioFiles({ dir, now, newId });
  const trades = createTrades({ dir: path.join(dir, 'trades'), now, newId });
  await writeGear(portfolioFiles, store.get(ACCOUNT));
  await writeTrades(trades, store.get(ACCOUNT), values.mapping);

  const sync = {
    state: () => ({ activeId: ACCOUNT }), select: async () => ({ activeId: ACCOUNT }), refresh: async () => ({ activeId: ACCOUNT }),
    addByRsn: async () => ({ error: 'not-here' }), hide: async () => true, show: async () => true, remove: async () => true,
  };
  const licensing = {
    isUnlocked: () => unlocked,
    status: () => ({ unlocked, owner: false, hasLicense: unlocked }),
    activate: async () => ({ ok: false, reason: 'unavailable', unlocked }),
    setOwnerOverride: async () => ({ ok: false, owner: false, unlocked }),
  };

  const emit = (event, payload) => sent.push(structuredClone({ event, payload }));
  // Nobody plays in these worlds, no save is held, and the clock is right.
  const marketDesk = createMarketDesk({
    store, markets: marketStore, listedOf: () => null, look: async () => {}, emit, clock: { isWrong: () => false }, now,
    judge: { isOther: () => false, claim: async () => false, playing: () => ({ isPlaying: false, showsPlace: false, withoutProofMs: 0, settingsLooked: true }) },
    recordOf: createRecordFinder({ store, files: portfolioFiles, trades }),
  });
  const gearWatch = createGearWatch({
    files: portfolioFiles, isGear: () => engines.isGear(),
    isOn: () => readPortfolioSettings(settings.get()).watch, isKnown: (id) => store.get(id) !== null,
  });
  const engines = enginesOf({
    datasets, timeseries: createTimeseriesCache({ http, now }), pastPrices: createPastPrices({ http, now }), dayPrices: createPastPrices({ http, now, ...DAY_AGO }), marketStore, marketDesk,
    store, settings, tables, isUnlocked: licensing.isUnlocked, trades, portfolioFiles, gearWatch, now,
    emit, yieldImpl: () => Promise.resolve(),
  });

  const timers = [];
  const alertParts = {
    settings, activeId: () => ACCOUNT, marketOf: marketStore.marketOf, stampOf: marketStore.stampOf, now,
    setIntervalImpl: (work) => timers.push(work), clearIntervalImpl: () => {},
    notify: async (alert) => notified.push(alert) > 0,
  };
  const tradeAlerts = createTradeAlerts({
    ...alertParts, look: engines.trading.look, sinking: engines.trading.sinking, drops: engines.trading.drops,
    onAlert: (accountId, alert) => {
      engines.trading.noteAlert(accountId, alert);
      emit('trading-alert', { accountId, alert });
    },
  });
  const portfolioAlerts = createPortfolioAlerts({ ...alertParts, desk: engines.portfolio });
  tradeAlerts.start();
  portfolioAlerts.start();

  // One look at slots that were empty, which is enough for a file. It goes nowhere.
  const sight = { at: NOW, last: null, from: NOW, app: '2.4.2-beta.16', id: ACCOUNT, world: null, outside: null, xp: null, own: true, by: 'guess', offers: [] };
  const { save: saveCheckFile } = createCheckFile({
    read: async () => ({ accounts: [{ id: ACCOUNT, sights: [sight] }], unread: 0 }), books: async () => new Map(), names: async () => () => null,
    isShown: () => true, worldAt: () => null, version: '2.4.2-beta.16', pickFile: async (name) => name, writeFile: async () => {},
  });
  const handlers = new Map();
  registerIpc({
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) }, isTrustedSender: () => true,
    sync, store, datasets, engines, marketDesk, settings, licensing, openExternal: async () => {}, copyText: () => {}, testAlert: tradeAlerts.test, saveCheckFile,
  });

  const call = async (name, asked) => structuredClone(await handlers.get(CHANNELS[name])({}, structuredClone(asked)));
  async function ask(name, given = ASKED[name], set = {}) {
    const asked = typeof given === 'function' ? given(marketStore) : given;
    const changed = Object.keys(set);
    if (changed.length === 0) return call(name, asked);
    const before = await call('settingsGet');
    await call('settingsSet', set);
    try {
      return await call(name, asked);
    } finally {
      await call('settingsSet', Object.fromEntries(changed.map((key) => [key, before[key]])));
    }
  }

  // Two pages answer at once, and tell the page later that the rest has come: where the gear is needed, the prices of 30 days
  // ago and the histories. Resolves once neither of them waits for anything more, so that no answer hangs on how fast the
  // computer is. It counts its turns and not the time.
  async function settle() {
    for (let turn = 0; turn < 10_000; turn += 1) {
      const [bank, trading] = [await ask('portfolioGet'), await ask('tradingGet')];
      if (![bank.needs, bank.month, trading.best?.state].some((state) => ON_THE_WAY.includes(state))) return;
      await new Promise((resolve) => setImmediate(resolve));
    }
    throw new Error('Bank or GE Trading still waits for something');
  }

  const world = {
    notified, sent, requested, markets: marketStore,
    ask,
    files: () => readFiles(dir),
    async tick() {
      for (const work of timers) await work();
      await settle();
    },
    async close() {
      tradeAlerts.stop();
      portfolioAlerts.stop();
      marketStore.close();
      await rm(dir, { recursive: true, force: true });
      if (unexpected.length > 0) throw new Error(`the app asked for ${unexpected.join(' and ')}`);
    },
  };
  await settle();
  return world;
}
