// Settings view: the options of the app. Where RuneLite is (one line while everything is found),
// which accounts GearScape shows (the hidden ones to be shown again, and a box for every account
// behind "Choose accounts"), whether a new Slayer task brings its view up, what a Wilderness setup
// may risk, how fresh the wiki data is (one line, with its table behind "Details"), and what the
// app is. Which account is shown is chosen in the account menu (components/accountMenu.js), which
// leads to the accounts here, and how a setup is shown on the setup itself. Every change goes to
// the main process, which stores it; the view then shows what the main process answers.
import '../styles/blocks.css';
import '../styles/settings.css';
import { formatAge, formatNumber } from '../../shared/format.js';
import { reason } from '../../shared/setup/reasons.js';
import { KEPT_SETTINGS, LIMIT_SETTINGS, RISK_DEFAULTS } from '../../shared/setup/risk.js';
import { isPremiumTheme } from '../../shared/licensing/freeTier.js';
import { THEMES, themeOf } from '../../shared/themes.js';
import { idPart } from '../components/accountMenu.js';
import { releaseList, versionLines } from '../components/appVersion.js';
import { BOSS_ICON_LICENSE } from '../components/bossIcon.js';
import { CHECK_FILE_ACTIONS, CHECK_FILE_INPUTS, checkFileFold } from '../components/checkFile.js';
import { fold, foldOpen } from '../components/fold.js';
import { reasonList } from '../components/reasonLine.js';
import { datasetLabel } from '../datasetLabels.js';
import { html } from '../html.js';
import { applyTheme, shownTheme } from '../theme.js';

const WIKI_URL = 'https://oldschool.runescape.wiki/';
const PLUGIN_HUB_URL = 'https://runelite.net/plugin-hub';
const RUNELITE_URL = 'https://runelite.net/';

const EXPORTER_HINT =
  'Account Data Exporter not found. It adds worn and carried items, quests, diaries and combat achievements. ' +
  'To install it, open the Plugin Hub in RuneLite, search for Account Data Exporter, install it and log in once.';

const LOCAL_PROVIDERS = { runelite: 'RuneLite settings', exporter: 'Account Data Exporter' };

// Shown when the main process did not take the typed folder. It takes only the full path of a
// folder on a local drive: not a relative path and not a network share.
const DIR_REFUSED_TEXT = 'Enter the full path of a folder on this computer';

// What a hidden account is (sync/index.js), under the count of the accounts.
const HIDDEN_TEXT = 'A hidden account is left out of the account menu, is never shown by itself and is not synced.';
// Where the keyboard focus goes once the accounts changed as a whole: the head of their section.
const ACCOUNTS_HEAD = '[id="settings-accounts-title"]';
// Shown when the main process refused to hide accounts. It keeps at most 500 hidden (settings.js)
// and refuses a change past that as a whole.
const HIDE_REFUSED_TEXT = 'Nothing was hidden: GearScape keeps at most 500 hidden accounts. Show some of them again first.';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const isId = (value) => typeof value === 'string' && value !== '';

const SLAYER_AUTO_OPEN_TEXT =
  'With the Account Data Exporter plugin a new task is seen within seconds and the view opens by itself. ' +
  "A task read from RuneLite's own settings can be up to five minutes old, so GearScape then shows a banner and leaves the view alone.";

function statusLine(ok, text) {
  return html`<li class="${ok ? 'status-ok' : 'status-missing'}">${text}</li>`;
}

// Whether everything the app looks for in RuneLite's folder was found, and nothing went wrong
// in the last cycle of the two local providers.
const runeliteFound = (runelite, errors) => runelite.exists === true && runelite.hasProfiles === true && runelite.hasExporter === true && errors.length === 0;

// The field of another folder, with its two buttons and what the main process refused.
function folderForm(settings, state) {
  return html`<div class="form-row">
      <input type="text" class="input-full" data-input="runelite-dir" data-enter="save-runelite-dir"
        placeholder="Path of another RuneLite folder" aria-label="RuneLite folder" autocomplete="off" spellcheck="false"
        value="${state.dirDraft ?? settings.runeliteDir ?? ''}">
      <button type="button" class="btn btn-primary" data-action="save-runelite-dir">Save</button>
      <button type="button" class="btn" data-action="default-runelite-dir">Use default</button>
    </div>
    ${state.dirRefused ? html`<div class="form-message"><span class="form-error" role="alert">${DIR_REFUSED_TEXT}</span></div>` : ''}`;
}

