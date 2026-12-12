import { describe, expect, it } from 'vitest';
import { bestTool, buildTools, nextTool, rankedRows, toolOf, usableTools, useState, wieldBar } from '../../../src/shared/skilling/tools.js';
import { accountWith, contextFor, index, tables } from '../setup/data.js';

const table = () => tables().skilling;
const tools = () => buildTools(table(), index());
const idOf = (name) => index().equipmentIdsOfName(name)[0] ?? index().idsOfName(name)[0];
const levels = (given) => Object.fromEntries(Object.entries(given).map(([skill, level]) => [skill, { level, xp: 0, rank: null }]));
const holding = (names, skills, more = {}) => contextFor(accountWith({
  bank: names.map((name) => ({ id: typeof name === 'number' ? name : idOf(name), qty: 1 })),
  ...(skills === null ? {} : { skills: levels(skills) }),
  ...more,
}));
const rowOf = (name) => tools().toolOf(name);

describe('buildTools', () => {
  it('ranks by the speed column, then the level, and the felling axe behind the plain one of its metal', () => {
    const names = (kind) => rankedRows(table().tools[kind]).map((row) => row.name);

    expect(names('pickaxe').slice(0, 4)).toEqual(['Crystal pickaxe', 'Dragon pickaxe', '3rd Age pickaxe', 'Dragon pickaxe (upgraded)']);
    expect(names('pickaxe').slice(-4)).toEqual(['Black pickaxe', 'Steel pickaxe', 'Iron pickaxe', 'Bronze pickaxe']);
    // Mithril and black share a speed: the higher level first.
    expect(names('pickaxe').indexOf('Mithril pickaxe')).toBeLessThan(names('pickaxe').indexOf('Black pickaxe'));
    const axes = names('axe');
    for (const metal of ['Bronze', 'Iron', 'Steel', 'Black', 'Mithril', 'Adamant', 'Rune', 'Dragon', 'Crystal']) {
      expect(axes.indexOf(`${metal} felling axe`), metal).toBeGreaterThan(axes.indexOf(`${metal} axe`));
    }
    expect(axes.indexOf('Dragon felling axe')).toBeLessThan(axes.indexOf('Rune axe'));
    // An axe the wiki gives no speed for stands with those of its level.
    expect(axes.indexOf('Gilded axe')).toBeGreaterThan(axes.indexOf('Rune axe'));
    expect(axes.indexOf('Gilded axe')).toBeLessThan(axes.indexOf('Adamant axe'));
    // The Barb-tail harpoon catches like a Harpoon and can be wielded.
    expect(names('harpoon')).toEqual(['Crystal harpoon', 'Dragon harpoon', 'Infernal harpoon', 'Barb-tail harpoon', 'Harpoon']);
  });

  it('puts the plain axe, the one that can be wielded and the one with a figure first, wherever the table has them', () => {
    const row = (name, more = {}) => ({ name, level: 41, attack: 40, speed: 3, ...more });
    const order = (...rows) => rankedRows({ speed: { lowerIsBetter: true }, rows }).map(({ name }) => name);

    expect(order(row('felling', { felling: true }), row('plain'))).toEqual(['plain', 'felling']);
    expect(order(row('carried', { attack: null }), row('wielded'))).toEqual(['wielded', 'carried']);
    expect(order(row('no figure', { speed: null }), row('figure'))).toEqual(['figure', 'no figure']);
    expect(order(row('lower', { level: 31 }), row('higher'))).toEqual(['higher', 'lower']);
    expect(order(row('slow', { speed: 4, level: 61 }), row('fast'))).toEqual(['fast', 'slow']);
  });

  it('knows a tool by its id and its name, in every look and state', () => {
    expect(toolOf('Dragon axe (or)', tools())).toMatchObject({ kind: 'axe', row: { name: 'Dragon axe', level: 61 } });
    expect(tools().toolOfId(idOf('Dragon axe (or)')).name).toBe('Dragon axe');
    // 13244 is the uncharged Infernal pickaxe.
    expect(tools().toolOfId(13244).name).toBe('Infernal pickaxe');
    expect(tools().toolOfId(idOf('Harpoon'))).toMatchObject({ kind: 'harpoon', name: 'Harpoon', attack: null });
    expect(tools().toolOfId(4151)).toBeNull();
    expect(toolOf('Battleaxe', tools())).toBeNull();
    expect(toolOf('Rune pickaxe', null)).toBeNull();
    expect(tools().handKindOf('Fletching knife')).toBe('knife');
    expect(tools().handKindOf('Imcando hammer (off-hand)')).toBe('hammer');
    expect(tools().handKindOf('Rune pickaxe')).toBeNull();
    // Every tool of the table is an item of the index. A Dragon pickaxe (upgraded) stands on the page
    // of the Dragon pickaxe and is one.
    for (const [kind, tool] of Object.entries(table().tools)) for (const row of tool.rows) expect(tools().toolOfId(idOf(row.item?.name ?? row.name)), row.name).toMatchObject({ kind, level: row.level });
    for (const { rows } of Object.values(tools().hands)) for (const row of rows) expect(row.itemIds.length, row.name).toBeGreaterThan(0);
  });
});

