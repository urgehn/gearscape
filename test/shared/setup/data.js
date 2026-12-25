// Test data of the Setup Advisor: reads the fixtures under test/fixtures/setup,
// test/fixtures/slayer, test/fixtures/wilderness and test/fixtures/skilling (cut from saved wiki
// data by scripts/fixtures/cut-setup-fixtures.mjs, cut-slayer-fixtures.mjs,
// cut-wilderness-fixtures.mjs and cut-skilling-fixtures.mjs) and builds what the tests share from them. Every value is built on
// first use and only once. What comes straight from a fixture file is frozen, so no test can
// change what another one reads.
//
// The file stays importable under plain Node, because the smoke-profile script uses it too:
// fixtures are read with readFileSync, and nothing here imports a JSON file or vitest.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SECTION_SOURCES, applyPartial, emptyAccount, sectionValue } from '../../../src/shared/account.js';
import { parseBossPage } from '../../../src/shared/bosses/bossPage.js';
import { buildCatalogue } from '../../../src/shared/bosses/catalogue.js';
import { parseLadder } from '../../../src/shared/bosses/ladder.js';
import { mergeAttributes, monsterVersion, normaliseMonsterRows } from '../../../src/shared/bosses/monsters.js';
import { bossOnTask, setupTaskOf } from '../../../src/shared/bosses/onTask.js';
import { buildReadiness, killCount } from '../../../src/shared/bosses/readiness.js';
import { createOwnership, resolveItemSets } from '../../../src/shared/items/ownership.js';
import { buildWikiItemIndex, listIdsOfName, normaliseItemRows, resolveGroups } from '../../../src/shared/items/wikiIndex.js';
import { priceOrNull } from '../../../src/shared/prices.js';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { buildSetup, summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { buildConditionIndex } from '../../../src/shared/setup/conditions.js';
import { callZone, createSetupContext } from '../../../src/shared/setup/context.js';
import { buildWeaponOrder, resolveStaffOrder } from '../../../src/shared/setup/fill.js';
import { buildClassIndex } from '../../../src/shared/setup/inventory.js';
import { parseInventory } from '../../../src/shared/setup/invTemplates.js';
import { normaliseGearBucketRows, parsePage } from '../../../src/shared/setup/page.js';
import { buildRequiredIndex } from '../../../src/shared/setup/required.js';
import { buildDeathIndex } from '../../../src/shared/setup/risk.js';
import { findTemplates } from '../../../src/shared/setup/wikitext.js';
import { buildSkilling } from '../../../src/shared/skilling/catalogue.js';
import { buildSkillIndex } from '../../../src/shared/skilling/skillIndex.js';
import { createSlayerCatalogue } from '../../../src/shared/slayer/catalogue.js';
import { isWildernessTask } from '../../../src/shared/slayer/taskName.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/setup');
// The folder of the Slayer fixtures (test/fixtures/slayer), as a fixture file is named from DIR.
const SLAYER = '../slayer';
// The folder of the Wilderness fixtures (test/fixtures/wilderness), the same way.
const WILDERNESS = '../wilderness';
// The folder of the skilling fixtures (test/fixtures/skilling), the same way.
const SKILLING = '../skilling';
// The curated tables of the app. They are read from their files, as a script reads them.
const TABLES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src/shared/data');
const HOUR_MS = 60 * 60 * 1000;

// The "now" of every test that measures an age. The fixture account was synced three hours earlier.
export const FIXTURE_NOW = Date.UTC(2026, 9, 13, 12, 0, 0);

// The golden pages of amendment section 18.1, in its order.
export const GOLDEN = Object.freeze([
  'Fortis Colosseum/Strategies',
  'Dagannoth Kings/Strategies',
  'Inferno/Strategies',
  'Chambers of Xeric/Strategies',
  'Doom of Mokhaiotl/Strategies',
  'Zulrah/Strategies',
  'Vorkath/Strategies',
  'Slayer task/Trolls',
  'One-defence pure',
  'Free-to-play Melee training',
  "K'ril Tsutsaroth/Strategies",
  'Yama/Strategies',
  'Abyssal Sire/Strategies',
]);

// The gear pages of the Slayer fixtures: the wiki's general Slayer setup, a task page with gear
// tables of its own, the strategy page of a special monster and those of two Slayer bosses.
export const SLAYER_GOLDEN = Object.freeze([
  'Slayer training',
  'Slayer task/Kurasks',
  'Basilisk Knight/Strategies',
  'Alchemical Hydra/Strategies',
  'Grotesque Guardians/Strategies',
]);

// The gear pages of the Wilderness fixtures (Wilderness plan D21): the strategy pages of five
// bosses fought in the Wilderness and of the King Black Dragon, reached through it.
export const WILDERNESS_GOLDEN = Object.freeze([
  "Vet'ion/Strategies",
  "Calvar'ion/Strategies",
  'Callisto/Strategies',
  'Chaos Elemental/Strategies',
  'Crazy archaeologist/Strategies',
  'King Black Dragon/Strategies',
]);

// The gear pages of the skilling fixtures (stage 3b part 2 plan, task 1): the nineteen skilling places of
// src/shared/data/skilling.json, in its order, and the strategy pages of the four skilling bosses.
export const SKILLING_GOLDEN = Object.freeze([
  'Hallowed Sepulchre/Strategies',
  'Trouble Brewing/Strategies',
  'Golem crafting',
  'Tangleroot/Strategies',
  'Fishing Trawler/Strategies',
  'Hunter training',
  'Volcanic Mine',
  'Shooting Stars',
  'Blast mine/Strategies',
  'Sandstone rocks',
  'Pay-to-play Prayer training',
  'Guardians of the Rift/Strategies',
  'Abyss/Strategies',
  'Boat combat',
  'Blast Furnace/Strategies',
  "Sorceress's Garden",
  "Chest (Rogues' Castle)/Strategies",
  'Forestry/Strategies',
  'Sulliuscep/Strategies',
  'Tempoross/Strategies',
  'Wintertodt/Strategies',
  'Zalcano/Strategies',
  'Hespori/Strategies',
]);

const built = new Map();

