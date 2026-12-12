// Where the bank holds better than what the wiki's list gives (the bank-beats-a-lower-row rule).
//
// A gear list of the wiki names a few items, not every item. At the Abyssal Sire the ranged necks are
// Necklace of rupture, Amulet of fury, Amulet of glory: an account with a Necklace of anguish is told
// to wear the fury, because nobody wrote the anguish down. The wiki says elsewhere which of the two is
// better: over all its gear tables it places the anguish above the fury in 66 lists and below it in 2.
// "From my bank" is there to use the best the bank holds, so such an item takes the slot, with that
// count as its reason. Nothing here looks at damage.
//
// The rule is kept narrow, because a list can leave an item out on purpose:
//   - The order must be clear (CLEAR): over at least five lists that name both, in nine of ten of them.
//   - Both do the same job: the item is of the combat class of the table, and what it replaces is
//     worn for its bonuses, not for an effect (PROTECTS, itemJobs.js).
//   - What is worn against the monsters of this very activity keeps its slot, listed or not: a dragonfire
//     shield against dragons and wyverns (protectsHere(); elsewhere one that only fills the slot gives way
//     to a defender), and in the God Wars Dungeon an item of a god whose followers are there
//     (isOfGodThere()).
//   - A set works only whole: where the setup would wear one with every piece, and the weapon it needs,
//     none of them gives way (isOfWholeSet(), asked when every slot of the walk has its item).
//   - What replaces it is worth as much in the fight: never an item that helps the spells of one element
//     alone (order-exceptions.js), nor one that is weaker in the strength or the attack of the style and
//     stronger in neither.
//   - The wiki's first choice of a row 1 stands, but in a table for modest gear ("Budget", "Low
//     level"), whose first choice is modest too.
//   - A table written for something else than the style (a tank, prayer, one set, a tribrid) is left
//     as it is, and so are those of a skilling boss, and every setup for the Wilderness, where cheap gear
//     is listed to be lost: by its zone, the way through it (King Black Dragon) included, by the name of
//     the table, or because its monsters live there alone (isOfWilderness()).
//   - Where the gear is not all for the style of the table nothing is judged by that style: in a table
//     whose worn gear is hardly of it (a bow for one phase, all else for melee), and with an atlatl or a
//     salamander in hand.
//   - The weapon is not judged: what is best there hangs on the monster.

import { GODS_AT, GOD_ITEMS, ONE_ELEMENT_ITEMS, WILDERNESS_CATEGORIES } from '../data/order-exceptions.js';
import { isWildernessMaster, namesWilderness } from '../slayer/taskName.js';
import { hasWord } from './activity.js';
import { buildWeaponOrder, comparedMetrics, rankSlot, slotMetric } from './fill.js';
import { jobOfItem } from './itemJobs.js';
import { requiredFor } from './required.js';
import { gearClass, weaponFacts } from './weapons.js';

// How clear the order must be, of { shared, aAbove, bAbove }: to set aside what the list of this very
// setup names, nine of ten of at least five lists; to set aside a fill, which is an estimate by one
// bonus, more than half of at least ten lists, and twice as many as say the opposite. The rest of the
// lists that name both name them side by side.
export const CLEAR = ({ shared, aAbove }) => shared >= 5 && aAbove * 10 >= shared * 9;
export const MOSTLY = ({ shared, aAbove, bAbove }) => shared >= 10 && aAbove * 2 > shared && aAbove >= 2 * bAbove;
// The worn slots the rule is asked for: all but the weapon and the ammunition.
export const ORDERED_SLOTS = Object.freeze(['head', 'cape', 'neck', 'body', 'shield', 'legs', 'hands', 'feet', 'ring']);
const COMBAT_CLASSES = ['melee', 'ranged', 'magic'];

