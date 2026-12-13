// The switch check of the dry run (scripts/dry-run-sets.mjs; the set alternative plan, task 3 and
// 5.1): every stand-in of a drawn inventory, and every gear-switch cell left empty, held to a reading
// of the dry run's own. The check goes over the saved wiki data in the dry run, which no test reads;
// here the views are built from the fixtures by the app's own buildSetup() and otherInventories(), as
// the engines build them, and each fault is shown to fail on a view doctored in one place. The
// Abyssal Sire is a fixture page; the shapes of Phantom Muspah and Theatre of Blood's Entry Mode are
// synthetic pages written with item names of the slices. Every bank is invented for the test.
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { datasetValues, writeDatasetCache } from '../../scripts/data/seed-cache.mjs';
import { SWITCH_FAULTS, SWITCH_KINDS, switchCheck, switchCheckData, switchReportLines, switchTally, switchVerdict } from '../../scripts/dry-run-sets.mjs';
import { dryRunReport, dryRunVerdict, measureDryRun, measureSwitchPass, slayerRunInput, slayerRuns, syntheticAccount } from '../../scripts/dry-run.mjs';
import { fixtureRaw } from '../../scripts/smoke-profile.mjs';
import { foundOnly } from '../../src/renderer/components/foundOnly.js';
import { buildSetup, otherInventories, summariseVariants, wornIds } from '../../src/shared/setup/buildSetup.js';
import { STAND_IN_KINDS } from '../../src/shared/setup/switches.js';
import * as fx from '../shared/setup/data.js';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/dry-run-sets.mjs');
const LINE = /^[A-Za-z][A-Za-z0-9 ._()-]*: -?\d+(\.\d+)?$/;
const SIRE = 'Abyssal Sire/Strategies';

const ABYSSAL_WHIP = 4151;
const AVAS_ACCUMULATOR = 10499;
const DRAGON_CLAWS = 13652;
const DRAGON_DEFENDER = 12954;
const DRAMEN_STAFF = 772;
const FIRE_CAPE = 6570;
const ANGLERFISH = 13441;
const SHARK = 385;
const SUPER_RESTORE_4 = 3024;
const TOXIC_BLOWPIPE = 12926;
const TRIDENT_OF_THE_SEAS = 11907;
const TWISTED_BOW = 20997;

// The datasets of the fixtures as the dry run's seeded cache holds them, for the check's own reading.
const VALUES = {
  'item-index': { rows: fx.itemRows() },
  equipment: fx.equipment(),
  aliases: fx.aliases(),
  prices: fx.prices(),
  mapping: fx.mapping(),
  monsters: { rows: fx.monsterRows() },
  'gear-tables': { pages: { [SIRE]: fx.pageEntry(SIRE) } },
};
// The check's reading over the fixture pages; one for a page written by hand reads that page.
const fixtureData = () => switchCheckData(fx.tables(), VALUES);
const dataOf = (activity) => switchCheckData(fx.tables(), VALUES, { pageOf: (title) => (title === activity.title ? { variants: activity.variants } : null) });

const holding = (held) => fx.accountWith({ bank: held.map(([id, qty = 1]) => ({ id, qty })) });
// The bank of the Sire's regression test of task 1, invented.
const SIRE_BANK = [
  [TOXIC_BLOWPIPE], [TRIDENT_OF_THE_SEAS], [DRAGON_CLAWS], [AVAS_ACCUMULATOR], [ABYSSAL_WHIP], [DRAGON_DEFENDER], [FIRE_CAPE], [DRAMEN_STAFF],
  [ANGLERFISH, 12], [SUPER_RESTORE_4, 10],
];

// Every variant of an activity as the engines show it in one mode, for an account: the summaries, the
// setup and the inventories below it, which in bank mode take their stand-ins from what the setup
// wears and carries. → { views: [SetupView], own: { data, account, setups } }, own for switchCheck():
// the bank-mode setups of the tables are the dry run's own built setups.
function shown(activity, account, data, mode = 'bank', task = {}) {
  const ctx = fx.contextFor(account);
  const call = fx.callFor(activity, null, task);
  const summaries = summariseVariants(ctx, call);
  const build = (variant, as) => {
    const result = buildSetup(ctx, { ...call, variant, summaries }, as);
    const bank = as === 'bank';
    const extras = otherInventories(ctx, { ...call, variant }, as, { carried: bank ? result.special : [], worn: bank ? wornIds(result.slots) : [] });
    return { activity: { id: activity.id, kind: activity.kind, title: activity.title }, mode: as, variants: summaries, result, extras };
  };
  const views = activity.variants.map((variant) => build(variant, mode));
  const setups = new Map(activity.variants.map((variant) => [variant.id, (mode === 'bank' ? views.find((view) => view.result.variantId === variant.id) : build(variant, 'bank')).result]));
  return { views: structuredClone(views), own: { data, account, setups } };
}
const faultsOf = (checked) => Object.fromEntries(SWITCH_FAULTS.map((fault) => [fault, checked.faults.filter((entry) => entry.fault === fault).length]));
const kinds = () => Object.fromEntries(SWITCH_KINDS.map((kind) => [kind, 0]));
const none = () => Object.fromEntries(SWITCH_FAULTS.map((fault) => [fault, 0]));
// The first cell of a view's inventories whose wiki item is `name`, with its inventory.
function cellNamed(view, name) {
  for (const inventory of [...view.result.inventories, ...view.extras]) {
    const cell = [...inventory.cells, ...inventory.overflow].find((each) => each?.ref?.wikiName === name);
    if (cell) return { inventory, cell };
  }
  throw new Error(`no cell of ${name}`);
}
// A cell that says nothing stands in for its gear switch. Its slot still counts as filled, so that the
// fault is this one alone.
function leaveEmpty(cell) {
  Object.assign(cell, { status: 'missing', have: 0, chosen: null, warning: null, held: 1, standIn: null, coveredBy: null, reason: { ...cell.reason, code: 'INV_SWITCH_MISSING' } });
}
// The Sire's eight tables with the bank of task 1, as "From my bank" shows them.
const sire = () => shown(fx.activity(SIRE), holding(SIRE_BANK), fixtureData());

