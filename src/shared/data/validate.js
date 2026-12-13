// Checks for the curated tables of this folder. Each validator takes one table and the data
// its names must exist in, and answers with the problems it finds, one sentence each; an empty
// list means the table is sound. The tests run them against the fixture slices, and
// scripts/data/validate-curated.mjs (build-boss-keys.mjs for the boss table, validate-slayer.mjs
// for the Slayer tables) against the whole saved wiki data. The app does not run them.
//
// A name in a table is an equipment.json name, written exactly as that file writes it. Six
// tables hold wiki names: the names of the equivalents table are the item names the wiki's
// gear lists link (which are equipment names too), the death table names item pages or
// equipment names, each standing for its alias family, consumable classes list item pages, item sets list item names,
// the boss table points at wiki pages, monster rows and rows of other wiki tables, the alias
// table of Slayer tasks at Slayer categories of the monster data and at task pages, and the
// table of required Slayer items at those categories, at monster pages and, for what is
// carried, at item names and item pages. The table of the game's quest names points at quest
// pages of the wiki and at the names of RuneLite's Quest enum. The skilling table holds equipment
// names for what is worn, and item names for what is only carried. The table of what to pray against
// each boss points at the keys of the boss table and at wiki pages by their titles. The table of wear
// requirements holds the names the wiki's gear lists give the items, as the item index knows them.

import { PRAYER_IDS } from '../bosses/prayers.js';
import { resolveItemSets } from '../items/ownership.js';
import { questKey, sameQuest } from '../requirements/evaluate.js';
import { directIdsOfName, familyIdsOfName, familyOwners, plainIdsOf, resolveGroups, variantClass } from '../items/wikiIndex.js';
import { REASON_CODES } from '../setup/reasons.js';
import { entryIds } from '../setup/required.js';
import { plainText } from '../setup/wikitext.js';
import { SKILL_KEYS } from '../skills.js';
import { taskKey } from '../slayer/taskName.js';

const DATE = /^\d{4}-\d\d-\d\d$/;
// A page of the wiki by its title. No query: a source is a page a person can open and read.
const WIKI_PAGE = /^https:\/\/oldschool\.runescape\.wiki\/w\/[^\s?]+$/;

const ROW_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const GROUP_KINDS = ['members', 'rule', 'bySlot'];
const GROUP_SLOTS = ['head', 'cape', 'neck', 'body', 'legs', 'shield', 'hands', 'feet', 'ring'];
const BY_SLOT = 'takes lists of item names for the worn slots, without the weapon and the ammunition';
const COMBAT_CLASSES = ['melee', 'ranged', 'magic'];
// The sentences of an effect: one for every combat class, or one or both of the two by class.
const EFFECT_FOR_ALL = 'any';
const EFFECT_BY_CLASS = ['melee', 'rangedMagicImbued'];
// The conditions that hang on what is fought or where. A row with one of them is validated
// against the pages of its items, and names a sentence of each as its evidence.
const PROVEN_ON_PAGES = ['targetAttribute', 'location'];
// As the item index follows aliases: a loop in bad data must not hang a check.
const MAX_ALIAS_HOPS = 8;

const NOT_A_TABLE = 'the table is not an object';
const NO_DATE = 'generatedAt is not a date (YYYY-MM-DD)';
const NO_SOURCE = 'the source is not a page of oldschool.runescape.wiki';

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isTextList = (value) => Array.isArray(value) && value.length > 0 && value.every(isText);
const isLowerWord = (value) => isText(value) && value === value.trim().toLowerCase();

const dateProblems = (table) => (typeof table.generatedAt === 'string' && DATE.test(table.generatedAt) ? [] : [NO_DATE]);

// A source is the wiki page a row was read from, or a list of such pages.
function isSource(source) {
  const urls = Array.isArray(source) ? source : [source];
  return urls.length > 0 && urls.every((url) => typeof url === 'string' && WIKI_PAGE.test(url));
}

// equipment.json rows by name. Case-sensitive: the tables write a name as the file does.
function rowsByName(equipment) {
  const rows = new Map();
  for (const row of Array.isArray(equipment) ? equipment : []) {
    if (!isText(row?.name)) continue;
    if (!rows.has(row.name)) rows.set(row.name, []);
    rows.get(row.name).push(row);
  }
  return rows;
}

// Why an equipment name cannot stand where an item of `slot` is asked for, or null.
function wornProblem(gear, name, slot) {
  const rows = gear.get(name);
  if (!rows) return `"${name}" has no equipment row`;
  return rows.some((row) => row.slot === slot) ? null : `"${name}" is worn in the ${rows[0].slot} slot, not in ${slot}`;
}

// What is wrong with a table's word that the names of a list are one item under several names (same:
// true): the wiki's lists are then counted as if they all wrote the first, so each must be worn in its
// slot with its very bonuses. Only the versions worth wearing are read: an empty quiver has none.
function sameProblems(gear, names) {
  const worth = (name) => (gear.get(name) ?? []).filter((row) => variantClass(row) === 'usable');
  const bonusesOf = ({ slot, offensive, defensive, bonuses }) => JSON.stringify([slot, offensive, defensive, bonuses].map((part) => (isObject(part) ? Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)) : part)));
  const [first] = names;
  const [own] = worth(first).map(bonusesOf);
  return names.filter((name) => gear.has(name) && worth(name).some((row) => bonusesOf(row) !== own))
    .map((name) => `"${name}" does not have the bonuses of "${first}", so they are not the same item`);
}

// --- wiki-groups.json -------------------------------------------------------------------------

// A spelling as the group table is looked up: '_' is a space, case does not count.
const spellingKey = (spelling) => spelling.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

function groupShapeProblem(group) {
  const kinds = GROUP_KINDS.filter((kind) => group[kind] !== undefined);
  if (kinds.length > 1 || (kinds.length === 0 && group.items === undefined)) return 'needs exactly one of members, rule and bySlot';
  if (group.items !== undefined) {
    const lists = isObject(group.items) ? Object.entries(group.items) : [];
    if (lists.length === 0 || !lists.every(([slot, names]) => GROUP_SLOTS.includes(slot) && isTextList(names))) return `items ${BY_SLOT}`;
    if (kinds.length === 0) return null;
  }

  if (kinds[0] === 'members') return isTextList(group.members) ? null : 'members must be a list of equipment names';
  if (kinds[0] === 'rule') {
    const { nameEndsWith, versions } = isObject(group.rule) ? group.rule : {};
    // A version can be the empty text: most equipment rows have no version.
    const listed = Array.isArray(versions) && versions.length > 0 && versions.every((version) => typeof version === 'string');
    return isText(nameEndsWith) && listed ? null : 'the rule needs nameEndsWith and a list of versions';
  }
  const lists = isObject(group.bySlot) ? Object.entries(group.bySlot) : [];
  const sound = lists.length > 0 && lists.every(([slot, names]) => GROUP_SLOTS.includes(slot) && isTextList(names));
  return sound ? null : `bySlot ${BY_SLOT}`;
}

// The slots of the page Warmth under whose headings the clothing of Wintertodt stands. The table of
// its weapons is left out: the page itself has the player hold an axe there.
const WARM_HEADINGS = { head: 'Head', cape: 'Cape', neck: 'Neck', body: 'Body', legs: 'Leg', shield: 'Shield', hands: 'Hands', feet: 'Feet', ring: 'Ring' };
const WARM_PAGE = 'Warmth';
// Whether wikitext names an item by a table row or a link of its own.
const namesItem = (text, name) => ['plinkt|', 'CostLine|', '[['].some((open) => ['|', '}', ']'].some((close) => text.includes(`${open}${name}${close}`)));

// table: wiki-groups.json. pages: Map<title, wikitext> of the saved pages of stage 3b part 2, or null
// to hold nothing to them. known(name): whether a name is an item the app could find.
// → [string]: one line per member of a group whose source is one of those pages that the page does not
// name, and per item the page Warmth lists for a slot, that the app could find and the group lacks.
function groupPageProblems(groups, pages, known) {
  if (!(pages instanceof Map)) return [];
  const problems = [];
  for (const group of groups) {
    const title = String(group.source).split('/w/')[1]?.replaceAll('_', ' ') ?? '';
    const text = pages.get(title);
    if (text === undefined) continue;
    const say = (problem) => problems.push(`group "${group.names[0]}": ${problem}`);
    const lists = [group.bySlot, group.items].filter(isObject).flatMap((each) => Object.entries(each));
    for (const [slot, names] of lists) {
      const heading = title === WARM_PAGE ? WARM_HEADINGS[slot] : null;
      const part = heading === null ? text : text.split(`=== ${heading} slot ===`)[1]?.split('\n==')[0] ?? '';
      for (const name of names) {
        if (!namesItem(part, name)) say(`the page "${title}" does not name "${name}"${heading === null ? '' : ` for the slot ${slot}`}`);
      }
      if (heading === null) continue;
      const own = lists.filter(([other]) => other === slot).flatMap(([, each]) => each);
      for (const [, name] of part.matchAll(/\{\{plinkt\|([^|}]+)/g)) {
        if (known(name) && !own.includes(name)) say(`the page "${title}" names "${name}" for the slot ${slot}, and the group does not`);
      }
    }
  }
  return [...new Set(problems)];
}

// index: the item index, or nothing: an item without an equipment row is then taken as it is. pages:
// as groupPageProblems() takes them.
export function validateWikiGroups(table, { equipment, index = null, pages = null }) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!Array.isArray(table.groups)) return [...problems, 'groups must be a list'];

  const gear = rowsByName(equipment);
  const takenBy = new Map(); // spelling key → the group that has it
  const sound = [];
  table.groups.forEach((group, at) => {
    if (!isObject(group) || !isTextList(group.names)) {
      problems.push(`group ${at + 1}: names must be a list of spellings`);
      return;
    }
    const where = `group "${group.names[0]}"`;
    if (!isSource(group.source)) problems.push(`${where}: ${NO_SOURCE}`);

    // One group may spell its name in two cases, as the wiki does; two groups cannot share one.
    for (const spelling of group.names) {
      const owner = takenBy.get(spellingKey(spelling)) ?? group;
      if (owner !== group) {
        problems.push(`${where}: the spelling "${spelling}" is also a spelling of the group "${owner.names[0]}"`);
      }
      takenBy.set(spellingKey(spelling), owner);
    }

    const shape = groupShapeProblem(group);
    if (shape) problems.push(`${where}: ${shape}`);
    else sound.push(group);
    // same: true: the members are one item in several colours, as the capes of the three gods are.
    if (group.same === undefined) return;
    if (group.same !== true) problems.push(`${where}: same must be true or left out`);
    else if (group.members === undefined) problems.push(`${where}: same belongs to a group with members`);
    else if (isTextList(group.members)) problems.push(...sameProblems(gear, group.members).map((problem) => `${where}: ${problem}`));
  });

  const isItem = (name) => index !== null && plainIdsOf(index, name).length > 0;
  for (const group of sound.filter((each) => each.items !== undefined)) {
    for (const name of new Set(Object.values(group.items).flat())) {
      if (gear.has(name)) problems.push(`group "${group.names[0]}": "${name}" has an equipment row and is no item without one`);
      else if (index !== null && !isItem(name)) problems.push(`group "${group.names[0]}": "${name}" is no item page`);
    }
  }

  // Members and rules are looked up by the resolver the app uses, so the check cannot drift from it.
  return [...problems, ...resolveGroups({ groups: sound }, equipment).problems, ...groupPageProblems(sound, pages, (name) => gear.has(name) || isItem(name))];
}

// --- item-conditions.json ---------------------------------------------------------------------

// The fields each condition type of the model (amendment section 4) cannot do without.
const CONDITION_FIELDS = {
  onTask: {},
  setComplete: { set: isText },
  withWeapon: {},
  targetAttribute: { attr: isText },
  location: { area: isText },
  diary: { area: isText, tier: isText },
  quest: { quest: isText },
  skill: { skill: isText, level: Number.isInteger },
  unlock: { id: isText },
  text: { text: isText },
};

// sets: the sets of the sets table by id (equipment-sets.json → sets). A row asks only for a
// gate set: a bonus set's pieces are items of their own, which no condition takes out.
function conditionProblems(condition, sets) {
  if (!isObject(condition)) return ['the condition is not an object'];
  // Whoever reads the table marks its conditions as coming from it.
  if (condition.source !== undefined) return ['a condition of the table carries no source'];

  const { t } = condition;
  if (t === 'all' || t === 'any') {
    if (!Array.isArray(condition.of) || condition.of.length === 0) return [`the condition ${t} needs a list of conditions`];
    return condition.of.flatMap((part) => conditionProblems(part, sets));
  }
  if (t === 'not') return conditionProblems(condition.of, sets);
  if (!Object.hasOwn(CONDITION_FIELDS, t)) return [`"${t}" is no condition type`];

  const missing = Object.entries(CONDITION_FIELDS[t]).filter(([field, fits]) => !fits(condition[field])).map(([field]) => field);
  if (missing.length > 0) return [`the condition ${t} needs ${missing.join(' and ')}`];
  if (t === 'setComplete') {
    if (!Object.hasOwn(sets, condition.set) || !isObject(sets[condition.set])) return [`the sets table has no set "${condition.set}"`];
    if (sets[condition.set].kind !== 'gate') return [`asks for the bonus set "${condition.set}"; a condition row asks only for a gate set`];
  }
  return [];
}

// The sets a condition asks for, wherever in it they stand.
function setsAskedFor(condition) {
  if (!isObject(condition)) return [];
  if (condition.t === 'setComplete') return [condition.set];
  return (Array.isArray(condition.of) ? condition.of : [condition.of]).flatMap(setsAskedFor);
}

// The first id that the alias file sends, directly or through a chain, to an item of `names`
// and that carries none of those names itself: a recolour or an ornamented copy.
// → { id, name } | null, by the order of `names`, then the lowest id.
function strayAlias(names, gear, aliases) {
  const nameOfId = new Map(names.flatMap((name) => (gear.get(name) ?? []).map((row) => [row.id, name])));
  const strays = [];
  for (const [key, base] of Object.entries(aliases ?? {})) {
    if (nameOfId.has(Number(key))) continue;
    let target = base;
    for (let hop = 0; hop < MAX_ALIAS_HOPS && !nameOfId.has(target) && aliases[target] !== undefined; hop += 1) {
      target = aliases[target];
    }
    if (nameOfId.has(target)) strays.push({ id: Number(key), name: nameOfId.get(target) });
  }
  strays.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name) || a.id - b.id);
  return strays[0] ?? null;
}

// The sentences a row adds to a pick: none; or one for every combat class, which then stands
// alone; or one or both of the two that go by class.
function isEffect(effect) {
  if (effect === null) return true;
  const sentences = isObject(effect) ? Object.entries(effect) : [];
  if (sentences.length === 0 || !sentences.every(([, text]) => isText(text))) return false;
  const keys = sentences.map(([key]) => key);
  return keys.includes(EFFECT_FOR_ALL) ? keys.length === 1 : keys.every((key) => EFFECT_BY_CLASS.includes(key));
}

// A text as a quote is compared: without regard to case and to white space.
const quoteKey = (text) => text.toLowerCase().replace(/\s+/g, '');

// What the saved item pages say of a row that hangs on the monster or the place.
// row: a row whose evidence, where it has any, is a list of { page, quote }. items: its item
// names. pages: Map<title, wikitext>. → [string]. A validated row needs, for each of its items,
// a quote that the page of that name holds as plain text; a row that is not validated and has
// all of that is one whose flag was forgotten.
function evidenceProblems(row, items, pages) {
  const evidence = row.evidence ?? [];
  const problems = [
    ...items.filter((name) => !evidence.some((entry) => entry.page === name)).map((name) => `no evidence for "${name}"`),
    ...evidence.flatMap(({ page, quote }) => {
      if (typeof pages.get(page) !== 'string') return [`the page "${page}" is not saved`];
      return quoteKey(plainText(pages.get(page))).includes(quoteKey(quote)) ? [] : [`the page "${page}" does not hold the quote given for it`];
    }),
  ];
  if (row.validated === true) return problems;
  return problems.length === 0 && items.length > 0 ? ['every item page holds its quote, so the row must say validated: true'] : [];
}

// → { names } of one piece of a set, or { problem } when it is no piece.
function readPiece(piece) {
  const kinds = isObject(piece) ? ['anyOf', 'byClass'].filter((kind) => piece[kind] !== undefined) : [];
  if (kinds.length !== 1 || !isText(piece.slot)) return { problem: 'a piece needs a slot and exactly one of anyOf and byClass' };
  if (kinds[0] === 'anyOf') {
    return isTextList(piece.anyOf) ? { names: piece.anyOf } : { problem: 'anyOf must be a list of equipment names' };
  }

  // Only a helm differs by combat class, and then every class needs one.
  const classes = isObject(piece.byClass) ? Object.keys(piece.byClass) : [];
  const sound = piece.slot === 'head'
    && classes.length === COMBAT_CLASSES.length
    && COMBAT_CLASSES.every((cls) => isTextList(piece.byClass[cls]));
  return sound
    ? { names: COMBAT_CLASSES.flatMap((cls) => piece.byClass[cls]) }
    : { problem: 'byClass belongs to a head piece and takes a list of names for melee, ranged and magic' };
}

// table: { generatedAt, rows }. A row is { id, items, withAliases, rule, condition, effect,
// validated, evidence?, source }: `validated` says whether the rule was read on the pages of the
// row's items, and `evidence` holds, for a row that hangs on the monster or the place, a
// sentence of each item page that states the rule ([{ page, quote }], the quote as plain text).
// The sets live in equipment-sets.json: a setComplete names a gate set of equipmentSets, the sets
// table, and without it no set is known. Whether a gate set's pieces are the items of the row
// that asks for it is validateEquipmentSets()'s check.
// pages: Map<title, wikitext> of the saved item pages, or null: then no evidence is checked.
export function validateItemConditions(table, { equipment, aliases, equipmentSets = null, pages = null }) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!Array.isArray(table.rows)) return [...problems, 'rows must be a list'];
  if (Object.hasOwn(table, 'sets')) problems.push('sets: the sets live in equipment-sets.json, not in the condition table');

  const gear = rowsByName(equipment);
  const sets = isObject(equipmentSets?.sets) ? equipmentSets.sets : {};

  const ids = table.rows.map((row) => row?.id);
  if (ids.length !== ROW_IDS.length || ROW_IDS.some((id) => !ids.includes(id))) {
    problems.push(`rows: the row ids must be 1 to ${ROW_IDS.length}, each once`);
  }

  table.rows.forEach((row, at) => {
    if (!isObject(row)) {
      problems.push(`row at position ${at + 1}: is not an object`);
      return;
    }
    const say = (problem) => problems.push(`row ${row.id ?? `at position ${at + 1}`}: ${problem}`);
    if (!isSource(row.source)) say(NO_SOURCE);

    const items = isTextList(row.items) ? row.items : [];
    if (items.length === 0) say('items must be a list of equipment names');
    for (const name of items) {
      if (!gear.has(name)) say(`"${name}" has no equipment row`);
    }

    if (typeof row.withAliases !== 'boolean') {
      say('withAliases must be true or false');
    } else if (!row.withAliases) {
      // Without the flag a recolour of an item would escape the condition of the row.
      const stray = strayAlias(items, gear, aliases);
      if (stray) say(`the alias file sends ${stray.id} to "${stray.name}", so the row must say withAliases`);
    }

    conditionProblems(row.condition, sets).forEach(say);
    // What is shown when the row passes an item over and the wiki wrote no note that could be quoted.
    if (!isText(row.rule) || !row.rule.trim().endsWith('.')) say('the rule must be one sentence that ends with a full stop');
    if (!isEffect(row.effect)) say('the effect must be null, or hold the sentence any, or the sentences melee and rangedMagicImbued');

    // Amendment 20.2: nothing is said of a bonus before the rule was read on the item's page.
    if (typeof row.validated !== 'boolean') say('validated must be true or false');
    else if (!row.validated && isObject(row.effect)) say('a row that is not validated cannot have an effect');
    const quoted = (entry) => isObject(entry) && isText(entry.page) && isText(entry.quote);
    if (row.evidence !== undefined && !(Array.isArray(row.evidence) && row.evidence.every(quoted))) {
      say('evidence must be a list of { page, quote }');
    } else if (pages instanceof Map && PROVEN_ON_PAGES.includes(row.condition?.t)) {
      evidenceProblems(row, items, pages).forEach(say);
    }
  });

  return problems;
}

// --- equipment-sets.json ----------------------------------------------------------------------

// The fourteen sets of the set alternative plan (D12), in the table's order: the four gate sets,
// whose pieces are worn with the full set only, then the bonus sets, whose pieces stay items of
// their own.
const EQUIPMENT_SET_IDS = ['void', 'crystal', 'dharok', 'shayzien5', 'justiciar', 'obsidian', 'ahrim', 'karil', 'guthan', 'torag', 'verac', 'bloodMoon', 'blueMoon', 'eclipseMoon'];
const SET_KINDS = ['gate', 'bonus'];
// The one set whose head piece differs by combat class.
const SET_BY_CLASS = 'void';
const TASK_HEADGEAR = 'taskHeadgear';
// A figure of an effect line: a number, with or without "%" ("+7" is the figure 7).
const FIGURE = /\d+(?:[.,]\d+)*%?/g;

const figuresOf = (text) => (typeof text === 'string' ? text.match(FIGURE) ?? [] : []);
const isSentence = (text) => isText(text) && text.trim().endsWith('.');
// The title of a wiki page as its URL writes it.
const pageUrl = (title) => `https://oldschool.runescape.wiki/w/${title.replaceAll(' ', '_')}`;

// → the effect lines of a set's `effect`, or null when it has neither shape.
function effectLines(effect) {
  if (!isObject(effect)) return null;
  const keys = Object.keys(effect);
  if (keys.length !== 1) return null;
  if (keys[0] === EFFECT_FOR_ALL) return isText(effect.any) ? [effect.any] : null;
  if (keys[0] !== 'byClass' || !isObject(effect.byClass)) return null;
  const classes = Object.keys(effect.byClass);
  const sound = classes.length === COMBAT_CLASSES.length && COMBAT_CLASSES.every((cls) => isText(effect.byClass[cls]));
  return sound ? COMBAT_CLASSES.map((cls) => effect.byClass[cls]) : null;
}

