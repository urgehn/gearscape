// The loaders of the three datasets the boss list is built from: the pages "Boss" and
// "Guide:Bossing Ladder", the money making guides and the Combat Achievement tasks. They run
// against a fake wiki holding the fixtures, which are the whole pages and the whole buckets.
// The two pages are checked by reading them with the parsers the app reads them with.
import { describe, expect, it } from 'vitest';
import { bucketUrl, pagesUrl } from '../../../src/main/wiki/api.js';
import {
  BOSS_PAGE_TITLES,
  DEFAULT_LIMITS,
  isCurrentCombatAchievements,
  loadBossPages,
  loadCombatAchievements,
  loadMoneyMaking,
} from '../../../src/main/wiki/bossSources.js';
import { caRows } from '../../shared/progress/data.js';
import { bossWikitext, ladderWikitext, rawCombatAchievements, rawMoneyMaking } from '../../shared/setup/data.js';
import { fakeWiki } from './fakeWiki.js';

const BOSS = { title: 'Boss', revid: 15350001, timestamp: '2026-10-11T08:00:00Z' };
const LADDER = { title: 'Guide:Bossing Ladder', revid: 15350002, timestamp: '2026-10-09T19:30:00Z' };
const bossPages = ({ boss = bossWikitext(), ladder = ladderWikitext() } = {}) => [
  ...(boss === null ? [] : [{ ...BOSS, content: boss }]),
  ...(ladder === null ? [] : [{ ...LADDER, content: ladder }]),
];

async function failure(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the load to fail');
}

const bossFailure = async (texts) => (await failure(loadBossPages(fakeWiki({ pages: bossPages(texts) }).http, { previous: null }))).message;

