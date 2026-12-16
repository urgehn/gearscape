// Quests & Diaries (the stage 3b part 1 plan, D22; 5.10): one view with three tabs, Quests,
// Achievement Diaries and Combat Achievements. Each tab loads its own call and keeps its own state while
// another is shown; a quest's or a tier's page is the page of a step of Next steps; the marks, a
// quest's state and the way to a boss's setup work on what is on screen, for the account of the tab.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { areaKey } from '../../../src/renderer/components/diaryList.js';
import { caGroupKeys } from '../../../src/renderer/components/caList.js';
import { goalPanel } from '../../../src/renderer/components/goalPanel.js';
import { GOAL_TYPE_LABELS, QUEST_STATE_INPUT } from '../../../src/renderer/components/goalRow.js';
import { pageTitle } from '../../../src/renderer/frame.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { openBossPatch } from '../../../src/renderer/views/bosses.js';
import quests, { QUESTS_TABS, SMOKE_TAB_SIGHTS } from '../../../src/renderer/views/quests.js';
import { PROVENANCE_LABELS, reasonSentence } from '../../../src/shared/setup/reasons.js';
import {
  DAY,
  HAND_MARKS,
  NOW,
  accountAnswer,
  QUESTS_KINDS,
  QUEST_PAGES,
  combatTabView,
  diariesTabView,
  fakeContext,
  goalDetail,
  questsSample,
  questsTabView,
  seenIn,
} from './samples.js';

// The id of the sample account, which every sample is built for.
const ACCOUNT = '-1234567890123456789';
const render = (data, state = {}) => toString(quests.render(data, { now: NOW, ...state }));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const TAB_IDS = ['quests', 'diaries', 'combat'];

