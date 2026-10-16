// Switches from the bank (the set alternative plan, D1 to D8 and 5.1): the role of a gear-switch
// cell of a wiki inventory, read from the tables of the activity that name its item, and the
// stand-in the bank gives such a cell where its item is not found. The Abyssal Sire is the page
// of the user's report (the thirteenth golden page); the shapes of pages that are no fixture
// (Tormented Demon, Cerberus, Phantom Muspah, Theatre of Blood's Entry Mode) are synthetic pages
// written here with item names of the slices. Every bank is invented for the test.
import { describe, expect, it, vi } from 'vitest';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { annotateInventory } from '../../../src/shared/setup/inventory.js';
import { isCheap, riskOf, riskProfile } from '../../../src/shared/setup/risk.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import { callKey, cellRole, createRoleBook, standIn, takenOf, wornStack } from '../../../src/shared/setup/switches.js';
import {
  accountWith,
  activity,
  activityEnv,
  callFor,
  contextFor,
  index,
  syntheticPage,
  syntheticTables,
  variantNamed,
  wildernessActivity,
} from './data.js';

// Every walk of the role book goes through selectSlots(); the spy counts them and changes nothing.
vi.mock('../../../src/shared/setup/select.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, selectSlots: vi.fn(actual.selectSlots) };
});

const SIRE = 'Abyssal Sire/Strategies';

const ABYSSAL_WHIP = 4151;
const ACCURSED_SCEPTRE = 27665;
const ANCIENT_SCEPTRE = 27624;
const ANGLERFISH = 13441;
const ARMADYL_CROSSBOW = 11785;
const AVAS_ACCUMULATOR = 10499;
const DRAGON_ARROW = 11212;
const DRAGON_CLAWS = 13652;
const DRAGON_DEFENDER = 12954;
const DRAGON_WARHAMMER = 13576;
const DRAMEN_STAFF = 772;
const ELDRITCH_NIGHTMARE_STAFF = 24425;
const ELYSIAN_SPIRIT_SHIELD = 12817;
const EMBERLIGHT = 29589;
const FIRE_CAPE = 6570;
const LEAF_BLADED_BATTLEAXE = 20727;
const MAGIC_SHORTBOW = 861;
const MASORI_BODY = 27229;
const MYSTIC_ROBE_BOTTOM = 4093;
const MYSTIC_ROBE_TOP = 4091;
const RADAS_BLESSING_4 = 22947;
const RED_DHIDE_CHAPS = 2495;
const RUBY_BOLTS_E = 9242;
const RUNE_CROSSBOW = 9185;
const SHARK = 385;
const SUPER_RESTORE_4 = 3024;
const TOXIC_BLOWPIPE = 12926;
const TRIDENT_OF_THE_SEAS = 11907;

const holding = (held) => accountWith({ bank: held.map(([id, qty = 1]) => ({ id, qty })) });
const ctxOf = (held) => contextFor(holding(held));

// The bank of the regression test: what the plan's task 1 names, and food and restores. The
// user's own bank, with which the project lead reproduced the report, appears nowhere.
const SIRE_BANK = [
  [TOXIC_BLOWPIPE], [TRIDENT_OF_THE_SEAS], [DRAGON_CLAWS], [AVAS_ACCUMULATOR], [ABYSSAL_WHIP], [DRAGON_DEFENDER], [FIRE_CAPE], [DRAMEN_STAFF],
  [ANGLERFISH, 12], [SUPER_RESTORE_4, 10],
];
const without = (held, ...ids) => held.filter(([id]) => !ids.includes(id));

// The setup on screen: the selection of the call's variant, what it wears and what it carries.
function onScreen(ctx, call) {
  const selection = selectSlots(ctx, call, { explain: false });
  const worn = WORN_SLOTS.map((slot) => selection.slots[slot].pick?.ownedId).filter(Number.isInteger);
  return { selection, worn, carried: selection.special };
}

// What stands in for each group of a grid's cells, judged as the plan's 5.1 says
// annotateInventory() judges them: the groups of a weapon role (a gear role of the slot weapon,
// or a special role) first, then the others, each in wiki order. taken holds the setup's worn
// picks (a worn stack with every held copy, wornStack()), the special-attack weapons it carries
// (for a gear role only), every id an item cell of the grid names, and the stands chosen so far.
// A cell whose own item is found has no stand; a found weapon, as a stand-in weapon, is a weapon
// the grid holds for an ammunition role.
// → Map<wikiName, { role, stand }> for the cells whose item is not found and that have a role.
function standsOf(ctx, call, grid) {
  const { worn, carried } = onScreen(ctx, call);
  const book = createRoleBook(ctx, call, { worn, carried });
  const cells = [...grid.cells, ...grid.overflow].filter((cell) => cell?.kind === 'item');
  const named = cells.flatMap((cell) => cell.ref.itemIds);
  const groups = [...new Map(cells.map((cell) => [cell.ref.wikiName.toLowerCase(), cell.ref])).values()];
  const isWeaponRole = (role) => role?.kind === 'special' || role?.slot === 'weapon';
  const weapons = worn.filter((id) => ctx.index.equipmentFor(id)?.slot === 'weapon');
  const stood = [];
  const result = new Map();
  for (const pass of [true, false]) {
    for (const ref of groups) {
      const role = book.roleOf(ref);
      if (isWeaponRole(role) !== pass) continue;
      const found = ctx.ownership.find(ref);
      if (found) {
        if (ctx.index.equipmentFor(found.ownedId)?.slot === 'weapon') weapons.push(found.ownedId);
        continue;
      }
      if (role === null) continue;
      const taken = takenOf([...worn, ...(role.kind === 'gear' ? carried.map((entry) => entry.ownedId) : []), ...named, ...stood], { stacks: worn.filter((id) => wornStack(ctx, id)) });
      const stand = book.standIn(role, taken, { weapons });
      if (stand) {
        stood.push(stand.ownedId);
        if (ctx.index.equipmentFor(stand.ownedId)?.slot === 'weapon') weapons.push(stand.ownedId);
      }
      result.set(ref.wikiName, { role, stand });
    }
  }
  return result;
}

// A stand as the assertions write it: [the item that stands in, its kind, the table it comes from].
const shown = (stand) => (stand ? [index().nameOf(stand.ownedId), stand.kind, stand.variantLabel] : null);
const standsShown = (stands) => Object.fromEntries([...stands].map(([name, { stand }]) => [name, shown(stand)]));

