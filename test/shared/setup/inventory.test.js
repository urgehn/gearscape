// Inventory advice (amendment 10): the classes of consumables that may stand in for each other,
// what each of the 28 slots of a wiki inventory gets said about it, and the supplies the boss
// list names as missing. Most inventories here are written by hand, as the wiki writes them,
// and go through the app's own template parsers; ids and quantities are those of the fixture
// slices and of the four banks. What a Slayer task asks the player to carry (the lines above an
// inventory) and GearScape's own default list are tested here too, on the Slayer fixtures.
import { describe, expect, it } from 'vitest';
import { buildWikiItemIndex } from '../../../src/shared/items/wikiIndex.js';
import { midPrice } from '../../../src/shared/prices.js';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import {
  annotateInventory,
  buildClassIndex,
  checkChecklist,
  checkInventory,
  checkRequiredLines,
  genericChecklist,
  requiredLines,
  supplyGaps,
} from '../../../src/shared/setup/inventory.js';
import { parseInventory, parseRunePouch } from '../../../src/shared/setup/invTemplates.js';
import { parsePage } from '../../../src/shared/setup/page.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { buildRequiredIndex, requiredFor } from '../../../src/shared/setup/required.js';
import { riskProfile } from '../../../src/shared/setup/risk.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import { createRoleBook, heldRef } from '../../../src/shared/setup/switches.js';
import { findTemplates } from '../../../src/shared/setup/wikitext.js';
import {
  accountWith,
  activity,
  activityEnv,
  aliases,
  bank,
  callFor,
  classIndex,
  conditionIndex,
  contextFor,
  equipment,
  index,
  itemRows,
  mapping,
  pageEntry,
  prices,
  slayerBoss,
  slayerEntry,
  slayerEnv,
  slayerParsedPage,
  syntheticPage,
  syntheticTables,
  tables,
  taskCall,
  variantNamed,
  wildernessActivity,
} from './data.js';

const SHARK = 385;
const RUNE_ARROW = 892;
const MANTA_RAY = 391;
const LOBSTER = 379;
const SWORDFISH = 373;
const COOKED_KARAMBWAN = 3144;
const SARADOMIN_BREW_4 = 6685;
const DEATH_RUNE = 560;
const LAW_RUNE = 563;
// The doses of a Prayer potion: the page is shown by its four-dose potion.
const PRAYER_POTION_4 = 2434;
const PRAYER_POTION_3 = 139;
const SUPER_RESTORE_4 = 3024;
const SUPER_ATTACK_4 = 2436;
const SUPER_STRENGTH_4 = 2440;
const SUPER_STRENGTH_2 = 159;
const COMBAT_POTION_4 = 9739;
const EXTENDED_SUPER_ANTIFIRE_4 = 22209;
const SUPER_ANTIFIRE_4 = 21978;
const EXTENDED_ANTIFIRE_4 = 11951;
const ANTI_VENOM_PLUS_4 = 12913;
const ANTIDOTE_PP_4 = 5952;
const SUPERANTIPOISON_4 = 2448;
const RUNE_POUCH = 12791;
const RUNE_POUCH_LOCKED = 24416;
const DIVINE_RUNE_POUCH = 27281;
const ABYSSAL_WHIP = 4151;
const DRAGON_CLAWS = 13652;
const VOIDWAKER = 27690;
const DRAGON_DART = 11230;
// Not in the item slice: the test that needs it adds the row.
const BLIGHTED_MANTA_RAY = 24589;

const STATUS_FIELDS = ['need', 'have', 'status', 'chosen', 'reason', 'warning'];

const holding = (held, more = {}) => accountWith({ bank: held.map(([id, qty = 1]) => ({ id, qty })), ...more });
const ofBank = (name, without = []) => accountWith({ bank: bank(name).filter((item) => !without.includes(item.id)) });
const itemView = (wikiName, id) => ({ wikiName, kind: 'item', id, image: index().imageOf(id) });

// An activity with one gear table and one inventory. `written` is the inventory as the wiki
// writes it, `pouch` the {{Rune pouch}} next to it; `slots` are the lists of the table.
function activityWith(written, { slots = {}, pouch = null, env = activityEnv() } = {}) {
  const [template] = findTemplates(written, ['Inventory']);
  const [pouchTemplate] = pouch === null ? [] : findTemplates(pouch, ['Rune pouch']);
  const page = syntheticPage(slots);
  page.variants[0].inventories.push({
    label: 'Inventory 1',
    headingPath: [],
    ...parseInventory(template),
    runePouch: pouchTemplate ? parseRunePouch(pouchTemplate) : null,
    source: 'Inventory',
  });
  const spec = { id: 'boss:synthetic', kind: 'boss', title: 'Synthetic', pages: [{ page, role: 'strategy' }], monsters: [], slayer: null };
  return buildActivity(spec, env);
}

// The setup on screen as buildSetup() hands it to the inventories in bank mode with a known bank:
// the special-attack weapons its selection found, and the role book of what it wears and carries
// (the set alternative plan, 5.1). Nothing in Recommended and while the bank is not known.
function onScreen(ctx, call, mode = 'bank') {
  if (mode !== 'bank' || !ctx.ownership.bankKnown) return { special: [], worn: [], roles: null };
  const selection = selectSlots(ctx, call, { explain: false });
  const worn = WORN_SLOTS.map((slot) => selection.slots[slot].pick?.ownedId).filter(Number.isInteger);
  return { special: selection.special, worn, roles: createRoleBook(ctx, call, { worn, carried: selection.special }) };
}

// The annotated inventory of such an activity. In bank mode the special-attack weapons are
// those the selection of the same variant found, as buildSetup() hands them over, and so is the
// role book the stand-ins come from.
function annotate(anActivity, account, { mode = 'bank', ctx = contextFor(account) } = {}) {
  const [variant] = anActivity.variants;
  const call = callFor(anActivity, variant);
  const { special, roles } = onScreen(ctx, call, mode);
  return annotateInventory(variant.inventories[0], ctx, call, { mode, special, roles });
}
// The first cell of an inventory of one line, annotated.
const cellOf = (written, account, options) => annotate(activityWith(`{{Inventory|${written}}}`), account, options).cells[0];
const everyReason = (result) => [
  ...[...result.cells, ...result.overflow].filter(Boolean).flatMap((cell) => [cell.reason, cell.warning]),
  ...result.lines.map((line) => line.reason),
  result.runePouch?.reason,
].filter(Boolean);

describe('classIndex', () => {
  it('classOf finds a potion of any dose', () => {
    const classes = classIndex();

    for (const id of [PRAYER_POTION_4, 143, 141, PRAYER_POTION_3]) expect(classes.classOf(id), String(id)).toBe('prayerRestore');
    expect(classes.classOf(SHARK)).toBe('food');
    expect(classes.classOf(EXTENDED_SUPER_ANTIFIRE_4)).toBe('superAntifire');
    expect(classes.classOf(SUPER_STRENGTH_2)).toBe('meleeBoost');
    // In no class on purpose: the wiki lists them for a use of their own.
    expect(classes.classOf(COOKED_KARAMBWAN)).toBeNull();
    expect(classes.classOf(SARADOMIN_BREW_4)).toBeNull();
    expect(classes.classOf(ABYSSAL_WHIP)).toBeNull();
    // A Sanfew serum restores Prayer and cures poison: its class is the one listed first.
    expect(classes.classOf(10925)).toBe('prayerRestore');
    expect(classes.members('antipoison').some((member) => member.ids.includes(10925))).toBe(true);
  });

  it('a member that needs two potions is found only with both', () => {
    const classes = classIndex();
    const members = classes.members('meleeBoost');
    expect(members.map((member) => member.pages)).toEqual([
      ['Divine super combat potion'], ['Super combat potion'], ['Super attack', 'Super strength'], ['Combat potion'],
    ]);
    // The ids of both pages, each page shown by its four-dose potion.
    expect(members[2]).toEqual({ ids: [2436, 149, 147, 145, 2440, 161, 159, 157], pages: ['Super attack', 'Super strength'], all: true });
    expect(members[1].all).toBe(false);

    const found = (held) => classes.firstFound('meleeBoost', contextFor(holding(held)).ownership);
    expect(found([[SUPER_ATTACK_4, 5]])).toBeNull();
    expect(found([[SUPER_STRENGTH_4, 5]])).toBeNull();
    // Five of one and three of the other make three pairs.
    expect(found([[SUPER_ATTACK_4, 5], [SUPER_STRENGTH_2, 3]])).toEqual({ name: 'Super attack with Super strength', page: 'Super attack', id: SUPER_ATTACK_4, have: 3 });
    // Half a pair is no member: the Combat potion behind it is the first one found.
    expect(found([[SUPER_ATTACK_4, 5], [COMBAT_POTION_4, 2]])).toEqual({ name: 'Combat potion', page: 'Combat potion', id: COMBAT_POTION_4, have: 2 });
    expect(found([])).toBeNull();
  });

  it('unblighted("Blighted manta ray") is "Manta ray"', () => {
    const classes = classIndex();

    expect(classes.unblighted('Blighted manta ray')).toBe('Manta ray');
    expect(classes.unblighted('blighted super restore')).toBe('Super restore');
    // Nothing to take off, and a name whose rest is no item page.
    expect(classes.unblighted('Manta ray')).toBeNull();
    expect(classes.unblighted('Blighted entangle sack')).toBeNull();
    expect(classes.unblighted('Blighted ')).toBeNull();
    expect(classes.unblighted(null)).toBeNull();
  });

  it('answers with the texts, placeholders and fallbacks of the table', () => {
    const classes = classIndex();

    expect(classes.text('food')).toBe('any good food');
    expect(classes.text('superAntifire')).toBe('dragonfire immunity');
    expect(classes.placeholder('Cheap food')).toBe('food');
    expect(classes.placeholder('Cheap prayer')).toBe('prayerRestore');
    expect(classes.placeholder('MinPrice')).toBeNull();
    expect(classes.fallbacks('superAntifire')).toEqual([{ to: 'antifire', warn: 'INV_NEEDS_SHIELD', onlyIds: null, enoughIds: null }]);
    expect(classes.fallbacks('antifire')).toEqual([{ to: 'superAntifire', warn: null, onlyIds: null, enoughIds: null }]);
    // Two doses of any poison cure clear venom; only Antidote++ keeps it away, in each of its doses.
    expect(classes.fallbacks('antivenom')).toEqual([{ to: 'antipoison', warn: 'INV_VENOM_TO_POISON', onlyIds: null, enoughIds: [5952, 5958, 5956, 5954] }]);
    expect(classes.fallbacks('antipoison')).toEqual([{ to: 'antivenom', warn: null, onlyIds: null, enoughIds: null }]);
    expect(classes.fallbacks('food')).toEqual([]);
    // First found in the order of the class: the mid bank holds Shark, the late bank Manta ray and Anglerfish.
    expect(classes.firstFound('food', contextFor(ofBank('mid')).ownership)).toEqual({ name: 'Shark', page: 'Shark', id: SHARK, have: 200 });
    expect(classes.firstFound('food', contextFor(ofBank('late')).ownership)).toEqual({ name: 'Manta ray', page: 'Manta ray', id: MANTA_RAY, have: 300 });
    // Only the members a fallback allows.
    const antidote = contextFor(holding([[SUPERANTIPOISON_4, 4], [ANTIDOTE_PP_4, 6]])).ownership;
    expect(classes.firstFound('antipoison', antidote, [5952, 5958, 5956, 5954])).toMatchObject({ name: 'Antidote++', have: 6 });
    expect(classes.firstFound('antipoison', contextFor(holding([[SUPERANTIPOISON_4, 4]])).ownership, [5952, 5958, 5956, 5954])).toBeNull();
  });

  it('knows nothing of a class the table does not have, and is empty without a table', () => {
    const classes = classIndex();
    expect(classes.classOf(-1)).toBeNull();
    expect(classes.members('nothing')).toEqual([]);
    expect(classes.text('nothing')).toBe('');
    expect(classes.fallbacks('nothing')).toEqual([]);
    expect(classes.firstFound('nothing', contextFor(ofBank('mid')).ownership)).toBeNull();
    expect(classes.placeholder('constructor')).toBeNull();

    for (const table of [null, undefined, {}, { classes: 'food' }]) {
      const empty = buildClassIndex(table, index());
      expect(empty.classOf(SHARK)).toBeNull();
      expect(empty.members('food')).toEqual([]);
      expect(empty.unblighted('Blighted manta ray')).toBeNull();
    }
    // What it answers with is a copy: a caller cannot change the class.
    classes.members('food')[0].ids.push(1);
    expect(classes.members('food')[0].ids).toEqual([MANTA_RAY]);
  });

  it('built on an index without item pages its members have no ids', () => {
    const partial = buildWikiItemIndex({ itemRows: null, equipment: equipment(), aliases: aliases(), mapping: mapping() });
    const classes = buildClassIndex(tables().consumableClasses, partial);

    expect(classes.text('prayerRestore')).toBe('a prayer restore');
    expect(classes.members('prayerRestore').map((member) => member.ids)).toEqual([[], [], []]);
    expect(classes.firstFound('prayerRestore', contextFor(ofBank('mid'), { index: partial }).ownership)).toBeNull();
  });
});

