import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { BOSS_ICON_FILES, useBossIcons } from '../../../src/renderer/components/bossIcon.js';
import { toString } from '../../../src/renderer/html.js';
import account, {
  caSummary,
  diarySummary,
  modeBadge,
  questSummary,
  rankedActivities,
} from '../../../src/renderer/views/account.js';
import { addAccount, rsnInput } from '../../../src/renderer/views/addAccount.js';
import { SKILL_TAB_ORDER } from '../../../src/renderer/components/skillGrid.js';
import {
  HOSTILE,
  HOSTILE_ESCAPED,
  KNOWN_ACCOUNTS,
  MINUTE,
  NOW,
  DAY,
  accountAnswer,
  accountData,
  appSettings,
  count,
  datasets,
  fakeContext,
  fullAccount,
  playsOnMain,
  section,
  skills,
  summary,
  syncState,
  syncWithHiscores,
  testAccount,
} from './samples.js';

const ACCOUNT_ID = '-1234567890123456789';
const DASH = '\u2014';

const render = (data, state = {}) => toString(account.render(data, { now: NOW, ...state }));
// The view with an account on screen. Unless a test says otherwise, sync reports that the
// hiscores answered for that account 12 minutes ago.
const shown = (active, state, sync = syncState()) => render({ active, known: [], sync }, state);
// How many freshness chips a piece of markup holds.
const chips = (markup) => (markup.match(/<span class="chip(?: chip-old)?">/g) ?? []).length;
// The card with that title, up to the end of its section.
const card = (markup, title) => {
  const start = markup.indexOf(`<div class="card-title">${title}</div>`);
  return start === -1 ? null : markup.slice(start, markup.indexOf('</section>', start));
};
// The rows of the kill counts: [name, count, the icon in front of the name or ''].
const killCountRows = (table) =>
  [...table.matchAll(/<tr><td><span class="kc-icon" aria-hidden="true">((?:<img [^>]*>)?)<\/span>([^<]*)<\/td><td class="num">([^<]*)<\/td><\/tr>/g)].map(
    (row) => [row[2], row[3], row[1]],
  );

describe('account view', () => {
  it('is the view the contract describes', () => {
    expect(account.id).toBe('account');
    expect(account.title).toBe('Account');
    expect(account.load).toBeTypeOf('function');
    expect(account.render).toBeTypeOf('function');
    expect(Object.keys(account.actions)).toEqual(['add-account', 'clear-unusable', 'gear-own-save', 'market-answer', 'market-open', 'market-close', 'market-undo']);
    // From the navigation it opens with nothing open about where the account plays, and nothing said of an earlier try.
    expect(account.home()).toStrictEqual({ marketOpen: undefined, marketPick: undefined, marketProblem: undefined, gearProblem: undefined });
    expect(Object.keys(account.inputs)).toEqual(['rsn', 'default-account']);
  });

  // The sync cycle creates accounts while none is shown and tells the page with this event only.
  // Without it a view that loaded before the first cycle would never list them.
  it('is rendered again when a sync cycle reports', () => {
    expect(account.reloadOn).toEqual(['sync-status']);
  });
});

describe('load', () => {
  // The sync state says whether the hiscores were reached for the account, which decides how a
  // missing section is worded; the settings and the known accounts are what the account menu
  // shows; the datasets what a first start says of the wiki data.
  const fakeApi = (active, status = datasets(), market = playsOnMain()) => ({
    market: { get: vi.fn(async () => { if (market instanceof Error) throw market; return market; }) },
    account: { get: vi.fn(async () => active) },
    accounts: { list: vi.fn(async () => KNOWN_ACCOUNTS()), state: vi.fn(async () => syncState()) },
    settings: { get: vi.fn(async () => appSettings()) },
    data: { status: vi.fn(async () => { if (status instanceof Error) throw status; return status; }) },
  });

  it('asks for the account, the sync state, the settings, the known accounts, the state of the wiki data and where it plays', async () => {
    const api = fakeApi(accountAnswer());

    expect(await account.load(api, {})).toEqual(accountData());
    for (const call of [api.account.get, api.accounts.state, api.settings.get, api.accounts.list, api.data.status, api.market.get]) expect(call).toHaveBeenCalledExactlyOnceWith();
  });

  it('answers null for the state of the wiki data where it cannot be asked for', async () => {
    expect(await account.load(fakeApi(null, new Error('no status'), null), {})).toEqual(accountData({ active: null, datasets: null, market: null }));
  });

  // Another account can become the active one between the two questions.
  it('takes nothing about where another account plays, and shows the page without it where it cannot be asked for', async () => {
    for (const market of [playsOnMain({ accountId: '5' }), null, new Error('no answer')]) {
      expect(await account.load(fakeApi(accountAnswer(), datasets(), market), {})).toEqual(accountData({ market: null }));
    }
  });

  it('forgets what was open about where it plays when another account is shown, and keeps it for the same one', async () => {
    const gearProblem = { key: null, field: 'save', code: 'not-now' };
    const state = { marketOpen: true, marketPick: 'main', marketProblem: 'saved', gearProblem, removing: '5' };
    await account.load(fakeApi(accountAnswer()), state);
    expect(state).toEqual({ marketOpen: true, marketPick: 'main', marketProblem: 'saved', gearProblem, removing: '5', accountId: ACCOUNT_ID });
    await account.load(fakeApi(accountAnswer()), state);
    expect(state.marketOpen).toBe(true);
    await account.load(fakeApi(accountAnswer(testAccount({ id: '5' }))), state);
    expect(state).toEqual({ removing: '5', accountId: '5' });
    // No account is another one too.
    Object.assign(state, { marketOpen: true });
    await account.load(fakeApi(null), state);
    expect(state).toEqual({ removing: '5', accountId: null });
  });
});

