import { describe, expect, it } from 'vitest';
import { packedGrid } from '../../../src/shared/skilling/pack.js';
import { packGrid } from '../../../src/shared/skilling/skillPage.js';
import { accountWith, contextFor, index, skillIndex, tables } from '../setup/data.js';

const idOf = (name) => index().equipmentIdsOfName(name)[0] ?? index().idsOfName(name)[0];
const ctxWith = (names, { levels = {}, unusable = [] } = {}) => contextFor(accountWith({
  bank: names.map((name) => ({ id: typeof name === 'number' ? name : idOf(name), qty: 1 })),
  skills: Object.fromEntries(Object.entries(levels).map(([skill, level]) => [skill, { level, xp: 0, rank: null }])),
  manual: { unusable: unusable.map(idOf) },
}));
const gridOf = (skill) => {
  const row = tables().skilling.skills.find((each) => each.skill === skill);
  return packGrid(row.pack, tables().skilling, { label: skill, moves: row.moves });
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
  });

  it('gives back a grid of the wiki as it is', () => {
    const grid = { source: 'Inventory', cells: Array(28).fill(null), overflow: [] };

    expect(packedGrid(grid, ctxWith([]), { activity: null, variant: null }, { bank: true })).toBe(grid);
    expect(skillIndex().idsOf('Coal bag')).toContain(idOf('Coal bag'));
  });
});
