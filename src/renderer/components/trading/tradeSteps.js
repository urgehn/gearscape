// The page of one recorded trade, in three steps: buy, sell, result. The next thing to do stands on top.
// The player trades in the game and writes down here what really happened, in as many goes as it took; the
// break-even price and the profit come from that and from nothing else. A trade without figures (elsewhere.js) has the same three
// steps, with what was written down and neither a price to ask for nor a profit.
import { formatNumber, momentWords } from '../../../shared/format.js';
import { netSell } from '../../../shared/ge.js';
import { parseAmount } from '../../../shared/trading/amount.js';
import { html } from '../../html.js';
import { itemIcon } from '../itemIcon.js';
import { amountsOf, sayWhere, whyNoProfit } from './elsewhere.js';
import { button, exact, field, gp, percent, problem, stat, toneOf } from './parts.js';

const STEPS = ['Buy', 'Sell', 'Result'];
const OWN_PRICE = 'What you really paid. The game often gives you a better price than you offered.';
const OWN_SALE = 'What you really got, before tax. GearScape takes the tax off.';
const OWN_SALE_BARE = 'What you really got, before tax.';

const isOpen = (trade) => trade.status === 'open';
const planned = (trade) => trade.plan?.quantity ?? 0;
const left = (trade) => Math.max(0, planned(trade) - amountsOf(trade).bought);

// 1: still to buy. 2: there is something to sell, and the plan is bought or selling has begun. 3: finished.
function stepOf(trade) {
  if (!isOpen(trade)) return 3;
  const { bought, sold } = amountsOf(trade);
  return bought > 0 && (left(trade) === 0 || sold > 0) ? 2 : 1;
}

// What to ask for what is held: the price of now, but no less than the price that breaks even. null where neither is known.
function sellPrice(trade) {
  if (trade.figures === null) return null;
  const { breakEven } = trade.figures;
  const market = trade.now?.sell ?? trade.plan?.sell ?? null;
  return market === null ? breakEven : Math.max(market, breakEven ?? 0);
}

// What a form holds before the player types: the rest of the plan, or all that is held.
function suggested(trade, side) {
  if (side === 'buy') return { quantity: left(trade) || '', price: trade.plan?.buy ?? '' };
  return { quantity: amountsOf(trade).held || '', price: sellPrice(trade) ?? '' };
}

// What the fields of a side hold. drafts: { [trade id]: { buy?, sell? } }, each side { quantity?, price?,
// shownPrice? }: what was typed, and the price that stood beside it then. A quantity that was not typed is
// always that of now.
export function typedOf(trade, side, drafts) {
  const { shownPrice, ...typed } = drafts?.[trade.id]?.[side] ?? {};
  const now = suggested(trade, side);
  return { ...now, price: shownPrice ?? now.price, ...typed };
}

// What is to be recorded: → { quantity, price } | { error: code }
export function fillOf(trade, side, draft) {
  const typed = typedOf(trade, side, draft);
  const quantity = parseAmount(typed.quantity);
  const price = parseAmount(typed.price);
  if (!(quantity >= 1)) return { error: 'bad-quantity' };
  return price >= 1 ? { quantity, price } : { error: 'bad-price' };
}

// The amounts as they are read, before they are written down: "1.2k" and "101.355" could be meant otherwise.
export function readBack(trade, side, draft) {
  const { error, quantity, price } = fillOf(trade, side, draft);
  return error === undefined ? html`${formatNumber(quantity)} at ${gp(price)} each is ${gp(quantity * price)}.` : '';
}

function saleHint(trade, buying) {
  if (buying) return OWN_PRICE;
  return trade.figures === null ? OWN_SALE_BARE : OWN_SALE;
}

function form(trade, side, state, primary) {
  const typed = typedOf(trade, side, state.fillDrafts);
  const buying = side === 'buy';
  return html`<div class="getrade-form" role="group" aria-label="${buying ? 'Record a buy' : 'Record a sale'}">${[
    field({ id: `trade-${side}-quantity`, label: buying ? 'How many you bought' : 'How many you sold', value: typed.quantity, enter: 'trade-record' }),
    field({ id: `trade-${side}-price`, label: 'Price of one (gp)', value: typed.price, enter: 'trade-record' }),
  ]}${button('trade-record', buying ? 'I bought these' : 'I sold these', { id: `trade-record-${side}`, primary, data: { side } })}<p class="getrade-hint getrade-read" id="trade-${side}-read">${readBack(trade, side, state.fillDrafts)}</p><p class="getrade-hint">${saleHint(trade, buying)}</p></div>`;
}

