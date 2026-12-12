// The bank takes over (the no-blank-cells work): what "From my bank" puts in a gear cell of a wiki
// inventory whose item the synced bank does not hold, or whose item the setup already wears.
//
// The wiki's inventory says which job a cell has; the bank's best item for that job takes it. What
// the page's own tables say comes first (switches.js, D3 and D4): the alternatives beside the item,
// what the page's setup of that style wears from the bank, the other rows of the list. Where they
// name nothing the bank holds, the bank's best item of the slot and the style is taken by the same
// estimate that fills a slot of a setup (fill.js). Nothing here is ranked by damage.
//
// Four rules keep the answer sensible:
//   - An item in use is never packed again, however many copies the bank holds. Where the best item
//     for the job is worn by the setup or in the inventory already, the job is done: the cell takes no
//     weaker second item. It is said to be covered, and gives its slot to something else
//     (inventory.js).
//   - An item that is carried for something other than its bonuses (a tool, a teleport, a weapon that
//     alone harms a monster) gets no stand-in but one that does the same (itemJobs.js), and so does a
//     weapon packed for its special attack.
//   - A weapon that is ready comes before one without its charges or its ammunition, which is taken
//     last and says what it lacks.
//   - A piece of a set that only works whole (Guthan's, Void) is never stood in for, or taken, piece
//     by piece.

import { betterHeld, doesAsWell } from './better.js';
import { evaluateCondition } from './conditions.js';
import { bestAmmoStrOf, rankSlot, rankWeapons } from './fill.js';
import { gemOf, isPackedForSpecial, isPoweredStaff, jobOfItem, needsHalberd, specialJobOf } from './itemJobs.js';
import { isCheap, riskOf } from './risk.js';
import { fillCandidates } from './select.js';
import { altsOfCell, cellsIn, heldView, itemClass, selectionOf, tablesOf } from './switches.js';
import { ammoFits, ammoKindOf, weaponFacts } from './weapons.js';
import { isPartialTable } from './coverage.js';

const WEAPON_LISTS = ['weapon', 'twoHanded'];
const SPECIAL_LIST = 'special';
// A wiki name that ends in a poison mark: "Dragon dagger(p++)" (D4 of the set alternative plan).
const POISONED = /\(p\+{0,2}\)\s*$/i;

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
// The Elite pieces of Void, and their recolour, go by a name of their own.
const ELITE_VOID = /^(?:superior )?elite void (top|robe)$/;
// → { base, tier }: the name without those marks, and the diary tier (0 for none).
function versionOf(name) {
  let base = lower(name).replace(/^blessed\s+/, '').trim().replace(ELITE_VOID, 'void knight $1');
  const tier = Number(DIARY_TIER.exec(base)?.[1] ?? 0);
  if (tier > 0) base = base.replace(DIARY_TIER, '');
  for (;;) {
    const next = base.replace(VERSION_MARK, '');
    if (next === base) return { base, tier };
    base = next;
  }
}

// The least attack bonus of a style an all-round piece has to do a job of that style with: Barrows
// gloves and an Amulet of power have it, a Fire cape (+1 of everything) does not.
const ALL_ROUND_ATTACK = 5;
// Whether a piece of another class gives a style something: a strength bonus of it, or an attack bonus
// of some size.
function gives(row, cls) {
  const attack = cls === 'ranged' ? [row?.offensive?.ranged] : cls === 'magic' ? [row?.offensive?.magic] : [row?.offensive?.stab, row?.offensive?.slash, row?.offensive?.crush];
  const strength = cls === 'ranged' ? row?.bonuses?.ranged_str : cls === 'magic' ? row?.bonuses?.magic_str : row?.bonuses?.str;
  return strength > 0 || attack.some((value) => value >= ALL_ROUND_ATTACK);
}

// index: the item index. ref: the ItemRef of an inventory cell. role: its Role (cellRole() of
// switches.js), or null. → the role, or for a weapon no table of the page names that is only ever
// packed for its special attack the role of one, with no place in a table.
export function jobRole(index, ref, role) {
  if (role !== null || !isObject(ref) || !isPackedForSpecial(ref.wikiName)) return role;
  const row = index.equipmentFor(ref.displayId);
  return row?.slot === 'weapon' ? { kind: 'special', cls: itemClass(row), marks: POISONED.test(ref.wikiName) ? ['poison'] : [], cells: [] } : null;
}

