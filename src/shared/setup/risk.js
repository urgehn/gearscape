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
import { WORN_SLOTS } from './gearCell.js';
import { reason } from './reasons.js';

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
//     assumed: boolean,       the keep value is the price of what it turns into
//     traded: boolean,        a version of its page can be traded (tradeOfId()): an item of basis
//                             'unknown' that has no price is said so, not "cannot be traded"
//     alwaysLost: boolean }   the death table's alwaysLost holds the item itself (alwaysLostOf()),
//                             not only what it stores: an entry that is no weapon and no rune pouch
//                             (the Bracelet of ethereum, the Looting bag; review of the built work,
//                             finding 7). The game never keeps it, so it takes no kept place.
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

  return { loss, basis, to, plus, keepValue, limitValue: loss ?? keepValue, locked, assumed, traded: tradeOfId(ctx, id).tradeable === true, alwaysLost: isAlwaysLost(ctx, id) };
}

// The alwaysLost notes that say what an item stores is lost, and not always the item itself: the
// ether of a revenant weapon (RISK_ETHER) and the runes of a pouch, which a lock keeps.
const STORES_ONLY = ['runePouch'];
// Whether the death table says the item itself is always lost when you die in the Wilderness:
// an alwaysLost entry that is no weapon (a revenant weapon loses its ether alone) and no pouch.
function isAlwaysLost(ctx, id) {
  const note = ctx.deathIndex?.alwaysLostOf(id) ?? null;
  if (note === null || STORES_ONLY.includes(note)) return false;
  return ctx.index.equipmentFor(id)?.slot !== 'weapon';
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
// switch of ruling 4, D5). A Wilderness task (Krystilia's, or one whose location names the
// Wilderness) has zone 'task' only through callZone() (D1; the stage 3b part 1 plan, D3).
export function riskProfile(call, settings) {
  const zone = call?.zone;
  if (!ZONES.includes(zone)) return null;
  const kept = KEPT_SETTINGS.includes(settings?.wildernessKept) ? settings.wildernessKept : RISK_DEFAULTS.kept;
  const limit = LIMIT_SETTINGS.includes(settings?.wildernessLimit) ? settings.wildernessLimit : RISK_DEFAULTS.limit;
  const off = listOf(settings?.wildernessRiskOff);
  const id = call?.activity?.id;
  return { zone, kept, limit, on: !(typeof id === 'string' && off.includes(id)) };
}

// Why a context can have no prices: the character plays the Hardcore Worlds, or it is not known where it plays.
const NO_PRICES = ['hardcore', 'unknown'];

// ctx: the SetupContext. call: a SetupCall. → where a setup of the call is held back
//   { code: 'no-price-check', why: 'not-downloaded'|'hardcore'|'unknown' }, else null
// With the rule on no setup is shown without a look at what a death would cost, and without prices
// nobody can look. So nothing is picked then: a setup picked as anywhere else would be the most
// dangerous one just where the check is missing. An empty price set is none. It is asked before the
// death table, whose absence is a fault of the app. why: ctx.noPricesWhy where that says the prices
// are withheld; whatever else it holds, they have not arrived.
export function withheldFor(ctx, call) {
  if (call?.risk?.on !== true) return null;
  if (isObject(ctx?.prices) && Object.keys(ctx.prices).length > 0) return null;
  return { code: 'no-price-check', why: whyNoPrices(ctx) };
}

// → why a context without prices has none.
export const whyNoPrices = (ctx) => (NO_PRICES.includes(ctx?.noPricesWhy) ? ctx.noPricesWhy : 'not-downloaded');

// entries: [{ keepValue, loss, alwaysLost?, … }], in the order worn, then carried (W§5.6 step
// 11). kept: K. → the K entries the game keeps, highest keep value first; a keep value not known
// below every known one. Between equal keep values the one that costs less to lose counts as kept,
// so that the figure is never too low; a loss not known counts as less than any known one, since
// the figure leaves it out either way. Then the order given. An entry that is always lost
// (alwaysLost true, riskOf()) is never kept and takes no place. A new array; no entry is changed.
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
    .filter((entry) => entry?.alwaysLost !== true)
    .map((entry, at) => ({ entry, at }))
    .sort((a, b) => byKeep(a.entry ?? {}, b.entry ?? {}) || a.at - b.at)
    .slice(0, count)
    .map(({ entry }) => entry);
}

