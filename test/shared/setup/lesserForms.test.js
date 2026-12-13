// The lesser forms of a listed item (src/shared/setup/lesserForms.js): what the bank holds of it before its
// upgrade, where the wiki's list names the upgraded one. The tables are written by hand, the banks invented.
import { describe, expect, it } from 'vitest';
import { LESSER_FORMS } from '../../../src/shared/data/lesser-forms.js';
import { buildGearOrder } from '../../../src/shared/setup/better.js';
import { buildSetup, checkSetup } from '../../../src/shared/setup/buildSetup.js';
import { coverageOf } from '../../../src/shared/setup/coverage.js';
import { formsFor } from '../../../src/shared/setup/lesserForms.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { riskProfile } from '../../../src/shared/setup/risk.js';
import { accountWith, callFor, contextFor, index, syntheticLoadouts, syntheticTables } from './data.js';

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
function worn(slots, held, { label = 'Melee', task = ON_TASK, order = null, risk = null, activity: changes = {} } = {}) {
  const activity = { ...syntheticTables([{ label, slots }]), ...changes };
  const ctx = contextFor(Array.isArray(held) ? holding(...held) : held, order === null ? {} : { gearOrder: order });
  const call = callFor(activity, activity.variants[0], risk === null ? task : { ...task, zone: 'in', wilderness: true });
  if (risk !== null) call.risk = riskProfile(call, risk);
  const result = buildSetup(ctx, call, 'bank');
  return { slot: (name) => result.slots[name], result, problems: () => checkSetup(result, ctx, call) };
}
const MELEE = { weapon: ['Abyssal whip'], head: ['Slayer helmet (i)', 'Black mask (i)', 'Neitiznot faceguard'] };
const RANGED = { weapon: ['Toxic blowpipe'], head: ['Slayer helmet (i)', 'Armadyl helmet'] };
const MAGIC = { weapon: ['Trident of the Swamp'], head: ['Slayer helmet (i)', 'Ancestral hat'] };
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

const cell = (name) => `[[File:${name}.png|link=${name}]] [[${name}]]`;
// n lists of one slot with these names, the best first.
const lists = (n, slot, ...names) => Array.from({ length: n }, () => ({ slots: { [slot]: names.map(cell) } }));
const ordered = (tables) => buildGearOrder(tables, (name) => index().equipmentIdsOfName(name));
const ids = (...names) => names.map((name) => (typeof name === 'number' ? name : index().equipmentIdsOfName(name)[0]));
const NO_TASK = { onTask: false };
const form = (slots, held, more = {}) => worn(slots, ids(...held), { task: NO_TASK, label: 'Ranged', ...more });
const MASORI = { weapon: ['Toxic blowpipe'], head: ['Masori mask (f)', 'Armadyl helmet'], body: ['Masori body (f)', 'Armadyl chestplate'], legs: ['Masori chaps (f)', 'Armadyl chainskirt'] };
const BANK = ['Toxic blowpipe', 'Masori mask', 'Masori body', 'Masori chaps', 'Armadyl helmet', 'Armadyl chestplate', 'Armadyl chainskirt'];
const ORDER = ordered([
  ...lists(24, 'head', 'Masori mask (f)', 'Armadyl helmet'),
  ...lists(4, 'head', 'Masori mask', 'Armadyl helmet'),
  ...lists(16, 'shield', 'Arcane spirit shield', "Elidinis' ward"),
  ...lists(3, 'shield', "Elidinis' ward", 'Arcane spirit shield'),
  ...lists(6, 'shield', "Elidinis' ward", "Mage's book"),
  ...lists(11, 'shield', 'Tome of Fire', "Elidinis' ward"),
  ...lists(20, 'ring', 'Berserker ring (i)', 'Warrior ring (i)', 'Brimstone ring'),
  ...lists(8, 'neck', 'Amulet of torture', 'Salve amulet'),
]);

