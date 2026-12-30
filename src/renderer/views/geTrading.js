// GE Trading view: three tabs. Find trades has the best trade right now on top, the other good ones and those to stay away from, and under them all the flips
// the engine found, with why each is there and what to be wary of; My trades has what the player wrote
// down of their own trades; Alerts has when to be told of a trade. The page of one item, or of one
// recorded trade, stands in place of a tab. The parts are in components/trading; this file loads what they
// show and lays out the list. The main process sends the ranked rows (engines.geTrading), and the order is
// the engine's unless another is chosen: nothing is ever ordered by the spread. A row can be watched (the
// star) and opened for its price chart, which is asked for then and dropped when the row is closed.
//
// The prices are those of the main game. A character that plays elsewhere, or of whom that is not known, has why there are none
// in their place, and under it the trades it wrote down with a way to write down more: no tabs, no list and no alerts.
import '../styles/blocks.css';
import '../styles/ge-trading.css';
import { formatAge, formatNumber } from '../../shared/format.js';
import { readAlertSettings } from '../../shared/trading/alerts.js';
import { RISK_TOLERANCES, TRADING_DEFAULTS, readTradingPrefs } from '../../shared/trading/prefs.js';
import { emptyState } from '../components/emptyState.js';
import { connectPointer } from '../components/getConnected.js';
import { itemIcon } from '../components/itemIcon.js';
import { MARKET_FIELDS, RECORD_ACTIONS, closedMarket } from '../components/market/handlers.js';
import { SMOKE_REASON_SIGHT, marketQuestion } from '../components/market/question.js';
import { priceChart } from '../components/priceChart.js';
import { alertSettings } from '../components/trading/alertSettings.js';
import { bestTrade, itemPage } from '../components/trading/bestTrade.js';
import { recentAlerts } from '../components/trading/tradeAlert.js';
import { TABS, TRADE_ACTIONS, TRADE_FIELDS, TRADE_INPUTS, changesSeen, closedPages, openTradeOf, tabOf } from '../components/trading/handlers.js';
import { intro } from '../components/trading/intro.js';
import { myTrades } from '../components/trading/myTrades.js';
import { button, exact, levelBadge, note, percent, stat } from '../components/trading/parts.js';
import { smokeAssistant } from '../components/trading/smoke.js';
import { tradePage } from '../components/trading/tradeSteps.js';
import { unlockNudge } from '../components/unlockNudge.js';
import { html } from '../html.js';

// How many rows are drawn. The list can run to thousands; watched rows below it are drawn too, and
// the search looks through all of them.
export const ROWS_SHOWN = 50;
// How often load() asks while the active account changes under it.
const ASKS = 3;
// What load() ties to the account.
const ACCOUNT_FIELDS = ['watchedOnly', 'tradingSearch', 'chart', ...TRADE_FIELDS, ...MARKET_FIELDS];
// The periods of a price chart (the lookbacks of geTrading.series), and the one a chart opens with.
const RANGES = Object.freeze(['6h', '24h', '7d', '30d', '6m', '1y']);
const FIRST_RANGE = '24h';
// Below this freshness score the engine calls a row's prices old (STALE_FRESHNESS in signals.js).
const OLD_TRADE = 0.5;
const COLUMNS = 10;
// The largest stack of coins or of an item the game holds: no filter is stored above it.
const MAX_STACK = 2147483647;
// The budget and the filters. minRoi is stored as a fraction and typed as a percentage (scale);
// max is the largest number that is taken; a larger one is stored as max.
const FILTERS = Object.freeze([
  Object.freeze({ input: 'trading-budget', field: 'budget', label: 'Budget (gp)', max: MAX_STACK }),
  Object.freeze({ input: 'trading-min-trade-profit', field: 'minTradeProfit', label: 'Profit you want per trade (gp)', max: MAX_STACK }),
  Object.freeze({ input: 'trading-min-profit', field: 'minProfit', label: 'Min net profit per item (gp)', max: MAX_STACK }),
  Object.freeze({ input: 'trading-min-roi', field: 'minRoi', label: 'Min ROI (%)', max: 1000, scale: 100 }),
  Object.freeze({ input: 'trading-min-volume', field: 'minVolume', label: 'Min hourly volume', max: MAX_STACK }),
  Object.freeze({ input: 'trading-max-per-item', field: 'maxPerItem', label: 'Max units per item (0 = no limit)', max: MAX_STACK }),
]);