// risk: an ItemRisk (riskOf()). → the loss line of the item (W§6.2): RISK_LOSS by its basis,
// RISK_LOSS_PRICE for a loss at GearScape's prices, RISK_LOSS_UNKNOWN for an item without a
// price and a rule (with the game's value where it has one, and `traded` for one that can be
// traded). null where no sentence is true: a repair, a conversion, a price to buy again or
// Perdu's price that is not known (a price it is made of is missing). mode 'recommended': the
// line of a row of Recommended, which has no figure for RISK_LOSS_UNKNOWN to leave it out of.
export function lossReason(risk, { mode = 'bank' } = {}) {
  if (!isObject(risk)) return null;
  const { basis, loss } = risk;
  if (basis === 'unknown') {
    return reason('RISK_LOSS_UNKNOWN', {
      ...(Number.isFinite(risk.keepValue) ? { value: risk.keepValue } : {}),
      ...(mode === 'recommended' ? { mode } : {}),
      ...(risk.traded === true ? { traded: true } : {}),
    });
  }
  if (basis === 'kept' || basis === 'gone') return reason('RISK_LOSS', { basis });
  if (!Number.isFinite(loss)) return null;
  if (basis === 'price') return reason('RISK_LOSS_PRICE', { gp: loss });
  if (basis === 'converted') {
    return reason('RISK_LOSS', { basis, gp: loss, to: listOf(risk.to).filter(isText), ...(isText(risk.plus) ? { plus: risk.plus } : {}) });
  }
  return ['repair', 'mangled', 'rebuy', 'perdu'].includes(basis) ? reason('RISK_LOSS', { basis, gp: loss }) : null;
}

// The setting that says what a call's selection risks: the profile, and why the rule did not
// run where it did not (W§5.6 and D28: no death table, then no prices, then the switch). With the
// switch on and no prices there is no selection to ask this of (withheldFor()).
function whyNot(ctx, profile) {
  if (!isObject(ctx?.deathIndex)) return 'noTable';
  if (ctx?.prices === null || ctx?.prices === undefined) return 'noPrices';
  return profile.on === true ? null : 'off';
}

// The empty summary of a call with a profile whose figure cannot be worked out (D28).
const noFigure = (why) => ({
  active: false, why, keepers: [], kept: [], lost: [], notCounted: [], gone: [], leftOut: [], total: null, weaponUnkept: null, requiredUnkept: [],
});

