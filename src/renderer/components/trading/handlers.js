// What the controls of the trading assistant do: the tabs, the page of one item, the steps of a trade, the
// recorded trades, the alerts and the introduction. Nothing is changed here: every change of a trade goes
// to the main process, which answers with the trade as it now is or with a code that says why not.
import { readAlertSettings } from '../../../shared/trading/alerts.js';
import { ALERT_INPUTS, alertsFrom } from './alertSettings.js';
import { planOnScreen } from './bestTrade.js';
import { foundItems } from './myTrades.js';
import { fillOf, readBack, typedOf } from './tradeSteps.js';

export const TABS = Object.freeze([['find', 'Find trades'], ['mine', 'My trades'], ['alerts', 'Alerts']]);
const TAB_IDS = TABS.map(([id]) => id);
export const tabOf = (state) => (TAB_IDS.includes(state?.tradingTab) ? state.tradingTab : TAB_IDS[0]);

// What is open over a tab, and what was said about it.
const PAGE_FIELDS = ['picked', 'openTrade', 'tradeProblem', 'askDelete'];
// What load() ties to the account.
export const TRADE_FIELDS = Object.freeze([...PAGE_FIELDS, 'tradesItem', 'tradesAll', 'tradesFrom', 'elsewhereFrom', 'fillDrafts']);
export const closedPages = () => Object.fromEntries(PAGE_FIELDS.map((field) => [field, undefined]));

const PAGE_HEAD = '[id="getrade-page"]';
// The recorded trades of a character without prices, whose page has no tabs.
const TRADES_HEAD = '[id="getrade-mine"]';
const SEARCH_FROM = 2;
// A key that is held down is repeated after a second at the latest.
const HELD_MS = 1200;

// What a price field showed while the player typed beside it (typing) counts for the page it stood on.
function forgetShown({ fillDrafts = {} }) {
  for (const side of Object.values(fillDrafts).flatMap(({ buy, sell }) => [buy, sell])) delete side?.shownPrice;
}

const closePages = (state) => {
  for (const field of PAGE_FIELDS) delete state[field];
  forgetShown(state);
};

// The recorded trade that is open, out of what the page holds; undefined where there is none.
export function openTradeOf(data, state) {
  const { open, finished, elsewhere } = data?.trades ?? {};
  if (state?.openTrade === undefined || !Array.isArray(open)) return undefined;
  return [...open, ...finished, ...elsewhere].find((trade) => trade.id === state.openTrade);
}

// Whether a button is pressed again by a key that is held down: such a click counts none (detail 0), like
// any other from the keyboard, and does not say that it is a repeated one.
export function isHeld(state, event) {
  if (event?.type !== 'click' || event.detail !== 0 || !Number.isFinite(event.timeStamp)) return false;
  const since = event.timeStamp - state.pressedAt;
  state.pressedAt = event.timeStamp;
  return since > 0 && since < HELD_MS;
}

// Whether a click is to do nothing, so that no trade and no record is written down twice: the second click of a
// double click, or a key that is held down, since another button may stand there by then; while a change is
// being written down; and on a page that was asked for before the last change was in (changesSeen).
function isIgnored({ state, data }, event) {
  if (isHeld(state, event) || event?.detail > 1 || event?.repeat === true) return true;
  return state.changing === true || (data?.tradeChanges ?? 0) < (state.tradeChanges ?? 0);
}

// What load() puts into the data of the page: how many changes were in when it began to ask.
export const changesSeen = (state) => (state.tradeChanges === undefined ? {} : { tradeChanges: state.tradeChanges });

