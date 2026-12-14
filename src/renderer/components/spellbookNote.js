// Spellbook note: which spellbook the setup's rune pouch is for, and what the spells do. It reads
// the curated note the main process puts on the SetupView (view.pouchNote, bosses/pouchNote.js) and
// shows a short line next to the prayer, so the player knows which book to be on before the fight.
// Most pouches are a utility (thralls on Arceuus, a Shadow spell to stun on Ancient), not the
// attacking style. It draws nothing where no note is curated, and never invents one.

import { html } from '../html.js';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';

// view: a SetupView. → the body of the block headed "Spellbook" (its heading is the block's or the
// column's, as PRAYER and INVENTORY are headed): the spellbook in bold with the pouch's purpose
// beside it. '' where there is no curated note.
export function spellbookNote(view) {
  const note = view?.pouchNote;
  if (!isRecord(note) || !isText(note.spellbook)) return '';
  const purpose = isText(note.purpose) ? note.purpose : '';
  return html`<div class="spellbook-note"><span class="spellbook-name">${note.spellbook}</span>${
    purpose === '' ? '' : html`<span class="spellbook-purpose">${purpose}</span>`
  }</div>`;
}
