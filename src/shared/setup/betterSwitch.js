// A switch the wiki's inventory packs, where the bank holds it and something better (ruling E of the second
// round of the bank's best). The inventories of the Royal Titans pack Mystic robes, Ahrim's robes and Ava's
// accumulator, and a bank that held them packed them as written beside Virtus robes and Dizana's quiver; a
// Dragon dagger was packed beside Dragon claws. What the bank holds better takes the cell, as it takes a worn
// slot from a listed pick (better.js): the cell shows it, as a stand-in, with the reason (INV_SWITCH_BETTER).
//
// A switch gives way by the order that sets aside a listed pick of a worn slot (CLEAR), or to what is better in
// all, of its own slot and style, with the conditions of that rule (betterSwitch() of better.js). Where the best
// of them is what the setup on screen wears, the switch does nothing the setup does not do already, and the
// cell is covered (INV_COVERED). What another cell packs is never packed twice: the next best is taken.
//
// What stays as the wiki packs it:
//   - a count: a stack, or more than one copy of the item; ammunition, and a weapon that is not packed for its
//     special attack: which weapon is best hangs on the monster, and a phase may need that one;
//   - an item packed for a job of its own (itemJobs.js): a teleport, a thrall book or a god book, a tool, a ring
//     of recoil; what keeps off what the monsters do (a Slayer helmet, a dragonfire shield, a Serpentine helm);
//     what the monsters there ask for, and what is worn at that boss for more than its bonuses;
//   - an item that gives more than one style something (Barrows gloves, an Amulet of fury): an inventory packs
//     it for all of them, as a table for switching chooses its gloves for every style at once;
//   - a piece of a set that works only whole (Void), and a piece of a set the inventory packs whole, with what
//     the setup wears and the weapon the set needs (Ahrim's with its staff, crystal armour with its bow);
//   - in the Wilderness, where cheap gear is packed to be lost; for a skilling activity; in a table closed for
//     what no list counts; and in an inventory, or under a table, for a purpose that limits what may be worn (a
//     pure, free-to-play, a low risk).
// A special-attack weapon gives way only to one whose special attack does the same (lowers defence, or hits
// hard: specialJobOf() of itemJobs.js), of its style and ready to use, that the wiki's special-attack lists
// place above it as clearly; not where the setup carries it already (the Carry list, from the table's own
// special list), and not a poisoned one, which is packed for its poison.
//
// The gear of another style that an inventory carries in the slots of what the setup wears (INV_SWITCH_SWAP) is
// what the page's setup of that style wears from the bank (takeover.js, swapFor()). That setup may keep a
// listed item because its table is written for more than one style at once (a tribrid table keeps the Amulet of
// fury it lists): the switch is for one style, so it gives way where it would in a table for that style alone
// (swapInstead()).

import { hasWord } from './activity.js';
import { lacksOf } from './ammunition.js';
import { CLEAR, betterHeld, betterSwitch, isOfWholeSet, listNameOf, switchMayGiveWay } from './better.js';
import { clearForFill, lessInNothing, unlikeUpgraded } from './checkBetter.js';
import { evaluateCondition } from './conditions.js';
import { jobOfItem, specialJobOf } from './itemJobs.js';
import { reason } from './reasons.js';
import { isCheap, riskOf } from './risk.js';
import { heldView, itemClass, selectionOf } from './switches.js';
import { jobRole } from './takeover.js';
import { gives } from './weapons.js';

const COMBAT = ['melee', 'ranged', 'magic'];
// A wiki name that ends in a poison mark: "Dragon dagger(p++)".
const POISONED = /\(p\+{0,2}\)\s*$/i;
// The words of an inventory, or of the table it is packed under, whose purpose limits what may be worn.
const LIMITS = ['1 defence', 'defence pure', 'pure', 'free-to-play', 'f2p', 'low risk', 'smuggle'];
// The kind of the stand-in (switches.js, STAND_IN_KINDS).
export const BETTER_KIND = 'better';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const labelsOf = (variant) => [variant?.label, variant?.tabLabel, variant?.style];

// Whether an inventory, or the table it is packed under, is for a purpose that limits what may be worn.
const isLimited = (variants, label) => hasWord(LIMITS, [...variants.flatMap(labelsOf), label]);

