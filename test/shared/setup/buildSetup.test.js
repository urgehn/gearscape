// The setup of one variant as a view model (amendment 8.2, 8.7, 8.8 and 16.6): the summaries
// the variant strip and the boss list are made from, the default variant, and what one setup
// holds in each of its two modes: the variant reason, the notes in their order, the blocker of
// an unknown bank, the wiki's inventories and example loadouts.
import { describe, expect, it } from 'vitest';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import {
  buildSetup,
  checkSetup,
  defaultVariantId,
  otherInventories,
  readinessVariantId,
  summariseVariants,
} from '../../../src/shared/setup/buildSetup.js';
import { orderVariants } from '../../../src/shared/setup/coverage.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { parseInventory } from '../../../src/shared/setup/invTemplates.js';
import { parsePage } from '../../../src/shared/setup/page.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { setTabsOf, tabId } from '../../../src/shared/setup/setTabs.js';
import { createRoleBook } from '../../../src/shared/setup/switches.js';
import { findTemplates } from '../../../src/shared/setup/wikitext.js';
import { createSlayerCatalogue } from '../../../src/shared/slayer/catalogue.js';
import {
  FIXTURE_NOW,
  GOLDEN,
  accountWith,
  activity,
  activityEnv,
  bank,
  callFor,
  contextFor,
  gearTitles,
  monsterRows,
  pageAs,
  pageEntry,
  parsedPage,
  requiredIndex,
  setupFor,
  slayerBoss,
  slayerCatalogue,
  slayerCatalogueInput,
  slayerEntry,
  slayerPages,
  slayerParsedPage,
  syntheticActivity,
  syntheticLoadouts,
  syntheticPage,
  taskCall,
  variantNamed,
} from './data.js';

const HOUR_MS = 60 * 60 * 1000;
// Every section of a fixture account is dated three hours before the fixture's "now".
const SYNCED_AT = FIXTURE_NOW - 3 * HOUR_MS;

const ABYSSAL_WHIP = 4151;
const AMULET_OF_FURY = 6585;
const HELM_OF_NEITIZNOT = 10828;
const TOXIC_BLOWPIPE = 12926;
// The copies the mid and late banks hold.
const SLAYER_HELMET_I = 26674;
const SALVE_AMULET_EI = 26782;

const codes = (reasons) => reasons.map((entry) => entry.code);
const sentences = (reasons) => reasons.map((entry) => reasonSentence(entry, { now: FIXTURE_NOW }));
const holding = (held, more = {}) => accountWith({ bank: held.map((id) => ({ id, qty: 1 })), ...more });
const ofBank = (name, more = {}) => accountWith({ bank: bank(name), ...more });
// An activity over parsed pages, golden or written by hand.
const activityOf = (pages, id = 'boss:synthetic') => buildActivity({
  id,
  kind: 'boss',
  title: 'Synthetic',
  pages: pages.map((page) => ({ page, role: 'strategy' })),
  monsters: [],
  slayer: null,
}, activityEnv());
const setup = (anActivity, account, task, variant = anActivity.variants[0], mode = 'bank') =>
  buildSetup(contextFor(account), callFor(anActivity, variant, task), mode);
const recommended = (anActivity, account, task, variant) => setup(anActivity, account, task, variant, 'recommended');
// Every reason of a result, in either mode: the slots of Recommended carry none.
const everyReason = (result) => [
  result.variantReason,
  ...result.blockers,
  ...result.notes,
  ...Object.values(result.slots).flatMap((slot) => [
    slot.reason,
    ...(slot.details ?? []),
    ...(slot.warnings ?? []),
    ...(slot.skipped ?? []).map((entry) => entry.reason),
    slot.alternative?.reason,
  ]),
  ...result.inventories.flatMap((inventory) => [
    ...[...inventory.cells, ...inventory.overflow].flatMap((cell) => [cell?.reason, cell?.warning]),
    ...inventory.lines.map((line) => line.reason),
    inventory.runePouch?.reason,
  ]),
].filter(Boolean);
const cellsOf = (result) => result.inventories.flatMap((inventory) => [...inventory.cells, ...inventory.overflow]).filter(Boolean);
// Every alternative of the lists of a Recommended setup.
const shownAlts = (result) => Object.values(result.slots).flatMap((slot) => slot.rows.flatMap((row) => row.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts))));
const listedNames = (cells) => cells.flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts.map((alt) => alt.ref.wikiName))));

// One table that gives every note there is. Its label asks for the Ancient Magicks ("Barrage")
// and for a crossbow; it lists task headgear and a salve, each as the first part of a cell of two;
// its page changed while it was read, and the copy is an old one.
function everyNote() {
  const page = syntheticPage({
    weapon: ['Rune crossbow + Abyssal whip', 'Toxic blowpipe'],
    head: ['Slayer helmet (i) + Helm of Neitiznot'],
    neck: ['Salve amulet(ei) + Amulet of fury'],
  }, { style: 'Barrage (crossbow)' });
  page.crossCheck = 'bucketMismatch';
  page.stale = true;
  return activityOf([page]);
}
const EVERY_NOTE_BANK = [TOXIC_BLOWPIPE, ABYSSAL_WHIP, SLAYER_HELMET_I, HELM_OF_NEITIZNOT, SALVE_AMULET_EI, AMULET_OF_FURY];
const ON_TASK = { onTask: true, taskName: 'Synthetic boss' };

