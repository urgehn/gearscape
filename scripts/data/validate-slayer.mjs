// Checks the curated Slayer tables of src/shared/data against the whole saved wiki data (plan
// section 2), with the validators the tests run against the Slayer fixtures:
//
//   node scripts/data/validate-slayer.mjs --saved <dir>
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout).
//
// The alias table (slayer-task-aliases.json) is held against the Slayer categories of the
// monster data, the wiki's task pages and every task name the game can give: the 152 names of
// RuneLite's Slayer plugin and the 131 of the Account Data Exporter. The script prints one line
// for each name that needs a row of the table, with how the app reads it, then how the names of
// each list resolve.
//
// Then the Slayer catalogue is built over the saved data as the app builds it from its
// datasets, and the script prints the tier of every entry with the attribute its monsters share
// and the bosses and special monsters it offers, and four totals: the entries by tier, the
// entries one of whose choices is the wiki's own table for the task (plan question Q3), the
// entries with a choice, and the entries with a shared attribute together with where the
// attributes were read ("bucket" once the monster rows are saved with them, else "calculator").
//
// Then the table of required items (slayer-required-items.json) is held against the wiki. Each
// row says where it was checked, and the script looks for it there (amendment 11.5): on the
// saved page "Slayer equipment", whose table must name an item of the row in a line that links
// a monster of the row or its category; else in the saved lead of one of the row's monsters,
// which must hold the name of one of its items; else nowhere. It prints one line per row with
// what it found and where, how many rows it found on each, and under "needs a person" the rows
// it found nowhere, with the pages they name. A row that says another place than the script
// finds is a problem, and so is a required row that is found nowhere. The page is trusted only
// while it has one table of at least 35 rows whose Earmuffs row links Banshee.
//
// Last come the problems, each on its own line, and "N problems". The script exits with 1 when
// there is one. Nothing is fetched and nothing is written.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCatalogue } from '../../src/shared/bosses/catalogue.js';
import { mergeAttributes, normaliseMonsterRows } from '../../src/shared/bosses/monsters.js';
import { wikiTables } from '../../src/shared/bosses/wikiTable.js';
import { validateSlayerAliases, validateSlayerCombatClasses, validateSlayerRequired } from '../../src/shared/data/validate.js';
import { resolveGroups } from '../../src/shared/items/wikiIndex.js';
import { buildConditionIndex } from '../../src/shared/setup/conditions.js';
import { buildClassIndex } from '../../src/shared/setup/inventory.js';
import { parsePage } from '../../src/shared/setup/page.js';
import { findTemplates, plainText, stripInert, topLevel } from '../../src/shared/setup/wikitext.js';
import { createSlayerCatalogue } from '../../src/shared/slayer/catalogue.js';
import { buildTaskLookups, currentTask, resolveTask, taskKey } from '../../src/shared/slayer/taskName.js';
import { pageEntries } from './check-parsers.mjs';
import { STRIP_KEYS, withEvidence } from './evidence.mjs';
import { loadSaved, savedRoot } from './saved.mjs';
import { readTables, savedData } from './validate-curated.mjs';

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/shared/data');

// The tables under the names src/shared/data/index.js gives them, each with its file.
const FILES = {
  slayerTaskAliases: 'slayer-task-aliases.json',
  bossKeys: 'boss-keys.json',
  slayerRequiredItems: 'slayer-required-items.json',
  slayerCombatClasses: 'slayer-combat-classes.json',
};
// The two lists of task names, as the count lines call them.
const LISTS = [['runelite', 'RuneLite'], ['exporter', 'exporter']];

// The wiki page whose table lists the equipment of the Slayer skill, and what it must hold to
// be trusted (amendment 3.4).
const EQUIPMENT_PAGE = 'Slayer equipment';
const MIN_TABLE_ROWS = 35;
const TRUSTED_BY = { item: 'Earmuffs', link: 'Banshee' };
// The templates the table names an item with; `pic` is the item it is pictured by.
const ITEM_TEMPLATES = ['plinkt', 'plinkp'];

