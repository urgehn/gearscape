// What was bought and sold, of every item, the newest first: how many, for how much, the tax, when, and what each sale earned. It
// is what GearScape saw in the Grand Exchange, with what the player wrote down. An order that goes on says so, and what a sale
// earned is only said where the cost is known.
import { formatGp, formatNumber, momentWords } from '../../../shared/format.js';
import { html } from '../../html.js';
import { fold, foldOpen } from '../fold.js';
import { itemIcon } from '../itemIcon.js';
import { MARKET_NAMES } from '../market/words.js';
import { button } from '../trading/parts.js';
import { earnedSpan, gearName } from './card.js';
import { shortDay } from './words.js';

// How many stand there before the fold is opened.
const SHOWN = 5;

const VERBS = Object.freeze({ buy: Object.freeze(['Bought', 'Buying']), sell: Object.freeze(['Sold', 'Selling']) });
const gpText = (value) => html`<span title="${formatNumber(value)} gp">${formatGp(value)}</span>`;

function whenText({ at, day }, today) {
  if (at !== null) return momentWords(at);
  return day === null ? 'No date' : shortDay(day, today);
}

function whatText({ side, quantity, price, total, tax, open }) {
  const each = quantity > 1 ? html` each, ${gpText(total)} in all` : '';
  const taxed = tax > 0 ? html`. Tax ${gpText(tax)}` : '';
  const amount = html`${formatNumber(quantity)}${open === null ? '' : ` of ${formatNumber(open)} so far`}`;
  return html`${VERBS[side][open === null ? 0 : 1]} ${amount} for ${gpText(price)}${each}${taxed}`;
}

// What a sale earned, or why that is not said.
function earnedText({ kind, side, quantity, earned, earnedOn, market, isOut }) {
  if (isOut) return html`<span class="gear-deal-none">Left out</span>`;
  if (market !== 'main') return html`<span class="gear-deal-none">Not counted, ${MARKET_NAMES[market] ?? 'market not known'}</span>`;
  if (side === 'buy') return '';
  if (kind === 'trade') return html`<span class="gear-deal-none">See My Trades</span>`;
  if (earned === null) return html`<span class="gear-deal-none">Cost unknown</span>`;
  const part = earnedOn < quantity ? html` <span class="gear-deal-none">on ${formatNumber(earnedOn)}, the cost of the rest is unknown</span>` : '';
  return html`${earnedSpan(earned)}${part}`;
}

// What the page of a piece of gear asks and offers for a record is asked and offered here for what has no page.
function answers(row) {
  if (row.key !== null || row.kind !== 'offer' || row.market !== 'main') return '';
  const [label, as] = row.isOut ? ['Undo', 'auto'] : ['Leave out', 'no'];
  return button('gear-deal-count', label, { id: `gear-deal-${row.id}`, small: true, data: { id: row.id, counted: as }, about: `${VERBS[row.side][0].toLowerCase()} ${row.name}` });
}

function dealingRow(row, index, today) {
  const { key, name, state, isOut } = row;
  const doubt = state === 'twice' && !isOut ? html` <span class="gear-record-note is-question">May be there twice.</span>` : '';
  const short = state === 'missing' && !isOut && row.market === 'main' ? html` <span class="gear-record-note">More may have gone through after GearScape last looked.</span>` : '';
  return html`<li class="gear-past-row gear-deal${isOut || row.market !== 'main' ? ' is-aside' : ''}">${itemIcon(row)}<div class="gear-deal-body"><div class="gear-deal-head">${
    key === null ? html`<span class="gear-deal-name">${name}</span>` : gearName(key, name, `deal${index}`)
  } <span class="gear-deal-when">${whenText(row, today)}</span></div><div class="gear-deal-what">${whatText(row)}${doubt}${short}</div></div><div class="gear-deal-earned">${earnedText(row)}</div>${answers(row)}</li>`;
}

export function dealings(view, state) {
  const { dealings: found, today, noPrices } = view;
  if (found === null) return '';
  const { rows, count } = found;
  const head = html`<h2 class="card-title" id="gear-dealings" tabindex="-1">Purchases and sales</h2>`;
  if (count === 0) {
    return html`<section class="card gear-dealings">${head}<p class="gear-hint">None yet. GearScape writes down what you buy and sell on the Grand Exchange while RuneLite and GearScape are both open.</p></section>`;
  }
  const lines = rows.map((row, index) => dealingRow(row, index, today));
  const [first, rest] = [lines.slice(0, SHOWN), lines.slice(SHOWN)];
  const more = count > rows.length ? html`<p class="gear-hint">These are the newest ${formatNumber(rows.length)} of ${formatNumber(count)}.</p>` : '';
  return html`<section class="card gear-dealings">${head}<ul class="gear-past">${first}</ul>${
    fold('gearDealings', `Older (${formatNumber(count - first.length)})`, foldOpen(state, 'gearDealings'), rest.length === 0 ? '' : html`<ul class="gear-past">${rest}</ul>${more}`, 'gear-fold')
  }${noPrices === null ? html`<p class="gear-hint">What a sale earned is after tax, against the average you paid until then.</p>` : ''}</section>`;
}
