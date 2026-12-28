// Protection from the followers of the gods in the God Wars Dungeon. They leave a player alone who wears one item of their god;
// one item for each god is enough, and an item of another god takes nothing away (wiki, God Wars Dungeon, God equipment). It keeps
// off the monsters around the boss, never the attacks of the boss or of its bodyguards.
//
// "From my bank" picks its gear as ever. Where that leaves a god whose followers are there without an item, the held item that costs
// the least takes its slot (protectionSwaps()): of the damage by the bonuses, of the defence for a quarter of that, and then of prayer.
// Nothing is put on that costs more than MOST_LOST, takes the weapon away, breaks a set that is worn whole, or replaces what is worn
// for an effect of its own. What that leaves open is said on the page, with a cheap item to buy (protectionOf()).
import { IRON_MODES } from '../account.js';
import { isForBonuses } from './better.js';
import { namedId, tradeOfId } from './context.js';
import { comparedMetrics, slotMetric } from './fill.js';
import { godName, godsAt, isOfGod } from './gods.js';
import { styleInHand, weaponFacts } from './weapons.js';

const SLOTS = ['head', 'cape', 'neck', 'body', 'shield', 'legs', 'hands', 'feet', 'ring', 'ammo'];
// The most an item may cost (costOf()) that is put on without asking, and one the wiki's own lists of the boss name in that slot,
// in whatever table: the Ancient bracers stand below the Barrows gloves among those for Nex.
export const MOST_LOST = 0.05;
export const MOST_LOST_LISTED = 0.15;
// What a share of the defence counts for beside the same share of the damage: a robe costs no damage and leaves its wearer bare.
const DEFENCE_COUNTS = 0.25;
// Two items this close in what they cost are alike, and the defence decides, then prayer.
const ALIKE = 0.005;
// A suggestion to buy costs this much at the most, and is the cheapest of those that cost the setup about as little. Beside an
// item that was put on it is made where it saves more than that.
const MOST_PAID = 1_000_000;
const ALIKE_TO_BUY = 0.01;
const OTHERS_SHOWN = 3;
// The part of a hit and of a hit chance that is there without any bonus (the game's own formula adds 64 to both).
const BASE = 64;

const listOf = (value) => (Array.isArray(value) ? value : []);
const altsOf = (cells) => listOf(cells).flatMap((cell) => listOf(cell.parts).flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));
const least = (values) => values.reduce((low, value) => Math.min(low, value), Infinity);

// worn: { [slot]: equipment row|null }. cls: the style of the setup. → what an outfit is worth by its bonuses. The damage is an estimate
// to hold two outfits against each other, and no figure of what they hit.
function worthOf(worn, cls) {
  const rows = Object.values(worn).filter(Boolean);
  const total = (metric) => rows.reduce((sum, row) => sum + slotMetric(metric, worn.weapon ?? null)(row), 0);
  const [hits, lands] = comparedMetrics(cls);
  const fights = ['melee', 'ranged', 'magic'].includes(cls);
  const damage = fights ? Math.max(1, (cls === 'magic' ? 100 : BASE) + total(hits)) * Math.max(1, BASE + total(lands)) : 1;
  return { damage, defence: total('total defence bonus'), prayer: total('prayer bonus') };
}

// What the setup loses with another outfit. → { worth: of the other one, loss: the share of the damage, defenceLost: that of the defence,
// cost: both in one number }, each 0 where nothing is lost.
function lostWith(base, outfit, cls) {
  const worth = worthOf(outfit, cls);
  const loss = Math.max(0, 1 - worth.damage / base.damage);
  const defenceLost = base.defence > 0 ? Math.min(1, Math.max(0, 1 - worth.defence / base.defence)) : 0;
  return { worth, loss, defenceLost, cost: loss + DEFENCE_COUNTS * defenceLost };
}

// The best of some options, each as of lostWith(): of those that cost about as little as the least, by defence, then prayer.
function leastLost(options, alike = ALIKE) {
  const low = least(options.map(({ cost }) => cost));
  return options.filter(({ cost }) => cost <= low + alike).toSorted((a, b) => b.worth.defence - a.worth.defence || b.worth.prayer - a.worth.prayer || a.cost - b.cost)[0] ?? null;
}

