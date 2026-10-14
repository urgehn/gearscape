// Settings view: which account the app shows, where RuneLite is, how setups are
// shown, whether a new Slayer task brings its view up, how fresh the wiki data is,
// and what the app is. Every change goes to
// the main process, which stores it; the view then shows what the main process
// answers.
import '../styles/blocks.css';
import '../styles/settings.css';
import pkg from '../../../package.json';
import { formatAge, formatNumber } from '../../shared/format.js';
import { BOSS_ICON_LICENSE } from '../components/bossIcon.js';
import { SETUP_MODES } from '../components/setupPanel.js';
import { datasetLabel } from '../datasetLabels.js';
import { html } from '../html.js';
import { addAccount, addForm, rsnInput } from './addAccount.js';

const WIKI_URL = 'https://oldschool.runescape.wiki/';
const PLUGIN_HUB_URL = 'https://runelite.net/plugin-hub';
const RUNELITE_URL = 'https://runelite.net/';

// Why the active account is the one shown (SyncState.reason), in words.
const REASONS = {
  manual: 'chosen by hand',
  exporter: 'logged in to RuneLite',
  window: 'logged in to RuneLite',
  last: 'the account that was active last',
  default: 'the default account',
};

const EXPORTER_HINT =
  'Account Data Exporter not found. It adds worn and carried items, quests, diaries and combat achievements. ' +
  'To install it, open the Plugin Hub in RuneLite, search for Account Data Exporter, install it and log in once.';

const LOCAL_PROVIDERS = { runelite: 'RuneLite settings', exporter: 'Account Data Exporter' };

// Shown when the main process did not take the typed folder. It takes only the full path of a
// folder on a local drive: not a relative path and not a network share.
const DIR_REFUSED_TEXT = 'Enter the full path of a folder on this computer';

const SLAYER_AUTO_OPEN_TEXT =
  'With the Account Data Exporter plugin a new task is seen within seconds and the view opens by itself. ' +
  "A task read from RuneLite's own settings can be up to five minutes old, so GearScape then shows a banner and leaves the view alone.";

const nameOf = (accounts, id) => {
  const account = accounts.find((candidate) => candidate.id === id);
  return account ? account.rsn || account.id : id;
};

// The account "Always use" stands for: the one pinned in the settings, else
// the one on screen, else the first known one. null while no account is known.
export function pinChoice({ settings, sync, accounts }) {
  const known = (id) => typeof id === 'string' && accounts.some((account) => account.id === id);
  if (known(settings.selectedAccountId)) return settings.selectedAccountId;
  if (known(sync.activeId)) return sync.activeId;
  return accounts.length > 0 ? accounts[0].id : null;
}

function accountOptions(accounts, selectedId) {
  return accounts.map(
    (account) => html`<option value="${account.id}"${account.id === selectedId ? html` selected` : ''}>${account.rsn || account.id}</option>`,
  );
}

// What stands under the add form after a name was added: whether that account is the one shown
// now (one added while no account was shown is), or how to get it shown.
function addedNote(state, sync) {
  if (!state.added) return '';
  return html`<span class="form-ok">Added ${state.added.rsn}. ${
    sync.activeId === state.added.id
      ? 'It is the account shown now.'
      : 'To show it, choose it under Always use or as the default account.'
  }</span>`;
}

function accountSection({ settings, sync, accounts }, state) {
  const pinned = settings.selectedAccountId !== null;
  const none = accounts.length === 0;
  const choice = pinChoice({ settings, sync, accounts });
  const online = Array.isArray(sync.online) ? sync.online : [];
  return html`<section class="card">
    <div class="card-header"><div class="card-title">Account</div></div>
    <div class="setting-line">Showing: ${
      sync.activeId === null
        ? html`<span class="text-muted">no account</span>`
        : html`<strong>${nameOf(accounts, sync.activeId)}</strong>${
            Object.hasOwn(REASONS, sync.reason) ? html` <span class="text-muted">(${REASONS[sync.reason]})</span>` : ''
          }`
    }</div>
    <div class="option-row">
      <label class="option"><input type="radio" name="account-choice" data-action="follow-runelite"${
        pinned ? '' : html` checked`
      }> Follow the account logged in to RuneLite</label>
    </div>
    <div class="option-row">
      <label class="option"><input type="radio" name="account-choice" data-action="always-use"${pinned ? html` checked` : ''}${
        none ? html` disabled` : ''
      }> Always use</label>
      <select class="input-full input-inline" data-input="selected-account" aria-label="Account to always use"${none ? html` disabled` : ''}>${
        none ? html`<option value="">No accounts known yet</option>` : accountOptions(accounts, choice)
      }</select>
    </div>
    <div class="setting-line">${
      online.length === 0
        ? html`<span class="text-muted">Nobody is logged in to RuneLite right now.</span>`
        : html`Logged in to RuneLite now: ${online.map((id, i) => html`${i > 0 ? ', ' : ''}<strong>${nameOf(accounts, id)}</strong>`)}`
    }</div>
    <div class="option-row">
      <label class="option" for="default-account">Default account</label>
      <select class="input-full input-inline" id="default-account" data-input="default-account"${none ? html` disabled` : ''}>
        <option value="">None</option>${accountOptions(accounts, settings.defaultAccountId)}
      </select>
      <span class="text-muted">Used when no account is logged in</span>
    </div>
    <div class="setting-line setting-sub">Add account by name</div>
    <div class="setting-line text-muted">Looks the name up on the official hiscores. For an account that RuneLite on this computer does not know.</div>
    ${addForm(state, addedNote(state, sync))}
  </section>`;
}