describe('render with an account', () => {
  it('shows the name, the mode, the combat level and the total level', () => {
    const markup = shown(accountAnswer());

    expect(markup).toContain('<div class="profile-avatar-big">T</div>');
    expect(markup).toContain('<div class="profile-name-big">Test Main <span class="badge badge-gold">Main</span></div>');
    expect(markup).toContain('Combat level: <span>103</span>');
    expect(markup).toMatch(/<div class="stat-val gold">1,591<\/div>\s*<div class="stat-label">Total level<\/div>/);
  });

  it('shows a chip only for a section older than a day; the Sources panel says where every section came from', () => {
    const markup = shown(accountAnswer());
    const header = markup.slice(0, markup.indexOf('<section'));

    // Of the twelve sections of the sample two are older than a day: what RuneLite's files hold.
    expect(chips(header)).toBe(2);
    expect(header).toContain('<span class="chip chip-old"><span class="chip-label">RuneLite kill counts</span><span class="chip-source">RuneLite</span><span class="chip-age">changed 2 d ago</span>');
    expect(header).not.toContain('Skills</span>');
    // Two days later every one is.
    expect(chips(shown(accountAnswer(), { now: NOW + 2 * DAY }).split('<section')[0])).toBe(12);
  });

  it('shows no chip for sections of today, and says nothing of them', () => {
    const markup = shown(accountAnswer(testAccount({ sections: { skills: section(skills(), 'hiscores', MINUTE) } })));
    const header = markup.slice(0, markup.indexOf('<section'));

    expect(chips(header)).toBe(0);
    expect(header).not.toContain('Nothing synced');
  });

  it("shows the 24 skills with their levels, in the order of the game's skill tab", () => {
    const skillsCard = card(shown(accountAnswer()), 'Skills');
    const names = [...skillsCard.matchAll(/<div class="skill-name-sm">([^<]*)<\/div>/g)].map((match) => match[1].toLowerCase());

    expect(count(skillsCard, '<div class="skill-item-full"')).toBe(24);
    expect(skillsCard).toContain('<div class="skill-grid-full skill-grid-tab">');
    expect(names).toEqual(SKILL_TAB_ORDER);
    // One neutral colour for a level, gold for 99 alone.
    expect(skillsCard).toContain('<div class="skill-level-sm level-known">82</div>');
    expect(skillsCard).not.toMatch(/level-(?:high|mid|low)/);
    expect(skillsCard).not.toContain('level-unknown');
    expect(skillsCard).not.toContain('is not ranked');
  });

  it('lists kill counts from the hiscores, highest first', () => {
    const table = card(shown(accountAnswer()), 'Boss kill counts');

    expect(killCountRows(table)).toEqual([
      ['Zulrah', '1,204', ''],
      ['Clue Scrolls (all)', '310', ''],
      ['Vorkath', '310', ''],
      ['Giant Mole', '55', ''],
    ]);
    // Of today: the Sources panel says where the counts came from.
    expect(table).not.toContain('class="chip');
    // The table is as wide as a name and a count need, so each count stands next to its name.
    expect(shown(accountAnswer())).toContain('<section class="card account-kc">');
  });

  it('puts RuneLite\'s icon of a boss in front of its name, and an empty tile of the same size in front of anything else', () => {
    const ICONS = 'bundle/assets/boss-icons/';
    useBossIcons(Object.fromEntries(BOSS_ICON_FILES.map((file) => [file, `${ICONS}${file}`])));
    try {
      const sections = { activities: section({ Zulrah: 1204, 'Clue Scrolls (all)': 310, "Kree'Arra": 20, Yama: 3, 'LMS - Rank': 900 }, 'hiscores') };
      const table = card(shown(accountAnswer(testAccount({ sections }))), 'Boss kill counts');
      const icon = (file) => `<img class="boss-icon" src="${ICONS}${file}" alt="" width="24" height="22" loading="lazy" decoding="async">`;

      // At its own size, by the name the hiscores give the boss. Yama is a boss RuneLite has no
      // icon of; a clue scroll and a minigame are no bosses.
      expect(killCountRows(table)).toEqual([
        ['Zulrah', '1,204', icon('zulrah.png')],
        ['LMS - Rank', '900', ''],
        ['Clue Scrolls (all)', '310', ''],
        ['Kree&#39;Arra', '20', icon('kreearra.png')],
        ['Yama', '3', ''],
      ]);
      // The tile is decoration: the name beside it is read.
      expect(count(table, '<span class="kc-icon" aria-hidden="true">')).toBe(5);
    } finally {
      useBossIcons({});
    }
  });

  describe('the collection log', () => {
    const withActivities = (activities) => card(shown(accountAnswer(testAccount({ sections: { activities: section(activities, 'hiscores') } }))), 'Boss kill counts');

    it('shows the collection-log total, without a sentence about what is not known of it', () => {
      const killCounts = withActivities({ Zulrah: 1204, 'Collections Logged': 1412, Vorkath: 310 });

      expect(killCounts).toContain('<div class="card-note">Collections logged: 1,412</div>');
      expect(killCounts).not.toContain('not available');
      // The total stands once. It is no boss and is not listed among them.
      expect(count(killCounts, '1,412')).toBe(1);
      expect(killCounts).not.toContain('Collections Logged</td>');
      expect(count(killCounts, '<tr><td>')).toBe(2);
      // Under the table, not above it.
      expect(killCounts.indexOf('Collections logged:')).toBeGreaterThan(killCounts.indexOf('</table>'));
    });

    it('says nothing about the collection log when the activity is unknown', () => {
      const cases = [
        { Zulrah: 1204, Vorkath: 310 },
        { Zulrah: 1204, 'Collections Logged': null },
        { Zulrah: 1204, 'Collections Logged': 'many' },
        {},
      ];
      for (const activities of cases) {
        const killCounts = withActivities(activities);

        expect(killCounts).not.toContain('ollection');
        expect(killCounts).not.toContain('card-note');
      }
      // Without the activities section nothing is known about it either.
      expect(shown(accountAnswer(testAccount()))).not.toContain('ollection');
      // The sample account is not ranked in it.
      expect(shown(accountAnswer())).not.toContain('ollection');
    });

    it('shows a total of 0 as 0: the hiscores rank it, so it is known', () => {
      expect(withActivities({ Zulrah: 12, 'Collections Logged': 0 })).toContain('<div class="card-note">Collections logged: 0</div>');
    });

    it('shows the total under the "not ranked" text when it is all the hiscores rank', () => {
      const killCounts = withActivities({ 'Collections Logged': 37 });

      expect(killCounts).toContain('<div class="empty-title">Not ranked on the hiscores yet</div>');
      expect(killCounts).not.toContain('<table');
      expect(killCounts).toContain('<div class="card-note">Collections logged: 37</div>');
    });

    it('looks the activity up by its own name only', () => {
      const activities = JSON.parse('{ "Zulrah": 12, "__proto__": 5, "collections logged": 9 }');

      expect(withActivities(activities)).not.toContain('Collections logged:');
    });
  });

  // The Dashboard and the Slayer view show the task; the Account view said it a third time.
  it('has no Slayer card: the task is the Dashboard\'s and the Slayer view\'s', () => {
    expect(card(shown(accountAnswer()), 'Slayer')).toBeNull();
    expect(shown(accountAnswer())).not.toContain('Abyssal demons');
  });

  it('sums up quests, diaries and combat achievements', () => {
    const progress = card(shown(accountAnswer()), 'Quests, diaries and combat achievements');

    expect(progress).toMatch(/Quests<\/div>\s*<div class="stat-val">2 of 4<\/div>\s*<div class="stat-sub">finished, 1 in progress<\/div>/);
    expect(progress).toMatch(/Achievement diaries<\/div>\s*<div class="stat-val">3 of 8<\/div>/);
    expect(progress).toContain('tiers done. Easy 2/2 \u00b7 Medium 1/2 \u00b7 Hard 0/2 \u00b7 Elite 0/2');
    expect(progress).toMatch(/Combat achievements<\/div>\s*<div class="stat-val">45 of 94<\/div>/);
    expect(progress).toContain('tasks done. Easy 33/38 \u00b7 Medium 12/56');
    expect(progress).not.toContain('Plugin Hub');
  });

  it('carries no inline event handler', () => {
    expect(shown(accountAnswer())).not.toMatch(/\son[a-z]+\s*=/i);
  });
});

