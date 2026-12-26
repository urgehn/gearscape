// Account menu: the one place where the account the app shows is chosen. The account chip at the
// foot of the sidebar opens it over the view (renderer/index.js), and the head of the Account view
// holds the same menu, with the form to add an account by name. It offers to follow the account
// logged in to RuneLite or to always use one of the known accounts, and which account to show
// while nobody is logged in.
//
// Each account can be removed from GearScape from its row: a small control, which asks first in
// the menu itself. A removed account is hidden (sync/index.js); the menu leads to Settings, where
// the hidden accounts are listed to be shown again ("Manage accounts").
//
// The menu only lays out; its actions ('account-follow', 'account-use', 'account-remove-ask',
// 'account-remove', 'account-remove-cancel', 'account-manage') and its input ('default-account')
// are global ones of renderer/index.js, so they work wherever it stands. What they do is here,
// without the page: the choices below, and the question before a removal (createRemoval).
import '../styles/account-menu.css';
import { html, raw } from '../html.js';

const TITLE = 'Account shown';
const FOLLOW = 'Follow RuneLite';
const FOLLOWING = 'Following RuneLite';
const ALWAYS = 'Always using';
const DEFAULT_LABEL = 'When nobody is logged in';
// What the menu says while it knows no account: there is nothing to choose yet.
const NONE_KNOWN = 'No account is known yet. GearScape shows the account logged in to RuneLite, or one you add by name.';
// What it says while every account it knows is hidden.
const ALL_HIDDEN = 'Every account GearScape knows is hidden. Show one again under Manage accounts, or add one by name.';
const MANAGE = 'Manage accounts';
// What the question before an account is removed says after its name. Its own file goes, and with it
// what the user entered for its bosses and progress; shown again, it starts from what RuneLite, the
// exporter and the hiscores hold (sync/index.js). What was paid for gear, the trades and the days of
// use have files of their own, which stay: nobody could type them in again after a wrong click.
const REMOVE_NOTE = 'It stays hidden until you show it again in Settings. What you entered in Bank and My Trades, the days you used your gear and the Grand Exchange offers GearScape saw stay on this computer and come back with it. Everything else you entered for it, such as owned items and setup choices, is deleted.';
// The mark of the control that removes an account: a cross, drawn in the colour of its text.
const REMOVE_ICON = raw(
  '<svg class="account-remove-icon" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M3 3l6 6M9 3l-6 6"/></svg>',
);
// Why the active account is the one shown (SyncState.reason), in words.
const REASONS = {
  manual: 'chosen by hand',
  exporter: 'logged in to RuneLite',
  window: 'logged in to RuneLite',
  last: 'the account that was active last',
  default: 'the default account',
};

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const pressed = (yes) => (yes ? 'true' : 'false');
const nameOf = (account) => (typeof account?.rsn === 'string' && account.rsn !== '' ? account.rsn : account?.id ?? '');
// An account id as a part of an element id: every character that is no letter or digit as its
// code, so two ids stay two ("rsn:iron tester" is rsn_3airon_20tester).
export const idPart = (text) => String(text).replace(/[^A-Za-z0-9]/g, (character) => `_${character.codePointAt(0).toString(16)}`);

// The id of the control that removes the account `id` in the menu of `prefix`: where the keyboard
// focus goes back to when the question is taken back. Those of the question itself are
// `<prefix>-confirm-text`, `-confirm-remove` and `-confirm-cancel`.
export const removeControlId = (prefix, id) => `${prefix}-remove-${idPart(id)}`;

// How many accounts are hidden, by the settings.
export const hiddenCount = (settings) => (isRecord(settings) && Array.isArray(settings.hiddenAccountIds) ? settings.hiddenAccountIds.length : 0);

// The way to the accounts in Settings, with how many of them are hidden.
function manageLink(prefix, hidden) {
  return html`<button type="button" class="link account-menu-manage" id="${prefix}-manage" data-action="account-manage">${MANAGE}${hidden > 0 ? ` (${hidden} hidden)` : ''}</button>`;
}