// The upgrade of a set (the Elite pieces of Void), null or missing for a set without one:
// { label, pieces: [{ slot, anyOf }], effect: { byClass: { [class]: sentence } }, page }. Its pieces are
// pieces of the set in the same slots, worn together; its effect is what the wiki says they add, for
// the classes they add to; its page is one of the pages quoted. → { problems, texts }
function upgradeProblems(set, gear) {
  const { upgrade } = set;
  if (upgrade === undefined || upgrade === null) return { problems: [], texts: [] };
  const problems = [];
  const texts = isObject(upgrade.effect?.byClass) ? Object.values(upgrade.effect.byClass) : [];
  const classes = isObject(upgrade.effect?.byClass) ? Object.keys(upgrade.effect.byClass) : [];
  if (!isText(upgrade.label)) problems.push('upgrade: needs a label');
  const pieces = Array.isArray(upgrade.pieces) ? upgrade.pieces : [];
  const nameOfSet = (slot, name) => Array.isArray(set.pieces) && set.pieces.some((piece) => piece?.slot === slot && Array.isArray(piece.anyOf) && piece.anyOf.includes(name));
  if (pieces.length === 0) problems.push('upgrade: pieces must be a list');
  for (const piece of pieces) {
    if (!isObject(piece) || !isText(piece.slot) || !isTextList(piece.anyOf)) problems.push('upgrade: a piece needs a slot and anyOf');
    else if (!piece.anyOf.every((name) => nameOfSet(piece.slot, name))) problems.push(`upgrade: the ${piece.slot} piece is no piece of the set`);
    else piece.anyOf.map((name) => wornProblem(gear, name, piece.slot)).filter(Boolean).forEach((problem) => problems.push(`upgrade: ${problem}`));
  }
  if (classes.length === 0 || !classes.every((cls) => COMBAT_CLASSES.includes(cls)) || !texts.every(isText)) {
    problems.push('upgrade: the effect must hold byClass with a sentence for a class it adds to');
  }
  const quoted = (Array.isArray(set.evidence) ? set.evidence : []).some((entry) => entry?.page === upgrade.page);
  if (!quoted) problems.push('upgrade: its page is not among the pages quoted');
  return { problems, texts: texts.filter(isText) };
}

// table: { generatedAt, sets: { [setId]: Set } } (the set alternative plan 5.2). equipment,
// aliases: the item data its names must exist in. itemConditions: the condition table, or nothing:
// given, a gate set's pieces must be exactly the items of the one row that asks for it, and every
// row's setComplete must name a gate set. pages: Map<title, wikitext> of the saved set pages, or
// null: then no quote is held to a page. → [string]
// A set's `validated` is true exactly when every quote holds on its page and every figure of its
// effect lines stands in a quote; a figure that stands in none is a problem with or without pages.
export function validateEquipmentSets(table, { equipment, aliases, itemConditions = null, pages = null }) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!isObject(table.sets)) return [...problems, 'sets must be an object of sets by id'];

  const ids = Object.keys(table.sets);
  if (ids.length !== EQUIPMENT_SET_IDS.length || EQUIPMENT_SET_IDS.some((id) => !isObject(table.sets[id]))) {
    problems.push(`sets: the set ids must be exactly ${EQUIPMENT_SET_IDS.join(', ')}`);
  }

  const gear = rowsByName(equipment);
  const rows = Array.isArray(itemConditions?.rows) ? itemConditions.rows.filter(isObject) : null;
  // set id → the names of its pieces, for the sets whose pieces are all sound.
  const pieceNames = new Map();

  for (const id of EQUIPMENT_SET_IDS.filter((known) => isObject(table.sets[known]))) {
    const set = table.sets[id];
    const say = (problem) => problems.push(`set "${id}": ${problem}`);
    if (!isText(set.label)) say('needs a label');
    if (!isText(set.tabLabel)) say('needs a tabLabel');
    if (!SET_KINDS.includes(set.kind)) say('the kind must be gate or bonus');
    const styles = Array.isArray(set.styles) ? set.styles : null;
    if (!styles || !styles.every((style) => COMBAT_CLASSES.includes(style)) || new Set(styles).size !== styles.length) {
      say('styles must be a list of melee, ranged and magic, each once');
    }

    // Pieces, each in its slot.
    const pieces = Array.isArray(set.pieces) ? set.pieces : [];
    if (pieces.length === 0) say('pieces must be a list');
    let sound = pieces.length > 0;
    const names = [];
    for (const piece of pieces) {
      const read = readPiece(piece);
      if (read.problem) {
        say(read.problem);
        sound = false;
        continue;
      }
      if (piece.byClass !== undefined && id !== SET_BY_CLASS) {
        say(`byClass belongs to the head piece of the set "${SET_BY_CLASS}" alone`);
        sound = false;
      }
      names.push(...read.names);
      read.names.map((name) => wornProblem(gear, name, piece.slot)).filter(Boolean).forEach(say);
    }
    const slots = pieces.filter(isObject).map((piece) => piece.slot);
    if (new Set(slots).size !== slots.length) say('a slot holds one piece of the set');
    if (sound) pieceNames.set(id, names);

    // The companion is a weapon; the enhancer is worn in its own slot.
    const extras = [];
    for (const [field, fixedSlot] of [['companion', 'weapon'], ['enhancer', null]]) {
      const extra = set[field];
      if (extra === null) continue;
      if (!isObject(extra) || !isText(extra.slot) || !isTextList(extra.anyOf) || (fixedSlot !== null && extra.slot !== fixedSlot)) {
        say(`${field} must be null or { slot${fixedSlot ? `: "${fixedSlot}"` : ''}, anyOf: [equipment name] }`);
        continue;
      }
      extras.push(...extra.anyOf);
      extra.anyOf.map((name) => wornProblem(gear, name, fixedSlot ?? extra.slot)).filter(Boolean).forEach((problem) => say(`${field}: ${problem}`));
    }

    if (typeof set.withAliases !== 'boolean') {
      say('withAliases must be true or false');
    } else if (!set.withAliases) {
      // Without the flag a recolour or an ornamented copy would escape the set.
      const stray = strayAlias([...names, ...extras], gear, aliases);
      if (stray) say(`the alias file sends ${stray.id} to "${stray.name}", so the set must say withAliases`);
    }

    const clashes = slots.includes('head') ? [TASK_HEADGEAR] : [];
    if (!Array.isArray(set.clashes) || JSON.stringify(set.clashes) !== JSON.stringify(clashes)) {
      say(`clashes must be ${JSON.stringify(clashes)}, as the set has ${clashes.length > 0 ? 'a' : 'no'} head piece`);
    }
    if (typeof set.brokenCounts !== 'boolean') say('brokenCounts must be true or false');

    // The effect lines, as the wiki states them.
    const lines = effectLines(set.effect);
    if (lines === null) say('the effect must hold the sentence any, or byClass with a sentence for melee, ranged and magic');
    const withEnhancer = isObject(set.enhancer);
    if (set.enhancedEffect !== null && set.enhancedEffect !== undefined) {
      if (!withEnhancer) say('enhancedEffect belongs to a set with an enhancer');
    } else if (withEnhancer) {
      say("a set with an enhancer needs the wiki's line for it as enhancedEffect");
    }
    const upgrade = upgradeProblems(set, gear);
    upgrade.problems.forEach(say);
    const effectTexts = [...(lines ?? []), ...(withEnhancer && isText(set.enhancedEffect) ? [set.enhancedEffect] : []), ...upgrade.texts];
    if (effectTexts.some((text) => !isSentence(text))) say('an effect line must be a sentence that ends with a full stop');

    // The evidence: each quote on its page, each figure of an effect line in a quote.
    const quoted = (entry) => isObject(entry) && isText(entry.page) && isText(entry.quote);
    const evidence = Array.isArray(set.evidence) && set.evidence.every(quoted) ? set.evidence : null;
    if (evidence === null) say('evidence must be a list of { page, quote }');
    const quoteFigures = new Set((evidence ?? []).flatMap((entry) => figuresOf(entry.quote)));
    const strayFigures = [...new Set(effectTexts.flatMap(figuresOf))].filter((figure) => !quoteFigures.has(figure));
    for (const figure of strayFigures) say(`the figure "${figure}" of an effect line is in no quote`);
    const quoteProblems = pages instanceof Map
      ? (evidence ?? []).flatMap(({ page, quote }) => {
        if (typeof pages.get(page) !== 'string') return [`the page "${page}" is not saved`];
        return quoteKey(plainText(pages.get(page))).includes(quoteKey(quote)) ? [] : [`the page "${page}" does not hold the quote given for it`];
      })
      : [];
    quoteProblems.forEach(say);
    if (typeof set.validated !== 'boolean') {
      say('validated must be true or false');
    } else if (set.validated) {
      if (evidence !== null && evidence.length === 0) say('validated is true without a quote');
      else if (quoteProblems.length > 0) say('a quote does not hold, so the set cannot say validated: true');
      else if (strayFigures.length > 0) say('an effect line has a figure in no quote, so the set cannot say validated: true');
    } else if (pages instanceof Map && evidence !== null && evidence.length > 0 && quoteProblems.length === 0 && strayFigures.length === 0) {
      say('every quote holds and every figure is in one, so the set must say validated: true');
    }

    // The pages it was read from: each quoted page among them.
    if (!Array.isArray(set.source) || !isSource(set.source)) {
      say('the source is not a list of pages of oldschool.runescape.wiki');
    } else {
      for (const page of new Set((evidence ?? []).map((entry) => entry.page))) {
        if (!set.source.includes(pageUrl(page))) say(`the quoted page "${page}" is not among the sources`);
      }
    }
  }

  // The condition table: a gate set is the set of the one row that asks for it, with the row's
  // word on aliases; a bonus set is asked for by no row.
  if (rows !== null) {
    const kindOf = (id) => (EQUIPMENT_SET_IDS.includes(id) && isObject(table.sets[id]) ? table.sets[id].kind : null);
    const askedBy = new Map(); // gate set id → [row]
    for (const row of rows) {
      for (const setId of setsAskedFor(row.condition)) {
        const kind = kindOf(setId);
        if (kind === null) problems.push(`row ${row.id}: the sets table has no set "${setId}"`);
        else if (kind !== 'gate') problems.push(`row ${row.id}: asks for the bonus set "${setId}"; a condition row asks only for a gate set`);
        else askedBy.set(setId, [...(askedBy.get(setId) ?? []), row]);
      }
    }
    for (const id of EQUIPMENT_SET_IDS.filter((known) => kindOf(known) === 'gate')) {
      const say = (problem) => problems.push(`set "${id}": ${problem}`);
      const asking = askedBy.get(id) ?? [];
      if (asking.length !== 1) {
        say(asking.length === 0 ? `no row has the condition setComplete ${id}` : `rows ${asking.map((row) => row.id).join(', ')} all have the condition setComplete ${id}`);
        continue;
      }
      const [row] = asking;
      const set = table.sets[id];
      if (typeof set.withAliases === 'boolean' && set.withAliases !== (row.withAliases === true)) say(`withAliases must be ${row.withAliases === true}, as row ${row.id} says`);
      // A piece that the row does not name would be worn without the set being asked for; an item
      // of the row that is no piece could never complete it. Skipped while a piece is malformed.
      const names = pieceNames.get(id);
      if (!names) continue;
      const items = isTextList(row.items) ? row.items : [];
      for (const name of new Set(names)) {
        if (!items.includes(name)) say(`"${name}" is in no row with the condition setComplete ${id}`);
      }
      for (const name of items) {
        if (!names.includes(name)) problems.push(`row ${row.id}: "${name}" is no piece of the set "${id}"`);
      }
    }
  }

  return problems;
}

// --- item-equivalents.json --------------------------------------------------------------------

// table: { generatedAt, rows: [{ name, also: [string], same?: true, note, source }] }. name is the item
// as the wiki's gear lists link it, and an equipment.json name; also are equipment.json names. same: they
// are the named item with another look, so the order of the wiki's lists takes them for one. A row of an
// item without an equipment row has `items` in the place of `also`: the titles of item pages. index: the
// item index, or nothing to take those titles as they are.
// wikiGroups: the group table, or nothing: a name that is a spelling of a group would never be
// read, because the group answers for it first.
export function validateItemEquivalents(table, { equipment, wikiGroups = null, index = null } = {}) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!Array.isArray(table.rows)) return [...problems, 'rows must be a list'];

  const gear = rowsByName(equipment);
  const groupOf = new Map();
  for (const group of Array.isArray(wikiGroups?.groups) ? wikiGroups.groups : []) {
    for (const spelling of isTextList(group?.names) ? group.names : []) groupOf.set(spellingKey(spelling), group.names[0]);
  }
  // An item is one item once: equipment name → the row or the group that says what it is the same as.
  const oneOf = new Map();
  for (const group of Array.isArray(wikiGroups?.groups) ? wikiGroups.groups : []) {
    if (group?.same === true && isTextList(group.members) && isTextList(group.names)) for (const member of group.members) oneOf.set(member, group.names[0]);
  }

  const seen = new Set();
  table.rows.forEach((row, at) => {
    if (!isObject(row) || !isText(row.name)) {
      problems.push(`row at position ${at + 1}: needs a name`);
      return;
    }
    const say = (problem) => problems.push(`row "${row.name}": ${problem}`);
    if (seen.has(row.name)) say('the name is used twice');
    seen.add(row.name);
    if (groupOf.has(spellingKey(row.name))) say(`the name is a spelling of the group "${groupOf.get(spellingKey(row.name))}", which answers for it`);
    if (!isSource(row.source)) say(NO_SOURCE);
    // Why the items count as the named one: the judgement a person made, in one sentence.
    if (!isText(row.note) || !row.note.trim().endsWith('.')) say('the note must be one sentence that ends with a full stop');

    const named = gear.get(row.name);
    if (row.items !== undefined) {
      if (named || row.also !== undefined) say('items is for an item without an equipment row, and stands alone');
      if (!isTextList(row.items)) say('items must be a list of item pages');
      else if (index !== null) for (const name of [row.name, ...row.items]) if (plainIdsOf(index, name).length === 0) say(`"${name}" is no item page`);
      return;
    }
    if (!named) say(`"${row.name}" has no equipment row`);
    if (!isTextList(row.also)) {
      say('also must be a list of equipment names');
      return;
    }
    if (row.also.includes(row.name)) say('lists itself as an equivalent');
    const twice = row.also.find((name, i) => row.also.indexOf(name) !== i);
    if (twice !== undefined) say(`names "${twice}" twice`);
    // An equivalent is worn where the item it counts as is worn.
    for (const name of new Set(row.also.filter((each) => each !== row.name))) {
      const problem = named ? wornProblem(gear, name, named[0].slot) : gear.has(name) ? null : `"${name}" has no equipment row`;
      if (problem) say(problem);
    }
    if (row.same === undefined) return;
    if (row.same !== true) {
      say('same must be true or left out');
      return;
    }
    sameProblems(gear, [row.name, ...row.also]).forEach(say);
    for (const name of new Set([row.name, ...row.also])) {
      if (oneOf.has(name)) say(`"${name}" is the same item as "${oneOf.get(name)}" already`);
      else oneOf.set(name, row.name);
    }
  });

  return problems;
}

// --- variant-rules.json -----------------------------------------------------------------------

export function validateVariantRules(table, { questNames }) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  const quests = new Set(Array.isArray(questNames) ? questNames : []);

  if (!Array.isArray(table.specialWords)) {
    problems.push('specialWords must be a list of words');
  } else {
    for (const word of table.specialWords) {
      if (!isLowerWord(word)) problems.push(`specialWords: "${word}" is not a lower-case word`);
    }
  }

  // The tables that are for modest gear, and those whose items are chosen for something else than their
  // bonuses, by what they list and without saying so (better.js).
  for (const list of ['modest', 'closed']) {
    if (!Array.isArray(table[list])) {
      problems.push(`${list} must be a list of tables`);
      continue;
    }
    const isIn = (rows, row) => Array.isArray(rows) && rows.some((other) => other?.page === row.page && other.label === row.label);
    table[list].forEach((row, at) => {
      const say = (problem) => problems.push(`${list} table ${at + 1}: ${problem}`);
      if (!isObject(row)) {
        say('is not an object');
        return;
      }
      if (!isText(row.page) || !isText(row.label) || !isText(row.reason) || !row.reason.trim().endsWith('.')) say('needs a page, a label and a reason that ends with a full stop');
      else if (isIn(table[list].slice(0, at), row)) say(`"${row.label}" of ${row.page} stands twice`);
      else if (list === 'closed' && isIn(table.modest, row)) say(`"${row.label}" of ${row.page} is called modest too`);
      if (!isSource(row.source)) say(NO_SOURCE);
    });
  }

  if (!Array.isArray(table.requires)) return [...problems, 'requires must be a list of rules'];
  table.requires.forEach((rule, at) => {
    const say = (problem) => problems.push(`rule ${at + 1}: ${problem}`);
    if (!isObject(rule)) {
      say('is not an object');
      return;
    }
    if (!Array.isArray(rule.words) || rule.words.length === 0) say('words must be a list of words');
    else rule.words.filter((word) => !isLowerWord(word)).forEach((word) => say(`"${word}" is not a lower-case word`));
    if (typeof rule.enabled !== 'boolean') say('enabled must be true or false');
    if (!isSource(rule.source)) say(NO_SOURCE);

    const wanted = rule.requires;
    if (!isObject(wanted) || !isText(wanted.t)) {
      say('requires must be a requirement');
    } else if (wanted.t === 'quest') {
      if (!isText(wanted.quest)) {
        say('a quest requirement names its quest');
      } else if (rule.enabled === true && !quests.has(wanted.quest)) {
        // A quest the wiki does not list can never be finished: the rule would hold every such variant back.
        say(`the quest "${wanted.quest}" is not in the quest list, so the rule must be disabled`);
      }
    }
  });

  return problems;
}

// --- quest-names.json -------------------------------------------------------------------------

const ENUM_FILE = 'rl_Quest.java';
const COMMIT = /^[0-9a-f]{40}$/;
// A wiki page as a key: no fragment, '_' a space, single spaces, case not counted.
const questPageKey = (page) => page.split('#')[0].replace(/[_\s]+/g, ' ').trim().toLowerCase();

// The game's names of the wiki's quest pages (stage 3b part 1 plan D28): every page whose game
// name sameQuest() does not find, with the quest it is a part of. enumNames: the display names of
// RuneLite's Quest enum, commit: the commit they were read at, pages: the pages of the quest
// bucket, listNames: the pages of the quest list's rows; what is not given is held to nothing.
// complete says whether pages and listNames hold every quest: then every row's page must be one
// of them, and every name of the enum must be met, by a page or a row whose game name it is, or
// by a page that is the short form of it and of no other name of the enum.
export function validateQuestNames(table, { enumNames = null, commit = null, pages = null, listNames = null, complete = false } = {}) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  const source = isObject(table.source) ? table.source : {};
  if (source.file !== ENUM_FILE || typeof source.commit !== 'string' || !COMMIT.test(source.commit)) {
    problems.push('the source must name rl_Quest.java and the commit it was read at');
  } else if (isText(commit) && source.commit !== commit) {
    problems.push(`the source's commit ${source.commit} is not the saved enum's ${commit}`);
  }
  if (!Array.isArray(table.rows)) return [...problems, 'rows must be a list'];

  const names = Array.isArray(enumNames) ? enumNames.filter(isText) : null;
  const inEnum = new Set(names ?? []);
  const wikiPages = Array.isArray(pages) || Array.isArray(listNames) ? [...(pages ?? []), ...(listNames ?? [])].filter(isText) : null;
  const known = wikiPages === null ? null : new Set(wikiPages.map(questPageKey));
  const games = new Map();
  table.rows.forEach((row, at) => {
    if (!isObject(row)) {
      problems.push(`row ${at + 1}: is not an object`);
      return;
    }
    const say = (problem) => problems.push(`${isText(row.page) ? `row "${row.page}"` : `row ${at + 1}`}: ${problem}`);
    if (!isText(row.page) || !isText(row.game) || !(row.parent === null || isText(row.parent))) {
      say('needs a page, a game name and a parent that is a name or null');
      return;
    }
    const key = questPageKey(row.page);
    if (games.has(key)) {
      say('the page stands in the table twice');
      return;
    }
    games.set(key, row.game);
    if (names !== null && !inEnum.has(row.game)) say(`the game name "${row.game}" is no name of RuneLite's Quest enum`);
    if (names !== null && row.parent !== null && !inEnum.has(row.parent)) say(`the parent "${row.parent}" is no name of RuneLite's Quest enum`);
    if (row.parent === null && sameQuest(row.page, row.game)) say("the page names the game's quest already, so the row is not needed");
    if (complete && known !== null && !known.has(key)) say('the page is no page of the quest bucket and no row of the quest list');
  });

  if (complete && names !== null && wikiPages !== null) {
    const gameNames = [...new Set([...wikiPages.map((page) => games.get(questPageKey(page)) ?? page), ...games.values()])];
    const exact = new Set(gameNames.map(questKey));
    const shortFor = (game) => names.filter((name) => sameQuest(game, name)).length === 1;
    for (const name of names) {
      if (exact.has(questKey(name)) || gameNames.some((game) => sameQuest(game, name) && shortFor(game))) continue;
      problems.push(`the enum's "${name}" is met by no page and no row of the table`);
    }
  }
  return problems;
}

// --- powered-staff-order.json -----------------------------------------------------------------

export function validatePoweredStaffOrder(table, { equipment }) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!isSource(table.source)) problems.push(NO_SOURCE);

  const ranked = Array.isArray(table.order) && table.order.length > 0 && table.order.every(isTextList);
  if (!ranked) problems.push('order must be a list of ranks, each a list of equipment names');
  // The list may be empty: no staff then goes first in the Wilderness.
  const listed = Array.isArray(table.wildernessFirst) && table.wildernessFirst.every(isText);
  if (!listed) problems.push('wildernessFirst must be a list of equipment names');

  const gear = rowsByName(equipment);
  const seen = new Set();
  for (const name of [...(ranked ? table.order.flat() : []), ...(listed ? table.wildernessFirst : [])]) {
    const rows = gear.get(name) ?? [];
    if (seen.has(name)) {
      problems.push(`"${name}" stands in the order twice`);
    } else if (rows.length === 0) {
      problems.push(`"${name}" has no equipment row`);
    } else if (!rows.some((row) => row.category === 'Powered Staff')) {
      problems.push(`"${name}" is not a Powered Staff (its category is ${rows[0].category})`);
    }
    seen.add(name);
  }

  return problems;
}

// --- consumable-classes.json ------------------------------------------------------------------

