// The Combat Achievements tab of Quests & Diaries (the stage 3b part 1 plan, 5.10, D16): the points and
// the next tier, the six tiers (with "I have this" per tier where the sync has no Combat
// Achievements), the open tasks at the bosses the account is ready for with the way to the boss's
// setup, and every boss's tasks as a fold of its own.
import { describe, expect, it } from 'vitest';
import { CA_SHOWN, caBossesOnScreen, caGroupKeys, caList, caMarksOnScreen, caReadyCounts } from '../../../src/renderer/components/caList.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { HAND_MARKS, HOSTILE, HOSTILE_ESCAPED, NOW, combatTabView, count } from '../views/samples.js';

const draw = (view, state = {}) => toString(caList(view, { now: NOW, folds: {}, ...state }));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
// The part of a markup from the card with `marker` to its end.
function cardOf(markup, marker) {
  const at = markup.indexOf(marker);
  if (at === -1) return null;
  const start = markup.lastIndexOf('<section', at);
  let depth = 0;
  for (const match of markup.slice(start).matchAll(/<(\/?)section\b/g)) {
    depth += match[1] === '' ? 1 : -1;
    if (depth === 0) return markup.slice(start, start + match.index + '</section>'.length);
  }
  throw new Error(`the card of "${marker}" is not closed`);
}
// The rows of the table of tiers, each as the words of its cells.
const tierRows = (markup) => [...markup.matchAll(/<tr class="ca-tier">(.*?)<\/tr>/g)].map((match) => [...match[1].matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((cell) => cell[1].replace(/<[^>]+>/g, '|').replace(/\|+/g, '|').replace(/^\||\|$/g, '')));

describe('caList', () => {
  it('caList: the points and the next tier; "not known" without the section', () => {
    // The mid bank's tiers of sections.json: 41 Easy, 64 Medium and 30 Hard tasks done, worth
    // 41 × 1 + 64 × 2 + 30 × 3 = 259 points; Hard needs 436, so 177 more.
    const view = combatTabView();
    expect(view.points).toBe(259);
    const card = cardOf(draw(view), 'ca-points');
    expect(card).toContain(sentence(reason('CA_POINTS', { points: 259 })));
    expect(card).toContain(sentence(reason('CA_NEXT', { need: 177, tier: 'Hard' })));
    // The six tiers: points a task, points required, tasks done of the tier's, reached.
    expect(card).toContain('<th>Tier</th><th class="num">Points a task</th><th class="num">Points required</th><th class="num">Done</th><th class="num">Tasks</th><th>Reached</th>');
    expect(tierRows(card)).toEqual([
      ['Easy', '1', '41', '41', '41', 'Yes'],
      ['Medium', '2', '169', '64', '64', 'Yes'],
      ['Hard', '3', '436', '30', '89', 'No'],
      ['Elite', '4', '1,100', '0', '166', 'No'],
      ['Master', '5', '1,965', '0', '173', 'No'],
      ['Grandmaster', '6', '2,697', '0', '122', 'No'],
    ]);
    expect(card).toContain(sentence(view.notes.find((note) => note.code === 'CA_POINTS_RULE')));
    expect(card).not.toContain('data-action="progress-mark"');
    expect(card).not.toContain('progress-unknown');

    // Without the section: no number of the account, "not known" in its place, a mark per tier.
    const hand = combatTabView({ form: 'hand' });
    const unknown = cardOf(draw(hand), 'ca-points');
    expect(unknown).toContain('<div class="progress-unknown"><span class="stat-label">Points</span><span class="progress-unknown-value">not known</span></div>');
    expect(unknown).not.toContain('You have');
    const rows = tierRows(unknown);
    expect(rows.map((row) => row.slice(3))).toEqual([
      ['not known', '41', 'Marked|Undo'],
      ['not known', '64', 'Not known|I have this'],
      ['not known', '89', 'Not known|I have this'],
      ['not known', '166', 'Not known|I have this'],
      ['not known', '173', 'Not known|I have this'],
      ['not known', '122', 'Not known|I have this'],
    ]);
    expect(unknown).toContain(`<button type="button" class="btn btn-sm goal-mark" id="ca-mark-easy" data-action="progress-mark" data-mark="${HAND_MARKS.ca}" data-have="undo">Undo</button>`);
    expect(unknown).toContain('<button type="button" class="btn btn-sm goal-mark" id="ca-mark-medium" data-action="progress-mark" data-mark="progress:ca:medium" data-have="yes">I have this</button>');
    expect([...caMarksOnScreen(hand)]).toEqual(hand.tiers.map((tier) => tier.mark.id));
    expect(caMarksOnScreen(view).size).toBe(0);
    // The note that says how to get them.
    expect(draw(hand)).toContain(sentence(reason('CA_UNKNOWN')));

    // A higher tier marked (the review of the built work, finding 13): it and the tiers below read
    // "Marked", the lower ones without a control of their own (the higher mark answers them), the
    // tiers above "Not known" with "I have this".
    const hard = { ...hand, tiers: hand.tiers.map((tier, i) => ({
      ...tier,
      reached: i <= 2 ? true : null,
      reachedFrom: i <= 2 ? 'mark' : null,
      mark: { id: tier.mark.id, have: i === 2, implied: i < 2 },
    })) };
    const marked = tierRows(cardOf(draw(hard), 'ca-points'));
    expect(marked.map((row) => row.at(-1))).toEqual(['Marked', 'Marked', 'Marked|Undo', 'Not known|I have this', 'Not known|I have this', 'Not known|I have this']);
    expect([...caMarksOnScreen(hard)]).toEqual(hard.tiers.slice(2).map((tier) => tier.mark.id));
  });

  it('caList: CA_TASKS_OFF without the task list, and the tasks at the bosses ready, each with its done state not known', () => {
    const view = combatTabView({ form: 'tiersOnly' });
    expect(view.tasksKnown).toBe(false);
    const markup = draw(view);
    expect(markup).toContain(sentence(reason('CA_TASKS_OFF')));
    // The review of the built work, finding 11: the tasks at the bosses ready are listed, not as open
    // ones, each saying that whether it is done is not known, and with "Setup".
    const card = cardOf(markup, 'ca-ready');
    expect(card).toContain(`<div class="card-title">Tasks at bosses you are ready for<span class="card-count">${view.ready.length}</span></div>`);
    expect(count(card, sentence(reason('CA_TASK_DONE')))).toBe(CA_SHOWN);
    expect(count(card, 'data-action="ca-setup"')).toBe(CA_SHOWN);
    expect(caReadyCounts(view, CA_SHOWN)).toEqual({ total: view.ready.length, shown: CA_SHOWN });
    // The groups still stand, each closed; opened, its tasks with "not known" done marks.
    const keys = caGroupKeys(view);
    const open = draw(view, { folds: { caGroup: { [keys[1]]: true } } });
    const group = view.groups[1];
    for (const task of group.tasks) {
      expect(open).toContain(sentence(task.line));
      expect(task.done).toBeNull();
    }
    expect(count(cardOf(open, 'ca-groups'), sentence(reason('CA_TASK_DONE')))).toBe(group.tasks.length);
    expect(open).toContain(sentence(reason('CA_GROUP_UNKNOWN', { n: group.tasks.length })));
    // The order is said once, with the tasks at the bosses ready, the first list of tasks.
    expect(cardOf(markup, 'ca-ready')).toContain(sentence(reason('CA_ORDER', { order: 'completion' })));
  });

  it('caList: Setup opens the boss of its row in the Bosses view', () => {
    const view = combatTabView();
    const card = cardOf(draw(view), 'ca-ready');
    expect(card).toContain(`<div class="card-title">Open tasks at bosses you are ready for<span class="card-count">${view.ready.length}</span></div>`);
    expect(card).toContain(sentence(reason('CA_ORDER', { order: 'completion' })));
    // The first ten, in the view's order, each with its task, the wiki's figure, its boss and "Setup".
    expect(CA_SHOWN).toBe(10);
    const tasks = [...card.matchAll(/<div class="goal-row ca-task">(.*?)<\/button><\/div><\/div>/g)].map((match) => match[1]);
    expect(tasks).toHaveLength(CA_SHOWN);
    for (const [i, entry] of view.ready.slice(0, CA_SHOWN).entries()) {
      expect(tasks[i]).toContain(sentence(entry.line));
      expect(tasks[i]).toContain(sentence(entry.task.completionLine));
      expect(tasks[i]).toContain(`<span class="goal-boss-name">${escapeHtml(entry.boss.name)}</span>`);
      expect(tasks[i]).toContain(`<button type="button" class="btn btn-sm" id="ca-setup-${i}" data-action="ca-setup" data-boss="${entry.boss.key}">Setup`);
    }
    // The first task: Fight Caves Veteran at TzTok-Jad, the most commonly completed of the ready ones.
    expect(view.ready[0].task.name).toBe('Fight Caves Veteran');
    expect(tasks[0]).toContain('<span class="badge badge-green">Ready</span>');
    // Show more: ten more each time.
    expect(card).toContain('<button type="button" class="btn btn-sm next-more" id="ca-more" data-action="ca-more">Show more</button>');
    const more = draw(view, { shown: 20 });
    expect(count(more, 'data-action="ca-setup"')).toBe(20);
    expect(draw(view, { shown: 100 })).not.toContain('id="ca-more"');
    // The bosses whose Setup is on screen: those of the rows shown, and of the groups open with a setup.
    expect([...caBossesOnScreen(view, { folds: {}, shown: CA_SHOWN })].toSorted()).toEqual([...new Set(view.ready.slice(0, CA_SHOWN).map((entry) => entry.boss.key))].toSorted());
    const keys = caGroupKeys(view);
    const sire = view.groups.findIndex((group) => group.key === 'abyssal-sire');
    expect(caBossesOnScreen(view, { folds: {}, shown: CA_SHOWN }).has('abyssal-sire')).toBe(false);
    expect(caBossesOnScreen(view, { folds: { caGroup: { [keys[sire]]: true } }, shown: CA_SHOWN }).has('abyssal-sire')).toBe(true);
    const groupMarkup = draw(view, { folds: { caGroup: { [keys[sire]]: true } } });
    expect(groupMarkup).toContain(`id="ca-group-setup-${keys[sire]}" data-action="ca-setup" data-boss="abyssal-sire">Setup</button>`);
  });

  it('caList: every group is a fold of its own, named by its boss with its count of tasks, its lines inside', () => {
    const view = combatTabView();
    const keys = caGroupKeys(view);
    expect(new Set(keys).size).toBe(keys.length);
    // The bosses ready or in caution first (finding 11); a monster no row names is kept by its name.
    expect(['ready', 'caution']).toContain(view.groups[0].state);
    const spectre = view.groups.findIndex((group) => group.key === null);
    expect(view.groups[spectre]).toMatchObject({ key: null, monster: 'Aberrant Spectre' });
    expect(keys[spectre]).toBe('aberrant-spectre');
    const markup = draw(view);
    const card = cardOf(markup, 'ca-groups');
    expect(card).toContain(`<div class="card-title">Tasks by boss<span class="card-count">${view.groups.length}</span></div>`);
    for (const [i, group] of view.groups.entries()) {
      expect(card).toContain(`<button type="button" class="fold-toggle" id="fold-caGroup-${keys[i]}" data-action="fold" data-fold="caGroup" data-key="${keys[i]}" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>${escapeHtml(group.name)} (${group.tasks.length})</button>`);
    }
    // Opened: the lines of the group (the tasks left with their points; no setup for a monster no
    // row names), then each task with whether it is done and the wiki's figure.
    const open = draw(view, { folds: { caGroup: { [keys[0]]: true, [keys[spectre]]: true } } });
    for (const group of [view.groups[0], view.groups[spectre]]) {
      for (const line of group.lines) expect(open).toContain(sentence(line));
      for (const task of group.tasks) {
        expect(open).toContain(sentence(task.line));
        expect(open).toContain(sentence(task.doneLine));
      }
    }
    expect(view.groups[spectre].lines).toContainEqual(reason('CA_NO_SETUP', { monster: 'Aberrant Spectre' }));
    // The others stay closed.
    expect(open).toContain(`id="fold-caGroup-${keys[1]}" data-action="fold" data-fold="caGroup" data-key="${keys[1]}" aria-expanded="false">`);
  });

  it('caList: escapes what comes from the wiki', () => {
    const view = combatTabView();
    view.groups[0] = { ...view.groups[0], name: HOSTILE };
    view.ready[0] = { ...view.ready[0], boss: { ...view.ready[0].boss, name: HOSTILE } };
    const markup = draw(view);
    expect(markup).not.toContain('<img');
    expect(count(markup, HOSTILE_ESCAPED)).toBe(2);
  });
});
