// Boss portrait: the picture the wiki's page "Boss" shows of a boss, on a quiet dark tile of a
// fixed size: a small one at the start of a row of the boss list, a larger one in the head of a
// boss's own page. The tile keeps its size while the picture arrives, so nothing moves.
//
// The wiki's pictures of bosses are renders of a thousand pixels and more, so the tile asks for
// the wiki's copy at twice its own width (wikiThumbUrl), sharp at a display scale of 200 %. Should
// the wiki not serve that copy, the picture asks once for the file itself (`data-full`, read by
// pictureFailed in itemIcon.js); where that fails too, the tile shows the boss's initials, as
// the box of an item does. A boss the page shows no picture of gets its initials at once: no
// picture of another boss stands in for it.
import '../styles/boss-portrait.css';
import { html } from '../html.js';
import { initialsOf, wikiImageUrl, wikiThumbUrl } from './itemIcon.js';

// The two tiles: in a row of the list and in the head of a boss, each with its width and height
// in CSS pixels. The class is written out in full: the stylesheet check looks for each class
// name in the source.
export const PORTRAIT_SIZES = Object.freeze({ row: 32, head: 64 });
const TILE_CLASSES = { row: 'boss-portrait-row', head: 'boss-portrait-head' };
// The copy of the wiki is this many times as wide as the tile.
const SHARPNESS = 2;

// The small words of a name stand for nothing on the tile: Theatre of Blood is "TB".
const SMALL_WORDS = /(?<![\p{L}\p{N}'])(?:of|the)(?![\p{L}\p{N}'])/giu;

// → the letters of a boss without a picture, as initialsOf() makes them for an item, without
// "of" and "the" ("Chambers of Xeric" → "CX", "Vet'ion" → "V").
export function bossInitials(name) {
  const text = String(name ?? '');
  const shortened = text.replace(SMALL_WORDS, ' ');
  return initialsOf(shortened.trim() === '' ? text : shortened);
}

// name: the boss's name, the picture's alternative text. image: the wiki file of its picture,
// null for none. size: 'row' | 'head'. → markup of the tile.
export function bossPortrait(name, image, size = 'row') {
  const box = Object.hasOwn(PORTRAIT_SIZES, size) ? size : 'row';
  const side = PORTRAIT_SIZES[box];
  const initials = bossInitials(name);
  if (typeof image !== 'string' || image.trim() === '') {
    return html`<span class="boss-portrait ${TILE_CLASSES[box]} boss-portrait-none" role="img" aria-label="${name}"><span class="boss-initials">${initials}</span></span>`;
  }
  return html`<span class="boss-portrait ${TILE_CLASSES[box]}"><img class="boss-portrait-img" src="${wikiThumbUrl(image, side * SHARPNESS)}" data-full="${wikiImageUrl(image)}" alt="${name}" width="${side}" height="${side}" loading="lazy" decoding="async"><span class="boss-initials" aria-hidden="true">${initials}</span></span>`;
}
