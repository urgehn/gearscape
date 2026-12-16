// Quests & Diaries (the stage 3b part 1 plan, D10, D15, D16, D22; 5.10): the quests, the Achievement
// Diaries and the Combat Achievements of the active account, one view with three tabs. Each tab loads
// its own call (progress.quests(), progress.diaries(), progress.combat()) and keeps its own state while
// another is shown: the order and the filter of the quests, the quest open, the tier open, the areas and
// bosses opened, the open tasks shown. A quest's page and a tier's page are the page of a step of Next
// steps (components/goalPanel.js), opened in this view. Every sentence is a reason of the catalogue;
// what the view writes itself are the labels of its tabs, headings, labels of controls and notices
// about the app's own data. A tab, an order, a filter, a page, a fold, a state by hand and a mark show
// the view again without the enter mark of a navigation (look and motion §4, §13).
import '../styles/blocks.css';
import '../styles/progress.css';
import { isUnlockId } from '../../shared/account.js';
import { CA_SHOWN, caBossesOnScreen, caList, caMarksOnScreen, caReadyCounts } from '../components/caList.js';
import { areaKey, diaryGoalsOnScreen, diaryList, diaryMarksOnScreen } from '../components/diaryList.js';
import { openFolds, setFold } from '../components/fold.js';
import { staleChip } from '../components/freshnessChip.js';
import { connectPointer } from '../components/getConnected.js';
import { goalFocusButton, goalPageHead, goalPanel, goalSummary, panelBosses, panelMarks } from '../components/goalPanel.js';
import { QUEST_STATE_INPUT, QUEST_STATE_OPTIONS, goalControl, goalLines, questStateSelect } from '../components/goalRow.js';
import { QUEST_FILTERS, QUEST_ORDERS, datasetNotice, questList, settableShown, shownQuests } from '../components/questList.js';
import { markButton, markOf } from '../components/reqLines.js';
import { html } from '../html.js';
import { openBossPatch } from './bosses.js';

// The tabs, in their order, with their labels; the first is shown while none is chosen.
export const QUESTS_TABS = Object.freeze([['quests', 'Quests'], ['diaries', 'Achievement Diaries'], ['combat', 'Combat Achievements']]);
const TAB_IDS = QUESTS_TABS.map(([id]) => id);
// The call of each tab, and the field of the state that names the page open on it (the Combat
// Achievements tab opens none: its bosses open in the Bosses view).
const CALLS = { quests: (api) => api.progress.quests(), diaries: (api) => api.progress.diaries(), combat: (api) => api.progress.combat() };
const PAGE_FIELDS = { quests: 'quest', diaries: 'tier' };
// The ids of the pages each tab opens, as the main process takes them (5.9).
const PAGE_IDS = { quests: /^quest:[a-z0-9 :'(),.&/-]{1,160}$/, diaries: /^diary:[a-z0-9 :'(),.&/-]{1,160}$/ };
// What load() ties to the account the tab came back for: the pages open and the open tasks shown.
// The tab, the order and the filter are the user's way of reading, and stay.
const ACCOUNT_FIELDS = ['quest', 'tier', 'caShown'];
const QUEST_STATES = QUEST_STATE_OPTIONS.map(([value]) => value);
// The ids of a control the view puts the focus back on: a select of the list, or the one of a page.
const SELECT_ID = /^(?:quest-state-\d{1,4}|goal-control)$/;
// The sections each tab is judged by, as a chip names them where one is older than a day.
const CHIP_SECTIONS = {
  quests: [['skills', 'Skills'], ['bank', 'Bank'], ['quests', 'Quests']],
  diaries: [['skills', 'Skills'], ['quests', 'Quests'], ['diaries', 'Diaries']],
  combat: [['ca', 'Combat Achievements']],
};