describe('inventory', () => {
  it('counts cells of the same item together', () => {
    // The mid bank holds 200 sharks.
    const result = annotate(activityWith('{{Inventory|Shark|Shark|Shark}}'), ofBank('mid'));
    const found = reason('INV_WIKI', { have: 200, need: 3 });

    expect(Object.keys(result)).toEqual(['label', 'source', 'orient', 'annotated', 'why', 'cells', 'overflow', 'lines', 'runePouch', 'notFound', 'risk']);
    // Only an inventory taken to the Wilderness says what it risks (the Wilderness plan's 5.7).
    expect(result.risk).toBeNull();
    expect(result).toMatchObject({ label: 'Inventory 1', source: 'wiki', orient: 'v', annotated: true, why: null, overflow: [], runePouch: null, notFound: [] });
    // The wiki lays some inventories out seven across; the layout is kept, known bank or not.
    expect(annotate(activityWith('{{Inventory|orient=h|Shark}}'), ofBank('mid')).orient).toBe('h');
    expect(annotate(activityWith('{{Inventory|orient=h|Shark}}'), accountWith({})).orient).toBe('h');
    expect(result.cells).toHaveLength(28);
    expect(result.cells.slice(3)).toEqual(Array(25).fill(null));
    for (const cell of result.cells.slice(0, 3)) {
      expect(cell).toEqual({
        raw: 'Shark',
        ref: itemView('Shark', SHARK),
        cls: null,
        clsText: null,
        qty: null,
        noted: false,
        need: 3,
        have: 200,
        status: 'owned',
        chosen: null,
        reason: found,
        warning: null,
        // Each cell holds one of the 200.
        held: 1,
        heldAs: null,
        // No stand-in: it is no gear switch the bank lacks (the set alternative plan, 5.1).
        standIn: null,
        // Nor a gear switch whose job an item in use does.
        coveredBy: null,
        // No switch GearScape adds: the grid is no switches tab's (the plan's 5.4, task 8).
        switchOf: null,
      });
    }
    expect(result.lines).toEqual([{ ref: itemView('Shark', SHARK), clsText: null, need: 3, have: 200, status: 'owned', reason: found, heldAs: null }]);
    expect(reasonSentence(found)).toBe('3 needed, 200 found in your synced bank.');
    // The wiki's spelling of a name does not make it another item.
    expect(annotate(activityWith('{{Inventory|Shark|shark}}'), ofBank('mid')).lines).toHaveLength(1);
  });

  it('a stack cell needs its amount', () => {
    const partly = cellOf('Death rune\\1000', holding([[DEATH_RUNE, 600]]));
    expect(partly).toMatchObject({ qty: 1000, need: 1000, have: 600, status: 'partial', reason: reason('INV_PARTIAL', { have: 600, need: 1000 }) });
    expect(reasonSentence(partly.reason)).toBe('1000 needed, only 600 found in your synced bank.');

    expect(cellOf('Death rune\\1000', holding([[DEATH_RUNE, 1000]]))).toMatchObject({ status: 'owned', reason: reason('INV_WIKI', { have: 1000, need: 1000 }) });
    // Two stacks of one item, and a cell without an amount next to a stack: 1,000 + 500 + 1.
    const three = annotate(activityWith('{{Inventory|Death rune\\1000|Death rune\\500|Death rune}}'), holding([[DEATH_RUNE, 1500]]));
    expect(three.cells.slice(0, 3).map((cell) => [cell.qty, cell.need, cell.status])).toEqual([[1000, 1501, 'partial'], [500, 1501, 'partial'], [null, 1501, 'partial']]);
  });

  it('a noted cell keeps its mark and counts like any other', () => {
    // "Shark;n\3" is three noted sharks: with the shark beside it, four are needed.
    const result = annotate(activityWith('{{Inventory|Shark;n\\3|Shark}}'), ofBank('mid'));

    expect(result.cells.slice(0, 2).map((cell) => [cell.raw, cell.noted, cell.qty, cell.need, cell.have, cell.status])).toEqual([
      ['Shark;n\\3', true, 3, 4, 200, 'owned'],
      ['Shark', false, null, 4, 200, 'owned'],
    ]);
  });

  it('another dose satisfies a dose cell', () => {
    const two = '{{Inventory|Prayer potion(4)|Prayer potion(4)}}';
    const otherDose = reason('INV_DOSE', { wikiItem: 'Prayer potion(4)', found: 'Prayer potion(3)' });

    // None of (4), seven of (3): seven potions for the two cells.
    const [first, second] = annotate(activityWith(two), holding([[PRAYER_POTION_3, 7]])).cells;
    expect(first).toMatchObject({ need: 2, have: 7, status: 'otherDose', chosen: null, reason: otherDose });
    expect(second).toMatchObject({ need: 2, have: 7, status: 'otherDose', reason: otherDose });
    expect(reasonSentence(otherDose)).toBe('The wiki lists Prayer potion(4). Found in your synced bank as Prayer potion(3).');
    // The icon is that of the page, which is shown by its four-dose potion.
    expect(first.ref).toEqual(itemView('Prayer potion(4)', PRAYER_POTION_4));

    // One of (4) is short of two; with one of (3) there are two potions. The other dose is named.
    expect(annotate(activityWith(two), holding([[PRAYER_POTION_4, 1], [PRAYER_POTION_3, 1]])).cells[0])
      .toMatchObject({ have: 2, status: 'otherDose', reason: otherDose });
    // The exact dose in full needs no other.
    expect(annotate(activityWith(two), holding([[PRAYER_POTION_4, 2], [PRAYER_POTION_3, 9]])).cells[0])
      .toMatchObject({ have: 2, status: 'owned', reason: reason('INV_WIKI', { have: 2, need: 2 }) });
    // One potion of any dose for two cells is a part.
    expect(annotate(activityWith(two), holding([[PRAYER_POTION_3, 1]])).cells[0])
      .toMatchObject({ have: 1, status: 'partial', reason: reason('INV_PARTIAL', { have: 1, need: 2 }) });
  });

  it('a dose-less name is satisfied by any dose', () => {
    const [cell] = annotate(activityWith('{{Inventory|Prayer potion|Prayer potion}}'), holding([[PRAYER_POTION_3, 7]])).cells;

    expect(cell).toMatchObject({ need: 2, have: 7, status: 'owned', reason: reason('INV_WIKI', { have: 7, need: 2 }) });
    expect(cellOf('Super restore', ofBank('mid'))).toMatchObject({ need: 1, have: 10, status: 'owned' });
  });

  it('a class placeholder takes the first found member in class order', () => {
    const result = annotate(activityWith('{{Inventory|{{Cheap food}}|{{Cheap food}}|{{Cheap prayer}}}}'), ofBank('mid'));
    const [food, , prayer] = result.cells;

    // 200 sharks; Manta ray, Dark crab, Tuna potato, Bluefin, Anglerfish and Sea turtle stand before it.
    expect(food).toEqual({
      raw: '{{Cheap food}}',
      ref: null,
      cls: 'food',
      clsText: 'any good food',
      qty: null,
      noted: false,
      need: 2,
      have: 200,
      status: 'placeholder',
      chosen: itemView('Shark', SHARK),
      reason: reason('INV_PLACEHOLDER', { clsText: 'any good food', chosen: 'Shark' }),
      warning: null,
      held: 1,
      heldAs: null,
      // No stand-in: it is no gear switch the bank lacks (the set alternative plan, 5.1).
      standIn: null,
      coveredBy: null,
      // No switch GearScape adds: the grid is no switches tab's (the plan's 5.4, task 8).
      switchOf: null,
    });
    expect(result.cells[1]).toEqual(food);
    // The bank holds 40 Prayer potion(4) as well: Super restore (10) is the first of its class.
    expect(prayer).toMatchObject({
      cls: 'prayerRestore',
      clsText: 'a prayer restore',
      need: 1,
      have: 10,
      status: 'placeholder',
      chosen: itemView('Super restore', SUPER_RESTORE_4),
      reason: reason('INV_PLACEHOLDER', { clsText: 'a prayer restore', chosen: 'Super restore' }),
    });
    expect(reasonSentence(prayer.reason)).toBe('The wiki says a prayer restore. Super restore was found in your synced bank.');
    expect(result.lines).toEqual([
      { ref: null, clsText: 'any good food', need: 2, have: 200, status: 'placeholder', reason: food.reason, heldAs: null },
      { ref: null, clsText: 'a prayer restore', need: 1, have: 10, status: 'placeholder', reason: prayer.reason, heldAs: null },
    ]);
    // The late bank holds Anglerfish and Manta ray: the Manta ray is first in the class.
    expect(cellOf('{{Cheap food}}', ofBank('late')).chosen).toEqual(itemView('Manta ray', MANTA_RAY));
    // A placeholder is no substitution: Recommended names the member as well.
    expect(cellOf('{{Cheap food}}', ofBank('mid'), { mode: 'recommended' })).toMatchObject({ status: 'placeholder', chosen: itemView('Shark', SHARK) });
  });

  it('a placeholder with nothing found says so', () => {
    // The early bank's food is 150 lobsters and 60 swordfish; Swordfish stands before Lobster.
    expect(cellOf('{{Cheap food}}', ofBank('early'))).toMatchObject({ have: 60, chosen: itemView('Swordfish', SWORDFISH) });

    const none = cellOf('{{Cheap food}}', ofBank('early', [LOBSTER, SWORDFISH]));
    expect(none).toMatchObject({
      need: 1,
      have: 0,
      status: 'placeholder',
      chosen: null,
      reason: reason('INV_PLACEHOLDER_NONE', { clsText: 'any good food' }),
      warning: null,
    });
    expect(reasonSentence(none.reason)).toBe('The wiki says any good food. None was found in your synced bank.');
  });

  it('a MinPrice cell takes the first found of its items', () => {
    const written = '{{MinPrice|format=item|link=n|Anglerfish|Shark|Manta ray}}';
    const clsText = 'Anglerfish or Shark or Manta ray';

    // The mid bank holds no Anglerfish: the Shark is the first of the three it has.
    const mid = cellOf(written, ofBank('mid'));
    expect(mid).toMatchObject({
      raw: written,
      ref: null,
      cls: null,
      clsText,
      need: 1,
      have: 200,
      status: 'placeholder',
      chosen: itemView('Shark', SHARK),
      reason: reason('INV_PLACEHOLDER', { clsText, chosen: 'Shark' }),
    });
    // As written, not in the order of the food class, where the Manta ray comes first.
    expect(cellOf(written, ofBank('late'))).toMatchObject({ have: 400, chosen: itemView('Anglerfish', 13441) });
    // None of the three is found: the best food the bank holds takes the cell.
    expect(cellOf(written, ofBank('early'))).toMatchObject({ have: 60, status: 'placeholder', chosen: itemView('Swordfish', SWORDFISH), reason: reason('INV_PLACEHOLDER', { clsText, chosen: 'Swordfish' }) });
    expect(cellOf(written, ofBank('early', [LOBSTER, SWORDFISH]))).toMatchObject({ have: 0, chosen: null, reason: reason('INV_PLACEHOLDER_NONE', { clsText }) });
  });

  it('a missing consumable is replaced by the best found member of its class', () => {
    const cell = cellOf('Manta ray', ofBank('mid'));

    expect(cell).toMatchObject({
      ref: itemView('Manta ray', MANTA_RAY),
      need: 1,
      // Of the Manta ray itself.
      have: 0,
      status: 'substitute',
      chosen: itemView('Shark', SHARK),
      reason: reason('INV_SUB_CLASS', { wikiItem: 'Manta ray', chosen: 'Shark', clsText: 'food' }),
      warning: null,
    });
    // A part of the item itself comes before any other item: two of five are two of five.
    const partly = annotate(activityWith('{{Inventory|Manta ray|Manta ray|Manta ray|Manta ray|Manta ray}}'), holding([[MANTA_RAY, 2], [SHARK, 100]]));
    expect(partly.cells[0]).toMatchObject({ need: 5, have: 2, status: 'partial', chosen: null });
  });

  it('a super antifire is replaced by an antifire with the shield warning', () => {
    // The mid bank holds 8 Extended antifire(4) and no super antifire.
    const cell = cellOf('Extended super antifire(4)', ofBank('mid'));
    expect(cell).toMatchObject({
      status: 'substitute',
      chosen: itemView('Extended antifire', EXTENDED_ANTIFIRE_4),
      reason: reason('INV_SUB_CLASS', { wikiItem: 'Extended super antifire(4)', chosen: 'Extended antifire', clsText: 'antifire potion' }),
      warning: reason('INV_NEEDS_SHIELD', { chosen: 'Extended antifire' }),
    });
    expect(reasonSentence(cell.warning)).toBe('Extended antifire gives full dragonfire protection only together with an anti-dragon shield or dragonfire shield.');

    // A member of its own class comes before the fallback, and needs no shield.
    expect(cellOf('Extended super antifire(4)', holding([[SUPER_ANTIFIRE_4, 3], [EXTENDED_ANTIFIRE_4, 8]]))).toMatchObject({
      status: 'substitute',
      chosen: itemView('Super antifire potion', SUPER_ANTIFIRE_4),
      reason: reason('INV_SUB_CLASS', { wikiItem: 'Extended super antifire(4)', chosen: 'Super antifire potion', clsText: 'dragonfire immunity' }),
      warning: null,
    });
    // The other way round the stronger potion stands in, without a word of warning.
    expect(cellOf('Extended antifire(4)', ofBank('late'))).toMatchObject({
      status: 'substitute',
      chosen: itemView('Extended super antifire', EXTENDED_SUPER_ANTIFIRE_4),
      reason: reason('INV_SUB_CLASS', { wikiItem: 'Extended antifire(4)', chosen: 'Extended super antifire', clsText: 'dragonfire immunity' }),
      warning: null,
    });
  });

  it('an anti-venom is replaced by the best poison cure held, which says that it takes two doses, and a poison cure by an anti-venom', () => {
    expect(cellOf('Anti-venom+(4)', holding([[ANTIDOTE_PP_4, 6], [SUPERANTIPOISON_4, 4]]))).toMatchObject({
      status: 'substitute',
      chosen: itemView('Antidote++', ANTIDOTE_PP_4),
      reason: reason('INV_SUB_CLASS', { wikiItem: 'Anti-venom+(4)', chosen: 'Antidote++', clsText: 'poison protection' }),
      warning: reason('INV_VENOM_TO_POISON', { chosen: 'Antidote++' }),
    });
    expect(cellOf('Anti-venom+(4)', holding([[SUPERANTIPOISON_4, 4]]))).toMatchObject({
      status: 'substitute',
      chosen: itemView('Superantipoison', SUPERANTIPOISON_4),
      warning: reason('INV_VENOM_TO_POISON', { chosen: 'Superantipoison' }),
    });
    expect(cellOf('Superantipoison(4)', holding([[ANTI_VENOM_PLUS_4, 4]]))).toMatchObject({ status: 'substitute', chosen: itemView('Anti-venom+', ANTI_VENOM_PLUS_4), warning: null });
    // The mid bank holds Antidote++(4).
    expect(cellOf('Extended anti-venom+', ofBank('mid'))).toMatchObject({ status: 'substitute', chosen: itemView('Antidote++', ANTIDOTE_PP_4) });
  });

  it('a blighted item is replaced by its plain version, never the reverse', () => {
    // The item slice has no blighted item: one row is added to it.
    const blighted = { page: 'Blighted manta ray', sub: 'Blighted manta ray', name: 'Blighted manta ray', ids: [BLIGHTED_MANTA_RAY], anchor: null, isDefault: true, tradeable: true };
    const withBlighted = buildWikiItemIndex({ itemRows: [...itemRows(), blighted], equipment: equipment(), aliases: aliases(), mapping: mapping() });
    const env = { ...activityEnv(), index: withBlighted };
    const more = { index: withBlighted, classIndex: buildClassIndex(tables().consumableClasses, withBlighted) };
    const cell = (written, account) => {
      const ctx = contextFor(account, more);
      return annotate(activityWith(`{{Inventory|${written}}}`, { env }), account, { ctx }).cells[0];
    };

    expect(cell('Blighted manta ray', holding([[MANTA_RAY, 20], [SHARK, 100]]))).toMatchObject({
      have: 0,
      status: 'substitute',
      chosen: { wikiName: 'Manta ray', kind: 'item', id: MANTA_RAY },
      reason: reason('INV_SUB_CLASS', { wikiItem: 'Blighted manta ray', chosen: 'Manta ray', clsText: 'food' }),
      warning: null,
    });
    // Without the plain version, the best food there is: the cell is food for the fight.
    expect(cell('Blighted manta ray', holding([[SHARK, 100]]))).toMatchObject({
      status: 'substitute', chosen: { wikiName: 'Shark', id: SHARK }, reason: reason('INV_SUB_CLASS', { wikiItem: 'Blighted manta ray', chosen: 'Shark', clsText: 'food' }),
    });
    expect(cell('Blighted manta ray', holding([[BLIGHTED_MANTA_RAY, 5]]))).toMatchObject({ status: 'owned', have: 5 });
    // A blighted item works in the Wilderness only, and stands in for nothing.
    expect(cell('Manta ray', holding([[BLIGHTED_MANTA_RAY, 50]]))).toMatchObject({ status: 'missing', chosen: null, reason: reason('INV_MISSING', { item: 'Manta ray', price: midPrice(prices()[MANTA_RAY]) }) });
    expect(cell('{{Cheap food}}', holding([[BLIGHTED_MANTA_RAY, 50]]))).toMatchObject({ chosen: null, reason: reason('INV_PLACEHOLDER_NONE', { clsText: 'any good food' }) });
  });

  it('a missing Cooked karambwan gives its cell to the best food, and a Saradomin brew has no stand-in', () => {
    // The mid bank without its karambwans: sharks, prayer potions and super restores are left.
    const account = ofBank('mid', [COOKED_KARAMBWAN]);

    expect(cellOf('Cooked karambwan', account)).toMatchObject({
      have: 0,
      status: 'substitute',
      chosen: itemView('Shark', SHARK),
      reason: reason('INV_SUB_CLASS', { wikiItem: 'Cooked karambwan', chosen: 'Shark', clsText: 'food' }),
    });
    expect(cellOf('Cooked karambwan', ofBank('mid'))).toMatchObject({ have: 80, status: 'owned' });
    // A brew is in no class: nothing is said to stand in for it, and its slot holds food.
    const brew = annotate(activityWith('{{Inventory|Saradomin brew(4)}}'), account);
    expect(brew.cells[0]).toMatchObject({
      have: 0, status: 'spare', chosen: itemView('Shark', SHARK), held: 1, reason: reason('INV_SPARE', { wikiItem: 'Saradomin brew(4)', chosen: 'Shark', why: 'none' }),
    });
    expect(brew.lines).toEqual([
      { ref: itemView('Saradomin brew(4)', SARADOMIN_BREW_4), clsText: null, need: 1, have: 0, status: 'missing', reason: reason('INV_MISSING', { item: 'Saradomin brew(4)', price: midPrice(prices()[SARADOMIN_BREW_4]) }), heldAs: null },
      { ref: itemView('Shark', SHARK), clsText: null, need: null, have: null, status: 'spare', fills: true, reason: brew.cells[0].reason, heldAs: null },
    ]);
    // A bank without food leaves the cell as it is.
    expect(cellOf('Saradomin brew(4)', holding([[SUPER_RESTORE_4, 10]]))).toMatchObject({ status: 'missing', chosen: null, held: 0 });
  });

  it('a gear switch is found, replaced from the special list, or missing', () => {
    const table = () => activityWith('{{Inventory|Dragon claws|Abyssal whip|Bandos godsword}}', {
      slots: { weapon: ['Abyssal whip'], special: ['Dragon claws', 'Voidwaker'] },
    });
    const gearSwitch = reason('INV_SWITCH');

    // Found: the claws. The one whip is in the hand, so its cell has nothing to carry.
    const found = annotate(table(), holding([[ABYSSAL_WHIP], [DRAGON_CLAWS]])).cells;
    expect(found[0]).toMatchObject({ ref: itemView('Dragon claws', DRAGON_CLAWS), need: 1, have: 1, status: 'owned', chosen: null, reason: gearSwitch });
    expect(found[1]).toMatchObject({
      need: 1, have: 1, status: 'covered', held: 0, coveredBy: { ownedId: ABYSSAL_WHIP, wikiName: 'Abyssal whip', by: 'worn' }, reason: reason('INV_COVERED', { wikiItem: 'Abyssal whip', by: 'Abyssal whip', how: 'worn' }),
    });
    expect(reasonSentence(found[1].reason)).toBe('This setup wears Abyssal whip.');
    // A second whip is not packed beside the one in the hand.
    expect(annotate(table(), holding([[ABYSSAL_WHIP, 2], [DRAGON_CLAWS]])).cells[1]).toMatchObject({ status: 'covered', held: 0 });
    // Not found, and packed for its special attack: the claws, which the grid holds, are the special-attack
    // weapon the bank has for it.
    expect(found[2]).toMatchObject({ have: 0, status: 'covered', chosen: null, coveredBy: { ownedId: DRAGON_CLAWS, by: 'grid' } });
    expect(reasonSentence(found[2].reason)).toBe('Dragon claws is packed already and does the job of Bandos godsword.');

    // The claws are on the table's special list (row 1), and the Voidwaker of its row 2 is found.
    // The setup carries it (Selection.special), so it stands in as the weapon already carried
    // (the set alternative plan, D4: the role special, of the kind carried).
    const replacedAll = annotate(table(), holding([[ABYSSAL_WHIP], [VOIDWAKER]]));
    const replaced = replacedAll.cells;
    expect(replaced[0]).toMatchObject({
      have: 0,
      status: 'substitute',
      chosen: itemView('Voidwaker', VOIDWAKER),
      reason: reason('INV_SWITCH_ROLE', { wikiItem: 'Dragon claws', chosen: 'Voidwaker', kind: 'carried', variant: 'Setup 1' }),
      warning: null,
      held: 1,
      standIn: { kind: 'carried', variantId: 'Synthetic#g0', slot: 'weapon', cls: 'melee', ownedId: VOIDWAKER },
    });
    expect(replaced[2]).toMatchObject({ status: 'covered', chosen: null, standIn: null });
    // The Voidwaker the setup carries has no line of its own: a cell's chosen is that weapon.
    expect(replacedAll.lines.map((line) => [line.ref.wikiName, line.status])).toEqual([['Dragon claws', 'substitute'], ['Abyssal whip', 'covered'], ['Bandos godsword', 'covered']]);
    // The claws stay among what was not found.
    expect(replacedAll.notFound.map((entry) => entry.raw)).toEqual(['Dragon claws', 'Bandos godsword']);
    // Without a role book (a call that asks for no stand-ins) nothing stands in.
    const [variant] = table().variants;
    const ctx = contextFor(holding([[ABYSSAL_WHIP], [VOIDWAKER]]));
    const bare = annotateInventory(variant.inventories[0], ctx, callFor(table(), variant), { mode: 'bank', special: selectSlots(ctx, callFor(table(), variant)).special });
    expect(bare.cells[0]).toMatchObject({ status: 'missing', chosen: null, standIn: null, reason: reason('INV_SWITCH_MISSING', { item: 'Dragon claws' }) });

    // Nothing of the special list is found.
    const missing = annotate(table(), holding([[ABYSSAL_WHIP]])).cells;
    expect(missing[0]).toMatchObject({ status: 'missing', chosen: null, reason: reason('INV_SWITCH_MISSING', { item: 'Dragon claws' }) });
    // The mid bank holds none of the list, and a Dragon dagger, which the wiki's tables list as a
    // special-attack weapon for other fights.
    expect(annotate(table(), ofBank('mid')).cells[0]).toMatchObject({
      status: 'substitute', chosen: { wikiName: 'Dragon dagger(p++)' }, reason: reason('INV_SWITCH_ROLE', { wikiItem: 'Dragon claws', chosen: 'Dragon dagger(p++)', kind: 'anySpecial' }),
      standIn: { kind: 'anySpecial', variantId: null, slot: 'weapon', cls: 'melee' },
    });
    // A switch is never said to be replaced by a consumable: where no weapon is free, its slot holds food.
    expect(annotate(table(), holding([[ABYSSAL_WHIP], [SHARK, 10]])).cells[0]).toMatchObject({
      status: 'spare', chosen: itemView('Shark', SHARK), standIn: null, reason: reason('INV_SPARE', { wikiItem: 'Dragon claws', chosen: 'Shark', why: 'none' }),
    });
  });

  it('a stack of a gear switch that is held in part is partly found', () => {
    // Darts are a weapon: 200 of the 500 the wiki packs.
    const table = activityWith('{{Inventory|Dragon dart\\500}}', { slots: { weapon: ['Abyssal whip'] } });
    const darts = (qty) => annotate(table, holding([[ABYSSAL_WHIP], [DRAGON_DART, qty]])).cells[0];
    expect(darts(200)).toMatchObject({
      need: 500,
      have: 200,
      status: 'partial',
      reason: reason('INV_PARTIAL', { have: 200, need: 500 }),
    });
    expect(darts(2000)).toMatchObject({ have: 2000, status: 'owned', reason: reason('INV_SWITCH') });
    // A setup that throws them wears the whole stack: there is none left to carry.
    expect(cellOf('Dragon dart\\500', holding([[DRAGON_DART, 200]]))).toMatchObject({ have: 200, status: 'covered', held: 0, coveredBy: { ownedId: DRAGON_DART, by: 'worn' } });
  });

  it('Recommended mode does not replace a gear switch from the special list', () => {
    const table = activityWith('{{Inventory|Dragon claws|Abyssal whip|Bandos godsword}}', {
      slots: { weapon: ['Abyssal whip'], special: ['Dragon claws', 'Voidwaker'] },
    });
    const account = holding([[ABYSSAL_WHIP], [VOIDWAKER]]);
    expect(annotate(table, account).cells[0].status).toBe('substitute');

    const [claws, whip] = annotate(table, account, { mode: 'recommended' }).cells;
    expect(claws).toMatchObject({ have: 0, status: 'missing', chosen: null, reason: reason('INV_SWITCH_MISSING', { item: 'Dragon claws' }) });
    expect(whip).toMatchObject({ status: 'owned', reason: reason('INV_SWITCH') });
    // Not even when the found weapons are handed over by mistake.
    const [variant] = table.variants;
    const ctx = contextFor(account);
    const forced = annotateInventory(variant.inventories[0], ctx, callFor(table, variant), { mode: 'recommended', special: selectSlots(ctx, callFor(table, variant)).special });
    expect(forced.cells[0]).toMatchObject({ status: 'missing', chosen: null });
  });

  it('a Divine rune pouch satisfies a Rune pouch cell; a Rune pouch only partly satisfies a Divine one', () => {
    // The late bank holds a Divine rune pouch, the mid bank a Rune pouch, the early bank neither.
    const divineForRune = cellOf('Rune pouch', ofBank('late'));
    expect(divineForRune).toMatchObject({
      need: 1,
      have: 1,
      status: 'owned',
      chosen: null,
      reason: reason('INV_DOSE', { wikiItem: 'Rune pouch', found: 'Divine rune pouch' }),
    });
    expect(reasonSentence(divineForRune.reason)).toBe('The wiki lists Rune pouch. Found in your synced bank as Divine rune pouch.');

    expect(cellOf('Rune pouch', ofBank('mid'))).toMatchObject({ have: 1, status: 'owned', reason: reason('INV_WIKI', { have: 1, need: 1 }) });
    // The plain pouch that was found is counted and named: never "only 0 found" beside the mark "partly found".
    const runeForDivine = cellOf('Divine rune pouch', ofBank('mid'));
    expect(runeForDivine).toMatchObject({ need: 1, have: 1, status: 'partial', reason: reason('INV_DOSE', { wikiItem: 'Divine rune pouch', found: 'Rune pouch' }) });
    expect(reasonSentence(runeForDivine.reason)).toBe('The wiki lists Divine rune pouch. Found in your synced bank as Rune pouch.');
    expect(runeForDivine.warning).toBeNull();
    expect(cellOf('Divine rune pouch', ofBank('late'))).toMatchObject({ have: 1, status: 'owned', reason: reason('INV_WIKI', { have: 1, need: 1 }) });
    // Both held: the pouch the wiki names is the one that counts.
    expect(cellOf('Rune pouch', holding([[RUNE_POUCH], [DIVINE_RUNE_POUCH]]))).toMatchObject({ status: 'owned', reason: reason('INV_WIKI', { have: 1, need: 1 }) });
    // Neither: a pouch cannot be bought, so no price is given.
    const unfed = ofBank('early', [LOBSTER, SWORDFISH]);
    expect(cellOf('Rune pouch', unfed)).toMatchObject({ have: 0, status: 'missing', reason: reason('INV_MISSING', { item: 'Rune pouch' }) });
    expect(cellOf('Divine rune pouch', unfed)).toMatchObject({ status: 'missing', reason: reason('INV_MISSING', { item: 'Divine rune pouch' }) });
    // With food in the bank its slot holds some.
    expect(cellOf('Rune pouch', ofBank('early'))).toMatchObject({ have: 0, status: 'spare', chosen: itemView('Swordfish', SWORDFISH) });
  });

  it('another version of the item on the same page is named, not called a part', () => {
    // "Rune pouch (l)" is the pouch kept on death: a version of the page, under another name.
    expect(cellOf('Rune pouch', holding([[RUNE_POUCH_LOCKED]]))).toMatchObject({
      need: 1,
      have: 1,
      status: 'owned',
      reason: reason('INV_DOSE', { wikiItem: 'Rune pouch', found: 'Rune pouch (l)' }),
    });
  });

  it('the two-potion member takes two cells, one for each potion, and is named as the amendment names it', () => {
    const held = [[SUPER_ATTACK_4, 4], [SUPER_STRENGTH_4, 4]];
    const cellsOf = (n, account) => annotate(activityWith(`{{Inventory|${Array.from({ length: n }, () => 'Super combat potion(4)').join('|')}}}`), holding(account)).cells.slice(0, n);

    const both = cellsOf(3, held);
    for (const cell of both) {
      expect(cell).toMatchObject({
        have: 0,
        status: 'substitute',
        held: 1,
        reason: reason('INV_SUB_CLASS', { wikiItem: 'Super combat potion(4)', chosen: 'Super attack with Super strength', clsText: 'melee boost' }),
        warning: null,
      });
    }
    // Each cell holds one potion, by turns, and is drawn as it.
    expect(both.map((cell) => cell.chosen)).toEqual([itemView('Super attack', SUPER_ATTACK_4), itemView('Super strength', SUPER_STRENGTH_4), itemView('Super attack', SUPER_ATTACK_4)]);
    // Where one potion runs out the other fills the cells that are left.
    expect(cellsOf(4, [[SUPER_ATTACK_4, 1], [SUPER_STRENGTH_4, 4]]).map((cell) => cell.chosen.wikiName)).toEqual(['Super attack', 'Super strength', 'Super strength', 'Super strength']);
    // One cell cannot hold two potions: the next of the class, else the one that raises the damage.
    expect(cellOf('Super combat potion(4)', holding([...held, [COMBAT_POTION_4, 1]])).chosen).toEqual(itemView('Combat potion', COMBAT_POTION_4));
    expect(cellOf('Super combat potion(4)', holding(held)).chosen).toEqual(itemView('Super strength', SUPER_STRENGTH_4));
    // One of the two is no member. Super strength by itself is offered after every member of the class;
    // Super attack by itself raises no damage, and is not.
    expect(cellOf('Super combat potion(4)', holding([[SUPER_STRENGTH_4, 4]]))).toMatchObject({
      status: 'substitute', chosen: itemView('Super strength', SUPER_STRENGTH_4), reason: reason('INV_SUB_CLASS', { wikiItem: 'Super combat potion(4)', chosen: 'Super strength', clsText: 'melee boost' }),
    });
    expect(cellOf('Super combat potion(4)', holding([[COMBAT_POTION_4, 1], [SUPER_STRENGTH_4, 4]])).chosen).toEqual(itemView('Combat potion', COMBAT_POTION_4));
    expect(cellOf('Super combat potion(4)', holding([[SUPER_ATTACK_4, 4]]))).toMatchObject({
      status: 'missing',
      chosen: null,
      reason: reason('INV_MISSING', { item: 'Super combat potion(4)', price: midPrice(prices()[12695]) }),
    });
  });

  it('with an unknown bank nothing is annotated', () => {
    const vorkath = activity('Vorkath/Strategies');
    const [variant] = vorkath.variants;
    const [grid] = variant.inventories;
    expect(variant.id).toBe('Vorkath/Strategies#g0');
    // No section at all, and an account whose inventory is known while its bank is not.
    for (const account of [accountWith({}), accountWith({ inventory: bank('mid'), equipment: [] })]) {
      const ctx = contextFor(account);
      expect(ctx.ownership.bankKnown).toBe(false);
      for (const mode of ['bank', 'recommended']) {
        const result = annotateInventory(grid, ctx, callFor(vorkath, variant), { mode, special: [] });

        expect(result).toMatchObject({ label: 'Ranged (crossbow)', source: 'wiki', annotated: false, why: 'bankUnknown', lines: [], overflow: [] });
        expect(result.cells).toHaveLength(28);
        result.cells.forEach((cell, i) => {
          for (const field of STATUS_FIELDS) expect(cell[field], `${mode}, slot ${i + 1}: ${field}`).toBeNull();
          // The wiki's own words stay, in wiki order.
          expect([cell.raw, cell.qty, cell.noted, cell.cls], `${mode}, slot ${i + 1}`).toEqual([grid.cells[i].raw, grid.cells[i].qty, grid.cells[i].noted, grid.cells[i].cls]);
        });
        expect(result.cells[0].ref).toEqual(itemView('Diamond dragon bolts (e)', 21946));
        expect(result.cells[5]).toMatchObject({ raw: '{{Cheap prayer}}', ref: null, cls: 'prayerRestore', clsText: 'a prayer restore' });
        // The pouch says what the wiki puts in it, and nothing of what was found.
        expect(result.runePouch).toEqual({
          runes: [
            { ref: itemView('Law rune', LAW_RUNE), qty: null, need: 1, have: null },
            { ref: itemView('Dust rune', 4696), qty: null, need: 1, have: null },
            { ref: itemView('Chaos rune', 562), qty: null, need: 1, have: null },
          ],
          pouchFound: null,
          reason: reason('INV_RUNES', { runes: ['Law rune', 'Dust rune', 'Chaos rune'] }),
        });
        expect(everyReason(result).map((entry) => entry.code)).toEqual(['INV_RUNES']);
        expect(JSON.stringify(result)).not.toMatch(/price/i);
      }
    }
  });

  it('with a partial index nothing is annotated and supplyGaps is empty', () => {
    // The app before the item-index dataset has arrived: item pages such as "Prayer potion"
    // resolve to nothing, so the 40 Prayer potion(4) and 200 sharks of the mid bank match no cell.
    const partial = buildWikiItemIndex({ itemRows: null, equipment: equipment(), aliases: aliases(), mapping: mapping() });
    expect(partial.partial).toBe(true);
    const env = { ...activityEnv(), index: partial };
    const vorkath = buildActivity({
      id: 'boss:vorkath',
      kind: 'boss',
      title: 'Vorkath',
      pages: [{ page: parsePage(pageEntry('Vorkath/Strategies')), role: 'strategy' }],
      monsters: [],
      slayer: null,
    }, env);
    const [variant] = vorkath.variants;
    const account = ofBank('mid');
    const ctx = contextFor(account, { index: partial, classIndex: buildClassIndex(tables().consumableClasses, partial) });
    expect(ctx.ownership.bankKnown).toBe(true);
    expect(ctx.ownership.qty(PRAYER_POTION_4)).toBe(40);

    for (const mode of ['bank', 'recommended']) {
      const result = annotateInventory(variant.inventories[0], ctx, callFor(vorkath, variant), { mode, special: [] });
      expect(result).toMatchObject({ annotated: false, why: 'noItemIndex', lines: [] });
      expect(result.cells).toHaveLength(28);
      for (const cell of result.cells) for (const field of STATUS_FIELDS) expect(cell[field], `${mode}: ${cell.raw}: ${field}`).toBeNull();
      expect(result.runePouch).toMatchObject({ pouchFound: null });
      expect(result.runePouch.runes.map((rune) => rune.have)).toEqual([null, null, null]);
    }
    // Not "a prayer restore", and not "any good food": the bank holds both.
    expect(supplyGaps(ctx, callFor(vorkath, variant))).toEqual([]);

    // An unknown bank comes first when both hold.
    const neither = contextFor(accountWith({}), { index: partial, classIndex: ctx.classIndex });
    expect(annotateInventory(variant.inventories[0], neither, callFor(vorkath, variant), { mode: 'bank', special: [] })).toMatchObject({ annotated: false, why: 'bankUnknown' });
  });

  it('rune pouch runes carry have and need', () => {
    const table = activityWith('{{Inventory|Rune pouch}}', { pouch: '{{Rune pouch|Death rune\\1000|Blood rune|Law rune}}' });
    const { runePouch } = annotate(table, holding([[RUNE_POUCH], [DEATH_RUNE, 600], [LAW_RUNE, 50]]));

    expect(runePouch).toEqual({
      runes: [
        // A stack amount is the need, and a rune without one needs 1. The amount the wiki gives is
        // kept as it is, null where it gives none: nothing shows an amount the wiki did not give.
        { ref: itemView('Death rune', DEATH_RUNE), qty: 1000, need: 1000, have: 600 },
        { ref: itemView('Blood rune', 565), qty: null, need: 1, have: 0 },
        { ref: itemView('Law rune', LAW_RUNE), qty: null, need: 1, have: 50 },
      ],
      pouchFound: 'rune',
      reason: reason('INV_RUNES', { runes: ['Death rune', 'Blood rune', 'Law rune'] }),
    });
    expect(reasonSentence(runePouch.reason)).toBe('Runes the wiki puts in the rune pouch: Death rune, Blood rune, Law rune.');
    // An inventory without a pouch template has no pouch block.
    expect(annotate(activityWith('{{Inventory|Rune pouch}}'), ofBank('mid')).runePouch).toBeNull();
  });

  it('rune pouch pouchFound', () => {
    const table = activityWith('{{Inventory|Shark}}', { pouch: '{{Rune pouch|Death rune|Blood rune}}' });
    const pouchFound = (account) => annotate(table, account).runePouch.pouchFound;

    expect(pouchFound(ofBank('mid'))).toBe('rune');
    expect(pouchFound(ofBank('late'))).toBe('divine');
    expect(pouchFound(ofBank('early'))).toBe(false);
    expect(pouchFound(holding([[RUNE_POUCH], [DIVINE_RUNE_POUCH]]))).toBe('divine');
    expect(pouchFound(holding([[RUNE_POUCH_LOCKED]]))).toBe('rune');
  });

  it('an unresolved cell is shown as written', () => {
    const written = activityWith('{{Inventory|Dwarven rock cake (cool)|{{Skill clickpic|Prayer}}|Dwarven rock cake (cool)}}');
    // In a bank with food its slot holds some, and says that the item was not matched, not that it was
    // not found.
    const fed = annotate(written, ofBank('mid'));
    expect(fed.cells.slice(0, 3).map((cell) => [cell.status, cell.chosen.wikiName, cell.reason.params.why])).toEqual([['spare', 'Shark', 'unmatched'], ['spare', 'Shark', 'unmatched'], ['spare', 'Shark', 'unmatched']]);
    expect(reasonSentence(fed.cells[0].reason)).toBe('The wiki lists \u201cDwarven rock cake (cool)\u201d, which GearScape could not match to an item. The free slot holds more healing: Shark.');

    const result = annotate(written, holding([[SUPER_RESTORE_4, 1]]));
    const [cake, template] = result.cells;

    expect(cake).toEqual({
      raw: 'Dwarven rock cake (cool)',
      ref: { wikiName: 'Dwarven rock cake (cool)', kind: 'text', id: null, image: null },
      cls: null,
      clsText: null,
      qty: null,
      noted: false,
      need: 2,
      // Not counted: what cannot be matched to an item cannot be looked for.
      have: null,
      status: 'unresolved',
      chosen: null,
      reason: reason('INV_UNRESOLVED', { raw: 'Dwarven rock cake (cool)' }),
      warning: null,
      // Nothing of it fills the cell.
      held: 0,
      heldAs: null,
      // No stand-in: it is no gear switch the bank lacks (the set alternative plan, 5.1).
      standIn: null,
      coveredBy: null,
      // No switch GearScape adds: the grid is no switches tab's (the plan's 5.4, task 8).
      switchOf: null,
    });
    expect(template).toMatchObject({ raw: '{{Skill clickpic|Prayer}}', ref: null, need: 1, have: null, status: 'unresolved', reason: reason('INV_UNRESOLVED', { raw: '{{Skill clickpic|Prayer}}' }) });
    expect(result.lines.map((line) => [line.ref?.wikiName ?? null, line.need, line.have, line.status])).toEqual([
      ['Dwarven rock cake (cool)', 2, null, 'unresolved'],
      [null, 1, null, 'unresolved'],
    ]);
    expect(reasonSentence(cake.reason)).toBe('The wiki lists \u201cDwarven rock cake (cool)\u201d. GearScape could not match it to an item.');
  });

  it('a missing item carries its price when prices are known and none when they are not', () => {
    const account = ofBank('early', [LOBSTER, SWORDFISH]);
    // The price of the item the cell names: of the two-dose potion, not of the page's four-dose one.
    const twoDose = index().idsOfName('Extended super antifire(2)');
    expect(twoDose).toEqual([22215]);
    // latest.json: the two-dose potion was last bought at 12,999 and sold at 8,605, so 10,802;
    // the four-dose one at 20,382 and 19,538.
    expect(midPrice(prices()[22215])).toBe(10802);
    expect(midPrice(prices()[EXTENDED_SUPER_ANTIFIRE_4])).toBe(19960);

    const priced = cellOf('Extended super antifire(2)', account);
    expect(priced).toMatchObject({ status: 'missing', reason: reason('INV_MISSING', { item: 'Extended super antifire(2)', price: midPrice(prices()[22215]) }) });
    expect(reasonSentence(priced.reason)).toBe('Extended super antifire(2) was not found in your synced bank. Grand Exchange price: about 10.8K.');

    // The price data has not arrived.
    const unpriced = cellOf('Extended super antifire(2)', account, { ctx: contextFor(account, { prices: null }) });
    expect(unpriced.reason).toEqual(reason('INV_MISSING', { item: 'Extended super antifire(2)' }));
    expect(reasonSentence(unpriced.reason)).toBe('Extended super antifire(2) was not found in your synced bank.');
    // An item nobody trades has no price entry.
    expect(prices()[RUNE_POUCH]).toBeUndefined();
    expect(cellOf('Rune pouch', account).reason.params).toEqual({ item: 'Rune pouch' });
  });

  it('Recommended mode does not substitute', () => {
    const written = '{{Inventory|Manta ray|Extended super antifire(4)|Anti-venom+(4)|Super combat potion(4)}}';
    const account = holding([[SHARK, 100], [EXTENDED_ANTIFIRE_4, 8], [ANTIDOTE_PP_4, 6], [SUPER_ATTACK_4, 4], [SUPER_STRENGTH_4, 4]]);
    expect(annotate(activityWith(written), account).cells.slice(0, 4).map((cell) => cell.status)).toEqual(['substitute', 'substitute', 'substitute', 'substitute']);

    const result = annotate(activityWith(written), account, { mode: 'recommended' });
    for (const cell of result.cells.slice(0, 4)) {
      expect(cell, cell.raw).toMatchObject({ have: 0, status: 'missing', chosen: null, warning: null });
      expect(cell.reason.code, cell.raw).toBe('INV_MISSING');
    }
    expect(result.lines.map((line) => line.status)).toEqual(['missing', 'missing', 'missing', 'missing']);
    // What is found is found in either mode.
    expect(annotate(activityWith('{{Inventory|Shark}}'), account, { mode: 'recommended' }).cells[0]).toMatchObject({ have: 100, status: 'owned' });
  });

  it('an overflow cell is annotated and the grid keeps 28 cells', () => {
    // A 29th and a 30th parameter, as ten of the wiki's inventories have one.
    const result = annotate(activityWith('{{Inventory|1=Shark|28=Cooked karambwan|29=Shark|30=Manta ray}}'), ofBank('mid'));

    expect(result.cells).toHaveLength(28);
    expect(result.cells[0]).toMatchObject({ raw: 'Shark', need: 2, have: 200, status: 'owned' });
    expect(result.cells.slice(1, 27)).toEqual(Array(26).fill(null));
    expect(result.cells[27]).toMatchObject({ raw: 'Cooked karambwan', status: 'owned' });
    expect(result.overflow).toHaveLength(2);
    // The shark of slot 29 is counted with the one of slot 1.
    expect(result.overflow[0]).toEqual(result.cells[0]);
    expect(result.overflow[1]).toMatchObject({ raw: 'Manta ray', status: 'substitute', chosen: itemView('Shark', SHARK) });
    expect(result.lines.map((line) => [line.ref.wikiName, line.need])).toEqual([['Shark', 2], ['Cooked karambwan', 1], ['Manta ray', 1]]);
  });

  it('found special-attack weapons are added as lines, not as cells', () => {
    const table = activityWith('{{Inventory|Dragon claws|Shark}}', { slots: { weapon: ['Abyssal whip'], special: ['Dragon claws', 'Voidwaker', 'Bandos godsword'] } });
    const account = holding([[ABYSSAL_WHIP], [DRAGON_CLAWS], [VOIDWAKER], [SHARK, 10]]);
    const result = annotate(table, account);

    expect(result.cells.filter(Boolean)).toHaveLength(2);
    expect(result.lines).toEqual([
      { ref: itemView('Dragon claws', DRAGON_CLAWS), clsText: null, need: 1, have: 1, status: 'owned', reason: reason('INV_SWITCH'), heldAs: null },
      { ref: itemView('Shark', SHARK), clsText: null, need: 1, have: 10, status: 'owned', reason: reason('INV_WIKI', { have: 10, need: 1 }), heldAs: null },
      // The Voidwaker is found and no cell names it. The claws have their line; the godsword is not found.
      { ref: itemView('Voidwaker', VOIDWAKER), clsText: null, need: 1, have: 1, status: 'owned', reason: reason('INV_SWITCH'), heldAs: null },
    ]);
    // Recommended carries nothing that the wiki's grid does not hold, whatever it is handed.
    expect(annotate(table, account, { mode: 'recommended' }).lines.map((line) => line.ref.wikiName)).toEqual(['Dragon claws', 'Shark']);
    const [variant] = table.variants;
    const ctx = contextFor(account);
    const call = callFor(table, variant);
    const handed = annotateInventory(variant.inventories[0], ctx, call, { mode: 'recommended', special: selectSlots(ctx, call).special });
    expect(handed.lines.map((line) => line.ref.wikiName)).toEqual(['Dragon claws', 'Shark']);
  });

  it('the weapon in hand gets no line among the carried weapons', () => {
    // The whip is the weapon of the table and stands on its special-attack list too.
    const slots = { weapon: ['Abyssal whip'], special: ['Abyssal whip', 'Dragon claws'] };
    const table = activityWith('{{Inventory|Shark}}', { slots });
    const names = (result) => result.lines.map((line) => [line.ref.wikiName, line.status, line.have]);

    // One whip: it is worn, and is no "gear switch" besides.
    expect(names(annotate(table, holding([[ABYSSAL_WHIP], [DRAGON_CLAWS], [SHARK, 10]])))).toEqual([['Shark', 'owned', 10], ['Dragon claws', 'owned', 1]]);
    expect(names(annotate(table, holding([[ABYSSAL_WHIP], [SHARK, 10]])))).toEqual([['Shark', 'owned', 10]]);
    // Two whips: one in hand, one to carry.
    expect(names(annotate(table, holding([[ABYSSAL_WHIP, 2], [SHARK, 10]])))).toEqual([['Shark', 'owned', 10], ['Abyssal whip', 'owned', 2]]);

    // A switch of the wiki's inventory that is on the special list is not replaced by the
    // weapon in hand: the claws are not found, and the one whip, the best there is for their job, is
    // worn. The slot holds food.
    const packed = activityWith('{{Inventory|Dragon claws|Shark}}', { slots });
    const result = annotate(packed, holding([[ABYSSAL_WHIP], [SHARK, 10]]));
    expect(result.cells[0]).toMatchObject({
      status: 'spare', standIn: null, coveredBy: { ownedId: ABYSSAL_WHIP, by: 'worn' }, reason: reason('INV_SPARE', { wikiItem: 'Dragon claws', chosen: 'Shark', why: 'worn', by: 'Abyssal whip' }),
    });
    expect(reasonSentence(result.cells[0].reason)).toBe('This setup wears Abyssal whip, which does the job of Dragon claws. The free slot holds more healing: Shark.');
  });

  it('says nothing of a class the table does not have', () => {
    // A context without the class table: a placeholder is then a cell the app cannot match.
    const account = ofBank('mid');
    const ctx = contextFor(account, { classIndex: null });
    const result = annotate(activityWith('{{Inventory|{{Cheap food}}|Manta ray}}'), account, { ctx });

    expect(result.cells[0]).toMatchObject({ cls: 'food', clsText: null, have: null, status: 'unresolved', reason: reason('INV_UNRESOLVED', { raw: '{{Cheap food}}' }) });
    expect(result.cells[1]).toMatchObject({ status: 'missing', chosen: null });
    expect(supplyGaps(ctx, callFor(activity('Vorkath/Strategies'), activity('Vorkath/Strategies').variants[0]))).toEqual([]);
  });

  it('annotates the inventory of Vorkath for the mid bank', () => {
    const vorkath = activity('Vorkath/Strategies');
    const [variant] = vorkath.variants;
    const ctx = contextFor(ofBank('mid'));
    const call = callFor(vorkath, variant);
    const { special, roles } = onScreen(ctx, call);
    expect(special.map((entry) => entry.ref.wikiName)).toEqual(['Toxic blowpipe']);
    const result = annotateInventory(variant.inventories[0], ctx, call, { mode: 'bank', special, roles });

    expect(result.cells.map((cell) => cell.status)).toEqual([
      // Diamond dragon bolts (e): part 2 of the Ranged ammo row 1 ("Ruby dragon bolts (e) +
      // Diamond dragon bolts (e)"). The setup wears the stack of its Ruby bolts (e) (row 2), and
      // the Diamond bolts (e) beside them in that row stand in (the kind row), fired by the Rune
      // crossbow it wears.
      'substitute',
      // Divine ranging potion(3), Extended super antifire(2), Extended anti-venom+: the bank's
      // Ranging potion, Extended antifire and Antidote++ stand in.
      'substitute', 'substitute', 'substitute',
      // Zaryte crossbow, which only the special list names (row 1): the blowpipe of its row 2,
      // which the setup carries, stands in.
      'substitute',
      'placeholder', 'placeholder', 'placeholder',
      'owned',
      'placeholder', 'placeholder', 'placeholder', 'placeholder', 'placeholder',
      'owned', 'owned', 'owned', 'owned', 'owned', 'owned', 'owned', 'owned', 'owned', 'owned',
      // Divine rune pouch: the bank holds the plain pouch.
      'partial',
      // Guthix rest, in no class: the bank's Shark in their slots.
      'spare', 'spare', 'spare',
    ]);
    expect(result.cells[25]).toMatchObject({ chosen: itemView('Shark', SHARK), need: 3, have: 0, held: 1, reason: reason('INV_SPARE', { wikiItem: 'Guthix rest', chosen: 'Shark', why: 'none' }) });
    expect(result.cells[0]).toMatchObject({
      chosen: itemView('Diamond bolts (e)', 9243),
      reason: reason('INV_SWITCH_ROLE', { wikiItem: 'Diamond dragon bolts (e)', chosen: 'Diamond bolts (e)', kind: 'row', slot: 'ammo', cls: 'ranged', variant: 'Ranged' }),
      standIn: { kind: 'row', variantId: 'Vorkath/Strategies#g0', slot: 'ammo', cls: 'ranged', ownedId: 9243 },
      held: 1,
    });
    expect(result.cells[4]).toMatchObject({
      chosen: itemView('Toxic blowpipe', 12926),
      reason: reason('INV_SWITCH_ROLE', { wikiItem: 'Zaryte crossbow', chosen: 'Toxic blowpipe', kind: 'carried', variant: 'Ranged' }),
      standIn: { kind: 'carried', variantId: 'Vorkath/Strategies#g0', slot: 'weapon', cls: 'ranged', ownedId: 12926 },
    });
    expect(result.cells[2].warning).toEqual(reason('INV_NEEDS_SHIELD', { chosen: 'Extended antifire' }));
    // Eleven karambwans (slot 9 and slots 15 to 24) of the 80 held.
    expect(result.cells[8]).toMatchObject({ need: 11, have: 80 });
    expect(result.lines.map((line) => [line.ref?.wikiName ?? line.clsText, line.need, line.status])).toEqual([
      ['Diamond dragon bolts (e)', 1, 'substitute'],
      ['Divine ranging potion(3)', 1, 'substitute'],
      ['Extended super antifire(2)', 1, 'substitute'],
      ['Extended anti-venom+', 1, 'substitute'],
      ['Zaryte crossbow', 1, 'substitute'],
      ['a prayer restore', 3, 'placeholder'],
      ['Cooked karambwan', 11, 'owned'],
      ['any good food', 5, 'placeholder'],
      ['Divine rune pouch', 1, 'partial'],
      ['Guthix rest', 3, 'missing'],
      // The food in the slots of the Guthix rests; it counts nothing.
      ['Shark', null, 'spare'],
      // The found special-attack weapon stands in for the Zaryte crossbow: no line of its own.
    ]);
    // The wiki's bolts and crossbow stay among what was not found.
    expect(result.notFound.map((entry) => entry.raw)).toEqual(['Diamond dragon bolts (e)', 'Zaryte crossbow', 'Guthix rest', 'Law rune', 'Dust rune', 'Chaos rune']);
    expect(result.runePouch).toMatchObject({ pouchFound: 'rune' });
    expect(result.runePouch.runes.map((rune) => [rune.ref.wikiName, rune.need, rune.have])).toEqual([['Law rune', 1, 0], ['Dust rune', 1, 0], ['Chaos rune', 1, 0]]);
    expect(checkInventory(result, variant.inventories[0], ctx, call, 'bank', { special, roles })).toEqual([]);
    // Plain data, and the same on a second run.
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
    expect(annotateInventory(variant.inventories[0], ctx, call, { mode: 'bank', special, roles })).toEqual(result);
    expect(Object.isFrozen(variant.inventories[0])).toBe(true);
  });

  it('annotates an inventory that belongs to no variant', () => {
    // The unpaired inventories of a page are annotated without a table: nothing is on a special list.
    const yama = activity('Yama/Strategies');
    expect(yama.extras).toHaveLength(1);
    const ctx = contextFor(ofBank('late'));
    const result = annotateInventory(yama.extras[0], ctx, callFor(yama, null), { mode: 'bank', special: [] });

    expect(result.annotated).toBe(true);
    expect(result.cells).toHaveLength(28);
    expect(result.cells.filter(Boolean).every((cell) => cell.status !== null && cell.reason !== null)).toBe(true);
    expect(result.cells.map((cell) => cell?.raw ?? null)).toEqual(yama.extras[0].cells.map((cell) => cell?.raw ?? null));
  });
});

