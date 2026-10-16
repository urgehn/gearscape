// The parser check of scripts/data/check-parsers.mjs. The script itself runs over the saved
// wiki data, which no test reads; here its counting and its bounds are run on the thirteen
// golden pages and on made-up figures.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { boundOf, measure, pageEntries, progressCounts, progressLines, reportLines } from '../../scripts/data/check-parsers.mjs';
import { progressValues } from '../../scripts/data/seed-cache.mjs';
import { readTables } from '../../scripts/data/validate-curated.mjs';
import { fixtureRaw } from '../../scripts/smoke-profile.mjs';
import { resolveGroups, resolveName } from '../../src/shared/items/wikiIndex.js';
import { buildProgressCatalogue } from '../../src/shared/progress/catalogue.js';
import { questEnum } from '../shared/progress/data.js';
import { GOLDEN, equipment, index, pageEntry, rawBucketRows, rawPage } from '../shared/setup/data.js';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/shared/data');
const progressTables = {
  questNames: JSON.parse(readFileSync(path.join(DATA, 'quest-names.json'), 'utf8')),
  bossKeys: JSON.parse(readFileSync(path.join(DATA, 'boss-keys.json'), 'utf8')),
};

// The saved data as loadSaved() hands it over, with the golden pages only.
const saved = () => ({
  pages: new Map(GOLDEN.map((title) => [title, rawPage(title)])),
  bucketRows: rawBucketRows(),
});
const resolver = () => {
  const groups = resolveGroups(readTables().wikiGroups, equipment(), readTables().itemEquivalents);
  return (wikiName, slot) => resolveName(index(), groups, wikiName, slot);
};

// What the amendment counted on the 155 saved pages: a measurement that matches every figure.
const AS_EXPECTED = {
  pages: 155, aligned: 155, cells: 14951, multiPart: 235, multiTier: 481, multiAlt: 2981,
  inventories: 342, rule1: 211, rule2: 8, rule3: 28, rule4: 13, unpaired: 82, fellBack: 0, mentions: 19000, textMentions: 40,
};
const outside = (measured) => reportLines(measured).filter((line) => !line.ok).map((line) => line.label);

