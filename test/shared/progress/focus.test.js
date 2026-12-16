// The focus plan (Focus V1, task 7): buildFocusPlan() turns the one boss/quest/diary/unlock the
// player chose into a short, always-live plan from the goals and readiness already built. The
// fixtures are hand-built plain objects in the style of goalData.js / rank.test.js: only the
// fields the builder and rankGoals() read.
import { describe, expect, it } from 'vitest';
import { buildFocusPlan } from '../../../src/shared/progress/focus.js';
import { rankGoals } from '../../../src/shared/progress/rank.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';

// A goal as buildGoals()/withLeads() writes one: the full shape so rankGoals() never throws.
function goal(id, type, {
  done = false, title = id, status = 'met', soft = null, caution = false, leaves = [],
  state = null, control = null, line = reason('GOAL_MET'), basis = {},
} = {}) {
  return {
    id, type, title, wikiPage: null, done, status, soft, caution, leaves,
    group: null, why: null, readiness: null, effort: null, score: null,
    state, control, line, leads: null, rewards: null, extra: [],
    requires: null, softReq: null, advice: null,
    basis: {
      order: 0, length: null, tasks: null, weight: null, gpPerHour: null, tier: null,
      lowestReady: false, need: null, xpGap: null, direct: [], twoSteps: [], completes: [], quests: [],
      ...basis,
    },
  };
}

// A leaf as leafRows()/withLeads() writes one.
function leaf({
  soft = false, status = 'unmet', req = { t: 'other' }, mark = null, gap = null, span = null,
  choice = null, named = null, reason: said = reason('REQ_MISSING', { text: 'something' }),
} = {}) {
  return { key: JSON.stringify(req), req, status, reason: said, soft, notes: [], mark, gap, span, choice, goal: named };
}

// A readiness row as the boss list / buildReadiness() carries one (with the name the engines add).
function row(bossKey, {
  name = bossKey, state = 'ready', tier = null, gear = null, supplies = [],
  blockers = [], cautions = [], unknowns = [], positives = [],
} = {}) {
  return {
    bossKey, name, state, stateReason: positives[0] ?? blockers[0] ?? cautions[0] ?? unknowns[0] ?? null,
    tier, hard: [], soft: [], gear, supplies,
    experience: { kc: null, pb: null, ca: null, reason: reason('EXPERIENCE_NONE') },
    guide: null, positives, blockers, cautions, unknowns,
  };
}

const FRESHNESS = Object.freeze({ bank: { source: 'exporter', at: 10 }, equipment: null, inventory: null });

// The ctx buildFocusPlan reads: rankGoals of the goals, the freshness map, the id + skilling helpers.
function ctx(goals, rows = [], { skilling = () => false } = {}) {
  return {
    goals, rows, ranked: rankGoals(goals), freshness: FRESHNESS,
    bossActivityId: (key) => `boss:${key}`, skillingBoss: skilling,
  };
}

const focusGoal = (goalId) => ({ v: 1, target: { kind: 'goal', goalId }, setAt: 0 });
const focusBoss = (key) => ({ v: 1, target: { kind: 'boss', key }, setAt: 0 });

