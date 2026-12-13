// Where the bank holds better than what the wiki's list gives (the bank-beats-a-lower-row rule).
//
// A gear list of the wiki names a few items, not every item. At the Abyssal Sire the ranged necks are
// Necklace of rupture, Amulet of fury, Amulet of glory: an account with a Necklace of anguish is told
// to wear the fury, because nobody wrote the anguish down. The wiki says elsewhere which of the two is
// better: over all its gear tables it places the anguish above the fury in 66 lists and below it in 2.
// "From my bank" is there to use the best the bank holds, so such an item takes the slot, with that
// count as its reason. So does one the wiki places above what a higher row of the list names (aboveHigher()).
// Where too few lists name the two, an item that is better in some bonus and worse in none takes the slot as
// well, with that bonus as its reason (betterInAll()). Nothing here looks at damage.
//
// The rule is kept narrow, because a list can leave an item out on purpose:
//   - The order must be clear (CLEAR): at least five lists place the one above the other or below it, nine
//     of ten of them above, and so do more than half of all that name both.
//   - Both do the same job: the item is of the style of the weapon in hand, or gives that style more than what
//     it replaces (Avernic treads (max) for Dragon boots), and what it replaces is worn for its bonuses, not
//     for an effect (PROTECTS, itemJobs.js, WORN_FOR_BONUSES).
//   - What is worn against the monsters of this very activity keeps its slot, listed or not: a dragonfire
//     shield against dragons and wyverns (protectsHere(); elsewhere one that only fills the slot gives way
//     to a defender), in the God Wars Dungeon an item of a god whose followers are there, and what is
//     worn at one boss for more than its bonuses, as Aranea boots at Sarachnis (isForThePlace()).
//   - A set works only whole: where the setup would wear one with every piece, and the weapon it needs,
//     none of them gives way (isOfWholeSet(), asked when every slot of the walk has its item).
//   - What replaces it is worth as much in the fight: never an item that helps the spells of one element
//     alone (order-exceptions.js), nor one that is weaker in the strength or the attack of the style and
//     stronger in neither. Where the two hit alike it keeps off no less, in a table for prayer a fill saves
//     no less, and a cape that saves more prayer gives way to one that hits harder alone (isBetter()).
//   - The wiki's first choice of a row 1 stands, but in a table for modest gear, whose first choice is
//     modest too: one that says so ("Budget", "Low level"), or one variant-rules.json names for what it
//     lists (the Mimic's "Melee").
//   - A table written for something else than the style (a tank, prayer, one set, a tribrid) is left
//     as it is. Modest gear that also saves prayer stays open, and so does a table that speaks of the
//     monster's defence.
//   - A table whose items are chosen for something no list counts is closed for fills and switches as well:
//     the one at the Shellbane gryphon, which throws back who wears less than 40 kg (variant-rules.json).
//   - A table for switching between styles is left as it is too: its Barrows gloves are chosen for all of
//     them at once. Such a table has a cell of two parts in a worn slot ("Torva full helm + Masori mask");
//     two weapons, or the ammunition of two, are no switch of what is worn (isForSwitching()).
//   - The tables of a skilling boss are left as they are, and every setup for the Wilderness, where cheap
//     gear is listed to be lost: by its zone, the way through it (King Black Dragon) included, by the name
//     of the table, or because its monsters live there alone (isOfWilderness()).
//   - Where the gear is not all for the style of the weapon nothing is judged by that style: in a table
//     whose worn gear is hardly of it (a bow for one phase, all else for melee), and with an atlatl or a
//     salamander in hand. Where it is the body and the legs alone that are hardly of it (ranged armour worn
//     in melee, for its magic defence), the listed armour stays, and the other slots are judged.
//   - The weapon is not judged: what is best there hangs on the monster.
// checkSetup() reads these conditions a second time, by a reading of its own (checkBetter.js).
//
// Some items are one to the order, whatever they are called: a max cape is the cape it is made from, where
// the wiki gives both the same bonuses and the same effect. The curated tables say which ("same" in
// item-equivalents.json and wiki-groups.json), and the sentence names the one the lists know (listNameOf()).
//
// A lesser form of an item (lesser-forms.js) is named by few lists, which name what it becomes. Where it hits as
// hard as that one it is counted as it, and the sentence says so: a Masori mask takes the slot from an Armadyl
// helmet by the lists that name the fortified mask (asUpgraded()). Worn for the form the list names, it stands
// directly below that one, and gives way to what the wiki places higher (standsAbove()).
//
// Three places ask: the walk of a setup for a listed pick and for a fill (select.js), and the bank's best
// for an inventory switch (takeover.js), all by betterHeld(). A switch asks once more, the other way round:
// where what is worn or carried already stands no lower than what would be brought, nothing is brought
// (doesAsWell()). A switch the wiki packs and the bank holds asks too (betterSwitch(), for betterSwitch.js):
// it gives way by the same order and to what is better in all, with the conditions above that are not of a
// table; and the gear of another style an inventory carries is asked for that style alone (oneStyle).

