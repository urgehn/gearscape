// My trades: everything that was bought and sold in the Grand Exchange, as PvMCore saw it through RuneLite, and what it earned. What was
// earned, what is only on paper and what is tied up are each kept apart; then the trades under way, every item, and every purchase and
// sale. Nobody fills in anything here. What was written down by hand in an earlier version is still among them, marked as that. What
// was traded outside the main game stands under them, in no sum (elsewhere.js), and is all there is for a character without prices.
import { formatNumber, momentWords } from '../../../shared/format.js';
import { html } from '../../html.js';
import { emptyState } from '../emptyState.js';
import { itemIcon } from '../itemIcon.js';
import { costUnknown, dealsNow, eachGp } from './deals.js';
import { eachRecord, elsewhereTrades, originOf, sayWhere } from './elsewhere.js';
import { button, exact, gp, percent, problem, signed, stat, toneOf } from './parts.js';

// null: not known, which is not nothing.
const profitStat = (label, value, sub) => (value === null ? stat(label, 'Unknown', sub) : stat(label, signed(value), sub, toneOf(value)));

// `found`: what the last search for any item found, null before one.
export const foundItems = (found, typed) => {
  if (found === null || found === undefined) return '';
  if (found.length === 0) return html`<p class="getrade-hint">No item has "${typed}" in its name.</p>`;
  return html`<ul class="getrade-found">${found.map((item) => html`<li><button type="button" class="btn getrade-found-item" id="trading-found-${item.id}" data-action="trading-pick" data-item="${item.id}">${itemIcon({ name: item.name, image: item.icon })}${item.name}</button></li>`)}</ul>`;
};

const anyItem = (state) => html`<section class="card getrade-any"><h2 class="card-title">Look up an item</h2><p class="getrade-hint">See whether any item is a good trade right now.</p><input type="search" class="input-full" id="trading-any" data-input="trading-any" placeholder="Search all items by name" aria-label="Search all items by name" autocomplete="off" spellcheck="false" value="${state.anyItem ?? ''}"><div id="trading-found">${foundItems(state.anyFound, state.anyItem)}</div></section>`;

function totals({ realized, tiedUp, paper, unpriced, soldUnknown }) {
  const left = unpriced === 0 ? 'Not earned until it is sold' : `${unpriced === 1 ? 'One item has' : `${formatNumber(unpriced)} items have`} no current price and is not in it`;
  return html`<h2 class="section-title getrade-heading">Profit you have made, after tax</h2><div class="stats-grid">${[
    profitStat('Today', realized.today, 'From what you sold today'),
    profitStat('Last 7 days', realized.week, 'From what you sold'),
    profitStat('Last 30 days', realized.month, 'From what you sold'),
    profitStat('Since the start', realized.all, 'All sales with a known cost'),
  ]}</div><div class="stats-grid">${[
    stat('Still in items', exact(tiedUp), 'What you paid for what you have left'),
    profitStat('If you sold it now', paper, left),
  ]}</div>${soldUnknown > 0 ? html`<p class="getrade-estimates">${formatNumber(soldUnknown)} sold items are not in the profit, because PvMCore did not see what they cost. You can add a price in Bank.</p>` : ''}`;
}

