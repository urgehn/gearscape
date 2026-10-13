// The dry run (scripts/dry-run.mjs): its arguments, its report, what makes it fail, and that it
// stays offline. The run itself goes over the saved wiki data, which no test reads; here it is
// run over the test fixtures in a temp folder, and the probe against a stand-in for fetch.
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { datasetValues, writeDatasetCache } from '../../scripts/data/seed-cache.mjs';
import {
  BUDGETS_MS,
  PROBE_USER_AGENT,
  STAFF_PAIRS,
  dryRunArgs,
  dryRunReport,
  dryRunVerdict,
  measureDryRun,
  offlineNetwork,
  runProbe,
  syntheticAccount,
} from '../../scripts/dry-run.mjs';
import { fixtureRaw } from '../../scripts/smoke-profile.mjs';
import { MONSTERS_URLS, loadMonsters } from '../../src/main/wiki/monsters.js';
import { REASON_CODES } from '../../src/shared/setup/reasons.js';
import * as fx from '../shared/setup/data.js';
import { fakeWiki } from '../main/wiki/fakeWiki.js';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/dry-run.mjs');
const LINE = /^[A-Za-z][A-Za-z0-9 ._()-]*: -?\d+(\.\d+)?$/;

// The figures of a run that passes: the saved data as the amendment counted it, every boss
// listed, nothing thrown, nothing asked for, every time inside its budget.
const clean = () => ({
  datasets: {
    mapping: 4500, prices: 4200, equipment: 5400, aliases: 850, 'gear-tables': 155, 'item-index': 15663, monsters: 3275,
    'boss-pages': 2, 'money-making': 642, 'combat-achievements': 655, 'slayer-tasks': 85,
  },
  pages: { aligned: 155, stale: 0, bucketOnly: 0 },
  bosses: { catalogue: 71, problems: 1, rows: 71, withSetup: 67, errors: 0 },
  states: { ready: 20, caution: 21, unknown: 18, locked: 12 },
  variants: 320,
  setups: { built: 640, threw: 0 },
  inventories: { annotated: 500, notAnnotated: 0 },
  reasons: { WIKI_RANK: 4000, FILL_STAT: 300, BANK_AGE: 640 },
  textNames: 28,
  staff: STAFF_PAIRS.map(({ above, below }) => ({ above, below })),
  violations: 0,
  requests: 0,
  ms: { datasetBuild: 400.2, coldList: 61.5, warmList: 0.4, resyncList: 0.3, slowestSetup: 4.4, longestStretch: 36 },
});
const withChange = (change) => {
  const stats = clean();
  change(stats);
  return stats;
};

