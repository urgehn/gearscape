// Item icon: the inventory sprite of an item, loaded straight from the OSRS
// Wiki by the file name the equipment data gives for it.

import { html } from '../html.js';

const WIKI_IMAGES = 'https://oldschool.runescape.wiki/images/';

// Inventory sprites are at most 36 by 32 pixels. A fixed box keeps the layout
// still while the images arrive.
const WIDTH = 36;
const HEIGHT = 32;

// `image` is a wiki file name such as "Abyssal whip.png". The wiki stores it
// with underscores. Encoding the rest keeps a file name from the data inside
// the images folder, whatever characters it holds.
export function wikiImageUrl(image) {
  return WIKI_IMAGES + encodeURIComponent(image.replaceAll(' ', '_'));
}

// family: anything with a `name` and an `image`, such as an OwnedFamily.
export function itemIcon(family) {
  const name = family?.name ?? '';
  const image = family?.image;
  if (typeof image !== 'string' || image === '') {
    // No file name, no request: an empty box of the same size holds the place.
    return html`<span class="item-icon item-icon-none" role="img" aria-label="${name}"></span>`;
  }
  return html`<img class="item-icon" src="${wikiImageUrl(image)}" alt="${name}" width="${WIDTH}" height="${HEIGHT}" loading="lazy">`;
}
