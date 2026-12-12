import { describe, expect, it } from 'vitest';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { buildSetup, checkOtherInventories, checkSetup, otherInventories, summariseVariants, wornIds } from '../../../src/shared/setup/buildSetup.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { parseInventory } from '../../../src/shared/setup/invTemplates.js';
import { findTemplates } from '../../../src/shared/setup/wikitext.js';
import { setTabsOf } from '../../../src/shared/setup/setTabs.js';
import { createRoleBook } from '../../../src/shared/setup/switches.js';
import { SKILLING_GOLDEN, accountWith, activityEnv, bank, callFor, contextFor, generalActivity, index, skillingActivity, syntheticPage, tables } from './data.js';

const idOf = (name) => index().equipmentIdsOfName(name)[0] ?? index().idsOfName(name)[0];
const levels = (given) => Object.fromEntries(Object.entries(given).map(([skill, level]) => [skill, { level, xp: 0, rank: null }]));
// names: a name, an id, or either with how many of it.
const items = (names) => names.map((each) => (Array.isArray(each) ? each : [each, 1])).map(([name, qty]) => ({ id: typeof name === 'number' ? name : idOf(name), qty }));
// An account that holds these items, with these levels (null: none are known).
const holding = (names, skills = null, more = {}) => accountWith({ bank: Array.isArray(names) ? items(names) : bank(names), ...(skills === null ? {} : { skills: levels(skills) }), ...more });
// A skilling place whose one table is written by hand, under the id of a place of skilling.json.
const placeOf = (slots, id = 'skilling:shooting-stars') => buildActivity({ id, kind: 'skilling', title: 'Synthetic', pages: [{ page: syntheticPage(slots), role: 'strategy' }], monsters: [], slayer: null, skilling: true }, activityEnv());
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
// The first inventory of a place whose page packs none for its table, as it stands below the setup, held to
// the check; `change` is made to its cells before that, and what the check says is the answer then.
function below(activity, account, { mode = 'bank', change = null } = {}) {
  const { slots, special } = setup(activity, account, { mode });
  const ctx = contextFor(account);
  const call = callFor(activity, activity.variants[0]);
  const shown = { carried: special, worn: wornIds(slots) };
  const inventories = structuredClone(otherInventories(ctx, call, mode, shown));
  change?.(inventories[0].cells);
  return change === null ? { inventories } : checkOtherInventories(inventories, ctx, call, mode, shown);
}
// The setup of an activity with its packed cells changed, as checkSetup() judges it.
function doctored(activity, account, change) {
  const ctx = contextFor(account);
  const call = callFor(activity, activity.variants[0]);
  const result = structuredClone(buildSetup(ctx, call, 'bank'));
  change(result.inventories[0].cells, result);
  return checkSetup(result, ctx, call);
}
const worn = (result) => Object.fromEntries(Object.entries(result.slots).filter(([, slot]) => slot.pick !== null).map(([name, slot]) => [name, slot.pick.name]));
const said = (slot) => reasonSentence(slot.reason);
const packed = (result) => result.inventories[0].cells.filter((cell) => cell !== null).map((cell) => cell.ref.wikiName);
const skipped = (slot) => slot.skipped.map((skip) => [skip.ref.wikiName, reasonSentence(skip.reason)]);
const HIGH = { mining: 99, woodcutting: 99, fishing: 99, attack: 99, agility: 99, defence: 99, firemaking: 99 };
const PICKAXES = { weapon: ['Crystal pickaxe', 'Infernal pickaxe / Dragon pickaxe', 'Rune pickaxe'] };
// The ids of the uncharged crystal tools.
const INACTIVE = { pickaxe: 23682, harpoon: 23764 };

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

  it('a held item that asks too much is said before what was only not found', () => {
    const { ring } = setup(skillingActivity('Forestry/Strategies'), holding(['Ring of endurance'], { ...HIGH, agility: 43 })).slots;
    expect(ring.pick).toBeNull();
    expect(skipped(ring)).toContainEqual(['Ring of endurance', 'Ring of endurance: needs 70 Agility. You have 43.']);
    expect(ring.skipped).toHaveLength(3);
  });

  it('a Harpoon is no equipment and is carried', () => {
    const { weapon } = setup(placeOf({ weapon: ['Crystal harpoon', 'Dragon harpoon'] }, 'boss:tempoross'), holding(['Harpoon'], HIGH)).slots;

    expect(weapon).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'toolCarried', weapon: 'Harpoon' }), tool: { name: 'Harpoon', reason: reason('TOOL_CARRY', {}) } });
  });

  it('of one kind only: no axe at a place whose list is for a pickaxe, none where it names another tool', () => {
    expect(worn(setup(placeOf(PICKAXES), holding(['Dragon axe'], HIGH)))).toEqual({});
    expect(setup(placeOf({ weapon: ['Magic secateurs'] }, 'skilling:tangleroot'), holding(['Dragon axe'], HIGH)).slots.weapon).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'noHelpHere' }) });
  });

  it('a marked tool is passed over', () => {
    const account = accountWith({ bank: items(['Dragon pickaxe', 'Rune pickaxe']), skills: levels(HIGH), manual: { unusable: [idOf('Dragon pickaxe')] } });

    expect(worn(setup(placeOf(PICKAXES), account))).toEqual({ weapon: 'Rune pickaxe' });
  });
});

describe('the order of the tools the wiki does not list', () => {
  const weaponOf = (slots, held, id, skills = HIGH) => setup(placeOf(slots, id), holding(held, skills)).slots.weapon;

  it('a held tool stands where the wiki lists one of its speed, and ahead of a slower one', () => {
    const list = { weapon: ['Crystal pickaxe / Dragon pickaxe', 'Rune pickaxe', 'Adamant pickaxe'] };
    const infernal = weaponOf(list, ['Infernal pickaxe', 'Rune pickaxe'], 'skilling:sandstone-rocks');
    expect(infernal).toMatchObject({ pick: { name: 'Infernal pickaxe', wikiRow: null }, reason: reason('SKILL_TOOL', { kind: 'pickaxe', skill: 'Mining', level: 61 }) });
    // As fast as the listed one that is held: the wiki's own is worn, and a second look of it is not ahead.
    expect(weaponOf(list, ['Infernal pickaxe', 'Dragon pickaxe'], 'skilling:sandstone-rocks').pick).toMatchObject({ name: 'Dragon pickaxe', wikiRow: 1 });
    expect(weaponOf(list, ['Gilded pickaxe', 'Rune pickaxe'], 'skilling:sandstone-rocks').pick).toMatchObject({ name: 'Rune pickaxe', wikiRow: 2 });
    const axes = { weapon: ['Crystal axe', 'Dragon axe', 'Bronze axe'] };
    expect(weaponOf(axes, ['Rune axe', 'Bronze axe'], 'skilling:trouble-brewing').pick.name).toBe('Rune axe');
  });

  it('never ahead of the first row, nor against the order of the wiki: Golem crafting lists the Rune pickaxe first', () => {
    const list = { weapon: ['Rune pickaxe', 'Crystal pickaxe / Dragon pickaxe'] };

    expect(weaponOf(list, ['Infernal pickaxe', 'Rune pickaxe'], 'skilling:golem-crafting').pick.name).toBe('Rune pickaxe');
    expect(weaponOf(list, ['Dragon pickaxe', 'Rune pickaxe'], 'skilling:golem-crafting').pick.name).toBe('Rune pickaxe');
    expect(weaponOf({ weapon: ['Dragon axe', 'Rune axe'] }, ['Crystal axe', 'Dragon axe'], 'skilling:fishing-trawler').pick.name).toBe('Dragon axe');
  });

  it('an inactive crystal tool is the dragon tool it works as', () => {
    const held = [INACTIVE.pickaxe, 'Dragon pickaxe', 'Rune pickaxe'];

    expect(weaponOf(PICKAXES, held).pick.name).toBe('Dragon pickaxe');
    expect(weaponOf(PICKAXES, [INACTIVE.pickaxe, 'Rune pickaxe']).pick.ownedId).toBe(INACTIVE.pickaxe);
    // It is no reason to leave the slot empty: the dragon tool asks for less to wield.
    const low = { ...HIGH, attack: 60 };
    expect(weaponOf({ weapon: ['Crystal harpoon / Infernal harpoon', 'Dragon harpoon'] }, [INACTIVE.harpoon, 'Dragon harpoon'], 'boss:tempoross', low).pick.name).toBe('Dragon harpoon');
    expect(setup(generalActivity('mining'), holding(held, HIGH)).slots.weapon.pick.name).toBe('Dragon pickaxe');
  });

  it('keeps the slot from what is no tool in a lower row', () => {
    const rift = { weapon: ['Crystal pickaxe / Dragon pickaxe', 'Rune pickaxe', 'Adamant pickaxe', 'Twinflame staff / Steam battlestaff'] };
    expect(weaponOf(rift, ['Infernal pickaxe', 'Steam battlestaff'], 'skilling:guardians-of-the-rift').pick.name).toBe('Infernal pickaxe');
    expect(weaponOf(rift, ['Iron pickaxe', 'Steam battlestaff'], 'skilling:guardians-of-the-rift').pick.name).toBe('Iron pickaxe');
    const cold = { weapon: ['Infernal axe', 'Dragon axe / Bruma torch / Imcando hammer'] };
    expect(weaponOf(cold, ['Rune axe', 'Bruma torch', 'Imcando hammer'], 'boss:wintertodt').pick.name).toBe('Rune axe');
    // Where the account cannot use the tool the rest of the list is worn.
    expect(weaponOf(rift, ['Infernal pickaxe', 'Steam battlestaff'], 'skilling:guardians-of-the-rift', { ...HIGH, mining: 30 }).pick.name).toBe('Steam battlestaff');
  });

  it('is packed where the wiki puts something else in the hand first', () => {
    const list = { weapon: ['Steam battlestaff / Infernal harpoon', 'Dragon harpoon'] };
    const { slots, inventories } = setup(placeOf(list, 'boss:tempoross'), holding(['Steam battlestaff', 'Dragon harpoon'], HIGH));
    expect(slots.weapon.pick).toMatchObject({ name: 'Steam battlestaff', wikiRow: 1 });
    expect(inventories[0].cells[0]).toMatchObject({ ref: { wikiName: 'Dragon harpoon' }, held: 1, reason: reason('TOOL_CARRY', { worn: 'Steam battlestaff' }) });
    expect(reasonSentence(inventories[0].cells[0].reason)).toBe('Carried: the Steam battlestaff takes the weapon slot. The wiki says it also works from the inventory.');
    // Of two equals the one that is the tool is worn, and nothing is packed.
    const both = setup(placeOf(list, 'boss:tempoross'), holding(['Steam battlestaff', 'Infernal harpoon', 'Dragon harpoon'], HIGH));
    expect(both.slots.weapon.pick.name).toBe('Infernal harpoon');
    expect(both.inventories).toEqual([]);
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
    expect(slots.neck).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'noHelpHere' }) });
  });
});

