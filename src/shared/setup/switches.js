// Switches from the bank (the set alternative plan, D1 to D8 and its 5.1): what a gear-switch
// cell of a wiki inventory is for, and what the synced bank can carry in its place where the
// wiki's item is not found.
//
// The role of a cell comes from the activity's own tables, never from the item's data alone: a
// weapon list or the list of the item's slot that names the item makes it a gear switch of that
// slot; else a special-attack list that names it makes it a special-attack weapon; else it has
// no role (a Dramen staff, a Bracelet of slaughter, a teleport). The class of a role is the wiki
// item's own; a table's class decides nothing. What the bank puts in the place of an item it does
// not hold is takeOver() of takeover.js, which reads the roles and the walks of this file.
//
// The role book holds the bank walks of the activity's tables for one call form. They are worked
// out once per context, activity and call form, and every book of that form shares them.
//
// "Void with switches" (D25, D26) reads the same walks: voidSwitches() adds to the wiki's own
// switching grid only the weapon of a carried class it lacks, with that weapon's ammunition and
// shield, from the bank walk of the class's table; layoutSwitches() fits the switches and the
// wiki's cells into 28 slots and lists what does not fit below them.

import { isPartialTable, orderVariants } from './coverage.js';
import { selectSlots } from './select.js';
import { qualifyingTable } from './setTabs.js';
import { ammoFits, ammoKindOf, gearClass, weaponFacts } from './weapons.js';

// The two lists the weapon is picked from (select.js); a two-handed weapon is of the slot weapon.
const WEAPON_LISTS = ['weapon', 'twoHanded'];
const SPECIAL_LIST = 'special';
// The source of a table of the wiki's general Slayer setup (activity.js).
const GENERIC_SOURCE = 'wikiGeneric';
// A wiki name that ends in a poison mark: "Dragon dagger(p++)" (D4).
const POISONED = /\(p\+{0,2}\)\s*$/i;
// The call fields a walk does not read, or that name the setup on screen and not its form (D31).
const NOT_OF_THE_FORM = ['activity', 'variant', 'summaries', 'tabs', 'tab'];
// The kinds of a stand-in (Stand.kind of takeover.js): the four of a gear switch the page's tables
// name (D3), the two of a special-attack weapon they name (D4), then what the bank puts there where
// they name nothing that is held, and the tool of a skilling setup (skilling/cells.js).
// 'better' is a held switch's own place, given to what the bank holds better (betterSwitch.js).
export const STAND_IN_KINDS = Object.freeze(['cell', 'listed', 'row', 'fill', 'special', 'carried', 'version', 'job', 'page', 'bank', 'anySpecial', 'swap', 'ammo', 'tool', 'better']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.toLowerCase() : '');
const listsOf = (slot) => (slot === 'weapon' ? WEAPON_LISTS : [slot]);

// row: an equipment.json row. → the class an item is worn for (D2): a weapon's by weaponFacts(),
// any other piece's by its bonuses (gearClass()); null for a piece without an offensive bonus,
// and for no row. The one reading of the class of a role and of its stand-in.
export const itemClass = (row) => (!isObject(row) ? null : row.slot === 'weapon' ? weaponFacts(row).cls : gearClass(row));
// What an item fires, or is fired as: a weapon's ammunition kind, an ammunition item's own kind.
const takesOfRow = (row) => (row.slot === 'weapon' ? weaponFacts(row).takes : row.slot === 'ammo' ? ammoKindOf(row) : null);

// The tables of an activity in the order of D3: whole before partial, the wiki's own before the
// general Slayer setup, then as the wiki lists them. A special table counts.
export function tablesOf(activity) {
  const tables = listOf(activity?.variants).filter((variant) => variant?.kind === 'table' && isObject(variant.gear?.slots));
  const rank = (variant) => 2 * Number(isPartialTable(Object.keys(variant.gear.slots))) + Number(variant.source === GENERIC_SOURCE);
  return tables.map((variant, at) => ({ variant, at, rank: rank(variant) })).sort((a, b) => a.rank - b.rank || a.at - b.at).map(({ variant }) => variant);
}

// The cells of some lists of a table, rows ascending, a list before the next at an equal row.
export function cellsIn(variant, lists) {
  return lists
    .flatMap((list, order) => listOf(variant.gear.slots[list]).map((cell) => ({ cell, list, order })))
    .sort((a, b) => a.cell.row - b.cell.row || a.order - b.order);
}

