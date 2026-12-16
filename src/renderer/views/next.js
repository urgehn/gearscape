// Next steps (the stage 3b part 1 plan, D11 to D14, D22; 5.10): what the active account can do next,
// ranked by the main process from everything it holds and recomputed with every sync. From top to
// bottom: how the list is ordered, what the sync does not say, the current Slayer task (pinned),
// "Do now", "Almost there" and "Longer term" with ten steps each and "Show more", and the steps the
// sync cannot say the account has done, quietly behind the fold "State not known", each with the
// control only the user can answer it with (a quest's state, "I have this"). A step's title opens its
// page: its line, why it stands where it does, what it leads to and gives, then "What do I need"
// (components/goalPanel.js); a boss and the Slayer task draw their setup and Getting there there, as
// the Bosses and the Slayer view do, with the same actions. Every sentence is a reason of the
// catalogue; what the view writes itself are headings, labels of controls and notices about the app's
// own data. Opening a step, a mark, a quest's state and a fold show the view again without the enter
// mark of a navigation (look and motion §4, §13).
import '../styles/blocks.css';
import '../styles/progress.css';
import { isUnlockId } from '../../shared/account.js';
import { formatGp, formatNumber } from '../../shared/format.js';
import { GEAR_SLOTS } from '../../shared/setup/gearCell.js';
import { FOCUS_STATE_REASON, reason } from '../../shared/setup/reasons.js';
import { connectPointer } from '../components/getConnected.js';
import { copySetup } from '../components/copySetup.js';
import { fold, foldOpen, openFolds, setFold } from '../components/fold.js';
import { oldestStale, staleChip } from '../components/freshnessChip.js';
import { BOSS_KINDS, goalPageHead, goalPanel, goalSummary, panelBosses, panelGoals, panelMarks, panelSkill } from '../components/goalPanel.js';
import { QUEST_STATE_INPUT, QUEST_STATE_OPTIONS, goalControl, goalLines, goalRow } from '../components/goalRow.js';
import { travelActions } from '../components/gettingThere.js';
import { quietReasonLine, reasonList } from '../components/reasonLine.js';
import { markOf } from '../components/reqLines.js';
import { SETUP_MODES, fullListOf, toggleFullList, toggleRiskMode } from '../components/setupPanel.js';
import { datasetLabel } from '../datasetLabels.js';
import { html } from '../html.js';
import { openBossPatch } from './bosses.js';
import { openSkillPatch } from './skilling.js';

// The groups of steps in the order the view lists them, and their headings.
const STEP_GROUPS = [['now', 'Do now'], ['almost', 'Almost there'], ['later', 'Longer term']];
const UNKNOWN_GROUP = 'unknown';
const UNKNOWN_TITLE = 'State not known';
const PINNED_TITLE = 'Slayer task';
// How many steps a group shows at first, and how many more each "Show more" adds.
export const GROUP_SHOWN = 10;
const MORE_LABEL = 'Show more';
// The sections a step is judged by, as a chip names them where one is older than a day.
const CHIP_SECTIONS = [['skills', 'Skills'], ['bank', 'Bank'], ['quests', 'Quests'], ['diaries', 'Diaries'], ['ca', 'Combat Achievements']];

const NO_ACCOUNT_TEXT = 'The next steps of an account are shown here once an account is connected.';
const DETAIL_FAILED = 'This step could not be shown because of an error in GearScape. The rest of the page is not affected.';

// The focus section (Focus V1): its heading, the labels of its controls, and the quiet line where a
// Premium list leads nowhere. The sentence of a settled focus (ready, set up, done or gone) comes
// from FOCUS_STATE_REASON in reasons.js, shared with the dashboard so both say the same thing. The
// steps whose kind puts them in the on-screen sets (the others navigate and need no membership).
const FOCUS_TITLE = 'Focus';
const FOCUS_OPEN = 'Open';
const FOCUS_OPEN_SETUP = 'Open setup';
const FOCUS_CLEAR = 'Choose a new focus';
const FOCUS_NO_SUGGESTIONS = 'No upgrade suggestions for this focus right now.';
const FOCUS_SET_KINDS = ['goal', 'mark', 'questState'];
const isPrice = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;

