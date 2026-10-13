// FILL_STAT (amendment 8.5): what fills a slot for which nothing the wiki lists was found. It
// is an estimate and is shown as one. A melee or ranged weapon is chosen by the wiki's own
// order where the wiki has one (how often it places one weapon above the other, counted over
// the weapon lists of all gear tables) and by an index of the weapon's bonuses where it has
// none; a magic weapon by a fixed order, because bonuses do not rank them; an item of any
// other slot by its bonuses for the setup's combat class.
//
// Everything here takes rows of equipment.json and gives rows back; which items are candidates
// is the caller's business.

import { parseBucketCell } from './gearCell.js';
import { ammoKindOf, weaponFacts } from './weapons.js';

// Two weapons must share this many lists before the wiki's order between them counts.
const MIN_SHARED_LISTS = 3;
// The constant of the index: it keeps a weapon without a bonus from counting as nothing.
const INDEX_BASE = 64;
// How many further candidates are named next to the pick.
const OTHERS_SHOWN = 2;
// equipment.json holds magic damage in tenths of a percent.
const MAGIC_DAMAGE_UNIT = 10;

const isObject = (value) => value !== null && typeof value === 'object';
const listOf = (value) => (Array.isArray(value) ? value : []);
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const lowerName = (row) => (typeof row?.name === 'string' ? row.name.toLowerCase() : '');
const byNumber = (a, b) => a - b;

// Every row once, by its id, in the order given.
function distinct(rows) {
  const byId = new Map();
  for (const row of listOf(rows)) {
    if (isObject(row) && !byId.has(row.id)) byId.set(row.id, row);
  }
  return [...byId.values()];
}

// The best place each weapon has in one list: Map<weapon, [row, tier]>. Every part of a cell
// counts, not only the first: a staff the wiki writes as the second half of a switch is still
// placed in that row by the wiki.
function placesIn(cells, weaponOf) {
  const places = new Map();
  listOf(cells).forEach((cellHtml, i) => {
    for (const part of parseBucketCell(cellHtml).parts) {
      part.tiers.forEach((tier, t) => {
        for (const alt of tier.alts) {
          const weapon = weaponOf(alt.wikiName);
          if (weapon === null) continue;
          const held = places.get(weapon);
          if (!held || i + 1 < held[0] || (i + 1 === held[0] && t + 1 < held[1])) places.set(weapon, [i + 1, t + 1]);
        }
      });
    }
  });
  return places;
}

// tables: [{ weapon: [cellHtml], twoHanded: [cellHtml] }], the two weapon lists of every gear
//   table of the wiki as the bucket holds them.
// resolveIds: (wikiName) → [itemId]: the ids of a name that is one item; nothing for a group
//   and for a name that is no item, which are then no weapon here.
// → WeaponOrder { compare(aId, bId) → { shared, aAbove, bAbove } }: in how many lists both
// weapons stand, and in how many of those each stands above the other (a lower row, or the
// same row and an earlier tier). A weapon is every id of its name; an id no list names shares
// nothing with anything. The order holds a Map and stays in the main process.
export function buildWeaponOrder(tables, resolveIds) {
  const weaponOfId = new Map(); // id → the smallest id of the name it came with
  const weaponOfName = new Map();
  const pairs = new Map(); // "low:high" → { shared, low, high }: lists, and lists with that one above

  // A weapon is known by the smallest of its ids. An id that two names claim goes with the
  // smaller weapon, whichever name was read first.
  function weaponOf(wikiName) {
    if (weaponOfName.has(wikiName)) return weaponOfName.get(wikiName);
    const ids = typeof resolveIds === 'function' ? listOf(resolveIds(wikiName)).filter(Number.isInteger) : [];
    const weapon = ids.length === 0 ? null : Math.min(...ids);
    for (const id of ids) {
      if (!weaponOfId.has(id) || weapon < weaponOfId.get(id)) weaponOfId.set(id, weapon);
    }
    weaponOfName.set(wikiName, weapon);
    return weapon;
  }

  for (const table of listOf(tables)) {
    for (const cells of [table?.weapon, table?.twoHanded]) {
      const places = [...placesIn(cells, weaponOf)].sort((a, b) => a[0] - b[0]);
      places.forEach(([low, lowPlace], i) => {
        for (const [high, highPlace] of places.slice(i + 1)) {
          const key = `${low}:${high}`;
          const pair = pairs.get(key) ?? { shared: 0, low: 0, high: 0 };
          const apart = lowPlace[0] - highPlace[0] || lowPlace[1] - highPlace[1];
          pair.shared += 1;
          if (apart < 0) pair.low += 1;
          if (apart > 0) pair.high += 1;
          pairs.set(key, pair);
        }
      });
    }
  }

  return {
    compare(aId, bId) {
      const a = weaponOfId.get(aId);
      const b = weaponOfId.get(bId);
      const pair = a === undefined || b === undefined ? undefined : pairs.get(a < b ? `${a}:${b}` : `${b}:${a}`);
      if (!pair) return { shared: 0, aAbove: 0, bAbove: 0 };
      return a < b
        ? { shared: pair.shared, aAbove: pair.low, bAbove: pair.high }
        : { shared: pair.shared, aAbove: pair.high, bAbove: pair.low };
    },
  };
}