describe('boss-pages', () => {
  it('one request for both titles', async () => {
    const wiki = fakeWiki({ pages: bossPages() });

    const value = await loadBossPages(wiki.http, { previous: null });

    expect(BOSS_PAGE_TITLES).toEqual({ boss: 'Boss', ladder: 'Guide:Bossing Ladder' });
    expect(wiki.urls).toEqual([pagesUrl(['Boss', 'Guide:Bossing Ladder'], { content: true })]);
    expect(value).toEqual({
      boss: { revid: 15350001, timestamp: '2026-10-11T08:00:00Z', content: bossWikitext() },
      ladder: { revid: 15350002, timestamp: '2026-10-09T19:30:00Z', content: ladderWikitext() },
    });
  });

  it('a Boss page without its tables fails', async () => {
    expect(await bossFailure({ boss: 'The list moved to another page.' })).toBe(
      'oldschool.runescape.wiki: the page Boss has 0 rows that name a boss, expected at least 40',
    );
    // A table alone is not the list: the fixture page has 95 rows that name a boss, this one has 2.
    expect(await bossFailure({ boss: '==List of bosses==\n{|\n|-\n|[[Vorkath]]\n|-\n|[[Zulrah]]\n|}' })).toBe(
      'oldschool.runescape.wiki: the page Boss has 2 rows that name a boss, expected at least 40',
    );
    expect(await bossFailure({ boss: null })).toBe('oldschool.runescape.wiki has no text for the page Boss');
  });

  it('a ladder page without its six tiers fails', async () => {
    // Five of the six headings left: the Grandmaster tier is written "Grandmaster Tier".
    const fiveTiers = ladderWikitext().replace(/^==[^=\n]*Grandmaster Tier[^=\n]*==$/m, '== Grandmasters ==');
    expect(fiveTiers).not.toBe(ladderWikitext());

    expect(await bossFailure({ ladder: fiveTiers })).toBe('oldschool.runescape.wiki: the page Guide:Bossing Ladder has 5 tiers, expected at least 6');
    expect(await bossFailure({ ladder: null })).toBe('oldschool.runescape.wiki has no text for the page Guide:Bossing Ladder');
  });

  it('takes a heading written with spaces, and counts only level-2 headings as tiers', async () => {
    const boss = bossWikitext().replace('==List of bosses==', '== List of bosses ==');
    const ladder = `${ladderWikitext()}\n=== A tier of its own ===\n`;

    const value = await loadBossPages(fakeWiki({ pages: bossPages({ boss, ladder }) }).http, { previous: null });
    expect(value.boss.content).toBe(boss);

    const deeper = ladderWikitext().replace(/^== ([^=\n]*Easy tier) ==$/m, '=== $1 ===');
    expect(deeper).not.toBe(ladderWikitext());
    expect(await bossFailure({ ladder: deeper })).toBe('oldschool.runescape.wiki: the page Guide:Bossing Ladder has 5 tiers, expected at least 6');
  });

  it('a page the parsers cannot read fails the load', async () => {
    // The Requirements column under another name: the rows are still there, their lines are not.
    const renamed = bossWikitext().replaceAll('\n!Requirements\n', '\n!Needed\n');
    expect(renamed).not.toBe(bossWikitext());
    expect(await bossFailure({ boss: renamed })).toBe('oldschool.runescape.wiki: the page Boss has 0 rows with requirements, expected at least 30');

    // The tables written as lists: no row at all.
    const listed = bossWikitext().replaceAll('\n{|', '\n').replaceAll('\n|-', '\n*');
    expect(await bossFailure({ boss: listed })).toBe('oldschool.runescape.wiki: the page Boss has 0 rows that name a boss, expected at least 40');

    // The ladder cut off behind its Hard tier: three tiers.
    const [upTo] = ladderWikitext().split(/^== [^=\n]*Elite tier ==$/m);
    expect(upTo).not.toBe(ladderWikitext());
    expect(await bossFailure({ ladder: upTo })).toBe('oldschool.runescape.wiki: the page Guide:Bossing Ladder has 3 tiers, expected at least 6');

    // Six tiers, each with its first row only: 6 rows.
    const firstRows = ladderWikitext().replace(/\n\{\|[\s\S]*?\n\|\}/g, (table) => `${table.split('\n|-').slice(0, 2).join('\n|-')}\n|}`);
    expect(await bossFailure({ ladder: firstRows })).toBe('oldschool.runescape.wiki: the page Guide:Bossing Ladder has 6 rows, expected at least 50');
  });

  it('the limits decide what is too little', async () => {
    const load = (limits) => loadBossPages(fakeWiki({ pages: bossPages() }).http, { previous: null }, { ...DEFAULT_LIMITS, ...limits });

    // The fixture pages: 95 rows of the Boss page name a boss and 57 have requirement lines; the
    // ladder has 71 rows in six tiers. Each limit passes at that figure and fails one above it.
    await expect(load({ minBossRows: 95, minRequirementRows: 57, minLadderTiers: 6, minLadderRows: 71 })).resolves.toMatchObject({ boss: { revid: 15350001 } });
    expect((await failure(load({ minBossRows: 96 }))).message).toBe('oldschool.runescape.wiki: the page Boss has 95 rows that name a boss, expected at least 96');
    expect((await failure(load({ minRequirementRows: 58 }))).message).toBe('oldschool.runescape.wiki: the page Boss has 57 rows with requirements, expected at least 58');
    expect((await failure(load({ minLadderTiers: 7 }))).message).toBe('oldschool.runescape.wiki: the page Guide:Bossing Ladder has 6 tiers, expected at least 7');
    expect((await failure(load({ minLadderRows: 72 }))).message).toBe('oldschool.runescape.wiki: the page Guide:Bossing Ladder has 71 rows, expected at least 72');
  });

  it('a failed check is a WikiError of the kind invalid and repeats no text of the page', async () => {
    const boss = '<script>alert(1)</script>\n{|\n|[[Evil <b>boss</b>]]\n|-\n|[[Its twin]]\n|}';
    const error = await failure(loadBossPages(fakeWiki({ pages: bossPages({ boss }) }).http, { previous: null }));

    expect(error).toMatchObject({ name: 'WikiError', kind: 'invalid' });
    expect(error.message).toBe('oldschool.runescape.wiki: the page Boss has 2 rows that name a boss, expected at least 40');
  });
});