const NO_ACCOUNT_TEXT = 'The quests, diaries and Combat Achievements of an account are shown here once an account is connected.';
const DETAIL_FAILED = 'This page could not be shown because of an error in GearScape. The rest of the view is not affected.';

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';

// The tab a state names, else the first.
const tabOf = (state) => (TAB_IDS.includes(state?.tab) ? state.tab : TAB_IDS[0]);
// The tab drawn: the one the data was loaded for, which an answer that came for a tab is drawn as.
const drawnTab = (data, state) => (TAB_IDS.includes(data?.tab) ? data.tab : tabOf(state));
const isPageId = (tab, id) => Object.hasOwn(PAGE_IDS, tab) && typeof id === 'string' && PAGE_IDS[tab].test(id);
const pageFor = (tab, state) => (Object.hasOwn(PAGE_FIELDS, tab) ? state?.[PAGE_FIELDS[tab]] : undefined);

// The view model of the tab on screen, and the account it is of; null while no account is active.
const viewOf = (data) => (isRecord(data?.view) ? data.view : null);
const accountOf = (data) => (isText(viewOf(data)?.accountId) ? data.view.accountId : null);

// The GoalDetail on screen: the page the state names on the tab drawn, for the account of its view;
// null while none is (no page open, another tab, or an answer that came late).
function shownDetail(data, state) {
  const detail = data?.detail;
  const tab = drawnTab(data, state);
  const id = pageFor(tab, state);
  if (!isRecord(detail) || !isPageId(tab, id) || detail.goal?.id !== id || detail.accountId !== accountOf(data)) return null;
  return isRecord(detail.panel) ? detail : null;
}

// --- What is on screen ----------------------------------------------------------------------------

// The QuestsView row of a quest's page.
const questRowOf = (view, goalId) => listOf(view?.rows).find((row) => isRecord(row) && row.goalId === goalId) ?? null;
// The DiariesView tier of a tier's page.
const tierOf = (view, goalId) => listOf(view?.areas).flatMap((area) => listOf(area?.tiers)).find((tier) => isRecord(tier) && tier.goalId === goalId) ?? null;

// The control of a page: a quest's state select where its state can be set by hand (set to the state
// set), a tier's mark where the sync has no diaries ("I have this" or "Undo"), else the step's own.
function pageControl(tab, view, detail) {
  if (tab === 'quests') {
    const row = questRowOf(view, detail.goal.id);
    if (row?.settable === true && isText(row.name)) return questStateSelect(row.name, detail.goal.title, 'goal-control', row.state ?? '');
    return '';
  }
  const mark = markOf(tierOf(view, detail.goal.id)?.mark);
  return mark === null ? goalControl(detail.goal, 'goal-control') : markButton(mark, 'goal-control');
}

// The marks on screen: on a page those of its leaves and its control, else those the tab shows.
function marksOnScreen(data, state) {
  const tab = drawnTab(data, state);
  const view = viewOf(data);
  const detail = shownDetail(data, state);
  if (detail !== null) {
    const mark = tab === 'diaries' ? markOf(tierOf(view, detail.goal.id)?.mark) : null;
    const control = mark ?? (detail.goal?.control?.kind === 'mark' ? markOf(detail.goal.control) : null);
    return new Set([...panelMarks(detail), ...(control === null ? [] : [control.id])]);
  }
  if (tab === 'diaries') return diaryMarksOnScreen(view, openFolds(state));
  if (tab === 'combat') return caMarksOnScreen(view);
  return new Set();
}

// The quests whose state select is on screen: those of the list, or the quest of the page.
function questsOnScreen(data, state) {
  const view = viewOf(data);
  if (drawnTab(data, state) !== 'quests') return new Set();
  const detail = shownDetail(data, state);
  if (detail === null) return settableShown(view, state);
  const row = questRowOf(view, detail.goal.id);
  return new Set(row?.settable === true && isText(row.name) ? [row.name] : []);
}

