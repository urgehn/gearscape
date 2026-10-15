// The route pass of the dry run (scripts/dry-run.mjs; Getting there, task 8): every boss, every
// Slayer task and every monster the row "Killing" offers, through engines.travel() for five
// forms of the account "Test Main", each view held against a check of this script's own.
//
// The check (travelCheck) reads the table of transport methods, the saved pages and the account
// itself, and asks the route code (src/shared/travel/route.js, travel.js, transports.js) for
// nothing but the view it checks. It finds the rows a way's links and codes name by a plain
// lookup of the table's `links`, turns item names into ids by its own lookup of the saved item
// index, and evaluates a requirement with evaluateReq() of the app, the one function of the
// requirement model. The ways and the places of a page are read with the app's readers of task 1
// (sections.js, places.js, bossPage.js), the same the views are built from: a mistake there is
// for their own tests, the route code's mistakes are for this one.
//
// It prints counts and times only, never a name of the account or an item it holds; a line of
// `problems` names the run and the way, and for a synthetic bank that is fixture data.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { applyPartial, emptyAccount, isUnlockId } from '../src/shared/account.js';
import { parseBossPage } from '../src/shared/bosses/bossPage.js';
import { evaluateReq } from '../src/shared/requirements/evaluate.js';
import { SKILL_KEYS, xpForLevel } from '../src/shared/skills.js';
import { buildTaskLookups, currentTask, resolveTask, tidyTaskName } from '../src/shared/slayer/taskName.js';
import { parseLocLines, parseLocationTables, placeKey } from '../src/shared/travel/places.js';
import { parseWays, transportSection } from '../src/shared/travel/sections.js';
import { testAccount } from './smoke-profile.mjs';

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/shared/data');

// The five forms of the account every subject is run for (plan task 8, behaviour 1):
//   asItStands        testAccount() as it is: the bank, the levels of the bank, every quest of the
//                     fixtures finished but one, no diaries section, no Slayer task
//   noQuests          the same without a quests section: no quest is known
//   noDiaries         the same with a diaries section in which no tier of any diary is done (the
//                     account as it stands has no diaries section, so its diaries are not known)
//   questsNotStarted  the same with Desert Treasure I and Fairytale II - Cure a Queen not started
//   konar             the same on a task from Konar: a Slayer run's category, with her area set to
//                     the first place of the task's table (else of its monster pages); a boss run's
//                     boss as a boss task
export const TRAVEL_FORMS = Object.freeze(['asItStands', 'noQuests', 'noDiaries', 'questsNotStarted', 'konar']);
// The one form of a run for an account file: the account as it is.
export const OWN_FORM = 'own';
export const KONAR = 'Konar quo Maten';
const NOT_STARTED = Object.freeze(['Desert Treasure I', 'Fairytale II - Cure a Queen']);
const DIARY_AREAS = Object.freeze([
  'Ardougne', 'Desert', 'Falador', 'Fremennik', 'Kandarin', 'Karamja', 'Kourend & Kebos', 'Lumbridge & Draynor', 'Morytania', 'Varrock', 'Western Provinces', 'Wilderness',
]);
const DIARY_TIERS = Object.freeze(['easy', 'medium', 'hard', 'elite']);
// Invented figures of a task from Konar. The pass reads none of them.
const KONAR_FIGURES = Object.freeze({ amount: 87, initialAmount: 130, points: 120, streak: 14 });

// The most the pass may take, in milliseconds: the slowest view, and the whole pass.
export const TRAVEL_BUDGETS_MS = Object.freeze({ slowestView: 20, pass: 30000 });
// The share of the ways of the pages read that name a method, in whole percent, under which the
// pass fails: as task 3's behaviour 6 measures it, on the saved sections and, once they are saved,
// the place pages, rounded down. Task 3 measured 69 % on the strategy sections alone (193 of 276
// ways); with the place and monster pages of R3 saved (2026-10-15) the pass reads 696 of 1,222
// ways on 235 pages that name a method, 56.96 %: most of the rest walk or describe the entrance.
export const COVERAGE_FLOOR = 56;

// The faults of a view, in the order the report and the verdict name them.
export const TRAVEL_FAULTS = Object.freeze([
  'notOpen', 'metNotMet', 'dropped', 'noDestination', 'connectorsOnly', 'noPlace', 'notOfData', 'lockedMet', 'lockedNotUnmet', 'konar', 'badKey', 'wayNotFound',
]);
const FAULT_LABELS = Object.freeze({
  notOpen: ['suggested way not open', 'suggested ways not open'],
  metNotMet: ['method shown as met is not met', 'methods shown as met are not met'],
  dropped: ['method was dropped from a way', 'methods were dropped from a way'],
  noDestination: ['destination is missing', 'destinations are missing'],
  connectorsOnly: ['suggestion names connectors only', 'suggestions name connectors only'],
  noPlace: ['subject shows no place the data has', 'subjects show no place the data has'],
  notOfData: ['place is no place of the data', 'places are no place of the data'],
  lockedMet: ['locked way is met', 'locked ways are met'],
  lockedNotUnmet: ['way not known or not checked is folded as locked', 'ways not known or not checked are folded as locked'],
  konar: ['Konar run shows another number of places outside its fold', 'Konar runs show another number of places outside their fold'],
  badKey: ['key is no UNLOCK_ID', 'keys are no UNLOCK_ID'],
  wayNotFound: ['way is not found on its page', 'ways are not found on their page'],
});
const REPORT_LABELS = Object.freeze({
  notOpen: 'suggested ways not open',
  metNotMet: 'methods shown as met that are not met',
  dropped: 'methods dropped from a way',
  noDestination: 'destinations missing',
  connectorsOnly: 'suggestions of connectors only',
  noPlace: 'subjects without a place the data has',
  notOfData: 'places that are no place of the data',
  lockedMet: 'locked ways that are met',
  lockedNotUnmet: 'unknown or notChecked ways folded as locked',
  konar: 'Konar runs with another number of places outside the fold',
  badKey: 'keys that are no UNLOCK_ID',
  wayNotFound: 'ways not found on their page',
});
const STATUSES = Object.freeze(['met', 'unknown', 'notChecked', 'unmet']);
const KINDS = Object.freeze(['spell', 'item', 'system', 'minigame', 'poh', 'other']);