export function validateConsumableClasses(table, { index }) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!Array.isArray(table.classes)) return [...problems, 'classes must be a list'];

  const pagesOf = new Map(); // class id → the item pages of its members
  table.classes.forEach((entry, at) => {
    if (!isObject(entry) || !isText(entry.id) || !isText(entry.text)) {
      problems.push(`class ${at + 1}: needs an id and a text`);
      return;
    }
    const say = (problem) => problems.push(`class "${entry.id}": ${problem}`);
    if (pagesOf.has(entry.id)) {
      say('the id is used twice');
      return;
    }
    if (!isSource(entry.source)) say(NO_SOURCE);
    // The noun stands behind "the best" in INV_SUB_CLASS ("Shark is the best food found there").
    if (!isText(entry.noun) || /^(a|an|any|the)\s/i.test(entry.noun.trim())) say('the noun must be text without an article');

    const members = Array.isArray(entry.members) ? entry.members : [];
    const isMember = (member) => isObject(member) && isTextList(member.pages) && (member.all === undefined || member.all === true);
    const sound = members.length > 0 && members.every(isMember);
    if (!sound) say('members must be a list of { pages }, with all: true where every page is needed');

    const pages = sound ? members.flatMap((member) => member.pages) : [];
    pagesOf.set(entry.id, pages);
    // A member is an item page, so that any dose of a potion counts; a dose name is no page.
    for (const page of pages) {
      if (index.idsOfPage(page).length === 0) say(`no item page "${page}"`);
    }
    // also: item pages of the same class that are offered after every member. counts: item pages the
    // wiki packs for the job of the class, which are never offered themselves.
    for (const list of ['also', 'counts']) {
      if (entry[list] === undefined) continue;
      if (!isTextList(entry[list])) {
        say(`${list} must be a list of pages`);
        continue;
      }
      for (const page of entry[list]) {
        // A page of a member of two may be offered by itself after the members.
        const alone = members.some((member) => member?.all !== true && listOfReq(member?.pages).includes(page));
        if (index.idsOfPage(page).length === 0) say(`no item page "${page}" (${list})`);
        if (alone) say(`"${page}" is a member and stands in ${list} as well`);
        if (list === 'counts' && listOfReq(entry.also).includes(page)) say(`"${page}" stands in also and in counts`);
      }
    }
  });

  if (!isObject(table.placeholders)) {
    problems.push('placeholders must map a wiki template to a class');
  } else {
    for (const [template, id] of Object.entries(table.placeholders)) {
      if (!pagesOf.has(id)) problems.push(`placeholder "${template}": "${id}" is no class`);
    }
  }

  if (!Array.isArray(table.fallbacks)) {
    problems.push('fallbacks must be a list');
  } else {
    table.fallbacks.forEach((fallback, at) => {
      if (!isObject(fallback) || !isText(fallback.from) || !isText(fallback.to)) {
        problems.push(`fallback ${at + 1}: needs from and to`);
        return;
      }
      const say = (problem) => problems.push(`fallback ${fallback.from} → ${fallback.to}: ${problem}`);
      for (const id of [fallback.from, fallback.to]) {
        if (!pagesOf.has(id)) say(`"${id}" is no class`);
      }
      // The warning is shown as a sentence of the reason catalogue.
      if (fallback.warn !== undefined && !Object.hasOwn(REASON_CODES, fallback.warn)) say(`"${fallback.warn}" is no reason code`);
      for (const key of ['onlyMembers', 'enough']) {
        if (fallback[key] === undefined) continue;
        if (!isTextList(fallback[key])) {
          say(`${key} must be a list of pages`);
          continue;
        }
        for (const page of fallback[key]) {
          if (!pagesOf.get(fallback.to)?.includes(page)) say(`"${page}" is no page of the class ${fallback.to}`);
        }
      }
    });
  }

  if (!isText(table.blightedPrefix)) problems.push('blightedPrefix must be text');
  return problems;
}

// --- item-sets.json ---------------------------------------------------------------------------

// complete: true (the script, on the full data) → every set and every piece must resolve.
// false (the tests, on the fixture slices) → only the sets whose set item the index holds are
// looked at, and each of those in full. Shapes are checked for every row either way.
export function validateItemSets(table, { index, complete = false }) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!isSource(table.source)) problems.push(NO_SOURCE);
  if (!Array.isArray(table.sets)) return [...problems, 'sets must be a list'];

  const seen = new Set();
  table.sets.forEach((row, at) => {
    if (!isObject(row) || !isText(row.set) || !isTextList(row.pieces)) {
      problems.push(`set ${at + 1}: needs a set name and a list of piece names`);
      return;
    }
    const say = (problem) => problems.push(`set "${row.set}": ${problem}`);
    if (seen.has(row.set)) {
      say('listed twice');
      return;
    }
    seen.add(row.set);
    if (row.pieces.includes(row.set)) {
      say('lists itself as a piece');
      return;
    }

    if (index.idsOfName(row.set).length === 0) {
      if (complete) say('no item has this name');
      return;
    }
    // A piece resolves when the resolver of the app keeps the set that is made of it alone.
    for (const piece of row.pieces) {
      const alone = { sets: [{ set: row.set, pieces: [piece] }] };
      if (resolveItemSets(alone, index).size === 0) say(`the piece "${piece}" resolves to no item`);
    }
  });

  return problems;
}

// --- death-items.json -------------------------------------------------------------------------

// What a player kill does to an item that cannot be traded (Wilderness plan 5.3, W§7.2), held to
// the three wiki pages it was read from. The readers of those pages stand first.

const BROKEN_PAGE = '(broken)';
const LOCKED_PAGE = '(l)';
const PERDU_PAGE = 'Perdu';
const DEATH_PAGES = [BROKEN_PAGE, PERDU_PAGE, LOCKED_PAGE];
// W§7.3: a page that holds fewer is no page the table can be held to.
const MIN_BROKEN_ROWS = 50;
const MIN_PERDU_LINES = 50;

const DEATH_KINDS = ['broken', 'converted', 'rebuy', 'perdu', 'kept'];
const DEATH_ROW_FIELDS = {
  broken: ['kind', 'items', 'repair', 'plusPriceOf', 'aboveLevel20', 'source', 'evidence'],
  converted: ['kind', 'items', 'to', 'plusPriceOf', 'source', 'evidence'],
  rebuy: ['kind', 'items', 'price', 'source', 'evidence'],
  perdu: ['kind', 'items', 'price', 'source', 'evidence'],
  kept: ['kind', 'items', 'source', 'evidence'],
};
// A broken row of a set of pieces: the page "(broken)" lists the set ("Decorative armour"), which
// is no item, and the row lists the pieces.
const SET_FIELD = 'listedAs';
const ABOVE_LEVEL_20 = ['breaks', 'lost'];
const DEATH_LISTS = {
  keepValues: ['items', 'value', 'source', 'evidence'],
  keepByBroken: ['items', 'source', 'evidence'],
  lockedMangled: ['items', 'source', 'evidence'],
};
const ALWAYS_LOST_FIELDS = ['items', 'note', 'source', 'evidence'];
const ALWAYS_LOST_NOTES = ['lootingBag', 'runePouch', 'ether'];
// The ids of the Wilderness spec's evidence index (W Appendix D): U1, I15, K10.
const EVIDENCE_ID = /^[A-Z]\d+$/;
// How far a family of Perdu's list is looked for: "Ardougne cloak 1" to "Ardougne cloak 9".
const MAX_TIER = 9;

const isAmount = (value) => Number.isInteger(value) && value >= 0;
const sameKeys = (value, fields) => {
  const keys = Object.keys(value).filter((key) => value[key] !== undefined);
  return keys.length === fields.length && fields.every((field) => keys.includes(field));
};
const lowerName = (name) => name.trim().toLowerCase();
const shown = (value) => (value === null ? 'null' : `"${value}"`);

// The section of a page that a heading opens, up to the end of the first table in it.
function tableUnder(text, heading) {
  if (typeof text !== 'string') return '';
  const start = text.search(new RegExp(`^==\\s*${heading}\\s*==\\s*$`, 'm'));
  if (start === -1) return '';
  const rest = text.slice(start);
  const end = rest.indexOf('\n|}');
  return end === -1 ? rest : rest.slice(0, end);
}

// The table "PvP breakable items" of the page "(broken)": one row per item cell of the table that
// has a repair cost and a level column, in page order. A cost written "200,000+{{GEPrice|Ancient
// staff}}" is 200,000 plus the price of that item; {{Yes}} in the level column is an item that
// still breaks above level 20 Wilderness, {{No}} one that is lost there.
// → [{ name, repair, plusPriceOf: string|null, aboveLevel20: 'breaks'|'lost' }]
export function brokenTable(text) {
  const rows = [];
  for (const block of tableUnder(text, 'PvP breakable items').split(/\n\|-[^\n]*\n/).slice(1)) {
    const name = /\{\{\s*plink[tp]?\s*\|([^|}]+)/i.exec(block)?.[1]?.trim();
    const cost = /^\|\s*([\d,]+)\s*(?:\+\s*\{\{\s*GEPrice\s*\|([^|}]+)\}\})?/m.exec(block);
    const level = /\{\{\s*(Yes|No)\s*\}\}/i.exec(block)?.[1];
    if (!name || !cost || !level) continue;
    rows.push({
      name,
      repair: Number(cost[1].replaceAll(',', '')),
      plusPriceOf: cost[2]?.trim() ?? null,
      aboveLevel20: level.toLowerCase() === 'yes' ? 'breaks' : 'lost',
    });
  }
  return rows;
}

// The lines of Perdu's list, {{StoreLine|name=…|sell=…}}, in page order: → [{ name, price }].
// A family stands once, under the name the page gives it ("Ardougne cloak").
export function perduLines(text) {
  if (typeof text !== 'string') return [];
  const lines = [];
  // A line's parameters may hold templates two deep: a footnote with a link in it.
  for (const match of text.matchAll(/\{\{\s*StoreLine\s*((?:[^{}]|\{\{(?:[^{}]|\{\{[^{}]*\}\})*\}\})*)\}\}/gi)) {
    const name = /\|\s*name\s*=\s*([^|}]+)/i.exec(match[1])?.[1]?.trim();
    const sell = /\|\s*sell\s*=\s*([\d,]+)/i.exec(match[1])?.[1];
    if (name && sell !== undefined) lines.push({ name, price: Number(sell.replaceAll(',', '')) });
  }
  return lines;
}

// The items the page "(l)" lists under "Items", as it writes them ("Fighter torso (l)(or)").
export function lockableItems(text) {
  return [...tableUnder(text, 'Items').matchAll(/\{\{\s*plink[tp]?\s*\|([^|}]+)/gi)].map((match) => match[1].trim());
}

// The label of a row of the death table: the set it is listed as, else its first item.
const deathRowLabel = (row) => (isText(row[SET_FIELD]) ? row[SET_FIELD] : row.items[0]);

// The entries of the table that say what becomes of an item (its rows, lockedMangled and
// alwaysLost), each with the label a problem names it by. Only entries of a sound shape.
function deathEntries(table) {
  const sound = (entry) => isObject(entry) && isTextList(entry.items);
  const of = (list) => (Array.isArray(list) ? list : []);
  return [
    ...of(table.rows).filter((row) => sound(row) && DEATH_KINDS.includes(row.kind))
      .map((row, at) => ({ key: `row:${at}`, list: 'row', name: deathRowLabel(row), row, names: row.items })),
    ...of(table.lockedMangled).filter(sound).map((entry, at) => ({ key: `lockedMangled:${at}`, list: 'lockedMangled', name: entry.items[0], entry, names: entry.items })),
    ...of(table.alwaysLost).filter(sound).map((entry, at) => ({ key: `alwaysLost:${at}`, list: 'alwaysLost', name: entry.items[0], entry, names: entry.items })),
  ];
}
const entryLabel = (entry) => `${entry.list} "${entry.name}"`;

// What a lockable entry maps to through one entry of the table (5.3): a broken row lost above
// level 20, one that breaks there, a rune pouch, an item of lockedMangled, or something else.
function lockedClass(entry) {
  if (entry.list === 'lockedMangled') return 'lockedMangled';
  if (entry.list === 'alwaysLost') return entry.entry.note === 'runePouch' ? 'runePouch' : `alwaysLost ${entry.entry.note}`;
  if (entry.row.kind === 'broken') return entry.row.aboveLevel20 === 'lost' ? 'lost' : 'breaks';
  return entry.row.kind;
}

// How each entry of the list of "(l)" maps to the table (5.3). An entry maps through its own ids
// (index.idsOfName: "Fighter torso (l)(or)" is 28069 on the page "Fighter torso (or)"), else
// through the family of its name without "(l)", to the entries of the table those ids belong to:
// directly named, or reached through a family (D25).
// → [{ entry, ids, to: 'lost' | 'breaks' | 'runePouch' | 'lockedMangled' | <another kind> | null,
//      entries: [label] }]   in page order; to is null where the ids belong to no entry.
export function mapLockable(table, { index, text }) {
  const entries = isObject(table) ? deathEntries(table) : [];
  const { owner } = familyOwners(index, entries);
  const byKey = new Map(entries.map((entry) => [entry.key, entry]));
  return lockableItems(text).map((name) => {
    let ids = index.idsOfName(name);
    if (ids.length === 0) ids = familyIdsOfName(index, name.replace(/\(l\)/gi, ' ').replace(/\s+/g, ' ').trim());
    const keys = [...new Set(ids.map((id) => owner.get(id)).filter((key) => key !== undefined))];
    const found = keys.map((key) => byKey.get(key));
    return { entry: name, ids, to: found.length > 0 ? lockedClass(found[0]) : null, entries: found.map(entryLabel) };
  });
}

// The shape of one row of rows[]; → [problem]. A row that has one is not looked at further.
function deathRowShape(row, at) {
  if (!isObject(row)) return [`row ${at + 1}: is not an object`];
  const label = isText(row[SET_FIELD]) ? row[SET_FIELD] : isTextList(row.items) ? row.items[0] : `at position ${at + 1}`;
  const say = (problem) => [`row "${label}": ${problem}`];
  if (!DEATH_KINDS.includes(row.kind)) return say('the kind must be broken, converted, rebuy, perdu or kept');
  const fields = DEATH_ROW_FIELDS[row.kind];
  const isSet = row.kind === 'broken' && row[SET_FIELD] !== undefined;
  if (!sameKeys(row, isSet ? [...fields, SET_FIELD] : fields)) {
    return say(`the fields must be ${fields.join(', ')}${row.kind === 'broken' ? ` (and ${SET_FIELD} for a set)` : ''}`);
  }
  if (!isTextList(row.items)) return say('items must be a list of names');
  if (isSet && !isText(row[SET_FIELD])) return say(`${SET_FIELD} must be the name the page "(broken)" lists the set under`);
  if (row.kind === 'broken' && !isSet && row.items.length !== 1) return say(`a broken row holds one item, or the pieces of a set with ${SET_FIELD}`);
  const problems = [];
  if (row.kind === 'broken') {
    if (!isAmount(row.repair)) problems.push('the repair must be a whole number of at least 0');
    if (!ABOVE_LEVEL_20.includes(row.aboveLevel20)) problems.push('aboveLevel20 must be breaks or lost');
  }
  if (row.kind === 'converted' && !isTextList(row.to)) problems.push('to must be a list of names');
  if ((row.kind === 'broken' || row.kind === 'converted') && row.plusPriceOf !== null && !isText(row.plusPriceOf)) {
    problems.push('plusPriceOf must be null or a name');
  }
  if ((row.kind === 'rebuy' || row.kind === 'perdu') && !isAmount(row.price)) problems.push('the price must be a whole number of at least 0');
  if (!isSource(row.source)) problems.push(NO_SOURCE);
  if (!Array.isArray(row.evidence) || row.evidence.length === 0 || !row.evidence.every((id) => typeof id === 'string' && EVIDENCE_ID.test(id))) {
    problems.push('evidence must be a list of ids of the evidence index (U1, I15)');
  }
  return problems.flatMap(say);
}

// The shape of one entry of keepValues, keepByBroken, lockedMangled or alwaysLost.
function deathEntryShape(list, fields, entry, at) {
  if (!isObject(entry)) return [`${list} ${at + 1}: is not an object`];
  const label = isTextList(entry.items) ? `${list} "${entry.items[0]}"` : `${list} ${at + 1}`;
  if (!sameKeys(entry, fields)) return [`${label}: the fields must be ${fields.join(', ')}`];
  if (!isTextList(entry.items)) return [`${label}: items must be a list of names`];
  const problems = [];
  if (list === 'keepValues' && !isAmount(entry.value)) problems.push('the value must be a whole number of at least 0');
  if (list === 'alwaysLost' && !ALWAYS_LOST_NOTES.includes(entry.note)) problems.push(`the note must be ${oneOf(ALWAYS_LOST_NOTES, 'or')}`);
  if (!isSource(entry.source)) problems.push(NO_SOURCE);
  if (!Array.isArray(entry.evidence) || entry.evidence.length === 0 || !entry.evidence.every((id) => typeof id === 'string' && EVIDENCE_ID.test(id))) {
    problems.push('evidence must be a list of ids of the evidence index (U1, I15)');
  }
  return problems.map((problem) => `${label}: ${problem}`);
}

// Whether some version of a name's own page breaks: a version whose versionClass is 'broken'.
const hasBrokenVersion = (index, name) => directIdsOfName(index, name).some((id) => index.versionClass(id) === 'broken');

// table: death-items.json. index: the wiki item index. pages: Map<title, wikitext> of "(broken)",
// "(l)" and "Perdu", or null (then nothing is held to them). complete: true (the script, on the
// whole saved data) → every name must resolve; false (the tests, on the fixture slices) → a name
// the index does not know is skipped, as validateItemSets does.
export function validateDeathItems(table, { index, pages = null, complete = false } = {}) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);

  // Shapes.
  const soundRows = [];
  if (!Array.isArray(table.rows)) {
    problems.push('rows must be a list');
  } else {
    table.rows.forEach((row, at) => {
      const found = deathRowShape(row, at);
      problems.push(...found);
      if (found.length === 0) soundRows.push(row);
    });
  }
  const soundLists = {};
  for (const [list, fields] of [...Object.entries(DEATH_LISTS), ['alwaysLost', ALWAYS_LOST_FIELDS]]) {
    if (list === 'alwaysLost' && !isAmount(table.mangledRepair)) problems.push('mangledRepair must be a whole number of at least 0');
    soundLists[list] = [];
    if (!Array.isArray(table[list])) {
      problems.push(`${list} must be a list`);
      continue;
    }
    table[list].forEach((entry, at) => {
      const found = deathEntryShape(list, fields, entry, at);
      problems.push(...found);
      if (found.length === 0) soundLists[list].push(entry);
    });
  }
  const sound = { ...table, rows: soundRows, lockedMangled: soundLists.lockedMangled, alwaysLost: soundLists.alwaysLost };

  // Names: each must resolve; what is skipped with complete false is not looked at further.
  const resolves = (name) => familyIdsOfName(index, name).length > 0;
  const known = (name, say) => {
    if (resolves(name)) return true;
    if (complete) say(`"${name}" resolves to no item`);
    return false;
  };
  for (const row of soundRows) {
    const say = (problem) => problems.push(`row "${deathRowLabel(row)}": ${problem}`);
    for (const item of row.items) {
      const isKnown = known(item, say);
      // Perdu names a family once ("Ardougne cloak"); the row must list its members.
      if (row.kind === 'perdu' && !resolves(item)) {
        const members = Array.from({ length: MAX_TIER }, (_, tier) => `${item} ${tier + 1}`).filter(resolves);
        if (members.length > 0) say(`"${item}" is a family; list its members ("${members[0]}", …)`);
      }
      if (isKnown && isText(row[SET_FIELD]) && !hasBrokenVersion(index, item)) say(`"${item}" has no broken version`);
    }
    for (const name of [...(row.kind === 'converted' ? row.to : []), ...(isText(row.plusPriceOf) ? [row.plusPriceOf] : [])]) {
      if (known(name, say) && !directIdsOfName(index, name).some((id) => index.isTradeable(id) === true)) say(`"${name}" cannot be traded`);
    }
  }
  for (const list of [...Object.keys(DEATH_LISTS), 'alwaysLost']) {
    const say = (problem) => problems.push(`${list}: ${problem}`);
    const seen = new Set();
    for (const entry of soundLists[list]) {
      for (const item of entry.items) {
        if (list !== 'lockedMangled' && list !== 'alwaysLost') {
          if (seen.has(lowerName(item))) say(`"${item}" is listed twice`);
          seen.add(lowerName(item));
        }
        if (known(item, say) && list === 'keepByBroken' && !hasBrokenVersion(index, item)) say(`"${item}" has no broken version`);
      }
    }
  }

  // An item stands in one entry: by its name, and by every id its name and its family reach (D25).
  const entries = deathEntries(sound);
  const standsIn = new Map(); // lower-case name → the first entry that holds it
  for (const entry of entries) {
    for (const item of new Set(entry.names.map(lowerName))) {
      const first = standsIn.get(item);
      if (first) problems.push(`"${entry.names.find((name) => lowerName(name) === item)}" stands in two entries: ${entryLabel(first)} and ${entryLabel(entry)}`);
      else standsIn.set(item, entry);
    }
  }
  const labels = new Map(entries.map((entry) => [entry.key, entryLabel(entry)]));
  for (const { id, keys, through } of familyOwners(index, entries).clashes) {
    const named = oneOf(keys.map((key) => labels.get(key)), 'and');
    problems.push(through === 'name'
      ? `the item ${id} (${index.nameOf(id)}) is named by ${named}`
      : `the item ${id} (${index.nameOf(id)}) is reached only through the families of ${named}`);
  }

  if (pages === null || pages === undefined) return problems;

  // The pages. Each must be there and hold what the table was read from.
  const textOf = (title) => {
    if (pages instanceof Map && typeof pages.get(title) === 'string') return pages.get(title);
    problems.push(`the page "${title}" is not among the pages`);
    return null;
  };
  const [brokenText, perduText, lockedText] = DEATH_PAGES.map(textOf);

  const brokenRows = soundRows.filter((row) => row.kind === 'broken');
  if (brokenText !== null) {
    const listed = brokenTable(brokenText);
    if (listed.length < MIN_BROKEN_ROWS) {
      problems.push(`the page "${BROKEN_PAGE}" holds ${listed.length} rows of its table "PvP breakable items", expected at least ${MIN_BROKEN_ROWS}`);
    } else {
      const byName = new Map(brokenRows.map((row) => [lowerName(deathRowLabel(row)), row]));
      for (const line of listed) {
        const row = byName.get(lowerName(line.name));
        if (!row) {
          problems.push(`the page "${BROKEN_PAGE}" lists "${line.name}", which no broken row holds`);
          continue;
        }
        const say = (field, ours, theirs) => problems.push(`broken row "${deathRowLabel(row)}": ${field} ${ours}, the page "${BROKEN_PAGE}" gives ${theirs}`);
        if (row.repair !== line.repair) say('the repair is', row.repair, line.repair);
        if ((row.plusPriceOf ?? null) !== line.plusPriceOf) say('plusPriceOf is', shown(row.plusPriceOf), shown(line.plusPriceOf));
        if (row.aboveLevel20 !== line.aboveLevel20) say('aboveLevel20 is', row.aboveLevel20, line.aboveLevel20);
      }
      const onPage = new Set(listed.map((line) => lowerName(line.name)));
      for (const row of brokenRows) {
        if (!onPage.has(lowerName(deathRowLabel(row)))) problems.push(`broken row "${deathRowLabel(row)}" is not on the page "${BROKEN_PAGE}"`);
      }
    }
  }

  if (perduText !== null) {
    const lines = perduLines(perduText);
    if (lines.length < MIN_PERDU_LINES) {
      problems.push(`the page "${PERDU_PAGE}" holds ${lines.length} lines of its list, expected at least ${MIN_PERDU_LINES}`);
    } else {
      const perduRows = soundRows.filter((row) => row.kind === 'perdu');
      const rowOfItem = new Map(perduRows.flatMap((row) => row.items.map((item) => [lowerName(item), row])));
      const brokenItems = new Set(brokenRows.flatMap((row) => row.items.map(lowerName)));
      const lineNames = new Set(lines.map((line) => lowerName(line.name)));
      // "Ardougne cloak 2" → "ardougne cloak": the line of the family a member belongs to.
      const familyOf = (item) => /^(.*\S)\s+\d+$/.exec(lowerName(item))?.[1] ?? null;
      for (const line of lines) {
        const key = lowerName(line.name);
        const exact = rowOfItem.get(key);
        const members = [...rowOfItem.keys()].filter((item) => familyOf(item) === key);
        const priced = (row) => {
          if (row.price !== line.price) problems.push(`perdu row "${deathRowLabel(row)}": the price is ${row.price}, Perdu sells "${line.name}" for ${line.price}`);
        };
        if (exact) {
          priced(exact);
        } else if (members.length > 0) {
          const rows = [...new Set(members.map((item) => rowOfItem.get(item)))];
          rows.forEach(priced);
          for (let tier = 1; tier <= MAX_TIER; tier += 1) {
            const member = `${line.name} ${tier}`;
            if (!rowOfItem.has(lowerName(member)) && resolves(member)) {
              problems.push(`perdu row "${deathRowLabel(rows[0])}": "${member}" of the family "${line.name}" is not listed`);
            }
          }
        } else if (!brokenItems.has(key)) {
          problems.push(`Perdu lists "${line.name}", which no perdu row holds`);
        }
      }
      for (const row of perduRows) {
        for (const item of row.items) {
          if (!lineNames.has(lowerName(item)) && !lineNames.has(familyOf(item))) {
            problems.push(`perdu row "${deathRowLabel(row)}": "${item}" is not on the list of Perdu`);
          }
        }
      }
    }
  }

  if (lockedText !== null) {
    const mapped = mapLockable(sound, { index, text: lockedText });
    if (mapped.length === 0) problems.push(`the page "${LOCKED_PAGE}" lists no lockable item`);
    for (const { entry, ids, to, entries: found } of mapped) {
      if (ids.length === 0 && !complete) continue;
      if (to === null) {
        problems.push(`"${LOCKED_PAGE}" lists "${entry}", which maps to no lost row, rune pouch or item of lockedMangled`);
      } else if (to === 'breaks') {
        problems.push(`"${LOCKED_PAGE}" lists "${entry}", whose ${found[0]} breaks above level 20 Wilderness`);
      } else if (!['lost', 'runePouch', 'lockedMangled'].includes(to)) {
        problems.push(`"${LOCKED_PAGE}" lists "${entry}", which maps to ${found[0]}, no lost row, rune pouch or item of lockedMangled`);
      }
    }
  }

  return problems;
}

