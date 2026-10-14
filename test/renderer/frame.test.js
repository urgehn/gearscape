import { describe, expect, it } from 'vitest';
import {
  accountChip,
  errorState,
  findHandler,
  focusSelector,
  loadingState,
  navList,
  othersOnline,
  reloadsOn,
  sidebarLogo,
  syncStatus,
  viewById,
} from '../../src/renderer/frame.js';
import { toString } from '../../src/renderer/html.js';

const NOW = Date.UTC(2026, 9, 12, 18, 0, 0);
const MINUTE = 60 * 1000;
const HOSTILE = '"><img src=x onerror=alert(1)>';

const view = (id, extra = {}) => ({ id, title: id[0].toUpperCase() + id.slice(1), actions: {}, inputs: {}, ...extra });
const VIEWS = [view('account'), view('bank'), view('settings')];

// A SyncState as the main process sends it, with nothing found and nothing fetched.
const syncState = (overrides = {}) => ({
  activeId: null,
  mode: 'auto',
  reason: 'none',
  online: [],
  runelite: { dir: 'C:\\Users\\tester\\.runelite', exists: true, hasProfiles: true, hasExporter: false },
  providers: {
    hiscores: { at: null, error: null },
    runelite: { at: null, error: null },
    exporter: { at: null, error: null },
  },
  cycles: 1,
  ...overrides,
});

describe('viewById', () => {
  it('finds a view by its id', () => {
    expect(viewById(VIEWS, 'bank')).toBe(VIEWS[1]);
  });

  it.each([['dashboard'], [''], [undefined], [null], ['constructor']])('gives null for %j', (id) => {
    expect(viewById(VIEWS, id)).toBeNull();
  });
});

describe('findHandler', () => {
  const viewFilter = () => 'view';
  const globalNav = () => 'global nav';
  const globalRefresh = () => 'global refresh';
  const bank = view('bank', { actions: { refresh: viewFilter }, inputs: { filter: viewFilter } });
  const globals = { nav: globalNav, refresh: globalRefresh };

  it('takes the handler of the current view first', () => {
    expect(findHandler('actions', 'refresh', bank, globals)).toBe(viewFilter);
  });

  it('falls back to the global handler', () => {
    expect(findHandler('actions', 'nav', bank, globals)).toBe(globalNav);
  });

  it('looks in the table of the kind that was asked for', () => {
    expect(findHandler('inputs', 'filter', bank, {})).toBe(viewFilter);
    expect(findHandler('actions', 'filter', bank, globals)).toBeNull();
  });

  it('works while no view is shown', () => {
    expect(findHandler('actions', 'nav', null, globals)).toBe(globalNav);
    expect(findHandler('actions', 'nav', view('bank', { actions: undefined }), globals)).toBe(globalNav);
  });

  it.each([['unknown'], ['constructor'], ['toString'], ['__proto__'], ['hasOwnProperty'], [''], [undefined]])(
    'gives null for %j, which no table defines itself',
    (name) => {
      expect(findHandler('actions', name, bank, globals)).toBeNull();
    },
  );

  it('ignores an entry that is not a function', () => {
    const odd = view('odd', { actions: { nav: 'not a function' } });

    expect(findHandler('actions', 'nav', odd, { nav: 42 })).toBeNull();
    expect(findHandler('actions', 'nav', odd, globals)).toBe(globalNav);
  });
});

describe('reloadsOn', () => {
  it('reloads every view when the account changed', () => {
    expect(reloadsOn(view('account'), 'account-changed')).toBe(true);
  });

  it('reloads on other events only the views that ask for them', () => {
    const bank = view('bank', { reloadOn: ['data-status'] });

    expect(reloadsOn(bank, 'data-status')).toBe(true);
    expect(reloadsOn(bank, 'sync-status')).toBe(false);
    expect(reloadsOn(view('account'), 'data-status')).toBe(false);
  });

  it('reloads nothing while no view is shown', () => {
    expect(reloadsOn(null, 'account-changed')).toBe(false);
  });
});

