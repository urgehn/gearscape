// scripts/data/validate-transports.mjs: the table of transport methods held against the saved
// ways and pages (Getting there, D7, D27, R16), run here on doctored copies of the table over
// the travel fixtures: the strategy, task and place pages for the ways, the same pages and the
// saved "Unlockable content" for the quotes, and the item index of the fixture slice. Nothing
// here reads the saved data or the network.
import { describe, expect, it } from 'vitest';
import { bucketSpells, checkTransports, reportLines, transportSections } from '../../scripts/data/validate-transports.mjs';
import { index, questNames, rawPage, taskPages } from '../shared/setup/data.js';
import { sourcePages, spellRows, standInPlacePages, standInSpellRows, strategyPages, travelTaskPages } from '../shared/travel/data.js';
import { fullTable } from '../shared/data/fullTables.js';

// The bundle ships the table stripped of its quotes (licensing "2A"); the script holds every quote
// to its saved page, so the test runs it against the whole table with the quotes put back.
const transports = fullTable('transports');
const WIKI = 'https://oldschool.runescape.wiki/w/';
const UC = 'Unlockable content';

const rowOf = (id) => structuredClone(transports.methods.find((method) => method.id === id));
// The pages of the fixtures hold no Zulrah/Strategies: the table's notWays stand apart (their own test below).
const tableOf = (methods, more = {}) => ({ ...structuredClone(transports), methods, notWays: [], ...more });
const sections = () => transportSections({
  strategyPages: strategyPages(),
  taskPages: [...travelTaskPages(), ...taskPages()],
  placePages: standInPlacePages(),
});
const pages = () => new Map([...strategyPages(), ...travelTaskPages(), ...sourcePages(), ...standInPlacePages()].map((page) => [page.title, page.content]));
const run = (table, more = {}) => checkTransports({ table, index: index(), sections: sections(), pages: pages(), questNames: questNames(), spellRows: null, ...more });
const spell = (name, book, level) => ({
  id: `spell:${name.toLowerCase()}`,
  kind: 'spell',
  name,
  links: [name],
  spellbook: book,
  req: { t: 'all', of: [{ t: 'skill', skill: 'magic', level }] },
  uncharged: null,
  destinations: null,
  sharedBase: false,
  perPlace: false,
  validated: false,
  evidence: [],
  source: `${WIKI}${name.replaceAll(' ', '_')}`,
});
const some = (...patterns) => expect.arrayContaining(patterns.map((pattern) => expect.stringMatching(pattern)));

