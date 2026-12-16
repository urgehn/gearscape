// The curated tables with the wiki prose put back from the evidence sidecar, for the tests that
// hold a table to its own quotes, sentences and notes. The bundle (src/shared/data/index.js) ships
// the tables stripped (licensing remediation "2A"); scripts/data/evidence.mjs keeps the prose out of
// band and restores it here, so a validator runs against the same whole table it always did.
import { STRIP_KEYS, withEvidence } from '../../../scripts/data/evidence.mjs';
import { tables as bundled } from '../../../src/shared/data/index.js';

// The shipped file each prose-bearing table lives in, by the name index.js gives it.
const FILE_OF = Object.freeze({
  bossPrayers: 'boss-prayers.json',
  equipmentSets: 'equipment-sets.json',
  itemConditions: 'item-conditions.json',
  milestones: 'milestones.json',
  skilling: 'skilling.json',
  slayerCombatClasses: 'slayer-combat-classes.json',
  transports: 'transports.json',
  wearRequirements: 'wear-requirements.json',
});

// One table by its index.js name, with its prose restored (a table without prose is returned as it
// ships). A fresh object every call, so a test can doctor it.
export function fullTable(name) {
  const file = FILE_OF[name];
  return file && STRIP_KEYS[file] ? withEvidence(file, bundled[name]) : structuredClone(bundled[name]);
}

// The whole { bossKeys, wikiGroups, … } object with every table's prose restored.
export function fullTables() {
  return Object.fromEntries(Object.keys(bundled).map((name) => [name, fullTable(name)]));
}
