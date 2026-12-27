import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAllowedExternal } from '../../../src/main/ipc.js';
import { BOSS_ICON_FILES, useBossIcons } from '../../../src/renderer/components/bossIcon.js';
import { SMOKE_WAY_SELECTOR } from '../../../src/renderer/components/gettingThere.js';
import { setupPanel, wikiPageUrl } from '../../../src/renderer/components/setupPanel.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { sortRows } from '../../../src/renderer/views/bossSearch.js';
import bosses, { BOSS_SETUP_ID, filterRows, openBossPatch, panelState } from '../../../src/renderer/views/bosses.js';
import { formatNumber } from '../../../src/shared/format.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { noPricesOf } from './portfolioSamples.js';
import {
  DAY, HOSTILE, HOSTILE_ESCAPED, HOUR, NOW, bossList, count, fakeContext, seenIn, setupView, setupViewFor, travelSample, wildernessBossList, wildernessSetupViewFor,
} from './samples.js';

// The element that starts at `from` (an opening tag of a div or a section), to its closing tag.
function elementAt(markup, from) {
  const tag = markup.slice(from + 1, markup.indexOf(' ', from + 1));
  const pattern = new RegExp(`<${tag}\\b|</${tag}>`, 'g');
  pattern.lastIndex = from;
  let depth = 0;
  for (let match = pattern.exec(markup); match !== null; match = pattern.exec(markup)) {
    depth += match[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return markup.slice(from, match.index + match[0].length);
  }
  throw new Error(`no end for the element at ${from}`);
}

// The id of the sample account, which the sample list and the sample setups are built for.
const ACCOUNT = '-1234567890123456789';
const NO_GEAR_TABLE = 'The wiki has no gear table for this boss.';
const NO_SETUP_DATA = 'Setup data from the OSRS Wiki is not available yet.';
const TO_RECOMMENDED = 'Show the wiki&#39;s recommendation';
const DASH = formatNumber(null);

const render = (data, state = {}) => toString(bosses.render(data, { now: NOW, ...state }));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const attributes = (markup, name) => [...markup.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((match) => match[1]);

// The rows of the list, each from behind the start of its opening tag to its end: the ones of a
// boss that is ready or needs care, which stand on the surface of a card, and the others. What a
// row shows ends where the cards of its facts begin (bossRows.test.js reads those).
const shownPart = (part) => (part.includes('<div class="tip" ') ? part.slice(0, part.indexOf('<div class="tip" ')) : part);
const rowsIn = (markup) => markup.split('<section class="boss-card').slice(1).map((part) => shownPart(part.slice(0, part.indexOf('</section>'))));
const fullRows = (markup) => rowsIn(markup).filter((row) => row.startsWith(' boss-card-full'));
const shortRows = (markup) => rowsIn(markup).filter((row) => !row.startsWith(' boss-card-full'));
// The state of the view with what is behind the "more" control of these rows shown.
const moreOf = (...keys) => ({ more: Object.fromEntries(keys.map((key) => [key, true])) });
const nameIn = (row) => row.match(/<span class="boss-name">([^<]*)<\/span>/)[1];
const badgesIn = (row) => [...row.matchAll(/<span class="badge [a-z-]+">([^<]*)<\/span>/g)].map((match) => match[1]);
// The sentences of a piece of markup, in the order they stand in.
const sentencesIn = (markup) => [...markup.matchAll(/<span class="reason-text">([^<]*)<\/span>/g)].map((match) => match[1]);
const options = (markup, input) => {
  const select = markup.match(new RegExp(`<select[^>]*data-input="${input}"[^>]*>([\\s\\S]*?)</select>`))[1];
  return [...select.matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)].map((match) => [match[1], match[3], match[2] !== undefined]);
};

const MET = reason('REQ_MET', { text: 'Hitpoints 70' });
const SHORT = reason('STAT_SHORT', { skill: 'Slayer', have: 80, recommended: 87 });
const NOT_KNOWN = reason('REQ_UNKNOWN', { text: 'Dragon Slayer II' });
const MISSING = reason('REQ_MISSING', { text: 'Spade' });
// What the list says of an item that is in none of the synced containers.
const NOT_FOUND = reason('REQ_NOT_FOUND', { text: 'Spade' });
const NO_KILLS = reason('EXPERIENCE_NONE');

// What leads to each state, in the list the main process puts it in.
const BY_STATE = {
  ready: { stateReason: MET, positives: [MET] },
  caution: { stateReason: SHORT, positives: [MET], cautions: [SHORT] },
  unknown: { stateReason: NOT_KNOWN, unknowns: [NOT_KNOWN] },
  locked: { stateReason: MISSING, blockers: [MISSING] },
};

// One row of the list as the main process sends it. Nothing is known of the boss but its state.
function bossRow(key, state, overrides = {}) {
  const name = overrides.name ?? key;
  return {
    bossKey: key,
    state,
    tier: 'Hard',
    hard: [],
    soft: [],
    gear: null,
    supplies: [],
    experience: { kc: null, pb: null, ca: null, reason: NO_KILLS },
    guide: null,
    positives: [],
    blockers: [],
    cautions: [],
    unknowns: [],
    ...BY_STATE[state],
    key,
    name,
    wikiPage: name,
    strategyPage: `${name}/Strategies`,
    activityId: `boss:${key}`,
    hasSetup: false,
    ...overrides,
  };
}

const kills = (kc, pb = null) => ({ kc, pb, ca: null, reason: kc > 0 ? reason('EXPERIENCE', { kc, pb }) : NO_KILLS });

// One row of each state, in the order the main process sorts them.
const fourRows = () => [
  bossRow('ready-boss', 'ready', { name: 'Ready Boss' }),
  bossRow('caution-boss', 'caution', { name: 'Caution Boss' }),
  bossRow('unknown-boss', 'unknown', { name: 'Unknown Boss' }),
  bossRow('locked-boss', 'locked', { name: 'Locked Boss' }),
];

const listWith = (rows, overrides = {}) => bossList({ rows, ...overrides });

// The sample list with one of its rows replaced.
function listWithRow(key, change) {
  const list = bossList();
  return { ...list, rows: list.rows.map((row) => (row.key === key ? change(row) : row)) };
}

// What the main process answers for a boss the wiki has no gear table for.
const withoutSetup = (key, title, missing = []) => ({
  accountId: ACCOUNT,
  activity: { id: `boss:${key}`, kind: 'boss', title, pages: [] },
  mode: 'bank',
  variants: [],
  chosen: null,
  result: null,
  extras: [],
  unusable: [],
  missing,
});

// window.gearscape as far as the view uses it. setup.get answers with `setup`, or with what
// `setup` returns for the mode the settings hold at that moment. `stored`: settings the app
// holds besides its defaults. travel.get answers with `travel` (Getting there).
function fakeApi(list, setup = null, stored = {}, travel = null, focus = undefined) {
  const settings = { setupMode: 'bank', bossSort: 'name', ...stored };
  // The active account's per-account favourites (manual.playstyle.favourites). The playstyle setter
  // writes them and account.get reflects them, so two quick toggles each act on what the last saved.
  const favourites = [];
  const manualOf = () => ({ ...(focus === undefined ? {} : { focus }), playstyle: { favourites: [...favourites] } });
  return {
    bosses: { list: vi.fn(async () => list) },
    setup: {
      // A function answers by the mode, the settings and what was asked for: (mode, settings, activityId).
      get: vi.fn(async (activityId) => (typeof setup === 'function' ? setup(settings.setupMode, { ...settings }, activityId) : setup)),
      choose: vi.fn(async () => true),
    },
    travel: { get: vi.fn(async () => travel) },
    settings: {
      get: vi.fn(async () => ({ ...settings })),
      set: vi.fn(async (patch) => Object.assign(settings, patch)),
    },
    account: { get: vi.fn(async () => ({ account: { manual: manualOf() }, derived: {} })), setManual: vi.fn(async () => null), setUnlock: vi.fn(async () => ({})), setFocus: vi.fn(async () => null) },
    playstyle: { setFavourites: vi.fn(async (keys) => { favourites.length = 0; favourites.push(...(Array.isArray(keys) ? keys : [])); return [...favourites]; }) },
  };
}

describe('bosses view', () => {
  it('is the view the contract describes', () => {
    expect(bosses.id).toBe('bosses');
    expect(bosses.title).toBe('Bosses');
    expect(bosses.reloadOn).toEqual(['data-status', 'sync-status']);
    expect(bosses.load).toBeTypeOf('function');
    expect(bosses.render).toBeTypeOf('function');
    // What the search and the order added stands after what was there.
    expect(Object.keys(bosses.actions)).toEqual([
      'open-boss',
      'close-boss',
      'setup-mode',
      'setup-variant',
      'setup-toggle',
      'setup-unusable',
      'setup-inventory',
      'setup-on-task',
      'setup-risk',
      'setup-copy',
      'boss-sort',
      'boss-favorite',
      'set-focus',
      'boss-search-clear',
      'setup-details',
      'boss-state',
      'boss-fav-filter',
      'boss-more',
      'travel-place',
      'travel-have',
      'market-answer',
      'market-open',
    ]);
    expect(Object.keys(bosses.inputs)).toEqual(['boss-tier', 'boss-no-kills', 'boss-search']);
    expect(bosses.smoke).toBeTypeOf('function');
  });

  describe('load', () => {
    it('load asks for the list only while no boss is open', async () => {
      const list = bossList();
      const api = fakeApi(list);

      expect(await bosses.load(api, { accountId: ACCOUNT })).toEqual({ list, unlocked: false, setup: null, setupFailed: false, sort: 'name', favorites: [] });

      expect(api.bosses.list).toHaveBeenCalledExactlyOnceWith();
      expect(api.setup.get).not.toHaveBeenCalled();
    });

    it('load brings the order of the list from the settings of the app', async () => {
      const list = bossList();

      expect((await bosses.load(fakeApi(list, null, { bossSort: 'state' }), { accountId: ACCOUNT })).sort).toBe('state');
      expect((await bosses.load(fakeApi(list, null, { bossSort: 'tier' }), { accountId: ACCOUNT })).sort).toBe('tier');
      // With a boss open as well: the list it goes back to is in that order.
      expect((await bosses.load(fakeApi(list, setupView('bank'), { bossSort: 'tier' }), { accountId: ACCOUNT, open: 'vorkath' })).sort).toBe('tier');
      // And without an account: the settings are not those of an account.
      expect(await bosses.load(fakeApi(null, null, { bossSort: 'state' }), {})).toEqual({ list: null, unlocked: false, setup: null, setupFailed: false, sort: 'state', favorites: [] });

      // Settings an older build wrote have no such key, and a value that is no order is none.
      for (const stored of [{ bossSort: undefined }, { bossSort: 'kills' }, { bossSort: null }]) {
        expect((await bosses.load(fakeApi(list, null, stored), { accountId: ACCOUNT })).sort).toBe('name');
      }
      const api = fakeApi(list);
      api.settings.get.mockResolvedValue(null);
      expect((await bosses.load(api, { accountId: ACCOUNT })).sort).toBe('name');
      expect(api.settings.get).toHaveBeenCalledExactlyOnceWith();
    });

    it("load asks for the open boss's setup with the on-task switch of that boss", async () => {
      const list = bossList({ accountId: 'a1' });
      const setup = { ...setupView('bank'), accountId: 'a1' };
      const api = fakeApi(list, setup);

      const data = await bosses.load(api, { accountId: 'a1', open: 'vorkath', onTask: { vorkath: true } });

      expect(api.setup.get.mock.calls).toEqual([['boss:vorkath', null, { onTask: true }]]);
      expect(data.list).toBe(list);
      expect(data.setup).toBe(setup);
      expect(data.setupFailed).toBe(false);

      // The switch of another boss says nothing about this one.
      await bosses.load(api, { accountId: 'a1', open: 'vorkath', onTask: { zulrah: true } });
      await bosses.load(api, { accountId: 'a1', open: 'vorkath' });
      // A map is not a switch: only `true` under the boss's own key is.
      await bosses.load(api, { accountId: 'a1', open: 'vorkath', onTask: { vorkath: 'yes' } });
      await bosses.load(api, { accountId: 'a1', open: 'vorkath', onTask: true });

      expect(api.setup.get.mock.calls.slice(1)).toEqual([
        ['boss:vorkath', null, { onTask: false }],
        ['boss:vorkath', null, { onTask: false }],
        ['boss:vorkath', null, { onTask: false }],
        ['boss:vorkath', null, { onTask: false }],
      ]);
    });

    it('load never sends a remembered variant', async () => {
      const api = fakeApi(bossList({ accountId: 'a1' }), setupView('bank'));
      const states = [
        { accountId: 'a1', open: 'vorkath' },
        // A state that still carries the field of an older build.
        { accountId: 'a1', open: 'vorkath', variant: 'Vorkath/Strategies#g1' },
        { accountId: 'a1', open: 'vorkath', variant: { vorkath: 'Vorkath/Strategies#g1' }, onTask: { vorkath: true } },
        { accountId: 'a1', open: 'zulrah', variant: 'Zulrah/Strategies#g0', expanded: { weapon: true }, inventoryTab: 1 },
      ];

      for (const state of states) await bosses.load(api, state);

      expect(api.setup.get).toHaveBeenCalledTimes(4);
      expect(api.setup.get.mock.calls.map((call) => call[1])).toEqual([null, null, null, null]);
    });

    it('load asks for no setup when the open boss is not in the list', async () => {
      const api = fakeApi(bossList({ accountId: 'a1' }), setupView('bank'));

      const data = await bosses.load(api, { accountId: 'a1', open: 'no-such-boss' });

      expect(api.setup.get).not.toHaveBeenCalled();
      expect(data.setup).toBeNull();
    });

    // The boss stays open in the view state. A load that failed as a whole would fail again on
    // every try, and the list could not be reached until the app is closed.
    it('load keeps the list when the setup of the open boss cannot be built', async () => {
      const list = bossList({ accountId: 'a1' });
      const api = fakeApi(list);
      const failure = new Error('boss:vorkath: the setup could not be built');
      api.setup.get.mockRejectedValue(failure);
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      const state = { accountId: 'a1', open: 'vorkath' };

      try {
        expect(await bosses.load(api, state)).toEqual({ list, unlocked: false, setup: null, setupFailed: true, travel: null, travelFailed: false, sort: 'name', favorites: [] });

        // Said in the log, where a smoke run finds it.
        expect(logged.mock.calls).toEqual([['The setup of the boss "vorkath" could not be loaded:', failure]]);
        // The boss is still the one that is open.
        expect(state).toEqual({ accountId: 'a1', open: 'vorkath' });
      } finally {
        logged.mockRestore();
      }
    });

    it('load fails as a whole when the list cannot be loaded', async () => {
      const api = fakeApi(null);
      api.bosses.list.mockRejectedValue(new Error('the boss list could not be built'));
      const state = { accountId: 'a1', open: 'vorkath', onTask: { vorkath: true } };

      await expect(bosses.load(api, state)).rejects.toThrow('the boss list could not be built');

      // Nothing is known about the account, so nothing of the state is touched.
      expect(state).toEqual({ accountId: 'a1', open: 'vorkath', onTask: { vorkath: true } });
      expect(api.setup.get).not.toHaveBeenCalled();
    });

    it('an account switch clears the on-task switch and the open boss', async () => {
      const state = {
        accountId: 'a1',
        open: 'vorkath',
        onTask: { vorkath: true },
        expanded: { weapon: true },
        inventoryTab: 1,
        filter: { state: 'ready' },
      };
      const api = fakeApi(bossList({ accountId: 'a2' }), setupView('bank'));

      const data = await bosses.load(api, state);

      // Nothing was asked with the open boss or the switch of the account before.
      expect(api.setup.get).not.toHaveBeenCalled();
      expect(data.setup).toBeNull();
      expect(state).toEqual({ accountId: 'a2', filter: { state: 'ready' } });
      for (const field of ['open', 'onTask', 'expanded', 'inventoryTab']) expect(Object.hasOwn(state, field), field).toBe(false);

      // A list for the first account again changes nothing: its switch is not brought back.
      await bosses.load(fakeApi(bossList({ accountId: 'a1' })), state);
      expect(state).toEqual({ accountId: 'a1', filter: { state: 'ready' } });
    });

    it('a list for the same account keeps the open boss and its switch', async () => {
      const state = { accountId: 'a1', open: 'vorkath', onTask: { vorkath: true }, expanded: { weapon: true }, inventoryTab: 1 };
      const before = structuredClone(state);

      await bosses.load(fakeApi(bossList({ accountId: 'a1' }), setupView('bank')), state);

      expect(state).toEqual(before);
    });

    it('a list of no account clears the four fields too', async () => {
      const state = { accountId: 'a1', open: 'vorkath', onTask: { vorkath: true }, expanded: { weapon: true }, inventoryTab: 1, filter: { tier: 'Elite' } };
      const api = fakeApi(null);

      expect(await bosses.load(api, state)).toEqual({ list: null, unlocked: false, setup: null, setupFailed: false, sort: 'name', favorites: [] });

      expect(api.setup.get).not.toHaveBeenCalled();
      expect(state).toEqual({ accountId: null, filter: { tier: 'Elite' } });
    });

    it('the first load adopts the account', async () => {
      const list = bossList({ accountId: 'a1' });
      const api = fakeApi(list, setupView('bank'));
      const state = {};

      const data = await bosses.load(api, state);
      expect(state).toEqual({ accountId: 'a1' });

      // A boss opened after that stays open, and its setup is asked for.
      const ctx = fakeContext(vi, { api, state, data });
      ctx.navigate = vi.fn(() => bosses.load(api, ctx.state));
      await bosses.actions['open-boss'](ctx, { boss: 'vorkath' });

      expect(ctx.navigate).toHaveBeenCalledTimes(1);
      expect(ctx.state.open).toBe('vorkath');
      expect(ctx.state.accountId).toBe('a1');
      expect(api.setup.get.mock.calls).toEqual([['boss:vorkath', null, { onTask: false }]]);
    });

    it('a state without an account is cleared like any other mismatch', async () => {
      const api = fakeApi(bossList({ accountId: 'a1' }), setupView('bank'));
      const state = { open: 'vorkath', onTask: { vorkath: true } };

      await bosses.load(api, state);

      expect(api.setup.get).not.toHaveBeenCalled();
      expect(state).toEqual({ accountId: 'a1' });
    });

    // The Dashboard opens a ready boss through navigate('bosses', openBossPatch(…)), which
    // merges the patch into the view state before the view loads (renderer/index.js). The view
    // may never have been loaded, or last for another account.
    it('bosses view: opens the boss a navigation named', async () => {
      const merged = (state, accountId, key) => Object.assign(state, openBossPatch(accountId, key));
      expect(openBossPatch('a1', 'vorkath')).toEqual({ accountId: 'a1', open: 'vorkath' });
      // The fields it clears are written out, so that merging them takes the old values away.
      expect(Object.keys(openBossPatch('a1', 'vorkath')).toSorted()).toEqual(['accountId', 'asked', 'expanded', 'inventoryTab', 'marketOpen', 'marketPick', 'marketProblem', 'onTask', 'open', 'travelOpen']);

      // The first time the view is loaded: the boss is open, and its setup is asked for.
      const api = fakeApi(bossList({ accountId: 'a1' }), setupView('bank'));
      const fresh = merged({}, 'a1', 'vorkath');
      const data = await bosses.load(api, fresh);
      expect(api.setup.get.mock.calls).toEqual([['boss:vorkath', null, { onTask: false }]]);
      expect(fresh.open).toBe('vorkath');
      expect(render(data, fresh)).toContain('<h2 class="boss-title">Vorkath</h2>');

      // Last shown for another account, with a boss open, its switch on, rows expanded and a
      // filter set: the boss named is open, nothing of the other account is kept, the filter is.
      const other = merged({ accountId: 'a2', open: 'zulrah', onTask: { vorkath: true }, expanded: { weapon: true }, inventoryTab: 1, filter: { state: 'ready' } }, 'a1', 'vorkath');
      const again = fakeApi(bossList({ accountId: 'a1' }), setupView('bank'));
      await bosses.load(again, other);
      expect(again.setup.get.mock.calls).toEqual([['boss:vorkath', null, { onTask: false }]]);
      expect(other.open).toBe('vorkath');
      expect(other.filter).toEqual({ state: 'ready' });
      expect(panelState(other)).toEqual({ now: undefined, expanded: undefined, inventoryTab: undefined, onTask: false, details: false, folds: {}, bring: true });

      // The same account, with the switch of that boss on: the navigation starts the boss afresh.
      const same = merged({ accountId: 'a1', onTask: { vorkath: true } }, 'a1', 'vorkath');
      const third = fakeApi(bossList({ accountId: 'a1' }), setupView('bank'));
      await bosses.load(third, same);
      expect(third.setup.get.mock.calls).toEqual([['boss:vorkath', null, { onTask: false }]]);

      // Another account became active before the list came back: nothing is opened for it.
      const switched = merged({}, 'a1', 'vorkath');
      const late = fakeApi(bossList({ accountId: 'a2' }), setupView('bank'));
      await bosses.load(late, switched);
      expect(late.setup.get).not.toHaveBeenCalled();
      expect(switched).toEqual({ accountId: 'a2' });
    });

    // The Upgrades page opens a boss on the setup where an item would be worn: the table it names, which
    // need not be the one the account chose. It is asked for while that boss stays open, and never stored.
    it('bosses view: opens the boss on the setup a navigation names, until another is picked', async () => {
      const ZULRAH_RANGED = 'Zulrah/Strategies#g1';
      expect(openBossPatch('a1', 'zulrah', ZULRAH_RANGED)).toMatchObject({ accountId: 'a1', open: 'zulrah', asked: { boss: 'zulrah', variantId: ZULRAH_RANGED }, expanded: undefined });
      // With the slot of the item open, where the navigation names one.
      expect(openBossPatch('a1', 'zulrah', ZULRAH_RANGED, 'head')).toMatchObject({ asked: { boss: 'zulrah', variantId: ZULRAH_RANGED }, expanded: { head: true } });
      const api = fakeApi(bossList({ accountId: 'a1' }), setupView('bank'));
      const state = Object.assign({ accountId: 'a1', open: 'vorkath' }, openBossPatch('a1', 'zulrah', ZULRAH_RANGED));

      await bosses.load(api, state);
      // A slot opened, a switch turned: the view loads again, on the same setup.
      await bosses.load(api, { ...state, expanded: { weapon: true }, onTask: { zulrah: true } });
      expect(api.setup.get.mock.calls).toEqual([['boss:zulrah', ZULRAH_RANGED, { onTask: false }], ['boss:zulrah', ZULRAH_RANGED, { onTask: true }]]);
      expect(api.setup.choose).not.toHaveBeenCalled();
      // The card of the setup is where the keyboard focus can be put, which brings it into sight.
      expect(render({ list: bossList(), setup: setupView('bank') }, { open: 'vorkath' })).toContain(`<section class="card" id="${BOSS_SETUP_ID}" tabindex="-1"><div class="card-header"><div class="card-title">Setup</div>`);

      // A setup asked for another boss is not sent for this one, and one of another form is none.
      for (const asked of [{ boss: 'vorkath', variantId: ZULRAH_RANGED }, ZULRAH_RANGED, { boss: 'zulrah', variantId: 7 }]) {
        const other = fakeApi(bossList({ accountId: 'a1' }), setupView('bank'));
        await bosses.load(other, { accountId: 'a1', open: 'zulrah', asked });
        expect(other.setup.get.mock.calls, JSON.stringify(asked)).toEqual([['boss:zulrah', null, { onTask: false }]]);
      }

      // Another setup picked: the account's choice is stored, and that choice shows from then on.
      const ctx = fakeContext(vi, { api, state: { ...state }, data: { list: bossList({ accountId: 'a1' }), setup: setupView('bank') } });
      await bosses.actions['setup-variant'](ctx, { variant: 'Zulrah/Strategies#g0' });
      expect(ctx.state.asked).toBeUndefined();
      // Another boss opened from the list, the list itself, and the entry of the navigation: none keeps it.
      for (const [action, dataset] of [['open-boss', { boss: 'vorkath' }], ['close-boss', {}]]) {
        const each = fakeContext(vi, { api, state: { ...state }, data: { list: bossList({ accountId: 'a1' }), setup: null } });
        await bosses.actions[action](each, dataset);
        expect(each.state.asked, action).toBeUndefined();
      }
      expect(bosses.home()).toMatchObject({ asked: undefined });
      expect(Object.hasOwn(bosses.home(), 'asked')).toBe(true);
    });
  });

  it('the panel gets a derived state', () => {
    const state = { now: NOW, accountId: 'a1', open: 'zulrah', onTask: { vorkath: true }, expanded: { head: true }, inventoryTab: 2, filter: { state: 'ready' } };

    // Exactly the panel's own fields: the map of switches is not handed on.
    expect(panelState(state)).toStrictEqual({ now: NOW, expanded: { head: true }, inventoryTab: 2, onTask: false, details: false, folds: {}, bring: true });
    // The folds that are open are the ones the state shares with every view.
    expect(panelState({ ...state, shared: { folds: { why: true, key: false, nothing: true } } }).folds).toEqual({ why: true });
    // The switch "Full list" is the choice every view shares, for every boss: only `true` presses it.
    expect(panelState({ ...state, shared: { setupDetails: true } }).details).toBe(true);
    expect(panelState({ ...state, shared: { setupDetails: 'yes' } }).details).toBe(false);
    // The view state's own field of before is not read.
    expect(panelState({ ...state, setupDetails: true }).details).toBe(false);
    expect(panelState({ ...state, open: 'vorkath' }).onTask).toBe(true);
    expect(panelState({ now: NOW, open: 'vorkath', onTask: { vorkath: 'yes' } }).onTask).toBe(false);
    expect(panelState({ now: NOW, open: 'vorkath', onTask: true }).onTask).toBe(false);
    expect(panelState({ now: NOW, open: 'constructor', onTask: {} }).onTask).toBe(false);

    // Zulrah is open and the map holds an entry for Vorkath: Zulrah's switch is not pressed.
    const zulrah = render({ list: bossList(), setup: setupViewFor('zulrah') }, { open: 'zulrah', onTask: { vorkath: true } });
    expect(zulrah).toContain('data-action="setup-on-task" aria-pressed="false">');
    expect(zulrah).not.toContain('data-action="setup-on-task" aria-pressed="true">');

    // With its own entry it is. (Vorkath's default table lists nothing that works on a task alone and
    // shows no switch, so the pressed one is looked for at Zulrah.)
    const pressed = render({ list: bossList(), setup: setupViewFor('zulrah', { onTask: true }) }, { open: 'zulrah', onTask: { zulrah: true } });
    expect(pressed).toContain('data-action="setup-on-task" aria-pressed="true">');
    const vorkath = render({ list: bossList(), setup: setupViewFor('vorkath', { onTask: true }) }, { open: 'vorkath', onTask: { vorkath: true } });
    expect(vorkath).not.toContain('setup-on-task');
  });

  it('says how many bosses could not be shown', () => {
    const notice = (errors) => render({ list: bossList({ errors }), setup: null });

    expect(notice(2)).toContain(
      '<div class="note-box">2 bosses could not be shown because of an error in GearScape. The other rows are not affected.</div>',
    );
    expect(notice(1)).toContain(
      '<div class="note-box">1 boss could not be shown because of an error in GearScape. The other rows are not affected.</div>',
    );
    expect(notice(0)).not.toContain('could not be shown');
    // The detail says it as well: the boss looked for may be one of them.
    expect(render({ list: bossList({ errors: 2 }), setup: setupView('bank') }, { open: 'vorkath' })).toContain('2 bosses could not be shown');
  });

  it('no account: one line that points to where to get connected', () => {
    const markup = render({ list: null, setup: null });

    expect(markup).toContain('<div class="note-box connect-pointer">');
    expect(markup).toContain('<button type="button" class="link" data-action="nav" data-view="dashboard">Get connected</button>');
    expect(markup).not.toContain('boss-list');
    // An open boss of the state changes nothing while there is no list.
    expect(render({ list: null, setup: null }, { open: 'vorkath' })).toBe(markup);
  });

  it('missing datasets are named', () => {
    const markup = render({ list: bossList({ missing: ['gear-tables', 'boss-pages'] }), setup: null });

    expect(markup).toContain(
      '<div class="note-box">Some wiki data is not downloaded yet: Wiki gear tables, Boss requirements. Rows may be incomplete. ' +
        'Check the connection, then use Update wiki data under Settings.</div>',
    );
    expect(render({ list: bossList(), setup: null })).not.toContain('not downloaded yet');
  });

  it('says where the bank the list is judged by came from and how old it is, where it is older than a day', () => {
    // A bank of three hours: the Sources panel of the top bar says so, the list does not.
    expect(render({ list: bossList(), setup: null })).not.toContain('class="chip');
    expect(render({ list: bossList(), setup: setupView('bank') }, { open: 'vorkath' })).not.toContain('class="chip');
    const chip =
      '<div class="chip-row"><span class="chip chip-old"><span class="chip-label">Bank</span><span class="chip-source">Account Data Exporter</span><span class="chip-age">2 d ago</span></span></div>';
    const later = { now: NOW + 2 * DAY - 3 * HOUR };
    expect(render({ list: bossList(), setup: null }, later)).toContain(chip);
    expect(render({ list: bossList(), setup: setupView('bank') }, { ...later, open: 'vorkath' })).toContain(chip);
    // A bank that was never synced has no source and no age to show.
    const unknown = render({ list: bossList({ bank: { known: false, at: null, source: null } }), setup: null });
    expect(unknown).not.toContain('chip-row');
    expect(unknown).not.toContain('never');
  });

  describe('the list', () => {
    it('sorted by readiness, ready and caution rows stand on a card and the others under "Not yet"', () => {
      const markup = render({ list: listWith(fourRows()), setup: null, sort: 'state' });

      expect(fullRows(markup).map(nameIn)).toEqual(['Ready Boss', 'Caution Boss']);
      // What stops the account first, then what is not known.
      expect(shortRows(markup).map(nameIn)).toEqual(['Locked Boss', 'Unknown Boss']);
      // One heading, between the two groups.
      expect(count(markup, '>Not yet</h3>')).toBe(1);
      expect(count(markup, '</h3>')).toBe(1);
      expect(markup.indexOf('>Not yet</h3>')).toBeGreaterThan(markup.indexOf('Caution Boss'));
      expect(markup.indexOf('>Not yet</h3>')).toBeLessThan(markup.indexOf('Locked Boss'));

      // Every row: the state in words and the tier. A boss that is ready needs no sentence; any
      // other says the one reason of its state, under its name.
      expect(fullRows(markup).map(badgesIn)).toEqual([['Ready', 'Hard'], ['Caution', 'Hard']]);
      expect(fullRows(markup).map(sentencesIn)).toEqual([[], [sentence(SHORT)]]);
      expect(shortRows(markup).map(badgesIn)).toEqual([['Locked', 'Hard'], ['Not known', 'Hard']]);
      expect(shortRows(markup).map(sentencesIn)).toEqual([[sentence(MISSING)], [sentence(NOT_KNOWN)]]);
    });

    it('gives every row the same head, whatever its state: the button of portrait and name, state, tier, facts, the control', () => {
      // The tile without what only some states add (the flags of its class, the lock, the caution mark) and without
      // what stands under its controls (the line of why).
      const head = (row) => row.replace(/^[^>]*>/, '').replace(/<div class="bc-lock-overlay">.*?<\/svg><span[^>]*>[^<]*<\/span><\/div>|<span class="bc-caution-badge".*?<\/svg><\/span>/g, '').split('<div class="bc-why">')[0].replace(/(<\/div>)+$/, '').replace(/>[^<]+</g, '><');
      const markup = render({ list: listWith(fourRows()), setup: null });
      const heads = [...fullRows(markup), ...shortRows(markup)].map(head);

      // The same elements in the same order, whatever they say.
      expect(new Set(heads.map((text) => text.replace(/badge-[a-z]+|(?:data-boss|data-url|data-tip|aria-describedby|id|title|aria-label)="[^"]*"/g, ''))).size).toBe(1);
      expect(heads[0]).toMatch(/^<div class="bc-portrait"><span class="boss-portrait boss-portrait-card[^"]*"[^>]*>(?:<img [^>]*>)?<span class="boss-initials"[^>]*><\/span><\/span>.*<button type="button" class="boss-fav[^>]*>.*<div class="bc-body"><button type="button" class="boss-open bc-open" data-action="open-boss" data-boss="[^"]*"><span class="boss-name"><\/span><\/button><div class="bc-tags"><span class="badge badge-[a-z]+"><\/span><span class="boss-tags"><span class="badge badge-blue"><\/span><\/span><\/div><div class="bc-foot"><span class="boss-facts">.*<button type="button" class="btn btn-sm boss-more-btn"/);
      // A boss the ladder does not list has no tier to show, in either kind of row.
      const offLadder = render({ list: listWith([bossRow('a', 'ready', { name: 'A', tier: null }), bossRow('b', 'locked', { name: 'B', tier: null })]), setup: null });
      expect([...fullRows(offLadder), ...shortRows(offLadder)].map(badgesIn)).toEqual([['Ready'], ['Locked']]);
    });

    it('is sorted A to Z unless another order is chosen, in one run without a heading', () => {
      const rows = (markup) => [...markup.matchAll(/<span class="boss-name">([^<]*)<\/span>/g)].map((match) => match[1]);
      const fromA = ['Caution Boss', 'Locked Boss', 'Ready Boss', 'Unknown Boss'];

      for (const data of [{ list: listWith(fourRows()), setup: null }, { list: listWith(fourRows()), setup: null, sort: 'name' }, { list: listWith(fourRows()), setup: null, sort: 'kills' }]) {
        const markup = render(data);

        expect(rows(markup)).toEqual(fromA);
        // Whether a row is shown in full is still decided by its state.
        expect(fullRows(markup).map(nameIn)).toEqual(['Caution Boss', 'Ready Boss']);
        expect(shortRows(markup).map(nameIn)).toEqual(['Locked Boss', 'Unknown Boss']);
        expect(markup).not.toContain('</h3>');
      }

      // The whole boss table: "The Leviathan" under L, and K'ril where "Kril" would stand.
      const table = rows(render({ list: bossList(), setup: null }));
      expect(table).toEqual(sortRows(bossList().rows, 'name').map((row) => escapeHtml(row.name)));
      expect(table.slice(0, 3)).toEqual(['Abyssal Sire', 'Alchemical Hydra', 'Amoxliatl']);
      expect(table.slice(table.indexOf('Kraken'), table.indexOf('Lunar Chests') + 1)).toEqual([
        'Kraken',
        'Kree&#39;arra',
        'K&#39;ril Tsutsaroth',
        'The Leviathan',
        'Lunar Chests',
      ]);
      expect(table.at(-1)).toBe('Zulrah');
    });

    it('sorted by difficulty, stands under the tiers of the ladder from Easy to Grandmaster', () => {
      const rows = [
        bossRow('elite-boss', 'ready', { name: 'Elite Boss', tier: 'Elite' }),
        bossRow('the-easy-two', 'locked', { name: 'The Easy Two', tier: 'Easy' }),
        bossRow('off-ladder', 'unknown', { name: 'Off Ladder', tier: null }),
        bossRow('easy-one', 'caution', { name: 'Easy One', tier: 'Easy' }),
      ];
      const markup = render({ list: listWith(rows), setup: null, sort: 'tier' });

      expect([...markup.matchAll(/<h3 class="boss-not-yet">([^<]*)<\/h3>/g)].map((match) => match[1])).toEqual(['Easy', 'Elite', 'No ladder tier']);
      expect([...markup.matchAll(/<h3 class="boss-not-yet">[^<]*<\/h3>|<span class="boss-name">([^<]*)<\/span>/g)].map((match) => match[1] ?? '#')).toEqual([
        '#', 'Easy One', 'The Easy Two', '#', 'Elite Boss', '#', 'Off Ladder',
      ]);
      expect(fullRows(markup).map(nameIn)).toEqual(['Easy One', 'Elite Boss']);

      // The sample: every tier of the ladder has a boss, and all 71 are listed.
      const sample = render({ list: bossList(), setup: null, sort: 'tier' });
      expect([...sample.matchAll(/<h3 class="boss-not-yet">([^<]*)<\/h3>/g)].map((match) => match[1])).toEqual(['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster']);
      expect(fullRows(sample).length + shortRows(sample).length).toBe(71);
    });

    it('a row that is not ready says why on its line: the reason of its state, every blocker and every unknown', () => {
      // Kraken: the Slayer level is short and there is no task.
      const level = reason('REQ_MISSING', { text: 'Slayer 87', have: 80 });
      const task = reason('REQ_MISSING', { text: 'a Slayer task for Cave kraken or Kraken' });
      const rows = [
        bossRow('kraken', 'locked', { name: 'Kraken', stateReason: level, blockers: [level, task], unknowns: [NOT_KNOWN], cautions: [SHORT], positives: [MET] }),
        bossRow('obor', 'unknown', { name: 'Obor', stateReason: NOT_KNOWN, unknowns: [NOT_KNOWN, NOT_FOUND] }),
      ];
      const closed = render({ list: listWith(rows), setup: null });
      const byName = (markup) => Object.fromEntries(shortRows(markup).map((row) => [nameIn(row), sentencesIn(row)]));

      // One line each: the reason of the state, then every blocker and every unknown, each once.
      // One reason alone hid the others (Kraken showed the Slayer level and not the missing task).
      expect(byName(closed)).toEqual({ Kraken: [sentence(level), sentence(task), sentence(NOT_KNOWN)], Obor: [sentence(NOT_KNOWN), sentence(NOT_FOUND)] });
      expect(closed).not.toContain(sentence(SHORT));
      expect(count(closed, 'data-action="boss-more"')).toBe(2);
      expect(count(closed, 'aria-expanded="false" aria-label="More about')).toBe(2);

      // Opened: the lines of the boss, then what to mind and what speaks for the boss; no
      // sentence twice. The other row stays as it was.
      const open = render({ list: listWith(rows), setup: null }, moreOf('kraken'));
      expect(byName(open).Kraken).toEqual([sentence(level), sentence(task), sentence(NOT_KNOWN), sentence(NO_KILLS), sentence(SHORT), sentence(MET)]);
      expect(byName(open).Obor).toEqual([sentence(NOT_KNOWN), sentence(NOT_FOUND)]);
      expect(open).toContain('data-action="boss-more" data-boss="kraken" aria-expanded="true"');
      expect(byName(render({ list: listWith(rows), setup: null }, moreOf('obor'))).Obor).toEqual([sentence(NOT_KNOWN), sentence(NOT_FOUND), sentence(NO_KILLS)]);
    });

    it('sorted by readiness, lists each state A to Z whatever order the main process sent', () => {
      const list = bossList();
      const markup = render({ list, setup: null, sort: 'state' });
      const names = (states) => states.flatMap((state) => sortRows(list.rows.filter((row) => row.state === state), 'name').map((row) => escapeHtml(row.name)));

      // 16 ready and 5 caution rows of the sample are shown in full, 15 and 35 collapsed.
      expect(fullRows(markup).map(nameIn)).toEqual(names(['ready', 'caution']));
      expect(shortRows(markup).map(nameIn)).toEqual(names(['locked', 'unknown']));
      expect(fullRows(markup)).toHaveLength(21);
      expect(shortRows(markup)).toHaveLength(50);
      // The same rows in the other orders, and in whatever order they arrive.
      for (const data of [{ list, setup: null }, { list, setup: null, sort: 'tier' }, { list: { ...list, rows: list.rows.toReversed() }, setup: null, sort: 'state' }]) {
        expect(fullRows(render(data))).toHaveLength(21);
        expect(shortRows(render(data))).toHaveLength(50);
      }
      expect(render({ list: { ...list, rows: list.rows.toReversed() }, setup: null, sort: 'state' })).toBe(markup);
    });

    it('has no "Not yet" heading while every row is ready or caution', () => {
      const markup = render({ list: listWith(fourRows().slice(0, 2)), setup: null, sort: 'state' });

      expect(fullRows(markup)).toHaveLength(2);
      expect(markup).not.toContain('Not yet');
    });

    it('shows a row whose state it does not know collapsed, as not known', () => {
      const markup = render({ list: listWith([bossRow('odd', 'ready', { name: 'Odd Boss', state: 'almost' })]), setup: null });

      expect(fullRows(markup)).toEqual([]);
      expect(shortRows(markup).map(badgesIn)).toEqual([['Not known', 'Hard']]);
    });

    it('a row shows its reasons as sentences, with where each comes from said quietly', () => {
      const [row] = fullRows(render({ list: listWith([bossRow('caution-boss', 'caution')]), setup: null }, moreOf('caution-boss')));

      // In a list the source of a sentence is a mark that names it, not a tag.
      expect(row).toContain(
        '<div class="reason reason-quiet reason-warn"><span class="reason-text">Slayer 80; the wiki&#39;s ladder recommends 87.</span>' +
          '<span class="reason-src reason-src-account" role="img" aria-label="Your account" title="Your account"></span></div>',
      );
      expect(row).toContain('<span class="reason-text">Met: Hitpoints 70.</span>');
      expect(row).not.toContain('reason-tag');
    });

    it('a row in full says why on its line, and shows positives, then cautions behind its control', () => {
      const bankUnknown = reason('BANK_UNKNOWN');
      const gap = reason('GEAR_GAP', { variant: 'Melee' });
      const row = bossRow('caution-boss', 'caution', { cautions: [SHORT, gap], unknowns: [bankUnknown] });

      const [markup] = fullRows(render({ list: listWith([row]), setup: null }, moreOf('caution-boss')));

      // Under the name the reason of the state and what is not known; behind the control the
      // lines of the boss, what speaks for it and what else to mind. Nothing is said twice.
      expect(sentencesIn(markup)).toEqual([sentence(SHORT), sentence(bankUnknown), sentence(NO_KILLS), sentence(MET), sentence(gap)]);
    });

    it('shows the kill count, the Combat Achievements and the guide rate of a row in full', () => {
      const guide = { gpPerHour: 4184510.7, page: 'Money making guide/Killing Vorkath (Dragon hunter lance)' };
      const row = bossRow('ready-boss', 'ready', {
        experience: { ...kills(310, 75), ca: { done: 0, total: 11 } },
        guide: { ...guide, reason: reason('GP_GUIDE', { gp: guide.gpPerHour, page: guide.page }) },
      });

      const [closed] = fullRows(render({ list: listWith([row]), setup: null }));
      const [markup] = fullRows(render({ list: listWith([row]), setup: null }, moreOf('ready-boss')));

      // The first line holds the numbers, each showing its sentence on a card under the pointer.
      expect(closed).toContain('<span class="boss-fact boss-fact-kc" data-tip="tip-boss-ready-boss-kc" aria-describedby="tip-boss-ready-boss-kc"><span class="boss-fact-label">KC</span>310</span>');
      expect(closed).toContain('<span class="boss-fact boss-fact-gp" data-tip="tip-boss-ready-boss-gp" aria-describedby="tip-boss-ready-boss-gp"><span class="boss-fact-label">GP</span>4.18M/h</span>');
      expect(sentencesIn(closed)).toEqual([]);
      const cards = render({ list: listWith([row]), setup: null });
      expect(sentencesIn(cards.slice(cards.indexOf('<div class="tip" id="tip-boss-ready-boss-kc"')))).toEqual([
        'Kill count 310. Best time 1:15.',
        'Wiki guide rate: 4.18M gp per hour with the guide&#39;s own setup.',
      ]);
      // Behind the control, the sentences.
      expect(sentencesIn(markup).slice(0, 3)).toEqual([
        'Kill count 310. Best time 1:15.',
        // Shown for a boss whose task lists are known, also while none is done.
        'Combat Achievements here: 0 of 11.',
        'Wiki guide rate: 4.18M gp per hour with the guide&#39;s own setup.',
      ]);
      // The guide's rate comes with the way to the guide.
      expect(markup).toContain(
        'data-action="open-external" data-url="https://oldschool.runescape.wiki/w/Money_making_guide/Killing_Vorkath_(Dragon_hunter_lance)">Wiki guide</button>',
      );
    });

    it('says nothing of Combat Achievements or a guide the row does not have', () => {
      const [markup] = fullRows(render({ list: listWith([bossRow('ready-boss', 'ready')]), setup: null }, moreOf('ready-boss')));

      expect(markup).not.toContain('Combat Achievements');
      expect(markup).not.toContain('Wiki guide');
      expect(sentencesIn(markup)).toEqual([sentence(NO_KILLS), sentence(MET)]);
    });

    it('says each thing once: the kill count and the Combat Achievements are not repeated among the positives', () => {
      const experience = reason('EXPERIENCE', { kc: 310 });
      const progress = reason('CA_PROGRESS', { done: 2, total: 11 });
      const row = bossRow('ready-boss', 'ready', {
        experience: { kc: 310, pb: null, ca: { done: 2, total: 11 }, reason: experience },
        positives: [MET, experience, progress],
      });

      const [markup] = fullRows(render({ list: listWith([row]), setup: null }, moreOf('ready-boss')));

      expect(sentencesIn(markup)).toEqual([sentence(experience), sentence(progress), sentence(MET)]);
    });

    it('shows the recommended levels with the levels of the account', () => {
      const soft = [
        { skill: 'attack', have: 82, recommended: 85, status: 'short', block: 0, alt: 0 },
        { skill: 'strength', have: 85, recommended: 85, status: 'met', block: 0, alt: 0 },
        { skill: 'ranged', have: null, recommended: 85, status: 'unknown', block: 0, alt: 1 },
        { skill: 'prayer', have: 70, recommended: 43, status: 'met', block: 1, alt: 0 },
      ];

      const [markup] = fullRows(render({ list: listWith([bossRow('caution-boss', 'caution', { soft })]), setup: null }, moreOf('caution-boss')));

      expect(markup).toContain(
        '<div class="boss-rec-stats"><span class="boss-levels-title">Recommended levels (yours in brackets)</span>' +
          // The first block: Attack together with Strength, or Ranged.
          '<span class="boss-block"><span class="boss-alt"><span class="brs-item unmet">Attack <strong>85</strong> <span class="brs-has">(82)</span></span><span class="boss-and">+</span>' +
          '<span class="brs-item met">Strength <strong>85</strong> <span class="brs-has">(85)</span></span></span><span class="boss-or">or</span>' +
          // A level that is not known is a dash, never 0.
          `<span class="boss-alt"><span class="brs-item">Ranged <strong>85</strong> <span class="brs-has">(${DASH})</span></span></span></span>` +
          '<span class="boss-block"><span class="boss-alt"><span class="brs-item met">Prayer <strong>43</strong> <span class="brs-has">(70)</span></span></span></span></div>',
      );
      expect(markup).not.toContain('Ranged 0');
    });

    it('shows no levels for a boss the ladder recommends none for, and none in a row that is not opened', () => {
      const soft = [{ skill: 'attack', have: 82, recommended: 85, status: 'short', block: 0, alt: 0 }];
      const rows = [bossRow('ready-boss', 'ready'), bossRow('locked-boss', 'locked', { soft })];

      expect(render({ list: listWith(rows), setup: null })).not.toContain('Recommended levels');
      expect(render({ list: listWith(rows), setup: null }, moreOf('ready-boss'))).not.toContain('Recommended levels');
      expect(render({ list: listWith(rows), setup: null }, moreOf('locked-boss'))).toContain('Recommended levels');
    });

    it('every row opens its boss by its name: one control for that, whatever the boss has', () => {
      const rows = [bossRow('vorkath', 'ready', { name: 'Vorkath', hasSetup: true }), bossRow('giant-mole', 'ready', { name: 'Giant Mole' }),
        bossRow('zulrah', 'locked', { name: 'Zulrah', hasSetup: true }), bossRow('obor', 'unknown', { name: 'Obor' })];
      const markup = render({ list: listWith(rows), setup: null });
      const open = (key) => `<button type="button" class="boss-open bc-open" data-action="open-boss" data-boss="${key}"><span class="boss-name">`;

      // A to Z: Giant Mole and Vorkath in full, Obor and Zulrah collapsed. A boss without a gear
      // table is opened the same way: its lists are read nowhere else.
      expect(fullRows(markup)[1]).toContain(open('vorkath'));
      expect(fullRows(markup)[0]).toContain(open('giant-mole'));
      expect(shortRows(markup)[1]).toContain(open('zulrah'));
      expect(shortRows(markup)[0]).toContain(open('obor'));
      expect(fullRows(markup)[1]).toMatch(/<div class="bc-portrait"><span class="boss-portrait boss-portrait-card[^]*?<button type="button" class="boss-open bc-open" data-action="open-boss" data-boss="vorkath"><span class="boss-name">Vorkath<\/span><\/button>/);
      expect(count(markup, 'data-action="open-boss"')).toBe(4);
      // No word changes from row to row, and the wiki is a way of the page of the boss.
      expect(markup).not.toMatch(/>(?:Setup|Details|Wiki)<\/button>/);

      // In the sample every row is opened by its name, and has three controls: that, the star and
      // the chevron.
      const list = bossList();
      const sample = render({ list, setup: null });
      const opened = [...sample.matchAll(/data-action="open-boss" data-boss="([^"]*)"/g)].map((match) => match[1]);
      expect(opened.toSorted()).toEqual(list.rows.map((row) => row.key).toSorted());
      const list71 = sample.slice(sample.indexOf('<div class="boss-list"'));
      expect(count(list71, '<button')).toBe(3 * list.rows.length);
    });

    it('bosses view: a row of the current task carries "On task"', () => {
      const ON_TASK = '<span class="badge badge-gold">On task</span>';
      const rows = [
        bossRow('vorkath', 'ready', { name: 'Vorkath', onTask: true }),
        bossRow('zulrah', 'ready', { name: 'Zulrah', onTask: false }),
        bossRow('obor', 'locked', { name: 'Obor', onTask: true }),
        bossRow('scorpia', 'unknown', { name: 'Scorpia', onTask: 'unknown' }),
        bossRow('kraken', 'caution', { name: 'Kraken' }),
      ];
      const markup = render({ list: listWith(rows), setup: null });
      const byName = new Map([...fullRows(markup), ...shortRows(markup)].map((row) => [nameIn(row), row]));

      // In full and compact rows alike, in the head of the row, after its state and its tier:
      // among the tags, which share one column of the line and wrap there (boss-rows.css).
      expect(badgesIn(byName.get('Vorkath'))).toEqual(['Ready', 'Hard', 'On task']);
      expect(badgesIn(byName.get('Obor'))).toEqual(['Locked', 'Hard', 'On task']);
      expect(byName.get('Vorkath')).toMatch(
        /<span class="boss-name">Vorkath<\/span><\/button><div class="bc-tags"><span class="badge badge-green">Ready<\/span><span class="boss-tags"><span class="badge badge-blue">Hard<\/span><span class="badge badge-gold">On task<\/span><\/span>/,
      );
      // Off task, and a task that is not known, carry nothing: unknown is not yes.
      for (const name of ['Zulrah', 'Scorpia', 'Kraken']) expect(byName.get(name), name).not.toContain('On task');
      expect(count(markup, ON_TASK)).toBe(2);

      // The sample account is on an Abyssal demons task: the Abyssal Sire's own rows carry the category.
      const sample = render({ list: bossList(), setup: null });
      expect(bossList().rows.filter((row) => row.onTask === true).map((row) => row.key)).toEqual(['abyssal-sire']);
      expect(count(sample, ON_TASK)).toBe(1);
    });

    it("bosses view: the badge reads Wilderness for Vet'ion and Through the Wilderness for the King Black Dragon, on the row and the page", () => {
      const IN = '<span class="badge badge-muted">Wilderness</span>';
      const APPROACH = '<span class="badge badge-muted">Through the Wilderness</span>';
      const list = wildernessBossList();
      const markup = render({ list, setup: null });
      const byName = new Map([...fullRows(markup), ...shortRows(markup)].map((row) => [nameIn(row), row]));

      // Among the tags, right after the tier; no figure: the list is built without prices.
      expect(byName.get('Vet&#39;ion')).toMatch(new RegExp(`<span class="boss-tags"><span class="badge badge-blue">[^<]+</span>${IN}</span>`));
      expect(byName.get('King Black Dragon')).toMatch(new RegExp(`<span class="boss-tags"><span class="badge badge-blue">[^<]+</span>${APPROACH}</span>`));
      // The ten bosses fought in the Wilderness, the King Black Dragon reached through it, and no other.
      expect(count(markup, IN)).toBe(10);
      expect(count(markup, APPROACH)).toBe(1);
      expect(list.rows.filter((row) => row.wilderness !== null).length).toBe(11);
      for (const name of ['Vorkath', 'Zulrah']) expect(byName.get(name), name).not.toContain('Wilderness');
      // The page of a boss: in its head, among its tags.
      const head = (key) => {
        const page = render({ list, setup: null }, { open: key });
        return page.slice(page.indexOf('<section class="card boss-title-card">'), page.indexOf('<span class="boss-head-actions">'));
      };
      expect(head('vetion')).toMatch(new RegExp(`<span class="boss-tags"><span class="badge badge-blue">[^<]+</span>${IN}</span>`));
      expect(head('king-black-dragon')).toContain(APPROACH);
      expect(head('vorkath')).not.toContain('Wilderness');
      // With the account on a task for it as well, the task's badge comes after it.
      const rows = [bossRow('vetion', 'ready', { name: 'Vet\'ion', onTask: true, wilderness: { zone: 'in', minLevel: 35, maxLevel: 40 } })];
      expect(badgesIn(fullRows(render({ list: listWith(rows), setup: null }))[0])).toEqual(['Ready', 'Hard', 'Wilderness', 'On task']);
      // A zone the view does not know is no badge.
      const odd = [bossRow('vetion', 'ready', { name: 'Vet\'ion', wilderness: { zone: 'task', minLevel: 1, maxLevel: 1 } })];
      expect(render({ list: listWith(odd), setup: null })).not.toContain('Wilderness');
    });

    it('has the state as positions of a switch, and the difficulty and "No kills recorded" behind "Filters"', () => {
      const states = (markup) =>
        [...markup.matchAll(/<button type="button" class="setup-seg" id="boss-state-([a-z]+)" data-action="boss-state" data-state="([a-z]+)" aria-pressed="(true|false)">([^<]*)<\/button>/g)].map(
          (match) => [match[2], match[4], match[3] === 'true'],
        );
      const plain = render({ list: bossList(), setup: null });
      // "All" first, pressed while no state is the filter: the list says in sight that it is not
      // filtered by state, and how to go back to all of it.
      const ALL = (on) => `<button type="button" class="setup-seg" id="boss-state-all" data-action="boss-state" data-state="" aria-pressed="${on}">All</button>`;
      expect(plain).toContain(`<div class="boss-states" id="boss-states" role="group" aria-label="State">${ALL(true)}`);
      expect(render({ list: bossList(), setup: null }, { filter: { state: 'ready' } })).toContain(ALL(false));

      expect(states(plain)).toEqual([
        ['ready', 'Ready', false],
        ['caution', 'Caution', false],
        ['locked', 'Locked', false],
        ['unknown', 'Not known', false],
      ]);
      // Closed: the control, which counts nothing while nothing behind it is set.
      expect(plain).toContain('<button type="button" class="fold-toggle boss-filters-toggle" id="fold-filters" data-action="fold" data-fold="filters" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>Filters<span class="boss-filter-count" id="boss-filter-count"></span></button>');
      expect(plain).not.toContain('data-input="boss-tier"');

      // Open, the two filters, set as the state says, under the words a player reads.
      const open = { shared: { folds: { filters: true } } };
      const shown = render({ list: bossList(), setup: null }, open);
      expect(shown).toContain('<div class="boss-filter-line" role="group" aria-label="Filters"><label class="boss-filter">Difficulty<select');
      // The control stands at the end of the bar, after the order; what it opens is the bar's
      // last line.
      const bar = shown.slice(shown.indexOf('<div class="boss-bar">'), shown.indexOf('<div class="boss-list"'));
      expect(bar.indexOf('data-fold="filters"')).toBeGreaterThan(bar.indexOf('data-action="boss-sort"'));
      expect(bar.indexOf('<div class="boss-filter-line"')).toBeGreaterThan(bar.indexOf('data-fold="filters"'));
      expect(options(shown, 'boss-tier')).toEqual([
        ['', 'All', true],
        ['Easy', 'Easy', false],
        ['Medium', 'Medium', false],
        ['Hard', 'Hard', false],
        ['Elite', 'Elite', false],
        ['Master', 'Master', false],
        ['Grandmaster', 'Grandmaster', false],
      ]);
      expect(shown).toContain('<input type="checkbox" data-input="boss-no-kills"> No kills recorded</label>');

      const filter = { state: 'locked', tier: 'Elite', noKills: true };
      const set = render({ list: bossList(), setup: null }, { ...open, filter });
      expect(states(set).filter((entry) => entry[2])).toEqual([['locked', 'Locked', true]]);
      expect(options(set, 'boss-tier').filter((option) => option[2])).toEqual([['Elite', 'Elite', true]]);
      expect(set).toContain('<input type="checkbox" data-input="boss-no-kills" checked> No kills recorded</label>');
      // The control counts what is set behind it, also while it is closed.
      expect(render({ list: bossList(), setup: null }, { filter })).toContain('Filters<span class="boss-filter-count" id="boss-filter-count"> (2)</span>');
      // The rows are opened by their names: no row has a button to the wiki.
      expect(plain.slice(plain.indexOf('<div class="boss-list"'))).not.toContain('open-external');
    });

    it('shows the rows the filters leave', () => {
      const list = bossList();
      const markup = render({ list, setup: null }, { filter: { state: 'locked', tier: 'Elite', noKills: true } });

      // Of the 15 locked rows of the sample two are of the Elite tier, General Graardor (no
      // hammer found) and Kree'arra (no Mith grapple found), and the sample account has a kill
      // count at Zulrah, Vorkath and the Giant Mole only. They come in the order of the list.
      expect(list.rows.filter((row) => row.state === 'locked' && row.tier === 'Elite').map((row) => row.key)).toEqual(['general-graardor', 'kreearra']);
      expect(fullRows(markup)).toEqual([]);
      expect(shortRows(markup).map(nameIn)).toEqual(['General Graardor', 'Kree&#39;arra']);
      expect(markup).toContain('<div class="boss-count" role="status">2 of 71</div>');
      // Sorted by readiness they stand under the heading of what is not ready yet.
      expect(count(markup, '>Not yet</h3>')).toBe(0);
      expect(count(render({ list, setup: null, sort: 'state' }, { filter: { state: 'locked', tier: 'Elite', noKills: true } }), '>Not yet</h3>')).toBe(1);
    });

    it('says so when no boss matches the filters, and when the list is empty', () => {
      const none = render({ list: listWith(fourRows()), setup: null }, { filter: { state: 'ready', tier: 'Easy' } });
      expect(none).toContain('<div class="empty-title">No boss matches</div>');
      expect(none).not.toContain('boss-row');

      const empty = render({ list: listWith([], { errors: 71 }), setup: null });
      expect(empty).toContain('<div class="empty-title">No bosses</div>');
      expect(empty).toContain('71 bosses could not be shown');
    });

    it('a filter replaces the list, the positions of the state and the count of the filters, and nothing else', () => {
      const list = listWith(fourRows());
      const ctx = fakeContext(vi, { data: { list, setup: null } });

      bosses.actions['boss-state'](ctx, { state: 'locked' });

      expect(ctx.reload).not.toHaveBeenCalled();
      expect(ctx.patch.mock.calls.map(([selector]) => selector)).toEqual(['#boss-list', '#boss-states', '#boss-fav-filter', '#boss-filter-count']);
      const [[, safe], [, positions], [, favChip], [, counted]] = ctx.patch.mock.calls;
      expect(shortRows(toString(safe)).map(nameIn)).toEqual(['Locked Boss']);
      expect(toString(safe)).not.toContain('Ready Boss');
      expect(ctx.state.filter).toEqual({ state: 'locked', tier: '', noKills: false, favorite: false });
      // What is patched is the inside of the elements the view renders with those ids.
      const markup = render({ list, setup: null }, { filter: ctx.state.filter });
      expect(markup).toContain(`<div class="boss-list" id="boss-list">${toString(safe)}</div>`);
      expect(markup).toContain(`<div class="boss-states" id="boss-states" role="group" aria-label="State">${toString(positions)}</div>`);
      expect(markup).toContain(`<div class="boss-fav-filter" id="boss-fav-filter">${toString(favChip)}</div>`);
      expect(markup).toContain(`<span class="boss-filter-count" id="boss-filter-count">${toString(counted)}</span>`);
      // The position that was used keeps the focus, written anew.
      expect(ctx.focus.mock.calls).toEqual([['[id="boss-state-locked"]']]);

      // Pressed again, the state is no filter.
      bosses.actions['boss-state'](ctx, { state: 'locked' });
      expect(ctx.state.filter).toEqual({ state: '', tier: '', noKills: false, favorite: false });
      // "All" is no filter either, and keeps the focus.
      bosses.actions['boss-state'](ctx, { state: 'ready' });
      bosses.actions['boss-state'](ctx, { state: '' });
      expect(ctx.state.filter).toEqual({ state: '', tier: '', noKills: false, favorite: false });
      expect(ctx.focus.mock.calls.at(-1)).toEqual(['[id="boss-state-all"]']);
      for (const state of [undefined, null, 'All']) bosses.actions['boss-state'](ctx, { state });
      expect(ctx.state.filter).toEqual({ state: '', tier: '', noKills: false, favorite: false });
      ctx.patch.mockClear();
      // A state that is none of the four changes nothing.
      bosses.actions['boss-state'](ctx, { state: 'almost' });
      expect(ctx.state.filter).toEqual({ state: '', tier: '', noKills: false, favorite: false });
      expect(ctx.patch).not.toHaveBeenCalled();
    });

    it('each filter keeps what the others are set to', () => {
      const ctx = fakeContext(vi, { data: { list: bossList(), setup: null }, state: { filter: { state: 'locked' } } });

      bosses.inputs['boss-tier'](ctx, 'Elite');
      expect(ctx.state.filter).toEqual({ state: 'locked', tier: 'Elite', noKills: false, favorite: false });
      bosses.inputs['boss-no-kills'](ctx, true);
      expect(ctx.state.filter).toEqual({ state: 'locked', tier: 'Elite', noKills: true, favorite: false });
      bosses.actions['boss-state'](ctx, { state: 'locked' });
      expect(ctx.state.filter).toEqual({ state: '', tier: 'Elite', noKills: true, favorite: false });
      bosses.inputs['boss-no-kills'](ctx, false);
      expect(ctx.state.filter).toEqual({ state: '', tier: 'Elite', noKills: false, favorite: false });

      expect(ctx.patch.mock.calls.filter(([selector]) => selector === '#boss-list')).toHaveLength(4);
      expect(ctx.patch.mock.calls.filter(([selector]) => selector === '#boss-filter-count').map(([, text]) => toString(text))).toEqual([' (1)', ' (2)', ' (2)', ' (1)']);
      expect(ctx.reload).not.toHaveBeenCalled();
    });

    it('a filter set before the list has arrived is kept and patches nothing', () => {
      const ctx = fakeContext(vi, { data: null });

      bosses.actions['boss-state'](ctx, { state: 'ready' });

      expect(ctx.state.filter).toEqual({ state: 'ready', tier: '', noKills: false, favorite: false });
      expect(ctx.patch).not.toHaveBeenCalled();
    });

    it('a filter keeps the order the list is in', () => {
      const list = listWith(fourRows());
      const ctx = fakeContext(vi, { data: { list, setup: null, sort: 'state' } });

      bosses.inputs['boss-no-kills'](ctx, true);

      const patched = toString(ctx.patch.mock.calls[0][1]);
      expect(count(patched, '>Not yet</h3>')).toBe(1);
      expect(render({ list, setup: null, sort: 'state' }, { filter: ctx.state.filter })).toContain(`<div class="boss-list" id="boss-list">${patched}</div>`);
    });
  });

  describe('the search', () => {
    const BOX =
      '<div class="boss-search" id="boss-search"><input type="search" class="input-full" data-input="boss-search" placeholder="Search bosses by name" aria-label="Search bosses by name" autocomplete="off" spellcheck="false" value="';
    const counted = (markup) => markup.match(/<div class="boss-count" role="status">([^<]*)<\/div>/)?.[1];
    const rowNames = (markup) => [...markup.matchAll(/<span class="boss-name">([^<]*)<\/span>/g)].map((match) => match[1]);

    it('has a search box above the list, with what was typed in it', () => {
      const empty = render({ list: bossList(), setup: null });
      const typed = render({ list: bossList(), setup: null }, { query: 'kril' });

      expect(empty).toContain(`${BOX}"></div>`);
      expect(typed).toContain(`${BOX}kril"></div>`);
      expect(count(empty, 'data-input="boss-search"')).toBe(1);
      // The box stands in front of the filters and the list.
      expect(empty.indexOf('data-input="boss-search"')).toBeLessThan(empty.indexOf('data-action="boss-state"'));
      expect(empty.indexOf('data-action="boss-state"')).toBeLessThan(empty.indexOf('id="boss-list"'));
      // The search, the state, the other filters and the order are one bar, of one line, which the
      // stylesheet keeps in sight; the list follows it at once.
      const open = render({ list: bossList(), setup: null }, { shared: { folds: { filters: true } } });
      const bar = open.slice(open.indexOf('<div class="boss-bar">'), open.indexOf('<div class="boss-list" id="boss-list">'));
      expect(count(open, '<div class="boss-bar">')).toBe(1);
      for (const part of ['data-input="boss-search"', 'data-action="boss-sort"', 'data-action="boss-state"', 'data-fold="filters"', 'data-input="boss-tier"', 'data-input="boss-no-kills"']) expect(bar, part).toContain(part);
      expect(bar.replace(/\s+/g, ' ')).toMatch(/<\/label><\/div> <\/div> $/);
      expect(count(bar, '<div')).toBe(count(bar, '</div>'));
      // What is typed is no setting: a state that is none of text shows an empty box.
      for (const query of [undefined, null, 7, ['kril'], { text: 'kril' }]) expect(render({ list: bossList(), setup: null }, { query })).toBe(empty);
    });

    it('shows the rows the search finds and how many of all they are', () => {
      const list = bossList();

      expect(counted(render({ list, setup: null }))).toBe('71 of 71');
      const kril = render({ list, setup: null }, { query: 'kril' });
      expect(rowNames(kril)).toEqual(['K&#39;ril Tsutsaroth']);
      expect(counted(kril)).toBe('1 of 71');
      // By a short name, whatever the case and the spaces around it.
      const gwd = render({ list, setup: null }, { query: '  GWD ' });
      expect(rowNames(gwd)).toEqual(['Commander Zilyana', 'General Graardor', 'Kree&#39;arra', 'K&#39;ril Tsutsaroth', 'Nex']);
      expect(counted(gwd)).toBe('5 of 71');
      // The count stands inside the list, in front of its rows, so a search replaces it with them.
      expect(gwd).toContain('<div class="boss-list" id="boss-list"><div class="boss-count" role="status">5 of 71</div><div class="boss-grid"><section class="boss-card');
    });

    it('combines with the filters and keeps the order chosen', () => {
      const list = bossList();
      const filter = { state: 'locked', tier: 'Elite', noKills: true };

      const both = render({ list, setup: null }, { query: 'gwd', filter });
      expect(rowNames(both)).toEqual(['General Graardor', 'Kree&#39;arra']);
      expect(counted(both)).toBe('2 of 71');
      expect(rowNames(render({ list, setup: null }, { query: 'bandos', filter }))).toEqual(['General Graardor']);

      // The raids by difficulty: the tiers they stand under, and each row once.
      const raids = render({ list, setup: null, sort: 'tier' }, { query: 'raids' });
      expect([...raids.matchAll(/<h3 class="boss-not-yet">([^<]*)<\/h3>/g)].map((match) => match[1])).toEqual(['Master', 'Grandmaster']);
      expect(rowNames(raids)).toEqual([
        'Chambers of Xeric',
        'Theatre of Blood',
        'Tombs of Amascut',
        'Chambers of Xeric: Challenge Mode',
        'Theatre of Blood: Hard Mode',
        'Tombs of Amascut: Expert Mode',
      ]);
    });

    it('says so when the search finds nothing, with the way to take it back', () => {
      const list = bossList();
      const clear = '<div class="empty-action"><button type="button" class="btn" data-action="boss-search-clear">Clear search</button></div>';

      const none = render({ list, setup: null }, { query: 'no such boss' });
      expect(counted(none)).toBe('0 of 71');
      expect(none).toContain(`<div class="empty-title">No boss matches</div><div class="empty-desc">Nothing was found for &quot;no such boss&quot;.</div>${clear}`);
      expect(none).not.toContain('boss-row');
      // The box still holds the text, and the filters are still there to be changed.
      expect(none).toContain(`${BOX}no such boss"></div>`);
      expect(none).toContain('data-action="boss-state"');

      // Found by the search but left out by a filter: the message names both.
      const filtered = render({ list, setup: null }, { query: 'vorkath', filter: { tier: 'Easy' } });
      expect(filtered).toContain(`<div class="empty-desc">Nothing was found for &quot;vorkath&quot; with the filters above.</div>${clear}`);
      // Filters alone that leave nothing have nothing to clear here.
      const filters = render({ list: listWith(fourRows()), setup: null }, { filter: { state: 'ready', tier: 'Easy' } });
      expect(filters).toContain('<div class="empty-desc">No boss of the list matches the filters above.</div></div>');
      expect(filters).not.toContain('boss-search-clear');
      expect(counted(filters)).toBe('0 of 4');
      // An empty list has no count and no search result.
      expect(counted(render({ list: listWith([]), setup: null }, { query: 'vorkath' }))).toBeUndefined();
    });

    it('typing replaces the list only, so the box keeps the focus and the caret', () => {
      const list = bossList();
      const ctx = fakeContext(vi, { data: { list, setup: null, sort: 'name' }, state: { filter: { state: 'locked' } } });

      bosses.inputs['boss-search'](ctx, 'g');
      bosses.inputs['boss-search'](ctx, 'gw');
      bosses.inputs['boss-search'](ctx, 'gwd');

      expect(ctx.state.query).toBe('gwd');
      // The filters stay what they were.
      expect(ctx.state.filter).toEqual({ state: 'locked' });
      expect(ctx.reload).not.toHaveBeenCalled();
      expect(ctx.navigate).not.toHaveBeenCalled();
      expect(ctx.patch).toHaveBeenCalledTimes(3);
      expect(ctx.patch.mock.calls.every(([selector]) => selector === '#boss-list')).toBe(true);
      // The bar the box stands in stays in sight, so the list may be scrolled far down while
      // the user types: the rows that are found are shown from the first one.
      expect(ctx.patch.mock.calls.every((call) => call[2] === true)).toBe(true);
      const patched = toString(ctx.patch.mock.calls[2][1]);
      expect(rowNames(patched)).toEqual(['Commander Zilyana', 'General Graardor', 'Kree&#39;arra']);
      expect(counted(patched)).toBe('3 of 71');
      // What is patched is the inside of the element the view renders with that id, so a list
      // that is loaded again behind the box shows the same rows.
      expect(render({ list, setup: null, sort: 'name' }, ctx.state)).toContain(`<div class="boss-list" id="boss-list">${patched}</div>`);
      expect(render({ list, setup: null, sort: 'name' }, ctx.state)).toContain(`${BOX}gwd"></div>`);
    });

    it('an emptied box shows every row again, as Escape leaves it', () => {
      const ctx = fakeContext(vi, { data: { list: bossList(), setup: null }, state: { query: 'kril' } });

      bosses.inputs['boss-search'](ctx, '');

      expect(ctx.state.query).toBe('');
      expect(counted(toString(ctx.patch.mock.calls[0][1]))).toBe('71 of 71');
      // The box is a search field: that is what makes Escape empty it.
      expect(render({ list: bossList(), setup: null })).toMatch(/<input type="search"[^>]*data-input="boss-search"/);
    });

    it('keeps what is typed before the list has arrived, and takes only text', () => {
      const early = fakeContext(vi, { data: null });
      bosses.inputs['boss-search'](early, 'vork');
      expect(early.state.query).toBe('vork');
      expect(early.patch).not.toHaveBeenCalled();

      const ctx = fakeContext(vi, { data: { list: bossList(), setup: null }, state: { query: 'vork' } });
      bosses.inputs['boss-search'](ctx, true);
      expect(ctx.state.query).toBe('');
    });

    it('"Clear search" empties the box and shows every row the filters leave', () => {
      const list = bossList();
      const ctx = fakeContext(vi, { data: { list, setup: null, sort: 'state' }, state: { query: 'no such boss', filter: { state: 'locked' } } });

      bosses.actions['boss-search-clear'](ctx, {});

      expect(ctx.state.query).toBe('');
      expect(ctx.state.filter).toEqual({ state: 'locked' });
      expect(ctx.reload).not.toHaveBeenCalled();
      // The box stands outside the list: both are written anew, the list from its first row.
      expect(ctx.patch.mock.calls.map(([selector]) => selector)).toEqual(['#boss-search', '#boss-list']);
      expect(ctx.patch.mock.calls.map((call) => call[2] === true)).toEqual([false, true]);
      const [[, box], [, rows]] = ctx.patch.mock.calls;
      expect(render({ list, setup: null, sort: 'state' }, ctx.state)).toContain(`<div class="boss-search" id="boss-search">${toString(box)}</div>`);
      expect(toString(box)).toContain('value=""');
      expect(counted(toString(rows))).toBe('15 of 71');
      expect(render({ list, setup: null, sort: 'state' }, ctx.state)).toContain(`<div class="boss-list" id="boss-list">${toString(rows)}</div>`);
      // The button that was pressed went with the list: the focus is put into the box, after
      // both were written, so the next name can be typed at once.
      expect(ctx.focus.mock.calls).toEqual([['[data-input="boss-search"]']]);
      expect(ctx.focus.mock.invocationCallOrder[0]).toBeGreaterThan(Math.max(...ctx.patch.mock.invocationCallOrder));
      expect(toString(box)).toContain('data-input="boss-search"');
    });

    it('typing and the filters behind "Filters" move the focus nowhere', () => {
      const ctx = fakeContext(vi, { data: { list: bossList(), setup: null, sort: 'name' } });

      bosses.inputs['boss-search'](ctx, 'vork');
      bosses.inputs['boss-tier'](ctx, 'Hard');
      bosses.inputs['boss-no-kills'](ctx, true);

      expect(ctx.focus).not.toHaveBeenCalled();
    });

    it('puts the rows a word of whose name the search begins in front of those it finds inside a word', () => {
      const list = bossList();

      // "sa": Sarachnis and the boss called Sara by its short name, then the names that hold it.
      const sa = rowNames(render({ list, setup: null }, { query: 'sa' }));
      expect(sa).toEqual(['Commander Zilyana', 'Sarachnis', 'Abyssal Sire', 'K&#39;ril Tsutsaroth', 'Phosani&#39;s Nightmare']);
      // Nothing is left out by it: the count is that of the search.
      expect(counted(render({ list, setup: null }, { query: 'sa' }))).toBe('5 of 71');
      // Typing patches the list in the same order.
      const ctx = fakeContext(vi, { data: { list, setup: null, sort: 'name' } });
      bosses.inputs['boss-search'](ctx, 'sa');
      expect(rowNames(toString(ctx.patch.mock.calls[0][1]))).toEqual(sa);
    });

    it('lives for the session and belongs to no account', async () => {
      const state = { accountId: 'a1', open: 'vorkath', query: 'vork', filter: { state: 'ready' } };

      await bosses.load(fakeApi(bossList({ accountId: 'a2' })), state);

      expect(state).toEqual({ accountId: 'a2', query: 'vork', filter: { state: 'ready' } });
      // Opening a boss and going back leaves it in the box.
      const ctx = fakeContext(vi, { api: fakeApi(bossList()), state: { query: 'vork' }, data: { list: bossList(), setup: null } });
      await bosses.actions['open-boss'](ctx, { boss: 'vorkath' });
      await bosses.actions['close-boss'](ctx, {});
      expect(ctx.state.query).toBe('vork');
    });

    it('escapes what is typed', () => {
      const markup = render({ list: bossList(), setup: null }, { query: HOSTILE });

      expect(markup).not.toContain(HOSTILE);
      expect(markup).toContain(`value="${HOSTILE_ESCAPED}"`);
      expect(markup).toContain(`Nothing was found for &quot;${HOSTILE_ESCAPED}&quot;.`);
    });
  });

  describe('the order switch', () => {
    const buttons = (markup) =>
      [...markup.matchAll(/<button type="button" class="setup-seg" id="boss-sort-([a-z]+)" data-action="boss-sort" data-sort="([a-z]+)" aria-pressed="(true|false)">([^<]*)<\/button>/g)].map(
        (match) => [match[1], match[2], match[4], match[3] === 'true'],
      );

    it('offers A-Z, Difficulty and Readiness, with the one in effect pressed', () => {
      const list = bossList();

      expect(buttons(render({ list, setup: null }))).toEqual([
        ['name', 'name', 'A-Z', true],
        ['tier', 'tier', 'Difficulty', false],
        ['state', 'state', 'Readiness', false],
      ]);
      expect(buttons(render({ list, setup: null, sort: 'tier' })).map((button) => button[3])).toEqual([false, true, false]);
      expect(buttons(render({ list, setup: null, sort: 'state' })).map((button) => button[3])).toEqual([false, false, true]);
      // An order the app does not have is A to Z, as the list then is.
      expect(buttons(render({ list, setup: null, sort: 'kills' })).map((button) => button[3])).toEqual([true, false, false]);
      // The label stands in front of the track, not in it: it is no position of the switch.
      expect(render({ list, setup: null })).toContain(
        '<div class="boss-sort" role="group" aria-label="Order of the list"><span class="boss-sort-label">Sort</span><div class="boss-sort-track"><button type="button" class="setup-seg" id="boss-sort-name"',
      );
      expect(render({ list, setup: null })).toMatch(/data-sort="state" aria-pressed="false">Readiness<\/button><\/div><\/div>/);
      // The switch belongs to the list: a boss that is open shows none.
      expect(render({ list, setup: setupView('bank') }, { open: 'vorkath' })).not.toContain('boss-sort');
    });

    it('boss-sort stores the order as a setting of the app and loads the list again', async () => {
      const api = fakeApi(bossList());
      const ctx = fakeContext(vi, { api, state: { query: 'vork', filter: { state: 'ready' } }, data: { list: bossList(), setup: null, sort: 'name' } });

      await bosses.actions['boss-sort'](ctx, { sort: 'state' });

      expect(api.settings.set.mock.calls).toEqual([[{ bossSort: 'state' }]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      expect(ctx.patch).not.toHaveBeenCalled();
      // Not a part of the view state: the next load brings it from the settings.
      expect(ctx.state).toEqual({ now: NOW, query: 'vork', filter: { state: 'ready' } });
      expect((await bosses.load(api, {})).sort).toBe('state');

      // From the list as it is on screen then, to each of the other two.
      const next = (sort) => fakeContext(vi, { api, data: { list: bossList(), setup: null, sort } });
      await bosses.actions['boss-sort'](next('state'), { sort: 'tier' });
      await bosses.actions['boss-sort'](next('tier'), { sort: 'name' });
      expect(api.settings.set.mock.calls.slice(1)).toEqual([[{ bossSort: 'tier' }], [{ bossSort: 'name' }]]);
    });

    it('boss-sort does nothing for the order the list is in already', async () => {
      const api = fakeApi(bossList());

      for (const sort of ['name', 'tier', 'state']) {
        const ctx = fakeContext(vi, { api, data: { list: bossList(), setup: null, sort } });
        await bosses.actions['boss-sort'](ctx, { sort });
        expect(ctx.reload, sort).not.toHaveBeenCalled();
      }
      // Data without an order, or with one the app does not have, is shown A to Z.
      for (const data of [{ list: bossList(), setup: null }, { list: bossList(), setup: null, sort: 'kills' }]) {
        const ctx = fakeContext(vi, { api, data });
        await bosses.actions['boss-sort'](ctx, { sort: 'name' });
        expect(ctx.reload).not.toHaveBeenCalled();
      }
      expect(api.settings.set).not.toHaveBeenCalled();

      // Before the list has arrived there is no order to compare with: the choice is stored.
      const early = fakeContext(vi, { api, data: null });
      await bosses.actions['boss-sort'](early, { sort: 'name' });
      expect(api.settings.set.mock.calls).toEqual([[{ bossSort: 'name' }]]);
      expect(early.reload).toHaveBeenCalledTimes(1);
    });

    it('boss-sort stores nothing for an order the app does not have', async () => {
      const ctx = fakeContext(vi, { api: fakeApi(bossList()), data: { list: bossList(), setup: null } });

      for (const sort of ['kills', 'Name', '', undefined, 'constructor']) await bosses.actions['boss-sort'](ctx, { sort });

      expect(ctx.api.settings.set).not.toHaveBeenCalled();
      expect(ctx.reload).not.toHaveBeenCalled();
    });

    it('boss-sort shows the list again and passes the error on when the setting could not be saved', async () => {
      const ctx = fakeContext(vi, { api: fakeApi(bossList()), data: { list: bossList(), setup: null } });
      ctx.api.settings.set.mockRejectedValue(new Error('the settings file could not be written'));

      await expect(bosses.actions['boss-sort'](ctx, { sort: 'tier' })).rejects.toThrow('the settings file could not be written');

      expect(ctx.reload).toHaveBeenCalledTimes(1);
    });
  });

  describe('the detail', () => {
    it('the detail shows one head line, the lists that hold something and the setup panel', () => {
      const bankUnknown = reason('BANK_UNKNOWN');
      const experience = reason('EXPERIENCE', { kc: 310 });
      const list = listWithRow('vorkath', (row) => ({
        ...row,
        state: 'locked',
        stateReason: MISSING,
        blockers: [MISSING],
        unknowns: [NOT_KNOWN, bankUnknown],
        cautions: [SHORT],
        positives: [MET, experience],
      }));

      const markup = render({ list, setup: setupView('bank') }, { open: 'vorkath' });
      const readiness = markup.slice(0, markup.indexOf('<div class="setup-panel'));
      const head = elementAt(markup, markup.indexOf('<section class="card boss-title-card">'));

      // The way back is the crumb of the top bar, not a button of the page.
      expect(markup).not.toContain('All bosses');
      expect(bosses.crumb({ list, setup: null }, { open: 'vorkath' })).toEqual({ label: 'Vorkath', back: 'close-boss' });
      expect(bosses.crumb({ list, setup: null }, {})).toBeNull();
      expect(bosses.crumb({ list: null, setup: null }, { open: 'vorkath' })).toBeNull();
      // The entry of the navigation leads to the list, also while a boss is open (its root,
      // which renderer/index.js merges into the state): nothing of the boss is kept, and the
      // search, the filters and the rows that are open stay.
      const state = { open: 'vorkath', expanded: { weapon: true }, inventoryTab: 1, query: 'vork', filter: { state: 'ready' }, more: { vorkath: true } };
      Object.assign(state, bosses.home());
      expect(state).toMatchObject({ open: undefined, expanded: undefined, inventoryTab: undefined, query: 'vork', filter: { state: 'ready' }, more: { vorkath: true } });
      expect(render({ list, setup: null }, state)).toContain('<div class="boss-list" id="boss-list">');
      expect(bosses.crumb({ list, setup: null }, state)).toBeNull();
      expect(head).toContain('<h2 class="boss-title">Vorkath</h2><span class="badge badge-red">Locked</span><span class="boss-tags"><span class="badge badge-blue">Elite</span></span>');
      // The portrait stands before the name, larger than in the list; the name is what is read.
      expect(head).toContain(
        '<section class="card boss-title-card"><div class="boss-detail-title-row"><span class="boss-portrait boss-portrait-head" aria-hidden="true"><img class="boss-portrait-img" ' +
          'src="https://oldschool.runescape.wiki/images/thumb/Vorkath.png/128px-Vorkath.png" data-full="https://oldschool.runescape.wiki/images/Vorkath.png" ' +
          'alt="" width="64" height="64" loading="lazy" decoding="async"><span class="boss-initials">V</span></span><h2 class="boss-title">Vorkath</h2>',
      );
      // What is known of the boss are figures of the line; their sentences stand in full below,
      // where they are read and reached with the keyboard, and not again on a card.
      expect(head).toContain('<span class="boss-fact boss-fact-kc"><span class="boss-fact-label">KC</span>310</span>');
      expect(head).toContain('<span class="boss-fact boss-fact-gp"><span class="boss-fact-label">GP</span>4.18M/h</span>');
      expect(head).not.toContain('data-tip');
      expect(readiness).not.toContain('class="tip"');
      expect(head).toContain('data-action="open-external" data-url="https://oldschool.runescape.wiki/w/Money_making_guide/Killing_Vorkath_(Dragon_hunter_lance)">Guide</button>');
      expect(head).toContain('data-action="open-external" data-url="https://oldschool.runescape.wiki/w/Vorkath">Wiki</button>');
      expect(sentencesIn(head)).toEqual([]);
      // The card: what is known of the boss in full, then the lists, each under the heading a
      // player reads, in the order of what stops first. The kill count is said once.
      const cardOfLists = elementAt(markup, markup.indexOf('<section class="card boss-readiness">'));
      expect([...cardOfLists.matchAll(/<div class="boss-group-title">([^<]*)<\/div>/g)].map((match) => match[1])).toEqual(['Missing', 'Unknown', 'Watch out', 'In your favour']);
      expect(sentencesIn(cardOfLists)).toEqual([
        sentence(experience),
        'Wiki guide rate: 4.18M gp per hour with the guide&#39;s own setup.',
        sentence(MISSING),
        sentence(NOT_KNOWN),
        sentence(bankUnknown),
        sentence(SHORT),
        sentence(MET),
      ]);
      expect(cardOfLists.indexOf('<div class="boss-lines">')).toBe(cardOfLists.indexOf('>') + 1);
      // The way to the guide is the button of the head; the card does not offer it again.
      expect(cardOfLists).not.toContain('Wiki guide</button>');
      expect(head).toContain('<span class="brs-item met">Ranged <strong>80</strong> <span class="brs-has">(86)</span></span>');
      // The levels stand in the title card, the lists are not laid out with them.
      expect(head).toContain('<div class="boss-rec-stats">');
      expect(cardOfLists).not.toContain('boss-rec-stats');
      // The setup of the boss, in the panel, drawn as the wiki draws it: the weapon in its slot.
      expect(count(markup, '<div class="setup-panel')).toBe(1);
      expect(markup).toContain('id="doll-weapon"');
      // The list is not on screen with it.
      expect(markup).not.toContain('boss-list');
      expect(markup).not.toContain('data-input=');
      expect(markup).not.toContain('boss-row');
    });

    it('the head shows the wiki\'s picture, else RuneLite\'s icon twice its size, else the initials', () => {
      const ICONS = 'bundle/assets/boss-icons/';
      useBossIcons(Object.fromEntries(BOSS_ICON_FILES.map((file) => [file, `${ICONS}${file}`])));
      try {
        const list = bossList();
        const headOf = (markup) => markup.slice(markup.indexOf('<section class="card boss-title-card">'), markup.indexOf('</h2>') + '</h2>'.length);
        const raid = headOf(render({ list, setup: withoutSetup('theatre-of-blood', 'Theatre of Blood') }, { open: 'theatre-of-blood' }));
        const vetion = headOf(render({ list, setup: withoutSetup('vetion', "Vet'ion") }, { open: 'vetion' }));

        // A raid now shows a representative model of the wiki (the Theatre's is Verzik Vitur),
        // with RuneLite's icon of the raid waiting behind it where the wiki does not serve it.
        expect(raid).toContain(
          '<span class="boss-portrait boss-portrait-head" aria-hidden="true"><img class="boss-portrait-img" src="https://oldschool.runescape.wiki/images/thumb/Verzik_Vitur.png/128px-Verzik_Vitur.png" ',
        );
        expect(raid).toContain(
          `<img class="boss-icon" src="${ICONS}theatre_of_blood.png" alt="" width="48" height="44" loading="lazy" decoding="async"><span class="boss-initials">TB</span></span><h2 class="boss-title">Theatre of Blood</h2>`,
        );
        // Vet'ion has a picture of his own, not the one of Calvar'ion, whose row on the page he
        // shares; RuneLite's icon waits behind it.
        expect(vetion).toContain(
          '<span class="boss-portrait boss-portrait-head" aria-hidden="true"><img class="boss-portrait-img" src="https://oldschool.runescape.wiki/images/thumb/Vet&#39;ion.png/128px-Vet&#39;ion.png" ',
        );
        expect(vetion).toContain(`<img class="boss-icon" src="${ICONS}vetion.png" alt="" width="48" height="44" loading="lazy" decoding="async"><span class="boss-initials">V</span></span><h2 class="boss-title">Vet&#39;ion</h2>`);
        expect(vetion).not.toContain('Calvar');

        // A boss whose row names no picture (image is null): RuneLite's icon of it takes the
        // place, at twice its size, and nothing is asked of the wiki.
        const iconOnly = headOf(render({ list: listWith([bossRow('theatre-of-blood', 'ready', { name: 'Theatre of Blood', image: null })]), setup: withoutSetup('theatre-of-blood', 'Theatre of Blood') }, { open: 'theatre-of-blood' }));
        expect(iconOnly).toContain(
          `<span class="boss-portrait boss-portrait-head" aria-hidden="true"><img class="boss-icon" src="${ICONS}theatre_of_blood.png" alt="" width="48" height="44" loading="lazy" decoding="async"><span class="boss-initials">TB</span></span>`,
        );
        expect(iconOnly).not.toContain('oldschool.runescape.wiki');

        // A boss with neither: its initials on the same tile, and nothing is asked for.
        const yama = headOf(render({ list: listWith([bossRow('yama', 'ready', { name: 'Yama', image: null })]), setup: withoutSetup('yama', 'Yama') }, { open: 'yama' }));
        expect(yama).toContain('<span class="boss-portrait boss-portrait-head boss-portrait-none" aria-hidden="true"><span class="boss-initials">Y</span></span><h2 class="boss-title">Yama</h2>');
        expect(yama).not.toContain('<img');
      } finally {
        useBossIcons({});
      }
    });

    it('shows only the lists that hold something; for a ready boss what speaks for it is one line that opens', () => {
      const list = listWith([bossRow('ready-boss', 'ready', { name: 'Ready Boss' })]);
      const titles = (markup) => [...markup.matchAll(/<div class="boss-group-title">([^<]*)<\/div>/g)].map((match) => match[1]);

      const markup = render({ list, setup: withoutSetup('ready-boss', 'Ready Boss') }, { open: 'ready-boss' });
      // No heading over nothing: a ready boss has nothing missing, unknown or to watch out for.
      expect(titles(markup)).toEqual([]);
      expect(markup).not.toContain('None');
      expect(markup).toContain('<div class="fold boss-group boss-positives"><button type="button" class="fold-toggle" id="fold-positives" data-action="fold" data-fold="positives" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>In your favour (1)</button></div>');
      expect(sentencesIn(markup)).not.toContain(sentence(MET));
      // Opened, it says it in full; the choice holds for every boss, for the session.
      const open = render({ list, setup: withoutSetup('ready-boss', 'Ready Boss') }, { open: 'ready-boss', shared: { folds: { positives: true } } });
      expect(open).toContain('data-fold="positives" aria-expanded="true">');
      expect(sentencesIn(open)).toContain(sentence(MET));
      expect(markup).toContain(`<div class="note-box">${NO_GEAR_TABLE}</div>`);

      // A boss that is locked shows what stops it, and what speaks for it in full.
      const locked = listWith([bossRow('obor', 'locked', { name: 'Obor', positives: [MET] })]);
      const lockedMarkup = render({ list: locked, setup: withoutSetup('obor', 'Obor') }, { open: 'obor' });
      expect(titles(lockedMarkup)).toEqual(['Missing', 'In your favour']);
      expect(lockedMarkup).not.toContain('data-fold="positives"');
      // A ready boss says in its card what is known of it: here, that no kill is recorded.
      expect(sentencesIn(elementAt(markup, markup.indexOf('<section class="card boss-readiness">')))).toEqual([sentence(NO_KILLS)]);
      // A boss of which nothing is said has no card.
      const silent = listWith([bossRow('quiet', 'ready', { name: 'Quiet', positives: [], experience: null })]);
      expect(render({ list: silent, setup: withoutSetup('quiet', 'Quiet') }, { open: 'quiet' })).not.toContain('boss-readiness');
    });

    it('draws the setup of the open boss as a tab bar, a framed gear block and an inventory grid', () => {
      const markup = render({ list: bossList(), setup: setupView('bank') }, { open: 'vorkath' });
      // The tab bar is the switch of the setup's mode; its buttons keep their actions.
      expect(markup).toContain('<div class="setup-modes setup-tabs"');
      expect(markup).toContain('data-action="setup-mode"');
      // Gear and inventory stand in one framed block; the pack keeps its 28 slots.
      expect(markup).toContain('<div class="gear-layout"><div class="doll-layout');
      expect(markup).toContain('<div class="inventory-grid"><div class="inv-pack ');
      expect(markup).toContain('inv-slot');
    });

    it('puts an unlock banner of the state of the boss above the title card', () => {
      const open = (state, extra = {}) => render({ list: listWith([bossRow('obor', state, { name: 'Obor', ...extra })]), setup: withoutSetup('obor', 'Obor') }, { open: 'obor' });
      for (const state of ['locked', 'caution', 'ready']) {
        const markup = open(state);
        expect(markup).toContain(`<div class="unlock-banner ${state}"`);
        expect(markup.indexOf('unlock-banner')).toBeLessThan(markup.indexOf('boss-title-card'));
        expect(markup).toContain('boss-title-card');
      }
      expect(open('locked')).toContain('<span class="ub-title">Not unlocked yet</span>');
      // A state that is not known says nothing.
      expect(open('unknown')).not.toContain('unlock-banner');
      // The list has no banner.
      expect(render({ list: listWith([bossRow('obor', 'locked', { name: 'Obor' })]), setup: null })).not.toContain('unlock-banner');
    });

    it('draws a mechanics list and a mistake list only for a boss that holds such data', () => {
      const open = (extra) => render({ list: listWith([bossRow('obor', 'ready', { name: 'Obor', ...extra })]), setup: withoutSetup('obor', 'Obor') }, { open: 'obor' });
      const bare = open({});
      expect(bare).not.toContain('mechanics-list');
      expect(bare).not.toContain('mechanic-item');
      expect(bare).not.toContain('mistake-list');
      const full = open({ mechanics: [{ name: 'Fire wall', text: 'Step out of it.', danger: 'high' }], mistakes: ['Standing still'] });
      expect(full).toContain('<div class="mechanics-list">');
      expect(full).toContain('class="mechanic-item mech-danger high"');
      expect(full).toContain('Fire wall');
      expect(full).toContain('<div class="mistake-list">');
      expect(full).toContain('Standing still');
      expect(open({ mechanics: [], mistakes: [] })).not.toContain('mechanics-list');
    });

    it('hands the panel the rows that are expanded and the inventory that is chosen', () => {
      const data = { list: bossList(), setup: setupView('bank') };

      const closed = render(data, { open: 'vorkath' });
      const open = render(data, { open: 'vorkath', expanded: { weapon: true } });

      expect(closed).not.toContain('data-action="setup-unusable"');
      expect(open).toContain('data-action="setup-unusable"');
      expect(open).toContain('data-action="setup-toggle" data-slot="weapon" aria-expanded="true">Hide</button>');
    });

    it('a boss without a gear table says so', () => {
      const list = bossList();
      const markup = render({ list, setup: withoutSetup('giant-mole', 'Giant Mole') }, { open: 'giant-mole' });

      expect(markup).toContain('<h2 class="boss-title">Giant Mole</h2>');
      expect(markup).toContain(`<div class="note-box">${NO_GEAR_TABLE}</div>`);
      expect(markup).not.toContain('setup-panel');
      // Not the notice about data that has not arrived: nothing is missing.
      expect(markup).not.toContain(NO_SETUP_DATA);
      // The Giant Mole asks for a spade; bank, inventory and worn items are known and hold none.
      expect(sentencesIn(markup)).toContain('Spade: not found in your synced bank.');
      expect(sentencesIn(markup)).toContain(sentence(NOT_FOUND));
      expect(sentencesIn(markup)).not.toContain(sentence(MISSING));
    });

    it('does not say that the wiki has no gear table while the gear tables are not downloaded', () => {
      const missing = ['gear-tables', 'prices'];
      const list = bossList({ missing: ['gear-tables'] });
      list.rows = list.rows.map((row) => ({ ...row, hasSetup: false }));

      const markup = render({ list, setup: withoutSetup('vorkath', 'Vorkath', missing) }, { open: 'vorkath' });

      expect(markup).not.toContain(NO_GEAR_TABLE);
      expect(markup).toContain(`${NO_SETUP_DATA} Check the connection, then use Update wiki data under Settings. Not downloaded yet: Wiki gear tables, Grand Exchange prices.`);
      expect(markup).toContain('Some wiki data is not downloaded yet: Wiki gear tables.');
    });

    it('bank unknown shows the switch to Recommended', () => {
      const bankUnknown = reason('BANK_UNKNOWN');
      const row = bossRow('vorkath', 'unknown', { name: 'Vorkath', hasSetup: true, unknowns: [NOT_KNOWN, bankUnknown] });
      const list = listWith([row], { bank: { known: false, at: null, source: null } });

      const markup = render({ list, setup: setupView('bankUnknown') }, { open: 'vorkath' });

      expect(count(markup, '<div class="setup-panel')).toBe(1);
      expect(markup).toContain(`<button type="button" class="btn btn-sm" data-action="setup-mode" data-mode="recommended">${TO_RECOMMENDED}</button>`);
      // Said by the row and by the setup; nothing is shown as if the bank had been looked at.
      expect(count(markup, sentence(bankUnknown))).toBe(2);
      expect(markup).not.toContain('id="setup-slot-');
      expect(markup).not.toContain('id="doll-');
      expect(markup).not.toContain('not found');
      expect(markup).not.toContain('chip-row');
    });

    it("draws the panel only for a setup of the list's account", () => {
      const list = bossList();
      const other = { ...setupView('bank'), accountId: 'rsn:iron tester' };

      const markup = render({ list, setup: other }, { open: 'vorkath' });

      expect(markup).toContain('<h2 class="boss-title">Vorkath</h2>');
      expect(markup).not.toContain('setup-panel');
      expect(markup).not.toContain(NO_GEAR_TABLE);
    });

    it('draws the panel only for a setup of the boss that is open', () => {
      const markup = render({ list: bossList(), setup: setupView('bank') }, { open: 'zulrah' });

      expect(markup).toContain('<h2 class="boss-title">Zulrah</h2>');
      expect(markup).not.toContain('setup-panel');
    });

    it('says so when the setup of the boss could not be built', () => {
      const markup = render({ list: bossList(), setup: null, setupFailed: true }, { open: 'vorkath' });

      expect(markup).toContain(
        '<div class="note-box">The setup of this boss could not be shown because of an error in GearScape. The rest of the page is not affected.</div>',
      );
      // The boss itself is on screen, and so is the way back to the list, in the top bar.
      expect(markup).toContain('<h2 class="boss-title">Vorkath</h2>');
      expect(bosses.crumb({ list: bossList(), setup: null, setupFailed: true }, { open: 'vorkath' })).toEqual({ label: 'Vorkath', back: 'close-boss' });
      expect(sentencesIn(markup)).toContain(sentence(NOT_KNOWN));
      expect(markup).not.toContain('setup-panel');
      // The list says nothing of it.
      expect(render({ list: bossList(), setup: null, setupFailed: true })).toBe(render({ list: bossList(), setup: null }));
    });

    it('shows the boss without a panel while its setup has not arrived', () => {
      const markup = render({ list: bossList(), setup: null }, { open: 'vorkath' });

      expect(markup).toContain('<h2 class="boss-title">Vorkath</h2>');
      expect(markup).not.toContain('setup-panel');
      expect(markup).not.toContain(NO_GEAR_TABLE);
    });

    it('bosses view: the page of a boss draws the set tabs of its setup under More setups, the count on their base and the switches GearScape adds', () => {
      // The set alternative plan, 5.6: the Bosses view draws the one setup panel, so its strip, its
      // count and its marks stand here as setupPanel draws them.
      const state = { open: 'vorkath', shared: { folds: { setups: true } } };
      for (const setup of [setupView('tabs'), setupView('setTab')]) {
        const markup = render({ list: bossList(), setup }, state);
        expect(markup).toContain(toString(setupPanel(setup, panelState({ now: NOW, ...state }))));
        expect(markup).toContain('<span class="setup-pick-tabs">+2 setups</span>');
        expect(markup).toContain('<span class="setup-pick-word">full set · made by GearScape</span>');
      }
      expect(render({ list: bossList(), setup: setupView('setTab') }, { open: 'vorkath' })).toMatch(/data-variant="set:void@Vorkath\/Strategies#g0" aria-pressed="true" title="full set · made by GearScape"/);
      // Zulrah's "Void with switches", and a setup of another boss is not drawn.
      const zulrah = render({ list: bossList(), setup: setupView('switchesTab') }, { open: 'zulrah' });
      expect(zulrah).toMatch(/data-variant="switches:void@Zulrah\/Strategies#g0" aria-pressed="true" title="switches · made by GearScape"/);
      expect(zulrah).toContain('<div class="setup-label">Zulrah (hybrid)</div>');
      expect(render({ list: bossList(), setup: setupView('switchesTab') }, { open: 'vorkath' })).not.toContain('setup-panel');
    });

    it('an open key that is not in the list falls back to the list', () => {
      const data = { list: bossList(), setup: setupView('bank') };
      const list = render(data);

      expect(render(data, { open: 'no-such-boss' })).toBe(list);
      expect(render(data, { open: 'constructor' })).toBe(list);
      expect(render(data, { open: { key: 'vorkath' } })).toBe(list);
      expect(list).toContain('id="boss-list"');
      expect(list).not.toContain('setup-panel');
    });
  });

  describe('actions', () => {
    const shown = (state = {}, setup = setupView('bank')) => fakeContext(vi, { api: fakeApi(bossList(), setup), state, data: { list: bossList(), setup } });

    it('open-boss and close-boss change the state and reload', async () => {
      const ctx = shown({ expanded: { weapon: true }, inventoryTab: 1, onTask: { zulrah: true }, filter: { state: 'ready' } });

      await bosses.actions['open-boss'](ctx, { boss: 'vorkath' });

      // The rows that were expanded and the inventory that was chosen belonged to another setup.
      expect(ctx.state).toEqual({ now: NOW, open: 'vorkath', onTask: { zulrah: true }, filter: { state: 'ready' } });
      // Loaded anew through navigate, which shows the view from its top: the boss is not
      // opened at the place the list was scrolled to.
      expect(ctx.navigate).toHaveBeenCalledExactlyOnceWith('bosses');
      expect(ctx.reload).not.toHaveBeenCalled();

      await bosses.actions['close-boss'](ctx, {});

      expect(Object.hasOwn(ctx.state, 'open')).toBe(false);
      expect(ctx.state.onTask).toEqual({ zulrah: true });
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      expect(ctx.navigate).toHaveBeenCalledTimes(1);
    });

    it('open-boss opens only a boss of the list on screen', async () => {
      const ctx = shown();
      const early = fakeContext(vi, { data: null });

      await bosses.actions['open-boss'](ctx, { boss: 'no-such-boss' });
      await bosses.actions['open-boss'](ctx, {});
      // Before the list has arrived there is no boss to open.
      await bosses.actions['open-boss'](early, { boss: 'vorkath' });

      expect(Object.hasOwn(ctx.state, 'open')).toBe(false);
      expect(Object.hasOwn(early.state, 'open')).toBe(false);
      for (const context of [ctx, early]) {
        expect(context.navigate).not.toHaveBeenCalled();
        expect(context.reload).not.toHaveBeenCalled();
      }
    });

    it('setup-mode stores the mode', async () => {
      const ctx = shown({ open: 'vorkath' });

      await bosses.actions['setup-mode'](ctx, { mode: 'recommended' });

      expect(ctx.api.settings.set.mock.calls).toEqual([[{ setupMode: 'recommended' }]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      // The mode is a setting of the app, not a part of the view state.
      expect(ctx.state).toEqual({ now: NOW, open: 'vorkath' });

      await bosses.actions['setup-mode'](ctx, { mode: 'bank' });
      expect(ctx.api.settings.set.mock.calls[1]).toEqual([{ setupMode: 'bank' }]);
    });

    it('setup-mode stores nothing for a mode the app does not have', async () => {
      const ctx = shown({ open: 'vorkath' });

      await bosses.actions['setup-mode'](ctx, { mode: 'cheapest' });
      await bosses.actions['setup-mode'](ctx, {});

      expect(ctx.api.settings.set).not.toHaveBeenCalled();
      expect(ctx.reload).not.toHaveBeenCalled();
    });

    it('setup-mode shows the view again and passes the error on when the setting could not be saved', async () => {
      const ctx = shown({ open: 'vorkath' });
      ctx.api.settings.set.mockRejectedValue(new Error('the settings file could not be written'));

      await expect(bosses.actions['setup-mode'](ctx, { mode: 'recommended' })).rejects.toThrow('the settings file could not be written');

      expect(ctx.reload).toHaveBeenCalledTimes(1);
    });

    it('setup-variant stores the choice under boss:<key> and keeps nothing in the state', async () => {
      const ctx = shown({ open: 'vorkath', expanded: { weapon: true }, inventoryTab: 1, onTask: { vorkath: true } });

      await bosses.actions['setup-variant'](ctx, { variant: 'Vorkath/Strategies#g1' });

      expect(ctx.api.setup.choose.mock.calls).toEqual([['boss:vorkath', 'Vorkath/Strategies#g1', ACCOUNT]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      // The choice lives with the account. The view remembers no variant, and the rows that
      // were expanded belonged to the setup before.
      expect(ctx.state).toEqual({ now: NOW, open: 'vorkath', onTask: { vorkath: true } });
      expect(JSON.stringify(ctx.state)).not.toContain('Strategies');
    });

    it('setup-variant does nothing without an open boss or without a variant', async () => {
      const closed = shown();
      const open = shown({ open: 'vorkath' });

      await bosses.actions['setup-variant'](closed, { variant: 'Vorkath/Strategies#g1' });
      await bosses.actions['setup-variant'](open, {});
      await bosses.actions['setup-variant'](open, { variant: '' });

      expect(closed.api.setup.choose).not.toHaveBeenCalled();
      expect(open.api.setup.choose).not.toHaveBeenCalled();
      expect(closed.reload).not.toHaveBeenCalled();
      expect(open.reload).not.toHaveBeenCalled();
    });

    it('bosses view: a stored variant and an "I can\'t use this" mark name the account the setup was shown for', async () => {
      // The setup on screen was built for one account. If another became the active one since,
      // the main process must be able to tell: the call names the account of the setup, not
      // whichever account the view or the list knows of.
      const setup = { ...setupView('bank'), accountId: 'rsn:iron tester', unusable: [4151] };
      const ctx = shown({ open: 'vorkath', accountId: ACCOUNT }, setup);

      await bosses.actions['setup-variant'](ctx, { variant: 'Vorkath/Strategies#g1' });
      await bosses.actions['setup-unusable'](ctx, { item: '9185' });

      expect(ctx.api.setup.choose.mock.calls).toEqual([['boss:vorkath', 'Vorkath/Strategies#g1', 'rsn:iron tester']]);
      expect(ctx.api.account.setManual.mock.calls).toEqual([[{ unusable: [4151, 9185] }, 'rsn:iron tester']]);
      expect(bossList().accountId).toBe(ACCOUNT);
    });

    it('setup-variant and setup-unusable store nothing while no setup of an account is on screen', async () => {
      const list = bossList();
      const contexts = [null, undefined, { ...setupView('bank'), accountId: null }, { ...setupView('bank'), accountId: '' }, { ...setupView('bank'), accountId: 7 }]
        .map((setup) => fakeContext(vi, { api: fakeApi(list), state: { open: 'vorkath' }, data: { list, setup } }));

      for (const ctx of contexts) {
        await bosses.actions['setup-variant'](ctx, { variant: 'Vorkath/Strategies#g1' });
        await bosses.actions['setup-unusable'](ctx, { item: '9185' });

        expect(ctx.api.setup.choose).not.toHaveBeenCalled();
        expect(ctx.api.account.setManual).not.toHaveBeenCalled();
        expect(ctx.reload).not.toHaveBeenCalled();
      }
    });

    it('setup-unusable appends the id once', async () => {
      const setup = { ...setupView('bank'), unusable: [4151, 11785] };
      const ctx = shown({ open: 'vorkath' }, setup);

      await bosses.actions['setup-unusable'](ctx, { item: '9185' });

      expect(ctx.api.account.setManual.mock.calls).toEqual([[{ unusable: [4151, 11785, 9185] }, ACCOUNT]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      // The list the main process sent is not changed.
      expect(setup.unusable).toEqual([4151, 11785]);

      // An item that is marked already is not marked again.
      await bosses.actions['setup-unusable'](ctx, { item: '4151' });
      expect(ctx.api.account.setManual).toHaveBeenCalledTimes(1);
      expect(ctx.reload).toHaveBeenCalledTimes(2);
    });

    it('setup-unusable marks nothing for what is no item id, or without a setup', async () => {
      const ctx = shown({ open: 'vorkath' });
      const noSetup = fakeContext(vi, { api: fakeApi(bossList()), state: { open: 'vorkath' }, data: { list: bossList(), setup: null } });

      for (const item of ['', 'weapon', '-1', '1.5', undefined]) await bosses.actions['setup-unusable'](ctx, { item });
      await bosses.actions['setup-unusable'](noSetup, { item: '9185' });

      expect(ctx.api.account.setManual).not.toHaveBeenCalled();
      expect(noSetup.api.account.setManual).not.toHaveBeenCalled();
    });

    it('setup-on-task flips the switch for the open boss only', async () => {
      const ctx = shown({ open: 'vorkath', onTask: { zulrah: true } });

      await bosses.actions['setup-on-task'](ctx, {});
      expect(ctx.state.onTask).toEqual({ zulrah: true, vorkath: true });
      expect(ctx.reload).toHaveBeenCalledTimes(1);

      await bosses.actions['setup-on-task'](ctx, {});
      expect(ctx.state.onTask).toEqual({ zulrah: true });
      expect(ctx.reload).toHaveBeenCalledTimes(2);

      // Without an open boss there is no switch to flip.
      const closed = shown({ onTask: { zulrah: true } });
      await bosses.actions['setup-on-task'](closed, {});
      expect(closed.state.onTask).toEqual({ zulrah: true });
      expect(closed.reload).not.toHaveBeenCalled();
    });

    it('setup-on-task starts the map when the state has none', async () => {
      const ctx = shown({ open: 'vorkath' });

      await bosses.actions['setup-on-task'](ctx, {});

      expect(ctx.state.onTask).toEqual({ vorkath: true });
    });

    it("bosses view: setup-risk saves the list with the boss's id and reloads", async () => {
      const list = wildernessBossList();
      const vetion = wildernessSetupViewFor('vetion');
      const context = (setup, stored, open = 'vetion') => fakeContext(vi, { api: fakeApi(list, setup, stored), state: { open }, data: { list, setup } });

      // The switch is drawn on the page of the boss, and keeps the focus by its id.
      expect(render({ list, setup: vetion }, { open: 'vetion' })).toContain('<button type="button" class="setup-seg" id="setup-risk-switch" data-action="setup-risk" aria-pressed="true">');
      // On: the boss's id is stored among those whose switch is off, beside the others.
      const ctx = context(vetion, { wildernessRiskOff: ['boss:callisto'] });
      await bosses.actions['setup-risk'](ctx, {});
      expect(ctx.api.settings.set.mock.calls).toEqual([[{ wildernessRiskOff: ['boss:callisto', 'boss:vetion'] }]]);
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      // A setting of the app, not a part of the view state.
      expect(ctx.state).toEqual({ now: NOW, open: 'vetion' });
      // Off: it is taken out again.
      const off = context(wildernessSetupViewFor('vetion', { on: false }), { wildernessRiskOff: ['boss:vetion'] });
      await bosses.actions['setup-risk'](off, {});
      expect(off.api.settings.set.mock.calls).toEqual([[{ wildernessRiskOff: [] }]]);
      // Nothing while the setup on screen is not the open boss's, or has no risk, or no boss is open.
      for (const quiet of [context(vetion, {}, 'callisto'), context(setupView('bank'), {}, 'vorkath'), context(vetion, {}, null)]) {
        await bosses.actions['setup-risk'](quiet, {});
        expect(quiet.api.settings.set).not.toHaveBeenCalled();
        expect(quiet.reload).not.toHaveBeenCalled();
      }
      // The view is shown again when the setting could not be saved, and the error is passed on.
      const failing = context(vetion, {});
      failing.api.settings.set.mockRejectedValue(new Error('the settings file could not be written'));
      await expect(bosses.actions['setup-risk'](failing, {})).rejects.toThrow('the settings file could not be written');
      expect(failing.reload).toHaveBeenCalledTimes(1);
    });

    it('setup-toggle and setup-inventory change the state', async () => {
      const ctx = shown({ open: 'vorkath' });

      await bosses.actions['setup-toggle'](ctx, { slot: 'weapon' });
      expect(ctx.state.expanded).toEqual({ weapon: true });
      await bosses.actions['setup-toggle'](ctx, { slot: 'head' });
      expect(ctx.state.expanded).toEqual({ weapon: true, head: true });
      await bosses.actions['setup-toggle'](ctx, { slot: 'weapon' });
      expect(ctx.state.expanded).toEqual({ weapon: false, head: true });
      expect(ctx.reload).toHaveBeenCalledTimes(3);

      await bosses.actions['setup-inventory'](ctx, { index: '1' });
      expect(ctx.state.inventoryTab).toBe(1);
      expect(ctx.reload).toHaveBeenCalledTimes(4);
    });

    it('setup-toggle and setup-inventory take only a slot of a gear table and a whole number', async () => {
      const ctx = shown({ open: 'vorkath', expanded: { weapon: true }, inventoryTab: 1 });

      for (const slot of ['__proto__', 'constructor', '2h', 'pocket', '', undefined]) await bosses.actions['setup-toggle'](ctx, { slot });
      for (const index of ['', 'second', '-1', '1.5', undefined]) await bosses.actions['setup-inventory'](ctx, { index });

      expect(ctx.state.expanded).toEqual({ weapon: true });
      expect(ctx.state.inventoryTab).toBe(1);
      expect(ctx.reload).not.toHaveBeenCalled();
    });
  });

  describe('smoke', () => {
    // The steps say in the log what they did not see; here the boss opened has no Getting there.
    let logged;
    beforeEach(() => {
      logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => logged.mockRestore());

    // A context as renderer/index.js hands it out: reload and navigate both load the view
    // again and render it. `reload` counts both. seen() looks at what was rendered last.
    function live(api) {
      const on = { state: { now: NOW }, data: null };
      const markups = [];
      const reload = vi.fn(async () => {
        on.data = await bosses.load(api, on.state);
        markups.push(toString(bosses.render(on.data, on.state)));
      });
      const navigate = (id) => (id === 'bosses' ? reload() : Promise.reject(new Error(`the smoke steps left the view for "${id}"`)));
      const patch = vi.fn(() => true);
      const focus = vi.fn(() => true);
      const seen = vi.fn((selector) => seenIn(markups.at(-1), selector));
      const getContext = vi.fn(() => ({ api, state: on.state, data: on.data, navigate, reload, patch, focus, seen }));
      return { on, markups, reload, patch, focus, seen, getContext };
    }

    it('smoke opens one setup in both modes, then searches the list and shows it in every order', async () => {
      const list = bossList();
      // The first row with a setup, in the order the main process sends the list in.
      const first = list.rows.find((row) => row.hasSetup);
      const api = fakeApi(list, (mode) => setupViewFor(first.key, { mode }));
      const { on, markups, reload, patch, focus, getContext } = live(api);
      await reload();

      await bosses.smoke(getContext);

      // The boss has no Getting there here: the steps say so in one line, and go on.
      expect(logged.mock.calls).toEqual([['The smoke steps of Getting there failed: the page of the boss "K\'ril Tsutsaroth" shows no way']]);
      expect(first.key).toBe('kril-tsutsaroth');
      // The steps of the setup first, as they always were; what the search and the order add
      // comes after them.
      expect(api.settings.set.mock.calls).toEqual([
        [{ setupMode: 'bank' }],
        [{ setupMode: 'recommended' }],
        [{ setupMode: 'bank' }],
        [{ bossSort: 'tier' }],
        [{ bossSort: 'state' }],
        [{ bossSort: 'name' }],
      ]);
      // The star on then off the first boss goes to the per-account favourites, not the settings.
      expect(api.playstyle.setFavourites.mock.calls).toEqual([[['kril-tsutsaroth'], list.accountId], [[], list.accountId]]);
      expect(api.setup.get.mock.calls.every((call) => call[0] === 'boss:kril-tsutsaroth' && call[1] === null)).toBe(true);
      // Open, bank mode, the weapon slot opened, Recommended, bank mode again, the full list of
      // slot rows and back, closed; then by difficulty, by readiness, A to Z; then the star on and
      // off the first boss.
      expect(reload).toHaveBeenCalledTimes(14);
      expect(markups[1]).toContain('<h2 class="boss-title">K&#39;ril Tsutsaroth</h2>');
      expect(markups[2]).toContain('id="doll-weapon"');
      expect(markups[3]).toContain('data-action="setup-toggle" data-slot="weapon" aria-expanded="true"');
      // The weapon slot is still open in Recommended: its card is the wiki's list of the slot.
      expect(markups[4]).toContain('<section class="rec-list"><h4 class="setup-sub">Weapon</h4>');
      expect(markups[5]).toContain('id="doll-weapon"');
      expect(markups[6]).toContain('<div class="setup-slots">');
      expect(markups[6]).not.toContain('id="doll-weapon"');
      expect(markups[7]).toContain('id="doll-weapon"');
      expect(markups[7]).not.toContain('<div class="setup-slots">');
      expect(markups[8]).toContain('id="boss-list"');
      expect(markups[8]).toContain('<div class="boss-count" role="status">71 of 71</div>');
      expect(Object.hasOwn(on.state, 'open')).toBe(false);
      // The search for the boss, which finds it alone, and the search taken back.
      expect(patch.mock.calls.map(([selector]) => selector)).toEqual(['#boss-list', '#boss-search', '#boss-list']);
      expect(toString(patch.mock.calls[0][1])).toContain('<div class="boss-count" role="status">1 of 71</div>');
      expect(toString(patch.mock.calls[2][1])).toContain('<div class="boss-count" role="status">71 of 71</div>');
      expect(on.state.query).toBe('');
      expect(focus.mock.calls).toEqual([['[data-input="boss-search"]']]);
      // The search is still in the box while the orders change: the one row stands under its tier.
      expect(markups[9]).toContain('data-sort="tier" aria-pressed="true"');
      expect(markups[9]).toContain('<div class="boss-count" role="status">1 of 71</div><h3 class="boss-not-yet">Hard</h3>');
      expect(markups[10]).toContain('data-sort="state" aria-pressed="true"');
      expect(markups[10]).not.toContain('</h3>');
      expect(markups[11]).toContain('data-sort="name" aria-pressed="true"');
      expect(markups[11]).toContain('value="K&#39;ril Tsutsaroth"');
      // The context is read again after every reload: the data of a step is that of the step before.
      expect(getContext.mock.calls.length).toBeGreaterThanOrEqual(12);
      // The switch is back where it was.
      expect(on.state.shared.setupDetails).toBe(false);
    });

    it('smoke leaves the order of the list as it found it when that was A to Z', async () => {
      const list = bossList();
      const first = list.rows.find((row) => row.hasSetup);
      const api = fakeApi(list, (mode) => setupViewFor(first.key, { mode }));
      const { on, getContext, reload } = live(api);
      await reload();

      await bosses.smoke(getContext);

      expect(on.data.sort).toBe('name');
      expect((await api.settings.get()).bossSort).toBe('name');
    });

    it('smoke does nothing without a setup row', async () => {
      const list = bossList();
      list.rows = list.rows.map((row) => ({ ...row, hasSetup: false }));
      const api = fakeApi(list);
      const { on, reload, getContext } = live(api);
      await reload();

      await bosses.smoke(getContext);

      expect(reload).toHaveBeenCalledTimes(1);
      expect(api.settings.set).not.toHaveBeenCalled();
      expect(api.setup.get).not.toHaveBeenCalled();
      expect(on.state).toEqual({ now: NOW, accountId: ACCOUNT });
      // No boss was opened, so there was no card to see (the first pass, on an empty profile).
      expect(logged).not.toHaveBeenCalled();
    });

    it('smoke does nothing without an account', async () => {
      const api = fakeApi(null);
      const { reload, getContext } = live(api);
      await reload();

      await bosses.smoke(getContext);

      expect(reload).toHaveBeenCalledTimes(1);
      expect(api.settings.set).not.toHaveBeenCalled();
      expect(logged).not.toHaveBeenCalled();
    });

    // The boss list with the six bosses of the Wilderness fixtures, a setup for each of them as the
    // settings make it (the switch off for an activity of wildernessRiskOff), and K'ril
    // Tsutsaroth's for any other boss. wild(view): what the Wilderness setup is answered as. noPrices: why the character gets
    // no prices, null for one that does.
    function wildernessRun(wild = (view) => view, noPrices = null) {
      const list = { ...wildernessBossList(), noPrices };
      const zoned = list.rows.find((row) => row.hasSetup && row.wilderness !== null);
      const other = list.rows.find((row) => row.hasSetup && row.wilderness === null);
      const api = fakeApi(list, (mode, settings, activityId) => (activityId === `boss:${zoned.key}`
        ? wild(wildernessSetupViewFor(zoned.key, { mode, on: !(settings.wildernessRiskOff ?? []).includes(activityId), prices: noPrices === null }))
        : setupViewFor(other.key, { mode })));
      return { list, zoned, other, api, ...live(api) };
    }

    it('bosses view: the smoke steps open the first Wilderness boss in both modes, and flip its switch off and on', async () => {
      const { zoned, other, api, on, markups, reload, seen, getContext } = wildernessRun();
      await reload();
      // The first boss of the list with a setup and a zone; the steps of before open the first one
      // outside the Wilderness, whose Getting there the profile holds.
      expect(zoned.wilderness).not.toBeNull();
      expect(other.key).toBe('kril-tsutsaroth');

      await bosses.smoke(getContext);

      // The page of the Wilderness boss showed what it must: only Getting there of K'ril
      // Tsutsaroth, which this run has none of, is said in the log.
      expect(logged.mock.calls).toEqual([['The smoke steps of Getting there failed: the page of the boss "K\'ril Tsutsaroth" shows no way']]);
      const asked = api.setup.get.mock.calls.map(([activityId]) => activityId);
      expect(asked.filter((id) => id === `boss:${zoned.key}`).length).toBe(6);
      // The switch off, and on again: the activity's id in the list of the switches that are off,
      // then not; the mode set around it.
      const patches = api.settings.set.mock.calls.map(([patch]) => patch);
      expect(patches.slice(3, 8)).toEqual([
        { setupMode: 'bank' },
        { wildernessRiskOff: [`boss:${zoned.key}`] },
        { wildernessRiskOff: [] },
        { setupMode: 'recommended' },
        { setupMode: 'bank' },
      ]);
      // Open, bank mode, off, on, Recommended, bank mode, closed: seven pages after the nine of the
      // steps before (the first page, and the boss outside the Wilderness opened, shown and closed).
      const pages = markups.slice(9, 16);
      expect(pages[1]).toContain('id="setup-risk-switch" data-action="setup-risk" aria-pressed="true"');
      expect(pages[2]).toContain('id="setup-risk-switch" data-action="setup-risk" aria-pressed="false"');
      expect(pages[3]).toContain('id="setup-risk-switch" data-action="setup-risk" aria-pressed="true"');
      expect(pages[4]).toContain('class="rec-risk"');
      expect(pages[4]).not.toContain('id="setup-risk-switch"');
      expect(pages[6]).toContain('id="boss-list"');
      expect(reload).toHaveBeenCalledTimes(12 + 7 + 2);
      // Each page was looked at for what it must show: three times in bank mode, once in Recommended.
      expect(seen.mock.calls.filter(([selector]) => selector === '#setup-risk-switch')).toHaveLength(3);
      expect(seen.mock.calls.filter(([selector]) => selector === '.setup-risk .reason')).toHaveLength(3);
      expect(seen.mock.calls.filter(([selector]) => selector === '.rec-risk')).toHaveLength(1);
      expect(Object.hasOwn(on.state, 'open')).toBe(false);
      expect((await api.settings.get()).wildernessRiskOff).toEqual([]);
    });

    it('bosses view: the smoke steps say in one line each what the page of the Wilderness boss does not show', async () => {
      // A setup of the boss without what it risks: no switch, no line beside it, no loss of an
      // alternative; the switch then saves nothing and loads nothing.
      const run = wildernessRun((view) => {
        const copy = structuredClone(view);
        copy.result.risk = null;
        const alts = Object.values(copy.result.slots).flatMap((slot) => slot.rows ?? []).flatMap((row) => row.parts).flatMap((part) => part.tiers).flatMap((tier) => tier.alts);
        for (const alt of alts) alt.risk = null;
        return copy;
      });
      await run.reload();
      await bosses.smoke(run.getContext);
      const where = `the page of the Wilderness boss "${run.zoned.name}"`;
      const lines = logged.mock.calls.map(([line]) => line).filter((line) => line.includes('the Wilderness failed'));
      expect(lines).toEqual([
        ...Array.from({ length: 3 }, () => [
          `The smoke steps of the Wilderness failed: ${where} shows no switch in bank mode`,
          `The smoke steps of the Wilderness failed: ${where} shows no risk note in bank mode`,
        ]).flat(),
        `The smoke steps of the Wilderness failed: ${where} shows no loss of an alternative in recommended mode`,
      ]);
      expect(run.api.settings.set.mock.calls.some(([patch]) => Object.hasOwn(patch, 'wildernessRiskOff'))).toBe(false);
    });

    describe('of a character without prices', () => {
      const HARDCORE = noPricesOf('hardcore');
      const elsewhere = (view) => ({
        ...view, missing: [], noPrices: HARDCORE, result: { ...view.result, ...(view.result.withheld === undefined ? {} : { withheld: { ...view.result.withheld, why: 'hardcore' } }) },
      });
      const linesOf = async (wild) => {
        const run = wildernessRun(wild, HARDCORE);
        await run.reload();
        await bosses.smoke(run.getContext);
        return { ...run, lines: logged.mock.calls.map(([line]) => line).filter((line) => line.includes('the Wilderness failed')) };
      };

      it('bosses view: the smoke steps look for the reason and the setup that is held back, and for the setup with the switch off', async () => {
        const { api, markups, zoned, seen, lines } = await linesOf(elsewhere);
        expect(lines).toEqual([]);
        const [, on, off, again, recommended] = markups.slice(9, 16);
        for (const page of [on, again]) expect(page).toContain('aria-pressed="true">Wilderness risk mode');
        expect(off).toContain('aria-pressed="false">Wilderness risk mode');
        expect(recommended).not.toContain('class="rec-risk"');
        expect(seen.mock.calls.filter(([selector]) => selector === '.setup-panel .note-box')).toHaveLength(2);
        expect(api.settings.set.mock.calls.map(([patch]) => patch).filter((patch) => Object.hasOwn(patch, 'wildernessRiskOff'))).toEqual([{ wildernessRiskOff: [`boss:${zoned.key}`] }, { wildernessRiskOff: [] }]);
      });

      it('bosses view: the smoke steps say in one line each where such a page still has a figure, or no reason', async () => {
        // As a character of the main game has it: nothing is held back, and every alternative says what it costs to lose.
        const { zoned, lines } = await linesOf(({ activity }) => wildernessSetupViewFor(activity.id.slice('boss:'.length), { mode: 'recommended' }));
        const where = `the page of the Wilderness boss "${zoned.name}"`;
        expect(lines).toContain(`The smoke steps of the Wilderness failed: ${where} shows no setup that is held back in bank mode`);
        expect(lines.at(-1)).toBe(`The smoke steps of the Wilderness failed: ${where} shows a loss without prices in recommended mode`);
      });
    });

    it('bosses view: the smoke steps say in one line that the page of the boss shows no way, and go on', async () => {
      const list = bossList();
      const first = list.rows.find((row) => row.hasSetup);
      const subject = { kind: 'boss', id: `boss:${first.key}`, name: first.name, monster: null };
      const line = ['The smoke steps of Getting there failed: the page of the boss "K\'ril Tsutsaroth" shows no way'];

      // A card of no place: nothing to open, one line.
      const none = live(fakeApi(list, (mode) => setupViewFor(first.key, { mode }), {}, { ...travelSample('none'), subject }));
      await none.reload();
      await bosses.smoke(none.getContext);
      expect(logged.mock.calls).toEqual([line]);
      // The steps of the setup still ran: open, the six steps of the setup, closed, the orders, and
      // the star on and off the first boss.
      expect(none.reload).toHaveBeenCalledTimes(14);

      // A card whose first place, opened, shows no way on the page: one line.
      logged.mockClear();
      const unseen = live(fakeApi(list, (mode) => setupViewFor(first.key, { mode }), {}, { ...travelSample('boss'), subject }));
      unseen.seen.mockReturnValue(false);
      await unseen.reload();
      await bosses.smoke(unseen.getContext);
      expect(logged.mock.calls).toEqual([line]);
      expect(unseen.seen.mock.calls).toEqual([[SMOKE_WAY_SELECTOR]]);
    });
  });

  it('hostile boss name and requirement text are escaped', () => {
    const page = `Money making guide/${HOSTILE}`;
    const row = bossRow('hostile', 'caution', {
      name: HOSTILE,
      wikiPage: HOSTILE,
      tier: HOSTILE,
      hasSetup: true,
      stateReason: reason('REQ_MISSING', { text: HOSTILE }),
      positives: [reason('REQ_MET', { text: HOSTILE })],
      cautions: [reason('GEAR_GAP', { variant: HOSTILE })],
      unknowns: [reason('REQ_UNKNOWN', { text: HOSTILE })],
      blockers: [reason('REQ_MISSING', { text: HOSTILE })],
      soft: [{ skill: HOSTILE, have: 1, recommended: 2, status: HOSTILE, block: 0, alt: 0 }],
      guide: { gpPerHour: 1000, page, reason: reason('GP_GUIDE', { gp: 1000, page }) },
    });
    const collapsed = bossRow('hostile-too', 'locked', { name: HOSTILE, wikiPage: HOSTILE, stateReason: reason('REQ_MISSING', { text: HOSTILE }) });
    const list = listWith([row, collapsed], { missing: [HOSTILE] });

    const markups = [render({ list, setup: null }), render({ list, setup: null }, { open: 'hostile' }), render({ list, setup: null }, moreOf('hostile', 'hostile-too'))];

    for (const markup of markups) {
      expect(markup).not.toContain(HOSTILE);
      expect(markup).not.toContain('<img');
      expect(count(markup, HOSTILE_ESCAPED)).toBeGreaterThanOrEqual(7);
      // No tag carries a handler: what reads "onerror=" is text, or part of an address.
      for (const tag of markup.match(/<[a-z][^>]*>/g)) expect(tag.replace(/"[^"]*"/g, '""')).not.toMatch(/\son[a-z]+\s*=/i);
      for (const url of attributes(markup, 'data-url')) expect(isAllowedExternal(url), url).toBe(true);
    }
    // The name, the wiki name of the page and the requirement of the collapsed row.
    expect(shortRows(markups[0])[0]).toContain(`<span class="boss-name">${HOSTILE_ESCAPED}</span>`);
    expect(shortRows(markups[0])[0]).toContain(`Missing: ${HOSTILE_ESCAPED}.`);
    expect(markups[1]).toContain(`<h2 class="boss-title">${HOSTILE_ESCAPED}</h2>`);
  });

  it('renders from its arguments alone and changes neither', () => {
    const freeze = (value) => {
      if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.freeze(value);
        Object.values(value).forEach(freeze);
      }
      return value;
    };
    const data = freeze({ list: bossList(), setup: setupView('bank') });
    const state = freeze({ now: NOW, accountId: ACCOUNT, open: 'vorkath', expanded: { weapon: true }, onTask: { vorkath: true }, filter: { state: 'ready' } });

    expect(toString(bosses.render(data, state))).toBe(toString(bosses.render(data, state)));
    expect(() => bosses.render(data, freeze({ now: NOW, filter: { noKills: true } }))).not.toThrow();
  });
});

describe('filterRows', () => {
  const rows = [
    bossRow('a', 'ready', { tier: 'Easy', experience: kills(5) }),
    bossRow('b', 'caution', { tier: 'Elite' }),
    bossRow('c', 'unknown', { tier: 'Elite', experience: kills(0) }),
    bossRow('d', 'locked', { tier: 'Easy', experience: kills(12) }),
    bossRow('e', 'ready', { tier: null }),
  ];
  const keys = (filter) => filterRows(rows, filter).map((row) => row.key);

  it('by state, by tier, by no kills, and combined', () => {
    expect(keys({ state: 'ready' })).toEqual(['a', 'e']);
    expect(keys({ state: 'locked' })).toEqual(['d']);
    expect(keys({ tier: 'Elite' })).toEqual(['b', 'c']);
    // "No kills recorded" is a count that is not known as well as a count of 0.
    expect(keys({ noKills: true })).toEqual(['b', 'c', 'e']);
    expect(keys({ state: 'ready', noKills: true })).toEqual(['e']);
    expect(keys({ state: 'ready', tier: 'Easy' })).toEqual(['a']);
    expect(keys({ state: 'unknown', tier: 'Elite', noKills: true })).toEqual(['c']);
    expect(keys({ state: 'caution', tier: 'Easy' })).toEqual([]);
  });

  it('keeps every row, in the order given, while nothing is set', () => {
    expect(keys({})).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(keys({ state: '', tier: '', noKills: false })).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(keys(undefined)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(keys(null)).toEqual(['a', 'b', 'c', 'd', 'e']);
    // The search text of another view is no filter of this one.
    expect(keys('no such item')).toEqual(['a', 'b', 'c', 'd', 'e']);
    // The rows themselves, in a new list.
    expect(filterRows(rows, {})).not.toBe(rows);
    expect(filterRows(rows, {})[0]).toBe(rows[0]);
  });

  it('takes a value none of its options has for no filter, as the selects show it', () => {
    expect(keys({ state: 'almost', tier: 'Legendary', noKills: 'yes' })).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('keeps only the starred rows when "Favorites only" is on', () => {
    const favorites = new Set(['b', 'd', 'x']);
    expect(filterRows(rows, { favorite: true }, favorites).map((row) => row.key)).toEqual(['b', 'd']);
    // Combined with another filter.
    expect(filterRows(rows, { favorite: true, tier: 'Easy' }, favorites).map((row) => row.key)).toEqual(['d']);
    // Without the set, nothing is starred.
    expect(filterRows(rows, { favorite: true }).map((row) => row.key)).toEqual([]);
    // Off, the set of favorites does not matter.
    expect(filterRows(rows, { favorite: false }, favorites).map((row) => row.key)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('has nothing to filter in what is no list', () => {
    expect(filterRows(null, { state: 'ready' })).toEqual([]);
    expect(filterRows(undefined, {})).toEqual([]);
  });
});

describe('bosses view: favorites', () => {
  it('shows the star pressed on a starred boss, on its row and on its page', () => {
    const list = listWith([bossRow('vorkath', 'ready', { name: 'Vorkath', hasSetup: true }), bossRow('zulrah', 'locked', { name: 'Zulrah' })]);
    const rows = render({ list, setup: null, favorites: ['vorkath'] });
    expect(rows).toContain('data-action="boss-favorite" data-boss="vorkath" aria-pressed="true"');
    expect(rows).toContain('data-action="boss-favorite" data-boss="zulrah" aria-pressed="false"');
    // The tooltip (title) reads for the action the press would take, on each state.
    expect(rows).toContain('data-boss="vorkath" aria-pressed="true" aria-label="Remove Vorkath from favorites" title="Remove from favorites"');
    expect(rows).toContain('data-boss="zulrah" aria-pressed="false" aria-label="Add Zulrah to favorites" title="Add to favorites"');
    // The page of a starred boss carries the star, pressed, in the head actions before the links.
    const page = render({ list, setup: null, favorites: ['vorkath'] }, { open: 'vorkath' });
    expect(page).toContain('<span class="boss-head-actions"><button type="button" class="boss-fav boss-fav-on" data-action="boss-favorite" data-boss="vorkath" aria-pressed="true"');
  });

  it('set-focus: the page of a boss offers it by the boss key, and the action sets a boss focus then reloads', async () => {
    const list = bossList();
    const page = render({ list, setup: null }, { open: 'vorkath' });
    expect(page).toContain('data-action="set-focus" data-boss-key="vorkath">Set as my focus</button>');
    const ctx = fakeContext(vi, { api: fakeApi(list), data: { list, setup: null, sort: 'name', favorites: [] } });
    await bosses.actions['set-focus'](ctx, { bossKey: 'vorkath' });
    expect(ctx.api.account.setFocus.mock.calls).toEqual([[{ kind: 'boss', key: 'vorkath' }, list.accountId]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    await bosses.actions['set-focus'](ctx, { bossKey: 'no-such-boss' });
    expect(ctx.api.account.setFocus).toHaveBeenCalledTimes(1);
  });

  it('set-focus: the page of the boss that is the focus says "Your focus", disabled; any other focus still offers the button', () => {
    const list = bossList();
    const here = render({ list, setup: null, focusTarget: { kind: 'boss', key: 'vorkath' } }, { open: 'vorkath' });
    expect(here).toContain('<button type="button" class="btn btn-sm" disabled>Your focus</button>');
    expect(here).not.toContain('Set as my focus');
    for (const focusTarget of [{ kind: 'boss', key: 'zulrah' }, { kind: 'goal', goalId: 'quest:x' }, null]) {
      const other = render({ list, setup: null, focusTarget }, { open: 'vorkath' });
      expect(other).toContain('data-action="set-focus" data-boss-key="vorkath">Set as my focus</button>');
      expect(other).not.toContain('Your focus');
    }
  });

  it('load: reads the account once (for the favourites) and hands its bare focus target to the open boss', async () => {
    const list = bossList();
    const focus = { v: 1, target: { kind: 'boss', key: 'vorkath' }, setAt: 1 };
    const openApi = fakeApi(list, null, {}, null, focus);
    const open = await bosses.load(openApi, { accountId: ACCOUNT, open: 'vorkath' });
    // One fetch, shared between the favourites and the open boss's focus.
    expect(openApi.account.get).toHaveBeenCalledExactlyOnceWith();
    expect(open.focusTarget).toEqual({ kind: 'boss', key: 'vorkath' });
    const api = fakeApi(list, null, {}, null, focus);
    expect((await bosses.load(api, { accountId: ACCOUNT })).focusTarget).toBeUndefined();
    // The list still needs the account for its favourites, so it is read once even with no boss open.
    expect(api.account.get).toHaveBeenCalledExactlyOnceWith();
  });

  it('the Favorites filter is a chip in the bar, not behind "Filters", and is not counted there', () => {
    // Off: the chip shows unpressed with the hollow star; "No kills" alone counts as one behind Filters.
    const off = render({ list: bossList(), setup: null }, { shared: { folds: { filters: true } }, filter: { noKills: true } });
    expect(off).toContain(
      '<div class="boss-fav-filter" id="boss-fav-filter"><button type="button" class="setup-seg boss-fav-seg" id="boss-fav-seg" data-action="boss-fav-filter" aria-pressed="false"><span class="boss-fav-seg-star" aria-hidden="true"></span>Favorites</button></div>',
    );
    expect(off).toContain('<span class="boss-filter-count" id="boss-filter-count"> (1)</span>');
    // The old "Favorites only" checkbox is gone.
    expect(off).not.toContain('data-input="boss-favorites"');
    expect(off).not.toContain('Favorites only');
    // On: the chip is pressed and carries the on class; the count still shows only the "No kills" filter.
    const on = render({ list: bossList(), setup: null }, { shared: { folds: { filters: true } }, filter: { favorite: true, noKills: true } });
    expect(on).toContain('<button type="button" class="setup-seg boss-fav-seg boss-fav-seg-on" id="boss-fav-seg" data-action="boss-fav-filter" aria-pressed="true">');
    expect(on).toContain('<span class="boss-filter-count" id="boss-filter-count"> (1)</span>');
  });

  it('boss-fav-filter toggles the favorites filter, re-renders the chip, and keeps the focus on it', async () => {
    const ctx = fakeContext(vi, { api: fakeApi(bossList()), data: { list: bossList(), setup: null, sort: 'name', favorites: [] }, state: { filter: {} } });
    await bosses.actions['boss-fav-filter'](ctx);
    expect(ctx.state.filter).toEqual({ state: '', tier: '', noKills: false, favorite: true });
    await bosses.actions['boss-fav-filter'](ctx);
    expect(ctx.state.filter).toEqual({ state: '', tier: '', noKills: false, favorite: false });
    // The chip is patched with its own markup, and the focus stays on it.
    expect(ctx.patch.mock.calls.some(([selector, text]) => selector === '#boss-fav-filter' && toString(text).includes('data-action="boss-fav-filter"'))).toBe(true);
    expect(ctx.focus.mock.calls.at(-1)).toEqual(['[id="boss-fav-seg"]']);
    expect(ctx.reload).not.toHaveBeenCalled();
  });

  it('the list with the favorites filter on and nothing starred says so, with the way back to all bosses', () => {
    const empty = render({ list: bossList(), setup: null, favorites: [] }, { filter: { favorite: true } });
    expect(empty).toContain('No favorites yet');
    expect(empty).toContain('Star a boss to keep it here.');
    expect(empty).toContain('<button type="button" class="btn" data-action="boss-fav-filter">Show all bosses</button>');
    // With a search typed on top, the favorites filter still counts as a filter in the message.
    const typed = render({ list: bossList(), setup: null, favorites: [] }, { filter: { favorite: true }, query: 'vork' });
    expect(typed).toContain('Nothing was found for &quot;vork&quot; with the filters above.');
  });

  it('boss-favorite stars a boss per-account, and pressed again takes the star off; an unknown boss does nothing', async () => {
    const accountId = bossList().accountId;
    // The toggle reads the favourites fresh off the account (and the legacy list), not off ctx.data
    // (a reload behind), and writes the whole list to the per-account path.
    const api = fakeApi(bossList());
    const add = fakeContext(vi, { api, data: { list: bossList(), setup: null, sort: 'name', favorites: [] } });
    await bosses.actions['boss-favorite'](add, { boss: 'vorkath' });
    expect(api.playstyle.setFavourites).toHaveBeenCalledWith(['vorkath'], accountId);
    expect(api.settings.set).not.toHaveBeenCalled();
    expect(add.reload).toHaveBeenCalledTimes(1);

    // An account with only the legacy global list: the first write imports it and takes the boss out,
    // keeping the rest.
    const started = fakeApi(bossList(), null, { favoriteBosses: ['vorkath', 'zulrah'] });
    const starred = fakeContext(vi, { api: started, data: { list: bossList(), setup: null, sort: 'name', favorites: ['vorkath', 'zulrah'] } });
    await bosses.actions['boss-favorite'](starred, { boss: 'vorkath' });
    expect(started.playstyle.setFavourites).toHaveBeenLastCalledWith(['zulrah'], accountId);

    // Two quick presses, the second before the first reload refreshed ctx.data: each acts on what the
    // one before saved (account.get reflects the write), so the star ends off, not stuck on.
    const quick = fakeApi(bossList());
    const first = fakeContext(vi, { api: quick, data: { list: bossList(), setup: null, sort: 'name', favorites: [] } });
    const second = fakeContext(vi, { api: quick, data: { list: bossList(), setup: null, sort: 'name', favorites: [] } });
    await bosses.actions['boss-favorite'](first, { boss: 'vorkath' });
    await bosses.actions['boss-favorite'](second, { boss: 'vorkath' });
    expect(quick.playstyle.setFavourites.mock.calls).toEqual([[['vorkath'], accountId], [[], accountId]]);

    const none = fakeContext(vi, { api: fakeApi(bossList()), data: { list: bossList(), setup: null, sort: 'name', favorites: [] } });
    await bosses.actions['boss-favorite'](none, { boss: 'no-such-boss' });
    expect(none.api.playstyle.setFavourites).not.toHaveBeenCalled();
    expect(none.reload).not.toHaveBeenCalled();
  });

  // A stand-in for the clicked star, with the aria-pressed the view rendered on it; the handler
  // flips from that, not from ctx.data (a reload behind).
  const fakeStar = (pressed) => {
    const classes = new Set(pressed ? ['boss-fav-on'] : []);
    const attrs = { 'aria-pressed': pressed ? 'true' : 'false' };
    return { classes, attrs, node: { classList: { toggle: (cls, on) => (on ? classes.add(cls) : classes.delete(cls)) }, getAttribute: (name) => attrs[name], setAttribute: (name, value) => { attrs[name] = value; } } };
  };
  const clickEvent = (star) => ({ stopPropagation: vi.fn(), target: { closest: (sel) => (sel === '.boss-fav' ? star.node : null) } });

  it('boss-favorite, clicked, stops the click reaching the tile and flips the star at once, both ways', async () => {
    // Not a favourite yet: the click turns the clicked star on before the reload writes the true state.
    const onCtx = fakeContext(vi, { api: fakeApi(bossList()), data: { list: bossList(), setup: null, sort: 'name', favorites: [] } });
    const onStar = fakeStar(false);
    const onEv = clickEvent(onStar);
    await bosses.actions['boss-favorite'](onCtx, { boss: 'vorkath' }, onEv);
    expect(onEv.stopPropagation).toHaveBeenCalledTimes(1);
    expect(onStar.classes.has('boss-fav-on')).toBe(true);
    expect(onStar.attrs['aria-pressed']).toBe('true');
    expect(onStar.attrs.title).toBe('Remove from favorites');
    expect(onStar.attrs['aria-label']).toMatch(/^Remove .+ from favorites$/);
    expect(onCtx.reload).toHaveBeenCalledTimes(1);
    expect(onCtx.focus.mock.calls.at(-1)).toEqual(['[data-action="boss-favorite"][data-boss="vorkath"]']);

    // Already a favourite: the click turns it off.
    const offCtx = fakeContext(vi, { api: fakeApi(bossList()), data: { list: bossList(), setup: null, sort: 'name', favorites: ['vorkath'] } });
    const offStar = fakeStar(true);
    await bosses.actions['boss-favorite'](offCtx, { boss: 'vorkath' }, clickEvent(offStar));
    expect(offStar.classes.has('boss-fav-on')).toBe(false);
    expect(offStar.attrs['aria-pressed']).toBe('false');
    expect(offStar.attrs.title).toBe('Add to favorites');
    expect(offStar.attrs['aria-label']).toMatch(/^Add .+ to favorites$/);
  });

  it('boss-favorite, pressed twice before the reload lands, flips the star each time from its own state', async () => {
    const api = fakeApi(bossList());
    const accountId = bossList().accountId;
    // One star, as the DOM keeps it between presses; ctx.data stays stale (reload is mocked), so a
    // flip read off ctx.data would stick the star on. Reading its own aria-pressed turns it back off.
    const ctx = fakeContext(vi, { api, data: { list: bossList(), setup: null, sort: 'name', favorites: [] } });
    const star = fakeStar(false);
    await bosses.actions['boss-favorite'](ctx, { boss: 'vorkath' }, clickEvent(star));
    expect(star.attrs['aria-pressed']).toBe('true');
    await bosses.actions['boss-favorite'](ctx, { boss: 'vorkath' }, clickEvent(star));
    expect(star.attrs['aria-pressed']).toBe('false');
    expect(star.classes.has('boss-fav-on')).toBe(false);
    // The saves toggled the fresh list the same way: on, then off (account.get reflects each write).
    expect(api.playstyle.setFavourites.mock.calls).toEqual([[['vorkath'], accountId], [[], accountId]]);
  });

  it('boss-favorite, un-starred with the Favorites filter on, sends the focus to the chip (its row is gone)', async () => {
    const ctx = fakeContext(vi, { api: fakeApi(bossList()), data: { list: bossList(), setup: null, sort: 'name', favorites: ['vorkath'] }, state: { filter: { favorite: true } } });
    const star = fakeStar(true);
    await bosses.actions['boss-favorite'](ctx, { boss: 'vorkath' }, clickEvent(star));
    expect(ctx.focus.mock.calls.at(-1)).toEqual(['[id="boss-fav-seg"]']);
  });
});

// Getting there on the page of a boss (plan task 7, D19, D26): one card below the boss's own card
// and above its setup, asked for beside the setup, each in its own try.
describe('bosses view: Getting there', () => {
  const TRAVEL = (overrides = {}) => ({ ...travelSample('boss', { accountId: ACCOUNT }), ...overrides });
  const page = (travel, state = {}, rest = {}) => render({ list: bossList(), setup: setupView('bank'), setupFailed: false, travel, travelFailed: false, ...rest }, { open: 'vorkath', ...state });

  it("bosses view: the card stands between the boss's card and the setup", () => {
    const markup = page(TRAVEL());
    const lists = markup.indexOf('<section class="card boss-readiness">');
    const card = markup.indexOf('<section class="card travel-card">');
    const setup = markup.indexOf('<div class="card-title">Setup</div>');

    expect(lists).toBeGreaterThan(0);
    expect(card).toBeGreaterThan(lists);
    expect(setup).toBeGreaterThan(card);
    // The card is the component's, drawn with the view state: the place's other ways open.
    expect(elementAt(markup, card)).toContain('<div class="card-title">Getting there</div>');
    expect(page(TRAVEL(), { travelOpen: { 'test-dungeon': true } })).toContain('<div class="travel-others">');
    expect(page(TRAVEL(), { shared: { folds: { routeLocked: true } } })).toContain('aria-expanded="true"><span class="fold-sign" aria-hidden="true"></span>1 more way needs an unlock.');
    // A boss without a setup has the card too.
    const zulrah = render({ list: bossList(), setup: null, travel: TRAVEL({ subject: { kind: 'boss', id: 'boss:zulrah', name: 'Zulrah', monster: null } }) }, { open: 'zulrah' });
    expect(zulrah).toContain('<section class="card travel-card">');
    // The view of another boss, or of another account, is not shown: an answer that came late.
    expect(page(TRAVEL({ subject: { kind: 'boss', id: 'boss:zulrah', name: 'Zulrah', monster: null } }))).not.toContain('travel-card');
    expect(page(TRAVEL({ accountId: 'rsn:iron tester' }))).not.toContain('travel-card');
    // Nothing on the list, and nothing while no view is held.
    expect(render({ list: bossList(), setup: null, travel: TRAVEL() })).not.toContain('travel-card');
    expect(page(null)).not.toContain('travel-card');
  });

  it('bosses view: a travel call that throws leaves the setup and shows the notice', async () => {
    const list = bossList();
    const api = fakeApi(list, setupView('bank'));
    const failure = new Error('the way could not be worked out');
    api.travel.get.mockRejectedValue(failure);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const data = await bosses.load(api, { accountId: ACCOUNT, open: 'vorkath' });
      expect(data).toEqual({ list, unlocked: false, setup: setupView('bank'), setupFailed: false, travel: null, travelFailed: true, sort: 'name', favorites: [] });
      expect(logged.mock.calls).toEqual([['Getting there for the boss "vorkath" could not be loaded:', failure]]);

      const markup = render(data, { open: 'vorkath' });
      expect(markup).toContain('<section class="card travel-card"><div class="card-header"><div class="card-title">Getting there</div></div><div class="travel-body"><div class="note-box">Getting there could not be shown because of an error in GearScape. The rest of the page is not affected.</div></div></section>');
      expect(markup).toContain('<div class="card-title">Setup</div>');
      // And the other way round: a setup that throws leaves the ways.
      const other = fakeApi(list, null, {}, TRAVEL());
      other.setup.get.mockRejectedValue(new Error('no setup'));
      const both = await bosses.load(other, { accountId: ACCOUNT, open: 'vorkath' });
      expect(both).toMatchObject({ setup: null, setupFailed: true, travel: TRAVEL(), travelFailed: false });
      expect(render(both, { open: 'vorkath' })).toContain('<div class="card-title">Getting there</div></div><div class="travel-body"><div class="travel-places">');
    } finally {
      logged.mockRestore();
    }
  });

  it('bosses view: load asks for the ways to the open boss beside its setup, and not for the list', async () => {
    const api = fakeApi(bossList(), setupView('bank'), {}, TRAVEL());
    expect(await bosses.load(api, { accountId: ACCOUNT, open: 'vorkath' })).toEqual({ list: bossList(), unlocked: false, setup: setupView('bank'), setupFailed: false, travel: TRAVEL(), travelFailed: false, sort: 'name', favorites: [] });
    expect(api.travel.get.mock.calls).toEqual([['boss:vorkath']]);

    const list = fakeApi(bossList(), null, {}, TRAVEL());
    await bosses.load(list, { accountId: ACCOUNT });
    expect(list.travel.get).not.toHaveBeenCalled();
  });

  it('bosses view: travelOpen is dropped when another boss opens', async () => {
    const data = { list: bossList(), setup: setupView('bank'), travel: TRAVEL() };
    const ctx = fakeContext(vi, { api: fakeApi(bossList()), data, state: { accountId: ACCOUNT, open: 'vorkath' } });

    bosses.actions['travel-place'](ctx, { place: '0' });
    expect(ctx.state.travelOpen).toEqual({ 'test-dungeon': true });
    expect(ctx.reload).toHaveBeenCalledTimes(1);

    bosses.actions['open-boss'](ctx, { boss: 'zulrah' });
    expect(Object.hasOwn(ctx.state, 'travelOpen')).toBe(false);
    // Going back to the list from the navigation, and another account, drop it as well.
    expect(bosses.home()).toMatchObject({ travelOpen: undefined });
    const state = { accountId: ACCOUNT, open: 'vorkath', travelOpen: { 'test-dungeon': true } };
    await bosses.load(fakeApi(bossList({ accountId: 'a2' })), state);
    expect(Object.hasOwn(state, 'travelOpen')).toBe(false);
    // A reload of the same account and boss keeps it.
    const kept = { accountId: ACCOUNT, open: 'vorkath', travelOpen: { 'test-dungeon': true } };
    await bosses.load(fakeApi(bossList()), kept);
    expect(kept.travelOpen).toEqual({ 'test-dungeon': true });
  });

  it('bosses view: I have this stores the mark for the account of the view on screen', async () => {
    const api = fakeApi(bossList());
    const ctx = fakeContext(vi, { api, data: { list: bossList(), setup: setupView('bank'), travel: TRAVEL() }, state: { accountId: ACCOUNT, open: 'vorkath' } });

    await bosses.actions['travel-have'](ctx, { unlock: 'travel:poh:portal@test-dungeon', have: 'yes' });
    expect(api.account.setUnlock.mock.calls).toEqual([['travel:poh:portal@test-dungeon', true, ACCOUNT]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    // A view that is not the one of the open boss sends nothing.
    ctx.state.open = 'zulrah';
    await bosses.actions['travel-have'](ctx, { unlock: 'travel:poh:portal@test-dungeon', have: 'yes' });
    expect(api.account.setUnlock).toHaveBeenCalledTimes(1);
  });

  it('bosses view: the smoke steps open the first place and the fold of its locked ways once the boss is open, and close both', async () => {
    const list = bossList();
    const first = list.rows.find((row) => row.hasSetup);
    const travel = TRAVEL({ subject: { kind: 'boss', id: `boss:${first.key}`, name: first.name, monster: null } });
    const api = fakeApi(list, (mode) => setupViewFor(first.key, { mode }), {}, travel);
    const on = { state: { now: NOW }, data: null };
    const markups = [];
    const reload = vi.fn(async () => {
      on.data = await bosses.load(api, on.state);
      markups.push(toString(bosses.render(on.data, on.state)));
    });
    const seen = vi.fn((selector) => seenIn(markups.at(-1), selector));
    const getContext = () => ({ api, state: on.state, data: on.data, navigate: () => reload(), reload, patch: () => true, focus: () => true, seen });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await reload();
    let lines;
    try {
      await bosses.smoke(getContext);
      lines = [...logged.mock.calls];
    } finally {
      logged.mockRestore();
    }

    // The page was looked at once, with the first place open, and showed a way.
    expect(seen.mock.calls).toEqual([[SMOKE_WAY_SELECTOR]]);
    expect(seen.mock.results[0].value).toBe(true);
    expect(lines).toEqual([]);
    // Open, the place opened, the fold opened and closed, the place closed; then the setup's steps.
    expect(markups[2]).toContain('id="travel-place-0" data-action="travel-place" data-place="0" aria-expanded="true"');
    expect(markups[3]).toContain('id="fold-routeLocked-0" data-action="fold" data-fold="routeLocked" data-key="0" aria-expanded="true"');
    expect(markups[4]).toContain('data-fold="routeLocked" data-key="0" aria-expanded="false"');
    expect(markups[5]).toContain('id="travel-place-0" data-action="travel-place" data-place="0" aria-expanded="false"');
    // The twelve of the smoke test above, the four of Getting there, and the star on and off.
    expect(reload).toHaveBeenCalledTimes(12 + 4 + 2);
    expect(on.state.shared.folds.routeLocked).toBe(false);
    expect(on.state.travelOpen).toEqual({});
  });
});

describe('bosses view: the paywall', () => {
  const NUDGE = 'Unlock The boss helper';
  const LOCKED = { locked: true };

  it('a locked non-taste boss shows readiness and the nudge, not the setup or the route', async () => {
    const list = bossList();
    const api = fakeApi(list, LOCKED, {}, LOCKED);
    const data = await bosses.load(api, { accountId: ACCOUNT, open: 'vorkath' });
    expect(data).toMatchObject({ locked: true, setup: null, travel: null, setupFailed: false, travelFailed: false });

    const markup = render(data, { open: 'vorkath' });
    expect(markup).toContain('boss-title-card');
    expect(markup).toContain(NUDGE);
    expect(markup).not.toContain('setup-panel');
    expect(markup).not.toContain('travel-card');
    expect(markup).not.toContain('<div class="card-title">Setup</div>');
    // Only one nudge.
    expect(markup.split(NUDGE).length).toBe(2);
  });

  it('a locked boss shows its gear coverage in the header, as a taste of the paid setup', async () => {
    const geared = listWith([bossRow('vorkath', 'locked', { name: 'Vorkath', gear: { filled: 4, listed: 11, coverage: 0.36, weapon: null, higher: [], gaps: [] } })]);
    const data = await bosses.load(fakeApi(geared, LOCKED, {}, LOCKED), { accountId: ACCOUNT, open: 'vorkath' });
    const markup = render(data, { open: 'vorkath' });
    // The gear fill (how much of the setup the bank covers) is shown, but the setup itself is paid.
    expect(markup).toContain('boss-fact-gear');
    expect(markup).toContain('4/11');
    expect(markup).not.toContain('setup-panel');
    expect(markup).toContain(NUDGE);
  });

  it('an unlocked boss keeps gear off the header, since the setup below shows it', async () => {
    const geared = listWith([bossRow('vorkath', 'ready', { name: 'Vorkath', hasSetup: true, gear: { filled: 9, listed: 11, coverage: 0.82, weapon: null, higher: [], gaps: [] } })]);
    const data = await bosses.load(fakeApi(geared, setupView('bank'), {}, travelSample('boss', { accountId: ACCOUNT })), { accountId: ACCOUNT, open: 'vorkath' });
    const head = render(data, { open: 'vorkath' }).split('boss-title-card')[1].split('</section>')[0];
    expect(head).not.toContain('boss-fact-gear');
  });

  it('the locked nudge names the taste bosses that are free to try', async () => {
    const rows = [bossRow('vorkath', 'locked', { name: 'Vorkath' }), bossRow('zulrah', 'ready', { name: 'Zulrah', hasSetup: true }), bossRow('giant-mole', 'ready', { name: 'Giant Mole', hasSetup: true })];
    const data = await bosses.load(fakeApi(listWith(rows), LOCKED, {}, LOCKED), { accountId: ACCOUNT, open: 'vorkath' });
    const markup = render(data, { open: 'vorkath' });
    expect(markup).toContain('Try the full guide free on');
    expect(markup).toContain('Zulrah');
    expect(markup).toContain('Giant Mole');
  });

  it('the list stays free of the nudge', () => {
    expect(render({ list: bossList(), setup: null })).not.toContain(NUDGE);
  });

  it('a taste or unlocked boss renders the full setup and no nudge', async () => {
    const list = bossList();
    const data = await bosses.load(fakeApi(list, setupView('bank'), {}, travelSample('boss', { accountId: ACCOUNT })), { accountId: ACCOUNT, open: 'vorkath' });
    expect(data.locked).toBeUndefined();
    const markup = render(data, { open: 'vorkath' });
    expect(markup).toContain('setup-panel');
    expect(markup).toContain('<section class="card travel-card">');
    expect(markup).not.toContain(NUDGE);
  });

  it('a setup without liveIds (locked taste boss) does not crash', () => {
    const { liveIds, ...bare } = setupView('bank');
    expect(Object.hasOwn(bare, 'liveIds')).toBe(false);
    const markup = render({ list: bossList(), setup: bare }, { open: 'vorkath' });
    expect(markup).toContain('setup-panel');
    expect(markup).not.toContain(NUDGE);
  });
});

describe('bosses view: the tile grid', () => {
  const listOfRows = (rows) => bossList({ rows });
  const tile = (markup, key) => {
    const at = markup.indexOf(`id="boss-row-${key}"`);
    const from = markup.lastIndexOf('<section', at);
    return markup.slice(from, markup.indexOf('</section>', at) + '</section>'.length);
  };
  const sample = (key, state, extra = {}) => ({
    bossKey: key, state, stateReason: reason('REQ_MET', { text: 'Hitpoints 70' }), tier: 'Hard', hard: [], soft: [], gear: null, supplies: [],
    experience: { kc: null, pb: null, ca: null, reason: reason('EXPERIENCE_NONE') }, guide: null, positives: [],
    blockers: state === 'locked' ? [reason('REQ_MISSING', { text: 'Slayer 87', have: 80 })] : [],
    cautions: [], unknowns: [], key, name: key, wikiPage: key, strategyPage: `${key}/Strategies`, activityId: `boss:${key}`, hasSetup: false, ...extra,
  });

  it('draws the list as a grid of tiles with a portrait each', () => {
    const markup = render({ list: listOfRows([sample('a', 'ready'), sample('b', 'locked')]), setup: null });

    expect(markup).toContain('<div class="boss-grid">');
    expect(count(markup, '<section class="boss-card')).toBe(2);
    expect(count(markup, '<div class="bc-portrait">')).toBe(2);
    expect(markup).toContain('boss-portrait-card');
    expect(markup).not.toContain('<section class="boss-row');
  });

  it('marks a taste boss "Free guide" while locked, on that boss only, and never for a buyer', () => {
    const rows = [sample('zulrah', 'ready', { name: 'Zulrah' }), sample('vorkath', 'ready', { name: 'Vorkath' })];
    const locked = render({ list: listOfRows(rows), setup: null, unlocked: false });
    expect(tile(locked, 'zulrah')).toContain('Free guide');
    expect(tile(locked, 'vorkath')).not.toContain('Free guide');
    expect(render({ list: listOfRows(rows), setup: null, unlocked: true })).not.toContain('badge-free');
  });

  it('ambers the gear fill on a tile when the bank covers less than half the setup', () => {
    const gear = (filled) => ({ filled, listed: 11, coverage: filled / 11, weapon: null, higher: [], gaps: [] });
    const low = render({ list: listOfRows([sample('a', 'ready', { gear: gear(3) })]), setup: null });
    expect(tile(low, 'a')).toContain('boss-fact-low');
    const high = render({ list: listOfRows([sample('b', 'ready', { gear: gear(9) })]), setup: null });
    expect(tile(high, 'b')).not.toContain('boss-fact-low');
  });

  it('a locked boss keeps its lock and its open action; a caution has its badge', () => {
    const markup = render({ list: listOfRows([sample('a', 'ready'), sample('b', 'locked'), sample('c', 'caution')]), setup: null });

    expect(tile(markup, 'b')).toMatch(/^<section class="boss-card[^"]* bc-locked"/);
    expect(tile(markup, 'b')).toContain('<div class="bc-lock-overlay"><svg');
    expect(tile(markup, 'b')).toContain('<span class="bc-lock-label">Locked</span>');
    expect(tile(markup, 'b')).toContain('data-action="open-boss" data-boss="b"');
    expect(tile(markup, 'a')).not.toContain('bc-lock-overlay');
    expect(tile(markup, 'c')).toContain('<span class="bc-caution-badge" aria-hidden="true"><svg');
    expect(tile(markup, 'a')).not.toContain('bc-caution-badge');
  });

  it('a tile keeps the fold: boss-more with aria-expanded, the why line inside it', () => {
    const closed = render({ list: listOfRows([sample('b', 'locked')]), setup: null });
    const open = render({ list: listOfRows([sample('b', 'locked')]), setup: null }, { more: { b: true } });

    expect(tile(closed, 'b')).toContain('data-action="boss-more" data-boss="b" aria-expanded="false"');
    expect(tile(open, 'b')).toContain('data-action="boss-more" data-boss="b" aria-expanded="true"');
    expect(tile(closed, 'b')).toContain('<div class="bc-why">');
    expect(tile(open, 'b')).toContain('<div class="boss-more">');
    expect(tile(closed, 'b')).not.toContain('<div class="boss-more">');
  });
});