// poweredStaffOrder: the curated table { order: [[name]], wildernessFirst: [name] }; its names
//   are equipment.json names. index: the wiki item index.
// → { order: [[itemId]], wildernessFirst: [itemId] }: every row of each name, and every id
// the alias file sends to one of them (an ornamented trident ranks with the plain one), in
// ascending order. A place keeps its position when none of its names is found.
export function resolveStaffOrder(poweredStaffOrder, index) {
  const idsOf = (staffNames) => [...new Set(listOf(staffNames).flatMap((name) => {
    const ids = index.equipmentIdsOfName(name);
    return [...ids, ...ids.flatMap((id) => index.aliasesOf(id))];
  }))].sort(byNumber);

  return {
    order: listOf(poweredStaffOrder?.order).map(idsOf),
    wildernessFirst: idsOf(poweredStaffOrder?.wildernessFirst),
  };
}

// The terms of the index for one weapon. Ranged: its ranged attack, its ranged strength with
// that of the ammunition, and one tick less than its speed (the rapid style). Anything else:
// the best of its stab, slash and crush attack, its strength bonus, its speed.
function indexTerms(row, ammoRangedStr) {
  const { cls } = weaponFacts(row);
  const ranged = cls === 'ranged';
  return {
    cls,
    a: ranged ? num(row.offensive?.ranged) : Math.max(num(row.offensive?.stab), num(row.offensive?.slash), num(row.offensive?.crush)),
    s: ranged ? num(row.bonuses?.ranged_str) + num(ammoRangedStr) : num(row.bonuses?.str),
    t: Math.max(1, num(row.speed) - (ranged ? 1 : 0)),
  };
}

// row: the equipment.json row of a weapon. ammoRangedStr: the ranged strength of the
// ammunition it would fire, counted for a ranged weapon only.
// → I = (S + 64) × √(A + 64) / T. It cannot see a weapon's passive effect or the monster,
// which is why what it chooses is labelled an estimate. 0 for a row that is none.
export function weaponIndex(row, ammoRangedStr) {
  if (!isObject(row)) return 0;
  const { a, s, t } = indexTerms(row, ammoRangedStr);
  return ((s + INDEX_BASE) * Math.sqrt(Math.max(0, a + INDEX_BASE))) / t;
}

// ownership: from createOwnership(). index: the wiki item index.
// → (weaponRow) → the highest ranged strength among the found ammunition the weapon fires:
// ammo-slot items of the kind it takes, or, for a blowpipe, darts (the thrown weapons whose
// name ends with " dart"; an Atlatl dart is ammunition of the atlatl). 0 for a weapon that
// takes none, and when nothing of the kind is found.
export function bestAmmoStrOf(ownership, index) {
  const found = new Map();
  const rowsIn = (slot) => {
    if (!found.has(slot)) found.set(slot, distinct(ownership.inSlot(slot).map((id) => index.equipmentFor(id))));
    return found.get(slot);
  };
  const best = (rows) => rows.reduce((most, row) => Math.max(most, num(row.bonuses?.ranged_str)), 0);

  return (weaponRow) => {
    const { takes } = weaponFacts(weaponRow);
    if (takes !== null) return best(rowsIn('ammo').filter((row) => ammoKindOf(row) === takes));
    if (lowerName(weaponRow).includes('blowpipe')) return best(rowsIn('weapon').filter((row) => lowerName(row).endsWith(' dart')));
    return 0;
  };
}

// In how many lists the wiki places a above b when that decides between the two: a negative
// number when it places b above a, and 0 when it does not decide (fewer than three shared
// lists, or as often one way as the other).
function wikiPlaces(order, a, b) {
  const { shared, aAbove, bAbove } = typeof order?.compare === 'function' ? order.compare(a.id, b.id) : { shared: 0 };
  if (shared < MIN_SHARED_LISTS || aAbove === bAbove) return 0;
  return aAbove > bAbove ? aAbove : -bAbove;
}