// → { slayerTaskAliases, bossKeys, slayerRequiredItems, slayerCombatClasses }: the Slayer tables
// and the boss table a task name is read with, as a script gets them. The combat-classes table
// ships without its quotes (licensing "2A"); they are put back from the evidence sidecar
// (scripts/data/evidence.mjs), since combatClassProblems() holds them to the saved task pages.
export function readSlayerTables(dir = DATA_DIR) {
  return Object.fromEntries(
    Object.entries(FILES).map(([name, file]) => {
      const table = JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
      return [name, STRIP_KEYS[file] ? withEvidence(file, table) : table];
    }),
  );
}

// saved: from loadSaved(). → { categories, taskPageTitles, taskNames: { runelite, exporter } }:
// what the tables are checked against, the categories through the normaliser of the app.
export function slayerData(saved) {
  return {
    categories: normaliseMonsterRows(saved.monsterRows).categories,
    taskPageTitles: saved.taskTitles,
    taskNames: { runelite: saved.rlTaskNames, exporter: saved.exporterTaskNames },
  };
}

// The boss-task names of the boss table, each once.
const bossTaskNames = (bossKeys) => [...new Set(bossKeys.rows.map((row) => row.slayerTaskName).filter((name) => typeof name === 'string'))];

// How the app reads a task of that name, asked of the resolver the app uses. The amount stands
// for a task that is under way.
function resolved(name, lookups) {
  return resolveTask(currentTask({ task: name, amount: 1 }), lookups);
}

// tables: from readSlayerTables(). data: { categories, taskNames: { runelite, exporter } }.
// → { lines, counts }
// lines: one for each name that is neither a boss task nor a category, in the order the lists
// first hold it: the category its row leads to with the row's basis, or that it resolves to
// nothing, and the lists that have the name.
// counts: one line per list: how many of its names are a boss task, the task "Boss", a category,
// reached through a row, or (when there is one) nothing.
export function nameReport(tables, { categories, taskNames }) {
  const lookups = buildTaskLookups({ bossKeys: tables.bossKeys, categories, aliases: tables.slayerTaskAliases });
  const basisOf = new Map(tables.slayerTaskAliases.categories.map((row) => [taskKey(row.task), row.basis]));

  const needing = new Map(); // task key → { name, to, in: [list label] }
  const counts = LISTS.map(([list, label]) => {
    const names = taskNames[list];
    const tally = { boss: 0, bossUnnamed: 0, category: 0, alias: 0, unknown: 0 };
    for (const name of names) {
      const task = resolved(name, lookups);
      const kind = task.kind === 'category' ? task.via : task.kind;
      tally[kind] += 1;
      if (kind !== 'alias' && kind !== 'unknown') continue;

      const key = taskKey(name);
      const to = kind === 'alias' ? `${task.category}   (${basisOf.get(key)}; ` : 'nothing: it needs a row   (';
      if (!needing.has(key)) needing.set(key, { name, to, in: [] });
      if (!needing.get(key).in.includes(label)) needing.get(key).in.push(label);
    }
    const parts = [
      `${tally.boss} boss tasks`,
      ...(tally.bossUnnamed > 0 ? [`${tally.bossUnnamed} Boss`] : []),
      `${tally.category} categories`,
      `${tally.alias} aliases`,
      ...(tally.unknown > 0 ? [`${tally.unknown} unknown`] : []),
    ];
    return `${names.length} ${label} names: ${parts.join(', ')}`;
  });

  return { lines: [...needing.values()].map((entry) => `${entry.name} → ${entry.to}${entry.in.join(', ')})`), counts };
}

// → every problem of the alias table and of the table of combat classes, each with the file it
// is in; requiredProblems() and requiredReport() have those of the table of required items, and
// combatClassProblems() holds the quotes of the combat classes against the pages.
// complete says whether the categories and the task pages are whole, so that a name one of
// them lacks is a problem; a slice of the data lacks some.
export function slayerProblems(tables, { categories, taskPageTitles, taskNames }, { complete = true } = {}) {
  const found = {
    slayerTaskAliases: validateSlayerAliases(tables.slayerTaskAliases, {
      categories,
      taskPageTitles,
      taskNames: LISTS.flatMap(([list]) => taskNames[list]),
      bossTaskNames: bossTaskNames(tables.bossKeys),
      complete,
    }),
    slayerCombatClasses: validateSlayerCombatClasses(tables.slayerCombatClasses, { categories, complete }),
  };
  return Object.entries(found).flatMap(([name, problems]) => problems.map((problem) => `${FILES[name]}: ${problem}`));
}

