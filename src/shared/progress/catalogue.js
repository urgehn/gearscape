// The progress catalogue (stage 3b part 1 plan 5.4, D9, D28): the readers of tasks 3 and 4 run
// over the four progress datasets and the curated tables, joined into what goals, views and the
// evaluator read: the quests by the game's names with the points each is worth, the parts of a
// quest with parts, the Optimal quest guide and its notable unlocks, the twelve diary areas, the
// Combat Achievement tiers and tasks grouped by boss, and the validated milestones.
//
// Every dataset may be missing, or of a form this build does not read. What it would have given
// is then left empty (null, or no entries) and its name stands in `missing`; nothing is guessed.
// `problems` are for the log, never for the user.

import { questKey } from '../requirements/evaluate.js';
import { readCaCompletion, readCaPage, readCaTasks } from './combat.js';
import { DIARY_PAGES, DIARY_TIERS, readDiaryPage } from './diaries.js';
import { readGuide, readUnlocks } from './questGuide.js';
import { questPointsOf, readQuestList, readQuestRows } from './quests.js';

// The pages of the dataset progress-pages besides the twelve diary pages, by what they are.
export const PROGRESS_PAGES = Object.freeze({
  guide: 'Optimal quest guide',
  unlocks: 'Template:Optimal quest guide/Recommended Quests',
  ca: 'Combat Achievements',
  caTasks: 'Combat Achievements/All tasks',
  // The wiki's share of players who completed each task (D16): it orders the open tasks.
  completion: 'Module:Combat Achievements/completion.json',
});

// The sixteen pages of R1 the dataset must hold (D6): the diary pages in the exporter's order of
// regions, then the guide, its notable unlocks and the two Combat Achievements pages.
export const PROGRESS_PAGE_TITLES = Object.freeze([
  ...DIARY_PAGES, PROGRESS_PAGES.guide, PROGRESS_PAGES.unlocks, PROGRESS_PAGES.ca, PROGRESS_PAGES.caTasks,
]);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);

// The text of a page of the dataset, or null.
function pageText(pages, title) {
  const page = isObject(pages?.pages) && Object.hasOwn(pages.pages, title) ? pages.pages[title] : null;
  return typeof page?.content === 'string' ? page.content : null;
}

// The ids of an item name in the wiki item index: every item of the name, else the versions of the
// item page of that name, as the boss catalogue reads them (pageHard of bosses/catalogue.js).
function itemIds(index, name) {
  const named = index?.idsOfName(name) ?? [];
  return named.length > 0 ? named : index?.idsOfPage(name) ?? [];
}

// req: a requirement tree. → { req, unresolved: [name] }: a copy whose item leaves carry the ids
// of their names (a leaf that has ids keeps them). An item no name of which the index knows is left
// as it is and named in `unresolved`. Without an index nothing is resolved.
function withItems(req, index) {
  const unresolved = [];
  const fill = (node) => {
    if (!isObject(node)) return node;
    if (node.t === 'all' || node.t === 'any') return { ...node, of: listOf(node.of).map(fill) };
    if (node.t !== 'item') return node;
    if (listOf(node.anyOf).length > 0 && listOf(node.anyOf).every(Number.isInteger)) return node;
    const names = listOf(node.names).filter(isText);
    const ids = index ? [...new Set(names.flatMap((name) => itemIds(index, name)))] : [];
    if (ids.length > 0) return { ...node, anyOf: ids, names: [...names] };
    unresolved.push(...(names.length > 0 ? names : ['an item without a name']));
    return node;
  };
  return { req: req === null || req === undefined ? req : fill(req), unresolved };
}

