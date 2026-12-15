// Boss portrait: a picture of a boss on a quiet dark tile of a fixed size: a small one at the start
// of a row of the boss list, a larger one in the head of a boss's own page. The tile keeps its
// size while the picture arrives, so nothing moves.
//
// Two pictures can stand on it: RuneLite's icon of the boss (bossIcon.js), pixel art that comes
// with the app, and the wiki's picture of the boss (the catalogue's `image`), a render that the
// wiki delivers. The small tile is the place of the icon, which RuneLite drew in its own list of
// the hiscores at that size; the larger one shows the render. Each tile takes the other picture
// where it has none of its own, and the boss's initials where neither arrives:
//
//   in a row     RuneLite's icon at its own size, else the wiki's picture, else the initials
//   in the head  the wiki's picture, else RuneLite's icon scaled by a whole number, else the
//                initials
//
// A picture that waits behind another (the icon behind the wiki's picture in the head) is shown
// where the first was not delivered (boss-portrait.css). The wiki's pictures are renders of a
// thousand pixels and more, so the tile asks for the wiki's copy at twice its own width
// (wikiThumbUrl), sharp at a display scale of 200 %. Should the wiki not serve that copy, the
// picture asks once for the file itself (`data-full`, read by pictureFailed in itemIcon.js);
// where that fails too, the next picture or the initials take its place, as in the box of an item.
// No picture of another boss stands in for a boss's own (the one exception is the catalogue's:
// Phosani's Nightmare). Neither does a GIF: the wiki's copies of one move, and nothing loops on a
// page but the light of a loading block.
//
// The tile is decoration in every state: the boss's name stands next to it, in the row and in
// the head, and is what a screen reader reads, once.
import '../styles/boss-portrait.css';
import { html } from '../html.js';
import { bossIconImg, bossIconOf, iconScale } from './bossIcon.js';
import { initialsOf, wikiImageUrl, wikiThumbUrl } from './itemIcon.js';

// The two tiles: in a row of the list and in the head of a boss, each with its width and height
// in CSS pixels. The class is written out in full: the stylesheet check looks for each class
// name in the source.
// The card of the grid of the list is 90 px high and as wide as its tile (boss-portrait.css).
export const PORTRAIT_SIZES = Object.freeze({ row: 32, head: 64, card: 90 });
const TILE_CLASSES = { row: 'boss-portrait-row', head: 'boss-portrait-head', card: 'boss-portrait-card' };
// The edge of the tile (boss-portrait.css): a picture stands inside it.
export const TILE_BORDER = 1;
// The copy of the wiki is this many times as wide as the tile.
const SHARPNESS = 2;

// The small words of a name stand for nothing on the tile: Theatre of Blood is "TB".
const SMALL_WORDS = /(?<![\p{L}\p{N}'])(?:of|the)(?![\p{L}\p{N}'])/giu;
// A picture that moves: the wiki's copies of a GIF are GIFs that loop.
const MOVING = /\.gif$/i;

// → the letters of a boss without a picture, as initialsOf() makes them for an item, without
// "of" and "the" ("Chambers of Xeric" → "CX", "Vet'ion" → "V").
export function bossInitials(name) {
  const text = String(name ?? '');
  const shortened = text.replace(SMALL_WORDS, ' ');
  return initialsOf(shortened.trim() === '' ? text : shortened);
}

// → whether the tile shows `image`: a file name of a picture that stands still.
const isPortrait = (image) => typeof image === 'string' && image.trim() !== '' && !MOVING.test(image.trim());

// The wiki's picture of a boss on a tile of `side` pixels.
function wikiPicture(image, side) {
  const file = image.trim();
  return html`<img class="boss-portrait-img" src="${wikiThumbUrl(file, side * SHARPNESS)}" data-full="${wikiImageUrl(file)}" alt="" width="${side}" height="${side}" loading="lazy" decoding="async">`;
}

// boss: { key, name, image }, a row of the boss list or the boss of its page: its key (for
// RuneLite's icon), its name (for its initials) and the wiki file of its picture (null for none).
// size: 'row' | 'head' | 'card' (the card draws as the head does: the wiki's render first).
// → markup of the tile.
export function bossPortrait(boss, size = 'row') {
  const box = Object.hasOwn(PORTRAIT_SIZES, size) ? size : 'row';
  const side = PORTRAIT_SIZES[box];
  const initials = bossInitials(boss?.name);
  const icon = bossIconOf(boss?.key);
  const wiki = isPortrait(boss?.image) ? wikiPicture(boss.image, side) : null;
  // A row draws only the icon where there is one: it comes with the app, and a render of the
  // wiki waiting behind it would never be needed.
  const pictures =
    box === 'row'
      ? [icon === null ? wiki : bossIconImg(icon, 1)]
      : [wiki, icon === null ? null : bossIconImg(icon, iconScale(icon, side - 2 * TILE_BORDER))];
  const shown = pictures.filter((picture) => picture !== null);
  if (shown.length === 0) {
    return html`<span class="boss-portrait ${TILE_CLASSES[box]} boss-portrait-none" aria-hidden="true"><span class="boss-initials">${initials}</span></span>`;
  }
  return html`<span class="boss-portrait ${TILE_CLASSES[box]}" aria-hidden="true">${shown}<span class="boss-initials">${initials}</span></span>`;
}
