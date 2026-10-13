// Test data of the Setup Advisor: reads the fixtures under test/fixtures/setup (cut from saved
// wiki data by scripts/fixtures/cut-setup-fixtures.mjs) and builds what the tests share from
// them. Every value is built on first use and only once. What comes straight from a fixture
// file is frozen, so no test can change what another one reads.
//
// The file stays importable under plain Node, because the smoke-profile script uses it too:
// fixtures are read with readFileSync, and nothing here imports a JSON file or vitest.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SECTION_SOURCES, applyPartial, emptyAccount } from '../../../src/shared/account.js';
import { createOwnership, resolveItemSets } from '../../../src/shared/items/ownership.js';
import { buildWikiItemIndex, normaliseItemRows } from '../../../src/shared/items/wikiIndex.js';
import { normaliseGearBucketRows, parsePage } from '../../../src/shared/setup/page.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/setup');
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

// → { title, revid, timestamp, content }; revid is null, the pages were saved without one.
export function rawPage(title) {
  return fixture(`pages/${pageSlug(golden(title))}.json`);
}

// The raw recommended_equipment bucket rows of one golden page, in bucket order; all 53 without a title.
export function rawBucketRows(title) {
  const rows = fixture('bucket-rows.json');
  if (title === undefined) return rows;
  return once(`bucket-rows of ${golden(title)}`, () => Object.freeze(rows.filter((row) => row.page_name === title)));
}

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

// → [{ id, qty }] of the bank 'early', 'mid', 'late' or 'edge'.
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