function statusLine(ok, text) {
  return html`<li class="${ok ? 'status-ok' : 'status-missing'}">${text}</li>`;
}

function runeliteSection({ settings, sync }, state) {
  const runelite = sync.runelite ?? {};
  // What the two local providers ran into in their last cycle, if anything.
  const errors = Object.entries(LOCAL_PROVIDERS)
    .map(([key, label]) => [label, sync.providers?.[key]?.error])
    .filter(([, error]) => typeof error === 'string' && error !== '');
  return html`<section class="card">
    <div class="card-header"><div class="card-title">RuneLite</div></div>
    <div class="setting-line">Folder: ${
      runelite.dir ? html`<code class="path">${runelite.dir}</code>` : html`<span class="text-muted">not set</span>`
    } <span class="text-muted">${settings.runeliteDir === null ? '(default)' : '(set by hand)'}</span></div>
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
    <div class="form-row">
      <input type="text" class="input-full" data-input="runelite-dir" data-enter="save-runelite-dir"
        placeholder="Path of another RuneLite folder" aria-label="RuneLite folder" autocomplete="off" spellcheck="false"
        value="${state.dirDraft ?? settings.runeliteDir ?? ''}">
      <button type="button" class="btn btn-primary" data-action="save-runelite-dir">Save</button>
      <button type="button" class="btn" data-action="default-runelite-dir">Use default</button>
    </div>
    ${state.dirRefused ? html`<div class="form-message"><span class="form-error" role="alert">${DIR_REFUSED_TEXT}</span></div>` : ''}
  </section>`;
}