// The slots an item of a god may take in an outfit. worn: as of worthOf(), by the held ids of `ids`. isLocked: (slot) → a row of
// required items has it.
function openSlots(ctx, worn, ids, isLocked) {
  const { conditionIndex } = ctx;
  const held = Object.values(ids);
  const whole = Object.values(conditionIndex?.allSets ?? {}).filter((set) => set.pieces.every((piece) => {
    const of = piece.ids ?? Object.values(piece.byClass ?? {}).flat();
    return of.some((id) => held.includes(id));
  }));
  return SLOTS.filter((slot) => {
    if (isLocked(slot) || (slot === 'shield' && worn.weapon?.isTwoHanded === true)) return false;
    if (slot === 'ammo' && worn.weapon && weaponFacts(worn.weapon).takes !== null) return false;
    // One blessing stands for another: what Rada's blessing does besides is no help in a fight.
    if (!worn[slot] || slot === 'ammo') return true;
    return isForBonuses(worn[slot].name) && !whole.some((set) => set.pieces.some((piece) => piece.slot === slot));
  });
}

const rowsOfSlots = (ctx, slots) => Object.fromEntries(Object.entries(slots).map(([slot, { pick }]) => [slot, pick ? ctx.index.equipmentFor(pick.ownedId) : null]));
const idsOfSlots = (slots) => Object.fromEntries(Object.entries(slots).filter(([, { pick }]) => pick).map(([slot, { pick }]) => [slot, pick.ownedId]));
const isLockedBy = (required) => (slot) => required.worn[slot]?.lock === true || (required.twoWay?.lock === true && required.twoWay.slot === slot)
  || (required.set?.lock === true && required.set.row.ways[0].pieces.some((piece) => piece.slot === slot));
const styleOf = (call, weaponRow) => styleInHand(weaponRow ?? null, call.variant?.combatClass ?? null) ?? call.variant?.combatClass ?? null;
const isCovered = (god, worn) => Object.values(worn).some((row) => row && isOfGod(god, row.name));

// The held items of a god the outfit could wear, each with what it costs. → [{ slot, row, id, …lostWith() }]
function heldOptions(ctx, god, worn, slots, cls) {
  const { index, ownership } = ctx;
  const base = worthOf(worn, cls);
  return slots.flatMap((slot) => ownership.inSlot(slot)
    .filter((id) => !ownership.marked(id) && index.versionClass(id) !== 'broken')
    .map((id) => ({ slot, id, row: index.equipmentFor(id) }))
    .filter(({ row }) => isOfGod(god, row.name) && row.name !== worn[slot]?.name)
    .map((option) => ({ ...option, ...lostWith(base, { ...worn, [slot]: option.row }, cls) })));
}

// → (option of heldOptions()) → whether it may be put on by itself.
function affordableIn(activity) {
  const listed = new Set();
  for (const variant of listOf(activity?.variants)) {
    for (const slot of SLOTS) for (const alt of altsOf(variant?.gear?.slots?.[slot])) for (const id of listOf(alt.ref?.itemIds)) listed.add(`${slot} ${id}`);
  }
  return ({ slot, id, cost }) => cost <= (listed.has(`${slot} ${id}`) ? MOST_LOST_LISTED : MOST_LOST);
}

// ctx, call: the pair of context.js. required: what requiredFor(ctx, call) answered. slots: the SlotBank of each slot, as the walk
// picked them. → [{ god, slot, id, instead: { id, name }|null, loss, defenceLost, cost }]: what is put on for the gods that have nothing worn for them,
// each in a slot of its own, with what it costs. [] outside the God Wars Dungeon, and where nothing is held that costs little.
export function protectionSwaps(ctx, call, required, slots) {
  const gods = godsAt(call.activity);
  if (gods.length === 0 || ctx.ownership.bankKnown !== true || call.variant?.kind !== 'table') return [];
  const worn = rowsOfSlots(ctx, slots);
  const missing = gods.filter((god) => !isCovered(god, worn));
  if (missing.length === 0) return [];
  const cls = styleOf(call, worn.weapon);
  const base = worthOf(worn, cls);
  const open = openSlots(ctx, worn, idsOfSlots(slots), isLockedBy(required));
  const kept = gods.filter((god) => !missing.includes(god));

  // Every way to wear one item for each missing god, or none for it: the gods are few, and of a slot only the best item counts. Of two
  // ways that are alike the first stands, which has the god of the boss itself.
  const isAffordable = affordableIn(call.activity);
  let ways = [[]];
  for (const god of missing) {
    const affordable = Object.values(Object.groupBy(heldOptions(ctx, god, worn, open, cls).filter(isAffordable), ({ slot }) => slot)).map((options) => leastLost(options, 0));
    ways = ways.flatMap((way) => [...affordable.filter(({ slot }) => !way.some((other) => other.slot === slot)).map((option) => [...way, { ...option, god }]), way]);
  }
  const judged = ways.map((way) => {
    const outfit = { ...worn, ...Object.fromEntries(way.map(({ slot, row }) => [slot, row])) };
    return { way, ...lostWith(base, outfit, cls), covers: gods.filter((god) => isCovered(god, outfit)).length, keeps: kept.every((god) => isCovered(god, outfit)) };
  }).filter(({ keeps }) => keeps);
  const most = Math.max(...judged.map(({ covers }) => covers));
  const { way } = leastLost(judged.filter(({ covers }) => covers === most));
  return way.map(({ god, slot, id, loss, defenceLost, cost }) => ({ god, slot, id, instead: slots[slot].pick ? { id: slots[slot].pick.ownedId, name: slots[slot].pick.name } : null, loss, defenceLost, cost }));
}