// A page of several gear tables written by hand, with grids that belong to no table (as the
// Sire's one inventory): syntheticTables() of data.js.
const grid = (...names) => `{{Inventory|${names.join('|')}}}`;
// The armour of a whole table of each style, so that a table with it is no part of a setup.
const MELEE_ARMOUR = { head: ['Torva full helm'], body: ['Torva platebody'], legs: ['Torva platelegs'], cape: ['Infernal cape'], feet: ['Primordial boots'], hands: ['Ferocious gloves'] };
const RANGED_ARMOUR = { head: ['Masori mask (f)'], body: ['Masori body (f)'], legs: ['Masori chaps (f)'], cape: ["Dizana's quiver"], feet: ['Avernic treads (max)'], hands: ['Zaryte vambraces'] };
const MAGIC_ARMOUR = { head: ['Ancestral hat'], body: ['Ancestral robe top'], legs: ['Ancestral robe bottom'], cape: ['Imbued god cape'], feet: ['Eternal boots'], hands: ['Tormented bracelet'] };

describe('switches: the Abyssal Sire', () => {
  const sire = () => activity(SIRE);
  const table = (n) => sire().variants.find((variant) => variant.id === `${SIRE}#g${n}`);
  const sireGrid = () => sire().extras[0];

  it("switches: the Sire's cells and their roles", () => {
    const ctx = ctxOf(SIRE_BANK);
    const roleOf = (name) => cellRole(ctx, sire(), sireGrid().cells.find((cell) => cell?.ref?.wikiName === name).ref);

    // The page's one inventory, "Melee and ranged", belongs to no table.
    expect(sireGrid().label).toBe('Inventory recommendations › Melee and ranged');
    expect(sire().variants.every((variant) => variant.inventories.length === 0)).toBe(true);
    // Scorching bow: row 1 of the weapon list of "Recommended" (g0) and of both "Ranged" tables
    // (g2, g7), tables in wiki order (all eight are whole and the wiki's own).
    expect(roleOf('Scorching bow')).toEqual({
      kind: 'gear', slot: 'weapon', cls: 'ranged', category: 'Bow', takes: 'arrow',
      cells: [0, 2, 7].map((n) => ({ variantId: `${SIRE}#g${n}`, list: 'weapon', row: 1, part: 0, tier: 1 })),
    });
    // Blood ancient sceptre: row 5 of the weapon list of the Phase 1 "Magic" (g1), "Blood ancient
    // sceptre (for overheal) / Ancient sceptre".
    expect(roleOf('Blood ancient sceptre')).toEqual({
      kind: 'gear', slot: 'weapon', cls: 'magic', category: 'Staff', takes: null,
      cells: [{ variantId: `${SIRE}#g1`, list: 'weapon', row: 5, part: 0, tier: 1 }],
    });
    // Burning claws: no weapon list names it; row 1 of the special list of "Melee - No defence
    // reduction" (g4) does.
    expect(roleOf('Burning claws')).toEqual({
      kind: 'special', cls: 'melee', marks: [],
      cells: [{ variantId: `${SIRE}#g4`, list: 'special', row: 1, part: 0, tier: 1 }],
    });
    // Ava's assembler: row 2 of the cape list of both "Ranged" tables. Its own class is ranged
    // (gearClass), whatever the class of a table that names it.
    expect(roleOf("Ava's assembler")).toEqual({
      kind: 'gear', slot: 'cape', cls: 'ranged', category: null, takes: null,
      cells: [2, 7].map((n) => ({ variantId: `${SIRE}#g${n}`, list: 'cape', row: 2, part: 0, tier: 1 })),
    });
  });

  it('switches: … Bracelet of slaughter and Dramen staff have no role', () => {
    const ctx = ctxOf(SIRE_BANK);
    const refOf = (name) => sireGrid().cells.find((cell) => cell?.ref?.wikiName === name).ref;

    // Both have an equipment row, so they are gear switches (§10.3); no list of the eight tables
    // names them (hands, weapon, special), and neither does any for the Sailors' amulet (neck),
    // a teleport. No role, no stand-in (D5, D6).
    for (const name of ['Bracelet of slaughter', 'Dramen staff', "Sailors' amulet"]) {
      expect(index().equipmentFor(refOf(name).displayId), name).not.toBeNull();
      expect(cellRole(ctx, sire(), refOf(name)), name).toBeNull();
    }
    // Consumables have no equipment row and no role.
    expect(cellRole(ctx, sire(), refOf('Anglerfish'))).toBeNull();
  });

  it("switches: the Sire's inventory on each of the eight tables", () => {
    const ctx = ctxOf(SIRE_BANK);
    const on = (n) => standsShown(standsOf(ctx, callFor(sire(), table(n)), sireGrid()));
    // The picks the stands read, as the walk of each table makes them with this bank:
    //   g0 Recommended: Toxic blowpipe (a fill: its list names the Scorching bow alone), Fire cape (row 2)
    //   g1 Magic: Trident of the Seas (row 4), the Dragon defender and the Fire cape as fills
    //   g2 Ranged and g7 Ranged: Toxic blowpipe (row 3), Ava's accumulator (a fill)
    //   g3 Melee, g4, g5: Abyssal whip (a fill), Dragon defender, Fire cape
    //   g6 Magic - Tumeken's Shadow: Trident of the Seas (a fill), Dragon defender, Fire cape
    //   g4 and g7 carry the Dragon claws of their special lists; no other table carries anything.
    // Worked out per cell (D3, D4), the naming tables in the order g0, g2, g7 for the bow:
    //   Scorching bow: no other alternative in its cells; the first listed pick of its tables is
    //     g2's Toxic blowpipe, worn on g0, g2 and g7 (one held), and the other rows of the three
    //     weapon lists hold nothing else that is found; g0's fill is a blowpipe and no bow anyway.
    //   Blood ancient sceptre: the Ancient sceptre beside it is not held; g1's listed pick is the
    //     Trident, worn on g1 and g6, and g1's other rows hold nothing else that is found.
    //   Burning claws: g4's special list, row 3 "Dragon claws / Crystal halberd" (rows 1 and 2 hold
    //     nothing found); "carried" where the setup carries the claws (g4, g7), else "special".
    //   Ava's assembler: no table picks from its lists; g2's fill is Ava's accumulator, worn on g2
    //     and g7; the other rows of both cape lists hold nothing found. The Fire cape is melee.
    const blowpipe = ['Toxic blowpipe', 'listed', 'Ranged'];
    const trident = ['Trident of the Seas', 'listed', 'Magic'];
    const claws = (kind) => ['Dragon claws', kind, 'Melee - No defence reduction'];
    const accumulator = ["Ava's accumulator", 'fill', 'Ranged'];
    const expected = {
      0: { 'Scorching bow': null, 'Blood ancient sceptre': trident, 'Burning claws': claws('special'), "Ava's assembler": accumulator },
      1: { 'Scorching bow': blowpipe, 'Blood ancient sceptre': null, 'Burning claws': claws('special'), "Ava's assembler": accumulator },
      2: { 'Scorching bow': null, 'Blood ancient sceptre': trident, 'Burning claws': claws('special'), "Ava's assembler": null },
      3: { 'Scorching bow': blowpipe, 'Blood ancient sceptre': trident, 'Burning claws': claws('special'), "Ava's assembler": accumulator },
      4: { 'Scorching bow': blowpipe, 'Blood ancient sceptre': trident, 'Burning claws': claws('carried'), "Ava's assembler": accumulator },
      5: { 'Scorching bow': blowpipe, 'Blood ancient sceptre': trident, 'Burning claws': claws('special'), "Ava's assembler": accumulator },
      6: { 'Scorching bow': blowpipe, 'Blood ancient sceptre': null, 'Burning claws': claws('special'), "Ava's assembler": accumulator },
      7: { 'Scorching bow': null, 'Blood ancient sceptre': trident, 'Burning claws': claws('carried'), "Ava's assembler": null },
    };
    for (let n = 0; n < 8; n += 1) expect(on(n), table(n).label).toEqual(expected[n]);

    // The Recommended table is classed ranged by its Scorching bow and wears a Fire cape: the
    // cape never stands in for the Ava's assembler, which is ranged.
    expect(table(0).combatClass).toBe('ranged');
    expect(onScreen(ctx, callFor(sire(), table(0))).worn).toContain(FIRE_CAPE);
    // Each stand is the id of a held copy, of the wiki item's class and slot.
    const stands = standsOf(ctx, callFor(sire(), table(5)), sireGrid());
    expect(stands.get('Scorching bow').stand).toMatchObject({ ownedId: TOXIC_BLOWPIPE, kind: 'listed', variantId: `${SIRE}#g2`, slot: 'weapon', cls: 'ranged' });
    expect(stands.get('Scorching bow').stand.ref).toEqual({ wikiName: 'Toxic blowpipe', kind: 'item', id: TOXIC_BLOWPIPE, image: index().imageOf(TOXIC_BLOWPIPE) });
    expect(stands.get('Blood ancient sceptre').stand).toMatchObject({ ownedId: TRIDENT_OF_THE_SEAS, slot: 'weapon', cls: 'magic' });
    expect(stands.get('Burning claws').stand).toMatchObject({ ownedId: DRAGON_CLAWS, kind: 'special', variantId: `${SIRE}#g4`, cls: 'melee' });
    expect(stands.get("Ava's assembler").stand).toMatchObject({ ownedId: AVAS_ACCUMULATOR, slot: 'cape', cls: 'ranged' });
  });

  it('switches: annotateInventory draws the stands standsOf works out, on each of the eight tables', () => {
    // Task 2: the inventory judges a grid as this file's standsOf() does, so the stands of the
    // test above are what the page's one inventory draws below each setup.
    for (const held of [SIRE_BANK, [...SIRE_BANK, [ANCIENT_SCEPTRE]], without(SIRE_BANK, DRAGON_CLAWS)]) {
      const ctx = ctxOf(held);
      for (let n = 0; n < 8; n += 1) {
        const call = callFor(sire(), table(n));
        const { worn, carried } = onScreen(ctx, call);
        const result = annotateInventory(sireGrid(), ctx, { ...call, variant: null }, { mode: 'bank', special: [], carried, roles: createRoleBook(ctx, call, { worn, carried }) });
        const stands = standsOf(ctx, call, sireGrid());
        const drawn = Object.fromEntries(result.cells.filter((cell) => cell?.ref && stands.has(cell.ref.wikiName))
          .map((cell) => [cell.ref.wikiName, cell.standIn === null ? null : [index().nameOf(cell.standIn.ownedId), cell.standIn.kind, cell.standIn.variantId]]));
        const expected = Object.fromEntries([...stands].map(([name, { stand }]) => [name, stand === null ? null : [index().nameOf(stand.ownedId), stand.kind, stand.variantId]]));
        // Not vacuous: the four switch cells with a role, whatever the bank.
        expect(Object.keys(expected).sort(), table(n).label).toEqual(["Ava's assembler", 'Blood ancient sceptre', 'Burning claws', 'Scorching bow']);
        expect(drawn, table(n).label).toEqual(expected);
      }
    }
  });

  it('switches: … with an Ancient sceptre held too, Blood ancient sceptre takes the Ancient sceptre, kind cell', () => {
    const ctx = ctxOf([...SIRE_BANK, [ANCIENT_SCEPTRE]]);

    // The wiki's own neighbour in the cell "Blood ancient sceptre / Ancient sceptre" comes before
    // the table's pick, the Trident (row 4), on every table: no table wears the sceptre (g1 wears
    // the Trident of row 4, g6 the Trident as its fill).
    for (let n = 0; n < 8; n += 1) {
      expect(shown(standsOf(ctx, callFor(sire(), table(n)), sireGrid()).get('Blood ancient sceptre').stand), table(n).label).toEqual(['Ancient sceptre', 'cell', 'Magic']);
    }
  });

  it("switches: … on Magic - Tumeken's Shadow Burning claws never takes the carried Accursed sceptre or Eldritch Nightmare staff", () => {
    const ctx = ctxOf([...without(SIRE_BANK, DRAGON_CLAWS), [ACCURSED_SCEPTRE], [ELDRITCH_NIGHTMARE_STAFF]]);
    const call = callFor(sire(), table(6));

    // The setup carries a staff of its own special list, which is magic and not on the lists of
    // the table that names the claws.
    expect(onScreen(ctx, call).carried.map((entry) => entry.ownedId).some((id) => [ACCURSED_SCEPTRE, ELDRITCH_NIGHTMARE_STAFF].includes(id))).toBe(true);
    expect(standsOf(ctx, call, sireGrid()).get('Burning claws').stand).toBeNull();
  });

  it('switches: a special-attack cell takes the weapon the setup carries where the naming list holds it, with the kind carried', () => {
    const ctx = ctxOf(SIRE_BANK);

    // g4 and g7 carry the Dragon claws; the claws stand in for the Burning claws as the weapon
    // already carried (no line of its own in task 2), named by g4's list.
    for (const n of [4, 7]) {
      const call = callFor(sire(), table(n));
      expect(onScreen(ctx, call).carried.map((entry) => entry.ownedId)).toEqual([DRAGON_CLAWS]);
      expect(standsOf(ctx, call, sireGrid()).get('Burning claws').stand).toMatchObject({ ownedId: DRAGON_CLAWS, kind: 'carried', variantId: `${SIRE}#g4` });
    }
    // Elsewhere the claws are carried by no setup: the kind is special.
    expect(standsOf(ctx, callFor(sire(), table(5)), sireGrid()).get('Burning claws').stand.kind).toBe('special');
  });

  it('switches: the role book walks each table once for one call form, and twice for two forms that differ in taskCtx', () => {
    const ctx = ctxOf(SIRE_BANK);
    const tables = sire().variants;
    const call = (variant, onTask) => callFor(sire(), variant, { onTask, taskName: onTask ? 'Abyssal Sire' : null });
    vi.mocked(selectSlots).mockClear();

    // Two books of one call form (two setups on screen) share the walks; each table is walked once.
    const first = createRoleBook(ctx, call(table(5), false));
    const second = createRoleBook(ctx, { ...call(table(2), false), summaries: [], tabs: [], tab: null });
    for (const book of [first, second, first]) for (const variant of tables) book.selectionOf(variant);
    expect(selectSlots).toHaveBeenCalledTimes(tables.length);
    expect(second.selectionOf(table(1))).toBe(first.selectionOf(table(1)));

    // On task the walks are others: each table once more.
    const onTask = createRoleBook(ctx, call(table(5), true));
    for (const variant of tables) onTask.selectionOf(variant);
    expect(selectSlots).toHaveBeenCalledTimes(2 * tables.length);
    expect(onTask.selectionOf(table(1))).not.toBe(first.selectionOf(table(1)));
    // The walks are those of selectSlots() for the variant, without explanations.
    expect(first.selectionOf(table(3))).toEqual(selectSlots(ctx, call(table(3), false), { explain: false }));

    // Another context walks again: the memo hangs on the context.
    vi.mocked(selectSlots).mockClear();
    createRoleBook(ctxOf(SIRE_BANK), call(table(5), false)).selectionOf(table(1));
    expect(selectSlots).toHaveBeenCalledTimes(1);
  });

  it('switches: callKey leaves out the activity, the variant, the summaries and the tabs, and sorts the keys', () => {
    const base = callFor(sire(), table(5));
    expect(callKey({ ...base, variant: table(1), summaries: [{ id: 'x' }], tabs: ['t'], tab: 't' })).toBe(callKey(base));
    expect(callKey({ b: 1, a: { d: 2, c: 3 } })).toBe(callKey({ a: { c: 3, d: 2 }, b: 1 }));
    expect(callKey({ ...base, taskCtx: { ...base.taskCtx, onTask: true } })).not.toBe(callKey(base));
    // kcOf is a function, which JSON leaves out.
    expect(callKey(base)).not.toMatch(/kcOf/);
  });

  it('switches: tablesOf gives the naming tables in table order', () => {
    const ctx = ctxOf(SIRE_BANK);
    const book = createRoleBook(ctx, callFor(sire(), table(5)));
    const bow = book.roleOf(sireGrid().cells.find((cell) => cell?.ref?.wikiName === 'Scorching bow').ref);
    expect(book.tablesOf(bow).map((variant) => variant.id)).toEqual([0, 2, 7].map((n) => `${SIRE}#g${n}`));
    expect(book.tablesOf(null)).toEqual([]);
  });

  it('switches: nothing stands in while the bank is not known', () => {
    const ctx = contextFor(accountWith({ inventory: SIRE_BANK.map(([id, qty = 1]) => ({ id, qty })) }));
    const call = callFor(sire(), table(5));
    const role = cellRole(ctx, sire(), sireGrid().cells.find((cell) => cell?.ref?.wikiName === 'Scorching bow').ref);

    expect(ctx.ownership.bankKnown).toBe(false);
    expect(standIn(ctx, call, role, takenOf([]))).toBeNull();
    expect(standIn(ctx, call, null, takenOf([]))).toBeNull();
  });
});

