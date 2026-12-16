// Checks the nine curated item tables of src/shared/data, the table of the game's quest names, the
// milestones, the skilling table, the table of what to pray against each boss and the wear requirements
// against the whole saved wiki data (plan section 2), with the validators the tests run against the
// fixture slices:
//
//   node scripts/data/validate-curated.mjs --saved <dir>
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout). Prints
// each problem on its own line, then "N problems", and exits with 1 when there is one. Run it
// after a table was edited and after the saved data was renewed: an item the wiki renamed
// shows up here as a name without an equipment row. Nothing is fetched and nothing is written.
//
// The condition rows that hang on the monster or the place are held against the pages of
// their items, once those are saved (scripts/data/fetch-3a.mjs). Until then the script names
// the rows that are not validated and says that the pages are missing; that is no problem.
//
// The death table (death-items.json, Wilderness plan 5.3) is held to the pages "(broken)", "(l)"
// and "Perdu" of the Wilderness design's saved folder. Without that folder the script says so in
// a line of its own, "death items: the pages are not saved", which is no problem either.
//
// The game's quest names (quest-names.json, stage 3b part 1 plan D28) are held to RuneLite's Quest
// enum, the quest bucket and the quest list saved under stage-3b: every name of the enum must be
// met by a page or a row. Without those files a line says so, "quest names: the enum, the quest
// bucket or the quest list is not saved", and only the table's shape is held.
//
// The sets table (equipment-sets.json, the set alternative plan 5.2) is held to the item data and the
// condition table, and every quote of it to the saved page it names: the set pages of the plan's R1
// and of the Wilderness design's folder, the docs pages of 3a and the gear pages. Without the pages
// of R1 a line says so, "equipment sets: the pages are not saved", and only the figures of its
// effect lines are held to its quotes.
//
// The names the rule of the wiki's order sets apart (order-exceptions.js) and the lesser forms of an item
// (lesser-forms.js) are held to the equipment, and the tables variant-rules.json calls modest, or closes, to
// the saved gear pages.
//
// The milestones (milestones.json, stage 3b part 1 plan 5.5) are held to the saved pages their
// quotes stand on (the lead sections of R5 and R6, the notable quest unlocks of R1, the page
// "Unlockable content" and the sources of Getting there), to the quests of the bucket and the list,
// to the item index, to the Slayer unlocks the Account Data Exporter writes and to the boss table.
// Lines count the rows, the validated rows and the rows by kind, and name the rows that are not
// validated; without the stage-3b pages a line says so, "milestones: the pages are not saved", and
// only the table's shape is held.
//
// The skilling table (skilling.json, stage 3b part 2 plan 3.4) is held to the four answers of
// fetch-3b2.mjs, the gear pages, the docs pages of 3a and the pages of Getting there: every quote
// stands in its page, the axes and the pickaxes are those of the tables of the pages "Axe" and
// "Pickaxe" with their levels and speeds, every item and worn name exists, every place's page has a
// gear table, and every quest is one. Lines count the tools on the page and in the table, the skills
// and the places, and name the tools and places whose level, speed or requirement is null; without the answers a line
// says so, "skilling: the pages are not saved", and the table is held to its own quotes only.
//
// The table of what to pray against each boss (boss-prayers.json, the prayer rulings P2) is held to the
// boss table, a row for every boss once, and every quote of it to the saved page it names (the folder
// stage-3b/prayer-text); the levels src/shared/bosses/prayers.js gives the three protection prayers are
// held to the infoboxes of their pages there. A line counts its rows; without the pages a line says so,
// "boss prayers: the pages are not saved", and only the table's shape and keys are held.
// The wear requirements (wear-requirements.json, stage 3b part 2 plan 3.4) are held to the saved page of
// each item, read by wear-sentences.mjs: every sentence and note stands on it, every level and quest is
// named in the sentence, every name is an item, every title of upgrade-pages.json has a row, and a page
// that is called silent holds no sentence the script reads. Lines count the rows and name those not yet
// reviewed; without the lead sections of the candidates a line says so, "wear requirements: the pages are
// not saved", and only the table's shape is held.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAliases, validateEquipment } from '../../src/main/wiki/equipment.js';
import { parseMapping } from '../../src/main/wiki/prices.js';
import { PRAYERS } from '../../src/shared/bosses/prayers.js';
import { LESSER_FORMS } from '../../src/shared/data/lesser-forms.js';
import { GODS_AT, GOD_ITEMS, ONE_ELEMENT_ITEMS, WORN_AT } from '../../src/shared/data/order-exceptions.js';
import {
  MILESTONE_KINDS,
  toolRows,
  validateBossPrayers,
  validateConsumableClasses,
  validateDeathItems,
  validateEquipmentSets,
  validateItemConditions,
  validateItemEquivalents,
  validateItemSets,
  validateMilestones,
  validatePoweredStaffOrder,
  validateQuestNames,
  validateSkilling,
  validateVariantRules,
  validateWearRequirements,
  validateWikiGroups,
} from '../../src/shared/data/validate.js';
import { buildWikiItemIndex, normaliseItemRows } from '../../src/shared/items/wikiIndex.js';
import { readQuestList } from '../../src/shared/progress/quests.js';
import { normaliseGearBucketRows, parsePage } from '../../src/shared/setup/page.js';
import { STRIP_KEYS, withEvidence } from './evidence.mjs';
import { enumNames, exporterUnlockNames, loadSaved, savedRoot } from './saved.mjs';
import { proposeWear, wearText } from './wear-sentences.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(HERE, '../../src/shared/data');
// The titles of the item pages the Upgrades part asked for (question S5 of fetch-3b2.mjs).
const UPGRADE_PAGES_FILE = path.join(HERE, 'upgrade-pages.json');