// --- boss-keys.json ---------------------------------------------------------------------------

// The official hiscores list their activities in one order: points, clues and minigames first,
// then the bosses by name. The first boss is where the boss activities begin.
const FIRST_BOSS = 'Abyssal Sire';

const BOSS_ROW_FIELDS = [
  'key', 'name', 'hiscores', 'rlKey', 'rlKeyVerified', 'wikiPage', 'strategyPage', 'morePages', 'monsters', 'bossPageNames',
  'ladder', 'slayerTaskName', 'caMonsters', 'moneyMaking', 'skilling', 'hardOverride', 'portrait', 'wilderness', 'source',
];
// Where a boss is fought when that has to do with the Wilderness (the Wilderness spec's 3.1 and
// 7.1): in it, or outside it and reached only through it (the King Black Dragon's lair, behind
// the lever). The levels are those the page Wilderness gives; no upper level is "and deeper".
const WILDERNESS_ZONES = ['in', 'approach'];
const WILDERNESS_FIELDS = ['zone', 'minLevel', 'maxLevel', 'source'];
const WILDERNESS_SHAPE = 'wilderness must be null or { zone, minLevel, maxLevel, source }: the zone "in" or "approach", '
  + 'minLevel a whole number of at least 1, maxLevel null or a whole number not below minLevel, source a page of oldschool.runescape.wiki';
// A portrait is the name of a file of the wiki as a link writes it, without its namespace, and of
// a picture that stands still: a GIF of the wiki moves ("Howling Snow Storm.gif" of Wintertodt
// loops), and nothing loops on a page of the app but the light of a loading block.
const STILL_PICTURE = /^[^:|[\]{}#<>/]+\.(?:png|jpe?g)$/i;
const DIARY_TIERS = ['easy', 'medium', 'hard', 'elite'];
// 'partial': a partial completion, which a mark of the user answers while the quest is in
// progress (Getting there, D10).
const QUEST_STATES = ['started', 'partial', 'completed'];

const isNames = (value) => Array.isArray(value) && value.every(isText);
const isWhole = (value, low, high = Infinity) => Number.isInteger(value) && value >= low && value <= high;

// Whether a row's `wilderness` is null or a place of the shape above, with no other key.
function isWildernessPlace(value) {
  if (value === null) return true;
  return isObject(value)
    && Object.keys(value).every((key) => WILDERNESS_FIELDS.includes(key))
    && WILDERNESS_ZONES.includes(value.zone)
    && isWhole(value.minLevel, 1)
    && (value.maxLevel === null || isWhole(value.maxLevel, value.minLevel))
    && typeof value.source === 'string' && WIKI_PAGE.test(value.source);
}

// hiscoresNames: every activity name of the official hiscores, in their order.
// → the boss activities among them, or null when the list does not hold the first boss.
export function bossActivities(hiscoresNames) {
  const names = Array.isArray(hiscoresNames) ? hiscoresNames : [];
  return names.includes(FIRST_BOSS) ? names.slice(names.indexOf(FIRST_BOSS)) : null;
}

// → the key of a boss: its hiscores name in lower case, without apostrophes, every other run of
// characters outside a-z and 0-9 as one hyphen ("K'ril Tsutsaroth" → "kril-tsutsaroth").
export function bossKey(hiscoresName) {
  if (typeof hiscoresName !== 'string') return '';
  return hiscoresName.toLowerCase().replaceAll("'", '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// Why a requirement of the model (base 9.1) is not well formed, or null. keys: the keys of the
// table's rows. An override is used as it stands, so nothing in it may wait to be filled in:
// an item needs its ids and a kill count the key of its boss.
function reqProblem(req, keys) {
  if (!isObject(req)) return 'a requirement is an object';
  switch (req.t) {
    case 'skill':
      return SKILL_KEYS.includes(req.skill) && isWhole(req.level, 1, 99) ? null : 'a skill requirement names a skill and a level of 1 to 99';
    case 'skillSum': {
      // A sum of levels (the review of stage 3b part 1, finding 4): two skills or more, each once.
      const skills = Array.isArray(req.skills) ? req.skills : [];
      const sound = skills.length >= 2 && new Set(skills).size === skills.length && skills.every((skill) => SKILL_KEYS.includes(skill));
      return sound && isWhole(req.level, 2, 99 * skills.length) ? null : 'a sum of levels names two skills or more, each once, and a level the levels can add up to';
    }
    case 'combat':
      return isWhole(req.level, 3, 126) ? null : 'a combat requirement has a level of 3 to 126';
    case 'qp':
      return isWhole(req.points, 1) ? null : 'a quest-point requirement has a whole number of points';
    // Every quest, and a level in any skill (the review of stage 3b part 1, finding 5).
    case 'allQuests':
      return Object.keys(req).length === 1 ? null : 'every quest is a requirement of no more fields';
    case 'anySkill':
      return isWhole(req.level, 1, 99) ? null : 'a level in any skill has a level of 1 to 99';
    case 'quest':
      return isText(req.quest) && QUEST_STATES.includes(req.state) ? null : 'a quest requirement names its quest, started, partial or completed';
    case 'diary':
      return isText(req.area) && DIARY_TIERS.includes(req.tier) ? null : 'a diary requirement names an area and the tier easy, medium, hard or elite';
    case 'ca':
      return isText(req.tier) ? null : 'a Combat Achievement requirement names a tier';
    case 'kc':
      return keys.has(req.boss) && isWhole(req.n, 1) ? null : 'a kill requirement names the key of a row and a number of kills';
    case 'item': {
      const ids = Array.isArray(req.anyOf) && req.anyOf.length > 0 && req.anyOf.every((id) => isWhole(id, 0));
      return ids && isTextList(req.names) ? null : 'an item requirement lists item ids and the names of the items';
    }
    case 'gp':
      return typeof req.amount === 'number' && Number.isFinite(req.amount) && req.amount > 0 ? null : 'a gp requirement has an amount above 0';
    case 'unlock':
      // An unlock of Getting there carries the words a sentence names it by.
      return isText(req.id) && (req.text === undefined || isText(req.text)) ? null : 'an unlock requirement has an id, and words where it has them';
    case 'slayerTask':
      return isTextList(req.monsters) ? null : 'a Slayer-task requirement lists its monsters';
    case 'manual':
      return isText(req.text) ? null : 'a manual requirement has a text';
    case 'all':
    case 'any': {
      if (!Array.isArray(req.of) || req.of.length === 0) return `the requirement ${req.t} needs a list of requirements`;
      return req.of.map((part) => reqProblem(part, keys)).find(Boolean) ?? null;
    }
    default:
      return `"${req.t}" is no requirement type`;
  }
}

// The first name a list holds twice, or undefined.
const repeated = (names) => names.find((name, at) => names.indexOf(name) !== at);

// hiscoresNames: every activity name of the official hiscores, in their order; the bosses are
// those bossActivities() gives. slayerBossTaskNames: the boss tasks of the Slayer skill.
// The other lists are what a row may point at: gearPages (titles of the pages with a gear
// table), monsterRows ([{ page, sub }]), bossPageNames (link targets of the page Boss),
// ladderNames (link targets and labels of the Bossing Ladder's rows), caMonsters (the monsters
// the Combat Achievements name) and moneyMakingPages. A list that is not given (null) is not
// checked against. complete: the given lists are whole, so a name one of them lacks is a
// problem; false (the fixture slices) → such a name is skipped, and of a monster page the
// rows do hold every named row must still exist. Keys, the coverage of the hiscores, the
// boss tasks and all shapes are checked in full either way.
export function validateBossKeys(table, {
  hiscoresNames,
  gearPages = null,
  monsterRows = null,
  bossPageNames = null,
  ladderNames = null,
  caMonsters = null,
  moneyMakingPages = null,
  slayerBossTaskNames,
  complete = false,
} = {}) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const dated = dateProblems(table);
  if (!Array.isArray(table.rows)) return [...dated, 'rows must be a list'];

  const setOf = (names) => (Array.isArray(names) ? new Set(names) : null);
  const known = {
    gearPages: setOf(gearPages),
    bossPageNames: setOf(bossPageNames),
    ladderNames: setOf(ladderNames),
    caMonsters: setOf(caMonsters),
    moneyMakingPages: setOf(moneyMakingPages),
  };
  // A name is a problem when its list is given, lacks the name, and is said to be whole.
  const lacks = (list, name) => complete && known[list] !== null && !known[list].has(name);
  const subsOfPage = Array.isArray(monsterRows) ? new Map() : null;
  for (const monster of monsterRows ?? []) {
    if (!isText(monster?.page)) continue;
    if (!subsOfPage.has(monster.page)) subsOfPage.set(monster.page, new Set());
    subsOfPage.get(monster.page).add(monster.sub);
  }

  const bosses = bossActivities(hiscoresNames);
  const rows = table.rows.filter(isObject);
  const keys = new Set(rows.map((row) => row.key).filter(isText));

  const covered = [];
  if (bosses === null) {
    covered.push(`rows: the hiscores names hold no "${FIRST_BOSS}", so the boss activities are not known`);
  } else {
    for (const boss of bosses) {
      const count = rows.filter((row) => row.hiscores === boss).length;
      if (count === 0) covered.push(`rows: the hiscores activity "${boss}" has no row`);
      if (count > 1) covered.push(`rows: the hiscores activity "${boss}" has ${count} rows`);
    }
  }

  const problems = [];
  const seenKeys = new Set();
  const seenRlKeys = new Set();
  table.rows.forEach((row, at) => {
    const where = isText(row?.key) ? `row "${row.key}"` : `row at position ${at + 1}`;
    const say = (problem) => problems.push(`${where}: ${problem}`);
    if (!isObject(row)) {
      say('is not an object');
      return;
    }

    for (const field of ['name', 'hiscores', 'wikiPage']) {
      if (!isText(row[field])) say(`${field} must be text`);
    }
    if (isText(row.hiscores)) {
      if (bosses !== null && !bosses.includes(row.hiscores)) say(`"${row.hiscores}" is no boss activity of the hiscores`);
      if (row.key !== bossKey(row.hiscores)) say(`the key of "${row.hiscores}" is "${bossKey(row.hiscores)}"`);
    }
    if (isText(row.key)) {
      if (seenKeys.has(row.key)) say('the key is used twice');
      seenKeys.add(row.key);
    }

    // The pages whose gear tables are the boss's setups.
    const hasStrategy = isText(row.strategyPage);
    if (!hasStrategy && row.strategyPage !== null) say('strategyPage must be a page title or null');
    if (!isNames(row.morePages)) {
      say('morePages must be a list of page titles');
    } else if (row.strategyPage === null && row.morePages.length > 0) {
      say('a row without a strategy page has no further pages');
    } else if (row.morePages.includes(row.strategyPage)) {
      say('morePages names the strategy page again');
    } else if (repeated(row.morePages) !== undefined) {
      say(`morePages names "${repeated(row.morePages)}" twice`);
    }
    for (const page of [...(hasStrategy ? [row.strategyPage] : []), ...(isNames(row.morePages) ? row.morePages : [])]) {
      if (lacks('gearPages', page)) say(`"${page}" is no page with a gear table`);
    }

    // The monster rows that are the boss.
    const isMonster = (monster) => isObject(monster) && isText(monster.page) && (monster.subs === null || isTextList(monster.subs));
    if (!Array.isArray(row.monsters) || !row.monsters.every(isMonster)) {
      say('monsters must be a list of { page, subs }, subs a list of monster rows or null');
    } else {
      const pages = row.monsters.map((monster) => monster.page);
      if (repeated(pages) !== undefined) say(`monsters names the page "${repeated(pages)}" twice`);
      for (const { page, subs } of subsOfPage === null ? [] : row.monsters) {
        const held = subsOfPage.get(page);
        if (!held) {
          if (complete) say(`the page "${page}" has no monster row`);
          continue;
        }
        // A page the rows do hold is held whole, so a row it lacks is a slip in the table.
        for (const sub of subs ?? []) {
          if (!held.has(sub)) say(`"${sub}" is no monster row of the page "${page}"`);
        }
      }
    }

    const listed = (field, what, list, miss) => {
      if (!isNames(row[field])) {
        say(`${field} must be a list of ${what}`);
        return;
      }
      if (repeated(row[field]) !== undefined) say(`${field} names "${repeated(row[field])}" twice`);
      for (const name of row[field]) {
        if (lacks(list, name)) say(`"${name}" is ${miss}`);
      }
    };
    listed('bossPageNames', 'names', 'bossPageNames', 'no name on the page Boss');
    if (row.ladder !== null && !isText(row.ladder)) say('ladder must be a name or null');
    else if (row.ladder !== null && lacks('ladderNames', row.ladder)) say(`"${row.ladder}" is no row of the Bossing Ladder`);

    if (row.slayerTaskName !== null && !isText(row.slayerTaskName)) {
      say('slayerTaskName must be a name or null');
    } else if (row.slayerTaskName !== null && !(slayerBossTaskNames ?? []).includes(row.slayerTaskName)) {
      say(`"${row.slayerTaskName}" is no boss task of the Slayer skill`);
    }

    listed('caMonsters', 'names', 'caMonsters', 'no monster of the Combat Achievements');
    listed('moneyMaking', 'page names', 'moneyMakingPages', 'no money making guide');

    // RuneLite keeps a kill count under a lower-case name, and its settings take no colon in a key.
    if (!isLowerWord(row.rlKey) || row.rlKey.includes(':')) {
      say('rlKey must be lower-case text without a colon');
    } else {
      if (seenRlKeys.has(row.rlKey)) say(`the rlKey "${row.rlKey}" is also that of another row`);
      seenRlKeys.add(row.rlKey);
    }
    if (typeof row.rlKeyVerified !== 'boolean') say('rlKeyVerified must be true or false');
    // A skilling boss (the page Boss lists three): its gear tables name tools and outfits.
    if (typeof row.skilling !== 'boolean') say('skilling must be true or false');

    if (row.hardOverride !== null) {
      if (!Array.isArray(row.hardOverride) || row.hardOverride.length === 0) {
        say('hardOverride must be null or a list of requirements');
      } else {
        for (const req of row.hardOverride) {
          const problem = reqProblem(req, keys);
          if (problem) say(`hardOverride: ${problem}`);
        }
      }
    }
    // The picture of the boss where the page Boss shows none of it, or one that is not its own.
    if (row.portrait !== null && !(isText(row.portrait) && row.portrait === row.portrait.trim() && STILL_PICTURE.test(row.portrait))) {
      say('portrait must be null or the file name of a still picture of the wiki (.png or .jpg), without "File:"');
    }
    // Which row has a place is held to the page Boss, the category Wilderness and Krystilia's
    // monster rows by checkTable() of scripts/data/build-boss-keys.mjs; here only its shape.
    if (!isWildernessPlace(row.wilderness)) say(WILDERNESS_SHAPE);
    if (!isSource(row.source)) say(NO_SOURCE);

    for (const field of Object.keys(row)) {
      if (!BOSS_ROW_FIELDS.includes(field)) say(`"${field}" is no field of a row`);
    }
  });

  const tasks = Array.isArray(slayerBossTaskNames) ? slayerBossTaskNames : [];
  const unassigned = tasks
    .filter((task) => !rows.some((row) => row.slayerTaskName === task))
    .map((task) => `rows: the boss task "${task}" is on no row`);

  return [...dated, ...covered, ...problems, ...unassigned];
}

// --- slayer-task-aliases.json -----------------------------------------------------------------

const ALIAS_BASES = ['spelling', 'monsterCategory'];
const TASK_PAGE_PREFIX = 'Slayer task/';
// The name of a boss task whose boss stands beside it, and the value the monster data gives
// every boss: neither is a category a task leads to.
const BOSS_TASK_KEYS = ['boss', 'bosses'];

// table: slayer-combat-classes.json, { generatedAt, rows: [{ category, classes, except, page,
// quote, source }] }: the combat classes the monsters of a category can be harmed with, where
// that is not all three, as the task page says it (`quote`); `except` names what the page
// excepts ("a halberd or a salamander"), or is null. categories: the cleaned Slayer categories
// of the monster data, or null (then nothing is checked against them). complete: the list is
// whole, so a category it lacks is a problem. The quote is held against the page by
// scripts/data/validate-slayer.mjs, which has the pages.
export function validateSlayerCombatClasses(table, { categories = null, complete = false } = {}) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!Array.isArray(table.rows)) return [...problems, 'rows must be a list'];

  const known = Array.isArray(categories) ? new Map(categories.filter(isText).map((category) => [taskKey(category), category])) : null;
  const seen = new Set();
  table.rows.forEach((row, at) => {
    if (!isObject(row) || !isText(row.category)) {
      problems.push(`row at position ${at + 1}: needs a category`);
      return;
    }
    const say = (problem) => problems.push(`row ${at + 1}: ${problem}`);
    const key = taskKey(row.category);
    if (BOSS_TASK_KEYS.includes(key)) say(`"${row.category}" is no category a task leads to`);
    else if (known !== null && !known.has(key) && complete) say(`the monster data has no category "${row.category}"`);
    else if (known !== null && known.has(key) && known.get(key) !== row.category) say(`the monster data spells the category "${known.get(key)}"`);
    if (seen.has(key)) say(`the category "${row.category}" stands twice`);
    seen.add(key);

    // Some of the three classes, each once: a row that names all three says nothing.
    const { classes } = row;
    const sound = Array.isArray(classes) && classes.length > 0 && classes.length < COMBAT_CLASSES.length
      && classes.every((cls) => COMBAT_CLASSES.includes(cls)) && new Set(classes).size === classes.length;
    if (!sound) say('classes must be one or two of melee, ranged and magic, each once');
    if (row.except !== null && !isText(row.except)) say('except must be words or null');
    if (!isText(row.page) || !row.page.startsWith(TASK_PAGE_PREFIX) || row.page.length === TASK_PAGE_PREFIX.length) {
      say(`the page must be a page under "${TASK_PAGE_PREFIX}"`);
    }
    if (!isText(row.quote)) say('the quote must be a sentence of the page');
    if (!isSource(row.source)) say(NO_SOURCE);
  });
  return problems;
}

// table: { generatedAt, categories: [{ task, category, basis, source }], pages: [{ category,
// page, source }] } (amendment 11.2). A category row leads a task name, written as taskKey()
// gives it, to the wiki category of its monsters; a page row leads a category to its page
// under "Slayer task/" where the two names differ.
// categories: the cleaned Slayer categories of the monster data. taskPageTitles: the titles of
// the wiki's task pages. A list that is not given (null) is not checked against. taskNames:
// every task name that must resolve (RuneLite's and the exporter's), or null.
// bossTaskNames: the boss-task names of the boss table. complete: the lists are whole, so a
// category or a page one of them lacks is a problem; false (a slice) → it is skipped. A
// category that is there under another spelling, and a row that is not needed or would never
// be read, are reported either way.
export function validateSlayerAliases(table, { categories = null, taskPageTitles = null, taskNames = null, bossTaskNames = [], complete = false } = {}) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!Array.isArray(table.categories)) problems.push('categories must be a list');
  if (!Array.isArray(table.pages)) problems.push('pages must be a list');

  // The categories by their key; null while the monster data is not given.
  const known = Array.isArray(categories) ? new Map(categories.filter(isText).map((category) => [taskKey(category), category])) : null;
  const titles = Array.isArray(taskPageTitles) ? new Set(taskPageTitles) : null;
  const bossTasks = new Set([...BOSS_TASK_KEYS, ...(Array.isArray(bossTaskNames) ? bossTaskNames : []).map(taskKey)]);
  const isCategory = (key) => known !== null && known.has(key) && !BOSS_TASK_KEYS.includes(key);

  // Why a row's category is none the row can lead to, or null.
  const categoryProblem = (category) => {
    if (BOSS_TASK_KEYS.includes(taskKey(category))) return `"${category}" is no category a task leads to`;
    if (known === null) return null;
    const spelled = known.get(taskKey(category));
    if (spelled === undefined) return complete ? `the monster data has no category "${category}"` : null;
    return spelled === category ? null : `the monster data spells the category "${spelled}"`;
  };

  const tasks = new Set();
  (Array.isArray(table.categories) ? table.categories : []).forEach((row, at) => {
    if (!isObject(row) || !isText(row.task) || !isText(row.category)) {
      problems.push(`category row at position ${at + 1}: needs a task and a category`);
      return;
    }
    const say = (problem) => problems.push(`task "${row.task}": ${problem}`);
    const key = taskKey(row.task);
    if (row.task !== key) say('the task must be lower case with single spaces and without a leading "the"');
    if (tasks.has(key)) say('the task stands twice');
    tasks.add(key);
    // The resolver asks the boss table first, so a row for a boss task is never read. It reads
    // a row before the categories, so a row for a name that is a category would overrule it.
    if (bossTasks.has(key)) say('is a boss task, so the row would never be read');
    else if (isCategory(key)) say('is a category of the monster data already and needs no row');

    const problem = categoryProblem(row.category);
    if (problem) say(problem);
    if (!ALIAS_BASES.includes(row.basis)) say(`the basis must be ${ALIAS_BASES.join(' or ')}`);
    if (!isSource(row.source)) say(NO_SOURCE);
  });

  const paged = new Set();
  (Array.isArray(table.pages) ? table.pages : []).forEach((row, at) => {
    if (!isObject(row) || !isText(row.category) || !isText(row.page)) {
      problems.push(`page row at position ${at + 1}: needs a category and a page`);
      return;
    }
    const say = (problem) => problems.push(`page of "${row.category}": ${problem}`);
    const key = taskKey(row.category);
    if (paged.has(key)) say('the category has two rows');
    paged.add(key);

    const problem = categoryProblem(row.category);
    if (problem) say(problem);
    if (!row.page.startsWith(TASK_PAGE_PREFIX) || row.page.length === TASK_PAGE_PREFIX.length) {
      say(`the page must be a page under "${TASK_PAGE_PREFIX}"`);
    } else if (row.page.slice(TASK_PAGE_PREFIX.length).toLowerCase() === row.category.toLowerCase()) {
      // A task page is found by its name behind the slash (amendment 11.2); a row is for the others.
      say('the page is named like the category and is found without a row');
    } else if (complete && titles !== null && !titles.has(row.page)) {
      say(`the wiki has no page "${row.page}"`);
    }
    if (!isSource(row.source)) say(NO_SOURCE);
  });

  // Every name the game can give a task must be one the app can read. Without the categories
  // that cannot be judged.
  const unresolved = new Set();
  for (const name of known !== null && Array.isArray(taskNames) ? taskNames.filter(isText) : []) {
    const key = taskKey(name);
    if (bossTasks.has(key) || isCategory(key) || tasks.has(key) || unresolved.has(key)) continue;
    unresolved.add(key);
    problems.push(`the task name "${name}" is no boss task and no category, and has no row`);
  }

  return problems;
}