describe('what a skilling setup passes over', () => {
  it('a piece below the level it is worn at, on a list of the wiki too', () => {
    const low = { ...HIGH, woodcutting: 30, farming: 30, fishing: 30 };
    const forestry = { weapon: ['Rune axe'], head: ['Forestry hat / Lumberjack hat', 'Graceful hood'] };
    const { head } = setup(placeOf(forestry, 'skilling:forestry'), holding(['Lumberjack hat', 'Graceful hood'], low)).slots;
    expect(head).toMatchObject({ pick: { name: 'Graceful hood', wikiRow: 2 } });
    expect(skipped(head)).toContainEqual(['Lumberjack hat', 'Lumberjack hat: needs 44 Woodcutting. You have 30.']);
    // A Spirit angler piece asks for one level more than an Angler one.
    const tempoross = { head: ['Spirit angler headband', 'Angler hat'] };
    expect(setup(placeOf(tempoross, 'boss:tempoross'), holding(['Angler hat'], { fishing: 34 })).slots.head.pick.name).toBe('Angler hat');
    expect(setup(placeOf(tempoross, 'boss:tempoross'), holding(['Angler hat'], { fishing: 33 })).slots.head).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'noHelpHere' }) });
    // A level that is not known blocks nothing.
    expect(setup(placeOf(tempoross, 'boss:tempoross'), holding(['Angler hat'])).slots.head.pick.name).toBe('Angler hat');
  });

  it('each item once', () => {
    const low = { ...HIGH, woodcutting: 30 };
    const names = (activity, held) => setup(activity, holding(held, low)).slots.head.skipped.map((skip) => skip.ref.wikiName);

    expect(names(generalActivity('woodcutting'), ['Lumberjack hat']).filter((name) => name === 'Lumberjack hat')).toHaveLength(1);
    expect(names(placeOf({ head: ['Lumberjack hat'] }, 'skilling:forestry'), ['Lumberjack hat'])).toEqual(['Lumberjack hat']);
  });

  it('what the user marked, first, and the empty slot says that it is why', () => {
    const marking = (held, marked) => accountWith({ bank: items(held), skills: levels(HIGH), manual: { unusable: marked.map(idOf) } });
    const list = { weapon: ['3rd Age pickaxe', 'Crystal pickaxe', 'Infernal pickaxe / Dragon pickaxe', 'Rune pickaxe'] };
    const { weapon } = setup(placeOf(list), marking(['Rune pickaxe'], ['Rune pickaxe'])).slots;
    expect(weapon).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'marked', weapon: 'Rune pickaxe' }) });
    expect(said(weapon)).toBe('Empty: you marked the Rune pickaxe as something you cannot use.');
    expect(weapon.skipped).toHaveLength(3);
    expect(skipped(weapon)[0]).toEqual(['Rune pickaxe', 'Rune pickaxe: you marked it as something you cannot use.']);
    // One that stands on no list of the wiki is named as well, in the weapon slot and in any other.
    const off = setup(placeOf({ weapon: ['Crystal pickaxe'] }), marking(['Iron pickaxe', 'Graceful hood'], ['Iron pickaxe', 'Graceful hood'])).slots;
    expect(off.weapon.reason.params).toEqual({ why: 'marked', weapon: 'Iron pickaxe' });
    expect(off.head.reason.params).toEqual({ why: 'marked', weapon: 'Graceful hood' });
    // Beside another that is worn it is passed over, and the slot is not empty.
    const other = setup(placeOf(list), marking(['Rune pickaxe', 'Iron pickaxe'], ['Rune pickaxe'])).slots.weapon;
    expect(other).toMatchObject({ pick: { name: 'Iron pickaxe' } });
    expect(skipped(other)[0][0]).toBe('Rune pickaxe');
  });

  it('a tool that cannot be wielded is offered for no special attack', () => {
    const list = { weapon: ['Dragon axe', 'Rune axe'], special: ['Dragon axe'] };
    const held = ['Dragon axe', 'Rune axe'];

    expect(setup(placeOf(list, 'skilling:fishing-trawler'), holding(held, { ...HIGH, attack: 30 })).special).toEqual([]);
    expect(setup(placeOf({ weapon: ['Rune axe'], special: ['Dragon axe'] }, 'skilling:fishing-trawler'), holding(held, HIGH)).special).toMatchObject([{ ref: { wikiName: 'Dragon axe' } }]);
  });
});

describe('what is said at a place', () => {
  // The Golden tench helps where fish are caught, not at the Tempoross: "nothing helps Fishing" is false of it.
  it('speaks of the place and not of the skill', () => {
    const { slots } = setup(placeOf({ head: ['Angler hat'] }, 'skilling:fishing-trawler'), holding(['Graceful cape'], HIGH));

    expect(slots.head).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'noHelpHere' }) });
    expect(slots.cape).toMatchObject({ pick: { name: 'Graceful cape' }, reason: reason('SKILL_WEIGHT', { skill: 'Fishing', here: true }) });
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
    return buildActivity({ id, kind: 'skilling', title: 'Synthetic', pages: [{ page, role: 'strategy' }], monsters: [], slayer: null, skilling: true }, activityEnv());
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
    // In a full grid it takes the last slot of what is packed the most of: one essence fewer.
    const load = ['Knife', 'Knife', ...Array(20).fill('Rope'), 'Coins', ...Array(5).fill('Knife')];
    const full = first(withGrids(PICKAXES, [load]), holding(['Rune pickaxe', 'Coins'], low));
    expect(full.overflow).toEqual([]);
    expect(full.cells[21]).toMatchObject({ ref: { wikiName: 'Rune pickaxe' }, held: 1, reason: why });
    expect(full.cells.filter((each) => each.ref.wikiName === 'Rope')).toHaveLength(19);
    // Where nothing is packed twice it stands below the 28.
    const names = ['Coins', 'Rope', 'Knife', 'Chisel', 'Hammer', 'Tinderbox', 'Spade', 'Rake', 'Bones', 'Dragon bones', 'Shark', 'Coal bag', 'Dynamite', 'Box trap', 'Harpoon', 'Iron knife', 'Rune dart', 'Monkfish', 'Anchovies',
      'Lobster', 'Dragon dagger', 'Dragon scimitar', 'Graceful hood', 'Graceful top', 'Graceful legs', 'Graceful cape', 'Graceful boots', 'Graceful gloves'];
    const crowded = first(withGrids(PICKAXES, [names]), holding(['Rune pickaxe', 'Coins'], low));
    expect(crowded.overflow).toMatchObject([{ ref: { wikiName: 'Rune pickaxe' }, held: 1 }]);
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

  it('packs the dragon tool for a crystal one that is inactive', () => {
    const low = { ...HIGH, attack: 30 };
    const { cells } = first(withGrids(PICKAXES, [['Crystal pickaxe']]), holding([INACTIVE.pickaxe, 'Dragon pickaxe'], low));
    expect(cells[0]).toMatchObject({ status: 'substitute', held: 1, chosen: { wikiName: 'Dragon pickaxe' } });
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

  it('Wintertodt packs a held Knife and Tinderbox, and Zalcano a held Teleport crystal for the eternal one', () => {
    const wintertodt = first(skillingActivity('Wintertodt/Strategies'), holding('skiller'));
    expect(drawn(wintertodt)).toEqual(['Hammer', 'Knife', 'Tinderbox']);

    const crystal = index().idsOfPage('Teleport crystal')[0];
    const zalcano = first(skillingActivity('Zalcano/Strategies'), holding([crystal, 'Dragon pickaxe'], HIGH));
    expect(zalcano.cells[0]).toMatchObject({ ref: { wikiName: 'eternal teleport crystal' }, held: 1 });
    expect(index().idsOfPage('Teleport crystal')).toContain((zalcano.cells[0].chosen ?? zalcano.cells[0].heldAs).id);
  });

  it('is empty of spare food', () => {
    expect(drawn(first(withGrids(PICKAXES, [['Rope', 'Ectophial']]), holding(['Rune pickaxe', 'Shark'], HIGH)))).toEqual([]);
  });
});

