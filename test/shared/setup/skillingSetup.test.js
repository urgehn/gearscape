import { describe, expect, it } from 'vitest';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { buildSetup, checkOtherInventories, checkSetup, otherInventories, wornIds } from '../../../src/shared/setup/buildSetup.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { parseInventory } from '../../../src/shared/setup/invTemplates.js';
import { findTemplates } from '../../../src/shared/setup/wikitext.js';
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
  const below = { carried: result.special, worn: wornIds(result.slots) };
  expect(checkOtherInventories(otherInventories(ctx, call, mode, below), ctx, call, mode, below)).toEqual([]);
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

describe('a composed table and the groups of the skilling pages', () => {
  it('an alternative that carries its own reason is worn for it, and is passed over for its level', () => {
    const activity = structuredClone(placeOf({ head: ['Prospector helmet', 'Graceful hood'] }, 'skilling:mining'));
    const [first, second] = activity.variants[0].gear.slots.head.map((cell) => cell.parts[0].tiers[0].alts[0]);
    const { ladder } = contextFor(holding([])).skilling;
    const rungs = ladder({ skills: ['mining'], place: null, tool: 'pickaxe' }, 'head');
    Object.assign(first, { why: rungs.find((rung) => rung.kind === 'outfit').why, conditions: [{ t: 'all', of: [{ t: 'skill', skill: 'mining', level: 30 }] }] });
    Object.assign(second, { why: rungs.find((rung) => rung.kind === 'weight').why });
    const held = ['Prospector helmet', 'Graceful hood'];

    expect(setup(activity, holding(held, { mining: 30 })).slots.head).toMatchObject({ pick: { name: 'Prospector helmet' }, reason: { code: 'SKILL_OUTFIT', params: { found: 1 } } });
    const { head } = setup(activity, holding(held, { mining: 29 })).slots;
    expect(head).toMatchObject({ pick: { name: 'Graceful hood' }, reason: { code: 'SKILL_WEIGHT' } });
    expect(skipped(head)).toEqual([['Prospector helmet', 'Prospector helmet: needs 30 Mining. You have 29.']]);
  });

  it('a Hunter camouflage top and a Lit bug lantern are worn, though they are no equipment of the data', () => {
    const { slots } = setup(placeOf({ body: ['Hunter camo top'], legs: ['Warm clothing'], shield: ['Warm clothing'] }), holding(['Jungle camo top', 'Polar camo legs', 'Lit bug lantern'], HIGH));

    expect(worn({ slots })).toEqual({ body: 'Jungle camo top', legs: 'Polar camo legs', shield: 'Lit bug lantern' });
  });
});