const FAIRY_RING = 'system:fairy ring';
const HOUSE_TABLET = 'teleport to house (tablet)';
const TABLET = / \(tablet\)$/i;
const RAID_MODE = /^(.+): [^:]+ Mode$/;
const BOSS_PREFIX = 'boss:';
const SLAYER_PREFIX = 'slayer:';
const ITEM_SECTIONS = ['bank', 'inventory', 'equipment', 'storage'];
const CONTAINERS = ['bank', 'inventory', 'equipment'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const distinct = (values) => [...new Set(values)];
const plural = (count, [one, many]) => `${count} ${count === 1 ? one : many}`;
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The words of a part and of a destination as this check compares them: lower case, one kind of apostrophe.
const plainWords = (text) => (typeof text === 'string' ? text.toLowerCase().replace(/[‘’]/g, "'") : '');
// A link target or a page title as a title: '_' as a space, without its '#' part, single spaces.
const tidyTitle = (text) => String(text ?? '').replace(/_/g, ' ').replace(/#.*$/s, '').replace(/\s+/g, ' ').trim();
// How the wiki compares titles: the first letter in any case.
const titleKey = (text) => {
  const title = tidyTitle(text);
  return title === '' ? '' : title.charAt(0).toLowerCase() + title.slice(1);
};
const capitalTitle = (text) => {
  const title = tidyTitle(text);
  return title.charAt(0).toUpperCase() + title.slice(1);
};
// Whether a requirement of the table asks for nothing.
const asksNothing = (req) => req === null || req === undefined || (req.t === 'all' && listOf(req.of).every(asksNothing));
const allOf = (parts) => {
  const real = parts.filter((part) => !asksNothing(part));
  return real.length === 0 ? { t: 'all', of: [] } : real.length === 1 ? real[0] : { t: 'all', of: real };
};

// → { transports, travelPages }: the two tables of Getting there as a script gets them.
export function readTravelTables(dir = DATA_DIR) {
  const read = (file) => JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
  return { transports: read('transports.json'), travelPages: read('travel-pages.json') };
}

// --- The accounts ---------------------------------------------------------------------------------

// The diaries section of the form noDiaries: every area, no tier done.
const noDiaryDone = () => Object.fromEntries(DIARY_AREAS.map((area) => [area, Object.fromEntries(DIARY_TIERS.map((tier) => [tier, false]))]));

// The Slayer section of a run of the form konar, as the exporter writes a task from her.
function konarTask(run) {
  const boss = run.kind === 'boss';
  return {
    task: boss ? 'Boss' : run.category,
    ...KONAR_FIGURES,
    location: boss ? null : run.area ?? null,
    bossName: boss ? run.name : null,
    master: KONAR,
    unlocks: {},
    autoKill: {},
  };
}

// bankName: one of the synthetic banks. at: when the account was synced. run: a run of
// travelRuns(). → the account "Test Main" of the run's form, built from an empty one on every call
// and never from the account of another run; held in memory only.
export function travelAccount(bankName, at, run) {
  const form = run?.form;
  if (!TRAVEL_FORMS.includes(form)) throw new Error(`no form "${form}" of the travel pass; the forms are ${TRAVEL_FORMS.join(', ')}`);
  const partial = testAccount(bankName, at, {
    ...(form === 'noDiaries' ? { diaries: noDiaryDone() } : {}),
    ...(form === 'questsNotStarted' ? { openQuests: [...NOT_STARTED] } : {}),
    ...(form === 'konar' ? { slayer: konarTask(run) } : {}),
  });
  if (form === 'noQuests') delete partial.sections.quests;
  return applyPartial(emptyAccount('rsn:test main', 'Test Main'), partial, at).account;
}

// --- The runs -------------------------------------------------------------------------------------

// bosses: [{ key, name }], the rows of the boss table. entries: [{ category, monsterPages: [title],
// area: string|null }], the entries of the Slayer catalogue; area: the place a task from Konar is
// assigned to in the form konar, null where the data has none or the task's name does not lead to
// the category. forms: the forms to run (TRAVEL_FORMS, or [OWN_FORM] for an account file).
// → [{ form, kind: 'boss'|'task', activityId, monster, name, category, area }], in a fixed order:
//   per form every boss, then per entry the task without a monster and once with each of its
//   monster pages picked. area: only on a task run of the form konar.
export function travelRuns({ bosses = [], entries = [], forms = TRAVEL_FORMS } = {}) {
  const runs = [];
  for (const form of forms) {
    for (const boss of listOf(bosses).filter((each) => isText(each?.key))) {
      runs.push({ form, kind: 'boss', activityId: `${BOSS_PREFIX}${boss.key}`, monster: null, name: boss.name ?? boss.key, category: null, area: null });
    }
    for (const entry of listOf(entries).filter((each) => isText(each?.category))) {
      const area = form === 'konar' && isText(entry.area) ? entry.area : null;
      const run = { form, kind: 'task', activityId: `${SLAYER_PREFIX}${entry.category.toLowerCase()}`, name: entry.category, category: entry.category, area };
      runs.push({ ...run, monster: null });
      for (const page of listOf(entry.monsterPages).filter(isText)) runs.push({ ...run, monster: page });
    }
  }
  return runs;
}

// --- What the check reads -------------------------------------------------------------------------

// tables: the curated tables (bossKeys, transports, slayerTaskAliases). values: the dataset values
// of the dry run, by name. entries: [{ category, taskPage, monsterPages: [title] }], the Slayer
// catalogue's entries.
// → what travelCheck() reads, with nothing the engines built:
//   { table, rows: Map<id, row>, byLink: Map<titleKey, id>, fairyCodes: Map<code, entry>, codesRead,
//     itemIds(entry) → [id], sectionOf(page) → { ways, total } | null, bossPlaces(key) → Set<placeKey>,
//     taskPlaces(category, monster) → Set<placeKey>, firstPlace(category) → string|null,
//     konarFor(category) → boolean, bossOfPage: Map<strategy page, bossKey> }
//   The caller hands each view's account and the area of its run beside it: travelCheck(view,
//   { ...data, account, area }).
export function travelCheckData(tables, values, { entries = [] } = {}) {
  const table = tables?.transports ?? null;
  const rows = new Map();
  const byLink = new Map();
  for (const row of listOf(table?.methods).filter(isObject)) {
    if (!isText(row.id) || rows.has(row.id)) continue;
    rows.set(row.id, row);
    for (const link of listOf(row.links).filter(isText)) if (!byLink.has(titleKey(link))) byLink.set(titleKey(link), row.id);
  }
  const fairyCodes = new Map(listOf(table?.fairyCodes).filter((entry) => isText(entry?.code)).map((entry) => [entry.code.toUpperCase(), entry]));

  // The item rows of the saved item index, by name and by page: an entry is every item of its
  // name, else every item of the page of that name, without the items its `except` names.
  const byName = new Map();
  const byPage = new Map();
  const add = (map, key, id) => {
    if (!map.has(key)) map.set(key, []);
    if (!map.get(key).includes(id)) map.get(key).push(id);
  };
  for (const row of listOf(values?.['item-index']?.rows)) {
    if (!isObject(row) || !Array.isArray(row.ids)) continue;
    for (const id of row.ids) {
      if (isText(row.name)) add(byName, lower(row.name), id);
      if (isText(row.page)) add(byPage, lower(row.page), id);
    }
  }
  const named = (name) => byName.get(lower(name)) ?? [];
  const itemIds = (entry) => {
    if (!isText(entry?.item)) return [];
    const excepted = new Set(listOf(entry.except).filter(isText).flatMap(named));
    const ids = named(entry.item);
    return (ids.length > 0 ? ids : byPage.get(lower(entry.item)) ?? []).filter((id) => !excepted.has(id));
  };

  // The wikitext of every page the views can take a route from: the task pages, then the gear
  // pages (a gear page of the same title wins, as in the app), and the travel sections of the
  // travel pages under their titles and every title that led to them.
  const texts = new Map();
  for (const value of [values?.['slayer-tasks'], values?.['gear-tables']]) {
    for (const [title, page] of Object.entries(isObject(value?.pages) ? value.pages : {})) {
      if (typeof page?.content === 'string') texts.set(capitalTitle(title), page.content);
    }
  }
  const travel = new Map();
  for (const entry of Object.values(isObject(values?.['travel-pages']?.pages) ? values['travel-pages'].pages : {}).filter(isObject)) {
    for (const title of [entry.title, ...listOf(entry.asked)].filter(isText).map(capitalTitle)) if (!travel.has(title)) travel.set(title, entry);
  }
  const sections = new Map();
  const sectionOf = (page) => {
    const title = capitalTitle(page);
    if (!sections.has(title)) {
      let body = null;
      if (texts.has(title)) body = transportSection(texts.get(title))?.body ?? null;
      else if (isObject(travel.get(title)?.section)) body = travel.get(title).section.body;
      // The app reads a condition's quest by its link alone (it holds no list of quest names).
      const parsed = typeof body === 'string' ? parseWays(body, { quests: null }) : null;
      sections.set(title, parsed === null ? null : { ways: [...listOf(parsed.lead), ...listOf(parsed.ways)], total: listOf(parsed.lead).length + listOf(parsed.ways).length });
    }
    return sections.get(title);
  };

  // The LocLines of a monster page the travel pages hold, as places.
  const linesOf = (page) => {
    const entry = travel.get(capitalTitle(page));
    return entry ? parseLocLines(listOf(entry.locLines).filter((text) => typeof text === 'string').join('\n')) : [];
  };

  // The places of a boss: every line of its rows on the page Boss (D13); a mode of a raid without
  // a line of its own has its base raid's.
  const bossRows = typeof values?.['boss-pages']?.boss?.content === 'string' ? parseBossPage(values['boss-pages'].boss.content) : [];
  const bossTable = listOf(tables?.bossKeys?.rows).filter(isObject);
  const linesOfBoss = (row) => {
    const wanted = listOf(row?.bossPageNames);
    return bossRows.filter((pageRow) => listOf(pageRow.names).some((name) => wanted.includes(name)))
      .flatMap((pageRow) => listOf(pageRow.locations))
      .filter((line) => !Array.isArray(line.for) || line.for.some((name) => wanted.includes(name)));
  };
  const bossPlaces = (key) => {
    const row = bossTable.find((each) => each.key === key) ?? null;
    let lines = linesOfBoss(row);
    const base = RAID_MODE.exec(row?.name ?? '')?.[1];
    if (lines.length === 0 && base) lines = linesOfBoss(bossTable.find((each) => each.name === base));
    return new Set(lines.map(placeKey));
  };

  // The places of a Slayer task: the rows of its task page's location tables, else the LocLines of
  // its monster pages; with a monster picked, the task's rows and that monster's LocLines, and for
  // a task without rows whose picked monster lists no place, its fellows' LocLines, which the view
  // shows with PLACE_FROM_OTHER_MONSTERS (review of 2026-10-15, finding 8).
  const byCategory = new Map(listOf(entries).filter((entry) => isText(entry?.category)).map((entry) => [entry.category.toLowerCase(), entry]));
  const taskRows = new Map();
  const rowsOf = (category) => {
    const key = lower(category);
    if (!taskRows.has(key)) {
      const entry = byCategory.get(key) ?? null;
      const text = isText(entry?.taskPage) ? texts.get(capitalTitle(entry.taskPage)) ?? null : null;
      taskRows.set(key, text === null ? [] : parseLocationTables(text, { monsterPages: listOf(entry.monsterPages), quests: null }));
    }
    return taskRows.get(key);
  };
  const taskPlaces = (category, monster = null) => {
    const own = rowsOf(category);
    const fellows = own.length > 0 ? [] : listOf(byCategory.get(lower(category))?.monsterPages);
    const pages = isText(monster) && (own.length > 0 || linesOf(monster).length > 0) ? [monster] : fellows;
    return new Set([...own, ...pages.flatMap(linesOf)].map(placeKey));
  };
  // The area a task from Konar is set to in the pass: the first place of the task's table, else of
  // its monster pages' LocLines, by its page, else its label; null where the data has none.
  const firstPlace = (category) => {
    const [first] = [...rowsOf(category), ...listOf(byCategory.get(lower(category))?.monsterPages).flatMap(linesOf)];
    return first ? (isText(first.page) ? tidyTitle(first.page) : first.label) : null;
  };
  // Whether a task of the category's own name is a task of the category for the app, so that
  // Konar's area counts on it (a name that is a boss task is none).
  const lookups = buildTaskLookups({ bossKeys: tables?.bossKeys ?? null, categories: listOf(values?.monsters?.categories), aliases: tables?.slayerTaskAliases ?? null });
  const konarFor = (category) => {
    const resolved = resolveTask(currentTask({ task: category, amount: 1, initialAmount: 1, location: null, master: KONAR, bossName: null }), lookups);
    return resolved.kind === 'category' && lower(resolved.category) === lower(category);
  };

  // The boss whose strategy page a page is, for the golden table.
  const bossOfPage = new Map(bossTable.filter((row) => isText(row.strategyPage) && isText(row.key)).map((row) => [capitalTitle(row.strategyPage), row.key]));

  return { table, rows, byLink, fairyCodes, codesRead: isObject(table?.fairyCodesFrom), itemIds, sectionOf, bossPlaces, taskPlaces, firstPlace, konarFor, bossOfPage };
}

// --- The check of one view ------------------------------------------------------------------------

// What an account holds, counted by this check: bank, inventory, worn items and storage, and an
// item the user added by hand as one; and whether bank, inventory and worn items are all known.
function contextOf(account) {
  const counts = new Map();
  for (const name of ITEM_SECTIONS) {
    for (const item of listOf(account?.sections?.[name]?.value?.items)) {
      if (Number.isInteger(item?.id) && Number.isInteger(item?.qty) && item.qty > 0) counts.set(item.id, (counts.get(item.id) ?? 0) + item.qty);
    }
  }
  for (const id of listOf(account?.manual?.owned)) if (Number.isInteger(id) && id > 0 && !counts.has(id)) counts.set(id, 1);
  const complete = CONTAINERS.every((name) => Array.isArray(account?.sections?.[name]?.value?.items));
  return { account: account ?? null, counts, complete, kcOf: () => null, onTaskFor: () => 'unknown' };
}

// A requirement of the table as evaluateReq reads it: every item leaf with the ids of this
// check's own lookup, every unlock leaf of a method kept per place under its id at that place.
function resolved(req, data, { perPlace, key }) {
  if (!isObject(req)) return req ?? null;
  if (req.t === 'all' || req.t === 'any') return { t: req.t, of: listOf(req.of).map((part) => resolved(part, data, { perPlace, key })) };
  if (req.t === 'item') return { t: 'item', anyOf: distinct(listOf(req.entries).flatMap(data.itemIds)), names: listOf(req.names) };
  if (req.t === 'unlock') return { t: 'unlock', id: perPlace && isText(key) ? `${req.id}@${key}` : req.id, text: req.text };
  return req;
}

// method: a MethodView. key: the key of its place. → what the table says of it:
//   { known, row, dest, req, validated, connector } — known false for an id the table has no row
//   for and that is no tablet of the item index.
function readMethod(method, data, key) {
  const row = data.rows.get(method?.id) ?? null;
  if (row === null) {
    // A tablet the table has no row for (D7): the item of its page.
    const title = isText(method?.id) && method.id.startsWith('item:') ? method.name : null;
    const ids = isText(title) && TABLET.test(title) && lower(title) !== HOUSE_TABLET ? data.itemIds({ item: title }) : [];
    if (ids.length === 0) return { known: false, row: null, dest: null, req: null, validated: false, connector: false };
    return { known: true, row: null, dest: null, req: { t: 'item', anyOf: ids, names: [title] }, validated: true, connector: false };
  }
  const destinations = listOf(row.destinations).filter(isObject);
  const prefix = `${row.name} to `;
  const dest = isText(method.name) && method.name.startsWith(prefix) ? destinations.find((each) => each.name === method.name.slice(prefix.length)) ?? null : null;
  const code = isText(method.code) ? method.code.toUpperCase() : null;
  const own = code === null ? null : data.fairyCodes.get(code) ?? null;
  const parts = [row.req, dest?.req ?? null, own?.req ?? null];
  let validated = row.validated === true;
  if (destinations.length > 0) validated &&= dest !== null ? dest.validated === true : row.sharedBase === true;
  if (code !== null) validated &&= data.codesRead && (own === null || own.validated === true);
  return {
    known: true,
    row,
    dest,
    req: resolved(allOf(parts), data, { perPlace: row.perPlace === true, key }),
    validated,
    // A minigame teleport is cast from anywhere: no connector (review of 2026-10-15, finding 3).
    connector: row.kind !== 'minigame' && parts.every(asksNothing),
  };
}

// Whether the check finds a method open: its row (and destination, and code) validated and its
// requirement met for the account.
const isOpen = (read, ctx) => read.known && read.validated && evaluateReq(read.req, ctx).status === 'met';

// → { open, real }: whether every step that holds a method that is no connector has one the check
// finds open, and the condition the way begins with is met; real: whether the way holds such a
// method or a read condition.
function wayOpen(way, parsed, data, ctx, key) {
  const condition = isObject(parsed?.condition) ? parsed.condition : null;
  // A condition the reader could not read (D4) opens nothing.
  let open = parsed?.condition !== 'unread' && (condition === null || evaluateReq(condition, ctx).status === 'met');
  let real = condition !== null;
  for (const step of listOf(way.steps)) {
    const reads = listOf(step.methods).map((method) => readMethod(method, data, key)).filter((read) => !read.connector);
    if (reads.length === 0) continue;
    real = true;
    if (!reads.some((read) => isOpen(read, ctx))) open = false;
  }
  return { open: open && real, real };
}

// The rows the refs of a parsed way name by the plain lookup of the table's links: a link by its
// target, a fairy ring code as the fairy ring, a '(tablet)' link without a row as the item method
// of its page (D7). → [{ id, row, part }]
function namedRows(parsed, data) {
  const found = [];
  // A sub-bullet that only makes the way better names no method of it (sections.js, optional).
  for (const part of listOf(parsed?.parts).filter((each) => each?.optional !== true)) {
    for (const ref of listOf(part.refs)) {
      if (ref?.kind === 'code') {
        if (data.rows.has(FAIRY_RING)) found.push({ id: FAIRY_RING, row: data.rows.get(FAIRY_RING), part });
        continue;
      }
      if (ref?.kind !== 'link' || !isText(ref.target)) continue;
      const id = data.byLink.get(titleKey(ref.target));
      if (id !== undefined) {
        found.push({ id, row: data.rows.get(id), part });
        continue;
      }
      const title = capitalTitle(ref.target);
      if (TABLET.test(title) && lower(title) !== HOUSE_TABLET && data.itemIds({ item: title }).length > 0) found.push({ id: `item:${title.toLowerCase()}`, row: null, part });
    }
  }
  return found;
}

// Whether the table names a way of a page as none (notWays, review of 2026-10-15, finding 2):
// its words begin with the entry's, without case.
const isNotWayOf = (table, page, text) => isText(page) && isText(text) && listOf(table?.notWays).some((entry) => capitalTitle(entry?.page ?? '') === capitalTitle(page)
  && isText(entry?.starts) && plainWords(text.trim()).startsWith(plainWords(entry.starts.trim())));

// A row of the table that asks for nothing at any of its destinations: a connector (D3).
const rowIsConnector = (row) => row !== null && row.kind !== 'minigame' && asksNothing(row.req) && listOf(row.destinations).every((dest) => asksNothing(dest?.req));

// The destinations of a row that a part names: by a word of the destination as a whole word of the
// part, or by a link target of the part that is one of its words or its name.
function namedDestinations(row, part) {
  const words = plainWords(part?.words);
  const targets = new Set(listOf(part?.refs).filter((ref) => ref?.kind === 'link' && isText(ref.target)).map((ref) => plainWords(tidyTitle(ref.target))));
  return listOf(row?.destinations).filter(isObject).filter((dest) => {
    const phrases = listOf(dest.words).filter(isText).map(plainWords);
    if (phrases.some((phrase) => new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(phrase)}(?![a-z0-9])`).test(words))) return true;
    return phrases.some((phrase) => targets.has(phrase)) || targets.has(plainWords(dest.name).replace(/^the /, ''));
  });
}

const placesOfView = (view) => [
  ...listOf(view?.groups).flatMap((group) => listOf(group?.places)),
  ...listOf(view?.lockedPlaces),
  ...listOf(view?.elsewhere?.places),
];
const waysOfRoute = (route) => [route?.suggested, ...listOf(route?.others), ...listOf(route?.locked)].filter(isObject).sort((a, b) => a.index - b.index);
const textOf = (way) => (isText(way?.text?.params?.text) ? way.text.params.text : '');

// view: a TravelView. data: travelCheckData() with the view's `account` and the `area` its run
// assigned (null for none) beside it.
// → { faults: { [fault]: count }, problems: [string] }: the faults of TRAVEL_FAULTS, each with a
//   line that names the place and the way. The checks (plan task 8, behaviour 2):
//   (a) every method the view shows as met is open by this check: its row, destination and code
//       validated and its requirement met (metNotMet); a suggested way is open (notOpen);
//   (b) every row that is no connector a way's links and codes name stands among the way's
//       methods, and a way of the page that names one is a way of the view (dropped);
//   (c) a method of a row with destinations whose part names one carries one of those, and a
//       suggested way carries one for every such row without sharedBase of which a method is shown
//       as met (noDestination);
//   (d) a suggested way holds a method that is no connector, or a read condition (connectorsOnly);
//   (e) no locked way is open, and every locked way is unmet (lockedMet, lockedNotUnmet);
//   (f) every place is a place of the data, a subject whose data has a place shows one, and a run
//       whose area counts shows outside the fold placesElsewhere only the area, one place or the
//       rows that are it (notOfData, noPlace, konar);
//   (g) the house portal's id at every place, and every unlock id, is an UNLOCK_ID (badKey);
//   and a way whose words are not on its page is named (wayNotFound).
export function travelCheck(view, data) {
  const faults = Object.fromEntries(TRAVEL_FAULTS.map((fault) => [fault, 0]));
  const problems = [];
  const fault = (name, line) => {
    faults[name] += 1;
    problems.push(`${name}: ${line}`);
  };
  const ctx = contextOf(data.account);
  const subject = view?.subject ?? {};
  const places = placesOfView(view);
  const pagesSeen = new Set();

  // (f) The places of the data, and what may stand beside them: the subject alone where the data
  // has none, and the area a task from Konar was assigned to.
  const dataKeys = subject.kind === 'boss' ? data.bossPlaces(String(subject.id ?? '').slice(BOSS_PREFIX.length)) : data.taskPlaces(subject.name, subject.monster ?? null);
  const assigned = listOf(view?.notes).find((note) => note?.code === 'PLACE_ASSIGNED') ?? null;
  const area = assigned === null ? null : tidyTaskName(assigned.params?.area ?? '');
  for (const place of places) {
    const alone = place.page === null && dataKeys.size === 0 && place.label === subject.name;
    const theArea = area !== null && place.label === area;
    if (!dataKeys.has(place.key) && !alone && !theArea) fault('notOfData', `the place "${place.label}" (${place.key})`);
  }
  if (dataKeys.size > 0 && places.length === 0) fault('noPlace', `${dataKeys.size} places in the data, none in the view`);
  if (isText(data.area) && assigned === null) fault('konar', `the area "${data.area}" is not said`);
  if (assigned !== null) {
    // Every place outside the fold is the area: a row whose label or page is it (a dungeon and its
    // upper level, review of 2026-10-15, finding 6), or the area as a place of its own; one at least.
    const outside = [...listOf(view?.groups).flatMap((group) => listOf(group?.places)), ...listOf(view?.lockedPlaces)];
    const areaKeyOf = (text) => tidyTaskName(String(text ?? '')).toLowerCase().replace(/^the /, '');
    const ofArea = (place) => [place.label, place.page].some((name) => isText(name) && areaKeyOf(name) === areaKeyOf(area));
    if (outside.length === 0 || !outside.every(ofArea)) fault('konar', `${outside.length} places outside the fold placesElsewhere, ${outside.filter((place) => !ofArea(place)).length} of them not the area`);
  }

  for (const place of places) {
    // (g)
    if (!isUnlockId(`travel:poh:portal@${place.key}`)) fault('badKey', `the place key "${place.key}"`);
    const route = place.route;
    if (!isObject(route) || route.empty) continue;
    const ways = waysOfRoute(route);
    for (const way of ways) {
      for (const method of listOf(way.steps).flatMap((step) => listOf(step.methods))) {
        for (const unlock of listOf(method.unlocks)) if (!isUnlockId(unlock?.id)) fault('badKey', `the unlock "${unlock?.id}" of ${method.name}`);
      }
    }

    // The ways of the page, matched to the view's in the wiki's order by their words.
    const page = route.source?.page ?? null;
    const section = isText(page) ? data.sectionOf(page) : null;
    const where = (way) => `"${place.label}", ${page ?? 'no page'} way ${way.index}`;
    const parsedOf = new Map();
    if (section === null) {
      for (const way of ways) fault('wayNotFound', `${where(way)}: the page's section is not held`);
    } else {
      let cursor = 0;
      for (const way of ways) {
        const at = section.ways.findIndex((candidate, i) => i >= cursor && (isText(candidate.text) ? candidate.text : '') === textOf(way));
        if (at < 0) {
          fault('wayNotFound', where(way));
          continue;
        }
        parsedOf.set(way, section.ways[at]);
        cursor = at + 1;
      }
      // (b) A way of the page that names a method and that the view does not show.
      const shown = new Set(parsedOf.values());
      for (const parsed of section.ways) {
        if (shown.has(parsed) || isNotWayOf(data.table, page, parsed.text)) continue;
        const lost = namedRows(parsed, data).filter(({ row }) => !rowIsConnector(row));
        if (lost.length > 0) fault('dropped', `"${place.label}", ${page}: a way that names ${distinct(lost.map(({ id }) => id)).join(', ')} is not shown`);
      }
    }

    for (const way of ways) {
      const parsed = parsedOf.get(way) ?? null;
      const methods = listOf(way.steps).flatMap((step) => listOf(step.methods));
      const suggested = way === route.suggested;

      // (a) A method shown as met is open.
      for (const method of methods) {
        if (method.status === 'met' && !isOpen(readMethod(method, data, place.key), ctx)) fault('metNotMet', `${where(way)}: ${method.name}`);
      }

      if (parsed !== null) {
        // (b) Every row the way's links and codes name that is no connector.
        const ids = new Set(methods.map((method) => method.id));
        for (const id of distinct(namedRows(parsed, data).filter(({ row }) => !rowIsConnector(row)).map(({ id: each }) => each))) {
          if (!ids.has(id)) fault('dropped', `${where(way)}: ${id}`);
        }
        // (c) The destination a part names.
        for (const { id, row, part } of namedRows(parsed, data)) {
          const dests = namedDestinations(row, part);
          if (dests.length === 0 || !ids.has(id)) continue;
          const carried = methods.filter((method) => method.id === id).some((method) => dests.some((dest) => method.name === `${row.name} to ${dest.name}`));
          if (!carried) fault('noDestination', `${where(way)}: ${row.name} to ${dests.map((dest) => dest.name).join(' or ')}`);
        }
      }
      if (suggested) {
        // Of the methods that open the way (shown as met): one beside them that is not checked
        // for want of a destination opens nothing (Outpost: "Ardougne Teleport. Spirit tree to the
        // Battlefield of Khazard.", the spell open, the tree's destination no row of the table).
        for (const method of methods.filter((each) => each.status === 'met')) {
          const read = readMethod(method, data, place.key);
          if (read.row !== null && listOf(read.row.destinations).length > 0 && read.row.sharedBase !== true && read.dest === null) {
            fault('noDestination', `${where(way)}: the suggested ${method.name} names no destination`);
          }
        }
        // (d) and (a)
        const { open, real } = wayOpen(way, parsed, data, ctx, place.key);
        if (!real) fault('connectorsOnly', where(way));
        else if (!open || way.status !== 'met') fault('notOpen', where(way));
      }

      // (e)
      if (listOf(route.locked).includes(way)) {
        if (way.status !== 'unmet') fault('lockedNotUnmet', `${where(way)}: ${way.status}`);
        else if (wayOpen(way, parsed, data, ctx, place.key).open) fault('lockedMet', where(way));
      }
    }
    if (isText(page)) pagesSeen.add(page);
  }
  return { faults, problems, pages: [...pagesSeen] };
}

// --- The golden table (D28) on the saved pages ----------------------------------------------------

// The golden table of Getting there (plan D28): ways of the saved wiki pages and the status each
// must have for three invented accounts, worked out by hand from the wiki's words and not from the
// code. The route code's own checks re-evaluate what it names, so only statuses fixed by hand can
// see a method it dropped or a chain it read as a choice. test/shared/travel/golden.test.js runs
// it on the fixture pages, the dry run on the saved pages through the engines.
//
// Account A ("Test Main"): quests synced, Fairytale II - Cure a Queen, Desert Treasure I, Sins of
// the Father, Regicide and Monkey Madness I not started; no tier of any diary; bank, inventory and
// worn items known, with no item of the table in them. Account B ("Iron Tester"): those quests
// finished, 70 in every skill, the Wilderness Diary done to hard, and found in the bank a Dramen
// staff, the Ring of shadows, Drakan's medallion, Xeric's talisman and Rada's blessing 2, with no
// mark. "B marked": B with every mark its ways offer.
//
// way: the index of the way on its page (Vardorvis' first way is 0); activity (a place page): the
// view the dry run reads the page's route in, where no boss has the page. byHand: the statuses for A,
// B and B marked, from the wiki's words. waitsFor: the rows the by-hand line assumes validated;
// withDefault: the line worked out again with their steps not checked (D6), for a table that does
// not validate them. Q1's default left the fairy ring and Kharyrll Teleport not validated, so the
// two Barrows lines expected withDefault; since the pages of Q1 validate both (2026-10-15) the
// shipped table gives every line its by-hand statuses. Every by-hand line follows:
// - Vardorvis 1, "Using the ring of shadows to teleport to the Stranglewood Temple entrance.
//   This requires having used the strangled tablet on it": A has no ring (unmet); B has the
//   ring, and the tablet is no sync's to say (not known); marked, met.
// - Vardorvis 3, "Xeric's talisman to teleport to Xeric's Honour, running east to the Mountain
//   Guide and travelling to the base of Mount Quidamortem": the talisman, its Honour teleport
//   and the guide; A has no talisman (unmet); B has it, but neither unlock is known; marked, met.
// - Vardorvis 4, "Rada's blessing to teleport to the Kourend Woodland. From there, … ride the
//   Lovakengj Minecart Network …. Run north-east to the Mountain Guide": a blessing, then the
//   minecart (needs nothing), then the guide; A has no blessing; B has Rada's blessing 2, the
//   guide not known; marked, met.
// - Sarachnis 3, "Spirit tree (player-grown) just south of the dungeon entrance": which tree,
//   and whether it was grown, the words do not say: not checked for anyone.
// - Chaos Elemental 1, "If you have completed the hard Wilderness Diary, you can redirect a
//   Wilderness Obelisk": the diary, then an obelisk (needs nothing); A has no tier; B has hard.
// - Barrows by BKR, "Using the fairy ring code BKR and running south-east until reaching the swamp
//   boaty, then using the travel option": the fairy ring, then the boaty (needs nothing); A has
//   not started Fairytale II; B has finished it and has a Dramen staff.
// - Barrows by Kharyrll, "Kharyrll Teleport (requires completion of Desert Treasure I) to
//   Canifis, … until reaching the swamp boaty, then use the travel option": the spell (Desert
//   Treasure I and 66 Magic), then the boaty; A has not started the quest; B has 70 Magic.
// - Phosani's Nightmare 1, "Teleporting directly to Slepe via Drakan's medallion after unlocking
//   this teleport via Slepey tablet": A has no medallion; B has it, the tablet not known; marked, met.
export const GOLDEN_WAYS = Object.freeze([
  { page: 'Vardorvis/Strategies', way: 0, name: 'Vardorvis 1: the ring of shadows to the Stranglewood', byHand: ['unmet', 'unknown', 'met'] },
  { page: 'Vardorvis/Strategies', way: 2, name: "Vardorvis 3: Xeric's talisman to Xeric's Honour, then the Mountain Guide", byHand: ['unmet', 'unknown', 'met'] },
  { page: 'Vardorvis/Strategies', way: 3, name: "Vardorvis 4: Rada's blessing, then the minecart, then the Mountain Guide", byHand: ['unmet', 'unknown', 'met'] },
  { page: 'Sarachnis/Strategies', way: 2, name: 'Sarachnis 3: a player-grown spirit tree', byHand: ['notChecked', 'notChecked', 'notChecked'] },
  { page: 'Chaos Elemental/Strategies', way: 0, name: 'Chaos Elemental 1: the hard Wilderness Diary, then an obelisk', byHand: ['unmet', 'met', 'met'] },
  {
    page: 'Barrows/Strategies',
    way: 4,
    name: 'Barrows: code BKR, then the swamp boaty',
    byHand: ['unmet', 'met', 'met'],
    // The fairy ring and its codes wait for the page Fairy rings: the ring's step is not
    // checked, the boaty asks nothing, so the way is not checked for all three.
    waitsFor: ['system:fairy ring'],
    withDefault: ['notChecked', 'notChecked', 'notChecked'],
  },
  {
    page: 'Barrows/Strategies',
    way: 5,
    name: 'Barrows: Kharyrll Teleport, then the swamp boaty',
    byHand: ['unmet', 'met', 'met'],
    // Every spell waits for its bucket row: the spell's step is not checked, so is the way.
    waitsFor: ['spell:kharyrll teleport'],
    withDefault: ['notChecked', 'notChecked', 'notChecked'],
  },
  { page: "Phosani's Nightmare/Strategies", way: 0, name: "Phosani's Nightmare 1: Drakan's medallion to Slepe", byHand: ['unmet', 'unknown', 'met'] },
  // Review of 2026-10-15, finding 2. King Black Dragon's fourth way, "Games necklace and Wilderness
  // Obelisk - Requires completion of the hard Wilderness Diary or better for effective use": the
  // condition after the dash is the way's. A holds a games necklace and no tier of the diary:
  // unmet, and never suggested; B and B marked have the diary and no necklace: unmet.
  { page: 'King Black Dragon/Strategies', way: 3, name: 'King Black Dragon 4: a games necklace, then the obelisk, with the hard Wilderness Diary', byHand: ['unmet', 'unmet', 'unmet'] },
  // Zulrah's fifth bullet, "The Pool of Refreshment in the Ferox Enclave can be quickly accessed
  // with a Ring of dueling", is about restoring between kills, no way to Zul-Andra (notWays of the
  // table): the view shows no fifth way, though A holds a Ring of dueling ('none').
  { page: 'Zulrah/Strategies', way: 4, name: 'Zulrah 5: the Pool of Refreshment is no way there', byHand: ['none', 'none', 'none'] },
  // Review of 2026-10-15 after Q1, finding 1: what a code needs to leave its ring's island is the
  // code's. Zulrah's second way, "The fairy ring (code BJS) to the Zul-Andra stepping stone,
  // requiring level 76 Agility": a ring (the house's, or one the sub-bullets reach), then the code
  // BJS, of which "Fairy ring" says "Requires completion of the Regicide quest. 76 Agility is
  // needed to jump off the island." A has not started Fairytale II; B has finished Regicide but
  // has 70 Agility; B marked has the house's ring as well, and still 70 Agility: unmet for all three.
  // Without the page of the codes the code's step is not checked, and so is the way for all three.
  { page: 'Zulrah/Strategies', way: 1, name: 'Zulrah 2: a fairy ring, then the code BJS, at 70 Agility', byHand: ['unmet', 'unmet', 'unmet'], waitsFor: ['system:fairy ring'], withDefault: ['notChecked', 'notChecked', 'notChecked'] },
  // Marim's first way (a place page, read in the view of the Monkeys task), "A Fairy ring (CLR)
  // will take players to the Ape Atoll Agility Course … 48 Agility and a ninja monkey greegree
  // are required to exit the course safely and travel to Marim": the code CLR, which "Fairy ring"
  // says needs Monkey Madness I, and "48 Agility and a Ninja monkey greegree or Kruk monkey
  // greegree … to exit the agility course". A has not started Fairytale II; B has finished Monkey
  // Madness I and has 70 Agility, but no greegree is found in its bank, inventory or worn items:
  // unmet for all three.
  {
    page: 'Marim',
    activity: 'slayer:monkeys',
    way: 0,
    name: 'Marim 1: the code CLR without a greegree',
    byHand: ['unmet', 'unmet', 'unmet'],
    waitsFor: ['system:fairy ring'],
    withDefault: ['notChecked', 'notChecked', 'notChecked'],
  },
].map((line) => Object.freeze({ ...line, byHand: Object.freeze([...line.byHand]), ...(line.waitsFor ? { waitsFor: Object.freeze([...line.waitsFor]), withDefault: Object.freeze([...line.withDefault]) } : {}) })));
// The accounts of the table, in the order of byHand.
export const GOLDEN_ACCOUNTS = Object.freeze(['A', 'B', 'B marked']);
// What the accounts are made of: the three quests; B's bank by item name; the marks of B marked.
export const GOLDEN_QUESTS = Object.freeze(['Fairytale II - Cure a Queen', 'Desert Treasure I', 'Sins of the Father', 'Regicide', 'Monkey Madness I']);
export const GOLDEN_ITEMS = Object.freeze(['Dramen staff', 'Ring of shadows', "Drakan's medallion", "Xeric's talisman", "Rada's blessing 2"]);
export const GOLDEN_MARKS = Object.freeze([
  'travel:ring-of-shadows:stranglewood',
  'travel:xerics-talisman:xerics-honour',
  'travel:mountain-guide',
  'travel:drakans-medallion:slepe',
  'travel:poh:fairy-ring',
]);
// 385: Shark, 995: Coins, 3853: Games necklace(8), 2552: Ring of dueling(8). A holds no item of the
// table but the necklace and the ring, which open no way of the table's lines.
const GOLDEN_A_BANK = Object.freeze([{ id: 385, qty: 100 }, { id: 995, qty: 1000000 }, { id: 3853, qty: 1 }, { id: 2552, qty: 1 }]);
const GOLDEN_LEVEL = 70;

// table: transports.json. → the rows of a line the table does not validate yet (the fairy ring
// also while its codes are not read); the line then expects withDefault.
export function goldenWaiting(line, table) {
  return listOf(line.waitsFor).filter((id) => {
    const row = listOf(table?.methods).find((method) => method?.id === id);
    return !row || row.validated !== true || (id === FAIRY_RING && !isObject(table?.fairyCodesFrom));
  });
}

// statusOf(line, accountName) → the status the view gives the line's way, or undefined when the
// view does not show it. table: transports.json.
// → { checked, problems }: checked, the lines times the accounts; a problem for each that differs.
export function goldenCheck(statusOf, table) {
  const problems = [];
  let checked = 0;
  for (const line of GOLDEN_WAYS) {
    const waiting = goldenWaiting(line, table);
    const expected = waiting.length > 0 ? line.withDefault : line.byHand;
    GOLDEN_ACCOUNTS.forEach((name, i) => {
      checked += 1;
      const status = statusOf(line, name);
      if (status !== expected[i]) {
        problems.push(`golden: ${line.name}, ${name}${waiting.length > 0 ? ` (not validated: ${waiting.join(', ')})` : ''}: the view says ${status ?? 'nothing'}, the table ${expected[i]}`);
      }
    });
  }
  return { checked, problems };
}

// at: when the accounts were synced. itemIds: the check's own lookup (travelCheckData().itemIds).
// → { A, B, 'B marked' }: the accounts of the golden table, each built from an empty one.
export function goldenAccounts(at, itemIds) {
  const skills = Object.fromEntries(SKILL_KEYS.map((key) => [key, { level: GOLDEN_LEVEL, xp: xpForLevel(GOLDEN_LEVEL), rank: null }]));
  const diaries = (hard) => Object.fromEntries(DIARY_AREAS.map((area) => [area, Object.fromEntries(DIARY_TIERS.map((tier, i) => [tier, hard && area === 'Wilderness' && i <= DIARY_TIERS.indexOf('hard')]))]));
  const build = (id, rsn, { quests, hard, bank, manual = {} }) => {
    const values = { quests: Object.fromEntries(GOLDEN_QUESTS.map((quest) => [quest, quests])), skills, diaries: diaries(hard), bank: { items: bank }, inventory: { items: [] }, equipment: { items: [] } };
    const partial = { rsn, mode: 'main', modeSource: 'exporter', sections: Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value, at, source: 'exporter' }])) };
    const { account } = applyPartial(emptyAccount(id, rsn), partial, at);
    return { ...account, manual: { ...account.manual, ...manual } };
  };
  const bBank = GOLDEN_ITEMS.map((name) => itemIds({ item: name })[0]).filter(Number.isInteger).map((id) => ({ id, qty: 1 }));
  const b = { quests: 'FINISHED', hard: true, bank: bBank };
  return {
    A: build('rsn:test main', 'Test Main', { quests: 'NOT_STARTED', hard: false, bank: GOLDEN_A_BANK.map((item) => ({ ...item })) }),
    B: build('rsn:iron tester', 'Iron Tester', b),
    'B marked': build('rsn:iron tester', 'Iron Tester', { ...b, manual: { unlocks: Object.fromEntries(GOLDEN_MARKS.map((id) => [id, true])) } }),
  };
}
// --- The pass -------------------------------------------------------------------------------------

