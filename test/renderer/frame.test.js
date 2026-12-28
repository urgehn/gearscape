import { describe, expect, it } from 'vitest';
import {
  accountChip,
  accountMenuPanel,
  afterAccountEvent,
  afterUpdateStatus,
  askForUpdate,
  bannerAfter,
  errorState,
  findHandler,
  focusSelector,
  loadingState,
  NAV_GROUPS,
  navFoot,
  navIcon,
  noticeBanner,
  navList,
  othersOnline,
  pageTitle,
  reloadsOn,
  sidebarLogo,
  syncStatus,
  syncStatusControl,
  taskBanner,
  updateBanner,
  viewById,
} from '../../src/renderer/frame.js';
import pkg from '../../package.json';
import { versionLine } from '../../src/renderer/components/appVersion.js';
import { escapeHtml, toString } from '../../src/renderer/html.js';
import { VIEWS as APP_VIEWS } from '../../src/renderer/views/index.js';
import { reason, reasonSentence } from '../../src/shared/setup/reasons.js';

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

// Between the event and the new page the old one must not stand there: its figures are of somebody else, or of another market.
describe('afterAccountEvent', () => {
  const bank = { accountId: 'a1', viewId: 'bank' };

  it.each([
    ['another account is active', 'account-changed', { activeId: 'a2' }, 'open'],
    ['none is active any more', 'account-changed', { activeId: null }, 'open'],
    ['the same account has new data', 'account-changed', { activeId: 'a1' }, 'reload'],
    ['the account turns out to play in another market', 'market-changed', { accountId: 'a1', isNewMarket: true }, 'open'],
    ['only the question about its market changed', 'market-changed', { accountId: 'a1', isNewMarket: false }, 'reload'],
    ['the market of another account changed', 'market-changed', { accountId: 'a2', isNewMarket: true }, 'nothing'],
    ['something else happened', 'portfolio-checked', { activeId: 'a2', accountId: 'a1', isNewMarket: true }, 'nothing'],
  ])('%s', (_when, event, payload, does) => {
    expect(afterAccountEvent(bank, event, payload)).toBe(does);
  });

  // The player said something of the market on this very page, which loads itself again once that is written down. Taken away, it
  // would lose the place of the reader for every record they put right.
  it('leaves the page where it stands while the player changes something on it', () => {
    const changing = { ...bank, isChanging: true };
    expect(afterAccountEvent(changing, 'market-changed', { accountId: 'a1', isNewMarket: true })).toBe('reload');
    expect(afterAccountEvent(changing, 'market-changed', { accountId: 'a2', isNewMarket: true })).toBe('nothing');
    // The figures of somebody else go all the same.
    expect(afterAccountEvent(changing, 'account-changed', { activeId: 'a2' })).toBe('open');
  });

  it('opens the page for the first account there is', () => {
    expect(afterAccountEvent({ accountId: null, viewId: 'bank' }, 'account-changed', { activeId: 'a1' })).toBe('open');
    expect(afterAccountEvent({ accountId: null, viewId: 'bank' }, 'account-changed', { activeId: null })).toBe('reload');
  });

  it('opens it as well where an event says no account', () => {
    expect(afterAccountEvent(bank, 'account-changed', undefined)).toBe('open');
    expect(afterAccountEvent(bank, 'market-changed', undefined)).toBe('nothing');
  });

  // They show no figure of an account. In Settings the accounts are hidden and shown, and the place of the reader would be lost.
  it.each(['settings', 'help'])('leaves %s where it stands', (viewId) => {
    expect(afterAccountEvent({ accountId: 'a1', viewId }, 'account-changed', { activeId: 'a2' })).toBe('reload');
    expect(afterAccountEvent({ accountId: 'a1', viewId }, 'market-changed', { accountId: 'a1', isNewMarket: true })).toBe('reload');
    expect(afterAccountEvent({ accountId: 'a1', viewId }, 'market-changed', { accountId: 'a2', isNewMarket: true })).toBe('nothing');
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

describe('syncStatusControl', () => {
  // The status opens the Sources panel: it says so under the pointer, to a screen reader, and with
  // a chevron, not only once the pointer finds it.
  it('shows the words with a chevron, and names what it opens', () => {
    const control = syncStatusControl({ text: 'Synced 1 min ago', tone: 'ok' });

    expect(toString(control.markup)).toBe('<span class="sync-text">Synced 1 min ago</span><span class="sync-chevron" aria-hidden="true"></span>');
    expect(control.label).toBe('Synced 1 min ago, show sources');
    expect(control.title).toBe('Where each section came from');
  });

  it('escapes the words', () => {
    expect(toString(syncStatusControl({ text: '<b>x</b>', tone: 'warn' }).markup)).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});

describe('syncStatus', () => {
  const DAY = 24 * 60 * MINUTE;
  // A sync that ran a moment ago: the newest provider run is 3 minutes old.
  const syncedNow = () => syncState({
    providers: {
      hiscores: { at: NOW - 12 * MINUTE, error: null },
      runelite: { at: NOW - 3 * MINUTE, error: null },
      exporter: { at: NOW - 3 * MINUTE, error: null },
    },
  });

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

  it('turns amber and names the section when the data is older than a day, though the app read it just now', () => {
    const account = { sections: { bank: { source: 'exporter', at: NOW - 7 * DAY } } };
    expect(syncStatus(syncedNow(), NOW, false, account)).toEqual({ text: 'Synced 3 min ago · Bank 7 d ago', tone: 'stale' });
  });

  it('names the oldest critical section when several are old', () => {
    const account = { sections: {
      bank: { source: 'exporter', at: NOW - 3 * DAY },
      equipment: { source: 'exporter', at: NOW - 9 * DAY },
      inventory: { source: 'exporter', at: NOW - 2 * DAY },
    } };
    expect(syncStatus(syncedNow(), NOW, false, account).text).toContain('Worn gear 9 d ago');
  });

  it('stays green when the critical sections are fresh', () => {
    const account = { sections: { bank: { source: 'exporter', at: NOW - 2 * MINUTE }, equipment: { source: 'exporter', at: NOW - 2 * MINUTE } } };
    expect(syncStatus(syncedNow(), NOW, false, account)).toEqual({ text: 'Synced 3 min ago', tone: 'ok' });
  });

  it('ignores a stale non-critical section, which only the Sources panel shows', () => {
    const account = { sections: { rlPersonalBest: { source: 'runelite', at: NOW - 44 * DAY }, bank: { source: 'exporter', at: NOW - 2 * MINUTE } } };
    expect(syncStatus(syncedNow(), NOW, false, account).tone).toBe('ok');
  });

  it('stays green when no account is passed', () => {
    expect(syncStatus(syncedNow(), NOW).tone).toBe('ok');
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
  const entry = (id, title, active = false) =>
    `<li><button type="button" class="nav-link${active ? ' active' : ''}" id="nav-${id}" data-action="nav" data-view="${id}"${active ? ' aria-current="page"' : ''}>${toString(navIcon(id))}<span class="nav-text">${title}</span></button></li>`;
  const label = (text) => `<li class="nav-group" role="presentation"><span class="nav-group-label">${text}</span></li>`;

  it('has one button per view, with its icon, under the label of its group; Settings stands at the foot', () => {
    const nav = toString(navList(VIEWS, 'bank'));
    // Its words name it; in the rail of a narrow window they show beside it under the pointer and
    // the keyboard focus (app.css), so no title attribute says them a second time.
    expect(nav).not.toContain('title=');

    expect(nav).toBe(`${label('You')}${entry('account', 'Account')}${entry('bank', 'Bank', true)}`);
    expect(toString(navFoot(VIEWS, 'bank'))).toBe(
      `<button type="button" class="nav-link nav-foot-link" id="nav-settings" data-action="nav" data-view="settings">${toString(navIcon('settings'))}<span class="nav-text">Settings</span></button>${toString(versionLine(null))}`,
    );
    const installed = { version: pkg.version, builtAt: 1, since: NOW, previous: null };
    expect(toString(navFoot(VIEWS, 'bank', installed))).toContain(toString(versionLine(installed)));
    expect(toString(navFoot(VIEWS, 'settings'))).toContain('class="nav-link nav-foot-link active" id="nav-settings" data-action="nav" data-view="settings" aria-current="page"');
  });

  it('groups the views of the app: the Dashboard on top, then You, Combat and Progress, and leaves out what the app does not have', () => {
    const all = ['dashboard', 'account', 'bank', 'bosses', 'slayer', 'settings'].map((id) => view(id));
    const nav = toString(navList(all, 'dashboard'));
    const items = [...nav.matchAll(/<li( class="nav-group")?[^>]*>(?:<span class="nav-group-label">([^<]*)<\/span>|<button[^>]*data-view="([^"]*)")/g)].map((match) => match[2] ?? match[3]);

    expect(items).toEqual(['dashboard', 'You', 'account', 'bank', 'Combat', 'bosses', 'slayer']);
    // The room for the views to come is kept, and a group without a view has no label.
    expect(NAV_GROUPS.map((group) => [group.label, group.views])).toEqual([
      [null, ['dashboard']],
      ['You', ['account', 'bank']],
      ['Combat', ['bosses', 'slayer', 'upgrades', 'playstyle', 'ge-trading']],
      ['Progress', ['next', 'quests', 'skilling']],
    ]);
    expect(nav).not.toContain('Progress');
    // A view no group names is not lost: it stands at the end.
    expect(toString(navList([...all, view('extra')], null)).endsWith(entry('extra', 'Extra'))).toBe(true);
  });

  it('frame: the groups of D22, in that order: Upgrades, Playstyle and GE Trading under Combat; Next steps, Quests & Diaries and Skilling under Progress; fourteen items', () => {
    // The app's views: Quests & Diaries among them since task 11, Upgrades since its task 7.
    const all = APP_VIEWS;
    expect(all.map((entry) => entry.id)).toContain('upgrades');
    const nav = toString(navList(all, 'next'));
    const items = [...nav.matchAll(/<li( class="nav-group")?[^>]*>(?:<span class="nav-group-label">([^<]*)<\/span>|<button[^>]*data-view="([^"]*)")/g)].map((match) => match[2] ?? match[3]);

    expect(items).toEqual(['dashboard', 'You', 'account', 'bank', 'Combat', 'bosses', 'slayer', 'upgrades', 'playstyle', 'ge-trading', 'Progress', 'next', 'quests', 'skilling']);
    expect(items).toHaveLength(14);
    // Next steps is the twelfth item, with its signpost, and the one on screen.
    expect(nav).toContain(`<li><button type="button" class="nav-link active" id="nav-next" data-action="nav" data-view="next" aria-current="page">${toString(navIcon('next'))}<span class="nav-text">Next steps</span></button></li>`);
    // Upgrades, with its rising arrow, after Slayer.
    expect(nav).toContain(`<li><button type="button" class="nav-link" id="nav-upgrades" data-action="nav" data-view="upgrades">${toString(navIcon('upgrades'))}<span class="nav-text">Upgrades</span></button></li>`);
    // Settings stays at the foot.
    expect(nav).not.toContain('data-view="settings"');
  });

  it('draws every icon in the page itself, as lines in the colour of the text, and asks for nothing', () => {
    for (const id of ['dashboard', 'account', 'bank', 'bosses', 'slayer', 'playstyle', 'ge-trading', 'next', 'settings', 'upgrades', 'quests', 'skilling', 'help', 'unknown']) {
      const icon = toString(navIcon(id));
      expect(icon, id).toMatch(/^<svg class="nav-icon" viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" [^>]*aria-hidden="true" focusable="false">/);
      expect(icon, id).not.toMatch(/href|src=|url\(|<script|<image/i);
    }
    // Each view of the app has an icon of its own.
    const icons = ['dashboard', 'account', 'bank', 'bosses', 'slayer', 'upgrades', 'playstyle', 'ge-trading', 'next', 'settings', 'quests', 'skilling', 'help'].map((id) => toString(navIcon(id)));
    expect(new Set(icons).size).toBe(13);
    expect(icons).not.toContain(toString(navIcon('unknown')));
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

describe('pageTitle', () => {
  it('is the title of the view, and the part of it that is open behind the way back', () => {
    const bosses = view('bosses');

    expect(toString(pageTitle(bosses))).toBe('<span class="crumb-here">Bosses</span>');
    expect(toString(pageTitle(null))).toBe('<span class="crumb-here">GearScape</span>');
    expect(toString(pageTitle(bosses, { label: 'Vorkath', back: 'close-boss' }))).toBe(
      '<button type="button" class="crumb-back" data-action="close-boss" aria-label="Back to Bosses">Bosses</button>' +
        '<span class="crumb-sep" aria-hidden="true">›</span><span class="crumb-here">Vorkath</span>',
    );
    // A crumb without a label or a way back is no crumb.
    for (const crumb of [{ label: '', back: 'close-boss' }, { label: 'Vorkath' }, 'Vorkath', null]) {
      expect(toString(pageTitle(bosses, crumb))).toBe('<span class="crumb-here">Bosses</span>');
    }
  });

  it('escapes the name of what is open', () => {
    const markup = toString(pageTitle(view('bosses'), { label: HOSTILE, back: 'close-boss' }));

    expect(markup).toContain(`<span class="crumb-here">${escapeHtml(HOSTILE)}</span>`);
    expect(markup).not.toContain('<img');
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
  // The chip opens a dialog over the view; its id is how the focus finds it again (CHIP_ID).
  const MENU = 'data-action="account-menu" id="account-chip-button" aria-haspopup="dialog" aria-expanded="false" aria-controls="account-menu"';

  it('shows the name, the combat level and the total level, and opens the account menu', () => {
    const chip = toString(accountChip({ rsn: 'Test Main', combatLevel: 103, totalLevel: 1591 }, syncState({ mode: 'auto' })));

    // The letter is decoration: the chip is named by its words, also where they are out of sight.
    expect(chip).toContain('<span class="sp-avatar" aria-hidden="true">T</span>');
    expect(chip).toContain('<span class="sp-name">Test Main</span>');
    expect(chip).toContain('<span class="sp-level">Combat 103 \u00b7 Total 1,591</span>');
    expect(chip).toContain(`<button type="button" class="sidebar-profile" ${MENU}`);
    // How the account is chosen is the menu's to say: no pill in the chip.
    expect(chip).not.toContain('sp-mode');
    expect(toString(accountChip({ rsn: 'Test Main', combatLevel: 103 }, null, true))).toContain('aria-expanded="true"');
  });

  it('says how many other accounts are logged in to RuneLite', () => {
    const one = toString(accountChip({ rsn: 'Test Main', combatLevel: 103 }, syncState({ activeId: 'a', online: ['b', 'a'] })));

    // A line of its own after the levels, inside the block that holds the name: the sidebar is
    // too narrow to fit it next to them.
    expect(one).toContain(
      '<span class="sp-level">Combat 103</span><span class="sp-others" title="1 other account is logged in to RuneLite. The account menu names them.">+1 online</span></span>',
    );
    expect(one).toContain(MENU);

    const two = toString(accountChip({ rsn: 'Test Main', combatLevel: null }, syncState({ activeId: 'a', online: ['b', 'a', 'c'] })));
    expect(two).toContain(
      '<span class="sp-level">Combat unknown</span><span class="sp-others" title="2 other accounts are logged in to RuneLite. The account menu names them.">+2 online</span></span>',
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

  it.each([[null], [undefined], [Number.NaN], ['103']])(
    'says the combat level is unknown for %j instead of showing a number, and leaves a total that is not known out',
    (combatLevel) => {
      const chip = toString(accountChip({ rsn: 'Test Main', combatLevel, totalLevel: combatLevel }, syncState()));

      expect(chip).toContain('<span class="sp-level">Combat unknown</span>');
      expect(chip).not.toMatch(/Combat \d|Total/);
    },
  );

  it('opens the account menu while there is no account, too', () => {
    const chip = toString(accountChip(null, syncState()));

    expect(chip).toContain('<span class="sp-avatar" aria-hidden="true">?</span>');
    expect(chip).toContain('<span class="sp-name">No account</span>');
    expect(chip).toContain(MENU);
    expect(chip).not.toContain('sp-others');
  });

  it('escapes the name', () => {
    const chip = toString(accountChip({ rsn: '<img src=x onerror=alert(1)>', combatLevel: 3 }, syncState()));

    expect(chip).not.toContain('<img');
    expect(chip).toContain('<span class="sp-avatar" aria-hidden="true">&lt;</span>');
    expect(chip).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('copes with an account without a name', () => {
    const chip = toString(accountChip({ rsn: '', combatLevel: null }, syncState()));

    expect(chip).toContain('<span class="sp-avatar" aria-hidden="true">?</span>');
    expect(chip).toContain('<span class="sp-name">Unnamed account</span>');
  });
});

describe('accountMenuPanel', () => {
  const data = { settings: { selectedAccountId: null, defaultAccountId: null }, sync: syncState({ activeId: 'a', online: ['a'], reason: 'exporter' }), accounts: [{ id: 'a', rsn: 'Test Main' }] };

  it('is nothing while the menu is closed, a panel while it loads, and the menu with the way to add an account', () => {
    expect(toString(accountMenuPanel(null))).toBe('');
    expect(toString(accountMenuPanel({ data: null, failed: false }))).toBe('<div class="account-menu-panel" role="dialog" aria-label="Account" aria-busy="true"></div>');
    const open = toString(accountMenuPanel({ data, failed: false }));
    expect(open).toMatch(/^<div class="account-menu-panel" role="dialog" aria-label="Account"><div class="account-menu" role="group" aria-label="Account shown">/);
    expect(open).toContain(
      '<button type="button" class="btn btn-sm account-menu-add" id="menu-add" data-action="account-add">Add an account by name</button>' +
        '<button type="button" class="link account-menu-manage" id="menu-manage" data-action="account-manage">Manage accounts</button></div></div>',
    );
    expect(open).toContain('Following RuneLite: <strong>Test Main</strong>');
    // Its controls have ids of their own, which those of the menu in the Account view are not.
    expect(open).toContain('id="menu-follow" data-action="account-follow"');
    expect(open).not.toContain('id="account-');
  });

  // "Remove from GearScape" asks first, in the menu itself (components/accountMenu.js).
  it('asks in the menu whether to remove an account while the question is open', () => {
    const asking = toString(accountMenuPanel({ data, failed: false, removing: 'a' }));

    expect(asking).toContain('<div class="account-confirm-text" id="menu-confirm-text">Remove <strong>Test Main</strong>? It stays hidden until you show it again in Settings. What you entered in Bank and My Trades, the days you used your gear and the Grand Exchange offers GearScape saw stay on this computer and come back with it. Everything else you entered for it, such as owned items and setup choices, is deleted.</div>');
    expect(asking).toContain('id="menu-confirm-cancel" data-action="account-remove-cancel" data-id="a"');
    expect(asking).not.toContain('id="menu-use-a"');
    expect(toString(accountMenuPanel({ data, failed: false, removing: null }))).toContain('id="menu-remove-a" data-action="account-remove-ask" data-id="a"');
  });

  it('says so when the accounts could not be loaded, and still offers to add one', () => {
    const failed = toString(accountMenuPanel({ data: null, failed: true }));

    expect(failed).toContain('The accounts could not be loaded.');
    expect(failed).toContain('data-action="account-add"');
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

// === The banner of a Slayer task change (amendment 11.8, 16.8; plan D24) ===

// The payload of 'slayer-task-changed' as the watcher sends it (plan 5.8), for the account 'a1'.
// A new task from the exporter: it asks for the view only where `open` says so.
const newTask = (overrides = {}) => ({
  accountId: 'a1',
  kind: 'new',
  task: { name: 'Blue dragons', amount: 87 },
  previous: null,
  canLag: false,
  open: false,
  reasons: [reason('SLAYER_TASK_CHANGED', { task: 'Blue dragons', amount: 87 })],
  ...overrides,
});
// The same task read from RuneLite's settings: it can be late, and never asks for the view.
const laggingTask = () => newTask({
  canLag: true,
  reasons: [reason('SLAYER_TASK_CHANGED', { task: 'Blue dragons', amount: 87 }), reason('SLAYER_LAG')],
});
const finishedTask = (overrides = {}) => ({
  accountId: 'a1',
  kind: 'done',
  task: null,
  previous: { name: 'Blue dragons' },
  canLag: false,
  open: false,
  reasons: [reason('SLAYER_TASK_DONE', { task: 'Blue dragons' })],
  ...overrides,
});

const OPEN_SETUP = '<button type="button" class="btn btn-sm btn-primary" data-action="open-slayer">Open setup</button>';
const DISMISS = '<button type="button" class="btn btn-sm" data-action="dismiss-banner">Dismiss</button>';
const sentenceOf = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
// The sentences of a banner, in the order they stand in.
const sentencesIn = (markup) => [...markup.matchAll(/<span class="reason-text">([^<]*)<\/span>/g)].map((match) => match[1]);

describe('bannerAfter', () => {
  const onDashboard = (banner = null) => ({ banner, viewId: 'dashboard', accountId: 'a1' });

  it('bannerAfter: a payload for another account changes nothing', () => {
    const shown = newTask();

    // Not even a payload that asks for the view: it is of an account that is not on screen.
    for (const payload of [newTask({ accountId: 'a2' }), newTask({ accountId: 'a2', open: true }), finishedTask({ accountId: 'a2' })]) {
      const after = bannerAfter(payload, onDashboard(shown));
      expect(after).toEqual({ banner: shown, open: false });
      expect(after.banner).toBe(shown);
      expect(bannerAfter(payload, onDashboard())).toEqual({ banner: null, open: false });
    }
    // While no account is on screen, a payload is of another account.
    expect(bannerAfter(newTask({ open: true }), { banner: null, viewId: 'dashboard', accountId: null })).toEqual({ banner: null, open: false });
    // What is no payload changes nothing either.
    for (const payload of [null, undefined, 'new', [], newTask({ accountId: null })]) {
      expect(bannerAfter(payload, onDashboard(shown))).toEqual({ banner: shown, open: false });
    }
  });

  it('bannerAfter: open asks for the Slayer view and leaves no banner', () => {
    const opening = newTask({ open: true });

    expect(bannerAfter(opening, onDashboard())).toEqual({ banner: null, open: true });
    // A banner that was there goes with it: the view shows the new task itself.
    expect(bannerAfter(opening, onDashboard(finishedTask()))).toEqual({ banner: null, open: true });
    // On the Slayer view itself the view is asked for as well: it is loaded again there.
    expect(bannerAfter(opening, { banner: null, viewId: 'slayer', accountId: 'a1' })).toEqual({ banner: null, open: true });
    // Only the literal true asks.
    expect(bannerAfter(newTask({ open: 'yes' }), onDashboard()).open).toBe(false);
  });

  it('bannerAfter: on the Slayer view no banner is kept', () => {
    const onSlayer = (banner = null) => ({ banner, viewId: 'slayer', accountId: 'a1' });

    expect(bannerAfter(newTask(), onSlayer())).toEqual({ banner: null, open: false });
    expect(bannerAfter(laggingTask(), onSlayer())).toEqual({ banner: null, open: false });
    expect(bannerAfter(finishedTask(), onSlayer(newTask()))).toEqual({ banner: null, open: false });
    // Elsewhere the payload is the banner, in every view.
    for (const viewId of ['dashboard', 'account', 'bank', 'bosses', 'settings', null]) {
      const payload = laggingTask();
      expect(bannerAfter(payload, { banner: null, viewId, accountId: 'a1' }).banner, String(viewId)).toBe(payload);
    }
  });

  it('bannerAfter: a finished task replaces the banner of a new one', () => {
    const started = newTask();
    const finished = finishedTask();

    expect(bannerAfter(finished, onDashboard(started))).toEqual({ banner: finished, open: false });
    // And a new task the banner of a finished one: the banner says the latest.
    const next = newTask({ task: { name: 'Trolls', amount: 120 }, reasons: [reason('SLAYER_TASK_CHANGED', { task: 'Trolls', amount: 120 })] });
    expect(bannerAfter(next, onDashboard(finished))).toEqual({ banner: next, open: false });
  });
});

describe('taskBanner', () => {
  it('taskBanner: a new task shows its sentence, "Open setup" and "Dismiss"', () => {
    const markup = toString(taskBanner(newTask(), NOW));

    expect(markup).toMatch(/^<div class="note-box task-banner" role="status">/);
    expect(sentencesIn(markup)).toEqual(['New Slayer task: 87 Blue dragons.']);
    expect(markup).toContain('<span class="reason-tag">Your account</span>');
    // The way to the setup first, then the way to make the banner go.
    expect(markup).toContain(`<div class="task-banner-actions">${OPEN_SETUP}${DISMISS}</div>`);
    // A task whose amount is not known is said without one.
    const unknownAmount = newTask({ task: { name: 'Blue dragons', amount: null }, reasons: [reason('SLAYER_TASK_CHANGED', { task: 'Blue dragons', amount: null })] });
    expect(sentencesIn(toString(taskBanner(unknownAmount, NOW)))).toEqual(['New Slayer task: Blue dragons.']);
  });

  it('taskBanner: a task from the RuneLite config shows the sentence about the delay as well', () => {
    const markup = toString(taskBanner(laggingTask(), NOW));

    expect(sentencesIn(markup)).toEqual(['New Slayer task: 87 Blue dragons.', sentenceOf(reason('SLAYER_LAG'))]);
    expect(markup).toContain(`${OPEN_SETUP}${DISMISS}`);
  });

  it('taskBanner: a finished task shows its sentence and no "Open setup"', () => {
    const markup = toString(taskBanner(finishedTask(), NOW));

    expect(sentencesIn(markup)).toEqual(['Slayer task finished: Blue dragons.']);
    expect(markup).not.toContain('open-slayer');
    expect(markup).toContain(`<div class="task-banner-actions">${DISMISS}</div>`);
  });

  it('taskBanner: nothing for no banner; a hostile task name is escaped', () => {
    for (const banner of [null, undefined, 'new', []]) expect(toString(taskBanner(banner, NOW))).toBe('');
    // A banner without a sentence has nothing to say: no lone "Dismiss".
    expect(toString(taskBanner(newTask({ reasons: [] }), NOW))).toBe('');
    expect(toString(taskBanner(newTask({ reasons: null }), NOW))).toBe('');

    const hostile = newTask({ task: { name: HOSTILE, amount: 87 }, reasons: [reason('SLAYER_TASK_CHANGED', { task: HOSTILE, amount: 87 })] });
    const markup = toString(taskBanner(hostile, NOW));
    expect(markup).not.toContain('<img');
    expect(markup).toContain(`New Slayer task: 87 ${escapeHtml(HOSTILE)}.`);
    expect(toString(taskBanner(finishedTask({ reasons: [reason('SLAYER_TASK_DONE', { task: HOSTILE })] }), NOW))).not.toContain('<img');
  });
});

describe('updateBanner', () => {
  const offer = { version: '2.4.0', url: 'https://github.com/urgehn/gearscape/releases' };
  const draw = (updateState, more = {}) => toString(updateBanner({ update: offer, updateState, ...more }));
  const actions = (markup) => [...markup.matchAll(/data-action="([^"]+)"/g)].map(([, name]) => name);

  it.each([
    // The download runs on its own, so there is nothing to do but to put the banner away.
    ['idle', {}, 'Update available: 2.4.0', ['dismiss-update']],
    ['update-available', {}, 'Update available: 2.4.0', ['dismiss-update']],
    ['downloading', { updatePercent: 42 }, 'Downloading update 2.4.0.', []],
    ['downloaded', {}, 'Update 2.4.0 is ready.', ['restart-update', 'dismiss-update']],
    ['downloaded', { updateFailedBefore: true }, "Update 2.4.0 couldn't be installed last time.", ['restart-update', 'open-external', 'dismiss-update']],
    ['error', { updateReason: 'download' }, "Couldn't download update 2.4.0. GearScape will try again by itself.", ['open-external', 'dismiss-update']],
    ['error', { updateReason: 'install' }, "Couldn't install update 2.4.0.", ['open-external', 'dismiss-update']],
  ])('an offer while %s %j', (state, more, words, buttons) => {
    const markup = draw(state, more);
    expect(markup).toContain(`<span class="update-banner-text">${words}</span>`);
    expect(actions(markup)).toEqual(buttons);
  });

  it('shows the percent while downloading, and leads to the releases page where a Download is offered', () => {
    expect(draw('downloading', { updatePercent: 42 })).toContain('42%');
    expect(draw('error', { updateReason: 'install' })).toContain('data-action="open-external" data-url="https://github.com/urgehn/gearscape/releases"');
  });

  it('escapes a hostile version and url rather than writing them raw', () => {
    const markup = draw('error', { updateReason: 'install', update: { version: '<b>x</b>', url: 'https://github.com/a?b="c"&d=<e>' } });
    expect(markup).not.toContain('<b>x</b>');
    expect(markup).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(markup).toContain('&amp;d=&lt;e&gt;');
  });

  it.each([['checking', 'Checking…'], ['installing', 'Installing…']])('%s is a subtle line, with or without an offer', (state, words) => {
    expect(draw(state)).toContain(words);
    expect(draw(state, { update: null })).toContain(words);
  });

  it.each([['idle'], ['up-to-date'], ['preparing'], ['error']])('is empty for %s without an offer', (state) => {
    expect(draw(state, { update: null, updateReason: 'check' })).toBe('');
  });

  it.each([[null], [undefined], [{}], [{ version: '2.4.0' }], [{ url: 'https://github.com/x' }], [{ version: 2, url: 'https://github.com/x' }]])(
    'is empty for %j, which is not an offer',
    (update) => {
      expect(draw('downloaded', { update })).toBe('');
    },
  );
});

// What the page shows of the updates while the statuses of updater.js come in, one after another.
describe('the page and the updater', () => {
  const url = 'https://github.com/urgehn/gearscape/releases';
  const UP_TO_DATE = "You're up to date.";
  const PREPARING = 'A new update is being prepared. Please check again shortly.';
  const UNREACHABLE = "Couldn't check GitHub for updates right now. GearScape will try again by itself.";
  const failedCheck = { state: 'error', reason: 'check', url };
  const failedDownload = { state: 'error', reason: 'download', url };

  function page() {
    let shown = { notice: null, checkRequested: false, update: null, updateState: 'idle', updateReason: null, updatePercent: 0, updateFailedBefore: false };
    const set = (patch) => { shown = { ...shown, ...patch }; };
    return {
      // "Check for updates" was pressed.
      ask: () => set(askForUpdate(shown)),
      // updater.js says this. A new offer comes with an event of its own, as there.
      hears: (...statuses) => statuses.forEach((status) => {
        set(afterUpdateStatus(shown, status));
        if (status.state === 'update-available' && status.url === undefined) set({ update: { version: status.version, url } });
      }),
      set,
      notice: () => shown.notice?.text ?? null,
      tone: () => shown.notice?.tone ?? null,
      banner: () => toString(updateBanner(shown)).replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim(),
    };
  }

  it.each([
    [{ state: 'up-to-date' }, UP_TO_DATE, 'ok'],
    [{ state: 'preparing', version: '2.4.2' }, PREPARING, 'ok'],
    [failedCheck, UNREACHABLE, 'error'],
  ])('a check that was asked for is answered (%j), one of the background is not', (status, words, tone) => {
    const asked = page();
    asked.ask();
    expect(asked.banner()).toBe('Checking…');
    asked.hears({ state: 'checking' }, status);
    expect([asked.notice(), asked.tone(), asked.banner()]).toEqual([words, tone, '']);
    const quiet = page();
    quiet.hears(status);
    expect([quiet.notice(), quiet.banner()]).toEqual([null, '']);
  });

  it('a version that gets its files after the player asked: the message goes when the offer comes', () => {
    const app = page();
    app.ask();
    app.hears({ state: 'checking' }, { state: 'preparing', version: '2.4.2' }, { state: 'preparing', version: '2.4.2' });
    expect(app.notice()).toBe(PREPARING);
    app.hears({ state: 'update-available', version: '2.4.2' });
    expect([app.notice(), app.banner()]).toEqual([null, 'Update available: 2.4.2 Dismiss']);
    app.hears({ state: 'downloading', percent: 7 });
    expect(app.banner()).toBe('Downloading update 2.4.2. 7%');
    app.hears({ state: 'downloaded', version: '2.4.2' });
    expect(app.banner()).toBe('Update 2.4.2 is ready. Restart to update Dismiss');
  });

  it.each([
    [failedCheck, { state: 'up-to-date' }, UP_TO_DATE, 'ok'],
    [failedCheck, { state: 'preparing', version: '2.4.2' }, PREPARING, 'ok'],
    [{ state: 'preparing', version: '2.4.2' }, { state: 'up-to-date' }, UP_TO_DATE, 'ok'],
  ])('an answer on screen follows what GearScape finds out by itself (%j, then %j)', (first, then, words, tone) => {
    const app = page();
    app.ask();
    app.hears({ state: 'checking' }, first, then);
    expect([app.notice(), app.tone(), app.banner()]).toEqual([words, tone, '']);
    // Once it has been put away, it stays away.
    app.set({ notice: null });
    app.hears(first);
    expect(app.notice()).toBeNull();
  });

  it.each([[{ state: 'preparing', version: '2.4.2' }, PREPARING], [{ state: 'up-to-date' }, UP_TO_DATE]])('an answer on screen outlives a check of its own that fails (%j)', (first, words) => {
    const app = page();
    app.ask();
    app.hears({ state: 'checking' }, first, failedCheck);
    expect([app.notice(), app.tone()]).toEqual([words, 'ok']);
  });

  // GitHub was reached, and what was being prepared never became an update.
  it.each([[{ state: 'preparing', version: '2.4.2' }], [{ state: 'up-to-date' }]])('an answer on screen goes when GearScape finds that it does not hold (%j)', (first) => {
    const app = page();
    app.ask();
    app.hears({ state: 'checking' }, first, { ...failedCheck, unfit: true });
    expect([app.notice(), app.tone()]).toEqual([UNREACHABLE, 'error']);
    const quiet = page();
    quiet.hears({ ...failedCheck, unfit: true });
    expect(quiet.notice()).toBeNull();
  });

  // The button is pressed in the moment a check of GearScape's own ends.
  it('an answer that crosses the question is not the answer to it', () => {
    const app = page();
    app.ask();
    app.hears({ state: 'up-to-date' }, { state: 'checking' });
    expect([app.notice(), app.banner()]).toEqual([null, 'Checking…']);
    app.hears({ state: 'preparing', version: '2.4.2' });
    expect(app.notice()).toBe(PREPARING);
  });

  it('asking again takes the answer before away at once, and leaves other messages alone', () => {
    const app = page();
    app.ask();
    app.hears({ state: 'checking' }, { state: 'up-to-date' });
    app.ask();
    expect(app.notice()).toBeNull();
    app.set({ notice: { text: 'Something went wrong. Please try again.', tone: 'error' } });
    app.ask();
    app.hears({ state: 'checking' });
    expect(app.notice()).toBe('Something went wrong. Please try again.');
    const other = page();
    other.set({ notice: { text: 'Something went wrong. Please try again.', tone: 'error' } });
    other.hears({ state: 'up-to-date' });
    expect(other.notice()).toBe('Something went wrong. Please try again.');
  });

  it('a download that failed stays told while GitHub cannot be reached, until there is something else to say', () => {
    const failed = "Couldn't download update 2.4.2. GearScape will try again by itself. Download Dismiss";
    const app = page();
    app.hears({ state: 'update-available', version: '2.4.2' }, failedDownload, failedCheck, failedCheck);
    expect([app.notice(), app.banner()]).toEqual([null, failed]);
    app.hears({ state: 'update-available', version: '2.4.2' });
    expect(app.banner()).toBe('Update available: 2.4.2 Dismiss');
    app.hears(failedDownload);
    app.ask();
    app.hears({ state: 'checking' }, failedCheck);
    expect([app.notice(), app.banner()]).toEqual([UNREACHABLE, '']);
  });

  it.each([[{ state: 'up-to-date' }], [{ state: 'preparing', version: '2.4.3' }]])('an offer that is no longer there goes (%j)', (status) => {
    const app = page();
    app.hears({ state: 'update-available', version: '2.4.2' }, failedDownload, status);
    expect(app.banner()).toBe('');
  });

  it('an offer the player has dismissed stays away while it downloads, and comes back when they ask', () => {
    const app = page();
    app.hears({ state: 'update-available', version: '2.4.2' });
    app.set({ update: null, updateState: 'idle' });
    app.hears({ state: 'downloading', percent: 50 }, { state: 'downloaded', version: '2.4.2' });
    expect(app.banner()).toBe('');
    app.ask();
    app.hears({ state: 'downloaded', version: '2.4.2', url });
    expect([app.notice(), app.banner()]).toEqual([null, 'Update 2.4.2 is ready. Restart to update Dismiss']);
  });

  it('tells an installation that did not go through, now or the last time', () => {
    const app = page();
    app.hears({ state: 'update-available', version: '2.4.2' }, { state: 'downloaded', version: '2.4.2', failedBefore: true });
    expect(app.banner()).toBe("Update 2.4.2 couldn't be installed last time. Restart to update Download Dismiss");
    app.hears({ state: 'installing', version: '2.4.2' });
    expect(app.banner()).toBe('Installing…');
    app.hears({ state: 'error', reason: 'install', url });
    expect(app.banner()).toBe("Couldn't install update 2.4.2. Download Dismiss");
    app.hears({ state: 'update-available', version: '2.4.2' }, { state: 'downloaded', version: '2.4.2' });
    expect(app.banner()).toBe('Update 2.4.2 is ready. Restart to update Dismiss');
  });

  it.each([[null], [{}], [{ state: 3 }], ['checking']])('ignores %j, which is no status', (status) => {
    expect(afterUpdateStatus({ update: null, updateState: 'idle', notice: null }, status)).toEqual({});
  });
});

describe('noticeBanner', () => {
  it('is empty for no notice, or one with no text', () => {
    for (const notice of [null, undefined, {}, { text: '' }, { tone: 'error' }, 'oops', []]) {
      expect(toString(noticeBanner(notice))).toBe('');
    }
  });

  it('shows an error notice as an alert, with Dismiss', () => {
    const markup = toString(noticeBanner({ text: 'Something went wrong. Please try again.', tone: 'error' }));
    expect(markup).toContain('Something went wrong. Please try again.');
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('form-error');
    expect(markup).toContain('data-action="dismiss-notice"');
  });

  it('shows an ok notice as a quiet status, not an alert', () => {
    const markup = toString(noticeBanner({ text: "You're up to date.", tone: 'ok' }));
    // The apostrophe is escaped in the markup (the browser renders it back) — match the escaped form.
    expect(markup).toContain('up to date.');
    expect(markup).toContain('role="status"');
    expect(markup).toContain('status-ok');
    expect(markup).not.toContain('role="alert"');
  });

  it('escapes a hostile notice text rather than writing it raw', () => {
    const markup = toString(noticeBanner({ text: '<img src=x> & "co"', tone: 'error' }));
    expect(markup).not.toContain('<img');
    expect(markup).toContain('&lt;img src=x&gt; &amp;');
  });

  it('composes with the task banner the way renderFrame does — an array, never string +', () => {
    // renderFrame writes both builders into one slot. A SafeHtml has no toString, so `a + b` would
    // coerce each to "[object Object]"; the renderer passes an array, which render() joins. This
    // guards that composition, since renderFrame itself needs the DOM and is not unit-tested here.
    const markup = toString([noticeBanner({ text: 'Something went wrong. Please try again.', tone: 'error' }), taskBanner(newTask(), NOW)]);
    expect(markup).not.toContain('[object Object]');
    expect(markup).toContain('Something went wrong. Please try again.');
    expect(markup).toContain('task-banner');
    // The broken form — the regression this test exists to prevent.
    expect(String(noticeBanner({ text: 'x', tone: 'error' }) + taskBanner(newTask(), NOW))).toContain('[object Object]');
  });
});
