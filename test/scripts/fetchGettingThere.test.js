// scripts/data/fetch-getting-there.mjs: the requests of question Q1 of the Getting there plan.
// The script talks to the wiki only when it is told to with --yes; here it is run against a
// stand-in for fetch and writes into a temp folder. Nothing in this file reaches the network.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CAP, FILES, LOG_FILE, SOURCE_TITLES, SPELL_QUERY, USER_AGENT, fetchArgs, fetchGettingThere, pageBatches, pageTitles, pagesFile,
} from '../../scripts/data/fetch-getting-there.mjs';
import { fakeWiki } from '../main/wiki/fakeWiki.js';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/data/fetch-getting-there.mjs');

// The fifty titles of R2 as question Q1 writes them out, in its order.
const Q1_SOURCES = [
  'Konar quo Maten', 'Teleportation', 'Fairy rings', 'Spirit tree', 'Gnome glider', 'Charter ship', 'Quetzal Transport System',
  'Minigame Teleport', 'Lovakengj Minecart Network', 'Canoe', 'Balloon transport system', 'Eagle transport system',
  'Mycelium Transportation System', 'Wilderness Obelisk', 'Teleport to House', 'Portal chamber', 'Portal nexus', 'Jewellery box',
  'Slayer ring', 'Games necklace', 'Ring of dueling', 'Skills necklace', 'Amulet of glory', 'Combat bracelet', 'Necklace of passage',
  'Digsite pendant', 'Burning amulet', "Xeric's talisman", "Drakan's medallion", 'Ring of shadows', 'Pendant of Ates',
  "Kharedst's memoirs", 'Ardougne cloak', 'Morytania legs', "Explorer's ring", 'Fremennik sea boots', 'Desert amulet',
  'Karamja gloves', 'Kandarin headgear', 'Western banner', 'Wilderness sword', "Rada's blessing", 'Royal seed pod', 'Ectophial',
  'Enchanted lyre', 'Achievement diary cape', 'Ancient Magicks', 'Lunar spellbook', 'Arceuus spellbook', 'Standard spellbook',
];

const spells = (count) => Array.from({ length: count }, (_, i) => ({ page_name: `Test spell ${i}`, page_name_sub: `Test spell ${i}`, spellbook: 'Standard', json: '{}' }));
const pageOf = (title, i) => ({ title, revid: 9000 + i, timestamp: '2026-10-15T08:00:00Z', content: `The '''${title}''' page.` });