// How every setup is shown (amendment 16.1): the switch of a setup panel, as a setting. Below
// it, for the account on screen, how many items carry the mark "I can't use this" of a setup,
// and the way to take the marks back. unusableCount is null while no account is shown.
function setupSection({ settings, unusableCount }) {
  return html`<section class="card">
    <div class="card-header"><div class="card-title">Setups</div></div>
    ${SETUP_MODES.map(
      ([mode, label]) =>
        html`<div class="option-row"><label class="option"><input type="radio" name="setup-mode" data-action="setup-mode-${mode}"${
          settings.setupMode === mode ? html` checked` : ''
        }> ${label}</label></div>`,
    )}
    <div class="setting-line text-muted">Used for every setup the app shows.</div>
    ${
      Number.isInteger(unusableCount)
        ? html`<div class="setting-line">Items marked as not usable: ${formatNumber(unusableCount)}${
            unusableCount > 0 ? html` <button type="button" class="btn btn-sm" data-action="clear-unusable">Clear the marks</button>` : ''
          }</div>`
        : ''
    }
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

// The inside of the data card. Replaced as a whole while a refresh runs.
function dataSection(datasets, state) {
  return html`<div class="card-header">
      <div>
        <div class="card-title">Wiki data</div>
        <div class="card-sub">What the app downloads from the OSRS Wiki.</div>
      </div>
      <button type="button" class="btn btn-sm" data-action="refresh-data"${state.refreshing ? html` disabled` : ''}>${
        state.refreshing ? 'Refreshing\u2026' : 'Refresh data'
      }</button>
    </div>
    <table class="data-table">
      <thead><tr><th>Dataset</th><th>Downloaded</th><th>Status</th></tr></thead>
      <tbody>${datasets.map(
        (dataset) =>
          html`<tr><td>${datasetLabel(dataset.name)}</td><td>${formatAge(dataset.fetchedAt, state.now)}</td>${datasetStatus(dataset)}</tr>`,
      )}</tbody>
    </table>`;
}

// The boss icons are RuneLite's and come with the app under its BSD 2-Clause License, whose
// conditions ask that its copyright line, the conditions and the disclaimer come with every copy:
// the line names the license and the holder, and the whole text is one click away.
function aboutSection() {
  return html`<section class="card">
    <div class="card-header"><div class="card-title">About</div></div>
    <div class="setting-line">GearScape ${pkg.version}</div>
    <div class="setting-line">
      Data from the OSRS Wiki, CC BY-NC-SA 3.0.
      <button type="button" class="link" data-action="open-external" data-url="${WIKI_URL}">oldschool.runescape.wiki</button>
    </div>
    <div class="setting-line">
      Boss icons from RuneLite, ${BOSS_ICON_LICENSE.name}. ${BOSS_ICON_LICENSE.copyright}.
      <button type="button" class="link" data-action="open-external" data-url="${RUNELITE_URL}">runelite.net</button>
    </div>
    <details class="setting-license"><summary>RuneLite's license</summary><pre>${BOSS_ICON_LICENSE.text}</pre></details>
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
  // Shows what sync found (RuneLite folder, who is online) and the state of the datasets.
  reloadOn: ['sync-status', 'data-status'],

  // Resolves to { settings: Settings, sync: SyncState, accounts: AccountSummary[], datasets: DatasetStatus[],
  // accountId: string|null, unusableCount: int|null }. accountId is the account on screen, null
  // while none is shown. unusableCount is the number of items that account has marked as not
  // usable; null while no account is shown, or when its marks cannot be read.
  async load(api) {
    const [settings, sync, accounts, datasets, active] = await Promise.all([
      api.settings.get(),
      api.accounts.state(),
      api.accounts.list(),
      api.data.status(),
      api.account.get(),
    ]);
    const id = active?.account?.id;
    const unusable = active?.account?.manual?.unusable;
    return {
      settings,
      sync,
      accounts,
      datasets,
      accountId: typeof id === 'string' && id !== '' ? id : null,
      unusableCount: Array.isArray(unusable) ? unusable.length : null,
    };
  },

  // state: { now, dirDraft?, dirRefused?, refreshing?, rsn?, adding?, addError?, added? }
  render(data, state) {
    return html`<div class="stack">
      ${accountSection(data, state)}
      ${runeliteSection(data, state)}
      ${setupSection(data)}
      ${slayerSection(data)}
      <section class="card" id="settings-data">${dataSection(data.datasets, state)}</section>
      ${aboutSection()}
    </div>`;
  },

  actions: {
    // Adds an account by its name. It then stands in both account lists of this card; which
    // account is shown stays what the user set there.
    'add-account': addAccount,

    async 'follow-runelite'(ctx) {
      await ctx.api.accounts.select(null);
      await ctx.reload();
    },

    // Pins the account the select next to the radio button shows.
    async 'always-use'(ctx) {
      const id = pinChoice(ctx.data);
      if (id !== null) await ctx.api.accounts.select(id);
      await ctx.reload();
    },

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

    'setup-mode-bank': (ctx) => saveSettings(ctx, { setupMode: 'bank' }),

    'setup-mode-recommended': (ctx) => saveSettings(ctx, { setupMode: 'recommended' }),

    // Takes back every "I can't use this" of the account the count was shown for. The call
    // names that account: the main process clears nothing when another one is active by now.
    async 'clear-unusable'(ctx) {
      const { accountId } = ctx.data;
      try {
        if (typeof accountId === 'string' && accountId !== '') await ctx.api.account.setManual({ unusable: [] }, accountId);
      } finally {
        await ctx.reload();
      }
    },
  },

  inputs: {
    // Choosing an account in the select pins it.
    async 'selected-account'(ctx, value) {
      if (value === '') return;
      await ctx.api.accounts.select(value);
      await ctx.reload();
    },

    'default-account'(ctx, value) {
      return saveSettings(ctx, { defaultAccountId: value === '' ? null : value });
    },

    'runelite-dir'(ctx, value) {
      ctx.state.dirDraft = value;
    },

    rsn: rsnInput,

    // The check box of the Slayer card. Only a box that is checked turns the setting on.
    'slayer-auto-open'(ctx, value) {
      return saveSettings(ctx, { slayerAutoOpen: value === true });
    },
  },
};
