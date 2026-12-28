// The recorded trades: what was earned, what is only on paper, what is tied up, each kept apart; then the
// open trades, the finished ones and every item traded. All of it comes from what the player wrote down. The trades outside the
// main game stand under them, in no sum (elsewhere.js), and are all there is for a character without prices.
import { formatAge, formatNumber } from '../../../shared/format.js';
import { html } from '../../html.js';
import { emptyState } from '../emptyState.js';
import { itemIcon } from '../itemIcon.js';
import { elsewhereTrades, sayWhere } from './elsewhere.js';
import { button, exact, gp, percent, problem, signed, stat, toneOf } from './parts.js';

const profitStat = (label, value, sub) => stat(label, signed(value), sub, toneOf(value));

// `found`: what the last search for any item found, null before one.
export const foundItems = (found, typed) => {
  if (found === null || found === undefined) return '';
  if (found.length === 0) return html`<p class="getrade-hint">No item has "${typed}" in its name.</p>`;
  return html`<ul class="getrade-found">${found.map((item) => html`<li><button type="button" class="btn getrade-found-item" id="trading-found-${item.id}" data-action="trading-pick" data-item="${item.id}">${itemIcon({ name: item.name, image: item.icon })}${item.name}</button></li>`)}</ul>`;
};

const ANY_ITEM = ['Trading something else?', 'Look up any item, see whether it is a good trade, and record it.'];
const ANY_ITEM_BARE = ['Write down a trade', 'Look up the item you trade.'];
const anyItem = (state, [title, text] = ANY_ITEM) => html`<section class="card getrade-any"><h2 class="card-title">${title}</h2><p class="getrade-hint">${text}</p><input type="search" class="input-full" id="trading-any" data-input="trading-any" placeholder="Search all items by name" aria-label="Search all items by name" autocomplete="off" spellcheck="false" value="${state.anyItem ?? ''}"><div id="trading-found">${foundItems(state.anyFound, state.anyItem)}</div></section>`;

// isAll: whether these are all the trades that were written down.
function totals({ realized, completed, open, winRate, averageProfit, spentAll, tiedUp, unrealized, unpriced }, isAll) {
  const paper = unrealized === null
    ? stat('On paper', 'Unknown', `${unpriced === 1 ? 'One open trade has' : `${formatNumber(unpriced)} open trades have`} no current price`)
    : profitStat('On paper', unrealized, 'Not earned until it is sold');
  return html`<h2 class="section-title getrade-heading">Profit you have made, after tax</h2><div class="stats-grid">${[
    profitStat('Today', realized.today, 'From what you sold today'),
    profitStat('Last 7 days', realized.week, 'From what you sold'),
    profitStat('Last 30 days', realized.month, 'From what you sold'),
    profitStat('Since the start', realized.all, isAll ? 'All you have recorded' : 'In the main game'),
  ]}</div><div class="stats-grid">${[
    stat('Open trades', formatNumber(open), html`${exact(tiedUp)} tied up in them`),
    paper,
    stat('Finished trades', formatNumber(completed), 'Bought and sold, or closed'),
    stat('Win rate', winRate === null ? 'None yet' : `${Math.round(winRate * 100)}%`, 'Finished trades with a profit'),
    averageProfit === null ? stat('Average per trade', 'None yet', 'Of the finished trades') : profitStat('Average per trade', averageProfit, 'Of the finished trades'),
    stat('Money used in all', exact(spentAll), 'Every buy added up'),
  ]}</div>`;
}

// said: what the player can say of where the trade was.
const nameCell = (trade, said = '') => html`<td><span class="getrade-item">${itemIcon({ name: trade.name, image: trade.icon })}<span class="getrade-name">${trade.name}</span></span> ${said}</td>`;
const openButton = (trade, label) => button('trade-open', label, { id: `trade-open-${trade.id}`, small: true, data: { trade: trade.id }, about: trade.name });

function openRow(trade, said) {
  const { held, breakEven, unrealized, bought } = trade.figures;
  const paper = unrealized === null ? 'Unknown' : signed(unrealized);
  return html`<tr>${nameCell(trade, said)}<td class="num">${formatNumber(held)}</td><td class="num">${breakEven === null ? '' : gp(breakEven)}</td><td class="num">${trade.now === null ? 'Unknown' : gp(trade.now.sell)}</td><td class="num${unrealized === null ? '' : toneOf(unrealized)}">${held === 0 ? '' : paper}</td><td>${openButton(trade, bought === 0 ? 'Write down a buy' : 'Go on')}</td></tr>`;
}