describe('buildSetup', () => {
  it('the notes come in the order of §16.6', () => {
    const table = everyNote();
    expect(table.variants[0]).toMatchObject({ multiStyle: true, crossCheck: 'bucketMismatch' });
    expect(table.wikiPages[0]).toMatchObject({ stale: true, fetchedAt: FIXTURE_NOW });

    const result = setup(table, holding(EVERY_NOTE_BANK), ON_TASK);

    // The account has no crossbow: the blowpipe of row 2 is worn, and the label is dropped.
    expect(result.slots.weapon.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE, wikiRow: 2 });
    expect(result.slots.head.pick).toMatchObject({ ownedId: SLAYER_HELMET_I });
    expect(result.slots.neck.pick).toMatchObject({ ownedId: SALVE_AMULET_EI });
    expect(result.notes).toEqual([
      reason('VARIANT_REQUIRES', { requirement: 'Desert Treasure I', status: 'unknown' }, 'https://oldschool.runescape.wiki/w/Desert_Treasure_I'),
      reason('ON_TASK', { task: 'Synthetic boss' }),
      reason('WEAR_NOT_CHECKED'),
      reason('MULTI_STYLE'),
      reason('LABEL_MISMATCH', { label: 'a crossbow' }),
      reason('DOES_NOT_STACK', { a: 'Salve amulet(ei)', b: 'Slayer helmet (i)' }),
      reason('BANK_AGE', { source: 'exporter', at: SYNCED_AT }),
      reason('CROSSCHECK_MISMATCH'),
      reason('PAGE_STALE', { at: FIXTURE_NOW }),
    ]);
    expect(result.blockers).toEqual([]);
  });

  it('is the SetupResult of the contract', () => {
    const result = setupFor('Vorkath/Strategies', 'Ranged', 'mid');

    expect(Object.keys(result)).toEqual([
      'activityId', 'variantId', 'mode', 'context', 'variantReason', 'slots', 'special', 'loadouts', 'inventories', 'required', 'checklist', 'blockers', 'notes', 'risk',
    ]);
    // A setup far from the Wilderness risks nothing it would say (the Wilderness plan's 5.7).
    expect(result.risk).toBeNull();
    expect(result).toMatchObject({
      activityId: 'boss:vorkath',
      variantId: 'Vorkath/Strategies#g0',
      mode: 'bank',
      context: { onTask: false, taskName: null, bankKnown: true, bankAt: SYNCED_AT, bankSource: 'exporter' },
      blockers: [],
    });
    expect(Object.keys(result.slots)).toEqual([...WORN_SLOTS]);
    expect(result.special.map((entry) => entry.ref.wikiName)).toEqual(['Toxic blowpipe']);
    // The example setup and the inventory the wiki shows in the same tab.
    expect(result.loadouts.map((loadout) => [loadout.label, loadout.source])).toEqual([['Ranged (crossbow)', 'Equipment']]);
    expect(result.inventories.map((inventory) => [inventory.label, inventory.source, inventory.annotated, inventory.cells.length]))
      .toEqual([['Ranged (crossbow)', 'wiki', true, 28]]);
    // Plain data: it crosses to the renderer as it is.
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);

    // Recommended has the same fields. Its slots are the lists of the table, and it carries nothing.
    const wiki = setupFor('Vorkath/Strategies', 'Ranged', 'mid', { mode: 'recommended' });
    expect(Object.keys(wiki)).toEqual(Object.keys(result));
    expect(wiki).toMatchObject({ variantId: 'Vorkath/Strategies#g0', mode: 'recommended', context: result.context, special: [], blockers: [] });
    expect(Object.keys(wiki.slots)).toEqual(Object.keys(activity('Vorkath/Strategies').variants[0].gear.slots));
    expect(wiki.loadouts).toEqual(result.loadouts);
    expect(JSON.parse(JSON.stringify(wiki))).toEqual(wiki);
  });

  it('throws for a mode it does not have', () => {
    const zulrah = activity('Zulrah/Strategies');
    const call = callFor(zulrah, zulrah.variants[0]);

    for (const mode of ['best', 'Bank', '', undefined, null]) {
      expect(() => buildSetup(contextFor(ofBank('mid')), call, mode), String(mode)).toThrow(RangeError);
    }
  });

  it('the notes of Recommended mode come in the order of §16.6', () => {
    const table = everyNote();
    const result = recommended(table, holding(EVERY_NOTE_BANK), ON_TASK);

    // Nothing is picked: no word on wearing, on the label's weapon or on what does not stack,
    // and the task note says only that the account is on task.
    expect(result.notes).toEqual([
      reason('VARIANT_REQUIRES', { requirement: 'Desert Treasure I', status: 'unknown' }, 'https://oldschool.runescape.wiki/w/Desert_Treasure_I'),
      reason('ON_TASK', { task: 'Synthetic boss', mode: 'recommended' }),
      reason('MULTI_STYLE'),
      reason('BANK_AGE', { source: 'exporter', at: SYNCED_AT }),
      reason('CROSSCHECK_MISMATCH'),
      reason('PAGE_STALE', { at: FIXTURE_NOW }),
    ]);
    expect(result.blockers).toEqual([]);
    expect(result.special).toEqual([]);
    // The lists as the table has them, with a tick on each of the six items of the bank.
    expect(Object.keys(result.slots)).toEqual(['weapon', 'head', 'neck']);
    expect(shownAlts(result).map((alt) => [alt.ref.wikiName, alt.owned])).toEqual([
      ['Rune crossbow', false], ['Abyssal whip', true], ['Toxic blowpipe', true],
      ['Slayer helmet (i)', true], ['Helm of Neitiznot', true],
      ['Salve amulet(ei)', true], ['Amulet of fury', true],
    ]);
    // A bank read from Quest Helper's file has its note in either mode too, in the same place.
    const fromFile = buildSetup(contextFor(accountWith({ bank: bank('mid') }, { bankSource: 'questhelper' })), callFor(table, table.variants[0]), 'recommended');
    expect(codes(fromFile.notes)).toEqual(['VARIANT_REQUIRES', 'MULTI_STYLE', 'BANK_AGE', 'CROSSCHECK_MISMATCH', 'PAGE_STALE']);
  });

  it('ON_TASK and ON_TASK_UNKNOWN appear only when the lists hold task headgear', () => {
    const withHelmet = syntheticActivity({ weapon: ['Abyssal whip'], head: ['Slayer helmet (i)', 'Helm of Neitiznot'] });
    const without = syntheticActivity({ weapon: ['Abyssal whip'], head: ['Helm of Neitiznot'] });
    const account = holding([ABYSSAL_WHIP, SLAYER_HELMET_I, HELM_OF_NEITIZNOT]);
    const taskNotes = (table, task) => setup(table, account, task).notes.filter((note) => note.code.startsWith('ON_TASK'));

    expect(taskNotes(withHelmet, ON_TASK)).toEqual([reason('ON_TASK', { task: 'Synthetic boss' })]);
    expect(taskNotes(withHelmet, { onTask: 'unknown' })).toEqual([reason('ON_TASK_UNKNOWN')]);
    expect(taskNotes(withHelmet, { onTask: false })).toEqual([]);
    expect(taskNotes(without, ON_TASK)).toEqual([]);
    expect(taskNotes(without, { onTask: 'unknown' })).toEqual([]);
    // A task set by hand has no name: the activity gives it.
    expect(taskNotes(withHelmet, { onTask: true })).toEqual([reason('ON_TASK', { task: 'Synthetic' })]);

    // On the wiki: Vorkath lists the helmet for melee and not for the crossbow.
    expect(codes(setupFor('Vorkath/Strategies', 'Melee', 'mid', { onTask: true }).notes)).toContain('ON_TASK');
    expect(codes(setupFor('Vorkath/Strategies', 'Ranged', 'mid', { onTask: true }).notes)).not.toContain('ON_TASK');
    expect(codes(setupFor('Vorkath/Strategies', 'Melee', 'mid', { onTask: 'unknown' }).notes)).toContain('ON_TASK_UNKNOWN');
    expect(codes(setupFor('Vorkath/Strategies', 'Ranged', 'mid', { onTask: 'unknown' }).notes)).not.toContain('ON_TASK_UNKNOWN');
  });

  it('a setup that is for a task says so, in either mode, and nothing of the task the account is on', () => {
    const withHelmet = syntheticActivity({ weapon: ['Abyssal whip'], head: ['Slayer helmet (i)', 'Helm of Neitiznot'] });
    const without = syntheticActivity({ weapon: ['Abyssal whip'], head: ['Helm of Neitiznot'] });
    const account = holding([ABYSSAL_WHIP, SLAYER_HELMET_I, HELM_OF_NEITIZNOT]);
    const TASK_NOTES = ['ON_TASK', 'ON_TASK_UNKNOWN', 'TASK_ONLY', 'TASK_FOR'];
    const taskNotes = (table, task, mode) => setup(table, account, task, undefined, mode).notes.filter((note) => TASK_NOTES.includes(note.code));
    const trolls = { onTask: true, taskName: 'Dust Devils', category: 'Dust Devils', own: false };

    // A Slayer category the account is not on: where the lists hold task headgear, as ON_TASK.
    for (const own of [false, 'unknown']) {
      expect(taskNotes(withHelmet, { ...trolls, own })).toEqual([reason('TASK_FOR', { task: 'Dust Devils' })]);
      expect(taskNotes(withHelmet, { ...trolls, own }, 'recommended')).toEqual([reason('TASK_FOR', { task: 'Dust Devils', mode: 'recommended' })]);
      expect(taskNotes(without, { ...trolls, own })).toEqual([]);
    }
    // The task the data has nothing for has no name, and its setup does not make one up.
    expect(taskNotes(withHelmet, { onTask: true, own: false })).toEqual([reason('TASK_FOR', {})]);

    // A boss that is only fought on a task: why there is no switch, for every table and every task.
    for (const own of [undefined, false, 'unknown']) {
      for (const table of [withHelmet, without]) {
        for (const mode of ['bank', 'recommended']) {
          expect(taskNotes(table, { onTask: true, taskName: 'Synthetic boss', own, only: true }, mode)).toEqual([reason('TASK_ONLY')]);
        }
      }
    }

    // The helmet is worn for it, and the result says what the account's own task is beside that.
    const result = setup(withHelmet, account, trolls);
    expect(result.slots.head.pick.ownedId).toBe(SLAYER_HELMET_I);
    expect(result.context).toMatchObject({ onTask: true, taskName: 'Dust Devils', ownTask: false });
    expect(setup(withHelmet, account, { ...trolls, own: 'unknown' }).context.ownTask).toBe('unknown');
    expect(setup(withHelmet, account, ON_TASK).context).not.toHaveProperty('ownTask');
  });

  it('a setup for a task passes over what works on another task alone, and does not call it the task of the account', () => {
    const table = syntheticActivity({ weapon: ['Abyssal whip'], head: ['Slayer helmet (i)', 'Helm of Neitiznot'] });
    const cell = table.variants[0].gear.slots.head[0].parts[0].tiers[0].alts[0];
    const other = { t: 'onTask', category: 'Trolls', text: 'Only on a troll task' };
    const noted = JSON.parse(JSON.stringify(table), (key, value) => (key === 'alts' && value.some((alt) => alt.ref?.wikiName === cell.ref.wikiName) ? value.map((alt) => ({ ...alt, conditions: [other] })) : value));
    const account = holding([ABYSSAL_WHIP, SLAYER_HELMET_I, HELM_OF_NEITIZNOT]);
    const skipOf = (task) => setup(noted, account, task).slots.head.skipped[0].reason;
    expect(skipOf({ onTask: true, taskName: 'Dust Devils', category: 'Dust Devils' })).toEqual(reason('SKIP_NOT_ON_TASK', { item: 'Slayer helmet (i)', state: 'other', task: 'Dust Devils' }));
    expect(skipOf({ onTask: true, taskName: 'Dust Devils', category: 'Dust Devils', own: false })).toEqual(reason('SKIP_NOT_ON_TASK', { item: 'Slayer helmet (i)', state: 'setup', task: 'Dust Devils' }));
  });

  it('checkSetup: a setup that is for a task says it once, and calls it no task of the account', () => {
    const table = syntheticActivity({ weapon: ['Abyssal whip'], head: ['Slayer helmet (i)', 'Helm of Neitiznot'] });
    const ctx = contextFor(holding([ABYSSAL_WHIP, SLAYER_HELMET_I, HELM_OF_NEITIZNOT]));
    const of = (task, mode = 'bank') => {
      const call = callFor(table, table.variants[0], task);
      return { call, result: buildSetup(ctx, call, mode) };
    };
    const only = { onTask: true, taskName: 'Synthetic boss', own: false, only: true };
    const assumed = { onTask: true, taskName: 'Dust Devils', category: 'Dust Devils', own: false };
    for (const task of [only, { ...only, own: undefined }, assumed, ON_TASK, { onTask: false }, { onTask: 'unknown' }]) {
      for (const mode of ['bank', 'recommended']) {
        const { call, result } = of(task, mode);
        expect(checkSetup(result, ctx, call), `${JSON.stringify(task)} ${mode}`).toEqual([]);
      }
    }
    const wrong = (task, change) => {
      const { call, result } = of(task);
      return checkSetup({ ...result, ...change(result) }, ctx, call);
    };
    const notes = (code, params) => (result) => ({ notes: [...result.notes, reason(code, params)] });
    expect(wrong(only, (result) => ({ notes: result.notes.filter((note) => note.code !== 'TASK_ONLY') }))).toEqual(['notes: the setup is for a task alone, and TASK_ONLY does not stand once']);
    expect(wrong(ON_TASK, notes('TASK_ONLY'))).toEqual(['notes: TASK_ONLY stands, and the boss is not only fought on a task']);
    expect(wrong(only, notes('ON_TASK', { task: 'Synthetic boss' }))).toEqual(['notes: ON_TASK stands, and the setup is for a task alone']);
    expect(wrong(assumed, notes('ON_TASK', { task: 'Dust Devils' }))).toEqual(['notes: ON_TASK stands, and the account is not known to be on the task']);
    expect(wrong(assumed, (result) => ({ context: { ...result.context, onTask: false } }))).toContain('context: the setup is for a task, and is not built as on it');
    // What is passed over is not said to miss a task the setup is for.
    const passed = (result) => ({
      slots: { ...result.slots, head: { ...result.slots.head, skipped: [{ ref: { wikiName: 'Black mask (i)' }, reason: reason('SKIP_NOT_ON_TASK', { item: 'Black mask (i)', state: 'none' }) }] } },
    });
    expect(wrong(assumed, passed)).toEqual(['head skipped: SKIP_NOT_ON_TASK speaks of the task of the account, and the setup is for a task']);
  });

  it('DOES_NOT_STACK when a salve and a Slayer helmet are both picked', () => {
    // Vorkath "Melee" with the late bank picks the Torva full helm and the Amulet of torture,
    // on task too, so the two never meet there. A table that lists both alone:
    const late = setupFor('Vorkath/Strategies', 'Melee', 'late', { onTask: true });
    expect(late.slots.head.pick.name).toBe('Torva full helm');
    expect(codes(late.notes)).not.toContain('DOES_NOT_STACK');

    const table = syntheticActivity({ weapon: ['Abyssal whip'], head: ['Slayer helmet (i)'], neck: ['Salve amulet(ei)'] });
    const account = holding([ABYSSAL_WHIP, SLAYER_HELMET_I, SALVE_AMULET_EI]);

    const onTask = setup(table, account, ON_TASK);
    expect(onTask.slots.head.pick).toMatchObject({ ownedId: SLAYER_HELMET_I });
    expect(onTask.slots.neck.pick).toMatchObject({ ownedId: SALVE_AMULET_EI });
    expect(onTask.notes).toContainEqual(reason('DOES_NOT_STACK', { a: 'Salve amulet(ei)', b: 'Slayer helmet (i)' }));
    // Off task the helmet is not worn, and there is nothing that does not stack.
    const offTask = setup(table, account, { onTask: false });
    expect(offTask.slots.head.pick).toBeNull();
    expect(codes(offTask.notes)).not.toContain('DOES_NOT_STACK');
  });

  it('no bank section gives BANK_UNKNOWN, no slots, and Recommended still builds', () => {
    const table = everyNote();
    // Worn items and an inventory are known; the bank is not.
    const account = accountWith({ equipment: [{ id: TOXIC_BLOWPIPE, qty: 1 }], inventory: [{ id: SLAYER_HELMET_I, qty: 1 }] });
    const result = setup(table, account, ON_TASK);

    expect(result.blockers).toEqual([reason('BANK_UNKNOWN')]);
    expect(result.slots).toEqual({});
    expect(result.special).toEqual([]);
    expect(result.variantReason).toBeNull();
    expect(result.context).toEqual({ onTask: true, taskName: 'Synthetic boss', bankKnown: false, bankAt: null, bankSource: null });
    // What does not hang on the bank is still said.
    expect(codes(result.notes)).toEqual(['VARIANT_REQUIRES', 'ON_TASK', 'MULTI_STYLE', 'CROSSCHECK_MISMATCH', 'PAGE_STALE']);

    const none = setupFor('Zulrah/Strategies', 'Ranged', 'mid');
    expect(none.blockers).toEqual([]);
    expect(setup(activity('Zulrah/Strategies'), accountWith({}), { onTask: false }).blockers).toEqual([reason('BANK_UNKNOWN')]);

    // Recommended needs no bank: it is not stopped, and says in its notes why nothing is ticked.
    const wiki = recommended(table, account, ON_TASK);
    expect(wiki.blockers).toEqual([]);
    expect(codes(wiki.notes)).toEqual(['VARIANT_REQUIRES', 'ON_TASK', 'MULTI_STYLE', 'BANK_UNKNOWN', 'CROSSCHECK_MISMATCH', 'PAGE_STALE']);
    expect(wiki.variantReason).toBeNull();
    expect(wiki.context).toEqual(result.context);
    // All rows of the table, and no tick: not on the blowpipe that is worn either.
    expect(shownAlts(wiki).map((alt) => alt.ref.wikiName)).toEqual([
      'Rune crossbow', 'Abyssal whip', 'Toxic blowpipe', 'Slayer helmet (i)', 'Helm of Neitiznot', 'Salve amulet(ei)', 'Amulet of fury',
    ]);
    expect(shownAlts(wiki).every((alt) => alt.owned === false && alt.ownedId === null && alt.price === null)).toBe(true);

    // The mid account without its bank section, on a wiki table.
    const vorkath = activity('Vorkath/Strategies');
    const [ranged] = vorkath.variants;
    const bankless = recommended(vorkath, accountWith({}), { onTask: false });
    expect(Object.keys(bankless.slots)).toEqual(Object.keys(ranged.gear.slots));
    for (const [list, cells] of Object.entries(ranged.gear.slots)) {
      expect(listedNames(bankless.slots[list].rows), list).toEqual(listedNames(cells));
      expect(bankless.slots[list].firstOwned, list).toBeNull();
    }
    expect(shownAlts(bankless).some((alt) => alt.owned)).toBe(false);
    expect(bankless.notes).toEqual([reason('BANK_UNKNOWN')]);
    const stopped = setup(vorkath, accountWith({}), { onTask: false });
    expect(stopped.slots).toEqual({});
    expect(stopped).toMatchObject({ blockers: [reason('BANK_UNKNOWN')], notes: [] });
  });

  it('no bank section — no inventory cell has a status, a reason or a price, in both modes', () => {
    const vorkath = activity('Vorkath/Strategies');
    const yama = activity('Yama/Strategies');
    const variants = [[vorkath, vorkath.variants[0]], ...yama.variants.map((variant) => [yama, variant])];
    // No section at all, and an account whose inventory holds the mid bank while its bank is not known.
    const accounts = [accountWith({}), accountWith({ inventory: bank('mid'), equipment: [{ id: TOXIC_BLOWPIPE, qty: 1 }] })];
    const said = ['INV_MISSING', 'INV_PLACEHOLDER_NONE', 'INV_SWITCH_MISSING', 'INV_PARTIAL'];
    let inventories = 0;

    for (const account of accounts) {
      const ctx = contextFor(account);
      for (const [anActivity, variant] of variants) {
        for (const mode of ['bank', 'recommended']) {
          const call = callFor(anActivity, variant);
          const result = buildSetup(ctx, call, mode);
          const where = `${variant.id}, ${mode}`;

          expect(result.inventories, where).toHaveLength(variant.inventories.length);
          for (const inventory of result.inventories) {
            expect(inventory, where).toMatchObject({ annotated: false, why: 'bankUnknown', lines: [] });
            expect(inventory.cells, where).toHaveLength(28);
            inventories += 1;
          }
          for (const cell of cellsOf(result)) {
            expect([cell.status, cell.reason, cell.warning, cell.have, cell.need, cell.chosen], `${where}: ${cell.raw}`).toEqual([null, null, null, null, null, null]);
          }
          const reasons = codes(everyReason(result));
          for (const code of said) expect(reasons, where).not.toContain(code);
          // Of the inventory reasons only the runes the wiki puts in the pouch are left.
          expect(reasons.filter((code) => code.startsWith('INV_')).every((code) => code === 'INV_RUNES'), where).toBe(true);
          // No price anywhere: not in an inventory, and not on a row of Recommended.
          expect(JSON.stringify(result.inventories), where).not.toMatch(/price/i);
          if (mode === 'recommended') expect(shownAlts(result).every((alt) => alt.price === null && alt.owned === false), where).toBe(true);
          expect(result.loadouts.flatMap((loadout) => Object.values(loadout.worn)).some((item) => item.owned || item.ownedId !== null), where).toBe(false);
          expect(checkSetup(result, ctx, call), where).toEqual([]);
        }
      }
    }
    // Vorkath "Ranged" has one inventory; of Yama's fourteen variants thirteen have one.
    expect(inventories).toBe(2 * 2 * 14);
  });

  it('no bank section gives no variant reason in Recommended mode either', () => {
    const zulrah = activity('Zulrah/Strategies');
    const stored = accountWith({ manual: { variantChoice: { 'boss:zulrah': zulrah.variants[1].id } } });

    for (const account of [accountWith({}), stored]) {
      for (const variant of zulrah.variants) {
        const result = recommended(zulrah, account, { onTask: false }, variant);
        expect(result.variantReason, variant.id).toBeNull();
        expect(codes(everyReason(result)), variant.id).not.toContain('VARIANT_DEFAULT');
      }
    }
    // With a bank the rule is that of bank mode: the best fit, or the account's own choice.
    const ranged = variantNamed(zulrah, 'Ranged');
    expect(recommended(zulrah, ofBank('mid'), { onTask: false }, ranged).variantReason).toEqual(reason('VARIANT_DEFAULT', { filled: 7, listed: 10 }));
    expect(recommended(zulrah, ofBank('mid'), { onTask: false }, variantNamed(zulrah, 'Magic')).variantReason).toBeNull();
    const chose = ofBank('mid', { manual: { variantChoice: { 'boss:zulrah': variantNamed(zulrah, 'Magic').id } } });
    expect(recommended(zulrah, chose, { onTask: false }, variantNamed(zulrah, 'Magic')).variantReason).toEqual(reason('VARIANT_USER'));
  });

  it('buildSetup: Recommended says that the account is on task and nothing about items being included', () => {
    const zulrah = activity('Zulrah/Strategies');
    const ranged = variantNamed(zulrah, 'Ranged');
    const task = { onTask: true, taskName: 'Zulrah' };
    const taskNote = (result) => result.notes.filter((note) => note.code.startsWith('ON_TASK'));

    // Recommended picks nothing, so nothing is "included": the lists show the helmet either way.
    const wiki = recommended(zulrah, ofBank('mid'), task, ranged);
    expect(taskNote(wiki)).toEqual([reason('ON_TASK', { task: 'Zulrah', mode: 'recommended' })]);
    expect(sentences(taskNote(wiki))).toEqual(['You are on a Zulrah task.']);
    expect(sentences(wiki.notes).filter((sentence) => /included|left out/.test(sentence))).toEqual([]);
    // The helmet of the list is ticked, with the answer of its condition.
    const helmet = shownAlts(wiki).find((alt) => alt.ref.wikiName === 'Slayer helmet (i)');
    expect(helmet).toMatchObject({ owned: true, conditions: [{ text: 'on task', status: 'met' }] });

    // From the bank the helmet is worn because of the task, and the note says so.
    const worn = setup(zulrah, ofBank('mid'), task, ranged);
    expect(taskNote(worn)).toEqual([reason('ON_TASK', { task: 'Zulrah' })]);
    expect(sentences(taskNote(worn))).toEqual(['You are on a Zulrah task, so task-only items are included.']);
    expect(worn.slots.head.pick).toMatchObject({ ownedId: SLAYER_HELMET_I });

    // With an unknown bank Recommended still shows the lists, and the same note.
    expect(taskNote(recommended(zulrah, accountWith({}), task, ranged))).toEqual(taskNote(wiki));
    expect(checkSetup(wiki, contextFor(ofBank('mid')), callFor(zulrah, ranged, task))).toEqual([]);
  });

  it('buildSetup: Recommended with an unknown task says only that it is not known', () => {
    const zulrah = activity('Zulrah/Strategies');
    const ranged = variantNamed(zulrah, 'Ranged');
    const task = { onTask: 'unknown' };
    const taskNote = (result) => result.notes.filter((note) => note.code.startsWith('ON_TASK'));

    const wiki = recommended(zulrah, ofBank('mid'), task, ranged);
    expect(taskNote(wiki)).toEqual([reason('ON_TASK_UNKNOWN', { mode: 'recommended' })]);
    expect(sentences(taskNote(wiki))).toEqual(['Your Slayer task is not known.']);
    // Nothing is left out of the lists: the helmet stands there, its condition without an answer.
    const helmet = shownAlts(wiki).find((alt) => alt.ref.wikiName === 'Slayer helmet (i)');
    expect(helmet).toMatchObject({ owned: true, conditions: [{ text: 'on task', status: 'unknown' }] });

    // From the bank the helmet is passed over, which is what the bank-mode sentence says.
    const worn = setup(zulrah, ofBank('mid'), task, ranged);
    expect(taskNote(worn)).toEqual([reason('ON_TASK_UNKNOWN')]);
    expect(sentences(taskNote(worn))).toEqual(['Your Slayer task is not known, so task-only items are left out.']);
    expect(worn.slots.head.pick?.ownedId).not.toBe(SLAYER_HELMET_I);

    // Off task neither mode has a task note.
    expect(taskNote(recommended(zulrah, ofBank('mid'), { onTask: false }, ranged))).toEqual([]);
    expect(taskNote(setup(zulrah, ofBank('mid'), { onTask: false }, ranged))).toEqual([]);
    // A table without task headgear says nothing of the task in Recommended either.
    expect(taskNote(recommended(zulrah, ofBank('mid'), task, variantNamed(zulrah, 'Magic (Diary kill)')))).toEqual([]);
  });

  it('no slayer section gives ON_TASK_UNKNOWN and skips the Slayer helmet', () => {
    // The mid bank and no Slayer data: whether the account is on a task is not known.
    const account = ofBank('mid');
    const vorkath = activity('Vorkath/Strategies');
    const melee = variantNamed(vorkath, 'Melee');
    const task = { onTask: 'unknown' };

    const result = setup(vorkath, account, task, melee);
    expect(result.context).toMatchObject({ onTask: 'unknown', taskName: null });
    expect(result.notes).toContainEqual(reason('ON_TASK_UNKNOWN'));
    expect(codes(result.notes)).not.toContain('ON_TASK');
    // Row 1 is "Torva full helm / Slayer helmet (i)". The bank holds the helmet, and it is left out.
    expect(result.slots.head.pick).toMatchObject({ name: 'Helm of Neitiznot', wikiRow: 4 });
    expect(result.slots.head.skipped.map((entry) => entry.reason)).toContainEqual(reason('SKIP_NOT_ON_TASK', { item: 'Slayer helmet (i)', state: 'unknown' }));
    expect(Object.values(result.slots).some((slot) => slot.pick?.ownedId === SLAYER_HELMET_I)).toBe(false);

    // Recommended chooses nothing: the helmet is ticked, with the answer that is not known.
    const wiki = recommended(vorkath, account, task, melee);
    expect(wiki.notes).toContainEqual(reason('ON_TASK_UNKNOWN', { mode: 'recommended' }));
    const helmet = shownAlts(wiki).find((alt) => alt.ref.wikiName === 'Slayer helmet (i)');
    expect(helmet).toMatchObject({ owned: true, ownedId: SLAYER_HELMET_I, conditions: [{ text: 'on task', status: 'unknown' }] });
    // A table that lists no task headgear says nothing of the task.
    expect(codes(setup(vorkath, account, task).notes)).not.toContain('ON_TASK_UNKNOWN');
    expect(codes(recommended(vorkath, account, task).notes)).not.toContain('ON_TASK_UNKNOWN');
  });

  it('bank mode replaces in the inventory, Recommended does not', () => {
    // Vorkath "Ranged" packs a Zaryte crossbow, which only the table's special list names (row 1).
    // The mid bank holds the Toxic blowpipe of that list (row 2), which the setup carries, and
    // sharks where the wiki says "cheap food". It packs Diamond dragon bolts (e) too, the second
    // part of ammo row 1 ("Ruby dragon bolts (e) + Diamond dragon bolts (e)"); the setup wears the
    // whole stack of its Ruby bolts (e) (row 2), so the Diamond bolts (e) beside them stand in.
    const picked = setupFor('Vorkath/Strategies', 'Ranged', 'mid').inventories[0];
    const wiki = setupFor('Vorkath/Strategies', 'Ranged', 'mid', { mode: 'recommended' }).inventories[0];

    expect(picked.cells[4]).toMatchObject({
      raw: 'Zaryte crossbow',
      status: 'substitute',
      chosen: { wikiName: 'Toxic blowpipe' },
      reason: reason('INV_SWITCH_ROLE', { wikiItem: 'Zaryte crossbow', chosen: 'Toxic blowpipe', kind: 'carried', variant: 'Ranged' }),
    });
    expect(picked.cells[0]).toMatchObject({
      raw: 'Diamond dragon bolts (e)',
      status: 'substitute',
      chosen: { wikiName: 'Diamond bolts (e)' },
      reason: reason('INV_SWITCH_ROLE', { wikiItem: 'Diamond dragon bolts (e)', chosen: 'Diamond bolts (e)', kind: 'row', slot: 'ammo', cls: 'ranged', variant: 'Ranged' }),
      warning: null,
    });
    expect(wiki.cells[4]).toMatchObject({ raw: 'Zaryte crossbow', status: 'missing', chosen: null, reason: reason('INV_SWITCH_MISSING', { item: 'Zaryte crossbow' }) });
    // The two stand-ins and the three consumables of other classes.
    expect(picked.cells.filter((cell) => cell.status === 'substitute')).toHaveLength(5);
    expect(wiki.cells.filter((cell) => cell.status === 'substitute')).toHaveLength(0);
    // The carried blowpipe stands in for the crossbow, so it is no line of its own; Recommended
    // names it nowhere.
    expect(picked.lines.map((line) => line.ref?.wikiName)).not.toContain('Toxic blowpipe');
    expect(picked.lines.find((line) => line.ref?.wikiName === 'Zaryte crossbow')).toMatchObject({ status: 'substitute' });
    expect(wiki.lines.map((line) => line.ref?.wikiName)).not.toContain('Toxic blowpipe');
    // What is found is the same in both: eleven karambwans of 80, and a class cell names its member.
    expect(wiki.cells[8]).toEqual(picked.cells[8]);
    expect(wiki.cells[9]).toEqual(picked.cells[9]);
    expect(wiki.cells[9]).toMatchObject({ raw: '{{Cheap food}}', status: 'placeholder', chosen: { wikiName: 'Shark' } });
  });

  it('an example variant shows its loadout with owned marks in both modes', () => {
    const zulrah = activity('Zulrah/Strategies');
    const example = zulrah.variants.find((variant) => variant.id === 'Zulrah/Strategies#l3');
    expect(example).toMatchObject({ kind: 'example', label: 'Ranged Only', gear: null });
    const late = ofBank('late');
    const chosen = ofBank('late', { manual: { variantChoice: { 'boss:zulrah': example.id } } });

    for (const mode of ['bank', 'recommended']) {
      const ctx = contextFor(late);
      const call = callFor(zulrah, example);
      const result = buildSetup(ctx, call, mode);

      // No ranks to choose from: no slots in either mode, and nothing to be the default by.
      expect(result, mode).toMatchObject({ variantId: example.id, mode, special: [], blockers: [], variantReason: null });
      expect(result.slots, mode).toEqual({});
      expect(result.loadouts.map((loadout) => [loadout.label, loadout.source]), mode).toEqual([['Zulrah (ranged)', 'Loadout']]);
      // The late bank holds the crystal armour with its bow, an Ava's assembler, Rada's blessing 4
      // and the ring; no Necklace of rupture, Barrows gloves or Saradomin d'hide boots.
      expect(Object.entries(result.loadouts[0].worn).map(([slot, item]) => [slot, item.owned]), mode).toEqual([
        ['head', true], ['cape', true], ['neck', false], ['ammo', true], ['weapon', true],
        ['body', true], ['legs', true], ['hands', false], ['feet', false], ['ring', true],
      ]);
      expect(result.inventories.map((inventory) => [inventory.label, inventory.annotated, inventory.cells.length]), mode).toEqual([['Zulrah (ranged)', true, 28]]);
      // The wiki assumes a divine rune pouch, and the late bank holds one.
      expect(result.inventories[0].runePouch, mode).toMatchObject({ pouchFound: 'divine' });
      expect(result.inventories[0].runePouch.runes.map((rune) => rune.ref.wikiName), mode).toEqual(['Fire rune', 'Blood rune', 'Cosmic rune', 'Soul rune']);
      expect(codes(result.notes), mode).toEqual(mode === 'bank' ? ['WEAR_NOT_CHECKED', 'BANK_AGE'] : ['BANK_AGE']);
      expect(checkSetup(result, ctx, call), mode).toEqual([]);

      // The account's own choice is said of an example as of any other variant.
      expect(buildSetup(contextFor(chosen), call, mode).variantReason, mode).toEqual(reason('VARIANT_USER'));
    }
  });

  it('an example variant with an unknown bank builds without throwing', () => {
    const zulrah = activity('Zulrah/Strategies');
    const example = zulrah.variants.find((variant) => variant.id === 'Zulrah/Strategies#l3');
    // No bank; in the second account the example is the stored choice as well.
    const accounts = [accountWith({}), accountWith({ manual: { variantChoice: { 'boss:zulrah': example.id } } })];

    for (const account of accounts) {
      for (const mode of ['bank', 'recommended']) {
        const ctx = contextFor(account);
        const call = callFor(zulrah, example);
        const result = buildSetup(ctx, call, mode);

        expect(result, mode).toMatchObject({ special: [], variantReason: null });
        expect(result.slots, mode).toEqual({});
        expect(result.blockers, mode).toEqual(mode === 'bank' ? [reason('BANK_UNKNOWN')] : []);
        expect(result.notes, mode).toEqual(mode === 'bank' ? [] : [reason('BANK_UNKNOWN')]);
        // The wiki's loadout and inventory are shown as written.
        expect(Object.keys(result.loadouts[0].worn), mode).toEqual(['head', 'cape', 'neck', 'ammo', 'weapon', 'body', 'legs', 'hands', 'feet', 'ring']);
        expect(Object.values(result.loadouts[0].worn).some((item) => item.owned), mode).toBe(false);
        expect(result.inventories[0], mode).toMatchObject({ annotated: false, why: 'bankUnknown' });
        expect(result.inventories[0].cells.map((cell) => cell.raw), mode).toEqual(example.inventories[0].cells.map((cell) => cell.raw));
        expect(checkSetup(result, ctx, call), mode).toEqual([]);
      }
    }
  });

  it('the variant reason is VARIANT_USER for the stored choice and VARIANT_DEFAULT for the default', () => {
    const zulrah = activity('Zulrah/Strategies');
    const ranged = variantNamed(zulrah, 'Ranged');
    const magic = variantNamed(zulrah, 'Magic');

    const account = ofBank('mid');
    const ctx = contextFor(account);
    const summaries = summariseVariants(ctx, callFor(zulrah, null));
    const summary = summaries.find((entry) => entry.id === ranged.id);
    expect(orderVariants(summaries)[0]).toBe(summary);
    // 7 of the 10 lists of the tab are filled from the wiki's list (golden.test.js works it out).
    expect(summary).toMatchObject({ filled: 7, listed: 10, isDefault: true });

    const byDefault = buildSetup(ctx, callFor(zulrah, ranged), 'bank');
    expect(byDefault.variantReason).toEqual(reason('VARIANT_DEFAULT', { filled: 7, listed: 10 }));
    // The same with the summaries handed in.
    expect(buildSetup(ctx, { ...callFor(zulrah, ranged), summaries }, 'bank').variantReason).toEqual(byDefault.variantReason);

    // A bank that fills no slot of any table from the wiki's lists fits none of them best: the
    // table that opens is only the first on the wiki, and no sentence says "0 of 10 slots".
    const bare = contextFor(holding([]));
    const bareSummaries = summariseVariants(bare, callFor(zulrah, null));
    const first = orderVariants(bareSummaries).find((entry) => entry.kind === 'table');
    expect(first).toMatchObject({ filled: 0, isDefault: true });
    const opened = buildSetup(bare, callFor(zulrah, zulrah.variants.find((variant) => variant.id === first.id)), 'bank');
    expect(opened.variantReason).toBeNull();

    const chosen = ofBank('mid', { manual: { variantChoice: { 'boss:zulrah': magic.id } } });
    expect(setup(zulrah, chosen, { onTask: false }, magic).variantReason).toEqual(reason('VARIANT_USER'));
    // "Ranged" still fits the bank best, but it is no longer the tab that is shown first.
    expect(setup(zulrah, chosen, { onTask: false }, ranged).variantReason).toBeNull();
    // A stored tab the wiki no longer has is no choice: the best fit is shown first again.
    const gone = ofBank('mid', { manual: { variantChoice: { 'boss:zulrah': 'Zulrah/Strategies#g9' } } });
    expect(setup(zulrah, gone, { onTask: false }, ranged).variantReason).toEqual(byDefault.variantReason);
    // A choice stored for another activity is none for this one.
    const elsewhere = ofBank('mid', { manual: { variantChoice: { 'boss:vorkath': magic.id } } });
    expect(setup(zulrah, elsewhere, { onTask: false }, magic).variantReason).toBeNull();
  });

  it('a variant that is neither stored nor the default has no variant reason', () => {
    const zulrah = activity('Zulrah/Strategies');
    const account = ofBank('mid');

    for (const label of ['Magic', 'Melee', 'Magic (Diary kill)']) {
      expect(setup(zulrah, account, { onTask: false }, variantNamed(zulrah, label)).variantReason, label).toBeNull();
    }
    // An example loadout has no ranks to be the default by.
    const example = zulrah.variants.find((variant) => variant.kind === 'example');
    const shown = setup(zulrah, account, { onTask: false }, example);
    expect(shown.variantReason).toBeNull();
    expect(shown.slots).toEqual({});
    expect(shown.blockers).toEqual([]);
    // Unless the account chose it.
    const chosen = ofBank('mid', { manual: { variantChoice: { 'boss:zulrah': example.id } } });
    expect(setup(zulrah, chosen, { onTask: false }, example).variantReason).toEqual(reason('VARIANT_USER'));
  });

  it('no bank section gives no variant reason', () => {
    const zulrah = activity('Zulrah/Strategies');
    const stored = accountWith({ manual: { variantChoice: { 'boss:zulrah': zulrah.variants[1].id } } });

    for (const account of [accountWith({}), stored]) {
      for (const variant of zulrah.variants) {
        const result = setup(zulrah, account, { onTask: false }, variant);
        expect(result.variantReason, variant.id).toBeNull();
        expect(codes(everyReason(result)), variant.id).not.toContain('VARIANT_DEFAULT');
      }
    }
  });

  it('the bank of every source gets its BANK_AGE note, worded for the source', () => {
    const zulrah = activity('Zulrah/Strategies');
    const ranged = variantNamed(zulrah, 'Ranged');

    const fromQuestHelper = setup(zulrah, accountWith({ bank: bank('mid') }, { bankSource: 'questhelper' }), { onTask: false }, ranged);
    expect(fromQuestHelper.notes).toContainEqual(reason('BANK_AGE', { source: 'questhelper', at: SYNCED_AT }));
    expect(sentences(fromQuestHelper.notes)).toContain('Bank data: Quest Helper (last logout), last changed 3 h ago.');
    expect(checkSetup(fromQuestHelper, contextFor(accountWith({ bank: bank('mid') }, { bankSource: 'questhelper' })), callFor(zulrah, ranged))).toEqual([]);
    expect(fromQuestHelper.context).toMatchObject({ bankKnown: true, bankSource: 'questhelper', bankAt: SYNCED_AT });
    // The bank is known all the same: the setup is picked from it.
    expect(fromQuestHelper.slots.weapon.pick).toMatchObject({ name: 'Toxic blowpipe' });
    expect(fromQuestHelper.blockers).toEqual([]);

    const fromExporter = setup(zulrah, ofBank('mid'), { onTask: false }, ranged);
    expect(fromExporter.notes).toContainEqual(reason('BANK_AGE', { source: 'exporter', at: SYNCED_AT }));
    expect(sentences(fromExporter.notes)).toContain('Bank data: Account Data Exporter, 3 h old.');
    expect(fromExporter.context).toMatchObject({ bankSource: 'exporter', bankAt: SYNCED_AT });
  });

  it('a stale page adds PAGE_STALE; a bucket-only variant adds CROSSCHECK_MISMATCH', () => {
    const entry = pageEntry('Vorkath/Strategies');
    const stale = activityOf([parsePage({ ...entry, stale: true })], 'boss:vorkath');
    const bucketOnly = activityOf([parsePage({ ...entry, aligned: false })], 'boss:vorkath');
    expect(bucketOnly.variants[0].crossCheck).toBe('bucketMismatch');
    const account = ofBank('mid');
    const last = (anActivity) => setup(anActivity, account, { onTask: false }).notes.slice(-2);

    expect(last(stale)).toEqual([reason('BANK_AGE', { source: 'exporter', at: SYNCED_AT }), reason('PAGE_STALE', { at: FIXTURE_NOW })]);
    expect(last(bucketOnly)).toEqual([reason('BANK_AGE', { source: 'exporter', at: SYNCED_AT }), reason('CROSSCHECK_MISMATCH')]);
    expect(codes(setupFor('Vorkath/Strategies', 'Ranged', 'mid').notes)).toEqual(['WEAR_NOT_CHECKED', 'BANK_AGE']);

    // The page a variant stands on decides, not another page of the same activity.
    const two = activityOf([parsedPage('Zulrah/Strategies'), parsePage({ ...entry, stale: true })]);
    expect(codes(setup(two, account, { onTask: false }, two.variants[0]).notes)).not.toContain('PAGE_STALE');
    expect(codes(setup(two, account, { onTask: false }, two.variants.find((variant) => variant.page === 'Vorkath/Strategies')).notes)).toContain('PAGE_STALE');
  });

  it('a variant with an unmet requirement says so', () => {
    const table = syntheticActivity({ weapon: ['Ancient staff'] }, { tabLabel: 'Ice Barrage' });
    const held = [{ id: 4675, qty: 1 }];
    const url = 'https://oldschool.runescape.wiki/w/Desert_Treasure_I';
    const needs = (status) => reason('VARIANT_REQUIRES', { requirement: 'Desert Treasure I', status }, url);
    const notesFor = (quests) => setup(table, accountWith({ bank: held, quests }), { onTask: false }).notes;

    expect(notesFor({ 'Desert Treasure I': 'NOT_STARTED' })[0]).toEqual(needs('unmet'));
    expect(notesFor({ 'Desert Treasure I': 'IN_PROGRESS' })[0]).toEqual(needs('unmet'));
    // No quest section, or one that does not list the quest: not known, and said as that.
    expect(notesFor(undefined)[0]).toEqual(needs('unknown'));
    expect(notesFor({})[0]).toEqual(needs('unknown'));
    expect(codes(notesFor({ 'Desert Treasure I': 'FINISHED' }))).not.toContain('VARIANT_REQUIRES');

    // The summary carries the same answer, for the strip above the setup.
    const summaryFor = (quests) => summariseVariants(contextFor(accountWith({ bank: held, quests })), callFor(table, null))[0];
    expect(summaryFor({ 'Desert Treasure I': 'NOT_STARTED' }).requires).toEqual([{ text: 'Desert Treasure I', status: 'unmet' }]);
    expect(summaryFor(undefined).requires).toEqual([{ text: 'Desert Treasure I', status: 'unknown' }]);
    expect(summaryFor({ 'Desert Treasure I': 'FINISHED' }).requires).toEqual([{ text: 'Desert Treasure I', status: 'met' }]);
  });

  it('building twice gives the same result', () => {
    const table = everyNote();
    const account = holding(EVERY_NOTE_BANK);

    expect(setup(table, account, ON_TASK)).toEqual(setup(table, account, ON_TASK));
    for (const [title, label] of [['Vorkath/Strategies', 'Ranged'], ['Zulrah/Strategies', 'Melee'], ["K'ril Tsutsaroth/Strategies", 'Melee']]) {
      for (const bankName of ['early', 'mid', 'late', 'edge']) {
        for (const mode of ['bank', 'recommended']) {
          expect(setupFor(title, label, bankName, { mode }), `${title} ${bankName} ${mode}`).toEqual(setupFor(title, label, bankName, { mode }));
        }
      }
    }
    // The activity is frozen: building wrote into nothing it was given.
    expect(Object.isFrozen(activity('Vorkath/Strategies').variants[0].gear.slots.head[0])).toBe(true);
  });
});

