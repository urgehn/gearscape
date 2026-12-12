import { describe, expect, it } from 'vitest';
import { packedGrid } from '../../../src/shared/skilling/pack.js';
import { packGrid } from '../../../src/shared/skilling/skillPage.js';
import { accountWith, contextFor, index, skillIndex, tables } from '../setup/data.js';

const idOf = (name) => index().equipmentIdsOfName(name)[0] ?? index().idsOfName(name)[0];
const ctxWith = (names, { levels = {}, unusable = [] } = {}) => contextFor(accountWith({
  bank: names.map((each) => (Array.isArray(each) ? each : [each, 1])).map(([name, qty]) => ({ id: typeof name === 'number' ? name : idOf(name), qty })),
  skills: Object.fromEntries(Object.entries(levels).map(([skill, level]) => [skill, { level, xp: 0, rank: null }])),
  manual: { unusable: unusable.map(idOf) },
}));
const gridOf = (skill) => {
  const row = tables().skilling.skills.find((each) => each.skill === skill);
  return packGrid(row.pack, tables().skilling, { label: skill, skill, moves: row.moves });
};
const packed = (skill, ctx, more = {}) => packedGrid(gridOf(skill), ctx, { activity: null, variant: null }, { bank: true, ...more }).cells;
const names = (cells) => cells.filter((cell) => cell !== null).map((cell) => cell.ref?.wikiName ?? cell.wikiName);

