// Loaders of the three datasets the boss list is built from besides gear tables and monsters
// (base spec 6): the wikitext of the pages "Boss" and "Guide:Bossing Ladder", the gp per hour
// of the money making guides, and the Combat Achievement tasks. Each is one request today.

import { WIKI_HOST, WikiError, bucketAll, bucketSelect, fetchPages } from './api.js';

export const BOSS_PAGE_TITLES = Object.freeze({ boss: 'Boss', ladder: 'Guide:Bossing Ladder' });

// The live Boss page has 97 table rows and the ladder six tiers; the buckets hold 642 guides
// and 655 tasks. Far fewer means a page that changed shape or a broken answer.
export const DEFAULT_LIMITS = Object.freeze({ pageSize: 5000, minBossRows: 40, minLadderTiers: 6, minGuides: 300, minTasks: 500 });

const GUIDES = bucketSelect('money_making_guide', ['page_name', 'value']);
const TASKS = bucketSelect('combat_achievement', ['name', 'tier', 'monster', 'id']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';

// Whether the two texts still look like the pages the parsers were written for.
function checkBossPages({ boss, ladder }, limits) {
  if (!/^==\s*List of bosses\s*==\s*$/m.test(boss)) throw new WikiError(`${WIKI_HOST}: the page ${BOSS_PAGE_TITLES.boss} has no list of bosses`);
  const rows = boss.split('\n|-').length - 1;
  if (rows < limits.minBossRows) {
    throw new WikiError(`${WIKI_HOST}: the page ${BOSS_PAGE_TITLES.boss} has ${rows} table rows, expected at least ${limits.minBossRows}`);
  }
  // A heading of the second level whose text names a tier.
  const tiers = [...ladder.matchAll(/^==[^=\n][^\n]*==[ \t]*$/gm)].filter(([heading]) => /tier/i.test(heading)).length;
  if (tiers < limits.minLadderTiers) {
    throw new WikiError(`${WIKI_HOST}: the page ${BOSS_PAGE_TITLES.ladder} has ${tiers} tiers, expected at least ${limits.minLadderTiers}`);
  }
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

// → { tasks: [{ name, tier, monster: string|null }] } in the order of the bucket. A row needs a
// name and a tier; the account's tasks are joined to these by both.
export async function loadCombatAchievements(http, _context, limits = DEFAULT_LIMITS) {
  const tasks = (await bucketAll(http, TASKS, { pageSize: limits.pageSize }))
    .filter((row) => isObject(row) && isText(row.name) && isText(row.tier))
    .map((row) => ({ name: row.name.trim(), tier: row.tier.trim(), monster: isText(row.monster) ? row.monster.trim() : null }));
  if (tasks.length < limits.minTasks) throw new WikiError(`${WIKI_HOST} sent ${tasks.length} Combat Achievement tasks, expected at least ${limits.minTasks}`);
  return { tasks };
}