const emptyTally = () => ({
  places: 0,
  routes: 0,
  suggestions: 0,
  // Suggestions whose way's words hold a requirement GearScape does not read (review of
  // 2026-10-15 after Q1, finding 3): ROUTE_SUGGESTED says so.
  softened: 0,
  noOpenWay: 0,
  ways: Object.fromEntries(STATUSES.map((status) => [status, 0])),
  notChecked: {},
  methods: Object.fromEntries(KINDS.map((kind) => [kind, 0])),
  connectors: 0,
  unlocks: 0,
});

// Counts what a view shows: its places, their routes, the ways by status and the causes of the
// ways not checked, the methods by kind, the connectors and the unlocks "I have this" can answer.
function tallyView(view, into) {
  const places = placesOfView(view);
  into.places += places.length;
  let suggested = false;
  for (const place of places) {
    const route = place.route;
    if (!isObject(route) || route.empty) continue;
    into.routes += 1;
    if (route.suggested) {
      into.suggestions += 1;
      if (route.suggestReason?.params?.unread === true) into.softened += 1;
      suggested = true;
    }
    for (const way of waysOfRoute(route)) {
      if (Object.hasOwn(into.ways, way.status)) into.ways[way.status] += 1;
      if (way.status === 'notChecked') {
        const code = listOf(way.reasons)[0]?.code ?? 'none';
        into.notChecked[code] = (into.notChecked[code] ?? 0) + 1;
      }
      for (const method of listOf(way.steps).flatMap((step) => listOf(step.methods))) {
        if (Object.hasOwn(into.methods, method.kind)) into.methods[method.kind] += 1;
        if (method.connector) into.connectors += 1;
        into.unlocks += listOf(method.unlocks).length;
      }
    }
  }
  if (!suggested) into.noOpenWay += 1;
}

