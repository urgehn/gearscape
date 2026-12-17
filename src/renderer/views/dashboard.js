// Dashboard: the view the app opens with, which answers "what now". The current Slayer task in
// one line with the way to its setup, the first five of the next steps with the way to all of them
// (the stage 3b part 1 plan, D23), and the six most useful bosses the account is ready for with the
// way to all of them (amendment 11.8). Who the account is stands in the chip of the sidebar. It has
// no call of its own (plan D23): it asks the calls the Account, Slayer, Next steps and Bosses views
// ask, and shows a part of each, drawn as those views draw it: the task of the task card, the rows of
// Next steps, the rows and the notice of the Bosses view. Every sentence about the account is a reason of the catalogue. While no
// account is shown it is the first start: how to get connected.
import '../styles/blocks.css';
import '../styles/account.css';
import '../styles/bosses.css';
import '../styles/dashboard.css';
import { BUILD } from '../../shared/build.js';
import { LADDER_TIERS } from '../../shared/bosses/ladder.js';
import { formatNumber } from '../../shared/format.js';
import { effectiveFavourites } from '../../shared/playstyle/favourites.js';
import { DASHBOARD_SHOWN } from '../../shared/progress/rank.js';
import { FOCUS_STATE_REASON, reason, reasonSentence } from '../../shared/setup/reasons.js';
import { newsCard } from '../components/appVersion.js';
import { bossFacts, openButton } from '../components/bossRow.js';
import { oldestStale, staleChip } from '../components/freshnessChip.js';
import { focusColdStart } from '../components/focusColdStart.js';
import { getConnected } from '../components/getConnected.js';
import { goalRow } from '../components/goalRow.js';
import { quietReasonLine, quietReasonList } from '../components/reasonLine.js';
import { taskStrip } from '../components/taskCard.js';
import { html, raw } from '../html.js';
import { modeLabel } from './account.js';
import { addAccount, rsnInput } from './addAccount.js';
import { sortName } from './bossSearch.js';
import { listNotices, openBossPatch, readyListPatch, stateBadge } from './bosses.js';
import { nextGoalPatch, nextListPatch } from './next.js';
import { slayerNotice } from './slayer.js';

const FAV_TITLE = 'Favorites';
const READY_TITLE = 'Ready bosses';
// How many ready bosses the Dashboard shows; the rest are a click away, in the Bosses view.
export const READY_SHOWN = 6;
// The line where no boss of the list is ready. "None is ready" is said only of a list whose
// every row is known: a row that is not known may be ready (unknown is never turned into no).
const NONE_READY = 'No boss is ready yet.';
const READY_NOT_KNOWN = 'Which bosses are ready is not known yet.';
const READY_WAITS_FOR_DATA = 'Which bosses are ready is not known yet: the wiki data has not arrived.';
const someNotKnown = (count) => `No boss is known to be ready yet. For ${count === 1 ? '1 boss' : `${formatNumber(count)} bosses`} it is not known.`;
const SLAYER_FAILED = 'The Slayer task could not be shown because of an error in GearScape. The rest of the page is not affected.';
const LIST_FAILED = 'The ready bosses could not be shown because of an error in GearScape. The rest of the page is not affected.';
const NEXT_TITLE = 'Next steps';
const ALL_NEXT = 'All next steps';
const NEXT_FAILED = 'The next steps could not be shown because of an error in GearScape. The rest of the page is not affected.';

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';

// A view model of the account on screen: one that was answered for another account (an answer of
// the moment another one became active) is not shown. The next load brings the right one.
const ofAccount = (view, accountId) => (isRecord(view) && view.accountId === accountId ? view : null);

// The order of the ready bosses, said under the title of their card.
const ORDER_LINE = 'Hardest you are ready for first';
// Names as the boss list sorts them: in English, without regard to case or accents, without a
// leading "The" (views/bossSearch.js).
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const nameKey = (row) => sortName(isText(row.name) ? row.name : String(row.key ?? ''));
// The place of a boss's ladder tier from the top: Grandmaster first, a boss the ladder does not
// list last.
const tierFromTop = (row) => (LADDER_TIERS.includes(row.tier) ? LADDER_TIERS.length - 1 - LADDER_TIERS.indexOf(row.tier) : LADDER_TIERS.length);
const gpOf = (row) => (Number.isFinite(row.guide?.gpPerHour) ? row.guide.gpPerHour : null);
// The higher rate first; a rate that is not known after every one that is.
function byRate(a, b) {
  const [x, y] = [gpOf(a), gpOf(b)];
  if (x === y) return 0;
  if (x === null || y === null) return x === null ? 1 : -1;
  return y - x;
}