// table: slayer-combat-classes.json. pages: Map<title, wikitext> of the saved task pages.
// → [string]: a row whose page is not saved, or does not hold its quote as plain text (case and
// spaces ignored), each with the file it is in.
export function combatClassProblems(table, pages) {
  const key = (text) => text.toLowerCase().replace(/\s+/g, '');
  return listOf(table?.rows).flatMap((row, at) => {
    const text = pages.get(row?.page);
    const where = `${FILES.slayerCombatClasses}: row ${at + 1}: `;
    if (typeof text !== 'string') return [`${where}the page "${row?.page}" is not saved`];
    return key(plainText(text)).includes(key(String(row.quote ?? ''))) ? [] : [`${where}the page "${row.page}" does not hold the quote`];
  });
}

// The monster rows of the saved data with their attributes, as the loader of the monsters
// dataset leaves them: from the bucket when it was saved with the field, else filled in from
// the calculator's monsters, else not known. → { rows, categories, attributes }, attributes
// naming the source: 'bucket', 'calculator' or 'not known'.
function savedMonsters(saved) {
  const { rows, categories } = normaliseMonsterRows(saved.monsterRowsWithAttributes ?? saved.monsterRows);
  if (rows.some((row) => row.attributes !== null)) return { rows, categories, attributes: 'bucket' };
  if (!Array.isArray(saved.dpsMonsters)) return { rows, categories, attributes: 'not known' };
  return { rows: mergeAttributes(rows, saved.dpsMonsters), categories, attributes: 'calculator' };
}

// saved: from loadSaved(). tables: the curated tables under the names of src/shared/data/index.js
// (readTables() and readSlayerTables() together). items: { equipment, index }, the equipment
// data and the wiki item index; left out, they are read from the saved data.
// → { catalogue: SlayerCatalogue, attributes }: the Slayer catalogue over the saved data, built
// from what the app's datasets would hold: every gear page with its bucket tables, the 85 task
// pages with their text (those that are gear pages from the gear pages), the boss catalogue
// over the same pages and rows. attributes: where the monster attributes came from.
export function savedCatalogue(saved, tables, items = savedData(saved)) {
  const { equipment, index } = items;
  const { rows, categories, attributes } = savedMonsters(saved);

  const gear = new Map(pageEntries(saved).map((entry) => [entry.title, entry]));
  const textOf = (title) => saved.taskPages.get(title) ?? saved.pages.get(title) ?? null;
  const slayerTasks = {
    titles: [...saved.taskTitles],
    listAt: null,
    pages: Object.fromEntries(saved.taskTitles.map((title) => {
      const page = textOf(title);
      return [title, { title, revid: null, timestamp: page?.timestamp ?? null, content: page?.content ?? null, checkedAt: null, stale: false }];
    })),
  };
  // A gear page with its tables; else a task page that has its text, as a page without tables.
  const parsed = new Map();
  const pages = (title) => {
    if (!parsed.has(title)) {
      const task = Object.hasOwn(slayerTasks.pages, title) && typeof slayerTasks.pages[title].content === 'string' ? { ...slayerTasks.pages[title], tables: [] } : null;
      const entry = gear.get(title) ?? task;
      parsed.set(title, entry ? parsePage(entry) : null);
    }
    return parsed.get(title);
  };

  const groups = resolveGroups(tables.wikiGroups, equipment, tables.itemEquivalents);
  const env = {
    index,
    groups,
    conditionIndex: buildConditionIndex(tables.itemConditions, index, tables.equipmentSets, groups),
    variantRules: tables.variantRules ?? null,
    categories,
  };
  const { bosses } = buildCatalogue({ bossKeys: tables.bossKeys, pages: (title) => (gear.has(title) ? pages(title) : null), monsters: rows, env });
  const catalogue = createSlayerCatalogue({
    monsters: rows,
    categories,
    slayerTasks,
    gearTitles: [...gear.keys()],
    pages,
    bosses,
    aliases: tables.slayerTaskAliases,
    env,
    // The monster pages the wiki marks as gone, where the tables hold the list of travel pages
    // (build-travel-pages.mjs reads the catalogue without it, as it makes the list).
    gonePages: tables.travelPages?.goneMonsterPages ?? null,
  });
  return { catalogue, attributes };
}