// What a Slayer task asks of a setup (amendment 11.5), as the setup shows it: a blocker for
// what was not found, a note for what is asked for where no slot says it. The slots themselves
// are in slayerSetup.test.js.
describe('buildSetup: the rows of required items', () => {
  const INFERNAL_CAPE = 21295;
  const TORTUGAN_SHIELD = 31398;
  const WITCHWOOD_ICON = 8923;
  const BANSHEES = 'Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs.';
  const DRAGONFIRE = 'Recommended against dragonfire: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield, or dragonfire immunity (an antifire potion only together with one of these shields).';

  const task = (category) => slayerEntry(category).activity;
  // The setup of one table of a task, for an account on that task; sound by the app's own check.
  const of = (account, anActivity, label, { mode = 'bank', ...options } = {}) => {
    const ctx = contextFor(account);
    const call = taskCall(anActivity, variantNamed(anActivity, label), options);
    const result = buildSetup(ctx, call, mode);
    expect(checkSetup(result, ctx, call), `${anActivity.id}, ${label}, ${mode}`).toEqual([]);
    return result;
  };
  const notesAbout = (result) => sentences(result.notes.filter((entry) => entry.code === 'REQUIRED_NOTE'));
  // The strategy page of the Shellbane gryphon, written by hand: the cape list of the wiki's own table.
  const gryphon = (cape) => buildActivity({
    id: 'monster:shellbane-gryphon',
    kind: 'monster',
    title: 'Shellbane gryphon',
    pages: [{ page: syntheticPage({ cape, weapon: ['Abyssal whip'] }), role: 'strategy' }],
    monsters: [{ name: 'Shellbane gryphon', version: '', page: 'Shellbane gryphon' }],
    categories: ['Gryphons'],
    slayer: null,
  }, activityEnv());

  it('buildSetup: Recommended names what is needed where bank mode would lock a slot', () => {
    // Recommended picks nothing, so no slot carries the reason: the note does.
    const wiki = of(ofBank('early'), task('Banshees'), 'Melee', { mode: 'recommended' });
    // Behind what the task says about the table, before every other note.
    expect(wiki.notes.slice(0, 2)).toEqual([
      reason('VARIANT_GENERIC', { task: 'Banshees' }),
      reason('REQUIRED_NOTE', { against: 'Banshees', anyOf: ['Slayer helmet (i)', 'Slayer helmet', 'Earmuffs'], strength: 'required', conditional: false }),
    ]);
    expect(notesAbout(wiki)).toEqual([BANSHEES]);
    expect(wiki.blockers).toEqual([]);
    // In bank mode the head slot says it, and the note is not repeated.
    const worn = of(ofBank('early'), task('Banshees'), 'Melee');
    expect(notesAbout(worn)).toEqual([]);
    expect(worn.slots.head.reason).toEqual(reason('REQUIRED', { against: 'Banshees', strength: 'required' }));

    // The edge bank holds nothing of the row: the blocker instead, in both modes.
    for (const mode of ['bank', 'recommended']) {
      const edge = of(ofBank('edge'), task('Banshees'), 'Melee', { mode });
      expect(sentences(edge.blockers), mode).toEqual([`${BANSHEES} None was found in your synced bank.`]);
      expect(notesAbout(edge), mode).toEqual([]);
    }

    // A weapon row and the set row are said the same way, in the same place.
    const turoth = of(ofBank('mid'), task('Turoth'), 'Ranged', { mode: 'recommended' });
    expect(codes(turoth.notes).slice(0, 3)).toEqual(['VARIANT_GENERIC', 'REQUIRED_NOTE', 'ON_TASK']);
    expect(notesAbout(turoth)).toEqual(['Needed against Turoth: one of Amethyst broad bolts, Broad bolts, Broad arrows.']);
    expect(notesAbout(of(ofBank('mid'), task('Turoth'), 'Ranged'))).toEqual([]);
    const set = [13379, 13381, 13380, 13378, 13377];
    const shaman = of(holding(set), task('Lizardmen'), 'Melee', { mode: 'recommended', monster: 'Lizardman shaman' });
    expect(notesAbout(shaman)).toEqual([
      'Recommended against Lizardman shaman: all of Shayzien helm (5), Shayzien body (5), Shayzien greaves (5), Shayzien boots (5), Shayzien gloves (5).',
    ]);

    // The row with two ways: the note stands here while no potion was found to carry it. The
    // early bank has the shield alone; the mid and the late bank hold a potion.
    expect(notesAbout(of(ofBank('early'), task('Blue Dragons'), 'Melee', { mode: 'recommended' }))).toEqual([DRAGONFIRE]);
    expect(notesAbout(of(ofBank('mid'), task('Blue Dragons'), 'Melee', { mode: 'recommended' }))).toEqual([]);
    expect(notesAbout(of(ofBank('late'), task('Blue Dragons'), 'Melee', { mode: 'recommended' }))).toEqual([]);
    // Something to carry is no note: its line says it (and a blocker, when it was not found).
    expect(notesAbout(of(ofBank('early'), task('Rockslugs'), 'Melee', { mode: 'recommended' }))).toEqual([]);
  });

  it("buildSetup: a row that leaves its slot to the wiki's list says what it recommends when the wiki's pick is another item", () => {
    // The wiki's own table ranks the Tortugan shield third among the capes: its order decides.
    const table = gryphon(['Infernal cape', 'Fire cape', 'Tortugan shield']);
    const built = (held, anActivity = table) => {
      const ctx = contextFor(holding(held));
      const call = callFor(anActivity, anActivity.variants[0], { onTask: true, taskName: 'Shellbane gryphon' });
      const result = buildSetup(ctx, call, 'bank');
      expect(checkSetup(result, ctx, call)).toEqual([]);
      return result;
    };

    const both = built([INFERNAL_CAPE, TORTUGAN_SHIELD, ABYSSAL_WHIP]);
    expect(both.slots.cape.pick).toMatchObject({ ownedId: INFERNAL_CAPE, wikiRow: 1 });
    expect(both.slots.cape.reason).toEqual(reason('WIKI_TOP'));
    expect(notesAbout(both)).toEqual(['Strongly recommended against Shellbane gryphon: Tortugan shield.']);
    expect(both.notes[0].code).toBe('REQUIRED_NOTE');
    expect(both.blockers).toEqual([]);

    // The shield alone: the wiki's list wears it, for its place there, and nothing more is said.
    const alone = built([TORTUGAN_SHIELD, ABYSSAL_WHIP]);
    expect(alone.slots.cape.pick).toMatchObject({ ownedId: TORTUGAN_SHIELD, wikiRow: 3 });
    expect(sentences([alone.slots.cape.reason])).toEqual(['Wiki choice 3 of 3 for this slot. Not found in your synced bank: Infernal cape, Fire cape.']);
    expect(notesAbout(alone)).toEqual([]);
    expect(alone.blockers).toEqual([]);

    // A table that does not rank the shield: the row has the slot, and the slot says why.
    const locked = built([INFERNAL_CAPE, TORTUGAN_SHIELD, ABYSSAL_WHIP], gryphon(['Infernal cape', 'Fire cape']));
    expect(locked.slots.cape.pick).toMatchObject({ ownedId: TORTUGAN_SHIELD, wikiRow: null });
    expect(sentences([locked.slots.cape.reason])).toEqual(['Strongly recommended against Shellbane gryphon.']);
    expect(notesAbout(locked)).toEqual([]);
  });

  it('buildSetup: a row that waits for its monster is a note in both modes, and never a blocker', () => {
    const gryphons = task('Gryphons');
    const waiting = 'If you fight Dire gryphon or Shellbane gryphon: Tortugan shield is strongly recommended.';

    for (const mode of ['bank', 'recommended']) {
      // Found or not: the row may not count, so nothing is locked and nothing is missing.
      for (const account of [ofBank('late'), holding([TORTUGAN_SHIELD, ABYSSAL_WHIP]), accountWith({})]) {
        const result = of(account, gryphons, 'Melee', { mode });
        expect(notesAbout(result), mode).toEqual([waiting]);
        expect(codes(result.blockers), mode).not.toContain('MISSING_REQUIRED');
      }
      // Picked and not found: the row counts, and is a warning.
      const picked = of(ofBank('late'), gryphons, 'Melee', { mode, monster: 'Shellbane gryphon' });
      expect(sentences(picked.blockers), mode).toEqual(['Strongly recommended against Shellbane gryphon: Tortugan shield. It was not found in your synced bank.']);
      expect(picked.blockers[0].severity).toBe('warn');
      expect(notesAbout(picked), mode).toEqual([]);
    }
  });

  it('buildSetup: with an unknown bank nothing is called missing', () => {
    // No bank section; the inventory is synced and holds the Earmuffs, which decides nothing.
    for (const account of [accountWith({}), accountWith({ inventory: [{ id: 4166, qty: 1 }] })]) {
      const bankMode = of(account, task('Banshees'), 'Melee');
      expect(bankMode.blockers).toEqual([reason('BANK_UNKNOWN')]);
      expect(bankMode.slots).toEqual({});
      // What is asked for is still said.
      expect(notesAbout(bankMode)).toEqual([BANSHEES]);

      const wiki = of(account, task('Banshees'), 'Melee', { mode: 'recommended' });
      expect(wiki.blockers).toEqual([]);
      expect(notesAbout(wiki)).toEqual([BANSHEES]);
      expect(codes(wiki.notes)).toContain('BANK_UNKNOWN');

      for (const mode of ['bank', 'recommended']) {
        // Every kind of row: none is a blocker.
        for (const category of ['Blue Dragons', 'Hydras', 'Turoth', 'Rockslugs', 'Cave Horrors', 'Gargoyles', 'Skeletal Wyverns']) {
          const result = of(account, task(category), 'Melee', { mode });
          expect(codes(result.blockers), `${category}, ${mode}`).toEqual(mode === 'bank' ? ['BANK_UNKNOWN'] : []);
        }
        expect(notesAbout(of(account, task('Blue Dragons'), 'Melee', { mode })), mode).toEqual([DRAGONFIRE]);
        expect(notesAbout(of(account, task('Turoth'), 'Melee', { mode })), mode).toEqual(['Needed against Turoth: one of Leaf-bladed battleaxe, Leaf-bladed sword, Leaf-bladed spear.']);
        // Something to carry has no note of its own, known bank or not.
        expect(notesAbout(of(account, task('Rockslugs'), 'Melee', { mode })), mode).toEqual([]);
      }
    }
  });

  it('buildSetup: an example loadout picks nothing, so it says what is needed as a note', () => {
    // The task page of Cave Horrors has example loadouts and no gear table.
    const horrors = task('Cave Horrors');
    const example = horrors.variants.find((variant) => variant.kind === 'example');
    expect(example.label).toBe('Prayer Melee');

    for (const mode of ['bank', 'recommended']) {
      const withIcon = of(holding([WITCHWOOD_ICON]), horrors, example.label, { mode });
      expect(withIcon.slots, mode).toEqual({});
      expect(notesAbout(withIcon), mode).toEqual(['Recommended against Cave Horrors: Witchwood icon.']);
      expect(withIcon.blockers, mode).toEqual([]);

      const noIcon = of(ofBank('mid'), horrors, example.label, { mode });
      expect(sentences(noIcon.blockers), mode).toEqual(['Recommended against Cave Horrors: Witchwood icon. It was not found in your synced bank.']);
      expect(notesAbout(noIcon), mode).toEqual([]);
    }
  });
});