// The table whose bank walk answers for a style on a page: the first whole table of the class that is
// written for no special circumstance, else the first whole one; null where the page has none.
export function tableOfClass(activity, cls) {
  const whole = tablesOf(activity).filter((variant) => variant.combatClass === cls && !isPartialTable(Object.keys(variant.gear.slots)));
  return whole.find((variant) => variant.special !== true) ?? whole[0] ?? null;
}

// ctx: the SetupContext. call: the call of the setup on screen. ref: the ItemRef of a gear cell of
// which nothing is held. role: its Role (jobRole()), or null. use(id): by what an id is in use, with
// any copy of it: 'worn' (the setup on screen wears it), 'grid' (another cell of the inventory names
// it, it stands in for an earlier one, or a switch was added for it), 'carried' (a special-attack
// weapon the setup carries); null while none is. weapons: [itemId] the setup wears or the grid holds,
// for ammunition. carried: Selection.special.
// → { stand: Stand } | { covered: { ownedId, ref, by: 'worn'|'grid' } } | null
//   Stand { ownedId, ref: RefView, kind, variantId, variantLabel, slot, cls, ammo, lacks }: the held
//     copy, named and shown as a pick is; the table it comes from, null where no table names it; its
//     worn slot and its class; where a weapon fires ammunition the wiki's item does not, { wiki,
//     standIn }, the kinds each fires (wiki null for none), for INV_SWITCH_AMMO; and what a weapon is not ready for, 'charges' or 'ammo', null where
//     it is. Its kind, of STAND_IN_KINDS of switches.js:
//     'version'    a version of the wiki's item: without its upgrade, or of another diary tier
//     'job'        another item that does what the wiki's is carried for (itemJobs.js)
//     'cell'       an alternative the wiki writes beside the item
//     'listed', 'fill'  what the setup of a table that names the item wears in the slot from the bank, of
//                  its list or filled in
//     'row'        an alternative of another row of the lists that name it
//     'special', 'carried'  a special-attack weapon of the lists that name it; carried where the setup
//                  on screen carries it
//     'anySpecial' one the page does not list as such, whose special attack does the same
//     'page'       what the page's setup of the item's style wears from the bank
//     'bank'       the bank's best item of the slot and the style, by GearScape's estimate
//   covered  the best item for the job is in use, or one the wiki's lists place no lower than the best
//            that is not (better.js): nothing else is brought for it.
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
  const job = jobOfItem(ref.wikiName);
  const gem = isAmmo ? gemOf(ref.wikiName) : null;
  const profile = isObject(call?.risk) && call.risk.on === true ? call.risk : null;
  const carriedIds = listOf(carried).map((entry) => entry?.ownedId);
  const weaponRows = listOf(weapons).map((id) => index.equipmentFor(id)).filter(isObject);
  const fires = isWeapon ? weaponFacts(wikiRow).takes : isAmmo ? ammoKindOf(wikiRow) : null;
  const inGateSet = (id) => (conditionIndex?.setOf?.(id) ?? null) !== null;
  const usable = (id) => Number.isInteger(id) && ownership.qty(id) > 0 && !ownership.marked(id) && index.versionClass(id) !== 'broken';
  const cheap = (id) => profile === null || isCheap(riskOf(ctx, id), profile.limit);
  // A staff the wiki packs to cast spells with, which a staff with an attack of its own cannot. It is
  // no reason to pack none where the setup of a table that names the wiki's staff wears such a staff
  // from the bank: the inventory carries what that setup fights with.
  const casts = isWeapon && cls === 'magic' && !isPoweredStaff(wikiRow);
  const reaches = isWeapon && cls === 'melee' && needsHalberd(call?.activity?.id) ? jobOfItem('halberd').does : () => true;

  // What a weapon is not ready for: its charges, or ammunition of which the bank holds none.
  function lacksOf(id) {
    if (!isWeapon) return null;
    if (index.versionClass(id) === 'uncharged') return 'charges';
    const row = index.equipmentFor(id);
    if (weaponFacts(row).takes === null) return null;
    return ownership.inSlot('ammo').some((each) => usable(each) && ammoFits(index.equipmentFor(each), row)) ? null : 'ammo';
  }

  // Whether a held copy can do the job at all, in use or not. named: the variant whose table names it
  // for the job, or null. beside: it stands in a cell that names the wiki's item. listed: the wiki
  // lists it there. judged: a bank walk has held it to the conditions of the item already. plain: a
  // piece that gives the style nothing (a Lightbearer, a Serpentine helm) will do. wields: the setup of
  // a table that names the wiki's item wears it.
  function fits(id, { named = null, beside = false, listed = false, judged = false, plain = false, wields = false } = {}) {
    if (!usable(id)) return false;
    const row = index.equipmentFor(id);
    if (!isObject(row) || row.slot !== slot) return false;
    if (itemClass(row) !== cls) {
      // An all-round piece (Barrows gloves, an Amulet of fury) is of another class by its own bonuses,
      // and does the job where the wiki's table of the class lists it. An item of no class is worn for
      // something else (a Spectral spirit shield), which a piece of some style does only where the wiki
      // writes it beside the item.
      if (isWeapon || isAmmo || named === null) return false;
      if (cls === null ? !beside : named.combatClass !== cls) return false;
      if (cls !== null && !plain && !gives(row, cls)) return false;
    }
    if (isAmmo && (ammoKindOf(row) !== fires || gemOf(index.nameOf(id)) !== gem || !weaponRows.some((weapon) => ammoFits(row, weapon)))) return false;
    if (isWeapon) {
      if (!reaches(index.nameOf(id))) return false;
      // What the wiki does not list there is no tool, and casts where the wiki's staff does.
      if (!listed && (jobOfItem(index.nameOf(id))?.tool === true || (casts && !wields && isPoweredStaff(row)))) return false;
    }
    if (!judged) {
      if (inGateSet(id)) return false;
      const state = { sets: {}, weapon: null, wikiListed: named !== null };
      if (listOf(conditionIndex?.rowsOf?.(id)).some((entry) => evaluateCondition(entry.condition, ctx, call, state) === 'unmet')) return false;
    }
    return cheap(id);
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
      ammo: isWeapon && !special && own !== null && own !== fires ? { wiki: fires, standIn: own } : null,
      lacks: lacksOf(ownedId),
    };
  };
  // What an id that does the job answers: it stands in, or does the job where it is.
  const answerOf = (id, kind, variant = null) => {
    const by = use(id);
    return by === null ? { stand: stand(id, kind, variant) } : { covered: { ownedId: id, ref: heldView(index, id), by: by === 'worn' ? 'worn' : 'grid' } };
  };
  // Some candidates in their order: the first that fits settles the job, one that is ready or in use
  // before one that is not.
  function settle(candidates) {
    const fitting = candidates.filter(({ id, kind, variant, ...how }) => fits(id, how));
    const best = fitting.find(({ id }) => lacksOf(id) === null || use(id) !== null) ?? fitting.find(({ id }) => lacksOf(id) === 'ammo') ?? fitting[0];
    return best === undefined ? null : answerOf(best.id, best.kind, best.variant ?? null);
  }
  // The held copies of an alternative, the one ownership.find() prefers first.
  const copiesOf = (alt) => {
    if (alt?.ref?.kind === 'text') return [];
    const ids = listOf(alt?.ref?.itemIds).filter((id) => ownership.qty(id) > 0);
    const best = ownership.find({ ...alt?.ref, itemIds: ids })?.ownedId;
    return best === undefined ? ids : [best, ...ids.filter((id) => id !== best)];
  };
  const ofCells = (cells, kind, variant) => cells.flatMap(altsOfCell).flatMap(({ alt }) => copiesOf(alt)).map((id) => ({ id, kind, variant, named: variant, beside: kind === 'cell', listed: true }));

  if (SET_JOB.test(ref.wikiName)) return null;

  // 1. A version of the wiki's own item, whatever its class: an upgrade can give an item the bonuses of
  // one. A higher tier of a diary reward does what a lower does, so the highest is taken. A poisoned
  // name asks for the poison, not for the weapon.
  if (!POISONED.test(ref.wikiName)) {
    const wiki = versionOf(ref.wikiName);
    const [version] = ownership.inSlot(slot)
      .filter((id) => !ref.itemIds.includes(id) && usable(id) && cheap(id))
      .map((id) => ({ id, ...versionOf(index.nameOf(id)) }))
      .filter(({ base, tier }) => base === wiki.base && (wiki.tier === 0) === (tier === 0))
      .sort((a, b) => b.tier - a.tier || Number(lacksOf(a.id) !== null) - Number(lacksOf(b.id) !== null) || a.id - b.id);
    if (version !== undefined) return answerOf(version.id, 'version');
  }
  // A poisoned special-attack weapon is packed for its poison (D4).
  if (special && POISONED.test(ref.wikiName)) return null;

  // What is carried for a job of its own: the best item held that does the same, of the same slot. One
  // that is packed for its special attack is judged by that.
  if (job !== null && !(special && specialJobOf(ref.wikiName) !== null)) {
    const same = ownership.inSlot(slot)
      .filter((id) => usable(id) && cheap(id) && job.does(index.nameOf(id)))
      .sort((a, b) => Number(lacksOf(a) === 'charges') - Number(lacksOf(b) === 'charges') || job.rank(index.nameOf(a)) - job.rank(index.nameOf(b)) || a - b);
    if (same.length > 0) return answerOf(same[0], 'job');
    if (!job.also && !(job.gear && role !== null)) return null;
  }

  // 2. The tables that name the item (D3, D4).
  const byId = new Map(tablesOf(call?.activity).map((variant) => [variant.id, variant]));
  const places = listOf(role?.cells);
  const naming = [...new Set(places.map((place) => place.variantId))].map((id) => byId.get(id)).filter(Boolean);
  const isNamingRow = (variant, list, row) => places.some((place) => place.variantId === variant.id && place.list === list && place.row === row);
  if (special) {
    // What the special attack is packed for. The wiki's own lists of the page come first, then any
    // weapon the wiki's tables list as such for other fights; of each those that do the same before the
    // rest. One that lowers defence and one that hits hard stand in for each other where the bank has
    // nothing of the kind: the special attack energy is there to use.
    const wanted = specialJobOf(ref.wikiName);
    const does = (id) => specialJobOf(index.nameOf(id));
    const near = ['drain', 'damage'].includes(wanted) ? ['drain', 'damage'] : [wanted];
    const listed = naming.flatMap((variant) => {
      const cells = cellsIn(variant, [SPECIAL_LIST]).map(({ cell }) => cell);
      const own = cells.filter((cell) => isNamingRow(variant, SPECIAL_LIST, cell.row));
      return ofCells([...own, ...cells.filter((cell) => !own.includes(cell))], 'special', variant);
    }).map((each) => ({ ...each, kind: carriedIds.includes(each.id) ? 'carried' : 'special' }));
    const order = ctx.specialOrder;
    const elsewhere = typeof order?.has !== 'function' || wanted === null ? []
      : ownership.inSlot('weapon').filter((id) => order.has(id) && itemClass(index.equipmentFor(id)) === cls && near.includes(does(id)));
    const beats = (id) => elsewhere.filter((other) => other !== id && order.compare(id, other).aAbove > order.compare(id, other).bAbove).length;
    const ranked = elsewhere.map((id) => ({ id, wins: beats(id), lists: order.lists(id) })).sort((a, b) => b.wins - a.wins || b.lists - a.lists || a.id - b.id)
      .map(({ id }) => ({ id, kind: 'anySpecial' }));
    const same = ({ id }) => wanted !== null && does(id) === wanted;
    return settle([...listed.filter(same), ...ranked.filter(same)]) ?? settle([...listed, ...ranked].filter((each) => does(each.id) !== 'skill'));
  }

  let ofTables = [];
  const lists = listsOf(slot);
  const pickOf = (variant) => selectionOf(ctx, call, variant).slots?.[slot]?.pick ?? null;
  const setless = cls === null && inGateSet(ref.displayId);
  if (role !== null && !setless) {
    const picks = naming.map((variant) => ({ variant, pick: pickOf(variant) })).filter(({ pick }) => pick !== null);
    // What fills the slot of a setup does nothing of what an item of no class is worn for.
    // What a setup wears in the place of a listed item (pick.above, better.js) comes with the listed.
    const isListed = (pick) => Number.isInteger(pick.wikiRow);
    const ofPicks = (strong) => picks.filter(({ pick }) => (isListed(pick) || pick.above !== undefined) === strong && (isListed(pick) || cls !== null))
      .map(({ variant, pick }) => ({ id: pick.ownedId, kind: isListed(pick) ? 'listed' : 'fill', variant, named: variant, listed: isListed(pick), judged: true, wields: true }));
    // A weapon that fills the slot of such a table comes before the other rows of its list only where
    // it is of the category of the wiki's weapon (an axe for an axe).
    const sameKind = ({ id }) => !isWeapon || index.equipmentFor(id)?.category === wikiRow.category;
    const listed = [
      ...naming.flatMap((variant) => ofCells(cellsIn(variant, lists).filter(({ cell, list }) => isNamingRow(variant, list, cell.row)).map(({ cell }) => cell), 'cell', variant)),
      ...ofPicks(true),
      ...ofPicks(false).filter(sameKind),
      ...naming.flatMap((variant) => ofCells(cellsIn(variant, lists).filter(({ cell, list }) => !isNamingRow(variant, list, cell.row)).map(({ cell }) => cell), 'row', variant)),
      ...ofPicks(false).filter((each) => !sameKind(each)),
    ];
    ofTables = listed;
  }

  // 3. The page's setup of the item's style, then the bank's best of it. An item of no style is worn
  // for something else, and a weapon of a set works only with the rest of it.
  const open = cls !== null && !isAmmo && !(role === null && isWeapon && inGateSet(ref.displayId));
  const ofBank = () => {
    const table = tableOfClass(call?.activity, cls);
    const pagePick = table === null ? null : pickOf(table);
    // No monster is fought with what only works on some: fillCandidates() holds every candidate to the
    // conditions of the setup on screen.
    const ofTable = { ...call, variant: table ?? call?.variant ?? null };
    const pool = fillCandidates(ctx, ofTable, slot, null, { listed: new Set(), ...(profile === null ? {} : { riskFilter: 'cheap' }) });
    const rows = [...pool.keys()];
    const ranked = isWeapon
      ? rankWeapons(rows.filter((row) => itemClass(row) === cls), { order: ctx.weaponOrder, staffOrder: ctx.staffOrder, bestAmmoStr: bestAmmoStrOf(ownership, index), wilderness: call?.wilderness === true })
      : rankSlot(slot, rows, { cls, weaponRow: null }).filter((row) => itemClass(row) === cls);
    // By one bonus a dragonfire shield stands before a dragon defender: the wiki's order says which of
    // the two is worn, as it does where a slot is filled (better.js).
    const [first] = ranked;
    const better = first === undefined ? null : betterHeld(ctx, ofTable, { slot, pickId: pool.get(first), held: () => new Map(ranked.map((row) => [row, pool.get(row)])), cls });
    if (better !== null) ranked.unshift(...ranked.splice(ranked.indexOf(better.row), 1));
    return [
      ...(pagePick === null ? [] : [{ id: pagePick.ownedId, kind: 'page', variant: table, named: table, judged: true }]),
      ...ranked.map((row) => ({ id: pool.get(row), kind: 'bank', judged: true })),
    ];
  };
  // Ammunition no table lists: the strongest of its kind, for a weapon that is there to fire it.
  const ofStacks = () => ownership.inSlot('ammo').map((id) => ({ id, strength: index.equipmentFor(id)?.bonuses?.ranged_str ?? 0 }))
    .sort((a, b) => b.strength - a.strength || a.id - b.id).map(({ id }) => ({ id, kind: 'bank' }));
  const all = [...ofTables, ...(open ? ofBank() : isAmmo && cls !== null ? ofStacks() : [])];
  const answer = settle(all);
  // A weapon in use does the job of another of its style. Where the wiki packs a second kind of weapon
  // beside it (a crossbow beside a bow) and lists one of that kind the bank has free, that one is packed.
  if (isWeapon && answer?.covered && index.equipmentFor(answer.covered.ownedId)?.category !== wikiRow.category) {
    const second = ofTables.find(({ id, kind, variant, ...how }) => how.listed && index.equipmentFor(id)?.category === wikiRow.category && use(id) === null && lacksOf(id) === null && fits(id, how));
    if (second !== undefined) return answerOf(second.id, second.kind, second.variant);
  }
  // What the wiki lists though it gives the style nothing, where the bank has nothing better: beside the
  // item, or of no style itself (a Lightbearer). What only fills the slot of a setup is no such item.
  const plain = ofTables.filter(({ id, kind }) => kind === 'cell' || (kind === 'listed' && itemClass(index.equipmentFor(id)) === null));
  const settled = answer ?? settle(plain.map((each) => ({ ...each, plain: true })));
  // Nothing is brought for a slot where the setup wears, or the inventory holds, an item of the same style
  // that the wiki places no lower: with a Dragon defender worn, a dragonfire shield does nothing more for
  // the job of an Avernic defender. A version of the wiki's item and what does a job of its own were
  // answered above, and are brought.
  if (isWeapon || isAmmo || !settled?.stand || cls === null) return settled;
  const table = byId.get(settled.stand.variantId) ?? tableOfClass(call?.activity, cls);
  const forJob = { ...call, variant: table ?? call?.variant ?? null };
  // What that table's setup wears from the bank: a piece of its set, or of the gear of its atlatl, is
  // brought for the rest of it.
  const wears = table === null ? {} : Object.fromEntries(Object.entries(selectionOf(ctx, call, table).slots ?? {}).map(([at, each]) => [at, each?.pick?.ownedId]));
  const inUse = ownership.inSlot(slot).filter((id) => use(id) !== null && fits(id))
    .filter((id) => doesAsWell(ctx, forJob, { slot, inUse: id, standIn: settled.stand.ownedId, cls, wears }))
    .sort((a, b) => Number(use(a) !== 'worn') - Number(use(b) !== 'worn') || a - b);
  return inUse.length === 0 ? settled : answerOf(inUse[0], settled.stand.kind);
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

