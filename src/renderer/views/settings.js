// Settings view: the options of the app. Where RuneLite is (one line while everything is found),
// whether a new Slayer task brings its view up, how fresh the wiki data is (one line, with its
// table behind "Details"), and what the app is. Which account is shown is chosen in the account
// menu (components/accountMenu.js), and how a setup is shown on the setup itself. Every change
// goes to the main process, which stores it; the view then shows what the main process answers.
import '../styles/blocks.css';
import '../styles/settings.css';
import pkg from '../../../package.json';
import { formatAge } from '../../shared/format.js';
import { BOSS_ICON_LICENSE } from '../components/bossIcon.js';
import { fold, foldOpen } from '../components/fold.js';
import { datasetLabel } from '../datasetLabels.js';
import { html } from '../html.js';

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

// The inside of the data card: one line, the button that updates the data, and the table of the
// datasets behind "Details". Replaced as a whole while an update runs.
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
    </table>`, 'settings-datasets')}`;
}

// The boss icons are RuneLite's and come with the app under its BSD 2-Clause License, whose
// conditions ask that its copyright line, the conditions and the disclaimer come with every copy:
// the line names the license and the holder, and the whole text is one click away, behind a fold
// as every other part of the app that is read on request.
function aboutSection(state) {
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

  // Resolves to { settings: Settings, sync: SyncState, datasets: DatasetStatus[] }.
  async load(api) {
    const [settings, sync, datasets] = await Promise.all([api.settings.get(), api.accounts.state(), api.data.status()]);
    return { settings, sync, datasets };
  },

  // state: { now, dirDraft?, dirRefused?, refreshing?, shared? }
  render(data, state) {
    return html`<div class="stack">
      ${runeliteSection(data, state)}
      ${slayerSection(data)}
      <section class="card" id="settings-data">${dataSection(data.datasets, state)}</section>
      ${aboutSection(state)}
    </div>`;
  },

  actions: {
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
  },

  inputs: {
    'runelite-dir'(ctx, value) {
      ctx.state.dirDraft = value;
    },

    // The check box of the Slayer card. Only a box that is checked turns the setting on.
    'slayer-auto-open'(ctx, value) {
      return saveSettings(ctx, { slayerAutoOpen: value === true });
    },
  },
};