const NO_ACCOUNT_TEXT = 'Flips on the Grand Exchange are listed here once an account is connected.';
const IRONMAN_TITLE = 'Not available on Ironman accounts';
const IRONMAN_TEXT = 'Ironman accounts cannot trade on the Grand Exchange, so there are no flips to show.';
const NO_DATA_TITLE = 'No data yet';
const NO_DATA_TEXT = 'Prices and item data from the OSRS Wiki have not loaded yet. Check your connection, then use Update wiki data under Settings.';
const VOLUMES_LOADING_TITLE = 'Trade volumes are still loading';
const VOLUMES_FAILED_TITLE = 'Trade volumes are unavailable';
const VOLUMES_FAILED_TEXT = 'GearScape could not get the hourly figures from the OSRS Wiki. It tries again by itself.';
const VOLUMES_MISSING_TEXT = 'Until they are in, traded per hour is unknown, every item shows low confidence and the order means little.';
const VOLUMES_FILTER_TEXT = 'Your minimum hourly volume hides every item until then.';
const VOLUMES_STALE_TITLE = 'Hourly volumes may be out of date';
const VOLUMES_STALE_TEXT = 'Traded per hour, in the table and under each item, and confidence are based on older data. The order and the volume filter use it too. Check again before you trade.';
// Without current 5-minute averages the engine ranks nothing: they hold the buy and sell prices to
// cautious levels. What is said of them, by averagesState().
const AVERAGES_LABEL = '5-minute averages';
const AVERAGES_NOTES = Object.freeze({
  loading: Object.freeze(['The 5-minute averages are still loading', 'Flips are listed once they are in.']),
  unavailable: Object.freeze(['The 5-minute averages are unavailable', 'GearScape could not get current ones from the OSRS Wiki. It tries again by itself.']),
  stale: Object.freeze(['The 5-minute averages are out of date', 'Newer ones have not come in from the OSRS Wiki yet. GearScape tries again by itself.']),
});
const AVERAGES_WHY = 'Without them, buy and sell prices could look better than they are.';
const PAUSED_TITLE = 'Flips are paused';
const PAUSED_TEXT = 'They come back by themselves once there are current 5-minute averages.';
// Volume is a stand-in for liquidity: past trades, not what can be bought or sold now.
const ESTIMATES_TEXT = 'Estimates from past Wiki trade data. Actual fills and prices can differ.';
const ALL_FLIPS_TEXT = 'A quick estimate of every item, and no recommendation: what passed the checks stands above. The profit you want per trade hides nothing. It sorts what is recommended.';
// The latest prices are fetched every five minutes. Older than this, several tries have failed.
const OLD_PRICES_MS = 10 * 60 * 1000;
const OLD_PRICES_TITLE = 'The latest prices are too old to trust';
const NO_FLIPS_TITLE = 'No flips pass your filters';
const NO_FLIPS_TEXT = 'Nothing clears them at these prices. Loosen the filters or try another risk level, then look again.';

// [key, label]. 'best' is the engine's order.
const SORTS = Object.freeze([
  Object.freeze(['best', 'Best picks']),
  Object.freeze(['profit', 'Profit per cycle']),
  Object.freeze(['roi', 'ROI']),
  Object.freeze(['fresh', 'Freshest trades']),
]);
const RANKS = {
  profit: (row) => row.scenarioProfitPerCycle,
  roi: (row) => row.roi,
  fresh: (row) => row.freshness?.score ?? 0,
};
const RISK_LABELS = { low: 'Low risk', medium: 'Medium risk', high: 'High risk' };

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const rowsOfData = (data) => (Array.isArray(data?.rows) ? data.rows : []);
const sortOf = (state) => (SORTS.some(([key]) => key === state?.tradingSort) ? state.tradingSort : 'best');
// There are no hourly figures: the answer says so with no time of fetching. An answer with no volumes
// at all reads the same. They are still loading, or could not be fetched (volumesFailed).
const volumesMissing = (data) => (data?.volumes?.fetchedAt ?? null) === null;
const volumesFailed = (data) => volumesMissing(data) && data?.volumes?.failed === true;
// No item passes a volume filter then, which says nothing of the items.
const volumesFiltered = (data) => volumesMissing(data) && data?.prefs?.minVolume > 0;
// The hourly figures arrived, but are past their time to live.
const volumesStale = (data) => data?.volumes?.stale === true;
const volumesOutdated = (data) => volumesStale(data) && !volumesMissing(data);
// → 'ready' | 'loading' | 'unavailable' | 'stale'. An answer that says nothing of them reads as loading.
function averagesState(data) {
  const { fetchedAt = null, stale, failed } = data?.averages ?? {};
  if (fetchedAt === null) return failed === true ? 'unavailable' : 'loading';
  return stale === true ? 'stale' : 'ready';
}
const isPaused = (data) => averagesState(data) !== 'ready';
const searchOf = (state) => (typeof state?.tradingSearch === 'string' ? state.tradingSearch.trim() : '');
// The items that are recommended, each with the confidence the check gave it: only they passed it, whatever
// their place in the list, and their row says the same of them as the card above it.
const recommended = (data) => new Map([data?.best?.best, ...(data?.best?.alternatives ?? [])].filter(Boolean).map(({ id, confidence }) => [id, confidence]));

// --- Which rows ---------------------------------------------------------------------------------

