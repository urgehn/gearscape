// scripts/data/fetch-3b2.mjs: the requests of stage 3b part 2 (plan section 3.2). The script talks to
// the wiki only when it is told to with --yes; here it is run against a stand-in for fetch and writes
// into a temp folder. Nothing in this file reaches the network. What both parts of the stage share
// (scripts/data/stage-3b.mjs) is tested here with part 2's figures and in fetch3b.test.js with
// part 1's.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FILES, MOST_UPGRADES, PART, PART2_BUDGET, fetch3b2, fetchArgs, guideTitles, namedPages, unnamedTitles, upgradesFile } from '../../scripts/data/fetch-3b2.mjs';
import { CAP, FOLDER, LOG_FILE, USER_AGENT, wikiCounts, wikiRefusal } from '../../scripts/data/stage-3b.mjs';
import { pagesUrl } from '../../src/main/wiki/api.js';
import { fakeWiki } from '../main/wiki/fakeWiki.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(HERE, '../../scripts/data/fetch-3b2.mjs');
const SHARED = path.resolve(HERE, '../../scripts/data/stage-3b.mjs');
const LIST = JSON.parse(readFileSync(path.resolve(HERE, '../../scripts/data/skilling-pages.json'), 'utf8'));

const pageOf = (title, i = 0, content = `The '''${title}''' page.`) => ({ title, revid: 9000 + i, timestamp: '2026-12-12T08:00:00Z', content });
// An invented list in the shape of skilling-pages.json.
const PAGES = {
  about: 'test',
  pages: ['Template:Training guides', 'Test place', 'Test harpoon'],
  tools: ['Test hammer', 'Test saw'],
  outfits: ['Test outfit', 'Test cape'],
  groups: ['Test clothing'],
};
// The navigation box of the training guides in an invented form: two groups, `count` members' guides.
const guides = (count) => Array.from({ length: count }, (_, i) => `Test ${String.fromCharCode(65 + i)} training`);
const boxOf = (titles) => [
  '{{Navbox',
  '|name = Training guides',
  '|title = [[Skill training guides]]',
  "|group1 = [[Members]]' guides",
  `|list1 = ${titles.map((title) => `{{plink|${title}|pic=Test icon|txt=Test}}`).join(' * ')}`,
  '|group2 = Free-to-play guides',
  '|list2 = {{plink|Free-to-play Test training|pic=Test icon|txt=Test}} * {{plink|Free-to-play melee training|pic=Attack style icon|txt=Melee}}',
  '}}',
].join('\n');

// Node's fetch, played by the stand-in for the wiki's API. It answers a moment later, as a network
// does, and counts how many requests are under way at once. change(answer, call, url) may alter an
// answer; status gives an HTTP status per call.
function network(wiki, { change = (answer) => answer, status = () => 200 } = {}) {
  const seen = { atOnce: 0, most: 0, calls: 0 };
  const fetchImpl = vi.fn(async (url) => {
    seen.calls += 1;
    seen.atOnce += 1;
    seen.most = Math.max(seen.most, seen.atOnce);
    await new Promise((resolve) => { setTimeout(resolve, 1); });
    seen.atOnce -= 1;
    return new Response(JSON.stringify(change(wiki.answer(url), seen.calls, url)), { status: status(seen.calls, url), headers: { 'content-type': 'application/json' } });
  });
  return Object.assign(fetchImpl, { seen });
}

// The answer of a page request cut off by the wiki after `from` pages, as in fetch3b.test.js.
const cutAt = (from) => (answer, call, url) => {
  if (!answer.query?.pages || answer.query.pages.length <= from || new URL(url).searchParams.has('rvcontinue')) return answer;
  const pages = answer.query.pages.map((page, i) => (i < from ? page : { pageid: page.pageid, ns: 0, title: page.title }));
  return { ...answer, batchcomplete: undefined, continue: { rvcontinue: `${9000 + from}|main`, continue: '||' }, query: { ...answer.query, pages } };
};

