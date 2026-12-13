// A switch the wiki's inventory packs, where the bank holds it and something better for its job
// (src/shared/setup/betterSwitch.js, ruling E of the second round of the bank's best). The orders are
// counted over lists written by hand; the items are those of the slices, the banks invented.
import { describe, expect, it } from 'vitest';
import { buildGearOrder } from '../../../src/shared/setup/better.js';
import { otherInventories } from '../../../src/shared/setup/buildSetup.js';
import { buildWeaponOrder } from '../../../src/shared/setup/fill.js';
import { checkInventory } from '../../../src/shared/setup/inventory.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import { createRoleBook } from '../../../src/shared/setup/switches.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { accountWith, callFor, contextFor, index, syntheticTables, weaponIds } from './data.js';

const ABYSSAL_WHIP = 4151;
const BANDOS_CHESTPLATE = 11832;
const BANDOS_TASSETS = 11834;
const HELM_OF_NEITIZNOT = 10828;
const MASORI_BODY = 27229;
const MASORI_CHAPS = 27232;
const MASORI_MASK = 27226;
const OCCULT_NECKLACE = 12002;
const TORMENTED_BRACELET = 19544;
const AHRIMS_HOOD = 4708;
const AHRIMS_ROBESKIRT = 4714;
const AHRIMS_ROBETOP = 4712;
const AHRIMS_STAFF = 4710;
const AMULET_OF_FURY = 6585;
const AMULET_OF_TORTURE = 19553;
const BARROWS_GLOVES = 7462;
const DRAGON_CLAWS = 13652;
const DRAGON_DAGGER = 1215;
const DRAGON_DAGGER_P = 5698;
const DRAGON_WARHAMMER = 13576;
const FEROCIOUS_GLOVES = 22981;
const MYSTIC_ROBE_BOTTOM = 4093;
const NECKLACE_OF_ANGUISH = 19547;
const SHARK = 385;
const TWISTED_BOW = 20997;
const VIRTUS_ROBE_BOTTOM = 26245;

const cell = (name) => `[[File:${name}.png|link=${name}]] [[${name}]]`;
// n lists of one slot with these names, the best first.
const lists = (n, slot, ...names) => Array.from({ length: n }, () => ({ slots: { [slot]: names.map(cell) } }));
const ordered = (tables) => buildGearOrder(tables, (name) => index().equipmentIdsOfName(name));
const ORDER = ordered([
  ...lists(30, 'legs', 'Virtus robe bottom', "Ahrim's robeskirt", 'Mystic robe bottom'),
  ...lists(40, 'neck', 'Amulet of torture', 'Amulet of fury'),
  ...lists(20, 'hands', 'Ferocious gloves', 'Barrows gloves'),
]);
// n special-attack lists with these names, the best first.
const specials = (...rows) => buildWeaponOrder(rows.flatMap(([n, ...names]) => Array.from({ length: n }, () => ({ weapon: names.map(cell) }))), weaponIds);
const SPECIALS = specials([43, 'Dragon claws', 'Dragon dagger'], [20, 'Dragon warhammer', 'Dragon dagger']);

const holding = (held) => accountWith({ bank: held.map((entry) => (Array.isArray(entry) ? { id: entry[0], qty: entry[1] } : { id: entry, qty: 1 })) });

// The armour of a whole table of each style.
const MELEE = { head: ['Torva full helm'], body: ['Torva platebody'], legs: ['Torva platelegs', 'Bandos tassets'], feet: ['Primordial boots'] };
const MAGIC = { head: ['Ancestral hat'], body: ['Ancestral robe top'], legs: ['Ancestral robe bottom'], feet: ['Eternal boots'], neck: ['Occult necklace'], hands: ['Tormented bracelet'] };
const PAGE = [
  { label: 'Melee', slots: { ...MELEE, weapon: ['Abyssal tentacle', 'Abyssal whip'], hands: ['Ferocious gloves'], neck: ['Amulet of torture'] } },
  { label: 'Magic', slots: { ...MAGIC, weapon: ["Tumeken's shadow", 'Trident of the Seas'] } },
];
// What the Melee setup wears of the bank, and the Magic setup.
const KIT = [ABYSSAL_WHIP, HELM_OF_NEITIZNOT, BANDOS_CHESTPLATE, BANDOS_TASSETS, OCCULT_NECKLACE, TORMENTED_BRACELET];

