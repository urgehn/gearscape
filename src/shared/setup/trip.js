// The full trip (the rulings of part B, 2026-12-12): in "From my bank" an inventory of a fight leaves no
// slot free while the bank holds something a player would take. annotateInventory() of inventory.js
// hands over its 28 cells as they stand, and what the bank has left once the wiki's cells took theirs;
// packTrip() fills, in reading order:
//   - the slots the wiki leaves free, and those of an item the bank cannot give (drawn empty: in a fight
//     that packs the trip, inventory.js gives them no spare food, so the trip packs them in its order, a
//     way out where the wiki's teleport is lacking);
//   - every slot of a method item the bank lacks: an item the wiki packs five times or more, of which
//     nothing is held and for whose job nothing stands in (Zamorak brew for the redemption method). The
//     setup is then packed as a plain trip, and one line says what the method needs;
//   - the slots of a boost, a stamina or an antifire or antipoison potion that stands in for the wiki's
//     own beyond two (a stand-in never fills the bag with boosts).
// With, each only where the bank has it and the inventory holds nothing of its job yet:
//   a. what the Slayer table of required items asks to be carried (a rock hammer, a bag of salt);
//   b. the special-attack weapon of the setup, where none is packed; in a bag GearScape packs for a setup
//      that casts with runes, the rune pouch (the divine one first), and a line says to fill it;
//   c. one boost of the style of the setup (a heart before a potion for magic, by the order of the class);
//   d. the antifire potion of the row of required items against dragonfire;
//   e. one way out (Teleport to house), in the last slot, where a tablet works and the fight lets the
//      player teleport (not the Theatre of Blood);
//   f. prayer restores and food for all that is left: a third of the supplies are restores at a boss,
//      half on a Slayer task, one in six without a protection prayer; at least one restore to three
//      Saradomin brews. The restore is the strongest of its class the bank has (Super restore first),
//      the food the best that heals, then the next.
// What is added is placed as a player packs: what is needed, the special and the pouch first, then the boost,
// the protection, the restores and the food, and the way out at the end. One line above the grid says
// what was added. A setup of a skilling boss or a skilling place, and the Gauntlet, get nothing: the
// free slots of a combat skilling place are for what the skill gathers (bones, the loot of a chest,
// chinchompas), and food has no place there.
import { sectionValue } from '../account.js';
import { isPoweredStaff, specialJobOf } from './itemJobs.js';
import { reason } from './reasons.js';
import { isCheap, riskOf } from './risk.js';
import { itemClass } from './switches.js';

const SLOTS = 28;
const RESTORE = 'prayerRestore';
const FOOD = 'food';
const BREW = 'Saradomin brew';
const WAY_OUT = 'Teleport to house (tablet)';
// The style of a setup, as the boost class of its potions.
const BOOSTS = { melee: 'meleeBoost', ranged: 'rangedBoost', magic: 'magicBoost' };
// What a dragonfire row's potion is of.
const PROTECTION = ['superAntifire', 'antifire'];
// The classes of what stands in for the wiki's own in two slots at most.
const CAPPED = ['meleeBoost', 'rangedBoost', 'magicBoost', 'stamina', 'antifire', 'superAntifire', 'antipoison', 'antivenom'];
const STAND_CAP = 2;
// How often the wiki packs an item before it is the item of a method.
const METHOD_REPEATS = 5;
// The share of prayer restores among the supplies; below the level of the protection prayers one in six.
const SHARE = { boss: 1 / 3, task: 1 / 2 };
const LOW_SHARE = 1 / 6;
const PROTECT_PRAYER = 37;
// A teleport tablet works up to this level of the Wilderness.
const TABLET_LEVEL = 20;
// The fights no player may teleport out of, where no way out is packed. Theatre of Blood/Strategies: "players
// are not allowed to teleport out of the Theatre of Blood", Hard Mode as well.
const NO_WAY_OUT = ['boss:theatre-of-blood', 'boss:theatre-of-blood-hard-mode'];
// What a player packs first: a slot's `what`, in the order the bag is packed.
const TRIP_ORDER = ['required', 'special', 'runes', 'boost', 'protection', 'restore', 'food', 'out'];
// The rune pouches, the one that holds the most runes first.
const POUCHES = ['Divine rune pouch', 'Rune pouch'];
// An item that takes the player out already: a tablet, a teleport, the jewellery and capes that teleport.
const TELEPORTS = /\bteleport\b|\btablet\b|^(ring of (dueling|wealth|returning|the elements|shadows)|slayer ring|games necklace|skills necklace|combat bracelet|amulet of (eternal )?glory|burning amulet|digsite pendant|necklace of passage|xeric's talisman|drakan's medallion|pendant of ates|ectophial|royal seed pod|chronicle|enchanted lyre|giantsoul amulet|camulet|book of the dead|explorer's ring|ardougne cloak|desert amulet|morytania legs|varrock armour|kandarin headgear|fremennik sea boots|karamja gloves|falador shield|western banner|rada's blessing|(mythical )?max cape|construct\. cape|crafting cape)/i;
const GAUNTLET = /gauntlet/i;
const RUNES_BY_LABEL = /\bbarrage\b/i;

