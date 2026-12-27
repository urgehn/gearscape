// The page of one item, in place of the list: its name with how it is used, its figures, its price chart with what a sale would
// bring, the assessment with its reasons, and below that its use and its purchases and sales in full. What costs premium has no
// empty places on it: one line at the end says what there is.
import '../../styles/ge-trading.css';
import { dayWords, formatAge, formatGp, formatNumber } from '../../../shared/format.js';
import { percentOf } from '../../../shared/portfolio/trend.js';
import { html } from '../../html.js';
import { itemIcon } from '../itemIcon.js';
import { marketQuestion } from '../market/question.js';
import { button, exact, stat } from '../trading/parts.js';
import { adviceBadge, quantityOf } from './card.js';
import { changeValue, earnedChange, gearLine } from './change.js';
import { chartCard } from './chart.js';
import { problemAt, recordsCard, sourceText } from './history.js';
import { canReadBook, isWithoutPrices } from './list.js';
import { oldBank, otherSave, pricesAge } from './overview.js';
import { LOCATION_LABELS, SCOPE_TEXT, labelOf, shortDay, sinceText, useLine, useWhy, wornDay } from './words.js';

const capital = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;
const useAbout = (view, item) => ({ today: view.today, idleDays: view.settings.idleDays, locations: item.locations, wornOn: wornDay(view.bank) });
const isGone = ({ qty }) => qty === 0;

function useMark(view, item) {
  const { icon, said, text } = useLine(item.use, useAbout(view, item));
  return html`<span class="gear-use-icon" role="img" aria-label="${said}" title="${said}">${icon}</span> ${text}`;
}

// --- the head -------------------------------------------------------------------------------------

function places({ locations, counts }) {
  return locations.map((location) => html`<span class="tag">${labelOf(LOCATION_LABELS, location)}${locations.length > 1 && counts?.[location] > 0 ? ` ${formatNumber(counts[location])}` : ''}</span> `);
}

function head(view, item, state) {
  const badge = isGone(item) ? '' : adviceBadge(view, item.advice);
  const canKeep = !view.ironman && !isGone(item) && canReadBook(view, item);
  const isKept = item.mark?.keep === true;
  const keep = canKeep
    ? html`<button type="button" class="btn btn-sm gear-keep" id="gear-keep" data-action="gear-keep" aria-pressed="${String(isKept)}" title="GearScape won't suggest looking at it or selling it">${isKept ? 'You keep this' : 'Keep this'}</button>`
    : '';
  return html`<section class="card gear-head">${itemIcon(item)}<div class="gear-head-body"><div class="gear-look-head"><h2 class="gear-page-name" id="gear-page" tabindex="-1">${item.name}</h2>${quantityOf(item.qty)} ${badge}</div> <p class="gear-head-line">${isGone(item) ? 'No longer in your bank' : useMark(view, item)}</p><div class="gear-head-places">${places(item)}</div>${problemAt(state, item.key, 'head')}</div>${keep}</section>`;
}

// --- the figures ----------------------------------------------------------------------------------
//
// What comes from a market price is called an estimate. What was paid and what a sale earned are facts.

const unknown = html`<span class="is-unknown">Unknown</span>`;

function worthStat({ bank }, { qty, price, value }, now) {
  const label = qty === 0 ? 'Price now' : 'Worth now';
  if (price === null) return stat(label, unknown, 'No market price is known');
  if (qty === 0) return stat(label, exact(price), pricesAge(bank, now));
  return stat(label, exact(value), html`${qty > 1 ? html`${exact(price)} each. ` : ''}Estimate, ${pricesAge(bank, now, 'prices')}`);
}

const partOf = ({ cost, qty }) => (cost.known < qty ? `${formatNumber(cost.known)} of ${formatNumber(qty)}` : null);

function paidStat(item) {
  const { cost, mark, qty } = item;
  if (cost === null) return stat('You paid', unknown, 'Your purchases could not be read');
  if (cost.known > 0) return stat('You paid', exact(cost.total), partOf(item) === null ? (qty > 1 ? html`${exact(cost.average)} each` : sourceText(cost.sources)) : `Known for ${partOf(item)}`);
  if (cost.inTrades) return stat('You paid', unknown, 'Recorded in My Trades');
  if (mark?.cost === 'drop') return stat('You paid', html`<span class="is-unknown">Not bought</span>`, 'You said so');
  return stat('You paid', unknown, mark?.cost === 'forgotten' ? "You said you don't remember" : 'No purchase price');
}

function boughtStat(item) {
  const { bought, mark, price } = item;
  if (bought !== null) return stat('Since bought', changeValue(bought), `Estimate${partOf(item) === null ? '' : ` for ${partOf(item)}`}, before tax`);
  // Without a market price no purchase can help, and gear nobody trades has none to write down.
  return stat('Since bought', changeValue(null), price === null ? 'Needs a market price' : mark?.cost === 'drop' ? "You didn't buy it" : 'Needs a purchase price');
}