describe('the general setup of a skill', () => {
  const codes = (reasons) => reasons.map((entry) => entry.code);
  const skiller = (skills = null) => holding('skiller', skills);

  it('Mining, skiller: the tool, the outfit and Graceful, and a ring that stays empty in one sentence', () => {
    const result = setup(generalActivity('mining'), skiller());

    expect(worn(result)).toEqual({
      weapon: 'Rune pickaxe', head: 'Prospector helmet', body: 'Prospector jacket', hands: 'Mining gloves', legs: 'Graceful legs', feet: 'Graceful boots', cape: 'Graceful cape', neck: 'Amulet of glory(1)',
    });
    expect(result.slots.weapon.reason).toMatchObject({ code: 'SKILL_TOOL', params: { kind: 'pickaxe', skill: 'Mining', level: 41 } });
    expect(said(result.slots.head)).toBe('Part of the Prospector kit, which the wiki lists for Mining. 2 of 4 pieces found in your synced bank.');
    expect(result.slots.ring).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'noHelp', skill: 'Mining' }) });
    expect(packed(result)).toContain('Coal bag');
  });

  it('Mining, skiller-low: a pickaxe above the level is passed over, and one that cannot be wielded is packed first', () => {
    const result = setup(generalActivity('mining'), holding('skiller-low', { mining: 45, attack: 30 }));

    expect(skipped(result.slots.weapon)).toContainEqual(['Dragon pickaxe', 'Dragon pickaxe: needs 61 Mining. You have 45.']);
    expect(result.slots.weapon).toMatchObject({ pick: null, tool: { name: 'Rune pickaxe' } });
    expect(result.inventories[0].cells[0]).toMatchObject({ status: 'owned', held: 1, ref: { wikiName: 'Rune pickaxe' }, reason: reason('TOOL_CARRY', { skill: 'Attack', level: 40, have: 30 }) });
  });

  it('Fishing, skiller: the angler pieces, and a Harpoon packed', () => {
    const result = setup(generalActivity('fishing'), skiller());

    expect(worn(result)).toMatchObject({ head: 'Angler hat', body: 'Angler top' });
    expect(packed(result)[0]).toBe('Harpoon');
    expect(result.slots.weapon).toMatchObject({ pick: null, reason: { code: 'KEEP_EMPTY', params: { why: 'toolCarried' } } });
  });

  it('Cooking, mid: empty slots that say so, and no gear of a fight', () => {
    const result = setup(generalActivity('cooking'), holding('mid'));

    expect(worn(result)).toEqual({});
    for (const slot of Object.values(result.slots)) expect(slot.reason).toEqual(reason('KEEP_EMPTY', { why: 'noHelp', skill: 'Cooking' }));
    // Nothing is shown, so nothing is said of "these items": one sentence says that nothing is there.
    expect(result.notes.slice(0, 2)).toEqual([reason('SKILL_NOT_FOUND', { skill: 'Cooking' }), reason('INV_FREE', { n: 28, product: 'raw food' })]);
    expect(codes(setup(generalActivity('cooking'), holding(['Cooking gauntlets'], HIGH)).notes).slice(0, 2)).toEqual(['SKILL_TABLE', 'INV_FREE']);
    expect(codes(setup(generalActivity('cooking'), holding('mid'), { mode: 'recommended' }).notes)).toContain('SKILL_TABLE');
  });

  it('says what the order is and what the free slots are for, and never "The wiki\'s first choice"', () => {
    const result = setup(generalActivity('mining'), skiller());
    const free = result.inventories[0].cells.filter((cell) => cell === null).length;

    expect(result.notes).toContainEqual(reason('SKILL_TABLE', { skill: 'Mining', steps: ['tool', 'outfit', 'single items', 'Graceful'] }));
    // Only the steps the skill has: no order is said of one step, and Graceful is the outfit of Agility.
    const steps = (skill) => setup(generalActivity(skill), skiller(), { mode: 'recommended' }).notes.find((note) => note.code === 'SKILL_TABLE').params.steps;
    expect(Object.fromEntries(['agility', 'cooking', 'crafting', 'firemaking', 'fishing', 'prayer', 'smithing'].map((skill) => [skill, steps(skill)]))).toEqual({
      agility: ['outfit', 'single items'],
      cooking: undefined,
      crafting: undefined,
      firemaking: ['outfit', 'Graceful'],
      fishing: ['tool', 'outfit', 'single items', 'Graceful'],
      prayer: undefined,
      smithing: ['outfit', 'single items'],
    });
    expect(result.notes).toContainEqual(reason('INV_FREE', { n: free, product: 'ore' }));
    expect(result.variantReason).toBeNull();
    for (const { skill } of tables().skilling.skills) {
      for (const name of ['early', 'mid', 'late', 'skiller', 'skiller-low']) {
        for (const mode of ['bank', 'recommended']) {
          const made = setup(generalActivity(skill), holding(name), { mode });
          expect(JSON.stringify(made), skill).not.toMatch(/WIKI_TOP|WIKI_RANK|WIKI_EQUAL_ALT|WIKI_ABOVE|FILL_STAT|VARIANT_DEFAULT/);
          if (mode === 'bank') expect(JSON.stringify(made), skill).not.toMatch(/INV_MISSING|INV_NOT_FOUND/);
          expect(made.checklist, skill).toBeNull();
        }
      }
    }
    expect(codes(setup(generalActivity('sailing'), skiller()).notes)).toContain('SKILL_NONE');
    expect(codes(setup(generalActivity('sailing'), skiller()).notes)).not.toContain('SKILL_TABLE');
    expect(codes(setup(generalActivity('sailing'), skiller()).notes)).not.toContain('SKILL_NOT_FOUND');
    expect(codes(setup(generalActivity('agility'), skiller()).notes)).not.toContain('INV_FREE');
  });

  it('says nothing of items and slots that are not shown: the bank is not known, and the wiki\'s lists are not asked for', () => {
    const unknown = accountWith({ skills: levels({ mining: 70 }) });
    const notes = (activity, mode = 'bank') => codes(setup(activity, unknown, { mode }).notes);

    expect(notes(generalActivity('mining'))).toEqual([]);
    expect(notes(generalActivity('mining'), 'recommended')).toEqual(expect.arrayContaining(['SKILL_TABLE', 'INV_FREE']));
    expect(notes(skillingActivity('Blast mine/Strategies'))).not.toContain('SKILL_PACK');
    expect(notes(skillingActivity('Blast mine/Strategies'), 'recommended')).toContain('SKILL_PACK');
    // That the wiki lists nothing for a skill is so whatever the bank holds.
    expect(notes(generalActivity('sailing'))).toEqual(['SKILL_NONE']);
  });

  it('its inventory holds what is found, each with what it is for, and lists nothing as missing', () => {
    const { inventories: [inventory] } = setup(generalActivity('mining'), holding(['Coal bag', 'Super energy(3)', 'Rune pickaxe'], HIGH));

    expect(inventory).toMatchObject({ source: 'gearscape', annotated: true, notFound: [] });
    expect(inventory.cells.slice(0, 3)).toMatchObject([
      { ref: { wikiName: 'Coal bag' }, status: 'owned', held: 1, reason: { code: 'SKILL_ITEM', params: { skill: 'Mining', says: 'Holds up to 27 coal, 36 with a Smithing cape on.' } } },
      { ref: { wikiName: 'Super energy(3)' }, status: 'owned', held: 1, reason: reason('SKILL_ENERGY') },
      null,
    ]);
    const { inventories: [none] } = setup(generalActivity('mining'), holding(['Rune pickaxe'], HIGH));
    expect(none.cells.every((cell) => cell === null)).toBe(true);
  });

  it('Recommended shows the items of the wiki in GearScape\'s order, and what it would pack', () => {
    const { slots, inventories: [inventory] } = setup(generalActivity('smithing'), holding(['Hammer'], HIGH), { mode: 'recommended' });

    expect(slots.weapon.rows[0].parts[0].tiers[0].alts[0].ref.wikiName).toBe('Imcando hammer');
    expect(inventory.cells.filter((cell) => cell !== null).map((cell) => cell.ref.wikiName)).toEqual(['Coal bag']);
    expect(inventory.cells[0]).toMatchObject({ status: 'missing', reason: { code: 'INV_MISSING' } });
  });

  it('a hand tool that can be worn is worn, and its slot is free', () => {
    const made = setup(generalActivity('smithing'), holding(['Imcando hammer', 'Hammer', 'Coal bag'], HIGH));

    expect(worn(made)).toEqual({ weapon: 'Imcando hammer' });
    expect(packed(made)).toEqual(['Coal bag']);
    const plain = setup(generalActivity('smithing'), holding(['Hammer'], HIGH));
    expect(packed(plain)).toEqual(['Hammer']);
    expect(plain.slots.weapon).toMatchObject({ pick: null, reason: { params: { why: 'noHelp' } } });
  });
});