const table = (head, rows) => html`<div class="getrade-table" data-sideways><table class="data-table"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;

const openTrades = ({ open, marketView }, state) => (open.length === 0 ? '' : html`<h2 class="section-title getrade-heading">Open trades</h2>${table(
  html`<th>Item</th><th class="num">You hold</th><th class="num">Break-even price</th><th class="num">Sells for now</th><th class="num" title="What you hold, sold at the price of now, after tax">On paper</th><th></th>`,
  open.map((trade) => openRow(trade, sayWhere(trade, marketView, state))),
)}`);

// rest: whether the rest of the history begins here, after "Show all".
function finishedRow(trade, said, now, rest) {
  const { bought, sold, kept, realized, roi } = trade.figures;
  const row = rest ? html`<tr id="trades-rest" tabindex="-1">` : html`<tr>`;
  if (trade.status === 'cancelled') return html`${row}${nameCell(trade, said)}<td>${formatAge(trade.closedAt, now)}</td><td class="num" colspan="3">Cancelled, nothing bought</td><td>${openButton(trade, 'Look')}</td></tr>`;
  return html`${row}${nameCell(trade, said)}<td>${formatAge(trade.closedAt, now)}</td><td class="num">${formatNumber(bought)} / ${formatNumber(sold)}${kept > 0 ? ` (kept ${formatNumber(kept)})` : ''}</td><td class="num${toneOf(realized)}">${signed(realized)}</td><td class="num">${roi === null ? '' : percent(roi)}</td><td>${openButton(trade, 'Look')}</td></tr>`;
}

function finishedTrades({ finished, finishedCount, itemId, statistics, marketView }, state) {
  if (finishedCount === 0 && itemId === null) return '';
  const options = statistics.items.toSorted((a, b) => a.name.localeCompare(b.name)).map((item) => html`<option value="${item.itemId}"${item.itemId === itemId ? html` selected` : ''}>${item.name}</option>`);
  const choice = html`<label class="getrade-choice">Item <select class="input-full input-inline" id="trades-item" data-input="trades-item"><option value="">All items</option>${options}</select></label>`;
  const more = finishedCount > finished.length ? html`<div class="getrade-more">Showing the last ${formatNumber(finished.length)} of ${formatNumber(finishedCount)}. ${button('trades-all', 'Show all', { small: true })}</div>` : '';
  const rows = finishedCount === 0
    ? html`<p class="getrade-hint">None finished in this item yet.</p>`
    : table(html`<th>Item</th><th>Finished</th><th class="num">Bought / sold</th><th class="num">Profit</th><th class="num">Return</th><th></th>`, finished.map((trade, i) => finishedRow(trade, sayWhere(trade, marketView, state), state.now, i === state.tradesFrom)));
  return html`<div class="getrade-best-top"><h2 class="section-title getrade-heading">History</h2>${choice}</div>${rows}${more}`;
}

const itemRow = (item) => html`<tr>${nameCell(item)}<td class="num">${formatNumber(item.trades)}</td><td class="num">${item.completed === 0 ? '' : `${formatNumber(item.wins)} of ${formatNumber(item.completed)}`}</td><td class="num">${formatNumber(item.bought)} / ${formatNumber(item.sold)}</td><td class="num${toneOf(item.realized)}">${signed(item.realized)}</td></tr>`;
const ITEMS_SHOWN = 20;
function byItem(items) {
  if (items.length < 2) return '';
  const more = items.length > ITEMS_SHOWN ? html`<div class="getrade-more">Showing the ${ITEMS_SHOWN} that earned the most of ${formatNumber(items.length)}. Choose an item under History for the rest.</div>` : '';
  return html`<h2 class="section-title getrade-heading">Item by item</h2>${table(html`<th>Item</th><th class="num">Trades</th><th class="num">With a profit</th><th class="num">Bought / sold</th><th class="num">Profit</th>`, items.slice(0, ITEMS_SHOWN).map(itemRow))}${more}`;
}

// trades: what geTrading.trades() answered. state: { now, accountId, anyItem?, anyFound?, tradeProblem?, tradesFrom?, elsewhereFrom? }.
export function myTrades(trades, state) {
  if (!Array.isArray(trades?.open)) return emptyState('Your trades could not be read', 'The file with your trades is there but could not be opened just now. Nothing is lost. GearScape tries again by itself.');
  const outside = elsewhereTrades(trades, state);
  if (trades.statistics === null) return html`${problem(state.tradeProblem)}${outside}${anyItem(state, ANY_ITEM_BARE)}`;
  const none = trades.open.length === 0 && trades.finishedCount === 0 && trades.itemId === null;
  const isAll = trades.elsewhere.length === 0;
  if (none) return html`${problem(state.tradeProblem)}${emptyState(isAll ? 'No trades yet' : 'No trades in the main game yet', 'Start one from the best trade, or look up an item below. What you write down stays on this computer.')}${anyItem(state)}${outside}`;
  return html`${problem(state.tradeProblem)}${totals(trades.statistics, isAll)}${openTrades(trades, state)}${anyItem(state)}${finishedTrades(trades, state)}${byItem(trades.statistics.items)}${outside}<p class="getrade-estimates">Only what you wrote down is counted here. Market prices are used for "On paper" and "Sells for now" alone.</p>`;
}
