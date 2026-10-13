// Checks for the curated tables of this folder. Each validator takes one table and the data
// its names must exist in, and answers with the problems it finds, one sentence each; an empty
// list means the table is sound. The tests run them against the fixture slices and
// scripts/data/validate-curated.mjs against the whole saved wiki data. The app does not run them.
//
// A name in a table is an equipment.json name, written exactly as that file writes it. Two
// tables hold wiki names: consumable classes list item pages, item sets list item names.

import { resolveItemSets } from '../items/ownership.js';
import { resolveGroups } from '../items/wikiIndex.js';
import { REASON_CODES } from '../setup/reasons.js';

const DATE = /^\d{4}-\d\d-\d\d$/;
// A page of the wiki by its title. No query: a source is a page a person can open and read.
const WIKI_PAGE = /^https:\/\/oldschool\.runescape\.wiki\/w\/[^\s?]+$/;

const SET_IDS = ['void', 'crystal', 'dharok', 'shayzien5'];
const ROW_IDS = [1, 2, 3, 4, 5, 6, 7, 8];
const GROUP_KINDS = ['members', 'rule', 'bySlot'];
const GROUP_SLOTS = ['head', 'body', 'legs', 'shield'];
const COMBAT_CLASSES = ['melee', 'ranged', 'magic'];
const EFFECT_KEYS = ['melee', 'rangedMagicImbued'];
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

// --- wiki-groups.json -------------------------------------------------------------------------

// A spelling as the group table is looked up: '_' is a space, case does not count.
const spellingKey = (spelling) => spelling.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

function groupShapeProblem(group) {
  const kinds = GROUP_KINDS.filter((kind) => group[kind] !== undefined);
  if (kinds.length !== 1) return 'needs exactly one of members, rule and bySlot';

  if (kinds[0] === 'members') return isTextList(group.members) ? null : 'members must be a list of equipment names';
  if (kinds[0] === 'rule') {
    const { nameEndsWith, versions } = isObject(group.rule) ? group.rule : {};
    // A version can be the empty text: most equipment rows have no version.
    const listed = Array.isArray(versions) && versions.length > 0 && versions.every((version) => typeof version === 'string');
    return isText(nameEndsWith) && listed ? null : 'the rule needs nameEndsWith and a list of versions';
  }
  const lists = isObject(group.bySlot) ? Object.entries(group.bySlot) : [];
  const sound = lists.length > 0 && lists.every(([slot, names]) => GROUP_SLOTS.includes(slot) && isTextList(names));
  return sound ? null : 'bySlot takes lists of equipment names for head, body, legs and shield only';
}

export function validateWikiGroups(table, { equipment }) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!Array.isArray(table.groups)) return [...problems, 'groups must be a list'];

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
  });

  // Members and rules are looked up by the resolver the app uses, so the check cannot drift from it.
  return [...problems, ...resolveGroups({ groups: sound }, equipment).problems];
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
  if (t === 'setComplete' && !Object.hasOwn(sets, condition.set)) return [`the table has no set "${condition.set}"`];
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

// The sentences a row adds to a pick: none, or one or both of the two kinds.
function isEffect(effect) {
  if (effect === null) return true;
  const sentences = isObject(effect) ? Object.entries(effect) : [];
  return sentences.length > 0 && sentences.every(([key, text]) => EFFECT_KEYS.includes(key) && isText(text));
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

export function validateItemConditions(table, { equipment, aliases }) {
  if (!isObject(table)) return [NOT_A_TABLE];
  const problems = dateProblems(table);
  if (!Array.isArray(table.rows)) return [...problems, 'rows must be a list'];

  const gear = rowsByName(equipment);
  const sets = isObject(table.sets) ? table.sets : {};
  const askedBy = new Map(SET_IDS.map((id) => [id, []])); // set id → [{ row, name }] of the rows that ask for it

  const ids = table.rows.map((row) => row?.id);
  if (ids.length !== ROW_IDS.length || ROW_IDS.some((id) => !ids.includes(id))) {
    problems.push('rows: the row ids must be 1 to 8, each once');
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
    if (!isEffect(row.effect)) say('the effect must be null or hold the sentences melee and rangedMagicImbued');

    for (const id of setsAskedFor(row.condition)) askedBy.get(id)?.push(...items.map((name) => ({ row: row.id, name })));
  });

  if (Object.keys(sets).length !== SET_IDS.length || SET_IDS.some((id) => !isObject(sets[id]))) {
    problems.push(`sets: the set ids must be exactly ${SET_IDS.join(', ')}`);
  }

  for (const id of SET_IDS.filter((known) => isObject(sets[known]))) {
    const set = sets[id];
    const say = (problem) => problems.push(`set "${id}": ${problem}`);
    if (!isText(set.label)) say('needs a label');
    if (!isSource(set.source)) say(NO_SOURCE);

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
      names.push(...read.names);
      read.names.map((name) => wornProblem(gear, name, piece.slot)).filter(Boolean).forEach(say);
    }

    if (set.withWeapon !== undefined) {
      if (!isTextList(set.withWeapon)) say('withWeapon must be a list of equipment names');
      else set.withWeapon.map((name) => wornProblem(gear, name, 'weapon')).filter(Boolean).forEach(say);
    }

    // A piece that no row names would be worn without the set being asked for; an item of the
    // row that is no piece could never complete it. Skipped while a piece is malformed: every
    // name it should hold would be reported.
    if (!sound) continue;
    const asked = askedBy.get(id);
    for (const name of names) {
      if (!asked.some((entry) => entry.name === name)) say(`"${name}" is in no row with the condition setComplete ${id}`);
    }
    for (const entry of asked) {
      if (!names.includes(entry.name)) problems.push(`row ${entry.row}: "${entry.name}" is no piece of the set "${id}"`);
    }
  }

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
      if (fallback.onlyMembers === undefined) return;
      if (!isTextList(fallback.onlyMembers)) {
        say('onlyMembers must be a list of pages');
        return;
      }
      for (const page of fallback.onlyMembers) {
        if (!pagesOf.get(fallback.to)?.includes(page)) say(`"${page}" is no page of the class ${fallback.to}`);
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
