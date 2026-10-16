// scripts/data/fetch-sets.mjs: the requests of the set alternative plan (section 2.3). R1 was sent
// by the scout on 2026-10-15 and is imported, not sent again; R2, the same request, is sent only
// where R1 cannot be imported, and only with --yes. At most 2 requests to the wiki over every run.
// Here the script runs against a stand-in for fetch and writes into a temp folder. Nothing in this
// file reaches the network.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUDGET, FOLDER, LOG_FILE, PAGES_FILE, R1_REVISIONS, R1_TITLES, USER_AGENT, fetchSets, fetchSetsArgs, readLogLine, wikiRequests,
} from '../../scripts/data/fetch-sets.mjs';
import { pagesUrl } from '../../src/main/wiki/api.js';

// The fifteen titles of R1 as section 2.3 of the plan writes them out, in its order.
const PLAN_R1 = [
  "Inquisitor's armour", 'Justiciar armour', 'Blood moon armour', 'Blue moon armour', 'Eclipse moon armour', 'Berserker necklace', 'Amulet of the damned',
  'Obsidian armour', 'Elite Void Knight equipment', 'Oathplate armour', 'Torva armour', 'Virtus robes', 'Sunfire fanatic armour', 'Bloodbark armour', "Inquisitor's mace",
];
// The titles the wiki led four of them to (the scout's answer).
const REDIRECTS = [
  { from: 'Amulet of the damned', to: 'Amulet of the Damned' },
  { from: 'Eclipse moon armour', to: 'Eclipse Moon armour' },
  { from: 'Blue moon armour', to: 'Blue Moon armour' },
  { from: 'Blood moon armour', to: 'Blood Moon armour' },
];
const answeredTitle = (title) => REDIRECTS.find((step) => step.from === title)?.to ?? title;
// The scout's request, with its parameters in the order the scout wrote them.
const SCOUT_URL = `https://oldschool.runescape.wiki/api.php?action=query&format=json&formatversion=2&redirects=1&prop=revisions&rvprop=content%7Cids%7Ctimestamp&rvslots=main&titles=${PLAN_R1.map(encodeURIComponent).join('%7C')}`;

// An answer in the shape of the scout's: every title with its revision of 2.3 and invented text.
function answerOf(titles = PLAN_R1, { revision = (title) => R1_REVISIONS[title] } = {}) {
  return {
    batchcomplete: true,
    query: {
      redirects: REDIRECTS.filter((step) => titles.includes(step.from)),
      pages: titles.map(answeredTitle).map((title, i) => ({
        pageid: 100 + i, ns: 0, title,
        revisions: [{ revid: revision(title), parentid: 1, timestamp: '2026-10-01T00:00:00Z', slots: { main: { contentmodel: 'wikitext', contentformat: 'text/x-wiki', content: `The '''${title}''' page.` } } }],
      })),
    },
  };
}
const logLineOf = (body, { url = SCOUT_URL, status = 200, bytes = Buffer.byteLength(body) } = {}) => `2026-10-15T20:28:36Z GET ${url} bytes=${bytes} status=${status}\n`;

// Node's fetch, played by a stand-in for the wiki's API.
function network(answer = answerOf(), { status = 200 } = {}) {
  return vi.fn(async () => new Response(JSON.stringify(answer), { status, headers: { 'content-type': 'application/json' } }));
}

