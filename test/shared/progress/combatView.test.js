// The Combat Achievements tab's view model (the stage 3b part 1 plan, D16; 5.7; amendment 13.6)
// over the progress fixtures (the page with the wiki's globals, the whole bucket with the wiki's
// completion figures) for the synthetic banks in the forms of the dry run (goalData.js). Every
// number pinned here is worked out by hand from the fixtures, with the working beside it.
import { describe, expect, it } from 'vitest';
import { caTaskOrder, combatView } from '../../../src/shared/progress/combatView.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { caRows, progressSections } from './data.js';
import { bossRowsFor, goalAccount, progressCatalogue } from './goalData.js';

const viewOf = (account, catalogue = progressCatalogue()) => combatView({ account, catalogue, rows: bossRowsFor(account) });
const countOf = (tier) => caRows().filter((row) => row.tier === tier).length;

describe('combatView', () => {
  it('combatView: the points and the next tier of the mid bank as worked out by hand from sections.json', () => {
    const account = goalAccount('mid', 'full');
    const view = viewOf(account);
    // sections.json: the mid bank has done 41 Easy, 64 Medium and 30 Hard tasks. 41 × 1 + 64 × 2 +
    // 30 × 3 = 41 + 128 + 90 = 259 points. The thresholds (the page's column with R4's globals): 41,
    // 169, 436, 1,100, 1,965, 2,697. Easy and Medium are reached (259 ≥ 169), Hard is 177 short.
    const { caDone } = progressSections('mid');
    expect([caDone.Easy.length, caDone.Medium.length, caDone.Hard.length]).toEqual([41, 64, 30]);
    expect(view.points).toBe(259);
    expect(view.next).toEqual({ tier: 'Hard', need: 177 });
    expect(view.lines).toEqual([reason('CA_POINTS', { points: 259 }), reason('CA_NEXT', { need: 177, tier: 'Hard' })]);
    // The bucket's tasks by tier (plan 2.1): 41, 64, 89, 166, 173, 122.
    expect(view.tiers).toEqual([
      { name: 'Easy', points: 1, threshold: 41, reached: true, reachedFrom: 'sync', completed: 41, total: countOf('Easy'), mark: null },
      { name: 'Medium', points: 2, threshold: 169, reached: true, reachedFrom: 'sync', completed: 64, total: 64, mark: null },
      { name: 'Hard', points: 3, threshold: 436, reached: false, reachedFrom: 'sync', completed: 30, total: 89, mark: null },
      { name: 'Elite', points: 4, threshold: 1100, reached: false, reachedFrom: 'sync', completed: 0, total: 166, mark: null },
      { name: 'Master', points: 5, threshold: 1965, reached: false, reachedFrom: 'sync', completed: 0, total: 173, mark: null },
      { name: 'Grandmaster', points: 6, threshold: 2697, reached: false, reachedFrom: 'sync', completed: 0, total: 122, mark: null },
    ]);
    expect(countOf('Easy')).toBe(41);
    expect(view.tasksKnown).toBe(true);
    expect(view.source).toEqual({ source: 'exporter', at: account.sections.ca.at });
    // The wiki gives a figure for every task (Module:Combat Achievements/completion.json).
    expect(view.order).toBe('completion');
    expect(view.notes).toEqual([
      reason('CA_POINTS_RULE', { easy: 1, medium: 2, hard: 3, elite: 4, master: 5, grandmaster: 6 }),
      reason('CA_ORDER', { order: 'completion' }),
    ]);
    expect(view.missing).toEqual([]);

    // Every task once, in its group; each with its done state from the task list.
    const tasks = view.groups.flatMap((group) => group.tasks);
    expect(tasks).toHaveLength(655);
    expect(new Set(tasks.map((task) => task.id)).size).toBe(655);
    expect(tasks.filter((task) => task.done === true)).toHaveLength(41 + 64 + 30);
    expect(tasks.filter((task) => task.done === false)).toHaveLength(655 - 135);
    const first = tasks.find((task) => task.id === caDone.Hard[0]);
    expect(first.doneLine).toEqual(reason('CA_TASK_DONE', { done: true }));
    expect(first.line).toEqual(reason('CA_TASK', { name: first.name, tier: 'Hard', task: first.task }));
    expect(first.completionLine).toEqual(reason('CA_COMPLETION', { pct: first.completion }));
  });

  it('combatView: without the task list the tasks at the bosses ready are listed with done not known, CA_TASK_DONE says not known and CA_TASKS_OFF stands', () => {
    const account = goalAccount('mid', 'tiersOnly');
    const view = viewOf(account);
    // The tier counts still give the points.
    expect(view.points).toBe(259);
    expect(view.tasksKnown).toBe(false);
    // The review of the built work, finding 11: every task at a boss ready or in caution, its done
    // state not known, ready first, each by the wiki's completion figure.
    const ofReady = view.groups.filter((group) => ['ready', 'caution'].includes(group.state)).flatMap((group) => group.tasks);
    expect(ofReady.length).toBeGreaterThan(0);
    expect(view.ready.map((entry) => entry.task.id).sort((a, b) => a - b)).toEqual(ofReady.map((task) => task.id).sort((a, b) => a - b));
    expect(view.ready.every((entry) => entry.task.done === null)).toBe(true);
    const states = view.ready.map((entry) => entry.boss.state);
    expect(states.indexOf('caution') === -1 || states.lastIndexOf('ready') < states.indexOf('caution')).toBe(true);
    const figures = view.ready.filter((entry) => entry.boss.state === 'ready').map((entry) => entry.task.completion);
    expect([...figures].sort((a, b) => b - a)).toEqual(figures);
    const tasks = view.groups.flatMap((group) => group.tasks);
    expect(tasks.every((task) => task.done === null)).toBe(true);
    expect(tasks.every((task) => task.doneLine.code === 'CA_TASK_DONE' && !('done' in task.doneLine.params))).toBe(true);
    expect(view.notes[0]).toEqual(reason('CA_TASKS_OFF'));
    // Each group says how many tasks it has, and not how many are open.
    for (const group of view.groups) {
      expect(group.lines[0], group.name).toEqual(reason('CA_GROUP_UNKNOWN', { n: group.tasks.length }));
    }
  });

  it("combatView: ready lists ready bosses before caution ones, each task once, in CA_ORDER's order, each with CA_TASK", () => {
    const account = goalAccount('mid', 'full');
    const view = viewOf(account);
    const rows = bossRowsFor(account);
    expect(view.ready.length).toBeGreaterThan(0);
    // Each task once, and only open ones at bosses the boss list calls ready or caution.
    expect(new Set(view.ready.map((entry) => entry.task.id)).size).toBe(view.ready.length);
    for (const entry of view.ready) {
      expect(entry.task.done, entry.task.name).toBe(false);
      const row = rows.find((candidate) => candidate.key === entry.boss.key);
      expect(row.state, entry.boss.key).toBe(entry.boss.state);
      expect(['ready', 'caution']).toContain(row.state);
      expect(entry.boss.activityId).toBe(row.activityId);
      expect(entry.line).toEqual(reason('CA_TASK', { name: entry.task.name, tier: entry.task.tier, task: entry.task.task }));
    }
    // Every open task of such a boss is there.
    const ofReady = view.groups.filter((group) => ['ready', 'caution'].includes(group.state)).flatMap((group) => group.tasks.filter((task) => task.done === false));
    expect(view.ready.map((entry) => entry.task.id).sort((a, b) => a - b)).toEqual(ofReady.map((task) => task.id).sort((a, b) => a - b));
    // Ready first, then caution; inside each, most commonly completed first.
    const states = view.ready.map((entry) => entry.boss.state);
    expect(states.indexOf('caution') === -1 || states.lastIndexOf('ready') < states.indexOf('caution')).toBe(true);
    for (const state of ['ready', 'caution']) {
      const figures = view.ready.filter((entry) => entry.boss.state === state).map((entry) => entry.task.completion);
      expect([...figures].sort((a, b) => b - a), state).toEqual(figures);
    }
    // The groups: the bosses ready, then in caution, then the others (the review of the built work,
    // finding 11), each part by name.
    const places = view.groups.map((group) => (['ready', 'caution'].includes(group.state) ? ['ready', 'caution'].indexOf(group.state) : 2));
    expect([...places].sort((a, b) => a - b)).toEqual(places);
    expect(places[0]).toBe(0);
    // A group of a ready boss says what is left: its open tasks and their points.
    const amoxliatl = view.groups.find((group) => group.key === 'amoxliatl');
    const open = amoxliatl.tasks.filter((task) => task.done === false);
    const worth = open.reduce((sum, task) => sum + { Easy: 1, Medium: 2, Hard: 3, Elite: 4, Master: 5, Grandmaster: 6 }[task.tier], 0);
    expect(amoxliatl.lines).toEqual([reason('CA_GROUP_LEFT', { n: open.length, points: worth })]);
    // A monster no row names has no setup.
    const none = view.groups.find((group) => group.key === null && group.monster !== null);
    expect(none.activityId).toBeNull();
    expect(none.lines.at(-1)).toEqual(reason('CA_NO_SETUP', { monster: none.name }));
    // "Sit Back and Relax" names no monster (the wiki writes "None"): there is no setup to miss.
    const any = view.groups.find((group) => group.tasks.some((task) => task.name === 'Sit Back and Relax'));
    expect(any).toMatchObject({ key: null, monster: null, name: 'Any monster', activityId: null });
    expect(any.lines.map((line) => line.code)).not.toContain('CA_NO_SETUP');
  });

  it('combatView: order tier says why, easiest first, then by the wiki id', () => {
    const catalogue = progressCatalogue();
    const plain = (task) => ({ ...task, completion: null });
    const withoutFigures = {
      ...catalogue,
      caTasks: catalogue.caTasks.map(plain),
      caByGroup: new Map([...catalogue.caByGroup].map(([key, tasks]) => [key, tasks.map(plain)])),
    };
    const view = viewOf(goalAccount('mid', 'full'), withoutFigures);
    expect(view.order).toBe('tier');
    expect(view.notes).toContainEqual(reason('CA_ORDER', { order: 'tier' }));
    for (const group of view.groups) {
      const keys = group.tasks.map((task) => [['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster'].indexOf(task.tier), task.id]);
      expect([...keys].sort((a, b) => a[0] - b[0] || a[1] - b[1]), group.name).toEqual(keys);
      expect(group.tasks.every((task) => task.completionLine === null)).toBe(true);
    }
    // A task with a figure stands before one without; ties by tier, then id.
    expect(caTaskOrder({ completion: 10, tier: 'Hard', id: 5 }, { completion: null, tier: 'Easy', id: 1 })).toBeLessThan(0);
    expect(caTaskOrder({ completion: 10, tier: 'Hard', id: 5 }, { completion: 10, tier: 'Easy', id: 9 })).toBeGreaterThan(0);
    expect(caTaskOrder({ completion: 80, tier: 'Elite', id: 5 }, { completion: 10, tier: 'Easy', id: 1 })).toBeLessThan(0);
  });

  it('combatView: without the ca section points, reached and completed are null and CA_UNKNOWN stands', () => {
    const view = viewOf(goalAccount('mid', 'noExporter'));
    expect(view.points).toBeNull();
    expect(view.next).toBeNull();
    expect(view.lines).toEqual([]);
    expect(view.source).toBeNull();
    expect(view.tasksKnown).toBe(false);
    // The tasks at the bosses ready are listed all the same, done not known (finding 11).
    expect(view.ready.length).toBeGreaterThan(0);
    expect(view.ready.every((entry) => entry.task.done === null)).toBe(true);
    expect(view.tiers.every((tier) => tier.reached === null && tier.reachedFrom === null && tier.completed === null)).toBe(true);
    // The wiki's counts stand; "I have this" per tier.
    expect(view.tiers.map((tier) => tier.total)).toEqual([41, 64, 89, 166, 173, 122]);
    expect(view.tiers[2].mark).toEqual({ id: 'progress:ca:hard', have: false, implied: false });
    expect(view.notes[0]).toEqual(reason('CA_UNKNOWN'));
    expect(view.notes).not.toContainEqual(reason('CA_TASKS_OFF'));

    // A tier marked by hand (the review of the built work, finding 13): it and every tier below are
    // reached by the mark, the lower ones by the higher mark, which answers them (no control of their
    // own); the tiers above are not known; no points are called reached by number.
    const marked = viewOf(goalAccount('mid', 'manual', { manual: { unlocks: { 'progress:ca:elite': true } } }));
    expect(marked.tiers.map((tier) => [tier.name, tier.reached, tier.reachedFrom, tier.mark])).toEqual([
      ['Easy', true, 'mark', { id: 'progress:ca:easy', have: false, implied: true }],
      ['Medium', true, 'mark', { id: 'progress:ca:medium', have: false, implied: true }],
      ['Hard', true, 'mark', { id: 'progress:ca:hard', have: false, implied: true }],
      ['Elite', true, 'mark', { id: 'progress:ca:elite', have: true, implied: false }],
      ['Master', null, null, { id: 'progress:ca:master', have: false, implied: false }],
      ['Grandmaster', null, null, { id: 'progress:ca:grandmaster', have: false, implied: false }],
    ]);
    expect(marked.points).toBeNull();
  });

  it('combatView: every tier reached, and a threshold the wiki does not give', () => {
    const catalogue = progressCatalogue();
    const low = { ...catalogue, caTiers: { tiers: catalogue.caTiers.tiers.map((tier) => ({ ...tier, threshold: tier.name === 'Easy' ? 41 : tier.name === 'Medium' ? 100 : 200 })) } };
    // 259 points reach thresholds of 41, 100 and 200.
    expect(viewOf(goalAccount('mid', 'full'), low).lines).toEqual([reason('CA_POINTS', { points: 259 }), reason('CA_ALL')]);

    const unread = { ...catalogue, caTiers: { tiers: catalogue.caTiers.tiers.map((tier) => (tier.name === 'Hard' ? { ...tier, threshold: null } : tier)) } };
    const view = viewOf(goalAccount('mid', 'full'), unread);
    // Hard's threshold is not known: no next tier is named, and no "every tier".
    expect(view.next).toBeNull();
    expect(view.lines).toEqual([reason('CA_POINTS', { points: 259 })]);
    expect(view.tiers[2].reached).toBeNull();
    expect(view.notes).toContainEqual(reason('CA_THRESHOLD_UNKNOWN', { tier: 'Hard' }));
  });
});