describe('render when values are unknown', () => {
  it('says the combat level is unknown and shows a dash for the total level', () => {
    const markup = shown(accountAnswer(fullAccount(), { combatLevel: null, totalLevel: null }));

    expect(markup).toContain('Combat level: <span class="unknown">unknown</span>');
    expect(markup).not.toMatch(/Combat level: <span>\d/);
    expect(markup).toContain(`<div class="stat-val gold">${DASH}</div>`);
  });

  it('shows ? for a skill the hiscores do not rank, and explains it', () => {
    const { runecraft, sailing, ...ranked } = skills();
    const skillsCard = card(shown(accountAnswer(testAccount({ sections: { skills: section(ranked, 'hiscores') } }))), 'Skills');

    expect(count(skillsCard, '<div class="skill-level-sm level-unknown">?</div>')).toBe(2);
    expect(skillsCard).toContain('A skill shown as ? is not ranked on the hiscores, so its level is not known.');
    // The two unranked skills are level 9 and level 1 in the sample: neither number may appear.
    expect(skillsCard).not.toMatch(/skill-level-sm[^>]*>(?:9|1)</);
    expect(runecraft.level + sailing.level).toBe(10);
  });

  it('has an empty state instead of a grid when the skills section is missing', () => {
    const skillsCard = card(shown(accountAnswer(testAccount())), 'Skills');

    expect(skillsCard).toContain('<div class="empty-title">Skills unknown</div>');
    expect(skillsCard).not.toContain('skill-item-full');
  });

  it.each([
    ['the activities section is missing', {}],
    ['the account is ranked in nothing', { activities: section({}, 'hiscores') }],
    ['no activity has a number', { activities: section({ Zulrah: null, Vorkath: 'many' }, 'hiscores') }],
  ])('says "Not ranked on the hiscores yet" when %s', (_case, sections) => {
    const table = card(shown(accountAnswer(testAccount({ sections }))), 'Boss kill counts');

    expect(table).toContain('<div class="empty-title">Not ranked on the hiscores yet</div>');
    expect(table).not.toContain('<table');
  });

  it('leaves an activity without a number out instead of showing 0', () => {
    const sections = { activities: section({ Zulrah: 12, Vorkath: null, Kraken: undefined }, 'hiscores') };
    const table = card(shown(accountAnswer(testAccount({ sections }))), 'Boss kill counts');

    expect(count(table, '<tr><td>')).toBe(1);
    expect(table).not.toContain('Vorkath');
    expect(table).not.toContain('>0<');
  });

  it('explains how to get quests, diaries and combat achievements when none is known', () => {
    const progress = card(shown(accountAnswer(testAccount())), 'Quests, diaries and combat achievements');

    expect(progress).toContain('<div class="empty-title">Quests, diaries and combat achievements unknown</div>');
    expect(progress).toContain('<strong>Account Data Exporter</strong>');
    expect(progress).toContain('data-action="open-external" data-url="https://runelite.net/plugin-hub"');
    expect(progress).not.toContain('stat-box');
  });

  it('shows the stat row as three boxes, each with a stat icon', () => {
    const progress = card(shown(accountAnswer(fullAccount())), 'Quests, diaries and combat achievements');

    expect(progress).toContain('<div class="stats-grid account-stats">');
    expect(count(progress, '<svg class="stat-icon" aria-hidden="true"')).toBe(3);
    expect(count(progress, '<div class="stat-box">')).toBe(3);
    expect(count(progress, '<div class="stat-label">')).toBe(3);
  });

  it('marks the one that is missing as unknown when the others are known', () => {
    const { quests, ca } = fullAccount().sections;
    const progress = card(shown(accountAnswer(testAccount({ sections: { quests, ca } }))), 'Quests, diaries and combat achievements');

    expect(progress).toMatch(/Achievement diaries<\/div>\s*<div class="stat-val">unknown<\/div>/);
    expect(progress).toMatch(/Quests<\/div>\s*<div class="stat-val">2 of 4<\/div>/);
    expect(progress).not.toContain('0 of 0');
  });

  it('shows an account without a known mode as such', () => {
    const markup = shown(accountAnswer(testAccount({ mode: 'unknown', modeSource: null })));

    expect(markup).toContain('<span class="badge badge-muted">Mode unknown</span>');
  });
});

