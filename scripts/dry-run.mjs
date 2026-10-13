// The dry run of stage 2a: the engines of the app over the whole saved wiki data, for one
// account, with nothing asked of anyone.
//
//   node scripts/dry-run.mjs --saved <dir> [--cache <dir>] [--bank early|mid|late|edge]
//                            [--account <file>] [--probe]
//
// --saved    the stable copy of the saved data (scripts/data/saved.mjs knows its layout)
// --cache    where the dataset cache is written; by default a folder in the system temp
//            folder, which is emptied first
// --bank     one of the synthetic banks of the test fixtures, as the account "Test Main"
//            (default mid)
// --account  instead of a bank: an account snapshot file in the app's own format
// --probe    after the run, try the two request forms no one has run yet (see runProbe)
//
// It seeds a dataset cache from the saved data through the app's own loaders, puts the app's
// dataset registry over it with a network that fails every request, and runs the boss list,
// every setup of every boss in both modes and the self check. Then it stores the account again
// as a sync cycle of a logged-in player does and asks for the list once more.
//
// It prints counts and times only, one "<label>: <number>" per line: never a name or an id of
// the account, never an item or a quantity it holds. It exits with 1 when a rule of a setup is
// broken, a boss is missing, a request was attempted or a time budget is exceeded.
//
// Without --probe nothing here reaches the network. --probe sends at most three requests to
// the wiki and is run only after the user has agreed to that.

import { readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createCache } from '../src/main/cache.js';
import { createEngines } from '../src/main/engines.js';
import { HttpError, createHttp } from '../src/main/http.js';
import { DEFAULT_SETTINGS } from '../src/main/settings.js';
import { WIKI_HOST, WikiError, bucketSelect, bucketUrl, fetchPages } from '../src/main/wiki/api.js';
import { DATASETS, createDatasets } from '../src/main/wiki/index.js';
import { applyPartial, emptyAccount } from '../src/shared/account.js';
import { parseBossPage } from '../src/shared/bosses/bossPage.js';
import { buildCatalogue } from '../src/shared/bosses/catalogue.js';
import { parseLadder } from '../src/shared/bosses/ladder.js';
import { buildWikiItemIndex, resolveGroups, resolveName } from '../src/shared/items/wikiIndex.js';
import { buildConditionIndex } from '../src/shared/setup/conditions.js';
import { buildWeaponOrder } from '../src/shared/setup/fill.js';
import { parsePage } from '../src/shared/setup/page.js';
import { readBossKeys } from './data/build-boss-keys.mjs';
import { loadSaved, savedRoot } from './data/saved.mjs';
import { datasetValues, writeDatasetCache } from './data/seed-cache.mjs';
import { readTables } from './data/validate-curated.mjs';
import { testAccount } from './smoke-profile.mjs';

const USAGE = 'usage: node scripts/dry-run.mjs --saved <dir> [--cache <dir>] [--bank early|mid|late|edge] [--account <file>] [--probe]';
const BANKS = ['early', 'mid', 'late', 'edge'];
const DEFAULT_BANK = 'mid';
const DEFAULT_CACHE = path.join(os.tmpdir(), 'gearscape-dry-run-cache');

const BOSS_COUNT = 71;
const STATES = ['ready', 'caution', 'unknown', 'locked'];
const MODES = ['bank', 'recommended'];
// What a sync cycle of a logged-in player stores again, and how much later.
const RESYNCED_SECTIONS = ['skills', 'quests', 'slayer'];
const SYNC_CYCLE_MS = 20000;

// The most a build may take, in milliseconds. longestStretch is the longest time the list, the
// dataset-only build or the self check keep the event loop to themselves; resyncList is the
// list after a new revision of the account with the same data, which must come from the cache.
export const BUDGETS_MS = Object.freeze({ longestStretch: 50, coldList: 2000, warmList: 50, resyncList: 50, slowestSetup: 100 });

