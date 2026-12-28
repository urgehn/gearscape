// The focus plan (Focus V1, task 7): the one boss or goal (a quest, a diary tier or a milestone)
// the player chose to work towards, turned into a short, always-live plan from the goals (goals.js)
// and the readiness rows (readiness.js) already built. It is pure — it reads that plain data and
// the rank (rank.js), and mints no sentence of its own beyond the focus reason codes; it holds no
// engine or IPC import. engines.focus() resolves the Premium `optional` line later; here it is null.
//
// FocusPlan {
//   target,                                      the stored focus target (unchanged)
//   title,                                       the boss/goal display title ('' for a gone target)
//   state: 'active'|'needs-input'|'ready'|'prepared'|'completed'|'gone',
//   freshness: { bank, equipment, inventory },   ctx.freshness verbatim
//   doNext: [Step],                              0..3, the ordered things to do
//   needsInput: [Step],                          0..n, the unknowns the user can answer
//   optional: null,                              resolved by engines.focus()
// }
// Step { id, kind: 'goal'|'boss'|'skill'|'setup'|'mark'|'questState', reason: Reason,
//        goalId?, bossKey?, skill?, control? }

import { isThinGear } from '../bosses/readiness.js';
import { reason } from '../setup/reasons.js';
import { GROUPS } from './rank.js';

const MAX_DO_NEXT = 3;
const FARM_ID = 'farm:'; // how the id of a farm goal begins (goals.js); the key of its boss follows

const listOf = (value) => (Array.isArray(value) ? value : []);
const isText = (value) => typeof value === 'string' && value !== '';

// The FocusPlan skeleton every result shares. optional is always null here.
const plan = (target, title, state, freshness, doNext, needsInput) =>
  ({ target, title, state, freshness, doNext, needsInput, optional: null });

// A target that resolves to nothing (removed from a dataset, or carried over an rsn→hash absorb):
// the stored choice stays, the screen says to pick a new one.
const gone = (target, freshness) => plan(target, '', 'gone', freshness, [], []);

// focus: account.manual.focus — { v, target, setAt } or null. ctx: { goals, rows, ranked,
// freshness, bossActivityId, skillingBoss }. → a FocusPlan, or null when there is no focus.
export function buildFocusPlan(focus, ctx) {
  const target = focus?.target ?? null;
  if (target === null) return null;
  const { goals = [], rows = [], ranked = null, freshness = null, bossActivityId, skillingBoss } = ctx ?? {};
  const planOfBoss = (key) => bossPlan(target, key, goals, rows, freshness, bossActivityId, skillingBoss);
  if (target.kind === 'boss') return planOfBoss(target.key);
  if (target.kind !== 'goal') return null;
  // A farm goal is there by its gp rate, which an account outside the main game is not given. The boss is there all the same.
  const farmed = !listOf(goals).some((goal) => goal.id === target.goalId) && isText(target.goalId) && target.goalId.startsWith(FARM_ID);
  return farmed ? planOfBoss(target.goalId.slice(FARM_ID.length)) : goalPlan(target, goals, ranked, freshness);
}

// --- Goal focus (a quest, a diary tier or a milestone) -------------------------------------------

function goalPlan(target, goals, ranked, freshness) {
  const goal = listOf(goals).find((candidate) => candidate.id === target.goalId);
  if (!goal) return gone(target, freshness);
  if (goal.done === true) return plan(target, goal.title, 'completed', freshness, [], []);

  const hard = listOf(goal.leaves).filter((leaf) => !leaf.soft);
  const unmet = hard.filter((leaf) => leaf.status === 'unmet');
  const unknownMarks = hard.filter((leaf) => leaf.status === 'unknown' && leaf.mark);
  const control = goal.control && (goal.control.kind === 'mark' || goal.control.kind === 'questState') ? goal.control : null;

  const hasUnknown = hard.some((leaf) => leaf.status === 'unknown');

  // Once nothing unmet is left to work towards: needs-input where an unknown the user can answer
  // remains (an unknown requirement, or the goal-level question of whether the goal is done at all);
  // otherwise ready — every requirement is met and the goal simply has not been started. While
  // something is still unmet the plan is active. A ready goal is goal-only and never implies the
  // boss-only 'prepared' (gear/supplies) or 'completed' (goal.done === true).
  const state = unmet.length === 0 ? (hasUnknown || control !== null ? 'needs-input' : 'ready') : 'active';

  return plan(target, goal.title, state, freshness, goalDoNext(goal, unmet, ranked), goalNeedsInput(goal, unknownMarks, control));
}

