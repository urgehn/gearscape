// What was bought and sold of an item, with where each record comes from. The same purchase can stand in two places: it is
// shown as one and counted once, and the player can say otherwise. Below the list stands the form that adds a record.
import { dayWords, formatGp, formatNumber } from '../../../shared/format.js';
import { dayOf } from '../../../shared/portfolio/days.js';
import { parseAmount } from '../../../shared/trading/amount.js';
import { html } from '../../html.js';
import { recordMarket } from '../market/question.js';
import { IN_MY_TRADES, MARKET_NAMES } from '../market/words.js';
import { button } from '../trading/parts.js';
import { earnedSpan } from './card.js';
import { canReadBook, isWithoutPrices } from './list.js';
import { readDay } from './typedDay.js';
import { problemText, shortDay } from './words.js';

const SOURCES = Object.freeze({ typed: 'You added it', trade: 'My Trades', offer: 'Seen in the Grand Exchange' });
const SIDES = Object.freeze({ buy: Object.freeze(['Bought', 'purchase']), sell: Object.freeze(['Sold', 'sale']) });

export const sourceText = (sources) => (sources.length === 1 ? SOURCES[sources[0]] : 'From several records');

const gpText = (value) => html`<span title="${formatNumber(value)} gp">${formatGp(value)}</span>`;

// What is wrong with the last thing that was asked for, where that belongs to `field` of this item.
export function problemAt(state, key, field) {
  const { gearProblem } = state;
  if (gearProblem?.key !== key || gearProblem.field !== field) return '';
  return html`<span class="form-error" role="alert">${problemText(gearProblem.code)}</span>`;
}

// --- one record -----------------------------------------------------------------------------------

const RECORDED = Object.freeze({ typed: 'the one you added', trade: 'the one in My Trades' });

// Which record a row may be the same as. A row the player typed can only be one of My Trades.
const otherOf = (row, history) => {
  if (row.same !== null) return row.same;
  return row.kind === 'offer' && history.some(({ kind, side }) => kind === 'typed' && side === row.side) ? 'typed' : 'trade';
};

// With more records than this that may be there twice, that is said once above the list and not at each of them. Thirty questions teach a player to
// look past them, or to leave out what they bought.
const TWINS_ASKED = 3;

// Whether GearScape may have written an offer down twice. What may be one the player wrote down, or one they left out, is asked about as that.
const isTwin = ({ state, near, repeats }) => state === 'twice' && !near && repeats === null;

const twinText = ({ side, without }) =>
  (without === null ? 'May be there twice.' : html`May be there twice. Without it you ${side === 'buy' ? 'paid' : 'earned'} ${gpText(without)}.`);

// What there is to say and to do about a record that may stand somewhere else too, or may be short. isAsked: whether one that may be there twice is
// asked about at its own row. "Count both" is offered only where both count already. One that stands for what the player wrote down would count
// beside that with it, so there the button says that.
// → { text, isQuestion?, buttons: [[label, what it is counted as]] }
function sharing(row, history, isAsked) {
  const [, thing] = SIDES[row.side];
  // One of another market counts nowhere, so there is nothing to leave out or to count. What was said before can be taken back.
  if (row.isApart) return row.counted === 'no' ? { text: 'Left out.', buttons: [['Undo', 'auto']] } : { text: null, buttons: [] };
  if (row.counted === 'yes') return { text: 'Counted separately.', buttons: [['Undo', 'auto']] };
  if (row.counted === 'no') return { text: 'Left out.', buttons: [['Undo', 'auto']] };
  if (row.repeats === 'out') return { text: 'Left out because it looks like one you left out before. It may be a new one.', buttons: [['Count separately', 'yes']] };
  const isDoubted = isAsked && isTwin(row);
  if (isTwin(row) && row.same === null) return { text: isDoubted ? twinText(row) : null, isQuestion: isDoubted, buttons: [['Leave out', 'no'], ['Count both', 'yes']] };
  const other = RECORDED[otherOf(row, history)];
  // It was still running when it was last seen, and is not in its slot any more.
  const short = row.state === 'missing' ? `More may have been ${row.side === 'buy' ? 'bought' : 'sold'} after GearScape last looked.` : null;
  if (row.same !== null) {
    const rest = row.counts > 0 ? `${formatNumber(row.quantity - row.counts)} of these are the same as ${other}. The other ${formatNumber(row.counts)} count too.` : `The same ${thing} as ${other}, counted once.`;
    const more = isDoubted ? twinText(row) : short;
    return { text: more === null ? rest : html`${rest} ${more}`, isQuestion: isDoubted, buttons: [['Count separately', 'yes'], ['Leave out', 'no']] };
  }
  if (row.near) return { text: `Is this ${other}?`, isQuestion: true, buttons: [['Yes, count it once', 'no'], ['No, count both', 'yes']] };
  if (row.repeats === 'asked' && row.state === 'twice') return { text: 'Is this the one you left out?', isQuestion: true, buttons: [['Leave out', 'no'], ['Count it', 'yes']] };
  // What was typed can be removed. What was seen cannot, as it would be seen again.
  return { text: short, buttons: row.kind === 'offer' ? [['Leave out', 'no']] : [] };
}

