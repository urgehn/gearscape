// scripts/data/fetch-3a.mjs: the two requests of question Q1 of the stage 3a plan. The script
// talks to the wiki only when it is told to with --yes; here it is run against a stand-in for
// fetch and writes into a temp folder. Nothing in this file reaches the network.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FILES, TITLES, USER_AGENT, fetch3a, fetchArgs } from '../../scripts/data/fetch-3a.mjs';
import { readTables } from '../../scripts/data/validate-curated.mjs';
import { MONSTERS_URLS, loadMonsters } from '../../src/main/wiki/monsters.js';
import { fakeWiki } from '../main/wiki/fakeWiki.js';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/data/fetch-3a.mjs');

// The titles question Q1 writes out, in its order.
const Q1_TITLES = [
  'Dragon hunter lance', 'Dragon hunter crossbow', 'Dragon hunter wand',
  'Arclight', 'Emberlight', 'Darklight', 'Silverlight', 'Scorching bow', 'Purging staff',
  'Keris', 'Keris partisan', 'Keris partisan of breaching', 'Keris partisan of corruption', 'Keris partisan of the sun', 'Keris partisan of amascut',
  'Bone mace', 'Bone shortbow', 'Bone staff',
  'Barronite mace',
  'Gadderhammer',
  "Craw's bow", 'Webweaver bow', "Viggora's chainmace", 'Ursine chainmace', "Thammaron's sceptre", 'Accursed sceptre',
  'Salve amulet', 'Salve amulet (e)', 'Salve amulet(i)', 'Salve amulet(ei)',
  'Artio', "Calvar'ion",
];

const monsters = (count, withAttribute = true) => Array.from({ length: count }, (_, i) => ({
  page_name: `Monster ${i}`, name: `Monster ${i}`, id: [String(i)], ...(withAttribute && i % 4 === 0 ? { attribute: ['dragon'] } : {}),
}));
const wikiWith = (options = {}) => fakeWiki({
  buckets: { infobox_monster: monsters(3200) },
  pages: Q1_TITLES.map((title, i) => ({ title, revid: 7000 + i, timestamp: '2026-10-14T08:00:00Z', content: `The '''${title}''' is on this page.` })),
  ...options,
});

// Node's fetch, played by the stand-in for the wiki's API of the loader tests. It answers a
// moment later, as a network does, and counts how many requests are under way at once.
function network(wiki, { failAt = [], change = (answer) => answer } = {}) {
  const seen = { atOnce: 0, most: 0, calls: 0 };
  const fetchImpl = vi.fn(async (url) => {
    seen.calls += 1;
    seen.atOnce += 1;
    seen.most = Math.max(seen.most, seen.atOnce);
    await new Promise((resolve) => { setTimeout(resolve, 2); });
    seen.atOnce -= 1;
    if (failAt.includes(seen.calls)) throw new TypeError('fetch failed');
    const body = JSON.stringify(change(wiki.answer(url), seen.calls));
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
  });
  return Object.assign(fetchImpl, { seen });
}

