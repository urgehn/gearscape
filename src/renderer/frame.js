// The frame around the views: sidebar logo, navigation, account chip, topbar
// status, and the loading and error states of the content area. Everything
// here is a pure function from data to markup, text or a lookup result, so it
// runs and is tested without a DOM. renderer/index.js connects it to the page.

import { IRON_MODES } from '../shared/account.js';
import { formatAge, formatNumber } from '../shared/format.js';
import { accountMenu } from './components/accountMenu.js';
import { versionLine } from './components/appVersion.js';
import { emptyState } from './components/emptyState.js';
import { ageText, oldestStale } from './components/freshnessChip.js';
import { reasonList } from './components/reasonLine.js';
import { html, raw } from './html.js';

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

// The views that show no figure of an account. They stay where they are when another one becomes active.
const VIEWS_OF_THE_APP = ['settings', 'help'];

// What an event about an account asks of the page. shown: { accountId, viewId, isChanging? }, the account the page was last told
// of, or null, the view on screen, and whether the player changes something on it right now.
//   'open':    the view is opened anew, which takes away what stands there at once. The figures on screen are of another
//              account, or of a market this one does not play in, and must not stand there until the new ones have come.
//   'reload':  the view is loaded behind what stands there, since only something about the same account is new, or the player
//              said it on this page, which would lose their place for every record they put right.
//   'nothing': the event is about an account that is not on screen.
export function afterAccountEvent({ accountId, viewId, isChanging = false }, event, payload) {
  const opens = VIEWS_OF_THE_APP.includes(viewId) ? 'reload' : 'open';
  if (event === 'account-changed') return payload?.activeId === accountId ? 'reload' : opens;
  if (event !== 'market-changed' || payload?.accountId !== accountId) return 'nothing';
  return payload.isNewMarket === true && !isChanging ? opens : 'reload';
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

// The one line of sync status in the topbar. sync is the SyncState of the main process, or null
// before the first one arrived. busy: a refresh the user asked for is running. account: the active
// account's { sections } (as the Sources panel takes it), so the bar can tell "the app read the
// files just now" apart from "the data in those files is a week old". Returns { text, tone:
// 'ok'|'warn'|'busy'|'idle'|'stale' }. 'stale' (amber) is set when the app is in sync but a
// critical section (bank, worn gear, inventory) is older than a day; the line then names it.
export function syncStatus(sync, now, busy = false, account = null) {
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
  if (latest > 0) {
    const stale = oldestStale(account?.sections ?? null, now);
    if (stale !== null) {
      return { text: `Synced ${formatAge(latest, now)} \u00b7 ${stale.label} ${ageText(stale.source, stale.at, now)}`, tone: 'stale' };
    }
    return { text: `Synced ${formatAge(latest, now)}`, tone: 'ok' };
  }
  if (!sync.runelite?.exists) return { text: 'RuneLite not found', tone: 'idle' };
  return { text: 'Not synced yet', tone: 'idle' };
}

// The sync status of the top bar is the control that opens the Sources panel (components/
// sources.js). status: what syncStatus() gave. → { markup, label, title }: its words with a chevron
// that says it opens something, what a screen reader calls it (its words, and what it opens), and
// what it says under the pointer.
export const SOURCES_HINT = 'Where each section came from';
export function syncStatusControl(status) {
  return {
    markup: html`<span class="sync-text">${status.text}</span><span class="sync-chevron" aria-hidden="true"></span>`,
    label: `${status.text}, show sources`,
    title: SOURCES_HINT,
  };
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
  return html`<button type="button" class="crumb-back" data-action="${crumb.back}" aria-label="Back to ${title}">${title}</button><span class="crumb-sep" aria-hidden="true">\u203a</span><span class="crumb-here">${crumb.label}</span>`;
}

// The groups of the navigation, by the ids of their views, in the order they stand in: the
// Dashboard on top without a label, then what the player has, what the player fights, and how
// the account progresses (Next steps; Quests & Diaries, the one view of the quests, the
// Achievement Diaries and the Combat Achievements; and Skilling; the stage 3b part 1 plan, D22). Upgrades,
// what to get next for the bosses, stands with what the player fights, in the place the rail kept for it
// (the rulings of the project lead for Upgrades, 11). A view the app does not have is left out, and so is
// a group that is left without a view, so that no entry leads to nothing. A view that no group names
// stands at the end of the list. Fourteen items, labels counted.
export const NAV_GROUPS = Object.freeze([
  Object.freeze({ label: null, views: Object.freeze(['dashboard']) }),
  Object.freeze({ label: 'You', views: Object.freeze(['account', 'bank']) }),
  Object.freeze({ label: 'Combat', views: Object.freeze(['bosses', 'slayer', 'upgrades', 'playstyle', 'ge-trading']) }),
  Object.freeze({ label: 'Progress', views: Object.freeze(['next', 'quests', 'skilling']) }),
]);
// → the views an account of `mode` has an entry for: an ironman cannot trade, so it has none for
// GE Trading. The view itself says so too, for one that is on screen when the account changes.
export function navViews(views, mode) {
  return IRON_MODES.includes(mode) ? views.filter((view) => view.id !== 'ge-trading') : views;
}

// The views pinned at the foot of the sidebar, next to the account chip.
export const FOOT_VIEWS = Object.freeze(['settings', 'help']);

// A small line icon of each view, drawn in the colour of its entry (steel, and the accent where
// it is the view on screen): a house, the bars of the game's Stats tab, a bank chest, a horned
// skull, a closed helm with the T of its visor and a crest (the Slayer helmet; a plain dome read
// as the chest of the bank at 18 pixels), a rising arrow of the Grand Exchange, a compass with its
// needle (Playstyle: which boss to point the account at next), a signpost with a board to each side
// (Next steps: which way to go now), a price line going up (GE Trading), a quest scroll, a pickaxe and the game's wrench. Written in the
// source, never data; decoration, as the title stands beside it.
const ICON_PATHS = {
  dashboard: '<path d="M2.75 8.25 9 3l6.25 5.25"/><path d="M4.5 7v8h9V7"/><path d="M7.5 15v-4.25h3V15"/>',
  account: '<path d="M2.5 15.5h13"/><path d="M4.75 15.5V9.5M9 15.5V4.5M13.25 15.5v-7.5" stroke-width="2.5"/>',
  bank: '<rect x="2.5" y="7" width="13" height="8.5" rx="1"/><path d="M2.5 7c0-2.2 1.8-4 4-4h5c2.2 0 4 1.8 4 4"/><path d="M2.5 10h13"/><path d="M8 9.25h2v2.5H8z"/>',
  bosses: '<path d="M9 4c-3.1 0-5.25 2.2-5.25 5.1 0 1.8.85 3.05 1.9 3.75v2.65h6.7v-2.65c1.05-.7 1.9-1.95 1.9-3.75C14.25 6.2 12.1 4 9 4z"/><path d="M4.6 6 2.75 2.75l3.1 1.4M13.4 6l1.85-3.25-3.1 1.4"/><circle cx="7" cy="9.5" r="1.1"/><circle cx="11" cy="9.5" r="1.1"/><path d="M8 15.5v-1.75M10 15.5v-1.75"/>',
  slayer: '<path d="M4 15.5V9a5 5 0 0 1 10 0v6.5h-3.25l-.5-2.25h-2.5l-.5 2.25z"/><path d="M6.25 9.5h5.5M9 9.5v3.75"/><path d="M9 4V1.75"/>',
  upgrades: '<path d="M9 15.25V3.5"/><path d="M4.75 7.75 9 3.5l4.25 4.25"/><path d="M3 15.25h12"/>',
  next: '<path d="M9 2.25v13.5"/><path d="M6.5 15.75h5"/><path d="M9 3.75h4.75l1.75 1.75-1.75 1.75H9"/><path d="M9 8.75H4.25L2.5 10.5l1.75 1.75H9"/>',
  quests: '<path d="M5 2.75h8.25v10.5a2 2 0 0 1-2 2H4.75"/><path d="M5 2.75a1.75 1.75 0 0 0-1.75 1.75v1.25H5"/><path d="M4.75 15.25a2 2 0 0 0 2-2V2.75"/><path d="M8.75 6.5h2.5M8.75 9.25h2.5"/>',
  skilling: '<path d="M3 6.5c3.3-3.6 8.7-3.6 12 0"/><path d="M9 4.25v11"/>',
  playstyle: '<circle cx="9" cy="9" r="6.25"/><path d="M11.75 6.25 8.25 8.25 6.25 11.75 9.75 9.75z"/>',
  'ge-trading': '<path d="M2.5 12.5 6.75 8.25 9.5 11l6-6"/><path d="M11.75 5h3.75v3.75"/><path d="M2.5 15.5h13"/>',
  settings: '<path d="M11.9 2.85a3.55 3.55 0 0 0-3.85 4.7L2.9 12.7a1.6 1.6 0 0 0 2.27 2.27l5.15-5.15a3.55 3.55 0 0 0 4.7-3.85l-2.15 2.15-1.95-.4-.4-1.95z"/>',
  help: '<path d="M6.5 7a2.5 2.5 0 1 1 3.75 2.35c-.95.55-1.75 1.1-1.75 2.15v.25"/><path d="M8.5 15.25h.01"/>',
};
const FALLBACK_ICON = '<circle cx="9" cy="9" r="3"/>';

// → the icon of a view, as markup: 18 pixels square, its lines in the colour of the text.
export function navIcon(id) {
  const paths = typeof id === 'string' && Object.hasOwn(ICON_PATHS, id) ? ICON_PATHS[id] : FALLBACK_ICON;
  return raw(`<svg class="nav-icon" viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`);
}

// One entry: the icon and the title. Where a narrow window leaves the sidebar to the icons alone,
// the title stays in the page for a screen reader and shows beside the entry under the pointer
// and the keyboard focus (app.css), not as a title attribute, which the keyboard never shows. Its
// id, 'nav-<view>', is how the keyboard focus finds it again once the list was written anew for
// the view it opened.
function navEntry(view, activeId) {
  const active = view.id === activeId;
  return html`<li><button type="button" class="nav-link${active ? ' active' : ''}" id="nav-${view.id}" data-action="nav" data-view="${view.id}"${
    active ? html` aria-current="page"` : ''
  }>${navIcon(view.id)}<span class="nav-text">${view.title}</span></button></li>`;
}

// The navigation list: the views of each group under the group's label, then the views no group
// names. The views pinned at the foot (FOOT_VIEWS) are not in it. Every entry and every label is
// one item of the list, of one height, so the mark of the active view slides by whole items.
export function navList(views, activeId) {
  const known = new Map(views.map((view) => [view.id, view]));
  const named = new Set([...NAV_GROUPS.flatMap((group) => group.views), ...FOOT_VIEWS]);
  const groups = [
    ...NAV_GROUPS.map((group) => ({ label: group.label, views: group.views.filter((id) => known.has(id)).map((id) => known.get(id)) })),
    { label: null, views: views.filter((view) => !named.has(view.id)) },
  ];
  return html`${groups
    .filter((group) => group.views.length > 0)
    .map(
      (group) =>
        html`${group.label === null ? '' : html`<li class="nav-group" role="presentation"><span class="nav-group-label">${group.label}</span></li>`}${group.views.map((view) => navEntry(view, activeId))}`,
    )}`;
}

// The views pinned at the foot of the sidebar, just above the account chip: entries as those of
// the list, which the mark of the active view does not slide to; the entry's own wash marks it. Below them
// the version of the app and when it was last updated. installed: settings.installed, or null.
export function navFoot(views, activeId, installed = null) {
  return html`${FOOT_VIEWS.map((id) => views.find((view) => view.id === id))
    .filter((view) => view !== undefined)
    .map((view) => {
      const active = view.id === activeId;
      return html`<button type="button" class="nav-link nav-foot-link${active ? ' active' : ''}" id="nav-${view.id}" data-action="nav" data-view="${view.id}"${
        active ? html` aria-current="page"` : ''
      }>${navIcon(view.id)}<span class="nav-text">${view.title}</span></button>`;
    })}${versionLine(installed)}`;
}

// How many accounts are logged in to RuneLite right now besides the one shown.
export function othersOnline(sync) {
  const online = Array.isArray(sync?.online) ? sync.online : [];
  return new Set(online.filter((id) => id !== sync.activeId)).size;
}

export const CHIP_ID = 'account-chip-button';

// The chip at the foot of the sidebar. account: { rsn, combatLevel, totalLevel } of the active
// account, or null. sync: SyncState or null. open: whether the account menu it opens is open. A
// click opens the menu where the account is chosen (accountMenuPanel), a dialog over the view; how
// it is chosen (following RuneLite, or one account always) the menu says. The chip is named by
// its words, also where a narrow window shows its hexagon alone: the letter in it is decoration.
// Its id (CHIP_ID) is how the keyboard focus finds it again when it is written anew, and comes back
// to it when the menu is closed with Escape (renderer/index.js).
export function accountChip(account, sync, open = false) {
  const expanded = html` id="${CHIP_ID}" aria-haspopup="dialog" aria-expanded="${open ? 'true' : 'false'}" aria-controls="account-menu"`;
  if (!account) {
    return html`<button type="button" class="sidebar-profile" data-action="account-menu"${expanded}>
      <span class="sp-avatar" aria-hidden="true">?</span>
      <span class="sp-info"><span class="sp-name">No account</span><span class="sp-level">Add one to get started</span></span>
    </button>`;
  }
  const name = typeof account.rsn === 'string' && account.rsn !== '' ? account.rsn : null;
  const initial = name === null ? '?' : [...name][0].toUpperCase();
  // Unknown is not zero: without all seven combat skills there is no number to show, and without
  // every skill no total.
  const combat = Number.isInteger(account.combatLevel) ? `Combat ${account.combatLevel}` : 'Combat unknown';
  const levels = Number.isInteger(account.totalLevel) ? `${combat} \u00b7 Total ${formatNumber(account.totalLevel)}` : combat;
  // With several clients logged in the app stays on one account. The chip says that there are
  // others, on a line of its own so that it is never cut off; the menu it opens names them.
  const others = othersOnline(sync);
  const othersTitle = `${others === 1 ? '1 other account is' : `${others} other accounts are`} logged in to RuneLite. The account menu names them.`;
  return html`<button type="button" class="sidebar-profile" data-action="account-menu"${expanded} title="${name ?? 'Unnamed account'}: choose the account shown">
    <span class="sp-avatar" aria-hidden="true">${initial}</span>
    <span class="sp-info"><span class="sp-name">${name ?? 'Unnamed account'}</span><span class="sp-level">${levels}</span>${
      others > 0 ? html`<span class="sp-others" title="${othersTitle}">+${others} online</span>` : ''
    }</span>
  </button>`;
}

// The account menu the chip opens, a dialog over the view: the menu of components/accountMenu.js
// with the way to add an account by name, which is the form in the head of the Account view.
// menu: { data, failed, removing? } of the menu as renderer/index.js loads it, or null while it is
// closed; `removing` is the id of the account whose removal the menu asks about.
// The ids of its controls start with 'menu-', so they differ from those of the same menu in the
// Account view. → markup.
const MENU_LABEL = 'Account';
export function accountMenuPanel(menu) {
  if (!isRecord(menu)) return '';
  const add = html`<button type="button" class="btn btn-sm account-menu-add" id="menu-add" data-action="account-add">Add an account by name</button>`;
  const panel = (inside, busy = false) => html`<div class="account-menu-panel" role="dialog" aria-label="${MENU_LABEL}"${busy ? html` aria-busy="true"` : ''}>${inside}</div>`;
  if (menu.failed === true) return panel(html`<div class="account-menu-status">The accounts could not be loaded.</div>${add}`);
  if (!isRecord(menu.data)) return panel('', true);
  return panel(accountMenu({ ...menu.data, removing: menu.removing ?? null }, add, 'menu'));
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

// The banner for a newer release. electron-updater downloads an available update on its own, so the
// banner only reflects where that is: it notifies when the download begins, shows its progress, offers
// "Restart to update" once it is ready, and leads to the releases page when the download or the
// installation did not go through. The player can put it away, except while there is nothing to choose.
//   update: { version, url }, or null for no offer or a dismissed one.
//   updateState: a state of main/updater.js, or 'idle' before the first of them. 'checking' and
//     'installing' are subtle lines that need no offer; every other state without one draws nothing.
//   updateReason: what went wrong at 'error': 'check', 'download' or 'install'.
//   updatePercent: download progress, 0-100.
//   updateFailedBefore: the version that is ready was installed before, and did not come to run.
export function updateBanner({ update, updateState = 'idle', updateReason = null, updatePercent = 0, updateFailedBefore = false }) {
  const open = (...parts) => html`<div class="note-box update-banner" role="status">${parts}</div>`;
  const line = (words) => html`<span class="update-banner-text">${words}</span>`;
  if (updateState === 'checking') return open(line('Checking…'));
  if (updateState === 'installing') return open(line('Installing…'));
  if (!isRecord(update) || typeof update.version !== 'string' || typeof update.url !== 'string') return '';

  const restart = html`<button type="button" class="btn btn-sm btn-primary" data-action="restart-update">Restart to update</button>`;
  const download = (look) => html`<button type="button" class="${look}" data-action="open-external" data-url="${update.url}">Download</button>`;
  const actions = (...buttons) => html`<div class="update-banner-actions">${buttons}<button type="button" class="btn btn-sm" data-action="dismiss-update">Dismiss</button></div>`;
  if (updateState === 'downloading') {
    const shown = Number.isFinite(updatePercent) ? Math.max(0, Math.min(100, Math.round(updatePercent))) : 0;
    return open(html`<span class="update-banner-text">Downloading update ${update.version}.</span> <span class="update-banner-percent">${shown}%</span>`);
  }
  if (updateState === 'downloaded' && updateFailedBefore) {
    return open(html`<span class="update-banner-text">Update ${update.version} couldn't be installed last time.</span>`, actions(restart, download('btn btn-sm')));
  }
  if (updateState === 'downloaded') return open(html`<span class="update-banner-text">Update ${update.version} is ready.</span>`, actions(restart));
  if (updateState === 'error' && updateReason === 'install') {
    return open(html`<span class="update-banner-text">Couldn't install update ${update.version}.</span>`, actions(download('btn btn-sm btn-primary')));
  }
  if (updateState === 'error') {
    return open(html`<span class="update-banner-text">Couldn't download update ${update.version}. GearScape will try again by itself.</span>`, actions(download('btn btn-sm btn-primary')));
  }
  return open(html`<span class="update-banner-text">Update available: ${update.version}</span>`, actions());
}

// What a check somebody asked for ended in, where no banner says it, by state and reason. An offer
// speaks for itself through the update banner.
const CHECK_ANSWERS = {
  'up-to-date': { text: "You're up to date.", tone: 'ok' },
  preparing: { text: 'A new update is being prepared. Please check again shortly.', tone: 'ok' },
  'error check': { text: "Couldn't check GitHub for updates right now. GearScape will try again by itself.", tone: 'error' },
};

// "Check for updates" was pressed: the patch for what is shown. 'checking' is set at once, and the answer
// to the check before goes. A notice of anything else is left alone; `about` marks those of a check.
export function askForUpdate(shown) {
  return { updateState: 'checking', updateReason: null, checkRequested: true, ...(shown.notice?.about === undefined ? {} : { notice: null }) };
}

// An 'update-status' of main/updater.js came in: the patch for what is shown. GearScape also checks by
// itself, in the background and again after a failure. That never brings up a notice, but an answer that is
// still on screen follows what it finds.
//   shown: the store. payload: { state, version?, percent?, url?, reason?, unfit?, failedBefore? }.
export function afterUpdateStatus(shown, payload) {
  if (!isRecord(payload) || typeof payload.state !== 'string') return {};
  const { state, reason = null } = payload;
  // A download or an installation that failed stays told while the retries cannot reach GitHub.
  const failed = shown.updateState === 'error' && (shown.updateReason === 'download' || shown.updateReason === 'install');
  if (failed && state === 'error' && reason === 'check') return {};

  const patch = {
    updateState: state,
    updateReason: reason,
    updatePercent: Number.isFinite(payload.percent) ? payload.percent : 0,
    updateFailedBefore: payload.failedBefore === true,
  };
  // The offer: there again with its address, or no longer to be had.
  if (typeof payload.version === 'string' && typeof payload.url === 'string') patch.update = { version: payload.version, url: payload.url };
  else if (state === 'up-to-date' || state === 'preparing' || (state === 'error' && reason === 'check')) patch.update = null;

  const about = reason === null ? state : `${state} ${reason}`;
  const asked = shown.checkRequested === true;
  const answered = shown.notice?.about !== undefined;
  // The answer to the player, or a newer one in its place. That GearScape's own check could not reach GitHub
  // is none: what it found before still holds.
  const unreached = about === 'error check' && payload.unfit !== true;
  if (asked || (answered && shown.notice.about !== about && !unreached)) {
    if (Object.hasOwn(CHECK_ANSWERS, about)) patch.notice = { ...CHECK_ANSWERS[about], about };
    else if (answered) patch.notice = null;
  }
  // Only a check somebody asked for says 'checking'. So whatever came before it was the answer to another
  // one, which ended in the moment the button was pressed.
  patch.checkRequested = state === 'checking';
  return patch;
}

// A transient notice for things that would otherwise fail silently: an action whose handler threw,
// a Buy/Download link the main process would not open, or the result of a manual update check. It
// is drawn in the app shell (beside the task banner, outside the content area) so it survives a view
// reload, and the player dismisses it. tone 'ok' reads as a quiet status; anything else is an error
// and is announced (role="alert").
//   notice: { text, tone } or null.
export function noticeBanner(notice) {
  if (!isRecord(notice) || typeof notice.text !== 'string' || notice.text === '') return '';
  const ok = notice.tone === 'ok';
  return html`<div class="note-box app-notice" role="${ok ? 'status' : 'alert'}"><span class="app-notice-text ${ok ? 'status-ok' : 'form-error'}">${notice.text}</span><div class="app-notice-actions"><button type="button" class="btn btn-sm" data-action="dismiss-notice">Dismiss</button></div></div>`;
}