describe('the inventory of a skilling setup', () => {
  // A skilling place with a table and the inventories of its page, as the wiki writes them.
  const withGrids = (slots, grids, id = 'skilling:shooting-stars') => {
    const page = syntheticPage(slots);
    page.variants[0].inventories = grids.map((cells, i) => {
      const [template] = findTemplates(`{{Inventory|${cells.join('|')}}}`, ['Inventory']);
      return { label: `Inventory ${i + 1}`, headingPath: [], ...parseInventory(template), runePouch: null, source: 'Inventory' };
    });
    return buildActivity({ id, kind: 'boss', title: 'Synthetic', pages: [{ page, role: 'strategy' }], monsters: [], slayer: null, skilling: true }, activityEnv());
  };
  const cellsOf = (inventory) => [...inventory.cells, ...inventory.overflow].filter((cell) => cell !== null);
  const drawn = (inventory) => cellsOf(inventory).filter((cell) => cell.held > 0).map((cell) => (cell.chosen ?? cell.heldAs ?? cell.ref).wikiName);
  const first = (activity, account, options) => setup(activity, account, options).inventories[0];

  it('gives the cell of a tool back where the setup wears one of its kind, held or not', () => {
    const activity = withGrids(PICKAXES, [['Crystal pickaxe', 'Coins']]);
    const worn_ = first(activity, holding(['Rune pickaxe', 'Coins'], HIGH));
    expect(worn_.cells[0]).toMatchObject({ status: 'covered', held: 0, coveredBy: { ownedId: idOf('Rune pickaxe'), by: 'worn' } });
    expect(worn_.notFound.map((entry) => entry.ref.wikiName)).toEqual(['Crystal pickaxe']);
    // The wiki packs the very pickaxe that is held, and the setup wears a better one.
    const both = first(withGrids(PICKAXES, [['Rune pickaxe']]), holding(['Rune pickaxe', 'Dragon pickaxe'], HIGH));
    expect(both.cells[0]).toMatchObject({ status: 'covered', held: 0, coveredBy: { ownedId: idOf('Dragon pickaxe') } });
    expect(both.notFound).toEqual([]);
  });

  it('packs the tool that is carried: in the cell of its kind, else in the first empty slot, with why', () => {
    const low = { mining: 45, attack: 30 };
    const why = reason('TOOL_CARRY', { skill: 'Attack', level: 40, have: 30 });

    const own = first(withGrids(PICKAXES, [['Coins', 'Rune pickaxe']]), holding(['Rune pickaxe', 'Coins'], low));
    expect(own.cells[1]).toMatchObject({ status: 'owned', held: 1, reason: why });
    const cell = first(withGrids(PICKAXES, [['Coins', 'Crystal pickaxe']]), holding(['Rune pickaxe', 'Coins'], low));
    expect(cell.cells[1]).toMatchObject({ status: 'substitute', held: 1, chosen: { wikiName: 'Rune pickaxe' }, standIn: { kind: 'tool', ownedId: idOf('Rune pickaxe') } });
    const free = first(withGrids(PICKAXES, [['Coins', '', 'Rope']]), holding(['Rune pickaxe', 'Coins'], low));
    expect(free.cells[1]).toMatchObject({ status: 'owned', held: 1, ref: { wikiName: 'Rune pickaxe' }, reason: why });
    expect(free.cells[2]).toMatchObject({ ref: { wikiName: 'Rope' }, status: 'missing' });
    // A full grid takes it below the 28.
    const full = first(withGrids(PICKAXES, [Array(28).fill('Coins')]), holding(['Rune pickaxe', 'Coins'], low));
    expect(full.overflow).toMatchObject([{ ref: { wikiName: 'Rune pickaxe' }, held: 1 }]);
    // In Recommended the inventory is the wiki's.
    expect(cellsOf(first(withGrids(PICKAXES, [['Coins']]), holding(['Rune pickaxe'], low), { mode: 'recommended' }))).toHaveLength(1);
  });

  it('a page without an inventory shows one of GearScape with the tool alone, and none where it is wielded', () => {
    const activity = placeOf(PICKAXES);
    const { inventories } = setup(activity, holding(['Rune pickaxe'], { mining: 45, attack: 30 }));

    expect(inventories).toHaveLength(1);
    expect(inventories[0]).toMatchObject({ source: 'gearscape', annotated: true, notFound: [] });
    expect(drawn(inventories[0])).toEqual(['Rune pickaxe']);
    expect(setup(activity, holding(['Rune pickaxe'], HIGH)).inventories).toEqual([]);
  });

  it('never packs a tool above the level, and says the level where nothing else does the job', () => {
    const low = { mining: 45, attack: 99, woodcutting: 45 };
    // An axe at a place for a pickaxe: it is packed where it can be used.
    const activity = withGrids(PICKAXES, [['Dragon axe']]);

    expect(first(activity, holding(['Dragon axe', 'Rune axe'], low)).cells[0]).toMatchObject({ status: 'substitute', chosen: { wikiName: 'Rune axe' }, reason: { code: 'SKILL_TOOL' } });
    const none = first(activity, holding(['Dragon axe'], low));
    expect(none.cells[0]).toMatchObject({ status: 'missing', held: 0, reason: reason('SKIP_CANT_WEAR', { item: 'Dragon axe', requirement: '61 Woodcutting', have: 45 }) });
    // It is held: the list of what was not found does not name it.
    expect(none.notFound).toEqual([]);
  });

  it('a hand tool does the job of another of its kind, and a Fletching knife does not do the job of a Knife', () => {
    const at = (cells, held) => first(withGrids({}, [cells], 'boss:wintertodt'), holding(held, HIGH)).cells;

    expect(at(['Hammer', 'Fletching knife'], ['Knife', 'Hammer'])[1]).toMatchObject({ status: 'substitute', held: 1, chosen: { wikiName: 'Knife' }, reason: reason('INV_SWITCH_JOB', { wikiItem: 'Fletching knife', chosen: 'Knife' }) });
    expect(at(['Hammer'], ['Imcando hammer'])[0]).toMatchObject({ status: 'substitute', chosen: { wikiName: 'Imcando hammer' } });
    expect(at(['Hallowed hammer'], ['Hammer'])[0]).toMatchObject({ status: 'substitute', chosen: { wikiName: 'Hammer' } });
    // A Hallowed hammer works in its crypt alone, and nothing else adds to the crops.
    expect(at(['Hammer'], ['Hallowed hammer'])[0]).toMatchObject({ status: 'missing' });
    expect(at(['Magic secateurs'], ['Secateurs'])[0]).toMatchObject({ status: 'missing' });
    expect(at(['Knife'], ['Fletching knife'])[0]).toMatchObject({ status: 'missing' });
    // A Knife the grid packs already does both jobs.
    expect(at(['Knife', 'Fletching knife'], ['Knife'])[1]).toMatchObject({ status: 'covered', held: 0, coveredBy: { by: 'grid' } });
  });

  it('Wintertodt packs a held Knife, and Zalcano a held Teleport crystal for the eternal one', () => {
    const wintertodt = first(skillingActivity('Wintertodt/Strategies'), holding('skiller'));
    expect(drawn(wintertodt)).toEqual(['Hammer', 'Knife']);

    const crystal = index().idsOfPage('Teleport crystal')[0];
    const zalcano = first(skillingActivity('Zalcano/Strategies'), holding([crystal, 'Dragon pickaxe'], HIGH));
    expect(zalcano.cells[0]).toMatchObject({ ref: { wikiName: 'eternal teleport crystal' }, held: 1 });
    expect(index().idsOfPage('Teleport crystal')).toContain((zalcano.cells[0].chosen ?? zalcano.cells[0].heldAs).id);
  });

  it('is empty of spare food', () => {
    expect(drawn(first(withGrids(PICKAXES, [['Rope', 'Ectophial']]), holding(['Rune pickaxe', 'Shark'], HIGH)))).toEqual([]);
  });
});

