import { describe, expect, it } from 'vitest';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { packGrid, skillPage } from '../../../src/shared/skilling/skillPage.js';
import { skillIndex, tables } from '../setup/data.js';

const table = () => tables().skilling;
const pageOf = (skill) => skillPage(table().skills.find((row) => row.skill === skill), skillIndex());
const listOf = (page, slot) => page.variants[0].gear.slots[slot].map((cell) => cell.parts[0].tiers[0].alts[0]);
const namesIn = (page, slot) => listOf(page, slot).map((alt) => alt.wikiName);
const cellsOf = (grid) => grid.cells.filter((cell) => cell !== null);

describe('skillPage', () => {
  it('is a page like a parsed one: one table, one inventory of 28 slots', () => {
    const page = pageOf('mining');

    expect(page).toMatchObject({ title: 'Mining', revid: null, timestamp: null, checkedAt: null, stale: false, crossCheck: 'ok', extras: [] });
    expect(page.variants).toHaveLength(1);
    expect(page.variants[0]).toMatchObject({ id: 'Mining#g0', page: 'Mining', order: 0, kind: 'table', label: 'General', tabLabel: null, style: null, headingPath: [], loadouts: [] });
    expect(Object.keys(page.variants[0].gear.slots)).toEqual([...WORN_SLOTS]);
    const [grid] = page.variants[0].inventories;
    expect(grid).toMatchObject({ label: 'Inventory', source: 'gearscape', orient: 'v', overflow: [], runePouch: null });
    expect(grid.cells).toHaveLength(28);
  });

  it('every item of the ladder is a row of its own, with why it is there and what it asks', () => {
    const page = pageOf('mining');

    expect(namesIn(page, 'body')).toEqual(['Varrock armour 4', 'Prospector jacket', 'Golden prospector jacket', 'Varrock armour 3', 'Varrock armour 2', 'Varrock armour 1', 'Graceful top']);
    expect(page.variants[0].gear.slots.body.map((cell) => [cell.row, cell.parts.length, cell.parts[0].tiers.length, cell.parts[0].tiers[0].alts.length])).toEqual([1, 2, 3, 4, 5, 6, 7].map((row) => [row, 1, 1, 1]));
    const weapons = listOf(page, 'weapon');
    expect(weapons[0]).toEqual({
      wikiName: 'Crystal pickaxe',
      file: null,
      annotations: [],
      notes: [],
      why: { code: 'SKILL_TOOL', params: { kind: 'pickaxe', skill: 'Mining', level: 71 } },
      requires: { t: 'all', of: [{ t: 'skill', skill: 'mining', level: 71 }, { t: 'quest', quest: 'Song of the Elves', state: 'completed' }] },
    });
    // A piece that asks for more than its outfit, and one that asks for nothing.
    const heads = listOf(pageOf('fishing'), 'head');
    expect(heads.map((alt) => [alt.wikiName, alt.requires?.level ?? null])).toEqual([['Spirit angler headband', 35], ['Angler hat', 34], ['Graceful hood', null]]);
  });

  it('a name whose every item a row above it stands for already has no row: the looks of a tool and of Graceful', () => {
    expect(namesIn(pageOf('mining'), 'weapon')).not.toContain('Dragon pickaxe (or)');
    expect(namesIn(pageOf('agility'), 'cape')).toEqual(['Agility cape', 'Graceful cape', 'Max cape', 'Spottier cape']);
  });

  it('the list of a slot nothing helps in is empty, and of Sailing every one', () => {
    const filled = (skill) => Object.entries(pageOf(skill).variants[0].gear.slots).filter(([, rows]) => rows.length > 0).map(([slot]) => slot);
    expect(filled('cooking')).toEqual(['cape', 'hands']);
    expect(filled('sailing')).toEqual([]);
    expect(cellsOf(pageOf('sailing').variants[0].inventories[0])).toEqual([]);
  });

  it('packs the hand tools, the containers, and one run energy potion where the skill moves', () => {
    const packs = (skill) => cellsOf(pageOf(skill).variants[0].inventories[0]).map((cell) => cell.wikiName);

    expect(packs('mining')).toEqual(['Coal bag', 'Gem sack', 'Stamina potion(4)']);
    expect(packs('construction')).toEqual(['Imcando hammer', 'Crystal saw', 'Plank sack']);
    expect(packs('fletching')).toEqual(['Fletching knife', 'Knife', "Jeweller's chisel", 'Bow string spool']);
    expect(packs('farming')).toEqual(['Magic secateurs', 'Spade', 'Seed dibber', 'Rake', 'Bottomless compost bucket', 'Ultracompost', "Gricoller's can", 'Seed box', 'Silklined herb sack', 'Stamina potion(4)']);
    expect(packs('agility')).toEqual(['Stamina potion(4)']);
    expect(packs('cooking')).toEqual([]);
    // The cells of the grid are cells of a parsed page.
    const [cell] = cellsOf(pageOf('mining').variants[0].inventories[0]);
    expect(cell).toMatchObject({ raw: 'Coal bag', kind: 'item', wikiName: 'Coal bag', anchor: null, noted: false, qty: null, cls: null, clsNames: [] });
    expect(cell.kit).toEqual({ options: [{ name: 'Coal bag', why: { code: 'SKILL_ITEM', params: { skill: 'Mining', says: 'Holds up to 27 coal, 36 with a Smithing cape on.' }, sourceUrl: 'https://oldschool.runescape.wiki/w/Coal_bag' } }], requires: null, beside: [], onlyWith: [], notWith: [], count: null });
  });

  it('says of a hand tool what it does in this skill', () => {
    const saidOf = (skill, name) => cellsOf(pageOf(skill).variants[0].inventories[0]).flatMap((cell) => cell.kit.options).find((option) => option.name === name).why.params.says;

    expect([saidOf('fletching', 'Knife'), saidOf('fletching', 'Chisel'), saidOf('crafting', 'Chisel')]).toEqual(['Cuts the logs.', 'Cuts gems into bolt tips.', 'Cuts gems and limestone.']);
    expect([saidOf('construction', 'Hammer'), saidOf('smithing', 'Hammer')]).toEqual(['Builds the furniture, with a saw.', 'Works the bars on an anvil.']);
    expect(saidOf('smithing', 'Imcando hammer')).toBe('Does everything a hammer does, worn or carried.');
  });

  it('a hand tool that does not do the job of its kind is no choice, and one that needs another beside it says so', () => {
    const kits = (skill) => cellsOf(pageOf(skill).variants[0].inventories[0]).map((cell) => cell.kit);
    const namesOf = (kit) => kit.options.map((option) => option.name);

    // A Hallowed hammer works in its crypt alone.
    expect(namesOf(kits('smithing')[0])).toEqual(['Imcando hammer', 'Imcando hammer (off-hand)', 'Hammer']);
    expect(namesOf(kits('construction')[1])).toEqual(['Crystal saw', "Amy's saw", "Amy's saw (off-hand)", 'Saw']);
    expect(kits('fletching').slice(0, 2).map((kit) => [namesOf(kit), kit.beside])).toEqual([[['Fletching knife'], ['Knife']], [['Knife'], []]]);
    expect(kits('runecraft').map((kit) => [namesOf(kit)[0], kit.requires?.level ?? null, kit.notWith])).toEqual([
      ['Colossal pouch', 25, []], ['Giant pouch', 75, ['Colossal pouch']], ['Large pouch', 50, ['Colossal pouch']], ['Medium pouch', 25, ['Colossal pouch']], ['Small pouch', 1, ['Colossal pouch']],
      ['Stamina potion(4)', null, []],
    ]);
  });
});

describe('packGrid', () => {
  it('is the grid of a place whose page has none, said by the name of the place', () => {
    const place = table().places.find((row) => row.id === 'skilling:blast-mine');
    const grid = packGrid(place.pack, table(), { label: place.label });

    expect(cellsOf(grid).map((cell) => cell.wikiName)).toEqual(["Jeweller's chisel", 'Tinderbox', 'Dynamite', 'Stamina potion(4)']);
    expect(cellsOf(grid)[2].kit.options).toEqual([{ name: 'Dynamite', why: { code: 'SKILL_ITEM', params: { skill: 'Blast mine', says: 'Goes into the rock, one for each blasted ore.' }, sourceUrl: 'https://oldschool.runescape.wiki/w/Blast_mine/Strategies' } }]);
    expect(grid.cells).toHaveLength(28);
  });
});