describe('buildFocusPlan', () => {
  it('returns null when there is no focus', () => {
    expect(buildFocusPlan(null, ctx([], []))).toBe(null);
  });

  it('is gone for a goal target that is not among the goals', () => {
    const plan = buildFocusPlan(focusGoal('quest:ghost'), ctx([], []));
    expect(plan).toEqual({
      target: { kind: 'goal', goalId: 'quest:ghost' },
      title: '', state: 'gone', freshness: FRESHNESS, doNext: [], needsInput: [], optional: null,
    });
  });

  it('is gone for a boss target that is not among the rows', () => {
    const plan = buildFocusPlan(focusBoss('ghost'), ctx([], []));
    expect(plan.state).toBe('gone');
    expect(plan.target).toEqual({ kind: 'boss', key: 'ghost' });
    expect(plan.title).toBe('');
    expect(plan.doNext).toEqual([]);
    expect(plan.needsInput).toEqual([]);
  });

  it('a goal with one hard unmet leaf that names another goal is active with one linking step', () => {
    const named = goal('quest:named', 'quest', { done: false, status: 'met', title: 'Named Quest' });
    const focused = goal('quest:focus', 'quest', {
      done: false, status: 'unmet', title: 'Focus Quest',
      leaves: [leaf({ status: 'unmet', req: { t: 'quest', quest: 'Named' }, named: 'quest:named', reason: reason('REQ_MISSING', { text: 'Named Quest' }) })],
      line: reason('GOAL_MISSING', { items: ['Named Quest'] }),
    });
    const plan = buildFocusPlan(focusGoal('quest:focus'), ctx([focused, named], []));

    expect(plan.state).toBe('active');
    expect(plan.title).toBe('Focus Quest');
    expect(plan.doNext).toHaveLength(1);
    expect(plan.doNext[0].kind).toBe('goal');
    expect(plan.doNext[0].goalId).toBe('quest:named');
    expect(plan.doNext[0].reason).toEqual(reason('REQ_MISSING', { text: 'Named Quest' }));
    expect(plan.needsInput).toEqual([]);
    expect(plan.optional).toBe(null);
  });

  it('a completed goal carries no steps', () => {
    const focused = goal('diary:varrock:easy', 'diary', { done: true, title: 'Easy Varrock Diary' });
    const plan = buildFocusPlan(focusGoal('diary:varrock:easy'), ctx([focused], []));

    expect(plan.state).toBe('completed');
    expect(plan.title).toBe('Easy Varrock Diary');
    expect(plan.doNext).toEqual([]);
    expect(plan.needsInput).toEqual([]);
  });

  it('a goal whose only open item is an unknown mark is needs-input', () => {
    const focused = goal('unlock:barrows-gloves', 'unlock', {
      done: false, status: 'unknown', title: 'Barrows gloves',
      leaves: [leaf({ status: 'unknown', req: { t: 'item', id: 1 }, mark: { id: 'progress:item:1', have: false }, reason: reason('REQ_UNKNOWN', { text: 'Barrows gloves' }) })],
    });
    const plan = buildFocusPlan(focusGoal('unlock:barrows-gloves'), ctx([focused], []));

    expect(plan.state).toBe('needs-input');
    expect(plan.doNext).toEqual([]);
    expect(plan.needsInput).toHaveLength(1);
    expect(plan.needsInput[0].kind).toBe('mark');
    expect(plan.needsInput[0].goalId).toBe('unlock:barrows-gloves');
    expect(plan.needsInput[0].control).toEqual({ kind: 'mark', id: 'progress:item:1', have: false });
  });

  it('a ready boss with no unknowns and full gear is prepared', () => {
    const r = row('vorkath', { state: 'ready', unknowns: [], gear: { variantId: 'v', variant: 'V', coverage: 0.9, filled: 10, listed: 11, higher: 0, weapon: null, gaps: [] } });
    const plan = buildFocusPlan(focusBoss('vorkath'), ctx([], [r]));

    expect(plan.state).toBe('prepared');
    expect(plan.title).toBe('vorkath');
    expect(plan.doNext).toEqual([]);
    expect(plan.needsInput).toEqual([]);
  });

  it('a ready boss with thin gear is active with a single setup-coverage step', () => {
    const r = row('vorkath', { state: 'ready', unknowns: [], gear: { filled: 3, listed: 11 } });
    const plan = buildFocusPlan(focusBoss('vorkath'), ctx([], [r]));

    expect(plan.state).toBe('active');
    const setup = plan.doNext.filter((step) => step.kind === 'setup');
    expect(setup).toHaveLength(1);
    expect(plan.doNext).toHaveLength(1);
    expect(setup[0].bossKey).toBe('vorkath');
    expect(setup[0].id).toBe('focus:setup');
    expect(reasonSentence(setup[0].reason)).toBe('Your synced bank covers 3 of 11 setup slots.');
  });

  it('a boss whose gear is unknown (bank unsynced) is needs-input with a setup-review step', () => {
    const r = row('vorkath', { state: 'unknown', gear: null, unknowns: [reason('BANK_UNKNOWN')], blockers: [], cautions: [] });
    const plan = buildFocusPlan(focusBoss('vorkath'), ctx([], [r]));

    expect(plan.state).toBe('needs-input');
    const setup = plan.doNext.filter((step) => step.kind === 'setup');
    expect(setup).toHaveLength(1);
    expect(reasonSentence(setup[0].reason)).toBe('Review your setup for this boss.');
    expect(plan.needsInput).toHaveLength(1);
    expect(plan.needsInput[0].kind).toBe('boss');
  });

  it('a boss with blockers is active, blocker steps first, capped at three', () => {
    const r = row('vorkath', {
      state: 'locked',
      blockers: [reason('REQ_MISSING', { text: 'A requirement' }), reason('REQ_MISSING', { text: 'Another requirement' })],
      gear: { filled: 3, listed: 11 },
      cautions: [reason('STAT_SHORT', { skill: 'Attack', have: 70, recommended: 75 })],
      unknowns: [],
    });
    const plan = buildFocusPlan(focusBoss('vorkath'), ctx([], [r]));

    expect(plan.state).toBe('active');
    expect(plan.doNext[0].kind).toBe('boss');
    expect(plan.doNext.length).toBeLessThanOrEqual(3);
    expect(plan.doNext).toHaveLength(3);
  });

  it('a skilling boss needs no gear: ready with no unknowns is prepared and carries no setup step', () => {
    const r = row('tempoross', { state: 'ready', unknowns: [], gear: null });
    const plan = buildFocusPlan(focusBoss('tempoross'), ctx([], [r], { skilling: (key) => key === 'tempoross' }));

    expect(plan.state).toBe('prepared');
    expect(plan.doNext).toEqual([]);
    expect(plan.doNext.filter((step) => step.kind === 'setup')).toEqual([]);
  });
});
