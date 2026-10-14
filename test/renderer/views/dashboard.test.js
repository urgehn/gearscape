// The Dashboard: the first view. The account, its current Slayer task with the way to its
// setup, and the bosses it is ready for (amendment 11.8; plan task 14 rules 2 and 3, D23).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useBossIcons } from '../../../src/renderer/components/bossIcon.js';
import { bossPortrait } from '../../../src/renderer/components/bossPortrait.js';
import { taskCard } from '../../../src/renderer/components/taskCard.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import bosses, { listNotices, openBossPatch } from '../../../src/renderer/views/bosses.js';
import dashboard from '../../../src/renderer/views/dashboard.js';
import slayer, { slayerNotice } from '../../../src/renderer/views/slayer.js';
import { formatNumber } from '../../../src/shared/format.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import {
  FRESH_INSTALL,
  HOSTILE,
  HOSTILE_ESCAPED,
  NOW,
  accountAnswer,
  bossList,
  count,
  dashboardData,
  fakeContext,
  setupView,
  slayerSample,
  testAccount,
} from './samples.js';

// The id of the sample account, which every sample of the Dashboard is of.
const ACCOUNT = '-1234567890123456789';
const DASH = formatNumber(null);
const OPEN_SETUP = '<div class="task-actions"><button type="button" class="btn btn-primary" data-action="open-slayer">Open setup</button></div>';
const NO_ACCOUNT_TEXT = 'Your account, its Slayer task and the bosses it is ready for are shown here once an account is detected or added.';
const SLAYER_FAILED = 'The Slayer task could not be shown because of an error in GearScape. The rest of the page is not affected.';
const LIST_FAILED = 'The ready bosses could not be shown because of an error in GearScape. The rest of the page is not affected.';

const render = (data, state = {}) => toString(dashboard.render(data, { now: NOW, ...state }));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));

// The part of the markup from the card that carries `title` to the end of that card.
function cardOf(markup, title) {
  const at = markup.indexOf(`<div class="card-title">${title}</div>`);
  if (at === -1) return null;
  const start = markup.lastIndexOf('<section class="card', at);
  let depth = 0;
  for (const match of markup.slice(start).matchAll(/<(\/?)section\b/g)) {
    depth += match[1] === '' ? 1 : -1;
    if (depth === 0) return markup.slice(start, start + match.index + '</section>'.length);
  }
  throw new Error(`the card "${title}" is not closed`);
}
// The ready bosses, each from behind its opening tag to its end.
const readyRows = (markup) => markup.split('<section class="boss-row">').slice(1).map((part) => part.slice(0, part.indexOf('</section>')));
const nameIn = (row) => row.match(/<span class="boss-name">([^<]*)<\/span>/)[1];
const badgesIn = (row) => [...row.matchAll(/<span class="badge [a-z-]+">([^<]*)<\/span>/g)].map((match) => match[1]);
const sentencesIn = (markup) => [...markup.matchAll(/<span class="reason-text">([^<]*)<\/span>/g)].map((match) => match[1]);
const openButton = (key, label) => `<button type="button" class="btn btn-sm" data-action="open-ready-boss" data-boss="${key}">${label}</button>`;

const READY = reason('REQ_MET', { text: 'Hitpoints 70' });
const SHORT = reason('STAT_SHORT', { skill: 'Slayer', have: 80, recommended: 87 });

// One row of the boss list as the main process sends it; only what the Dashboard reads is set
// with care.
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
    experience: { kc: null, pb: null, ca: null, reason: reason('EXPERIENCE_NONE') },
    guide: null,
    stateReason: state === 'ready' ? READY : SHORT,
    positives: [],
    blockers: [],
    cautions: [],
    unknowns: [],
    key,
    name,
    wikiPage: name,
    strategyPage: `${name}/Strategies`,
    activityId: `boss:${key}`,
    hasSetup: false,
    onTask: false,
    ...overrides,
  };
}

const listWith = (rows, overrides = {}) => bossList({ rows, ...overrides });

