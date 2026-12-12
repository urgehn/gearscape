// The progress pass of the dry run (scripts/dry-run.mjs; the stage 3b part 1 plan, task 12, D26 and
// 5.12): Next steps, the three tabs of Quests & Diaries and the page of every step it names, for five
// forms of the account with the bank given, each held to a check of this script's own.
//
// The check (progressCheck) works out by itself what the account has done and what it meets: it reads
// the account's sections (levels, quest states synced then set by hand, diary tiers, Combat Achievement
// tiers, the items it holds), quest-names.json and the quest list's tables as data (a quest with parts
// by its parts, a miniquest 0 points, Recipe for Disaster counted once), the wiki's globals of the
// Combat Achievements (points a task and points a tier requires) and the item rows. It imports nothing
// of src/shared/requirements/evaluate.js, src/shared/progress/goals.js or rank.js (rule 20 and D26):
// a wrong answer there would otherwise be checked against itself. What it reads of the app is the
// account model (account.js, whose mark ids are the app's contract), the slug of a name (format.js)
// and the names of the skills (skills.js); the experience table, the combat level and every rule of
// evaluation are its own.
//
// It prints counts and times only, never a name of the account; a line of `problems` names the form,
// the step and the requirement, and for a synthetic bank that is fixture data.

import { performance } from 'node:perf_hooks';
import { applyPartial, caMarkId, diaryMarkId, emptyAccount, manualMarkId, sectionValue } from '../src/shared/account.js';
import { slugOf } from '../src/shared/format.js';
import { proofOf } from '../src/shared/requirements/proofs.js';
import { SKILLS } from '../src/shared/skills.js';
import { testAccount } from './smoke-profile.mjs';

// The five forms of the account (5.12), and the form of an account file run as it is.
//   full        the exporter's skills, bank, quests (every quest of RuneLite's list by the game's name),
//               diaries and Combat Achievements with the task list; no Slayer task
//   tiersOnly   as full, Combat Achievements without the task list
//   noExporter  skills from the hiscores (with xp), the bank from Quest Helper; no quests, diaries or ca
//   manual      as noExporter, with twelve quests set by hand and three marks of progress
//   fresh       skills from the hiscores alone: no bank, nothing else
export const PROGRESS_FORMS = Object.freeze(['full', 'tiersOnly', 'noExporter', 'manual', 'fresh']);
export const OWN_FORM = 'own';

// The most a call may take, in milliseconds (5.12): the first progress() of a form (it builds the boss
// rows), progress() again with nothing changed, progress() after a new sync, a goal(), and the three
// tabs.
export const PROGRESS_BUDGETS_MS = Object.freeze({ first: 2500, again: 50, resync: 150, goal: 50, quests: 100, diaries: 50, combat: 100 });
const TIMES = Object.freeze([
  ['first', 'first progress() of a form'],
  ['again', 'progress() again'],
  ['resync', 'progress() after a new sync'],
  ['goal', 'goal()'],
  ['quests', 'quests()'],
  ['diaries', 'diaries()'],
  ['combat', 'combat()'],
]);

// The faults of a run, in the order the report and the verdict name them (5.12).
export const PROGRESS_FAULTS = Object.freeze([
  'threw', 'contradiction', 'statusDiffers', 'unmetUnsaid', 'nowWithGap', 'nowStateUnknown', 'doneListed', 'numberForUnknown', 'typeCap', 'notDeterministic', 'golden',
]);
const FAULT_LABELS = Object.freeze({
  threw: ['call into the engines threw', 'calls into the engines threw'],
  contradiction: ['goal contradicts its leaves', 'goals contradict their leaves'],
  statusDiffers: ['answer differs from the check', 'answers differ from the check'],
  unmetUnsaid: ['unmet requirement goes unsaid', 'unmet requirements go unsaid'],
  nowWithGap: ['goal stands in Do now with a gap', 'goals stand in Do now with a gap'],
  nowStateUnknown: ['goal of unknown state stands among the steps to do', 'goals of unknown state stand among the steps to do'],
  doneListed: ['done goal is listed', 'done goals are listed'],
  numberForUnknown: ['number is shown for an unknown', 'numbers are shown for an unknown'],
  typeCap: ['first ten break the cap or a seat', 'first ten break the cap or a seat'],
  notDeterministic: ['answer differs from the same input', 'answers differ from the same input'],
  golden: ['golden line differs', 'golden lines differ'],
});
const REPORT_LABELS = Object.freeze({
  threw: 'calls that threw',
  contradiction: 'contradictions',
  statusDiffers: 'leaves that differ',
  unmetUnsaid: 'unmet leaves unsaid',
  nowWithGap: 'goals in now with a gap',
  nowStateUnknown: 'goals of unknown state among the steps to do',
  doneListed: 'done goals listed',
  numberForUnknown: 'numbers for an unknown',
  typeCap: 'first ten over the cap',
  notDeterministic: 'answers that differ',
  golden: 'golden lines that differ',
});

// The groups and the types of a NextStepsView, and the rules of its first ten (rank.js and goals.js;
// copies, which a test holds equal to the app's).
const GROUPS = Object.freeze(['now', 'almost', 'later', 'unknown']);
const STEP_GROUPS = Object.freeze(['now', 'almost', 'later']);
const GOAL_TYPES = Object.freeze(['quest', 'diary', 'ca', 'unlock', 'bossLearn', 'bossFarm', 'skill', 'slayer']);
// seatGroups: the groups a seat takes its goal from (a diary tier from now and almost; the Combat
// Achievement goal from any group of steps since the review of the built work, finding 8).
export const PROGRESS_RULES = Object.freeze({
  top: 10, perType: 3, seats: Object.freeze(['diary', 'ca']), seatGroups: Object.freeze({ diary: ['now', 'almost'], ca: ['now', 'almost', 'later'] }), listShown: 3,
});
// How many steps of each group the pass opens the page of, besides the first ten and one of each type.
const PAGES_PER_GROUP = 20;

const QUEST_STATES = Object.freeze(['NOT_STARTED', 'IN_PROGRESS', 'FINISHED']);
const DIARY_TIERS = Object.freeze(['easy', 'medium', 'hard', 'elite']);
// The six Combat Achievement tiers, with the word the wiki's globals name each by.
const CA_TIERS = Object.freeze([['Easy', 'easy'], ['Medium', 'medium'], ['Hard', 'hard'], ['Elite', 'elite'], ['Master', 'master'], ['Grandmaster', 'gm']]);
// The codes that state a number of the account's Combat Achievements (numberForUnknown).
const CA_NUMBER_CODES = Object.freeze(['CA_POINTS', 'CA_NEXT', 'GOAL_CA_POINTS', 'CA_GROUP_LEFT']);
const COINS = 995;
const PLATINUM_TOKEN = 13204;
const PLATINUM_TOKEN_GP = 1000;
const MILESTONE_MARK = 'progress:milestone:';
const PARTIAL_MARK = 'travel:partial:';
const MAX_LEVEL = 99;

const ACCOUNT_ID = 'rsn:test main';
const RSN = 'Test Main';
// A new sync: the account stored again later with more experience in three skills, no level reached
// (every level of the banks is at least 43, where a level takes more than 3,000 experience).
const NEW_SYNC = Object.freeze({ skills: Object.freeze(['attack', 'strength', 'hitpoints']), xp: 500, laterMs: 20000 });

// The form `manual`: twelve quests set by hand (ten finished, one started, one not), and three marks of
// progress, each answering something only the user can: a milestone, a requirement of a diary tier no
// field of the sync answers (Western Provinces Hard's chompy kills), and a diary tier.
export const HAND_QUESTS = Object.freeze({
  "Cook's Assistant": 'FINISHED',
  'Dragon Slayer I': 'FINISHED',
  'Rune Mysteries': 'FINISHED',
  'The Restless Ghost': 'FINISHED',
  'Priest in Peril': 'FINISHED',
  'Ernest the Chicken': 'FINISHED',
  'Animal Magnetism': 'FINISHED',
  'Druidic Ritual': 'FINISHED',
  'Lost City': 'FINISHED',
  'Waterfall Quest': 'FINISHED',
  'Monkey Madness I': 'IN_PROGRESS',
  'Desert Treasure I': 'NOT_STARTED',
});
export const HAND_MARKS = Object.freeze([
  `${MILESTONE_MARK}fairy-rings`,
  manualMarkId('Reach 300 chompy or jubbly bird kills'),
  diaryMarkId('Kourend & Kebos', 'easy'),
]);

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isWhole = (value) => Number.isInteger(value) && value >= 0;
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const distinct = (values) => [...new Set(values)];
const plural = (count, [one, many]) => `${count} ${count === 1 ? one : many}`;
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
// 'a, b and c'; 'a and b'; 'a'.
const andList = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);
const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const own = (record, key) => (isRecord(record) && typeof key === 'string' && Object.hasOwn(record, key) ? record[key] : undefined);
const SKILL_NAMES = new Map(SKILLS.map(({ key, name }) => [key, name]));
const SKILL_KEYS_BY_NAME = new Map(SKILLS.map(({ key, name }) => [name, key]));

// A quest by its name as the check compares names: lower case, single spaces, without a leading "The".
export const questKeyOf = (name) => (typeof name === 'string' ? name.toLowerCase().replace(/\s+/g, ' ').trim().replace(/^the /, '') : '');
// An area of the diaries: "&" read as "and", without " Diary".
const areaKeyOf = (area) => (typeof area === 'string' ? area.toLowerCase().replace(/&/g, ' and ').replace(/\s+/g, ' ').trim().replace(/ diary$/, '') : '');

