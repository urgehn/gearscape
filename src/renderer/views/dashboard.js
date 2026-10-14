// Dashboard: the view the app opens with. Who the active account is, its current Slayer task
// with the way to the setup, and the bosses it is ready for (amendment 11.8). It has no call of
// its own (plan D23): it asks the three the Account, Slayer and Bosses views ask, and shows a
// part of each, drawn as those views draw it: the task card of the Slayer view, the rows and the
// notice of the Bosses view. Every sentence about the account is a reason of the catalogue.
import '../styles/blocks.css';
import '../styles/account.css';
import '../styles/bosses.css';
import '../styles/dashboard.css';
import { formatNumber } from '../../shared/format.js';
import { bossPortrait } from '../components/bossPortrait.js';
import { emptyState } from '../components/emptyState.js';
import { quietReasonLine } from '../components/reasonLine.js';
import { taskCard } from '../components/taskCard.js';
import { html } from '../html.js';
import { modeBadge } from './account.js';
import { listNotices, openBossPatch } from './bosses.js';
import { slayerNotice } from './slayer.js';

const NO_ACCOUNT_TEXT = 'Your account, its Slayer task and the bosses it is ready for are shown here once an account is detected or added.';
const READY_TITLE = 'Ready bosses';
// The line where no boss of the list is ready. "None is ready" is said only of a list whose
// every row is known: a row that is not known may be ready (unknown is never turned into no).
const NONE_READY = 'No boss is ready yet.';
const READY_NOT_KNOWN = 'Which bosses are ready is not known yet.';
const READY_WAITS_FOR_DATA = 'Which bosses are ready is not known yet: the wiki data has not arrived.';
const someNotKnown = (count) => `No boss is known to be ready yet. For ${count === 1 ? '1 boss' : `${formatNumber(count)} bosses`} it is not known.`;
const SLAYER_FAILED = 'The Slayer task could not be shown because of an error in GearScape. The rest of the page is not affected.';
const LIST_FAILED = 'The ready bosses could not be shown because of an error in GearScape. The rest of the page is not affected.';

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';

// A view model of the account on screen: one that was answered for another account (an answer of
// the moment another one became active) is not shown. The next load brings the right one.
const ofAccount = (view, accountId) => (isRecord(view) && view.accountId === accountId ? view : null);

// The rows of the list whose state is ready, in the order the main process sent them: by state,
// then by ladder tier from Easy up, then by name. That is not the order the Bosses view is set
// to: a short list of what to fight next reads best from the easiest up.
const readyRows = (list) => listOf(list?.rows).filter((row) => isRecord(row) && row.state === 'ready');

// Name, mode, combat level and total level. A level that is not known is a dash, never 0.
function header(account, derived) {
  const name = isText(account.rsn) ? account.rsn : 'Unnamed account';
  const initial = isText(account.rsn) ? [...account.rsn][0].toUpperCase() : '?';
  const combat = Number.isInteger(derived?.combatLevel) ? html`<span>${derived.combatLevel}</span>` : html`<span class="unknown">${formatNumber(null)}</span>`;
  return html`<div class="profile-header-card dash-header">
    <div class="profile-avatar-big">${initial}</div>
    <div class="profile-main">
      <div class="profile-name-big">${name} ${modeBadge(account.mode)}</div>
      <div class="profile-combat">Combat level: ${combat}</div>
    </div>
    <div class="profile-total"><div class="stat-val gold">${formatNumber(derived?.totalLevel)}</div><div class="stat-label">Total level</div></div>
  </div>`;
}

// Whether a task is shown without a tier: one the account has, read while wiki data it needs was
// missing (plan D35). Its card has no tier and no way to a setup, and the notice says why.
const withoutTier = (view) => view.state === 'task' && isRecord(view.task) && !isText(view.task.activityId);

// The task card, with the button that opens the setup of a task that has one; above it, for a
// task that has no tier for want of wiki data, the notice of the Slayer view.
function taskPart(data, accountId, now) {
  if (data.slayerFailed === true) return html`<div class="note-box">${SLAYER_FAILED}</div>`;
  const view = ofAccount(data.slayer, accountId);
  if (view === null) return '';
  return html`${withoutTier(view) ? slayerNotice(view) : ''}${taskCard(view, now, { setupButton: true })}`;
}