describe('checkSetup() of a skilling setup', () => {
  // The lines of a result a test broke by hand.
  function broken(activity, account, change) {
    const ctx = contextFor(account);
    const call = callFor(activity, activity.variants[0]);
    const result = structuredClone(buildSetup(ctx, call, 'bank'));
    expect(checkSetup(result, ctx, call)).toEqual([]);
    change(result);
    return checkSetup(result, ctx, call).filter((line) => /K[1-5]/.test(line));
  }
  const empty = { pick: null, reason: reason('KEEP_EMPTY', { why: 'noHelp', skill: 'Mining' }) };
  const pickOf = (name) => ({ itemId: idOf(name), name, image: null, ownedId: idOf(name), ownedVariant: 'usable', wikiRow: null, wikiTier: null, rows: null });

  it('K1: nothing of a fight', () => {
    expect(broken(placeOf(PICKAXES), holding(['Rune pickaxe', 'Prospector helmet'], HIGH), ({ slots }) => {
      slots.head.reason = { ...slots.head.reason, code: 'FILL_STAT' };
    })).toEqual(['head: K1: FILL_STAT stands in a skilling setup']);
  });

  it('K2: no tool above the levels, and none that cannot be wielded', () => {
    const account = holding(['Dragon pickaxe', 'Rune pickaxe'], { mining: 45, attack: 99 });
    expect(broken(placeOf(PICKAXES), account, ({ slots }) => Object.assign(slots.weapon, { pick: pickOf('Dragon pickaxe') }))).toEqual(['weapon: K2: Dragon pickaxe is worn, and the account cannot use it']);
    const weak = holding(['Rune pickaxe'], { mining: 45, attack: 30 });
    expect(broken(placeOf(PICKAXES), weak, ({ slots }) => Object.assign(slots.weapon, { pick: pickOf('Rune pickaxe'), tool: undefined }))).toContain('weapon: K2: Rune pickaxe is worn, and the account cannot wield it');
  });

  it('K3: no blank slot while the bank holds something that helps', () => {
    const account = holding(['Rune pickaxe', 'Graceful top', 'Prospector helmet', 'Celestial ring'], HIGH);
    for (const [slot, name] of [['body', 'Graceful top'], ['head', 'Prospector helmet'], ['weapon', 'Rune pickaxe']]) {
      const [line] = broken(placeOf({}), account, ({ slots }) => Object.assign(slots[slot], empty));
      expect(line).toBe(`${slot}: K3: the slot is blank, and ${name} ${slot === 'weapon' ? 'can be used' : 'helps Mining'}`);
    }
    // Where the wiki says to wear none it is none.
    expect(setup(placeOf({ body: ['text: None'] }), account).slots.body.pick).toBeNull();
  });

  it('K4 and K5: one tool of a kind, and never none while one can be used', () => {
    const { inventories: [{ cells }] } = setup(skillingActivity('Volcanic Mine'), holding('skiller'));
    const at = cells.findIndex((cell) => cell?.ref?.wikiName === 'Crystal pickaxe');
    const toolCell = (change) => broken(skillingActivity('Volcanic Mine'), holding('skiller'), ({ inventories }) => Object.assign(inventories[0].cells[at], change));

    expect(toolCell({ status: 'missing', coveredBy: null })).toEqual([`inventory 1, slot ${at + 1}: K4: Crystal pickaxe is left empty, and the bank holds a pickaxe that can be used`]);
    const second = toolCell({ status: 'substitute', held: 1, coveredBy: null, chosen: { wikiName: 'Rune pickaxe', kind: 'item', id: idOf('Rune pickaxe'), image: null }, standIn: { kind: 'tool', variantId: null, slot: 'weapon', cls: null, ownedId: idOf('Rune pickaxe') } });
    expect(second).toEqual([`inventory 1, slot ${at + 1}: K5: a second pickaxe is packed, and one is worn`]);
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

  it('the Abyss is sound under the rule of the Wilderness, and says which pickaxe costs too much to lose', () => {
    const activity = skillingActivity('Abyss/Strategies');
    const held = contextFor(holding(['Dragon pickaxe', 'Rune pickaxe'], HIGH));
    const { weapon } = buildSetup(held, { ...callFor(activity, activity.variants[0]), risk: { zone: 'approach', kept: 0, limit: 100_000, on: true } }, 'bank').slots;
    expect(weapon).toMatchObject({ pick: { name: 'Rune pickaxe' }, reason: { code: 'SKILL_TOOL' } });
    expect(weapon.skipped.map((skip) => [skip.ref.wikiName, skip.reason.code])).toContainEqual(['Dragon pickaxe', 'SKIP_RISK_LIMIT']);
    for (const name of ['mid', 'late', 'skiller-low']) {
      for (const limit of [10_000, 1_000_000]) {
        const ctx = contextFor(holding(name, HIGH));
        const call = { ...callFor(activity, activity.variants[0]), risk: { zone: 'approach', kept: 3, limit, on: true } };
        const result = buildSetup(ctx, call, 'bank');
        expect(result.risk.active).toBe(true);
        expect(checkSetup(result, ctx, call)).toEqual([]);
      }
    }
  });

  it('every page is sound for every bank, with and without levels', () => {
    for (const page of ['Shooting Stars', 'Forestry/Strategies', 'Guardians of the Rift/Strategies', 'Volcanic Mine', 'Tempoross/Strategies', 'Wintertodt/Strategies', 'Zalcano/Strategies', 'Abyss/Strategies', 'Golem crafting', 'Trouble Brewing/Strategies', 'Hallowed Sepulchre/Strategies', 'Sulliuscep/Strategies', 'Fishing Trawler/Strategies', 'Blast mine/Strategies', 'Sandstone rocks', 'Blast Furnace/Strategies', "Sorceress's Garden", 'Tangleroot/Strategies']) {
      const activity = skillingActivity(page);
      for (const name of ['early', 'mid', 'late', 'edge', 'void', 'sets', 'skiller', 'skiller-low']) {
        for (const skills of [null, { ...HIGH, mining: 45, woodcutting: 45, attack: 30 }]) {
          for (const { label } of activity.variants) for (const mode of ['bank', 'recommended']) setup(activity, holding(name, skills), { label, mode });
        }
      }
    }
  });
});