describe('focusSelector', () => {
  it('finds an input again by its data-input name', () => {
    expect(focusSelector({ id: '', dataset: { input: 'filter' } })).toBe('[data-input="filter"]');
  });

  it('finds another element again by its id', () => {
    expect(focusSelector({ id: 'rsn-field', dataset: {} })).toBe('[id="rsn-field"]');
  });

  it('prefers the data-input name', () => {
    expect(focusSelector({ id: 'search', dataset: { input: 'filter' } })).toBe('[data-input="filter"]');
  });

  it.each([
    [{ id: '', dataset: {} }],
    [{ id: '', dataset: { action: 'refresh' } }],
    [{ id: 'a"] , body', dataset: { input: 'x"], [data-x="' } }],
    [null],
    [undefined],
  ])('gives null when the element cannot be found again safely (%#)', (element) => {
    expect(focusSelector(element)).toBeNull();
  });
});

describe('syncStatus', () => {
  it('says so while nothing is known yet', () => {
    expect(syncStatus(null, NOW)).toEqual({ text: 'Starting\u2026', tone: 'idle' });
  });

  it('says so while a refresh the user asked for is running', () => {
    expect(syncStatus(syncState(), NOW, true)).toEqual({ text: 'Syncing\u2026', tone: 'busy' });
    expect(syncStatus(null, NOW, true)).toEqual({ text: 'Syncing\u2026', tone: 'busy' });
  });

  it('gives the age of the newest provider run', () => {
    const sync = syncState({
      providers: {
        hiscores: { at: NOW - 12 * MINUTE, error: null },
        runelite: { at: NOW - 3 * MINUTE, error: null },
        exporter: { at: null, error: null },
      },
    });

    expect(syncStatus(sync, NOW)).toEqual({ text: 'Synced 3 min ago', tone: 'ok' });
  });

  it('names the provider that failed and what it ran into', () => {
    const sync = syncState({
      providers: {
        hiscores: { at: NOW - MINUTE, error: 'not found on hiscores' },
        runelite: { at: NOW, error: null },
        exporter: { at: null, error: null },
      },
    });

    expect(syncStatus(sync, NOW)).toEqual({ text: 'Hiscores: not found on hiscores', tone: 'warn' });
  });

  it('lists every provider that failed', () => {
    const sync = syncState({
      providers: {
        hiscores: { at: null, error: 'timeout' },
        runelite: { at: null, error: 'EBUSY' },
        exporter: { at: null, error: 'schema version 2.0.0 is not supported' },
      },
    });

    expect(syncStatus(sync, NOW).text).toBe(
      'Hiscores: timeout \u00b7 RuneLite: EBUSY \u00b7 Account Data Exporter: schema version 2.0.0 is not supported',
    );
  });

  it('says that RuneLite was not found when nothing has been synced', () => {
    const sync = syncState({ runelite: { dir: 'C:\\nowhere', exists: false, hasProfiles: false, hasExporter: false } });

    expect(syncStatus(sync, NOW)).toEqual({ text: 'RuneLite not found', tone: 'idle' });
  });

  it('says "not synced yet" when RuneLite is there but nothing ran', () => {
    expect(syncStatus(syncState(), NOW)).toEqual({ text: 'Not synced yet', tone: 'idle' });
  });

  it('does not throw for a state with parts missing', () => {
    expect(syncStatus({}, NOW)).toEqual({ text: 'RuneLite not found', tone: 'idle' });
    expect(syncStatus({ providers: { hiscores: null } }, NOW).tone).toBe('idle');
  });
});

describe('navList', () => {
  it('has one button per view, in registry order', () => {
    const nav = toString(navList(VIEWS, 'bank'));

    expect(nav).toBe(
      '<li><button type="button" class="nav-link" data-action="nav" data-view="account">Account</button></li>' +
        '<li><button type="button" class="nav-link active" data-action="nav" data-view="bank" aria-current="page">Bank</button></li>' +
        '<li><button type="button" class="nav-link" data-action="nav" data-view="settings">Settings</button></li>',
    );
  });

  it('marks nothing while no view is shown', () => {
    expect(toString(navList(VIEWS, null))).not.toContain('active');
  });

  it('is empty for an empty registry', () => {
    expect(toString(navList([], null))).toBe('');
  });

  it('escapes ids and titles', () => {
    const nav = toString(navList([{ id: HOSTILE, title: HOSTILE }], null));

    expect(nav).not.toContain('<img');
  });
});