// → { found: how many rows match, shown: [{ row, rank }] }. rank is the engine's, whatever the order.
// In every order the items without both 5-minute averages of their own come last, as in the engine's:
// their prices are often old and are held to nothing, and would fill the top by profit and by ROI.
// Below the cap a watched row stays on screen, and so does the one whose chart is open: the list is
// ranked anew while the page is open, and that must not close a chart.
function pick(data, state) {
  const needle = searchOf(state).toLowerCase();
  let found = rowsOfData(data).map((row, i) => ({ row, rank: i + 1 }));
  if (state.watchedOnly === true) found = found.filter(({ row }) => row.watched === true);
  if (needle !== '') found = found.filter(({ row }) => String(row.name).toLowerCase().includes(needle));
  const by = RANKS[sortOf(state)];
  if (by !== undefined) found = found.toSorted((a, b) => b.row.averaged - a.row.averaged || by(b.row) - by(a.row) || a.rank - b.rank);
  return { found: found.length, shown: [...found.slice(0, ROWS_SHOWN), ...found.slice(ROWS_SHOWN).filter(({ row }) => row.watched === true || row.id === state.chart?.id)] };
}

// --- A row --------------------------------------------------------------------------------------

// The older of the two sides' last trades, measured against now.
function tradeAge(row, asOf, now) {
  const { highAgeMs, lowAgeMs, score } = row.freshness ?? {};
  const known = Number.isFinite(asOf) && Number.isFinite(highAgeMs) && Number.isFinite(lowAgeMs);
  const old = !known || score < OLD_TRADE;
  return html`<span class="chip${old ? ' chip-old' : ''}">${known ? formatAge(asOf - Math.max(highAgeMs, lowAgeMs), now) : 'Time unknown'}</span>`;
}

// The item: its picture and name, the star that watches it, and the buttons of its chart and its page.
function itemCell(row, open) {
  const watched = row.watched === true;
  const hint = watched ? 'Stop watching' : 'Watch';
  const star = html`<button type="button" class="getrade-star${watched ? ' getrade-watch' : ''}" id="trading-star-${row.id}" data-action="trading-star" data-item="${row.id}" aria-pressed="${String(watched)}" aria-label="${hint} ${row.name}" title="${hint}">${watched ? '★' : '☆'}</button>`;
  const chart = html`<button type="button" class="btn btn-sm" id="trading-chart-${row.id}" data-action="trading-chart" data-item="${row.id}" aria-expanded="${String(open)}" aria-label="Price chart of ${row.name}">Chart</button>`;
  const details = html`<button type="button" class="btn btn-sm" id="trading-pick-${row.id}" data-action="trading-pick" data-item="${row.id}" aria-label="Details of a trade in ${row.name}">Details</button>`;
  return html`<td><span class="getrade-item">${star}${itemIcon({ name: row.name, image: row.icon })}<span class="getrade-name">${row.name}</span>${chart}${details}</span></td>`;
}

// What the open row shows under its reasons: the periods, and the chart.
function chartBody(chart, now) {
  const ranges = RANGES.map((range) => html`<button type="button" class="btn btn-sm${range === chart.lookback ? ' btn-primary' : ''}" id="trading-range-${range}" data-action="trading-range" data-lookback="${range}" aria-pressed="${String(range === chart.lookback)}">${range}</button>`);
  return html`<div class="getrade-ranges">${ranges}</div>${priceChart(chart.series, now)}`;
}

// Two table rows: the numbers, and under them why the item is listed and what to watch out for. The
// open row has a third, its chart.
function rowOf({ row, rank }, { asOf, now, chart, best, against }) {
  const open = chart?.id === row.id;
  const charted = open ? html`<tr class="getrade-chart"><td></td><td colspan="${COLUMNS - 1}"><div id="trading-chart">${chartBody(chart, now)}</div></td></tr>` : '';
  const top = best.has(row.id);
  const caveats = row.caveats.length === 0 ? '' : html`<div class="getrade-caveats"><span class="getrade-watch-out">Watch out</span> ${row.caveats.join(' · ')}</div>`;
  return html`<tbody class="getrade-pick"><tr class="getrade-row${top ? ' is-top' : ''}" data-item="${row.id}"><td><span class="badge ${top ? 'badge-gold' : 'badge-muted'}"${top ? html` title="Recommended above"` : ''}>#${rank}</span></td>${itemCell(row, open)}<td class="num">${formatNumber(row.buy)}</td><td class="num">${formatNumber(row.sell)}</td><td class="num">${formatNumber(row.netPerUnit)}</td><td class="num">${percent(row.roi)}</td><td class="num"><strong class="getrade-cycle">${exact(row.scenarioProfitPerCycle)}</strong><span class="getrade-units">× ${formatNumber(row.unitsPerCycle)}</span></td><td class="num">${row.volumeHigh === null ? 'Unknown' : html`${formatNumber(row.volumeHigh)} / ${formatNumber(row.volumeLow)}`}</td><td>${tradeAge(row, asOf, now)}</td><td>${Object.hasOwn(against, row.id) ? html`<span class="badge badge-muted" title="${against[row.id]}">Did not pass</span>` : levelBadge(best.get(row.id) ?? row.confidence)}</td></tr><tr class="getrade-why"><td></td><td colspan="${COLUMNS - 1}"><div class="getrade-reasons">${row.reasons.join(' · ')}</div>${caveats}</td></tr>${charted}</tbody>`;
}

