// Boss icon: RuneLite's small picture of a boss, as its Hiscore panel drew one for every boss of
// the hiscores: pixel art of 24 by 22 pixels. The icons were copied from RuneLite's repository at
// one commit (scripts/data/fetch-boss-icons.mjs) and come with the app, so the page asks nobody
// for them. Which boss has which is the table boss-icons.json, by the boss's key and by its name
// on the hiscores; seven bosses came after RuneLite stopped keeping the icons as files and have
// none. RuneLite's license (BSD 2-Clause) is shown under Settings > About.
//
// An icon is drawn at its own size or a whole multiple of it, with hard pixels (boss-icon.css):
// pixel art scaled by a fraction gets pixels of two widths. It is decoration, as the portrait is:
// the boss's name stands next to it.
//
// What the bundler makes of a picture is its own business, and only renderer/index.js imports
// pictures (page.test.js). It hands over the address of each bundled icon by its file name, once,
// before the first view is drawn (useBossIcons). Until then, and in a test that hands over none,
// no boss has an icon, and what would draw one draws what it draws for a boss without one.
import '../styles/boss-icon.css';
import bossIcons from '../../shared/data/boss-icons.json';
import { html } from '../html.js';

const isText = (value) => typeof value === 'string' && value !== '';
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// The rows of the table that name a file, by boss key and by hiscores name.
const ROWS = bossIcons.rows.filter((row) => isText(row.file));
const BY_KEY = new Map(ROWS.map((row) => [row.key, row]));
const BY_HISCORES = new Map(ROWS.map((row) => [row.hiscores, row]));
// The files the table names: what a smoke run checks the build for.
export const BOSS_ICON_FILES = Object.freeze([...new Set(ROWS.map((row) => row.file))]);
// RuneLite's license of the icons: { name, copyright, file, text }. Its conditions ask that the
// copyright line, the conditions and the disclaimer come with every copy (Settings > About).
export const BOSS_ICON_LICENSE = Object.freeze({ ...bossIcons.license });

// The address of each bundled icon by its file name.
let addresses = new Map();

// files: { [file name]: address }, the bundled copies of the icons. Replaces what was handed over
// before; an entry whose address is no text is left out.
export function useBossIcons(files) {
  addresses = new Map(Object.entries(isRecord(files) ? files : {}).filter(([, address]) => isText(address)));
}

function iconOf(row) {
  const src = row === undefined ? undefined : addresses.get(row.file);
  return isText(src) ? { src, width: row.width, height: row.height } : null;
}

// key: a boss key of boss-keys.json. → { src, width, height }: the address of the bundled icon of
// the boss and its size in pixels; null for a boss RuneLite has no icon of.
export const bossIconOf = (key) => (isText(key) ? iconOf(BY_KEY.get(key)) : null);

// name: an entry of the hiscores as they name it ("Kree'Arra"). → as bossIconOf; null for an
// entry that is no boss (a clue scroll, a minigame).
export const bossIconOfHiscores = (name) => (isText(name) ? iconOf(BY_HISCORES.get(name)) : null);

// icon: from bossIconOf. room: the side of the square it is to fit, in pixels. → the largest whole
// number of times the icon fits, and at least 1.
export function iconScale(icon, room) {
  const fits = Math.floor(Math.min(room / icon.width, room / icon.height));
  return Number.isFinite(fits) && fits > 1 ? fits : 1;
}

// icon: from bossIconOf. scale: a whole number. → markup of the icon `scale` times its own size,
// loaded lazily as the wiki's pictures are. The file comes with the app: one that waits behind
// the wiki's picture in the head of a boss (boss-portrait.css) costs nothing while it waits.
export function bossIconImg(icon, scale = 1) {
  const times = Number.isInteger(scale) && scale > 1 ? scale : 1;
  return html`<img class="boss-icon" src="${icon.src}" alt="" width="${icon.width * times}" height="${icon.height * times}" loading="lazy" decoding="async">`;
}
