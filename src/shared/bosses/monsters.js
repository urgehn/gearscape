// Monster rows: turns the rows of the wiki's infobox_monster bucket (one row is one version of
// one monster page) into MonsterRows and cleans their Slayer fields (amendment 11.1), fills in
// monster attributes from the DPS calculator's monsters where the bucket did not give them, and
// says which attribute a group of rows has in common (amendment 11.3).
//
// MonsterRow { page, sub, name, ids: [int], combatLevel: int|null, slayerLevel: int|null,
//              slayerXp: number|null, categories: [string], assignedBy: [string],
//              attributes: [string]|null, attacks: [Attack]|null, isDefault: boolean }
// `sub` is the page with its version ("Vorkath#Post-quest"). `attributes` is null when they
// are not known, which is not the same as a monster that has none. `attacks` is what the monster
// attacks with (attacksOf() of attacks.js): null where the wiki says nothing, [] for a monster
// that does not attack. A row of a monsters file cached before the field was read has no
// `attacks` at all (isCurrentMonsters()).

import { plainText } from '../setup/wikitext.js';
import { attacksOf } from './attacks.js';

// The Slayer masters the bucket names. Its values come in mixed case and with junk ("None",
// "No") among them, so anything outside this list is dropped.
const MASTERS = new Set([
  'turael', 'spria', 'mazchna', 'vannaka', 'chaeldar', 'konar', 'nieve', 'steve', 'duradel', 'krystilia', 'mortimer', 'kuradal',
]);
const MASTER_ALIASES = new Map([['konar quo maten', 'konar']]);

// What the bucket holds where a monster has no Slayer category.
const NO_CATEGORY = new Set(['no', 'none']);

// Where a strip marker begins: the wiki's placeholder for a footnote. It starts with a DEL
// character, which may be lost on the way.
const STRIP_MARKER = /\u007f|'"`UNIQ--/;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// The texts of a field the bucket delivers as a list.
function texts(value) {
  return (Array.isArray(value) ? value : [value]).filter((entry) => typeof entry === 'string');
}

// Each value once, in the order of first appearance, without the empty ones.
function distinct(values) {
  return [...new Set(values.filter((value) => value !== ''))];
}

function categoriesOf(entry) {
  const cleaned = texts(entry.slayer_category).map((category) => {
    const marker = category.search(STRIP_MARKER);
    return (marker === -1 ? category : category.slice(0, marker)).trim();
  });
  return distinct(cleaned).filter((category) => !NO_CATEGORY.has(category.toLowerCase()));
}

function mastersOf(entry) {
  const named = texts(entry.assigned_by).map((master) => {
    const key = master.trim().toLowerCase();
    return MASTER_ALIASES.get(key) ?? key;
  });
  return distinct(named).filter((master) => MASTERS.has(master));
}

const lowerCased = (values) => distinct(texts(values).map((value) => value.trim().toLowerCase()));

// The id field also holds values such as "hist3272" and "removed": only digits are an id.
function idsOf(entry) {
  const ids = texts(entry.id).filter((value) => /^\d+$/.test(value)).map(Number).filter(Number.isSafeInteger);
  return [...new Set(ids)];
}

const wholeOrNull = (value) => (Number.isInteger(value) ? value : null);
const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

