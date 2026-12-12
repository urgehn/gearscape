// Item icon: the inventory sprite of an item, loaded straight from the OSRS
// Wiki by the file name the equipment data gives for it.
//
// Behind the picture stands its stand-in: the item's initials in a quiet box of the same size.
// It is hidden while the picture is there and takes its place when the wiki cannot deliver it
// (renderer/index.js marks such a picture `is-missing`), so a slot never shows a broken image
// and never a made-up one. An item the data names no file for gets the box at once.

import { html } from '../html.js';

const WIKI_IMAGES = 'https://oldschool.runescape.wiki/images/';

// Inventory sprites are at most 36 by 32 pixels. A fixed box keeps the layout
// still while the images arrive; the sprite is drawn at its own size inside it.
const WIDTH = 36;
const HEIGHT = 32;

// `image` is a wiki file name such as "Abyssal whip.png". The wiki stores it
// with underscores. Encoding the rest keeps a file name from the data inside
// the images folder, whatever characters it holds.
export function wikiImageUrl(image) {
  return WIKI_IMAGES + encodeURIComponent(image.replaceAll(' ', '_'));
}

// The wiki's copy of a picture scaled to `width` pixels, with the picture's own height to width:
// MediaWiki makes it at /images/thumb/<file>/<width>px-<file> (asked of the OSRS Wiki on
// 2026-10-14: "Phantom Muspah (ranged).png" at 64 came back as a PNG of 64 by 64). For a big
// picture drawn small, such as a boss's render of a thousand pixels and more.
export function wikiThumbUrl(image, width) {
  const file = encodeURIComponent(image.replaceAll(' ', '_'));
  return `${WIKI_IMAGES}thumb/${file}/${width}px-${file}`;
}

// What a picture the wiki could not deliver does; renderer/index.js calls it for every one. A
// picture that names the wiki's file itself as well (`data-full`: a boss's portrait, whose copy
// at its size was not served) asks for that file, once. Any other is marked `is-missing`, and
// the box or tile it stands in shows the initials in its place. image: the element.
export function pictureFailed(image) {
  const full = image.dataset?.full;
  if (typeof full === 'string' && full !== '') {
    delete image.dataset.full;
    image.src = full;
    return;
  }
  image.classList.add('is-missing');
}

// How long after a picture failed it is asked for again, in milliseconds. A connection that was away for a
// moment must not leave the initials in its place for as long as the app is open.
export const RETRY_AFTER_MS = [3_000, 15_000, 60_000];

// Asks again for the pictures pictureFailed() marked missing, and shows each once it is there.
// load: (url) → Promise, resolved once the picture of that address has arrived. wait: (ms) → Promise.
// → (image) → Promise, settled when the picture is shown or given up. An address is asked for once for
// all the pictures that wait for it, at most RETRY_AFTER_MS.length times while the app is open.
export function createPictureRetry({ load, wait }) {
  const asked = new Map(); // address → Promise<boolean>: whether it came at last

  async function ask(url) {
    for (const ms of RETRY_AFTER_MS) {
      await wait(ms);
      try {
        await load(url);
        return true;
      } catch {
        // Not there yet.
      }
    }
    return false;
  }

  return async function retry(image) {
    const url = image.src;
    if (typeof url !== 'string' || !url.startsWith(WIKI_IMAGES)) return;
    if (!asked.has(url)) asked.set(url, ask(url));
    if (!(await asked.get(url)) || image.src !== url || image.isConnected === false) return;
    image.src = url;
    image.classList.remove('is-missing');
  };
}

// → the letters that stand for an item without a picture: the first letter or digit of each of
// its first two words, in capitals ("Rune crossbow" → "RC", "Dharok's greataxe" → "DG"). What
// stands in brackets is a version and is left out. '?' for a name that has no such letter.
export function initialsOf(name) {
  const words = String(name ?? '')
    .replace(/\([^)]*\)/g, ' ')
    .split(/[\s/_-]+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+/u, ''))
    .filter((word) => word !== '');
  const letters = words.slice(0, 2).map((word) => [...word][0].toUpperCase()).join('');
  return letters === '' ? '?' : letters;
}

// family: anything with a `name` and an `image`, such as an OwnedFamily.
export function itemIcon(family) {
  const name = family?.name ?? '';
  const image = family?.image;
  const initials = initialsOf(name);
  if (typeof image !== 'string' || image === '') {
    // No file name, no request: the initials in a box of the same size hold the place.
    return html`<span class="item-icon item-icon-none" role="img" aria-label="${name}">${initials}</span>`;
  }
  return html`<img class="item-icon" src="${wikiImageUrl(image)}" alt="${name}" width="${WIDTH}" height="${HEIGHT}" loading="lazy"><span class="item-initials" aria-hidden="true">${initials}</span>`;
}