describe('what the skilling table says of an inventory of the wiki', () => {
  const abyss = () => skillingActivity('Abyss/Strategies');
  const guardians = () => skillingActivity('Guardians of the Rift/Strategies');
  const POUCHES = ['Small pouch', 'Medium pouch', 'Large pouch', 'Giant pouch'];
  const times = (cells, name) => cells.filter((cell) => cell === name).length;
  const missing = (result) => result.inventories[0].notFound.map((entry) => entry.ref.wikiName);
  const reasonOf = (result, name) => said(result.inventories[0].cells.find((cell) => cell?.ref.wikiName === name));

  it('a Colossal pouch takes the slot of the pouches it replaces, and essence the others', () => {
    const held = ['Colossal pouch', ['Pure essence', 500], 'Rune pickaxe'];
    const result = below(abyss(), holding(held, { ...HIGH, runecraft: 90 }));
    const wiki = packed(below(abyss(), holding(held, { ...HIGH, runecraft: 90 }), { mode: 'recommended' }));

    expect([times(packed(result), 'Colossal pouch'), POUCHES.filter((pouch) => packed(result).includes(pouch) || missing(result).includes(pouch))]).toEqual([1, []]);
    expect(times(packed(result), 'Pure essence')).toBe(times(wiki, 'Pure essence') + 3);
    expect(reasonOf(result, 'Colossal pouch')).toBe('The wiki lists it for Runecraft: Holds 8 more essence, and up to 40 from level 85.');
    // The wiki's list is left as it is.
    expect(POUCHES.every((pouch) => wiki.includes(pouch)) && !wiki.includes('Colossal pouch')).toBe(true);
    // One the account is below the level of replaces nothing.
    const low = packed(below(abyss(), holding(['Colossal pouch', 'Small pouch', ['Pure essence', 500]], { ...HIGH, runecraft: 10 })));
    expect([times(low, 'Colossal pouch'), times(low, 'Small pouch')]).toEqual([0, 1]);
  });

  it('a pouch above the level is not packed, and nothing is said of it', () => {
    const held = [...POUCHES, ['Pure essence', 500], 'Rune pickaxe'];
    const result = below(guardians(), holding(held, { ...HIGH, runecraft: 30 }));
    expect(POUCHES.filter((pouch) => packed(result).includes(pouch))).toEqual(['Small pouch', 'Medium pouch']);
    expect(missing(result).filter((name) => POUCHES.includes(name))).toEqual([]);
    expect(POUCHES.filter((pouch) => packed(below(guardians(), holding(held, { ...HIGH, runecraft: 75 }))).includes(pouch))).toEqual(POUCHES);
    // A level that is not known keeps nothing out.
    expect(POUCHES.filter((pouch) => packed(below(guardians(), holding(held))).includes(pouch))).toEqual(POUCHES);
    const essence = (level) => times(packed(below(abyss(), holding(held, { ...HIGH, runecraft: level }))), 'Pure essence');
    expect(essence(30)).toBe(essence(75) + 2);
  });

  it('what the inventories of the page leave out is packed in a free slot, where it is held and not worn', () => {
    const golems = (held) => setup(skillingActivity('Golem crafting'), holding(['Chisel', 'Rune pickaxe', ...held], { ...HIGH, crafting: 99 }));
    const hammer = golems(['Hammer']);
    expect(packed(hammer)).toContain('Hammer');
    expect(reasonOf(hammer, 'Hammer')).toBe('The wiki lists it for Golem crafting: Starts each golem, with a chisel and four sunstones.');
    expect(packed(golems([])).filter((name) => /hammer/i.test(name))).toEqual([]);
    const off = golems(['Hammer', 'Imcando hammer (off-hand)']);
    expect([worn(off).shield, packed(off).filter((name) => /hammer/i.test(name))]).toEqual(['Imcando hammer (off-hand)', []]);

    const wintertodt = (held) => setup(skillingActivity('Wintertodt/Strategies'), holding(['Dragon axe', 'Knife', 'Hammer', ...held], HIGH));
    const lit = wintertodt(['Tinderbox']);
    expect(packed(lit)).toEqual(['Hammer', 'Fletching knife', 'Tinderbox']);
    expect(reasonOf(lit, 'Tinderbox')).toBe('The wiki lists it for Wintertodt: Lights the braziers.');
    const torch = wintertodt(['Tinderbox', 'Bruma torch (off-hand)']);
    expect([worn(torch).shield, packed(torch)]).toEqual(['Bruma torch (off-hand)', ['Hammer', 'Fletching knife']]);
    // The wiki's list is left as it is.
    expect(packed(setup(skillingActivity('Wintertodt/Strategies'), holding(['Tinderbox'], HIGH), { mode: 'recommended' }))).not.toContain('Tinderbox');
  });

  it('the check knows each of the three', () => {
    const drop = (name) => (cells) => cells.forEach((cell, i) => {
      if (cell?.ref.wikiName === name) cells[i] = null;
    });
    const at = (activity, held, skills, change) => (activity.variants[0].inventories.length > 0 ? doctored(activity, holding(held, { ...HIGH, ...skills }), change)
      : below(activity, holding(held, { ...HIGH, ...skills }), { change })).join('\n');
    expect(at(skillingActivity('Golem crafting'), ['Hammer', 'Chisel', 'Rune pickaxe'], { crafting: 99 }, drop('Hammer'))).toMatch(/K4: Hammer is left out/);
    expect(at(skillingActivity('Wintertodt/Strategies'), ['Tinderbox', 'Dragon axe'], {}, drop('Tinderbox'))).toMatch(/K4: Tinderbox is left out/);
    expect(at(abyss(), ['Colossal pouch', ['Pure essence', 500]], { runecraft: 90 }, drop('Colossal pouch'))).toMatch(/K4: Colossal pouch is left out/);
    const giant = (cells) => {
      const small = cells.find((cell) => cell?.ref.wikiName === 'Small pouch');
      Object.assign(small, { ref: { ...small.ref, wikiName: 'Giant pouch', id: idOf('Giant pouch') } });
    };
    expect(at(guardians(), [...POUCHES, 'Rune pickaxe'], { runecraft: 30 }, giant)).toMatch(/K2: Giant pouch is packed, and the account cannot use it/);
  });
});

describe('a tool that goes from one hand to the other', () => {
  const swapped = (slot) => slot.warnings.map((each) => reasonSentence(each));
  const hammers = (result) => packed(result).filter((name) => /hammer|saw/i.test(name));

  it('is worn in the hand the skill has for it, and says that it has to be swapped', () => {
    const golems = setup(skillingActivity('Golem crafting'), holding(['Imcando hammer', 'Chisel', 'Rune pickaxe'], { ...HIGH, crafting: 99 }));
    expect([worn(golems), hammers(golems)]).toEqual([{ weapon: 'Rune pickaxe', shield: 'Imcando hammer (off-hand)' }, []]);
    expect(swapped(golems.slots.shield)).toEqual(['Use "Swap" on your Imcando hammer to turn it into the Imcando hammer (off-hand).']);

    const building = (held) => setup(generalActivity('construction'), holding(held, HIGH));
    for (const held of [["Amy's saw", 'Imcando hammer'], ["Amy's saw", 'Imcando hammer (off-hand)'], ["Amy's saw (off-hand)", 'Imcando hammer (off-hand)']]) {
      const result = building(held);
      expect([worn(result), hammers(result)], held.join()).toEqual([{ weapon: 'Imcando hammer', shield: "Amy's saw (off-hand)" }, []]);
      expect([swapped(result.slots.weapon).length, swapped(result.slots.shield).length]).toEqual([held[1] === 'Imcando hammer' ? 0 : 1, held[0] === "Amy's saw" ? 1 : 0]);
    }
    // One that is not worn is packed as the one that is held.
    expect(hammers(setup(generalActivity('crafting'), holding(['Imcando hammer (off-hand)'], HIGH)))).toEqual([]);
    const torch = setup(skillingActivity('Wintertodt/Strategies'), holding(['Dragon axe', 'Bruma torch', 'Tinderbox'], HIGH));
    expect([worn(torch), packed(torch).includes('Tinderbox')]).toEqual([{ weapon: 'Dragon axe', shield: 'Bruma torch (off-hand)' }, false]);
  });

  it('one copy is in one hand', () => {
    const wintertodt = (held) => worn(setup(skillingActivity('Wintertodt/Strategies'), holding(held, HIGH)));
    expect(wintertodt(['Bruma torch'])).toEqual({ weapon: 'Bruma torch' });
    expect(wintertodt(['Bruma torch', 'Bruma torch (off-hand)'])).toEqual({ weapon: 'Bruma torch', shield: 'Bruma torch (off-hand)' });
    const problems = doctored(skillingActivity('Wintertodt/Strategies'), holding(['Bruma torch'], HIGH), (_, { slots }) => {
      const id = idOf('Bruma torch (off-hand)');
      Object.assign(slots.shield, { pick: { ...slots.weapon.pick, ownedId: id, itemId: id, name: 'Bruma torch (off-hand)' }, reason: slots.weapon.reason });
    });
    expect(problems.join('\n')).toMatch(/K5: Bruma torch \(off-hand\) is worn in both hands, and one is held/);
  });

  it('is packed in neither form where one of them is marked', () => {
    const saws = ["Amy's saw", "Amy's saw (off-hand)"];
    for (const marked of saws) {
      const result = setup(generalActivity('construction'), holding(saws, HIGH, { manual: { unusable: [idOf(marked)] } }));
      expect([worn(result), packed(result)], marked).toEqual([{}, []]);
    }
  });

  it('is marked in both forms, and a boss that is fought has the one that is held', () => {
    const account = holding(['Bruma torch', 'Dragon axe'], HIGH, { manual: { unusable: [idOf('Bruma torch')] } });
    expect(worn(setup(skillingActivity('Wintertodt/Strategies'), account))).toEqual({ weapon: 'Dragon axe' });
    const ctx = contextFor(holding(['Bruma torch'], HIGH));
    expect(ctx.ownership.qty(idOf('Bruma torch (off-hand)'))).toBe(0);
  });
});

