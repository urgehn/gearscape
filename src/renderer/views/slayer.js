// Slayer view: the active account's current Slayer task and the setup GearScape shows for it.
// The main process sends the finished view models (a SlayerView and a SetupView); this file
// lays them out and keeps the view state: the monster picked for the task, the slot rows that
// are open and the inventory tab. From top to bottom: what wiki data is missing, the task card
// (with the way to the task's page on the wiki, the row that says which of its monsters is being
// killed, and the row of the setups the task offers), and the setup. Every sentence about the
// account is a reason of the catalogue; what the view writes itself are headings, labels of
// controls and notices about the app's own data.
import '../styles/blocks.css';
import '../styles/slayer.css';
import { formatNumber } from '../../shared/format.js';
import { GEAR_SLOTS } from '../../shared/setup/gearCell.js';
import { connectPointer } from '../components/getConnected.js';
import { copySetup } from '../components/copySetup.js';
import { foldOpen, openFolds, setFold } from '../components/fold.js';
import { MARKET_FIELDS, QUESTION_ACTIONS, closedMarket } from '../components/market/handlers.js';
import { drawnPlaces, gettingThere, smokeNoWay, smokeSeesWay, travelActions } from '../components/gettingThere.js';
import { SETUP_MODES, fullListOf, setupPanel, toggleFullList, toggleRiskMode, wikiPageUrl } from '../components/setupPanel.js';
import { taskCard } from '../components/taskCard.js';
import { unlockNudge } from '../components/unlockNudge.js';
import { datasetLabel } from '../datasetLabels.js';
import { html } from '../html.js';

// What load() ties to the account and the task it was drawn for. travelOpen: the places of the
// task whose other ways are shown (Getting there).
const TASK_FIELDS = ['monster', 'expanded', 'inventoryTab', 'travelOpen', ...MARKET_FIELDS];
// The activities Getting there answers for (plan 5.1): a boss, or a Slayer task GearScape has
// data for. A task it has none for ('slayer:unknown') is never asked.
const TRAVEL_ACTIVITY = /^(?:boss:[a-z0-9-]{1,80}|slayer:[a-z0-9 ]{1,80})$/;
const UNKNOWN_TASK = 'slayer:unknown';

const NO_ACCOUNT_TEXT = 'The Slayer task of an account is shown here once an account is connected.';
const CHOICES_TITLE = 'Setup for this task';
// The label of the row of the setups the task offers, as "Killing" labels the row of its monsters.
const CHOICES_LABEL = 'Setup';
const SETUP_FAILED = 'The setup of this task could not be shown because of an error in GearScape. The rest of the page is not affected.';

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const isDigits = (value) => typeof value === 'string' && /^\d+$/.test(value);
const pressed = (yes) => (yes ? 'true' : 'false');

// The task of a SlayerView that a setup can be shown for: one the account has, with a tier.
// null in every other state: no Slayer data, no task, a boss task whose boss is not known, and
// a task read while the monster data was missing (plan D35).
function activeTask(view) {
  if (!isRecord(view) || view.state !== 'task' || !isRecord(view.task)) return null;
  return isText(view.task.activityId) ? view.task : null;
}

// The monster picked for the task: the page the view state holds, when it is a monster page of
// the task; null in every other case.
function pickedOf(task, state) {
  const page = state?.monster;
  return isText(page) && listOf(task?.monsters).some((monster) => monster?.page === page) ? page : null;
}

// What the app says about its own data above the task: which wiki datasets have not arrived.
// A task that has no tier for want of them has no setup, and the notice says why; it says
// nothing about the task's name, which is not at fault. The Dashboard shows it above its card
// for such a task.
export function slayerNotice(view) {
  const missing = listOf(view.missing).map(datasetLabel).join(', ');
  if (missing === '') return '';
  const withoutSetup = view.state === 'task' && activeTask(view) === null;
  return html`<div class="note-box">Some wiki data is not downloaded yet: ${missing}. ${
    withoutSetup
      ? 'Without it GearScape cannot tell which monsters this task is for, so no setup is shown.'
      : 'Parts of this page may be incomplete.'
  } Check the connection, then use Update wiki data under Settings.</div>`;
}