describe('fetch-sets', () => {
  let root = null;
  let scratch = null;
  const fileOf = (name) => path.join(root, name);
  const logOf = () => JSON.parse(readFileSync(fileOf(LOG_FILE), 'utf8'));
  const printedBy = (log) => log.mock.calls.map(([line]) => line).join('\n');
  // The scout's two files, written into a scratch folder of their own, a pair of files each call.
  let pairs = 0;
  const scoutFiles = async (body, line = logLineOf(body)) => {
    pairs += 1;
    const files = { answer: path.join(scratch, `setpages_${pairs}.json`), log: path.join(scratch, `requests_${pairs}.log`) };
    await writeFile(files.answer, body);
    await writeFile(files.log, line);
    return files;
  };
  const run = (options) => fetchSets({ root, log: () => {}, now: () => new Date('2026-10-16T09:00:00Z'), ...options });
  const entry = (by, i = 0) => ({ request: `R${i + 1}`, file: PAGES_FILE, part: 1, url: SCOUT_URL, titles: PLAN_R1, status: 200, bytes: 10, at: '2026-10-15T20:28:36Z', host: 'oldschool.runescape.wiki', by });

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'gearscape-sets-'));
    scratch = await mkdtemp(path.join(os.tmpdir(), 'gearscape-sets-scout-'));
    await mkdir(fileOf(FOLDER), { recursive: true });
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(scratch, { recursive: true, force: true });
  });

  it('fetchSets: the titles, revisions and budget of section 2.3', () => {
    expect(R1_TITLES).toEqual(PLAN_R1);
    expect(BUDGET).toBe(2);
    expect(USER_AGENT).toBe('GearScape/2.0 (OSRS account helper; dev)');
    // The brief of 2026-10-16 names the folder set-alternative of the saved data (problem P2).
    expect([FOLDER, LOG_FILE, PAGES_FILE]).toEqual(['set-alternative/data', 'set-alternative/data/requests.json', 'set-alternative/data/pages_0.json']);
    // By the title the wiki answered with: four of the fifteen were redirected.
    expect(R1_REVISIONS).toEqual({
      'Berserker necklace': 15182894, 'Amulet of the Damned': 15322522, 'Elite Void Knight equipment': 15364065, 'Obsidian armour': 15161777,
      'Justiciar armour': 15317857, 'Bloodbark armour': 15340143, "Inquisitor's armour": 15272741, "Inquisitor's mace": 15317314, 'Virtus robes': 15315044,
      'Torva armour': 15208294, 'Sunfire fanatic armour': 14911113, 'Blood Moon armour': 15353080, 'Blue Moon armour': 15347382, 'Eclipse Moon armour': 15347390,
      'Oathplate armour': 15363591,
    });
  });

  it('fetchSets: sends nothing without --yes', async () => {
    const fetchImpl = network();
    const log = vi.fn();
    const result = await run({ yes: false, fetchImpl, log });

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result).toMatchObject({ requests: 0, written: [], failed: null });
    expect(existsSync(fileOf(LOG_FILE))).toBe(false);
    expect(existsSync(fileOf(PAGES_FILE))).toBe(false);
    const printed = printedBy(log);
    expect(printed).toContain(`R2: 15 titles (Inquisitor's armour … Inquisitor's mace), the text of each page (action=query, prop=revisions, rvprop=content|ids|timestamp, rvslots=main, redirects=1) → ${PAGES_FILE}`);
    expect(printed).toContain('1 wiki request would be sent; the log holds 0 of the 2 the plan allows.');
    expect(printed).toContain('nothing was sent. Run again with --yes to send R2 to oldschool.runescape.wiki, or import R1 with --import and --log.');
  });

  it("fetchSets: imports the scout's answer and logs it as by scout", async () => {
    const body = JSON.stringify(answerOf());
    const fetchImpl = network();
    const result = await run({ importFiles: await scoutFiles(body), fetchImpl });

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result).toMatchObject({ requests: 0, written: [PAGES_FILE], failed: null, counts: { all: 1, byWho: { scout: 1 } } });
    // The answer as the wiki sent it, byte for byte.
    expect(readFileSync(fileOf(PAGES_FILE), 'utf8')).toBe(body);
    expect(logOf()).toEqual([{
      request: 'R1', file: PAGES_FILE, part: 1, url: SCOUT_URL, titles: PLAN_R1, status: 200, bytes: Buffer.byteLength(body), at: '2026-10-15T20:28:36Z',
      host: 'oldschool.runescape.wiki', by: 'scout',
    }]);

    // A second import keeps what is there and logs nothing again.
    const again = await run({ importFiles: await scoutFiles(body), fetchImpl });
    expect(again).toMatchObject({ written: [], kept: [PAGES_FILE], failed: null });
    expect(logOf()).toHaveLength(1);
    // Nor is R2 sent once R1 is saved.
    const sent = await run({ yes: true, fetchImpl });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(sent).toMatchObject({ requests: 0, kept: [PAGES_FILE], failed: null });
  });

  it('fetchSets: refuses an answer that lacks a title', async () => {
    const lacking = JSON.stringify(answerOf(PLAN_R1.filter((title) => title !== 'Torva armour')));
    const result = await run({ importFiles: await scoutFiles(lacking) });

    expect(result.failed).toBe(`${PAGES_FILE}: R1: the answer holds neither a page nor "missing" for Torva armour; it is not imported`);
    expect(existsSync(fileOf(PAGES_FILE))).toBe(false);
    expect(existsSync(fileOf(LOG_FILE))).toBe(false);

    // Nor a page at a revision other than the scout's, an answer whose size is not the logged one,
    // a log line of another request, or one the wiki answered with an error status.
    const body = JSON.stringify(answerOf());
    const older = JSON.stringify(answerOf(PLAN_R1, { revision: (title) => (title === 'Torva armour' ? 15000000 : R1_REVISIONS[title]) }));
    for (const [files, failed] of [
      [await scoutFiles(older), 'R1: "Torva armour" is at revision 15000000 in the answer, not 15208294'],
      [await scoutFiles(body, logLineOf(body, { bytes: 85582 })), `R1: the answer has ${Buffer.byteLength(body)} bytes, the log line says 85582`],
      [await scoutFiles(body, logLineOf(body, { url: SCOUT_URL.replace('Torva', 'Torag') })), 'R1: the log line is no request of R1'],
      [await scoutFiles(body, logLineOf(body, { status: 500 })), 'R1: the log line says HTTP 500'],
      [await scoutFiles(body, 'GET somewhere\n'), 'R1: the log line is no line of the scout\'s log ("<time> GET <url> bytes=<n> status=<n>")'],
    ]) {
      expect((await run({ importFiles: files })).failed, failed).toBe(`${PAGES_FILE}: ${failed}`);
      expect(existsSync(fileOf(PAGES_FILE))).toBe(false);
    }
  });

  it('fetchSets: sends R2 once with --yes where R1 was not imported, and logs it by fetch-sets', async () => {
    const fetchImpl = network();
    const result = await run({ yes: true, fetchImpl });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(pagesUrl(PLAN_R1, { content: true }));
    expect(init.headers).toEqual({ 'User-Agent': USER_AGENT, Accept: 'application/json' });
    expect(result).toMatchObject({ requests: 1, written: [PAGES_FILE], failed: null, counts: { all: 1, byWho: { 'fetch-sets': 1 } } });
    const [logged] = logOf();
    expect(logged).toMatchObject({ request: 'R2', file: PAGES_FILE, part: 1, url, titles: PLAN_R1, status: 200, at: '2026-10-16T09:00:00.000Z', host: 'oldschool.runescape.wiki', by: 'fetch-sets' });
    expect(logged.bytes).toBe(Buffer.byteLength(readFileSync(fileOf(PAGES_FILE), 'utf8')));
  });

  it('fetchSets: refuses a third request', async () => {
    await writeFile(fileOf(LOG_FILE), JSON.stringify([entry('scout', 0), entry('fetch-sets', 1)]));
    const fetchImpl = network();

    const sent = await run({ yes: true, fetchImpl });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(sent.failed).toBe(`${PAGES_FILE}: not sent: the log holds 2 wiki requests, the 2 the plan allows`);
    // An import is a request of the budget as well.
    const body = JSON.stringify(answerOf());
    const imported = await run({ importFiles: await scoutFiles(body) });
    expect(imported.failed).toBe(`${PAGES_FILE}: not imported: the log holds 2 wiki requests, the 2 the plan allows`);
    expect(existsSync(fileOf(PAGES_FILE))).toBe(false);
    expect(logOf()).toHaveLength(2);
    expect(wikiRequests(logOf())).toEqual({ all: 2, byWho: { scout: 1, 'fetch-sets': 1 } });
  });

  it('fetchSets: an answer the wiki cut off or refused is not written, and its request still counts', async () => {
    const cut = { ...answerOf(), batchcomplete: undefined, continue: { rvcontinue: '1|main', continue: '||' } };
    const result = await run({ yes: true, fetchImpl: network(cut) });
    expect(result.failed).toBe(`${PAGES_FILE}: R2: the wiki sent only a part of the answer; its continuation would be a third request, so nothing is written`);
    expect(existsSync(fileOf(PAGES_FILE))).toBe(false);
    expect(logOf()).toHaveLength(1);

    // The second request of the budget: then nothing more may be sent.
    const refused = await run({ yes: true, fetchImpl: network({ error: { code: 'ratelimited' } }) });
    expect(refused.failed).toBe(`${PAGES_FILE}: R2: oldschool.runescape.wiki refused the request`);
    expect(logOf()).toHaveLength(2);
    const fetchImpl = network();
    expect((await run({ yes: true, fetchImpl })).failed).toMatch(/not sent: the log holds 2 wiki requests/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fetchSets: refuses a root without the folder of section 2.3', async () => {
    await rm(fileOf(FOLDER), { recursive: true, force: true });
    await expect(run({ yes: false })).rejects.toThrow(/set-alternative[\\/]data is missing/);
  });

  it('fetchSets: reads its arguments and the scout\'s log line', () => {
    expect(fetchSetsArgs(['--saved', 'D:\\saved'])).toEqual({ saved: 'D:\\saved', importFiles: null, yes: false });
    expect(fetchSetsArgs(['--saved', 'D:\\saved', '--yes'])).toEqual({ saved: 'D:\\saved', importFiles: null, yes: true });
    expect(fetchSetsArgs(['--import', 'a.json', '--saved', 'D:\\saved', '--log', 'r.log'])).toEqual({ saved: 'D:\\saved', importFiles: { answer: 'a.json', log: 'r.log' }, yes: false });
    expect(() => fetchSetsArgs(['--saved', 'D:\\saved', '--import', 'a.json'])).toThrow(/--import and --log go together/);
    expect(() => fetchSetsArgs(['--saved', 'D:\\saved', '--import', 'a.json', '--log', 'r.log', '--yes'])).toThrow(/--import sends nothing/);
    expect(() => fetchSetsArgs(['--saved', 'D:\\saved', '--online'])).toThrow(/unknown argument: --online/);
    expect(() => fetchSetsArgs(['--saved', 'C:\\Users\\someone\\.runelite'])).toThrow(/\.runelite/);

    expect(readLogLine(logLineOf('{}'))).toEqual({ at: '2026-10-15T20:28:36Z', method: 'GET', url: SCOUT_URL, bytes: 2, status: 200 });
    expect(readLogLine('one\ntwo\n')).toBeNull();
  });
});