describe('validate-transports', () => {
  it('reads the ways of every saved section, with where each comes from', () => {
    const all = sections();
    expect(new Set(all.map((section) => section.source))).toEqual(new Set(['strategy', 'place']));
    expect(all.find((section) => section.title === 'Barrows/Strategies')).toMatchObject({ source: 'strategy', heading: 'Transportation' });
    // Slayer task/Drakes is a gear-table page with a section; the other task pages have none.
    expect(all.filter((section) => section.source === 'task').map((section) => section.title)).toEqual([]);
    expect(all.filter((section) => section.title.startsWith('Slayer task/')).map((section) => section.title)).toEqual(['Slayer task/Drakes']);
    expect(all.filter((section) => section.source === 'place').map((section) => section.title)).toEqual(['Test Dungeon', 'Test Cave', 'Test Tower']);
  });

  it('validate-transports: a row no way names is a problem', () => {
    const lost = { ...rowOf('item:games necklace'), id: 'item:test necklace', name: 'Test necklace', links: ['Test necklace'] };
    const { problems } = run(tableOf([rowOf('item:royal seed pod'), lost]));
    expect(problems).toEqual(some(/^item:test necklace: no way of the saved sections names this row$/));
    // The royal seed pod is named by Demonic gorilla's way.
    expect(problems.join('\n')).not.toMatch(/royal seed pod/);
  });

  it('validate-transports: a destination no way names is a problem', () => {
    const { problems } = run(tableOf([rowOf('item:ring of shadows')]));
    // Of the four tablets only Vardorvis' strangled tablet stands in a way of the fixtures.
    expect(problems).toEqual(some(
      /^item:ring of shadows, destination Ghorrock Dungeon: no way of the saved sections names this destination$/,
      /^item:ring of shadows, destination the Lassar Undercity: no way/,
      /^item:ring of shadows, destination the Scar: no way/,
    ));
    expect(problems.join('\n')).not.toMatch(/the Stranglewood/);
  });

  it('validate-transports: lists the transport-like links no row resolves', () => {
    const { report } = run(tableOf([rowOf('item:royal seed pod')]));
    const unresolved = new Map(report.unresolved.map((entry) => [entry.target, entry.count]));
    // A link in the sections of Corporeal Beast, Callisto and King Black Dragon, and one in a place
    // page written for the tests: the games necklace has no row here.
    expect(unresolved.get('Games necklace')).toBe(4);
    expect(unresolved.has('Royal seed pod')).toBe(false);
    // A place is no transport-like link.
    expect(unresolved.has('Barrows')).toBe(false);
    // Most often first.
    const counts = report.unresolved.map((entry) => entry.count);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    // The rule of tablets takes the Barrows tablet, which the slice of items does not hold: it is
    // listed as a link no row resolves, not as one the rule takes.
    expect(report.tablets).toEqual([]);
  });

  it("validate-transports: a spell's level and book differ from the bucket", () => {
    // "Test Teleport" is level 25 on the standard book; "Test Ancient Teleport" 90 on the Ancient one.
    const spells = [spell('Test Teleport', 'Standard', 30), spell('Test Ancient Teleport', 'Lunar', 90), spell('Test Lost Teleport', 'Standard', 1)];
    const { problems } = run(tableOf(spells), { spellRows: standInSpellRows() });
    expect(problems).toEqual(some(
      /^spell:test teleport: the bucket gives level 25, the table 30$/,
      /^spell:test ancient teleport: the bucket gives the Ancient spellbook, the table Lunar$/,
      /^spell:test lost teleport: the bucket has no row of this spell$/,
    ));
    expect(problems.join('\n')).not.toMatch(/test ancient teleport: the bucket gives level/);
    // Without the bucket the books and levels are not held against it.
    expect(run(tableOf([spell('Test Teleport', 'Standard', 30)])).problems.join('\n')).not.toMatch(/bucket/);

    // The rows R1 saved write the book in lower case ("ancient", "arceuus"; the standard book is
    // "normal"): Kharyrll Teleport is Ancient at 66 and Barrows Teleport Arceuus at 83 as the table
    // has them; written as Lunar at 66, Kharyrll differs in its book alone.
    const real = (spells) => run(tableOf(spells), { spellRows: spellRows() }).problems.filter((line) => /bucket/.test(line));
    expect(real([spell('Kharyrll Teleport', 'Ancient', 66), spell('Barrows Teleport', 'Arceuus', 83)])).toEqual([]);
    expect(real([spell('Kharyrll Teleport', 'Lunar', 66)])).toEqual(['spell:kharyrll teleport: the bucket gives the ancient spellbook, the table Lunar']);
    expect(bucketSpells(spellRows()).get('kharyrll teleport')).toEqual({ spellbook: 'Ancient', level: 66, written: 'ancient' });
    // The "Minigame Teleport" row of the bucket is of every book ("all"): no book of the table.
    expect(bucketSpells(spellRows()).get('minigame teleport')).toMatchObject({ spellbook: null, level: 1 });
  });

  it('validate-transports: each entry of notWays begins exactly one way of its page', () => {
    const zulrah = transportSections({ strategyPages: [rawPage('Zulrah/Strategies')] });
    const table = { ...structuredClone(transports), methods: [rowOf('item:ring of dueling')] };
    const zulrahProblems = (doctored) => run(doctored, { sections: [...sections(), ...zulrah] }).problems.filter((line) => line.startsWith('notWays'));
    expect(zulrahProblems(table)).toEqual([]);
    expect(zulrahProblems({ ...table, notWays: [...table.notWays, { page: 'Zulrah/Strategies', starts: 'A bullet the page does not have', why: 'x' }] }))
      .toEqual(['notWays: "A bullet the page does not have" begins 0 ways of Zulrah/Strategies, not one']);
    // "A Zul-andra teleport …", "A Charter ship …" and "An Ornate rejuvenation pool …".
    expect(zulrahProblems({ ...table, notWays: [{ page: 'Zulrah/Strategies', starts: 'A', why: 'x' }] })).toEqual(['notWays: "A" begins 3 ways of Zulrah/Strategies, not one']);
    expect(run(table).problems).toEqual(some(/^notWays: the page Zulrah\/Strategies has no saved section/));
  });

  it('validate-transports: a quote that is not on its page is a problem', () => {
    const seed = rowOf('item:royal seed pod');
    expect(run(tableOf([seed])).problems).toEqual([]);
    seed.evidence = [{ page: UC, quote: 'Royal seed pod||||Monkey Madness I quest' }];
    expect(run(tableOf([seed])).problems).toEqual(some(/^item:royal seed pod: the page "Unlockable content" does not hold the quote given for it$/));
    seed.evidence = [{ page: 'Royal seed pod', quote: 'Monkey Madness II' }];
    expect(run(tableOf([seed])).problems).toEqual(some(/^item:royal seed pod: the page "Royal seed pod" is not saved$/));
  });

  it('validate-transports: a validated row whose quotes do not name a leaf of its req is a problem', () => {
    const seed = rowOf('item:royal seed pod');
    // The quote holds, and names the item but not the quest.
    seed.evidence = [{ page: UC, quote: 'Royal seed pod' }];
    expect(run(tableOf([seed])).problems).toEqual(some(/^item:royal seed pod: no quote names Monkey Madness II$/));
    // A destination is held the same way: its unlock by its quoted words.
    const ring = rowOf('item:ring of shadows');
    ring.destinations[0].req.quoted = 'Strangled tablet from Vardorvis';
    expect(run(tableOf([ring])).problems).toEqual(some(/^item:ring of shadows, destination the Stranglewood: no quote names travel:ring-of-shadows:stranglewood \(Strangled tablet from Vardorvis\)$/));
  });

  it('validate-transports: validated true with a problem is refused', () => {
    // Port Sarim's grown tree with only the quote of its level: the planting is not named.
    const tree = rowOf('system:spirit tree');
    tree.destinations[1].evidence = tree.destinations[1].evidence.filter((entry) => !/Easternmost part of Port Sarim/.test(entry.quote));
    expect(tree.destinations[1].validated).toBe(true);
    expect(run(tableOf([tree])).problems).toEqual(some(/^system:spirit tree, destination Port Sarim: no quote names travel:spirit-tree:port-sarim \(Easternmost part of Port Sarim\)$/));
    // The fairy ring with only its quote of Unlockable content: neither the staff nor the diary is
    // named (the page "Fairy ring" names them).
    const ring = rowOf('system:fairy ring');
    ring.evidence = ring.evidence.filter((entry) => entry.page === UC);
    expect(run(tableOf([ring])).problems).toEqual(some(/^system:fairy ring: no quote names Lumbridge & Draynor elite$/, /^system:fairy ring: no quote names Dramen staff$/));
    // As shipped, both are backed in full.
    expect(run(tableOf([rowOf('system:spirit tree'), rowOf('system:fairy ring')])).problems.filter((line) => /quote/.test(line))).toEqual([]);
    // And the other way: quotes that back every leaf ask for validated: true.
    const seed = rowOf('item:royal seed pod');
    seed.validated = false;
    expect(run(tableOf([seed])).problems).toEqual(some(/^item:royal seed pod: every quote holds and names every leaf, so the row must say validated: true$/));
  });

  it('counts the ways that name a method, by source, and prints counts and the links of note', () => {
    const { report } = run(tableOf([rowOf('item:royal seed pod'), rowOf('item:ring of shadows'), rowOf('system:spirit tree')]));
    expect(report.ways.all).toBeGreaterThan(0);
    expect(report.ways.naming.strategy).toBeGreaterThanOrEqual(3);
    expect(report.ways.naming.task + report.ways.naming.strategy + report.ways.naming.place).toBe(report.ways.naming.all);
    // Sarachnis' player-grown spirit tree names no destination of the row.
    expect(report.noDestination).toEqual(expect.arrayContaining([expect.stringMatching(/^Sarachnis\/Strategies, way \d+: Spirit tree$/)]));
    const lines = reportLines(report);
    expect(lines).toEqual(expect.arrayContaining([expect.stringMatching(/^ways: \d+$/), expect.stringMatching(/^ways naming a method: \d+ \(\d+ %\)$/)]));
    expect(lines.every((line) => typeof line === 'string')).toBe(true);
  });
});