describe('money-making', () => {
  const QUERY = "bucket('money_making_guide').select('page_name','value').limit(5000).run()";

  it('values are numbers and bad rows are dropped', async () => {
    const rows = [
      ...rawMoneyMaking(),
      { page_name: 'Money making guide/No value' },
      { page_name: 'Money making guide/Empty value', value: '' },
      { page_name: 'Money making guide/Words', value: 'about a million' },
      { page_name: 'Money making guide/Endless', value: 'Infinity' },
      { value: '5000' },
      { page_name: 'Money making guide/A loss', value: '-1250.5' },
      { page_name: 'Money making guide/A number', value: 4200 },
    ];
    const wiki = fakeWiki({ buckets: { money_making_guide: rows } });

    const value = await loadMoneyMaking(wiki.http, { previous: null });

    expect(wiki.urls).toEqual([bucketUrl(QUERY)]);
    // All 642 rows of the fixture carry a number, and two of the seven rows added here do.
    expect(Object.keys(value)).toHaveLength(644);
    expect(value['Money making guide/Crafting nature runes through the Abyss']).toBe(625569);
    expect(value['Money making guide/Killing green dragons']).toBe(933641.24265787);
    expect(value['Money making guide/A loss']).toBe(-1250.5);
    expect(value['Money making guide/A number']).toBe(4200);
    // No number is not a profit of nothing.
    for (const dropped of ['No value', 'Empty value', 'Words', 'Endless']) expect(Object.hasOwn(value, `Money making guide/${dropped}`)).toBe(false);
    expect(Object.values(value).every((gp) => typeof gp === 'number' && Number.isFinite(gp))).toBe(true);
  });

  it('keeps the first value of a page the bucket lists twice, also of a page named like a property of every object', async () => {
    const rows = [
      { page_name: 'Money making guide/Twice', value: '100' },
      { page_name: 'Money making guide/Twice', value: '900' },
      { page_name: '__proto__', value: '7' },
      { page_name: 'constructor', value: '8' },
    ];

    const value = await loadMoneyMaking(fakeWiki({ buckets: { money_making_guide: rows } }).http, { previous: null }, { ...DEFAULT_LIMITS, minGuides: 3 });

    expect(Object.entries(value)).toEqual([['Money making guide/Twice', 100], ['__proto__', 7], ['constructor', 8]]);
  });

  it('fails with too few guides and on an error field', async () => {
    // 642 guides today. A server that cut the answer to 500 rows must not pass.
    const few = fakeWiki({ buckets: { money_making_guide: rawMoneyMaking().slice(0, 579) } });
    expect((await failure(loadMoneyMaking(few.http, { previous: null }))).message).toBe('oldschool.runescape.wiki sent 579 money making guides, expected at least 580');
    const cut = fakeWiki({ buckets: { money_making_guide: rawMoneyMaking().slice(0, 501) } });
    expect((await failure(loadMoneyMaking(cut.http, { previous: null }))).message).toBe('oldschool.runescape.wiki sent 501 money making guides, expected at least 580');

    expect((await failure(loadMoneyMaking(fakeWiki().http, { previous: null }))).message).toBe('oldschool.runescape.wiki refused the bucket query');
  });
});

