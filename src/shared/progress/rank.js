// The order of the goals (the stage 3b part 1 plan, D12, D15; 5.6; base 9.6): each goal of the
// account that is not done gets a readiness, a value and an effort, a group (Do now, Almost there,
// Longer term, or State not known where the sync cannot say whether it is done) and a place in it
// by score = value × readiness ÷ (1 + effort). The first ten across the three groups of steps hold
// at most three goals of one type and keep a seat for a diary tier and the Combat Achievement goal;
// every row says why it stands where it does (GOAL_WHY). The Slayer task is pinned and not scored.
// closest() reads the same figures for the diary tiers that are closest.
//
// The constants are GearScape's estimate (provenance ESTIMATE), set so that a met short quest that
// three other steps need outranks a boss to farm, and diaries and Combat Achievements reach the
// first ten (5.6 works the scores out). No score is ever shown as a number.

import { reason } from '../setup/reasons.js';
import { GOAL_TYPES, alternativesOf, leafUnits } from './goals.js';

export const ALMOST_READINESS = 0.6;
export const TOP = 10;
export const TOP_PER_TYPE = 3;
export const TOP_SEATS = Object.freeze(['diary', 'ca']);
// The groups a seat takes its goal from: a diary tier from Do now and Almost there, the Combat
// Achievement goal from any group of steps (the review of the built work, finding 8: the user asked
// for Combat Achievements as first-class guidance, and the next tier is seldom close).
export const SEAT_GROUPS = Object.freeze({ diary: Object.freeze(['now', 'almost']), ca: Object.freeze(['now', 'almost', 'later']) });
export const DASHBOARD_SHOWN = 5;
export const CLOSEST = 5;
// The groups of steps in their order, then the group of goals whose done state is not known.
export const GROUPS = Object.freeze(['now', 'almost', 'later', 'unknown']);

// Readiness: what each unmet hard leaf leaves of it, and each unknown one.
const UNKNOWN_MANUAL = 0.9;
const UNKNOWN_OTHER = 0.7;
const SKILL_XP_SPAN = 500000;
// The span a Combat Achievement gap is measured against where the leaf does not give its tier's.
const CA_POINTS_SPAN = 300;
const READINESS_FLOOR = 0.2;
const GAP_NOT_KNOWN = 0.5;
const UNMET_LEAF = { quest: 0.6, combat: 0.7, qp: 0.6, item: 0.8, gp: 0.8 };
const UNMET_OTHER = 0.5;

// Value.
const BASE = { quest: 3, diary: 5, ca: 4, unlock: 2, bossLearn: 3, bossFarm: 1, skill: 0 };
// An unlock's base is 2 × weight ÷ 3: 2 at the middle weight 3, and what a weight above it adds is
// the term `weight` of GOAL_WHY.
const MIDDLE_WEIGHT = 3;
const LEADS_DIRECT = 1;
const LEADS_TWO_STEPS = 0.5;
const LEADS_MAX = 6;
const FARM_GP_STEP = 2000000;
const FARM_MAX = 2;
const LEARN_BONUS = 1;

// Effort.
const LENGTH_HOURS = { 'very short': 0.25, short: 0.5, medium: 1, long: 2, 'very long': 4 };
const LENGTH_OTHER = 1;
const DIARY_TASK_EFFORT = 0.1;
const CA_POINTS_PER_EFFORT = 40;
const BOSS_LEARN_EFFORT = 1;
const BOSS_FARM_EFFORT = 0.5;
const MILESTONE_EFFORT = 1;
const XP_PER_EFFORT = 50000;
const QUICK_EFFORT = 0.5;

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const lengthHours = (length) => LENGTH_HOURS[typeof length === 'string' ? length.trim().toLowerCase() : ''] ?? LENGTH_OTHER;