// Switches from the bank (the set alternative plan, D1 to D9 and its 5.1): a gear-switch cell
// whose item is not found takes a stand-in that the page's tables name for it, from the role book
// of the setup on screen. The bank of the Sire is invented for the test, as in switches.test.js.
describe('inventory: switches from the bank', () => {
  const SIRE = 'Abyssal Sire/Strategies';
  const sire = () => activity(SIRE);
  const table = (n) => sire().variants.find((variant) => variant.id === `${SIRE}#g${n}`);
  const TOXIC_BLOWPIPE = 12926;
  const TOXIC_BLOWPIPE_EMPTY = 12924;
  // The partly charged Trident: the bank's copy. A stand-in is shown by the item of its page, as a
  // pick is: the page "Trident of the Seas" by its charged version, Trident of the Seas (full).
  const TRIDENT_OF_THE_SEAS = 11907;
  const TRIDENT_SHOWN = 11905;
  const AVAS_ACCUMULATOR = 10499;
  const DRAGON_DEFENDER = 12954;
  const FIRE_CAPE = 6570;
  const DRAMEN_STAFF = 772;
  const ANGLERFISH = 13441;
  const BLOOD_ANCIENT_SCEPTRE_L = 28473;
  const SCORCHING_BOW = 29591;
  const SIRE_BANK = [
    [TOXIC_BLOWPIPE], [TRIDENT_OF_THE_SEAS], [DRAGON_CLAWS], [AVAS_ACCUMULATOR], [ABYSSAL_WHIP], [DRAGON_DEFENDER], [FIRE_CAPE], [DRAMEN_STAFF],
    [ANGLERFISH, 12], [SUPER_RESTORE_4, 10],
  ];
  // The page's one inventory below the setup of table n, annotated as otherInventories() does it:
  // as an inventory of no variant, with the role book of the setup on screen.
  const below = (ctx, n, mode = 'bank', call = callFor(sire(), table(n))) => {
    const { special, roles } = onScreen(ctx, call, mode);
    return annotateInventory(sire().extras[0], ctx, { ...call, variant: null }, { mode, special: [], carried: special, roles });
  };
  const cellNamed = (result, name) => result.cells.find((cell) => cell?.ref?.wikiName === name);

  it("inventory: the Sire's inventory on each of the eight tables is drawn with the stands of task 1", () => {
    const ctx = contextFor(holding(SIRE_BANK));
    // The stands of switches.test.js ("the Sire's inventory on each of the eight tables"), worked
    // out there by hand from the fixture: [item, id held, kind, the table it comes from, slot,
    // class, id shown].
    const blowpipe = ['Toxic blowpipe', TOXIC_BLOWPIPE, 'listed', 2, 'weapon', 'ranged', TOXIC_BLOWPIPE];
    const trident = ['Trident of the Seas', TRIDENT_OF_THE_SEAS, 'listed', 1, 'weapon', 'magic', TRIDENT_SHOWN];
    const claws = (kind) => ['Dragon claws', DRAGON_CLAWS, kind, 4, 'weapon', 'melee', DRAGON_CLAWS];
    const accumulator = ["Ava's accumulator", AVAS_ACCUMULATOR, 'fill', 2, 'cape', 'ranged', AVAS_ACCUMULATOR];
    const stands = {
      0: { 'Scorching bow': null, 'Blood ancient sceptre': trident, 'Burning claws': claws('special'), "Ava's assembler": accumulator },
      1: { 'Scorching bow': blowpipe, 'Blood ancient sceptre': null, 'Burning claws': claws('special'), "Ava's assembler": accumulator },
      2: { 'Scorching bow': null, 'Blood ancient sceptre': trident, 'Burning claws': claws('special'), "Ava's assembler": null },
      3: { 'Scorching bow': blowpipe, 'Blood ancient sceptre': trident, 'Burning claws': claws('special'), "Ava's assembler": accumulator },
      4: { 'Scorching bow': blowpipe, 'Blood ancient sceptre': trident, 'Burning claws': claws('carried'), "Ava's assembler": accumulator },
      5: { 'Scorching bow': blowpipe, 'Blood ancient sceptre': trident, 'Burning claws': claws('special'), "Ava's assembler": accumulator },
      6: { 'Scorching bow': blowpipe, 'Blood ancient sceptre': null, 'Burning claws': claws('special'), "Ava's assembler": accumulator },
      7: { 'Scorching bow': null, 'Blood ancient sceptre': trident, 'Burning claws': claws('carried'), "Ava's assembler": null },
    };
    for (let n = 0; n < 8; n += 1) {
      const result = below(ctx, n);
      const where = table(n).label;
      for (const [name, stand] of Object.entries(stands[n])) {
        const cell = cellNamed(result, name);
        if (stand === null) {
          // A candidate the setup wears does the job of the cell already: its slot holds food.
          const [by, ownedId] = { 'Scorching bow': blowpipe, 'Blood ancient sceptre': trident, "Ava's assembler": accumulator }[name];
          expect(cell, `${where}: ${name}`).toMatchObject({
            status: 'spare', chosen: itemView('Anglerfish', ANGLERFISH), standIn: null, held: 1, coveredBy: { ownedId, by: 'worn' },
            reason: reason('INV_SPARE', { wikiItem: name, chosen: 'Anglerfish', why: 'worn', by }),
          });
          continue;
        }
        const [chosen, id, kind, from, slot, cls, shownId] = stand;
        const gear = kind !== 'special' && kind !== 'carried';
        expect(cell, `${where}: ${name}`).toMatchObject({
          status: 'substitute',
          have: 0,
          held: 1,
          // Drawn with the stand-in's own icon.
          chosen: itemView(chosen, shownId),
          reason: reason('INV_SWITCH_ROLE', { wikiItem: name, chosen, kind, ...(gear ? { slot, cls } : {}), variant: table(from).label }),
          standIn: { kind, variantId: `${SIRE}#g${from}`, slot, cls, ownedId: id },
        });
        // Nothing to bring with any of them: the blowpipe fires nothing from the ammunition slot.
        expect(cell.warning, `${where}: ${name}`).toBeNull();
      }
      // Bracelet of slaughter has no role, and the Dramen staff is found as itself.
      expect(cellNamed(result, 'Bracelet of slaughter'), where).toMatchObject({ status: 'spare', standIn: null, coveredBy: null });
      expect(cellNamed(result, 'Dramen staff'), where).toMatchObject({ status: 'owned', standIn: null, reason: reason('INV_SWITCH') });
      // No Fire cape stands in anywhere.
      expect(result.cells.filter((cell) => cell?.standIn?.ownedId === FIRE_CAPE), where).toEqual([]);
      // Every wiki item of a stood-in cell stays among what was not found, with its price.
      expect(result.notFound.map((entry) => entry.raw), where).toEqual(expect.arrayContaining(['Scorching bow', 'Blood ancient sceptre', 'Burning claws', "Ava's assembler", 'Bracelet of slaughter']));
      expect(result.notFound.find((entry) => entry.raw === 'Scorching bow'), where).toMatchObject({ need: 1, ref: itemView('Scorching bow', SCORCHING_BOW) });
      expect(checkInventory(result, sire().extras[0], ctx, { ...callFor(sire(), table(n)), variant: null }, 'bank', { carried: onScreen(ctx, callFor(sire(), table(n))).special, roles: onScreen(ctx, callFor(sire(), table(n))).roles }), where).toEqual([]);
    }
  });

  it('inventory: no stand-in in Recommended', () => {
    const ctx = contextFor(holding(SIRE_BANK));
    const call = callFor(sire(), table(5));
    const { roles } = onScreen(ctx, call);
    // Recommended stays the wiki as written, even with a role book handed over by mistake.
    const recommended = annotateInventory(sire().extras[0], ctx, { ...call, variant: null }, { mode: 'recommended', special: [], roles });
    expect(recommended.cells.filter((cell) => cell?.status === 'substitute' || cell?.standIn)).toEqual([]);
    expect(cellNamed(recommended, 'Scorching bow')).toMatchObject({ status: 'missing', chosen: null, standIn: null });
    // And in bank mode without a role book nothing stands in either.
    const bare = annotateInventory(sire().extras[0], ctx, { ...call, variant: null }, { mode: 'bank', special: [] });
    expect(bare.cells.filter((cell) => cell?.standIn)).toEqual([]);
  });

  it('inventory: a found switch stays INV_SWITCH', () => {
    // The Scorching bow is held: it is found as itself, and nothing stands in for it.
    const result = below(contextFor(holding([...SIRE_BANK, [SCORCHING_BOW], [RUNE_ARROW, 500]])), 5);
    const owned = { status: 'owned', have: 1, held: 1, chosen: null, standIn: null, reason: reason('INV_SWITCH') };
    expect(cellNamed(result, 'Scorching bow')).toMatchObject({ ...owned, warning: null });
    // Without arrows it says that it has none.
    expect(cellNamed(below(contextFor(holding([...SIRE_BANK, [SCORCHING_BOW]])), 5), 'Scorching bow')).toMatchObject({ ...owned, warning: reason('INV_SWITCH_NO_AMMO', { chosen: 'Scorching bow', fires: 'arrow' }) });
    expect(result.notFound.map((entry) => entry.raw)).not.toContain('Scorching bow');
    // The blowpipe then stands in for nothing else of the grid.
    expect(result.cells.filter((cell) => cell?.standIn?.ownedId === TOXIC_BLOWPIPE)).toEqual([]);
  });

  it('inventory: a cell of a found other version is no stand-in', () => {
    // A Blood ancient sceptre (l) is a version of the wiki's item: the cell is found, and the
    // Trident stands in for nothing.
    const ctx = contextFor(holding([...SIRE_BANK, [BLOOD_ANCIENT_SCEPTRE_L]]));
    const result = below(ctx, 5);
    expect(cellNamed(result, 'Blood ancient sceptre')).toMatchObject({ status: 'owned', have: 1, held: 1, chosen: null, standIn: null, reason: reason('INV_SWITCH') });
    expect(result.cells.filter((cell) => cell?.standIn?.ownedId === TRIDENT_OF_THE_SEAS)).toEqual([]);
    // The same of an uncharged copy: a Toxic blowpipe (empty) for the wiki's Toxic blowpipe.
    const whipped = activityWith('{{Inventory|Toxic blowpipe}}', { slots: { weapon: ['Abyssal whip'] } });
    expect(annotate(whipped, holding([[ABYSSAL_WHIP], [TOXIC_BLOWPIPE_EMPTY]])).cells[0]).toMatchObject({ status: 'owned', have: 1, standIn: null, reason: reason('INV_SWITCH') });
  });

  it('inventory: an ammunition cell reads the weapon a stand-in put in the grid', () => {
    // The synthetic page of switches.test.js modelled on Phantom Muspah's "Magic & Ranged": the
    // grid carries the Twisted bow, the Zaryte crossbow and Ruby dragon bolts (e); the Ranged
    // table lists the Armadyl and the Rune crossbow at weapon4 and weapon5, and Ruby bolts (e) at
    // ammo2. The setup on screen is the Magic table, which wears the Trident.
    const RANGED = { head: ['Masori mask (f)'], body: ['Masori body (f)'], legs: ['Masori chaps (f)'], cape: ["Dizana's quiver"], feet: ['Avernic treads (max)'], hands: ['Zaryte vambraces'] };
    const MAGIC = { head: ['Ancestral hat'], body: ['Ancestral robe top'], legs: ['Ancestral robe bottom'], cape: ['Imbued god cape'], feet: ['Eternal boots'], hands: ['Tormented bracelet'] };
    const muspah = (cells) => syntheticTables([
      { label: 'Magic', slots: { ...MAGIC, weapon: ["Tumeken's shadow", 'Trident of the Seas'] } },
      {
        label: 'Ranged',
        slots: { ...RANGED, weapon: ['Twisted bow', 'Zaryte crossbow', 'Toxic blowpipe', 'Armadyl crossbow', 'Rune crossbow'], ammo: ['Ruby dragon bolts (e)', 'Ruby bolts (e)', 'Dragon arrow'] },
      },
    ], [`{{Inventory|${cells.join('|')}}}`]);
    const ARMADYL_CROSSBOW = 11785;
    const RUBY_BOLTS_E = 9242;
    const ctx = contextFor(holding([[TRIDENT_OF_THE_SEAS], [TOXIC_BLOWPIPE], [ARMADYL_CROSSBOW], [RUBY_BOLTS_E, 200], [SHARK, 5]]));
    const annotated = (cells) => {
      const page = muspah(cells);
      const call = callFor(page, page.variants[0]);
      const { special, roles } = onScreen(ctx, call);
      return annotateInventory(page.extras[0], ctx, { ...call, variant: null }, { mode: 'bank', special: [], carried: special, roles });
    };
    // The Twisted bow takes the blowpipe the Ranged table wears (row 3); the Zaryte crossbow, another
    // kind of weapon beside it, takes the Armadyl crossbow of row 4; the bolts then take Ruby bolts (e) of
    // ammo row 2, which the Armadyl crossbow fires. Weapon cells are judged first, so the bolts
    // read the crossbow also where the wiki writes them before it.
    for (const cells of [['Twisted bow', 'Zaryte crossbow', 'Ruby dragon bolts (e)', 'Shark'], ['Ruby dragon bolts (e)', 'Twisted bow', 'Zaryte crossbow', 'Shark']]) {
      const result = annotated(cells);
      const standOf = (name) => cellNamed(result, name)?.standIn;
      expect(standOf('Twisted bow'), cells.join()).toMatchObject({ kind: 'listed', ownedId: TOXIC_BLOWPIPE });
      expect(standOf('Zaryte crossbow'), cells.join()).toMatchObject({ kind: 'row', ownedId: ARMADYL_CROSSBOW });
      expect(standOf('Ruby dragon bolts (e)'), cells.join()).toEqual({ kind: 'row', variantId: 'Synthetic#g1', slot: 'ammo', cls: 'ranged', ownedId: RUBY_BOLTS_E });
      expect(cellNamed(result, 'Ruby dragon bolts (e)'), cells.join()).toMatchObject({ status: 'substitute', held: 1, chosen: itemView('Ruby bolts (e)', RUBY_BOLTS_E) });
    }
    // Without a crossbow held nothing fires bolts: the bolt cell stays empty.
    const ctxNone = contextFor(holding([[TRIDENT_OF_THE_SEAS], [TOXIC_BLOWPIPE], [RUBY_BOLTS_E, 200]]));
    const page = muspah(['Twisted bow', 'Zaryte crossbow', 'Ruby dragon bolts (e)']);
    const call = callFor(page, page.variants[0]);
    const { special, roles } = onScreen(ctxNone, call);
    const none = annotateInventory(page.extras[0], ctxNone, { ...call, variant: null }, { mode: 'bank', special: [], carried: special, roles });
    expect(cellNamed(none, 'Ruby dragon bolts (e)')).toMatchObject({ status: 'missing', standIn: null });
  });

  it('inventory: a weapon that stands in brings its ammunition in a free slot, and says what to bring where there is none', () => {
    // A page whose inventory packs a bow with its arrows, and a bank that holds a crossbow with its bolts.
    const RUNE_CROSSBOW = 9185;
    const RUBY_BOLTS_E = 9242;
    const DRAGON_ARROW = 11212;
    const RUNITE_BOLTS = 9144;
    const page = (cells) => syntheticTables([
      { label: 'Melee', slots: { weapon: ['Abyssal whip'], head: ['Torva full helm'], body: ['Torva platebody'], legs: ['Torva platelegs'], hands: ['Ferocious gloves'], feet: ['Avernic treads (max)'], neck: ['Amulet of rancour'] } },
      { label: 'Ranged', slots: { weapon: ['Scorching bow', 'Rune crossbow'], ammo: ['Dragon arrow', 'Ruby bolts (e)'], head: ['Masori mask (f)'], body: ['Masori body (f)'], legs: ['Masori chaps (f)'], hands: ['Zaryte vambraces'], feet: ['Avernic treads (max)'], neck: ['Necklace of anguish'] } },
    ], [`{{Inventory|${cells.join('|')}}}`]);
    const annotated = (cells, held) => {
      const anActivity = page(cells);
      const ctx = contextFor(holding([[ABYSSAL_WHIP], [RUNE_CROSSBOW], ...held]));
      const call = callFor(anActivity, anActivity.variants[0]);
      const { special, roles } = onScreen(ctx, call);
      const result = annotateInventory(anActivity.extras[0], ctx, { ...call, variant: null }, { mode: 'bank', special: [], carried: special, roles });
      expect(checkInventory(result, anActivity.extras[0], ctx, { ...call, variant: null }, 'bank', { carried: special, roles })).toEqual([]);
      return result;
    };

    // In the slot of the wiki's arrows, which nothing fires now, before any other free slot.
    const bolts = annotated(['Scorching bow', 'Ardougne cloak 4', 'Dragon arrow', 'Shark'], [[RUBY_BOLTS_E, 200], [RUNITE_BOLTS, 50], [SHARK, 5]]);
    expect(cellNamed(bolts, 'Scorching bow')).toMatchObject({ status: 'substitute', standIn: { ownedId: RUNE_CROSSBOW }, warning: null });
    expect(cellNamed(bolts, 'Dragon arrow')).toMatchObject({
      status: 'substitute',
      held: 1,
      qty: null,
      chosen: itemView('Ruby bolts (e)', RUBY_BOLTS_E),
      reason: reason('INV_SWITCH_FIRES', { weapon: 'Rune crossbow', chosen: 'Ruby bolts (e)' }),
      standIn: { kind: 'ammo', variantId: null, slot: 'ammo', cls: 'ranged', ownedId: RUBY_BOLTS_E },
    });
    expect(cellNamed(bolts, 'Ardougne cloak 4')).toMatchObject({ status: 'spare' });
    // The wiki's arrows are still among what was not found, and the bolts have a line of their own.
    expect(bolts.notFound.map((entry) => entry.ref?.wikiName)).toContain('Dragon arrow');
    expect(bolts.lines.filter((line) => line.fills === true).map((line) => line.ref.wikiName)).toContain('Ruby bolts (e)');

    // Without a slot for ammunition the first free one holds it.
    const other = annotated(['Scorching bow', 'Ardougne cloak 4', 'Shark'], [[RUBY_BOLTS_E, 200], [SHARK, 5]]);
    expect(cellNamed(other, 'Ardougne cloak 4')).toMatchObject({ status: 'substitute', standIn: { kind: 'ammo', ownedId: RUBY_BOLTS_E } });
    // No free slot: the crossbow says it.
    const full = annotated(['Scorching bow', 'Shark'], [[RUBY_BOLTS_E, 200], [SHARK, 5]]);
    expect(cellNamed(full, 'Scorching bow').warning).toEqual(reason('INV_SWITCH_AMMO', { chosen: 'Rune crossbow', wikiItem: 'Scorching bow', fires: 'bolt', wikiFires: 'arrow' }));
    // None the crossbow fires: it says that, and nothing is brought.
    const none = annotated(['Scorching bow', 'Dragon arrow', 'Shark'], [[DRAGON_ARROW, 200], [SHARK, 5]]);
    expect(cellNamed(none, 'Scorching bow').warning).toEqual(reason('INV_SWITCH_NO_AMMO', { chosen: 'Rune crossbow', fires: 'bolt' }));
    expect(none.cells.some((cell) => cell?.standIn?.kind === 'ammo')).toBe(false);
  });

  it('inventory: under the rule a stand-in is cheap', () => {
    // Callisto with the Wilderness fixtures, as in switches.test.js: the Magic inventory carries a
    // Black d'hide body and chaps, which the Ranged table lists. Under the rule (3 kept, a limit
    // of 25,000) the Ranged walk keeps the Masori body, whose loss is far over the limit, and
    // wears the Red d'hide chaps (2,426 gp): the body cell stays empty, the chaps cell takes them.
    const MASORI_BODY = 27229;
    const RED_DHIDE_CHAPS = 2495;
    const RUNE_CROSSBOW = 9185;
    const RUBY_BOLTS_E = 9242;
    const MYSTIC_ROBE_TOP = 4091;
    const MYSTIC_ROBE_BOTTOM = 4093;
    const callisto = wildernessActivity('Callisto/Strategies');
    const magic = variantNamed(callisto, 'Magic');
    const ctx = contextFor(holding([[MASORI_BODY], [RED_DHIDE_CHAPS], [RUNE_CROSSBOW], [TRIDENT_OF_THE_SEAS], [RUBY_BOLTS_E, 200], [MYSTIC_ROBE_TOP], [MYSTIC_ROBE_BOTTOM]]));
    const withRisk = (on) => {
      const call = callFor(callisto, magic);
      return { ...call, risk: riskProfile(call, { wildernessKept: 3, wildernessLimit: 25000, wildernessRiskOff: on ? [] : [callisto.id] }) };
    };
    const annotated = (call) => {
      const { special, roles } = onScreen(ctx, call);
      return annotateInventory(magic.inventories[0], ctx, call, { mode: 'bank', special, roles });
    };
    const on = annotated(withRisk(true));
    expect(cellNamed(on, "Black d'hide body")).toMatchObject({ status: 'missing', standIn: null, held: 0 });
    expect(cellNamed(on, "Black d'hide chaps")).toMatchObject({ status: 'substitute', held: 1, standIn: { kind: 'listed', ownedId: RED_DHIDE_CHAPS } });
    // What the inventory carries to the Wilderness counts the chaps it draws.
    expect(on.risk.total).toBeGreaterThan(0);
    // With the switch off a stand-in is chosen as anywhere: the Masori body.
    const off = annotated(withRisk(false));
    expect(cellNamed(off, "Black d'hide body")).toMatchObject({ status: 'substitute', standIn: { kind: 'listed', ownedId: MASORI_BODY } });
  });
});

