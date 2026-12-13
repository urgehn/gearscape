// Cuts every file under test/fixtures/setup/ from the saved wiki data of stage 2a (plan
// section 2): thirteen gear-table pages whole, their bucket rows, the weapon lists of every gear
// table, and the slices of the item, equipment, price and monster data that those name. The
// fixtures are committed; run this only to re-cut them, for example after adding a name to
// setup-extra-names.json:
//
//   node scripts/fixtures/cut-setup-fixtures.mjs --saved <dir> [--out <dir>]
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout); --out
// defaults to test/fixtures/setup. Nothing is fetched. The cut is deterministic: rows keep the
// order of the saved data, and a second run changes no byte.
//
// The five gear pages of the Slayer fixtures (test/fixtures/slayer, cut by
// cut-slayer-fixtures.mjs) and the six of the Wilderness fixtures (test/fixtures/wilderness, cut by
// cut-wilderness-fixtures.mjs) are named here too: the slices are the one item, equipment, price
// and monster data of all three folders, so they hold what those pages name as well. So do the
// twenty-three gear pages of the skilling fixtures (test/fixtures/skilling, cut by
// cut-skilling-fixtures.mjs).
//
// The set alternative plan (task 4) adds the pages the sets table (src/shared/data/equipment-sets.json)
// quotes, whole, as set-pages.json; the items of every piece, companion and enhancer of that table,
// whose names the list `equipment` of setup-extra-names.json must hold; and two banks of its
// map `extraBanks`, behind the four of before. It refuses a bank item whose id the slices lack.
//
// The prayer rulings add to the monster rows the fields attack_style and max_hit of the bucket saved
// for them (loadSaved() joins them in); see the README's "Monster attacks".
//
// Stage 3b part 2 (task 1) adds the items of every tool, outfit and item the skilling table
// (src/shared/data/skilling.json) names: skillingNames() reads them off the table itself, so the
// list of extra names does not repeat them. It also adds the banks `skiller` and `skiller-low` to
// `extraBanks`.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normaliseMonsterRows } from '../../src/shared/bosses/monsters.js';
import { parsePage } from '../../src/shared/setup/page.js';
import { pageEntries } from '../data/check-parsers.mjs';
import { loadSaved, savedRoot } from '../data/saved.mjs';
import { setQuotePages } from '../data/validate-curated.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = path.resolve(HERE, '../../test/fixtures/setup');
const EXTRA_NAMES_FILE = path.join(HERE, 'setup-extra-names.json');
// The sets table, whose quoted pages and whose items the fixtures hold (set alternative plan, task 4).
const EQUIPMENT_SETS_FILE = path.resolve(HERE, '../../src/shared/data/equipment-sets.json');
// The skilling table, whose items the fixtures hold (stage 3b part 2 plan, task 1).
const SKILLING_FILE = path.resolve(HERE, '../../src/shared/data/skilling.json');
// The group table, whose members the fixtures hold (stage 3b part 2 plan, task 2).
const WIKI_GROUPS_FILE = path.resolve(HERE, '../../src/shared/data/wiki-groups.json');
// And the equivalents, of which those without an equipment row are named by their item pages.
const ITEM_EQUIVALENTS_FILE = path.resolve(HERE, '../../src/shared/data/item-equivalents.json');

// The golden pages of amendment section 18.1, in its order.
const GOLDEN = [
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
  // The thirteenth (set alternative plan, task 1): the page of the regression test of the
  // switches from the bank, whose one inventory belongs to no gear table.
  'Abyssal Sire/Strategies',
];

// The gear pages of the Slayer fixtures (3a plan, task 1): the wiki's general Slayer setup, a
// task page with gear tables of its own, the strategy page of a special monster and those of
// two Slayer bosses. cut-slayer-fixtures.mjs writes them; here they only add names to the slices.
export const SLAYER_GOLDEN = [
  'Slayer training',
  'Slayer task/Kurasks',
  'Basilisk Knight/Strategies',
  'Alchemical Hydra/Strategies',
  'Grotesque Guardians/Strategies',
];

// The gear pages of the Wilderness fixtures (Wilderness plan D21): the strategy pages of five
// bosses fought in the Wilderness and of the King Black Dragon, reached through it.
// cut-wilderness-fixtures.mjs writes them; here they only add names to the slices.
export const WILDERNESS_GOLDEN = [
  "Vet'ion/Strategies",
  "Calvar'ion/Strategies",
  'Callisto/Strategies',
  'Chaos Elemental/Strategies',
  'Crazy archaeologist/Strategies',
  'King Black Dragon/Strategies',
];

// The gear pages of the skilling fixtures (stage 3b part 2 plan, task 1): the nineteen skilling
// places of the wiki's gear tables, in the order of src/shared/data/skilling.json, and the strategy
// pages of the four skilling bosses. cut-skilling-fixtures.mjs writes them; here they only add
// names to the slices.
export const SKILLING_GOLDEN = [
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
];

// Monster pages whose rows the tests of the boss catalogue, the conditions, Slayer and the
// Wilderness read: the last six are the bosses of WILDERNESS_GOLDEN.
const MONSTER_PAGES = [
  'Vorkath', 'Zulrah', "K'ril Tsutsaroth", 'Dagannoth Prime', 'Dagannoth Rex', 'Dagannoth Supreme',
  'TzKal-Zuk', 'TzTok-Jad', 'Doom of Mokhaiotl', 'Sol Heredit', 'Yama', 'Great Olm', 'Bryophyta', 'Obor',
  'Dusk', 'Dawn', 'Kraken', 'Cave kraken', 'Abyssal Sire', 'Abyssal demon', 'Blue dragon', 'Gargoyle',
  "Vet'ion", "Calvar'ion", 'Callisto', 'Chaos Elemental', 'Crazy archaeologist', 'King Black Dragon',
];

// Slayer categories whose monster rows are kept whole, so that the Slayer catalogue of the
// tests has every monster of these tasks: fifteen the tests of stage 3a build setups for, and
// the six whose special is the wiki's own gear table for the task (3a plan, question Q3).
export const SLAYER_CATEGORIES = [
  'Trolls', 'Kurask', 'Turoth', 'Banshees', 'Lizards', 'Cave Horrors', 'Basilisks', 'Hydras', 'Gargoyles',
  'Blue Dragons', 'Rockslugs', 'Kalphite', 'Greater Demons', 'Lizardmen', 'Gryphons',
  'Frost Dragons', 'Lava Dragons', 'Skeletal Wyverns', 'Venators', 'Metal Dragons', 'Revenants',
];