// The tables under the names src/shared/data/index.js gives them, each with its file.
const FILES = {
  wikiGroups: 'wiki-groups.json',
  itemConditions: 'item-conditions.json',
  equipmentSets: 'equipment-sets.json',
  itemEquivalents: 'item-equivalents.json',
  variantRules: 'variant-rules.json',
  poweredStaffOrder: 'powered-staff-order.json',
  consumableClasses: 'consumable-classes.json',
  itemSets: 'item-sets.json',
  deathItems: 'death-items.json',
  questNames: 'quest-names.json',
  milestones: 'milestones.json',
  skilling: 'skilling.json',
  bossPrayers: 'boss-prayers.json',
  wearRequirements: 'wear-requirements.json',
};
// The boss table, whose keys the milestones' kills name; it has a script of its own
// (build-boss-keys.mjs).
const BOSS_KEYS_FILE = 'boss-keys.json';
// The saved pages a milestone's quote may stand on besides the lead sections and the sources of
// Getting there, by their titles on the wiki.
const UNLOCKABLE = 'Unlockable content';
const NOTABLE_UNLOCKS = 'Template:Optimal quest guide/Recommended Quests';

// The pages the death table is held to, by their titles on the wiki.
const DEATH_PAGE_TITLES = ['(broken)', '(l)', 'Perdu'];

// → { wikiGroups, itemConditions, … }: the thirteen tables as a script gets them, read from their
// files exactly as they ship — without the wiki prose, which lives in the gitignored sidecar.
export function readTables(dir = DATA_DIR) {
  return Object.fromEntries(
    Object.entries(FILES).map(([name, file]) => [name, JSON.parse(readFileSync(path.join(dir, file), 'utf8'))]),
  );
}

// The same tables with the wiki prose put back from the sidecar (scripts/data/evidence.mjs): what
// the validators need, since they hold every quote, sentence and note to its saved page. Throws when
// the sidecar is missing, so a run never validates the stripped tables by accident.
export function readFullTables(dir = DATA_DIR) {
  return Object.fromEntries(
    Object.entries(readTables(dir)).map(([name, table]) => [name, STRIP_KEYS[FILES[name]] ? withEvidence(FILES[name], table) : table]),
  );
}