// Whether an item of a worn slot gives a style besides its own something: it is packed for all of them.
const isAllRound = (row) => COMBAT.some((cls) => cls !== itemClass(row) && gives(row, cls));

// A held copy that may be packed: found, not marked as unusable, not broken, under the limit of a call that has
// one, no piece of a set that works only whole, and allowed by its conditions (a Slayer helmet off task is not).
function mayPack(ctx, call, id) {
  const { index, ownership, conditionIndex } = ctx;
  if (!(ownership.qty(id) > 0) || ownership.marked(id) || index.versionClass(id) === 'broken') return false;
  if (isObject(call?.risk) && call.risk.on === true && !isCheap(riskOf(ctx, id), call.risk.limit)) return false;
  if ((conditionIndex?.setOf?.(id) ?? null) !== null) return false;
  const state = { sets: {}, weapon: null, wikiListed: false };
  return !listOf(conditionIndex?.rowsOf?.(id)).some((entry) => evaluateCondition(entry.condition, ctx, call, state) === 'unmet');
}

// Whether a held item is a piece of a set that works only whole, or of one whose pieces, and the weapon it needs,
// are all among `packed`: the held ids the inventory names and what the setup wears.
function isOfPackedSet(ctx, id, packed) {
  const { conditionIndex } = ctx;
  if ((conditionIndex?.setOf?.(id) ?? null) !== null) return true;
  const has = (ids) => listOf(ids).some((each) => packed.includes(each));
  return listOf(conditionIndex?.setsOf?.(id)).some((setId) => {
    const { pieces, companion } = conditionIndex.allSets[setId];
    return pieces.every((piece) => has(piece.ids ?? Object.values(piece.byClass ?? {}).flat())) && (companion === null || has(companion.ids));
  });
}

// What the reason says of an answer of better.js: the lists that place it higher, or the bonus that is.
function countsOf(ctx, slot, { id, lists, shared, like, metric, value, than }) {
  if (metric !== undefined) return { metric, value, than };
  const as = listNameOf(ctx, slot, id);
  return { lists, shared, ...(as === null ? {} : { as }), ...(like === undefined ? {} : { like }) };
}
const basisOf = (better) => (better.metric === undefined ? 'order' : 'bonus');

const standOf = (ctx, id, slot) => ({
  ownedId: id, ref: heldView(ctx.index, id), kind: BETTER_KIND, variantId: null, variantLabel: null, slot, cls: itemClass(ctx.index.equipmentFor(id)), ammo: null, lacks: null,
});

// The special-attack weapon of the bank that does what the wiki's does, better. → as packedInstead().
function specialInstead(ctx, call, { ref, ownedId, book, use }) {
  const { index, ownership } = ctx;
  const order = ctx.specialOrder;
  const role = jobRole(index, ref, book.roleOf(ref));
  const wanted = specialJobOf(ref.wikiName);
  if (role?.kind !== 'special' || POISONED.test(ref.wikiName) || wanted === null || wanted === 'skill' || typeof order?.compare !== 'function') return null;
  if (listOf(book.carried).some((entry) => ref.itemIds.includes(entry?.ownedId))) return null;
  const cls = itemClass(index.equipmentFor(ownedId));
  const candidates = ownership.inSlot('weapon').filter((id) => !ref.itemIds.includes(id) && use(id) === null && mayPack(ctx, call, id)
    && specialJobOf(index.nameOf(id)) === wanted && itemClass(index.equipmentFor(id)) === cls && lacksOf(ctx, id) === null && CLEAR(order.compare(id, ownedId)));
  const wins = (id) => candidates.filter((other) => other !== id && CLEAR(order.compare(id, other))).length;
  const [best] = candidates.map((id) => ({ id, wins: wins(id), lists: order.lists(id) })).sort((a, b) => b.wins - a.wins || b.lists - a.lists || a.id - b.id);
  if (best === undefined) return null;
  const { shared, aAbove } = order.compare(best.id, ownedId);
  const stand = standOf(ctx, best.id, 'weapon');
  return { stand, because: reason('INV_SWITCH_BETTER', { basis: 'special', wikiItem: ref.wikiName, chosen: stand.ref.wikiName, use: wanted, lists: aAbove, shared }) };
}