// The neighbours of the powered-staff order, with how often the wiki's weapon lists place the
// first above the second and below it, as amendment 8.5 counted them.
export const STAFF_PAIRS = Object.freeze([
  { first: "Tumeken's shadow", second: 'Eye of Ayak', above: 25, below: 3 },
  { first: 'Eye of Ayak', second: 'Sanguinesti staff', above: 42, below: 0 },
  { first: 'Sanguinesti staff', second: 'Trident of the Swamp', above: 32, below: 0 },
  { first: 'Trident of the Swamp', second: 'Trident of the Seas', above: 24, below: 1 },
  { first: 'Trident of the Seas', second: 'Warped sceptre', above: 15, below: 0 },
]);
// How far a count may lie from the amendment's. The cell parser of the app also reads an
// alternative that is named by a plain link, which moves one count by three.
const STAFF_SLACK = 3;

export const PROBE_USER_AGENT = 'GearScape/2.0 (OSRS account helper; dev)';
const PROBE_MAX_REQUESTS = 3;
const PROBE_TITLES = 50;
// The fields the loader of the monsters dataset selects, with the one that was never asked for
// in a full request. A test holds this query against the loader's own.
const MONSTER_FIELDS = [
  'page_name', 'page_name_sub', 'name', 'slayer_category', 'slayer_level', 'slayer_experience', 'assigned_by', 'default_version', 'id', 'combat_level',
  'attribute',
];
const MONSTER_PAGE_SIZE = 5000;
const MIN_MONSTER_ROWS = 3000;

const TIMES = [
  ['datasetBuild', 'dataset-only build'],
  ['coldList', 'cold list'],
  ['warmList', 'warm list'],
  ['resyncList', 'list after a new revision with the same data'],
  ['slowestSetup', 'slowest setup'],
  ['longestStretch', 'longest stretch between two yields'],
];

const isObject = (value) => value !== null && typeof value === 'object';
const listOf = (value) => (Array.isArray(value) ? value : []);
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
// A label holds letters, digits, spaces and . _ ( ) - and nothing else.
const plain = (text) => String(text).replace(/[^A-Za-z0-9 ._()-]/g, '');

// → { saved, cache, bank, account, probe }. bank is null when an account file is given.
// Throws for an argument it does not know, a flag without its value, a bank that is none of
// the four, and a path that names a .runelite folder.
export function dryRunArgs(argv) {
  const given = { saved: null, cache: null, bank: null, account: null, probe: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--probe') {
      given.probe = true;
      continue;
    }
    if (!['--saved', '--cache', '--bank', '--account'].includes(flag)) throw new Error(`${USAGE}\nunknown argument: ${flag}`);
    const value = argv[i + 1];
    if (typeof value !== 'string' || value === '' || value.startsWith('--')) throw new Error(`${USAGE}\n${flag} needs a value`);
    given[flag.slice(2)] = value;
    i += 1;
  }

  if (given.saved === null) throw new Error(`${USAGE}\n--saved is required`);
  for (const flag of ['cache', 'account']) {
    if (given[flag]?.toLowerCase().includes('.runelite')) {
      throw new Error(`${USAGE}\nrefused: --${flag} names a .runelite folder, which no dev script reads or writes`);
    }
  }
  if (given.bank !== null && given.account !== null) throw new Error(`${USAGE}\ngive --bank or --account, not both`);
  if (given.bank !== null && !BANKS.includes(given.bank)) throw new Error(`${USAGE}\n--bank is one of ${BANKS.join(', ')}`);

  return {
    // The rules of every dev script for the saved root (it refuses a .runelite folder too).
    saved: savedRoot(['--saved', given.saved]),
    cache: given.cache ?? DEFAULT_CACHE,
    bank: given.account === null ? given.bank ?? DEFAULT_BANK : null,
    account: given.account,
    probe: given.probe,
  };
}

// The network of the dry run: every request fails, and is counted.
// → { fetchImpl, attempted() }
export function offlineNetwork() {
  let attempted = 0;
  return {
    fetchImpl: async () => {
      attempted += 1;
      throw new Error('the dry run is offline');
    },
    attempted: () => attempted,
  };
}

