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
//   - The wiki's first choice of a row 1 stands, but in a table for modest gear ("Budget", "Low
//     level"), whose first choice is modest too.
//   - A table written for something else than the style (a tank, prayer, one set, a tribrid) is left
//     as it is, and so is every table of the Wilderness, where cheap gear is listed to be lost.
//   - The weapon is not judged: what is best there hangs on the monster.

import { hasWord } from './activity.js';
import { buildWeaponOrder, rankSlot } from './fill.js';
import { jobOfItem } from './itemJobs.js';
import { gearClass } from './weapons.js';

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

// Whether the rule is asked at all for a listed pick: call: the SetupCall, with its variant. slot: a
// worn slot. place: { row, tier } of the pick in its list. name: the pick's name.
export function mayGiveWay(call, slot, place, name) {
  const { activity, variant } = call ?? {};
  if (!ORDERED_SLOTS.includes(slot) || activity?.skilling === true || call?.wilderness === true) return false;
  if (variant?.kind !== 'table' || variant.multiStyle === true || !COMBAT_CLASSES.includes(variant.combatClass)) return false;
  const labels = [variant.label, variant.tabLabel, variant.style];
  if (hasWord(OWN_PURPOSE, labels)) return false;
  if (place.row === 1 && place.tier === 1 && !hasWord(MODEST, labels)) return false;
  // An Ardougne cloak is carried for its teleport, and worn as a cape like any other.
  return !PROTECTS.test(name) && (jobOfItem(name) === null || /^ardougne cloak/i.test(name));
}

// Whether a slot that is filled from outside the list asks the wiki's order too. A fill is chosen by
// one bonus, and a bonus is not the whole of an item: a dragonfire shield has 7 strength where a
// dragon defender has 6, and nobody attacks with it. Not in the Wilderness, where the cheap is worn.
export const mayOutrankFill = (call, slot) => ORDERED_SLOTS.includes(slot) && call?.wilderness !== true;

// held: Map<equipment row, held id> of fillCandidates(): what the setup can use and the list does not
// name. pickId: the held id the list or the fill gave. cls: the combat class of the setup. → { id, row,
// lists, shared } of the item that takes its place, or null: of the items the wiki places above it,
// as clearly as `clear` asks, the one it places above the most of the others, then the best by its
// bonuses.
export function betterHeld(gearOrder, cls, slot, pickId, held, clear = CLEAR) {
  const above = [...held].filter(([row]) => gearClass(row) === cls)
    .map(([row, id]) => ({ id, row, ...placedAbove(gearOrder, slot, id, pickId, clear) }))
    .filter((each) => each.lists !== undefined);
  if (above.length === 0) return null;
  const byBonus = rankSlot(slot, above.map(({ row }) => row), { cls, weaponRow: null });
  const placeOf = ({ row }) => (byBonus.includes(row) ? byBonus.indexOf(row) : byBonus.length);
  const wins = (each) => above.filter((other) => other !== each && placedAbove(gearOrder, slot, each.id, other.id, clear) !== null).length;
  return above.map((each) => ({ ...each, wins: wins(each) })).sort((a, b) => b.wins - a.wins || placeOf(a) - placeOf(b) || a.id - b.id)
    .map(({ id, row, lists, shared }) => ({ id, row, lists, shared }))[0];
}