// --- slayer-required-items.json ---------------------------------------------------------------

const REQUIRED_STRENGTHS = ['required', 'strong', 'recommended'];
const REQUIRED_CHECKS = ['slayerEquipment', 'lead', 'unverified'];
// The unlocks of the account's Slayer section that finish a monster off without its item.
const AUTO_KILL_KEYS = ['desertLizards', 'gargoyles', 'rockslugs', 'zygomites'];
// The slots a way can name: an item of the row is worn there.
const WORN_WAYS = ['head', 'neck', 'cape', 'shield', 'hands', 'feet'];
const WEAPON_CLASSES = ['melee', 'magic', 'ranged'];
const ENTRY_KINDS = ['item', 'cls', 'text'];

// "a, b or c" and "a, b and c".
const oneOf = (words, joiner) => `${words.slice(0, -1).join(', ')} ${joiner} ${words.at(-1)}`;

// Every quest a requirement asks for, wherever in it.
function questsAskedFor(req) {
  if (!isObject(req)) return [];
  if (req.t === 'quest') return [req.quest];
  return (Array.isArray(req.of) ? req.of : []).flatMap(questsAskedFor);
}

// The lists of entries a way holds, each with where its items are worn: the slot of a worn
// way, the weapon slot, the ammunition slot for what a bow or a crossbow fires, and
// 'inventory' for what is carried.
function entryLists(way) {
  if (way.kind !== 'weapon') return [{ list: way.anyOf, slot: way.kind }];
  if (way.anyOf !== undefined) return [{ list: way.anyOf, slot: 'weapon' }];
  const byClass = isObject(way.byClass) ? way.byClass : {};
  return [
    ...['melee', 'magic'].filter((cls) => byClass[cls] !== undefined).map((cls) => ({ list: byClass[cls], slot: 'weapon' })),
    ...(byClass.ranged !== undefined ? [{ list: byClass.ranged?.ammo, slot: 'ammo' }] : []),
  ];
}

// table: { generatedAt, rows: [RequiredRow] } (amendment 11.5). A row says what the monsters of
// its categories ask of a setup, in one way or, for a shield or a potion, in two.
// categories: the cleaned Slayer categories of the monster data, or null. monsterRows:
// [MonsterRow], or null: then no monster page is checked. index: the wiki item index.
// equipment: the rows of equipment.json. classIndex: the classes of consumables. setIds: the
// gate sets of the sets table. setSlots: { [setId]: [slot] }, the slots of their pieces, or
// null: then a set row meets only another set row. bossTaskNames: the boss-task names of the
// boss table. questNames: the quests of the wiki, or null. complete: the categories and the
// monster rows are whole, so a name they lack is a problem; false (a slice) → it is skipped.
// A category or a page that is there is checked either way.
export function validateSlayerRequired(table, {
  categories = null,
  monsterRows = null,
  index,
  equipment,
  classIndex,
  setIds = [],
  setSlots = null,
  bossTaskNames = [],
  questNames = null,
  complete = false,
} = {}) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!Array.isArray(table.rows)) return [...problems, 'rows must be a list'];

  const gear = rowsByName(equipment);
  const weaponCategories = new Set((Array.isArray(equipment) ? equipment : []).filter((row) => row?.slot === 'weapon').map((row) => row.category));
  const known = Array.isArray(categories) ? new Map(categories.filter(isText).map((category) => [category.toLowerCase(), category])) : null;
  const quests = Array.isArray(questNames) ? new Set(questNames) : null;
  const bossTasks = new Set(Array.isArray(bossTaskNames) ? bossTaskNames : []);
  const sets = Array.isArray(setIds) ? setIds : [];
  // The categories each monster page carries, in lower case; null while no rows are given.
  const carriedBy = Array.isArray(monsterRows) ? new Map() : null;
  for (const monster of monsterRows ?? []) {
    if (!isText(monster?.page)) continue;
    if (!carriedBy.has(monster.page)) carriedBy.set(monster.page, new Set());
    for (const category of Array.isArray(monster.categories) ? monster.categories : []) carriedBy.get(monster.page).add(String(category).toLowerCase());
  }

  const categoryProblem = (category) => {
    if (BOSS_TASK_KEYS.includes(taskKey(category))) return `"${category}" is no category a task leads to`;
    if (known === null) return null;
    const spelled = known.get(category.toLowerCase());
    if (spelled === undefined) return complete ? `the monster data has no category "${category}"` : null;
    return spelled === category ? null : `the monster data spells the category "${spelled}"`;
  };
  const reqProblems = (req) => {
    const shape = reqProblem(req, new Set());
    if (shape) return [shape];
    return quests === null ? [] : questsAskedFor(req).filter((quest) => !quests.has(quest)).map((quest) => `the quest "${quest}" is not in the quest list`);
  };

  // Why an entry cannot stand in a list whose items are worn in `slot` ('inventory': carried).
  function entryProblems(entry, slot) {
    const kinds = isObject(entry) ? ENTRY_KINDS.filter((kind) => entry[kind] !== undefined) : [];
    if (kinds.length !== 1) return [`an entry needs exactly one of ${oneOf(ENTRY_KINDS, 'and')}`];
    const carried = slot === 'inventory';
    if (kinds[0] === 'text') {
      if (!carried) return ['a reminder stands in an inventory way only'];
      return isText(entry.text) && isText(entry.find) ? [] : ['a reminder needs a text and the words to find it by'];
    }
    if (kinds[0] === 'cls') {
      if (!carried) return ['a class stands in an inventory way only'];
      return entryIds(entry, slot, { index, classIndex }).length > 0 ? [] : [`"${entry.cls}" is no class of consumables with a member`];
    }
    if (!isText(entry.item)) return ['item must be a name'];

    const name = entry.item;
    const found = entry.when === undefined ? [] : reqProblems(entry.when).map((problem) => `"${name}": when: ${problem}`);
    if (carried) {
      if (entry.version !== undefined) found.push(`"${name}": a version belongs to a worn item or a weapon`);
      // The entry as its name alone reads; the names of `except` are taken from that.
      const all = entryIds({ item: name }, slot, { index, classIndex });
      if (all.length === 0) return [...found, `"${name}" resolves to no item`];
      if (entry.except === undefined) return found;
      if (!isTextList(entry.except)) return [...found, `"${name}": except must be a list of item names`];
      const strangers = entry.except.filter((excepted) => !index.idsOfName(excepted).some((id) => all.includes(id)));
      if (strangers.length > 0) return [...found, ...strangers.map((excepted) => `"${excepted}" is no item of "${name}"`)];
      return entryIds(entry, slot, { index, classIndex }).length > 0 ? found : [...found, `the names of except leave "${name}" without an item`];
    }

    if (entry.except !== undefined) found.push(`"${name}": except belongs to an inventory entry`);
    const rows = gear.get(name);
    if (!rows) return [...found, `"${name}" has no equipment row`];
    const versions = entry.version === undefined ? rows : rows.filter((row) => row.version === entry.version);
    if (versions.length === 0) return [...found, `"${name}" has no version "${entry.version}"`];
    if (!versions.some((row) => row.slot === slot)) return [...found, `"${name}" is worn in the ${versions[0].slot} slot, not in ${slot}`];
    // The equipment data has the row; the index the app resolves the entry with must have it too.
    return entryIds(entry, slot, { index, classIndex }).length > 0 ? found : [...found, `"${name}" resolves to no item`];
  }

  const seen = new Set();
  const deciding = []; // what each row with sound ways decides: { id, slots, categories, bossTasks, monsters }
  table.rows.forEach((row, at) => {
    const where = isObject(row) && isWhole(row.id, 1) ? `row ${row.id}` : `row at position ${at + 1}`;
    const say = (problem) => problems.push(`${where}: ${problem}`);
    if (!isObject(row)) {
      say('is not an object');
      return;
    }

    if (!isWhole(row.id, 1)) say('the id must be a whole number above 0');
    else if (seen.has(row.id)) say('the id is used twice');
    seen.add(row.id);

    const named = isTextList(row.categories) ? row.categories : [];
    if (named.length === 0) say('categories must be a list of Slayer categories');
    named.map(categoryProblem).filter(Boolean).forEach(say);
    if (repeated(named) !== undefined) say(`names the category "${repeated(named)}" twice`);

    // A row is limited to monster pages of its own categories.
    if (row.monsters !== null && !isTextList(row.monsters)) {
      say('monsters must be null or a list of monster pages');
    } else {
      for (const page of carriedBy === null ? [] : row.monsters ?? []) {
        const carried = carriedBy.get(page);
        if (!carried) {
          if (complete) say(`the monster data has no page "${page}"`);
        } else if (!named.some((category) => carried.has(category.toLowerCase()))) {
          say(`no row of the page "${page}" carries a category of the row`);
        }
      }
    }
    if (!isNames(row.bossTasks)) say('bossTasks must be a list of boss-task names');
    else row.bossTasks.filter((task) => !bossTasks.has(task)).forEach((task) => say(`"${task}" is no boss task of the boss table`));

    if (row.place !== null && !isText(row.place)) say('place must be null or the name of a place');
    if (row.against !== null && !isText(row.against)) say('against must be null or the words a sentence names it by');
    if (!REQUIRED_STRENGTHS.includes(row.strength)) say(`the strength must be ${oneOf(REQUIRED_STRENGTHS, 'or')}`);
    if (row.autoKill !== null && !AUTO_KILL_KEYS.includes(row.autoKill)) say(`autoKill must be null or one of ${AUTO_KILL_KEYS.join(', ')}`);
    if (!REQUIRED_CHECKS.includes(row.checked)) {
      say(`checked must be ${oneOf(REQUIRED_CHECKS, 'or')}`);
    } else if (row.checked === 'unverified' && row.strength === 'required') {
      // What no page was found to state is not said to be needed (amendment 20.2).
      say('a row that is unverified cannot be required; write it as strong');
    }
    if (row.exempt !== null) reqProblems(row.exempt).forEach((problem) => say(`exempt: ${problem}`));
    if (!isSource(row.source)) say(NO_SOURCE);

    const ways = Array.isArray(row.ways) && row.ways.every(isObject) ? row.ways : [];
    if (ways.length < 1 || ways.length > 2) {
      say('ways must be a list of one or two ways');
      return;
    }
    // Either way meets such a row, and its sentences name the shields first.
    if (ways.length === 2 && (ways[0].kind !== 'shield' || ways[1].kind !== 'inventory')) say('two ways must be a shield way and then an inventory way');

    for (const way of ways) {
      const sayOf = (problem) => say(`the ${way.kind} way: ${problem}`);
      if (way.kind === 'set') {
        if (!sets.includes(way.set)) say(`the sets table has no gate set "${way.set}"`);
        continue;
      }
      if (way.kind !== 'weapon' && way.kind !== 'inventory' && !WORN_WAYS.includes(way.kind)) {
        say(`"${way.kind}" is no kind of way`);
        continue;
      }
      if (way.kind === 'weapon') {
        if ((way.anyOf === undefined) === (way.byClass === undefined)) {
          sayOf('needs exactly one of anyOf and byClass');
          continue;
        }
        const classes = way.anyOf !== undefined ? WEAPON_CLASSES : isObject(way.byClass) ? Object.keys(way.byClass) : [];
        if (classes.length === 0 || classes.some((cls) => !WEAPON_CLASSES.includes(cls))) {
          sayOf(`byClass takes weapons for ${oneOf(WEAPON_CLASSES, 'and')}`);
          continue;
        }
        if (way.byClass?.ranged !== undefined) {
          // Any bow or crossbow fires the row's ammunition; the row names them by their category.
          const fired = way.byClass.ranged?.categories;
          if (!isTextList(fired)) sayOf('ranged needs the categories of its weapons');
          else fired.filter((category) => !weaponCategories.has(category)).forEach((category) => sayOf(`no weapon of the equipment data has the category "${category}"`));
        }
      }
      for (const { list, slot } of entryLists(way)) {
        if (!Array.isArray(list) || list.length === 0) sayOf('needs a list of entries');
        else list.flatMap((entry) => entryProblems(entry, slot)).forEach(sayOf);
      }
    }

    // A reminder is a line of its own: the app can say nothing of it but that it is needed.
    const carried = ways.filter((way) => way.kind === 'inventory').flatMap((way) => (Array.isArray(way.anyOf) ? way.anyOf : []));
    if (carried.some((entry) => isObject(entry) && entry.text !== undefined)) {
      if (ways.length > 1 || carried.length > 1) say('a reminder stands alone: one way with one entry');
      if (row.strength !== 'required') say('a row with a reminder is required');
      if (row.monsters !== null || row.place !== null) say('a row with a reminder is not limited to monsters or a place');
    }

    // What the row decides in a setup: the slot of a worn way (the shield, for a row with two
    // ways), a set with the slots of its pieces, the weapon.
    const slots = ways.flatMap((way) => {
      if (way.kind === 'set') return ['set', ...(isObject(setSlots) && Array.isArray(setSlots[way.set]) ? setSlots[way.set] : [])];
      return way.kind === 'weapon' || WORN_WAYS.includes(way.kind) ? [way.kind] : [];
    });
    deciding.push({ id: row.id, slots, categories: named, bossTasks: isNames(row.bossTasks) ? row.bossTasks : [], monsters: isTextList(row.monsters) ? row.monsters : null });
  });

  // One row decides a slot for a category, or for a boss task: the app takes the first and
  // would pass the second over in silence. Two rows limited to monsters that share none are
  // rows for two fights.
  deciding.forEach((first, at) => {
    for (const second of deciding.slice(at + 1)) {
      if (first.monsters !== null && second.monsters !== null && !first.monsters.some((page) => second.monsters.includes(page))) continue;
      const category = first.categories.find((one) => second.categories.some((other) => other.toLowerCase() === one.toLowerCase()));
      const bossTask = first.bossTasks.find((task) => second.bossTasks.includes(task));
      if (category === undefined && bossTask === undefined) continue;
      const shared = category !== undefined ? `the category "${category}"` : `the boss task "${bossTask}"`;
      for (const slot of first.slots.filter((one) => second.slots.includes(one))) {
        problems.push(`rows ${first.id} and ${second.id}: both lock ${slot === 'set' ? 'a set' : `the ${slot} slot`} for ${shared}`);
      }
      // A locked shield leaves no hand for a two-handed weapon, and a weapon row may ask for
      // one (a Leaf-bladed spear): the two together could ask for a setup that cannot be worn.
      const asks = (row, slot) => row.slots.includes(slot);
      if ((asks(first, 'weapon') && asks(second, 'shield')) || (asks(first, 'shield') && asks(second, 'weapon'))) {
        problems.push(`rows ${first.id} and ${second.id}: a weapon row and a row that can lock the shield for ${shared}`);
      }
    }
  });

  return problems;
}

// --- travel-pages.json ------------------------------------------------------------------------

// The lists of travel-pages.json (Getting there, plan 5.2 and D18), in the order of the file: the
// three the dataset asks for, then the monster pages the wiki marks as gone, which it does not.
const TRAVEL_LISTS = ['places', 'monsterPages', 'konarAreas', 'goneMonsterPages'];
const ASKED_LISTS = ['places', 'monsterPages', 'konarAreas'];
// The most titles the dataset travel-pages may hold, the three lists asked for together.
const MAX_TRAVEL_TITLES = 1500;

// table: travel-pages.json, { generatedAt, places, monsterPages, konarAreas, goneMonsterPages },
// written by scripts/data/build-travel-pages.mjs. → the problems: four lists of non-empty titles,
// each sorted and with each title once, at most 1,500 titles in the three asked for, and no page
// that is gone among the monster pages asked for.
export function validateTravelPages(table) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  let total = 0;
  for (const list of TRAVEL_LISTS) {
    const titles = table[list];
    if (!Array.isArray(titles)) {
      problems.push(`${list} must be a list of titles`);
      continue;
    }
    if (ASKED_LISTS.includes(list)) total += titles.length;
    if (list === 'goneMonsterPages' && Array.isArray(table.monsterPages)) {
      const both = titles.find((title) => table.monsterPages.includes(title));
      if (both !== undefined) problems.push(`goneMonsterPages: "${both}" stands among the monster pages asked for as well`);
    }
    if (!titles.every(isText)) problems.push(`${list}: every title must be words`);
    const twice = titles.filter((title, at) => titles.indexOf(title) !== at);
    if (twice.length > 0) problems.push(`${list}: "${twice[0]}" stands twice`);
    if (titles.some((title, at) => at > 0 && !(String(titles[at - 1]) < String(title)) && titles[at - 1] !== title)) problems.push(`${list} is not sorted`);
  }
  if (total > MAX_TRAVEL_TITLES) problems.push(`the lists hold ${total} titles, more than the ${MAX_TRAVEL_TITLES.toLocaleString('en-US')} the dataset may hold`);
  return problems;
}

// --- transports.json --------------------------------------------------------------------------