describe('summariseVariants', () => {
  it('summarises every variant in wiki order', () => {
    const zulrah = activity('Zulrah/Strategies');
    const summaries = summariseVariants(contextFor(ofBank('mid')), callFor(zulrah, null));

    expect(summaries.map((summary) => summary.id)).toEqual(zulrah.variants.map((variant) => variant.id));
    expect(summaries.map((summary) => summary.label)).toEqual([
      'Magic', 'Ranged', 'Melee', 'Magic (Diary kill)', ...zulrah.variants.slice(4).map((variant) => variant.label),
    ]);
    const [, ranged, , diary, example] = summaries;
    expect(Object.keys(ranged)).toEqual([
      'id', 'page', 'kind', 'label', 'tabLabel', 'style', 'source', 'modest', 'combatClass', 'special', 'partial', 'forced', 'avoid', 'preferred', 'requires', 'missingRequired',
      'coverage', 'filled', 'higher', 'listed', 'weapon', 'isDefault',
    ]);
    // No row of required items applies to Zulrah: nothing is asked for, so nothing is missing.
    expect(summaries.map((summary) => summary.missingRequired)).toEqual(summaries.map(() => []));
    // Every tab of the page lists a whole setup.
    expect(summaries.map((summary) => summary.partial)).toEqual(summaries.map(() => false));
    expect(ranged).toMatchObject({
      id: 'Zulrah/Strategies#g1',
      page: 'Zulrah/Strategies',
      kind: 'table',
      label: 'Ranged',
      tabLabel: 'Ranged',
      style: 'Ranged',
      special: false,
      requires: [],
      filled: 7,
      listed: 10,
      weapon: { name: 'Toxic blowpipe', wikiRow: 1 },
      isDefault: true,
    });
    expect(diary).toMatchObject({ kind: 'table', special: true, isDefault: false });
    // An example loadout has no ranks: nothing is counted for it.
    expect(example).toMatchObject({ kind: 'example', coverage: null, filled: null, listed: null, weapon: null, isDefault: false });
    expect(summaries.filter((summary) => summary.isDefault)).toHaveLength(1);
    // The weapon of a variant that lists none of the bank's is a fill, and is named as one.
    expect(summaries[0].weapon).toEqual({ name: 'Trident of the Seas (full)', wikiRow: null });
  });

  it('counts nothing while the bank is unknown', () => {
    const zulrah = activity('Zulrah/Strategies');
    const summaries = summariseVariants(contextFor(accountWith({})), callFor(zulrah, null));

    for (const summary of summaries) {
      expect(summary, summary.id).toMatchObject({ coverage: null, filled: null, listed: null, weapon: null });
    }
    // Wiki order is all there is: the first tab that is no special-purpose one.
    expect(summaries.map((summary) => summary.isDefault)).toEqual([true, ...summaries.slice(1).map(() => false)]);
    expect(summariseVariants(contextFor(accountWith({})), callFor(syntheticActivity({}), null))).toHaveLength(1);
  });

  it('summariseVariants and buildSetup pick the same items', () => {
    let compared = 0;
    for (const bankName of ['early', 'mid', 'late']) {
      const ctx = contextFor(ofBank(bankName));
      for (const title of GOLDEN) {
        const anActivity = activity(title);
        const summaries = summariseVariants(ctx, callFor(anActivity, null));
        for (const variant of anActivity.variants.filter((entry) => entry.kind === 'table')) {
          const summary = summaries.find((entry) => entry.id === variant.id);
          const result = buildSetup(ctx, { ...callFor(anActivity, variant), summaries }, 'bank');
          const where = `${variant.id} (${bankName})`;
          const weapon = result.slots.weapon.pick;
          const lists = Object.keys(variant.gear.slots).map((list) => (list === 'twoHanded' ? 'weapon' : list));
          const fromWiki = WORN_SLOTS.filter((slot) => lists.includes(slot) && Number.isInteger(result.slots[slot].pick?.wikiRow));

          expect(summary.weapon, where).toEqual(weapon === null ? null : { name: weapon.name, wikiRow: weapon.wikiRow });
          expect(summary.filled, where).toBe(fromWiki.length);
          expect(summary.coverage, where).toBeGreaterThanOrEqual(0);
          expect(summary.coverage, where).toBeLessThanOrEqual(1);
          compared += 1;
        }
      }
    }
    // 61 gear tables (53 of stage 2a and the Abyssal Sire's 8), three banks.
    expect(compared).toBe(183);
  });

  it('marks a table that lists only a part of a setup, whatever the bank holds', () => {
    const raid = activity('Chambers of Xeric/Strategies');
    const tables = raid.variants.filter((variant) => variant.kind === 'table');
    const slotsOf = (variant) => Object.keys(variant.gear.slots);
    // Three tabs list a whole setup; the twelve tables after them one weapon list each, for one
    // room of the raid.
    expect(tables.map((variant) => slotsOf(variant).length > 2)).toEqual([true, true, true, ...tables.slice(3).map(() => false)]);
    expect(tables.slice(3).every((variant) => slotsOf(variant).join() === 'weapon')).toBe(true);
    expect(tables.slice(0, 3).map((variant) => variant.label)).toEqual(['Melee', 'Ranged', 'Magic']);

    for (const account of [ofBank('early'), ofBank('late'), accountWith({})]) {
      const summaries = summariseVariants(contextFor(account), callFor(raid, null));
      const byId = new Map(summaries.map((summary) => [summary.id, summary]));
      expect(tables.map((variant) => byId.get(variant.id).partial)).toEqual([false, false, false, ...tables.slice(3).map(() => true)]);
      // An example loadout has no lists: it is no part of anything.
      expect(summaries.filter((summary) => summary.kind === 'example').every((summary) => summary.partial === false)).toBe(true);
      // The one default is a whole setup, with a known bank and without one.
      expect(summaries.filter((summary) => summary.isDefault).map((summary) => summary.partial)).toEqual([false]);
    }
  });

  it('every summary names the page of its variant', () => {
    const two = activityOf([parsedPage('Vorkath/Strategies'), parsedPage('Zulrah/Strategies')]);
    const summaries = summariseVariants(contextFor(ofBank('mid')), callFor(two, null));

    expect(summaries.map((summary) => summary.page)).toEqual([
      ...activity('Vorkath/Strategies').variants.map(() => 'Vorkath/Strategies'),
      ...activity('Zulrah/Strategies').variants.map(() => 'Zulrah/Strategies'),
    ]);
    expect(summaries.map((summary) => summary.page)).toEqual(two.variants.map((variant) => variant.page));
    expect(new Set(summaries.map((summary) => summary.page)).size).toBe(2);
    // One default over both pages.
    expect(summaries.filter((summary) => summary.isDefault)).toHaveLength(1);
  });
});

describe('defaultVariantId', () => {
  it('the stored choice wins while the variant exists, and is ignored when it does not', () => {
    const zulrah = activity('Zulrah/Strategies');
    const ranged = variantNamed(zulrah, 'Ranged');
    const melee = variantNamed(zulrah, 'Melee');
    const summaries = summariseVariants(contextFor(ofBank('mid')), callFor(zulrah, null));
    const storing = (variantId) => ofBank('mid', { manual: { variantChoice: { 'boss:zulrah': variantId } } });

    expect(defaultVariantId(zulrah, summaries, ofBank('mid'))).toEqual({ variantId: ranged.id, by: 'default' });
    expect(defaultVariantId(zulrah, summaries, storing(melee.id))).toEqual({ variantId: melee.id, by: 'user' });
    // The wiki dropped the tab the account once chose.
    expect(defaultVariantId(zulrah, summaries, storing('Zulrah/Strategies#g9'))).toEqual({ variantId: ranged.id, by: 'default' });
    // A choice made for another activity, and no account at all.
    expect(defaultVariantId(zulrah, summaries, ofBank('mid', { manual: { variantChoice: { 'boss:vorkath': melee.id } } })))
      .toEqual({ variantId: ranged.id, by: 'default' });
    expect(defaultVariantId(zulrah, summaries, null)).toEqual({ variantId: ranged.id, by: 'default' });

    const empty = activityOf([]);
    expect(empty.variants).toEqual([]);
    expect(defaultVariantId(empty, [], ofBank('mid'))).toBeNull();
    expect(defaultVariantId(empty, [], storing(melee.id))).toBeNull();
  });

  // The set alternative plan, D32: a stored tab is the user's choice in bank mode while the call
  // offers it, its base in Recommended, and no choice otherwise; readiness hands nothing in.
  it('defaultVariantId: a stored tab among the tabs given is the choice, in Recommended its base, and else none', () => {
    const vorkath = activity('Vorkath/Strategies');
    const ranged = variantNamed(vorkath, 'Ranged');
    const melee = variantNamed(vorkath, 'Melee');
    const ctx = contextFor(ofBank('late'));
    const call = callFor(vorkath, null);
    const summaries = summariseVariants(ctx, call);
    // With the late bank Melee opens first, and Ranged is offered two tabs (setTabs.test.js).
    const tabs = setTabsOf(ctx, call, summaries, createRoleBook(ctx, call));
    const voidTab = tabId({ kind: 'set', setId: 'void', baseId: ranged.id });
    const stale = tabId({ kind: 'set', setId: 'crystal', baseId: melee.id });
    expect(tabs.map((tab) => tab.id)).toEqual([voidTab, tabId({ kind: 'set', setId: 'crystal', baseId: ranged.id })]);
    const storing = (variantId) => ofBank('late', { manual: { variantChoice: { 'boss:vorkath': variantId } } });
    const byDefault = { variantId: melee.id, by: 'default' };

    expect(defaultVariantId(vorkath, summaries, storing(voidTab), { mode: 'bank', tabs })).toEqual({ variantId: voidTab, by: 'user' });
    // No tabs given (readiness), none offered, or not this one: no choice.
    expect(defaultVariantId(vorkath, summaries, storing(voidTab))).toEqual(byDefault);
    expect(defaultVariantId(vorkath, summaries, storing(voidTab), { tabs: [] })).toEqual(byDefault);
    expect(defaultVariantId(vorkath, summaries, storing(stale), { mode: 'bank', tabs })).toEqual(byDefault);
    // In Recommended, the base while the wiki still has it, whatever is offered.
    expect(defaultVariantId(vorkath, summaries, storing(voidTab), { mode: 'recommended', tabs: [] })).toEqual({ variantId: ranged.id, by: 'user' });
    expect(defaultVariantId(vorkath, summaries, storing(stale), { mode: 'recommended' })).toEqual({ variantId: melee.id, by: 'user' });
    expect(defaultVariantId(vorkath, summaries, storing('set:void@Vorkath/Strategies#g9'), { mode: 'recommended' })).toEqual(byDefault);
    // A table stored is the choice in both modes, as before.
    for (const mode of ['bank', 'recommended']) expect(defaultVariantId(vorkath, summaries, storing(ranged.id), { mode, tabs })).toEqual({ variantId: ranged.id, by: 'user' });
    expect(() => defaultVariantId(vorkath, summaries, storing(voidTab), { mode: 'wiki' })).toThrow(RangeError);
  });
});

describe('readinessVariantId', () => {
  it('is the best table variant even when an example variant is stored', () => {
    const zulrah = activity('Zulrah/Strategies');
    const stored = 'Zulrah/Strategies#l3';
    expect(zulrah.variants.find((variant) => variant.id === stored)).toMatchObject({ kind: 'example' });
    const account = ofBank('mid', { manual: { variantChoice: { 'boss:zulrah': stored } } });
    const summaries = summariseVariants(contextFor(account), callFor(zulrah, null));

    expect(defaultVariantId(zulrah, summaries, account)).toEqual({ variantId: stored, by: 'user' });
    expect(readinessVariantId(summaries)).toBe(variantNamed(zulrah, 'Ranged').id);

    // Example loadouts only: nothing to judge gear by.
    const examples = summaries.filter((summary) => summary.kind === 'example');
    expect(examples.length).toBeGreaterThan(0);
    expect(readinessVariantId(examples)).toBeNull();
    expect(readinessVariantId([])).toBeNull();
    expect(readinessVariantId(null)).toBeNull();
  });

  it('is a whole setup while the activity has one, whatever a one-weapon table covers', () => {
    const raid = activity('Chambers of Xeric/Strategies');
    for (const bankName of ['early', 'mid', 'late']) {
      const summaries = summariseVariants(contextFor(ofBank(bankName)), callFor(raid, null));
      const judged = summaries.find((summary) => summary.id === readinessVariantId(summaries));
      // Some one-weapon table is covered at least as well as every whole setup: its one slot
      // is a fill at worst, like the weapon of a whole setup.
      const best = Math.max(...summaries.filter((summary) => summary.partial).map((summary) => summary.coverage));
      expect(best, bankName).toBeGreaterThanOrEqual(judged.coverage);
      expect(judged, bankName).toMatchObject({ kind: 'table', partial: false });
    }
    // Only where every table is a part of a setup, the best of them is judged.
    const weaponOnly = syntheticActivity({ weapon: ['Abyssal whip'] });
    const [only] = summariseVariants(contextFor(holding([ABYSSAL_WHIP])), callFor(weaponOnly, null));
    expect(only).toMatchObject({ partial: true, filled: 1, listed: 1, isDefault: true });
    expect(readinessVariantId([only])).toBe(only.id);
  });
});