// The row of an account: the way to always use it, and the control that removes it, which shows
// under the pointer and the keyboard focus (account-menu.css).
function accountRow(account, { follow, pinned, online, prefix }) {
  const name = nameOf(account);
  const label = `Remove ${name} from GearScape`;
  return html`<div class="account-row"><button type="button" class="account-choice" id="${prefix}-use-${idPart(account.id)}" data-action="account-use" data-id="${account.id}" aria-pressed="${pressed(!follow && pinned === account.id)}" title="Always use ${name}">${name}${
    online.has(account.id) ? html`<span class="account-online">online</span>` : ''
  }</button><button type="button" class="account-remove" id="${removeControlId(prefix, account.id)}" data-action="account-remove-ask" data-id="${account.id}" aria-label="${label}" title="${label}">${REMOVE_ICON}</button></div>`;
}

// In the place of the row of the account the user asked to remove: the question, Remove and Cancel.
function confirmRow(account, prefix) {
  return html`<div class="account-confirm" role="group" aria-labelledby="${prefix}-confirm-text"><div class="account-confirm-text" id="${prefix}-confirm-text">Remove <strong>${nameOf(account)}</strong>? ${REMOVE_NOTE}</div><div class="account-confirm-actions"><button type="button" class="btn btn-sm btn-danger account-confirm-remove" id="${prefix}-confirm-remove" data-action="account-remove" data-id="${account.id}">Remove</button><button type="button" class="btn btn-sm" id="${prefix}-confirm-cancel" data-action="account-remove-cancel" data-id="${account.id}">Cancel</button></div></div>`;
}

// data: { settings, sync, accounts }: the settings of the app, the SyncState and the accounts
// it shows. → whether the app follows RuneLite (no account is pinned), and the account pinned.
export function choiceOf(data) {
  const pinned = isRecord(data?.settings) && typeof data.settings.selectedAccountId === 'string' ? data.settings.selectedAccountId : null;
  return { follow: pinned === null, pinned };
}

// data: { settings, sync, accounts, removing? }. `accounts` are those the app shows: the hidden
// ones are not among them. `removing`: the id of the account the user asked to remove, whose
// row asks whether to, or nothing. extra: markup at the foot of the menu (the way to add an
// account by name, or the form itself). prefix: what the ids of its controls start with, so the
// menu of the chip and that of the Account view have ids of their own; an id is how the keyboard
// focus finds a control again once the menu was written anew for a choice. → the menu: what is
// shown and why, one position per way to choose (following RuneLite, or one of the known
// accounts, always, each with the control that removes it), the account to show while nobody is
// logged in, `extra` and the way to manage the accounts. While no account is shown, one line that
// says so, and `extra`: there is nothing to choose; the way to manage them where some are hidden.
export function accountMenu(data, extra = '', prefix = 'account') {
  const accounts = listOf(data?.accounts).filter(isRecord);
  const hidden = hiddenCount(data?.settings);
  if (accounts.length === 0) {
    return html`<div class="account-menu" role="group" aria-label="${TITLE}"><div class="account-menu-title">${TITLE}</div><div class="account-menu-status">${
      hidden > 0 ? ALL_HIDDEN : NONE_KNOWN
    }</div>${extra}${hidden > 0 ? manageLink(prefix, hidden) : ''}</div>`;
  }
  const sync = isRecord(data?.sync) ? data.sync : {};
  const settings = isRecord(data?.settings) ? data.settings : {};
  const { follow, pinned } = choiceOf(data);
  const online = new Set(listOf(sync.online));
  const shown = accounts.find((account) => account.id === sync.activeId) ?? null;
  const why = Object.hasOwn(REASONS, sync.reason) ? REASONS[sync.reason] : null;
  const row = { follow, pinned, online, prefix };
  return html`<div class="account-menu" role="group" aria-label="${TITLE}"><div class="account-menu-title">${TITLE}</div><div class="account-menu-status">${follow ? FOLLOWING : ALWAYS}${
    shown === null ? '' : html`: <strong>${nameOf(shown)}</strong>${why === null ? '' : html` <span class="text-muted">(${why})</span>`}`
  }</div><div class="account-choices">${[
    html`<button type="button" class="account-choice" id="${prefix}-follow" data-action="account-follow" aria-pressed="${pressed(follow)}">${FOLLOW}</button>`,
    ...accounts.map((account) => (account.id === data?.removing ? confirmRow(account, prefix) : accountRow(account, row))),
  ]}</div><label class="account-default">${DEFAULT_LABEL}<select class="input-full input-inline" data-input="default-account"><option value="">None</option>${accounts.map(
    (account) => html`<option value="${account.id}"${account.id === settings.defaultAccountId ? html` selected` : ''}>${nameOf(account)}</option>`,
  )}</select></label>${extra}${manageLink(prefix, hidden)}</div>`;
}