// itemPages: loadSaved().itemPages, a Map<title, { title, revid, timestamp, content }>, or null
// while the pages are not saved. → Map<title, wikitext> as the condition validator takes it, or null.
export function pageTexts(itemPages) {
  return itemPages instanceof Map ? new Map([...itemPages].map(([title, page]) => [title, page.content])) : null;
}

// wildernessPages: loadSaved().wildernessPages, a Map<title, { title, revid, timestamp, content }>,
// or null while the Wilderness design's folder is not saved. → Map<title, wikitext> of the three
// pages the death table is held to, or null. A page the folder lacks is left out, and the
// validator names it.
export function deathPageTexts(wildernessPages) {
  if (!(wildernessPages instanceof Map)) return null;
  return new Map(DEATH_PAGE_TITLES.filter((title) => wildernessPages.has(title)).map((title) => [title, wildernessPages.get(title).content]));
}

// saved: loadSaved()'s answer. → Map<title, { title, timestamp, content, … }> of every saved page a quote
// of the sets table may stand on: the gear pages, the docs pages of 3a (Slayer equipment), then the set
// pages of the set alternative plan (setPages), which win a title two of them hold; null while the
// set pages are not saved.
export function setQuotePages(saved) {
  if (!(saved.setPages instanceof Map)) return null;
  return new Map([saved.pages, saved.sourcePages, saved.setPages].flatMap((pages) => (pages instanceof Map ? [...pages] : [])));
}

// The pages of the quest bucket, in its order, each once, and those of the quest list's rows: what
// quest-names.json is held to. null for what is not saved.
export const questPagesOf = (rows) => (Array.isArray(rows) ? [...new Set(rows.map((row) => row?.page_name).filter((page) => typeof page === 'string'))] : null);
export const questListPagesOf = (html) => (typeof html === 'string' ? [...readQuestList(html).rows.values()].map((row) => row.page) : null);

// saved: loadSaved()'s answer. → Map<title, wikitext> of the pages a milestone's quote may stand on
// (each also under every title the wiki led to it from): the lead sections of R5 and R6, the
// notable quest unlocks of R1, "Unlockable content" and the sources of Getting there (R2 of its
// plan); null while the lead sections are not saved.
export function milestonePagesOf(saved) {
  if (!(saved.milestoneLeads instanceof Map)) return null;
  const pages = new Map();
  for (const source of [saved.milestoneLeads, saved.travelSources]) {
    if (source instanceof Map) for (const [title, page] of source) pages.set(title, page.content);
  }
  const notable = saved.progressPages instanceof Map ? saved.progressPages.get(NOTABLE_UNLOCKS) : undefined;
  if (typeof notable?.content === 'string') pages.set(NOTABLE_UNLOCKS, notable.content);
  if (typeof saved.unlockable === 'string') pages.set(UNLOCKABLE, saved.unlockable);
  return pages;
}

// saved: loadSaved()'s answer. → Map<title, wikitext> of the pages a quote of the skilling table may
// stand on: the lead sections and the pages of Getting there, the gear pages, the docs pages of 3a,
// then the four answers of stage 3b part 2, which win a title two of them hold; null while those
// answers are not saved.
export function skillingPagesOf(saved) {
  if (!(saved.skillingPages instanceof Map)) return null;
  const pages = new Map();
  for (const source of [saved.leadPages, saved.travelPageTexts, saved.pages, saved.sourcePages, saved.skillingPages]) {
    if (source instanceof Map) for (const [title, page] of source) pages.set(title, page.content);
  }
  return pages;
}

