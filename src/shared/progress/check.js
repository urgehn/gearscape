// The rules a ranked list of goals keeps (the stage 3b part 1 plan, 5.6): checkProgress() lists
// every break of them, one line each, for a log or a test, never for the user. It reads what
// rankGoals() gives, or a NextStepsView, whose groups are a list of { id, goals }.

import { sectionValue } from '../account.js';
import { combatLevel } from '../combat.js';
import { describeReq } from '../requirements/evaluate.js';
import { checkReason } from '../setup/reasons.js';
import { SKILLS, xpForLevel } from '../skills.js';
import { caPoints } from './combat.js';
import { LIST_SHOWN, leafUnits, missingWords } from './goals.js';
import { GROUPS, SEAT_GROUPS, TOP, TOP_PER_TYPE, TOP_SEATS, stepOrder } from './rank.js';

const SKILL_KEYS_BY_NAME = new Map(SKILLS.map(({ key, name }) => [name, key]));
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The groups of a model as { [group]: [GoalRow] }, from rankGoals() or a NextStepsView.
function groupsOf(model) {
  const { groups } = model ?? {};
  if (Array.isArray(groups)) return Object.fromEntries(GROUPS.map((group) => [group, listOf(groups.find((entry) => entry?.id === group)?.goals)]));
  return Object.fromEntries(GROUPS.map((group) => [group, listOf(groups?.[group])]));
}

// Every Reason a goal carries.
function reasonsOf(goal) {
  return [
    ...listOf(goal.leaves).flatMap((leaf) => [leaf.reason, ...listOf(leaf.notes)]),
    goal.state, goal.line, goal.why, goal.leads, goal.rewards, ...listOf(goal.extra),
  ].filter(isObject);
}

// The status leaves give: met where every one is; else unmet where one is, which `all` decides
// alone; else not known. For a choice (`any`) the evaluator may say not known with an unmet leaf
// beside an unknown one, so unmet and unknown are both what leaves with an unmet one give.
function agrees(status, leaves) {
  if (leaves.every((leaf) => leaf.status === 'met')) return status === 'met';
  if (status === 'met') return false;
  if (status === 'unmet') return leaves.some((leaf) => leaf.status === 'unmet');
  return leaves.some((leaf) => leaf.status === 'unknown');
}

// The names a list of a row passes and how many more there are (5.8).
function sameList(params, texts) {
  const shown = texts.slice(0, LIST_SHOWN);
  const more = texts.length - shown.length;
  return sameJson(params?.items, shown) && (more > 0 ? params?.more === more : params?.more === undefined);
}

function goalProblems(goal, group) {
  const problems = [];
  const say = (text) => problems.push(`${goal.id}: ${text}`);
  const leaves = listOf(goal.leaves);
  const hard = leaves.filter((leaf) => !leaf.soft);
  const soft = leaves.filter((leaf) => leaf.soft);

  // 1. No key both met and not met; the statuses are what the leaves give.
  const metKeys = new Set(leaves.filter((leaf) => leaf.status === 'met').map((leaf) => leaf.key));
  for (const leaf of leaves.filter((candidate) => candidate.status !== 'met')) {
    if (metKeys.has(leaf.key)) say(`the leaf ${leaf.key} is met and ${leaf.status}`);
  }
  if (!agrees(goal.status, hard)) say(`its status ${goal.status} is not what its hard leaves give`);
  if (goal.soft === null ? soft.length > 0 : !agrees(goal.soft, soft)) say(`its soft status ${goal.soft} is not what its soft leaves give`);

  // 2. Do now: not done, every leaf met, no caution. A goal with a hard leaf not met is not there.
  if (group === 'now') {
    if (goal.done !== false) say(`it stands in now with the done state ${goal.done}`);
    if (leaves.some((leaf) => leaf.status !== 'met')) say('it stands in now with a leaf that is not met');
    if (goal.caution === true) say('it stands in now with a caution');
  }
  // 3. The line names every unmet hard requirement, else every unknown one, in leaf order: a leaf, or
  // a choice that is not met as one (leafUnits(), the review of the built work, finding 2).
  const code = goal.line?.code;
  const units = leafUnits(hard);
  const unmetUnits = units.filter((unit) => unit.status === 'unmet');
  const unknownUnits = units.filter((unit) => unit.status === 'unknown');
  if (unmetUnits.length > 0) {
    if (code !== 'GOAL_MISSING') say(`its line is ${code} with an unmet leaf`);
    else if (!sameList(goal.line.params, unmetUnits.map(missingWords))) say('GOAL_MISSING does not name its unmet leaves');
  } else if (unknownUnits.length > 0) {
    if (code !== 'GOAL_UNKNOWN') say(`its line is ${code} with unknown leaves only`);
    else if (!sameList(goal.line.params, unknownUnits.map((unit) => unit.text))) say('GOAL_UNKNOWN does not name its unknown leaves');
  } else if (code !== 'GOAL_MET') say(`its line is ${code} with every hard leaf met`);
  // A leaf of a choice is one of a choice that is not met, whose status the choice gives.
  for (const unit of units.filter((each) => each.choice !== null)) {
    if (unit.choice.status === 'met' || !agrees(unit.choice.status, unit.leaves)) say(`its choice ${unit.choice.key} is ${unit.choice.status}, and its leaves do not give that`);
  }

  // 4. A goal whose done state is not known stands in unknown and says so; no other does.
  if (goal.done === true) say('it is done and listed');
  if ((goal.done === null) !== (group === 'unknown')) say(`its done state ${goal.done} stands in the group ${group}`);
  if (goal.done === null && goal.state?.code !== 'GOAL_STATE_UNKNOWN') say('its done state is not known and it does not say so');

  // 7. Every reason is well formed.
  for (const said of reasonsOf(goal)) for (const problem of checkReason(said)) say(problem);
  return problems;
}