// selection: a Selection of select.js whose worn picks and carried special-attack weapons carry
// `risk` (pick.risk, special.risk: { loss, basis, to, keepValue, designated, … }; null for
// ammunition a weapon fires). ctx: the SetupContext. call: the SetupCall, with call.risk.
// keepers: the places the rule designated, in the order it took them ('weapon', a worn slot,
// 'special'). leftOut: the special-attack weapons it left in the bank, each with its cause.
// → SelectionRisk (W§5.6 steps 11 to 13, the plan's 5.6) {
//     active, why: null|'off'|'noPrices'|'noTable',
//     keepers: [place], kept: [RiskEntry], lost: [RiskEntry], notCounted: [name], gone: [name],
//     leftOut: [{ ref, ownedId, loss, basis, cause }], total: number|null,
//     weaponUnkept: { name, gp, cheaper?: { name, gp }, role?: 'cheapest' }|null, requiredUnkept: [{ slot, name, gp }] }
//   (cheaper and role are put on by select.js: the weapon it would wear under the limit while
//   something is kept, and with nothing kept the listed weapon of least loss, the stage 3b part 1
//   plan's D1)
//   RiskEntry { place, ownedId, name, loss, basis, to, keepValue, designated }; place 'tool': the tool a
//   skilling setup carries because it cannot wield it (slots.weapon.tool), the weapon of such a setup
// The one place the figure and the kept items are worked out. kept: the K entries keptOf()
// keeps over everything worn and carried; lost: the rest, in the order worn, then carried;
// total: the sum of the losses of `lost` that are known; notCounted: those of `lost` whose loss
// is not known, but what is lost for good, which is `gone`. Where the rule ran: weaponUnkept,
// the weapon when it is over the limit and not kept (step 13); requiredUnkept, the items of a
// slot a row of required items locks (its primary reason REQUIRED) over the limit and not kept
// (D26). Without a death table or prices nothing is worked out (D28), whatever the switch says;
// with the switch off what the walk would wear anywhere else is summed, and nothing is designated.
// null for a call without a profile.
export function summariseRisk(selection, ctx, call, { keepers = [], leftOut = [] } = {}) {
  const profile = isObject(call?.risk) ? call.risk : null;
  if (profile === null) return null;
  const why = whyNot(ctx, profile);
  if (why === 'noTable' || why === 'noPrices') return noFigure(why);
  const active = why === null;
  const limit = profile.limit;

  const entryOf = (place, ownedId, risk) => ({
    place,
    ownedId,
    name: ctx.index.nameOf(ownedId),
    loss: risk.loss,
    basis: risk.basis,
    to: Array.isArray(risk.to) ? [...risk.to] : null,
    keepValue: risk.keepValue,
    designated: active && risk.designated === true,
  });
  const entries = [];
  // What is always lost takes no kept place (keptOf()): it is in `lost`, and in the figure.
  const alwaysLost = new Set();
  const add = (place, ownedId, risk) => {
    const entry = entryOf(place, ownedId, risk);
    if (risk.alwaysLost === true) alwaysLost.add(entry);
    entries.push(entry);
  };
  for (const slot of WORN_SLOTS) {
    const pick = selection?.slots?.[slot]?.pick;
    if (isObject(pick) && isObject(pick.risk)) add(slot, pick.ownedId, pick.risk);
  }
  const tool = selection?.slots?.weapon?.tool;
  if (isObject(tool?.risk)) add('tool', tool.ownedId, tool.risk);
  for (const carried of listOf(selection?.special)) {
    if (isObject(carried?.risk)) add('special', carried.ownedId, carried.risk);
  }

  const keptAmong = keptOf(entries.map((entry) => ({ entry, keepValue: entry.keepValue, loss: entry.loss, alwaysLost: alwaysLost.has(entry) })), profile.kept);
  const kept = keptAmong.map((each) => each.entry);
  const isKept = new Set(kept);
  const lost = entries.filter((entry) => !isKept.has(entry));
  const known = (entry) => Number.isFinite(entry.loss);
  const over = (entry) => !isKept.has(entry) && known(entry) && entry.loss > limit;
  const weapon = entries.find((entry) => entry.place === 'weapon') ?? entries.find((entry) => entry.place === 'tool');
  const required = (entry) => entry.place !== 'weapon' && entry.place !== 'special' && selection.slots[entry.place]?.reason?.code === 'REQUIRED';
  return {
    active,
    why,
    keepers: active ? listOf(keepers).filter(isText) : [],
    kept,
    lost,
    notCounted: lost.filter((entry) => !known(entry) && entry.basis !== 'gone').map((entry) => entry.name),
    gone: lost.filter((entry) => entry.basis === 'gone').map((entry) => entry.name),
    leftOut: active ? listOf(leftOut).map((entry) => ({ ...entry, ref: { ...entry.ref } })) : [],
    total: lost.filter(known).reduce((sum, entry) => sum + entry.loss, 0),
    weaponUnkept: active && weapon !== undefined && over(weapon) ? { name: weapon.name, gp: weapon.loss } : null,
    requiredUnkept: active ? entries.filter((entry) => required(entry) && over(entry)).map((entry) => ({ slot: entry.place, name: entry.name, gp: entry.loss })) : [],
  };
}
