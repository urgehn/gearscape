// Account menu: the one place where the account the app shows is chosen. The account chip at the
// foot of the sidebar opens it over the view (renderer/index.js), and the head of the Account view
// holds the same menu, with the form to add an account by name. It offers to follow the account
// logged in to RuneLite or to always use one of the known accounts, and which account to show
// while nobody is logged in.
//
// The menu only lays out; its actions ('account-follow', 'account-use') and its input
// ('default-account') are global ones of renderer/index.js, so they work wherever it stands.
import '../styles/account-menu.css';
import { html } from '../html.js';

const TITLE = 'Account shown';
const FOLLOW = 'Follow RuneLite';
const FOLLOWING = 'Following RuneLite';
const ALWAYS = 'Always using';
const DEFAULT_LABEL = 'When nobody is logged in';
// What the menu says while it knows no account: there is nothing to choose yet.
const NONE_KNOWN = 'No account is known yet. GearScape shows the account logged in to RuneLite, or one you add by name.';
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
const idPart = (text) => String(text).replace(/[^A-Za-z0-9]/g, (character) => `_${character.codePointAt(0).toString(16)}`);

// data: { settings, sync, accounts }: the settings of the app, the SyncState and the known
// accounts. → whether the app follows RuneLite (no account is pinned), and the account pinned.
export function choiceOf(data) {
  const pinned = isRecord(data?.settings) && typeof data.settings.selectedAccountId === 'string' ? data.settings.selectedAccountId : null;
  return { follow: pinned === null, pinned };
}

// data: { settings, sync, accounts }. extra: markup at the foot of the menu (the way to add an
// account by name, or the form itself). prefix: what the ids of its controls start with, so the
// menu of the chip and that of the Account view have ids of their own; an id is how the keyboard
// focus finds a control again once the menu was written anew for a choice. → the menu: what is
// shown and why, one position per way to choose (following RuneLite, or one of the known
// accounts, always), the account to show while nobody is logged in, and `extra`. While no account
// is known, one line that says so, and `extra`: there is nothing to choose.
export function accountMenu(data, extra = '', prefix = 'account') {
  const accounts = listOf(data?.accounts).filter(isRecord);
  if (accounts.length === 0) {
    return html`<div class="account-menu" role="group" aria-label="${TITLE}"><div class="account-menu-title">${TITLE}</div><div class="account-menu-status">${NONE_KNOWN}</div>${extra}</div>`;
  }
  const sync = isRecord(data?.sync) ? data.sync : {};
  const settings = isRecord(data?.settings) ? data.settings : {};
  const { follow, pinned } = choiceOf(data);
  const online = new Set(listOf(sync.online));
  const shown = accounts.find((account) => account.id === sync.activeId) ?? null;
  const why = Object.hasOwn(REASONS, sync.reason) ? REASONS[sync.reason] : null;
  return html`<div class="account-menu" role="group" aria-label="${TITLE}"><div class="account-menu-title">${TITLE}</div><div class="account-menu-status">${follow ? FOLLOWING : ALWAYS}${
    shown === null ? '' : html`: <strong>${nameOf(shown)}</strong>${why === null ? '' : html` <span class="text-muted">(${why})</span>`}`
  }</div><div class="account-choices">${[
    html`<button type="button" class="account-choice" id="${prefix}-follow" data-action="account-follow" aria-pressed="${pressed(follow)}">${FOLLOW}</button>`,
    ...accounts.map(
      (account) =>
        html`<button type="button" class="account-choice" id="${prefix}-use-${idPart(account.id)}" data-action="account-use" data-id="${account.id}" aria-pressed="${pressed(!follow && pinned === account.id)}" title="Always use ${nameOf(account)}">${nameOf(account)}${
          online.has(account.id) ? html`<span class="account-online">online</span>` : ''
        }</button>`,
    ),
  ]}</div><label class="account-default">${DEFAULT_LABEL}<select class="input-full input-inline" data-input="default-account"><option value="">None</option>${accounts.map(
    (account) => html`<option value="${account.id}"${account.id === settings.defaultAccountId ? html` selected` : ''}>${nameOf(account)}</option>`,
  )}</select></label>${extra}</div>`;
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