// How many ways of a route's page name a method, by the view: the ways the view shows with a
// method in a step, of every way and opening paragraph the page's section holds.
function coverageOf(view, data, into) {
  for (const place of placesOfView(view)) {
    const page = place.route?.source?.page;
    if (!isText(page) || into.has(page)) continue;
    const section = data.sectionOf(page);
    if (section === null) continue;
    const named = waysOfRoute(place.route).filter((way) => listOf(way.steps).some((step) => listOf(step.methods).length > 0)).length;
    into.set(page, { total: section.total, named });
  }
}

const runLabel = (run) => `${run.form} ${run.activityId}${isText(run.monster) ? ` (${run.monster})` : ''}`;

// engines: the app's engines over the seeded cache of the dry run. store: { set(account) }, which
// makes an account the one the engines' store hands out (and no other). options:
//   runs        from travelRuns()
//   data        from travelCheckData()
//   bankName    the synthetic bank of the forms; null with an account file
//   account     the account of an account file, run as it is (form 'own'); null with a bank
//   at          when the synthetic accounts were synced
//   requests    () → the requests the datasets attempted so far
//   golden      whether the golden table is run (true by default)
// → { stats, problems }: stats.travel of dryRunReport(), and one line per fault, for a log.
//   Every run has an account of its own, built from an empty one for its form; one instance of
//   the engines serves the whole pass, as one serves a session of the app.
export async function measureTravelPass(engines, store, options = {}) {
  const { runs = [], data, bankName = null, account: given = null, at = Date.now(), requests = () => 0, golden = true } = options;
  const started = performance.now();
  const problems = [];
  const faults = Object.fromEntries(TRAVEL_FAULTS.map((fault) => [fault, 0]));
  const tally = emptyTally();
  const coverage = new Map();
  let views = 0;
  let threw = 0;
  let noView = 0;
  let slowestView = 0;

  const accountOf = (run) => (run.form === OWN_FORM ? given : travelAccount(bankName, at, run));
  // What hangs on the datasets alone is built before a view is timed: the table as ids, and the
  // places and routes of every page and task a view reads, which the app parses on the first call
  // that needs each and keeps until the datasets change (D21). Each subject is asked for once
  // first; the slowest of those calls, the parse included, is reported beside the budget's.
  let slowestFirstView = 0;
  const warmed = new Set();
  for (const run of listOf(runs)) {
    const key = `${run.activityId} ${run.monster ?? ''}`;
    if (warmed.has(key)) continue;
    warmed.add(key);
    const account = accountOf(run);
    store.set(account);
    const from = performance.now();
    try {
      await engines.travel(account.id, { activityId: run.activityId, monster: run.monster });
    } catch {
      // The run itself says so below.
    }
    slowestFirstView = Math.max(slowestFirstView, performance.now() - from);
  }

  for (const run of listOf(runs)) {
    const where = runLabel(run);
    const account = accountOf(run);
    store.set(account);
    const from = performance.now();
    let view;
    try {
      view = await engines.travel(account.id, { activityId: run.activityId, monster: run.monster });
    } catch (error) {
      threw += 1;
      problems.push(`${where}: threw: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    } finally {
      slowestView = Math.max(slowestView, performance.now() - from);
    }
    if (!isObject(view)) {
      noView += 1;
      problems.push(`${where}: no view`);
      continue;
    }
    views += 1;
    tallyView(view, tally);
    coverageOf(view, data, coverage);
    const checked = travelCheck(view, { ...data, account, area: run.area ?? null });
    for (const fault of TRAVEL_FAULTS) faults[fault] += checked.faults[fault];
    problems.push(...checked.problems.map((line) => `${where}: ${line}`));
  }

  // (h) The golden table on the saved pages, through the engines.
  let goldenLines = { checked: 0, problems: [] };
  if (golden) {
    const accounts = goldenAccounts(at, data.itemIds);
    const seen = new Map();
    const viewOf = async (line, name) => {
      const key = `${line.page} ${name}`;
      if (!seen.has(key)) {
        const boss = data.bossOfPage.get(capitalTitle(line.page));
        const activityId = isText(line.activity) ? line.activity : boss === undefined ? null : `${BOSS_PREFIX}${boss}`;
        let view = null;
        if (activityId !== null) {
          store.set(accounts[name]);
          try {
            view = await engines.travel(accounts[name].id, { activityId, monster: null });
          } catch (error) {
            threw += 1;
            problems.push(`golden ${line.page} ${name}: threw: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
        seen.set(key, view);
      }
      return seen.get(key);
    };
    const statuses = new Map();
    for (const line of GOLDEN_WAYS) {
      for (const name of GOLDEN_ACCOUNTS) {
        const view = await viewOf(line, name);
        const route = placesOfView(view).map((place) => place.route).find((each) => each?.source?.page === line.page);
        // 'none': the view shows no way of that index.
        statuses.set(`${line.name} ${name}`, waysOfRoute(route).find((way) => way.index === line.way)?.status ?? 'none');
      }
    }
    goldenLines = goldenCheck((line, name) => statuses.get(`${line.name} ${name}`), data.table);
    problems.push(...goldenLines.problems);
  }

  const pages = [...coverage.values()];
  const total = pages.reduce((sum, page) => sum + page.total, 0);
  const named = pages.reduce((sum, page) => sum + page.named, 0);
  const stats = {
    runs: listOf(runs).length,
    views,
    threw,
    noView,
    ...tally,
    coverage: { pages: pages.length, ways: total, named, percent: total === 0 ? null : (100 * named) / total },
    faults,
    golden: { checked: goldenLines.checked, differ: goldenLines.problems.length },
    requests: requests(),
    ms: { slowestView, slowestFirstView, pass: performance.now() - started },
  };
  return { stats, problems };
}