// The fourth bank. It is not an account: it holds what no golden page lists and none of the three
// saved banks holds, so that the rules about task headgear, sets and broken items are tested on
// something. A line names an equipment.json row by name and version, or gives the id of an item
// that has no equipment row together with the item name that id must carry. The `bankItems` of
// setup-extra-names.json come after these lines: the Fighter torso (or), an ornamented copy on a
// page of its own that the death table reaches only through the alias family of the Fighter torso
// (Wilderness plan D25).
const EDGE_BANK = {
  describe: 'Edge cases, not an account: task headgear that is not a Slayer helmet, incomplete Dharok and Shayzien (5) sets, broken copies, an ornamented copy on a page of its own.',
  lines: [
    { name: 'Black mask (i)', version: '(10)' }, // 11774: task headgear that is not a Slayer helmet
    { name: "Dharok's helm", version: 'Undamaged' }, // 4716
    { name: "Dharok's platebody", version: '0' }, // 4896: the broken copy, so the set has one whole piece
    { name: 'Shayzien helm (5)' }, // 13379
    { name: 'Shayzien body (5)' }, // 13381
    { name: 'Shayzien greaves (5)' }, // 13380: three of the five pieces
    { name: "Karil's leathertop", version: '0' }, // 4944: a broken copy of an item the K'ril Tsutsaroth tables list
    { id: 33480, item: 'Elite void top (l) (broken)' }, // a broken copy with no equipment row and no alias
    { name: 'Abyssal whip' }, // 4151
    { name: 'Rune kiteshield' }, // 1201
    { id: 385, item: 'Shark', qty: 50 },
    { id: 2434, item: 'Prayer potion(4)', qty: 5 },
    { id: 995, item: 'Coins', qty: 100000 },
  ],
};

// When the saved answers were fetched, by the dates of the saved files.
const FETCHED = {
  pages: '2026-10-13',
  gearBucket: '2026-10-12',
  itemAndMonsterBuckets: '2026-10-13',
  itemValues: '2026-10-13',
  rest: '2026-10-12',
  // R1 of the set alternative plan, by its scout (2.3).
  setPages: '2026-10-15',
  // The infobox_monster bucket with attack_style and max_hit (the prayer rulings, "Sources").
  attackBucket: '2026-12-12',
};

// The file name of a golden page: its title in lower case, every run of other characters a dash.
export const pageSlug = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-');

// The form item names are collected and compared in: lower case, '_' as a space, no '#anchor'.
const nameKey = (name) => name.split('#')[0].replaceAll('_', ' ').replace(/\s+/g, ' ').trim().toLowerCase();

// --- Bucket cells ---------------------------------------------------------------------------

// An item token of a bucket cell (amendment 5.1 step 3): a picture with a link target, inside
// an optional plink wrapper.
const TOKEN = /(?:<span class="plinkp?-template">)?\[\[File:([^\]|]*)(?:\|[^\]|]*)*?\|link=([^\]|]*)(?:\|[^\]|]*)*\]\](?:<\/span>)?/g;
const PLAIN_LINK = /\[\[(?!File:)([^\]|]*)(?:\|[^\]]*)?\]\]/gi;
const STRIP_MARKER = /'"`UNIQ--[\w-]*?-QINU`"'/g;
// A tag. Quoted attribute values are read as a whole, so a '>' inside one does not end the tag.
const TAG = /<\/?[a-z][a-z0-9]*(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
const LINE_BREAK = /^<\/?br\s*\/?>$/i;

const sameTarget = (a, b) => a.replaceAll('_', ' ').trim() === b.replaceAll('_', ' ').trim();
const textBetween = (text) => text.replace(STRIP_MARKER, '').replace(TAG, (tag) => (LINE_BREAK.test(tag) ? tag : ''));

// A bucket cell cut down to what says which items it lists and how they are separated: each
// item token becomes [[File:F|link=L]], and the text between the tokens stays without strip
// markers and without tags other than line breaks. The plain link that repeats a token's target
// right after it is part of the token and goes; any other link stays, because a link without a
// picture can be an alternative of its own (amendment 5.1 step 7).
export function reduceCell(cell) {
  let reduced = '';
  let from = 0;
  for (const token of cell.matchAll(TOKEN)) {
    const [whole, file, link] = token;
    reduced += `${textBetween(cell.slice(from, token.index))}[[File:${file}|link=${link}]]`;
    from = token.index + whole.length;
    const follower = /^\[\[([^\]|]*)(?:\|[^\]]*)?\]\]/.exec(cell.slice(from));
    if (follower && sameTarget(follower[1], link)) from += follower[0].length;
  }
  return reduced + textBetween(cell.slice(from));
}

const cellsOf = (bucketRow) => Object.values(JSON.parse(bucketRow.json)['Recommended Equipment'] ?? {}).flat();

// What a bucket cell links to: the targets of its item tokens, and those of its plain links.
const tokenTargets = (cell) => [...cell.matchAll(/\|link=([^\]|]*)/g)].map((match) => match[1]);
const plainTargets = (cell) => [...cell.matchAll(PLAIN_LINK)].map((match) => match[1]);

// --- Wikitext templates ---------------------------------------------------------------------

