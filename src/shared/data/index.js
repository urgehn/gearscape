// The curated tables of the Setup Advisor as one object. A table is data a person typed from
// the wiki (or, for item-sets.json, a script built from one wiki page), and each of its rows
// names the page it was read from. validate.js in this folder holds the checks they must pass.
// bossKeys has one row for each boss of the official hiscores, slayerTaskAliases leads a Slayer
// task name to its wiki category and a category to its task page, slayerRequiredItems says what
// the monsters of a category ask of a setup, slayerCombatClasses with what they can be harmed
// where that is not everything; the seven others are about items.
//
// In the app only src/main/index.js imports this file. Pure modules take the table they need
// as an argument and scripts read the JSON files themselves, so both run without a bundler.
// boss-icons.json in this folder is no curated table and is not here: which of RuneLite's icons
// each boss has, written by scripts/data/fetch-boss-icons.mjs and read by the renderer alone
// (components/bossIcon.js).
import bossKeys from './boss-keys.json';
import consumableClasses from './consumable-classes.json';
import itemConditions from './item-conditions.json';
import itemEquivalents from './item-equivalents.json';
import itemSets from './item-sets.json';
import poweredStaffOrder from './powered-staff-order.json';
import slayerCombatClasses from './slayer-combat-classes.json';
import slayerRequiredItems from './slayer-required-items.json';
import slayerTaskAliases from './slayer-task-aliases.json';
import variantRules from './variant-rules.json';
import wikiGroups from './wiki-groups.json';

export const tables = {
  bossKeys,
  wikiGroups,
  itemConditions,
  itemEquivalents,
  variantRules,
  poweredStaffOrder,
  consumableClasses,
  itemSets,
  slayerTaskAliases,
  slayerRequiredItems,
  slayerCombatClasses,
};
