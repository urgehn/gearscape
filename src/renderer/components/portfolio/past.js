// Gear the player has records of and no copy any more: a closed fold, each item with its page.
import { formatGp, formatNumber } from '../../../shared/format.js';
import { html } from '../../html.js';
import { fold, foldOpen } from '../fold.js';
import { itemIcon } from '../itemIcon.js';
import { gearName } from './card.js';

// What became of it. A sale of which nobody knows what the gear had cost earned nothing that could be said.
function soldText({ realized, soldUnknown }) {
  const unknown = soldUnknown > 0 ? `Sold ${formatNumber(soldUnknown)} without a known purchase price` : null;
  if (realized === null) return unknown ?? 'No sale recorded';
  return `Earned ${realized > 0 ? '+' : ''}${formatGp(realized)} after tax${unknown === null ? '' : `. ${unknown}`}`;
}

export function pastGear({ past }, state) {
  if (past.length === 0) return '';
  const rows = past.map((item) => html`<li class="gear-past-row">${itemIcon(item)}${gearName(item.key, item.name, 'past')}<span class="gear-past-sold">${soldText(item)}</span></li>`);
  return fold('gearPast', `No longer in your bank (${formatNumber(past.length)})`, foldOpen(state, 'gearPast'), html`<ul class="gear-past">${rows}</ul>`, 'gear-fold');
}
