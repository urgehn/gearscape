// What was bought and sold where no profit is counted: on Hardcore Worlds, where nobody knows, and for a character without prices
// all of it. PvMCore has the prices and the tax of the main game alone, so of these it says what was bought and sold and for how
// much, and never what came of it.
import { formatNumber, momentWords } from '../../../shared/format.js';
import { html } from '../../html.js';
import { itemIcon } from '../itemIcon.js';
import { recordMarket } from '../market/question.js';
import { MARKET_NAMES } from '../market/words.js';
import { eachGp } from './deals.js';
import { button, exact } from './parts.js';

const UNKNOWN = "PvMCore doesn't know where";
const whereText = (market) => (Object.hasOwn(MARKET_NAMES, market) ? MARKET_NAMES[market] : UNKNOWN);

// Where a record was, by the word of the player: the buttons that say it of one whose market nobody knows, or that take back what was said.
// marketView: of the answer of geTrading.trades(). → markup, '' where there is nothing to say.
export const sayWhere = ({ recordId, wordId, market = 'main', name }, marketView, { accountId = null }) =>
  recordMarket(marketView, { id: wordId ?? recordId, market, isSaid: wordId !== null, about: name, accountId });

// Where a record comes from, wherever that is not the Grand Exchange itself, with the way to delete what was written down by hand: all of
// one trade at once, by the first row of it.
export function originOf(row, state, isFirst) {
  if (row.source === 'bank') return html`<span class="getrade-hint">You added it in Bank</span>`;
  if (row.source !== 'written') return '';
  const said = html`<span class="getrade-hint">You wrote it down</span>`;
  if (!isFirst) return said;
  if (state.askDelete !== row.id) return html`${said} ${button('trade-delete-ask', 'Delete', { id: `trade-delete-${row.id}`, small: true, data: { row: row.id }, about: row.name })}`;
  return html`<span class="getrade-hint">Delete all you wrote down in this trade? It cannot be undone.</span> ${button('trade-delete', 'Delete it', { small: true, danger: true, data: { trade: row.recordId } })} ${button('trade-delete-keep', 'Keep it', { small: true })}`;
}

// Each row with whether it is the first of its record: what was written down of one trade has one market, and is asked about once.
export function eachRecord(rows, draw) {
  const seen = new Set();
  return rows.map((row) => {
    const isFirst = !seen.has(row.recordId);
    seen.add(row.recordId);
    return draw(row, isFirst);
  });
}

function rowOf(row, state, marketView, isFirst) {
  const { at, day, side, quantity, price, total, market } = row;
  return html`<tr><td>${at === null ? day ?? 'Unknown' : momentWords(at)}</td><td><span class="getrade-item">${itemIcon({ name: row.name, image: row.icon })}<span class="getrade-name">${row.name}</span></span> ${originOf(row, state, isFirst)}</td><td>${whereText(market)} ${isFirst ? sayWhere(row, marketView, state) : ''}</td><td>${side === 'sell' ? 'Sold' : 'Bought'}</td><td class="num">${formatNumber(quantity)}</td><td class="num">${eachGp(price)}</td><td class="num">${exact(total)}</td></tr>`;
}

// trades: what geTrading.trades() answered. The heading over the list is where the keyboard goes on where the page has no tabs.
// → markup, '' for a main without such records.
export function elsewhereTrades({ elsewhere, elsewhereCount, noPrices, marketView }, state) {
  const isAll = noPrices !== null;
  if (!isAll && elsewhere.length === 0) return '';
  const title = isAll ? 'Your trades' : 'Trades outside the main game';
  const text = isAll ? 'PvMCore still sees what you buy and sell, and counts no profit on it here.' : "These aren't counted in your profit.";
  const rows = eachRecord(elsewhere, (row, isFirst) => rowOf(row, state, marketView, isFirst));
  const list = rows.length === 0 ? '' : html`<div class="getrade-table" data-sideways><table class="data-table" id="trades-elsewhere"><thead><tr><th>When</th><th>Item</th><th>Where</th><th></th><th class="num">How many</th><th class="num">Price each</th><th class="num" title="Before tax">In all</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  const rest = elsewhereCount > elsewhere.length ? html`<div class="getrade-more">Showing ${formatNumber(elsewhere.length)} of ${formatNumber(elsewhereCount)}. ${button('trades-all', 'Show all', { id: 'trades-all-elsewhere', small: true, data: { list: 'elsewhere' } })}</div>` : '';
  return html`<h2 class="section-title getrade-heading" id="getrade-mine" tabindex="-1">${title}</h2><p class="getrade-estimates">${text}</p>${list}${rest}`;
}
