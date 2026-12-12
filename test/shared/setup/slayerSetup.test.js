// The setups of whole Slayer tasks (amendment 11.5 with step 3 of 8.3): what a task asks of a
// setup is locked into its slot, leaves only its own weapons in the weapon slot, or stands
// among the blockers. Activities come from the Slayer catalogue over the fixtures and are worn
// from the four fixture banks; a table is written by hand only where no fixture page has the
// case. Every setup built here is also held against checkSetup().
import { describe, expect, it } from 'vitest';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { buildSetup, checkSetup, summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { coverageOf } from '../../../src/shared/setup/coverage.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { requiredFor } from '../../../src/shared/setup/required.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import {
  FIXTURE_NOW,
  accountWith,
  bank,
  callFor,
  conditionIndex,
  contextFor,
  slayerBoss,
  slayerCatalogue,
  slayerEntry,
  slayerEnv,
  slayerFixtureActivities,
  syntheticPage,
  taskCall,
  variantNamed,
} from './data.js';

const BANKS = ['early', 'mid', 'late', 'edge'];

const ABYSSAL_WHIP = 4151;
const ANTI_DRAGON_SHIELD = 1540;
const AVERNIC_DEFENDER = 22322;
const BLACK_MASK_I = 11774;
const BOOTS_OF_STONE = 23037;
const BROAD_ARROWS = 4160;
const BROAD_BOLTS = 11875;
const DRAGON_DEFENDER = 12954;
const EARMUFFS = 4166;
const EXTENDED_ANTIFIRE_4 = 11951;
const FACEMASK = 4164;
const HYDRA_SLAYER_HELMET = 23073;
const HYDRA_SLAYER_HELMET_I = 23075;
const INFERNAL_CAPE = 21295;
const LEAF_BLADED_BATTLEAXE = 20727;
const LEAF_BLADED_SWORD = 11902;
const MAGIC_SHORTBOW_I = 12788;
const MIRROR_SHIELD = 4156;
const NOSE_PEG = 4168;
const REINFORCED_GOGGLES = 24942;
const RUNE_CROSSBOW = 9185;
const SLAYER_HELMET = 11864;
// The Slayer helmet (i) of the mid and late banks is the copy imbued at Emir's Arena.
const SLAYER_HELMET_I = 26674;
const SPINY_HELMET = 4551;
const TORTUGAN_SHIELD = 31398;
const TOXIC_BLOWPIPE = 12926;
// The five pieces of tier-5 Shayzien armour, by slot.
const SHAYZIEN = { head: 13379, body: 13381, legs: 13380, feet: 13378, hands: 13377 };
const SHAYZIEN_NAMES = ['Shayzien helm (5)', 'Shayzien body (5)', 'Shayzien greaves (5)', 'Shayzien boots (5)', 'Shayzien gloves (5)'];

const HELMET_EFFECT = 'On your Slayer task this gives 16.67% accuracy and damage with melee.';
const HEAT = 'the heat of the Karuulm Slayer Dungeon';
const BOOTS = 'one of Boots of Brimstone, Granite boots, Boots of stone';
const DRAGONFIRE = 'one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield, or dragonfire immunity (an antifire potion only together with one of these shields)';

const ofBank = (name, more = {}) => contextFor(accountWith({ bank: bank(name), ...more }));
// An account whose bank holds these: an id is one of the item, { id, qty } a stack.
const holding = (held, more = {}) => contextFor(accountWith({
  bank: held.map((entry) => (typeof entry === 'number' ? { id: entry, qty: 1 } : entry)),
  ...more,
}));
const withMore = (name, ...more) => [...bank(name), ...more.map((entry) => (typeof entry === 'number' ? { id: entry, qty: 1 } : entry))];
const without = (name, ...ids) => bank(name).filter((item) => !ids.includes(item.id));
const task = (category) => slayerEntry(category).activity;
const said = (reasons) => reasons.map((each) => reasonSentence(each, { now: FIXTURE_NOW }));
const codes = (reasons) => reasons.map((each) => each.code);
const skips = (slot) => slot.skipped.map(({ ref, reason: why }) => [ref.wikiName, why.code]);
const effects = (slot) => said(slot.details.filter((each) => each.code === 'EFFECT'));
const required = (against, strength = 'required') => reason('REQUIRED', { against, strength });
const everyReason = (result) => WORN_SLOTS.flatMap((slot) => [result.slots[slot].reason, ...result.slots[slot].skipped.map((skip) => skip.reason)]);

// The setup of one table of an activity. Without options the account is on that task, as the
// Slayer view asks for it; every setup is sound by the app's own check.
function setupOf(ctx, activity, label, { mode = 'bank', call = null, ...options } = {}) {
  const asked = call ?? taskCall(activity, variantNamed(activity, label), options);
  const result = buildSetup(ctx, asked, mode);
  expect(checkSetup(result, ctx, asked), `${activity.id}, ${label}`).toEqual([]);
  return result;
}
// The same for an account that is on another task than the one the setup is asked for.
const onAnother = (ctx, activity, label) => setupOf(ctx, activity, label, {
  call: callFor(activity, variantNamed(activity, label), { onTask: false, taskName: 'Kalphite', category: 'Kalphite' }),
});

// A task page with one gear table of its own, written by hand: a table the wiki wrote for the task.
const ownTable = (category, slots, monsters = []) => buildActivity({
  id: `slayer:${category.toLowerCase()}`,
  kind: 'slayerTask',
  title: category,
  pages: [{ page: syntheticPage(slots), role: 'taskPage' }],
  monsters,
  categories: [category],
  slayer: { category, taskNames: [], tier: 'T1', ownTable: false },
}, slayerEnv());

describe('slayer setup', () => {
  it('slayer setup: on a Banshees task the mid bank wears the Slayer helmet (i) of row 1, as required', () => {
    const result = setupOf(ofBank('mid'), task('Banshees'), 'Melee');
    const { head } = result.slots;

    expect(head.pick).toMatchObject({ ownedId: SLAYER_HELMET_I, name: 'Slayer helmet (i)', wikiRow: 1, wikiTier: 1, rows: 2 });
    expect(head.reason).toEqual(required('Banshees'));
    expect(said([head.reason])).toEqual(['Required against Banshees.']);
    // On the task the helmet also gives its bonus, and that is said next to why it is worn.
    expect(effects(head)).toEqual([HELMET_EFFECT]);
    // Nothing was passed over: the row decided the slot.
    expect(head.skipped).toEqual([]);
    expect(result.blockers).toEqual([]);
    // The slot says what is needed; no note repeats it.
    expect(codes(result.notes)).not.toContain('REQUIRED_NOTE');
  });

  it('slayer setup: on a Banshees task the early bank wears its Earmuffs', () => {
    // The wiki's head list holds two helmets, neither of which that bank has.
    const banshees = task('Banshees');
    expect(variantNamed(banshees, 'Melee').gear.slots.head.flatMap((cell) => cell.parts[0].tiers[0].alts.map((alt) => alt.ref.wikiName))).toEqual(['Slayer helmet (i)', 'Black mask (i)']);

    const result = setupOf(ofBank('early'), banshees, 'Melee');

    expect(result.slots.head.pick).toMatchObject({ ownedId: EARMUFFS, name: 'Earmuffs', wikiRow: null, wikiTier: null, rows: null });
    expect(result.slots.head.reason).toEqual(required('Banshees'));
    expect(effects(result.slots.head)).toEqual([]);
    expect(result.blockers).toEqual([]);
    // On every general table, whatever its class.
    for (const variant of banshees.variants) {
      expect(setupOf(ofBank('early'), banshees, variant.label).slots.head.pick.ownedId, variant.label).toBe(EARMUFFS);
    }
  });

  it('slayer setup: on a Banshees task the edge bank has a blocker and still a head', () => {
    // It holds a Black mask (i) and nothing of the row.
    const result = setupOf(ofBank('edge'), task('Banshees'), 'Melee');

    expect(said(result.blockers)).toEqual(['Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs. None was found in your synced bank.']);
    expect(result.blockers[0]).toMatchObject({ code: 'MISSING_REQUIRED', severity: 'block', provenance: 'RULE' });
    // The slot is left to the wiki's list: the Black mask (i) of its second row, for its own reason.
    expect(result.slots.head.pick).toMatchObject({ ownedId: BLACK_MASK_I, wikiRow: 2 });
    expect(result.slots.head.reason.code).toBe('WIKI_RANK');
    expect(skips(result.slots.head)).toEqual([['Slayer helmet (i)', 'NOT_FOUND']]);
    expect(codes(everyReason(result))).not.toContain('REQUIRED');
  });

  it('slayer setup: on a Trolls task nothing is required and the mid bank wears the Slayer helmet (i) as the wiki\'s first choice', () => {
    const trolls = task('Trolls');
    expect(requiredFor(ofBank('mid'), taskCall(trolls, variantNamed(trolls, 'Melee (Mountain trolls)'))).rows).toEqual([]);

    const result = setupOf(ofBank('mid'), trolls, 'Melee (Mountain trolls)');

    expect(result.slots.head.pick).toMatchObject({ ownedId: SLAYER_HELMET_I, wikiRow: 1, wikiTier: 1 });
    expect(result.slots.head.reason).toEqual(reason('WIKI_TOP'));
    expect(effects(result.slots.head)).toEqual([HELMET_EFFECT]);
    expect(result.blockers).toEqual([]);
    expect(codes(everyReason(result))).not.toContain('REQUIRED');
  });

  it('slayer setup: off task a Slayer helmet still protects', () => {
    // The account is on a Kalphite task, and looks at the setup of Banshees.
    const result = onAnother(ofBank('mid'), task('Banshees'), 'Melee');
    const { head } = result.slots;

    expect(result.context.onTask).toBe(false);
    expect(head.pick).toMatchObject({ ownedId: SLAYER_HELMET_I, wikiRow: 1 });
    expect(head.reason).toEqual(required('Banshees'));
    // Worn for what it protects from: it gives no bonus off task, and none is claimed.
    expect(effects(head)).toEqual([]);
    expect(head.skipped).toEqual([]);

    // On the Trolls page the same helmet is task headgear and nothing else.
    const trolls = onAnother(ofBank('mid'), task('Trolls'), 'Melee (Mountain trolls)');
    expect(trolls.slots.head.pick.ownedId).not.toBe(SLAYER_HELMET_I);
    expect(trolls.slots.head.skipped[0]).toMatchObject({ ref: { wikiName: 'Slayer helmet (i)' } });
    expect(said([trolls.slots.head.skipped[0].reason])).toEqual(['Slayer helmet (i): only works on a matching Slayer task. Your task is Kalphite.']);
  });

  it('slayer setup: a helmet the wiki lists with "(if on a Slayer task)" is locked in all the same', () => {
    // As the Basilisk Knight's "Melee" table writes it.
    const knight = slayerCatalogue().activity('monster:basilisk-knight').activity;
    const written = variantNamed(knight, 'Melee').gear.slots.head[0].parts[0].tiers[0].alts[0];
    expect(written).toMatchObject({ wikiName: 'Slayer helmet (i)', conditions: [{ t: 'onTask', text: 'if on a Slayer task' }] });

    const banshees = ownTable('Banshees', { head: ['Slayer helmet (i) {if on a Slayer task}', 'Helm of Neitiznot'], weapon: ['Abyssal whip'] });
    expect(banshees.variants[0]).toMatchObject({ source: 'wiki' });
    // Read as the same condition, here with the category of the task it stands on.
    expect(banshees.variants[0].gear.slots.head[0].parts[0].tiers[0].alts[0].conditions).toEqual([{ ...written.conditions[0], category: 'Banshees' }]);

    const offTask = onAnother(ofBank('mid'), banshees, 'Setup 1');
    expect(offTask.slots.head.pick).toMatchObject({ ownedId: SLAYER_HELMET_I, wikiRow: 1 });
    expect(offTask.slots.head.reason).toEqual(required('Banshees'));
    expect(effects(offTask.slots.head)).toEqual([]);
    // The wiki's own words stay next to the item, and what it protects from.
    expect(said(offTask.slots.head.details)).toEqual([
      'The Slayer helmet (i) protects against Banshees, so this setup needs no Earmuffs.',
      'Wiki note: if on a Slayer task',
    ]);

    // On the task: the same pick, with the bonus.
    const onTask = setupOf(ofBank('mid'), banshees, 'Setup 1');
    expect(onTask.slots.head.reason).toEqual(required('Banshees'));
    expect(effects(onTask.slots.head)).toEqual([HELMET_EFFECT]);
  });

  // The rulings of the full trip, A3 and A4: the helmet before the plain item, in every look, on and off
  // a task, for every class; of several the imbued one; and what is shown is the item the bank holds.
  describe('a Slayer helmet comes before the plain item that protects', () => {
    const ROWS = [
      ['Banshees', EARMUFFS, 'Earmuffs'], ['Aberrant Spectres', NOSE_PEG, 'Nose peg'], ['Dust Devils', FACEMASK, 'Facemask'],
      ['Smoke Devils', FACEMASK, 'Facemask'], ['Wall Beasts', SPINY_HELMET, 'Spiny helmet'], ['Sourhogs', REINFORCED_GOGGLES, 'Reinforced goggles'],
    ];
    const HELMETS = [
      [SLAYER_HELMET, 'Slayer helmet'], [HYDRA_SLAYER_HELMET, 'Hydra slayer helmet'],
      [SLAYER_HELMET_I, 'Slayer helmet (i)'], [HYDRA_SLAYER_HELMET_I, 'Hydra slayer helmet (i)'],
    ];
    const QUEST = { quests: { 'A Porcine of Interest': 'FINISHED' } };
    const noHelmet = (name) => without(name, SLAYER_HELMET_I, SLAYER_HELMET, 11865, 25177);
    const held = (...ids) => contextFor(accountWith({ bank: [...noHelmet('mid').filter((item) => !ids.includes(item.id)), ...ids.map((id) => ({ id, qty: 1 }))], ...QUEST }));
    const tablesOf = (activity) => activity.variants.filter((variant) => variant.kind === 'table');

    it('of every row, for every class, on and off the task', () => {
      for (const [category, plain, plainName] of ROWS) {
        const activity = task(category);
        for (const [helmet, name] of HELMETS) {
          const ctx = held(helmet, plain);
          for (const variant of tablesOf(activity)) {
            for (const build of [setupOf, onAnother]) {
              const { head } = build(ctx, activity, variant.label).slots;
              const where = `${category}, ${variant.label}, ${name}, ${build === setupOf ? 'on' : 'off'}`;
              expect(head.pick, where).toMatchObject({ ownedId: helmet, name, image: `${name}.png` });
              expect(head.reason, where).toEqual(required(category));
              expect(said(head.details), where).toContain(`The ${name} protects against ${category}, so this setup needs no ${plainName}.`);
              // Its bonus is a sentence of its own: on the task alone, and of a plain one in melee alone.
              const gives = build === setupOf && (variant.combatClass === 'melee' || (variant.combatClass !== null && name.endsWith('(i)')));
              expect(effects(head).length, where).toBe(gives ? 1 : 0);
            }
          }
        }
      }
    });

    it('whatever the wiki names first, with the place of the item in its list where it has one', () => {
      const listed = ownTable('Dust Devils', { head: ['Facemask', 'Slayer helmet (i)'], weapon: ['Abyssal whip'] });
      expect(setupOf(held(FACEMASK, HYDRA_SLAYER_HELMET_I), listed, 'Setup 1').slots.head.pick).toMatchObject({ ownedId: HYDRA_SLAYER_HELMET_I, wikiRow: 2 });
      expect(setupOf(held(FACEMASK, HYDRA_SLAYER_HELMET), listed, 'Setup 1').slots.head.pick).toMatchObject({ ownedId: HYDRA_SLAYER_HELMET, wikiRow: null });
      // Without a helmet it is the item the wiki names, as before.
      const { head } = setupOf(held(FACEMASK), listed, 'Setup 1').slots;
      expect(head.pick).toMatchObject({ ownedId: FACEMASK, wikiRow: 1 });
      expect(codes(head.details)).not.toContain('HELMET_PROTECTS');
    });

    it('of several helmets the imbued one, whatever their looks and what the list names', () => {
      for (const several of [[SLAYER_HELMET, HYDRA_SLAYER_HELMET_I], [HYDRA_SLAYER_HELMET, SLAYER_HELMET_I], [HYDRA_SLAYER_HELMET, HYDRA_SLAYER_HELMET_I, SLAYER_HELMET]]) {
        const imbued = several.find((id) => [SLAYER_HELMET_I, HYDRA_SLAYER_HELMET_I].includes(id));
        for (const head of [['Slayer helmet', 'Facemask'], ['Facemask'], ['Slayer helmet (i)'], []]) {
          const table = ownTable('Dust Devils', { ...(head.length === 0 ? {} : { head }), weapon: ['Abyssal whip'] });
          expect(setupOf(held(FACEMASK, ...several), table, 'Setup 1').slots.head.pick.ownedId, `${several} ${head}`).toBe(imbued);
        }
      }
    });

    it('of every row, several helmets beside the plain item, and none of them', () => {
      for (const [category, plain, plainName] of ROWS) {
        const activity = task(category);
        const neither = contextFor(accountWith({ bank: noHelmet('mid').filter((item) => item.id !== plain), ...QUEST }));
        for (const variant of tablesOf(activity)) {
          for (const build of [setupOf, onAnother]) {
            const where = `${category}, ${variant.label}, ${build === setupOf ? 'on' : 'off'}`;
            // Two plain helmets and an imbued one: the imbued one, in its own look.
            const several = build(held(plain, SLAYER_HELMET, HYDRA_SLAYER_HELMET, HYDRA_SLAYER_HELMET_I), activity, variant.label).slots.head;
            expect(several.pick, where).toMatchObject({ ownedId: HYDRA_SLAYER_HELMET_I, name: 'Hydra slayer helmet (i)' });
            // Two plain ones: one of them, and not the item it does the work of.
            const plainOnes = build(held(plain, SLAYER_HELMET, HYDRA_SLAYER_HELMET), activity, variant.label).slots.head;
            expect([SLAYER_HELMET, HYDRA_SLAYER_HELMET], where).toContain(plainOnes.pick.ownedId);
            // No helmet: the plain item, for what it protects, and nothing of a helmet.
            const alone = build(held(plain), activity, variant.label).slots.head;
            expect(alone.pick, where).toMatchObject({ ownedId: plain, name: plainName });
            expect(alone.reason, where).toEqual(required(category));
            expect(codes(alone.details), where).not.toContain('HELMET_PROTECTS');
            expect(effects(alone), where).toEqual([]);
            // Neither: the slot is filled for its stats, and the setup says what it lacks.
            const lacking = build(neither, activity, variant.label);
            expect(lacking.slots.head.pick?.ownedId, where).not.toBe(plain);
            expect(codes(lacking.blockers), where).toContain('MISSING_REQUIRED');
          }
        }
      }
    });

    it('where another item is required the helmet does not stand in for it', () => {
      for (const category of ['Basilisks', 'Cockatrice']) {
        const ctx = held(HYDRA_SLAYER_HELMET, MIRROR_SHIELD);
        const result = setupOf(ctx, task(category), 'Melee');
        expect(result.slots.shield.pick.ownedId).toBe(MIRROR_SHIELD);
        expect(codes(everyReason(result))).toContain('REQUIRED');
        expect(codes(result.slots.head.details)).not.toContain('HELMET_PROTECTS');
        // Without the shield it is missing, whatever is on the head.
        const unshielded = contextFor(accountWith({ bank: [...without('mid', MIRROR_SHIELD, SLAYER_HELMET_I), { id: HYDRA_SLAYER_HELMET, qty: 1 }] }));
        expect(codes(setupOf(unshielded, task(category), 'Melee').blockers)).toEqual(['MISSING_REQUIRED']);
      }
    });

    it('two items of a row that names no helmet are worn as the list and the row place them', () => {
      const [, shield] = requiredFor(held(MIRROR_SHIELD), taskCall(task('Basilisks'), variantNamed(task('Basilisks'), 'Melee'))).rows[0].row.ways[0].anyOf;
      const result = setupOf(held(HYDRA_SLAYER_HELMET, MIRROR_SHIELD, shield.ids[0]), task('Basilisks'), 'Melee');
      expect(result.slots.shield.pick).toMatchObject({ ownedId: MIRROR_SHIELD });
    });

    it('a marked helmet leaves the slot to the plain item', () => {
      const marked = contextFor(accountWith({
        bank: [...noHelmet('mid'), { id: FACEMASK, qty: 1 }, { id: HYDRA_SLAYER_HELMET, qty: 1 }], manual: { unusable: [HYDRA_SLAYER_HELMET] },
      }));
      expect(setupOf(marked, task('Dust Devils'), 'Melee').slots.head.pick.ownedId).toBe(FACEMASK);
    });

    it('checkSetup finds a plain item worn before a helmet, and a plain helmet before an imbued one', () => {
      const activity = task('Dust Devils');
      const ctx = held(FACEMASK, HYDRA_SLAYER_HELMET, SLAYER_HELMET_I);
      const call = taskCall(activity, variantNamed(activity, 'Melee'));
      const result = buildSetup(ctx, call, 'bank');
      const wearing = (ownedId) => checkSetup({ ...result, slots: { ...result.slots, head: { ...result.slots.head, pick: { ...result.slots.head.pick, ownedId }, details: [] } } }, ctx, call);
      expect(wearing(SLAYER_HELMET_I)).toEqual([]);
      expect(wearing(HYDRA_SLAYER_HELMET)).toEqual(['head: a Slayer helmet (i) was found, and the slot holds Hydra slayer helmet']);
      expect(wearing(FACEMASK)).toEqual(['head: a Slayer helmet (i) was found, and the slot holds Facemask']);
    });
  });

  it('slayer setup: a Basilisks task locks the Mirror shield and passes over two-handed weapons', () => {
    const basilisks = setupOf(ofBank('mid'), task('Basilisks'), 'Ranged');
    const { weapon, shield } = basilisks.slots;

    // The general "Ranged" table has no shield list.
    expect(variantNamed(task('Basilisks'), 'Ranged').gear.slots.shield).toBeUndefined();
    expect(shield.pick).toMatchObject({ ownedId: MIRROR_SHIELD, wikiRow: null });
    expect(shield.reason).toEqual(required('Basilisks'));
    // The two listed weapons that bank holds both take two hands.
    expect(skips(weapon)).toEqual([['Venator bow', 'NOT_FOUND'], ['Toxic blowpipe', 'SKIP_TWO_HANDED'], ['Magic shortbow (i)', 'SKIP_TWO_HANDED']]);
    expect(weapon.skipped[1].reason).toEqual(reason('SKIP_TWO_HANDED', { item: 'Toxic blowpipe', shield: 'Mirror shield', against: 'Basilisks' }));
    expect(said([weapon.skipped[1].reason])).toEqual(['Toxic blowpipe: two-handed, and Mirror shield is needed against Basilisks.']);
    // What is worn is the bank's one-handed ranged weapon, as a fill.
    expect(weapon.pick).toMatchObject({ ownedId: RUNE_CROSSBOW, wikiRow: null });
    expect(weapon.reason.code).toBe('FILL_STAT');
    expect(basilisks.blockers).toEqual([]);

    // Without the row, on the same table: a Rockslugs task asks for nothing that is worn.
    const rockslugs = setupOf(ofBank('mid'), task('Rockslugs'), 'Ranged');
    expect(rockslugs.slots.weapon.pick).toMatchObject({ ownedId: TOXIC_BLOWPIPE, wikiRow: 2 });
    expect(rockslugs.slots.shield.pick).toBeNull();
    expect(rockslugs.slots.shield.reason).toEqual(reason('KEEP_EMPTY', { why: 'twoHanded', weapon: 'Toxic blowpipe' }));
    expect(codes(everyReason(rockslugs))).not.toContain('SKIP_TWO_HANDED');
  });

  it('slayer setup: with the shield locked a two-handed weapon that no list names is named under the slot', () => {
    // The early bank at a Basilisks task: its bows take two hands, and neither is on the list.
    const { weapon, shield } = setupOf(ofBank('early'), task('Basilisks'), 'Ranged').slots;

    expect(shield.pick.ownedId).toBe(MIRROR_SHIELD);
    expect(weapon.pick).toMatchObject({ name: 'Iron knife', wikiRow: null });
    expect(weapon.reason).toMatchObject({ code: 'FILL_STAT', params: { basis: 'index', cls: 'ranged' } });
    // A slot keeps three passed-over items, and the list names three weapons that were not
    // found. The last place is kept for the best weapon the shield kept out: without it the
    // knife would stand there as the strongest ranged weapon of a bank that holds a Magic shortbow.
    expect(skips(weapon)).toEqual([['Venator bow', 'NOT_FOUND'], ['Toxic blowpipe', 'NOT_FOUND'], ['Magic shortbow', 'SKIP_TWO_HANDED']]);
    expect(said([weapon.skipped[2].reason])).toEqual(['Magic shortbow: two-handed, and Mirror shield is needed against Basilisks.']);

    // On a table with one listed weapon there is room for both bows, the better one first.
    const table = ownTable('Basilisks', { weapon: ['Twisted bow'], body: ["Green d'hide body"] });
    const own = setupOf(ofBank('early'), table, 'Setup 1').slots.weapon;
    expect(own.pick).toMatchObject({ name: 'Iron knife' });
    expect(skips(own)).toEqual([['Twisted bow', 'NOT_FOUND'], ['Magic shortbow', 'SKIP_TWO_HANDED'], ['Maple shortbow', 'SKIP_TWO_HANDED']]);
    expect(said([own.skipped[1].reason])).toEqual(['Magic shortbow: two-handed, and Mirror shield is needed against Basilisks.']);
  });

  it('slayer setup: the Basilisk Knight\'s own table wears the Mirror shield of its second row, as required', () => {
    const knight = slayerCatalogue().activity('monster:basilisk-knight').activity;
    expect(knight.categories).toEqual(['Basilisks']);

    const result = setupOf(ofBank('mid'), knight, 'Melee');

    expect(result.slots.shield.pick).toMatchObject({ ownedId: MIRROR_SHIELD, wikiRow: 2, wikiTier: 1, rows: 2 });
    expect(result.slots.shield.reason).toEqual(required('Basilisks'));
    // No head row applies: the helmet of that table is the wiki's first choice, on task.
    expect(result.slots.head.reason).toEqual(reason('WIKI_TOP'));
    expect(result.blockers).toEqual([]);
  });

  it('slayer setup: a locked cape leaves the weapon walk alone', () => {
    const ctx = holding(withMore('late', TORTUGAN_SHIELD));
    const gryphons = setupOf(ctx, task('Gryphons'), 'Melee', { monster: 'Dire gryphon' });
    const rockslugs = setupOf(ctx, task('Rockslugs'), 'Melee');

    expect(gryphons.slots.cape.pick).toMatchObject({ ownedId: TORTUGAN_SHIELD, wikiRow: null });
    expect(gryphons.slots.cape.reason).toEqual(required('Dire gryphon', 'strong'));
    expect(said([gryphons.slots.cape.reason])).toEqual(['Strongly recommended against Dire gryphon.']);
    // The weapon and the shield are those of the same table on a task that locks nothing.
    expect(gryphons.slots.weapon).toEqual(rockslugs.slots.weapon);
    expect(gryphons.slots.shield).toEqual(rockslugs.slots.shield);
    expect(rockslugs.slots.cape.pick).toMatchObject({ ownedId: INFERNAL_CAPE, wikiRow: 1 });
    expect(codes(everyReason(gryphons))).not.toContain('SKIP_TWO_HANDED');

    // No monster picked: the cape is the walk's, and the note says when the shield is asked for.
    const open = setupOf(ctx, task('Gryphons'), 'Melee');
    expect(open.slots.cape).toEqual(rockslugs.slots.cape);
    expect(said(open.notes)).toContain('If you fight Dire gryphon or Shellbane gryphon: Tortugan shield is strongly recommended.');
    expect(open.blockers).toEqual([]);
    // A plain gryphon does not ask for it.
    expect(setupOf(ctx, task('Gryphons'), 'Melee', { monster: 'Gryphon' }).slots.cape).toEqual(rockslugs.slots.cape);
  });

  it('slayer setup: a Hydras task wears the Boots of stone of the mid bank; with the elite diary nothing is locked', () => {
    const hydras = task('Hydras');
    const result = setupOf(ofBank('mid'), hydras, 'Melee');

    expect(result.slots.feet.pick).toMatchObject({ ownedId: BOOTS_OF_STONE, wikiRow: null });
    expect(result.slots.feet.reason).toEqual(required(HEAT));
    expect(said([result.slots.feet.reason])).toEqual([`Required against ${HEAT}.`]);
    expect(result.blockers).toEqual([]);

    // An account that is known to have the diary wears what the wiki lists: the Dragon boots of row 3.
    const elite = { diaries: { 'Kourend & Kebos': { easy: true, medium: true, hard: true, elite: true } } };
    const free = setupOf(ofBank('mid', elite), hydras, 'Melee');
    expect(free.slots.feet.pick).toMatchObject({ name: 'Dragon boots', wikiRow: 3 });
    expect(free.slots.feet.reason.code).toBe('WIKI_RANK');
    expect(free.blockers).toEqual([]);
    expect(codes(free.notes)).not.toContain('REQUIRED_NOTE');
    // Also without the boots: nothing is asked of it.
    expect(setupOf(ofBank('early', elite), hydras, 'Melee').blockers).toEqual([]);
  });

  it('slayer setup: a Hydras task without the boots says that they are not needed with the elite diary', () => {
    // The early bank, and no diaries section: whether the diary is done is not known.
    const result = setupOf(ofBank('early'), task('Hydras'), 'Melee');

    expect(said(result.blockers)).toEqual([`Needed against ${HEAT}: ${BOOTS}. None was found in your synced bank. Not needed with Elite Kourend & Kebos Diary.`]);
    expect(result.blockers[0].severity).toBe('block');
    // The feet are filled from the wiki's list as on any task.
    expect(result.slots.feet.pick).toMatchObject({ name: 'Rune boots', wikiRow: 5 });
    expect(result.slots.feet.reason.code).toBe('WIKI_RANK');
  });

  it('slayer setup: a Turoth task with the general melee table wears a leaf-bladed weapon or reports that none was found', () => {
    const turoth = task('Turoth');
    // No weapon of that list harms a Turoth.
    const listed = ['weapon', 'twoHanded'].flatMap((list) => variantNamed(turoth, 'Melee').gear.slots[list] ?? [])
      .flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts.map((alt) => alt.ref.wikiName))));
    expect(listed.filter((name) => name.startsWith('Leaf-bladed'))).toEqual([]);

    const sword = setupOf(holding(withMore('mid', LEAF_BLADED_SWORD)), turoth, 'Melee');
    expect(sword.slots.weapon.pick).toMatchObject({ ownedId: LEAF_BLADED_SWORD, wikiRow: null });
    expect(sword.slots.weapon.reason).toEqual(required('Turoth'));
    // The listed weapons are passed over without a word: the row says it once.
    expect(sword.slots.weapon.skipped).toEqual([]);
    expect(sword.blockers).toEqual([]);
    expect(codes(sword.notes)).not.toContain('REQUIRED_NOTE');
    // The sword takes one hand: the shield of the wiki's list is worn with it.
    expect(sword.slots.shield.pick).toMatchObject({ ownedId: DRAGON_DEFENDER, wikiRow: 2 });

    // The mid bank has none: the blocker, and the slots as on any task. The weapon worn there
    // says that it does not harm the monsters; its reason alone would read as a good choice.
    const none = setupOf(ofBank('mid'), turoth, 'Melee');
    expect(said(none.blockers)).toEqual(['Needed against Turoth: one of Leaf-bladed battleaxe, Leaf-bladed sword, Leaf-bladed spear. None was found in your synced bank.']);
    expect(none.slots.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: 3 });
    const elsewhere = setupOf(ofBank('mid'), task('Rockslugs'), 'Melee').slots.weapon;
    expect(none.slots.weapon).toEqual({ ...elsewhere, warnings: [...elsewhere.warnings, reason('WEAPON_CANNOT_HARM', { item: 'Abyssal whip', against: 'Turoth' })] });
    expect(said(none.slots.weapon.warnings)).toEqual(['Abyssal whip does not harm Turoth.']);
    expect(none.slots.weapon.warnings.at(-1).severity).toBe('warn');
    // A weapon of the row says nothing of the kind.
    expect(codes(sword.slots.weapon.warnings)).not.toContain('WEAPON_CANNOT_HARM');
    // Nor does any slot where the row waits for its monster, or on a task without a weapon row.
    expect(codes(elsewhere.warnings)).not.toContain('WEAPON_CANNOT_HARM');
    // The magic table of the same bank: its staff is no Magic Dart staff either.
    const magic = setupOf(ofBank('mid'), turoth, 'Magic (Barrage)');
    if (magic.slots.weapon.pick !== null) expect(codes(magic.slots.weapon.warnings)).toContain('WEAPON_CANNOT_HARM');
    // In Recommended nothing is worn, and nothing is said of a weapon.
    expect(JSON.stringify(setupOf(ofBank('mid'), turoth, 'Melee', { mode: 'recommended' }))).not.toContain('WEAPON_CANNOT_HARM');
  });

  it('slayer setup: a Turoth task with the general ranged table wears a weapon it has broad ammunition for', () => {
    const turoth = task('Turoth');
    const mid = setupOf(ofBank('mid'), turoth, 'Ranged');

    // The Toxic blowpipe of row 2 is no bow or crossbow, and the Venator bow of row 1 and the
    // Magic shortbow (i) of row 3 fire arrows, of which that bank has none that are broad: the
    // three are passed over without a word. The one listed weapon that could fire its Broad
    // bolts, the Hunters' sunlight crossbow, is not found.
    expect(mid.slots.weapon.pick).toMatchObject({ ownedId: RUNE_CROSSBOW, wikiRow: null });
    expect(mid.slots.weapon.reason.code).toBe('FILL_STAT');
    expect(skips(mid.slots.weapon)).toEqual([["Hunters' sunlight crossbow", 'NOT_FOUND']]);
    expect(mid.slots.ammo.pick).toMatchObject({ ownedId: BROAD_BOLTS, wikiRow: null });
    expect(mid.slots.ammo.reason).toEqual(required('Turoth'));
    expect(mid.slots.ammo.warnings).toEqual([]);
    expect(mid.blockers).toEqual([]);

    // With broad arrows the bow of the wiki's row 3 is worn, for its wiki reason.
    const arrows = setupOf(holding(withMore('mid', { id: BROAD_ARROWS, qty: 2000 })), turoth, 'Ranged');
    expect(arrows.slots.weapon.pick).toMatchObject({ ownedId: MAGIC_SHORTBOW_I, wikiRow: 3 });
    expect(arrows.slots.weapon.reason.code).toBe('WIKI_RANK');
    expect(arrows.slots.ammo.pick.ownedId).toBe(BROAD_ARROWS);
    expect(arrows.slots.ammo.reason).toEqual(required('Turoth'));

    // No broad ammunition: one blocker, and the slots are filled as on any task.
    const noAmmo = setupOf(holding(without('mid', BROAD_BOLTS)), turoth, 'Ranged');
    expect(said(noAmmo.blockers)).toEqual(['Needed against Turoth: one of Amethyst broad bolts, Broad bolts, Broad arrows. None was found in your synced bank.']);
    const anyTask = setupOf(holding(without('mid', BROAD_BOLTS)), task('Rockslugs'), 'Ranged');
    for (const slot of WORN_SLOTS.filter((each) => each !== 'weapon')) expect(noAmmo.slots[slot], slot).toEqual(anyTask.slots[slot]);
    expect(noAmmo.slots.weapon.pick.ownedId).toBe(TOXIC_BLOWPIPE);
    // The weapon is the same, and says that it does not harm the monsters.
    expect(noAmmo.slots.weapon).toEqual({ ...anyTask.slots.weapon, warnings: [...anyTask.slots.weapon.warnings, reason('WEAPON_CANNOT_HARM', { item: 'Toxic blowpipe', against: 'Turoth' })] });

    // Broad arrows and a crossbow alone: the ammunition is there, and nothing fires it.
    const noBow = setupOf(holding([RUNE_CROSSBOW, { id: BROAD_ARROWS, qty: 2000 }]), turoth, 'Ranged');
    expect(said(noBow.blockers)).toEqual(['Needed against Turoth: one of Amethyst broad bolts, Broad bolts, Broad arrows. None that can be used was found in your synced bank.']);
    expect(noBow.slots.ammo.pick).toBeNull();
  });

  it('slayer setup: Kurask\'s own melee table keeps its wiki reasons', () => {
    const kurask = task('Kurask');
    expect(kurask.slayer.tier).toBe('T1');

    const melee = setupOf(holding([LEAF_BLADED_BATTLEAXE, ABYSSAL_WHIP]), kurask, 'Melee');
    expect(melee.slots.weapon.pick).toMatchObject({ ownedId: LEAF_BLADED_BATTLEAXE, wikiRow: 1 });
    expect(melee.slots.weapon.reason).toEqual(reason('WIKI_TOP'));
    expect(melee.blockers).toEqual([]);
    // A whip is no weapon against a Kurask, though the bank holds one: it is never worn here.
    expect(setupOf(holding([LEAF_BLADED_SWORD, ABYSSAL_WHIP]), kurask, 'Melee').slots.weapon.pick).toMatchObject({ ownedId: LEAF_BLADED_SWORD, wikiRow: 2 });

    // Its "Range" table lists the broad ammunition itself: the pick has its row there.
    const range = setupOf(ofBank('mid'), kurask, 'Range');
    expect(range.slots.weapon.pick).toMatchObject({ ownedId: RUNE_CROSSBOW, wikiRow: 3 });
    expect(range.slots.weapon.reason.code).toBe('WIKI_RANK');
    expect(range.slots.ammo.pick).toMatchObject({ ownedId: BROAD_BOLTS, wikiRow: 2 });
    expect(range.slots.ammo.reason).toEqual(required('Kurask'));
  });

  it('slayer setup: a Lizardmen task names the Shayzien set only as "if you fight"', () => {
    const lizardmen = task('Lizardmen');
    const set = Object.values(SHAYZIEN);
    const wanted = `all of ${SHAYZIEN_NAMES.join(', ')}`;

    // No monster picked: nothing is locked, complete set or not.
    const open = setupOf(holding(withMore('mid', ...set)), lizardmen, 'Melee');
    // Behind the note that the table is the wiki's general one.
    expect(codes(open.notes).slice(0, 2)).toEqual(['VARIANT_GENERIC', 'REQUIRED_NOTE']);
    expect(open.notes[1]).toEqual(reason('REQUIRED_NOTE', { against: 'Lizardman shaman', anyOf: SHAYZIEN_NAMES, strength: 'recommended', conditional: true, all: true }));
    expect(said([open.notes[1]])).toEqual([`If you fight Lizardman shaman: ${wanted} are recommended.`]);
    expect(open.blockers).toEqual([]);
    expect(codes(everyReason(open))).not.toContain('REQUIRED');
    for (const slot of Object.keys(SHAYZIEN)) expect(conditionIndex().setOf(open.slots[slot].pick.ownedId), slot).toBeNull();

    // The shaman picked and the set complete: the general table names no piece, so the five
    // slots are the row's.
    const worn = setupOf(holding(withMore('mid', ...set)), lizardmen, 'Melee', { monster: 'Lizardman shaman' });
    for (const [slot, id] of Object.entries(SHAYZIEN)) {
      expect(worn.slots[slot].pick, slot).toMatchObject({ ownedId: id, wikiRow: null });
      expect(worn.slots[slot].reason, slot).toEqual(required('Lizardman shaman', 'recommended'));
    }
    expect(said([worn.slots.head.reason])).toEqual(['Recommended against Lizardman shaman.']);
    expect(worn.blockers).toEqual([]);
    expect(codes(worn.notes)).not.toContain('REQUIRED_NOTE');
    // The slots the set has no piece for are picked as on any task.
    expect(worn.slots.weapon).toEqual(open.slots.weapon);

    // The edge bank holds three of the five: a warning, and no piece is worn.
    const three = setupOf(ofBank('edge'), lizardmen, 'Melee', { monster: 'Lizardman shaman' });
    expect(said(three.blockers)).toEqual([`Recommended against Lizardman shaman: ${wanted}. Not all of them were found in your synced bank.`]);
    expect(three.blockers[0].severity).toBe('warn');
    expect(codes(everyReason(three))).not.toContain('REQUIRED');
    for (const slot of WORN_SLOTS) expect(set, slot).not.toContain(three.slots[slot].pick?.ownedId);
  });

  it('slayer setup: on a Blue dragons task the mid bank wears its Anti-dragon shield', () => {
    const result = setupOf(ofBank('mid'), task('Blue Dragons'), 'Melee');
    const { shield } = result.slots;

    // The Dragonfire shield of the list's third row is not in that bank; its Dragon defender of
    // row 2 is, and is not worn.
    expect(shield.pick).toMatchObject({ ownedId: ANTI_DRAGON_SHIELD, name: 'Anti-dragon shield', wikiRow: null });
    expect(shield.reason).toEqual(required('dragonfire', 'recommended'));
    expect(said([shield.reason])).toEqual(['Recommended against dragonfire.']);
    expect(WORN_SLOTS.map((slot) => result.slots[slot].pick?.ownedId)).not.toContain(DRAGON_DEFENDER);
    expect(result.blockers).toEqual([]);
    // The whip of row 3 takes one hand and is worn as on any task.
    expect(result.slots.weapon.pick).toMatchObject({ ownedId: ABYSSAL_WHIP, wikiRow: 3 });
  });

  it('slayer setup: with dragonfire immunity in the bank a dragon task keeps the wiki\'s shield', () => {
    const result = setupOf(ofBank('late'), task('Blue Dragons'), 'Melee');

    expect(result.slots.shield.pick).toMatchObject({ ownedId: AVERNIC_DEFENDER, wikiRow: 1 });
    expect(result.slots.shield.reason).toEqual(reason('WIKI_TOP'));
    expect(result.blockers).toEqual([]);
    expect(codes(everyReason(result))).not.toContain('REQUIRED');
  });

  it('slayer setup: an antifire potion without a shield blocks nothing, and nothing of either way is one warning', () => {
    const dragons = task('Blue Dragons');
    const potionOnly = setupOf(holding([{ id: EXTENDED_ANTIFIRE_4, qty: 4 }, ABYSSAL_WHIP, DRAGON_DEFENDER]), dragons, 'Melee');

    expect(potionOnly.blockers).toEqual([]);
    // The shield slot is the walk's.
    expect(potionOnly.slots.shield.pick).toMatchObject({ ownedId: DRAGON_DEFENDER, wikiRow: 2 });
    expect(potionOnly.slots.shield.reason.code).toBe('WIKI_RANK');

    const edge = setupOf(ofBank('edge'), dragons, 'Melee');
    expect(said(edge.blockers)).toEqual([`Recommended against dragonfire: ${DRAGONFIRE}. None was found in your synced bank.`]);
    expect(edge.blockers[0].severity).toBe('warn');
    expect(codes(everyReason(edge))).not.toContain('REQUIRED');
  });

  it('boss setup: Vorkath\'s "Melee" table locks the Anti-dragon shield of the mid bank and keeps the Avernic defender of the late bank', () => {
    const vorkath = slayerBoss('vorkath').activity;
    expect(vorkath.categories).toEqual(['Blue Dragons', 'Zombies']);
    // Its shield list ranks a defender first and names no Anti-dragon shield.
    expect(variantNamed(vorkath, 'Melee').gear.slots.shield.map((cell) => cell.parts[0].tiers[0].alts.map((alt) => alt.ref.wikiName))).toEqual([
      ['Avernic defender'], ['Dragonfire shield', 'Dragon defender'],
    ]);

    const mid = setupOf(ofBank('mid'), vorkath, 'Melee');
    expect(mid.slots.shield.pick).toMatchObject({ ownedId: ANTI_DRAGON_SHIELD, wikiRow: null });
    expect(mid.slots.shield.reason).toEqual(required('dragonfire', 'recommended'));
    expect(mid.blockers).toEqual([]);
    // On "Ranged" the shield stands in the wiki's own list, and is worn with its row there.
    const ranged = setupOf(ofBank('mid'), vorkath, 'Ranged');
    expect(ranged.slots.shield.pick).toMatchObject({ ownedId: ANTI_DRAGON_SHIELD, wikiRow: 2 });
    expect(ranged.slots.shield.reason).toEqual(required('dragonfire', 'recommended'));

    const late = setupOf(ofBank('late'), vorkath, 'Melee');
    expect(late.slots.shield.pick).toMatchObject({ ownedId: AVERNIC_DEFENDER, wikiRow: 1 });
    expect(late.slots.shield.reason).toEqual(reason('WIKI_TOP'));
    expect(late.blockers).toEqual([]);
  });

  it('boss setup: the Alchemical Hydra locks the feet', () => {
    const hydra = slayerBoss('alchemical-hydra').activity;

    for (const label of ['Ranged', 'Melee']) {
      const mid = setupOf(ofBank('mid'), hydra, label);
      expect(mid.slots.feet.pick, label).toMatchObject({ ownedId: BOOTS_OF_STONE, wikiRow: null });
      expect(mid.slots.feet.reason, label).toEqual(required(HEAT));
      expect(mid.blockers, label).toEqual([]);

      const early = setupOf(ofBank('early'), hydra, label);
      expect(said(early.blockers), label).toEqual([`Needed against ${HEAT}: ${BOOTS}. None was found in your synced bank. Not needed with Elite Kourend & Kebos Diary.`]);
      expect(early.slots.feet.reason.code, label).not.toBe('REQUIRED');
    }
    // Off task the boots are needed all the same.
    expect(setupOf(ofBank('mid'), hydra, 'Ranged', { onTask: false }).slots.feet.reason).toEqual(required(HEAT));
  });

  it('slayer setup: a general table of a combat class that cannot harm the monsters is shown last, and says so', () => {
    // slayer-combat-classes.json: Aviansies can only be harmed with ranged and magic, a halberd
    // or a salamander excepted (Slayer task/Aviansie); a Cave kraken takes no damage in melee,
    // not even from the Noxious halberd that reaches it (Slayer task/Cave krakens).
    const aviansies = task('Aviansie');
    const call = taskCall(aviansies, aviansies.variants[0]);
    const summaries = summariseVariants(ofBank('mid'), call);
    const flags = Object.fromEntries(summaries.map((summary) => [summary.label, [summary.avoid, summary.special]]));
    // The two melee tables stand where a special-purpose table stands, as the Wilderness table
    // does on a task that is not done there.
    expect(flags).toEqual({
      Melee: [true, false],
      'Melee (Hallowfell)': [true, false],
      'Magic (Barrage)': [false, false],
      Ranged: [false, false],
      'Ranged (Wilderness Slayer)': [true, false],
    });
    // The mid bank fills the "Melee" table best (10 of 11 slots); it is no longer the one shown first.
    const melee = summaries.find((summary) => summary.label === 'Melee');
    expect(melee.coverage).toBeGreaterThan(Math.max(...summaries.filter((summary) => !summary.avoid).map((summary) => summary.coverage)));
    expect(summaries.find((summary) => summary.isDefault).label).not.toMatch(/^Melee/);
    // The table says why, after what says that it is the general setup; the others say nothing of it.
    const cannot = 'The monsters of this task cannot be harmed with melee, except with a halberd or a salamander.';
    const meleeSetup = setupOf(ofBank('mid'), aviansies, 'Melee');
    expect(said(meleeSetup.notes).slice(0, 2)).toEqual(["The wiki has no gear table for Aviansie. This is the wiki's general Slayer setup.", cannot]);
    expect(said(setupOf(ofBank('mid'), aviansies, 'Melee', { mode: 'recommended' }).notes)).toContain(cannot);
    expect(said(setupOf(ofBank('mid'), aviansies, 'Ranged').notes)).not.toContain(cannot);
    expect(codes(setupOf(ofBank('mid'), aviansies, 'Magic (Barrage)').notes)).not.toContain('CLASS_CANNOT_HARM');
    // No "fits your synced bank best" for a table that is avoided either: it is not shown first.
    expect(meleeSetup.variantReason).toBeNull();

    // A Cave kraken: the melee tables, and nothing else, for the same reason, with no exception.
    const krakens = task('Cave Kraken');
    const avoided = summariseVariants(ofBank('mid'), taskCall(krakens, krakens.variants[0])).filter((summary) => summary.avoid).map((summary) => summary.label);
    expect(avoided).toEqual(['Melee', 'Melee (Hallowfell)', 'Ranged (Wilderness Slayer)']);
    expect(said(setupOf(ofBank('mid'), krakens, 'Melee (Hallowfell)').notes)).toContain('The monsters of this task cannot be harmed with melee.');

    // Every other task leaves the melee tables where they are, and a task the table does not
    // name says nothing of it.
    const trolls = summariseVariants(ofBank('mid'), taskCall(task('Banshees'), task('Banshees').variants[0]));
    expect(trolls.filter((summary) => summary.avoid).map((summary) => summary.label)).toEqual(['Ranged (Wilderness Slayer)']);
    // Without the table nothing is avoided for it.
    const bare = contextFor(accountWith({ bank: bank('mid') }), { combatClasses: null });
    expect(summariseVariants(bare, call).filter((summary) => summary.avoid).map((summary) => summary.label)).toEqual(['Ranged (Wilderness Slayer)']);
  });

  it("slayer setup: on Krystilia's task an example loadout of the task page written for the Wilderness opens first", () => {
    // Slayer task/Abyssal demons has three tables written for elsewhere and the example loadout
    // "Wilderness slayer cave". The fixtures have no such page: here the task page of Cave
    // Horrors without the general tables, its first example under that label, and a table.
    const horrors = task('Cave Horrors');
    const [first, ...others] = horrors.variants.filter((variant) => variant.kind === 'example');
    const own = ownTable('Cave Horrors', { weapon: ['Abyssal whip'], body: ['Fighter torso'], legs: ['Proselyte cuisse'] }).variants[0];
    const page = {
      ...horrors,
      variants: [{ ...own, label: 'Catacombs melee', tabLabel: 'Catacombs melee' }, { ...first, label: 'Wilderness slayer cave', tabLabel: 'Wilderness slayer cave' }, ...others],
    };
    const summaries = (master) => summariseVariants(ofBank('mid'), taskCall(page, page.variants[0], { master }));

    // For Krystilia the example is forced and shown first; for anyone else the table is.
    const hers = summaries('Krystilia');
    expect(hers.find((summary) => summary.isDefault)).toMatchObject({ label: 'Wilderness slayer cave', kind: 'example', forced: true });
    expect(summaries('Duradel').find((summary) => summary.isDefault)).toMatchObject({ label: 'Catacombs melee', kind: 'table' });
    expect(summaries(null).filter((summary) => summary.forced)).toEqual([]);

    // The setup shown first says why: the task must be done in the Wilderness. No VARIANT_DEFAULT,
    // which would say that it fits the bank best (D19); an example has no ranks anyway.
    const shown = setupOf(ofBank('mid'), page, 'Wilderness slayer cave', { master: 'Krystilia' });
    expect(shown.variantReason).toBeNull();
    expect(said(shown.notes)).toContain('Krystilia assigned this task, so it must be done in the Wilderness.');
    expect(shown.loadouts.length).toBeGreaterThan(0);
  });

  it("slayer setup: on Krystilia's task a Wilderness sceptre may fill the weapon slot", () => {
    const ACCURSED_SCEPTRE = 27665;
    const ACCURSED_SCEPTRE_UNCHARGED = 27662;
    const CRAWS_BOW = 22550;
    const TRIDENT_OF_THE_SEAS = 11905;
    // Greater demons, on the general magic table. Its weapon list names no sceptre, and the
    // bank holds nothing of it: the weapon is a fill.
    const demons = task('Greater Demons');
    const listed = ['weapon', 'twoHanded'].flatMap((list) => variantNamed(demons, 'Magic (Barrage)').gear.slots[list] ?? [])
      .flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts.map((alt) => alt.ref.wikiName))));
    expect(listed).toEqual(['Kodai wand', 'Nightmare staff', 'Ancient sceptre', 'Dragon hunter wand', 'Master wand', 'Blue Moon spear', 'Ancient staff']);
    const both = holding([ACCURSED_SCEPTRE, TRIDENT_OF_THE_SEAS]);
    const magicOrder = reason('FILL_STAT', { basis: 'magicOrder' });

    // From Krystilia the task is in the Wilderness, where the sceptre works: it comes first
    // among the magic weapons, before the trident of the curated order.
    const wilderness = setupOf(both, demons, 'Magic (Barrage)', { master: 'Krystilia' });
    expect(wilderness.slots.weapon.pick).toMatchObject({ ownedId: ACCURSED_SCEPTRE, name: 'Accursed sceptre', wikiRow: null });
    expect(wilderness.slots.weapon.reason).toEqual(magicOrder);
    // Row 8 is validated on the sceptre's page, so the bonus it gives there is said as well.
    expect(said(wilderness.slots.weapon.details)).toEqual([
      'Next by the same estimate: Trident of the Seas.',
      'In the Wilderness this gives 50% accuracy and damage while it is charged with revenant ether.',
    ]);
    expect(said(wilderness.notes)).toContain('Krystilia assigned this task, so it must be done in the Wilderness.');

    // From any other master, and where the master is not known, it does not work there: the
    // trident fills the slot, and the sceptre is passed over without a word: no list of the
    // table names it, and only a weapon that its targetAttribute row kept out is named.
    for (const master of ['Duradel', null]) {
      const elsewhere = setupOf(both, demons, 'Magic (Barrage)', { master });
      expect(elsewhere.slots.weapon.pick, String(master)).toMatchObject({ ownedId: TRIDENT_OF_THE_SEAS, wikiRow: null });
      expect(elsewhere.slots.weapon.reason, String(master)).toEqual(magicOrder);
      expect(elsewhere.slots.weapon.details, String(master)).toEqual([]);
      expect(skips(elsewhere.slots.weapon), String(master)).toEqual([['Kodai wand', 'NOT_FOUND'], ['Nightmare staff', 'NOT_FOUND'], ['Ancient sceptre', 'NOT_FOUND']]);
    }
    // The sceptre alone: worn on Krystilia's task, and no weapon at all off it.
    const alone = holding([ACCURSED_SCEPTRE]);
    expect(setupOf(alone, demons, 'Magic (Barrage)', { master: 'Krystilia' }).slots.weapon.pick).toMatchObject({ ownedId: ACCURSED_SCEPTRE });
    const empty = setupOf(alone, demons, 'Magic (Barrage)');
    expect(empty.slots.weapon.pick).toBeNull();
    expect(empty.slots.weapon.reason).toEqual(reason('KEEP_EMPTY', { why: 'nothingUseful' }));
    // An uncharged copy is worn with its warning, as any pick is.
    const uncharged = setupOf(holding([ACCURSED_SCEPTRE_UNCHARGED]), demons, 'Magic (Barrage)', { master: 'Krystilia' });
    expect(said(uncharged.slots.weapon.warnings)).toEqual(['Your Accursed sceptre (u) is Uncharged. Make it ready before use.']);
    // On the wiki's own Wilderness table the bows of the same row are listed, and worn either way.
    for (const master of ['Krystilia', 'Duradel']) {
      const bow = setupOf(holding([CRAWS_BOW]), demons, 'Ranged (Wilderness Slayer)', { master }).slots.weapon;
      expect(bow.pick, master).toMatchObject({ ownedId: CRAWS_BOW, wikiRow: 2 });
      expect(bow.reason.code, master).toBe('WIKI_RANK');
    }
  });

  // Every variant of every Slayer fixture activity for one bank, on task: what the summary of
  // a variant says against the setup behind it. → { tables, locked, missing, picks: [string],
  // blockers: [string] }: how many gear tables were compared, how many slots hold an item for
  // its row, how many rows the summaries report as missing, and one line per disagreement.
  // Built once per bank; the tests below read it.
  const runs = new Map();
  function agreement(bankName) {
    if (runs.has(bankName)) return runs.get(bankName);
    const ctx = ofBank(bankName);
    const run = { tables: 0, locked: 0, missing: 0, picks: [], blockers: [] };
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    for (const activity of slayerFixtureActivities()) {
      const base = taskCall(activity, null);
      const summaries = summariseVariants(ctx, base);
      if (!same(summaries.map((summary) => summary.id), activity.variants.map((variant) => variant.id))) run.blockers.push(`${activity.id}: the summaries are not those of its variants`);
      for (const variant of activity.variants) {
        const where = `${activity.id}, ${variant.id}`;
        const call = { ...base, variant, summaries };
        const summary = summaries.find((each) => each.id === variant.id);
        const result = buildSetup(ctx, call, 'bank');
        // What is missing: the same reasons, in both modes.
        if (!same(result.blockers, summary.missingRequired)) run.blockers.push(`${where}, bank`);
        if (!same(buildSetup(ctx, call, 'recommended').blockers, summary.missingRequired)) run.blockers.push(`${where}, recommended`);
        run.missing += summary.missingRequired.length;
        if (variant.kind !== 'table') continue;

        // The walk of a summary is the walk of the setup without its explanations.
        const { slots } = result;
        const walked = selectSlots(ctx, call, { explain: false });
        const picked = (from) => WORN_SLOTS.map((slot) => [from[slot].pick?.ownedId ?? null, from[slot].reason.code]);
        if (!same(picked(walked.slots), picked(slots))) run.picks.push(`${where}: the walk without explanations picks other items`);
        // And what the summary says of it is what the setup holds.
        const weapon = slots.weapon.pick;
        if (!same(summary.weapon, weapon === null ? null : { name: weapon.name, wikiRow: weapon.wikiRow })) run.picks.push(`${where}: the summary names another weapon`);
        const covered = coverageOf(Object.fromEntries(WORN_SLOTS.map((slot) => [slot, slots[slot].pick])), Object.keys(variant.gear.slots), walked.twoHanded);
        if (!same({ coverage: summary.coverage, filled: summary.filled, higher: summary.higher, listed: summary.listed }, covered)) run.picks.push(`${where}: the summary counts other slots`);
        run.tables += 1;
        run.locked += WORN_SLOTS.filter((slot) => slots[slot].reason.code === 'REQUIRED').length;
      }
    }
    runs.set(bankName, run);
    return run;
  }

  for (const bankName of BANKS) {
    it(`summariseVariants and buildSetup pick the same items for every Slayer fixture activity (${bankName} bank)`, () => {
      const run = agreement(bankName);

      expect(run.picks).toEqual([]);
      // 117 tasks, of which 115 have the five general tables, Trolls five tables of its own and
      // Kurask three; the Basilisk Knight three; Vorkath, the Alchemical Hydra and the Grotesque
      // Guardians two each (their other variants are example loadouts).
      // 115 * 5 + 5 + 3 + 3 + 2 + 2 + 2 = 592 tables.
      expect(run.tables).toBe(592);
    });
  }

  it('summariseVariants and buildSetup pick the same items: the slots that hold an item for its row', () => {
    // Per bank, by the rows:
    //   dragonfire (row 28): 7 categories * 5 tables + Vorkath's 2, for the early and the mid bank   37 each
    //   Banshees: the Earmuffs of the early bank, the helmet of the mid and the late bank            5 each
    //   Wall Beasts: the Spiny helmet of the early bank, the helmet of the mid and the late bank     5 each
    //   Aberrant Spectres, Dust Devils, Smoke Devils: the helmet of the mid and the late bank       15 each
    //   Basilisks: the Mirror shield of the early and the mid bank, 5 tables and the Knight's 3      8 each
    //   Cockatrice: the same shield                                                                  5 each
    //   Hydras and Drakes: the Boots of stone of the mid bank, and on the Alchemical Hydra's 2      12
    //   Skeletal Wyverns and Fossil Island Wyverns: the Dragonfire ward of the late bank            10
    //   Turoth (2 ranged tables) and Kurask (1): the Broad bolts of the mid bank                     3
    expect(Object.fromEntries(BANKS.map((bankName) => [bankName, agreement(bankName).locked]))).toEqual({
      early: 37 + 5 + 5 + 8 + 5,
      mid: 37 + 5 + 5 + 15 + 8 + 5 + 12 + 3,
      late: 5 + 5 + 15 + 10,
      edge: 0,
    });
  });

  it('summariseVariants and buildSetup agree on what is missing', () => {
    for (const bankName of BANKS) expect(agreement(bankName).blockers, bankName).toEqual([]);
    // Not vacuous: the banks miss much of what the tasks ask for, the edge bank most.
    const missing = Object.fromEntries(BANKS.map((bankName) => [bankName, agreement(bankName).missing]));
    for (const bankName of BANKS) expect(missing[bankName], bankName).toBeGreaterThan(50);
    expect(missing.edge).toBeGreaterThan(missing.mid);

    // While the bank is unknown no summary calls anything missing.
    const unknown = contextFor(accountWith({}));
    for (const activity of slayerFixtureActivities()) {
      expect(summariseVariants(unknown, taskCall(activity, null)).flatMap((summary) => summary.missingRequired), activity.id).toEqual([]);
    }
  });
});