// Builds a value on first use and hands out the same one from then on.
function once(key, build) {
  if (!built.has(key)) built.set(key, build());
  return built.get(key);
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

const readText = (file) => readFileSync(path.join(DIR, file), 'utf8');
const fixture = (file) => once(file, () => deepFreeze(JSON.parse(readText(file))));
// Git may check a text file out with CRLF line ends; the wiki's text has none.
const wikitext = (file) => once(file, () => readText(file).replaceAll('\r\n', '\n'));

// The file name of a golden page, as the cutter writes it.
const pageSlug = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-');

function golden(title) {
  if (!GOLDEN.includes(title)) throw new Error(`"${title}" is not a golden page; see GOLDEN`);
  return title;
}

function slayerGolden(title) {
  if (!SLAYER_GOLDEN.includes(title)) throw new Error(`"${title}" is not a gear page of the Slayer fixtures; see SLAYER_GOLDEN`);
  return title;
}

function wildernessGolden(title) {
  if (!WILDERNESS_GOLDEN.includes(title)) throw new Error(`"${title}" is not a gear page of the Wilderness fixtures; see WILDERNESS_GOLDEN`);
  return title;
}

function skillingGolden(title) {
  if (!SKILLING_GOLDEN.includes(title)) throw new Error(`"${title}" is not a gear page of the skilling fixtures; see SKILLING_GOLDEN`);
  return title;
}

// → { title, revid, timestamp, content }; revid is null, the pages were saved without one.
export function rawPage(title) {
  return fixture(`pages/${pageSlug(golden(title))}.json`);
}

// The raw recommended_equipment bucket rows of one golden page, in bucket order; all 61 without a title.
export function rawBucketRows(title) {
  const rows = fixture('bucket-rows.json');
  if (title === undefined) return rows;
  return once(`bucket-rows of ${golden(title)}`, () => Object.freeze(rows.filter((row) => row.page_name === title)));
}

// → { title, revid, timestamp, content } of one of the five gear pages of the Slayer fixtures.
export function slayerRawPage(title) {
  return fixture(`${SLAYER}/pages/${pageSlug(slayerGolden(title))}.json`);
}

// The raw recommended_equipment bucket rows of one of those pages, in bucket order; all 15 without a title.
export function slayerBucketRows(title) {
  const rows = fixture(`${SLAYER}/bucket-rows.json`);
  if (title === undefined) return rows;
  return once(`slayer bucket-rows of ${slayerGolden(title)}`, () => Object.freeze(rows.filter((row) => row.page_name === title)));
}

// → { title, revid, timestamp, content } of one of the six gear pages of the Wilderness fixtures;
// revid is null, the pages were saved without one.
export function wildernessRawPage(title) {
  return fixture(`${WILDERNESS}/pages/${pageSlug(wildernessGolden(title))}.json`);
}

// The raw recommended_equipment bucket rows of one of those pages, in bucket order; all 12 without a title.
export function wildernessBucketRows(title) {
  const rows = fixture(`${WILDERNESS}/bucket-rows.json`);
  if (title === undefined) return rows;
  return once(`wilderness bucket-rows of ${wildernessGolden(title)}`, () => Object.freeze(rows.filter((row) => row.page_name === title)));
}

// → { title, revid, timestamp, content } of one of the twenty-three gear pages of the skilling
// fixtures; revid is null, the pages were saved without one.
export function skillingRawPage(title) {
  return fixture(`${SKILLING}/pages/${pageSlug(skillingGolden(title))}.json`);
}

// The raw recommended_equipment bucket rows of one of those pages, in bucket order; all 34 without a title.
export function skillingBucketRows(title) {
  const rows = fixture(`${SKILLING}/bucket-rows.json`);
  if (title === undefined) return rows;
  return once(`skilling bucket-rows of ${skillingGolden(title)}`, () => Object.freeze(rows.filter((row) => row.page_name === title)));
}

// → Map<title, wikitext> of the pages "Axe" and "Pickaxe", whose tables the tools of
// src/shared/data/skilling.json are held to; a new Map on every call.
export const toolPages = () => new Map(fixture(`${SKILLING}/tool-pages.json`).map((page) => [page.title, page.content]));

// → [{ title, revid, timestamp, content }] of the pages "(broken)", "(l)" and "Perdu", in that
// order: the pages the death table is held to, each with its revision id.
export const rawDeathPages = () => fixture(`${WILDERNESS}/death-pages.json`);
// The same as validateDeathItems() takes them: a Map<title, wikitext>, new on every call, so no
// test can change what another one reads.
export const deathPages = () => new Map(rawDeathPages().map((page) => [page.title, page.content]));

// → [{ title, revid, timestamp, content }] of the pages the sets table (src/shared/data/equipment-sets.json,
// set alternative plan 5.2) quotes, whole, in the order of their first quote; revid is null for a
// page that was fetched without it.
export const rawSetPages = () => fixture('set-pages.json');
// The same as validateEquipmentSets() takes them: a Map<title, wikitext>, new on every call.
export const setPages = () => new Map(rawSetPages().map((page) => [page.title, page.content]));

// The pages of a fixture file that is a MediaWiki answer, each as { title, revid, timestamp,
// content }: the shape of rawPage(), and what the fake wiki of the loader tests takes. A field
// the answer was fetched without is null.
const answerPages = (file) => once(`pages of ${file}`, () => deepFreeze(fixture(file).query.pages.map((page) => {
  const [revision] = page.revisions;
  return { title: page.title, revid: revision.revid ?? null, timestamp: revision.timestamp ?? null, content: revision.slots.main.content };
})));

// → [title]: the 85 pages the wiki has under "Slayer task/", in the order of its list.
export const taskList = () => once('task list', () => deepFreeze(fixture(`${SLAYER}/task-list.json`).query.allpages.map((page) => page.title)));
// → [{ title, revid, timestamp, content }]: eight task pages without a gear table, whole.
// "Slayer task/Dragons" among them is a list of other task pages.
export const taskPages = () => answerPages(`${SLAYER}/task-pages.json`);
// → [string]: the 118 Slayer categories of the whole monster data, as the monsters dataset lists
// them. The fixture monster rows carry only some of them; see slayerCategories().
export const categories = () => fixture(`${SLAYER}/categories.json`);
// → { runelite: [string], exporter: [string] }: the 152 task names of RuneLite's Slayer plugin
// and the 131 of the Account Data Exporter, which names a boss task "Boss".
export const taskNames = () => fixture(`${SLAYER}/task-names.json`);
// → { title, revid, timestamp, content }: the wiki page "Slayer equipment", whole.
export const slayerEquipmentPage = () => answerPages(`${SLAYER}/slayer-equipment.json`)[0];
// → [{ title, revid, timestamp, content }]: the lead sections of fourteen monster pages. They
// were fetched without a timestamp, so that is null.
export const leadPages = () => answerPages(`${SLAYER}/lead-pages.json`);
// → [{ name, version, attributes }]: the monsters of the DPS calculator that a fixture monster
// row is named after.
export const calcMonsters = () => fixture(`${SLAYER}/calc-monsters.json`);

// One page of the gear-tables dataset as the app holds it after a good download: the wikitext
// with the bucket tables it was checked against, last checked at FIXTURE_NOW.
export function pageEntry(title) {
  return once(`page entry of ${golden(title)}`, () => {
    const { revid, timestamp, content } = rawPage(title);
    const tables = normaliseGearBucketRows(rawBucketRows(title)).byPage[title];
    return deepFreeze({ title, revid, timestamp, content, tables, checkedAt: FIXTURE_NOW, stale: false, aligned: true });
  });
}

// → ParsedPage of a golden page: its gear tables as variants, with their inventories and loadouts.
export const parsedPage = (title) => once(`parsed page of ${golden(title)}`, () => deepFreeze(parsePage(pageEntry(title))));

// The same two for one of the five gear pages of the Slayer fixtures.
export function slayerPageEntry(title) {
  return once(`page entry of ${slayerGolden(title)}`, () => {
    const { revid, timestamp, content } = slayerRawPage(title);
    const tables = normaliseGearBucketRows(slayerBucketRows(title)).byPage[title];
    return deepFreeze({ title, revid, timestamp, content, tables, checkedAt: FIXTURE_NOW, stale: false, aligned: true });
  });
}
export const slayerParsedPage = (title) => once(`parsed page of ${slayerGolden(title)}`, () => deepFreeze(parsePage(slayerPageEntry(title))));

// And for one of the six gear pages of the Wilderness fixtures.
export function wildernessPageEntry(title) {
  return once(`page entry of ${wildernessGolden(title)}`, () => {
    const { revid, timestamp, content } = wildernessRawPage(title);
    const tables = normaliseGearBucketRows(wildernessBucketRows(title)).byPage[title];
    return deepFreeze({ title, revid, timestamp, content, tables, checkedAt: FIXTURE_NOW, stale: false, aligned: true });
  });
}
export const wildernessParsedPage = (title) => once(`parsed page of ${wildernessGolden(title)}`, () => deepFreeze(parsePage(wildernessPageEntry(title))));

// And for one of the twenty-three gear pages of the skilling fixtures.
export function skillingPageEntry(title) {
  return once(`page entry of ${skillingGolden(title)}`, () => {
    const { revid, timestamp, content } = skillingRawPage(title);
    const tables = normaliseGearBucketRows(skillingBucketRows(title)).byPage[title];
    return deepFreeze({ title, revid, timestamp, content, tables, checkedAt: FIXTURE_NOW, stale: false, aligned: true });
  });
}
export const skillingParsedPage = (title) => once(`parsed page of ${skillingGolden(title)}`, () => deepFreeze(parsePage(skillingPageEntry(title))));

// → [{ page_name, style: string|null, tabLabel: string|null, weapon: [cell], '2h': [cell] }] for every
// gear table of the wiki that has a weapon list. The cells are reduced; see the README of the fixtures.
export const weaponLists = () => fixture('weapon-lists.json');

export const rawItemRows = () => fixture('item-rows.json');
export const equipment = () => fixture('equipment.json');
export const aliases = () => fixture('aliases.json');
export const rawMapping = () => fixture('mapping.json');
export const rawLatest = () => fixture('latest.json');
export const rawMonsterRows = () => fixture('monster-rows.json');
export const bossWikitext = () => wikitext('boss.wiki.txt');
export const ladderWikitext = () => wikitext('ladder.wiki.txt');
// The rows the two parsers read from those pages: 97 of the page "Boss", 71 of the ladder.
export const bossRows = () => once('boss rows', () => deepFreeze(parseBossPage(bossWikitext())));
export const ladderRows = () => once('ladder rows', () => deepFreeze(parseLadder(ladderWikitext())));
export const rawMoneyMaking = () => fixture('money-making.json');
export const rawCombatAchievements = () => fixture('combat-achievements.json');
export const questNames = () => fixture('quests.json');

// The price mapping as the app's dataset holds it: { [id]: { id, name, icon, members, limit, highalch } }.
export const mapping = () => once('mapping', () => deepFreeze(Object.fromEntries(rawMapping().map((row) => [row.id, {
  id: row.id,
  name: row.name,
  icon: row.icon ?? null,
  members: row.members ?? null,
  limit: row.limit ?? null,
  highalch: row.highalch ?? null,
}]))));

// → [ItemRow]: the rows of the item-index dataset, normalised from the raw bucket rows.
export const itemRows = () => once('item rows', () => deepFreeze(normaliseItemRows(rawItemRows()).rows));

// The wiki item index over the four slices. It is complete for the slices, not partial.
export const index = () => once('index', () => buildWikiItemIndex({
  itemRows: itemRows(),
  equipment: equipment(),
  aliases: aliases(),
  mapping: mapping(),
}));

// The one Grand Exchange set whose set item and four pieces the slices hold, in the shape of
// the curated table of sets.
const ITEM_SETS = deepFreeze({
  sets: [{ set: "Dharok's armour set", pieces: ["Dharok's helm", "Dharok's platebody", "Dharok's platelegs", "Dharok's greataxe"] }],
});

// → Map<setItemId, [pieceId]>, resolved against index().
export const itemSets = () => once('item sets', () => resolveItemSets(ITEM_SETS, index()));

// What the account holds, looked up through index() and itemSets().
export const ownershipOf = (account) => createOwnership({ account, index: index(), sets: itemSets() });

const TABLE_FILES = {
  bossKeys: 'boss-keys.json',
  wikiGroups: 'wiki-groups.json',
  itemConditions: 'item-conditions.json',
  equipmentSets: 'equipment-sets.json',
  itemEquivalents: 'item-equivalents.json',
  variantRules: 'variant-rules.json',
  poweredStaffOrder: 'powered-staff-order.json',
  consumableClasses: 'consumable-classes.json',
  itemSets: 'item-sets.json',
  deathItems: 'death-items.json',
  slayerTaskAliases: 'slayer-task-aliases.json',
  slayerRequiredItems: 'slayer-required-items.json',
  slayerCombatClasses: 'slayer-combat-classes.json',
  skilling: 'skilling.json',
  bossPrayers: 'boss-prayers.json',
  wearRequirements: 'wear-requirements.json',
};

// The curated tables under the names src/shared/data/index.js gives them.
export const tables = () => once('tables', () => deepFreeze(Object.fromEntries(
  Object.entries(TABLE_FILES).map(([name, file]) => [name, JSON.parse(readFileSync(path.join(TABLES_DIR, file), 'utf8'))]),
)));

// The death table (src/shared/data/death-items.json, Wilderness plan 5.3), as the app ships it.
export const deathItems = () => tables().deathItems;
// That table read against the fixture slices (Wilderness plan 5.5), as a setup context holds it.
export const deathIndex = () => once('death index', () => buildDeathIndex(deathItems(), index()));

// The group table with the table of equivalent items, and the condition table with the sets
// table, resolved against the fixture slices as the engines resolve them.
export const groups = () => once('groups', () => resolveGroups(tables().wikiGroups, equipment(), tables().itemEquivalents));
export const conditionIndex = () => once('condition index', () => buildConditionIndex(tables().itemConditions, index(), tables().equipmentSets, groups()));

// The skilling table read against the fixture slices (stage 3b part 2 plan, task 2), as a setup context
// holds it.
export const skillIndex = () => once('skill index', () => buildSkillIndex(tables().skilling, index()));

// What a name of a weapon list is to the order, as the engines resolve it. This is what
// buildWeaponOrder() asks of its resolver.
export const weaponIds = (wikiName) => listIdsOfName(index(), groups(), wikiName, 'weapon');

// The lists of weapon-lists.json as buildWeaponOrder() takes them.
export const weaponTables = () => once('weapon tables', () => deepFreeze(
  weaponLists().map((list) => ({ weapon: list.weapon, twoHanded: list['2h'] })),
));

// The wiki's own order of weapons, counted over the weapon lists of every gear table of the wiki.
export const weaponOrder = () => once('weapon order', () => buildWeaponOrder(weaponTables(), weaponIds));
// The order of special-attack weapons, counted over the special lists of the fixture pages' gear
// tables; the skilling pages are left out, so that the order the older tests were written with stays.
export const specialOrder = () => once('special order', () => buildWeaponOrder(
  [...GOLDEN.map(pageEntry), ...SLAYER_GOLDEN.map(slayerPageEntry), ...WILDERNESS_GOLDEN.map(wildernessPageEntry)]
    .flatMap((page) => page.tables.map((table) => ({ weapon: table.slots.special }))),
  weaponIds,
));
// The curated order of magic weapons, as ids of the equipment slice.
export const staffOrder = () => once('staff order', () => deepFreeze(resolveStaffOrder(tables().poweredStaffOrder, index())));

// The consumable classes of the curated table, over the item pages of the item slice.
export const classIndex = () => once('class index', () => buildClassIndex(tables().consumableClasses, index()));

// The table of required and protective Slayer items, as ids of the fixture slices.
export const requiredIndex = () => once('required index', () => buildRequiredIndex(tables().slayerRequiredItems, {
  index: index(),
  classIndex: classIndex(),
  conditionIndex: conditionIndex(),
}));

const monsterData = () => once('monsters', () => deepFreeze(normaliseMonsterRows(rawMonsterRows())));
// Those rows as the app holds them when the bucket answered without the field `attribute` and
// the calculator's monsters filled it in.
const monsterRowsFromCalculator = () => once('monsters from the calculator', () => {
  const withoutField = rawMonsterRows().map(({ attribute, ...row }) => row);
  return deepFreeze(mergeAttributes(normaliseMonsterRows(withoutField).rows, calcMonsters()));
});
// → [MonsterRow]: the rows of the monsters dataset. The slice holds 22 monster pages and every
// monster of 21 Slayer categories, and gives every row its attributes.
// Without an option the rows are read as a bucket answer that carries attributes: a row whose
// monster the calculator does not list is a monster without any ([]). With { attributes: true }
// the attributes are merged in from calcMonsters() by mergeAttributes(), as the app does when
// the bucket came without them: the same for every monster the calculator lists, and null (not
// known) for one it does not list.
export const monsterRows = ({ attributes = false } = {}) => (attributes ? monsterRowsFromCalculator() : monsterData().rows);
// The Slayer categories of those rows, as the dataset lists them.
export const slayerCategories = () => monsterData().categories;

// The prices as the app's dataset holds them: { [id]: { high, low, highTime, lowTime } }, each side
// a positive number or null, without the items that have neither side.
export const prices = () => once('prices', () => deepFreeze(Object.fromEntries(
  Object.entries(rawLatest().data)
    .map(([id, entry]) => [id, { high: priceOrNull(entry.high), low: priceOrNull(entry.low), highTime: entry.highTime ?? null, lowTime: entry.lowTime ?? null }])
    .filter(([, price]) => price.high !== null || price.low !== null),
)));

// What buildActivity() needs besides the pages: the lookups over the fixture slices.
export const activityEnv = () => ({
  index: index(),
  groups: groups(),
  conditionIndex: conditionIndex(),
  variantRules: tables().variantRules,
  categories: slayerCategories(),
});

// The boss a golden page is about: its title without "/Strategies".
const subjectOf = (title) => title.replace(/\/Strategies$/, '');

// An activity of kind `boss` built from one golden page. Its monsters are the rows the monster
// slice has for the page's subject: two for Vorkath, none for a page that is about no single
// monster (Fortis Colosseum, One-defence pure).
export const activity = (title) => once(`activity of ${golden(title)}`, () => {
  const subject = subjectOf(title);
  const monsters = monsterRows()
    .filter((row) => row.page === subject)
    .map((row) => ({ name: row.name, version: monsterVersion(row), page: row.page }));
  const spec = {
    id: `boss:${pageSlug(subject)}`,
    kind: 'boss',
    title: subject,
    pages: [{ page: parsedPage(title), role: 'strategy' }],
    monsters,
    slayer: null,
  };
  return deepFreeze(buildActivity(spec, activityEnv()));
});

// An activity of kind `boss` built from one gear page of the Wilderness fixtures, as the catalogue
// builds it: the id and the zone of the boss's row of boss-keys.json, and the monster rows the
// slice has for the page's subject.
export const wildernessActivity = (title) => once(`wilderness activity of ${wildernessGolden(title)}`, () => {
  const subject = subjectOf(title);
  const row = tables().bossKeys.rows.find((each) => each.strategyPage === title);
  if (!row) throw new Error(`boss-keys.json has no row whose strategy page is "${title}"`);
  const monsters = monsterRows()
    .filter((each) => each.page === subject)
    .map((each) => ({ name: each.name, version: monsterVersion(each), page: each.page }));
  return deepFreeze(buildActivity({
    id: `boss:${row.key}`,
    kind: 'boss',
    title: subject,
    pages: [{ page: wildernessParsedPage(title), role: 'strategy' }],
    monsters,
    slayer: null,
    wilderness: row.wilderness,
  }, activityEnv()));
});

// The catalogue of the skilling setups (buildSkilling()) over the pages of the skilling fixtures.
export const skillingCatalogue = () => once('skilling catalogue', () => buildSkilling({
  table: tables().skilling,
  skillIndex: skillIndex(),
  pages: (title) => (SKILLING_GOLDEN.includes(title) ? skillingParsedPage(title) : null),
  bossName: (key) => tables().bossKeys.rows.find((row) => row.key === key)?.name ?? null,
  env: activityEnv(),
}));

// The activity one gear page of the skilling fixtures is about, as the app builds it: a place of
// skilling.json, or a skilling boss with its id and its zone.
export const skillingActivity = (title) => once(`skilling activity of ${skillingGolden(title)}`, () => {
  const place = tables().skilling.places.find((each) => each.page === title);
  if (place !== undefined) return deepFreeze(skillingCatalogue().activity(place.id).activity);
  const boss = tables().bossKeys.rows.find((each) => each.strategyPage === title);
  return deepFreeze(buildActivity({
    id: `boss:${boss.key}`,
    kind: 'boss',
    title: boss.name,
    pages: [{ page: skillingParsedPage(title), role: 'strategy' }],
    monsters: [],
    slayer: null,
    skilling: boss.skilling,
    wilderness: boss.wilderness ?? undefined,
  }, activityEnv()));
});

// The general setup of a skill: "mining".
export const generalActivity = (skill) => once(`general setup of ${skill}`, () => deepFreeze(skillingCatalogue().activity(`skilling:${skill}`).activity));

// One alternative as a test writes it: a wiki name, with [a footnote] and {a remark} behind it.
function writtenAlt(written) {
  return {
    wikiName: written.replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ').replace(/\s+/g, ' ').trim(),
    file: null,
    annotations: [...written.matchAll(/\{([^}]*)\}/g)].map((match) => match[1]),
    notes: [...written.matchAll(/\[([^\]]*)\]/g)].map((match) => ({ text: match[1], name: null })),
  };
}