import { GODS_AT, GOD_ITEMS, ONE_ELEMENT_ITEMS, WORN_AT } from '../data/order-exceptions.js';
import { onlyInWilderness } from '../slayer/onlyWilderness.js';
import { namesWilderness } from '../slayer/taskName.js';
import { hasWord } from './activity.js';
import { buildWeaponOrder, comparedMetrics, rankSlot, slotMetric } from './fill.js';
import { isPoweredStaff, jobOfItem } from './itemJobs.js';
import { upgradedLike } from './lesserForms.js';
import { requiredFor } from './required.js';
import { gearClass, gives, isOfNoOneStyle } from './weapons.js';

// How clear the order must be, of { shared, aAbove, bAbove }. The lists that name both and place neither
// higher name them side by side, and speak for neither: 14 of 65 name the Oathplate chest beside the Bandos
// chestplate, 50 place it higher and one lower. To set aside what the list of this very setup names, nine of
// ten of at least five lists that place the two, and more than half of all that name both. To set aside a
// fill, which is an estimate by one bonus, that is enough as well, and so is less: more than half of at least
// ten lists, and twice as many as say the opposite.
const MIN_SHARED = 5;
export const CLEAR = ({ shared, aAbove, bAbove }) => aAbove + bAbove >= MIN_SHARED && aAbove * 10 >= (aAbove + bAbove) * 9 && aAbove * 2 > shared;
export const MOSTLY = (counted) => CLEAR(counted) || (counted.shared >= 10 && counted.aAbove * 2 > counted.shared && counted.aAbove >= 2 * counted.bAbove);
// The worn slots the rule is asked for: all but the weapon and the ammunition.
export const ORDERED_SLOTS = Object.freeze(['head', 'cape', 'neck', 'body', 'shield', 'legs', 'hands', 'feet', 'ring']);
const COMBAT_CLASSES = ['melee', 'ranged', 'magic'];

