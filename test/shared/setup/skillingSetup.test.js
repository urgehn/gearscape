import { describe, expect, it } from 'vitest';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { buildSetup, checkSetup, wornIds } from '../../../src/shared/setup/buildSetup.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { accountWith, activityEnv, bank, callFor, contextFor, index, skillingActivity, syntheticPage } from './data.js';

const idOf = (name) => index().equipmentIdsOfName(name)[0] ?? index().idsOfName(name)[0];
const levels = (given) => Object.fromEntries(Object.entries(given).map(([skill, level]) => [skill, { level, xp: 0, rank: null }]));
const items = (names) => names.map((name) => ({ id: typeof name === 'number' ? name : idOf(name), qty: 1 }));
// An account that holds these items, with these levels (null: none are known).
const holding = (names, skills = null, more = {}) => accountWith({ bank: Array.isArray(names) ? items(names) : bank(names), ...(skills === null ? {} : { skills: levels(skills) }), ...more });
// A skilling place whose one table is written by hand, under the id of a place of skilling.json.
const placeOf = (slots, id = 'skilling:shooting-stars') => buildActivity({ id, kind: 'boss', title: 'Synthetic', pages: [{ page: syntheticPage(slots), role: 'strategy' }], monsters: [], slayer: null, skilling: true }, activityEnv());
// The setup of an activity for an account, held to checkSetup().
function setup(activity, account, { label = null, mode = 'bank' } = {}) {
  const ctx = contextFor(account);
  const call = callFor(activity, label === null ? activity.variants[0] : activity.variants.find((variant) => variant.label === label));
  const result = buildSetup(ctx, call, mode);
  expect(checkSetup(result, ctx, call)).toEqual([]);
  return result;
}
const worn = (result) => Object.fromEntries(Object.entries(result.slots).filter(([, slot]) => slot.pick !== null).map(([name, slot]) => [name, slot.pick.name]));
const said = (slot) => reasonSentence(slot.reason);
const skipped = (slot) => slot.skipped.map((skip) => [skip.ref.wikiName, reasonSentence(skip.reason)]);
const HIGH = { mining: 99, woodcutting: 99, fishing: 99, attack: 99, agility: 99, defence: 99, firemaking: 99 };
const PICKAXES = { weapon: ['Crystal pickaxe', 'Infernal pickaxe / Dragon pickaxe', 'Rune pickaxe'] };

