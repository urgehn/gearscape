// Sources: where every section of the active account came from and how old it is, in one place.
// The sync status of the top bar opens it (renderer/index.js). The views show a chip only where a
// section is older than a day (freshnessChip.js, staleChip); the quiet mark of a sentence's source
// stays where it is, and the full tags on the page of one boss.
import '../styles/sources.css';
import { html } from '../html.js';
import { ageText, isStale, sourceLabel } from './freshnessChip.js';

// The sections an account can hold, in the order the panel lists them: [key, label].
export const SECTION_LABELS = Object.freeze([
  ['skills', 'Skills'],
  ['activities', 'Kill counts'],
  ['bank', 'Bank'],
  ['inventory', 'Inventory'],
  ['equipment', 'Worn gear'],
  ['storage', 'Storage'],
  ['quests', 'Quests'],
  ['diaries', 'Diaries'],
  ['ca', 'Combat achievements'],
  ['slayer', 'Slayer'],
  ['rlKillcount', 'RuneLite kill counts'],
  ['rlPersonalBest', 'Personal bests'],
].map((entry) => Object.freeze(entry)));

const TITLE = 'Sources';
const NOT_SYNCED = 'not synced';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// account: { sections: { [key]: { source, at } } } of the active account (what the chip loads),
// or null. → the sections it holds, as [key, label, { source, at }], in the order of the panel.
// A section of no source and no moment is not held.
export function heldSections(account) {
  const sections = isRecord(account?.sections) ? account.sections : {};
  return SECTION_LABELS.filter(([key]) => isRecord(sections[key]) && (typeof sections[key].source === 'string' || Number.isFinite(sections[key].at))).map(([key, label]) => [key, label, sections[key]]);
}

// account: as heldSections takes it, or null while no account is shown. now: epoch milliseconds.
// → the panel: one row per section the account can hold, with where its data came from and how
// old it is, a dot that says whether it is older than a day, and "not synced" for one it does not
// hold. Without an account it says so in a line.
export function sourcesPanel(account, now) {
  if (!isRecord(account)) {
    return html`<div class="sources-panel" role="dialog" aria-label="${TITLE}"><div class="sources-title">${TITLE}</div><div class="sources-none">No account is shown yet.</div></div>`;
  }
  const held = new Map(heldSections(account).map(([key, , section]) => [key, section]));
  return html`<div class="sources-panel" role="dialog" aria-label="${TITLE}"><div class="sources-title">${TITLE}</div><table class="sources-table"><tbody>${SECTION_LABELS.map(([key, label]) => {
    const section = held.get(key);
    if (section === undefined) return html`<tr class="sources-missing"><th scope="row">${label}</th><td colspan="2">${NOT_SYNCED}</td></tr>`;
    return html`<tr${isStale(section.at, now) ? html` class="sources-old"` : ''}><th scope="row">${label}</th><td>${sourceLabel(section.source)}</td><td class="sources-age">${ageText(section.source, section.at, now)}</td></tr>`;
  })}</tbody></table></div>`;
}