describe('packedGrid from the bank', () => {
  it('packs the best held item of each cell, one after the other, and leaves the rest free', () => {
    const cells = packed('mining', ctxWith(['Gem bag', 'Super energy(2)', 'Super energy(4)', 'Energy potion(4)']));

    expect(cells).toHaveLength(28);
    expect(names(cells)).toEqual(['Gem bag', 'Super energy(4)']);
    expect(cells.slice(0, 2).every((cell) => cell !== null)).toBe(true);
    expect(cells[0]).toMatchObject({ raw: 'Gem bag', kind: 'item', ref: { itemIds: [idOf('Gem bag')], exactIds: [idOf('Gem bag')] }, why: { code: 'SKILL_ITEM', params: { says: 'Keeps uncut gems out of the inventory, up to 60 of each.' } } });
    expect(cells[1].why).toEqual({ code: 'SKILL_ENERGY', params: {} });
    expect(names(packed('mining', ctxWith([])))).toEqual([]);
  });

  it('a version of an item is that item, and an empty waterskin is none', () => {
    const place = tables().skilling.places.find((row) => row.id === 'skilling:sandstone-rocks');
    const grid = packGrid(place.pack, tables().skilling, { label: place.label });
    const held = (...given) => names(packedGrid(grid, ctxWith(given), { activity: null, variant: null }, { bank: true }).cells);

    expect(held('Waterskin(0)')).toEqual([]);
    expect(held('Waterskin(0)', 'Waterskin(2)', 'Waterskin(3)')).toEqual(['Waterskin(3)']);
    const open = index().family(idOf('Coal bag')).find((id) => id !== idOf('Coal bag'));
    expect(packed('smithing', ctxWith([open]))[0].ref.itemIds).toEqual([open]);
    // An open sack is the better item all the same.
    const sack = index().family(idOf('Gem sack')).find((id) => id !== idOf('Gem sack'));
    expect(packed('mining', ctxWith([sack, 'Gem bag']))[0].ref.itemIds).toEqual([sack]);
  });

  it('asks for the level of an item, and an unknown level blocks nothing', () => {
    const pouches = ['Colossal pouch', 'Giant pouch', 'Large pouch', 'Small pouch'];

    // The colossal pouch replaces the others.
    expect(names(packed('runecraft', ctxWith(pouches, { levels: { runecraft: 80 } })))).toEqual(['Colossal pouch']);
    expect(names(packed('runecraft', ctxWith(pouches.slice(1), { levels: { runecraft: 60 } })))).toEqual(['Large pouch', 'Small pouch']);
    expect(names(packed('runecraft', ctxWith(pouches, { levels: { runecraft: 10 } })))).toEqual(['Small pouch']);
    expect(names(packed('runecraft', ctxWith(pouches)))).toEqual(['Colossal pouch']);
  });

  it('one hand tool of a job, and a Fletching knife only beside a Knife', () => {
    expect(names(packed('smithing', ctxWith(['Hammer', 'Imcando hammer'])))).toEqual(['Imcando hammer']);
    expect(names(packed('smithing', ctxWith(['Hammer', 'Imcando hammer'], { unusable: ['Imcando hammer'] })))).toEqual(['Hammer']);
    expect(names(packed('fletching', ctxWith(['Fletching knife', 'Knife', 'Chisel'])))).toEqual(['Fletching knife', 'Knife', 'Chisel']);
    expect(names(packed('fletching', ctxWith(['Fletching knife'])))).toEqual([]);
  });

  it('what the setup wears is not packed as well, and neither is what it makes needless', () => {
    const ctx = ctxWith(['Imcando hammer', 'Hammer', 'Coal bag']);
    expect(names(packed('smithing', ctx, { worn: [idOf('Imcando hammer')] }))).toEqual(['Coal bag']);
    const logs = ctxWith(['Forestry basket', 'Log basket']);
    expect(names(packed('woodcutting', logs, { worn: [idOf('Forestry basket')] }))).toEqual([]);
    expect(names(packed('woodcutting', logs))).toEqual(['Log basket']);
  });

  it('of a place, what the bank has nothing for stands past the 28: not what only helps beside another', () => {
    const place = (pack) => ({ label: 'Place', cells: packGrid(pack, tables().skilling, { label: 'Place' }) });
    const lacking = (pack, ...held) => packedGrid(place(pack).cells, ctxWith(held), { activity: null, variant: null }, { bank: true }).overflow.map((cell) => cell.wikiName);
    const forestry = tables().skilling.places.find((row) => row.id === 'skilling:forestry').pack;

    expect(lacking([{ job: 'knife' }])).toEqual(['Knife']);
    expect(lacking([{ job: 'knife' }], 'Knife')).toEqual([]);
    // The Forestry basket holds the logs: the basket it is made of is not missed as well.
    expect(lacking(forestry)).toEqual(['Forestry basket']);
    expect(lacking(forestry, 'Forestry kit')).toEqual(['Log basket']);
    expect(lacking(forestry, 'Forestry basket')).toEqual([]);
    expect(names(packedGrid(place(forestry).cells, ctxWith(['Forestry kit', 'Log basket']), { activity: null, variant: null }, { bank: true }).cells)).toEqual(['Forestry kit', 'Log basket']);
    expect(names(packedGrid(place(forestry).cells, ctxWith(['Forestry basket', 'Log basket']), { activity: null, variant: null }, { bank: true }).cells)).toEqual(['Forestry basket']);
    // A general setup names nothing as missing.
    expect(packedGrid(gridOf('smithing'), ctxWith([]), { activity: null, variant: { source: 'gearscape' } }, { bank: true }).overflow).toEqual([]);
  });

  it('one rod, with the bait it takes, and what else the level is enough for', () => {
    const fishing = (level, ...held) => names(packed('fishing', ctxWith(held, { levels: { fishing: level } })));

    expect(fishing(20, 'Small fishing net', 'Fly fishing rod', ['Feather', 900], 'Fishing rod', ['Fishing bait', 300], 'Harpoon')).toEqual(['Fly fishing rod', 'Feather', 'Small fishing net']);
    expect(fishing(99, 'Barbarian rod', ['Feather', 9000], 'Lobster pot', 'Big fishing net', 'Oily fishing rod', ['Fishing bait', 5])).toEqual(['Barbarian rod', 'Feather', 'Lobster pot', 'Big fishing net']);
    expect(fishing(19, 'Fly fishing rod', ['Feather', 900], 'Fishing rod', ['Fishing bait', 300], 'Lobster pot')).toEqual(['Fishing rod', 'Fishing bait']);
    // Bait without a rod it fits is of no use, and a worn rod is not packed as well.
    expect(fishing(50, ['Feather', 900], ['Fishing bait', 300])).toEqual([]);
    expect(names(packed('fishing', ctxWith(['Pearl fly fishing rod', ['Feather', 900], 'Fishing rod']), { worn: [idOf('Pearl fly fishing rod')] }))).toEqual(['Feather']);
  });

  it('a trap for each the level lays, as many as the bank holds, and a net trap with its rope', () => {
    const hunter = (level, ...held) => names(packed('hunter', ctxWith(held, { levels: { hunter: level } })));
    const times = (n, name) => Array(n).fill(name);

    expect(hunter(80, ['Box trap', 20], ['Bird snare', 20], ['Small fishing net', 5], ['Rope', 5])).toEqual(times(5, 'Box trap'));
    expect(hunter(59, ['Box trap', 20])).toEqual(times(3, 'Box trap'));
    expect(hunter(80, ['Box trap', 2])).toEqual(times(2, 'Box trap'));
    expect(hunter(26, ['Box trap', 20], ['Bird snare', 20])).toEqual(times(2, 'Bird snare'));
    expect(hunter(60, ['Bird snare', 20], ['Small fishing net', 4], ['Rope', 9])).toEqual([...times(4, 'Small fishing net'), ...times(4, 'Rope')]);
    expect(hunter(60, ['Bird snare', 20], ['Small fishing net', 4])).toEqual(times(4, 'Bird snare'));
    expect(hunter(28, ['Small fishing net', 4], ['Rope', 9])).toEqual([]);
    // A level that is not known lays the traps of level 1.
    expect(names(packed('hunter', ctxWith([['Box trap', 20]])))).toEqual(times(2, 'Box trap'));
  });

  it('the best compost and a can, and the bucket in place of compost', () => {
    const farming = (...held) => names(packed('farming', ctxWith(held)));

    expect(farming(['Ultracompost', 300], ['Compost', 5], "Gricoller's can", 'Watering can(8)')).toEqual(['Ultracompost', "Gricoller's can"]);
    expect(farming(['Supercompost', 4], 'Bottomless compost bucket', 'Watering can(3)')).toEqual(['Bottomless compost bucket', 'Watering can(3)']);
  });

  it('fills the free slots with what a place uses up, as many as the bank holds', () => {
    const place = tables().skilling.places.find((row) => row.id === 'skilling:blast-mine');
    const grid = packGrid(place.pack, tables().skilling, { label: place.label, skill: 'mining' });
    const held = (more, ...given) => names(packedGrid(grid, ctxWith(given), { activity: null, variant: null }, { bank: true, ...more }).cells);
    const all = ['Chisel', 'Tinderbox', ['Dynamite', 900], 'Stamina potion(4)'];

    expect(held({}, ...all)).toEqual(['Chisel', 'Tinderbox', ...Array(25).fill('Dynamite'), 'Stamina potion(4)']);
    expect(held({ carried: true }, ...all)).toEqual(['Chisel', 'Tinderbox', ...Array(24).fill('Dynamite'), 'Stamina potion(4)']);
    expect(held({}, 'Chisel', ['Dynamite', 3])).toEqual(['Chisel', 'Dynamite', 'Dynamite', 'Dynamite']);
  });

  it('rations are for a felling axe', () => {
    expect(names(packed('woodcutting', ctxWith([["Forester's ration", 100], 'Rune axe']), { worn: [idOf('Rune axe')] }))).toEqual([]);
    expect(names(packed('woodcutting', ctxWith([["Forester's ration", 100], 'Rune felling axe']), { worn: [idOf('Rune felling axe')] }))).toEqual(["Forester's ration"]);
  });

  it('keeps the first slot for a tool the setup carries', () => {
    const cells = packed('mining', ctxWith(['Coal bag']), { carried: true });

    expect([cells[0], cells[1]?.ref.wikiName, cells.length]).toEqual([null, 'Coal bag', 28]);
  });
});