// "Not ranked" is something the hiscores say. While they have said nothing, a missing section is
// not known to mean that, and the cards must not word it as if it were.
describe('render when skills and kill counts are missing', () => {
  const NOT_RANKED = '<div class="empty-title">Not ranked on the hiscores yet</div>';
  const SKILLS_NOT_RANKED = 'The account is not ranked on the hiscores, and RuneLite has not reported its levels.';
  const bare = () => accountAnswer(testAccount(), { combatLevel: null, totalLevel: null });
  const cards = (sync) => {
    const markup = shown(bare(), {}, sync);
    return { markup, skillsCard: card(markup, 'Skills'), killCounts: card(markup, 'Boss kill counts') };
  };

  it('says "not ranked" when the hiscores answered for the account', () => {
    const { skillsCard, killCounts } = cards(syncWithHiscores({ at: NOW - MINUTE, error: null }));

    expect(killCounts).toContain(NOT_RANKED);
    expect(killCounts).toContain('A kill count shows up here once the hiscores rank the account for that boss.');
    expect(skillsCard).toContain('<div class="empty-title">Skills unknown</div>');
    expect(skillsCard).toContain(SKILLS_NOT_RANKED);
  });

  it('says that the hiscores could not be reached, with the error, when the last attempt failed', () => {
    const { markup, skillsCard, killCounts } = cards(syncWithHiscores({ at: null, error: 'Could not reach secure.runescape.com' }));

    for (const part of [skillsCard, killCounts]) {
      expect(part).toContain('<div class="empty-title">The hiscores could not be reached</div>');
      expect(part).toContain('<div class="empty-desc">Could not reach secure.runescape.com</div>');
    }
    expect(markup).not.toContain('ot ranked');
    expect(markup).not.toContain('Skills unknown');
  });

  it('says the same when an earlier answer was followed by an attempt that failed', () => {
    const { markup, killCounts } = cards(syncWithHiscores({ at: NOW - 20 * MINUTE, error: 'secure.runescape.com did not answer in time' }));

    expect(killCounts).toContain('<div class="empty-title">The hiscores could not be reached</div>');
    expect(killCounts).toContain('secure.runescape.com did not answer in time');
    expect(markup).not.toContain('ot ranked');
  });

  it('says "Hiscores not loaded yet" while the hiscores have not been asked', () => {
    const { markup, skillsCard, killCounts } = cards(syncWithHiscores({ at: null, error: null }));

    expect(killCounts).toContain('<div class="empty-title">Hiscores not loaded yet</div>');
    expect(killCounts).toContain('Kill counts show up here once the hiscores have answered.');
    expect(skillsCard).toContain('<div class="empty-title">Hiscores not loaded yet</div>');
    expect(skillsCard).toContain('Levels show up here once the hiscores have answered.');
    expect(markup).not.toContain('ot ranked');
    expect(markup).not.toContain('could not be reached');
  });

  // The hiscores did answer here: they list no such player. That is neither "not ranked in
  // anything yet" nor "could not be reached".
  it('says that the hiscores do not list the player when that is their answer', () => {
    const { markup, skillsCard, killCounts } = cards(syncWithHiscores({ at: null, error: 'not found on hiscores' }));

    for (const part of [skillsCard, killCounts]) {
      expect(part).toContain('<div class="empty-title">Not found on the hiscores</div>');
      expect(part).toContain('The hiscores list no player with this name.');
    }
    expect(markup).not.toContain('ot ranked');
    expect(markup).not.toContain('could not be reached');
  });

  it('knows "not found" by the text the sync orchestrator records for it', () => {
    const orchestrator = readFileSync(new URL('../../../src/main/sync/index.js', import.meta.url), 'utf8');

    expect(orchestrator).toContain("const NOT_FOUND = 'not found on hiscores';");
  });

  it.each([
    ['the status is that of another account', syncState({ activeId: 'rsn:iron tester' })],
    ['no account is the active one for sync', syncState({ activeId: null })],
    ['the sync state has no hiscores entry', syncState({ providers: {} })],
    ['the sync state is missing', undefined],
    ['the sync state is null', null],
  ])('takes the hiscores as not loaded when %s', (_case, sync) => {
    const markup = render({ active: bare(), known: [], sync });

    expect(count(markup, '<div class="empty-title">Hiscores not loaded yet</div>')).toBe(2);
    expect(markup).not.toContain('ot ranked');
  });

  it('escapes the error text', () => {
    const { markup } = cards(syncWithHiscores({ at: null, error: HOSTILE }));

    expect(markup).not.toContain('<img src=x');
    expect(count(markup, `<div class="empty-desc">${HOSTILE_ESCAPED}</div>`)).toBe(2);
  });

  // A section that is there was fetched: what it says stands, whatever happened to a later attempt.
  it('keeps showing skills and kill counts that are there when a later attempt failed', () => {
    const markup = shown(accountAnswer(), {}, syncWithHiscores({ at: NOW - 20 * MINUTE, error: 'Could not reach secure.runescape.com' }));

    expect(count(card(markup, 'Skills'), '<div class="skill-item-full"')).toBe(24);
    expect(card(markup, 'Boss kill counts')).toContain('</span>Zulrah</td>');
    expect(markup).not.toContain('could not be reached');
  });

  it('says "not ranked" for a kill count section that is there and empty, whatever sync reports', () => {
    const sections = { activities: section({}, 'hiscores') };
    const markup = shown(accountAnswer(testAccount({ sections })), {}, syncWithHiscores({ at: null, error: 'Could not reach secure.runescape.com' }));

    expect(card(markup, 'Boss kill counts')).toContain(NOT_RANKED);
  });
});