// A log entry as a stage-3b script leaves one.
const entry = (by, i = 0) => ({
  request: 'R0', file: `${FOLDER}/earlier_${by}_${i}.json`, part: 1, url: 'https://oldschool.runescape.wiki/x', titles: null, status: 200, bytes: 10, at: '2026-10-15T00:00:00Z', host: 'oldschool.runescape.wiki', by,
});
const entries = (by, count) => Array.from({ length: count }, (_, i) => entry(by, i));

describe('fetch-3b2', () => {
  let root = null;
  const dataDir = () => path.join(root, 'stage-3b', 'data');
  const fileOf = (name) => path.join(root, name);
  const logOf = () => JSON.parse(readFileSync(fileOf(LOG_FILE), 'utf8'));
  const printedBy = (log) => log.mock.calls.map(([line]) => line).join('\n');
  const run = (fetchImpl, { step = 'pages', yes = true, pages = PAGES, upgrades = null, named = null, log = () => {} } = {}) => fetch3b2({
    root, step, yes, pages, upgrades, named, fetchImpl, log, now: () => new Date('2026-12-12T09:00:00Z'),
  });
  const loggedAlready = (list) => writeFile(fileOf(LOG_FILE), JSON.stringify(list));
  // S1's answer as a run wrote it, with the navigation box of so many members' guides.
  const savedBox = (titles) => writeFile(fileOf(FILES.pages), JSON.stringify(fakeWiki({ pages: [pageOf('Template:Training guides', 0, boxOf(titles))] }).answer(pagesUrl(['Template:Training guides'], { content: true }))));

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'gearscape-3b2-'));
    await mkdir(dataDir(), { recursive: true });
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('fetch-3b2: prints what it would send and sends nothing without --yes', async () => {
    expect(fetchArgs(['--saved', 'D:\\saved', '--step', 'pages'])).toEqual({ saved: 'D:\\saved', step: 'pages', yes: false });
    expect(fetchArgs(['--step', 'guides', '--yes', '--saved', 'D:\\saved'])).toEqual({ saved: 'D:\\saved', step: 'guides', yes: true });
    expect(() => fetchArgs(['--saved', 'x'])).toThrow(/--step pages\|tools\|outfits\|groups\|guides\|upgrades/);
    expect(() => fetchArgs(['--saved', 'x', '--step', 'all'])).toThrow(/--step pages/);
    expect(() => fetchArgs(['--saved', 'x', '--step', 'pages', '--force'])).toThrow(/--force/);
    expect(() => fetchArgs(['--step', 'pages'])).toThrow(/--saved/);
    expect(() => fetchArgs(['--saved', 'C:\\Users\\someone\\.runelite', '--step', 'pages'])).toThrow(/\.runelite/);

    await savedBox(guides(23));
    const held = await readdir(dataDir());
    const fetchImpl = network(fakeWiki());
    const upgrades = { titles: Array.from({ length: 60 }, (_, i) => `Test upgrade ${i}`) };
    for (const [step, label, wanted, requests] of [
      ['tools', /S2: 2 titles.*the text of each page.*skilling_tools_0\.json/, PAGES.tools, 1],
      ['outfits', /S3: 2 titles.*the text of each page.*skilling_outfits_0\.json/, PAGES.outfits, 1],
      ['guides', /S4: 23 titles.*the text of each page.*training_guides_0\.json/, guides(23), 1],
      ['upgrades', /S5: 50 titles.*the lead section of each page.*upgrade_leads_0\.json[\s\S]*S5: 10 titles.*upgrade_leads_1\.json/, upgrades.titles, 2],
    ]) {
      const log = vi.fn();
      const result = await run(fetchImpl, { step, yes: false, upgrades, log });
      expect(result, step).toEqual({ requests: 0, github: 0, written: [], kept: [], failed: null, counts: { all: 0, byPart: {} } });
      const printed = printedBy(log);
      expect(printed, step).toMatch(label);
      for (const title of wanted) expect(printed, step).toContain(title);
      expect(printed, step).toMatch(new RegExp(`${requests} wiki requests? would be sent`));
      expect(printed, step).toMatch(/0 of 30 wiki requests, 0 of part 2's 15/);
      expect(printed, step).toMatch(/nothing was sent.*--yes/i);
    }
    // Anything but the word true is no yes.
    for (const yes of [undefined, null, 'yes', 1]) {
      expect((await fetch3b2({ root, step: 'tools', yes, pages: PAGES, fetchImpl, log: () => {} })).requests).toBe(0);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await readdir(dataDir())).toEqual(held);

    // In the source the network's own fetch is named once, as what the run uses unless it is handed
    // another, the shared module names none, and the process has no other way out.
    const codeOf = (file) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replaceAll('fetch-3b2', '').replaceAll('fetch-getting-there', '');
    expect(codeOf(SCRIPT).match(/\bfetch\b/g)).toHaveLength(1);
    expect(codeOf(SCRIPT)).toMatch(/fetchImpl = fetch\b/);
    expect(codeOf(SHARED)).not.toMatch(/\bfetch\b/);
    for (const code of [codeOf(SCRIPT), codeOf(SHARED)]) {
      expect(code).not.toMatch(/\b(?:XMLHttpRequest|WebSocket|node:https?|node:net|node:dgram|child_process|curl)\b/);
      expect(code).not.toMatch(/sync\.runescape\.wiki|\.runelite/);
    }
  });

  it('fetch-3b2: sends S1 to S4 one at a time for whole texts, and logs them in the log of the stage as part 2', async () => {
    expect(PART).toBe('3b2');
    const titles = [...PAGES.pages, ...PAGES.tools, ...PAGES.outfits, ...guides(23)];
    const wiki = fakeWiki({ pages: titles.map((title, i) => pageOf(title, i, title === 'Template:Training guides' ? boxOf(guides(23)) : undefined)) });
    const fetchImpl = network(wiki);
    // Part 1's requests stand in the same log, and stay there.
    await loggedAlready(entries('3b1', 7));
    for (const step of ['pages', 'tools', 'outfits', 'guides']) {
      expect((await run(fetchImpl, { step })).failed, step).toBeNull();
    }
    expect(fetchImpl.seen.most).toBe(1);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([PAGES.pages, PAGES.tools, PAGES.outfits, guides(23)].map((asked) => pagesUrl(asked, { content: true })));
    for (const [, init] of fetchImpl.mock.calls) expect(init.headers['User-Agent']).toBe(USER_AGENT);

    expect((await readdir(dataDir())).sort()).toEqual(['requests.json', 'skilling_outfits_0.json', 'skilling_pages_0.json', 'skilling_tools_0.json', 'training_guides_0.json']);
    expect(JSON.parse(readFileSync(fileOf(FILES.guides), 'utf8')).query.pages.map((page) => page.title)).toEqual(guides(23));
    const logged = logOf();
    expect(logged.slice(7).map(({ request, file, part, host, by, titles: asked }) => ({ request, file, part, host, by, asked: asked.length }))).toEqual([
      { request: 'S1', file: FILES.pages, part: 1, host: 'oldschool.runescape.wiki', by: '3b2', asked: 3 },
      { request: 'S2', file: FILES.tools, part: 1, host: 'oldschool.runescape.wiki', by: '3b2', asked: 2 },
      { request: 'S3', file: FILES.outfits, part: 1, host: 'oldschool.runescape.wiki', by: '3b2', asked: 2 },
      { request: 'S4', file: FILES.guides, part: 1, host: 'oldschool.runescape.wiki', by: '3b2', asked: 23 },
    ]);
    expect(wikiCounts(logged)).toEqual({ all: 11, byPart: { '3b1': 7, '3b2': 4 } });

    // A file that exists is never asked for again, and not for other titles either.
    const again = network(wiki);
    expect(await run(again, { step: 'tools' })).toMatchObject({ requests: 0, kept: [FILES.tools], failed: null });
    expect((await run(again, { step: 'tools', pages: { ...PAGES, tools: ['Test rake'] } })).failed).toMatch(/skilling_tools_0\.json.*other titles/);
    expect(again).not.toHaveBeenCalled();
  });

  it('fetch-3b2: refuses past 15 wiki requests of part 2 or 30 of the stage', async () => {
    expect(PART2_BUDGET).toBe(15);
    expect(CAP).toBe(30);
    expect(wikiRefusal([...entries('3b1', 7), ...entries('3b2', 14)], '3b2')).toBeNull();
    expect(wikiRefusal([...entries('3b1', 7), ...entries('3b2', 15)], '3b2')).toMatch(/15 wiki requests of part 2, its budget of 15/);
    expect(wikiRefusal([...entries('3b1', 7), ...entries('3b2', 15)], '3b1')).toBeNull();
    expect(wikiRefusal([...entries('3b1', 14), ...entries('other', 16)], '3b2')).toMatch(/30 wiki requests, the cap of 30/);

    const fetchImpl = network(fakeWiki({ pages: PAGES.tools.map((title, i) => pageOf(title, i)) }));
    for (const [log, message] of [[[...entries('3b1', 7), ...entries('3b2', 15)], /15 wiki requests of part 2/], [[...entries('3b1', 14), ...entries('other', 16)], /cap of 30/]]) {
      await loggedAlready(log);
      const result = await run(fetchImpl, { step: 'tools' });
      expect(result).toMatchObject({ requests: 0, written: [] });
      expect(result.failed).toMatch(message);
      expect(logOf()).toHaveLength(log.length);
    }
    expect(fetchImpl).not.toHaveBeenCalled();

    // The 15th request is cut off: its continuation would be the 16th, so nothing is written.
    await loggedAlready(entries('3b2', 14));
    const cut = network(fakeWiki({ pages: PAGES.tools.map((title, i) => pageOf(title, i)) }), { change: cutAt(1) });
    const result = await run(cut, { step: 'tools' });
    expect(cut).toHaveBeenCalledTimes(1);
    expect(result.failed).toMatch(/15 wiki requests of part 2.*not written/);
    expect(existsSync(fileOf(FILES.tools))).toBe(false);
  });

  it('fetch-3b2: follows a continuation, and writes nothing for an answer it cannot use', async () => {
    const wiki = fakeWiki({ pages: PAGES.tools.map((title, i) => pageOf(title, i)) });
    const cut = network(wiki, { change: cutAt(1) });
    expect(await run(cut, { step: 'tools' })).toMatchObject({ requests: 2, written: [FILES.tools], failed: null, counts: { all: 2, byPart: { '3b2': 2 } } });
    expect(JSON.parse(readFileSync(fileOf(FILES.tools), 'utf8')).query.pages.map((page) => [page.title, typeof page.revisions[0].slots.main.content])).toEqual([['Test hammer', 'string'], ['Test saw', 'string']]);

    for (const [options, message] of [
      [{ change: () => ({ error: { code: 'internal_api_error', info: 'boom' } }) }, /refused/],
      [{ status: () => 503 }, /HTTP 503/],
      [{ change: (answer) => ({ ...answer, query: { pages: answer.query.pages.slice(1) } }) }, /Test outfit/],
    ]) {
      const result = await run(network(fakeWiki({ pages: PAGES.outfits.map((title, i) => pageOf(title, i)) }), options), { step: 'outfits' });
      expect(result.failed).toMatch(message);
      expect(result.failed).not.toMatch(/boom/);
      expect(existsSync(fileOf(FILES.outfits))).toBe(false);
    }
    // A title the wiki does not have is an answer, and the run names it.
    const log = vi.fn();
    expect(await run(network(fakeWiki({ pages: [pageOf('Test outfit')] })), { step: 'outfits', log })).toMatchObject({ written: [FILES.outfits], failed: null });
    expect(printedBy(log)).toMatch(/no page for Test cape/);
  });

  it("fetch-3b2: reads the titles of S4 from the navigation box S1 saved: the members' guides", async () => {
    expect(guideTitles(boxOf(guides(23)))).toEqual(guides(23));
    // One named twice is asked for once; a plain link is no entry of the box.
    expect(guideTitles(`${boxOf(guides(2))}\n* {{plink|Test A training|txt=A}} * [[Barbarian Training]] * {{Plink| Pay-to-play melee training |txt=Melee}}`))
      .toEqual(['Test A training', 'Test B training', 'Pay-to-play melee training']);

    const fetchImpl = network(fakeWiki());
    for (const yes of [true, false]) await expect(run(fetchImpl, { step: 'guides', yes })).rejects.toThrow(/Template:Training guides.*--step pages/);
    // Too few guides: the box has another form than the one the titles are read from.
    await savedBox(guides(19));
    await expect(run(fetchImpl, { step: 'guides' })).rejects.toThrow(/19 members' guides.*at least 20/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fetch-3b2: refuses S5 while its list is missing or longer than the plan allows', async () => {
    expect(MOST_UPGRADES).toBe(400);
    expect(upgradesFile(7)).toBe(`${FOLDER}/upgrade_leads_7.json`);
    const fetchImpl = network(fakeWiki());
    for (const yes of [true, false]) await expect(run(fetchImpl, { step: 'upgrades', yes })).rejects.toThrow(/upgrade-pages\.json/);
    await expect(run(fetchImpl, { step: 'upgrades', upgrades: { titles: [] } })).rejects.toThrow(/upgrade-pages\.json/);
    await expect(run(fetchImpl, { step: 'upgrades', upgrades: { titles: Array.from({ length: 401 }, (_, i) => `Test ${i}`) } })).rejects.toThrow(/401 titles.*400/);
    expect(fetchImpl).not.toHaveBeenCalled();

    const upgrades = { titles: ['Test whip', 'Test fang'] };
    const sending = network(fakeWiki({ pages: upgrades.titles.map((title, i) => pageOf(title, i)) }));
    expect(await run(sending, { step: 'upgrades', upgrades })).toMatchObject({ requests: 1, written: [upgradesFile(0)], failed: null });
    expect(sending.mock.calls[0][0]).toBe(`${pagesUrl(upgrades.titles, { content: true })}&rvsection=0`);
  });

  it('fetch-3b2: refuses a root without stage-3b/data and a step without its list', async () => {
    const fetchImpl = network(fakeWiki());
    await expect(fetch3b2({ root: path.join(root, 'no-such-copy'), step: 'pages', yes: true, pages: PAGES, fetchImpl, log: () => {} })).rejects.toThrow(/stage-3b\/data/);
    await expect(run(fetchImpl, { step: 'tools', pages: null })).rejects.toThrow(/skilling-pages\.json/);
    await expect(run(fetchImpl, { step: 'tools', pages: { ...PAGES, tools: Array.from({ length: 51 }, (_, i) => `Test ${i}`) } })).rejects.toThrow(/51 titles.*one request/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fetch-3b2: says which titles nothing in the saved data names', async () => {
    const saved = {
      itemRows: [{ page_name: 'Test hammer' }, { page_name: 'Test_sack' }],
      pages: new Map([['Test page', { title: 'Test page', content: "{{Test box}} [[test saw|a saw]] {{plinkt|Test outfit|pic=Test hat}} {{plinkp|Test cape#Worn}} [[Test set#Pieces|set]] [[File:Test rake.png]]" }]]),
      other: null,
    };
    const named = namedPages(saved);
    const titles = ['Test hammer', 'Test sack', 'Test saw', 'Test outfit', 'Test cape', 'Test set', 'Test page', 'Template:Test box', 'Test rake', 'Test spade'];
    expect(unnamedTitles(titles, named)).toEqual(['Test rake', 'Test spade']);

    const log = vi.fn();
    await run(network(fakeWiki()), { step: 'tools', yes: false, named, log });
    expect(printedBy(log)).toMatch(/every one of the 2 titles is named by the saved data/);
    await run(network(fakeWiki()), { step: 'tools', yes: false, pages: { ...PAGES, tools: ['Test hammer', 'Test spade'] }, named, log });
    expect(printedBy(log)).toMatch(/named nowhere in the saved data: Test spade/);
  });

  it('skilling-pages.json: four lists of one request each, no title twice', () => {
    for (const list of ['pages', 'tools', 'outfits', 'groups']) {
      expect(LIST[list].length, list).toBeGreaterThan(0);
      expect(LIST[list].length, list).toBeLessThanOrEqual(50);
      for (const title of LIST[list]) expect(title).toBe(title.trim());
    }
    const all = [...LIST.pages, ...LIST.tools, ...LIST.outfits, ...LIST.groups];
    expect(new Set(all).size).toBe(all.length);
    // S4 reads its titles from this page.
    expect(LIST.pages[0]).toBe('Template:Training guides');
  });
});