describe('switches: roles on synthetic pages', () => {
  it('switches: an item no table names has no role', () => {
    // A page of a magic and a melee table with a utility grid: the Book of the Dead (magic by
    // its bonuses), the Dramen staff (a weapon-slot item) and the Bracelet of slaughter (hands).
    const page = syntheticTables([
      { label: 'Magic', slots: { ...MAGIC_ARMOUR, weapon: ["Tumeken's shadow", 'Trident of the Seas'], shield: ["Elidinis' ward (f)"] } },
      { label: 'Melee', slots: { ...MELEE_ARMOUR, weapon: ['Abyssal whip'], shield: ['Dragon defender'] } },
    ], [grid('Book of the Dead', 'Dramen staff', 'Bracelet of slaughter', 'Abyssal whip')]);
    const ctx = ctxOf([[SHARK]]);
    const roleOf = (name) => cellRole(ctx, page, page.extras[0].cells.find((cell) => cell?.ref?.wikiName === name).ref);

    for (const name of ['Book of the Dead', 'Dramen staff', 'Bracelet of slaughter']) expect(roleOf(name), name).toBeNull();
    // Not vacuous: the whip, which the Melee table lists, has its role.
    expect(roleOf('Abyssal whip')).toMatchObject({ kind: 'gear', slot: 'weapon', cls: 'melee', cells: [{ variantId: 'Synthetic#g1', list: 'weapon', row: 1, part: 0, tier: 1 }] });
  });

  it('switches: a weapon list goes before a special list, and a poisoned name is marked', () => {
    const page = syntheticTables([
      { label: 'Ranged', slots: { ...RANGED_ARMOUR, weapon: ['Twisted bow', 'Toxic blowpipe'], special: ['Toxic blowpipe'] } },
      { label: 'Entry Mode', slots: { ...MELEE_ARMOUR, weapon: ['Scythe of Vitur'], special: ['Dragon dagger(p++)'] } },
    ], [grid('Toxic blowpipe', 'Dragon dagger(p++)')]);
    const ctx = ctxOf([[SHARK]]);
    const roleOf = (name) => cellRole(ctx, page, page.extras[0].cells.find((cell) => cell?.ref?.wikiName === name).ref);

    expect(roleOf('Toxic blowpipe')).toEqual({
      kind: 'gear', slot: 'weapon', cls: 'ranged', category: 'Thrown', takes: null,
      cells: [{ variantId: 'Synthetic#g0', list: 'weapon', row: 2, part: 0, tier: 1 }],
    });
    expect(roleOf('Dragon dagger(p++)')).toEqual({
      kind: 'special', cls: 'melee', marks: ['poison'],
      cells: [{ variantId: 'Synthetic#g1', list: 'special', row: 1, part: 0, tier: 1 }],
    });
  });

  it('switches: the naming tables stand whole before partial, the wiki own before the general setup, then in wiki order', () => {
    // A strategy page with a partial table (a weapon list alone) before a whole one, and the
    // wiki's general Slayer setup with a whole table; all three name the whip, the whole table of
    // the strategy page in a cell of two parts ("Abyssal tentacle + Abyssal whip", row 2).
    const tablesOn = (title, tables) => ({
      ...syntheticPage({}),
      title,
      variants: tables.map(({ label, slots }, i) => ({ ...syntheticPage(slots, { tabLabel: label }).variants[0], id: `${title}#g${i}`, page: title, order: i })),
    });
    const strategy = tablesOn('Synthetic', [
      { label: 'Room', slots: { weapon: ['Abyssal whip'] } },
      { label: 'Melee', slots: { ...MELEE_ARMOUR, weapon: ['Dragon scimitar', 'Abyssal tentacle + Abyssal whip'] } },
    ]);
    const generic = tablesOn('Slayer training', [{ label: 'General', slots: { ...MELEE_ARMOUR, weapon: ['Abyssal whip'] } }]);
    generic.extras = [];
    strategy.extras = [];
    const anActivity = buildActivity({
      id: 'boss:synthetic', kind: 'boss', title: 'Synthetic', monsters: [], slayer: null,
      pages: [{ page: strategy, role: 'strategy' }, { page: generic, role: 'generic' }],
    }, activityEnv());
    const whip = { ...anActivity.variants[1].gear.slots.weapon[1].parts[1].tiers[0].alts[0].ref };

    expect(cellRole(ctxOf([[SHARK]]), anActivity, whip).cells).toEqual([
      { variantId: 'Synthetic#g1', list: 'weapon', row: 2, part: 1, tier: 1 },
      { variantId: 'Slayer training#g0', list: 'weapon', row: 1, part: 0, tier: 1 },
      { variantId: 'Synthetic#g0', list: 'weapon', row: 1, part: 0, tier: 1 },
    ]);
  });
});

