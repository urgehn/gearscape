// Fills a dataset cache folder from wiki data that was saved earlier, without asking the wiki
// for anything:
//
//   node scripts/data/seed-cache.mjs --saved <dir> --out <dir>
//
// <dir> after --saved is the stable copy of the saved data (scripts/data/saved.mjs knows its
// layout). Every dataset is made by the loader the app downloads it with. The loader is handed
// a client that answers each request from the saved data, in the shape the wiki answers in, so
// a value goes through the same checks and lands in the cache exactly as a download would have
// left it; a value a loader refuses stops the run with the loader's own message. The dry run
// seeds its cache with this, and the smoke profile does the same from the test fixtures.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCache } from '../../src/main/cache.js';
import { WIKI_HOST } from '../../src/main/wiki/api.js';
import {
  BOSS_PAGE_TITLES,
  DEFAULT_LIMITS as BOSS_LIMITS,
  loadBossPages,
  loadCombatAchievements,
  loadMoneyMaking,
} from '../../src/main/wiki/bossSources.js';
import { EQUIPMENT_URLS } from '../../src/main/wiki/equipment.js';
import { DEFAULT_LIMITS as GEAR_LIMITS, loadGearTables } from '../../src/main/wiki/gearTables.js';
import { DATASETS } from '../../src/main/wiki/index.js';
import { DEFAULT_LIMITS as ITEM_LIMITS, loadItemIndex } from '../../src/main/wiki/itemIndex.js';
import { DEFAULT_LIMITS as MONSTER_LIMITS, MONSTERS_URLS, loadMonsters } from '../../src/main/wiki/monsters.js';
import { PRICES_BASE } from '../../src/main/wiki/prices.js';
import { DEFAULT_LIMITS as TASK_LIMITS, loadSlayerTasks } from '../../src/main/wiki/slayerTasks.js';
import { priceOrNull } from '../../src/shared/prices.js';
import { loadSaved, savedRoot } from './saved.mjs';

const USAGE = 'usage: node scripts/data/seed-cache.mjs --saved <dir> --out <dir>';

// The seven datasets of the wiki's own API, each with its loader and the limits it checks.
const WIKI_LOADERS = {
  'gear-tables': [loadGearTables, GEAR_LIMITS],
  'item-index': [loadItemIndex, ITEM_LIMITS],
  monsters: [loadMonsters, MONSTER_LIMITS],
  'boss-pages': [loadBossPages, BOSS_LIMITS],
  'money-making': [loadMoneyMaking, BOSS_LIMITS],
  'combat-achievements': [loadCombatAchievements, BOSS_LIMITS],
  'slayer-tasks': [loadSlayerTasks, TASK_LIMITS],
};

const BUCKET_QUERY = /^bucket\('([^']+)'\)\.select\([^)]*\)\.limit\((\d+)\)(?:\.offset\((\d+)\))?\.run\(\)$/;

const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

// A client for the loaders that answers from `raw` and never from the network.
// raw: what loadSaved() returns, or the same shape built from other saved answers.
// → { getJson(url) }; a request the data has no answer for is a failed request.
function savedWiki(raw) {
  const buckets = {
    recommended_equipment: raw.bucketRows,
    infobox_item: raw.itemRows,
    // The rows with the field `attribute` once they are saved (3a plan, Q1), as the app's
    // loader asks for them; until then the rows saved without it.
    infobox_monster: raw.monsterRowsWithAttributes ?? raw.monsterRows,
    money_making_guide: raw.moneyMaking,
    combat_achievement: raw.combatAchievements,
  };
  // The Slayer task pages that have a gear table are among the gear pages; the others were
  // saved apart.
  const pages = new Map([...(raw.taskPages ?? []), ...raw.pages]);
  pages.set(BOSS_PAGE_TITLES.boss, { title: BOSS_PAGE_TITLES.boss, content: raw.bossWikitext });
  pages.set(BOSS_PAGE_TITLES.ladder, { title: BOSS_PAGE_TITLES.ladder, content: raw.ladderWikitext });
  // The files that are no answer of the wiki's API, each under the first address it is asked at.
  const files = new Map([
    [`${PRICES_BASE}/mapping`, raw.mapping],
    [`${PRICES_BASE}/latest`, raw.latest],
    [EQUIPMENT_URLS.equipment[0], raw.equipment],
    [EQUIPMENT_URLS.aliases[0], raw.aliases],
    [MONSTERS_URLS[0], raw.dpsMonsters],
  ]);

  // A row is answered whole: it holds the fields it was saved with and no other.
  function bucketAnswer(query) {
    const [, name, limit, offset = '0'] = BUCKET_QUERY.exec(query) ?? [];
    if (!Array.isArray(buckets[name])) throw new Error(`the saved data has no rows of the bucket asked for (${name ?? 'unreadable query'})`);
    return { bucketQuery: query, bucket: buckets[name].slice(Number(offset), Number(offset) + Number(limit)) };
  }

  function pagesAnswer(params) {
    const withText = (params.get('rvprop') ?? '').split('|').includes('content');
    const answered = (params.get('titles') ?? '').split('|').map((title) => {
      const page = pages.get(title);
      if (typeof page?.content !== 'string') return { title, missing: true };
      const revision = { timestamp: page.timestamp ?? null };
      // The gear pages were saved without revision ids.
      if (Number.isInteger(page.revid)) revision.revid = page.revid;
      if (withText) revision.slots = { main: { contentmodel: 'wikitext', content: page.content } };
      return { title, revisions: [revision] };
    });
    return { batchcomplete: true, query: { pages: answered } };
  }

  // The one list that was saved is that of the Slayer task pages. It fits one answer.
  function listAnswer(params) {
    if (!Array.isArray(raw.taskTitles)) throw new Error('the saved data has no list of the pages asked for');
    const prefix = params.get('apprefix') ?? '';
    return { batchcomplete: true, query: { allpages: raw.taskTitles.filter((title) => title.startsWith(prefix)).map((title) => ({ ns: 0, title })) } };
  }

  async function getJson(url) {
    if (files.has(url) && files.get(url) !== null && files.get(url) !== undefined) return files.get(url);
    const { host, pathname, searchParams } = new URL(url);
    if (host === WIKI_HOST && pathname === '/api.php') {
      if (searchParams.get('action') === 'bucket') return bucketAnswer(searchParams.get('query') ?? '');
      if (searchParams.get('action') === 'query' && searchParams.get('list') === 'allpages') return listAnswer(searchParams);
      if (searchParams.get('action') === 'query') return pagesAnswer(searchParams);
    }
    throw new Error(`the saved data has no answer for a request to ${host}`);
  }

  return { getJson };
}

