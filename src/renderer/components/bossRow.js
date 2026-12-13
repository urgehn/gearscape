// Boss row: one boss of the list of the Bosses view, compact enough that a window shows many.
// One line holds what a row is found and compared by: the boss's portrait (RuneLite's icon of it,
// else the wiki's picture, else its initials) and the name, which together are the button that
// opens the boss, the state, the ladder tier, the kill count, how much of the gear the account's
// bank fills (with the picture of the weapon), the guide's rate and the control that shows what
// is behind the row. For a boss that is not ready a second line says why: the reason of its state, then
// every blocker and every unknown, each sentence once, inline. One reason alone hid the others
// (Kraken showed the Slayer level and not the missing task). What speaks for the boss, what to
// mind and the recommended levels are behind the row's "more" control, and everything is in
// full on the boss's own page.
//
// The row only lays out. Its sentences are reasons of the catalogue, quiet (the mark of their
// source instead of a tag); the facts of the first line are numbers with a short label, and
// each shows the sentence it stands for on a card under the pointer (tooltips.js). What only
// the Bosses view knows (its badges, its buttons, what is behind the control) is handed in.
import '../styles/boss-rows.css';
import { formatGp, formatNumber } from '../../shared/format.js';
import { reason } from '../../shared/setup/reasons.js';
import { html } from '../html.js';
import { bossPortrait } from './bossPortrait.js';
import { itemIcon } from './itemIcon.js';
import { quietReasonLine } from './reasonLine.js';
import { describedBy, tipCard, tipFor } from './tipCard.js';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const sameReason = (a, b) => a === b || JSON.stringify([a.code, a.params]) === JSON.stringify([b.code, b.params]);

// The first reason of `code` among the lists of a row: what a fact of the first line stands
// for. null where the row holds none.
const reasonOf = (row, code) => [...listOf(row.positives), ...listOf(row.cautions)].find((entry) => entry?.code === code) ?? null;

// row: a row of a BossListView. → the reasons of its second line: for a boss that is not ready,
// the reason of its state, then every blocker and every unknown, each once; none for one that is
// ready. The Bosses view leaves these out of what is behind the "more" control.
export function whyOf(row) {
  if (row?.state === 'ready') return [];
  const said = [];
  for (const entry of [row?.stateReason, ...listOf(row?.blockers), ...listOf(row?.unknowns)]) {
    if (isRecord(entry) && !said.some((other) => sameReason(other, entry))) said.push(entry);
  }
  return said;
}

// The facts of the first line, and their cards. Each is a number with a short label; a number
// that is not known is a dash, never 0, and a fact the row does not have is left out. A fact
// whose sentence the row holds shows it on its card; a kill count that is not known has none, as
// "No kills recorded" under a dash says nothing the dash does not. kinds: the facts to show, of
// 'kc', 'ca' (the Combat Achievements done there), 'gear' and 'gp'. withCards: false draws the
// facts alone, where their sentences stand in full on the page (the page of one boss).
// → { facts, cards }: the facts as one element, and their cards, which stand after the line.
export function bossFacts(row, now, kinds = ['kc', 'gear', 'gp'], withCards = true) {
  const facts = [];
  const cards = [];
  const fact = (name, className, title, reason, inside) => {
    const line = withCards ? quietReasonLine(reason, now) : '';
    if (line === '') {
      facts.push(html`<span class="boss-fact ${className}">${inside}</span>`);
      return;
    }
    const id = `tip-boss-${row.key}-${name}`;
    facts.push(html`<span class="boss-fact ${className}" ${tipFor(id)} ${describedBy(id)}>${inside}</span>`);
    cards.push(tipCard(id, { label: row.name, name: title, body: line }));
  };
  const experience = isRecord(row.experience) ? row.experience : null;
  if (experience !== null && kinds.includes('kc')) {
    const known = Number.isFinite(experience.kc);
    fact('kc', 'boss-fact-kc', 'Kill count', known ? experience.reason : null, html`<span class="boss-fact-label">KC</span>${formatNumber(experience.kc)}`);
  }
  const ca = isRecord(experience?.ca) && Number.isInteger(experience.ca.done) && Number.isInteger(experience.ca.total) ? experience.ca : null;
  if (ca !== null && kinds.includes('ca')) {
    fact('ca', 'boss-fact-ca', 'Combat Achievements', reason('CA_PROGRESS', { done: ca.done, total: ca.total }), html`<span class="boss-fact-label">CA</span>${ca.done}/${ca.total}`);
  }
  const gear = isRecord(row.gear) ? row.gear : null;
  if (gear !== null && Number.isInteger(gear.filled) && Number.isInteger(gear.listed) && kinds.includes('gear')) {
    const weapon = isRecord(gear.weapon) ? gear.weapon : null;
    fact('gear', 'boss-fact-gear', 'Gear', reasonOf(row, 'GEAR_OK') ?? reasonOf(row, 'GEAR_GAP'), html`${
      weapon === null ? '' : itemIcon({ name: weapon.name, image: weapon.image })
    }<span class="boss-fact-label">Gear</span>${gear.filled}/${gear.listed}`);
  }
  const guide = isRecord(row.guide) ? row.guide : null;
  if (guide !== null && Number.isFinite(guide.gpPerHour) && kinds.includes('gp')) {
    fact('gp', 'boss-fact-gp', 'Wiki guide rate', guide.reason, html`<span class="boss-fact-label">GP</span>${formatGp(guide.gpPerHour)}/h`);
  }
  return { facts: facts.length === 0 ? '' : html`<span class="boss-facts">${facts}</span>`, cards };
}

