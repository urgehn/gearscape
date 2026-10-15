// scripts/data/fetch-3b.mjs: the requests of stage 3b part 1 (plan section 2.3). The script talks
// to the wiki and to GitHub only when it is told to with --yes; here it is run against a stand-in
// for fetch and writes into a temp folder. Nothing in this file reaches the network.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CAP, FILES, FOLDER, GLOBALS_KEYS, LOG_FILE, PART, PART1_BUDGET, QUEST_QUERY, R1_TITLES, RUNELITE_QUEST, USER_AGENT,
  fetch3b, fetchArgs, leadBatches, leadsFile, wikiCounts, wikiRefusal,
} from '../../scripts/data/fetch-3b.mjs';
import { readGlobals } from '../../scripts/data/saved.mjs';
import { WIKI_API, bucketUrl, pagesUrl } from '../../src/main/wiki/api.js';
import { fakeWiki } from '../main/wiki/fakeWiki.js';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/data/fetch-3b.mjs');

// The eighteen titles of R1 as section 2.3 of the plan writes them out, in its order.
const PLAN_R1 = [
  'Ardougne Diary', 'Desert Diary', 'Falador Diary', 'Fremennik Diary', 'Kandarin Diary', 'Karamja Diary', 'Kourend & Kebos Diary',
  'Lumbridge & Draynor Diary', 'Morytania Diary', 'Varrock Diary', 'Western Provinces Diary', 'Wilderness Diary',
  'Optimal quest guide', 'Template:Optimal quest guide/Recommended Quests', 'Combat Achievements', 'Combat Achievements/All tasks',
  'Bucket:Quest', 'Bucket:Combat achievement',
];
const PLAN_QUERY = "bucket('quest').select('page_name','official_difficulty','official_length','requirements','ironman_concerns','enemies_to_defeat','items_required','start_point','description','json').limit(500).run()";

// An invented commit and an invented enum in the shape of RuneLite's source.
const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const QUEST_JAVA = [
  'package net.runelite.api;',
  '',
  'public enum Quest',
  '{',
  '\tTEST_QUEST_ONE(1, "Test Quest One"),',
  '\tTEST_QUEST_TWO(2, "Test Quest Two"),',
  '\t;',
  '}',
  '',
].join('\n');

const pageOf = (title, i) => ({ title, revid: 9000 + i, timestamp: '2026-10-15T08:00:00Z', content: `The '''${title}''' page.` });
const questRows = (count) => Array.from({ length: count }, (_, i) => ({ page_name: `Test quest ${i}`, requirements: 'None', json: '{}' }));
// The milestone pages of a test: `count` invented titles.
const milestones = (count) => ({ titles: Array.from({ length: count }, (_, i) => `Test milestone ${String(i).padStart(3, '0')}`) });

// What the wiki's globals expand to in the stand-in (invented figures); a key it does not hold
// gives a Lua error, as the wiki's template does.
const GLOBAL_VALUES = {
  quests: '172', 'quest points': '343', 'ca total tasks': '600', 'ca easy tasks': '40', 'ca easy task points': '40', 'ca easy points': '40',
  'ca medium points': '1,100',
};
const expand = (text) => text.replace(/\{\{Globals\|([^}]*)\}\}/g, (_, key) => GLOBAL_VALUES[key] ?? '<strong class="error"><span class="scribunto-error">Lua error.</span></strong>');