describe('what the bank was not found to hold (amendment 10.6)', () => {
  // A wiki inventory of each kind of cell, and a pouch: the sharks, the manta ray (for which a
  // shark stands in, as it does for the two karambwans), the placeholder and the prayer potion of
  // another dose are found; the godsword and the rock cake GearScape cannot match are not, and their
  // slots hold food. Of the runes the
  // deaths are found in part, the laws in full and the bloods not at all.
  const written = '{{Inventory|Shark|Manta ray|Cooked karambwan|Cooked karambwan|{{Cheap food}}|Bandos godsword|Dwarven rock cake (cool)|Prayer potion(4)}}';
  const table = () => activityWith(written, { pouch: '{{Rune pouch|Death rune\\1000|Blood rune|Law rune}}' });
  const account = () => holding([[SHARK, 100], [PRAYER_POTION_3, 1], [DEATH_RUNE, 600], [LAW_RUNE, 50]]);
  const BANDOS_GODSWORD = index().idsOfPage('Bandos godsword')[0];
  const BLOOD_RUNE = 565;
  const priceOf = (id) => midPrice(prices()[id]);

  it('lists each item of the grid that was not found, once, in the order of the wiki, then the runes of the pouch', () => {
    const result = annotate(table(), account());

    expect(result.cells.slice(0, 8).map((cell) => cell.status)).toEqual(['owned', 'substitute', 'substitute', 'substitute', 'placeholder', 'spare', 'spare', 'otherDose']);
    expect(result.notFound).toEqual([
      { ref: itemView('Bandos godsword', BANDOS_GODSWORD), clsText: null, raw: 'Bandos godsword', need: 1, price: priceOf(BANDOS_GODSWORD), tradeable: true, inPouch: false },
      // What GearScape could not match to an item was not found either, and has no price.
      { ref: { wikiName: 'Dwarven rock cake (cool)', kind: 'text', id: null, image: null }, clsText: null, raw: 'Dwarven rock cake (cool)', need: 1, price: null, tradeable: null, inPouch: false },
      // A rune found in part is found; one of which nothing was found is not.
      { ref: itemView('Blood rune', BLOOD_RUNE), clsText: null, raw: 'Blood rune', need: 1, price: priceOf(BLOOD_RUNE), tradeable: true, inPouch: true },
    ]);
    expect(result.notFound.map((entry) => entry.price).every((price) => price === null || price > 0)).toBe(true);
    // Two cells of one item are one entry that needs two; the price is that of one.
    const unfed = annotate(activityWith('{{Inventory|Cooked karambwan|Cooked karambwan}}'), holding([[DEATH_RUNE, 600]]));
    expect(unfed.notFound).toEqual([
      { ref: itemView('Cooked karambwan', COOKED_KARAMBWAN), clsText: null, raw: 'Cooked karambwan', need: 2, price: priceOf(COOKED_KARAMBWAN), tradeable: true, inPouch: false },
    ]);
  });

  it('names a placeholder nothing was found for by its words, without a price', () => {
    const result = annotate(activityWith('{{Inventory|{{Cheap food}}|{{Cheap food}}|Shark}}'), holding([[SARADOMIN_BREW_4, 2]]));

    expect(result.cells[0]).toMatchObject({ status: 'placeholder', have: 0, chosen: null });
    expect(result.notFound).toEqual([
      { ref: null, clsText: 'any good food', raw: '{{Cheap food}}', need: 2, price: null, tradeable: null, inPouch: false },
      { ref: itemView('Shark', SHARK), clsText: null, raw: 'Shark', need: 1, price: priceOf(SHARK), tradeable: true, inPouch: false },
    ]);
  });

  it('in Recommended nothing stands in, so the item a substitute would stand in for is not found', () => {
    const result = annotate(table(), account(), { mode: 'recommended' });

    expect(result.cells[1]).toMatchObject({ status: 'missing', chosen: null });
    expect(result.notFound.map((entry) => entry.raw)).toEqual(['Manta ray', 'Cooked karambwan', 'Bandos godsword', 'Dwarven rock cake (cool)', 'Blood rune']);
  });

  it('says nothing while nothing was looked for: an unknown bank, or no item names', () => {
    const partial = buildWikiItemIndex({ itemRows: null, equipment: equipment(), aliases: aliases(), mapping: mapping() });
    const vorkath = activity('Vorkath/Strategies');
    const [variant] = vorkath.variants;
    for (const mode of ['bank', 'recommended']) {
      expect(annotate(table(), accountWith({}), { mode }).notFound, mode).toEqual([]);
      const ctx = contextFor(ofBank('mid'), { index: partial, classIndex: buildClassIndex(tables().consumableClasses, partial) });
      expect(annotateInventory(variant.inventories[0], ctx, callFor(vorkath, variant), { mode, special: [] }).notFound, mode).toEqual([]);
    }
    // A bank that holds everything leaves nothing to list.
    expect(annotate(activityWith('{{Inventory|Shark|Shark}}'), ofBank('mid')).notFound).toEqual([]);
  });
});