describe('the tool of a skilling setup', () => {
  it('is the first of the list the level allows', () => {
    const held = ['Dragon pickaxe', 'Rune pickaxe'];

    expect(worn(setup(placeOf(PICKAXES), holding(held, { mining: 61, attack: 60 })))).toEqual({ weapon: 'Dragon pickaxe' });
    const short = setup(placeOf(PICKAXES), holding(held, { mining: 45, attack: 60 })).slots.weapon;
    expect(short.pick).toMatchObject({ name: 'Rune pickaxe', wikiRow: 3 });
    expect(skipped(short)).toContainEqual(['Dragon pickaxe', 'Dragon pickaxe: needs 61 Mining. You have 45.']);
    expect(short.tool).toBeUndefined();
  });

  it('is worn by the order of the wiki list where the level is not known', () => {
    expect(worn(setup(placeOf(PICKAXES), holding(['Dragon pickaxe', 'Rune pickaxe'])))).toEqual({ weapon: 'Dragon pickaxe' });
  });

  it('is the best held one where the list names none that is found, and says what is not known', () => {
    const best = setup(placeOf({ weapon: ['Crystal pickaxe'] }), holding(['Dragon pickaxe', 'Rune pickaxe', 'Iron pickaxe'], { mining: 45, attack: 60 })).slots.weapon;
    expect(best).toMatchObject({ pick: { name: 'Rune pickaxe', wikiRow: null }, reason: reason('SKILL_TOOL', { kind: 'pickaxe', skill: 'Mining', level: 41 }) });
    const unknown = setup(placeOf({ weapon: ['Crystal pickaxe'] }), holding(['Dragon pickaxe', 'Rune pickaxe'])).slots.weapon;
    expect(unknown.pick.name).toBe('Dragon pickaxe');
    expect(said(unknown)).toContain('61 Mining');
    // A table without a weapon list: the tool of the skill.
    expect(worn(setup(placeOf({ head: ['Prospector helmet'] }), holding(['Rune pickaxe'], HIGH)))).toEqual({ weapon: 'Rune pickaxe' });
  });

  it('is carried where the Attack level does not wield it, and the slot says so', () => {
    const { weapon } = setup(placeOf(PICKAXES), holding(['Dragon pickaxe', 'Rune pickaxe'], { mining: 45, attack: 30 })).slots;

    expect(weapon).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'toolCarried', weapon: 'Rune pickaxe', requirement: '40 Attack', have: 30 }) });
    expect(weapon.tool).toEqual({ kind: 'pickaxe', ownedId: idOf('Rune pickaxe'), name: 'Rune pickaxe', reason: reason('TOOL_CARRY', { skill: 'Attack', level: 40, have: 30 }) });
    // Never another of its kind in the hand: the bronze one is slower and takes no slot.
    expect(setup(placeOf({ weapon: ['Rune pickaxe', 'Bronze pickaxe'] }), holding(['Rune pickaxe', 'Bronze pickaxe'], { mining: 45, attack: 30 })).slots.weapon.pick).toBeNull();
  });

  it('leaves the slot to the rest of the list where it is carried', () => {
    const axe = setup(placeOf({ weapon: ['Dragon axe', 'Bruma torch'] }, 'boss:wintertodt'), holding(['Rune axe', 'Bruma torch'], { woodcutting: 50, attack: 1, firemaking: 99 })).slots.weapon;

    expect(axe).toMatchObject({ pick: { name: 'Bruma torch' }, tool: { name: 'Rune axe' } });
  });

  it('a Harpoon is no equipment and is carried', () => {
    const { weapon } = setup(placeOf({ weapon: ['Crystal harpoon', 'Dragon harpoon'] }, 'boss:tempoross'), holding(['Harpoon'], HIGH)).slots;

    expect(weapon).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'toolCarried', weapon: 'Harpoon' }), tool: { name: 'Harpoon', reason: reason('TOOL_CARRY', {}) } });
  });

  it('of one kind only: no axe at a place whose list is for a pickaxe, none where it names another tool', () => {
    expect(worn(setup(placeOf(PICKAXES), holding(['Dragon axe'], HIGH)))).toEqual({});
    expect(setup(placeOf({ weapon: ['Magic secateurs'] }, 'skilling:tangleroot'), holding(['Dragon axe'], HIGH)).slots.weapon).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'noHelp', skill: 'Farming' }) });
  });

  it('a marked tool is passed over', () => {
    const account = accountWith({ bank: items(['Dragon pickaxe', 'Rune pickaxe']), skills: levels(HIGH), manual: { unusable: [idOf('Dragon pickaxe')] } });

    expect(worn(setup(placeOf(PICKAXES), account))).toEqual({ weapon: 'Rune pickaxe' });
  });
});

describe('what a skilling setup wears where the wiki list is open', () => {
  it('a piece of the outfit of the skill, alone as well, then Graceful', () => {
    const { slots } = setup(placeOf({}), holding(['Prospector jacket', 'Graceful top', 'Graceful legs'], HIGH));

    expect(slots.body.pick.name).toBe('Prospector jacket');
    expect(slots.body.reason).toMatchObject({ code: 'SKILL_OUTFIT', params: { skill: 'Mining', found: 1, total: 4 } });
    expect(slots.legs).toMatchObject({ pick: { name: 'Graceful legs' }, reason: reason('SKILL_WEIGHT', { skill: 'Mining' }) });
  });

  it('what the wiki lists and is found comes first, and its "None" is kept', () => {
    const table = { head: ['Graceful hood'], legs: ['text: None'] };
    const { slots } = setup(placeOf(table), holding(['Prospector helmet', 'Prospector legs', 'Graceful hood'], HIGH));

    expect(slots.head).toMatchObject({ pick: { name: 'Graceful hood' }, reason: { code: 'WIKI_TOP' } });
    expect(slots.legs).toMatchObject({ pick: null, reason: { code: 'KEEP_EMPTY', params: { why: 'wikiNone' } } });
  });

  it('a single item only where it helps at every place', () => {
    const held = holding(['Celestial ring', 'Mining gloves'], HIGH);

    // The Mining gloves are for rocks of the open world.
    expect(worn(setup(placeOf({}), held))).toEqual({ ring: index().nameOf(idOf('Celestial ring')) });
    const { ring } = setup(placeOf({}), held).slots;
    expect(ring.reason).toMatchObject({ code: 'SKILL_ITEM', params: { skill: 'Mining' } });
  });

  it('no Graceful for a skill that stands still, and one sentence for what stays empty', () => {
    const { slots } = setup(placeOf({}, 'skilling:blast-furnace'), holding(['Graceful top', 'Rune platebody', 'Amulet of fury'], HIGH));

    expect(slots.body.pick).toBeNull();
    expect(slots.neck).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'noHelp', skill: 'Smithing' }) });
  });
});