describe('bestTool', () => {
  it('takes the fastest the level allows, whatever else is held', () => {
    const ctx = (mining) => holding(['Bronze pickaxe', 'Rune pickaxe', 'Dragon pickaxe'], { mining, attack: 99 });

    expect(bestTool('pickaxe', ctx(61))).toMatchObject({ ownedId: idOf('Dragon pickaxe'), row: { name: 'Dragon pickaxe' }, wield: true, bar: null, known: true });
    expect(bestTool('pickaxe', ctx(60))).toMatchObject({ ownedId: idOf('Rune pickaxe'), wield: true });
    expect(bestTool('pickaxe', ctx(40))).toMatchObject({ ownedId: idOf('Bronze pickaxe') });
    expect(bestTool('axe', ctx(99))).toBeNull();
  });

  it('a level that is not known blocks nothing, and the answer says so', () => {
    const ctx = holding(['Rune pickaxe', 'Dragon pickaxe'], null);

    expect(bestTool('pickaxe', ctx)).toMatchObject({ row: { name: 'Dragon pickaxe' }, wield: true, known: false, next: null });
  });

  it('carries a tool the Attack level does not allow, and answers the best that can be worn when asked', () => {
    const ctx = holding(['Rune pickaxe', 'Adamant pickaxe'], { mining: 50, attack: 30 });

    expect(bestTool('pickaxe', ctx)).toMatchObject({ row: { name: 'Rune pickaxe' }, wield: false, bar: { skill: 'attack', level: 40, have: 30 } });
    expect(bestTool('pickaxe', ctx, { worn: true })).toMatchObject({ row: { name: 'Adamant pickaxe' }, wield: true });
    // A Harpoon is no equipment; the Barb-tail harpoon saves its slot.
    expect(bestTool('harpoon', holding(['Harpoon'], { fishing: 50, attack: 50 }))).toMatchObject({ row: { name: 'Harpoon' }, wield: false, bar: { plain: true } });
    expect(bestTool('harpoon', holding(['Harpoon', 'Barb-tail harpoon'], { fishing: 50, attack: 1 }))).toMatchObject({ row: { name: 'Barb-tail harpoon' }, wield: true });
  });

  it('asks the quest of a crystal tool, and 50 Agility to wield it', () => {
    const crystal = ['Crystal pickaxe', 'Dragon pickaxe'];
    const high = { mining: 80, attack: 80, agility: 49 };
    const done = { quests: { 'Song of the Elves': 'FINISHED' } };

    expect(bestTool('pickaxe', holding(crystal, high, done))).toMatchObject({ row: { name: 'Crystal pickaxe' }, wield: false, bar: { skill: 'agility', level: 50, have: 49 } });
    expect(bestTool('pickaxe', holding(crystal, { ...high, agility: 50 }, done))).toMatchObject({ row: { name: 'Crystal pickaxe' }, wield: true });
    expect(bestTool('pickaxe', holding(crystal, high, { quests: { 'Song of the Elves': 'NOT_STARTED' } }))).toMatchObject({ row: { name: 'Dragon pickaxe' } });
    // Without a list of quests the quest is not known.
    expect(bestTool('pickaxe', holding(crystal, high))).toMatchObject({ row: { name: 'Crystal pickaxe' }, known: false });
  });

  it('a look counts as its tool, and an inactive crystal tool as the dragon one', () => {
    const inactive = index().equipmentIdsOfName('Crystal axe').find((id) => index().versionClass(id) === 'uncharged');
    const done = { quests: { 'Song of the Elves': 'FINISHED' } };
    const high = { woodcutting: 90, attack: 90, agility: 90 };

    expect(bestTool('axe', holding(['Dragon axe (or)', 'Rune axe'], high))).toMatchObject({ ownedId: idOf('Dragon axe (or)'), row: { name: 'Dragon axe' } });
    expect(usableTools('axe', holding([inactive, 'Dragon axe', 'Rune axe'], high, done)).map((held) => held.found.ownedId)).toEqual([idOf('Dragon axe'), inactive, idOf('Rune axe')]);
  });

  it('passes over a tool the user marked', () => {
    const marked = holding(['Rune pickaxe', 'Iron pickaxe'], { mining: 50, attack: 50 }, { manual: { unusable: [idOf('Rune pickaxe')] } });

    expect(bestTool('pickaxe', marked)).toMatchObject({ row: { name: 'Iron pickaxe' } });
    expect(bestTool('pickaxe', holding([], { mining: 50 }))).toBeNull();
  });
});