// The page's inventory below the setup of table n, as otherInventories() annotates it, and what its check
// finds wrong. tables: the page's tables. order, specialOrder: the wiki's orders. call: what the call says
// besides. carried: the special-attack weapons the setup carries. label: the label of the inventory.
function below(names, held, { n = 0, tables = PAGE, order = ORDER, specialOrder = SPECIALS, call: more = {}, carried = [], label = null } = {}) {
  const made = syntheticTables(tables, [`{{Inventory|${names.join('|')}}}`]);
  const activity = label === null ? made : { ...made, extras: [{ ...made.extras[0], label }] };
  const ctx = contextFor(holding(held), { gearOrder: order, specialOrder });
  const call = { ...callFor(activity, activity.variants[n]), ...more };
  const selection = selectSlots(ctx, call, { explain: false });
  const worn = WORN_SLOTS.map((slot) => selection.slots[slot].pick?.ownedId).filter(Number.isInteger);
  const [result] = otherInventories(ctx, call, 'bank', { worn, carried });
  const roles = createRoleBook(ctx, call, { worn, carried });
  return { result, worn, problems: checkInventory(result, activity.extras[0], ctx, { ...call, variant: null }, 'bank', { carried, roles, trip: true }) };
}
// Each cell as [status, the kind of its stand-in, what it shows].
const shown = (result, count) => result.cells.slice(0, count).map((each) => [each.status, each.standIn?.kind ?? null, each.chosen?.wikiName ?? each.coveredBy?.wikiName ?? each.ref.wikiName]);

