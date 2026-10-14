// The frame around the views: sidebar logo, navigation, account chip, topbar
// status, and the loading and error states of the content area. Everything
// here is a pure function from data to markup, text or a lookup result, so it
// runs and is tested without a DOM. renderer/index.js connects it to the page.

import { formatAge } from '../shared/format.js';
import { emptyState } from './components/emptyState.js';
import { reasonList } from './components/reasonLine.js';
import { html } from './html.js';

// The view that shows the current Slayer task (views/slayer.js). A banner about the task is
// never kept while it is on screen: it shows the task itself.
const SLAYER_VIEW = 'slayer';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function viewById(views, id) {
  return views.find((view) => view.id === id) ?? null;
}

// Own functions only: a name such as "constructor" must not find a handler.
function ownFunction(table, name) {
  const found = table !== null && typeof table === 'object' && Object.hasOwn(table, name);
  return found && typeof table[name] === 'function' ? table[name] : null;
}

// The handler for a data-action or data-input name: the current view's own
// first, then the global one. kind is 'actions' or 'inputs'; globals is the
// table of global handlers of that kind.
export function findHandler(kind, name, view, globals) {
  if (typeof name !== 'string') return null;
  return ownFunction(view?.[kind], name) ?? ownFunction(globals, name);
}

// Whether the view on screen shows data that `event` says has changed. Every
// view shows the account. A view that also shows sync or dataset state lists
// those events in its `reloadOn`.
export function reloadsOn(view, event) {
  if (!view) return false;
  return event === 'account-changed' || (Array.isArray(view.reloadOn) && view.reloadOn.includes(event));
}

const SELECTOR_NAME = /^[\w-]+$/;

// A selector that finds `element` again after its view was rendered anew, so
// the keyboard focus can be put back. Only inputs with a data-input name and
// elements with an id can be found again for certain.
export function focusSelector(element) {
  const input = element?.dataset?.input;
  if (typeof input === 'string' && SELECTOR_NAME.test(input)) return `[data-input="${input}"]`;
  const id = element?.id;
  if (typeof id === 'string' && SELECTOR_NAME.test(id)) return `[id="${id}"]`;
  return null;
}

const PROVIDER_LABELS = { hiscores: 'Hiscores', runelite: 'RuneLite', exporter: 'Account Data Exporter' };

// The one line of sync status in the topbar. sync is the SyncState of the main
// process, or null before the first one arrived. busy: a refresh the user
// asked for is running. Returns { text, tone: 'ok'|'warn'|'busy'|'idle' }.
export function syncStatus(sync, now, busy = false) {
  if (busy) return { text: 'Syncing\u2026', tone: 'busy' };
  if (!sync) return { text: 'Starting\u2026', tone: 'idle' };

  const providers = Object.entries(PROVIDER_LABELS).map(([key, label]) => ({
    label,
    at: sync.providers?.[key]?.at ?? null,
    error: sync.providers?.[key]?.error ?? null,
  }));
  const failed = providers.filter((provider) => typeof provider.error === 'string' && provider.error !== '');
  if (failed.length > 0) {
    return { text: failed.map((provider) => `${provider.label}: ${provider.error}`).join(' \u00b7 '), tone: 'warn' };
  }

  const latest = Math.max(0, ...providers.map((provider) => (Number.isFinite(provider.at) ? provider.at : 0)));
  if (latest > 0) return { text: `Synced ${formatAge(latest, now)}`, tone: 'ok' };
  if (!sync.runelite?.exists) return { text: 'RuneLite not found', tone: 'idle' };
  return { text: 'Not synced yet', tone: 'idle' };
}

// The logo at the head of the sidebar: the emblem and, next to it, the name of
// the app as an image. images: { mark, wordmark }, the addresses the bundler
// gives renderer/index.js for the two files. Both sizes are written into the
// markup (the wordmark file is 392 by 96 pixels, shown 24 high), so the box is
// laid out before the images have arrived. The wordmark carries the name; the
// emblem is decoration, so a screen reader says "GearScape" once.
export function sidebarLogo(images) {
  return html`<img class="logo-mark" src="${images.mark}" alt="" width="40" height="40"><img class="logo-wordmark" src="${images.wordmark}" alt="GearScape" width="98" height="24">`;
}

// The title of the top bar: the title of the view on screen, and behind it the part of the view
// that is open, with the way back. view: a view module, or null. crumb: what view.crumb() gave,
// { label, back } (back: the action of the view that goes back), or null. → markup.
export function pageTitle(view, crumb = null) {
  const title = view?.title ?? 'GearScape';
  const open = isRecord(crumb) && typeof crumb.label === 'string' && crumb.label !== '' && typeof crumb.back === 'string' && crumb.back !== '';
  if (!open) return html`<span class="crumb-here">${title}</span>`;
  return html`<button type="button" class="crumb-back" data-action="${crumb.back}" aria-label="Back to ${title}"><span class="crumb-chevron" aria-hidden="true"></span>${title}</button><span class="crumb-sep" aria-hidden="true">\u203a</span><span class="crumb-here">${crumb.label}</span>`;
}