function monthStat({ month, price, qty }, state) {
  if (month !== null) return stat('30 days', changeValue(month, { times: qty }), qty > 1 ? `Market price, for all ${formatNumber(qty)}` : 'Market price');
  if (state === 'waiting') return stat('30 days', changeValue(null, { missing: 'Loading' }), 'The prices of 30 days ago');
  return stat('30 days', changeValue(null), state === 'failed' ? 'The old prices could not be loaded' : price === null ? 'Needs a market price' : 'It was not traded 30 days ago');
}

// What selling it earned, or some of it; nothing where none was sold. A sale goes at the average of all that was bought until then:
// where some of that is missing by now, "You paid" beside it is of the rest alone, and the two do not add up.
function earnedStat({ cost }) {
  const { realized, soldUnknown, unaccounted } = cost ?? { realized: null, soldUnknown: 0 };
  const label = 'Earned by selling';
  if (realized === null) return soldUnknown > 0 ? stat(label, unknown, `${formatNumber(soldUnknown)} sold, cost unknown`) : '';
  const tone = realized > 0 ? ' is-up' : realized < 0 ? ' is-down' : '';
  const notes = ['After tax', soldUnknown > 0 && `${formatNumber(soldUnknown)} more sold, cost unknown`, unaccounted > 0 && 'The cost is the average of all you bought, missing ones too'];
  return stat(label, html`<span class="gear-change${tone}" title="${formatNumber(realized)} gp">${realized > 0 ? '+' : ''}${formatGp(realized)}</span>`, notes.filter((note) => note !== false).join('. '));
}

function figures(view, item, now) {
  if (isWithoutPrices(view)) return '';
  const rest = isGone(item)
    ? [earnedStat(item)]
    : [paidStat(item), boughtStat(item), view.premium ? monthStat(item, view.month) : '', earnedStat(item)];
  return html`<div class="stats-grid gear-stats">${worthStat(view, item, now)}${view.ironman ? '' : rest}</div>`;
}

// What one brings at once and what changing one's mind costs. A price is what the last one was sold for, not an offer.
function ifSold({ sale, qty }, now) {
  if (sale === null || qty === 0) return '';
  const { net, tax, gain, buyBack, loss, ageMs } = sale;
  const line = (label, value) => gearLine(label, html`<span class="gear-line-val">${value}</span>`);
  const lines = [
    line('You get about', exact(net)),
    line('GE tax', tax > 0 ? exact(tax) : 'None'),
    gain === null ? '' : gearLine('Against what you paid', changeValue(earnedChange(gain))),
    buyBack === null ? '' : line('Buying it back', exact(buyBack)),
    loss > 0 ? line('Changing your mind costs', html`${exact(buyBack - net)} (${percentOf(loss)})`) : '',
  ];
  const age = ageMs === null ? '' : `The last one sold ${formatAge(now - ageMs, now)}. `;
  return html`<section class="card gear-sale"><h2 class="card-title">If you sell ${qty > 1 ? 'one' : 'it'} now</h2><div class="gear-lines">${lines}</div><p class="gear-hint">${age}An estimate after tax, not a promise.</p></section>`;
}

function priceParts(view, item, state) {
  const parts = [chartCard(item, state, view), ifSold(item, state.now)].filter((part) => part !== '');
  return parts.length === 0 ? '' : html`<div class="gear-split">${parts}</div>`;
}

// --- its use --------------------------------------------------------------------------------------
//
// How it is used stands under the name of the item. Here is what that was seen by, and what needs it. What the assessment right
// above says of it already is left out.

const factRow = (label, value, title = null) => html`<div class="gear-fact"><dt>${label}</dt> <dd${title === null ? '' : html` title="${title}"`}>${value}</dd></div> `;
const dayFact = (label, day, today) => factRow(label, day === null ? 'Not seen yet' : capital(sinceText(day, today)), day === null ? null : dayWords(day));

// How long it has lain in the bank without a break. Nothing for what was worn or carried when the bank was last read.
function bankedFact({ bankedSince, bankReads }, today) {
  if (bankedSince === null) return '';
  const since = shortDay(bankedSince, today);
  return factRow('In your bank', bankReads === 1 ? `When it was read on ${since}` : `On ${bankReads === 2 ? 'both' : `all ${bankReads}`} days it was read since ${since}`, dayWords(bankedSince));
}

function useFacts({ use }, today) {
  if (use === null || use.first === null) return '';
  return html`<dl class="gear-facts">${[
    dayFact('Last worn', use.lastWorn, today), dayFact('Last in a fight', use.lastFight, today),
    factRow('Days worn', `${use.wornDays} of ${use.watchedDays} watched`), factRow('Days in a fight', `${use.fightDays} of ${use.foughtDays} with a fight`),
    factRow('First seen', shortDay(use.first, today), dayWords(use.first)), bankedFact(use, today),
  ]}</dl>`;
}

const WANTED = Object.freeze({ focus: 'your focus', doing: "you're doing it", planned: 'you plan to do it', favourite: 'a favorite' });
const NEEDS_TEXTS = Object.freeze({
  waiting: 'Working out which bosses need it.', renewing: 'Checking again which bosses need it.', failed: 'It could not be worked out which bosses need it.',
});

