// The trades the player makes in the game, as PvMCore sees them in the slots of the Grand Exchange (shared/trading/deals.js): one card
// for each item, from the offer to buy it until what selling it earned. There is nothing to fill in and nothing to press.
import { formatNumber } from '../../../shared/format.js';
import { html } from '../../html.js';
import { itemIcon } from '../itemIcon.js';
import { gp, note, percent, signed, toneOf } from './parts.js';

const STEPS = ['Buy', 'Sell', 'Result'];
// More than these stand under My trades alone.
const CARDS = 6;

// The average of many fills is no whole number.
export const eachGp = (value) => `${value.toLocaleString('en-US', { maximumFractionDigits: value < 1000 ? 1 : 0 })} gp`;

const hasSold = ({ held, round }) => held === 0 && round !== null && round.sold > 0;
// 1: being bought. 2: there is something to sell. 3: all of it is sold.
function stepOf(deal) {
  if (deal.selling === null && deal.buying?.isRunning) return 1;
  if (deal.held > 0 || deal.selling?.isRunning) return 2;
  return hasSold(deal) ? 3 : 1;
}

function buyWords({ done, total, price, isRunning }) {
  if (isRunning) return html`Buying. <strong>${formatNumber(done)}</strong> of ${formatNumber(total)} bought at ${gp(price)} or less, <strong>${formatNumber(total - done)}</strong> left.`;
  return done === total ? html`All <strong>${formatNumber(total)}</strong> bought.` : html`Offer stopped. <strong>${formatNumber(done)}</strong> of ${formatNumber(total)} bought.`;
}
function sellWords({ done, total, price, isRunning }) {
  if (isRunning) return html`Selling. <strong>${formatNumber(done)}</strong> of ${formatNumber(total)} sold at ${gp(price)} or more, <strong>${formatNumber(total - done)}</strong> left.`;
  return done === total ? html`All <strong>${formatNumber(total)}</strong> sold.` : html`Sell offer stopped. <strong>${formatNumber(done)}</strong> of ${formatNumber(total)} sold.`;
}

// Where the trade stands, in a sentence or two.
function standing(deal) {
  const { buying, selling, held, round } = deal;
  const said = [buying === null ? '' : buyWords(buying), selling === null ? '' : sellWords(selling)].filter((words) => words !== '');
  if (said.length > 0) return said.map((words) => html`<p class="getrade-action">${words}</p>`);
  if (held > 0) return html`<p class="getrade-action">You have <strong>${formatNumber(held)}</strong> to sell.</p>`;
  return html`<p class="getrade-action">All sold. You bought ${formatNumber(round.bought)} and sold ${formatNumber(round.sold)}.</p>`;
}

// What a sale earned, or that nobody can say because what it cost was never seen.
export const costUnknown = (count) => html`<span title="PvMCore did not see what ${formatNumber(count)} of them cost">Cost not known</span>`;
function resultOf({ round }) {
  if (round === null || round.sold === 0) return '';
  if (round.earned === null) return fact('Result', costUnknown(round.soldUnknown));
  const words = round.earned < 0 ? 'Loss so far' : 'Profit so far';
  return { label: words, value: html`<span class="${toneOf(round.earned).trim()}">${signed(round.earned)}</span> after tax` };
}

const fact = (label, value) => ({ label, value });
function factsOf(deal) {
  const { held, average, breakEven, now, paper } = deal;
  const result = resultOf(deal);
  const change = now === null || average === null ? null : (now.sell - average) / average;
  return [
    ...(held > 0 ? [
      fact('You have', html`${formatNumber(held)}, paid ${eachGp(average)} each`),
      fact('Break-even', `${gp(breakEven)} each, tax counted in`),
      fact('Sells for now', now === null ? 'Unknown' : html`${gp(now.sell)} each <span class="${toneOf(change).trim()}">${change > 0 ? '+' : ''}${percent(change)}</span>`),
      fact('If sold now', paper === null ? 'Unknown' : html`<span class="${toneOf(paper).trim()}">${signed(paper)}</span> after tax`),
    ] : []),
    ...(result === '' ? [] : [held === 0 && deal.selling?.isRunning !== true ? { ...result, label: result.label.replace(' so far', '') } : result]),
  ];
}

const track = (step) => html`<p class="getrade-step-word">Step ${step} of 3</p><ol class="getrade-track">${STEPS.map((name, i) => html`<li class="getrade-step${i + 1 < step ? ' is-past' : ''}"${i + 1 === step ? html` aria-current="step"` : ''}>${name}</li>`)}</ol>`;

export const dealCard = (deal) => html`<article class="card getrade-other getrade-deal" id="trade-deal-${deal.itemId}"><div class="getrade-best-item">${itemIcon({ name: deal.name, image: deal.icon })}<h3 class="getrade-best-name">${deal.name}</h3></div>${track(stepOf(deal))}${standing(deal)}<dl class="getrade-facts">${factsOf(deal).map(({ label, value }) => html`<div class="getrade-fact"><dt>${label}</dt><dd>${value}</dd></div>`)}</dl></article>`;

// following: of the answer. → markup, '' where nothing is under way
export function dealsNow(following) {
  if (!Array.isArray(following) || following.length === 0) return '';
  const more = following.length - CARDS;
  return html`<section class="getrade-deals" aria-labelledby="getrade-deals-title"><h2 class="section-title getrade-heading" id="getrade-deals-title">Your trades right now</h2><p class="getrade-estimates">Seen in your Grand Exchange slots through RuneLite. Nothing to fill in.</p><div class="getrade-others">${following.slice(0, CARDS).map(dealCard)}</div>${more > 0 ? html`<div class="getrade-more">And ${formatNumber(more)} more under My trades.</div>` : ''}</section>`;
}

export const unreadNote = () => note('Your trades could not be read', 'So items you already trade in may be recommended, and what you have used of the buy limits is not counted.');
