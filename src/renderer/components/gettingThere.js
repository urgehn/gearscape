// Getting there: where a boss or a Slayer task is, and the ways there that the account on screen
// can use (plan 5.6, 5.8, D19). The main process sends a TravelView; this card lays it out and
// works nothing out: the places stand in the order the view gives, the ways in the wiki's order,
// and nothing here counts a time, a distance or a rank of GearScape's own.
//
// One card "Getting there". A place is one row: its name (a button that opens its wiki page), its
// facts as quiet words, its access and its notes, then the suggested way with a dot and the word
// "Suggested", the names of its methods step by step, their lines and the reason of the
// suggestion, and under it, quietly, the way's own words. Two quiet controls follow: "Other ways
// (N)", which opens the section's opening words, its closing notes, the other ways and the source
// of the route (view state, per place), and the fold of the ways that need an unlock (one choice
// for every place, as the fold of what a bank did not find). The places the account cannot enter
// are one fold at the foot; on a Konar task the task's other places are another.
//
// A place's name, a way's words, a method's name, an area and the words of an unlock come from
// the wiki or from a file on the user's disk: they are data, and go through the html tag like any
// other value. Every sentence is a reason of the catalogue; what the card writes itself are its
// heading, the labels of its controls, the words of a status and a fact, and the notices about
// the app's own data.
import '../styles/blocks.css';
import '../styles/travel.css';
import { formatDay } from '../../shared/format.js';
import { datasetLabel } from '../datasetLabels.js';
import { html } from '../html.js';
import { fold } from './fold.js';
import { quietReasonLine, quietReasonList, reasonText } from './reasonLine.js';
import { wikiPageUrl } from './setupPanel.js';

const TITLE = 'Getting there';
// The heading of the places of a grouped task that are for the whole task, not for one monster.
const WHOLE_TASK = 'The whole task';
const SUGGESTED = 'Suggested';
const HAVE = 'I have this';
const UNDO = 'Undo';
// The control of a place whose route has no other way, but the section's opening words or closing
// notes: "Other ways (0)" would read as an empty list.
const NOTES_LABEL = 'Wiki notes';
const FAILED = 'Getting there could not be shown because of an error in GearScape. The rest of the page is not affected.';

// The status of a way, as a dot and a word (L§1: never by colour alone). Written out in full: the
// stylesheet check looks for each class name in the source.
const STATUSES = {
  met: ['travel-status-met', 'open'],
  unknown: ['travel-status-unknown', 'not known'],
  notChecked: ['travel-status-unchecked', 'not checked'],
  unmet: ['travel-status-locked', 'locked'],
};
// What a button of an unlock sends: the mark set, or taken back.
const HAVES = ['yes', 'undo'];
const WIKI = 'https://oldschool.runescape.wiki/';

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const records = (value) => listOf(value).filter(isRecord);

// What stands between the methods of one step (a choice), and between two steps (a chain).
const OR = html`<span class="travel-or">or</span>`;
const THEN = html`<span class="travel-then">then</span>`;
const joined = (items, sign) => items.flatMap((entry, i) => (i === 0 ? [entry] : [sign, entry]));

// --- What a view holds -------------------------------------------------------------------------

// The ways of a route in the order the card numbers their controls by: the suggestion, the other
// ways, the ways that need an unlock.
const waysOf = (route) => (isRecord(route) ? [...(isRecord(route.suggested) ? [route.suggested] : []), ...records(route.others), ...records(route.locked)] : []);
const methodsOf = (way) => records(way?.steps).flatMap((step) => records(step.methods));

// view: a TravelView. → the places the card draws a route for, in the order of their indices
// (dataset.place, the ids of their controls): the places of the groups, then a Konar task's other
// places. A place that stands in two groups is two rows, with two indices and one key. The places
// that need an unlock are drawn without their route, and have none.
export function drawnPlaces(view) {
  if (!isRecord(view)) return [];
  return [...records(view.groups).flatMap((group) => records(group.places)), ...records(view.elsewhere?.places)];
}

// view: a TravelView. index: dataset.place of a control. → the key of the place it names, null for
// an index that names none.
export function placeKeyAt(view, index) {
  if (typeof index !== 'string' || !/^\d{1,4}$/.test(index)) return null;
  const place = drawnPlaces(view)[Number(index)];
  return isRecord(place) && isText(place.key) ? place.key : null;
}

// view: a TravelView. → the ids of every unlock its methods offer, marked or not: the only ids a
// button "I have this" or "Undo" of this view may send.
export function unlockIds(view) {
  const ids = new Set();
  for (const place of drawnPlaces(view)) {
    for (const method of waysOf(place.route).flatMap(methodsOf)) {
      for (const unlock of records(method.unlocks)) if (isText(unlock.id)) ids.add(unlock.id);
    }
  }
  return ids;
}