describe('the warm items of the Wintertodt', () => {
  const GRACEFUL = ['Graceful hood', 'Graceful top', 'Graceful legs', 'Graceful gloves', 'Graceful boots', 'Graceful cape'];
  const PYROMANCER = ['Pyromancer hood', 'Pyromancer garb', 'Pyromancer robe', 'Pyromancer boots'];
  const wintertodt = (held) => setup(skillingActivity('Wintertodt/Strategies'), holding(['Dragon axe', 'Tinderbox', ...held], HIGH));

  it('four are worn: the gloves and the hood of Graceful give way first', () => {
    const { slots } = wintertodt([...GRACEFUL, 'Santa hat', 'Warm gloves', 'Fire cape', 'Bruma torch (off-hand)', 'Yak-hide armour (legs)']);
    expect(worn({ slots })).toEqual({
      weapon: 'Dragon axe', shield: 'Bruma torch (off-hand)', head: 'Santa hat', hands: 'Warm gloves', cape: 'Fire cape', body: 'Graceful top', legs: 'Graceful legs', feet: 'Graceful boots',
    });
    expect(said(slots.hands)).toBe('The wiki says to wear 4 warm items here. This one takes the place of the Graceful gloves.');
    expect(slots.hands.reason.sourceUrl).toBe('https://oldschool.runescape.wiki/w/Wintertodt/Strategies');
    expect(slots.hands.pick.wikiRow).toBe(2);
  });

  it('pieces of the Pyromancer outfit are preferred to Graceful, and what is warm already stays', () => {
    const { slots } = wintertodt([...GRACEFUL, ...PYROMANCER, 'Warm gloves']);
    expect(worn({ slots })).toEqual({
      weapon: 'Dragon axe', head: 'Pyromancer hood', body: 'Pyromancer garb', legs: 'Pyromancer robe', feet: 'Pyromancer boots', hands: 'Graceful gloves', cape: 'Graceful cape',
    });
    expect(said(slots.head)).toBe('The wiki says to wear 4 warm items here, and prefers the Pyromancer outfit. This one takes the place of the Graceful hood.');
    // An Infernal axe in hand is one of the four.
    expect(worn(wintertodt([...GRACEFUL, 'Infernal axe', 'Warm gloves', 'Santa hat', 'Bruma torch (off-hand)', 'Fire cape']))).toMatchObject({ weapon: 'Infernal axe', hands: 'Warm gloves', head: 'Santa hat', cape: 'Graceful cape' });
  });

  it('a Slayer helmet is warm without a task', () => {
    const { slots } = wintertodt([...GRACEFUL, 'Slayer helmet (i)', 'Warm gloves']);
    expect(worn({ slots })).toMatchObject({ head: 'Slayer helmet (i)', hands: 'Warm gloves' });
    expect(worn(wintertodt(['Slayer helmet (i)']))).toEqual({ weapon: 'Dragon axe', head: 'Slayer helmet (i)' });
  });

  it('wears what is held where that is fewer, and Graceful alone as it was', () => {
    expect(worn(wintertodt([...GRACEFUL, 'Warm gloves']))).toMatchObject({ hands: 'Warm gloves', head: 'Graceful hood', cape: 'Graceful cape' });
    expect(worn(wintertodt(GRACEFUL))).toMatchObject({ hands: 'Graceful gloves', head: 'Graceful hood' });
    const marked = wintertodt([...GRACEFUL, 'Santa hat']).slots.head.pick.ownedId;
    const account = holding(['Dragon axe', ...GRACEFUL, 'Santa hat'], HIGH, { manual: { unusable: [marked] } });
    expect(worn(setup(skillingActivity('Wintertodt/Strategies'), account)).head).toBe('Graceful hood');
  });

  it('none is worn below the level its outfit asks', () => {
    const at = (woodcutting) => setup(skillingActivity('Wintertodt/Strategies'), holding([...GRACEFUL, 'Lumberjack hat', 'Rune axe'], { ...HIGH, woodcutting }));
    expect(worn(at(30)).head).toBe('Graceful hood');
    expect(worn(at(44)).head).toBe('Lumberjack hat');
  });

  it('a two-handed axe the table does not name is carried where the table has something for the other hand', () => {
    const at = (held, more = {}) => setup(skillingActivity('Wintertodt/Strategies'), holding(held, HIGH, more));
    const { slots, ...rest } = at(['Rune felling axe', 'Bruma torch (off-hand)']);
    expect(worn({ slots })).toEqual({ shield: 'Bruma torch (off-hand)' });
    expect(said(slots.weapon)).toBe('Empty: the Rune felling axe takes both hands and the Bruma torch (off-hand) is worn, so it is carried.');
    expect(slots.weapon.tool.reason).toEqual(reason('TOOL_CARRY', { shield: 'Bruma torch (off-hand)' }));
    const cell = rest.inventories[0].cells.find((each) => each?.ref.wikiName === 'Rune felling axe');
    expect(cell).toMatchObject({ held: 1, reason: reason('TOOL_CARRY', { shield: 'Bruma torch (off-hand)' }) });
    // A torch held for the other hand is the same one; a second fills the weapon slot.
    expect(worn(at(['Rune felling axe', 'Bruma torch']))).toEqual({ shield: 'Bruma torch (off-hand)' });
    expect(worn(at(['Rune felling axe', ['Bruma torch', 2]]))).toEqual({ weapon: 'Bruma torch', shield: 'Bruma torch (off-hand)' });
    // Nothing for the other hand, or nothing that may be worn there: the axe is in hand.
    expect(worn(at(['Rune felling axe']))).toEqual({ weapon: 'Rune felling axe' });
    expect(worn(at(['Rune felling axe', 'Bruma torch'], { manual: { unusable: [idOf('Bruma torch')] } }))).toEqual({ weapon: 'Rune felling axe' });
    expect(worn(at(['Rune felling axe', 'Rune axe', 'Bruma torch (off-hand)']))).toEqual({ weapon: 'Rune axe', shield: 'Bruma torch (off-hand)' });
    // A table that names the axe has its own mind.
    expect(worn(setup(placeOf({ twoHanded: ['Rune felling axe'], shield: ['Bruma torch (off-hand)'] }, 'skilling:forestry'), holding(['Rune felling axe', 'Bruma torch (off-hand)'], HIGH))).weapon).toBe('Rune felling axe');
  });

  it('the check counts them', () => {
    const problems = doctored(skillingActivity('Wintertodt/Strategies'), holding(['Dragon axe', ...GRACEFUL, 'Warm gloves'], HIGH), (_, { slots }) => {
      const id = idOf('Graceful gloves');
      Object.assign(slots.hands.pick, { ownedId: id, itemId: id, name: 'Graceful gloves' });
    });
    expect(problems.join('\n')).toMatch(/K3: 0 warm items are worn of the 4 the wiki asks for, and the bank holds Warm gloves/);
  });
});