describe('render with hostile data', () => {
  it('escapes everything that comes from the account', () => {
    const hostile = fullAccount({
      rsn: HOSTILE,
      mode: HOSTILE,
    });
    hostile.sections.activities = section({ [HOSTILE]: 5 }, HOSTILE, 3 * DAY);
    hostile.sections.ca = section({ tiers: [{ name: HOSTILE, completed: 1, total: 2 }] }, 'exporter');
    hostile.sections.quests = section({ [HOSTILE]: HOSTILE }, 'exporter');

    const markup = shown(accountAnswer(hostile));

    expect(markup).not.toContain('<img src=x');
    expect(count(markup, HOSTILE_ESCAPED)).toBeGreaterThanOrEqual(5);
    expect(markup).toContain('<span class="badge badge-muted">Mode unknown</span>');
  });

  it('survives sections of the wrong shape', () => {
    const odd = testAccount({
      sections: {
        skills: section('levels', 'hiscores'),
        activities: section(['Zulrah'], 'hiscores'),
        slayer: section({}, 'runelite'),
        quests: section([], 'exporter'),
        diaries: section({ Ardougne: null, Varrock: 'done' }, 'exporter'),
        ca: section({ tiers: 'all' }, 'exporter'),
        bank: null,
      },
    });

    const markup = shown(accountAnswer(odd, {}));

    // Each of these sections is there, so none of them is worded as "not loaded".
    expect(markup).not.toContain('Hiscores not loaded yet');
    expect(count(markup, 'level-unknown')).toBe(24);
    expect(markup).toContain('Not ranked on the hiscores yet');
    expect(markup).toMatch(/Quests<\/div>\s*<div class="stat-val">0 of 0<\/div>/);
  });
});

describe('the account menu of the head', () => {
  it('is folded under "Switch account", and holds the menu and the form to add an account by name', () => {
    const closed = shown(accountAnswer());
    expect(closed).toContain('<div class="fold account-switch"><button type="button" class="fold-toggle" id="fold-accounts" data-action="fold" data-fold="accounts" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>Switch account</button></div>');
    expect(closed).not.toContain('data-input="rsn"');

    const open = render(accountData(), { shared: { folds: { accounts: true } } });
    const menu = open.slice(open.indexOf('<div class="fold-body">'));
    expect(menu).toContain('<div class="account-menu" role="group" aria-label="Account shown">');
    expect(menu).toContain('data-action="account-follow"');
    expect(menu).toContain('data-action="account-use" data-id="rsn:iron tester"');
    expect(menu).toContain('data-input="default-account"');
    expect(menu).toMatch(/<div class="account-add"><div class="account-menu-title">Add an account by name<\/div><div class="form-row">\s*<input type="text"[^>]*data-input="rsn"/);
  });

  it('asks in the menu whether to remove an account while the question is open, also while no account is shown', () => {
    const asking = { shared: { folds: { accounts: true } }, removing: 'rsn:iron tester' };
    const question = '<div class="account-confirm-text" id="account-confirm-text">Remove <strong>Iron Tester</strong>? It stays hidden until you show it again in Settings. What you entered in Bank and My Trades, the days you used your gear and the Grand Exchange offers GearScape saw stay on this computer and come back with it. Everything else you entered for it, such as owned items and setup choices, is deleted.</div>';

    expect(render(accountData(), asking)).toContain(question);
    expect(render(accountData({ active: null, sync: syncState({ activeId: null, reason: 'none' }) }), { removing: 'rsn:iron tester' })).toContain(question);
    expect(render(accountData(), { shared: { folds: { accounts: true } } })).toContain('id="account-remove-rsn_3airon_20tester"');
  });

  it('says how to get an added account shown while another one is, and that it is when it is', () => {
    const open = { shared: { folds: { accounts: true } } };
    const added = { added: { id: 'rsn:iron tester', rsn: 'Iron Tester' } };

    expect(render(accountData(), { ...open, ...added })).toContain('<span class="form-ok">Added Iron Tester. To show it, choose it above.</span>');
    expect(render(accountData({ sync: syncState({ activeId: 'rsn:iron tester' }) }), { ...open, ...added })).toContain('<span class="form-ok">Added Iron Tester. It is the account shown now.</span>');
    expect(render(accountData(), { ...open, added: { id: 'x', rsn: HOSTILE } })).toContain(`Added ${HOSTILE_ESCAPED}.`);
  });
});

