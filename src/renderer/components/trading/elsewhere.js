// The recorded trades that no profit is counted on: those on Hardcore Worlds, those of which nobody knows where they were, and
// for a character without prices every one. GearScape has the prices and the tax of the main game alone, so of these it says what
// was bought and sold and for how much, and never what came of it.
import { formatAge, formatNumber } from '../../../shared/format.js';
import { html } from '../../html.js';
import { itemIcon } from '../itemIcon.js';
import { recordMarket } from '../market/question.js';
import { MARKET_NAMES } from '../market/words.js';
import { button, gp } from './parts.js';

const UNKNOWN = "GearScape doesn't know where";
const whereText = (market) => (Object.hasOwn(MARKET_NAMES, market) ? MARKET_NAMES[market] : UNKNOWN);

const NO_PROFIT = Object.freeze({
  main: 'Main game. Its profit is back once GearScape has prices for this character.',
  hardcore: 'Hardcore Worlds. GearScape counts no profit on this trade.',
  unknown: `${UNKNOWN} this was, so it counts no profit on it.`,
});
// Why the page of such a trade has no profit. '' for one that has its figures.
export const whyNoProfit = ({ figures, market }) => (figures === null ? html`<p class="getrade-hint">${NO_PROFIT[market] ?? NO_PROFIT.unknown}</p>` : '');

// Where a trade was, by the word of the player: the buttons that say it of one whose market nobody knows, or that take back what was said. The row of
// the lists and the page of the trade have it. marketView: of the answer of geTrading.trades(). → markup, '' where there is nothing to say.
export const sayWhere = (trade, marketView, { accountId = null }) =>
  recordMarket(marketView, { id: trade.id, market: trade.market, isSaid: trade.wordId !== null, about: trade.name, accountId });

const sumOf = (fills, amount) => fills.reduce((sum, fill) => sum + amount(fill), 0);

// How many were bought, sold, held and kept, and what was paid: the figures of a trade that has some, else added up from what
// was written down. received is then what the buyers paid, since nobody here knows the tax.
export function amountsOf(trade) {
  if (trade.figures !== null) return trade.figures;
  const [bought, sold] = [trade.buys, trade.sells].map((fills) => sumOf(fills, ({ quantity }) => quantity));
  const [spent, received] = [trade.buys, trade.sells].map((fills) => sumOf(fills, ({ quantity, price }) => quantity * price));
  const isOpen = trade.status === 'open';
  return { bought, sold, held: isOpen ? bought - sold : 0, kept: isOpen ? 0 : bought - sold, spent, received };
}

const openButton = (trade, label) => button('trade-open', label, { id: `trade-open-${trade.id}`, small: true, data: { trade: trade.id }, about: trade.name });
const forText = (count, amount) => (count === 0 ? 'None yet' : `${formatNumber(count)} for ${gp(amount)}`);

// rest: whether the rest of the list begins here, after "Show all".
function rowOf(trade, state, marketView, rest) {
  const { bought, sold, spent, received } = amountsOf(trade);
  const isOpen = trade.status === 'open';
  const row = rest ? html`<tr id="trades-rest" tabindex="-1">` : html`<tr>`;
  const amounts = trade.status === 'cancelled'
    ? html`<td class="num" colspan="2">Cancelled, nothing bought</td>`
    : html`<td class="num">${forText(bought, spent)}</td><td class="num">${sold === 0 && !isOpen ? 'None' : forText(sold, received)}</td>`;
  let label = 'Look';
  if (isOpen) label = bought === 0 ? 'Write down a buy' : 'Go on';
  return html`${row}<td><span class="getrade-item">${itemIcon({ name: trade.name, image: trade.icon })}<span class="getrade-name">${trade.name}</span></span></td><td>${whereText(trade.market)} ${sayWhere(trade, marketView, state)}</td><td>${isOpen ? 'Open' : formatAge(trade.closedAt, state.now)}</td>${amounts}<td>${openButton(trade, label)}</td></tr>`;
}

// trades: what geTrading.trades() answered. title: the heading over the list, and text what is said under it. The heading is where
// the keyboard goes on where the page has no tabs. → markup, '' for a main without such trades.
export function elsewhereTrades({ elsewhere, elsewhereCount, noPrices, marketView }, state) {
  const isAll = noPrices !== null;
  if (!isAll && elsewhere.length === 0) return '';
  const title = isAll ? 'Your trades' : 'Trades outside the main game';
  const text = isAll ? 'You can still write down your trades here. GearScape counts no profit on them.' : "These aren't counted in your profit.";
  const rows = elsewhere.length === 0 ? '' : html`<div class="getrade-table" data-sideways><table class="data-table"><thead><tr><th>Item</th><th>Where</th><th>Finished</th><th class="num">Bought</th><th class="num" title="Before tax">Sold</th><th></th></tr></thead><tbody>${elsewhere.map((trade, i) => rowOf(trade, state, marketView, i === state.elsewhereFrom))}</tbody></table></div>`;
  const finished = elsewhere.filter(({ status }) => status !== 'open').length;
  const more = elsewhereCount - elsewhere.length;
  const rest = more > 0 ? html`<div class="getrade-more">Showing the last ${formatNumber(finished)} of ${formatNumber(finished + more)}. ${button('trades-all', 'Show all', { id: 'elsewhere-all', small: true, data: { list: 'elsewhere' } })}</div>` : '';
  return html`<h2 class="section-title getrade-heading" id="getrade-mine" tabindex="-1">${title}</h2><p class="getrade-estimates">${text}</p>${rows}${rest}`;
}
