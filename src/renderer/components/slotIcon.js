// Slot icon: the wiki's picture of an empty slot of the game's equipment panel (the faint helmet,
// cape, sword and so on). The setup doll draws it in a slot that holds nothing; the full list of
// a setup and the Bank view put it next to the name of a slot, so a slot is found by the same
// picture the game shows for it.
import { html } from '../html.js';
import { wikiImageUrl } from './itemIcon.js';

// The wiki's file of each slot's picture.
export const SLOT_SILHOUETTES = Object.freeze({
  head: 'Head slot.png',
  cape: 'Cape slot.png',
  neck: 'Neck slot.png',
  ammo: 'Ammo slot.png',
  weapon: 'Weapon slot.png',
  body: 'Body slot.png',
  shield: 'Shield slot.png',
  legs: 'Legs slot.png',
  hands: 'Hands slot.png',
  feet: 'Feet slot.png',
  ring: 'Ring slot.png',
});

// slot: a worn slot. className: 'doll-silhouette' (in a slot of the doll, 36 by 36) or
// 'slot-icon' (next to a name). → the picture, for the eye only (the name stands beside it);
// nothing for a slot the game has no picture of, such as a list of two-handed weapons.
export function slotSilhouette(slot, className = 'slot-icon') {
  if (typeof slot !== 'string' || !Object.hasOwn(SLOT_SILHOUETTES, slot)) return '';
  return html`<img class="${className}" src="${wikiImageUrl(SLOT_SILHOUETTES[slot])}" alt="" width="36" height="36" loading="lazy">`;
}