// The kinds of a transport method (Getting there, D7), the books of a spell (D8), and the rows
// whose unlocks are kept per place (D12).
const TRANSPORT_KINDS = ['spell', 'item', 'system', 'minigame', 'poh', 'other'];
const SPELLBOOKS = ['Standard', 'Ancient', 'Lunar', 'Arceuus'];
const PER_PLACE_IDS = ['poh:portal', 'poh:house'];
const NO_DESTINATIONS = ['spell', 'poh'];
// An id of "I have this" as the table writes it: 'travel:' and lower-case words, without the
// place a per-place method adds at run time (plan 5.1, UNLOCK_ID without '@'), at most 200 characters.
const TRAVEL_UNLOCK = /^travel:[a-z0-9 :'(),.&-]+$/;
const MAX_UNLOCK_ID = 200;
const METHOD_ID = /^[a-z]+:[^A-Z@]+$/;
const FAIRY_CODE = /^[A-Z]{3}$/;

// The key a link target is compared by: '_' as a space, without its '#' part, the first letter in
// any case (transports.js linkKey, which src/shared/travel builds on this table).
const transportLinkKey = (target) => {
  const title = target.replace(/_/g, ' ').replace(/#.*$/s, '').replace(/\s+/g, ' ').trim();
  return title.charAt(0).toLowerCase() + title.slice(1);
};
const isEntry = (entry) => isObject(entry) && isText(entry.item) && (entry.except === undefined || (Array.isArray(entry.except) && entry.except.every(isText)));

// Why a requirement of the table is not well formed, or null. top: the requirement of a row, a
// destination or a code, where { t: 'all', of: [] } (nothing, a connector) is allowed.
function transportReqProblem(req, top = false) {
  if (!isObject(req)) return 'a requirement is an object';
  if (req.t === 'all' && top && Array.isArray(req.of) && req.of.length === 0) return null;
  switch (req.t) {
    case 'item':
      return Array.isArray(req.entries) && req.entries.length > 0 && req.entries.every(isEntry) && isTextList(req.names)
        ? null : 'an item requirement lists entries ({ item, except? }) and the names of the items';
    case 'unlock':
      if (!isText(req.id) || !isText(req.text) || !isText(req.quoted)) return 'an unlock requirement has an id, its words and the words of its evidence (quoted)';
      return TRAVEL_UNLOCK.test(req.id) && req.id.length <= MAX_UNLOCK_ID ? null : `the unlock "${req.id}" is no id of Getting there (travel:, lower-case words, no @)`;
    case 'all':
    case 'any':
      if (!Array.isArray(req.of) || req.of.length === 0) return `the requirement ${req.t} needs a list of requirements`;
      return req.of.map((part) => transportReqProblem(part)).find(Boolean) ?? null;
    default:
      return reqProblem(req, new Set());
  }
}

// The leaves of a requirement, in order: every part that is no all and no any.
const leavesOf = (req) => (!isObject(req) ? [] : req.t === 'all' || req.t === 'any' ? listOfReq(req.of).flatMap(leavesOf) : [req]);
const listOfReq = (value) => (Array.isArray(value) ? value : []);

// What names a leaf in a quote (D27): a quest by its name, a skill by its name and level, a combat
// level by the word "combat" and its level, a diary by its area and tier, an item by one of its
// names, an unlock by its quoted words. → { words:
// [string] (every one must stand in the quote, without regard to case and white space), said }
// for one way of naming it, or a list of such ways of which one suffices (an item's names).
function namings(leaf) {
  switch (leaf.t) {
    case 'quest':
      return [{ words: [leaf.quest], said: leaf.quest }];
    case 'skill':
      return [{ words: [leaf.skill, String(leaf.level)], said: `${leaf.level} ${leaf.skill}` }];
    case 'combat':
      return [{ words: ['combat', String(leaf.level)], said: `combat level ${leaf.level}` }];
    case 'diary':
      return [{ words: [leaf.area, leaf.tier], said: `${leaf.area} ${leaf.tier}` }];
    case 'item':
      return listOfReq(leaf.names).map((name) => ({ words: [name], said: leaf.names[0] }));
    case 'unlock':
      return [{ words: [leaf.quoted], said: `${leaf.id} (${leaf.quoted})` }];
    default:
      return [{ words: [JSON.stringify(leaf)], said: JSON.stringify(leaf) }];
  }
}

// owner: a row, a destination or a fairy code, with its req, validated and evidence. pages:
// Map<title, wikitext> of the saved pages. exempt(leaf): a leaf that needs no quote (the item of an
// item row: its requirement is the item). → [string]: D27. The quotes, as evidenceProblems() of
// the tables of 3a holds them (each on the plain text of its saved page), and every leaf of the
// requirement named in one of them; validated: true is refused with any of that, and an owner
// whose quotes all hold and name every leaf, and that says false, is named. quoteless: the owner
// may say validated: true without any quote (an item row whose requirement is its item, D27);
// every other one needs one, also where it needs nothing or only what the bucket backs (review of
// 2026-10-15 after Q1, finding 8: a connector or a destination of nothing was validated on no
// words of the wiki at all).
function transportEvidenceProblems(owner, pages, exempt, quoteless = false) {
  const evidence = listOfReq(owner.evidence).filter((entry) => isObject(entry) && isText(entry.page) && isText(entry.quote));
  const quotes = evidenceProblems({ ...owner, evidence, validated: true }, [], pages);
  const keys = evidence.map((entry) => quoteKey(entry.quote));
  const unnamed = leavesOf(owner.req).filter((leaf) => !exempt(leaf)).flatMap((leaf) => {
    const ways = namings(leaf);
    const named = ways.some((way) => keys.some((key) => way.words.every((word) => key.includes(quoteKey(word)))));
    return named ? [] : [`no quote names ${ways[0]?.said ?? leaf.t}`];
  });
  const problems = [...quotes, ...unnamed];
  if (owner.validated === true && evidence.length === 0 && !quoteless) problems.push('validated: true needs a quote of a saved page, also where it needs nothing');
  if (owner.validated === true) return problems;
  return problems.length === 0 && evidence.length > 0 ? ['every quote holds and names every leaf, so the row must say validated: true'] : [];
}

// The book of a row of the infobox_spell bucket (its field `spellbook`, R1 of the Getting there
// plan) as the table writes it: the bucket calls the standard book "normal". → a book of
// SPELLBOOKS, or null for any other value ("all", none).
const BUCKET_BOOKS = Object.freeze({ normal: 'Standard', standard: 'Standard', ancient: 'Ancient', lunar: 'Lunar', arceuus: 'Arceuus' });
export function bucketSpellbook(value) {
  const key = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return Object.hasOwn(BUCKET_BOOKS, key) ? BUCKET_BOOKS[key] : null;
}

// table: transports.json { generatedAt, fairyCodesFrom, fairyCodes, methods } (plan 5.2).
// questNames: the saved quest list. pages: Map<title, wikitext> of the saved pages, or null: then
// the evidence of D27 is not checked (the curated test runs without it; the script with it).
// spells: Map<lower-case spell name, { spellbook, level }> of the infobox_spell bucket (R1), or
// null: a spell's Magic level is named by its row there when that row gives the spell's book and
// that level (D27: "A spell's book and level are checked against its infobox_spell row");
// without it, only a quote names the level.
// → the problems, each naming its row by id ("item:ring of shadows: …"), its destination
// ("…, destination the Stranglewood: …") or its code ("fairy code BIP: …").
export function validateTransports(table, { questNames, pages = null, spells = null } = {}) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  const quests = new Set(Array.isArray(questNames) ? questNames : []);
  const from = table.fairyCodesFrom;
  if (from !== null && !(isObject(from) && isText(from.page) && (from.revid === null || isWhole(from.revid, 0)))) problems.push('fairyCodesFrom must be null or { page, revid }');
  if (!Array.isArray(table.fairyCodes)) problems.push('fairyCodes must be a list');
  if (!Array.isArray(table.methods)) problems.push('methods must be a list');
  if (problems.length > 0 && (!Array.isArray(table.fairyCodes) || !Array.isArray(table.methods))) return problems;

  // A requirement of an owner: well formed, and every quest it asks for a saved quest.
  const reqProblems = (req, say) => {
    const problem = transportReqProblem(req, true);
    if (problem !== null) return say(problem);
    for (const leaf of leavesOf(req)) {
      if (leaf.t === 'quest' && !quests.has(leaf.quest)) say(`the quest "${leaf.quest}" is not in the quest list`);
    }
  };
  const evidenceShape = (owner, say) => {
    if (!Array.isArray(owner.evidence) || !owner.evidence.every((entry) => isObject(entry) && isText(entry.page) && isText(entry.quote))) say('evidence must be a list of { page, quote }');
    if (!isSource(owner.source)) say(NO_SOURCE);
    if (typeof owner.validated !== 'boolean') say('validated must be true or false');
  };

  const ids = new Set();
  const links = new Map();
  for (const [at, method] of table.methods.entries()) {
    if (!isObject(method)) {
      problems.push(`method ${at + 1}: is not an object`);
      continue;
    }
    const label = isText(method.id) ? method.id : `method ${at + 1}`;
    const say = (problem) => problems.push(`${label}: ${problem}`);
    const idOk = isText(method.id) && METHOD_ID.test(method.id) && method.id === method.id.trim();
    if (!idOk) say('the id is the kind, a colon and lower-case words');
    else if (ids.has(method.id)) say('the id stands twice');
    ids.add(method.id);
    if (!TRANSPORT_KINDS.includes(method.kind)) say(`"${method.kind}" is no kind of method`);
    else if (idOk && !method.id.startsWith(`${method.kind}:`)) say(`the id does not begin with its kind, ${method.kind}`);
    if (!isText(method.name)) say('the name is not words');
    if (!isTextList(method.links)) {
      say('links must be a list of link targets');
    } else {
      for (const target of method.links) {
        const key = transportLinkKey(target);
        if (links.has(key)) say(`the link "${target}" is a link of ${links.get(key)} as well`);
        else links.set(key, label);
      }
    }
    if (method.kind === 'spell' ? !SPELLBOOKS.includes(method.spellbook) : method.spellbook !== null) {
      say(method.kind === 'spell' ? `a spell names its spellbook: ${oneOf(SPELLBOOKS, 'or')}` : 'only a spell has a spellbook');
    }
    reqProblems(method.req, say);
    if (method.uncharged !== null && !(Array.isArray(method.uncharged) && method.uncharged.length > 0 && method.uncharged.every(isEntry))) {
      say('uncharged must be null or a list of entries ({ item, except? })');
    }
    if (typeof method.sharedBase !== 'boolean') say('sharedBase must be true or false');
    if (typeof method.perPlace !== 'boolean') say('perPlace must be true or false');
    else if (method.perPlace && !PER_PLACE_IDS.includes(method.id)) say('only poh:portal and poh:house are kept per place');
    evidenceShape(method, say);

    const destinations = method.destinations;
    if (destinations !== null && !(Array.isArray(destinations) && destinations.length > 0)) say('destinations must be null or a list');
    else if (destinations !== null && NO_DESTINATIONS.includes(method.kind)) say(`a ${method.kind === 'poh' ? 'house row' : 'spell'} has no destinations`);
    if (method.sharedBase === true && !Array.isArray(destinations)) say('sharedBase is true only for a row with destinations');
    const names = new Set();
    for (const destination of Array.isArray(destinations) ? destinations : []) {
      const where = `${label}, destination ${isObject(destination) && isText(destination.name) ? destination.name : '?'}`;
      const tell = (problem) => problems.push(`${where}: ${problem}`);
      if (!isObject(destination) || !isText(destination.name)) {
        tell('a destination is { name, words, req, validated, evidence, source }');
        continue;
      }
      if (names.has(destination.name)) tell('the destination stands twice');
      names.add(destination.name);
      if (!Array.isArray(destination.words) || destination.words.length === 0 || !destination.words.every(isLowerWord)) tell('words must be a list of lower-case words');
      if (destination.req !== null) reqProblems(destination.req, tell);
      evidenceShape(destination, tell);
    }

    if (pages instanceof Map) {
      const bucketRow = method.kind === 'spell' && spells instanceof Map && isText(method.name) ? spells.get(method.name.toLowerCase()) : undefined;
      const fromBucket = (leaf) => isObject(bucketRow) && bucketRow.spellbook === method.spellbook
        && leaf.t === 'skill' && leaf.skill === 'magic' && leaf.level === bucketRow.level;
      const exempt = (leaf) => (method.kind === 'item' && leaf.t === 'item') || fromBucket(leaf);
      const itemOnly = method.kind === 'item' && leavesOf(method.req).length > 0 && leavesOf(method.req).every((leaf) => leaf.t === 'item');
      for (const problem of transportEvidenceProblems(method, pages, exempt, itemOnly)) say(problem);
      for (const destination of Array.isArray(destinations) ? destinations.filter(isObject) : []) {
        for (const problem of transportEvidenceProblems(destination, pages, () => false)) problems.push(`${label}, destination ${destination.name}: ${problem}`);
      }
    }
  }

  const codes = new Set();
  for (const entry of table.fairyCodes) {
    const label = `fairy code ${isObject(entry) ? entry.code : '?'}`;
    const say = (problem) => problems.push(`${label}: ${problem}`);
    if (!isObject(entry) || typeof entry.code !== 'string' || !FAIRY_CODE.test(entry.code)) {
      say('the code is three capitals');
      continue;
    }
    if (codes.has(entry.code)) say('the code stands twice');
    codes.add(entry.code);
    if (entry.req !== null) reqProblems(entry.req, say);
    evidenceShape(entry, say);
    if (pages instanceof Map) for (const problem of transportEvidenceProblems(entry, pages, () => false)) say(problem);
  }

  // The bullets that are no way of their page (Getting there, review of 2026-10-15, finding 2).
  // validate-transports holds each against the saved section of its page.
  if (table.notWays !== undefined) {
    if (!Array.isArray(table.notWays)) problems.push('notWays must be a list');
    else {
      table.notWays.forEach((entry, at) => {
        if (!isObject(entry) || !isText(entry.page) || !isText(entry.starts) || !isText(entry.why)) problems.push(`notWays ${at + 1}: must be { page, starts, why }, each words`);
      });
    }
  }
  return problems;
}

// --- milestones.json --------------------------------------------------------------------------

// The kinds and the tags of a milestone (stage 3b part 1 plan 5.5), and the id of the mark "I have
// this" of one (D10): 'progress:milestone:' and the row's id.
export const MILESTONE_KINDS = Object.freeze(['prayer', 'cape', 'equipment', 'slayer', 'spell', 'transport', 'access', 'other']);
export const MILESTONE_TAGS = Object.freeze(['melee', 'ranged', 'magic', 'prayer', 'slayer', 'transport', 'money', 'qol']);
const MILESTONE_MARK = 'progress:milestone:';
const MILESTONE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MILESTONE_FIELDS = ['id', 'name', 'page', 'kind', 'requires', 'have', 'weight', 'tags', 'evidence', 'validated', 'source'];
// The two fields of a row no quote backs: GearScape's judgement, provenance ESTIMATE. The table
// names them in its field `estimate`.
const MILESTONE_ESTIMATES = ['weight', 'tags'];
const WIKI_ADDRESS = 'https://oldschool.runescape.wiki/w/';

// The address of a wiki page as the app builds it (wikiUrl of travel.js): '_' for a space, each
// part between slashes encoded.
const pageAddress = (page) => WIKI_ADDRESS + page.trim().replaceAll(' ', '_').split('/').map(encodeURIComponent).join('/');

// Why a requirement of a milestone is not well formed, or null. keys: the boss keys a kill may
// name, or null when the boss table is not given. ids: the ids of the table's rows, whose marks an
// unlock may be. An item names its items and carries no ids: the catalogue gives them (plan 5.4).
function milestoneReqProblem(req, keys, ids) {
  if (!isObject(req)) return 'a requirement is an object';
  switch (req.t) {
    case 'item':
      return isTextList(req.names) && req.anyOf === undefined ? null : 'an item of a milestone names its items (names) and no ids, which the catalogue gives';
    case 'slayerUnlock':
      return isText(req.key) && isText(req.text) ? null : "a Slayer unlock names the exporter's key and its words (text)";
    case 'unlock':
      if (!isText(req.id) || !isText(req.text) || !isText(req.quoted)) return 'an unlock names its mark (id), its words (text) and the words of its evidence (quoted)';
      return req.id.startsWith(MILESTONE_MARK) && ids.has(req.id.slice(MILESTONE_MARK.length)) ? null : `the unlock "${req.id}" is no mark of a milestone of the table (${MILESTONE_MARK}<id>)`;
    case 'kc':
      return keys === null && isText(req.boss) && isWhole(req.n, 1) ? null : reqProblem(req, keys ?? new Set());
    case 'all':
    case 'any':
      if (!Array.isArray(req.of) || req.of.length === 0) return `the requirement ${req.t} needs a list of requirements`;
      return req.of.map((part) => milestoneReqProblem(part, keys, ids)).find(Boolean) ?? null;
    default:
      return reqProblem(req, new Set());
  }
}

// The words that name a leaf in a quote: a list of ways, each a list of words that must all stand
// in one quote (without regard to case and white space), with what a problem calls the leaf. A
// quest by its name, a skill by its name and level (a Magic level also as "a level N … spell", as
// the wiki writes a spell's level), a combat level and quest points by their words and number, a
// diary by its area and tier, a Combat Achievement tier by its name, a kill by a name of its boss
// in boss-keys.json, an item by one of its names, coins by the amount, a mark by its quoted words,
// a Slayer unlock and a manual line by their words.
function milestoneNamings(leaf, bossRows) {
  const named = (ways, said) => ({ ways, said });
  switch (leaf.t) {
    case 'quest':
      return named([[leaf.quest]], `the quest "${leaf.quest}"`);
    case 'skill': {
      const ways = [[leaf.skill, String(leaf.level)]];
      if (leaf.skill === 'magic') ways.push([`level ${leaf.level}`, 'spell']);
      return named(ways, `${leaf.skill} ${leaf.level}`);
    }
    case 'skillSum':
      return named([[...leaf.skills, 'combined', String(leaf.level)]], `${leaf.skills.join(' and ')} ${leaf.level} combined`);
    case 'combat':
      return named([['combat', String(leaf.level)]], `combat level ${leaf.level}`);
    case 'qp':
      return named([['quest point', String(leaf.points)]], `${leaf.points} quest points`);
    case 'allQuests':
      return named([['all quests']], 'all quests');
    case 'anySkill':
      return named([['any skill', String(leaf.level)]], `level ${leaf.level} in any skill`);
    case 'diary':
      return named([[leaf.area, leaf.tier]], `the ${leaf.tier} ${leaf.area} Diary`);
    case 'ca':
      return named([[leaf.tier, 'Combat Achievements']], `the ${leaf.tier} Combat Achievements`);
    case 'kc': {
      const row = bossRows.find((each) => each.key === leaf.boss);
      const names = row ? [...new Set([row.name, row.wikiPage, ...listOfReq(row.bossPageNames)].filter(isText))] : [];
      return named(names.map((name) => [name]), `${leaf.n} kill${leaf.n === 1 ? '' : 's'} of ${leaf.boss}`);
    }
    case 'item':
      return named(leaf.names.map((name) => [name]), `the item "${leaf.names[0]}"`);
    case 'gp':
      return named([[leaf.amount.toLocaleString('en-US')], [String(leaf.amount)]], `${leaf.amount.toLocaleString('en-US')} coins`);
    case 'unlock':
      return named([[leaf.quoted]], `${leaf.id} ("${leaf.quoted}")`);
    case 'slayerUnlock':
      return named([[leaf.text]], `the Slayer unlock ${leaf.key} ("${leaf.text}")`);
    case 'manual':
      return named([[leaf.text]], `"${leaf.text}"`);
    default:
      return named([[JSON.stringify(leaf)]], JSON.stringify(leaf));
  }
}

// table: milestones.json { generatedAt, rows } (plan 5.5). What it is held to, each null or left
// out to hold nothing to it:
//   questNames: the quests a quest leaf may name (the game's names of the quest bucket's pages and
//     of the quest list's rows);
//   index: the wiki item index, whose items an item leaf names (idsOfName, else idsOfPage, as the
//     catalogue resolves them); held only where complete says the index is whole, since the
//     fixture slices hold a few items;
//   pages: Map<title, wikitext> of the saved pages a quote may stand on: then every quote must be
//     on the plain text of its page, the row's own page must be saved, every leaf of requires and
//     have must be named in a quote (milestoneNamings), and validated must say whether all of that
//     holds;
//   slayerUnlockNames: the names under which the Account Data Exporter writes its Slayer unlocks;
//   bossKeys: boss-keys.json, whose keys a kill names and whose names name it in a quote.
// → the problems, each naming its row by id ('row "piety": …').
export function validateMilestones(table, { questNames = null, index = null, pages = null, slayerUnlockNames = null, bossKeys = null, complete = false } = {}) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!(Array.isArray(table.estimate) && table.estimate.length === MILESTONE_ESTIMATES.length && MILESTONE_ESTIMATES.every((field, i) => table.estimate[i] === field))) {
    problems.push(`estimate must name ${MILESTONE_ESTIMATES.join(' and ')}, the two judgements of the table (provenance ESTIMATE)`);
  }
  if (!Array.isArray(table.rows)) return [...problems, 'rows must be a list'];

  const quests = Array.isArray(questNames) ? new Set(questNames.filter(isText)) : null;
  const unlockNames = Array.isArray(slayerUnlockNames) ? new Set(slayerUnlockNames.filter(isText)) : null;
  const bossRows = isObject(bossKeys) && Array.isArray(bossKeys.rows) ? bossKeys.rows.filter((row) => isObject(row) && isText(row.key)) : null;
  const keys = bossRows === null ? null : new Set(bossRows.map((row) => row.key));
  const ids = new Set(table.rows.filter((row) => isObject(row) && isText(row.id)).map((row) => row.id));
  const seen = new Set();

  table.rows.forEach((row, at) => {
    if (!isObject(row)) {
      problems.push(`row ${at + 1}: is not an object`);
      return;
    }
    const say = (problem) => problems.push(`${isText(row.id) ? `row "${row.id}"` : `row ${at + 1}`}: ${problem}`);
    if (!isText(row.id) || !MILESTONE_ID.test(row.id)) {
      say('the id is lower-case words joined by hyphens');
    } else if (seen.has(row.id)) {
      say('the id stands twice');
      return;
    }
    seen.add(row.id);
    const extra = Object.keys(row).filter((field) => !MILESTONE_FIELDS.includes(field));
    if (extra.length > 0) say(`${extra.join(', ')} is no field of a milestone`);
    if (!isText(row.name) || !isText(row.page)) say('the name and the page are words');
    if (!MILESTONE_KINDS.includes(row.kind)) say(`"${row.kind}" is no kind of milestone (${MILESTONE_KINDS.join(', ')})`);

    const requiresProblem = milestoneReqProblem(row.requires, keys, ids);
    if (requiresProblem !== null) say(`requires: ${requiresProblem}`);
    const haveProblem = row.have === null ? null : milestoneReqProblem(row.have, keys, ids);
    if (haveProblem !== null) say(`have: ${haveProblem}`);
    if (!isWhole(row.weight, 1, 5)) say('the weight is a whole number of 1 to 5');
    if (!Array.isArray(row.tags)) {
      say('tags must be a list of tags');
    } else {
      for (const tag of row.tags.filter((each) => !MILESTONE_TAGS.includes(each))) say(`"${tag}" is no tag of a milestone (${MILESTONE_TAGS.join(', ')})`);
      for (const tag of new Set(row.tags.filter((each, i) => row.tags.indexOf(each) !== i))) say(`the tag "${tag}" stands twice`);
    }
    const evidenceSound = Array.isArray(row.evidence) && row.evidence.every((entry) => isObject(entry) && isText(entry.page) && isText(entry.quote));
    if (!evidenceSound) say('evidence must be a list of { page, quote }');
    if (typeof row.validated !== 'boolean') say('validated must be true or false');
    if (isText(row.page) && row.source !== pageAddress(row.page)) say(`the source is not the address of its page, ${pageAddress(row.page)}`);
    if (requiresProblem !== null || haveProblem !== null) return;

    // What the leaves name: quests of the bucket or the list, Slayer unlocks of the exporter and,
    // where the index is whole, items of the index.
    const leaves = [...leavesOf(row.requires), ...(row.have === null ? [] : leavesOf(row.have))];
    for (const leaf of leaves) {
      if (leaf.t === 'quest' && quests !== null && !quests.has(leaf.quest)) say(`the quest "${leaf.quest}" is no quest of the quest bucket or the quest list`);
      if (leaf.t === 'slayerUnlock' && unlockNames !== null && !unlockNames.has(leaf.key)) say(`the Slayer unlock "${leaf.key}" is no unlock the Account Data Exporter writes`);
      if (leaf.t !== 'item' || !complete || index === null) continue;
      for (const name of leaf.names) {
        if (index.idsOfName(name).length === 0 && index.idsOfPage(name).length === 0) say(`no item of the item index is called "${name}"`);
      }
    }

    // The evidence, on the saved pages.
    if (!(pages instanceof Map) || !evidenceSound) return;
    if (isText(row.page) && typeof pages.get(row.page) !== 'string') say(`its page "${row.page}" is not saved`);
    const found = [];
    for (const { page, quote } of row.evidence) {
      if (typeof pages.get(page) !== 'string') found.push(`the page "${page}" is not saved`);
      else if (!quoteKey(plainText(pages.get(page))).includes(quoteKey(quote))) found.push(`the page "${page}" does not hold the quote given for it`);
    }
    const quoteKeys = row.evidence.map((entry) => quoteKey(entry.quote));
    for (const leaf of leaves) {
      const { ways, said } = milestoneNamings(leaf, bossRows ?? []);
      const isNamed = ways.some((words) => quoteKeys.some((key) => words.every((word) => key.includes(quoteKey(word)))));
      if (!isNamed) found.push(`no quote names ${said}`);
    }
    if (row.validated === true) {
      found.forEach(say);
      if (row.evidence.length === 0) say('validated: true needs a quote of a saved page');
    } else if (row.validated === false && found.length === 0 && row.evidence.length > 0) {
      say('every quote holds and names every leaf, so the row must say validated: true');
    }
  });
  return problems;
}

// --- skilling.json ----------------------------------------------------------------------------

