// What every page about an account that plays in the main game answers, over the fixtures, as a short name for each answer. The
// names of version 2.4.2-beta.15 are kept in beta15.json, and a character of the main game must have the same ones ever after:
// nobody who never saw the Hardcore Worlds is to notice that there is a second market.
//
// beta15.json was recorded by running beta15.test.js inside a checkout of that version with GEARSCAPE_RECORD_BETA15=1 (this file,
// the test and nothing else copied into it). It holds no answers, only names, so no text or figure of the wiki stands in it.
//
// GE Trading has other defaults since, so it is asked with the settings of that version. What it recommends rests on another
// check by now, the last week in place of the last 24 hours, and on what was seen in the Grand Exchange, which My trades
// shows since: the names of those answers (RECOMMENDED) are of the version after 2.4.2-beta.18. Whoever changes what is recommended records them again, and nothing else, with GEARSCAPE_RECORD_BETA15=recommended.
import { createHash } from 'node:crypto';
import { DEFAULT_SETTINGS } from '../../../src/main/settings.js';
import { addDays } from '../../../src/shared/portfolio/days.js';
import { xpForLevel } from '../../../src/shared/skills.js';
import * as portfolio from '../../shared/portfolio/data.js';
import { goalAccount, milestones, progressDatasetValues, questNames, transports } from '../../shared/progress/goalData.js';
import * as fx from '../../shared/setup/data.js';
import { avg, inputs, series, week } from '../../shared/trading/data.js';

// The fields that came with the second market and the one judge of whose save RuneLite shows, and with what each sale earned and what
// was sold out of an older copy of storage. A page of the main game may have them, and nothing else that is new.
// Then what came with the least profit of a trade, the alerts of falls, and the protection from the followers of the gods.
export const NEW_FIELDS = Object.freeze(['minTradeProfit', 'profitPerHour', 'riskLevel', 'drops', 'recentAlerts', 'protection', 'noPrices', 'market', 'aside', 'isAside', 'elsewhere', 'elsewhereCount', 'keptOut', 'without', 'repeats', 'marketView', 'wordId', 'earned', 'earnedOn', 'lessCopy', 'dealings', 'unknownSold']);

// The answers that rest on what GE Trading recommends.
export const RECOMMENDED = /^GE Trading: (?:view|look|trades|trades of one item|item \d+)$/;

export const NOW = portfolio.NOW;
const DAY_MS = 24 * 60 * 60 * 1000;

// --- a name for an answer -------------------------------------------------------------------------

// Times are told by their distance from the moment they belong to: noon of a day is another moment in every time zone.
function timeOf(value) {
  if (Math.abs(value - fx.FIXTURE_NOW) < 2 * DAY_MS) return `fixture ${value - fx.FIXTURE_NOW}`;
  if (Math.abs(value - NOW) < 60 * DAY_MS) return `now ${value - NOW}`;
  if (Math.abs(value * 1000 - NOW) < 60 * DAY_MS) return `seconds ${value - NOW / 1000}`;
  return value;
}
// How sure Bank is of a row of a history is new as well. Its field is called `state`, as are others that were there before, so it
// is told by the two new ones beside it.
const isNew = (value, key) => NEW_FIELDS.includes(key) || (key === 'state' && Object.hasOwn(value, 'repeats') && Object.hasOwn(value, 'without'));
function plain(value) {
  if (value instanceof Map) return ['Map', [...value].map(plain)];
  if (value instanceof Set) return ['Set', [...value].map(plain)];
  if (Array.isArray(value)) return value.map((entry) => plain(entry) ?? null);
  if (typeof value === 'number') return timeOf(value);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).filter((key) => !isNew(value, key)).toSorted().map((key) => [key, plain(value[key])]));
}
// The app was called GearScape then. Its name is all that a text may differ in.
export const nameOf = (answer) => createHash('sha256').update((JSON.stringify(plain(answer)) ?? 'undefined').replaceAll('PvMCore', 'GearScape')).digest('hex').slice(0, 24);

