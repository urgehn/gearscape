// Loader of the monsters dataset (amendment 3.5 and 11.1): the wiki's infobox_monster bucket
// in one request, with each monster's Slayer fields, attributes (undead, dragon, demon …) and
// what it attacks with (the prayer rulings, P1).
//
// The request with the field `attribute` was never run in full (amendment 20.2). When the
// wiki refuses it, or delivers the field on no row at all, the attributes are taken from the
// DPS calculator's monsters.json instead, by monster name and version. When that file cannot
// be had either, the attributes stay unknown and the rest of the dataset is still stored.

import { isCurrentMonsters, mergeAttributes, normaliseMonsterRows } from '../../shared/bosses/monsters.js';
import { WIKI_HOST, WikiError, bucketAll, bucketSelect, loadFirstValid } from './api.js';

// The calculator's file, at its CDN and in its repository. Tried in order.
export const MONSTERS_URLS = [
  'https://tools.runescape.wiki/osrs-dps/cdn/json/monsters.json',
  'https://raw.githubusercontent.com/weirdgloop/osrs-dps-calc/main/cdn/json/monsters.json',
];

// The live bucket has 3,275 rows with 118 Slayer categories, and the calculator's file about
// 2,900 monsters. Far fewer means a broken answer.
export const DEFAULT_LIMITS = Object.freeze({ pageSize: 5000, minRows: 3000, minCategories: 100, minCalcMonsters: 1000 });

const FIELDS = [
  'page_name', 'page_name_sub', 'name', 'slayer_category', 'slayer_level', 'slayer_experience', 'assigned_by', 'default_version', 'id', 'combat_level',
];
// What a monster attacks with (the prayer rulings, P1). Saved whole on 12 Dec 2026 with these two
// fields; a wiki that refuses them still gives the rest, and every row then says nothing of attacks.
const ATTACK_FIELDS = ['attack_style', 'max_hit'];
// The queries, in the order they are tried: each one after a refusal of the one before. A refusal
// does not say which field it is about, so the attributes, which the app cannot do without as
// well, are asked for again without the attack fields before the other way round.
const SELECTS = [
  bucketSelect('infobox_monster', [...FIELDS, ...ATTACK_FIELDS, 'attribute']),
  bucketSelect('infobox_monster', [...FIELDS, 'attribute']),
  bucketSelect('infobox_monster', [...FIELDS, ...ATTACK_FIELDS]),
  bucketSelect('infobox_monster', FIELDS),
];

// → the raw rows, with the attribute and the attack fields where the wiki delivers them. Only a
// refused query is asked again with fewer fields; any other failure is a failed load.
async function bucketRows(http, pageSize) {
  let refusal = null;
  for (const select of SELECTS) {
    try {
      return await bucketAll(http, select, { pageSize });
    } catch (err) {
      if (!(err instanceof WikiError) || err.kind !== 'refused') throw err;
      refusal = err;
    }
  }
  throw refusal;
}

// → the calculator's monsters, or null when the file cannot be had from either place.
async function calculatorMonsters(http, limits) {
  const validate = (json) => {
    if (!Array.isArray(json) || json.length < limits.minCalcMonsters) throw new Error('monsters: too few rows');
    return json;
  };
  try {
    return await loadFirstValid(http, MONSTERS_URLS, validate);
  } catch {
    return null;
  }
}

// The test of a cached copy the registry holds the dataset to (src/main/wiki/index.js).
export { isCurrentMonsters };

// → { rows: [MonsterRow], categories: [string], attributesFrom: 'bucket'|'dpsCalc'|null }
// attributesFrom null: no source had them, and every row has `attributes: null`.
export async function loadMonsters(http, _context, limits = DEFAULT_LIMITS) {
  const { rows, categories } = normaliseMonsterRows(await bucketRows(http, limits.pageSize));
  if (rows.length < limits.minRows) throw new WikiError(`${WIKI_HOST} sent ${rows.length} monster rows, expected at least ${limits.minRows}`);
  if (categories.length < limits.minCategories) {
    throw new WikiError(`${WIKI_HOST} sent ${categories.length} Slayer categories, expected at least ${limits.minCategories}`);
  }

  if (rows.some((row) => row.attributes !== null)) return { rows, categories, attributesFrom: 'bucket' };
  const calculator = await calculatorMonsters(http, limits);
  if (calculator === null) return { rows, categories, attributesFrom: null };
  return { rows: mergeAttributes(rows, calculator), categories, attributesFrom: 'dpsCalc' };
}