// Where RuneLite is. While everything is found it is one line, with the field of another folder
// behind "Change folder"; else what was found and what is missing, and what to do about it.
function runeliteSection({ settings, sync }, state) {
  const runelite = sync.runelite ?? {};
  // What the two local providers ran into in their last cycle, if anything.
  const errors = Object.entries(LOCAL_PROVIDERS)
    .map(([key, label]) => [label, sync.providers?.[key]?.error])
    .filter(([, error]) => typeof error === 'string' && error !== '');
  const folder = html`${runelite.dir ? html`<code class="path">${runelite.dir}</code>` : html`<span class="text-muted">not set</span>`} <span class="text-muted">${
    settings.runeliteDir === null ? '(default)' : '(set by hand)'
  }</span>`;
  if (runeliteFound(runelite, errors) && state.dirRefused !== true) {
    return html`<section class="card">
    <div class="card-header"><div class="card-title">RuneLite</div></div>
    <div class="setting-line"><span class="status-ok">RuneLite: found</span> <span class="text-muted">\u00b7</span> ${folder}</div>
    ${fold('runelite', 'Change folder', foldOpen(state, 'runelite') || state.dirDraft !== undefined, folderForm(settings, state))}
  </section>`;
  }
  return html`<section class="card">
    <div class="card-header"><div class="card-title">RuneLite</div></div>
    <div class="setting-line">Folder: ${folder}</div>
    <ul class="status-list">
      ${statusLine(runelite.exists === true, runelite.exists === true ? 'RuneLite folder found' : 'RuneLite folder not found')}
      ${statusLine(
        runelite.hasProfiles === true,
        runelite.hasProfiles === true ? 'Account profiles found' : 'No account profiles found. Log in to the game through RuneLite once.',
      )}
      ${
        runelite.hasExporter === true
          ? statusLine(true, 'Account Data Exporter found')
          : statusLine(
              false,
              html`${EXPORTER_HINT}
                <button type="button" class="link" data-action="open-external" data-url="${PLUGIN_HUB_URL}">Plugin Hub</button>`,
            )
      }
      ${errors.map(([label, error]) => statusLine(false, `${label}: ${error}`))}
    </ul>
    ${folderForm(settings, state)}
  </section>`;
}

// Whether a new Slayer task brings the Slayer view up by itself (amendment 11.8, 16.8), and what
// happens for each source. Only the stored true is on: the main process opens the view for
// nothing else.
function slayerSection({ settings }) {
  return html`<section class="card">
    <div class="card-header"><div class="card-title">Slayer</div></div>
    <div class="option-row"><label class="option"><input type="checkbox" data-input="slayer-auto-open"${
      settings.slayerAutoOpen === true ? html` checked` : ''
    }> Open the Slayer view when my task changes</label></div>
    <div class="setting-line text-muted">${SLAYER_AUTO_OPEN_TEXT}</div>
  </section>`;
}

// What an Activate that did not unlock says, by the reason the main process gives.
const LICENSE_MESSAGES = {
  invalid: 'That key was not recognized.',
  refunded: 'That purchase was refunded.',
  network: 'Could not reach Gumroad. Try again.',
  unavailable: 'The license service is not available.',
};
const LICENSE_UNKNOWN_TEXT = 'The key could not be checked.';

// The licence: whether the paid features are unlocked, whether a key is on file or the owner
// override is on, and a field for a Gumroad key. The key is a draft in the session state until
// Activate (never stored by a keystroke); the answer of the last Activate stays under the field.
function licenseSection({ license }, state) {
  const status = license ?? {};
  const notes = [status.hasLicense === true ? 'license key on file' : null, status.owner === true ? 'owner override on' : null].filter(Boolean);
  const message = state.licenseMessage;
  return html`<section class="card" id="settings-license">
    <div class="card-header"><div class="card-title">License</div></div>
    <div class="setting-line"><span class="${status.unlocked === true ? 'status-ok' : 'status-missing'}">${
      status.unlocked === true ? 'Unlocked' : 'Locked'
    }</span>${notes.length > 0 ? html` <span class="text-muted">· ${notes.join(' · ')}</span>` : ''}</div>
    <div class="form-row">
      <input type="text" class="input-full" data-input="license-key" data-enter="activate-license"
        placeholder="License key" aria-label="License key" autocomplete="off" spellcheck="false"
        value="${state.licenseDraft ?? ''}">
      <button type="button" class="btn btn-primary" data-action="activate-license">Activate</button>
    </div>
    ${message ? html`<div class="form-message"><span class="${message.ok ? 'status-ok' : 'form-error'}" role="alert">${message.text}</span></div>` : ''}
  </section>`;
}