// The user's report of 2026-10-14, again after the first fix: "From my bank" drew every cell of an
// item of which something was found, so a bank of 6 Prayer potions showed the 9 the wiki packs
// for Sol Heredit. `held` says how much of each cell the synced bank fills, and what is held is
// counted once over the whole inventory (amendment 10.6).
describe('what the synced bank fills of each cell (amendment 10.6)', () => {
  const heldOf = (result, n) => result.cells.slice(0, n).map((cell) => [cell.status, cell.held]);

  it('a group found in part fills as many of its cells as the bank holds, in the order of the wiki', () => {
    // Two sharks for four Shark cells: the first two are filled.
    expect(heldOf(annotate(activityWith('{{Inventory|Shark|Shark|Shark|Shark}}'), holding([[SHARK, 2]])), 4))
      .toEqual([['partial', 1], ['partial', 1], ['partial', 0], ['partial', 0]]);
    // A stack is filled as far as the bank holds it: 600 of 1,000.
    expect(cellOf('Death rune\\1000', holding([[DEATH_RUNE, 600]]))).toMatchObject({ status: 'partial', held: 600 });
    // Held in full, every cell is filled; another dose fills as the wiki's dose does.
    expect(heldOf(annotate(activityWith('{{Inventory|Shark|Shark}}'), ofBank('mid')), 2)).toEqual([['owned', 1], ['owned', 1]]);
    expect(heldOf(annotate(activityWith('{{Inventory|Prayer potion(4)|Prayer potion(4)|Prayer potion(4)}}'), holding([[PRAYER_POTION_3, 2]])), 3))
      .toEqual([['partial', 1], ['partial', 1], ['partial', 0]]);
  });

  it('what is held is counted once: the wiki\'s own cells of an item first, then a placeholder, then what stands in', () => {
    // Two sharks: the Shark cell (the fourth) takes one first; the manta rays share the other.
    expect(heldOf(annotate(activityWith('{{Inventory|Manta ray|Manta ray|Manta ray|Shark}}'), holding([[SHARK, 2]])), 4))
      .toEqual([['substitute', 1], ['substitute', 0], ['substitute', 0], ['owned', 1]]);
    // Three sharks stand in for two manta rays and two anglerfish: three cells are filled.
    expect(heldOf(annotate(activityWith('{{Inventory|Manta ray|Manta ray|Anglerfish|Anglerfish}}'), holding([[SHARK, 3]])), 4))
      .toEqual([['substitute', 1], ['substitute', 1], ['substitute', 1], ['substitute', 0]]);
    // A placeholder takes from the member it names (the Shark, of three), after the Shark cell.
    expect(heldOf(annotate(activityWith('{{Inventory|{{Cheap food}}|{{Cheap food}}|{{Cheap food}}|Shark}}'), holding([[SHARK, 3]])), 4))
      .toEqual([['placeholder', 1], ['placeholder', 1], ['placeholder', 0], ['owned', 1]]);
    // One Divine rune pouch fills one of a Rune pouch cell and a Divine rune pouch cell.
    expect(heldOf(annotate(activityWith('{{Inventory|Rune pouch|Divine rune pouch}}'), holding([[DIVINE_RUNE_POUCH, 1]])), 2))
      .toEqual([['owned', 1], ['owned', 0]]);
  });

  it('a filled cell names the item the bank fills it with where none of it is the item the wiki names', () => {
    const asHeld = (result, n) => result.cells.slice(0, n).map((cell) => [cell.status, cell.held, cell.heldAs]);
    const two = activityWith('{{Inventory|Prayer potion(4)|Prayer potion(4)}}');
    // One of (4) and one of (3): the wiki's dose goes to the first cell, the other dose to the second.
    expect(asHeld(annotate(two, holding([[PRAYER_POTION_3, 1], [PRAYER_POTION_4, 1]])), 2))
      .toEqual([['otherDose', 1, null], ['otherDose', 1, itemView('Prayer potion(3)', PRAYER_POTION_3)]]);
    // Only (3): every filled cell is drawn as it; the line names it too.
    const three = annotate(two, holding([[PRAYER_POTION_3, 7]]));
    expect(asHeld(three, 2)).toEqual([['otherDose', 1, itemView('Prayer potion(3)', PRAYER_POTION_3)], ['otherDose', 1, itemView('Prayer potion(3)', PRAYER_POTION_3)]]);
    expect(three.lines[0].heldAs).toEqual(itemView('Prayer potion(3)', PRAYER_POTION_3));
    // The wiki's own dose held in full: nothing else to name.
    expect(annotate(two, holding([[PRAYER_POTION_4, 2]])).lines[0].heldAs).toBeNull();
    // The pouch held stands in the cell of the other one (the mid bank holds a Rune pouch, the late bank a Divine rune pouch).
    expect(asHeld(annotate(activityWith('{{Inventory|Divine rune pouch}}'), ofBank('mid')), 1)).toEqual([['partial', 1, itemView('Rune pouch', RUNE_POUCH)]]);
    expect(asHeld(annotate(activityWith('{{Inventory|Rune pouch}}'), ofBank('late')), 1)).toEqual([['owned', 1, itemView('Divine rune pouch', DIVINE_RUNE_POUCH)]]);
    expect(asHeld(annotate(activityWith('{{Inventory|Rune pouch}}'), holding([[RUNE_POUCH_LOCKED]])), 1)).toEqual([['owned', 1, itemView('Rune pouch (l)', RUNE_POUCH_LOCKED)]]);
    // Both pouches held: the one the wiki names.
    expect(asHeld(annotate(activityWith('{{Inventory|Rune pouch}}'), holding([[RUNE_POUCH], [DIVINE_RUNE_POUCH]])), 1)).toEqual([['owned', 1, null]]);
    // What is not filled, not found, a substitute (drawn by `chosen`) and an inventory that was not annotated name nothing.
    expect(asHeld(annotate(two, holding([[PRAYER_POTION_3, 1]])), 2)).toEqual([['partial', 1, itemView('Prayer potion(3)', PRAYER_POTION_3)], ['partial', 0, null]]);
    expect(asHeld(annotate(activityWith('{{Inventory|Manta ray|Shark}}'), holding([[SHARK, 2]])), 2)).toEqual([['substitute', 1, null], ['owned', 1, null]]);
    expect(asHeld(annotate(two, holding([[ABYSSAL_WHIP]])), 1)).toEqual([['missing', 0, null]]);
    expect(asHeld(annotate(two, accountWith({})), 1)).toEqual([[null, null, null]]);
  });

  it('a group the bank fills no cell of is listed among what was not found', () => {
    // The two sharks fill the two Shark cells, and none is left to stand in for the Manta ray.
    const result = annotate(activityWith('{{Inventory|Shark|Shark|Manta ray}}'), holding([[SHARK, 2]]));
    expect(heldOf(result, 3)).toEqual([['owned', 1], ['owned', 1], ['substitute', 0]]);
    expect(result.notFound).toEqual([
      { ref: itemView('Manta ray', MANTA_RAY), clsText: null, raw: 'Manta ray', need: 1, price: midPrice(prices()[MANTA_RAY]), tradeable: true, inPouch: false },
    ]);
    // A group with one cell filled is found, and is not listed.
    expect(annotate(activityWith('{{Inventory|Shark|Shark|Manta ray|Manta ray}}'), holding([[SHARK, 3]])).notFound).toEqual([]);
  });

  it('nothing is filled where nothing was looked for, and a cell of which nothing was found holds nothing', () => {
    const written = '{{Inventory|Shark|Cooked karambwan|Dwarven rock cake (cool)}}';
    expect(annotate(activityWith(written), accountWith({})).cells.slice(0, 3).map((cell) => cell.held)).toEqual([null, null, null]);
    expect(heldOf(annotate(activityWith(written), holding([[SHARK, 1]])), 3)).toEqual([['owned', 1], ['substitute', 0], ['unresolved', 0]]);
    expect(heldOf(annotate(activityWith('{{Inventory|Shark|Saradomin brew(4)}}'), holding([[SHARK, 1]])), 2)).toEqual([['owned', 1], ['missing', 0]]);
    // With sharks left they fill what nothing was found for.
    expect(heldOf(annotate(activityWith(written), holding([[SHARK, 5]])), 3)).toEqual([['owned', 1], ['substitute', 1], ['spare', 1]]);
    expect(heldOf(annotate(activityWith(written), holding([[SHARK, 2]])), 3)).toEqual([['owned', 1], ['substitute', 1], ['unresolved', 0]]);
  });
});

