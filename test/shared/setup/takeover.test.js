// What the bank puts in a gear cell whose wiki item it lacks (src/shared/setup/takeover.js, the
// no-blank-cells work): a version of the item, what the tables that name it give, what the page's
// setup of its style wears, the bank's best of the slot and the style, or nothing where an item in use
// does the job already. The pages are written by hand with item names of the slices, and every bank is
// invented for the test. How a whole inventory is filled is tested in inventory.test.js, and the
// tables' own order in switches.test.js.
import { describe, expect, it } from 'vitest';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { annotateInventory, checkInventory } from '../../../src/shared/setup/inventory.js';
import { reasonSentence } from '../../../src/shared/setup/reasons.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import { createRoleBook } from '../../../src/shared/setup/switches.js';
import { otherStyle, swapFor, tableOfClass, takeOver } from '../../../src/shared/setup/takeover.js';
import { accountWith, callFor, contextFor, index, syntheticTables } from './data.js';

const ABYSSAL_WHIP = 4151;
const AMULET_OF_GLORY = 1704;
const ARMADYL_CROSSBOW = 11785;
const AHRIMS_HOOD = 4708;
const ARDOUGNE_CLOAK_2 = 13122;
const ARDOUGNE_CLOAK_3 = 13123;
const BANDOS_GODSWORD = 11804;
const DHAROKS_HELM = 4716;
const DRAGON_ARROW = 11212;
const DRAGON_CLAWS = 13652;
const DRAGON_DAGGER_P = 5698;
const DRAGON_DEFENDER = 12954;
const ELYSIAN_SPIRIT_SHIELD = 12817;
const FIRE_CAPE = 6570;
const HELM_OF_NEITIZNOT = 10828;
const LEATHER_GLOVES = 1059;
const MAGIC_SHORTBOW = 861;
const MASORI_BODY = 27229;
const MYSTIC_HAT = 4089;
const MYSTIC_ROBE_BOTTOM = 4093;
const MYSTIC_ROBE_TOP = 4091;
const RUBY_BOLTS_E = 9242;
const RUNE_CROSSBOW = 9185;
const SERPENTINE_HELM = 12931;
const SHARK = 385;
const STEEL_PICKAXE = 1269;
const TOXIC_BLOWPIPE = 12926;
const TRIDENT_OF_THE_SEAS = 11907;
const TWISTED_BOW = 20997;
const VOID_KNIGHT_ROBE = 8840;

const holding = (held, more = {}) => accountWith({ bank: held.map((entry) => (Array.isArray(entry) ? { id: entry[0], qty: entry[1] } : { id: entry, qty: 1 })), ...more });

// The armour of a whole table of each style, so that a table with it is no part of a setup.
const MELEE = { head: ['Torva full helm'], body: ['Torva platebody'], legs: ['Torva platelegs'], cape: ['Infernal cape'], feet: ['Primordial boots'], hands: ['Ferocious gloves'] };
const RANGED = { head: ['Masori mask (f)'], body: ['Masori body (f)'], legs: ['Masori chaps (f)'], cape: ["Dizana's quiver"], feet: ['Avernic treads (max)'], hands: ['Zaryte vambraces'] };
const MAGIC = { head: ['Ancestral hat'], body: ['Ancestral robe top'], legs: ['Ancestral robe bottom'], cape: ['Imbued god cape'], feet: ['Eternal boots'], hands: ['Tormented bracelet'] };
// Three tables: the setup on screen is the first, Melee.
const page = (names, { special = [] } = {}) => syntheticTables([
  { label: 'Melee', slots: { ...MELEE, weapon: ['Abyssal tentacle', 'Abyssal whip'], ...(special.length > 0 ? { special } : {}) } },
  { label: 'Ranged', slots: { ...RANGED, weapon: ['Twisted bow', 'Toxic blowpipe'] } },
  { label: 'Magic', slots: { ...MAGIC, weapon: ["Tumeken's shadow", 'Trident of the Seas'] } },
], [`{{Inventory|${names.join('|')}}}`]);

