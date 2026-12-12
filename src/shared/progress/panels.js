// "What do I need" (the stage 3b part 1 plan, D14; 5.7; amendment 15): the panel of a goal by its
// type. A quest lists its requirements with their marks, the items it needs with what was found of
// each, the enemies to defeat with the boss each is where the boss list has it, its start, its
// rewards, its place in the Optimal quest guide and its length; a diary tier its requirements, the
// earlier tiers of its area not done and its rewards with why one matters; the Combat Achievement
// tier the points held and needed and the bosses with open tasks of that tier; a milestone its
// requirement tree, how the account has it, its bosses and its items with their prices; a boss or
// the Slayer task the row and the activity whose setup and Getting there card the view asks for; a
// skill goal the goals the level completes.
//
// Every sentence is a Reason of the catalogue. Unknown stays unknown: an item that was not found
// is "not found" only where bank, inventory and worn items are all known (as evaluateReq judges an
// item, amendment 17.4), and no count is given where nothing was found.

import { sectionValue } from '../account.js';
import { resolveName } from '../items/wikiIndex.js';
import { evaluateReq, describeReq, questKey } from '../requirements/evaluate.js';
import { tradeOfId } from '../setup/context.js';
import { reason } from '../setup/reasons.js';
import { CA_TIERS, caPoints, joinTasks } from './combat.js';
import { DIARY_TIERS } from './diaries.js';
import { diaryGoalId, milestoneMarkId, rewardJudge } from './goals.js';
import { byName } from './rank.js';

