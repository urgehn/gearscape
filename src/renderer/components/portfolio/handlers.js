// What the controls of the portfolio do. Nothing is changed here: every record and every mark goes to the main process, which
// answers that it is done or with a code that says why not. What is typed is kept in the state of the view until then, so
// that a page that is drawn anew under it takes nothing away.
import { IDLE_DAYS, readPortfolioSettings } from '../../../shared/portfolio/settings.js';
import { parseAmount } from '../../../shared/trading/amount.js';
import { setFold } from '../fold.js';
import { isHeld } from '../trading/handlers.js';
import { gearId, gearList } from './card.js';
import { RANGES, chartBody, chartPart } from './chart.js';
import { draftOf, entryOf, readBack } from './history.js';
import { LIMIT_CHECKS, LIMIT_INPUTS, readLimits } from './limits.js';
import { filterOf, filtersOf, sortOf, sortsOf } from './list.js';
import { readPrice, typedPrice } from './missingPrices.js';

// What belongs to the item that is open, and what load() ties to the account.
const ITEM_FIELDS = ['gear', 'gearFrom', 'gearChart', 'gearProblem'];
export const ACCOUNT_FIELDS = Object.freeze([...ITEM_FIELDS, 'gearDrafts', 'gearFilter', 'filter', 'priceDraft', 'priceSkipped', 'limitDraft', 'limitProblems']);
export const closedGear = () => Object.fromEntries(ITEM_FIELDS.map((field) => [field, undefined]));

const byId = (id) => `[id="${id}"]`;
const PRICE_FIELD = '[data-input="gear-price"]';
// Where the keyboard goes on after a field that could not be read.
const FIELDS = { quantity: '[data-input="gear-quantity"]', price: '[data-input="gear-each"]', day: '[data-input="gear-day"]', missing: PRICE_FIELD };
// The codes that are about one field of the form. Any other is about where it was asked for.
const FIELD_OF = { 'bad-quantity': 'quantity', 'bad-price': 'price', 'bad-day': 'day' };

const openOf = ({ data, state }) => (data?.item?.key === state.gear ? data.item : undefined);
const familyOf = ({ data }, key) => data?.bank.slots.flatMap(({ items }) => items).find((item) => item.key === key);

// Whether a click is to do nothing, so that nothing is written down twice: the second one of a double click, a key that is
// held down, and any while a change is being written down.
const isIgnored = (state, event) => isHeld(state, event) || event?.detail > 1 || event?.repeat === true || state.changing === true;

async function refuse(ctx, problem) {
  ctx.state.gearProblem = problem;
  await ctx.reload();
  if (Object.hasOwn(FIELDS, problem.field)) ctx.focus(FIELDS[problem.field]);
}

// One change of the records or the marks of item `key`, null for one of the account, and the page as it is after it. field: where a refusal is said.
// done(state): what follows from the change. focus: selectors, of which the first that is there gets the keyboard.
async function change(ctx, event, method, asked, { key, field, done = () => {}, focus = [] }) {
  const { state } = ctx;
  if (isIgnored(state, event)) return;
  state.changing = true;
  delete state.gearProblem;
  try {
    const answer = await ctx.api.portfolio[method]({ accountId: state.accountId, ...asked });
    if (answer?.ok === true) {
      done(state);
      await ctx.reload();
      focus.some((selector) => ctx.focus(selector));
    } else if (typeof answer?.error === 'string') {
      await refuse(ctx, { key, field: field === 'form' ? FIELD_OF[answer.error] ?? field : field, code: answer.error });
    } else {
      // The account is another one by now, or an ironman. Loading its page takes away what belonged to the one before, so
      // what happened is said after that.
      await ctx.reload();
      await refuse(ctx, { key: null, field: 'page', code: answer?.ironman === true ? 'ironman' : 'other-account' });
    }
  } finally {
    delete state.changing;
  }
}

// The series of the chart that is asked for in the state. → whether it is still the one that is wanted by then
async function loadChart(ctx, request) {
  let series = null;
  try {
    series = await ctx.api.geTrading.series({ id: request.id, lookback: request.lookback });
  } catch (error) {
    console.error(`The price chart of item ${request.id} failed:`, error);
  }
  if (ctx.state.gearChart !== request) return false;
  request.series = series;
  return true;
}

const timesOf = ({ data, state }) => ({ now: state.now, today: data.today });

const typing = (field) => (ctx, value) => {
  const item = openOf(ctx);
  if (item === undefined) return;
  const { state } = ctx;
  state.gearDrafts = { ...state.gearDrafts, [item.key]: { ...state.gearDrafts?.[item.key], [field]: value } };
  ctx.patch('#gear-read', readBack(draftOf(item, state), ctx.data.today));
};

