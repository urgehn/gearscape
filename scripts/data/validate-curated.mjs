// Checks the seven curated item tables of src/shared/data against the whole saved wiki data
// (plan section 2), with the validators the tests run against the fixture slices:
//
//   node scripts/data/validate-curated.mjs --saved <dir>
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout). Prints
// each problem on its own line, then "N problems", and exits with 1 when there is one. Run it
// after a table was edited and after the saved data was renewed: an item the wiki renamed
// shows up here as a name without an equipment row. Nothing is fetched and nothing is written.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAliases, validateEquipment } from '../../src/main/wiki/equipment.js';
import { parseMapping } from '../../src/main/wiki/prices.js';
import {
  validateConsumableClasses,
  validateItemConditions,
  validateItemEquivalents,
  validateItemSets,
  validatePoweredStaffOrder,
  validateVariantRules,
  validateWikiGroups,
} from '../../src/shared/data/validate.js';
import { buildWikiItemIndex, normaliseItemRows } from '../../src/shared/items/wikiIndex.js';
import { loadSaved, savedRoot } from './saved.mjs';

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/shared/data');

// The tables under the names src/shared/data/index.js gives them, each with its file.
const FILES = {
  wikiGroups: 'wiki-groups.json',
  itemConditions: 'item-conditions.json',
  itemEquivalents: 'item-equivalents.json',
  variantRules: 'variant-rules.json',
  poweredStaffOrder: 'powered-staff-order.json',
  consumableClasses: 'consumable-classes.json',
  itemSets: 'item-sets.json',
};

// → { wikiGroups, itemConditions, … }: the seven tables as a script gets them, read from their files.
export function readTables(dir = DATA_DIR) {
  return Object.fromEntries(
    Object.entries(FILES).map(([name, file]) => [name, JSON.parse(readFileSync(path.join(dir, file), 'utf8'))]),
  );
}

// → { equipment, aliases, questNames, index }: what the tables are checked against, taken from
// the saved data through the parsers of the app, so the wiki item index is the one the app builds.
export function savedData(saved) {
  const equipment = validateEquipment(saved.equipment);
  const aliases = validateAliases(saved.aliases);
  const index = buildWikiItemIndex({
    itemRows: normaliseItemRows(saved.itemRows).rows,
    equipment,
    aliases,
    mapping: parseMapping(saved.mapping),
  });
  return { equipment, aliases, questNames: saved.quests, index };
}

// → every problem of the seven tables, each with the file it is in.
// complete says whether `index` holds every item, so that every Grand Exchange set must resolve;
// the fixture slices of the tests hold only a few.
export function curatedProblems(tables, { equipment, aliases, questNames, index }, { complete = true } = {}) {
  const found = {
    wikiGroups: validateWikiGroups(tables.wikiGroups, { equipment }),
    itemConditions: validateItemConditions(tables.itemConditions, { equipment, aliases }),
    itemEquivalents: validateItemEquivalents(tables.itemEquivalents, { equipment, wikiGroups: tables.wikiGroups }),
    variantRules: validateVariantRules(tables.variantRules, { questNames }),
    poweredStaffOrder: validatePoweredStaffOrder(tables.poweredStaffOrder, { equipment }),
    consumableClasses: validateConsumableClasses(tables.consumableClasses, { index }),
    itemSets: validateItemSets(tables.itemSets, { index, complete }),
  };
  return Object.entries(FILES).flatMap(([name, file]) => found[name].map((problem) => `${file}: ${problem}`));
}

function main(argv) {
  const problems = curatedProblems(readTables(), savedData(loadSaved(savedRoot(argv))));
  for (const problem of problems) console.log(problem);
  console.log(`${problems.length} problems`);
  if (problems.length > 0) process.exitCode = 1;
}

// Only when run as a script: the tests and build-item-sets.mjs import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