const ammoStrFor = (env, row) => (typeof env.bestAmmoStr === 'function' ? num(env.bestAmmoStr(row)) : 0);

// The melee and ranged weapons, best first. One weapon beats another when the wiki places it
// above the other more often, over at least three shared lists; where the wiki is silent or
// level, when its index is higher. The ranking is by how many of the others a weapon beats,
// so that a circle among three weapons cannot hang it.
function rankPhysical(rows, env) {
  const indexOf = new Map(rows.map((row) => [row, weaponIndex(row, ammoStrFor(env, row))]));
  const beats = (a, b) => {
    const placed = wikiPlaces(env.order, a, b);
    return placed === 0 ? indexOf.get(a) > indexOf.get(b) : placed > 0;
  };
  const wins = new Map(rows.map((row) => [row, rows.filter((other) => other !== row && beats(row, other)).length]));
  return [...rows].sort((a, b) => wins.get(b) - wins.get(a) || indexOf.get(b) - indexOf.get(a) || a.id - b.id);
}

// Magic weapons, best first: a Wilderness sceptre where it works; then the places of the
// curated order; then every other powered staff by magic attack; then the rest by magic
// damage and magic attack. Ties go to the lower id.
function rankMagic(rows, env) {
  const places = listOf(env.staffOrder?.order);
  const sceptres = env.wilderness === true ? listOf(env.staffOrder?.wildernessFirst) : [];
  const key = (row) => {
    const magic = num(row.offensive?.magic);
    if (sceptres.includes(row.id)) return [0, 0, -magic, 0];
    const place = places.findIndex((ids) => listOf(ids).includes(row.id));
    if (place !== -1) return [1, place, 0, 0];
    if (row.category === 'Powered Staff') return [2, 0, -magic, 0];
    return [3, 0, -num(row.bonuses?.magic_str), -magic];
  };
  const keys = new Map(rows.map((row) => [row, key(row)]));
  return [...rows].sort((a, b) => {
    const [ka, kb] = [keys.get(a), keys.get(b)];
    return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2] || ka[3] - kb[3] || a.id - b.id;
  });
}

const isPhysical = (row) => weaponFacts(row).cls !== 'magic';

// rows: the equipment rows of the found weapons that may fill the slot.
// env: { order: WeaponOrder, staffOrder: from resolveStaffOrder(), bestAmmoStr: from
//        bestAmmoStrOf(), wilderness: boolean }
// → the rows that compete, best first: the melee and ranged weapons when there is one, else
// all of them as magic weapons. Each row once.
export function rankWeapons(rows, env) {
  const given = distinct(rows);
  const physical = given.filter(isPhysical);
  return physical.length > 0 ? rankPhysical(physical, env ?? {}) : rankMagic(given, env ?? {});
}

// → { row, basis, params, others: [row] }, or null without a candidate. `basis` and `params`
// are those of the FILL_STAT reason:
//   'wikiOrder'  { other, lists }   the wiki places the pick above the next candidate, on `lists` lists
//   'index'      { cls, a, s, t }   the terms of the pick's index: attack, strength with
//                                   ammunition, ticks per attack as the index counts them
//   'magicOrder' {}
// `others` are the next two candidates of the same ranking.
export function fillWeapon(rows, env) {
  const ranking = rankWeapons(rows, env);
  if (ranking.length === 0) return null;
  const [row, next] = ranking;
  const others = ranking.slice(1, 1 + OTHERS_SHOWN);

  if (!isPhysical(row)) return { row, basis: 'magicOrder', params: {}, others };

  const lists = next === undefined ? 0 : wikiPlaces(env?.order, row, next);
  if (lists > 0) return { row, basis: 'wikiOrder', params: { other: next.name, lists }, others };
  return { row, basis: 'index', params: indexTerms(row, ammoStrFor(env ?? {}, row)), others };
}

const sum = (bonuses) => Object.values(bonuses ?? {}).reduce((total, value) => total + num(value), 0);
const MELEE_TYPES = ['stab', 'slash', 'crush'];

// The attack bonus of a row for the picked weapon: of the attack type the weapon is best at;
// without a weapon, each item's own best.
function meleeAttack(weaponRow) {
  const type = isObject(weaponRow)
    ? MELEE_TYPES.reduce((best, candidate) => (num(weaponRow.offensive?.[candidate]) > num(weaponRow.offensive?.[best]) ? candidate : best))
    : null;
  return (row) => (type === null ? Math.max(...MELEE_TYPES.map((each) => num(row.offensive?.[each]))) : num(row.offensive?.[type]));
}