// catalogue: a SlayerCatalogue. attributes: where its monster attributes came from, as
// savedCatalogue() names it.
// → { lines, totals, problems }
// lines: one per entry, in the order of the data: 'T2  Blue Dragons [dragon]  →  Vorkath (boss):
// wiki setup'. The attribute stands only where every row is known to carry it; the choices are
// named by their labels, and the one that is the wiki's own table for the task is marked.
// totals: the entries by tier; the entries with such a choice and no table on their own task
// page (plan question Q3); the entries with a choice; the entries with a shared attribute.
// problems: what the catalogue reports, and every entry without an activity.
export function tierReport(catalogue, attributes) {
  const entries = catalogue.categories.map((category) => catalogue.entry(category));
  const count = (test) => entries.filter(test).length;

  const lines = entries.map((entry) => {
    const choices = entry.specials.map((special) => `${special.label}${special.own ? " (the task's own table)" : ''}`);
    return `${entry.tier}  ${entry.category}${entry.attribute === null ? '' : ` [${entry.attribute}]`}${choices.length > 0 ? `  →  ${choices.join(' | ')}` : ''}`;
  });
  const own = entries.filter((entry) => entry.ownTable).map((entry) => entry.category);
  const totals = [
    `entries ${entries.length}: ${['T1', 'T2', 'T3'].map((tier) => `${tier} ${count((entry) => entry.tier === tier)}`).join(', ')}`,
    `the wiki's own table is a choice (Q3): ${own.length > 0 ? own.join(', ') : 'none'}`,
    `with a special: ${count((entry) => entry.specials.length > 0)}`,
    `with a shared attribute: ${count((entry) => entry.attribute !== null)} (${attributes})`,
  ];
  const problems = [
    ...catalogue.problems,
    ...entries.filter((entry) => entry.activity === null).map((entry) => `the category "${entry.category}" has no activity`),
  ].map((problem) => `slayer catalogue: ${problem}`);
  return { lines, totals, problems };
}

// A name as a link of the table and a monster or a category of a row are compared: without
// regard to case, spaces and a final "s". "Rock slug" is the monster Rockslug, "Mutated
// Zygomite" the category Mutated Zygomites.
const linkKey = (name) => name.toLowerCase().replace(/[\s_]+/g, '').replace(/s$/, '');
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// wikitext: the page "Slayer equipment". → its table, one entry per table row:
// [{ items: [string], pics: [string], links: [string] }], the items its item templates name,
// the items those templates picture them by, and the pages its last cell links. null when the
// page is not to be trusted: anything but one table of at least 35 rows whose Earmuffs row
// links Banshee.
export function slayerEquipmentRows(wikitext) {
  const tables = wikiTables(stripInert(wikitext)).filter((table) => table.rows.length >= MIN_TABLE_ROWS);
  if (tables.length !== 1) return null;

  const rows = tables[0].rows.map((cells) => {
    const named = cells.flatMap((cell) => findTemplates(cell, ITEM_TEMPLATES));
    return {
      items: named.map((template) => template.positional[0]).filter((item) => typeof item === 'string' && item !== ''),
      pics: named.map((template) => template.named.pic).filter((pic) => typeof pic === 'string' && pic !== ''),
      links: topLevel(cells.at(-1) ?? '').filter((piece) => piece.kind === 'link').map((piece) => piece.target),
    };
  });
  const trusted = rows.some((row) => row.items.some((item) => sameName(item, TRUSTED_BY.item)) && row.links.some((link) => linkKey(link) === linkKey(TRUSTED_BY.link)));
  return trusted ? rows : null;
}