// A small, unlabelled passphrase field at the very end of the page: not a card, no heading. Its
// draft lives only in the session state and is cleared on submit.
function ownerFooter(state) {
  return html`<div class="settings-footer"><input type="password" class="input-inline" data-input="owner-passphrase" data-enter="owner-override"
    aria-label="Passphrase" autocomplete="off" spellcheck="false" value="${state.passphraseDraft ?? ''}"></div>`;
}

// The look the app wears (shared/themes.js): the built-in default or a premium theme. The picker
// is a global input (renderer/index.js), which puts the choice on the root at once, so the whole
// page changes under it; here it is only drawn, with the stored theme selected.
const THEME_TEXT = 'Changes the colours of the whole app. Your choice is kept for every account and after a restart.';
// Whether an item the player is wearing or holding in the inventory right now glows green on the
// setup (the live-gear feature). On by default; the engine sends the live ids only when this is not
// a stored false, so an unchecked box turns the glow off for every setup.
const LIVE_TEXT = 'A green glow on gear you are wearing and items in your inventory right now, on top of the found tick (which also counts your bank). Needs RuneLite open and syncing.';
function appearanceSection({ settings, license }) {
  const unlocked = license?.unlocked === true;
  const chosen = shownTheme(settings?.theme, unlocked);
  return html`<section class="card" id="settings-appearance">
    <div class="card-header"><div class="card-title">Appearance</div></div>
    <div class="option-row settings-select"><label class="settings-select-label" for="settings-theme">Theme</label><select class="input-full input-inline" id="settings-theme" data-input="theme">${
      THEMES.filter(({ id }) => unlocked || !isPremiumTheme(id)).map(({ id, name }) => html`<option value="${id}"${id === chosen ? html` selected` : ''}>${name}</option>`)
    }</select></div>
    <div class="setting-line text-muted">${THEME_TEXT}</div>
    <div class="option-row"><label class="option"><input type="checkbox" data-input="live-gear"${
      settings.liveGear !== false ? html` checked` : ''
    }> Glow gear you have on you right now</label></div>
    <div class="setting-line text-muted">${LIVE_TEXT}</div>
  </section>`;
}

// Whether a short sound plays when the active account finishes something (the completion-sound
// feature). On by default; the renderer plays it for anything but a stored false, so an unchecked
// box is the mute. The sound is synthesised in the renderer (renderer/sound.js); the main process
// only tells the renderer that something was finished.
const SOUND_TEXT = 'A short chime when you finish a Slayer task, an Achievement Diary tier, a quest or a Combat Achievement.';
function soundSection({ settings }) {
  return html`<section class="card">
    <div class="card-header"><div class="card-title">Sounds</div></div>
    <div class="option-row"><label class="option"><input type="checkbox" data-input="completion-sound"${
      settings.completionSound !== false ? html` checked` : ''
    }> Play a sound when something is completed</label></div>
    <div class="setting-line text-muted">${SOUND_TEXT}</div>
  </section>`;
}

// How GearScape updates itself: which channel it follows and a way to check now. Beta is the
// default; the main process re-reads the channel on every check. "Check for updates" is the global
// 'check-update' action of the renderer, which also puts the banner into its checking state.
const UPDATE_CHANNELS = [
  ['beta', 'Beta'],
  ['stable', 'Stable'],
];
const UPDATES_TEXT = 'Beta gets new builds first. Updates install when you restart.';
function updatesSection({ settings }) {
  const chosen = settings?.updateChannel === 'stable' ? 'stable' : 'beta';
  return html`<section class="card" id="settings-updates">
    <div class="card-header"><div class="card-title">Updates</div></div>
    <div class="option-row settings-select"><label class="settings-select-label" for="settings-update-channel">Channel</label><select class="input-full input-inline" id="settings-update-channel" data-input="update-channel">${
      UPDATE_CHANNELS.map(([value, name]) => html`<option value="${value}"${value === chosen ? html` selected` : ''}>${name}</option>`)
    }</select></div>
    <div class="option-row"><button type="button" class="btn btn-sm" data-action="check-update">Check for updates</button></div>
    <div class="setting-line text-muted">${UPDATES_TEXT}</div>
  </section>`;
}