// --- The report and the verdict -------------------------------------------------------------------

// travel: stats.travel. line(label, value): the report's own line writer. Every line begins "travel".
export function travelReportLines(travel, line) {
  line('travel runs', travel.runs);
  line('travel views', travel.views);
  line('travel runs whose call threw', travel.threw);
  line('travel runs without a view', travel.noView);
  line('travel places', travel.places);
  line('travel routes', travel.routes);
  line('travel suggestions', travel.suggestions);
  line('travel suggestions whose words hold a requirement not checked', travel.softened);
  line('travel views with no open way', travel.noOpenWay);
  for (const status of STATUSES) line(`travel ways ${status}`, travel.ways?.[status]);
  for (const code of Object.keys(travel.notChecked ?? {}).sort()) line(`travel ways notChecked ${code}`, travel.notChecked[code]);
  for (const kind of KINDS) line(`travel methods ${kind}`, travel.methods?.[kind]);
  line('travel connectors', travel.connectors);
  line('travel unlock leaves', travel.unlocks);
  line('travel pages read for the coverage', travel.coverage?.pages);
  line('travel ways on those pages', travel.coverage?.ways);
  line('travel ways naming a method', travel.coverage?.named);
  line('travel ways naming a method (percent)', travel.coverage?.percent);
  for (const fault of TRAVEL_FAULTS) line(`travel ${REPORT_LABELS[fault]}`, travel.faults?.[fault]);
  line('travel golden lines checked', travel.golden?.checked);
  line('travel golden lines that differ', travel.golden?.differ);
  line('travel requests attempted', travel.requests);
  line('travel ms slowest view', travel.ms?.slowestView);
  line('travel ms slowest first view of a subject with its parse', travel.ms?.slowestFirstView);
  line('travel ms the pass', travel.ms?.pass);
}

