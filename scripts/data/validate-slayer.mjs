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
// each list resolve, each problem on its own line and "N problems". It exits with 1 when there
// is one. Nothing is fetched and nothing is written.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normaliseMonsterRows } from '../../src/shared/bosses/monsters.js';
import { validateSlayerAliases } from '../../src/shared/data/validate.js';
import { buildTaskLookups, currentTask, resolveTask, taskKey } from '../../src/shared/slayer/taskName.js';
import { loadSaved, savedRoot } from './saved.mjs';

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

function main(argv) {
  const tables = readSlayerTables();
  const data = slayerData(loadSaved(savedRoot(argv)));

  const { lines, counts } = nameReport(tables, data);
  for (const line of [...lines, ...counts]) console.log(line);
  const problems = slayerProblems(tables, data);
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