// The words of a table for an account with modest gear: here even the first choice of the list gives way.
// A table that is modest by what it lists, and does not say so, is named in variant-rules.json.
const MODEST = ['budget', 'low level', 'mid level', 'entry level', 'entry mode', 'early-game', 'learner', 'first cape'];
// Tables that are written for something else than the best gear of their style, or for an account that
// is kept at a level. "Defence" alone closes only as the whole name: in "Melee - Defence reduction" it is
// the monster's.
const OWN_PURPOSE = [
  'tank', 'tribrid', 'hybrid', 'absorption', 'afk', '1 defence', 'bulwark', 'low risk', 'smuggle', 'pure', 'free-to-play',
  'agility', 'graceful', 'diary', "dharok's", 'obsidian', 'blood moon', 'blue moon', 'eclipse moon', 'void', 'crystals',
];
const DEFENCE = /^\s*defence\s*$/i;
const TANK = ['tank'];
// Modest gear that also saves prayer ("Melee & Prayer Budget") is modest first.
const PRAYER = ['prayer'];
// Worn for what it keeps off: dragonfire, poison and venom, a gaze, a lava floor.
const PROTECTS = /^(dragonfire|anti-dragon|ancient wyvern shield|elemental shield|mind shield|mirror shield|v's shield|serpentine helm|tanzanite helm|magma helm|insulated boots|granite boots|boots of|earmuffs|facemask|nose peg|spiny helmet|reinforced goggles|([a-z]+ )?slayer helmet|black mask)/i;
// They have a teleport or a use of their own (itemJobs.js), and a table of gear names them for their bonuses.
const WORN_FOR_BONUSES = /^(ardougne cloak|mythical (max )?cape|ring of shadows|explorer's ring)\b/i;

const listOf = (value) => (Array.isArray(value) ? value : []);
const altsOf = (cells) => listOf(cells).flatMap((cell) => cell.parts).flatMap((part) => part.tiers).flatMap((tier) => tier.alts);

// tables: [{ slots: { [slot]: [cellHtml] } }], every gear table of the wiki as the bucket holds it.
// resolveIds: (wikiName, slot) → what buildWeaponOrder() takes.
// → GearOrder { build(slot), compare(slot, aId, bId) → { shared, aAbove, bAbove }, nameOf(slot, id) }:
// buildWeaponOrder() of the lists of one worn slot. A slot's order is made by build(), or when it is first
// asked for: the engines build the slots of ORDERED_SLOTS one at a time, so that none is made in the
// middle of a setup. It stays in the main process.
export function buildGearOrder(tables, resolveIds) {
  const orders = new Map();
  const orderOf = (slot) => {
    if (!orders.has(slot)) orders.set(slot, buildWeaponOrder(listOf(tables).map((table) => ({ weapon: table?.slots?.[slot] })), (name) => resolveIds(name, slot)));
    return orders.get(slot);
  };
  return {
    build: (slot) => void orderOf(slot),
    compare: (slot, aId, bId) => orderOf(slot).compare(aId, bId),
    nameOf: (slot, id) => orderOf(slot).nameOf(id),
  };
}

// clear: CLEAR or MOSTLY. → in how many of the lists that name both the wiki places a above b, as
// { lists, shared }; null where the order is not as clear as that.
export function placedAbove(gearOrder, slot, aId, bId, clear = CLEAR) {
  if (typeof gearOrder?.compare !== 'function') return null;
  const counted = gearOrder.compare(slot, aId, bId);
  return clear(counted) ? { lists: counted.aAbove, shared: counted.shared } : null;
}

// By which name the wiki's lists know a held item, where that is not its own: an Infernal max cape is their
// Infernal cape, a trimmed defender their Dragon defender. null where it is its own name, or none.
export function listNameOf(ctx, slot, id) {
  const name = typeof ctx.gearOrder?.nameOf === 'function' ? ctx.gearOrder.nameOf(slot, id) : null;
  return name === null || name.toLowerCase() === ctx.index.nameOf(id).toLowerCase() ? null : name;
}

const labelsOf = (variant) => [variant?.label, variant?.tabLabel, variant?.style];

export const isModest = (variant) => variant.modest === true || hasWord(MODEST, labelsOf(variant));

const isForPrayer = (variant) => hasWord(PRAYER, labelsOf(variant)) && !isModest(variant);

// The words of a table whose worn gear serves more than one style at once. oneStyle: the pick is asked for
// one style alone, as the switch of that style an inventory carries is (betterSwitch.js).
const SEVERAL_STYLES = ['tribrid', 'hybrid'];
function hasOwnPurpose(variant, { oneStyle = false } = {}) {
  const labels = labelsOf(variant);
  const words = oneStyle ? OWN_PURPOSE.filter((word) => !SEVERAL_STYLES.includes(word)) : OWN_PURPOSE;
  return hasWord(words, labels) || labels.some((label) => DEFENCE.test(label ?? '')) || isForPrayer(variant);
}

// Whether the list of a table is written for switching what is worn: its gloves and boots are then chosen
// for every style at once. Two weapons and what they fire (Nex "Ranged") are no such switch.
const isForSwitching = (variant) => variant.multiStyle === true
  && ORDERED_SLOTS.some((slot) => listOf(variant.gear?.slots?.[slot]).some((cell) => cell.parts.length > 1));

// Whether a setup is for the Wilderness, where the cheap is worn: done there, or reached through it, by its
// zone; in a table that says so; or against monsters that are fought there alone (onlyWilderness.js).
function isOfWilderness(ctx, { activity, variant, zone = null, wilderness }) {
  if (wilderness === true || zone !== null || labelsOf(variant).some(namesWilderness)) return true;
  return onlyInWilderness(ctx.monstersOf(activity), activity?.categories) !== null;
}

// How many of the items a table lists in some slots are of a class, and how many are of any.
function ownOf(ctx, variant, slots, cls) {
  const classes = slots.flatMap((slot) => altsOf(variant.gear?.slots?.[slot])).map((alt) => gearClass(ctx.index.equipmentFor(alt.ref.displayId))).filter((each) => each !== null);
  return { own: classes.filter((each) => each === cls).length, all: classes.length };
}

// Whether the worn gear of a table is of another style than the setup is worn for: fewer than one in four
// of the items that are of a class are of that style. The Abyssal Sire's table with a bow for the first
// phase has 2 of 24, and a table for magic names little for who brings the bow of its third row. A count of
// one half would not do: what every style wears (an Amulet of fury, Barrows gloves) is of the melee class by
// its bonuses, and a modest magic table (Barrows, 8 of 27) lists much of it.
function isOfOtherStyle(ctx, variant, cls) {
  if (!COMBAT_CLASSES.includes(variant?.combatClass)) return false;
  const { own, all } = ownOf(ctx, variant, ORDERED_SLOTS, cls);
  return own * 4 < all;
}

// Whether the armour of a table is listed for what it keeps off: of the items of the body no more than one
// in three is of the style of the setup, and no more of those of the legs. Against the Corporeal Beast, K'ril
// Tsutsaroth, Sarachnis and the Waterfiends a melee list names Masori, Moon and Karil's armour for its magic
// defence, which the armour of melee lowers; the order of all lists knows nothing of that. One of the two
// slots alone says nothing: a list for modest gear names what little there is (the Royal Titans, one in
// three of the legs).
const ARMOUR = ['body', 'legs'];
const isArmourForDefence = (ctx, variant, cls) => ARMOUR.every((slot) => {
  const { own, all } = ownOf(ctx, variant, [slot], cls);
  return all > 0 && own * 3 <= all;
});

// ctx: the SetupContext. call: the SetupCall, with its variant. weaponRow: the weapon in hand, or null.
// cls: the style of that weapon; without one the table is held against its own.
// → whether the order is asked at all in a slot of the setup, of a listed pick and of a fill alike.
export function asksOrder(ctx, call, slot, weaponRow = null, cls = call.variant?.combatClass) {
  return typeof ctx.gearOrder?.compare === 'function' && ORDERED_SLOTS.includes(slot) && call.activity?.skilling !== true
    && call.variant?.closed !== true && !isOfWilderness(ctx, call) && !isOfNoOneStyle(weaponRow) && !isOfOtherStyle(ctx, call.variant, cls);
}

// Whether an item keeps off what the monsters of the activity do, by the table of required items: a
// dragonfire shield against dragons and wyverns. Not where a potion that gives immunity by itself is held,
// which the setup then packs.
const protectsHere = (ctx, call, slot, id) => requiredFor(ctx, call).rows
  .some((row) => row.slot === slot && !row.conditional && row.state !== 'immune' && row.ids.includes(id));

// Whether an item is worn for the boss of the activity: it is of a god whose followers are there, and leave
// its wearer alone, or the wiki wears it there for more than its bonuses.
function isForThePlace(activity, name) {
  const key = activity?.id?.replace(/^boss:/, '');
  return listOf(WORN_AT[key]).includes(name) || listOf(GODS_AT[key]).some((god) => name.includes(god) || GOD_ITEMS[god].includes(name));
}

// Whether an item is worn for its bonuses, by its name.
const isForBonuses = (name) => !PROTECTS.test(name) && (jobOfItem(name) === null || WORN_FOR_BONUSES.test(name));

// Whether a listed pick may give way. place: { row, tier } of the pick in its list. name: its name.
// oneStyle: as of hasOwnPurpose(); a table for switching is then no reason to stay either.
export function mayGiveWay(call, place, name, { oneStyle = false } = {}) {
  const { variant } = call;
  if (variant?.kind !== 'table' || !COMBAT_CLASSES.includes(variant.combatClass) || (!oneStyle && isForSwitching(variant)) || hasOwnPurpose(variant, { oneStyle })) return false;
  if (place.row === 1 && place.tier === 1 && !isModest(variant)) return false;
  return isForBonuses(name);
}

// The bonuses a style hits by, its strength and its attack, each (equipment row) → number.
const hitsOf = (cls, weaponRow) => comparedMetrics(cls).slice(0, 2).map((metric) => slotMetric(metric, weaponRow));

// row, other: the equipment rows of two items of a slot. cls: the combat class of the setup. weaponRow: the
// weapon in hand, or null. → by how much the first is ahead, in the strength of the class and in its attack.
const leadOf = (row, other, cls, weaponRow) => hitsOf(cls, weaponRow).map((read) => read(row) - read(other));

// Whether an item can be worn for the job of another of its slot. other: the equipment row of the one whose
// job it is.
//   - One of the class the job is of is no weaker in the strength and the attack of the class, or stronger in
//     one of them: the wiki places a Bonecrusher necklace above an Amulet of glory for what it does besides
//     the fight. What an item with a condition of its own does (a Slayer helmet on a task) is not in its
//     bonuses.
//   - One that is better at another class must give this one something, and more than the other does: the
//     Avernic treads (max) have more magic than anything else, and more strength than Dragon boots.
function doesItsJob(ctx, { row, id }, other, cls, weaponRow) {
  if (ONE_ELEMENT_ITEMS.includes(row.name)) return false;
  const lead = leadOf(row, other, cls, weaponRow);
  if (gearClass(row) !== cls) return gives(row, cls) && Math.min(...lead) >= 0 && Math.max(...lead) > 0;
  return listOf(ctx.conditionIndex?.rowsOf(id)).length > 0 || Math.min(...lead) >= 0 || Math.max(...lead) > 0;
}

// Whether an item that can do the job is worth the change, where its lists place it higher for something that
// is of no use here.
//   - Where the two hit alike the defence decides: Inquisitor's armour is no better than Bandos with a weapon
//     that does not crush.
//   - A piece of a set that works whole stands in the lists where its set does. Alone it must hit harder than
//     what it replaces, or keep off no less: an Eclipse Moon chestplate has 1 ranged attack more than Karil's
//     leathertop, and 84 defence less.
//   - What a list names though it gives the class nothing is worn for its defence or its prayer. An item that
//     is better at another class must have as much of both: no Eclipse Moon chestplate for the Karil's
//     leathertop of a table for melee.
//   - A cape that gives accuracy alone (a plain god cape) takes no place from one that saves prayer: where a
//     list names the Ardougne cloak, "a good combination of both magic and prayer bonuses" (wiki, Dagannoth
//     Kings/Strategies), prayer is what it is worn for.
//   - A table for prayer gives no listed pick away, and a fill to nothing that saves less.
function isBetter(ctx, call, { slot, place, row, id, other, cls, weaponRow }) {
  if (listOf(ctx.conditionIndex?.rowsOf(id)).length > 0) return true;
  const [defence, prayer] = ['total defence bonus', 'prayer bonus'].map((metric) => slotMetric(metric)).map((read) => read(row) - read(other));
  const [strength, attack] = leadOf(row, other, cls, weaponRow);
  if (gearClass(row) !== cls && !gives(other, cls) && Math.min(defence, prayer) < 0) return false;
  if (strength <= 0 && defence < 0 && (attack === 0 || listOf(ctx.conditionIndex?.setsOf?.(id)).length > 0)) return false;
  return prayer >= 0 || !((slot === 'cape' && strength <= 0) || (place === null && isForPrayer(call.variant)));
}

// What the lists leave open: fewer than five name the two, and none of those places the item lower. Then the
// bonuses settle it, where the item loses nothing by the change: it has more strength or attack of the class,
// and no less of either, of prayer or of any defence. No list names Eternal boots and Climbing boots, which a
// table for modest gear lists for magic. The item must be named in some list of the slot: what none names may
// be of no use outside the place it is from, as the crystal armour of the Gauntlet is.
// → { metric, value, than }: the bonus that is higher, by the name fillSlot() gives it, of the item and of
// the one it replaces; null where the item is not better in all.
function betterInAll(ctx, slot, { row, id }, pickId, cls, weaponRow) {
  const { shared, bAbove } = ctx.gearOrder.compare(slot, id, pickId);
  if (shared >= MIN_SHARED || bAbove > 0 || ctx.gearOrder.nameOf?.(slot, id) == null) return null;
  const other = ctx.index.equipmentFor(pickId);
  const hits = comparedMetrics(cls).slice(0, 2).map((metric) => ({ metric, read: slotMetric(metric, weaponRow) })).map(({ metric, read }) => ({ metric, value: read(row), than: read(other) }));
  const keepsOff = Object.keys(other.defensive).every((type) => row.defensive[type] >= other.defensive[type]);
  if (!keepsOff || row.bonuses.prayer < other.bonuses.prayer || hits.some(({ value, than }) => value < than)) return null;
  return hits.find(({ value, than }) => value > than) ?? null;
}

// What the list itself says of an item it does not name: the wiki places it clearly above one that stands
// higher in this list than the pick does, so it stands above the pick as well. At Sarachnis the list has a
// Fire cape, a Mythical cape and the imbued god capes, and the wiki places the Infernal cape above the Fire
// cape in 128 of 140 lists. The lists that name the Infernal cape and a god cape are mostly lists for magic,
// and say nothing of that.
//   - The higher one must be there for its bonuses in this style: not for an effect, not for the place, and
//     it must give the style something.
//   - What lists say of the two themselves must not speak against it: at least twice as many place the item
//     above the pick as below it. A pick that gives the style nothing is named beside the item in the lists
//     of its own style, and those are not asked.
// place: { row, tier } of the pick in its list. → { lists, shared, through, throughRow }: as placedAbove()
// counts them for the item and the higher one, the name the lists have for that one, and its row; null where
// the list says nothing. Of several the first the list names.
function aboveHigher(ctx, { activity, variant }, slot, { id, pickId, place, cls }) {
  const isOfUse = (row) => gearClass(row) === cls || gives(row, cls);
  const { aAbove, bAbove } = ctx.gearOrder.compare(slot, id, pickId);
  if (aAbove < bAbove * 2 && isOfUse(ctx.index.equipmentFor(pickId))) return null;
  const higher = listOf(variant.gear?.slots?.[slot]).flatMap(({ row, parts }) => parts.flatMap(({ tiers }) => tiers.flatMap(({ alts }, at) => (
    row < place.row || (row === place.row && at + 1 < place.tier) ? alts.flatMap(({ ref }) => listOf(ref.itemIds)).map((each) => ({ each, row })) : []))));
  for (const { each, row } of higher) {
    const name = ctx.index.nameOf(each);
    const counted = isForBonuses(name) && !isForThePlace(activity, name) && isOfUse(ctx.index.equipmentFor(each)) ? placedAbove(ctx.gearOrder, slot, id, each) : null;
    if (counted !== null) return { ...counted, through: listNameOf(ctx, slot, each) ?? name, throughRow: row };
  }
  return null;
}

// The same for an item that too few lists name beside the pick, and that hits as hard as what it becomes: that
// one is counted. → { lists, shared, like }: as placedAbove() counts them for the upgraded form, and its name;
// null where the lists say something of the item itself, or nothing as clear of the other.
function asUpgraded(ctx, slot, { id, pickId, cls, weaponRow }) {
  const { aAbove, bAbove } = ctx.gearOrder.compare(slot, id, pickId);
  if (aAbove + bAbove >= MIN_SHARED || bAbove > aAbove) return null;
  const upgraded = upgradedLike(ctx, id, hitsOf(cls, weaponRow));
  const counted = upgraded === null ? null : placedAbove(ctx.gearOrder, slot, upgraded, pickId);
  return counted === null ? null : { ...counted, like: ctx.index.nameOf(upgraded) };
}

// The bank holds a lesser form of a listed item, and the slot would hold another item without it. id: that one.
// formId: the lesser form. listedId: an id of the listed one. cls, weaponRow: as betterHeld() takes them.
// → whether the other stands above the form:
//   - it is worn for the place, or keeps off what the monsters there do;
//   - the table is for a tank, or for prayer, and it keeps off more, or saves more: a plain Masori body has the
//     ranged strength of the fortified one and a fifth of its defence;
//   - it hits harder than nothing, and the form does not: the lists place an imbued Ring of the gods above a
//     Brimstone ring for its prayer, and the plain one has half of that prayer and nothing else;
//   - most of the lists that place the two put it higher, or, where none does, above the listed form itself:
//     the plain Berserker and Archers rings stand below the Brimstone ring in every list that names them, and
//     their imbued forms above it in nearly all;
//   - or the lists say nothing of the two, and it is better in some bonus and worse in none.
// What is for another style stands above nothing, and neither does what helps the spells of one element alone with
// a powered staff in hand.
export function standsAbove(ctx, call, { slot, id, formId, listedId, cls, weaponRow = null }) {
  const [row, form] = [id, formId].map((each) => ctx.index.equipmentFor(each));
  if (protectsHere(ctx, call, slot, id) || isForThePlace(call.activity, ctx.index.nameOf(id))) return true;
  if (ONE_ELEMENT_ITEMS.includes(row.name) && isPoweredStaff(weaponRow)) return false;
  const wornFor = hasWord(TANK, labelsOf(call.variant)) ? 'total defence bonus' : isForPrayer(call.variant) ? 'prayer bonus' : null;
  const lead = wornFor === null ? 0 : slotMetric(wornFor)(row) - slotMetric(wornFor)(form);
  if (lead !== 0) return lead > 0;
  const [hits, formHits] = [row, form].map((each) => hitsOf(cls, weaponRow).some((read) => read(each) > 0));
  if (!hits && ![null, cls].includes(gearClass(row))) return false;
  if (hits && !formHits) return true;
  if (typeof ctx.gearOrder?.compare !== 'function') return false;
  const [direct, upgraded] = [formId, listedId].map((each) => ctx.gearOrder.compare(slot, id, each));
  if (direct.aAbove !== direct.bAbove) return direct.aAbove > direct.bAbove;
  return upgraded.aAbove > upgraded.bAbove || betterInAll(ctx, slot, { row, id }, formId, cls, weaponRow) !== null;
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
// where the rule applies. cls: the style the setup is worn for, that of the weapon in hand.
// → { id, row, lists, shared } of the item that takes its place, or null where it stays: of the items the
// wiki places above it, as clearly as is asked, the one it places above the most of the others, then the
// best by its bonuses. A listed pick gives way to three more: to what hits like an upgraded form that stands
// above it (asUpgraded(), with like in the answer), to what stands above a higher row of its list
// (aboveHigher(), with through and throughRow), and to what is better in all (betterInAll(), with
// { metric, value, than } in the place of the lists).
// oneStyle: the pick is asked for one style alone (mayGiveWay()), as the gear of another style an inventory
// carries in the slots of what the setup wears (betterSwitch.js).
export function betterHeld(ctx, call, { slot, pickId, place = null, held, cls, weaponRow = null, oneStyle = false }) {
  const name = ctx.index.nameOf(pickId);
  if ((place !== null && !mayGiveWay(call, place, name, { oneStyle })) || !asksOrder(ctx, call, slot, weaponRow, weaponRow === null ? undefined : cls)) return null;
  if (protectsHere(ctx, call, slot, pickId) || isForThePlace(call.activity, name)) return null;
  if (place !== null && ARMOUR.includes(slot) && isArmourForDefence(ctx, call.variant, cls)) return null;
  return rankAbove(ctx, call, { slot, pickId, place, held, cls, weaponRow, listed: place !== null })[0] ?? null;
}

// What betterHeld() ranks: the held items the wiki places above a pick, the best first. listed: the pick has a
// place in the list of call.variant, which a higher row of it may stand above (aboveHigher()).
function rankAbove(ctx, call, { slot, pickId, place, held, cls, weaponRow, listed }) {
  const clear = place === null ? MOSTLY : CLEAR;
  const placed = (aId, bId) => placedAbove(ctx.gearOrder, slot, aId, bId, clear);
  const pickRow = ctx.index.equipmentFor(pickId);
  const above = [...held()].filter(([row, id]) => doesItsJob(ctx, { row, id }, pickRow, cls, weaponRow) && isBetter(ctx, call, { slot, place, row, id, other: pickRow, cls, weaponRow }))
    .map(([row, id]) => ({ id, row, by: placed(id, pickId)
      ?? (place === null ? null : asUpgraded(ctx, slot, { id, pickId, cls, weaponRow }) ?? (listed ? aboveHigher(ctx, call, slot, { id, pickId, place, cls }) : null) ?? betterInAll(ctx, slot, { row, id }, pickId, cls, weaponRow)) }))
    .filter(({ by }) => by !== null);
  // What does the job gives the class something (doesItsJob()), so each of them has a place here.
  const byBonus = rankSlot(slot, above.map(({ row }) => row), { cls, weaponRow: null });
  const placeOf = ({ row }) => byBonus.indexOf(row);
  const wins = (each) => above.filter((other) => other !== each && placed(each.id, other.id) !== null).length;
  return above.map((each) => ({ ...each, wins: wins(each) })).sort((a, b) => b.wins - a.wins || placeOf(a) - placeOf(b))
    .map(({ id, row, by }) => ({ id, row, ...by }));
}

// Whether a switch of an inventory may give way at all (ruling E of the second round): not for a skilling
// activity, a table closed for what no list counts, or the Wilderness, where cheap gear is packed to be lost.
export const switchMayGiveWay = (ctx, call) => call.activity?.skilling !== true && call.variant?.closed !== true && !isOfWilderness(ctx, call);

// The place a switch the wiki packs has: none in a list, and it is no fill either. It gives way by the order
// that sets aside a listed pick (CLEAR), and to what is better in all.
const PACKED = Object.freeze({ row: null, tier: null });

// ctx, call: the SetupContext and the call of the setup on screen. pickId: the held copy of a switch the wiki's
// inventory packs, of a worn slot. held(): Map<equipment row, held id>, what may be packed in its place. cls:
// the style of the switch, its own.
// → [{ id, row, lists, shared } | { id, row, metric, value, than }], the items of held() the wiki places above
// it, by what sets aside a listed pick of a worn slot, the best first; [] where it stays. It stays where an
// item is packed for a job of its own (an inventory packs an Ardougne cloak or an Explorer's ring for its
// teleport, whatever a gear table names it for), or is worn against what the monsters there do, or for the
// place; and where switchMayGiveWay() says no.
export function betterSwitch(ctx, call, { slot, pickId, held, cls }) {
  const name = ctx.index.nameOf(pickId);
  if (typeof ctx.gearOrder?.compare !== 'function' || !ORDERED_SLOTS.includes(slot) || !switchMayGiveWay(ctx, call)) return [];
  if (jobOfItem(name) !== null || PROTECTS.test(name) || protectsHere(ctx, call, slot, pickId) || isForThePlace(call.activity, name)) return [];
  return rankAbove(ctx, call, { slot, pickId, place: PACKED, held, cls, weaponRow: null, listed: false });
}

// What a switch is packed for, where an item in use could do it (takeover.js): the bank's best for the job
// is not brought where the player wears or carries what is as good at it.
// ctx, call: as asksOrder() takes them, with the table of the job's style as the variant. inUse: the held
// id that is worn or carried. standIn: the held id that would be brought. cls: the style of the job.
// wears: { [slot]: held id|undefined }, what the setup of that table wears.
// → whether the wiki places the first no lower than the second, over at least five lists that name both,
// and it does the job. What keeps off what the monsters there do, or is worn for the boss, is brought,
// and so is a piece of a set that setup wears whole.
export function doesAsWell(ctx, call, { slot, inUse, standIn, cls, wears = {} }) {
  if (!asksOrder(ctx, call, slot, ctx.index.equipmentFor(wears.weapon)) || (wears[slot] === standIn && isOfWholeSet(ctx, wears, slot))) return false;
  const { shared, aAbove, bAbove } = ctx.gearOrder.compare(slot, inUse, standIn);
  if (shared < MIN_SHARED || aAbove < bAbove) return false;
  const row = ctx.index.equipmentFor(inUse);
  return doesItsJob(ctx, { row, id: inUse }, ctx.index.equipmentFor(standIn), cls, null)
    && !protectsHere(ctx, call, slot, standIn) && !isForThePlace(call.activity, ctx.index.nameOf(standIn));
}