export function hasNewField(value) {
  if (value instanceof Map || value instanceof Set) return [...value].some(hasNewField);
  if (value === null || typeof value !== 'object') return false;
  return Object.keys(value).some((key) => !Array.isArray(value) && NEW_FIELDS.includes(key)) || Object.values(value).some(hasNewField);
}

// --- what the engines are built from --------------------------------------------------------------

export const settingsOf = (more) => ({ get: () => ({ ...DEFAULT_SETTINGS, ...more }) });
export const storeOf = (account) => ({ get: (id) => (id === account.id ? account : null), setManual: async () => null });
const datasetsOf = (values) => ({
  get: async (name) => (Object.hasOwn(values, name) ? { value: values[name], fetchedAt: NOW - 1000 } : null),
  refresh: async () => {},
  status: () => Object.keys(values).map((name) => ({ name, ttlMs: 300_000, stale: false, error: null })),
});
const NO_SERIES = { get: async () => ({ timestep: 300, points: [] }), held: () => null };

export const setupValues = () => ({
  equipment: fx.equipment(),
  aliases: fx.aliases(),
  mapping: fx.mapping(),
  prices: fx.prices(),
  'item-index': { rows: fx.itemRows(), stats: { raw: fx.rawItemRows().length, noId: 0, nonNumeric: 0 } },
  'gear-tables': {
    pages: Object.fromEntries([
      ...fx.GOLDEN.map((title) => [title, fx.pageEntry(title)]),
      ...fx.SLAYER_GOLDEN.map((title) => [title, fx.slayerPageEntry(title)]),
      ...fx.WILDERNESS_GOLDEN.map((title) => [title, fx.wildernessPageEntry(title)]),
      ...fx.SKILLING_GOLDEN.map((title) => [title, fx.skillingPageEntry(title)]),
    ]),
    order: [...fx.gearTitles(), ...fx.WILDERNESS_GOLDEN, ...fx.SKILLING_GOLDEN],
  },
  monsters: { rows: fx.monsterRows(), categories: fx.slayerCategories(), attributesFrom: 'bucket' },
  'boss-pages': {
    boss: { revid: 1, timestamp: '2026-10-12T08:00:00Z', content: fx.bossWikitext() },
    ladder: { revid: 2, timestamp: '2026-10-12T08:00:00Z', content: fx.ladderWikitext() },
  },
  'money-making': Object.fromEntries(fx.rawMoneyMaking().map((row) => [row.page_name, Number(row.value)])),
  'slayer-tasks': fx.slayerTasksValue(),
  ...progressDatasetValues(),
});
export const tables = () => ({ ...fx.tables(), questNames: questNames(), milestones: milestones(), transports: transports() });

// --- the answers ----------------------------------------------------------------------------------

// The pages about bosses, setups, skills, upgrades and progress, for one account.
async function ofBosses(build, say, account, more = {}) {
  const { id } = account;
  const values = setupValues();
  const engines = build({ datasets: datasetsOf(values), store: storeOf(account), settings: settingsOf(more), tables: tables() });
  await say('bank', () => engines.bank(id));
  const list = await say('bosses', () => engines.bosses(id));
  for (const { activityId } of list.rows) await say(`setup ${activityId}`, () => engines.setup(id, { activityId }));
  for (const page of ['skills', 'slayer', 'progress', 'quests', 'diaries', 'combat', 'playstyle', 'focus', 'upgrades']) await say(page, () => engines[page](id));
  for (const { key } of (await engines.skills(id)).skills) await say(`skill ${key}`, () => engines.skill(id, key));
  const { groups } = await engines.progress(id);
  for (const { goals } of groups) for (const goal of goals) await say(`goal ${goal.id}`, () => engines.goal(id, goal.id));
}

const OF_THEN = { tradingPrefs: { budget: 100_000_000, minTradeProfit: 0 }, tradingAlerts: { enabled: false, minutes: 30, minProfit: 0, minRoi: 0, minConfidence: 'medium', minVolume: 0 } };