describe('the wiki pages of the skilling places', () => {
  const skiller = (skills = null) => holding('skiller', skills);

  it('Shooting Stars, Forestry and the Guardians of the Rift wear Graceful where their lists found nothing', () => {
    expect(worn(setup(skillingActivity('Shooting Stars'), skiller()))).toMatchObject({
      weapon: 'Rune pickaxe', head: 'Prospector helmet', body: 'Prospector jacket', cape: 'Ardougne cloak 2', neck: 'Amulet of glory(1)',
      legs: 'Graceful legs', feet: 'Graceful boots', hands: 'Graceful gloves',
    });
    expect(worn(setup(skillingActivity('Forestry/Strategies'), skiller()))).toEqual({
      weapon: 'Dragon axe', head: 'Graceful hood', body: 'Graceful top', legs: 'Graceful legs', hands: 'Graceful gloves', feet: 'Graceful boots', cape: 'Graceful cape',
    });
    expect(worn(setup(skillingActivity('Guardians of the Rift/Strategies'), skiller()))).toMatchObject({ weapon: 'Rune pickaxe', legs: 'Graceful legs', feet: 'Graceful boots' });
  });

  it('the Volcanic Mine wears the pickaxe its inventory packs', () => {
    const { slots, inventories: [inventory] } = setup(skillingActivity('Volcanic Mine'), skiller());

    expect(slots.weapon).toMatchObject({ pick: { name: 'Rune pickaxe' }, reason: { code: 'SKILL_TOOL' } });
    expect(inventory.cells.find((cell) => cell?.ref?.wikiName === 'Crystal pickaxe')).toMatchObject({ status: 'covered', coveredBy: { ownedId: idOf('Rune pickaxe'), by: 'worn' }, held: 0 });
  });

  it('Zalcano wears and packs nothing above the levels', () => {
    const { slots } = setup(skillingActivity('Zalcano/Strategies'), holding('skiller-low', { mining: 45, attack: 30 }));

    expect(slots.weapon).toMatchObject({ pick: null, tool: { name: 'Rune pickaxe' } });
    expect(skipped(slots.weapon)).toContainEqual(['Dragon pickaxe', 'Dragon pickaxe: needs 61 Mining. You have 45.']);
    expect(wornIds(slots)).not.toContain(idOf('Dragon pickaxe'));
  });

  it('every page is sound for every bank, with and without levels', () => {
    for (const page of ['Shooting Stars', 'Forestry/Strategies', 'Guardians of the Rift/Strategies', 'Volcanic Mine', 'Tempoross/Strategies', 'Wintertodt/Strategies', 'Zalcano/Strategies', 'Abyss/Strategies', 'Golem crafting', 'Trouble Brewing/Strategies', 'Hallowed Sepulchre/Strategies', 'Sulliuscep/Strategies', 'Fishing Trawler/Strategies', 'Blast mine/Strategies', 'Sandstone rocks', 'Blast Furnace/Strategies', "Sorceress's Garden", 'Tangleroot/Strategies']) {
      const activity = skillingActivity(page);
      for (const name of ['early', 'late', 'skiller', 'skiller-low']) {
        for (const skills of [null, { ...HIGH, mining: 45, woodcutting: 45, attack: 30 }]) {
          for (const { label } of activity.variants) for (const mode of ['bank', 'recommended']) setup(activity, holding(name, skills), { label, mode });
        }
      }
    }
  });
});
