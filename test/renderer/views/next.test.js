// Next steps (the stage 3b part 1 plan, D11 to D14, D22; 5.10): the steps of the active account in
// their groups, the pinned Slayer task, "State not known" behind a quiet fold, and the page of a step
// with "What do I need"; the marks, a quest's state and the controls of a setup work on what is on
// screen, for the account the steps are of.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goalPanel } from '../../../src/renderer/components/goalPanel.js';
import { GOAL_TYPE_LABELS, QUEST_STATE_INPUT, goalRow } from '../../../src/renderer/components/goalRow.js';
import { gettingThere } from '../../../src/renderer/components/gettingThere.js';
import { setupPanel } from '../../../src/renderer/components/setupPanel.js';
import { pageTitle } from '../../../src/renderer/frame.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { openBossPatch } from '../../../src/renderer/views/bosses.js';
import next, { GROUP_SHOWN, SMOKE_PAGE_SIGHTS, goalsOnScreen, isGoalId, listedGoals, marksOnScreen, nextGoalPatch, nextListPatch, questsOnScreen } from '../../../src/renderer/views/next.js';
import { openSkillPatch } from '../../../src/renderer/views/skilling.js';
import { PROVENANCE_LABELS, reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import {
  DAY,
  HOSTILE,
  HOSTILE_ESCAPED,
  NEXT_GOALS,
  NEXT_KINDS,
  NOW,
  accountAnswer,
  count,
  fakeContext,
  goalDetail,
  nextSample,
  nextStepsView,
  seenIn,
  setupView,
  setupViewFor,
  slayerSetupViewFor,
  travelSample,
  wildernessSetupViewFor,
} from './samples.js';

// The id of the sample account, which every sample is built for.
const ACCOUNT = '-1234567890123456789';
const render = (data, state = {}) => toString(next.render(data, { now: NOW, ...state }));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const OPEN_UNKNOWN = { shared: { folds: { goalGroup: true } } };
const groupOf = (view, id) => view.groups.find((group) => group.id === id).goals;
// The ids of the steps a markup's titles open, in order.
const titlesIn = (markup) => [...markup.matchAll(/<button type="button" class="goal-name"[^>]* data-action="open-goal" data-goal="([^"]*)">/g)].map((match) => match[1]);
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

// window.gearscape as far as the view uses it. Each call answers what it is given, or throws it
// when it is an Error.
function fakeApi({ steps = nextStepsView(), account = accountAnswer(), goal = null, setup = null, travel = null, focus = null } = {}) {
  const answer = (value) => vi.fn(async () => {
    if (value instanceof Error) throw value;
    return value;
  });
  return {
    progress: { next: answer(steps), focus: answer(focus), goal: answer(goal) },
    account: { get: answer(account), setUnlock: vi.fn(async () => ({})), setQuest: vi.fn(async () => ({})), setManual: vi.fn(async () => null), setFocus: vi.fn(async () => null) },
    setup: { get: answer(setup), choose: vi.fn(async () => true) },
    travel: { get: answer(travel) },
    settings: { set: vi.fn(async (patch) => patch) },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('next view', () => {
  it('is the view the contract describes', () => {
    expect(next.id).toBe('next');
    expect(next.title).toBe('Next steps');
    expect(next.reloadOn).toEqual(['data-status']);
    expect(Object.keys(next.actions)).toEqual([
      'open-goal', 'close-goal', 'next-more', 'progress-mark', 'goal-boss', 'goal-skill',
      'focus-boss', 'focus-skill', 'clear-focus', 'set-focus',
      'setup-mode', 'setup-variant', 'setup-details', 'setup-toggle', 'setup-unusable', 'setup-inventory', 'setup-on-task', 'setup-risk', 'setup-copy',
      'travel-place', 'travel-have', 'market-answer', 'market-open',
    ]);
    expect(Object.keys(next.inputs)).toEqual([QUEST_STATE_INPUT]);
    // Its entry of the navigation leads to the list.
    expect(next.home()).toEqual({ goal: undefined, expanded: undefined, inventoryTab: undefined, travelOpen: undefined, marketOpen: undefined, marketPick: undefined, marketProblem: undefined });
  });

  it('next view: renders every sample; the groups, ten rows each and Show more; the pinned task above Do now; State not known as a closed fold after Longer term, its rows with their control', () => {
    for (const kind of NEXT_KINDS) {
      const data = nextSample(kind);
      expect(() => render(data, { goal: data.detail?.goal?.id })).not.toThrow();
    }
    // The sample keeps the first 25 steps of each group.
    const view = nextSample('list').next;
    const markup = render(nextSample('list'));

    // The pinned task, then the three groups in order, each a card with its count; then the fold.
    const pinned = markup.indexOf('<section class="card next-pinned">');
    const places = ['now', 'almost', 'later'].map((id) => markup.indexOf(`<section class="card next-group" id="next-group-${id}">`));
    const fold = markup.indexOf('<div class="next-unknown">');
    expect(pinned).toBeGreaterThan(-1);
    expect([pinned, ...places, fold]).toEqual([pinned, ...places, fold].toSorted((a, b) => a - b));
    expect(places.every((at) => at > -1)).toBe(true);
    expect(cardOf(markup, 'next-pinned')).toContain('<div class="card-title">Slayer task</div>');
    expect(titlesIn(cardOf(markup, 'next-pinned'))).toEqual(['slayer:current']);
    for (const [id, title] of [['now', 'Do now'], ['almost', 'Almost there'], ['later', 'Longer term']]) {
      const card = cardOf(markup, `id="next-group-${id}"`);
      const goals = groupOf(view, id);
      expect(card).toContain(`<div class="card-title">${title}<span class="card-count">${goals.length}</span></div>`);
      // Ten rows, in the order of the group, and "Show more" where it holds more.
      expect(titlesIn(card)).toEqual(goals.slice(0, GROUP_SHOWN).map((goal) => goal.id));
      expect(card.includes(`<button type="button" class="btn btn-sm next-more" id="next-more-${id}" data-action="next-more" data-group="${id}">Show more</button>`)).toBe(goals.length > GROUP_SHOWN);
      // Each row is the component's.
      expect(card).toContain(toString(goalRow(goals[0], NOW, { ids: { name: `next-goal-${id}-0`, control: `next-control-${id}-0` } })));
    }
    expect(GROUP_SHOWN).toBe(10);
    // Shown more: twenty.
    const more = render(nextSample('list'), { shown: { now: 20 } });
    expect(titlesIn(cardOf(more, 'id="next-group-now"'))).toEqual(groupOf(view, 'now').slice(0, 20).map((goal) => goal.id));

    // "State not known": closed at first, quiet, with how many it holds; opened, its rows with their
    // control, and nothing of its steps among the others.
    const unknown = groupOf(view, 'unknown');
    expect(markup).toContain(`<div class="next-unknown"><div class="fold"><button type="button" class="fold-toggle" id="fold-goalGroup" data-action="fold" data-fold="goalGroup" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>State not known (${unknown.length})</button></div></div>`);
    for (const goal of unknown) expect(titlesIn(markup)).not.toContain(goal.id);
    const open = render(nextSample('list'), OPEN_UNKNOWN);
    const rows = open.slice(open.indexOf('<div class="next-unknown">'));
    expect(titlesIn(rows)).toEqual(unknown.slice(0, GROUP_SHOWN).map((goal) => goal.id));
    const quest = unknown.findIndex((goal) => goal.control?.kind === 'questState');
    const mark = unknown.findIndex((goal) => goal.control?.kind === 'mark');
    expect(rows).toContain(`id="next-control-unknown-${quest}" data-input="${QUEST_STATE_INPUT}" data-quest="${escapeHtml(unknown[quest].control.name)}"`);
    expect(rows).toContain(`id="next-control-unknown-${mark}" data-action="progress-mark" data-mark="${unknown[mark].control.id}" data-have="yes">I have this</button>`);
    for (const goal of unknown.slice(0, GROUP_SHOWN)) expect(rows).toContain(sentence(goal.state));

    // A group without a step is not drawn; with none at all, the line that there is nothing to suggest.
    const empty = render(nextSample('empty'));
    expect(empty).not.toContain('next-group');
    expect(empty).not.toContain('next-unknown');
    expect(empty).toContain(sentence(reason('GOAL_NONE')));
  });

  it('next view: every sentence is a reason line; GOAL_ORDER stands quietly under the title', () => {
    for (const kind of ['list', 'noExporter', 'missing', 'quest', 'diary', 'ca', 'unlock', 'skill']) {
      const data = nextSample(kind);
      const markup = render(data, { goal: data.detail?.goal?.id, shared: { folds: { goalGroup: true, diaryRewards: true } } });
      // What is left once every sentence of the catalogue is taken out: the titles of steps (data),
      // the labels of their kinds, headings, labels of controls and of the source of a sentence,
      // counts, and the notices about the app's own data.
      const titles = new Set([data.next.pinned, ...data.next.groups.flatMap((group) => group.goals), data.detail?.goal, ...(data.detail?.panel?.completes ?? [])]
        .filter(Boolean).map((goal) => escapeHtml(goal.title)));
      const names = new Set([...(data.detail?.panel?.bosses ?? []).map((boss) => escapeHtml(boss.name)), ...(data.detail?.panel?.items ?? []).map((item) => escapeHtml(item.name))].filter(Boolean));
      const LABELS = new Set([
        ...Object.values(GOAL_TYPE_LABELS), ...Object.values(PROVENANCE_LABELS),
        'Slayer task', 'Browse bosses', "Pick something to work toward: open a boss, quest, diary or unlock and press 'Set as my focus'.", 'Do now', 'Almost there', 'Longer term', 'Show more', 'What do I need', 'Requirements', 'Items needed', 'Enemies to defeat', 'Rewards',
        'Bosses with open tasks of this tier', 'Bosses', 'Items', 'What this level completes', 'Advice, not required', 'Missing', 'Unknown', 'Watch out', 'In your favour',
        'I have this', 'Undo', 'Setup', 'Agility setup', 'Wiki', 'Open in Bosses', 'Open in Slayer', 'Set as my focus', 'Your focus', 'Not set', 'Not started', 'In progress', 'Finished', 'Ready', 'Caution', 'Locked', 'Not known',
      ]);
      const text = markup.replace(/<span class="reason-text">[^<]*<\/span>/g, '');
      const left = [...text.matchAll(/>([^<]+)</g)].map((match) => match[1].trim()).filter((piece) => piece !== '')
        .filter((piece) => !LABELS.has(piece) && !titles.has(piece) && !names.has(piece) && !/^\d+$/.test(piece) && !/^(?:State not known|Other rewards) \(\d+\)$/.test(piece) && !/^about [\d.,]+[KMB]?$/.test(piece))
        .filter((piece) => !piece.startsWith('Some wiki data is not downloaded yet') && !/^(?:Skills|Quests|Bank|Diaries|Combat Achievements|Account Data Exporter|changed )/.test(piece) && !/ ago$|^\d+ days? ago$/.test(piece));
      expect(left, kind).toEqual([]);
    }
    // The order of the list, quietly at the head of the view.
    const markup = render(nextSample('list'));
    expect(markup).toMatch(/^<div class="stack">\s*<div class="next-order"><div class="reason reason-quiet reason-info"><span class="reason-text">Ordered by GearScape&#39;s estimate/);
    expect(sentence(nextStepsView().order)).toContain('never stands under Do now');
  });

  it('says what the sync does not give and which wiki data is missing, and the sections older than a day', () => {
    const noExporter = render(nextSample('noExporter'));
    for (const code of ['QUEST_STATES_UNKNOWN', 'DIARY_UNKNOWN', 'CA_UNKNOWN']) expect(noExporter).toContain(sentence(reason(code)));
    expect(noExporter).not.toContain('next-pinned');

    const missing = render(nextSample('missing'));
    expect(missing).toContain('<div class="note-box">Some wiki data is not downloaded yet: Diaries, quest guide and Combat Achievements, Quest list. The steps may be incomplete.');
    // The quests and the skills of the sample are older than a day; the bank is not.
    expect(missing).toContain('<span class="chip-label">Skills</span>');
    expect(missing).toContain('<span class="chip-label">Quests</span>');
    expect(missing).not.toContain('<span class="chip-label">Bank</span>');
    expect(missing).toContain('<span class="chip-age">3 d ago</span>');
    expect(render(nextSample('list'))).not.toMatch(/note-box|chip-row/);
    // An answer of the account of another moment says nothing of these sections.
    expect(render({ ...nextSample('missing'), account: accountAnswer({ ...nextSample('missing').account.account, id: 'rsn:iron tester' }) })).not.toContain('chip-row');
  });

  it('next view: a goal page per panel kind; a boss goal draws setupPanel and gettingThere from setup.get and travel.get, each in its own try', async () => {
    // Each kind of page: its head, its summary in full, and "What do I need" from the component; the
    // crumb of the top bar names it, with the way back.
    for (const kind of ['quest', 'diary', 'ca', 'unlock', 'skill', 'boss', 'slayer']) {
      const data = nextSample(kind);
      const { goal } = data.detail;
      const state = { now: NOW, goal: goal.id };
      const markup = render(data, state);
      expect(markup, kind).toContain(`<div class="goal-page-head" id="goal-page" tabindex="-1"><h2 class="goal-title">${escapeHtml(goal.title)}</h2><span class="goal-type">${GOAL_TYPE_LABELS[goal.type]}</span>`);
      expect(markup, kind).toContain('<section class="card goal-summary">');
      if (goal.type !== 'slayer') expect(markup, kind).toContain(`<span class="reason-text">${sentence(goal.line)}</span><span class="reason-tag">`);
      expect(markup, kind).not.toContain('next-group');
      expect(next.crumb(data, state), kind).toEqual({ label: goal.title, back: 'close-goal' });
      expect(toString(pageTitle(next, next.crumb(data, state)))).toContain('data-action="close-goal" aria-label="Back to Next steps">Next steps</button>');
      // Without the state naming it, or for another step, the list.
      expect(render(data), kind).toContain('next-group');
      expect(next.crumb(data, { now: NOW }), kind).toBeNull();
      expect(render(data, { goal: 'quest:no-such-quest' }), kind).toContain('next-group');
    }

    // The boss: asked for side by side, the setup with the step's own on-task switch.
    const detail = goalDetail(NEXT_GOALS.boss);
    const api = fakeApi({ goal: detail, setup: setupView('bank'), travel: travelSample('boss') });
    const state = { goal: NEXT_GOALS.boss, accountId: ACCOUNT, onTask: { vorkath: true } };
    const data = await next.load(api, state);
    expect(api.progress.goal.mock.calls).toEqual([[NEXT_GOALS.boss]]);
    expect(api.setup.get.mock.calls).toEqual([['boss:vorkath', null, { onTask: true }]]);
    expect(api.travel.get.mock.calls).toEqual([['boss:vorkath']]);
    expect(data).toMatchObject({ detail, setup: setupView('bank'), setupFailed: false, travel: travelSample('boss'), travelFailed: false, detailFailed: false });
    const markup = render(data, state);
    const panelState = { now: NOW, expanded: undefined, inventoryTab: undefined, details: false, folds: {}, onTask: true, bring: true };
    expect(markup).toContain(toString(setupPanel(setupView('bank'), panelState)));
    expect(markup).toContain(toString(gettingThere(travelSample('boss'), { now: NOW, open: {}, folds: {} })));
    expect(markup).toContain(toString(goalPanel(detail, { setup: setupView('bank'), setupFailed: false, travel: travelSample('boss'), travelFailed: false, missing: [] }, { now: NOW, folds: {}, setup: panelState, travel: { now: NOW, open: {}, folds: {} } }, [])).slice(0, 200));

    // One that throws leaves the other.
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const noSetup = await next.load(fakeApi({ goal: detail, setup: new Error('no setup'), travel: travelSample('boss') }), { goal: NEXT_GOALS.boss, accountId: ACCOUNT });
    expect(noSetup).toMatchObject({ setup: null, setupFailed: true, travelFailed: false });
    expect(render(noSetup, { goal: NEXT_GOALS.boss })).toContain(toString(gettingThere(travelSample('boss'), { now: NOW, open: {}, folds: {} })));
    const noWay = await next.load(fakeApi({ goal: detail, setup: setupView('bank'), travel: new Error('no way') }), { goal: NEXT_GOALS.boss, accountId: ACCOUNT });
    expect(noWay).toMatchObject({ setupFailed: false, travel: null, travelFailed: true });
    expect(render(noWay, { goal: NEXT_GOALS.boss })).toContain('<div class="setup-panel');
    expect(error).toHaveBeenCalledTimes(2);

    // The Slayer task: the setup of the activity the Slayer view shows, Getting there of the task's own.
    const slayerApi = fakeApi({ goal: goalDetail(NEXT_GOALS.slayer), setup: slayerSetupViewFor('Blue Dragons'), travel: travelSample('grouped', { id: 'slayer:blue dragons' }) });
    await next.load(slayerApi, { goal: NEXT_GOALS.slayer, accountId: ACCOUNT });
    expect(slayerApi.setup.get.mock.calls).toEqual([['slayer:blue dragons', null, { monster: null }]]);
    expect(slayerApi.travel.get.mock.calls).toEqual([['slayer:blue dragons']]);
    // A page of another kind asks for neither.
    const questApi = fakeApi({ goal: goalDetail(NEXT_GOALS.quest) });
    await next.load(questApi, { goal: NEXT_GOALS.quest, accountId: ACCOUNT });
    expect(questApi.setup.get).not.toHaveBeenCalled();
    expect(questApi.travel.get).not.toHaveBeenCalled();
    // A setup or a way of another activity or account is not shown.
    for (const setup of [setupViewFor('zulrah'), { ...setupView('bank'), accountId: 'rsn:iron tester' }]) {
      expect(render({ ...data, setup }, state)).not.toContain('<div class="setup-panel');
    }
    expect(render({ ...data, travel: { ...travelSample('boss'), accountId: 'rsn:iron tester' } }, state)).not.toContain('travel-card');
  });

  it('loads the list without a step open, ties its state to the account, and goes back to the list for a step that is gone or failed', async () => {
    const list = fakeApi();
    expect(await next.load(list, {})).toEqual({ next: nextStepsView(), account: accountAnswer(), detail: null, detailFailed: false, focus: null });
    expect(list.progress.goal).not.toHaveBeenCalled();
    // No account: nothing else is asked, and the view points to getting connected.
    const none = fakeApi({ steps: null });
    expect(await next.load(none, { goal: NEXT_GOALS.quest })).toMatchObject({ next: null, detail: null });
    expect(none.progress.goal).not.toHaveBeenCalled();
    expect(render({ next: null })).toContain('The next steps of an account are shown here once an account is connected.');
    // Another account: the step open and what was opened on its page are gone first.
    const state = { accountId: 'rsn:iron tester', goal: NEXT_GOALS.quest, shown: { now: 20 }, expanded: { weapon: true }, onTask: { vorkath: true }, travelOpen: { x: true } };
    const other = fakeApi({ goal: goalDetail(NEXT_GOALS.quest) });
    await next.load(other, state);
    expect(state).toEqual({ accountId: ACCOUNT });
    expect(other.progress.goal).not.toHaveBeenCalled();
    // A step the account no longer has: the list, and the state forgets it.
    const gone = { accountId: ACCOUNT, goal: NEXT_GOALS.quest };
    expect(await next.load(fakeApi({ goal: null }), gone)).toMatchObject({ detail: null, detailFailed: false });
    expect(gone.goal).toBeUndefined();
    // A page that throws: the list, with a line that says so.
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = { accountId: ACCOUNT, goal: NEXT_GOALS.quest };
    const data = await next.load(fakeApi({ goal: new Error('no page') }), failed);
    expect(data).toMatchObject({ detail: null, detailFailed: true });
    expect(render(data, failed)).toContain('<div class="note-box">This step could not be shown because of an error in GearScape. The rest of the page is not affected.</div>');
    expect(render(data, failed)).toContain('next-group');
    // The age of the sections is no reason to fail.
    expect(await next.load(fakeApi({ account: new Error('no account') }), {})).toMatchObject({ account: null });
    expect(error).toHaveBeenCalledTimes(2);
    // An id of another form is never asked for.
    const odd = fakeApi({ goal: goalDetail(NEXT_GOALS.quest) });
    await next.load(odd, { accountId: ACCOUNT, goal: 'quest:"x"' });
    expect(odd.progress.goal).not.toHaveBeenCalled();
    expect(isGoalId('slayer:current')).toBe(true);
    expect(isGoalId('slayer:other')).toBe(false);
  });

  it('next view: I have this calls setUnlock with a mark of the leaves on screen and the view\'s account, and nothing for another id', async () => {
    // On a page: the mark of a leaf.
    const page = nextSample('marked');
    const leaf = page.detail.goal.leaves.find((entry) => entry.mark !== null);
    const ctx = fakeContext(vi, { api: fakeApi(), data: page, state: { goal: NEXT_GOALS.marked } });
    await next.actions['progress-mark'](ctx, { mark: leaf.mark.id, have: 'yes' });
    await next.actions['progress-mark'](ctx, { mark: leaf.mark.id, have: 'undo' });
    expect(ctx.api.account.setUnlock.mock.calls).toEqual([[leaf.mark.id, true, ACCOUNT], [leaf.mark.id, null, ACCOUNT]]);
    expect(ctx.reload).toHaveBeenCalledTimes(2);
    // The focus stays on the mark, which is written anew with the other label.
    expect(ctx.focus.mock.calls[0]).toEqual([`[data-action="progress-mark"][data-mark="${leaf.mark.id}"]`]);

    // In the list: the control of a step of "State not known", while its fold is open.
    const list = nextSample('noExporter');
    // The first marks of the group stand past its first forty quests: shown with Show more.
    const SHOWN = { ...OPEN_UNKNOWN, shown: { unknown: 50 } };
    const milestone = groupOf(list.next, 'unknown').slice(0, 50).find((goal) => goal.control?.kind === 'mark');
    const listCtx = fakeContext(vi, { api: fakeApi(), data: list, state: SHOWN });
    await next.actions['progress-mark'](listCtx, { mark: milestone.control.id, have: 'yes' });
    expect(listCtx.api.account.setUnlock.mock.calls).toEqual([[milestone.control.id, true, ACCOUNT]]);
    // The step leaves the list: the focus goes to the fold, where the mark is not found again.
    const lost = fakeContext(vi, { api: fakeApi(), data: list, state: SHOWN });
    lost.focus.mockImplementation((selector) => selector === '[id="fold-goalGroup"]');
    await next.actions['progress-mark'](lost, { mark: milestone.control.id, have: 'yes' });
    expect(lost.focus.mock.calls.map(([selector]) => selector)).toEqual([`[data-action="progress-mark"][data-mark="${milestone.control.id}"]`, '[id="fold-goalGroup"]']);

    // Nothing for a mark that is not on screen: one of a page not open, one of the fold while it is
    // closed, one that is no mark at all, or a position of another form.
    const shut = fakeContext(vi, { api: fakeApi(), data: list, state: { shown: { unknown: 50 } } });
    for (const [given, dataset] of [
      [ctx, { mark: 'progress:milestone:piety', have: 'yes' }],
      [shut, { mark: milestone.control.id, have: 'yes' }],
      [ctx, { mark: 'travel:poh:portal', have: 'yes' }],
      [ctx, { mark: leaf.mark.id, have: 'maybe' }],
      [ctx, { mark: undefined, have: 'yes' }],
    ]) await next.actions['progress-mark'](given, dataset);
    expect(ctx.api.account.setUnlock).toHaveBeenCalledTimes(2);
    expect(shut.api.account.setUnlock).not.toHaveBeenCalled();
    // The mark of the advice a row of the list carries (the review of the built work, finding 6): on
    // screen with its row, and drawn there.
    const held = structuredClone(nextSample('marked'));
    const advice = { id: 'progress:manual:the-ability-to-defeat-a-test-monster', have: false };
    const first = groupOf(held.next, 'now')[0];
    first.advice = advice;
    const heldCtx = fakeContext(vi, { api: fakeApi(), data: { ...held, detail: null }, state: {} });
    expect(toString(next.render(heldCtx.data, heldCtx.state))).toContain(`data-action="progress-mark" data-mark="${advice.id}" data-have="yes">I have this</button>`);
    await next.actions['progress-mark'](heldCtx, { mark: advice.id, have: 'yes' });
    expect(heldCtx.api.account.setUnlock.mock.calls).toEqual([[advice.id, true, ACCOUNT]]);

    // Another account's steps: nothing either.
    const otherCtx = fakeContext(vi, { api: fakeApi(), data: { ...page, detail: { ...page.detail, accountId: 'rsn:iron tester' } }, state: { goal: NEXT_GOALS.marked } });
    await next.actions['progress-mark'](otherCtx, { mark: leaf.mark.id, have: 'undo' });
    expect(otherCtx.api.account.setUnlock).not.toHaveBeenCalled();
  });

  it('the state select of a quest in State not known calls setQuest for the view\'s account, and only for a quest whose select is on screen', async () => {
    const list = nextSample('noExporter');
    const cook = groupOf(list.next, 'unknown').slice(0, GROUP_SHOWN).find((goal) => goal.control?.kind === 'questState');
    const select = { dataset: { quest: cook.control.name } };
    const ctx = fakeContext(vi, { api: fakeApi(), data: list, state: OPEN_UNKNOWN });
    await next.inputs[QUEST_STATE_INPUT](ctx, 'FINISHED', select);
    await next.inputs[QUEST_STATE_INPUT](ctx, '', select);
    expect(ctx.api.account.setQuest.mock.calls).toEqual([[cook.control.name, 'FINISHED', ACCOUNT], [cook.control.name, null, ACCOUNT]]);
    expect(ctx.reload).toHaveBeenCalledTimes(2);
    expect(ctx.focus.mock.calls[0]).toEqual(['[id="fold-goalGroup"]']);
    // Not for a state of another form, a quest whose select is not on screen, nor while the fold is closed.
    await next.inputs[QUEST_STATE_INPUT](ctx, 'DONE', select);
    await next.inputs[QUEST_STATE_INPUT](ctx, 'FINISHED', { dataset: { quest: 'Dragon Slayer II' } });
    await next.inputs[QUEST_STATE_INPUT](ctx, 'FINISHED', null);
    const shut = fakeContext(vi, { api: fakeApi(), data: list, state: {} });
    await next.inputs[QUEST_STATE_INPUT](shut, 'FINISHED', select);
    expect(ctx.api.account.setQuest).toHaveBeenCalledTimes(2);
    expect(shut.api.account.setQuest).not.toHaveBeenCalled();
  });

  it('opens a step without a navigation and puts the focus on its page; the way back puts it on its title; Show more shows ten more', async () => {
    const list = nextSample('list');
    const [first] = groupOf(list.next, 'now');
    const ctx = fakeContext(vi, { data: list, state: { expanded: { weapon: true }, inventoryTab: 1, travelOpen: { x: true }, onTask: { vorkath: true } } });
    await next.actions['open-goal'](ctx, { goal: first.id });
    expect(ctx.state).toMatchObject({ goal: first.id, onTask: { vorkath: true } });
    for (const field of ['expanded', 'inventoryTab', 'travelOpen']) expect(ctx.state[field]).toBeUndefined();
    expect(ctx.navigate).not.toHaveBeenCalled();
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.focus.mock.calls).toEqual([['[id="goal-page"]']]);
    // Only a step whose title is on screen: not one of the closed fold, nor of another form.
    const unknown = groupOf(list.next, 'unknown')[0];
    for (const goal of [unknown.id, 'quest:no-such-quest', 'constructor', undefined]) await next.actions['open-goal'](ctx, { goal });
    expect(ctx.reload).toHaveBeenCalledTimes(1);

    const page = fakeContext(vi, { data: nextSample('quest'), state: { goal: NEXT_GOALS.quest, expanded: { weapon: true } } });
    await next.actions['close-goal'](page, {});
    expect(page.state.goal).toBeUndefined();
    expect(page.state.expanded).toBeUndefined();
    expect(page.focus.mock.calls).toEqual([[`[data-action="open-goal"][data-goal="${NEXT_GOALS.quest}"]`]]);
    // A skill's page opens the steps its level completes.
    const skill = nextSample('skill');
    const skillCtx = fakeContext(vi, { data: skill, state: { goal: NEXT_GOALS.skill } });
    await next.actions['open-goal'](skillCtx, { goal: skill.detail.panel.completes[0].id });
    expect(skillCtx.state.goal).toBe(skill.detail.panel.completes[0].id);

    const more = fakeContext(vi, { data: list, state: {} });
    await next.actions['next-more'](more, { group: 'now' });
    expect(more.state.shown).toEqual({ now: 20 });
    expect(more.focus.mock.calls).toEqual([['[id="next-goal-now-10"]']]);
    // Not for a group that shows all it holds, nor one that is none.
    for (const group of ['other', 'constructor', undefined]) await next.actions['next-more'](more, { group });
    const all = fakeContext(vi, { data: list, state: { shown: { now: 1000 } } });
    await next.actions['next-more'](all, { group: 'now' });
    expect(more.reload).toHaveBeenCalledTimes(1);
    expect(all.reload).not.toHaveBeenCalled();
  });

  it('the setup of a boss page and of the Slayer task: the controls of the Bosses view, for the step shown', async () => {
    const data = nextSample('zulrah');
    const state = { goal: NEXT_GOALS.zulrah };
    // Zulrah's tables list a task-only item: the on-task switch is drawn, and kept by the boss.
    expect(render(data, state)).toContain('data-action="setup-on-task"');
    const ctx = fakeContext(vi, { api: fakeApi(), data, state });
    next.actions['setup-on-task'](ctx, {});
    expect(ctx.state.onTask).toEqual({ zulrah: true });
    next.actions['setup-on-task'](ctx, {});
    expect(ctx.state.onTask).toEqual({});
    await next.actions['setup-variant'](ctx, { variant: 'v1' });
    expect(ctx.api.setup.choose.mock.calls).toEqual([['boss:zulrah', 'v1', ACCOUNT]]);
    await next.actions['setup-mode'](ctx, { mode: 'recommended' });
    expect(ctx.api.settings.set.mock.calls).toEqual([[{ setupMode: 'recommended' }]]);
    await next.actions['setup-mode'](ctx, { mode: 'other' });
    expect(ctx.api.settings.set).toHaveBeenCalledTimes(1);
    next.actions['setup-toggle'](ctx, { slot: 'weapon' });
    expect(ctx.state.expanded).toEqual({ weapon: true });
    next.actions['setup-inventory'](ctx, { index: '1' });
    expect(ctx.state.inventoryTab).toBe(1);
    await next.actions['setup-unusable'](ctx, { item: '4151' });
    expect(ctx.api.account.setManual.mock.calls).toEqual([[{ unusable: [4151] }, ACCOUNT]]);
    // The Slayer task's setup has no on-task switch: the account's own task decides.
    const slayer = nextSample('slayer');
    expect(render(slayer, { goal: NEXT_GOALS.slayer })).not.toContain('data-action="setup-on-task"');
    expect(render(slayer, { goal: NEXT_GOALS.slayer })).toContain(toString(setupPanel({ ...slayer.setup, taskSwitch: false }, { now: NOW, expanded: undefined, inventoryTab: undefined, details: false, folds: {} })));
    // A Wilderness boss: its switch of risk mode.
    expect(render(nextSample('vetion'), { goal: NEXT_GOALS.vetion })).toContain('id="setup-risk-switch"');
    expect(wildernessSetupViewFor('vetion').activity.id).toBe('boss:vetion');
    // Nothing for a page without a setup.
    const quest = fakeContext(vi, { api: fakeApi(), data: nextSample('quest'), state: { goal: NEXT_GOALS.quest } });
    await next.actions['setup-variant'](quest, { variant: 'v1' });
    next.actions['setup-on-task'](quest, {});
    expect(quest.api.setup.choose).not.toHaveBeenCalled();
    expect(quest.state.onTask).toBeUndefined();
  });

  it('next view: the page of a boss step draws the set tabs as the Bosses view does, and its setup-variant stores a tab by its id', async () => {
    // The set alternative plan, 5.6: the page of a boss step draws the one setup panel (goalPanel.js),
    // so its strip lists the tabs under "More setups", with the count on their base.
    const data = nextSample('bossSetTab');
    const TAB = 'set:void@Vorkath/Strategies#g0';
    const state = { goal: NEXT_GOALS.boss, shared: { folds: { setups: true } } };
    const markup = render(data, state);
    const panelState = { now: NOW, expanded: undefined, inventoryTab: undefined, details: false, folds: { setups: true }, onTask: false, bring: true };
    expect(markup).toContain(toString(setupPanel(data.setup, panelState)));
    expect(markup).toMatch(new RegExp(`data-variant="${TAB}" aria-pressed="true"><span class="setup-pick-label">Ranged · Void Knight</span>`));
    expect(markup).toContain('<span class="setup-pick-tabs">+2 setups</span>');
    expect(markup).toContain('<span class="setup-pick-word">full set · made by GearScape</span>');
    // Choosing the other tab stores its id through setup.choose, as the Bosses view does, and closes
    // the list.
    const ctx = fakeContext(vi, { api: fakeApi(), data, state });
    await next.actions['setup-variant'](ctx, { variant: 'set:crystal@Vorkath/Strategies#g0' });
    expect(ctx.api.setup.choose.mock.calls).toEqual([['boss:vorkath', 'set:crystal@Vorkath/Strategies#g0', ACCOUNT]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.state.shared.folds.setups).toBe(false);
  });

  it('set as my focus: a quest page carries its goal id, and the action sets a goal focus then reloads', async () => {
    const data = nextSample('quest');
    const page = render(data, { goal: NEXT_GOALS.quest });
    expect(page).toContain(`data-action="set-focus" data-goal="${NEXT_GOALS.quest}"`);
    expect(page).toContain('Set as my focus');
    const ctx = fakeContext(vi, { api: fakeApi(), data, state: { goal: NEXT_GOALS.quest } });
    await next.actions['set-focus'](ctx, { goal: NEXT_GOALS.quest });
    expect(ctx.api.account.setFocus.mock.calls).toEqual([[{ kind: 'goal', goalId: NEXT_GOALS.quest }, ACCOUNT]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    const done = render({ ...data, focus: { target: { kind: 'goal', goalId: NEXT_GOALS.quest } } }, { goal: NEXT_GOALS.quest });
    expect(done).not.toContain('data-action="set-focus"');
    expect(done).toContain('Your focus');
  });

  it('set as my focus: a boss page carries the boss KEY, never the learn:/farm: id', async () => {
    const data = nextSample('boss');
    const page = render(data, { goal: NEXT_GOALS.boss });
    expect(page).toContain('data-action="set-focus" data-boss-key="vorkath"');
    expect(page).not.toMatch(/data-action="set-focus"[^>]*data-goal=/);
    expect(page).not.toMatch(/data-goal="(learn|farm):/);
    const ctx = fakeContext(vi, { api: fakeApi(), data, state: { goal: NEXT_GOALS.boss } });
    await next.actions['set-focus'](ctx, { bossKey: 'vorkath' });
    expect(ctx.api.account.setFocus.mock.calls).toEqual([[{ kind: 'boss', key: 'vorkath' }, ACCOUNT]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('a boss of a page opens in the Bosses view, for the account of the steps, and no other boss does', async () => {
    const ctx = fakeContext(vi, { data: nextSample('quest'), state: { goal: NEXT_GOALS.quest } });
    await next.actions['goal-boss'](ctx, { boss: 'vardorvis' });
    expect(ctx.navigate.mock.calls).toEqual([['bosses', openBossPatch(ACCOUNT, 'vardorvis')]]);
    for (const boss of ['vorkath', '', undefined]) await next.actions['goal-boss'](ctx, { boss });
    expect(ctx.navigate).toHaveBeenCalledTimes(1);
    const boss = fakeContext(vi, { data: nextSample('boss'), state: { goal: NEXT_GOALS.boss } });
    await next.actions['goal-boss'](boss, { boss: 'vorkath' });
    expect(boss.navigate.mock.calls).toEqual([['bosses', openBossPatch(ACCOUNT, 'vorkath')]]);
    expect(render(nextSample('boss'), { goal: NEXT_GOALS.boss })).toContain('<button type="button" class="btn btn-sm" data-action="goal-boss" data-boss="vorkath">Open in Bosses</button>');
    // The Slayer task's page leads to the Slayer view.
    expect(render(nextSample('slayer'), { goal: NEXT_GOALS.slayer })).toContain('<button type="button" class="btn btn-sm" data-action="open-slayer">Open in Slayer</button>');
  });

  it('the skill of a step opens in the Skilling view, for the account of the steps, and no other skill does', async () => {
    const ctx = fakeContext(vi, { data: nextSample('skill'), state: { goal: NEXT_GOALS.skill } });
    await next.actions['goal-skill'](ctx, { skill: 'agility' });
    expect(ctx.navigate.mock.calls).toEqual([['skilling', openSkillPatch(ACCOUNT, 'agility')]]);
    for (const skill of ['mining', '', undefined]) await next.actions['goal-skill'](ctx, { skill });
    const quest = fakeContext(vi, { data: nextSample('quest'), state: { goal: NEXT_GOALS.quest } });
    await next.actions['goal-skill'](quest, { skill: undefined });
    expect(ctx.navigate).toHaveBeenCalledTimes(1);
    expect(quest.navigate).not.toHaveBeenCalled();
    expect(render(nextSample('skill'), { goal: NEXT_GOALS.skill })).toContain('data-action="goal-skill" data-skill="agility">Agility setup</button>');
  });

  it('gives the patches the Dashboard opens it with', () => {
    expect(nextGoalPatch(ACCOUNT, NEXT_GOALS.quest)).toEqual({ goal: NEXT_GOALS.quest, shown: undefined, expanded: undefined, inventoryTab: undefined, onTask: undefined, travelOpen: undefined, accountId: ACCOUNT });
    expect(nextListPatch(ACCOUNT)).toEqual({ expanded: undefined, inventoryTab: undefined, travelOpen: undefined, accountId: ACCOUNT, goal: undefined });
  });

  describe('smoke', () => {
    // The steps say in the log what they did not see.
    let logged;
    beforeEach(() => {
      logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    // A context as renderer/index.js hands it out: reload loads the view again and renders it, and
    // seen() looks at what was rendered last. pages(goalId): the GoalDetail of a step; setup and travel
    // answer the activity asked for.
    // A boss the samples hold no gear page of has no SetupView: the engines answer it without a result.
    const setupOf = (activity) => {
      try {
        return setupViewFor(activity.replace(/^boss:/, ''));
      } catch {
        return null;
      }
    };
    function live({ steps = nextStepsView({ trim: true }), pages = (goalId) => goalDetail(goalId), setup = setupOf, travel = (activity) => travelSample('boss', { id: activity }) } = {}) {
      const api = {
        ...fakeApi({ steps }),
        progress: { next: vi.fn(async () => steps), focus: vi.fn(async () => null), goal: vi.fn(async (goalId) => pages(goalId)) },
        setup: { get: vi.fn(async (activity) => setup(activity)), choose: vi.fn(async () => true) },
        travel: { get: vi.fn(async (activity) => travel(activity)) },
      };
      const on = { state: { now: NOW }, data: null };
      const markups = [];
      const reload = vi.fn(async () => {
        on.data = await next.load(api, on.state);
        markups.push(render(on.data, on.state));
      });
      const seen = vi.fn((selector) => seenIn(markups.at(-1), selector));
      const getContext = () => ({ api, state: on.state, data: on.data, navigate: vi.fn(), reload, patch: () => true, focus: () => true, seen });
      return { api, on, markups, reload, seen, getContext };
    }
    // The boss steps on screen, in the list's order: the first ten of each group.
    const bossSteps = (steps) => ['now', 'almost', 'later'].flatMap((group) => groupOf(steps, group).slice(0, GROUP_SHOWN)).filter((goal) => goal.type === 'bossLearn' || goal.type === 'bossFarm');

    it('next view: the smoke steps open the page of the first boss step with a setup, which draws its setup and Getting there, and go back to the list', async () => {
      expect(next.smoke).toBeTypeOf('function');
      expect(SMOKE_PAGE_SIGHTS).toEqual([['setup', '.setup-panel'], ['card of Getting there', '.travel-card']]);
      const run = live();
      await run.reload();
      const [first] = bossSteps(run.on.data.next);
      // The sample account's first boss to learn: Zulrah, whose gear page the samples hold.
      expect(first.id).toBe(NEXT_GOALS.zulrah);

      await next.smoke(run.getContext);

      expect(logged).not.toHaveBeenCalled();
      expect(run.api.progress.goal.mock.calls).toEqual([[NEXT_GOALS.zulrah]]);
      expect(run.api.setup.get.mock.calls).toEqual([['boss:zulrah', null, { onTask: false }]]);
      expect(run.api.travel.get.mock.calls).toEqual([['boss:zulrah']]);
      // The page was drawn with both, then the list again.
      const page = run.markups.find((markup) => markup.includes('id="goal-page"'));
      expect(seenIn(page, '.setup-panel') && seenIn(page, '.travel-card')).toBe(true);
      expect(run.on.state.goal).toBeUndefined();
      expect(run.markups.at(-1)).toContain('next-group');
    });

    it('next view: the smoke steps pass over a boss step without a setup, and say in one line what the page does not draw', async () => {
      // Zulrah without a gear table: the next boss step is opened in its place. A boss whose setup the
      // samples cannot build (no gear page among the fixtures) has none either, as the app would say.
      const withoutZulrah = (goalId) => {
        const detail = goalDetail(goalId);
        const activity = detail.panel?.activityId ?? null;
        const none = goalId === NEXT_GOALS.zulrah || (activity !== null && setupOf(activity) === null);
        return none ? { ...detail, panel: { ...detail.panel, row: { ...detail.panel.row, hasSetup: false } } } : detail;
      };
      const passed = live({ pages: withoutZulrah });
      await passed.reload();
      // The boss steps after Zulrah up to the first whose boss the samples hold a gear page of (the
      // bosses of unknown kill counts earn no bonus of the ladder's tier since the review of the built
      // work, finding 9, so the steps stand by score and title).
      const after = bossSteps(passed.on.data.next).slice(1);
      const upTo = after.slice(0, after.findIndex((goal) => withoutZulrah(goal.id).panel.row?.hasSetup === true) + 1).map((goal) => goal.id);
      expect(upTo.length).toBeGreaterThan(1);
      await next.smoke(passed.getContext);
      expect(passed.api.progress.goal.mock.calls).toEqual([NEXT_GOALS.zulrah, ...upTo].map((goalId) => [goalId]));
      expect(logged).not.toHaveBeenCalled();

      // A page without its setup and without Getting there: one line each.
      const bare = live({ setup: () => null, travel: () => null });
      await bare.reload();
      await next.smoke(bare.getContext);
      expect(logged.mock.calls).toEqual([
        ['The smoke steps of Next steps failed: the page of the step "Zulrah" shows no setup'],
        ['The smoke steps of Next steps failed: the page of the step "Zulrah" shows no card of Getting there'],
      ]);
      logged.mockClear();

      // No boss step with a setup is listed.
      const none = live({ pages: (goalId) => { const detail = goalDetail(goalId); return detail.panel.row ? { ...detail, panel: { ...detail.panel, row: { ...detail.panel.row, hasSetup: false } } } : detail; } });
      await none.reload();
      await next.smoke(none.getContext);
      expect(logged.mock.calls).toEqual([['The smoke steps of Next steps failed: no step of a boss with a setup is listed']]);
      expect(none.api.progress.goal).toHaveBeenCalledTimes(bossSteps(none.on.data.next).length);
      expect(none.on.state.goal).toBeUndefined();
      logged.mockClear();

      // Without an account nothing is done.
      const empty = live({ steps: null });
      await empty.reload();
      await next.smoke(empty.getContext);
      expect(logged).not.toHaveBeenCalled();
      expect(empty.api.progress.goal).not.toHaveBeenCalled();
    });
  });

  it('renders from its arguments alone, measures ages against state.now, and escapes what comes from the wiki', () => {
    const data = nextSample('missing');
    expect(render(data, { now: NOW + 2 * DAY })).not.toBe(render(data));
    const before = structuredClone(data);
    render(data, { goal: NEXT_GOALS.quest });
    expect(data).toEqual(before);

    const steps = nextStepsView();
    const [first] = groupOf(steps, 'now');
    steps.groups[0].goals[0] = { ...first, title: HOSTILE, id: 'quest:x' };
    const markup = render({ ...nextSample('list'), next: steps });
    expect(markup).not.toContain('<img');
    expect(count(markup, HOSTILE_ESCAPED)).toBe(1);
  });
});

describe('next view: the paywall', () => {
  const NUDGE = 'Unlock The boss helper';
  const detail = () => goalDetail(NEXT_GOALS.boss);

  it('a locked boss step shows the nudge in place of the setup and the route, and keeps the rest', async () => {
    const api = fakeApi({ goal: detail(), setup: { locked: true }, travel: { locked: true } });
    const state = { goal: NEXT_GOALS.boss, accountId: ACCOUNT };
    const data = await next.load(api, state);
    expect(data).toMatchObject({ locked: true, setup: null, travel: null, setupFailed: false, travelFailed: false });
    const markup = render(data, state);
    expect(markup).toContain(NUDGE);
    expect(markup).toContain('goal-page-head');
    expect(markup).not.toContain('setup-panel');
    expect(markup).not.toContain('travel-card');
  });

  it('an unlocked or taste boss step shows its setup and no nudge', async () => {
    const api = fakeApi({ goal: detail(), setup: setupView('bank'), travel: travelSample('boss') });
    const state = { goal: NEXT_GOALS.boss, accountId: ACCOUNT };
    const data = await next.load(api, state);
    expect(data.locked).toBeUndefined();
    const markup = render(data, state);
    expect(markup).toContain('<div class="setup-panel');
    expect(markup).not.toContain(NUDGE);
  });
});

describe('next view: goal row finish', () => {
  it('puts a status dot of its kind before each title and keeps the kind label and the open action', () => {
    const markup = render({ next: nextStepsView(), account: accountAnswer(), detail: null, detailFailed: false });
    const rows = markup.split('<div class="goal-row">').slice(1);

    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row).toMatch(/^<div class="goal-head"><span class="goal-status goal-status-[A-Za-z]+" aria-hidden="true"><\/span><button type="button" class="goal-name"/);
      expect(row).toContain('data-action="open-goal"');
      expect(row).toContain('<span class="goal-type">');
    }
  });
});

// The focus plan (Focus V1, task 11): the one boss or goal the player chose, at the top of the list.
// A full FocusPlan rides in on api.progress.focus() as data.focus. Its control-bearing steps and its
// goal steps must reach the on-screen sets so their controls and links are honoured; its steps are
// drawn by focusRow (never goalRow), which shows each step's reason and the right action for its kind.
describe('next view: the focus section', () => {
  const GOAL_ID = 'quest:a-focus-only-quest';
  const MARK_ID = 'progress:manual:reach-30-chompy-or-jubbly-bird-kills';
  const QUEST_NAME = 'A Focus Quest';
  const goalStep = { id: GOAL_ID, kind: 'goal', goalId: GOAL_ID, reason: reason('REQ_MISSING', { text: 'A focus-only quest' }) };
  const markStep = { id: 'diary:focus-tier', kind: 'mark', goalId: 'diary:focus-tier', reason: reason('REQ_UNKNOWN', { text: 'Chompy or Jubbly bird kills' }), control: { kind: 'mark', id: MARK_ID, have: false } };
  const questStep = { id: GOAL_ID, kind: 'questState', goalId: GOAL_ID, reason: reason('REQ_UNKNOWN', { text: QUEST_NAME }), control: { kind: 'questState', name: QUEST_NAME } };

  // A FocusPlan as api.progress.focus() answers it: a goal being worked on, needing one unknown mark
  // answered, with the Premium note for its optional line.
  const focusPlan = (overrides = {}) => ({
    target: { kind: 'goal', goalId: GOAL_ID },
    title: 'A focus-only quest',
    state: 'needs-input',
    freshness: { bank: null, equipment: null, inventory: null },
    doNext: [goalStep],
    needsInput: [markStep],
    optional: { premium: false, note: reason('FOCUS_OPTIONAL_PREMIUM') },
    ...overrides,
  });
  // The list of the sample account, with a focus riding along.
  const withFocus = (focus) => ({ ...nextSample('list'), focus });
  const focusCardOf = (data, state = {}) => cardOf(render(data, state), 'next-focus');

  it('shows the section and exposes its control/goal steps to the on-screen sets, not to listedGoals', () => {
    const data = withFocus(focusPlan());
    const markup = render(data);
    expect(markup).toContain('id="next-focus"');
    // Drawn by focusRow: the step's reason sentence is in the HTML (goalRow reads no reason and would drop it).
    expect(markup).toContain(sentence(goalStep.reason));
    expect(markup).toContain(sentence(markStep.reason));
    // The mark control is reachable, so progress-mark is honoured, and drawn on screen.
    expect(marksOnScreen(data, {}).has(MARK_ID)).toBe(true);
    expect(markup).toContain(`data-action="progress-mark" data-mark="${MARK_ID}" data-have="yes"`);
    // The goal step opens from the focus section (goalsOnScreen), but listedGoals stays focus-free.
    expect(goalsOnScreen(data, {}).has(GOAL_ID)).toBe(true);
    expect(listedGoals(data.next, {}).map((goal) => goal.id)).not.toContain(GOAL_ID);
    // A quest-state step's select is reachable too, and drawn.
    const quests = withFocus(focusPlan({ needsInput: [questStep] }));
    expect(questsOnScreen(quests, {}).has(QUEST_NAME)).toBe(true);
    expect(render(quests)).toContain(`data-input="${QUEST_STATE_INPUT}" data-quest="${QUEST_NAME}"`);
  });

  it('draws a boss step as focus-boss and a skill step as focus-skill, never the no-op goal-boss/goal-skill', () => {
    const section = focusCardOf(withFocus(focusPlan({
      target: { kind: 'boss', key: 'vorkath' }, title: 'Vorkath', state: 'active', needsInput: [], optional: null,
      doNext: [
        { id: 'boss:vorkath', kind: 'boss', bossKey: 'vorkath', reason: reason('FOCUS_REVIEW_SETUP') },
        { id: 'skill:agility', kind: 'skill', skill: 'agility', reason: reason('FOCUS_SETUP_COVERAGE', { filled: 2, listed: 5 }) },
      ],
    })));
    expect(section).toContain('data-action="focus-boss" data-boss-key="vorkath"');
    expect(section).toContain('data-action="focus-skill" data-skill="agility"');
    expect(section).not.toContain('goal-boss');
    expect(section).not.toContain('goal-skill');
    expect(section).toContain(sentence(reason('FOCUS_REVIEW_SETUP')));
  });

  it('gives the section and its rows ids that are disjoint from the step rows and groups of the list', () => {
    const section = focusCardOf(withFocus(focusPlan()));
    expect(section).toContain('id="next-focus"');
    expect(section).toContain('id="focus-doNext-0"');
    expect(section).toContain('id="focus-needsInput-0"');
    expect(section).not.toContain('id="next-goal-');
    expect(section).not.toContain('id="next-group-');
  });

  it('a prepared focus says its state, offers a new focus and a way to the setup, with no step rows', () => {
    const section = focusCardOf(withFocus(focusPlan({
      target: { kind: 'boss', key: 'vorkath' }, title: 'Vorkath', state: 'prepared', doNext: [], needsInput: [], optional: null,
    })));
    expect(section).toContain(sentence(reason('FOCUS_PREPARED')));
    expect(section).toContain('data-action="clear-focus"');
    expect(section).toContain('Choose a new focus');
    expect(section).toContain('data-action="focus-boss" data-boss-key="vorkath"');
    expect(section).toContain('Open setup');
    expect(section).not.toContain('focus-doNext');
    expect(section).not.toContain('focus-needsInput');
  });

  it('a completed or gone focus says its state and offers a new focus', () => {
    const done = focusCardOf(withFocus(focusPlan({ state: 'completed', doNext: [], needsInput: [], optional: null })));
    expect(done).toContain(sentence(reason('FOCUS_COMPLETED')));
    expect(done).toContain('data-action="clear-focus"');
    const gone = focusCardOf(withFocus(focusPlan({ title: '', state: 'gone', doNext: [], needsInput: [], optional: null })));
    expect(gone).toContain(sentence(reason('FOCUS_GONE')));
    expect(gone).toContain('data-action="clear-focus"');
  });

  it('a ready goal focus says its state, offers an open-goal button and a new focus, and puts the goal on screen', () => {
    const data = withFocus(focusPlan({ state: 'ready', doNext: [], needsInput: [], optional: null }));
    const section = focusCardOf(data);
    expect(section).toContain(sentence(reason('FOCUS_READY')));
    expect(section).toContain(`data-action="open-goal" data-goal="${GOAL_ID}"`);
    expect(section).toContain('data-action="clear-focus"');
    expect(section).not.toContain('focus-doNext');
    expect(section).not.toContain('focus-needsInput');
    // The Open button no-ops unless the target goal is in the on-screen set.
    expect(goalsOnScreen(data, {}).has(GOAL_ID)).toBe(true);
  });

  it('resolves the optional upgrade line: a Premium note, a quiet empty line, or up to three entries', () => {
    expect(focusCardOf(withFocus(focusPlan({ optional: { premium: false, note: reason('FOCUS_OPTIONAL_PREMIUM') } }))))
      .toContain(sentence(reason('FOCUS_OPTIONAL_PREMIUM')));
    expect(focusCardOf(withFocus(focusPlan({ optional: { premium: true, entries: [] } })))).toContain('No upgrade suggestions for this focus right now.');
    const entries = [
      { name: 'Twisted bow', price: 1_200_000_000 },
      { name: 'Scythe of Vitur', price: 800_000_000 },
      { name: 'Avernic defender', price: 90_000_000 },
      { name: 'Dragon claws', price: 70_000_000 },
    ];
    const list = focusCardOf(withFocus(focusPlan({ optional: { premium: true, entries } })));
    for (const entry of entries.slice(0, 3)) expect(list).toContain(entry.name);
    expect(list).not.toContain('Dragon claws');
  });

  it('shows the chip of the oldest critical data when it is old', () => {
    const old = focusPlan({ freshness: { bank: { source: 'exporter', at: NOW - 3 * DAY }, equipment: null, inventory: null } });
    expect(focusCardOf(withFocus(old))).toContain('<span class="chip-label">Bank</span>');
  });

  it('shows the cold-start invitation instead of a plan when the account has no focus (null or undefined)', () => {
    for (const data of [withFocus(null), nextSample('list')]) {
      const markup = render(data);
      expect(markup).not.toContain('id="next-focus"');
      expect(markup).toContain('Pick something to work toward');
      expect(markup).toContain('data-action="nav" data-view="bosses"');
    }
    expect(nextSample('list').focus).toBeUndefined();
    expect(render(withFocus(focusPlan()))).not.toContain('Pick something to work toward');
  });

  it('a focus mark step\'s "I have this" stores the mark for the view\'s account', async () => {
    const ctx = fakeContext(vi, { api: fakeApi(), data: withFocus(focusPlan()), state: {} });
    await next.actions['progress-mark'](ctx, { mark: MARK_ID, have: 'yes' });
    expect(ctx.api.account.setUnlock.mock.calls).toEqual([[MARK_ID, true, ACCOUNT]]);
  });

  it('clear-focus clears the stored focus of the view\'s account, then reloads', async () => {
    const ctx = fakeContext(vi, { api: fakeApi(), data: withFocus(focusPlan({ state: 'prepared', doNext: [], needsInput: [], optional: null })), state: {} });
    await next.actions['clear-focus'](ctx, {});
    expect(ctx.api.account.setFocus.mock.calls).toEqual([[null, ACCOUNT]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    // Without an account nothing is sent.
    const none = fakeContext(vi, { api: fakeApi(), data: { next: null, focus: focusPlan() }, state: {} });
    await next.actions['clear-focus'](none, {});
    expect(none.api.account.setFocus).not.toHaveBeenCalled();
  });

  it('focus-boss and focus-skill open the boss and skill pages for the view\'s account', async () => {
    const data = withFocus(focusPlan({ target: { kind: 'boss', key: 'vorkath' } }));
    const boss = fakeContext(vi, { api: fakeApi(), data, state: {} });
    await next.actions['focus-boss'](boss, { bossKey: 'vorkath' });
    expect(boss.navigate.mock.calls).toEqual([['bosses', openBossPatch(ACCOUNT, 'vorkath')]]);
    const skill = fakeContext(vi, { api: fakeApi(), data, state: {} });
    await next.actions['focus-skill'](skill, { skill: 'agility' });
    expect(skill.navigate.mock.calls).toEqual([['skilling', openSkillPatch(ACCOUNT, 'agility')]]);
    // Nothing for an empty key, nor without an account.
    const bad = fakeContext(vi, { api: fakeApi(), data, state: {} });
    for (const dataset of [{ bossKey: '' }, { bossKey: undefined }]) await next.actions['focus-boss'](bad, dataset);
    for (const dataset of [{ skill: '' }, { skill: undefined }]) await next.actions['focus-skill'](bad, dataset);
    const noAccount = fakeContext(vi, { api: fakeApi(), data: { next: null, focus: data.focus }, state: {} });
    await next.actions['focus-boss'](noAccount, { bossKey: 'vorkath' });
    expect(bad.navigate).not.toHaveBeenCalled();
    expect(noAccount.navigate).not.toHaveBeenCalled();
  });
});