// saved: loadSaved()'s answer. → Map<title, { title, timestamp, content }> of the item pages a row of
// wear-requirements.json is read from: the lead sections of the upgrade candidates (stage 3b part 2, S5)
// and, for the items whose page was saved before, the answers that hold them, of which a later one in
// this list wins a title two of them hold; null while the lead sections are not saved.
export function wearPagesOf(saved) {
  if (!(saved.upgradeLeads instanceof Map)) return null;
  return new Map([saved.leadPages, saved.wildernessPages, saved.travelSources, saved.itemPages, saved.milestoneLeads, saved.skillingPages, saved.setPages, saved.upgradeLeads]
    .flatMap((pages) => (pages instanceof Map ? [...pages] : [])));
}

// The quests a requirement of the milestones, of the skilling table or of the wear requirements may name:
// the pages of the quest bucket and of the quest list's rows, and the game's names quest-names.json gives the pages whose name differs. null
// while the bucket or the list is not saved.
export function milestoneQuestsOf({ questPages = null, questListPages = null }, questNameTable) {
  if (questPages === null || questListPages === null) return null;
  const games = Array.isArray(questNameTable?.rows) ? questNameTable.rows.map((row) => row?.game) : [];
  return [...new Set([...questPages, ...questListPages, ...games].filter((name) => typeof name === 'string'))];
}

// → { equipment, aliases, questNames, index, itemPages, deathPages, setPages, questEnum, questPages,
// questListPages, milestonePages, slayerUnlockNames, skillingPages, wearPages, gearPages, bossKeys, prayerPages }: what the
// tables are checked against, taken from the saved data through the parsers of the app, so the wiki item index is the
// one the app builds. itemPages is null until the item pages are saved, deathPages until the
// Wilderness design's pages are, setPages (Map<title, wikitext>, setQuotePages) until the set pages
// of the set alternative plan are; questEnum ({ commit, names }), questPages, questListPages and
// milestonePages until stage-3b is; slayerUnlockNames until the exporter's SlayerBuilder.java is;
// skillingPages (skillingPagesOf) until the answers of stage 3b part 2 are, wearPages (wearPagesOf)
// until the lead sections of its upgrade candidates are, prayerPages (Map<title, wikitext>) until the
// pages of the prayer rulings are. gearPages are the titles of the pages with a gear table.
// questNames is the list of quest pages variant-rules.json is held to, not the table
// quest-names.json. bossKeys is the boss table of src/shared/data.
export function savedData(saved) {
  const equipment = validateEquipment(saved.equipment);
  const aliases = validateAliases(saved.aliases);
  const index = buildWikiItemIndex({
    itemRows: normaliseItemRows(saved.itemRows).rows,
    equipment,
    aliases,
    mapping: parseMapping(saved.mapping),
  });
  return {
    equipment,
    aliases,
    questNames: saved.quests,
    index,
    itemPages: pageTexts(saved.itemPages),
    deathPages: deathPageTexts(saved.wildernessPages ?? null),
    setPages: pageTexts(setQuotePages(saved)),
    questEnum: saved.questEnum ? { commit: saved.questEnum.commit, names: enumNames(saved.questEnum.source) } : null,
    questPages: questPagesOf(saved.questRowsFull ?? null),
    questListPages: questListPagesOf(saved.questListHtml ?? null),
    milestonePages: milestonePagesOf(saved),
    slayerUnlockNames: typeof saved.exporterSlayerSource === 'string' ? exporterUnlockNames(saved.exporterSlayerSource) : null,
    skillingPages: skillingPagesOf(saved),
    wearPages: pageTexts(wearPagesOf(saved)),
    gearPages: [...new Set(saved.bucketRows.map((row) => row.page_name))],
    bossKeys: JSON.parse(readFileSync(path.join(DATA_DIR, BOSS_KEYS_FILE), 'utf8')),
    prayerPages: pageTexts(saved.prayerPages ?? null),
  };
}