// A row is read as far as it is one: what is wrong with a row is for the validator to say, and
// the check of the wiki pages must not stop at it.
const listOf = (value) => (Array.isArray(value) ? value : []);
const textsOf = (value) => listOf(value).filter((entry) => typeof entry === 'string');
const waysOf = (row) => listOf(row?.ways).filter((way) => way !== null && typeof way === 'object');
const entriesOf = (list) => listOf(list).filter((entry) => entry !== null && typeof entry === 'object');

// The entries of a row that name an item: of every way, and for a weapon row of every class
// and of its ammunition. A class and a reminder name none.
function itemEntries(row) {
  const lists = waysOf(row).flatMap((way) => [way.anyOf, way.byClass?.melee, way.byClass?.ranged?.ammo, way.byClass?.magic]);
  return lists.flatMap(entriesOf).filter((entry) => typeof entry.item === 'string');
}

// The gate sets of the sets table (equipment-sets.json) by id, as the table writes them: the sets
// a row of required items can ask for. {} without the table.
function gateSetsOf(tables) {
  const sets = tables?.equipmentSets?.sets;
  if (sets === null || typeof sets !== 'object') return {};
  return Object.fromEntries(Object.entries(sets).filter(([, set]) => set !== null && typeof set === 'object' && set.kind === 'gate'));
}

// The item names of the pieces of the sets a row asks for. sets: the gate sets of the sets table.
function pieceNames(row, sets) {
  const pieces = waysOf(row).filter((way) => way.kind === 'set').flatMap((way) => listOf(sets?.[way.set]?.pieces));
  return pieces.flatMap((piece) => textsOf(piece?.anyOf ?? Object.values(piece?.byClass ?? {}).flat()));
}

// The sentence of a text that holds the position `at`.
function sentenceAt(text, at) {
  const from = text.lastIndexOf('. ', at);
  const to = text.indexOf('. ', at);
  return text.slice(from === -1 ? 0 : from + 2, to === -1 ? text.length : to + 1).trim();
}

// row: a row of the required-items table. tableRows: from slayerEquipmentRows(). leads:
// Map<page title, wikitext> of the saved lead sections. monsterRows: [MonsterRow]. sets: the
// gate sets of the sets table. → where the wiki states the row, the first that holds:
//   { checked: 'slayerEquipment', page: 'Slayer equipment', item, link }   a table row names an
//       item of the row, or pictures a piece of its set, and its last cell links a monster of
//       the row; item: that item as the table names it (for a set, the name the table gives the
//       row it pictures the piece in), link: the link as written
//   { checked: 'lead', page, item, quote }   the lead of a monster page of the row holds the
//       name of an item of the row, or the words of its reminder; quote: the sentence
//   { checked: 'unverified', page: null, item: null }
// An item of the row is the `item` of an entry, also behind its version ("Lit bug lantern"). A
// monster of the row is one of its `monsters`; for a row without them, a monster page of one of
// its categories, and on the table also the category itself.
export function checkedOn(row, { tableRows, leads, monsterRows, sets }) {
  const categories = textsOf(row?.categories);
  const limitedTo = Array.isArray(row?.monsters) ? textsOf(row.monsters) : null;
  const pagesOf = (category) => monsterRows.filter((monster) => textsOf(monster?.categories).some((own) => sameName(own, category))).map((monster) => monster.page);
  const pages = [...new Set(limitedTo ?? categories.flatMap(pagesOf))];

  const entries = itemEntries(row);
  const names = entries.flatMap((entry) => [entry.item, ...(typeof entry.version === 'string' ? [`${entry.version} ${entry.item}`] : [])]);
  const pieces = pieceNames(row, sets);
  const monsters = new Set([...pages, ...(limitedTo ? [] : categories)].map(linkKey));
  for (const tableRow of tableRows) {
    const item = tableRow.items.find((own) => names.some((name) => sameName(own, name)));
    const pictured = tableRow.pics.some((pic) => pieces.some((piece) => sameName(pic, piece)));
    const link = tableRow.links.find((target) => monsters.has(linkKey(target)));
    if ((item !== undefined || pictured) && link !== undefined) return { checked: 'slayerEquipment', page: EQUIPMENT_PAGE, item: item ?? tableRow.items[0], link };
  }

  // What a reader of the lead sees: the infobox and what a comment hides are no part of it.
  const reminders = waysOf(row).flatMap((way) => entriesOf(way.anyOf)).map((entry) => entry.find).filter((find) => typeof find === 'string' && find.trim() !== '');
  const words = [...entries.map((entry) => entry.item), ...pieces, ...reminders];
  for (const page of pages.filter((title) => typeof leads.get(title) === 'string')) {
    const text = plainText(stripInert(leads.get(page)));
    const found = words.map((word) => ({ word, at: text.toLowerCase().indexOf(word.toLowerCase()) })).find(({ at }) => at !== -1);
    if (found) return { checked: 'lead', page, item: found.word, quote: sentenceAt(text, found.at) };
  }
  return { checked: 'unverified', page: null, item: null };
}

