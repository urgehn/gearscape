// What an item asks of the one who wears it, wear-requirements.json (stage 3b part 2 plan, 3.4), and its
// validator. The shipped table is held here to its own sentences, to the reading of them by
// scripts/data/wear-sentences.mjs and to the list of the pages that were asked for;
// scripts/data/validate-curated.mjs holds it to the whole saved pages and to the item index. The doctored
// copies below change one thing each.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { OVERRIDES } from '../../../scripts/data/build-wear-requirements.mjs';
import { readWearSentence, requirementOf } from '../../../scripts/data/wear-sentences.mjs';
import { tables } from '../../../src/shared/data/index.js';
import { validateWearRequirements } from '../../../src/shared/data/validate.js';
import { describeReq, evaluateReq } from '../../../src/shared/requirements/evaluate.js';
import { fullTable } from './fullTables.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const json = (file) => JSON.parse(readFileSync(path.join(REPO, file), 'utf8'));
// The table as it ships (stripped of its sentences and notes) and the whole table with them put
// back from the evidence sidecar: the tests hold the whole table to its own sentences.
const stripped = json('src/shared/data/wear-requirements.json');
const shipped = fullTable('wearRequirements');
const rowOf = (name, table = shipped) => table.rows.find((row) => row.names.includes(name));

// The quests the table names, as the quest bucket and the quest list would give them.
const QUESTS = [
  'Barbarian Training', 'Death Plateau', 'Desert Treasure I', 'Desert Treasure II - The Fallen Empire', 'Dragon Slayer I', 'Dragon Slayer II', 'Grim Tales', "Heroes' Quest", "Legends' Quest",
  'Lost City', 'Monkey Madness I', 'Monkey Madness II', 'Recruitment Drive', 'The Fremennik Exiles', 'The Fremennik Isles', 'The Fremennik Trials', 'The Slug Menace',
];
// A page for every page the table names: its sentence between two others, broken over lines.
const quotePages = () => new Map(shipped.rows.map((row) => [row.page, `The first line.\n${(row.sentence ?? 'Nothing is said of it.').replaceAll(' ', '  ')}\n${row.note ?? ''}\nThe last.`]));
// An index that knows the names of the table, the first by name and the others by page.
const index = {
  idsOfName: (name) => (rowOf(name)?.names[0] === name ? [1] : []),
  idsOfPage: (name) => (rowOf(name) !== undefined && rowOf(name).names[0] !== name ? [1] : []),
};
const check = (table, more = {}) => validateWearRequirements(table, { index, questNames: QUESTS, pages: quotePages(), complete: true, ...more });
// The problems of a copy of the table after `change` was made to the row of an item.
function problemsOf(name, change, more) {
  const table = structuredClone(shipped);
  change(rowOf(name, table), table);
  return check(table, more);
}