// One ready boss: RuneLite's icon of it on the small tile of the boss list (the wiki's picture
// for a boss without one), its name, its ladder tier among the tags as the list has it, the
// sentence of its state with the quiet mark of its source, as a line of the list has it, and the
// button of the Bosses view, which opens it there.
function readyRow(row, now) {
  return html`<section class="boss-row"><div class="boss-head">${bossPortrait(row)}<span class="boss-name">${row.name}</span><span class="boss-tags">${
    isText(row.tier) ? html`<span class="badge badge-blue">${row.tier}</span>` : ''
  }</span><span class="boss-actions"><button type="button" class="btn btn-sm" data-action="open-ready-boss" data-boss="${row.key}">${
    row.hasSetup === true ? 'Setup' : 'Details'
  }</button></span></div>${quietReasonLine(row.stateReason, now)}</section>`;
}

// What is said where no boss is ready: that none is, where every row is known; that it is not
// known, where wiki data is missing or no row is known; else how many are not known.
function noneReadyLine(list) {
  const rows = listOf(list?.rows).filter(isRecord);
  const unknown = rows.filter((row) => row.state === 'unknown').length;
  if (listOf(list?.missing).length > 0) return READY_WAITS_FOR_DATA;
  if (unknown === 0) return NONE_READY;
  return unknown === rows.length ? READY_NOT_KNOWN : someNotKnown(unknown);
}

// The bosses the account is ready for, under the notice of the Bosses view where wiki data is
// missing; where none is ready, the line of noneReadyLine().
function readyPart(data, accountId, now) {
  const head = html`<div class="card-header"><div class="card-title">${READY_TITLE}</div></div>`;
  if (data.listFailed === true) return html`<section class="card dash-ready">${head}<div class="note-box">${LIST_FAILED}</div></section>`;
  const list = ofAccount(data.list, accountId);
  if (list === null) return '';
  const rows = readyRows(list);
  return html`<section class="card dash-ready">${head}${listNotices(list)}${
    rows.length === 0 ? html`<div class="ready-none">${noneReadyLine(list)}</div>` : html`<div class="ready-bosses">${rows.map((row) => readyRow(row, now))}</div>`
  }</section>`;
}

// What one of the three calls answers, or null with `failed` set when it threw. A part that
// cannot be loaded must not take the others with it: the Dashboard is the first view.
async function part(call, what) {
  try {
    return { value: await call(), failed: false };
  } catch (error) {
    console.error(`The Dashboard could not load the ${what}:`, error);
    return { value: null, failed: true };
  }
}

export default {
  id: 'dashboard',
  title: 'Dashboard',
  // The ready bosses are built from the wiki datasets; the age of the task is that of the sync.
  reloadOn: ['data-status', 'sync-status'],

  // Resolves to { account: { account, derived } | null, slayer: SlayerView|null,
  // list: BossListView|null, slayerFailed: boolean, listFailed: boolean }. slayer and list are
  // null while no account is active, and where asking for them threw (the flag then says so).
  // The account is the root of the page: without it the load fails as a whole.
  async load(api) {
    const [account, slayer, list] = await Promise.all([
      api.account.get(),
      part(() => api.slayer.get(), 'Slayer task'),
      part(() => api.bosses.list(), 'boss list'),
    ]);
    return { account, slayer: slayer.value, list: list.value, slayerFailed: slayer.failed, listFailed: list.failed };
  },

  // state: { now }
  render(data, state) {
    const active = data?.account;
    if (!isRecord(active) || !isRecord(active.account)) {
      return emptyState(
        'No account',
        NO_ACCOUNT_TEXT,
        html`<button type="button" class="btn" data-action="nav" data-view="account">Go to Account</button>`,
      );
    }
    const accountId = active.account.id;
    return html`<div class="stack">
      ${header(active.account, active.derived)}
      ${taskPart(data, accountId, state.now)}
      ${readyPart(data, accountId, state.now)}
    </div>`;
  },

  actions: {
    // "Setup" or "Details" of a ready boss: the Bosses view with that boss open, for the account
    // the list was of. Only a ready boss of the list on screen is opened.
    'open-ready-boss'(ctx, dataset) {
      const { list } = ctx.data ?? {};
      const row = readyRows(isRecord(list) ? list : null).find((candidate) => isText(dataset.boss) && candidate.key === dataset.boss);
      if (row === undefined) return undefined;
      return ctx.navigate('bosses', openBossPatch(list.accountId, row.key));
    },
  },

  inputs: {},
};
