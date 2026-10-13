// Inventory advice (amendment 10): the classes of consumables that may stand in for each other,
// what each of the 28 slots of a wiki inventory gets said about it, and the supplies the boss
// list names as missing. Most inventories here are written by hand, as the wiki writes them,
// and go through the app's own template parsers; ids and quantities are those of the fixture
// slices and of the four banks.
import { describe, expect, it } from 'vitest';
import { buildWikiItemIndex } from '../../../src/shared/items/wikiIndex.js';
import { midPrice } from '../../../src/shared/prices.js';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { annotateInventory, buildClassIndex, checkInventory, supplyGaps } from '../../../src/shared/setup/inventory.js';
import { parseInventory, parseRunePouch } from '../../../src/shared/setup/invTemplates.js';
import { parsePage } from '../../../src/shared/setup/page.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import { findTemplates } from '../../../src/shared/setup/wikitext.js';
import {
  accountWith,
  activity,
  activityEnv,
  aliases,
  bank,
  callFor,
  classIndex,
  contextFor,
  equipment,
  index,
  itemRows,
  mapping,
  pageEntry,
  prices,
  syntheticPage,
  tables,
} from './data.js';

const SHARK = 385;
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

// The annotated inventory of such an activity. In bank mode the special-attack weapons are
// those the selection of the same variant found, as buildSetup() hands them over.
function annotate(anActivity, account, { mode = 'bank', ctx = contextFor(account) } = {}) {
  const [variant] = anActivity.variants;
  const call = callFor(anActivity, variant);
  const special = mode === 'bank' && ctx.ownership.bankKnown ? selectSlots(ctx, call).special : [];
  return annotateInventory(variant.inventories[0], ctx, call, { mode, special });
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
    expect(classes.fallbacks('superAntifire')).toEqual([{ to: 'antifire', warn: 'INV_NEEDS_SHIELD', onlyIds: null }]);
    expect(classes.fallbacks('antifire')).toEqual([{ to: 'superAntifire', warn: null, onlyIds: null }]);
    // Of the poison cures only Antidote++ keeps venom away, in each of its doses.
    expect(classes.fallbacks('antivenom')).toEqual([{ to: 'antipoison', warn: null, onlyIds: [5952, 5958, 5956, 5954] }]);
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

    expect(Object.keys(result)).toEqual(['label', 'source', 'orient', 'annotated', 'why', 'cells', 'overflow', 'lines', 'runePouch']);
    expect(result).toMatchObject({ label: 'Inventory 1', source: 'wiki', orient: 'v', annotated: true, why: null, overflow: [], runePouch: null });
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
      });
    }
    expect(result.lines).toEqual([{ ref: itemView('Shark', SHARK), clsText: null, need: 3, have: 200, status: 'owned', reason: found }]);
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
      { ref: null, clsText: 'any good food', need: 2, have: 200, status: 'placeholder', reason: food.reason },
      { ref: null, clsText: 'a prayer restore', need: 1, have: 10, status: 'placeholder', reason: prayer.reason },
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
    expect(cellOf(written, ofBank('early'))).toMatchObject({ have: 0, chosen: null, reason: reason('INV_PLACEHOLDER_NONE', { clsText }) });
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

  it('an anti-venom is replaced only by Antidote++', () => {
    expect(cellOf('Anti-venom+(4)', holding([[ANTIDOTE_PP_4, 6], [SUPERANTIPOISON_4, 4]]))).toMatchObject({
      status: 'substitute',
      chosen: itemView('Antidote++', ANTIDOTE_PP_4),
      reason: reason('INV_SUB_CLASS', { wikiItem: 'Anti-venom+(4)', chosen: 'Antidote++', clsText: 'poison protection' }),
      warning: null,
    });
    expect(cellOf('Anti-venom+(4)', holding([[SUPERANTIPOISON_4, 4]]))).toMatchObject({
      status: 'missing',
      chosen: null,
      reason: reason('INV_MISSING', { item: 'Anti-venom+(4)', price: midPrice(prices()[ANTI_VENOM_PLUS_4]) }),
    });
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
    // Only the item of the same name: a shark is not what the wiki's Wilderness food stands for.
    expect(cell('Blighted manta ray', holding([[SHARK, 100]]))).toMatchObject({ status: 'missing', chosen: null, reason: reason('INV_MISSING', { item: 'Blighted manta ray' }) });
    expect(cell('Blighted manta ray', holding([[BLIGHTED_MANTA_RAY, 5]]))).toMatchObject({ status: 'owned', have: 5 });
    // A blighted item works in the Wilderness only, and stands in for nothing.
    expect(cell('Manta ray', holding([[BLIGHTED_MANTA_RAY, 50]]))).toMatchObject({ status: 'missing', chosen: null, reason: reason('INV_MISSING', { item: 'Manta ray', price: midPrice(prices()[MANTA_RAY]) }) });
    expect(cell('{{Cheap food}}', holding([[BLIGHTED_MANTA_RAY, 50]]))).toMatchObject({ chosen: null, reason: reason('INV_PLACEHOLDER_NONE', { clsText: 'any good food' }) });
  });

  it('Cooked karambwan and Saradomin brew are never substituted', () => {
    // The mid bank without its karambwans: sharks, prayer potions and super restores are left.
    const account = ofBank('mid', [COOKED_KARAMBWAN]);

    expect(cellOf('Cooked karambwan', account)).toMatchObject({
      have: 0,
      status: 'missing',
      chosen: null,
      reason: reason('INV_MISSING', { item: 'Cooked karambwan', price: midPrice(prices()[COOKED_KARAMBWAN]) }),
    });
    expect(cellOf('Saradomin brew(4)', account)).toMatchObject({
      status: 'missing',
      chosen: null,
      reason: reason('INV_MISSING', { item: 'Saradomin brew(4)', price: midPrice(prices()[SARADOMIN_BREW_4]) }),
    });
    expect(cellOf('Cooked karambwan', ofBank('mid'))).toMatchObject({ have: 80, status: 'owned' });
  });

  it('a gear switch is found, replaced from the special list, or missing', () => {
    const table = () => activityWith('{{Inventory|Dragon claws|Abyssal whip|Bandos godsword}}', {
      slots: { weapon: ['Abyssal whip'], special: ['Dragon claws', 'Voidwaker'] },
    });
    const gearSwitch = reason('INV_SWITCH');

    // Found: the claws, and the whip, which is equipment whether or not it is in hand.
    const found = annotate(table(), holding([[ABYSSAL_WHIP], [DRAGON_CLAWS]])).cells;
    expect(found[0]).toMatchObject({ ref: itemView('Dragon claws', DRAGON_CLAWS), need: 1, have: 1, status: 'owned', chosen: null, reason: gearSwitch });
    expect(found[1]).toMatchObject({ need: 1, have: 1, status: 'owned', reason: gearSwitch });
    // Not found and no special-attack weapon of the table: nothing stands in for it.
    expect(found[2]).toMatchObject({ have: 0, status: 'missing', chosen: null, reason: reason('INV_SWITCH_MISSING', { item: 'Bandos godsword' }) });
    expect(reasonSentence(found[2].reason)).toBe('Gear switch from the wiki setup. Bandos godsword was not found in your synced bank.');

    // The claws are on the table's special list, and the Voidwaker of that list is found.
    const replaced = annotate(table(), holding([[ABYSSAL_WHIP], [VOIDWAKER]])).cells;
    expect(replaced[0]).toMatchObject({ have: 0, status: 'substitute', chosen: itemView('Voidwaker', VOIDWAKER), reason: gearSwitch, warning: null });
    expect(replaced[2]).toMatchObject({ status: 'missing', chosen: null });

    // Nothing of the special list is found.
    const missing = annotate(table(), holding([[ABYSSAL_WHIP]])).cells;
    expect(missing[0]).toMatchObject({ status: 'missing', chosen: null, reason: reason('INV_SWITCH_MISSING', { item: 'Dragon claws' }) });
    // A switch is never replaced by a consumable, whatever the bank holds.
    expect(annotate(table(), ofBank('mid')).cells[0]).toMatchObject({ status: 'missing', chosen: null });
  });

  it('a stack of a gear switch that is held in part is partly found', () => {
    // Darts are a weapon: 200 of the 500 the wiki packs.
    expect(cellOf('Dragon dart\\500', holding([[DRAGON_DART, 200]]))).toMatchObject({
      need: 500,
      have: 200,
      status: 'partial',
      reason: reason('INV_PARTIAL', { have: 200, need: 500 }),
    });
    expect(cellOf('Dragon dart\\500', holding([[DRAGON_DART, 2000]]))).toMatchObject({ have: 2000, status: 'owned', reason: reason('INV_SWITCH') });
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
    expect(cellOf('Rune pouch', ofBank('early'))).toMatchObject({ have: 0, status: 'missing', reason: reason('INV_MISSING', { item: 'Rune pouch' }) });
    expect(cellOf('Divine rune pouch', ofBank('early'))).toMatchObject({ status: 'missing', reason: reason('INV_MISSING', { item: 'Divine rune pouch' }) });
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

  it('the two-potion member is named as the amendment names it', () => {
    const both = cellOf('Super combat potion(4)', holding([[SUPER_ATTACK_4, 4], [SUPER_STRENGTH_4, 4]]));

    expect(both).toMatchObject({
      have: 0,
      status: 'substitute',
      // The picture is the first of the two potions.
      chosen: itemView('Super attack', SUPER_ATTACK_4),
      reason: reason('INV_SUB_CLASS', { wikiItem: 'Super combat potion(4)', chosen: 'Super attack with Super strength', clsText: 'melee boost' }),
      warning: null,
    });
    // One of the two is no member.
    for (const alone of [SUPER_ATTACK_4, SUPER_STRENGTH_4]) {
      expect(cellOf('Super combat potion(4)', holding([[alone, 4]])), String(alone)).toMatchObject({
        status: 'missing',
        chosen: null,
        reason: reason('INV_MISSING', { item: 'Super combat potion(4)', price: midPrice(prices()[12695]) }),
      });
    }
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
            { ref: itemView('Law rune', LAW_RUNE), need: 1, have: null },
            { ref: itemView('Dust rune', 4696), need: 1, have: null },
            { ref: itemView('Chaos rune', 562), need: 1, have: null },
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
        // A stack amount is the need, and a rune without one needs 1.
        { ref: itemView('Death rune', DEATH_RUNE), need: 1000, have: 600 },
        { ref: itemView('Blood rune', 565), need: 1, have: 0 },
        { ref: itemView('Law rune', LAW_RUNE), need: 1, have: 50 },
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
    const result = annotate(activityWith('{{Inventory|Dwarven rock cake (cool)|{{Skill clickpic|Prayer}}|Dwarven rock cake (cool)}}'), ofBank('mid'));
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
    });
    expect(template).toMatchObject({ raw: '{{Skill clickpic|Prayer}}', ref: null, need: 1, have: null, status: 'unresolved', reason: reason('INV_UNRESOLVED', { raw: '{{Skill clickpic|Prayer}}' }) });
    expect(result.lines.map((line) => [line.ref?.wikiName ?? null, line.need, line.have, line.status])).toEqual([
      ['Dwarven rock cake (cool)', 2, null, 'unresolved'],
      [null, 1, null, 'unresolved'],
    ]);
    expect(reasonSentence(cake.reason)).toBe('The wiki lists \u201cDwarven rock cake (cool)\u201d. GearScape could not match it to an item.');
  });

  it('a missing item carries its price when prices are known and none when they are not', () => {
    const account = ofBank('early');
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
      { ref: itemView('Dragon claws', DRAGON_CLAWS), clsText: null, need: 1, have: 1, status: 'owned', reason: reason('INV_SWITCH') },
      { ref: itemView('Shark', SHARK), clsText: null, need: 1, have: 10, status: 'owned', reason: reason('INV_WIKI', { have: 10, need: 1 }) },
      // The Voidwaker is found and no cell names it. The claws have their line; the godsword is not found.
      { ref: itemView('Voidwaker', VOIDWAKER), clsText: null, need: 1, have: 1, status: 'owned', reason: reason('INV_SWITCH') },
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
    // weapon in hand: the claws are not found, and the one whip is worn.
    const packed = activityWith('{{Inventory|Dragon claws|Shark}}', { slots });
    const result = annotate(packed, holding([[ABYSSAL_WHIP], [SHARK, 10]]));
    expect(result.cells[0]).toMatchObject({ status: 'missing', chosen: null, reason: reason('INV_SWITCH_MISSING', { item: 'Dragon claws' }) });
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
    const { special } = selectSlots(ctx, call);
    expect(special.map((entry) => entry.ref.wikiName)).toEqual(['Toxic blowpipe']);
    const result = annotateInventory(variant.inventories[0], ctx, call, { mode: 'bank', special });

    expect(result.cells.map((cell) => cell.status)).toEqual([
      // Diamond dragon bolts (e): a switch that is on no special list.
      'missing',
      // Divine ranging potion(3), Extended super antifire(2), Extended anti-venom+: the bank's
      // Ranging potion, Extended antifire and Antidote++ stand in.
      'substitute', 'substitute', 'substitute',
      // Zaryte crossbow, on the special list: the blowpipe of that list is found.
      'substitute',
      'placeholder', 'placeholder', 'placeholder',
      'owned',
      'placeholder', 'placeholder', 'placeholder', 'placeholder', 'placeholder',
      'owned', 'owned', 'owned', 'owned', 'owned', 'owned', 'owned', 'owned', 'owned', 'owned',
      // Divine rune pouch: the bank holds the plain pouch.
      'partial',
      // Guthix rest, in no class.
      'missing', 'missing', 'missing',
    ]);
    expect(result.cells[4]).toMatchObject({ chosen: itemView('Toxic blowpipe', 12926), reason: reason('INV_SWITCH') });
    expect(result.cells[2].warning).toEqual(reason('INV_NEEDS_SHIELD', { chosen: 'Extended antifire' }));
    // Eleven karambwans (slot 9 and slots 15 to 24) of the 80 held.
    expect(result.cells[8]).toMatchObject({ need: 11, have: 80 });
    expect(result.lines.map((line) => [line.ref?.wikiName ?? line.clsText, line.need, line.status])).toEqual([
      ['Diamond dragon bolts (e)', 1, 'missing'],
      ['Divine ranging potion(3)', 1, 'substitute'],
      ['Extended super antifire(2)', 1, 'substitute'],
      ['Extended anti-venom+', 1, 'substitute'],
      ['Zaryte crossbow', 1, 'substitute'],
      ['a prayer restore', 3, 'placeholder'],
      ['Cooked karambwan', 11, 'owned'],
      ['any good food', 5, 'placeholder'],
      ['Divine rune pouch', 1, 'partial'],
      ['Guthix rest', 3, 'missing'],
      // The found special-attack weapon, which no cell names.
      ['Toxic blowpipe', 1, 'owned'],
    ]);
    expect(result.runePouch).toMatchObject({ pouchFound: 'rune' });
    expect(result.runePouch.runes.map((rune) => [rune.ref.wikiName, rune.need, rune.have])).toEqual([['Law rune', 1, 0], ['Dust rune', 1, 0], ['Chaos rune', 1, 0]]);
    expect(checkInventory(result, variant.inventories[0], ctx, call, 'bank')).toEqual([]);
    // Plain data, and the same on a second run.
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
    expect(annotateInventory(variant.inventories[0], ctx, call, { mode: 'bank', special })).toEqual(result);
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