describe('wear-requirements.json', () => {
  it('wear: the shipped table passes, and without the pages, the quests and the index only its shape is held', () => {
    expect(tables.wearRequirements).toEqual(stripped);
    expect(Object.keys(shipped)).toEqual(['generatedAt', 'about', 'rows']);
    expect(check(shipped)).toEqual([]);
    expect(validateWearRequirements(shipped)).toEqual([]);
  });

  it('wear: every page that was asked for has its row, every row was read, and the counts are these', () => {
    const { titles } = json('scripts/data/upgrade-pages.json');
    const pages = new Set(shipped.rows.map((row) => row.page));
    // A row holds an item by its name where it quotes another page than the item's own.
    const held = new Set([...pages, ...shipped.rows.flatMap((row) => row.names)]);
    expect(titles.filter((title) => !held.has(title))).toEqual([]);
    expect(shipped.rows.filter((row) => row.reviewed !== true)).toEqual([]);

    const leaves = (row) => (row.requires === null ? [] : row.requires.of ?? [row.requires]);
    const count = (test) => shipped.rows.filter(test).length;
    expect({
      pages: pages.size,
      rows: shipped.rows.length,
      names: shipped.rows.flatMap((row) => row.names).length,
      withSkills: count((row) => leaves(row).some((leaf) => leaf.t === 'skill')),
      withQuests: count((row) => leaves(row).some((leaf) => leaf.t === 'quest')),
      none: count((row) => row.says === 'none'),
      silent: count((row) => row.says === 'nothing'),
    }).toEqual({ pages: 395, rows: 397, names: 398, withSkills: 335, withQuests: 32, none: 16, silent: 39 });
  });

  it('wear: every sentence reads as its row says, but for the rows an override wrote', () => {
    // 340 sentences of the wiki at once, each against the reading of the script.
    const read = (row) => {
      const { leaves, none } = readWearSentence(row.sentence, { quests: QUESTS });
      return { requires: requirementOf(leaves), says: none ? 'none' : 'requirement' };
    };
    // An override is the item's page's; a row that quotes another page holds the item by its name.
    const proposed = shipped.rows.filter((row) => row.sentence !== null && [row.page, ...row.names].every((key) => OVERRIDES[key]?.sentence === undefined));
    expect(proposed.length).toBeGreaterThan(330);
    for (const row of proposed) expect(read(row), row.page).toEqual({ requires: row.requires, says: row.says });
    // Every override has its row, and the row holds it: by the item's page, or by its name where the row
    // quotes the page of its set.
    for (const [page, fields] of Object.entries(OVERRIDES)) expect(shipped.rows.find((row) => row.page === page || row.names.includes(page)), page).toMatchObject(fields);
  });

  it('wear: the app can say and answer what the rows ask', () => {
    const said = (name) => describeReq(rowOf(name).requires);
    expect(said('Archer helm')).toBe('Defence 45 and The Fremennik Trials');
    expect(said('Helm of Neitiznot')).toBe('Defence 55 and The Fremennik Isles');
    expect(said('Anti-dragon shield')).toBe('Dragon Slayer I (started)');
    // What is sold without its charges, and what a milestone gives.
    expect(said('Toxic blowpipe')).toBe('Ranged 75');
    expect(said('Dragonfire ward')).toBe('Ranged 70 and Defence 75 and Dragon Slayer I (started)');
    expect(said('Ferocious gloves')).toBe('Attack 80 and Defence 80');
    expect(rowOf('Barrows gloves')).toMatchObject({ requires: null, says: 'none' });
    expect(said('Dragon hunter lance')).toBe('Attack 78 and Barbarian Training (partial completion)');
    expect(said('Black mask')).toBe('Strength 20 and Defence 10 and Combat level 40');
    // Whose own page is not saved, by the page of the set.
    expect(said('Void knight top')).toBe('Attack 42 and Strength 42 and Defence 42 and Hitpoints 42 and Ranged 42 and Magic 42 and Prayer 22');
    expect(rowOf('Elite void robe')).toMatchObject({ page: 'Elite Void Knight equipment', says: 'requirement' });
    // By the title the wiki answered with.
    expect(rowOf('Dragon sword').page).toBe('Dragon shortsword');
    // A sentence that rules out one level does not say that nothing is needed.
    expect(rowOf('Barb-tail harpoon')).toMatchObject({ requires: null, sentence: null, says: 'nothing', note: expect.stringContaining('minimum Attack level') });
    // The level of the page, and in the note the training its page names, which is for making it.
    expect(rowOf('Zamorakian hasta')).toMatchObject({ requires: { t: 'skill', skill: 'attack', level: 70 }, note: expect.stringContaining('Barbarian Training') });
    // An ironman reads the notes too, and no word of buying (ruling 5).
    for (const { page, note } of shipped.rows.filter((row) => row.note !== undefined)) expect(note, page).not.toMatch(/\b(buy|buys|buying|bought|price|prices|cost|costs|cash|coins|gp)\b/i);
    for (const row of shipped.rows) if (row.requires !== null) expect(describeReq(row.requires), row.page).toMatch(/\S/);

    // What is asked to make an item, to mine or to fish with it, stands in no row.
    expect(rowOf('Dragon pickaxe').requires).toEqual({ t: 'skill', skill: 'attack', level: 60 });
    expect(rowOf('Dragon harpoon').requires).toEqual({ t: 'skill', skill: 'attack', level: 60 });
    expect(rowOf('Adamant full helm').requires).toEqual({ t: 'skill', skill: 'defence', level: 30 });
    expect(rowOf('Arcane spirit shield').requires.of.map((leaf) => leaf.level)).toEqual([75, 65, 70]);
    // A row without a requirement holds null, which is nobody's failure to meet one.
    expect(rowOf('Amulet of glory')).toMatchObject({ requires: null, says: 'none' });
    expect(rowOf('Amulet of fury')).toMatchObject({ requires: null, sentence: null, says: 'nothing' });
    expect(evaluateReq(rowOf('Amulet of fury').requires, null).status).toBe('unknown');
  });
});

