// What the controls of the trading assistant do: the tabs, the page of one item, the steps of a trade, the
// recorded trades, the alerts and the introduction. Nothing is changed here: every change of a trade goes
// to the main process, which answers with the trade as it now is or with a code that says why not.
import { readAlertSettings } from '../../../shared/trading/alerts.js';
import { ALERT_INPUTS, alertsFrom } from './alertSettings.js';
import { planOnScreen } from './bestTrade.js';
import { foundItems } from './myTrades.js';
import { fillOf } from './tradeSteps.js';

export const TABS = Object.freeze([['find', 'Find trades'], ['mine', 'My trades'], ['alerts', 'Alerts']]);
const TAB_IDS = TABS.map(([id]) => id);
export const tabOf = (state) => (TAB_IDS.includes(state?.tradingTab) ? state.tradingTab : TAB_IDS[0]);

// What is open over a tab, and what was said about it.
const PAGE_FIELDS = ['picked', 'openTrade', 'tradeProblem', 'askDelete'];
// What load() ties to the account.
export const TRADE_FIELDS = Object.freeze([...PAGE_FIELDS, 'tradesItem', 'tradesAll', 'fillDraft']);
export const closedPages = () => Object.fromEntries(PAGE_FIELDS.map((field) => [field, undefined]));

const PAGE_HEAD = '[id="getrade-page"]';
const SEARCH_FROM = 2;

const closePages = (state) => {
  for (const field of PAGE_FIELDS) delete state[field];
};

// The recorded trade that is open, out of what the page holds; undefined where there is none.
export function openTradeOf(data, state) {
  const { open, finished } = data?.trades ?? {};
  if (state?.openTrade === undefined || !Array.isArray(open)) return undefined;
  return [...open, ...finished].find((trade) => trade.id === state.openTrade);
}

// One change of the recorded trades. → the trade, or null where nothing was changed: then the page says why,
// or shows what the account may see now. A second click while the first is under way does nothing, so that
// no trade and no record is written down twice.
async function change(ctx, method, asked) {
  const { state } = ctx;
  if (state.changing === true) return null;
  state.changing = true;
  try {
    const answer = await ctx.api.geTrading[method]({ accountId: state.accountId, ...asked });
    delete state.tradeProblem;
    if (answer?.trade) return answer.trade;
    if (typeof answer?.error === 'string') state.tradeProblem = answer.error;
    await ctx.reload();
    return null;
  } finally {
    delete state.changing;
  }
}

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
    ctx.focus(`[id="trading-tab-${tab}"]`);
  },

  async 'trading-back'(ctx) {
    closePages(ctx.state);
    await ctx.reload();
    ctx.focus(`[id="trading-tab-${tabOf(ctx.state)}"]`);
  },

  // The page of one item.
  async 'trading-pick'(ctx, { item }) {
    const id = Number(item);
    if (!Number.isInteger(id) || id < 1) return;
    closePages(ctx.state);
    ctx.state.picked = id;
    await showPage(ctx);
  },

  async 'trading-start'(ctx, { item }) {
    const itemId = Number(item);
    if (!Number.isInteger(itemId) || itemId < 1) return;
    const trade = await change(ctx, 'start', { itemId, plan: planOnScreen(ctx.data, itemId) });
    if (trade === null) return;
    closePages(ctx.state);
    Object.assign(ctx.state, { tradingTab: 'mine', openTrade: trade.id });
    await showPage(ctx);
  },

  async 'trade-open'(ctx, { trade }) {
    closePages(ctx.state);
    ctx.state.openTrade = trade;
    await showPage(ctx);
  },

  // Writes down what the fields of a side hold, as typed or as suggested.
  async 'trade-record'(ctx, { side }) {
    const trade = openTradeOf(ctx.data, ctx.state);
    if (trade === undefined || !['buy', 'sell'].includes(side)) return;
    const { error, ...fill } = fillOf(trade, side, ctx.state.fillDraft);
    if (error !== undefined) {
      ctx.state.tradeProblem = error;
      await ctx.reload();
      return;
    }
    if (await change(ctx, 'record', { tradeId: trade.id, side, ...fill }) === null) return;
    delete ctx.state.fillDraft?.[side];
    await showPage(ctx);
  },

  async 'trade-take-back'(ctx, { fill }) {
    const trade = openTradeOf(ctx.data, ctx.state);
    if (trade === undefined || await change(ctx, 'takeBack', { tradeId: trade.id, fillId: fill }) === null) return;
    await showPage(ctx);
  },

  async 'trade-finish'(ctx) {
    const trade = openTradeOf(ctx.data, ctx.state);
    if (trade === undefined || await change(ctx, 'finish', { tradeId: trade.id }) === null) return;
    await showPage(ctx);
  },

  async 'trade-reopen'(ctx) {
    const trade = openTradeOf(ctx.data, ctx.state);
    if (trade === undefined || await change(ctx, 'reopen', { tradeId: trade.id }) === null) return;
    await showPage(ctx);
  },

  // Deleting is asked about first: a trade that is gone cannot be brought back.
  async 'trade-delete-ask'(ctx) {
    ctx.state.askDelete = ctx.state.openTrade;
    await ctx.reload();
    ctx.focus('[id="trade-delete-keep"]');
  },

  async 'trade-delete-keep'(ctx) {
    delete ctx.state.askDelete;
    await ctx.reload();
    ctx.focus('[id="trade-delete-ask"]');
  },

  async 'trade-delete'(ctx) {
    const trade = openTradeOf(ctx.data, ctx.state);
    if (trade === undefined || ctx.state.askDelete !== trade.id) return;
    if (await change(ctx, 'remove', { tradeId: trade.id }) === null) return;
    closePages(ctx.state);
    await ctx.reload();
    ctx.focus('[id="trading-tab-mine"]');
  },

  'trades-all'(ctx) {
    ctx.state.tradesAll = true;
    return ctx.reload();
  },

  async 'alert-toggle'(ctx) {
    await saveAlerts(ctx, (stored) => ({ ...stored, enabled: !stored.enabled }));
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

  'trading-intro-open'(ctx) {
    ctx.state.introOpen = true;
    return ctx.reload();
  },

  async 'trading-intro-close'(ctx) {
    delete ctx.state.introOpen;
    if (ctx.data?.introSeen === false) await ctx.api.settings.set({ tradingIntroSeen: true });
    await ctx.reload();
  },
});

// What is typed into a step of a trade is kept until it is written down: the page is drawn anew under it.
const typing = (side, field) => (ctx, value) => {
  const id = ctx.state.openTrade;
  const draft = ctx.state.fillDraft?.id === id ? ctx.state.fillDraft : { id };
  ctx.state.fillDraft = { ...draft, [side]: { ...draft[side], [field]: value } };
};

export const TRADE_INPUTS = Object.freeze({
  'trade-buy-quantity': typing('buy', 'quantity'),
  'trade-buy-price': typing('buy', 'price'),
  'trade-sell-quantity': typing('sell', 'quantity'),
  'trade-sell-price': typing('sell', 'price'),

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