// The market of a record by the word of the player: the buttons that say it of one whose market nobody knows, or that take back what was said. It is
// taken back under the record it was said of, which can be a part of an offer that was cut in two. A trade is of one market with all that was bought
// and sold in it, so that is said where the trade stands.
// view: the MarketView of the account. → markup, '' where there is nothing to say.
function marketOf({ id, wordId, kind, market }, { marketView, accountId }, about) {
  if (kind === 'trade') return market === 'unknown' && marketView?.canSay?.length > 0 ? html`<div class="gear-record-note">${IN_MY_TRADES}</div>` : '';
  return recordMarket(marketView, { id: wordId ?? id, market, isSaid: wordId !== null, about, accountId });
}

// row: of the history, with isApart: whether it counts in no sum because of its market. history: the rows that count. isAsked: as for sharing().
// marketName: null where it goes without saying. view: the PortfolioView.
function recordRow(row, history, { view, isAsked, isDimmed, marketName }) {
  const { kind, id, side, quantity, price, total, day, counted, same, repeats } = row;
  const [verb, thing] = SIDES[side];
  const when = day === null ? 'No date' : shortDay(day, view.today);
  const about = `the ${thing} of ${day === null ? 'an unknown day' : when}`;
  const gain = row.earned === null ? '' : html`. Earned ${earnedSpan(row.earned)} after tax${row.earnedOn < quantity ? ` on ${formatNumber(row.earnedOn)} of them` : ''}`;
  const all = quantity > 1 ? html` <span class="gear-record-all">${gpText(total)} in all</span>` : '';
  const { text, isQuestion = false, buttons } = kind === 'trade' ? { text: null, buttons: [] } : sharing(row, history, isAsked);
  const isAside = isDimmed || counted === 'no' || repeats === 'out' || (same !== null && row.counts === 0 && !isQuestion);
  return html`<li class="gear-record${isAside ? ' is-aside' : ''}"><span class="gear-record-day">${when}</span> <div class="gear-record-body"><div>${verb} ${formatNumber(quantity)} for ${gpText(price)}${quantity > 1 ? ' each' : ''}${all}${gain}</div> <div class="gear-record-from">${SOURCES[kind]}${marketName === null ? '' : `, ${marketName}`}</div>${text === null ? '' : html` <div class="gear-record-note${isQuestion ? ' is-question' : ''}">${text}</div>`} ${marketOf(row, view, about)}</div> <div class="gear-record-buttons">${[
    ...buttons.map(([label, as]) => button('gear-count', label, { id: `gear-count-${id}-${as}`, small: true, data: { id, counted: as }, about })),
    kind === 'typed' ? button('gear-remove', 'Remove', { id: `gear-remove-${id}`, small: true, data: { id }, about }) : '',
  ]}</div></li>`;
}

// --- the form -------------------------------------------------------------------------------------

// What the form of an item holds: what was typed, else a purchase of the copies whose price is not known, or the sale of one.
export function draftOf(item, { gearDrafts }) {
  const typed = { side: 'buy', price: '', day: '', undated: false, ...gearDrafts?.[item.key] };
  return { quantity: String(typed.side === 'buy' ? Math.max(1, item.cost?.missing ?? 1) : 1), ...typed };
}