// What takeOver() answers for the first cell of the page's inventory. use: what is in use, by id.
function answered(name, held, { use = {}, n = 0, more = {}, call: given = {}, special = [], carried = [], account = {} } = {}) {
  const activity = page([name], { special });
  const ctx = contextFor(holding(held, account), more);
  const call = { ...callFor(activity, activity.variants[n]), ...given };
  const [cell] = activity.extras[0].cells;
  const role = createRoleBook(ctx, call, { worn: [], carried: [] }).roleOf(cell.ref);
  return takeOver(ctx, call, cell.ref, role, (id) => use[id] ?? null, { weapons: held.flat(), carried });
}
const stood = (answer) => (answer?.stand ? [answer.stand.kind, index().nameOf(answer.stand.ownedId), answer.stand.variantLabel] : answer);

// The page's inventory below the setup of table n, as otherInventories() annotates it, and what the
// check finds wrong with it.
function below(names, held, n = 0) {
  const activity = page(names);
  const ctx = contextFor(holding(held));
  const call = callFor(activity, activity.variants[n]);
  const selection = selectSlots(ctx, call, { explain: false });
  const worn = WORN_SLOTS.map((slot) => selection.slots[slot].pick?.ownedId).filter(Number.isInteger);
  const options = { mode: 'bank', special: [], carried: selection.special, roles: createRoleBook(ctx, call, { worn, carried: selection.special }) };
  const result = annotateInventory(activity.extras[0], ctx, { ...call, variant: null }, options);
  return { result, problems: checkInventory(result, activity.extras[0], ctx, { ...call, variant: null }, 'bank', options) };
}