// The actions both views give the card, as 5.8 names them. shownOf(ctx): the TravelView on screen,
// built for the account on screen, or null.
//   'travel-place'  dataset.place → opens or closes the other ways of that place (view state
//                   `travelOpen`, by place key, so the rows of one page open together)
//   'travel-have'   dataset.unlock, dataset.have ('yes' | 'undo') → stores the mark or takes it
//                   back for the view's account, then shows the view again. Only an id of an unlock
//                   of the view on screen is sent.
export function travelActions(shownOf) {
  return {
    'travel-place'(ctx, dataset) {
      const key = placeKeyAt(shownOf(ctx), dataset?.place);
      if (key === null) return undefined;
      const { [key]: open, ...others } = isRecord(ctx.state.travelOpen) ? ctx.state.travelOpen : {};
      ctx.state.travelOpen = open === true ? others : { ...others, [key]: true };
      return ctx.reload();
    },

    async 'travel-have'(ctx, dataset) {
      const view = shownOf(ctx);
      if (view === null || !isText(view.accountId) || !HAVES.includes(dataset?.have) || !unlockIds(view).has(dataset.unlock)) return;
      try {
        await ctx.api.account.setUnlock(dataset.unlock, dataset.have === 'yes' ? true : null, view.accountId);
      } finally {
        await ctx.reload();
      }
    },
  };
}

// What the smoke steps of a seeded run must see on the page once the first place of the card is
// opened (Getting there plan, task 9): a place with its suggestion, or one of its other ways.
export const SMOKE_WAY_SELECTOR = '.travel-card .travel-place .travel-suggested, .travel-card .travel-place .travel-others .travel-way';

// where: the words that name the page. Logs the one line that fails a smoke run: the card of that
// page shows no way (it draws no place with its route, or the page on screen holds no way).
export function smokeNoWay(where) {
  console.error(`The smoke steps of Getting there failed: ${where} shows no way`);
}

// ctx: the handler context of the moment, whose seen(selector) says whether the page on screen holds
// such an element. where: as smokeNoWay's. Logs that line when the page holds no way.
export function smokeSeesWay(ctx, where) {
  if (ctx?.seen?.(SMOKE_WAY_SELECTOR) !== true) smokeNoWay(where);
}

// --- The parts of a row ------------------------------------------------------------------------

// A place's name: a button that opens its wiki page, or its words where it has no page.
function placeName(place) {
  const label = isText(place.label) ? place.label : isText(place.page) ? place.page : '';
  const url = isText(place.wikiUrl) && place.wikiUrl.startsWith(WIKI) ? place.wikiUrl : null;
  return url === null
    ? html`<span class="travel-place-name">${label}</span>`
    : html`<button type="button" class="link travel-place-name" data-action="open-external" data-url="${url}" title="${label} on the wiki">${label}</button>`;
}

// The facts of a place's row of the task table, as quiet words: the amount as the wiki writes it,
// and "Multicombat", "Cannon", "Safespot" where they are true. A fact that is false or not known
// says nothing.
function placeFacts(facts) {
  const given = isRecord(facts) ? facts : {};
  const words = [
    isText(given.amount) ? html`<span class="travel-fact"><span class="travel-fact-label">Amount</span>${given.amount}</span>` : '',
    given.multicombat === true ? html`<span class="travel-fact">Multicombat</span>` : '',
    given.cannon === true ? html`<span class="travel-fact">Cannon</span>` : '',
    given.safespot === true ? html`<span class="travel-fact">Safespot</span>` : '',
  ].filter((word) => word !== '');
  return words.length === 0 ? '' : html`<span class="travel-facts">${words}</span>`;
}

// A method by its name, a fairy ring with its code beside it.
const methodName = (method) => html`<span class="travel-method">${method.name}${isText(method.code) ? html` <span class="travel-code">${method.code}</span>` : ''}</span>`;

// The methods of a way step by step: the methods of one step side by side ("or"), the steps in the
// wiki's order ("then"). pick: which methods of a step are named.
function stepsOf(way, pick = (methods) => methods) {
  const steps = records(way.steps).map((step) => pick(records(step.methods))).filter((methods) => methods.length > 0);
  if (steps.length === 0) return '';
  return html`<span class="travel-steps">${steps.map((methods, i) => html`${i === 0 ? '' : THEN}<span class="travel-step">${joined(methods.map(methodName), OR)}</span>`)}</span>`;
}

// Of a step of the suggested way, the methods the account can use; all of them where none is open
// (a step of connectors that are not checked).
const openOf = (methods) => {
  const open = methods.filter((method) => method.status === 'met');
  return open.length > 0 ? open : methods;
};

