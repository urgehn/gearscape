import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { isAllowedExternal } from '../../../src/main/ipc.js';
import { BOSS_ICON_LICENSE } from '../../../src/renderer/components/bossIcon.js';
import { reasonLine } from '../../../src/renderer/components/reasonLine.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import settingsView from '../../../src/renderer/views/settings.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { THEMES } from '../../../src/shared/themes.js';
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
  summary,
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
    expect(Object.keys(settingsView.actions)).toEqual([
      'save-check-file',
      'save-runelite-dir',
      'default-runelite-dir',
      'activate-license',
      'owner-override',
      'refresh-data',
      'account-show',
      'accounts-show-all',
      'account-shown',
      'accounts-hide-others',
    ]);
    expect(Object.keys(settingsView.inputs)).toEqual(['check-from', 'check-to', 'runelite-dir', 'license-key', 'owner-passphrase', 'slayer-auto-open', 'completion-sound', 'live-gear', 'update-channel', 'theme', 'wilderness-kept', 'wilderness-limit']);
  });

  it('is rendered again when sync or the datasets report something new', () => {
    expect(settingsView.reloadOn).toEqual(['sync-status', 'data-status']);
  });

  it('loads the settings, the sync state, the dataset status and the accounts it shows', async () => {
    const data = settingsData({ accounts: [summary()], license: { unlocked: true, owner: false, hasLicense: true } });
    const api = {
      settings: { get: vi.fn(async () => data.settings) },
      accounts: { state: vi.fn(async () => data.sync), list: vi.fn(async () => data.accounts) },
      data: { status: vi.fn(async () => data.datasets) },
      license: { get: vi.fn(async () => data.license) },
    };

    expect(await settingsView.load(api)).toEqual(data);
  });

  it('has the cards of the options of the app, in this order, and no way to choose the account shown', () => {
    const markup = render(settingsData({ accounts: [summary()] }));
    const titles = [...markup.matchAll(/<div class="card-title">([^<]*)<\/div>/g)].map((match) => match[1]);

    expect(titles).toEqual(['RuneLite', 'Accounts', 'Appearance', 'Sounds', 'Updates', 'Slayer', 'Wilderness', 'Wiki data', 'License', 'About']);
    expect(markup).not.toMatch(/Setups|setup-mode|account-choice|data-input="rsn"|Default account/);
    // Without an account it knows there is nothing to manage.
    expect(render(settingsData())).not.toContain('Accounts');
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

  // The theme picker (shared/themes.js): a select of every theme, applied on the root at once and
  // held by the `theme` setting. The apply itself is renderer/theme.js, a no-op without a document.
  describe('the Appearance section', () => {
    const SELECT = /<select class="input-full input-inline" id="settings-theme" data-input="theme">(.*?)<\/select>/;
    const optionsOf = (markup) => [...markup.match(SELECT)[1].matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)]
      .map(([, value, selected, label]) => ({ value, selected: selected !== undefined, label }));
    const chosen = (markup) => optionsOf(markup).filter((option) => option.selected).map((option) => option.value);

    const UNLOCKED = { unlocked: true, owner: false, hasLicense: true };

    it('settings view: the Appearance card offers only the free theme while locked, and shows a stored premium one as the default', () => {
      expect(optionsOf(render(settingsData())).map((option) => option.value)).toEqual(['default']);
      const stored = render(settingsData({ settings: appSettings({ theme: 'ember' }) }));
      expect(optionsOf(stored).map((option) => option.value)).toEqual(['default']);
      expect(chosen(stored)).toEqual(['default']);
    });

    it('settings view: the About card carries the Jagex disclaimer', () => {
      expect(card(render(settingsData()), 'About')).toContain('This content is not endorsed by or affiliated with Jagex.');
    });

    it('settings view: the Appearance card offers every theme, the default chosen when none is stored', () => {
      const options = optionsOf(render(settingsData({ license: UNLOCKED })));
      expect(options.map((option) => ({ value: option.value, label: option.label }))).toEqual(THEMES.map((theme) => ({ value: theme.id, label: escapeHtml(theme.name) })));
      expect(chosen(render(settingsData({ license: UNLOCKED })))).toEqual(['default']);
    });

    it('settings view: the Appearance card marks the stored theme, and the default for a value that names none', () => {
      expect(chosen(render(settingsData({ license: UNLOCKED, settings: appSettings({ theme: 'ember' }) })))).toEqual(['ember']);
      expect(chosen(render(settingsData({ license: UNLOCKED, settings: appSettings({ theme: 'crimson' }) })))).toEqual(['default']);
    });

    it('settings view: theme stores the choice and shows the view again', async () => {
      const api = { settings: { set: vi.fn(async (patch) => appSettings(patch)) } };
      const ctx = fakeContext(vi, { api, data: settingsData() });

      await settingsView.inputs.theme(ctx, 'frost');
      expect(api.settings.set.mock.calls).toEqual([[{ theme: 'frost' }]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);

      // A value that names no theme is stored as the default.
      await settingsView.inputs.theme(ctx, 'crimson');
      expect(api.settings.set.mock.calls[1]).toEqual([{ theme: 'default' }]);

      // The view is shown again when saving failed, and the error is passed on.
      const failing = fakeContext(vi, { api: { settings: { set: vi.fn(async () => { throw new Error('disk full'); }) } }, data: settingsData() });
      await expect(settingsView.inputs.theme(failing, 'ember')).rejects.toThrow('disk full');
      expect(failing.reload).toHaveBeenCalledTimes(1);
    });
  });

  // The mute toggle of the completion sound (shared completion feature). On by default; the
  // renderer plays the sound for anything but a stored false, so an unchecked box is the mute.
  describe('the Sounds section', () => {
    const CHECKBOX = /<input type="checkbox" data-input="completion-sound"([^>]*)>/;

    it('settings view: the Sounds card shows the toggle, on by default', () => {
      expect(card(render(settingsData()), 'Sounds')).toMatch(/data-input="completion-sound" checked> Play a sound when something is completed/);
      // Off only where the setting is a stored false.
      expect(card(render(settingsData({ settings: appSettings({ completionSound: false }) })), 'Sounds').match(CHECKBOX)[1]).toBe('');
      // On at its default, and on a first start without an account.
      expect(card(render(settingsData({ settings: appSettings({ completionSound: undefined }) })), 'Sounds').match(CHECKBOX)[1]).toBe(' checked');
      expect(card(render(FRESH_INSTALL().settings), 'Sounds').match(CHECKBOX)[1]).toBe(' checked');
    });

    it('settings view: completion-sound stores the checkbox', async () => {
      const api = { settings: { set: vi.fn(async (patch) => appSettings(patch)) } };
      const ctx = fakeContext(vi, { api, data: settingsData() });

      await settingsView.inputs['completion-sound'](ctx, false);
      expect(api.settings.set.mock.calls).toEqual([[{ completionSound: false }]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);

      await settingsView.inputs['completion-sound'](ctx, true);
      expect(api.settings.set.mock.calls[1]).toEqual([{ completionSound: true }]);

      // Only a checked box is on: what else arrives is off.
      await settingsView.inputs['completion-sound'](ctx, 'on');
      expect(api.settings.set.mock.calls[2]).toEqual([{ completionSound: false }]);
    });
  });

  describe('the Updates section', () => {
    it('settings view: the Updates card shows the channel and the check button', () => {
      const beta = card(render(settingsData()), 'Updates');
      expect(beta).toMatch(/data-input="update-channel"/);
      expect(beta).toMatch(/<option value="beta" selected>Beta<\/option>/);
      expect(beta).toMatch(/<option value="stable">Stable<\/option>/);
      expect(beta).toMatch(/data-action="check-update"[^>]*>Check for updates</);
      const stable = card(render(settingsData({ settings: appSettings({ updateChannel: 'stable' }) })), 'Updates');
      expect(stable).toMatch(/<option value="stable" selected>Stable<\/option>/);
      expect(stable).not.toMatch(/value="beta" selected/);
    });

    it('settings view: update-channel stores the channel, anything but stable is beta', async () => {
      const api = { settings: { set: vi.fn(async (patch) => appSettings(patch)) } };
      const ctx = fakeContext(vi, { api, data: settingsData() });

      await settingsView.inputs['update-channel'](ctx, 'stable');
      await settingsView.inputs['update-channel'](ctx, 'nonsense');
      expect(api.settings.set.mock.calls).toEqual([[{ updateChannel: 'stable' }], [{ updateChannel: 'beta' }]]);
    });
  });

  // The live-gear glow toggle (live-gear feature). On by default; the engine sends the live ids only
  // for anything but a stored false, so an unchecked box turns the glow off.
  describe('the live-gear toggle', () => {
    const CHECKBOX = /<input type="checkbox" data-input="live-gear"([^>]*)>/;

    it('settings view: the Appearance card shows the toggle, on by default', () => {
      expect(card(render(settingsData()), 'Appearance')).toMatch(/data-input="live-gear" checked> Glow gear you have on you right now/);
      // Off only where the setting is a stored false.
      expect(card(render(settingsData({ settings: appSettings({ liveGear: false }) })), 'Appearance').match(CHECKBOX)[1]).toBe('');
      // On at its default, and on a first start without an account.
      expect(card(render(settingsData({ settings: appSettings({ liveGear: undefined }) })), 'Appearance').match(CHECKBOX)[1]).toBe(' checked');
      expect(card(render(FRESH_INSTALL().settings), 'Appearance').match(CHECKBOX)[1]).toBe(' checked');
    });

    it('settings view: live-gear stores the checkbox', async () => {
      const api = { settings: { set: vi.fn(async (patch) => appSettings(patch)) } };
      const ctx = fakeContext(vi, { api, data: settingsData() });

      await settingsView.inputs['live-gear'](ctx, false);
      expect(api.settings.set.mock.calls).toEqual([[{ liveGear: false }]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);

      await settingsView.inputs['live-gear'](ctx, true);
      expect(api.settings.set.mock.calls[1]).toEqual([{ liveGear: true }]);

      // Only a checked box is on: what else arrives is off.
      await settingsView.inputs['live-gear'](ctx, 'on');
      expect(api.settings.set.mock.calls[2]).toEqual([{ liveGear: false }]);
    });
  });

  // The two settings of the Wilderness rule (the Wilderness spec's 6.7, the Wilderness plan's 5.8):
  // the items the game keeps on a death and the most an item may cost to lose when it is not kept.
  // Their help texts are sentences of the reason catalogue; labels and options are UI text.
  describe('the Wilderness section', () => {
    const KEPT = /<select class="input-full input-inline" id="settings-wilderness-kept" data-input="wilderness-kept">(.*?)<\/select>/;
    const LIMIT = /<select class="input-full input-inline" id="settings-wilderness-limit" data-input="wilderness-limit">(.*?)<\/select>/;
    const optionsOf = (markup, select) => [...markup.match(select)[1].matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)]
      .map(([, value, selected, label]) => ({ value, selected: selected !== undefined, label }));
    const line = (code, params) => toString(reasonLine(reason(code, params), NOW));

    it('settings view: the section Wilderness draws both selects with the settings chosen and their help lines as reason lines', () => {
      const section = card(render(settingsData()), 'Wilderness');

      expect(section).toContain('<label class="settings-select-label" for="settings-wilderness-kept">Items you keep when you die in the Wilderness</label>');
      expect(section).toContain('<label class="settings-select-label" for="settings-wilderness-limit">Most an item may cost to lose when it is not kept</label>');
      expect(optionsOf(section, KEPT)).toEqual([
        { value: '3', selected: true, label: '3 — not skulled' },
        { value: '4', selected: false, label: '4 — not skulled, Protect Item active' },
        { value: '1', selected: false, label: '1 — skulled, Protect Item active' },
        { value: '0', selected: false, label: '0 — skulled' },
      ]);
      expect(optionsOf(section, LIMIT)).toEqual([
        { value: '10000', selected: false, label: '10,000 gp' },
        { value: '25000', selected: true, label: '25,000 gp' },
        { value: '50000', selected: false, label: '50,000 gp' },
        { value: '100000', selected: false, label: '100,000 gp' },
      ]);
      // Under the first its help text and the wiki's rule for the chosen setting, under the second
      // its own help text: reason lines of the catalogue, each with its provenance.
      const help = [line('RISK_SETTING_HELP', { setting: 'kept' }), line('RISK_KEPT_RULE', { setting: 3 }), line('RISK_SETTING_HELP', { setting: 'limit' })];
      for (const each of help) expect(each).toMatch(/^<div class="reason reason-info">/);
      const at = (part) => section.indexOf(part);
      expect(at(help[0])).toBeGreaterThan(at('id="settings-wilderness-kept"'));
      expect(at(help[1])).toBeGreaterThan(at(help[0]));
      expect(at('id="settings-wilderness-limit"')).toBeGreaterThan(at(help[1]));
      expect(at(help[2])).toBeGreaterThan(at('id="settings-wilderness-limit"'));
      // No sentence of its own: every text of the section is a label, an option or a reason line.
      expect(section.replace(/<span class="reason-text">[^<]*<\/span>/g, '')).not.toMatch(/GearScape|wiki says/i);

      // Between the Slayer card and the wiki data.
      const markup = render(settingsData());
      const title = (name) => markup.indexOf(`<div class="card-title">${name}</div>`);
      expect(title('Slayer')).toBeLessThan(title('Wilderness'));
      expect(title('Wilderness')).toBeLessThan(title('Wiki data'));
    });

    it('settings view: the selects show the settings chosen, and the wiki rule of the chosen kept setting', () => {
      const section = card(render(settingsData({ settings: appSettings({ wildernessKept: 0, wildernessLimit: 100000 }) })), 'Wilderness');

      expect(optionsOf(section, KEPT).filter((option) => option.selected).map((option) => option.value)).toEqual(['0']);
      expect(optionsOf(section, LIMIT).filter((option) => option.selected).map((option) => option.value)).toEqual(['100000']);
      expect(section).toContain(line('RISK_KEPT_RULE', { setting: 0 }));
      expect(section).not.toContain(line('RISK_KEPT_RULE', { setting: 3 }));
      // A value the settings cannot hold, or none (an answer of an older main process), reads as
      // the default, as the main process reads it.
      for (const settings of [appSettings({ wildernessKept: 2, wildernessLimit: HOSTILE }), FRESH_INSTALL().settings.settings, { ...appSettings(), wildernessKept: undefined, wildernessLimit: undefined }]) {
        const shown = card(render(settingsData({ settings })), 'Wilderness');
        expect(optionsOf(shown, KEPT).filter((option) => option.selected).map((option) => option.value)).toEqual(['3']);
        expect(optionsOf(shown, LIMIT).filter((option) => option.selected).map((option) => option.value)).toEqual(['25000']);
        expect(shown).toContain(line('RISK_KEPT_RULE', { setting: 3 }));
        expect(shown).not.toContain(HOSTILE_ESCAPED);
      }
    });

    it('settings view: choosing a limit saves it', async () => {
      const api = { settings: { set: vi.fn(async (patch) => appSettings(patch)) } };
      const ctx = fakeContext(vi, { api, data: settingsData() });

      // The string the delegated listener hands over, as the select's value.
      await settingsView.inputs['wilderness-limit'](ctx, '50000');

      expect(api.settings.set.mock.calls).toEqual([[{ wildernessLimit: 50000 }]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      for (const [value, limit] of [['10000', 10000], ['100000', 100000], ['25000', 25000]]) {
        await settingsView.inputs['wilderness-limit'](ctx, value);
        expect(api.settings.set).toHaveBeenLastCalledWith({ wildernessLimit: limit });
      }
      expect(ctx.reload).toHaveBeenCalledTimes(4);
    });

    it('settings view: choosing a kept setting saves it', async () => {
      const api = { settings: { set: vi.fn(async (patch) => appSettings(patch)) } };
      const ctx = fakeContext(vi, { api, data: settingsData() });

      await settingsView.inputs['wilderness-kept'](ctx, '0');

      expect(api.settings.set.mock.calls).toEqual([[{ wildernessKept: 0 }]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      for (const [value, kept] of [['4', 4], ['1', 1], ['3', 3]]) {
        await settingsView.inputs['wilderness-kept'](ctx, value);
        expect(api.settings.set).toHaveBeenLastCalledWith({ wildernessKept: kept });
      }

      // The view is shown again when saving failed, and the error is passed on.
      const failing = fakeContext(vi, { api: { settings: { set: vi.fn(async () => { throw new Error('disk full'); }) } }, data: settingsData() });
      await expect(settingsView.inputs['wilderness-kept'](failing, '4')).rejects.toThrow('disk full');
      expect(failing.reload).toHaveBeenCalledTimes(1);
    });

    it('settings view: a string that names no option saves nothing', async () => {
      const api = { settings: { set: vi.fn(async (patch) => appSettings(patch)) } };
      const ctx = fakeContext(vi, { api, data: settingsData() });

      for (const value of ['30000', '', '25,000', ' 25000', '25000.0', '0', 'NaN', HOSTILE, null, 25000]) await settingsView.inputs['wilderness-limit'](ctx, value);
      for (const value of ['2', '', '3 ', '03', '-0', 'three', HOSTILE, null, 3]) await settingsView.inputs['wilderness-kept'](ctx, value);

      expect(api.settings.set).not.toHaveBeenCalled();
      // The view is shown again all the same, with the setting as it was.
      expect(ctx.reload).toHaveBeenCalledTimes(19);
    });
  });

  it('lists the datasets of the wiki\'s own API by their labels, under "Details"', () => {
    const names = ['gear-tables', 'item-index', 'monsters', 'boss-pages', 'money-making', 'combat-achievements', 'slayer-tasks', 'travel-pages'];
    const markup = card(render(settingsData({ datasets: datasets().filter((entry) => names.includes(entry.name)) }), opened('datasets')), 'Wiki data');

    expect([...markup.matchAll(/<tr><td>([^<]*)<\/td>/g)].map((match) => match[1])).toEqual([
      'Wiki gear tables',
      'Item names',
      'Monsters',
      'Boss requirements',
      'Money making guides',
      'Combat Achievements',
      'Slayer task pages',
      'Places and monster pages',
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

  // The eight datasets of the wiki's own API, as they stand under the four of the prices and the calculator.
  const WIKI_ROWS = [
    ['Wiki gear tables', '3 h ago', 'status-ok', 'OK'],
    ['Item names', '2 d ago', 'status-ok', 'OK'],
    ['Monsters', '3 h ago', 'status-ok', 'OK'],
    ['Boss requirements', '3 h ago', 'status-ok', 'OK'],
    ['Money making guides', '3 h ago', 'status-ok', 'OK'],
    ['Combat Achievements', '3 h ago', 'status-ok', 'OK'],
    ['Slayer task pages', '3 h ago', 'status-ok', 'OK'],
    ['Places and monster pages', '2 d ago', 'status-ok', 'OK'],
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

    expect(line(settingsData())).toContain('<div class="settings-data-line"><span class="status-ok">12 of 12 datasets up to date \u00b7 last download 2 min ago</span><button type="button" class="btn btn-sm" data-action="refresh-data">Update wiki data</button></div>');
    // The table waits behind "Details".
    expect(line(settingsData())).toContain('data-fold="datasets" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>Details</button>');
    expect(line(settingsData())).not.toContain('<table');
    // A first start without a connection.
    expect(line(FRESH_INSTALL().settings)).toContain('<span class="status-missing">0 of 12 datasets up to date \u00b7 12 not downloaded yet \u00b7 12 could not be updated</span>');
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
    expect(version).toMatch(/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/);
    expect(card(render(settingsData()), 'About')).toContain(`<div class="setting-line"><strong>GearScape ${version}</strong></div>`);
  });

  it('says when it was updated, and behind a fold what each version brought', () => {
    const since = new Date(2026, 11, 12, 14, 20).getTime();
    const data = settingsData({ settings: appSettings({ installed: { version, builtAt: since - 1000, since, previous: '2.0.0' } }) });
    expect(card(render(data), 'About')).toContain('Updated 12 Dec 2026, 14:20.');
    expect(card(render(data), 'About')).not.toContain('class="release"');
    expect(card(render(data, opened('news')), 'About')).toContain(`<strong>${version}</strong>`);
  });

  it('credits the wiki with its license and links to it through the main process', () => {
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

// The accounts GearScape knows: those it shows, and those removed from it (sync/index.js), which
// are listed by the name they were last known by, to be shown again. The account menu leads here.
describe('the Accounts section', () => {
  const MAIN = '-1234567890123456789';
  const IRON = 'rsn:iron tester';
  const ALT = '7300000000000000001';
  const LEGACY = 'rsn:legacy one';
  const NAMELESS = '7300000000000000002';
  // Two accounts shown, Test Main on screen; three hidden, one of them by an `rsn:` id with no
  // name kept and one with neither.
  const withAccounts = (overrides = {}) =>
    settingsData({
      accounts: [summary({ id: IRON, rsn: 'Iron Tester' }), summary({ id: MAIN, rsn: 'Test Main' })],
      settings: appSettings({ hiddenAccountIds: [ALT, LEGACY, NAMELESS], hiddenAccountNames: { [ALT]: 'Alt Account' } }),
      ...overrides,
    });
  const section = (data, state) => card(render(data, state), 'Accounts');
  const checks = (markup) =>
    [...markup.matchAll(/<input type="checkbox" id="settings-shown-([\w-]+)" data-action="account-shown" data-id="([^"]*)" data-shown="(true|false)"( checked)?> ([^<]*)<\/label>/g)].map(
      ([, , id, shown, checked, name]) => [name, id, shown, checked !== undefined],
    );

  it('says how many of the accounts it knows are shown, and lists the hidden ones by name, each with "Show again"', () => {
    const markup = section(withAccounts());

    // Its head takes the keyboard focus when the account menu leads here.
    expect(render(withAccounts())).toContain('<div class="card-header" id="settings-accounts-title" tabindex="-1"><div class="card-title">Accounts</div></div>');
    expect(markup).toContain('<span>2 of 5 accounts shown in GearScape</span>');
    expect(markup).toContain('A hidden account is left out of the account menu, is never shown by itself and is not synced.');
    expect(markup).toContain('<span class="settings-sub">Hidden (3)</span><button type="button" class="btn btn-sm" id="settings-show-all" data-action="accounts-show-all">Show all</button>');
    // By name, the name kept with it, else the one in its id.
    const rows = [...markup.matchAll(/<li class="settings-account"><span class="settings-account-name">([^<]*)<\/span><button type="button" class="btn btn-sm" id="settings-again-([\w-]+)" data-action="account-show" data-id="([^"]*)" aria-label="([^"]*)">Show again<\/button><\/li>/g)];
    expect(rows.map(([, name, part, id, label]) => [name, part, id, label])).toEqual([
      ['Alt Account', '7300000000000000001', ALT, 'Show again: Alt Account'],
      ['legacy one', 'rsn_3alegacy_20one', LEGACY, 'Show again: legacy one'],
      ['Unnamed account', '7300000000000000002', NAMELESS, 'Show again: Unnamed account'],
    ]);
  });

  it('offers "Show all" only where more than one account is hidden, and no list of hidden ones where none is', () => {
    const one = section(withAccounts({ settings: appSettings({ hiddenAccountIds: [ALT], hiddenAccountNames: { [ALT]: 'Alt Account' } }) }));
    expect(one).toContain('<span class="settings-sub">Hidden (1)</span></div>');
    expect(one).not.toContain('accounts-show-all');

    const none = section(withAccounts({ settings: appSettings() }));
    expect(none).toContain('<span>2 of 2 accounts shown in GearScape</span>');
    expect(none).not.toContain('settings-hidden');
    expect(none).not.toContain('Show again');
  });

  it('offers to hide every account but the one shown, while one is shown and there are others', () => {
    const button = '<button type="button" class="btn btn-sm" id="settings-hide-others" data-action="accounts-hide-others">Hide all except the current one</button>';

    expect(section(withAccounts())).toContain(button);
    expect(section(withAccounts({ sync: syncState({ activeId: null, reason: 'none' }) }))).not.toContain(button);
    expect(section(withAccounts({ accounts: [summary({ id: MAIN, rsn: 'Test Main' })] }))).not.toContain(button);
  });

  it('has a box "Show in GearScape" for every account it knows behind "Choose accounts", by name, ticked for those it shows', () => {
    const closed = section(withAccounts());
    expect(closed).toContain('id="fold-account-list" data-action="fold" data-fold="account-list" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>Choose accounts (5)</button>');
    expect(checks(closed)).toEqual([]);

    const open = section(withAccounts(), opened('account-list'));
    expect(open).toContain('<fieldset class="settings-account-checks"><legend class="settings-sub">Show in GearScape</legend>');
    expect(checks(open)).toEqual([
      ['Alt Account', ALT, 'false', false],
      ['Iron Tester', IRON, 'true', true],
      ['legacy one', LEGACY, 'false', false],
      ['Test Main', MAIN, 'true', true],
      ['Unnamed account', NAMELESS, 'false', false],
    ]);
    // The account on screen says so.
    expect(open).toMatch(/> Test Main<\/label> <span class="text-muted">shown now<\/span><\/li>/);
    expect(open.match(/shown now/g)).toHaveLength(1);
  });

  it('counts an account that is in both lists, for a moment while it is hidden, once and as hidden', () => {
    const markup = section(withAccounts({ settings: appSettings({ hiddenAccountIds: [IRON], hiddenAccountNames: { [IRON]: 'Iron Tester' } }) }), opened('account-list'));

    expect(markup).toContain('<span>1 of 2 accounts shown in GearScape</span>');
    expect(checks(markup)).toEqual([
      ['Iron Tester', IRON, 'false', false],
      ['Test Main', MAIN, 'true', true],
    ]);
  });

  it('copes with settings and accounts that are not there, and escapes every name', () => {
    expect(render(FRESH_INSTALL().settings)).not.toContain('settings-accounts');
    expect(render(settingsData({ accounts: null }))).not.toContain('settings-accounts');
    expect(render(settingsData({ accounts: [summary()], settings: appSettings({ hiddenAccountIds: null, hiddenAccountNames: [] }) }))).toContain('1 of 1 account shown');

    const markup = section(
      withAccounts({
        accounts: [summary({ id: HOSTILE, rsn: HOSTILE })],
        settings: appSettings({ hiddenAccountIds: [ALT], hiddenAccountNames: { [ALT]: HOSTILE } }),
      }),
      opened('account-list'),
    );
    expect(markup).not.toContain('<img');
    expect(count(markup, HOSTILE_ESCAPED)).toBe(5); // a hidden row and its label, two boxes, an id
  });

  describe('actions', () => {
    const api = () => ({ accounts: { show: vi.fn(async () => null), hide: vi.fn(async () => null) } });

    it('"Show again" shows the account, and the keyboard focus goes to the next hidden one', async () => {
      const ctx = fakeContext(vi, { api: api(), data: withAccounts() });

      await settingsView.actions['account-show'](ctx, { id: LEGACY });

      expect(ctx.api.accounts.show.mock.calls).toEqual([[LEGACY]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      // The second row of the list, which is the account after it now.
      expect(ctx.focus.mock.calls[0]).toEqual(['#settings-hidden li:nth-child(2) > button']);
    });

    it('"Show all" shows every hidden account in one call', async () => {
      const ctx = fakeContext(vi, { api: api(), data: withAccounts() });

      await settingsView.actions['accounts-show-all'](ctx);

      expect(ctx.api.accounts.show.mock.calls).toEqual([[[ALT, LEGACY, NAMELESS]]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      expect(ctx.focus.mock.calls).toEqual([['[id="settings-accounts-title"]']]);
    });

    it('a box hides the account it was ticked for, and shows the one it was not', async () => {
      const ctx = fakeContext(vi, { api: api(), data: withAccounts() });

      await settingsView.actions['account-shown'](ctx, { id: IRON, shown: 'true' });
      await settingsView.actions['account-shown'](ctx, { id: ALT, shown: 'false' });

      expect(ctx.api.accounts.hide.mock.calls).toEqual([[IRON]]);
      expect(ctx.api.accounts.show.mock.calls).toEqual([[ALT]]);
      expect(ctx.reload).toHaveBeenCalledTimes(2);
    });

    it('"Hide all except the current one" hides the others in one call', async () => {
      const ctx = fakeContext(vi, { api: api(), data: withAccounts() });

      await settingsView.actions['accounts-hide-others'](ctx);

      expect(ctx.api.accounts.hide.mock.calls).toEqual([[[IRON]]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
    });

    it('asks nothing for a control without an account, and shows the view again all the same', async () => {
      const ctx = fakeContext(vi, { api: api(), data: withAccounts({ accounts: [summary({ id: MAIN })], settings: appSettings(), sync: syncState({ activeId: null }) }) });

      await settingsView.actions['account-show'](ctx, { id: '' });
      await settingsView.actions['account-shown'](ctx, {});
      await settingsView.actions['accounts-show-all'](ctx);
      await settingsView.actions['accounts-hide-others'](ctx);

      expect(ctx.api.accounts.show).not.toHaveBeenCalled();
      expect(ctx.api.accounts.hide).not.toHaveBeenCalled();
      expect(ctx.reload).toHaveBeenCalledTimes(4);
    });

    // The main process keeps at most 500 hidden accounts and refuses a change past that as a whole.
    it('says so when the main process refused to hide accounts, until the next change of the accounts', async () => {
      const refused = new Error("Error invoking remote method 'gs:accounts:hide': RangeError: GearScape keeps at most 500 hidden accounts");
      const failing = { accounts: { hide: vi.fn(async () => { throw refused; }), show: vi.fn(async () => null) } };
      const ctx = fakeContext(vi, { api: failing, data: withAccounts() });
      const note = '<div class="form-message"><span class="form-error" role="alert">Nothing was hidden: GearScape keeps at most 500 hidden accounts. Show some of them again first.</span></div>';

      await expect(settingsView.actions['accounts-hide-others'](ctx)).rejects.toBe(refused);
      expect(ctx.state.hideRefused).toBe(true);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      expect(section(withAccounts(), ctx.state)).toContain(note);

      await expect(settingsView.actions['account-shown'](ctx, { id: IRON, shown: 'true' })).rejects.toBe(refused);
      expect(ctx.state.hideRefused).toBe(true);
      // Showing one again is the next change: the note goes.
      await settingsView.actions['account-shown'](ctx, { id: ALT, shown: 'false' });
      expect(ctx.state.hideRefused).toBe(false);
      expect(section(withAccounts(), ctx.state)).not.toContain('form-error');
    });

    it('shows the view again when the main process could not do it, and passes the error on', async () => {
      const failing = { accounts: { show: vi.fn(async () => { throw new Error('untrusted sender'); }) } };
      const ctx = fakeContext(vi, { api: failing, data: withAccounts() });

      await expect(settingsView.actions['account-show'](ctx, { id: ALT })).rejects.toThrow('untrusted sender');
      expect(ctx.reload).toHaveBeenCalledTimes(1);
    });
  });
});


describe('the License section', () => {
  const LOCKED = { unlocked: false, owner: false, hasLicense: false };
  const licenseApi = (answer) => ({ license: { activate: vi.fn(async () => answer), override: vi.fn(async () => answer) } });

  it('shows the status and a key field', () => {
    const markup = card(render(settingsData({ license: LOCKED })), 'License');
    expect(markup).toContain('Locked');
    expect(markup).toContain('data-input="license-key"');
    expect(markup).toContain('data-enter="activate-license"');
    expect(markup).toContain('data-action="activate-license"');
  });

  it('says unlocked, with the key on file and the owner override', () => {
    const markup = card(render(settingsData({ license: { unlocked: true, owner: true, hasLicense: true } })), 'License');
    expect(markup).toContain('Unlocked');
    expect(markup).toContain('license key on file');
    expect(markup).toContain('owner override on');
  });

  it('reads the key draft from the state, not from the settings', () => {
    const data = settingsData({ license: LOCKED });
    expect(render(data, { licenseDraft: 'abc-123' })).toContain('value="abc-123"');
    expect(render(data)).not.toContain('abc-123');
  });

  it('typing keeps only the drafts', () => {
    const ctx = fakeContext(vi, { api: licenseApi({ ok: true }), data: settingsData() });
    settingsView.inputs['license-key'](ctx, 'k');
    settingsView.inputs['owner-passphrase'](ctx, 'p');
    expect(ctx.state.licenseDraft).toBe('k');
    expect(ctx.state.passphraseDraft).toBe('p');
    expect(ctx.api.license.activate).not.toHaveBeenCalled();
    expect(ctx.api.license.override).not.toHaveBeenCalled();
  });

  it('Activate sends the trimmed key and reports an unlock', async () => {
    const ctx = fakeContext(vi, { api: licenseApi({ ok: true, unlocked: true }), data: settingsData(), state: { licenseDraft: '  abc  ' } });
    await settingsView.actions['activate-license'](ctx);
    expect(ctx.api.license.activate.mock.calls).toEqual([['abc']]);
    expect(ctx.state.licenseMessage).toEqual({ ok: true, text: 'Unlocked' });
    expect(ctx.state).not.toHaveProperty('licenseDraft');
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('a successful Activate applies the stored premium theme at once', async () => {
    const root = { dataset: {} };
    vi.stubGlobal('document', { documentElement: root });
    try {
      const data = settingsData({ license: LOCKED, settings: appSettings({ theme: 'ember' }) });
      const ctx = fakeContext(vi, { api: licenseApi({ ok: true, unlocked: true }), data, state: { licenseDraft: 'abc' } });
      await settingsView.actions['activate-license'](ctx);
      expect(root.dataset.theme).toBe('ember');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a failed Activate leaves the theme alone', async () => {
    const root = { dataset: {} };
    vi.stubGlobal('document', { documentElement: root });
    try {
      const data = settingsData({ license: LOCKED, settings: appSettings({ theme: 'ember' }) });
      const ctx = fakeContext(vi, { api: licenseApi({ ok: false, reason: 'invalid' }), data, state: { licenseDraft: 'abc' } });
      await settingsView.actions['activate-license'](ctx);
      expect(root.dataset).not.toHaveProperty('theme');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Activate that throws replaces the earlier message with a failure and shows the view again', async () => {
    const api = { license: { activate: vi.fn(async () => { throw new Error('ipc down'); }) } };
    const ctx = fakeContext(vi, { api, data: settingsData({ license: LOCKED }), state: { licenseDraft: 'abc', licenseMessage: { ok: true, text: 'Unlocked' } } });
    await settingsView.actions['activate-license'](ctx);
    expect(ctx.state.licenseMessage.ok).toBe(false);
    expect(ctx.state.licenseMessage.text).toContain('Gumroad');
    expect(ctx.state.licenseDraft).toBe('abc');
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['invalid', 'not recognized'],
    ['refunded', 'refunded'],
    ['network', 'Gumroad'],
    ['unavailable', 'not available'],
  ])('Activate names the reason %s and keeps the key to correct', async (reasonCode, text) => {
    const ctx = fakeContext(vi, { api: licenseApi({ ok: false, reason: reasonCode }), data: settingsData({ license: LOCKED }), state: { licenseDraft: 'bad' } });
    await settingsView.actions['activate-license'](ctx);
    expect(ctx.state.licenseDraft).toBe('bad');
    expect(render(ctx.data, ctx.state)).toContain(text);
  });

  it('Activate with an empty field asks for a key and calls nothing', async () => {
    const ctx = fakeContext(vi, { api: licenseApi({ ok: true }), data: settingsData({ license: LOCKED }), state: { licenseDraft: '   ' } });
    await settingsView.actions['activate-license'](ctx);
    expect(ctx.api.license.activate).not.toHaveBeenCalled();
    expect(render(ctx.data, ctx.state)).toContain('Enter a license key.');
  });

  it('the owner override is a bare field after the cards, with no label or heading', () => {
    const markup = render(settingsData({ license: LOCKED }));
    expect(markup).toContain('data-input="owner-passphrase"');
    expect(markup).toContain('type="password"');
    expect(markup).not.toMatch(/owner override<|Owner override</i);
    expect(markup.indexOf('owner-passphrase')).toBeGreaterThan(markup.indexOf('About'));
  });

  it('the override sends the passphrase and clears the draft', async () => {
    const ctx = fakeContext(vi, { api: licenseApi({ ok: true, owner: true, unlocked: true }), data: settingsData(), state: { passphraseDraft: 'secret' } });
    await settingsView.actions['owner-override'](ctx);
    expect(ctx.api.license.override.mock.calls).toEqual([['secret']]);
    expect(ctx.state).not.toHaveProperty('passphraseDraft');
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('the override clears the draft after a wrong passphrase too, and when the call fails', async () => {
    const wrong = fakeContext(vi, { api: licenseApi({ ok: false }), data: settingsData(), state: { passphraseDraft: 'nope' } });
    await settingsView.actions['owner-override'](wrong);
    expect(wrong.state).not.toHaveProperty('passphraseDraft');
    const failure = new Error('down');
    const broken = fakeContext(vi, { api: { license: { override: vi.fn(async () => { throw failure; }) } }, data: settingsData(), state: { passphraseDraft: 'x' } });
    await expect(settingsView.actions['owner-override'](broken)).rejects.toBe(failure);
    expect(broken.state).not.toHaveProperty('passphraseDraft');
  });
});

describe('the Settings section header', () => {
  it('opens with a section header and still has the theme picker and the license gate', () => {
    const markup = render(settingsData());
    expect(markup).toContain('<div class="section-header"><div class="section-title">Settings</div><div class="section-desc">');
    expect(markup).toContain('id="settings-theme" data-input="theme"');
    expect(markup).toContain('data-action="activate-license"');
    expect(markup).toContain('<div class="divider" role="separator"></div>');
  });
});
