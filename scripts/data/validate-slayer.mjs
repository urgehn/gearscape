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
// Last come the problems, each on its own line, and "N problems". The script exits with 1 when
// there is one. Nothing is fetched and nothing is written.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCatalogue } from '../../src/shared/bosses/catalogue.js';
import { mergeAttributes, normaliseMonsterRows } from '../../src/shared/bosses/monsters.js';
import { validateSlayerAliases } from '../../src/shared/data/validate.js';
import { resolveGroups } from '../../src/shared/items/wikiIndex.js';
import { buildConditionIndex } from '../../src/shared/setup/conditions.js';
import { parsePage } from '../../src/shared/setup/page.js';
import { createSlayerCatalogue } from '../../src/shared/slayer/catalogue.js';
import { buildTaskLookups, currentTask, resolveTask, taskKey } from '../../src/shared/slayer/taskName.js';
import { pageEntries } from './check-parsers.mjs';
import { loadSaved, savedRoot } from './saved.mjs';
import { readTables, savedData } from './validate-curated.mjs';

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/shared/data');

// The tables under the names src/shared/data/index.js gives them, each with its file.
const FILES = {
  slayerTaskAliases: 'slayer-task-aliases.json',
  bossKeys: 'boss-keys.json',
};
// The two lists of task names, as the count lines call them.
const LISTS = [['runelite', 'RuneLite'], ['exporter', 'exporter']];

// → { slayerTaskAliases, bossKeys }: the tables a task name is read with, as a script gets
// them: read from their files.
export function readSlayerTables(dir = DATA_DIR) {
  return Object.fromEntries(
    Object.entries(FILES).map(([name, file]) => [name, JSON.parse(readFileSync(path.join(dir, file), 'utf8'))]),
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

// → every problem of the Slayer tables, each with the file it is in.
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
  };
  return Object.entries(found).flatMap(([name, problems]) => problems.map((problem) => `${FILES[name]}: ${problem}`));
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

  const env = {
    index,
    groups: resolveGroups(tables.wikiGroups, equipment, tables.itemEquivalents),
    conditionIndex: buildConditionIndex(tables.itemConditions, index),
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

function main(argv) {
  const tables = readSlayerTables();
  const saved = loadSaved(savedRoot(argv));
  const data = slayerData(saved);

  const { lines, counts } = nameReport(tables, data);
  for (const line of [...lines, ...counts]) console.log(line);
  const { catalogue, attributes } = savedCatalogue(saved, { ...readTables(), ...tables });
  const tiers = tierReport(catalogue, attributes);
  for (const line of [...tiers.lines, ...tiers.totals]) console.log(line);
  const problems = [...slayerProblems(tables, data), ...tiers.problems];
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