// What to bring, and what the task says about the setup (amendment 10.3, 10.5, 11.3 and 11.6):
// the lines above the inventory, GearScape's default list where the wiki packs none, the notes a
// Slayer task puts before all others, and the table a task's master or place puts first.
describe('buildSetup: what a Slayer task says about the setup', () => {
  const ANTI_DRAGON_SHIELD = 1540;
  const EXTENDED_ANTIFIRE_4 = 11951;
  const GENERIC_LABELS = ['Melee', 'Melee (Hallowfell)', 'Magic (Barrage)', 'Ranged', 'Ranged (Wilderness Slayer)'];
  const WILDERNESS = 'Ranged (Wilderness Slayer)';
  const NO_TABLE = (taskName) => `The wiki has no gear table for ${taskName}. This is the wiki's general Slayer setup.`;
  // The shields of the row with two ways, and its two potions (the sentence names them apart).
  const DRAGONFIRE_WAYS = ['Dragonfire shield', 'Dragonfire ward', 'Ancient wyvern shield', 'Anti-dragon shield'];
  const POTIONS = { immunity: ['dragonfire immunity'], withShield: ['an antifire potion'] };

  const task = (category) => slayerEntry(category).activity;
  // The setup of one table of an activity, for an account on that task; sound by the app's own check.
  const of = (account, anActivity, label, { mode = 'bank', more = {}, ...options } = {}) => {
    const ctx = contextFor(account, more);
    const call = taskCall(anActivity, variantNamed(anActivity, label), options);
    const result = buildSetup(ctx, call, mode);
    expect(checkSetup(result, ctx, call), `${anActivity.id}, ${label}, ${mode}`).toEqual([]);
    return result;
  };
  // The summaries of an activity for an account on that task, and the variant that is shown first.
  const strip = (account, anActivity, options = {}) => {
    const ctx = contextFor(account);
    const call = taskCall(anActivity, null, options);
    const summaries = summariseVariants(ctx, call);
    const shown = defaultVariantId(anActivity, summaries, account);
    const variant = anActivity.variants.find((entry) => entry.id === shown.variantId);
    const full = { ...call, variant, summaries };
    const result = buildSetup(ctx, full, 'bank');
    expect(checkSetup(result, ctx, full), `${anActivity.id}, ${variant.label}`).toEqual([]);
    return { summaries, shown, variant, result, byLabel: Object.fromEntries(summaries.map((summary) => [summary.label, summary])) };
  };
  // A page with several gear tables, each written by hand under its tab label.
  const pageOf = (tables) => {
    const page = syntheticPage({});
    page.variants = Object.entries(tables).map(([tabLabel, slots], order) => ({ ...syntheticPage(slots, { tabLabel }).variants[0], id: `Synthetic#g${order}`, order }));
    return page;
  };

  it('buildSetup: a general Slayer table has the checklist and no inventory; "Ranged (Wilderness Slayer)" has its wiki inventory and no checklist', () => {
    const banshees = task('Banshees');
    expect(banshees.variants.map((variant) => [variant.label, variant.inventories.length])).toEqual(GENERIC_LABELS.map((label) => [label, label === WILDERNESS ? 1 : 0]));

    // From the bank the trip takes the list's place (trip.js, the rulings of part B, 6): GearScape packs the
    // whole inventory where the page has none, and a table of a style the page packs for borrows its grid.
    const packedMelee = of(ofBank('mid'), banshees, 'Melee');
    expect(packedMelee.checklist).toBeNull();
    expect(packedMelee.inventories.map((each) => [each.label, each.source])).toEqual([['Packed by GearScape', 'gearscape']]);
    // Of 25 slots of supplies half are restores (12.5, so 13): the mid bank's 10 Super restores, then 3 Prayer potions.
    expect(packedMelee.inventories[0].trip.added.map((each) => [each.ref.wikiName, each.n, each.what])).toEqual([
      ['Dragon dagger', 1, 'special'], ['Super combat potion', 1, 'boost'], ['Super restore', 10, 'restore'], ['Prayer potion', 3, 'restore'], ['Shark', 12, 'food'],
      ['Teleport to house (tablet)', 1, 'out'],
    ]);
    // The general Ranged table borrows nothing of the Wilderness table off a Wilderness task: its cannon,
    // its antipoison and its seed pod are for that place.
    const ranged = of(ofBank('mid'), banshees, 'Ranged');
    expect(ranged.inventories.map((each) => [each.label, each.source, each.trip.lines[0]])).toEqual([['Packed by GearScape', 'gearscape', reason('TRIP_NO_WIKI', {})]]);
    expect(ranged.checklist).toBeNull();

    for (const mode of ['recommended']) {
      const melee = of(ofBank('mid'), banshees, 'Melee', { mode });
      expect(melee.inventories, mode).toEqual([]);
      expect(melee.checklist, mode).toMatchObject({ heading: reason('INV_GENERIC'), annotated: true });
      expect(melee.checklist.lines.map((line) => [line.cls, line.ref.wikiName, line.have]), mode).toEqual([
        ['food', 'Shark', 200], ['prayerRestore', 'Super restore', 10], ['meleeBoost', 'Super combat potion', 12],
      ]);
      expect(sentences(melee.checklist.lines.map((line) => line.reason))[0], mode).toBe('Shark is the best food found in your synced bank (200).');
      // The other three tables without an inventory, each with the boost of its class.
      expect(of(ofBank('mid'), banshees, 'Melee (Hallowfell)', { mode }).checklist.lines.map((line) => line.cls), mode).toEqual(['food', 'prayerRestore', 'meleeBoost']);
      expect(of(ofBank('mid'), banshees, 'Magic (Barrage)', { mode }).checklist.lines.map((line) => line.cls), mode).toEqual(['food', 'prayerRestore', 'magicBoost']);
      expect(of(ofBank('mid'), banshees, 'Ranged', { mode }).checklist.lines.map((line) => line.cls), mode).toEqual(['food', 'prayerRestore', 'rangedBoost']);

      // The wiki packs an inventory for its Wilderness table: that is what is shown, and no list of the app's.
      const wilderness = of(ofBank('mid'), banshees, WILDERNESS, { mode });
      expect(wilderness.inventories, mode).toHaveLength(1);
      expect(wilderness.inventories[0], mode).toMatchObject({ source: 'wiki', annotated: true });
      expect(wilderness.checklist, mode).toBeNull();
    }

    // With an unknown bank the list names its classes and claims nothing.
    const unknown = of(accountWith({}), banshees, 'Melee');
    expect(unknown.checklist).toMatchObject({ annotated: false });
    expect(unknown.checklist.lines.map((line) => [line.clsText, line.ref, line.have, line.reason])).toEqual([
      ['food', null, null, null], ['prayer restore', null, null, null], ['melee boost', null, null, null],
    ]);
    // A task page of its own without an inventory gets the list as well: Kurask's three tables.
    for (const variant of task('Kurask').variants) expect(of(ofBank('mid'), task('Kurask'), variant.label, { mode: 'recommended' }).checklist, variant.label).not.toBeNull();
  });

  it('buildSetup: the inventories of a setup take their stand-ins from what it wears and carries, in bank mode alone', () => {
    // The set alternative plan, 5.1. A table that wears the whip of its weapon list (row 1;
    // row 2 is the tentacle) and carries the Voidwaker of its special list (row 2; row 1 is the
    // Dragon claws), with an inventory of its own that packs the claws and the tentacle.
    const VOIDWAKER = 27690;
    const ABYSSAL_WHIP = 4151;
    const page = syntheticPage({ weapon: ['Abyssal whip', 'Abyssal tentacle'], special: ['Dragon claws', 'Voidwaker'] });
    const [template] = findTemplates('{{Inventory|Dragon claws|Abyssal tentacle|Shark}}', ['Inventory']);
    page.variants[0].inventories.push({ label: 'Inventory 1', headingPath: [], ...parseInventory(template), runePouch: null, source: 'Inventory' });
    const table = buildActivity({ id: 'boss:synthetic', kind: 'boss', title: 'Synthetic', pages: [{ page, role: 'strategy' }], monsters: [], slayer: null }, activityEnv());
    const call = callFor(table, table.variants[0]);
    const built = (held, mode = 'bank') => {
      const ctx = contextFor(accountWith({ bank: held.map(([id, qty = 1]) => ({ id, qty })) }));
      const result = buildSetup(ctx, call, mode);
      expect(checkSetup(result, ctx, call), mode).toEqual([]);
      return result;
    };
    const cells = (result) => result.inventories[0].cells.slice(0, 2).map((cell) => [cell.status, cell.standIn?.kind ?? null, cell.chosen?.wikiName ?? null]);

    // One whip, worn: the claws' cell takes the Voidwaker the setup carries; the tentacle's cell
    // finds the whip, its table's pick, worn, and is covered by it (the bank has no food for its slot).
    const one = built([[ABYSSAL_WHIP], [VOIDWAKER]]);
    expect(one.slots.weapon.pick.ownedId).toBe(ABYSSAL_WHIP);
    expect(one.special.map((entry) => entry.ownedId)).toEqual([VOIDWAKER]);
    expect(cells(one)).toEqual([['substitute', 'carried', 'Voidwaker'], ['covered', null, null]]);
    expect(one.inventories[0].cells[1].coveredBy).toEqual({ ownedId: ABYSSAL_WHIP, wikiName: 'Abyssal whip', by: 'worn' });
    // With two whips a second one is not packed: the one in the hand does the job.
    expect(cells(built([[ABYSSAL_WHIP, 2], [VOIDWAKER]]))).toEqual([['substitute', 'carried', 'Voidwaker'], ['covered', null, null]]);
    // Recommended stays the wiki as written.
    expect(cells(built([[ABYSSAL_WHIP, 2], [VOIDWAKER]], 'recommended'))).toEqual([['missing', null, null], ['missing', null, null]]);
  });

  it('buildSetup: the inventories below a setup take their stand-ins from what that setup wears and carries', () => {
    // The Abyssal Sire's one inventory below the Phase 2 "Ranged" table, which wears the Toxic
    // blowpipe and Ava's accumulator and carries the Dragon claws (switches.test.js, the bank
    // invented there): handed the worn picks, the bow's and the assembler's cells stay empty;
    // handed nothing worn, both take what that table wears.
    const sire = activity('Abyssal Sire/Strategies');
    const ranged = sire.variants.find((variant) => variant.id === 'Abyssal Sire/Strategies#g7');
    const ctx = contextFor(accountWith({ bank: [12926, 11907, 13652, 10499, 4151, 12954, 6570, 772].map((id) => ({ id, qty: 1 })) }));
    const call = callFor(sire, ranged);
    const result = buildSetup(ctx, call, 'bank');
    const worn = WORN_SLOTS.map((slot) => result.slots[slot].pick?.ownedId).filter(Number.isInteger);
    expect(worn).toEqual(expect.arrayContaining([12926, 10499]));
    const standsOf = (inventories) => inventories[0].cells.filter((cell) => cell?.standIn).map((cell) => [cell.ref.wikiName, cell.chosen.wikiName, cell.standIn.kind]);

    expect(standsOf(otherInventories(ctx, call, 'bank', { worn, carried: result.special }))).toEqual([
      ['Burning claws', 'Dragon claws', 'carried'], ['Blood ancient sceptre', 'Trident of the Seas', 'listed'],
    ]);
    expect(standsOf(otherInventories(ctx, call, 'bank'))).toEqual([
      ["Ava's assembler", "Ava's accumulator", 'fill'], ['Scorching bow', 'Toxic blowpipe', 'listed'], ['Burning claws', 'Dragon claws', 'special'], ['Blood ancient sceptre', 'Trident of the Seas', 'listed'],
    ]);
    expect(standsOf(otherInventories(ctx, call, 'recommended', { worn, carried: result.special }))).toEqual([]);
  });

  it('buildSetup: a boss variant with a wiki inventory has no checklist; Zulrah, whose inventories stand below as examples, has none either', () => {
    for (const mode of ['bank', 'recommended']) {
      const vorkath = setupFor('Vorkath/Strategies', 'Ranged', 'mid', { mode });
      expect(vorkath.inventories, mode).toHaveLength(1);
      expect(vorkath.checklist, mode).toBeNull();
    }

    // Every table of Zulrah has no inventory of its own, and the five of the page's examples
    // are shown below it: a default list next to them would be noise.
    const zulrah = activity('Zulrah/Strategies');
    const ctx = contextFor(ofBank('mid'));
    for (const variant of zulrah.variants) {
      for (const mode of ['bank', 'recommended']) {
        const call = callFor(zulrah, variant);
        const result = buildSetup(ctx, call, mode);
        expect(result.checklist, `${variant.label}, ${mode}`).toBeNull();
        if (variant.kind === 'table') {
          expect(result.inventories, variant.label).toEqual([]);
          expect(otherInventories(ctx, call, mode), variant.label).toHaveLength(5);
        }
      }
    }
    // An inventory that belongs to no variant is shown below every table: Yama's "Mage" has
    // none of its own, and no list either.
    const yama = activity('Yama/Strategies');
    expect(yama.extras).toHaveLength(1);
    expect(variantNamed(yama, 'Mage').inventories).toEqual([]);
    expect(buildSetup(ctx, callFor(yama, variantNamed(yama, 'Mage')), 'bank').checklist).toBeNull();

    // A boss whose page packs no inventory anywhere gets the list in Recommended, like a task. From the
    // bank GearScape packs the whole trip instead (trip.js, the rulings of part B, 6), and no list.
    const bare = syntheticActivity({ weapon: ['Abyssal whip'], body: ['Fighter torso'] });
    const listed = buildSetup(ctx, callFor(bare, bare.variants[0]), 'recommended');
    expect(listed.checklist.lines.map((line) => line.cls)).toEqual(['food', 'prayerRestore', 'meleeBoost']);
    expect(checkSetup(listed, ctx, callFor(bare, bare.variants[0]))).toEqual([]);
    const packed = buildSetup(ctx, callFor(bare, bare.variants[0]), 'bank');
    expect(packed.checklist).toBeNull();
    expect(packed.inventories.map((each) => [each.label, each.source])).toEqual([['Packed by GearScape', 'gearscape']]);
    expect(packed.inventories[0].trip.lines[0]).toEqual(reason('TRIP_NO_WIKI', {}));
    expect(checkSetup(packed, ctx, callFor(bare, bare.variants[0]))).toEqual([]);
    // A skilling boss does not: food and a boost for a fight say nothing of catching fish.
    const skilling = buildActivity({
      id: 'boss:tempoross',
      kind: 'boss',
      title: 'Tempoross',
      pages: [{ page: syntheticPage({ weapon: ['Dragon harpoon'], body: ['Spirit angler top'] }), role: 'strategy' }],
      monsters: [],
      slayer: null,
      skilling: true,
    }, activityEnv());
    const fishing = buildSetup(ctx, callFor(skilling, skilling.variants[0]), 'bank');
    expect(fishing.inventories).toEqual([]);
    expect(fishing.checklist).toBeNull();
    expect(checkSetup(fishing, ctx, callFor(skilling, skilling.variants[0]))).toEqual([]);
  });

  it('buildSetup: a setup the wiki packs nothing for borrows the grid named for it, else for its style, and never one for the Wilderness elsewhere', () => {
    const MELEE = { weapon: ['Abyssal whip'] };
    const MAGIC = { weapon: ['Trident of the seas'] };
    const RANGED = { weapon: ['Armadyl crossbow'] };
    // A raid's page: the grids of its roles stand under two tables of other styles (the Theatre of Blood's
    // "Scythe considerations" under Mage and Range), and Entry Mode packs one of its own.
    const roles = [
      { label: 'Equipment › Learner/Void', cells: ['Void ranger helm', 'Shark'] },
      { label: 'Equipment › Melee Role', cells: ['Dragon claws', 'Shark'] },
      { label: 'Equipment › Mage/Freezer Role', cells: ['Imbued heart', 'Shark'] },
    ];
    const raid = syntheticLoadouts([
      { label: 'Entry Mode', slots: MELEE, grids: [{ label: 'Entry Mode', cells: ['Void mage helm', 'Shark'] }] },
      { label: 'Melee', slots: MELEE },
      { label: 'Learner', slots: MELEE },
      { label: 'Maiden', slots: MELEE },
      { label: 'Mage', slots: MAGIC, grids: roles },
      { label: 'Range', slots: RANGED, grids: roles },
      { label: 'Mage Nylocas', slots: MAGIC },
    ]);
    const ctx = contextFor(ofBank('mid'));
    const packedFor = (anActivity, label, options) => {
      const call = callFor(anActivity, variantNamed(anActivity, label), options);
      const result = buildSetup(ctx, call, 'bank');
      expect(checkSetup(result, ctx, call), label).toEqual([]);
      return result.inventories.map((each) => each.label);
    };
    // The grid whose name holds every word of the setup's, else one named for its style alone.
    expect(packedFor(raid, 'Melee')).toEqual(['Equipment › Melee Role']);
    expect(packedFor(raid, 'Learner')).toEqual(['Equipment › Learner/Void']);
    expect(packedFor(raid, 'Maiden')).toEqual(['Equipment › Melee Role']);
    expect(packedFor(raid, 'Mage Nylocas')).toEqual(['Equipment › Mage/Freezer Role']);

    // The general Ranged table borrows nothing of the Wilderness table but on a task there.
    const general = syntheticLoadouts([
      { label: 'Ranged', slots: RANGED },
      { label: 'Ranged (Wilderness Slayer)', slots: RANGED, grids: [{ label: 'Ranged (Wilderness Slayer)', cells: ['Cannon base', 'Royal seed pod', 'Shark'] }] },
    ]);
    expect(packedFor(general, 'Ranged')).toEqual(['Packed by GearScape']);
    expect(packedFor(general, 'Ranged', { wildernessTask: true })).toEqual(['Ranged (Wilderness Slayer)']);
  });

  it('buildSetup: a general table says that the wiki has no gear table for the task', () => {
    const banshees = task('Banshees');

    for (const mode of ['bank', 'recommended']) {
      for (const label of GENERIC_LABELS) {
        // Known bank or not: it is a fact of the wiki.
        for (const account of [ofBank('mid'), accountWith({})]) {
          const result = of(account, banshees, label, { mode });
          expect(result.notes[0], `${label}, ${mode}`).toEqual(reason('VARIANT_GENERIC', { task: 'Banshees' }));
        }
      }
    }
    const general = of(ofBank('mid'), banshees, 'Melee');
    expect(sentences([general.notes[0]])).toEqual([NO_TABLE('Banshees')]);
    expect(general.notes[0]).toMatchObject({ provenance: 'WIKI', severity: 'info' });
    expect(codes(general.notes).filter((code) => code === 'VARIANT_GENERIC')).toHaveLength(1);

    // Trolls and Kurask have tables of their own: nothing of the kind is said.
    for (const [category, mode] of [['Trolls', 'bank'], ['Trolls', 'recommended'], ['Kurask', 'bank']]) {
      for (const variant of task(category).variants) {
        expect(variant.source, variant.label).toBe('wiki');
        expect(codes(of(ofBank('mid'), task(category), variant.label, { mode }).notes), `${category}, ${variant.label}`).not.toContain('VARIANT_GENERIC');
      }
    }
    // The example loadouts of a task page are the wiki's own for that task; the general
    // tables beside them still say that they are general.
    const horrors = task('Cave Horrors');
    expect(codes(of(ofBank('mid'), horrors, 'Prayer Melee').notes)).not.toContain('VARIANT_GENERIC');
    expect(of(ofBank('mid'), horrors, 'Melee').notes[0]).toEqual(reason('VARIANT_GENERIC', { task: 'Cave Horrors' }));
    // No boss has a general table.
    expect(codes(setupFor('Vorkath/Strategies', 'Ranged', 'mid').notes)).not.toContain('VARIANT_GENERIC');
  });

  it("buildSetup: where the wiki's own table for the task is one click away, the general table does not say that the wiki has none", () => {
    // The catalogue over the fixtures with the six strategy pages the fixtures do not hold,
    // each answered by the tables of the Basilisk Knight's page.
    const own = ['Frost dragon/Strategies', 'Lava dragon/Strategies', 'Skeletal Wyvern/Strategies', 'Venator/Strategies', 'Metal dragons/Strategies', 'Revenants/Strategies'];
    const catalogue = createSlayerCatalogue({
      ...slayerCatalogueInput(),
      gearTitles: [...gearTitles(), ...own],
      pages: (title) => (own.includes(title) ? pageAs(title, slayerParsedPage('Basilisk Knight/Strategies')) : slayerPages(title)),
    });

    for (const category of ['Frost Dragons', 'Lava Dragons', 'Skeletal Wyverns', 'Venators', 'Metal Dragons', 'Revenants']) {
      const entry = catalogue.entry(category);
      expect(entry, category).toMatchObject({ tier: 'T2', ownTable: true, activity: { slayer: { ownTable: true } } });
      // The general setup still opens, and says nothing false about the wiki.
      expect(entry.activity.variants.map((variant) => [variant.label, variant.source]), category).toEqual(GENERIC_LABELS.map((label) => [label, 'wikiGeneric']));
      for (const mode of ['bank', 'recommended']) {
        for (const label of GENERIC_LABELS) {
          for (const account of [ofBank('mid'), accountWith({})]) {
            expect(codes(of(account, entry.activity, label, { mode }).notes), `${category}, ${label}, ${mode}`).not.toContain('VARIANT_GENERIC');
          }
        }
      }
    }
    // No other sentence stands in its place: the first note is the next of the order.
    expect(codes(of(ofBank('mid'), catalogue.entry('Venators').activity, 'Melee').notes)[0]).toBe('ON_TASK');

    // Blue Dragons, whose special is a boss, and a task with no special at all, carry it.
    const blue = catalogue.entry('Blue Dragons');
    expect(blue).toMatchObject({ ownTable: false, specials: [{ activityId: 'boss:vorkath', own: false }] });
    expect(of(ofBank('mid'), blue.activity, 'Melee').notes[0]).toEqual(reason('VARIANT_GENERIC', { task: 'Blue Dragons' }));
    expect(of(ofBank('mid'), catalogue.entry('Banshees').activity, 'Melee').notes[0]).toEqual(reason('VARIANT_GENERIC', { task: 'Banshees' }));
  });

  it('buildSetup: an unknown task says that GearScape has no data for it, by its raw name', () => {
    const { activity: unknown } = slayerCatalogue().unknown();
    expect(unknown).toMatchObject({ id: 'slayer:unknown', title: 'Unknown task' });

    for (const mode of ['bank', 'recommended']) {
      for (const label of GENERIC_LABELS) {
        const result = of(ofBank('mid'), unknown, label, { mode, unknownName: 'Frost nagua' });
        expect(result.notes[0], `${label}, ${mode}`).toEqual(reason('SLAYER_UNKNOWN_TASK', { name: 'Frost nagua' }));
        // Not also that the wiki has no table for it: of a name it does not know, the app cannot say.
        expect(codes(result.notes), `${label}, ${mode}`).not.toContain('VARIANT_GENERIC');
        expect(JSON.stringify(result.notes), `${label}, ${mode}`).not.toContain('Unknown task');
      }
    }
    const melee = of(ofBank('mid'), unknown, 'Melee', { unknownName: 'Frost nagua' });
    expect(sentences([melee.notes[0]])).toEqual(["GearScape has no data for the task “Frost nagua”. This is the wiki's general Slayer setup."]);
    expect(melee.notes[0]).toMatchObject({ severity: 'warn', provenance: 'RULE' });
    // The account is on that task, whatever it is called: the task-only items of the general tables are worn.
    expect(melee.notes).toContainEqual(reason('ON_TASK', { task: 'Frost nagua' }));
    expect(melee.slots.head.pick).toMatchObject({ ownedId: SLAYER_HELMET_I });
    // Nothing is known of its monsters, and nothing is asked of it.
    expect(codes(melee.notes)).not.toContain('TASK_ATTRIBUTE');
    expect(melee.required).toEqual([]);
    // From the bank GearScape packs the trip where the list would stand (trip.js).
    expect(melee.checklist).toBeNull();
    expect(melee.inventories.map((each) => each.label)).toEqual(['Packed by GearScape']);

    // Asked for without a task there is no name to say it with: neither sentence stands.
    const nameless = of(ofBank('mid'), unknown, 'Melee', { onTask: false });
    expect(codes(nameless.notes)).not.toContain('SLAYER_UNKNOWN_TASK');
    expect(codes(nameless.notes)).not.toContain('VARIANT_GENERIC');
  });

  it('buildSetup: Blue Dragons says that every monster on the task is a dragon; Lizards says nothing about its monsters', () => {
    const dragons = task('Blue Dragons');
    const attribute = reason('TASK_ATTRIBUTE', { attr: 'a dragon' });

    for (const mode of ['bank', 'recommended']) {
      const result = of(ofBank('mid'), dragons, 'Melee', { mode });
      expect(result.notes[1], mode).toEqual(attribute);
      expect(codes(of(ofBank('mid'), task('Lizards'), 'Melee', { mode }).notes), mode).not.toContain('TASK_ATTRIBUTE');
    }
    expect(sentences([attribute])).toEqual(['Every monster on this task is a dragon.']);
    expect(attribute).toMatchObject({ provenance: 'WIKI', severity: 'info' });
    // Each attribute in the words of its sentence.
    const attributeOf = (category, label = 'Melee') => sentences(of(ofBank('mid'), task(category), label).notes.filter((entry) => entry.code === 'TASK_ATTRIBUTE'));
    expect(attributeOf('Greater Demons')).toEqual(['Every monster on this task is a demon.']);
    expect(attributeOf('Ghosts')).toEqual(['Every monster on this task is undead.']);
    // It is said of a task with tables of its own as of one with the general ones; the trolls
    // share no such attribute.
    expect(task('Trolls').slayer.tier).toBe('T1');
    expect(attributeOf('Trolls', 'Melee (Mountain trolls)')).toEqual([]);

    // One row whose attributes are not known: it may be no dragon, and unknown is not yes.
    const oneUnknown = monsterRows().map((row, at, rows) => (rows.findIndex((each) => each.page === 'Blue dragon') === at ? { ...row, attributes: null } : row));
    expect(codes(of(ofBank('mid'), dragons, 'Melee', { more: { monsters: oneUnknown } }).notes)).not.toContain('TASK_ATTRIBUTE');
    // One row that is known to be none.
    const oneOther = monsterRows().map((row, at, rows) => (rows.findIndex((each) => each.page === 'Blue dragon') === at ? { ...row, attributes: ['fiery'] } : row));
    expect(codes(of(ofBank('mid'), dragons, 'Melee', { more: { monsters: oneOther } }).notes)).not.toContain('TASK_ATTRIBUTE');
    // Without monster data nothing is said.
    expect(codes(of(ofBank('mid'), dragons, 'Melee', { more: { monsters: [] } }).notes)).not.toContain('TASK_ATTRIBUTE');

    // It is said of a task, not of a boss: Vorkath's rows are dragons too, and its page is about Vorkath.
    const vorkath = slayerBoss('vorkath').activity;
    expect(contextFor(ofBank('mid')).monstersOf(vorkath).every((row) => row.attributes.includes('dragon'))).toBe(true);
    expect(codes(of(ofBank('mid'), vorkath, 'Ranged').notes)).not.toContain('TASK_ATTRIBUTE');
  });

  it('buildSetup: the notes stand in the order of the contract', () => {
    // Lava dragons from Krystilia, on the table that asks for the Ancient Magicks. The early
    // bank holds a shield against dragonfire and no potion.
    const lava = task('Lava Dragons');
    const dragonfire = reason('REQUIRED_NOTE', { against: 'dragonfire', anyOf: DRAGONFIRE_WAYS, strength: 'recommended', conditional: false, ...POTIONS });
    const barrage = reason('VARIANT_REQUIRES', { requirement: 'Desert Treasure I', status: 'unknown' }, 'https://oldschool.runescape.wiki/w/Desert_Treasure_I');

    // Recommended picks nothing, so what the row asks for is a note.
    const wiki = of(ofBank('early'), lava, 'Magic (Barrage)', { mode: 'recommended', master: 'Krystilia' });
    expect(wiki.notes).toEqual([
      reason('VARIANT_GENERIC', { task: 'Lava Dragons' }),
      reason('WILDERNESS_TASK', { master: 'Krystilia' }),
      reason('TASK_ATTRIBUTE', { attr: 'a dragon' }),
      dragonfire,
      barrage,
      reason('ON_TASK', { task: 'Lava Dragons', mode: 'recommended' }),
      reason('BANK_AGE', { source: 'exporter', at: SYNCED_AT }),
    ]);
    expect(sentences(wiki.notes.slice(0, 4))).toEqual([
      NO_TABLE('Lava Dragons'),
      'Krystilia assigned this task, so it must be done in the Wilderness.',
      'Every monster on this task is a dragon.',
      `Recommended against dragonfire: one of ${DRAGONFIRE_WAYS.join(', ')}, or dragonfire immunity (an antifire potion only together with one of these shields).`,
    ]);
    expect(wiki.notes[1]).toMatchObject({ severity: 'warn', provenance: 'ACCOUNT' });

    // In bank mode the shield slot says what the row asks for; the others keep their places.
    const worn = of(ofBank('early'), lava, 'Magic (Barrage)', { master: 'Krystilia' });
    expect(worn.slots.shield.reason).toEqual(reason('REQUIRED', { against: 'dragonfire', strength: 'recommended' }));
    expect(worn.notes).toEqual([
      reason('VARIANT_GENERIC', { task: 'Lava Dragons' }),
      reason('WILDERNESS_TASK', { master: 'Krystilia' }),
      reason('TASK_ATTRIBUTE', { attr: 'a dragon' }),
      barrage,
      reason('ON_TASK', { task: 'Lava Dragons' }),
      reason('WEAR_NOT_CHECKED'),
      reason('BANK_AGE', { source: 'exporter', at: SYNCED_AT }),
    ]);
    // A row that waits for its monster is a note in bank mode too, behind what the task says.
    const gryphons = of(ofBank('late'), task('Gryphons'), 'Melee');
    expect(codes(gryphons.notes).slice(0, 3)).toEqual(['VARIANT_GENERIC', 'REQUIRED_NOTE', 'ON_TASK']);
    // Another master's task is no Wilderness task, and no master is known from the RuneLite config.
    for (const master of ['Duradel', 'Konar quo Maten', null]) {
      expect(codes(of(ofBank('early'), lava, 'Melee', { master }).notes), String(master)).not.toContain('WILDERNESS_TASK');
    }
    // With an unknown bank the order is the same, and the bank is the blocker.
    const unknown = of(accountWith({}), lava, 'Magic (Barrage)', { master: 'Krystilia' });
    expect(codes(unknown.notes)).toEqual(['VARIANT_GENERIC', 'WILDERNESS_TASK', 'TASK_ATTRIBUTE', 'REQUIRED_NOTE', 'VARIANT_REQUIRES', 'ON_TASK']);
    expect(codes(unknown.blockers)).toEqual(['BANK_UNKNOWN']);
  });

  it('buildSetup: the setup of a dragon task never warns of a shield it left in the bank', () => {
    const shields = requiredIndex().rows.find((row) => row.id === 28).ways[0].anyOf.flatMap((entry) => entry.ids);
    expect(shields).toContain(ANTI_DRAGON_SHIELD);
    const accounts = {
      early: ofBank('early'),
      mid: ofBank('mid'),
      late: ofBank('late'),
      edge: ofBank('edge'),
      'potion alone': accountWith({ bank: [{ id: EXTENDED_ANTIFIRE_4, qty: 4 }, { id: ABYSSAL_WHIP, qty: 1 }] }),
      'potion and shield': accountWith({ bank: [{ id: EXTENDED_ANTIFIRE_4, qty: 4 }, { id: ANTI_DRAGON_SHIELD, qty: 1 }, { id: TOXIC_BLOWPIPE, qty: 1 }] }),
      // Marked "I can't use this", the shield is not worn, and the warning is true of the setup.
      'potion and a marked shield': accountWith({ bank: [{ id: EXTENDED_ANTIFIRE_4, qty: 4 }, { id: ANTI_DRAGON_SHIELD, qty: 1 }], manual: { unusable: [ANTI_DRAGON_SHIELD] } }),
    };
    const vorkath = slayerBoss('vorkath').activity;
    const tables = [...task('Blue Dragons').variants.map((variant) => [task('Blue Dragons'), variant.label]), [vorkath, 'Ranged'], [vorkath, 'Melee']];
    expect(tables).toHaveLength(7);

    const warned = [];
    for (const [name, account] of Object.entries(accounts)) {
      const holdsShield = contextFor(account).ownership.total(shields) > 0;
      for (const [anActivity, label] of tables) {
        for (const mode of ['bank', 'recommended']) {
          const result = of(account, anActivity, label, { mode });
          const warns = result.required.some((line) => line.reasons.some((each) => each.code === 'INV_NEEDS_SHIELD'));
          const where = `${name}, ${anActivity.id}, ${label}, ${mode}`;
          if (!warns) continue;
          warned.push(name);
          // No shield of the row is worn next to the warning, and none lies unused in the bank
          // unless the account said it cannot use it.
          if (mode === 'bank') expect(shields, where).not.toContain(result.slots.shield.pick?.ownedId);
          expect(holdsShield && name !== 'potion and a marked shield', where).toBe(false);
        }
      }
    }
    // Only the two accounts with a potion and no shield they can use are warned, on every table and in both modes.
    expect([...new Set(warned)]).toEqual(['potion alone', 'potion and a marked shield']);
    expect(warned).toHaveLength(2 * 7 * 2);
    // With the shield at hand it is worn, and the potion goes with it without a word of warning.
    const shielded = of(accounts['potion and shield'], task('Blue Dragons'), 'Ranged');
    expect(shielded.slots.shield.pick).toMatchObject({ ownedId: ANTI_DRAGON_SHIELD });
    expect(shielded.required.map((line) => [line.ref.wikiName, codes(line.reasons)])).toEqual([['Extended antifire', ['REQUIRED_NOTE']]]);
  });

  it('buildSetup: the lines of what to bring stand in the setup in both modes, and say the same', () => {
    const rockslugs = task('Rockslugs');
    const bankMode = of(ofBank('early'), rockslugs, 'Melee');
    const wiki = of(ofBank('early'), rockslugs, 'Melee', { mode: 'recommended' });

    expect(bankMode.required).toHaveLength(1);
    expect(bankMode.required[0]).toMatchObject({ rowId: 20, ref: { wikiName: 'Bag of salt' }, have: 60, status: 'owned', reasons: [reason('INV_REQUIRED', { against: 'Rockslugs' })] });
    expect(wiki.required).toEqual(bankMode.required);
    // Also above a table that has a wiki inventory of its own (plan D14).
    const wilderness = of(ofBank('early'), rockslugs, WILDERNESS);
    expect(wilderness.inventories).toHaveLength(1);
    expect(wilderness.required).toEqual(bankMode.required);
    // Not found: the line, and the row among the blockers; this task makes none of its own.
    for (const mode of ['bank', 'recommended']) {
      const missing = of(ofBank('mid'), rockslugs, 'Melee', { mode });
      expect(missing.required[0], mode).toMatchObject({ status: 'missing', have: 0 });
      expect(sentences(missing.blockers), mode).toEqual(['Needed against Rockslugs: Bag of salt. It was not found in your synced bank.']);
    }
    // A setup that asks for nothing to carry has no line.
    expect(of(ofBank('mid'), task('Banshees'), 'Melee').required).toEqual([]);
    expect(setupFor('Zulrah/Strategies', 'Magic', 'mid').required).toEqual([]);
    // The potion against dragonfire carries the note of its row, which then stands nowhere else.
    for (const mode of ['bank', 'recommended']) {
      const dragons = of(ofBank('late'), task('Blue Dragons'), 'Melee', { mode });
      expect(dragons.required.map((line) => [line.ref.wikiName, codes(line.reasons)]), mode).toEqual([['Extended super antifire', ['REQUIRED_NOTE']]]);
      expect(codes(dragons.notes), mode).not.toContain('REQUIRED_NOTE');
    }
  });

  it('summariseVariants: reads from the labels what the task says about a table', () => {
    const dragons = task('Blue Dragons');
    const flags = (summaries) => summaries.map((summary) => [summary.label, summary.forced, summary.avoid, summary.preferred]);
    const none = (label) => [label, false, false, false];

    // Off a Wilderness task the general Wilderness table is avoided.
    const plain = strip(ofBank('mid'), dragons);
    expect(plain.summaries.map((summary) => summary.source)).toEqual(Array(5).fill('wikiGeneric'));
    expect(flags(plain.summaries)).toEqual([...GENERIC_LABELS.slice(0, 4).map(none), [WILDERNESS, false, true, false]]);
    // Also for a setup that is asked for without a task.
    const offTask = summariseVariants(contextFor(ofBank('mid')), callFor(dragons, null));
    expect(flags(offTask).at(-1)).toEqual([WILDERNESS, false, true, false]);
    // On Krystilia's task it is forced, and preferred as every table for the Wilderness is.
    const krystilia = strip(ofBank('mid'), dragons, { master: 'Krystilia' });
    expect(flags(krystilia.summaries)).toEqual([...GENERIC_LABELS.slice(0, 4).map(none), [WILDERNESS, true, false, true]]);

    // A table of the wiki's own that names the Wilderness is written for a fight there: it is
    // never avoided, and on a Wilderness task it is preferred, not forced.
    const tables = { Melee: { weapon: ['Abyssal whip'] }, 'Ranged (Wilderness)': { weapon: ['Rune crossbow'] }, 'Melee (Catacombs)': { weapon: ['Abyssal whip'] }, 'Ranged (Wars)': { weapon: ['Rune crossbow'] } };
    const own = buildActivity({
      id: 'slayer:hellhounds',
      kind: 'slayerTask',
      title: 'Hellhounds',
      pages: [{ page: pageOf(tables), role: 'taskPage' }],
      monsters: [],
      categories: ['Hellhounds'],
      slayer: { category: 'Hellhounds', taskNames: [], tier: 'T1', ownTable: false },
    }, activityEnv());
    const labels = Object.keys(tables);
    const flagsFor = (options) => flags(summariseVariants(contextFor(ofBank('mid')), taskCall(own, null, options)));
    expect(summariseVariants(contextFor(ofBank('mid')), taskCall(own, null)).map((summary) => summary.source)).toEqual(Array(4).fill('wiki'));
    expect(flagsFor({})).toEqual(labels.map(none));
    expect(flagsFor({ master: 'Krystilia' })).toEqual([none('Melee'), ['Ranged (Wilderness)', false, false, true], none('Melee (Catacombs)'), none('Ranged (Wars)')]);

    // A table whose label holds a word of five or more letters of the task's location is
    // preferred: a whole word, in any case.
    expect(flagsFor({ location: 'Catacombs of Kourend' })).toEqual([none('Melee'), none('Ranged (Wilderness)'), ['Melee (Catacombs)', false, false, true], none('Ranged (Wars)')]);
    expect(flagsFor({ location: 'the CATACOMBS' })[2]).toEqual(['Melee (Catacombs)', false, false, true]);
    expect(flagsFor({ location: 'Catacomb' })).toEqual(labels.map(none));
    // "Wars" has four letters, and "of" two: neither names a table.
    expect(flagsFor({ location: 'God Wars Dungeon' })).toEqual(labels.map(none));
    expect(flagsFor({ location: 'Isle of Wars' })).toEqual(labels.map(none));
    // No location, and one that is no text.
    for (const location of [null, '', 42]) expect(flagsFor({ location }), String(location)).toEqual(labels.map(none));

    // A table for the Wilderness is preferred for the Wilderness alone. The wiki's page for
    // Abyssal demons has a "Wilderness slayer cave" table next to its tables for the Catacombs,
    // and the "Slayer" of the Slayer Tower is no reason to open it.
    const abyssal = buildActivity({
      id: 'slayer:abyssal demons',
      kind: 'slayerTask',
      title: 'Abyssal Demons',
      pages: [{
        page: pageOf({ Melee: { weapon: ['Abyssal whip'] }, 'Catacombs magic': { weapon: ['Kodai wand'] }, 'Wilderness slayer cave': { weapon: ['Abyssal whip'] }, 'Slayer Tower': { weapon: ['Abyssal whip'] } }),
        role: 'taskPage',
      }],
      monsters: [],
      categories: ['Abyssal Demons'],
      slayer: { category: 'Abyssal Demons', taskNames: [], tier: 'T1', ownTable: false },
    }, activityEnv());
    const summariesFor = (options) => summariseVariants(contextFor(ofBank('mid')), taskCall(abyssal, null, options));
    const preferredFor = (options) => summariesFor(options).filter((summary) => summary.preferred).map((summary) => summary.label);
    expect(preferredFor({ location: 'Slayer Tower' })).toEqual(['Slayer Tower']);
    expect(preferredFor({ location: 'Stronghold Slayer Dungeon' })).toEqual(['Slayer Tower']);
    expect(preferredFor({ location: 'Catacombs of Kourend' })).toEqual(['Catacombs magic']);
    expect(preferredFor({})).toEqual([]);
    // On a task that must be done there, and for a location that names it.
    expect(preferredFor({ master: 'Krystilia' })).toEqual(['Wilderness slayer cave']);
    expect(preferredFor({ location: 'Wilderness Slayer Cave' })).toEqual(['Wilderness slayer cave', 'Slayer Tower']);
    // It is the wiki's own table for the task: never forced, and never avoided.
    for (const options of [{}, { master: 'Krystilia' }, { location: 'Slayer Tower' }]) {
      expect(summariesFor(options).some((summary) => summary.forced || summary.avoid)).toBe(false);
    }
  });

  it('buildSetup: WILDERNESS_TASK and the Wilderness table\'s flags follow the task, not the boss\'s zone', () => {
    // A boss in the Wilderness whose page holds the general Wilderness table, written for the
    // test so that the flags of that table can be read at a boss.
    const boss = buildActivity({
      id: 'boss:synthetic',
      kind: 'boss',
      title: 'Synthetic',
      pages: [{ page: slayerParsedPage('Slayer training'), role: 'generic' }],
      monsters: [],
      slayer: null,
      wilderness: { zone: 'in', minLevel: 35, maxLevel: 40, source: 'https://oldschool.runescape.wiki/w/Wilderness#Bosses' },
    }, activityEnv());
    const callWith = (master) => callFor(boss, null, {
      onTask: true,
      taskName: 'Synthetic',
      task: { name: 'Synthetic', tier: 'T1', master, location: null, unknownName: null },
      wildernessTask: master === 'Krystilia',
    });
    const ctx = contextFor(ofBank('mid'));
    const flagsOf = (call) => summariseVariants(ctx, call).find((summary) => summary.label === WILDERNESS);
    const notesOf = (call) => buildSetup(ctx, { ...call, variant: variantNamed(boss, WILDERNESS) }, 'bank').notes;

    // Duradel's task for a boss in the Wilderness: the fight is there, the task does not ask it.
    const duradel = callWith('Duradel');
    expect(duradel).toMatchObject({ zone: 'in', wilderness: true, wildernessTask: false });
    expect(flagsOf(duradel)).toMatchObject({ forced: false, avoid: true, preferred: false });
    expect(codes(notesOf(duradel))).not.toContain('WILDERNESS_TASK');
    // No task at all.
    const none = callFor(boss, null);
    expect(none).toMatchObject({ zone: 'in', wilderness: true, wildernessTask: false });
    expect(flagsOf(none)).toMatchObject({ forced: false, avoid: true, preferred: false });
    expect(codes(notesOf(none))).not.toContain('WILDERNESS_TASK');
    // Krystilia's task: the task asks it, and says so.
    const krystilia = callWith('Krystilia');
    expect(krystilia).toMatchObject({ zone: 'in', wilderness: true, wildernessTask: true });
    expect(flagsOf(krystilia)).toMatchObject({ forced: true, avoid: false, preferred: true });
    expect(notesOf(krystilia)).toContainEqual(reason('WILDERNESS_TASK', { master: 'Krystilia' }));
    // The task is read where it is given, whatever the zone says: a task of hers on a boss far from the Wilderness.
    const far = { ...krystilia, zone: 'task' };
    expect(flagsOf(far)).toMatchObject({ forced: true, avoid: false });
    expect(codes(notesOf({ ...duradel, zone: null, wilderness: false }))).not.toContain('WILDERNESS_TASK');
  });

  it('buildSetup: WILDERNESS_TASK of the form location on a task without a master', () => {
    // The ruling on Q1 (the stage 3b part 1 plan, D3): a task whose location names the Wilderness is
    // a Wilderness task, and the RuneLite config stores the location and no master. The note says
    // where, and names no master.
    const dragons = task('Lava Dragons');
    const ctx = contextFor(ofBank('mid'));
    const notesFor = (options) => {
      const call = taskCall(dragons, null, options);
      return buildSetup(ctx, { ...call, variant: variantNamed(dragons, WILDERNESS) }, 'bank').notes;
    };
    const there = notesFor({ location: 'Wilderness' });
    expect(there.filter((entry) => entry.code === 'WILDERNESS_TASK')).toEqual([reason('WILDERNESS_TASK', { location: 'Wilderness' })]);
    expect(sentences(there.filter((entry) => entry.code === 'WILDERNESS_TASK'))).toEqual(['This task is for Wilderness, so it must be done in the Wilderness.']);
    expect(JSON.stringify(there)).not.toContain('Krystilia');
    // Hers says she assigned it, with or without a location; a place that names no Wilderness says nothing.
    for (const location of [null, 'Wilderness']) {
      expect(notesFor({ master: 'Krystilia', location }).filter((entry) => entry.code === 'WILDERNESS_TASK'), String(location)).toEqual([reason('WILDERNESS_TASK', { master: 'Krystilia' })]);
    }
    expect(codes(notesFor({ location: 'Taverley Dungeon' }))).not.toContain('WILDERNESS_TASK');
    expect(codes(notesFor({ master: 'Duradel', location: 'Taverley Dungeon' }))).not.toContain('WILDERNESS_TASK');
  });

  it('orderVariants: Krystilia\'s task opens on "Ranged (Wilderness Slayer)" and the setup says why', () => {
    const dragons = task('Lava Dragons');
    // Any other master, and dragons that live elsewhere too: the table the bank fits best, and the Wilderness
    // table is not it. She alone assigns Lava dragons (onlyWilderness.test.js).
    const plain = strip(ofBank('mid'), task('Blue Dragons'), { master: 'Duradel' });
    expect(plain.variant.label).not.toBe(WILDERNESS);
    expect(plain.result.variantReason).toMatchObject({ code: 'VARIANT_DEFAULT' });
    expect(codes(plain.result.notes)).not.toContain('WILDERNESS_TASK');

    for (const bankName of ['early', 'mid', 'late', 'edge']) {
      const forced = strip(ofBank(bankName), dragons, { master: 'Krystilia' });
      expect(forced.shown, bankName).toEqual({ variantId: 'Slayer training#g4', by: 'default' });
      expect(forced.variant.label, bankName).toBe(WILDERNESS);
      expect(forced.byLabel[WILDERNESS], bankName).toMatchObject({ forced: true, isDefault: true });
      expect(forced.summaries.filter((summary) => summary.isDefault), bankName).toHaveLength(1);
      // It is first for the task, not for the bank: nothing says that it fits the bank best.
      expect(forced.result.variantReason, bankName).toBeNull();
      expect(codes(forced.result.notes), bankName).toContain('WILDERNESS_TASK');
    }
    const forced = strip(ofBank('mid'), dragons, { master: 'Krystilia' });
    expect(sentences(forced.result.notes.filter((entry) => entry.code === 'WILDERNESS_TASK'))).toEqual(['Krystilia assigned this task, so it must be done in the Wilderness.']);
    // The wiki's own inventory for the Wilderness comes with the table.
    expect(forced.result.inventories).toHaveLength(1);
    expect(forced.result.checklist).toBeNull();
    // With an unknown bank too.
    expect(strip(accountWith({}), dragons, { master: 'Krystilia' }).variant.label).toBe(WILDERNESS);
    // The choice of the account still wins, and is what the setup says.
    const chose = ofBank('mid', { manual: { variantChoice: { [dragons.id]: 'Slayer training#g0' } } });
    const chosen = strip(chose, dragons, { master: 'Krystilia' });
    expect(chosen.shown).toEqual({ variantId: 'Slayer training#g0', by: 'user' });
    expect(chosen.result.variantReason).toEqual(reason('VARIANT_USER'));
  });

  it('orderVariants: the general Wilderness table is never first off a Wilderness task, whatever the bank holds', () => {
    const dragons = task('Blue Dragons');
    const wilderness = variantNamed(dragons, WILDERNESS);
    // A bank made of the first item of every list of that table: nothing fits it better.
    const firstOf = (cells) => cells[0].parts[0].tiers[0].alts[0].ref.itemIds[0];
    const fitted = accountWith({ bank: Object.values(wilderness.gear.slots).map((cells) => ({ id: firstOf(cells), qty: 1 })) });

    const plain = strip(fitted, dragons);
    const best = plain.byLabel[WILDERNESS];
    expect(best).toMatchObject({ avoid: true, forced: false, isDefault: false, coverage: 1, filled: 10, listed: 10, weapon: { name: 'Webweaver bow', wikiRow: 1 } });
    for (const summary of plain.summaries) if (summary !== best) expect(summary.coverage, summary.label).toBeLessThan(1);
    expect(plain.variant.label).not.toBe(WILDERNESS);
    // The boss list would judge gear by the same order.
    expect(readinessVariantId(plain.summaries)).toBe(plain.variant.id);
    expect(orderVariants(plain.summaries).at(-1)).toBe(best);

    // From Krystilia it is the first, and here it is also the table the bank fits best: said so.
    const forced = strip(fitted, dragons, { master: 'Krystilia' });
    expect(forced.variant.label).toBe(WILDERNESS);
    expect(forced.result.variantReason).toEqual(reason('VARIANT_DEFAULT', { filled: 10, listed: 10 }));
  });

  it('buildSetup: a table named after the place of the task opens first, and is not said to fit the bank best', () => {
    // Two tables the bank fills alike; the wiki writes "Melee" first.
    const lists = { weapon: ['Abyssal whip'], head: ['Helm of Neitiznot'], body: ['Fighter torso'], legs: ['Dragon platelegs'], hands: ['Barrows gloves'], feet: ['Dragon boots'] };
    const own = buildActivity({
      id: 'slayer:hellhounds',
      kind: 'slayerTask',
      title: 'Hellhounds',
      pages: [{ page: pageOf({ Melee: lists, 'Melee (Catacombs)': lists }), role: 'taskPage' }],
      monsters: [],
      categories: ['Hellhounds'],
      slayer: { category: 'Hellhounds', taskNames: [], tier: 'T1', ownTable: false },
    }, activityEnv());
    const account = holding([ABYSSAL_WHIP, HELM_OF_NEITIZNOT]);

    const anywhere = strip(account, own);
    expect(anywhere.variant.label).toBe('Melee');
    expect(anywhere.result.variantReason).toEqual(reason('VARIANT_DEFAULT', { filled: 2, listed: 6 }));

    const catacombs = strip(account, own, { location: 'Catacombs of Kourend' });
    expect(catacombs.byLabel['Melee (Catacombs)']).toMatchObject({ preferred: true, isDefault: true, filled: 2 });
    expect(catacombs.variant.label).toBe('Melee (Catacombs)');
    // It leads for the place. "Shown first because it fits your synced bank best" would be false.
    expect(catacombs.result.variantReason).toBeNull();
    // The table that is no longer first is not called the default either.
    const ctx = contextFor(account);
    const call = { ...taskCall(own, own.variants[0], { location: 'Catacombs of Kourend' }), summaries: catacombs.summaries };
    expect(buildSetup(ctx, call, 'bank').variantReason).toBeNull();
    // Another place changes nothing.
    expect(strip(account, own, { location: 'Stronghold Slayer Dungeon' }).variant.label).toBe('Melee');
  });
});