// The portrait and the name of a boss as one button that opens it (the action 'open-boss' of the
// view that draws it). The name is what a player clicks first.
export function openButton(row, action = 'open-boss') {
  return html`<button type="button" class="boss-open" data-action="${action}" data-boss="${row.key}">${bossPortrait(row, 'row')}<span class="boss-name">${row.name}</span></button>`;
}

// The star that marks a boss as a favorite: a toggle whose pressed state is whether the boss is
// starred now. Both a list row and the boss's own page show it; it fires 'boss-favorite' with the
// boss key, which adds the boss to the starred list of the settings or takes it out.
export function favoriteStar(row, favorite, action = 'boss-favorite') {
  const label = favorite ? `Remove ${row.name} from favorites` : `Add ${row.name} to favorites`;
  return html`<button type="button" class="boss-fav${favorite ? ' boss-fav-on' : ''}" data-action="${action}" data-boss="${row.key}" aria-pressed="${favorite ? 'true' : 'false'}" aria-label="${label}"><span class="boss-fav-star" aria-hidden="true"></span></button>`;
}

// row: a row of a BossListView. parts:
//   now      epoch milliseconds, for a sentence that states an age
//   open     whether what is behind the control is shown
//   full     the row stands on the surface of a card: the boss is ready or needs care
//   favorite the boss is starred: the row's star is shown pressed
//   badges   the state and the tier, as the view draws them
//   body     what is behind the control, drawn only while it is open
// → markup of the row, with the id 'boss-row-<key>'. The name opens the boss; the one other
// control of the row shows what is behind it.
export function compactRow(row, { now, open = false, full = false, favorite = false, badges = '', body = '' }) {
  const why = whyOf(row).map((entry) => quietReasonLine(entry, now)).filter((line) => line !== '');
  const { facts, cards } = bossFacts(row, now);
  return html`<section class="boss-row${full ? ' boss-row-full' : ''}${open ? ' boss-row-open' : ''}" id="boss-row-${row.key}"><div class="boss-head">${openButton(row)}${badges}${facts}<span class="boss-actions">${favoriteStar(row, favorite)}<button type="button" class="btn btn-sm boss-more-btn" id="boss-more-${row.key}" data-action="boss-more" data-boss="${row.key}" aria-expanded="${open ? 'true' : 'false'}" aria-label="${open ? 'Less' : 'More'} about ${row.name}"><span class="boss-more-sign" aria-hidden="true"></span></button></span></div>${
    why.length === 0 ? '' : html`<div class="boss-why">${why}</div>`
  }${open ? html`<div class="boss-more">${body}</div>` : ''}${cards}</section>`;
}