// One row of a gear list as a test writes it, read into a parsed cell. "A / B > C + D" is two
// parts ("+"); the first has two tiers (">"), and its first tier two alternatives ("/"). The
// signs stand between spaces, and a sign inside a footnote or a remark separates nothing.
// "text: None" is a cell without an item.
function writtenCell(written, row) {
  if (written.startsWith('text:')) return { row, parts: [], lead: null, text: written.slice('text:'.length).trim() };

  const parts = [{ tiers: [{ alts: [] }] }];
  let from = 0;
  const add = (to) => parts.at(-1).tiers.at(-1).alts.push(writtenAlt(written.slice(from, to)));
  for (const match of written.matchAll(/\[[^\]]*\]|\{[^}]*\}| ([+>/]) /g)) {
    const sign = match[1];
    if (sign === undefined) continue;
    add(match.index);
    from = match.index + match[0].length;
    if (sign === '+') parts.push({ tiers: [{ alts: [] }] });
    if (sign === '>') parts.at(-1).tiers.push({ alts: [] });
  }
  add(written.length);
  return { row, parts, lead: null, text: null };
}

// A parsed page with one gear table, written by hand. slots: { [gearSlot]: [row] }, each row
// written as writtenCell() reads it; row k of a list is wiki row k + 1. A new, unfrozen page on
// every call, so a test can add an inventory or a loadout before it builds an activity.
export function syntheticPage(slots, { style = null, tabLabel = null } = {}) {
  const title = 'Synthetic';
  const gearSlots = Object.fromEntries(
    Object.entries(slots).map(([slot, rows]) => [slot, rows.map((written, i) => writtenCell(written, i + 1))]),
  );
  return {
    title,
    revid: 1,
    timestamp: '2026-10-13T08:00:00Z',
    checkedAt: FIXTURE_NOW,
    stale: false,
    crossCheck: 'ok',
    variants: [{
      id: `${title}#g0`,
      page: title,
      order: 0,
      kind: 'table',
      label: tabLabel ?? style ?? 'Setup 1',
      tabLabel,
      style,
      headingPath: [],
      gear: { slots: gearSlots },
      loadouts: [],
      inventories: [],
    }],
    extras: [],
  };
}

