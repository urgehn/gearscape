// What a setup wears goes with the weapon it fights with (src/shared/setup/select.js): the slots the
// lists leave open are filled for the style of that weapon, and the wiki's order is asked for it. The
// tables are written by hand; the items are those of the slices, the banks invented.
import { describe, expect, it } from 'vitest';
import { buildGearOrder } from '../../../src/shared/setup/better.js';
import { buildSetup, checkSetup } from '../../../src/shared/setup/buildSetup.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import { styleInHand } from '../../../src/shared/setup/weapons.js';
import { accountWith, callFor, contextFor, index, syntheticTables } from './data.js';

const idOf = (name) => index().equipmentIdsOfName(name)[0];
const cell = (name) => `[[File:${name}.png|link=${name}]] [[${name}]]`;
// n lists of one slot with these names, the best first.
const lists = (n, slot, ...names) => Array.from({ length: n }, () => ({ slots: { [slot]: names.map(cell) } }));
const ordered = (tables) => buildGearOrder(tables, (name) => index().equipmentIdsOfName(name));

// One table of a page with a bank of one of each name. → { ctx, call, result, worn: { [slot]: name } }
function setup(slots, held, { label = 'Magic', order = null, qty = {} } = {}) {
  const activity = syntheticTables([{ label, slots }]);
  const account = accountWith({ bank: held.map((name) => ({ id: idOf(name), qty: qty[name] ?? 1 })) });
  const ctx = contextFor(account, { gearOrder: order });
  const call = callFor(activity, activity.variants[0]);
  const result = buildSetup(ctx, call, 'bank');
  return { ctx, call, result, worn: Object.fromEntries(Object.entries(result.slots).map(([slot, { pick }]) => [slot, pick?.name ?? null])) };
}

// The weapons of a room of a raid: whoever lacks the staff of row 1 brings a bow.
const ROOM = { weapon: ["Tumeken's shadow", 'Twisted bow', "Osmumten's fang"] };
const MAGIC_GEAR = ['Occult necklace', "Ahrim's robetop", 'Tormented bracelet', 'Eternal boots', 'Seers ring (i)'];
const RANGED_GEAR = ['Necklace of anguish', 'Armadyl chestplate', 'Zaryte vambraces', 'Pegasian boots', 'Archers ring (i)'];
const MELEE_GEAR = ['Amulet of torture', 'Bandos chestplate', 'Ferocious gloves', 'Primordial boots', 'Berserker ring (i)'];
const SLOTS = ['neck', 'body', 'hands', 'feet', 'ring'];