// → why the travel pass fails, one line per reason; [] for a pass that is sound.
export function travelVerdict(travel) {
  const why = [];
  const said = (count, words) => {
    if (count > 0) why.push(`the travel pass: ${plural(count, words)}`);
  };
  said(travel.threw, ['run threw', 'runs threw']);
  said(travel.noView, ['run has no view', 'runs have no view']);
  for (const fault of TRAVEL_FAULTS) said(travel.faults?.[fault] ?? 0, FAULT_LABELS[fault]);
  said(travel.golden?.differ ?? 0, ['golden line differs', 'golden lines differ']);
  if ((travel.golden?.checked ?? 0) === 0) why.push('the travel pass: no golden line was checked');
  const percent = travel.coverage?.percent;
  if (typeof percent !== 'number' || !Number.isFinite(percent)) why.push('the travel pass: the share of ways naming a method was not measured');
  else if (percent < COVERAGE_FLOOR) why.push(`the travel pass: ${percent.toFixed(1)} % of the ways name a method, the floor is ${COVERAGE_FLOOR} %`);
  said(travel.requests, ['request was attempted', 'requests were attempted']);
  const ms = (value) => (Number.isInteger(value) ? value : value.toFixed(1));
  for (const [key, label] of [['slowestView', 'the slowest view'], ['pass', 'the pass']]) {
    const value = travel.ms?.[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) why.push(`the travel pass: ${label} was not measured`);
    else if (value > TRAVEL_BUDGETS_MS[key]) why.push(`the travel pass: ${label} took ${ms(value)} ms, the budget is ${TRAVEL_BUDGETS_MS[key]}`);
  }
  return why;
}