// ctx: the SetupContext. call: the call the inventory is annotated for (its variant is null for an inventory of
// no table). ref: the ItemRef of a gear switch whose cells the bank fills. ownedId: the held copy that fills them.
// need: how many the cells of its group pack. book: the RoleBook of the setup on screen. use(id): by what an id is
// in use, as takeOver() of takeover.js asks it. named: [itemId], every id a cell of the grid names. label: the
// label of the inventory.
// → { stand: Stand, because: Reason } where a better held item is packed in its place, its Stand as takeOver()
// gives one, of the kind BETTER_KIND; { covered: { ownedId, ref, by: 'worn' } } where the best is what the
// setup on screen wears; null where the wiki's item stays.
export function packedInstead(ctx, call, { ref, ownedId, need, book, use, named = [], label = null }) {
  const { index, ownership } = ctx;
  if (!isObject(book) || need !== 1 || !switchMayGiveWay(ctx, call) || isLimited([call?.variant], label)) return null;
  const row = index.equipmentFor(ownedId);
  if (!isObject(row) || row.slot === 'ammo') return null;
  if (row.slot === 'weapon') return specialInstead(ctx, call, { ref, ownedId, book, use });
  const cls = itemClass(row);
  if (!COMBAT.includes(cls) || isAllRound(row) || jobOfItem(ref.wikiName) !== null) return null;
  const packed = [...listOf(named).filter((id) => ownership.qty(id) > 0), ...listOf(book.worn)];
  if (isOfPackedSet(ctx, ownedId, packed)) return null;
  const free = ownership.inSlot(row.slot).filter((id) => !ref.itemIds.includes(id) && [null, 'worn'].includes(use(id)) && mayPack(ctx, call, id));
  const [best] = betterSwitch(ctx, call, { slot: row.slot, pickId: ownedId, held: () => new Map(free.map((id) => [index.equipmentFor(id), id])), cls });
  if (best === undefined) return null;
  if (use(best.id) === 'worn') return { covered: { ownedId: best.id, ref: heldView(index, best.id), by: 'worn' } };
  const stand = standOf(ctx, best.id, row.slot);
  return { stand, because: reason('INV_SWITCH_BETTER', { wikiItem: ref.wikiName, chosen: stand.ref.wikiName, basis: basisOf(best), slot: row.slot, cls, ...countsOf(ctx, row.slot, best) }) };
}

// ctx, call: as packedInstead() takes them. table: the page's table of the style carried (otherStyle() of
// takeover.js). stand: the Stand of the kind swap that swapFor() gave, what its setup wears. use: as
// packedInstead() takes it. label: the label of the inventory.
// → { stand, said } where the bank holds better for that style alone: the Stand of the better item, of the same
// kind, and what INV_SWITCH_SWAP says of it besides ({ instead, lists, shared, as, like } or { instead, metric,
// value, than }); null where what the setup wears is carried.
export function swapInstead(ctx, call, { table, stand, use, label = null }) {
  const { index, ownership } = ctx;
  if (!isObject(stand) || ['weapon', 'ammo'].includes(stand.slot) || isLimited([call?.variant, table], label)) return null;
  const { slots = {} } = selectionOf(ctx, call, table);
  const pick = slots[stand.slot]?.pick ?? null;
  if (pick === null || pick.ownedId !== stand.ownedId || pick.above !== undefined || pick.lesser !== undefined) return null;
  const wears = Object.fromEntries(Object.entries(slots).map(([at, each]) => [at, each?.pick?.ownedId]));
  if (isOfWholeSet(ctx, wears, stand.slot)) return null;
  const free = ownership.inSlot(stand.slot).filter((id) => id !== stand.ownedId && use(id) === null && mayPack(ctx, call, id));
  const place = Number.isInteger(pick.wikiRow) ? { row: pick.wikiRow, tier: pick.wikiTier } : null;
  const better = betterHeld(ctx, { ...call, variant: table }, {
    slot: stand.slot, pickId: stand.ownedId, place, held: () => new Map(free.map((id) => [index.equipmentFor(id), id])), cls: table.combatClass,
    weaponRow: Number.isInteger(wears.weapon) ? index.equipmentFor(wears.weapon) : null, oneStyle: true,
  });
  if (better === null || better.through !== undefined) return null;
  return { stand: { ...stand, ownedId: better.id, ref: heldView(index, better.id), cls: itemClass(index.equipmentFor(better.id)) }, said: { instead: index.nameOf(stand.ownedId), ...countsOf(ctx, stand.slot, better) } };
}