// window.gearscape as far as the view uses it. Each call answers what it is given, or throws it when
// it is an Error.
function fakeApi({ questsView = questsTabView(), diariesView = diariesTabView(), combatView = combatTabView(), goal = null, account = accountAnswer() } = {}) {
  const answer = (value) => vi.fn(async () => {
    if (value instanceof Error) throw value;
    return value;
  });
  return {
    progress: { quests: answer(questsView), diaries: answer(diariesView), combat: answer(combatView), goal: answer(goal), next: vi.fn() },
    account: { get: answer(account), setUnlock: vi.fn(async () => ({})), setQuest: vi.fn(async () => ({})), setFocus: vi.fn(async () => null) },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('quests view', () => {
  it('is the view the contract describes', () => {
    expect(quests.id).toBe('quests');
    expect(quests.title).toBe('Quests & Diaries');
    expect(quests.reloadOn).toEqual(['data-status']);
    expect(QUESTS_TABS).toEqual([['quests', 'Quests'], ['diaries', 'Achievement Diaries'], ['combat', 'Combat Achievements']]);
    expect(Object.keys(quests.actions)).toEqual(['quests-tab', 'quests-order', 'quests-filter', 'quests-open', 'quests-close', 'ca-more', 'ca-setup', 'goal-boss', 'set-focus', 'progress-mark']);
    expect(Object.keys(quests.inputs)).toEqual([QUEST_STATE_INPUT]);
    // Its entry of the navigation leads to the lists of its tabs, each tab as it was left.
    expect(quests.home()).toEqual({ quest: undefined, tier: undefined });
  });

  it('quests view: renders every sample of each tab; each tab draws its own body and keeps the others\' state; changing tab, a fold or a state never marks the view, and the focus stays on the tab', async () => {
    for (const kind of QUESTS_KINDS) expect(() => render(questsSample(kind)), kind).not.toThrow();
    // The tabs: a track of positions with ids, the one shown pressed, above the body of its tab.
    for (const tab of TAB_IDS) {
      const kind = { quests: 'quests', diaries: 'diaries', combat: 'combat' }[tab];
      const markup = render(questsSample(kind), { tab });
      expect(markup).toMatch(/^<div class="stack"><div class="section-header"><div class="section-title">Quests<\/div><div class="section-desc">[^<]+<\/div><\/div><div class="progress-tabs" role="group" aria-label="Part of Quests &amp; Diaries">/);
      for (const [id, label] of QUESTS_TABS) {
        expect(markup).toContain(`<button type="button" class="setup-seg" id="quests-tab-${id}" data-action="quests-tab" data-tab="${id}" aria-pressed="${id === tab ? 'true' : 'false'}">${escapeHtml(label)}</button>`);
      }
    }
    // Each body is its own component's: the quests, the areas, the tiers of the Combat Achievements.
    expect(render(questsSample('quests'))).toContain('class="card quest-list"');
    expect(render(questsSample('diaries'), { tab: 'diaries' })).toContain('class="card diary-areas"');
    expect(render(questsSample('combat'), { tab: 'combat' })).toContain('class="card ca-points"');
    // The tab the data was loaded for is drawn, whatever the state says meanwhile.
    expect(render(questsSample('combat'), { tab: 'quests' })).toContain('aria-pressed="true">Combat Achievements</button>');

    // load asks the call of the tab shown, and nothing else.
    for (const tab of TAB_IDS) {
      const api = fakeApi();
      const data = await quests.load(api, { tab });
      expect(data.tab).toBe(tab);
      for (const other of TAB_IDS) expect(api.progress[other].mock.calls.length, `${tab} ${other}`).toBe(other === tab ? 1 : 0);
      expect(api.progress.goal).not.toHaveBeenCalled();
    }
    // No tab given: the first.
    expect((await quests.load(fakeApi(), {})).tab).toBe('quests');

    // Changing tab: the state of the others is kept, the view is shown again without a navigation,
    // and the focus stays on the tab.
    const state = { tab: 'quests', order: 'name', filter: 'all', quest: QUEST_PAGES.quest, tier: QUEST_PAGES.tier, caShown: 20, shared: { folds: { diaryArea: { morytania: true } } } };
    const ctx = fakeContext(vi, { api: fakeApi(), data: questsSample('quests'), state });
    await quests.actions['quests-tab'](ctx, { tab: 'diaries' });
    expect(ctx.state).toMatchObject({ tab: 'diaries', order: 'name', filter: 'all', quest: QUEST_PAGES.quest, tier: QUEST_PAGES.tier, caShown: 20, shared: { folds: { diaryArea: { morytania: true } } } });
    expect(ctx.navigate).not.toHaveBeenCalled();
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.focus.mock.calls).toEqual([['[id="quests-tab-diaries"]']]);
    // What the reload brought: the tab of the diaries. A tab of another form, or the tab shown,
    // changes nothing.
    ctx.data = questsSample('diaries');
    for (const tab of ['other', 'constructor', undefined, 'diaries']) await quests.actions['quests-tab'](ctx, { tab });
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    // Back on the Quests tab, its order, filter and page are as they were.
    await quests.actions['quests-tab'](ctx, { tab: 'quests' });
    expect(ctx.state).toMatchObject({ tab: 'quests', order: 'name', filter: 'all', quest: QUEST_PAGES.quest });

    // The order and the filter: kept in the state, shown again without a navigation.
    const list = fakeContext(vi, { api: fakeApi(), data: questsSample('quests'), state: {} });
    await quests.actions['quests-order'](list, { order: 'name' });
    await quests.actions['quests-filter'](list, { filter: 'all' });
    for (const [action, dataset] of [['quests-order', { order: 'x' }], ['quests-filter', { filter: 'constructor' }]]) await quests.actions[action](list, dataset);
    expect(list.state).toMatchObject({ order: 'name', filter: 'all' });
    expect(list.reload).toHaveBeenCalledTimes(2);
    expect(list.navigate).not.toHaveBeenCalled();

    // A state set by hand and a mark: no navigation either (the tests below).
    const setter = fakeContext(vi, { api: fakeApi(), data: questsSample('questsNoExporter'), state: {} });
    const [first] = questsTabView({ form: 'noExporter' }).rows;
    await quests.inputs[QUEST_STATE_INPUT](setter, 'FINISHED', { id: 'quest-state-0', dataset: { quest: first.name } });
    expect(setter.navigate).not.toHaveBeenCalled();
    expect(setter.reload).toHaveBeenCalledTimes(1);
  });

  it('quests view: a quest\'s page shows its item lines and its requirements with their marks', async () => {
    const data = questsSample('questPage');
    const detail = goalDetail(QUEST_PAGES.quest);
    const state = { now: NOW, quest: QUEST_PAGES.quest };
    const markup = render(data, state);
    // The page of Next steps: its head, its summary in full, and "What do I need" of the component.
    expect(markup).toContain(`<div class="goal-page-head" id="goal-page" tabindex="-1"><h2 class="goal-title">${escapeHtml(detail.goal.title)}</h2><span class="goal-type">${GOAL_TYPE_LABELS.quest}</span>`);
    expect(markup).toContain('<section class="card goal-summary">');
    expect(markup).toContain(toString(goalPanel(detail, { missing: [] }, { now: NOW, folds: {} }, [detail.goal.line, ...detail.goal.extra, detail.goal.why, detail.goal.leads, detail.goal.rewards].filter(Boolean))));
    // Its items, each line with what was found of it, and its requirements with their marks.
    expect(detail.panel.items.length).toBeGreaterThan(0);
    for (const item of detail.panel.items) for (const link of item.links) expect(markup).toContain(sentence(link.reason));
    for (const leaf of detail.panel.requirements) expect(markup).toContain(sentence(leaf.reason));
    // The list of quests is not drawn under it; the tabs still are.
    expect(markup).not.toContain('class="card quest-list"');
    expect(markup).toContain('id="quests-tab-quests"');
    // The crumb names it, with the way back to the list.
    expect(quests.crumb(data, state)).toEqual({ label: detail.goal.title, back: 'quests-close' });
    expect(toString(pageTitle(quests, quests.crumb(data, state)))).toContain('data-action="quests-close" aria-label="Back to Quests &amp; Diaries">Quests &amp; Diaries</button>');
    // Without the state naming it, or on another tab, the list; for another quest, the list as well.
    expect(render(data)).toContain('class="card quest-list"');
    expect(quests.crumb(data, { now: NOW })).toBeNull();
    expect(render(data, { quest: 'quest:no-such-quest' })).toContain('class="card quest-list"');

    // load: the tab's call, then the page of the quest open.
    const api = fakeApi({ goal: detail });
    const loaded = await quests.load(api, { quest: QUEST_PAGES.quest, accountId: ACCOUNT });
    expect(api.progress.goal.mock.calls).toEqual([[QUEST_PAGES.quest]]);
    expect(loaded).toMatchObject({ tab: 'quests', view: questsTabView(), detail, detailFailed: false });
    // A quest's enemy with a boss of the list opens it in the Bosses view, for the tab's account.
    const enemy = detail.panel.enemies.find((entry) => entry.bossKey !== null);
    const ctx = fakeContext(vi, { data, state: { quest: QUEST_PAGES.quest } });
    await quests.actions['goal-boss'](ctx, { boss: enemy.bossKey });
    await quests.actions['goal-boss'](ctx, { boss: 'vorkath' });
    expect(ctx.navigate.mock.calls).toEqual([['bosses', openBossPatch(ACCOUNT, enemy.bossKey)]]);

    // A quest set by hand: its page has the select, set to the state set.
    const hand = render(questsSample('handPage'), { quest: QUEST_PAGES.hand });
    const summary = hand.slice(hand.indexOf('<section class="card goal-summary">'));
    expect(summary.slice(0, summary.indexOf('</section>'))).toContain(`<select class="input-full input-inline goal-state" id="goal-control" data-input="${QUEST_STATE_INPUT}" data-quest="${escapeHtml("Cook's Assistant")}"`);
    expect(summary.slice(0, summary.indexOf('</section>'))).toContain('<option value="FINISHED" selected>Finished</option>');
    // A quest the sync names has none.
    const start = markup.indexOf('<section class="card goal-summary">');
    expect(data.view.rows.find((row) => row.goalId === QUEST_PAGES.quest).settable).toBe(false);
    expect(markup.slice(start, markup.indexOf('</section>', start))).not.toContain('<select');
  });

  it('opens a quest or a tier without a navigation and puts the focus on its page; the way back puts it on what opened it; a page that is gone or failed leaves the list', async () => {
    const list = questsSample('quests');
    const open = list.view.rows.find((row) => row.state !== 'FINISHED');
    const ctx = fakeContext(vi, { data: list, state: {} });
    await quests.actions['quests-open'](ctx, { goal: open.goalId });
    expect(ctx.state.quest).toBe(open.goalId);
    expect(ctx.navigate).not.toHaveBeenCalled();
    expect(ctx.focus.mock.calls).toEqual([['[id="goal-page"]']]);
    // Only a quest whose title is on screen: not a finished one while the filter hides it, nor an id
    // of another form or tab.
    const done = list.view.rows.find((row) => row.state === 'FINISHED');
    for (const goal of [done.goalId, 'quest:no-such-quest', QUEST_PAGES.tier, 'constructor', undefined]) await quests.actions['quests-open'](ctx, { goal });
    expect(ctx.reload).toHaveBeenCalledTimes(1);

    // A tier's "What do I need" on the Diaries tab, with its area open, and a closest tier.
    const diaries = questsSample('diaries');
    const tierCtx = fakeContext(vi, { data: diaries, state: { tab: 'diaries', shared: { folds: { diaryArea: { morytania: true } } } } });
    await quests.actions['quests-open'](tierCtx, { goal: 'diary:morytania:elite' });
    expect(tierCtx.state.tier).toBe('diary:morytania:elite');
    expect(tierCtx.state.quest).toBeUndefined();
    const closest = fakeContext(vi, { data: diaries, state: { tab: 'diaries' } });
    await quests.actions['quests-open'](closest, { goal: diaries.view.closest[0].goalId });
    await quests.actions['quests-open'](closest, { goal: 'diary:morytania:elite' });
    expect(closest.state.tier).toBe(diaries.view.closest[0].goalId);
    expect(closest.reload).toHaveBeenCalledTimes(1);

    // The way back: the list, the focus on what opened the page.
    const page = fakeContext(vi, { data: questsSample('questPage'), state: { quest: QUEST_PAGES.quest } });
    await quests.actions['quests-close'](page, {});
    expect(page.state.quest).toBeUndefined();
    expect(page.focus.mock.calls).toEqual([[`[data-action="quests-open"][data-goal="${QUEST_PAGES.quest}"]`]]);
    const tierPage = fakeContext(vi, { data: questsSample('tierPage'), state: { tab: 'diaries', tier: QUEST_PAGES.tier } });
    await quests.actions['quests-close'](tierPage, {});
    expect(tierPage.state.tier).toBeUndefined();

    // A page the account no longer has: the list, and the state forgets it.
    const gone = { accountId: ACCOUNT, quest: QUEST_PAGES.quest };
    expect(await quests.load(fakeApi({ goal: null }), gone)).toMatchObject({ detail: null, detailFailed: false });
    expect(gone.quest).toBeUndefined();
    // One that throws: the list, with a line that says so.
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = { accountId: ACCOUNT, quest: QUEST_PAGES.quest };
    const data = await quests.load(fakeApi({ goal: new Error('no page') }), failed);
    expect(data).toMatchObject({ detail: null, detailFailed: true });
    expect(render(data, failed)).toContain('<div class="note-box">This page could not be shown because of an error in GearScape. The rest of the view is not affected.</div>');
    expect(render(data, failed)).toContain('class="card quest-list"');
    expect(error).toHaveBeenCalledTimes(1);
    // An id of another form is never asked for, and the Combat Achievements tab opens no page.
    const odd = fakeApi({ goal: goalDetail(QUEST_PAGES.quest) });
    await quests.load(odd, { accountId: ACCOUNT, quest: 'quest:"x"' });
    await quests.load(odd, { accountId: ACCOUNT, tab: 'combat', quest: QUEST_PAGES.quest, tier: QUEST_PAGES.tier });
    await quests.load(odd, { accountId: ACCOUNT, tab: 'diaries', tier: QUEST_PAGES.quest });
    expect(odd.progress.goal).not.toHaveBeenCalled();
  });

  it('ties its state to the account, and points to getting connected without one', async () => {
    const none = fakeApi({ questsView: null });
    expect(await quests.load(none, { quest: QUEST_PAGES.quest })).toMatchObject({ tab: 'quests', view: null, detail: null });
    expect(none.progress.goal).not.toHaveBeenCalled();
    expect(render({ tab: 'quests', view: null, detail: null, detailFailed: false })).toContain('The quests, diaries and Combat Achievements of an account are shown here once an account is connected.');
    // Another account: the quest and the tier open and the open tasks shown are gone first; the tab,
    // the order and the filter are the user's way of reading, and stay.
    const state = { accountId: 'rsn:iron tester', tab: 'quests', quest: QUEST_PAGES.quest, tier: QUEST_PAGES.tier, caShown: 30, order: 'name', filter: 'all' };
    const other = fakeApi({ goal: goalDetail(QUEST_PAGES.quest) });
    await quests.load(other, state);
    expect(state).toEqual({ accountId: ACCOUNT, tab: 'quests', order: 'name', filter: 'all' });
    expect(other.progress.goal).not.toHaveBeenCalled();
  });

  it('says which sections a tab is judged by are older than a day, from the account as it is', async () => {
    // The sample's quests were synced two days ago, its Combat Achievements three; its bank is not old.
    const stale = render(questsSample('questsMissing'));
    expect(stale).toContain('<span class="chip-label">Quests</span>');
    expect(stale).toContain('<span class="chip-age">2 d ago</span>');
    expect(stale).not.toContain('<span class="chip-label">Bank</span>');
    expect(stale).not.toContain('<span class="chip-label">Combat Achievements</span>');
    expect(render(questsSample('combatHand'), { tab: 'combat' })).toContain('<span class="chip-label">Combat Achievements</span>');
    // The age is measured against state.now.
    expect(render(questsSample('questsMissing'), { now: NOW + 2 * DAY })).toContain('<span class="chip-age">4 d ago</span>');
    expect(render(questsSample('quests'))).not.toContain('chip-row');
    // An answer for another account says nothing of these sections.
    const data = questsSample('questsMissing');
    expect(render({ ...data, account: accountAnswer({ ...data.account.account, id: 'rsn:iron tester' }) })).not.toContain('chip-row');
    // load asks for it beside the tab's call; one that throws is no reason to fail.
    const api = fakeApi();
    expect(await quests.load(api, {})).toMatchObject({ account: accountAnswer() });
    expect(api.account.get).toHaveBeenCalledTimes(1);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await quests.load(fakeApi({ account: new Error('no account') }), {})).toMatchObject({ account: null, view: questsTabView() });
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('a quest\'s state select calls setQuest for the tab\'s account, and only for a quest whose select is on screen', async () => {
    const data = questsSample('questsNoExporter');
    const [first] = data.view.rows;
    const select = { id: 'quest-state-0', dataset: { quest: first.name } };
    const ctx = fakeContext(vi, { api: fakeApi(), data, state: {} });
    await quests.inputs[QUEST_STATE_INPUT](ctx, 'FINISHED', select);
    await quests.inputs[QUEST_STATE_INPUT](ctx, '', select);
    expect(ctx.api.account.setQuest.mock.calls).toEqual([[first.name, 'FINISHED', ACCOUNT], [first.name, null, ACCOUNT]]);
    expect(ctx.reload).toHaveBeenCalledTimes(2);
    // The focus stays on the select of that place, or goes to the tab where the place is gone.
    expect(ctx.focus.mock.calls[0]).toEqual(['[id="quest-state-0"]']);
    // Not for a state of another form, a quest without its select on screen (Recipe for Disaster, a
    // quest the sync names), nor without a select.
    await quests.inputs[QUEST_STATE_INPUT](ctx, 'DONE', select);
    await quests.inputs[QUEST_STATE_INPUT](ctx, 'FINISHED', { dataset: { quest: 'Recipe for Disaster' } });
    await quests.inputs[QUEST_STATE_INPUT](ctx, 'FINISHED', null);
    const synced = fakeContext(vi, { api: fakeApi(), data: questsSample('quests'), state: { filter: 'all' } });
    await quests.inputs[QUEST_STATE_INPUT](synced, 'NOT_STARTED', { dataset: { quest: 'Dragon Slayer II' } });
    expect(ctx.api.account.setQuest).toHaveBeenCalledTimes(2);
    expect(synced.api.account.setQuest).not.toHaveBeenCalled();
    // On a quest's page: the select of the page.
    const page = fakeContext(vi, { api: fakeApi(), data: questsSample('handPage'), state: { quest: QUEST_PAGES.hand } });
    await quests.inputs[QUEST_STATE_INPUT](page, 'IN_PROGRESS', { id: 'goal-control', dataset: { quest: "Cook's Assistant" } });
    expect(page.api.account.setQuest.mock.calls).toEqual([["Cook's Assistant", 'IN_PROGRESS', ACCOUNT]]);
  });

  it('I have this calls setUnlock with a mark on screen and the tab\'s account, and nothing for another id', async () => {
    // A tier of the diaries without the exporter, its area open.
    const diaries = questsSample('diariesNoExporter');
    const key = areaKey(diaries.view.areas[0]);
    const tier = diaries.view.areas[0].tiers[0];
    const open = { tab: 'diaries', shared: { folds: { diaryArea: { [key]: true } } } };
    const ctx = fakeContext(vi, { api: fakeApi(), data: diaries, state: open });
    await quests.actions['progress-mark'](ctx, { mark: tier.mark.id, have: 'yes' });
    expect(ctx.api.account.setUnlock.mock.calls).toEqual([[tier.mark.id, true, ACCOUNT]]);
    expect(ctx.focus.mock.calls[0]).toEqual([`[data-action="progress-mark"][data-mark="${tier.mark.id}"]`]);
    expect(ctx.navigate).not.toHaveBeenCalled();
    // Not while its area is closed.
    const shut = fakeContext(vi, { api: fakeApi(), data: diaries, state: { tab: 'diaries' } });
    await quests.actions['progress-mark'](shut, { mark: tier.mark.id, have: 'yes' });
    expect(shut.api.account.setUnlock).not.toHaveBeenCalled();

    // A tier of the Combat Achievements marked: Undo.
    const combat = fakeContext(vi, { api: fakeApi(), data: questsSample('combatHand'), state: { tab: 'combat' } });
    await quests.actions['progress-mark'](combat, { mark: HAND_MARKS.ca, have: 'undo' });
    expect(combat.api.account.setUnlock.mock.calls).toEqual([[HAND_MARKS.ca, null, ACCOUNT]]);

    // The unknown requirement of a closest tier.
    const full = questsSample('diaries');
    const leaf = full.view.areas.find((area) => area.area === 'Western Provinces').tiers[0].requirements.find((entry) => entry.status === 'unknown');
    const closest = fakeContext(vi, { api: fakeApi(), data: full, state: { tab: 'diaries' } });
    await quests.actions['progress-mark'](closest, { mark: leaf.mark.id, have: 'yes' });
    expect(closest.api.account.setUnlock.mock.calls).toEqual([[leaf.mark.id, true, ACCOUNT]]);

    // Nothing for a mark not on screen, one that is no mark, a position of another form, or the tab of
    // another account.
    for (const dataset of [{ mark: 'progress:milestone:piety', have: 'yes' }, { mark: 'travel:poh:portal', have: 'yes' }, { mark: tier.mark.id, have: 'maybe' }, { mark: undefined, have: 'yes' }]) {
      await quests.actions['progress-mark'](ctx, dataset);
    }
    expect(ctx.api.account.setUnlock).toHaveBeenCalledTimes(1);
    const otherCtx = fakeContext(vi, { api: fakeApi(), data: { ...diaries, view: { ...diaries.view, accountId: null } }, state: open });
    await quests.actions['progress-mark'](otherCtx, { mark: tier.mark.id, have: 'yes' });
    expect(otherCtx.api.account.setUnlock).not.toHaveBeenCalled();
  });

  it('set as my focus: a quest page and a diary tier page offer the button with the goal id, show the disabled "Your focus" for the current focus, and the action sets a goal focus then reloads', async () => {
    // A goal that is already the account's focus, as account.get() carries it: manual.focus is the
    // stored WRAPPER { v, target, setAt } (accountStore.cleanFocus), not the bare target.
    const focused = (id) => {
      const base = accountAnswer();
      return accountAnswer({ ...base.account, manual: { ...base.account.manual, focus: { v: 1, target: { kind: 'goal', goalId: id }, setAt: 0 } } });
    };

    // A quest page, not the current focus: the head's actions lead with "Set as my focus" for the quest's id.
    const questData = questsSample('questPage');
    const questPage = render(questData, { quest: QUEST_PAGES.quest });
    expect(questPage).toContain(`<span class="goal-head-actions"><button type="button" class="btn btn-sm" data-action="set-focus" data-goal="${QUEST_PAGES.quest}">Set as my focus</button>`);
    // A diary tier page: the same button with the tier's goal id, on the Achievement Diaries tab.
    const tierData = questsSample('tierPage');
    const tierPage = render(tierData, { tab: 'diaries', tier: QUEST_PAGES.tier });
    expect(tierPage).toContain(`<span class="goal-head-actions"><button type="button" class="btn btn-sm" data-action="set-focus" data-goal="${QUEST_PAGES.tier}">Set as my focus</button>`);

    // When this goal is already the focus: a disabled "Your focus", and no set-focus button anywhere.
    const questIsFocus = render({ ...questData, account: focused(QUEST_PAGES.quest) }, { quest: QUEST_PAGES.quest });
    expect(questIsFocus).toContain('<span class="goal-head-actions"><button type="button" class="btn btn-sm" disabled>Your focus</button>');
    expect(questIsFocus).not.toContain('data-action="set-focus"');
    const tierIsFocus = render({ ...tierData, account: focused(QUEST_PAGES.tier) }, { tab: 'diaries', tier: QUEST_PAGES.tier });
    expect(tierIsFocus).toContain('<button type="button" class="btn btn-sm" disabled>Your focus</button>');
    expect(tierIsFocus).not.toContain('data-action="set-focus"');
    // Another goal being the focus still offers the button for this page.
    expect(render({ ...questData, account: focused(QUEST_PAGES.tier) }, { quest: QUEST_PAGES.quest })).toContain(`data-action="set-focus" data-goal="${QUEST_PAGES.quest}"`);

    // The action: a goal focus for the open page's account, through the same setFocus flow, then a reload.
    const ctx = fakeContext(vi, { api: fakeApi(), data: questData, state: { quest: QUEST_PAGES.quest } });
    await quests.actions['set-focus'](ctx, { goal: QUEST_PAGES.quest });
    expect(ctx.api.account.setFocus.mock.calls).toEqual([[{ kind: 'goal', goalId: QUEST_PAGES.quest }, ACCOUNT]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.navigate).not.toHaveBeenCalled();
    expect(ctx.focus.mock.calls[0]).toEqual(['[id="goal-page"]']);
    // A tier page: the diary id is the target.
    const tierCtx = fakeContext(vi, { api: fakeApi(), data: tierData, state: { tab: 'diaries', tier: QUEST_PAGES.tier } });
    await quests.actions['set-focus'](tierCtx, { goal: QUEST_PAGES.tier });
    expect(tierCtx.api.account.setFocus.mock.calls).toEqual([[{ kind: 'goal', goalId: QUEST_PAGES.tier }, ACCOUNT]]);

    // Nothing while no page is open, nor for a goal that is not the open page (the open page is the target).
    const noPage = fakeContext(vi, { api: fakeApi(), data: questsSample('quests'), state: {} });
    await quests.actions['set-focus'](noPage, { goal: QUEST_PAGES.quest });
    expect(noPage.api.account.setFocus).not.toHaveBeenCalled();
    expect(noPage.reload).not.toHaveBeenCalled();
    const wrong = fakeContext(vi, { api: fakeApi(), data: questData, state: { quest: QUEST_PAGES.quest } });
    await quests.actions['set-focus'](wrong, { goal: 'quest:no-such-quest' });
    expect(wrong.api.account.setFocus).not.toHaveBeenCalled();
    expect(wrong.reload).not.toHaveBeenCalled();
  });

  it('combat view: Setup opens the boss of the row, and no other; Show more shows ten more', async () => {
    const data = questsSample('combat');
    const [first] = data.view.ready;
    const ctx = fakeContext(vi, { data, state: { tab: 'combat' } });
    await quests.actions['ca-setup'](ctx, { boss: first.boss.key });
    expect(ctx.navigate.mock.calls).toEqual([['bosses', openBossPatch(ACCOUNT, first.boss.key)]]);
    // A boss whose Setup is not on screen: one of a closed group, one of no row.
    const sire = data.view.groups.find((group) => group.key === 'abyssal-sire');
    expect(data.view.ready.slice(0, 10).some((entry) => entry.boss.key === sire.key)).toBe(false);
    for (const boss of [sire.key, 'no-such-boss', '', undefined]) await quests.actions['ca-setup'](ctx, { boss });
    expect(ctx.navigate).toHaveBeenCalledTimes(1);
    // Its group open: its Setup is.
    const keys = caGroupKeys(data.view);
    const group = fakeContext(vi, { data, state: { tab: 'combat', shared: { folds: { caGroup: { [keys[data.view.groups.indexOf(data.view.groups.find((entry) => entry.key === sire.key))]]: true } } } } });
    await quests.actions['ca-setup'](group, { boss: sire.key });
    expect(group.navigate.mock.calls).toEqual([['bosses', openBossPatch(ACCOUNT, sire.key)]]);

    // Show more: ten more, the focus on the first of them.
    const more = fakeContext(vi, { data, state: { tab: 'combat' } });
    await quests.actions['ca-more'](more, {});
    expect(more.state.caShown).toBe(20);
    expect(more.focus.mock.calls).toEqual([['[id="ca-setup-10"]']]);
    expect(render(data, { tab: 'combat', caShown: 20 })).toContain('id="ca-setup-19"');
    // Not where every task is shown.
    const all = fakeContext(vi, { data, state: { tab: 'combat', caShown: 100 } });
    await quests.actions['ca-more'](all, {});
    expect(all.reload).not.toHaveBeenCalled();
  });

  it('quests view: every sentence is a reason line', () => {
    const LABELS = new Set([
      ...Object.values(GOAL_TYPE_LABELS), ...Object.values(PROVENANCE_LABELS), ...QUESTS_TABS.map(([, label]) => label),
      'Your quests', 'Quests finished', 'Quest points', 'not known', 'Quests', 'Order', 'Show', 'Optimal quest guide order', 'A–Z', 'State', 'Not finished', 'All quests',
      'Not set', 'Not started', 'In progress', 'Finished', 'Not known', 'Closest', 'Areas', 'Easy', 'Medium', 'Hard', 'Elite', 'Done', 'Not done', 'I have this', 'Undo',
      'What do I need', 'Requirements', 'Items needed', 'Enemies to defeat', 'Rewards', 'Advice, not required', 'Setup', 'Wiki', 'Set as my focus', 'Your focus', 'Points', 'Tier', 'Points a task', 'Points required',
      'Tasks', 'Reached', 'Yes', 'No', 'Marked', 'Open tasks at bosses you are ready for', 'Tasks at bosses you are ready for', 'Tasks by boss', 'Show more', 'Ready', 'Caution', 'Locked', 'Master', 'Grandmaster',
    ]);
    for (const kind of QUESTS_KINDS) {
      const data = questsSample(kind);
      const view = data.view;
      const state = { tab: data.tab, quest: data.tab === 'quests' ? data.detail?.goal?.id : undefined, tier: data.tab === 'diaries' ? data.detail?.goal?.id : undefined, filter: 'all' };
      const keys = data.tab === 'diaries' ? Object.fromEntries(view.areas.map((area) => [areaKey(area), true])) : {};
      const groups = data.tab === 'combat' ? Object.fromEntries(caGroupKeys(view).map((key) => [key, true])) : {};
      const markup = render(data, { ...state, shared: { folds: { diaryArea: keys, caGroup: groups, diaryRewards: true } } });
      // What is left once every sentence of the catalogue is taken out: names from the wiki (quests,
      // areas, bosses, the titles of a page), headings, labels of controls and of the source of a
      // sentence, counts and numbers, and the notices about the app's own data.
      const names = new Set([
        ...(view.rows ?? []).map((row) => row.name), ...(view.areas ?? []).map((area) => area.area), ...(view.groups ?? []).map((group) => group.name), ...(view.ready ?? []).map((entry) => entry.boss.name),
        ...(view.tiers ?? []).map((tier) => tier.name), data.detail?.goal?.title,
      ].filter(Boolean).map(escapeHtml));
      const text = markup.replace(/<span class="reason-text">[^<]*<\/span>/g, '');
      const left = [...text.matchAll(/>([^<]+)</g)].map((match) => match[1].trim()).filter((piece) => piece !== '')
        .filter((piece) => !LABELS.has(piece) && !names.has(piece) && !/^[\d,]+$/.test(piece) && !/^(?:Other rewards) \(\d+\)$/.test(piece) && !/ \(\d+\)$/.test(piece))
        .filter((piece) => !/^(?:Easy|Medium|Hard|Elite) .* Diary$/.test(piece))
        .filter((piece) => !piece.startsWith('Some wiki data is not downloaded yet') && !piece.startsWith('This page could not be shown'))
        // The freshness chips: the label of a section, its source and its age.
        .filter((piece) => !['Skills', 'Bank', 'Diaries', 'Account Data Exporter', 'Quests', 'Quests, diaries and Combat Achievements for this account.'].includes(piece) && !/ ago$/.test(piece));
      expect(left, kind).toEqual([]);
    }
  });

  describe('smoke', () => {
    let logged;
    beforeEach(() => {
      logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    // A context as renderer/index.js hands it out: reload loads the view again and renders it, and
    // seen() looks at what was rendered last. pages(goalId): the GoalDetail of a page.
    function live({ views = {}, pages = (goalId) => goalDetail(goalId) } = {}) {
      const api = fakeApi(views);
      api.progress.goal = vi.fn(async (goalId) => pages(goalId));
      const on = { state: { now: NOW }, data: null };
      const markups = [];
      const reload = vi.fn(async () => {
        on.data = await quests.load(api, on.state);
        markups.push(render(on.data, on.state));
      });
      const seen = vi.fn((selector) => seenIn(markups.at(-1), selector));
      const getContext = () => ({ api, state: on.state, data: on.data, navigate: vi.fn(), reload, patch: () => true, focus: () => true, seen });
      return { api, on, markups, reload, seen, getContext };
    }

    it('quests view: the smoke steps open a quest not finished, an area and the open tasks, one tab after the other, and leave Quests on screen', async () => {
      expect(quests.smoke).toBeTypeOf('function');
      expect(SMOKE_TAB_SIGHTS).toEqual({ items: '.goal-items .goal-item', tiers: '.diary-tier', tasks: '.ca-ready .ca-task' });
      const run = live();
      await run.reload();

      await quests.smoke(run.getContext);

      expect(logged).not.toHaveBeenCalled();
      // The first quest of the list the sync says is not finished: Desert Treasure II, with its items.
      expect(run.api.progress.goal.mock.calls).toEqual([[QUEST_PAGES.quest]]);
      const page = run.markups.find((markup) => markup.includes('id="goal-page"'));
      expect(seenIn(page, '.goal-items .goal-item')).toBe(true);
      // The first area open (Kourend & Kebos, the first of the four in the exporter's order), then
      // closed again.
      expect(areaKey(diariesTabView().areas[0])).toBe('kourend-and-kebos');
      expect(run.markups.some((markup) => seenIn(markup, '.diary-tier'))).toBe(true);
      expect(run.on.state.shared.folds.diaryArea).toEqual({});
      // The open tasks, then Quests again.
      expect(run.markups.some((markup) => seenIn(markup, '.ca-ready .ca-task'))).toBe(true);
      for (const call of ['quests', 'diaries', 'combat']) expect(run.api.progress[call], call).toHaveBeenCalled();
      expect(run.on.data.tab).toBe('quests');
      expect(run.on.state.quest).toBeUndefined();
    });

    it('quests view: the smoke steps say in one line what each tab does not show', async () => {
      // No quest the sync says is not finished, no area, no open task.
      const listed = questsTabView();
      const allDone = { ...listed, rows: listed.rows.map((row) => ({ ...row, state: 'FINISHED' })) };
      const run = live({ views: { questsView: allDone, diariesView: { ...diariesTabView(), areas: [] }, combatView: { ...combatTabView(), ready: [] } } });
      await run.reload();
      await quests.smoke(run.getContext);
      expect(logged.mock.calls).toEqual([
        ['The smoke steps of Quests & Diaries failed: the Quests tab lists no quest that is not finished'],
        ['The smoke steps of Quests & Diaries failed: the Achievement Diaries tab lists no area'],
        ['The smoke steps of Quests & Diaries failed: the Combat Achievements tab shows no open task'],
      ]);
      logged.mockClear();

      // A quest's page without its items.
      const bare = live({ pages: (goalId) => { const detail = goalDetail(goalId); return { ...detail, panel: { ...detail.panel, items: [] } }; } });
      await bare.reload();
      await quests.smoke(bare.getContext);
      expect(logged.mock.calls).toEqual([['The smoke steps of Quests & Diaries failed: the page of the quest "Desert Treasure II - The Fallen Empire" shows no item lines']]);
      logged.mockClear();

      // Without an account nothing is done.
      const empty = live({ views: { questsView: null } });
      await empty.reload();
      await quests.smoke(empty.getContext);
      expect(logged).not.toHaveBeenCalled();
      expect(empty.api.progress.goal).not.toHaveBeenCalled();
    });
  });

  it('renders from its arguments alone and does not change what it is given', () => {
    for (const kind of QUESTS_KINDS) {
      const data = questsSample(kind);
      const before = structuredClone(data);
      render(data, { tab: data.tab, quest: QUEST_PAGES.quest, tier: QUEST_PAGES.tier });
      expect(data, kind).toEqual(before);
    }
  });
});

describe('the Quests section header', () => {
  it('opens with a section header above the tabs', () => {
    const markup = render(questsSample('quests'));
    expect(markup).toContain('<div class="section-header"><div class="section-title">Quests</div><div class="section-desc">');
    expect(markup.indexOf('section-header')).toBeLessThan(markup.indexOf('progress-tabs'));
  });
});