// The draft as record() of the bridge takes it, or { field, code } of the first thing that is wrong with it.
export function entryOf({ side, quantity, price, day, undated }, today) {
  const [count, each] = [parseAmount(quantity), parseAmount(price)];
  if (count === null || count < 1) return { field: 'quantity', code: 'bad-quantity' };
  if (each === null || each < 1) return { field: 'price', code: 'bad-price' };
  if (undated) return { side, quantity: count, price: each, day: null };
  const when = readDay(day, today);
  return when === null ? { field: 'day', code: day.trim() === '' ? 'no-day' : 'bad-day' } : { side, quantity: count, price: each, day: when };
}

// What was typed, as it would be written down.
export function readBack({ side, quantity, price, day, undated }, today) {
  const [count, each] = [parseAmount(quantity), parseAmount(price)];
  if (count === null || count < 1 || each === null || each < 1) return '1.2m and 850k work too.';
  const of = `${SIDES[side][0]} ${formatNumber(count)} for ${formatNumber(each)} gp${count > 1 ? ` each, ${formatGp(count * each)} in all` : ''}`;
  const when = undated ? null : readDay(day, today);
  return when === null ? of : `${of}, on ${dayWords(when)}`;
}

function form(item, state, today) {
  const draft = draftOf(item, state);
  const at = (field) => problemAt(state, item.key, field);
  const side = (name, label) => html`<button type="button" class="setup-seg" id="gear-side-${name}" data-action="gear-side" data-side="${name}" aria-pressed="${String(draft.side === name)}">${label}</button>`;
  const text = (id, label, value, problem, mode, more = '') => html`<label class="gear-field">${label}<input type="text" inputmode="${mode}" class="input-full" id="${id}" data-input="${id}" data-enter="gear-record" autocomplete="off" spellcheck="false" value="${value}"${more}>${problem}</label>`;
  return html`<div class="gear-add-record"><h3 class="gear-sub">Add a purchase or a sale</h3><div class="gear-form"><div class="setup-modes gear-side" role="group" aria-label="Bought or sold">${side('buy', 'Bought')}${side('sell', 'Sold')}</div>${
    text('gear-quantity', 'Quantity', draft.quantity, at('quantity'), 'numeric')
  }${text('gear-each', 'Price each (gp)', draft.price, at('price'), 'decimal')}${
    text('gear-day', 'Day', draft.undated ? '' : draft.day, at('day'), 'text', draft.undated ? html` disabled` : html` placeholder="5 Sep 2026"`)
  }${
    button('gear-record', 'Add', { primary: true })
  }</div><div class="gear-form-note"><label class="gear-check"><input type="checkbox" id="gear-undated" data-input="gear-undated"${draft.undated ? html` checked` : ''}> I don't remember when</label><span class="gear-hint" id="gear-read">${readBack(draft, today)}</span></div>${at('form')}</div>`;
}

// --- the card -------------------------------------------------------------------------------------

// What the plugin calls the containers that are no bank, as the player knows them.
const CONTAINERS = Object.freeze({
  seedVault: 'seed vault', lootingBag: 'looting bag', seedBox: 'seed box', tackleBox: 'tackle box', forestryKit: 'forestry kit', huntsmansKit: "huntsman's kit",
});
const containersText = (names) => names.map((name) => CONTAINERS[name] ?? 'storage').join(' and ');

// What the records leave open.
function remarks({ cost, qty, counts, lessCopy }, { today }) {
  if (cost === null) return '';
  const { known, unaccounted, onTheWay, inTrades } = cost;
  const bought = counts?.exchange ?? 0;
  return [
    bought > 0 && `${formatNumber(bought)} of these you bought after GearScape last read your bank. ${bought === 1 ? 'It counts' : 'They count'} from the purchase, and your bank confirms ${bought === 1 ? 'it' : 'them'} the next time you open it.`,
    lessCopy !== null && `GearScape last saw inside your ${containersText(lessCopy.names)} on ${shortDay(dayOf(lessCopy.at), today)}. You sold ${formatNumber(lessCopy.units)} since, so ${lessCopy.units === 1 ? 'it is' : 'they are'} taken off. Open it once in RuneLite to confirm.`,
    onTheWay > 0 && `You bought ${formatNumber(onTheWay)}${qty > 0 ? ' more' : ''} that ${onTheWay === 1 ? "wasn't" : "weren't"} in your bank when GearScape last read it, so ${onTheWay === 1 ? "it doesn't" : "they don't"} count here yet.`,
    unaccounted > 0 && `By your records you should have ${formatNumber(known + unaccounted)}, but GearScape sees ${qty === 0 ? 'none' : `${formatNumber(qty)}. The newest ones count`}. What you have up for sale isn't counted.`,
    known > 0 && known < qty && `What you paid is known for ${formatNumber(known)} of ${formatNumber(qty)}.`,
    inTrades && 'You recorded this in My Trades. It counts here with premium.',
  ].filter((text) => text !== false).map((text) => html`<p class="gear-hint">${text}</p>`);
}