// The bonuses an item of a slot is worn for, by the name the FILL_STAT sentence gives each:
// (weaponRow) → the value of a row, as the game shows it. equipment.json holds magic damage in
// tenths of a percent. The game shows five defence bonuses and no sum of them; the name says
// that the figure is their total.
const METRICS = new Map([
  ['strength bonus', () => (row) => num(row.bonuses?.str)],
  ['attack bonus', meleeAttack],
  ['ranged strength', () => (row) => num(row.bonuses?.ranged_str)],
  ['ranged attack', () => (row) => num(row.offensive?.ranged)],
  ['magic damage', () => (row) => num(row.bonuses?.magic_str) / MAGIC_DAMAGE_UNIT],
  ['magic attack', () => (row) => num(row.offensive?.magic)],
  ['prayer bonus', () => (row) => num(row.bonuses?.prayer)],
  ['total defence bonus', () => (row) => sum(row.defensive)],
]);

// What the items of a slot are compared by for a combat class, in order (amendment 8.5).
const COMPARED = {
  melee: ['strength bonus', 'attack bonus', 'prayer bonus', 'total defence bonus'],
  ranged: ['ranged strength', 'ranged attack', 'prayer bonus', 'total defence bonus'],
  magic: ['magic damage', 'magic attack', 'prayer bonus', 'total defence bonus'],
  none: ['prayer bonus', 'total defence bonus'],
};

// metric: a name fillSlot() gives a bonus. weaponRow: the row of the picked weapon, or null.
// → (row) → the value of that bonus for an equipment row, as the sentence states it; null for
// a name that is none. checkSetup() holds what a setup says against the bank with it.
export function slotMetric(metric, weaponRow = null) {
  return typeof metric === 'string' && METRICS.has(metric) ? METRICS.get(metric)(weaponRow) : null;
}

// slot: a worn slot. rows: the equipment rows of the found items that may fill it; a row worn
//   in another slot does not compete.
// env: { cls: 'melee'|'ranged'|'magic'|null, weaponRow: the row of the picked weapon, or null,
//        held?: the rows of every item found for the slot that is not broken, also of those
//        that may not fill it (an item of the slot's own wiki list, a piece of a set, task
//        headgear off task); left out, the candidates are all that was found }
// → { row, metric, value }: the row to wear, the bonus it is worn for and that bonus as the
// game shows it (magic damage in percent); null when the best row has no bonus above zero:
// nothing found would help in the slot. Ties go to the lower id.
// The sentence made of the answer says "highest … found in your synced bank", so the bonus
// named is one that nothing found for the slot has more of, candidate or not. That is the
// first such bonus of the best row. A row can stand first and lead in nothing: for having no
// penalty (a shield without bonuses before a kiteshield that lowers the ranged attack), or
// because an item that may not fill the slot has more of everything it has. Then the first
// bonus is named in which a candidate does lead, and that candidate is the one to wear. Where
// no candidate leads in anything, no sentence of the catalogue is true of any of them: null.
export function fillSlot(slot, rows, env) {
  const names = COMPARED[env?.cls] ?? COMPARED.none;
  const valueOf = names.map((name) => slotMetric(name, env?.weaponRow));
  const valuesOf = (row) => valueOf.map((read) => read(row));
  const inSlot = (given) => distinct(given).filter((row) => row.slot === slot);

  const values = new Map(inSlot(rows).map((row) => [row, valuesOf(row)]));
  if (values.size === 0) return null;

  const ranked = [...values.keys()].sort((a, b) => {
    const [va, vb] = [values.get(a), values.get(b)];
    const at = va.findIndex((value, i) => value !== vb[i]);
    return at === -1 ? a.id - b.id : vb[at] - va[at];
  });
  const [best] = ranked;
  if (!values.get(best).some((value) => value > 0)) return null;

  const found = [...values.values(), ...inSlot(env?.held).filter((row) => !values.has(row)).map(valuesOf)];
  const most = names.map((_, i) => Math.max(...found.map((each) => each[i])));
  const leads = (row, i) => values.get(row)[i] > 0 && values.get(row)[i] === most[i];
  let row = best;
  let at = names.findIndex((_, i) => leads(best, i));
  if (at === -1) {
    at = names.findIndex((_, i) => ranked.some((each) => leads(each, i)));
    if (at === -1) return null;
    row = ranked.find((each) => leads(each, at));
  }
  return { row, metric: names[at], value: values.get(row)[at] };
}