const againstOf = (god) => `the followers of ${godName(god)} around the boss`;
// The rows that lock the slots of the swaps, in the shape of required.js.
const lockFor = (ctx, { god, slot, id }) => ({
  row: { strength: 'recommended', ways: [] },
  kind: 'worn', slot, against: againstOf(god), conditional: false, lock: true, found: [ctx.ownership.find({ itemIds: [id] })], ids: [id],
});
// required: what requiredFor() answered. → the same with the slots of the swaps locked. `rows` stay those of the table: what a Slayer task
// asks for is another matter.
export const withSwapsLocked = (ctx, required, swaps) => (swaps.length === 0 ? required
  : { ...required, worn: { ...required.worn, ...Object.fromEntries(swaps.map((swap) => [swap.slot, lockFor(ctx, swap)])) } });

const costOf = ({ loss, defenceLost }) => ({ loss, defenceLost });
const viewOf = (ctx, slot, id) => ({ slot, id, name: ctx.index.nameOf(id), image: ctx.index.imageOf(id) });

// The outfit the first items of the wiki's lists make, for "Recommended": the slots as of rowsOfSlots(), and the ids.
function listedOutfit(ctx, variant) {
  const ids = {};
  for (const [list, cells] of Object.entries(variant?.gear?.slots ?? {})) {
    const slot = list === 'twoHanded' ? 'weapon' : list;
    if (![...SLOTS, 'weapon'].includes(slot) || ids[slot] !== undefined) continue;
    const id = altsOf(cells).map((alt) => namedId(alt.ref)).find((each) => each !== null && ctx.index.equipmentFor(each)?.slot === slot);
    if (id !== undefined) ids[slot] = id;
  }
  const worn = Object.fromEntries(Object.entries(ids).map(([slot, id]) => [slot, ctx.index.equipmentFor(id)]));
  if (worn.weapon?.isTwoHanded) delete worn.shield;
  return { worn, ids };
}

// The items of a god the lists of the setup name, as options.
function listedOptions(ctx, variant, god, worn, slots, cls) {
  const base = worthOf(worn, cls);
  const seen = new Set();
  return slots.flatMap((slot) => altsOf(variant?.gear?.slots?.[slot]).flatMap((alt) => {
    const id = namedId(alt.ref);
    const row = id === null ? null : ctx.index.equipmentFor(id);
    if (row?.slot !== slot || !isOfGod(god, row.name) || seen.has(row.name)) return [];
    seen.add(row.name);
    return [{ slot, id, row, ...lostWith(base, { ...worn, [slot]: row }, cls) }];
  }));
}

// What to buy for a god: a tradeable item with a price that costs little and loses little. null for an ironman, and without prices.
function toBuy(ctx, god, worn, slots, cls) {
  if (IRON_MODES.includes(ctx.account?.mode) || !ctx.prices) return null;
  const base = worthOf(worn, cls);
  const seen = new Set();
  const options = ctx.index.equipmentIds().flatMap((id) => {
    const row = ctx.index.equipmentRow(id);
    if (!slots.includes(row.slot) || !isOfGod(god, row.name) || seen.has(row.name) || ctx.index.versionClass(id) === 'broken') return [];
    seen.add(row.name);
    const { price } = tradeOfId(ctx, id);
    if (!(price > 0) || price > MOST_PAID) return [];
    return [{ slot: row.slot, id, price, ...lostWith(base, { ...worn, [row.slot]: row }, cls) }];
  });
  const low = least(options.map(({ cost }) => cost));
  const chosen = options.filter(({ cost }) => cost <= low + ALIKE_TO_BUY).toSorted((a, b) => a.price - b.price || a.cost - b.cost || a.id - b.id)[0];
  return chosen ?? null;
}