// The way to the wiki, for the actions of the task card: the page of the monster picked, else
// the task's own page; null for a task that has no page. The label names the page by what it
// is about: "Slayer task/" is how the wiki files a task page ("Open Banshees on the wiki"), and
// a strategy page is that subject's strategies ("Open Revenants strategies on the wiki").
const TASK_PAGE_PREFIX = 'Slayer task/';
const STRATEGIES = '/Strategies';
function wikiLink(task, picked) {
  const page = picked ?? task.wikiPage;
  const url = wikiPageUrl(page);
  if (url === null) return null;
  const bare = page.startsWith(TASK_PAGE_PREFIX) ? page.slice(TASK_PAGE_PREFIX.length) : page;
  return { label: bare.endsWith(STRATEGIES) ? `${bare.slice(0, -STRATEGIES.length)} strategies` : bare, url };
}

// The setups the task offers, as one row of the task card under the monsters: its own, then its
// bosses and special monsters, the one on screen pressed. Like the monster being killed, it
// decides what the setup below is about; the row of the setup card then picks among the tables of
// that one. Nothing for a task that offers no choice. Each has an id by its place, so the keyboard
// focus is found again on it once the view was shown anew for the choice.
function choicesRow(task) {
  const choices = listOf(task.choices).filter(isRecord);
  if (choices.length === 0) return '';
  return html`<div class="slayer-killing slayer-setups"><span class="task-fact-label">${CHOICES_LABEL}</span><div class="slayer-choices" role="group" aria-label="${CHOICES_TITLE}">${choices.map(
    (choice, i) =>
      html`<button type="button" class="setup-seg" id="slayer-choice-${i}" data-action="slayer-choose" data-choice="${choice.id}" aria-pressed="${pressed(choice.activityId === task.shown)}">${choice.label}</button>`,
  )}</div></div>`;
}

// "111", or a span of levels "392–732"; a dash for levels that are not known.
function levelsText(levels) {
  if (!Array.isArray(levels) || levels.length !== 2 || !levels.every(Number.isFinite)) return formatNumber(null);
  const [low, high] = levels;
  return low === high ? formatNumber(low) : `${formatNumber(low)}–${formatNumber(high)}`;
}

// The levels of a monster page, as its control says them under the pointer: "Combat 80 · Slayer 58".
const levelsOf = (monster) => `Combat ${levelsText(monster.combatLevels)} \u00b7 Slayer ${formatNumber(Number.isInteger(monster.slayerLevel) ? monster.slayerLevel : null)}`;

// The combat level of a monster page in sight, quietly behind its name ("lvl 206"), so Cave horror
// and Cave abomination are told apart without the pointer; nothing where it is not known.
const combatOf = (monster) => {
  const levels = monster.combatLevels;
  return Array.isArray(levels) && levels.length === 2 && levels.every(Number.isFinite) ? html`<span class="slayer-level">lvl ${levelsText(levels)}</span>` : '';
};

// The attributes of a monster page, where it has any ("undead, demon"); nothing for a monster
// that has none or whose attributes are not known.
const attributesOf = (monster) => (Array.isArray(monster.attributes) && monster.attributes.length > 0 ? html`<span class="slayer-attr">${monster.attributes.join(', ')}</span>` : '');

// Which monster of the task is being killed, as one row in the task card. Where the task has more
// than one, the user can say which: it decides which required items count and which page the
// wiki link opens; "Any" takes it back. Each names its combat level and its attributes where it
// has any, and its Slayer level under the pointer. Nothing for a task without monster pages (a
// boss task, an unknown name).
// Each position has an id, so the keyboard focus is found again on it once the view was shown anew.
function killingRow(task, picked) {
  const monsters = listOf(task.monsters).filter(isRecord);
  if (monsters.length === 0) return '';
  const label = html`<span class="task-fact-label">Killing</span>`;
  if (monsters.length === 1) {
    const [monster] = monsters;
    return html`<div class="slayer-killing">${label}<span class="slayer-monster" title="${levelsOf(monster)}">${monster.page}${combatOf(monster)}${attributesOf(monster)}</span></div>`;
  }
  return html`<div class="slayer-killing">${label}<div class="slayer-monsters" role="group" aria-label="Monster being killed"><button type="button" class="setup-seg" id="slayer-monster-any" data-action="slayer-monster" data-monster="" aria-pressed="${pressed(picked === null)}">Any</button>${monsters.map(
    (monster, i) =>
      html`<button type="button" class="setup-seg" id="slayer-monster-${i}" data-action="slayer-monster" data-monster="${monster.page}" aria-pressed="${pressed(picked !== null && monster.page === picked)}" title="${levelsOf(monster)}">${monster.page}${combatOf(monster)}${attributesOf(monster)}</button>`,
  )}</div></div>`;
}

