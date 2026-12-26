// Where the gear of a bank is needed (src/shared/portfolio/needs.js). The gear tables are written by hand, or
// are those of the boss pages of the fixtures; the items are the wiki's, the banks invented.
import { describe, expect, it } from 'vitest';
import { neededAt } from '../../../src/shared/portfolio/needs.js';
import { summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { SKILL_KEYS } from '../../../src/shared/skills.js';
import { placesOf } from '../../../src/shared/upgrades/upgrades.js';
import { accountWith, bank, callFor, contextFor, entry, questNames, readinessCall, syntheticTables } from '../setup/data.js';

const WHIP = 4151;
const SCIMITAR = 4587;
const WARHAMMER = 13576;
const HELM = 10828;
const TORSO = 10551;
const PLATELEGS = 4087;
const FIRE_CAPE = 6570;
const DRAGON_BOOTS = 11840;
const GLORY = 1704;
const GLORY_4 = 1712;
const MAGIC_SHORTBOW = 861;
const RUNE_ARROW = 892;
const BLOWPIPE = 12926;

// A whole table for melee, and the bank that fills every slot of it.
const WHOLE = { weapon: ['Abyssal whip'], head: ['Helm of Neitiznot'], body: ['Fighter torso'], legs: ['Dragon platelegs'], cape: ['Fire cape'], feet: ['Dragon boots'] };
const FILLED = [WHIP, HELM, TORSO, PLATELEGS, FIRE_CAPE, DRAGON_BOOTS];

const SKILLS = Object.fromEntries(SKILL_KEYS.map((skill) => [skill, { level: 99, xp: 0, rank: null }]));
const QUESTS = Object.fromEntries(questNames().map((name) => [name, 'FINISHED']));
const holding = (ids) => accountWith({ bank: ids.map((id) => ({ id, qty: id === RUNE_ARROW ? 2000 : 1 })), skills: SKILLS, quests: QUESTS });

const melee = (slots = {}) => ({ label: 'Melee', slots: { ...WHOLE, ...slots } });
const ranged = (slots = {}) => ({ label: 'Ranged', slots: { ...WHOLE, weapon: ['Magic shortbow'], ammo: ['Rune arrow'], ...slots } });

// bosses: { [name]: [{ label, slots }] }, the gear tables of each, as placesOf() makes a place of them.
const placesFor = (ctx, bosses) => Object.entries(bosses).map(([name, written]) => {
  const activity = { ...syntheticTables(written), id: `boss:${name.toLowerCase()}` };
  const call = callFor(activity, null);
  const slayer = name === 'Slayer';
  return { activityId: activity.id, name, slayer, call, summaries: summariseVariants(ctx, call), members: slayer ? [] : [{ activityId: activity.id, name }] };
});

function needsOf(ids, bosses, ...turn) {
  const ctx = contextFor(holding(ids));
  return neededAt(ctx, placesFor(ctx, bosses), ...turn);
}

// The bosses of the fixtures as the places of the engines, for one of the fixture banks.
function realNeeds(bankName, keys) {
  const account = accountWith({ bank: bank(bankName) });
  const ctx = contextFor(account);
  return neededAt(ctx, placesOf(keys.map((key) => {
    const call = readinessCall(entry(key), account);
    return { entry: entry(key), state: 'ready', call, summaries: summariseVariants(ctx, call) };
  })));
}

const shortly = (needed, id) => (needed.get(id) ?? []).map(({ name, how }) => [name, how]);

describe('neededAt', () => {
  it('lists every place whose setup wears an item, and nothing of an item no setup picks', async () => {
    const needed = await needsOf([...FILLED, SCIMITAR], {
      Alpha: [melee({ weapon: ['Abyssal whip', 'Dragon scimitar'] })],
      Beta: [melee({ weapon: ['Dragon scimitar', 'Abyssal whip'] })],
      Gamma: [melee()],
    });

    expect(needed.get(WHIP)).toEqual([
      { activityId: 'boss:alpha', name: 'Alpha', members: ['boss:alpha'], slayer: false, how: 'worn' },
      { activityId: 'boss:gamma', name: 'Gamma', members: ['boss:gamma'], slayer: false, how: 'worn' },
    ]);
    expect(shortly(needed, SCIMITAR)).toEqual([['Beta', 'worn']]);
    expect(shortly(needed, FIRE_CAPE)).toEqual([['Alpha', 'worn'], ['Beta', 'worn'], ['Gamma', 'worn']]);
    expect((await needsOf([...FILLED, SCIMITAR], { Alpha: [melee()] })).has(SCIMITAR)).toBe(false);
  });

  it('a warhammer that only a list of special weapons names is brought', async () => {
    const bosses = { Alpha: [melee({ special: ['Dragon claws', 'Dragon warhammer'] })], Beta: [melee()] };
    const needed = await needsOf([...FILLED, WARHAMMER], bosses);

    expect(shortly(needed, WARHAMMER)).toEqual([['Alpha', 'brought']]);
    expect(shortly(needed, WHIP)).toEqual([['Alpha', 'worn'], ['Beta', 'worn']]);
  });

  it('so it is at Vorkath, by the lists of the wiki', async () => {
    const needed = await realNeeds('late', ['vorkath']);

    expect(needed.get(WARHAMMER)).toEqual([{ activityId: 'boss:vorkath', name: 'Vorkath', members: ['boss:vorkath'], slayer: false, how: 'brought' }]);
  });

  it('the gear of every combat style counts, and a place once for an item both styles wear', async () => {
    const needed = await needsOf([...FILLED, MAGIC_SHORTBOW, RUNE_ARROW], { Alpha: [melee(), ranged()] });

    for (const id of [WHIP, MAGIC_SHORTBOW, RUNE_ARROW, FIRE_CAPE]) expect(shortly(needed, id), String(id)).toEqual([['Alpha', 'worn']]);
  });

  it('what one style wears and another brings is worn there, whichever comes first', async () => {
    const bow = ranged({ special: ['Abyssal whip'] });
    for (const tables of [[melee(), bow], [bow, melee()]]) {
      expect(shortly(await needsOf([...FILLED, MAGIC_SHORTBOW, RUNE_ARROW], { Alpha: tables }), WHIP)).toEqual([['Alpha', 'worn']]);
    }
  });

  it('the three Dagannoth Kings are one place that names all three', async () => {
    const needed = await realNeeds('mid', ['dagannoth-prime', 'dagannoth-rex', 'dagannoth-supreme']);
    const kings = { activityId: 'boss:dagannoth-prime', name: 'Dagannoth Kings', members: ['boss:dagannoth-prime', 'boss:dagannoth-rex', 'boss:dagannoth-supreme'], slayer: false };

    // The whip is of the setup for all three. The blowpipe is carried there, and worn in the one for Prime.
    expect(needed.get(WHIP)).toEqual([{ ...kings, how: 'worn' }]);
    expect(needed.get(BLOWPIPE)).toEqual([{ ...kings, how: 'worn' }]);
  });

  it('the general Slayer setup is a place of no boss', async () => {
    const needed = await needsOf(FILLED, { Slayer: [melee()] });

    expect(needed.get(WHIP)).toEqual([{ activityId: 'boss:slayer', name: 'Slayer', members: [], slayer: true, how: 'worn' }]);
  });

  it('an item stands under the id that is held, not under the one its page is shown by', async () => {
    const needed = await needsOf([...FILLED, GLORY], { Alpha: [melee({ neck: ['Amulet of glory'] })] });

    expect(shortly(needed, GLORY)).toEqual([['Alpha', 'worn']]);
    expect(needed.has(GLORY_4)).toBe(false);
  });

  it('asks only the tables Upgrades asks: none for free-to-play or for a special purpose', async () => {
    const weapon = ['Dragon scimitar'];
    for (const label of ['Melee (free-to-play)', 'Pure']) {
      const needed = await needsOf([...FILLED, SCIMITAR], { Alpha: [melee(), { ...melee({ weapon }), label }] });
      expect(needed.has(SCIMITAR), label).toBe(false);
      expect(shortly(needed, WHIP), label).toEqual([['Alpha', 'worn']]);
    }
  });

  it('gives the event loop its turn after every place, and stops where that turn fails', async () => {
    const bosses = { Alpha: [melee()], Beta: [melee()], Gamma: [melee()] };
    let turns = 0;
    await needsOf(FILLED, bosses, async () => { turns += 1; });
    expect(turns).toBe(3);

    const stop = new Error('out of date');
    await expect(needsOf(FILLED, bosses, async () => { throw stop; })).rejects.toBe(stop);
  });
});
