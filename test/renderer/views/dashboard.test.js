// The Dashboard: the first view, which answers "what now". The current Slayer task in one line
// with the way to its setup, the first five next steps with the way to all of them (the stage 3b part
// 1 plan, D23), and the first bosses the account is ready for with the way to all of them (amendment
// 11.8; plan task 14 rules 2 and 3, D23; plan item 8 of the simplification). While no account is shown
// it is the first start (plan item 9).
import { afterEach, describe, expect, it, vi } from 'vitest';
import pkg from '../../../package.json';
import { useBossIcons } from '../../../src/renderer/components/bossIcon.js';
import { bossPortrait } from '../../../src/renderer/components/bossPortrait.js';
import { getConnected } from '../../../src/renderer/components/getConnected.js';
import { goalRow } from '../../../src/renderer/components/goalRow.js';
import { taskCard, taskStrip } from '../../../src/renderer/components/taskCard.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import bosses, { listNotices, openBossPatch, readyListPatch } from '../../../src/renderer/views/bosses.js';
import dashboard, { READY_SHOWN, firstSteps, focusPart, readyOrder } from '../../../src/renderer/views/dashboard.js';
import { nextGoalPatch, nextListPatch } from '../../../src/renderer/views/next.js';
import slayer, { slayerNotice } from '../../../src/renderer/views/slayer.js';
import { formatNumber } from '../../../src/shared/format.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import {
  FRESH_INSTALL,
  HOSTILE,
  HOSTILE_ESCAPED,
  NOW,
  accountAnswer,
  appSettings,
  bossList,
  DAY,
  count,
  dashboardData,
  datasets,
  fakeContext,
  nextStepsView,
  setupView,
  slayerSample,
  syncState,
  testAccount,
} from './samples.js';

// The id of the sample account, which every sample of the Dashboard is of.
const ACCOUNT = '-1234567890123456789';
const OPEN_SETUP = '<button type="button" class="btn btn-primary btn-sm" data-action="open-slayer">Open setup</button>';
const SLAYER_FAILED = 'The Slayer task could not be shown because of an error in GearScape. The rest of the page is not affected.';
const LIST_FAILED = 'The ready bosses could not be shown because of an error in GearScape. The rest of the page is not affected.';
const NEXT_FAILED = 'The next steps could not be shown because of an error in GearScape. The rest of the page is not affected.';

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
// The button of a ready boss: its tile and its name, which open it in the Bosses view.
const openButton = (key) => `<button type="button" class="boss-open" data-action="open-ready-boss" data-boss="${key}">`;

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