const CHECKED = [['slayerEquipment', 'on Slayer equipment'], ['lead', 'on a lead'], ['unverified', 'unverified']];

// tables: the curated tables; slayerRequiredItems and the gate sets of equipmentSets are read.
// data: { equipmentPage: the wikitext of "Slayer equipment" or null, leads, monsterRows }.
// → { lines, total, needsPerson, problems }
// lines: one per row, what was found and where: 'row 1: Slayer equipment: the row of Earmuffs
// links Banshee' / 'row 4: the lead of Smoke devil: "A slayer helmet, …"' / 'row 28: neither
// the page Slayer equipment nor a saved lead'.
// total: '21 on Slayer equipment, 8 on a lead, 1 unverified'.
// needsPerson: one line per row found on neither, with its strength, its categories and the
// pages it names: no script can check it.
// problems, each with the file: a row whose `checked` is not what was found, and a required
// row that was found on neither. A page that is not trusted is the one problem, and nothing
// else is said: { lines: [], total: null, needsPerson: [] }.
export function requiredReport(tables, { equipmentPage, leads, monsterRows }) {
  const tableRows = slayerEquipmentRows(equipmentPage);
  if (tableRows === null) {
    const trust = `it must hold one table of at least ${MIN_TABLE_ROWS} rows whose ${TRUSTED_BY.item} row links ${TRUSTED_BY.link}`;
    return { lines: [], total: null, needsPerson: [], problems: [`${EQUIPMENT_PAGE}: the saved page is not trusted: ${trust}`] };
  }

  const sources = { tableRows, leads, monsterRows, sets: gateSetsOf(tables) };
  const rows = listOf(tables.slayerRequiredItems?.rows).filter((row) => row !== null && typeof row === 'object');
  const found = rows.map((row) => ({ row, on: checkedOn(row, sources) }));
  const lines = found.map(({ row, on }) => {
    if (on.checked === 'slayerEquipment') return `row ${row.id}: ${on.page}: the row of ${on.item} links ${on.link}`;
    if (on.checked === 'lead') return `row ${row.id}: the lead of ${on.page}: "${on.quote}"`;
    return `row ${row.id}: neither the page ${EQUIPMENT_PAGE} nor a saved lead`;
  });
  const nowhere = found.filter(({ on }) => on.checked === 'unverified').map(({ row }) => row);
  const problems = found.flatMap(({ row, on }) => [
    ...(row.checked === on.checked ? [] : [`row ${row.id}: checked says ${row.checked}, the wiki pages say ${on.checked}`]),
    ...(on.checked === 'unverified' && row.strength === 'required' ? [`row ${row.id}: is required, and neither ${EQUIPMENT_PAGE} nor a saved lead states it`] : []),
  ]);

  return {
    lines,
    total: CHECKED.map(([checked, label]) => `${found.filter(({ on }) => on.checked === checked).length} ${label}`).join(', '),
    needsPerson: nowhere.map((row) => `row ${row.id} (${row.strength}; ${textsOf(row.categories).join(', ')}): ${textsOf([row.source].flat()).join(', ')}`),
    problems: problems.map((problem) => `${FILES.slayerRequiredItems}: ${problem}`),
  };
}