// What the controls of the menu do, for the views and renderer/index.js to register: follow the
// account logged in to RuneLite, always use one account (dataset.id), and the account to show
// while nobody is logged in (the value of the select; '' for none). Each changes one thing in the
// main process; who registers it shows what follows.
export async function followRuneLite(ctx) {
  await ctx.api.accounts.select(null);
}

export async function useAccount(ctx, dataset) {
  if (typeof dataset?.id === 'string' && dataset.id !== '') await ctx.api.accounts.select(dataset.id);
}

export async function setDefaultAccount(ctx, value) {
  await ctx.api.settings.set({ defaultAccountId: typeof value === 'string' && value !== '' ? value : null });
}

// "Remove" of the question: removes the account (dataset.id) from GearScape. The main process
// hides it, deletes its snapshot and settles the account shown.
export async function removeAccount(ctx, dataset) {
  if (typeof dataset?.id === 'string' && dataset.id !== '') await ctx.api.accounts.remove(dataset.id);
}

// The question before an account is removed, in both menus, for renderer/index.js to register:
// what a control asks, Cancel, Remove and Escape. The panel the chip opens (prefix 'menu') keeps
// its question in the store of the frame (menu.removing), the Account view (prefix 'account') in
// its own state (state.removing). The keyboard focus goes to Cancel; once the question is taken
// back, to the control of the account it was about; after a removal, to the first way to choose,
// else to the way to manage the accounts, which is all a menu holds once every one is hidden.
//
// store: the store of the frame. inPanel(target): whether the target of an event stands in the
// panel. focusInPanel(selector): puts the keyboard focus on that element of the panel, → whether
// it is there. refresh(): loads the panel and the chip again. A handler's ctx brings the rest: the
// state and the reload of the view on screen, and the focus inside it.
export function createRemoval({ store, inPanel, focusInPanel, refresh }) {
  // The menu a control stands in, by the prefix of the ids of its controls.
  const menuOf = (event) => (inPanel(event?.target) ? 'menu' : 'account');

  const focusIn = (ctx, prefix, id) => (prefix === 'menu' ? focusInPanel(`[id="${id}"]`) : ctx.focus(`[id="${id}"]`));

  // Asks in the menu `prefix` whether to remove the account `id`, or takes the question back
  // (null), then puts the focus on Cancel, or on the control of the account `back`.
  async function ask(ctx, prefix, id, back = null) {
    if (prefix === 'menu') {
      const { menu } = store.get();
      if (menu === null) return;
      store.set({ menu: { ...menu, removing: id } });
    } else {
      ctx.state.removing = id;
      await ctx.reload();
    }
    focusIn(ctx, prefix, id === null ? removeControlId(prefix, back) : `${prefix}-confirm-cancel`);
  }

  // Remove: the account goes, the question with it also when that failed, and the menu, the chip
  // and the view on screen show what follows. The row the focus was on is gone.
  async function confirm(ctx, prefix, dataset) {
    try {
      await removeAccount(ctx, dataset);
    } finally {
      const { menu } = store.get();
      if (prefix === 'menu' && menu !== null) store.set({ menu: { ...menu, removing: null } });
      if (prefix !== 'menu') ctx.state.removing = null;
      await Promise.all([refresh(), ctx.reload()]);
      if (!focusIn(ctx, prefix, `${prefix}-follow`)) focusIn(ctx, prefix, `${prefix}-manage`);
    }
  }

  // Escape: takes back the question of the panel; while no panel is open, that of the view on
  // screen. → the promise of that, or null when no question was taken back: Escape then closes
  // the panel, which a question of the view stands behind.
  function takeBack(ctx) {
    const { menu } = store.get();
    if (typeof menu?.removing === 'string') return ask(ctx, 'menu', null, menu.removing);
    if (menu === null && typeof ctx.state?.removing === 'string') return ask(ctx, 'account', null, ctx.state.removing);
    return null;
  }

  return { menuOf, ask, confirm, takeBack };
}
