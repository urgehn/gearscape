// The registry and what all views have in common: the shape the contract
// gives a view module, and that every handler and link their markup names
// exists. A name in the markup without a handler would be a dead button.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import pkg from '../../../package.json';
import { isAllowedExternal } from '../../../src/main/ipc.js';
import { FOLDS, KEYED_FOLDS, setFold } from '../../../src/renderer/components/fold.js';
import * as marketWords from '../../../src/renderer/components/market/words.js';
import { NAV_GROUPS, focusSelector, pageTitle } from '../../../src/renderer/frame.js';
import { html, toString } from '../../../src/renderer/html.js';
import { ENTER_ATTRIBUTE, actedSelector } from '../../../src/renderer/motion.js';
import { VIEWS } from '../../../src/renderer/views/index.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import {
  DAY,
  FRESH_INSTALL,
  HOUR,
  NEXT_GOALS,
  NEXT_KINDS,
  KNOWN_ACCOUNTS,
  NOW,
  QUESTS_KINDS,
  QUEST_PAGES,
  SETUP_KINDS,
  SKILLING_KINDS,
  UPGRADES_KINDS,
  accountAnswer,
  accountData,
  appSettings,
  bankView,
  bankViewWithoutPrices,
  bossList,
  count,
  dashboardData,
  datasets,
  fakeContext,
  heldBackSetup,
  nextFocusSamples,
  nextSample,
  nextStepsView,
  playsOnMain,
  playstyleSamples,
  questsSample,
  SLAYER_KINDS,
  settingsData,
  setupView,
  setupViewFor,
  skillingSample,
  slayerSample,
  slots,
  syncState,
  syncWithHiscores,
  testAccount,
  travelSample,
  upgradesSample,
  upgradesViewFor,
  wildernessBossList,
  wildernessSetupViewFor,
} from './samples.js';
import { ASSISTANT_SAMPLES, ASSISTANT_STATES } from './geTradingAssistantSamples.js';
import { ITEMS, tradingAnswer } from './geTradingSamples.js';
import { PORTFOLIO_SAMPLES, PORTFOLIO_STATES, noPricesOf, portfolioOf } from './portfolioSamples.js';

// The handlers renderer/index.js provides for every view. 'open-slayer' and 'dismiss-banner'
// belong to the banner of a Slayer task change (the task of the Dashboard names the first of
// them too); 'dismiss-notice' dismisses the silent-failure notice that shares the banner slot, as the
// trade alert does (components/trading/tradeAlert.js);
// 'dismiss-update' dismisses the update banner (update.js); 'sources' opens the Sources
// panel of the top bar; the account chip opens the account menu and its choices work wherever the
// menu stands (components/accountMenu.js), as does removing an account from it and the way to the
// accounts in Settings; 'fold' opens and closes a fold of any view (components/fold.js).
const GLOBAL_ACTIONS = [
  'nav',
  'reload',
  'about',
  'refresh',
  'open-external',
  'open-slayer',
  'dismiss-banner',
  'dismiss-notice',
  'trade-alert-open',
  'trade-alert-list',
  'dismiss-trade-alert',
  'check-update',
  'restart-update',
  'dismiss-update',
  'sources',
  'account-menu',
  'account-follow',
  'account-use',
  'account-add',
  'account-remove-ask',
  'account-remove-cancel',
  'account-remove',
  'account-manage',
  'fold',
];
// Every sentence about where a character plays, as it is written into a page. The words of its buttons stand elsewhere too.
const textsOf = (value) => (typeof value === 'string' ? [value] : value !== null && typeof value === 'object' ? Object.values(value).flatMap(textsOf) : []);
const MARKET_TEXTS = [
  ...textsOf(marketWords), ...Object.values(marketWords.DOUBT_TEXTS).map((text) => text('Test Main')),
  ...['titleText', 'waitingText', 'unsureText', 'noRatesText', 'hardcoreText', 'lostText'].map((name) => marketWords[name]('Test Main')),
  ...['saved', 'not-saved'].map(marketWords.noticeText),
].filter((text) => /[.?]$/.test(text)).map((text) => toString(html`${text}`));
const EVENTS = ['account-changed', 'sync-status', 'data-status', 'trading-checked', 'trading-alert', 'portfolio-checked', 'trades-seen'];
// The actions of a switch or a fold that show the view again around the control that was used.
const REDRAWING = [
  'fold', 'setup-mode', 'setup-details', 'setup-variant', 'setup-inventory', 'setup-on-task', 'setup-risk', 'slayer-choose', 'slayer-monster', 'skilling-choose', 'boss-sort', 'boss-state', 'bank-sort',
  'gear-filter', 'gear-side',
  'travel-place', 'travel-have', 'quests-tab', 'quests-order', 'quests-filter',
];