describe('sidebarLogo', () => {
  // The addresses are whatever the bundler gives renderer/index.js for the two files.
  const logo = (mark = '../assets/logo-mark.png', wordmark = '../assets/logo-wordmark.png') =>
    toString(sidebarLogo({ mark, wordmark }));
  const imagesOf = (markup) => markup.match(/<img [^>]*>/g) ?? [];

  it('is the emblem followed by the wordmark, and nothing else', () => {
    const images = imagesOf(logo());

    expect(images).toHaveLength(2);
    expect(images.join('')).toBe(logo());
    expect(images[0]).toContain('class="logo-mark" src="../assets/logo-mark.png"');
    expect(images[1]).toContain('class="logo-wordmark" src="../assets/logo-wordmark.png"');
  });

  it('gives both images their size in the markup, so nothing moves when they arrive', () => {
    const [mark, wordmark] = imagesOf(logo());

    expect(mark).toContain('width="40" height="40"');
    expect(wordmark).toContain('width="98" height="24"');
  });

  it('names the app once: the wordmark carries the alt text, the emblem is decoration', () => {
    const [mark, wordmark] = imagesOf(logo());

    expect(mark).toContain('alt=""');
    expect(wordmark).toContain('alt="GearScape"');
  });

  it('escapes the addresses of the images', () => {
    const hostile = logo(HOSTILE, HOSTILE);

    expect(hostile).not.toContain('<img src=x');
    expect(hostile.split('src="&quot;&gt;&lt;img src=x onerror=alert(1)&gt;"')).toHaveLength(3);
  });
});

describe('othersOnline', () => {
  it('counts the accounts that are logged in besides the one shown', () => {
    expect(othersOnline(syncState({ activeId: 'a', online: ['a'] }))).toBe(0);
    expect(othersOnline(syncState({ activeId: 'a', online: ['b', 'a'] }))).toBe(1);
    expect(othersOnline(syncState({ activeId: 'a', online: ['b', 'a', 'c'] }))).toBe(2);
  });

  it('counts everybody who is logged in while a different account is shown by hand', () => {
    expect(othersOnline(syncState({ activeId: 'a', mode: 'manual', online: ['b', 'c'] }))).toBe(2);
  });

  it('counts an account once', () => {
    expect(othersOnline(syncState({ activeId: 'a', online: ['b', 'b'] }))).toBe(1);
  });

  it('is 0 without a sync state or without a list', () => {
    expect(othersOnline(null)).toBe(0);
    expect(othersOnline(undefined)).toBe(0);
    expect(othersOnline({ activeId: 'a' })).toBe(0);
    expect(othersOnline(syncState())).toBe(0);
  });
});