describe('the Max cape, the light pieces and the rations', () => {
  it('a Max cape does the work of the skill capes the wiki lists it beside, and saves run energy where a skill moves', () => {
    const cape = (skill, held) => setup(generalActivity(skill), holding(held, HIGH)).slots.cape;
    const sixth = ['Graceful hood', 'Graceful top', 'Graceful legs', 'Graceful gloves', 'Graceful boots', 'Max cape'];

    expect(said(cape('mining', ['Max cape']))).toBe('The wiki lists it for Mining: Has a 5% chance of an extra ore, on ore up to adamantite.');
    expect(said(cape('runecraft', ['Max cape']))).toBe('The wiki lists it for Runecraft: Keeps essence pouches from wearing out.');
    expect(said(cape('smithing', ['Max cape']))).toBe('The wiki lists it for Smithing: Works as goldsmith gauntlets.');
    expect(cape('agility', sixth)).toMatchObject({ pick: { name: 'Max cape' }, reason: { code: 'SKILL_WEIGHT' } });
    expect(cape('agility', [...sixth, 'Graceful cape'])).toMatchObject({ pick: { name: 'Graceful cape' } });
    // The wiki says nothing of it for a skill that is not trained on the move.
    expect(cape('cooking', ['Max cape']).pick).toBeNull();
  });

  it('what weighs less than nothing is worn behind Graceful', () => {
    const light = ['Boots of lightness', 'Penance gloves', 'Spottier cape'];
    expect(worn(setup(generalActivity('agility'), holding(light, HIGH)))).toEqual({ cape: 'Spottier cape', hands: 'Penance gloves', feet: 'Boots of lightness' });
    expect(worn(setup(generalActivity('thieving'), holding([...light, 'Graceful boots', 'Rogue gloves'], HIGH)))).toEqual({ cape: 'Spottier cape', hands: 'Rogue gloves', feet: 'Graceful boots' });
    expect(worn(setup(generalActivity('crafting'), holding(light, HIGH)))).toEqual({});
  });

  it('a felling axe is the axe where the bank holds the rations it is fed with, and they are packed', () => {
    const at = (activity, held) => setup(activity, holding(held, HIGH));
    const forestry = skillingActivity('Forestry/Strategies');
    const axes = ['Rune felling axe', 'Rune axe'];

    const fed = at(forestry, [...axes, ["Forester's ration", 100]]);
    expect([worn(fed).weapon, packed(fed)]).toEqual(['Rune felling axe', ["Forester's ration"]]);
    const plain = at(forestry, axes);
    expect([worn(plain).weapon, packed(plain)]).toEqual(['Rune axe', []]);
    // Any of one row of the wiki's is as good as the others; a better row is still better.
    expect(worn(at(forestry, ['Dragon felling axe', 'Crystal axe', ["Forester's ration", 100]])).weapon).toBe('Dragon felling axe');
    expect(worn(at(forestry, ['Rune felling axe', 'Dragon axe', ["Forester's ration", 100]])).weapon).toBe('Dragon axe');
    const general = at(generalActivity('woodcutting'), [...axes, ["Forester's ration", 100]]);
    expect([worn(general).weapon, packed(general)]).toEqual(['Rune felling axe', ["Forester's ration"]]);
    expect(worn(at(generalActivity('woodcutting'), axes)).weapon).toBe('Rune axe');
    // Where the rations are not packed the axe is not fed.
    expect(worn(at(skillingActivity('Sulliuscep/Strategies'), [...axes, ["Forester's ration", 100]])).weapon).toBe('Rune axe');
  });

  it('a Forestry basket is worn where the wiki names the kit', () => {
    const basket = setup(skillingActivity('Forestry/Strategies'), holding(['Forestry basket', 'Woodcutting cape', 'Rune axe'], HIGH));
    expect([worn(basket).cape, packed(basket)]).toEqual(['Forestry basket', []]);
  });
});

describe('the tools of Fishing, Hunter and Farming that are no harpoon', () => {
  it('are shown where the bank holds them', () => {
    const fishing = setup(generalActivity('fishing'), holding(['Small fishing net', 'Fly fishing rod', ['Feather', 900], 'Fishing rod', ['Fishing bait', 300], 'Harpoon'], { fishing: 20 }));
    expect(packed(fishing)).toEqual(['Fly fishing rod', 'Feather', 'Small fishing net']);

    const hunter = setup(generalActivity('hunter'), holding([['Box trap', 20], ['Bird snare', 20], 'Butterfly net', 'Magic butterfly net', 'Noose wand'], { hunter: 99 }));
    expect(worn(hunter)).toEqual({ weapon: 'Magic butterfly net' });
    expect(said(hunter.slots.weapon)).toBe('The wiki lists it for Hunter: Catches butterflies and moths.');
    expect(packed(hunter)).toEqual(Array(5).fill('Box trap'));
    expect(hunter.inventories[0].cells[4]).toMatchObject({ status: 'owned', held: 1 });
    expect(worn(setup(generalActivity('hunter'), holding(['Butterfly net', 'Noose wand'], { hunter: 9 })))).toEqual({ weapon: 'Noose wand' });

    const farming = setup(generalActivity('farming'), holding(['Spade', ['Ultracompost', 300], "Gricoller's can"], HIGH));
    expect(packed(farming)).toEqual(['Spade', 'Ultracompost', "Gricoller's can"]);
  });

  it('a place packs a trap for each the level lays in the Wilderness, and dynamite in every free slot', () => {
    const chins = (level) => packed(setup(skillingActivity('Hunter training'), holding([['Box trap', 30]], { hunter: level }))).length;
    expect([chins(73), chins(80)]).toEqual([5, 6]);
    const mine = setup(skillingActivity('Blast mine/Strategies'), holding(['Dragon pickaxe', 'Chisel', 'Tinderbox', ['Dynamite', 900]], HIGH));
    expect(mine.inventories[0].cells.filter((cell) => cell?.ref.wikiName === 'Dynamite')).toHaveLength(26);
  });

  it('the Hallowed Sepulchre is grappled with any crossbow, which is packed where it is not the one the table wields', () => {
    const at = (held) => setup(skillingActivity('Hallowed Sepulchre/Strategies'), holding(held, HIGH));
    const any = at(['Rune crossbow', 'Mith grapple']);
    expect([worn(any), any.inventories[0].cells.filter((cell) => cell?.held > 0).map((cell) => [cell.ref.wikiName, reasonSentence(cell.reason)])]).toEqual([{}, [
      ['Rune crossbow', 'The wiki lists it for Hallowed Sepulchre: Fires the grapple.'],
      ['Mith grapple', 'The wiki lists it for Hallowed Sepulchre: Shot with a crossbow.'],
    ]]);
    const own = at(['Rune crossbow', 'Dorgeshuun crossbow', 'Hallowed grapple']);
    expect(at(['Dorgeshuun crossbow', 9418]).slots.ammo.pick).toBeNull();
    expect(own.slots.ammo).toMatchObject({ reason: reason('AMMO_FOR_WEAPON', { weapon: 'Dorgeshuun crossbow', row: 1, of: 2 }), warnings: [] });
    expect([worn(own), own.inventories[0].cells.filter((cell) => cell?.held > 0)]).toEqual([{ weapon: 'Dorgeshuun crossbow', ammo: 'Hallowed grapple' }, []]);
  });

  it('the check knows how many are used, and what is packed for another item', () => {
    const traps = holding([['Box trap', 30]], { hunter: 60 });
    const blank = (from) => (cells) => cells.forEach((_, i) => { if (i >= from) cells[i] = null; });
    expect(doctored(generalActivity('hunter'), traps, () => {})).toEqual([]);
    expect(doctored(generalActivity('hunter'), traps, blank(2)).filter((problem) => problem.includes('K4'))).toEqual(['inventory 1, slot 1: K4: 2 of Box trap are packed, and the bank holds more']);
  });
});