// The labels of the two settings of the Wilderness rule and of their options (the Wilderness spec's
// 6.7): UI text. Their help texts are sentences of the reason catalogue (RISK_SETTING_HELP, and the
// wiki's rule RISK_KEPT_RULE under the items kept).
const KEPT_LABEL = 'Items you keep when you die in the Wilderness';
const LIMIT_LABEL = 'Most an item may cost to lose when it is not kept';
const KEPT_OPTION_LABELS = {
  3: '3 — not skulled',
  4: '4 — not skulled, Protect Item active',
  1: '1 — skulled, Protect Item active',
  0: '0 — skulled',
};
const limitLabel = (limit) => `${formatNumber(limit)} gp`;

// A setting of the rule as the main process reads it (riskProfile of risk.js): a value that is
// none of the options, or none at all, is the default.
const keptOf = (settings) => (KEPT_SETTINGS.includes(settings?.wildernessKept) ? settings.wildernessKept : RISK_DEFAULTS.kept);
const limitOf = (settings) => (LIMIT_SETTINGS.includes(settings?.wildernessLimit) ? settings.wildernessLimit : RISK_DEFAULTS.limit);

// One setting of the rule: its label, its select with the chosen option, and its help lines.
function riskSelect({ id, input, label, options, chosen, help }, now) {
  return html`<div class="option-row settings-select"><label class="settings-select-label" for="${id}">${label}</label><select class="input-full input-inline" id="${id}" data-input="${input}">${options.map(
    ([value, text]) => html`<option value="${String(value)}"${value === chosen ? html` selected` : ''}>${text}</option>`,
  )}</select></div>
    <div class="settings-help">${reasonList(help, now)}</div>`;
}

// What a Wilderness setup may risk (the Wilderness plan's 5.8): the items the game keeps on a death,
// with the wiki's rule for the setting chosen, and the most an item may cost to lose when it is not
// kept. Each select keeps the keyboard focus by its id when the view is shown again.
function wildernessSection({ settings }, state) {
  const kept = keptOf(settings);
  const limit = limitOf(settings);
  return html`<section class="card" id="settings-wilderness">
    <div class="card-header"><div class="card-title">Wilderness</div></div>
    ${riskSelect({
      id: 'settings-wilderness-kept',
      input: 'wilderness-kept',
      label: KEPT_LABEL,
      options: KEPT_SETTINGS.map((option) => [option, KEPT_OPTION_LABELS[option]]),
      chosen: kept,
      help: [reason('RISK_SETTING_HELP', { setting: 'kept' }), reason('RISK_KEPT_RULE', { setting: kept })],
    }, state.now)}
    ${riskSelect({
      id: 'settings-wilderness-limit',
      input: 'wilderness-limit',
      label: LIMIT_LABEL,
      options: LIMIT_SETTINGS.map((option) => [option, limitLabel(option)]),
      chosen: limit,
      help: [reason('RISK_SETTING_HELP', { setting: 'limit' })],
    }, state.now)}
  </section>`;
}

// The option a select of the rule names: the delegated listener hands its value over as a string
// (renderer/index.js), and the main process keeps only the number. undefined for a string that
// names none of them.
const optionNamed = (options, value) => options.find((option) => String(option) === value);

// The accounts GearScape knows, sorted by name: those it shows (accounts.list) and those hidden
// from it (settings), each { id, name, hidden }. A hidden account is named by the name kept with
// it, else by the one in an `rsn:` id.
function knownAccounts({ settings, accounts }) {
  const kept = isRecord(settings?.hiddenAccountNames) ? settings.hiddenAccountNames : {};
  const hiddenName = (id) => {
    if (Object.hasOwn(kept, id) && isId(kept[id])) return kept[id];
    return id.startsWith('rsn:') && id.length > 4 ? id.slice(4) : 'Unnamed account';
  };
  const hiddenIds = new Set(listOf(settings?.hiddenAccountIds).filter(isId));
  const hidden = [...hiddenIds].map((id) => ({ id, name: hiddenName(id), hidden: true }));
  // An account hidden while the view loaded can be in both lists for a moment: it counts as hidden.
  const shown = listOf(accounts)
    .filter((account) => isRecord(account) && isId(account.id) && !hiddenIds.has(account.id))
    .map((account) => ({ id: account.id, name: isId(account.rsn) ? account.rsn : account.id, hidden: false }));
  return [...shown, ...hidden].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || (a.id < b.id ? -1 : 1));
}