const track = (step) => html`<p class="getrade-step-word">Step ${step} of 3</p><ol class="getrade-track">${STEPS.map((name, i) => html`<li class="getrade-step${i + 1 < step ? ' is-past' : ''}"${i + 1 === step ? html` aria-current="step"` : ''}>${name}</li>`)}</ol>`;

function buyWords(trade) {
  const { bought } = amountsOf(trade);
  if (trade.plan === null) return bought === 0 ? html`Buy <strong>${trade.name}</strong> in the game, then write down what you got.` : html`You have ${formatNumber(bought)}. Buy more, or go on to sell them.`;
  const offer = html`<strong>${formatNumber(left(trade))}</strong> ${trade.name} at <strong>${gp(trade.plan.buy)}</strong> or less each`;
  return bought === 0 ? html`In the game, put in a buy offer for ${offer}. When some of it or all of it is bought, write it down here.` : html`You have ${formatNumber(bought)} of ${formatNumber(planned(trade))}. Keep the offer up for ${offer}, or sell what you have.`;
}

function sellWords(trade) {
  const { held, breakEven } = amountsOf(trade);
  if (held === 0) return html`Everything you bought is sold. Finish the trade, or write down more.`;
  const price = sellPrice(trade);
  if (price === null) return html`You have <strong>${formatNumber(held)}</strong>. Sell them in the game, then write down what you got.`;
  return html`In the game, put in a sell offer for <strong>${formatNumber(held)}</strong> ${trade.name} at <strong>${gp(price)}</strong> each. Below ${gp(breakEven)} you lose money.`;
}

// What the market does to the player's own trade: nothing is said of a price that is not known.
function marketNote(trade) {
  if (trade.figures === null) return '';
  const { held, breakEven, heldCost } = trade.figures;
  if (held === 0) return '';
  if (trade.now === null) return html`<div class="note-box" role="status"><strong>There is no current price for it.</strong> The price above is ${trade.plan === null ? 'the one that gets your money back' : 'from the plan you started with, or the one that gets your money back'}.</div>`;
  if (trade.now.sell >= breakEven) return '';
  const loss = heldCost - held * netSell(trade.now.sell, trade);
  return html`<div class="note-box getrade-verdict" role="status"><strong>It sells for about ${gp(trade.now.sell)} now, below your break-even price.</strong> Selling all of it at that price would lose about ${gp(loss)}. You can wait for a better price, which may not come.</div>`;
}

function heldFigures(trade) {
  if (trade.figures === null) return '';
  const { held, heldCost, breakEven } = trade.figures;
  if (held === 0) return '';
  const price = sellPrice(trade);
  const profit = held * netSell(price, trade) - heldCost;
  return html`<div class="stats-grid">${[
    stat('Break-even price', gp(breakEven), trade.exempt ? 'Below it you lose money. No tax on this item' : 'Below it you lose money, tax counted in'),
    stat('Average cost', gp(Math.round(heldCost / held)), `${gp(heldCost)} for the ${formatNumber(held)} you hold`),
    stat('Sell price to try', gp(price), trade.now === null ? 'No current price to go by' : `It sells for about ${gp(trade.now.sell)} now`, ' gold'),
    stat('If you sell all of it at that price', exact(profit), 'After tax. Not earned until it is sold', toneOf(profit)),
  ]}</div>`;
}

// The amounts alone, in the words of the result.
function bareResult(trade) {
  const { bought, sold, kept, spent, received } = amountsOf(trade);
  const sale = sold === 0 ? '' : html` Sold ${formatNumber(sold)} for ${gp(received)} before tax.`;
  const rest = kept === 0 ? '' : html`<p>You kept ${formatNumber(kept)}.</p>`;
  return html`<p class="getrade-action">Bought ${formatNumber(bought)} for ${gp(spent)}.${sale}</p>${rest}`;
}