describe('accountChip', () => {
  it('shows the name, the combat level and that the account is followed automatically', () => {
    const chip = toString(accountChip({ rsn: 'Test Main', combatLevel: 103 }, syncState({ mode: 'auto' })));

    expect(chip).toContain('<span class="sp-avatar">T</span>');
    expect(chip).toContain('<span class="sp-name">Test Main</span>');
    expect(chip).toContain('<span class="sp-level">Combat 103</span>');
    expect(chip).toContain('<span class="sp-mode" title="Follows the account logged in to RuneLite">auto</span>');
    expect(chip).toContain('data-action="nav" data-view="settings"');
  });

  it('says how many other accounts are logged in to RuneLite', () => {
    const one = toString(accountChip({ rsn: 'Test Main', combatLevel: 103 }, syncState({ activeId: 'a', online: ['b', 'a'] })));

    // A line of its own after the combat level, inside the block that holds the name: the
    // sidebar is too narrow to fit it next to the level.
    expect(one).toContain(
      '<span class="sp-level">Combat 103</span><span class="sp-others" title="1 other account is logged in to RuneLite. Settings lists them.">+1 online</span></span>',
    );
    // The chip leads to Settings, which names them.
    expect(one).toContain('data-action="nav" data-view="settings"');

    const two = toString(accountChip({ rsn: 'Test Main', combatLevel: null }, syncState({ activeId: 'a', online: ['b', 'a', 'c'] })));
    expect(two).toContain(
      '<span class="sp-level">Combat unknown</span><span class="sp-others" title="2 other accounts are logged in to RuneLite. Settings lists them.">+2 online</span></span>',
    );
  });

  it('says nothing about others while the account shown is the only one logged in, or nobody is', () => {
    for (const sync of [syncState({ activeId: 'a', online: ['a'] }), syncState({ activeId: 'a', online: [] }), null]) {
      const chip = toString(accountChip({ rsn: 'Test Main', combatLevel: 103 }, sync));

      expect(chip).toContain('<span class="sp-level">Combat 103</span>');
      expect(chip).not.toContain('sp-others');
      expect(chip).not.toContain('online');
    }
  });

  it('shows that the account was chosen by hand', () => {
    const chip = toString(accountChip({ rsn: 'Iron Tester', combatLevel: 61 }, syncState({ mode: 'manual' })));

    expect(chip).toContain('<span class="sp-mode sp-mode-manual" title="Chosen by hand in Settings">manual</span>');
  });

  it.each([[null], [undefined], [Number.NaN], ['103']])(
    'says the combat level is unknown for %j instead of showing a number',
    (combatLevel) => {
      const chip = toString(accountChip({ rsn: 'Test Main', combatLevel }, syncState()));

      expect(chip).toContain('<span class="sp-level">Combat unknown</span>');
      expect(chip).not.toMatch(/Combat \d/);
    },
  );

  it('points at the Account view while there is no account', () => {
    const chip = toString(accountChip(null, syncState()));

    expect(chip).toContain('<span class="sp-avatar">?</span>');
    expect(chip).toContain('<span class="sp-name">No account</span>');
    expect(chip).toContain('data-action="nav" data-view="account"');
    expect(chip).not.toContain('sp-mode');
    expect(chip).not.toContain('sp-others');
  });

  it('works before the first sync state has arrived', () => {
    const chip = toString(accountChip({ rsn: 'Test Main', combatLevel: 103 }, null));

    expect(chip).toContain('>auto</span>');
  });

  it('escapes the name', () => {
    const chip = toString(accountChip({ rsn: '<img src=x onerror=alert(1)>', combatLevel: 3 }, syncState()));

    expect(chip).not.toContain('<img');
    expect(chip).toContain('<span class="sp-avatar">&lt;</span>');
    expect(chip).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('copes with an account without a name', () => {
    const chip = toString(accountChip({ rsn: '', combatLevel: null }, syncState()));

    expect(chip).toContain('<span class="sp-avatar">?</span>');
    expect(chip).toContain('<span class="sp-name">Unnamed account</span>');
  });
});

describe('loadingState', () => {
  it('names the view that is loading', () => {
    expect(toString(loadingState('Bank'))).toContain('Loading Bank\u2026');
  });

  it('shows blocks in the place of a view and says what is loading to a screen reader only', () => {
    const state = toString(loadingState('Bank'));

    expect(state).toMatch(/^<div class="loading-state" role="status" aria-busy="true" aria-label="Loading Bank\u2026">/);
    expect(state.match(/<div class="skeleton skeleton-[a-z-]+"><\/div>/g)).toHaveLength(4);
    // Nothing to read in it: the words are the label.
    expect(state.replace(/<[^>]*>/g, '')).toBe('');
  });

  it('escapes the title', () => {
    expect(toString(loadingState(HOSTILE))).not.toContain('<img');
  });
});

describe('errorState', () => {
  it('names the view, shows the message and offers to try again', () => {
    const state = toString(errorState('Bank', new Error('the bank could not be read')));

    expect(state).toContain('<div class="empty-title">Bank could not be shown</div>');
    expect(state).toContain('<div class="empty-desc">the bank could not be read</div>');
    expect(state).toContain('<button type="button" class="btn" data-action="reload">Try again</button>');
  });

  it('escapes the message of the error', () => {
    const state = toString(errorState('Bank', new Error(HOSTILE)));

    expect(state).not.toContain('<img');
    expect(state).toContain('&quot;&gt;&lt;img src=x onerror=alert(1)&gt;');
  });

  it.each([
    ['a plain string', 'a plain string'],
    [{ code: 'EBUSY' }, '[object Object]'],
    [undefined, 'Unknown error'],
    [null, 'Unknown error'],
    [new Error(''), 'Unknown error'],
  ])('shows %j as "%s"', (error, text) => {
    expect(toString(errorState('Bank', error))).toContain(`<div class="empty-desc">${text}</div>`);
  });
});