// → every problem of the thirteen tables, each with the file it is in.
// complete says whether `index` holds every item, so that every Grand Exchange set and every name
// of the death table must resolve; the fixture slices of the tests hold only a few sets. For
// quest-names.json it says that questPages and questListPages hold every quest, so that every name
// of the enum must be met.
// itemPages: the text of the saved item pages, against which the evidence of the condition rows
// is held; null checks none of it. deathPages: the three pages the death table is held to
// (deathPageTexts), or null. setPages: the pages the quotes of the sets table are held to, or null.
// questEnum: { commit, names } of RuneLite's Quest enum, or null.
// milestonePages (milestonePagesOf), slayerUnlockNames and bossKeys: what milestones.json is held
// to, each null to hold nothing to it; its items are held to the index only where complete and the
// pages are there, the quests of its leaves only where the bucket and the list are.
// skillingPages (skillingPagesOf) and gearPages: what skilling.json is held to besides the equipment
// and the boss table, each null to hold nothing to it; its other items and its quests are held to
// the index and the quests only where complete.
// prayerPages: the pages boss-prayers.json quotes and the protection prayers' levels stand on, null to
// hold nothing to them; its keys are held to bossKeys, and where complete every boss must have a row.
// wearPages (wearPagesOf, as texts): what wear-requirements.json is held to, read as a person reads it;
// null to hold nothing to it, and then its names are not held to the index either. Its quests are held to
// the bucket and the list only where complete.
export function curatedProblems(tables, {
  equipment, aliases, questNames, index, itemPages = null, deathPages = null, setPages = null, questEnum = null, questPages = null, questListPages = null,
  milestonePages = null, slayerUnlockNames = null, skillingPages = null, wearPages = null, gearPages = null, bossKeys = null, prayerPages = null,
}, { complete = true } = {}) {
  const wearRows = Array.isArray(tables.wearRequirements?.rows) ? tables.wearRequirements.rows : [];
  const found = {
    wikiGroups: validateWikiGroups(tables.wikiGroups, { equipment, index: complete ? index : null, pages: skillingPages }),
    itemConditions: validateItemConditions(tables.itemConditions, { equipment, aliases, equipmentSets: tables.equipmentSets, pages: itemPages }),
    equipmentSets: validateEquipmentSets(tables.equipmentSets, { equipment, aliases, itemConditions: tables.itemConditions, pages: setPages }),
    itemEquivalents: validateItemEquivalents(tables.itemEquivalents, { equipment, wikiGroups: tables.wikiGroups, index: complete ? index : null }),
    variantRules: validateVariantRules(tables.variantRules, { questNames }),
    poweredStaffOrder: validatePoweredStaffOrder(tables.poweredStaffOrder, { equipment }),
    consumableClasses: validateConsumableClasses(tables.consumableClasses, { index }),
    itemSets: validateItemSets(tables.itemSets, { index, complete }),
    deathItems: validateDeathItems(tables.deathItems, { index, pages: deathPages, complete }),
    questNames: validateQuestNames(tables.questNames, {
      enumNames: questEnum?.names ?? null,
      commit: questEnum?.commit ?? null,
      pages: questPages,
      listNames: questListPages,
      complete: complete && questPages !== null && questListPages !== null,
    }),
    milestones: validateMilestones(tables.milestones, {
      questNames: milestoneQuestsOf({ questPages, questListPages }, tables.questNames),
      index,
      pages: milestonePages,
      slayerUnlockNames,
      bossKeys,
      complete: complete && milestonePages !== null,
    }),
    skilling: validateSkilling(tables.skilling, {
      equipment,
      index,
      questNames: complete ? milestoneQuestsOf({ questPages, questListPages }, tables.questNames) : null,
      bossKeys,
      pages: skillingPages,
      gearPages,
      complete,
    }),
    bossPrayers: validateBossPrayers(tables.bossPrayers, { bossKeys, pages: prayerPages, prayers: PRAYERS, complete }),
    wearRequirements: validateWearRequirements(tables.wearRequirements, {
      index,
      questNames: complete ? milestoneQuestsOf({ questPages, questListPages }, tables.questNames) : null,
      pages: wearPages === null ? null : new Map(wearRows.filter((row) => wearPages.has(row?.page)).map((row) => [row.page, wearText(wearPages.get(row.page))])),
      complete: complete && wearPages !== null,
    }),
  };
  return Object.entries(FILES).flatMap(([name, file]) => found[name].map((problem) => `${file}: ${problem}`));
}