describe('fetch-3a', () => {
  let root = null;
  const fileOf = (name) => path.join(root, FILES[name]);
  const dataDir = () => path.join(root, 'stage-3a', 'data');
  const run = (fetchImpl, { yes = true, log = () => {} } = {}) => fetch3a({ root, yes, fetchImpl, log });

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'gearscape-fetch3a-'));
    await mkdir(dataDir(), { recursive: true });
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('fetch-3a: sends nothing without --yes', async () => {
    expect(fetchArgs(['--saved', 'D:\\saved'])).toEqual({ saved: 'D:\\saved', yes: false });
    expect(fetchArgs(['--yes', '--saved', 'D:\\saved'])).toEqual({ saved: 'D:\\saved', yes: true });
    expect(() => fetchArgs(['--yes'])).toThrow(/--saved/);
    expect(() => fetchArgs(['--saved', 'x', '--force'])).toThrow(/--force/);
    expect(() => fetchArgs(['--saved', 'x', 'yes'])).toThrow(/yes/);

    const fetchImpl = network(wikiWith());
    const log = vi.fn();
    const result = await run(fetchImpl, { yes: false, log });

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result).toEqual({ requests: 0, written: [], kept: [], failed: null });
    expect(await readdir(dataDir())).toEqual([]);
    // It says what it would ask: both forms, every title, and where the answers would go.
    const printed = log.mock.calls.map(([line]) => line).join('\n');
    expect(printed).toMatch(/32 titles/);
    for (const title of Q1_TITLES) expect(printed).toContain(title);
    expect(printed).toMatch(/rvprop=content\|timestamp\|ids/);
    expect(printed).toMatch(/bucket\('infobox_monster'\)\.select\(.*'attribute'\)\.limit\(5000\)\.run\(\)/);
    expect(printed).toContain(FILES.pages);
    expect(printed).toContain(FILES.monsters);
    expect(printed).toMatch(/nothing was sent/i);
    expect(printed).toMatch(/--yes/);
    // Anything but the word true is no yes.
    for (const yes of [undefined, null, 'yes', 1]) {
      expect((await fetch3a({ root, yes, fetchImpl, log: () => {} })).requests).toBe(0);
    }
    expect(fetchImpl).not.toHaveBeenCalled();

    // In the source the network's own fetch is named once, as what fetch3a() uses unless it is
    // handed another, and the process has no other way out.
    const code = readFileSync(SCRIPT, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replaceAll('fetch-3a', '');
    expect(code.match(/\bfetch\b/g)).toHaveLength(1);
    expect(code).toMatch(/fetchImpl = fetch\b/);
    expect(code).not.toMatch(/\b(?:XMLHttpRequest|WebSocket|node:https?|node:net|node:dgram|child_process)\b/);
    expect(code).not.toMatch(/sync\.runescape\.wiki|\.runelite/);
  });

  it('fetch-3a: sends two requests, one after the other, under the dev User-Agent', async () => {
    const wiki = wikiWith();
    const fetchImpl = network(wiki);
    const log = vi.fn();

    const result = await run(fetchImpl, { log });

    expect(result).toMatchObject({ requests: 2, failed: null });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.seen.most).toBe(1);
    expect(USER_AGENT).toBe('GearScape/2.0 (OSRS account helper; dev)');
    for (const [url, init] of fetchImpl.mock.calls) {
      expect(new URL(url).host).toBe('oldschool.runescape.wiki');
      expect(new URL(url).pathname).toBe('/api.php');
      expect(init.headers['User-Agent']).toBe(USER_AGENT);
    }
    // The pages first, then the bucket.
    expect(wiki.urls.map((url) => new URL(url).searchParams.get('action'))).toEqual(['query', 'bucket']);
    // Per request: the form, the count and the bytes; then how many were sent.
    const printed = log.mock.calls.map(([line]) => line).join('\n');
    expect(printed).toMatch(/request 1: .*32 titles asked, 32 with text, \d+ bytes/);
    expect(printed).toMatch(/request 2: .*3200 rows, 800 with attributes, \d+ bytes/);
    expect(printed).toMatch(/2 requests were sent to oldschool\.runescape\.wiki/);
  });

  it('fetch-3a: the first asks for the 32 titles of the plan with content', async () => {
    const wiki = wikiWith();
    await run(network(wiki));

    expect(TITLES).toEqual(Q1_TITLES);
    expect(TITLES).toHaveLength(32);
    expect(new Set(TITLES).size).toBe(32);
    expect(wiki.pageRequests()).toEqual([{ content: true, titles: Q1_TITLES }]);
    expect(wiki.urls[0]).toContain('rvprop=content%7Ctimestamp%7Cids');
    expect(wiki.urls[0]).toContain('redirects=1');

    // They are the items of the condition rows that hang on the monster or on the place (rows 9
    // to 14, then 8, then the Salve amulets of row 3) and the two bosses of task 4. The Purging
    // staff was asked for with row 10 and left out of it once its page was read (task 3 rule 10).
    const { rows } = readTables().itemConditions;
    const itemsOf = (...ids) => ids.flatMap((id) => rows.find((row) => row.id === id).items);
    expect(TITLES).toEqual([...itemsOf(9, 10), 'Purging staff', ...itemsOf(11, 12, 13, 14, 8, 3), 'Artio', "Calvar'ion"]);
  });

  it('fetch-3a: the second is the monster request of the loader, with the field attribute', async () => {
    const wiki = wikiWith();
    await run(network(wiki));

    expect(wiki.bucketQueries()).toHaveLength(1);
    expect(wiki.bucketQueries()[0]).toMatch(/^bucket\('infobox_monster'\)\.select\(.*'attribute'\)\.limit\(5000\)\.run\(\)$/);
    // The loader's request with the attribute and without the attack fields of the prayer rulings:
    // its second, after a refusal of the first, taken from a load that then fails for want of rows.
    const loaderWiki = fakeWiki({ buckets: { infobox_monster: [] }, refuse: ['attack_style'], others: Object.fromEntries(MONSTERS_URLS.map((url) => [url, new Error('none')])) });
    await loadMonsters(loaderWiki.http, {}).catch(() => {});
    expect(wiki.bucketQueries()[0]).toBe(loaderWiki.bucketQueries()[1]);
  });

  it('fetch-3a: writes both answers and refuses to overwrite one', async () => {
    // One title leads to a page of another name, as a redirect of the wiki does.
    const wiki = wikiWith({ redirects: { Artio: 'Callisto' } });
    const log = vi.fn();
    const result = await run(network(wiki), { log });

    expect(result).toEqual({ requests: 2, written: [FILES.pages, FILES.monsters], kept: [], failed: null });
    expect((await readdir(dataDir())).sort()).toEqual(['bane_0.json', 'mon_attr.json']);
    // The answers as the wiki sent them: scripts/data/saved.mjs unwraps them like any saved answer.
    const pages = JSON.parse(readFileSync(fileOf('pages'), 'utf8'));
    expect(pages.query.pages).toHaveLength(32);
    const [lance] = pages.query.pages;
    expect(lance).toMatchObject({ title: 'Dragon hunter lance', revisions: [{ revid: 7000, timestamp: '2026-10-14T08:00:00Z' }] });
    expect(lance.revisions[0].slots.main.content).toBe("The '''Dragon hunter lance''' is on this page.");
    expect(pages.query.redirects).toEqual([{ from: 'Artio', to: 'Callisto' }]);
    // The page the redirect led to is one the stand-in does not have.
    expect(log.mock.calls.map(([line]) => line).join('\n')).toMatch(/32 titles asked, 31 with text[^\n]*\n[^\n]*without a page: Artio/);
    const bucket = JSON.parse(readFileSync(fileOf('monsters'), 'utf8'));
    expect(bucket.bucket).toHaveLength(3200);
    expect(bucket.bucket.filter((row) => Array.isArray(row.attribute))).toHaveLength(800);
    expect(readFileSync(fileOf('pages'), 'utf8')).toBe(JSON.stringify(wiki.answer(wiki.urls[0])));

    // A second run finds both files: it asks for nothing and changes nothing.
    const before = [readFileSync(fileOf('pages'), 'utf8'), readFileSync(fileOf('monsters'), 'utf8')];
    const again = network(wikiWith({ buckets: { infobox_monster: monsters(3300) } }));
    const secondLog = vi.fn();
    expect(await run(again, { log: secondLog })).toEqual({ requests: 0, written: [], kept: [FILES.pages, FILES.monsters], failed: null });
    expect(again).not.toHaveBeenCalled();
    expect([readFileSync(fileOf('pages'), 'utf8'), readFileSync(fileOf('monsters'), 'utf8')]).toEqual(before);
    expect(secondLog.mock.calls.map(([line]) => line).join('\n')).toMatch(/exists/);

    // A file that is there is never written over, whatever it holds: only the other is asked for.
    await rm(fileOf('monsters'));
    await writeFile(fileOf('pages'), 'kept as it is');
    const third = network(wikiWith());
    expect(await run(third)).toEqual({ requests: 1, written: [FILES.monsters], kept: [FILES.pages], failed: null });
    expect(third).toHaveBeenCalledTimes(1);
    expect(new URL(third.mock.calls[0][0]).searchParams.get('action')).toBe('bucket');
    expect(readFileSync(fileOf('pages'), 'utf8')).toBe('kept as it is');
    expect(JSON.parse(readFileSync(fileOf('monsters'), 'utf8')).bucket).toHaveLength(3200);
  });

  it('fetch-3a: says which titles came without a page, and still keeps the answer', async () => {
    const wiki = wikiWith({ pages: Q1_TITLES.slice(0, 30).map((title, i) => ({ title, revid: i + 1, timestamp: '2026-10-14T08:00:00Z', content: 'text' })) });
    const log = vi.fn();

    const result = await run(network(wiki), { log });

    expect(result).toMatchObject({ requests: 2, written: [FILES.pages, FILES.monsters], failed: null });
    const printed = log.mock.calls.map(([line]) => line).join('\n');
    expect(printed).toMatch(/32 titles asked, 30 with text/);
    expect(printed).toMatch(/without a page: Artio, Calvar'ion/);
  });

  it('fetch-3a: stops at a request that failed and writes nothing for it', async () => {
    // The first request fails on the way: the second is not sent.
    const down = network(wikiWith(), { failAt: [1] });
    const first = await run(down);
    expect(down).toHaveBeenCalledTimes(1);
    expect(first).toMatchObject({ requests: 1, written: [], kept: [] });
    expect(first.failed).toMatch(/item pages/);
    expect(await readdir(dataDir())).toEqual([]);

    // The wiki refuses the bucket query: the pages are kept, and nothing is asked in its place.
    const refusing = network(wikiWith({ refuse: ['attribute'] }));
    const second = await run(refusing);
    expect(refusing).toHaveBeenCalledTimes(2);
    expect(second).toMatchObject({ requests: 2, written: [FILES.pages] });
    expect(second.failed).toMatch(/infobox_monster/);
    // No message repeats what the wiki sent.
    expect(second.failed).not.toMatch(/nil value|Bucket'/);
    expect(await readdir(dataDir())).toEqual(['bane_0.json']);
  });

  it('fetch-3a: an answer that is not what was asked for is not saved', async () => {
    // Too few rows, and rows that all come without the field: neither is the bucket with attributes.
    for (const rows of [monsters(120), monsters(3200, false)]) {
      const fetchImpl = network(wikiWith({ buckets: { infobox_monster: rows } }));
      const result = await run(fetchImpl);
      expect(result.failed).toMatch(/infobox_monster/);
      expect(existsSync(fileOf('monsters'))).toBe(false);
      await rm(fileOf('pages'));
    }
    // An answer without a single page text.
    const empty = network(wikiWith({ pages: [] }));
    const result = await run(empty);
    expect(result).toMatchObject({ requests: 1, written: [] });
    expect(result.failed).toMatch(/item pages/);
    expect(empty).toHaveBeenCalledTimes(1);
  });

  it('fetch-3a: never sends a third request', async () => {
    // The wiki cuts the page answer off and says how to ask for the rest. That would be a
    // second request for the pages: it is not sent, and nothing more is asked.
    const cut = network(wikiWith(), { change: (answer, call) => (call === 1 ? { ...answer, continue: { rvcontinue: '10|20', continue: '||' } } : answer) });
    const result = await run(cut);

    expect(cut).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ requests: 1, written: [] });
    expect(result.failed).toMatch(/one request/);
    expect(await readdir(dataDir())).toEqual([]);
  });

  it('fetch-3a: refuses a folder that is not the copy of the saved data', async () => {
    const fetchImpl = network(wikiWith());
    const elsewhere = path.join(root, 'no-such-copy');

    await expect(fetch3a({ root: elsewhere, yes: true, fetchImpl, log: () => {} })).rejects.toThrow(/stage-3a/);
    await expect(fetch3a({ root: elsewhere, yes: false, fetchImpl, log: () => {} })).rejects.toThrow(/stage-3a/);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(existsSync(elsewhere)).toBe(false);
  });
});