// One change of the recorded trades, and the page as it is after it. done(state, trade) puts what follows from
// the change into the state; `focus` puts the keyboard where it goes on. Where nothing was changed the page says why,
// or shows what the account may see now.
async function change(ctx, event, method, asked, done = () => {}, focus = () => ctx.focus(PAGE_HEAD)) {
  if (isIgnored(ctx, event)) return;
  const { state } = ctx;
  let answer;
  state.changing = true;
  try {
    answer = await ctx.api.geTrading[method]({ accountId: state.accountId, ...asked });
  } finally {
    delete state.changing;
  }
  const count = (state.tradeChanges ?? 0) + 1;
  state.tradeChanges = count;
  delete state.tradeProblem;
  if (answer?.trade) {
    forgetShown(state);
    done(state, answer.trade);
  } else if (typeof answer?.error === 'string') state.tradeProblem = answer.error;
  await ctx.reload();
  // Another change may have begun on the new page meanwhile, which then says where the keyboard goes on.
  if (answer?.trade && state.changing !== true && state.tradeChanges === count) focus();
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

  async 'trading-start'(ctx, { item }, event) {
    const itemId = Number(item);
    if (!Number.isInteger(itemId) || itemId < 1) return;
    await change(ctx, event, 'start', { itemId, plan: planOnScreen(ctx.data, itemId) }, (state, trade) => {
      closePages(state);
      Object.assign(state, { tradingTab: 'mine', openTrade: trade.id });
    });
  },

  async 'trade-open'(ctx, { trade }) {
    closePages(ctx.state);
    ctx.state.openTrade = trade;
    await showPage(ctx);
  },

  // Writes down what the fields of a side hold, as typed or as suggested.
  async 'trade-record'(ctx, { side }, event) {
    const trade = openTradeOf(ctx.data, ctx.state);
    if (trade === undefined || !['buy', 'sell'].includes(side) || isIgnored(ctx, event)) return;
    const { error, ...fill } = fillOf(trade, side, ctx.state.fillDrafts);
    if (error !== undefined) {
      ctx.state.tradeProblem = error;
      await ctx.reload();
      return;
    }
    await change(ctx, event, 'record', { tradeId: trade.id, side, ...fill }, (state) => {
      delete state.fillDrafts?.[trade.id]?.[side];
    });
  },

  async 'trade-take-back'(ctx, { fill }, event) {
    const trade = openTradeOf(ctx.data, ctx.state);
    if (trade !== undefined) await change(ctx, event, 'takeBack', { tradeId: trade.id, fillId: fill });
  },

  async 'trade-finish'(ctx, dataset, event) {
    const trade = openTradeOf(ctx.data, ctx.state);
    if (trade !== undefined) await change(ctx, event, 'finish', { tradeId: trade.id });
  },

  async 'trade-reopen'(ctx, dataset, event) {
    const trade = openTradeOf(ctx.data, ctx.state);
    if (trade !== undefined) await change(ctx, event, 'reopen', { tradeId: trade.id });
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

  async 'trade-delete'(ctx, dataset, event) {
    const trade = openTradeOf(ctx.data, ctx.state);
    if (trade === undefined || ctx.state.askDelete !== trade.id) return;
    await change(ctx, event, 'remove', { tradeId: trade.id }, closePages, () => focusTab(ctx, 'mine'));
  },

  // The rest of the history, or of the trades outside the main game, from where that list had stopped.
  async 'trades-all'(ctx, { list } = {}) {
    const { finished, elsewhere } = ctx.data?.trades ?? {};
    const from = list === 'elsewhere' ? { elsewhereFrom: elsewhere?.length } : { tradesFrom: finished?.length };
    Object.assign(ctx.state, { tradesAll: true, ...from });
    await ctx.reload();
    ctx.focus('[id="trades-rest"]');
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

// What is typed into a step of a trade is kept until it is written down: the page is drawn anew under it. So is
// the price beside a quantity that is typed, or one of a minute later could take the place of what the player saw.
const typing = (side, field) => (ctx, value) => {
  const { state } = ctx;
  const trade = openTradeOf(ctx.data, state);
  if (trade === undefined) return;
  const drafts = state.fillDrafts ?? {};
  const draft = drafts[trade.id];
  state.fillDrafts = { ...drafts, [trade.id]: { ...draft, [side]: { shownPrice: typedOf(trade, side, drafts).price, ...draft?.[side], [field]: value } } };
  ctx.patch(`#trade-${side}-read`, readBack(trade, side, state.fillDrafts));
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