// The bank setup of Vorkath with a second wiki inventory, so that the tabs of the panel are on
// screen. No setup of the fixtures has two.
function withTwoInventories() {
  const view = setupView('bank');
  const second = structuredClone(view.result.inventories[0]);
  second.label = 'With a cannon';
  view.result.inventories.push(second);
  return view;
}

// Why a character gets no prices: another market, and one nobody knows, which the page asks about.
const ASKED = [noPricesOf('hardcore'), noPricesOf('unknown', { ask: 'unsure' })];
// A page that asks at the setup that is held back: by itself, and once the player tells it to.
const askedAt = (sample) => ['now', 'unsure'].map((ask) => ({ ...sample, setup: heldBackSetup(sample.setup, noPricesOf('unknown', { ask })) }));

// For each view: data sets that between them bring every part of its markup on screen.
const SAMPLES = {
  // Each state of the task card, a list without a ready boss and with missing data, levels
  // that are not known, and parts that could not be loaded.
  dashboard: [
    FRESH_INSTALL().dashboard,
    dashboardData(),
    // With starred bosses, so the Favorites card and its open-fav-boss control are drawn.
    dashboardData({ settings: appSettings({ favoriteBosses: ['vorkath', 'zulrah'] }) }),
    // After an update, with what is new.
    dashboardData({ settings: appSettings({ installed: { version: pkg.version, builtAt: NOW - DAY, since: NOW, previous: null } }) }),
    ...['notSynced', 'noTask', 'bossUnnamed', 'noTier', 'runelite', 'unknown', 'bossTask'].map((kind) => dashboardData({ slayer: slayerSample(kind).slayer })),
    dashboardData({ list: bossList({ rows: bossList().rows.filter((row) => row.state !== 'ready'), missing: ['gear-tables'], errors: 1 }) }),
    dashboardData({ account: accountAnswer(testAccount(), { combatLevel: null, totalLevel: null }) }),
    dashboardData({ slayer: null, slayerFailed: true, list: null, listFailed: true }),
    // Slayer data older than a day, which says its age (a younger one leaves it to the Sources panel).
    dashboardData({ slayer: { ...slayerSample('blueDragons').slayer, at: NOW - 2 * DAY } }),
    // The suggested way to the task's first place (Getting there).
    dashboardData({ slayer: { ...slayerSample('blueDragons').slayer, travelHint: reason('ROUTE_HINT', { methods: ['Fairy ring AKQ'], place: 'Taverley Dungeon' }) } }),
    // Next steps without the exporter, with nothing to suggest, and a part that could not be loaded.
    dashboardData({ next: nextStepsView({ form: 'noExporter', task: false, trim: true }) }),
    dashboardData({ next: nextStepsView({ task: false, empty: true }) }),
    dashboardData({ next: null, nextFailed: true }),
  ],
  account: [
    FRESH_INSTALL().account,
    accountData({ active: null, sync: syncState({ activeId: null, reason: 'none' }) }),
    accountData(),
    // An account with nothing synced, for each thing sync can say about its hiscores lookup.
    accountData({ active: accountAnswer(testAccount(), { combatLevel: null, totalLevel: null }) }),
    accountData({ active: accountAnswer(testAccount(), { combatLevel: null, totalLevel: null }), sync: syncWithHiscores({ at: null, error: null }) }),
    accountData({ active: accountAnswer(testAccount(), { combatLevel: null, totalLevel: null }), sync: syncWithHiscores({ at: null, error: 'Could not reach secure.runescape.com' }) }),
    accountData({ active: accountAnswer(testAccount(), { combatLevel: null, totalLevel: null }), sync: syncWithHiscores({ at: null, error: 'not found on hiscores' }) }),
    // Where it plays: not known, moved from Hardcore Worlds by the word of the player, and lost.
    accountData({ market: playsOnMain({ market: 'unknown', basis: null, ask: 'now', periods: [] }) }),
    accountData({ market: playsOnMain({ basis: 'player', canUndo: 'e1', canSay: ['hardcore', 'main'], periods: [{ id: 'p1', market: 'hardcore' }, { id: 'p2', market: 'main' }] }) }),
    accountData({ market: playsOnMain({ wasLost: true, canSay: ['main'] }) }),
    // RuneLite shows another save of it, or one the player said is their own.
    accountData({ sync: syncState({ otherSave: { why: 'two-names', canClaim: true, isKnown: true, name: 'Test Main' } }) }),
    accountData({ sync: syncState({ ownSaid: 'Test Main' }) }),
    // An account that has marked items as not usable in a setup, whose skills are older than a day.
    accountData({ active: accountAnswer(testAccount({ manual: { unusable: [4151, 11802] }, sections: { skills: { value: {}, source: 'hiscores', at: NOW - 2 * DAY } } })) }),
  ],
  bank: [
    FRESH_INSTALL().bank,
    ...[
      bankView(),
      bankView({ unpricedCount: 0 }),
      bankView({ complete: false, sources: [], slots: slots() }),
      bankView({ totalValue: null, notGearCount: null, unpricedCount: null, slots: slots(), dataAt: null, pricesAt: null }),
      bankViewWithoutPrices(),
      // A bank older than a day, which says its age (a younger one leaves it to the Sources panel).
      bankView({ sources: [{ section: 'bank', source: 'exporter', at: NOW - 2 * DAY }] }),
    ].map((view) => portfolioOf(view)),
    // What gear cost, how its price moved and whether it is used, and the page of one item.
    ...PORTFOLIO_SAMPLES(),
  ],
  // The list is on screen while no boss is open; the states below open Vorkath and Zulrah.
  bosses: [
    FRESH_INSTALL().bosses,
    { list: bossList(), setup: null },
    { list: bossList({ missing: ['gear-tables', 'item-index'], errors: 2 }), setup: null },
    // A bank older than a day, which says its age (a younger one leaves it to the Sources panel).
    { list: bossList({ bank: { known: true, source: 'exporter', at: NOW - 2 * DAY } }), setup: null },
    // The list in its two other orders: under the tiers of the ladder, and by readiness.
    { list: bossList(), setup: null, sort: 'tier' },
    { list: bossList(), setup: null, sort: 'state' },
    // For a character that gets no prices: why there are no gp rates, and the question where it plays.
    ...ASKED.map((noPrices) => ({ list: bossList({ noPrices }), setup: null })),
    // One detail per setup the panel can show. The sample `hostile` is not among them: its
    // escaped text still reads " onerror=", which the check for handler attributes below would
    // take for one. The Bosses view and the panel each have an escaping test of their own. Of the
    // samples of the set tabs (the set alternative plan, task 10) "Void with switches" of Zulrah:
    // a set tab on screen with the others of its table under "More setups" is the sample of the
    // page of a boss step in Next steps and of the Slayer view below, the synthetic page's switches
    // and the Abyssal Sire's stand-ins no state opens (the view would draw the list again), and the
    // panel's own tests draw every sample. Each one more here draws the boss list some thirty times
    // more, in a test already near its time under a full parallel run.
    ...SETUP_KINDS.filter((kind) => !['hostile', 'tabs', 'setTab', 'switchesAdded', 'standIns'].includes(kind)).map((kind) => ({ list: bossList(), setup: setupView(kind) })),
    { list: bossList(), setup: withTwoInventories() },
    { list: bossList(), setup: setupViewFor('zulrah') },
    // Getting there of Vorkath: one place whose ways reach every status; and a travel call that threw.
    { list: bossList(), setup: setupView('bank'), setupFailed: false, travel: travelSample('boss'), travelFailed: false },
    { list: bossList(), setup: setupView('bank'), setupFailed: false, travel: null, travelFailed: true },
    // A boss of the Wilderness (the state opens it): its setup picked for risk, with the switch, and
    // the list with the badges of the Wilderness.
    { list: wildernessBossList(), setup: wildernessSetupViewFor('vetion') },
    { list: wildernessBossList(), setup: wildernessSetupViewFor('vetion', { mode: 'recommended' }) },
  ],
  // Every state of the task, the tiers, a boss chosen for the task (with two inventories), a
  // monster picked, a setup that failed. Not `hostile`, for the reason given above.
  // And Slayer data older than a day, which says its age.
  slayer: [
    ...SLAYER_KINDS.filter((kind) => kind !== 'hostile').map(slayerSample),
    { ...slayerSample('blueDragons'), slayer: { ...slayerSample('blueDragons').slayer, at: NOW - 2 * DAY } },
    ...askedAt(slayerSample('blueDragons')),
  ],
  // Every state of the page: no account, no bank, the list in each of its forms, nothing found and no
  // gear tables. Not `hostile`, for the reason given above. (The states below open rows and show more.)
  upgrades: [
    ...(await Promise.all(UPGRADES_KINDS.filter((kind) => kind !== 'hostile').map(upgradesSample))),
    ...(await Promise.all(ASKED.map(async (noPrices) => ({ upgrades: await upgradesViewFor({ gp: null }, { noPrices, pricesAt: null }) })))),
  ],
  // The list in each of its states, and a page of each kind (the states below open them).
  playstyle: [FRESH_INSTALL().playstyle, ...playstyleSamples(), ...ASKED.map((noPrices) => ({ view: { ...playstyleSamples()[0].view, noPrices } }))],
  // The dashboard with a watched item and with prices out of date, its two empty states, and what
  // stands in its place for a locked and an ironman account; the best trade, the recorded trades, one
  // item, the alerts and the introduction (the states below open them).
  'ge-trading': [
    FRESH_INSTALL()['ge-trading'],
    tradingAnswer(ITEMS, { watched: [4151] }),
    tradingAnswer(ITEMS, { stale: true }),
    tradingAnswer([], { fetchedAt: null }),
    tradingAnswer([]),
    ...ASSISTANT_SAMPLES,
    { locked: true },
    { ironman: true },
  ],
  next: [FRESH_INSTALL().next, ...NEXT_KINDS.map(nextSample), ...nextFocusSamples(), ...askedAt(nextSample('vetion'))],
  // Each tab in each of its states, and the page of a quest and of a tier (the states below open them).
  quests: [FRESH_INSTALL().quests, ...QUESTS_KINDS.map(questsSample)],
  // The grid in each of its states, and the page of a skill (the states below open it) on its general
  // setup, on places and on a place without one. Not `hostile`, for the reason given above.
  skilling: [...SKILLING_KINDS.filter((kind) => kind !== 'hostile').map(skillingSample), ...askedAt(skillingSample('altar'))],
  settings: [
    FRESH_INSTALL().settings,
    settingsData(),
    settingsData({ sync: syncState({ online: ['rsn:iron tester'], runelite: { dir: 'C:\\x', exists: true, hasProfiles: true, hasExporter: true } }) }),
    // Prices past their refresh interval, once with a failed refresh on top.
    settingsData({ datasets: datasets().map((entry) => (entry.name === 'prices' ? { ...entry, fetchedAt: NOW - HOUR, stale: true } : entry)) }),
    settingsData({ datasets: datasets().map((entry) => ({ ...entry, fetchedAt: NOW - 2 * DAY, error: 'Could not reach prices.runescape.wiki', stale: true })) }),
    // RuneLite found, with a folder set by hand that the main process refused, while it is typed.
    settingsData({ sync: syncState({ runelite: { dir: 'C:\\x', exists: true, hasProfiles: true, hasExporter: true } }), settings: appSettings({ runeliteDir: 'C:\\x' }) }),
    // Accounts it shows and accounts removed from it.
    settingsData({
      accounts: KNOWN_ACCOUNTS(),
      settings: appSettings({ hiddenAccountIds: ['7300000000000000001', 'rsn:legacy one'], hiddenAccountNames: { 7300000000000000001: 'Alt Account' } }),
    }),
  ],
  // The Help view is static: no data. One null sample is enough to render it.
  help: [null],
};

