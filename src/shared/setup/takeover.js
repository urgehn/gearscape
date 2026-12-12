// The bank takes over (the no-blank-cells work): what "From my bank" puts in a gear cell of a wiki
// inventory whose item the synced bank does not hold, or whose item the setup already wears.
//
// The wiki's inventory says which job a cell has; the bank's best item for that job takes it. What
// the page's own tables say comes first (switches.js, D3 and D4): the alternatives beside the item,
// what the page's setup of that style wears from the bank, the other rows of the list. Where they
// name nothing the bank holds, the bank's best item of the slot and the style is taken by the same
// estimate that fills a slot of a setup (fill.js). Nothing here is ranked by damage.
//
// Three rules keep the answer sensible:
//   - Where the best item for the job is in use already, worn by the setup or in the same
//     inventory, the job is done: the cell takes no weaker second item. It is said to be covered,
//     and the inventory gives the slot to something else (inventory.js).
//   - An item that is carried for something other than its bonuses (a teleport, a tool, the fourth
//     tier of a diary reward) gets no stand-in but a version of itself.
//   - A piece of a set that only works whole (Guthan's, Void) is never stood in for, or taken, piece
//     by piece.

import { evaluateCondition } from './conditions.js';
import { bestAmmoStrOf, rankSlot, rankWeapons } from './fill.js';
import { isCheap, riskOf } from './risk.js';
import { fillCandidates } from './select.js';
import { altsOfCell, cellsIn, heldView, itemClass, selectionOf, tablesOf } from './switches.js';
import { ammoFits, ammoKindOf, weaponFacts } from './weapons.js';
import { isPartialTable } from './coverage.js';

const WEAPON_LISTS = ['weapon', 'twoHanded'];
const SPECIAL_LIST = 'special';
// A wiki name that ends in a poison mark: "Dragon dagger(p++)" (D4 of the set alternative plan).
const POISONED = /\(p\+{0,2}\)\s*$/i;

// Weapon-slot and worn items the wiki packs for something other than fighting in their style: tools,
// a special effect of their own, a teleport. Where a table of the page lists one it is judged as any
// other; where none does, no other weapon does its job.
const OWN_JOB = [
  /\b(pickaxe|harpoon|felling axe|machete|knife|butterfly net)\b/i,
  /^(bronze|iron|steel|black|mithril|adamant|rune|dragon|crystal|infernal|3rd age|gilded) axe\b/i,
  /^(blisterwood|ivandis) /i,
  /^keris partisan of /i,
  /^dinh's bulwark/i,
  /thrownaxe$/i,
  /^wilderness sword/i,
  /^slayer's staff/i,
  /^xeric's talisman/i,
  /^(dramen|lunar) staff/i,
];

// A set worn for what it does whole (Guthan's heals): none of its pieces has a stand-in, whatever a
// table lists beside it.
const SET_JOB = /^guthan's /i;
// The fewest worn pieces of a style that make an inventory one that packs the style.
const MIN_STYLE_PIECES = 3;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.toLowerCase() : '');
const listsOf = (slot) => (slot === 'weapon' ? WEAPON_LISTS : [slot]);

// The marks a version of an item carries in its name and the item itself does not: "Blessed " in
// front, an upgrade, a colour or its charges in brackets behind, the tier of a diary reward.
const VERSION_MARK = /\s*\((f|i|e|ei|r|ri|c|or|l|u|t|\d+)\)$/i;
const DIARY_TIER = /\s([1-4])$/;
// → { base, tier }: the name without those marks, and the diary tier (0 for none).
function versionOf(name) {
  let base = lower(name).replace(/^blessed\s+/, '').trim();
  const tier = Number(DIARY_TIER.exec(base)?.[1] ?? 0);
  if (tier > 0) base = base.replace(DIARY_TIER, '');
  for (;;) {
    const next = base.replace(VERSION_MARK, '');
    if (next === base) return { base, tier };
    base = next;
  }
}

// Whether a wiki name is of an item that is carried for a job of its own (OWN_JOB).
export const hasOwnJob = (name) => OWN_JOB.some((pattern) => pattern.test(typeof name === 'string' ? name : ''));