// A page of several gear tables written by hand, with one grid that belongs to no table.
const grid = (...names) => `{{Inventory|${names.join('|')}}}`;
const MELEE_ARMOUR = { head: ['Torva full helm'], body: ['Torva platebody'], legs: ['Torva platelegs'], cape: ['Infernal cape'], feet: ['Primordial boots'], hands: ['Ferocious gloves'] };
const RANGED_ARMOUR = { head: ['Masori mask (f)'], body: ['Masori body (f)'], legs: ['Masori chaps (f)'], cape: ["Dizana's quiver"], feet: ['Avernic treads (max)'], hands: ['Zaryte vambraces'] };
const MAGIC_ARMOUR = { head: ['Ancestral hat'], body: ['Ancestral robe top'], legs: ['Ancestral robe bottom'], cape: ['Imbued god cape'], feet: ['Eternal boots'], hands: ['Tormented bracelet'] };
// Modelled on Phantom Muspah's "Magic & Ranged" (task 1): the grid carries the Twisted bow, the Zaryte
// crossbow and Ruby dragon bolts (e); the Ranged table lists the Armadyl and the Rune crossbow at
// weapon4 and weapon5. The first table, Magic, is the setup on screen.
const muspah = () => fx.syntheticTables([
  { label: 'Magic', slots: { ...MAGIC_ARMOUR, weapon: ["Tumeken's shadow", 'Trident of the Seas'] } },
  {
    label: 'Ranged',
    slots: { ...RANGED_ARMOUR, weapon: ['Twisted bow', 'Zaryte crossbow', 'Toxic blowpipe', 'Armadyl crossbow', 'Rune crossbow'], ammo: ['Ruby dragon bolts (e)', 'Ruby bolts (e)', 'Dragon arrow'] },
  },
], [grid('Twisted bow', 'Zaryte crossbow', 'Ruby dragon bolts (e)', 'Shark')]);
// A Ranged table that carries the Dragon claws; a Melee table whose weapon list names the tentacle and
// the claws (row 2) and whose special list names the Voidwaker and the claws (task 1).
const carrying = () => fx.syntheticTables([
  { label: 'Melee', slots: { ...MELEE_ARMOUR, weapon: ['Abyssal tentacle', 'Dragon claws'], special: ['Voidwaker', 'Dragon claws'] } },
  { label: 'Ranged', slots: { ...RANGED_ARMOUR, weapon: ['Toxic blowpipe'], special: ['Dragon claws'] } },
], [grid('Abyssal tentacle', 'Voidwaker', 'Shark')]);
// Modelled on Theatre of Blood's Entry Mode: its special list holds the poisoned dagger.
const entryMode = () => fx.syntheticTables([
  { label: 'Entry Mode', slots: { ...MELEE_ARMOUR, weapon: ['Scythe of Vitur'], special: ['Dragon dagger(p++)', 'Dragon claws'] } },
  { label: 'Melee', slots: { ...MELEE_ARMOUR, weapon: ['Abyssal whip'], special: ['Voidwaker', 'Dragon claws'] } },
], [grid('Dragon dagger(p++)', 'Voidwaker', 'Shark')]);