// → the account "Test Main" with one of the synthetic banks, as the account model builds it
// from one sync at `at`. It is held in memory only.
export function syntheticAccount(bankName, at) {
  return applyPartial(emptyAccount('rsn:test main', 'Test Main'), testAccount(bankName, at), at).account;
}

// An account snapshot as the app stores it. Nothing of it is printed, also not in an error.
function readAccount(file) {
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new Error('--account: the file cannot be read as JSON');
  }
  if (!isObject(raw) || typeof raw.id !== 'string' || raw.id === '' || !isObject(raw.sections)) {
    throw new Error('--account: the file is no account snapshot of the app');
  }
  const blank = emptyAccount(raw.id, raw.rsn);
  return { ...blank, ...raw, manual: { ...blank.manual, ...(isObject(raw.manual) ? raw.manual : {}) } };
}

// The same account one sync cycle later: the sections a logged-in player's exporter writes
// every cycle, stored again with equal values under a newer time, and a higher revision.
function resynced(account) {
  const sections = { ...account.sections };
  for (const name of RESYNCED_SECTIONS) {
    if (isObject(sections[name])) sections[name] = { ...sections[name], value: structuredClone(sections[name].value), at: sections[name].at + SYNC_CYCLE_MS };
  }
  return { ...account, sections, revision: account.revision + 1, updatedAt: account.updatedAt + SYNC_CYCLE_MS };
}

// Measures how long a build keeps the event loop to itself. yieldImpl is what the engines
// yield with; begin() and end() frame one call into them, so that the time before its first
// yield and after its last one counts, and the time between two calls does not.
function stretches() {
  let since = null;
  let longest = 0;
  const close = () => {
    if (since !== null) longest = Math.max(longest, performance.now() - since);
  };
  return {
    begin() {
      since = performance.now();
    },
    end() {
      close();
      since = null;
    },
    async yieldImpl() {
      close();
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
      since = performance.now();
    },
    longest: () => longest,
  };
}

// How much a dataset value holds: rows, pages or entries. null for a value that is not there.
function sizeOf(name, value) {
  if (!isObject(value)) return null;
  if (name === 'gear-tables') return listOf(value.order).length;
  if (name === 'slayer-tasks') return listOf(value.titles).length;
  if (name === 'item-index' || name === 'monsters') return listOf(value.rows).length;
  if (name === 'combat-achievements') return listOf(value.tasks).length;
  if (name === 'boss-pages') return Object.values(value).filter((page) => typeof page?.content === 'string').length;
  return Array.isArray(value) ? value.length : Object.keys(value).length;
}

// A second look at the datasets, apart from the engines: the catalogue of bosses as the shared
// modules build it, and the wiki's own order of weapons with the id of an equipment name.
function catalogueOf(values, tables) {
  const equipment = values.equipment;
  const gear = values['gear-tables'];
  const index = buildWikiItemIndex({
    itemRows: values['item-index']?.rows ?? null,
    equipment,
    aliases: values.aliases,
    mapping: values.mapping,
  });
  const groups = resolveGroups(tables.wikiGroups, equipment, tables.itemEquivalents);

  const parsed = new Map();
  const pages = (title) => {
    if (!parsed.has(title)) parsed.set(title, isObject(gear?.pages) && Object.hasOwn(gear.pages, title) ? parsePage(gear.pages[title]) : null);
    return parsed.get(title);
  };
  const bossPages = values['boss-pages'];
  const catalogue = buildCatalogue({
    bossKeys: tables.bossKeys,
    pages: gear && equipment ? pages : null,
    monsters: values.monsters?.rows ?? null,
    bossPage: bossPages ? parseBossPage(bossPages.boss?.content) : null,
    ladder: bossPages ? parseLadder(bossPages.ladder?.content) : null,
    moneyMaking: values['money-making'],
    combatAchievements: values['combat-achievements']?.tasks ?? null,
    env: {
      index,
      groups,
      conditionIndex: buildConditionIndex(tables.itemConditions, index),
      variantRules: tables.variantRules ?? null,
      categories: listOf(values.monsters?.categories),
    },
  });

  const lists = listOf(gear?.order)
    .flatMap((title) => listOf(gear.pages[title]?.tables))
    .map((table) => ({ weapon: table?.slots?.weapon, twoHanded: table?.slots?.['2h'] }));
  const weaponOrder = buildWeaponOrder(lists, (wikiName) => {
    const ref = resolveName(index, groups, wikiName, 'weapon');
    if (ref.kind !== 'item') return [];
    return { ids: ref.itemIds.filter((id) => !ref.alsoIds.includes(id)), also: ref.alsoIds };
  });
  return { catalogue, weaponOrder, idOf: (name) => index.equipmentIdsOfName(name)[0] ?? null };
}