// The table whose bank walk answers for a style on a page: the first whole table of the class that is
// written for no special circumstance, else the first whole one; null where the page has none.
export function tableOfClass(activity, cls) {
  const whole = tablesOf(activity).filter((variant) => variant.combatClass === cls && !isPartialTable(Object.keys(variant.gear.slots)));
  return whole.find((variant) => variant.special !== true) ?? whole[0] ?? null;
}

// ctx: the SetupContext. call: the call of the setup on screen. ref: the ItemRef of a gear cell of
// which nothing is held. role: its Role (cellRole() of switches.js), or null. use(id): where every
// held copy of an id is in use, by what: 'worn' (the setup on screen wears it), 'grid' (another cell
// of the inventory names it or a switch was added for it), 'stood' (it stands in for an earlier
// cell), 'carried' (a special-attack weapon the setup carries); null while a copy is free.
// weapons: [itemId] the setup wears or the grid holds, for ammunition. carried: Selection.special.
// → { stand: Stand } | { covered: { ownedId, ref, by: 'worn'|'grid' } } | null
//   Stand { ownedId, ref: RefView, kind, variantId, variantLabel, slot, cls, ammo }: the held copy,
//     named and shown as a pick is; the table it comes from, null where no table names it; its worn slot
//     and its class; and, where a weapon fires other ammunition than the wiki's item, some where it fires
//     none, or none where it fires some, { wiki, standIn }, the kinds each fires (null for none), for
//     INV_SWITCH_AMMO. Its kind, of STAND_IN_KINDS of switches.js:
//     'cell'       an alternative the wiki writes beside the item
//     'listed', 'fill'  what the setup of a table that names the item wears in the slot from the bank, of
//                  its list or filled in
//     'row'        an alternative of another row of the lists that name it
//     'special', 'carried'  a special-attack weapon of the lists that name it; carried where the setup
//                  on screen carries it
//     'version'    a version of the wiki's item: without its upgrade, or of a lower diary tier
//     'page'       what the page's setup of the item's style wears from the bank
//     'bank'       the bank's best item of the slot and the style, by GearScape's estimate
//     'anySpecial' for a special-attack weapon, one the wiki's tables list as such for other fights
//   covered  the best item for the job is in use: nothing else is brought for it.
// null without a known bank, and where nothing the bank holds does the job.
export function takeOver(ctx, call, ref, role, use, { weapons = [], carried = [] } = {}) {
  const { index, ownership, conditionIndex } = ctx;
  if (ownership.bankKnown !== true || !isObject(ref) || !Number.isInteger(ref.displayId)) return null;
  const wikiRow = index.equipmentFor(ref.displayId);
  if (!isObject(wikiRow) || typeof wikiRow.slot !== 'string') return null;

  const { slot } = wikiRow;
  const cls = itemClass(wikiRow);
  const isWeapon = slot === 'weapon';
  const isAmmo = slot === 'ammo';
  const special = role?.kind === 'special';
  const profile = isObject(call?.risk) && call.risk.on === true ? call.risk : null;
  const carriedIds = listOf(carried).map((entry) => entry?.ownedId);
  const weaponRows = listOf(weapons).map((id) => index.equipmentFor(id)).filter(isObject);
  const fires = isWeapon ? weaponFacts(wikiRow).takes : isAmmo ? ammoKindOf(wikiRow) : null;
  const inGateSet = (id) => (conditionIndex?.setOf?.(id) ?? null) !== null;

  // Whether a piece gives the style of the wiki's item anything: an attack or a strength bonus of it.
  const adds = (row) => {
    const bonus = (...values) => values.some((value) => value > 0);
    if (cls === 'ranged') return bonus(row.offensive?.ranged, row.bonuses?.ranged_str);
    if (cls === 'magic') return bonus(row.offensive?.magic, row.bonuses?.magic_str);
    return bonus(row.offensive?.stab, row.offensive?.slash, row.offensive?.crush, row.bonuses?.str);
  };
  // Whether a held copy can do the job at all, in use or not. named: the variant whose table names it
  // for the job, or null. beside: it stands in a cell that names the wiki's item. judged: a bank walk
  // has held it to the conditions of the item already. plain: a piece that gives the style nothing (a
  // Lightbearer, a Serpentine helm) will do.
  function fits(id, { named = null, beside = false, judged = false, plain = false } = {}) {
    if (!Number.isInteger(id) || !(ownership.qty(id) > 0) || ownership.marked(id) || index.versionClass(id) === 'broken') return false;
    const row = index.equipmentFor(id);
    if (!isObject(row) || row.slot !== slot) return false;
    if (itemClass(row) !== cls) {
      // An all-round piece (Barrows gloves, an Amulet of fury) is of another class by its own bonuses,
      // and does the job where the wiki's table of the class lists it. An item of no class is worn for
      // something else (a Spectral spirit shield), which a piece of some style does only where the wiki
      // writes it beside the item.
      if (isWeapon || isAmmo || named === null) return false;
      if (cls === null ? !beside : named.combatClass !== cls) return false;
      if (cls !== null && !plain && itemClass(row) !== null && !adds(row)) return false;
    }
    if (isAmmo && (ammoKindOf(row) !== fires || !weaponRows.some((weapon) => ammoFits(row, weapon)))) return false;
    if (!judged) {
      if (inGateSet(id)) return false;
      const state = { sets: {}, weapon: null, wikiListed: named !== null };
      if (listOf(conditionIndex?.rowsOf?.(id)).some((entry) => evaluateCondition(entry.condition, ctx, call, state) === 'unmet')) return false;
    }
    return profile === null || isCheap(riskOf(ctx, id), profile.limit);
  }

  const stand = (ownedId, kind, variant) => {
    const row = index.equipmentFor(ownedId);
    const own = isWeapon ? weaponFacts(row).takes : null;
    return {
      ownedId,
      ref: heldView(index, ownedId),
      kind,
      variantId: variant?.id ?? null,
      variantLabel: variant?.label ?? null,
      slot,
      cls: itemClass(row),
      // What a weapon fires where that is not what the wiki's item fires (D8).
      ammo: isWeapon && !special && own !== fires ? { wiki: fires, standIn: own } : null,
    };
  };

  // The answers of some candidates in their order: the first that fits settles the job, free or in
  // use. A copy that stands in for an earlier weapon cell settles nothing: the wiki packs two
  // weapons there. A special-attack weapon in use leaves the cell to the next one, and so does
  // ammunition: the wiki packs a second kind of it. first: the first copy in use, which covers the
  // cell where none is free.
  let first = null;
  function settle(candidates) {
    for (const { id, kind, variant = null, ...how } of candidates) {
      if (!fits(id, how)) continue;
      const by = use(id);
      if (by === null) return { stand: stand(id, kind, variant) };
      const covered = { ownedId: id, ref: heldView(index, id), by: by === 'worn' ? 'worn' : 'grid' };
      first ??= { covered };
      if (!special && !isAmmo && !(isWeapon && by === 'stood')) return { covered };
    }
    return null;
  }
  // The held copies of an alternative, the one ownership.find() prefers first.
  const copiesOf = (alt) => {
    if (alt?.ref?.kind === 'text') return [];
    const ids = listOf(alt?.ref?.itemIds).filter((id) => ownership.qty(id) > 0);
    const best = ownership.find({ itemIds: ids })?.ownedId;
    return best === undefined ? ids : [best, ...ids.filter((id) => id !== best)];
  };
  const ofCells = (cells, kind, variant) => cells.flatMap(altsOfCell).flatMap(({ alt }) => copiesOf(alt)).map((id) => ({ id, kind, variant, named: variant, beside: kind === 'cell' }));

  if (SET_JOB.test(ref.wikiName)) return null;

  // 1. A version of the wiki's own item. A poisoned name asks for the poison, not for the weapon.
  if (!POISONED.test(ref.wikiName)) {
    const wiki = versionOf(ref.wikiName);
    const versions = ownership.inSlot(slot)
      .filter((id) => !ref.itemIds.includes(id))
      .map((id) => ({ id, ...versionOf(index.nameOf(id)) }))
      .filter(({ base, tier }) => base === wiki.base && (wiki.tier === 0) === (tier === 0) && tier <= wiki.tier)
      .sort((a, b) => b.tier - a.tier || a.id - b.id);
    for (const { id } of versions) {
      // Of the same item, whatever its class: an upgrade can give an item the bonuses of one.
      if (ownership.marked(id) || index.versionClass(id) === 'broken' || (profile !== null && !isCheap(riskOf(ctx, id), profile.limit))) continue;
      const by = use(id);
      return by === null ? { stand: stand(id, 'version', null) } : { covered: { ownedId: id, ref: heldView(index, id), by: by === 'worn' ? 'worn' : 'grid' } };
    }
  }
  // A poisoned special-attack weapon is packed for its poison (D4).
  if (special && POISONED.test(ref.wikiName)) return null;

  // 2. The tables that name the item (D3, D4).
  const byId = new Map(tablesOf(call?.activity).map((variant) => [variant.id, variant]));
  const places = listOf(role?.cells);
  const naming = [...new Set(places.map((place) => place.variantId))].map((id) => byId.get(id)).filter(Boolean);
  const isNamingRow = (variant, list, row) => places.some((place) => place.variantId === variant.id && place.list === list && place.row === row);
  if (special) {
    const listed = naming.flatMap((variant) => {
      const cells = cellsIn(variant, [SPECIAL_LIST]).map(({ cell }) => cell);
      const own = cells.filter((cell) => isNamingRow(variant, SPECIAL_LIST, cell.row));
      return ofCells([...own, ...cells.filter((cell) => !own.includes(cell))], 'special', variant);
    }).map((each) => ({ ...each, kind: carriedIds.includes(each.id) ? 'carried' : 'special' }));
    const order = ctx.specialOrder;
    const elsewhere = typeof order?.has !== 'function' ? [] : ownership.inSlot('weapon').filter((id) => order.has(id) && itemClass(index.equipmentFor(id)) === cls);
    const beats = (id) => elsewhere.filter((other) => other !== id && order.compare(id, other).aAbove > order.compare(id, other).bAbove).length;
    const ranked = elsewhere.map((id) => ({ id, wins: beats(id), lists: order.lists(id) })).sort((a, b) => b.wins - a.wins || b.lists - a.lists || a.id - b.id);
    return settle([...listed, ...ranked.map(({ id }) => ({ id, kind: 'anySpecial' }))]) ?? first;
  }

  let ofTables = [];
  const lists = listsOf(slot);
  const pickOf = (variant) => selectionOf(ctx, call, variant).slots?.[slot]?.pick ?? null;
  const setless = cls === null && inGateSet(ref.displayId);
  if (role !== null && !setless) {
    const picks = naming.map((variant) => ({ variant, pick: pickOf(variant) })).filter(({ pick }) => pick !== null);
    // What fills the slot of a setup does nothing of what an item of no class is worn for.
    const ofPicks = (kind) => (kind === 'fill' && cls === null ? [] : picks).filter(({ pick }) => Number.isInteger(pick.wikiRow) === (kind === 'listed'))
      .map(({ variant, pick }) => ({ id: pick.ownedId, kind, variant, named: variant, judged: true }));
    // A weapon that fills the slot of such a table comes before the other rows of its list only where
    // it is of the category of the wiki's weapon (an axe for an axe).
    const sameKind = ({ id }) => !isWeapon || index.equipmentFor(id)?.category === wikiRow.category;
    const listed = [
      ...naming.flatMap((variant) => ofCells(cellsIn(variant, lists).filter(({ cell, list }) => isNamingRow(variant, list, cell.row)).map(({ cell }) => cell), 'cell', variant)),
      ...ofPicks('listed'),
      ...ofPicks('fill').filter(sameKind),
      ...naming.flatMap((variant) => ofCells(cellsIn(variant, lists).filter(({ cell, list }) => !isNamingRow(variant, list, cell.row)).map(({ cell }) => cell), 'row', variant)),
      ...ofPicks('fill').filter((each) => !sameKind(each)),
    ];
    const answer = settle(listed);
    if (answer !== null) return answer;
    ofTables = listed;
  }
  // What the tables list though it gives the style nothing, where the bank has nothing better.
  const atLeast = () => settle(ofTables.map((each) => ({ ...each, plain: true }))) ?? first;

  // 3. The page's setup of the item's style, then the bank's best of it. An item of no style is worn
  // for something else, and one with a job of its own that no table lists is not packed to fight with.
  if (cls === null || isAmmo || (role === null && (hasOwnJob(ref.wikiName) || (isWeapon && inGateSet(ref.displayId))))) return atLeast();
  const table = tableOfClass(call?.activity, cls);
  const pagePick = table === null ? null : pickOf(table);
  // No monster is fought with what only works on some: fillCandidates() holds every candidate to the
  // conditions of the setup on screen.
  const pool = fillCandidates(ctx, { ...call, variant: table ?? call?.variant ?? null }, slot, null, { listed: new Set(), ...(profile === null ? {} : { riskFilter: 'cheap' }) });
  const rows = [...pool.keys()];
  const ranked = isWeapon
    ? rankWeapons(rows.filter((row) => itemClass(row) === cls), { order: ctx.weaponOrder, staffOrder: ctx.staffOrder, bestAmmoStr: bestAmmoStrOf(ownership, index), wilderness: call?.wilderness === true })
    : rankSlot(slot, rows, { cls, weaponRow: null }).filter((row) => itemClass(row) === cls);
  return settle([
    ...(pagePick === null ? [] : [{ id: pagePick.ownedId, kind: 'page', variant: table, named: table, judged: true }]),
    ...ranked.map((row) => ({ id: pool.get(row), kind: 'bank', judged: true })),
  ]) ?? atLeast();
}