// The pages the titles and buttons on screen open.
function pagesOnScreen(data, state) {
  const tab = drawnTab(data, state);
  if (shownDetail(data, state) !== null) return new Set();
  if (tab === 'quests') return new Set(shownQuests(viewOf(data), state).map((row) => row.goalId).filter(isText));
  if (tab === 'diaries') return diaryGoalsOnScreen(viewOf(data), openFolds(state));
  return new Set();
}

// --- Drawing --------------------------------------------------------------------------------------

// The sections the tab is judged by that are older than a day, each with its chip: the Sources panel
// of the top bar says the age of every one always. account: what account.get() answered, which is
// the age of a section (the times of a tab's view are those of its build).
function chips(tab, data, now) {
  const own = isRecord(data?.account?.account) && data.account.account.id === accountOf(data) ? data.account.account : null;
  if (own === null) return '';
  const shown = CHIP_SECTIONS[tab].map(([name, label]) => {
    const section = own.sections?.[name];
    return isRecord(section) ? staleChip({ label, source: section.source, at: section.at }, now) : '';
  }).filter((chip) => chip !== '');
  return shown.length === 0 ? '' : html`<div class="chip-row">${shown}</div>`;
}

// The tabs: positions of a track, the one shown pressed. Each has an id, so the keyboard focus stays
// on it when the view is shown again.
function tabsBar(tab) {
  return html`<div class="progress-tabs" role="group" aria-label="Part of Quests &amp; Diaries">${QUESTS_TABS.map(
    ([id, label]) => html`<button type="button" class="setup-seg" id="quests-tab-${id}" data-action="quests-tab" data-tab="${id}" aria-pressed="${id === tab ? 'true' : 'false'}">${label}</button>`,
  )}</div>`;
}

function tabBody(tab, view, state) {
  const folds = openFolds(state);
  if (tab === 'diaries') return diaryList(view, { now: state.now, folds });
  if (tab === 'combat') return caList(view, { now: state.now, folds, shown: state.caShown });
  return questList(view, { now: state.now, order: state.order, filter: state.filter });
}

// The page of a quest or a tier: the head and the summary of a step's page, then "What do I need". The
// head carries "Set as my focus" (the shared goalFocusButton), as the page in Next steps does;
// focusTarget is the account's stored focus, threaded from render.
function pageView(tab, view, detail, state, focusTarget) {
  const { now } = state;
  const said = goalLines(detail.goal);
  return html`${datasetNotice(view.missing)}${goalPageHead(detail.goal, goalFocusButton(detail.goal, focusTarget))}${goalSummary(said, now, pageControl(tab, view, detail))}${goalPanel(detail, { missing: view.missing }, { now, folds: openFolds(state) }, said)}`;
}

// --- Handling -------------------------------------------------------------------------------------

// What account.get() answers, or null where it threw: the chips of the sections are no reason to fail.
async function accountPart(api) {
  try {
    return await api.account.get();
  } catch (error) {
    console.error('Quests & Diaries could not load the account:', error);
    return null;
  }
}

// After a handler showed the view again: the keyboard focus on the first of `selectors` the page
// holds, where the control that had it is gone.
function focusFirst(ctx, selectors) {
  for (const selector of selectors) if (ctx.focus(selector)) return;
}

const tabFocus = (ctx) => `[id="quests-tab-${drawnTab(ctx.data, ctx.state)}"]`;

// What a smoke run must see on each tab (D27, 5.11), by selector: the item lines of a quest's page, the
// tiers of an open area, the list of open tasks.
export const SMOKE_TAB_SIGHTS = Object.freeze({ items: '.goal-items .goal-item', tiers: '.diary-tier', tasks: '.ca-ready .ca-task' });
const smokeFailed = (what) => console.error(`The smoke steps of Quests & Diaries failed: ${what}`);
const QUEST_OPEN = ['NOT_STARTED', 'IN_PROGRESS'];