// GE Trading and My Trades, over invented items that trade the same all day long.
async function ofTrading(build, say) {
  const items = Array.from({ length: 12 }, (_, i) => {
    const units = 500 - i;
    return { id: i + 1, name: `Item ${i + 1}`, low: 1000, high: 1200, limit: 10_000, avg5m: avg(1200, 1000, units, units), avg1h: avg(1200, 1000, units * 12, units * 12) };
  });
  const given = inputs(items, NOW);
  const historyOf = (id, lookback) => {
    const { avg5m: { highPriceVolume: units }, avg1h: { highPriceVolume: unitsAnHour } } = items.find((item) => item.id === id);
    if (lookback === '7d') return { timestep: 3600, points: week(() => avg(1200, 1000, unitsAnHour, unitsAnHour), NOW) };
    return { timestep: 300, points: series(() => avg(1200, 1000, units, units), NOW) };
  };
  const timeseries = { get: async (...asked) => historyOf(...asked), held: historyOf };
  const account = { id: 'hash:1', rsn: 'Test Main', mode: 'main', sections: {}, manual: { trading: { watchlist: [{ id: 3, addedAt: 1 }] } }, revision: 1 };
  const ledger = {
    version: 1,
    trades: [portfolio.tradeOf(1, 100, 1000, portfolio.ago(3)), portfolio.tradeOf(2, 50, 1010, portfolio.ago(1), { closed: false }), portfolio.tradeOf(5, 0, 0, portfolio.TODAY, { closed: false })],
  };
  const engines = build({
    datasets: datasetsOf({ mapping: given.mapping, prices: given.latest, 'prices-5m': given.avg5m, 'prices-1h': given.avg1h }),
    store: storeOf(account), settings: settingsOf(OF_THEN), timeseries, trades: { get: async () => ledger },
  });
  const { trading } = engines;
  await say('view', () => engines.geTrading(account.id));
  await say('series', () => engines.geTradingSeries(account.id, 1, '24h'));
  await say('look', () => trading.look(account.id));
  await say('trades', () => trading.trades(account.id));
  await say('trades of one item', () => trading.trades(account.id, { itemId: 1 }));
  for (const { id } of items) await say(`item ${id}`, () => trading.item(account.id, id));
  await say('search', () => trading.search(account.id, 'item 1'));
}