// The SetupView on screen when it is the setup of the activity the task shows, built for the
// account the task is of; null while another one (an answer that came late) or none is held.
function shownSetup(data) {
  const view = data?.slayer;
  const task = activeTask(view);
  const setup = data?.setup;
  if (task === null || !isRecord(setup) || setup.accountId !== view.accountId || setup.activity?.id !== task.shown) return null;
  return setup;
}

// state: the view state. → the state of the setup panel: { now, expanded, inventoryTab, details,
// folds, market }. `details`: the setup is shown as the full list of its slot rows, not as the wiki draws
// it, and `folds` the folds that are open: choices the state shares with the Bosses view
// (fullListOf of setupPanel.js, fold.js), which hold for every task and every boss. `market`: the
// page asks where the character plays at the setup that is held back, and nowhere else.
function panelState(state) {
  return { now: state.now, expanded: state.expanded, inventoryTab: state.inventoryTab, details: fullListOf(state), folds: openFolds(state), market: state };
}

// The setup of the task, or the line that it could not be built. The panel is drawn without the
// switch "I am on a Slayer task for this boss": here the account's own task decides.
function setupCard(data, state) {
  const setup = shownSetup(data);
  const content = data.setupFailed === true
    ? html`<div class="note-box">${SETUP_FAILED}</div>`
    : setup === null ? '' : setupPanel({ ...setup, taskSwitch: false }, panelState(state));
  return content === '' ? '' : html`<section class="card"><div class="card-header"><div class="card-title">Setup</div></div>${content}</section>`;
}

// Whether Getting there is asked for a task: one with an activity GearScape has data for. A boss
// task's activity is its boss (D23).
const travelsTo = (task) => isText(task?.activityId) && task.activityId !== UNKNOWN_TASK && TRAVEL_ACTIVITY.test(task.activityId);

// The TravelView on screen when it is the one of the task's activity, built for the account the
// task is of; null while another one (an answer that came late) or none is held.
function shownTravel(data) {
  const view = data?.slayer;
  const task = activeTask(view);
  const travel = data?.travel;
  if (task === null || !isRecord(travel) || travel.accountId !== view.accountId || travel.subject?.id !== task.activityId) return null;
  return travel;
}

// Where the task's monsters are and the ways there (components/gettingThere.js), following the
// monster picked in the row "Killing", or the line that it could not be shown; nothing while no
// view of the task is held.
function travelCard(data, state) {
  return gettingThere(shownTravel(data), { now: state.now, open: isRecord(state.travelOpen) ? state.travelOpen : {}, folds: openFolds(state) }, { failed: data.travelFailed === true });
}

// The setup of the task shown and the ways to the task's monsters are asked for side by side, each
// in its own try: one that cannot be built must not take the other, or the task card, with it.
async function setupFor(api, task, picked) {
  if (!isText(task.shown)) return { setup: null, setupFailed: false };
  try {
    // No variant is sent: the choice the account stored selects it.
    const setup = await api.setup.get(task.shown, null, { monster: picked });
    // A paid boss while locked: the engine answers { locked: true } and the page shows the nudge.
    if (isRecord(setup) && setup.locked === true) return { setup: null, setupFailed: false, locked: true };
    return { setup, setupFailed: false };
  } catch (error) {
    // A setup that cannot be built must not take the task with it: the card stays, and says
    // the setup could not be shown. The error is in the log.
    console.error(`The setup "${task.shown}" of the Slayer task could not be loaded:`, error);
    return { setup: null, setupFailed: true };
  }
}

async function travelFor(api, task, picked) {
  if (!travelsTo(task)) return {};
  try {
    const travel = await api.travel.get(task.activityId, { monster: picked });
    if (isRecord(travel) && travel.locked === true) return { travel: null, travelFailed: false, locked: true };
    return { travel, travelFailed: false };
  } catch (error) {
    console.error(`Getting there for the Slayer task "${task.activityId}" could not be loaded:`, error);
    return { travel: null, travelFailed: true };
  }
}

function forgetSetupState(state) {
  for (const field of ['expanded', 'inventoryTab', ...MARKET_FIELDS]) delete state[field];
}