const nameCell = ({ name, icon }, said = '') => html`<td><span class="getrade-item">${itemIcon({ name, image: icon })}<span class="getrade-name">${name}</span></span> ${said}</td>`;
const table = (id, head, rows) => html`<div class="getrade-table" data-sideways><table class="data-table" id="${id}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
const showAll = (shown, count, list) => (count > shown ? html`<div class="getrade-more">Showing ${formatNumber(shown)} of ${formatNumber(count)}. ${button('trades-all', 'Show all', { id: `trades-all-${list}`, small: true, data: { list } })}</div>` : '');

function itemRow(deal) {
  const { bought, sold, held, gone, average, now, paper, realized, soldUnknown } = deal;
  const change = held === 0 || now === null ? null : (now.sell - average) / average;
  const price = held === 0 ? '' : now === null ? 'Unknown' : html`${gp(now.sell)} <span class="getrade-units${toneOf(change)}">${change > 0 ? '+' : ''}${percent(change)}</span>`;
  const earned = realized === null ? (soldUnknown > 0 ? costUnknown(soldUnknown) : '') : signed(realized);
  const used = gone > 0 ? html` <span class="getrade-units" title="They are neither in your bank nor sold. They count as neither profit nor loss">${formatNumber(gone)} used</span>` : '';
  return html`<tr>${nameCell(deal)}<td class="num">${formatNumber(bought)}</td><td class="num">${formatNumber(sold)}</td><td class="num">${formatNumber(held)}${used}</td><td class="num">${held === 0 ? '' : eachGp(average)}</td><td class="num">${price}</td><td class="num${paper === null ? '' : toneOf(paper)}">${held === 0 || paper === null ? '' : signed(paper)}</td><td class="num${realized === null ? '' : toneOf(realized)}">${earned}</td></tr>`;
}

const itemsTable = ({ deals, dealCount }) => {
  const seen = deals.filter(({ lastAt }) => lastAt !== null);
  return seen.length === 0 ? '' : html`<h2 class="section-title getrade-heading" id="trades-items-title" tabindex="-1">Item by item</h2>${table(
    'trades-items',
    html`<th>Item</th><th class="num">Bought</th><th class="num">Sold</th><th class="num">You have</th><th class="num" title="What one of those you have cost you on average">Paid each</th><th class="num" title="What one could be sold for now, and how far that is from what you paid">Price now</th><th class="num" title="If you sold what you have at that price, after tax. Not earned until it is sold">If sold now</th><th class="num" title="From what you sold, after tax">Profit</th>`,
    seen.map(itemRow),
  )}${showAll(deals.length, dealCount, 'items')}`;
};

const dayWords = ({ at, day }) => (at === null ? day ?? 'Unknown' : momentWords(at));

// isFirst: whether it is the first row of its record.
function logRow(row, state, marketView, isFirst) {
  const { side, quantity, price, total, tax, earned, earnedOn, open, isOut, isTwin } = row;
  const isSale = side === 'sell';
  let profit = '';
  if (isOut) profit = 'Left out';
  else if (isSale) profit = earned === null ? costUnknown(quantity) : html`${signed(earned)}${earnedOn < quantity ? html` <span class="getrade-units">on ${formatNumber(earnedOn)} of them</span>` : ''}`;
  const amount = open === null ? formatNumber(quantity) : html`${formatNumber(quantity)} <span class="getrade-units">of ${formatNumber(open)} so far</span>`;
  const twin = isTwin ? html`<span class="getrade-hint">Looks like the one before it. If it is there twice, leave it out in Bank.</span>` : '';
  return html`<tr id="trade-row-${row.id}" tabindex="-1"><td>${dayWords(row)}</td>${nameCell(row, html`${originOf(row, state, isFirst)}${twin}${isFirst ? sayWhere(row, marketView, state) : ''}`)}<td>${isSale ? 'Sold' : 'Bought'}</td><td class="num">${amount}</td><td class="num">${eachGp(price)}</td><td class="num">${exact(total)}</td><td class="num">${isSale && tax > 0 ? exact(tax) : ''}</td><td class="num${earned === null || isOut ? '' : toneOf(earned)}">${profit}</td></tr>`;
}

function logTable({ log, logCount, itemId, items, marketView }, state) {
  if (items.length === 0) return '';
  const options = items.toSorted((a, b) => a.name.localeCompare(b.name)).map((item) => html`<option value="${item.itemId}"${item.itemId === itemId ? html` selected` : ''}>${item.name}</option>`);
  const choice = html`<label class="getrade-choice">Item <select class="input-full input-inline" id="trades-item" data-input="trades-item"><option value="">All items</option>${options}</select></label>`;
  return html`<div class="getrade-best-top"><h2 class="section-title getrade-heading" id="trades-rest" tabindex="-1">All purchases and sales</h2>${choice}</div>${table(
    'trades-log',
    html`<th>When</th><th>Item</th><th></th><th class="num">How many</th><th class="num" title="What was really paid for one. An offer that was filled at several prices has their average">Price each</th><th class="num">In all</th><th class="num">Tax</th><th class="num" title="After tax">Profit</th>`,
    eachRecord(log, (row, isFirst) => logRow(row, state, marketView, isFirst)),
  )}${showAll(log.length, logCount, 'log')}`;
}

const HOW = 'PvMCore reads your Grand Exchange slots through RuneLite and fills this in by itself. It sees what happens while both are open, and what still stands in a slot when they are opened again. An offer you collected on mobile or while PvMCore was closed is not here.';

// trades: what geTrading.trades() answered. state: { now, accountId, anyItem?, anyFound?, tradeProblem?, askDelete? }.
export function myTrades(trades, state) {
  if (!Array.isArray(trades?.deals)) return emptyState('Your trades could not be read', 'The file with your trades is there but could not be opened just now. Nothing is lost. PvMCore tries again by itself.');
  const outside = elsewhereTrades(trades, state);
  if (trades.statistics === null) return html`${problem(state.tradeProblem)}${outside}`;
  if (trades.deals.length === 0) return html`${problem(state.tradeProblem)}${emptyState('No trades yet', 'Buy or sell something in the Grand Exchange with RuneLite open, and it shows up here by itself.')}${anyItem(state)}${outside}`;
  return html`${problem(state.tradeProblem)}${totals(trades.statistics)}${dealsNow(trades.following)}${itemsTable(trades)}${logTable(trades, state)}${outside}${anyItem(state)}<p class="getrade-estimates">${HOW}</p>`;
}