// Every alternative of a cell as the wiki writes it, with its place: parts, tiers, alternatives.
export const altsOfCell = (cell) => listOf(cell?.parts).flatMap((part, p) => listOf(part.tiers).flatMap((tier, t) => listOf(tier.alts).map((alt) => ({ alt, part: p, tier: t + 1 }))));

// Whether an alternative of a gear list names the item of a ref: they stand for an id in common.
function names(alt, ref) {
  const ids = listOf(alt?.ref?.itemIds);
  return alt?.ref?.kind !== 'text' && ids.some((id) => ref.itemIds.includes(id));
}

// ctx: the SetupContext. activity: the Activity whose tables are read. ref: the ItemRef of an
// inventory cell.
// → Role | null (D1, D2, D4):
//   { kind: 'gear', slot, cls, category, takes, cells: [CellRef] }
//   { kind: 'special', cls, marks: ['poison'] | [], cells: [CellRef] }
//   slot     the worn slot of the item's equipment row; a two-handed weapon's is weapon
//   cls      the item's own class (weaponFacts().cls of a weapon, gearClass() else), null for none
//   category equipment.json `category` of a weapon, else null
//   takes    what a weapon fires from the ammunition slot (weaponFacts().takes), the kind of an
//            ammunition item (ammoKindOf()), else null
//   marks    'poison' where the wiki's name ends in (p), (p+) or (p++)
//   CellRef  { variantId, list, row, part, tier }: each place of a table of the activity whose
//            alternatives name the item; part is the index of the part in its cell, tier counts
//            from 1 (as select.js counts them); tables in the order of D3, then rows ascending
// A weapon list (weapon, twoHanded) or the list of the item's slot comes first: where one names
// the item the role is gear, and only where none does may a special list make it special.
// null for an item without an equipment row, and for one that no such list of a table names.
export function cellRole(ctx, activity, ref) {
  if (!isObject(ref) || ref.kind === 'text' || !Number.isInteger(ref.displayId) || listOf(ref.itemIds).length === 0) return null;
  const row = ctx.index.equipmentFor(ref.displayId);
  if (!isObject(row) || typeof row.slot !== 'string') return null;

  const tables = tablesOf(activity);
  const placesIn = (lists) => tables.flatMap((variant) => cellsIn(variant, lists).flatMap(({ cell, list }) => {
    const places = new Map();
    for (const { alt, part, tier } of altsOfCell(cell)) {
      if (names(alt, ref)) places.set(`${part}:${tier}`, { variantId: variant.id, list, row: cell.row, part, tier });
    }
    return [...places.values()];
  }));

  const cls = itemClass(row);
  const gear = placesIn(listsOf(row.slot));
  if (gear.length > 0) {
    return { kind: 'gear', slot: row.slot, cls, category: row.slot === 'weapon' ? row.category ?? null : null, takes: takesOfRow(row), cells: gear };
  }
  const special = placesIn([SPECIAL_LIST]);
  if (special.length > 0) return { kind: 'special', cls, marks: POISONED.test(ref.wikiName) ? ['poison'] : [], cells: special };
  return null;
}

// A value with the keys of every object sorted, for a key that does not depend on their order.
function sortedKeys(value) {
  if (Array.isArray(value)) return value.map(sortedKeys);
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortedKeys(value[key])]));
}

// call: a SetupCall. → the form of the call (D31): its JSON without the activity, the variant,
// the summaries and the tabs, keys sorted. A function (kcOf) is left out, as JSON leaves it.
export function callKey(call) {
  const form = Object.fromEntries(Object.entries(isObject(call) ? call : {}).filter(([key]) => !NOT_OF_THE_FORM.includes(key)));
  return JSON.stringify(sortedKeys(form));
}

// The bank walks, per context, then per activity, then per call form and variant.
const WALKS = new WeakMap();
export function selectionOf(ctx, call, variant) {
  if (!WALKS.has(ctx)) WALKS.set(ctx, new WeakMap());
  const ofActivity = WALKS.get(ctx);
  const activity = isObject(call?.activity) ? call.activity : {};
  if (!ofActivity.has(activity)) ofActivity.set(activity, new Map());
  const walks = ofActivity.get(activity);
  const key = `${callKey(call)}\n${variant.id}`;
  if (!walks.has(key)) walks.set(key, selectSlots(ctx, { ...call, variant }, { explain: false }));
  return walks.get(key);
}