// --- The order of names: sortName of src/renderer/views/bossSearch.js, which src/shared may not
// import. Lower case, without accents, apostrophes dropped, other punctuation a space, without a
// leading "The". The views of quests and Combat Achievements order names by it too.
export function sortName(name) {
  if (typeof name !== 'string') return '';
  const text = name.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/['‘’`´]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return text.startsWith('the ') ? text.slice(4) : text;
}
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
// The order of two names by sortName().
export const byName = (a, b) => collator.compare(sortName(a), sortName(b));

// --- Readiness, value, effort ----------------------------------------------------------------------

const hardLeaves = (goal) => listOf(goal.leaves).filter((leaf) => !leaf.soft);

// What one hard leaf leaves of the readiness: 1 where it is met.
function leafReadiness(leaf) {
  if (leaf.status === 'unknown') return leaf.mark !== null && leaf.mark !== undefined ? UNKNOWN_MANUAL : UNKNOWN_OTHER;
  if (leaf.status !== 'unmet') return 1;
  const { t } = leaf.req;
  if (t === 'skill') return isNumber(leaf.gap) ? Math.max(READINESS_FLOOR, 1 - leaf.gap / SKILL_XP_SPAN) : GAP_NOT_KNOWN;
  // Against the points the tier spans (finding 8): how far into the tier being climbed the account is.
  if (t === 'ca') return isNumber(leaf.gap) ? Math.max(READINESS_FLOOR, 1 - leaf.gap / (isNumber(leaf.span) && leaf.span > 0 ? leaf.span : CA_POINTS_SPAN)) : GAP_NOT_KNOWN;
  return UNMET_LEAF[t] ?? UNMET_OTHER;
}
const product = (leaves) => leaves.reduce((readiness, leaf) => readiness * leafReadiness(leaf), 1);

// 1 where the hard requirement is met; else the product over the units of the hard leaves
// (leafUnits() of goals.js): a leaf what it leaves (5.6), a choice that is not met what its best
// alternative leaves (the review of the built work, finding 2: one alternative is enough, so the
// others take nothing away). Soft leaves do not count: they decide caution alone.
export function readinessOf(goal) {
  if (goal.status === 'met') return 1;
  return leafUnits(hardLeaves(goal)).reduce((readiness, unit) => readiness
    * (unit.choice === null ? leafReadiness(unit.leaves[0]) : Math.max(...alternativesOf(unit).map(product))), 1);
}

// The effort of a goal of its own type, with the experience still needed; without the quests its
// unmet leaves name (one step deep).
function ownEffort(goal) {
  const { basis } = goal;
  const xp = isNumber(basis.xpGap) ? basis.xpGap / XP_PER_EFFORT : 0;
  switch (goal.type) {
    case 'quest': return lengthHours(basis.length) + xp;
    case 'diary': return (isNumber(basis.tasks) ? DIARY_TASK_EFFORT * basis.tasks : LENGTH_OTHER) + xp;
    case 'ca': return (isNumber(basis.need) ? basis.need / CA_POINTS_PER_EFFORT : LENGTH_OTHER) + xp;
    case 'bossLearn': return BOSS_LEARN_EFFORT + xp;
    case 'bossFarm': return BOSS_FARM_EFFORT + xp;
    case 'unlock': return MILESTONE_EFFORT + xp;
    default: return xp;
  }
}

export function effortOf(goal, byId) {
  return ownEffort(goal) + listOf(goal.basis.quests).reduce((sum, id) => sum + (byId.has(id) ? ownEffort(byId.get(id)) : LENGTH_OTHER), 0);
}

// The terms of a goal's value above its type's base (5.6), each by name.
function valueTerms(goal) {
  const { basis } = goal;
  const terms = {
    leads: Math.min(LEADS_MAX, LEADS_DIRECT * listOf(basis.direct).length + LEADS_TWO_STEPS * listOf(basis.twoSteps).length),
    rate: goal.type === 'bossFarm' && isNumber(basis.gpPerHour) ? Math.min(FARM_MAX, basis.gpPerHour / FARM_GP_STEP) : 0,
    learn: goal.type === 'bossLearn' && basis.lowestReady === true ? LEARN_BONUS : 0,
    weight: goal.type === 'unlock' && isNumber(basis.weight) ? (2 * (basis.weight - MIDDLE_WEIGHT)) / 3 : 0,
  };
  return terms;
}

// → the value of every goal by id: its base and terms; a skill goal half the values of the goals
// it completes (D13).
function valuesOf(goals) {
  const values = new Map();
  for (const goal of goals) {
    if (goal.type === 'skill' || goal.type === 'slayer') continue;
    const terms = valueTerms(goal);
    values.set(goal.id, (BASE[goal.type] ?? 0) + terms.leads + terms.rate + terms.learn + terms.weight);
  }
  for (const goal of goals.filter((candidate) => candidate.type === 'skill')) {
    values.set(goal.id, BASE.skill + listOf(goal.basis.completes).reduce((sum, id) => sum + (values.get(id) ?? 0), 0) / 2);
  }
  return values;
}

// --- Groups ----------------------------------------------------------------------------------------

// Whether every unmet hard leaf is a level, Combat Achievement points, or a quest whose own
// requirements are met (5.6): the quest's goal, which the leaf names, has its hard requirement met.
// A choice that is not met is so where one of its alternatives is (finding 2).
function nearlyThere(goal, byId) {
  const near = (leaf) => {
    if (leaf.status !== 'unmet') return true;
    if (leaf.req.t === 'skill' || leaf.req.t === 'skillSum' || leaf.req.t === 'ca') return true;
    return leaf.req.t === 'quest' && byId.get(leaf.goal)?.status === 'met';
  };
  return leafUnits(hardLeaves(goal)).filter((unit) => unit.status === 'unmet')
    .every((unit) => (unit.choice === null ? near(unit.leaves[0]) : alternativesOf(unit).some((alt) => alt.every(near))));
}

function groupOf(goal, readiness, byId) {
  if (goal.done === null) return 'unknown';
  const hardMet = goal.status === 'met';
  const softMet = goal.soft === null || goal.soft === 'met';
  if (hardMet && softMet && goal.caution !== true) return 'now';
  if (hardMet) return 'almost';
  return readiness >= ALMOST_READINESS && nearlyThere(goal, byId) ? 'almost' : 'later';
}

// --- GOAL_WHY ---------------------------------------------------------------------------------------

// How near the account is (5.6): met, close or far by the readiness; a goal whose every requirement
// is met and that stands in Almost there says what holds it there (the review of the built work,
// finding 6): advice not met or not known (`advice`), else the boss list's caution (`caution`).
function nearness(goal, scored) {
  if (scored.readiness === 1 && goal.group === 'almost') return goal.soft !== null && goal.soft !== 'met' ? 'advice' : 'caution';
  return scored.readiness === 1 ? 'met' : scored.readiness >= ALMOST_READINESS ? 'close' : 'far';
}

// The terms of the score a row stands by (5.6): how near the account is, the largest term of its
// value above its base, and that it is quick or the points it takes.
function whyOf(goal, scored) {
  const terms = [nearness(goal, scored)];
  const params = {};
  const value = goal.type === 'skill'
    ? { leads: listOf(goal.basis.completes).length > 0 ? scored.value : 0 }
    : valueTerms(goal);
  const [largest] = ['leads', 'rate', 'learn', 'weight'].filter((term) => (value[term] ?? 0) > 0).sort((a, b) => value[b] - value[a]);
  if (largest !== undefined) {
    terms.push(largest);
    if (largest === 'leads') params.n = goal.type === 'skill' ? goal.basis.completes.length : goal.basis.direct.length;
    if (largest === 'rate') params.gp = goal.basis.gpPerHour;
  }
  if (goal.type === 'ca') {
    if (isNumber(goal.basis.need)) {
      terms.push('points');
      params.need = goal.basis.need;
    }
  } else if (scored.effort <= QUICK_EFFORT) {
    terms.push('quick');
    if (goal.type === 'quest' && typeof goal.basis.length === 'string') params.length = goal.basis.length.toLowerCase();
  }
  return reason('GOAL_WHY', { form: 'terms', terms, ...params });
}

// --- The order --------------------------------------------------------------------------------------

const groupPlace = (goal) => GROUPS.indexOf(goal.group);
const typePlace = (goal) => GOAL_TYPES.indexOf(goal.type);

// The order inside a group: the higher score, the type, the title, the id.
function byScore(a, b) {
  return b.score - a.score
    || typePlace(a) - typePlace(b)
    || collator.compare(sortName(a.title), sortName(b.title))
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
const byPlace = (a, b) => groupPlace(a) - groupPlace(b) || byScore(a, b);

// goals: ranked goals (each with its group and score). → a new list of them in the order the
// first ten are taken in without the cap: by group, then by score, ties by type and title.
export function stepOrder(goals) {
  return listOf(goals).filter((goal) => GROUPS.includes(goal.group)).sort(byPlace);
}

// The first ten (D12): in group order and by score, a fourth goal of one type skipped; then the
// seats. A goal is capped where it would stand among the first ten without the cap and does not,
// or where a seat put it out. → { top: [goal], capped: Set<id>, seated: Map<id, seat type> }.
function firstTen(ordered) {
  const steps = ordered.filter((goal) => goal.group !== 'unknown');
  const top = [];
  const count = (type) => top.filter((goal) => goal.type === type).length;
  for (const goal of steps) {
    if (top.length === TOP) break;
    if (count(goal.type) < TOP_PER_TYPE) top.push(goal);
  }
  const capped = new Set(steps.slice(0, TOP).filter((goal) => !top.includes(goal)).map((goal) => goal.id));
  const seated = new Map();
  for (const type of TOP_SEATS) {
    if (top.some((goal) => goal.type === type)) continue;
    const best = steps.find((goal) => goal.type === type && SEAT_GROUPS[type].includes(goal.group));
    if (!best) continue;
    // The lowest goal of the ten whose type stands there twice or more, and that holds no seat.
    const out = [...top].reverse().find((goal) => !seated.has(goal.id) && count(goal.type) >= 2);
    if (!out) continue;
    top.splice(top.indexOf(out), 1, best);
    capped.add(out.id);
    capped.delete(best.id);
    seated.set(best.id, type);
  }
  return { top: top.sort(byPlace), capped, seated };
}

// goals: buildGoals(). → { pinned: GoalRow|null, groups: { now, almost, later, unknown }: [GoalRow],
// top: [goalId] }: every goal that is not done, with its group, readiness, effort and why; a done
// goal is in none of them. In each group the goals of the first ten come first, then the others by
// score. The pinned Slayer task has neither a group nor a score.
export function rankGoals(goals) {
  const all = listOf(goals);
  const byId = new Map(all.map((goal) => [goal.id, goal]));
  const values = valuesOf(all);

  const pinnedGoal = all.find((goal) => goal.type === 'slayer' && goal.done === false) ?? null;
  const scored = all.filter((goal) => goal.done !== true && goal.type !== 'slayer').map((goal) => {
    const readiness = readinessOf(goal);
    const effort = effortOf(goal, byId);
    const value = values.get(goal.id) ?? 0;
    return { ...goal, readiness, effort, value, score: (value * readiness) / (1 + effort), group: groupOf(goal, readiness, byId) };
  });
  const ordered = [...scored].sort(byPlace);
  const { top, capped, seated } = firstTen(ordered);
  const topIds = new Set(top.map((goal) => goal.id));

  const finished = (goal) => {
    const { value: _value, ...row } = goal;
    let why = null;
    if (goal.group !== 'unknown') {
      why = seated.has(goal.id) ? reason('GOAL_WHY', { form: 'seat', seat: seated.get(goal.id) })
        : capped.has(goal.id) ? reason('GOAL_WHY', { form: 'capped' })
          : whyOf(goal, goal);
    }
    return { ...row, why };
  };
  const groups = Object.fromEntries(GROUPS.map((group) => {
    const members = ordered.filter((goal) => goal.group === group);
    const first = top.filter((goal) => goal.group === group);
    return [group, [...first, ...members.filter((goal) => !topIds.has(goal.id))].map(finished)];
  }));
  return {
    pinned: pinnedGoal === null ? null : { ...pinnedGoal, group: null, why: null, readiness: null, effort: null, score: null },
    groups,
    top: top.map((goal) => goal.id),
  };
}

// ranked: rankGoals(). type: a goal type. → the goals of that type whose done state is false, by
// group (now, almost, later), then readiness (higher first), then effort (lower first), then their
// order in the catalogue; at most n. The Achievement Diaries tab's "Closest" (D15).
export function closest(ranked, type, n = CLOSEST) {
  const steps = ['now', 'almost', 'later'];
  return steps.flatMap((group) => listOf(ranked?.groups?.[group]))
    .filter((goal) => goal.type === type && goal.done === false)
    .sort((a, b) => steps.indexOf(a.group) - steps.indexOf(b.group)
      || b.readiness - a.readiness
      || a.effort - b.effort
      || a.basis.order - b.basis.order)
    .slice(0, n);
}