describe('checkInventory', () => {
  const table = () => activityWith('{{Inventory|Shark|Manta ray|{{Cheap food}}}}', { pouch: '{{Rune pouch|Death rune}}' });
  // → the lines checkInventory has for the inventory after `tamper` changed a copy of it.
  const checked = (account, mode, tamper = () => {}) => {
    const anActivity = table();
    const [variant] = anActivity.variants;
    const ctx = contextFor(account);
    const result = structuredClone(annotate(anActivity, account, { mode, ctx }));
    tamper(result);
    return checkInventory(result, variant.inventories[0], ctx, callFor(anActivity, variant), mode);
  };
  const some = (pattern) => expect.arrayContaining([expect.stringMatching(pattern)]);

  it('finds nothing on an inventory as it was annotated', () => {
    for (const account of [ofBank('mid'), ofBank('early'), accountWith({})]) {
      for (const mode of ['bank', 'recommended']) expect(checked(account, mode), mode).toEqual([]);
    }
  });

  it('reports a planted violation', () => {
    const mid = ofBank('mid');

    expect(checked(mid, 'bank', (result) => { result.cells.pop(); })).toEqual(some(/^grid: 27 cells, the wiki's grid has 28/));
    // 200 sharks are held.
    expect(checked(mid, 'bank', (result) => { result.cells[0].have = 201; })).toEqual(some(/^slot 1: have is 201, and 200 are held/));
    expect(checked(mid, 'bank', (result) => { result.cells[2].have = 201; })).toEqual(some(/^slot 3: have is 201, and 200 are held/));
    expect(checked(mid, 'bank', (result) => { result.lines[0].have = 201; })).toEqual(some(/^line 1: have is 201, and 200 are held/));
    expect(checked(mid, 'bank', (result) => { result.runePouch.runes[0].have = 5; })).toEqual(some(/^rune pouch: have is 5, and 0 are held/));
    // The Manta ray is replaced by the Shark in bank mode, which Recommended never does.
    expect(checked(mid, 'bank')).toEqual([]);
    expect(checked(mid, 'recommended', (result) => { result.cells[1].status = 'substitute'; })).toEqual(some(/^slot 2: a substitute in Recommended mode/));
    expect(checked(mid, 'bank', (result) => { result.cells[1].raw = 'Shark'; })).toEqual(some(/^slot 2: the cell is not the wiki's/));
    expect(checked(mid, 'bank', (result) => { result.cells[5] = result.cells[0]; })).toEqual(some(/^slot 6: the cell is not the wiki's/));
    expect(checked(mid, 'bank', (result) => { result.cells[0].status = null; })).toEqual(some(/^slot 1: no status in an annotated inventory/));
    // Annotated exactly when the bank is known and the index is whole.
    expect(checked(mid, 'bank', (result) => { result.annotated = false; })).toEqual(some(/^grid: annotated is false, and should be true/));
    expect(checked(accountWith({}), 'bank', (result) => { result.annotated = true; })).toEqual(some(/^grid: annotated is true, and should be false/));
    // Nothing is said in an inventory that is not annotated.
    const unknown = accountWith({});
    expect(checked(unknown, 'bank', (result) => { result.cells[0].status = 'missing'; })).toEqual(some(/^slot 1: a status in an inventory that is not annotated/));
    expect(checked(unknown, 'bank', (result) => { result.cells[0].have = 0; })).toEqual(some(/^slot 1: a count in an inventory that is not annotated/));
    expect(checked(unknown, 'recommended', (result) => { result.cells[1].reason = reason('INV_MISSING', { item: 'Manta ray' }); })).toEqual(some(/^slot 2: a reason in an inventory that is not annotated/));
    expect(checked(unknown, 'bank', (result) => { result.lines.push({}); })).toEqual(some(/^lines: an inventory that is not annotated has lines/));
    expect(checked(unknown, 'bank', (result) => { result.runePouch.pouchFound = false; })).toEqual(some(/^rune pouch: an answer in an inventory that is not annotated/));
    expect(checked(unknown, 'bank', (result) => { result.runePouch.runes[0].have = 0; })).toEqual(some(/^rune pouch: an answer in an inventory that is not annotated/));
    expect(checked(unknown, 'bank', (result) => { result.notFound.push({ raw: 'Shark' }); })).toEqual(some(/^not found: an inventory that is not annotated lists what was not found/));
  });

  it('holds the list of what was not found against the cells and the pouch', () => {
    // A bank of one whip: no food at all and no death rune.
    const early = holding([[ABYSSAL_WHIP]]);
    const names = (result) => result.notFound.map((entry) => entry.raw);
    expect(checked(early, 'bank')).toEqual([]);
    expect(checked(early, 'bank', (result) => { result.notFound.pop(); })).toEqual(some(/^not found: Death rune was not found and is not listed/));
    expect(checked(early, 'bank', (result) => { result.notFound.splice(0, 1); })).toEqual(some(/^not found: Shark was not found and is not listed/));
    expect(checked(early, 'bank', (result) => { result.notFound.push({ ...result.notFound[0] }); })).toEqual(some(/^not found: Shark is listed twice/));
    // 200 sharks are held in the mid bank.
    const shark = { ref: itemView('Shark', SHARK), clsText: null, raw: 'Shark', need: 1, price: null, tradeable: null, inPouch: false };
    expect(checked(ofBank('mid'), 'bank', (result) => { result.notFound.unshift(shark); })).toEqual(some(/^not found: Shark is listed, and something of it was found/));
    expect(checked(early, 'bank', (result) => { result.notFound[0].price = 0; })).toEqual(some(/^not found: Shark has the price 0/));
    expect(names(annotate(table(), early))).toEqual(['Shark', 'Manta ray', '{{Cheap food}}', 'Death rune']);
  });

  it('holds what the bank fills of each cell against the cell and what is held', () => {
    // One shark: the Shark cell takes it, and neither the Manta ray nor the placeholder has one left.
    const one = holding([[SHARK, 1]]);
    expect(checked(one, 'bank')).toEqual([]);
    expect(checked(one, 'bank', (result) => { result.cells[0].held = 2; })).toEqual(some(/^slot 1: held is 2, and the cell holds 1/));
    expect(checked(one, 'bank', (result) => { result.cells[1].held = 1; })).toEqual(some(/^held: 2 of Shark are drawn, and 1 is held/));
    expect(checked(one, 'bank', (result) => { result.cells[0].held = 1.5; })).toEqual(some(/^slot 1: held is 1.5/));
    // Nothing of a missing item fills its cell.
    const whip = holding([[ABYSSAL_WHIP]]);
    expect(checked(whip, 'bank', (result) => { result.cells[0].held = 1; })).toEqual(some(/^slot 1: held is 1, and nothing of it was found/));
    // A group no cell of which is filled is not found, and must be listed.
    expect(checked(one, 'bank', (result) => { result.notFound = result.notFound.filter((entry) => entry.raw !== 'Manta ray'); }))
      .toEqual(some(/^not found: Manta ray was not found and is not listed/));
    // Nothing is filled in an inventory that is not annotated.
    expect(checked(accountWith({}), 'bank', (result) => { result.cells[0].held = 0; })).toEqual(some(/^slot 1: a count in an inventory that is not annotated/));
  });

  it('holds the item a filled cell is drawn as against what is held', () => {
    const anActivity = activityWith('{{Inventory|Prayer potion(4)|Shark}}');
    const [variant] = anActivity.variants;
    const account = holding([[PRAYER_POTION_3, 1], [SHARK, 1]]);
    const ctx = contextFor(account);
    const run = (tamper = () => {}) => {
      const result = structuredClone(annotate(anActivity, account, { ctx }));
      tamper(result);
      return checkInventory(result, variant.inventories[0], ctx, callFor(anActivity, variant), 'bank');
    };
    expect(run()).toEqual([]);
    // Only (3) is held: the cell drawn as the wiki's (4), or as an item the bank does not hold, is not what the bank fills.
    expect(run((result) => { result.cells[0].heldAs = null; })).toEqual(some(/^slot 1: drawn as Prayer potion\(4\), which is not held/));
    expect(run((result) => { result.cells[0].heldAs = itemView('Prayer potion(2)', 141); })).toEqual(some(/^slot 1: drawn as Prayer potion\(2\), which is not held/));
    expect(run((result) => { result.cells[1].heldAs = itemView('Prayer potion(3)', PRAYER_POTION_3); })).toEqual(some(/^slot 2: drawn as Prayer potion\(3\), which is no version of Shark/));
  });
});

describe('supplyGaps', () => {
  const food = reason('SUPPLY_MISSING', { clsText: 'any good food' });
  const prayer = reason('SUPPLY_MISSING', { clsText: 'a prayer restore' });
  const gaps = (anActivity, account) => supplyGaps(contextFor(account), callFor(anActivity, anActivity.variants[0]));
  const fed = [[SHARK, 100], [PRAYER_POTION_4, 10]];

  it('nothing for an unknown bank', () => {
    const vorkath = activity('Vorkath/Strategies');

    expect(gaps(vorkath, accountWith({}))).toEqual([]);
    // Food in a known inventory does not make the bank known.
    expect(gaps(vorkath, accountWith({ inventory: bank('early'), equipment: [] }))).toEqual([]);
  });

  it('food and prayer restore are named when the wiki\'s inventory packs them and none is found', () => {
    const packed = activityWith('{{Inventory|Abyssal whip|Manta ray|Super restore(4)}}');

    expect(gaps(packed, holding([[ABYSSAL_WHIP]]))).toEqual([food, prayer]);
    expect(gaps(packed, holding([[ABYSSAL_WHIP], [SHARK, 1]]))).toEqual([prayer]);
    expect(gaps(packed, holding([[ABYSSAL_WHIP], [PRAYER_POTION_3, 1]]))).toEqual([food]);
    expect(gaps(packed, holding(fed))).toEqual([]);
    expect(reasonSentence(food)).toBe("The wiki's inventory has any good food. None was found in your synced bank.");

    // The wiki's placeholders stand for the class as an item of it does.
    const placeholders = activityWith('{{Inventory|Abyssal whip|{{Cheap food}}|{{Cheap prayer}}}}');
    expect(gaps(placeholders, holding([[ABYSSAL_WHIP]]))).toEqual([food, prayer]);
    // Each for itself.
    expect(gaps(activityWith('{{Inventory|Abyssal whip|Shark}}'), holding([[ABYSSAL_WHIP]]))).toEqual([food]);
    expect(gaps(activityWith('{{Inventory|Abyssal whip|{{Cheap prayer}}}}'), holding([[ABYSSAL_WHIP]]))).toEqual([prayer]);
  });

  it('says nothing about a wiki inventory that packs no food, and nothing where the wiki has no inventory', () => {
    // "The wiki's inventory has any good food" is false of an inventory without food.
    const plain = activityWith('{{Inventory|Abyssal whip}}');
    expect(gaps(plain, holding([[ABYSSAL_WHIP]]))).toEqual([]);

    // And of a table the wiki gives no inventory for: every table of Zulrah.
    const zulrah = activity('Zulrah/Strategies');
    expect(zulrah.variants[0].inventories).toEqual([]);
    expect(gaps(zulrah, holding([[ABYSSAL_WHIP]]))).toEqual([]);
    expect(supplyGaps(contextFor(holding([[ABYSSAL_WHIP]])), callFor(zulrah, null))).toEqual([]);
    for (const name of ['early', 'mid', 'late']) expect(gaps(zulrah, ofBank(name)), name).toEqual([]);
  });

  it('an antifire cell with no antifire and no super antifire is named', () => {
    const antifire = activityWith('{{Inventory|Extended antifire(4)|Shark}}');
    const superAntifire = activityWith('{{Inventory|Extended super antifire(4)}}');

    expect(gaps(antifire, holding(fed))).toEqual([reason('SUPPLY_MISSING', { clsText: 'an antifire potion' })]);
    // Either kind of potion covers the cell, whichever the wiki names.
    expect(gaps(antifire, holding([...fed, [EXTENDED_SUPER_ANTIFIRE_4, 2]]))).toEqual([]);
    expect(gaps(antifire, holding([...fed, [EXTENDED_ANTIFIRE_4, 2]]))).toEqual([]);
    expect(gaps(superAntifire, holding(fed))).toEqual([reason('SUPPLY_MISSING', { clsText: 'dragonfire immunity' })]);
    expect(gaps(superAntifire, holding([...fed, [EXTENDED_ANTIFIRE_4, 2]]))).toEqual([]);
    // An inventory without such a cell asks for no potion.
    expect(gaps(activityWith('{{Inventory|Shark}}'), holding(fed))).toEqual([]);
  });

  it('an anti-venom cell is covered by Antidote++', () => {
    const venom = activityWith('{{Inventory|Anti-venom+(4)}}');

    expect(gaps(venom, holding([...fed, [ANTIDOTE_PP_4, 1]]))).toEqual([]);
    expect(gaps(venom, holding([...fed, [ANTI_VENOM_PLUS_4, 1]]))).toEqual([]);
    // No other poison cure keeps venom away.
    expect(gaps(venom, holding([...fed, [SUPERANTIPOISON_4, 4]]))).toEqual([reason('SUPPLY_MISSING', { clsText: 'venom protection' })]);
    // A poison cell is covered by any cure of its class.
    const poison = activityWith('{{Inventory|Antidote++(4)}}');
    expect(gaps(poison, holding([...fed, [SUPERANTIPOISON_4, 4]]))).toEqual([]);
    expect(gaps(poison, holding(fed))).toEqual([reason('SUPPLY_MISSING', { clsText: 'poison protection' })]);
  });

  it('reads the first inventory of the variant, in the order of the classes', () => {
    // Vorkath "Ranged" packs Extended super antifire(2) and Extended anti-venom+.
    const vorkath = activity('Vorkath/Strategies');
    expect(gaps(vorkath, ofBank('mid'))).toEqual([]);
    // The early bank holds Antipoison(4), lobsters, swordfish and Prayer potion(3).
    expect(gaps(vorkath, ofBank('early'))).toEqual([
      reason('SUPPLY_MISSING', { clsText: 'dragonfire immunity' }),
      reason('SUPPLY_MISSING', { clsText: 'venom protection' }),
    ]);
    expect(gaps(vorkath, holding([[ABYSSAL_WHIP]])).map((entry) => entry.params.clsText)).toEqual([
      'dragonfire immunity', 'venom protection', 'any good food', 'a prayer restore',
    ]);

    // A second inventory of the same variant is another way to pack: it is not read.
    const two = syntheticPage({});
    for (const written of ['{{Inventory|Shark}}', '{{Inventory|Extended antifire(4)}}']) {
      two.variants[0].inventories.push({ label: written, headingPath: [], ...parseInventory(findTemplates(written, ['Inventory'])[0]), runePouch: null, source: 'Inventory' });
    }
    const spec = { id: 'boss:synthetic', kind: 'boss', title: 'Synthetic', pages: [{ page: two, role: 'strategy' }], monsters: [], slayer: null };
    expect(gaps(buildActivity(spec, activityEnv()), holding(fed))).toEqual([]);
  });
});

// What a Slayer task asks the player to carry (amendment 10.3 with 11.5): one line per row of
// required items that names something to carry, above whatever inventory the setup shows, and
// one for the potion of the row that a shield or a potion meets. A line says what the bank
// holds; whether a row is missing is said once, by requiredFor(), among the blockers.
describe('requiredLines', () => {
  const ANTI_DRAGON_SHIELD = 1540;
  const BAG_OF_SALT = 4161;
  const ELEMENTAL_SHIELD = 2890;
  const GRANITE_HAMMER = 21742;
  const ICE_COOLER = 6696;
  const ROCK_HAMMER = 4162;
  const ROPE = 954;
  // The shields of the row with two ways, and its two potions (the sentence names them apart).
  const DRAGONFIRE_WAYS = ['Dragonfire shield', 'Dragonfire ward', 'Ancient wyvern shield', 'Anti-dragon shield'];
  const POTIONS = { immunity: ['dragonfire immunity'], withShield: ['an antifire potion'] };
  const DRAGONFIRE = `Recommended against dragonfire: one of ${DRAGONFIRE_WAYS.join(', ')}, or dragonfire immunity (an antifire potion only together with one of these shields).`;
  const NEEDS_SHIELD = 'Extended antifire gives full dragonfire protection only together with an anti-dragon shield or dragonfire shield.';
  const NO_UNLOCK = { desertLizards: false, gargoyles: false, rockslugs: false, zygomites: false };

  const task = (category) => slayerEntry(category).activity;
  const sentencesOf = (line) => line.reasons.map((each) => reasonSentence(each));
  const needed = (against) => reason('INV_REQUIRED', { against });
  // The lines of one table of an activity (the first, unless a label is given) for an account
  // that is on that task, with what the rows said. Every answer is held against the app's own
  // check of the lines.
  function linesOf(account, anActivity, options = {}, label = anActivity.variants[0].label) {
    const ctx = contextFor(account);
    const call = taskCall(anActivity, variantNamed(anActivity, label), options);
    const required = requiredFor(ctx, call);
    const lines = requiredLines(ctx, call);
    expect(checkRequiredLines(lines, ctx, call), `${anActivity.id}, ${label}`).toEqual([]);
    // Handing the rows over changes nothing: they are asked for where they are left out.
    expect(requiredLines(ctx, call, { required }), `${anActivity.id}, ${label}`).toEqual(lines);
    return { lines, required, blockers: required.missing.map((each) => reasonSentence(each)), ctx, call };
  }

  it('requiredLines: Rockslugs lists the Bag of salt with what the bank holds', () => {
    const rockslugs = task('Rockslugs');
    const { lines, blockers } = linesOf(ofBank('early'), rockslugs);

    expect(lines).toEqual([{
      rowId: 20,
      against: 'Rockslugs',
      ref: itemView('Bag of salt', BAG_OF_SALT),
      text: null,
      have: 60,
      status: 'owned',
      conditional: false,
      reasons: [needed('Rockslugs')],
    }]);
    expect(sentencesOf(lines[0])).toEqual(['Needed for Rockslugs.']);
    expect(blockers).toEqual([]);
    // Plain data: it crosses to the renderer as it is.
    expect(JSON.parse(JSON.stringify(lines))).toEqual(lines);

    // The mid bank has no salt: the line stays and says so, and the row is a blocker of the setup.
    const mid = linesOf(ofBank('mid'), rockslugs);
    expect(mid.lines).toEqual([{ ...lines[0], have: 0, status: 'missing' }]);
    expect(mid.blockers).toEqual(['Needed against Rockslugs: Bag of salt. It was not found in your synced bank.']);
    // The task asks for it whatever the table.
    for (const variant of rockslugs.variants) expect(linesOf(ofBank('early'), rockslugs, {}, variant.label).lines, variant.label).toEqual(lines);
    // A task that asks for nothing to carry has no line: the Earmuffs of a Banshees task are worn.
    expect(linesOf(ofBank('early'), task('Banshees')).lines).toEqual([]);
    expect(linesOf(ofBank('early'), task('Trolls')).lines).toEqual([]);
  });

  it('requiredLines: with the auto-finish unlock the line says so and the item stays', () => {
    const onTask = (bankName, autoKill) => accountWith({ bank: bank(bankName), slayer: { task: 'Rockslugs', amount: 40, autoKill } });
    const { lines, blockers } = linesOf(onTask('early', { ...NO_UNLOCK, rockslugs: true }), task('Rockslugs'));

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ rowId: 20, ref: { wikiName: 'Bag of salt' }, have: 60, status: 'owned' });
    expect(lines[0].reasons).toEqual([needed('Rockslugs'), reason('INV_AUTOFINISH', { against: 'Rockslugs' })]);
    expect(sentencesOf(lines[0])).toEqual(['Needed for Rockslugs.', 'Your account has the auto-finish unlock for Rockslugs.']);
    expect(blockers).toEqual([]);

    // Whether the unlock removes the need to carry the salt was not verified: without it the
    // row is still a blocker, and the line says both.
    const noSalt = linesOf(onTask('mid', { ...NO_UNLOCK, rockslugs: true }), task('Rockslugs'));
    expect(noSalt.lines[0]).toMatchObject({ status: 'missing', have: 0 });
    expect(noSalt.lines[0].reasons.map((each) => each.code)).toEqual(['INV_REQUIRED', 'INV_AUTOFINISH']);
    expect(noSalt.blockers).toEqual(['Needed against Rockslugs: Bag of salt. It was not found in your synced bank.']);

    // The unlock for another monster says nothing here, and neither does one that is not bought.
    expect(linesOf(onTask('early', { ...NO_UNLOCK, gargoyles: true }), task('Rockslugs')).lines[0].reasons).toEqual([needed('Rockslugs')]);
    expect(linesOf(onTask('early', NO_UNLOCK), task('Rockslugs')).lines[0].reasons).toEqual([needed('Rockslugs')]);
    // Each row has the key of its own unlock: the hammer of the Grotesque Guardians reads "gargoyles".
    const guardians = slayerBoss('grotesque-guardians').activity;
    expect(sentencesOf(linesOf(onTask('mid', { ...NO_UNLOCK, gargoyles: true }), guardians).lines[0]))
      .toEqual(['Needed for Gargoyles.', 'Your account has the auto-finish unlock for Gargoyles.']);
    expect(linesOf(onTask('mid', { ...NO_UNLOCK, rockslugs: true }), guardians).lines[0].reasons).toEqual([needed('Gargoyles')]);
  });

  it('requiredLines: the unlocks of an account without the exporter are not known, and nothing is said of them', () => {
    // The RuneLite config holds the task and no unlock: the section says null for them.
    const fromConfig = accountWith({ bank: bank('early'), slayer: { task: 'Rockslugs', amount: 40, autoKill: null } });
    const flagless = accountWith({ bank: bank('early'), slayer: { task: 'Rockslugs', amount: 40 } });
    // A flag that is no yes or no is not a yes.
    const odd = accountWith({ bank: bank('early'), slayer: { task: 'Rockslugs', amount: 40, autoKill: { rockslugs: 'yes' } } });

    for (const account of [fromConfig, flagless, odd, ofBank('early')]) {
      const { lines } = linesOf(account, task('Rockslugs'));
      expect(lines[0]).toMatchObject({ have: 60, status: 'owned' });
      expect(lines[0].reasons).toEqual([needed('Rockslugs')]);
    }
  });

  it('requiredLines: a light source is a reminder: no count, no status, no blocker', () => {
    const light = (rowId, against) => ({ rowId, against, ref: null, text: 'a light source', have: null, status: null, conditional: false, reasons: [needed(against)] });

    // Whatever the bank holds, and whether it is known at all.
    for (const account of [ofBank('early'), ofBank('mid'), ofBank('late'), ofBank('edge'), holding([]), accountWith({})]) {
      const { lines, required } = linesOf(account, task('Cave Horrors'));
      expect(lines).toEqual([light(10, 'Cave Horrors')]);
      expect(required.inventory).toHaveLength(1);
      expect(required.inventory[0]).toMatchObject({ reminder: true, item: null, missing: null, note: null });
      // The icon of the same task may be missing. The light source never is.
      expect(required.missing.flatMap((each) => each.params.anyOf)).not.toContain('a light source');
    }
    expect(sentencesOf(light(10, 'Cave Horrors'))).toEqual(['Needed for Cave Horrors.']);

    // Cave Bugs: the reminder, then the rope, which is recommended and says so.
    const rope = { rowId: 30, against: 'Cave Bugs', ref: itemView('Rope', ROPE), text: null, have: 2, status: 'owned', conditional: false };
    const held = linesOf(ofBank('early'), task('Cave Bugs'));
    expect(held.lines).toEqual([
      light(29, 'Cave Bugs'),
      { ...rope, reasons: [reason('REQUIRED_NOTE', { against: 'Cave Bugs', anyOf: ['Rope'], strength: 'recommended', conditional: false })] },
    ]);
    expect(sentencesOf(held.lines[1])).toEqual(['Recommended against Cave Bugs: Rope.']);
    expect(held.blockers).toEqual([]);
    // Not found: the line carries the one sentence of the row, which is its warning.
    const none = linesOf(ofBank('mid'), task('Cave Bugs'));
    expect(none.lines[1]).toEqual({ ...rope, have: 0, status: 'missing', reasons: none.required.missing });
    expect(sentencesOf(none.lines[1])).toEqual(['Recommended against Cave Bugs: Rope. It was not found in your synced bank.']);
    expect(none.lines[1].reasons[0].severity).toBe('warn');
    expect(none.blockers).toEqual(['Recommended against Cave Bugs: Rope. It was not found in your synced bank.']);
  });

  it('requiredLines: the Ice cooler is only for the Desert Lizard until that monster is picked', () => {
    const lizards = task('Lizards');
    const waiting = linesOf(ofBank('mid'), lizards);

    expect(waiting.lines).toEqual([{
      rowId: 21,
      against: 'Desert Lizard',
      ref: itemView('Ice cooler', ICE_COOLER),
      text: null,
      have: 0,
      status: 'missing',
      conditional: true,
      reasons: [needed('Desert Lizard')],
    }]);
    expect(sentencesOf(waiting.lines[0])).toEqual(['Needed for Desert Lizard.']);
    // The row may not count: it is no blocker.
    expect(waiting.blockers).toEqual([]);

    // Picked and not found: the line is the row's, and the row is a blocker.
    const picked = linesOf(ofBank('mid'), lizards, { monster: 'Desert Lizard' });
    expect(picked.lines).toEqual([{ ...waiting.lines[0], conditional: false }]);
    expect(picked.blockers).toEqual(['Needed against Desert Lizard: Ice cooler. It was not found in your synced bank.']);
    // Another monster of the task leaves the row waiting.
    expect(linesOf(ofBank('mid'), lizards, { monster: 'Small Lizard' }).lines).toEqual(waiting.lines);

    // What the bank holds is said either way.
    const cooled = holding([[ICE_COOLER, 200]]);
    expect(linesOf(cooled, lizards).lines[0]).toMatchObject({ have: 200, status: 'owned', conditional: true });
    const fought = linesOf(cooled, lizards, { monster: 'Desert Lizard' });
    expect(fought.lines[0]).toMatchObject({ have: 200, status: 'owned', conditional: false });
    expect(fought.blockers).toEqual([]);
  });

  it('requiredLines: the Grotesque Guardians list the rock hammer', () => {
    const guardians = slayerBoss('grotesque-guardians').activity;
    expect(guardians).toMatchObject({ kind: 'boss', categories: ['Gargoyles'], slayer: { taskNames: ['The Grotesque Guardians'] } });
    const hammer = { rowId: 23, against: 'Gargoyles', ref: itemView('Rock hammer', ROCK_HAMMER), text: null, have: 1, status: 'owned', conditional: false, reasons: [needed('Gargoyles')] };

    const mid = linesOf(ofBank('mid'), guardians);
    expect(mid.lines).toEqual([hammer]);
    expect(mid.blockers).toEqual([]);

    const early = linesOf(ofBank('early'), guardians);
    expect(early.lines).toEqual([{ ...hammer, have: 0, status: 'missing' }]);
    expect(early.blockers).toEqual(['Needed against Gargoyles: one of Rock hammer, Granite hammer, Rock thrownhammer. None was found in your synced bank.']);

    // The boss asks for it off task as well, above every table and every example of its page.
    expect(linesOf(ofBank('mid'), guardians, { onTask: false }).lines).toEqual([hammer]);
    for (const variant of guardians.variants) expect(linesOf(ofBank('mid'), guardians, {}, variant.label).lines, variant.label).toEqual([hammer]);
    // The entry that was found is the one that is named.
    expect(linesOf(holding([[GRANITE_HAMMER]]), guardians).lines[0]).toMatchObject({ ref: itemView('Granite hammer', GRANITE_HAMMER), have: 1, status: 'owned' });
    // The task of the same category lists it too.
    expect(linesOf(ofBank('mid'), task('Gargoyles')).lines).toEqual([hammer]);
  });

  it('requiredLines: with an unknown bank the lines name the items and claim nothing', () => {
    const salt = { rowId: 20, against: 'Rockslugs', ref: itemView('Bag of salt', BAG_OF_SALT), text: null, have: null, status: null, conditional: false, reasons: [needed('Rockslugs')] };

    // No section at all, and an account whose inventory holds the salt while its bank is not known.
    for (const account of [accountWith({}), accountWith({ inventory: [{ id: BAG_OF_SALT, qty: 60 }], equipment: [] })]) {
      const rockslugs = linesOf(account, task('Rockslugs'));
      expect(rockslugs.lines).toEqual([salt]);
      expect(rockslugs.blockers).toEqual([]);
      // A row that is recommended still says so.
      expect(linesOf(account, task('Cave Bugs')).lines[1]).toMatchObject({ ref: { wikiName: 'Rope' }, have: null, status: null });
      expect(sentencesOf(linesOf(account, task('Cave Bugs')).lines[1])).toEqual(['Recommended against Cave Bugs: Rope.']);
      // No potion is known to be held, so there is no line for one: what protects from
      // dragonfire is said by the note of the setup.
      const dragons = linesOf(account, task('Blue Dragons'));
      expect(dragons.lines).toEqual([]);
      expect(dragons.required.twoWay).toMatchObject({ state: null, potion: null, missing: null });
    }

    // The app before the item-index dataset has arrived: the bank is known, and nothing is
    // said of a count, as in a wiki inventory.
    const partial = buildWikiItemIndex({ itemRows: null, equipment: equipment(), aliases: aliases(), mapping: mapping() });
    const classes = buildClassIndex(tables().consumableClasses, partial);
    const requiredIndex = buildRequiredIndex(tables().slayerRequiredItems, { index: partial, classIndex: classes, conditionIndex: conditionIndex() });
    // The salt is known by its name from the price data; the row is still there.
    expect(requiredIndex.rows.map((row) => row.id)).toContain(20);
    const ctx = contextFor(ofBank('early'), { index: partial, classIndex: classes, requiredIndex });
    const call = taskCall(task('Rockslugs'), task('Rockslugs').variants[0]);
    expect(ctx.ownership.bankKnown).toBe(true);
    expect(requiredLines(ctx, call)).toEqual([{ ...salt, ref: { wikiName: 'Bag of salt', kind: 'item', id: BAG_OF_SALT, image: partial.imageOf(BAG_OF_SALT) } }]);
    expect(checkRequiredLines(requiredLines(ctx, call), ctx, call)).toEqual([]);
  });

  it('requiredLines: a dragon task lists the potion that goes with what is worn', () => {
    const dragons = task('Blue Dragons');
    const note = reason('REQUIRED_NOTE', { against: 'dragonfire', anyOf: DRAGONFIRE_WAYS, strength: 'recommended', conditional: false, ...POTIONS });
    const potion = (name, id, have, more = []) => ({ rowId: 28, against: 'dragonfire', ref: itemView(name, id), text: null, have, status: 'owned', conditional: false, reasons: [note, ...more] });

    // The mid bank: its Anti-dragon shield is locked in, and the potion goes with it.
    const mid = linesOf(ofBank('mid'), dragons);
    expect(mid.required.twoWay).toMatchObject({ state: 'shield', lock: true });
    expect(mid.lines).toEqual([potion('Extended antifire', EXTENDED_ANTIFIRE_4, 8)]);
    expect(sentencesOf(mid.lines[0])).toEqual([DRAGONFIRE]);
    expect(mid.blockers).toEqual([]);

    // The late bank: a potion that needs no shield.
    const late = linesOf(ofBank('late'), dragons);
    expect(late.required.twoWay).toMatchObject({ state: 'immune', lock: false });
    expect(late.lines).toEqual([potion('Extended super antifire', EXTENDED_SUPER_ANTIFIRE_4, 25)]);
    expect(sentencesOf(late.lines[0])).toEqual([DRAGONFIRE]);

    // A potion that protects in full only behind a shield, and no shield of the row.
    const alone = linesOf(holding([[EXTENDED_ANTIFIRE_4, 4], [ABYSSAL_WHIP]]), dragons);
    expect(alone.required.twoWay).toMatchObject({ state: 'potionOnly', lock: false });
    expect(alone.lines).toEqual([potion('Extended antifire', EXTENDED_ANTIFIRE_4, 4, [reason('INV_NEEDS_SHIELD', { chosen: 'Extended antifire' })])]);
    expect(sentencesOf(alone.lines[0])).toEqual([DRAGONFIRE, NEEDS_SHIELD]);
    expect(alone.lines[0].reasons[1]).toMatchObject({ severity: 'warn', provenance: 'WIKI' });
    expect(alone.blockers).toEqual([]);
    // Every dose is that potion: the doses are counted together.
    expect(linesOf(holding([[EXTENDED_ANTIFIRE_4, 2], [11953, 3]]), dragons).lines[0]).toMatchObject({ ref: itemView('Extended antifire', EXTENDED_ANTIFIRE_4), have: 5 });

    // The early bank has the shield and no potion: the shield slot says it, and there is no line.
    const early = linesOf(ofBank('early'), dragons);
    expect(early.required.twoWay).toMatchObject({ state: 'shield', lock: true, potion: null });
    expect(early.lines).toEqual([]);
    expect(early.blockers).toEqual([]);

    // The edge bank has neither: no line, and the one blocker that names both ways.
    const edge = linesOf(ofBank('edge'), dragons);
    expect(edge.lines).toEqual([]);
    expect(edge.blockers).toEqual([`${DRAGONFIRE} None was found in your synced bank.`]);
  });

  it('requiredLines: Frost Dragons ask for dragonfire protection like the other dragons, and an Elemental shield does not count', () => {
    const frost = task('Frost Dragons');
    const potion = [EXTENDED_ANTIFIRE_4, 4];

    // The shield the wyverns' row names is no shield of this row: the potion stands alone.
    const elemental = linesOf(holding([[ELEMENTAL_SHIELD], potion]), frost);
    expect(elemental.required.rows.map((state) => state.row.id)).toEqual([28]);
    expect(elemental.required.twoWay).toMatchObject({ against: 'dragonfire', state: 'potionOnly', found: [] });
    expect(elemental.lines).toHaveLength(1);
    expect(sentencesOf(elemental.lines[0])).toEqual([DRAGONFIRE, NEEDS_SHIELD]);
    // Without the potion nothing of the row is found.
    const bare = linesOf(holding([[ELEMENTAL_SHIELD]]), frost);
    expect(bare.lines).toEqual([]);
    expect(bare.blockers).toEqual([`${DRAGONFIRE} None was found in your synced bank.`]);

    // An Anti-dragon shield counts, as against any dragon.
    const shielded = linesOf(holding([[ANTI_DRAGON_SHIELD], potion]), frost);
    expect(shielded.required.twoWay).toMatchObject({ state: 'shield', lock: true });
    expect(sentencesOf(shielded.lines[0])).toEqual([DRAGONFIRE]);

    // Against the wyverns it is the other way round: the Elemental shield counts, and no
    // potion is asked for or listed.
    const wyverns = linesOf(holding([[ELEMENTAL_SHIELD], potion]), task('Skeletal Wyverns'));
    expect(wyverns.required.rows.map((state) => state.row.id)).toEqual([27]);
    expect(wyverns.required.worn.shield).toMatchObject({ lock: true });
    expect(wyverns.lines).toEqual([]);
  });

  it('checkRequiredLines reports a planted violation', () => {
    const some = (pattern) => expect.arrayContaining([expect.stringMatching(pattern)]);
    // → the lines of the check after `tamper` changed a copy of the lines of a task.
    const from = (account, anActivity, options = {}) => {
      const { lines, ctx, call } = linesOf(account, anActivity, options);
      return (tamper) => {
        const copy = structuredClone(lines);
        tamper(copy);
        return checkRequiredLines(copy, ctx, call);
      };
    };
    const rule15 = /^rule 15, the row against Rockslugs: /;

    const salted = from(ofBank('early'), task('Rockslugs'));
    expect(salted((lines) => { lines[0].have = 0; })).toEqual(some(/^rule 15, the row against Rockslugs: the line is owned with 0, and 60 were found/));
    expect(salted((lines) => { lines[0].have = 61; })).toEqual(some(rule15));
    expect(salted((lines) => { lines[0].status = 'missing'; })).toEqual(some(rule15));
    expect(salted((lines) => { lines.pop(); })).toEqual(some(/^rule 15, the row against Rockslugs: 0 lines, and the row has one/));
    expect(salted((lines) => { lines.push(lines[0]); })).toEqual(some(/^rule 15, the row against Rockslugs: 2 lines, and the row has one/));
    expect(salted((lines) => { lines[0].conditional = true; })).toEqual(some(/^rule 15, the row against Rockslugs: conditional is true, and should be false/));
    expect(salted((lines) => { lines[0].against = 'Trolls'; })).toEqual(some(rule15));
    expect(salted((lines) => { lines[0].reasons = []; })).toEqual(some(/^rule 15, the row against Rockslugs: the first reason is not the one of the row/));
    expect(salted((lines) => { lines[0].reasons.push(reason('INV_AUTOFINISH', { against: 'Rockslugs' })); }))
      .toEqual(some(/^rule 15, the row against Rockslugs: INV_AUTOFINISH stands, and the account is not known to have the unlock/));
    expect(salted((lines) => { lines.push({ ...lines[0], rowId: 99 }); })).toEqual(some(/^a line of row 99, which asks for nothing to carry here/));
    // Not found, and called found.
    const saltless = from(ofBank('mid'), task('Rockslugs'));
    expect(saltless((lines) => { Object.assign(lines[0], { status: 'owned', have: 1 }); })).toEqual(some(/^rule 15, the row against Rockslugs: nothing of it was found, and the line is owned/));
    // An unlock that is bought and not said.
    const unlocked = from(accountWith({ bank: bank('early'), slayer: { task: 'Rockslugs', amount: 40, autoKill: { ...NO_UNLOCK, rockslugs: true } } }), task('Rockslugs'));
    expect(unlocked((lines) => { lines[0].reasons.pop(); })).toEqual(some(/^rule 15, the row against Rockslugs: INV_AUTOFINISH is missing/));
    // Nothing is counted while the bank is not known, and never for a reminder.
    const unknown = from(accountWith({}), task('Rockslugs'));
    expect(unknown((lines) => { lines[0].have = 0; })).toEqual(some(/^rule 15, the row against Rockslugs: a count or a status while nothing may be said of the bank/));
    const reminder = from(ofBank('mid'), task('Cave Horrors'));
    expect(reminder((lines) => { lines[0].status = 'missing'; })).toEqual(some(/^rule 15, the row against Cave Horrors: a count or a status on a reminder/));
    // A row that is recommended does not read "Needed for".
    const rope = from(ofBank('early'), task('Cave Bugs'));
    expect(rope((lines) => { lines[1].reasons = [needed('Cave Bugs')]; })).toEqual(some(/^rule 15, the row against Cave Bugs: the first reason is not the one of the row/));

    // 19. The potion of the row that a shield or a potion meets.
    const rule19 = /^rule 19, the row against dragonfire: /;
    const shielded = from(ofBank('mid'), task('Blue Dragons'));
    expect(shielded((lines) => { lines[0].reasons.push(reason('INV_NEEDS_SHIELD', { chosen: 'Extended antifire' })); }))
      .toEqual(some(/^rule 19, the row against dragonfire: INV_NEEDS_SHIELD stands in the state shield/));
    expect(shielded((lines) => { lines.pop(); })).toEqual(some(/^rule 19, the row against dragonfire: 0 lines, and a potion was found/));
    expect(shielded((lines) => { lines[0].have = 9; })).toEqual(some(rule19));
    expect(shielded((lines) => { lines[0].ref = itemView('Shark', SHARK); })).toEqual(some(/^rule 19, the row against dragonfire: the line does not name the potion that was found/));
    expect(shielded((lines) => { lines[0].reasons.shift(); })).toEqual(some(/^rule 19, the row against dragonfire: the first reason is not the note of the row/));
    const alone = from(holding([[EXTENDED_ANTIFIRE_4, 4]]), task('Blue Dragons'));
    expect(alone((lines) => { lines[0].reasons.pop(); })).toEqual(some(/^rule 19, the row against dragonfire: INV_NEEDS_SHIELD is missing in the state potionOnly/));
    const immune = from(ofBank('late'), task('Blue Dragons'));
    expect(immune((lines) => { lines[0].reasons.push(reason('INV_NEEDS_SHIELD', { chosen: 'Extended super antifire' })); }))
      .toEqual(some(/^rule 19, the row against dragonfire: INV_NEEDS_SHIELD stands in the state immune/));
    // The late bank holds no potion of the other class: the line must name the one that gives immunity.
    expect(immune((lines) => { lines[0].ref = itemView('Extended antifire', EXTENDED_ANTIFIRE_4); })).toEqual(some(/^rule 19, the row against dragonfire: the line does not name the potion that was found/));
    // No potion, and a line all the same.
    const potionless = from(ofBank('early'), task('Blue Dragons'));
    expect(potionless((lines) => { lines.push({ rowId: 28, against: 'dragonfire', ref: itemView('Extended antifire', EXTENDED_ANTIFIRE_4), text: null, have: 1, status: 'owned', conditional: false, reasons: [] }); }))
      .toEqual(some(/^rule 19, the row against dragonfire: 1 lines, and no potion was found/));
  });
});

// GearScape's default list (amendment 10.5): what to bring where the wiki packs no inventory.
// It is a list under its own heading and never a grid, and it names only what holds for every
// fight: food, a prayer restore, and the boost of the class the table is written for.
describe('genericChecklist', () => {
  const SUPER_COMBAT_POTION_4 = 12695;
  const RANGING_POTION_4 = 2444;
  const HEADING = reason('INV_GENERIC');

  const task = (category) => slayerEntry(category).activity;
  const found = (chosen, clsText, have) => reason('INV_CLASS_FOUND', { chosen, clsText, have });
  const none = (clsText) => reason('INV_CLASS_NONE', { clsText });
  const sentencesOf = (checklist) => checklist.lines.map((line) => (line.reason === null ? null : reasonSentence(line.reason)));
  // The default list of one table, held against the app's own check of it. `more` replaces
  // fields of the context.
  function listFor(account, anActivity, label, more = {}) {
    const ctx = contextFor(account, more);
    const call = taskCall(anActivity, variantNamed(anActivity, label));
    const checklist = genericChecklist(ctx, call);
    expect(checkChecklist(checklist, ctx, call), `${anActivity.id}, ${label}`).toEqual([]);
    return checklist;
  }

  it('genericChecklist: food, a prayer restore and the boost of the class, each with the first found member', () => {
    const banshees = task('Banshees');
    const checklist = listFor(ofBank('mid'), banshees, 'Melee');

    expect(checklist).toEqual({
      heading: HEADING,
      annotated: true,
      lines: [
        { cls: 'food', clsText: 'food', ref: itemView('Shark', SHARK), have: 200, reason: found('Shark', 'food', 200) },
        { cls: 'prayerRestore', clsText: 'prayer restore', ref: itemView('Super restore', SUPER_RESTORE_4), have: 10, reason: found('Super restore', 'prayer restore', 10) },
        { cls: 'meleeBoost', clsText: 'melee boost', ref: itemView('Super combat potion', SUPER_COMBAT_POTION_4), have: 12, reason: found('Super combat potion', 'melee boost', 12) },
      ],
    });
    expect(reasonSentence(checklist.heading)).toBe("GearScape's default list. It is not from the wiki.");
    expect(sentencesOf(checklist)).toEqual([
      'Shark is the best food found in your synced bank (200).',
      'Super restore is the best prayer restore found in your synced bank (10).',
      'Super combat potion is the best melee boost found in your synced bank (12).',
    ]);
    // Plain data, and no line has what a cell of the wiki's grid has.
    expect(JSON.parse(JSON.stringify(checklist))).toEqual(checklist);
    for (const line of checklist.lines) expect(Object.keys(line)).toEqual(['cls', 'clsText', 'ref', 'have', 'reason']);

    // The first member in the order of the class, not the one that is held most: that bank
    // holds 47 Prayer potions and 10 Super restores.
    expect(contextFor(ofBank('mid')).ownership.total(index().idsOfPage('Prayer potion'))).toBe(47);
    // The boost is that of the class the table is written for.
    expect(listFor(ofBank('mid'), banshees, 'Ranged').lines.map((line) => [line.cls, line.ref?.wikiName ?? null, line.have])).toEqual([
      ['food', 'Shark', 200], ['prayerRestore', 'Super restore', 10], ['rangedBoost', 'Ranging potion', 15],
    ]);
    expect(listFor(ofBank('mid'), banshees, 'Ranged').lines[2].ref).toEqual(itemView('Ranging potion', RANGING_POTION_4));
    expect(listFor(ofBank('mid'), banshees, 'Magic (Barrage)').lines.map((line) => line.cls)).toEqual(['food', 'prayerRestore', 'magicBoost']);
    expect(listFor(ofBank('late'), banshees, 'Melee').lines.map((line) => [line.ref.wikiName, line.have])).toEqual([
      ['Manta ray', 300], ['Super restore', 150], ['Divine super combat potion', 60],
    ]);
    // A table for switching between classes, and one whose class is not known, name no boost.
    const doom = activity('Doom of Mokhaiotl/Strategies');
    expect([variantNamed(doom, 'Larvae').combatClass, variantNamed(doom, 'Melee Punish').combatClass]).toEqual(['mixed', null]);
    for (const label of ['Larvae', 'Melee Punish']) expect(listFor(ofBank('mid'), doom, label).lines.map((line) => line.cls), label).toEqual(['food', 'prayerRestore']);
    // The list does not hang on the task: it is the same without one.
    expect(genericChecklist(contextFor(ofBank('mid')), callFor(banshees, variantNamed(banshees, 'Melee')))).toEqual(checklist);
  });

  it('genericChecklist: a class with nothing found says so', () => {
    // The early bank holds swordfish and Prayer potions, and no potion that boosts.
    const checklist = listFor(ofBank('early'), task('Banshees'), 'Ranged');

    expect(checklist.lines).toEqual([
      { cls: 'food', clsText: 'food', ref: itemView('Swordfish', SWORDFISH), have: 60, reason: found('Swordfish', 'food', 60) },
      { cls: 'prayerRestore', clsText: 'prayer restore', ref: itemView('Prayer potion', PRAYER_POTION_4), have: 6, reason: found('Prayer potion', 'prayer restore', 6) },
      { cls: 'rangedBoost', clsText: 'Ranged boost', ref: null, have: 0, reason: none('Ranged boost') },
    ]);
    expect(sentencesOf(checklist)[2]).toBe('No Ranged boost was found in your synced bank.');
    expect(checklist.lines[2].reason).toMatchObject({ severity: 'warn', provenance: 'ACCOUNT' });

    // A bank that holds nothing of any class.
    const bare = listFor(holding([[ABYSSAL_WHIP]]), task('Banshees'), 'Melee');
    expect(bare.annotated).toBe(true);
    expect(bare.lines.map((line) => [line.ref, line.have, line.reason])).toEqual([
      [null, 0, none('food')], [null, 0, none('prayer restore')], [null, 0, none('melee boost')],
    ]);
    // A member that needs two potions is found only with both, and is named as the pair.
    const pair = listFor(holding([[SUPER_ATTACK_4, 5], [SUPER_STRENGTH_2, 3]]), task('Banshees'), 'Melee').lines[2];
    expect(pair).toMatchObject({ ref: itemView('Super attack', SUPER_ATTACK_4), have: 3 });
    expect(reasonSentence(pair.reason)).toBe('Super attack with Super strength is the best melee boost found in your synced bank (3).');
    expect(listFor(holding([[SUPER_ATTACK_4, 5]]), task('Banshees'), 'Melee').lines[2].reason).toEqual(none('melee boost'));
  });

  it('genericChecklist: it never adds an antifire potion of its own', () => {
    // Every monster of these tasks is a dragon, and the bank holds both kinds of potion against
    // dragonfire. Against a wyvern's icy breath no potion helps, and against a drake the wiki
    // asks for none: only a row of required items may ask for one (amendment 11.5), and then
    // it is a line of its own above the list.
    const account = accountWith({ bank: [...bank('mid'), { id: EXTENDED_SUPER_ANTIFIRE_4, qty: 10 }, { id: SUPER_ANTIFIRE_4, qty: 10 }] });
    // The fixtures hold no row of a drake: one made by hand, and the task built around it.
    const drake = { page: 'Drake', sub: 'Drake', name: 'Drake', ids: [8612], combatLevel: 192, slayerLevel: 84, slayerXp: 268.7, categories: ['Drakes'], assignedBy: ['konar'], attributes: ['dragon'], isDefault: true };
    const drakes = buildActivity({
      id: 'slayer:drakes',
      kind: 'slayerTask',
      title: 'Drakes',
      pages: [{ page: slayerParsedPage('Slayer training'), role: 'generic' }],
      monsters: [{ name: 'Drake', version: '', page: 'Drake' }],
      categories: ['Drakes'],
      slayer: { category: 'Drakes', taskNames: [], tier: 'T3', ownTable: false },
    }, slayerEnv());
    const antifire = ['superAntifire', 'antifire'].flatMap((cls) => classIndex().members(cls).flatMap((member) => member.ids));
    expect(antifire).toContain(EXTENDED_ANTIFIRE_4);

    const cases = [
      [drakes, 'Melee', { monsters: [drake] }],
      [task('Skeletal Wyverns'), 'Melee', {}],
      [task('Skeletal Wyverns'), 'Ranged', {}],
      [task('Blue Dragons'), 'Melee', {}],
    ];
    for (const [anActivity, label, more] of cases) {
      // Every row of the task is known to be a dragon.
      const rows = contextFor(account, more).monstersOf(anActivity);
      expect(rows.length, anActivity.id).toBeGreaterThan(0);
      expect(rows.every((row) => row.attributes.includes('dragon')), anActivity.id).toBe(true);

      const checklist = listFor(account, anActivity, label, more);
      expect(checklist.lines.map((line) => line.cls), anActivity.id).toEqual(['food', 'prayerRestore', label === 'Ranged' ? 'rangedBoost' : 'meleeBoost']);
      for (const line of checklist.lines) expect(antifire, `${anActivity.id}: ${line.cls}`).not.toContain(line.ref.id);
      expect(JSON.stringify(checklist), anActivity.id).not.toMatch(/antifire|dragonfire/i);
    }
  });

  it('genericChecklist: with an unknown bank it names the classes and nothing else', () => {
    const bare = (cls, clsText) => ({ cls, clsText, ref: null, have: null, reason: null });
    const named = { heading: HEADING, annotated: false, lines: [bare('food', 'food'), bare('prayerRestore', 'prayer restore'), bare('meleeBoost', 'melee boost')] };

    // No section at all, and an account whose inventory holds food while its bank is not known.
    for (const account of [accountWith({}), accountWith({ inventory: bank('mid'), equipment: [] })]) {
      expect(listFor(account, task('Banshees'), 'Melee')).toEqual(named);
    }
    // The app before the item-index dataset has arrived: no potion can be matched to its page.
    const partial = buildWikiItemIndex({ itemRows: null, equipment: equipment(), aliases: aliases(), mapping: mapping() });
    expect(listFor(ofBank('mid'), task('Banshees'), 'Melee', { index: partial, classIndex: buildClassIndex(tables().consumableClasses, partial) })).toEqual(named);
    // Without the table of classes a class has no words: it is named by its key alone.
    expect(listFor(ofBank('mid'), task('Banshees'), 'Melee', { classIndex: null })).toEqual({
      heading: HEADING,
      annotated: false,
      lines: [bare('food', null), bare('prayerRestore', null), bare('meleeBoost', null)],
    });
  });

  it('checkChecklist reports a planted violation', () => {
    const some = (pattern) => expect.arrayContaining([expect.stringMatching(pattern)]);
    const banshees = task('Banshees');
    // → the lines of the check after `tamper` changed a copy of the list of an account.
    const from = (account) => {
      const ctx = contextFor(account);
      const call = taskCall(banshees, variantNamed(banshees, 'Melee'));
      const checklist = genericChecklist(ctx, call);
      return (tamper) => {
        const copy = structuredClone(checklist);
        tamper(copy);
        return checkChecklist(copy, ctx, call);
      };
    };
    const mid = from(ofBank('mid'));

    expect(mid(() => {})).toEqual([]);
    expect(mid((list) => { list.heading = reason('INV_SWITCH'); })).toEqual(some(/^heading: it is not INV_GENERIC/));
    // A line of the list is no cell of the wiki's grid.
    expect(mid((list) => { list.lines[0].status = 'owned'; })).toEqual(some(/^line 1: a status, which only a cell of the wiki's grid has/));
    expect(mid((list) => { list.lines[0].need = 4; })).toEqual(some(/^line 1: a need, which only a cell of the wiki's grid has/));
    // Found: the first member of the class that is held, with what is held of it.
    expect(mid((list) => { Object.assign(list.lines[0], { ref: itemView('Lobster', LOBSTER), reason: reason('INV_CLASS_FOUND', { chosen: 'Lobster', clsText: 'food', have: 200 }) }); }))
      .toEqual(some(/^line 1: Lobster is named, and the first found member of the class is Shark/));
    expect(mid((list) => { list.lines[0].have = 201; })).toEqual(some(/^line 1: have is 201, and 200 are held/));
    expect(mid((list) => { Object.assign(list.lines[0], { ref: null, have: 0, reason: reason('INV_CLASS_NONE', { clsText: 'food' }) }); }))
      .toEqual(some(/^line 1: INV_CLASS_NONE, and Shark is held/));
    expect(mid((list) => { list.lines[0].reason = reason('INV_PLACEHOLDER', { clsText: 'any good food', chosen: 'Shark' }); }))
      .toEqual(some(/^line 1: the reason is INV_PLACEHOLDER/));
    // The classes of the list, in their order, and no other.
    expect(mid((list) => { list.lines.pop(); })).toEqual(some(/^lines: the classes are food, prayerRestore, and should be food, prayerRestore, meleeBoost/));
    expect(mid((list) => { list.lines.push({ cls: 'antifire', clsText: 'antifire potion', ref: null, have: 0, reason: reason('INV_CLASS_NONE', { clsText: 'antifire potion' }) }); }))
      .toEqual(some(/^lines: the classes are food, prayerRestore, meleeBoost, antifire, and should be/));
    expect(mid((list) => { list.annotated = false; })).toEqual(some(/^annotated is false, and should be true/));
    // Nothing found, and something named.
    const bare = from(holding([[ABYSSAL_WHIP]]));
    expect(bare((list) => { Object.assign(list.lines[0], { ref: itemView('Shark', SHARK), have: 1, reason: reason('INV_CLASS_FOUND', { chosen: 'Shark', clsText: 'food', have: 1 }) }); }))
      .toEqual(some(/^line 1: Shark is named, and no member of the class is held/));
    // Nothing is said while the bank is not known.
    const unknown = from(accountWith({}));
    expect(unknown((list) => { list.annotated = true; })).toEqual(some(/^annotated is true, and should be false/));
    expect(unknown((list) => { list.lines[1].have = 0; })).toEqual(some(/^line 2: a count or a reason while nothing may be said of the bank/));
    expect(unknown((list) => { list.lines[1].reason = reason('INV_CLASS_NONE', { clsText: 'prayer restore' }); })).toEqual(some(/^line 2: a count or a reason while nothing may be said of the bank/));
  });
});

// The grid of a "Void with switches" tab (the set alternative plan, D26 and D28, task 8): the
// switches GearScape adds stand first, as cells of their own, and a cell the tab wears is dropped.
describe('inventory: the grid of Void with switches', () => {
  const ARMADYL_CROSSBOW = 11785;
  const RUBY_DRAGON_BOLTS_E = 21944;
  const ELITE_VOID_TOP = 13072;
  const some = (pattern) => expect.arrayContaining([expect.stringMatching(pattern)]);
  // A switch as voidSwitches() adds it, for ranged from the table "Setup 1".
  const switchCell = (id, part = 'weapon', qty = 1) => ({
    raw: null, kind: 'item', ref: heldRef(index(), id), qty, noted: false, origin: 'switches', switchOf: { cls: 'ranged', part, variantId: 'Synthetic#g0', variantLabel: 'Setup 1', ownedId: id },
  });
  // The grid of one line, annotated with the switches and what the tab wears, and its check.
  function laid(written, account, cells, worn = []) {
    const anActivity = activityWith(`{{Inventory|${written}}}`);
    const [variant] = anActivity.variants;
    const call = callFor(anActivity, variant);
    const ctx = contextFor(account);
    const grid = variant.inventories[0];
    const result = annotateInventory(grid, ctx, call, { mode: 'bank', special: [], roles: null, switches: { cells, worn } });
    const check = (tamper = () => {}, wornNow = worn) => {
      const copy = structuredClone(result);
      tamper(copy);
      return checkInventory(copy, grid, ctx, call, 'bank', { special: [], roles: createRoleBook(ctx, call, { worn: wornNow }), switches: { worn: wornNow } });
    };
    return { result, check, ctx, call, grid };
  }

  it('inventory: an added switch stands first, holds its copy, is counted, and is held to the bank', () => {
    const switches = [switchCell(ARMADYL_CROSSBOW), switchCell(RUBY_DRAGON_BOLTS_E, 'ammo', 120)];
    const { result, check } = laid('Shark|Shark', holding([[ARMADYL_CROSSBOW], [RUBY_DRAGON_BOLTS_E, 120], [SHARK, 2]]), switches);
    const style = reason('INV_SWITCH_STYLE', { item: 'Armadyl crossbow', part: 'weapon', style: 'ranged', variant: 'Setup 1' });
    expect(result.cells[0]).toEqual({
      raw: null,
      ref: itemView('Armadyl crossbow', ARMADYL_CROSSBOW),
      cls: null,
      clsText: null,
      qty: 1,
      noted: false,
      // need its qty, have what the bank holds of its copy, held its qty.
      need: 1,
      have: 1,
      status: 'switch',
      chosen: null,
      reason: style,
      warning: null,
      held: 1,
      heldAs: null,
      standIn: null,
      coveredBy: null,
      switchOf: { cls: 'ranged', part: 'weapon', variantId: 'Synthetic#g0', variantLabel: 'Setup 1', ownedId: ARMADYL_CROSSBOW },
    });
    // The ammunition names the weapon switch it goes with, and holds the whole stack.
    expect(result.cells[1]).toMatchObject({ status: 'switch', need: 120, have: 120, held: 120, reason: reason('INV_SWITCH_STYLE', { item: 'Ruby dragon bolts (e)', part: 'ammo', style: 'ranged', variant: 'Setup 1', weapon: 'Armadyl crossbow' }) });
    expect(result.cells.slice(2, 4).map((cell) => [cell.raw, cell.status, cell.held])).toEqual([['Shark', 'owned', 1], ['Shark', 'owned', 1]]);
    expect(result.cells.slice(4).every((cell) => cell === null)).toBe(true);
    expect(result).toMatchObject({ switches: 2, pushed: 0, switchesOver: 0, dropped: [] });
    // A line of its own, before those of the wiki's groups; nothing of it is "not found".
    expect(result.lines.map((line) => [line.ref.wikiName, line.status, line.need])).toEqual([['Armadyl crossbow', 'switch', 1], ['Ruby dragon bolts (e)', 'switch', 120], ['Shark', 'owned', 2]]);
    expect(result.notFound).toEqual([]);
    expect(check()).toEqual([]);

    // Held to the bank: a switch that holds less than it says, one drawn twice, one the tab wears.
    expect(check((copy) => { copy.cells[0].held = 0; })).toEqual(some(/^switch Armadyl crossbow: rule 22: the switch holds 0 of 1/));
    expect(check((copy) => { copy.cells[27] = structuredClone(copy.cells[0]); copy.switches = 3; }))
      .toEqual(some(/^switch Armadyl crossbow: rule 22: the switch Armadyl crossbow takes a copy another switch takes, and 1 is held/));
    expect(check((copy) => { copy.cells[27] = structuredClone(copy.cells[0]); copy.switches = 3; })).toEqual(some(/^held: 2 of Armadyl crossbow are drawn, and 1 is held/));
    expect(check(() => {}, [ARMADYL_CROSSBOW])).toEqual(some(/^switch Armadyl crossbow: rule 22: the switch Armadyl crossbow is worn by the setup, and 1 is held/));
    // A switch that does not say what it is for, and one after a cell of the wiki.
    expect(check((copy) => { copy.cells[0].reason = reason('INV_SWITCH'); })).toEqual(some(/^switch Armadyl crossbow: rule 22: the switch does not say what it is for \(INV_SWITCH_STYLE\)/));
    expect(check((copy) => { [copy.cells[1], copy.cells[2]] = [copy.cells[2], copy.cells[1]]; })).toEqual(some(/^grid: rule 22: a switch stands after a cell of the wiki/));
    // Without the switches option the result is no longer the wiki's grid.
    const { ctx, call, grid } = laid('Shark|Shark', holding([[ARMADYL_CROSSBOW], [RUBY_DRAGON_BOLTS_E, 120], [SHARK, 2]]), switches);
    expect(checkInventory(result, grid, ctx, call, 'bank', { special: [] })).toEqual(some(/^slot 1: the cell is not the wiki's/));
  });

  it('inventory: a cell the tab wears is dropped, and no other inventory has the keys of a switches grid', () => {
    // The tab wears the bank's one Elite void top: its cell is dropped, in no cell, line or folded list.
    const { result, check } = laid('Elite void top|Shark', holding([[ELITE_VOID_TOP], [SHARK, 2]]), [], [ELITE_VOID_TOP]);
    expect(result.dropped).toEqual([{ where: 'cells', at: 0, raw: 'Elite void top' }]);
    expect(result.cells[0]).toMatchObject({ raw: 'Shark', status: 'owned', held: 1 });
    expect(result.cells.slice(1).every((cell) => cell === null)).toBe(true);
    expect(result.lines.map((line) => line.ref.wikiName)).toEqual(['Shark']);
    expect(result.notFound).toEqual([]);
    expect(check()).toEqual([]);
    expect(check((copy) => { copy.dropped = []; })).toEqual(some(/^dropped: rule 22: Elite void top is worn with every held copy, and it is not dropped/));
    // A second top held is not packed beside the one worn.
    const two = laid('Elite void top|Shark', holding([[ELITE_VOID_TOP, 2], [SHARK, 2]]), [], [ELITE_VOID_TOP]);
    expect(two.result.dropped).toEqual([{ where: 'cells', at: 0, raw: 'Elite void top' }]);
    expect(two.check()).toEqual([]);
    // Any other inventory, and the switches option in Recommended, keep the wiki's grid.
    const plain = annotate(activityWith('{{Inventory|Elite void top|Shark}}'), holding([[ELITE_VOID_TOP], [SHARK, 2]]));
    for (const key of ['switches', 'pushed', 'switchesOver', 'dropped']) expect(plain, key).not.toHaveProperty(key);
    expect(plain.cells[0]).toMatchObject({ raw: 'Elite void top', switchOf: null });
    const anActivity = activityWith('{{Inventory|Elite void top|Shark}}');
    const wiki = annotateInventory(anActivity.variants[0].inventories[0], contextFor(holding([[ELITE_VOID_TOP]])), callFor(anActivity, anActivity.variants[0]), { mode: 'recommended', switches: { cells: [switchCell(ARMADYL_CROSSBOW)], worn: [ELITE_VOID_TOP] } });
    expect(wiki).not.toHaveProperty('switches');
    expect(wiki.cells[0].raw).toBe('Elite void top');
  });
});
