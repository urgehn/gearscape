import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { isAllowedExternal } from '../../../src/main/ipc.js';
import { BOSS_ICON_LICENSE } from '../../../src/renderer/components/bossIcon.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import accountView from '../../../src/renderer/views/account.js';
import { addAccount, rsnInput } from '../../../src/renderer/views/addAccount.js';
import settingsView, { pinChoice } from '../../../src/renderer/views/settings.js';
import {
  FRESH_INSTALL,
  HOSTILE,
  HOSTILE_ESCAPED,
  KNOWN_ACCOUNTS,
  MINUTE,
  NOW,
  accountAnswer,
  appSettings,
  count,
  datasets,
  fakeContext,
  settingsData,
  summary,
  syncState,
  testAccount,
} from './samples.js';

const { version } = createRequire(import.meta.url)('../../../package.json');

const MAIN_ID = '-1234567890123456789';
const IRON_ID = 'rsn:iron tester';

const render = (data, state = {}) => toString(settingsView.render(data, { now: NOW, ...state }));
// The card with that title, up to the end of its section.
const card = (markup, title) => {
  const start = markup.indexOf(`<div class="card-title">${title}</div>`);
  return markup.slice(start, markup.indexOf('</section>', start));
};
const radio = (markup, action) => markup.match(new RegExp(`<input type="radio" name="account-choice" data-action="${action}"([^>]*)>`))[1];
const select = (markup, input) => markup.match(new RegExp(`<select[^>]*data-input="${input}"([^>]*)>([\\s\\S]*?)</select>`));
const options = (markup, input) => [...select(markup, input)[2].matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)].map((m) => [m[1], m[3], m[2] !== undefined]);
// What account.get answers for an account that has marked these items as not usable.
const answerWithMarks = (unusable) => accountAnswer(testAccount({ manual: { ...testAccount().manual, unusable } }));

