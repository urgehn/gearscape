// Activity assembly (amendment 4, 5.1 steps 10 to 12, and 8.2). An Activity is one thing the
// user can ask a setup for. buildActivity() makes it from the parsed wiki pages that describe
// it: every wiki name is resolved to the item ids that satisfy it, every alternative of a gear
// list gets the conditions under which it applies, and every variant learns its combat class
// and what its label says about it. The result is plain data: it is cached, compared and sent
// to the renderer inside view models.
//
// What a parsed page holds is kept as it is (rows, parts, tiers, notes, remarks, the 28 slots
// of an inventory); buildActivity adds to it and writes into nothing it is given.

import { resolveName } from '../items/wikiIndex.js';
import { conditionsFromText } from './conditions.js';
import { gearClass, weaponFacts } from './weapons.js';

// The two lists of a gear table a weapon is picked from.
const WEAPON_LISTS = ['weapon', 'twoHanded'];
// The list of special-attack weapons: they are carried, not worn.
const CARRIED_LIST = 'special';
// A table with this many cells of several parts is written for switching between styles.
const MULTI_STYLE_CELLS = 3;
// Whose setup the tables of a page are, by its role: the wiki's for any other.
const SOURCES = Object.freeze({ generic: 'wikiGeneric', composed: 'gearscape' });
// A table without a weapon list has a class when this many of its first items agree on one.
const MIN_CLASS_VOTES = 3;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const byNumber = (a, b) => a - b;
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// What an alternative of a composed page asks of the account, one condition each.
const asksOf = ({ requires }) => (!isObject(requires) ? [] : requires.t === 'all' ? requires.of : [requires]);
const altsOf = (cells) => cells.flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));

// Whether a list of variant-rules.json names a table of a page, by its label.
const isNamed = (rows, { page, label }) => listOf(rows).some((row) => row?.page === page && row.label === label);