// ids: [itemId], with an id as often as a copy of it is in use. stacks: [itemId] of which every
// held copy is in use (a stack the setup wears, wornStack()). → Taken { has(id), count(id),
// add(id) }: the ids in use, as takeOver() asks for them; count() of a stack is Infinity.
export function takenOf(ids = [], { stacks = [] } = {}) {
  const counts = new Map();
  const whole = new Set(listOf(stacks));
  const add = (id) => counts.set(id, (counts.get(id) ?? 0) + 1);
  listOf(ids).forEach(add);
  return { has: (id) => counts.has(id) || whole.has(id), count: (id) => (whole.has(id) ? Infinity : counts.get(id) ?? 0), add };
}

// The categories of a weapon that is a stack where it is held more than once (D25: a thrown
// weapon or chinchompas held more than once is carried as its held stack).
const STACK_CATEGORIES = ['Thrown', 'Chinchompas'];

// ctx: the SetupContext. id: a worn pick of the setup on screen. → whether the setup wears it as
// a stack, which puts every held copy in use (D3): ammunition, whose slot holds the whole stack,
// and a thrown weapon or chinchompas held more than once.
export function wornStack(ctx, id) {
  const row = ctx.index.equipmentFor(id);
  if (!isObject(row)) return false;
  return row.slot === 'ammo' || (row.slot === 'weapon' && STACK_CATEGORIES.includes(row.category) && ctx.ownership.qty(id) > 1);
}

// The item a held copy is drawn as: its own name, shown by its page as a pick is (select.js).
export function heldView(index, id) {
  const page = index.row(id)?.page;
  const shown = (page === undefined ? null : index.displayId(page)) ?? id;
  return { wikiName: index.nameOf(id), kind: 'item', id: shown, image: index.imageOf(shown) };
}

// index: the item index. id: a held copy. → the ItemRef of a cell that holds that copy alone: its
// own name, shown by its page as heldView() shows it. The ref of a switch GearScape adds (D28).
export function heldRef(index, id) {
  const { wikiName, id: displayId } = heldView(index, id);
  return { wikiName, kind: 'item', itemIds: [id], exactIds: [id], displayId, slotOk: true, alsoIds: [] };
}

// ctx: the SetupContext. call: the call of the setup on screen; call.activity gives the tables,
// call.variant is not read. worn: [itemId], the ownedIds of the worn picks of the setup on screen
// ([] in Recommended, and where nothing was picked). carried: [{ ref, ownedId }], its
// Selection.special.
// → RoleBook {
//     roleOf(ref)                          cellRole() of the call's activity
//     selectionOf(variant)                 the Selection of selectSlots(ctx, { ...call, variant },
//                                          { explain: false }), once per context, activity and
//                                          call form (callKey), shared by every book of the form
//     tablesOf(role)                       the naming tables of a role in the order of D3
//     worn, carried                        as given
//     skill                                the SkillRules of the setup (skilling/place.js), null for a
//                                          setup that is fought
//   }
export function createRoleBook(ctx, call, { worn = [], carried = [], skill = null } = {}) {
  const roles = new Map();
  const tables = () => new Map(tablesOf(call?.activity).map((variant) => [variant.id, variant]));
  return {
    worn: [...listOf(worn)],
    carried: [...listOf(carried)],
    skill,
    roleOf(ref) {
      const key = `${lower(ref?.wikiName)}\n${ref?.displayId ?? ''}`;
      if (!roles.has(key)) roles.set(key, cellRole(ctx, call?.activity, ref));
      return roles.get(key);
    },
    selectionOf: (variant) => selectionOf(ctx, call, variant),
    tablesOf(role) {
      const byId = tables();
      return [...new Set(listOf(role?.cells).map((cell) => cell.variantId))].map((id) => byId.get(id)).filter(Boolean);
    },
  };
}

// --- Void with switches (the set alternative plan, D25 and D26, its 5.4) ------------------------

// A wiki inventory has this many slots; what does not fit stands below the grid (inventory.js).
const SLOTS = 28;

