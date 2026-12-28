// The checks of the Upgrades page (src/shared/upgrades/check.js): they pass over the lists of four
// synthetic banks at the bosses of the fixtures, and each finds the fault it is for in a list that was
// broken by hand.
import { beforeAll, describe, expect, it } from 'vitest';
import { callZone } from '../../../src/shared/setup/context.js';
import { summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import { buildGearOrder } from '../../../src/shared/setup/better.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { listIdsOfName } from '../../../src/shared/items/wikiIndex.js';
import { SKILL_KEYS } from '../../../src/shared/skills.js';
import { checkUpgrades } from '../../../src/shared/upgrades/check.js';
import { buildUpgrades, earnInSteps, placesOf } from '../../../src/shared/upgrades/upgrades.js';
import {
  GOLDEN, SLAYER_GOLDEN, WILDERNESS_GOLDEN, accountWith, bank, catalogue, contextFor, groups, index, pageEntry, prices, questNames, slayerCatalogue, slayerPageEntry, tables, wildernessPageEntry,
} from '../setup/data.js';

const SKILLS = Object.fromEntries(SKILL_KEYS.map((skill) => [skill, { level: 99, xp: 0, rank: null }]));
const QUESTS = Object.fromEntries(questNames().map((name) => [name, 'FINISHED']));
const MILESTONES = [
  { id: 'barrows-gloves', have: { t: 'item', anyOf: [7462] } },
  { id: 'fire-cape', have: { t: 'item', anyOf: [6570] } },
  { id: 'infernal-cape', have: { t: 'item', anyOf: [21295] } },
];
const COINS = 5e6;
const WHIP = 4151;

// The order of the gear over the pages of the fixtures.
const GEAR_TABLES = [...GOLDEN.map(pageEntry), ...SLAYER_GOLDEN.map(slayerPageEntry), ...WILDERNESS_GOLDEN.map(wildernessPageEntry)].flatMap((page) => page.tables);
const gearOrder = buildGearOrder(GEAR_TABLES, (item, slot) => listIdsOfName(index(), groups(), item, slot));

// A bank of the fixtures without the items `less` over their bosses, as the engines ask for its list, with
// what the checks read.
async function world(name, { mode = 'main', less = [], gp = COINS } = {}) {
  const items = bank(name).filter(({ id }) => !less.includes(id));
  const account = { ...accountWith({ bank: items, skills: SKILLS, quests: QUESTS }), mode };
  const given = { prices: prices(), gearOrder };
  const ctx = contextFor(account, given);
  const activities = new Map();
  const callOf = (activity, on = ctx) => {
    activities.set(activity.id, activity);
    const call = { activity, variant: null, taskCtx: { onTask: false, taskName: null, category: null }, kcOf: () => null, ...callZone(activity, false), wildernessTask: false, task: null, monster: null };
    return { call, summaries: summariseVariants(on, call) };
  };
  const bosses = catalogue().bosses.filter(({ activity }) => activity !== null).map((entry) => ({ entry, state: 'ready', ...callOf(entry.activity) }));
  const places = placesOf(bosses, callOf(slayerCatalogue().entry('Hellhounds').activity));
  const wear = tables().wearRequirements;
  const model = await buildUpgrades({ ctx, places, wear, milestones: MILESTONES, gp });

  const contexts = new Map();
  const contextWith = (id) => {
    if (!contexts.has(id)) contexts.set(id, id === null ? ctx : contextFor(accountWith({ bank: [...items, { id, qty: 1 }], skills: SKILLS, quests: QUESTS }), given));
    return contexts.get(id);
  };
  // A setup takes some milliseconds, and the checks ask for the same ones test after test.
  const setups = new Map();
  const setupOf = (...asked) => {
    const key = asked.join('|');
    if (!setups.has(key)) setups.set(key, wornIn(...asked));
    return setups.get(key);
  };
  const wornIn = (activityId, variantId, id) => {
    // A boss of a shared page is no place of its own: the setup of its own is opened on it.
    const { call } = [...places, ...bosses].find((each) => (each.activityId ?? each.call.activity.id) === activityId);
    const variant = call.activity.variants.find((each) => each.id === variantId);
    // The gear as the page picks it, before an item of a god goes on against his followers (setup/aggression.js).
    const { slots } = selectSlots(contextWith(id), { ...call, variant }, { protect: false });
    return Object.fromEntries(WORN_SLOTS.map((slot) => [slot, slots[slot]?.pick?.ownedId ?? null]));
  };
  return { model, own: { ctx, wear, activityOf: (id) => activities.get(id) ?? null, setupOf } };
}

const entriesOf = (model) => model.groups.flatMap((group) => group.entries);
const namesOf = (model) => entriesOf(model).map((entry) => entry.name);

describe('upgrades: a list that is sound', () => {
  it.each(['early', 'mid', 'late', 'void'])('of the bank "%s" passes every check, and offers something', async (name) => {
    const { model, own } = await world(name);

    expect(model.state).toBe('ok');
    expect(entriesOf(model).length).toBeGreaterThan(0);
    expect(await checkUpgrades(model, own)).toEqual([]);
  }, 60_000);

  it('of an ironman passes too', async () => {
    const { model, own } = await world('mid', { mode: 'ironman' });
    expect(entriesOf(model).length).toBeGreaterThan(0);
    expect(await checkUpgrades(model, own)).toEqual([]);
  }, 60_000);

  it('where the bank is not known there is nothing to check', async () => {
    const ctx = contextFor(accountWith({ skills: SKILLS }));
    const model = await buildUpgrades({ ctx, places: [], wear: null });
    expect(await checkUpgrades(model, { ctx, wear: null, activityOf: () => null, setupOf: () => ({}) })).toEqual([]);
  });
});

describe('upgrades: each check finds its fault', () => {
  let sound;
  let iron;
  beforeAll(async () => {
    sound = await world('mid');
    iron = await world('mid', { mode: 'ironman' });
  }, 60_000);

  // → what the checks say of the model once `breakIt` has changed a copy of it.
  async function faultsOf(breakIt, { model, own } = sound, changed = {}) {
    const copy = structuredClone(model);
    breakIt(copy, entriesOf(copy));
    return checkUpgrades(copy, { ...own, ...changed });
  }
  // The same, by the mark of the check alone.
  const marksOf = async (...asked) => (await faultsOf(...asked)).map((problem) => problem.slice(0, 2));
  // An entry that is better than something worn and listed.
  const first = (entries, fits = () => true) => entries.find((entry) => entry.at.some((each) => each.from !== null) && fits(entry));

  it('U1: an item that was found, in this form or in another', async () => {
    // The bank of the entry is changed, not the entry: the item is there now, as another form of it.
    const { id } = entriesOf(sound.model).find((entry) => index().family(entry.id).length > 1);
    for (const held of index().family(id)) {
      const ctx = contextFor(accountWith({ bank: [...bank('mid'), { id: held, qty: 1 }], skills: SKILLS, quests: QUESTS }), { prices: prices() });
      expect(await marksOf(() => {}, sound, { ctx }), String(held)).toContain('U1');
    }
    const worn = contextFor(accountWith({ bank: bank('mid'), equipment: [{ id, qty: 1 }], skills: SKILLS, quests: QUESTS }), { prices: prices() });
    expect(await marksOf(() => {}, sound, { ctx: worn })).toContain('U1');
  }, 60_000);

  it('U2: a choice of the wiki that its table does not say', async () => {
    const told = (at) => reason('UPGRADE_AT', { boss: at.name, setup: at.setup, row: at.row, ...(at.current === null ? {} : { current: at.current.name }), ...(at.from === null ? {} : { was: at.from }) });
    // The sentence says what the line says, so that the table alone is at odds with it.
    const change = (what, fits) => faultsOf((_, entries) => {
      const at = first(entries, fits).at.find((each) => each.from !== null);
      Object.assign(at, what(at));
      at.reason = told(at);
    });
    const choice = /^U2: .* is wiki choice \d+, and the table names it on /;
    expect(await change((at) => ({ row: at.row - 1 }), (entry) => entry.at.find((each) => each.from !== null).row > 1)).toContainEqual(expect.stringMatching(choice));
    expect(await change(() => ({ from: 9 }))).toContainEqual(expect.stringMatching(/^U2: .*: .* is wiki choice 9, and the table names it on /));
    expect(await change((at) => ({ row: at.from, from: null }))).toContainEqual(expect.stringMatching(/^U2: .*: .* is wiki choice null, and the table names it on /));
    expect(await change(() => ({ variantId: 'Nowhere#g0' }))).toContainEqual(expect.stringMatching(/names it on no row$/));
    expect(await change(() => ({ activityId: 'boss:nowhere' }))).toContainEqual(expect.stringMatching(/names it on no row$/));
    const wrong = await faultsOf((_, entries) => { const at = first(entries).at.find((each) => each.from !== null); at.reason = told({ ...at, row: at.row + 1, from: at.from + 1 }); });
    expect(wrong).toEqual([expect.stringMatching(/^U2: .*: the sentence says "/)]);
  }, 60_000);

  it('U3: something to buy for more than the cash, and something to save for that can be bought', async () => {
    expect(sound.model.groups.map(({ key }) => key)).toEqual(expect.arrayContaining(['buy', 'save']));
    expect(await marksOf((model) => { model.gp = 1; })).toContain('U3');
    expect(await marksOf((model) => { model.gp = 1e10; })).toContain('U3');
    expect(await marksOf((model) => { model.groups.find(({ key }) => key === 'buy').entries[0].price = null; })).toContain('U3');
    expect(await marksOf((model) => { model.groups.find(({ key }) => key === 'save').entries[0].price = COINS; })).toContain('U3');
    expect(await marksOf((model) => { model.groups.find(({ key }) => key === 'save').upTo = 10; })).toContain('U3');
  }, 60_000);

  it('U4: a price, the cash or a word of buying before an ironman', async () => {
    expect(await marksOf((_, entries) => { entries[0].price = 100; }, iron)).toContain('U4');
    expect(await marksOf((model) => { model.gp = 100; }, iron)).toContain('U4');
    expect(await marksOf((model) => { model.groups[0].heading = 'You can buy now'; }, iron)).toContain('U4');
    expect(await marksOf((model) => { model.ironman = false; }, iron)).toContain('U4');
    // Trading is no way of his either.
    expect(await faultsOf((model) => { model.hidden = reason('UPGRADE_HIDDEN', { noGoal: 2 }); }, iron)).toContainEqual(expect.stringMatching(/^U4: ".*cannot be traded.*" speaks of buying$/));
  }, 60_000);

  it('U5: an item the account cannot wear, or of which nobody read what it asks', async () => {
    const low = contextFor(accountWith({ bank: bank('mid'), skills: Object.fromEntries(SKILL_KEYS.map((skill) => [skill, { level: 1, xp: 0, rank: null }])), quests: QUESTS }), { prices: prices() });
    expect(await marksOf(() => {}, sound, { ctx: low })).toContain('U5');
    expect(await marksOf(() => {}, sound, { wear: { rows: [] } })).toContain('U5');
    // A row is found by the page of the item as well, as the list finds it: renamed, the items are still read.
    const renamed = { rows: tables().wearRequirements.rows.map((row) => ({ ...row, names: row.names.map((name) => `Renamed ${name}`) })) };
    expect(await marksOf(() => {}, sound, { wear: renamed })).not.toContain('U5');
    expect(await marksOf((_, entries) => { entries.find((entry) => entry.wear !== null).wear = null; })).toContain('U5');
  }, 60_000);

  it('U6: an item the wiki places below what is worn', async () => {
    expect(await marksOf((_, entries) => { const at = first(entries).at.find((each) => each.from !== null); at.row = at.from; })).toContain('U6');
    // What is worn stands on no row of the list: the lists of the wiki then place the two.
    const below = { weaponOrder: { compare: () => ({ shared: 3, aAbove: 1, bAbove: 2 }) }, gearOrder: { compare: () => ({ shared: 3, aAbove: 1, bAbove: 2 }) } };
    expect(await marksOf((_, entries) => { const at = first(entries).at.find((each) => each.from !== null); at.from = null; }, sound, { ctx: { ...sound.own.ctx, ...below } })).toContain('U6');
  }, 60_000);

  it('U7: an item the setup would not wear, and a setup that wears something else now', async () => {
    // With the item, nothing is worn but the weapon of now.
    const without = async (activityId, variantId, id) => {
      const now = await sound.own.setupOf(activityId, variantId, null);
      return id === null ? now : { ...Object.fromEntries(WORN_SLOTS.map((slot) => [slot, null])), weapon: now.weapon };
    };
    const marks = await marksOf(() => {}, sound, { setupOf: without });
    expect(marks.filter((mark) => mark === 'U7')).toHaveLength(entriesOf(sound.model).reduce((sum, entry) => sum + entry.at.length, 0));
    expect(await marksOf((_, entries) => { first(entries).at[0].current = { id: 1, name: 'Something else' }; })).toContain('U7');
    // A setup that wields nothing where its table lists weapons is no fight for what is worn beside one.
    const armless = async (...asked) => ({ ...(await sound.own.setupOf(...asked)), weapon: null });
    const entry = entriesOf(sound.model).find((each) => each.slot !== 'weapon');
    expect(await faultsOf(() => {}, sound, { setupOf: armless })).toContainEqual(`U7: ${entry.name} at ${entry.at[0].name}, ${entry.at[0].setup} is worn where no weapon is`);
  }, 60_000);

  it('U8: the items to earn stand by the groups of Next steps, and by the score within each', async () => {
    const early = await world('early');
    const earn = early.model.groups.find((group) => group.key === 'earn');
    expect(earn.entries.length).toBeGreaterThan(1);
    // The last of them is the one goal that can be done now.
    const last = earn.entries.at(-1).goalId;
    const stepped = { ...early, model: earnInSteps(early.model, (goalId) => (goalId === last ? 'now' : 'later')) };
    expect(stepped.model.groups.at(-1).entries[0].goalId).toBe(last);
    expect(await faultsOf(() => {}, stepped)).toEqual([]);
    expect(await marksOf((model) => { model.groups.at(-1).entries.reverse(); }, stepped)).toContain('U8');
    // Only an item to earn has a goal to stand in Next steps.
    expect(await faultsOf((model) => { model.groups[0].entries[0].step = model.groups.at(-1).entries[0].step; }, stepped)).toContainEqual(expect.stringMatching(/ says where a goal stands, and is no item to earn$/));
  }, 60_000);

  it('U8: a count, an order or a sentence that is not true', async () => {
    expect(await marksOf((_, entries) => { entries[0].bosses += 1; })).toContain('U8');
    expect(await faultsOf((_, entries) => { entries[0].at.push(entries[0].at[0]); })).toContainEqual(expect.stringMatching(/names a place twice$/));
    expect(await marksOf((_, entries) => { entries[0].reason = reason('UPGRADE_IMPROVES', { n: 40 }); })).toContain('U8');
    expect(await marksOf((_, entries) => { entries[0].score += 1; })).toContain('U8');
    expect(await marksOf((model) => { model.groups.find((group) => group.entries.length > 1 && group.entries[0].score !== group.entries.at(-1).score).entries.reverse(); })).toContain('U8');
    expect(await faultsOf((model) => { model.groups.at(-1).entries.push(model.groups[0].entries[0]); })).toContainEqual(expect.stringMatching(/is offered twice$/));
    expect(await marksOf((model) => { model.groups[0].heading = 'More damage'; })).toContain('U8');
  }, 60_000);
});

describe('upgrades: the golden cases of the plan, over the bosses of the fixtures', () => {
  it('a bank without its whip is offered the whip among the first of its price', async () => {
    const { model } = await world('mid', { less: [WHIP], gp: 0 });
    const group = model.groups.find(({ entries }) => entries.some(({ name }) => name === 'Abyssal whip'));

    expect(group.entries.slice(0, 3).map(({ name }) => name)).toContain('Abyssal whip');
    // At two of the twelve places of the fixtures; the dry run counts it over all of them.
    expect(group.entries.find(({ name }) => name === 'Abyssal whip').at.map(({ name }) => name)).toEqual(['Slayer', 'Chambers of Xeric']);
    expect(namesOf((await world('mid')).model)).not.toContain('Abyssal whip');
  }, 60_000);

  it('a late bank is offered no Helm of Neitiznot and no Dragon scimitar', async () => {
    const { model } = await world('late');
    expect(namesOf(model)).not.toContain('Helm of Neitiznot');
    expect(namesOf(model)).not.toContain('Dragon scimitar');
  }, 60_000);

  it('an ironman with an early bank reads no price, and the Barrows gloves are his to earn', async () => {
    const { model } = await world('early', { mode: 'ironman' });
    expect(model.groups.map(({ key }) => key)).toEqual(['all', 'earn']);
    expect(model.groups[1].entries.map(({ name }) => name)).toContain('Barrows gloves');
  }, 60_000);
});