// How sure GearScape is of what it saw, above the list of it.
function seenText(history, twins) {
  return [
    history.some(({ kind }) => kind === 'offer') && "What GearScape saw in the Grand Exchange hasn't been checked against the game's own list yet.",
    twins > TWINS_ASKED && `${formatNumber(twins)} of these may be there twice. GearScape can't tell the same order given again from one it saw twice.`,
  ].filter((text) => text !== false).map((text) => html`<p class="gear-hint">${text}</p>`);
}

// That records of another market are in no sum, under the list of them.
function asideText(rows) {
  const [hardcore, unknown] = ['hardcore', 'unknown'].map((market) => rows.filter((row) => row.market === market).length);
  return [
    hardcore === 1 && "1 of these isn't counted, because it wasn't in the main game.",
    hardcore > 1 && `${formatNumber(hardcore)} of these aren't counted, because they weren't in the main game.`,
    unknown === 1 && "GearScape doesn't know where you bought or sold this, so it isn't counted.",
    unknown > 1 && `GearScape doesn't know where you bought or sold ${formatNumber(unknown)} of these, so they aren't counted.`,
  ].filter((text) => text !== false).map((text) => html`<p class="gear-hint">${text}</p>`);
}

// Gear that was a drop, or whose price nobody remembers, is not asked about again. Without prices nothing is worked out of the
// purchases, and that there is one is enough.
function costMarks({ cost, mark, qty, history }) {
  const isPaid = cost === null ? history.some(({ side }) => side === 'buy') : cost.known > 0 || cost.inTrades;
  if (qty === 0 || isPaid) return '';
  const marked = mark?.cost ?? null;
  const set = (id, label, value) => button('gear-mark', label, { id, small: true, data: { cost: value } });
  if (marked !== null) return html`<div class="gear-marks"><span>${marked === 'drop' ? "You said you didn't buy this." : "You said you don't remember what you paid."}</span>${set('gear-mark-undo', 'Undo', '')}</div>`;
  return html`<div class="gear-marks"><span>No purchase price yet.</span>${set('gear-mark-drop', "I didn't buy this", 'drop')}${set('gear-mark-forgotten', "I don't remember", 'forgotten')}</div>`;
}

export function recordsCard(view, item, state) {
  if (view.ironman) return '';
  const head = html`<h2 class="card-title" id="gear-records" tabindex="-1">Purchases and sales</h2>`;
  if (!canReadBook(view, item)) return html`<section class="card gear-records-card">${head}<p class="gear-hint">GearScape could not read your purchases and marks.</p></section>`;
  const { key } = item;
  const hasPrices = !isWithoutPrices(view);
  // The market the character plays in goes without saying.
  const own = hasPrices ? 'main' : view.noPrices.market;
  const history = item.history.map((row) => ({ ...row, isApart: !hasPrices || row.market !== 'main' }));
  const counting = history.filter(({ isApart }) => !isApart);
  const twins = history.filter(isTwin).length;
  const rowOf = (row) => recordRow(row, counting, {
    view, isAsked: twins <= TWINS_ASKED, isDimmed: hasPrices && row.isApart, marketName: row.market !== own && Object.hasOwn(MARKET_NAMES, row.market) ? MARKET_NAMES[row.market] : null,
  });
  // Without a price while there are prices, and never bought or sold, it is most likely not traded, and a record needs an item
  // that is.
  const canRecord = item.price !== null || view.bank.pricesAt === null || history.length > 0;
  return html`<section class="card gear-records-card">${head}${remarks(item, view)}${seenText(history, twins)}${problemAt(state, key, 'records')}${
    history.length === 0 ? '' : html`<ul class="gear-records">${history.map(rowOf)}</ul>`
  }${hasPrices ? asideText(history) : ''}${canRecord ? html`${costMarks(item)}${form(item, state, view.today)}` : html`<p class="gear-hint">No market price is known for it, so there is nothing to record.</p>`}</section>`;
}