// ctx: the SetupContext. call: the call of the setup on screen; call.summaries are the
// VariantSummaries of the activity, in whose order (orderVariants()) the tables are asked.
// cls: a class "Void with switches" carries.
// → the table whose bank walk gives the switch of the class (D25): the first table, in that
// order, on which a "Void with switches" of the class could be built (qualifyingTable() of
// setTabs.js: a gear table of the wiki, whole and not special, of the class, naming Void for it);
// else the first whole table of the class that is not special; null where the activity has none.
export function switchTableOf(ctx, call, cls) {
  const variants = new Map(listOf(call?.activity?.variants).map((variant) => [variant?.id, variant]));
  const whole = orderVariants(listOf(call?.summaries)).map((summary) => variants.get(summary.id)).filter((variant) => variant?.kind === 'table'
    && variant.combatClass === cls && variant.special !== true && isObject(variant.gear?.slots) && !isPartialTable(Object.keys(variant.gear.slots)));
  return whole.find((variant) => qualifyingTable(ctx.conditionIndex, variant, cls)) ?? whole[0] ?? null;
}

// ctx: the SetupContext. call: the call of the switches tab (call.summaries given, as
// switchTableOf() reads them). plan: its SwitchesPlan (switchesPlanOf() of setTabs.js). book: the
// RoleBook of the tab, from what it wears and carries. grid: the wiki's grid the tab draws.
// → [SwitchCell], what GearScape adds to the wiki's grid (D25), per carried class in the order of
// plan.carried (the order of the grid's helm cells), each the weapon, then its ammunition, then its
// shield:
//   { raw: null, kind: 'item', ref: ItemRef of the held copy (heldRef()), qty: 1 | the held stack,
//     noted: false, origin: 'switches',
//     switchOf: { cls, part: 'weapon'|'ammo'|'shield', variantId, variantLabel, ownedId } }
//   weapon  where no cell of the grid is a weapon switch of the class (a gear role of the slot
//           weapon and the class, cellRole()): the weapon of the class's table (switchTableOf())
//           in its bank walk (book.selectionOf()), of the class itself; a weapon of the categories
//           Thrown or Chinchompas held more than once as its held stack
//   ammo    for such a weapon that fires some, the walk's ammunition where it is of that kind, as
//           the held stack
//   shield  for such a weapon of one hand, the walk's shield, where the tab does not wear the same
// Taken, and so never added, is what the tab wears (a stack it wears with every held copy), what it
// carries, every id a cell of the grid names, and an earlier switch, each while every held copy is
// in use; a weapon that is taken leaves its class without a switch (SWITCH_MISSING, buildSetup).
// [] without a known bank. Nothing is ranked here and nothing depends on damage.
export function voidSwitches(ctx, call, plan, book, grid) {
  const { index, ownership } = ctx;
  if (!isObject(plan) || !isObject(book) || ownership.bankKnown !== true) return [];
  const items = [...listOf(grid?.cells), ...listOf(grid?.overflow)].filter((cell) => cell?.kind === 'item' && isObject(cell.ref));
  const worn = listOf(book.worn);
  const named = items.flatMap((cell) => listOf(cell.ref.itemIds));
  const taken = takenOf([...worn, ...listOf(book.carried).map((entry) => entry?.ownedId), ...named], { stacks: worn.filter((id) => wornStack(ctx, id)) });
  const free = (id) => Number.isInteger(id) && ownership.qty(id) > taken.count(id) && !ownership.marked(id) && index.versionClass(id) !== 'broken';
  const isWeaponSwitch = (cell, cls) => {
    const role = book.roleOf(cell.ref);
    return role?.kind === 'gear' && role.slot === 'weapon' && role.cls === cls;
  };
  const cells = [];
  const add = (id, cls, part, variant, stack) => {
    const qty = stack ? ownership.qty(id) - taken.count(id) : 1;
    for (let i = 0; i < qty; i += 1) taken.add(id);
    const switchOf = { cls, part, variantId: variant.id, variantLabel: variant.label, ownedId: id };
    cells.push({ raw: null, kind: 'item', ref: heldRef(index, id), qty, noted: false, origin: 'switches', switchOf });
  };

  for (const cls of listOf(plan.carried)) {
    if (items.some((cell) => isWeaponSwitch(cell, cls))) continue;
    const variant = switchTableOf(ctx, call, cls);
    const slots = variant === null ? {} : book.selectionOf(variant)?.slots ?? {};
    const weapon = slots.weapon?.pick ?? null;
    const weaponRow = weapon === null ? null : index.equipmentFor(weapon.ownedId);
    if (!isObject(weaponRow) || itemClass(weaponRow) !== cls || !free(weapon.ownedId)) continue;
    add(weapon.ownedId, cls, 'weapon', variant, STACK_CATEGORIES.includes(weaponRow.category) && ownership.qty(weapon.ownedId) > 1);

    const takes = weaponFacts(weaponRow).takes;
    const ammo = slots.ammo?.pick ?? null;
    const ammoRow = ammo === null ? null : index.equipmentFor(ammo.ownedId);
    if (takes !== null && isObject(ammoRow) && ammoKindOf(ammoRow) === takes && ammoFits(ammoRow, weaponRow) && free(ammo.ownedId)) {
      add(ammo.ownedId, cls, 'ammo', variant, true);
    }
    const shield = slots.shield?.pick ?? null;
    if (weaponRow.isTwoHanded !== true && shield !== null && !worn.includes(shield.ownedId) && free(shield.ownedId)) add(shield.ownedId, cls, 'shield', variant, false);
  }
  return cells;
}