function setDraft({ state }, { key }, fields) {
  state.gearDrafts = { ...state.gearDrafts, [key]: { ...state.gearDrafts?.[key], ...fields } };
  delete state.gearProblem;
}

// The settings are stored as one whole bundle, by which the page is worked out anew.
async function saveSettings(ctx, fields) {
  const portfolio = readPortfolioSettings(await ctx.api.settings.get());
  await ctx.api.settings.set({ portfolio: { ...portfolio, ...fields } });
  await ctx.reload();
}

const priceFocus = [PRICE_FIELD, byId('gear-filter-missing')];
const nextPrice = (key) => (state) => {
  if (state.priceDraft?.key === key) delete state.priceDraft;
};

// Whose save RuneLite shows, as the player says it, for every view that has the line about it (components/otherSave.js). The line
// goes with its button, so the keyboard goes on at the one that comes in its place, or at what stands above: a figure on the list
// of Bank, the name on the page of an item.
export const OWN_SAVE_ACTIONS = Object.freeze({
  'gear-own-save': (ctx, { own } = {}, event) =>
    change(ctx, event, 'ownSave', own === 'no' ? { isOwn: false } : {}, { key: null, field: 'save', focus: ['own-save', 'gear-figure-idle', 'gear-page'].map(byId) }),
});

export const GEAR_ACTIONS = Object.freeze({
  // The order of the gear, for the session. Choosing the order the gear is in does nothing.
  'bank-sort'(ctx, { sort }) {
    if (!sortsOf(ctx.data).some(([name]) => name === sort) || sortOf(ctx.data, ctx.state) === sort) return undefined;
    ctx.state.sort = sort;
    return ctx.reload();
  },

  // From the filters themselves, and from a figure or a card that leads to one.
  async 'gear-filter'(ctx, { filter }) {
    if (!filtersOf(ctx.data).includes(filter)) return;
    ctx.state.gearFilter = filter;
    delete ctx.state.gearProblem;
    await ctx.reload();
    ctx.focus(byId(`gear-filter-${filter}`));
  },

  // The limits stand closed at the foot of the page. The focus brings what it goes to into sight, so it goes to the end of them
  // first: else only their first line may be seen.
  async 'gear-limits'(ctx) {
    setFold(ctx.state, 'gearLimits', true);
    await ctx.reload();
    ['gear-limits-apply', 'gear-watch'].forEach((id) => ctx.focus(byId(id)));
  },

  // The page of an item. It is shown through navigate, which starts it from its top: a reload keeps the scroll position,
  // and an item opened from far down the list would come up somewhere in its middle.
  async 'gear-open'(ctx, { key, from }) {
    const { state } = ctx;
    Object.assign(state, closedGear(), { gear: key, gearFrom: from });
    await ctx.navigate('bank');
    ctx.focus(byId('gear-page'));
    // Which one that is came with the item (load() of the view).
    const request = state.gearChart;
    if (request?.key === key && await loadChart(ctx, request)) await ctx.reload();
  },

  // Back to the list as it was. The focus on what opened the item brings its place in the list into sight.
  async 'gear-back'(ctx) {
    const { state } = ctx;
    const { gear, gearFrom } = state;
    Object.assign(state, closedGear());
    await ctx.reload();
    [gearId(gear, gearFrom ?? null), `gear-filter-${filterOf(ctx.data, state)}`].some((id) => ctx.focus(byId(id)));
  },

  async 'gear-range'(ctx, { lookback }) {
    const item = openOf(ctx);
    if (!item?.chart || !RANGES.includes(lookback)) return;
    const request = { key: item.key, id: item.chart.itemId, lookback };
    ctx.state.gearChart = request;
    ctx.patch('#gear-chart', chartPart(request, item, timesOf(ctx)));
    ctx.focus(byId(`gear-range-${lookback}`));
    if (await loadChart(ctx, request)) ctx.patch('#gear-chart-body', chartBody(request, item, timesOf(ctx)));
  },

  'gear-side'(ctx, { side }) {
    const item = openOf(ctx);
    if (item === undefined || !['buy', 'sell'].includes(side)) return undefined;
    setDraft(ctx, item, { side });
    return ctx.reload();
  },

  async 'gear-record'(ctx, dataset, event) {
    const item = openOf(ctx);
    if (item === undefined || ctx.state.changing === true) return;
    const { key, itemId } = item;
    const { field, code, ...entry } = entryOf(draftOf(item, ctx.state), ctx.data.today);
    if (code !== undefined) {
      await refuse(ctx, { key, field, code });
      return;
    }
    await change(ctx, event, 'record', { itemId, ...entry }, {
      key, field: 'form', focus: [byId('gear-records')], done: (state) => {
        const { [key]: _written, ...others } = state.gearDrafts;
        state.gearDrafts = others;
      },
    });
  },

  async 'gear-remove'(ctx, { id }, event) {
    const item = openOf(ctx);
    if (item !== undefined) await change(ctx, event, 'remove', { id }, { key: item.key, field: 'records', focus: [byId('gear-records')] });
  },

  async 'gear-count'(ctx, { id, counted }, event) {
    const item = openOf(ctx);
    if (item !== undefined) await change(ctx, event, 'count', { id, counted }, { key: item.key, field: 'records', focus: [byId('gear-records')] });
  },

  // The same on the list of all purchases and sales, for what has no page of its own.
  async 'gear-deal-count'(ctx, { id, counted }, event) {
    await change(ctx, event, 'count', { id, counted }, { key: null, field: 'page', focus: [byId(`gear-deal-${id}`), byId('gear-dealings')] });
  },

  async 'gear-mark'(ctx, { cost }, event) {
    const item = openOf(ctx);
    if (item !== undefined) await change(ctx, event, 'mark', { itemId: item.itemId, cost: cost === '' ? null : cost }, { key: item.key, field: 'records', focus: [byId('gear-records')] });
  },

  async 'gear-keep'(ctx, dataset, event) {
    const item = openOf(ctx);
    if (item !== undefined) await change(ctx, event, 'mark', { itemId: item.itemId, keep: item.mark?.keep !== true }, { key: item.key, field: 'head', focus: [byId('gear-keep')] });
  },

  // The price of the item that is asked for, for all copies: how many each purchase was of is not asked here, nor when.
  async 'gear-price-save'(ctx, { key }, event) {
    const family = familyOf(ctx, key);
    if (family === undefined || ctx.state.changing === true) return;
    const price = parseAmount(typedPrice(ctx.state, key));
    if (price === null || price < 1) {
      await refuse(ctx, { key, field: 'missing', code: 'bad-price' });
      return;
    }
    const { itemId } = ctx.data.items[key];
    await change(ctx, event, 'record', { side: 'buy', itemId, quantity: family.qty, price, day: null }, { key, field: 'missing', focus: priceFocus, done: nextPrice(key) });
  },

  async 'gear-price-mark'(ctx, { key, cost }, event) {
    const item = ctx.data?.items[key];
    if (item !== undefined) await change(ctx, event, 'mark', { itemId: item.itemId, cost }, { key, field: 'missing', focus: priceFocus, done: nextPrice(key) });
  },

  async 'gear-price-skip'(ctx, { key }) {
    const { state } = ctx;
    state.priceSkipped = [...(state.priceSkipped ?? []).filter((each) => each !== key), key];
    nextPrice(key)(state);
    delete state.gearProblem;
    await ctx.reload();
    ctx.focus(PRICE_FIELD);
  },

  'gear-watch-on': (ctx) => saveSettings(ctx, { watch: true }),

  ...OWN_SAVE_ACTIONS,

  // Stores what can be read. What cannot stays as it was typed, and says why.
  async 'gear-limits-apply'(ctx) {
    const { state } = ctx;
    const { values, problems } = readLimits(state.limitDraft);
    if (problems.length === 0) {
      delete state.limitDraft;
      delete state.limitProblems;
    } else {
      state.limitDraft = Object.fromEntries(problems.map((key) => [key, state.limitDraft[key]]));
      state.limitProblems = problems;
    }
    await saveSettings(ctx, values);
  },
});