// Counts every reason and every inventory in a view model, wherever it stands.
function tally(value, into) {
  if (Array.isArray(value)) {
    for (const entry of value) tally(entry, into);
    return;
  }
  if (!isObject(value)) return;
  if (typeof value.code === 'string' && typeof value.provenance === 'string') {
    into.reasons[value.code] = (into.reasons[value.code] ?? 0) + 1;
    return;
  }
  if (typeof value.annotated === 'boolean') into.inventories[value.annotated ? 'annotated' : 'notAnnotated'] += 1;
  for (const entry of Object.values(value)) tally(entry, into);
}

// The run itself, over a dataset cache that is already seeded.
// cache: the folder of the cache. account: the account to run for; it is kept in memory and
// nowhere else. tables: the curated tables of the app.
// → { stats, problems }: the figures of dryRunReport(), and the lines of the self check.
export async function measureDryRun({ cache, account, tables }) {
  const network = offlineNetwork();
  const datasets = createDatasets({
    http: createHttp({ fetchImpl: network.fetchImpl, userAgent: 'GearScape dry run (offline)' }),
    cache: createCache(cache),
  });
  // Read once before anything is timed: the app reads its cache at start, not in a build.
  const names = Object.keys(DATASETS);
  const values = {};
  for (const name of names) values[name] = (await datasets.get(name))?.value ?? null;

  const held = new Map([[account.id, account]]);
  const store = { get: (id) => held.get(id) ?? null, setManual: async () => null };
  const settings = { mode: MODES[0], get: () => ({ ...DEFAULT_SETTINGS, setupMode: settings.mode }) };
  const turns = stretches();
  const engines = createEngines({ datasets, store, settings, tables, yieldImpl: turns.yieldImpl });
  const timed = async (work) => {
    turns.begin();
    const from = performance.now();
    try {
      return { value: await work(), ms: performance.now() - from };
    } finally {
      turns.end();
    }
  };

  const warm = await timed(() => engines.warm());
  const cold = await timed(() => engines.bosses(account.id));
  const again = await timed(() => engines.bosses(account.id));
  const list = cold.value;

  // Every variant of every boss in both modes. A setup is one call that does not yield, so it
  // has a budget of its own and is left out of the stretches.
  const counts = { reasons: {}, inventories: { annotated: 0, notAnnotated: 0 } };
  const setups = { built: 0, threw: 0 };
  let variants = 0;
  let slowestSetup = 0;
  const setupOf = async (activityId, variantId, mode) => {
    settings.mode = mode;
    const from = performance.now();
    try {
      return await engines.setup(account.id, { activityId, variantId, onTask: false });
    } catch {
      setups.threw += 1;
      return null;
    } finally {
      slowestSetup = Math.max(slowestSetup, performance.now() - from);
    }
  };
  for (const row of list.rows) {
    const shown = await setupOf(row.activityId, null, MODES[0]);
    const ids = listOf(shown?.variants).map((variant) => variant.id);
    variants += ids.length;
    for (const mode of MODES) {
      let extras = null;
      for (const variantId of ids) {
        const view = await setupOf(row.activityId, variantId, mode);
        if (!view?.result) continue;
        setups.built += 1;
        tally(view.result, counts);
        extras ??= view.extras;
      }
      tally(extras, counts);
    }
  }
  settings.mode = MODES[0];
  tally(list.rows, counts);

  const check = await timed(() => engines.selfCheck(account.id));

  held.set(account.id, resynced(account));
  const after = await timed(() => engines.bosses(account.id));

  const { catalogue, weaponOrder, idOf } = catalogueOf(values, tables);
  const gearPages = listOf(values['gear-tables']?.order).map((title) => values['gear-tables'].pages[title]);
  const stats = {
    datasets: Object.fromEntries(names.map((name) => [name, sizeOf(name, values[name])])),
    // The three add up to the pages of the dataset: a stale pair still lines up, and is counted as stale.
    pages: {
      aligned: gearPages.filter((page) => page?.aligned === true && page.stale !== true).length,
      stale: gearPages.filter((page) => page?.aligned === true && page.stale === true).length,
      bucketOnly: gearPages.filter((page) => page?.aligned !== true).length,
    },
    bosses: {
      catalogue: catalogue.bosses.length,
      problems: catalogue.problems.length,
      rows: list.rows.length,
      withSetup: list.rows.filter((row) => row.hasSetup).length,
      errors: list.errors,
    },
    states: Object.fromEntries(STATES.map((state) => [state, list.rows.filter((row) => row.state === state).length])),
    variants,
    setups,
    inventories: counts.inventories,
    reasons: counts.reasons,
    textNames: new Set(catalogue.bosses.flatMap((boss) => listOf(boss.activity?.unresolved))).size,
    staff: STAFF_PAIRS.map(({ first, second }) => {
      const { aAbove, bAbove } = weaponOrder.compare(idOf(first), idOf(second));
      return { above: aAbove, below: bAbove };
    }),
    violations: check.value.length,
    requests: network.attempted(),
    ms: {
      datasetBuild: warm.ms,
      coldList: cold.ms,
      warmList: again.ms,
      resyncList: after.ms,
      slowestSetup,
      longestStretch: turns.longest(),
    },
  };
  return { stats, problems: check.value };
}