describe('switches: stand-ins on synthetic pages', () => {
  it("switches: a stand-in is of the wiki item's own class", () => {
    // Modelled on Cerberus: the Melee table's shield1 is the Spectral spirit shield ("Only when
    // summoned spirits are attacking"), and the Ranged inventory carries it.
    const cerberus = (shields) => syntheticTables([
      { label: 'Melee', slots: { ...MELEE_ARMOUR, weapon: ['Abyssal whip'], shield: shields } },
      { label: 'Ranged', slots: { ...RANGED_ARMOUR, weapon: ['Toxic blowpipe'] } },
    ], [grid('Spectral spirit shield', 'Shark')]);
    const standOf = (page, held) => standsOf(ctxOf(held), callFor(page, page.variants[1]), page.extras[0]).get('Spectral spirit shield').stand;

    // The Melee table picks the Dragon defender (row 2), which is melee; the Spectral spirit shield
    // has no class (no offensive bonus), so the defender never stands in.
    const plain = cerberus(['Spectral spirit shield', 'Dragon defender']);
    expect(onScreen(ctxOf([[ABYSSAL_WHIP], [DRAGON_DEFENDER], [TOXIC_BLOWPIPE]]), callFor(plain, plain.variants[0])).worn).toContain(DRAGON_DEFENDER);
    expect(standOf(plain, [[ABYSSAL_WHIP], [DRAGON_DEFENDER], [TOXIC_BLOWPIPE]])).toBeNull();
    // Where the Melee list holds an Elysian spirit shield (no class either), the table picks it
    // (row 2) and it stands in.
    const elysian = cerberus(['Spectral spirit shield', 'Elysian spirit shield', 'Dragon defender']);
    expect(shown(standOf(elysian, [[ABYSSAL_WHIP], [DRAGON_DEFENDER], [ELYSIAN_SPIRIT_SHIELD], [TOXIC_BLOWPIPE]]))).toEqual(['Elysian spirit shield', 'listed', 'Melee']);
  });

  it('switches: only the tables that name the item are asked', () => {
    // Modelled on Tormented Demon: a whole "Melee switch" table with Emberlight comes first; the
    // partial "Shield down (Crush)" table names Dharok's greataxe, a punish weapon.
    const page = syntheticTables([
      { label: 'Melee switch', slots: { ...MELEE_ARMOUR, weapon: ['Emberlight'] } },
      { label: 'Shield down (Crush)', slots: { weapon: ["Dharok's greataxe"] } },
      { label: 'Ranged', slots: { ...RANGED_ARMOUR, weapon: ['Toxic blowpipe'] } },
    ], [grid("Dharok's greataxe", 'Shark')]);
    const stands = (held) => standsOf(ctxOf(held), callFor(page, page.variants[2]), page.extras[0]).get("Dharok's greataxe");

    // With Emberlight and a whip the partial table's walk fills its weapon with the Abyssal whip
    // (category Whip), not an Axe like the greataxe: no stand-in, and Emberlight, the whole
    // table's pick, is never asked.
    const whip = stands([[EMBERLIGHT], [ABYSSAL_WHIP], [TOXIC_BLOWPIPE]]);
    expect(whip.role.cells.map((cell) => cell.variantId)).toEqual(['Synthetic#g1']);
    expect(onScreen(ctxOf([[EMBERLIGHT], [ABYSSAL_WHIP]]), callFor(page, page.variants[1])).selection.slots.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: null });
    expect(whip.stand).toBeNull();
    // With a Leaf-bladed battleaxe instead the fill is an Axe, and it stands in.
    expect(shown(stands([[EMBERLIGHT], [LEAF_BLADED_BATTLEAXE], [TOXIC_BLOWPIPE]]).stand)).toEqual(['Leaf-bladed battleaxe', 'fill', 'Shield down (Crush)']);
  });

  // Modelled on Phantom Muspah's "Magic & Ranged": the grid carries the Twisted bow, the Zaryte
  // crossbow and Ruby dragon bolts (e); the Ranged table lists the Armadyl and the Rune crossbow
  // at weapon4 and weapon5, and the setup on screen is the Magic table.
  const muspah = (gridNames = ['Twisted bow', 'Zaryte crossbow', 'Ruby dragon bolts (e)', 'Shark']) => syntheticTables([
    { label: 'Magic', slots: { ...MAGIC_ARMOUR, weapon: ["Tumeken's shadow", 'Trident of the Seas'] } },
    {
      label: 'Ranged',
      slots: { ...RANGED_ARMOUR, weapon: ['Twisted bow', 'Zaryte crossbow', 'Toxic blowpipe', 'Armadyl crossbow', 'Rune crossbow'], ammo: ['Ruby dragon bolts (e)', 'Ruby bolts (e)', 'Dragon arrow'] },
    },
  ], [grid(...gridNames)]);
  const muspahStands = (held, gridNames) => {
    const page = muspah(gridNames);
    return standsOf(ctxOf(held), callFor(page, page.variants[0]), page.extras[0]);
  };

  it('switches: a second cell of one style takes another row', () => {
    const stands = muspahStands([[TRIDENT_OF_THE_SEAS], [TOXIC_BLOWPIPE], [ARMADYL_CROSSBOW], [RUNE_CROSSBOW], [RUBY_BOLTS_E, 200]]);

    // The Ranged table picks the blowpipe (row 3): it stands in for the Twisted bow. The Zaryte
    // crossbow then finds the blowpipe taken by the cell before it, and takes the first found
    // alternative of the other rows: the Armadyl crossbow (row 4).
    expect(shown(stands.get('Twisted bow').stand)).toEqual(['Toxic blowpipe', 'listed', 'Ranged']);
    expect(shown(stands.get('Zaryte crossbow').stand)).toEqual(['Armadyl crossbow', 'row', 'Ranged']);
  });

  it("switches: arrows and Rada's blessing never stand in for Ruby dragon bolts (e)", () => {
    const crossbows = [[TRIDENT_OF_THE_SEAS], [TOXIC_BLOWPIPE], [ARMADYL_CROSSBOW], [DRAGON_ARROW, 200], [RADAS_BLESSING_4]];

    // Dragon arrows (an arrow) and Rada's blessing 4 (a blessing, of no class) are held; the grid
    // holds a crossbow (the Armadyl, standing in for the Zaryte): no bolt is held, none stands in.
    expect(muspahStands(crossbows).get('Ruby dragon bolts (e)').stand).toBeNull();
    // With Ruby bolts (e) held the bolts stand in (row 2 of the Ranged ammunition list), fired by
    // the Armadyl crossbow the grid now holds.
    const bolts = muspahStands([...crossbows, [RUBY_BOLTS_E, 200]]).get('Ruby dragon bolts (e)').stand;
    expect(shown(bolts)).toEqual(['Ruby bolts (e)', 'row', 'Ranged']);
    expect(bolts).toMatchObject({ slot: 'ammo', cls: 'ranged' });

    // Not even with a bow on screen that fires the arrows: the setup "Bow" wears the Magic
    // shortbow, and the Dragon arrows of row 3 of the Ranged list would fit it, but they are no
    // bolt.
    const page = syntheticTables([
      { label: 'Bow', slots: { ...RANGED_ARMOUR, weapon: ['Magic shortbow'] } },
      { label: 'Ranged', slots: { ...RANGED_ARMOUR, weapon: ['Zaryte crossbow', 'Armadyl crossbow'], ammo: ['Ruby dragon bolts (e)', 'Ruby bolts (e)', 'Dragon arrow'] } },
    ], [grid('Zaryte crossbow', 'Ruby dragon bolts (e)', 'Shark')]);
    const ctx = ctxOf([[MAGIC_SHORTBOW], [ARMADYL_CROSSBOW], [DRAGON_ARROW, 200], [RADAS_BLESSING_4]]);
    const onBow = standsOf(ctx, callFor(page, page.variants[0]), page.extras[0]);
    expect(onScreen(ctx, callFor(page, page.variants[0])).worn).toContain(MAGIC_SHORTBOW);
    expect(shown(onBow.get('Zaryte crossbow').stand)).toEqual(['Armadyl crossbow', 'listed', 'Ranged']);
    expect(onBow.get('Ruby dragon bolts (e)').stand).toBeNull();
  });

  it('switches: a bolt stands in only with a crossbow worn or in the grid', () => {
    // No crossbow held: the grid's Zaryte crossbow stays empty, the Twisted bow takes the
    // blowpipe, the setup wears the Trident; nothing fires bolts.
    const none = muspahStands([[TRIDENT_OF_THE_SEAS], [TOXIC_BLOWPIPE], [RUBY_BOLTS_E, 200]]);
    expect(none.get('Zaryte crossbow').stand).toBeNull();
    expect(none.get('Ruby dragon bolts (e)').stand).toBeNull();
    // A Rune crossbow found in the grid itself fires them. The Ranged table then wears that
    // crossbow (row 5) with the Ruby bolts (e) (row 2): the bolts are its listed pick.
    const found = muspahStands([[TRIDENT_OF_THE_SEAS], [RUNE_CROSSBOW], [RUBY_BOLTS_E, 200]], ['Rune crossbow', 'Ruby dragon bolts (e)', 'Shark']);
    expect(shown(found.get('Ruby dragon bolts (e)').stand)).toEqual(['Ruby bolts (e)', 'listed', 'Ranged']);
  });

  it('switches: two ranged cells take two items, and a held pair counts twice', () => {
    // The Ranged list of the page names the blowpipe; with one held the Twisted bow takes it and
    // the Zaryte crossbow finds it taken (no crossbow is held); with two held each takes one.
    const one = muspahStands([[TRIDENT_OF_THE_SEAS], [TOXIC_BLOWPIPE]]);
    expect(shown(one.get('Twisted bow').stand)).toEqual(['Toxic blowpipe', 'listed', 'Ranged']);
    expect(one.get('Zaryte crossbow').stand).toBeNull();
    const pair = muspahStands([[TRIDENT_OF_THE_SEAS], [TOXIC_BLOWPIPE, 2]]);
    expect(shown(pair.get('Twisted bow').stand)).toEqual(['Toxic blowpipe', 'listed', 'Ranged']);
    expect(shown(pair.get('Zaryte crossbow').stand)).toEqual(['Toxic blowpipe', 'listed', 'Ranged']);
  });

  it('switches: Rune crossbow for Scorching bow carries the warning facts of bolts and arrows', () => {
    const page = syntheticTables([
      { label: 'Melee', slots: { ...MELEE_ARMOUR, weapon: ['Abyssal whip'] } },
      { label: 'Ranged', slots: { ...RANGED_ARMOUR, weapon: ['Scorching bow', 'Rune crossbow'] } },
    ], [grid('Scorching bow', 'Shark')]);
    const stand = standsOf(ctxOf([[ABYSSAL_WHIP], [RUNE_CROSSBOW]]), callFor(page, page.variants[0]), page.extras[0]).get('Scorching bow').stand;

    // The bow fires arrows, the crossbow bolts (D8, INV_SWITCH_AMMO in task 2).
    expect(shown(stand)).toEqual(['Rune crossbow', 'listed', 'Ranged']);
    expect(stand.ammo).toEqual({ wiki: 'arrow', standIn: 'bolt' });
  });

  it('switches: … a blowpipe for a Twisted bow takes no ammunition in the slot', () => {
    const stand = muspahStands([[TRIDENT_OF_THE_SEAS], [TOXIC_BLOWPIPE]]).get('Twisted bow').stand;
    expect(stand.ammo).toEqual({ wiki: 'arrow', standIn: null });
    // The Armadyl crossbow for the Zaryte crossbow fires what it fires: no facts.
    expect(muspahStands([[TRIDENT_OF_THE_SEAS], [TOXIC_BLOWPIPE], [ARMADYL_CROSSBOW]]).get('Zaryte crossbow').stand.ammo).toBeNull();
  });

  it('switches: Dragon dagger(p++) gets no stand-in', () => {
    // Modelled on Theatre of Blood's Entry Mode: its special list holds the poisoned dagger (and
    // here the claws below it); another table's special list holds the claws as well.
    const page = syntheticTables([
      { label: 'Entry Mode', slots: { ...MELEE_ARMOUR, weapon: ['Scythe of Vitur'], special: ['Dragon dagger(p++)', 'Dragon claws'] } },
      { label: 'Melee', slots: { ...MELEE_ARMOUR, weapon: ['Abyssal whip'], special: ['Voidwaker', 'Dragon claws'] } },
    ], [grid('Dragon dagger(p++)', 'Voidwaker', 'Shark')]);
    const stands = standsOf(ctxOf([[ABYSSAL_WHIP], [DRAGON_CLAWS, 2]]), callFor(page, page.variants[1]), page.extras[0]);

    // The poison is a property no other item has: the cell stays empty.
    expect(stands.get('Dragon dagger(p++)').role.marks).toEqual(['poison']);
    expect(stands.get('Dragon dagger(p++)').stand).toBeNull();
    // Not vacuous: the Voidwaker cell takes the claws its naming list holds.
    expect(shown(stands.get('Voidwaker').stand)).toEqual(['Dragon claws', 'carried', 'Melee']);
  });

  it('switches: a stand-in is never worn, carried (for a gear role) or named by another cell', () => {
    // A Ranged table that carries the Dragon claws; a Melee table whose weapon list names the
    // tentacle and the claws (row 2) and whose special list names the Voidwaker and the claws.
    const page = (gridNames) => syntheticTables([
      { label: 'Melee', slots: { ...MELEE_ARMOUR, weapon: ['Abyssal tentacle', 'Dragon claws'], special: ['Voidwaker', 'Dragon claws'] } },
      { label: 'Ranged', slots: { ...RANGED_ARMOUR, weapon: ['Toxic blowpipe'], special: ['Dragon claws'] } },
    ], [grid(...gridNames)]);
    const stands = (gridNames, held) => {
      const built = page(gridNames);
      return standsOf(ctxOf(held), callFor(built, built.variants[1]), built.extras[0]);
    };
    const held = [[TOXIC_BLOWPIPE], [DRAGON_CLAWS], [SHARK]];

    // Carried by the setup on screen: no gear role takes the claws (the tentacle cell, whose
    // naming table picks them), while a special role does (the Voidwaker cell).
    const carried = stands(['Abyssal tentacle', 'Voidwaker'], held);
    expect(carried.get('Abyssal tentacle').stand).toBeNull();
    expect(shown(carried.get('Voidwaker').stand)).toEqual(['Dragon claws', 'carried', 'Melee']);
    // Named by another cell of the grid: the claws' own cell is found, and the tentacle cell does
    // not take them from it, even with a second copy held.
    expect(stands(['Abyssal tentacle', 'Dragon claws'], [[TOXIC_BLOWPIPE], [DRAGON_CLAWS, 2]]).get('Abyssal tentacle').stand).toBeNull();
    // Worn: the setup on screen wears the blowpipe, which the Melee table never lists anyway; on
    // the Melee setup the claws are what the tentacle cell's own table would wear.
    const built = page(['Abyssal tentacle']);
    const melee = standsOf(ctxOf([[DRAGON_CLAWS]]), callFor(built, built.variants[0]), built.extras[0]);
    expect(onScreen(ctxOf([[DRAGON_CLAWS]]), callFor(built, built.variants[0])).worn).toContain(DRAGON_CLAWS);
    expect(melee.get('Abyssal tentacle').stand).toBeNull();
    // Free, the claws stand in for the tentacle: of two held, the setup carries one.
    expect(shown(stands(['Abyssal tentacle'], [[TOXIC_BLOWPIPE], [DRAGON_CLAWS, 2]]).get('Abyssal tentacle').stand)).toEqual(['Dragon claws', 'listed', 'Melee']);
  });
});