describe('nextTool', () => {
  it('names the best tool the levels allow that is faster than the held one', () => {
    const ctx = (skills, more) => holding([], skills, more);
    const nameOf = (kind, held, skills, more) => nextTool(kind, ctx(skills, more), held === null ? null : rowOf(held))?.name ?? null;

    expect(nameOf('pickaxe', 'Iron pickaxe', { mining: 45 })).toBe('Rune pickaxe');
    expect(nameOf('pickaxe', null, { mining: 45 })).toBe('Rune pickaxe');
    expect(nameOf('pickaxe', 'Rune pickaxe', { mining: 45 })).toBeNull();
    // A Dragon pickaxe is no faster than an Infernal one, nor is a felling axe a step up.
    expect(nameOf('pickaxe', 'Infernal pickaxe', { mining: 70 })).toBeNull();
    expect(nameOf('axe', 'Dragon axe', { woodcutting: 70 })).toBeNull();
    expect(nameOf('pickaxe', 'Dragon pickaxe', { mining: 80 }, { quests: { 'Song of the Elves': 'FINISHED' } })).toBe('Crystal pickaxe');
    expect(nameOf('pickaxe', 'Dragon pickaxe', { mining: 80 })).toBeNull();
    // Levels that are not known promise nothing.
    expect(nextTool('pickaxe', holding(['Iron pickaxe'], null), rowOf('Iron pickaxe'))).toBeNull();
  });
});

describe('useState and wieldBar', () => {
  it('a level the wiki does not state is no bar', () => {
    const ctx = holding(['Barb-tail harpoon', 'Infernal harpoon'], { fishing: 1, attack: 1 });
    const unstated = { ...rowOf('Barb-tail harpoon'), level: null, attack: null };

    expect(useState(unstated, ctx)).toBe('met');
    expect(wieldBar(unstated, idOf('Barb-tail harpoon'), ctx)).toBeNull();
    // What works as another tool asks what that one does.
    expect(useState(rowOf('Barb-tail harpoon'), ctx)).toBe('unmet');
    expect(useState(rowOf('Infernal harpoon'), ctx)).toBe('unmet');
    expect(wieldBar(rowOf('Infernal harpoon'), idOf('Infernal harpoon'), ctx)).toEqual({ skill: 'attack', level: 60, have: 1 });
    expect(useState(rowOf('Dragon harpoon'), ctx)).toBe('unmet');
    expect(useState(rowOf('Dragon harpoon'), holding([], null))).toBe('unknown');
  });
});
