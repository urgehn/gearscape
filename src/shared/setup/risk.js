// What an item costs to lose in the Wilderness and what the game compares it by (the Wilderness
// spec's section 5.2), the risk profile of a call, and the items the game keeps on a death
// (W§5.6 step 11). The Wilderness plan's 5.5 is the contract, with its decisions D7 (a locked
// copy follows its item's row), D8 (Barrows pieces by their broken version), D25 (a name of the
// death table stands for its alias family) and D27 (what a converted item loses besides).
//
// Pure logic. The death index holds Maps and stays in the main process, as the item index does;
// what riskOf(), riskProfile() and keptOf() answer is plain data.

import { directIdsOfName, familyOwners } from '../items/wikiIndex.js';
import { midPrice } from '../prices.js';
import { tradeOfId } from './context.js';

// The items the game keeps, as the settings offer them (ruling 5), and the limits (ruling 1).
export const KEPT_SETTINGS = Object.freeze([3, 4, 1, 0]);
export const LIMIT_SETTINGS = Object.freeze([10000, 25000, 50000, 100000]);
export const RISK_DEFAULTS = Object.freeze({ kept: 3, limit: 25000 });
// W§5.7: an item at risk is worth at most 80% of the cheapest keeper; how many items RISK_BUY names.
export const ORDER_MARGIN = 1.25;
export const BUY_NAMED = 3;

