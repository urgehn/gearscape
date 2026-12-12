// The goals of an account (the stage 3b part 1 plan, D11, D13, D18; 5.6; base 9.6 with the
// amendment's 2 and 15): one goal per quest of the catalogue, diary tier, the next Combat
// Achievement tier, validated milestone, boss to learn or to farm, the current Slayer task, and
// the skill levels that are the last thing another goal misses. Each says whether the account has
// done it (true, false, or null where the sync cannot say), what it requires with every leaf's
// answer and sentence, what it leads to and what it gives. rank.js puts them in order.
//
// GoalRow {
//   id, type: 'quest'|'diary'|'ca'|'unlock'|'bossLearn'|'bossFarm'|'skill'|'slayer', title, wikiPage,
//   done: true|false|null,     null: not known (D11); a goal of null is never one to do now
//   group, why, readiness, effort, score: null here; rankGoals() gives them (the figures are
//                              read by closest(), checkProgress() and the dry run, never shown)
//   requires, softReq,         the trees (5.6: a quest's QuestEntry.requires and soft, …); null for none
//   status, soft,              evaluateReq of requires and of soft (soft null where there is none)
//   caution: boolean,          a boss whose row of the boss list is 'caution' (a recommended level
//                              short, a gear gap, a required item or a supply not found): its
//                              leaves can all be met, and the list and Next steps still agree
//   leaves: [Leaf],            every leaf of requires, then of soft, in tree order; of a choice
//                              (`any`) that is met only the leaves of its first met alternative
//   state, control, line, leads, rewards, extra: the Reasons and the control of 5.6
//   advice: { id, have: false }|null   where every requirement is met and advice not known holds the
//                              goal out of Do now, the mark of the first such line of advice ("I have
//                              this" on the row of Next steps; the review of the built work, finding 6)
//   basis: { order, length, tasks, weight, gpPerHour, tier, lowestReady, need, xpGap, direct,
//            twoSteps, completes, quests }   what rank.js scores the goal by (plain data);
//            lowestReady: a boss to learn on the tier the ladder's bonus goes to (learnTierOf())
// }
// Leaf { key, req, status, reason, soft: boolean, notes: [Reason], mark: { id, have }|null,
//        gap: number|null, span: number|null, choice: { key, alt, status, text, reason }|null,
//        goal: goalId|null }   span: the points a Combat Achievement tier spans (caSpanOf()), which
//        its gap is measured against
//        choice: the choice that is not met the leaf is an alternative of (choiceOf()); its leaves
//        are one requirement of the goal's line (leafUnits()) and stand under its heading   notes: DIARY_LEVELS_NOTE, REQ_BOOSTABLE,
//        REQ_TO_START; mark: "I have this" (have false) or "Undo" (have true) where only the user
//        can answer; gap: the xp still needed of a skill level, the points still needed of a Combat
//        Achievement tier; goal: the goal a hard leaf names (a quest, a diary tier, the Combat
//        Achievement goal, a milestone by its mark, a boss by its kills), null for none
//
// Everything here is plain data, and building twice from the same input gives the same goals.

import { diaryAreaSlug, diaryMarkId, sectionValue } from '../account.js';
import { LADDER_TIERS } from '../bosses/ladder.js';
import { formatNumber, slugOf } from '../format.js';
import { describeChoice, describeReq, evaluateReq, findDiary, findQuestState, markOf, questKey, sameQuest } from '../requirements/evaluate.js';
import { reqDetails, reqReason } from '../requirements/reqReason.js';
import { reason } from '../setup/reasons.js';
import { SKILLS, xpForLevel } from '../skills.js';
import { linkKey } from '../travel/transports.js';
import { CA_TIERS, caPoints } from './combat.js';
import { DIARY_TIERS } from './diaries.js';

// The goal types, in the order of GoalRow.type: the order ties are broken by.
export const GOAL_TYPES = Object.freeze(['quest', 'diary', 'ca', 'unlock', 'bossLearn', 'bossFarm', 'skill', 'slayer']);
// How many names a list of a row passes (5.8); the rest are counted in `more`.
export const LIST_SHOWN = 3;

const MILESTONE_MARK = 'progress:milestone:';
const SKILL_NAMES = new Map(SKILLS.map(({ key, name }) => [key, name]));

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const own = (record, key) => (isObject(record) && typeof key === 'string' && Object.hasOwn(record, key) ? record[key] : undefined);

// The id of the mark of a milestone, "I have this" of the milestone itself (D10, D18).
export const milestoneMarkId = (id) => `${MILESTONE_MARK}${id}`;

// The ids of the goals (5.6).
export const questGoalId = (name) => `quest:${slugOf(name)}`;
export const diaryGoalId = (area, tier) => `diary:${diaryAreaSlug(area)}:${tier}`;
const caGoalId = (tier) => `ca:${slugOf(tier)}`;