// --- The check's own arithmetic ----------------------------------------------------------------

// The experience at which a level starts: a quarter of the sum, for n from 1 to level − 1, of
// floor(n + 300 × 2^(n/7)), floored; a level above 99 is 99's.
const XP_TABLE = (() => {
  const table = [0, 0];
  let points = 0;
  for (let n = 1; n < MAX_LEVEL; n += 1) {
    points += Math.floor(n + 300 * 2 ** (n / 7));
    table.push(Math.floor(points / 4));
  }
  return table;
})();
export const xpOfLevel = (level) => XP_TABLE[Math.min(MAX_LEVEL, Math.max(1, Math.floor(level)))];

// The combat level of the seven combat levels: a quarter of Defence, Hitpoints and half of Prayer, and
// 0.325 of the best of Attack and Strength, one and a half Ranged, one and a half Magic; worked in
// fortieths so that no fraction is lost. null while one of the seven is not known.
export function ownCombatLevel(account) {
  const skills = sectionValue(account, 'skills');
  const level = (skill) => (isRecord(skills?.[skill]) && Number.isFinite(skills[skill].level) ? skills[skill].level : null);
  const [attack, strength, defence, hitpoints, prayer, ranged, magic] = ['attack', 'strength', 'defence', 'hitpoints', 'prayer', 'ranged', 'magic'].map(level);
  if ([attack, strength, defence, hitpoints, prayer, ranged, magic].some((value) => value === null)) return null;
  const base = 10 * (defence + hitpoints + Math.floor(prayer / 2));
  const style = 13 * Math.max(attack + strength, Math.floor((ranged * 3) / 2), Math.floor((magic * 3) / 2));
  return Math.floor((base + style) / 40);
}

// --- The runs and the accounts -------------------------------------------------------------------

// bankName: one of the synthetic banks. → the five runs of the pass, one per form.
export function progressRuns(bankName) {
  return PROGRESS_FORMS.map((form) => ({ form, bank: bankName, label: `${bankName} ${form}` }));
}

// account: an account snapshot. → the one run of an account file, as it is.
export function ownRun(account) {
  return { form: OWN_FORM, bank: null, label: OWN_FORM, account };
}

// quests: the quests section of testAccount(), by the wiki's page names. questNames: quest-names.json.
// enumNames: the names of RuneLite's Quest enum, or null. → the quests section as the exporter writes
// it: every quest by the game's name (D28), NOT_STARTED where the bank leaves it open, FINISHED else.
// Without the enum, the quests of the section by the game's names (a "Full guide" page is no quest).
// The parent of the parts of a quest is left out, so that its state is the one its parts give (D28);
// the exporter's file names it too, and the state it gives comes first, which evaluate.js's tests pin.
export function exporterQuests(quests, { questNames = null, enumNames = null } = {}) {
  const rows = listOf(questNames?.rows).filter((row) => isText(row?.page) && isText(row?.game));
  const gameOf = (name) => rows.find((row) => row.page === name)?.game ?? name;
  const parents = new Set(rows.map((row) => row.parent).filter(isText).map(questKeyOf));
  const named = Object.keys(isRecord(quests) ? quests : {}).filter((name) => !/\/Full guide$/.test(name));
  const open = new Set(named.filter((name) => quests[name] !== 'FINISHED').map((name) => questKeyOf(gameOf(name))));
  const names = Array.isArray(enumNames) && enumNames.length > 0 ? enumNames : named.map(gameOf);
  return Object.fromEntries(distinct(names).filter((name) => !parents.has(questKeyOf(name))).map((name) => [name, open.has(questKeyOf(name)) ? 'NOT_STARTED' : 'FINISHED']));
}

// bankName, form: of the runs. at: when the account was synced. options: { questNames, enumNames }
// (exporterQuests). → the account "Test Main" of the form, built through the account model from an
// empty one on every call; held in memory only.
export function progressAccount(bankName, form, at, { questNames = null, enumNames = null } = {}) {
  if (!PROGRESS_FORMS.includes(form)) throw new Error(`no progress form "${form}"; the forms are ${PROGRESS_FORMS.join(', ')}`);
  const exporter = form === 'full' || form === 'tiersOnly';
  const partial = testAccount(bankName, at, { progress: exporter ? form : 'none' });
  const { skills, bank, quests } = partial.sections;
  const sections = exporter
    ? { ...partial.sections, quests: { ...quests, value: exporterQuests(quests.value, { questNames, enumNames }) } }
    : { skills: { ...skills, source: 'hiscores' }, ...(form === 'fresh' ? {} : { bank: { ...bank, source: 'questhelper' } }) };
  const { account } = applyPartial(emptyAccount(ACCOUNT_ID, RSN), { ...partial, modeSource: exporter ? 'exporter' : 'hiscores', sections }, at);
  if (form !== 'manual') return account;
  return {
    ...account,
    manual: { ...account.manual, quests: { ...HAND_QUESTS }, unlocks: { ...account.manual.unlocks, ...Object.fromEntries(HAND_MARKS.map((id) => [id, true])) } },
  };
}

// account: an account. → the same account one sync later, with NEW_SYNC.xp more experience in each of
// NEW_SYNC.skills and no level changed.
export function withMoreExperience(account) {
  const skills = structuredClone(sectionValue(account, 'skills') ?? {});
  for (const skill of NEW_SYNC.skills) if (isRecord(skills[skill]) && Number.isFinite(skills[skill].xp)) skills[skill].xp += NEW_SYNC.xp;
  const section = account.sections.skills;
  return {
    ...account,
    sections: { ...account.sections, skills: { ...section, value: skills, at: section.at + NEW_SYNC.laterMs } },
    revision: account.revision + 1,
    updatedAt: account.updatedAt + NEW_SYNC.laterMs,
  };
}