// The hidden accounts by name, each with "Show again", and "Show all" where there are several.
function hiddenList(hidden) {
  return html`<div class="settings-hidden" id="settings-hidden"><div class="settings-hidden-head"><span class="settings-sub">Hidden (${hidden.length})</span>${
    hidden.length > 1 ? html`<button type="button" class="btn btn-sm" id="settings-show-all" data-action="accounts-show-all">Show all</button>` : ''
  }</div><ul class="settings-account-list">${hidden.map(
    (account) =>
      html`<li class="settings-account"><span class="settings-account-name">${account.name}</span><button type="button" class="btn btn-sm" id="settings-again-${idPart(account.id)}" data-action="account-show" data-id="${account.id}" aria-label="Show again: ${account.name}">Show again</button></li>`,
  )}</ul></div>`;
}

// A box per account: ticked, the account is shown; not ticked, it is hidden. The account on
// screen says so.
function accountBoxes(known, activeId) {
  return html`<fieldset class="settings-account-checks"><legend class="settings-sub">Show in GearScape</legend><ul class="settings-account-grid">${known.map(
    (account) =>
      html`<li><label class="option"><input type="checkbox" id="settings-shown-${idPart(account.id)}" data-action="account-shown" data-id="${account.id}" data-shown="${account.hidden ? 'false' : 'true'}"${
        account.hidden ? '' : html` checked`
      }> ${account.name}</label>${account.id === activeId ? html` <span class="text-muted">shown now</span>` : ''}</li>`,
  )}</ul></fieldset>`;
}

// Which accounts GearScape shows: how many of those it knows, the hidden ones to be shown again,
// the way to hide all but the one on screen, and behind "Choose accounts" a box for every one.
// Nothing while it knows no account. Its head takes the keyboard focus when the account menu
// leads here ("Manage accounts"), which opens the boxes as well.
function accountsSection(data, state) {
  const known = knownAccounts(data);
  if (known.length === 0) return '';
  const shown = known.filter((account) => !account.hidden);
  const hidden = known.filter((account) => account.hidden);
  const activeId = shown.some((account) => account.id === data.sync?.activeId) ? data.sync.activeId : null;
  return html`<section class="card" id="settings-accounts">
    <div class="card-header" id="settings-accounts-title" tabindex="-1"><div class="card-title">Accounts</div></div>
    <div class="settings-accounts-line"><span>${shown.length} of ${known.length} ${known.length === 1 ? 'account' : 'accounts'} shown in GearScape</span>${
      activeId !== null && shown.length > 1
        ? html`<button type="button" class="btn btn-sm" id="settings-hide-others" data-action="accounts-hide-others">Hide all except the current one</button>`
        : ''
    }</div>
    <div class="setting-line text-muted">${HIDDEN_TEXT}</div>
    ${state.hideRefused ? html`<div class="form-message"><span class="form-error" role="alert">${HIDE_REFUSED_TEXT}</span></div>` : ''}
    ${hidden.length > 0 ? hiddenList(hidden) : ''}
    ${fold('account-list', `Choose accounts (${known.length})`, foldOpen(state, 'account-list'), accountBoxes(known, activeId), 'settings-account-fold')}
  </section>`;
}

// Asks the main process to change which accounts are hidden, then shows the view again, also
// when that failed. `call` is what to ask, or null for nothing. `hiding`: the call hides accounts,
// so a refusal is the limit of hidden accounts, which the section then names.
async function changeAccounts(ctx, call, hiding = false) {
  ctx.state.hideRefused = false;
  try {
    if (call !== null) await call();
  } catch (error) {
    ctx.state.hideRefused = hiding;
    throw error;
  } finally {
    await ctx.reload();
  }
}

// `stale`: the copy in use is past its refresh interval. The main process answers a view with
// such a copy at once and fetches a new one meanwhile, so it must not read as "OK" here.
function datasetStatus(dataset) {
  const stale = dataset.stale === true;
  if (typeof dataset.error === 'string' && dataset.error !== '') {
    return html`<td class="status-missing">${dataset.error}${stale ? ' \u00b7 older than its refresh interval' : ''}</td>`;
  }
  if (dataset.fetchedAt === null) return html`<td class="text-muted">Not downloaded yet</td>`;
  return stale ? html`<td class="text-muted">Older than its refresh interval</td>` : html`<td class="status-ok">OK</td>`;
}

