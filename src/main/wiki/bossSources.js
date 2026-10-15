// Loaders of the three datasets the boss list is built from besides gear tables and monsters
// (base spec 6): the wikitext of the pages "Boss" and "Guide:Bossing Ladder", the gp per hour
// of the money making guides, and the Combat Achievement tasks. Each is one request today.

import { parseBossPage } from '../../shared/bosses/bossPage.js';
import { parseLadder } from '../../shared/bosses/ladder.js';
import { WIKI_HOST, WikiError, bucketAll, bucketSelect, fetchPages } from './api.js';

export const BOSS_PAGE_TITLES = Object.freeze({ boss: 'Boss', ladder: 'Guide:Bossing Ladder' });

// The live Boss page has 95 rows that name a boss, 57 of them with requirement lines, and the
// ladder 71 rows in six tiers; the buckets hold 642 guides and 655 tasks. Far fewer means a
// page that changed shape or a broken answer. The two bucket minimums stand close to today's
// counts and above 500, so that an answer the server cut to a page of 500 rows fails instead of
// giving guide rates and "x of y" task counts that are silently wrong.
export const DEFAULT_LIMITS = Object.freeze({
  pageSize: 5000,
  minBossRows: 40,
  minRequirementRows: 30,
  minLadderTiers: 6,
  minLadderRows: 50,
  minGuides: 580,
  minTasks: 620,
});

const GUIDES = bucketSelect('money_making_guide', ['page_name', 'value']);
// The task's own words (`task`) and its type are what the Combat Achievements tab lists (D6 of
// the stage 3b part 1 plan); the id joins the wiki's completion figures.
const TASKS = bucketSelect('combat_achievement', ['name', 'tier', 'monster', 'id', 'type', 'task']);
// The fields of a task this build reads. A copy of the dataset cached by a build before the last
// three is of another form.
const TASK_FIELDS = ['name', 'tier', 'monster', 'id', 'type', 'task'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const textOrNull = (value) => (isText(value) ? value.trim() : null);
// The bucket's id is a whole number; one written as digits is read as one.
const idOf = (value) => (Number.isInteger(value) && value >= 0 ? value : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : null);

// Whether the two texts are still pages the parsers can read: each is read with the parser
// the app reads it with, and what comes out is counted. The messages hold counts only.
function checkBossPages({ boss, ladder }, limits) {
  const need = (page, count, what, least) => {
    if (count < least) throw new WikiError(`${WIKI_HOST}: the page ${page} has ${count} ${what}, expected at least ${least}`);
  };

  const bossRows = parseBossPage(boss);
  need(BOSS_PAGE_TITLES.boss, bossRows.filter((row) => row.names.length > 0).length, 'rows that name a boss', limits.minBossRows);
  need(BOSS_PAGE_TITLES.boss, bossRows.filter((row) => row.lines.length > 0).length, 'rows with requirements', limits.minRequirementRows);

  const ladderRows = parseLadder(ladder);
  need(BOSS_PAGE_TITLES.ladder, new Set(ladderRows.map((row) => row.tier)).size, 'tiers', limits.minLadderTiers);
  need(BOSS_PAGE_TITLES.ladder, ladderRows.length, 'rows', limits.minLadderRows);
}

// → { boss: { revid, timestamp, content }, ladder: { revid, timestamp, content } }
export async function loadBossPages(http, _context, limits = DEFAULT_LIMITS) {
  const pages = await fetchPages(http, Object.values(BOSS_PAGE_TITLES), { content: true });
  const value = {};
  for (const [key, title] of Object.entries(BOSS_PAGE_TITLES)) {
    const { revid, timestamp, content } = pages.get(title);
    if (typeof content !== 'string') throw new WikiError(`${WIKI_HOST} has no text for the page ${title}`);
    value[key] = { revid, timestamp, content };
  }
  checkBossPages({ boss: value.boss.content, ladder: value.ladder.content }, limits);
  return value;
}

// The bucket's `value` is a decimal number in a text. No number is not a profit of nothing.
function gpPerHour(value) {
  const number = typeof value === 'number' ? value : isText(value) ? Number(value) : NaN;
  return Number.isFinite(number) ? number : null;
}

// → { [pageName]: number }: gp per hour of each money making guide. A row without a page or
// without a number is dropped; of a page listed twice the first row counts.
export async function loadMoneyMaking(http, _context, limits = DEFAULT_LIMITS) {
  const guides = new Map();
  for (const row of await bucketAll(http, GUIDES, { pageSize: limits.pageSize })) {
    const gp = isObject(row) ? gpPerHour(row.value) : null;
    if (gp !== null && isText(row.page_name) && !guides.has(row.page_name)) guides.set(row.page_name, gp);
  }
  if (guides.size < limits.minGuides) throw new WikiError(`${WIKI_HOST} sent ${guides.size} money making guides, expected at least ${limits.minGuides}`);
  // fromEntries defines every key as a property of its own, also a page named "__proto__".
  return Object.fromEntries(guides);
}

// → { tasks: [{ name, tier, monster, id, type, task }] } in the order of the bucket: monster, type
// and the task's words (wikitext, as the bucket holds them) null where a row has none, id null
// where it is no whole number. A row needs a name and a tier; the account's tasks are joined to
// these by both.
export async function loadCombatAchievements(http, _context, limits = DEFAULT_LIMITS) {
  const tasks = (await bucketAll(http, TASKS, { pageSize: limits.pageSize }))
    .filter((row) => isObject(row) && isText(row.name) && isText(row.tier))
    .map((row) => ({
      name: row.name.trim(),
      tier: row.tier.trim(),
      monster: textOrNull(row.monster),
      id: idOf(row.id),
      type: textOrNull(row.type),
      task: textOrNull(row.task),
    }));
  if (tasks.length < limits.minTasks) throw new WikiError(`${WIKI_HOST} sent ${tasks.length} Combat Achievement tasks, expected at least ${limits.minTasks}`);
  return { tasks };
}

// Whether a copy of combat-achievements is of the form loadCombatAchievements() gives: every task
// with each of its fields, null among them. A copy cached before the id, the type and the words
// were kept is not, and is fetched again.
export function isCurrentCombatAchievements(value) {
  return isObject(value) && Array.isArray(value.tasks) && value.tasks.every((task) => isObject(task) && TASK_FIELDS.every((field) => Object.hasOwn(task, field)));
}