// Tables for an account with modest gear: here even the first choice of the list gives way.
const MODEST = ['budget', 'low level', 'mid level', 'entry level', 'entry mode', 'early-game', 'learner', 'first cape'];
// Tables that are written for something else than the best gear of their style, or for an account that
// is kept at a level.
const OWN_PURPOSE = [
  'tank', 'tribrid', 'hybrid', 'prayer', 'absorption', 'afk', 'defence', 'bulwark', 'low risk', 'smuggle', 'pure', 'free-to-play',
  'agility', 'graceful', 'diary', "dharok's", 'obsidian', 'blood moon', 'blue moon', 'eclipse moon', 'void', 'crystals',
];
// Worn for what it keeps off: dragonfire, poison and venom, a gaze, a lava floor.
const PROTECTS = /^(dragonfire|anti-dragon|ancient wyvern shield|elemental shield|mind shield|mirror shield|v's shield|serpentine helm|tanzanite helm|magma helm|insulated boots|granite boots|boots of|earmuffs|facemask|nose peg|spiny helmet|reinforced goggles|slayer helmet|black mask)/i;

const listOf = (value) => (Array.isArray(value) ? value : []);
const altsOf = (cells) => listOf(cells).flatMap((cell) => cell.parts).flatMap((part) => part.tiers).flatMap((tier) => tier.alts);

// tables: [{ slots: { [slot]: [cellHtml] } }], every gear table of the wiki as the bucket holds it.
// resolveIds: (wikiName, slot) → what buildWeaponOrder() takes.
// → GearOrder { build(slot), compare(slot, aId, bId) → { shared, aAbove, bAbove } }: buildWeaponOrder()
// of the lists of one worn slot. A slot's order is made by build(), or when it is first asked for: the
// engines build the slots of ORDERED_SLOTS one at a time, so that none is made in the middle of a
// setup. It stays in the main process.
export function buildGearOrder(tables, resolveIds) {
  const orders = new Map();
  const orderOf = (slot) => {
    if (!orders.has(slot)) orders.set(slot, buildWeaponOrder(listOf(tables).map((table) => ({ weapon: table?.slots?.[slot] })), (name) => resolveIds(name, slot)));
    return orders.get(slot);
  };
  return {
    build: (slot) => void orderOf(slot),
    compare: (slot, aId, bId) => orderOf(slot).compare(aId, bId),
  };
}

// clear: CLEAR or MOSTLY. → in how many of the lists that name both the wiki places a above b, as
// { lists, shared }; null where the order is not as clear as that.
export function placedAbove(gearOrder, slot, aId, bId, clear = CLEAR) {
  if (typeof gearOrder?.compare !== 'function') return null;
  const counted = gearOrder.compare(slot, aId, bId);
  return clear(counted) ? { lists: counted.aAbove, shared: counted.shared } : null;
}

const labelsOf = (variant) => [variant?.label, variant?.tabLabel, variant?.style];

// Whether a setup is for the Wilderness, where the cheap is worn: done there, or reached through it, by its
// zone; in a table that says so; or against monsters that live there alone. Those are the monsters that no
// master but Krystilia assigns, whose tasks are all done in the Wilderness, and the categories of
// WILDERNESS_CATEGORIES.
function isOfWilderness(ctx, { activity, variant, zone = null, wilderness }) {
  if (wilderness === true || zone !== null || labelsOf(variant).some(namesWilderness)) return true;
  if (listOf(activity?.categories).some((category) => WILDERNESS_CATEGORIES.includes(category))) return true;
  const masters = ctx.monstersOf(activity).flatMap((row) => listOf(row.assignedBy));
  return masters.length > 0 && masters.every(isWildernessMaster);
}

// Whether the worn gear of a table is of another style than the table: fewer than one in four of the
// items that are of a class are of the table's own. The Abyssal Sire's table with a bow for the first
// phase has 2 of 24. A count of one half would not do: what every style wears (an Amulet of fury, Barrows
// gloves) is of the melee class by its bonuses, and a modest magic table (Barrows, 8 of 27) lists much of it.
function isOfOtherStyle(ctx, variant) {
  if (!COMBAT_CLASSES.includes(variant?.combatClass)) return false;
  const classes = ORDERED_SLOTS.flatMap((slot) => altsOf(variant.gear?.slots?.[slot]))
    .map((alt) => gearClass(ctx.index.equipmentFor(alt.ref.displayId))).filter((cls) => cls !== null);
  return classes.filter((cls) => cls === variant.combatClass).length * 4 < classes.length;
}

// An atlatl shoots by the strength bonus of melee gear, and a salamander fights in any of the three styles.
const isOfNoOneStyle = (weaponRow) => weaponRow?.category === 'Salamander' || weaponFacts(weaponRow).takes === 'atlatlDart';

// ctx: the SetupContext. call: the SetupCall, with its variant. weaponRow: the weapon in hand, or null.
// → whether the order is asked at all in a slot of the setup, of a listed pick and of a fill alike.
export function asksOrder(ctx, call, slot, weaponRow = null) {
  return typeof ctx.gearOrder?.compare === 'function' && ORDERED_SLOTS.includes(slot) && call.activity?.skilling !== true
    && !isOfWilderness(ctx, call) && !isOfNoOneStyle(weaponRow) && !isOfOtherStyle(ctx, call.variant);
}

// Whether an item keeps off what the monsters of the activity do, by the table of required items: a
// dragonfire shield against dragons and wyverns. Not where a potion that gives immunity by itself is held,
// which the setup then packs.
const protectsHere = (ctx, call, slot, id) => requiredFor(ctx, call).rows
  .some((row) => row.slot === slot && !row.conditional && row.state !== 'immune' && row.ids.includes(id));

// Whether an item is of a god whose followers are at the boss of the activity, and leave its wearer alone.
const isOfGodThere = (activity, name) => listOf(GODS_AT[activity?.id?.replace(/^boss:/, '')]).some((god) => name.includes(god) || GOD_ITEMS[god].includes(name));

// Whether a listed pick may give way. place: { row, tier } of the pick in its list. name: its name.
export function mayGiveWay(call, place, name) {
  const { variant } = call;
  if (variant?.kind !== 'table' || variant.multiStyle === true || !COMBAT_CLASSES.includes(variant.combatClass)) return false;
  const labels = labelsOf(variant);
  if (hasWord(OWN_PURPOSE, labels)) return false;
  if (place.row === 1 && place.tier === 1 && !hasWord(MODEST, labels)) return false;
  // An Ardougne cloak is carried for its teleport, and worn as a cape like any other.
  return !PROTECTS.test(name) && (jobOfItem(name) === null || /^ardougne cloak/i.test(name));
}

// row, other: the equipment rows of two items of a slot. cls: the combat class of the setup. weaponRow: the
// weapon in hand, or null. → whether the first is weaker in the strength or the attack of the class and
// stronger in neither. The wiki places a Bonecrusher necklace above an Amulet of glory for what it does
// besides the fight.
function isWeaker(row, other, cls, weaponRow) {
  const [strength, attack] = comparedMetrics(cls).slice(0, 2).map((metric) => slotMetric(metric, weaponRow)).map((read) => read(row) - read(other));
  return Math.min(strength, attack) < 0 && Math.max(strength, attack) <= 0;
}

// ctx: the SetupContext. worn: { [slot]: held id|undefined }, what a walk wears before the order is asked.
// slot: one of its slots. → whether the item there is a piece of a set that is worn whole, with the
// companion weapon of a set that needs one: the walk then gives none of its pieces away.
export function isOfWholeSet(ctx, worn, slot) {
  const { index, conditionIndex } = ctx;
  const setsOf = (id) => (Number.isInteger(id) ? listOf(conditionIndex?.setsOf?.(id)) : []);
  return setsOf(worn[slot]).some((setId) => {
    const { pieces, companion } = conditionIndex.allSets[setId];
    return pieces.every((piece) => setsOf(worn[piece.slot]).includes(setId))
      && (companion === null || listOf(index.family(worn[companion.slot])).some((id) => companion.ids.includes(id)));
  });
}

// ctx, call, weaponRow: as asksOrder() takes them. pickId: the held id the list or the fill gave the slot.
// place: { row, tier } of a listed pick in its list; null for a fill, which gives way to a less clear
// order (MOSTLY): it is chosen by one bonus, and a bonus is not the whole of an item. A dragonfire shield
// has 7 strength where a dragon defender has 6, and nobody attacks with it. held(): the Map<equipment row,
// held id> of fillCandidates(), what the setup can use and the list does not name; it is asked for only
// where the rule applies. cls: the combat class of the setup.
// → { id, row, lists, shared } of the item that takes its place, or null where it stays: of the items the
// wiki places above it, as clearly as is asked, the one it places above the most of the others, then the
// best by its bonuses.
export function betterHeld(ctx, call, { slot, pickId, place = null, held, cls, weaponRow = null }) {
  const name = ctx.index.nameOf(pickId);
  if (!asksOrder(ctx, call, slot, weaponRow) || (place !== null && !mayGiveWay(call, place, name))) return null;
  const clear = place === null ? MOSTLY : CLEAR;
  const placed = (aId, bId) => placedAbove(ctx.gearOrder, slot, aId, bId, clear);
  const pickRow = ctx.index.equipmentFor(pickId);
  // What an item with a condition of its own does is not in its bonuses (a Slayer helmet on a task).
  const hasCondition = (id) => listOf(ctx.conditionIndex?.rowsOf(id)).length > 0;
  const mayReplace = (row, id) => gearClass(row) === cls && !ONE_ELEMENT_ITEMS.includes(row.name) && (hasCondition(id) || !isWeaker(row, pickRow, cls, weaponRow));
  const above = [...held()].filter(([row, id]) => mayReplace(row, id))
    .map(([row, id]) => ({ id, row, ...placed(id, pickId) }))
    .filter((each) => each.lists !== undefined);
  if (above.length === 0 || protectsHere(ctx, call, slot, pickId) || isOfGodThere(call.activity, name)) return null;
  const byBonus = rankSlot(slot, above.map(({ row }) => row), { cls, weaponRow: null });
  const placeOf = ({ row }) => (byBonus.includes(row) ? byBonus.indexOf(row) : byBonus.length);
  const wins = (each) => above.filter((other) => other !== each && placed(each.id, other.id) !== null).length;
  return above.map((each) => ({ ...each, wins: wins(each) })).sort((a, b) => b.wins - a.wins || placeOf(a) - placeOf(b) || a.id - b.id)
    .map(({ id, row, lists, shared }) => ({ id, row, lists, shared }))[0];
}