export const GEAR_INPUTS = Object.freeze({
  // Only the list is replaced, so the search box keeps the focus while typing.
  filter(ctx, value) {
    ctx.state.filter = value;
    if (ctx.data) ctx.patch('#bank-slots', gearList(ctx.data, ctx.state));
  },

  'gear-price'(ctx, value, { dataset: { key } }) {
    ctx.state.priceDraft = { key, text: value };
    ctx.patch('#gear-price-read', readPrice(value, familyOf(ctx, key)?.qty ?? 1));
  },

  'gear-quantity': typing('quantity'),
  'gear-each': typing('price'),
  'gear-day': typing('day'),
  'gear-undated'(ctx, value) {
    const item = openOf(ctx);
    if (item === undefined) return undefined;
    setDraft(ctx, item, { undated: value === true });
    return ctx.reload();
  },

  ...Object.fromEntries(Object.entries(LIMIT_INPUTS).map(([input, key]) => [input, ({ state }, value) => {
    state.limitDraft = { ...state.limitDraft, [key]: value };
  }])),
  ...Object.fromEntries(Object.entries(LIMIT_CHECKS).map(([input, key]) => [input, (ctx, value) => saveSettings(ctx, { [key]: value === true })])),
  async 'gear-idle-days'(ctx, value) {
    const idleDays = Number(value);
    if (IDLE_DAYS.includes(idleDays)) await saveSettings(ctx, { idleDays });
  },
});