describe('takeover: what stands in for a wiki item', () => {
  it('takeover: a version of the item itself comes first: without its upgrade, or of another diary tier', () => {
    expect(stood(answered('Masori body (f)', [MASORI_BODY, MYSTIC_ROBE_TOP]))).toEqual(['version', 'Masori body', null]);
    // The highest tier held, above the wiki's too: a higher one does what a lower one does.
    expect(stood(answered('Ardougne cloak 4', [ARDOUGNE_CLOAK_2, ARDOUGNE_CLOAK_3]))).toEqual(['version', 'Ardougne cloak 3', null]);
    expect(stood(answered('Ardougne cloak 1', [ARDOUGNE_CLOAK_2, ARDOUGNE_CLOAK_3]))).toEqual(['version', 'Ardougne cloak 3', null]);
    // The plain Void robe for the Elite one, whose name is no mark behind the plain one's.
    expect(stood(answered('Elite void robe', [VOID_KNIGHT_ROBE]))).toEqual(['version', 'Void knight robe', null]);
    // In use, the version does the job.
    expect(answered('Masori body (f)', [MASORI_BODY], { use: { [MASORI_BODY]: 'worn' } })).toMatchObject({ covered: { ownedId: MASORI_BODY, by: 'worn' } });
    // A copy the user marked as unusable is none.
    expect(answered('Masori body (f)', [MASORI_BODY], { account: { manual: { owned: [], unusable: [MASORI_BODY] } } })).toBeNull();
  });

  it('takeover: a staff that casts spells is stood in for by a staff with an attack of its own only where the setup of a table that names it wears that staff', () => {
    // No table names the Kodai wand: it is packed to cast with, and the Trident cannot.
    expect(answered('Kodai wand', [TRIDENT_OF_THE_SEAS])).toBeNull();
    // A table names the Twinflame staff, and from the bank its setup fights with the Trident.
    const activity = syntheticTables([
      { label: 'Melee', slots: { ...MELEE, weapon: ['Abyssal whip'] } },
      { label: 'Magic', slots: { ...MAGIC, weapon: ['Twinflame staff'] } },
    ], ['{{Inventory|Twinflame staff}}']);
    const ctx = contextFor(holding([TRIDENT_OF_THE_SEAS]));
    const call = callFor(activity, activity.variants[0]);
    const [cell] = activity.extras[0].cells;
    const role = createRoleBook(ctx, call, { worn: [], carried: [] }).roleOf(cell.ref);
    expect(stood(takeOver(ctx, call, cell.ref, role, () => null))).toEqual(['fill', 'Trident of the Seas', 'Magic']);
  });

  it('takeover: the tables that name the item come before the bank\'s own best', () => {
    // The Trident is on the Magic table's list under Tumeken's shadow, which the page packs.
    expect(stood(answered("Tumeken's shadow", [TRIDENT_OF_THE_SEAS]))).toEqual(['listed', index().nameOf(TRIDENT_OF_THE_SEAS), 'Magic']);
    // No table's list holds what the bank does: the setup of the naming table wears the hood by the
    // estimate.
    expect(stood(answered('Ancestral hat', [AHRIMS_HOOD, MYSTIC_HAT]))).toEqual(['fill', "Ahrim's hood", 'Magic']);
    // An item no table names takes what the page's setup of its style wears.
    expect(stood(answered('Virtus mask', [AHRIMS_HOOD, MYSTIC_HAT]))).toEqual(['page', "Ahrim's hood", 'Magic']);
    // With that in use elsewhere the job is done, and the second-best hat is not packed.
    expect(answered('Virtus mask', [AHRIMS_HOOD, MYSTIC_HAT], { use: { [AHRIMS_HOOD]: 'worn' } })).toMatchObject({ covered: { ownedId: AHRIMS_HOOD, by: 'worn' } });
  });

  it('takeover: a page without a table of the style leaves the choice to the bank\'s best of the slot', () => {
    const activity = syntheticTables([{ label: 'Melee', slots: { ...MELEE, weapon: ['Abyssal whip'] } }], ['{{Inventory|Virtus mask}}']);
    const ctx = contextFor(holding([AHRIMS_HOOD, MYSTIC_HAT, SERPENTINE_HELM]));
    const [cell] = activity.extras[0].cells;
    const answer = takeOver(ctx, callFor(activity, activity.variants[0]), cell.ref, null, () => null);
    expect(stood(answer)).toEqual(['bank', "Ahrim's hood", null]);
    expect(tableOfClass(activity, 'magic')).toBeNull();
    expect(tableOfClass(activity, 'melee').label).toBe('Melee');
  });

  it('takeover: a weapon in use does the job of another of its style, however it is in use', () => {
    const bows = [TWISTED_BOW, TOXIC_BLOWPIPE, [DRAGON_ARROW, 200]];
    // Both ranged weapons of the list: the first that is ready, in the order of the tables.
    expect(stood(answered('Bow of Faerdhinen (c)', bows))).toEqual(['page', 'Twisted bow', 'Ranged']);
    expect(answered('Bow of Faerdhinen (c)', bows, { use: { [TWISTED_BOW]: 'worn' } })).toMatchObject({ covered: { ownedId: TWISTED_BOW, by: 'worn' } });
    // Standing in for an earlier cell, it is packed already: the next best weapon is not packed as well.
    expect(answered('Bow of Faerdhinen (c)', bows, { use: { [TWISTED_BOW]: 'grid' } })).toMatchObject({ covered: { ownedId: TWISTED_BOW, by: 'grid' } });
    // However many copies are held.
    expect(answered('Bow of Faerdhinen (c)', [[TWISTED_BOW, 3], [DRAGON_ARROW, 200]], { use: { [TWISTED_BOW]: 'worn' } })).toMatchObject({ covered: { ownedId: TWISTED_BOW } });
  });

  it('takeover: a second kind of weapon the wiki packs beside the one in use is packed too, where the page lists one the bank has free', () => {
    const activity = syntheticTables([
      { label: 'Melee', slots: { ...MELEE, weapon: ['Abyssal whip'] } },
      { label: 'Ranged', slots: { ...RANGED, weapon: ['Twisted bow', 'Zaryte crossbow', 'Toxic blowpipe', 'Armadyl crossbow'], ammo: ['Ruby dragon bolts (e)', 'Ruby bolts (e)'] } },
    ], ['{{Inventory|Zaryte crossbow}}']);
    const forCrossbow = (held) => {
      const ctx = contextFor(holding(held));
      const call = callFor(activity, activity.variants[0]);
      const [cell] = activity.extras[0].cells;
      const role = createRoleBook(ctx, call, { worn: [], carried: [] }).roleOf(cell.ref);
      return takeOver(ctx, call, cell.ref, role, (id) => (id === TOXIC_BLOWPIPE ? 'grid' : null), { weapons: [TOXIC_BLOWPIPE] });
    };
    // The blowpipe is packed; the crossbow of the list is another kind of weapon, with its bolts.
    expect(stood(forCrossbow([TOXIC_BLOWPIPE, ARMADYL_CROSSBOW, [RUBY_BOLTS_E, 200]]))).toEqual(['row', 'Armadyl crossbow', 'Ranged']);
    // Without bolts it is of no use beside the blowpipe, and one the page does not list is not packed.
    expect(forCrossbow([TOXIC_BLOWPIPE, ARMADYL_CROSSBOW])).toMatchObject({ covered: { ownedId: TOXIC_BLOWPIPE } });
    expect(forCrossbow([TOXIC_BLOWPIPE, RUNE_CROSSBOW, [RUBY_BOLTS_E, 200]])).toMatchObject({ covered: { ownedId: TOXIC_BLOWPIPE } });
  });

  it('takeover: a weapon that is ready comes before one without its ammunition or its charges, and either says what it lacks', () => {
    const bow = (held, options) => answered('Bow of Faerdhinen (c)', held, options);
    // No arrows: the blowpipe of the next row is taken, and the Twisted bow alone stands in with a word.
    expect(stood(bow([TWISTED_BOW, TOXIC_BLOWPIPE]))?.[1]).toBe('Toxic blowpipe');
    expect(bow([TWISTED_BOW]).stand).toMatchObject({ ownedId: TWISTED_BOW, lacks: 'ammo' });
    expect(bow([TWISTED_BOW, [DRAGON_ARROW, 200]]).stand).toMatchObject({ ownedId: TWISTED_BOW, lacks: null });
    // Arrows it cannot fire are none.
    expect(bow([MAGIC_SHORTBOW, [DRAGON_ARROW, 200]]).stand).toMatchObject({ ownedId: MAGIC_SHORTBOW, lacks: 'ammo' });
    // In use it does the job all the same.
    expect(bow([TWISTED_BOW, TOXIC_BLOWPIPE], { use: { [TWISTED_BOW]: 'worn' } })).toMatchObject({ covered: { ownedId: TWISTED_BOW } });
  });

  it('takeover: a piece of another style stands in only where it gives the style something', () => {
    // Fire cape: +1 of every attack. It is worn for melee, and is no ranged or magic cape.
    expect(answered("Ava's assembler", [FIRE_CAPE])).toBeNull();
    expect(answered('Imbued god cape', [FIRE_CAPE])).toBeNull();
    // The Amulet of glory gives every style 10, and is what the Ranged table's setup wears.
    const ranged = syntheticTables([{ label: 'Ranged', slots: { ...RANGED, weapon: ['Twisted bow'], neck: ['Necklace of anguish', 'Amulet of glory'] } }], ['{{Inventory|Necklace of anguish}}']);
    const ctx = contextFor(holding([AMULET_OF_GLORY, TWISTED_BOW]));
    const call = callFor(ranged, ranged.variants[0]);
    const [cell] = ranged.extras[0].cells;
    const role = createRoleBook(ctx, call, { worn: [], carried: [] }).roleOf(cell.ref);
    expect(takeOver(ctx, call, cell.ref, role, () => null)?.stand).toMatchObject({ ownedId: AMULET_OF_GLORY });
  });

  it('takeover: an item of no style takes only what the wiki writes beside it, and one with a job of its own only what does that', () => {
    // Leather gloves give no style anything, and are no Expeditious bracelet.
    expect(answered('Expeditious bracelet', [LEATHER_GLOVES])).toBeNull();
    expect(answered('Spectral spirit shield', [DRAGON_DEFENDER, ELYSIAN_SPIRIT_SHIELD])).toBeNull();
    // A tool is no weapon to fight with, whatever its bonuses: only another pickaxe mines.
    expect(answered('Rune pickaxe', [ABYSSAL_WHIP])).toBeNull();
    expect(stood(answered('Rune pickaxe', [ABYSSAL_WHIP, STEEL_PICKAXE]))).toEqual(['job', 'Steel pickaxe', null]);
    expect(answered('Rune pickaxe', [STEEL_PICKAXE], { use: { [STEEL_PICKAXE]: 'worn' } })).toMatchObject({ covered: { ownedId: STEEL_PICKAXE } });
    // Guthan's heals as a whole set: no other helm does that.
    expect(answered("Guthan's helm", [DHAROKS_HELM])).toBeNull();
  });

  it('takeover: a special-attack weapon of the page first, then one the wiki lists as such for other fights', () => {
    const special = ['Bandos godsword', 'Dragon claws'];
    expect(stood(answered('Bandos godsword', [DRAGON_CLAWS, DRAGON_DAGGER_P], { special }))).toEqual(['special', 'Dragon claws', 'Melee']);
    expect(stood(answered('Bandos godsword', [DRAGON_DAGGER_P], { special }))).toEqual(['anySpecial', 'Dragon dagger(p++)', null]);
    // Carried by the setup: said so where the page's list names it. Where it does not, there is no
    // setup of the page to name, and it stands in as any other would.
    const carried = (id) => [{ ownedId: id }];
    expect(stood(answered('Bandos godsword', [DRAGON_CLAWS], { special, carried: carried(DRAGON_CLAWS) }))).toEqual(['carried', 'Dragon claws', 'Melee']);
    expect(stood(answered('Bandos godsword', [DRAGON_DAGGER_P], { special, carried: carried(DRAGON_DAGGER_P) }))).toEqual(['anySpecial', 'Dragon dagger(p++)', null]);
    // Without an order of such weapons only the page's own lists answer.
    expect(answered('Bandos godsword', [DRAGON_DAGGER_P], { special, more: { specialOrder: null } })).toBeNull();
    // A poisoned name is packed for its poison.
    expect(answered('Dragon dagger(p++)', [DRAGON_CLAWS, BANDOS_GODSWORD], { special: ['Dragon dagger(p++)', 'Dragon claws'] })).toBeNull();
  });

  it('takeover: under a risk profile nothing that costs more than the limit stands in', () => {
    const risk = (limit) => ({ on: true, limit, kept: 3 });
    expect(stood(answered('Virtus mask', [AHRIMS_HOOD, MYSTIC_HAT], { call: { risk: risk(10_000_000) } }))[1]).toBe("Ahrim's hood");
    expect(answered('Masori body (f)', [MASORI_BODY], { call: { risk: risk(1000) } })).toBeNull();
  });

  it('takeover: nothing without a known bank', () => {
    const activity = page(['Virtus mask']);
    const ctx = contextFor(accountWith({}));
    expect(takeOver(ctx, callFor(activity, activity.variants[0]), activity.extras[0].cells[0].ref, null, () => null)).toBeNull();
  });
});