describe('dry run: the switch check', () => {
  it('dryRunSets: switchCheck finds nothing in sound views, and counts the stand-ins by kind and the slots that hold food instead', () => {
    const { views, own } = sire();
    expect(views).toHaveLength(8);
    const total = kinds();
    let spare = 0;
    let done = 0;
    for (const view of views) {
      const checked = switchCheck(view, own);
      expect(checked.faults, view.result.variantId).toEqual([]);
      for (const kind of SWITCH_KINDS) total[kind] += checked.counts.stoodIn[kind];
      // No slot of the page's one inventory stands empty while there is food: the full trip packs the four
      // slots the wiki leaves free and the six of what this bank has nothing for (the combat potion, the
      // Bracelet of slaughter, the rune pouch, the Ash sanctifier, the Sailors' amulet and the house
      // teleport) with what is left of the twelve Anglerfish, until there is none. The wiki's nine Super
      // restore(4) are more than the third of the supplies the share asks for, so the tenth stays in the
      // bank once the food is gone; the slots left empty are those its line counts.
      const [inventory] = view.extras;
      const packed = (why) => inventory.cells.filter((cell) => cell?.status === 'trip' && cell.reason.params.why === why).length;
      const empty = inventory.trip.lines.find((line) => line.code === 'TRIP_EMPTY')?.params.n ?? 0;
      expect([checked.counts.covered, packed('free'), packed('none') + checked.counts.empty, empty], view.result.variantId).toEqual([0, 4, 6, checked.counts.empty]);
      spare += checked.counts.spare;
      done += packed('done');
    }
    // The stands of task 1 on the eight tables, worked out there by hand: the Scorching bow takes the
    // blowpipe (listed) on the five tables that do not wear it; the Blood ancient sceptre the Trident
    // (listed) on the six that do not wear it; the Burning claws the Dragon claws on all eight, carried
    // on the two that carry them; the Ava's assembler the accumulator (a fill) on the six that do not
    // wear it.
    expect(total).toEqual({ ...kinds(), listed: 5 + 6, fill: 6, special: 6, carried: 2 });
    // In a fight the full trip packs the cells the older rule gave more food (INV_SPARE). Those covered by
    // what the setup wears: the bow on the three tables that wear the blowpipe, the sceptre on the two that
    // wear the Trident, the assembler on the two that wear the accumulator.
    expect(spare).toBe(0);
    expect(done).toBe(3 + 2 + 2);

    // On the setups that wear the blowpipe the trip packs the bow cell, and rightly: the one copy is worn.
    const ranged = views.find((view) => view.result.variantId === `${SIRE}#g2`);
    expect(cellNamed(ranged, 'Scorching bow').cell).toMatchObject({ status: 'trip', coveredBy: { ownedId: TOXIC_BLOWPIPE, by: 'worn' } });
    expect(wornIds(ranged.result.slots)).toContain(TOXIC_BLOWPIPE);
  });

  it('dryRunSets: switchCheck finds a cell left empty on a doctored view, and not one whose pick is worn, carried, or already another cell\'s stand-in', () => {
    // The Sire's Melee table (g3) draws the blowpipe for the Scorching bow; left empty, the cell has a
    // candidate that is held: the blowpipe, which the tables that name the bow wear.
    const { views, own } = sire();
    const melee = views.find((view) => view.result.variantId === `${SIRE}#g3`);
    expect(cellNamed(melee, 'Scorching bow').cell.standIn).toMatchObject({ ownedId: TOXIC_BLOWPIPE, kind: 'listed' });
    leaveEmpty(cellNamed(melee, 'Scorching bow').cell);
    const empty = switchCheck(melee, own);
    expect(faultsOf(empty)).toEqual({ ...none(), switchLeftEmpty: 1 });
    expect(empty.faults[0].problem).toBe('switchLeftEmpty: Inventory recommendations › Melee and ranged: Scorching bow is left empty, and Toxic blowpipe (fill, Recommended) is held');

    // Carried: the Ranged setup carries the Dragon claws, the tentacle's naming table picks them, and
    // the tentacle cell (a gear role) is rightly said to be covered by them.
    const page = carrying();
    const carried = shown(page, holding([[TOXIC_BLOWPIPE], [DRAGON_CLAWS], [SHARK]]), dataOf(page));
    const onRanged = carried.views[1];
    expect(onRanged.result.special.map((entry) => entry.ownedId)).toEqual([DRAGON_CLAWS]);
    expect(cellNamed(onRanged, 'Abyssal tentacle').cell).toMatchObject({ coveredBy: { ownedId: DRAGON_CLAWS, by: 'grid' } });
    expect(switchCheck(onRanged, carried.own).faults).toEqual([]);

    // Another cell's stand-in (the Muspah case): with one blowpipe the Twisted bow cell takes it, and
    // the Zaryte crossbow cell is rightly covered by it in a bank without another crossbow.
    const twisted = muspah();
    const one = shown(twisted, holding([[TRIDENT_OF_THE_SEAS], [TOXIC_BLOWPIPE]]), dataOf(twisted));
    const onMagic = one.views[0];
    expect(cellNamed(onMagic, 'Twisted bow').cell.standIn).toMatchObject({ ownedId: TOXIC_BLOWPIPE, kind: 'listed' });
    expect(cellNamed(onMagic, 'Zaryte crossbow').cell).toMatchObject({ status: 'covered', coveredBy: { ownedId: TOXIC_BLOWPIPE, by: 'grid' } });
    expect(switchCheck(onMagic, one.own).faults).toEqual([]);
    // The blowpipe drawn in the second cell instead: the Twisted bow is judged first, and found it free.
    const swapped = structuredClone(onMagic);
    const { inventory: swappedGrid, cell: bow } = cellNamed(swapped, 'Twisted bow');
    const zaryte = cellNamed(swapped, 'Zaryte crossbow').cell;
    Object.assign(zaryte, { ...bow, raw: zaryte.raw, ref: zaryte.ref });
    leaveEmpty(bow);
    const lineOf = (name) => swappedGrid.lines.find((line) => line.ref?.wikiName === name);
    const [bowLine, zaryteLine] = [lineOf('Twisted bow'), lineOf('Zaryte crossbow')];
    [bowLine.status, zaryteLine.status] = [zaryteLine.status, bowLine.status];
    const late = switchCheck(swapped, one.own);
    expect(faultsOf(late)).toEqual({ ...none(), switchLeftEmpty: 1 });
    expect(late.faults[0].problem).toMatch(/^switchLeftEmpty: Inventory 1: Twisted bow is left empty, and Toxic blowpipe \(listed, Ranged\) is held$/);
    // With a held pair each cell takes one; the second left empty is a fault.
    const pair = shown(twisted, holding([[TRIDENT_OF_THE_SEAS], [TOXIC_BLOWPIPE, 2]]), dataOf(twisted));
    expect(switchCheck(pair.views[0], pair.own).faults).toEqual([]);
    leaveEmpty(cellNamed(pair.views[0], 'Zaryte crossbow').cell);
    expect(faultsOf(switchCheck(pair.views[0], pair.own))).toEqual({ ...none(), switchLeftEmpty: 1 });
  });

  it('dryRunSets: a Void helm of no class is left empty where the bank holds the imbued Black mask a table wears on a task, as the app leaves it', () => {
    // The Ranged table names the imbued Slayer helmet, and wears the imbued Black mask of the bank on a task in its
    // place (lesserForms.js). The grid switches to the Void ranger helm: the mask does not do what a piece of the
    // Void set does, and the app stands nothing of a table in for a piece of no class of such a set.
    const BLACK_MASK_I = 11774;
    const page = fx.syntheticTables([
      { label: 'Melee', slots: { weapon: ['Abyssal whip'], head: ['Torva full helm'] } },
      { label: 'Ranged', slots: { weapon: ['Toxic blowpipe'], head: ['Slayer helmet (i)', 'Void ranger helm'] } },
    ], [grid('Toxic blowpipe', 'Void ranger helm', 'Shark')]);
    const task = { onTask: true, taskName: 'Abyssal demons', category: 'Abyssal Demons' };
    const { views, own } = shown(page, holding([[ABYSSAL_WHIP], [TOXIC_BLOWPIPE], [BLACK_MASK_I], [SHARK, 20]]), dataOf(page), 'bank', task);
    expect(own.setups.get(page.variants[1].id).slots.head.pick).toMatchObject({ ownedId: BLACK_MASK_I, wikiRow: 1 });
    const melee = views[0];
    expect(cellNamed(melee, 'Void ranger helm').cell).toMatchObject({ status: 'trip', standIn: null });
    expect(switchCheck(melee, own).faults).toEqual([]);
  });

  it('dryRunSets: specialLeftEmpty, coveredWrong, standInNotDrawn, standInWrongRole and standInInRecommended, each on a doctored view, and none on a sound one', () => {
    const fresh = () => sire();
    const viewOf = (made, n) => made.views.find((view) => view.result.variantId === `${SIRE}#g${n}`);

    // specialLeftEmpty: the Burning claws cell of "Recommended" (g0) takes the Dragon claws of the
    // special list of "Melee - No defence reduction"; left empty, they are held and free.
    const special = fresh();
    const recommended = viewOf(special, 0);
    expect(cellNamed(recommended, 'Burning claws').cell.standIn).toMatchObject({ ownedId: DRAGON_CLAWS, kind: 'special' });
    leaveEmpty(cellNamed(recommended, 'Burning claws').cell);
    const claws = switchCheck(recommended, special.own);
    expect(faultsOf(claws)).toEqual({ ...none(), specialLeftEmpty: 1 });
    expect(claws.faults[0].problem).toBe('specialLeftEmpty: Inventory recommendations › Melee and ranged: Burning claws is left empty, and Dragon claws (special, Melee - No defence reduction) is held');
    // A special-attack cell whose stand-in is a weapon the setup carries: the Voidwaker takes the
    // carried claws; left empty, that is a fault too (the carried weapons are no taken ones there).
    const page = carrying();
    const carried = shown(page, holding([[TOXIC_BLOWPIPE], [DRAGON_CLAWS], [SHARK]]), dataOf(page));
    expect(cellNamed(carried.views[1], 'Voidwaker').cell.standIn).toMatchObject({ ownedId: DRAGON_CLAWS, kind: 'carried' });
    leaveEmpty(cellNamed(carried.views[1], 'Voidwaker').cell);
    expect(faultsOf(switchCheck(carried.views[1], carried.own))).toEqual({ ...none(), specialLeftEmpty: 1 });
    // A poisoned name takes no stand-in: Dragon dagger(p++) is rightly empty, the claws held.
    const tob = entryMode();
    const poisoned = shown(tob, holding([[ABYSSAL_WHIP], [DRAGON_CLAWS, 2]]), dataOf(tob));
    expect(cellNamed(poisoned.views[1], 'Dragon dagger(p++)').cell.status).toBe('missing');
    expect(cellNamed(poisoned.views[1], 'Voidwaker').cell.standIn).toMatchObject({ ownedId: DRAGON_CLAWS, kind: 'carried' });
    expect(switchCheck(poisoned.views[1], poisoned.own).faults).toEqual([]);

    // standInNotDrawn: a stand-in whose cell holds nothing, which "From my bank" does not draw.
    const notDrawn = fresh();
    const melee = viewOf(notDrawn, 3);
    const { inventory, cell } = cellNamed(melee, 'Scorching bow');
    cell.held = 0;
    // The full trip (trip.js) packs every Anglerfish of the bank in the slots the wiki leaves free: the slot
    // is empty with no food left, and only the stand-in is wrong.
    expect(faultsOf(switchCheck(melee, notDrawn.own))).toEqual({ ...none(), standInNotDrawn: 1 });
    expect(foundOnly(inventory).cells[inventory.cells.indexOf(cell)]).toBeNull();
    expect(switchCheck(melee, notDrawn.own).faults.map((entry) => entry.problem)).toEqual([
      'standInNotDrawn: Inventory recommendations › Melee and ranged: Scorching bow is stood in by Toxic blowpipe, and its cells hold 0',
    ]);
    // With one Anglerfish taken out of its slot, one is left in the bank: the bow's slot is empty with
    // food left, and so are the two the trip left free once the food was gone.
    const fish = inventory.cells.findIndex((each) => each?.status === 'trip' && each.chosen.wikiName === 'Anglerfish');
    inventory.cells[fish] = null;
    expect(faultsOf(switchCheck(melee, notDrawn.own))).toEqual({ ...none(), slotLeftEmpty: 3, standInNotDrawn: 1 });
    // And one whose line is gone from the full list.
    const noLine = fresh();
    const lined = viewOf(noLine, 3);
    const own = cellNamed(lined, 'Scorching bow').inventory;
    own.lines = own.lines.filter((line) => line.ref?.wikiName !== 'Scorching bow');
    expect(faultsOf(switchCheck(lined, noLine.own))).toEqual({ ...none(), standInNotDrawn: 1 });

    // standInWrongRole: the Fire cape the setup wears for the Ava's assembler; the whip (melee) for the
    // bow (ranged); the blowpipe as a pick
    // of the Melee table, which does not name the bow; the blowpipe as a cell of its naming cell.
    const wrong = (change) => {
      const made = fresh();
      const view = viewOf(made, 3);
      change(view);
      return switchCheck(view, made.own);
    };
    const cape = wrong((view) => {
      const stood = cellNamed(view, "Ava's assembler").cell;
      stood.standIn = { ...stood.standIn, ownedId: FIRE_CAPE };
      stood.chosen = { ...stood.chosen, wikiName: 'Fire cape', id: FIRE_CAPE };
    });
    expect(faultsOf(cape)).toEqual({ ...none(), standInWrongRole: 1 });
    expect(cape.faults[0].problem).toBe("standInWrongRole: Inventory recommendations › Melee and ranged: Ava's assembler is stood in by Fire cape (fill, Abyssal Sire/Strategies#g2), and it is taken: worn or carried by the setup, named by a cell, or the stand-in of another");
    const whip = wrong((view) => {
      const stood = cellNamed(view, 'Scorching bow').cell;
      stood.standIn = { ...stood.standIn, ownedId: ABYSSAL_WHIP };
      stood.chosen = { ...stood.chosen, wikiName: 'Abyssal whip', id: ABYSSAL_WHIP };
    });
    expect(whip.faults.filter((entry) => entry.fault === 'standInWrongRole').map((entry) => entry.problem)).toEqual([
      'standInWrongRole: Inventory recommendations › Melee and ranged: Scorching bow is stood in by Abyssal whip (listed, Abyssal Sire/Strategies#g2), and it is melee, the wiki item ranged',
    ]);
    const table = wrong((view) => {
      const stood = cellNamed(view, 'Scorching bow').cell;
      stood.standIn = { ...stood.standIn, variantId: `${SIRE}#g3` };
    });
    expect(table.faults.map((entry) => entry.problem)).toEqual([
      'standInWrongRole: Inventory recommendations › Melee and ranged: Scorching bow is stood in by Toxic blowpipe (listed, Abyssal Sire/Strategies#g3), and it is no listed candidate of that table',
    ]);
    const kind = wrong((view) => {
      const stood = cellNamed(view, 'Scorching bow').cell;
      stood.standIn = { ...stood.standIn, kind: 'cell' };
    });
    expect(faultsOf(kind)).toEqual({ ...none(), standInWrongRole: 1 });
    // A stand-in for an item no list names: the Bracelet of slaughter.
    const bracelet = wrong((view) => {
      const { cell: own2 } = cellNamed(view, 'Bracelet of slaughter');
      const { cell: blowpipe } = cellNamed(view, 'Scorching bow');
      Object.assign(own2, { status: 'substitute', held: 1, chosen: blowpipe.chosen, standIn: blowpipe.standIn });
    });
    // The bracelet has no line of a stand-in, is of another slot, and takes the one blowpipe of the bow;
    // the Anglerfish the full trip packed in its slot is left in the bank, and the two slots the trip had
    // no food left for (the Sailors' amulet's and the house teleport's) are empty.
    expect(bracelet.faults.map((entry) => entry.fault)).toEqual(['slotLeftEmpty', 'slotLeftEmpty', 'standInNotDrawn', 'standInWrongRole', 'standInWrongRole']);

    // coveredWrong: the bow of the Ranged table covered by the worn blowpipe; by the whip, which the setup
    // does not wear; by a weapon the bank does not hold.
    const coveredBy = (ownedId) => {
      const made = fresh();
      const view = viewOf(made, 2);
      const { cell: bow } = cellNamed(view, 'Scorching bow');
      expect(bow.coveredBy).toMatchObject({ ownedId: TOXIC_BLOWPIPE, by: 'worn' });
      bow.coveredBy = { ...bow.coveredBy, ownedId };
      return switchCheck(view, made.own).faults.map((entry) => entry.problem);
    };
    expect(coveredBy(TOXIC_BLOWPIPE)).toEqual([]);
    expect(coveredBy(ABYSSAL_WHIP)).toEqual(['coveredWrong: Inventory recommendations › Melee and ranged: Scorching bow is covered by Abyssal whip, which the setup does not wear']);
    expect(coveredBy(TWISTED_BOW)).toEqual(['coveredWrong: Inventory recommendations › Melee and ranged: Scorching bow is covered by Twisted bow, which is not held']);

    // standInInRecommended: Recommended draws no stand-in; one written into its inventory is a fault.
    const wiki = shown(fx.activity(SIRE), holding(SIRE_BANK), fixtureData(), 'recommended');
    for (const view of wiki.views) expect(switchCheck(view, wiki.own).faults, view.result.variantId).toEqual([]);
    const planted = wiki.views[3];
    const bowCell = cellNamed(planted, 'Scorching bow').cell;
    bowCell.standIn = { kind: 'listed', variantId: `${SIRE}#g2`, slot: 'weapon', cls: 'ranged', ownedId: TOXIC_BLOWPIPE };
    expect(switchCheck(planted, wiki.own).faults.map((entry) => entry.problem)).toEqual([
      'standInInRecommended: Inventory recommendations › Melee and ranged: Scorching bow is stood in by Toxic blowpipe in Recommended',
    ]);
  });

  it('dryRunSets: setNotWorn, for a Void helm beside a weapon of another class or none, and a tab without a piece', () => {
    const VOID_MAGE_HELM = 11663;
    const VOID_RANGER_HELM = 11664;
    const faultsWith = (change, tab = null) => {
      const made = sire();
      const view = made.views.find((each) => each.result.variantId === `${SIRE}#g2`);
      if (tab !== null) view.result.tab = tab;
      change(view.result.slots);
      const checked = switchCheck(view, made.own);
      return { tabs: checked.counts.tabs, problems: checked.faults.filter((entry) => entry.fault === 'setNotWorn').map((entry) => entry.problem) };
    };
    const wear = (slots, slot, ownedId) => { slots[slot] = { ...slots[slot], pick: { ...(slots[slot]?.pick ?? {}), ownedId } }; };
    // The Sire's Ranged table wears the Toxic blowpipe.
    expect(faultsWith((slots) => wear(slots, 'head', VOID_RANGER_HELM))).toEqual({ tabs: 0, problems: [] });
    expect(faultsWith((slots) => wear(slots, 'head', VOID_MAGE_HELM)).problems).toEqual(['setNotWorn: Void mage helm is worn, whose bonus is for magic, with Toxic blowpipe']);
    expect(faultsWith((slots) => { wear(slots, 'head', VOID_RANGER_HELM); slots.weapon = { ...slots.weapon, pick: null }; }).problems)
      .toEqual(['setNotWorn: Void ranger helm is worn, whose bonus is for ranged, with no weapon']);
    // A tab of the Void set that wears the helm alone: the gloves, the top and the robe are missing.
    const alone = faultsWith((slots) => wear(slots, 'head', VOID_RANGER_HELM), { kind: 'set', setId: 'void', label: 'Ranged · Void Knight' });
    expect(alone.tabs).toBe(1);
    expect(alone.problems).toHaveLength(3);
    expect(alone.problems[0]).toMatch(/^setNotWorn: the hands slot of the tab Ranged · Void Knight holds .+, which is no piece of Void Knight$/);
  });

  it('dryRunSets: the check imports nothing of setTabs.js, switches.js or select.js', () => {
    const imports = readFileSync(SCRIPT, 'utf8').replaceAll('\r\n', '\n').split('\n').filter((line) => /^\s*import\b|\bfrom\s+'/.test(line) || /import\(/.test(line));
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports) {
      expect(line, line).not.toMatch(/setup\/(setTabs|switches|select)\.js/);
      expect(line, line).not.toMatch(/src\/main\//);
    }
    // What the check reads of the app: the account model and the page reader by which a gear page is
    // data; the Wilderness check's own reading of what an item costs to lose.
    expect(imports).toEqual([
      "import { sectionValue } from '../src/shared/account.js';",
      "import { parsePage } from '../src/shared/setup/page.js';",
      "import { cheapUnder, wildernessCheckData } from './dry-run-wilderness.mjs';",
    ]);
    // And it reaches no network. Comments are left out: a word in a comment asks for nothing.
    const code = readFileSync(SCRIPT, 'utf8').replaceAll('\r\n', '\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\b(?:fetch|XMLHttpRequest|WebSocket|node:https?|node:net|child_process)\b/);
  });

  it('dryRunSets: the tool of a skilling place is judged by its kind and its level', () => {
    const idOf = (name) => fx.index().idsOfName(name)[0];
    const [KNIFE, HAMMER, RUNE_AXE, DRAGON_AXE] = ['Knife', 'Hammer', 'Rune axe', 'Dragon axe'].map(idOf);
    const wintertodt = fx.skillingActivity('Wintertodt/Strategies');
    const account = fx.accountWith({ bank: [KNIFE, HAMMER, RUNE_AXE, DRAGON_AXE].map((id) => ({ id, qty: 1 })), skills: { woodcutting: { level: 45, xp: 0, rank: null }, attack: { level: 99, xp: 0, rank: null } } });
    const data = dataOf(wintertodt);
    const faultsWith = (change) => {
      const { views: [view], own } = shown(wintertodt, account, data);
      change(cellNamed(view, 'Fletching knife').cell);
      const { faults, counts } = switchCheck(view, own);
      return { tool: counts.stoodIn.tool, faults: faults.map((each) => each.problem) };
    };
    expect(faultsWith(() => {})).toEqual({ tool: 1, faults: [] });
    expect(faultsWith(leaveEmpty).faults).toEqual([expect.stringMatching(/^switchLeftEmpty: .*Fletching knife is left empty, and Knife is held$/)]);
    expect(faultsWith((cell) => { cell.standIn.ownedId = HAMMER; }).faults).toEqual([expect.stringMatching(/^standInWrongRole: .*is no knife that does its job$/)]);
    expect(faultsWith((cell) => { cell.standIn.kind = 'job'; }).faults).toEqual([expect.stringMatching(/^standInWrongRole: .*is the tool of a skilling activity$/)]);
    // A tool above the level does no job.
    const { views: [view], own } = shown(wintertodt, account, data);
    const { cell } = cellNamed(view, 'Fletching knife');
    Object.assign(cell, { ref: { ...cell.ref, wikiName: 'Crystal axe' }, standIn: { ...cell.standIn, ownedId: DRAGON_AXE } });
    expect(switchCheck(view, own).faults.map((each) => each.problem)).toContainEqual(expect.stringMatching(/^standInWrongRole: .*Dragon axe .*cannot be used$/));
  });

  it('dryRunSets: where a skill is trained in the gear of a fight, only a slot to heal with waits for food', () => {
    const altar = fx.skillingActivity('Pay-to-play Prayer training');
    const account = holding([[SHARK, 40]]);
    const { views: [view], own } = shown(altar, account, dataOf(altar));
    const problems = () => switchCheck(view, own).faults.map((each) => each.problem);
    // The cells of the bones stand empty, and no food is missed there.
    expect(view.result.inventories[0].cells.some((cell) => cell?.ref?.wikiName === 'Superior dragon bones' && cell.held === 0)).toBe(true);
    expect(problems()).toEqual([]);
    Object.assign(cellNamed(view, 'Saradomin brew(4)').cell, { status: 'missing', held: 0, have: 0, chosen: null });
    expect(problems()).toEqual([expect.stringMatching(/^slotLeftEmpty: .*Saradomin brew\(4\) is left empty, and Shark is left in the bank$/)]);
  });

  it("dryRunSets: the check's kinds are the app's", () => {
    expect(SWITCH_KINDS).toEqual(STAND_IN_KINDS);
    expect(SWITCH_FAULTS).toEqual(['slotLeftEmpty', 'switchLeftEmpty', 'specialLeftEmpty', 'coveredWrong', 'standInNotDrawn', 'standInWrongRole', 'standInInRecommended', 'setNotWorn']);
  });
});

describe('dry run: the tally, the report and the verdict of the switch check', () => {
  let dir = null;
  afterEach(async () => {
    if (dir !== null) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  const cleanSwitches = () => ({
    views: 9500,
    pages: 155,
    threw: 0,
    tabs: 42,
    stoodIn: { cell: 206, listed: 613, row: 155, fill: 6, special: 191, carried: 80, version: 12, job: 14, page: 31, bank: 20, anySpecial: 9, swap: 7, ammo: 21, tool: 3, better: 4 },
    covered: 40,
    spare: 3100,
    empty: 5,
    faults: none(),
    ms: { check: 812.4, pass: 19310.2 },
  });

  it('dryRunSets: the tally adds up the checks and keeps one line per fault', () => {
    const tally = switchTally();
    const { views, own } = sire();
    for (const view of views) tally.add(switchCheck(view, own), view.result.variantId);
    leaveEmpty(cellNamed(views[3], 'Scorching bow').cell);
    tally.add(switchCheck(views[3], own), 'doctored');
    tally.threw('a page', new Error('planted'));
    // Empty: the slots the full trip had no food left for, three on each of the eight tables (the tenth
    // Super restore(4) is beyond the share) and one more on the doctored one.
    expect(tally.stats).toMatchObject({ views: 9, threw: 1, covered: 0, empty: 8 * 3 + 1, faults: { ...none(), switchLeftEmpty: 1 } });
    expect(tally.problems).toEqual([
      'doctored: switchLeftEmpty: Inventory recommendations › Melee and ranged: Scorching bow is left empty, and Toxic blowpipe (fill, Recommended) is held',
      'a page: threw: planted',
    ]);
  });

  it('dryRunSets: the switch check prints one line per figure, each beginning "sets switch", behind the passes before it', () => {
    const lines = [];
    switchReportLines(cleanSwitches(), (label, value) => lines.push(`${label}: ${value}`));
    expect(lines).toEqual([
      'sets switch views checked: 9500',
      'sets switch pages built as activities of their own: 155',
      'sets switch builds that threw: 0',
      'sets switch views of a set tab: 42',
      'sets switch cells stood in: 1372',
      'sets switch cells stood in cell: 206',
      'sets switch cells stood in listed: 613',
      'sets switch cells stood in row: 155',
      'sets switch cells stood in fill: 6',
      'sets switch cells stood in special: 191',
      'sets switch cells stood in carried: 80',
      'sets switch cells stood in version: 12',
      'sets switch cells stood in job: 14',
      'sets switch cells stood in page: 31',
      'sets switch cells stood in bank: 20',
      'sets switch cells stood in anySpecial: 9',
      'sets switch cells stood in swap: 7',
      'sets switch cells stood in ammo: 21',
      'sets switch cells stood in tool: 3',
      'sets switch cells stood in better: 4',
      'sets switch slots left empty with food left: 0',
      'sets switch gear-switch cells left empty with a stand-in found: 0',
      'sets switch special-attack cells left empty with a stand-in found: 0',
      'sets switch covered cells with nothing that covers them: 0',
      'sets switch stand-ins not drawn: 0',
      'sets switch stand-ins of another role: 0',
      'sets switch stand-ins in Recommended: 0',
      'sets switch sets not whole or with another weapon: 0',
      'sets switch cells covered by an item in use: 40',
      'sets switch slots with more to heal with: 3100',
      'sets switch slots that hold nothing: 5',
      'sets switch ms the checks: 812.4',
      'sets switch ms the pass: 19310.2',
    ]);
    // In the report of the run, behind every line of the passes before it.
    const report = dryRunReport({ ...cleanStats(), switches: cleanSwitches() });
    for (const line of report) expect(line).toMatch(LINE);
    const own = report.filter((line) => line.startsWith('sets switch'));
    expect(own).toHaveLength(33);
    expect(report.slice(-own.length)).toEqual(own);
    expect(dryRunReport(cleanStats()).filter((line) => line.startsWith('sets'))).toEqual([]);
  });

  it('dryRunSets: the switch verdict fails on each fault, a build that threw and a check that saw no view', () => {
    expect(switchVerdict(cleanSwitches())).toEqual([]);
    expect(dryRunVerdict({ ...cleanStats(), switches: cleanSwitches() })).toEqual([]);
    const failing = (change) => {
      const stats = cleanSwitches();
      change(stats);
      return switchVerdict(stats);
    };
    expect(failing((stats) => { stats.faults.switchLeftEmpty = 2; })).toEqual(['the switch check: 2 gear-switch cells are left empty where a stand-in is found']);
    expect(failing((stats) => { stats.faults.specialLeftEmpty = 1; })).toEqual(['the switch check: 1 special-attack cell is left empty where a stand-in is found']);
    expect(failing((stats) => { stats.faults.standInNotDrawn = 1; })).toEqual(['the switch check: 1 stand-in is not drawn']);
    expect(failing((stats) => { stats.faults.standInWrongRole = 3; })).toEqual(['the switch check: 3 stand-ins are none for their items']);
    expect(failing((stats) => { stats.faults.slotLeftEmpty = 4; })).toEqual(['the switch check: 4 slots are left empty while food is left in the bank']);
    expect(failing((stats) => { stats.faults.coveredWrong = 1; })).toEqual(['the switch check: 1 covered cell names nothing that does its job']);
    expect(failing((stats) => { stats.faults.standInInRecommended = 1; })).toEqual(['the switch check: 1 stand-in stands in Recommended']);
    expect(failing((stats) => { stats.faults.setNotWorn = 2; })).toEqual(['the switch check: 2 sets are worn without a piece, or without a weapon they count for']);
    expect(failing((stats) => { stats.threw = 1; })).toEqual(['the switch check: 1 build threw']);
    expect(failing((stats) => { stats.views = 0; })).toEqual(['the switch check: no view was checked']);
    // What is counted and makes nothing fail: the stand-ins, the free slots, the times.
    expect(failing((stats) => { stats.spare = 0; stats.stoodIn.cell = 0; stats.ms.pass = 120000; })).toEqual([]);
    // The run fails with it.
    expect(dryRunVerdict({ ...cleanStats(), switches: { ...cleanSwitches(), threw: 2 } })).toEqual(['the switch check: 2 builds threw']);
  });

  it('dryRunSets: the switch pass holds the bosses, the Slayer runs and every page of the fixtures to the check, and every bank is sound', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-dry-run-sets-test-'));
    await writeDatasetCache(dir, await datasetValues(fixtureRaw(), { slices: true }), Date.now());
    // Runs of the Slayer pass: a task with the general tables and Vorkath as a choice, one with tables
    // of its own, one that picked a monster, and one from Krystilia, whose setups carry the rule.
    const runs = slayerRuns(slayerRunInput({ rlTaskNames: fx.taskNames().runelite, exporterTaskNames: fx.taskNames().exporter }, fx.tables(), fx.monsterRows()));
    const some = [
      runs.find((run) => run.label === 'category' && run.expect.name === 'Blue Dragons'),
      runs.find((run) => run.label === 'runelite' && run.expect.name === 'Kurask'),
      runs.find((run) => run.label === 'monster' && run.expect.name === 'Lizardmen'),
      runs.find((run) => run.label === 'krystilia'),
    ];
    expect(some.every(Boolean)).toBe(true);
    // The pages: the 18 gear pages of the fixtures (the thirteen golden ones and the five of the Slayer
    // fixtures), each as an activity of its own, every variant in bank mode.
    const pageVariants = [...fx.GOLDEN.map((title) => fx.parsedPage(title)), ...fx.SLAYER_GOLDEN.map((title) => fx.slayerParsedPage(title))]
      .reduce((sum, page) => sum + page.variants.length, 0);
    for (const bank of ['early', 'mid', 'late', 'edge']) {
      const account = syntheticAccount(bank, Date.now());
      const { stats, problems } = await measureSwitchPass({ cache: dir, tables: fx.tables(), account, bankName: bank, runs: some });
      expect(problems, bank).toEqual([]);
      expect(stats.faults, bank).toEqual(none());
      expect(stats.threw, bank).toBe(0);
      expect(stats.pages, bank).toBe(18);
      expect(stats.ms.pass, bank).toBeGreaterThan(0);
      expect(stats.ms.check, bank).toBeGreaterThan(0);
      // Not vacuous: the bank stands in for switch cells of every kind but cell on these pages.
      expect(Object.values(stats.stoodIn).reduce((sum, n) => sum + n, 0), bank).toBeGreaterThan(0);
      if (bank === 'mid') {
        // Without the Slayer runs: every setup the boss pass builds (each variant of each boss in both
        // modes), and every variant of the pages.
        const boss = await measureDryRun({ cache: dir, account, tables: fx.tables() });
        const bare = await measureSwitchPass({ cache: dir, tables: fx.tables(), account });
        expect(bare.stats.views).toBe(boss.stats.setups.built + pageVariants);
        expect(stats.views).toBeGreaterThan(bare.stats.views);
      }
    }
  }, 120000);
});

// The figures of the boss pass of a run that passes, for the report around the switch lines.
function cleanStats() {
  return {
    datasets: { mapping: 4500 },
    pages: { aligned: 155, stale: 0, bucketOnly: 0 },
    bosses: { catalogue: 71, problems: 0, rows: 71, withSetup: 67, errors: 0 },
    states: { ready: 20, caution: 21, unknown: 18, locked: 12 },
    variants: 320,
    setups: { built: 640, threw: 0 },
    inventories: { annotated: 500, notAnnotated: 0 },
    reasons: {},
    textNames: 0,
    staff: [{ above: 25, below: 3 }, { above: 42, below: 0 }, { above: 32, below: 0 }, { above: 24, below: 1 }, { above: 15, below: 0 }],
    violations: 0,
    required: { applied: 0, missing: 0, notReported: 0, notJudged: 0 },
    requests: 0,
    ms: { datasetBuild: 1, coldList: 1, warmList: 1, resyncList: 1, slowestSetup: 1, longestStretch: 1 },
  };
}