describe('packedGrid of the wiki', () => {
  it('shows the first choice of each cell, but what the table wears or makes needless', () => {
    const variant = { gear: { slots: { weapon: [{ row: 1, parts: [{ tiers: [{ alts: [{ wikiName: 'Imcando hammer' }] }] }] }] } } };
    const grid = packedGrid(gridOf('smithing'), ctxWith([]), { activity: null, variant }, { bank: false });

    expect(names(grid.cells)).toEqual(['Coal bag']);
    expect(grid.cells[0].why.code).toBe('SKILL_ITEM');
    expect(names(packedGrid(gridOf('runecraft'), ctxWith([]), { activity: null, variant: null }, { bank: false }).cells)).toEqual(['Colossal pouch', 'Stamina potion(4)']);
    // The traps the level lays; what is for another item is named beside it.
    const traps = packedGrid(gridOf('hunter'), ctxWith([], { levels: { hunter: 60 } }), { activity: null, variant: null }, { bank: false });
    expect(names(traps.cells)).toEqual([...Array(4).fill('Box trap'), 'Large meat pouch', 'Large fur pouch', 'Stamina potion(4)']);
  });

  it('gives back a grid of the wiki as it is', () => {
    const grid = { source: 'Inventory', cells: Array(28).fill(null), overflow: [] };

    expect(packedGrid(grid, ctxWith([]), { activity: null, variant: null }, { bank: true })).toBe(grid);
    expect(skillIndex().idsOf('Coal bag')).toContain(idOf('Coal bag'));
  });
});