const STATES = [
  {},
  // GE Trading: a row whose chart is open.
  { chart: { id: 4151, lookback: '24h', series: { points: [] } } },
  ...ASSISTANT_STATES,
  // The Bank view: an item that is open, what is typed into its forms, and a filter.
  ...PORTFOLIO_STATES,
  // The question where the character plays, opened from the line that stands for the prices.
  { marketOpen: true },
  { filter: 'no such item', rsn: 'Iron Tester', addError: 'network', dirDraft: 'D:\\x', refreshing: true },
  { dirDraft: 'runelite', dirRefused: true },
  { adding: 'Iron Tester', added: { id: 'rsn:iron tester', rsn: 'Iron Tester' } },
  { added: { id: 'rsn:iron tester', rsn: 'Iron Tester' } },
  // The Bosses view: a boss that is open, with and without rows expanded, another inventory
  // chosen and the on-task switch on; a boss that is open while the switch of another is on;
  // the three filters of the list; and a search that finds bosses, one that finds none and one
  // that the filters leave nothing of. render() takes these as they are.
  { open: 'vorkath' },
  { open: 'vorkath', goal: NEXT_GOALS.boss, expanded: { weapon: true }, inventoryTab: 1, onTask: { vorkath: true } },
  { open: 'zulrah', goal: NEXT_GOALS.zulrah, onTask: { vorkath: true } },
  // "Copy to RuneLite" opened at the head of a setup.
  { open: 'vorkath', goal: NEXT_GOALS.boss, shared: { folds: { copy: true } } },
  // A boss of the Wilderness.
  { open: 'vetion', goal: NEXT_GOALS.vetion },
  // Next steps: the page of a step of each kind, and the groups shown further.
  ...['quest', 'diary', 'marked', 'ca', 'unlock', 'priced', 'skill', 'boss', 'slayer'].map((kind) => ({ goal: NEXT_GOALS[kind] })),
  { shown: { now: 20, almost: 20, later: 20, unknown: 50 }, shared: { folds: { goalGroup: true } } },
  { filter: { state: 'locked', tier: 'Elite', noKills: true } },
  { query: 'gwd' },
  { query: 'no such boss' },
  { query: 'vorkath', filter: { tier: 'Easy' } },
  // The Slayer view: a monster picked for the task, with the weapon row expanded and the second
  // inventory chosen; a picked page that is no monster of the task.
  { monster: 'Desert Lizard', expanded: { weapon: true }, inventoryTab: 1 },
  { monster: 'Blue dragon' },
  // Getting there: the other ways of the places of the samples open, on the page of Vorkath too.
  { open: 'vorkath', goal: NEXT_GOALS.boss, travelOpen: { 'test-dungeon': true, 'taverley-dungeon': true, 'test-cave': true } },
  { goal: NEXT_GOALS.slayer, travelOpen: { 'test-dungeon': true, 'taverley-dungeon': true, 'test-cave': true } },
  // Quests & Diaries: the page of a quest, of a quest set by hand and of a tier; the quests in another
  // order and all of them; twenty open tasks; an area and two bosses opened, with the rewards of their
  // tiers.
  { quest: QUEST_PAGES.quest, tier: QUEST_PAGES.tier },
  { quest: QUEST_PAGES.hand, order: 'state', filter: 'all' },
  { order: 'name', caShown: 20 },
  { shared: { folds: { diaryArea: { morytania: true, 'kourend-and-kebos': true }, caGroup: { 'aberrant-spectre': true, 'abyssal-sire': true }, diaryRewards: true } } },
  // Skilling: a skill on its general setup; a place with a slot and its second inventory open, beside one
  // with two gear tables, one without any and one in the Wilderness; the places the account cannot go to.
  { skill: 'mining' },
  { skill: 'mining', place: 'skilling:shooting-stars', expanded: { weapon: true }, inventoryTab: 1 },
  { skill: 'mining', place: 'skilling:volcanic-mine', shared: { folds: { skillPlaces: true } } },
  { skill: 'mining', place: 'skilling:blast-mine' },
  { skill: 'prayer', place: 'skilling:chaos-temple' },
  // Upgrades: rows opened, one with every place it is better at, and groups shown further. The ids are those
  // of items the samples list (Dragon boots, Lightbearer, Barrows gloves).
  { opened: { 11840: true, 25975: true, 7462: true }, places: { 25975: true } },
  { opened: { 11840: true }, shown: { buy: 20, 'save-10000000': 10, 'save-top': 10, earn: 10 } },
  // Every fold open, as the state every view shares holds it (components/fold.js).
  { shared: { folds: { why: true, copy: true, key: true, examples: true, setups: true, positives: true, filters: true, datasets: true, check: true, accounts: true, 'account-list': true, routeLocked: true, placesLocked: true, placesElsewhere: true, goalGroup: true, diaryRewards: true, gearPast: true, gearLimits: true } } },
  // Account: the change of where it plays, with a market picked.
  { marketOpen: true, marketPick: 'hardcore' },
  // Playstyle: the "Not for me" reasons of a suggestion opened.
  { rejecting: 'zulrah' },
];

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