// --- What the check reads ----------------------------------------------------------------------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decoded = (text) => text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (whole, dec, hex, name) => {
  if (dec) return String.fromCodePoint(Number(dec));
  if (hex) return String.fromCodePoint(parseInt(hex, 16));
  return ENTITIES[name.toLowerCase()] ?? whole;
});
const cellText = (markup) => decoded(markup.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

// html: the rendered quest list (the dataset quest-list). → { rows: [{ page, points, mini }], problems }
// by this check's own reading: under each heading whose id ends in "_quests" the first table with a
// column "Name" and one of quest points (the icon of Quest points), each row by its data-rowid and its
// points; under the heading "Miniquests" the first table with a column "Name", each row with 0 points.
export function readQuestTables(html) {
  const rows = [];
  const problems = [];
  if (typeof html !== 'string') return { rows, problems: ['the quest list is not there'] };
  for (const section of html.split(/<h2\b[^>]*\bid="/i).slice(1)) {
    const id = section.slice(0, section.indexOf('"'));
    const mini = /^miniquests$/i.test(id);
    if (!mini && !/_quests$/i.test(id)) continue;
    const table = section.split(/<table\b/i).slice(1).map((chunk) => chunk.slice(0, chunk.search(/<\/table>/i) === -1 ? chunk.length : chunk.search(/<\/table>/i)))
      .find((chunk) => {
        const heads = [...chunk.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map((head) => head[1]);
        return heads.some((head) => cellText(head) === 'Name') && (mini || heads.some((head) => /data-skill="Quest points"/.test(head)));
      });
    if (table === undefined) {
      problems.push(`the section "${id}" has no table of quests`);
      continue;
    }
    const heads = [...table.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map((head) => head[1]);
    const at = heads.findIndex((head) => /data-skill="Quest points"/.test(head));
    for (const row of table.matchAll(/<tr\b[^>]*\bdata-rowid="([^"]*)"[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const page = decoded(row[1]).trim();
      if (mini) {
        rows.push({ page, points: 0, mini: true });
        continue;
      }
      const cells = [...row[2].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => cellText(cell[1]));
      const points = /^\d+$/.test(cells[at] ?? '') ? Number(cells[at]) : null;
      if (points === null) problems.push(`the quest "${page}" has no quest points`);
      rows.push({ page, points, mini: false });
    }
  }
  return { rows, problems };
}

// globals: the wiki's globals of progress-pages. → { tiers: [{ name, points, threshold }] } by the
// check's own reading: the points of a task of a tier are its "ca <tier> task points" over its
// "ca <tier> tasks", the points it requires its "ca <tier> points"; null where a global is not given.
function caTiersOf(globals) {
  if (!isRecord(globals)) return null;
  return {
    tiers: CA_TIERS.map(([name, key]) => {
      const tasks = globals[`ca ${key} tasks`];
      const taskPoints = globals[`ca ${key} task points`];
      const threshold = globals[`ca ${key} points`];
      const points = isWhole(tasks) && tasks > 0 && isWhole(taskPoints) && taskPoints % tasks === 0 ? taskPoints / tasks : null;
      return { name, points, threshold: isWhole(threshold) ? threshold : null };
    }),
  };
}

// tables: the curated tables (questNames, milestones). values: the dataset values of the dry run, by
// name. options: { enumNames }, the names of RuneLite's Quest enum (the saved R8), or null.
// → what progressCheck() reads, with nothing the engines built:
//   { questNames, enumNames, parts: { [questKey of a parent]: [game name of a part] }, parentKeys,
//     questPoints: Map<questKey, number> | null, ca: { tiers } | null, idsOfName(name), milestones,
//     bossNames: Map<boss key, name>, miniKeys: Set<questKey of a miniquest>, problems }
export function progressCheckData(tables, values, { enumNames = null } = {}) {
  const problems = [];
  const questNames = isRecord(tables?.questNames) ? tables.questNames : null;
  const rows = listOf(questNames?.rows).filter((row) => isText(row?.page) && isText(row?.game));
  const parentNames = distinct(rows.map((row) => row.parent).filter(isText));
  const parts = Object.fromEntries(parentNames.map((parent) => [questKeyOf(parent), rows.filter((row) => row.parent === parent).map((row) => row.game)]));
  const parentKeys = new Set(Object.keys(parts));
  const gameOf = (page) => rows.find((row) => row.page === page)?.game ?? page;

  let questPoints = null;
  const miniKeys = new Set();
  const html = values?.['quest-list']?.html;
  if (typeof html === 'string') {
    const read = readQuestTables(html);
    problems.push(...read.problems);
    questPoints = new Map();
    for (const row of read.rows) {
      const key = questKeyOf(gameOf(row.page));
      if (row.mini) miniKeys.add(key);
      // A quest with parts is not counted itself: its parts are, one point each (D9).
      if (parentKeys.has(key) || row.points === null) continue;
      questPoints.set(key, row.points);
    }
  }

  // The item rows by name and by page: the ids a milestone's item names.
  const byName = new Map();
  for (const row of listOf(values?.['item-index']?.rows)) {
    if (!isRecord(row) || !Array.isArray(row.ids)) continue;
    for (const name of distinct([lower(row.name), lower(row.page)]).filter((key) => key !== '')) byName.set(name, [...(byName.get(name) ?? []), ...row.ids]);
  }
  const milestones = new Map(listOf(tables?.milestones?.rows).filter((row) => isText(row?.id)).map((row) => [row.id, row]));
  // The bosses by key, with their names (boss-keys.json): what a kill count of a golden line names.
  const bossNames = new Map(listOf(tables?.bossKeys?.rows).filter((row) => isText(row?.key) && isText(row?.name)).map((row) => [row.key, row.name]));
  return {
    bossNames,
    miniKeys,
    questNames,
    enumNames: Array.isArray(enumNames) ? enumNames : null,
    parts,
    parentKeys,
    questPoints,
    ca: caTiersOf(values?.['progress-pages']?.globals),
    idsOfName: (name) => distinct(byName.get(lower(name)) ?? []),
    milestones,
    problems,
  };
}

// --- The check's own evaluation ------------------------------------------------------------------

// The state of the quest `key` in one record of name → state: the quest of that name; else the one
// quest whose name is "<key> - …" (the wiki writes "Desert Treasure II" for the game's "Desert Treasure
// II - The Fallen Empire"). exact: the name alone.
function stateIn(record, key, exact = false) {
  if (!isRecord(record)) return null;
  const known = Object.entries(record).filter(([, state]) => QUEST_STATES.includes(state)).map(([name, state]) => [questKeyOf(name), state]);
  const equal = known.find(([name]) => name === key);
  if (equal) return equal[1];
  if (exact) return null;
  const longer = known.filter(([name]) => name.startsWith(`${key} - `));
  return longer.length === 1 ? longer[0][1] : null;
}

// A quest's state without its parts: synced first, else set by hand; null for none.
const plainState = (account, key) => stateIn(sectionValue(account, 'quests'), key) ?? stateIn(account?.manual?.quests, key);

// name: a quest, by the game's name. → its state by this check's reading: a quest with parts by its
// own synced state, else by its parts (FINISHED when every part is, NOT_STARTED when every part is,
// IN_PROGRESS else, null while a part has none); any other quest synced, else by hand; null for none.
export function ownQuestState(account, name, data) {
  const key = questKeyOf(name);
  if (key === '') return null;
  const parts = own(data?.parts, key);
  if (!Array.isArray(parts) || parts.length === 0) return plainState(account, key);
  const synced = stateIn(sectionValue(account, 'quests'), key, true);
  if (synced !== null) return synced;
  const states = parts.map((part) => plainState(account, questKeyOf(part)));
  if (states.includes(null)) return null;
  if (states.every((state) => state === 'FINISHED')) return 'FINISHED';
  if (states.every((state) => state === 'NOT_STARTED')) return 'NOT_STARTED';
  return 'IN_PROGRESS';
}

const boundsMade = new WeakMap();

// → { lower, upper, exact } of the account's quest points by this check's reading, or null without
// the quest list: the exporter's count where it wrote one (exact); else the points of the quests known
// finished, and those plus the points of every quest whose state is not known; upper Infinity where a
// quest the account names as finished, or with a state that is none of the three, is no quest of the
// list (by its name, or the short or long form of one), and where the account names no quest at all.
export function ownQuestPoints(account, data) {
  const exact = sectionValue(account, 'questPoints');
  if (isRecord(exact) && isWhole(exact.points)) return { lower: exact.points, upper: exact.points, exact: true };
  const table = data?.questPoints;
  if (!(table instanceof Map)) return null;
  if (isRecord(account) && boundsMade.get(account)?.table === table) return { ...boundsMade.get(account).bounds };
  const synced = sectionValue(account, 'quests');
  const manual = account?.manual?.quests;
  let open = !isRecord(synced) && !(isRecord(manual) && Object.keys(manual).length > 0);
  let lower = 0;
  let upper = 0;
  for (const [key, points] of table) {
    const state = plainState(account, key);
    if (state === 'NOT_STARTED' || state === 'IN_PROGRESS') continue;
    if (state === 'FINISHED') lower += points;
    upper += points;
  }
  const keys = [...table.keys()];
  const held = (key) => table.has(key) || data.parentKeys.has(key) || keys.some((other) => key.startsWith(`${other} - `) || other.startsWith(`${key} - `));
  for (const record of [synced, manual]) {
    if (!isRecord(record)) continue;
    for (const [name, state] of Object.entries(record)) if (state !== 'NOT_STARTED' && state !== 'IN_PROGRESS' && !held(questKeyOf(name))) open = true;
  }
  const bounds = { lower, upper: open ? Infinity : upper, exact: false };
  if (isRecord(account)) boundsMade.set(account, { table, bounds });
  return { ...bounds };
}

// → the one number of quest points the check gives the account, or null where it has only bounds.
const ownQuestPointCount = (account, data) => {
  const bounds = ownQuestPoints(account, data);
  return bounds !== null && bounds.lower === bounds.upper ? bounds.lower : null;
};

const caTierNamed = (tier) => CA_TIERS.find(([name]) => lower(name) === lower(tier))?.[0] ?? null;

// → the account's Combat Achievement points by this check's reading: the sum over the six tiers of the
// tasks done (the section's `completed` of the tier) times the points of a task of it; null without the
// section or the tiers, where a tier has no count, and where a tier with tasks done has no points.
export function ownCaPoints(account, data) {
  const section = sectionValue(account, 'ca');
  if (!isRecord(section) || !isRecord(data?.ca)) return null;
  let sum = 0;
  for (const tier of data.ca.tiers) {
    const row = listOf(section.tiers).find((entry) => lower(entry?.name) === lower(tier.name));
    if (!row || !isWhole(row.completed)) return null;
    if (row.completed > 0 && !isWhole(tier.points)) return null;
    sum += row.completed * (tier.points ?? 0);
  }
  return sum;
}
const thresholdOf = (data, tier) => data?.ca?.tiers?.find((row) => row.name === tier)?.threshold ?? null;

// The tiers of an area as the sync gives them, or null.
function diaryOf(account, area) {
  const diaries = sectionValue(account, 'diaries');
  const wanted = areaKeyOf(area);
  if (!isRecord(diaries) || wanted === '') return null;
  const found = Object.entries(diaries).find(([name]) => areaKeyOf(name) === wanted);
  return found && isRecord(found[1]) ? found[1] : null;
}
const markedBy = (account, id) => own(account?.manual?.unlocks, id) === true;

// → whether the tier of an area is done by this check's reading: the sync's tier where it has diaries
// (null where it does not say), else true by its mark, else null.
export function ownDiaryDone(account, area, tier) {
  if (sectionValue(account, 'diaries') !== null) {
    const done = own(diaryOf(account, area), tier);
    return typeof done === 'boolean' ? done : null;
  }
  return markedBy(account, diaryMarkId(area, tier)) ? true : null;
}

const answer = (yes) => (yes === true ? 'met' : yes === false ? 'unmet' : 'unknown');

// req: one leaf of a requirement tree. → 'met' | 'unmet' | 'unknown' by this check's own reading of the
// account, for the nine kinds it evaluates (skill, a sum of levels, a level in any skill, combat, quest,
// diary, qp, every quest, ca); null for any other.
export function ownStatus(req, account, data) {
  switch (req?.t) {
    case 'skill': {
      const stat = SKILL_NAMES.has(req.skill) ? own(sectionValue(account, 'skills'), req.skill) : undefined;
      if (!Number.isFinite(stat?.level) || !Number.isFinite(req.level)) return 'unknown';
      return answer(stat.level >= req.level);
    }
    // A sum of levels (the review of the built work, finding 4): the Warriors' Guild's 130.
    case 'skillSum': {
      const skills = listOf(req.skills);
      const levels = skills.map((skill) => (SKILL_NAMES.has(skill) ? own(sectionValue(account, 'skills'), skill)?.level : undefined));
      if (skills.length < 2 || !levels.every(Number.isFinite) || !Number.isFinite(req.level)) return 'unknown';
      return answer(levels.reduce((sum, level) => sum + level, 0) >= req.level);
    }
    case 'combat': {
      const level = ownCombatLevel(account);
      return level === null || !Number.isFinite(req.level) ? 'unknown' : answer(level >= req.level);
    }
    case 'quest': {
      const state = ownQuestState(account, req.quest, data);
      if (req.state === 'partial') {
        if (state === 'FINISHED') return 'met';
        if (state === 'NOT_STARTED') return 'unmet';
        return markedBy(account, `${PARTIAL_MARK}${slugOf(req.quest)}`) ? 'met' : 'unknown';
      }
      if (state === null) return 'unknown';
      const wanted = req.state === 'started' ? 'IN_PROGRESS' : 'FINISHED';
      return answer(QUEST_STATES.indexOf(state) >= QUEST_STATES.indexOf(wanted));
    }
    case 'diary': {
      const tier = lower(req.tier);
      if (!DIARY_TIERS.includes(tier)) return 'unknown';
      if (sectionValue(account, 'diaries') !== null) return answer(own(diaryOf(account, req.area), tier));
      return markedBy(account, diaryMarkId(req.area, tier)) ? 'met' : 'unknown';
    }
    // Every quest (the review of the built work, finding 5): every point of the check's table.
    case 'allQuests': {
      const total = data?.questPoints instanceof Map ? [...data.questPoints.values()].reduce((sum, points) => sum + points, 0) : 0;
      return total > 0 ? ownStatus({ t: 'qp', points: total }, account, data) : 'unknown';
    }
    // A level in any skill: one skill at it is enough; none, where every level is known, is unmet.
    case 'anySkill': {
      const skills = sectionValue(account, 'skills');
      const levels = [...SKILL_NAMES.keys()].map((skill) => own(skills, skill)?.level);
      if (!Number.isFinite(req.level)) return 'unknown';
      if (levels.some((level) => Number.isFinite(level) && level >= req.level)) return 'met';
      return levels.every(Number.isFinite) ? 'unmet' : 'unknown';
    }
    case 'qp': {
      if (!Number.isFinite(req.points)) return 'unknown';
      const bounds = ownQuestPoints(account, data);
      if (bounds === null) return 'unknown';
      if (bounds.lower >= req.points) return 'met';
      return bounds.upper < req.points ? 'unmet' : 'unknown';
    }
    case 'ca': {
      const tier = caTierNamed(req.tier);
      if (tier === null) return 'unknown';
      if (sectionValue(account, 'ca') !== null) {
        const points = ownCaPoints(account, data);
        const threshold = thresholdOf(data, tier);
        return points === null || threshold === null ? 'unknown' : answer(points >= threshold);
      }
      const at = CA_TIERS.findIndex(([name]) => name === tier);
      return CA_TIERS.slice(at).some(([name]) => markedBy(account, caMarkId(name))) ? 'met' : 'unknown';
    }
    default:
      return null;
  }
}

// The counts of the items the account holds, and whether bank, inventory and worn items are all known.
function holdings(account) {
  const counts = new Map();
  for (const name of ['bank', 'inventory', 'equipment', 'storage']) {
    for (const item of listOf(account?.sections?.[name]?.value?.items)) {
      if (Number.isInteger(item?.id) && Number.isInteger(item?.qty) && item.qty > 0) counts.set(item.id, (counts.get(item.id) ?? 0) + item.qty);
    }
  }
  for (const id of listOf(account?.manual?.owned)) if (Number.isInteger(id) && id > 0 && !counts.has(id)) counts.set(id, 1);
  const complete = ['bank', 'inventory', 'equipment'].every((name) => Array.isArray(account?.sections?.[name]?.value?.items));
  return { counts, complete };
}

// req: a requirement tree of a milestone (its `have`, or its `requires`). → 'met' | 'unmet' | 'unknown',
// or null where a leaf of it is one the check does not evaluate (a kill count, a Slayer task): the
// nine kinds of ownStatus, and items (by their names, through the item rows), coins, the unlocks and
// manual leaves only the user answers, and the Slayer rewards the exporter names.
export function ownTree(req, account, data) {
  switch (req?.t) {
    case 'all':
    case 'any': {
      const parts = listOf(req.of).map((part) => ownTree(part, account, data));
      if (parts.includes(null)) return null;
      if (req.t === 'all') return parts.includes('unmet') ? 'unmet' : parts.includes('unknown') ? 'unknown' : 'met';
      return parts.includes('met') ? 'met' : parts.includes('unknown') ? 'unknown' : 'unmet';
    }
    case 'item': {
      const ids = distinct([...listOf(req.anyOf), ...listOf(req.names).flatMap((name) => data.idsOfName(name))]);
      const { counts, complete } = holdings(account);
      if (ids.some((id) => (counts.get(id) ?? 0) > 0)) return 'met';
      return ids.length > 0 && complete ? 'unmet' : 'unknown';
    }
    case 'gp': {
      const { counts, complete } = holdings(account);
      if (!Number.isFinite(req.amount)) return 'unknown';
      if ((counts.get(COINS) ?? 0) + (counts.get(PLATINUM_TOKEN) ?? 0) * PLATINUM_TOKEN_GP >= req.amount) return 'met';
      return complete ? 'unmet' : 'unknown';
    }
    case 'unlock': return answer(own(account?.manual?.unlocks, req.id));
    case 'manual': {
      if (markedBy(account, manualMarkId(req.text))) return 'met';
      const proof = proofOf(req.text);
      if (proof === null) return 'unknown';
      // What kill counts and items prove is not read here. The Warriors' Guild asks for levels alone.
      if (!proof.exact) return null;
      const ways = proof.req.of.map((way) => ownStatus(way, account, data));
      return ways.includes('met') ? 'met' : ways.every((way) => way === 'unmet') ? 'unmet' : 'unknown';
    }
    case 'slayerUnlock': {
      const unlocks = sectionValue(account, 'slayer')?.unlocks;
      return isRecord(unlocks) ? answer(own(unlocks, req.key)) : 'unknown';
    }
    default:
      return ownStatus(req, account, data);
  }
}

// id: a milestone's id. → whether the account has it by this check's reading: true by its mark, else by
// its `have` (or, without one, its `requires`): true met, false unmet, null not known; undefined where
// the check cannot answer (no such row, or a leaf it does not evaluate).
// What of a requirement holds for good once met, by this check's own reading (the review of the built
// work, finding 10): items, coins and a Slayer task, which the milestone may have spent or which held
// when it was got, taken as met.
const lastingTree = (req) => (!isRecord(req) ? req
  : req.t === 'all' || req.t === 'any' ? { ...req, of: listOf(req.of).map(lastingTree) }
    : ['item', 'gp', 'slayerTask'].includes(req.t) ? { t: 'all', of: [] } : req);

function ownMilestoneDone(account, id, data) {
  if (markedBy(account, `${MILESTONE_MARK}${id}`)) return true;
  const row = data?.milestones?.get(id);
  if (!row) return undefined;
  const status = ownTree(isRecord(row.have) ? row.have : row.requires, account, data);
  // A `have` that is not known: not had where what of the requirement holds for good is unmet.
  if (status === 'unknown' && isRecord(row.have)) {
    const lasting = ownTree(lastingTree(row.requires), account, data);
    if (lasting === null) return undefined;
    if (lasting === 'unmet') return false;
  }
  return status === null ? undefined : status === 'met' ? true : status === 'unmet' ? false : null;
}

// The words a requirement of the nine kinds is named by in a sentence, by this check's own wording of
// what the catalogue's REQ_ and GOAL_ sentences name; null for any other kind.
export function ownWords(req) {
  switch (req?.t) {
    case 'skill': return `${SKILL_NAMES.get(req.skill) ?? capital(String(req.skill))} ${req.level}`;
    case 'skillSum': return `${andList(listOf(req.skills).map((skill) => SKILL_NAMES.get(skill) ?? capital(String(skill))))} ${req.level} combined`;
    case 'combat': return `Combat level ${req.level}`;
    case 'qp': return !Number.isFinite(req.points) ? 'quest points' : req.points === 1 ? '1 quest point' : `${grouped(req.points)} quest points`;
    case 'allQuests': return 'all quests (excluding miniquests)';
    case 'anySkill': return `level ${req.level} in any skill`;
    case 'quest': return req.state === 'started' ? `${req.quest} (started)` : req.state === 'partial' ? `${req.quest} (partial completion)` : String(req.quest);
    case 'diary': return `${capital(String(req.tier))} ${String(req.area).replace(/\s+diary$/i, '')} Diary`;
    case 'ca': return `${caTierNamed(req.tier) ?? req.tier} Combat Achievements`;
    default: return null;
  }
}

// --- The golden table ------------------------------------------------------------------------------

// A requirement tree as lines: one per leaf in tree order, a choice as one line "any(… | …)". The
// form of a line: "skill <key> <level>[ boostable| not boostable]", "combat <level>", "qp <points>",
// "quest <name>[ (started)| (partial)]", "diary <area> <tier>", "ca <tier>", "kc <boss> <n>",
// "gp <amount>", "item <names>", "unlock <id>", "slayerUnlock <key>", "manual <text>".
export function treeLines(req) {
  if (!isRecord(req)) return [];
  if (req.t === 'all') return listOf(req.of).flatMap(treeLines);
  if (req.t === 'any') return [`any(${listOf(req.of).map((part) => treeLines(part).join(' & ')).join(' | ')})`];
  return [leafLine(req)];
}
function leafLine(req) {
  switch (req.t) {
    case 'skill': return `skill ${req.skill} ${req.level}${req.boostable === true ? ' boostable' : req.boostable === false ? ' not boostable' : ''}`;
    case 'skillSum': return `skillSum ${listOf(req.skills).join('+')} ${req.level}`;
    case 'combat': return `combat ${req.level}`;
    case 'qp': return `qp ${req.points}`;
    case 'allQuests': return 'allQuests';
    case 'anySkill': return `anySkill ${req.level}`;
    case 'quest': return `quest ${req.quest}${req.state === 'started' ? ' (started)' : req.state === 'partial' ? ' (partial)' : ''}`;
    case 'diary': return `diary ${req.area} ${req.tier}`;
    case 'ca': return `ca ${req.tier}`;
    case 'kc': return `kc ${req.boss} ${req.n}`;
    case 'gp': return `gp ${req.amount}`;
    case 'item': return `item ${listOf(req.names).join(' or ')}`;
    case 'unlock': return `unlock ${req.id}`;
    case 'slayerUnlock': return `slayerUnlock ${req.key}`;
    case 'manual': return `manual ${req.text}`;
    default: return `${req.t}`;
  }
}

// The requirement trees of three quests, two diary tiers and one milestone, worked out by hand from the
// saved pages (the quest bucket of R2, the diary pages of R1, milestones.json with its quotes), in the
// lines of treeLines(); test/scripts/dryRunProgress.test.js writes the working beside each. `soft`:
// the advice a quest's lines give ("It is beneficial to have …", "The ability to …"). Barrows gloves
// also holds the state of Recipe for Disaster to the one its parts give (`derived`, D28) in the form
// `full`, where the account names the parts by the game's names and not the parent.
export const PROGRESS_GOLDEN = Object.freeze([
  {
    name: 'Dragon Slayer II',
    kind: 'quest',
    quest: 'Dragon Slayer II',
    tree: [
      'qp 200',
      'skill magic 75 not boostable', 'skill smithing 70 not boostable', 'skill mining 68 not boostable', 'skill crafting 62 not boostable',
      'skill agility 60 not boostable', 'skill thieving 60 not boostable', 'skill construction 50 not boostable', 'skill hitpoints 50 not boostable',
      "quest Legends' Quest", 'quest Dream Mentor', 'quest A Tail of Two Cats', 'quest Animal Magnetism', 'quest Ghosts Ahoy', 'quest Bone Voyage', 'quest Client of Kourend',
      'manual Started the pyre ship portion of the Barbarian Training miniquest to gain access to the Ancient Cavern',
    ],
    soft: [],
  },
  {
    name: 'Monkey Madness II',
    kind: 'quest',
    quest: 'Monkey Madness II',
    tree: [
      'quest Enlightened Journey', 'quest The Eyes of Glouphrie', 'quest Recipe for Disaster - King Awowogei', 'quest Troll Stronghold', 'quest Watchtower',
      'skill slayer 69 not boostable', 'skill crafting 70 not boostable', 'skill hunter 60 not boostable', 'skill agility 55 not boostable',
      'skill thieving 55 not boostable', 'skill firemaking 60 not boostable',
    ],
    soft: ['manual It is beneficial to have a high Combat and Agility level.'],
  },
  {
    name: 'Recipe for Disaster - King Awowogei',
    kind: 'quest',
    quest: 'Recipe for Disaster - King Awowogei',
    tree: ['skill cooking 70 boostable', 'skill agility 48 not boostable', 'quest Monkey Madness I', "quest Recipe for Disaster - Another Cook's Quest"],
    soft: ['manual The ability to defeat a level 84 Big Snake'],
  },
  {
    name: 'Western Provinces Hard',
    kind: 'diary',
    area: 'Western Provinces',
    tier: 'hard',
    tree: [
      'skill mining 70', 'skill agility 56', 'skill smithing 45', 'skill herblore 18', 'skill fishing 62', 'skill ranged 70 not boostable', 'skill thieving 75',
      'skill cooking 70', 'skill crafting 40', 'skill firemaking 50', 'skill magic 66', 'skill fletching 20', 'skill woodcutting 50', 'skill farming 68',
      'skill construction 65', 'skill hunter 69', 'combat 100', 'qp 100',
      "quest Eagles' Peak", 'quest The Eyes of Glouphrie', 'quest Recipe for Disaster - King Awowogei', 'quest Swan Song',
      "quest Mourning's End Part I (started)", 'kc zulrah 1', 'manual Reach 300 chompy or jubbly bird kills',
    ],
    soft: [],
  },
  {
    name: 'Morytania Hard',
    kind: 'diary',
    area: 'Morytania',
    tier: 'hard',
    tree: [
      'skill attack 20', 'skill mining 55', 'skill agility 71', 'skill smithing 50 not boostable', 'skill defence 70 not boostable', 'skill herblore 22',
      'skill fishing 50', 'skill ranged 40 not boostable', 'skill thieving 53 not boostable', 'skill cooking 40', 'skill prayer 70 not boostable',
      'skill crafting 45 not boostable', 'skill firemaking 50', 'skill magic 66', 'skill fletching 10', 'skill woodcutting 50', 'skill slayer 58',
      'skill farming 53', 'skill construction 50', 'skill hunter 29', 'combat 20', 'qp 12',
      'quest Desert Treasure I', 'quest Dwarf Cannon', 'quest Ghosts Ahoy', 'quest In Aid of the Myreque', 'quest Lair of Tarn Razorlor',
      'quest The Great Brain Robbery (started)', 'manual Completion of the Knight Waves Training Grounds',
    ],
    soft: [],
  },
  {
    name: 'Barrows gloves',
    kind: 'unlock',
    id: 'barrows-gloves',
    tree: ['quest Recipe for Disaster', 'gp 130000'],
    soft: [],
    derived: 'Recipe for Disaster',
  },
].map((line) => Object.freeze({ ...line, tree: Object.freeze([...line.tree]), soft: Object.freeze([...line.soft]) })));

// line: a line of PROGRESS_GOLDEN. quests, diaries: the QuestsView and DiariesView of the run. → the id
// of its goal, or null where the views do not name it.
export function goldenGoalId(line, { quests = null, diaries = null } = {}) {
  if (line.kind === 'quest') return listOf(quests?.rows).find((row) => row?.name === line.quest)?.goalId ?? null;
  if (line.kind === 'diary') {
    const area = listOf(diaries?.areas).find((entry) => areaKeyOf(entry?.area) === areaKeyOf(line.area));
    return listOf(area?.tiers).find((tier) => tier?.tier === line.tier)?.goalId ?? null;
  }
  return line.kind === 'unlock' ? `unlock:${line.id}` : null;
}

// line: a line of PROGRESS_GOLDEN. detail: the GoalDetail of its goal, or null. → [string]: what
// differs; [] where the goal's trees and leaves are the line's, and, for a line with `derived` in the
// form full, where the leaf of the derived quest says what its parts give.
export function goldenProblems(line, detail, { account = null, form = null, data = null } = {}) {
  const goal = detail?.goal;
  if (!isRecord(goal)) return [`golden: ${line.name}: no page`];
  const problems = [];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const tree = treeLines(goal.requires);
  if (!same(tree, line.tree)) problems.push(`golden: ${line.name}: the tree is ${tree.join('; ') || 'empty'}, the table ${line.tree.join('; ')}`);
  const soft = treeLines(goal.softReq);
  if (!same(soft, line.soft)) problems.push(`golden: ${line.name}: the advice is ${soft.join('; ') || 'none'}, the table ${line.soft.join('; ') || 'none'}`);
  const leaves = listOf(goal.leaves).filter((leaf) => !leaf?.soft).map((leaf) => leafLine(leaf.req));
  if (!line.tree.some((entry) => entry.startsWith('any(')) && !same(leaves, line.tree)) problems.push(`golden: ${line.name}: the leaves are ${leaves.join('; ')}, the table ${line.tree.join('; ')}`);
  // A kill count of a golden line (none is on its boss's own row) names its boss in its sentence (the
  // review of the built work, finding 3: "1 kill" means nothing in a diary tier).
  for (const leaf of listOf(goal.leaves).filter((entry) => !entry?.soft && entry?.req?.t === 'kc')) {
    const name = data?.bossNames?.get(leaf.req.boss) ?? null;
    const said = String(leaf.reason?.params?.text ?? '');
    if (name === null || !said.includes(name)) problems.push(`golden: ${line.name}: the kill count of ${leaf.req.boss} reads "${said}", without the name ${name ?? '(none known)'}`);
  }
  if (isText(line.derived) && form === 'full' && account !== null) {
    const leaf = listOf(goal.leaves).find((entry) => entry?.req?.t === 'quest' && questKeyOf(entry.req.quest) === questKeyOf(line.derived));
    const parts = listOf(own(data?.parts, questKeyOf(line.derived)));
    const stated = parts.every((part) => plainState(account, questKeyOf(part)) !== null);
    const wanted = leaf ? ownStatus(leaf.req, account, data) : null;
    if (!leaf) problems.push(`golden: ${line.name}: no leaf of ${line.derived}`);
    else if (leaf.status !== wanted) problems.push(`golden: ${line.name}: ${line.derived} is ${leaf.status}, its parts give ${wanted}`);
    else if (stated && parts.length > 0 && leaf.status === 'unknown') problems.push(`golden: ${line.name}: ${line.derived} is not known while every part has a state`);
  }
  return problems;
}

// --- The check ---------------------------------------------------------------------------------------

const zeroFaults = () => Object.fromEntries(PROGRESS_FAULTS.map((fault) => [fault, 0]));
const groupOf = (next, id) => listOf(listOf(next?.groups).find((group) => group?.id === id)?.goals);
const isReason = (value) => isRecord(value) && typeof value.code === 'string' && typeof value.provenance === 'string';

// Every reason a value holds, wherever it stands.
function reasonsIn(value, into = []) {
  if (Array.isArray(value)) {
    for (const entry of value) reasonsIn(entry, into);
  } else if (isReason(value)) into.push(value);
  else if (isRecord(value)) for (const entry of Object.values(value)) reasonsIn(entry, into);
  return into;
}

// The status leaves give (as 5.6 rule 1 holds it): met where every one is; else unmet where one is;
// else not known. A choice that is not known may hold an unmet leaf beside an unknown one.
function agrees(status, leaves) {
  if (leaves.every((leaf) => leaf.status === 'met')) return status === 'met';
  if (status === 'met') return false;
  if (status === 'unmet') return leaves.some((leaf) => leaf.status === 'unmet');
  return leaves.some((leaf) => leaf.status === 'unknown');
}

// views: what one run answered, and what it was asked for:
//   { account, next: NextStepsView, quests: QuestsView, diaries: DiariesView, combat: CombatView,
//     details: [GoalDetail], golden: [{ line, detail }], again: [{ what, first, second }] }
//   (any of them may be left out). form: the run's label. data: progressCheckData().
// → { faults: { [fault]: n }, problems: [string], counts: { goals, leaves, golden } }
export function progressCheck(views, form, data) {
  const faults = zeroFaults();
  const problems = [];
  const counts = { goals: 0, leaves: 0, golden: 0 };
  const fault = (name, text) => {
    faults[name] += 1;
    problems.push(`${form}: ${text}`);
  };
  const { account = null, next = null, quests = null, diaries = null, combat = null, details = [], golden = [], again = [] } = views ?? {};
  const has = (name) => sectionValue(account, name) !== null;
  const caPoints = ownCaPoints(account, data);
  const status = (leaf) => ownStatus(leaf?.req, account, data) ?? leaf?.status;

  // The leaves of a list: each of the nine kinds held to the check's own answer.
  const holdLeaves = (leaves, where) => {
    for (const leaf of listOf(leaves).filter(isRecord)) {
      const mine = ownStatus(leaf.req, account, data);
      if (mine === null) continue;
      counts.leaves += 1;
      if (leaf.status !== mine) fault('statusDiffers', `${where}: ${ownWords(leaf.req)} is ${leaf.status}, the check finds it ${mine}`);
    }
  };

  // The numbers a goal states (REQ_MISSING's level, GOAL_XP, GOAL_CA_POINTS, GOAL_WHY's points).
  const holdNumbers = (goal) => {
    const skills = sectionValue(account, 'skills');
    for (const leaf of listOf(goal.leaves)) {
      const params = leaf?.reason?.params;
      if (leaf?.reason?.code !== 'REQ_MISSING' || params?.have === undefined) continue;
      const sum = (keys) => {
        const each = listOf(keys).map((key) => own(skills, key)?.level);
        return each.length > 0 && each.every(Number.isFinite) ? each.reduce((total, level) => total + level, 0) : null;
      };
      const have = leaf.req?.t === 'skill' ? own(skills, leaf.req.skill)?.level ?? null
        : leaf.req?.t === 'skillSum' ? sum(leaf.req.skills)
          : leaf.req?.t === 'combat' ? ownCombatLevel(account)
            : leaf.req?.t === 'qp' ? ownQuestPointCount(account, data) : undefined;
      if (have !== undefined && have !== params.have) fault('numberForUnknown', `${goal.id}: REQ_MISSING says ${params.have} of ${ownWords(leaf.req)}, the account has ${have}`);
    }
    for (const extra of listOf(goal.extra).filter(isReason)) {
      const { params = {} } = extra;
      if (extra.code === 'GOAL_XP') {
        const xp = own(skills, SKILL_KEYS_BY_NAME.get(params.skill))?.xp;
        if (!Number.isFinite(xp)) fault('numberForUnknown', `${goal.id}: GOAL_XP stands for ${params.skill}, whose experience is not known`);
        else if (params.xp !== Math.max(0, xpOfLevel(params.level) - xp)) fault('numberForUnknown', `${goal.id}: GOAL_XP says ${params.xp} of ${params.skill} ${params.level}, the check finds ${Math.max(0, xpOfLevel(params.level) - xp)}`);
      }
      if (extra.code === 'GOAL_CA_POINTS') {
        const threshold = thresholdOf(data, caTierNamed(params.tier));
        if (caPoints === null) fault('numberForUnknown', `${goal.id}: GOAL_CA_POINTS says ${params.points} points, which the check does not know`);
        else if (params.points !== caPoints || (threshold !== null && params.need !== threshold - caPoints)) fault('numberForUnknown', `${goal.id}: GOAL_CA_POINTS says ${params.points} and ${params.need}, the check finds ${caPoints} and ${threshold === null ? 'no threshold' : threshold - caPoints}`);
      }
    }
    if (listOf(goal.why?.params?.terms).includes('points') && caPoints === null) fault('numberForUnknown', `${goal.id}: GOAL_WHY names points the check does not know`);
  };

  // The words the line of a goal names an unmet requirement by: its own, and how far the account is
  // from it where the check knows that.
  const missingWords = (req) => {
    const words = ownWords(req);
    if (words === null) return null;
    const skills = sectionValue(account, 'skills');
    const levels = req.t === 'skillSum' ? listOf(req.skills).map((key) => own(skills, key)?.level) : [];
    const have = req.t === 'skill' ? own(skills, req.skill)?.level
      : req.t === 'skillSum' ? (levels.length > 0 && levels.every(Number.isFinite) ? levels.reduce((total, level) => total + level, 0) : null)
        : req.t === 'combat' ? ownCombatLevel(account)
          : req.t === 'qp' ? ownQuestPointCount(account, data) : null;
    if (Number.isFinite(have)) return `${words} (you have ${grouped(have)})`;
    const threshold = req.t === 'ca' ? thresholdOf(data, caTierNamed(req.tier)) : null;
    if (threshold === null || caPoints === null) return words;
    const left = threshold - caPoints;
    return `${words} (${grouped(left)} more ${left === 1 ? 'point' : 'points'})`;
  };

  // One goal: its leaves against each other and against the check, its line, its group.
  const holdGoal = (goal, group, { listed }) => {
    counts.goals += 1;
    const leaves = listOf(goal.leaves).filter(isRecord);
    const hard = leaves.filter((leaf) => !leaf.soft);
    const soft = leaves.filter((leaf) => leaf.soft);

    // contradiction: a key met and not met; a status the leaves do not give.
    const met = new Set(leaves.filter((leaf) => leaf.status === 'met').map((leaf) => leaf.key));
    for (const leaf of leaves) if (leaf.status !== 'met' && met.has(leaf.key)) fault('contradiction', `${goal.id}: the leaf ${leaf.key} is met and ${leaf.status}`);
    if (!agrees(goal.status, hard)) fault('contradiction', `${goal.id}: its status ${goal.status} is not what its leaves give`);
    if (goal.soft === null ? soft.length > 0 : !agrees(goal.soft, soft)) fault('contradiction', `${goal.id}: its advice ${goal.soft} is not what its leaves give`);

    holdLeaves(leaves, goal.id);

    // unmetUnsaid: every hard requirement the check finds unmet is named by GOAL_MISSING, where the line
    // lists it: a leaf outside every choice by its words; a choice that is not met (the leaves of one
    // `choice`, the review of the built work, finding 2) as one, unmet where the check finds every
    // alternative unmet (one of its leaves unmet), by the choice's words.
    const units = [];
    for (const leaf of hard) {
      const key = isRecord(leaf.choice) ? leaf.choice.key : null;
      const last = units.at(-1);
      if (key !== null && last?.key === key) last.leaves.push(leaf);
      else units.push({ key, leaves: [leaf], choice: key === null ? null : leaf.choice });
    }
    const unitStatus = (unit, of) => {
      if (unit.choice === null) return of(unit.leaves[0]);
      const alts = new Map();
      for (const leaf of unit.leaves) alts.set(leaf.choice.alt, [...(alts.get(leaf.choice.alt) ?? []), of(leaf)]);
      const each = [...alts.values()].map((statuses) => (statuses.includes('unmet') ? 'unmet' : statuses.every((one) => one === 'met') ? 'met' : 'unknown'));
      return each.includes('met') ? 'met' : each.every((one) => one === 'unmet') ? 'unmet' : 'unknown';
    };
    const said = units.filter((unit) => (unit.choice === null ? unit.leaves[0].status : unit.choice.status) === 'unmet');
    const mine = units.filter((unit) => unitStatus(unit, status) === 'unmet');
    if (mine.length > 0) {
      const params = goal.line?.params ?? {};
      const items = listOf(params.items);
      for (const unit of mine) {
        const at = said.indexOf(unit);
        const own = unit.choice === null ? missingWords(unit.leaves[0].req) : unit.choice.text;
        const words = own ?? unit.leaves[0].key;
        if (goal.line?.code !== 'GOAL_MISSING' || at === -1) fault('unmetUnsaid', `${goal.id}: ${words} is unmet and its line does not name it`);
        else if (at < PROGRESS_RULES.listShown ? own !== null && items[at] !== own : (params.more ?? 0) < said.length - PROGRESS_RULES.listShown) {
          fault('unmetUnsaid', `${goal.id}: GOAL_MISSING does not name ${words} where it stands`);
        }
      }
    }

    // nowWithGap: Do now with a leaf that is not met.
    if (group === 'now') {
      for (const leaf of leaves) if (status(leaf) !== 'met') fault('nowWithGap', `${goal.id}: it stands in now with ${ownWords(leaf.req) ?? leaf.key} ${status(leaf)}`);
    }

    if (!listed) return;
    const done = doneOf(goal);
    // nowStateUnknown: a goal whose done state the check cannot know among the steps to do.
    if ((STEP_GROUPS.includes(group) || listOf(next?.top).includes(goal.id)) && done === null) fault('nowStateUnknown', `${goal.id}: it stands in ${group} and the check cannot say whether it is done`);
    // doneListed: a listed goal the check finds done.
    if (done === true) fault('doneListed', `${goal.id}: it is done and stands in ${group}`);
    // A goal the check finds not done stands among the steps, not under State not known (D12; the
    // review of the built work, finding 10: Barrows gloves without Recipe for Disaster).
    if (done === false && group === 'unknown') fault('statusDiffers', `${goal.id}: it stands in unknown, and the check finds it not done`);
    holdNumbers(goal);
  };

  // → whether a listed goal is done by the check: true, false, null (not known) or undefined (a goal the
  // check does not judge: a boss, a skill, the Slayer task, a milestone it cannot answer).
  const doneOf = (goal) => {
    if (goal.type === 'quest') {
      const state = ownQuestState(account, goal.title, data);
      return state === null ? null : state === 'FINISHED';
    }
    if (goal.type === 'diary') {
      const area = String(goal.wikiPage ?? '').replace(/\s+diary$/i, '');
      return ownDiaryDone(account, area, String(goal.id).split(':').at(-1));
    }
    if (goal.type === 'ca') {
      const tier = caTierNamed(goal.requires?.tier);
      const threshold = thresholdOf(data, tier);
      return caPoints === null || threshold === null ? null : caPoints >= threshold;
    }
    if (goal.type === 'unlock') {
      const id = String(goal.id).replace(/^unlock:/, '');
      if (markedBy(account, `${MILESTONE_MARK}${id}`)) return true;
      const found = ownMilestoneDone(account, id, data);
      // A milestone is had by its `have`, which the check reads by its own lookup of item names: it
      // calls one done only by its mark, not had only where what of its requirement holds for good is
      // unmet (finding 10), and not known only where its own answer is not known.
      return found === null ? null : found === false ? false : undefined;
    }
    return undefined;
  };

  // Next steps.
  if (isRecord(next)) {
    if (isRecord(next.pinned)) holdGoal(next.pinned, 'pinned', { listed: true });
    for (const group of GROUPS) for (const goal of groupOf(next, group).filter(isRecord)) holdGoal(goal, group, { listed: true });

    // typeCap: the first ten.
    const steps = new Map(STEP_GROUPS.flatMap((group) => groupOf(next, group).map((goal) => [goal.id, { ...goal, group }])));
    const top = listOf(next.top);
    for (const id of top) if (!steps.has(id)) fault('typeCap', `the first ten hold ${id}, which is no step to do`);
    const perType = new Map();
    for (const id of top) perType.set(steps.get(id)?.type, (perType.get(steps.get(id)?.type) ?? 0) + 1);
    for (const [type, count] of perType) if (count > PROGRESS_RULES.perType) fault('typeCap', `the first ten hold ${count} goals of the type ${type}`);
    for (const type of PROGRESS_RULES.seats) {
      const groups = PROGRESS_RULES.seatGroups[type];
      const reachable = [...steps.values()].some((goal) => goal.type === type && groups.includes(goal.group));
      if (reachable && !top.some((id) => steps.get(id)?.type === type)) fault('typeCap', `the first ten hold no goal of the type ${type}, which has one in ${groups.join(' or ')}`);
    }
  }

  // The pages of goals.
  for (const detail of listOf(details).filter(isRecord)) {
    if (isRecord(detail.goal)) holdGoal(detail.goal, detail.goal.group ?? null, { listed: false });
    holdLeaves(detail.panel?.requirements, `the page of ${detail.goal?.id}`);
  }

  // The Quests tab: each quest's state, and the totals.
  if (isRecord(quests)) {
    for (const row of listOf(quests.rows).filter(isRecord)) {
      const state = ownQuestState(account, row.name, data);
      if ((row.state ?? null) !== state) fault('statusDiffers', `the Quests tab: ${row.name} is ${row.state ?? 'not known'}, the check finds ${state ?? 'not known'}`);
    }
    const { finished = null, qp = null } = quests.totals ?? {};
    const anyState = has('quests') || Object.keys(isRecord(account?.manual?.quests) ? account.manual.quests : {}).length > 0;
    if (!anyState && (finished !== null || qp !== null)) fault('numberForUnknown', 'the Quests tab counts quests while no quest has a state');
    if (isRecord(finished)) {
      // A part counts through its parent where the tab lists the parent; a miniquest of the quest list
      // is no quest of the count (the review of the built work, finding 14).
      const names = new Set(listOf(quests.rows).map((row) => questKeyOf(row?.name)));
      const counted = listOf(quests.rows).filter((row) => !(isText(row?.parent) && names.has(questKeyOf(row.parent))) && !(data?.miniKeys?.has(questKeyOf(row?.name)) ?? false));
      const states = counted.map((row) => ownQuestState(account, row.name, data));
      const value = states.filter((state) => state === 'FINISHED').length;
      if (finished.exact === true && states.includes(null)) fault('numberForUnknown', `the Quests tab says exactly ${finished.value} finished, a lower bound by the check`);
      if (finished.value !== value) fault('numberForUnknown', `the Quests tab says ${finished.value} finished, the check counts ${value}`);
    }
    if (isRecord(qp)) {
      const bounds = ownQuestPoints(account, data);
      if (bounds === null) fault('numberForUnknown', `the Quests tab says ${qp.value} quest points, which the check cannot work out`);
      else {
        if (qp.exact === true && bounds.upper !== bounds.lower) fault('numberForUnknown', `the Quests tab says exactly ${qp.value} quest points, a lower bound by the check`);
        if (qp.value !== bounds.lower) fault('numberForUnknown', `the Quests tab says ${qp.value} quest points, the check finds ${bounds.lower}`);
      }
    }
  }

  // The Achievement Diaries tab: each tier's done state and requirements; no tier closest that is not
  // known not done.
  if (isRecord(diaries)) {
    for (const area of listOf(diaries.areas).filter(isRecord)) {
      for (const tier of listOf(area.tiers).filter(isRecord)) {
        const done = ownDiaryDone(account, area.area, tier.tier);
        const shown = tier.done ?? null;
        if (has('diaries') && shown !== done) fault('statusDiffers', `the Diaries tab: ${area.area} ${tier.tier} is ${shown}, the check finds ${done}`);
        if (!has('diaries') && shown !== null && !(shown === true && done === true)) fault('numberForUnknown', `the Diaries tab: ${area.area} ${tier.tier} is ${shown} without the diaries and without its mark`);
        holdLeaves(tier.requirements, `the Diaries tab: ${area.area} ${tier.tier}`);
      }
    }
    for (const entry of listOf(diaries.closest).filter(isRecord)) {
      if (ownDiaryDone(account, entry.area, entry.tier) !== false) fault('nowStateUnknown', `the Diaries tab: ${entry.area} ${entry.tier} is closest and the check does not find it not done`);
    }
  }

  // The Combat Achievements tab: the points and the tiers as the check works them out; nothing of them
  // without the section.
  if (isRecord(combat)) {
    if (!has('ca')) {
      if (combat.points !== null && combat.points !== undefined) fault('numberForUnknown', `the Combat Achievements tab says ${combat.points} points without the section`);
      for (const tier of listOf(combat.tiers)) if (tier?.completed !== null && tier?.completed !== undefined) fault('numberForUnknown', `the Combat Achievements tab says ${tier.completed} ${tier.name} tasks done without the section`);
    } else {
      if ((combat.points ?? null) !== caPoints) fault('numberForUnknown', `the Combat Achievements tab says ${combat.points} points, the check finds ${caPoints}`);
      const section = sectionValue(account, 'ca');
      for (const tier of listOf(combat.tiers).filter(isRecord)) {
        const row = listOf(section.tiers).find((entry) => lower(entry?.name) === lower(tier.name));
        const completed = isWhole(row?.completed) ? row.completed : null;
        if ((tier.completed ?? null) !== completed) fault('numberForUnknown', `the Combat Achievements tab says ${tier.completed} ${tier.name} tasks done, the sync ${completed}`);
        const threshold = thresholdOf(data, caTierNamed(tier.name));
        const reached = caPoints === null || threshold === null ? null : caPoints >= threshold;
        if ((tier.reached ?? null) !== reached) fault('statusDiffers', `the Combat Achievements tab: ${tier.name} is reached ${tier.reached}, the check finds ${reached}`);
      }
    }
  }

  // No number of the Combat Achievements anywhere without the section, nor a count of tasks left
  // without the task list.
  const tasksKnown = has('ca') && listOf(sectionValue(account, 'ca')?.tiers).every((tier) => Array.isArray(tier?.tasks));
  for (const said of reasonsIn([next, combat, listOf(details).map((detail) => detail?.panel ?? null)])) {
    if (!has('ca') && CA_NUMBER_CODES.includes(said.code)) fault('numberForUnknown', `${said.code} stands without the Combat Achievements`);
    else if (!tasksKnown && said.code === 'CA_GROUP_LEFT') fault('numberForUnknown', 'CA_GROUP_LEFT stands without the task list');
  }

  // The same input twice.
  for (const pair of listOf(again).filter(isRecord)) {
    if (JSON.stringify(pair.first) !== JSON.stringify(pair.second)) fault('notDeterministic', `${pair.what} answered differently for the same input`);
  }

  // The golden table.
  for (const { line, detail } of listOf(golden).filter(isRecord)) {
    counts.golden += 1;
    for (const problem of goldenProblems(line, detail, { account, form: form.split(' ').at(-1), data })) fault('golden', problem);
  }
  return { faults, problems, counts };
}

// --- The pass ------------------------------------------------------------------------------------------

// The goals of a NextStepsView whose page the pass opens: the first ten, the first PAGES_PER_GROUP of
// each group, and the first of each type (the pinned task's among them).
function pageIds(next) {
  const all = [...(isRecord(next?.pinned) ? [next.pinned] : []), ...GROUPS.flatMap((group) => groupOf(next, group))].filter(isRecord);
  return distinct([
    ...listOf(next?.top),
    ...GROUPS.flatMap((group) => groupOf(next, group).slice(0, PAGES_PER_GROUP).map((goal) => goal.id)),
    ...GOAL_TYPES.map((type) => all.find((goal) => goal.type === type)?.id).filter(isText),
  ]);
}

// engines: the app's engines over the seeded cache of the dry run. store: { set(account) }, which makes
// an account the one the engines' store hands out (and no other). options:
//   runs      from progressRuns() (or [ownRun(account)] for an account file)
//   data      from progressCheckData()
//   at        when the accounts were synced
//   requests  () → the requests the datasets attempted so far
//   golden    whether the golden table is checked (true by default)
// → { stats, problems }: stats.progress of dryRunReport(), and one line per fault, for a log.
// Per run: progress(), progress() again, quests(), diaries(), combat(), goal() for every step pageIds()
// names and for the golden lines; then the account stored again with more experience in three skills
// and progress() again, held to the check too; then the account as it was stored once more (a new
// object), and the four answers asked for again, which must be the first ones.
export async function measureProgressPass(engines, store, options = {}) {
  const { runs = [], data, at = Date.now(), requests = () => 0, golden = true } = options;
  const started = performance.now();
  const faults = zeroFaults();
  const problems = [];
  const ms = Object.fromEntries(TIMES.map(([key]) => [key, 0]));
  const goals = { listed: 0, byGroup: Object.fromEntries(GROUPS.map((group) => [group, 0])), byType: Object.fromEntries(GOAL_TYPES.map((type) => [type, 0])) };
  let panels = 0;
  let leaves = 0;
  let goldenChecked = 0;

  // One call into the engines, timed under `key`; one that throws is the fault `threw` and answers null.
  const ask = async (where, key, work) => {
    const from = performance.now();
    try {
      return await work();
    } catch (error) {
      faults.threw += 1;
      problems.push(`${where}: threw: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    } finally {
      if (key !== null) ms[key] = Math.max(ms[key], performance.now() - from);
    }
  };
  const add = (checked) => {
    for (const fault of PROGRESS_FAULTS) faults[fault] += checked.faults[fault];
    problems.push(...checked.problems);
    leaves += checked.counts.leaves;
    goldenChecked += checked.counts.golden;
  };

  for (const run of listOf(runs)) {
    const account = run.account ?? progressAccount(run.bank, run.form, at, { questNames: data?.questNames, enumNames: data?.enumNames });
    const id = account.id;
    const where = (call) => `${run.label}: ${call}`;
    store.set(account);
    const next = await ask(where('progress()'), 'first', () => engines.progress(id));
    if (!isRecord(next)) {
      if (next === null) problems.push(`${where('progress()')}: no NextStepsView`);
      continue;
    }
    const first = JSON.stringify(next);
    const nextAgain = await ask(where('progress() again'), 'again', () => engines.progress(id));
    const quests = await ask(where('quests()'), 'quests', () => engines.quests(id));
    const diaries = await ask(where('diaries()'), 'diaries', () => engines.diaries(id));
    const combat = await ask(where('combat()'), 'combat', () => engines.combat(id));

    for (const group of GROUPS) {
      const listed = groupOf(next, group);
      goals.byGroup[group] += listed.length;
      goals.listed += listed.length;
      for (const goal of listed) if (Object.hasOwn(goals.byType, goal?.type)) goals.byType[goal.type] += 1;
    }
    if (isRecord(next.pinned)) {
      goals.listed += 1;
      goals.byType.slayer += 1;
    }

    const details = [];
    for (const goalId of pageIds(next)) {
      const detail = await ask(where(`goal(${goalId})`), 'goal', () => engines.goal(id, goalId));
      if (isRecord(detail)) details.push(detail);
      else if (detail === null) problems.push(`${where(`goal(${goalId})`)}: no page`);
    }
    const goldenPairs = [];
    if (golden) {
      for (const line of PROGRESS_GOLDEN) {
        const goalId = goldenGoalId(line, { quests, diaries });
        const detail = goalId === null ? null : await ask(where(`goal(${goalId})`), 'goal', () => engines.goal(id, goalId));
        goldenPairs.push({ line, detail });
      }
    }
    panels += details.length + goldenPairs.filter((pair) => isRecord(pair.detail)).length;

    // A new sync with more experience, held to the check with the account it was made for.
    const later = withMoreExperience(account);
    store.set(later);
    const resynced = await ask(where('progress() after a new sync'), 'resync', () => engines.progress(id));
    // The same input once more: the account as it was stored first, as a new object.
    store.set(structuredClone(account));
    const again = [
      { what: 'progress() again', first: JSON.parse(first), second: nextAgain },
      { what: 'progress() from the same account once more', first: JSON.parse(first), second: await ask(where('progress() once more'), null, () => engines.progress(id)) },
      { what: 'quests() from the same account once more', first: quests, second: await ask(where('quests() once more'), null, () => engines.quests(id)) },
      { what: 'diaries() from the same account once more', first: diaries, second: await ask(where('diaries() once more'), null, () => engines.diaries(id)) },
      { what: 'combat() from the same account once more', first: combat, second: await ask(where('combat() once more'), null, () => engines.combat(id)) },
    ];

    add(progressCheck({ account, next, quests, diaries, combat, details, golden: goldenPairs, again }, run.label, data));
    if (isRecord(resynced)) add(progressCheck({ account: later, next: resynced }, `${run.label} after a new sync`, data));
  }

  const stats = {
    runs: listOf(runs).length,
    goals,
    panels,
    leaves,
    faults,
    golden: { checked: goldenChecked },
    requests: requests(),
    ms: { ...ms, pass: performance.now() - started },
  };
  return { stats, problems };
}

// --- The report and the verdict ------------------------------------------------------------------------

// progress: stats.progress. line(label, value): the report's own line writer. Every line begins
// "progress".
export function progressReportLines(progress, line) {
  line('progress runs', progress.runs);
  line('progress goals listed', progress.goals?.listed);
  for (const group of GROUPS) line(`progress goals in ${group}`, progress.goals?.byGroup?.[group]);
  for (const type of GOAL_TYPES) line(`progress goals of type ${type}`, progress.goals?.byType?.[type]);
  line('progress panels built', progress.panels);
  line('progress leaves checked', progress.leaves);
  for (const fault of PROGRESS_FAULTS) line(`progress ${REPORT_LABELS[fault]}`, progress.faults?.[fault]);
  line('progress golden lines checked', progress.golden?.checked);
  line('progress requests attempted', progress.requests);
  for (const [key, label] of TIMES) line(`progress ms slowest ${label}`, progress.ms?.[key]);
  line('progress ms the pass', progress.ms?.pass);
}

// → why the progress pass fails, one line per reason; [] for a pass that is sound.
export function progressVerdict(progress) {
  const why = [];
  const said = (count, words) => {
    if (count > 0) why.push(`the progress pass: ${plural(count, words)}`);
  };
  for (const fault of PROGRESS_FAULTS) said(progress.faults?.[fault] ?? 0, FAULT_LABELS[fault]);
  if ((progress.golden?.checked ?? 0) === 0) why.push('the progress pass: no golden line was checked');
  said(progress.requests ?? 0, ['request was attempted', 'requests were attempted']);
  for (const [key, label] of TIMES) {
    const ms = progress.ms?.[key];
    if (typeof ms !== 'number' || !Number.isFinite(ms)) why.push(`the progress pass: the slowest ${label} was not measured`);
    else if (ms > PROGRESS_BUDGETS_MS[key]) why.push(`the progress pass: the slowest ${label} took ${Number.isInteger(ms) ? ms : ms.toFixed(1)} ms, the budget is ${PROGRESS_BUDGETS_MS[key]}`);
  }
  return why;
}