// A set tab (the set alternative plan, 5.4 and 5.7, task 7): a table built with a complete set it
// names forced on, and the notes that speak of the tabs a call offers. The tabs are worked out by
// setTabsOf(), as the engines will hand them in (call.tabs); buildSetup never asks for them.
describe('buildSetup: set tabs', () => {
  const VOID_KNIGHT = 'https://oldschool.runescape.wiki/w/Void_Knight_equipment';
  const ELITE_VOID_KNIGHT = 'https://oldschool.runescape.wiki/w/Elite_Void_Knight_equipment';
  const CRYSTAL = 'https://oldschool.runescape.wiki/w/Crystal_equipment';
  const vorkath = () => activity('Vorkath/Strategies');
  const zulrah = () => activity('Zulrah/Strategies');
  const cox = () => activity('Chambers of Xeric/Strategies');
  const notesOf = (result, code) => result.notes.filter((entry) => entry.code === code);

  // The tabs of a call, and a build of one of its setups, held to checkSetup(). given: false builds
  // without call.tabs.
  function tabsOf(anActivity, account, task = { onTask: false }) {
    const ctx = contextFor(account);
    const call = callFor(anActivity, null, task);
    const summaries = summariseVariants(ctx, call);
    const tabs = setTabsOf(ctx, call, summaries, createRoleBook(ctx, call));
    const build = (variant, { tab = null, mode = 'bank', given = true } = {}) => {
      const each = { ...call, variant, summaries, ...(given ? { tabs } : {}), ...(tab === null ? {} : { tab }) };
      const result = buildSetup(ctx, each, mode);
      expect(checkSetup(result, ctx, each), `${variant.label} ${tab?.id ?? ''} ${mode}`).toEqual([]);
      return result;
    };
    return { tabs, build, tab: (id) => tabs.find((each) => each.id === id) };
  }
  const idOf = (anActivity, label, setId) => tabId({ kind: 'set', setId, baseId: variantNamed(anActivity, label).id });

  it('buildSetup: every tab carries SET_NO_COMPARE and SET_EFFECT with its page', () => {
    const { tabs, build } = tabsOf(vorkath(), ofBank('late'));
    const ranged = variantNamed(vorkath(), 'Ranged');
    // Void and crystal on Ranged (setTabs.test.js works them out).
    expect(tabs.map((tab) => tab.id)).toEqual([idOf(vorkath(), 'Ranged', 'void'), idOf(vorkath(), 'Ranged', 'crystal')]);
    // The late bank holds both Elite pieces, so the Void tab also says what the wiki says they add.
    const effects = {
      void: [
        reason('SET_EFFECT', { set: 'Void Knight', effect: '+10% to ranged damage and accuracy.' }, VOID_KNIGHT),
        reason('SET_EFFECT', { set: 'Elite Void Knight', effect: 'An additional damage boost of 2.5% to the Ranged set.' }, ELITE_VOID_KNIGHT),
      ],
      crystal: [reason('SET_EFFECT', {
        set: 'crystal armour',
        effect: 'Each crystal armour piece has a bonus effect when equipped to give a damage and accuracy increase to the crystal bow and bow of Faerdhinen, adding up to a total 15% damage and 30% accuracy bonus when the full set is equipped.',
      }, CRYSTAL)],
    };
    for (const tab of tabs) {
      const result = build(ranged, { tab });
      const set = tab.setId === 'void' ? 'Void Knight' : 'crystal armour';
      expect(result.variantId).toBe(tab.id);
      expect(result.tab).toEqual({ kind: 'set', setId: tab.setId, baseId: ranged.id, label: tab.label, set });
      // A tab is never the default.
      expect(result.variantReason).toBeNull();
      // Right after the notes of the rows of required items, in the order of 5.4.
      const at = result.notes.findIndex((entry) => entry.code === 'SET_TAB');
      expect(result.notes.slice(0, at).every((entry) => entry.code === 'REQUIRED_NOTE'), tab.id).toBe(true);
      expect(result.notes.slice(at, at + 2 + effects[tab.setId].length)).toEqual([
        reason('SET_TAB', { set, base: 'Ranged' }),
        reason('SET_NO_COMPARE', { set }),
        ...effects[tab.setId],
      ]);
      expect(codes(result.notes)).not.toContain('SET_CHARGE_FIRST');
      expect(codes(result.notes)).not.toContain('SET_TASK_HELM');
      expect(codes(result.notes)).not.toContain('SET_OFFERED');
      // The base's inventories, and every piece worn with SET_PIECE.
      expect(result.inventories).toHaveLength(ranged.inventories.length);
      expect(result.slots.body.reason).toEqual(reason('SET_PIECE', { set }));
    }
    expect(build(ranged, { tab: tabs[0] }).slots.body.pick.name).toBe('Elite void top');
    expect(build(ranged, { tab: tabs[1] }).slots.weapon.pick.name).toBe('Bow of Faerdhinen');
    // In Recommended mode the base is shown as the wiki wrote it, whatever the tab.
    const wiki = build(ranged, { tab: tabs[0], mode: 'recommended' });
    expect(wiki.variantId).toBe(ranged.id);
    expect(wiki).not.toHaveProperty('tab');
    expect(codes(wiki.notes)).not.toContain('SET_TAB');
  });

  it('buildSetup: variantReasonOf gives VARIANT_USER to a chosen tab, never VARIANT_DEFAULT to a tab, and VARIANT_DEFAULT to the table a stale stored tab fell back to', () => {
    // With the late bank Melee opens first, and Ranged has the two tabs of the test above.
    const ranged = variantNamed(vorkath(), 'Ranged');
    const melee = variantNamed(vorkath(), 'Melee');
    const voidTab = idOf(vorkath(), 'Ranged', 'void');
    const storing = (bankName, variantId) => ofBank(bankName, { manual: { variantChoice: { 'boss:vorkath': variantId } } });

    // The tab the account chose is the setup shown first: the user's. Its base and the default are not.
    const chosen = tabsOf(vorkath(), storing('late', voidTab));
    expect(chosen.build(ranged, { tab: chosen.tab(voidTab) }).variantReason).toEqual(reason('VARIANT_USER'));
    expect(chosen.build(ranged).variantReason).toBeNull();
    expect(chosen.build(melee).variantReason).toBeNull();
    expect(chosen.build(ranged, { tab: chosen.tab(idOf(vorkath(), 'Ranged', 'crystal')) }).variantReason).toBeNull();
    // Without the tabs of the call the stored tab is no choice: the tab says nothing, Melee is the default.
    expect(chosen.build(ranged, { tab: chosen.tab(voidTab), given: false }).variantReason).toBeNull();
    expect(chosen.build(melee, { given: false }).variantReason).toMatchObject({ code: 'VARIANT_DEFAULT' });

    // No choice: a tab is never the default.
    const none = tabsOf(vorkath(), ofBank('late'));
    for (const tab of none.tabs) expect(none.build(ranged, { tab }).variantReason, tab.id).toBeNull();
    const melees = none.build(melee).variantReason;
    expect(melees).toMatchObject({ code: 'VARIANT_DEFAULT' });

    // A stored tab no longer offered: Melee's crystal tab, which is not offered, and the void tab
    // with the mid bank, which offers none (Ranged then opens first). The table shown says why.
    expect(tabsOf(vorkath(), storing('late', idOf(vorkath(), 'Melee', 'crystal'))).build(melee).variantReason).toEqual(melees);
    const fallen = tabsOf(vorkath(), storing('mid', voidTab));
    expect(fallen.tabs).toEqual([]);
    expect(fallen.build(ranged).variantReason).toMatchObject({ code: 'VARIANT_DEFAULT' });
    expect(fallen.build(ranged).variantReason).toEqual(tabsOf(vorkath(), ofBank('mid')).build(ranged).variantReason);

    // In Recommended the stored tab opens its base, the user's choice.
    expect(chosen.build(ranged, { mode: 'recommended' }).variantReason).toEqual(reason('VARIANT_USER'));
    expect(chosen.build(melee, { mode: 'recommended' }).variantReason).toBeNull();
  });

  it('buildSetup: the base carries one SET_OFFERED naming its tabs, and none without call.tabs', () => {
    const { build } = tabsOf(vorkath(), ofBank('late'));
    const ranged = variantNamed(vorkath(), 'Ranged');
    const offered = reason('SET_OFFERED', { sets: ['Void Knight', 'crystal armour'], tabs: ['Ranged · Void Knight', 'Ranged · Crystal armour'] });
    expect(notesOf(build(ranged), 'SET_OFFERED')).toEqual([offered]);
    expect(reasonSentence(offered)).toBe('The full Void Knight and crystal armour sets were found in your synced bank, and the wiki lists their pieces for this setup. The setups “Ranged · Void Knight” and “Ranged · Crystal armour” under More setups wear them.');
    // Melee has no tab, and the example none either.
    for (const label of ['Melee', 'Ranged (blowpipe)']) expect(notesOf(build(variantNamed(vorkath(), label)), 'SET_OFFERED'), label).toEqual([]);
    // Without call.tabs nothing speaks of a tab, and Recommended never does.
    expect(notesOf(build(ranged, { given: false }), 'SET_OFFERED')).toEqual([]);
    expect(notesOf(build(ranged, { mode: 'recommended' }), 'SET_OFFERED')).toEqual([]);
  });

  it('buildSetup: SET_TASK_HELM at Zulrah Ranged on a task with the void bank', () => {
    // On a task Zulrah's Ranged default wears the void bank's Slayer helmet (i) (head row 1); the
    // Void tab wears the ranger helm in its place, and the plain top and robe for the Elite ones.
    const ranged = variantNamed(zulrah(), 'Ranged');
    const onTask = tabsOf(zulrah(), ofBank('void'), ON_TASK);
    const tab = onTask.tab(idOf(zulrah(), 'Ranged', 'void'));
    expect(onTask.build(ranged).slots.head.pick.name).toBe('Slayer helmet (i)');
    const result = onTask.build(ranged, { tab });
    expect(result.slots.head.pick.name).toBe('Void ranger helm');
    const helm = reason('SET_TASK_HELM', { set: 'Void Knight', helmet: 'Slayer helmet (i)', task: 'Synthetic boss' });
    expect(notesOf(result, 'SET_TASK_HELM')).toEqual([helm]);
    // Last of the notes of the tab.
    const at = result.notes.findIndex((entry) => entry.code === 'SET_TAB');
    expect(codes(result.notes.slice(at, at + 4))).toEqual(['SET_TAB', 'SET_NO_COMPARE', 'SET_EFFECT', 'SET_TASK_HELM']);
    expect(reasonSentence(helm)).toBe('On a Synthetic boss task the Void Knight set takes the head slot, so this setup leaves out the bonus of the Slayer helmet (i) found in your synced bank.');
    // Off task the default wears no task headgear, and nothing is said.
    const offTask = tabsOf(zulrah(), ofBank('void'));
    expect(notesOf(offTask.build(ranged, { tab: offTask.tab(idOf(zulrah(), 'Ranged', 'void')) }), 'SET_TASK_HELM')).toEqual([]);
  });

  it('buildSetup: no SET_TASK_HELM where the tab wears a Salve amulet, beside which the helmet adds nothing', () => {
    // Vorkath is undead: on a task its Melee default wears the void bank's Slayer helmet (i) and the
    // Salve amulet(ei), the Justiciar tab the faceguard and the same amulet.
    const onTask = tabsOf(vorkath(), ofBank('void'), ON_TASK);
    const melee = variantNamed(vorkath(), 'Melee');
    const tab = onTask.tab(idOf(vorkath(), 'Melee', 'justiciar'));
    expect(onTask.build(melee).slots.head.pick.name).toBe('Slayer helmet (i)');
    const result = onTask.build(melee, { tab });
    expect(result.slots.neck.pick.name).toBe('Salve amulet(ei)');
    expect(notesOf(result, 'SET_TASK_HELM')).toEqual([]);
  });

  it("buildSetup: a tab with the Amulet of the Damned says what the Karil set does, then what it does with the amulet, each with its page", () => {
    const ranged = variantNamed(zulrah(), 'Ranged');
    const { build, tab } = tabsOf(zulrah(), accountWith({ bank: [...bank('sets'), { id: 11212, qty: 500 }, { id: 12851, qty: 1 }] }));
    expect(notesOf(build(ranged, { tab: tab(idOf(zulrah(), 'Ranged', 'karil')) }), 'SET_EFFECT')).toEqual([
      reason('SET_EFFECT', { set: 'Karil', effect: "Tainted Shot: Successful ranged attacks have a 25% chance of lowering the enemy's Agility level by 20%." }, 'https://oldschool.runescape.wiki/w/Barrows_equipment'),
      reason('SET_EFFECT', { set: 'Karil', item: 'Amulet of the Damned', effect: '25% chance of hitting twice with one attack. The second hit will deal half the damage of the first hit.' }, 'https://oldschool.runescape.wiki/w/Amulet_of_the_Damned'),
    ]);
  });

  it('buildSetup: the plain Void pieces say nothing of the Elite ones, and inactive crystal says to charge it first', () => {
    // The void bank holds the plain top and robe alone.
    const ranged = variantNamed(zulrah(), 'Ranged');
    const plain = tabsOf(zulrah(), ofBank('void'));
    expect(notesOf(plain.build(ranged, { tab: plain.tab(idOf(zulrah(), 'Ranged', 'void')) }), 'SET_EFFECT')).toEqual([
      reason('SET_EFFECT', { set: 'Void Knight', effect: '+10% to ranged damage and accuracy.' }, VOID_KNIGHT),
    ]);
    // The sets bank's crystal bow and armour are inactive.
    const sets = tabsOf(vorkath(), ofBank('sets'));
    const result = sets.build(variantNamed(vorkath(), 'Ranged'), { tab: sets.tab(idOf(vorkath(), 'Ranged', 'crystal')) });
    const uncharged = ['head', 'body', 'legs', 'weapon'].filter((slot) => codes(result.slots[slot].warnings).includes('VARIANT_UNCHARGED')).map((slot) => result.slots[slot].pick.name);
    expect(uncharged.length).toBeGreaterThan(0);
    expect(notesOf(result, 'SET_CHARGE_FIRST')).toEqual([reason('SET_CHARGE_FIRST', { set: 'crystal armour', items: uncharged })]);
  });

  it('buildSetup: VOID_NOT_LISTED at CoX with the sets bank', () => {
    // No table of CoX names Void and no loadout wears it; its example grids carry gear its tables
    // name in all three classes; the sets bank holds a complete Void set. The note stands on every
    // setup of the bank mode, the tabs among them (the panel folds it, task 10).
    const { tabs, build } = tabsOf(cox(), ofBank('sets'));
    const said = [reason('VOID_NOT_LISTED', { activity: 'Chambers of Xeric' })];
    for (const variant of cox().variants) expect(notesOf(build(variant), 'VOID_NOT_LISTED'), variant.label).toEqual(said);
    const ranged = variantNamed(cox(), 'Ranged');
    const crystal = tabs.find((tab) => tab.id === idOf(cox(), 'Ranged', 'crystal'));
    expect(notesOf(build(ranged, { tab: crystal }), 'VOID_NOT_LISTED')).toEqual(said);
    // Only with call.tabs, and never in Recommended.
    expect(notesOf(build(ranged, { given: false }), 'VOID_NOT_LISTED')).toEqual([]);
    expect(notesOf(build(ranged, { mode: 'recommended' }), 'VOID_NOT_LISTED')).toEqual([]);
  });

  it('buildSetup: VOID_NOT_LISTED not at Vorkath, whose grids do not switch three styles', () => {
    // Vorkath's Ranged table names Void. Without it no table names Void, the sets bank holds it
    // whole, and still no grid of the page carries gear the tables name in all three classes: the
    // Melee grid and the blowpipe example's carry gear of one class, melee, as the Melee table
    // alone names their gear.
    const page = parsedPage('Vorkath/Strategies');
    const noRanged = activityOf([{ ...page, variants: page.variants.filter((variant) => variant.label !== 'Ranged') }]);
    for (const anActivity of [vorkath(), noRanged]) {
      const { build } = tabsOf(anActivity, ofBank('sets'));
      for (const variant of anActivity.variants) expect(notesOf(build(variant), 'VOID_NOT_LISTED'), variant.label).toEqual([]);
    }
  });

  it('buildSetup: VOID_NOT_LISTED not at Zulrah, whose tables name Void', () => {
    const { build } = tabsOf(zulrah(), ofBank('sets'));
    for (const variant of zulrah().variants) expect(notesOf(build(variant), 'VOID_NOT_LISTED'), variant.label).toEqual([]);
  });

  it('buildSetup: SWITCHES_TAB, SET_NO_COMPARE and one SET_EFFECT per style on the switches tab; SWITCHES_OFFERED on its base and the qualifying tables of the carried classes, only with call.tabs', () => {
    // Zulrah with the late bank offers "Void with switches" on Magic, carrying ranged
    // (setTabs.test.js works it out), with the grid "Zulrah (hybrid)".
    const { tabs, build } = tabsOf(zulrah(), ofBank('late'));
    const magic = variantNamed(zulrah(), 'Magic');
    const switches = tabs.find((tab) => tab.kind === 'switches');
    expect(switches.id).toBe(`switches:void@${magic.id}`);
    const result = build(magic, { tab: switches });
    expect(result.variantId).toBe(switches.id);
    expect(result.variantReason).toBeNull();
    expect(result.slots.head.pick.name).toBe('Void mage helm');
    expect(result.slots.body.reason).toEqual(reason('SET_PIECE', { set: 'Void Knight' }));
    // Right after the notes of the rows of required items, in the order of 5.4.
    const at = result.notes.findIndex((entry) => entry.code === 'SWITCHES_TAB');
    expect(result.notes.slice(0, at).every((entry) => entry.code === 'REQUIRED_NOTE')).toBe(true);
    const tabNote = reason('SWITCHES_TAB', { helm: 'Void mage helm', styles: ['ranged'], grid: 'Zulrah (hybrid)' });
    expect(result.notes.slice(at, at + 6)).toEqual([
      tabNote,
      reason('SET_NO_COMPARE', { set: 'Void Knight' }),
      reason('SET_EFFECT', { set: 'Void Knight', effect: '+45% to magic accuracy.' }, VOID_KNIGHT),
      reason('SET_EFFECT', { set: 'Void Knight', effect: '+10% to ranged damage and accuracy.' }, VOID_KNIGHT),
      reason('SET_EFFECT', { set: 'Elite Void Knight', effect: 'An additional damage boost of 5% to the Magic set.' }, ELITE_VOID_KNIGHT),
      reason('SET_EFFECT', { set: 'Elite Void Knight', effect: 'An additional damage boost of 2.5% to the Ranged set.' }, ELITE_VOID_KNIGHT),
    ]);
    expect(reasonSentence(tabNote)).toBe("This setup wears the Void Knight top, robe and gloves found in your synced bank with the Void mage helm, and carries the switches for ranged of the wiki's inventory “Zulrah (hybrid)” on this page.");
    // Everything fits, and a weapon of the class carried is in the grid (the Toxic blowpipe).
    for (const code of ['SWITCHES_OVERFLOW', 'SWITCH_MISSING', 'SWITCHES_OFFERED', 'SET_OFFERED', 'SET_TAB']) expect(codes(result.notes), code).not.toContain(code);

    // The base and Ranged, a table on which a "Void with switches" of the class carried could be
    // built (it names Void for ranged), say it once; Melee and the examples do not.
    const offered = reason('SWITCHES_OFFERED', { tab: 'Void with switches', styles: ['magic', 'ranged'], grid: 'Zulrah (hybrid)' });
    expect(reasonSentence(offered)).toBe("The full Void Knight set with the helms for magic and ranged was found in your synced bank. The setup “Void with switches” under More setups wears it and carries the switches of the wiki's inventory “Zulrah (hybrid)”.");
    for (const variant of zulrah().variants) {
      const wanted = ['Magic', 'Ranged'].includes(variant.label) ? [offered] : [];
      expect(notesOf(build(variant), 'SWITCHES_OFFERED'), variant.label).toEqual(wanted);
    }
    // Magic has no set tab of its own left, so no SET_OFFERED; Ranged keeps its own.
    expect(notesOf(build(magic), 'SET_OFFERED')).toEqual([]);
    expect(codes(build(variantNamed(zulrah(), 'Ranged')).notes)).toEqual(expect.arrayContaining(['SET_OFFERED', 'SWITCHES_OFFERED']));
    // Only with call.tabs, and never in Recommended, where the tab shows its base as the wiki wrote it.
    expect(notesOf(build(magic, { given: false }), 'SWITCHES_OFFERED')).toEqual([]);
    expect(notesOf(build(magic, { mode: 'recommended' }), 'SWITCHES_OFFERED')).toEqual([]);
    const wiki = build(magic, { tab: switches, mode: 'recommended' });
    expect(wiki.variantId).toBe(magic.id);
    expect(wiki).not.toHaveProperty('tab');
    expect(codes(wiki.notes)).not.toContain('SWITCHES_TAB');
  });

  it('buildSetup: SWITCH_MISSING where a carried class has no weapon in the grid or from its table', () => {
    const VOID_SET = [13072, 13073, 8842, 11663, 11664];
    const TRIDENT_OF_THE_SEAS = 11907;
    const ARMADYL_CROSSBOW = 11785;
    const SHARK = 385;
    const MAGE = { head: ['Ancestral hat / Void mage helm'], body: ['Ancestral robe top / Elite void top'], legs: ['Ancestral robe bottom / Elite void robe'], hands: ['Tormented bracelet / Void knight gloves'], cape: ['Imbued god cape'], feet: ['Eternal boots'] };
    const RANGE = { head: ['Masori mask (f) / Void ranger helm'], body: ['Masori body (f) / Elite void top'], legs: ['Masori chaps (f) / Elite void robe'], hands: ['Zaryte vambraces / Void knight gloves'], cape: ["Ava's assembler"], feet: ['Pegasian boots'] };
    // A hybrid page: Magic and Ranged name Void; the example wears the mage helm and carries the
    // ranger helm, with or without a weapon of its own for ranged.
    const hybrid = (cells) => syntheticLoadouts([
      { label: 'Magic', slots: { ...MAGE, weapon: ['Trident of the seas'] } },
      { label: 'Ranged', slots: { ...RANGE, weapon: ['Armadyl crossbow'] } },
    ], [{ label: 'Hybrid', worn: { head: 'Void mage helm', body: 'Elite void top', legs: 'Elite void robe', hands: 'Void knight gloves', weapon: 'Trident of the seas' }, grid: { label: 'Hybrid', cells } }]);
    const switchesSetup = (anActivity, held) => {
      const { tabs, build } = tabsOf(anActivity, holding(held));
      const tab = tabs.find((each) => each.kind === 'switches');
      return build(anActivity.variants.find((variant) => variant.id === tab.baseId), { tab });
    };
    const missing = reason('SWITCH_MISSING', { style: 'ranged', variant: 'Ranged' });
    expect(reasonSentence(missing)).toBe("No weapon for ranged was found in your synced bank among the wiki's Ranged setup of this page and the inventory it carries, so this setup carries none for ranged.");

    // No ranged weapon in the bank and none in the grid: nothing is added, and the tab says so.
    const none = switchesSetup(hybrid(['Void ranger helm', 'Shark']), [...VOID_SET, TRIDENT_OF_THE_SEAS, SHARK]);
    expect(none.inventories[0].switches).toBe(0);
    expect(notesOf(none, 'SWITCH_MISSING')).toEqual([missing]);
    // The grid's Toxic blowpipe, which no table names, is no weapon switch of a table. Not held, the
    // grid draws no ranged weapon; held, it draws one, and nothing is missing although nothing is
    // added (the Ranged walk's weapon is that blowpipe, which the grid names).
    expect(notesOf(switchesSetup(hybrid(['Void ranger helm', 'Toxic blowpipe']), [...VOID_SET, TRIDENT_OF_THE_SEAS, SHARK]), 'SWITCH_MISSING')).toEqual([missing]);
    const blowpipe = switchesSetup(hybrid(['Void ranger helm', 'Toxic blowpipe']), [...VOID_SET, TRIDENT_OF_THE_SEAS, TOXIC_BLOWPIPE, SHARK]);
    expect(blowpipe.inventories[0].cells[1]).toMatchObject({ status: 'owned', held: 1, switchOf: null });
    expect(blowpipe.inventories[0].switches).toBe(0);
    expect(notesOf(blowpipe, 'SWITCH_MISSING')).toEqual([]);
    // The Ranged table's Armadyl crossbow in the grid, not found, and nothing to stand in for it:
    // the cell is a weapon switch of ranged, so nothing is added, and the grid draws no weapon (its slot
    // holds food).
    const empty = switchesSetup(hybrid(['Void ranger helm', 'Armadyl crossbow']), [...VOID_SET, TRIDENT_OF_THE_SEAS, SHARK]);
    expect(empty.inventories[0].switches).toBe(0);
    expect(empty.inventories[0].cells[1]).toMatchObject({ status: 'spare', chosen: { wikiName: 'Shark' }, standIn: null, coveredBy: null });
    expect(notesOf(empty, 'SWITCH_MISSING')).toEqual([missing]);
    // With the crossbow held it is added, or found in the grid's cell: nothing is missing.
    expect(notesOf(switchesSetup(hybrid(['Void ranger helm', 'Shark']), [...VOID_SET, TRIDENT_OF_THE_SEAS, ARMADYL_CROSSBOW, SHARK]), 'SWITCH_MISSING')).toEqual([]);
    expect(notesOf(switchesSetup(hybrid(['Void ranger helm', 'Armadyl crossbow']), [...VOID_SET, TRIDENT_OF_THE_SEAS, ARMADYL_CROSSBOW, SHARK]), 'SWITCH_MISSING')).toEqual([]);
  });
});