// One button per unlock a method offers: "I have this" for one that is not marked, "Undo" for one
// that is. ids: gives the id of the next button of the place.
function unlockButtons(method, ids) {
  return records(method.unlocks).filter((unlock) => isText(unlock.id)).map((unlock) => {
    const marked = unlock.have === true;
    const label = marked ? UNDO : HAVE;
    const words = isText(unlock.text) ? unlock.text : '';
    return html`<button type="button" class="btn btn-sm travel-have" id="${ids()}" data-action="travel-have" data-unlock="${unlock.id}" data-have="${marked ? 'undo' : 'yes'}" aria-label="${label}: ${words}" title="${words}">${label}</button>`;
  });
}

// The lines of each method, with the buttons of its unlocks: what an open method uses (an item
// found, a mark, runes not checked) and what a method that is not open misses.
function methodLines(methods, ids, now) {
  return methods.map((method) => {
    const lines = quietReasonList(method.lines, now);
    const buttons = unlockButtons(method, ids);
    return lines === '' && buttons.length === 0 ? '' : html`<div class="travel-method-lines">${lines}${buttons.length === 0 ? '' : html`<div class="travel-unlocks">${buttons}</div>`}</div>`;
  });
}

// A dot and the word of a status.
function statusMark(status, word = null) {
  const [className, said] = STATUSES[status] ?? STATUSES.notChecked;
  return html`<span class="travel-status ${className}">${word ?? said}</span>`;
}

// The suggested way: the word "Suggested" with the methods the account can use, step by step, their
// lines and the reason of the suggestion, and quietly under it the way's own words, which carry
// what GearScape does not read (D4).
function suggestedWay(way, why, ids, now) {
  const shown = records(way.steps).flatMap((step) => openOf(records(step.methods)));
  return html`<div class="travel-suggested"><div class="travel-way-head">${statusMark('met', SUGGESTED)}${stepsOf(way, openOf)}</div>${methodLines(shown, ids, now)}${
    quietReasonLine(why, now)
  }<div class="travel-words">${quietReasonLine(way.text, now)}</div></div>`;
}

// Another way, or one that needs an unlock: its status, its methods step by step, the condition it
// begins with where that is not met, why it is not checked, the lines of its methods and its words.
function otherWay(way, ids, now) {
  return html`<div class="travel-way"><div class="travel-way-head">${statusMark(way.status)}${stepsOf(way)}</div>${quietReasonLine(way.condition, now)}${
    quietReasonList(way.reasons, now)
  }${methodLines(methodsOf(way), ids, now)}<div class="travel-words">${quietReasonLine(way.text, now)}</div></div>`;
}

// "From the wiki page …": the page and the section the route was read from, and the day it was read.
function sourceLine(source) {
  const url = isRecord(source) ? wikiPageUrl(source.page) : null;
  if (url === null) return '';
  return html`<button type="button" class="link travel-source" data-action="open-external" data-url="${url}">From the wiki page ${source.page}${
    isText(source.section) ? `, section ${source.section}` : ''
  }${Number.isFinite(source.checkedAt) ? `, read ${formatDay(source.checkedAt)}` : ''}</button>`;
}

// The route of a place drawn at index i. Nothing while the travel pages have not arrived (the
// card's notice names them); the line that says why there is none; else the suggestion (or that no
// way is known to be open), "Other ways (N)" with what it opens, and the fold of the locked ways.
function routeOf(route, i, open, card) {
  if (!isRecord(route)) return '';
  const { now } = card;
  if (isRecord(route.empty)) return html`<div class="travel-route">${quietReasonLine(route.empty, now)}</div>`;

  // The ids of the buttons of the unlocks, in one order whatever is open: the suggestion, the other
  // ways, the locked ways.
  let next = 0;
  const ids = () => `travel-have-${i}-${next++}`;
  const suggestion = isRecord(route.suggested) ? suggestedWay(route.suggested, route.suggestReason, ids, now) : quietReasonLine(route.suggestReason, now);
  next = isRecord(route.suggested) ? methodsOf(route.suggested).flatMap((method) => records(method.unlocks)).length : 0;
  const others = records(route.others);
  const intro = quietReasonLine(route.intro, now);
  const notes = quietReasonList(route.notes, now);
  const more = others.length > 0 || intro !== '' || notes !== '';
  const control = more
    ? html`<button type="button" class="fold-toggle travel-more" id="travel-place-${i}" data-action="travel-place" data-place="${i}" aria-expanded="${open ? 'true' : 'false'}"><span class="fold-sign" aria-hidden="true"></span>${
        others.length > 0 ? `Other ways (${others.length})` : NOTES_LABEL
      }</button>`
    : '';
  const opened = more && open
    ? html`<div class="travel-others">${intro === '' && notes === '' ? '' : html`<div class="travel-words">${intro}${notes}</div>`}${others.map((way) => otherWay(way, ids, now))}${sourceLine(route.source)}</div>`
    : '';
  next = waysOf(route).filter((way) => !records(route.locked).includes(way)).flatMap(methodsOf).flatMap((method) => records(method.unlocks)).length;
  const label = reasonText(route.lockedReason, now);
  const locked = label === '' ? '' : fold('routeLocked', label, card.folds.routeLocked === true, records(route.locked).map((way) => otherWay(way, ids, now)), 'travel-locked', String(i));
  // A route with nothing to open and nothing locked shows its source at once: where GearScape
  // reads no way, the page is where the wiki lists them.
  const source = !more && !isRecord(route.suggested) && label === '' ? sourceLine(route.source) : '';
  return html`<div class="travel-route">${suggestion}${source}${control}${opened}${locked}</div>`;
}