// 6. No number for something not known, held to the account where it is given.
function numberProblems(goal, account, caTiers) {
  const problems = [];
  const say = (text) => problems.push(`${goal.id}: ${text}`);
  const skills = sectionValue(account, 'skills');
  const levelOf = (skill) => (isObject(skills?.[skill]) && Number.isFinite(skills[skill].level) ? skills[skill].level : null);
  // The exporter's count; without it the points are worked out from the quests, which is not held here.
  const questPoints = sectionValue(account, 'questPoints')?.points ?? null;
  for (const leaf of listOf(goal.leaves)) {
    if (leaf.reason?.code !== 'REQ_MISSING' || leaf.reason.params?.have === undefined) continue;
    if (leaf.req.t === 'qp' && questPoints === null) continue;
    const levels = isObject(skills) ? Object.fromEntries(Object.entries(skills).map(([skill, stat]) => [skill, stat?.level])) : null;
    const sumOf = (skillsOf) => {
      const each = listOf(skillsOf).map(levelOf);
      return each.length > 0 && each.every((level) => level !== null) ? each.reduce((sum, level) => sum + level, 0) : null;
    };
    const have = leaf.req.t === 'skill' ? levelOf(leaf.req.skill)
      : leaf.req.t === 'skillSum' ? sumOf(leaf.req.skills)
        : leaf.req.t === 'combat' ? combatLevel(levels)
          : leaf.req.t === 'qp' ? questPoints : null;
    if (have !== leaf.reason.params.have) say(`REQ_MISSING says ${leaf.reason.params.have} of ${describeReq(leaf.req)}, the account has ${have}`);
  }
  const points = caPoints(sectionValue(account, 'ca'), caTiers ?? null);
  for (const extra of listOf(goal.extra)) {
    const { code, params } = extra;
    if (code === 'GOAL_XP') {
      const key = SKILL_KEYS_BY_NAME.get(params.skill);
      const xp = isObject(skills?.[key]) ? skills[key].xp : null;
      if (!Number.isFinite(xp)) say(`GOAL_XP stands for ${params.skill}, whose experience is not known`);
      else if (params.xp !== Math.max(0, xpForLevel(params.level) - xp)) say(`GOAL_XP says ${params.xp} of ${params.skill}`);
    }
    if (code === 'GOAL_SKILL') {
      const have = levelOf(SKILL_KEYS_BY_NAME.get(params.skill));
      if (have === null || have >= params.level) say(`GOAL_SKILL names ${params.skill} ${params.level}, and the account has ${have}`);
    }
    if (code === 'GOAL_CA_POINTS' && params.points !== points) say(`GOAL_CA_POINTS says ${params.points} points, the account has ${points}`);
  }
  if (goal.why?.params?.terms?.includes('points') && points === null) say("GOAL_WHY names points while the account's points are not known");
  return problems;
}