const head = (outdated) => html`<thead><tr><th title="Best first. Items without recent 5-minute averages of their own come last">Rank</th><th>Item</th><th class="num">Buy at</th><th class="num">Sell at</th><th class="num" title="Per item, after GE tax">Net each</th><th class="num">ROI</th><th class="num" title="Net each times the units one buy limit cycle allows with your budget">Per cycle</th><th class="num" title="Instant buys / sells in the last hour, a rough guide from past trades: not order-book depth, not a live quote and not a guarantee an order fills">Traded per hour${outdated ? html` <span class="chip chip-old">Out of date</span>` : ''}</th><th title="The older of the last buy and the last sell">Last trade</th><th title="Reflects liquidity, freshness and margin. Low where an item has no recent 5-minute averages of its own. An estimate, not a promise of profit">Confidence</th></tr></thead>`;

// The list under the controls. This is the part a search replaces.
function listOf(data, state) {
  if (isPaused(data)) return emptyState(PAUSED_TITLE, PAUSED_TEXT);
  const { found, shown } = pick(data, state);
  if (found === 0) {
    const typed = searchOf(state);
    if (typed !== '') return emptyState('No item matches', `Nothing in the list has "${typed}" in its name. Under My trades you can look up any item.`);
    if (state.watchedOnly === true) return emptyState('No watched items in this list', 'Your watched items do not pass the filters right now.');
    // Not the filters' doing while volumes are missing; the notice above the controls says why.
    return volumesMissing(data) ? '' : emptyState(NO_FLIPS_TITLE, NO_FLIPS_TEXT);
  }
  const more = found > shown.length ? html`<div class="getrade-more">Showing ${formatNumber(shown.length)} of ${formatNumber(found)}. Search by name to find another item.</div>` : '';
  return html`<div class="getrade-table" data-sideways><table class="data-table">${head(volumesOutdated(data))}${shown.map((entry) => rowOf(entry, { asOf: data.asOf, now: state.now, chart: state.chart, best: recommended(data), against: data.best?.against ?? {} }))}</table></div>${more}`;
}

// --- The top of the page ------------------------------------------------------------------------

// How old one set of figures is, marked where it is past its time to live.
function ageStat(label, { fetchedAt, stale }, now, advice) {
  const sub = stale === true ? html`<span class="chip chip-old">Out of date</span> ${advice}` : 'When they were last fetched';
  return stat(label, formatAge(fetchedAt, now), sub);
}

// The state of the 5-minute averages: how old they are, or why there are none.
function averagesStat(data, now) {
  const state = averagesState(data);
  if (state === 'loading') return stat(AVERAGES_LABEL, 'Loading…', 'Not fetched yet');
  if (state === 'unavailable') return stat(AVERAGES_LABEL, 'Unavailable', 'The last try failed');
  return ageStat(AVERAGES_LABEL, data.averages, now, 'Flips are paused.');
}

// How many flips there are, and how old the figures are. The latest prices, the 5-minute
// averages and the hourly volumes are fetched on their own, so each has an age of its own.
function summary(data, now) {
  const rows = rowsOfData(data);
  let flips = stat('Flips found', formatNumber(data.counts?.ranked ?? rows.length), 'Cautious estimates after tax');
  if (isPaused(data)) flips = stat('Flips found', 'Paused', 'Waiting for 5-minute averages');
  else if (volumesFiltered(data)) flips = stat('Flips found', 'Unknown', 'Waiting for hourly volumes');
  const volumes = volumesMissing(data)
    ? stat('Hourly volumes', ...(volumesFailed(data) ? ['Unavailable', 'The last try failed'] : ['Loading…', 'Not fetched yet']))
    : ageStat('Hourly volumes', data.volumes, now, 'Check volumes in game first.');
  return html`<div class="stats-grid">${flips}${ageStat('Latest prices', data.prices, now, 'Check a price in game first.')}${averagesStat(data, now)}${volumes}</div><div class="getrade-estimates">${ESTIMATES_TEXT}</div>`;
}

// A field shows what is typed into it and not yet applied, else the stored value. A fraction shown
// as a percentage is rounded, so that 0.07 does not read 7.000000000000001.
function filterField({ input, field, label, scale }, prefs, draft) {
  const stored = prefs?.[field] ?? TRADING_DEFAULTS[field];
  const value = draft?.[field] ?? (scale === undefined ? stored : Number((stored * scale).toFixed(4)));
  // A text field, not a number one: the view can be written anew while it is typed in, and only a
  // text field keeps its caret through that.
  return html`<label class="getrade-filter">${label}<input type="text" inputmode="${scale === undefined ? 'numeric' : 'decimal'}" class="input-full" id="${input}" data-input="${input}" data-enter="trading-apply-filters" pattern="[0-9]*([.][0-9]*)?" autocomplete="off" spellcheck="false" value="${value}"></label>`;
}