// Node's fetch, played by stand-ins for the wiki's API and for GitHub. It answers a moment
// later, as a network does, and counts how many requests are under way at once. change(answer,
// call, url) may alter a JSON answer; status gives an HTTP status per call; java the text of the
// enum file.
function network(wiki, { change = (answer) => answer, status = () => 200, java = QUEST_JAVA } = {}) {
  const seen = { atOnce: 0, most: 0, calls: 0 };
  const fetchImpl = vi.fn(async (url) => {
    seen.calls += 1;
    seen.atOnce += 1;
    seen.most = Math.max(seen.most, seen.atOnce);
    await new Promise((resolve) => { setTimeout(resolve, 1); });
    seen.atOnce -= 1;
    const { host, searchParams } = new URL(url);
    let body;
    if (host === 'api.github.com') {
      body = JSON.stringify(change({ sha: COMMIT, html_url: `https://github.com/runelite/runelite/commit/${COMMIT}`, commit: { committer: { date: '2026-10-14T12:00:00Z' } } }, seen.calls, url));
    } else if (host === 'raw.githubusercontent.com') {
      body = java;
    } else if (searchParams.get('action') === 'parse') {
      body = JSON.stringify(change({ parse: { title: 'Quests/List', pageid: 7, revid: 15000001, text: '<table class="wikitable"><tr><td>Test quest</td></tr></table>' } }, seen.calls, url));
    } else if (searchParams.get('action') === 'expandtemplates') {
      body = JSON.stringify(change({ expandtemplates: { wikitext: expand(searchParams.get('text')) } }, seen.calls, url));
    } else {
      body = JSON.stringify(change(wiki.answer(url), seen.calls, url));
    }
    return new Response(body, { status: status(seen.calls, url), headers: { 'content-type': 'application/json' } });
  });
  return Object.assign(fetchImpl, { seen });
}

const wikiWith = (titles = R1_TITLES, rows = questRows(232)) => fakeWiki({ buckets: { quest: rows }, pages: titles.map(pageOf) });

// The answer of a page request cut off by the wiki: the pages from `from` on come without their
// revision, and a continue key asks for the rest. An answer of `from` pages or fewer fits.
const cutAt = (from) => (answer, call, url) => {
  if (!answer.query?.pages || answer.query.pages.length <= from || new URL(url).searchParams.has('rvcontinue')) return answer;
  const pages = answer.query.pages.map((page, i) => (i < from ? page : { pageid: page.pageid, ns: 0, title: page.title }));
  return { ...answer, batchcomplete: undefined, continue: { rvcontinue: `${9000 + from}|main`, continue: '||' }, query: { ...answer.query, pages } };
};

// A log entry as a stage-3b script leaves one.
const entry = (by, host = 'oldschool.runescape.wiki', i = 0) => ({
  request: 'R0', file: `${FOLDER}/earlier_${by}_${i}.json`, part: 1, url: `https://${host}/x`, titles: null, status: 200, bytes: 10, at: '2026-10-14T00:00:00Z', host, by,
});

