import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { isAllowedExternal } from '../../../src/main/ipc.js';
import { BOSS_ICON_LICENSE } from '../../../src/renderer/components/bossIcon.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import settingsView from '../../../src/renderer/views/settings.js';
import {
  FRESH_INSTALL,
  HOSTILE,
  HOSTILE_ESCAPED,
  MINUTE,
  NOW,
  appSettings,
  count,
  datasets,
  fakeContext,
  settingsData,
  syncState,
} from './samples.js';

const { version } = createRequire(import.meta.url)('../../../package.json');

const render = (data, state = {}) => toString(settingsView.render(data, { now: NOW, ...state }));
// The card with that title, up to the end of its section.
const card = (markup, title) => {
  const start = markup.indexOf(`<div class="card-title">${title}</div>`);
  return markup.slice(start, markup.indexOf('</section>', start));
};
// The state of the view with a fold open, as the state every view shares holds it.
const opened = (...names) => ({ shared: { folds: Object.fromEntries(names.map((name) => [name, true])) } });

describe('settings view', () => {
  it('is the view the contract describes', () => {
    expect(settingsView.id).toBe('settings');
    expect(settingsView.title).toBe('Settings');
    expect(settingsView.render).toBeTypeOf('function');
    // The options of the app only: the account is chosen in the account menu, a setup's mode on the setup.
    expect(Object.keys(settingsView.actions)).toEqual(['save-runelite-dir', 'default-runelite-dir', 'refresh-data']);
    expect(Object.keys(settingsView.inputs)).toEqual(['runelite-dir', 'slayer-auto-open']);
  });

  it('is rendered again when sync or the datasets report something new', () => {
    expect(settingsView.reloadOn).toEqual(['sync-status', 'data-status']);
  });

  it('loads the settings, the sync state and the dataset status', async () => {
    const data = settingsData();
    const api = {
      settings: { get: vi.fn(async () => data.settings) },
      accounts: { state: vi.fn(async () => data.sync) },
      data: { status: vi.fn(async () => data.datasets) },
    };

    expect(await settingsView.load(api)).toEqual(data);
  });

  it('has the cards of the options of the app, in this order, and nothing of an account', () => {
    const markup = render(settingsData());
    const titles = [...markup.matchAll(/<div class="card-title">([^<]*)<\/div>/g)].map((match) => match[1]);

    expect(titles).toEqual(['RuneLite', 'Slayer', 'Wiki data', 'About']);
    expect(markup).not.toMatch(/Setups|setup-mode|account-choice|data-input="rsn"|Default account/);
  });

  // Amendment 11.8 and 16.8: whether a new Slayer task brings the Slayer view up by itself.
  describe('the Slayer section', () => {
    const CHECKBOX = /<input type="checkbox" data-input="slayer-auto-open"([^>]*)>/;
    const EXPLAINED =
      'With the Account Data Exporter plugin a new task is seen within seconds and the view opens by itself. ' +
      'A task read from RuneLite&#39;s own settings can be up to five minutes old, so GearScape then shows a banner and leaves the view alone.';

    it('settings view: the Slayer card shows the setting and says what happens for each source', () => {
      const on = card(render(settingsData()), 'Slayer');

      expect(on).toMatch(/<label class="option"><input type="checkbox" data-input="slayer-auto-open" checked> Open the Slayer view when my task changes<\/label>/);
      // What happens for each source, under the setting.
      expect(on).toContain(EXPLAINED);
      expect(on.indexOf('slayer-auto-open')).toBeLessThan(on.indexOf('With the Account Data Exporter'));

      // Off where the setting is off. Only the stored true is on, as for the main process,
      // which opens the view for nothing else.
      expect(card(render(settingsData({ settings: appSettings({ slayerAutoOpen: false }) })), 'Slayer').match(CHECKBOX)[1]).toBe('');
      expect(card(render(settingsData({ settings: appSettings({ slayerAutoOpen: 'yes' }) })), 'Slayer').match(CHECKBOX)[1]).toBe('');
      // The setting is the app's: it is there on a first start, without an account, at its default.
      expect(card(render(FRESH_INSTALL().settings), 'Slayer').match(CHECKBOX)[1]).toBe(' checked');

      // Between RuneLite and the wiki data.
      const markup = render(settingsData());
      const at = (title) => markup.indexOf(`<div class="card-title">${title}</div>`);
      expect(at('RuneLite')).toBeLessThan(at('Slayer'));
      expect(at('Slayer')).toBeLessThan(at('Wiki data'));
    });

    it('settings view: slayer-auto-open stores the checkbox', async () => {
      const api = { settings: { set: vi.fn(async (patch) => appSettings(patch)) } };
      const ctx = fakeContext(vi, { api, data: settingsData() });

      await settingsView.inputs['slayer-auto-open'](ctx, false);
      expect(api.settings.set.mock.calls).toEqual([[{ slayerAutoOpen: false }]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);

      await settingsView.inputs['slayer-auto-open'](ctx, true);
      expect(api.settings.set.mock.calls[1]).toEqual([{ slayerAutoOpen: true }]);
      expect(ctx.reload).toHaveBeenCalledTimes(2);

      // Only a checked box is on: what else arrives is off.
      await settingsView.inputs['slayer-auto-open'](ctx, 'on');
      expect(api.settings.set.mock.calls[2]).toEqual([{ slayerAutoOpen: false }]);

      // The view is shown again when saving failed, and the error is passed on.
      const failing = fakeContext(vi, { api: { settings: { set: vi.fn(async () => { throw new Error('disk full'); }) } }, data: settingsData() });
      await expect(settingsView.inputs['slayer-auto-open'](failing, false)).rejects.toThrow('disk full');
      expect(failing.reload).toHaveBeenCalledTimes(1);
    });
  });

  it('lists the datasets of the wiki\'s own API by their labels, under "Details"', () => {
    const names = ['gear-tables', 'item-index', 'monsters', 'boss-pages', 'money-making', 'combat-achievements', 'slayer-tasks'];
    const markup = card(render(settingsData({ datasets: datasets().filter((entry) => names.includes(entry.name)) }), opened('datasets')), 'Wiki data');

    expect([...markup.matchAll(/<tr><td>([^<]*)<\/td>/g)].map((match) => match[1])).toEqual([
      'Wiki gear tables',
      'Item names',
      'Monsters',
      'Boss requirements',
      'Money making guides',
      'Combat Achievements',
      'Slayer task pages',
    ]);
    // No dataset of the registry is shown by its internal name.
    for (const name of names) expect(markup).not.toContain(`>${name}<`);
  });
});

describe('the RuneLite section', () => {
  const found = { dir: 'C:\\Users\\tester\\.runelite', exists: true, hasProfiles: true, hasExporter: true };

  it('shows the folder and that it is the default one', () => {
    const markup = card(render(settingsData()), 'RuneLite');

    expect(markup).toContain('Folder: <code class="path">C:\\Users\\tester\\.runelite</code> <span class="text-muted">(default)</span>');
  });

  it('shows that the folder was set by hand, and offers it for editing behind "Change folder" while everything is found', () => {
    const data = settingsData({
      settings: appSettings({ runeliteDir: 'D:\\Games\\RuneLite' }),
      sync: syncState({ runelite: { ...found, dir: 'D:\\Games\\RuneLite' } }),
    });
    const closed = card(render(data), 'RuneLite');
    const markup = card(render(data, opened('runelite')), 'RuneLite');

    expect(closed).toContain('<code class="path">D:\\Games\\RuneLite</code> <span class="text-muted">(set by hand)</span>');
    expect(closed).toContain('data-fold="runelite" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>Change folder</button>');
    expect(closed).not.toContain('data-input="runelite-dir"');
    expect(markup).toMatch(/<input type="text"[^>]*data-input="runelite-dir"[^>]*data-enter="save-runelite-dir"[^>]*value="D:\\Games\\RuneLite">/);
  });

  it('keeps a folder that is being typed when the view is rendered again', () => {
    const markup = card(render(settingsData(), { dirDraft: 'E:\\Rune"Lite' }), 'RuneLite');

    expect(markup).toMatch(/data-input="runelite-dir"[^>]*value="E:\\Rune&quot;Lite">/);
  });

  it('has an empty field while the default folder is in use', () => {
    expect(card(render(settingsData()), 'RuneLite')).toMatch(/data-input="runelite-dir"[^>]*value="">/);
  });

  it('is one line while everything is found, and lists what was found otherwise', () => {
    const markup = card(render(settingsData({ sync: syncState({ runelite: found }) })), 'RuneLite');

    expect(markup).toContain('<div class="setting-line"><span class="status-ok">RuneLite: found</span> <span class="text-muted">\u00b7</span> <code class="path">C:\\Users\\tester\\.runelite</code> <span class="text-muted">(default)</span></div>');
    expect(markup).not.toContain('status-list');
    expect(markup).not.toContain('status-missing');
    // With the Exporter missing the list says what was found and what was not.
    const partly = card(render(settingsData()), 'RuneLite');
    expect(partly).toContain('<li class="status-ok">RuneLite folder found</li>');
    expect(partly).toContain('<li class="status-ok">Account profiles found</li>');
    expect(partly).toContain('<li class="status-missing">Account Data Exporter not found.');
    // A folder that was refused is shown with its message, also where everything else is found.
    expect(card(render(settingsData({ sync: syncState({ runelite: found }) }), { dirRefused: true, dirDraft: 'x' }), 'RuneLite')).toContain('Enter the full path of a folder on this computer');
  });

  it('reports what is missing and what to do about it', () => {
    const missing = { dir: 'C:\\Users\\tester\\.runelite', exists: false, hasProfiles: false, hasExporter: false };
    const markup = card(render(settingsData({ sync: syncState({ runelite: missing }) })), 'RuneLite');

    expect(markup).toContain('<li class="status-missing">RuneLite folder not found</li>');
    expect(markup).toContain('<li class="status-missing">No account profiles found. Log in to the game through RuneLite once.</li>');
    expect(markup).toContain('<li class="status-missing">Account Data Exporter not found.');
    expect(markup).not.toContain('status-ok');
  });

  it('explains how to install Account Data Exporter from the Plugin Hub', () => {
    const markup = card(render(settingsData()), 'RuneLite');

    expect(markup).toContain('open the Plugin Hub in RuneLite, search for Account Data Exporter, install it and log in once.');
    expect(markup).toContain('<button type="button" class="link" data-action="open-external" data-url="https://runelite.net/plugin-hub">Plugin Hub</button>');
  });

  it('shows what the local providers ran into', () => {
    const providers = {
      hiscores: { at: null, error: 'not found on hiscores' },
      runelite: { at: null, error: 'EBUSY: resource busy' },
      exporter: { at: null, error: 'schema version 2.0.0 is not supported' },
    };
    const markup = card(render(settingsData({ sync: syncState({ providers }) })), 'RuneLite');

    expect(markup).toContain('<li class="status-missing">RuneLite settings: EBUSY: resource busy</li>');
    expect(markup).toContain('<li class="status-missing">Account Data Exporter: schema version 2.0.0 is not supported</li>');
    expect(markup).not.toContain('not found on hiscores');
  });

  it('has a Save and a Use default button', () => {
    const markup = card(render(settingsData()), 'RuneLite');

    expect(markup).toContain('<button type="button" class="btn btn-primary" data-action="save-runelite-dir">Save</button>');
    expect(markup).toContain('<button type="button" class="btn" data-action="default-runelite-dir">Use default</button>');
  });

  it('says "not set" when sync has no folder to report', () => {
    const markup = card(render(settingsData({ sync: syncState({ runelite: { dir: null, exists: false, hasProfiles: false, hasExporter: false } }) })), 'RuneLite');

    expect(markup).toContain('Folder: <span class="text-muted">not set</span>');
  });
});

describe('the Wiki data section', () => {
  // The rows of the table behind "Details", which is opened for them.
  const rows = (markup) => [...card(markup, 'Wiki data').matchAll(/<tr><td>([^<]*)<\/td><td>([^<]*)<\/td><td class="([^"]*)">([^<]*)<\/td><\/tr>/g)].map((m) => m.slice(1));
  const render = (data, state = {}) => toString(settingsView.render(data, { now: NOW, ...opened('datasets'), ...state }));

  // The seven datasets of the wiki's own API, as they stand under the four of the prices and the calculator.
  const WIKI_ROWS = [
    ['Wiki gear tables', '3 h ago', 'status-ok', 'OK'],
    ['Item names', '2 d ago', 'status-ok', 'OK'],
    ['Monsters', '3 h ago', 'status-ok', 'OK'],
    ['Boss requirements', '3 h ago', 'status-ok', 'OK'],
    ['Money making guides', '3 h ago', 'status-ok', 'OK'],
    ['Combat Achievements', '3 h ago', 'status-ok', 'OK'],
    ['Slayer task pages', '3 h ago', 'status-ok', 'OK'],
  ];

  it('lists each dataset with its age and status', () => {
    expect(rows(render(settingsData()))).toEqual([
      ['Item list', '3 h ago', 'status-ok', 'OK'],
      ['Grand Exchange prices', '2 min ago', 'status-ok', 'OK'],
      ['Equipment', '3 h ago', 'status-ok', 'OK'],
      ['Item variants', '3 h ago', 'status-ok', 'OK'],
      ...WIKI_ROWS,
    ]);
  });

  it('shows the error of a dataset that could not be refreshed, next to the age of the copy in use', () => {
    const failed = datasets();
    failed[1] = { ...failed[1], fetchedAt: NOW - 50 * MINUTE, error: 'Could not reach prices.runescape.wiki', stale: true };

    expect(rows(render(settingsData({ datasets: failed })))[1]).toEqual([
      'Grand Exchange prices',
      '50 min ago',
      'status-missing',
      'Could not reach prices.runescape.wiki \u00b7 older than its refresh interval',
    ]);
  });

  // The main process answers a view with such a copy at once and fetches a new one meanwhile, so
  // "OK" would pass off old prices as current ones.
  it('says so when the copy in use is older than its refresh interval', () => {
    const old = datasets();
    old[1] = { ...old[1], fetchedAt: NOW - 50 * MINUTE, stale: true };

    expect(rows(render(settingsData({ datasets: old })))).toEqual([
      ['Item list', '3 h ago', 'status-ok', 'OK'],
      ['Grand Exchange prices', '50 min ago', 'text-muted', 'Older than its refresh interval'],
      ['Equipment', '3 h ago', 'status-ok', 'OK'],
      ['Item variants', '3 h ago', 'status-ok', 'OK'],
      ...WIKI_ROWS,
    ]);
  });

  it('shows an error alone when the copy in use is still within its refresh interval', () => {
    const unsaved = datasets();
    unsaved[2] = { ...unsaved[2], error: 'could not save to the cache: ENOSPC' };

    expect(rows(render(settingsData({ datasets: unsaved })))[2]).toEqual(['Equipment', '3 h ago', 'status-missing', 'could not save to the cache: ENOSPC']);
  });

  it('says "never" and "Not downloaded yet" for a dataset that was never fetched', () => {
    const never = [{ name: 'equipment', fetchedAt: null, ttlMs: 1, error: null, stale: false }];

    expect(rows(render(settingsData({ datasets: never })))).toEqual([['Equipment', 'never', 'text-muted', 'Not downloaded yet']]);
  });

  it('shows a dataset it has no label for by its name', () => {
    const extra = [{ name: 'training-guides', fetchedAt: NOW, ttlMs: 1, error: null, stale: false }];

    expect(rows(render(settingsData({ datasets: extra })))[0][0]).toBe('training-guides');
  });

  it('says the state of the datasets in one line, with the button "Update wiki data", switched off while an update runs', () => {
    const line = (data) => card(toString(settingsView.render(data, { now: NOW })), 'Wiki data');

    expect(line(settingsData())).toContain('<div class="settings-data-line"><span class="status-ok">11 of 11 datasets up to date \u00b7 last download 2 min ago</span><button type="button" class="btn btn-sm" data-action="refresh-data">Update wiki data</button></div>');
    // The table waits behind "Details".
    expect(line(settingsData())).toContain('data-fold="datasets" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>Details</button>');
    expect(line(settingsData())).not.toContain('<table');
    // A first start without a connection.
    expect(line(FRESH_INSTALL().settings)).toContain('<span class="status-missing">0 of 11 datasets up to date \u00b7 11 not downloaded yet \u00b7 11 could not be updated</span>');
    expect(render(settingsData(), { refreshing: true })).toContain(
      '<button type="button" class="btn btn-sm" data-action="refresh-data" disabled>Updating\u2026</button>',
    );
  });

  it('is the element the refresh action patches', () => {
    expect(render(settingsData())).toContain('<section class="card" id="settings-data"><div class="card-header">');
  });
});

describe('the About section', () => {
  it('shows the version of the app', () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(card(render(settingsData()), 'About')).toContain(`<div class="setting-line">GearScape ${version}</div>`);
  });

  it('credits the wiki with its licence and links to it through the main process', () => {
    const markup = card(render(settingsData()), 'About');

    expect(markup).toContain('Data from the OSRS Wiki, CC BY-NC-SA 3.0.');
    expect(markup).toContain(
      '<button type="button" class="link" data-action="open-external" data-url="https://oldschool.runescape.wiki/">oldschool.runescape.wiki</button>',
    );
    expect(render(settingsData())).not.toMatch(/<a\s/);
  });

  // The license asks that a copy in binary form reproduces the copyright notice, the conditions
  // and the disclaimer in what comes with it.
  it('credits RuneLite for the boss icons with its license and its copyright line, and shows the whole license', () => {
    // The whole license is one click away, behind a fold as every other part read on request.
    const closed = card(render(settingsData()), 'About');
    expect(closed).toContain('<div class="fold setting-license"><button type="button" class="fold-toggle" id="fold-license" data-action="fold" data-fold="license" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>RuneLite&#39;s license</button></div>');
    expect(closed).not.toContain('<details');
    const markup = card(render(settingsData(), opened('license')), 'About');

    expect(markup).toContain('Boss icons from RuneLite, BSD 2-Clause License. Copyright (c) 2016-2017, Adam &lt;Adam@sigterm.info&gt;.');
    expect(markup).toContain('<button type="button" class="link" data-action="open-external" data-url="https://runelite.net/">runelite.net</button>');
    expect(isAllowedExternal('https://runelite.net/')).toBe(true);
    const text = markup.match(/data-fold="license" aria-expanded="true"><span class="fold-sign" aria-hidden="true"><\/span>RuneLite&#39;s license<\/button><div class="fold-body"><pre>([\s\S]*?)<\/pre><\/div><\/div>/)?.[1];
    expect(text).toBe(escapeHtml(BOSS_ICON_LICENSE.text));
    expect(BOSS_ICON_LICENSE.text).toMatch(/^BSD 2-Clause License\n\nCopyright \(c\) 2016-2017, Adam <Adam@sigterm\.info>\nAll rights reserved\.\n/);
    expect(BOSS_ICON_LICENSE.text).toContain('THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"');
    // The credit stands after the wiki's, at the end of the card.
    expect(markup.indexOf('Boss icons from RuneLite')).toBeGreaterThan(markup.indexOf('Data from the OSRS Wiki'));
  });
});

describe('render with hostile data', () => {
  it('escapes the folder, provider errors and dataset errors', () => {
    const data = settingsData({
      settings: appSettings({ runeliteDir: HOSTILE }),
      sync: syncState({
        runelite: { dir: HOSTILE, exists: false, hasProfiles: false, hasExporter: false },
        providers: { hiscores: { at: null, error: null }, runelite: { at: null, error: HOSTILE }, exporter: { at: null, error: HOSTILE } },
      }),
      datasets: [{ name: HOSTILE, fetchedAt: null, ttlMs: 1, error: HOSTILE, stale: false }],
    });

    const markup = render(data, { dirDraft: HOSTILE, ...opened('datasets') });

    expect(markup).not.toContain('<img');
    // The folder, two provider errors, the draft, the dataset name and its error.
    expect(count(markup, HOSTILE_ESCAPED)).toBe(6);
  });

  it('carries no inline event handler', () => {
    expect(render(settingsData())).not.toMatch(/\son[a-z]+\s*=/i);
  });
});

describe('actions', () => {
  const api = () => ({
    accounts: { select: vi.fn(async () => syncState()) },
    // Answers like the main process: with the settings as they are after the change.
    settings: { set: vi.fn(async (patch) => appSettings(patch)) },
    data: { refresh: vi.fn(async () => datasets()) },
  });
  const DIR_REFUSED = '<div class="form-message"><span class="form-error" role="alert">Enter the full path of a folder on this computer</span></div>';

  it('typing a folder only keeps the draft', () => {
    const ctx = fakeContext(vi, { api: api(), data: settingsData() });

    settingsView.inputs['runelite-dir'](ctx, 'D:\\Games\\Rune');

    expect(ctx.state.dirDraft).toBe('D:\\Games\\Rune');
    expect(ctx.api.settings.set).not.toHaveBeenCalled();
    expect(ctx.reload).not.toHaveBeenCalled();
  });

  it('save-runelite-dir stores the trimmed draft and drops it', async () => {
    const ctx = fakeContext(vi, { api: api(), data: settingsData(), state: { dirDraft: '  D:\\Games\\RuneLite  ' } });

    await settingsView.actions['save-runelite-dir'](ctx);

    expect(ctx.api.settings.set.mock.calls).toEqual([[{ runeliteDir: 'D:\\Games\\RuneLite' }]]);
    expect(ctx.state).not.toHaveProperty('dirDraft');
    expect(ctx.state.dirRefused).toBe(false);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(render(ctx.data, ctx.state)).not.toContain('Enter the full path');
  });

  // The main process takes only the full path of a local folder (Task 3) and answers anything
  // else with the settings unchanged. Without a word from the view the click would seem to do nothing.
  it.each([
    ['a relative path', 'runelite'],
    ['a network share', '\\\\fileserver\\share\\runelite'],
  ])('save-runelite-dir says what to enter when the main process refuses %s, and keeps what was typed', async (_label, typed) => {
    const data = settingsData({ settings: appSettings({ runeliteDir: 'D:\\Games\\RuneLite' }) });
    const ctx = fakeContext(vi, { api: api(), data, state: { dirDraft: typed } });
    ctx.api.settings.set.mockImplementation(async () => data.settings); // refused: nothing changed
    let stateAtReload;
    ctx.reload.mockImplementation(async () => {
      stateAtReload = { ...ctx.state };
    });

    await settingsView.actions['save-runelite-dir'](ctx);

    expect(ctx.api.settings.set.mock.calls).toEqual([[{ runeliteDir: typed }]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    // Settled before the view is rendered again, so that render shows the message.
    expect(stateAtReload).toMatchObject({ dirRefused: true, dirDraft: typed });
    const markup = card(render(data, ctx.state), 'RuneLite');
    expect(markup).toContain(DIR_REFUSED);
    expect(markup).toContain(`data-enter="save-runelite-dir"`);
    expect(markup).toMatch(/data-input="runelite-dir"[^>]*value="[^"]*runelite">/);
    // The folder in use is still the one that was stored.
    expect(markup).toContain('<code class="path">C:\\Users\\tester\\.runelite</code>');
  });

  it('shows no such message before a folder was refused', () => {
    expect(render(settingsData())).not.toContain('Enter the full path');
    expect(render(settingsData(), { dirDraft: 'runelite' })).not.toContain('Enter the full path');
    expect(card(render(settingsData(), { dirRefused: true }), 'RuneLite')).toContain(DIR_REFUSED);
  });

  it('save-runelite-dir drops the message with the next folder that is taken', async () => {
    const ctx = fakeContext(vi, { api: api(), data: settingsData(), state: { dirDraft: 'D:\\Games\\RuneLite', dirRefused: true } });

    await settingsView.actions['save-runelite-dir'](ctx);

    expect(ctx.state.dirRefused).toBe(false);
    expect(ctx.state).not.toHaveProperty('dirDraft');
  });

  it('save-runelite-dir does not blame the path when saving failed', async () => {
    const failure = new Error('EPERM');
    const ctx = fakeContext(vi, { api: api(), data: settingsData(), state: { dirDraft: 'D:\\Games\\RuneLite' } });
    ctx.api.settings.set.mockRejectedValue(failure);

    await expect(settingsView.actions['save-runelite-dir'](ctx)).rejects.toBe(failure);

    expect(ctx.state.dirRefused).toBe(false);
    expect(ctx.state).not.toHaveProperty('dirDraft');
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('save-runelite-dir with an empty field goes back to the default folder', async () => {
    const data = settingsData({ settings: appSettings({ runeliteDir: 'D:\\Games\\RuneLite' }) });
    const ctx = fakeContext(vi, { api: api(), data, state: { dirDraft: '   ' } });

    await settingsView.actions['save-runelite-dir'](ctx);

    expect(ctx.api.settings.set.mock.calls).toEqual([[{ runeliteDir: null }]]);
  });

  it('save-runelite-dir without a draft keeps the stored folder', async () => {
    const data = settingsData({ settings: appSettings({ runeliteDir: 'D:\\Games\\RuneLite' }) });
    const ctx = fakeContext(vi, { api: api(), data });

    await settingsView.actions['save-runelite-dir'](ctx);

    expect(ctx.api.settings.set.mock.calls).toEqual([[{ runeliteDir: 'D:\\Games\\RuneLite' }]]);
  });

  it('default-runelite-dir clears the folder, the draft and the message about a refused folder', async () => {
    const ctx = fakeContext(vi, { api: api(), data: settingsData(), state: { dirDraft: 'runelite', dirRefused: true } });

    await settingsView.actions['default-runelite-dir'](ctx);

    expect(ctx.api.settings.set.mock.calls).toEqual([[{ runeliteDir: null }]]);
    expect(ctx.state).not.toHaveProperty('dirDraft');
    expect(ctx.state.dirRefused).toBe(false);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('shows the view again and passes the error on when a setting could not be saved', async () => {
    const failure = new Error('EPERM');
    const ctx = fakeContext(vi, { api: api(), data: settingsData() });
    ctx.api.settings.set.mockRejectedValue(failure);

    await expect(settingsView.actions['default-runelite-dir'](ctx)).rejects.toBe(failure);

    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('refresh-data shows that it is running, refreshes every dataset and shows the result', async () => {
    const ctx = fakeContext(vi, { api: api(), data: settingsData() });
    let duringRefresh;
    ctx.api.data.refresh.mockImplementation(async () => {
      duringRefresh = { refreshing: ctx.state.refreshing, patches: ctx.patch.mock.calls.length, reloads: ctx.reload.mock.calls.length };
      return datasets();
    });

    await settingsView.actions['refresh-data'](ctx);

    expect(duringRefresh).toEqual({ refreshing: true, patches: 1, reloads: 0 });
    const [selector, safe] = ctx.patch.mock.calls[0];
    expect(selector).toBe('#settings-data');
    expect(toString(safe)).toContain('disabled>Updating\u2026</button>');
    expect(ctx.state.refreshing).toBe(false);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('refresh-data does not start a second refresh while one runs', async () => {
    const ctx = fakeContext(vi, { api: api(), data: settingsData(), state: { refreshing: true } });

    await settingsView.actions['refresh-data'](ctx);

    expect(ctx.api.data.refresh).not.toHaveBeenCalled();
    expect(ctx.patch).not.toHaveBeenCalled();
  });

  it('refresh-data switches the button back on when the refresh failed', async () => {
    const failure = new Error('refresh failed');
    const ctx = fakeContext(vi, { api: api(), data: settingsData() });
    ctx.api.data.refresh.mockRejectedValue(failure);

    await expect(settingsView.actions['refresh-data'](ctx)).rejects.toBe(failure);

    expect(ctx.state.refreshing).toBe(false);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });
});