describe('switches: a stack the setup wears', () => {
  const RUNE_DART = 811;
  const DIAMOND_BOLTS_E = 9243;

  it('switches: a stack the setup wears is taken whole', () => {
    // Ammunition is worn as its whole stack, and so is a thrown weapon held more than once (D25):
    // every held copy is in use. A blowpipe held once and a whip held twice are pieces.
    const ctx = ctxOf([[RUBY_BOLTS_E, 200], [RUNE_DART, 2000], [TOXIC_BLOWPIPE], [ABYSSAL_WHIP, 2]]);
    expect([RUBY_BOLTS_E, RUNE_DART, TOXIC_BLOWPIPE, ABYSSAL_WHIP].map((id) => wornStack(ctx, id))).toEqual([true, true, false, false]);
    const taken = takenOf([ABYSSAL_WHIP], { stacks: [RUBY_BOLTS_E] });
    expect([taken.has(RUBY_BOLTS_E), taken.count(RUBY_BOLTS_E), taken.count(ABYSSAL_WHIP), taken.count(TOXIC_BLOWPIPE)]).toEqual([true, Infinity, 1, 0]);
  });

  it("switches: Vorkath's Diamond dragon bolts (e) take the Diamond bolts (e) beside the worn Ruby bolts (e), never the worn stack", () => {
    // The Ranged table's ammo rows: 1 "Ruby dragon bolts (e) + Diamond dragon bolts (e)", 2 "Ruby
    // bolts (e) + Diamond bolts (e)". Its own inventory packs Diamond dragon bolts (e), part 2 of
    // row 1. With a Rune crossbow (weapon row 5) the setup wears the Ruby bolts (e) of row 2, the
    // whole stack.
    const vorkath = activity('Vorkath/Strategies');
    const ranged = variantNamed(vorkath, 'Ranged');
    const call = callFor(vorkath, ranged);
    const both = ctxOf([[RUNE_CROSSBOW], [RUBY_BOLTS_E, 500], [DIAMOND_BOLTS_E, 500], [SHARK, 10]]);
    expect(onScreen(both, call).worn).toEqual(expect.arrayContaining([RUNE_CROSSBOW, RUBY_BOLTS_E]));
    // The naming cell holds nothing found; the table's pick is the worn stack; the other row's
    // alternatives give the Diamond bolts (e).
    expect(shown(standsOf(both, call, ranged.inventories[0]).get('Diamond dragon bolts (e)').stand)).toEqual(['Diamond bolts (e)', 'row', 'Ranged']);
    // Without them the cell stays empty: 500 Ruby bolts (e) are held, and all are worn.
    const ruby = ctxOf([[RUNE_CROSSBOW], [RUBY_BOLTS_E, 500], [SHARK, 10]]);
    expect(standsOf(ruby, call, ranged.inventories[0]).get('Diamond dragon bolts (e)').stand).toBeNull();
  });
});

