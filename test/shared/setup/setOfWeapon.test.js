// The set of the weapon in hand (src/shared/setup/setOfWeapon.js, select.js): a Bow of Faerdhinen with the
// crystal armour the bank holds, where the wiki's lists leave its slots open or the note on the bow asks for
// it, and the note as a condition on the bow where the bank has no such armour. The tables are written by
// hand; the items are those of the slices, the banks invented.
import { describe, expect, it } from 'vitest';
import { buildSetup, checkSetup } from '../../../src/shared/setup/buildSetup.js';
import { conditionsFromText } from '../../../src/shared/setup/conditions.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { accountWith, callFor, contextFor, index, syntheticTables } from './data.js';

// Of the versions of an item the one that has its plain name: a bow that is charged.
const idOf = (name) => index().equipmentIdsOfName(name).find((id) => index().nameOf(id) === name);
const FULL = ['Crystal helm', 'Crystal body', 'Crystal legs'];
const BOW = 'Bow of Faerdhinen';
const ARMOUR = ['head', 'body', 'legs'];

// One table of a page with a bank of one of each name. → { ctx, call, result, worn: { [slot]: name } }
function setup(slots, held, { label = 'Ranged', call: more = {} } = {}) {
  const activity = syntheticTables([{ label, slots }]);
  const ctx = contextFor(accountWith({ bank: held.map((name) => ({ id: idOf(name), qty: 1 })) }));
  const call = { ...callFor(activity, activity.variants[0], more) };
  const result = buildSetup(ctx, call, 'bank');
  expect(checkSetup(result, ctx, call)).toEqual([]);
  return { ctx, call, result, worn: Object.fromEntries(Object.entries(result.slots).map(([slot, { pick }]) => [slot, pick?.name ?? null])) };
}
const armourOf = ({ worn }) => ARMOUR.map((slot) => worn[slot]);
const bow = (note) => `${BOW} [${note}]`;