describe('whose save RuneLite shows', () => {
  const TWO_NAMES = { why: 'two-names', canClaim: true, isKnown: true, name: 'Test Main' };
  const LEAGUE = { ...TWO_NAMES, why: 'other-mode', canClaim: false };
  const shows = (fields, state) => render(accountData({ sync: syncState(fields) }), state);
  const SAID = 'You said that RuneLite shows Test Main&#39;s own save.';

  it('says that another one is shown, with the button where only the player can tell', () => {
    expect(shows({ otherSave: LEAGUE })).toContain('RuneLite shows another save of Test Main, so nothing of it is counted here.');
    expect(shows({ otherSave: LEAGUE })).not.toContain('gear-own-save');
    expect(shows({ otherSave: TWO_NAMES })).toContain('data-action="gear-own-save">This is my own save</button>');
  });

  it('says that the player said so, with the way to take it back, while that is what counts', () => {
    expect(shows({ ownSaid: 'Test Main' })).toContain(SAID.replace('&#39;', "'"));
    expect(shows({ ownSaid: 'Test Main' })).toContain('data-own="no">Take it back</button>');
    // A League is shown by now, of which the player has said nothing.
    expect(shows({ ownSaid: 'Test Main', otherSave: LEAGUE })).toContain('RuneLite shows another save');
    expect(shows({ ownSaid: 'Test Main', otherSave: LEAGUE })).not.toContain('Take it back</button>');
  });

  // Of what most players see every day, nothing is new.
  it('says nothing to a player whose own save is shown, and nothing of another account', () => {
    for (const fields of [{}, { otherSave: false, ownSaid: null }, { activeId: 'rsn:iron tester', otherSave: LEAGUE, ownSaid: 'Iron Tester' }]) {
      const markup = shows(fields);
      expect(markup).not.toContain('own-save');
      expect(markup).not.toContain('another save');
    }
  });

  it('sends the word of the player for the account on screen, and its taking back, once each', async () => {
    const ownSave = vi.fn(async () => ({ ok: true }));
    const ctx = fakeContext(vi, { api: { portfolio: { ownSave } }, data: accountData(), state: { accountId: ACCOUNT_ID } });
    await account.actions['gear-own-save'](ctx, {}, { detail: 1 });
    await account.actions['gear-own-save'](ctx, {}, { detail: 2 });
    await account.actions['gear-own-save'](ctx, { own: 'no' }, { detail: 1 });
    expect(ownSave.mock.calls).toEqual([[{ accountId: ACCOUNT_ID }], [{ accountId: ACCOUNT_ID, isOwn: false }]]);
    expect(ctx.reload).toHaveBeenCalledTimes(2);
    expect(ctx.focus.mock.calls[0]).toEqual(['[id="own-save"]']);
  });

  it('says beside it that it could not be done, and forgets that with the account', async () => {
    const ctx = fakeContext(vi, { api: { portfolio: { ownSave: vi.fn(async () => ({ error: 'not-now' })) } }, data: accountData(), state: { accountId: ACCOUNT_ID } });
    await account.actions['gear-own-save'](ctx, {}, { detail: 1 });
    expect(shows({ otherSave: TWO_NAMES }, ctx.state)).toContain('That can&#39;t be changed right now.');
    // The line is gone by itself, but not what came of the click.
    expect(shows({}, ctx.state)).toContain('That can&#39;t be changed right now.');
  });
});

