// scripts/data/validate-slayer.mjs: the curated Slayer tables against the wiki data. The script
// runs over the whole saved data; here its functions run over the Slayer fixtures, which hold
// the 118 categories, the 85 task pages and both lists of task names whole.
import { describe, expect, it } from 'vitest';
import { nameReport, readSlayerTables, slayerProblems } from '../../scripts/data/validate-slayer.mjs';
import { tables } from '../../src/shared/data/index.js';
import { categories, taskList, taskNames } from '../shared/setup/data.js';

const data = (more = {}) => ({ categories: categories(), taskPageTitles: taskList(), taskNames: taskNames(), ...more });

describe('validate-slayer', () => {
  it('reads the tables from their files, as the app holds them', () => {
    const read = readSlayerTables();

    expect(Object.keys(read)).toEqual(['slayerTaskAliases', 'bossKeys']);
    expect(read.slayerTaskAliases).toEqual(tables.slayerTaskAliases);
    expect(read.bossKeys).toEqual(tables.bossKeys);
  });

  it('validate-slayer: every task name of the two saved lists resolves', () => {
    const read = readSlayerTables();

    expect(slayerProblems(read, data())).toEqual([]);
    const { lines, counts } = nameReport(read, data());
    // What amendment 11.2 counted; the script stops being right the day one of these moves.
    expect(counts).toEqual([
      '152 RuneLite names: 36 boss tasks, 111 categories, 5 aliases',
      '131 exporter names: 3 boss tasks, 1 Boss, 112 categories, 15 aliases',
    ]);
    // One line per name that needs a row: the five spellings both lists have, then the ten
    // sub-task names of the exporter's list, each in the order it is first met.
    expect(lines).toEqual([
      'Aquanites → Aquanite   (spelling; RuneLite, exporter)',
      'Aviansies → Aviansie   (spelling; RuneLite, exporter)',
      'Custodian Stalkers → Custodian Stalker   (spelling; RuneLite, exporter)',
      'Fleshcrawlers → Flesh Crawlers   (spelling; RuneLite, exporter)',
      'Kalphites → Kalphite   (spelling; RuneLite, exporter)',
      'Bronze Dragons → Metal Dragons   (monsterCategory; exporter)',
      'Iron Dragons → Metal Dragons   (monsterCategory; exporter)',
      'Steel Dragons → Metal Dragons   (monsterCategory; exporter)',
      'Mithril Dragons → Metal Dragons   (monsterCategory; exporter)',
      'Adamant Dragons → Metal Dragons   (monsterCategory; exporter)',
      'Rune Dragons → Metal Dragons   (monsterCategory; exporter)',
      'Temple Spiders → Spiders   (monsterCategory; exporter)',
      'Sulphur Lizards → Lizards   (monsterCategory; exporter)',
      'Brutal Black Dragons → Black Dragons   (monsterCategory; exporter)',
      'Sand Crabs → Crabs   (monsterCategory; exporter)',
    ]);
  });

  it('names a task name that resolves to nothing, in the report and among the problems', () => {
    const read = readSlayerTables();
    const names = { runelite: ['Vorkath', 'Blue dragons', 'Kalphites', 'Frost wyrms'], exporter: ['Boss', 'Frost wyrms', 'Sand Crabs'] };
    const { lines, counts } = nameReport(read, data({ taskNames: names }));

    expect(counts).toEqual([
      '4 RuneLite names: 1 boss tasks, 1 categories, 1 aliases, 1 unknown',
      '3 exporter names: 0 boss tasks, 1 Boss, 0 categories, 1 aliases, 1 unknown',
    ]);
    expect(lines).toEqual([
      'Kalphites → Kalphite   (spelling; RuneLite)',
      'Frost wyrms → nothing: it needs a row   (RuneLite, exporter)',
      'Sand Crabs → Crabs   (monsterCategory; exporter)',
    ]);
    expect(slayerProblems(read, data({ taskNames: names }))).toEqual([
      'slayer-task-aliases.json: the task name "Frost wyrms" is no boss task and no category, and has no row',
    ]);
  });

  it('reports a row the data does not back, with the file it is in', () => {
    const read = readSlayerTables();
    const doctored = {
      ...read,
      slayerTaskAliases: {
        ...read.slayerTaskAliases,
        categories: read.slayerTaskAliases.categories.map((row) => (row.task === 'sand crabs' ? { ...row, category: 'Sand Crabs' } : row)),
      },
    };

    expect(slayerProblems(doctored, data())).toEqual(['slayer-task-aliases.json: task "sand crabs": the monster data has no category "Sand Crabs"']);
    // Over a slice of the data a category it lacks is no problem.
    expect(slayerProblems(doctored, data(), { complete: false })).toEqual([]);
  });
});
