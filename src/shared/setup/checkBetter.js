// Whether what the wiki's order put in a slot (better.js) was right to take it: the conditions of the rule,
// read a second time for checkSetup(), from the table, the monsters and the items themselves and not by the
// functions that decided it. A condition that is lost there, or a walk that forgets to ask, is then found in
// every setup that is checked. The words below are written out again for the same reason.
//
// Not read again here: whether an item is of a god of the dungeon.

import { LESSER_FORMS } from '../data/lesser-forms.js';
import { ONE_ELEMENT_ITEMS, WILDERNESS_CATEGORIES, WORN_AT } from '../data/order-exceptions.js';
import { isWildernessMaster, namesWilderness } from '../slayer/taskName.js';
import { isOnlyTipped } from './ammunition.js';
import { rankSlot, slotMetric } from './fill.js';
import { jobOfItem } from './itemJobs.js';
import { requiredFor } from './required.js';
import { ammoFits, ammoTierKnown, gearClass, gives, labelClass, weaponFacts } from './weapons.js';

const PURPOSE = /\b(tank|tribrid|hybrid|absorption|afk|1 defence|bulwark|low risk|smuggle|pure|free-to-play|agility|graceful|diary|dharok's|obsidian|(blood|blue|eclipse) moon|void|crystals)\b|^\s*defence\s*$/i;
const MODEST = /\b(budget|(low|mid|entry) level|entry mode|early-game|learner|first cape)\b/i;
const AGAINST_VENOM = /^(serpentine|tanzanite|magma) helm\b/i;
const WORN = ['head', 'cape', 'neck', 'body', 'shield', 'legs', 'hands', 'feet', 'ring'];

const listOf = (value) => (Array.isArray(value) ? value : []);
const altsOf = (part) => part.tiers.flatMap((tier) => tier.alts);
const textsOf = (variant) => [variant?.label, variant?.tabLabel, variant?.style].filter((text) => typeof text === 'string');
const isModest = (variant) => variant?.modest === true || textsOf(variant).some((text) => MODEST.test(text));

// Whether a count of the lists is clear enough for a fill: more than half of those that name both place the one
// above the other, and either ten name both and twice as many place it above as below, or five place the two
// and nine of ten of them above.
export function clearForFill({ shared = 0, aAbove = 0, bAbove = 0 }) {
  if (aAbove <= shared / 2) return false;
  const placing = aAbove + bAbove;
  return (shared >= 10 && bAbove <= aAbove / 2) || (placing >= 5 && aAbove / placing >= 0.9);
}

// The style a setup is worn for: that of the weapon in hand, where it is of one, and else that of the table or
// of its label. A staff that gives magic damage is for casting in a table for magic. null where none says.
export function styleWorn(variant, weaponRow) {
  const ofTable = ['melee', 'ranged', 'magic'].includes(variant?.combatClass) ? variant.combatClass : labelClass(variant);
  if (!weaponRow) return ofTable;
  const { cls, takes } = weaponFacts(weaponRow);
  if (ofTable !== null && (weaponRow.category === 'Salamander' || takes === 'atlatlDart')) return ofTable;
  return ofTable === 'magic' && /\bstaff$/i.test(weaponRow.category) && weaponRow.bonuses.magic_str > 0 ? 'magic' : cls;
}

// Whether a fill was chosen for another style than the setup fights in. row: its equipment row. metric: the
// bonus its reason names. usable: the rows of what the setup can use in the slot. style: as styleWorn()
// gives it. → what is wrong, in words that follow the name of the item; null for a fill of the style, and for
// one with a bonus of no style (its defence, its prayer) that is still the best of them for the style.
export function ofOtherStyle(slot, row, { metric, usable, style, weaponRow }) {
  const own = FIGHTS_WITH[style];
  if (own === undefined || own.includes(metric)) return null;
  const inHand = weaponRow === null ? 'nothing' : weaponRow.name;
  if (Object.values(FIGHTS_WITH).flat().includes(metric)) return `fills the slot for its ${metric}, and the setup fights with ${inHand}, for ${style}`;
  const [best] = rankSlot(slot, usable, { cls: style, weaponRow });
  return best === row || best === undefined ? null : `fills the slot for its ${metric}, and the setup fights with ${inHand}, for which ${best.name} is better`;
}

// Where the order is asked for nothing at all. cls: the style of the setup. → what is wrong, in words that
// follow the two items; null where the setup is open to it.
function closedSetup(ctx, call, weaponRow, cls) {
  const { activity, variant } = call;
  const texts = textsOf(variant);
  const masters = ctx.monstersOf(activity).flatMap((row) => listOf(row.assignedBy));
  if (call.wilderness === true || (call.zone ?? null) !== null || texts.some(namesWilderness)
    || listOf(activity?.categories).some((category) => WILDERNESS_CATEGORIES.includes(category))
    || (masters.length > 0 && masters.every(isWildernessMaster))) return 'in a setup for the Wilderness';
  if (activity?.skilling === true) return 'in a setup for a skilling activity';
  if (variant?.closed === true) return 'in a table whose items are chosen for something else';
  if (weaponRow?.category === 'Salamander' || (weaponRow && weaponFacts(weaponRow).takes === 'atlatlDart')) return `beside ${weaponRow.name}, which is of no one style`;
  const classes = WORN.flatMap((slot) => listOf(variant?.gear?.slots?.[slot])).flatMap((cell) => cell.parts).flatMap(altsOf)
    .map((alt) => gearClass(ctx.index.equipmentFor(alt.ref.displayId))).filter((each) => each !== null);
  const own = classes.filter((each) => each === cls).length;
  if (['melee', 'ranged', 'magic'].includes(variant?.combatClass) && own / classes.length < 0.25) return `in a table with ${own} of ${classes.length} worn items of the style it is worn for`;
  return null;
}

// Why a table gives no listed pick away. place: { row, tier } of the pick in its list. → as closedSetup().
function closedTable(variant, place) {
  const texts = textsOf(variant);
  const modest = isModest(variant);
  if (variant?.kind !== 'table' || !['melee', 'ranged', 'magic'].includes(variant.combatClass)) return 'in what is no table of one style';
  if (texts.some((text) => PURPOSE.test(text)) || (!modest && texts.some((text) => /\bprayer\b/i.test(text)))) return 'in a table with a purpose of its own';
  if (variant.multiStyle === true && WORN.some((slot) => listOf(variant.gear?.slots?.[slot]).some((cell) => cell.parts.length > 1))) return 'in a table for switching between styles';
  if (place.row === 1 && place.tier === 1 && !modest) return "which is the wiki's first choice";
  return null;
}

// Whether the list of a table names its armour for the defence it gives: no more than a third of the items of
// the body, and of the legs, are of its style. → as closedSetup().
function closedArmour(ctx, variant, slot, cls) {
  const [body, legs] = ['body', 'legs'].map((each) => {
    const classes = listOf(variant?.gear?.slots?.[each]).flatMap((cell) => cell.parts).flatMap(altsOf).map((alt) => gearClass(ctx.index.equipmentFor(alt.ref.displayId)));
    return { own: classes.filter((of) => of === cls).length, all: classes.filter(Boolean).length };
  });
  return ['body', 'legs'].includes(slot) && [body, legs].every(({ own, all }) => all > 0 && own / all < 0.34)
    ? `in a table whose armour is for its defence, ${body.own} of ${body.all} of body and ${legs.own} of ${legs.all} of legs for the style` : null;
}

// Whether an item is worn for something else than its bonuses: a job of its own, a protection any Slayer
// task asks for, or what it does against venom. What a table names for its bonuses, though it has a teleport,
// has none here.
const hasOtherJob = (ctx, id, name) => AGAINST_VENOM.test(name) || ctx.conditionIndex?.isTaskHeadgear(id) === true
  || (jobOfItem(name) !== null && ![/^ardougne cloak/i, /^mythical /i, /^ring of shadows/i, /^explorer's ring/i].some((each) => each.test(name)))
  || listOf(ctx.requiredIndex?.rows).some((row) => row.ways.some((way) => WORN.includes(way.kind) && way.anyOf.some((entry) => entry.ids.includes(id))));

// By their bonuses, why an item is no better than the one it took the slot from, with a weapon in hand. An item
// with a condition of its own (a Slayer helmet on a task) does more than they say. → as closedSetup().
const FIGHTS_WITH = { melee: ['strength bonus', 'attack bonus'], ranged: ['ranged strength', 'ranged attack'], magic: ['magic damage', 'magic attack'] };
function noBetter(ctx, variant, { slot, id, instead, cls, place, weaponRow }) {
  const [row, other] = [id, instead].map((each) => ctx.index.equipmentFor(each));
  const more = (metric) => slotMetric(metric, weaponRow)(row) - slotMetric(metric, weaponRow)(other);
  const [strength, attack] = listOf(FIGHTS_WITH[cls]).map(more);
  if (gearClass(row) !== cls && (FIGHTS_WITH[cls] === undefined || !gives(row, cls) || strength < 0 || attack < 0 || strength + attack === 0)) return 'and is of another style';
  if (listOf(ctx.conditionIndex?.rowsOf(id)).length > 0) return null;
  if (strength <= 0 && attack <= 0 && strength + attack < 0) return 'and is weaker than it';
  if (strength <= 0 && more('total defence bonus') < 0) {
    if (strength === 0 && attack === 0) return 'and hits like it and keeps off less';
    if (Object.keys(ctx.conditionIndex?.allSets ?? {}).some((set) => ctx.conditionIndex.setsOf(id).includes(set))) return 'and is worth more in its set alone';
  }
  if (gearClass(row) !== cls && !gives(other, cls) && ['total defence bonus', 'prayer bonus'].some((metric) => more(metric) < 0)) return 'and is of another style, with less of the defence or the prayer it is worn for';
  if (more('prayer bonus') >= 0) return null;
  if (slot === 'cape' && strength <= 0) return 'and takes prayer away for accuracy alone';
  return place === null && !isModest(variant) && textsOf(variant).some((text) => /\bprayer\b/i.test(text)) ? 'and saves less prayer in a table for it' : null;
}

// id, instead, weaponRow: as gatesPassed() takes them. cls: the style of the setup. said: the parameters of the
// reason (HELD_BETTER). → [why the bonuses do not settle it], each a text that follows the names of the two: a
// list that does settle it, a bonus that is lower, or a reason that says other than the bonuses do.
export function lessInNothing(ctx, { slot, id, instead, cls, weaponRow, said }) {
  const [row, other] = [id, instead].map((each) => ctx.index.equipmentFor(each));
  const counted = ctx.gearOrder.compare(slot, id, instead);
  const bonuses = [...listOf(FIGHTS_WITH[cls]), 'prayer bonus'].map((metric) => [metric, slotMetric(metric, weaponRow)(row), slotMetric(metric, weaponRow)(other)]);
  const defences = Object.entries(row.defensive).map(([type, value]) => [`${type} defence`, value, other.defensive[type]]);
  const first = bonuses.slice(0, 2).find(([, value, than]) => value > than) ?? [];
  return [
    counted.shared > 4 || counted.bAbove > 0 ? `and ${counted.shared} lists name both, ${counted.bAbove} of them the second higher` : null,
    (ctx.gearOrder.nameOf?.(slot, id) ?? null) === null ? 'and no list of the wiki names it' : null,
    ...[...bonuses, ...defences].map(([metric, value, than]) => (value < than ? `and has less ${metric}` : null)),
    [said.metric, said.value, said.than].some((value, at) => value !== first[at]) ? 'and the reason gives other bonuses' : null,
  ].filter((what) => what !== null);
}

// id, instead, place: as gatesPassed() takes them. said: the parameters of the reason, which names an item of
// a higher row of the list (through, throughRow). → [why that row does not settle it], as lessInNothing().
export function throughNone(ctx, call, { slot, id, instead, place, cls, said }) {
  const { gear } = call.variant;
  const isUsed = (each) => gearClass(ctx.index.equipmentFor(each)) === cls || gives(ctx.index.equipmentFor(each), cls);
  const through = listOf(gear?.slots?.[slot]).filter((cell) => cell.row === said.throughRow).flatMap((cell) => cell.parts)
    .flatMap((part) => (said.throughRow < place.row ? part.tiers : part.tiers.slice(0, said.throughRow === place.row ? place.tier - 1 : 0))).flatMap((tier) => tier.alts)
    .flatMap((alt) => alt.ref.itemIds).find((each) => [ctx.index.nameOf(each), ctx.gearOrder.nameOf?.(slot, each)].includes(said.through));
  if (through === undefined) return [`and the list names no ${said.through} above it`];
  const name = ctx.index.nameOf(through);
  const [{ shared, aAbove, bAbove }, direct] = [through, instead].map((each) => ctx.gearOrder.compare(slot, id, each));
  return [
    said.lists !== aAbove || said.shared !== shared ? `and it stands above ${said.through} in ${aAbove} of ${shared} lists, not in ${said.lists} of ${said.shared}` : null,
    aAbove + bAbove < 5 || aAbove / (aAbove + bAbove) < 0.9 || aAbove / shared <= 0.5 ? `and it stands above ${said.through} in ${aAbove} of ${shared} lists alone` : null,
    hasOtherJob(ctx, through, name) || listOf(WORN_AT[call.activity?.id?.slice('boss:'.length)]).includes(name) ? `and ${said.through} is there for more than its bonuses` : null,
    isUsed(through) ? null : `and ${said.through} gives the style nothing`,
    isUsed(instead) && direct.aAbove / 2 < direct.bAbove ? `and of the lists that name both ${direct.bAbove} place the second higher, and ${direct.aAbove} the first` : null,
  ].filter((what) => what !== null);
}

// Whether the items of a setup, before the order was asked, make a set that is worn whole with the one of
// this slot in it: every slot of the set then holds one of its pieces, and its companion weapon is in hand.
function breaksSet({ index, conditionIndex }, before, slot) {
  const has = (at, setId) => listOf(conditionIndex?.setsOf(before[at])).includes(setId);
  return Object.values(conditionIndex?.allSets ?? {}).some(({ id, pieces, companion }) => has(slot, id) && pieces.every((piece) => has(piece.slot, id))
    && (companion === null || companion.ids.some((each) => listOf(index.family(each)).includes(before[companion.slot]))));
}

// ctx, call: as checkSetup() takes them. slot: one of WORN_SLOTS. id: the held id that took the slot. instead:
// the held id it took it from. place: { row, tier } of that one in the list; null for a fill. weaponRow: the
// weapon in hand, or null. before: { [slot]: held id }, what the setup would wear without the order.
// → [what is wrong], each a text that follows the names of the two items.
export function gatesPassed(ctx, call, { slot, id, instead, place, weaponRow, before }) {
  const row = ctx.index.equipmentFor(id);
  const name = ctx.index.nameOf(instead);
  const cls = styleWorn(call.variant, weaponRow);
  const asked = requiredFor(ctx, call).rows.filter((each) => each.slot === slot && each.conditional !== true && each.state !== 'immune');
  return [
    WORN.includes(slot) ? null : 'in a slot the order is not asked for',
    closedSetup(ctx, call, weaponRow, cls),
    place === null ? null : closedTable(call.variant, place),
    place === null ? null : closedArmour(ctx, call.variant, slot, cls),
    place !== null && hasOtherJob(ctx, instead, name) ? 'which is worn for more than its bonuses' : null,
    noBetter(ctx, call.variant, { slot, id, instead, cls, place, weaponRow }),
    ONE_ELEMENT_ITEMS.includes(row?.name) ? 'and helps the spells of one element alone' : null,
    asked.some((each) => each.ids.includes(instead)) ? 'which the monsters of the activity ask for' : null,
    Object.entries(WORN_AT).some(([key, names]) => call.activity?.id === `boss:${key}` && names.includes(name)) ? 'which is worn there for more than its bonuses' : null,
    breaksSet(ctx, before, slot) ? 'which is a piece of a set that would be worn whole' : null,
  ].filter((what) => what !== null);
}

// ctx, call: the pair of context.js. slots: the SlotBank of each worn slot. → [[slot, what is wrong]] of the
// weapon and what it fires: a weapon without ammunition says so, and only where the bank holds none for it; and
// a stack the list does not name is worn for one it names that is weaker and is worn for nothing else.
export function checkAmmunition(ctx, call, slots) {
  const { index, ownership } = ctx;
  const [weapon, ammo] = [slots.weapon?.pick ?? null, slots.ammo?.pick ?? null];
  const weaponRow = weapon === null ? null : index.equipmentFor(weapon.ownedId);
  const strength = (id) => index.equipmentFor(id)?.bonuses?.ranged_str ?? 0;
  const found = [];
  if (weaponRow && weaponFacts(weaponRow).takes !== null) {
    const held = ownership.inSlot('ammo').find((id) => ownership.qty(id) > 0 && !ownership.marked(id) && index.versionClass(id) !== 'broken' && ammoFits(index.equipmentFor(id), weaponRow));
    const says = listOf(slots.weapon.warnings).some((each) => each?.code === 'WEAPON_NO_AMMO');
    if (held === undefined && !says) found.push(['weapon', `${weapon.name} is worn without ammunition, and does not say so`]);
    if (held !== undefined && says) found.push(['weapon', `${weapon.name} is said to have no ammunition, and ${index.nameOf(held)} is held`]);
    if (ammo !== null && isOnlyTipped(ammo.name) && ownership.inSlot('ammo').some((id) => ownership.qty(id) > 0 && !ownership.marked(id) && !isOnlyTipped(index.nameOf(id)) && ammoFits(index.equipmentFor(id), weaponRow))) {
      found.push(['ammo', `${ammo.name} is fired as it is, and the bank holds bolts that are made to be`]);
    }
    if (held !== undefined && ammo === null) found.push(['ammo', `${weapon.name} fires ${index.nameOf(held)}, which is held, and the slot is empty`]);
  }
  const { code, params } = slots.ammo?.reason ?? {};
  if (code !== 'AMMO_ABOVE') return found;
  const say = (what) => found.push(['ammo', what]);
  const { above } = ammo;
  if (above === undefined) return [...found, ['ammo', `${ammo.name} is said to replace a listed item, and the pick names none`]];
  const cells = listOf(call.variant?.gear?.slots?.ammo);
  const named = (id, row = null) => cells.filter((cell) => row === null || cell.row === row).flatMap((cell) => cell.parts.flatMap(altsOf)).some((alt) => alt.ref.itemIds.includes(id));
  const [value, than] = [strength(ammo.ownedId), strength(above.ownedId)];
  if (params.other !== above.name || params.row !== above.row) say(`${ammo.name} is worn for ${above.name}, and the reason does not say so`);
  if (params.value !== value || params.than !== than) say(`${ammo.name} is said to have ${params.value} ranged strength against ${params.than} of ${above.name}, and they have ${value} and ${than}`);
  if (value <= than) say(`${ammo.name} is worn for ${above.name}, and is no stronger`);
  if (!ammoTierKnown(index.equipmentFor(ammo.ownedId), weaponRow)) say(`${ammo.name} is worn for ${above.name}, and it is not known that ${weapon.name} fires it`);
  if (/\(/.test(above.name)) say(`${ammo.name} is worn for ${above.name}, which does more than its strength`);
  if (named(ammo.ownedId) || !named(above.ownedId, above.row) || !(ownership.qty(above.ownedId) > 0)) say(`${ammo.name} is worn for ${above.name}, and the list does not name the second alone, or it is not held`);
  if (call.wilderness === true) say(`${ammo.name} is worn for ${above.name}, in a setup for the Wilderness`);
  return found;
}

// The row of the table of lesser forms for two items, read by the names of their equipment rows. id: a held id.
// of: the name of the listed form. → the row, or null.
const formRow = ({ index }, id, of) => LESSER_FORMS.find((each) => each.of === of && index.equipmentIdsOfName(each.form).some((own) => own === id || index.aliasesOf(own).includes(id))) ?? null;

// Why an item that was counted for what it becomes is not to be (the `like` of WIKI_ABOVE). id, instead, cls,
// weaponRow: as lessInNothing() takes them. like: the name of that form. counted: what the lists say of the
// item itself. → [what is wrong], as lessInNothing().
export function unlikeUpgraded(ctx, { id, like, cls, weaponRow, counted }) {
  const row = formRow(ctx, id, like);
  if (row === null) return [`and is no lesser form of ${like}`];
  const [own, upgraded] = [id, ctx.index.equipmentIdsOfName(like)[0]].map((each) => ctx.index.equipmentFor(each));
  return [
    counted.aAbove + counted.bAbove > 4 || counted.bAbove > counted.aAbove ? `and ${counted.shared} lists name the item itself` : null,
    row.where !== undefined ? 'and is worn for an effect' : null,
    ...listOf(FIGHTS_WITH[cls]).map((metric) => (slotMetric(metric, weaponRow)(own) === slotMetric(metric, weaponRow)(upgraded) ? null : `and has another ${metric} than ${like}`)),
  ].filter((what) => what !== null);
}

// Which held items the list names below a lesser form stand above it: in a table for a tank or for prayer they
// keep off or save more; or they alone give the style something; or more of the lists that place the two put them higher, or, where none
// does, higher than the listed form. What is worn under a condition is left out, for it may be passed over for
// that. → [name]
function heldAbove(ctx, call, name, pick, listed, weaponRow, style) {
  const { index, ownership, gearOrder } = ctx;
  if (typeof gearOrder?.compare !== 'function') return [];
  const helps = (id) => listOf(FIGHTS_WITH[style]).some((metric) => slotMetric(metric, weaponRow)(index.equipmentFor(id)) > 0);
  const texts = textsOf(call.variant);
  const wornFor = texts.some((text) => /\btank\b/i.test(text)) ? 'total defence bonus' : texts.some((text) => /\bprayer\b/i.test(text)) && !isModest(call.variant) ? 'prayer bonus' : null;
  const isAbove = (id) => {
    const [other, worn] = [id, pick.ownedId].map((each) => (wornFor === null ? 0 : slotMetric(wornFor)(index.equipmentFor(each))));
    if (other !== worn) return other > worn;
    if (!helps(id) && ![null, style].includes(gearClass(index.equipmentFor(id)))) return false;
    if (helps(id) && !helps(pick.ownedId)) return true;
    const [own, upgraded] = [pick.ownedId, listed.ref.displayId].map((each) => gearOrder.compare(name, id, each));
    return own.aAbove === own.bAbove ? upgraded.aAbove > upgraded.bAbove : own.aAbove > own.bAbove;
  };
  return listOf(call.variant?.gear?.slots?.[name]).filter((cell) => cell.row > pick.wikiRow).flatMap((cell) => listOf(cell.parts).flatMap(altsOf))
    .filter((alt) => alt.conditions.length === 0 && alt.ref.kind !== 'text').map((alt) => ownership.find(alt.ref))
    .filter((found) => found && !found.marked && found.cls !== 'broken' && listOf(ctx.conditionIndex?.rowsOf(found.ownedId)).length === 0)
    .filter(({ ownedId }) => !(weaponRow?.category === 'Powered Staff' && ONE_ELEMENT_ITEMS.includes(index.equipmentFor(ownedId).name)) && isAbove(ownedId))
    .map(({ ownedId }) => index.nameOf(ownedId));
}

// ctx, call: as checkSetup() takes them. slots: the SlotBank of each worn slot. → [[slot, what is wrong]] of the
// items that stand at a row of the list that does not name them. Such an item is a lesser form of what the row
// names (lesserForms.js), and says so: it does the same here, or less and is worn for want of the other, with
// nothing held that stands above it. What a task or a set puts in the slot is none of these.
export function checkForms(ctx, call, slots) {
  const { index, ownership } = ctx;
  const weapon = slots.weapon?.pick ?? null;
  const weaponRow = weapon === null ? null : index.equipmentFor(weapon.ownedId);
  const style = styleWorn(call.variant, weaponRow);
  return WORN.flatMap((name) => {
    const { pick = null, details, reason: why } = slots[name] ?? {};
    const isLesser = pick?.lesser !== undefined || why?.code === 'LESSER_FORM';
    if (!Number.isInteger(pick?.wikiRow) || ['REQUIRED', 'SET_PIECE'].includes(why?.code)) return [];
    const there = listOf(call.variant?.gear?.slots?.[name]).filter((cell) => cell.row === pick.wikiRow).flatMap((cell) => cell.parts).flatMap((part) => listOf(part.tiers[pick.wikiTier - 1]?.alts));
    if (!isLesser && there.some((alt) => alt.ref.itemIds.includes(pick.ownedId))) return [];
    const said = listOf(details).find((each) => each?.code === 'SAME_FORM')?.params;
    const of = isLesser ? pick.lesser : said?.wikiName;
    const listed = there.find((alt) => alt.ref.wikiName === of);
    if (listed === undefined) return [[name, `${pick.name} stands at wiki choice ${pick.wikiRow}, which does not name it`]];
    if (isLesser && (why?.code !== 'LESSER_FORM' || why.params.other !== of || why.params.row !== pick.wikiRow)) return [[name, `${pick.name} is worn as a lesser form, and the reason does not say of what`]];
    const row = LESSER_FORMS.map(({ of: each }) => formRow(ctx, pick.ownedId, each)).find((each) => each !== null && index.equipmentIdsOfName(each.of).some((id) => listed.ref.itemIds.includes(id)));
    const better = ownership.find(listed.ref);
    const undead = ctx.monstersOf(call.activity).map((monster) => monster.attributes?.some((each) => /^undead$/i.test(each)));
    const above = isLesser && row?.where === undefined ? heldAbove(ctx, call, name, pick, listed, weaponRow, style) : [];
    return [
      row === undefined ? 'of which it is no form' : null,
      row !== undefined && !listOf(isLesser ? row.less : row.same).includes(style) ? `and the setup fights for ${style}` : null,
      !isLesser && said.cls !== style ? `for ${said.cls}, and the setup fights for ${style}` : null,
      isLesser && row?.where === undefined && ![null, style].includes(gearClass(index.equipmentFor(pick.ownedId))) && !gives(index.equipmentFor(pick.ownedId), style) ? `which gives ${style} nothing` : null,
      row?.where === 'task' && call.taskCtx?.onTask !== true ? 'off task' : null,
      row?.where === 'undead' && undead.length > 0 && undead.every((each) => each === false) ? 'and nothing there is undead' : null,
      better !== null && !better.marked && better.cls !== 'broken' && ownership.qty(better.ownedId) > 0 ? 'which is held' : null,
      ...above.map((each) => `and ${each} stands above it`),
    ].filter((what) => what !== null).map((what) => [name, `${pick.name} ${isLesser ? 'is worn as a lesser form of' : 'counts as'} ${of}, ${what}`]);
  });
}