describe('takeover: the gear of another style where the setup wears the one the wiki packs', () => {
  it('takeover: otherStyle() names the style the inventory does not pack, else the one it packs least of', () => {
    const styleOf = (activity, held, packed) => otherStyle(contextFor(holding(held)), callFor(activity, activity.variants.find((variant) => variant.label === 'Ranged')), 'ranged', packed)?.label ?? null;
    const activity = page(['Shark']);
    const both = [ABYSSAL_WHIP, TRIDENT_OF_THE_SEAS];
    // On a Ranged setup, over an inventory that packs ranged gear: melee is the page's first style.
    expect(styleOf(activity, both, { ranged: 4 })).toBe('Melee');
    expect(styleOf(activity, both, { ranged: 4, melee: 5 })).toBe('Magic');
    expect(styleOf(activity, both, { ranged: 4, melee: 5, magic: 4 })).toBe('Magic');
    // A style the bank holds no weapon of is none to switch to, whatever armour there is.
    expect(styleOf(activity, [TRIDENT_OF_THE_SEAS, DHAROKS_HELM], { ranged: 4 })).toBe('Magic');
    expect(styleOf(activity, [TWISTED_BOW, DHAROKS_HELM], { ranged: 4 })).toBeNull();
    expect(styleOf(syntheticTables([{ label: 'Ranged', slots: { ...RANGED, weapon: ['Twisted bow'] } }]), both, { ranged: 4 })).toBeNull();
  });

  it('takeover: swapFor() takes what that table wears in the slot, while a copy is free', () => {
    const activity = page(['Shark']);
    const ctx = contextFor(holding([TRIDENT_OF_THE_SEAS, AHRIMS_HOOD]));
    const call = callFor(activity, activity.variants[1]);
    const magic = activity.variants[2];
    expect(swapFor(ctx, call, magic, 'weapon', () => null)).toMatchObject({ ownedId: TRIDENT_OF_THE_SEAS, kind: 'swap', variantId: magic.id, variantLabel: 'Magic', slot: 'weapon', cls: 'magic' });
    expect(swapFor(ctx, call, magic, 'weapon', () => 'worn')).toBeNull();
    expect(swapFor(ctx, call, magic, 'feet', () => null)).toBeNull();
  });

  it('takeover: a Ranged setup over an inventory of ranged switches carries the Magic gear in their cells', () => {
    const names = ['Twisted bow', 'Masori mask (f)', 'Masori body (f)', 'Masori chaps (f)', 'Shark'];
    const bank = [TWISTED_BOW, 27226, MASORI_BODY, 27232, TRIDENT_OF_THE_SEAS, AHRIMS_HOOD, MYSTIC_ROBE_TOP, MYSTIC_ROBE_BOTTOM, [SHARK, 100]];
    const names27 = [27226, 27232].map((id) => index().nameOf(id));
    expect(names27).toEqual(['Masori mask', 'Masori chaps']);

    // On the Ranged setup the bank's Masori is worn: its cells hold the Magic setup's gear.
    const { result, problems } = below(names, bank, 1);
    expect(problems).toEqual([]);
    expect(result.cells.slice(0, 4).map((cell) => [cell.status, cell.standIn?.kind, cell.chosen?.wikiName])).toEqual([
      ['substitute', 'swap', 'Trident of the Seas'],
      ['substitute', 'swap', "Ahrim's hood"],
      ['substitute', 'swap', index().nameOf(MYSTIC_ROBE_TOP)],
      ['substitute', 'swap', index().nameOf(MYSTIC_ROBE_BOTTOM)],
    ]);
    expect(reasonSentence(result.cells[0].reason)).toMatch(/^This setup wears Twisted bow, so the slot carries your magic weapon instead: /);
    // On the Magic setup the same cells hold the Masori, as the wiki packs it.
    const onMagic = below(names, bank, 2);
    expect(onMagic.problems).toEqual([]);
    expect(onMagic.result.cells.slice(0, 4).map((cell) => [cell.status, cell.standIn?.kind ?? null, cell.chosen?.wikiName ?? cell.ref.wikiName])).toEqual([
      ['owned', null, 'Twisted bow'], ['substitute', 'version', 'Masori mask'], ['substitute', 'version', 'Masori body'], ['substitute', 'version', 'Masori chaps'],
    ]);
  });
});