describe('fetch-3b', () => {
  let root = null;
  const dataDir = () => path.join(root, 'stage-3b', 'data');
  const fileOf = (name) => path.join(root, name);
  const logOf = () => JSON.parse(readFileSync(fileOf(LOG_FILE), 'utf8'));
  const printedBy = (log) => log.mock.calls.map(([line]) => line).join('\n');
  const run = (fetchImpl, { step = 'pages', yes = true, titles = null, pages = milestones(60), caFields = null, log = () => {} } = {}) => fetch3b({
    root, step, yes, titles, pages, caFields, fetchImpl, log, now: () => new Date('2026-10-15T09:00:00Z'),
  });
  const loggedAlready = (entries) => writeFile(fileOf(LOG_FILE), JSON.stringify(entries));

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'gearscape-3b-'));
    await mkdir(dataDir(), { recursive: true });
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('fetch-3b: prints what it would send and sends nothing without --yes', async () => {
    expect(fetchArgs(['--saved', 'D:\\saved', '--step', 'pages'])).toEqual({ saved: 'D:\\saved', step: 'pages', titles: null, yes: false });
    expect(fetchArgs(['--step', 'completion', '--titles', 'Module:Test | Template:Test', '--yes', '--saved', 'D:\\saved']))
      .toEqual({ saved: 'D:\\saved', step: 'completion', titles: ['Module:Test', 'Template:Test'], yes: true });
    expect(() => fetchArgs(['--saved', 'x'])).toThrow(/--step pages\|quests\|list\|globals\|leads\|completion\|runelite/);
    expect(() => fetchArgs(['--saved', 'x', '--step', 'all'])).toThrow(/--step pages/);
    expect(() => fetchArgs(['--saved', 'x', '--step', 'pages', '--force'])).toThrow(/--force/);
    expect(() => fetchArgs(['--saved', 'x', '--step', 'completion', '--titles', ''])).toThrow(/--titles/);
    expect(() => fetchArgs(['--step', 'pages'])).toThrow(/--saved/);

    const fetchImpl = network(wikiWith());
    for (const step of ['pages', 'quests', 'list', 'globals', 'leads', 'completion', 'runelite']) {
      const log = vi.fn();
      const result = await run(fetchImpl, { step, yes: false, titles: step === 'completion' ? ['Module:Test completion'] : null, log });
      expect(result).toEqual({ requests: 0, github: 0, written: [], kept: [], failed: null, counts: { all: 0, byPart: {} } });
      const printed = printedBy(log);
      expect(printed, step).toMatch(/nothing was sent/i);
      expect(printed, step).toMatch(/--yes/);
      expect(printed, step).toMatch(/0 of 30 wiki requests, 0 of part 1's 14/);
      if (step === 'pages') {
        expect(printed).toMatch(/R1: 18 titles/);
        for (const title of PLAN_R1) expect(printed).toContain(title);
        expect(printed).toContain(FILES.pages);
      }
      if (step === 'quests') expect(printed).toContain(PLAN_QUERY);
      if (step === 'list') expect(printed).toMatch(/action=parse.*Quests\/List/);
      if (step === 'globals') for (const key of GLOBALS_KEYS) expect(printed).toContain(key);
      if (step === 'leads') {
        // 60 titles at 50 a request: R5 and R6.
        expect(printed).toMatch(/R5: 50 titles.*leads_0\.json/);
        expect(printed).toMatch(/R6: 10 titles.*leads_1\.json/);
        expect(printed).toMatch(/2 wiki requests would be sent/);
      }
      if (step === 'completion') expect(printed).toMatch(/R7: 1 title.*ca_completion_0\.json/);
      if (step === 'runelite') {
        expect(printed).toMatch(/R8: .*api\.github\.com\/repos\/runelite\/runelite\/commits\/master/);
        expect(printed).toContain(RUNELITE_QUEST.file);
        expect(printed).toMatch(/2 GitHub requests would be sent/);
      }
    }
    // Anything but the word true is no yes.
    for (const yes of [undefined, null, 'yes', 1]) {
      expect((await fetch3b({ root, step: 'pages', yes, fetchImpl, log: () => {} })).requests).toBe(0);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await readdir(dataDir())).toEqual([]);

    // In the source the network's own fetch is named once, as what the run uses unless it is
    // handed another, and the process has no other way out.
    const code = readFileSync(SCRIPT, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replaceAll('fetch-3b', '').replaceAll('fetch-getting-there', '');
    expect(code.match(/\bfetch\b/g)).toHaveLength(1);
    expect(code).toMatch(/fetchImpl = fetch\b/);
    expect(code).not.toMatch(/\b(?:XMLHttpRequest|WebSocket|node:https?|node:net|node:dgram|child_process|curl)\b/);
    expect(code).not.toMatch(/sync\.runescape\.wiki|\.runelite/);
  });

  it('fetch-3b: refuses a .runelite folder and a root without stage-3b/data', async () => {
    for (const dir of ['C:\\Users\\someone\\.runelite', '/home/someone/.runelite/profiles2']) {
      expect(() => fetchArgs(['--saved', dir, '--step', 'pages']), dir).toThrow(/\.runelite/);
    }
    const fetchImpl = network(wikiWith());
    const elsewhere = path.join(root, 'no-such-copy');
    await mkdir(path.join(elsewhere, 'stage-3b'), { recursive: true });
    for (const yes of [true, false]) {
      await expect(fetch3b({ root: elsewhere, step: 'pages', yes, fetchImpl, log: () => {} })).rejects.toThrow(/stage-3b\/data/);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fetch-3b: sends R1 to R4 in their forms, one at a time, with the dev User-Agent, and logs host and part', async () => {
    expect(USER_AGENT).toBe('GearScape/2.0 (OSRS account helper; dev)');
    expect(R1_TITLES).toEqual(PLAN_R1);
    expect(QUEST_QUERY).toBe(PLAN_QUERY);
    // The keys the pages of R1 use, the Grandmaster tier written "gm" as the Combat Achievements
    // page writes it.
    expect(GLOBALS_KEYS).toEqual([
      'quests', 'quest points', 'ca total tasks',
      'ca easy tasks', 'ca easy task points', 'ca easy points', 'ca medium tasks', 'ca medium task points', 'ca medium points',
      'ca hard tasks', 'ca hard task points', 'ca hard points', 'ca elite tasks', 'ca elite task points', 'ca elite points',
      'ca master tasks', 'ca master task points', 'ca master points', 'ca gm tasks', 'ca gm task points', 'ca gm points',
    ]);
    expect(PART).toBe('3b1');

    const wiki = wikiWith();
    const fetchImpl = network(wiki);
    for (const step of ['pages', 'quests', 'list', 'globals']) {
      const result = await run(fetchImpl, { step });
      expect(result.failed, step).toBeNull();
    }
    expect(fetchImpl.seen.most).toBe(1);
    const urls = fetchImpl.mock.calls.map(([url]) => url);
    // The URLs api.js builds for R1 and R2; R3 and R4 on the same API.
    expect(urls[0]).toBe(pagesUrl(PLAN_R1, { content: true }));
    expect(urls[1]).toBe(bucketUrl(PLAN_QUERY));
    expect(urls[2]).toBe(`${WIKI_API}?action=parse&format=json&formatversion=2&page=Quests%2FList&prop=text`);
    expect(urls[3].startsWith(`${WIKI_API}?action=expandtemplates&format=json&formatversion=2&prop=wikitext&text=`)).toBe(true);
    for (const key of GLOBALS_KEYS) expect(new URL(urls[3]).searchParams.get('text')).toContain(`{{Globals|${key}}}`);
    for (const [, init] of fetchImpl.mock.calls) expect(init.headers['User-Agent']).toBe(USER_AGENT);

    // Every answer as it was sent, and every request in the one log with its bytes, host and part.
    expect((await readdir(dataDir())).sort()).toEqual(['globals_0.json', 'pages_0.json', 'questlist_0.json', 'quests_0.json', 'requests.json']);
    expect(JSON.parse(readFileSync(fileOf(FILES.pages), 'utf8')).query.pages.map((page) => page.title)).toEqual(PLAN_R1);
    expect(JSON.parse(readFileSync(fileOf(FILES.quests), 'utf8')).bucket).toHaveLength(232);
    expect(JSON.parse(readFileSync(fileOf(FILES.list), 'utf8')).parse.text).toMatch(/Test quest/);
    // The globals read back by saved.mjs: a number, and null where the wiki gave an error.
    const globals = readGlobals(JSON.parse(readFileSync(fileOf(FILES.globals), 'utf8')).expandtemplates.wikitext);
    expect(Object.keys(globals)).toEqual(GLOBALS_KEYS);
    expect(globals).toMatchObject({ quests: 172, 'quest points': 343, 'ca total tasks': 600, 'ca easy points': 40, 'ca medium points': 1100, 'ca medium tasks': null, 'ca gm points': null });
    const entries = logOf();
    expect(entries.map(({ request, file, part, host, by }) => ({ request, file, part, host, by }))).toEqual([
      { request: 'R1', file: FILES.pages, part: 1, host: 'oldschool.runescape.wiki', by: '3b1' },
      { request: 'R2', file: FILES.quests, part: 1, host: 'oldschool.runescape.wiki', by: '3b1' },
      { request: 'R3', file: FILES.list, part: 1, host: 'oldschool.runescape.wiki', by: '3b1' },
      { request: 'R4', file: FILES.globals, part: 1, host: 'oldschool.runescape.wiki', by: '3b1' },
    ]);
    for (const [i, logged] of entries.entries()) {
      expect(logged.url).toBe(urls[i]);
      expect(logged.status).toBe(200);
      expect(logged.bytes).toBe(Buffer.byteLength(readFileSync(fileOf(logged.file), 'utf8')));
      expect(logged.at).toBe('2026-10-15T09:00:00.000Z');
    }
    expect(entries[0].titles).toEqual(PLAN_R1);
    expect(wikiCounts(entries)).toEqual({ all: 4, byPart: { '3b1': 4 } });
  });

  it('fetch-3b: asks for the lead sections 50 titles a request, and follows a continuation, which counts', async () => {
    const pages = milestones(60);
    expect(leadBatches(pages)).toEqual([pages.titles.slice(0, 50), pages.titles.slice(50)]);
    // A title the list names twice is asked for once.
    expect(leadBatches({ titles: ['A', 'B', 'A'] })).toEqual([['A', 'B']]);

    const wiki = wikiWith(pages.titles);
    const fetchImpl = network(wiki, { change: cutAt(30) });
    const log = vi.fn();
    const result = await run(fetchImpl, { step: 'leads', pages, log });
    // R5 cut off after 30 pages: two parts; the 10 pages of R6 fit one answer.
    expect(result).toMatchObject({ requests: 3, github: 0, written: [leadsFile(0), leadsFile(1)], failed: null, counts: { all: 3, byPart: { '3b1': 3 } } });
    const urls = fetchImpl.mock.calls.map(([url]) => url);
    expect(urls[0]).toBe(`${pagesUrl(pages.titles.slice(0, 50), { content: true })}&rvsection=0`);
    expect(new URL(urls[1]).searchParams.get('rvcontinue')).toBe('9030|main');
    expect(new URL(urls[1]).searchParams.get('rvsection')).toBe('0');
    expect(urls[2]).toBe(`${pagesUrl(pages.titles.slice(50), { content: true })}&rvsection=0`);
    expect(logOf().map(({ request, part }) => `${request}.${part}`)).toEqual(['R5.1', 'R5.2', 'R6.1']);
    const written = JSON.parse(readFileSync(fileOf(leadsFile(0)), 'utf8'));
    expect(written.query.pages.map((page) => page.title)).toEqual(pages.titles.slice(0, 50));
    expect(written.query.pages.every((page) => typeof page.revisions?.[0]?.slots?.main?.content === 'string')).toBe(true);
    expect(printedBy(log)).toMatch(/part 2/);

    // Without the list there is nothing to ask for.
    await expect(run(fetchImpl, { step: 'leads', pages: null })).rejects.toThrow(/milestone-pages\.json/);
  });

  it('fetch-3b: sends nothing while the log holds 30 wiki requests, of any part', async () => {
    expect(CAP).toBe(30);
    for (const entries of [
      Array.from({ length: 30 }, (_, i) => entry('3b2', undefined, i)),
      [...Array.from({ length: 10 }, (_, i) => entry('3b1', undefined, i)), ...Array.from({ length: 20 }, (_, i) => entry('3b2', undefined, i))],
    ]) {
      await loggedAlready(entries);
      const fetchImpl = network(wikiWith());
      const log = vi.fn();
      for (const step of ['pages', 'quests', 'list', 'globals', 'leads']) {
        const result = await run(fetchImpl, { step, log });
        expect(result.requests, step).toBe(0);
        expect(result.failed, step).toMatch(/30 wiki requests/);
      }
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(logOf()).toHaveLength(30);
      expect(wikiRefusal(entries, '3b1')).toMatch(/30/);
      expect(wikiRefusal(entries, '3b2')).toMatch(/30/);
    }

    // A batch whose answer is cut off when the 30th wiki request is sent: its continuation would be
    // the 31st, so it is not sent, and the batch is not written.
    await loggedAlready([...Array.from({ length: 6 }, (_, i) => entry('3b1', undefined, i)), ...Array.from({ length: 23 }, (_, i) => entry('3b2', undefined, i))]);
    const cut = network(wikiWith(), { change: cutAt(10) });
    const result = await run(cut);
    expect(cut).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ requests: 1, written: [], counts: { all: 30 } });
    expect(result.failed).toMatch(/pages_0\.json.*not written/);
    expect(existsSync(fileOf(FILES.pages))).toBe(false);
  });

  it("fetch-3b: sends nothing once the log holds 14 wiki requests of part 1, while it would still send for part 2", async () => {
    expect(PART1_BUDGET).toBe(14);
    const entries = [...Array.from({ length: 14 }, (_, i) => entry('3b1', undefined, i)), ...Array.from({ length: 3 }, (_, i) => entry('3b2', undefined, i))];
    await loggedAlready(entries);
    expect(wikiCounts(entries)).toEqual({ all: 17, byPart: { '3b1': 14, '3b2': 3 } });
    expect(wikiRefusal(entries, '3b1')).toMatch(/14 wiki requests of part 1/);
    // Part 2 keeps the rest of the stage's 30.
    expect(wikiRefusal(entries, '3b2')).toBeNull();
    expect(wikiRefusal(entries.slice(0, 13), '3b1')).toBeNull();

    const fetchImpl = network(wikiWith());
    const log = vi.fn();
    const result = await run(fetchImpl, { log });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result).toMatchObject({ requests: 0, written: [], counts: { all: 17, byPart: { '3b1': 14, '3b2': 3 } } });
    expect(result.failed).toMatch(/14 wiki requests of part 1/);
    expect(printedBy(log)).toMatch(/17 of 30 wiki requests, 14 of part 1's 14/);

    // The log is read afresh before every request: an entry another script appended while this run
    // was under way is counted. Here part 1 holds 13, R5 is its 14th, and while R5 is answered a
    // run of part 2 appends one of its own: R6 is not sent.
    await loggedAlready(entries.slice(0, 13));
    const pages = milestones(60);
    const appending = network(wikiWith(pages.titles), {
      change: (answer, call) => {
        if (call === 1) writeFileSync(fileOf(LOG_FILE), JSON.stringify([...logOf(), entry('3b2', undefined, 99)]));
        return answer;
      },
    });
    const second = await run(appending, { step: 'leads', pages });
    expect(appending).toHaveBeenCalledTimes(1);
    expect(second.written).toEqual([leadsFile(0)]);
    // 13 + R5 of part 1, and the entry of part 2 that came in between.
    expect(second.counts).toEqual({ all: 15, byPart: { '3b1': 14, '3b2': 1 } });
    expect(second.failed).toMatch(/leads_1\.json.*14 wiki requests of part 1/);
  });

  it('fetch-3b: counts the GitHub requests of R8 against neither figure, and logs them with their host', async () => {
    expect(RUNELITE_QUEST).toEqual({ repository: 'runelite/runelite', file: 'runelite-api/src/main/java/net/runelite/api/Quest.java' });
    // A log at the cap of the wiki: R8 still goes out.
    const full = Array.from({ length: 30 }, (_, i) => entry(i < 14 ? '3b1' : '3b2', undefined, i));
    await loggedAlready(full);
    const fetchImpl = network(wikiWith());
    const result = await run(fetchImpl, { step: 'runelite' });

    expect(result).toEqual({ requests: 2, github: 2, written: [FILES.questEnum, FILES.commit], kept: [], failed: null, counts: { all: 30, byPart: { '3b1': 14, '3b2': 16 } } });
    const [first, second] = fetchImpl.mock.calls;
    expect(first[0]).toBe('https://api.github.com/repos/runelite/runelite/commits/master');
    expect(second[0]).toBe(`https://raw.githubusercontent.com/runelite/runelite/${COMMIT}/runelite-api/src/main/java/net/runelite/api/Quest.java`);
    for (const [, init] of fetchImpl.mock.calls) expect(init.headers['User-Agent']).toBe(USER_AGENT);
    const logged = logOf().slice(30);
    expect(logged.map(({ request, file, host, by, status }) => ({ request, file, host, by, status }))).toEqual([
      { request: 'R8', file: FILES.commit, host: 'api.github.com', by: '3b1', status: 200 },
      { request: 'R8', file: FILES.questEnum, host: 'raw.githubusercontent.com', by: '3b1', status: 200 },
    ]);
    expect(logged[1].bytes).toBe(Buffer.byteLength(QUEST_JAVA));
    expect(wikiCounts(logOf())).toEqual({ all: 30, byPart: { '3b1': 14, '3b2': 16 } });
    // The enum as it was sent, and the commit it was read at.
    expect(readFileSync(fileOf(FILES.questEnum), 'utf8')).toBe(QUEST_JAVA);
    expect(JSON.parse(readFileSync(fileOf(FILES.commit), 'utf8'))).toEqual({
      repository: 'runelite/runelite', ref: 'master', commit: COMMIT, date: '2026-10-14T12:00:00Z', url: `https://github.com/runelite/runelite/commit/${COMMIT}`, file: RUNELITE_QUEST.file,
    });
  });

  it('fetch-3b: writes no file for an answer with an error field, an HTTP error, a title without a revision or an R8 file without enum Quest', async () => {
    // An error field, on a page request and on the bucket query; no message repeats the wiki's words.
    const erring = network(wikiWith(), { change: () => ({ error: { code: 'internal_api_error', info: 'boom' } }) });
    for (const step of ['pages', 'quests', 'list', 'globals']) {
      const result = await run(erring, { step });
      expect(result.failed, step).toMatch(/refused/);
      expect(result.failed, step).not.toMatch(/boom/);
    }
    expect(await readdir(dataDir())).toEqual(['requests.json']);

    // An HTTP error: logged, nothing written, nothing tried again.
    await rm(fileOf(LOG_FILE));
    const down = network(wikiWith(), { status: () => 503 });
    const second = await run(down, { step: 'quests' });
    expect(down).toHaveBeenCalledTimes(1);
    expect(second.failed).toMatch(/R2.*HTTP 503/);
    expect(existsSync(fileOf(FILES.quests))).toBe(false);
    expect(logOf().map((logged) => logged.status)).toEqual([503]);

    // An asked title with neither a revision nor `missing`.
    const short = network(wikiWith(), {
      change: (answer) => ({ ...answer, query: { pages: answer.query.pages.map((page, i) => (i === 17 ? { pageid: page.pageid, ns: 0, title: page.title } : page)) } }),
    });
    const third = await run(short);
    expect(third.failed).toMatch(/Bucket:Combat achievement/);
    expect(existsSync(fileOf(FILES.pages))).toBe(false);
    // A title the wiki does not have is answered as missing, which is an answer.
    const missing = network(wikiWith(R1_TITLES.slice(0, 17)));
    expect(await run(missing)).toMatchObject({ written: [FILES.pages], failed: null });

    // A bucket answer that may have been cut at its limit.
    const many = network(wikiWith(R1_TITLES, questRows(500)));
    expect((await run(many, { step: 'quests' })).failed).toMatch(/500 rows/);
    expect(existsSync(fileOf(FILES.quests))).toBe(false);

    // R8: a file without the enum, the file's path answered with 404, a commit answer without a sha.
    for (const [options, pattern] of [
      [{ java: 'public class Other {}\n' }, /enum Quest/],
      [{ status: (call, url) => (url.includes('raw.githubusercontent.com') ? 404 : 200) }, /HTTP 404/],
      [{ change: (answer, call, url) => (url.includes('api.github.com') ? { message: 'Not Found' } : answer) }, /commit/],
    ]) {
      const github = network(wikiWith(), options);
      const result = await run(github, { step: 'runelite' });
      expect(result.failed).toMatch(pattern);
      expect(existsSync(fileOf(FILES.questEnum))).toBe(false);
      expect(existsSync(fileOf(FILES.commit))).toBe(false);
    }
  });

  it('fetch-3b: asks no file again that exists', async () => {
    await writeFile(fileOf(FILES.pages), 'kept as it is');
    await writeFile(fileOf(FILES.questEnum), 'kept as it is');
    await writeFile(fileOf(FILES.commit), '{}');
    const fetchImpl = network(wikiWith());
    const log = vi.fn();
    expect(await run(fetchImpl, { log })).toMatchObject({ requests: 0, written: [], kept: [FILES.pages], failed: null });
    expect(await run(fetchImpl, { step: 'runelite', log })).toMatchObject({ requests: 0, written: [], kept: [FILES.questEnum, FILES.commit], failed: null });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(readFileSync(fileOf(FILES.pages), 'utf8')).toBe('kept as it is');
    expect(printedBy(log)).toMatch(/pages_0\.json exists/);

    // A file of a batch of leads is kept only while it holds the titles the list gives that batch now.
    const pages = milestones(60);
    await run(network(wikiWith(pages.titles)), { step: 'leads', pages });
    const changed = { titles: [...pages.titles.slice(1), 'Test milestone 999'] };
    const again = network(wikiWith(changed.titles));
    const result = await run(again, { step: 'leads', pages: changed });
    expect(again).not.toHaveBeenCalled();
    expect(result.failed).toMatch(/leads_0\.json.*other titles/);

    // Only one of the two files of R8: neither is asked for, and the run says so.
    await rm(fileOf(FILES.commit));
    const half = await run(fetchImpl, { step: 'runelite' });
    expect(half.failed).toMatch(/rl_Quest\.java.*rl_quest_commit\.json/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fetch-3b: R7 asks for the titles it is given, or for the Combat Achievement bucket with every field of its schema', async () => {
    const titles = ['Module:Test completion', 'Template:Test completion'];
    const wiki = wikiWith(titles);
    const fetchImpl = network(wiki);
    expect(await run(fetchImpl, { step: 'completion', titles })).toMatchObject({ requests: 1, written: [FILES.completion], failed: null });
    expect(fetchImpl.mock.calls[0][0]).toBe(pagesUrl(titles, { content: true }));

    const fields = ['id', 'name', 'monster', 'task', 'tier', 'type', 'test_completion'];
    const bucket = fakeWiki({ buckets: { combat_achievement: [{ page_name: 'Test task', id: 0, name: 'Test task', tier: 'Easy', test_completion: 51.2 }] } });
    const asking = network(bucket);
    expect(await run(asking, { step: 'completion', caFields: fields })).toMatchObject({ requests: 1, written: [FILES.caBucket], failed: null });
    expect(bucket.bucketQueries()).toEqual(["bucket('combat_achievement').select('page_name','id','name','monster','task','tier','type','test_completion').limit(5000).run()"]);
    expect(logOf().map((logged) => logged.request)).toEqual(['R7', 'R7']);

    // Neither titles nor the fields of R1's schema: nothing to ask for.
    await expect(run(fetchImpl, { step: 'completion' })).rejects.toThrow(/--titles/);
  });
});