// rows: ready rows of the boss list. → a new list of them, the most useful first (the user's
// decision of 2026-10-14; look and motion §9 had left it open): a boss whose Slayer task the
// account has now (onTask true; a task that is not known is none), then the highest ladder tier
// the account is ready for, then the wiki guide's gp per hour, highest first, a rate that is not
// known last, then the name.
export function readyOrder(rows) {
  return [...rows].sort((a, b) =>
    Number(b.onTask === true) - Number(a.onTask === true)
    || tierFromTop(a) - tierFromTop(b)
    || byRate(a, b)
    || collator.compare(nameKey(a), nameKey(b)));
}

// The rows of the list whose state is ready, in the order of readyOrder(): the one place that
// decides which few the Dashboard shows.
const readyRows = (list) => readyOrder(listOf(list?.rows).filter((row) => isRecord(row) && row.state === 'ready'));

// Whether a task is shown without a tier: one the account has, read while wiki data it needs was
// missing (plan D35). Its line has no way to a setup, and the notice says why.
const withoutTier = (view) => view.state === 'task' && isRecord(view.task) && !isText(view.task.activityId);

// The task in one line, with the button that opens the setup of a task that has one; above it,
// for a task that has no tier for want of wiki data, the notice of the Slayer view.
function taskPart(data, accountId, now) {
  // Fails closed: only an explicit true shows a paid boss task's setup button.
  const unlocked = data.unlocked === true;
  if (data.slayerFailed === true) return html`<div class="note-box">${SLAYER_FAILED}</div>`;
  const view = ofAccount(data.slayer, accountId);
  if (view === null) return '';
  return html`${withoutTier(view) ? slayerNotice(view) : ''}${taskStrip(view, now, unlocked)}`;
}

// The focus in one line: its title, how many things there are to do (or, for a focus that is ready,
// set up, done or gone, one sentence from the shared reason catalogue — the identical wording the
// next-steps Focus section uses; a focus that needs an answer says its own catalogue sentence too), the chip of the oldest critical data when it is old, and the two
// ways to the plan. The cold-start invitation where the account has no focus; nothing where
// the account has no answer at all.
export function focusPart(data, accountId, now) {
  const next = ofAccount(data.next, accountId);
  if (next == null) return '';
  const focus = next.focus;
  if (focus == null) return focusColdStart();
  const code = FOCUS_STATE_REASON[focus.state] ?? (focus.state === 'needs-input' ? 'FOCUS_NEEDS_INPUT' : undefined);
  const count = Number.isFinite(focus.doNextCount) ? focus.doNextCount : 0;
  const status = code ? reasonSentence(reason(code), { now }) : `${formatNumber(count)} ${count === 1 ? 'step' : 'steps'} to do`;
  const stale = oldestStale(focus.freshness, now);
  return html`<section class="card dash-focus"><span class="dash-focus-title">${focus.title}</span><span class="dash-focus-status">${status}</span>${
    stale === null ? '' : staleChip(stale, now)
  }<button type="button" class="btn btn-sm" data-action="show-next">Open plan</button><button type="button" class="btn btn-sm" data-action="show-next">Change</button></section>`;
}

// The steps of a NextStepsView the Dashboard shows: the first five of its first ten (top), in that
// order, each the row of its group. The Slayer task is the strip's, and no step of "State not known"
// is among the ten.
export function firstSteps(next) {
  const byId = new Map(listOf(next?.groups).flatMap((group) => listOf(group?.goals)).filter(isRecord).map((goal) => [goal.id, goal]));
  return listOf(next?.top).map((id) => byId.get(id)).filter((goal) => goal !== undefined).slice(0, DASHBOARD_SHOWN);
}

// The first steps as rows of Next steps, each of which opens its page there, and the way to all of
// them; where none stands to do, what that view says instead (the sync gives no quest states,
// nothing to suggest), quietly.
function nextPart(data, accountId, now) {
  const failed = data.nextFailed === true;
  const head = html`<div class="card-header"><div class="card-title">${NEXT_TITLE}</div>${
    failed ? '' : html`<button type="button" class="btn btn-sm" data-action="show-next">${ALL_NEXT}</button>`
  }</div>`;
  if (failed) return html`<section class="card dash-next">${head}<div class="note-box">${NEXT_FAILED}</div></section>`;
  const next = ofAccount(data.next, accountId);
  if (next === null) return '';
  const steps = firstSteps(next);
  return html`<section class="card dash-next">${head}${
    steps.length > 0 ? html`<div class="goal-rows">${steps.map((goal) => goalRow(goal, now))}</div>` : quietReasonList(next.notes, now)
  }</section>`;
}

