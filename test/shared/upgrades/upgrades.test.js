// The list of the Upgrades page (src/shared/upgrades/upgrades.js). The gear tables are written by hand, or
// are those of the boss pages of the fixtures; the items, the prices, the wear requirements and the weapon
// order are the wiki's, the banks invented. What the engine wears decides every claim (ruling 1), so each
// rule is tried against a bank in which the quick reading of the lists would say something else.
import { describe, expect, it } from 'vitest';
import { listIdsOfName } from '../../../src/shared/items/wikiIndex.js';
import { buildGearOrder } from '../../../src/shared/setup/better.js';
import { summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { reasonSentence } from '../../../src/shared/setup/reasons.js';
import { SKILL_KEYS } from '../../../src/shared/skills.js';
import { PRICE_BANDS, SHOWN, WALKS_A_TURN, buildUpgrades, earnInSteps, fitsList, offeredSlot, placesOf } from '../../../src/shared/upgrades/upgrades.js';
import { accountWith, callFor, contextFor, groups, index, questNames, syntheticTables, tables } from '../setup/data.js';

const WHIP = 4151;
const SCIMITAR = 4587;
const RAPIER = 22324;
const MACE = 24417;
const SCYTHE = 22325;
const FURY = 6585;
const GLORY = 1704;
const STRENGTH = 1725;
const TORTURE = 19553;
const RANCOUR = 29801;
const DEFENDER = 12954;
const RUNE_DEFENDER = 8850;
const HELM = 10828;
const FACEGUARD = 24271;
const TORSO = 10551;
const BANDOS_BODY = 11832;
const PLATELEGS = 4087;
const BANDOS_LEGS = 11834;
const FIRE_CAPE = 6570;
const INFERNAL_CAPE = 21295;
const DRAGON_BOOTS = 11840;
const DRAGON_BOOTS_G = 22234;
const PRIMORDIALS = 13239;
const RUNE_BOOTS = 4131;
const BARROWS_GLOVES = 7462;
const VOID_TOP = 8839;
const VOID_ROBE = 8840;
const VOID_GLOVES = 8842;
const VOID_HELM = 11665;
const MAGIC_SHORTBOW = 861;
const RUNE_ARROW = 892;
const RUNE_CROSSBOW = 9185;
const DRAGON_CROSSBOW = 21902;
const BLOWPIPE = 12926;
const COMBAT_BRACELET = 11118;
const INFERNAL_CAPE_BROKEN = 21287;
const FEROCIOUS_GLOVES = 22981;

// A whole table for melee, and the bank that fills every slot of it with the first choice: only the lists a
// test puts over it can be improved.
const WHOLE = { weapon: ['Abyssal whip'], head: ['Helm of Neitiznot'], body: ['Fighter torso'], legs: ['Dragon platelegs'], cape: ['Fire cape'], feet: ['Dragon boots'] };
const FILLED = [WHIP, HELM, TORSO, PLATELEGS, FIRE_CAPE, DRAGON_BOOTS];

const levels = (level) => Object.fromEntries(SKILL_KEYS.map((skill) => [skill, { level, xp: 0, rank: null }]));
const QUESTS = Object.fromEntries(questNames().map((name) => [name, 'FINISHED']));
const holding = (ids, more = {}) => accountWith({ bank: ids.map((id) => ({ id, qty: 1 })), skills: levels(99), quests: QUESTS, ...more });

// bosses: { [name]: { slots, label, style }|[…] }, the gear tables of each, as a place of the page.
const placesFor = (ctx, bosses) => Object.entries(bosses).map(([name, written]) => {
  const activity = { ...syntheticTables([written].flat().map(({ label = 'Melee', slots }) => ({ label, slots }))), id: `boss:${name.toLowerCase()}` };
  const call = callFor(activity, null);
  return { activityId: activity.id, name, slayer: name === 'Slayer', call, summaries: summariseVariants(ctx, call) };
});

const melee = (slots = {}) => ({ slots: { ...WHOLE, ...slots } });

// → the model for an account and the bosses, with the wiki's own wear requirements.
async function upgradesOf(account, bosses, { ctx: more = {}, ...given } = {}) {
  const ctx = contextFor(account, more);
  return buildUpgrades({ ctx, places: placesFor(ctx, bosses), wear: tables().wearRequirements, gp: 0, ...given });
}

const entriesOf = (model) => model.groups.flatMap((group) => group.entries);
const namesOf = (model) => entriesOf(model).map((entry) => entry.name);
const entryOf = (model, name) => entriesOf(model).find((entry) => entry.name === name);
const keysOf = (model) => model.groups.map((group) => group.key);

describe('upgrades: what is offered', () => {
  it('offers an item the wiki lists above what the bank wears, with the bosses it is better at, the most gained first', async () => {
    const neck = ['Amulet of torture', 'Amulet of fury', 'Amulet of glory'];
    const model = await upgradesOf(holding([...FILLED, GLORY]), {
      Alpha: melee({ neck }),
      Beta: melee({ neck: ['Amulet of rancour', ...neck] }),
      Gamma: melee({ neck: ['Amulet of glory'] }),
    });

    const torture = entryOf(model, 'Amulet of torture');
    expect(torture).toMatchObject({ id: TORTURE, slot: 'neck', bosses: 2, slayer: false, goalId: null });
    expect(reasonSentence(torture.reason)).toBe('Better than what you have at 2 bosses.');
    // Alpha: choice 1 for choice 3 (0.4); Beta: choice 2 for choice 4 (0.4). On a par the order of the places stands.
    expect(torture.at.map(({ activityId, name, row, from, current }) => [activityId, name, row, from, current?.name])).toEqual([
      ['boss:alpha', 'Alpha', 1, 3, 'Amulet of glory'],
      ['boss:beta', 'Beta', 2, 4, 'Amulet of glory'],
    ]);
    expect(torture.at.map((each) => reasonSentence(each.reason))).toEqual([
      'Alpha, Melee: wiki choice 1. You have Amulet of glory, choice 3.',
      'Beta, Melee: wiki choice 2. You have Amulet of glory, choice 4.',
    ]);
    expect(torture.score).toBe(0.8);
    expect(torture.at.every((each) => each.variantId === 'Synthetic#g0')).toBe(true);
    // Better at one boss alone, and no weapon.
    expect(namesOf(model)).not.toContain('Amulet of rancour');
    // What the bank holds is never offered.
    expect(namesOf(model)).not.toContain('Amulet of glory');
  });

  it('a better tier of the same row is no upgrade, and neither is a lower row', async () => {
    const neck = ['Amulet of torture > Amulet of fury > Amulet of glory', 'Amulet of strength'];
    expect(namesOf(await upgradesOf(holding([...FILLED, GLORY]), { Alpha: melee({ neck }), Beta: melee({ neck }) }))).toEqual([]);
  });

  it('an empty slot is filled by any choice of the list', async () => {
    const neck = ['Amulet of torture', 'Amulet of glory'];
    const model = await upgradesOf(holding(FILLED), { Alpha: melee({ neck }), Beta: melee({ neck }) });

    expect(namesOf(model).sort()).toEqual(['Amulet of glory', 'Amulet of torture']);
    expect(entryOf(model, 'Amulet of glory').at[0]).toMatchObject({ row: 2, from: null, current: null });
    // The glory with charges left is the one to wear; the bare one is the first version of its page.
    expect(entryOf(model, 'Amulet of glory').id).toBe(1712);
    expect(reasonSentence(entryOf(model, 'Amulet of glory').at[0].reason)).toBe('Alpha, Melee: wiki choice 2. That slot is empty now.');
  });

  it('an item better at one boss only is offered as a weapon the wiki puts first there, and in no other slot', async () => {
    const weapon = ["Inquisitor's mace", 'Ghrazi rapier', 'Abyssal whip'];
    const model = await upgradesOf(holding(FILLED), { Alpha: melee({ weapon, neck: ['Amulet of torture'] }), Beta: melee() });

    expect(namesOf(model)).toEqual(["Inquisitor's mace"]);
    expect(entryOf(model, "Inquisitor's mace")).toMatchObject({ bosses: 1, score: 1.2 });
    expect(reasonSentence(entryOf(model, "Inquisitor's mace").reason)).toBe('Better than what you have at 1 boss.');
  });

  it('the general Slayer setup of the wiki is a place, and no boss', async () => {
    const neck = ['Amulet of torture', 'Amulet of fury'];
    const model = await upgradesOf(holding([...FILLED, FURY]), { Alpha: melee({ neck }), Slayer: melee({ neck }) });

    expect(entryOf(model, 'Amulet of torture')).toMatchObject({ bosses: 1, slayer: true });
    expect(reasonSentence(entryOf(model, 'Amulet of torture').reason)).toBe('Better than what you have at 1 boss and for Slayer.');
    const alone = await upgradesOf(holding(FILLED), { Slayer: melee({ weapon: ['Ghrazi rapier', 'Abyssal whip'] }) });
    expect(entryOf(alone, 'Ghrazi rapier')).toMatchObject({ bosses: 0, slayer: true });
    expect(reasonSentence(entryOf(alone, 'Ghrazi rapier').reason)).toBe('Better than what you have for Slayer.');
  });

  it('of bosses that share one page, a setup for one of them is claimed at that one, and opens there', async () => {
    const ctx = contextFor(holding([...FILLED, GLORY]));
    const neck = ['Amulet of torture', 'Amulet of glory'];
    const [kings, other] = placesFor(ctx, { 'Dagannoth Kings': [{ label: 'Magic (Rex only)', ...melee({ neck }) }], Vorkath: melee({ neck }) });
    const members = ['Prime', 'Rex', 'Supreme'].map((name) => ({ activityId: `boss:dagannoth-${name.toLowerCase()}`, name: `Dagannoth ${name}` }));
    const at = async (label) => {
      const [place] = placesFor(ctx, { 'Dagannoth Kings': [{ label, ...melee({ neck }) }] });
      const model = await buildUpgrades({ ctx, places: [{ ...place, activityId: members[0].activityId, members }, other], wear: tables().wearRequirements, gp: 0 });
      return entryOf(model, 'Amulet of torture').at.map(({ activityId, name }) => [activityId, name]);
    };

    expect(kings.name).toBe('Dagannoth Kings');
    expect(await at('Magic (Rex only)')).toContainEqual(['boss:dagannoth-rex', 'Dagannoth Kings']);
    // A setup that names none of them, or that a word of all their names does not tell apart, is the first one's.
    expect(await at('Melee')).toContainEqual(['boss:dagannoth-prime', 'Dagannoth Kings']);
    expect(await at('Dagannoth melee')).toContainEqual(['boss:dagannoth-prime', 'Dagannoth Kings']);
  });

  it('a boss counts once, with the style that gains the most there', async () => {
    const two = [
      { label: 'Melee', slots: { ...WHOLE, ring: ['Lightbearer', 'Berserker ring'] } },
      { label: 'Ranged', slots: { ...WHOLE, weapon: ['Magic shortbow'], ring: ['Ultor ring', 'Bellator ring', 'Lightbearer', 'Berserker ring'] } },
    ];
    const model = await upgradesOf(holding([...FILLED, MAGIC_SHORTBOW, 6737]), { Alpha: two, Beta: two });

    const ring = entryOf(model, 'Lightbearer');
    expect(ring).toMatchObject({ bosses: 2, at: [{ activityId: 'boss:alpha' }, { activityId: 'boss:beta' }] });
    // 0.75 × (1 − 0.8) for melee, and as much for ranged (0.6 − 0.4): the first of two that gain alike.
    expect(ring.at.map(({ setup, row, gain }) => [setup, row, gain])).toEqual([['Melee', 1, 0.15], ['Melee', 1, 0.15]]);
    // Both places counted their melee table, so the entry improves the melee style alone.
    expect(ring.styles).toEqual(['melee']);

    // Where the second style gains more, that one counts, and the boss with the more to gain stands first.
    const more = [two[0], { label: 'Ranged', slots: { ...two[1].slots, ring: ['Lightbearer', 'Ultor ring', 'Bellator ring', 'Berserker ring'] } }];
    const other = entryOf(await upgradesOf(holding([...FILLED, MAGIC_SHORTBOW, 6737]), { Alpha: two, Beta: more }), 'Lightbearer');
    expect(other.at.map(({ name, setup, gain }) => [name, setup, gain])).toEqual([['Beta', 'Ranged', 0.45], ['Alpha', 'Melee', 0.15]]);
    // Beta counted its ranged table and Alpha its melee one: both styles, in the fixed order.
    expect(other.styles).toEqual(['melee', 'ranged']);
  });

  it('the special-attack weapons and the ammunition of a list are never offered', async () => {
    const more = { ammo: ['Dragon arrow', 'Rune arrow'], special: ['Dragon claws', 'Dragon dagger'] };
    expect(namesOf(await upgradesOf(holding([...FILLED]), { Alpha: melee(more), Beta: melee(more) }))).toEqual([]);
    const bow = { label: 'Ranged', slots: { ...WHOLE, weapon: ['Magic shortbow'], ...more, ammo: ['Amethyst arrow', 'Rune arrow'] } };
    // Neither offered nor counted as left out.
    expect(await upgradesOf(holding([...FILLED, MAGIC_SHORTBOW, RUNE_ARROW]), { Alpha: bow, Beta: bow })).toMatchObject({ groups: [], hidden: null });
  });

  it('a list offers what is worn in its own slot: the ammunition a weapon cell names is none, here or in the table of wear requirements', async () => {
    expect(['weapon', 'twoHanded', 'shield', 'neck', 'ammo', 'special'].map(offeredSlot)).toEqual(['weapon', 'weapon', 'shield', 'neck', null, null]);
    const BOLT_RACK = 4740;
    const RUBY_BOLTS_E = 21944;
    // The ids of the lists of scripts/data/build-wear-requirements.mjs, which sees the setups as the page shows them.
    expect([BOLT_RACK, RUBY_BOLTS_E, BLOWPIPE, SCYTHE, RUNE_CROSSBOW].map((id) => fitsList(index(), 'weapon', id))).toEqual([false, false, true, true, true]);
    expect(fitsList(index(), 'twoHanded', SCYTHE)).toBe(true);
    expect(fitsList(index(), 'ammo', BOLT_RACK)).toBe(false);
    expect(fitsList(index(), 'legs', SCYTHE)).toBe(false);
    // As the wiki writes it at Araxxor: the bolts beside the crossbow, and on a row of their own.
    const weapon = ["Karil's crossbow + Bolt rack", 'Ruby dragon bolts (e)', 'Rune crossbow'];
    const bow = { label: 'Ranged', slots: { ...WHOLE, weapon } };
    expect(namesOf(await upgradesOf(holding([...FILLED.filter((id) => id !== WHIP), RUNE_CROSSBOW]), { Alpha: bow, Beta: bow }))).toEqual(["Karil's crossbow"]);
  });

  it('a weapon spent as it is used is no more offered than ammunition: what is thrown, and chinchompas, but not a blowpipe', async () => {
    const BLACK_CHINCHOMPA = 11959;
    const AMETHYST_DART = 25849;
    const RUNE_KNIFE = 868;
    expect([BLACK_CHINCHOMPA, AMETHYST_DART, RUNE_KNIFE, BLOWPIPE].map((id) => fitsList(index(), 'weapon', id))).toEqual([false, false, false, true]);
    // Priced by the piece, one would stand under "You can buy now" for the price of one chinchompa.
    const thrown = { label: 'Ranged', slots: { ...WHOLE, weapon: ['Black chinchompa', 'Amethyst dart', 'Rune knife', 'Toxic blowpipe', 'Rune crossbow'] } };
    const model = await upgradesOf(holding([...FILLED, RUNE_CROSSBOW]), { Alpha: thrown, Beta: thrown });
    expect(namesOf(model)).toEqual(['Toxic blowpipe']);
    // Neither offered nor counted as left out.
    expect(model.hidden).toBeNull();
  });

  it('the second part of a cell is brought beside the first, and is no choice of its own', async () => {
    const neck = ['Amulet of torture + Necklace of anguish', 'Amulet of fury'];
    expect(namesOf(await upgradesOf(holding([...FILLED, FURY]), { Alpha: melee({ neck }), Beta: melee({ neck }) }))).toEqual(['Amulet of torture']);
  });

  it('the darts of a blowpipe are its ammunition, also where the list names them beside it', async () => {
    const weapon = ['Toxic blowpipe / Amethyst dart', 'Twisted bow', 'Rune crossbow'];
    const model = await upgradesOf(holding([...FILLED, RUNE_CROSSBOW]), { Alpha: { label: 'Ranged', slots: { ...WHOLE, weapon } }, Beta: { label: 'Ranged', slots: { ...WHOLE, weapon } } });

    expect(namesOf(model)).toEqual(['Toxic blowpipe', 'Twisted bow']);
  });

  it('two names of one item are one entry, under the name the lists write most', async () => {
    const lists = (name) => melee({ weapon: [name, 'Abyssal whip'] });
    const model = await upgradesOf(holding(FILLED), { Alpha: lists('Abyssal dagger'), Beta: lists('Abyssal dagger (p++)'), Gamma: lists('Abyssal dagger (p++)') });

    expect(namesOf(model)).toEqual(['Abyssal dagger (p++)']);
    expect(entriesOf(model)[0]).toMatchObject({ id: 13271, bosses: 3 });
  });

  it('a slot the wiki leaves out of a table is not filled there, and neither is one it leaves empty on purpose', async () => {
    const neck = ['Amulet of torture', 'Amulet of fury'];
    const model = await upgradesOf(holding([...FILLED, FURY]), { Alpha: melee({ neck }), Beta: melee(), Gamma: melee({ neck }), Delta: melee({ neck: ['text: None', 'Amulet of torture'] }) });

    expect(entryOf(model, 'Amulet of torture').at.map((each) => each.name)).toEqual(['Alpha', 'Gamma']);
  });

  it('a table for free-to-play, for a part of a setup or for a special purpose says nothing of what to get', async () => {
    const neck = ['Amulet of torture', 'Amulet of glory'];
    const held = holding([...FILLED, GLORY]);
    const free = { label: 'Melee (free-to-play)', slots: { ...WHOLE, neck } };
    expect(namesOf(await upgradesOf(held, { Alpha: free, Beta: free }))).toEqual([]);
    const part = { label: 'Melee', slots: { weapon: ['Abyssal whip'], neck } };
    expect(namesOf(await upgradesOf(held, { Alpha: part, Beta: part }))).toEqual([]);
    const pure = { label: 'Pure', slots: { ...WHOLE, neck } };
    expect(namesOf(await upgradesOf(held, { Alpha: pure, Beta: pure }))).toEqual([]);
    // Nor a table the task rules out, or one written for an account that has what this one lacks.
    for (const change of [{ avoid: true }, { requires: [{ text: 'A requirement', status: 'unmet' }] }]) {
      const ctx = contextFor(held);
      const places = placesFor(ctx, { Alpha: melee({ neck }), Beta: melee({ neck }) });
      const given = { ctx, wear: tables().wearRequirements, gp: 0 };
      expect(namesOf(await buildUpgrades({ ...given, places }))).toEqual(['Amulet of torture']);
      expect(namesOf(await buildUpgrades({ ...given, places: places.map((place) => ({ ...place, summaries: place.summaries.map((summary) => ({ ...summary, ...change })) })) })), JSON.stringify(change)).toEqual([]);
    }
    // Beside such a table the whole one of the style is read.
    expect(entryOf(await upgradesOf(held, { Alpha: [free, melee({ neck })], Beta: [melee({ neck }), part] }), 'Amulet of torture').bosses).toBe(2);
  });
});

describe('upgrades: the engine decides', () => {
  const cell = (name) => `[[File:${name}.png|link=${name}]] [[${name}]]`;
  const orderOf = (...lists) => buildGearOrder(lists.flatMap(([n, slot, ...names]) => Array.from({ length: n }, () => ({ slots: { [slot]: names.map(cell) } }))), (name, slot) => listIdsOfName(index(), groups(), name, slot));

  it('a set that only works whole is offered no piece of, until the account lacks the last one', async () => {
    const slots = { ...WHOLE, head: ['Void melee helm', 'Helm of Neitiznot'], body: ['Void knight top', 'Fighter torso'], legs: ['Void knight robe', 'Dragon platelegs'], hands: ['Void knight gloves'] };
    const milestones = [];
    const none = await upgradesOf(holding(FILLED), { Alpha: { slots }, Beta: { slots } }, { milestones });
    expect(none.hidden).toBeNull();

    // With three pieces in the bank the helm completes the set, and the engine then wears all four.
    const three = await upgradesOf(holding([...FILLED, VOID_TOP, VOID_ROBE, VOID_GLOVES]), { Alpha: { slots }, Beta: { slots } }, { milestones });
    expect(three.hidden.params).toEqual({ noGoal: 1 });
  });

  it('an item the engine passes over for what the bank has is no upgrade, whatever the list says', async () => {
    // The lists of the wiki place the torture above the fury, and the anguish is of another style.
    const gearOrder = orderOf([20, 'neck', 'Amulet of torture', 'Amulet of fury', 'Amulet of glory']);
    const neck = ['Amulet of rancour', 'Amulet of fury', 'Amulet of glory'];
    const bosses = { Alpha: melee({ neck }), Beta: melee({ neck }) };
    const model = await upgradesOf(holding([...FILLED, GLORY, TORTURE]), bosses, { ctx: { gearOrder } });

    // The torture is worn in the place of the glory. The fury stands in the list above the glory, and the
    // engine would go on wearing the torture.
    expect(namesOf(model)).toEqual(['Amulet of rancour']);
    expect(entriesOf(model)[0].at[0]).toMatchObject({ row: 1, from: null, current: { id: TORTURE, name: 'Amulet of torture' } });
    // It counts as the glory it is worn above: choice 1 for choice 3.
    expect(entriesOf(model)[0].at[0].gain).toBe(0.4);
    expect(reasonSentence(entriesOf(model)[0].at[0].reason)).toBe('Alpha, Melee: wiki choice 1. You have Amulet of torture, which is not on that list.');
  });

  it('where what is worn is on no row, an item the lists place below it is left out, and one they never met with is not', async () => {
    const neck = ['Amulet of torture', 'Amulet of glory'];
    const bosses = { Alpha: melee({ neck }), Beta: melee({ neck }) };
    const held = holding([...FILLED, STRENGTH]);
    // Three of five place the Amulet of strength above the glory: too few for the engine to call it clear.
    const gearOrder = orderOf([3, 'neck', 'Amulet of strength', 'Amulet of glory'], [2, 'neck', 'Amulet of glory', 'Amulet of strength']);

    expect(namesOf(await upgradesOf(held, bosses, { ctx: { gearOrder } }))).toEqual(['Amulet of torture']);
    expect(namesOf(await upgradesOf(held, bosses)).sort()).toEqual(['Amulet of glory', 'Amulet of torture']);
  });

  it('what is worn beside a weapon counts only where the account wields one there', async () => {
    const neck = ['Amulet of torture', 'Amulet of fury'];
    const weak = (ids) => holding(ids, { skills: { ...levels(99), attack: { level: 60, xp: 0, rank: null } } });
    const unarmed = [...FILLED.filter((id) => id !== WHIP), FURY];
    // The bank has no weapon of the list that the account can wield: the engine leaves the slot empty, and
    // there is no fight in that style for an amulet to be better at. The whip asks for 70 Attack.
    const armless = await upgradesOf(weak(unarmed), { Alpha: melee({ neck }), Beta: melee({ neck }) });
    expect(entriesOf(armless)).toEqual([]);
    expect(armless.hidden.params).toEqual({ unmet: 1 });
    // With a weapon of the list that it wields there, the same lists count.
    const weapon = ['Abyssal whip', 'Dragon scimitar'];
    expect(namesOf(await upgradesOf(weak([...unarmed, SCIMITAR]), { Alpha: melee({ weapon, neck }), Beta: melee({ weapon, neck }) }))).toEqual(['Amulet of torture']);
    // A weapon it can wield is offered there, as before.
    expect(namesOf(await upgradesOf(weak(unarmed), { Alpha: melee({ weapon, neck: ['Amulet of fury'] }), Beta: melee({ weapon, neck: ['Amulet of fury'] }) }))).toEqual(['Dragon scimitar']);
  });

  it('a weapon for both hands is measured against the weapon it replaces, and takes nothing from the shield', async () => {
    const slots = { ...WHOLE, weapon: ['Abyssal whip', 'Dragon scimitar'], twoHanded: ['Scythe of Vitur', 'Dragon 2h sword'], shield: ['Dragon defender', 'Rune defender'] };
    const wear = { rows: [{ names: ['Scythe of Vitur'], requires: null, says: 'nothing', reviewed: true }, { names: ['Abyssal whip'], requires: null, says: 'nothing', reviewed: true }] };
    const held = holding([...FILLED.filter((id) => id !== WHIP), SCIMITAR, DEFENDER]);
    const model = await upgradesOf(held, { Alpha: { slots }, Beta: { slots } }, { wear });

    expect(entryOf(model, 'Scythe of Vitur')).toMatchObject({ bosses: 2, slot: 'weapon' });
    expect(entryOf(model, 'Scythe of Vitur').at[0]).toMatchObject({ row: 1, from: 2, current: { name: 'Dragon scimitar' }, gain: 0.6 });
  });

  it('a shield is no upgrade beside a weapon for both hands', async () => {
    const slots = { ...WHOLE, weapon: undefined, twoHanded: ['Scythe of Vitur'], shield: ['Elysian spirit shield', 'Dragonfire shield'] };
    delete slots.weapon;
    const held = holding([...FILLED.filter((id) => id !== WHIP), SCYTHE]);
    expect(namesOf(await upgradesOf(held, { Alpha: { slots }, Beta: { slots } }))).toEqual([]);
  });

  it('a crossbow the bank holds no bolts for is not offered: readiness would not let the setup wear it', async () => {
    // Weapon readiness is uniform across the Setup card and the Upgrades page, so the page will never
    // recommend a weapon the card would refuse to equip. The bank has arrows but no bolts, so none of the
    // crossbows can be worn and none are offered; the arrow-firing Twisted bow is both wearable and offered.
    const slots = { ...WHOLE, weapon: ['Toxic blowpipe', 'Twisted bow', 'Dragon crossbow', 'Armadyl crossbow', 'Rune crossbow'], ammo: ['Rune arrow'] };
    const account = accountWith({ bank: [...FILLED.filter((id) => id !== WHIP), MAGIC_SHORTBOW].map((id) => ({ id, qty: 1 })).concat({ id: RUNE_ARROW, qty: 2000 }), skills: levels(99), quests: QUESTS });
    const bosses = { Alpha: { label: 'Ranged', slots }, Beta: { label: 'Ranged', slots } };
    const names = namesOf(await upgradesOf(account, bosses));

    expect(names).toContain('Twisted bow');
    expect(names).not.toContain('Dragon crossbow');
    expect(names).not.toContain('Armadyl crossbow');
    expect(names).not.toContain('Rune crossbow');
  });

  it('the same item in another form is held: an ornamented one, and one marked as of no use', async () => {
    const feet = ['Primordial boots', 'Dragon boots', 'Rune boots'];
    const bosses = { Alpha: melee({ feet }), Beta: melee({ feet }) };
    const bare = FILLED.filter((id) => id !== DRAGON_BOOTS);

    expect(namesOf(await upgradesOf(holding([...bare, DRAGON_BOOTS_G]), bosses))).toEqual(['Primordial boots']);
    expect(namesOf(await upgradesOf(holding([...bare, RUNE_BOOTS]), bosses))).toEqual(['Dragon boots', 'Primordial boots']);

    // "I can't use this" on the Dragon boots: the Rune boots are worn, and the Dragon boots are not offered.
    const marked = holding([...bare, DRAGON_BOOTS, RUNE_BOOTS], { manual: { unusable: [DRAGON_BOOTS] } });
    const model = await upgradesOf(marked, bosses);
    expect(namesOf(model)).toEqual(['Primordial boots']);
    expect(entriesOf(model)[0].at[0]).toMatchObject({ from: 3, current: { name: 'Rune boots' } });
  });

  it('a broken item is held: what it needs is a repair, and no second one is offered', async () => {
    const cape = ['Infernal cape', 'Fire cape'];
    const bosses = { Alpha: melee({ cape }), Beta: melee({ cape }) };
    const milestones = [{ id: 'infernal-cape', have: { t: 'item', anyOf: [INFERNAL_CAPE] } }];

    expect(namesOf(await upgradesOf(holding(FILLED), bosses, { milestones }))).toEqual(['Infernal cape']);
    expect(namesOf(await upgradesOf(holding([...FILLED, INFERNAL_CAPE_BROKEN]), bosses, { milestones }))).toEqual([]);
  });

  it('an item marked as of no use is not offered where the bank no longer holds it, by a mark on any form of it', async () => {
    const feet = ['Primordial boots', 'Dragon boots', 'Rune boots'];
    const bosses = { Alpha: melee({ feet }), Beta: melee({ feet }) };
    const bare = [...FILLED.filter((id) => id !== DRAGON_BOOTS), RUNE_BOOTS];

    for (const mark of [PRIMORDIALS, 31091]) {
      const ids = index().family(PRIMORDIALS).includes(mark) ? [mark] : [PRIMORDIALS];
      expect(namesOf(await upgradesOf(holding(bare, { manual: { unusable: ids } }), bosses)), String(mark)).toEqual(['Dragon boots']);
    }
    expect(namesOf(await upgradesOf(holding(bare, { manual: { unusable: [DRAGON_BOOTS_G] } }), bosses))).toEqual(['Primordial boots']);
  });

  it('an item in the inventory, worn or in a manual entry is held like one in the bank', async () => {
    const neck = ['Amulet of torture', 'Amulet of fury'];
    const bosses = { Alpha: melee({ neck }), Beta: melee({ neck }) };
    for (const more of [{ inventory: [{ id: TORTURE, qty: 1 }] }, { equipment: [{ id: TORTURE, qty: 1 }] }, { manual: { owned: [TORTURE] } }]) {
      expect(namesOf(await upgradesOf(holding([...FILLED, FURY], more), bosses)), JSON.stringify(more)).toEqual([]);
    }
  });

  it('each entry is measured against the bank as it is, not against another entry', async () => {
    const neck = ['Amulet of rancour', 'Amulet of torture', 'Amulet of fury'];
    const model = await upgradesOf(holding([...FILLED, FURY]), { Alpha: melee({ neck }), Beta: melee({ neck }) });

    expect(entriesOf(model).map((entry) => [entry.name, entry.at[0].from, entry.score])).toEqual([['Amulet of rancour', 3, 0.8], ['Amulet of torture', 3, 0.4]]);
  });

  it('a bank that has everything is offered nothing, and the page says so', async () => {
    const neck = ['Amulet of rancour', 'Amulet of torture'];
    const model = await upgradesOf(holding([...FILLED, RANCOUR]), { Alpha: melee({ neck }), Beta: melee({ neck }) });

    expect(model).toMatchObject({ state: 'ok', groups: [], hidden: null });
    expect(reasonSentence(model.none)).toBe('Nothing was found that the wiki lists above your gear and that you can wear now.');
  });

  it('does not change the account or the context it is given', async () => {
    const account = holding([...FILLED, GLORY]);
    const before = structuredClone(account);
    const neck = ['Amulet of torture', 'Amulet of glory'];
    await upgradesOf(account, { Alpha: melee({ neck }), Beta: melee({ neck }) });

    expect(account).toEqual(before);
  });
});

describe('upgrades: what can be worn', () => {
  const bosses = (slots) => ({ Alpha: melee(slots), Beta: melee(slots) });

  it('an item with a level or a quest the account has not is left out and counted', async () => {
    const weapon = ['Ghrazi rapier', 'Dragon scimitar', 'Rune scimitar'];
    const bare = FILLED.filter((id) => id !== WHIP).concat(1333);
    const low = holding(bare, { skills: { ...levels(99), attack: { level: 70, xp: 0, rank: null } } });
    const model = await upgradesOf(low, bosses({ weapon }));
    expect(namesOf(model)).toEqual(['Dragon scimitar']);
    expect(reasonSentence(model.hidden)).toBe('1 item is left out because you cannot wear it yet.');
    expect(reasonSentence(entriesOf(model)[0].wear)).toBe('To wear it: Attack 60 and Monkey Madness I. Met.');

    const noQuest = holding(bare, { quests: { ...QUESTS, 'Monkey Madness I': 'NOT_STARTED' } });
    expect(namesOf(await upgradesOf(noQuest, bosses({ weapon })))).toEqual(['Ghrazi rapier']);
  });

  it('where the sync has told no levels, an item that needs one is counted as not known, not as out of reach', async () => {
    const account = accountWith({ bank: [...FILLED, STRENGTH].map((id) => ({ id, qty: 1 })) });
    const model = await upgradesOf(account, bosses({ neck: ['Amulet of torture', 'Amulet of fury', 'Amulet of strength'] }));

    expect(namesOf(model)).toEqual(['Amulet of fury']);
    expect(model.hidden.params).toEqual({ unknown: 1 });
  });

  it('a page that names no requirement says so, and one that says there is none says that', async () => {
    const model = await upgradesOf(holding(FILLED), bosses({ neck: ['Amulet of fury', 'Amulet of glory'] }));

    expect(reasonSentence(entryOf(model, 'Amulet of fury').wear)).toBe("The item's wiki page names no requirement to wear it.");
    expect(reasonSentence(entryOf(model, 'Amulet of glory').wear)).toBe("The item's wiki page says that nothing is needed to wear it.");
  });

  it('a note of the row goes with it', async () => {
    const wear = { rows: [{ names: ['Amulet of fury'], requires: { t: 'skill', skill: 'attack', level: 2 }, says: 'requirement', note: 'One more thing.', reviewed: true }] };
    const model = await upgradesOf(holding(FILLED), bosses({ neck: ['Amulet of fury'] }), { wear });

    expect(reasonSentence(entriesOf(model)[0].wear)).toBe('To wear it: Attack 2. Met. The wiki adds: One more thing.');
  });

  it('a row is found by any spelling of a name, and by the page of the item where the lists name it otherwise', async () => {
    const neck = ['Amulet of fury', 'Amulet of glory'];
    // The page "Amulet of fury" under a name the wiki gave it later, as a row names it once the item index has it.
    const renamed = { rows: [{ names: ['Amulet of anger'], requires: null, page: 'Amulet of fury', sentence: null, says: 'nothing', reviewed: true }] };
    expect(namesOf(await upgradesOf(holding([...FILLED, GLORY]), bosses({ neck }), { wear: renamed }))).toEqual(['Amulet of fury']);
    const lower = { rows: [{ names: ['amulet of fury'], requires: null, page: 'Fury', sentence: null, says: 'nothing', reviewed: true }] };
    expect(namesOf(await upgradesOf(holding([...FILLED, GLORY]), bosses({ neck }), { wear: lower }))).toEqual(['Amulet of fury']);
  });

  it('a name without a row, and a row nobody has reviewed, are not guessed at', async () => {
    const row = { names: ['Amulet of fury'], requires: null, says: 'nothing', reviewed: false };
    const model = await upgradesOf(holding(FILLED), bosses({ neck: ['Amulet of fury', 'Amulet of glory'] }), { wear: { rows: [row] } });

    expect(namesOf(model)).toEqual([]);
    expect(reasonSentence(model.hidden)).toBe('2 items are left out because GearScape has not read what they need.');
    expect(reasonSentence(model.none)).toBe('Nothing was found that the wiki lists above your gear and that you can wear now.');
  });
});

describe('upgrades: prices and groups', () => {
  const FEW = { Alpha: melee({ neck: ['Amulet of rancour', 'Amulet of torture', 'Amulet of fury', 'Amulet of glory'] }), Beta: melee({ neck: ['Amulet of rancour', 'Amulet of torture', 'Amulet of fury', 'Amulet of glory'] }) };
  const cost = (price) => ({ high: price, low: price });
  const prices = (more = {}) => ({ [RANCOUR]: cost(50e6), [TORTURE]: cost(10e6), [FURY]: cost(3e6), [GLORY]: cost(12e3), ...more });
  const shape = (model) => model.groups.map(({ key, upTo, entries }) => [key, upTo ?? null, entries.map((entry) => entry.name)]);

  it('splits by the cash of the account, and what it cannot pay yet by price, the nearest band first', async () => {
    const model = await upgradesOf(holding(FILLED), FEW, { gp: 3e6, ctx: { prices: prices() } });

    expect(shape(model)).toEqual([
      ['buy', null, ['Amulet of fury', 'Amulet of glory']],
      ['save', 1e7, ['Amulet of torture']],
      ['save', 1e8, ['Amulet of rancour']],
    ]);
    expect(model).toMatchObject({ state: 'ok', ironman: false, gp: 3e6 });
    expect(model.groups.map((group) => group.heading)).toEqual(['You can buy now', 'Worth saving for', 'Worth saving for']);
    expect(entriesOf(model).map((entry) => entry.price)).toEqual([3e6, 12e3, 10e6, 50e6]);
  });

  it('orders a group by how much higher the wiki lists the item, and shows ten to buy and five of a band', async () => {
    const model = await upgradesOf(holding(FILLED), FEW, { gp: 1e9, ctx: { prices: prices() } });

    expect(shape(model)).toEqual([['buy', null, ['Amulet of rancour', 'Amulet of torture', 'Amulet of fury', 'Amulet of glory']]]);
    expect(entriesOf(model).map((entry) => entry.score)).toEqual([2, 1.6, 1.2, 0.8]);
    expect(SHOWN).toEqual({ buy: 10, save: 5, all: 10, unpriced: 5, earn: 5 });
    expect(PRICE_BANDS).toEqual([1e6, 1e7, 1e8, null]);
    expect(reasonSentence(model.order)).toMatch(/This says nothing about damage\.$/);
  });

  it('of two items the wiki lifts alike the one better at more bosses stands first, then the cheaper one', async () => {
    const weapon = ["Ghrazi rapier / Inquisitor's mace", 'Abyssal whip'];
    const twice = { Alpha: melee({ weapon }), Beta: melee({ weapon }) };
    const given = { gp: 1e9, ctx: { prices: { [MACE]: cost(23e6), [RAPIER]: cost(350e6), [TORTURE]: cost(10e6), [BANDOS_LEGS]: cost(30e6) } } };
    expect(namesOf(await upgradesOf(holding(FILLED), twice, given))).toEqual(["Inquisitor's mace", 'Ghrazi rapier']);

    // The neck gains 0.4 at two bosses, the legs 0.2 at four.
    const legs = ['Bandos tassets', 'Dragon platelegs'];
    const neck = ['Amulet of torture', 'Bonecrusher necklace', 'Amulet of glory'];
    const four = { Alpha: melee({ neck, legs }), Beta: melee({ neck, legs }), Gamma: melee({ legs }), Delta: melee({ legs }) };
    const model = await upgradesOf(holding([...FILLED, GLORY]), four, given);
    expect(entriesOf(model).map(({ name, score, bosses }) => [name, score, bosses])).toEqual([['Bandos tassets', 0.8, 4], ['Amulet of torture', 0.8, 2]]);
  });

  it('without known cash, or without prices, there is one list and no word of what can be bought', async () => {
    const unknown = await upgradesOf(holding(FILLED), FEW, { gp: null, ctx: { prices: prices() } });
    expect(shape(unknown)).toEqual([['all', null, ['Amulet of rancour', 'Amulet of torture', 'Amulet of fury', 'Amulet of glory']]]);
    expect(entriesOf(unknown).map((entry) => entry.price)).toEqual([50e6, 10e6, 3e6, 12e3]);

    const bare = await upgradesOf(holding(FILLED), FEW, { gp: 1e9, ctx: { prices: null } });
    expect(keysOf(bare)).toEqual(['all']);
    expect(entriesOf(bare).every((entry) => entry.price === null)).toBe(true);
  });

  it('an item without a price is never one the account can buy', async () => {
    const some = prices();
    delete some[FURY];
    const model = await upgradesOf(holding(FILLED), FEW, { gp: 1e9, ctx: { prices: some } });

    expect(shape(model)).toEqual([['buy', null, ['Amulet of rancour', 'Amulet of torture', 'Amulet of glory']], ['unpriced', null, ['Amulet of fury']]]);
    expect(entryOf(model, 'Amulet of fury').price).toBeNull();
  });

  it.each(['ironman', 'hardcore', 'ultimate', 'group'])('an account in the mode %s reads one list without a price and without a word of buying', async (mode) => {
    const account = { ...holding(FILLED), mode };
    const model = await upgradesOf(account, FEW, { gp: 1e9, ctx: { prices: prices() } });

    expect(shape(model)).toEqual([['all', null, ['Amulet of rancour', 'Amulet of torture', 'Amulet of fury', 'Amulet of glory']]]);
    expect(model).toMatchObject({ ironman: true, gp: null });
    expect(JSON.stringify(model)).not.toMatch(/\bbuy|bought|"price":\d/i);
  });

  it('an unknown bank has no list, and nothing is said of what was found', async () => {
    const account = accountWith({ skills: levels(99), quests: QUESTS });
    const model = await upgradesOf(account, FEW, { gp: null });

    expect(model).toEqual({ state: 'noBank', ironman: false, gp: null, order: null, groups: [], hidden: null, none: null });
  });

  it('is plain data: it survives the way to the renderer', async () => {
    const model = await upgradesOf(holding(FILLED), FEW, { gp: 3e6, ctx: { prices: prices() } });
    expect(JSON.parse(JSON.stringify(model))).toEqual(model);
  });
});

describe('upgrades: to earn', () => {
  const item = (...ids) => ({ t: 'item', anyOf: ids });
  const MILESTONES = [
    { id: 'infernal-cape', name: 'Infernal cape', requires: { t: 'kc', boss: 'tzkal-zuk', n: 1 }, have: item(INFERNAL_CAPE) },
    { id: 'barrows-gloves', name: 'Barrows gloves', requires: null, have: item(BARROWS_GLOVES) },
    { id: 'dragon-defender', name: 'Dragon defender', requires: null, have: { t: 'any', of: [item(DEFENDER), item(22322)] } },
    { id: 'helm-of-neitiznot', name: 'Helm of neitiznot', requires: null, have: { t: 'any', of: [item(HELM), item(FACEGUARD)] } },
    { id: 'rune-things', name: 'A milestone without an item', requires: null, have: null },
  ];
  const slots = { cape: ['Infernal cape', 'Fire cape'], hands: ['Barrows gloves', 'Dragon gloves'], shield: ['Avernic defender', 'Dragon defender', 'Rune defender'], head: ['Neitiznot faceguard', 'Helm of Neitiznot'] };
  const bosses = { Alpha: melee(slots), Beta: melee(slots) };

  it('what cannot be traded is offered where a milestone gives it, with the goal it opens, and counted where none does', async () => {
    const model = await upgradesOf(holding([...FILLED, RUNE_DEFENDER]), bosses, { milestones: MILESTONES });

    expect(model.groups).toHaveLength(1);
    expect(model.groups[0]).toMatchObject({ key: 'earn', heading: 'To earn', shown: 5 });
    expect(entriesOf(model).map(({ name, goalId, price, wear }) => [name, goalId, price, reasonSentence(wear)])).toEqual([
      ['Barrows gloves', 'unlock:barrows-gloves', null, "The item's wiki page says that nothing is needed to wear it."],
      ['Dragon defender', 'unlock:dragon-defender', null, 'To wear it: Defence 60. Met.'],
      ['Infernal cape', 'unlock:infernal-cape', null, "The item's wiki page names no requirement to wear it."],
    ]);
    // The Dragon gloves, the Avernic defender and the faceguard: a milestone that takes the better item for
    // its own is no way to that item.
    expect(reasonSentence(model.hidden)).toBe('3 items are left out because they cannot be traded and GearScape has no goal that leads to them.');
  });

  it('what can be earned now stands first, in the order of the groups of Next steps, and says where its goal stands', async () => {
    const steps = { 'unlock:infernal-cape': 'now', 'unlock:barrows-gloves': 'later', 'unlock:helm-of-neitiznot': 'unknown' };
    const stepOf = (goalId) => steps[goalId] ?? null;
    const model = await upgradesOf(holding([...FILLED, RUNE_DEFENDER]), bosses, { milestones: MILESTONES, stepOf });

    // By the score alone the gloves stand first and the cape last. A goal Next steps does not list (done, or
    // not one of its goals) comes after those it lists, with nothing said of it.
    expect(entriesOf(model).map(({ name, step }) => [name, step === null ? null : reasonSentence(step)])).toEqual([
      ['Infernal cape', 'Its goal stands in Next steps under Do now.'],
      ['Barrows gloves', 'Its goal stands in Next steps under Longer term.'],
      ['Dragon defender', null],
    ]);
    // Without the groups, the order is the score's, and nothing is said.
    const plain = await upgradesOf(holding([...FILLED, RUNE_DEFENDER]), bosses, { milestones: MILESTONES });
    expect(entriesOf(plain).map(({ name, step }) => [name, step])).toEqual([['Barrows gloves', null], ['Dragon defender', null], ['Infernal cape', null]]);
    // What can be bought says nothing of it.
    const bought = await upgradesOf(holding(FILLED), { Alpha: melee({ neck: ['Amulet of torture'] }), Beta: melee({ neck: ['Amulet of torture'] }) }, { stepOf });
    expect(entriesOf(bought).map(({ step }) => step)).toEqual([null]);
    // earnInSteps() orders a list that was made without them, as the engines do with Next steps of now.
    expect(earnInSteps(plain, stepOf)).toEqual(model);
    expect(earnInSteps(model, () => null)).toEqual(plain);
  });

  it('what the account could not wear is not to earn yet, and is counted like any other', async () => {
    const milestones = [...MILESTONES, { id: 'ferocious-gloves', have: item(FEROCIOUS_GLOVES) }];
    const hands = ['Ferocious gloves', 'Barrows gloves', 'Combat bracelet'];
    const gloves = { Alpha: melee({ hands }), Beta: melee({ hands }) };
    const low = holding([...FILLED, COMBAT_BRACELET], { skills: { ...levels(99), attack: { level: 79, xp: 0, rank: null } } });

    expect(namesOf(await upgradesOf(holding([...FILLED, COMBAT_BRACELET]), gloves, { milestones }))).toEqual(['Ferocious gloves', 'Barrows gloves']);
    const model = await upgradesOf(low, gloves, { milestones });
    expect(namesOf(model)).toEqual(['Barrows gloves']);
    expect(model.hidden.params).toEqual({ unmet: 1 });
  });

  it('an ironman has the same list to earn', async () => {
    const account = { ...holding([...FILLED, RUNE_DEFENDER]), mode: 'ironman' };
    const model = await upgradesOf(account, bosses, { milestones: MILESTONES });
    expect(keysOf(model)).toEqual(['earn']);
    expect(JSON.stringify(model)).not.toMatch(/\bbuy|bought|"price":\d/i);
    // What it leaves out it leaves out for want of a goal: no word of trading, which is no way of his (ruling 5).
    expect(model.hidden.params).toEqual({ noGoal: 3, ironman: true });
    expect(reasonSentence(model.hidden)).toBe('3 items are left out because GearScape has no goal that leads to them.');
  });

  it('one goal stands once, with the better of the items it gives', async () => {
    const both = [{ id: 'gloves', name: 'Gloves', requires: null, have: { t: 'all', of: [item(7461), item(BARROWS_GLOVES)] } }];
    const model = await upgradesOf(holding([...FILLED, RUNE_DEFENDER]), bosses, { milestones: both });
    expect(entriesOf(model).map(({ name, goalId }) => [name, goalId])).toEqual([['Barrows gloves', 'unlock:gloves']]);

    // Also where the lists name the lesser one first.
    const hands = ['Barrows gloves', 'Dragon gloves', 'Combat bracelet'];
    const other = { Alpha: melee({ hands: hands.slice(1) }), Beta: melee({ hands }), Gamma: melee({ hands }) };
    const again = await upgradesOf(holding([...FILLED, COMBAT_BRACELET]), other, { milestones: both });
    expect(entriesOf(again).map(({ name, bosses, score }) => [name, bosses, score])).toEqual([['Barrows gloves', 2, 0.8]]);
  });
});

describe('upgrades: the places', () => {
  const boss = (key, more = {}) => ({
    state: 'ready',
    entry: { key, name: key, strategyPage: `${key}/Strategies`, activity: { id: `boss:${key}`, skilling: false, variants: [] } },
    call: { activity: { id: `boss:${key}` }, zone: null },
    summaries: [],
    ...more,
  });

  it('a boss counts with a setup, open to the account, outside the Wilderness and for fighting', () => {
    const bosses = [
      boss('Vorkath'),
      boss('Nex', { state: 'locked' }),
      boss('Callisto', { call: { activity: { id: 'boss:Callisto' }, zone: 'in' } }),
      boss('King Black Dragon', { call: { activity: { id: 'boss:King Black Dragon' }, zone: 'approach' } }),
      boss('Tempoross', { entry: { key: 'Tempoross', name: 'Tempoross', strategyPage: 'Tempoross/Strategies', activity: { id: 'boss:Tempoross', skilling: true, variants: [] } } }),
      boss('Bryophyta', { entry: { key: 'Bryophyta', name: 'Bryophyta', strategyPage: null, activity: null }, summaries: null }),
      boss('Zulrah', { state: 'caution' }),
    ];
    expect(placesOf(bosses).map(({ activityId, name, slayer }) => [activityId, name, slayer])).toEqual([
      ['boss:Vorkath', 'Vorkath', false],
      ['boss:King Black Dragon', 'King Black Dragon', false],
      ['boss:Zulrah', 'Zulrah', false],
    ]);
  });

  it('bosses that share one page are one place, under the name of the page', () => {
    const kings = ['Dagannoth Prime', 'Dagannoth Rex', 'Dagannoth Supreme'].map((name) => boss(name, { entry: { ...boss(name).entry, strategyPage: 'Dagannoth Kings/Strategies' } }));
    expect(placesOf([...kings, boss('Vorkath')]).map(({ activityId, name }) => [activityId, name])).toEqual([['boss:Dagannoth Prime', 'Dagannoth Kings'], ['boss:Vorkath', 'Vorkath']]);
    // Each of them stays known, for the setups that are its own.
    expect(placesOf([...kings, boss('Vorkath')]).map(({ members }) => members.map(({ activityId, name }) => [activityId, name]))).toEqual([
      [['boss:Dagannoth Prime', 'Dagannoth Prime'], ['boss:Dagannoth Rex', 'Dagannoth Rex'], ['boss:Dagannoth Supreme', 'Dagannoth Supreme']],
      [['boss:Vorkath', 'Vorkath']],
    ]);
    // Of which one alone is open it keeps its own name.
    expect(placesOf([{ ...kings[0], state: 'locked' }, kings[1]]).map(({ name }) => name)).toEqual(['Dagannoth Rex']);
  });

  it('the general Slayer setup comes last, named Slayer', () => {
    const slayer = { call: { activity: { id: 'slayer:hellhounds' } }, summaries: [] };
    expect(placesOf([boss('Vorkath')], slayer).at(-1)).toEqual({ activityId: 'slayer:hellhounds', name: 'Slayer', slayer: true, call: slayer.call, summaries: [], members: [] });
  });
});

describe('upgrades: the time it takes', () => {
  it('gives the event loop its turn after every place, and within so many walks while the claims are tried', async () => {
    const neck = ['Amulet of rancour', 'Amulet of torture', 'Amulet of fury', 'Amulet of glory'];
    const names = Array.from({ length: 24 }, (_, i) => `Boss${i}`);
    let turns = 0;
    await upgradesOf(holding(FILLED), Object.fromEntries(names.map((name) => [name, melee({ neck })])), { yieldImpl: async () => { turns += 1; } });

    // 24 places, then four necks tried at each of the 24.
    expect(WALKS_A_TURN).toBeLessThanOrEqual(25);
    expect(turns).toBeGreaterThanOrEqual(24 + Math.floor((4 * 24) / WALKS_A_TURN));
  });

  it('stops where the turn it waits for fails, as the engines stop a build that is out of date', async () => {
    const stop = new Error('out of date');
    await expect(upgradesOf(holding(FILLED), { Alpha: melee() }, { yieldImpl: async () => { throw stop; } })).rejects.toBe(stop);
  });
});