describe('takeover: no slot of the wiki stands empty while the bank holds food', () => {
  it('takeover: the slot of a covered switch, of an item nothing stands in for and of a later cell of a stood-in item holds food', () => {
    const { result, problems } = below(['Torva full helm', 'Guthix rest', 'Bandos godsword', 'Bandos godsword'], [HELM_OF_NEITIZNOT, ABYSSAL_WHIP, DRAGON_DAGGER_P, FIRE_CAPE, [SHARK, 9]]);
    expect(problems).toEqual([]);
    expect(result.cells.slice(0, 4).map((cell) => cell.held)).toEqual([1, 1, 1, 1]);
    expect(result.cells[0]).toMatchObject({ status: 'spare', chosen: { wikiName: 'Shark' }, coveredBy: { ownedId: HELM_OF_NEITIZNOT, by: 'worn' } });
    expect(result.cells[1]).toMatchObject({ status: 'spare', coveredBy: null });
    // A godsword is packed for its special attack, which the whip does not have: the dagger takes its
    // first cell, and the second holds food.
    expect(result.cells[2]).toMatchObject({ status: 'substitute', chosen: { wikiName: 'Dragon dagger(p++)' }, standIn: { kind: 'anySpecial' } });
    expect(result.cells[3]).toMatchObject({ status: 'spare', chosen: { wikiName: 'Shark' }, coveredBy: { ownedId: DRAGON_DAGGER_P, by: 'grid' } });

    // With two sharks one slot stays free, and the check says nothing: no food is left for it.
    const short = below(['Torva full helm', 'Guthix rest', 'Shark'], [HELM_OF_NEITIZNOT, ABYSSAL_WHIP, [SHARK, 2]]);
    expect(short.problems).toEqual([]);
    expect(short.result.cells.slice(0, 3).map((cell) => cell.held)).toEqual([1, 0, 1]);
  });

  it('takeover: the check fails on a slot left empty with food in the bank, on a stand-in left out and on one covered by nothing in use', () => {
    const made = (change) => {
      const names = ['Virtus mask', 'Guthix rest', 'Torva full helm'];
      const held = [AHRIMS_HOOD, HELM_OF_NEITIZNOT, ABYSSAL_WHIP, [SHARK, 5]];
      const activity = page(names);
      const ctx = contextFor(holding(held));
      const call = callFor(activity, activity.variants[0]);
      const selection = selectSlots(ctx, call, { explain: false });
      const worn = WORN_SLOTS.map((slot) => selection.slots[slot].pick?.ownedId).filter(Number.isInteger);
      const options = { mode: 'bank', special: [], carried: selection.special, roles: createRoleBook(ctx, call, { worn, carried: selection.special }) };
      const result = structuredClone(annotateInventory(activity.extras[0], ctx, { ...call, variant: null }, options));
      change(result);
      return checkInventory(result, activity.extras[0], ctx, { ...call, variant: null }, 'bank', options);
    };
    expect(made(() => {})).toEqual([]);
    expect(made((result) => { result.cells[1].held = 0; })).toEqual(expect.arrayContaining([expect.stringMatching(/^slot 2: the slot is left empty, and Shark is left in the bank/)]));
    expect(made((result) => { Object.assign(result.cells[0], { status: 'spare', standIn: null, chosen: result.cells[1].chosen }); }).length).toBeGreaterThan(0);
    expect(made((result) => { result.cells[2].coveredBy = { ...result.cells[2].coveredBy, ownedId: BANDOS_GODSWORD }; }).length).toBeGreaterThan(0);
    expect(made((result) => { result.cells[1].chosen = { wikiName: 'Abyssal whip', kind: 'item', id: ABYSSAL_WHIP, image: null }; }))
      .toEqual(expect.arrayContaining([expect.stringMatching(/^slot 2: the free slot holds 1 of Abyssal whip, which is nothing to heal with/)]));
  });
});
