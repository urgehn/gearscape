// The Achievement Diaries tab (the stage 3b part 1 plan, D15; 5.7): per area and tier whether it is
// done (the exporter's tier, without the diaries section the user's mark, else not known), what the
// tier requires with every leaf's mark, how far the account is from it (DIARY_GAP), its rewards
// with why one matters, and the tiers closest for the account, as rank.js orders them.
//
// The sync gives tiers, never tasks (DIARY_TIERS_ONLY always stands). A tier the account is not
// known to have done is never called done, and without diaries (no section and no mark) no tier
// is closest. A gap counts what is missing and says how many requirements are not known; it never
// turns those into missing ones.

import { diaryMarkId, sectionValue } from '../account.js';
import { evaluateReq } from '../requirements/evaluate.js';
import { reason } from '../setup/reasons.js';
import { DIARY_TIERS } from './diaries.js';
import { diaryGoalId, leafUnits, rewardJudge } from './goals.js';
import { diaryRewards } from './panels.js';
import { closest, rankGoals } from './rank.js';

// The datasets this tab reads besides the account (the diary pages read their quests by the quest
// bucket).
const DATASETS = ['quests', 'progress-pages'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const own = (record, key) => (isObject(record) && typeof key === 'string' && Object.hasOwn(record, key) ? record[key] : undefined);

// leaves: the leaves of a diary goal (goals.js). reqCtx: the context of evaluateReq.
// → { quests, levels, skills, other, xp, unknown, line }: of the hard requirements, the quests not
// done; the levels short summed over the skills short (each skill by its highest level asked) and
// how many skills that is; the other unmet requirements (a combat level, quest points, a kill, an
// item, a choice none of whose alternatives is met); the experience still needed, only where every
// short skill's is known; the requirements not known (a choice that is not known counts once); and
// DIARY_GAP saying it.
export function diaryGap(leaves, reqCtx) {
  const units = leafUnits(listOf(leaves).filter((leaf) => !leaf.soft));
  const hard = units.filter((unit) => unit.choice === null).map((unit) => unit.leaves[0]);
  const choices = units.filter((unit) => unit.choice !== null);
  const unmet = hard.filter((leaf) => leaf.status === 'unmet');
  const quests = unmet.filter((leaf) => leaf.req?.t === 'quest').length;
  const short = new Map();
  for (const leaf of unmet.filter((candidate) => candidate.req?.t === 'skill')) {
    const { have, xpGap } = evaluateReq(leaf.req, reqCtx);
    const known = short.get(leaf.req.skill);
    if (!Number.isInteger(have)) continue;
    if (!known || leaf.req.level > known.level) short.set(leaf.req.skill, { level: leaf.req.level, have, xpGap });
  }
  const skillLeaves = unmet.filter((leaf) => leaf.req?.t === 'skill').length;
  const levels = [...short.values()].reduce((sum, skill) => sum + Math.max(0, skill.level - skill.have), 0);
  const xps = [...short.values()].map((skill) => skill.xpGap);
  const xp = short.size > 0 && xps.every((gap) => typeof gap === 'number' && gap > 0) ? xps.reduce((sum, gap) => sum + gap, 0) : null;
  const other = unmet.length - quests - skillLeaves + choices.filter((unit) => unit.status === 'unmet').length;
  const unknown = hard.filter((leaf) => leaf.status === 'unknown').length + choices.filter((unit) => unit.status === 'unknown').length;
  const gap = { quests, levels, skills: levels > 0 ? short.size : 0, other, xp, unknown };
  return { ...gap, line: reason('DIARY_GAP', { quests, levels, skills: gap.skills, other, unknown, xp }) };
}

// account: the account. catalogue: the ProgressCatalogue. goals: buildGoals() of the account.
// ranked: rankGoals() of those goals (worked out here where it is not given). reqCtx: the context
// of evaluateReq. transports: transports.json, which says what rewards matter beside the milestones.
// → DiariesView (5.7) { accountId, source, notes, areas, closest, missing }:
//   areas: [{ area, page, tiers: [{ tier, goalId, done, doneFrom, mark, requirements, gap,
//     rewards }] }] in the catalogue's order of areas: done true, false or null (not known);
//     doneFrom 'sync', 'mark' or null; mark { id, have } ("I have this") only where the sync has
//     no diaries; gap null for a tier done; rewards [{ reason, matters, depth }], those that matter
//     first.
//   closest: [{ area, tier, goalId, gap }]: closest() of rank.js over the diary goals (D15).
//   notes: DIARY_UNKNOWN without the diaries section, DIARY_TIERS_ONLY, and DIARY_CLOSEST where
//     a tier is closest.
export function diariesView({ account = null, catalogue = null, goals = [], ranked = null, reqCtx = null, transports = null } = {}) {
  const progress = catalogue ?? {};
  const ctx = reqCtx ?? { account };
  const synced = sectionValue(account, 'diaries') !== null;
  const sectionInfo = account?.sections?.diaries;
  const byGoal = new Map(listOf(goals).map((goal) => [goal.id, goal]));
  const judge = rewardJudge({ milestones: progress.milestones, transports });
  const tierOf = new Map();

  const areas = listOf(progress.diaries).map((area) => ({
    area: area.area,
    page: area.page ?? null,
    tiers: DIARY_TIERS.map((tier) => {
      const goalId = diaryGoalId(area.area, tier);
      const goal = byGoal.get(goalId);
      const done = goal?.done ?? null;
      const markId = diaryMarkId(area.area, tier);
      const marked = own(account?.manual?.unlocks, markId) === true;
      tierOf.set(goalId, { area: area.area, tier });
      return {
        tier,
        goalId,
        done,
        doneFrom: done === null ? null : synced ? 'sync' : marked ? 'mark' : null,
        // The mark answers only where the sync has no diaries (D8).
        mark: synced || markId === null ? null : { id: markId, have: marked },
        requirements: listOf(goal?.leaves),
        gap: done === true || goal === undefined ? null : diaryGap(goal.leaves, ctx),
        rewards: diaryRewards(area.tiers?.[tier]?.rewards, judge, { area: area.area, tier }),
      };
    }),
  }));

  const order = ranked ?? rankGoals(listOf(goals));
  const nearest = closest(order, 'diary').filter((goal) => tierOf.has(goal.id)).map((goal) => ({
    ...tierOf.get(goal.id),
    goalId: goal.id,
    gap: diaryGap(goal.leaves, ctx),
  }));

  return {
    accountId: account?.id ?? null,
    source: synced ? { source: sectionInfo?.source ?? null, at: sectionInfo?.at ?? null } : null,
    notes: [
      ...(synced ? [] : [reason('DIARY_UNKNOWN')]),
      reason('DIARY_TIERS_ONLY'),
      ...(nearest.length > 0 ? [reason('DIARY_CLOSEST')] : []),
    ],
    areas,
    closest: nearest,
    missing: listOf(progress.missing).filter((name) => DATASETS.includes(name)),
  };
}