describe('a place that is no boss', () => {
  const codes = (reasons) => reasons.map((entry) => entry.code);

  it('packs what the wiki says to bring where the page has no inventory, and says so', () => {
    const mine = setup(skillingActivity('Blast mine/Strategies'), holding(['Dragon pickaxe', 'Chisel', 'Tinderbox', 'Stamina potion(2)', 'Dynamite'], HIGH));
    expect(mine.inventories[0].cells.slice(0, 5).map((cell) => cell?.ref.wikiName ?? null)).toEqual(['Chisel', 'Tinderbox', 'Dynamite', 'Stamina potion(2)', null]);
    // What a chisel is for there, and not what it is for in Crafting.
    expect(reasonSentence(mine.inventories[0].cells[0].reason)).toBe('The wiki lists it for Blast mine: Excavates the rock for the dynamite.');
    expect(mine.notes).toContainEqual(reason('SKILL_PACK', { place: 'Blast mine' }));
    expect(codes(mine.notes)).not.toContain('INV_FREE');
    // Gear for a fight, and still no list of food and potions beside it.
    const chins = setup(skillingActivity('Hunter training'), holding(['Box trap'], HIGH));
    expect([chins.checklist, chins.inventories[0].cells[0].ref.wikiName]).toEqual([null, 'Box trap']);
    const boat = setup(skillingActivity('Boat combat'), holding(['Iron cannonball', 'Steel cannonball', 'Oak repair kit'], HIGH));
    expect(codes(boat.notes)).toContain('SKILL_PACK');
    // Nothing of it is held: then nothing is said of what GearScape packs, and what the wiki says to bring
    // is counted as not found, as what a boss packs is.
    const empty = setup(skillingActivity('Boat combat'), holding(['Archers ring'], HIGH));
    expect(empty.inventories[0].cells.every((cell) => cell === null)).toBe(true);
    expect(empty.inventories[0].notFound.map(({ ref, need }) => [ref.wikiName, need])).toEqual([['Dragon cannonball', 1], ['Rosewood repair kit', 1]]);
    expect(codes(empty.notes)).not.toContain('SKILL_PACK');
    expect(codes(setup(skillingActivity('Boat combat'), holding(['Archers ring'], HIGH), { mode: 'recommended' }).notes)).toContain('SKILL_PACK');
    expect(boat.inventories[0].cells.slice(0, 3).map((cell) => cell?.ref.wikiName ?? null)).toEqual(['Steel cannonball', 'Oak repair kit', null]);
    expect(codes(setup(skillingActivity('Shooting Stars'), holding('skiller')).notes)).not.toContain('SKILL_PACK');
  });

  it('lists what the wiki says to bring and the bank lacks, past the 28, with what it costs', () => {
    const at = (page, held, skills = HIGH, more = {}) => setup(skillingActivity(page), holding(held, skills, more)).inventories[0];
    const missing = (inventory) => inventory.notFound.map(({ ref, need }) => [ref.wikiName, need]);
    const mine = at('Blast mine/Strategies', ['Dragon pickaxe', 'Tinderbox', 'Stamina potion(2)']);

    expect(mine.cells.filter((cell) => cell !== null).map((cell) => cell.ref.wikiName)).toEqual(['Tinderbox', 'Stamina potion(2)']);
    expect(mine.overflow.map((cell) => [cell.ref.wikiName, cell.status])).toEqual([['Chisel', 'missing'], ['Dynamite', 'missing']]);
    // A Chisel, which can be bought, and no Jeweller's chisel.
    expect(missing(mine)).toEqual([['Chisel', 1], ['Dynamite', 1]]);
    expect(mine.notFound[0].price).toBeGreaterThan(0);
    // As many traps as the level lays.
    expect(missing(at('Hunter training', ['Antidote++(4)'], { ...HIGH, hunter: 45 }))).toEqual([['Box trap', 4], ['Amulet of glory(6)', 1]]);
    // The necklace that is worn does no teleport.
    expect(missing(at('Hunter training', ['Phoenix necklace', 'Dragonfire shield', 'Antidote++(4)', ['Box trap', 9]]))).toEqual([['Amulet of glory(6)', 1]]);
    // One that is marked was found, and is no more than not packed; so is an empty one.
    const marked = at('Blast mine/Strategies', ['Chisel', 'Tinderbox', 'Dynamite', 'Stamina potion(4)'], HIGH, { manual: { unusable: [idOf('Dynamite')] } });
    expect([missing(marked), marked.overflow, marked.cells.filter((cell) => cell?.ref.wikiName === 'Dynamite')]).toEqual([[], [], []]);
    expect(missing(at('Sandstone rocks', ['Waterskin(0)', 'Stamina potion(4)']))).toEqual([]);
    expect(missing(at('Sandstone rocks', ['Stamina potion(4)']))).toEqual([['Waterskin(4)', 1]]);
  });

  it('packs what turns venom into poison where nothing cures it, and says so', () => {
    const { inventories: [inventory] } = setup(skillingActivity('Hunter training'), holding([['Box trap', 9], 'Royal seed pod', 'Superantipoison(4)'], HIGH));
    const cell = inventory.cells.find((each) => each?.ref.wikiName === 'Anti-venom+(4)');

    expect(cell).toMatchObject({ status: 'substitute', held: 1, chosen: { wikiName: 'Superantipoison' }, warning: { code: 'INV_VENOM_TO_POISON' } });
    expect([inventory.overflow, inventory.notFound]).toEqual([[], []]);
    // One the user marked is found all the same: its cell holds neither it nor what is less good.
    const account = holding([['Box trap', 9], 'Royal seed pod', 'Anti-venom+(2)', 'Superantipoison(4)'], HIGH);
    const marked = { ...account, manual: { ...account.manual, unusable: [idOf('Anti-venom+(2)')] } };
    expect(setup(skillingActivity('Hunter training'), marked).inventories[0].cells.filter((each) => /venom/i.test(each?.ref.wikiName ?? ''))).toEqual([]);
  });

  it('in the Wilderness speaks of the place and not of a boss', () => {
    const notesAt = (page, zone) => {
      const activity = skillingActivity(page);
      const ctx = contextFor(holding('mid', HIGH));
      const call = { ...callFor(activity, activity.variants[0]), risk: { zone, kept: 3, limit: 100_000, on: true } };
      const result = buildSetup(ctx, call, 'bank');
      expect(checkSetup(result, ctx, call)).toEqual([]);
      return result.notes;
    };

    const altar = notesAt('Pay-to-play Prayer training', 'in');
    expect(altar).toContainEqual(reason('WILDERNESS_BOSS', { zone: 'in', minLevel: 38, maxLevel: 38, place: true }, 'https://oldschool.runescape.wiki/w/Pay-to-play_Prayer_training'));
    expect(altar).toContainEqual(reason('RISK_PVM_DEATH', { zone: 'in', place: true }));
    const abyss = notesAt('Abyss/Strategies', 'approach');
    expect(codes(abyss)).toContain('WILDERNESS_BOSS');
    expect(codes(abyss)).not.toContain('RISK_PVM_DEATH');
    expect(abyss.map((note) => reasonSentence(note)).join(' ')).not.toMatch(/\bboss\b/);
  });

  it('fills the slots its list leaves open by what the wiki dresses for there, and not by what hits hardest', () => {
    const at = (page, held, options) => {
      const activity = skillingActivity(page);
      return setup(activity, holding(held), options).slots;
    };
    const fill = (metric, value) => reason('FILL_STAT', { basis: 'slotStat', metric, value });

    // Bones at the altar of the Chaos Temple: magic defence, as the tables of the page say.
    const altar = at('Pay-to-play Prayer training', ['Dragon defender', 'Unholy book', 'Berserker ring', "Explorer's ring 2", 'Toxic blowpipe', 'Abyssal whip', "Ahrim's staff"]);
    expect(altar.shield).toMatchObject({ pick: { name: 'Unholy book' }, reason: fill('prayer bonus', 5) });
    expect(altar.weapon).toMatchObject({ pick: { name: "Ahrim's staff" }, reason: { code: 'FILL_STAT', params: { metric: 'magic defence bonus' } } });
    // The chests of the Rogues' Castle: prayer points, for Protect from Melee.
    const chests = at("Chest (Rogues' Castle)/Strategies", ['Toxic blowpipe', 'Dragon mace', "Karil's leathertop", 'Proselyte hauberk']);
    expect(chests.weapon).toMatchObject({ pick: { name: 'Dragon mace' }, reason: fill('prayer bonus', 5) });
    expect(chests.body.pick.name).toBe('Proselyte hauberk');
    // The cannon of a boat uses the Ranged of everything but the hands that hold a weapon and a shield.
    const cannon = at('Boat combat', ['Toxic blowpipe', 'Rune mace', 'Archers ring', 'Berserker ring', 'Unholy book']);
    expect(cannon.weapon).toMatchObject({ pick: { name: 'Rune mace' }, reason: fill('prayer bonus', 4) });
    expect(cannon.shield).toMatchObject({ pick: { name: 'Unholy book' }, reason: fill('prayer bonus', 5) });
    expect(cannon.ring).toMatchObject({ pick: { name: 'Archers ring' } });
    // Nothing that helps there: the slot stays empty, whatever hits hard.
    // So does that of a weapon which gives a little defence and no prayer points: nothing is fought with it.
    expect(at("Chest (Rogues' Castle)/Strategies", ['Toxic blowpipe', 'Trident of the Seas (full)', 'Rune pickaxe']).weapon).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'nothingUseful' }) });
  });

  it('says the limit a weapon was picked under where nothing is kept', () => {
    const activity = skillingActivity('Pay-to-play Prayer training');
    const ctx = contextFor(holding(["Ahrim's staff", 'Air battlestaff']));
    const call = { ...callFor(activity, activity.variants[0]), risk: { zone: 'in', kept: 0, limit: 10_000, on: true } };
    const result = buildSetup(ctx, call, 'bank');
    expect(result.slots.weapon).toMatchObject({ pick: { name: 'Air battlestaff' }, reason: reason('FILL_STAT', { basis: 'slotStat', metric: 'magic defence bonus', value: 12, limit: 10_000 }) });
    expect(checkSetup(result, ctx, call)).toEqual([]);
  });

  it('names a marked item once, whichever of its colours are held', () => {
    // The hoods of Varlamore, of Kourend and of the Hallowed Sepulchre are all a Graceful hood by name.
    const hoods = [30047, 13668, 24745];
    expect(hoods.map((id) => index().nameOf(id))).toEqual(Array(3).fill('Graceful hood'));
    for (const held of [hoods.slice(0, 1), hoods]) {
      const account = accountWith({ bank: [...held, idOf('Lumberjack hat')].map((id) => ({ id, qty: 1 })), skills: levels({ ...HIGH, woodcutting: 5 }), manual: { unusable: held } });
      for (const activity of [skillingActivity('Forestry/Strategies'), generalActivity('woodcutting')]) {
        const { head } = setup(activity, account).slots;
        expect([head.pick, head.reason], activity.id).toEqual([null, reason('KEEP_EMPTY', { why: 'marked', weapon: 'Graceful hood' })]);
        expect(head.skipped.filter((skip) => skip.reason.code === 'SKIP_MARKED_UNUSABLE'), activity.id).toHaveLength(1);
        expect(head.skipped.map((skip) => reasonSentence(skip.reason)), activity.id).toContain('Lumberjack hat: needs 44 Woodcutting. You have 5.');
      }
    }
  });

  it('names what the bank holds before what it has not', () => {
    const account = { ...holding(['Mining gloves', 'Graceful gloves'], { ...HIGH, mining: 4 }), manual: { unusable: [idOf('Graceful gloves')] } };
    const { hands } = setup(generalActivity('mining'), account).slots;
    expect(hands.pick).toBeNull();
    expect(hands.skipped.map((skip) => reasonSentence(skip.reason))).toEqual(expect.arrayContaining([
      'Graceful gloves: you marked it as something you cannot use.', expect.stringMatching(/^Mining gloves: needs \d+ Mining\. You have 4\.$/),
    ]));
  });

  it('an empty slot under the limit says what keeps it empty', () => {
    const at = (page, held, limit) => {
      const activity = skillingActivity(page);
      const ctx = contextFor(holding(held, HIGH));
      const call = { ...callFor(activity, activity.variants[0]), risk: { zone: activity.wilderness.zone, kept: 0, limit, on: true } };
      const result = buildSetup(ctx, call, 'bank');
      expect(checkSetup(result, ctx, call)).toEqual([]);
      return result.slots;
    };

    // Nothing is held for the skill, or what is held may not be lost.
    expect(at('Abyss/Strategies', ['Rune pickaxe'], 1000).neck.reason).toEqual(reason('KEEP_EMPTY', { why: 'noHelpHere' }));
    expect(at('Abyss/Strategies', ['Rune pickaxe', 'Amulet of glory'], 1000).neck).toMatchObject({ pick: null, reason: reason('KEEP_EMPTY', { why: 'riskLimit', limit: 1000 }), skipped: [{ reason: { code: 'SKIP_RISK_LIMIT' } }] });
    // A skill trained in the gear of a fight is in the words of a fight.
    expect(at('Pay-to-play Prayer training', ['Graceful hood'], 1000).feet.reason).toEqual(reason('KEEP_EMPTY', { why: 'nothingUseful' }));
  });

  it('other goods stand in for the wiki\'s in the bank form alone', () => {
    const altar = skillingActivity('Pay-to-play Prayer training');
    const bones = (mode) => setup(altar, accountWith({ bank: [{ id: idOf('Dragon bones'), qty: 500 }] }), { label: 'High Magic defence', mode }).inventories[0].cells.find((cell) => cell?.ref.wikiName === 'Superior dragon bones');

    expect(bones('bank')).toMatchObject({ status: 'substitute', reason: { code: 'SKILL_GOODS' } });
    expect(bones('recommended').status).toBe('missing');
  });

  it('packs food where the wiki packs something to heal with, and other bones for the bones it has not', () => {
    const altar = skillingActivity('Pay-to-play Prayer training');
    const grid = (held) => {
      const { inventories: [inventory] } = setup(altar, accountWith({ bank: held.map(([name, qty]) => ({ id: idOf(name), qty })) }), { label: 'High Magic defence' });
      return inventory.cells.filter((cell) => cell !== null);
    };
    const filled = (cells) => cells.filter((cell) => cell.held > 0).map((cell) => [cell.ref.wikiName, (cell.chosen ?? cell.heldAs ?? cell.ref).wikiName, cell.held]);

    const food = grid([['Shark', 100]]);
    expect(new Set(filled(food).map(([wiki]) => wiki))).toEqual(new Set(['Blighted manta ray', 'Saradomin brew(4)']));
    const bones = grid([['Bones', 900], ['Dragon bones', 510], ['Shark', 100]]).filter((cell) => cell.ref.wikiName === 'Superior dragon bones');
    expect(bones[0]).toMatchObject({ status: 'substitute', held: 500, chosen: { wikiName: 'Dragon bones' }, reason: reason('SKILL_GOODS', { wikiItem: 'Superior dragon bones', chosen: 'Dragon bones', noun: 'bones' }) });
    expect(filled(bones).map(([, name]) => name)).toEqual([...Array(11).fill('Dragon bones'), ...Array(7).fill('Bones')]);
    expect(reasonSentence(bones[0].reason)).toBe('Superior dragon bones was not found in your synced bank. Of the bones found there, Dragon bones give the most experience.');
    // The wiki's own, few as they are, come before any other, and where one kind runs out the next fills the rest.
    const few = filled(grid([['Superior dragon bones', 3], ['Dragon bones', 2], ['Bones', 900]]));
    expect(few.slice(0, 5)).toEqual([
      ['Superior dragon bones', 'Superior dragon bones', 3], ['Superior dragon bones', 'Dragon bones', 1], ['Superior dragon bones', 'Dragon bones', 1],
      ['Superior dragon bones', 'Bones', 1], ['Superior dragon bones', 'Bones', 1],
    ]);
    expect(few).toHaveLength(18);
    // The blessed Dagannoth bones share the name and not the page: they are no bones of the table.
    const blessed = accountWith({ bank: [{ id: 29376, qty: 30 }, { id: idOf('Dragon bones'), qty: 5 }] });
    const ctx = contextFor(blessed);
    const call = callFor(altar, altar.variants.find((each) => each.label === 'High Magic defence'));
    const result = buildSetup(ctx, call, 'bank');
    expect(checkSetup(result, ctx, call)).toEqual([]);
    expect(filled(result.inventories[0].cells.filter((cell) => cell !== null))).toEqual([['Superior dragon bones', 'Dragon bones', 5]]);
    expect(checkSetup(buildSetup(contextFor(accountWith({ bank: [{ id: 29376, qty: 30 }] })), call, 'bank'), contextFor(accountWith({ bank: [{ id: 29376, qty: 30 }] })), call)).toEqual([]);
  });

  it('has the set tabs of a fight where its gear is for one, and none where it is not', () => {
    const tabsAt = (activity) => {
      const ctx = contextFor(holding('sets'));
      const call = callFor(activity, activity.variants[0]);
      const summaries = summariseVariants(ctx, call);
      return setTabsOf(ctx, call, summaries, createRoleBook(ctx, call));
    };

    // The tables of Hespori, as those of a place whose gear is for a fight and of one whose gear is not.
    const hespori = skillingActivity('Hespori/Strategies');
    const labels = tabsAt(hespori).map((tab) => tab.label);
    expect(labels).toEqual(['Mage · Void Knight']);
    expect(tabsAt({ ...hespori, id: 'skilling:boat-combat', kind: 'skilling' }).map((tab) => tab.label)).toEqual(labels);
    expect(tabsAt({ ...hespori, id: 'skilling:tangleroot', kind: 'skilling', skilling: true })).toEqual([]);
    for (const page of SKILLING_GOLDEN.map(skillingActivity).filter((each) => each.skilling)) expect(tabsAt(page), page.id).toEqual([]);
    for (const { skill } of tables().skilling.skills) expect(tabsAt(generalActivity(skill)), skill).toEqual([]);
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

  it('K2: no piece of an outfit below the level it is worn at', () => {
    const account = holding(['Rune axe', 'Lumberjack hat', 'Graceful hood'], { ...HIGH, woodcutting: 43 });
    expect(broken(placeOf({ head: ['Lumberjack hat'] }, 'skilling:forestry'), account, ({ slots }) => Object.assign(slots.head, { pick: pickOf('Lumberjack hat') }))).toEqual(['head: K2: Lumberjack hat is worn, and the account cannot wear it']);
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
    // The tool is lost: no hand holds it, and the inventory does not pack it.
    expect(broken(placeOf({ weapon: ['Steam battlestaff / Infernal harpoon', 'Dragon harpoon'] }, 'boss:tempoross'), holding(['Steam battlestaff', 'Dragon harpoon'], HIGH), ({ inventories }) => { inventories[0].cells[0] = null; }))
      .toContain('inventory 1, inventory: K4: Dragon harpoon is neither worn nor packed');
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
    expect(worn(setup(skillingActivity('Guardians of the Rift/Strategies'), skiller()))).toMatchObject({
      weapon: 'Rune pickaxe', head: 'Prospector helmet', body: 'Varrock armour 2', cape: 'Graceful cape', hands: 'Graceful gloves', legs: 'Graceful legs', feet: 'Graceful boots',
    });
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
    // A tool that is carried is brought under the same rule, counted, and kept before anything else.
    const risked = (names, skills, risk) => {
      const ctx = contextFor(holding(names, { ...HIGH, ...skills }));
      const call = { ...callFor(activity, activity.variants[0]), risk: { zone: 'approach', limit: 100_000, on: true, ...risk } };
      const result = buildSetup(ctx, call, 'bank');
      expect(checkSetup(result, ctx, call)).toEqual([]);
      return result;
    };
    const none = risked(['Dragon pickaxe', 'Rune pickaxe'], { attack: 30 }, { kept: 0 });
    expect(none.slots.weapon.tool.name).toBe('Rune pickaxe');
    expect(none.risk.lost).toMatchObject([{ place: 'tool', name: 'Rune pickaxe' }]);
    expect(none.risk.total).toBeGreaterThan(0);
    const kept = risked(['Dragon pickaxe', 'Rune pickaxe'], { attack: 30 }, { kept: 3 });
    expect(kept.slots.weapon.tool).toMatchObject({ name: 'Dragon pickaxe', risk: { designated: true, kept: true } });
    expect(kept.risk.keptItems).toMatchObject([{ place: 'tool', designated: true }]);
    // Where every one of them costs more than the limit, the one that costs least is carried, and said.
    const dear = risked(['Dragon pickaxe', 'Rune pickaxe'], { attack: 30 }, { kept: 0, limit: 100 });
    expect(dear.slots.weapon.tool.name).toBe('Rune pickaxe');
    expect(dear.notes.filter((note) => note.code === 'RISK_WEAPON_UNKEPT')).toMatchObject([{ params: { item: 'Rune pickaxe' } }]);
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