// rawBucketRows: the rows of the infobox_monster bucket as the API returns them.
// → { rows: [MonsterRow], categories: [string] }
// A row that is no object or has no page is left out; a row without an id is kept, because its
// page, name and Slayer fields are still what the wiki says about that monster.
// categories: the Slayer categories of all rows, each once, sorted without regard to case.
// Attributes: the bucket leaves a field without a value out of a row. So when any row of the
// answer carries `attribute`, a row without it is a monster without attributes ([]); when no
// row does, the field was not part of the answer and every row has null.
export function normaliseMonsterRows(rawBucketRows) {
  const raw = (Array.isArray(rawBucketRows) ? rawBucketRows : []).filter((entry) => isObject(entry) && isText(entry.page_name));
  const withAttributes = raw.some((entry) => entry.attribute !== undefined && entry.attribute !== null);

  const rows = raw.map((entry) => ({
    page: entry.page_name,
    sub: isText(entry.page_name_sub) ? entry.page_name_sub : entry.page_name,
    // A few names carry markup (a "[sic]" note in a <sup>); what is kept is the text.
    name: plainText(entry.name) || entry.page_name,
    ids: idsOf(entry),
    combatLevel: wholeOrNull(entry.combat_level),
    slayerLevel: wholeOrNull(entry.slayer_level),
    slayerXp: numberOrNull(entry.slayer_experience),
    categories: categoriesOf(entry),
    assignedBy: mastersOf(entry),
    attributes: withAttributes ? lowerCased(entry.attribute ?? []) : null,
    attacks: attacksOf(entry),
    isDefault: entry.default_version === true,
  }));

  // The wiki writes categories in Title Case; two spellings that differ in case are one category.
  const byKey = new Map();
  for (const category of rows.flatMap((row) => row.categories)) {
    if (!byKey.has(category.toLowerCase())) byKey.set(category.toLowerCase(), category);
  }
  const categories = [...byKey].sort(([a], [b]) => compareText(a, b)).map(([, category]) => category);

  return { rows, categories };
}

// value: a copy of the monsters dataset. → whether its rows were read by a build that reads the
// monsters' attacks: every row carries the field `attacks` (null where the wiki says nothing). A
// copy cached by a build before them is fetched again; until it is, nothing is said of attacks.
export function isCurrentMonsters(value) {
  return isObject(value) && Array.isArray(value.rows) && value.rows.every((row) => isObject(row) && Object.hasOwn(row, 'attacks'));
}

// The version of a row: the part of its `sub` after the #, '' for a monster with one version.
const versionOf = (sub) => (sub.includes('#') ? sub.slice(sub.indexOf('#') + 1) : '');

// → the version of a MonsterRow ("Post-quest" for the row "Vorkath#Post-quest"), '' when the
// monster has one version. An activity names its monsters by page, name and this version.
export const monsterVersion = (row) => (typeof row?.sub === 'string' ? versionOf(row.sub) : '');

// dpsCalcMonsters: the monsters of the DPS calculator's monsters.json, [{ name, version, attributes }].
// → new rows. A row gets the attributes of the calculator's monster with its name and version;
// when the calculator has that name under other versions only, of the first of them. A row
// whose name the calculator does not have is returned as it is.
export function mergeAttributes(rows, dpsCalcMonsters) {
  const byName = new Map();
  for (const monster of Array.isArray(dpsCalcMonsters) ? dpsCalcMonsters : []) {
    if (!isObject(monster) || typeof monster.name !== 'string' || !Array.isArray(monster.attributes)) continue;
    if (byName.has(monster.name)) byName.get(monster.name).push(monster);
    else byName.set(monster.name, [monster]);
  }

  return rows.map((row) => {
    const known = byName.get(row.name);
    if (!known) return row;
    const version = versionOf(row.sub);
    const monster = known.find((candidate) => (candidate.version ?? '') === version) ?? known[0];
    return { ...row, attributes: lowerCased(monster.attributes) };
  });
}

// The attributes a weapon or an amulet is strong against, in the order they are asked for.
const SHARED_ATTRIBUTES = ['undead', 'demon', 'dragon', 'kalphite', 'leafy'];

// rows: [MonsterRow], the monsters of one Slayer category.
// → 'undead' | 'demon' | 'dragon' | 'kalphite' | 'leafy' | null: the first of the five that
// every row is known to carry. null when a row lacks it, when the attributes of any row are
// not known (it may be one, and that is not yes), and for no rows.
export function sharedAttribute(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  if (!rows.every((row) => isObject(row) && Array.isArray(row.attributes))) return null;
  return SHARED_ATTRIBUTES.find((attribute) => rows.every((row) => row.attributes.includes(attribute))) ?? null;
}
