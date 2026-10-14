// Boss row: one boss of the list of the Bosses view, compact enough that a window shows many.
// One line holds what a row is found and compared by: the name, the state, the ladder tier, the
// kill count, how much of the gear the account's bank fills (with the picture of the weapon),
// the guide's rate and the buttons. A second line holds the one reason that decided the state,
// for a boss that is not ready. Everything else the list knows of the boss (every reason, the
// recommended levels) is behind the row's "more" control, and in full on the boss's own page.
//
// The row only lays out. Its sentences are reasons of the catalogue, quiet (the mark of their
// source instead of a tag); the facts of the first line are numbers with a short label, and
// each names the sentence it stands for under the pointer. What only the Bosses view knows (its
// badges, its buttons, what is behind the control) is handed in.
import '../styles/boss-rows.css';
import { formatGp, formatNumber } from '../../shared/format.js';
import { html } from '../html.js';
import { itemIcon } from './itemIcon.js';
import { quietReasonLine, reasonText } from './reasonLine.js';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);

// The sentence of the first reason of `code` among the lists of a row: what a fact of the first
// line stands for. '' where the row holds none.
function sentenceOf(row, code, now) {
  const found = [...listOf(row.positives), ...listOf(row.cautions)].find((entry) => entry?.code === code);
  return found === undefined ? '' : reasonText(found, now);
}

// The facts of the first line. Each is a number with a short label; a number that is not known
// is a dash, never 0, and a fact the row does not have is left out.
function factsOf(row, now) {
  const facts = [];
  const experience = isRecord(row.experience) ? row.experience : null;
  if (experience !== null) {
    facts.push(html`<span class="boss-fact boss-fact-kc" title="${reasonText(experience.reason, now)}"><span class="boss-fact-label">KC</span>${formatNumber(experience.kc)}</span>`);
  }
  const gear = isRecord(row.gear) ? row.gear : null;
  if (gear !== null && Number.isInteger(gear.filled) && Number.isInteger(gear.listed)) {
    const weapon = isRecord(gear.weapon) ? gear.weapon : null;
    const said = sentenceOf(row, 'GEAR_OK', now) || sentenceOf(row, 'GEAR_GAP', now);
    facts.push(html`<span class="boss-fact boss-fact-gear"${said === '' ? '' : html` title="${said}"`}>${
      weapon === null ? '' : itemIcon({ name: weapon.name, image: weapon.image })
    }<span class="boss-fact-label">Gear</span>${gear.filled}/${gear.listed}</span>`);
  }
  const guide = isRecord(row.guide) ? row.guide : null;
  if (guide !== null && Number.isFinite(guide.gpPerHour)) {
    facts.push(html`<span class="boss-fact boss-fact-gp" title="${reasonText(guide.reason, now)}"><span class="boss-fact-label">GP</span>${formatGp(guide.gpPerHour)}/h</span>`);
  }
  return facts.length === 0 ? '' : html`<span class="boss-facts">${facts}</span>`;
}

// row: a row of a BossListView. parts:
//   now      epoch milliseconds, for a sentence that states an age
//   open     whether what is behind the control is shown
//   full     the row stands on the surface of a card: the boss is ready or needs care
//   badges   the state and the tier, as the view draws them
//   actions  the buttons of the row (open the boss, its wiki page)
//   ready    whether the boss is ready: a row that is not says the reason of its state
//   body     what is behind the control, drawn only while it is open
// → markup of the row, with the id 'boss-row-<key>'.
export function compactRow(row, { now, open = false, full = false, badges = '', actions = '', ready = false, body = '' }) {
  const why = ready ? '' : quietReasonLine(row.stateReason, now);
  return html`<section class="boss-row${full ? ' boss-row-full' : ''}${open ? ' boss-row-open' : ''}" id="boss-row-${row.key}"><div class="boss-head"><span class="boss-name">${row.name}</span>${badges}${factsOf(row, now)}<span class="boss-actions">${actions}<button type="button" class="btn btn-sm boss-more-btn" id="boss-more-${row.key}" data-action="boss-more" data-boss="${row.key}" aria-expanded="${open ? 'true' : 'false'}" aria-label="${open ? 'Less' : 'More'} about ${row.name}"><span class="boss-more-sign" aria-hidden="true"></span></button></span></div>${
    why === '' ? '' : html`<div class="boss-why">${why}</div>`
  }${open ? html`<div class="boss-more">${body}</div>` : ''}</section>`;
}