// equipment: the rows of the equipment. bossKeys: the boss table. → the item names of order-exceptions.js
// that are no equipment name and its bosses that are no boss key, each as a problem.
export function orderExceptionProblems(equipment, bossKeys) {
  const names = new Set(equipment.map((row) => row.name));
  const keys = new Set(bossKeys.rows.map((row) => row.key));
  return [
    ...[...ONE_ELEMENT_ITEMS, ...Object.values(GOD_ITEMS).flat(), ...Object.values(WORN_AT).flat()].filter((name) => !names.has(name)).map((name) => `order-exceptions.js: "${name}" has no equipment row`),
    ...[...Object.keys(GODS_AT), ...Object.keys(WORN_AT)].filter((key) => !keys.has(key)).map((key) => `order-exceptions.js: "${key}" is no boss key`),
  ];
}

// → the names of lesser-forms.js that are no equipment name, each as a problem.
export function lesserFormProblems(equipment) {
  const names = new Set(equipment.map((row) => row.name));
  const written = new Set(LESSER_FORMS.flatMap(({ of, form }) => [of, form]));
  return [...written].filter((name) => !names.has(name)).map((name) => `lesser-forms.js: "${name}" has no equipment row`);
}

// variantRules: the curated label rules. pageOf: (title) → a parsed gear page (parsePage()), or null. → the
// tables the rules call modest, or close, that the page does not have under that label, each as a problem: a
// table the wiki renamed would lose its mark without a word.
export function ruledTableProblems(variantRules, pageOf) {
  return [variantRules?.modest, variantRules?.closed].flatMap((rows) => (Array.isArray(rows) ? rows : []))
    .filter(({ page, label }) => !(pageOf(page)?.variants ?? []).some((variant) => variant.kind === 'table' && variant.label === label))
    .map(({ page, label }) => `variant-rules.json: no gear table of "${page}" is called "${label}"`);
}

// table: wear-requirements.json. pages: the saved item pages by title (wearPagesOf, as texts), or null.
// titles: those of upgrade-pages.json. quests: the names of the quests. → the titles without a row, and the
// rows that call a page silent on which the patterns of wear-sentences.mjs read a sentence after all, each
// as a problem; nothing while the pages are not saved.
export function wearGaps(table, { pages, titles, quests = [] }) {
  if (!(pages instanceof Map)) return [];
  const rows = Array.isArray(table?.rows) ? table.rows : [];
  // A row may quote the title the wiki answered with, or the page of the item's set: it holds the item by its name.
  const held = new Set(rows.flatMap((row) => [row?.page, ...(Array.isArray(row?.names) ? row.names : [])]));
  return [
    ...titles.filter((title) => !held.has(title)).map((title) => `wear-requirements.json: "${title}" of upgrade-pages.json has no row`),
    ...rows.filter((row) => row?.says === 'nothing' && pages.has(row.page))
      .map((row) => [row.page, proposeWear(pages.get(row.page), { quests }).sentence])
      .filter(([, sentence]) => sentence !== null)
      .map(([page, sentence]) => `wear-requirements.json: row "${page}" says nothing, and its page says: "${sentence}"`),
  ];
}

// → the line that says the death table was not held to its pages, or null when it was.
export function deathPagesLine(deathPages) {
  return deathPages instanceof Map ? null : 'death items: the pages are not saved';
}

// → the line that says the sets table was not held to its pages, or null when it was.
export function setPagesLine(setPages) {
  return setPages instanceof Map ? null : 'equipment sets: the pages are not saved';
}

// → the line that says quest-names.json was not held to the saved enum, the bucket and the list,
// or null when it was.
export function questNamesLine({ questEnum = null, questPages = null, questListPages = null } = {}) {
  return questEnum !== null && questPages !== null && questListPages !== null ? null : 'quest names: the enum, the quest bucket or the quest list is not saved';
}