// The check of a cell whose held switch gave way (checkInventory() of inventory.js), by a reading of its own.
// cell: the wiki's cell. shown: what the inventory says of it. need: how many its group packs.
// → [what is wrong], each a sentence of its own; [] for any other cell.
export function checkPackedInstead(ctx, call, { cell, shown, need = 1 }) {
  const stand = shown?.standIn;
  if (stand?.kind !== BETTER_KIND) return [];
  const { index, ownership } = ctx;
  const found = ownership.find(cell.ref);
  const wiki = found?.ownedId;
  const [own, other] = [wiki, stand.ownedId].map((id) => (Number.isInteger(id) ? index.equipmentFor(id) : null));
  const said = shown.reason?.params ?? {};
  const name = index.nameOf(stand.ownedId);
  const faults = [];
  const fault = (what) => faults.push(`${name} is packed for ${cell.ref.wikiName}, ${what}`);
  if (!(ownership.total(cell.ref.itemIds) >= need) || !isObject(own)) return [`${name} is packed for ${cell.ref.wikiName} as better, and that is not held`];
  if (need !== 1) fault(`which the wiki packs ${need} of`);
  if (call?.wilderness === true || (call?.zone ?? null) !== null || call?.risk?.on === true) fault('in the Wilderness');
  if (call?.activity?.skilling === true) fault('for a skilling activity');
  if (shown.reason?.code !== 'INV_SWITCH_BETTER' || said.wikiItem !== cell.ref.wikiName || said.chosen !== heldView(index, stand.ownedId).wikiName) fault('and the reason does not say so');
  if (own.slot !== other?.slot) fault(`which is of the slot ${own.slot}`);
  if (own.slot === 'weapon') {
    const counted = ctx.specialOrder?.compare?.(stand.ownedId, wiki) ?? { shared: 0, aAbove: 0, bAbove: 0 };
    const placing = counted.aAbove + counted.bAbove;
    if (specialJobOf(cell.ref.wikiName) === null || specialJobOf(name) !== specialJobOf(cell.ref.wikiName)) fault('and its special attack does not do the same');
    if (itemClass(own) !== itemClass(other)) fault('and is of another style');
    if (POISONED.test(cell.ref.wikiName)) fault('which is packed for its poison');
    if (placing < 5 || counted.aAbove / placing < 0.9 || counted.aAbove * 2 <= counted.shared) fault(`and the special-attack lists place it higher in ${counted.aAbove} of ${counted.shared} alone`);
    return faults;
  }
  if (jobOfItem(cell.ref.wikiName) !== null) fault('which is packed for a job of its own');
  if (COMBAT.some((cls) => cls !== itemClass(own) && gives(own, cls))) fault('which gives more than one style something');
  if (said.cls !== itemClass(own)) fault(`for ${said.cls}, and ${cell.ref.wikiName} is ${itemClass(own)}`);
  const counted = ctx.gearOrder?.compare?.(own.slot, stand.ownedId, wiki) ?? { shared: 0, aAbove: 0, bAbove: 0 };
  const why = said.basis === 'bonus' ? lessInNothing(ctx, { slot: own.slot, id: stand.ownedId, instead: wiki, cls: itemClass(own), weaponRow: null, said })
    : said.like !== undefined ? unlikeUpgraded(ctx, { id: stand.ownedId, like: said.like, cls: itemClass(own), weaponRow: null, counted })
      : counted.aAbove !== said.lists || counted.shared !== said.shared || !(counted.aAbove + counted.bAbove >= 5 && counted.aAbove / (counted.aAbove + counted.bAbove) >= 0.9 && clearForFill(counted))
        ? [`and the lists place it higher in ${counted.aAbove} of ${counted.shared}, not as the reason says in ${said.lists} of ${said.shared}, or not clearly`] : [];
  for (const what of why) fault(what);
  return faults;
}