// → Activity with one table variant, built through buildActivity() from syntheticPage(). It is
// about no monster and has the id "boss:synthetic".
export function syntheticActivity(slots, options, env = activityEnv()) {
  const spec = {
    id: 'boss:synthetic',
    kind: 'boss',
    title: 'Synthetic',
    pages: [{ page: syntheticPage(slots, options), role: 'strategy' }],
    monsters: [],
    slayer: null,
  };
  return deepFreeze(buildActivity(spec, env));
}

// → Activity of a page of several gear tables written by hand, with grids that belong to no table
// (as the Abyssal Sire's one inventory), about no monster and with the id "boss:synthetic".
// tables: [{ label, slots }], each written as syntheticPage() reads it, the variants
// "Synthetic#g0", "Synthetic#g1" and on. grids: [written], each as the wiki writes an
// {{Inventory}}, the extras "Inventory 1", "Inventory 2" and on.
export function syntheticTables(tables, grids = [], env = activityEnv()) {
  const variants = tables.map(({ label, slots }, i) => ({ ...syntheticPage(slots, { tabLabel: label }).variants[0], id: `Synthetic#g${i}`, order: i }));
  const extras = grids.map((written, i) => {
    const [template] = findTemplates(written, ['Inventory']);
    return { label: `Inventory ${i + 1}`, headingPath: [], ...parseInventory(template), runePouch: null, source: 'Inventory' };
  });
  const page = { ...syntheticPage({}), variants, extras };
  return buildActivity({ id: 'boss:synthetic', kind: 'boss', title: 'Synthetic', pages: [{ page, role: 'strategy' }], monsters: [], slayer: null }, env);
}