const needRow = ({ name, how, wanted }) => {
  const notes = [how === 'brought' && 'brought along', wanted !== null && WANTED[wanted]].filter((note) => note !== false);
  return html`<li class="gear-need">${name}${notes.length === 0 ? '' : html` <span class="gear-need-note">${notes.join(', ')}</span>`}</li> `;
};

// Which bosses GearScape would use it for out of this bank. While that is checked again the last answer stands, but not that
// nothing needs it: what was better may just have been sold.
function needsPart({ needs: state }, { needs }) {
  const status = Object.hasOwn(NEEDS_TEXTS, state) ? html`<p class="gear-hint">${NEEDS_TEXTS[state]}</p>` : '';
  const list = needs === null || needs.length === 0
    ? needs !== null && state === 'ready' ? html`<p>Nothing GearScape checked would use it from your bank.</p>` : ''
    : html`<p>From your bank, GearScape would pick it for</p><ul class="gear-needs">${needs.map(needRow)}</ul>`;
  return html`<h3 class="gear-sub">What needs it</h3>${status}${list}`;
}

function savedPart({ saved, advice }) {
  if (saved === null || saved.length === 0 || advice !== null) return '';
  return html`<p>In your RuneLite ${saved.length === 1 ? 'setup' : 'setups'} ${saved.map((name) => `"${name}"`).join(', ')}.</p>`;
}

function useCard(view, item) {
  if (isGone(item)) return '';
  const why = useWhy(item.use, useAbout(view, item));
  const isSaid = why === null || (item.advice !== null && [item.advice.line, ...item.advice.missing].includes(why));
  // Which bosses need it goes by what may be risked for it, and so by prices.
  const needs = view.premium && !isWithoutPrices(view) ? html`${needsPart(view, item)}${savedPart(item)}<p class="gear-hint">${SCOPE_TEXT}</p>` : '';
  return html`<section class="card gear-use-card"><h2 class="card-title">Use</h2>${isSaid ? '' : html`<p class="gear-hint">${why}</p>`}${useFacts(item, view.today)}${needs}</section>`;
}

// --- the assessment ------------------------------------------------------------------------------

// Said on the page already: where GearScape did not look, with what needs the item, and that the bank is old, in the notice over the figures.
const isOnPage = (text) => text === SCOPE_TEXT || text.startsWith('Your bank was last read');

const VERDICTS = Object.freeze({ trade: 'In a trade', keep: 'Keep', unknown: "Can't tell" });
const MARKS = new Map([[true, [' is-good', 'For keeping it', '\u2713']], [false, [' is-bad', 'Against keeping it', '!']]]);

const reason = ({ good, text }) => {
  const [tone, said, sign] = MARKS.get(good);
  return html`<li class="getrade-point${tone}"><span class="getrade-mark" role="img" aria-label="${said}">${sign}</span> ${text}</li>`;
};

const short = (body) => html`<section class="card gear-short"><h2 class="card-title">In short</h2> ${body}</section>`;

function inShort(view, item) {
  if (view.ironman || isGone(item) || isWithoutPrices(view)) return '';
  if (!view.premium) {
    return short(html`<p>Premium adds the 30-day change, a price chart, what a sale brings, which bosses need it and whether it may be worth selling. <button type="button" class="link" data-action="nav" data-view="help">How unlocking works</button></p>`);
  }
  const { advice, price, use } = item;
  if (price === null) return short(html`<p>Without a market price there is nothing to assess.</p>`);
  if (use === null) return short(html`<p>Without the days you used it GearScape makes no assessment.</p>`);
  if (advice === null) return short(html`<p>GearScape assesses gear worth ${formatGp(view.settings.minValue)} or more.</p>`);
  const verdict = Object.hasOwn(VERDICTS, advice.state) ? html`<span class="badge badge-muted">${VERDICTS[advice.state]}</span>` : adviceBadge(view, advice);
  // What speaks neither for nor against it stands right above, among the figures.
  const reasons = advice.reasons.filter(({ good }) => good !== null);
  const missing = advice.missing.filter((text) => !isOnPage(text));
  return short(html`<p class="gear-verdict">${verdict} ${advice.line}</p>${reasons.length === 0 ? '' : html`<ul class="getrade-points">${reasons.map(reason)}</ul>`}${
    missing.length === 0 ? '' : html`<h3 class="gear-sub">What GearScape does not know</h3><ul class="gear-missing">${missing.map((text) => html`<li>${text}</li>`)}</ul>`
  }`);
}

// item: of portfolioItem() (shared/portfolio/view.js).
export function itemPage(view, item, state) {
  const facts = [useCard(view, item), recordsCard(view, item, state)];
  // The assessment is what the page was opened for. Without premium it is a line on what premium adds, and that comes last.
  const below = view.premium ? [inShort(view, item), ...facts] : [...facts, inShort(view, item)];
  return html`<div class="stack gear-page">${head(view, item, state)}${marketQuestion(view.noPrices, state)}${oldBank(view, state.now)}${otherSave(view, state)}${figures(view, item, state.now)}${priceParts(view, item, state)}${below}<div>${button('gear-back', 'Back to your bank', { small: true })}</div></div>`;
}