// The style a switching inventory carries for a setup that wears the one the wiki packs there: a
// page's inventory with the Ranged switches is written for a player who starts in Magic, and a setup
// on screen that wears the Ranged gear carries the Magic gear instead.
// ctx, call: as takeOver() takes them. cls: the style the setup on screen wears. packed: { [cls]: how
// many worn pieces (not weapons) of the style the inventory names }.
// → the table of the style to carry: of the page's whole tables of another style for which the bank
// holds a weapon (armour alone is no switch), in the order of the page, the first of a style the inventory does not pack (fewer than MIN_STYLE_PIECES pieces); where it
// packs every other style, the one it packs the least of; null where the page has no other.
export function otherStyle(ctx, call, cls, packed) {
  const { activity } = call;
  const styles = [...new Set(tablesOf(activity).map((variant) => variant.combatClass))].filter((each) => ['melee', 'ranged', 'magic'].includes(each) && each !== cls);
  const armed = (table) => {
    const pick = selectionOf(ctx, call, table).slots?.weapon?.pick ?? null;
    return pick !== null && itemClass(ctx.index.equipmentFor(pick.ownedId)) === table.combatClass;
  };
  const tables = styles.map((style) => tableOfClass(activity, style)).filter((table) => table !== null && armed(table));
  const count = (table) => packed[table.combatClass] ?? 0;
  return tables.find((table) => count(table) < MIN_STYLE_PIECES)
    ?? tables.reduce((best, table) => (best === null || count(table) < count(best) ? table : best), null);
}

// ctx, call: as takeOver() takes them. table: what otherStyle() answered. slot: the worn slot of a
// cell whose item the setup wears. use: as takeOver() takes it. → Stand of the kind 'swap', what the
// table's bank walk wears in the slot, where a copy of it is free; null otherwise.
export function swapFor(ctx, call, table, slot, use) {
  const pick = selectionOf(ctx, call, table).slots?.[slot]?.pick ?? null;
  if (pick === null || use(pick.ownedId) !== null) return null;
  const row = ctx.index.equipmentFor(pick.ownedId);
  if (!isObject(row)) return null;
  if (isObject(call?.risk) && call.risk.on === true && !isCheap(riskOf(ctx, pick.ownedId), call.risk.limit)) return null;
  return { ownedId: pick.ownedId, ref: heldView(ctx.index, pick.ownedId), kind: 'swap', variantId: table.id, variantLabel: table.label, slot, cls: itemClass(row), ammo: null };
}