// What load() ties to the account the steps came back for: the step open and what was opened on its
// page, the rows shown of each group.
const ACCOUNT_FIELDS = ['goal', 'shown', 'expanded', 'inventoryTab', 'onTask', 'travelOpen'];
// The fields of a page of a step, which another step does not keep.
const PAGE_FIELDS = ['expanded', 'inventoryTab', 'travelOpen'];
// The activities Getting there answers for (plan 5.1): a boss, or a Slayer task GearScape has data for.
const TRAVEL_ACTIVITY = /^(?:boss:[a-z0-9-]{1,80}|slayer:[a-z0-9 ]{1,80})$/;
const UNKNOWN_TASK = 'slayer:unknown';
// The ids of the steps, as the main process takes them (5.9): only these are asked for or put into a
// selector of the page.
const GOAL_ID = /^(?:(?:quest|diary|ca|unlock|learn|farm|skill):[a-z0-9 :'(),.&/-]{1,160}|slayer:current)$/;
const QUEST_STATES = QUEST_STATE_OPTIONS.map(([value]) => value);

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const records = (value) => listOf(value).filter(isRecord);
const isDigits = (value) => typeof value === 'string' && /^\d+$/.test(value);
export const isGoalId = (value) => typeof value === 'string' && GOAL_ID.test(value);

// accountId: the account of the steps a step was chosen from (the Dashboard's). goalId: that step.
// → the patch a navigation to this view merges into its state to open the step's page: nothing of
// another account or of the page that was open before is kept.
export function nextGoalPatch(accountId, goalId) {
  return { ...Object.fromEntries(ACCOUNT_FIELDS.map((field) => [field, undefined])), accountId, goal: goalId };
}

// accountId: the account of the steps the Dashboard showed. → the patch that shows the list.
export function nextListPatch(accountId) {
  return { ...Object.fromEntries(PAGE_FIELDS.map((field) => [field, undefined])), accountId, goal: undefined };
}

// --- What the view holds ------------------------------------------------------------------------

const groupOf = (next, id) => records(next?.groups).find((group) => group.id === id) ?? null;
const goalsOf = (next, id) => records(groupOf(next, id)?.goals);

// How many steps a group shows: ten at first, ten more for each "Show more".
function shownOf(state, id) {
  const shown = isRecord(state?.shown) ? state.shown[id] : undefined;
  return Number.isInteger(shown) && shown >= GROUP_SHOWN ? shown : GROUP_SHOWN;
}

// The steps on screen of the list: the pinned task and the steps each group shows (those of "State not
// known" only while its fold is open). The focus steps are NOT here: this is also what smoke() runs,
// and focus pseudo-steps must not leak into it or any count (focusStepGoals carries them instead).
export function listedGoals(next, state) {
  if (!isRecord(next)) return [];
  const groups = [...STEP_GROUPS.map(([id]) => id), ...(foldOpen(state, 'goalGroup') ? [UNKNOWN_GROUP] : [])];
  return [...(isRecord(next.pinned) ? [next.pinned] : []), ...groups.flatMap((id) => goalsOf(next, id).slice(0, shownOf(state, id)))];
}

// The focus steps that carry a control ('mark'/'questState') or open a goal ('goal'), as goal-row-
// compatible records { id, control } so the three on-screen sets below honour them on the list path.
// A 'goal' step links by its goalId; a control step carries its control. Boss/skill/setup steps
// navigate (focus-boss/focus-skill) and need no membership, so they are left out.
function focusStepGoals(data) {
  const focus = data?.focus;
  if (!isRecord(focus)) return [];
  const goals = [...records(focus.doNext), ...records(focus.needsInput)]
    .filter((step) => FOCUS_SET_KINDS.includes(step.kind))
    .map((step) => ({ id: step.goalId ?? step.id, control: isRecord(step.control) ? step.control : null }));
  // A ready goal has no steps, so its Open-the-goal button would no-op; add the target goal itself so
  // it is on screen (the list path, as above, where goalsOnScreen reads this).
  if (focus.state === 'ready' && focus.target?.kind === 'goal' && isGoalId(focus.target.goalId)) {
    goals.push({ id: focus.target.goalId, control: null });
  }
  return goals;
}

// The GoalDetail on screen: the page of the step the state names, for the account of the steps; null
// while none is (no step open, or an answer that came late for another step or account).
function shownDetail(data, state) {
  const detail = data?.detail;
  const next = data?.next;
  if (!isRecord(detail) || !isRecord(next) || !isGoalId(state?.goal) || detail.goal?.id !== state.goal || detail.accountId !== next.accountId) return null;
  return isRecord(detail.panel) ? detail : null;
}

// The activity whose setup a page draws, and the one whose Getting there it draws; null for a page
// that draws neither.
function setupActivity(panel) {
  if (BOSS_KINDS.includes(panel?.kind) || panel?.kind === 'slayer') return isText(panel.activityId) ? panel.activityId : null;
  return null;
}
function travelActivity(panel) {
  const id = BOSS_KINDS.includes(panel?.kind) ? panel.activityId : panel?.kind === 'slayer' ? panel.travelId : null;
  return isText(id) && id !== UNKNOWN_TASK && TRAVEL_ACTIVITY.test(id) ? id : null;
}

// The key of the boss of a boss's page, which its on-task switch is kept by.
const bossKeyOf = (panel) => (BOSS_KINDS.includes(panel?.kind) ? (isText(panel.row?.key) ? panel.row.key : String(panel.activityId ?? '').replace(/^boss:/, '')) : null);

function onTaskFor(state, key) {
  const { onTask } = state ?? {};
  return isRecord(onTask) && isText(key) && Object.hasOwn(onTask, key) && onTask[key] === true;
}

// The SetupView and the TravelView on screen: those of the page's activity, built for its account.
function shownSetup(data, state) {
  const detail = shownDetail(data, state);
  const setup = data?.setup;
  const activity = setupActivity(detail?.panel);
  return activity !== null && isRecord(setup) && setup.accountId === detail.accountId && setup.activity?.id === activity ? setup : null;
}
function shownTravel(data, state) {
  const detail = shownDetail(data, state);
  const travel = data?.travel;
  const activity = travelActivity(detail?.panel);
  return activity !== null && isRecord(travel) && travel.accountId === detail.accountId && travel.subject?.id === activity ? travel : null;
}

// The marks the view on screen offers: the controls of the steps listed and the marks of the advice
// their rows carry, and on a page those of the step and of its leaves. The only ids "I have this"
// and "Undo" send.
export function marksOnScreen(data, state) {
  const detail = shownDetail(data, state);
  const goals = detail === null ? [...listedGoals(data?.next, state), ...focusStepGoals(data)] : [detail.goal];
  const controls = goals.map((goal) => (goal?.control?.kind === 'mark' ? markOf(goal.control) : null)).filter((mark) => mark !== null).map((mark) => mark.id);
  const advice = detail === null ? goals.map((goal) => markOf(goal?.advice)).filter((mark) => mark !== null).map((mark) => mark.id) : [];
  return new Set([...controls, ...advice, ...(detail === null ? [] : panelMarks(detail))]);
}

// The quests whose state select is on screen.
export function questsOnScreen(data, state) {
  const detail = shownDetail(data, state);
  const goals = detail === null ? [...listedGoals(data?.next, state), ...focusStepGoals(data)] : [detail.goal];
  return new Set(goals.filter((goal) => goal?.control?.kind === 'questState' && isText(goal.control.name)).map((goal) => goal.control.name));
}

// The steps a title on screen opens: those listed and the focus goal steps, and on a page the steps a
// skill level completes.
export function goalsOnScreen(data, state) {
  const detail = shownDetail(data, state);
  return new Set(detail === null ? [...listedGoals(data?.next, state), ...focusStepGoals(data)].map((goal) => goal.id) : panelGoals(detail));
}

// --- The list -----------------------------------------------------------------------------------

// What the app says about its own data above the steps: which wiki datasets have not arrived.
function notices(next) {
  const missing = listOf(next.missing).map(datasetLabel).join(', ');
  return missing === '' ? '' : html`<div class="note-box">Some wiki data is not downloaded yet: ${missing}. The steps may be incomplete. Check the connection, then use Update wiki data under Settings.</div>`;
}

// The sections the steps are judged by that are older than a day, each with its chip: the Sources
// panel of the top bar says the age of every one always. account: what account.get() answered.
function chips(next, account, now) {
  const own = isRecord(account?.account) && account.account.id === next.accountId ? account.account : null;
  if (own === null) return '';
  const shown = CHIP_SECTIONS.map(([name, label]) => {
    const section = own.sections?.[name];
    return isRecord(section) ? staleChip({ label, source: section.source, at: section.at }, now) : '';
  }).filter((chip) => chip !== '');
  return shown.length === 0 ? '' : html`<div class="chip-row">${shown}</div>`;
}

// The ids of a row's title and control: by the group and the place, so they are the page's own and
// the same each time the view is shown again.
const rowIds = (group, i) => ({ name: `next-goal-${group}-${i}`, control: `next-control-${group}-${i}` });

function rows(next, state, group) {
  const goals = goalsOf(next, group);
  const shown = goals.slice(0, shownOf(state, group));
  return {
    goals,
    markup: html`<div class="goal-rows">${shown.map((goal, i) => goalRow(goal, state.now, { ids: rowIds(group, i), advice: true }))}</div>${
      goals.length > shown.length
        ? html`<button type="button" class="btn btn-sm next-more" id="next-more-${group}" data-action="next-more" data-group="${group}">${MORE_LABEL}</button>`
        : ''
    }`,
  };
}

// A group of steps as a card, with how many it holds; nothing for a group without a step.
function groupCard(next, state, [id, title]) {
  const { goals, markup } = rows(next, state, id);
  if (goals.length === 0) return '';
  return html`<section class="card next-group" id="next-group-${id}"><div class="card-header"><div class="card-title">${title}<span class="card-count">${formatNumber(goals.length)}</span></div></div>${markup}</section>`;
}

// The steps whose state the sync cannot give: a quiet fold after the others, closed at first.
function unknownFold(next, state) {
  const { goals, markup } = rows(next, state, UNKNOWN_GROUP);
  if (goals.length === 0) return '';
  return html`<div class="next-unknown">${fold('goalGroup', `${UNKNOWN_TITLE} (${formatNumber(goals.length)})`, foldOpen(state, 'goalGroup'), markup)}</div>`;
}

function pinnedCard(next, state) {
  if (!isRecord(next.pinned)) return '';
  return html`<section class="card next-pinned"><div class="card-header"><div class="card-title">${PINNED_TITLE}</div></div><div class="goal-rows">${goalRow(next.pinned, state.now, { ids: rowIds('pinned', 0) })}</div></section>`;
}

// --- The focus section (Focus V1) ---------------------------------------------------------------

// The key of the boss a focus is for, or null for a goal focus or a gone target: a prepared focus's
// "Open setup" link leads to the boss page.
const focusBossKey = (focus) => (focus?.target?.kind === 'boss' && isText(focus.target.key) ? focus.target.key : null);

// The one control or link a Focus step carries, by its kind: a goal step opens its goal (open-goal,
// reachable once it is in goalsOnScreen); a boss/setup step opens the boss page (focus-boss, never
// goal-boss, which no-ops in the list); a skill step opens the skill page (focus-skill); a
// mark/questState step the control only the user can answer it with (goalControl). id: the row's own
// id, which the control's id is built from.
function focusAction(step, id) {
  if (step.kind === 'goal' && isGoalId(step.goalId)) {
    return html`<button type="button" class="btn btn-sm focus-open" data-action="open-goal" data-goal="${step.goalId}">${FOCUS_OPEN}</button>`;
  }
  if ((step.kind === 'boss' || step.kind === 'setup') && isText(step.bossKey)) {
    return html`<button type="button" class="btn btn-sm focus-open" data-action="focus-boss" data-boss-key="${step.bossKey}">${step.kind === 'setup' ? FOCUS_OPEN_SETUP : FOCUS_OPEN}</button>`;
  }
  if (step.kind === 'skill' && isText(step.skill)) {
    return html`<button type="button" class="btn btn-sm focus-open" data-action="focus-skill" data-skill="${step.skill}">${FOCUS_OPEN}</button>`;
  }
  if (step.kind === 'mark' || step.kind === 'questState') {
    return goalControl({ control: step.control, title: isText(step.control?.name) ? step.control.name : '' }, `${id}-control`);
  }
  return '';
}

// One Focus step as a row: the sentence the main process gave it (its reason, never a goal row's
// line/why — this is why Steps are not drawn through goalRow), and the control or link its kind
// calls for. id: the row's own id, of the focus- space so it never clashes with a step row of a group.
function focusRow(step, now, { id }) {
  const said = quietReasonLine(step.reason, now);
  const action = focusAction(step, id);
  return html`<div class="focus-row" id="${id}">${said === '' ? '' : html`<div class="focus-row-said">${said}</div>`}${
    action === '' ? '' : html`<div class="focus-row-action">${action}</div>`
  }</div>`;
}

// The optional upgrade line (engines.focus() resolves it): the Premium note while the account is
// locked or has no list; a quiet line where nothing in the list leads to the target; else up to three
// entries, each its name and its price (upgrades.js exports no entry row to reuse, so a plain list).
function focusOptional(optional, now) {
  if (!isRecord(optional)) return '';
  if (optional.premium !== true) return quietReasonLine(optional.note, now);
  const entries = records(optional.entries).slice(0, 3);
  if (entries.length === 0) return html`<div class="focus-none">${FOCUS_NO_SUGGESTIONS}</div>`;
  return html`<div class="focus-optional">${entries.map((entry) => html`<div class="focus-entry"><span class="focus-entry-name">${entry.name}</span>${
    isPrice(entry.price) ? html`<span class="focus-entry-price">${formatGp(entry.price)}</span>` : ''
  }</div>`)}</div>`;
}

// The heading of the section: "Focus" and, beside it, the target's title (empty for a gone target).
const focusHead = (focus) => html`<div class="card-header"><div class="card-title">${FOCUS_TITLE}${
  isText(focus.title) ? html`<span class="focus-target">${focus.title}</span>` : ''
}</div></div>`;

const clearFocusButton = () => html`<button type="button" class="btn btn-sm focus-clear" data-action="clear-focus">${FOCUS_CLEAR}</button>`;

// The goal a ready focus opens: the stored goal target, when it is a goal with a valid id. null for
// any other state or target, so only a ready goal focus shows the Open-the-goal button.
const focusGoalId = (focus) => (focus?.state === 'ready' && focus.target?.kind === 'goal' && isGoalId(focus.target.goalId) ? focus.target.goalId : null);

// The focus plan at the top of the list (Focus V1): a focus that is ready, set up, done or gone says
// one sentence and offers a new focus (a prepared focus also a way to its setup, a ready goal a way to
// open the goal); a focus being worked on lists what to do now then the unknowns to answer, its
// optional upgrade line, and the chip of the oldest critical data when it is old. Nothing where the
// account has no focus (null or undefined).
function focusCard(data, state) {
  const focus = data.focus;
  if (focus == null) return '';
  const { now } = state;
  const settled = typeof focus.state === 'string' && Object.hasOwn(FOCUS_STATE_REASON, focus.state) ? FOCUS_STATE_REASON[focus.state] : undefined;
  if (settled !== undefined) {
    const bossKey = focus.state === 'prepared' ? focusBossKey(focus) : null;
    const goalId = focusGoalId(focus);
    return html`<section class="card next-focus" id="next-focus">${focusHead(focus)}<div class="focus-body">${quietReasonLine(reason(settled), now)}<div class="focus-controls">${
      bossKey === null ? '' : html`<button type="button" class="btn btn-sm focus-open" data-action="focus-boss" data-boss-key="${bossKey}">${FOCUS_OPEN_SETUP}</button>`
    }${goalId === null ? '' : html`<button type="button" class="btn btn-sm focus-open" data-action="open-goal" data-goal="${goalId}">${FOCUS_OPEN}</button>`}${clearFocusButton()}</div></div></section>`;
  }
  const stale = oldestStale(focus.freshness, now);
  const doNext = records(focus.doNext).map((step, i) => focusRow(step, now, { id: `focus-doNext-${i}` }));
  const needsInput = records(focus.needsInput).map((step, i) => focusRow(step, now, { id: `focus-needsInput-${i}` }));
  return html`<section class="card next-focus" id="next-focus">${focusHead(focus)}<div class="focus-body">${
    stale === null ? '' : staleChip(stale, now)
  }${doNext}${needsInput}${focusOptional(focus.optional, now)}</div></section>`;
}

function listView(data, state) {
  const { next } = data;
  const notes = reasonList(next.notes, state.now);
  return html`<div class="stack">
    ${isRecord(next.order) ? html`<div class="next-order">${quietReasonLine(next.order, state.now)}</div>` : ''}
    ${data.detailFailed === true ? html`<div class="note-box">${DETAIL_FAILED}</div>` : ''}
    ${notices(next)}
    ${chips(next, data.account, state.now)}
    ${notes === '' ? '' : html`<div class="next-notes">${notes}</div>`}
    ${focusCard(data, state)}
    ${pinnedCard(next, state)}
    ${STEP_GROUPS.map((group) => groupCard(next, state, group))}
    ${unknownFold(next, state)}
  </div>`;
}

// --- The page of a step -------------------------------------------------------------------------

// The ways out of the page into the view that holds more of it: a boss's page in the Bosses view,
// the Slayer task in the Slayer view. The way to the wiki follows them (goalPageHead).
function headActions(detail, focus) {
  const { panel } = detail;
  const key = bossKeyOf(panel);
  return html`${
    key === null || !isText(panel.row?.key) ? '' : html`<button type="button" class="btn btn-sm" data-action="goal-boss" data-boss="${key}">Open in Bosses</button>`
  }${panel.kind === 'slayer' ? html`<button type="button" class="btn btn-sm" data-action="open-slayer">Open in Slayer</button>` : ''}${setFocusButton(detail, key, focus)}`;
}

// "Set as my focus" on the page of a boss or a quest, diary or unlock step. A boss is the focus by its
// KEY (data-boss-key, no data-goal): its step id (learn:/farm:) is no focus target. A goal focus is
// the step id. Where the page is already the focus, a disabled "Your focus" says so.
const FOCUS_SET = 'Set as my focus';
const FOCUS_IS = 'Your focus';
const FOCUS_GOAL_TYPES = ['quest', 'diary', 'unlock'];
function setFocusButton(detail, bossKey, focus) {
  const target = focus?.target;
  if (bossKey !== null) {
    if (target?.kind === 'boss' && target.key === bossKey) return html`<button type="button" class="btn btn-sm" disabled>${FOCUS_IS}</button>`;
    return html`<button type="button" class="btn btn-sm" data-action="set-focus" data-boss-key="${bossKey}">${FOCUS_SET}</button>`;
  }
  if (!FOCUS_GOAL_TYPES.includes(detail.goal?.type) || !isGoalId(detail.goal?.id)) return '';
  if (target?.kind === 'goal' && target.goalId === detail.goal.id) return html`<button type="button" class="btn btn-sm" disabled>${FOCUS_IS}</button>`;
  return html`<button type="button" class="btn btn-sm" data-action="set-focus" data-goal="${detail.goal.id}">${FOCUS_SET}</button>`;
}

// The state of the setup panel of a page: as the Bosses view hands it for a boss (with the step's own
// on-task switch, and "Bring"), as the Slayer view hands it for the task.
function setupState(panel, state) {
  const common = { now: state.now, expanded: state.expanded, inventoryTab: state.inventoryTab, details: fullListOf(state), folds: openFolds(state) };
  return BOSS_KINDS.includes(panel.kind) ? { ...common, onTask: onTaskFor(state, bossKeyOf(panel)), bring: true } : common;
}

// The head of the page, then what the main process says of the step (in full, with their tags, as the
// page of a boss says its lists), then what it needs.
function pageView(data, detail, state) {
  const { goal, panel } = detail;
  const { now } = state;
  const said = goalLines(goal);
  const control = goalControl(goal, 'goal-control');
  const parts = {
    setup: shownSetup(data, state),
    setupFailed: data.setupFailed === true,
    travel: shownTravel(data, state),
    travelFailed: data.travelFailed === true,
    locked: data.locked === true,
    missing: data.next.missing,
  };
  const travel = { now, open: isRecord(state.travelOpen) ? state.travelOpen : {}, folds: openFolds(state) };
  return html`<div class="stack">
    ${notices(data.next)}
    ${goalPageHead(goal, headActions(detail, data?.focus))}
    ${chips(data.next, data.account, now)}
    ${goalSummary(said, now, control)}
    ${goalPanel(detail, parts, { now, folds: openFolds(state), setup: setupState(panel, state), travel }, said)}
  </div>`;
}

// --- Loading ------------------------------------------------------------------------------------

// What one call answers, or null where it threw: the chips of the sections are no reason to fail.
async function part(call, what) {
  try {
    return await call();
  } catch (error) {
    console.error(`Next steps could not load the ${what}:`, error);
    return null;
  }
}

// The setup of a page and its Getting there are asked for side by side, each in its own try: one that
// cannot be built must not take the other, or the page, with it.
async function setupFor(api, panel, state) {
  const activity = setupActivity(panel);
  if (activity === null) return {};
  try {
    // No variant is sent: the choice the account stored selects it.
    const options = BOSS_KINDS.includes(panel.kind) ? { onTask: onTaskFor(state, bossKeyOf(panel)) } : { monster: null };
    const setup = await api.setup.get(activity, null, options);
    // A paid boss while locked: the engine answers { locked: true }; the page shows the nudge.
    if (isRecord(setup) && setup.locked === true) return { setup: null, setupFailed: false, locked: true };
    return { setup, setupFailed: false };
  } catch (error) {
    console.error(`The setup "${activity}" of a step could not be loaded:`, error);
    return { setup: null, setupFailed: true };
  }
}

async function travelFor(api, panel) {
  const activity = travelActivity(panel);
  if (activity === null) return {};
  try {
    const travel = await api.travel.get(activity);
    if (isRecord(travel) && travel.locked === true) return { travel: null, travelFailed: false, locked: true };
    return { travel, travelFailed: false };
  } catch (error) {
    console.error(`Getting there for the step "${activity}" could not be loaded:`, error);
    return { travel: null, travelFailed: true };
  }
}

function forgetPage(state) {
  for (const field of PAGE_FIELDS) delete state[field];
}

// After a handler showed the view again: the keyboard focus on the first of `selectors` the page
// holds, where the control that had it is gone.
function focusFirst(ctx, selectors) {
  for (const selector of selectors) if (ctx.focus(selector)) return;
}

// What the page of a boss step must draw in a smoke run (D27, 5.11): the setup panel and the card of
// Getting there, each by the selector of its root.
export const SMOKE_PAGE_SIGHTS = Object.freeze([['setup', '.setup-panel'], ['card of Getting there', '.travel-card']]);
const smokeFailed = (what) => console.error(`The smoke steps of Next steps failed: ${what}`);

const view = {
  id: 'next',
  title: 'Next steps',
  // The steps are built from the wiki datasets, so they change when those arrive; the account's
  // own changes arrive with it, which every view is loaded again for.
  reloadOn: ['data-status'],

  // What its entry of the navigation merges into its state: the list, with no step open.
  home() {
    return { goal: undefined, expanded: undefined, inventoryTab: undefined, travelOpen: undefined };
  },

  // What the top bar says after the title while a step's page is open: its title, with the way back.
  crumb(data, state) {
    const detail = shownDetail(data, state);
    return detail === null ? null : { label: detail.goal.title, back: 'close-goal' };
  },

  // Resolves to { next: NextStepsView|null, account: { account, derived }|null, detail: GoalDetail|null,
  // detailFailed } and, for the page of a boss or the Slayer task, { setup, setupFailed, travel,
  // travelFailed }. next is null while no account is active; account is what account.get() answered
  // (the age of the sections), null where it threw; detail is asked for while a step is open.
  async load(api, state) {
    // The focus plan rides along with the steps: a failed call must not take the whole view with it,
    // so it defaults to null (part() logs and returns null).
    const [next, account, focus] = await Promise.all([
      api.progress.next(),
      part(() => api.account.get(), 'account'),
      part(() => api.progress.focus(), 'focus'),
    ]);
    // The view state lives for the session. It is tied to an account here: the step open and what was
    // opened on its page are gone before anything is asked for another account.
    const accountId = isRecord(next) && isText(next.accountId) ? next.accountId : null;
    if (state.accountId !== accountId) {
      for (const field of ACCOUNT_FIELDS) delete state[field];
      state.accountId = accountId;
    }
    const base = { next, account, detail: null, detailFailed: false, focus };
    if (accountId === null || !isGoalId(state.goal)) return base;
    let detail;
    try {
      detail = await api.progress.goal(state.goal);
    } catch (error) {
      // The list stays, and says the step could not be shown; the error is in the log.
      console.error(`The step "${state.goal}" could not be loaded:`, error);
      return { ...base, detailFailed: true };
    }
    // A step the account no longer has (done since, or gone with the data): the list.
    if (!isRecord(detail) || detail.accountId !== accountId || detail.goal?.id !== state.goal) {
      delete state.goal;
      return base;
    }
    const [setup, travel] = await Promise.all([setupFor(api, detail.panel, state), travelFor(api, detail.panel)]);
    const locked = setup.locked === true || travel.locked === true;
    return { ...base, detail, ...setup, ...travel, ...(locked ? { locked: true } : {}) };
  },

  // state: { now, accountId?, goal?: goalId, shown?: { [group]: n }, expanded?, inventoryTab?,
  //          onTask?: { [bossKey]: true }, travelOpen?, shared?: { setupDetails?, folds? } }
  render(data, state) {
    const next = data?.next ?? null;
    if (!isRecord(next)) return connectPointer(NO_ACCOUNT_TEXT);
    const detail = shownDetail(data, state);
    return detail === null ? listView({ ...data, next }, state) : pageView({ ...data, next }, detail, state);
  },

  actions: {
    // A step's title: its page. It is no navigation: the view is shown again without the enter mark,
    // and the keyboard focus goes to the head of the page, which brings it into sight.
    async 'open-goal'(ctx, dataset) {
      if (!isGoalId(dataset.goal) || !goalsOnScreen(ctx.data, ctx.state).has(dataset.goal)) return;
      ctx.state.goal = dataset.goal;
      forgetPage(ctx.state);
      await ctx.reload();
      ctx.focus('[id="goal-page"]');
    },

    // The way back to the list, from the crumb of the top bar. The focus goes to the title of the step
    // that was open, where the list shows it.
    async 'close-goal'(ctx) {
      const was = ctx.state.goal;
      delete ctx.state.goal;
      forgetPage(ctx.state);
      await ctx.reload();
      if (isGoalId(was)) ctx.focus(`[data-action="open-goal"][data-goal="${was}"]`);
    },

    // "Show more" of a group: ten more of its steps. The focus goes to the first of them.
    async 'next-more'(ctx, dataset) {
      const group = [...STEP_GROUPS.map(([id]) => id), UNKNOWN_GROUP].find((id) => id === dataset.group);
      if (group === undefined || goalsOf(ctx.data?.next, group).length <= shownOf(ctx.state, group)) return;
      const before = shownOf(ctx.state, group);
      ctx.state.shown = { ...(isRecord(ctx.state.shown) ? ctx.state.shown : {}), [group]: before + GROUP_SHOWN };
      await ctx.reload();
      focusFirst(ctx, [`[id="next-goal-${group}-${before}"]`]);
    },

    // "I have this" and "Undo": stores the mark for the account the steps are of, or takes it back,
    // then shows the view again. Only a mark on screen is sent. A step the mark answers leaves the
    // list; the focus then goes to what stands where it was.
    async 'progress-mark'(ctx, dataset) {
      const next = ctx.data?.next;
      if (!isRecord(next) || !isText(next.accountId) || !['yes', 'undo'].includes(dataset.have) || !isUnlockId(dataset.mark) || !marksOnScreen(ctx.data, ctx.state).has(dataset.mark)) return;
      try {
        await ctx.api.account.setUnlock(dataset.mark, dataset.have === 'yes' ? true : null, next.accountId);
      } finally {
        await ctx.reload();
      }
      focusFirst(ctx, [`[data-action="progress-mark"][data-mark="${dataset.mark}"]`, '[id="fold-goalGroup"]', '[id="goal-page"]']);
    },

    // A boss of a page: its page in the Bosses view, with its setup.
    'goal-boss'(ctx, dataset) {
      const detail = shownDetail(ctx.data, ctx.state);
      if (detail === null || !isText(dataset.boss) || !panelBosses(detail).includes(dataset.boss)) return undefined;
      return ctx.navigate('bosses', openBossPatch(detail.accountId, dataset.boss));
    },

    // The skill of a page: its page in the Skilling view, on its general setup.
    'goal-skill'(ctx, dataset) {
      const detail = shownDetail(ctx.data, ctx.state);
      if (!isText(dataset.skill) || panelSkill(detail) !== dataset.skill) return undefined;
      return ctx.navigate('skilling', openSkillPatch(detail.accountId, dataset.skill));
    },

    // A boss of the focus section: its page in the Bosses view, for the account of the steps. Not
    // goal-boss, which early-returns unless a detail page is open, so it would no-op in the list.
    'focus-boss'(ctx, dataset) {
      const next = ctx.data?.next;
      if (!isRecord(next) || !isText(next.accountId) || !isText(dataset.bossKey)) return undefined;
      return ctx.navigate('bosses', openBossPatch(next.accountId, dataset.bossKey));
    },

    // A skill of the focus section: its page in the Skilling view, for the account of the steps.
    'focus-skill'(ctx, dataset) {
      const next = ctx.data?.next;
      if (!isRecord(next) || !isText(next.accountId) || !isText(dataset.skill)) return undefined;
      return ctx.navigate('skilling', openSkillPatch(next.accountId, dataset.skill));
    },

    // "Choose a new focus": clears the stored focus of the account of the steps (the main process
    // checks the id and throws on undefined), then shows the view again — the list, with no focus
    // section. The view is shown again even when clearing failed.
    async 'clear-focus'(ctx) {
      const next = ctx.data?.next;
      if (!isRecord(next) || !isText(next.accountId)) return;
      try {
        await ctx.api.account.setFocus(null, next.accountId);
      } finally {
        await ctx.reload();
      }
    },

    // "Set as my focus", on the page of a boss (by its key) or of a quest, diary or unlock step (by its
    // id). The main process checks the target; the view is shown again even when saving failed.
    async 'set-focus'(ctx, dataset) {
      const detail = shownDetail(ctx.data, ctx.state);
      if (detail === null) return;
      const target = isText(dataset.bossKey) ? { kind: 'boss', key: dataset.bossKey } : { kind: 'goal', goalId: dataset.goal };
      try {
        await ctx.api.account.setFocus(target, detail.accountId);
      } finally {
        await ctx.reload();
      }
      focusFirst(ctx, ['[id="goal-page"]']);
    },

    // The controls of the setup of a page, as the Bosses and the Slayer view have them. The mode is a
    // setting of the app; the view is shown again even when saving failed.
    async 'setup-mode'(ctx, dataset) {
      if (!SETUP_MODES.some(([mode]) => mode === dataset.mode)) return;
      try {
        await ctx.api.settings.set({ setupMode: dataset.mode });
      } finally {
        await ctx.reload();
      }
    },

    // Stores the variant as the account's choice for the activity of the page.
    async 'setup-variant'(ctx, dataset) {
      const setup = shownSetup(ctx.data, ctx.state);
      if (setup === null || !isText(dataset.variant)) return;
      try {
        await ctx.api.setup.choose(setup.activity.id, dataset.variant, setup.accountId);
      } finally {
        delete ctx.state.expanded;
        delete ctx.state.inventoryTab;
        if (foldOpen(ctx.state, 'setups')) setFold(ctx.state, 'setups', false);
        await ctx.reload();
      }
    },

    'setup-details'(ctx, dataset) {
      toggleFullList(ctx.state, dataset?.show);
      return ctx.reload();
    },

    'setup-toggle'(ctx, dataset) {
      if (!GEAR_SLOTS.includes(dataset.slot)) return undefined;
      const expanded = isRecord(ctx.state.expanded) ? ctx.state.expanded : {};
      ctx.state.expanded = { ...expanded, [dataset.slot]: expanded[dataset.slot] !== true };
      return ctx.reload();
    },

    async 'setup-unusable'(ctx, dataset) {
      const setup = shownSetup(ctx.data, ctx.state);
      if (!isDigits(dataset.item) || setup === null) return;
      const id = Number(dataset.item);
      const unusable = listOf(setup.unusable);
      try {
        if (!unusable.includes(id)) await ctx.api.account.setManual({ unusable: [...unusable, id] }, setup.accountId);
      } finally {
        await ctx.reload();
      }
    },

    'setup-inventory'(ctx, dataset) {
      if (!isDigits(dataset.index)) return undefined;
      ctx.state.inventoryTab = Number(dataset.index);
      return ctx.reload();
    },

    // The switch "I am on a Slayer task for this boss" of a boss's page, kept by the boss.
    'setup-on-task'(ctx) {
      const key = bossKeyOf(shownDetail(ctx.data, ctx.state)?.panel);
      if (!isText(key)) return undefined;
      const { [key]: on, ...others } = isRecord(ctx.state.onTask) ? ctx.state.onTask : {};
      ctx.state.onTask = on === true ? others : { ...others, [key]: true };
      return ctx.reload();
    },

    'setup-risk'(ctx) {
      return toggleRiskMode(ctx, shownSetup(ctx.data, ctx.state));
    },

    // "Copy to RuneLite" of the setup on screen (copySetup.js).
    'setup-copy'(ctx, dataset) {
      return copySetup(ctx, shownSetup(ctx.data, ctx.state), dataset.format);
    },

    // Getting there of a page: the other ways of a place, and "I have this" (gettingThere.js).
    ...travelActions((ctx) => shownTravel(ctx.data, ctx.state)),
  },

  // What a smoke run does once the view is on screen (the stage 3b part 1 plan, D27): it opens the
  // page of the first boss step listed whose boss has a setup (the steps before it close again), where
  // the page must draw the setup panel and the card of Getting there, and goes back to the list. Where
  // no such step is listed, or the page does not draw one of the two, it logs one line for each, which
  // fails the run: the seeded profile holds the gear pages of the bosses its account is to learn
  // first. Nothing is done while no account is active. getContext() gives the handler context of the
  // moment; it is read again after every step, because every step loads the view anew.
  async smoke(getContext) {
    const next = getContext().data?.next;
    if (!isRecord(next)) return;
    for (const goal of listedGoals(next, getContext().state).filter((step) => BOSS_KINDS.includes(step.type))) {
      await view.actions['open-goal'](getContext(), { goal: goal.id });
      const shown = shownDetail(getContext().data, getContext().state);
      if (shown?.panel?.row?.hasSetup === true) {
        for (const [what, selector] of SMOKE_PAGE_SIGHTS) if (getContext().seen?.(selector) !== true) smokeFailed(`the page of the step "${goal.title}" shows no ${what}`);
        await view.actions['close-goal'](getContext(), {});
        return;
      }
      await view.actions['close-goal'](getContext(), {});
    }
    smokeFailed('no step of a boss with a setup is listed');
  },

  inputs: {
    // A quest's state set by hand, from the select of a step whose state the sync cannot give: stored
    // for the account of the steps ("Not set" takes it back), then the view is shown again. Only a
    // quest whose select is on screen is sent.
    async [QUEST_STATE_INPUT](ctx, value, element) {
      const next = ctx.data?.next;
      const name = element?.dataset?.quest;
      if (!isRecord(next) || !isText(next.accountId) || !QUEST_STATES.includes(value) || !questsOnScreen(ctx.data, ctx.state).has(name)) return;
      try {
        await ctx.api.account.setQuest(name, value === '' ? null : value, next.accountId);
      } finally {
        await ctx.reload();
      }
      focusFirst(ctx, ['[id="fold-goalGroup"]', '[id="goal-page"]']);
    },
  },
};

export default view;