// The zones a call can carry (callZone() of context.js).
const ZONES = ['in', 'approach', 'task'];
const ROW_KINDS = ['broken', 'converted', 'rebuy', 'perdu', 'kept'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const amountOrNull = (value) => (Number.isFinite(value) && value >= 0 ? value : null);
const namesOf = (entry) => listOf(entry?.items).filter(isText);
// A sum of prices, not known as soon as one of them is not.
const sumOf = (values) => (values.some((value) => value === null) ? null : values.reduce((total, value) => total + value, 0));

// The item a name of the death table stands for where its price is asked (an item of `to`, a
// plusPriceOf): the item the name itself names, as resolveName() reads a name (its item name,
// else the version its page is shown by), else its equipment row. null for a name the index
// does not know.
function idOfName(index, name) {
  if (!isText(name)) return null;
  return index.idsOfName(name)[0] ?? index.displayId(name) ?? index.equipmentIdsOfName(name)[0] ?? null;
}

// One row of rows[] as rowOf() answers for it, with the names it prices resolved to ids.
function rowView(row, index) {
  const source = Array.isArray(row.source) ? [...row.source] : row.source ?? null;
  const plusName = isText(row.plusPriceOf) ? row.plusPriceOf : null;
  const plus = { plusPriceOf: plusName === null ? null : idOfName(index, plusName), plusName };
  switch (row.kind) {
    case 'broken':
      return { kind: 'broken', repair: amountOrNull(row.repair), ...plus, aboveLevel20: row.aboveLevel20, source };
    case 'converted': {
      const toNames = listOf(row.to).filter(isText);
      return { kind: 'converted', to: toNames.map((name) => idOfName(index, name)), toNames, ...plus, source };
    }
    case 'rebuy':
    case 'perdu':
      return { kind: row.kind, price: amountOrNull(row.price), source };
    default:
      return { kind: row.kind, source };
  }
}

// A copy of a view, so that no caller can change what the index answers next.
const copyOf = (view) => Object.fromEntries(Object.entries(view).map(([key, value]) => [key, Array.isArray(value) ? [...value] : value]));

// table: death-items.json, or null. index: the wiki item index. → DeathIndex, or null without a
// table:
//   rowOf(id) → { kind, repair?, plusPriceOf?: itemId|null, plusName?: name|null, aboveLevel20?,
//                 to?: [itemId|null], toNames?: [name], price?, source } | null
//                 (an item of `to` the index does not know is null: its price is not known)
//   keepValueOf(id) → number|null     of keepValues
//   brokenOf(id) → itemId|null        of keepByBroken: the broken version of the id's own page,
//                                     else of the page of the name that holds it
//   alwaysLostOf(id) → 'lootingBag'|'runePouch'|'ether'|null
//   lockedMangledOf(id) → boolean     of lockedMangled
//   mangledRepair: number|null
// A name stands for familyIdsOfName() (D25): every id of its page, every equipment id of the
// name, and the alias family of each. An id a name names directly answers for that name's entry
// before any family (familyOwners(), the validator's own rule). The rows, lockedMangled and
// alwaysLost are entries of one table, as validateDeathItems() reads them: an id belongs to one
// of them. keepValues and keepByBroken are read on their own.
export function buildDeathIndex(table, index) {
  if (!isObject(table) || !index) return null;

  const rows = listOf(table.rows).filter((row) => isObject(row) && ROW_KINDS.includes(row.kind));
  const lockedMangled = listOf(table.lockedMangled).filter(isObject);
  const alwaysLost = listOf(table.alwaysLost).filter(isObject);
  // Each entry's key says which list it stands in and where.
  const { owner } = familyOwners(index, [
    ...rows.map((row, at) => ({ key: { list: 'row', at }, names: namesOf(row) })),
    ...lockedMangled.map((entry, at) => ({ key: { list: 'lockedMangled', at }, names: namesOf(entry) })),
    ...alwaysLost.map((entry, at) => ({ key: { list: 'alwaysLost', at }, names: namesOf(entry) })),
  ]);
  const views = rows.map((row) => rowView(row, index));
  // → { list, at } of the entry an id belongs to, or null.
  const entryOf = (id) => owner.get(id) ?? null;

  const keepValues = listOf(table.keepValues).filter(isObject);
  const keepValueOwner = familyOwners(index, keepValues.map((entry, at) => ({ key: at, names: namesOf(entry) }))).owner;
  // One entry per piece, so that a piece reached only through a family is looked for on the
  // page of the name that reaches it.
  const pieces = listOf(table.keepByBroken).filter(isObject).flatMap(namesOf);
  const pieceOwner = familyOwners(index, pieces.map((name) => ({ key: name, names: [name] }))).owner;
  const brokenAmong = (ids) => ids.find((id) => index.versionClass(id) === 'broken') ?? null;

  return {
    rowOf(id) {
      const found = entryOf(id);
      return found?.list === 'row' ? copyOf(views[found.at]) : null;
    },
    keepValueOf(id) {
      const at = keepValueOwner.get(id);
      return at === undefined ? null : amountOrNull(keepValues[at].value);
    },
    brokenOf(id) {
      const name = pieceOwner.get(id);
      if (name === undefined) return null;
      const page = index.row(id)?.page;
      return (page === undefined ? null : brokenAmong(index.idsOfPage(page))) ?? brokenAmong(directIdsOfName(index, name));
    },
    alwaysLostOf(id) {
      const found = entryOf(id);
      return found?.list === 'alwaysLost' ? alwaysLost[found.at].note ?? null : null;
    },
    lockedMangledOf: (id) => entryOf(id)?.list === 'lockedMangled',
    mangledRepair: amountOrNull(table.mangledRepair),
  };
}

// Whether a copy is locked with a Trouver parchment (D7): its version on its item page begins
// "Locked" ("Locked", "Locked and broken"), or its name holds "(l)" ("Fighter torso (l)(or)").
function isLocked(index, id) {
  return /^locked\b/i.test(index.row(id)?.anchor ?? '') || /\(l\)/i.test(index.nameOf(id));
}

// What the loss of an item is, by the first rule of W§5.2 that matches (D7, D25, D27).
// → { loss, basis, to, plus }
function lossOf(ctx, id, row, locked) {
  const death = ctx.deathIndex ?? null;
  const none = { to: null, plus: null };
  // 1 and 2: its own price, else the cheapest traded version of its page.
  const price = tradeOfId(ctx, id).price;
  if (price !== null) return { loss: price, basis: 'price', ...none };
  const priceOf = (itemId) => (itemId === null ? null : tradeOfId(ctx, itemId).price);

  if (row?.kind === 'kept') return { loss: 0, basis: 'kept', ...none };
  const lost = row?.kind === 'broken' && row.aboveLevel20 === 'lost';
  if (row?.kind === 'broken' && !lost) {
    // A copy of an item that breaks costs its repair, locked or not (D7, "(l)" line 12).
    const plus = row.plusName === null ? [] : [priceOf(row.plusPriceOf)];
    return { loss: sumOf([row.repair, ...plus]), basis: 'repair', ...none };
  }
  if (locked && (lost || death?.lockedMangledOf(id) === true)) return { loss: death.mangledRepair, basis: 'mangled', ...none };
  if (lost) return { loss: null, basis: 'gone', ...none };
  if (row?.kind === 'converted') {
    const plus = row.plusName === null ? [] : [priceOf(row.plusPriceOf)];
    return { loss: sumOf([...row.to.map(priceOf), ...plus]), basis: 'converted', to: [...row.toNames], plus: row.plusName };
  }
  if (row?.kind === 'rebuy' || row?.kind === 'perdu') return { loss: row.price, basis: row.kind, ...none };
  return { loss: null, basis: 'unknown', ...none };
}

// ctx: a SetupContext with prices and its deathIndex (riskOf is not asked without prices, D28;
// without a death index no rule of the table applies). id: a held item id, or in Recommended
// mode the id an alternative is shown by. → ItemRisk
//   { loss: number|null, basis: 'price'|'kept'|'repair'|'mangled'|'gone'|'converted'|'rebuy'|'perdu'|'unknown',
//     to: [name]|null,        what the killer gets (basis converted)
//     plus: name|null,        what is lost with it besides (basis converted, D27)
//     keepValue: number|null, what the game compares it by
//     limitValue: number|null the loss, else the keep value: what is held against the limit
//     locked: boolean,        the copy is locked (D7)
//     assumed: boolean }      the keep value is the price of what it turns into
// Keep value, first match: basis price → the price of the broken version of a Barrows piece
// (brokenOf, D8), else the same price; converted with a known loss → that loss (assumed); the
// table's keepValues; the item's own value; else its loss (an item with a row, W§5.6 "Missing
// values"), which is null for any other.
export function riskOf(ctx, id) {
  const { index } = ctx;
  const death = ctx.deathIndex ?? null;
  const locked = Number.isInteger(id) && isLocked(index, id);
  const { loss, basis, to, plus } = lossOf(ctx, id, death?.rowOf(id) ?? null, locked);

  let keepValue = null;
  let assumed = false;
  if (basis === 'price') {
    const broken = death?.brokenOf(id) ?? null;
    keepValue = (broken === null ? null : midPrice(ctx.prices?.[broken])) ?? loss;
  } else if (basis === 'converted' && loss !== null) {
    keepValue = loss;
    assumed = true;
  } else {
    // valueOf is the index's own; a value that is no number is not known.
    const value = typeof index.valueOf === 'function' ? index.valueOf(id) : null;
    keepValue = death?.keepValueOf(id) ?? (Number.isFinite(value) ? value : null) ?? loss;
  }

  return { loss, basis, to, plus, keepValue, limitValue: loss ?? keepValue, locked, assumed };
}

// W§5.6 "Values": an item may be worn unless it is lost for good, or its loss is not known and the
// game values it above the limit or not at all (ruling 7).
export function isWearable(risk, limit) {
  if (!isObject(risk) || risk.basis === 'gone') return false;
  if (risk.loss !== null) return true;
  return Number.isFinite(risk.keepValue) && risk.keepValue <= limit;
}

// A wearable item that costs the limit or less to lose (by its limit value).
export function isCheap(risk, limit) {
  return isWearable(risk, limit) && Number.isFinite(risk.limitValue) && risk.limitValue <= limit;
}

// call: a SetupCall. settings: what settings.get() answers (or nothing). → RiskProfile
//   { zone, kept, limit, on } | null
// null for a call without a zone; kept and limit from the settings, a value that is none of the
// offered ones read as the default; on unless the activity's id is in wildernessRiskOff (the
// switch of ruling 4, D5). A Krystilia task has zone 'task' only through callZone() (D1, D18).
export function riskProfile(call, settings) {
  const zone = call?.zone;
  if (!ZONES.includes(zone)) return null;
  const kept = KEPT_SETTINGS.includes(settings?.wildernessKept) ? settings.wildernessKept : RISK_DEFAULTS.kept;
  const limit = LIMIT_SETTINGS.includes(settings?.wildernessLimit) ? settings.wildernessLimit : RISK_DEFAULTS.limit;
  const off = listOf(settings?.wildernessRiskOff);
  const id = call?.activity?.id;
  return { zone, kept, limit, on: !(typeof id === 'string' && off.includes(id)) };
}

// entries: [{ keepValue, loss, … }], in the order worn, then carried (W§5.6 step 11). kept: K.
// → the K entries the game keeps, highest keep value first; a keep value not known below every
// known one. Between equal keep values the one that costs less to lose counts as kept, so that
// the figure is never too low; a loss not known counts as less than any known one, since the
// figure leaves it out either way. Then the order given. A new array; no entry is changed.
export function keptOf(entries, kept) {
  const count = Number.isInteger(kept) && kept > 0 ? kept : 0;
  const known = Number.isFinite;
  const byKeep = (a, b) => {
    if (known(a.keepValue) !== known(b.keepValue)) return known(a.keepValue) ? -1 : 1;
    if (known(a.keepValue) && a.keepValue !== b.keepValue) return b.keepValue - a.keepValue;
    if (known(a.loss) !== known(b.loss)) return known(a.loss) ? 1 : -1;
    return known(a.loss) ? a.loss - b.loss : 0;
  };
  return listOf(entries)
    .map((entry, at) => ({ entry, at }))
    .sort((a, b) => byKeep(a.entry ?? {}, b.entry ?? {}) || a.at - b.at)
    .slice(0, count)
    .map(({ entry }) => entry);
}