describe('validateWearRequirements', () => {
  it('names what has no shape', () => {
    expect(validateWearRequirements(null)).toEqual(['the table is not an object']);
    expect(validateWearRequirements({ generatedAt: 'soon', about: 'x', rows: {} })).toEqual(['generatedAt is not a date (YYYY-MM-DD)', 'rows must be a list']);
    expect(validateWearRequirements({ generatedAt: '2026-12-12', rows: ['x'] })).toEqual(['about says in words what the table holds', 'row 1: is not an object']);
    expect(problemsOf('Abyssal whip', (row) => { row.names = []; })).toEqual(['row "Abyssal whip": names must be a list of item names']);
    expect(problemsOf('Abyssal whip', (row) => { row.names = ['Abyssal whip', 'Dragon boots']; })).toEqual(['row "Dragon boots": "Dragon boots" stands twice']);
    // A name is one name however it is written.
    expect(problemsOf('Abyssal whip', (row) => { row.names = ['Abyssal whip', 'abyssal whip']; }, { complete: false })).toEqual(['row "Abyssal whip": "abyssal whip" stands twice']);
    expect(problemsOf('Abyssal whip', (row) => { row.page = ' '; })).toEqual(['row "Abyssal whip": the page is the title of a wiki page']);
    expect(problemsOf('Abyssal whip', (row) => { row.level = 70; })).toEqual(['row "Abyssal whip": level is no field of a wear requirement']);
    expect(problemsOf('Abyssal whip', (row) => { row.reviewed = 'yes'; })).toEqual(['row "Abyssal whip": reviewed must be true or false']);
    expect(problemsOf('Heavy ballista', (row) => { row.note = ''; })).toEqual(['row "Heavy ballista": a note is words of the page']);
  });

  it('a row is a requirement with its sentence, none with its sentence, or nothing without one', () => {
    expect(problemsOf('Abyssal whip', (row) => { row.says = 'silent'; })).toEqual(['row "Abyssal whip": says is requirement, none or nothing']);
    expect(problemsOf('Abyssal whip', (row) => { row.requires = null; })).toEqual(['row "Abyssal whip": a row that says requirement has one']);
    expect(problemsOf('Abyssal whip', (row) => { row.sentence = null; })).toEqual(['row "Abyssal whip": a row that says requirement quotes its sentence']);
    expect(problemsOf('Amulet of glory', (row) => { row.requires = { t: 'skill', skill: 'magic', level: 1 }; })).toEqual(['row "Amulet of glory": a row that says none has no requirement']);
    expect(problemsOf('Amulet of glory', (row) => { row.sentence = null; })).toEqual(['row "Amulet of glory": a row that says none quotes its sentence']);
    expect(problemsOf('Amulet of fury', (row) => { row.sentence = 'The first line.'; })).toEqual(['row "Amulet of fury": a row that says nothing has no sentence']);
    // Silence is not "nothing is needed": the sentence must speak of it.
    expect(problemsOf('Amulet of fury', (row) => { row.sentence = 'The first line.'; row.says = 'none'; })).toEqual(['row "Amulet of fury": its sentence does not say that nothing is needed']);
  });

  it('a requirement is one of the model, of skills the game has and quests the wiki has', () => {
    expect(problemsOf('Abyssal whip', (row) => { row.requires.skill = 'Attack'; })).toEqual(['row "Abyssal whip": a skill requirement names a skill and a level of 1 to 99']);
    expect(problemsOf('Abyssal whip', (row) => { row.requires = { t: 'all', of: [] }; })).toEqual(['row "Abyssal whip": the requirement all needs a list of requirements']);
    expect(problemsOf('Abyssal whip', (row) => { row.requires = { t: 'qp', points: 5 }; })).toEqual(['row "Abyssal whip": an item asks for levels, a combat level and quests, not for "qp"']);
    expect(problemsOf('Dragon boots', (row) => { row.requires = { t: 'all', of: [row.requires, structuredClone(row.requires)] }; })).toEqual(['row "Dragon boots": defence 60 stands twice']);
    expect(problemsOf('Climbing boots', (row) => { row.requires.state = 'done'; })).toEqual(['row "Climbing boots": a quest requirement names its quest, started, partial or completed']);
    expect(problemsOf('Climbing boots', () => {}, { questNames: QUESTS.filter((quest) => quest !== 'Death Plateau') })).toEqual(['row "Climbing boots": the quest "Death Plateau" is no quest of the quest bucket or the quest list']);
  });

  it('every sentence stands on its page and names every level and quest of its row', () => {
    expect(problemsOf('Abyssal whip', (row) => { row.sentence = 'It requires 70 Attack to wield.'; })).toEqual(['row "Abyssal whip": the page "Abyssal whip" does not hold its sentence']);
    expect(problemsOf('Heavy ballista', (row) => { row.note = 'Nothing more is asked.'; })).toEqual(['row "Heavy ballista": the page "Heavy ballista" does not hold its note']);
    expect(problemsOf('Abyssal whip', (row) => { row.page = 'Whip'; })).toEqual(['row "Abyssal whip": its page "Whip" is not saved']);
    // A level that is a part of another number is not named by it, nor is a skill that is not there.
    expect(problemsOf('Abyssal whip', (row) => { row.requires.level = 7; })).toEqual(['row "Abyssal whip": its sentence does not name attack 7']);
    expect(problemsOf('Abyssal whip', (row) => { row.requires.skill = 'strength'; })).toEqual(['row "Abyssal whip": its sentence does not name strength 70']);
    expect(problemsOf('Dragon dagger', (row) => { row.requires.of[1].quest = 'Grim Tales'; })).toEqual(['row "Dragon dagger": its sentence does not name the quest "Grim Tales"']);
    expect(problemsOf('Black mask', (row) => { row.requires.of[2].level = 41; })).toEqual(['row "Black mask": its sentence does not name combat level 41']);
  });

  it('every name is one the item index knows, by its name or by its page, where the index is whole', () => {
    const empty = { idsOfName: () => [], idsOfPage: () => [] };
    expect(check(shipped, { index: empty, complete: false })).toEqual([]);
    expect(check(shipped, { index: empty })).toHaveLength(398);
    expect(check(shipped, { index: empty })[0]).toBe('row "Abyssal bludgeon": no item of the item index is called "Abyssal bludgeon"');
  });
});