// A list of travel pages of `n` invented titles in all: places, then Konar's areas, then monster pages.
function listOf(places, konarAreas, monsterPages) {
  const named = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix} ${String(i).padStart(4, '0')}`);
  return { generatedAt: '2026-10-15', places: named('Test place', places), konarAreas: named('Test area', konarAreas), monsterPages: named('Testmonster', monsterPages) };
}
const titlesOf = (list) => [...list.places, ...list.konarAreas, ...list.monsterPages];

const wikiWith = (titles, options = {}) => fakeWiki({ buckets: { infobox_spell: spells(180) }, pages: titles.map(pageOf), ...options });

// Node's fetch, played by the stand-in for the wiki's API. It answers a moment later, as a
// network does, and counts how many requests are under way at once. change(answer, call, url)
// may alter an answer; status gives an HTTP status per call.
function network(wiki, { change = (answer) => answer, status = () => 200, failAt = [] } = {}) {
  const seen = { atOnce: 0, most: 0, calls: 0 };
  const fetchImpl = vi.fn(async (url) => {
    seen.calls += 1;
    seen.atOnce += 1;
    seen.most = Math.max(seen.most, seen.atOnce);
    await new Promise((resolve) => { setTimeout(resolve, 1); });
    seen.atOnce -= 1;
    if (failAt.includes(seen.calls)) throw new TypeError('fetch failed');
    const body = JSON.stringify(change(wiki.answer(url), seen.calls, url));
    return new Response(body, { status: status(seen.calls), headers: { 'content-type': 'application/json' } });
  });
  return Object.assign(fetchImpl, { seen });
}

// The answer of a page request cut off by the wiki: the pages from `from` on come without their
// revision, and a continue key asks for the rest. The request that carries that key is answered
// with every page.
const cutAt = (from) => (answer, call, url) => {
  if (!answer.query?.pages || new URL(url).searchParams.has('rvcontinue')) return answer;
  const pages = answer.query.pages.map((page, i) => (i < from ? page : { pageid: page.pageid, ns: 0, title: page.title }));
  return { ...answer, batchcomplete: undefined, continue: { rvcontinue: `${9000 + from}|main`, continue: '||' }, query: { ...answer.query, pages } };
};

describe('fetch-getting-there', () => {
  let root = null;
  const dataDir = () => path.join(root, 'getting-there', 'data');
  const fileOf = (name) => path.join(root, name);
  const logOf = () => JSON.parse(readFileSync(fileOf(LOG_FILE), 'utf8'));
  const printedBy = (log) => log.mock.calls.map(([line]) => line).join('\n');
  const run = (fetchImpl, { step = 'sources', yes = true, list = null, log = () => {} } = {}) => fetchGettingThere({
    root, step, yes, list, fetchImpl, log, now: () => new Date('2026-10-15T09:00:00Z'),
  });
  // A log as an earlier run left it, with `count` requests.
  const loggedAlready = (count) => writeFile(fileOf(LOG_FILE), JSON.stringify(Array.from({ length: count }, (_, i) => ({
    request: 'R3', file: `getting-there/data/pages_${100 + i}.json`, part: 1, url: 'https://oldschool.runescape.wiki/api.php', titles: [], status: 200, bytes: 10, at: '2026-10-14T00:00:00Z',
  }))));

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'gearscape-getting-there-'));
    await mkdir(dataDir(), { recursive: true });
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('fetch-getting-there: sends nothing without --yes, and prints the requests', async () => {
    expect(fetchArgs(['--saved', 'D:\\saved', '--step', 'sources'])).toEqual({ saved: 'D:\\saved', step: 'sources', yes: false });
    expect(fetchArgs(['--step', 'pages', '--yes', '--saved', 'D:\\saved'])).toEqual({ saved: 'D:\\saved', step: 'pages', yes: true });
    expect(() => fetchArgs(['--saved', 'x'])).toThrow(/--step sources\|pages/);
    expect(() => fetchArgs(['--saved', 'x', '--step', 'all'])).toThrow(/--step sources\|pages/);
    expect(() => fetchArgs(['--saved', 'x', '--step', 'pages', '--force'])).toThrow(/--force/);
    expect(() => fetchArgs(['--step', 'pages'])).toThrow(/--saved/);

    const list = listOf(60, 2, 40);
    const fetchImpl = network(wikiWith(titlesOf(list)));
    for (const step of ['sources', 'pages']) {
      const log = vi.fn();
      const result = await run(fetchImpl, { step, yes: false, list, log });
      expect(result).toEqual({ requests: 0, logged: 0, written: [], kept: [], failed: null });
      const printed = printedBy(log);
      expect(printed).toMatch(/nothing was sent/i);
      expect(printed).toMatch(/--yes/);
      expect(printed).toMatch(/0 of 30 requests/);
      if (step === 'sources') {
        // Both requests in their form, every title of R2, and where the answers would go.
        expect(printed).toContain(SPELL_QUERY);
        expect(printed).toMatch(/R2: 50 titles/);
        for (const title of Q1_SOURCES) expect(printed).toContain(title);
        expect(printed).toMatch(/rvprop=content\|timestamp\|ids/);
        expect(printed).toContain(FILES.spells);
        expect(printed).toContain(FILES.sources);
      } else {
        // 102 titles at 50 a request: 50, 50 and 2.
        expect(printed).toMatch(/R3 batch 1 .*50 titles.*pages_0\.json/);
        expect(printed).toMatch(/R3 batch 3 .*2 titles.*pages_2\.json/);
        expect(printed).toMatch(/3 requests/);
      }
    }
    // Anything but the word true is no yes.
    for (const yes of [undefined, null, 'yes', 1]) {
      expect((await fetchGettingThere({ root, step: 'sources', yes, fetchImpl, log: () => {} })).requests).toBe(0);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await readdir(dataDir())).toEqual([]);

    // In the source the network's own fetch is named once, as what the run uses unless it is
    // handed another, and the process has no other way out.
    const code = readFileSync(SCRIPT, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replaceAll('fetch-getting-there', '');
    expect(code.match(/\bfetch\b/g)).toHaveLength(1);
    expect(code).toMatch(/fetchImpl = fetch\b/);
    expect(code).not.toMatch(/\b(?:XMLHttpRequest|WebSocket|node:https?|node:net|node:dgram|child_process|curl)\b/);
    expect(code).not.toMatch(/sync\.runescape\.wiki|\.runelite/);
  });

  it('fetch-getting-there: sends R1 and R2 for --step sources, in that order, one at a time', async () => {
    const wiki = wikiWith(Q1_SOURCES, { redirects: { 'Fairy rings': 'Fairy ring' } });
    const fetchImpl = network(wiki);
    const result = await run(fetchImpl);

    expect(result).toEqual({ requests: 2, logged: 2, written: [FILES.spells, FILES.sources], kept: [], failed: null });
    expect(fetchImpl.seen.most).toBe(1);
    // The bucket of the spells first, then the pages of the fifty sources with their text.
    expect(SPELL_QUERY).toBe("bucket('infobox_spell').select('page_name','page_name_sub','spellbook','json').limit(500).run()");
    expect(wiki.bucketQueries()).toEqual([SPELL_QUERY]);
    expect(wiki.urls.map((url) => new URL(url).searchParams.get('action'))).toEqual(['bucket', 'query']);
    expect(SOURCE_TITLES).toEqual(Q1_SOURCES);
    expect(new Set(SOURCE_TITLES).size).toBe(50);
    expect(wiki.pageRequests()).toEqual([{ content: true, titles: Q1_SOURCES }]);
    expect(wiki.urls[1]).toContain('rvprop=content%7Ctimestamp%7Cids');
    expect(wiki.urls[1]).toContain('redirects=1');

    // The answers as the wiki sent them.
    expect(readFileSync(fileOf(FILES.spells), 'utf8')).toBe(JSON.stringify(wiki.answer(wiki.urls[0])));
    const sources = JSON.parse(readFileSync(fileOf(FILES.sources), 'utf8'));
    expect(sources.query.pages).toHaveLength(50);
    expect(sources.query.redirects).toEqual([{ from: 'Fairy rings', to: 'Fairy ring' }]);
    // The page the redirect leads to is one the stand-in does not have: it is answered as missing.
    expect(sources.query.pages.find((page) => page.title === 'Fairy ring')).toMatchObject({ missing: true });
  });

  it('fetch-getting-there: asks for 50 titles per request in the list\'s order for --step pages', async () => {
    // A monster page that is a place as well is asked for once, where the list first names it.
    const list = listOf(70, 3, 60);
    list.monsterPages.splice(5, 0, list.places[2]);
    const titles = pageTitles(list);
    expect(titles).toEqual([...list.places, ...list.konarAreas, ...list.monsterPages.filter((title) => title !== list.places[2])]);
    expect(titles).toHaveLength(133);
    expect(pageBatches(list).map((batch) => batch.length)).toEqual([50, 50, 33]);

    const wiki = wikiWith(titles);
    const fetchImpl = network(wiki);
    const result = await run(fetchImpl, { step: 'pages', list });

    expect(result).toEqual({ requests: 3, logged: 3, written: [pagesFile(0), pagesFile(1), pagesFile(2)], kept: [], failed: null });
    expect(fetchImpl.seen.most).toBe(1);
    expect(wiki.pageRequests()).toEqual([titles.slice(0, 50), titles.slice(50, 100), titles.slice(100)].map((batch) => ({ content: true, titles: batch })));
    expect((await readdir(dataDir())).sort()).toEqual(['pages_0.json', 'pages_1.json', 'pages_2.json', 'requests.json']);
    expect(JSON.parse(readFileSync(fileOf(pagesFile(2)), 'utf8')).query.pages.map((page) => page.title)).toEqual(titles.slice(100));

    // Without the list there is nothing to ask for.
    await expect(run(fetchImpl, { step: 'pages', list: null })).rejects.toThrow(/travel-pages\.json/);
  });

  it('fetch-getting-there: stops at an answer with an error and writes nothing of it', async () => {
    // The wiki refuses the bucket query: R2 is not sent.
    const refusing = network(wikiWith(Q1_SOURCES, { refuse: ['spellbook'] }));
    const first = await run(refusing);
    expect(refusing).toHaveBeenCalledTimes(1);
    expect(first).toMatchObject({ requests: 1, logged: 1, written: [] });
    expect(first.failed).toMatch(/R1/);
    // No message repeats what the wiki sent.
    expect(first.failed).not.toMatch(/nil value|Bucket'/);
    expect(existsSync(fileOf(FILES.spells))).toBe(false);

    // An HTTP error: logged, nothing written, nothing more sent and nothing tried again.
    await rm(fileOf(LOG_FILE));
    const down = network(wikiWith(Q1_SOURCES), { status: (call) => (call === 2 ? 503 : 200) });
    const second = await run(down);
    expect(down).toHaveBeenCalledTimes(2);
    expect(second).toMatchObject({ requests: 2, logged: 2, written: [FILES.spells] });
    expect(second.failed).toMatch(/R2.*HTTP 503/);
    expect(existsSync(fileOf(FILES.sources))).toBe(false);
    expect(logOf().map((entry) => entry.status)).toEqual([200, 503]);

    // A page answer with an error field, and one that fails on the way.
    const list = listOf(120, 0, 0);
    const erring = network(wikiWith(titlesOf(list)), { change: (answer, call) => (call === 2 ? { error: { code: 'internal_api_error', info: 'boom' } } : answer) });
    const third = await run(erring, { step: 'pages', list });
    expect(erring).toHaveBeenCalledTimes(2);
    expect(third).toMatchObject({ requests: 2, written: [pagesFile(0)] });
    expect(third.failed).toMatch(/pages_1\.json/);
    expect(third.failed).not.toMatch(/boom/);
    expect(existsSync(fileOf(pagesFile(1)))).toBe(false);

    const failing = network(wikiWith(titlesOf(list)), { failAt: [1] });
    const fourth = await run(failing, { step: 'pages', list });
    expect(failing).toHaveBeenCalledTimes(1);
    expect(fourth.failed).toMatch(/pages_1\.json/);
    // A request that never got an answer is counted all the same.
    expect(logOf().at(-1)).toMatchObject({ file: pagesFile(1), status: null, bytes: null });
    expect(existsSync(fileOf(pagesFile(1)))).toBe(false);
  });

  it('fetch-getting-there: follows a continuation, counts it, and writes the batch once it is whole', async () => {
    const list = listOf(50, 0, 0);
    const titles = titlesOf(list);
    const wiki = wikiWith(titles);
    const fetchImpl = network(wiki, { change: cutAt(30) });
    const log = vi.fn();
    const result = await run(fetchImpl, { step: 'pages', list, log });

    expect(result).toEqual({ requests: 2, logged: 2, written: [pagesFile(0)], kept: [], failed: null });
    // The second request asks for the same titles with the key the first answer gave.
    const [first, second] = wiki.urls.map((url) => new URL(url).searchParams);
    expect(second.get('titles')).toBe(first.get('titles'));
    expect(second.get('rvcontinue')).toBe('9030|main');
    expect(logOf().map(({ file, part }) => ({ file, part }))).toEqual([{ file: pagesFile(0), part: 1 }, { file: pagesFile(0), part: 2 }]);
    // One file with every page and its text, in the order of the first answer.
    const written = JSON.parse(readFileSync(fileOf(pagesFile(0)), 'utf8'));
    expect(written.query.pages.map((page) => page.title)).toEqual(titles);
    expect(written.query.pages.every((page) => typeof page.revisions?.[0]?.slots?.main?.content === 'string')).toBe(true);
    expect(written.continue).toBeUndefined();
    expect(printedBy(log)).toMatch(/part 2/);
  });

  it('fetch-getting-there: sends no 31st request over two runs, and writes nothing of a batch the cap cuts off', async () => {
    expect(CAP).toBe(30);
    // The first run sends R1 and R2.
    const sources = network(wikiWith(Q1_SOURCES));
    expect((await run(sources)).requests).toBe(2);

    // The second asks for 30 batches: 28 go out, and the run stops before the 31st request.
    const list = listOf(1500, 0, 0);
    const pages = network(wikiWith(titlesOf(list)));
    const log = vi.fn();
    const second = await run(pages, { step: 'pages', list, log });
    expect(pages).toHaveBeenCalledTimes(28);
    expect(second).toMatchObject({ requests: 28, logged: 30 });
    expect(second.written).toHaveLength(28);
    expect(second.failed).toMatch(/30 requests/);
    expect(printedBy(log)).toMatch(/pages_28\.json.*not sent/);
    expect(existsSync(fileOf(pagesFile(28)))).toBe(false);

    // A third run sends nothing at all.
    const third = network(wikiWith(titlesOf(list)));
    const again = await run(third, { step: 'pages', list });
    expect(third).not.toHaveBeenCalled();
    expect(again).toMatchObject({ requests: 0, logged: 30 });
    expect(again.kept).toHaveLength(28);
    expect(again.failed).toMatch(/30 requests/);

    // A batch whose answer is cut off when the 30th request is sent: its continuation would be the
    // 31st, so it is not sent, and the batch is not written.
    await rm(root, { recursive: true, force: true });
    await mkdir(dataDir(), { recursive: true });
    await loggedAlready(29);
    const cut = network(wikiWith(titlesOf(listOf(50, 0, 0))), { change: cutAt(10) });
    const fourth = await run(cut, { step: 'pages', list: listOf(50, 0, 0) });
    expect(cut).toHaveBeenCalledTimes(1);
    expect(fourth).toMatchObject({ requests: 1, logged: 30, written: [] });
    expect(fourth.failed).toMatch(/pages_0\.json.*not written/);
    expect(existsSync(fileOf(pagesFile(0)))).toBe(false);
  });

  it('fetch-getting-there: refuses an answer in which an asked title has no revision and is not missing', async () => {
    const list = listOf(50, 0, 0);
    // The last page comes without its revision, and the answer says nothing of a continuation.
    const fetchImpl = network(wikiWith(titlesOf(list)), {
      change: (answer) => ({ ...answer, query: { pages: answer.query.pages.map((page, i) => (i === 49 ? { pageid: page.pageid, ns: 0, title: page.title } : page)) } }),
    });
    const result = await run(fetchImpl, { step: 'pages', list });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ requests: 1, logged: 1, written: [] });
    expect(result.failed).toMatch(/Test place 0049/);
    expect(existsSync(fileOf(pagesFile(0)))).toBe(false);

    // A title the wiki does not have is answered as missing, which is an answer.
    const missing = network(wikiWith(titlesOf(list).slice(0, 49)));
    await rm(fileOf(LOG_FILE));
    expect(await run(missing, { step: 'pages', list })).toMatchObject({ requests: 1, written: [pagesFile(0)], failed: null });
  });

  it('fetch-getting-there: logs and prints the bytes of every answer', async () => {
    const wiki = wikiWith(Q1_SOURCES);
    const fetchImpl = network(wiki);
    const log = vi.fn();
    await run(fetchImpl, { log });

    const bodies = wiki.urls.map((url) => JSON.stringify(wiki.answer(url)));
    const entries = logOf();
    expect(entries).toEqual([
      { request: 'R1', file: FILES.spells, part: 1, url: wiki.urls[0], titles: null, status: 200, bytes: Buffer.byteLength(bodies[0]), at: '2026-10-15T09:00:00.000Z' },
      { request: 'R2', file: FILES.sources, part: 1, url: wiki.urls[1], titles: Q1_SOURCES, status: 200, bytes: Buffer.byteLength(bodies[1]), at: '2026-10-15T09:00:00.000Z' },
    ]);
    const printed = printedBy(log);
    for (const entry of entries) expect(printed).toContain(`${entry.bytes} bytes`);
    expect(printed).toMatch(/2 requests were sent to oldschool\.runescape\.wiki; the log holds 2 of 30/);
  });

  it('fetch-getting-there: asks for no file that exists', async () => {
    await writeFile(fileOf(FILES.spells), 'kept as it is');
    const wiki = wikiWith(Q1_SOURCES);
    const fetchImpl = network(wiki);
    const log = vi.fn();
    const result = await run(fetchImpl, { log });

    expect(result).toEqual({ requests: 1, logged: 1, written: [FILES.sources], kept: [FILES.spells], failed: null });
    expect(wiki.bucketQueries()).toEqual([]);
    expect(readFileSync(fileOf(FILES.spells), 'utf8')).toBe('kept as it is');
    expect(printedBy(log)).toMatch(/spells_0\.json exists/);

    // A second run asks for nothing.
    const again = network(wikiWith(Q1_SOURCES));
    expect(await run(again)).toEqual({ requests: 0, logged: 1, written: [], kept: [FILES.spells, FILES.sources], failed: null });
    expect(again).not.toHaveBeenCalled();

    // A file of a batch is kept only while it holds the titles the list gives that batch now.
    const list = listOf(60, 0, 0);
    const pages = network(wikiWith(titlesOf(list)));
    await run(pages, { step: 'pages', list });
    const changed = { ...list, places: [...list.places.slice(1), 'Test place 9999'] };
    const third = network(wikiWith(titlesOf(changed)));
    const result3 = await run(third, { step: 'pages', list: changed });
    expect(third).not.toHaveBeenCalled();
    expect(result3.failed).toMatch(/pages_0\.json.*other titles/);
  });

  it('fetch-getting-there: uses the User-Agent of the plan', async () => {
    const fetchImpl = network(wikiWith(Q1_SOURCES));
    await run(fetchImpl);

    expect(USER_AGENT).toBe('GearScape/2.0 (OSRS account helper; dev)');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    for (const [url, init] of fetchImpl.mock.calls) {
      expect(new URL(url).host).toBe('oldschool.runescape.wiki');
      expect(new URL(url).pathname).toBe('/api.php');
      expect(init.headers['User-Agent']).toBe(USER_AGENT);
    }
  });

  it('fetch-getting-there: refuses a folder that is not the copy of the saved data', async () => {
    const fetchImpl = network(wikiWith(Q1_SOURCES));
    const elsewhere = path.join(root, 'no-such-copy');
    await expect(fetchGettingThere({ root: elsewhere, step: 'sources', yes: true, fetchImpl, log: () => {} })).rejects.toThrow(/getting-there/);
    await expect(fetchGettingThere({ root: elsewhere, step: 'sources', yes: false, fetchImpl, log: () => {} })).rejects.toThrow(/getting-there/);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(existsSync(elsewhere)).toBe(false);
  });
});