// The four files of the calculator and of the price API, cut to slices: their rows in the
// shapes the app's parsers return, without those parsers' minimum counts.
function sliceValues(raw) {
  const mapping = {};
  for (const row of raw.mapping) {
    if (!row || !Number.isInteger(row.id) || typeof row.name !== 'string') continue;
    mapping[row.id] = {
      id: row.id,
      name: row.name,
      icon: typeof row.icon === 'string' ? row.icon : null,
      members: typeof row.members === 'boolean' ? row.members : null,
      limit: numberOrNull(row.limit),
      highalch: numberOrNull(row.highalch),
    };
  }
  const prices = {};
  for (const [id, entry] of Object.entries(raw.latest.data)) {
    if (!/^\d+$/.test(id) || !entry || typeof entry !== 'object') continue;
    const price = { high: priceOrNull(entry.high), low: priceOrNull(entry.low) };
    if (price.high !== null || price.low !== null) prices[id] = price;
  }
  return { mapping, prices, equipment: raw.equipment, aliases: raw.aliases };
}

// raw: what loadSaved() returns, or the same shape built from the test fixtures (pages as a
// Map<title, { title, timestamp, content }>, the bucket rows, the calculator and price files,
// the two boss pages as text, the titles of the Slayer task pages and, as a Map like `pages`,
// those of them that are no gear pages; dpsMonsters may be null).
// → { [datasetName]: value } for the eleven datasets of the registry, in its order.
// slices: the data are cuts of the real answers (the fixtures). The minimum counts of the
// loaders are then not applied, and equipment, aliases, mapping and prices are taken in the
// shapes their parsers return, because those parsers have minimum counts of their own.
// now: the time the gear pages and the Slayer task pages count as checked at.
export async function datasetValues(raw, { slices = false, now = Date.now() } = {}) {
  const http = savedWiki(raw);
  const context = { previous: null, now };
  const cut = slices ? sliceValues(raw) : {};
  // What the loaders ask of an answer besides a count stays in force for slices too.
  const withoutMinimums = (limits) => Object.fromEntries(Object.entries(limits).map(([key, value]) => [key, key.startsWith('min') ? 0 : value]));

  const values = {};
  for (const name of Object.keys(DATASETS)) {
    if (Object.hasOwn(cut, name)) values[name] = cut[name];
    else if (!slices) values[name] = await DATASETS[name].load(http, context);
    else {
      const [load, limits] = WIKI_LOADERS[name];
      values[name] = await load(http, context, withoutMinimums(limits));
    }
  }
  return values;
}

// Writes one <name>.json per dataset into `dir`, as the app's dataset cache holds them.
// → the names written.
export async function writeDatasetCache(dir, values, fetchedAt) {
  const cache = createCache(dir);
  const names = Object.keys(values);
  for (const name of names) await cache.set(name, values[name], fetchedAt);
  return names;
}

async function main(argv) {
  const at = argv.indexOf('--out');
  const out = at === -1 ? undefined : argv[at + 1];
  if (typeof out !== 'string' || out === '' || out.startsWith('--')) throw new Error(USAGE);

  const names = await writeDatasetCache(out, await datasetValues(loadSaved(savedRoot(argv))), Date.now());
  console.log(`${names.length} datasets written to ${out}`);
}

// Only when run as a script: the dry run, the smoke profile and the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