describe('dry run', () => {
  let dir = null;

  afterEach(async () => {
    if (dir !== null) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  it('the report has only labels and numbers', () => {
    const lines = dryRunReport(clean());

    for (const line of lines) expect(line).toMatch(LINE);
    // Every figure the run gathers is on a line of its own.
    expect(lines).toContain('dataset gear-tables: 155');
    expect(lines).toContain('dataset slayer-tasks: 85');
    expect(lines).toContain('pages aligned: 155');
    expect(lines).toContain('pages stale: 0');
    expect(lines).toContain('pages with bucket rows only: 0');
    expect(lines).toContain('bosses in the catalogue: 71');
    expect(lines).toContain('bosses with a setup: 67');
    expect(lines).toContain('bosses left out by an error: 0');
    expect(lines).toContain('variants: 320');
    expect(lines).toContain('rows ready: 20');
    expect(lines).toContain('rows locked: 12');
    expect(lines).toContain('setups built: 640');
    expect(lines).toContain('setups whose build threw: 0');
    expect(lines).toContain('reasons WIKI_RANK: 4000');
    expect(lines).toContain('inventories annotated: 500');
    expect(lines).toContain('inventories not annotated: 0');
    expect(lines).toContain('wiki names that stayed text: 28');
    expect(lines).toContain('staff 1 (Tumekens shadow) above staff 2 (Eye of Ayak): 25');
    expect(lines).toContain('staff 2 (Eye of Ayak) above staff 1 (Tumekens shadow): 3');
    expect(lines).toContain('staff 5 (Trident of the Seas) above staff 6 (Warped sceptre): 15');
    expect(lines).toContain('invariant violations: 0');
    expect(lines).toContain('requests attempted: 0');
    expect(lines).toContain('ms dataset-only build: 400.2');
    expect(lines).toContain('ms list after a new revision with the same data: 0.3');
    expect(lines).toContain('ms longest stretch between two yields: 36');
    // 11 datasets, 3 page counts, 5 boss counts, 4 states, 1 variants, 2 setups, 3 reasons,
    // 2 inventories, 1 names, 10 staff counts, 2 checks, 6 times.
    expect(lines).toHaveLength(50);
  });

  it('the report shows a figure that is not known as -1, never as a made-up count', () => {
    const lines = dryRunReport(withChange((stats) => {
      stats.ms.coldList = null;
      stats.datasets.prices = null;
    }));

    for (const line of lines) expect(line).toMatch(LINE);
    expect(lines).toContain('ms cold list: -1');
    expect(lines).toContain('dataset prices: -1');
  });

  it('the report sorts the reasons by code and keeps a label inside what a line may hold', () => {
    const lines = dryRunReport(withChange((stats) => {
      stats.reasons = { WIKI_RANK: 2, "odd code's": 1, ALTERNATIVE: 3 };
    }));

    for (const line of lines) expect(line).toMatch(LINE);
    expect(lines.filter((line) => line.startsWith('reasons '))).toEqual(['reasons ALTERNATIVE: 3', 'reasons WIKI_RANK: 2', 'reasons odd codes: 1']);
  });

  it('refuses an account path inside .runelite', () => {
    expect(() => dryRunArgs(['--saved', 'x', '--account', 'C:\\Users\\someone\\.runelite\\profiles2\\default.properties'])).toThrow(/\.runelite/);
    expect(() => dryRunArgs(['--saved', 'x', '--account', '/home/someone/.RuneLite/account.json'])).toThrow(/\.runelite/);
    expect(() => dryRunArgs(['--saved', 'C:\\Users\\someone\\.runelite'])).toThrow(/\.runelite/);
    expect(() => dryRunArgs(['--saved', 'x', '--cache', 'D:\\.runelite\\cache'])).toThrow(/\.runelite/);

    expect(dryRunArgs(['--saved', 'x', '--account', 'D:\\snapshots\\account.json'])).toMatchObject({ account: 'D:\\snapshots\\account.json', bank: null });
  });

  it('reads its arguments and throws on a bad one', () => {
    expect(dryRunArgs(['--saved', 'D:\\saved'])).toEqual({
      saved: 'D:\\saved',
      cache: path.join(os.tmpdir(), 'gearscape-dry-run-cache'),
      bank: 'mid',
      account: null,
      probe: false,
    });
    expect(dryRunArgs(['--bank', 'late', '--saved', 'D:\\saved', '--cache', 'D:\\cache', '--probe'])).toEqual({
      saved: 'D:\\saved', cache: 'D:\\cache', bank: 'late', account: null, probe: true,
    });
    for (const bank of ['early', 'mid', 'late', 'edge']) expect(dryRunArgs(['--saved', 'x', '--bank', bank]).bank).toBe(bank);

    expect(() => dryRunArgs([])).toThrow(/--saved/);
    expect(() => dryRunArgs(['--saved'])).toThrow(/--saved/);
    expect(() => dryRunArgs(['--saved', 'x', '--bank', 'rich'])).toThrow(/--bank/);
    expect(() => dryRunArgs(['--saved', 'x', '--bank'])).toThrow(/--bank/);
    expect(() => dryRunArgs(['--saved', 'x', '--cache', '--probe'])).toThrow(/--cache/);
    expect(() => dryRunArgs(['--saved', 'x', '--bank', 'mid', '--account', 'a.json'])).toThrow(/--bank or --account/);
    expect(() => dryRunArgs(['--saved', 'x', '--online'])).toThrow(/--online/);
    expect(() => dryRunArgs(['--saved', 'x', 'stray'])).toThrow(/stray/);
  });

  it('is offline unless --probe is given', async () => {
    expect(dryRunArgs(['--saved', 'x']).probe).toBe(false);
    expect(dryRunArgs(['--saved', 'x', '--probe']).probe).toBe(true);
    expect(() => dryRunArgs(['--probe'])).toThrow(/--saved/);

    // The network the run hands its datasets: every request fails, and is counted.
    const network = offlineNetwork();
    await expect(network.fetchImpl('https://oldschool.runescape.wiki/api.php')).rejects.toThrow('the dry run is offline');
    await expect(network.fetchImpl('https://prices.runescape.wiki/api/v2/osrs/latest', {})).rejects.toThrow('the dry run is offline');
    expect(network.attempted()).toBe(2);

    // In the source, the network's own fetch is named in one place only: the function that
    // --probe runs. Comments are left out, as a word in a comment asks for nothing.
    const code = readFileSync(SCRIPT, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const from = code.indexOf('export async function runProbe(');
    const to = code.indexOf('\n}\n', from);
    expect(from).toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);
    expect(code.slice(from, to)).toMatch(/\bfetch\b/);
    expect(code.slice(0, from) + code.slice(to)).not.toMatch(/\bfetch\b/);
    // And nothing but the probe argument leads there.
    expect(code.match(/\brunProbe\(/g)).toHaveLength(2);
    expect(code).toMatch(/if \(args\.probe\) [^\n]*runProbe\(/);
    // No other way out of the process either.
    expect(code).not.toMatch(/\b(?:XMLHttpRequest|WebSocket|node:https?|node:net|node:dgram|child_process)\b/);
  });

  it('the report carries what makes the run fail', () => {
    expect(dryRunVerdict(clean())).toEqual([]);

    const failing = [
      [(stats) => { stats.bosses.errors = 1; stats.bosses.rows = 70; }, /1 boss(es)? (was|were) left out/],
      [(stats) => { stats.setups.threw = 1; }, /1 setup(s)? could not be built/],
      [(stats) => { stats.requests = 1; }, /1 request(s)? (was|were) attempted/],
      [(stats) => { stats.staff[0] = { above: 3, below: 25 }; }, /staff 1 .* reversed/],
      [(stats) => { stats.ms.resyncList = 300; }, /new revision with the same data took 300 ms, the budget is 50/],
      [(stats) => { stats.violations = 2; }, /2 invariant violations/],
    ];
    for (const [change, message] of failing) {
      const verdict = dryRunVerdict(withChange(change));
      expect(verdict.some((line) => message.test(line)), String(message)).toBe(true);
    }
  });

  it('fails on a catalogue or a list that is short of the 71 bosses', () => {
    expect(dryRunVerdict(withChange((stats) => { stats.bosses.catalogue = 70; }))).toEqual(['the catalogue has 70 bosses, expected 71']);
    expect(dryRunVerdict(withChange((stats) => { stats.bosses.rows = 70; }))).toEqual(['the list has 70 rows, expected 71']);
  });

  it('allows a staff count three off the amendment and no more', () => {
    // 35 where the amendment has 32: the three plain links the cell parser reads (plan D21).
    expect(dryRunVerdict(withChange((stats) => { stats.staff[2].above = 35; }))).toEqual([]);
    expect(dryRunVerdict(withChange((stats) => { stats.staff[2].above = 36; }))).toHaveLength(1);
    expect(dryRunVerdict(withChange((stats) => { stats.staff[3].below = 5; }))).toHaveLength(1);
    // A pair the data does not hold at all counts 0 to 0.
    expect(dryRunVerdict(withChange((stats) => { stats.staff[4] = { above: 0, below: 0 }; }))).toHaveLength(1);
    expect(STAFF_PAIRS.map(({ above, below }) => [above, below])).toEqual([[25, 3], [42, 0], [32, 0], [24, 1], [15, 0]]);
  });

  it('fails on each budget, at its own figure', () => {
    expect(BUDGETS_MS).toEqual({ longestStretch: 50, coldList: 2000, warmList: 50, resyncList: 50, slowestSetup: 100 });
    for (const [key, budget] of Object.entries(BUDGETS_MS)) {
      expect(dryRunVerdict(withChange((stats) => { stats.ms[key] = budget; })), key).toEqual([]);
      expect(dryRunVerdict(withChange((stats) => { stats.ms[key] = budget + 0.1; })), key).toHaveLength(1);
      // A time that was not taken is not a time inside the budget.
      expect(dryRunVerdict(withChange((stats) => { stats.ms[key] = null; })), key).toHaveLength(1);
    }
    // The dataset-only build has no budget of its own.
    expect(dryRunVerdict(withChange((stats) => { stats.ms.datasetBuild = 60000; }))).toEqual([]);
  });

  it('builds a synthetic account that is no stored one', () => {
    const account = syntheticAccount('mid', fx.FIXTURE_NOW);

    expect(account).toMatchObject({ id: 'rsn:test main', rsn: 'Test Main', mode: 'main', revision: 1 });
    expect(account.sections.bank.value.items).toEqual(fx.bank('mid'));
    expect(Object.keys(account.sections).sort()).toEqual(['bank', 'quests', 'skills', 'slayer']);
  });

  it('measures a seeded cache without a request', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-dry-run-test-'));
    await writeDatasetCache(dir, await datasetValues(fixtureRaw(), { slices: true }), Date.now());

    const { stats, problems } = await measureDryRun({ cache: dir, account: syntheticAccount('mid', Date.now()), tables: fx.tables() });

    expect(problems).toEqual([]);
    expect(stats.requests).toBe(0);
    expect(stats.violations).toBe(0);
    expect(stats.datasets).toMatchObject({ 'gear-tables': 12, 'boss-pages': 2, equipment: fx.equipment().length, 'item-index': fx.itemRows().length });
    // The Slayer task pages are counted by the titles of the wiki's list, with or without a text.
    expect(stats.datasets['slayer-tasks']).toBe(85);
    expect(Object.keys(stats.datasets)).toHaveLength(11);
    expect(stats.pages).toEqual({ aligned: 12, stale: 0, bucketOnly: 0 });
    // The boss table has 71 rows; 11 of them stand on a golden page.
    expect(stats.bosses).toMatchObject({ catalogue: 71, rows: 71, withSetup: 11, errors: 0 });
    expect(Object.values(stats.states).reduce((sum, count) => sum + count, 0)).toBe(71);
    expect(Object.keys(stats.states)).toEqual(['ready', 'caution', 'unknown', 'locked']);
    // Every variant of every boss in both modes, and none of them threw.
    expect(stats.variants).toBe(fx.catalogue().bosses.reduce((sum, boss) => sum + (boss.activity?.variants.length ?? 0), 0));
    expect(stats.setups).toEqual({ built: stats.variants * 2, threw: 0 });
    expect(stats.inventories.annotated).toBeGreaterThan(0);
    expect(stats.inventories.notAnnotated).toBe(0);
    expect(stats.textNames).toBe(new Set(fx.catalogue().bosses.flatMap((boss) => boss.activity?.unresolved ?? [])).size);
    expect(stats.staff).toHaveLength(5);
    for (const code of Object.keys(stats.reasons)) expect(Object.hasOwn(REASON_CODES, code), code).toBe(true);
    expect(stats.reasons.WIKI_RANK).toBeGreaterThan(0);
    // Every time was taken. How long each was is the machine's business, not this test's.
    expect(Object.keys(stats.ms)).toEqual(['datasetBuild', 'coldList', 'warmList', 'resyncList', 'slowestSetup', 'longestStretch']);
    for (const value of Object.values(stats.ms)) expect(value).toBeGreaterThanOrEqual(0);
    expect(stats.ms.longestStretch).toBeGreaterThan(0);

    for (const line of dryRunReport(stats)) expect(line).toMatch(LINE);
    // Nothing in the report but the fixtures' counts: no name of the account.
    expect(dryRunReport(stats).join('\n')).not.toMatch(/Test Main|rsn:/i);
  });

  it('counts a request the datasets try, and the verdict fails on it', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-dry-run-test-'));
    const values = await datasetValues(fixtureRaw(), { slices: true });
    // Prices that are a day old: the registry asks for new ones.
    await writeDatasetCache(dir, values, Date.now() - 24 * 60 * 60 * 1000 - 1000);

    const { stats } = await measureDryRun({ cache: dir, account: syntheticAccount('mid', Date.now()), tables: fx.tables() });

    expect(stats.requests).toBeGreaterThan(0);
    expect(dryRunVerdict(stats).some((line) => /attempted/.test(line))).toBe(true);
  });
});

describe('dry run probe', () => {
  const TITLES = Array.from({ length: 60 }, (_, i) => `Boss ${i + 1}/Strategies`);
  const monsters = (count, withAttribute = true) => Array.from({ length: count }, (_, i) => ({
    page_name: `Monster ${i}`, name: `Monster ${i}`, id: [String(i)], ...(withAttribute && i % 2 === 0 ? { attribute: ['dragon'] } : {}),
  }));
  // Node's fetch, played by the stand-in for the wiki's API of the loader tests.
  function network(wiki, { failures = 0 } = {}) {
    let left = failures;
    return vi.fn(async (url) => {
      if (left > 0) {
        left -= 1;
        throw new TypeError('fetch failed');
      }
      const body = JSON.stringify(wiki.answer(url));
      return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
    });
  }
  const wikiWith = (options = {}) => fakeWiki({
    buckets: { infobox_monster: monsters(3200) },
    pages: TITLES.map((title, i) => ({ title, revid: 5000 + i, timestamp: '2026-10-13T08:00:00Z', content: 'text' })),
    ...options,
  });

  it('sends two requests, one after another, under the User-Agent of a dev run', async () => {
    const wiki = wikiWith();
    const fetchImpl = network(wiki);
    const log = vi.fn();

    const result = await runProbe({ titles: TITLES, fetchImpl, log });

    expect(result.requests).toBe(2);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(PROBE_USER_AGENT).toBe('GearScape/2.0 (OSRS account helper; dev)');
    for (const [url, init] of fetchImpl.mock.calls) {
      expect(new URL(url).host).toBe('oldschool.runescape.wiki');
      expect(init.headers['User-Agent']).toBe(PROBE_USER_AGENT);
    }
    // The revision check without content, for the first 50 titles and no more.
    expect(wiki.pageRequests()).toEqual([{ content: false, titles: TITLES.slice(0, 50) }]);
    expect(wiki.urls[0]).toContain('rvprop=ids%7Ctimestamp');
    // The bucket request with `attribute`, in one page.
    expect(wiki.bucketQueries()).toHaveLength(1);
    expect(wiki.bucketQueries()[0]).toMatch(/^bucket\('infobox_monster'\)\.select\(.*'attribute'\)\.limit\(5000\)\.run\(\)$/);

    expect(result.revisionCheck).toMatchObject({ verified: true, titles: 50, withRevid: 50 });
    expect(result.monsters).toMatchObject({ verified: true, rows: 3200, withAttribute: 1600 });
    // What is printed: the form, the outcome and counts.
    const printed = log.mock.calls.map(([line]) => line).join('\n');
    expect(printed).toMatch(/revision check/);
    expect(printed).toMatch(/infobox_monster/);
    expect(printed).toMatch(/2 requests/);
    expect(printed).not.toMatch(/Monster \d|Boss \d/);
  });

  it('asks for the same monster query as the loader of the dataset', async () => {
    const wiki = wikiWith();
    await runProbe({ titles: TITLES, fetchImpl: network(wiki), log: () => {} });
    const probed = wiki.bucketQueries()[0];

    // The loader's first request, taken from a load that then fails for want of rows.
    const loaderWiki = fakeWiki({ buckets: { infobox_monster: [] }, others: Object.fromEntries(MONSTERS_URLS.map((url) => [url, new Error('none')])) });
    await loadMonsters(loaderWiki.http, {}).catch(() => {});

    expect(probed).toBe(loaderWiki.bucketQueries()[0]);
  });

  it('says so when the wiki answers the monster request with an error, and sends nothing in its place', async () => {
    const wiki = wikiWith({ refuse: ['attribute'] });
    const fetchImpl = network(wiki);

    const result = await runProbe({ titles: TITLES, fetchImpl, log: () => {} });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.monsters).toMatchObject({ verified: false, outcome: 'refused' });
    expect(result.revisionCheck.verified).toBe(true);
  });

  it('says so when a revision comes without an id or the monsters without the field', async () => {
    const wiki = wikiWith({ revids: false, buckets: { infobox_monster: monsters(3200, false) } });

    const result = await runProbe({ titles: TITLES, fetchImpl: network(wiki), log: () => {} });

    expect(result.revisionCheck).toMatchObject({ verified: false, titles: 50, withRevid: 0 });
    expect(result.monsters).toMatchObject({ verified: false, rows: 3200, withAttribute: 0 });
  });

  it('tries a request that failed on the way once more, and never sends a fourth', async () => {
    const once = network(wikiWith(), { failures: 1 });
    expect((await runProbe({ titles: TITLES, fetchImpl: once, log: () => {} })).requests).toBe(3);
    expect(once).toHaveBeenCalledTimes(3);

    // Two failures use up the reserve: the second form is tried once and not again.
    const twice = network(wikiWith(), { failures: 2 });
    const result = await runProbe({ titles: TITLES, fetchImpl: twice, log: () => {} });
    expect(twice).toHaveBeenCalledTimes(3);
    expect(result.requests).toBe(3);
    expect(result.revisionCheck.verified).toBe(false);
    expect(result.monsters.verified).toBe(true);

    const never = network(wikiWith(), { failures: 10 });
    const failed = await runProbe({ titles: TITLES, fetchImpl: never, log: () => {} });
    expect(never).toHaveBeenCalledTimes(3);
    expect(failed).toMatchObject({ requests: 3, revisionCheck: { verified: false }, monsters: { verified: false } });
  });

  it('refuses to start without titles', async () => {
    const fetchImpl = vi.fn();

    await expect(runProbe({ titles: [], fetchImpl, log: () => {} })).rejects.toThrow(/titles/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
