// Switches from the bank (the set alternative plan, D1 to D8 and its 5.1): what a gear-switch
// cell of a wiki inventory is for, and what the synced bank can carry in its place where the
// wiki's item is not found.
//
// The role of a cell comes from the activity's own tables, never from the item's data alone: a
// weapon list or the list of the item's slot that names the item makes it a gear switch of that
// slot; else a special-attack list that names it makes it a special-attack weapon; else it has
// no role and nothing stands in for it (a Dramen staff, a Bracelet of slaughter, a teleport). The
// class of a role is the wiki item's own; a table's class decides nothing.
//
// A stand-in is taken only from what the tables that name the item list beside or for it: the
// found alternatives of the naming cells, then the pick of the role's slot in each naming
// table's bank walk (its listed picks before its fills), then the found alternatives of the
// other rows of the same lists. A special-attack cell takes a special-attack weapon of the
// special lists that name it, and none where the wiki's name is poisoned. A stand-in is of the
// wiki item's own class and slot, held, whole, not marked and not taken. Nothing is ranked by
// stats here and nothing depends on damage.
//
// The role book holds the bank walks of the activity's tables for one call form. They are worked
// out once per context, activity and call form, and every book of that form shares them.

import { isPartialTable } from './coverage.js';
import { isCheap, riskOf } from './risk.js';
import { selectSlots } from './select.js';
import { ammoFits, ammoKindOf, gearClass, weaponFacts } from './weapons.js';

// The two lists the weapon is picked from (select.js); a two-handed weapon is of the slot weapon.
const WEAPON_LISTS = ['weapon', 'twoHanded'];
const SPECIAL_LIST = 'special';
// The source of a table of the wiki's general Slayer setup (activity.js).
const GENERIC_SOURCE = 'wikiGeneric';
// A wiki name that ends in a poison mark: "Dragon dagger(p++)" (D4).
const POISONED = /\(p\+{0,2}\)\s*$/i;
// What a weapon fires from the ammunition slot (weaponFacts().takes); a blessing fires nothing.
const FIRED_KINDS = ['arrow', 'bolt', 'boltRack', 'javelin', 'atlatlDart'];
// The call fields a walk does not read, or that name the setup on screen and not its form (D31).
const NOT_OF_THE_FORM = ['activity', 'variant', 'summaries', 'tabs', 'tab'];
// The kinds of a stand-in (Stand.kind): the four of a gear switch, in the order its candidates
// are asked (D3), then the two of a special-attack weapon (D4).
export const STAND_IN_KINDS = Object.freeze(['cell', 'listed', 'row', 'fill', 'special', 'carried']);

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
function tablesOf(activity) {
  const tables = listOf(activity?.variants).filter((variant) => variant?.kind === 'table' && isObject(variant.gear?.slots));
  const rank = (variant) => 2 * Number(isPartialTable(Object.keys(variant.gear.slots))) + Number(variant.source === GENERIC_SOURCE);
  return tables.map((variant, at) => ({ variant, at, rank: rank(variant) })).sort((a, b) => a.rank - b.rank || a.at - b.at).map(({ variant }) => variant);
}

// The cells of some lists of a table, rows ascending, a list before the next at an equal row.
function cellsIn(variant, lists) {
  return lists
    .flatMap((list, order) => listOf(variant.gear.slots[list]).map((cell) => ({ cell, list, order })))
    .sort((a, b) => a.cell.row - b.cell.row || a.order - b.order);
}