describe('lesser forms: what an item was before its upgrade', () => {
  it('stands directly below the listed form, above the next row, and says so', () => {
    const { slot, result, problems } = form(MASORI, BANK, { order: ORDER });
    for (const [name, lesser] of [['head', 'Masori mask'], ['body', 'Masori body'], ['legs', 'Masori chaps']]) {
      expect(slot(name).pick).toMatchObject({ name: lesser, wikiRow: 1, wikiTier: 1, lesser: `${lesser} (f)` });
      expect(slot(name).reason).toEqual(reason('LESSER_FORM', { other: `${lesser} (f)`, row: 1, of: 2, betterNotFound: [`${lesser} (f)`] }));
      expect(slot(name).details).toEqual([]);
    }
    expect(reasonSentence(slot('body').reason)).toBe('A lesser form of Masori body (f), wiki choice 1 of 2 for this slot. Not found in your synced bank: Masori body (f).');
    // It counts one tier less than the listed form.
    const picks = Object.fromEntries(Object.entries(result.slots).map(([name, { pick }]) => [name, pick]));
    const covered = coverageOf(picks, Object.keys(MASORI), true);
    expect(covered).toMatchObject({ filled: 4, higher: 0, listed: 4 });
    expect(covered.coverage).toBeCloseTo((3 + 3 * 0.95) / 6, 10);
    expect(problems()).toEqual([]);
  });

  it('is checked against a list with a row of text below it', () => {
    const { slot, problems } = form({ ...MASORI, body: ['Masori body (f)', "Black d'hide body", 'text:Any body with a ranged bonus'] }, BANK, { order: ORDER });
    expect(slot('body').pick.name).toBe('Masori body');
    expect(problems()).toEqual([]);
  });

  it('stands below what the wiki writes as equal to the listed form', () => {
    const { slot, problems } = form({ ...MASORI, body: ['Masori body (f) / Armadyl chestplate', 'Black d\'hide body'] }, BANK, { order: ORDER });
    expect(slot('body').pick).toMatchObject({ name: 'Armadyl chestplate', wikiRow: 1 });
    expect(slot('legs').pick.name).toBe('Masori chaps');
    expect(problems()).toEqual([]);
  });

  it('not where the listed form is held, nor in the place of one the list names itself', () => {
    expect(form(MASORI, [...BANK, 'Masori body (f)']).slot('body').pick).toMatchObject({ name: 'Masori body (f)', wikiRow: 1 });
    const own = form({ ...MASORI, body: ['Masori body (f)', 'Armadyl chestplate', 'Masori body'] }, BANK);
    expect(own.slot('body').pick).toMatchObject({ name: 'Armadyl chestplate', wikiRow: 2 });
    expect(own.problems()).toEqual([]);
  });

  it("gives way to what the wiki's order places above it, and to what is better in every bonus", () => {
    const shield = ["Elidinis' ward (f)", 'Arcane spirit shield', 'Tome of Fire', "Mage's book"];
    const inHand = (weapon, ...held) => {
      const each = form({ weapon: [weapon], shield }, [weapon, "Elidinis' ward", ...held], { label: 'Magic', order: ORDER });
      expect(each.problems()).toEqual([]);
      return each.slot('shield').pick;
    };
    expect(inHand('Trident of the Swamp', 'Arcane spirit shield', "Mage's book")).toMatchObject({ name: 'Arcane spirit shield', wikiRow: 2 });
    expect(inHand('Trident of the Swamp', "Mage's book")).toMatchObject({ name: "Elidinis' ward", wikiRow: 1 });
    // The Tome of Fire helps the spells of fire alone, and a trident casts none.
    expect(inHand('Trident of the Swamp', 'Tome of Fire').name).toBe("Elidinis' ward");
    expect(inHand("Ahrim's staff", 'Tome of Fire').name).toBe('Tome of Fire');

    const ring = ['Berserker ring (i)', 'Warrior ring (i)', 'Brimstone ring'];
    const rings = (...held) => form({ weapon: ['Abyssal whip'], ring }, ['Abyssal whip', 'Berserker ring', ...held], { label: 'Melee', order: ORDER });
    expect(rings('Warrior ring (i)').slot('ring').pick).toMatchObject({ name: 'Berserker ring', lesser: 'Berserker ring (i)' });
    // As much strength, and accuracy besides: no list names the plain ring beside it.
    expect(rings('Brimstone ring').slot('ring').pick).toMatchObject({ name: 'Brimstone ring', wikiRow: 3 });
    expect(rings('Brimstone ring').problems()).toEqual([]);
    // What has no bonuses at all is worn for what it does, and the lists say where that stands.
    const light = (more) => form({ weapon: ['Abyssal whip'], ring: ['Berserker ring (i)', 'Lightbearer'] }, ['Abyssal whip', 'Berserker ring', 'Lightbearer'], { label: 'Melee', order: ordered(more) });
    expect(light(lists(2, 'ring', 'Lightbearer', 'Berserker ring')).slot('ring').pick.name).toBe('Lightbearer');
    expect(light(lists(9, 'ring', 'Berserker ring (i)', 'Lightbearer')).slot('ring').pick.name).toBe('Berserker ring');
    // The plain Ring of the gods has half the prayer, and nothing for the fight, but a table for prayer asks for it.
    const gods = (label) => form({ weapon: ['Abyssal whip'], ring: ['Ring of the gods (i)', 'Brimstone ring'] }, ['Abyssal whip', 'Ring of the gods', 'Brimstone ring'], { label, order: ORDER });
    expect(gods('Melee').slot('ring').pick.name).toBe('Brimstone ring');
    expect(gods('Melee (Prayer bonus)').slot('ring').pick).toMatchObject({ name: 'Ring of the gods', lesser: 'Ring of the gods (i)' });
    expect([...gods('Melee').problems(), ...gods('Melee (Prayer bonus)').problems()]).toEqual([]);
    // In a table for a tank the armour that keeps off more: the plates are what the plain Masori body lacks.
    const tank = form(MASORI, BANK, { label: 'Ranged Tank', order: ORDER });
    expect(tank.slot('body').pick.name).toBe('Armadyl chestplate');
    expect(tank.problems()).toEqual([]);
    // With a bow in hand a ring for melee is no lesser form of anything.
    const bow = form({ weapon: ['Abyssal whip', 'Toxic blowpipe'], ring }, [TOXIC_BLOWPIPE, 'Berserker ring', 'Archers ring'], { label: 'Melee', order: ORDER });
    expect(bow.slot('ring').pick).toMatchObject({ name: 'Archers ring', wikiRow: null });
    expect(bow.problems()).toEqual([]);
  });

  it('takes no place from a set that is worn whole without it', () => {
    const slots = { weapon: ['Bow of Faerdhinen (c)'], head: ['Masori mask (f)', 'Crystal helm'], body: ['Masori body (f)', 'Crystal body'], legs: ['Masori chaps (f)', 'Crystal legs'] };
    const bow = ['Bow of Faerdhinen (c)', 'Crystal helm', 'Crystal body', 'Crystal legs', 'Masori mask', 'Masori body', 'Masori chaps'];
    const { slot, problems } = form(slots, bow, { order: ORDER });
    expect(['head', 'body', 'legs'].map((name) => slot(name).pick.name)).toEqual(['Crystal helm', 'Crystal body', 'Crystal legs']);
    expect(problems()).toEqual([]);
  });

  it('the god of the dungeon comes first', () => {
    const { slot, problems } = form(MASORI, BANK, { order: ORDER, activity: { id: 'boss:kreearra' } });
    expect(['head', 'body', 'legs'].map((name) => slot(name).pick.name)).toEqual(['Armadyl helmet', 'Armadyl chestplate', 'Armadyl chainskirt']);
    expect(problems()).toEqual([]);
  });

  it('a Salve amulet is worn for what it does against the undead, whatever the order of the amulets', () => {
    const neck = ['Salve amulet(ei)', 'Amulet of torture'];
    const undead = (label, weapon, ...held) => form({ weapon: [weapon], neck }, [weapon, 'Amulet of torture', 'Necklace of anguish', ...held], { label, order: ORDER });
    expect(undead('Melee', 'Abyssal whip', 'Salve amulet').slot('neck').pick).toMatchObject({ name: 'Salve amulet', lesser: 'Salve amulet(ei)' });
    const same = undead('Melee', 'Abyssal whip', 'Salve amulet (e)', 'Salve amulet(i)');
    expect(same.slot('neck').reason).toEqual(reason('WIKI_TOP'));
    expect(reasonSentence(same.slot('neck').details[0])).toBe("Your Salve amulet (e) counts as the wiki's Salve amulet(ei): against the undead it gives the same bonus in melee.");
    expect(same.problems()).toEqual([]);
    expect(undead('Ranged', 'Toxic blowpipe', 'Salve amulet (e)').slot('neck').pick.name).not.toMatch(/Salve/);
    expect(undead('Ranged', 'Toxic blowpipe', 'Salve amulet(i)').slot('neck').pick).toMatchObject({ name: 'Salve amulet(i)', lesser: 'Salve amulet(ei)' });
  });

  it('checkSetup: a lesser form of what is held, of what the row does not name, or below what stands higher, is found', () => {
    const say = (change, held = BANK, slots = MASORI) => {
      const { result, problems } = form(slots, held, { order: ORDER });
      change(result.slots);
      return problems();
    };
    expect(say(({ body }) => { body.reason.params.row = 2; })).toEqual(expect.arrayContaining([expect.stringMatching(/^body: Masori body is worn as a lesser form, and the reason does not say of what/)]));
    expect(say(({ body }) => { body.pick.wikiRow = 2; body.reason.params.row = 2; })).toEqual(expect.arrayContaining([expect.stringMatching(/^body: Masori body stands at wiki choice 2, which does not name it/)]));
    expect(say(({ body }) => { body.pick.lesser = 'Masori mask (f)'; body.reason.params.other = 'Masori mask (f)'; })).not.toEqual([]);
    const shield = { weapon: ['Trident of the Swamp'], shield: ["Elidinis' ward (f)", 'Arcane spirit shield'] };
    expect(say((slots) => {
      slots.shield = { ...slots.shield, reason: reason('LESSER_FORM', { other: "Elidinis' ward (f)", row: 1, of: 2, betterNotFound: ["Elidinis' ward (f)"] }), pick: { ...slots.shield.pick, name: "Elidinis' ward", ownedId: ids("Elidinis' ward")[0], itemId: ids("Elidinis' ward")[0], wikiRow: 1, wikiTier: 1, lesser: "Elidinis' ward (f)" } };
    }, ['Trident of the Swamp', 'Arcane spirit shield', "Elidinis' ward"], shield)).toEqual(expect.arrayContaining([expect.stringMatching(/^shield: Elidinis' ward is worn as a lesser form of Elidinis' ward \(f\), and Arcane spirit shield stands above it/)]));
  });
});