// The modes of the account for which the wiki's notes for ironmen are shown.
const IRON_MODES = new Set(['ironman', 'hardcore', 'ultimate', 'group']);
// The order of the states of a boss row a list of bosses is shown in: ready first.
const STATE_ORDER = ['ready', 'caution'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const own = (record, key) => (isObject(record) && typeof key === 'string' && Object.hasOwn(record, key) ? record[key] : undefined);

// --- Shared readings ----------------------------------------------------------------------------

// The row of the boss list whose key, wiki page or name is `name`, ignoring case; null for none.
export function bossRowNamed(rows, name) {
  const wanted = lower(name);
  if (wanted === '') return null;
  return listOf(rows).find((row) => isObject(row) && [row.key, row.wikiPage, row.name].some((value) => lower(value) === wanted)) ?? null;
}

const rowByKey = (rows, key) => listOf(rows).find((row) => isObject(row) && row.key === key) ?? null;
const statePlace = (state) => (STATE_ORDER.includes(state) ? STATE_ORDER.indexOf(state) : STATE_ORDER.length);

// The quest entry of a goal: by the questKey of its title, the game's name.
function entryOf(catalogue, goal) {
  const key = questKey(goal.title);
  if (catalogue?.byKey instanceof Map && catalogue.byKey.has(key)) return catalogue.byKey.get(key);
  return listOf(catalogue?.quests).find((entry) => entry.key === key) ?? null;
}

// --- Quests -------------------------------------------------------------------------------------

// What was found of the ids of a wiki name, over bank, inventory, worn items and storage.
const foundOf = (ids, counts) => [...new Set(listOf(ids))].reduce((sum, id) => sum + (counts instanceof Map ? counts.get(id) ?? 0 : 0), 0);

// One item link of a line, through the wiki item index (resolveName, without groups: a link to a
// page that is no item, such as "Pickaxe" or a skill, is no item here). → its mark, or null.
function linkMark(link, { index, reqCtx }) {
  if (!index || !isText(link?.title)) return null;
  const ref = resolveName(index, null, link.title, null);
  if (ref.kind !== 'item') return null;
  const need = Number.isInteger(link.need) && link.need > 0 ? link.need : 1;
  const have = foundOf(ref.itemIds, reqCtx?.counts);
  const status = have >= need ? 'found' : have > 0 ? 'partial' : reqCtx?.complete === true ? 'notFound' : 'unknown';
  const counts = have > 0 ? { have, ...(status === 'partial' ? { need } : {}) } : {};
  return {
    title: link.title,
    name: ref.wikiName,
    status,
    // 0 only where nothing was found and everything was looked at; else not known.
    have: have > 0 ? have : status === 'notFound' ? 0 : null,
    need,
    reason: reason('QUEST_ITEM', { text: ref.wikiName, status, ...counts }),
  };
}

// items: QuestEntry.items ([{ text, links: [{ title, need }], depth }]). ctx: { index, reqCtx }.
// → [{ text, depth, status, have, need, reason, links }]: every line of the wiki's list. A line is
// marked by the first item it links, the item it names; each item link of it carries its own mark
// in `links` (amendment 15), since the others are alternatives, the means to make it or what the
// wiki says does not work, as its words say. A line that links no item is text (QUEST_ITEM_TEXT).
export function questItemLines(items, ctx = {}) {
  return listOf(items).filter((item) => isText(item?.text)).map((item) => {
    const links = listOf(item.links).map((link) => linkMark(link, ctx)).filter((mark) => mark !== null);
    const depth = Number.isInteger(item.depth) ? item.depth : 0;
    if (links.length === 0) {
      return { text: item.text, depth, status: 'text', have: null, need: null, reason: reason('QUEST_ITEM_TEXT', { text: item.text }), links };
    }
    const [first] = links;
    return { text: item.text, depth, status: first.status, have: first.have, need: first.need, reason: first.reason, links };
  });
}

// The place of a quest in the Optimal quest guide (QUEST_GUIDE), QUEST_NOT_IN_GUIDE where the
// guide does not list it; null without the guide, and for a quest with parts, which the guide
// lists by its parts.
function guideReason(entry, catalogue) {
  const rows = catalogue?.guide;
  if (!Array.isArray(rows)) return null;
  const row = rows.find((guide) => guide?.kind === 'quest' && questKey(guide.name) === entry.key);
  if (row && Number.isInteger(row.at)) return reason('QUEST_GUIDE', { at: row.at, total: rows.length });
  return isObject(catalogue.questParts) && Object.hasOwn(catalogue.questParts, entry.key) ? null : reason('QUEST_NOT_IN_GUIDE');
}

function questPanel(goal, catalogue, ctx) {
  const entry = entryOf(catalogue, goal);
  const start = isText(entry?.start) ? entry.start.trim().replace(/[.\s]+$/, '') : '';
  const mode = ctx.account?.mode;
  return {
    kind: 'quest',
    requirements: goal.leaves,
    toStart: goal.leaves.filter((leaf) => listOf(leaf.notes).some((note) => note?.code === 'REQ_TO_START')).map((leaf) => leaf.key),
    items: questItemLines(entry?.items, ctx),
    enemies: listOf(entry?.enemies).filter((enemy) => isText(enemy?.text)).map((enemy) => ({
      reason: reason('QUEST_ENEMY', { text: enemy.text }),
      bossKey: bossRowNamed(ctx.rows, enemy.link)?.key ?? null,
    })),
    start: start === '' ? null : reason('QUEST_START', { text: start }),
    rewards: goal.rewards ? [goal.rewards] : [],
    guide: entry ? guideReason(entry, catalogue) : null,
    length: isText(entry?.difficulty) && isText(entry?.length) ? reason('QUEST_LENGTH', { difficulty: entry.difficulty, length: entry.length }) : null,
    ironman: IRON_MODES.has(mode) && isText(entry?.ironman) ? reason('QUEST_IRONMAN', { text: entry.ironman }) : null,
    wikiPage: entry?.page ?? goal.wikiPage ?? null,
  };
}

// --- Diary tiers --------------------------------------------------------------------------------

// The area and tier of a diary goal, from the catalogue's areas.
export function diaryTierOf(catalogue, goalId) {
  for (const area of listOf(catalogue?.diaries)) {
    for (const tier of DIARY_TIERS) if (diaryGoalId(area.area, tier) === goalId) return { area, tier };
  }
  return null;
}

// rewards: the tier's reward bullets. judge: rewardJudge() of goals.js. place: { area, tier }.
// → [{ reason, matters, depth }]: every bullet, those that matter first (D15), each group in the
// page's order.
export function diaryRewards(rewards, judge, place) {
  const all = listOf(rewards).filter((reward) => isText(reward?.text)).map((reward) => ({
    reason: reason('DIARY_REWARD', { text: reward.text }),
    matters: judge(reward, place),
    depth: Number.isInteger(reward.depth) ? reward.depth : 1,
  }));
  return [...all.filter((reward) => reward.matters !== null), ...all.filter((reward) => reward.matters === null)];
}

// The earlier tiers of an area the account has not done, by the done state of their goals (only
// false: a tier whose state is not known is not called not done). → DIARY_PREVIOUS, or null.
export function previousTiers(area, tier, goals) {
  const byId = new Map(listOf(goals).map((goal) => [goal.id, goal]));
  const open = DIARY_TIERS.slice(0, DIARY_TIERS.indexOf(tier)).filter((earlier) => byId.get(diaryGoalId(area, earlier))?.done === false);
  return open.length > 0 ? reason('DIARY_PREVIOUS', { tiers: open.map(capital) }) : null;
}

function diaryPanel(goal, catalogue, ctx) {
  const found = diaryTierOf(catalogue, goal.id);
  if (found === null) return null;
  const { area, tier } = found;
  const judge = rewardJudge({ milestones: catalogue.milestones, transports: ctx.transports ?? null });
  return {
    kind: 'diary',
    area: area.area,
    tier,
    // Each level of forQuest carries DIARY_LEVELS_NOTE among its notes (goals.js).
    requirements: goal.leaves,
    previous: previousTiers(area.area, tier, ctx.goals),
    rewards: diaryRewards(area.tiers?.[tier]?.rewards, judge, { area: area.area, tier }),
    wikiPage: area.page ?? goal.wikiPage ?? null,
  };
}

// --- Combat Achievements ------------------------------------------------------------------------

// The name of the group of the tasks no monster is named for.
const ANY_MONSTER = 'Any monster';

// The boss of a group of Combat Achievement tasks (catalogue.caByGroup): its key where the group is
// a boss of boss-keys.json, its row of the boss list where it has one, else the monster's name. The
// wiki writes "None" for a task done on any monster ("Deal 100 damage to creatures using undead
// thralls").
export function caGroupBoss(key, tasks, rows) {
  const bossKey = typeof key === 'string' && !key.startsWith('monster:') ? key : null;
  const row = bossKey === null ? null : rowByKey(rows, bossKey);
  const monster = listOf(tasks).map((task) => task?.monster).find(isText) ?? (typeof key === 'string' && key.startsWith('monster:') ? key.slice('monster:'.length) : null);
  if (bossKey === null && isText(monster) && monster.trim().toLowerCase() === 'none') return { key: null, monster: null, name: ANY_MONSTER, state: null, activityId: null };
  return {
    key: bossKey,
    monster: isText(monster) ? monster : null,
    name: row?.name ?? (isText(monster) ? monster : bossKey ?? ''),
    state: row?.state ?? null,
    activityId: row?.activityId ?? null,
  };
}

const tierPointsOf = (caTiers) => new Map(listOf(caTiers?.tiers).filter((tier) => Number.isInteger(tier?.points)).map((tier) => [tier.name, tier.points]));

function caPanel(goal, catalogue, ctx) {
  const tier = goal.requires?.tier;
  const section = sectionValue(ctx.account, 'ca');
  const tasks = listOf(catalogue.caTasks);
  const { known, done } = joinTasks(tasks, section);
  const points = tierPointsOf(catalogue.caTiers).get(tier) ?? null;
  const bosses = [];
  const groups = catalogue.caByGroup instanceof Map ? catalogue.caByGroup : new Map();
  for (const [key, members] of groups) {
    const ofTier = listOf(members).filter((task) => task.tier === tier);
    if (ofTier.length === 0) continue;
    const boss = caGroupBoss(key, members, ctx.rows);
    const open = known ? ofTier.filter((task) => done.get(task.id) === false).length : null;
    if (open === 0) continue;
    bosses.push({
      key: boss.key, name: boss.name, state: boss.state, activityId: boss.activityId,
      open,
      points: open !== null && points !== null ? open * points : null,
    });
  }
  bosses.sort((a, b) => statePlace(a.state) - statePlace(b.state) || byName(a.name, b.name));
  return {
    kind: 'ca',
    tier,
    points: caPoints(section, catalogue.caTiers ?? null),
    need: Number.isInteger(goal.basis?.need) ? goal.basis.need : null,
    tasksKnown: known,
    notes: known ? [] : [reason('CA_TASKS_OFF')],
    bosses,
  };
}

// --- Milestones ---------------------------------------------------------------------------------

// The single requirements of a tree, in order.
function leavesIn(req, found = []) {
  if (!isObject(req)) return found;
  if (req.t === 'all' || req.t === 'any') listOf(req.of).forEach((part) => leavesIn(part, found));
  else found.push(req);
  return found;
}

// The first single requirement of a tree that is met, walking the choices that are met.
function metLeaf(req, reqCtx) {
  if (!isObject(req) || evaluateReq(req, reqCtx).status !== 'met') return null;
  if (req.t !== 'all' && req.t !== 'any') return req;
  for (const part of listOf(req.of)) {
    const leaf = metLeaf(part, reqCtx);
    if (leaf !== null) return leaf;
  }
  return null;
}

// How the account has a milestone (MILESTONE_HAVE, D18): its own mark, else what of its `have`
// is met (an item found, a Slayer reward bought, a mark), else what gives it.
function haveHow(row, ctx) {
  if (own(ctx.account?.manual?.unlocks, milestoneMarkId(row.id)) === true) return 'marked';
  const leaf = isObject(row.have) ? metLeaf(row.have, ctx.reqCtx ?? { account: ctx.account }) : null;
  if (leaf?.t === 'item' || leaf?.t === 'gp') return 'found';
  if (leaf?.t === 'slayerUnlock') return 'slayer';
  if (leaf?.t === 'unlock' || leaf?.t === 'manual') return 'marked';
  return 'quest';
}

// The price of an item leaf: the least of what its items cost (tradeOfId), null without one.
function priceOf(leaf, ctx) {
  if (!ctx.index) return null;
  const prices = listOf(leaf.anyOf).map((id) => tradeOfId({ index: ctx.index, prices: ctx.prices ?? null }, id).price).filter((price) => price !== null);
  return prices.length > 0 ? Math.min(...prices) : null;
}

function unlockPanel(goal, catalogue, ctx) {
  const id = goal.id.slice('unlock:'.length);
  const row = listOf(catalogue.milestones).find((milestone) => milestone.id === id) ?? null;
  const leaves = row === null ? [] : [...leavesIn(row.requires), ...leavesIn(row.have)];
  const bosses = [];
  for (const leaf of leaves.filter((candidate) => candidate.t === 'kc')) {
    const boss = rowByKey(ctx.rows, leaf.boss);
    if (boss !== null && !bosses.some((known) => known.key === boss.key)) bosses.push({ key: boss.key, name: boss.name, activityId: boss.activityId ?? null });
  }
  const items = [];
  for (const leaf of leaves.filter((candidate) => candidate.t === 'item')) {
    const name = describeReq(leaf);
    if (!items.some((known) => known.name === name)) items.push({ name, price: priceOf(leaf, ctx) });
  }
  let have = null;
  if (goal.done === null) have = reason('GOAL_STATE_UNKNOWN', { kind: 'unlock' });
  else if (goal.done === true && row !== null) have = reason('MILESTONE_HAVE', { how: haveHow(row, ctx) });
  return { kind: 'unlock', requirements: goal.leaves, have, bosses, items, wikiPage: row?.page ?? goal.wikiPage ?? null };
}

// --- Bosses, the Slayer task, skills ------------------------------------------------------------

function bossPanel(goal, ctx) {
  const key = goal.id.slice(goal.id.indexOf(':') + 1);
  const row = rowByKey(ctx.rows, key);
  return { kind: goal.type, row, activityId: row?.activityId ?? `boss:${key}` };
}

// The activity the Slayer view shows for the task (task.shown), else its own, whose setup the page
// draws; the task's own activity (travelId), whose Getting there the Slayer view draws (a boss task's
// is its boss). The monster picked there is the Slayer view's choice, not the account's, and is not
// known here.
function slayerPanel(ctx) {
  const task = ctx.task?.task;
  const own = isText(task?.activityId) ? task.activityId : null;
  return { kind: 'slayer', activityId: isText(task?.shown) ? task.shown : own, travelId: own, monster: null };
}

function skillPanel(goal, ctx) {
  const { skill, level } = goal.requires ?? {};
  const have = own(sectionValue(ctx.account, 'skills'), skill)?.level;
  const byId = new Map(listOf(ctx.goals).map((other) => [other.id, other]));
  return {
    kind: 'skill',
    skill,
    level,
    have: Number.isInteger(have) ? have : null,
    xpGap: goal.leaves[0]?.gap ?? null,
    completes: listOf(goal.basis?.completes).map((id) => byId.get(id)).filter(isObject),
  };
}

// goal: a GoalRow (goals.js). catalogue: the ProgressCatalogue. ctx: { account, reqCtx (the
// context of evaluateReq: counts, complete), index (the wiki item index), prices, rows (the boss
// rows of the boss list), goals (every goal of the account, buildGoals()), task (the SlayerView),
// transports (transports.json) }. → the Panel of 5.7 by the goal's type; null for a goal of no
// known type, and for a diary goal whose tier the catalogue does not hold.
export function goalPanel(goal, catalogue, ctx = {}) {
  const progress = catalogue ?? {};
  switch (goal?.type) {
    case 'quest': return questPanel(goal, progress, ctx);
    case 'diary': return diaryPanel(goal, progress, ctx);
    case 'ca': return CA_TIERS.includes(goal.requires?.tier) ? caPanel(goal, progress, ctx) : null;
    case 'unlock': return unlockPanel(goal, progress, ctx);
    case 'bossLearn':
    case 'bossFarm': return bossPanel(goal, ctx);
    case 'slayer': return slayerPanel(ctx);
    case 'skill': return skillPanel(goal, ctx);
    default: return null;
  }
}
