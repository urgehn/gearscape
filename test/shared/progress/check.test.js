// The rules of a ranked list of goals (the stage 3b part 1 plan, 5.6): checkProgress() finds none
// broken on what rankGoals() builds for the synthetic banks, and each one on a model doctored for
// the test.
import { describe, expect, it } from 'vitest';
import { checkProgress } from '../../../src/shared/progress/check.js';
import { rankGoals } from '../../../src/shared/progress/rank.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { PROGRESS_BANKS } from './data.js';
import { GOAL_FORMS, goalAccount, goalsFor, progressCatalogue } from './goalData.js';

const caTiers = () => progressCatalogue().caTiers;
const copy = (value) => structuredClone(value);
const listed = (model) => Object.values(model.groups).flat();
const firstOf = (model, test) => {
  const found = listed(model).find(test);
  if (!found) throw new Error('no goal of the model fits the test');
  return found;
};
const problemsOf = (model, account) => checkProgress(model, { account, caTiers: caTiers() });

describe('check', () => {
  const account = goalAccount('mid', 'full', { openQuests: ['Priest in Peril'] });
  const built = rankGoals(goalsFor(account));

  // Every bank in every form: the boss rows of each account are built once (some 0.3 s each).
  it('check: none fails on a built one', () => {
    for (const bank of PROGRESS_BANKS) {
      for (const form of GOAL_FORMS) {
        const subject = goalAccount(bank, form);
        const goals = goalsFor(subject);
        expect(checkProgress(rankGoals(goals), { account: subject, caTiers: caTiers(), again: rankGoals(goalsFor(subject)) }), `${bank} ${form}`).toEqual([]);
      }
    }
    // A NextStepsView's groups are a list of { id, goals }.
    const view = { ...built, groups: Object.entries(built.groups).map(([id, goals]) => ({ id, goals })) };
    expect(problemsOf(view, account)).toEqual([]);
  }, 60000);

  it('check: each invariant fails on a doctored model', () => {
    const doctor = (change) => {
      const model = copy(built);
      change(model);
      return problemsOf(model, account);
    };
    const nowGoal = (model) => model.groups.now.find((goal) => goal.leaves.length > 0);
    const expectOne = (problems, pattern) => expect(problems.some((problem) => pattern.test(problem)), `${pattern} in ${JSON.stringify(problems)}`).toBe(true);

    // 1. A leaf key met and not met; a status the leaves do not give.
    expectOne(doctor((model) => {
      const goal = nowGoal(model);
      goal.leaves.push({ ...goal.leaves[0], status: 'unmet' });
    }), /is met and unmet/);
    expectOne(doctor((model) => { nowGoal(model).status = 'unknown'; }), /its status unknown is not what its hard leaves give/);
    expectOne(doctor((model) => { firstOf(model, (goal) => goal.soft !== null).soft = null; }), /its soft status null/);

    // 2. A goal of Do now with a leaf not met, not done false, or with a caution.
    expectOne(doctor((model) => {
      const goal = nowGoal(model);
      goal.leaves[0].status = 'unknown';
      goal.status = 'unknown';
    }), /stands in now with a leaf that is not met/);
    expectOne(doctor((model) => { nowGoal(model).caution = true; }), /stands in now with a caution/);
    expectOne(doctor((model) => {
      const later = model.groups.later.find((goal) => goal.status === 'unmet');
      model.groups.later.splice(model.groups.later.indexOf(later), 1);
      model.groups.now.push({ ...later, group: 'now' });
    }), /stands in now with a leaf that is not met/);

    // 3. The line: another code, or a list that leaves an unmet leaf out.
    expectOne(doctor((model) => { firstOf(model, (goal) => goal.line.code === 'GOAL_MISSING').line = reason('GOAL_MET'); }), /its line is GOAL_MET with an unmet leaf/);
    expectOne(doctor((model) => {
      const goal = firstOf(model, (candidate) => candidate.line.code === 'GOAL_MISSING');
      goal.line = reason('GOAL_MISSING', { items: ['Something else'] });
    }), /GOAL_MISSING does not name its unmet leaves/);
    expectOne(doctor((model) => {
      const goal = firstOf(model, (candidate) => candidate.line.code === 'GOAL_UNKNOWN');
      goal.line = reason('GOAL_UNKNOWN', { items: ['Something else'] });
    }), /GOAL_UNKNOWN does not name its unknown leaves/);

    // 4. A done goal listed; a goal of unknown state outside unknown, or without its sentence; a
    // pinned goal that is no Slayer task.
    expectOne(doctor((model) => { model.groups.later[0].done = true; }), /it is done and listed/);
    expectOne(doctor((model) => {
      const unknown = model.groups.unknown.shift();
      model.groups.later.push({ ...unknown, group: 'later' });
    }), /its done state null stands in the group later/);
    expectOne(doctor((model) => { model.groups.unknown[0].state = null; }), /does not say so/);
    expectOne(doctor((model) => { model.pinned = model.groups.now[0]; }), /is no Slayer task/);

    // 5. The first ten: four of a type, a goal of unknown state, a capped goal among them, a goal
    // the cap moved that does not say so, the ten not first in their group.
    expectOne(doctor((model) => {
      const extra = listed(model).find((goal) => goal.type === 'bossLearn' && !model.top.includes(goal.id));
      const learns = model.top.filter((id) => id.startsWith('learn:'));
      model.top.splice(model.top.indexOf(learns[0]) + 1, 0, extra.id);
      model.top.pop();
    }), /top holds 4 goals of the type bossLearn/);
    expectOne(doctor((model) => { model.top[9] = model.groups.unknown[0].id; }), /which is no step to do/);
    expectOne(doctor((model) => { firstOf(model, (goal) => goal.id === model.top[0]).why = reason('GOAL_WHY', { form: 'capped' }); }), /is among the first ten and says it is capped/);
    expectOne(doctor((model) => {
      for (const goal of listed(model).filter((candidate) => candidate.why?.params?.form === 'capped')) goal.why = reason('GOAL_WHY', { form: 'terms', terms: ['met'] });
    }), /would stand among the first ten and does not say it was capped/);
    expectOne(doctor((model) => { model.groups.now.reverse(); }), /lists a goal of the first ten after one that is not/);

    // 6. A number for something not known, or not the account's.
    expectOne(doctor((model) => {
      const goal = firstOf(model, (candidate) => candidate.leaves.some((leaf) => leaf.reason.code === 'REQ_MISSING' && leaf.reason.params.have !== undefined));
      const leaf = goal.leaves.find((candidate) => candidate.reason.code === 'REQ_MISSING' && candidate.reason.params.have !== undefined);
      leaf.reason = reason('REQ_MISSING', { text: leaf.reason.params.text, have: leaf.reason.params.have + 1 });
    }), /REQ_MISSING says/);
    expectOne(doctor((model) => {
      const goal = firstOf(model, (candidate) => candidate.type === 'skill');
      goal.extra = goal.extra.map((said) => (said.code === 'GOAL_XP' ? reason('GOAL_XP', { ...said.params, xp: said.params.xp + 1 }) : said));
    }), /GOAL_XP says/);
    expectOne(doctor((model) => {
      const goal = firstOf(model, (candidate) => candidate.type === 'skill');
      goal.extra = goal.extra.map((said) => (said.code === 'GOAL_SKILL' ? reason('GOAL_SKILL', { ...said.params, level: 50 }) : said));
    }), /GOAL_SKILL names/);
    expectOne(doctor((model) => {
      const goal = firstOf(model, (candidate) => candidate.type === 'ca');
      goal.extra = [reason('GOAL_CA_POINTS', { points: 0, need: 436, tier: 'Hard' })];
    }), /GOAL_CA_POINTS says 0 points, the account has 259/);
    // Without the ca section the points are not known: no number may stand for them. (The goal holds
    // the seat of the first ten since the review of the built work, finding 8: its why names its
    // points only where it stands by its terms.)
    const noCa = goalAccount('mid', 'noExporter');
    expect(problemsOf(copy(built), noCa)).toEqual(expect.arrayContaining(['ca:hard: GOAL_CA_POINTS says 259 points, the account has null']));
    const byTerms = copy(built);
    firstOf(byTerms, (candidate) => candidate.type === 'ca').why = reason('GOAL_WHY', { form: 'terms', terms: ['far', 'points'], need: 177 });
    expect(problemsOf(byTerms, noCa)).toContain("ca:hard: GOAL_WHY names points while the account's points are not known");
    // Without the experience no GOAL_XP may stand.
    const skills = account.sections.skills;
    const noXp = { ...account, sections: { ...account.sections, skills: { ...skills, value: Object.fromEntries(Object.entries(skills.value).map(([skill, stat]) => [skill, { ...stat, xp: null }])) } } };
    expectOne(problemsOf(copy(built), noXp), /GOAL_XP stands for \w+, whose experience is not known/);

    // 7. A reason that is not well formed.
    expectOne(doctor((model) => { model.groups.now[0].line = { ...reason('GOAL_MET'), provenance: 'WIKI' }; }), /provenance is WIKI/);

    // 8. Two builds that differ.
    const other = copy(built);
    other.top = [...other.top].reverse();
    expectOne(checkProgress(built, { again: other }), /two builds from the same input differ/);
    expect(checkProgress(built, { again: copy(built) })).toEqual([]);
  });
});