// One place as a row: its name and facts, its access and its notes, and, where it is given, its
// route. i: its index among the drawn places, null for a place drawn without its route.
function placeRow(place, i, card) {
  const { now } = card;
  return html`<div class="travel-place"><div class="travel-place-head">${placeName(place)}${placeFacts(place.facts)}</div>${quietReasonList(place.access, now)}${
    quietReasonList(place.notes, now)
  }${i === null ? '' : routeOf(place.route, i, isRecord(card.open) && card.open[place.key] === true, card)}</div>`;
}

// The notice of the wiki data that has not arrived, which a place without its route stands for:
// what is missing is named, and never said as "no way" or "no place" (D26). What is downloading
// now (loading: the first copy of travel-pages after a start, in the background) is said to be
// on its way; only the rest asks the player to look at the connection.
function missingNotice(missing, loading) {
  const coming = new Set(listOf(loading).filter(isText));
  const names = (list) => list.map(datasetLabel).join(', ');
  const waiting = listOf(missing).filter((name) => isText(name) && coming.has(name));
  const absent = listOf(missing).filter((name) => isText(name) && !coming.has(name));
  if (waiting.length === 0 && absent.length === 0) return '';
  const onItsWay = waiting.length === 0 ? '' : html`<div class="note-box">Some wiki data is still downloading: ${names(waiting)}. The places and ways below are shown without it until it arrives.</div>`;
  const notThere = absent.length === 0 ? '' : html`<div class="note-box">Some wiki data is not downloaded yet: ${names(absent)}. The places and ways below may be incomplete. Check the connection, then use Update wiki data under Settings.</div>`;
  return html`${onItsWay}${notThere}`;
}

const cardOf = (body) => html`<section class="card travel-card"><div class="card-header"><div class="card-title">${TITLE}</div></div><div class="travel-body">${body}</div></section>`;

// view: a TravelView, or null. state: { now, open: { [placeKey]: true }, folds: openFolds(...) }.
// failed: asking for the view threw. → the card; nothing for no view and no failure, and for a view
// that holds nothing to say.
export function gettingThere(view, state = {}, { failed = false } = {}) {
  if (failed === true) return cardOf(html`<div class="note-box">${FAILED}</div>`);
  if (!isRecord(view)) return '';
  const card = { now: state?.now, open: isRecord(state?.open) ? state.open : {}, folds: isRecord(state?.folds) ? state.folds : {} };
  const { now } = card;

  let index = 0;
  const groups = records(view.groups).filter((group) => records(group.places).length > 0);
  const grouped = groups.some((group) => isText(group.monster));
  const rows = groups.map((group) => html`${
    grouped ? html`<div class="slot-title travel-group-title">${isText(group.label) ? group.label : isText(group.monster) ? group.monster : WHOLE_TASK}</div>` : ''
  }<div class="travel-places">${records(group.places).map((place) => placeRow(place, index++, card))}</div>`);

  const lockedLabel = reasonText(view.lockedReason, now);
  const lockedPlaces = lockedLabel === ''
    ? ''
    : fold('placesLocked', lockedLabel, card.folds.placesLocked === true, html`<div class="travel-places">${records(view.lockedPlaces).map((place) => placeRow(place, null, card))}</div>`, 'travel-places-locked');
  const elsewhereLabel = isRecord(view.elsewhere) ? reasonText(view.elsewhere.reason, now) : '';
  const elsewhere = elsewhereLabel === '' || records(view.elsewhere.places).length === 0
    ? ''
    : fold('placesElsewhere', elsewhereLabel, card.folds.placesElsewhere === true, html`<div class="travel-places">${records(view.elsewhere.places).map((place) => placeRow(place, index++, card))}</div>`, 'travel-elsewhere');

  const parts = [missingNotice(view.missing, view.loading), quietReasonList(view.notes, now), ...rows, lockedPlaces, elsewhere].filter((part) => part !== '');
  return parts.length === 0 ? '' : cardOf(parts);
}