const filters = (prefs, draft) => html`<div class="getrade-filters" role="group" aria-label="Budget and filters">${FILTERS.map((filter) => filterField(filter, prefs, draft))}<button type="button" class="btn btn-sm btn-primary" id="trading-apply-filters" data-action="trading-apply-filters">Apply</button><button type="button" class="btn btn-sm" id="trading-reset-filters" data-action="trading-reset-filters">Reset filters</button></div>`;

function controls(data, state) {
  const sort = sortOf(state);
  const risk = data.prefs?.riskTolerance;
  const watched = data.counts?.watched > 0 || state.watchedOnly === true
    ? html`<label class="getrade-check"><input type="checkbox" id="trading-watched" data-input="trading-watched"${state.watchedOnly === true ? html` checked` : ''}> Watched only</label>`
    : '';
  return html`<div class="getrade-bar"><input type="search" class="input-full" id="trading-search" data-input="trading-search" placeholder="Search items by name" aria-label="Search items by name" autocomplete="off" spellcheck="false" value="${state.tradingSearch ?? ''}"><label class="getrade-choice">Sort <select class="input-full input-inline" id="trading-sort" data-input="trading-sort">${
    SORTS.map(([key, label]) => html`<option value="${key}"${key === sort ? html` selected` : ''}>${label}</option>`)
  }</select></label><label class="getrade-choice">Risk <select class="input-full input-inline" id="trading-risk" data-input="trading-risk">${
    RISK_TOLERANCES.map((level) => html`<option value="${level}"${level === risk ? html` selected` : ''}>${RISK_LABELS[level]}</option>`)
  }</select></label>${watched}</div>${filters(data.prefs, state.filterDraft)}`;
}

// What to know before reading the list. While the flips are paused that is all there is to say: the
// other two speak of the figures in the table.
function notes(data, now) {
  if (isPaused(data)) {
    const [title, text] = AVERAGES_NOTES[averagesState(data)];
    return note(title, `${text} ${AVERAGES_WHY}`);
  }
  if (volumesMissing(data)) {
    const text = [...(volumesFailed(data) ? [VOLUMES_FAILED_TEXT] : []), VOLUMES_MISSING_TEXT, ...(volumesFiltered(data) ? [VOLUMES_FILTER_TEXT] : [])];
    return note(volumesFailed(data) ? VOLUMES_FAILED_TITLE : VOLUMES_LOADING_TITLE, text.join(' '));
  }
  const { fetchedAt, stale } = data.prices;
  const old = stale === true && now - fetchedAt >= OLD_PRICES_MS ? note(OLD_PRICES_TITLE, `GearScape got them ${formatAge(fetchedAt, now)} and tries again by itself. Do not buy or sell by them until then.`) : '';
  return html`${old}${volumesOutdated(data) ? note(VOLUMES_STALE_TITLE, VOLUMES_STALE_TEXT) : ''}`;
}

// What to do now comes first; the figures behind it and the whole list are below.
function findTrades(data, state) {
  if (!Number.isFinite(data.prices?.fetchedAt) || data.mappingMissing === true) return emptyState(NO_DATA_TITLE, NO_DATA_TEXT);
  return html`${notes(data, state.now)}${bestTrade(data, state)}<div><h2 class="section-title getrade-heading">All flips</h2><p class="getrade-estimates">${ALL_FLIPS_TEXT}</p></div>${summary(data, state.now)}<div id="trading-controls">${controls(data, state)}</div><div class="stack" id="opps-list">${listOf(data, state)}</div>`;
}

// --- The parts of the page ----------------------------------------------------------------------

function tabsBar(data, state) {
  const count = data.openTrades > 0 ? ` (${formatNumber(data.openTrades)})` : '';
  return html`<div class="progress-tabs" role="group" aria-label="Part of GE Trading">${TABS.map(
    ([id, label]) => html`<button type="button" class="setup-seg" id="trading-tab-${id}" data-action="trading-tab" data-tab="${id}" aria-pressed="${String(id === tabOf(state))}">${label}${id === 'mine' ? count : ''}</button>`,
  )}</div>`;
}

const showsIntro = (data, state) => data.introSeen === false || state.introOpen === true;

function body(data, state) {
  if (data.picked !== undefined) return itemPage(data, state);
  const trade = openTradeOf(data, state);
  if (trade !== undefined) return tradePage(trade, state, data.trades.marketView);
  if (tabOf(state) === 'mine') return myTrades(data.trades, state);
  if (tabOf(state) === 'alerts') return html`${alertSettings(readAlertSettings({ tradingAlerts: data.alerts }), (data.prefs ?? TRADING_DEFAULTS).minTradeProfit, state)}${recentAlerts(data.recentAlerts ?? [], state.now)}`;
  return findTrades(data, state);
}