const view = {
  id: 'quests',
  title: 'Quests & Diaries',
  // The tabs are built from the wiki datasets, so they change when those arrive; the account's own
  // changes arrive with it, which every view is loaded again for.
  reloadOn: ['data-status'],

  // What its entry of the navigation merges into its state: the list of each tab, the tab shown and
  // its order and filter as they were left.
  home() {
    return { quest: undefined, tier: undefined };
  },

  // What the top bar says after the title while a page is open: its title, with the way back.
  crumb(data, state) {
    const detail = shownDetail(data, state);
    return detail === null ? null : { label: detail.goal.title, back: 'quests-close' };
  },

  // Resolves to { tab, view, account, detail, detailFailed }: the tab loaded, the view of its call
  // (null while no account is active), what account.get() answered (the age of the sections; null
  // where it threw), and the page open on it (a quest on the Quests tab, a tier on the Achievement
  // Diaries tab), asked for once the view says the account.
  async load(api, state) {
    const tab = tabOf(state);
    const [tabView, account] = await Promise.all([CALLS[tab](api), accountPart(api)]);
    // The view state lives for the session. It is tied to an account here: the pages open and the
    // open tasks shown are gone before anything is asked for another account.
    const accountId = isRecord(tabView) && isText(tabView.accountId) ? tabView.accountId : null;
    if (state.accountId !== accountId) {
      for (const field of ACCOUNT_FIELDS) delete state[field];
      state.accountId = accountId;
    }
    const base = { tab, view: tabView, account, detail: null, detailFailed: false };
    const id = pageFor(tab, state);
    if (accountId === null || !isPageId(tab, id)) return base;
    let detail;
    try {
      detail = await api.progress.goal(id);
    } catch (error) {
      // The list stays, and says the page could not be shown; the error is in the log.
      console.error(`The page "${id}" could not be loaded:`, error);
      return { ...base, detailFailed: true };
    }
    // A page the account no longer has (gone with the data): the list.
    if (!isRecord(detail) || detail.accountId !== accountId || detail.goal?.id !== id) {
      delete state[PAGE_FIELDS[tab]];
      return base;
    }
    return { ...base, detail };
  },

  // state: { now, accountId?, tab?, order?, filter?, quest?: goalId, tier?: goalId, caShown?,
  //          shared?: { folds? } }
  render(data, state) {
    const tabView = viewOf(data);
    if (tabView === null) return connectPointer(NO_ACCOUNT_TEXT);
    const tab = drawnTab(data, state);
    const detail = shownDetail(data, state);
    // The account's stored focus, as account.get() carries it on manual.focus (no new IPC): the stored
    // value is the wrapper { v, target, setAt } (accountStore.cleanFocus), so the bare target is
    // .focus.target. The page head shows a disabled "Your focus" where the open goal is already it.
    const focusTarget = data.account?.account?.manual?.focus?.target ?? null;
    return html`<div class="stack"><div class="section-header"><div class="section-title">Quests</div><div class="section-desc">Quests, diaries and Combat Achievements for this account.</div></div>${tabsBar(tab)}${data.detailFailed === true ? html`<div class="note-box">${DETAIL_FAILED}</div>` : ''}${chips(tab, data, state.now)}${
      detail === null ? tabBody(tab, tabView, state) : pageView(tab, tabView, detail, state, focusTarget)
    }</div>`;
  },

  actions: {
    // A tab: its body, as it was left. No navigation: the view is shown again without the enter mark,
    // and the keyboard focus stays on the tab.
    async 'quests-tab'(ctx, dataset) {
      if (!TAB_IDS.includes(dataset.tab) || dataset.tab === drawnTab(ctx.data, ctx.state)) return;
      ctx.state.tab = dataset.tab;
      await ctx.reload();
      ctx.focus(`[id="quests-tab-${dataset.tab}"]`);
    },

    // The order and the filter of the quests.
    'quests-order'(ctx, dataset) {
      if (!QUEST_ORDERS.some(([id]) => id === dataset.order)) return undefined;
      ctx.state.order = dataset.order;
      return ctx.reload();
    },

    'quests-filter'(ctx, dataset) {
      if (!QUEST_FILTERS.some(([id]) => id === dataset.filter)) return undefined;
      ctx.state.filter = dataset.filter;
      return ctx.reload();
    },

    // A quest's title, or a tier's "What do I need": its page, on the tab it is of. No navigation; the
    // keyboard focus goes to the head of the page, which brings it into sight.
    async 'quests-open'(ctx, dataset) {
      const tab = drawnTab(ctx.data, ctx.state);
      if (!isPageId(tab, dataset.goal) || !pagesOnScreen(ctx.data, ctx.state).has(dataset.goal)) return;
      ctx.state[PAGE_FIELDS[tab]] = dataset.goal;
      await ctx.reload();
      ctx.focus('[id="goal-page"]');
    },

    // The way back to the tab's list, from the crumb of the top bar. The focus goes to what opened the
    // page, where the list shows it.
    async 'quests-close'(ctx) {
      const tab = drawnTab(ctx.data, ctx.state);
      if (!Object.hasOwn(PAGE_FIELDS, tab)) return;
      const was = ctx.state[PAGE_FIELDS[tab]];
      delete ctx.state[PAGE_FIELDS[tab]];
      await ctx.reload();
      if (isPageId(tab, was)) focusFirst(ctx, [`[data-action="quests-open"][data-goal="${was}"]`, tabFocus(ctx)]);
    },

    // "Show more" of the open tasks: ten more. The focus goes to the Setup of the first of them.
    async 'ca-more'(ctx) {
      if (drawnTab(ctx.data, ctx.state) !== 'combat') return;
      const { total, shown } = caReadyCounts(viewOf(ctx.data), ctx.state.caShown);
      if (total <= shown) return;
      ctx.state.caShown = shown + CA_SHOWN;
      await ctx.reload();
      focusFirst(ctx, [`[id="ca-setup-${shown}"]`, tabFocus(ctx)]);
    },

    // "Setup" of an open task or of a boss's tasks: the boss's page in the Bosses view, with its setup.
    'ca-setup'(ctx, dataset) {
      const accountId = accountOf(ctx.data);
      if (accountId === null || drawnTab(ctx.data, ctx.state) !== 'combat' || !isText(dataset.boss)) return undefined;
      if (!caBossesOnScreen(viewOf(ctx.data), { folds: openFolds(ctx.state), shown: ctx.state.caShown }).has(dataset.boss)) return undefined;
      return ctx.navigate('bosses', openBossPatch(accountId, dataset.boss));
    },

    // A boss among a quest's enemies: its page in the Bosses view.
    'goal-boss'(ctx, dataset) {
      const detail = shownDetail(ctx.data, ctx.state);
      if (detail === null || !isText(dataset.boss) || !panelBosses(detail).includes(dataset.boss)) return undefined;
      return ctx.navigate('bosses', openBossPatch(detail.accountId, dataset.boss));
    },

    // "Set as my focus" on the open quest or tier page: that goal is the target (by its id), for its
    // account, through the same validated setFocus flow Next steps uses. The open page is the target,
    // so a dataset that names another goal is ignored; the view is shown again even when saving failed.
    async 'set-focus'(ctx, dataset) {
      const detail = shownDetail(ctx.data, ctx.state);
      if (detail === null || dataset.goal !== detail.goal.id) return;
      try {
        await ctx.api.account.setFocus({ kind: 'goal', goalId: detail.goal.id }, detail.accountId);
      } finally {
        await ctx.reload();
      }
      focusFirst(ctx, ['[id="goal-page"]', tabFocus(ctx)]);
    },

    // "I have this" and "Undo": stores the mark for the account of the tab, or takes it back, then
    // shows the view again. Only a mark on screen is sent.
    async 'progress-mark'(ctx, dataset) {
      const accountId = accountOf(ctx.data);
      if (accountId === null || !['yes', 'undo'].includes(dataset.have) || !isUnlockId(dataset.mark) || !marksOnScreen(ctx.data, ctx.state).has(dataset.mark)) return;
      try {
        await ctx.api.account.setUnlock(dataset.mark, dataset.have === 'yes' ? true : null, accountId);
      } finally {
        await ctx.reload();
      }
      focusFirst(ctx, [`[data-action="progress-mark"][data-mark="${dataset.mark}"]`, '[id="goal-page"]', tabFocus(ctx)]);
    },
  },

  // What a smoke run does once the view is on screen (the stage 3b part 1 plan, D27): each tab in turn.
  // On Quests it opens the page of the first quest listed that the sync says is not finished, where
  // the page must draw the items it needs, and goes back; on Achievement Diaries it opens the first
  // area, which must draw its tiers, and closes it; on Combat Achievements the list of open tasks must
  // stand; then it shows Quests again. What a tab does not show is logged in one line, which fails the
  // run: the seeded account leaves two quests not started, has diaries, and the task list of its
  // Combat Achievements. Nothing is done while no account is active.
  async smoke(getContext) {
    if (viewOf(getContext().data) === null) return;
    const seen = (selector) => getContext().seen?.(selector) === true;

    await view.actions['quests-tab'](getContext(), { tab: 'quests' });
    const open = shownQuests(viewOf(getContext().data), getContext().state).find((row) => QUEST_OPEN.includes(row?.state) && isText(row.goalId));
    if (open === undefined) smokeFailed('the Quests tab lists no quest that is not finished');
    else {
      await view.actions['quests-open'](getContext(), { goal: open.goalId });
      if (!seen(SMOKE_TAB_SIGHTS.items)) smokeFailed(`the page of the quest "${open.name}" shows no item lines`);
      await view.actions['quests-close'](getContext(), {});
    }

    await view.actions['quests-tab'](getContext(), { tab: 'diaries' });
    const area = listOf(viewOf(getContext().data)?.areas).find((entry) => isRecord(entry) && isText(entry.area));
    if (area === undefined) smokeFailed('the Achievement Diaries tab lists no area');
    else {
      const key = areaKey(area);
      setFold(getContext().state, 'diaryArea', true, key);
      await getContext().reload();
      if (!seen(SMOKE_TAB_SIGHTS.tiers)) smokeFailed(`the area "${area.area}" shows no tier when it is open`);
      setFold(getContext().state, 'diaryArea', false, key);
      await getContext().reload();
    }

    await view.actions['quests-tab'](getContext(), { tab: 'combat' });
    if (!seen(SMOKE_TAB_SIGHTS.tasks)) smokeFailed('the Combat Achievements tab shows no open task');
    await view.actions['quests-tab'](getContext(), { tab: 'quests' });
  },

  inputs: {
    // A quest's state set by hand, from the select beside a quest whose state the sync does not give:
    // stored for the account of the tab ("Not set" takes it back), then the view is shown again. Only a
    // quest whose select is on screen is sent. The focus stays on the select of that place, or goes to
    // the tab where the quest left the list.
    async [QUEST_STATE_INPUT](ctx, value, element) {
      const accountId = accountOf(ctx.data);
      const name = element?.dataset?.quest;
      if (accountId === null || !QUEST_STATES.includes(value) || !questsOnScreen(ctx.data, ctx.state).has(name)) return;
      try {
        await ctx.api.account.setQuest(name, value === '' ? null : value, accountId);
      } finally {
        await ctx.reload();
      }
      const id = typeof element?.id === 'string' && SELECT_ID.test(element.id) ? element.id : null;
      focusFirst(ctx, [...(id === null ? [] : [`[id="${id}"]`]), tabFocus(ctx)]);
    },
  },
};

export default view;