export function navList(views, activeId) {
  return html`${views.map((view) => {
    const active = view.id === activeId;
    return html`<li><button type="button" class="nav-link${active ? ' active' : ''}" data-action="nav" data-view="${view.id}"${
      active ? html` aria-current="page"` : ''
    }>${view.title}</button></li>`;
  })}`;
}

// How many accounts are logged in to RuneLite right now besides the one shown.
export function othersOnline(sync) {
  const online = Array.isArray(sync?.online) ? sync.online : [];
  return new Set(online.filter((id) => id !== sync.activeId)).size;
}

// The chip at the foot of the sidebar. account: { rsn, combatLevel } of the
// active account, or null. sync: SyncState or null. A click leads to where the
// account is chosen, or to where one is added while there is none.
export function accountChip(account, sync) {
  if (!account) {
    return html`<button type="button" class="sidebar-profile" data-action="nav" data-view="account">
      <span class="sp-avatar">?</span>
      <span class="sp-info"><span class="sp-name">No account</span><span class="sp-level">Add one to get started</span></span>
    </button>`;
  }
  const name = typeof account.rsn === 'string' && account.rsn !== '' ? account.rsn : null;
  const initial = name === null ? '?' : [...name][0].toUpperCase();
  // Unknown is not zero: without all seven combat skills there is no number to show.
  const combat = Number.isInteger(account.combatLevel) ? `Combat ${account.combatLevel}` : 'Combat unknown';
  const manual = sync?.mode === 'manual';
  // With several clients logged in the app stays on one account. The chip says that there are
  // others, on a line of its own so that it is never cut off; Settings, where the click leads,
  // names them.
  const others = othersOnline(sync);
  const othersTitle = `${others === 1 ? '1 other account is' : `${others} other accounts are`} logged in to RuneLite. Settings lists them.`;
  return html`<button type="button" class="sidebar-profile" data-action="nav" data-view="settings">
    <span class="sp-avatar">${initial}</span>
    <span class="sp-info"><span class="sp-name">${name ?? 'Unnamed account'}</span><span class="sp-level">${combat}</span>${
      others > 0 ? html`<span class="sp-others" title="${othersTitle}">+${others} online</span>` : ''
    }</span>
    ${
      manual
        ? html`<span class="sp-mode sp-mode-manual" title="Chosen by hand in Settings">manual</span>`
        : html`<span class="sp-mode" title="Follows the account logged in to RuneLite">auto</span>`
    }
  </button>`;
}

// What the content area shows while a view waits for its data: blocks in the place of the
// parts of a view, laid out as a view is, so nothing moves when the view takes their place.
// The blocks say nothing; what is loading is said to a screen reader.
export function loadingState(title) {
  return html`<div class="loading-state" role="status" aria-busy="true" aria-label="Loading ${title}\u2026"><div class="skeleton skeleton-head"></div><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card-tall"></div><div class="skeleton skeleton-card"></div></div>`;
}

function messageOf(error) {
  const message = error instanceof Error ? error.message : error ?? '';
  return String(message) === '' ? 'Unknown error' : String(message);
}

// Shown in place of a view whose load or render threw.
export function errorState(title, error) {
  return emptyState(
    `${title} could not be shown`,
    messageOf(error),
    html`<button type="button" class="btn" data-action="reload">Try again</button>`,
  );
}

// What a 'slayer-task-changed' payload does to the banner (amendment 11.8, 16.8; plan D24).
//   payload    the event's payload: { accountId, kind: 'new'|'done', task, previous, canLag,
//              open, reasons }
//   banner     the payload the banner shows now, or null
//   viewId     the id of the view on screen
//   accountId  the id of the account on screen, null while none is
// → { banner, open }: the banner to show from now on, and whether the Slayer view is to be
// brought up. A payload of another account than the one on screen changes nothing. One that
// asks for the view leaves no banner: the view shows the new task itself. So does the Slayer
// view when it is on screen. Anywhere else the payload is the banner, so a finished task
// replaces the banner of a new one, and the other way round.
export function bannerAfter(payload, { banner = null, viewId = null, accountId = null } = {}) {
  const ofScreen = isRecord(payload) && typeof payload.accountId === 'string' && payload.accountId === accountId;
  if (!ofScreen) return { banner, open: false };
  if (payload.open === true) return { banner: null, open: true };
  if (viewId === SLAYER_VIEW) return { banner: null, open: false };
  return { banner: payload, open: false };
}

// The banner above the content: the sentences of the payload, the way to the setup for a new
// task, and the way to make the banner go. Nothing for no banner, and nothing for one without
// a sentence: a lone "Dismiss" would say nothing. now: epoch milliseconds.
export function taskBanner(banner, now) {
  if (!isRecord(banner)) return '';
  const lines = reasonList(banner.reasons, now);
  if (lines === '') return '';
  return html`<div class="note-box task-banner" role="status">${lines}<div class="task-banner-actions">${
    banner.kind === 'new' ? html`<button type="button" class="btn btn-sm btn-primary" data-action="open-slayer">Open setup</button>` : ''
  }<button type="button" class="btn btn-sm" data-action="dismiss-banner">Dismiss</button></div></div>`;
}
