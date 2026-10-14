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
  readinessVariantId,
  summariseVariants,
} from '../../../src/shared/setup/buildSetup.js';
import { orderVariants } from '../../../src/shared/setup/coverage.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { parsePage } from '../../../src/shared/setup/page.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import {
  FIXTURE_NOW,
  GOLDEN,
  accountWith,
  activity,
  activityEnv,
  bank,
  callFor,
  contextFor,
  pageEntry,
  parsedPage,
  setupFor,
  slayerEntry,
  syntheticActivity,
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
      'activityId', 'variantId', 'mode', 'context', 'variantReason', 'slots', 'special', 'loadouts', 'inventories', 'blockers', 'notes',
    ]);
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
    // Vorkath "Ranged" packs a Zaryte crossbow, which is on the table's special list. The mid
    // bank holds the Toxic blowpipe of that list, and sharks where the wiki says "cheap food".
    const picked = setupFor('Vorkath/Strategies', 'Ranged', 'mid').inventories[0];
    const wiki = setupFor('Vorkath/Strategies', 'Ranged', 'mid', { mode: 'recommended' }).inventories[0];

    expect(picked.cells[4]).toMatchObject({ raw: 'Zaryte crossbow', status: 'substitute', chosen: { wikiName: 'Toxic blowpipe' }, reason: reason('INV_SWITCH') });
    expect(wiki.cells[4]).toMatchObject({ raw: 'Zaryte crossbow', status: 'missing', chosen: null, reason: reason('INV_SWITCH_MISSING', { item: 'Zaryte crossbow' }) });
    expect(picked.cells.filter((cell) => cell.status === 'substitute')).toHaveLength(4);
    expect(wiki.cells.filter((cell) => cell.status === 'substitute')).toHaveLength(0);
    // The found special-attack weapon is a line of its own in bank mode only.
    expect(picked.lines.at(-1)).toMatchObject({ ref: { wikiName: 'Toxic blowpipe' }, status: 'owned', reason: reason('INV_SWITCH') });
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
  const DRAGONFIRE = 'Recommended against dragonfire: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield, dragonfire immunity, an antifire potion.';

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
    expect(wiki.notes[0]).toEqual(reason('REQUIRED_NOTE', { against: 'Banshees', anyOf: ['Slayer helmet (i)', 'Slayer helmet', 'Earmuffs'], strength: 'required', conditional: false }));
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

    // A weapon row and the set row are said the same way, before every other note.
    const turoth = of(ofBank('mid'), task('Turoth'), 'Ranged', { mode: 'recommended' });
    expect(codes(turoth.notes).slice(0, 2)).toEqual(['REQUIRED_NOTE', 'ON_TASK']);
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
    expect(notesAbout(both)).toEqual(['Recommended against Shellbane gryphon: Tortugan shield.']);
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
    const waiting = 'If you fight Dire gryphon or Shellbane gryphon: Tortugan shield is recommended.';

    for (const mode of ['bank', 'recommended']) {
      // Found or not: the row may not count, so nothing is locked and nothing is missing.
      for (const account of [ofBank('late'), holding([TORTUGAN_SHIELD, ABYSSAL_WHIP]), accountWith({})]) {
        const result = of(account, gryphons, 'Melee', { mode });
        expect(notesAbout(result), mode).toEqual([waiting]);
        expect(codes(result.blockers), mode).not.toContain('MISSING_REQUIRED');
      }
      // Picked and not found: the row counts, and is a warning.
      const picked = of(ofBank('late'), gryphons, 'Melee', { mode, monster: 'Shellbane gryphon' });
      expect(sentences(picked.blockers), mode).toEqual(['Recommended against Shellbane gryphon: Tortugan shield. It was not found in your synced bank.']);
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
      'id', 'page', 'kind', 'label', 'tabLabel', 'style', 'special', 'partial', 'requires', 'missingRequired', 'coverage', 'filled', 'listed', 'weapon', 'isDefault',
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
    // 53 gear tables, three banks.
    expect(compared).toBe(159);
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