// → the lines that describe milestones.json: its rows, the validated rows and the rows by kind (in
// the order of MILESTONE_KINDS), then the rows that are not validated (the app reads none of
// them), and that the pages are not saved where they are not (milestonePages null).
export function milestoneLines(table, milestonePages) {
  const rows = Array.isArray(table?.rows) ? table.rows : [];
  const kinds = MILESTONE_KINDS.map((kind) => [kind, rows.filter((row) => row?.kind === kind).length]).filter(([, n]) => n > 0).map(([kind, n]) => `${kind} ${n}`);
  const open = rows.filter((row) => row?.validated !== true).map((row) => row?.id);
  return [
    `milestones: ${rows.length} rows, ${rows.length - open.length} validated; by kind ${kinds.join(', ')}`,
    ...(open.length > 0 ? [`milestones not validated: ${open.join(', ')}`] : []),
    ...(milestonePages === null ? ['milestones: the pages are not saved'] : []),
  ];
}

// → the lines that describe skilling.json: how many axes, pickaxes and harpoons it has and how many
// the tables of the pages "Axe" and "Pickaxe" list, its skills, outfits and places, then the tools
// without a level or a speed and the places without a requirement (the wiki's text states none, and a
// plain Harpoon cannot be worn), and that the pages are not saved where they are not (skillingPages
// null).
export function skillingLines(table, skillingPages) {
  const rowsOf = (kind) => (Array.isArray(table?.tools?.[kind]?.rows) ? table.tools[kind].rows : []);
  const onPage = (title) => (skillingPages === null ? '' : ` (the page lists ${toolRows(skillingPages.get(title)).length})`);
  const tools = ['axe', 'pickaxe', 'harpoon'].flatMap(rowsOf);
  const without = (field) => tools.filter((row) => row[field] === null).map((row) => row.name);
  const places = Array.isArray(table?.places) ? table.places : [];
  const open = [
    ['level', without('level')],
    ['Attack level', without('attack')],
    ['speed', without('speed')],
    ['requirement', places.filter((place) => place.requires === null).map((place) => place.label)],
  ].filter(([, names]) => names.length > 0).map(([what, names]) => `${what} of ${names.join(', ')}`);
  return [
    `skilling: ${rowsOf('axe').length} axes${onPage('Axe')}, ${rowsOf('pickaxe').length} pickaxes${onPage('Pickaxe')}, ${rowsOf('harpoon').length} harpoons, `
      + `${table?.skills?.length ?? 0} skills, ${Object.keys(table?.outfits ?? {}).length} outfits, ${places.length} places`,
    ...(open.length > 0 ? [`skilling without a figure: ${open.join('; ')}`] : []),
    ...(skillingPages === null ? ['skilling: the pages are not saved'] : []),
  ];
}

// → the lines that describe boss-prayers.json: how many of the bosses have a row, and how many parts
// name a prayer, name none, and come from a row without parts; and that the pages are not saved where
// they are not (prayerPages null).
export function bossPrayerLines(table, bossKeys, prayerPages) {
  const rows = Array.isArray(table?.rows) ? table.rows : [];
  const parts = rows.flatMap((row) => (Array.isArray(row?.parts) ? row.parts : []));
  const bosses = Array.isArray(bossKeys?.rows) ? bossKeys.rows.length : 0;
  const praying = parts.filter((part) => Array.isArray(part?.pray) && part.pray.length > 0).length;
  return [
    `boss prayers: ${rows.length} of ${bosses} bosses have a row; ${parts.length} parts, ${praying} name a prayer; ${rows.filter((row) => Array.isArray(row?.parts) && row.parts.length === 0).length} rows without parts`,
    ...(prayerPages === null ? ['boss prayers: the pages are not saved'] : []),
  ];
}