// An account that may not see what it wrote down has nothing but the reason: nobody is sent to buy what they then cannot use.
const isShut = (data) => data.noPrices !== undefined && data.trades?.locked === true;

function withoutPrices(data, state) {
  if (isShut(data)) return '';
  const trade = openTradeOf(data, state);
  if (data.picked !== undefined) return itemPage(data, state);
  return trade === undefined ? myTrades(data.trades, state) : tradePage(trade, state, data.trades.marketView);
}

// market: what came of an answer to where the character plays, '' where nothing is said of it.
function assistant(data, state, market) {
  const introduced = showsIntro(data, state);
  return html`<div class="stack getrade">${market}<div class="getrade-top">${tabsBar(data, state)}${introduced ? '' : button('trading-intro-open', 'How it works', { small: true })}</div>${introduced ? intro() : ''}${body(data, state)}</div>`;
}

// --- The view -----------------------------------------------------------------------------------

// An empty list is also what comes of item data (the mapping) that has not arrived, which the answer
// does not say. The state of the wiki data does. Where it cannot be read, the answer stands.
async function markMissingData(api, answer) {
  if (rowsOfData(answer).length > 0 || !Number.isFinite(answer?.prices?.fetchedAt)) return answer;
  const datasets = await api.data.status().catch(() => null);
  const mapping = Array.isArray(datasets) ? datasets.find((entry) => entry.name === 'mapping') : undefined;
  return mapping?.fetchedAt === null ? { ...answer, mappingMissing: true } : answer;
}

// The recorded trades, with the one that is open whatever item the history is narrowed to. Where nothing is
// left of that item in the history, or there is none to be narrowed, all of them.
async function tradesFor(api, state) {
  const { openTrade, tradesItem } = state;
  const ask = (itemId) => api.geTrading.trades({ itemId: itemId ?? null, all: state.tradesAll === true, tradeId: openTrade ?? null });
  let trades = await ask(tradesItem);
  if (!Array.isArray(trades?.open)) return trades;
  if (tradesItem !== undefined && state.tradesItem === tradesItem && !trades.statistics?.items.some(({ itemId }) => itemId === tradesItem)) {
    delete state.tradesItem;
    trades = await ask();
  }
  // A trade that is no longer there (deleted, or of another file) leaves the list. One that was opened
  // while this answer was on its way was not asked for.
  if (openTrade !== undefined && state.openTrade === openTrade && openTradeOf({ trades }, state) === undefined) delete state.openTrade;
  return trades;
}

// What the page on screen needs beside the list: the recorded trades, and the item that was picked. The
// answer itself where it needs neither, or the account may have neither. Without prices the trades are the page.
async function withPages(api, state, answer) {
  if (!isRecord(answer) || answer.locked === true || answer.ironman === true) return answer;
  const [trades, picked] = await Promise.all([
    tabOf(state) === 'mine' || state.openTrade !== undefined || answer.noPrices !== undefined ? tradesFor(api, state) : undefined,
    state.picked === undefined ? undefined : api.geTrading.item({ itemId: state.picked }),
  ]);
  return trades === undefined && picked === undefined ? answer : { ...answer, ...(trades === undefined ? {} : { trades }), ...(picked === undefined ? {} : { picked: isRecord(picked) && isRecord(picked.item) ? picked : null }) };
}

// Whether one part of an answer has prices and another has none, as where the market changed while they were asked for. A part
// that is refused or could not be read says nothing of that.
function isMixed(data) {
  const parts = [data, data?.trades, data?.picked].filter((part) => isRecord(part) && ['locked', 'ironman', 'error'].every((field) => part[field] === undefined));
  return new Set(parts.map(({ noPrices = null }) => noPrices === null)).size > 1;
}

// Opens the chart of a row: shows it as loading, asks for the series and draws it. `request` stands
// for this asking: where the row was closed or another period chosen meanwhile, the answer is dropped.
async function showChart(ctx, id, lookback) {
  const request = { id, lookback };
  ctx.state.chart = request;
  ctx.patch('#opps-list', listOf(ctx.data, ctx.state));
  ctx.focus(`[id="trading-chart-${id}"]`);
  let series = null;
  try {
    series = await ctx.api.geTrading.series({ id, lookback });
  } catch (error) {
    console.error(`The price chart of item ${id} failed:`, error);
  }
  if (ctx.state.chart !== request) return;
  request.series = series;
  ctx.patch('#trading-chart', chartBody(request, ctx.state.now));
}

// The preferences are stored as one whole bundle; the reload ranks the list by them. filtersDone:
// the filter fields are to show the stored values again, once those are stored.
async function savePrefs(ctx, change, { filtersDone = false } = {}) {
  const tradingPrefs = readTradingPrefs(await ctx.api.settings.get());
  await ctx.api.settings.set({ tradingPrefs: { ...tradingPrefs, ...change } });
  if (filtersDone) delete ctx.state.filterDraft;
  await ctx.reload();
}