describe('betterSwitch: a held switch gives way to what the bank holds better for its job', () => {
  it('betterSwitch: the wiki packs Mystic robe bottom, and the Virtus robe bottom the bank holds goes in its place, with the reason', () => {
    const { result, problems } = below(['Mystic robe bottom', 'Shark'], [...KIT, MYSTIC_ROBE_BOTTOM, VIRTUS_ROBE_BOTTOM, [SHARK, 20]]);
    expect(problems).toEqual([]);
    expect(shown(result, 1)).toEqual([['substitute', 'better', 'Virtus robe bottom']]);
    expect(result.cells[0].reason).toEqual(reason('INV_SWITCH_BETTER', { wikiItem: 'Mystic robe bottom', chosen: 'Virtus robe bottom', basis: 'order', slot: 'legs', cls: 'magic', lists: 30, shared: 30 }));
    expect(reasonSentence(result.cells[0].reason)).toBe('The wiki packs Mystic robe bottom, and your Virtus robe bottom goes in its place as the magic legs switch: the wiki places it higher in 30 of the 30 lists that name both.');
    // The wiki's item is held, and is no item the bank lacks.
    expect(result.cells[0].have).toBe(1);
    expect(result.notFound ?? []).toEqual([]);
  });

  it('betterSwitch: without an order, or one that speaks against it, the wiki\'s item is packed; where too few lists name the two, the bonuses settle it', () => {
    const held = [...KIT, MYSTIC_ROBE_BOTTOM, VIRTUS_ROBE_BOTTOM, [SHARK, 20]];
    const split = ordered([...lists(6, 'legs', 'Virtus robe bottom', 'Mystic robe bottom'), ...lists(4, 'legs', 'Mystic robe bottom', 'Virtus robe bottom')]);
    for (const order of [null, split]) {
      const { result, problems } = below(['Mystic robe bottom'], held, { order });
      expect(problems).toEqual([]);
      expect(shown(result, 1)).toEqual([['owned', null, 'Mystic robe bottom']]);
    }
    // Four lists, none against it: the Virtus robe bottom loses nothing to the Mystic robe bottom.
    const few = below(['Mystic robe bottom'], held, { order: ordered(lists(4, 'legs', 'Virtus robe bottom', 'Mystic robe bottom')) });
    expect(few.problems).toEqual([]);
    expect(shown(few.result, 1)).toEqual([['substitute', 'better', 'Virtus robe bottom']]);
    expect(few.result.cells[0].reason.params).toMatchObject({ basis: 'bonus', metric: 'magic damage' });
  });

  it('betterSwitch: where the setup on screen wears the better item, it does the job, and nothing is packed twice', () => {
    // On the Magic setup the bank's Virtus robe bottom is worn.
    const { result, worn, problems } = below(['Mystic robe bottom'], [...KIT, MYSTIC_ROBE_BOTTOM, VIRTUS_ROBE_BOTTOM], { n: 1 });
    expect(worn).toContain(VIRTUS_ROBE_BOTTOM);
    expect(problems).toEqual([]);
    expect(shown(result, 1)).toEqual([['covered', null, 'Virtus robe bottom']]);
    // Two cells of the slot: the better item goes to the first, and the second keeps its own.
    const two = below(['Mystic robe bottom', "Ahrim's robeskirt"], [...KIT, MYSTIC_ROBE_BOTTOM, AHRIMS_ROBESKIRT, VIRTUS_ROBE_BOTTOM]);
    expect(two.problems).toEqual([]);
    expect(shown(two.result, 2)).toEqual([['substitute', 'better', 'Virtus robe bottom'], ['owned', null, "Ahrim's robeskirt"]]);
  });

  it('betterSwitch: an item for more than one style, a count, the Wilderness and a purpose that limits what is worn keep the wiki\'s item', () => {
    const held = [...KIT, MYSTIC_ROBE_BOTTOM, VIRTUS_ROBE_BOTTOM, AMULET_OF_FURY, AMULET_OF_TORTURE, BARROWS_GLOVES, FEROCIOUS_GLOVES];
    // The Amulet of fury and Barrows gloves are packed for every style; the Magic setup wears neither better item.
    const allRound = below(['Amulet of fury', 'Barrows gloves'], held, { n: 1 });
    expect(allRound.problems).toEqual([]);
    expect(shown(allRound.result, 2)).toEqual([['owned', null, 'Amulet of fury'], ['owned', null, 'Barrows gloves']]);
    // Two copies are packed as written.
    const count = below(['Mystic robe bottom', 'Mystic robe bottom'], [...KIT, [MYSTIC_ROBE_BOTTOM, 2], VIRTUS_ROBE_BOTTOM]);
    expect(count.problems).toEqual([]);
    expect(shown(count.result, 2)).toEqual([['owned', null, 'Mystic robe bottom'], ['owned', null, 'Mystic robe bottom']]);
    // In the Wilderness cheap gear is packed to be lost.
    const wilderness = below(['Mystic robe bottom'], held, { call: { wilderness: true, zone: 'in' } });
    expect(shown(wilderness.result, 1)).toEqual([['owned', null, 'Mystic robe bottom']]);
    // An inventory for a pure.
    const pure = below(['Mystic robe bottom'], held, { label: 'Pure inventory' });
    expect(shown(pure.result, 1)).toEqual([['owned', null, 'Mystic robe bottom']]);
    for (const each of [wilderness, pure]) expect(each.problems).toEqual([]);
  });

  it("betterSwitch: a piece of a set the inventory packs whole with its weapon stays; alone it gives way", () => {
    const held = [...KIT, AHRIMS_HOOD, AHRIMS_ROBETOP, AHRIMS_ROBESKIRT, AHRIMS_STAFF, VIRTUS_ROBE_BOTTOM];
    const whole = below(["Ahrim's staff", "Ahrim's hood", "Ahrim's robetop", "Ahrim's robeskirt"], held);
    expect(whole.problems).toEqual([]);
    expect(shown(whole.result, 4).map(([status, kind]) => [status, kind])).toEqual([['owned', null], ['owned', null], ['owned', null], ['owned', null]]);
    const alone = below(["Ahrim's robetop", "Ahrim's robeskirt"], held);
    expect(alone.problems).toEqual([]);
    expect(shown(alone.result, 2)).toEqual([['owned', null, "Ahrim's robetop"], ['substitute', 'better', 'Virtus robe bottom']]);
  });

  it('betterSwitch: the check finds a better item of the bank left out, and one put in without the order', () => {
    const activity = syntheticTables(PAGE, ['{{Inventory|Mystic robe bottom}}']);
    const ctx = contextFor(holding([...KIT, MYSTIC_ROBE_BOTTOM, VIRTUS_ROBE_BOTTOM]), { gearOrder: ORDER });
    const call = callFor(activity, activity.variants[0]);
    const worn = [ABYSSAL_WHIP];
    const roles = createRoleBook(ctx, call, { worn, carried: [] });
    const [result] = otherInventories(ctx, call, 'bank', { worn, carried: [] });
    const check = (given, gearOrder) => checkInventory(given, activity.extras[0], { ...ctx, gearOrder }, { ...call, variant: null }, 'bank', { carried: [], roles, trip: true });
    expect(check(result, ORDER)).toEqual([]);
    expect(check(result, ordered(lists(4, 'legs', 'Virtus robe bottom', 'Mystic robe bottom')))[0]).toMatch(/^slot 1: Virtus robe bottom is packed for Mystic robe bottom, and the lists place it higher in 4 of 4/);
    const [packed] = otherInventories({ ...ctx, gearOrder: null }, call, 'bank', { worn, carried: [] });
    expect(check(packed, ORDER)).toEqual(['slot 1: Mystic robe bottom is packed, and Virtus robe bottom goes before it']);
  });
});