// Whether one of the words is a whole word of one of the texts, in any case. The labels of a
// variant are read with it, here and where a task is held against them (buildSetup.js).
export function hasWord(wordList, texts) {
  const given = listOf(wordList).filter(isText);
  if (given.length === 0) return false;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${given.map(escaped).join('|')})(?![\\p{L}\\p{N}])`, 'iu');
  return texts.some((text) => isText(text) && pattern.test(text));
}

// Two task conditions on one item say the same thing: one is kept, and of two the one that
// carries the wiki's own words, and then the one that names a category.
function collapseTask(conditions) {
  const tasks = conditions.filter((condition) => condition.t === 'onTask');
  if (tasks.length < 2) return conditions;
  const rank = (condition) => (isText(condition.text) ? 0 : 2) + (isText(condition.category) ? 0 : 1);
  const kept = tasks.reduce((best, condition) => (rank(condition) < rank(best) ? condition : best));
  return conditions.filter((condition) => condition.t !== 'onTask' || condition === kept);
}

// The Slayer side of an activity, in one shape for every kind: the category of a task (a boss
// has none), the names of the boss task a boss counts for, the tier of a task, and whether the
// wiki's own table for the task is one of its choices (plan 5.6).
function slayerOf(given) {
  if (!isObject(given)) return null;
  return {
    category: isText(given.category) ? given.category : null,
    taskNames: [...listOf(given.taskNames)],
    tier: isText(given.tier) ? given.tier : null,
    ownTable: given.ownTable === true,
  };
}

// The wiki draws a stack of coins by the name of its picture: "Coins 10000".
const COINS = 'Coins';
const COIN_STACK = /^coins \d+$/i;

// spec: { id, kind: 'boss'|'slayerTask'|'monster'|'skilling', title,
//         pages: [{ page: ParsedPage, role: 'strategy'|'taskPage'|'generic'|'composed' }],
//         monsters: [{ name, version, page? }],
//         categories?: [string]   the wiki Slayer categories the activity counts for
//         slayer: { category, taskNames, tier?, ownTable? }|null,
//         skilling?: true,    a skill, a skilling place or a skilling boss: its tables list tools and
//                             outfits, not combat gear
//         wilderness?: { zone, minLevel, maxLevel, source }|null }   a boss's or a skilling place's
//                             place in or by the Wilderness, as its row of boss-keys.json or
//                             skilling.json has it
//         training?: Training }   what a skilling place of which the gear is for a fight is dressed for
// A page of the role 'generic' is the wiki's general Slayer setup, used for a task that has no
// table of its own; a 'taskPage' is the task's own page, and what it holds is the wiki's word
// on that task like the tables of a strategy page. One of the role 'composed' is the general setup of a
// skill, which GearScape puts together (skillPage.js).
// env:  { index, groups, conditionIndex, variantRules, categories: [string] }
//   index: the wiki item index. groups: the group table, or null. conditionIndex: from
//   buildConditionIndex(). variantRules: the curated label rules. categories: every Slayer
//   category of the monster data.
// A variant is shown by its label and, where it says more, its style. Variants of one
// activity that would read the same are told apart: those of different pages by the title of
// their page, and those that still read the same by a number behind the label, in page
// order ("Flinching 1", "Flinching 2"). The ids, which a stored choice names, stay as they are.
function tellApart(variants) {
  const shown = (variant) => `${variant.label}\n${variant.style ?? ''}`.toLowerCase();
  for (const group of Map.groupBy(variants, shown).values()) {
    if (group.length < 2 || new Set(group.map((variant) => variant.page)).size < 2) continue;
    for (const variant of group) variant.label = `${variant.label} (${variant.page})`;
  }
  for (const group of Map.groupBy(variants, shown).values()) {
    if (group.length < 2) continue;
    group.forEach((variant, i) => {
      variant.label = `${variant.label} ${i + 1}`;
    });
  }
}

// → Activity {
//     id, kind, title,
//     skilling: boolean,       true only for a spec that says so; nothing is estimated for such
//                              an activity: selection fills no slot of it
//     wilderness: { zone: 'in'|'approach', minLevel, maxLevel, source }|null
//                              a copy of the spec's, for a boss's activity, a skilling place, or a Slayer
//                              activity whose monsters are fought in the Wilderness alone ({ zone: 'task',
//                              only: 'place'|'master' }, onlyWilderness.js); null for every other activity
//                              (any other Slayer task is in the Wilderness by its master, which the call
//                              says: callZone() of context.js)
//     training: Training|null, a copy of the spec's, for a skilling place whose gear is for a fight: a skill
//                              is trained there, so its slots are filled for what the wiki wears the gear for
//     wikiPages: [{ title, role, revid, fetchedAt, stale }],
//     categories: [string],    the spec's, copied; [] for a spec without them
//     slayer: { category: string|null, taskNames: [string], tier: string|null, ownTable: boolean }|null,
//     monsters,
//     variants: [Variant],     of all pages, in page order
//     extras: [InventoryGrid], inventories that fit no gear table
//     unresolved: [string]     the wiki names of the gear tables that are no item and no group
//   }
// Training { wears: 'prayer'|'defence'|'ranged', goods: { noun, items: [string] }|null }: what the open
// slots are filled for, and the goods the skill is trained with, of which one does the job of another, the
// best first (skilling.json).
// Variant: the parsed variant, with source: 'wiki'|'wikiGeneric'|'gearscape', combatClass, multiStyle,
// special, modest and closed (variant-rules.json names the table as one for modest gear, or as one whose
// items are chosen for something else than their bonuses), requires: [Condition] and crossCheck. Each
// alternative of a gear cell has
// ref: ItemRef and conditions: [Condition]; one of a composed page has why besides, what it is there
// for, and among its conditions what it asks of the account. Each cell of an inventory has ref: ItemRef|null and
// clsMembers: [itemId]; each rune of a pouch and each worn item of a loadout has ref.
export function buildActivity(spec, env) {
  const { index, groups = null, conditionIndex = null, variantRules = null, categories = [] } = env ?? {};
  const category = isText(spec.slayer?.category) ? spec.slayer.category : null;
  const setIds = Object.keys(conditionIndex?.sets ?? {});
  const resolve = (name, slot) => resolveName(index, groups, name, slot);
  const unresolved = [];

  // The equipment row an item is shown by, when it is a weapon.
  function weaponRow(ref) {
    const row = isObject(ref) && ref.displayId !== null ? index.equipmentFor(ref.displayId) : null;
    return row?.slot === 'weapon' ? row : null;
  }

  // The conditions of one alternative that hold whichever copy of the item is held: one per
  // footnote and per remark, and the rows of the condition table that name every id of the
  // ref. An id that cannot be worn at all (the copy an item has in Last Man Standing carries
  // the item's name) takes no row away. A row that names only some of the ids is read when a
  // copy is found, from the copy.
  function ownConditions(alt, ref, tableEnv) {
    const wearable = conditionIndex === null ? [] : ref.itemIds.filter((id) => index.equipmentFor(id) !== null);
    const everyId = (test) => wearable.length > 0 && wearable.every(test);
    const item = {
      taskHeadgear: everyId((id) => conditionIndex.isTaskHeadgear(id)),
      sets: setIds.filter((set) => everyId((id) => conditionIndex.setOf(id) === set || conditionIndex.setWeaponOf(id) === set)),
      companionOf: setIds.filter((set) => everyId((id) => conditionIndex.setWeaponOf(id) === set)),
    };
    const textEnv = { ...tableEnv, item };
    const rows = wearable.length === 0
      ? []
      : conditionIndex.rowsOf(wearable[0]).filter((row) => everyId((id) => conditionIndex.rowsOf(id).some((other) => other.id === row.id)));

    return collapseTask([
      ...alt.notes.flatMap((note) => conditionsFromText(note.text, 'footnote', textEnv)),
      ...alt.annotations.flatMap((remark) => conditionsFromText(remark, 'annotation', textEnv)),
      ...rows.map((row) => ({ ...row.condition })),
    ]);
  }

  function gearOf(parsedGear) {
    // First every name, then the conditions: a note may speak of a weapon of the same table.
    const slots = {};
    for (const [slot, cells] of Object.entries(parsedGear.slots)) {
      slots[slot] = cells.map((cell) => ({
        row: cell.row,
        parts: cell.parts.map((part) => ({
          tiers: part.tiers.map((tier) => ({
            alts: tier.alts.map((alt) => ({
              wikiName: alt.wikiName,
              file: alt.file,
              annotations: [...alt.annotations],
              notes: alt.notes.map((note) => ({ ...note })),
              ref: resolve(alt.wikiName, slot),
              ...(alt.why === undefined ? {} : { why: alt.why, requires: alt.requires }),
            })),
          })),
        })),
        lead: cell.lead,
        text: cell.text,
      }));
    }

    const weapons = new Map();
    for (const { ref } of WEAPON_LISTS.flatMap((slot) => altsOf(slots[slot] ?? []))) {
      const key = ref.wikiName.toLowerCase();
      if (ref.kind !== 'text' && ref.slotOk && !weapons.has(key)) weapons.set(key, ref);
    }
    const tableEnv = {
      namesOnTable: (name) => weapons.get(name) ?? null,
      category,
      categories,
      resolve: (name) => resolve(name, 'weapon'),
    };
    for (const alt of Object.values(slots).flatMap(altsOf)) {
      alt.conditions = [...ownConditions(alt, alt.ref, tableEnv), ...asksOf(alt)];
      if (alt.ref.kind === 'text' && !unresolved.includes(alt.ref.wikiName)) unresolved.push(alt.ref.wikiName);
    }
    return { slots };
  }

  // One slot of an inventory. A name that is no item is unresolved: it is shown as written and
  // never counts as found. A {{MinPrice}} cell stands for any of the items it lists; the
  // members of a named class ("any cheap food") come from the class table, later.
  function invCellOf(cell) {
    if (cell === null) return null;
    const built = { ...cell, clsNames: [...cell.clsNames], ref: null, clsMembers: [] };
    if (cell.kind === 'item') {
      built.ref = resolve(cell.wikiName, null);
      if (built.ref.kind === 'text' && COIN_STACK.test(cell.wikiName)) Object.assign(built, { wikiName: COINS, ref: resolve(COINS, null) });
      if (built.ref.kind === 'text') built.kind = 'unresolved';
    } else if (cell.kind === 'class' && cell.cls === null) {
      built.clsMembers = [...new Set(cell.clsNames.flatMap((name) => resolve(name, null).itemIds))].sort(byNumber);
    }
    return built;
  }

  // A page holds one object for an inventory that several tables share, and for the inventory
  // of a loadout that also stands by itself. The activity keeps that: each is built once.
  const shared = new Map();
  const once = (parsed, build) => {
    if (!shared.has(parsed)) shared.set(parsed, build(parsed));
    return shared.get(parsed);
  };

  const pouchOf = (pouch) => (pouch === null ? null : once(pouch, () => ({
    runes: pouch.runes.map((rune) => ({ ...rune, ref: resolve(rune.wikiName, null) })),
    divine: pouch.divine,
  })));
  const inventoryOf = (inventory) => once(inventory, () => ({
    label: inventory.label,
    headingPath: [...inventory.headingPath],
    orient: inventory.orient,
    cells: inventory.cells.map(invCellOf),
    overflow: inventory.overflow.map(invCellOf),
    runePouch: pouchOf(inventory.runePouch),
    source: inventory.source,
  }));
  const loadoutOf = (loadout) => once(loadout, () => ({
    label: loadout.label,
    source: loadout.source,
    worn: Object.fromEntries(Object.entries(loadout.worn).map(([slot, item]) => [slot, { ...item, ref: resolve(item.wikiName, null) }])),
    inventory: loadout.inventory === null ? null : inventoryOf(loadout.inventory),
    runePouch: pouchOf(loadout.runePouch),
  }));

  // The class of these weapons. Names that are no weapon say nothing; weapons of several
  // classes make a mixed one.
  function classOf(refs) {
    const classes = [...new Set(refs.map(weaponRow).filter((row) => row !== null).map((row) => weaponFacts(row).cls))];
    if (classes.length === 0) return null;
    return classes.length === 1 ? classes[0] : 'mixed';
  }

  // The class of a table is that of the weapons its first row names as the weapon to wear: the
  // first part of a cell, as the slot walk reads the lists. What stands behind a "+" is a
  // switch ("Noxious halberd + Eclipse atlatl (as a switch)" is a melee setup). Only where no
  // first part names a weapon are the other parts asked.
  function tableClass(firstRow) {
    const refsOf = (parts) => parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts.map((alt) => alt.ref)));
    return classOf(refsOf(firstRow.flatMap((cell) => cell.parts.slice(0, 1))))
      ?? classOf(refsOf(firstRow.flatMap((cell) => cell.parts)));
  }

  // The class of a table that has no weapon list at all (the armour table of the Moons of
  // Peril): the one that more than half of the items its worn lists name first are worn for,
  // and at least three of them. What is carried, and what is fired, says nothing about it.
  // null where the gear does not agree (a table for switching between styles) or too little
  // of it has a class: one helm is no setup.
  function gearTableClass(lists) {
    const votes = new Map();
    for (const [slot, cells] of lists) {
      if (slot === CARRIED_LIST || slot === 'ammo') continue;
      const first = cells.find((cell) => cell.row === 1) ?? cells[0];
      for (const alt of first?.parts[0]?.tiers[0]?.alts ?? []) {
        const row = alt.ref.displayId === null ? null : index.equipmentFor(alt.ref.displayId);
        const cls = row === null ? null : gearClass(row);
        if (cls !== null) votes.set(cls, (votes.get(cls) ?? 0) + 1);
      }
    }
    const all = [...votes.values()].reduce((sum, count) => sum + count, 0);
    const [winner] = [...votes].sort((a, b) => b[1] - a[1]);
    return winner && winner[1] >= MIN_CLASS_VOTES && winner[1] * 2 > all ? winner[0] : null;
  }

  function variantOf(parsed, page, role) {
    const gear = parsed.gear === null ? null : gearOf(parsed.gear);
    const loadouts = parsed.loadouts.map(loadoutOf);
    const lists = gear === null ? [] : Object.entries(gear.slots);
    const firstRow = WEAPON_LISTS.flatMap((slot) => (gear?.slots[slot] ?? []).filter((cell) => cell.row === 1));
    const listsWeapon = WEAPON_LISTS.some((slot) => (gear?.slots[slot] ?? []).length > 0);
    const worn = lists.filter(([slot]) => slot !== CARRIED_LIST).flatMap(([, cells]) => cells);
    const labels = [parsed.tabLabel, parsed.style];

    return {
      id: parsed.id,
      page: parsed.page,
      order: parsed.order,
      kind: parsed.kind,
      label: parsed.label,
      tabLabel: parsed.tabLabel,
      style: parsed.style,
      headingPath: [...parsed.headingPath],
      source: SOURCES[role] ?? 'wiki',
      // An example loadout has no rows: its class is that of the weapon it wears.
      combatClass: gear === null ? classOf([loadouts[0]?.worn.weapon?.ref]) : listsWeapon ? tableClass(firstRow) : gearTableClass(lists),
      multiStyle: worn.filter((cell) => cell.parts.length > 1).length >= MULTI_STYLE_CELLS,
      special: hasWord(variantRules?.specialWords, labels),
      modest: isNamed(variantRules?.modest, parsed),
      closed: isNamed(variantRules?.closed, parsed),
      requires: listOf(variantRules?.requires)
        .filter((rule) => rule?.enabled === true && isObject(rule.requires) && hasWord(rule.words, labels))
        .map((rule) => {
          const [sourceUrl] = [rule.source].flat().filter(isText);
          return { ...rule.requires, source: 'label', ...(sourceUrl ? { sourceUrl } : {}) };
        }),
      gear,
      loadouts,
      inventories: parsed.inventories.map(inventoryOf),
      crossCheck: page.crossCheck,
    };
  }

  const pages = listOf(spec.pages).filter((entry) => isObject(entry?.page));
  const variants = pages.flatMap(({ page, role }) => listOf(page.variants).map((variant) => variantOf(variant, page, role)));
  tellApart(variants);
  return {
    id: spec.id,
    kind: spec.kind,
    title: spec.title,
    skilling: spec.skilling === true,
    wilderness: isObject(spec.wilderness) && (['boss', 'skilling'].includes(spec.kind) || spec.wilderness.zone === 'task') ? { ...spec.wilderness } : null,
    training: spec.kind === 'skilling' && isObject(spec.training) ? structuredClone(spec.training) : null,
    wikiPages: pages.map(({ page, role }) => ({
      title: page.title,
      role: role ?? 'strategy',
      revid: page.revid ?? null,
      fetchedAt: page.checkedAt ?? null,
      stale: page.stale === true,
    })),
    categories: listOf(spec.categories).filter(isText),
    slayer: slayerOf(spec.slayer),
    monsters: listOf(spec.monsters).filter(isObject).map((monster) => ({ ...monster })),
    variants,
    extras: pages.flatMap(({ page }) => listOf(page.extras).map(inventoryOf)),
    unresolved,
  };
}