const RAW = /^raw\s+/i;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.toLowerCase() : '');

// call: a SetupCall. → 'boss' | 'task' | null: the kind of trip a setup packs; null where it packs none
// (a skilling boss, any skilling place, the Gauntlet).
export function tripKind(call) {
  const activity = call?.activity;
  if (!isObject(activity) || activity.skilling === true || activity.kind === 'skilling') return null;
  if (GAUNTLET.test(String(activity.id ?? '')) || GAUNTLET.test(String(activity.title ?? ''))) return null;
  return activity.kind === 'boss' ? 'boss' : 'task';
}

// index: the item index. page: an item's page. → the page a raw food is cooked into, where the index knows
// it ("Raw moss lizard" → "Cooked moss lizard", "Raw shark" → "Shark"); null for anything else.
function cookedOf(index, page) {
  if (!RAW.test(String(page ?? ''))) return null;
  const rest = page.replace(RAW, '');
  return [`Cooked ${rest}`, rest.charAt(0).toUpperCase() + rest.slice(1)].find((each) => index.idsOfPage(each).length > 0) ?? null;
}

// view: a cell as annotated, which holds nothing. item: the wiki's item; raw: the cell's text. → why the
// slot is the trip's: { why, item, by?, how?, done? }; by and how: what does the job of the wiki's item,
// worn or packed (coveredBy), and done the cell that says so.
function whyOf(view, item, raw) {
  const { by: how = null, wikiName: by = null } = view.coveredBy ?? {};
  if (view.status === 'covered' || isObject(view.coveredBy)) return { why: 'done', item, ...(by !== null && how !== null ? { by, how, done: view } : {}) };
  if (view.status === 'unresolved') return { why: 'unmatched', item: raw ?? item };
  return { why: view.have > 0 ? 'short' : 'none', item };
}

// ctx: the SetupContext. kind: of tripKind(). → the share of prayer restores among the supplies.
export function restoreShare(ctx, kind) {
  const level = sectionValue(ctx.account, 'skills')?.prayer?.level;
  return Number.isInteger(level) && level < PROTECT_PRAYER ? LOW_SHARE : SHARE[kind];
}

// The weapon a setup wears, as its equipment row; null for none.
const weaponOf = (ctx, worn) => listOf(worn).map((id) => ctx.index.equipmentFor(id)).find((row) => row?.slot === 'weapon') ?? null;

// ctx, call: the pair of context.js. worn: the ownedIds the setup wears. style: its combat class, or null.
// → whether the setup casts spells with runes: a staff that is no powered staff in a magic setup (or, where
// the style is not known, of the magic class), or a label that names Barrage.
function needsRunes(ctx, call, worn, style) {
  if (RUNES_BY_LABEL.test(String(call?.variant?.label ?? ''))) return true;
  const row = weaponOf(ctx, worn);
  return isObject(row) && (style ?? itemClass(row)) === 'magic' && !isPoweredStaff(row) && /staff|wand|sceptre/i.test(String(row.category ?? ''));
}

// ctx: the SetupContext. → (row) → whether the account has the auto-finish unlock of a row of required items.
const unlockOf = (ctx) => {
  const autoKill = sectionValue(ctx.account, 'slayer')?.autoKill;
  return (key) => typeof key === 'string' && isObject(autoKill) && autoKill[key] === true;
};