const staffLabel = (place) => `staff ${place + 1} (${plain(place < STAFF_PAIRS.length ? STAFF_PAIRS[place].first : STAFF_PAIRS.at(-1).second)})`;

// → the lines of the report, each "<label>: <number>". A figure that is not known is -1.
export function dryRunReport(stats) {
  const lines = [];
  const line = (label, value) => {
    const number = typeof value === 'number' && Number.isFinite(value) ? value : -1;
    lines.push(`${plain(label)}: ${Number.isInteger(number) ? number : number.toFixed(1)}`);
  };

  for (const [name, count] of Object.entries(stats.datasets)) line(`dataset ${name}`, count);
  line('pages aligned', stats.pages.aligned);
  line('pages stale', stats.pages.stale);
  line('pages with bucket rows only', stats.pages.bucketOnly);
  line('bosses in the catalogue', stats.bosses.catalogue);
  line('catalogue references without a target', stats.bosses.problems);
  line('rows in the list', stats.bosses.rows);
  line('bosses with a setup', stats.bosses.withSetup);
  line('bosses left out by an error', stats.bosses.errors);
  for (const state of STATES) line(`rows ${state}`, stats.states[state]);
  line('variants', stats.variants);
  line('setups built', stats.setups.built);
  line('setups whose build threw', stats.setups.threw);
  for (const code of Object.keys(stats.reasons).sort()) line(`reasons ${code}`, stats.reasons[code]);
  line('inventories annotated', stats.inventories.annotated);
  line('inventories not annotated', stats.inventories.notAnnotated);
  line('wiki names that stayed text', stats.textNames);
  stats.staff.forEach(({ above, below }, place) => {
    line(`${staffLabel(place)} above ${staffLabel(place + 1)}`, above);
    line(`${staffLabel(place + 1)} above ${staffLabel(place)}`, below);
  });
  line('invariant violations', stats.violations);
  line('requests attempted', stats.requests);
  for (const [key, label] of TIMES) line(`ms ${label}`, stats.ms[key]);
  return lines;
}