// The group the rank put a goal in, as an index into GROUPS (now, almost, later, unknown); after
// every group for an id the rank does not list (a done goal, or one outside the ranked set).
function groupIndex(ranked, id) {
  const groups = ranked?.groups ?? null;
  if (groups) {
    for (let i = 0; i < GROUPS.length; i += 1) {
      if (listOf(groups[GROUPS[i]]).some((goal) => goal.id === id)) return i;
    }
  }
  return GROUPS.length;
}

// doNext for a goal: a step for each unmet hard leaf; a leaf that names another goal links to that
// goal (so the view opens it), any other leaf links back to the focus goal. Ordered by the linked
// goal's rank group — the closest (Do now) first — keeping tree order within a group; capped at 3.
function goalDoNext(goal, unmet, ranked) {
  return unmet
    .map((leaf, order) => {
      const id = leaf.goal != null ? leaf.goal : goal.id;
      return { order, rank: groupIndex(ranked, id), step: { id, kind: 'goal', goalId: id, reason: leaf.reason } };
    })
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .slice(0, MAX_DO_NEXT)
    .map((entry) => entry.step);
}

// needsInput for a goal: each unknown hard leaf that carries a mark the user can toggle, then the
// goal-level unknown (whether the goal itself is done — a quest state, or a diary/milestone mark).
function goalNeedsInput(goal, unknownMarks, control) {
  const steps = unknownMarks.map((leaf) => ({
    id: goal.id, kind: 'mark', goalId: goal.id, reason: leaf.reason, control: { kind: 'mark', ...leaf.mark },
  }));
  if (control !== null) {
    // goal.control is only set when done === null, and there goal.state is always the
    // GOAL_STATE_UNKNOWN Reason, so no bare string can ever flow into a step's reason.
    steps.push({ id: goal.id, kind: control.kind, goalId: goal.id, reason: goal.state, control });
  }
  return steps;
}

// --- Boss focus ----------------------------------------------------------------------------------

function bossPlan(target, key, goals, rows, freshness, bossActivityId, skillingBoss) {
  const row = listOf(rows).find((candidate) => candidate.bossKey === key);
  if (!row) return gone(target, freshness);

  const bossGoal = listOf(goals).find((goal) => goal.id === `learn:${key}` || goal.id === `${FARM_ID}${key}`);
  const title = bossGoal?.title ?? (isText(row.name) ? row.name : key);

  const skilling = typeof skillingBoss === 'function' && skillingBoss(key) === true;
  const unknowns = listOf(row.unknowns);
  const blockers = listOf(row.blockers);
  const cautions = listOf(row.cautions);

  // prepared: ready, nothing left unknown, and the gear is sound — a skilling boss has no gear to
  // judge (gear === null by design), so it is enough that it is ready and settled.
  const prepared = row.state === 'ready' && unknowns.length === 0
    && (skilling ? true : (row.gear != null && !isThinGear(row.gear)));
  if (prepared) return plan(target, title, 'prepared', freshness, [], []);

  // needs-input: only unknowns stand between the account and the boss (no lock, no caution).
  const state = unknowns.length > 0 && blockers.length === 0 && cautions.length === 0 ? 'needs-input' : 'active';

  const activityId = typeof bossActivityId === 'function' ? bossActivityId(key) : `boss:${key}`;
  const bossStep = (said) => ({ id: activityId, kind: 'boss', bossKey: key, reason: said });
  const needsInput = unknowns.map(bossStep);
  return plan(target, title, state, freshness, bossDoNext(row, key, skilling, bossStep), needsInput);
}

// doNext for a boss, in order and capped at 3: the hard blockers first, then at most one setup step
// (for a non-skilling boss only), then the cautions. The setup step names the gap — thin coverage,
// or an unsynced bank — and never an auto buy-list.
function bossDoNext(row, key, skilling, bossStep) {
  const steps = listOf(row.blockers).map(bossStep);
  const setup = setupStep(row, key, skilling);
  if (setup !== null) steps.push(setup);
  for (const caution of listOf(row.cautions)) steps.push(bossStep(caution));
  return steps.slice(0, MAX_DO_NEXT);
}

// The one setup step, or none: never for a skilling boss (its tables list tools, not judged gear);
// FOCUS_SETUP_COVERAGE where the synced bank is known and covers less than half the setup; a setup
// review where the bank is not synced at all (gear === null).
function setupStep(row, key, skilling) {
  if (skilling) return null;
  const { gear } = row;
  if (gear != null && isThinGear(gear)) {
    return { id: 'focus:setup', kind: 'setup', bossKey: key, reason: reason('FOCUS_SETUP_COVERAGE', { filled: gear.filled, listed: gear.listed }) };
  }
  if (gear == null) {
    return { id: 'focus:setup', kind: 'setup', bossKey: key, reason: reason('FOCUS_REVIEW_SETUP') };
  }
  return null;
}
