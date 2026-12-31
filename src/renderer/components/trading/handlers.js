// What the controls of the trading assistant do: the tabs, the page of one item, the lists of what was bought and sold, the
// alerts and the introduction. No trade is made or changed here: they come out of the game by themselves. Only what was written
// down by hand in an earlier version can be deleted, which the main process does.
import { readAlertSettings } from '../../../shared/trading/alerts.js';
import { ALERT_INPUTS, alertsFrom } from './alertSettings.js';
import { foundItems } from './myTrades.js';

export const TABS = Object.freeze([['find', 'Find trades'], ['mine', 'My trades'], ['alerts', 'Alerts']]);
const TAB_IDS = TABS.map(([id]) => id);
export const tabOf = (state) => (TAB_IDS.includes(state?.tradingTab) ? state.tradingTab : TAB_IDS[0]);

// What is open over a tab, and what was said about it.
const PAGE_FIELDS = ['picked', 'tradeProblem', 'askDelete'];
// What load() ties to the account.
export const TRADE_FIELDS = Object.freeze([...PAGE_FIELDS, 'tradesItem', 'tradesAll']);
export const closedPages = () => Object.fromEntries(PAGE_FIELDS.map((field) => [field, undefined]));

const PAGE_HEAD = '[id="getrade-page"]';
// The trades of a character without prices, whose page has no tabs.
const TRADES_HEAD = '[id="getrade-mine"]';
// Where the keyboard goes on once all of a list is shown.
const LIST_HEADS = Object.freeze({ items: '[id="trades-items-title"]', log: '[id="trades-rest"]', elsewhere: TRADES_HEAD });
const SEARCH_FROM = 2;
// A key that is held down is repeated after a second at the latest.
const HELD_MS = 1200;

const closePages = (state) => {
  for (const field of PAGE_FIELDS) delete state[field];
};

// Whether a button is pressed again by a key that is held down: such a click counts none (detail 0), like
// any other from the keyboard, and does not say that it is a repeated one.
export function isHeld(state, event) {
  if (event?.type !== 'click' || event.detail !== 0 || !Number.isFinite(event.timeStamp)) return false;
  const since = event.timeStamp - state.pressedAt;
  state.pressedAt = event.timeStamp;
  return since > 0 && since < HELD_MS;
}

const focusTab = (ctx, tab) => ctx.focus(`[id="trading-tab-${tab}"]`) || ctx.focus(TRADES_HEAD);

async function showPage(ctx) {
  await ctx.reload();
  ctx.focus(PAGE_HEAD);
}

async function saveAlerts(ctx, make) {
  const stored = readAlertSettings(await ctx.api.settings.get());
  await ctx.api.settings.set({ tradingAlerts: make(stored) });
}

export const TRADE_ACTIONS = Object.freeze({
  // A tab, without what was open over it: a click on the tab of an open page leads back to its list.
  async 'trading-tab'(ctx, { tab }) {
    if (!TAB_IDS.includes(tab)) return;
    closePages(ctx.state);
    ctx.state.tradingTab = tab;
    await ctx.reload();
    focusTab(ctx, tab);
  },

  async 'trading-back'(ctx) {
    closePages(ctx.state);
    await ctx.reload();
    focusTab(ctx, tabOf(ctx.state));
  },

  // The page of one item.
  async 'trading-pick'(ctx, { item }) {
    const id = Number(item);
    if (!Number.isInteger(id) || id < 1) return;
    closePages(ctx.state);
    ctx.state.picked = id;
    await showPage(ctx);
  },

  // Deleting what was written down by hand is asked about first: it cannot be brought back. row: the one the question stands in.
  async 'trade-delete-ask'(ctx, { row }) {
    ctx.state.askDelete = row;
    delete ctx.state.tradeProblem;
    await ctx.reload();
    ctx.focus('[id="trade-delete-keep"]');
  },

  async 'trade-delete-keep'(ctx) {
    const row = ctx.state.askDelete;
    delete ctx.state.askDelete;
    await ctx.reload();
    ctx.focus(`[id="trade-delete-${row}"]`);
  },

  // Not by a key that is held down since the question was opened, nor by the second click of a double click.
  async 'trade-delete'(ctx, { trade }, event) {
    const { state } = ctx;
    if (isHeld(state, event) || event?.detail > 1 || event?.repeat === true || state.changing === true || state.askDelete === undefined) return;
    let answer;
    state.changing = true;
    try {
      answer = await ctx.api.geTrading.remove({ accountId: state.accountId, tradeId: trade });
    } finally {
      delete state.changing;
    }
    delete state.askDelete;
    delete state.tradeProblem;
    if (typeof answer?.error === 'string') state.tradeProblem = answer.error;
    await ctx.reload();
    ctx.focus(LIST_HEADS.log) || focusTab(ctx, 'mine');
  },

  // All of every list, from the button under one of them.
  async 'trades-all'(ctx, { list } = {}) {
    ctx.state.tradesAll = true;
    await ctx.reload();
    ctx.focus(LIST_HEADS[list] ?? LIST_HEADS.log);
  },

  // With the limits as they are on screen: nobody who turns the alerts on expects others.
  async 'alert-toggle'(ctx) {
    await saveAlerts(ctx, (stored) => ({ ...alertsFrom(stored, ctx.state.alertDraft), enabled: !stored.enabled }));
    delete ctx.state.alertDraft;
    await ctx.reload();
  },

  async 'alert-drops'(ctx) {
    await saveAlerts(ctx, (stored) => ({ ...alertsFrom(stored, ctx.state.alertDraft), drops: !stored.drops }));
    delete ctx.state.alertDraft;
    await ctx.reload();
  },

  async 'alert-apply'(ctx) {
    await saveAlerts(ctx, (stored) => alertsFrom(stored, ctx.state.alertDraft));
    delete ctx.state.alertDraft;
    await ctx.reload();
  },

  async 'alert-test'(ctx) {
    const answer = await ctx.api.geTrading.testAlert();
    ctx.state.alertTest = answer?.shown === true ? 'shown' : 'failed';
    await ctx.reload();
  },

  async 'trading-intro-open'(ctx) {
    ctx.state.introOpen = true;
    await ctx.reload();
    ctx.focus('[id="trading-intro-close"]');
  },

  async 'trading-intro-close'(ctx) {
    delete ctx.state.introOpen;
    if (ctx.data?.introSeen === false) await ctx.api.settings.set({ tradingIntroSeen: true });
    await ctx.reload();
    ctx.focus('[id="trading-intro-open"]');
  },
});

export const TRADE_INPUTS = Object.freeze({
  // Any item by its name. Only the answer to what is typed last is shown.
  async 'trading-any'(ctx, value) {
    const { state } = ctx;
    state.anyItem = value;
    const typed = value.trim();
    const answer = typed.length < SEARCH_FROM ? null : await ctx.api.geTrading.search(typed);
    if (state.anyItem !== value) return;
    state.anyFound = Array.isArray(answer) ? answer : null;
    ctx.patch('#trading-found', foundItems(state.anyFound, typed));
  },

  'trades-item'(ctx, value) {
    const id = Number(value);
    if (Number.isInteger(id) && id > 0) ctx.state.tradesItem = id;
    else delete ctx.state.tradesItem;
    return ctx.reload();
  },

  ...Object.fromEntries(Object.entries(ALERT_INPUTS).map(([input, key]) => [input, (ctx, value) => {
    ctx.state.alertDraft = { ...ctx.state.alertDraft, [key]: value };
  }])),
});