// → the lines that describe wear-requirements.json: its rows and names, and how many rows ask for a level
// or a combat level, how many for a quest, how many say that nothing is needed and how many pages do not
// speak of it; then the rows not reviewed (the app is to read none of them), and that the pages are not
// saved where they are not (wearPages null).
export function wearLines(table, wearPages) {
  const rows = Array.isArray(table?.rows) ? table.rows : [];
  const leaves = (row) => (row?.requires?.t === 'all' ? row.requires.of : row?.requires ? [row.requires] : []);
  const count = (test) => rows.filter(test).length;
  const open = rows.filter((row) => row?.reviewed !== true).map((row) => row?.page);
  return [
    `wear requirements: ${rows.length} rows of ${new Set(rows.map((row) => row?.page)).size} pages with ${rows.flatMap((row) => row?.names ?? []).length} names; `
      + `${count((row) => leaves(row).some((leaf) => leaf.t !== 'quest'))} ask for a level, ${count((row) => leaves(row).some((leaf) => leaf.t === 'quest'))} for a quest, `
      + `${count((row) => row?.says === 'none')} say that nothing is needed, ${count((row) => row?.says === 'nothing')} do not speak of it`,
    ...(open.length > 0 ? [`wear requirements not reviewed: ${open.join(', ')}`] : []),
    ...(wearPages === null ? ['wear requirements: the pages are not saved'] : []),
  ];
}

// → the line that names the condition rows that are not validated, or null when every row is.
// Such a row passes an item over without a sentence (amendment 7.1). With itemPages null the
// line says why: the pages the rows would be validated against are not saved.
export function notValidatedLine(itemConditions, itemPages) {
  const ids = (Array.isArray(itemConditions?.rows) ? itemConditions.rows : []).filter((row) => row?.validated !== true).map((row) => row.id);
  if (ids.length === 0) return null;
  const inARow = ids.length > 1 && ids.every((id, i) => i === 0 || id === ids[i - 1] + 1);
  const named = ids.length === 1 ? `row ${ids[0]}` : `rows ${inARow ? `${ids[0]} to ${ids.at(-1)}` : ids.join(', ')}`;
  return `condition ${named}: not validated${itemPages === null ? ', the item pages are not saved' : ''}`;
}

function main(argv) {
  const tables = readFullTables();
  const saved = loadSaved(savedRoot(argv));
  const data = savedData(saved);
  const { byPage } = normaliseGearBucketRows(saved.bucketRows);
  const pageOf = (title) => (saved.pages.has(title) && byPage[title] ? parsePage({ ...saved.pages.get(title), tables: byPage[title] }) : null);
  const { titles } = JSON.parse(readFileSync(UPGRADE_PAGES_FILE, 'utf8'));
  const problems = [
    ...curatedProblems(tables, data),
    ...wearGaps(tables.wearRequirements, { pages: data.wearPages, titles, quests: milestoneQuestsOf(data, tables.questNames) ?? [] }),
    ...orderExceptionProblems(data.equipment, data.bossKeys),
    ...lesserFormProblems(data.equipment),
    ...ruledTableProblems(tables.variantRules, pageOf),
  ];
  for (const problem of problems) console.log(problem);
  const notValidated = notValidatedLine(tables.itemConditions, data.itemPages);
  if (notValidated !== null) console.log(notValidated);
  const noDeathPages = deathPagesLine(data.deathPages);
  if (noDeathPages !== null) console.log(noDeathPages);
  const noSetPages = setPagesLine(data.setPages);
  if (noSetPages !== null) console.log(noSetPages);
  const noQuestNames = questNamesLine(data);
  if (noQuestNames !== null) console.log(noQuestNames);
  for (const line of milestoneLines(tables.milestones, data.milestonePages)) console.log(line);
  for (const line of skillingLines(tables.skilling, data.skillingPages)) console.log(line);
  for (const line of bossPrayerLines(tables.bossPrayers, data.bossKeys, data.prayerPages)) console.log(line);
  for (const line of wearLines(tables.wearRequirements, data.wearPages)) console.log(line);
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