// → Activity of a page written by hand with gear tables and example loadouts, about no monster and
// with the id "boss:synthetic": the shapes of the pages whose grids switch Void helms (Theatre of
// Blood, Barrows, Zulrah), which are no fixtures. tables: [{ label, slots, grids }], slots as
// syntheticPage() reads them and grids the table's own inventories, the variants "Synthetic#g0",
// "Synthetic#g1" and on. examples: [{ label, worn, grid }], each an example whose loadout of its
// label wears `worn` ({ [slot]: wiki name }) and carries `grid`, the variants "Synthetic#l0" and on,
// after the tables. A grid is { label, cells }, its cells the values of an {{Inventory}} as the wiki
// writes them ("Shark", "Bolt rack\\100", "" for an empty slot).
export function syntheticLoadouts(tables, examples = [], env = activityEnv()) {
  const gridOf = ({ label, cells }, source) => {
    const [template] = findTemplates(`{{Inventory|${cells.join('|')}}}`, ['Inventory']);
    return { label, headingPath: [], ...parseInventory(template), runePouch: null, source };
  };
  const own = tables.map(({ label, slots, grids = [] }, i) => ({
    ...syntheticPage(slots, { tabLabel: label }).variants[0],
    id: `Synthetic#g${i}`,
    order: i,
    inventories: grids.map((grid) => gridOf(grid, 'Inventory')),
  }));
  const loadouts = examples.map(({ label, worn, grid }, i) => {
    const inventory = gridOf(grid, 'Loadout');
    const loadout = {
      label,
      source: 'Loadout',
      worn: Object.fromEntries(Object.entries(worn).map(([slot, wikiName]) => [slot, { wikiName, anchor: null, qty: null }])),
      inventory,
      runePouch: null,
    };
    return { id: `Synthetic#l${i}`, page: 'Synthetic', order: tables.length + i, kind: 'example', label, tabLabel: label, style: null, headingPath: [], gear: null, loadouts: [loadout], inventories: [inventory] };
  });
  const page = { ...syntheticPage({}), variants: [...own, ...loadouts], extras: [] };
  return buildActivity({ id: 'boss:synthetic', kind: 'boss', title: 'Synthetic', pages: [{ page, role: 'strategy' }], monsters: [], slayer: null }, env);
}