function result(trade) {
  if (trade.status === 'cancelled') return html`<p class="getrade-action">Nothing was bought, so this trade is not counted.</p>`;
  if (trade.figures === null) return bareResult(trade);
  const { realized, roi, bought, sold, kept, keptCost, spent, received, taxPaid } = trade.figures;
  const rest = kept === 0 ? '' : html`<p>You kept ${formatNumber(kept)}, which cost ${gp(keptCost)}. They count as neither profit nor loss.</p>`;
  let words = 'You came out even.';
  if (realized > 0) words = html`You earned <strong>${gp(realized)}</strong> after tax.`;
  if (realized < 0) words = html`You lost <strong>${gp(-realized)}</strong> after tax.`;
  const outcome = sold === 0 ? '' : html`<p class="getrade-action${toneOf(realized)}">${words}</p><div class="stats-grid">${[
    stat('Return', roi === null ? 'Unknown' : percent(roi), 'Of what the sold items cost'),
    stat('Bought', formatNumber(bought), `for ${gp(spent)}`),
    stat('Sold', formatNumber(sold), `for ${gp(received)} after tax`),
    stat('Tax paid', gp(taxPaid), 'Taken by the Grand Exchange'),
  ]}</div>`;
  return html`${outcome}${rest}`;
}

// Every buy and sale as it was written down, the latest first, each with a way to take it back.
function records(trade) {
  const profits = new Map((trade.figures?.sales ?? []).map((sale) => [sale.id, sale.profit]));
  const lines = [...trade.buys.map((fill) => ({ fill, word: 'Bought' })), ...trade.sells.map((fill) => ({ fill, word: 'Sold' }))].toSorted((a, b) => b.fill.at - a.fill.at || b.fill.seq - a.fill.seq);
  if (lines.length === 0) return '';
  return html`<section class="card"><h3 class="card-title">What you wrote down</h3><ul class="getrade-records">${lines.map(({ fill, word }) => {
    const profit = profits.get(fill.id);
    const back = isOpen(trade) ? button('trade-take-back', 'Take back', { id: `trade-back-${fill.id}`, small: true, data: { fill: fill.id } }) : '';
    return html`<li class="getrade-record"><span>${word} ${formatNumber(fill.quantity)} at ${gp(fill.price)}</span><span class="getrade-hint">${momentWords(fill.at)}</span>${profit === undefined ? '' : html`<span class="getrade-record-profit${toneOf(profit)}">${gp(profit)}</span>`}${back}</li>`;
  })}</ul></section>`;
}

function foot(trade, state) {
  if (state.askDelete === trade.id) {
    return html`<div class="note-box getrade-verdict" role="alert"><strong>Delete this trade and all you wrote down in it?</strong> This cannot be undone.<div class="getrade-buttons">${button('trade-delete', 'Delete it', { danger: true })}${button('trade-delete-keep', 'Keep it')}</div></div>`;
  }
  const { bought, held } = amountsOf(trade);
  let finish = 'Finish trade';
  if (held > 0) finish = `I kept the rest (${formatNumber(held)})`;
  if (bought === 0) finish = 'Cancel trade';
  const main = isOpen(trade) ? button('trade-finish', finish, { primary: bought > 0 && held === 0 }) : button('trade-reopen', 'Open it again');
  return html`<div class="getrade-buttons">${main}${isOpen(trade) && bought === 0 ? '' : button('trade-delete-ask', 'Delete')}</div>`;
}

// trade: as geTrading.trades() gives one, with its figures and the price of now. marketView: of the same answer.
export function tradePage(trade, state, marketView) {
  const step = stepOf(trade);
  const { held, bought } = amountsOf(trade);
  let body = step === 3 ? result(trade) : '';
  if (step === 1) body = html`<p class="getrade-action">${buyWords(trade)}</p>${form(trade, 'buy', state, true)}`;
  if (step === 2) body = html`<p class="getrade-action">${sellWords(trade)}</p>${marketNote(trade)}${held > 0 ? form(trade, 'sell', state, true) : ''}`;
  // The other side stays in reach: some players sell before the whole plan is bought, or buy more.
  let other = '';
  if (step === 1 && bought > 0) other = html`<section class="card"><h3 class="card-title">Sold some already?</h3>${marketNote(trade)}${form(trade, 'sell', state, false)}</section>`;
  if (step === 2) other = html`<section class="card"><h3 class="card-title">Bought more?</h3>${form(trade, 'buy', state, false)}</section>`;
  return html`<section class="card getrade-trade"><div class="getrade-best-item">${itemIcon({ name: trade.name, image: trade.icon })}<h2 class="getrade-best-name" id="getrade-page" tabindex="-1">${trade.name}</h2></div>${whyNoProfit(trade)}${sayWhere(trade, marketView, state)}${track(step)}${problem(state.tradeProblem)}${body}${step < 3 ? heldFigures(trade) : ''}${foot(trade, state)}</section>${other}${records(trade)}`;
}