// The index after the '}}' that closes the template opening at `start`, or -1 when it never closes.
function templateEnd(text, start) {
  let depth = 0;
  for (let i = start; i < text.length - 1; i += 1) {
    const pair = text.slice(i, i + 2);
    if (pair === '{{') {
      depth += 1;
      i += 1;
    } else if (pair === '}}') {
      depth -= 1;
      i += 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

// The parameters of every call of one of `names` in `text`, as { named, value }. Parameters are
// split at '|' outside nested templates and links; one is named when a '=' stands before any of those.
function templateParams(text, names) {
  const opening = new RegExp(`\\{\\{\\s*(?:${names.map((name) => name.replace(' ', '[ _]')).join('|')})\\s*(?=\\||\\}\\})`, 'gi');
  const params = [];
  for (const match of text.matchAll(opening)) {
    const end = templateEnd(text, match.index);
    if (end === -1) continue;
    const inner = text.slice(match.index + match[0].length, end - 2);
    let depth = 0;
    let piece = '';
    const pieces = [];
    for (let i = 0; i < inner.length; i += 1) {
      const pair = inner.slice(i, i + 2);
      if (pair === '{{' || pair === '[[' || pair === '}}' || pair === ']]') {
        depth += pair === '{{' || pair === '[[' ? 1 : -1;
        piece += pair;
        i += 1;
      } else if (inner[i] === '|' && depth === 0) {
        pieces.push(piece);
        piece = '';
      } else {
        piece += inner[i];
      }
    }
    pieces.push(piece);
    // The first piece is what stands between the template name and the first '|': nothing.
    for (const raw of pieces.slice(1)) {
      const equals = raw.indexOf('=');
      const nested = raw.search(/\{\{|\[\[/);
      const named = equals !== -1 && (nested === -1 || equals < nested);
      params.push({ named, value: (named ? raw.slice(equals + 1) : raw).trim() });
    }
  }
  return params;
}

// Every item name the inventory, worn-gear, rune-pouch and loadout templates of a page give: each
// parameter value up to its first ';' or '\' (amendment 5.2), and the items a {{MinPrice}} in a
// value chooses between. Layout values such as "left" come along and match no item.
function pageNames(wikitext) {
  const text = wikitext.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  const names = [];
  for (const { value } of templateParams(text, ['Inventory', 'Equipment', 'Rune pouch', 'Loadout'])) {
    names.push(value.split(/[;\\]/)[0]);
    for (const choice of templateParams(value, ['MinPrice'])) {
      if (!choice.named) names.push(choice.value.split(/[;\\]/)[0]);
    }
  }
  return names;
}

// --- The cut --------------------------------------------------------------------------------

const numericIds = (row) => (row.item_id ?? []).filter((id) => /^\d+$/.test(id)).map(Number);

// → [string]: what is wrong with the list of extra names, read against the saved data (or, in
// a test, against the slices cut from it). A name or id the data does not know is a typing
// mistake: it would add nothing, and the test that asked for it would fail far from here.
// extra: { equipment?: [string], names: [string], questItems?: [string], ids: [int], bankItems?: { [bank]: [{ id, qty, name }] },
//         extraBanks?: { [bank]: { describe, like?: bank, items: [{ id, qty, name }] } } }
//   equipment: names of equipment.json rows, compared exactly. The curated tables resolve worn
//     items and weapons by that name, and the file spells some names unlike the wiki ("Boots of
//     Brimstone", "Staff of the Dead"), which a comparison in lower case would not notice.
//   names: item names or item pages, compared in the form the cutter collects names in.
//   questItems: the same, for the items the quests of test/fixtures/progress need (their
//     items_required); cut-progress-fixtures.mjs holds the list to those quests.
//   bankItems: items the cutter appends to a bank of banks.json, each an id with the name an
//     item row gives it, and a whole positive quantity.
//   extraBanks: banks the cutter writes behind the four of before (the set alternative plan, task
//     4), each with a sentence that describes it and items as those of bankItems, no id twice. like
//     names a bank written before it whose items stand before its own (stage 3b part 2 plan, section
//     8: the skiller bank is the mid bank and more); allBanks() puts them together.
export function extraProblems(extra, { itemRows, equipment }) {
  const equipmentNames = new Set(equipment.map((row) => row.name));
  const knownNames = new Set(itemRows.flatMap((row) => [nameKey(row.item_name ?? ''), nameKey(row.page_name)]));
  const knownIds = new Set(itemRows.flatMap(numericIds));
  const bankItems = Object.entries(extra.bankItems ?? {}).flatMap(([bank, items]) => (Array.isArray(items) ? items : [null]).map((item) => [bank, item]));
  const bankItemProblem = ([bank, item]) => {
    const isWhole = (value) => Number.isInteger(value) && value > 0;
    if (!item || !isWhole(item.id) || !isWhole(item.qty) || typeof item.name !== 'string') return `bankItems.${bank}: an item is { id, qty, name } with a whole positive id and quantity`;
    const named = itemRows.some((row) => row.item_name === item.name && numericIds(row).includes(item.id));
    return named ? null : `bankItems.${bank}: no item row gives the id ${item.id} the name "${item.name}"`;
  };
  const extraBankProblems = Object.entries(extra.extraBanks ?? {}).flatMap(([bank, value]) => {
    if (!value || typeof value.describe !== 'string' || value.describe.trim() === '' || !Array.isArray(value.items) || value.items.length === 0) {
      return [`extraBanks.${bank}: a bank is { describe, items: [{ id, qty, name }] }`];
    }
    const ids = value.items.map((item) => item?.id);
    return [
      ...(value.like === undefined || (typeof value.like === 'string' && value.like !== '') ? [] : [`extraBanks.${bank}: like is the name of a bank`]),
      ...value.items.map((item) => bankItemProblem([bank, item])).filter((problem) => problem !== null).map((problem) => problem.replace(/^bankItems\./, 'extraBanks.')),
      ...(new Set(ids).size === ids.length ? [] : [`extraBanks.${bank}: an id stands twice`]),
    ];
  });
  return [
    ...(extra.equipment ?? []).filter((name) => !equipmentNames.has(name)).map((name) => `no equipment row is named "${name}"`),
    ...[...extra.names, ...(extra.questItems ?? [])].filter((name) => !knownNames.has(nameKey(name))).map((name) => `no item row carries "${name}"`),
    ...extra.ids.filter((id) => !knownIds.has(id)).map((id) => `no item row carries the id ${id}`),
    ...bankItems.map(bankItemProblem).filter((problem) => problem !== null),
    ...extraBankProblems,
  ];
}

// written: the banks of before, { [bank]: { describe, items } }; extra: the extra list, whose bankItems
// stand behind the items of the bank they name and whose extraBanks come after the banks of before.
// → { [bank]: { describe, items: [{ id, qty, name }] } }. Throws for an extra bank that exists already,
// one that is like a bank not written before it, an item a bank holds twice by that, and bankItems
// of no bank.
export function allBanks(written, extra) {
  const itemsOf = (items) => items.map(({ id, qty, name }) => ({ id, qty, name }));
  const clash = Object.keys(extra.extraBanks ?? {}).filter((name) => Object.hasOwn(written, name));
  if (clash.length > 0) throw new Error(`setup-extra-names.json: extraBanks names a bank that exists already: "${clash.join('", "')}"`);
  const banks = {};
  // The items of a bank of before stay as its file writes them.
  const extraBanks = Object.entries(extra.extraBanks ?? {}).map(([name, bank]) => [name, { ...bank, items: itemsOf(bank.items) }]);
  for (const [name, { describe, like, items }] of [...Object.entries(written), ...extraBanks]) {
    if (like !== undefined && !Object.hasOwn(banks, like)) throw new Error(`setup-extra-names.json: the bank "${name}" is like "${like}", which is no bank before it`);
    const held = [...(like === undefined ? [] : banks[like].items), ...items, ...itemsOf(extra.bankItems?.[name] ?? [])];
    const twice = held.map((item) => item.id).filter((id, at, ids) => ids.indexOf(id) !== at);
    if (like !== undefined && twice.length > 0) throw new Error(`setup-extra-names.json: the bank "${name}" holds ${twice.join(', ')} twice, its own and those of "${like}"`);
    banks[name] = { describe, items: held };
  }
  const unknown = Object.keys(extra.bankItems ?? {}).filter((name) => !Object.hasOwn(banks, name));
  if (unknown.length > 0) throw new Error(`setup-extra-names.json: bankItems names no bank "${unknown.join('", "')}"`);
  return banks;
}

// sets: the sets table. → every name of its pieces, companions and enhancers, each once, in the
// order of the table.
export function setNames(sets) {
  const names = Object.values(sets?.sets ?? {}).flatMap((set) => [
    ...(set.pieces ?? []).flatMap((piece) => piece.anyOf ?? Object.values(piece.byClass ?? {}).flat()),
    ...(set.companion?.anyOf ?? []),
    ...(set.enhancer?.anyOf ?? []),
  ]);
  return [...new Set(names)];
}

// table: the skilling table. → every item it names, each once, in the order of the table: the tools
// and hand tools with their other looks and what they need beside them, the two forms of the tools
// that swap hands, the pieces of the outfits and the light ones, what a skill wears and packs, what one
// of its bosses packs, and what a place packs and trains with. A tool that names its equipment row gives
// that name.
export function skillingNames(table) {
  const names = [
    ...Object.values(table?.tools ?? {}).flatMap((tool) => tool.rows.flatMap((row) => [row.item?.name ?? row.name, ...(row.looks ?? [])])),
    ...Object.values(table?.handTools ?? {}).flatMap((tool) => tool.rows.flatMap((row) => [row.name, ...(row.looks ?? []), ...(row.with ?? [])])),
    ...(table?.swaps ?? []).flatMap((swap) => [swap.name, swap.offHand]),
    ...[...Object.values(table?.outfits ?? {}), table?.light].flatMap((outfit) => Object.values(outfit?.pieces ?? {}).flat()),
    ...(table?.skills ?? []).flatMap((row) => [...row.items, ...row.pack, ...(row.bosses ?? []).flatMap((boss) => boss.adds ?? [])].flatMap((entry) => entry.names ?? [])),
    ...(table?.places ?? []).flatMap((row) => [...[...(row.pack ?? []), ...(row.adds ?? [])].flatMap((entry) => entry.names ?? []), ...(row.goods?.items ?? [])]),
  ];
  return [...new Set(names)];
}

// table: wiki-groups.json. equivalents: item-equivalents.json. → every item a group names by itself,
// each once: its members, its lists by slot and its items without an equipment row (a rule names
// none); then the items of the rows of equivalents without one.
export function groupNames(table, equivalents) {
  const ofGroups = (table?.groups ?? []).flatMap((group) => [...(group.members ?? []), ...Object.values(group.bySlot ?? {}).flat(), ...Object.values(group.items ?? {}).flat()]);
  return [...new Set([...ofGroups, ...(equivalents?.rows ?? []).flatMap((row) => row.items ?? [])])];
}

// saved: the saved data; sets: the sets table. → [{ title, revid, timestamp, content }] of every page
// a quote of the table names, whole, in the order of their first quote; revid and timestamp are
// null where the page was fetched without them. Throws for a page the saved data lacks.
export function setPagesOf(saved, sets) {
  const pages = setQuotePages(saved);
  if (pages === null) throw new Error('the saved data has no set pages (set-alternative/data/pages_0.json): run scripts/data/fetch-sets.mjs --import first');
  const titles = [...new Set(Object.values(sets?.sets ?? {}).flatMap((set) => (set.evidence ?? []).map((entry) => entry.page)))];
  return titles.map((title) => {
    const page = pages.get(title);
    if (!page || typeof page.content !== 'string') throw new Error(`the sets table quotes the page "${title}", which the saved data does not hold`);
    return { title, revid: page.revid ?? null, timestamp: page.timestamp ?? null, content: page.content };
  });
}

// The gear pages `titles` as a fixture folder holds them, and their bucket rows in bucket order.
// → { pages: [{ title, revid, timestamp, content }], bucketRows }
export function gearPages(saved, titles) {
  const pages = titles.map((title) => {
    const page = saved.pages.get(title);
    if (!page) throw new Error(`the saved data has no page "${title}"`);
    return { title, revid: null, timestamp: page.timestamp, content: page.content };
  });
  return { pages, bucketRows: saved.bucketRows.filter((row) => titles.includes(row.page_name)) };
}

// The rows of the saved monster data the fixtures keep, in the order of the bucket: those of
// MONSTER_PAGES, and every row that carries one of SLAYER_CATEGORIES. A category is read as the
// app reads it: without the wiki's footnote markers, and without regard to case.
export function fixtureMonsterRows(monsterRows) {
  const wanted = new Set(SLAYER_CATEGORIES.map((category) => category.toLowerCase()));
  const categoriesOf = (row) => normaliseMonsterRows([row]).rows.flatMap((monster) => monster.categories).map((category) => category.toLowerCase());
  const carried = new Set();
  const kept = monsterRows.filter((row) => {
    const own = categoriesOf(row).filter((category) => wanted.has(category));
    for (const category of own) carried.add(category);
    return own.length > 0 || MONSTER_PAGES.includes(row.page_name);
  });

  const missing = [
    ...MONSTER_PAGES.filter((page) => !kept.some((row) => row.page_name === page)),
    ...SLAYER_CATEGORIES.filter((category) => !carried.has(category.toLowerCase())).map((category) => `the category ${category}`),
  ];
  if (missing.length > 0) throw new Error(`the saved data has no monster rows for ${missing.join(', ')}`);
  return kept;
}

// One line of the edge bank as a bank item. A line written as name and version must lead to
// exactly one equipment.json id; recolours and re-imbues that the alias file sends to another
// row of the same name and version do not count (Black mask (i) has three rows per charge).
function edgeItem(line, saved) {
  const qty = line.qty ?? 1;
  if (line.id !== undefined) {
    if (saved.equipment.some((row) => row.id === line.id)) {
      throw new Error(`edge bank: ${line.id} has an equipment row; write the line as its name and version`);
    }
    const named = saved.itemRows.some((row) => row.item_name === line.item && numericIds(row).includes(line.id));
    if (!named) throw new Error(`edge bank: no item row gives the id ${line.id} the name "${line.item}"`);
    return { id: line.id, qty, name: line.item };
  }
  const rows = saved.equipment.filter((row) => row.name === line.name && (line.version === undefined || row.version === line.version));
  const ids = new Set(rows.map((row) => row.id));
  const bases = rows.filter((row) => !ids.has(saved.aliases[row.id]));
  const label = line.version === undefined ? line.name : `${line.name}#${line.version}`;
  if (bases.length !== 1) {
    throw new Error(`edge bank: "${label}" resolves to ${bases.length} ids (${bases.map((row) => row.id).join(', ')}), not to one`);
  }
  return { id: bases[0].id, qty, name: label };
}

// A monster row with the attributes the DPS calculator lists for it: by name and version, else
// by name alone. The saved bucket was fetched without the field. A monster the calculator does
// not have keeps no field, which the app reads as "not known".
function withAttribute(row, dpsMonsters) {
  const cut = row.page_name_sub.indexOf('#');
  const version = cut === -1 ? '' : row.page_name_sub.slice(cut + 1);
  const sameName = dpsMonsters.filter((monster) => monster.name === row.name);
  const monster = sameName.find((candidate) => candidate.version === version) ?? sameName[0];
  return monster ? { ...row, attribute: [...monster.attributes] } : row;
}

// → Map<title, [tabLabel]>: for every saved gear page the tab label of each of its gear tables,
// in page order, as the page parser of the app reads it; null for a table outside a tab. The
// k-th table of a page is its k-th bucket row, which holds only when every row is a table and
// every page lines up with its rows.
function tabLabels(saved) {
  const entries = pageEntries(saved);
  const tables = entries.reduce((sum, entry) => sum + entry.tables.length, 0);
  if (tables !== saved.bucketRows.length) throw new Error(`${saved.bucketRows.length - tables} saved bucket rows hold no gear table`);
  return new Map(entries.map((entry) => {
    const page = parsePage(entry);
    if (page.crossCheck !== 'ok') throw new Error(`the saved page "${entry.title}" does not line up with its bucket rows`);
    return [entry.title, page.variants.filter((variant) => variant.kind === 'table').map((variant) => variant.tabLabel)];
  }));
}

function cut(saved, extra, sets, skillingTable, wikiGroups, equivalents) {
  // The item rows carry the wiki's value of each item (Wilderness plan, task 2), which the saved
  // rows of stage 2a lack: the saved data gives them from the Wilderness design's map.
  if (!(saved.itemValues instanceof Map)) {
    throw new Error("the saved data has no item values (wilderness/wiki/item-values.json): the item rows would be cut without the wiki's value");
  }

  // Pages and their bucket rows. Those of the Slayer, the Wilderness and the skilling fixtures are
  // read for their names only.
  const { pages, bucketRows } = gearPages(saved, GOLDEN);
  const slayer = gearPages(saved, SLAYER_GOLDEN);
  const wilderness = gearPages(saved, WILDERNESS_GOLDEN);
  const skilling = gearPages(saved, SKILLING_GOLDEN);
  const named = {
    pages: [...slayer.pages, ...wilderness.pages, ...skilling.pages],
    bucketRows: [...slayer.bucketRows, ...wilderness.bucketRows, ...skilling.bucketRows],
  };

  const labels = tabLabels(saved);
  const tablesSeen = new Map();
  const weaponLists = saved.bucketRows.flatMap((row) => {
    const table = JSON.parse(row.json);
    const slots = table['Recommended Equipment'] ?? {};
    const place = tablesSeen.get(row.page_name) ?? 0;
    tablesSeen.set(row.page_name, place + 1);
    if (!slots.weapon && !slots['2h']) return [];
    return [{
      page_name: row.page_name,
      // Some rows have no style and a few an empty one; both are "no style".
      style: typeof table.style === 'string' && table.style.trim() !== '' ? table.style : null,
      tabLabel: labels.get(row.page_name)[place],
      weapon: (slots.weapon ?? []).map(reduceCell),
      '2h': (slots['2h'] ?? []).map(reduceCell),
    }];
  });

  const problems = extraProblems(extra, saved);
  if (problems.length > 0) throw new Error(`setup-extra-names.json: ${problems.join('; ')}`);
  // The items of the sets table are kept by their equipment names, which the extra list holds.
  const unlisted = setNames(sets).filter((name) => !(extra.equipment ?? []).includes(name));
  if (unlisted.length > 0) throw new Error(`setup-extra-names.json: its list equipment lacks the names of the sets table ${JSON.stringify(unlisted)}`);
  const setPages = setPagesOf(saved, sets);

  // Banks, each with the bankItems of the extra list behind its own items: the three of the saved
  // file, the cutter's own edge bank, then the extraBanks of the extra list.
  const edge = EDGE_BANK.lines.map((line) => edgeItem(line, saved));
  if (Object.hasOwn(saved.banks, 'edge')) throw new Error('the saved banks hold a bank "edge" of their own');
  const banks = allBanks({ ...saved.banks, edge: { describe: EDGE_BANK.describe, items: edge } }, extra);
  const bankIds = new Set(Object.values(banks).flatMap((bank) => bank.items.map((item) => item.id)));
  // An equipment name is kept by the ids of its rows as well, whatever the item rows call the item.
  const equipmentNames = new Set(saved.equipment.map((row) => row.name));
  const ofSkilling = [...new Set([...skillingNames(skillingTable), ...groupNames(wikiGroups, equivalents)])];
  const unknown = ofSkilling.filter((name) => !equipmentNames.has(name) && !saved.itemRows.some((row) => nameKey(row.item_name ?? '') === nameKey(name) || nameKey(row.page_name) === nameKey(name)));
  if (unknown.length > 0) throw new Error(`skilling.json or wiki-groups.json names items no row of the saved data carries: ${JSON.stringify(unknown)}`);
  const extraEquipment = new Set([...(extra.equipment ?? []), ...ofSkilling.filter((name) => equipmentNames.has(name))]);
  const extraEquipmentIds = saved.equipment.filter((row) => extraEquipment.has(row.name)).map((row) => row.id);

  // Names to keep, then the item pages that carry one of them.
  const names = new Set([
    ...[...bucketRows, ...named.bucketRows].flatMap(cellsOf).flatMap((cell) => [...tokenTargets(cell), ...plainTargets(cell)]),
    ...weaponLists.flatMap((list) => [...list.weapon, ...list['2h']]).flatMap(tokenTargets),
    ...[...pages, ...named.pages].flatMap((page) => pageNames(page.content)),
    ...extra.names,
    ...(extra.questItems ?? []),
    ...extraEquipment,
    ...ofSkilling,
  ].map(nameKey));
  names.delete('');
  const wantedIds = new Set([...bankIds, ...extra.ids, ...extraEquipmentIds]);
  const holdsWanted = (row) => numericIds(row).some((id) => wantedIds.has(id));
  const keptPages = new Set(
    saved.itemRows
      .filter((row) => names.has(nameKey(row.item_name ?? '')) || names.has(nameKey(row.page_name)) || holdsWanted(row))
      .map((row) => row.page_name),
  );
  // Whole pages: every version of an item is on its page, and the index reads a page as a whole.
  const itemRows = saved.itemRows.filter((row) => keptPages.has(row.page_name));
  const itemIds = new Set([...itemRows.flatMap(numericIds), ...wantedIds]);

  // Equipment: the rows of those ids and every other version of the same name. The row an alias
  // of a kept row points at joins them, with its versions.
  const rowById = new Map(saved.equipment.map((row) => [row.id, row]));
  const idsByName = new Map();
  for (const row of saved.equipment) idsByName.set(row.name, [...(idsByName.get(row.name) ?? []), row.id]);
  const equipmentIds = new Set();
  const queue = [...itemIds];
  while (queue.length > 0) {
    const id = queue.pop();
    if (equipmentIds.has(id) || !rowById.has(id)) continue;
    equipmentIds.add(id);
    queue.push(...idsByName.get(rowById.get(id).name));
    if (Object.hasOwn(saved.aliases, id)) queue.push(saved.aliases[id]);
  }
  const equipment = saved.equipment.filter((row) => equipmentIds.has(row.id));
  // An alias is kept when either end is a kept row. Most alias keys have a row of their own in
  // the full file (a recolour, a trimmed piece); that row is not kept for the alias alone.
  const aliases = Object.entries(saved.aliases)
    .map(([key, target]) => [Number(key), target])
    .filter(([key, target]) => equipmentIds.has(key) || equipmentIds.has(target))
    .sort((a, b) => a[0] - b[0]);

  // Prices of the kept ids.
  const pricedIds = new Set([...itemIds, ...equipmentIds]);
  const mapping = saved.mapping.filter((row) => pricedIds.has(row.id));
  const latest = Object.entries(saved.latest.data).filter(([id]) => pricedIds.has(Number(id)));

  const monsterRows = fixtureMonsterRows(saved.monsterRows).map((row) => withAttribute(row, saved.dpsMonsters));

  // Every bank item has a row in the slices.
  const sliceIds = new Set([...itemRows.flatMap(numericIds), ...equipment.map((row) => row.id)]);
  const lacking = Object.entries(banks).flatMap(([name, bank]) => bank.items.filter((item) => !sliceIds.has(item.id)).map((item) => `${name} ${item.id}`));
  if (lacking.length > 0) throw new Error(`the slices hold no row of the bank items ${lacking.join(', ')}`);

  return {
    pages,
    bucketRows,
    weaponLists,
    itemRows,
    equipment,
    aliases,
    mapping,
    latest,
    monsterRows,
    bossWikitext: saved.bossWikitext,
    ladderWikitext: saved.ladderWikitext,
    moneyMaking: saved.moneyMaking.map(({ page_name, value }) => ({ page_name, value })),
    combatAchievements: saved.combatAchievements.map(({ name, tier, monster, id }) => ({ name, tier, monster, id })),
    quests: saved.quests,
    banks,
    setPages,
  };
}

// --- Files ----------------------------------------------------------------------------------

export const rowsPerLine = (rows) => `[\n${rows.map((row) => `  ${JSON.stringify(row)}`).join(',\n')}\n]\n`;
const entriesPerLine = (entries, indent) => entries.map(([key, value]) => `${indent}${JSON.stringify(String(key))}: ${JSON.stringify(value)}`).join(',\n');

function banksFile(banks) {
  const bank = ([name, { describe, items }]) =>
    `  ${JSON.stringify(name)}: {\n    "describe": ${JSON.stringify(describe)},\n    "items": [\n${items.map((item) => `      ${JSON.stringify(item)}`).join(',\n')}\n    ]\n  }`;
  return `{\n${Object.entries(banks).map(bank).join(',\n')}\n}\n`;
}

// size: the size of the folder as text. Its length does not depend on the figure, so the
// README can state the size of a folder it is part of.
function readme(data, size) {
  const pageLines = data.pages.map((page) => `| ${page.title} | \`pages/${pageSlug(page.title)}.json\` | ${page.timestamp} |`);
  return `# Setup Advisor fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0, and from its
real-time prices API and DPS calculator. Every file here is cut from answers that were saved on
${FETCHED.gearBucket} and ${FETCHED.pages} (the dates below are those of the saved files); no test fetches
anything. Rows are in the shape the API returned them. Do not edit a file by hand. To cut them
again from the saved copy, which lies outside the repository:

    node scripts/fixtures/cut-setup-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. Items that the slices must hold besides
those the pages name are listed in \`scripts/fixtures/setup-extra-names.json\`; add one there and
cut again when a test needs an item the slices lack. Its list \`names\` holds item names and item
pages. Its list \`equipment\` holds names of \`equipment.json\` rows, written exactly as that file
spells them ("Boots of Brimstone", where the wiki writes "Boots of brimstone"): the curated
tables resolve worn items and weapons by that name, and the cutter stops on one no row carries.
Its map \`bankItems\` holds items the cutter appends to a bank of \`banks.json\`, each an id with
the name an item row gives it. The list \`names\` holds every name of the death table
(\`src/shared/data/death-items.json\`), so that the table resolves in the slices, and the list
\`equipment\` every name of a piece, a companion and an enhancer of the sets table
(\`src/shared/data/equipment-sets.json\`): the cutter refuses to cut while one is missing. Its map
\`extraBanks\` holds the banks \`void\`, \`sets\`, \`skiller\` and \`skiller-low\`, which the cutter writes
behind the four of before; one that says \`like\` holds the items of the bank it names before its own.
Its list \`questItems\` holds the items the quests of \`test/fixtures/progress\` need (the item links of their
\`items_required\` that the saved item rows carry): \`scripts/fixtures/cut-progress-fixtures.mjs\`
cuts those quests and refuses to cut while the list differs from them. The items the skilling table
(\`src/shared/data/skilling.json\`) and the groups (\`src/shared/data/wiki-groups.json\`) name stand in
no list: the cutter reads them off the tables.

As cut, with LF line ends, the folder holds ${size}. \`test/shared/setup/fixtures.test.js\` keeps
it under 3.6 MB.

The gear pages of stage 3a (the wiki's general Slayer setup and four more) lie in
\`test/fixtures/slayer\`, those of the Wilderness (six strategy pages) with the three pages of
the death table in \`test/fixtures/wilderness\`, and those of stage 3b part 2 (nineteen skilling
places and four skilling bosses) in \`test/fixtures/skilling\`, each folder with a README of its
own. The slices here serve all four folders.

## Golden pages

The wikitext of thirteen gear-table pages, whole, as \`{ title, revid, timestamp, content }\`. They
were fetched on ${FETCHED.pages} without revision ids, so \`revid\` is \`null\`; \`timestamp\` is the time of
the revision that was fetched.

| Page | File | Revision |
| --- | --- | --- |
${pageLines.join('\n')}

## The other files

| File | What it is |
| --- | --- |
| \`bucket-rows.json\` | The ${data.bucketRows.length} raw \`recommended_equipment\` bucket rows of the thirteen pages, in the order of the bucket (fetched ${FETCHED.gearBucket}). The k-th row of a page is its k-th gear table. |
| \`weapon-lists.json\` | The \`weapon\` and \`2h\` cells of all ${data.weaponLists.length} gear tables of the wiki that have one, in the order of the bucket, with the table's page, its \`style\` (\`null\` when the row has none or an empty one) and its \`tabLabel\`: the label of the tab the table stands in on its page, as the page parser of the app reads it from the saved wikitext (\`null\` outside a tab). The cells are reduced; see below. |
| \`item-rows.json\` | ${data.itemRows.length} raw \`infobox_item\` bucket rows (fetched ${FETCHED.itemAndMonsterBuckets}): every item page that carries a name which a cell of the two files above or of the bucket rows of the five Slayer gear pages, the six Wilderness pages and the twenty-three skilling pages, an inventory, worn-gear, rune-pouch or loadout template of the thirteen pages or of those thirty-four, the extra list or the skilling table gives, and every page with an id that a bank holds or that an equipment row of the extra list or the skilling table has. Pages are whole. ${data.itemRows.filter((row) => Object.hasOwn(row, 'value')).length} of the rows carry the field \`value\`, the wiki's value of the item: the rows were fetched without it, and the cutter gives each the value of its first numeric id from the answers with the field (fetched ${FETCHED.itemValues}); a row without such an id has no field, as the bucket leaves it out. |
| \`equipment.json\`, \`aliases.json\` | ${data.equipment.length} rows of the DPS calculator's \`equipment.json\` and ${data.aliases.length} entries of \`equipment_aliases.json\` (fetched ${FETCHED.rest}): the rows of the ids in \`item-rows.json\`, every other version of the same name, and every alias with one end among those rows. Most alias keys (recolours, trimmed pieces) have a row of their own in the full file; that row is not here unless its name was kept. |
| \`mapping.json\`, \`latest.json\` | The real-time prices API's \`mapping\` (${data.mapping.length} rows) and \`latest\` (${data.latest.length} prices) for the ids in \`item-rows.json\` and \`equipment.json\`, in the API's shapes (fetched ${FETCHED.rest}). |
| \`monster-rows.json\` | ${data.monsterRows.length} raw \`infobox_monster\` bucket rows (fetched ${FETCHED.itemAndMonsterBuckets}), in the order of the bucket: the rows of ${MONSTER_PAGES.length} monster pages, and every row of the bucket that carries one of ${SLAYER_CATEGORIES.length} Slayer categories (${SLAYER_CATEGORIES.join(', ')}). See the notes below. |
| \`boss.wiki.txt\`, \`ladder.wiki.txt\` | The wikitext of the pages \`Boss\` and \`Guide:Bossing Ladder\`, whole (fetched ${FETCHED.rest}). |
| \`money-making.json\` | All ${data.moneyMaking.length} rows of the \`money_making_guide\` bucket, reduced to \`{ page_name, value }\` (fetched ${FETCHED.rest}). |
| \`combat-achievements.json\` | All ${data.combatAchievements.length} rows of the \`combat_achievement\` bucket, reduced to \`{ name, tier, monster, id }\` (fetched ${FETCHED.rest}). |
| \`quests.json\` | The ${data.quests.length} quest names of the wiki's quest bucket (fetched ${FETCHED.rest}). |
| \`banks.json\` | Eight invented banks, no real account: \`early\`, \`mid\` and \`late\` (amendment section 18.2), \`edge\`, a handful of items for the rules about task headgear, incomplete sets and broken copies, and a Fighter torso (or), an ornamented copy on a page of its own (the extra list's \`bankItems\`), and \`void\` and \`sets\` of the set alternative plan (5.2), banks of sets at the levels of \`late\` and \`mid\`, and \`skiller\` and \`skiller-low\` of the stage 3b part 2 plan (section 8), the mid bank with skilling gear, the second at Mining 45 and Attack 30 (the extra list's \`extraBanks\`). Each is \`{ describe, items: [{ id, qty, name }] }\`. |
| \`set-pages.json\` | The ${data.setPages.length} pages the sets table \`src/shared/data/equipment-sets.json\` quotes, whole, as \`[{ title, revid, timestamp, content }]\` in the order of their first quote (the set alternative plan, 5.2): ${data.setPages.map((page) => page.title).join(', ')}. The pages of its R1 were fetched by its scout on ${FETCHED.setPages}, the three set pages of the Wilderness design's folder before, all with their revision ids; Slayer equipment and Lizardman shaman/Strategies are a docs page of stage 3a and a gear page, fetched without them (\`revid\` is \`null\`). |

## Reduced weapon cells

A cell of \`weapon-lists.json\` is the bucket cell cut down to what says which items it lists and
how they are separated. Each item token is \`[[File:F|link=L]]\`: its plink wrapper is gone, and so
is the plain link \`[[L|text]]\` that repeats its target right after it. The text between tokens is
kept as written, without strip markers and without tags other than line breaks (\`<br>\`, \`<br/>\`,
\`<br />\`, \`</br>\`). A plain link that names something else stays where it stood.

Picture-only tokens stand side by side on the wiki, so a reduced cell can hold two tokens with
nothing between them, for example \`[[File:Occult necklace.png|link=Occult necklace]][[File:Tormented bracelet.png|link=Tormented bracelet]]\`.
They are two items. The second is never the link text of the first.

## Monster attributes

The saved \`infobox_monster\` answer was fetched without the field \`attribute\`. The cutter adds
it to each row from the DPS calculator's \`monsters.json\`: the attributes of the monster with the
same name and version, else of the first monster with the same name; an empty list where the
calculator lists the monster without any. A row whose monster the calculator does not have gets
no \`attribute\` field at all. The field is therefore not what the bucket answered, only what it
is expected to answer.

## Monster attacks

The rows also carry the fields \`attack_style\` and \`max_hit\` where the infobox_monster bucket of
the prayer rulings (fetched ${FETCHED.attackBucket}, with those fields) has them: the cutter takes
them from that bucket's row of the same \`page_name_sub\` (of two, the one with the same ids), through
\`loadSaved()\`. A row that bucket lacks, or whose monster has no attack style there, has no field,
as the bucket leaves an empty field out. The app reads them into a row's \`attacks\`
(\`src/shared/bosses/attacks.js\`).

Read with the app's \`normaliseMonsterRows()\`, a row without the field is a monster without
attributes, as in a bucket answer that carries the field. \`test/fixtures/slayer/calc-monsters.json\`
holds the calculator's monsters these rows are named after, for the tests that need the other
reading: attributes filled in by the app's \`mergeAttributes()\`, and not known (\`null\`) for a
monster the calculator does not have.
`;
}

// "2.57 MB": a folder size in units of 1000, always with two decimals.
export const megabytes = (bytes) => `${(bytes / 1_000_000).toFixed(2)} MB`;

// files: [[name, content]] without the README. → the same with the README, which states the
// size of all of them together. Two decimals of a megabyte do not change the README's length
// below 10 MB, so its own bytes can be counted before the figure is known.
export function withReadme(files, readmeFor) {
  const bytes = [...files, ['README.md', readmeFor(megabytes(0))]].reduce((sum, [, content]) => sum + Buffer.byteLength(content), 0);
  return [...files, ['README.md', readmeFor(megabytes(bytes))]];
}

// Writes the files into outDir, making its folders. → { files, bytes, sizeOf(name) }
export function writeFiles(outDir, files) {
  let total = 0;
  for (const [name, content] of files) {
    mkdirSync(path.dirname(path.join(outDir, name)), { recursive: true });
    writeFileSync(path.join(outDir, name), content);
    total += Buffer.byteLength(content);
  }
  return { files: files.length, bytes: total, sizeOf: (name) => Buffer.byteLength(files.find(([file]) => file === name)[1]) };
}

function write(outDir, data) {
  const files = withReadme([
    ...data.pages.map((page) => [`pages/${pageSlug(page.title)}.json`, `${JSON.stringify(page, null, 2)}\n`]),
    ['bucket-rows.json', rowsPerLine(data.bucketRows)],
    ['weapon-lists.json', rowsPerLine(data.weaponLists)],
    ['item-rows.json', rowsPerLine(data.itemRows)],
    ['equipment.json', rowsPerLine(data.equipment)],
    ['aliases.json', `{\n${entriesPerLine(data.aliases, '  ')}\n}\n`],
    ['mapping.json', rowsPerLine(data.mapping)],
    ['latest.json', `{\n  "data": {\n${entriesPerLine(data.latest, '    ')}\n  }\n}\n`],
    ['monster-rows.json', rowsPerLine(data.monsterRows)],
    ['boss.wiki.txt', data.bossWikitext],
    ['ladder.wiki.txt', data.ladderWikitext],
    ['money-making.json', rowsPerLine(data.moneyMaking)],
    ['combat-achievements.json', rowsPerLine(data.combatAchievements)],
    ['quests.json', rowsPerLine(data.quests)],
    ['banks.json', banksFile(data.banks)],
    ['set-pages.json', `${JSON.stringify(data.setPages, null, 2)}\n`],
  ], (size) => readme(data, size));
  return writeFiles(outDir, files);
}

function main(argv) {
  const root = savedRoot(argv);
  const outAt = argv.indexOf('--out');
  const outDir = outAt === -1 ? DEFAULT_OUT : path.resolve(argv[outAt + 1] ?? '');
  const extra = JSON.parse(readFileSync(EXTRA_NAMES_FILE, 'utf8'));
  const sets = JSON.parse(readFileSync(EQUIPMENT_SETS_FILE, 'utf8'));
  const skillingTable = JSON.parse(readFileSync(SKILLING_FILE, 'utf8'));

  const wikiGroups = JSON.parse(readFileSync(WIKI_GROUPS_FILE, 'utf8'));
  const equivalents = JSON.parse(readFileSync(ITEM_EQUIVALENTS_FILE, 'utf8'));

  const data = cut(loadSaved(root), extra, sets, skillingTable, wikiGroups, equivalents);
  const written = write(outDir, data);

  // Sizes in units of 1000, as the size limit of test/shared/setup/fixtures.test.js counts.
  const kb = (bytes) => `${Math.round(bytes / 1000)} kB`;
  const pageBytes = data.pages.reduce((sum, page) => sum + written.sizeOf(`pages/${pageSlug(page.title)}.json`), 0);
  console.log(`pages/*.json              ${data.pages.length} pages, ${kb(pageBytes)}`);
  for (const [name, count] of [
    ['bucket-rows.json', `${data.bucketRows.length} rows`],
    ['weapon-lists.json', `${data.weaponLists.length} tables`],
    ['item-rows.json', `${data.itemRows.length} rows, ${data.itemRows.filter((row) => Object.hasOwn(row, 'value')).length} with a value`],
    ['equipment.json', `${data.equipment.length} rows`],
    ['aliases.json', `${data.aliases.length} entries`],
    ['mapping.json', `${data.mapping.length} rows`],
    ['latest.json', `${data.latest.length} prices`],
    ['monster-rows.json', `${data.monsterRows.length} rows`],
    ['boss.wiki.txt', `${data.bossWikitext.length} characters`],
    ['ladder.wiki.txt', `${data.ladderWikitext.length} characters`],
    ['money-making.json', `${data.moneyMaking.length} rows`],
    ['combat-achievements.json', `${data.combatAchievements.length} rows`],
    ['quests.json', `${data.quests.length} names`],
    ['banks.json', Object.entries(data.banks).map(([bank, { items }]) => `${bank} ${items.length}`).join(', ')],
    ['set-pages.json', `${data.setPages.length} pages`],
    ['README.md', 'written'],
  ]) {
    console.log(`${name.padEnd(25)} ${count}, ${kb(written.sizeOf(name))}`);
  }
  console.log(`${written.files} files, ${megabytes(written.bytes)} → ${outDir}`);
}

// Only when run as a script: the tests and cut-slayer-fixtures.mjs import what is exported
// above without cutting anything.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