describe('inHand: a setup is worn for the weapon it fights with', () => {
  it('inHand: the open slots go with the weapon that was picked, not with row 1 of the list', () => {
    const all = [...MAGIC_GEAR, ...RANGED_GEAR, ...MELEE_GEAR];
    for (const [weapon, gear] of [["Tumeken's shadow", MAGIC_GEAR], ['Twisted bow', RANGED_GEAR], ["Osmumten's fang", MELEE_GEAR]]) {
      const { ctx, call, result, worn } = setup(ROOM, [weapon, ...all]);
      expect(call.variant.combatClass).toBe('magic');
      expect(worn.weapon).toBe(weapon);
      expect(SLOTS.map((slot) => worn[slot]), weapon).toEqual(gear);
      expect(checkSetup(result, ctx, call)).toEqual([]);
    }
    expect(setup(ROOM, ['Twisted bow', ...all]).result.slots.neck.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged strength', value: 5 }));
  });

  it('inHand: without a weapon the open slots go with the table', () => {
    const { worn } = setup(ROOM, [...MAGIC_GEAR, ...RANGED_GEAR]);
    expect(worn.weapon).toBeNull();
    expect(SLOTS.map((slot) => worn[slot])).toEqual(MAGIC_GEAR);
  });

  it('inHand: a staff that deals magic damage casts in a table for magic, however hard it hits', () => {
    // Ahrim's staff has 65 crush and 15 magic attack: a weapon of melee by its bonuses.
    const staff = index().equipmentFor(idOf("Ahrim's staff"));
    expect([null, 'melee', 'magic'].map((cls) => styleInHand(staff, cls))).toEqual(['melee', 'melee', 'magic']);
    const held = ["Ahrim's staff", 'Dragon defender', "Mage's book", ...MAGIC_GEAR, ...MELEE_GEAR];
    const asSwitch = setup({ weapon: ["Tumeken's shadow + Ahrim's staff"] }, held);
    expect(asSwitch.worn).toMatchObject({ weapon: "Ahrim's staff", shield: "Mage's book", neck: 'Occult necklace', body: "Ahrim's robetop" });
    expect(checkSetup(asSwitch.result, asSwitch.ctx, asSwitch.call)).toEqual([]);
    const first = setup({ weapon: ["Tumeken's shadow", "Ahrim's staff"] }, held);
    expect(first.worn).toMatchObject({ weapon: "Ahrim's staff", shield: "Mage's book", neck: 'Occult necklace', body: "Ahrim's robetop" });
    // In a table for melee it is hit with. A mace that gives no magic damage casts nothing worth it.
    expect(setup({ weapon: ['Abyssal whip', "Ahrim's staff"] }, held, { label: 'Melee' }).worn).toMatchObject({ weapon: "Ahrim's staff", shield: 'Dragon defender', neck: 'Amulet of torture' });
    expect(styleInHand(index().equipmentFor(idOf('Abyssal whip')), 'magic')).toBe('melee');
    expect(styleInHand(null, 'magic')).toBeNull();
  });

  it('inHand: an atlatl and a salamander, which are of no one style, leave the open slots to the table', () => {
    const held = [...MAGIC_GEAR, ...RANGED_GEAR, ...MELEE_GEAR];
    for (const weapon of ['Eclipse atlatl', 'Black salamander']) {
      expect(styleInHand(index().equipmentFor(idOf(weapon)), 'melee')).toBeNull();
      const { worn } = setup({ weapon: ['Abyssal whip', weapon] }, [weapon, ...held], { label: 'Melee' });
      expect([worn.weapon, ...SLOTS.map((slot) => worn[slot])], weapon).toEqual([weapon, ...MELEE_GEAR]);
    }
  });

  it("inHand: the wiki's order is asked for the style of the weapon", () => {
    const order = ordered([...lists(30, 'neck', 'Necklace of anguish', 'Amulet of fury'), ...lists(30, 'neck', 'Occult necklace', 'Amulet of fury')]);
    const slots = { ...ROOM, neck: ['Amulet of rancour', 'Amulet of fury'], feet: ['Pegasian boots', 'Eternal boots'] };
    const held = ['Amulet of fury', 'Necklace of anguish', 'Occult necklace'];
    const bow = setup(slots, ['Twisted bow', ...held], { order });
    expect(bow.result.slots.neck.pick).toMatchObject({ name: 'Necklace of anguish', above: { name: 'Amulet of fury', row: 2 } });
    expect(checkSetup(bow.result, bow.ctx, bow.call)).toEqual([]);
    const shadow = setup(slots, ["Tumeken's shadow", ...held], { order });
    expect(shadow.worn.neck).toBe('Occult necklace');
    expect(checkSetup(shadow.result, shadow.ctx, shadow.call)).toEqual([]);
  });

  it('inHand: a list that names hardly anything for the weapon in hand is left as it is', () => {
    // A bow from the third row of a table whose gear is all for magic: what was written down for the staff
    // is worn by its rows, and the order of the ranged lists is not asked.
    const order = ordered(lists(30, 'neck', 'Necklace of anguish', 'Occult necklace'));
    const slots = { ...ROOM, neck: ['Amulet of rancour', 'Occult necklace'], feet: ['Eternal boots'], hands: ['Tormented bracelet'], legs: ["Ahrim's robeskirt"], cape: ['Imbued Saradomin cape'] };
    const bow = setup(slots, ['Twisted bow', 'Occult necklace', 'Necklace of anguish'], { order });
    expect(bow.result.slots.neck.pick).toMatchObject({ name: 'Occult necklace', wikiRow: 2 });
  });

  it('inHand: checkSetup finds an open slot that is filled for another style than that of the weapon', () => {
    const { ctx, call } = setup(ROOM, ['Twisted bow', ...MAGIC_GEAR, ...RANGED_GEAR]);
    const result = structuredClone(buildSetup(ctx, call, 'bank'));
    // The fill of a setup that fights with the staff, as it was worn with any weapon of the list.
    const occult = idOf('Occult necklace');
    result.slots.neck = {
      ...result.slots.neck, pick: { ...result.slots.neck.pick, itemId: occult, ownedId: occult, name: 'Occult necklace', image: index().imageOf(occult) },
      reason: reason('FILL_STAT', { basis: 'slotStat', metric: 'magic damage', value: 5 }),
    };
    expect(checkSetup(result, ctx, call)).toEqual(['neck: Occult necklace fills the slot for its magic damage, and the setup fights with Twisted bow, for ranged']);
  });

  it('inHand: the walk of a summary and that of a setup agree', () => {
    const { ctx, call, result } = setup(ROOM, ['Twisted bow', ...MAGIC_GEAR, ...RANGED_GEAR]);
    const { slots } = selectSlots(ctx, call, { explain: false });
    expect(Object.entries(slots).map(([slot, { pick }]) => [slot, pick?.ownedId])).toEqual(Object.entries(result.slots).map(([slot, { pick }]) => [slot, pick?.ownedId]));
  });
});