// Whether a dataset is up to date: downloaded, within its refresh interval, and refreshed
// without an error.
const upToDate = (dataset) => dataset.fetchedAt !== null && dataset.stale !== true && !(typeof dataset.error === 'string' && dataset.error !== '');

// The state of the datasets in one line: how many are up to date, how many are not downloaded yet
// or could not be updated, and when the last download was.
function datasetsLine(datasets, now) {
  const ok = datasets.filter(upToDate).length;
  const missing = datasets.filter((dataset) => dataset.fetchedAt === null).length;
  const failed = datasets.filter((dataset) => typeof dataset.error === 'string' && dataset.error !== '').length;
  const last = Math.max(0, ...datasets.map((dataset) => (Number.isFinite(dataset.fetchedAt) ? dataset.fetchedAt : 0)));
  const parts = [`${ok} of ${datasets.length} datasets up to date`];
  if (missing > 0) parts.push(`${missing} not downloaded yet`);
  if (failed > 0) parts.push(`${failed} could not be updated`);
  if (last > 0) parts.push(`last download ${formatAge(last, now)}`);
  return parts.join(' \u00b7 ');
}

// The inside of the data card: one line, the button that updates the data, the table of the
// datasets behind "Details", and the file for a test against the game. Replaced as a whole while an
// update runs.
function dataSection(datasets, state) {
  const ok = datasets.every(upToDate);
  return html`<div class="card-header"><div class="card-title">Wiki data</div></div>
    <div class="settings-data-line"><span class="${ok ? 'status-ok' : 'status-missing'}">${datasetsLine(datasets, state.now)}</span><button type="button" class="btn btn-sm" data-action="refresh-data"${state.refreshing ? html` disabled` : ''}>${
      state.refreshing ? 'Updating\u2026' : 'Update wiki data'
    }</button></div>
    ${fold('datasets', 'Details', foldOpen(state, 'datasets'), html`<table class="data-table">
      <thead><tr><th>Dataset</th><th>Downloaded</th><th>Status</th></tr></thead>
      <tbody>${datasets.map(
        (dataset) =>
          html`<tr><td>${datasetLabel(dataset.name)}</td><td>${formatAge(dataset.fetchedAt, state.now)}</td>${datasetStatus(dataset)}</tr>`,
      )}</tbody>
    </table>`, 'settings-datasets')}
    ${checkFileFold(state)}`;
}

// The boss icons are RuneLite's and come with the app under its BSD 2-Clause License, whose
// conditions ask that its copyright line, the conditions and the disclaimer come with every copy:
// the line names the license and the holder, and the whole text is one click away, behind a fold
// as every other part of the app that is read on request.
const JAGEX_DISCLAIMER = 'This content is not endorsed by or affiliated with Jagex.';
function aboutSection(data, state) {
  return html`<section class="card">
    <div class="card-header"><div class="card-title">About</div></div>
    ${versionLines(data.settings?.installed ?? null)}
    ${fold('news', "What's new", foldOpen(state, 'news'), releaseList(), 'setting-news')}
    <div class="setting-line">
      Data from the OSRS Wiki, CC BY-NC-SA 3.0.
      <button type="button" class="link" data-action="open-external" data-url="${WIKI_URL}">oldschool.runescape.wiki</button>
    </div>
    <div class="setting-line">
      Boss icons from RuneLite, ${BOSS_ICON_LICENSE.name}. ${BOSS_ICON_LICENSE.copyright}.
      <button type="button" class="link" data-action="open-external" data-url="${RUNELITE_URL}">runelite.net</button>
    </div>
    <div class="setting-line">${JAGEX_DISCLAIMER}</div>
    ${fold('license', "RuneLite's license", foldOpen(state, 'license'), html`<pre>${BOSS_ICON_LICENSE.text}</pre>`, 'setting-license')}
  </section>`;
}

// Sends a settings change to the main process and shows what it answers. The
// view is rendered anew even when saving failed: the main process keeps a
// change for the session when the file cannot be written.
async function saveSettings(ctx, patch) {
  try {
    await ctx.api.settings.set(patch);
  } finally {
    await ctx.reload();
  }
}