describe('combat-achievements', () => {
  const QUERY = "bucket('combat_achievement').select('name','tier','monster','id','type','task').limit(5000).run()";

  it('bossSources: the Combat Achievement rows keep name, tier, monster and id, and gain type and task', async () => {
    // The whole bucket with every field (the progress fixtures), and rows written for the test.
    const rows = [
      ...caRows(),
      { name: 'No tier', monster: 'Vorkath', id: 900 },
      { tier: 'Easy', monster: 'Vorkath', id: 901 },
      { name: 7, tier: 'Easy', monster: 'Vorkath', id: 902 },
      { name: '', tier: 'Easy', monster: 'Vorkath', id: 903 },
      { name: 'No monster', tier: 'Master', id: 904 },
      { name: ' Padded ', tier: ' Elite ', monster: ' Zulrah ', id: '905', type: ' Speed ', task: ' Kill Zulrah in 1:00. ' },
      { name: 'Odd id', tier: 'Easy', monster: 'Vorkath', id: 'x', type: '', task: 7 },
    ];
    const wiki = fakeWiki({ buckets: { combat_achievement: rows } });

    const value = await loadCombatAchievements(wiki.http, { previous: null });

    expect(wiki.urls).toEqual([bucketUrl(QUERY)]);
    expect(Object.keys(value)).toEqual(['tasks']);
    // All 655 rows of the fixture have a name and a tier, and three of the seven rows added here do.
    expect(value.tasks).toHaveLength(658);
    expect(value.tasks[0]).toEqual({ name: 'Noxious Foe', tier: 'Easy', monster: 'Aberrant Spectre', id: 0, type: 'Kill Count', task: 'Kill an Aberrant Spectre.' });
    expect(value.tasks[654]).toMatchObject({ name: 'The Pen Is Mightier', tier: 'Elite', monster: 'Mad Angel', id: 654 });
    // The rows of the setup fixtures are these, with the fields kept before.
    expect(value.tasks.slice(0, 655).map(({ name, tier, monster }) => ({ name, tier, monster }))).toEqual(rawCombatAchievements().map(({ name, tier, monster }) => ({ name, tier, monster })));
    // A task without a monster, a type or words is kept; what it is about is then not known. An id
    // written as digits is that number, another is none.
    expect(value.tasks.slice(655)).toEqual([
      { name: 'No monster', tier: 'Master', monster: null, id: 904, type: null, task: null },
      { name: 'Padded', tier: 'Elite', monster: 'Zulrah', id: 905, type: 'Speed', task: 'Kill Zulrah in 1:00.' },
      { name: 'Odd id', tier: 'Easy', monster: 'Vorkath', id: null, type: null, task: null },
    ]);
    expect(value.tasks.filter((task) => task.monster === 'Vorkath')).toHaveLength(12);
  });

  it('bossSources: a copy without the type, the words and the id of its tasks is of another form', async () => {
    const value = await loadCombatAchievements(fakeWiki({ buckets: { combat_achievement: caRows() } }).http, { previous: null });

    expect(isCurrentCombatAchievements(value)).toBe(true);
    // As a build before them cached it.
    expect(isCurrentCombatAchievements({ tasks: value.tasks.map(({ name, tier, monster }) => ({ name, tier, monster })) })).toBe(false);
    expect(isCurrentCombatAchievements({ tasks: [] })).toBe(true);
    expect(isCurrentCombatAchievements(null)).toBe(false);
    expect(isCurrentCombatAchievements({ tasks: [null] })).toBe(false);
  });

  it('fails with too few tasks and on an error field', async () => {
    // 655 tasks today.
    const few = fakeWiki({ buckets: { combat_achievement: rawCombatAchievements().slice(0, 619) } });
    expect((await failure(loadCombatAchievements(few.http, { previous: null }))).message).toBe('oldschool.runescape.wiki sent 619 Combat Achievement tasks, expected at least 620');

    expect((await failure(loadCombatAchievements(fakeWiki().http, { previous: null }))).message).toBe('oldschool.runescape.wiki refused the bucket query');
  });
});

describe('boss sources', () => {
  it('DEFAULT_LIMITS are the ones of this plan', () => {
    // 40 rows of the Boss page that name a boss and 30 with requirement lines, six tiers and 50
    // rows of the ladder, 580 of the 642 guides, 620 of the 655 tasks: an answer cut to 500 rows fails.
    expect(DEFAULT_LIMITS).toEqual({
      pageSize: 5000,
      minBossRows: 40,
      minRequirementRows: 30,
      minLadderTiers: 6,
      minLadderRows: 50,
      minGuides: 580,
      minTasks: 620,
    });
    expect(Object.isFrozen(DEFAULT_LIMITS)).toBe(true);
  });

  it('page through a bucket that outgrew one request', async () => {
    const wiki = fakeWiki({ buckets: { combat_achievement: rawCombatAchievements() } });

    const value = await loadCombatAchievements(wiki.http, { previous: null }, { ...DEFAULT_LIMITS, pageSize: 500 });

    // 655 rows in pages of 500: 500 + 155.
    expect(wiki.bucketQueries()).toEqual([
      "bucket('combat_achievement').select('name','tier','monster','id','type','task').limit(500).run()",
      "bucket('combat_achievement').select('name','tier','monster','id','type','task').limit(500).offset(500).run()",
    ]);
    expect(value.tasks).toHaveLength(655);
  });
});