// The ammunition a weapon that stands in is packed with, where the wiki's inventory holds none it fires.
// ctx, call: as takeOver() takes them. weaponId: a held weapon. variantId: the table it comes from, or
// null. left(id): how many copies no cell has taken. → the held id of what the setup of that table
// fires, where the weapon fires it, else of the strongest it fires; null where none is left.
export function ammoFor(ctx, call, weaponId, { variantId = null, left }) {
  const { index, ownership } = ctx;
  const weaponRow = index.equipmentFor(weaponId);
  if (!isObject(weaponRow) || weaponFacts(weaponRow).takes === null) return null;
  const limit = isObject(call?.risk) && call.risk.on === true ? call.risk.limit : null;
  const strength = (id) => index.equipmentFor(id)?.bonuses?.ranged_str ?? 0;
  const free = ownership.inSlot('ammo').filter((id) => left(id) > 0 && !ownership.marked(id) && ammoFits(index.equipmentFor(id), weaponRow)
    && (limit === null || isCheap(riskOf(ctx, id), limit))).sort((a, b) => strength(b) - strength(a) || a - b);
  const table = tablesOf(call?.activity).find((variant) => variant.id === variantId) ?? null;
  const fired = table === null ? null : selectionOf(ctx, call, table).slots?.ammo?.pick?.ownedId ?? null;
  return free.includes(fired) ? fired : free[0] ?? null;
}

// ctx, call: as takeOver() takes them. table: what otherStyle() answered. slot: the worn slot of a
// cell whose item the setup wears. use: as takeOver() takes it. → Stand of the kind 'swap', what the
// table's bank walk wears in the slot, where a copy of it is free; null otherwise.
export function swapFor(ctx, call, table, slot, use) {
  const pick = selectionOf(ctx, call, table).slots?.[slot]?.pick ?? null;
  if (pick === null || use(pick.ownedId) !== null) return null;
  const row = ctx.index.equipmentFor(pick.ownedId);
  const own = isObject(row) ? itemClass(row) : null;
  // What fills the slot of that setup without giving its style anything is no switch to it.
  if (!isObject(row) || (own !== table.combatClass && (slot === 'weapon' || !gives(row, table.combatClass)))) return null;
  if (isObject(call?.risk) && call.risk.on === true && !isCheap(riskOf(ctx, pick.ownedId), call.risk.limit)) return null;
  return { ownedId: pick.ownedId, ref: heldView(ctx.index, pick.ownedId), kind: 'swap', variantId: table.id, variantLabel: table.label, slot, cls: own, ammo: null, lacks: null };
}