describe('lesser forms: in the place of a lower row', () => {
  it('a form that hits like the upgraded one is counted as that one where too few lists name it', () => {
    const slots = { weapon: ['Toxic blowpipe'], head: ['Crystal helm', 'Armadyl helmet'] };
    const { slot, problems } = form(slots, ['Toxic blowpipe', 'Masori mask', 'Armadyl helmet'], { order: ORDER });
    expect(slot('head').pick).toMatchObject({ name: 'Masori mask', wikiRow: null, above: { name: 'Armadyl helmet', row: 2 } });
    expect(slot('head').reason).toEqual(reason('WIKI_ABOVE', { other: 'Armadyl helmet', row: 2, of: 2, lists: 24, shared: 24, like: 'Masori mask (f)' }));
    expect(reasonSentence(slot('head').reason)).toBe("Not on the wiki's list for this setup. Worn instead of wiki choice 2, Armadyl helmet: it hits as hard as Masori mask (f), which the wiki places higher in 24 of the 24 lists that name both.");
    expect(problems()).toEqual([]);
    slot('head').reason.params.lists = 4;
    expect(problems()).toEqual([expect.stringMatching(/^head: Masori mask is said to stand higher in 4 of 24 lists, and it does in 24 of 24/)]);
  });

  it('not a form that hits less hard', () => {
    const slots = { weapon: ['Abyssal whip'], ring: ['Ultor ring', 'Warrior ring (i)'] };
    const { slot } = form(slots, ['Abyssal whip', 'Berserker ring', 'Warrior ring (i)'], { label: 'Melee', order: ORDER });
    expect(slot('ring').pick).toMatchObject({ name: 'Warrior ring (i)', wikiRow: 2 });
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

describe('lesser forms: in an inventory', () => {
  // A melee table that packs a magic switch, and a magic table whose list names the imbued helmet. The bank holds the
  // imbued mask, which the magic table wears on a task, and neither the hat nor the helmet.
  const page = (melee) => syntheticLoadouts([
    { label: 'Melee', slots: { weapon: ['Abyssal whip'], head: melee }, grids: [{ label: 'Melee/Mage', cells: ['Trident of the Swamp', 'Ancestral hat', 'Shark'] }] },
    { label: 'Magic', slots: MAGIC },
  ]);
  const held = [ABYSSAL_WHIP, TRIDENT_OF_THE_SWAMP, BLACK_MASK_I, NEITIZNOT_FACEGUARD];
  const hat = (melee, task = ON_TASK) => {
    const activity = page(melee);
    const ctx = contextFor(holding(...held));
    const call = callFor(activity, activity.variants[0], task);
    const result = buildSetup(ctx, call, 'bank');
    return { result, cell: result.inventories[0].cells[1], problems: checkSetup(result, ctx, call) };
  };

  it('on a task the imbued mask stands in for the magic switch of the hat, and the check agrees', () => {
    const { result, cell, problems } = hat(['Torva full helm', 'Neitiznot faceguard']);
    expect(result.slots.head.pick).toMatchObject({ ownedId: NEITIZNOT_FACEGUARD });
    expect(cell.standIn).toMatchObject({ ownedId: BLACK_MASK_I, cls: null });
    expect(problems).toEqual([]);    // Off a task it does nothing for Magic.
    const off = hat(['Torva full helm', 'Neitiznot faceguard'], { onTask: false, taskName: null, category: null });
    expect(off.cell.standIn?.ownedId).not.toBe(BLACK_MASK_I);
    expect(off.problems).toEqual([]);
  });

  it('where the setup wears it, the mask covers the hat, and the check agrees', () => {
    const { result, cell, problems } = hat(['Slayer helmet (i)', 'Neitiznot faceguard']);
    expect(result.slots.head.pick).toMatchObject({ ownedId: BLACK_MASK_I });
    expect(cell.coveredBy).toMatchObject({ ownedId: BLACK_MASK_I, by: 'worn' });
    expect(problems).toEqual([]);
  });
});