// 5. The first ten.
function topProblems(model, groups) {
  const problems = [];
  const steps = ['now', 'almost', 'later'].flatMap((group) => groups[group].map((goal) => ({ ...goal, group })));
  const byId = new Map(steps.map((goal) => [goal.id, goal]));
  const top = listOf(model?.top);
  if (top.length > TOP) problems.push(`top holds ${top.length} goals`);
  if (new Set(top).size !== top.length) problems.push('top holds a goal twice');
  for (const id of top) if (!byId.has(id)) problems.push(`top holds ${id}, which is no step to do`);
  const types = new Map();
  for (const id of top) types.set(byId.get(id)?.type, (types.get(byId.get(id)?.type) ?? 0) + 1);
  for (const [type, count] of types) if (count > TOP_PER_TYPE) problems.push(`top holds ${count} goals of the type ${type}`);
  for (const type of TOP_SEATS) {
    const reachable = steps.some((goal) => goal.type === type && SEAT_GROUPS[type].includes(goal.group));
    if (reachable && !top.some((id) => byId.get(id)?.type === type) && top.length === TOP) problems.push(`top holds no goal of the type ${type}, which has one in ${SEAT_GROUPS[type].join(' or ')}`);
  }
  // Each group lists the goals of the first ten first, then the others by score.
  for (const group of GROUPS) {
    const places = groups[group].map((goal) => top.includes(goal.id));
    if (places.indexOf(false) !== -1 && places.lastIndexOf(true) > places.indexOf(false)) problems.push(`the group ${group} lists a goal of the first ten after one that is not`);
    const rest = groups[group].filter((goal) => !top.includes(goal.id));
    if (rest.some((goal, i) => i > 0 && goal.score > rest[i - 1].score)) problems.push(`the group ${group} does not list its goals by score`);
  }
  // A goal that would stand among the first ten without the cap and does not says it is capped;
  // one that says so is not among them, and stands there unless a seat put it out.
  const form = (goal) => goal.why?.params?.form;
  const uncapped = stepOrder(steps).slice(0, TOP);
  for (const goal of uncapped) {
    if (!top.includes(goal.id) && form(goal) !== 'capped') problems.push(`${goal.id} would stand among the first ten and does not say it was capped`);
  }
  const seats = steps.filter((goal) => form(goal) === 'seat');
  for (const goal of seats) if (!top.includes(goal.id)) problems.push(`${goal.id} says it holds a seat and is not among the first ten`);
  const cappedOut = steps.filter((goal) => form(goal) === 'capped' && !uncapped.some((other) => other.id === goal.id));
  if (cappedOut.length > seats.length) problems.push(`${cappedOut.length} goals say they are capped that neither the cap nor a seat moved`);
  for (const goal of steps.filter((candidate) => form(candidate) === 'capped')) {
    if (top.includes(goal.id)) problems.push(`${goal.id} is among the first ten and says it is capped`);
  }
  return problems;
}

// model: rankGoals() or a NextStepsView. options: { account, caTiers } to hold the numbers to the
// account (the rule 6); `again`, a second model built from the same input, which must be equal
// (the rule 8). → [string]: every break of the rules of 5.6, one line each; [] for a sound model.
export function checkProgress(model, { account = null, caTiers = null, again } = {}) {
  const problems = [];
  const groups = groupsOf(model);
  for (const group of GROUPS) {
    for (const goal of groups[group]) {
      if (goal.group !== undefined && goal.group !== group) problems.push(`${goal.id}: it says the group ${goal.group} and stands in ${group}`);
      problems.push(...goalProblems(goal, group));
      if (account !== null) problems.push(...numberProblems(goal, account, caTiers));
    }
  }
  // 4. The pinned goal is the Slayer task's, or none.
  const pinned = model?.pinned ?? null;
  if (pinned !== null && pinned.type !== 'slayer') problems.push(`the pinned goal ${pinned.id} is no Slayer task`);
  if (pinned !== null) for (const said of reasonsOf(pinned)) for (const problem of checkReason(said)) problems.push(`${pinned.id}: ${problem}`);
  problems.push(...topProblems(model, groups));
  // 8. The same input gives the same model.
  if (again !== undefined && !sameJson(model, again)) problems.push('two builds from the same input differ');
  return problems;
}