const view = {
  id: 'slayer',
  title: 'Slayer',
  // The setups are built from the wiki datasets, so they change when those arrive. A new task
  // arrives with the account, which every view is loaded again for.
  reloadOn: ['data-status'],

  // What its entry of the navigation merges into its state.
  home: closedMarket,

  // Resolves to { slayer: SlayerView|null, setup: SetupView|null, setupFailed: boolean } and, for
  // a task Getting there answers for, { travel: TravelView|null, travelFailed: boolean }. slayer
  // is null while no account is active; setup is asked for only for a task that has one, as the
  // activity the task shows, with the monster picked for it; travel for the task's own activity
  // (a boss task's boss), with the same monster, beside it; setupFailed and travelFailed say that
  // asking for one threw.
  async load(api, state) {
    const slayer = await api.slayer.get();
    // The view state lives for the session. It is tied to an account and a task here: the
    // monster picked, the rows expanded and the inventory tab of one task are gone before
    // anything is asked for the next, or for another account.
    const accountId = isRecord(slayer) && isText(slayer.accountId) ? slayer.accountId : null;
    const taskName = isRecord(slayer) && isRecord(slayer.task) && isText(slayer.task.name) ? slayer.task.name : null;
    if (state.accountId !== accountId || state.taskName !== taskName) {
      for (const field of TASK_FIELDS) delete state[field];
      state.accountId = accountId;
      state.taskName = taskName;
    }
    const task = activeTask(slayer);
    if (task === null) return { slayer, setup: null, setupFailed: false };
    const picked = pickedOf(task, state);
    const [setup, travel] = await Promise.all([setupFor(api, task, picked), travelFor(api, task, picked)]);
    // locked is set when either answer was the engine's { locked: true }; it is absent otherwise.
    const locked = setup.locked === true || travel.locked === true;
    const { locked: _setupLocked, ...setupRest } = setup;
    const { locked: _travelLocked, ...travelRest } = travel;
    return { slayer, ...setupRest, ...travelRest, ...(locked ? { locked: true } : {}) };
  },

  // state: { now, accountId?, taskName?, monster?: page, expanded?, inventoryTab?,
  //          shared?: { setupDetails?: boolean } }
  // A `monster` that is no monster page of the task is treated as not set.
  render(data, state) {
    const slayer = data?.slayer ?? null;
    if (!isRecord(slayer)) return connectPointer(NO_ACCOUNT_TEXT);
    const task = activeTask(slayer);
    const picked = pickedOf(task, state);
    return html`<div class="stack">
      ${slayerNotice(slayer)}
      ${taskCard(slayer, state.now, { wiki: task === null ? null : wikiLink(task, picked), after: task === null ? '' : html`${killingRow(task, picked)}${choicesRow(task)}` })}
      ${task === null ? '' : data.locked === true ? unlockNudge('The boss helper') : html`${travelCard(data, state)}${setupCard(data, state)}`}
    </div>`;
  },

  actions: {
    // The mode is a setting of the app: it holds for every setup and every account. The view
    // is shown again even when saving failed, as the main process keeps the change for the session.
    async 'setup-mode'(ctx, dataset) {
      if (!SETUP_MODES.some(([mode]) => mode === dataset.mode)) return;
      try {
        await ctx.api.settings.set({ setupMode: dataset.mode });
      } finally {
        await ctx.reload();
      }
    },

    // Stores the variant as the account's choice for the activity the task shows. Nothing of it
    // is kept here.
    async 'setup-variant'(ctx, dataset) {
      const setup = shownSetup(ctx.data);
      if (setup === null || !isText(dataset.variant)) return;
      try {
        await ctx.api.setup.choose(setup.activity.id, dataset.variant, setup.accountId);
      } finally {
        forgetSetupState(ctx.state);
        // A setup chosen from "More setups" stands in the row now: the list has done its work.
        if (foldOpen(ctx.state, 'setups')) setFold(ctx.state, 'setups', false);
        await ctx.reload();
      }
    },

    // The switch "Panel | List": the setup as the full list of its slot rows, or as the wiki draws
    // it. The choice is shared with the Bosses view, for the session (`state.shared`).
    'setup-details'(ctx, dataset) {
      toggleFullList(ctx.state, dataset?.show);
      return ctx.reload();
    },

    // Opens or closes a slot: a worn one, or the list of the two-handed or the special-attack
    // weapons, which the doll opens as slots of their own.
    'setup-toggle'(ctx, dataset) {
      const { state } = ctx;
      if (!GEAR_SLOTS.includes(dataset.slot)) return undefined;
      const expanded = isRecord(state.expanded) ? state.expanded : {};
      state.expanded = { ...expanded, [dataset.slot]: expanded[dataset.slot] !== true };
      return ctx.reload();
    },

    // "I can't use this": adds the item to the marks of the account the setup was built for,
    // unless it is marked already.
    async 'setup-unusable'(ctx, dataset) {
      const setup = shownSetup(ctx.data);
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

    // The switch "Wilderness risk mode" of the setup of a task from Krystilia: a setting of the
    // app, kept for the activity the task shows (its own, or the boss chosen for it), as the Bosses
    // view keeps it for a boss. The view is shown again even when saving failed (toggleRiskMode).
    'setup-risk'(ctx) {
      return toggleRiskMode(ctx, shownSetup(ctx.data));
    },

    // "Copy to RuneLite" of the setup on screen (copySetup.js).
    'setup-copy'(ctx, dataset) {
      return copySetup(ctx, shownSetup(ctx.data), dataset.format);
    },

    // Shows another of the setups the task offers, stored for the account and the task. Only a
    // choice of the task on screen is sent. What was expanded belonged to the setup before.
    async 'slayer-choose'(ctx, dataset) {
      const slayer = ctx.data?.slayer;
      const task = activeTask(slayer);
      if (task === null || !listOf(task.choices).some((choice) => isRecord(choice) && choice.id === dataset.choice)) return;
      try {
        await ctx.api.slayer.choose(dataset.choice, slayer.accountId);
      } finally {
        forgetSetupState(ctx.state);
        await ctx.reload();
      }
    },

    // A monster of the row "Killing", or "Any" (an empty page) to take it back.
    'slayer-monster'(ctx, dataset) {
      const task = activeTask(ctx.data?.slayer);
      if (task === null || typeof dataset.monster !== 'string') return undefined;
      if (dataset.monster === '') delete ctx.state.monster;
      else if (pickedOf(task, { monster: dataset.monster }) !== null) ctx.state.monster = dataset.monster;
      else return undefined;
      return ctx.reload();
    },

    // Getting there of the task: the other ways of a place, and "I have this" (gettingThere.js).
    ...travelActions((ctx) => shownTravel(ctx.data)),
    ...QUESTION_ACTIONS,
  },

  inputs: {},

  // What a smoke run does once the view is on screen: for a task with monsters to pick, the first
  // of them, the other ways of the first place of Getting there, which follows it, opened (the page
  // must then show a way, else one line is logged, which fails the run) and closed, and the pick
  // taken back; for a task with a setup, the setup from the bank with the weapon row expanded and
  // as the wiki recommends it, then as the full list and as the wiki draws it again; for a task
  // that offers choices, the second of them and then the first again. getContext() gives the
  // handler context of the moment; it is read again after every step, because every step loads
  // the view anew.
  async smoke(getContext) {
    const monsters = listOf(activeTask(getContext().data?.slayer)?.monsters).filter((monster) => isRecord(monster) && isText(monster.page));
    if (monsters.length > 1) {
      const where = `the Slayer view with "${monsters[0].page}" picked`;
      await view.actions['slayer-monster'](getContext(), { monster: monsters[0].page });
      if (drawnPlaces(shownTravel(getContext().data)).length > 0) {
        await view.actions['travel-place'](getContext(), { place: '0' });
        smokeSeesWay(getContext(), where);
        await view.actions['travel-place'](getContext(), { place: '0' });
      } else smokeNoWay(where);
      await view.actions['slayer-monster'](getContext(), { monster: '' });
    }
    if (shownSetup(getContext().data) !== null) {
      const steps = [
        ['setup-mode', { mode: 'bank' }],
        ['setup-toggle', { slot: 'weapon' }],
        ['setup-mode', { mode: 'recommended' }],
        ['setup-mode', { mode: 'bank' }],
        ['setup-details', {}],
        ['setup-details', {}],
      ];
      for (const [action, dataset] of steps) await view.actions[action](getContext(), dataset);
    }
    const choices = listOf(activeTask(getContext().data?.slayer)?.choices).filter(isRecord);
    if (choices.length < 2) return;
    for (const choice of [choices[1], choices[0]]) await view.actions['slayer-choose'](getContext(), { choice: choice.id });
  },
};

export default view;