export default {
  id: 'settings',
  title: 'Settings',
  // Shows what sync found (the RuneLite folder) and the state of the datasets.
  reloadOn: ['sync-status', 'data-status'],

  // Resolves to { settings: Settings, sync: SyncState, datasets: DatasetStatus[], accounts:
  // AccountSummary[] }: the accounts it shows; the hidden ones are in the settings.
  async load(api) {
    const [settings, sync, datasets, accounts, license] = await Promise.all([
      api.settings.get(),
      api.accounts.state(),
      api.data.status(),
      api.accounts.list(),
      api.license.get(),
    ]);
    return { settings, sync, datasets, accounts, license };
  },

  // state: { now, dirDraft?, dirRefused?, refreshing?, hideRefused?, shared? }, and that of the check file (checkFile.js)
  render(data, state) {
    return html`<div class="stack">
      <div class="section-header"><div class="section-title">Settings</div><div class="section-desc">Folder, accounts, look and license.</div></div>
      ${runeliteSection(data, state)}
      ${accountsSection(data, state)}
      ${appearanceSection(data)}
      ${soundSection(data)}
      ${updatesSection(data)}
      ${slayerSection(data)}
      ${wildernessSection(data, state)}
      <section class="card" id="settings-data">${dataSection(data.datasets, state)}</section>
      ${licenseSection(data, state)}
      ${aboutSection(data, state)}
      <div class="divider" role="separator"></div>
      ${ownerFooter(state)}
    </div>`;
  },

  actions: {
    ...CHECK_FILE_ACTIONS,

    // An empty field means the default folder, as "Use default" does. The main process takes only
    // the full path of a folder on this computer and answers any other text with the settings as
    // they were, so the answer is where the view learns that a folder was refused.
    async 'save-runelite-dir'(ctx) {
      const { state } = ctx;
      const typed = (state.dirDraft ?? ctx.data.settings.runeliteDir ?? '').trim();
      const wanted = typed === '' ? null : typed;
      state.dirRefused = false;
      try {
        const saved = await ctx.api.settings.set({ runeliteDir: wanted });
        state.dirRefused = saved !== null && typeof saved === 'object' && saved.runeliteDir !== wanted;
      } finally {
        // A refused folder stays in the field to be corrected. Otherwise the draft goes and the
        // field shows the stored folder again, also when the file could not be saved.
        if (!state.dirRefused) delete state.dirDraft;
        await ctx.reload();
      }
    },

    'default-runelite-dir'(ctx) {
      delete ctx.state.dirDraft;
      ctx.state.dirRefused = false;
      return saveSettings(ctx, { runeliteDir: null });
    },

    // "Activate": verifies the typed key. The key is trimmed first: a pasted key often carries
    // whitespace, and what is sent is what gets verified and stored. The draft stays on a failure
    // so it can be corrected, and goes on success.
    async 'activate-license'(ctx) {
      const { state } = ctx;
      const key = (state.licenseDraft ?? '').trim();
      if (key === '') {
        state.licenseMessage = { ok: false, text: 'Enter a license key.' };
        return ctx.reload();
      }
      try {
        const result = await ctx.api.license.activate(key);
        if (result?.ok === true) {
          state.licenseMessage = { ok: true, text: 'Unlocked' };
          delete state.licenseDraft;
          // A premium theme stored while locked showed as the default; it takes effect now.
          applyTheme(shownTheme(ctx.data?.settings?.theme, true));
        } else {
          state.licenseMessage = { ok: false, text: LICENSE_MESSAGES[result?.reason] ?? LICENSE_UNKNOWN_TEXT };
        }
      } catch {
        // The call itself failed (no answer from the main process): treat it like a network failure
        // so the previous message does not stay.
        state.licenseMessage = { ok: false, text: LICENSE_MESSAGES.network ?? LICENSE_UNKNOWN_TEXT };
      } finally {
        await ctx.reload();
      }
    },

    // The owner override: the passphrase is sent once and cleared from the state at once, whatever
    // the answer. Nothing is said on a wrong one beyond the status line staying as it was.
    async 'owner-override'(ctx) {
      const { state } = ctx;
      const passphrase = state.passphraseDraft ?? '';
      delete state.passphraseDraft;
      if (passphrase === '') return;
      try {
        await ctx.api.license.override(passphrase);
      } finally {
        await ctx.reload();
      }
    },

    // "Update wiki data": downloads every dataset anew.
    async 'refresh-data'(ctx) {
      const { state } = ctx;
      if (state.refreshing) return;
      state.refreshing = true;
      ctx.patch('#settings-data', dataSection(ctx.data.datasets, state));
      try {
        await ctx.api.data.refresh();
      } finally {
        state.refreshing = false;
        await ctx.reload();
      }
    },

    // "Show again" of a hidden account (dataset.id). Its row goes, so the keyboard focus goes to
    // the row that takes its place, else to the last one, else to the head of the section.
    async 'account-show'(ctx, dataset) {
      const id = dataset?.id;
      const place = knownAccounts(ctx.data ?? {}).filter((account) => account.hidden).findIndex((account) => account.id === id);
      await changeAccounts(ctx, isId(id) ? () => ctx.api.accounts.show(id) : null);
      const row = (which) => ctx.focus(`#settings-hidden li:${which} > button`);
      if (!row(`nth-child(${place + 1})`) && !row('last-child')) ctx.focus(ACCOUNTS_HEAD);
    },

    // "Show all": every hidden account at once.
    async 'accounts-show-all'(ctx) {
      const ids = listOf(ctx.data?.settings?.hiddenAccountIds).filter(isId);
      await changeAccounts(ctx, ids.length > 0 ? () => ctx.api.accounts.show(ids) : null);
      ctx.focus(ACCOUNTS_HEAD);
    },

    // A box of "Choose accounts": hides the account that was shown (data-shown "true"), shows the
    // one that was hidden. The box keeps the keyboard focus by its id.
    'account-shown'(ctx, dataset) {
      const id = dataset?.id;
      const hide = dataset?.shown === 'true';
      return changeAccounts(ctx, isId(id) ? () => (hide ? ctx.api.accounts.hide(id) : ctx.api.accounts.show(id)) : null, hide);
    },

    // "Hide all except the current one": every account shown but the one on screen, at once.
    async 'accounts-hide-others'(ctx) {
      const activeId = ctx.data?.sync?.activeId;
      const ids = knownAccounts(ctx.data ?? {})
        .filter((account) => !account.hidden && account.id !== activeId)
        .map((account) => account.id);
      await changeAccounts(ctx, isId(activeId) && ids.length > 0 ? () => ctx.api.accounts.hide(ids) : null, true);
      ctx.focus(ACCOUNTS_HEAD);
    },
  },

  inputs: {
    ...CHECK_FILE_INPUTS,

    'runelite-dir'(ctx, value) {
      ctx.state.dirDraft = value;
    },

    // The drafts of the licence key and of the owner passphrase: the session state only.
    'license-key'(ctx, value) {
      ctx.state.licenseDraft = value;
    },

    'owner-passphrase'(ctx, value) {
      ctx.state.passphraseDraft = value;
    },

    // The check box of the Slayer card. Only a box that is checked turns the setting on.
    'slayer-auto-open'(ctx, value) {
      return saveSettings(ctx, { slayerAutoOpen: value === true });
    },

    // The check box of the Sounds card. Only a box that is checked keeps the sound on.
    'completion-sound'(ctx, value) {
      return saveSettings(ctx, { completionSound: value === true });
    },

    // The check box of the Appearance card for the live-gear glow. Only a box that is checked keeps
    // the glow on; unchecked, the engine sends no live ids, so nothing glows on any setup.
    'live-gear'(ctx, value) {
      return saveSettings(ctx, { liveGear: value === true });
    },

    // The channel select of the Updates card. Anything but 'stable' is beta.
    'update-channel'(ctx, value) {
      return saveSettings(ctx, { updateChannel: value === 'stable' ? 'stable' : 'beta' });
    },

    // The theme picker (appearanceSection). The root carries the choice at once (renderer/theme.js),
    // so the whole page changes under it, and the setting holds it for every account and after a
    // restart; a value that names no theme is the default. applyTheme does nothing where there is no
    // document, so a test can call this handler.
    async theme(ctx, value) {
      const theme = themeOf(value);
      const license = await ctx.api.license?.get?.().catch(() => null);
      applyTheme(shownTheme(theme, license?.unlocked === true));
      return saveSettings(ctx, { theme });
    },

    // The selects of the Wilderness card. A value that names no option saves nothing; the view is
    // shown again either way, with the setting as the main process holds it.
    'wilderness-kept'(ctx, value) {
      const kept = optionNamed(KEPT_SETTINGS, value);
      return kept === undefined ? ctx.reload() : saveSettings(ctx, { wildernessKept: kept });
    },

    'wilderness-limit'(ctx, value) {
      const limit = optionNamed(LIMIT_SETTINGS, value);
      return limit === undefined ? ctx.reload() : saveSettings(ctx, { wildernessLimit: limit });
    },
  },
};