// ctx, call: the pair of context.js. given: { grid, cells, takenOf, leftOf, worn, carried, required, composed,
// borrowed, style }
//   grid: the InventoryGrid as annotateInventory() lays it out; cells: its 28 cells as annotated (null for
//   a free slot); takenOf(i): Map id → n, what cell i took of the bank; leftOf(id): what the bank has left
//   of an id once the wiki's cells took theirs; worn: the ownedIds the setup wears; carried: its
//   Selection.special; required: requiredFor(ctx, call); composed: GearScape packs the whole grid (the
//   wiki gives none for the setup); borrowed: the grid is the wiki's for another setup of the page; style:
//   the combat class of the setup on screen (the variant's, also for a grid below it), else the class of the
//   weapon it wears is read: Ahrim's staff, of the melee class, in a Magic table is a magic setup.
// → { cells, trip: { lines: [Reason], added: [{ ref, n, what }] }, packed: [itemId], freed: [int] } | null
//   cells: the 28 with what was added (status 'trip'); added: each item added, with how many slots it
//   takes and what for, in the order of the bag; packed: the special-attack weapons added; freed: the
//   slots of the wiki's cells that were given to the trip. null where the setup packs no trip.
export function packTrip(ctx, call, { grid, cells, takenOf, leftOf, worn = [], carried = [], required = null, composed = false, borrowed = false, style = call?.variant?.combatClass ?? null }) {
  const kind = tripKind(call);
  if (kind === null) return null;
  const { index, ownership } = ctx;
  const classes = ctx.classIndex;
  const pageOf = (id) => (Number.isInteger(id) ? index.row(id)?.page ?? index.nameOf(id) ?? null : null);
  const jobOf = (id) => (Number.isInteger(id) ? classes.jobOf(id) : null);
  const isBrew = (id) => lower(pageOf(id)) === lower(BREW);
  const healsWith = (id) => jobOf(id) === FOOD || isBrew(id);

  // What the bank still holds of an id: what the wiki's cells left, but the copies the setup wears. Of an
  // item the user marked "I can't use this", nothing.
  const used = new Map();
  const giveBack = (taken) => {
    for (const [id, n] of taken ?? []) used.set(id, (used.get(id) ?? 0) - n);
  };
  const avail = (id) => (ownership.marked(id) ? 0 : leftOf(id) - listOf(worn).filter((each) => each === id).length - (used.get(id) ?? 0));
  const take = (id) => used.set(id, (used.get(id) ?? 0) + 1);
  // The id of a list the bank has most of, the earlier of two; null where it has none.
  const mostOf = (ids) => ids.filter((id) => avail(id) > 0).reduce((best, id) => (best === null || avail(id) > avail(best) ? id : best), null);
  const topOf = (taken) => [...(taken ?? new Map()).entries()].filter(([, n]) => n > 0).reduce((best, entry) => (best === null || entry[1] > best[1] ? entry : best), null)?.[0] ?? null;

  // The Wilderness: what costs more to lose than the limit stays in the bank, said once.
  const limit = isObject(call?.risk) && call.risk.on === true && isObject(ctx.deathIndex) && isObject(ctx.prices) ? call.risk.limit : null;
  let stopped = null;
  const allowed = (id) => {
    if (limit === null || isCheap(riskOf(ctx, id), limit)) return true;
    stopped ??= pageOf(id);
    return false;
  };

  // The slots of the 28, as they stand: the id each one is drawn as, and which the trip may fill.
  const wiki = listOf(grid?.cells);
  const slots = Array.from({ length: SLOTS }, (_, i) => {
    const view = cells[i] ?? null;
    const id = view !== null && view.held > 0 ? topOf(takenOf(i)) ?? view.chosen?.id ?? view.heldAs?.id ?? view.ref?.id ?? null : null;
    return { i, view, cell: wiki[i] ?? null, id, why: null, item: null };
  });
  const nameOf = (slot) => slot.cell?.ref?.wikiName ?? slot.view?.clsText ?? slot.cell?.raw ?? '';
  // A slot the bank has nothing for is the trip's, and says why: what does the job of the wiki's item
  // (by), the bank holding no more of it, or none at all. inventory.js leaves it empty for the trip
  // (no spare food, INV_SPARE, where a trip is packed).
  for (const slot of slots) {
    if (slot.view === null) slot.why = composed ? 'packed' : 'free';
    else if (!(slot.view.held > 0)) Object.assign(slot, whyOf(slot.view, nameOf(slot), slot.cell?.raw));
  }

  // A method item the bank lacks: every slot of it is the trip's.
  const methods = [];
  const groups = Map.groupBy([...wiki, ...listOf(grid?.overflow)].filter((cell) => cell?.kind === 'item'), (cell) => lower(cell.ref.wikiName));
  for (const [, group] of groups) {
    const { ref } = group[0];
    const ids = listOf(ref.itemIds);
    if (group.length < METHOD_REPEATS || ownership.total(ids) > 0 || ids.some((id) => classes.classOf(id) !== null)) continue;
    // A blighted item does the job of the item it is a version of (a Blighted manta ray heals), and a raw
    // food that of what it is cooked into (moss lizards are caught and cooked at the Moons of Peril).
    const page = pageOf(ref.displayId) ?? ref.wikiName;
    const plain = classes.unblighted(page) ?? cookedOf(index, page);
    const job = [...ids, ...(plain === null ? [] : index.idsOfPage(plain))].map(jobOf).find((each) => each !== null) ?? null;
    if (plain !== null && job !== null) continue;
    if (job === FOOD || job === RESTORE || ids.some(isBrew) || ids.some((id) => isObject(index.equipmentFor(id)))) continue;
    // Named by its page: "Zamorak brew", of whatever dose the wiki packs.
    const item = pageOf(ref.displayId) ?? ref.wikiName;
    methods.push(item);
    for (const slot of slots.filter((each) => each.cell !== null && lower(each.cell.ref?.wikiName) === lower(ref.wikiName) && each.why !== 'free')) {
      if (slot.why === null) giveBack(takenOf(slot.i));
      Object.assign(slot, { why: 'method', item, id: null, by: null, how: null, done: null });
    }
  }
  // A boost (or a stamina, antifire or antipoison potion) that stands in for the wiki's own: two slots at most.
  const stood = new Map();
  for (const slot of slots.filter((each) => each.why === null && each.view.status === 'substitute' && each.view.standIn === null)) {
    const job = jobOf(slot.id);
    if (!CAPPED.includes(job)) continue;
    stood.set(job, (stood.get(job) ?? 0) + 1);
    if (stood.get(job) <= STAND_CAP) continue;
    giveBack(takenOf(slot.i));
    Object.assign(slot, { why: 'stand', item: nameOf(slot), id: null });
  }

  const kept = slots.filter((slot) => slot.why === null && slot.id !== null);
  const keptIds = [...kept.map((slot) => slot.id), ...listOf(worn)];
  const holdsJob = (jobs) => keptIds.some((id) => jobs.includes(jobOf(id)));
  const holdsAny = (ids) => keptIds.some((id) => ids.includes(id));
  const free = slots.filter((slot) => slot.why !== null);
  const adds = [];
  // An item added: the id the bank has most of among `ids`, where it has any and the Wilderness allows it.
  const add = (what, ids, more = {}) => {
    if (adds.length >= free.length) return false;
    const id = mostOf(ids);
    if (id === null || !allowed(id)) return false;
    take(id);
    adds.push({ what, id, ...more });
    return true;
  };

  // a. What the Slayer table asks to be carried; where the bag is full, in the last slot of food.
  const unlocked = unlockOf(ctx);
  const rows = listOf(required?.inventory).filter((row) => !row.reminder && !row.conditional && row.row?.strength === 'required' && isObject(row.item) && row.item.have > 0 && !unlocked(row.row?.autoKill));
  for (const row of rows.filter((each) => !holdsAny(each.ids))) {
    const ids = [row.item.id, ...index.idsOfPage(pageOf(row.item.id) ?? '')];
    if (adds.length >= free.length) {
      const room = [...slots].reverse().find((slot) => slot.why === null && healsWith(slot.id));
      if (room === undefined) continue;
      giveBack(takenOf(room.i));
      Object.assign(room, { why: 'room', item: nameOf(room), id: null });
      free.push(room);
      free.sort((a, b) => a.i - b.i);
    }
    add('required', ids, { against: row.against });
  }
  // b. The special-attack weapon, where none is packed.
  const packsSpecial = kept.some((slot) => index.equipmentFor(slot.id)?.slot === 'weapon' && ![null, 'skill'].includes(specialJobOf(pageOf(slot.id))));
  const [special = null] = listOf(carried);
  const packed = [];
  if (special !== null && !packsSpecial && !holdsAny([special.ownedId]) && add('special', [special.ownedId])) packed.push(special.ownedId);
  // The rune pouch the bank holds, where GearScape packs the bag of a setup that casts with runes: they go
  // in it, so they take no slot of the supplies.
  const runes = composed && needsRunes(ctx, call, worn, style);
  const pouches = POUCHES.map((page) => index.idsOfPage(page));
  const pouch = runes && (pouches.some((ids) => holdsAny(ids)) || pouches.some((ids) => add('runes', ids)));
  // c. One boost of the style of the setup: the first of its class the bank has and the Wilderness lets
  // the player take.
  const boost = BOOSTS[style] ?? BOOSTS[itemClass(weaponOf(ctx, worn))] ?? null;
  if (boost !== null && !holdsJob([boost])) {
    for (const member of classes.members(boost)) {
      const pages = member.pages.map((page) => index.idsOfPage(page));
      if (member.all ? free.length - adds.length < pages.length || pages.some((ids) => mostOf(ids) === null || !allowed(mostOf(ids))) : mostOf(member.ids) === null) continue;
      if (member.all ? pages.every((ids) => add('boost', ids)) : add('boost', member.ids)) break;
    }
  }
  // d. The potion against dragonfire the row of required items found.
  const fire = required?.twoWay ?? null;
  if (isObject(fire) && !fire.conditional && isObject(fire.potion) && !holdsJob(PROTECTION)) add('protection', index.idsOfPage(pageOf(fire.potion.id) ?? ''));
  // e. One way out, where a tablet works, the fight lets the player teleport and nothing worn or packed
  // takes the player out.
  const level = call?.activity?.wilderness?.minLevel ?? null;
  const teleports = keptIds.some((id) => TELEPORTS.test(String(pageOf(id) ?? '')));
  const stays = NO_WAY_OUT.includes(call?.activity?.id) || (Number.isFinite(level) && level > TABLET_LEVEL);
  if (!teleports && !stays) add('out', index.idsOfPage(WAY_OUT));

  // f. Restores and food for every slot that is left. Saradomin brews heal: before food where the wiki
  // heals with brews and packs no food, else once the bank has no other food.
  const counted = { restore: 0, food: 0, brew: 0 };
  for (const slot of kept) {
    if (jobOf(slot.id) === RESTORE) counted.restore += 1;
    else if (healsWith(slot.id)) counted.food += 1;
    if (isBrew(slot.id)) counted.brew += 1;
  }
  const room = free.length - adds.length;
  const share = restoreShare(ctx, kind);
  const wikiBrews = wiki.some((cell) => cell?.kind === 'item' && listOf(cell.ref.itemIds).some(isBrew));
  const wikiFood = wiki.some((cell) => cell?.kind === 'item' && listOf(cell.ref.itemIds).some((id) => jobOf(id) === FOOD));
  const brewFirst = wikiBrews && !wikiFood;
  const brews = index.idsOfPage(BREW);
  const foods = classes.standIns(FOOD).map((member) => member.ids);
  const restoreLists = classes.members(RESTORE).map((member) => member.ids);
  // What the bank has left of some ids that the Wilderness lets the player take.
  const cheap = (id) => limit === null || isCheap(riskOf(ctx, id), limit);
  const leftIn = (ids) => ids.filter(cheap).reduce((sum, id) => sum + Math.max(0, avail(id)), 0);
  const restoresLeft = restoreLists.reduce((sum, ids) => sum + leftIn(ids), 0);
  const otherFood = foods.reduce((sum, ids) => sum + leftIn(ids), 0);
  // The brews the bag will hold where r of the slots left are restores.
  const brewsOf = (r) => Math.min(leftIn(brews), Math.max(0, room - r - (brewFirst ? 0 : otherFood)));
  // How many of the slots left are restores: the share of all supplies, and one to three brews.
  let restores = Math.min(room, Math.max(0, Math.round((counted.restore + counted.food + room) * share) - counted.restore));
  while (restores < Math.min(room, restoresLeft) && counted.restore + restores < Math.ceil((counted.brew + brewsOf(restores)) / 3)) restores += 1;
  // The first of some lists of ids of which the bank has something the Wilderness lets the player take.
  const firstOf = (lists) => lists.find((ids) => {
    const id = mostOf(ids);
    return id !== null && allowed(id);
  }) ?? null;
  const restoreOf = () => firstOf(restoreLists);
  const foodOf = () => firstOf(brewFirst ? [brews, ...foods] : [...foods, brews]);
  // Restores while the share asks for them, then food; once the food is gone, no restore beyond the
  // share: a player takes no more prayer than they can last with. ran: what the bank ran out of.
  let wanted = restores;
  let left = 0;
  let ran = null;
  for (let n = 0; n < room; n += 1) {
    const order = wanted > 0 ? [['restore', restoreOf], ['food', foodOf]] : [['food', foodOf]];
    const [what, ids] = order.map(([each, of]) => [each, of()]).find(([, each]) => each !== null) ?? [null, null];
    if (what === null || !add(what, ids)) {
      left = room - n;
      ran = restoreOf() === null ? 'both' : 'food';
      break;
    }
    if (what === 'restore') wanted -= 1;
  }
  // Whether the setup holds anything of what ran out, from the bank.
  const holding = [...kept.map((slot) => slot.id), ...adds.map((entry) => entry.id)];
  const none = !holding.some((id) => healsWith(id) || (ran === 'both' && jobOf(id) === RESTORE));

  // The bag as a player packs it: the way out in the last slot, the rest in reading order.
  const placed = [...adds].sort((a, b) => TRIP_ORDER.indexOf(a.what) - TRIP_ORDER.indexOf(b.what));
  const out = placed.findIndex((entry) => entry.what === 'out');
  const into = new Map();
  const open = [...free];
  if (out >= 0) into.set(open.pop().i, placed.splice(out, 1)[0]);
  placed.forEach((entry, n) => into.set(open[n].i, entry));

  const refOf = (id) => ({ wikiName: pageOf(id), kind: 'item', id, image: index.imageOf(id) });
  const tripCell = (slot, entry) => ({
    raw: slot.cell?.raw ?? null,
    ref: slot.view?.ref ?? null,
    cls: slot.view?.cls ?? null,
    clsText: slot.view?.clsText ?? null,
    qty: null,
    noted: false,
    need: slot.by ? slot.done.need ?? null : null,
    have: slot.by ? slot.done.have ?? null : null,
    status: 'trip',
    chosen: refOf(entry.id),
    reason: reason('TRIP_SLOT', { what: entry.what, why: slot.why, ...(slot.item ? { item: slot.item } : {}), ...(slot.by ? { by: slot.by, how: slot.how } : {}), ...(entry.against ? { against: entry.against } : {}) }),
    warning: null,
    held: 1,
    heldAs: null,
    standIn: null,
    // A slot whose item is worn or packed already says so, and what of it was found, as a covered cell does.
    coveredBy: slot.by ? slot.done.coveredBy : null,
    switchOf: null,
  });
  // A slot the trip took and could not fill is drawn empty: a free slot as it was, a cell of the wiki's
  // with nothing of the bank in it.
  const taken = (slot) => ['method', 'stand', 'room'].includes(slot.why);
  const shown = slots.map((slot) => (into.has(slot.i) ? tripCell(slot, into.get(slot.i)) : taken(slot) ? { ...slot.view, held: 0, heldAs: null } : slot.view));

  // What was added, by item, in the order of the bag.
  const added = [];
  for (const slot of slots.filter((each) => into.has(each.i)).sort((a, b) => TRIP_ORDER.indexOf(into.get(a.i).what) - TRIP_ORDER.indexOf(into.get(b.i).what) || a.i - b.i)) {
    const entry = into.get(slot.i);
    const page = pageOf(entry.id);
    const same = added.find((each) => lower(each.ref.wikiName) === lower(page));
    if (same) same.n += 1;
    else added.push({ ref: refOf(entry.id), n: 1, what: entry.what });
  }
  // Whether a slot that held an item of the wiki's was filled: the line does not call them all free then.
  const replaced = slots.some((slot) => into.has(slot.i) && !['free', 'packed'].includes(slot.why));
  const lines = [
    ...(composed || borrowed ? [reason('TRIP_NO_WIKI', borrowed ? { borrowed: true } : {})] : []),
    ...methods.map((item) => reason('TRIP_METHOD', { item })),
    ...(added.length > 0 ? [reason('TRIP_FILLED', { n: into.size, items: added.map((each) => `${each.n} ${each.ref.wikiName}`), ...(replaced ? { replaced: true } : {}) })] : []),
    ...(left > 0 ? [reason('TRIP_EMPTY', { n: left, ...(ran === 'food' ? { food: true } : {}), ...(none ? { none: true } : {}) })] : []),
    ...(stopped !== null ? [reason('TRIP_LIMIT', { item: stopped, limit })] : []),
    ...(runes ? [reason('TRIP_RUNES', pouch ? { pouch: true } : {})] : []),
  ];
  return {
    cells: shown,
    trip: lines.length === 0 ? null : { lines, added },
    packed,
    freed: slots.filter(taken).map((slot) => slot.i),
  };
}