// added: [SwitchCell], what voidSwitches() adds, in its order. wikiCells: the 28 cells of the
// wiki's grid (null for an empty slot); wikiOverflow: its cells past the 28, in their order.
// worn(cell): the tab wears the cell's item with every held copy, so the cell is dropped (it is on
// the doll). drawnEmpty(cell): bank mode draws the cell empty (nothing of it found, nothing stands
// in). repeated(cell): the key by which cells are copies of one item, null for none.
// consumable(cell): the cell holds a member of a consumable class. Each is asked of a wiki cell
// alone, never of an empty slot.
// → { cells: [cell|null] (28), overflow: [cell], switches: n, pushed: m, switchesOver: k,
//     dropped: [{ where: 'cells'|'overflow', at, raw }] }, by D26:
//   cells     the added switches first, then the wiki's cells in wiki order without the dropped
//             ones, then empty slots up to 28
//   overflow  the wiki cells pushed past the 28, in grid order; then the grid's own overflow
//             without the dropped ones; then the switches that do not fit
//   Where more than 28 remain, wiki cells give up their slots in this order, each step from the
//   last cell up: the wiki's empty slots; the cells drawn empty; the later copies of an item the
//   grid holds more than once (its first copy stays); the cells of consumables. No other wiki cell
//   is ever pushed: where the switches still do not fit, the last of them go below the grid.
//   n counts every switch, m the wiki cells pushed (an empty slot is none), k the switches below.
//   dropped: the place of each dropped cell in the wiki's grid (at from 0) and its raw text.
export function layoutSwitches(added, wikiCells, wikiOverflow, { worn = () => false, drawnEmpty = () => false, repeated = () => null, consumable = () => false } = {}) {
  const switches = listOf(added);
  const dropped = [];
  const kept = [];
  listOf(wikiCells).forEach((cell, at) => {
    if (isObject(cell) && worn(cell)) dropped.push({ where: 'cells', at, raw: cell.raw });
    else kept.push(isObject(cell) ? cell : null);
  });
  const own = [];
  listOf(wikiOverflow).forEach((cell, at) => {
    if (isObject(cell) && worn(cell)) dropped.push({ where: 'overflow', at, raw: cell.raw });
    else if (isObject(cell)) own.push(cell);
  });

  let excess = switches.length + kept.length - SLOTS;
  const out = new Set();
  const lastFirst = [...kept.keys()].reverse();
  const giveUp = (test) => {
    for (const i of lastFirst) {
      if (excess <= 0) return;
      if (!out.has(i) && test(kept[i], i)) {
        out.add(i);
        excess -= 1;
      }
    }
  };
  // Whether a cell is a later copy of its item: an earlier cell of the same key still stands.
  const laterCopy = (cell, i) => {
    const key = repeated(cell);
    return key !== null && key !== undefined && kept.some((other, j) => j < i && !out.has(j) && other !== null && repeated(other) === key);
  };
  giveUp((cell) => cell === null);
  giveUp((cell) => cell !== null && drawnEmpty(cell));
  giveUp((cell, i) => cell !== null && laterCopy(cell, i));
  giveUp((cell) => cell !== null && consumable(cell));

  const over = Math.max(0, excess);
  const fit = switches.length - over;
  const cells = [...switches.slice(0, fit), ...kept.filter((_, i) => !out.has(i))];
  while (cells.length < SLOTS) cells.push(null);
  const pushed = kept.filter((cell, i) => out.has(i) && cell !== null);
  return {
    cells,
    overflow: [...pushed, ...own, ...switches.slice(fit)],
    switches: switches.length,
    pushed: pushed.length,
    switchesOver: over,
    dropped,
  };
}