// Every alternative of a cell as the wiki writes it, with its place: parts, tiers, alternatives.
const altsOfCell = (cell) => listOf(cell?.parts).flatMap((part, p) => listOf(part.tiers).flatMap((tier, t) => listOf(tier.alts).map((alt) => ({ alt, part: p, tier: t + 1 }))));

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
function selectionOf(ctx, call, variant) {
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
// add(id) }: the ids D3 calls taken, as standIn() reads them; count() of a stack is Infinity.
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
function heldView(index, id) {
  const page = index.row(id)?.page;
  const shown = (page === undefined ? null : index.displayId(page)) ?? id;
  return { wikiName: index.nameOf(id), kind: 'item', id: shown, image: index.imageOf(shown) };
}

// ctx: the SetupContext. call: the call of the setup on screen (its activity gives the tables;
// its variant is not read). role: from cellRole(), or null. taken: { has(id), count?(id) } of the
// ids D3 calls taken (takenOf() builds one); an id is taken while as many of its uses are counted
// as copies are held (ownership.qty), a has() alone counting one. The caller builds it: the
// setup's worn picks; for a gear role the special-attack weapons it carries; every id another
// cell of the grid names; the stands chosen so far.
// weapons: [itemId] the setup wears or the grid's weapon cells hold (found or stood in), for an
// ammunition role (D8). carried: Selection.special of the setup on screen, for the kind carried.
// → Stand | null, by D3 and D4, and D7 under a risk profile whose switch is on:
//   { ownedId, ref: RefView, kind: 'cell'|'listed'|'row'|'fill'|'special'|'carried', variantId,
//     variantLabel, slot, cls, ammo }
//   ref      the held copy, named and shown as a pick is
//   slot     the worn slot of the stand-in; cls its class, which is the role's
//   ammo     where a weapon stand-in fires other ammunition than the wiki's item, some where it
//            fires none, or none where it fires some: { wiki, standIn }, the kinds each fires
//            from the ammunition slot (null for none), for INV_SWITCH_AMMO (D8); null otherwise
// null without a known bank, for no role, for a poisoned special-attack name, and where no
// candidate passes.
export function standIn(ctx, call, role, taken, { weapons = [], carried = [] } = {}) {
  const { index, ownership } = ctx;
  if (!isObject(role) || ownership.bankKnown !== true) return null;
  if (role.kind === 'special' && listOf(role.marks).length > 0) return null;
  const isAmmo = role.kind === 'gear' && role.slot === 'ammo';
  if (isAmmo && !FIRED_KINDS.includes(role.takes)) return null;

  const used = (id) => (typeof taken?.count === 'function' ? taken.count(id) : taken?.has?.(id) === true ? 1 : 0);
  const free = (id) => ownership.qty(id) > used(id);
  const profile = isObject(call?.risk) && call.risk.on === true ? call.risk : null;
  const weaponRows = listOf(weapons).map((id) => index.equipmentFor(id)).filter(isObject);
  const carriedIds = listOf(carried).map((entry) => entry?.ownedId);

  const tables = new Map(tablesOf(call?.activity).map((variant) => [variant.id, variant]));
  const naming = [...new Set(listOf(role.cells).map((cell) => cell.variantId))].map((id) => tables.get(id)).filter(Boolean);

  // Whether a held copy may stand in, as the candidate of a kind (5.1).
  function accepts(id, kind) {
    if (!Number.isInteger(id) || !free(id) || ownership.marked(id) || index.versionClass(id) === 'broken') return false;
    const row = index.equipmentFor(id);
    if (!isObject(row) || itemClass(row) !== role.cls) return false;
    if (role.kind === 'gear' && row.slot !== role.slot) return false;
    if (kind === 'fill' && role.slot === 'weapon' && row.category !== role.category) return false;
    if (isAmmo) {
      const kindOf = ammoKindOf(row);
      if (kindOf !== role.takes || kindOf === 'blessing' || !weaponRows.some((weapon) => ammoFits(row, weapon))) return false;
    }
    return profile === null || isCheap(riskOf(ctx, id), profile.limit);
  }
  // The copy of an alternative that may stand in: of the held copies of its ids that are not
  // taken, the first that passes, in the order ownership.find() prefers them (a marked or a
  // broken copy only after every other, and then none of them).
  function copyOf(alt, kind) {
    if (alt?.ref?.kind === 'text') return null;
    let ids = listOf(alt?.ref?.itemIds).filter(free);
    for (;;) {
      const found = ownership.find({ itemIds: ids });
      if (!found || found.marked || found.cls === 'broken') return null;
      if (accepts(found.ownedId, kind)) return found.ownedId;
      ids = ids.filter((id) => id !== found.ownedId);
    }
  }
  const stand = (ownedId, kind, variant) => {
    const row = index.equipmentFor(ownedId);
    const fires = row.slot === 'weapon' ? weaponFacts(row).takes : null;
    const ammo = role.kind === 'gear' && role.slot === 'weapon' && fires !== role.takes ? { wiki: role.takes, standIn: fires } : null;
    return { ownedId, ref: heldView(index, ownedId), kind, variantId: variant.id, variantLabel: variant.label, slot: row.slot, cls: itemClass(row), ammo };
  };
  // The first alternative of some cells, as written, that gives a copy of the kind. An alternative
  // that names the wiki's item is passed over by itself: nothing of that item is held, or the cell
  // would be found.
  const firstOf = (entries, kind) => {
    for (const { alt, variant } of entries) {
      const id = copyOf(alt, kind);
      if (id !== null) return stand(id, kind, variant);
    }
    return null;
  };
  const namingRows = (variant, list) => new Set(role.cells.filter((cell) => cell.variantId === variant.id && cell.list === list).map((cell) => cell.row));

  if (role.kind === 'special') {
    // D4: per naming table, the naming row of its special list first, then its other rows ascending.
    for (const variant of naming) {
      const own = namingRows(variant, SPECIAL_LIST);
      const cells = cellsIn(variant, [SPECIAL_LIST]).map(({ cell }) => cell);
      for (const cell of [...cells.filter((each) => own.has(each.row)), ...cells.filter((each) => !own.has(each.row))]) {
        for (const { alt } of altsOfCell(cell)) {
          const id = copyOf(alt, 'special');
          if (id !== null) return stand(id, carriedIds.includes(id) ? 'carried' : 'special', variant);
        }
      }
    }
    return null;
  }

  const lists = listsOf(role.slot);
  // (1) cell: the found alternatives of the cells that name the item, as written.
  const seen = new Set();
  const namingCells = role.cells.flatMap((place) => {
    const key = `${place.variantId}\n${place.list}\n${place.row}`;
    const variant = tables.get(place.variantId);
    if (seen.has(key) || !variant) return [];
    seen.add(key);
    const cell = listOf(variant.gear.slots[place.list]).find((each) => each.row === place.row);
    return altsOfCell(cell).map(({ alt }) => ({ alt, variant }));
  });
  const byCell = firstOf(namingCells, 'cell');
  if (byCell) return byCell;

  // (2) listed, then fill: the pick of the role's slot in each naming table's bank walk.
  const picks = naming.map((variant) => ({ variant, pick: selectionOf(ctx, call, variant).slots?.[role.slot]?.pick ?? null })).filter(({ pick }) => pick !== null);
  for (const kind of ['listed', 'fill']) {
    for (const { variant, pick } of picks) {
      if ((kind === 'listed') !== Number.isInteger(pick.wikiRow)) continue;
      if (accepts(pick.ownedId, kind)) return stand(pick.ownedId, kind, variant);
    }
  }

  // (3) row: the found alternatives of the other rows of the same lists, rows ascending.
  const otherRows = naming.flatMap((variant) => cellsIn(variant, lists)
    .filter(({ cell, list }) => !namingRows(variant, list).has(cell.row))
    .flatMap(({ cell }) => altsOfCell(cell).map(({ alt }) => ({ alt, variant }))));
  return firstOf(otherRows, 'row');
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
//     standIn(role, taken, { weapons })    standIn() with the book's call and carried weapons
//     worn, carried                        as given
//   }
export function createRoleBook(ctx, call, { worn = [], carried = [] } = {}) {
  const roles = new Map();
  const tables = () => new Map(tablesOf(call?.activity).map((variant) => [variant.id, variant]));
  return {
    worn: [...listOf(worn)],
    carried: [...listOf(carried)],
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
    standIn: (role, taken, { weapons = [] } = {}) => standIn(ctx, call, role, taken, { weapons, carried }),
  };
}