// Bank, for each of those who see something else of it.
async function ofPortfolio(build, say) {
  const { WHIP, SCYTHE, CLAWS, RING, SCIMITAR, GLOVES, WEBWEAVER, SHARK, COINS, M, ago } = portfolio;
  const held = {
    bank: [[WHIP, 2], [SCYTHE], [RING], [SCIMITAR, 3], [WEBWEAVER], [SHARK, 100], [COINS, 5 * M]], inventory: [[CLAWS]], equipment: [[GLOVES]],
  };
  const book = {
    ...portfolio.bookOf(
      ['buy', WHIP, 1, 1_800_000, ago(20)], ['sell', WHIP, 1, 2_100_000, ago(5)], ['buy', RING, 1, 2_500_000, null], ['buy', SCIMITAR, 3, 70_000, ago(38)],
      ['buy', portfolio.RAPIER, 1, 90 * M, ago(30)], ['sell', portfolio.RAPIER, 1, 99 * M, ago(10)],
    ),
    offers: [portfolio.offerOf(CLAWS, 1, 41 * M, ago(12))],
  };
  const ledger = { version: 1, trades: [portfolio.tradeOf(SCIMITAR, 2, 65_000, ago(15)), portfolio.tradeOf(WHIP, 1, 1_600_000, ago(8), { closed: false })] };
  const use = portfolio.usedOf({ [WHIP]: { worn: portfolio.stretch(3), fight: portfolio.stretch(3) }, [SCIMITAR]: {}, [CLAWS]: { first: addDays(portfolio.TODAY, -12) } });
  const values = { ...setupValues(), equipment: portfolio.equipment, aliases: portfolio.aliases, mapping: portfolio.mapping, prices: portfolio.prices };
  for (const [who, over, isUnlocked] of [['premium', {}, true], ['free', {}, false], ['ironman', { mode: 'ironman' }, true]]) {
    const account = portfolio.accountOf(held, over);
    const engines = build({
      datasets: datasetsOf(values), store: storeOf(account), settings: settingsOf({ portfolio: { alerts: true } }), tables: tables(), isUnlocked: () => isUnlocked,
      trades: { get: async () => ledger }, portfolioFiles: { book: { get: async () => book }, use: { get: async () => use } },
      pastPrices: { ask: async () => true, held: () => ({ at: NOW, prices: portfolio.past }), state: () => 'ready' },
      gearWatch: { setupsOf: () => [], leftOut: () => [], isOther: () => false, claim: async () => false },
    });
    // The first answer has where the gear is needed worked out, and waits for that at most for a moment. The one after it is whole.
    await engines.portfolio.view(account.id);
    await say(`${who} view`, async () => {
      for (let tries = 0; ; tries += 1) {
        const view = await engines.portfolio.view(account.id);
        if (tries > 200 || !['waiting', 'renewing'].includes(view.states?.needs)) return view;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    });
    for (const id of [WHIP, SCYTHE, CLAWS, RING, SCIMITAR, GLOVES, WEBWEAVER, portfolio.RAPIER]) {
      await say(`${who} item ${id}`, () => engines.portfolio.item(account.id, portfolio.index.familyOf(id).key));
    }
    await say(`${who} notable`, () => engines.portfolio.notable(account.id));
  }
}

const levels = (given) => Object.fromEntries(Object.entries(given).map(([skill, level]) => [skill, { level, xp: xpForLevel(level), rank: null }]));

// A player with levels, on a Slayer task and with a boss in mind.
export function player(over = {}) {
  const account = fx.accountWith({
    bank: fx.bank('mid'), inventory: [], equipment: [], skills: levels({ attack: 80, strength: 80, defence: 75, ranged: 85, magic: 82, hitpoints: 85, prayer: 70, slayer: 78 }),
    slayer: { task: 'Blue dragons', amount: 100, initialAmount: 150, location: null, points: 10, streak: 3, bossName: null, master: 'Duradel', unlocks: null, autoKill: null },
    activities: { Vorkath: 60, Zulrah: 4 },
  });
  const wishes = { focus: { target: { kind: 'boss', key: 'vorkath' }, at: NOW }, playstyle: { preferences: { rewards: ['gp'] }, decisions: [], favourites: ['zulrah'], doing: [] } };
  return { ...account, manual: { ...account.manual, ...wishes }, ...over };
}

// build(given): engines over { datasets, store, settings, tables, isUnlocked, timeseries, trades, portfolioFiles, pastPrices, gearWatch, now }, of
// which a part is given each time. → { names: { [what was asked]: the name of the answer }, answers: the answers themselves }
export async function answersOf(build) {
  const names = {};
  const answers = {};
  const sayer = (part) => async (what, ask) => {
    const answer = await ask();
    answers[`${part}: ${what}`] = answer;
    names[`${part}: ${what}`] = nameOf(answer);
    return answer;
  };
  const make = (given) => build({ now: () => NOW, timeseries: NO_SERIES, ...given });
  await ofBosses(make, sayer('a player with levels'), player());
  await ofBosses(make, sayer('a player with quests'), goalAccount('late', 'full'), { setupMode: 'recommended' });
  await ofBosses(make, sayer('an ironman without the Wilderness rule'), { ...goalAccount('early', 'noExporter'), mode: 'ironman' }, { wildernessRiskOff: ['boss:callisto', 'boss:vetion'] });
  await ofTrading(make, sayer('GE Trading'));
  await ofPortfolio(make, sayer('Bank'));
  return { names, answers };
}