// What the page says of it. mode: 'bank' | 'recommended'. slots: the SlotBank of each slot in bank mode, as they are shown. swaps: what
// protectionSwaps() put on. → null outside the God Wars Dungeon and for a setup without a gear table, else one entry for each god whose
// followers are there: [{
//   god,                            its name, as a player knows it
//   covered: [{ slot, id, name, image, owned }],   what the setup wears for it; in Recommended the first items of the wiki's lists
//   swap: { slot, id, name, image, instead: name|null, loss, defenceLost }|null,   what was put on for it, and what of the damage and of
//                                   the defence it costs (0 to 1)
//   use: { slot, id, name, image, owned, loss, defenceLost }|null,   what to wear where the account has nothing of `covered`: a held item (in bank
//                                   mode one that costs too much to be put on by itself), else one of the wiki's lists
//   others: [name],                 more items for it the bank holds, the least costly first
//   taken: { name, by }|null,       where nothing is worn: a held item whose slot goes to `by`, which is worn for the other god
//   buy: { slot, id, name, image, price, loss, defenceLost }|null   what to buy where nothing is worn and nothing suitable is held, or where it
//                                   costs clearly less than what was put on
// }], owned: boolean, or null while the bank is not known
export function protectionOf(ctx, call, mode, { required, slots = {}, swaps = [] }) {
  const gods = godsAt(call.activity);
  if (gods.length === 0 || call.variant?.kind !== 'table') return null;
  const { ownership } = ctx;
  const { bankKnown } = ownership;
  const isBank = mode === 'bank' && bankKnown === true;
  const { worn, ids } = isBank ? { worn: rowsOfSlots(ctx, slots), ids: idsOfSlots(slots) } : listedOutfit(ctx, call.variant);
  const cls = styleOf(call, worn.weapon);
  const all = openSlots(ctx, worn, ids, isLockedBy(required));
  const wornFor = (god) => Object.keys(worn).filter((slot) => isOfGod(god, worn[slot]?.name));

  const ownedOf = (id) => {
    const found = bankKnown ? ownership.find({ itemIds: [id] }) : null;
    return bankKnown ? found !== null && !found.marked : null;
  };

  return gods.map((god) => {
    const covered = wornFor(god).map((slot) => ({ ...viewOf(ctx, slot, ids[slot]), owned: isBank || ownedOf(ids[slot]) }));
    // The slot of the only item another god has is not free for this one.
    const busy = gods.filter((other) => other !== god).map(wornFor).filter((slots) => slots.length === 1).flat();
    const open = all.filter((slot) => !busy.includes(slot));
    const swap = swaps.find((each) => each.god === god);
    const held = bankKnown ? heldOptions(ctx, god, worn, open, cls).toSorted((a, b) => a.cost - b.cost || b.worth.defence - a.worth.defence || a.id - b.id) : [];
    const isWorn = covered.some(({ owned }) => owned !== false);
    const listed = isBank || covered.length > 0 ? [] : listedOptions(ctx, call.variant, god, worn, open, cls);
    const best = isWorn ? null : leastLost(held.length > 0 ? held : listed);
    const use = best === null ? null : { ...viewOf(ctx, best.slot, best.id), owned: ownedOf(best.id), ...costOf(best) };
    const shown = [...covered.map(({ name }) => name), use?.name];
    const taken = isWorn || use?.owned === true || !bankKnown ? undefined : leastLost(heldOptions(ctx, god, worn, all.filter((slot) => busy.includes(slot)), cls));
    const suits = swap === undefined && (isWorn || (use !== null && use.owned === true && best.cost <= MOST_LOST));
    // Beside what was put on, what is offered is held against the setup without it.
    const before = swap === undefined ? worn : { ...worn, [swap.slot]: swap.instead === null ? null : ctx.index.equipmentFor(swap.instead.id) };
    const offer = suits ? null : toBuy(ctx, god, before, open, cls);
    return {
      god: godName(god),
      covered,
      swap: swap === undefined ? null : { ...viewOf(ctx, swap.slot, swap.id), instead: swap.instead?.name ?? null, ...costOf(swap) },
      use,
      others: [...new Set(held.map(({ row }) => row.name))].filter((name) => !shown.includes(name)).slice(0, OTHERS_SHOWN),
      taken: taken ? { name: taken.row.name, by: worn[taken.slot].name } : null,
      buy: offer !== null && (swap === undefined || offer.cost + ALIKE_TO_BUY < swap.cost) ? { ...viewOf(ctx, offer.slot, offer.id), price: offer.price, ...costOf(offer) } : null,
    };
  });
}