describe('betterSwitch: a special-attack weapon gives way to one whose special attack does the same', () => {
  it('betterSwitch: the wiki packs a Dragon dagger, and the Dragon claws the bank holds go in its place', () => {
    const { result, problems } = below(['Dragon dagger'], [...KIT, DRAGON_DAGGER, DRAGON_CLAWS]);
    expect(problems).toEqual([]);
    expect(shown(result, 1)).toEqual([['substitute', 'better', 'Dragon claws']]);
    expect(reasonSentence(result.cells[0].reason)).toBe("The wiki packs Dragon dagger, and your Dragon claws goes in its place as the special-attack weapon: its special attack hits hard as well, and the wiki's special-attack lists place it higher in 43 of the 43 that name both.");
  });

  it('betterSwitch: not one that does something else, not a poisoned dagger, not one the setup carries, nor without a clear order', () => {
    // A Dragon warhammer lowers defence, which the dagger does not.
    const drain = below(['Dragon dagger'], [...KIT, DRAGON_DAGGER, DRAGON_WARHAMMER]);
    expect(shown(drain.result, 1)).toEqual([['owned', null, 'Dragon dagger']]);
    // A poisoned dagger is packed for its poison.
    const poisoned = below(['Dragon dagger(p++)'], [...KIT, DRAGON_DAGGER_P, DRAGON_CLAWS]);
    expect(shown(poisoned.result, 1)).toEqual([['owned', null, 'Dragon dagger(p++)']]);
    // The setup carries the dagger itself (its table's special list).
    const carried = below(['Dragon dagger'], [...KIT, DRAGON_DAGGER, DRAGON_CLAWS], { carried: [{ ownedId: DRAGON_DAGGER }] });
    expect(shown(carried.result, 1)).toEqual([['owned', null, 'Dragon dagger']]);
    const unclear = below(['Dragon dagger'], [...KIT, DRAGON_DAGGER, DRAGON_CLAWS], { specialOrder: specials([3, 'Dragon claws', 'Dragon dagger']) });
    expect(shown(unclear.result, 1)).toEqual([['owned', null, 'Dragon dagger']]);
    for (const each of [drain, poisoned, unclear]) expect(each.problems).toEqual([]);
  });
});

describe('betterSwitch: the gear of another style is what the bank holds best for that style alone', () => {
  it('betterSwitch: a tribrid table keeps its Amulet of fury, and the melee neck an inventory carries is the Amulet of torture', () => {
    const ranged = { weapon: ['Twisted bow'], neck: ['Necklace of anguish'], head: ['Masori mask'], body: ['Masori body'], legs: ['Masori chaps'] };
    const tribrid = { ...MELEE, weapon: ['Abyssal whip'], neck: ['Amulet of glory', 'Amulet of fury'] };
    const tables = [{ label: 'Ranged', slots: ranged }, { label: 'Melee Tribrid', slots: tribrid }];
    const held = [TWISTED_BOW, NECKLACE_OF_ANGUISH, MASORI_MASK, MASORI_BODY, MASORI_CHAPS, ...KIT, AMULET_OF_FURY, AMULET_OF_TORTURE];
    const order = ordered(lists(40, 'neck', 'Amulet of torture', 'Amulet of fury'));
    const names = ['Twisted bow', 'Necklace of anguish', 'Masori mask', 'Masori body', 'Masori chaps'];
    const { result, problems } = below(names, held, { tables, order });
    expect(problems).toEqual([]);
    expect(shown(result, 2)).toEqual([['substitute', 'swap', 'Abyssal whip'], ['substitute', 'swap', 'Amulet of torture']]);
    expect(result.cells[1].reason.params).toMatchObject({ chosen: 'Amulet of torture', instead: 'Amulet of fury', lists: 40, shared: 40 });
    expect(reasonSentence(result.cells[1].reason)).toMatch(/The Melee Tribrid setup of this page wears Amulet of fury from your synced bank; for melee alone Amulet of torture goes before it: the wiki places it higher in 40 of the 40 lists that name both\.$/);
    // A table for melee alone gives its fury away itself, and the inventory carries what it wears.
    const alone = below(names, held, { tables: [tables[0], { label: 'Melee', slots: tribrid }], order });
    expect(alone.problems).toEqual([]);
    expect(shown(alone.result, 2)).toEqual([['substitute', 'swap', 'Abyssal whip'], ['substitute', 'swap', 'Amulet of torture']]);
    expect(alone.result.cells[1].reason.params.instead).toBeUndefined();
  });
});