describe('the marks "I can\'t use this"', () => {
  // Quiet for everybody, and there for everybody: also a main that was seen in the game can say that it was not so.
  it('says at its foot where the account plays, with the way to change it', () => {
    const markup = render(accountData());
    const foot = markup.slice(markup.lastIndexOf('</section>'));

    expect(foot).toContain('<span>Plays on: Main game, seen in the game</span>');
    expect(foot).toContain('data-action="market-open"');
    expect(foot).not.toContain('market-box');
    expect(count(markup, 'market-plays')).toBe(1);
    expect(render(accountData({ market: null }))).not.toContain('market-plays');

    const opened = render(accountData(), { marketOpen: true });
    expect(opened).toContain('id="market-box"');
    expect(opened).toContain('data-action="market-close"');
  });

  it('sends an answer for the account it was drawn for', async () => {
    const answer = vi.fn(async () => ({ ok: true }));
    const data = accountData({ market: playsOnMain({ market: 'unknown', basis: null, ask: 'now', periods: [] }) });
    const state = { marketOpen: true, accountId: ACCOUNT_ID };
    expect(render(data, state)).toContain(`data-account="${ACCOUNT_ID}"`);
    const ctx = fakeContext(vi, { api: { market: { answer } }, data, state });

    await account.actions['market-answer'](ctx, { market: 'hardcore', when: 'since', account: ACCOUNT_ID }, { detail: 1 });
    expect(answer.mock.calls).toEqual([[{ accountId: ACCOUNT_ID, market: 'hardcore', when: 'since' }]]);
    expect(ctx.state.marketProblem).toBe('saved');
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('counts the items the account has marked, with the way to clear the marks; nothing while there are none', () => {
    const marked = shown(accountAnswer(testAccount({ manual: { unusable: [4151, 11802] } })));

    expect(marked).toContain('<div class="account-marks">Items marked as not usable in a setup: 2 <button type="button" class="btn btn-sm" data-action="clear-unusable">Clear the marks</button></div>');
    expect(shown(accountAnswer())).not.toContain('account-marks');
    expect(shown(accountAnswer(testAccount({ manual: null })))).not.toContain('account-marks');
  });

  it('clear-unusable takes back every mark of the account on screen, naming it, and shows the view again', async () => {
    const setManual = vi.fn(async () => null);
    const ctx = fakeContext(vi, { api: { account: { setManual } }, data: accountData() });

    await account.actions['clear-unusable'](ctx);
    expect(setManual.mock.calls).toEqual([[{ unusable: [] }, '-1234567890123456789']]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);

    // Without an account on screen nothing is sent, and the view is shown again.
    const none = fakeContext(vi, { api: { account: { setManual } }, data: accountData({ active: null }) });
    await account.actions['clear-unusable'](none);
    expect(setManual).toHaveBeenCalledTimes(1);
    expect(none.reload).toHaveBeenCalledTimes(1);
  });

  it('default-account stores the account for while nobody is logged in and shows the view again', async () => {
    const set = vi.fn(async () => ({}));
    const ctx = fakeContext(vi, { api: { settings: { set } } });

    await account.inputs['default-account'](ctx, 'rsn:iron tester');
    await account.inputs['default-account'](ctx, '');
    expect(set.mock.calls).toEqual([[{ defaultAccountId: 'rsn:iron tester' }], [{ defaultAccountId: null }]]);
    expect(ctx.reload).toHaveBeenCalledTimes(2);
  });
});

describe('render without an account', () => {
  it('is the first start: how to get connected, with the field to add an account by name', () => {
    const markup = render(accountData({ active: null, accounts: [] }));

    expect(markup).toContain('<div class="card-title">Get connected</div>');
    expect(markup).toContain('Log in to the game through RuneLite');
    expect(markup).toContain('Install the Account Data Exporter plugin');
    expect(markup).toMatch(/<input type="text"[^>]*data-input="rsn"[^>]*data-enter="add-account"[^>]*maxlength="12"[^>]*value="">/);
    expect(markup).toContain('<button type="button" class="btn btn-primary" data-action="add-account">Add account</button>');
    expect(markup).toContain('<div class="form-message" id="add-account-message"></div>');
    expect(markup).not.toContain('account-menu');
  });

  it('keeps the typed name when the view is rendered again', () => {
    const markup = render(accountData({ active: null }), { rsn: 'Iron "Tester"' });

    expect(markup).toContain('value="Iron &quot;Tester&quot;"');
  });

  it.each([
    ['not-found', 'No player with that name on the hiscores'],
    ['invalid', 'That is not a valid player name'],
    ['network', 'Could not reach the hiscores'],
    ['something new', 'The account could not be added'],
    ['constructor', 'The account could not be added'],
  ])('shows the error %s as "%s"', (addError, text) => {
    const markup = render(accountData({ active: null }), { addError });

    expect(markup).toContain(`<span class="form-error" role="alert">${text}</span>`);
  });

  it('says that the lookup is running', () => {
    const markup = render(accountData({ active: null }), { adding: 'Iron Tester', addError: 'network' });

    expect(markup).toContain('Looking up Iron Tester on the hiscores\u2026');
    expect(markup).not.toContain('form-error');
  });

  it('offers the accounts the app knows in the account menu', () => {
    const markup = render(accountData({ active: null, sync: syncState({ activeId: null, reason: 'none' }) }));

    expect(markup).toContain('<div class="account-menu" role="group" aria-label="Account shown">');
    expect(markup).toContain('data-action="account-use" data-id="-1234567890123456789"');
    expect(markup).toContain('data-action="account-use" data-id="rsn:iron tester"');
  });

  // The question of the menu falls back on its way to Settings once the last account shown is removed.
  it('says so where every account the app knows is hidden, with the way to them in Settings', () => {
    const markup = render(accountData({ active: null, accounts: [], settings: appSettings({ hiddenAccountIds: ['7300000000000000001', 'rsn:legacy one'] }) }));

    expect(markup).toContain('<div class="card-title">Get connected</div>');
    expect(markup).toContain(
      '<section class="card"><div class="account-menu" role="group" aria-label="Account shown"><div class="account-menu-title">Account shown</div>' +
        '<div class="account-menu-status">Every account GearScape knows is hidden. Show one again under Manage accounts, or add one by name.</div>' +
        '<button type="button" class="link account-menu-manage" id="account-manage" data-action="account-manage">Manage accounts (2 hidden)</button></div></section>',
    );
    // Said once: the card of a first start leaves it to the menu.
    expect(markup).not.toContain('connect-hidden');
  });

  it('escapes the names and ids of known accounts, and shows an account without a name by its id', () => {
    const markup = render(accountData({ active: null, accounts: [summary({ id: HOSTILE, rsn: HOSTILE }), summary({ id: 'rsn:', rsn: '' })] }));

    expect(markup).not.toContain('<img src=x');
    expect(markup).toContain(`data-id="${HOSTILE_ESCAPED}"`);
    expect(markup).toContain('title="Always use rsn:">rsn:</button>');
  });
});

describe('actions', () => {
  const lastPatch = (ctx) => {
    const [selector, safe] = ctx.patch.mock.calls.at(-1);
    return [selector, toString(safe)];
  };

  it('uses the handlers of the shared add form', () => {
    expect(account.actions['add-account']).toBe(addAccount);
    expect(account.inputs.rsn).toBe(rsnInput);
  });

  it('add-account adds the typed name and loads the view again, which then shows the account', async () => {
    const add = vi.fn(async () => ({ ok: true, id: 'rsn:iron tester' }));
    const ctx = fakeContext(vi, { api: { accounts: { add } }, state: { rsn: '  Iron Tester ' }, data: accountData({ active: null, sync: syncState({ activeId: null }) }) });

    await account.actions['add-account'](ctx);

    expect(add.mock.calls).toEqual([['Iron Tester']]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.state.rsn).toBe('');
  });

  it('add-account shows why a name was refused under the form of the empty state', async () => {
    const ctx = fakeContext(vi, {
      api: { accounts: { add: vi.fn(async () => ({ ok: false, error: 'not-found' })) } },
      state: { rsn: 'Nobody Here' },
      data: accountData({ active: null }),
    });

    await account.actions['add-account'](ctx);

    expect(lastPatch(ctx)).toEqual([
      '#add-account-message',
      '<span class="form-error" role="alert">No player with that name on the hiscores</span>',
    ]);
    expect(render(ctx.data, ctx.state)).toContain(`<div class="form-message" id="add-account-message">${lastPatch(ctx)[1]}</div>`);
    expect(ctx.reload).not.toHaveBeenCalled();
  });

  it('the rsn input keeps what is typed in the view state', () => {
    const ctx = fakeContext(vi);

    account.inputs.rsn(ctx, 'Iron Te');

    expect(ctx.state.rsn).toBe('Iron Te');
    expect(ctx.patch).not.toHaveBeenCalled();
  });
});

describe('modeBadge', () => {
  it.each([
    ['main', 'badge-gold', 'Main'],
    ['ironman', 'badge-blue', 'Ironman'],
    ['hardcore', 'badge-red', 'Hardcore ironman'],
    ['ultimate', 'badge-purple', 'Ultimate ironman'],
    ['group', 'badge-green', 'Group ironman'],
    ['unknown', 'badge-muted', 'Mode unknown'],
    ['toString', 'badge-muted', 'Mode unknown'],
    [undefined, 'badge-muted', 'Mode unknown'],
  ])('shows %s as a %s badge reading %s', (mode, className, label) => {
    expect(toString(modeBadge(mode))).toBe(`<span class="badge ${className}">${label}</span>`);
  });
});

describe('rankedActivities', () => {
  it('sorts by score, highest first, and by name where scores are equal', () => {
    expect(rankedActivities({ Vorkath: 310, Zulrah: 1204, 'Clue Scrolls (all)': 310, 'Giant Mole': 55 })).toEqual([
      ['Zulrah', 1204],
      ['Clue Scrolls (all)', 310],
      ['Vorkath', 310],
      ['Giant Mole', 55],
    ]);
  });

  it('keeps only activities with a number', () => {
    expect(rankedActivities({ a: 1, b: null, c: undefined, d: '7', e: Number.NaN, f: 0 })).toEqual([['a', 1], ['f', 0]]);
  });

  it.each([[null], [undefined], ['activities'], [[1, 2]]])('gives an empty list for %j', (value) => {
    expect(rankedActivities(value)).toEqual([]);
  });
});

describe('questSummary', () => {
  it('counts finished quests and quests in progress', () => {
    expect(questSummary({ a: 'FINISHED', b: 'FINISHED', c: 'IN_PROGRESS', d: 'NOT_STARTED' })).toEqual({ total: 4, finished: 2, inProgress: 1 });
  });

  it('counts nothing for a missing value', () => {
    expect(questSummary(null)).toEqual({ total: 0, finished: 0, inProgress: 0 });
  });
});

describe('diarySummary', () => {
  it('counts the tiers done over all areas and per tier', () => {
    const summaryOf = diarySummary({
      Ardougne: { easy: true, medium: true, hard: false, elite: false },
      Varrock: { easy: true, medium: false, hard: false, elite: false },
      Desert: { easy: true, medium: true, hard: true, elite: true },
    });

    expect(summaryOf.done).toBe(7);
    expect(summaryOf.total).toBe(12);
    expect(summaryOf.tiers).toEqual([
      { tier: 'easy', done: 3, total: 3 },
      { tier: 'medium', done: 2, total: 3 },
      { tier: 'hard', done: 1, total: 3 },
      { tier: 'elite', done: 1, total: 3 },
    ]);
  });

  it('counts only true as done', () => {
    expect(diarySummary({ Ardougne: { easy: 'yes', medium: 1, hard: null } }).done).toBe(0);
  });
});

describe('caSummary', () => {
  it('adds up the tiers', () => {
    expect(caSummary({ tiers: [{ name: 'Easy', completed: 33, total: 38 }, { name: 'Medium', completed: 12, total: 56 }] })).toEqual({
      completed: 45,
      total: 94,
      tiers: [{ name: 'Easy', completed: 33, total: 38 }, { name: 'Medium', completed: 12, total: 56 }],
    });
  });

  it('skips a tier without numbers', () => {
    expect(caSummary({ tiers: [{ name: 'Easy', completed: null, total: 38 }, null, { name: 'Hard', completed: 1, total: 2 }] })).toMatchObject({
      completed: 1,
      total: 2,
    });
  });

  it.each([[null], [{}], [{ tiers: 'all' }]])('counts nothing for %j', (value) => {
    expect(caSummary(value)).toEqual({ completed: 0, total: 0, tiers: [] });
  });
});