// → why the run fails, one line per reason; [] for a run that passes.
export function dryRunVerdict(stats) {
  const why = [];
  if (stats.violations > 0) why.push(`the self check found ${plural(stats.violations, 'invariant violation', 'invariant violations')}`);
  if (stats.bosses.errors > 0) why.push(`${plural(stats.bosses.errors, 'boss was', 'bosses were')} left out by an error`);
  if (stats.bosses.catalogue < BOSS_COUNT) why.push(`the catalogue has ${stats.bosses.catalogue} bosses, expected ${BOSS_COUNT}`);
  if (stats.bosses.rows < BOSS_COUNT) why.push(`the list has ${stats.bosses.rows} rows, expected ${BOSS_COUNT}`);
  if (stats.setups.threw > 0) why.push(`${plural(stats.setups.threw, 'setup', 'setups')} could not be built`);

  STAFF_PAIRS.forEach((expected, place) => {
    const { above = 0, below = 0 } = stats.staff[place] ?? {};
    const pair = `${staffLabel(place)} and ${staffLabel(place + 1)}`;
    if (below > above) why.push(`${pair} are reversed: ${above} above, ${below} below`);
    else if (Math.abs(above - expected.above) > STAFF_SLACK || Math.abs(below - expected.below) > STAFF_SLACK) {
      why.push(`${pair}: ${above} above and ${below} below, the amendment has ${expected.above} and ${expected.below}`);
    }
  });

  if (stats.requests > 0) why.push(`${plural(stats.requests, 'request was', 'requests were')} attempted`);
  for (const [key, label] of TIMES) {
    if (!Object.hasOwn(BUDGETS_MS, key)) continue;
    const ms = stats.ms[key];
    if (typeof ms !== 'number' || !Number.isFinite(ms)) why.push(`the ${label} was not measured`);
    else if (ms > BUDGETS_MS[key]) why.push(`the ${label} took ${Number.isInteger(ms) ? ms : ms.toFixed(1)} ms, the budget is ${BUDGETS_MS[key]}`);
  }
  return why;
}