// A tree whose items the index does not know: each such item becomes a requirement only the user
// can answer, as an item of the Boss page does ("Light source"). Without an index the items stay
// as read: they are then not known.
function resolvedOrManual(req, index) {
  if (!index || !isObject(req)) return req;
  const turn = (node) => {
    if (!isObject(node)) return node;
    if (node.t === 'all' || node.t === 'any') return { ...node, of: listOf(node.of).map(turn) };
    if (node.t !== 'item') return node;
    const { req: filled, unresolved } = withItems(node, index);
    return unresolved.length > 0 ? { t: 'manual', text: listOf(node.names).filter(isText).join(' or ') || 'an item' } : filled;
  };
  return turn(req);
}

// quest-names.json → { [questKey of a parent]: [game name of a part] } (D28), in the table's order.
function partsOf(questNames) {
  const parts = new Map();
  for (const row of listOf(questNames?.rows)) {
    if (!isObject(row) || !isText(row.parent) || !isText(row.game)) continue;
    const key = questKey(row.parent);
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key).push(row.game);
  }
  return Object.fromEntries(parts);
}

// The group of a Combat Achievement task: the key of the boss whose caMonsters names its monster,
// else 'monster:' and the monster's page, a group of its own without a setup.
function caGroups(tasks, bossKeys) {
  const owner = new Map();
  for (const row of listOf(bossKeys?.rows)) {
    for (const monster of listOf(row?.caMonsters)) if (isText(row.key) && !owner.has(monster)) owner.set(monster, row.key);
  }
  const groups = new Map();
  for (const task of tasks) {
    const key = owner.get(task.monster) ?? `monster:${task.monster ?? ''}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(task);
  }
  return groups;
}

// The milestones the app reads: the validated rows whose items the index knows (5.5).
function milestonesOf(table, index, problem) {
  if (table === null || table === undefined) return [];
  return listOf(table.rows).flatMap((row) => {
    if (!isObject(row) || row.validated !== true) return [];
    const requires = withItems(row.requires, index);
    const have = withItems(row.have, index);
    const unresolved = [...requires.unresolved, ...have.unresolved];
    if (unresolved.length > 0) {
      problem(`milestones: "${row.id}" is left out: no item of the item index is called ${unresolved.map((name) => `"${name}"`).join(' or ')}`);
      return [];
    }
    return [{ ...row, requires: requires.req, have: have.req }];
  });
}

// quests:     the value of the dataset quests ({ rows }), or null
// questList:  the value of quest-list ({ html }), or null
// pages:      the value of progress-pages ({ pages, order, globals }), or null
// caTasks:    the value of combat-achievements ({ tasks }), or null
// milestones: milestones.json ({ rows }), or null
// questNames: quest-names.json. bossKeys: boss-keys.json. index: the wiki item index, or null.
// → ProgressCatalogue { quests, byKey, questPoints, questParts, guide, unlocks, diaries, caTiers,
//   caTasks, caByGroup, milestones, problems, missing } (plan 5.4).
// quests: the entries of the bucket that are quests of the game, by the game's names: with the
//   quest list, those it lists (a page it does not list, such as "Rogue Trader", is no quest any
//   sync names); without it every entry. Their items carry the ids of the item index; `mini` says
//   whether the list holds one as a miniquest (null without the list).
// questPoints: the points of every quest of the list, a miniquest 0, a quest with parts left out
//   since its parts carry them (D9); null without the list.
// diaries: the areas whose page arrived and read, in DIARY_PAGES order; none without the quests,
//   since without them no quest link of a diary page could be read as a quest.
// caTasks: null without the dataset and for a copy of it without the tasks' ids (cached by a build
//   before them), never an empty list in place of one not known.
export function buildProgressCatalogue({ quests = null, questList = null, pages = null, caTasks = null, milestones = null, questNames = null, bossKeys = null, index = null } = {}) {
  const problems = [];
  const lacking = new Set();
  const problem = (text) => problems.push(text);
  const note = (part, read) => read.problems.forEach((text) => problem(`${part}: ${text}`));

  // The quest list and the quests.
  const listHtml = typeof questList?.html === 'string' ? questList.html : null;
  if (listHtml === null) lacking.add('quest-list');
  const list = listHtml === null ? null : readQuestList(listHtml, { names: questNames });
  if (list !== null) note('quest list', list);

  const rows = Array.isArray(quests?.rows) ? quests.rows : null;
  if (rows === null) lacking.add('quests');
  const read = rows === null ? null : readQuestRows(rows, { names: questNames, bossKeys, list });
  if (read !== null) note('quest bucket', read);
  const listed = (read?.quests ?? []).filter((entry) => list === null || list.rows.has(entry.key));
  const leftOut = (read?.quests ?? []).length - listed.length;
  if (leftOut > 0) problem(`quests: ${leftOut} pages of the quest bucket are no quest of the quest list and are left out`);
  // mini: the quest list's word that the entry is a miniquest (the review of the built work, finding
  // 14), null without the list.
  const entries = listed.map((entry) => ({
    ...entry, requires: resolvedOrManual(entry.requires, index), soft: resolvedOrManual(entry.soft, index), mini: list === null ? null : list.rows.get(entry.key)?.mini === true,
  }));
  const byKey = new Map(entries.map((entry) => [entry.key, entry]));
  const questPoints = list === null ? null : questPointsOf(list, listOf(questNames?.rows));

  // The progress pages.
  const pageValue = isObject(pages) && isObject(pages.pages) ? pages : null;
  if (pageValue === null) lacking.add('progress-pages');
  const globals = isObject(pageValue?.globals) ? pageValue.globals : null;
  const text = (title) => (pageValue === null ? null : pageText(pageValue, title));

  const guideText = text(PROGRESS_PAGES.guide);
  const guideRead = guideText === null ? null : readGuide(guideText, { names: questNames });
  if (guideRead !== null) note('guide', guideRead);
  const unlocksText = text(PROGRESS_PAGES.unlocks);
  const unlocksRead = unlocksText === null ? null : readUnlocks(unlocksText, { names: questNames });
  if (unlocksRead !== null) note('notable unlocks', unlocksRead);

  const diaries = rows === null ? [] : DIARY_PAGES.flatMap((title) => {
    const content = text(title);
    if (content === null) return [];
    const area = readDiaryPage(title, content, { quests: entries, bossKeys, globals });
    note('diaries', area);
    if (area.area === null) return [];
    const tiers = Object.fromEntries(DIARY_TIERS.map((tier) => {
      const { requires, soft, ...rest } = area.area.tiers[tier];
      return [tier, { ...rest, requires: resolvedOrManual(requires, index), soft: resolvedOrManual(soft, index) }];
    }));
    return [{ ...area.area, tiers }];
  });

  const caText = text(PROGRESS_PAGES.ca);
  const caRead = caText === null ? null : readCaPage(caText, { globals });
  if (caRead !== null) note('Combat Achievements', caRead);
  const completionText = text(PROGRESS_PAGES.completion);
  const completion = completionText === null ? null : readCaCompletion(completionText);

  // The Combat Achievement tasks.
  const taskRows = Array.isArray(caTasks?.tasks) ? caTasks.tasks : null;
  const tasks = taskRows === null ? [] : readCaTasks(taskRows, completion?.figures ?? null);
  const caTaskList = tasks.length > 0 ? tasks : null;
  if (caTaskList === null) lacking.add('combat-achievements');

  return {
    quests: entries,
    byKey,
    questPoints,
    questParts: partsOf(questNames),
    guide: guideRead?.rows ?? null,
    unlocks: unlocksRead?.byQuest ?? null,
    diaries,
    caTiers: caRead?.tiers ?? null,
    caTasks: caTaskList,
    caByGroup: caGroups(caTaskList ?? [], bossKeys),
    milestones: milestonesOf(milestones, index, problem),
    problems,
    // In the order of the registry.
    missing: ['quests', 'quest-list', 'progress-pages', 'combat-achievements'].filter((name) => lacking.has(name)),
  };
}