// One ready boss: RuneLite's icon of it on the small tile of the boss list (the wiki's picture
// for a boss without one) and its name, which together open it in the Bosses view, its ladder
// tier among the tags as the list has it, its kill count and how much of the gear the bank fills
// (each with its sentence on a card, as in the list), and the sentence of its state with the quiet
// mark of its source, as a line of the list has it.
function readyRow(row, now) {
  const { facts, cards } = bossFacts(row, now, ['kc', 'gear']);
  return html`<section class="boss-row"><div class="boss-head">${openButton(row, 'open-ready-boss')}<span class="boss-tags">${
    isText(row.tier) ? html`<span class="badge badge-blue">${row.tier}</span>` : ''
  }</span>${facts}</div>${quietReasonLine(row.stateReason, now)}${cards}</section>`;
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

// The first bosses the account is ready for, under the notice of the Bosses view where wiki data
// is missing, and the way to all of them in the Bosses view; where none is ready, the line of
// noneReadyLine().
function readyPart(data, accountId, now) {
  const list = data.listFailed === true ? null : ofAccount(data.list, accountId);
  const rows = readyRows(list);
  const all = rows.length > READY_SHOWN
    ? html`<button type="button" class="btn btn-sm" data-action="show-ready">All ${formatNumber(rows.length)} ready</button>`
    : '';
  const title = html`<div class="card-title">${READY_TITLE}</div>`;
  const head = (titled) => html`<div class="card-header">${titled}${all}</div>`;
  if (data.listFailed === true) return html`<section class="card dash-ready">${head(title)}<div class="note-box">${LIST_FAILED}</div></section>`;
  if (list === null) return '';
  // The order is said, quietly, where there are bosses to stand in it.
  const ordered = rows.length === 0 ? title : html`<div>${title}<div class="card-sub">${ORDER_LINE}</div></div>`;
  return html`<section class="card dash-ready">${head(ordered)}${listNotices(list)}${
    rows.length === 0
      ? html`<div class="ready-none">${noneReadyLine(list)}</div>`
      : html`<div class="ready-bosses">${rows.slice(0, READY_SHOWN).map((row) => readyRow(row, now))}</div>`
  }</section>`;
}

// One starred boss: its portrait and name open it in the Bosses view (as a ready boss does, but
// whatever its state), its state and its ladder tier among the tags, its kill count and gear fill
// as figures, and the sentence of its state. Unlike the ready card it shows the state badge, as a
// favorite may be ready, locked or not known.
function favRow(row, now) {
  const { facts, cards } = bossFacts(row, now, ['kc', 'gear']);
  return html`<section class="boss-row"><div class="boss-head">${openButton(row, 'open-fav-boss')}<span class="boss-tags">${stateBadge(row.state)}${
    isText(row.tier) ? html`<span class="badge badge-blue">${row.tier}</span>` : ''
  }</span>${facts}</div>${quietReasonLine(row.stateReason, now)}${cards}</section>`;
}

// The bosses the player starred (the active account's manual.playstyle.favourites, falling back to
// the legacy global list), in the order they were starred, each a click from its page. Nothing where
// none is starred, or the list is not loaded, or no starred key still names a row of the list (a boss
// dropped from the catalogue). The quick way back to a boss the player fights often, above the ready
// bosses.
function favoritesPart(data, accountId, now) {
  const list = data.listFailed === true ? null : ofAccount(data.list, accountId);
  if (list === null) return '';
  const ps = data.account?.account?.manual?.playstyle;
  const keys = effectiveFavourites(ps?.favourites, data.settings?.favoriteBosses, ps?.favouritesSeeded === true);
  if (keys.length === 0) return '';
  const byKey = new Map(listOf(list.rows).filter(isRecord).map((row) => [row.key, row]));
  const rows = keys.map((key) => byKey.get(key)).filter((row) => row !== undefined);
  if (rows.length === 0) return '';
  return html`<section class="card dash-fav"><div class="card-header"><div class="card-title">${FAV_TITLE}</div></div><div class="ready-bosses">${rows.map((row) => favRow(row, now))}</div></section>`;
}

// The views a quick-card may open: a fixed list, so a forged data-view opens nothing.
const QUICK = [
  ['bosses', 'Bosses', 'What you are ready for and what to bring.', '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>'],
  ['next', 'Next steps', 'The best things to do next on this account.', '<path d="M5 12h14M13 6l6 6-6 6"/>'],
  ['playstyle', 'Playstyle', 'Bosses that fit how you play.', '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>'],
  ['quests', 'Quests', 'Which quests are done and which are open.', '<path d="M6 4h12v16H6zM9 9h6M9 13h6"/>'],
  ['upgrades', 'Upgrades', 'The gear that would help most.', '<path d="M12 19V5M6 11l6-6 6 6"/>'],
];
const QUICK_VIEWS = QUICK.map(([view]) => view);

const plural = (count, one, many) => `${formatNumber(count)} ${count === 1 ? one : many}`;

// The hero: who the page is of, one line of what it is for, and the way to the main view.
function heroPart(active) {
  const name = isText(active.account.rsn) ? active.account.rsn : 'your account';
  return html`<section class="home-hero"><h1 class="hero-title">${name}</h1><p class="hero-desc">What to do next, and which bosses you are ready for.</p><div class="hero-actions"><button type="button" class="btn btn-primary" data-action="open-view" data-view="next">Next steps</button><button type="button" class="btn" data-action="open-view" data-view="bosses">Bosses</button></div></section>`;
}

// The status strip, from what the page has already loaded: the mode of the account, how many
// bosses are ready, how many steps stand. A count that is not loaded is left out.
function statusPart(data, active, accountId) {
  const items = [];
  if (isText(active.account.mode)) items.push(html`<span class="dsb-item"><span class="dsb-dot dsb-dot-ok"></span>${modeLabel(active.account.mode)}</span>`);
  const list = data.listFailed === true ? null : ofAccount(data.list, accountId);
  if (list !== null) items.push(html`<span class="dsb-item">${plural(readyRows(list).length, 'boss ready', 'bosses ready')}</span>`);
  const next = data.nextFailed === true ? null : ofAccount(data.next, accountId);
  if (next !== null) items.push(html`<span class="dsb-item">${plural(firstSteps(next).length, 'next step', 'next steps')}</span>`);
  return html`<div class="dev-status-bar">${items.map((item, index) => html`${index > 0 ? html`<span class="dsb-sep"></span>` : ''}${item}`)}</div>`;
}

// The quick-cards: one button per main view.
function quickPart() {
  return html`<div class="section-header"><div class="section-title">Jump to</div><div class="section-desc">Jump straight to the main screens.</div></div><div class="quick-grid">${QUICK.map(([view, title, desc, icon]) =>
    html`<button type="button" class="quick-card" data-action="open-view" data-view="${view}"><svg class="qc-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${raw(icon)}</svg><span class="qc-title">${title}</span><span class="qc-desc">${desc}</span></button>`)}</div>`;
}

// What one call answers, or null with `failed` set when it threw. A part that cannot be loaded
// must not take the others with it: the Dashboard is the first view.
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
  // The ready bosses are built from the wiki datasets; the age of the task is that of the sync,
  // and the steps of a first start follow what sync finds.
  reloadOn: ['data-status', 'sync-status'],

  // Resolves to { account: { account, derived } | null, slayer: SlayerView|null,
  // list: BossListView|null, slayerFailed: boolean, listFailed: boolean, next: NextStepsView|null,
  // nextFailed: boolean, sync: SyncState|null, datasets: DatasetStatus[]|null,
  // settings: Settings|null }. slayer, list and next are null while no account is active, and
  // where asking for them threw (the flag then says so). sync, the datasets
  // and the settings (how many accounts are hidden) are for the card of a first start, null where
  // they could not be asked for. The account is the root of the page: without it the load fails
  // as a whole.
  async load(api) {
    const [account, slayer, list, next, sync, datasets, settings, license] = await Promise.all([
      api.account.get(),
      part(() => api.slayer.get(), 'Slayer task'),
      part(() => api.bosses.list(), 'boss list'),
      part(() => api.progress.next(), 'next steps'),
      part(() => api.accounts.state(), 'sync state'),
      part(() => api.data.status(), 'state of the wiki data'),
      part(() => api.settings.get(), 'settings'),
      part(() => api.license.get(), 'license'),
    ]);
    return {
      account,
      slayer: slayer.value,
      list: list.value,
      slayerFailed: slayer.failed,
      listFailed: list.failed,
      next: next.value,
      nextFailed: next.failed,
      sync: sync.value,
      datasets: datasets.value,
      settings: settings.value,
      unlocked: license.value?.unlocked === true,
    };
  },

  // state: { now, rsn?, adding?, addError? }
  render(data, state) {
    const active = data?.account;
    if (!isRecord(active) || !isRecord(active.account)) {
      // Where every account is hidden from GearScape, the card says so, with the way to them.
      const hidden = Array.isArray(data?.settings?.hiddenAccountIds) ? data.settings.hiddenAccountIds.length : 0;
      return html`<div class="stack">${newsCard(data?.settings)}${getConnected({ sync: data?.sync ?? null, datasets: data?.datasets ?? null, hidden }, state)}</div>`;
    }
    const accountId = active.account.id;
    return html`<div class="stack">
      ${newsCard(data.settings)}
      ${heroPart(active)}
      ${statusPart(data, active, accountId)}
      ${taskPart(data, accountId, state.now)}
      ${focusPart(data, accountId, state.now)}
      ${quickPart()}
      ${favoritesPart(data, accountId, state.now)}
      <div class="two-col">${nextPart(data, accountId, state.now)}${readyPart(data, accountId, state.now)}</div>
    </div>`;
  },

  actions: {
    // The name of a ready boss: the Bosses view with that boss open, for the account the list was
    // of. Only a ready boss of the list on screen is opened.
    'open-ready-boss'(ctx, dataset) {
      const { list } = ctx.data ?? {};
      const row = readyRows(isRecord(list) ? list : null).find((candidate) => isText(dataset.boss) && candidate.key === dataset.boss);
      if (row === undefined) return undefined;
      return ctx.navigate('bosses', openBossPatch(list.accountId, row.key));
    },

    // The name of a starred boss: the Bosses view with that boss open, for the account the list was
    // of. Any starred boss of the list on screen is opened, whatever its state.
    'open-fav-boss'(ctx, dataset) {
      const { list } = ctx.data ?? {};
      if (!isRecord(list) || !isText(dataset.boss)) return undefined;
      const ps = ctx.data?.account?.account?.manual?.playstyle;
      const keys = effectiveFavourites(ps?.favourites, ctx.data?.settings?.favoriteBosses, ps?.favouritesSeeded === true);
      const row = listOf(list.rows).find((candidate) => isRecord(candidate) && candidate.key === dataset.boss);
      if (row === undefined || !keys.includes(dataset.boss)) return undefined;
      return ctx.navigate('bosses', openBossPatch(list.accountId, row.key));
    },

    // "All N ready": the Bosses view, with its list filtered to the bosses that are ready.
    'show-ready'(ctx) {
      const { list } = ctx.data ?? {};
      if (!isRecord(list)) return undefined;
      return ctx.navigate('bosses', readyListPatch(list.accountId));
    },

    // The title of one of the first steps: its page in Next steps, for the account the steps are of.
    // Only a step the card shows is opened.
    'open-goal'(ctx, dataset) {
      const next = ctx.data?.next;
      if (!isRecord(next) || !isText(dataset.goal) || !firstSteps(next).some((goal) => goal.id === dataset.goal)) return undefined;
      return ctx.navigate('next', nextGoalPatch(next.accountId, dataset.goal));
    },

    // "All next steps": the list of Next steps, with no step open.
    'show-next'(ctx) {
      const next = ctx.data?.next;
      if (!isRecord(next)) return undefined;
      return ctx.navigate('next', nextListPatch(next.accountId));
    },

    // A quick-card: the view it names, if it is one of the fixed few.
    'open-view'(ctx, dataset) {
      if (!QUICK_VIEWS.includes(dataset.view)) return undefined;
      return ctx.navigate(dataset.view);
    },

    // "Got it": the news of this version stays away from now on.
    async 'news-seen'(ctx) {
      try {
        await ctx.api.settings.set({ newsSeen: BUILD.version });
      } finally {
        await ctx.reload();
      }
    },

    // The form of a first start: adds an account by its name (addAccount.js).
    'add-account': addAccount,
  },

  inputs: {
    rsn: rsnInput,
  },
};