// What a filter's typed text is stored as. Anything but a number of 0 or more is undefined.
function filterValue({ max, scale }, text) {
  const typed = String(text ?? '').trim() === '' ? Number.NaN : Number(text);
  if (!Number.isFinite(typed) || typed < 0) return undefined;
  const bounded = Math.min(typed, max);
  return scale === undefined ? Math.floor(bounded) : bounded / scale;
}

const smokeFailed = (what) => console.error(`The smoke steps of GE Trading failed: ${what}`);

const listedRow = (data, item) => rowsOfData(data).find((row) => String(row.id) === item);

export const SMOKE_TRADING_SIGHTS = Object.freeze({ row: '.getrade-row' });

const view = {
  id: 'ge-trading',
  title: 'GE Trading',
  // The rows are built from the wiki's price datasets.
  // The check of the best trade comes in after them. An alert is listed on its tab.
  reloadOn: ['data-status', 'trading-checked', 'trading-alert'],
  // It shows how old the prices, the volumes and every item's last trade are.
  renews: true,
  // A list holds good for as long as its 5-minute averages do.
  expiresAt: (data) => (averagesState(data) === 'ready' ? data.averages.expiresAt ?? null : null),

  // What its entry of the navigation leads to: the best trade, with nothing open over it.
  home() {
    return { tradingTab: undefined, ...closedPages(), ...closedMarket() };
  },

  // What a trade alert that was clicked merges into its state: the page of its item. The test alert is about
  // none, and leads back to where it was sent from.
  opened(itemId) {
    return Number.isInteger(itemId) && itemId > 0 ? { ...view.home(), picked: itemId } : { ...view.home(), tradingTab: 'alerts' };
  },

  // The item or the trade that is open, with the way back.
  crumb(data, state) {
    if (!isRecord(data) || data.locked === true || data.ironman === true || isShut(data)) return null;
    const label = data.picked !== undefined ? data.picked?.item.name ?? 'Item' : openTradeOf(data, state)?.name;
    return label === undefined ? null : { label, back: 'trading-back' };
  },

  // Resolves to what geTrading.get() answers, null while no account is active. The answer names no
  // account, so the active one is read before and after: where it changed, the list is asked again.
  // While the recorded trades or one item are on screen: the same with `trades`, what geTrading.trades()
  // answers, and `picked`, what geTrading.item() does (null where it knows nothing of the item). For an account without prices:
  // { noPrices, trades, picked? }, noPrices being what the page is told of its market (a MarketView).
  async load(api, state) {
    const seen = changesSeen(state);
    let answer = null;
    let accountId = null;
    for (let asked = 0; asked < ASKS; asked += 1) {
      const before = (await api.accounts.state())?.activeId ?? null;
      answer = await api.geTrading.get();
      accountId = (await api.accounts.state())?.activeId ?? null;
      if (accountId === before) break;
    }
    // The first load has no account to compare with, and may come with something to open (an alert).
    if (state.accountId !== undefined && state.accountId !== accountId) {
      for (const field of ACCOUNT_FIELDS) delete state[field];
    }
    state.accountId = accountId;
    // A row that is no longer listed is not open. A pause lists none, and its rows come back.
    const pausedHere = isRecord(answer?.averages) && isPaused(answer);
    if (state.chart !== undefined && !pausedHere && !rowsOfData(answer).some((row) => row.id === state.chart.id)) delete state.chart;
    let data = await withPages(api, state, await markMissingData(api, answer));
    for (let asked = 1; asked < ASKS && isMixed(data); asked += 1) data = await withPages(api, state, await markMissingData(api, await api.geTrading.get()));
    return isRecord(data) && seen.tradeChanges !== undefined ? { ...data, ...seen } : data;
  },

  // state: { now, accountId?, tradingSearch?, tradingSort?, watchedOnly?, filterDraft?, chart?: { id, lookback, series? },
  //          tradingTab?, picked?: item id, openTrade?: trade id, tradeProblem?: code, askDelete?: trade id,
  //          fillDrafts?: { [trade id]: { buy?, sell? } }, tradesItem?, tradesAll?, tradesFrom?, elsewhereFrom?, anyItem?, anyFound?, alertDraft?, alertTest?, introOpen?,
  //          marketOpen?, marketPick?, marketProblem? }
  render(data, state) {
    if (!isRecord(data)) return connectPointer(NO_ACCOUNT_TEXT);
    // A limit of the account, not a lock: no word of buying.
    if (data.ironman === true) return html`<div class="stack getrade">${emptyState(IRONMAN_TITLE, IRONMAN_TEXT)}</div>`;
    // An answer to the question can bring the prices, and what came of it is said then too.
    const market = marketQuestion(data.noPrices, state);
    if (data.locked === true) return html`${market}${unlockNudge('GE Trading')}`;
    if (data.noPrices !== undefined) return html`<div class="stack getrade">${market}${withoutPrices(data, state)}</div>`;
    return assistant(data, state, market);
  },

  actions: {
    ...TRADE_ACTIONS,
    ...RECORD_ACTIONS,

    // Watches the item of a row, or stops watching it. The row and the controls are written anew.
    async 'trading-star'(ctx, dataset) {
      const { data, state } = ctx;
      const row = listedRow(data, dataset.item);
      if (row === undefined) return;
      const watched = row.watched !== true;
      const accountId = state.accountId;
      const stored = await ctx.api.geTrading[watched ? 'watch' : 'unwatch']({ itemId: row.id });
      // No list: no account is active any more, or it may not use this (locked, an ironman).
      if (!Array.isArray(stored) || state.accountId !== accountId) {
        await ctx.reload();
        return;
      }
      row.watched = watched;
      data.counts = { ...data.counts, watched: data.rows.filter((each) => each.watched === true).length };
      ctx.patch('#trading-controls', controls(data, state));
      ctx.patch('#opps-list', listOf(data, state));
      ctx.focus(`[id="trading-star-${row.id}"]`);
    },

    // Opens the chart of a row, or closes it, which drops the series.
    async 'trading-chart'(ctx, dataset) {
      const row = listedRow(ctx.data, dataset.item);
      if (row === undefined) return;
      if (ctx.state.chart?.id !== row.id) {
        await showChart(ctx, row.id, FIRST_RANGE);
        return;
      }
      delete ctx.state.chart;
      ctx.patch('#opps-list', listOf(ctx.data, ctx.state));
      ctx.focus(`[id="trading-chart-${row.id}"]`);
    },

    async 'trading-range'(ctx, dataset) {
      const id = ctx.state.chart?.id;
      if (id === undefined || !RANGES.includes(dataset.lookback)) return;
      await showChart(ctx, id, dataset.lookback);
    },

    // Stores what was typed into the filters, on Apply or Enter. A field that holds no number
    // keeps its stored value.
    async 'trading-apply-filters'(ctx) {
      const typed = FILTERS.map((filter) => [filter.field, filterValue(filter, ctx.state.filterDraft?.[filter.field])]);
      await savePrefs(ctx, Object.fromEntries(typed.filter(([, value]) => value !== undefined)), { filtersDone: true });
    },

    // The budget and the filters go back to their defaults; the style and the risk level stay.
    async 'trading-reset-filters'(ctx) {
      await savePrefs(ctx, Object.fromEntries(FILTERS.map(({ field }) => [field, TRADING_DEFAULTS[field]])), { filtersDone: true });
    },
  },

  inputs: {
    ...TRADE_INPUTS,

    // Only the list is replaced, so the search box keeps the focus while typing.
    'trading-search'(ctx, value) {
      ctx.state.tradingSearch = value;
      if (Array.isArray(ctx.data?.rows)) ctx.patch('#opps-list', listOf(ctx.data, ctx.state), true);
    },
    'trading-sort'(ctx, value) {
      if (!SORTS.some(([key]) => key === value)) return undefined;
      ctx.state.tradingSort = value;
      return ctx.reload();
    },
    'trading-watched'(ctx, value) {
      ctx.state.watchedOnly = value === true;
      return ctx.reload();
    },
    async 'trading-risk'(ctx, value) {
      if (!RISK_TOLERANCES.includes(value)) return;
      await savePrefs(ctx, { riskTolerance: value });
    },
    // A filter is only kept as typed: nothing is stored until it is applied.
    ...Object.fromEntries(FILTERS.map(({ input, field }) => [input, (ctx, value) => {
      ctx.state.filterDraft = { ...ctx.state.filterDraft, [field]: value };
    }])),
  },

  // A smoke run searches for the first pick and clears the search again, then takes the recommended trade
  // through its steps (components/trading/smoke.js). Nothing is done in a locked
  // app or without the latest prices. A profile that holds those is a seeded one, which lists flips.
  async smoke(getContext) {
    const { data } = getContext();
    if ((data?.noPrices ?? null) !== null) {
      if (getContext().seen?.(SMOKE_REASON_SIGHT) !== true) smokeFailed('the page does not say why there are no prices');
      if (getContext().seen?.(SMOKE_TRADING_SIGHTS.row) === true) smokeFailed('flips are listed without prices');
      return;
    }
    const first = rowsOfData(data)[0];
    if (first === undefined) {
      if (Number.isFinite(data?.prices?.fetchedAt)) smokeFailed(`no flip is listed (5-minute averages: ${averagesState(data)})`);
      return;
    }
    view.inputs['trading-search'](getContext(), first.name);
    if (getContext().seen?.(SMOKE_TRADING_SIGHTS.row) !== true) smokeFailed(`"${first.name}" is not found by its name`);
    view.inputs['trading-search'](getContext(), '');
    if (data.best !== undefined) await smokeAssistant(getContext, smokeFailed);
  },
};

export default view;