describe('settings view', () => {
  it('is the view the contract describes', () => {
    expect(settingsView.id).toBe('settings');
    expect(settingsView.title).toBe('Settings');
    expect(settingsView.render).toBeTypeOf('function');
    expect(Object.keys(settingsView.actions)).toEqual([
      'add-account',
      'follow-runelite',
      'always-use',
      'save-runelite-dir',
      'default-runelite-dir',
      'refresh-data',
      'setup-mode-bank',
      'setup-mode-recommended',
      'clear-unusable',
    ]);
    expect(Object.keys(settingsView.inputs)).toEqual(['selected-account', 'default-account', 'runelite-dir', 'rsn', 'slayer-auto-open']);
  });

  it('is rendered again when sync or the datasets report something new', () => {
    expect(settingsView.reloadOn).toEqual(['sync-status', 'data-status']);
  });

  it('loads the settings, the sync state, the known accounts, the dataset status and the number of marks', async () => {
    const data = settingsData();
    const api = {
      settings: { get: vi.fn(async () => data.settings) },
      accounts: { state: vi.fn(async () => data.sync), list: vi.fn(async () => data.accounts) },
      data: { status: vi.fn(async () => data.datasets) },
      account: { get: vi.fn(async () => answerWithMarks([4151, 11785])) },
    };

    expect(await settingsView.load(api)).toEqual(data);
    expect(data.unusableCount).toBe(2);
    // The marks are counted for one account, and that is the account they are cleared for.
    expect(data.accountId).toBe(MAIN_ID);
    expect(api.account.get).toHaveBeenCalledExactlyOnceWith();
  });

  describe('the Setups section', () => {
    const modeRadio = (markup, mode) => markup.match(new RegExp(`<input type="radio" name="setup-mode" data-action="setup-mode-${mode}"([^>]*)>`))[1];
    const api = (answer = answerWithMarks([])) => ({
      settings: { get: vi.fn(async () => appSettings()), set: vi.fn(async (patch) => appSettings(patch)) },
      accounts: { state: vi.fn(async () => syncState()), list: vi.fn(async () => KNOWN_ACCOUNTS()) },
      data: { status: vi.fn(async () => datasets()) },
      account: { get: vi.fn(async () => answer), setManual: vi.fn(async () => answer?.account ?? null) },
    });

    it('shows the setup mode and stores a new choice', async () => {
      const fromBank = card(render(settingsData()), 'Setups');

      expect(modeRadio(fromBank, 'bank')).toBe(' checked');
      expect(modeRadio(fromBank, 'recommended')).toBe('');
      expect(fromBank).toContain('> From my bank</label>');
      expect(fromBank).toContain('> Recommended (wiki)</label>');
      expect(fromBank).toContain('Used for every setup the app shows.');

      const recommended = card(render(settingsData({ settings: appSettings({ setupMode: 'recommended' }) })), 'Setups');
      expect(modeRadio(recommended, 'bank')).toBe('');
      expect(modeRadio(recommended, 'recommended')).toBe(' checked');

      const ctx = fakeContext(vi, { api: api(), data: settingsData() });
      await settingsView.actions['setup-mode-recommended'](ctx);
      expect(ctx.api.settings.set.mock.calls).toEqual([[{ setupMode: 'recommended' }]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);

      await settingsView.actions['setup-mode-bank'](ctx);
      expect(ctx.api.settings.set.mock.calls[1]).toEqual([{ setupMode: 'bank' }]);
      expect(ctx.reload).toHaveBeenCalledTimes(2);
    });

    it('checks neither choice for a stored mode it does not know', () => {
      const markup = card(render(settingsData({ settings: appSettings({ setupMode: 'cheapest' }) })), 'Setups');

      expect(modeRadio(markup, 'bank')).toBe('');
      expect(modeRadio(markup, 'recommended')).toBe('');
    });

    it('stands between the RuneLite folder and the wiki data', () => {
      const markup = render(settingsData());
      const at = (title) => markup.indexOf(`<div class="card-title">${title}</div>`);

      expect(at('RuneLite')).toBeLessThan(at('Setups'));
      expect(at('Setups')).toBeLessThan(at('Wiki data'));
    });

    it('counts the items marked as not usable and clears the marks', async () => {
      const marked = card(render(settingsData({ unusableCount: 3 })), 'Setups');
      expect(marked).toContain('Items marked as not usable: 3');
      expect(marked).toContain('<button type="button" class="btn btn-sm" data-action="clear-unusable">Clear the marks</button>');

      // Nothing is marked: the count is shown, and there is nothing to clear.
      const none = card(render(settingsData({ unusableCount: 0 })), 'Setups');
      expect(none).toContain('Items marked as not usable: 0');
      expect(none).not.toContain('clear-unusable');

      // The count is that of the account on screen.
      expect((await settingsView.load(api(answerWithMarks([4151, 11785, 9185])))).unusableCount).toBe(3);
      expect((await settingsView.load(api(answerWithMarks([])))).unusableCount).toBe(0);

      const ctx = fakeContext(vi, { api: api(answerWithMarks([4151])), data: settingsData({ unusableCount: 1 }) });
      await settingsView.actions['clear-unusable'](ctx);
      expect(ctx.api.account.setManual.mock.calls).toEqual([[{ unusable: [] }, MAIN_ID]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
    });

    it('settings view: clear-unusable names the account', async () => {
      // The id is that of the account load() counted the marks of, not of the account the
      // sync state or the settings name at the moment of the click.
      const data = settingsData({ accountId: IRON_ID, unusableCount: 1, sync: syncState({ activeId: MAIN_ID }) });
      const ctx = fakeContext(vi, { api: api(answerWithMarks([4151])), data });

      await settingsView.actions['clear-unusable'](ctx);

      expect(ctx.api.account.setManual.mock.calls).toEqual([[{ unusable: [] }, IRON_ID]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);

      // load() takes the count and the id from one answer.
      const iron = accountAnswer(testAccount({ id: IRON_ID, manual: { ...testAccount().manual, unusable: [4151, 9185] } }));
      expect(await settingsView.load(api(iron))).toMatchObject({ accountId: IRON_ID, unusableCount: 2 });
      expect(await settingsView.load(api(null))).toMatchObject({ accountId: null, unusableCount: null });
      // An account whose marks cannot be read still has its id; an answer without an id has none.
      expect(await settingsView.load(api(accountAnswer(testAccount({ manual: { owned: [] } }))))).toMatchObject({ accountId: MAIN_ID, unusableCount: null });
      expect(await settingsView.load(api(accountAnswer(testAccount({ id: 7 }))))).toMatchObject({ accountId: null });
    });

    it('clear-unusable sends nothing while the view was loaded for no account', async () => {
      for (const accountId of [null, undefined, '', 7]) {
        const ctx = fakeContext(vi, { api: api(), data: settingsData({ accountId, unusableCount: 1 }) });

        await settingsView.actions['clear-unusable'](ctx);

        expect(ctx.api.account.setManual).not.toHaveBeenCalled();
        // The view is still shown again: it then shows what the main process holds.
        expect(ctx.reload).toHaveBeenCalledTimes(1);
      }
    });

    it('shows the view again and passes the error on when the marks could not be cleared', async () => {
      const ctx = fakeContext(vi, { api: api(), data: settingsData() });
      ctx.api.account.setManual.mockRejectedValue(new Error('the account file could not be written'));

      await expect(settingsView.actions['clear-unusable'](ctx)).rejects.toThrow('the account file could not be written');

      expect(ctx.reload).toHaveBeenCalledTimes(1);
    });

    it('shows no count without an active account', async () => {
      expect((await settingsView.load(api(null))).unusableCount).toBeNull();

      const markup = card(render(settingsData({ unusableCount: null })), 'Setups');
      expect(markup).not.toContain('Items marked');
      expect(markup).not.toContain('clear-unusable');
      // The mode is a setting of the app and stays.
      expect(modeRadio(markup, 'bank')).toBe(' checked');
      // A first start shows it the same way.
      expect(card(render(FRESH_INSTALL().settings), 'Setups')).not.toContain('Items marked');
    });

    it('shows no count for an account whose marks cannot be read', async () => {
      const answer = accountAnswer(testAccount({ manual: { owned: [] } }));

      expect((await settingsView.load(api(answer))).unusableCount).toBeNull();
    });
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

      // Between the setups and the wiki data.
      const markup = render(settingsData());
      const at = (title) => markup.indexOf(`<div class="card-title">${title}</div>`);
      expect(at('Setups')).toBeLessThan(at('Slayer'));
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

  it('lists the datasets of the wiki\'s own API by their labels', () => {
    const names = ['gear-tables', 'item-index', 'monsters', 'boss-pages', 'money-making', 'combat-achievements', 'slayer-tasks'];
    const markup = card(render(settingsData({ datasets: datasets().filter((entry) => names.includes(entry.name)) })), 'Wiki data');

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

describe('the Account section', () => {
  it('says which account is shown and why', () => {
    const markup = card(render(settingsData()), 'Account');

    expect(markup).toContain('Showing: <strong>Test Main</strong> <span class="text-muted">(the account that was active last)</span>');
  });

  it.each([
    ['manual', 'chosen by hand'],
    ['exporter', 'logged in to RuneLite'],
    ['window', 'logged in to RuneLite'],
    ['default', 'the default account'],
  ])('explains the reason %s as "%s"', (reason, text) => {
    expect(card(render(settingsData({ sync: syncState({ reason }) })), 'Account')).toContain(`(${text})`);
  });

  it('says so when no account is shown', () => {
    const markup = card(render(settingsData({ sync: syncState({ activeId: null, reason: 'none' }) })), 'Account');

    expect(markup).toContain('Showing: <span class="text-muted">no account</span>');
  });

  it('has "Follow the account logged in to RuneLite" chosen while no account is pinned', () => {
    const markup = card(render(settingsData()), 'Account');

    expect(radio(markup, 'follow-runelite')).toBe(' checked');
    expect(radio(markup, 'always-use')).toBe('');
    expect(markup).toContain('> Follow the account logged in to RuneLite</label>');
    expect(markup).toContain('> Always use</label>');
  });

  it('has "Always use" chosen, with the pinned account in the select, while one is pinned', () => {
    const markup = card(render(settingsData({ settings: appSettings({ selectedAccountId: IRON_ID }), sync: syncState({ mode: 'manual', reason: 'manual', activeId: IRON_ID }) })), 'Account');

    expect(radio(markup, 'follow-runelite')).toBe('');
    expect(radio(markup, 'always-use')).toBe(' checked');
    expect(options(markup, 'selected-account')).toEqual([
      [MAIN_ID, 'Test Main', false],
      [IRON_ID, 'Iron Tester', true],
    ]);
  });

  it('shows the account on screen in the select while none is pinned', () => {
    expect(options(card(render(settingsData()), 'Account'), 'selected-account')).toEqual([
      [MAIN_ID, 'Test Main', true],
      [IRON_ID, 'Iron Tester', false],
    ]);
  });

  it('switches "Always use" off while no account is known', () => {
    const markup = card(render(settingsData({ accounts: [], sync: syncState({ activeId: null, reason: 'none' }) })), 'Account');

    expect(radio(markup, 'follow-runelite')).toBe(' checked');
    expect(radio(markup, 'always-use')).toBe(' disabled');
    expect(select(markup, 'selected-account')[1]).toContain(' disabled');
    expect(options(markup, 'selected-account')).toEqual([['', 'No accounts known yet', false]]);
  });

  it('lists the accounts that are logged in to RuneLite right now', () => {
    const markup = card(render(settingsData({ sync: syncState({ online: [MAIN_ID, IRON_ID] }) })), 'Account');

    expect(markup).toContain('Logged in to RuneLite now: <strong>Test Main</strong>, <strong>Iron Tester</strong>');
  });

  it('says so when nobody is logged in', () => {
    expect(card(render(settingsData()), 'Account')).toContain('Nobody is logged in to RuneLite right now.');
  });

  it('offers every known account, and none, as the default account', () => {
    const markup = card(render(settingsData({ settings: appSettings({ defaultAccountId: IRON_ID }) })), 'Account');

    expect(options(markup, 'default-account')).toEqual([
      ['', 'None', false],
      [MAIN_ID, 'Test Main', false],
      [IRON_ID, 'Iron Tester', true],
    ]);
    expect(options(card(render(settingsData()), 'Account'), 'default-account').filter((option) => option[2])).toEqual([]);
  });

  it('names an account it has no summary for by its id', () => {
    const markup = card(render(settingsData({ sync: syncState({ activeId: 'rsn:gone', online: ['rsn:gone'] }) })), 'Account');

    expect(markup).toContain('Showing: <strong>rsn:gone</strong>');
    expect(markup).toContain('Logged in to RuneLite now: <strong>rsn:gone</strong>');
  });

  // The default account is used before the account that was active last, so the text can say this.
  it('says when the default account is used', () => {
    const markup = card(render(settingsData()), 'Account');

    expect(markup).toMatch(/<label class="option" for="default-account">Default account<\/label>[\s\S]*?<\/select>\s*<span class="text-muted">Used when no account is logged in<\/span>/);
  });
});

describe('the add form in the Account section', () => {
  const messageOf = (markup) => markup.match(/<div class="form-message" id="add-account-message">([\s\S]*?)<\/div>/)[1];
  const pinned = () => settingsData({ settings: appSettings({ selectedAccountId: IRON_ID }), sync: syncState({ mode: 'manual', reason: 'manual', activeId: IRON_ID }) });

  it.each([
    ['accounts are known and one is shown', () => settingsData()],
    ['an account is pinned', pinned],
    ['no account is known at all', () => FRESH_INSTALL().settings],
    ['several accounts are logged in', () => settingsData({ sync: syncState({ online: [MAIN_ID, IRON_ID] }) })],
  ])('is always there: %s', (_label, data) => {
    const markup = card(render(data()), 'Account');

    expect(markup).toContain('<div class="setting-line setting-sub">Add account by name</div>');
    expect(markup).toContain('Looks the name up on the official hiscores.');
    expect(markup).toMatch(/<input type="text"[^>]*data-input="rsn"[^>]*data-enter="add-account"[^>]*maxlength="12"[^>]*value="">/);
    expect(markup).toContain('<button type="button" class="btn btn-primary" data-action="add-account">Add account</button>');
    expect(messageOf(markup)).toBe('');
    // Never switched off, unlike the selects above it.
    expect(markup).not.toMatch(/data-input="rsn"[^>]*disabled/);
    expect(markup).not.toMatch(/data-action="add-account"[^>]*disabled/);
  });

  it('stands below the default account, inside the Account card', () => {
    const markup = card(render(settingsData()), 'Account');

    expect(markup.indexOf('Add account by name')).toBeGreaterThan(markup.indexOf('data-input="default-account"'));
    expect(count(render(settingsData()), 'data-input="rsn"')).toBe(1);
  });

  it('keeps the typed name when the view is rendered again', () => {
    expect(card(render(settingsData(), { rsn: 'Iron "Tester"' }), 'Account')).toContain('value="Iron &quot;Tester&quot;"');
  });

  it.each([['not-found'], ['invalid'], ['network'], ['something new']])(
    'words the error %s exactly as the Account view does in its empty state',
    (addError) => {
      const inSettings = messageOf(render(settingsData(), { addError }));
      const inAccount = messageOf(toString(accountView.render({ active: null, known: [] }, { now: NOW, addError })));

      expect(inSettings).toMatch(/^<span class="form-error" role="alert">[^<]+<\/span>$/);
      expect(inSettings).toBe(inAccount);
    },
  );

  it('says that the lookup is running, as the Account view does', () => {
    const state = { adding: 'Iron Tester' };

    expect(messageOf(render(settingsData(), state))).toBe('<span class="text-muted">Looking up Iron Tester on the hiscores\u2026</span>');
    expect(messageOf(render(settingsData(), state))).toBe(messageOf(toString(accountView.render({ active: null, known: [] }, { now: NOW, ...state }))));
  });

  it('says how to get the added account shown while another one is', () => {
    const markup = render(settingsData(), { added: { id: IRON_ID, rsn: 'Iron Tester' } });

    expect(messageOf(markup)).toBe(
      '<span class="form-ok">Added Iron Tester. To show it, choose it under Always use or as the default account.</span>',
    );
  });

  it('says that the added account is the one shown when it is', () => {
    const data = settingsData({ sync: syncState({ activeId: IRON_ID, reason: 'default' }) });

    expect(messageOf(render(data, { added: { id: IRON_ID, rsn: 'Iron Tester' } }))).toBe(
      '<span class="form-ok">Added Iron Tester. It is the account shown now.</span>',
    );
  });

  it('drops the note about the last added account for a newer message of the form', () => {
    const added = { id: IRON_ID, rsn: 'Iron Tester' };

    expect(messageOf(render(settingsData(), { added, addError: 'network' }))).not.toContain('Added Iron Tester');
    expect(messageOf(render(settingsData(), { added, adding: 'Test Main' }))).not.toContain('Added Iron Tester');
  });

  it('escapes the name of the added account', () => {
    const markup = render(settingsData(), { added: { id: IRON_ID, rsn: HOSTILE } });

    expect(markup).not.toContain('<img src=x');
    expect(messageOf(markup)).toContain(`Added ${HOSTILE_ESCAPED}.`);
  });
});

describe('the RuneLite section', () => {
  const found = { dir: 'C:\\Users\\tester\\.runelite', exists: true, hasProfiles: true, hasExporter: true };

  it('shows the folder and that it is the default one', () => {
    const markup = card(render(settingsData()), 'RuneLite');

    expect(markup).toContain('Folder: <code class="path">C:\\Users\\tester\\.runelite</code> <span class="text-muted">(default)</span>');
  });

  it('shows that the folder was set by hand, and offers it for editing', () => {
    const data = settingsData({
      settings: appSettings({ runeliteDir: 'D:\\Games\\RuneLite' }),
      sync: syncState({ runelite: { ...found, dir: 'D:\\Games\\RuneLite' } }),
    });
    const markup = card(render(data), 'RuneLite');

    expect(markup).toContain('<code class="path">D:\\Games\\RuneLite</code> <span class="text-muted">(set by hand)</span>');
    expect(markup).toMatch(/<input type="text"[^>]*data-input="runelite-dir"[^>]*data-enter="save-runelite-dir"[^>]*value="D:\\Games\\RuneLite">/);
  });

  it('keeps a folder that is being typed when the view is rendered again', () => {
    const markup = card(render(settingsData(), { dirDraft: 'E:\\Rune"Lite' }), 'RuneLite');

    expect(markup).toMatch(/data-input="runelite-dir"[^>]*value="E:\\Rune&quot;Lite">/);
  });

  it('has an empty field while the default folder is in use', () => {
    expect(card(render(settingsData()), 'RuneLite')).toMatch(/data-input="runelite-dir"[^>]*value="">/);
  });

  it('reports everything as found when it is', () => {
    const markup = card(render(settingsData({ sync: syncState({ runelite: found }) })), 'RuneLite');

    expect(markup).toContain('<li class="status-ok">RuneLite folder found</li>');
    expect(markup).toContain('<li class="status-ok">Account profiles found</li>');
    expect(markup).toContain('<li class="status-ok">Account Data Exporter found</li>');
    expect(markup).not.toContain('status-missing');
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
  const rows = (markup) => [...card(markup, 'Wiki data').matchAll(/<tr><td>([^<]*)<\/td><td>([^<]*)<\/td><td class="([^"]*)">([^<]*)<\/td><\/tr>/g)].map((m) => m.slice(1));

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

  it('has a Refresh data button, switched off while a refresh runs', () => {
    expect(render(settingsData())).toContain('<button type="button" class="btn btn-sm" data-action="refresh-data">Refresh data</button>');
    expect(render(settingsData(), { refreshing: true })).toContain(
      '<button type="button" class="btn btn-sm" data-action="refresh-data" disabled>Refreshing\u2026</button>',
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
    const markup = card(render(settingsData()), 'About');

    expect(markup).toContain('Boss icons from RuneLite, BSD 2-Clause License. Copyright (c) 2016-2017, Adam &lt;Adam@sigterm.info&gt;.');
    expect(markup).toContain('<button type="button" class="link" data-action="open-external" data-url="https://runelite.net/">runelite.net</button>');
    expect(isAllowedExternal('https://runelite.net/')).toBe(true);
    const text = markup.match(/<details class="setting-license"><summary>RuneLite's license<\/summary><pre>([\s\S]*?)<\/pre><\/details>/)?.[1];
    expect(text).toBe(escapeHtml(BOSS_ICON_LICENSE.text));
    expect(BOSS_ICON_LICENSE.text).toMatch(/^BSD 2-Clause License\n\nCopyright \(c\) 2016-2017, Adam <Adam@sigterm\.info>\nAll rights reserved\.\n/);
    expect(BOSS_ICON_LICENSE.text).toContain('THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"');
    // The credit stands after the wiki's, at the end of the card.
    expect(markup.indexOf('Boss icons from RuneLite')).toBeGreaterThan(markup.indexOf('Data from the OSRS Wiki'));
  });
});

describe('render with hostile data', () => {
  it('escapes account names, ids, the folder, provider errors and dataset errors', () => {
    const data = settingsData({
      settings: appSettings({ runeliteDir: HOSTILE, defaultAccountId: HOSTILE }),
      sync: syncState({
        activeId: HOSTILE,
        online: [HOSTILE],
        runelite: { dir: HOSTILE, exists: false, hasProfiles: false, hasExporter: false },
        providers: { hiscores: { at: null, error: null }, runelite: { at: null, error: HOSTILE }, exporter: { at: null, error: HOSTILE } },
      }),
      accounts: [summary({ id: HOSTILE, rsn: HOSTILE })],
      datasets: [{ name: HOSTILE, fetchedAt: null, ttlMs: 1, error: HOSTILE, stale: false }],
    });

    const markup = render(data, { dirDraft: HOSTILE });

    expect(markup).not.toContain('<img');
    // The name shown, value and text of the option in both selects (4), the name
    // online, the folder, two provider errors, the draft, the dataset name and its error.
    expect(count(markup, HOSTILE_ESCAPED)).toBe(12);
  });

  it('carries no inline event handler', () => {
    expect(render(settingsData())).not.toMatch(/\son[a-z]+\s*=/i);
  });
});

describe('pinChoice', () => {
  const accounts = KNOWN_ACCOUNTS();

  it('is the pinned account when it is known', () => {
    expect(pinChoice({ settings: appSettings({ selectedAccountId: IRON_ID }), sync: syncState(), accounts })).toBe(IRON_ID);
  });

  it('is the account on screen when none is pinned, or the pinned one is gone', () => {
    expect(pinChoice({ settings: appSettings(), sync: syncState({ activeId: IRON_ID }), accounts })).toBe(IRON_ID);
    expect(pinChoice({ settings: appSettings({ selectedAccountId: 'rsn:gone' }), sync: syncState(), accounts })).toBe(MAIN_ID);
  });

  it('is the first known account when nothing is on screen', () => {
    expect(pinChoice({ settings: appSettings(), sync: syncState({ activeId: null }), accounts })).toBe(MAIN_ID);
  });

  it('is null while no account is known', () => {
    expect(pinChoice({ settings: appSettings({ selectedAccountId: IRON_ID }), sync: syncState(), accounts: [] })).toBeNull();
  });
});

describe('adding an account', () => {
  it('uses the handlers of the shared add form', () => {
    expect(settingsView.actions['add-account']).toBe(addAccount);
    expect(settingsView.inputs.rsn).toBe(rsnInput);
  });

  it('add-account looks the typed name up, then shows the view again with the account in both lists', async () => {
    const data = settingsData({ accounts: [summary()] });
    const api = {
      accounts: {
        add: vi.fn(async () => ({ ok: true, id: IRON_ID })),
        select: vi.fn(),
        state: vi.fn(async () => data.sync),
        list: vi.fn(async () => KNOWN_ACCOUNTS()),
      },
      settings: { get: vi.fn(async () => data.settings), set: vi.fn() },
      data: { status: vi.fn(async () => data.datasets) },
      account: { get: vi.fn(async () => answerWithMarks([])) },
    };
    const ctx = fakeContext(vi, { api, state: { rsn: ' Iron Tester ' }, data });
    // What the page does on reload: load the view again and render it with the same state.
    let markup = null;
    ctx.reload.mockImplementation(async () => {
      markup = card(render(await settingsView.load(api), ctx.state), 'Account');
    });

    await settingsView.actions['add-account'](ctx);

    expect(api.accounts.add.mock.calls).toEqual([['Iron Tester']]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(options(markup, 'selected-account').map((option) => option[1])).toEqual(['Test Main', 'Iron Tester']);
    expect(options(markup, 'default-account').map((option) => option[1])).toEqual(['None', 'Test Main', 'Iron Tester']);
    expect(markup).toContain('Added Iron Tester. To show it, choose it under Always use or as the default account.');
    expect(markup).toMatch(/data-input="rsn"[^>]*value=""/);
    // Which account is shown stays the user's choice: nothing was pinned and no setting changed.
    expect(api.accounts.select).not.toHaveBeenCalled();
    expect(api.settings.set).not.toHaveBeenCalled();
  });

  it.each([
    ['not-found', 'No player with that name on the hiscores'],
    ['invalid', 'That is not a valid player name'],
    ['network', 'Could not reach the hiscores'],
  ])('add-account shows the answer %s under the form and keeps the typed name', async (error, text) => {
    const ctx = fakeContext(vi, {
      api: { accounts: { add: vi.fn(async () => ({ ok: false, error })) } },
      state: { rsn: 'Iron Tester' },
      data: settingsData(),
    });

    await settingsView.actions['add-account'](ctx);

    const [selector, safe] = ctx.patch.mock.calls.at(-1);
    expect([selector, toString(safe)]).toEqual(['#add-account-message', `<span class="form-error" role="alert">${text}</span>`]);
    expect(ctx.state).toMatchObject({ rsn: 'Iron Tester', addError: error });
    expect(ctx.reload).not.toHaveBeenCalled();
    // The element it patches is in the markup of this view.
    expect(count(render(ctx.data, ctx.state), 'id="add-account-message"')).toBe(1);
  });

  it('typing a name only keeps it in the view state', () => {
    const ctx = fakeContext(vi, { data: settingsData() });

    settingsView.inputs.rsn(ctx, 'Iron Te');

    expect(ctx.state.rsn).toBe('Iron Te');
    expect(ctx.patch).not.toHaveBeenCalled();
    expect(ctx.reload).not.toHaveBeenCalled();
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

  it('follow-runelite goes back to auto-detection and shows the result', async () => {
    const ctx = fakeContext(vi, { api: api(), data: settingsData() });

    await settingsView.actions['follow-runelite'](ctx);

    expect(ctx.api.accounts.select.mock.calls).toEqual([[null]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('always-use pins the account the select shows', async () => {
    const ctx = fakeContext(vi, { api: api(), data: settingsData({ sync: syncState({ activeId: IRON_ID }) }) });

    await settingsView.actions['always-use'](ctx);

    expect(ctx.api.accounts.select.mock.calls).toEqual([[IRON_ID]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('always-use pins nothing while no account is known, and puts the radio buttons back', async () => {
    const ctx = fakeContext(vi, { api: api(), data: settingsData({ accounts: [] }) });

    await settingsView.actions['always-use'](ctx);

    expect(ctx.api.accounts.select).not.toHaveBeenCalled();
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('choosing an account in the select pins it', async () => {
    const ctx = fakeContext(vi, { api: api(), data: settingsData() });

    await settingsView.inputs['selected-account'](ctx, IRON_ID);

    expect(ctx.api.accounts.select.mock.calls).toEqual([[IRON_ID]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('the placeholder option of the select pins nothing', async () => {
    const ctx = fakeContext(vi, { api: api(), data: settingsData({ accounts: [] }) });

    await settingsView.inputs['selected-account'](ctx, '');

    expect(ctx.api.accounts.select).not.toHaveBeenCalled();
  });

  it.each([
    [IRON_ID, IRON_ID],
    ['', null],
  ])('choosing %j as the default account stores %j', async (value, stored) => {
    const ctx = fakeContext(vi, { api: api(), data: settingsData() });

    await settingsView.inputs['default-account'](ctx, value);

    expect(ctx.api.settings.set.mock.calls).toEqual([[{ defaultAccountId: stored }]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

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
    expect(toString(safe)).toContain('disabled>Refreshing\u2026</button>');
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