describe('switches: the fixtures', () => {
  it("switches: Vorkath's godsword cell takes the Melee table's list, never the carried crossbow", () => {
    const vorkath = activity('Vorkath/Strategies');
    const ranged = variantNamed(vorkath, 'Ranged');
    const example = vorkath.variants.find((variant) => variant.kind === 'example');
    const ctx = ctxOf([[TOXIC_BLOWPIPE], [ARMADYL_CROSSBOW, 2], [DRAGON_WARHAMMER], [SHARK, 10]]);
    const call = callFor(vorkath, ranged);

    // The example "Ranged (blowpipe)" carries the Bandos godsword ("Melee gear for 2 special
    // attacks"), named by row 3 of the Melee table's special list, "Elder maul / Bandos godsword /
    // Crimson kisten". The Ranged setup is written for a crossbow ("Ranged (crossbow)"): it wears
    // an Armadyl crossbow (row 4) and carries the blowpipe and the second Armadyl crossbow of its
    // own special list (rows 2 and 3).
    expect(example.label).toBe('Ranged (blowpipe)');
    expect(onScreen(ctx, call).worn).toContain(ARMADYL_CROSSBOW);
    expect(onScreen(ctx, call).carried.map((entry) => entry.ownedId)).toEqual([TOXIC_BLOWPIPE, ARMADYL_CROSSBOW]);
    const stands = standsOf(ctx, call, example.inventories[0]);
    expect(stands.get('Bandos godsword').role).toMatchObject({ kind: 'special', cls: 'melee', cells: [{ variantId: variantNamed(vorkath, 'Melee').id, list: 'special', row: 3, part: 0, tier: 1 }] });
    // Its row holds nothing found; of the other rows ascending, row 4 "Dragon warhammer > Bone
    // dagger" holds the warhammer: melee, on the list that names the godsword.
    expect(shown(stands.get('Bandos godsword').stand)).toEqual(['Dragon warhammer', 'special', 'Melee']);
    // Without the warhammer the cell stays empty: the carried crossbow and blowpipe are ranged
    // and on no list that names the godsword.
    expect(standsOf(ctxOf([[TOXIC_BLOWPIPE], [ARMADYL_CROSSBOW, 2], [SHARK, 10]]), call, example.inventories[0]).get('Bandos godsword').stand).toBeNull();
  });

  it('switches: under a risk profile whose switch is on, a stand-in is cheap under the limit', () => {
    const callisto = wildernessActivity('Callisto/Strategies');
    const magic = variantNamed(callisto, 'Magic');
    const ctx = ctxOf([[MASORI_BODY], [RED_DHIDE_CHAPS], [RUNE_CROSSBOW], [TRIDENT_OF_THE_SEAS], [RUBY_BOLTS_E, 200], [MYSTIC_ROBE_TOP], [MYSTIC_ROBE_BOTTOM]]);
    const withRisk = (on) => {
      const call = callFor(callisto, magic);
      return { ...call, risk: riskProfile(call, { wildernessKept: 3, wildernessLimit: 25000, wildernessRiskOff: on ? [] : [callisto.id] }) };
    };
    // The Magic inventory carries a Black d'hide body and chaps, which the Ranged table lists
    // (body row 4, legs row 1). The Magic setup wears the Mystic robe top and bottom (rows 2).
    // The Ranged walk under the rule keeps the Masori body (row 3), whose loss (39,768,244 gp at
    // the fixture prices) is over the limit of 25,000, and wears the Red d'hide chaps (row 3,
    // 2,426 gp).
    const on = standsOf(ctx, withRisk(true), magic.inventories[0]);
    expect(onScreen(ctx, withRisk(true)).worn).toEqual(expect.arrayContaining([MYSTIC_ROBE_TOP, MYSTIC_ROBE_BOTTOM]));
    expect(selectSlots(ctx, { ...withRisk(true), variant: variantNamed(callisto, 'Ranged') }, { explain: false }).slots.body.pick.ownedId).toBe(MASORI_BODY);
    expect(on.get("Black d'hide body").stand).toBeNull();
    expect(shown(on.get("Black d'hide chaps").stand)).toEqual(["Red d'hide chaps", 'listed', 'Ranged']);
    expect(isCheap(riskOf(ctx, RED_DHIDE_CHAPS), 25000)).toBe(true);
    expect(isCheap(riskOf(ctx, MASORI_BODY), 25000)).toBe(false);
    // With the switch off a stand-in is chosen as anywhere.
    const off = standsOf(ctx, withRisk(false), magic.inventories[0]);
    expect(shown(off.get("Black d'hide body").stand)).toEqual(['Masori body', 'listed', 'Ranged']);
    expect(shown(off.get("Black d'hide chaps").stand)).toEqual(["Red d'hide chaps", 'listed', 'Ranged']);
  });
});