// → Activity with one table variant that holds the two weapon lists of one gear table of the
// wiki and no other list: the weapon rows of a page that is no golden one, as the wiki wrote
// them. The table is the first of weapon-lists.json with that page and, when given, that
// style. It is read from its bucket cells alone, as the app reads a page whose wikitext did
// not line up, so the variant has no tab label and is named by its style. moreSlots adds
// lists the test writes itself, as bucket cells: { [bucketSlot]: [cellHtml] }.
export function weaponListActivity(pageName, style, moreSlots) {
  const subject = subjectOf(pageName);
  return deepFreeze(buildActivity({
    id: `boss:${pageSlug(subject)}`,
    kind: 'boss',
    title: subject,
    pages: [{ page: weaponListPage(pageName, style, moreSlots), role: 'strategy' }],
    monsters: [],
    slayer: null,
  }, activityEnv()));
}

// → ParsedPage of that table: what weaponListActivity() builds its activity from, for a test
// that hands the page to the catalogue instead.
export function weaponListPage(pageName, style, moreSlots = {}) {
  const list = weaponLists().find((entry) => entry.page_name === pageName && (style === undefined || entry.style === style));
  if (!list) throw new Error(`weapon-lists.json has no table of "${pageName}"${style === undefined ? '' : ` with the style "${style}"`}`);
  const slots = Object.fromEntries([['weapon', list.weapon], ['2h', list['2h']], ...Object.entries(moreSlots)].filter(([, cells]) => cells.length > 0));
  return parsePage({
    title: pageName,
    revid: null,
    timestamp: null,
    content: null,
    tables: [{ style: list.style, slots }],
    checkedAt: FIXTURE_NOW,
    stale: false,
    aligned: false,
  });
}

// → SetupContext for an account, over the fixture slices and the real curated tables, the death
// table among them. `more` replaces fields of the input, for a test that needs other monsters,
// another index, no prices or no death table.
export function contextFor(account, more = {}) {
  return createSetupContext({
    account,
    index: index(),
    groups: groups(),
    conditionIndex: conditionIndex(),
    classIndex: classIndex(),
    requiredIndex: requiredIndex(),
    combatClasses: tables().slayerCombatClasses,
    weaponOrder: weaponOrder(),
    specialOrder: specialOrder(),
    staffOrder: staffOrder(),
    sets: itemSets(),
    prices: prices(),
    monsters: monsterRows(),
    deathIndex: deathIndex(),
    skilling: skillIndex(),
    ...more,
  });
}

// → SetupCall for one variant of an activity. Without options the account is on no task. No
// boss has a kill count here. task: the account's task as the Slayer view hands it over
// ({ name, tier, master, location, unknownName }), monster: the monster page picked there; both
// null where the setup is asked for without a task. wildernessTask: the task must be done in the
// Wilderness, which the app says of a task that Krystilia assigned. zone and wilderness are what
// callZone() makes of the activity and that, as in the app; a test may give either itself. own, only:
// those of a setup that is for a task the account is not on (forTask(), setupTaskOf()), else left out.
export function callFor(anActivity, variant, {
  onTask = false, category = null, taskName = null, own = undefined, only = undefined, task = null, monster = null, wildernessTask = false, zone = undefined, wilderness = undefined,
} = {}) {
  const place = callZone(anActivity, wildernessTask);
  return {
    activity: anActivity,
    variant,
    taskCtx: { onTask, taskName, category, ...(own === undefined ? {} : { own }), ...(only === undefined ? {} : { only }) },
    kcOf: () => null,
    zone: zone === undefined ? place.zone : zone,
    wilderness: wilderness === undefined ? place.wilderness : wilderness,
    wildernessTask,
    task,
    monster,
  };
}

