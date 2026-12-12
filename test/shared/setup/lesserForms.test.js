// The lesser forms of a listed item (src/shared/setup/lesserForms.js): what the bank holds of it before its
// upgrade, where the wiki's list names the upgraded one. The tables are written by hand, the banks invented.
import { describe, expect, it } from 'vitest';
import { LESSER_FORMS } from '../../../src/shared/data/lesser-forms.js';
import { buildSetup, checkSetup } from '../../../src/shared/setup/buildSetup.js';
import { formsFor } from '../../../src/shared/setup/lesserForms.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { riskProfile } from '../../../src/shared/setup/risk.js';
import { accountWith, callFor, contextFor, syntheticTables } from './data.js';

const ABYSSAL_WHIP = 4151;
const TOXIC_BLOWPIPE = 12926;
const TRIDENT_OF_THE_SWAMP = 12899;
const SLAYER_HELMET = 11864;
const BLACK_SLAYER_HELMET = 19639;
const SLAYER_HELMET_I = 11865;
const BLACK_MASK = 8901;
const BLACK_MASK_I = 11774;
const NEITIZNOT_FACEGUARD = 24271;
const ARMADYL_HELMET = 11826;
const ANCESTRAL_HAT = 21018;

const holding = (...ids) => accountWith({ bank: ids.map((id) => ({ id, qty: 1 })) });
const ON_TASK = { onTask: true, taskName: 'Abyssal demons', category: 'Abyssal Demons' };
// One table of a page with a bank, on a Slayer task. → { slot(name), result, problems }
function worn(slots, held, { label = 'Melee', task = ON_TASK, order = null, risk = null } = {}) {
  const activity = syntheticTables([{ label, slots }]);
  const ctx = contextFor(Array.isArray(held) ? holding(...held) : held, order === null ? {} : { gearOrder: order });
  const call = callFor(activity, activity.variants[0], risk === null ? task : { ...task, zone: 'in', wilderness: true });
  if (risk !== null) call.risk = riskProfile(call, risk);
  const result = buildSetup(ctx, call, 'bank');
  return { slot: (name) => result.slots[name], result, problems: () => checkSetup(result, ctx, call) };
}
const MELEE = { weapon: ['Abyssal whip'], head: ['Slayer helmet (i)', 'Black mask (i)', 'Neitiznot faceguard'] };
const RANGED = { weapon: ['Toxic blowpipe'], head: ['Slayer helmet (i)', 'Armadyl helmet'] };
const MAGIC = { weapon: ['Trident of the swamp'], head: ['Slayer helmet (i)', 'Ancestral hat'] };
const codesOf = (slot) => slot.details.map((detail) => detail.code);