describe('check-parsers', () => {
  it('a count may differ by 5% from 60 on, and by 3 below that', () => {
    expect(boundOf(60)).toEqual({ low: 57, high: 63, text: '5%' });
    expect(boundOf(59)).toEqual({ low: 56, high: 62, text: '±3' });
    // 5% of 8 would be less than one item.
    expect(boundOf(8)).toEqual({ low: 5, high: 11, text: '±3' });
    expect(boundOf(2)).toEqual({ low: 0, high: 5, text: '±3' });
  });

  it('builds one page entry per page of the bucket, in bucket order', () => {
    const entries = pageEntries(saved());

    expect(entries.map((entry) => entry.title)).toEqual([...new Set(rawBucketRows().map((row) => row.page_name))]);
    expect(entries.every((entry) => entry.aligned && !entry.stale)).toBe(true);
    const vorkath = entries.find((entry) => entry.title === 'Vorkath/Strategies');
    expect(vorkath).toEqual({ ...pageEntry('Vorkath/Strategies'), checkedAt: null });

    // A page the bucket names and the saved pages lack is built from the bucket alone.
    const { pages, bucketRows } = saved();
    pages.delete('Vorkath/Strategies');
    const bare = pageEntries({ pages, bucketRows }).find((entry) => entry.title === 'Vorkath/Strategies');
    expect(bare).toMatchObject({ content: null, timestamp: null, aligned: false });
    expect(bare.tables).toHaveLength(2);
  });

  it('counts the golden pages', () => {
    const measured = measure(GOLDEN.map(pageEntry), resolver());

    expect(measured).toMatchObject({
      pages: 13,
      aligned: 13,
      // One table per bucket row; the cell counts are those of the gear-cell tests on the same 61 rows.
      tables: 61,
      cells: 1747,
      textCells: 3,
      multiPart: 141,
      multiTier: 54,
      multiAlt: 415,
      // {{Inventory}} templates per page, in the order of GOLDEN: 6 + 4 + 4 + 5 + 2 + 0 + 3 + 2 + 0 + 0 + 5 + 13 + 1.
      inventories: 45,
      // Same tab: Fortis Colosseum 6, K'ril Tsutsaroth 5, Trolls 2.
      rule1: 13,
      // Same label: Vorkath 2, Inferno 2, Yama 1.
      rule2: 5,
      rule3: 0,
      rule4: 0,
      // Dagannoth Kings 4, Inferno 2, Chambers of Xeric 5, Doom of Mokhaiotl 2, Vorkath 1, Yama 12,
      // Abyssal Sire 1 (its one inventory, under a heading of its own after the tables).
      unpaired: 27,
      fellBack: 0,
      // Vorkath 1, Zulrah 5, Dagannoth Kings 4, Chambers of Xeric 5, Inferno 2, Doom of Mokhaiotl 2, Yama 11.
      examples: 30,
      // The second inventory of the Yama tab "Oathplate/Harmony", and the Abyssal Sire's "Melee
      // and ranged", which no example takes.
      extras: 2,
    });
    // Four names of the golden pages are neither an item nor a group: a spellbook and a kind
    // of weapon in the shield list of Doom of Mokhaiotl "clearing Demonic larvae" (rows 2 and
    // 3), in the head list of One-defence pure "Magic" (row 3) a hat that is no item name, and in
    // the ammunition list of the Abyssal Sire's "Recommended" (row 2) the page of every arrow.
    expect(measured.unresolved).toEqual([
      { name: 'Autocast#Arceuus spellbook', count: 1, page: 'Doom of Mokhaiotl/Strategies' },
      { name: 'Powered staff', count: 1, page: 'Doom of Mokhaiotl/Strategies' },
      { name: 'Gnome hat', count: 1, page: 'One-defence pure' },
      { name: 'Arrows', count: 1, page: 'Abyssal Sire/Strategies' },
    ]);
    expect(measured.textMentions).toBe(4);
    expect(measured.mentions).toBeGreaterThan(measured.cells);
  });

  it('lists the names that stay text most frequent first, each with its first page', () => {
    const none = (wikiName) => ({ kind: wikiName.startsWith('Void') ? 'text' : 'item' });
    const { unresolved, textMentions } = measure([pageEntry('Vorkath/Strategies'), pageEntry('Yama/Strategies')], none);

    expect(unresolved.map((line) => line.count)).toEqual([...unresolved.map((line) => line.count)].sort((a, b) => b - a));
    expect(unresolved.every((line) => line.name.startsWith('Void'))).toBe(true);
    expect(unresolved.reduce((sum, line) => sum + line.count, 0)).toBe(textMentions);
    expect(unresolved.find((line) => line.name === 'Void ranger helm').page).toBe('Vorkath/Strategies');
  });

  it('a page that does not line up is not aligned and its inventories are not counted', () => {
    const entry = { ...pageEntry('Vorkath/Strategies'), aligned: false };
    const measured = measure([entry], resolver());

    expect(measured).toMatchObject({ pages: 1, aligned: 0, tables: 2, inventories: 0, unpaired: 0, examples: 0 });
    expect(outside({ ...AS_EXPECTED, aligned: 154 })).toEqual(['pages aligned']);
  });

  it('every figure inside its bound is ok', () => {
    const lines = reportLines(AS_EXPECTED);

    expect(lines).toHaveLength(13);
    expect(lines.every((line) => line.ok)).toBe(true);
    expect(lines.map((line) => line.bound)).toEqual([
      'every page', '5%', '5%', '5%', '5%', '5%', '5%', '±3', '±3', '±3', '5%', '0 to 3', 'under 1%',
    ]);
    // The 2,996 alternatives the cell parser finds, against the amendment's 2,981.
    expect(outside({ ...AS_EXPECTED, multiAlt: 2996 })).toEqual([]);
    expect(outside({ ...AS_EXPECTED, rule2: 11, rule3: 25, fellBack: 3 })).toEqual([]);
  });

  it('check-parsers: the progress lines are counts and name nothing', async () => {
    // The progress fixtures made into the four datasets by the loaders (without their minimums,
    // as for any slice), and into the catalogue.
    const values = await progressValues(fixtureRaw(), { slices: true });
    const catalogue = buildProgressCatalogue({
      quests: values.quests, questList: values['quest-list'], pages: values['progress-pages'], caTasks: values['combat-achievements'],
      questNames: progressTables.questNames, bossKeys: progressTables.bossKeys, index: index(),
    });
    const counts = progressCounts(catalogue, { names: questEnum().names });
    const lines = progressLines(counts);

    // The 140 entries of the fixtures; the four diary pages; 238 rows of the guide; the six tiers
    // and the 655 tasks, each with its figure.
    expect(counts).toMatchObject({ quests: 140, questsWithProblem: 0, diaryAreas: 4, diaryTiers: 16, guideRows: 238, caTiersWithThreshold: 6, caTasks: 655, caTasksWithCompletion: 655 });
    // The fixture list holds 132 of the 194 quests of the game and 19 miniquests: the names of the
    // enum without an entry are those the cut left out.
    expect(counts.enumNamesWithoutEntry).toBe(questEnum().names.length - catalogue.quests.filter((quest) => questEnum().names.includes(quest.name)).length);
    // Counts alone, under labels of their own: no page, quest or task the wiki names.
    expect(lines.map((line) => line.label)).toEqual([
      'quests', 'quests with a problem', 'prerequisite quests without an entry', 'quests with quest points', 'quest points of every quest, each counted once',
      'quest requirement lines left manual', 'diary areas', 'diary tiers', 'diary requirement lines left manual',
      'requirement lines left manual that name a quest', 'rows of the Optimal quest guide',
      'notable quest unlocks', 'Combat Achievement tiers with a threshold', 'Combat Achievement tasks', 'Combat Achievement tasks with a completion figure',
      "names of RuneLite's quest enum without an entry", 'reader problems',
    ]);
    expect(lines.every((line) => Number.isInteger(line.measured))).toBe(true);
    const names = [...catalogue.quests.map((quest) => quest.name), ...catalogue.caTasks.map((task) => task.name)];
    expect(lines.filter((line) => names.some((name) => line.label.includes(name)))).toEqual([]);

    // The least of 5.4 holds the counts that have one: the slice is below it for its quests (134
    // of 170), its points and its diary areas, and reaches it for the guide and the tasks.
    expect(lines.filter((line) => line.least !== null).map((line) => [line.label, line.least, line.ok])).toEqual([
      ['quests', 170, false],
      ['quest points of every quest, each counted once', 330, false],
      ['diary areas', 12, false],
      ['diary tiers', 48, false],
      ['rows of the Optimal quest guide', 200, true],
      ['Combat Achievement tiers with a threshold', 6, true],
      ['Combat Achievement tasks', 620, true],
    ]);
    // The lines left manual that name a quest are held to a most (the review of the built work,
    // finding 5): one more than it fails, and a count not known keeps no bound.
    const naming = (more) => progressLines({ ...counts, ...more }).find((line) => line.label === 'requirement lines left manual that name a quest');
    expect(naming({}).most).toBe(2);
    expect([naming({ manualNamingQuest: 2 }).ok, naming({ manualNamingQuest: 3 }).ok, naming({ manualNamingQuest: null }).ok]).toEqual([true, false, false]);
    // A count that is not known reaches no least.
    expect(progressLines({ ...counts, guideRows: null }).find((line) => line.label === 'rows of the Optimal quest guide').ok).toBe(false);
  });

  it('a figure outside its bound is named', () => {
    expect(outside({ ...AS_EXPECTED, multiPart: 250 })).toEqual(['cells with more than one part']);
    expect(outside({ ...AS_EXPECTED, rule2: 12 })).toEqual(['inventories attached by rule 2 (same label)']);
    expect(outside({ ...AS_EXPECTED, rule4: 9 })).toEqual(['inventories attached by rule 4 (same heading)']);
    expect(outside({ ...AS_EXPECTED, fellBack: 4 })).toEqual(['slots whose rows fell back to 1, 2, 3']);
    // One in a hundred is not under 1%.
    expect(outside({ ...AS_EXPECTED, mentions: 1000, textMentions: 10 })).toEqual(['item mentions that stay text']);
    expect(outside({ ...AS_EXPECTED, mentions: 1000, textMentions: 9 })).toEqual([]);
  });
});