// A list of names as a row passes it: the first three, and how many more there are.
function shortList(texts) {
  const items = texts.slice(0, LIST_SHOWN);
  const more = texts.length - items.length;
  return more > 0 ? { items, more } : { items };
}

// --- Leaves --------------------------------------------------------------------------------------

// The single requirements of a tree, in order, each with the place in the top `all` it stands in
// (`top`, for a quest's "required to start") and the choice it is an alternative of (`choice`: the
// outermost `any` of two alternatives or more above it that is not met, with the place of the
// alternative it stands in; null for none). A choice that is met gives only the leaves of its first
// met alternative: those are what meets it. counter: the number of the next choice of the tree.
function leavesOf(req, ctx, top = null, found = [], choice = null, counter = { n: 0 }) {
  if (!isObject(req)) return found;
  if (req.t === 'all' || req.t === 'any') {
    const parts = listOf(req.of);
    const status = req.t === 'any' ? evaluateReq(req, ctx).status : null;
    if (status === 'met') return leavesOf(parts.find((part) => evaluateReq(part, ctx).status === 'met'), ctx, top, found, choice, counter);
    const opens = req.t === 'any' && choice === null && parts.length > 1;
    const own = opens ? { n: counter.n, req, status } : null;
    if (opens) counter.n += 1;
    parts.forEach((part, i) => leavesOf(part, ctx, top ?? (req.t === 'all' ? i : null), found, own === null ? choice : { ...own, alt: i }, counter));
    return found;
  }
  found.push({ req, top, choice });
  return found;
}

// The points a Combat Achievement tier spans (the review of the built work, finding 8): its threshold
// less that of the tier below it (0 below Easy); null where either is not known.
function caSpanOf(req, ctx) {
  if (req.t !== 'ca') return null;
  const rows = listOf(ctx.caTiers?.tiers);
  const at = CA_TIERS.findIndex((tier) => lower(tier) === lower(req.tier));
  const thresholdOf = (tier) => rows.find((row) => lower(row?.name) === lower(tier))?.threshold;
  const own = at === -1 ? undefined : thresholdOf(CA_TIERS[at]);
  const below = at === 0 ? 0 : at > 0 ? thresholdOf(CA_TIERS[at - 1]) : undefined;
  return isNumber(own) && isNumber(below) && own > below ? own - below : null;
}

// The xp still needed of a skill level, the points still needed of a Combat Achievement tier,
// where they are known; null for every other leaf.
function gapOf(req, evaluated, ctx) {
  if (req.t === 'skill') return evaluated.xpGap;
  if (req.t !== 'ca' || evaluated.status !== 'unmet') return null;
  const points = caPoints(sectionValue(ctx.account, 'ca'), ctx.caTiers ?? null);
  const tier = listOf(ctx.caTiers?.tiers).find((row) => lower(row?.name) === lower(req.tier));
  return points !== null && isNumber(tier?.threshold) ? Math.max(0, tier.threshold - points) : null;
}

// The choice a leaf is an alternative of, as a Leaf carries it (the review of the built work,
// finding 2): { key, alt, status, text, reason }: key the choice's own ('choice:<n>', 'soft:' in
// front for advice), alt the place of the alternative the leaf stands in, status the choice's
// ('unmet' or 'unknown'), text its words as one requirement (describeChoice()), reason the heading
// its alternatives stand under (REQ_CHOICE_MISSING, REQ_CHOICE_UNKNOWN).
function choiceOf(choice, ctx, soft) {
  if (choice === null) return null;
  return {
    key: `${soft ? 'soft:' : ''}choice:${choice.n}`,
    alt: choice.alt,
    status: choice.status,
    text: describeChoice(choice.req, { bossName: ctx.bossName, self: ctx.self }),
    reason: reason(choice.status === 'unmet' ? 'REQ_CHOICE_MISSING' : 'REQ_CHOICE_UNKNOWN'),
  };
}