// Ready and not ready, in an order that is neither A to Z nor by tier: the order the list has.
const mixedRows = () => [
  bossRow('zulrah', 'ready', { name: 'Zulrah', tier: 'Elite', hasSetup: true }),
  bossRow('abyssal-sire', 'caution', { name: 'Abyssal Sire' }),
  bossRow('giant-mole', 'ready', { name: 'Giant Mole', tier: 'Easy' }),
  bossRow('vorkath', 'locked', { name: 'Vorkath', hasSetup: true }),
  bossRow('obor', 'unknown', { name: 'Obor' }),
  bossRow('bryophyta', 'ready', { name: 'Bryophyta', tier: null }),
];

// window.gearscape as far as the Dashboard uses it: the three calls of D23 and nothing else.
function fakeApi({ account = accountAnswer(), slayerView = dashboardData().slayer, list = bossList() } = {}) {
  const answer = (value) => vi.fn(async () => {
    if (value instanceof Error) throw value;
    return value;
  });
  return { account: { get: answer(account) }, slayer: { get: answer(slayerView) }, bosses: { list: answer(list) } };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('dashboard view', () => {
  it('is the view the contract describes', () => {
    expect(dashboard.id).toBe('dashboard');
    expect(dashboard.title).toBe('Dashboard');
    // The boss list hangs on the wiki data, the freshness of the task on the sync.
    expect(dashboard.reloadOn).toEqual(['data-status', 'sync-status']);
    expect(Object.keys(dashboard.actions)).toEqual(['open-ready-boss']);
    expect(dashboard.inputs).toEqual({});
  });

  describe('load', () => {
    it('asks the three calls that exist, each once, and nothing of its own', async () => {
      const data = dashboardData();
      const api = fakeApi({ account: data.account, slayerView: data.slayer, list: data.list });

      expect(await dashboard.load(api, {})).toEqual(data);
      for (const call of [api.account.get, api.slayer.get, api.bosses.list]) expect(call).toHaveBeenCalledExactlyOnceWith();
    });

    it('without an account answers null for each', async () => {
      const api = fakeApi({ account: null, slayerView: null, list: null });

      expect(await dashboard.load(api, {})).toEqual(FRESH_INSTALL().dashboard);
    });

    it('keeps the other parts when the Slayer task or the boss list cannot be loaded', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const data = dashboardData();

      const noTask = await dashboard.load(fakeApi({ slayerView: new Error('the catalogue could not be built') }), {});
      expect(noTask).toEqual({ ...data, slayer: null, slayerFailed: true });

      const noList = await dashboard.load(fakeApi({ list: new Error('the rows could not be built') }), {});
      expect(noList).toEqual({ ...data, list: null, listFailed: true });

      // Each failure is in the log.
      expect(error).toHaveBeenCalledTimes(2);
      expect(String(error.mock.calls[0][0])).toContain('Slayer task');
      expect(String(error.mock.calls[1][0])).toContain('boss list');
    });

    it('fails as a whole when the account cannot be loaded', async () => {
      await expect(dashboard.load(fakeApi({ account: new Error('the store could not be read') }), {})).rejects.toThrow('the store could not be read');
    });
  });

  it('dashboard: no account', () => {
    for (const data of [FRESH_INSTALL().dashboard, dashboardData({ account: null }), null]) {
      const markup = render(data);

      expect(markup).toContain('<div class="empty-title">No account</div>');
      expect(markup).toContain(`<div class="empty-desc">${NO_ACCOUNT_TEXT}</div>`);
      expect(markup).toContain('<button type="button" class="btn" data-action="nav" data-view="account">Go to Account</button>');
      // Nothing of a task or of bosses, even when an answer of another moment came with it.
      expect(markup).not.toContain('task-card');
      expect(markup).not.toContain('Ready bosses');
    }
  });

  it('dashboard: shows the account header, the task card with its button and the ready bosses', () => {
    const data = dashboardData();
    const markup = render(data);

    // The header: name, mode, combat level, total level.
    expect(markup).toContain('<div class="profile-name-big">Test Main <span class="badge badge-gold">Main</span></div>');
    expect(markup).toContain('<div class="profile-combat">Combat level: <span>103</span></div>');
    expect(markup).toContain('<div class="profile-total"><div class="stat-val gold">1,591</div><div class="stat-label">Total level</div></div>');
    expect(markup).toContain('<div class="profile-avatar-big">T</div>');

    // The task card as the Slayer view draws it, with the button that opens the setup.
    expect(markup).toContain(toString(taskCard(data.slayer, NOW, { setupButton: true })));
    expect(count(markup, OPEN_SETUP)).toBe(1);

    // The ready bosses of the sample list: sixteen.
    const ready = cardOf(markup, 'Ready bosses');
    expect(readyRows(ready)).toHaveLength(16);

    // From top to bottom, and nothing else: the header and two cards.
    const order = ['class="profile-header-card', 'class="card task-card"', '<div class="card-title">Ready bosses</div>'].map((part) => markup.indexOf(part));
    expect(order.every((at) => at !== -1)).toBe(true);
    expect(order).toEqual(order.toSorted((a, b) => a - b));
    expect(markup).toMatch(/^<div class="stack">\s*<div class="profile-header-card dash-header">/);
    expect(count(markup, '<section class="card')).toBe(2);
    expect(count(markup, 'class="profile-header-card')).toBe(1);
    // The Dashboard asks for no setup: no slot, no panel.
    expect(markup).not.toContain('setup-');
  });

  it('dashboard: lists only the bosses whose state is ready, in the order of the list', () => {
    const markup = cardOf(render(dashboardData({ list: listWith(mixedRows()) })), 'Ready bosses');
    const rows = readyRows(markup);

    // Not A to Z and not by tier: as the main process sent them.
    expect(rows.map(nameIn)).toEqual(['Zulrah', 'Giant Mole', 'Bryophyta']);
    // Each with its ladder tier (none for a boss the ladder does not list), the sentence of its
    // state and the button of the Bosses view.
    expect(rows.map(badgesIn)).toEqual([['Elite'], ['Easy'], []]);
    for (const row of rows) expect(sentencesIn(row)).toEqual([sentence(READY)]);
    // The sentence gives its source as the quiet mark of a line of the boss list, not the tag.
    for (const row of rows) {
      expect(row).toContain('<div class="reason reason-quiet reason-info">');
      expect(row).toContain('<span class="reason-src reason-src-account" role="img" aria-label="Your account" title="Your account"></span>');
      expect(row).not.toContain('reason-tag');
    }
    expect(rows[0]).toContain(openButton('zulrah', 'Setup'));
    expect(rows[1]).toContain(openButton('giant-mole', 'Details'));
    expect(rows[2]).toContain(openButton('bryophyta', 'Details'));
    // The small tile of the boss list in front of the name, and the tier among the tags.
    expect(rows[0].startsWith(
      `<div class="boss-head">${toString(bossPortrait(mixedRows()[0]))}<span class="boss-name">Zulrah</span><span class="boss-tags"><span class="badge badge-blue">Elite</span></span><span class="boss-actions"><button`,
    )).toBe(true);
    expect(rows[2]).toContain('<span class="boss-name">Bryophyta</span><span class="boss-tags"></span>');
    expect(count(markup, 'data-action="open-ready-boss"')).toBe(3);
    for (const name of ['Abyssal Sire', 'Vorkath', 'Obor']) expect(markup).not.toContain(name);
    // What makes a boss ready is said; nothing else of the row is.
    expect(markup).not.toContain(sentence(SHORT));

    // The sample list in the order it came in.
    const list = bossList();
    expect(readyRows(render(dashboardData({ list }))).map(nameIn)).toEqual(list.rows.filter((row) => row.state === 'ready').map((row) => escapeHtml(row.name)));
  });

  it("dashboard: a ready boss shows RuneLite's icon of it on the tile of the boss list", () => {
    useBossIcons({ 'zulrah.png': 'icons/zulrah.png', 'giant_mole.png': 'icons/giant_mole.png' });
    try {
      const rows = readyRows(cardOf(render(dashboardData({ list: listWith(mixedRows()) })), 'Ready bosses'));

      expect(rows[0]).toContain('<span class="boss-portrait boss-portrait-row" aria-hidden="true"><img class="boss-icon" src="icons/zulrah.png" alt="" width="24" height="22"');
      expect(rows[1]).toContain('src="icons/giant_mole.png"');
      // A boss without an icon (none was handed over for it here) shows its initials on the tile.
      expect(rows[2]).toContain('<span class="boss-portrait boss-portrait-row boss-portrait-none" aria-hidden="true"><span class="boss-initials">B</span></span>');
    } finally {
      useBossIcons({});
    }
  });

  it('dashboard: says so when no boss is ready, and when wiki data is missing', () => {
    const NONE = '<div class="ready-none">No boss is ready yet.</div>';
    // Not ready, and known to be not ready: caution and locked.
    const notReady = mixedRows().filter((row) => row.state !== 'ready' && row.state !== 'unknown');

    const none = cardOf(render(dashboardData({ list: listWith(notReady) })), 'Ready bosses');
    expect(none).toContain(NONE);
    expect(none).not.toContain('open-ready-boss');
    // A list without rows has no ready boss either.
    expect(cardOf(render(dashboardData({ list: listWith([]) })), 'Ready bosses')).toContain(NONE);
    // With ready bosses the line is not there.
    expect(render(dashboardData())).not.toContain('No boss is ready yet.');

    // The notice of the Bosses view, above the rows, in the card it speaks of.
    const list = listWith(mixedRows(), { missing: ['gear-tables', 'item-index'], errors: 2 });
    const missing = cardOf(render(dashboardData({ list })), 'Ready bosses');
    const notice = toString(listNotices(list));
    expect(notice).toContain('Some wiki data is not downloaded yet: Wiki gear tables, Item names. Rows may be incomplete.');
    expect(notice).toContain('2 bosses could not be shown because of an error in GearScape.');
    expect(missing).toContain(notice);
    expect(missing.indexOf(notice)).toBeLessThan(missing.indexOf('<section class="boss-row">'));
    // And none while nothing is missing.
    expect(render(dashboardData())).not.toContain('note-box');
  });

  it('dashboard: does not call a list whose rows are not known one without a ready boss', () => {
    const lineOf = (list) => /<div class="ready-none">(.*?)<\/div>/.exec(cardOf(render(dashboardData({ list })), 'Ready bosses'))?.[1] ?? null;
    const unknown = (n) => Array.from({ length: n }, (_, i) => bossRow(`boss-${i}`, 'unknown', { name: `Boss ${i}` }));
    const known = mixedRows().filter((row) => row.state === 'caution' || row.state === 'locked');

    // A first start: the wiki data is still on its way, and every row is unknown.
    expect(lineOf(listWith(unknown(71), { missing: ['gear-tables', 'monsters'] }))).toBe('Which bosses are ready is not known yet: the wiki data has not arrived.');
    // Data missing and nothing to show at all: the same.
    expect(lineOf(listWith([], { missing: ['gear-tables'] }))).toBe('Which bosses are ready is not known yet: the wiki data has not arrived.');
    // Every row unknown for another reason (a bank that was never synced): no cause is named.
    expect(lineOf(listWith(unknown(3)))).toBe('Which bosses are ready is not known yet.');
    // Some rows unknown and none ready: how many are not known.
    expect(lineOf(listWith([...known, ...unknown(1)]))).toBe('No boss is known to be ready yet. For 1 boss it is not known.');
    expect(lineOf(listWith([...known, ...unknown(3)]))).toBe('No boss is known to be ready yet. For 3 bosses it is not known.');
    // Every row known, none ready: the plain line.
    expect(lineOf(listWith(known))).toBe('No boss is ready yet.');
    // A ready boss is listed whatever the others are.
    expect(lineOf(listWith([...mixedRows(), ...unknown(2)], { missing: ['monsters'] }))).toBeNull();
  });

  it('dashboard: the four Slayer states read as in the Slayer view', () => {
    const cases = [
      ['notSynced', 'Slayer data not synced'],
      ['noTask', 'No current task'],
      ['bossUnnamed', 'Boss task; the boss is not known yet'],
      ['blueDragons', 'Blue dragons'],
    ];
    for (const [kind, words] of cases) {
      const sample = slayerSample(kind);
      const onDashboard = render(dashboardData({ slayer: sample.slayer }));
      const onSlayerView = toString(slayer.render(sample, { now: NOW }));
      const card = toString(taskCard(sample.slayer, NOW));

      // One card, drawn by one function: the same words in both views. The Slayer view's has the
      // way to the wiki at its head and the monsters being killed at its foot.
      const from = card.includes('<div class="task-head">') ? card.indexOf('<div class="task-head">') : card.indexOf('<div class="empty-state">');
      const to = card.includes('<div class="task-facts">') ? card.indexOf('<div class="task-facts">') : card.lastIndexOf('</section>');
      expect(onSlayerView, kind).toContain(card.slice(from, to));
      expect(onDashboard, kind).toContain(words);
      // The Dashboard's carries the way to the setup, for a task that has one, and is otherwise the same.
      const dashboardCard = toString(taskCard(sample.slayer, NOW, { setupButton: true }));
      expect(onDashboard, kind).toContain(dashboardCard);
      expect(dashboardCard.replace(OPEN_SETUP, ''), kind).toBe(card);
      expect(count(onDashboard, OPEN_SETUP), kind).toBe(kind === 'blueDragons' ? 1 : 0);
    }
    // A task read without monster data has no setup to open.
    expect(render(dashboardData({ slayer: slayerSample('noTier').slayer }))).not.toContain('open-slayer');
  });

  it('dashboard: a task without a tier for want of wiki data says why, as the Slayer view does', () => {
    const noTier = slayerSample('noTier').slayer;
    const markup = render(dashboardData({ slayer: noTier }));
    const said = toString(slayerNotice(noTier));

    // The notice of the Slayer view, above the card, in the words of the Slayer view.
    expect(said).toContain('Some wiki data is not downloaded yet: Monsters.');
    expect(said).toContain('no setup is shown');
    expect(markup).toContain(said);
    expect(markup.indexOf(said)).toBeLessThan(markup.indexOf('task-card'));
    // A task with its tier says nothing of data that is missing elsewhere: the Slayer view and
    // the card of ready bosses say that.
    const withTier = { ...slayerSample('blueDragons').slayer, missing: ['money-making'] };
    expect(render(dashboardData({ slayer: withTier }))).not.toContain('no setup is shown');
    expect(render(dashboardData({ slayer: withTier }))).not.toContain(toString(slayerNotice(withTier)));
    expect(render(dashboardData())).not.toContain('not downloaded yet');
  });

  it('dashboard: open-ready-boss opens that boss in the Bosses view', async () => {
    const data = dashboardData({ list: listWith(mixedRows()) });
    const ctx = fakeContext(vi, { data });

    await dashboard.actions['open-ready-boss'](ctx, { boss: 'zulrah' });
    expect(ctx.navigate.mock.calls).toEqual([['bosses', openBossPatch(ACCOUNT, 'zulrah')]]);

    // What the Bosses view does with it: that boss is open, and its setup is asked for.
    const state = Object.assign({}, ctx.navigate.mock.calls[0][1]);
    const api = {
      bosses: { list: vi.fn(async () => data.list) },
      setup: { get: vi.fn(async () => setupView('bank')) },
      settings: { get: vi.fn(async () => ({ bossSort: 'name' })) },
    };
    await bosses.load(api, state);
    expect(api.setup.get.mock.calls).toEqual([['boss:zulrah', null, { onTask: false }]]);

    // Only a ready boss of the list on screen is opened.
    for (const key of ['vorkath', 'abyssal-sire', 'no-such-boss', '', 'constructor', undefined]) {
      await dashboard.actions['open-ready-boss'](ctx, { boss: key });
    }
    expect(ctx.navigate).toHaveBeenCalledTimes(1);
    // Nothing without a list.
    const without = fakeContext(vi, { data: dashboardData({ list: null, listFailed: true }) });
    await dashboard.actions['open-ready-boss'](without, { boss: 'zulrah' });
    expect(without.navigate).not.toHaveBeenCalled();
  });

  it('dashboard: a level that is not known is a dash; hostile names are escaped', () => {
    const unknown = render(dashboardData({ account: accountAnswer(testAccount({ mode: 'unknown' }), { combatLevel: null, totalLevel: null }) }));
    expect(unknown).toContain(`<div class="profile-combat">Combat level: <span class="unknown">${DASH}</span></div>`);
    expect(unknown).toContain(`<div class="profile-total"><div class="stat-val gold">${DASH}</div><div class="stat-label">Total level</div></div>`);
    expect(unknown).toContain('<span class="badge badge-muted">Mode unknown</span>');
    expect(unknown).not.toMatch(/>0</);
    // An account without a name.
    const unnamed = render(dashboardData({ account: accountAnswer(testAccount({ rsn: '' })) }));
    expect(unnamed).toContain('<div class="profile-avatar-big">?</div>');
    expect(unnamed).toContain('<div class="profile-name-big">Unnamed account ');

    // A name from the account, a boss name and a task name from the account's files.
    const hostileSlayer = slayerSample('hostile').slayer;
    const list = listWith([bossRow('vorkath', 'ready', { name: HOSTILE, tier: HOSTILE })]);
    const markup = render(dashboardData({ account: accountAnswer(testAccount({ rsn: HOSTILE })), slayer: hostileSlayer, list }));
    expect(markup).not.toContain('<img');
    expect(count(markup, HOSTILE_ESCAPED)).toBeGreaterThanOrEqual(4);
    expect(markup).toContain(`<div class="profile-name-big">${HOSTILE_ESCAPED} `);
    expect(markup).toContain(`<span class="boss-name">${HOSTILE_ESCAPED}</span>`);
    expect(markup).toContain(`<div class="task-name">${HOSTILE_ESCAPED}</div>`);
  });

  it('a part that could not be loaded says so, and the others stay on screen', () => {
    const noTask = render(dashboardData({ slayer: null, slayerFailed: true }));
    expect(noTask).toContain(`<div class="note-box">${SLAYER_FAILED}</div>`);
    expect(noTask).not.toContain('task-card');
    expect(readyRows(noTask)).toHaveLength(16);

    const noList = render(dashboardData({ list: null, listFailed: true }));
    expect(cardOf(noList, 'Ready bosses')).toContain(`<div class="note-box">${LIST_FAILED}</div>`);
    expect(noList).toContain('class="card task-card"');
    expect(noList).not.toContain('No boss is ready yet.');
  });

  it('shows a task or a list only for the account of the header', () => {
    // An answer of a moment where another account was active: shown at the next load, not now.
    const other = (view) => ({ ...view, accountId: 'rsn:iron tester' });
    const markup = render(dashboardData({ slayer: other(dashboardData().slayer), list: other(bossList()) }));

    expect(markup).toContain('<div class="profile-name-big">Test Main ');
    expect(markup).not.toContain('task-card');
    expect(markup).not.toContain('Ready bosses');
  });

  it('renders from its arguments alone and changes neither', () => {
    const data = dashboardData();
    const state = { now: NOW };
    const before = structuredClone(data);

    expect(render(data, state)).toBe(render(structuredClone(data), { ...state }));
    expect(data).toEqual(before);
    expect(state).toEqual({ now: NOW });
  });
});