// The seventeen skills that are trained outside combat, in the order of the table (stage 3b part 2
// plan, 3.4): every skill of the game but the six of fighting and Slayer.
export const SKILLING_SKILLS = Object.freeze([
  'agility', 'construction', 'cooking', 'crafting', 'farming', 'firemaking', 'fishing', 'fletching', 'herblore', 'hunter', 'mining', 'prayer', 'runecraft', 'sailing',
  'smithing', 'thieving', 'woodcutting',
]);
const SKILLING_PLACES = 19;
const SKILLING_PLACE_ID = /^skilling:([a-z0-9]+(?:-[a-z0-9]+)*)$/;
const SKILLING_OUTFIT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// The tools of a skill, each with the page whose tables list it; a harpoon has no such table, so
// its figures are held to the quotes of its row.
const TOOL_PAGES = { pickaxe: 'Pickaxe', axe: 'Axe', harpoon: null };
const HAND_TOOLS = ['hammer', 'saw', 'knife', 'chisel', 'secateurs'];
const TOOL_SLOT = 'weapon';
// The speed of the plain tool where a speed is a share of it: the Bronze axe, the Harpoon.
const PLAIN_SPEED = 100;
const SKILLING_SCOPES = ['everywhere', 'general'];
const SKILLING_GEAR = ['skill', 'combat'];
// What no quote of the table backs: GearScape's judgement, provenance ESTIMATE.
const SKILLING_ESTIMATES = ['moves', 'product', 'scope', 'order'];
// What no sentence of the table says: no damage is worked out, the best is the best of what was
// found, and a bank that was synced is not everything a player has.
const SKILLING_UNSAID = /strongest|damage|\byou (?:do not |don't )?own\b/gi;
const SKILLING_FIELDS = {
  tool: ['label', 'skill', 'speed', 'evidence', 'rows'],
  'tool row': ['name', 'level', 'attack', 'speed', 'speedOf', 'needs', 'wield', 'item', 'looks', 'felling', 'evidence'],
  'hand tool': ['name', 'looks', 'with', 'standsIn', 'hasStandIn', 'says', 'saysFor', 'evidence'],
  outfit: ['label', 'skill', 'page', 'pieces', 'says', 'scope', 'requires', 'requiresOf', 'evidence'],
  skill: ['skill', 'tool', 'outfits', 'items', 'pack', 'moves', 'product', 'bosses'],
  'worn item': ['slot', 'names', 'says', 'scope', 'requires', 'notAt', 'evidence'],
  job: ['job', 'says', 'evidence'],
  'packed item': ['names', 'says', 'requires', 'with', 'onlyWith', 'notWith', 'count', 'evidence'],
  boss: ['key', 'adds', 'warm', 'evidence'],
  'warm rule': ['group', 'also', 'count', 'prefer', 'first', 'evidence'],
  place: ['id', 'label', 'page', 'skills', 'gear', 'requires', 'wilderness', 'evidence', 'pack', 'adds', 'wears', 'goods'],
  goods: ['noun', 'page', 'column', 'items'],
  light: ['pieces', 'evidence'],
  swap: ['name', 'offHand', 'evidence'],
};
// What a packed item says of the others of its list: those it needs, one of those it is for, and those
// that make it needless.
const SKILLING_BESIDE = ['with', 'onlyWith', 'notWith'];
// The number of an item that fills the slots nothing else takes.
const FILLS_FREE = 'free';
// What a place whose gear is for a fight is dressed for, and the words a quote of it says so with.
const SKILLING_WEARS = { prayer: 'prayer bonus', defence: 'magic defence', ranged: 'ranged' };

// The number a cell of a wiki table holds, without its footnotes, or null when it holds none.
function cellNumber(cell) {
  if (typeof cell !== 'string') return null;
  const text = plainText(cell.slice(1)).trim();
  return /^\d+(?:\.\d+)?$/.test(text) ? Number(text) : null;
}

// The rows of the tables of the pages "Axe" and "Pickaxe" that list tools: those whose header has a
// skill column and an Attack column, each a template {{SCP|<Skill>}}. The figures stand in cells of
// their own line, under the header cells in their order; an empty line inside a row says nothing.
// → [{ name, level, attack, ticks }] in page order, null for a figure the cell does not hold.
export function toolRows(wikitext) {
  if (typeof wikitext !== 'string') return [];
  return [...wikitext.matchAll(/^\{\|[\s\S]*?^\|\}/gm)].flatMap(([table]) => {
    const [head, ...blocks] = table.split(/^\|-.*$/m);
    const columns = head.split('\n').filter((line) => line.startsWith('!'));
    const attackAt = columns.findIndex((cell) => /\{\{\s*SCP\s*\|\s*Attack\s*[|}]/i.test(cell));
    const levelAt = columns.findIndex((cell, at) => at !== attackAt && /\{\{\s*SCP\s*\|/i.test(cell));
    const ticksAt = columns.findIndex((cell) => /ticks between rolls/i.test(cell));
    if (attackAt === -1 || levelAt === -1) return [];
    return blocks.flatMap((block) => {
      const cells = block.split('\n').filter((line) => line.startsWith('|') && !line.startsWith('|}'));
      const name = /\{\{\s*plinkt\s*\|([^|}]+)/i.exec(cells[0] ?? '')?.[1]?.trim();
      return name ? [{ name, level: cellNumber(cells[levelAt]), attack: cellNumber(cells[attackAt]), ticks: ticksAt === -1 ? null : cellNumber(cells[ticksAt]) }] : [];
    });
  });
}

// The table "Relative Axe Log Cutting Chance Comparison" of the page "Axe": the share of the Bronze
// axe's chance each axe has. → Map<name in lower case, percent>, the Bronze axe at 100; empty when
// the page has no such table.
export function axeSpeeds(wikitext) {
  const table = typeof wikitext === 'string' ? /^\|\+ Relative Axe Log Cutting Chance Comparison[\s\S]*?^\|\}/m.exec(wikitext)?.[0] : undefined;
  if (table === undefined) return new Map();
  const [head, bronze = ''] = table.split(/^\|-.*$/m);
  const names = head.split('\n').filter((line) => line.startsWith('!')).map((line) => line.slice(1).trim().toLowerCase()).filter(Boolean);
  const shares = bronze.split('\n').filter((line) => line.startsWith('|')).slice(1).map((line) => /([\d.]+)%/.exec(line)?.[1]);
  return new Map(names.flatMap((name, at) => {
    if (at === 0) return [[name, PLAIN_SPEED]];
    return shares[at] === undefined ? [] : [[name, Number(shares[at])]];
  }));
}

// The rows of the table of a page that has a column of this name, "XP/h (Chaos)", each with the figure in
// that column. The first cell of a row names the item, the others stand behind one another on its lines.
// → [{ name, figure }] in page order, without the rows that hold no figure there.
export function goodsRows(wikitext, column) {
  if (typeof wikitext !== 'string' || typeof column !== 'string') return [];
  return [...wikitext.matchAll(/^\{\|[\s\S]*?^\|\}/gm)].flatMap(([table]) => {
    const [head, ...rows] = table.split(/^\|-.*$/m);
    const at = head.split('\n').filter((line) => line.startsWith('!')).findIndex((line) => line.slice(1).split('|').at(-1).trim() === column);
    if (at < 1) return [];
    return rows.flatMap((row) => {
      const name = /\{\{\s*plinkt\s*\|([^|}]+)/i.exec(row)?.[1]?.trim();
      const cells = row.split('\n').filter((line) => line.startsWith('|') && !/\{\{\s*plinkt/i.test(line)).flatMap((line) => line.slice(1).split('||'));
      const figure = Number((cells[at - 1] ?? '').trim().replaceAll(',', '') || NaN);
      return name && Number.isFinite(figure) ? [{ name, figure }] : [];
    });
  });
}

// Whether one quote holds every one of `words`, for one of `ways` (lists of words). A word that is a
// number must be a figure of the quote: "5" does not stand in "level 35".
function namedInOne(quotes, ways) {
  return ways.some((words) => quotes.some((quote) => {
    const key = quoteKey(quote);
    const figures = figuresOf(quote).map((figure) => figure.replace('%', ''));
    return words.every((word) => (/^\d+$/.test(word) ? figures.includes(word) : key.includes(quoteKey(word))));
  }));
}

// table: skilling.json { generatedAt, about, estimate, tools, handTools, swaps, outfits, light, skills, places }
// (stage 3b part 2 plan, 3.4). What it is held to, each null or left out to hold nothing to it:
//   equipment: the equipment rows, in whose slot what is worn must be;
//   index: the wiki item index, whose items the other names must be; held only where complete says
//     the index is whole, or holds the items of the table;
//   questNames: the quests a requirement may name (milestoneQuestsOf);
//   bossKeys: boss-keys.json, whose keys a skill's bosses and the notAt of an item name;
//   pages: Map<title, wikitext> of the saved pages: then every quote must stand in its page, as the
//     page's plain text or as its wikitext (a level column is a template, which the plain text
//     drops), the rows of the axes and the pickaxes must be those of the tables of their pages, and
//     every page the table names must be saved;
//   gearPages: the titles of the pages with a gear table: a place's page must be one.
// Without any of them the shape is held, and what the table says is held to its own quotes: every
// figure of a sentence, every leaf of a requirement, every level of a tool and of the Wilderness.
// → the problems, each naming its entry ('axe "Rune axe": …', 'skill "mining": …').
export function validateSkilling(table, { equipment = null, index = null, questNames = null, bossKeys = null, pages = null, gearPages = null, complete = false } = {}) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!(Array.isArray(table.estimate) && table.estimate.join() === SKILLING_ESTIMATES.join())) {
    problems.push(`estimate must name ${SKILLING_ESTIMATES.slice(0, -1).join(', ')} and ${SKILLING_ESTIMATES.at(-1)}, the judgements of the table (provenance ESTIMATE)`);
  }

  const gear = Array.isArray(equipment) ? rowsByName(equipment) : null;
  const quests = Array.isArray(questNames) ? new Set(questNames.filter(isText)) : null;
  const bosses = isObject(bossKeys) && Array.isArray(bossKeys.rows) ? new Set(bossKeys.rows.map((row) => row?.key)) : null;
  const texts = new Map();
  const holds = (page, quote) => {
    if (!texts.has(page)) texts.set(page, [quoteKey(plainText(pages.get(page))), quoteKey(pages.get(page))]);
    return texts.get(page).some((text) => text.includes(quoteKey(quote)));
  };

  // The checks that entries of every kind share. Each gives its problems as a list.
  const strayFields = (entry, kind) => {
    const stray = Object.keys(entry).filter((field) => !SKILLING_FIELDS[kind].includes(field));
    return stray.length > 0 ? [`${stray.join(', ')} is no field of a ${kind}`] : [];
  };
  const isEvidence = (evidence) => Array.isArray(evidence) && evidence.length > 0 && evidence.every((each) => isObject(each) && isText(each.page) && isText(each.quote));
  const quotesOf = (entry) => (isEvidence(entry.evidence) ? entry.evidence.map((each) => each.quote) : []);
  const evidenceOf = (entry) => {
    if (!isEvidence(entry.evidence)) return ['evidence must be a list of { page, quote } with at least one'];
    if (!(pages instanceof Map)) return [];
    return entry.evidence.flatMap(({ page, quote }) => {
      if (typeof pages.get(page) !== 'string') return [`the page "${page}" is not saved`];
      return holds(page, quote) ? [] : [`the page "${page}" does not hold the quote given for it`];
    });
  };
  const saysOf = (entry) => {
    if (!isSentence(entry.says)) return ['says must be words that end with a full stop'];
    const known = quotesOf(entry).flatMap(figuresOf);
    const bare = known.map((figure) => figure.replace('%', ''));
    const figures = figuresOf(entry.says).filter((figure) => !(figure.endsWith('%') ? known : bare).includes(figure));
    return [
      ...(entry.says.match(SKILLING_UNSAID) ?? []).map((words) => `says must not speak of "${words}"`),
      ...figures.map((figure) => `the figure ${figure} stands in no quote`),
    ];
  };
  const requirementOf = (req, field, quotes) => {
    if (req === null || req === undefined) return [];
    const problem = reqProblem(req, new Set());
    if (problem !== null) return [`${field}: ${problem}`];
    return leavesOf(req).flatMap((leaf) => {
      const { ways, said } = milestoneNamings(leaf, []);
      return [
        ...(quotes.length === 0 || namedInOne(quotes, ways) ? [] : [`${field}: no quote names ${said}`]),
        ...(leaf.t === 'quest' && quests !== null && !quests.has(leaf.quest) ? [`${field}: the quest "${leaf.quest}" is no quest of the quest bucket or the quest list`] : []),
      ];
    });
  };
  const wornIn = (names, slot) => (gear === null ? [] : names.map((name) => wornProblem(gear, name, slot)).filter(Boolean));
  const unknownItems = (names) => (complete && index !== null
    ? names.filter((name) => index.idsOfName(name).length === 0 && index.idsOfPage(name).length === 0).map((name) => `no item of the item index is called "${name}"`)
    : []);
  const pageSaved = (page) => (pages instanceof Map && isText(page) && typeof pages.get(page) !== 'string' ? [`its page "${page}" is not saved`] : []);
  const objectsOf = (list) => (Array.isArray(list) ? list.filter(isObject) : []);
  // How many of a packed item the setup brings: as many as fit, or a number by the level of the skill.
  const countOf = ({ names, count, ...entry }) => {
    if (count === undefined || count === FILLS_FREE) return [];
    const steps = Array.isArray(count) && count.length > 0 && count.every((step) => Array.isArray(step) && step.length === 2 && isWhole(step[0], 1, 99) && isWhole(step[1], 1, 28)) ? count : null;
    if (steps === null || steps[0][0] !== 1 || steps.some(([level], i) => i > 0 && level <= steps[i - 1][0])) return [`"${names[0]}": count is "${FILLS_FREE}" or a list of [level, number], the levels rising from 1`];
    const quotes = quotesOf(entry);
    return steps.filter((step) => quotes.length > 0 && !namedInOne(quotes, [step.map(String)])).map(([level, number]) => `"${names[0]}": no quote gives ${number} from level ${level}`);
  };
  // The goods of a place: the items of a column of a table of the wiki, the highest figure first.
  const goodsProblems = (goods) => {
    if (!isObject(goods) || ![goods.noun, goods.page, goods.column].every(isText) || !isTextList(goods.items) || goods.items.length < 2 || new Set(goods.items).size !== goods.items.length) {
      return ['goods must be { noun, page, column, items } with two items or more, each once'];
    }
    const found = [...strayFields(goods, 'goods'), ...unknownItems(goods.items), ...pageSaved(goods.page)];
    if (!(pages instanceof Map) || typeof pages.get(goods.page) !== 'string') return found;
    const rows = goodsRows(pages.get(goods.page), goods.column);
    if (rows.length === 0) return [...found, `goods: the page "${goods.page}" has no table with the column "${goods.column}"`];
    const figureOf = new Map(rows.map(({ name, figure }) => [name, figure]));
    const off = goods.items.filter((name) => !figureOf.has(name));
    const left = rows.map(({ name }) => name).filter((name) => !goods.items.includes(name));
    const turned = goods.items.find((name, i) => i > 0 && figureOf.get(name) > figureOf.get(goods.items[i - 1]));
    return [
      ...found,
      ...(off.length > 0 ? [`goods: the table of the page does not list ${off.join(', ')}`] : []),
      ...(left.length > 0 ? [`goods: the table of the page lists ${left.join(', ')} as well`] : []),
      ...(turned === undefined ? [] : [`goods: ${turned} stands below an item with a lower figure`]),
    ];
  };

  // The tools of mining, woodcutting and fishing.
  const tools = isObject(table.tools) ? table.tools : {};
  if (Object.keys(tools).join() !== Object.keys(TOOL_PAGES).join()) problems.push(`tools must name ${Object.keys(TOOL_PAGES).join(', ')}`);
  for (const [kind, page] of Object.entries(TOOL_PAGES)) {
    const tool = tools[kind];
    if (!isObject(tool)) continue;
    const rows = objectsOf(tool.rows);
    const sayTool = (problem) => problems.push(`${kind}: ${problem}`);
    strayFields(tool, 'tool').forEach(sayTool);
    if (!isText(tool.label) || !SKILLING_SKILLS.includes(tool.skill)) sayTool('the label is a word and the skill one of the table');
    if (!(isObject(tool.speed) && isText(tool.speed.unit) && typeof tool.speed.lowerIsBetter === 'boolean')) sayTool('the speed says its unit and whether lower is better');
    if (rows.length === 0 || rows.length !== tool.rows.length) sayTool('rows must be a list of tools');
    evidenceOf(tool).forEach(sayTool);

    const text = page === null || !(pages instanceof Map) ? null : pages.get(page) ?? null;
    const listed = text === null ? null : toolRows(text);
    const shares = text === null ? null : axeSpeeds(text);
    const rowNamed = (name) => rows.find((row) => row.name === name);
    for (const { name } of listed ?? []) if (!rowNamed(name)) sayTool(`the page "${page}" lists "${name}", which the table lacks`);

    const seen = new Set();
    for (const row of rows) {
      const say = (problem) => problems.push(`${kind} "${row.name}": ${problem}`);
      if (seen.has(row.name)) {
        say('stands twice');
        continue;
      }
      seen.add(row.name);
      strayFields(row, 'tool row').forEach(say);
      evidenceOf(row).forEach(say);
      const shapes = [
        ...(isText(row.name) ? [] : ['the name is words']),
        ...(row.level === null || isWhole(row.level, 1, 99) ? [] : ['the level is null or a whole number of 1 to 99']),
        ...(row.attack === null || isWhole(row.attack, 1, 99) ? [] : ['the Attack level is null or a whole number of 1 to 99']),
        ...(row.speed === null || (typeof row.speed === 'number' && row.speed > 0) ? [] : ['the speed is null or a number above 0']),
        ...(row.felling === undefined || row.felling === true ? [] : ['felling is true or left out']),
        ...(row.looks === undefined || isTextList(row.looks) ? [] : ['looks must be a list of equipment names']),
        ...(row.item === undefined || (isObject(row.item) && isText(row.item.name) && isText(row.item.version)) ? [] : ['item names an equipment row and its version']),
      ];
      shapes.forEach(say);
      if (shapes.length > 0) continue;

      // The item: worn as a weapon, and a Harpoon, which is no equipment, an item of the index.
      const looks = row.looks ?? [];
      if (row.item !== undefined) {
        if (gear !== null && !(gear.get(row.item.name) ?? []).some((each) => each.version === row.item.version)) say(`no equipment row is "${row.item.name}" in the version "${row.item.version}"`);
      } else if (gear !== null && gear.has(row.name)) {
        wornIn([row.name], TOOL_SLOT).forEach(say);
      } else if (row.attack !== null) {
        wornIn([row.name], TOOL_SLOT).forEach(say);
      } else {
        unknownItems([row.name]).forEach(say);
      }
      wornIn(looks, TOOL_SLOT).forEach(say);

      // Its levels: those of the page's table, or where no page has one those of its quotes. Level 1 asks nothing.
      const quotes = quotesOf(row);
      if (listed !== null) {
        const onPage = listed.find((each) => each.name === row.name);
        if (!onPage) {
          say(`the page "${page}" does not list it`);
          continue;
        }
        if (onPage.level !== row.level) say(`the page "${page}" gives it level ${onPage.level}, not ${row.level}`);
        if (onPage.attack !== row.attack) say(`the page "${page}" gives it Attack ${onPage.attack}, not ${row.attack}`);
      } else if (page === null && quotes.length > 0) {
        if (row.level !== null && row.level > 1 && !namedInOne(quotes, [[tool.skill, String(row.level)], [`level ${row.level}`]])) say(`no quote gives level ${row.level}`);
        if (row.attack !== null && row.attack > 1 && !namedInOne(quotes, [['attack', String(row.attack)]])) say(`no quote gives Attack ${row.attack}`);
      }
      requirementOf(row.needs, 'needs', quotes).forEach(say);
      requirementOf(row.wield, 'wield', quotes).forEach(say);

      // Its speed: what the page gives, that of the axe a felling axe is made from, that of the tool a
      // quote compares it with, or a share of the plain tool a quote names.
      if (row.speedOf !== undefined) {
        const other = rowNamed(row.speedOf);
        if (!other) {
          say(`speedOf "${row.speedOf}" is no tool of the list`);
        } else {
          if (other.speed !== row.speed) say(`speedOf "${row.speedOf}" has the speed ${other.speed}, not ${row.speed}`);
          if (quotes.length > 0 && !namedInOne(quotes, [[row.speedOf]])) say(`no quote names "${row.speedOf}", whose speed it has`);
        }
      } else if (row.felling === true) {
        const standard = rowNamed(row.name.replace(/ felling axe$/, ' axe'));
        if (!standard || standard === row) say('a felling axe needs its standard counterpart in the list');
        else if (standard.speed !== row.speed) say(`a felling axe chops as "${standard.name}" does, at ${standard.speed}, not ${row.speed}`);
      } else if (kind === 'pickaxe' && listed !== null) {
        const { ticks } = listed.find((each) => each.name === row.name);
        if (ticks !== row.speed) say(`the page "${page}" gives it ${ticks} ticks between rolls, not ${row.speed}`);
      } else if (kind === 'axe' && shares !== null) {
        const share = shares.get(row.name.toLowerCase());
        if (share === undefined && row.speed !== null) say(`the page "${page}" gives it no speed, so it needs none here or the tool it equals (speedOf)`);
        else if (share !== undefined && share !== row.speed) say(`the page "${page}" gives it ${share}% of the Bronze axe, not ${row.speed}`);
      } else if (kind === 'harpoon' && row !== rows[0] && row.speed !== null) {
        const more = row.speed - PLAIN_SPEED;
        if (!quotes.some((quote) => figuresOf(quote).includes(`${more}%`))) say(`no quote gives its speed, ${more}% more than the plain tool`);
      }
    }
  }

  // The hand tools of a job, best first. standsIn: false for one that does the job of no other of its
  // kind, hasStandIn: false for one whose job no other does.
  const handTools = isObject(table.handTools) ? table.handTools : {};
  if (Object.keys(handTools).join() !== HAND_TOOLS.join()) problems.push(`handTools must name ${HAND_TOOLS.join(', ')}`);
  for (const [job, tool] of Object.entries(handTools)) {
    const rows = objectsOf(tool?.rows);
    if (!isText(tool?.label) || rows.length === 0 || rows.length !== tool.rows.length) problems.push(`hand tool ${job}: needs a label and a list of tools`);
    for (const row of rows) {
      const say = (problem) => problems.push(`hand tool ${job} "${row.name}": ${problem}`);
      const names = [row.name, ...(row.looks ?? []), ...(row.with ?? [])];
      if (!isTextList(names)) {
        say('the name, looks and with are names of items');
        continue;
      }
      if (['standsIn', 'hasStandIn'].some((field) => row[field] !== undefined && row[field] !== false)) say('standsIn and hasStandIn are false or left out');
      [...strayFields(row, 'hand tool'), ...evidenceOf(row), ...saysOf(row), ...unknownItems(names)].forEach(say);
      for (const [skill, says] of Object.entries(row.saysFor ?? {})) {
        if (!objectsOf(table.skills).some((each) => each.skill === skill && objectsOf(each.pack).some((entry) => entry.job !== undefined))) say(`saysFor names ${skill}, which packs no hand tool`);
        saysOf({ ...row, says }).forEach((problem) => say(`saysFor ${skill}: ${problem}`));
      }
    }
  }

  // The outfits.
  const outfits = isObject(table.outfits) ? table.outfits : {};
  const skills = objectsOf(table.skills);
  if (!isObject(table.outfits)) problems.push('outfits must be a map of outfits');
  const outfitProblems = [];
  for (const [id, outfit] of Object.entries(outfits)) {
    const say = (problem) => outfitProblems.push(`outfit "${id}": ${problem}`);
    const pieces = isObject(outfit?.pieces) ? Object.entries(outfit.pieces) : [];
    if (!SKILLING_OUTFIT_ID.test(id) || !isObject(outfit) || !isText(outfit.label) || !isText(outfit.page) || pieces.length === 0 || !pieces.every(([, names]) => isTextList(names))) {
      say('an outfit has an id of lower-case words, a label, a page and pieces { slot: [names] }');
      continue;
    }
    strayFields(outfit, 'outfit').forEach(say);
    for (const [slot, names] of pieces) wornIn(names, slot).forEach(say);
    const names = pieces.flatMap(([, each]) => each);
    for (const name of new Set(names.filter((each, at) => names.indexOf(each) !== at))) say(`"${name}" is a piece twice`);
    if (!SKILLING_SCOPES.includes(outfit.scope)) say('the scope is "everywhere" or "general"');
    [...evidenceOf(outfit), ...saysOf(outfit), ...pageSaved(outfit.page), ...requirementOf(outfit.requires, 'requires', quotesOf(outfit))].forEach(say);
    for (const [name, req] of Object.entries(outfit.requiresOf ?? {})) {
      if (!names.includes(name)) say(`requiresOf names "${name}", which is no piece of it`);
      else requirementOf(req, `requiresOf "${name}"`, quotesOf(outfit)).forEach(say);
    }
    if (!skills.some((row) => row.skill === outfit.skill && Array.isArray(row.outfits) && row.outfits.includes(id))) say(`the skill ${outfit.skill} does not list it`);
  }

  // The two forms of a tool that goes from one hand to the other, and the pieces of no outfit that weigh
  // less than nothing.
  if (!Array.isArray(table.swaps) || table.swaps.length === 0) problems.push('swaps must be a list of the tools that go from one hand to the other');
  for (const swap of objectsOf(table.swaps)) {
    [...strayFields(swap, 'swap'), ...evidenceOf(swap), ...wornIn([swap.name], TOOL_SLOT), ...wornIn([swap.offHand], 'shield')].forEach((problem) => problems.push(`swap "${swap.name}": ${problem}`));
  }
  const light = isObject(table.light) && isObject(table.light.pieces) ? Object.entries(table.light.pieces) : [];
  if (light.length === 0 || !light.every(([, names]) => isTextList(names))) problems.push('light must be { pieces, evidence }: the pieces of no outfit that weigh less than nothing');
  else [...strayFields(table.light, 'light'), ...evidenceOf(table.light), ...light.flatMap(([slot, names]) => wornIn(names, slot))].forEach((problem) => problems.push(`light: ${problem}`));

  // What the entries of a skill and of a place share: what a hand tool of a job is called, and what is
  // said of an item.
  const jobsOf = (pack) => pack.filter((entry) => entry?.job !== undefined).flatMap((entry) => {
    if (!Object.hasOwn(handTools, entry.job)) return [`there is no hand tool "${entry.job}"`];
    // The hand tools say what they are for; where it is another thing there, the entry says it.
    return [...strayFields(entry, 'job'), ...(entry.says === undefined && entry.evidence === undefined ? [] : [...evidenceOf(entry), ...saysOf(entry)])];
  });
  const heldTo = (entry, kind) => [
    ...strayFields(entry, kind), ...evidenceOf(entry), ...saysOf(entry), ...requirementOf(entry.requires, 'requires', quotesOf(entry)), ...unknownItems(entry.names),
    ...(kind === 'packed item' ? countOf(entry) : []),
  ];
  // What a place or a boss packs: the `pack` of a page without an inventory, and what the inventories of
  // the page leave out (`adds`).
  const broughtOf = (entry, field) => {
    const list = entry[field];
    if (list === undefined) return [];
    if (!Array.isArray(list) || list.length === 0) return [`${field} is left out or a list with an entry`];
    return [...jobsOf(list), ...list.filter((each) => each?.job === undefined).flatMap((each) => {
      if (!isObject(each) || !isTextList(each.names)) return ['a packed item needs a list of names'];
      // What it goes with can be worn from the wiki's own list, which this table does not hold.
      return [...heldTo(each, 'packed item'), ...SKILLING_BESIDE.flatMap((beside) => unknownItems(listOfReq(each[beside])))];
    })];
  };
  // How many items of a group a boss is fought in, whatever its gear table lists first.
  const warmOf = (warm) => {
    if (warm === undefined) return [];
    if (!isObject(warm) || !isText(warm.group) || !isWhole(warm.count, 1, 11) || !isText(warm.prefer) || !isTextList(warm.also) || !isTextList(warm.first) || !warm.first.every((slot) => GROUP_SLOTS.includes(slot))) {
      return ['warm must be { group, also, count, prefer, first, evidence }: a group of items, the weapons that count as it, how many are worn, an outfit of it and the worn slots to give up first'];
    }
    const found = [...strayFields(warm, 'warm rule'), ...evidenceOf(warm)];
    if (!Object.hasOwn(outfits, warm.prefer)) found.push(`there is no outfit "${warm.prefer}"`);
    if (!namedInOne(quotesOf(warm), [[String(warm.count)]])) found.push(`no quote gives ${warm.count} items`);
    for (const name of warm.also) if (!namedInOne(quotesOf(warm), [[name]])) found.push(`no quote names ${name}`);
    return found.map((problem) => `warm: ${problem}`);
  };

  // The skills.
  const places = objectsOf(table.places);
  if (!Array.isArray(table.skills)) problems.push('skills must be a list');
  else if (table.skills.map((row) => row?.skill).join() !== SKILLING_SKILLS.join()) problems.push(`skills must be the seventeen skills, each once: ${SKILLING_SKILLS.join(', ')}`);
  for (const row of skills) {
    const say = (problem) => problems.push(`skill "${row.skill}": ${problem}`);
    strayFields(row, 'skill').forEach(say);
    if (![row.outfits, row.items, row.pack, row.bosses].every(Array.isArray)) {
      say('outfits, items, pack and bosses must be lists');
      continue;
    }
    const own = Object.keys(tools).find((kind) => tools[kind]?.skill === row.skill) ?? null;
    if (row.tool !== null && tools[row.tool]?.skill !== row.skill) say(isObject(tools[row.tool]) ? `the ${row.tool} is the tool of ${tools[row.tool].skill}` : `there is no tool "${row.tool}"`);
    else if (row.tool === null && own !== null) say(`its tool is the ${own}, not null`);
    for (const id of row.outfits) {
      if (!Object.hasOwn(outfits, id)) say(`there is no outfit "${id}"`);
      else if (outfits[id]?.skill !== row.skill) say(`the outfit "${id}" is of ${outfits[id]?.skill}`);
    }
    if (typeof row.moves !== 'boolean') say('moves must be true or false');
    if (row.product !== null && !isLowerWord(row.product)) say('the product is null or a word in lower case');

    const packed = row.pack.filter((entry) => entry?.job === undefined);
    const held = [...objectsOf(row.items), ...objectsOf(packed)].flatMap((entry) => (Array.isArray(entry.names) ? entry.names : []))
      .concat(objectsOf(tools[row.tool]?.rows).map((tool) => tool.name));
    jobsOf(row.pack).forEach(say);
    for (const [entry, kind] of [...row.items.map((each) => [each, 'worn item']), ...packed.map((each) => [each, 'packed item'])]) {
      if (!isObject(entry) || !isTextList(entry.names)) {
        say(`a ${kind} needs a list of names`);
        continue;
      }
      heldTo(entry, kind).forEach(say);
      if (kind === 'worn item') {
        wornIn(entry.names, entry.slot).forEach(say);
        if (!SKILLING_SCOPES.includes(entry.scope)) say(`"${entry.names[0]}": the scope is "everywhere" or "general"`);
      }
      for (const id of listOfReq(entry.notAt)) {
        const boss = /^boss:(.+)$/.exec(id)?.[1];
        const isThere = boss === undefined ? places.some((place) => place.id === id) : bosses === null || bosses.has(boss);
        if (!isThere) say(`notAt names "${id}", which is neither a place of the table nor a boss`);
      }
      for (const beside of SKILLING_BESIDE) {
        for (const name of listOfReq(entry[beside])) if (!held.includes(name)) say(`${beside} names "${name}", which the skill neither wears nor packs`);
      }
    }
    for (const boss of objectsOf(row.bosses)) {
      if (bosses !== null && !bosses.has(boss.key)) say(`"${boss.key}" is no key of the boss table`);
      [...strayFields(boss, 'boss'), ...evidenceOf(boss)].forEach(say);
      [...broughtOf(boss, 'adds'), ...warmOf(boss.warm)].forEach((problem) => say(`"${boss.key}": ${problem}`));
    }
  }
  problems.push(...outfitProblems);

  // The places.
  if (!Array.isArray(table.places)) problems.push('places must be a list');
  else if (table.places.length !== SKILLING_PLACES) problems.push(`places: the table has ${table.places.length} places, not ${SKILLING_PLACES}`);
  const ids = new Set();
  for (const place of places) {
    const say = (problem) => problems.push(`place "${place.id}": ${problem}`);
    const own = SKILLING_PLACE_ID.exec(place.id ?? '')?.[1];
    if (own === undefined) say('the id is "skilling:" and lower-case words joined by hyphens');
    else if (SKILLING_SKILLS.includes(own)) say('the id is that of a skill');
    if (ids.has(place.id)) {
      say('stands twice');
      continue;
    }
    ids.add(place.id);
    strayFields(place, 'place').forEach(say);
    if (!isText(place.label) || !isText(place.page)) say('the label and the page are words');
    if (!isTextList(place.skills) || !place.skills.every((key) => SKILLING_SKILLS.includes(key))) say('skills must be a list of skills of the table');
    if (!SKILLING_GEAR.includes(place.gear)) say('the gear is "skill" or "combat"');
    const quotes = quotesOf(place);
    [...evidenceOf(place), ...pageSaved(place.page), ...requirementOf(place.requires, 'requires', quotes)].forEach(say);
    if (Array.isArray(gearPages) && !gearPages.includes(place.page)) say(`the page "${place.page}" has no gear table`);
    if (!isWildernessPlace(place.wilderness)) say(WILDERNESS_SHAPE);
    else if (place.wilderness !== null && quotes.length > 0) {
      for (const level of new Set([place.wilderness.minLevel, place.wilderness.maxLevel])) {
        if (level !== null && !namedInOne(quotes, [['wilderness', String(level)]])) say(`no quote names level ${level} Wilderness`);
      }
    }
    // What the gear of a fight is worn for where a skill is trained in it, and the goods of that skill.
    if (place.gear === 'combat' && !Object.hasOwn(SKILLING_WEARS, place.wears ?? '')) say(`wears is one of ${Object.keys(SKILLING_WEARS).join(', ')}`);
    else if (place.gear === 'combat' && quotes.length > 0 && !namedInOne(quotes, [[SKILLING_WEARS[place.wears]]])) say(`no quote says that it is dressed for "${SKILLING_WEARS[place.wears]}"`);
    if (place.gear === 'skill' && (place.wears !== undefined || place.goods !== undefined)) say('wears and goods belong to a place whose gear is for a fight');
    if (place.goods !== undefined) goodsProblems(place.goods).forEach(say);
    [...broughtOf(place, 'pack'), ...broughtOf(place, 'adds')].forEach(say);
  }
  return problems;
}

// --- boss-prayers.json ------------------------------------------------------------------------

// What to pray against each boss (the prayer rulings, P2): one row per row of the boss table,
// { key, parts, note }, each part { name, pray, text, quote, source }. `pray` names the protection
// prayers of src/shared/bosses/prayers.js; `text` is a sentence of the table's own, `quote` is copied
// from the wikitext of the page `source` (a title), markup and all.
const PRAYER_ROW_FIELDS = ['key', 'parts', 'note'];
const PRAYER_PART_FIELDS = ['name', 'pray', 'text', 'quote', 'source'];
// The most parts of a row (P2: eight for raids and waves, best three or fewer for the others), the
// longest name of a part, sentence and note, and the shortest and longest quote.
const MAX_PRAYER_PARTS = 8;
const MAX_PART_NAME = 48;
const MAX_PART_TEXT = 110;
const MAX_PRAYER_NOTE = 160;
const QUOTE_LENGTHS = [20, 200];
// The level line of the infobox of a prayer's page: "|level = 43".
const PRAYER_LEVEL_LINE = /^\|\s*level\s*=\s*(\d+)\s*$/m;

// A text as a part's sentence and its quote are compared: plain text, lower case, single spaces.
const plainWords = (text) => plainText(text).toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();

// table: boss-prayers.json, { generatedAt, rows }. bossKeys: the boss table, or null: then no key is
// held to it. pages: Map<title, wikitext> of the saved pages of the prayer rulings, or null: then no
// quote is looked up. prayers: the prayers of src/shared/bosses/prayers.js ({ [id]: { page, level } }),
// or null: with pages, the level of each is held to the infobox of its page. complete: the table must
// have a row for every boss of the table (needs bossKeys). → [string]
export function validateBossPrayers(table, { bossKeys = null, pages = null, prayers = null, complete = false } = {}) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!Array.isArray(table.rows)) return [...problems, 'rows must be a list'];

  const keys = Array.isArray(bossKeys?.rows) ? bossKeys.rows.map((row) => row?.key).filter(isText) : null;
  const seen = new Set();
  table.rows.forEach((row, at) => {
    if (!isObject(row) || !isText(row.key)) {
      problems.push(`row at position ${at + 1}: needs a key`);
      return;
    }
    const say = (problem) => problems.push(`row "${row.key}": ${problem}`);
    if (seen.has(row.key)) say('stands twice');
    seen.add(row.key);
    if (keys !== null && !keys.includes(row.key)) say('is no boss of the boss table');
    const stray = Object.keys(row).filter((field) => !PRAYER_ROW_FIELDS.includes(field));
    if (stray.length > 0) say(`${stray.join(', ')} is no field of a row`);
    if (row.note !== null && (!isText(row.note) || row.note.length > MAX_PRAYER_NOTE)) say(`the note is null or words of at most ${MAX_PRAYER_NOTE} characters`);
    if (!Array.isArray(row.parts)) {
      say('parts must be a list');
      return;
    }
    if (row.parts.length > MAX_PRAYER_PARTS) say(`has ${row.parts.length} parts, more than ${MAX_PRAYER_PARTS}`);
    if (row.parts.length === 0 && !isText(row.note)) say('a row without parts says why in its note');

    row.parts.forEach((part, place) => {
      const sayPart = (problem) => say(`part ${place + 1}: ${problem}`);
      if (!isObject(part)) {
        sayPart('is not an object');
        return;
      }
      const strayPart = Object.keys(part).filter((field) => !PRAYER_PART_FIELDS.includes(field));
      if (strayPart.length > 0) sayPart(`${strayPart.join(', ')} is no field of a part`);
      if (part.name !== null && (!isText(part.name) || part.name.length > MAX_PART_NAME)) sayPart(`the name is null or words of at most ${MAX_PART_NAME} characters`);
      const { pray } = part;
      if (!Array.isArray(pray) || !pray.every((id) => PRAYER_IDS.includes(id)) || new Set(pray).size !== pray.length) {
        sayPart(`pray must be a list of ${PRAYER_IDS.join(', ')}, each once`);
      }
      if (!isText(part.text) || part.text.length > MAX_PART_TEXT) sayPart(`the text is one sentence of at most ${MAX_PART_TEXT} characters`);
      const [shortest, longest] = QUOTE_LENGTHS;
      if (!isText(part.quote) || part.quote.length < shortest || part.quote.length > longest) sayPart(`the quote is ${shortest} to ${longest} characters of the page`);
      else if (isText(part.text) && (plainWords(part.quote).includes(plainWords(part.text)) || plainWords(part.text).includes(plainWords(part.quote)))) sayPart('the text is a copy of the quote');
      if (!isText(part.source)) sayPart('the source is the title of a wiki page');
      else if (pages instanceof Map && isText(part.quote)) {
        const content = pages.get(part.source);
        if (typeof content !== 'string') sayPart(`the page "${part.source}" is not saved`);
        else if (!content.includes(part.quote)) sayPart(`the page "${part.source}" does not hold the quote`);
      }
    });
  });

  if (complete && keys !== null) {
    const without = keys.filter((key) => !seen.has(key));
    if (without.length > 0) problems.push(`${without.length} of the ${keys.length} bosses have no row: ${without.join(', ')}`);
  }
  // The levels the app gives the prayers, held to the infoboxes of their pages.
  if (pages instanceof Map && isObject(prayers)) {
    for (const [id, prayer] of Object.entries(prayers)) {
      const content = pages.get(prayer?.page);
      const level = typeof content === 'string' ? PRAYER_LEVEL_LINE.exec(content)?.[1] : undefined;
      if (typeof content !== 'string') problems.push(`prayer "${id}": the page "${prayer?.page}" is not saved`);
      else if (level === undefined) problems.push(`prayer "${id}": the page "${prayer.page}" gives no level`);
      else if (Number(level) !== prayer.level) problems.push(`prayer "${id}": the page "${prayer.page}" gives level ${level}, not ${prayer.level}`);
    }
  }
  return problems;
}

// --- wear-requirements.json -------------------------------------------------------------------

// What the page of an item says of wearing it (stage 3b part 2 plan, 3.4): it asks for something, it
// says outright that nothing is needed, or it does not speak of it.
export const WEAR_SAYS = Object.freeze(['requirement', 'none', 'nothing']);
const WEAR_FIELDS = ['names', 'requires', 'page', 'sentence', 'says', 'note', 'reviewed'];
// What an item can ask of the one who wears it. Every one of a row holds: a row is one of them, or all
// of several.
const WEAR_LEAVES = ['skill', 'combat', 'quest'];
// How a sentence says that nothing is needed: it speaks of requirements, or of requiring.
const OF_REQUIREMENTS = /\brequir/i;

// → what a problem calls a leaf of a wear requirement, and whether the sentence names it: a level as a
// number of its own and the word of its skill, a quest by its name.
function wearNaming(leaf, sentence) {
  if (leaf.t === 'quest') return { said: `the quest "${leaf.quest}"`, named: sentence.includes(leaf.quest) };
  const word = leaf.t === 'combat' ? 'combat' : leaf.skill;
  const named = new RegExp(`\\b${word}\\b`, 'i').test(sentence) && new RegExp(`(?<![\\d.,])${leaf.level}(?!\\d|[.,]\\d)`).test(sentence);
  return { said: leaf.t === 'combat' ? `combat level ${leaf.level}` : `${word} ${leaf.level}`, named };
}

// table: wear-requirements.json { generatedAt, about, rows }, each row { names, requires, page, sentence,
// says, note?, reviewed }. What it is held to, each null or left out to hold nothing to it:
//   questNames: the quests a requirement may name, as for the milestones;
//   pages: Map<title, text> of the saved pages as a person reads them (wearText() of
//     scripts/data/wear-sentences.mjs), on which the sentence and the note of a row must stand;
//   index: the wiki item index, which must know every name where `complete` says it is whole.
// That the sentence is the right one no check can tell: `reviewed` says that the row was read against it.
// → the problems, each naming its row by its first name.
export function validateWearRequirements(table, { index = null, questNames = null, pages = null, complete = false } = {}) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!isText(table.about)) problems.push('about says in words what the table holds');
  if (!Array.isArray(table.rows)) return [...problems, 'rows must be a list'];

  const quests = Array.isArray(questNames) ? new Set(questNames.filter(isText)) : null;
  const seen = new Set();
  table.rows.forEach((row, at) => {
    if (!isObject(row)) {
      problems.push(`row ${at + 1}: is not an object`);
      return;
    }
    const names = isTextList(row.names) ? row.names : [];
    const title = names[0] ?? (isText(row.page) ? row.page : null);
    const say = (problem) => problems.push(`${title === null ? `row ${at + 1}` : `row "${title}"`}: ${problem}`);
    const extra = Object.keys(row).filter((field) => !WEAR_FIELDS.includes(field));
    if (extra.length > 0) say(`${extra.join(', ')} is no field of a wear requirement`);
    if (names.length === 0) say('names must be a list of item names');
    for (const name of names) {
      // The app finds a row by a name however it is written.
      if (seen.has(name.toLowerCase())) say(`"${name}" stands twice`);
      seen.add(name.toLowerCase());
      if (complete && index !== null && index.idsOfName(name).length === 0 && index.idsOfPage(name).length === 0) say(`no item of the item index is called "${name}"`);
    }
    if (!isText(row.page)) say('the page is the title of a wiki page');
    if (typeof row.reviewed !== 'boolean') say('reviewed must be true or false');
    if (row.note !== undefined && !isText(row.note)) say('a note is words of the page');
    if (!WEAR_SAYS.includes(row.says)) {
      say(`says is ${WEAR_SAYS.slice(0, -1).join(', ')} or ${WEAR_SAYS.at(-1)}`);
      return;
    }
    const asks = row.says === 'requirement';
    const silent = row.says === 'nothing';
    if (asks && row.requires === null) say('a row that says requirement has one');
    if (!asks && row.requires !== null) say(`a row that says ${row.says} has no requirement`);
    if (!silent && !isText(row.sentence)) say(`a row that says ${row.says} quotes its sentence`);
    if (silent && row.sentence !== null) say('a row that says nothing has no sentence');
    if (row.says === 'none' && isText(row.sentence) && !OF_REQUIREMENTS.test(row.sentence)) say('its sentence does not say that nothing is needed');

    // Its words, on the saved page.
    if (pages instanceof Map && isText(row.page)) {
      const text = pages.get(row.page);
      const lacks = (words) => isText(words) && !quoteKey(text).includes(quoteKey(words));
      if (typeof text !== 'string') {
        say(`its page "${row.page}" is not saved`);
      } else {
        if (!silent && lacks(row.sentence)) say(`the page "${row.page}" does not hold its sentence`);
        if (lacks(row.note)) say(`the page "${row.page}" does not hold its note`);
      }
    }
    if (!asks || row.requires === null) return;

    const malformed = reqProblem(row.requires, new Set());
    if (malformed !== null) {
      say(malformed);
      return;
    }
    const leaves = row.requires.t === 'all' ? row.requires.of : [row.requires];
    const others = leaves.filter((leaf) => !WEAR_LEAVES.includes(leaf.t));
    for (const { t } of others) say(`an item asks for levels, a combat level and quests, not for "${t}"`);
    if (others.length > 0 || !isText(row.sentence)) return;
    const namings = leaves.map((leaf) => wearNaming(leaf, row.sentence));
    const twice = repeated(namings.map(({ said }) => said));
    if (twice !== undefined) say(`${twice} stands twice`);
    for (const { said, named } of namings) if (!named) say(`its sentence does not name ${said}`);
    for (const leaf of leaves) if (leaf.t === 'quest' && quests !== null && !quests.has(leaf.quest)) say(`the quest "${leaf.quest}" is no quest of the quest bucket or the quest list`);
  });
  return problems;
}
