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
import {
  HOSTILE,
  HOSTILE_ESCAPED,
  KNOWN_ACCOUNTS,
  MINUTE,
  NOW,
  accountAnswer,
  count,
  fakeContext,
  fullAccount,
  section,
  skills,
  summary,
  syncState,
  syncWithHiscores,
  testAccount,
} from './samples.js';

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
    expect(Object.keys(account.actions)).toEqual(['add-account', 'use-account']);
    expect(Object.keys(account.inputs)).toEqual(['rsn']);
  });

  // The sync cycle creates accounts while none is shown and tells the page with this event only.
  // Without it a view that loaded before the first cycle would never list them.
  it('is rendered again when a sync cycle reports', () => {
    expect(account.reloadOn).toEqual(['sync-status']);
  });
});

describe('load', () => {
  // The sync state says whether the hiscores were reached for the account, which decides how a
  // missing section is worded.
  it('asks for the active account and the sync state, and not for the account list, when there is an account', async () => {
    const answer = accountAnswer();
    const sync = syncState();
    const api = {
      account: { get: vi.fn(async () => answer) },
      accounts: { list: vi.fn(async () => []), state: vi.fn(async () => sync) },
    };

    expect(await account.load(api)).toEqual({ active: answer, known: [], sync });
    expect(api.accounts.list).not.toHaveBeenCalled();
  });

  it('asks for the known accounts as well while no account is active', async () => {
    const known = KNOWN_ACCOUNTS();
    const sync = syncState({ activeId: null, reason: 'none' });
    const api = {
      account: { get: vi.fn(async () => null) },
      accounts: { list: vi.fn(async () => known), state: vi.fn(async () => sync) },
    };

    expect(await account.load(api)).toEqual({ active: null, known, sync });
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

  it('shows a chip with source and age for every section the account has', () => {
    const markup = shown(accountAnswer());
    const header = markup.slice(0, markup.indexOf('<section'));

    expect(chips(header)).toBe(12);
    expect(header).toContain(
      '<span class="chip"><span class="chip-label">Skills</span><span class="chip-source">Account Data Exporter</span><span class="chip-age">2 min ago</span></span>',
    );
    // Seed vault, looting bag and the other storage the exporter reads, after the worn gear.
    expect(header).toMatch(
      /<span class="chip-label">Worn gear<\/span>.*?<\/span><span class="chip"><span class="chip-label">Storage<\/span><span class="chip-source">Account Data Exporter<\/span><span class="chip-age">5 h ago<\/span><\/span>/,
    );
    expect(header).toContain('<span class="chip-label">Kill counts</span><span class="chip-source">Hiscores</span><span class="chip-age">12 min ago</span>');
    expect(header).toContain('<span class="chip chip-old"><span class="chip-label">RuneLite kill counts</span><span class="chip-source">RuneLite</span><span class="chip-age">changed 2 d ago</span>');
  });

  it('shows chips only for the sections that exist', () => {
    const markup = shown(accountAnswer(testAccount({ sections: { skills: section(skills(), 'hiscores', MINUTE) } })));
    const header = markup.slice(0, markup.indexOf('<section'));

    expect(chips(header)).toBe(1);
    expect(header).toContain('<span class="chip-source">Hiscores</span>');
  });

  it('says so when nothing has been synced for the account', () => {
    const markup = shown(accountAnswer(testAccount(), { combatLevel: null, totalLevel: null }));

    expect(markup).toContain('Nothing synced for this account yet.');
    expect(markup).not.toContain('<span class="chip');
  });

  it('shows the 24 skills with their levels', () => {
    const skillsCard = card(shown(accountAnswer()), 'Skills');

    expect(count(skillsCard, '<div class="skill-item-full"')).toBe(24);
    expect(skillsCard).toContain('<div class="skill-level-sm level-mid">82</div>');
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
    expect(table).toContain('<span class="chip-source">Hiscores</span>');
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
    const SENTENCE = 'The items in your collection log are not available from RuneLite files or the hiscores; only the total is shown.';
    const withActivities = (activities) => card(shown(accountAnswer(testAccount({ sections: { activities: section(activities, 'hiscores') } }))), 'Boss kill counts');

    it('shows the collection-log total with its sentence', () => {
      const killCounts = withActivities({ Zulrah: 1204, 'Collections Logged': 1412, Vorkath: 310 });

      expect(killCounts).toContain(`<div class="card-note"><div>Collections logged: 1,412</div><div>${SENTENCE}</div></div>`);
      // The total stands once, with what it means. It is no boss and is not listed among them.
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
      expect(withActivities({ Zulrah: 12, 'Collections Logged': 0 })).toContain('<div>Collections logged: 0</div>');
    });

    it('shows the total under the "not ranked" text when it is all the hiscores rank', () => {
      const killCounts = withActivities({ 'Collections Logged': 37 });

      expect(killCounts).toContain('<div class="empty-title">Not ranked on the hiscores yet</div>');
      expect(killCounts).not.toContain('<table');
      expect(killCounts).toContain(`<div>Collections logged: 37</div><div>${SENTENCE}</div>`);
    });

    it('looks the activity up by its own name only', () => {
      const activities = JSON.parse('{ "Zulrah": 12, "__proto__": 5, "collections logged": 9 }');

      expect(withActivities(activities)).not.toContain('Collections logged:');
    });
  });

  it('shows the slayer task, what is left of it, the points and the streak', () => {
    const slayer = card(shown(accountAnswer()), 'Slayer');

    expect(slayer).toMatch(/<div class="stat-label">Task<\/div>\s*<div class="stat-val">Abyssal demons<\/div>\s*<div class="stat-sub">Slayer Tower<\/div>/);
    expect(slayer).toMatch(/<div class="stat-label">Left<\/div>\s*<div class="stat-val">87<\/div>\s*<div class="stat-sub">of 140<\/div>/);
    expect(slayer).toMatch(/<div class="stat-label">Points<\/div>\s*<div class="stat-val">1,250<\/div>/);
    expect(slayer).toMatch(/<div class="stat-label">Task streak<\/div>\s*<div class="stat-val">64<\/div>/);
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

  it('names the boss of a boss task, with the task the game gave under it', () => {
    const boss = { task: 'Bosses', bossName: 'Zulrah', amount: 12, initialAmount: 35, location: null, points: 10, streak: 3 };
    const slayer = card(shown(accountAnswer(testAccount({ sections: { slayer: section(boss, 'exporter') } }))), 'Slayer');

    expect(slayer).toMatch(/<div class="stat-label">Task<\/div>\s*<div class="stat-val">Zulrah<\/div>\s*<div class="stat-sub">Bosses<\/div>/);
    expect(slayer).toMatch(/<div class="stat-label">Left<\/div>\s*<div class="stat-val">12<\/div>\s*<div class="stat-sub">of 35<\/div>/);

    // The task as the Slayer view reads it (3a plan, D31): a boss name without a task name is
    // the boss task; a boss name that is the task is said once.
    const bare = card(shown(accountAnswer(testAccount({ sections: { slayer: section({ ...boss, task: null }, 'exporter') } }))), 'Slayer');
    expect(bare).toMatch(/Task<\/div>\s*<div class="stat-val">Zulrah<\/div>/);
    const same = card(shown(accountAnswer(testAccount({ sections: { slayer: section({ ...boss, task: 'Zulrah' }, 'exporter') } }))), 'Slayer');
    expect(count(same, 'Zulrah')).toBe(1);
    // A boss name left beside another task is no part of it: the exporter can leave the boss of
    // a boss task long finished in its file.
    const leftOver = card(shown(accountAnswer(testAccount({ sections: { slayer: section({ ...boss, task: 'Blue Dragons' }, 'exporter') } }))), 'Slayer');
    expect(leftOver).toMatch(/Task<\/div>\s*<div class="stat-val">Blue Dragons<\/div>/);
    expect(leftOver).not.toContain('Zulrah');
    // A name beside an amount of 0 is no task.
    const ended = card(shown(accountAnswer(testAccount({ sections: { slayer: section({ ...boss, task: 'Blue Dragons', amount: 0 }, 'exporter') } }))), 'Slayer');
    expect(ended).toMatch(/Task<\/div>\s*<div class="stat-val">No task<\/div>/);
    // With a location the location stands under the name, as for any task.
    const placed = card(shown(accountAnswer(testAccount({ sections: { slayer: section({ ...boss, location: 'Zul-Andra' }, 'exporter') } }))), 'Slayer');
    expect(placed).toMatch(/<div class="stat-val">Zulrah<\/div>\s*<div class="stat-sub">Bosses \u00b7 Zul-Andra<\/div>/);
  });

  it('has no slayer card without a slayer section', () => {
    expect(card(shown(accountAnswer(testAccount())), 'Slayer')).toBeNull();
  });

  it('shows "No task" and dashes for a slayer section without values', () => {
    const empty = { task: null, amount: null, initialAmount: null, location: null, points: null, streak: null };
    const slayer = card(shown(accountAnswer(testAccount({ sections: { slayer: section(empty, 'runelite') } }))), 'Slayer');

    expect(slayer).toMatch(/Task<\/div>\s*<div class="stat-val">No task<\/div>/);
    expect(count(slayer, `<div class="stat-val">${DASH}</div>`)).toBe(3);
    expect(slayer).not.toMatch(/<div class="stat-val">0<\/div>/);
    expect(slayer).toContain('<span class="chip-source">RuneLite</span>');
  });

  it('explains how to get quests, diaries and combat achievements when none is known', () => {
    const progress = card(shown(accountAnswer(testAccount())), 'Quests, diaries and combat achievements');

    expect(progress).toContain('<div class="empty-title">Quests, diaries and combat achievements unknown</div>');
    expect(progress).toContain('<strong>Account Data Exporter</strong>');
    expect(progress).toContain('data-action="open-external" data-url="https://runelite.net/plugin-hub"');
    expect(progress).not.toContain('stat-box');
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
    hostile.sections.activities = section({ [HOSTILE]: 5 }, HOSTILE);
    hostile.sections.slayer = section({ task: HOSTILE, amount: 1, initialAmount: 2, location: HOSTILE, points: 3, streak: 4 }, 'runelite');
    hostile.sections.ca = section({ tiers: [{ name: HOSTILE, completed: 1, total: 2 }] }, 'exporter');
    hostile.sections.quests = section({ [HOSTILE]: HOSTILE }, 'exporter');

    const markup = shown(accountAnswer(hostile));

    expect(markup).not.toContain('<img src=x');
    expect(count(markup, HOSTILE_ESCAPED)).toBeGreaterThanOrEqual(7);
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

describe('render with an account', () => {
  it('has no add form: once an account is shown, another one is added under Settings', () => {
    for (const markup of [shown(accountAnswer()), shown(accountAnswer(testAccount(), { combatLevel: null, totalLevel: null }))]) {
      expect(markup).not.toContain('data-action="add-account"');
      expect(markup).not.toContain('data-input="rsn"');
    }
  });
});

describe('render without an account', () => {
  it('explains how an account gets here and offers to add one by name', () => {
    const markup = render({ active: null, known: [] });

    expect(markup).toContain('<div class="empty-title">No account yet</div>');
    expect(markup).toContain('Log in to the game through RuneLite');
    expect(markup).toMatch(/<input type="text"[^>]*data-input="rsn"[^>]*data-enter="add-account"[^>]*maxlength="12"[^>]*value="">/);
    expect(markup).toContain('<button type="button" class="btn btn-primary" data-action="add-account">Add account</button>');
    expect(markup).toContain('<div class="form-message" id="add-account-message"></div>');
    expect(markup).not.toContain('Known accounts');
  });

  it('keeps the typed name when the view is rendered again', () => {
    const markup = render({ active: null, known: [] }, { rsn: 'Iron "Tester"' });

    expect(markup).toContain('value="Iron &quot;Tester&quot;"');
  });

  it.each([
    ['not-found', 'No player with that name on the hiscores'],
    ['invalid', 'That is not a valid player name'],
    ['network', 'Could not reach the hiscores'],
    ['something new', 'The account could not be added'],
    ['constructor', 'The account could not be added'],
  ])('shows the error %s as "%s"', (addError, text) => {
    const markup = render({ active: null, known: [] }, { addError });

    expect(markup).toContain(`<span class="form-error" role="alert">${text}</span>`);
  });

  it('says that the lookup is running', () => {
    const markup = render({ active: null, known: [] }, { adding: 'Iron Tester', addError: 'network' });

    expect(markup).toContain('Looking up Iron Tester on the hiscores\u2026');
    expect(markup).not.toContain('form-error');
  });

  it('lists the accounts RuneLite knows, each with a button to show it', () => {
    const markup = render({ active: null, known: KNOWN_ACCOUNTS() });

    expect(markup).toContain('<div class="card-title">Known accounts</div>');
    expect(markup).toMatch(/<span class="account-name">Test Main<\/span>\s*<span class="badge badge-gold">Main<\/span>\s*<button type="button" class="btn btn-sm" data-action="use-account" data-id="-1234567890123456789">Show this account<\/button>/);
    expect(markup).toContain('data-action="use-account" data-id="rsn:iron tester"');
    expect(markup).toContain('<span class="badge badge-blue">Ironman</span>');
  });

  it('escapes the names and ids of known accounts', () => {
    const markup = render({ active: null, known: [summary({ id: HOSTILE, rsn: HOSTILE })] });

    expect(markup).not.toContain('<img src=x');
    expect(markup).toContain(`data-id="${HOSTILE_ESCAPED}"`);
  });

  it('shows an account without a name by its id', () => {
    const markup = render({ active: null, known: [summary({ id: 'rsn:', rsn: '' })] });

    expect(markup).toContain('<span class="account-name">rsn:</span>');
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
    const ctx = fakeContext(vi, { api: { accounts: { add } }, state: { rsn: '  Iron Tester ' }, data: { active: null, known: [], sync: syncState({ activeId: null }) } });

    await account.actions['add-account'](ctx);

    expect(add.mock.calls).toEqual([['Iron Tester']]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.state.rsn).toBe('');
  });

  it('add-account shows why a name was refused under the form of the empty state', async () => {
    const ctx = fakeContext(vi, {
      api: { accounts: { add: vi.fn(async () => ({ ok: false, error: 'not-found' })) } },
      state: { rsn: 'Nobody Here' },
      data: { active: null, known: [] },
    });

    await account.actions['add-account'](ctx);

    expect(lastPatch(ctx)).toEqual([
      '#add-account-message',
      '<span class="form-error" role="alert">No player with that name on the hiscores</span>',
    ]);
    expect(render(ctx.data, ctx.state)).toContain(`<div class="form-message" id="add-account-message">${lastPatch(ctx)[1]}</div>`);
    expect(ctx.reload).not.toHaveBeenCalled();
  });

  it('use-account makes the account the default one', async () => {
    const set = vi.fn(async () => ({}));
    const ctx = fakeContext(vi, { api: { settings: { set } } });

    await account.actions['use-account'](ctx, { action: 'use-account', id: 'rsn:iron tester' });

    expect(set.mock.calls).toEqual([[{ defaultAccountId: 'rsn:iron tester' }]]);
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