// saved: from loadSaved(). tables: the curated tables under the names of src/shared/data/index.js.
// items: { equipment, index, questNames }; left out, they are read from the saved data.
// → { categories, monsterRows, index, equipment, questNames, classIndex, equipmentPage, leads }:
// what the table of required items is checked against. monsterRows through the normaliser of
// the app; equipmentPage: the wikitext of "Slayer equipment", null when it is not saved; leads:
// Map<title, wikitext> of the saved lead sections, a page that was asked for under another
// title under both.
export function requiredData(saved, tables, items = savedData(saved)) {
  const { rows, categories } = normaliseMonsterRows(saved.monsterRows);
  const leads = new Map([...saved.leadPages].map(([title, page]) => [title, page.content]));
  for (const { from, to } of saved.leadRedirects ?? []) {
    if (leads.has(to) && !leads.has(from)) leads.set(from, leads.get(to));
  }
  return {
    categories,
    monsterRows: rows,
    index: items.index,
    equipment: items.equipment,
    questNames: items.questNames ?? null,
    classIndex: buildClassIndex(tables.consumableClasses, items.index),
    equipmentPage: saved.sourcePages.get(EQUIPMENT_PAGE)?.content ?? null,
    leads,
  };
}

// tables: the curated tables. data: from requiredData(). → every problem validateSlayerRequired()
// finds in the table of required items, each with the file. The sets, with the slots of their
// pieces, are the gate sets of the sets table, the boss tasks those of the boss table.
// complete says whether the categories and the monster rows are whole.
export function requiredProblems(tables, data, { complete = true } = {}) {
  const sets = Object.entries(gateSetsOf(tables));
  const slotsOf = (pieces) => (Array.isArray(pieces) ? pieces : []).map((piece) => piece?.slot).filter((slot) => typeof slot === 'string');
  return validateSlayerRequired(tables.slayerRequiredItems, {
    categories: data.categories,
    monsterRows: data.monsterRows,
    index: data.index,
    equipment: data.equipment,
    classIndex: data.classIndex,
    setIds: sets.map(([id]) => id),
    setSlots: Object.fromEntries(sets.map(([id, set]) => [id, slotsOf(set?.pieces)])),
    bossTaskNames: bossTaskNames(tables.bossKeys),
    questNames: data.questNames,
    complete,
  }).map((problem) => `${FILES.slayerRequiredItems}: ${problem}`);
}

function main(argv) {
  const tables = readSlayerTables();
  const curated = { ...readTables(), ...tables };
  const saved = loadSaved(savedRoot(argv));
  const data = slayerData(saved);
  const items = savedData(saved);

  const { lines, counts } = nameReport(tables, data);
  for (const line of [...lines, ...counts]) console.log(line);
  const { catalogue, attributes } = savedCatalogue(saved, curated, items);
  const tiers = tierReport(catalogue, attributes);
  for (const line of [...tiers.lines, ...tiers.totals]) console.log(line);

  const required = requiredData(saved, curated, items);
  const report = requiredReport(curated, required);
  for (const line of report.lines) console.log(line);
  if (report.total !== null) console.log(report.total);
  if (report.needsPerson.length > 0) console.log('needs a person:');
  for (const line of report.needsPerson) console.log(`  ${line}`);

  const taskTexts = new Map([...saved.pages, ...saved.taskPages].map(([title, page]) => [title, page.content]));
  const problems = [
    ...slayerProblems(tables, data), ...combatClassProblems(tables.slayerCombatClasses, taskTexts),
    ...tiers.problems, ...requiredProblems(curated, required), ...report.problems,
  ];
  for (const problem of problems) console.log(problem);
  console.log(`${problems.length} problems`);
  if (problems.length > 0) process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