// What a view draws: its markup, and where it has one, the crumb it puts in the top bar (a boss
// that is open, with the way back to the list), as the frame draws it.
const markupOf = (view) =>
  SAMPLES[view.id].flatMap((data) =>
    STATES.map((state) => {
      const crumb = typeof view.crumb === 'function' ? view.crumb(data, { now: NOW, ...state }) : null;
      return toString(view.render(data, { now: NOW, ...state })) + (crumb === null ? '' : toString(pageTitle(view, crumb)));
    }),
  );
const attributes = (markup, name) => [...markup.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((match) => match[1]);

describe('view registry', () => {
  it('views: next and quests are in VIEWS, in the order of the rail', () => {
    // The order of the sidebar. The first is the view the app opens with; Upgrades stands after Slayer,
    // Next steps and Quests & Diaries under "Progress" in that order (D22), Settings at the foot.
    expect(VIEWS.map((view) => [view.id, view.title])).toEqual([
      ['dashboard', 'Dashboard'],
      ['account', 'Account'],
      ['bank', 'Bank'],
      ['bosses', 'Bosses'],
      ['slayer', 'Slayer'],
      ['upgrades', 'Upgrades'],
      ['playstyle', 'Playstyle'],
      ['ge-trading', 'GE Trading'],
      ['next', 'Next steps'],
      ['quests', 'Quests & Diaries'],
      ['skilling', 'Skilling'],
      ['settings', 'Settings'],
      ['help', 'Help'],
    ]);
    const railed = NAV_GROUPS.flatMap((group) => group.views).filter((id) => VIEWS.some((view) => view.id === id));
    expect(VIEWS.map((view) => view.id).filter((id) => railed.includes(id))).toEqual(railed);
  });

  it('has a set of samples for every view', () => {
    expect(Object.keys(SAMPLES)).toEqual(VIEWS.map((view) => view.id));
  });

  // GLOBAL_ACTIONS is written by hand. It must be what renderer/index.js provides, which no test
  // can load (it needs the page), so its source is read.
  it('knows the global actions renderer/index.js provides', () => {
    const code = readFileSync(new URL('../../../src/renderer/index.js', import.meta.url), 'utf8');
    const global = code.slice(code.indexOf('const GLOBAL = {'));
    const actions = global.slice(global.indexOf('actions: {'), global.indexOf('inputs:'));
    const names = [...actions.matchAll(/^ {4}(?:'([\w-]+)'|(\w+))\s*[:(]/gm)].map((match) => match[1] ?? match[2]);

    expect(names).toEqual(GLOBAL_ACTIONS);
  });
});

// Two invariants assume every view is interactive and timed. The exceptions differ: the Help/FAQ
// page is a static reference with no actions and no ages; the Playstyle advisor is interactive but
// shows no relative ages (its suggestions carry no timestamp on the card).
const TIMELESS_VIEWS = new Set(['help', 'playstyle']);
const ACTIONLESS_VIEWS = new Set(['help']);

describe.each(VIEWS.map((view) => [view.id, view]))('the %s view', (_id, view) => {
  it('has the shape of a view module', () => {
    expect(view.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
    expect(view.title).toBeTypeOf('string');
    expect(view.load).toBeTypeOf('function');
    expect(view.render).toBeTypeOf('function');
    for (const table of [view.actions, view.inputs]) {
      expect(Object.getPrototypeOf(table)).toBe(Object.prototype);
      for (const handler of Object.values(table)) expect(handler).toBeTypeOf('function');
    }
    for (const event of view.reloadOn ?? []) expect(EVENTS).toContain(event);
    // Whether it is loaded again by the clock while it is open (renewal.js). Most are not.
    if (view.renews !== undefined) expect(view.renews).toBe(true);
    // What a smoke run does in the view once it is on screen. A view may have none.
    if (view.smoke !== undefined) expect(view.smoke).toBeTypeOf('function');
    // What its entry of the navigation merges into its state to show its root; a view without a
    // part of its own to open has none.
    if (view.home !== undefined) {
      expect(view.home).toBeTypeOf('function');
      expect(Object.getPrototypeOf(view.home())).toBe(Object.prototype);
    }
  });

  it('does not take the name of a global action for an action of its own', () => {
    expect(Object.keys(view.actions).filter((name) => GLOBAL_ACTIONS.includes(name))).toEqual([]);
  });

  it('renders every sample without throwing and gives markup built with html', () => {
    for (const data of SAMPLES[view.id]) {
      const safe = view.render(data, { now: NOW });
      // A plain string would be escaped as a whole by toString.
      expect(typeof safe).toBe('object');
      expect(toString(safe)).toMatch(/^</);
    }
  });

  // render() is a pure function of its two arguments. Every age on screen is measured against
  // state.now, so the clock of the machine must not show up in the markup: a view that read it
  // would render differently three days later.
  it('renders from its arguments alone, whatever the clock says', () => {
    vi.useFakeTimers();
    try {
      for (const data of SAMPLES[view.id]) {
        for (const state of STATES) {
          vi.setSystemTime(NOW);
          const first = toString(view.render(data, { now: NOW, ...state }));
          vi.setSystemTime(NOW + 3 * DAY + 7 * HOUR);
          const later = toString(view.render(data, { now: NOW, ...state }));

          expect(later).toBe(first);
        }
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('measures every age against state.now', () => {
    if (TIMELESS_VIEWS.has(view.id)) return; // a timeless view shows no relative ages
    const aged = SAMPLES[view.id].filter((data) => / ago</.test(toString(view.render(data, { now: NOW }))));

    expect(aged.length).toBeGreaterThan(0);
    for (const data of aged) {
      expect(toString(view.render(data, { now: NOW + 3 * DAY + 7 * HOUR }))).not.toBe(toString(view.render(data, { now: NOW })));
    }
  });

  it('does not change the data or the state it is given', () => {
    for (const data of SAMPLES[view.id]) {
      for (const state of STATES) {
        expect(() => view.render(deepFreeze(structuredClone(data)), deepFreeze({ now: NOW, ...structuredClone(state) }))).not.toThrow();
      }
    }
  });

  it('names only actions that exist', () => {
    if (ACTIONLESS_VIEWS.has(view.id)) return; // a static reference view names no actions
    const known = [...Object.keys(view.actions), ...GLOBAL_ACTIONS];
    const named = markupOf(view).flatMap((markup) => [...attributes(markup, 'data-action'), ...attributes(markup, 'data-enter')]);

    expect(named.length).toBeGreaterThan(0);
    expect([...new Set(named)].filter((name) => !known.includes(name))).toEqual([]);
  });

  // question.js is held by a test of its own (test/renderer/components/market.test.js). Here is where the pages have it.
  it('says nothing of markets to a character that has its prices, and asks the others once', () => {
    if (view.id === 'account') return; // which says it to everybody, at its foot
    const isAsking = Object.hasOwn(view.actions, 'market-answer');
    const [without, having] = [true, false].map((lacks) => SAMPLES[view.id].filter((data) => /"noPrices":\{/.test(JSON.stringify(data)) === lacks));
    const pageOf = (data, state) => toString(view.render(data, { now: NOW, ...state }));

    for (const data of having) {
      for (const state of STATES) {
        const markup = pageOf(data, state);
        expect(MARKET_TEXTS.filter((text) => markup.includes(text))).toEqual([]);
      }
    }
    expect(without.length > 0).toBe(isAsking);
    const boxes = without.flatMap((data) => STATES.map((state) => count(pageOf(data, { ...state, marketOpen: true }), 'id="market-box"')));
    expect(Math.max(0, ...boxes)).toBe(isAsking ? 1 : 0);
  });

  it('names only inputs that exist', () => {
    const named = markupOf(view).flatMap((markup) => attributes(markup, 'data-input'));

    expect([...new Set(named)].filter((name) => !Object.hasOwn(view.inputs, name))).toEqual([]);
  });

  it('uses every action and input it defines', () => {
    const markup = markupOf(view).join('\n');
    const unused = [
      ...Object.keys(view.actions).filter((name) => !markup.includes(`data-action="${name}"`) && !markup.includes(`data-enter="${name}"`)),
      ...Object.keys(view.inputs).filter((name) => !markup.includes(`data-input="${name}"`)),
    ];

    expect(unused).toEqual([]);
  });

  it('navigates only to views that exist', () => {
    const targets = markupOf(view).flatMap((markup) => attributes(markup, 'data-view'));

    expect([...new Set(targets)].filter((id) => !VIEWS.some((candidate) => candidate.id === id))).toEqual([]);
  });

  it('links only to sites the main process agrees to open', () => {
    const urls = markupOf(view).flatMap((markup) => attributes(markup, 'data-url'));

    expect([...new Set(urls)].filter((url) => !isAllowedExternal(url))).toEqual([]);
    for (const markup of markupOf(view)) expect(markup).not.toMatch(/<a\s[^>]*href|target="_blank"/);
  });

  it('writes no script, style or handler attribute into its markup', () => {
    for (const markup of markupOf(view)) {
      expect(markup).not.toMatch(/<script|<style|\sstyle="|\son[a-z]+\s*=|javascript:/i);
    }
  });

  it('loads images from the wiki only', () => {
    const sources = markupOf(view).flatMap((markup) => attributes(markup, 'src'));

    expect(sources.filter((src) => !src.startsWith('https://oldschool.runescape.wiki/images/'))).toEqual([]);
  });

  // A control whose action shows the view again is written anew with it. The keyboard focus is
  // put back only on what has an id or a data-input name (frame.js, focusSelector): without one,
  // pressing Enter on it sent the focus to the page, and the next Tab started at the sidebar.
  it('gives every control that shows the view again an id of its own, so it keeps the keyboard focus', () => {
    for (const markup of markupOf(view)) {
      const ids = attributes(markup, 'id');
      expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
      for (const tag of markup.match(/<button [^>]*>/g) ?? []) {
        const action = tag.match(/ data-action="([^"]*)"/)?.[1];
        if (!REDRAWING.includes(action) || !tag.includes('class="setup-seg') && !tag.includes('class="fold-toggle')) continue;
        const id = tag.match(/ id="([^"]*)"/)?.[1] ?? null;
        expect(id, tag).not.toBeNull();
        expect(focusSelector({ id, dataset: {} }), tag).toBe(`[id="${id}"]`);
      }
    }
  });
});

describe('the keyboard focus after a fold', () => {
  // Every fold of every view: its control, closed and then open, as the global action 'fold' turns
  // it over and the view is written anew (renderer/index.js). The control is found again by the
  // selector the writer keeps the focus with, and it is the same control, open.
  it('stays on the control of the fold', () => {
    // The list, and the page of a boss with a setup and of one that is ready (its "In your favour").
    const ready = bossList().rows.find((row) => row.state === 'ready' && row.positives.length > 0);
    // And the page of a diary tier of Next steps, whose rewards that do not matter fold, and of a skill.
    const BASES = [{}, { open: 'vorkath' }, { open: 'zulrah' }, { open: ready.key }, { goal: NEXT_GOALS.diary }, { skill: 'mining' }];
    const seen = new Set();
    for (const view of VIEWS) {
      for (const data of SAMPLES[view.id]) {
        for (const base of BASES) {
          // Drawn once with every fold closed; each fold it holds is then opened in turn.
          const closed = toString(view.render(data, { now: NOW, ...base, shared: { folds: {} } }));
          for (const name of FOLDS) {
            const toggle = closed.match(new RegExp(`<button [^>]*data-action="fold" data-fold="${name}"[^>]*>`))?.[0];
            if (toggle === undefined) continue;
            seen.add(name);
            const id = toggle.match(/ id="([^"]*)"/)?.[1];
            // A fold a view draws more than once (what was not found, under each inventory of a
            // setup) tells its controls apart by a key, which their ids carry.
            const key = toggle.match(/ data-key="([^"]*)"/)?.[1] ?? null;
            const own = key === null ? `fold-${name}` : `fold-${name}-${key}`;
            const selector = focusSelector({ id, dataset: { action: 'fold', fold: name } });
            expect(selector, `${view.id} ${name}`).toBe(`[id="${own}"]`);
            const state = { now: NOW, ...base, shared: { folds: {} } };
            // As the global action turns it over: a keyed fold (an area of the diaries) by its key.
            setFold(state, name, null, key);
            const open = toString(view.render(data, state));
            const again = open.match(new RegExp(`<button [^>]*id="${own}"[^>]*>`, 'g')) ?? [];
            expect(again, `${view.id} ${name}`).toHaveLength(1);
            expect(again[0]).toContain(`data-fold="${name}"${key === null ? '' : ` data-key="${key}"`} aria-expanded="true"`);
            // A keyed fold opens its own key alone: the next control of it stays closed.
            if (KEYED_FOLDS.includes(name)) {
              const others = [...open.matchAll(new RegExp(`<button [^>]*data-action="fold" data-fold="${name}" data-key="([^"]*)" aria-expanded="(true|false)"`, 'g'))];
              expect(others.filter((match) => match[2] === 'true').map((match) => match[1]), `${view.id} ${name}`).toEqual([key]);
            }
          }
        }
      }
    }
    // Every fold the app has was turned over at least once.
    expect(FOLDS.filter((name) => !seen.has(name))).toEqual([]);
  });
});

// A set tab is a position of "More setups" (the set alternative plan, 5.6, L§14): choosing one is no
// navigation, and answers as every position does.
describe('choosing a set tab', () => {
  it('index: choosing a tab keeps the focus on its position and marks it acted, without data-enter', async () => {
    const bosses = VIEWS.find((view) => view.id === 'bosses');
    const TAB = 'set:void@Vorkath/Strategies#g0';
    const list = bossList();
    // Vorkath with the late bank, "More setups" open: the tab "Ranged · Void Knight" is in the list.
    const before = { list, setup: setupView('tabs') };
    const state = { open: 'vorkath', shared: { folds: { setups: true } } };
    const clicked = toString(bosses.render(before, { now: NOW, ...state })).match(new RegExp(`<button [^>]*data-variant="${TAB}"[^>]*>`))[0];
    const id = clicked.match(/ id="([^"]*)"/)[1];
    expect(clicked).toContain('aria-pressed="false"');

    // The click: the view stores the tab as the account's choice, closes the list and shows itself
    // again (a reload the handler asks for, which the acted mark follows), and goes nowhere.
    const ctx = fakeContext(vi, { api: { setup: { choose: vi.fn(async () => true) } }, state, data: before });
    const dataset = { action: 'setup-variant', variant: TAB };
    await bosses.actions['setup-variant'](ctx, dataset);
    expect(ctx.api.setup.choose.mock.calls).toEqual([['boss:vorkath', TAB, list.accountId]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.navigate).not.toHaveBeenCalled();
    expect(ctx.state.shared.folds.setups).toBe(false);

    // The view the main process then answers has the tab on screen. The focus is found again on the
    // same position, which now stands in the row, pressed; the acted mark finds it and nothing else.
    const after = toString(bosses.render({ list, setup: setupView('setTab') }, ctx.state));
    const again = after.match(new RegExp(`<button [^>]*id="${id}"[^>]*>`, 'g')) ?? [];
    expect(again).toHaveLength(1);
    expect(focusSelector({ id, dataset: {} })).toBe(`[id="${id}"]`);
    expect(again[0]).toContain(`data-action="setup-variant" data-variant="${TAB}" aria-pressed="true"`);
    expect(actedSelector(dataset)).toBe(`[data-action="setup-variant"][data-variant="${TAB}"]`);
    expect(count(after, `data-action="setup-variant" data-variant="${TAB}"`)).toBe(1);
    const row = after.slice(after.indexOf('<div class="setup-picks"'), after.indexOf('More setups ('));
    expect(row).toContain(again[0]);
    // A position answers under the acted mark alone: the view brings no mark of an arrival.
    expect(after).not.toContain(ENTER_ATTRIBUTE);
  });
});

describe('a first start without RuneLite and without a connection', () => {
  // A smoke run shows exactly this, and any image request it made would fail.
  it.each(VIEWS.map((view) => [view.id, view]))('shows the %s view without asking the wiki for an image', (id, view) => {
    const markup = toString(view.render(FRESH_INSTALL()[id], { now: NOW }));

    expect(markup).not.toContain('<img');
    expect(markup.length).toBeGreaterThan(100);
  });
});