// tree: requires or soft. → [Leaf]. notes(req, top) gives the notes a leaf carries besides the
// wiki's word on a boost.
function leafRows(tree, ctx, soft, notes = () => []) {
  const seen = new Set();
  return leavesOf(tree, ctx).flatMap(({ req, top, choice }) => {
    const key = `${soft ? 'soft:' : ''}${JSON.stringify(req)}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const evaluated = evaluateReq(req, ctx);
    const { status, reason: said } = reqReason(req, ctx);
    const mark = markOf(req, ctx);
    return [{
      key,
      req,
      status,
      reason: said,
      soft,
      notes: notes(req, top),
      mark: mark !== null && (status !== 'met' || mark.have === true) ? mark : null,
      gap: gapOf(req, evaluated, ctx),
      span: caSpanOf(req, ctx),
      choice: choiceOf(choice, ctx, soft),
    }];
  });
}

const statusOf = (tree, ctx) => (isObject(tree) ? evaluateReq(tree, ctx).status : 'met');

// The words of a leaf: those its sentence names it by (reqReason()'s text, which names the boss of
// a kill count outside that boss's own row).
export const leafWords = (leaf) => leaf?.reason?.params?.text ?? describeReq(leaf?.req);

// leaves: leaves of one goal, in tree order. → [Unit], what the line of a goal names one by one (the
// review of the built work, finding 2): a leaf outside every choice is a unit of its own
// { status, text, leaves: [leaf], choice: null }; the leaves of one choice that is not met are one
// unit { status, text, leaves, choice } with the choice's status and words.
export function leafUnits(leaves) {
  const units = [];
  const byChoice = new Map();
  for (const leaf of listOf(leaves)) {
    const choice = isObject(leaf?.choice) ? leaf.choice : null;
    if (choice === null) {
      units.push({ status: leaf.status, text: leafWords(leaf), leaves: [leaf], choice: null });
    } else if (byChoice.has(choice.key)) {
      byChoice.get(choice.key).leaves.push(leaf);
    } else {
      const unit = { status: choice.status, text: choice.text, leaves: [leaf], choice };
      byChoice.set(choice.key, unit);
      units.push(unit);
    }
  }
  return units;
}

// unit: a unit of leafUnits() that is not met. → its words in the line of a goal: those of the
// requirement, and how far the account is from it where that is known: "343 quest points (you have
// 303)", "Hard Combat Achievements (168 more points)". An item is said not to be found, so that
// "Mimic" is not read as the boss. A choice keeps its own words.
export function missingWords(unit) {
  const [leaf] = unit.leaves;
  if (unit.choice !== null) return unit.text;
  if (leaf.req?.t === 'item') return `${unit.text} (item not found)`;
  if (leaf.req?.t === 'ca' && isNumber(leaf.gap)) return `${unit.text} (${formatNumber(leaf.gap)} more ${leaf.gap === 1 ? 'point' : 'points'})`;
  const have = leaf.reason?.params?.have;
  return isNumber(have) ? `${unit.text} (you have ${formatNumber(have)})` : unit.text;
}

// unit: a unit of leafUnits() that is a choice. → its alternatives, each the leaves it holds, in
// the order of the choice.
export function alternativesOf(unit) {
  const alts = new Map();
  for (const leaf of unit.leaves) alts.set(leaf.choice?.alt ?? 0, [...(alts.get(leaf.choice?.alt ?? 0) ?? []), leaf]);
  return [...alts.values()];
}

// The line of a goal (5.6): what of its hard requirement is missing, else what is not known, else
// that every requirement is met; and GOAL_SOFT where advice is not met or not known. A choice that
// is not met is one requirement of the line, named by its alternatives ("Rope or Hard Desert Diary").
function lineOf(leaves) {
  const hard = leafUnits(leaves.filter((leaf) => !leaf.soft));
  const unmet = hard.filter((unit) => unit.status === 'unmet');
  if (unmet.length > 0) return reason('GOAL_MISSING', shortList(unmet.map(missingWords)));
  const unknown = hard.filter((unit) => unit.status === 'unknown');
  if (unknown.length > 0) return reason('GOAL_UNKNOWN', shortList(unknown.map((unit) => unit.text)));
  return reason('GOAL_MET');
}

function softLine(leaves) {
  const open = leafUnits(leaves.filter((leaf) => leaf.soft)).filter((unit) => unit.status !== 'met');
  return open.length > 0 ? [reason('GOAL_SOFT', shortList(open.map((unit) => unit.text)))] : [];
}

const doneOf = (answer) => (answer === 'met' ? true : answer === 'unmet' ? false : null);

// What every goal has; `fields` gives the rest. The order is the goal's place among all of them.
function goalRow(fields, ctx) {
  const { requires = null, soft = null, notes, extra = [], basis = {}, ...rest } = fields;
  const leaves = [...leafRows(requires, ctx, false, notes), ...leafRows(soft, ctx, true)];
  const status = statusOf(requires, ctx);
  const softStatus = isObject(soft) ? statusOf(soft, ctx) : null;
  // Where every requirement is met and advice only the user can confirm keeps the goal out of Do now
  // (the review of the built work, finding 6), the mark of the first such advice, for its row.
  const advice = status === 'met' && softStatus !== null && softStatus !== 'met'
    ? leaves.find((leaf) => leaf.soft && leaf.status === 'unknown' && leaf.mark?.have === false)?.mark ?? null
    : null;
  return {
    group: null,
    why: null,
    readiness: null,
    effort: null,
    score: null,
    status,
    soft: softStatus,
    caution: false,
    leaves,
    state: null,
    control: null,
    advice: advice === null ? null : { id: advice.id, have: false },
    line: lineOf(leaves),
    leads: null,
    rewards: null,
    ...rest,
    requires,
    softReq: soft,
    extra: [...extra, ...softLine(leaves)],
    basis: {
      order: 0, length: null, tasks: null, weight: null, gpPerHour: null, tier: null, lowestReady: false, need: null,
      xpGap: isObject(requires) ? evaluateReq(requires, ctx).xpGap : null, direct: [], twoSteps: [], completes: [], quests: [],
      ...basis,
    },
  };
}

// --- The goals of each type ----------------------------------------------------------------------

// The experience a quest gives by the Optimal quest guide, as reward names: "12,175 Hitpoints
// experience".
function questRewards(entry, catalogue) {
  const row = listOf(catalogue.guide).find((guide) => guide?.kind === 'quest' && questKey(guide.name) === entry.key);
  const xp = Object.entries(isObject(row?.xp) ? row.xp : {})
    .filter(([skill, amount]) => SKILL_NAMES.has(skill) && isNumber(amount) && amount > 0)
    .map(([skill, amount]) => `${formatNumber(amount)} ${SKILL_NAMES.get(skill)} experience`);
  const unlocks = catalogue.unlocks instanceof Map ? listOf(catalogue.unlocks.get(entry.key)).map((unlock) => unlock.text).filter(isText) : [];
  const items = [...new Set([...xp, ...unlocks])];
  return items.length > 0 ? reason('GOAL_REWARDS', { items }) : null;
}

function questGoals(catalogue, account, ctx) {
  const parts = isObject(catalogue.questParts) ? catalogue.questParts : null;
  return listOf(catalogue.quests).map((entry) => {
    const state = findQuestState(account, entry.name, parts);
    const done = state === null ? null : state === 'FINISHED';
    const hasParts = parts !== null && Object.hasOwn(parts, entry.key);
    const toStart = new Set(listOf(entry.toStart));
    return goalRow({
      id: questGoalId(entry.name),
      type: 'quest',
      title: entry.name,
      wikiPage: entry.page,
      done,
      requires: entry.requires,
      soft: entry.soft,
      notes: (req, top) => reqDetails(req, { toStart: top !== null && toStart.has(top) }),
      state: done === null ? reason('GOAL_STATE_UNKNOWN', { kind: 'quest' }) : null,
      // A quest with parts takes its state from them: they carry the select (D28).
      control: done === null && !hasParts ? { kind: 'questState', name: entry.name } : null,
      rewards: questRewards(entry, catalogue),
      extra: isText(entry.difficulty) && isText(entry.length) ? [reason('QUEST_LENGTH', { difficulty: entry.difficulty, length: entry.length })] : [],
      basis: { length: entry.length ?? null },
    }, ctx);
  });
}

// The names a reward or a notable unlock may name a milestone by: its page and its name.
const milestoneNames = (milestones) => new Map(milestones.flatMap((row) => [[lower(row.page), row], [lower(row.name), row]]));

// Whether a requirement tree needs a diary tier of an area: a leaf of it in the tree or an `all` of
// it, never an alternative of a choice (the review of the built work, finding 12: the Elite
// Lumbridge & Draynor Diary only stands in for a staff at the fairy rings).
function namesTier(req, area, tier) {
  if (!isObject(req)) return false;
  if (req.t === 'all') return listOf(req.of).some((part) => namesTier(part, area, tier));
  return req.t === 'diary' && diaryAreaSlug(req.area) === diaryAreaSlug(area) && lower(req.tier) === tier;
}

// milestones: the catalogue's validated milestones. transports: transports.json, or null.
// → (reward, { area, tier }) → Reason|null: why a reward of a diary tier ({ text, links }) matters
// (D15): one of its links names a milestone Next steps follows whose own requirement names this
// tier, so that the tier does unlock it (DIARY_REWARD_MILESTONE: "Morytania legs 3", and not the
// Bonecrusher an Elite reward improves or the Slayer helmet a reward lets stand in for a helm);
// else one of its links is an item method of the table of transports that Getting there can
// suggest (DIARY_REWARD_TRAVEL, the link as the reward writes it); null for any other reward.
export function rewardJudge({ milestones = [], transports = null } = {}) {
  const named = milestoneNames(listOf(milestones));
  const travel = new Set(listOf(transports?.methods)
    .filter((method) => isObject(method) && method.validated === true && method.kind === 'item')
    .flatMap((method) => [method.name, ...listOf(method.links)].map(linkKey).filter((key) => key !== null)));
  return (reward, { area = null, tier = null } = {}) => {
    const links = listOf(reward?.links).filter(isText);
    const milestone = links.map((link) => named.get(lower(link)))
      .find((row) => row !== undefined && isText(row.name) && namesTier(row.requires, area, tier));
    if (milestone !== undefined) return reason('DIARY_REWARD_MILESTONE', { milestone: milestone.name });
    const item = links.find((link) => travel.has(linkKey(link)));
    return item === undefined ? null : reason('DIARY_REWARD_TRAVEL', { item });
  };
}

function diaryGoals(catalogue, account, ctx, transports) {
  const synced = sectionValue(account, 'diaries') !== null;
  const matters = rewardJudge({ milestones: catalogue.milestones, transports });
  return listOf(catalogue.diaries).flatMap((area) => DIARY_TIERS.map((tier) => {
    const read = area.tiers?.[tier] ?? {};
    const mark = diaryMarkId(area.area, tier);
    // The exporter's `complete` of the tier where the sync has diaries; else the mark, or not known.
    const complete = synced ? own(findDiary(account, area.area), tier) : undefined;
    const done = synced ? (typeof complete === 'boolean' ? complete : null) : own(account?.manual?.unlocks, mark) === true ? true : null;
    const forQuest = new Set(listOf(read.forQuest));
    // A reward of many lines by its head ("Explorer's ring 3"), the rest by its words.
    const matter = listOf(read.rewards).filter((reward) => matters(reward, { area: area.area, tier }) !== null).map((reward) => (isText(reward.head) ? reward.head : reward.text)).filter(isText);
    return goalRow({
      id: diaryGoalId(area.area, tier),
      type: 'diary',
      title: describeReq({ t: 'diary', area: area.area, tier }),
      wikiPage: area.page ?? null,
      done,
      requires: read.requires ?? null,
      soft: read.soft ?? null,
      notes: (req) => [...(req.t === 'skill' && forQuest.has(req.skill) ? [reason('DIARY_LEVELS_NOTE')] : []), ...reqDetails(req)],
      state: done === null ? reason('GOAL_STATE_UNKNOWN', { kind: 'diary' }) : null,
      // The mark answers only where the sync has no diaries (D8).
      control: done === null && !synced && mark !== null ? { kind: 'mark', id: mark, have: false } : null,
      rewards: matter.length > 0 ? reason('GOAL_REWARDS', { items: [...new Set(matter)] }) : null,
      basis: { tasks: isNumber(read.tasks) ? read.tasks : null },
    }, ctx);
  }));
}

// The next Combat Achievement tier not reached (D11): only with the ca section, its points and the
// tiers' thresholds known. None where every tier is reached, or the next one's threshold is not
// known.
function caGoals(catalogue, account, ctx) {
  const section = sectionValue(account, 'ca');
  const points = section === null ? null : caPoints(section, catalogue.caTiers ?? null);
  if (points === null) return [];
  const next = listOf(catalogue.caTiers?.tiers).find((tier) => !isNumber(tier?.threshold) || tier.threshold > points);
  if (!next || !isNumber(next.threshold) || !CA_TIERS.includes(next.name)) return [];
  const need = next.threshold - points;
  return [goalRow({
    id: caGoalId(next.name),
    type: 'ca',
    title: describeReq({ t: 'ca', tier: next.name }),
    wikiPage: 'Combat Achievements',
    done: false,
    requires: { t: 'ca', tier: next.name },
    extra: [reason('GOAL_CA_POINTS', { points, need, tier: next.name })],
    basis: { need },
  }, ctx)];
}

// The leaves of a requirement that hold for good once met (the review of the built work, finding
// 10): a requirement with what is held now (an item, coins, a Slayer task) taken as met, since it may
// have been spent on the milestone or met when it was got.
export function lastingOf(req) {
  if (!isObject(req)) return req;
  if (req.t === 'all' || req.t === 'any') return { ...req, of: listOf(req.of).map(lastingOf) };
  return ['item', 'gp', 'slayerTask'].includes(req.t) ? { t: 'all', of: [] } : req;
}

// A milestone (D18): had by its mark, else by its `have`, else, where it has none, once its
// requirement is met. Where its `have` is not known (an item a bank-only sync may not see), not
// had where what of its requirement holds for good is known unmet (lastingOf(): Barrows gloves
// without Recipe for Disaster), else not known.
function milestoneGoals(catalogue, account, ctx) {
  return listOf(catalogue.milestones).map((row) => {
    const mark = milestoneMarkId(row.id);
    const marked = own(account?.manual?.unlocks, mark) === true;
    const have = isObject(row.have) ? statusOf(row.have, ctx) : null;
    const done = marked ? true
      : have === null ? doneOf(statusOf(row.requires, ctx))
        : have !== 'unknown' ? doneOf(have)
          : statusOf(lastingOf(row.requires), ctx) === 'unmet' ? false : null;
    return goalRow({
      id: `unlock:${row.id}`,
      type: 'unlock',
      title: row.name,
      wikiPage: row.page ?? null,
      done,
      requires: row.requires ?? null,
      notes: (req) => reqDetails(req),
      state: done === null ? reason('GOAL_STATE_UNKNOWN', { kind: 'unlock' }) : null,
      control: done === null ? { kind: 'mark', id: mark, have: false } : null,
      rewards: isText(row.name) ? reason('GOAL_REWARDS', { items: [row.name] }) : null,
      basis: { weight: isNumber(row.weight) ? row.weight : null },
    }, ctx);
  });
}

// The recommended levels of the ladder (blocks → alternatives → levels) as one requirement: every
// block, one alternative of a block, every level of an alternative. null without any.
function ladderReq(blocks) {
  const allOf = (levels) => ({ t: 'all', of: listOf(levels).map(({ skill, level }) => ({ t: 'skill', skill, level })) });
  const parts = listOf(blocks).filter((alternatives) => listOf(alternatives).length > 0)
    .map((alternatives) => (alternatives.length === 1 ? allOf(alternatives[0]) : { t: 'any', of: alternatives.map(allOf) }));
  return parts.length > 0 ? { t: 'all', of: parts } : null;
}

// The tier of the Bossing Ladder a boss to learn earns the bonus of on (the review of the built work,
// finding 9): of the bosses the account is ready for and known to have no kills of (a kill count of
// 0, never one that is not known), those of the lowest tier at or above the one just over the
// highest tier the account has kills in (the lowest tier where it has none). null where no such
// boss stands.
function learnTierOf(rows) {
  const tierAt = (row) => (LADDER_TIERS.includes(row?.tier) ? LADDER_TIERS.indexOf(row.tier) : -1);
  const killed = listOf(rows).filter((row) => isNumber(row?.experience?.kc) && row.experience.kc > 0).map(tierAt).filter((at) => at !== -1);
  const from = killed.length > 0 ? Math.max(...killed) + 1 : 0;
  const ready = listOf(rows).filter((row) => row?.state === 'ready' && row.experience?.kc === 0).map(tierAt).filter((at) => at >= from);
  return ready.length > 0 ? LADDER_TIERS[Math.min(...ready)] : null;
}

// The bosses (D11): to learn while no kills are recorded, to farm where kills are and the wiki's
// guide gives a rate. A boss with kills and no rate is no goal, nor one whose requirements the
// wiki's pages do not give (its entry's `hard` is null). Each is judged with the boss list's own
// answer to whether the account is on a task for it. A boss whose kill count is not known is one to
// learn without the bonus of the ladder's tier (`lowestReady`: learnTierOf()), which only a count
// of 0 earns (finding 9).
function bossGoals(rows, entries, ctx) {
  const byKey = new Map(listOf(rows).filter(isObject).map((row) => [row.key ?? row.bossKey, row]));
  const learnTier = learnTierOf(rows);
  return listOf(entries).flatMap((entry) => {
    const row = byKey.get(entry?.key);
    if (!row || !Array.isArray(entry.hard)) return [];
    const kc = row.experience?.kc;
    const kills = isNumber(kc) && kc > 0;
    const gp = row.guide?.gpPerHour;
    if (kills && !isNumber(gp)) return [];
    const type = kills ? 'bossFarm' : 'bossLearn';
    // A kill count of the boss itself is said without its name on its own row (finding 3).
    const bossCtx = { ...ctx, onTaskFor: () => row.onTask ?? 'unknown', self: entry.key };
    return [goalRow({
      id: `${kills ? 'farm' : 'learn'}:${entry.key}`,
      type,
      title: row.name ?? entry.name,
      wikiPage: row.wikiPage ?? entry.wikiPage ?? null,
      done: false,
      requires: { t: 'all', of: entry.hard },
      soft: ladderReq(entry.soft),
      notes: (req) => reqDetails(req),
      caution: row.state === 'caution',
      extra: [row.experience?.reason, row.guide?.reason].filter(isObject),
      basis: { gpPerHour: kills ? gp : null, tier: row.tier ?? null, lowestReady: kc === 0 && learnTier !== null && row.tier === learnTier },
    }, bossCtx)];
  });
}

// The pinned Slayer task (5.6): the task the Slayer view shows, never scored.
function slayerGoals(task, ctx) {
  const current = task?.task;
  if (!isObject(current) || !isText(current.name) || (task.state !== 'task' && task.state !== 'bossUnnamed')) return [];
  return [goalRow({
    id: 'slayer:current',
    type: 'slayer',
    title: current.name,
    wikiPage: current.wikiPage ?? null,
    done: false,
    extra: [reason('GOAL_SLAYER', { name: current.name, amount: Number.isInteger(current.amount) ? current.amount : null })],
  }, ctx)];
}

// --- Skill goals (D13) ---------------------------------------------------------------------------

// What only the user can confirm: a leaf not known that "I have this" answers.
const confirmable = (leaf) => leaf.status === 'unknown' && leaf.mark !== null;

// goal: a goal of done false. → { skill, level, confirm: [Unit] } where one skill's level is the last
// thing it misses, by the units of its hard leaves (leafUnits(), the review of the built work,
// finding 2): every unmet unit a level of that skill outside every choice (the highest of them is
// the level), every other unit met or one only the user can confirm (a leaf with its mark, or a
// choice one of whose alternatives holds only such leaves and met ones); else null.
function lastLevel(goal) {
  const open = leafUnits(goal.leaves.filter((leaf) => !leaf.soft)).filter((unit) => unit.status !== 'met');
  const unmet = open.filter((unit) => unit.status === 'unmet');
  const levelOf = (unit) => (unit.choice === null && unit.leaves[0].req.t === 'skill' && isNumber(unit.leaves[0].req.level) ? unit.leaves[0].req : null);
  const first = unmet.length > 0 ? levelOf(unmet[0]) : null;
  if (first === null || !unmet.every((unit) => levelOf(unit)?.skill === first.skill)) return null;
  const confirmed = (unit) => unit.status === 'unknown' && (unit.choice === null
    ? confirmable(unit.leaves[0])
    : alternativesOf(unit).some((alt) => alt.every((leaf) => leaf.status === 'met' || confirmable(leaf))));
  if (!open.every((unit) => unit.status === 'unmet' || confirmed(unit))) return null;
  return { skill: first.skill, level: Math.max(...unmet.map((unit) => levelOf(unit).level)), confirm: open.filter(confirmed) };
}

function skillGoals(goals, account, ctx) {
  const lowest = new Map();
  for (const goal of goals) {
    if (goal.done !== false || goal.type === 'skill' || goal.type === 'slayer') continue;
    const found = lastLevel(goal);
    if (found === null) continue;
    const known = lowest.get(found.skill);
    if (!known || found.level < known.level) lowest.set(found.skill, { level: found.level, goals: [goal], confirm: [...found.confirm] });
    else if (found.level === known.level) {
      known.goals.push(goal);
      known.confirm.push(...found.confirm);
    }
  }
  const skills = sectionValue(account, 'skills');
  return SKILLS.filter(({ key }) => lowest.has(key)).map(({ key, name }) => {
    const { level, goals: completes, confirm } = lowest.get(key);
    const req = { t: 'skill', skill: key, level };
    const xp = own(skills, key)?.xp;
    const xpGap = isNumber(xp) ? Math.max(0, xpForLevel(level) - xp) : null;
    const confirmTexts = [...new Set(confirm.map((unit) => unit.text))];
    return goalRow({
      id: `skill:${key}`,
      type: 'skill',
      title: describeReq(req),
      wikiPage: name,
      done: false,
      requires: req,
      notes: () => [],
      extra: [
        reason('GOAL_SKILL', { skill: name, level, ...shortList(completes.map((goal) => goal.title)), confirm: confirmTexts }),
        ...(xpGap !== null ? [reason('GOAL_XP', { xp: xpGap, skill: name, level })] : []),
      ],
      basis: { completes: completes.map((goal) => goal.id) },
    }, ctx);
  });
}

// --- What leads to what --------------------------------------------------------------------------

// The goals a goal's hard leaves name (5.6, task 7's behaviour 3): a quest by a quest leaf, a diary
// tier by a diary leaf, the Combat Achievement goal by a ca leaf of its tier or a higher one, a
// milestone by the unlock leaf of its mark, a boss by a kill count of it; and a milestone names a
// quest whose notable unlocks name it.
function namerOf(goals, catalogue) {
  const ids = new Set(goals.map((goal) => goal.id));
  const quests = listOf(catalogue.quests);
  const questGoal = (name) => {
    const key = questKey(name);
    const entry = catalogue.byKey instanceof Map && catalogue.byKey.has(key)
      ? catalogue.byKey.get(key)
      : (() => {
        const found = quests.filter((candidate) => sameQuest(candidate.name, name));
        return found.length === 1 ? found[0] : null;
      })();
    const id = entry ? questGoalId(entry.name) : null;
    return id !== null && ids.has(id) ? id : null;
  };
  const caGoal = goals.find((goal) => goal.type === 'ca') ?? null;
  const caAt = caGoal === null ? -1 : CA_TIERS.indexOf(caGoal.requires.tier);
  const bosses = new Map(goals.filter((goal) => goal.type === 'bossLearn' || goal.type === 'bossFarm').map((goal) => [goal.id.slice(goal.id.indexOf(':') + 1), goal.id]));

  return (req) => {
    switch (req.t) {
      case 'quest': return questGoal(req.quest);
      case 'diary': {
        const id = diaryGoalId(req.area, lower(req.tier));
        return ids.has(id) ? id : null;
      }
      case 'ca': {
        const at = CA_TIERS.findIndex((tier) => tier.toLowerCase() === lower(req.tier));
        return caGoal !== null && at >= caAt ? caGoal.id : null;
      }
      case 'unlock': {
        const id = isText(req.id) && req.id.startsWith(MILESTONE_MARK) ? `unlock:${req.id.slice(MILESTONE_MARK.length)}` : null;
        return id !== null && ids.has(id) ? id : null;
      }
      case 'kc': return bosses.get(req.boss) ?? null;
      default: return null;
    }
  };
}

// The edges: for each goal of done false, the goals it names.
function namedBy(goals, catalogue, name) {
  const byMilestoneName = milestoneNames(goals.filter((goal) => goal.type === 'unlock').map((goal) => ({ page: goal.wikiPage, name: goal.title, id: goal.id })));
  const names = new Map();
  for (const goal of goals) {
    if (goal.done !== false || goal.type === 'skill' || goal.type === 'slayer') continue;
    // An alternative of a choice is no step the goal needs (the review of the built work, finding 2).
    const named = new Set(goal.leaves.filter((leaf) => !leaf.soft && leaf.choice === null).map((leaf) => name(leaf.req)).filter((id) => id !== null && id !== goal.id));
    names.set(goal.id, named);
  }
  // A quest whose notable unlocks name a milestone leads to it.
  if (catalogue.unlocks instanceof Map) {
    for (const goal of goals.filter((candidate) => candidate.type === 'quest')) {
      const entry = catalogue.byKey instanceof Map ? catalogue.byKey.get(questKey(goal.title)) : null;
      for (const unlock of listOf(entry ? catalogue.unlocks.get(entry.key) : null)) {
        for (const link of listOf(unlock.links)) {
          const milestone = byMilestoneName.get(lower(link));
          if (milestone && names.has(milestone.id)) names.get(milestone.id).add(goal.id);
        }
      }
    }
  }
  return names;
}

function withLeads(goals, catalogue) {
  const name = namerOf(goals, catalogue);
  const names = namedBy(goals, catalogue, name);
  const direct = new Map(goals.map((goal) => [goal.id, []]));
  for (const [by, named] of names) for (const id of named) direct.get(id)?.push(by);
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  return goals.map((goal) => {
    const first = goal.type === 'skill' ? goal.basis.completes : direct.get(goal.id) ?? [];
    const firstSet = new Set(first);
    const second = goal.type === 'skill' ? [] : [...new Set(first.flatMap((id) => direct.get(id) ?? []))].filter((id) => id !== goal.id && !firstSet.has(id));
    const titles = first.map((id) => byId.get(id)?.title).filter(isText);
    // Each hard leaf with the goal it names, where it names one.
    const leaves = goal.leaves.map((leaf) => {
      const named = leaf.soft ? null : name(leaf.req);
      return { ...leaf, goal: named === goal.id ? null : named };
    });
    return {
      ...goal,
      leaves,
      leads: titles.length > 0 ? reason('GOAL_LEADS_TO', { n: titles.length, items: titles.slice(0, LIST_SHOWN) }) : null,
      basis: {
        ...goal.basis,
        direct: goal.type === 'skill' ? [] : first,
        twoSteps: second,
        // The goals of the quests an unmet hard leaf names: their own effort adds to this one's.
        quests: leaves.filter((leaf) => leaf.status === 'unmet' && leaf.req.t === 'quest' && leaf.goal !== null && leaf.choice === null).map((leaf) => leaf.goal),
      },
    };
  });
}

// account: the account. catalogue: the ProgressCatalogue (catalogue.js). rows: the BossRows of the
// boss list. entries: the BossEntries of the boss catalogue (their hard requirements and the
// ladder's recommended levels). task: the SlayerView, or null. reqCtx: the context of evaluateReq
// (reqContext() with the catalogue's questPoints, caTiers and questParts). transports:
// transports.json, whose item methods make a diary reward one that matters (rewardJudge()), or null.
// → [GoalRow]: every goal, the done ones too (a done goal is no step, and its page still opens), in
// the order quests, diary tiers, the Combat Achievement goal, milestones, bosses, skills, the task.
export function buildGoals({ account = null, catalogue = null, rows = [], entries = [], task = null, reqCtx = null, transports = null } = {}) {
  // The names a kill count names its boss by (the review of the built work, finding 3): the boss
  // entries', else the rows'; a context that brings its own keeps it.
  const names = new Map([...listOf(rows), ...listOf(entries)].filter((each) => isObject(each) && isText(each.name)).map((each) => [each.key ?? each.bossKey, each.name]));
  const ctx = { bossName: (key) => names.get(key) ?? null, ...(reqCtx ?? {}), account };
  const progress = catalogue ?? {};
  const authored = [
    ...questGoals(progress, account, ctx),
    ...diaryGoals(progress, account, ctx, transports),
    ...caGoals(progress, account, ctx),
    ...milestoneGoals(progress, account, ctx),
    ...bossGoals(rows, entries, ctx),
  ];
  const seen = new Set();
  const unique = authored.filter((goal) => !seen.has(goal.id) && seen.add(goal.id));
  const goals = [...unique, ...skillGoals(unique, account, ctx), ...slayerGoals(task, ctx)];
  return withLeads(goals, progress).map((goal, order) => ({ ...goal, basis: { ...goal.basis, order } }));
}