// The probe: tries the two request forms that amendment 20.2 lists as never run, so that the
// loaders are no longer the first to send them. It sends two requests to the wiki, one after
// the other, and has one more in reserve to repeat a request that failed on the way; a fourth
// is never sent. Run it only after the user has agreed to these requests.
//   1. the revision check without content (rvprop=ids|timestamp) for the first 50 titles.
//      Expected: every title answered, each with a revision id, no `continue` key.
//   2. the infobox_monster bucket with the field `attribute`. Expected: no `error` field, at
//      least 3,000 rows, rows that carry the field. An error answer is reported and nothing is
//      sent in its place: the form without the field is the one already saved.
// titles: the gear pages in the order of the saved bucket. It prints the form, the outcome and
// counts per request, and writes nothing anywhere.
// → { requests, revisionCheck: { verified, outcome, titles, withRevid, bytes },
//     monsters: { verified, outcome, rows, withAttribute, emptyAttribute, bytes } }
export async function runProbe({ titles, fetchImpl = fetch, log = console.log }) {
  const asked = [...new Set(listOf(titles))].slice(0, PROBE_TITLES);
  if (asked.length === 0) throw new Error('the probe needs the titles of the saved gear pages');

  let sent = 0;
  let bytes = 0;
  const counted = async (url, init) => {
    if (sent >= PROBE_MAX_REQUESTS) throw new Error(`the probe has used its ${PROBE_MAX_REQUESTS} requests`);
    sent += 1;
    const response = await fetchImpl(url, init);
    const text = await response.text();
    bytes = Buffer.byteLength(text);
    return { ok: response.ok, status: response.status, headers: response.headers, text: async () => text };
  };
  const http = createHttp({ fetchImpl: counted, userAgent: PROBE_USER_AGENT, maxConcurrent: 1 });

  const attempt = async (work) => {
    bytes = 0;
    try {
      return { value: await work(), outcome: 'answered', bytes };
    } catch (error) {
      const onTheWay = error instanceof HttpError && (error.kind === 'network' || error.kind === 'timeout');
      const outcome = error instanceof WikiError ? error.kind : onTheWay ? 'failed on the way' : 'failed';
      return { value: null, outcome, bytes, onTheWay };
    }
  };
  // One try, and one more after a failure on the way while the reserve lasts.
  let reserve = PROBE_MAX_REQUESTS - 2;
  const ask = async (work) => {
    const first = await attempt(work);
    if (!first.onTheWay || reserve === 0) return first;
    reserve -= 1;
    return attempt(work);
  };
  const verdictOf = (verified) => (verified ? 'the open point of amendment 20.2 is verified' : 'the open point of amendment 20.2 is NOT verified');

  const revisions = await ask(() => fetchPages(http, asked, { content: false }));
  const pages = revisions.value === null ? [] : [...revisions.value.values()];
  const revisionCheck = {
    outcome: revisions.outcome,
    titles: pages.filter((page) => !page.missing).length,
    withRevid: pages.filter((page) => Number.isInteger(page.revid)).length,
    bytes: revisions.bytes,
  };
  revisionCheck.verified = revisionCheck.titles === asked.length && revisionCheck.withRevid === asked.length;
  log(`revision check without content (rvprop=ids|timestamp), ${asked.length} titles asked: ${revisionCheck.outcome}; `
    + `${revisionCheck.titles} titles answered, ${revisionCheck.withRevid} with a revision id, ${revisionCheck.bytes} bytes; ${verdictOf(revisionCheck.verified)}`);

  const query = bucketSelect('infobox_monster', MONSTER_FIELDS)(MONSTER_PAGE_SIZE, 0);
  const bucket = await ask(async () => {
    const answer = await http.getJson(bucketUrl(query));
    if (isObject(answer) && answer.error !== undefined) throw new WikiError(`${WIKI_HOST} refused the bucket query`, 'refused');
    if (!isObject(answer) || !Array.isArray(answer.bucket)) throw new WikiError(`${WIKI_HOST} sent a bucket answer without rows`);
    return answer.bucket;
  });
  const rows = listOf(bucket.value).filter(isObject);
  const monsters = {
    outcome: bucket.outcome,
    rows: rows.length,
    withAttribute: rows.filter((row) => Array.isArray(row.attribute) && row.attribute.length > 0).length,
    // Whether a monster without attributes comes with an empty list or without the field.
    emptyAttribute: rows.filter((row) => Array.isArray(row.attribute) && row.attribute.length === 0).length,
    bytes: bucket.bytes,
  };
  monsters.verified = monsters.rows >= MIN_MONSTER_ROWS && monsters.withAttribute > 0;
  log(`infobox_monster with the field attribute, one page of ${MONSTER_PAGE_SIZE}: ${monsters.outcome}; ${monsters.rows} rows, `
    + `${monsters.withAttribute} with attributes, ${monsters.emptyAttribute} with an empty list, `
    + `${monsters.rows - monsters.withAttribute - monsters.emptyAttribute} without the field, ${monsters.bytes} bytes; ${verdictOf(monsters.verified)}`);

  log(`${plural(sent, 'request was', 'requests were')} sent to ${WIKI_HOST}`);
  return { requests: sent, revisionCheck, monsters };
}

async function main(argv) {
  const args = dryRunArgs(argv);
  const saved = loadSaved(args.saved);

  // Only the folder of this script's own name is emptied; a folder that was named is added to.
  if (args.cache === DEFAULT_CACHE) rmSync(args.cache, { recursive: true, force: true });
  const now = Date.now();
  const values = await datasetValues(saved, { now });
  await writeDatasetCache(args.cache, values, now);

  const account = args.account === null ? syntheticAccount(args.bank, now) : readAccount(args.account);
  const tables = { ...readTables(), bossKeys: readBossKeys() };
  const { stats, problems } = await measureDryRun({ cache: args.cache, account, tables });

  for (const line of dryRunReport(stats)) console.log(line);
  // A line of the self check can name an item. For a synthetic bank that is fixture data.
  if (args.account === null) for (const problem of problems) console.log(`violation: ${problem}`);
  const verdict = dryRunVerdict(stats);
  for (const reason of verdict) console.log(`FAILED: ${reason}`);
  if (verdict.length === 0) console.log('OK');
  else process.exitCode = 1;

  if (args.probe) await runProbe({ titles: values['gear-tables'].order });
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