// The variant of an activity that carries a label; of several with one label, the first.
export function variantNamed(anActivity, label) {
  const variant = anActivity.variants.find((entry) => entry.label === label);
  if (!variant) {
    const labels = anActivity.variants.map((entry) => entry.label).join(', ');
    throw new Error(`"${anActivity.title}" has no variant "${label}"; it has ${labels}`);
  }
  return variant;
}

// → SetupResult of one variant of a golden page, for an account that holds one of the four
// banks and nothing else. onTask: true, false or 'unknown'; a task is named after the activity.
// The variants of the page are summarised on the way, as buildSetup() does without summaries.
export function setupFor(title, variantLabel, bankName, { onTask = false, mode = 'bank' } = {}) {
  const anActivity = activity(title);
  const task = { onTask, taskName: onTask === true ? anActivity.title : null };
  const call = callFor(anActivity, variantNamed(anActivity, variantLabel), task);
  return buildSetup(contextFor(accountWith({ bank: bank(bankName) })), call, mode);
}

// What buildCatalogue() takes, over the fixtures: the real boss table, the thirteen golden pages
// as the gear tables (every other strategy page is a page the data does not hold), the monster
// slice, and the Boss page, the ladder, the guides and the Combat Achievements whole. A test
// replaces a field to build the catalogue of other data.
export const catalogueInput = () => ({
  bossKeys: tables().bossKeys,
  pages: (title) => (GOLDEN.includes(title) ? parsedPage(title) : null),
  monsters: monsterRows(),
  bossPage: bossRows(),
  ladder: ladderRows(),
  moneyMaking: once('money making', () => deepFreeze(Object.fromEntries(rawMoneyMaking().map((row) => [row.page_name, Number(row.value)])))),
  combatAchievements: once('combat achievements', () => deepFreeze(rawCombatAchievements().map(({ name, tier, monster }) => ({ name, tier, monster })))),
  env: activityEnv(),
});

// → { bosses: [BossEntry], problems: [string] }: the boss catalogue over the fixtures.
export const catalogue = () => once('catalogue', () => deepFreeze(buildCatalogue(catalogueInput())));

// The catalogue entry of one boss, by its key ("vorkath", "kril-tsutsaroth").
export function entry(key) {
  const boss = catalogue().bosses.find((candidate) => candidate.key === key);
  if (!boss) throw new Error(`the catalogue has no boss "${key}"`);
  return boss;
}

// The Slayer catalogue over the fixtures (plan 5.6). The pieces below are what the engines hand
// to createSlayerCatalogue(), cut down to what the fixtures hold.

// The order of the gear-tables dataset: the thirteen golden pages, then the five of the Slayer fixtures.
export const gearTitles = () => once('gear titles', () => Object.freeze([...GOLDEN, ...SLAYER_GOLDEN]));

// The value of the slayer-tasks dataset: the 85 titles of the wiki's list, last read and checked
// at FIXTURE_NOW. The app holds the text of every page; the fixtures hold ten of them: the eight
// of taskPages(), and "Slayer task/Trolls" and "Slayer task/Kurasks", which are gear pages too.
// Every other title is a page whose text never arrived (content null).
export const slayerTasksValue = () => once('slayer tasks', () => {
  const texts = new Map([...taskPages(), rawPage('Slayer task/Trolls'), slayerRawPage('Slayer task/Kurasks')].map((page) => [page.title, page]));
  const pages = Object.fromEntries(taskList().map((title) => {
    const page = texts.get(title);
    return [title, { title, revid: page?.revid ?? null, timestamp: page?.timestamp ?? null, content: page?.content ?? null, checkedAt: FIXTURE_NOW, stale: false }];
  }));
  return deepFreeze({ titles: [...taskList()], listAt: FIXTURE_NOW, pages });
});

// (title) → ParsedPage|null over both datasets: a gear page of gearTitles() with its tables,
// else a task page of slayerTasksValue() that has its text, read as a page without bucket rows.
export function slayerPages(title) {
  if (GOLDEN.includes(title)) return parsedPage(title);
  if (SLAYER_GOLDEN.includes(title)) return slayerParsedPage(title);
  const page = Object.hasOwn(slayerTasksValue().pages, title) ? slayerTasksValue().pages[title] : null;
  if (typeof page?.content !== 'string') return null;
  return once(`parsed task page ${title}`, () => deepFreeze(parsePage({ ...page, tables: [] })));
}

// A parsed page of the fixtures under another title, for a test that needs a gear page the
// fixtures do not hold ("Frost dragon/Strategies"): the same tables, named after the new page.
export function pageAs(title, parsed) {
  const variants = parsed.variants.map((variant) => ({ ...variant, id: `${title}${variant.id.slice(parsed.title.length)}`, page: title }));
  return deepFreeze({ ...parsed, title, variants });
}

// What buildActivity() needs for a Slayer activity: as activityEnv(), with all 118 categories.
export const slayerEnv = () => ({ ...activityEnv(), categories: categories() });

// The boss catalogue the Slayer catalogue is built with: over the seventeen gear pages and the
// monster rows as the app holds them when the calculator filled in the attributes. Fourteen
// bosses have a setup here: the twelve of catalogue(), the Alchemical Hydra and the Grotesque
// Guardians.
export const slayerBosses = () => once('slayer bosses', () => deepFreeze(buildCatalogue({
  ...catalogueInput(),
  pages: (title) => (gearTitles().includes(title) ? slayerPages(title) : null),
  monsters: monsterRows({ attributes: true }),
  env: slayerEnv(),
})));

// What createSlayerCatalogue() takes, over the fixtures. A test replaces a field to build the
// catalogue of other data.
export const slayerCatalogueInput = () => ({
  monsters: monsterRows({ attributes: true }),
  categories: categories(),
  slayerTasks: slayerTasksValue(),
  gearTitles: gearTitles(),
  pages: slayerPages,
  bosses: slayerBosses().bosses,
  aliases: tables().slayerTaskAliases,
  env: slayerEnv(),
});