// window.gearscape as far as the Dashboard uses it: the calls of D23 (the account, the task, the
// boss list and the next steps), and the sync state, the state of the wiki data and the settings,
// which the card of a first start follows.
function fakeApi({ account = accountAnswer(), slayerView = dashboardData().slayer, list = bossList(), steps = dashboardData().next, sync = syncState(), status = datasets(), settings = appSettings(), license = { unlocked: true, owner: false, hasLicense: true } } = {}) {
  const answer = (value) => vi.fn(async () => {
    if (value instanceof Error) throw value;
    return value;
  });
  return {
    account: { get: answer(account) },
    slayer: { get: answer(slayerView) },
    bosses: { list: answer(list) },
    progress: { next: answer(steps) },
    accounts: { state: answer(sync) },
    data: { status: answer(status) },
    settings: { get: answer(settings) },
    license: { get: answer(license) },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('dashboard view', () => {
  it('is the view the contract describes', () => {
    expect(dashboard.id).toBe('dashboard');
    expect(dashboard.title).toBe('Dashboard');
    // The boss list hangs on the wiki data, the freshness of the task and the steps of a first
    // start on the sync.
    expect(dashboard.reloadOn).toEqual(['data-status', 'sync-status']);
    expect(Object.keys(dashboard.actions)).toEqual(['open-ready-boss', 'open-fav-boss', 'show-ready', 'open-goal', 'show-next', 'open-view', 'news-seen', 'add-account']);
    expect(Object.keys(dashboard.inputs)).toEqual(['rsn']);
  });

  describe('load', () => {
    it('asks the calls that exist, each once, and nothing of its own', async () => {
      const data = dashboardData();
      const api = fakeApi({ account: data.account, slayerView: data.slayer, list: data.list });

      expect(await dashboard.load(api, {})).toEqual({ ...data, unlocked: true });
      for (const call of [api.account.get, api.slayer.get, api.bosses.list, api.progress.next, api.accounts.state, api.data.status, api.settings.get, api.license.get]) expect(call).toHaveBeenCalledExactlyOnceWith();
    });

    it('without an account answers null for the task and the list, and what a first start needs', async () => {
      const fresh = FRESH_INSTALL().dashboard;
      const api = fakeApi({ account: null, slayerView: null, list: null, steps: null, sync: fresh.sync, status: fresh.datasets, settings: fresh.settings });

      expect(await dashboard.load(api, {})).toEqual({ ...fresh, unlocked: true });
    });

    it('keeps the other parts when the Slayer task, the boss list or what a first start needs cannot be loaded', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const data = dashboardData();

      const noTask = await dashboard.load(fakeApi({ slayerView: new Error('the catalogue could not be built') }), {});
      expect(noTask).toEqual({ ...data, unlocked: true, slayer: null, slayerFailed: true });

      const noList = await dashboard.load(fakeApi({ list: new Error('the rows could not be built') }), {});
      expect(noList).toEqual({ ...data, unlocked: true, list: null, listFailed: true });

      const noSteps = await dashboard.load(fakeApi({ steps: new Error('the goals could not be built') }), {});
      expect(noSteps).toEqual({ ...data, unlocked: true, next: null, nextFailed: true });

      const noSync = await dashboard.load(fakeApi({ sync: new Error('no state'), status: new Error('no status'), settings: new Error('no settings') }), {});
      expect(noSync).toEqual({ ...data, unlocked: true, sync: null, datasets: null, settings: null });

      // Each failure is in the log.
      expect(error).toHaveBeenCalledTimes(6);
      expect(String(error.mock.calls[0][0])).toContain('Slayer task');
      expect(String(error.mock.calls[1][0])).toContain('boss list');
    });

    it('fails closed when the license cannot be read, and keeps the rest', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const data = dashboardData();
      expect(await dashboard.load(fakeApi({ license: new Error('no license') }), {})).toEqual({ ...data, unlocked: false });
    });

    it('fails as a whole when the account cannot be loaded', async () => {
      await expect(dashboard.load(fakeApi({ account: new Error('the store could not be read') }), {})).rejects.toThrow('the store could not be read');
    });
  });

  it('dashboard: no account is the first start: how to get connected', () => {
    for (const data of [FRESH_INSTALL().dashboard, dashboardData({ account: null }), null]) {
      const markup = render(data);

      expect(markup).toBe(`<div class="stack">${toString(getConnected({ sync: data?.sync ?? null, datasets: data?.datasets ?? null }, { now: NOW }))}</div>`);
      // Nothing of a task or of bosses, even when an answer of another moment came with it.
      expect(markup).not.toContain('task-');
      expect(markup).not.toContain('Ready bosses');
    }
    // The steps follow the sync, the field keeps what is typed.
    expect(render(FRESH_INSTALL().dashboard, { rsn: 'Iron Tester' })).toContain('value="Iron Tester"');
    expect(render(FRESH_INSTALL().dashboard)).toContain('<div class="connect-wiki">Wiki data: 12 of 12 datasets are not downloaded yet.');
  });

  it('dashboard: says on the card of a first start that accounts are hidden, with the way to them', () => {
    const hidden = dashboardData({ account: null, settings: appSettings({ hiddenAccountIds: ['7300000000000000001', 'rsn:legacy one'] }) });

    expect(render(hidden)).toContain('<div class="connect-hidden">2 accounts GearScape knows are hidden and not shown. <button type="button" class="link" data-action="account-manage">Manage accounts</button></div>');
    // Settings that could not be loaded say nothing about hidden accounts.
    expect(render(dashboardData({ account: null, settings: null }))).not.toContain('connect-hidden');
  });

  it('dashboard: shows the task in one line with its button, and the first ready bosses; who the account is is the chip\'s', () => {
    const data = dashboardData();
    const markup = render(data);

    // No card of the account: the chip of the sidebar says who it is.
    expect(markup).not.toContain('profile-header-card');
    expect(markup).not.toContain('Total level');

    // The task in one line, with the button that opens the setup.
    expect(markup).toContain(toString(taskStrip(data.slayer, NOW)));
    expect(count(markup, OPEN_SETUP)).toBe(1);
    expect(markup).not.toMatch(/Points|Streak|Unlocks/);

    // Of the sixteen ready bosses of the sample list, the first six, and the way to all of them.
    const ready = cardOf(markup, 'Ready bosses');
    expect(READY_SHOWN).toBe(6);
    expect(readyRows(ready)).toHaveLength(6);
    // The order is said in one quiet line under the title.
    expect(ready).toContain(
      '<div class="card-header"><div><div class="card-title">Ready bosses</div><div class="card-sub">Hardest you are ready for first</div></div><button type="button" class="btn btn-sm" data-action="show-ready">All 16 ready</button></div>',
    );

    // From top to bottom, and nothing else: the task, the focus invitation (no focus in the sample), the next steps and the card of bosses.
    expect(markup.indexOf('class="card task-strip"')).toBeLessThan(markup.indexOf('<div class="card-title">Next steps</div>'));
    expect(markup.indexOf('<div class="card-title">Next steps</div>')).toBeLessThan(markup.indexOf('<div class="card-title">Ready bosses</div>'));
    expect(markup).toMatch(/^<div class="stack">\s*<section class="home-hero"[\s\S]*?<div class="dev-status-bar">[\s\S]*?<\/div>\s*<section class="card task-strip"/);
    expect(count(markup, '<section class="card')).toBe(4);
    expect(count(markup, '<section class="card focus-start')).toBe(1);
    // The Dashboard asks for no setup: no slot, no panel.
    expect(markup).not.toContain('setup-');
    // Nor for Getting there: its hint comes with the task (SlayerView.travelHint), quietly in the line.
    expect(markup).not.toContain('task-strip-hint');
    expect(markup).not.toContain('travel-');
    const hinted = render({ ...data, slayer: { ...data.slayer, travelHint: reason('ROUTE_HINT', { methods: ['Fairy ring AKQ'], place: 'Taverley Dungeon' }) } });
    expect(hinted).toContain('<div class="task-strip-hint"><div class="reason reason-quiet reason-info"><span class="reason-text">Suggested way to Taverley Dungeon: Fairy ring AKQ.</span>');
    expect(count(hinted, '<section class="card')).toBe(4);
  });

  it('dashboard: hides "Open setup" for a locked paid boss task but keeps readiness and favorites free', () => {
    const data = dashboardData();
    const paid = { ...data.slayer, task: { ...data.slayer.task, tier: 'boss', activityId: 'boss:vorkath', opens: 'boss:vorkath', shown: 'boss:vorkath' } };
    const locked = render({ ...data, slayer: paid, unlocked: false });
    expect(locked).not.toContain(OPEN_SETUP);
    expect(count(locked, '<div class="card-title">Ready bosses</div>')).toBe(1);
    expect(readyRows(cardOf(locked, 'Ready bosses'))).toHaveLength(6);
    expect(locked).toContain('data-action="open-ready-boss"');
    expect(locked).toContain('data-action="show-ready"');
    // Unlocked keeps the button.
    expect(count(render({ ...data, slayer: paid, unlocked: true }), OPEN_SETUP)).toBe(1);
  });

  it('dashboard: "All N ready" opens the Bosses view on the bosses that are ready', async () => {
    const data = dashboardData();
    const ctx = fakeContext(vi, { data });

    await dashboard.actions['show-ready'](ctx, {});
    expect(ctx.navigate.mock.calls).toEqual([['bosses', readyListPatch(ACCOUNT)]]);
    const patch = ctx.navigate.mock.calls[0][1];
    expect(patch).toMatchObject({ accountId: ACCOUNT, query: '', filter: { state: 'ready', tier: '', noKills: false } });
    expect(patch.open).toBeUndefined();
    // The Bosses view shows the list with that filter.
    const markup = toString(bosses.render({ list: data.list, setup: null }, { now: NOW, ...patch }));
    expect(markup).toContain('data-state="ready" aria-pressed="true"');
    expect(markup).toContain('<div class="boss-count" role="status">16 of 71</div>');
    // Six or fewer ready: no button, they are all there.
    expect(render(dashboardData({ list: listWith(mixedRows()) }))).not.toContain('show-ready');
    // Nothing without a list.
    const without = fakeContext(vi, { data: dashboardData({ list: null, listFailed: true }) });
    await dashboard.actions['show-ready'](without, {});
    expect(without.navigate).not.toHaveBeenCalled();
  });

  it('dashboard: lists only the bosses whose state is ready, the hardest first', () => {
    const markup = cardOf(render(dashboardData({ list: listWith(mixedRows()) })), 'Ready bosses');
    const rows = readyRows(markup);

    // By ladder tier from the top, a boss the ladder does not list last.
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
    expect(rows[0]).toContain(openButton('zulrah'));
    expect(rows[1]).toContain(openButton('giant-mole'));
    expect(rows[2]).toContain(openButton('bryophyta'));
    // The small tile of the boss list and the name, as one button, the tier among the tags, and the
    // kill count as the list shows it: a dash for one that is not known, with no card.
    expect(rows[0].startsWith(
      `<div class="boss-head">${openButton('zulrah')}${toString(bossPortrait(mixedRows()[0]))}<span class="boss-name">Zulrah</span></button><span class="boss-tags"><span class="badge badge-blue">Elite</span></span>` +
        '<span class="boss-facts"><span class="boss-fact boss-fact-kc"><span class="boss-fact-label">KC</span>—</span></span></div>',
    )).toBe(true);
    expect(rows[2]).toContain('<span class="boss-name">Bryophyta</span></button><span class="boss-tags"></span>');
    expect(count(markup, 'data-action="open-ready-boss"')).toBe(3);
    for (const name of ['Abyssal Sire', 'Vorkath', 'Obor']) expect(markup).not.toContain(name);
    // What makes a boss ready is said; nothing else of the row is.
    expect(markup).not.toContain(sentence(SHORT));

    // The sample list: its six most useful ready bosses, which are not the first six it sent.
    const list = bossList();
    const shown = readyRows(render(dashboardData({ list }))).map(nameIn);
    const sent = list.rows.filter((row) => row.state === 'ready').map((row) => escapeHtml(row.name));
    expect(shown).toHaveLength(6);
    expect(shown).not.toEqual(sent.slice(0, 6));
  });

  it('dashboard: shows the six most useful ready bosses: on task, then the highest tier, then the guide\'s rate, then the name', () => {
    const gp = (gpPerHour) => ({ gpPerHour, page: 'Money making guide', reason: reason('GP_GUIDE', { gp: gpPerHour, page: 'Money making guide' }) });
    const rows = [
      bossRow('giant-mole', 'ready', { name: 'Giant Mole', tier: 'Easy' }),
      bossRow('vorkath', 'ready', { name: 'Vorkath', tier: 'Elite', guide: gp(3200000) }),
      bossRow('zulrah', 'ready', { name: 'Zulrah', tier: 'Elite', guide: gp(2500000) }),
      bossRow('abyssal-sire', 'ready', { name: 'Abyssal Sire', tier: 'Hard', onTask: true }),
      bossRow('bryophyta', 'ready', { name: 'Bryophyta', tier: null, guide: gp(9000000) }),
      bossRow('callisto', 'ready', { name: 'Callisto', tier: 'Elite' }),
      bossRow('kreearra', 'ready', { name: "Kree'arra", tier: 'Master', guide: gp(1000000) }),
      bossRow('artio', 'ready', { name: 'Artio', tier: 'Elite', guide: gp(3200000) }),
      bossRow('obor', 'ready', { name: 'Obor', tier: 'Easy', onTask: 'unknown' }),
      bossRow('the-leviathan', 'ready', { name: 'The Leviathan', tier: 'Easy' }),
      // Not ready: on task and of the highest tier, and still not shown.
      bossRow('tombs', 'caution', { name: 'Tombs of Amascut', tier: 'Grandmaster', onTask: true }),
    ];
    const markup = cardOf(render(dashboardData({ list: listWith(rows) })), 'Ready bosses');

    // The boss of the task the account has now; then Master; then the Elite bosses by the guide's
    // rate, two of the same rate by name and one without a rate last. A task that is not known
    // is no task.
    expect(readyRows(markup).map(nameIn)).toEqual(['Abyssal Sire', 'Kree&#39;arra', 'Artio', 'Vorkath', 'Zulrah', 'Callisto']);
    expect(markup).toContain('data-action="show-ready">All 10 ready</button>');
    // Below the six, in the same order: Easy by name without its "The", the boss without a tier
    // last, however high its rate.
    expect(readyOrder(rows.filter((row) => row.state === 'ready')).map((row) => row.key)).toEqual([
      'abyssal-sire', 'kreearra', 'artio', 'vorkath', 'zulrah', 'callisto', 'giant-mole', 'the-leviathan', 'obor', 'bryophyta',
    ]);
    // A list sent in another order is shown in the same one.
    const reversed = readyRows(cardOf(render(dashboardData({ list: listWith(rows.toReversed()) })), 'Ready bosses')).map(nameIn);
    expect(reversed).toEqual(readyRows(markup).map(nameIn));
  });

  it('dashboard: a ready boss shows its kill count and how much of the gear the bank fills, each with its sentence on a card', () => {
    const row = bossRow('vorkath', 'ready', {
      name: 'Vorkath',
      experience: { kc: 310, pb: null, ca: null, reason: reason('EXPERIENCE', { kc: 310 }) },
      gear: { filled: 8, listed: 11, weapon: { name: 'Dragon hunter crossbow', image: 'Dragon hunter crossbow.png' } },
      positives: [reason('GEAR_OK', { filled: 8, listed: 11, weapon: 'Dragon hunter crossbow', row: 1 })],
    });
    const [drawn] = readyRows(cardOf(render(dashboardData({ list: listWith([row]) })), 'Ready bosses'));
    const head = drawn.slice(0, drawn.indexOf('</div>'));

    expect(head).toContain('<span class="boss-fact boss-fact-kc" data-tip="tip-boss-vorkath-kc" aria-describedby="tip-boss-vorkath-kc"><span class="boss-fact-label">KC</span>310</span>');
    expect(head).toContain('<span class="boss-fact-label">Gear</span>8/11</span>');
    expect(head).not.toContain('boss-fact-gp');
    expect(drawn).toContain('<div class="tip" id="tip-boss-vorkath-kc"');
    expect(drawn).toContain('<div class="tip" id="tip-boss-vorkath-gear"');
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

  it('dashboard: the four Slayer states read as in the Slayer view, in one line', () => {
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

      // The same words in both views, drawn by the task card's two functions.
      expect(onSlayerView, kind).toContain(words);
      expect(onDashboard, kind).toContain(words);
      expect(onDashboard, kind).toContain(toString(taskStrip(sample.slayer, NOW)));
      expect(toString(taskCard(sample.slayer, NOW)), kind).toContain(words);
      // The way to the setup, for a task that has one.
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
    expect(markup.indexOf(said)).toBeLessThan(markup.indexOf('task-strip'));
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
      account: { get: vi.fn(async () => null) },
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

  it('dashboard: the Favorites card lists the starred bosses in the order starred, above the ready bosses', () => {
    const data = dashboardData({ settings: appSettings({ favoriteBosses: ['zulrah', 'vorkath'] }) });
    const card = cardOf(render(data), 'Favorites');
    expect(card).not.toBeNull();
    const opened = [...card.matchAll(/data-action="open-fav-boss" data-boss="([^"]*)"/g)].map((match) => match[1]);
    expect(opened).toEqual(['zulrah', 'vorkath']);
    // A starred key that names no row of the list is left out; the card stands above the ready bosses.
    const withGhost = render(dashboardData({ settings: appSettings({ favoriteBosses: ['no-such-boss', 'vorkath'] }) }));
    expect([...cardOf(withGhost, 'Favorites').matchAll(/data-boss="([^"]*)"/g)].map((match) => match[1])).toEqual(['vorkath']);
    expect(withGhost.indexOf('>Favorites</div>')).toBeLessThan(withGhost.indexOf('>Ready bosses</div>'));
  });

  it('dashboard: no Favorites card when none is starred, none still names a row, or there is no list', () => {
    expect(render(dashboardData())).not.toContain('open-fav-boss');
    expect(render(dashboardData({ settings: appSettings({ favoriteBosses: ['no-such-boss'] }) }))).not.toContain('open-fav-boss');
    expect(render(dashboardData({ list: null, listFailed: true, settings: appSettings({ favoriteBosses: ['vorkath'] }) }))).not.toContain('open-fav-boss');
  });

  it('dashboard: open-fav-boss opens that boss in the Bosses view, whatever its state', async () => {
    const data = dashboardData({ list: listWith(mixedRows()), settings: appSettings({ favoriteBosses: ['vorkath', 'zulrah'] }) });
    const ctx = fakeContext(vi, { data });

    // A locked favorite opens all the same.
    await dashboard.actions['open-fav-boss'](ctx, { boss: 'vorkath' });
    expect(ctx.navigate.mock.calls).toEqual([['bosses', openBossPatch(ACCOUNT, 'vorkath')]]);

    // Only a boss that is both of the list on screen and starred is opened.
    for (const key of ['abyssal-sire', 'no-such-boss', '', undefined]) {
      await dashboard.actions['open-fav-boss'](ctx, { boss: key });
    }
    expect(ctx.navigate).toHaveBeenCalledTimes(1);
    // Nothing without a list.
    const without = fakeContext(vi, { data: dashboardData({ list: null, listFailed: true, settings: appSettings({ favoriteBosses: ['vorkath'] }) }) });
    await dashboard.actions['open-fav-boss'](without, { boss: 'vorkath' });
    expect(without.navigate).not.toHaveBeenCalled();
  });

  it('dashboard: hostile names are escaped', () => {
    // A boss name and a task name from the account's files.
    const hostileSlayer = slayerSample('hostile').slayer;
    const list = listWith([bossRow('vorkath', 'ready', { name: HOSTILE, tier: HOSTILE })]);
    const markup = render(dashboardData({ account: accountAnswer(testAccount({ rsn: HOSTILE })), slayer: hostileSlayer, list }));
    expect(markup).not.toContain('<img');
    expect(count(markup, HOSTILE_ESCAPED)).toBeGreaterThanOrEqual(3);
    expect(markup).toContain(`<span class="boss-name">${HOSTILE_ESCAPED}</span>`);
    expect(markup).toContain(`<span class="task-name">${HOSTILE_ESCAPED}</span>`);
  });

  it('dashboard: the card holds the first five of top and All next steps; a failed progress part says so and leaves the rest', () => {
    const data = dashboardData();
    const card = cardOf(render(data), 'Next steps');
    const view = data.next;
    const shown = firstSteps(view);

    // The first five of the first ten, in their order, each the row of Next steps.
    expect(shown.map((goal) => goal.id)).toEqual(view.top.slice(0, 5));
    expect(card).toContain('<div class="card-header"><div class="card-title">Next steps</div><button type="button" class="btn btn-sm" data-action="show-next">All next steps</button></div>');
    expect(card).toContain(`<div class="goal-rows">${shown.map((goal) => toString(goalRow(goal, NOW))).join('')}</div>`);
    expect(count(card, 'data-action="open-goal"')).toBe(5);
    // The Slayer task is the strip's, not a row of the card.
    expect(card).not.toContain('data-goal="slayer:current"');
    // Where no step stands to do, what Next steps says instead, quietly.
    const empty = cardOf(render(dashboardData({ next: nextStepsView({ task: false, empty: true }) })), 'Next steps');
    expect(empty).not.toContain('goal-row');
    expect(empty).toContain(sentence(reason('GOAL_NONE')));
    expect(empty).toContain('reason-quiet');

    // A part that could not be loaded says so, without the way to all; the rest stands.
    const failed = render(dashboardData({ next: null, nextFailed: true }));
    expect(cardOf(failed, 'Next steps')).toBe(`<section class="card dash-next"><div class="card-header"><div class="card-title">Next steps</div></div><div class="note-box">${NEXT_FAILED}</div></section>`);
    expect(failed).toContain('class="card task-strip"');
    expect(readyRows(failed)).toHaveLength(6);
    // An answer for another account is not shown, nor one while no account is.
    expect(render(dashboardData({ next: { ...view, accountId: 'rsn:iron tester' } }))).not.toContain('<div class="card-title">Next steps</div>');
    expect(render(dashboardData({ next: null }))).not.toContain('<div class="card-title">Next steps</div>');
  });

  it('dashboard: a step opens its page in Next steps, and All next steps the list, for the account of the steps', async () => {
    const data = dashboardData();
    const ctx = fakeContext(vi, { data });
    const [first] = firstSteps(data.next);

    await dashboard.actions['open-goal'](ctx, { goal: first.id });
    await dashboard.actions['show-next'](ctx, {});
    expect(ctx.navigate.mock.calls).toEqual([['next', nextGoalPatch(ACCOUNT, first.id)], ['next', nextListPatch(ACCOUNT)]]);
    // Only a step the card shows.
    const sixth = data.next.top[5];
    for (const goal of [sixth, 'quest:no-such-quest', 'slayer:current', '', undefined]) await dashboard.actions['open-goal'](ctx, { goal });
    expect(ctx.navigate).toHaveBeenCalledTimes(2);
    // Nothing without the steps.
    const without = fakeContext(vi, { data: dashboardData({ next: null, nextFailed: true }) });
    await dashboard.actions['open-goal'](without, { goal: first.id });
    await dashboard.actions['show-next'](without, {});
    expect(without.navigate).not.toHaveBeenCalled();
  });

  it('a part that could not be loaded says so, and the others stay on screen', () => {
    const noTask = render(dashboardData({ slayer: null, slayerFailed: true }));
    expect(noTask).toContain(`<div class="note-box">${SLAYER_FAILED}</div>`);
    expect(noTask).not.toContain('task-strip');
    expect(readyRows(noTask)).toHaveLength(6);

    const noList = render(dashboardData({ list: null, listFailed: true }));
    expect(cardOf(noList, 'Ready bosses')).toContain(`<div class="note-box">${LIST_FAILED}</div>`);
    expect(noList).toContain('class="card task-strip"');
    expect(noList).not.toContain('No boss is ready yet.');
  });

  it('shows a task or a list only for the account on screen', () => {
    // An answer of a moment where another account was active: shown at the next load, not now.
    const other = (view) => ({ ...view, accountId: 'rsn:iron tester' });
    const markup = render(dashboardData({ slayer: other(dashboardData().slayer), list: other(bossList()) }));

    expect(markup).not.toContain('task-strip');
    expect(markup).not.toContain('Ready bosses');
  });

  it('says once after an update what is new, above everything else, and puts it away for good', async () => {
    const updated = appSettings({ installed: { version: pkg.version, builtAt: NOW - 1000, since: NOW, previous: null } });
    const markup = render(dashboardData({ settings: updated }));
    expect(markup.indexOf(`GearScape is updated to ${pkg.version}`)).toBeGreaterThan(-1);
    expect(markup.indexOf('id="app-news"')).toBeLessThan(markup.indexOf('task-strip'));
    // Before an account is chosen as well.
    expect(render(dashboardData({ account: null, settings: updated }))).toContain('id="app-news"');

    const ctx = { api: { settings: { set: vi.fn(async () => ({})) } }, reload: vi.fn() };
    await dashboard.actions['news-seen'](ctx);
    expect(ctx.api.settings.set).toHaveBeenCalledExactlyOnceWith({ newsSeen: pkg.version });
    expect(ctx.reload).toHaveBeenCalledOnce();
    expect(render(dashboardData({ settings: { ...updated, newsSeen: pkg.version } }))).not.toContain('app-news');
    expect(render(dashboardData({ settings: null }))).not.toContain('app-news');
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

// The PvMAdvisor-style composition around the sections: hero, status strip, quick-grid.
describe('Dashboard composition', () => {
  const OPEN_VIEWS = ['bosses', 'next', 'playstyle', 'quests', 'upgrades'];

  it('renders the hero, the status strip and the quick-grid for an active account', () => {
    const markup = render(dashboardData());
    expect(markup).toContain('class="home-hero"');
    expect(markup).toContain('class="dev-status-bar"');
    expect(markup).toContain('class="quick-grid"');
    expect(markup).toContain('Test Main');
    expect(markup).not.toContain('onclick');
  });

  it('names the account mode as the Account view does, not by its key', () => {
    const strip = (mode) => render(dashboardData({ account: accountAnswer(testAccount({ mode })) })).match(/<div class="dev-status-bar">[\s\S]*?<\/div>/)[0];
    expect(strip('hardcore')).toContain('</span>Hardcore ironman</span>');
    expect(strip('ironman')).toContain('</span>Ironman</span>');
    expect(strip('ultimate')).toContain('</span>Ultimate ironman</span>');
    expect(strip('hardcore')).not.toContain('>hardcore<');
  });

  it('keeps every data-action of the existing sections', () => {
    const markup = render(dashboardData());
    for (const action of ['open-ready-boss', 'show-next', 'open-goal']) expect(markup).toContain(`data-action="${action}"`);
    expect(markup).toContain('class="boss-head"');
    expect(markup).toContain('class="ready-bosses"');
  });

  it('opens the quick-cards by an allowlisted view', () => {
    const markup = render(dashboardData());
    for (const view of OPEN_VIEWS) expect(markup).toContain(`data-action="open-view" data-view="${view}"`);
  });

  it('surfaces the Playstyle advisor as a quick card that opens the playstyle view', () => {
    const markup = render(dashboardData());
    expect(markup).toContain('data-action="open-view" data-view="playstyle"');
    expect(markup).toContain('Bosses that fit how you play.');
    const ctx = fakeContext(vi, { data: dashboardData() });
    dashboard.actions['open-view'](ctx, { view: 'playstyle' });
    expect(ctx.navigate).toHaveBeenCalledWith('playstyle');
  });

  it('calls the next view "Next steps" on the hero and the quick card, never "What\'s next"', () => {
    const markup = render(dashboardData());
    expect(markup).not.toContain("What's next");
    expect(markup).not.toContain('What&#39;s next');
    expect(markup).toContain('data-action="open-view" data-view="next">Next steps</button>');
    expect(markup).toMatch(/data-view="next"[^>]*>[\s\S]*?Next steps/);
  });

  it('has no hero on the first start', () => {
    const markup = render({ account: null, settings: appSettings(), sync: null, datasets: null }, {});
    expect(markup).not.toContain('home-hero');
    expect(markup).not.toContain('quick-grid');
  });

  it('open-view navigates only to an allowlisted view', () => {
    const ctx = fakeContext(vi, { data: dashboardData() });
    dashboard.actions['open-view'](ctx, { view: 'bosses' });
    expect(ctx.navigate).toHaveBeenCalledWith('bosses');
    ctx.navigate.mockClear();
    expect(dashboard.actions['open-view'](ctx, { view: 'nope' })).toBeUndefined();
    expect(ctx.navigate).not.toHaveBeenCalled();
  });

  describe('focus strip', () => {
    const focusOf = (overrides = {}) => ({
      target: { kind: 'boss', key: 'vorkath' },
      title: 'Vorkath',
      state: 'active',
      doNextCount: 2,
      freshness: { bank: { source: 'exporter', at: NOW - 7 * DAY }, equipment: null, inventory: null },
      ...overrides,
    });
    const withFocus = (focus) => {
      const data = dashboardData();
      data.next = { ...data.next, focus };
      return data;
    };

    it('dashboard: shows the focus in one line: title, count of steps, the stale chip and two controls', () => {
      const markup = render(withFocus(focusOf()));
      expect(markup).toContain('Vorkath');
      expect(markup).toMatch(/2 steps/);
      expect(markup).toContain('chip-label">Bank<');
      expect(markup).toContain('data-action="show-next"');
      expect(markup).toContain('Open plan');
      expect(markup).toContain('Change');
    });

    it('dashboard: a needs-input focus says it needs an answer, not a 0-step count', () => {
      const markup = render(withFocus(focusOf({ state: 'needs-input', doNextCount: 0 })));
      expect(markup).not.toMatch(/\d+ steps?/);
      expect(markup).toContain('Vorkath');
      expect(markup).toContain(sentence(reason('FOCUS_NEEDS_INPUT')));
    });

    it('dashboard: counts the focus own steps, not the capped dashboard list, and says "1 step"', () => {
      expect(render(withFocus(focusOf({ doNextCount: 1 })))).toMatch(/1 step\b(?!s)/);
      expect(render(withFocus(focusOf({ doNextCount: 12 })))).toContain('12 steps');
    });

    it('dashboard: a focus without old data has no chip; a settled focus says its state (from the catalogue), not a count', () => {
      const fresh = render(withFocus(focusOf({ freshness: { bank: { source: 'exporter', at: NOW }, equipment: null, inventory: null } })));
      expect(fresh).not.toContain('chip-label');
      const CODES = { prepared: 'FOCUS_PREPARED', completed: 'FOCUS_COMPLETED', gone: 'FOCUS_GONE', ready: 'FOCUS_READY' };
      for (const [state, code] of Object.entries(CODES)) {
        const markup = render(withFocus(focusOf({ state })));
        expect(markup).not.toMatch(/\d+ steps?/);
        expect(markup).toContain('Vorkath');
        // Identical wording to the next-steps Focus section: the shared reason catalogue.
        expect(markup).toContain(sentence(reason(code)));
      }
      // Spot-check the exact approved copy of the two that changed / were added.
      expect(render(withFocus(focusOf({ state: 'prepared' })))).toContain(sentence(reason('FOCUS_PREPARED')));
      expect(render(withFocus(focusOf({ state: 'ready' })))).toContain(sentence(reason('FOCUS_READY')));
    });

    it('dashboard: no focus shows the cold-start invitation with a Browse bosses nav button, and the rest of the page stays', () => {
      const data = withFocus(null);
      const part = toString(focusPart(data, data.next.accountId, NOW));
      expect(part).toContain('Pick something to work toward');
      expect(part).toContain('data-action="nav" data-view="bosses"');
      expect(part).toContain('Browse bosses');
      const markup = render(data);
      expect(markup).not.toContain('dash-focus');
      expect(markup).toContain('Pick something to work toward');
      expect(markup).toContain('quick-grid');
      const gone = dashboardData();
      delete gone.next.focus;
      expect(toString(focusPart(gone, gone.next.accountId, NOW))).toContain('data-view="bosses"');
      const nullSlayer = { ...withFocus(null), slayer: null };
      expect(render(nullSlayer)).toContain('quick-grid');
    });

    it('dashboard: a focus of another account is not shown', () => {
      const data = withFocus(focusOf());
      expect(focusPart(data, 'other', NOW)).toBe('');
    });
  });
});