describe('setOfWeapon: the armour a bow is worn with', () => {
  it('setOfWeapon: the open slots of a crystal bow wear the crystal armour of the bank, before stronger armour', () => {
    const held = [BOW, ...FULL, 'Masori mask (f)', 'Masori body (f)', 'Masori chaps (f)'];
    const room = setup({ weapon: ["Tumeken's shadow", BOW] }, held, { label: 'Magic' });
    expect(armourOf(room)).toEqual(FULL);
    expect(room.result.slots.body.reason).toEqual(reason('SET_PIECE', { set: 'crystal armour' }));
    expect(room.result.slots.body.pick).toMatchObject({ wikiRow: null });
    // With another weapon in hand the armour has no bonus, and with a piece missing the bank has no set.
    expect(armourOf(setup({ weapon: ['Twisted bow'] }, ['Twisted bow', 'Dragon arrow', ...held]))).toEqual(['Masori mask (f)', 'Masori body (f)', 'Masori chaps (f)']);
    expect(armourOf(setup({ weapon: [BOW] }, held.filter((name) => name !== 'Crystal legs')))).toEqual(['Masori mask (f)', 'Masori body (f)', 'Masori chaps (f)']);
  });

  it('setOfWeapon: what the list gives stays, and an open slot beside a named piece wears the third', () => {
    const held = [BOW, ...FULL, "Karil's coif", 'Armadyl chestplate', 'Armadyl chainskirt'];
    // The list gives the body and the legs, and names no piece.
    expect(armourOf(setup({ weapon: [BOW], body: ['Armadyl chestplate'], legs: ['Armadyl chainskirt'] }, held))).toEqual(["Karil's coif", 'Armadyl chestplate', 'Armadyl chainskirt']);
    // It names the body and the legs above what is worn, and leaves the head open off task.
    const gargoyles = { weapon: [BOW], head: ['Slayer helmet (i)'], body: ['Masori body (f)', 'Crystal body', 'Armadyl chestplate'], legs: ['Masori chaps (f)', 'Crystal legs', 'Armadyl chainskirt'] };
    expect(armourOf(setup(gargoyles, held))).toEqual(FULL);
    // Below what is worn they stand for who lacks that.
    const below = { ...gargoyles, body: ['Masori body (f)', 'Armadyl chestplate', 'Crystal body'], legs: ['Masori chaps (f)', 'Armadyl chainskirt', 'Crystal legs'] };
    expect(armourOf(setup(below, held))).toEqual(["Karil's coif", 'Armadyl chestplate', 'Armadyl chainskirt']);
  });

  it('setOfWeapon: the set is worn where the note on the bow asks for it', () => {
    const held = [BOW, ...FULL, 'Masori mask (f)', 'Masori body (f)', 'Masori chaps (f)', 'Elite void top', 'Elite void robe', 'Void ranger helm', 'Void knight gloves'];
    const lists = { head: ['Masori mask (f)', 'Void ranger helm', 'Crystal helm'], body: ['Masori body (f)', 'Elite void top', 'Crystal body'], legs: ['Masori chaps (f)', 'Elite void robe', 'Crystal legs'], hands: ['Zaryte vambraces', 'Void knight gloves'] };
    expect(armourOf(setup({ ...lists, weapon: ['Twisted bow', bow('Only with Crystal armour')] }, held))).toEqual(FULL);
    expect(armourOf(setup({ ...lists, weapon: ['Twisted bow', BOW] }, held.filter((name) => !/void/i.test(name))))).toEqual(['Masori mask (f)', 'Masori body (f)', 'Masori chaps (f)']);
    // Before the Void set too, which these lists cover better.
    const noMasori = held.filter((name) => !name.startsWith('Masori'));
    expect(armourOf(setup({ ...lists, weapon: ['Twisted bow', BOW] }, noMasori))).toEqual(['Void ranger helm', 'Elite void top', 'Elite void robe']);
    expect(armourOf(setup({ ...lists, weapon: ['Twisted bow', bow('Only with Crystal armour')] }, noMasori))).toEqual(FULL);
  });

  it('setOfWeapon: on a task the Slayer helmet stays, and each piece beside it has its bonus', () => {
    const onTask = { onTask: true, category: 'Gargoyles', taskName: 'Gargoyles' };
    const held = [BOW, ...FULL, 'Slayer helmet (i)', 'Armadyl chestplate', 'Armadyl chainskirt'];
    const lists = { weapon: [bow('With crystal armour')], head: ['Slayer helmet (i)', 'Crystal helm'], body: ['Crystal body', 'Armadyl chestplate'], legs: ['Crystal legs', 'Armadyl chainskirt'] };
    expect(armourOf(setup(lists, held, { call: onTask }))).toEqual(['Slayer helmet (i)', 'Crystal body', 'Crystal legs']);
    expect(armourOf(setup(lists, held))).toEqual(FULL);
  });

  it('setOfWeapon: obsidian armour goes with the weapons it is worn for, and only whole', () => {
    const armour = ['Obsidian helmet', 'Obsidian platebody', 'Obsidian platelegs'];
    const held = ['Toktz-xil-ak', ...armour, 'Neitiznot faceguard', 'Bandos chestplate', 'Bandos tassets', 'Slayer helmet (i)'];
    expect(armourOf(setup({ weapon: ['Toktz-xil-ak'] }, held, { label: 'Melee' }))).toEqual(armour);
    const task = setup({ weapon: ['Toktz-xil-ak'], head: ['Slayer helmet (i)'] }, held, { label: 'Melee', call: { onTask: true, category: 'TzHaar', taskName: 'TzHaar' } });
    expect(armourOf(task)).toEqual(['Slayer helmet (i)', 'Bandos chestplate', 'Bandos tassets']);
  });

  it('setOfWeapon: without the armour the note is a condition on the bow', () => {
    const lists = { weapon: ['Twisted bow', bow('Only with crystal armour.'), 'Toxic blowpipe'] };
    const { result, worn } = setup(lists, [BOW, 'Toxic blowpipe', 'Crystal helm', 'Crystal body']);
    expect(worn.weapon).toBe('Toxic blowpipe');
    expect(result.slots.weapon.skipped.map(({ reason: why }) => why)).toContainEqual(reason('SKIP_CONDITION', { item: BOW, text: 'Only with crystal armour.' }));
    expect(setup(lists, [BOW, 'Toxic blowpipe', ...FULL]).worn.weapon).toBe(BOW);
    // A crystal bow below it lacks the same armour, and is the weaker of the two.
    const mole = { weapon: ['Twisted bow', bow('Only with Crystal armour'), 'Crystal bow [Without Crystal armour, may be worse than lower ranked options]'] };
    expect(setup(mole, [BOW, 'Crystal bow', 'Crystal helm']).worn.weapon).toBe(BOW);
    // Where the bank has no other weapon for the setup, the bow is better than none.
    expect(setup(lists, [BOW, 'Crystal helm', 'Abyssal whip']).worn.weapon).toBe(BOW);
  });

  it('setOfWeapon: which notes ask for the armour', () => {
    const bows = { item: { taskHeadgear: false, sets: ['crystal'], companionOf: ['crystal'] } };
    const read = (text, item = bows) => conditionsFromText(text, 'footnote', item)[0].t;
    for (const text of ['Only use with crystal armour', 'With crystal armour', 'Use with Crystal armour', 'With Crystal equipment', 'With Bow of Faerdhinen and crystal armour',
      'Only stronger than blowpipe if wearing crystal armour. Does not require Ava\'s device.', 'Only when Crystal armour is combined with Bow of Faerdhinen.', 'Only with a full set of crystal armour.']) expect(read(text), text).toBe('setComplete');
    for (const text of ['With or without crystal armour.', 'Without Crystal armour, may be worse than lower ranked options', 'The crystal armour can be used instead of the Void Knight equipment', 'Only recommended if using a bow of Faerdhinen (c) or crystal bow.']) expect(read(text), text).toBe('text');
    // On a piece of the armour such a note is the wiki's word on the bow.
    expect(read('With crystal armour', { item: { taskHeadgear: false, sets: ['crystal'], companionOf: [] } })).toBe('text');
  });

  it('setOfWeapon: checkSetup finds a piece of the bank that its set is not worn with', () => {
    const { ctx, call, result } = setup({ weapon: [BOW] }, [BOW, ...FULL, 'Toxic blowpipe', 'Armadyl chainskirt']);
    const broken = structuredClone(result);
    broken.slots.legs = { ...broken.slots.legs, pick: { ...broken.slots.legs.pick, ownedId: idOf('Armadyl chainskirt'), itemId: idOf('Armadyl chainskirt'), name: 'Armadyl chainskirt' }, reason: reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged strength', value: 1 }) };
    expect(checkSetup(broken, ctx, call)).toContain('head: Crystal helm is worn for the crystal armour set, which no list of the setup names, and legs holds no piece of it');
    const other = structuredClone(result);
    other.slots.weapon = { ...other.slots.weapon, pick: { ...other.slots.weapon.pick, ownedId: idOf('Toxic blowpipe'), itemId: idOf('Toxic blowpipe'), name: 'Toxic blowpipe' } };
    expect(checkSetup(other, ctx, call)).toContain('head: Crystal helm is worn for the crystal armour set, which no list of the setup names, and the weapon in hand is none it goes with');
  });
});