// → SlayerCatalogue over the fixtures. What it hands out is frozen, as every shared value here.
export const slayerCatalogue = () => once('slayer catalogue', () => {
  const built = createSlayerCatalogue(slayerCatalogueInput());
  return Object.freeze({
    ...built,
    entry: (category) => deepFreeze(built.entry(category)),
    unknown: () => deepFreeze(built.unknown()),
    activity: (id) => deepFreeze(built.activity(id)),
  });
});

// The Slayer entry of one wiki category ("Blue Dragons").
export function slayerEntry(category) {
  const found = slayerCatalogue().entry(category);
  if (!found) throw new Error(`the Slayer catalogue has no category "${category}"`);
  return found;
}

// The bosses of slayerBosses() that a row of the required-items table applies to.
const REQUIRED_BOSSES = Object.freeze(['vorkath', 'alchemical-hydra', 'grotesque-guardians']);

// The entry of slayerBosses() for one boss, by its key.
export function slayerBoss(key) {
  const boss = slayerBosses().bosses.find((candidate) => candidate.key === key);
  if (!boss) throw new Error(`the boss catalogue of the Slayer fixtures has no boss "${key}"`);
  return boss;
}

// → [Activity]: every activity of the Slayer fixtures a setup can be asked for: the task of each
// of the 117 categories (31 of them with their monsters in the fixture rows; the others are
// the general tables against no monster), the strategy page of the Basilisk Knight, and the
// three bosses a row of the required-items table applies to (Vorkath, the Alchemical Hydra,
// the Grotesque Guardians). 121 in all; every row of the table applies to one of them.
export const slayerFixtureActivities = () => once('slayer fixture activities', () => Object.freeze([
  ...slayerCatalogue().categories.map((category) => slayerEntry(category).activity),
  slayerCatalogue().activity('monster:basilisk-knight').activity,
  ...REQUIRED_BOSSES.map((key) => slayerBoss(key).activity),
]));

// → SetupCall for one variant of a Slayer activity as the Slayer view asks for it: the account
// is on that task (onTask: false builds it for an account that is on none), with the task's
// master, its location and the monster picked there when given. A task of Krystilia's, and one
// whose location names the Wilderness, is a Wilderness task, as the app reads it (plan 5.7; the
// stage 3b part 1 plan, D3). unknownName: the name of a task GearScape
// has no data for, as the account holds it; the task is then shown under that name.
export function taskCall(anActivity, variant, { onTask = true, monster = null, location = null, master = null, unknownName = null } = {}) {
  const name = unknownName ?? anActivity.title;
  const task = onTask === true
    ? { name, tier: anActivity.slayer?.tier ?? 'boss', master, location, unknownName }
    : null;
  return callFor(anActivity, variant, {
    onTask,
    taskName: onTask === true ? name : null,
    category: onTask === true ? anActivity.slayer?.category ?? null : null,
    task,
    monster,
    wildernessTask: onTask === true && isWildernessTask(master, location),
  });
}

// → SetupCall for the readiness of one catalogue entry, as the app builds it: the task match is
// the entry's own, and a kill count is looked up in `bosses` by boss key.
export function readinessCall(boss, account, bosses = catalogue().bosses) {
  return {
    activity: boss.activity,
    variant: null,
    taskCtx: setupTaskOf(boss, bossOnTask(boss, sectionValue(account, 'slayer'))),
    kcOf: (key) => {
      const other = bosses.find((candidate) => candidate.key === key);
      return other ? killCount(other, account) : null;
    },
    // As the app's call of a boss, for an account on no task of Krystilia's.
    ...callZone(boss.activity, false),
    wildernessTask: false,
  };
}

// → ReadinessResult of one boss of the catalogue for an account. `more` replaces fields of the
// context, as in contextFor().
export function readinessFor(key, account, more = {}) {
  const boss = entry(key);
  const ctx = contextFor(account, more);
  const call = readinessCall(boss, account);
  return buildReadiness(boss, ctx, call, boss.activity ? summariseVariants(ctx, call) : null);
}

// → [{ id, qty }] of the bank 'early', 'mid', 'late', 'edge', 'void', 'sets', 'skiller' or 'skiller-low'.
export function bank(name) {
  const banks = fixture('banks.json');
  if (!Object.hasOwn(banks, name)) throw new Error(`no bank "${name}"; the banks are ${Object.keys(banks).join(', ')}`);
  return once(`bank ${name}`, () => deepFreeze(banks[name].items.map(({ id, qty }) => ({ id, qty }))));
}

const ITEM_SECTIONS = ['bank', 'inventory', 'equipment', 'storage'];

// An account named "Test Main" that holds the sections it is given and no other: a key that is
// left out, undefined or null is a section the account does not have. An item section is given
// as its item list ([{ id, qty }]), every other section as its value. Each section is dated
// FIXTURE_NOW - 3 h and comes from the exporter where the account model allows that for the
// section, else from the section's own source (kill counts come from the hiscores).
// `bankSource: 'questhelper'` gives the bank that source. `manual` is merged into the empty
// manual entries. A test that needs a complete owned pool passes inventory: [] and
// equipment: [] next to the bank.
export function accountWith({ manual, ...given } = {}, { bankSource = 'exporter' } = {}) {
  const at = FIXTURE_NOW - 3 * HOUR_MS;
  const sections = {};
  for (const [name, value] of Object.entries(given)) {
    if (!Object.hasOwn(SECTION_SOURCES, name)) throw new TypeError(`accountWith: "${name}" is not a section of the account`);
    if (value === undefined || value === null) continue;
    const allowed = SECTION_SOURCES[name];
    const source = name === 'bank' ? bankSource : allowed.includes('exporter') ? 'exporter' : allowed[0];
    if (!allowed.includes(source)) throw new TypeError(`accountWith: the ${name} section cannot come from "${source}"`);
    sections[name] = { value: ITEM_SECTIONS.includes(name) && Array.isArray(value) ? { items: value } : value, at, source };
  }
  // Through the account model, so the account is one the app could have stored: values are
  // copied, and a new account is built on every call.
  const partial = { rsn: 'Test Main', mode: 'main', modeSource: 'exporter', sections };
  const { account } = applyPartial(emptyAccount('rsn:test main', 'Test Main'), partial, at);
  return { ...account, manual: { ...account.manual, ...structuredClone(manual ?? {}) } };
}