describe('lesser forms: the headgear of a Slayer task', () => {
  it('in melee the plain Slayer helmet meets the imbued one of the list, and says why', () => {
    const { slot, problems } = worn(MELEE, [ABYSSAL_WHIP, SLAYER_HELMET, NEITIZNOT_FACEGUARD]);

    expect(slot('head').pick).toMatchObject({ name: 'Slayer helmet', ownedId: SLAYER_HELMET, wikiRow: 1, wikiTier: 1 });
    expect(slot('head').reason).toEqual(reason('WIKI_TOP'));
    // The imbued one is not called missing: what is worn does the same.
    expect(slot('head').skipped).toEqual([]);
    const said = reason('SAME_FORM', { ownedName: 'Slayer helmet', wikiName: 'Slayer helmet (i)', cls: 'melee', where: 'task' });
    expect(slot('head').details).toContainEqual(said);
    expect(reasonSentence(said)).toBe("Your Slayer helmet counts as the wiki's Slayer helmet (i): on a Slayer task it gives the same bonus in melee.");
    expect(codesOf(slot('head'))).toContain('EFFECT');
    expect(codesOf(slot('head'))).not.toContain('WIKI_EQUIVALENT');
    expect(problems()).toEqual([]);
  });

  it('so does one of another colour, and a Black mask for the imbued mask of the second row', () => {
    const colour = worn(MELEE, [ABYSSAL_WHIP, BLACK_SLAYER_HELMET, NEITIZNOT_FACEGUARD]);
    expect(colour.slot('head').pick).toMatchObject({ ownedId: BLACK_SLAYER_HELMET, wikiRow: 1 });
    expect(colour.problems()).toEqual([]);

    const mask = worn(MELEE, [ABYSSAL_WHIP, BLACK_MASK, NEITIZNOT_FACEGUARD]);
    expect(mask.slot('head').pick).toMatchObject({ ownedId: BLACK_MASK, wikiRow: 2 });
    expect(mask.slot('head').reason).toEqual(reason('WIKI_RANK', { row: 2, of: 3, tier: 1, betterNotFound: ['Slayer helmet (i)'] }));
    expect(mask.slot('head').details).toContainEqual(reason('SAME_FORM', { ownedName: 'Black mask (10)', wikiName: 'Black mask (i)', cls: 'melee', where: 'task' }));
    expect(codesOf(mask.slot('head'))).not.toContain('WIKI_EQUAL_ALT');
    expect(mask.problems()).toEqual([]);
  });

  it('where the list names no mask, one counts as the helmet that is made from it', () => {
    const head = ['Slayer helmet (i)', 'Neitiznot faceguard'];
    const plain = worn({ ...MELEE, head }, [ABYSSAL_WHIP, BLACK_MASK, NEITIZNOT_FACEGUARD]);
    expect(plain.slot('head').pick).toMatchObject({ ownedId: BLACK_MASK, wikiRow: 1 });
    expect(plain.problems()).toEqual([]);

    const imbued = worn(RANGED, [TOXIC_BLOWPIPE, BLACK_MASK_I, ARMADYL_HELMET], { label: 'Ranged' });
    expect(imbued.slot('head').pick).toMatchObject({ ownedId: BLACK_MASK_I, wikiRow: 1 });
    expect(reasonSentence(imbued.slot('head').details.find((each) => each.code === 'SAME_FORM')))
      .toBe("Your Black mask (10) (i) counts as the wiki's Slayer helmet (i): on a Slayer task it gives the same bonus with Ranged.");
    expect(imbued.problems()).toEqual([]);
  });

  it('the imbued one comes first where both are held, however many plain ones there are', () => {
    const bank = accountWith({ bank: [{ id: ABYSSAL_WHIP, qty: 1 }, { id: SLAYER_HELMET, qty: 3 }, { id: SLAYER_HELMET_I, qty: 1 }] });
    const { slot } = worn(MELEE, bank);
    expect(slot('head').pick).toMatchObject({ ownedId: SLAYER_HELMET_I, wikiRow: 1 });
    expect(codesOf(slot('head'))).not.toContain('SAME_FORM');
  });

  it.each([
    ['Ranged', RANGED, TOXIC_BLOWPIPE, ARMADYL_HELMET],
    ['Magic', MAGIC, TRIDENT_OF_THE_SWAMP, ANCESTRAL_HAT],
  ])('not in %s, where the plain one gives nothing', (label, slots, weapon, other) => {
    const { slot, problems } = worn(slots, [weapon, SLAYER_HELMET, BLACK_MASK, other], { label });
    expect(slot('head').pick).toMatchObject({ ownedId: other, wikiRow: 2 });
    expect(slot('head').skipped.map((skip) => skip.ref.wikiName)).toEqual(['Slayer helmet (i)']);
    expect(problems()).toEqual([]);
  });

  it('the weapon in hand says whether it is melee, not the table', () => {
    // A bow from a lower row of a table for melee: the plain helmet gives it nothing.
    const { slot } = worn({ ...MELEE, weapon: ['Abyssal whip', 'Toxic blowpipe'] }, [TOXIC_BLOWPIPE, SLAYER_HELMET, NEITIZNOT_FACEGUARD]);
    expect(slot('weapon').pick.ownedId).toBe(TOXIC_BLOWPIPE);
    expect(slot('head').pick.ownedId).toBe(NEITIZNOT_FACEGUARD);
  });

  it.each([[false], ['unknown']])('not off task (%s), and the list is spoken of once', (onTask) => {
    const { slot, problems } = worn(MELEE, [ABYSSAL_WHIP, SLAYER_HELMET, BLACK_MASK, NEITIZNOT_FACEGUARD], { task: { onTask } });
    expect(slot('head').pick).toMatchObject({ ownedId: NEITIZNOT_FACEGUARD, wikiRow: 3 });
    expect(slot('head').skipped.map((skip) => skip.ref.wikiName)).toEqual(['Slayer helmet (i)', 'Black mask (i)']);
    expect(problems()).toEqual([]);
  });

  it('not under the Wilderness rule, where a place of the three is given for the bonuses of an item', () => {
    const bank = [TRIDENT_OF_THE_SWAMP, BLACK_MASK_I, ANCESTRAL_HAT];
    const kept = worn(MAGIC, bank, { label: 'Magic', risk: {} });
    expect(kept.slot('head').pick).toMatchObject({ ownedId: ANCESTRAL_HAT });
    expect(kept.problems()).toEqual([]);
    const off = worn(MAGIC, bank, { label: 'Magic', risk: { wildernessRiskOff: ['boss:synthetic'] } });
    expect(off.slot('head').pick).toMatchObject({ ownedId: BLACK_MASK_I, wikiRow: 1 });
    expect(off.problems()).toEqual([]);
  });

  it('checkSetup: a plain form in the place of an imbued one that is held, or without the sentence, is found', () => {
    const { result, problems } = worn(MELEE, [ABYSSAL_WHIP, SLAYER_HELMET, NEITIZNOT_FACEGUARD]);
    result.slots.head.details = result.slots.head.details.filter((each) => each.code !== 'SAME_FORM');
    expect(problems()).toEqual(expect.arrayContaining([expect.stringMatching(/^head: Slayer helmet stands at wiki choice 1, which does not name it/)]));

    const ranged = worn(RANGED, [TOXIC_BLOWPIPE, SLAYER_HELMET, ARMADYL_HELMET], { label: 'Ranged' });
    const { head } = ranged.result.slots;
    head.pick = { ...head.pick, ownedId: SLAYER_HELMET, name: 'Slayer helmet', wikiRow: 1, wikiTier: 1 };
    head.reason = reason('WIKI_TOP');
    head.details = [reason('SAME_FORM', { ownedName: 'Slayer helmet', wikiName: 'Slayer helmet (i)', cls: 'ranged', where: 'task' })];
    expect(ranged.problems()).toEqual(expect.arrayContaining([expect.stringMatching(/^head: Slayer helmet counts as Slayer helmet \(i\), .*ranged/)]));
  });
});

describe('lesser forms: the table', () => {
  it('names each pair once, with its wiki page', () => {
    const keys = LESSER_FORMS.map(({ of, form }) => `${of} > ${form}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const row of LESSER_FORMS) expect(row.source, row.form).toMatch(/^https:\/\/oldschool\.runescape\.wiki\/w\//);
  });

  it('a form the list names itself stands where the list has it', () => {
    const ctx = contextFor(holding(BLACK_MASK_I));
    const of = (listed) => formsFor(ctx, [SLAYER_HELMET_I], new Set(listed)).map(({ form }) => form);
    expect(of([SLAYER_HELMET_I])).toEqual(['Slayer helmet', 'Black mask (i)', 'Black mask']);
    expect(of([SLAYER_HELMET_I, BLACK_MASK_I])).toEqual(['Slayer helmet']);
  });
});
