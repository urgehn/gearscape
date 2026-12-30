// Dataset registry: which wiki datasets exist, how long each stays fresh, and
// the one place that chooses between the cached copy and a new download.
// A failed or invalid download never replaces the last good copy, and a caller
// never waits for the network while a copy is at hand. A dataset is also kept on disk for the
// next start, unless its definition says persist: false: that one is held in memory only, never
// written to the cache or read from it, and a file of it found at start is removed.
//
// A definition is { ttlMs, load(http, { previous }), client?, current?, persist?, maxPauseMs? }. `previous` is the value
// of the last good copy, or null. A definition with client 'wiki' asks the wiki's own API and is
// handed the client that sends one request at a time. current(value) → boolean says whether a copy
// is of the form this build reads (D9 of the Wilderness plan): a copy it refuses is treated as one
// past its ttl, answered at once and fetched again in the background, and a download it refuses
// is refused as an invalid answer. maxPauseMs: the longest pause after failed downloads (see below).

import { isCurrentPrices } from '../../shared/prices.js';
import { WikiError, loadFirstValid } from './api.js';
import { isCurrentCombatAchievements, loadBossPages, loadCombatAchievements, loadMoneyMaking } from './bossSources.js';
import { EQUIPMENT_URLS, validateAliases, validateEquipment } from './equipment.js';
import { loadGearTables } from './gearTables.js';
import { isCurrentItemIndex, loadItemIndex } from './itemIndex.js';
import { isCurrentMonsters, loadMonsters } from './monsters.js';
import { PRICES_BASE, parse1h, parse5m, parseLatest, parseMapping, parseTimeseries } from './prices.js';
import { loadProgressPages, loadQuestList, loadQuests } from './progressSources.js';
import { loadSlayerTasks } from './slayerTasks.js';
import { TRAVEL_PAGES_TTL_MS, loadTravelPages, travelPageTitles } from './travelPages.js';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

// After a failed download, get() answers with what it has (the last good copy,
// or null) for a while before it tries again. Without that an offline app
// would start a download every time a view asks for data, and a view with no
// copy to show would wait for each of them. refresh() ignores the pause.
//
// The pause is one minute after the first failure and doubles with every
// failure in a row, up to four hours: views ask on every account event, which
// with RuneLite running is three times a minute, and one try of a wiki dataset
// is up to nine requests and several megabytes. It is never longer than a copy
// of the dataset stays fresh, so the prices are tried every five minutes at
// the least, nor than the maxPauseMs of its definition.
const RETRY_AFTER_MS = MINUTE_MS;
const MAX_RETRY_AFTER_MS = 4 * HOUR_MS;
// An answer that arrived and was refused (too few rows, a page that does not
// line up, an error field) is the same answer a minute later: such a failure
// waits an hour at the least.
const REJECTED_RETRY_AFTER_MS = HOUR_MS;

// How long get() waits after the n-th failure in a row before it tries again.
function pauseAfter(failures, { ttlMs, maxPauseMs = MAX_RETRY_AFTER_MS }, rejected) {
  const longest = Math.max(RETRY_AFTER_MS, Math.min(maxPauseMs, ttlMs));
  // Doubled in steps, so that a count of a thousand failures is no overflow.
  let pause = RETRY_AFTER_MS;
  for (let n = 1; n < failures && pause < longest; n += 1) pause *= 2;
  return Math.max(Math.min(pause, longest), rejected ? REJECTED_RETRY_AFTER_MS : 0);
}

// The wiki answered and the answer cannot be used: asking again will not change it.
const isRejected = (err) => err instanceof WikiError && (err.kind === 'invalid' || err.kind === 'refused');

const messageOf = (err) => (err instanceof Error ? err.message : String(err));

// Resolves once `promise` has settled or `ms` have passed. `promise` must not reject.
function atMost(promise, ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    promise.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

// The averages of the last whole hour. Asked for without a time, the wiki goes on answering for a good while with the hour
// before it, so the hour is named. Where that one is not worked out yet, or the clock of this computer is so far off that it
// names another hour than the server's would, what the wiki calls the newest is taken.
async function loadLastHour(http) {
  const lastHour = (at) => (Math.floor(at / HOUR_MS) - 1) * (HOUR_MS / 1000);
  const asked = lastHour(Date.now());
  let sentAt = null;
  const ask = (query) => http.getJson(`${PRICES_BASE}/1h${query}`, { noStore: true, onDate: (at) => { sentAt = at; } });
  try {
    const averages = parse1h(await ask(`?timestamp=${asked}`));
    if (sentAt === null || lastHour(sentAt) === asked) return averages;
  } catch {
    // The plain request below says what is wrong, if anything is.
  }
  return parse1h(await ask(''));
}

export const DATASETS = {
  mapping: {
    ttlMs: DAY_MS,
    load: async (http) => parseMapping(await http.getJson(`${PRICES_BASE}/mapping`)),
  },
  prices: {
    ttlMs: 5 * MINUTE_MS,
    // parseLatest throws on an answer with too few prices, which keeps the last good copy. noStore: the one copy on disk is
    // that of cache.js, and an answer that is sure to come from the server also tells the app what time it is (http.js).
    load: async (http) => parseLatest(await http.getJson(`${PRICES_BASE}/latest`, { noStore: true })),
    // A copy without the times of the trades (cached before the trading assistant) is fetched again.
    current: isCurrentPrices,
  },
  // Averaged prices and volumes of the last window, the whole list at once. Memory only
  // (persist: false): GearScape stores no Grand Exchange market history, these two included.
  // noStore keeps the answers out of Chromium's own cache on disk as well.
  'prices-5m': {
    persist: false,
    ttlMs: 5 * MINUTE_MS,
    load: async (http) => {
      let sentAt;
      const json = await http.getJson(`${PRICES_BASE}/5m`, { noStore: true, onDate: (at) => { sentAt = at; } });
      return parse5m(json, sentAt);
    },
  },
  'prices-1h': {
    persist: false,
    // An hour ends at any time within these minutes, and its figures decide what is worth a check.
    ttlMs: 15 * MINUTE_MS,
    // There is no copy of it after a start without a network, and no trade is chosen before it is there.
    maxPauseMs: 5 * MINUTE_MS,
    load: loadLastHour,
  },
  equipment: {
    ttlMs: DAY_MS,
    load: (http) => loadFirstValid(http, EQUIPMENT_URLS.equipment, validateEquipment),
  },
  aliases: {
    ttlMs: DAY_MS,
    load: (http) => loadFirstValid(http, EQUIPMENT_URLS.aliases, validateAliases),
  },
  'gear-tables': { ttlMs: DAY_MS, client: 'wiki', load: loadGearTables },
  // The whole infobox_item bucket: four requests, and item names change rarely. A copy without
  // the wiki's values (cached by a build before them) is fetched again.
  'item-index': { ttlMs: 7 * DAY_MS, client: 'wiki', load: loadItemIndex, current: isCurrentItemIndex },
  // A copy without what the monsters attack with (cached before the prayer rulings) is fetched again.
  monsters: { ttlMs: DAY_MS, client: 'wiki', load: loadMonsters, current: isCurrentMonsters },
  'boss-pages': { ttlMs: DAY_MS, client: 'wiki', load: loadBossPages },
  'money-making': { ttlMs: DAY_MS, client: 'wiki', load: loadMoneyMaking },
  // A copy without the tasks' ids, types and words (cached before stage 3b) is fetched again.
  'combat-achievements': { ttlMs: DAY_MS, client: 'wiki', load: loadCombatAchievements, current: isCurrentCombatAchievements },
  // The revision check of the task pages is daily; their list is asked for once a week.
  'slayer-tasks': { ttlMs: DAY_MS, client: 'wiki', load: loadSlayerTasks },
  // Progress (stage 3b part 1 plan, D6): the quest bucket, and the diary pages, the quest guide and
  // the Combat Achievements pages with the globals they write (a revision check a day).
  quests: { ttlMs: DAY_MS, client: 'wiki', load: loadQuests },
  'progress-pages': { ttlMs: DAY_MS, client: 'wiki', load: loadProgressPages },
};

const TIMESERIES_TTL_MS = 5 * MINUTE_MS;

// The price history of one item, asked for when it is looked at: too many items and lookbacks
// for a dataset of the registry, so it is kept in memory only, the `max` last used, and out of
// Chromium's cache on disk (noStore). http: the client of the datasets, whose limit on requests
// under way it then shares.
// → { get(id, lookback, { maxAgeMs }?) → Promise of what parseTimeseries gives,
//     held(id, lookback, { maxAgeMs }?) → the same out of memory, or null: it asks for nothing }
// lookback: '6h', '24h', '7d', '30d', '6m' or '1y'. A failed request rejects and is not kept; the copy
// it was to replace is, and is held while the request runs. maxAgeMs: how old a copy the caller takes:
// five minutes where it does not say, and for held() any.
export function createTimeseriesCache({ http, max = 50, now = Date.now }) {
  // key → { series: the promise, shared by callers that ask while it loads; askedAt; value: what came
  // of it, until then the copy before it, or null; valueAt: when that was asked for }. A Map keeps the
  // order of insertion, so its first key is the one used longest ago.
  const entries = new Map();

  async function load(id, lookback) {
    return parseTimeseries(await http.getJson(`${PRICES_BASE}/timeseries?id=${id}&lookback=${lookback}`, { noStore: true }));
  }

  function get(id, lookback, { maxAgeMs = TIMESERIES_TTL_MS } = {}) {
    const key = `${id}:${lookback}`;
    let entry = entries.get(key);
    const age = entry ? now() - entry.askedAt : null;
    if (!entry || age < 0 || age >= maxAgeMs) {
      const before = entry;
      const asked = { series: load(id, lookback), askedAt: now(), value: before?.value ?? null, valueAt: before?.valueAt ?? null };
      asked.series.then((value) => {
        asked.value = value;
        asked.valueAt = asked.askedAt;
      }, () => {
        if (entries.get(key) !== asked) return;
        if (asked.value === null) entries.delete(key);
        else entries.set(key, before);
      });
      entry = asked;
    }
    // Taken out and put back, to be the newest.
    entries.delete(key);
    entries.set(key, entry);
    if (entries.size > max) entries.delete(entries.keys().next().value);
    return entry.series;
  }

  function held(id, lookback, { maxAgeMs = Infinity } = {}) {
    const entry = entries.get(`${id}:${lookback}`);
    if (!entry || entry.value === null) return null;
    const age = now() - entry.valueAt;
    return age >= 0 && age < maxAgeMs ? entry.value : null;
  }

  return { get, held };
}

export const QUEST_LIST_TTL_MS = 7 * DAY_MS;

// → the datasets the app asks for: those of DATASETS, then two that read a table the app ships
// with, which a loader is handed here since it sees no other dataset: quest-list (stage 3b part 1
// plan, D9), whose loader reads quest-names.json to count a quest with parts once, and
// travel-pages (Getting there, D18), whose titles are those of travel-pages.json.
// travelTitles: the table travel-pages.json ({ places, konarAreas, monsterPages }). questNames:
// the table quest-names.json ({ rows }). pauseMs, sleep: the rest between two requests of
// travel-pages and its clock (loadTravelPages); none by default, the app's own
// (src/main/index.js) rests.
// Throws a TypeError for a table of travel pages that names no title, where the app would have
// nothing to ask for, and for a table of quest names without rows, without which the quest list
// would be held to its points with Recipe for Disaster counted twice.
export function datasetDefinitions({ travelTitles, questNames, pauseMs = 0, sleep } = {}) {
  const titles = travelPageTitles(travelTitles);
  if (titles.length === 0) throw new TypeError('datasetDefinitions: travelTitles must be the table of travel pages, with at least one title');
  if (!Array.isArray(questNames?.rows)) throw new TypeError('datasetDefinitions: questNames must be the table of quest names, with its rows');
  const rest = sleep === undefined ? { pauseMs } : { pauseMs, sleep };
  return {
    ...DATASETS,
    // The rendered quest list, asked for whole once a week.
    'quest-list': { ttlMs: QUEST_LIST_TTL_MS, client: 'wiki', load: (http, context) => loadQuestList(http, { ...context, names: questNames }) },
    // A revision check of every title once a week, and the text of the pages that changed.
    'travel-pages': { ttlMs: TRAVEL_PAGES_TTL_MS, client: 'wiki', load: (http, context) => loadTravelPages(http, { ...context, titles, ...rest }) },
  };
}

// http serves every dataset; wikiHttp, when given, serves those with client 'wiki' instead.
export function createDatasets({ http, wikiHttp = http, cache, now = Date.now, defs = DATASETS, emit = () => {} }) {
  const names = Object.keys(defs);
  // entry:    the newest good copy this session knows, { value, fetchedAt } or null
  // error:    message of the last failed attempt, cleared by a success
  // failedAt: when that attempt failed, for the retry pause
  // failures: how many attempts failed in a row; a success sets it back to 0
  // pauseMs:  how long get() waits after failedAt before it tries again
  // primed:   promise of the one look at the disk cache: the read of the copy, or for a dataset
  //           that is not persisted the removal of any file of it
  // loading:  promise of the download in flight, shared by concurrent callers
  const states = new Map(
    names.map((name) => [name, { entry: null, error: null, failedAt: null, failures: 0, pauseMs: 0, primed: null, loading: null }]),
  );

  function stateOf(name) {
    const state = states.get(name);
    if (!state) throw new RangeError(`unknown dataset: ${name}`);
    return state;
  }

  // Resolves to true when the disk held a copy.
  async function readCache(name, state) {
    try {
      const hit = await cache.get(name);
      if (hit && typeof hit.fetchedAt === 'number') {
        state.entry = { value: hit.value, fetchedAt: hit.fetchedAt };
        return true;
      }
    } catch {
      // An unreadable cache file is treated like a missing one.
    }
    return false;
  }

  const persists = (name) => defs[name].persist !== false;

  // For a dataset that is not persisted: a file of it, left by a build that stored it, is removed
  // and never read. Resolves to false: the disk held nothing for this session.
  async function dropCached(name) {
    try {
      await cache.remove(name);
    } catch {
      // A file that cannot be removed is still never read.
    }
    return false;
  }

  // The disk cache is looked at once; after that the copy in memory is the truth.
  function prime(name, state) {
    state.primed ??= persists(name) ? readCache(name, state) : dropCached(name);
    return state.primed;
  }

  // Whether a value is of the form this build reads. A definition without the test takes every
  // value; a test that throws refuses it.
  function isCurrent(name, value) {
    const { current } = defs[name];
    if (typeof current !== 'function') return true;
    try {
      return current(value) === true;
    } catch {
      return false;
    }
  }

  // A negative age means the clock was set back; such a copy is not trusted as fresh. Neither is a
  // copy of a form this build does not read, however young.
  function isFresh(name, state) {
    if (!state.entry) return false;
    const age = now() - state.entry.fetchedAt;
    return age >= 0 && age < defs[name].ttlMs && isCurrent(name, state.entry.value);
  }

  function status() {
    return names.map((name) => {
      const state = states.get(name);
      return {
        name,
        fetchedAt: state.entry ? state.entry.fetchedAt : null,
        ttlMs: defs[name].ttlMs,
        error: state.error,
        // The copy get() answers with right now is past its ttl. Worked out at
        // the time of the call, so it turns true by the clock alone.
        stale: state.entry !== null && !isFresh(name, state),
      };
    });
  }

  function announce() {
    try {
      emit('data-status', status());
    } catch {
      // A listener that throws (a window that is closing) must not fail the download.
    }
  }

  async function download(name, state) {
    let value;
    try {
      const client = defs[name].client === 'wiki' ? wikiHttp : http;
      // The last good value lets a loader fetch only what changed since.
      value = await defs[name].load(client, { previous: state.entry ? state.entry.value : null });
      // Stored, it would be past its time at once, and every view would start another download.
      if (!isCurrent(name, value)) throw new WikiError(`the downloaded copy of ${name} lacks what this version of GearScape reads`);
    } catch (err) {
      state.error = messageOf(err);
      state.failedAt = now();
      state.failures += 1;
      state.pauseMs = pauseAfter(state.failures, defs[name], isRejected(err));
      announce();
      return;
    }

    const fetchedAt = now();
    state.entry = { value, fetchedAt };
    state.error = null;
    state.failedAt = null;
    state.failures = 0;
    state.pauseMs = 0;
    if (persists(name)) {
      try {
        await cache.set(name, value, fetchedAt);
      } catch (err) {
        // The data is good and stays in memory; only the next start loses it.
        state.error = `could not save to the cache: ${messageOf(err)}`;
      }
    }
    announce();
  }

  function load(name, state) {
    state.loading ??= download(name, state).finally(() => {
      state.loading = null;
    });
    return state.loading;
  }

  function isPausedAfterFailure(state) {
    if (state.failedAt === null) return false;
    const since = now() - state.failedAt;
    return since >= 0 && since < state.pauseMs;
  }

  // wait: false is for a caller that has something to show without the dataset (Getting there,
  // which travel-pages, the largest download and the last one asked for at start, only adds to):
  // it is answered with what is held now, null during a first download, which runs on.
  // waitAtMostMs is for a caller to whom an old copy is of no use (the 5-minute averages of GE
  // Trading): it waits for a download that runs, whether or not a copy is held, but no longer than
  // this, and is then answered with what is held.
  async function get(name, { wait = true, waitAtMostMs = null } = {}) {
    const state = stateOf(name);
    await prime(name, state);
    if (!isFresh(name, state) && !isPausedAfterFailure(state)) {
      const loading = load(name, state);
      // A copy that is past its ttl is still answered at once, and the download
      // goes on in the background: its data-status event tells the views to ask
      // again. Waiting here would hold a view on "Loading" for as long as a
      // failing network takes to give up. Only a caller with nothing to show
      // waits. `loading` never rejects, so leaving it alone is safe.
      if (waitAtMostMs !== null) await atMost(loading, waitAtMostMs);
      else if (!state.entry && wait) await loading;
    }
    return state.entry ? { value: state.entry.value, fetchedAt: state.entry.fetchedAt } : null;
  }

  async function refresh(name) {
    const targets = name == null ? names : [name];
    const targetStates = targets.map(stateOf);
    await Promise.all(
      targets.map(async (target, i) => {
        // Wait for the disk read: the last good copy has to be known before a
        // download can fail, and it must not arrive late and replace a newer download.
        await prime(target, targetStates[i]);
        await load(target, targetStates[i]);
      }),
    );
  }

  // Whether a download of the dataset runs now: a view that names a dataset it has no copy of says
  // it is still downloading while this is true (Getting there, D26), and that it is not there when
  // it is not. Throws a RangeError for a name the registry does not know.
  function loading(name) {
    return stateOf(name).loading !== null;
  }

  // Read what the disk already holds straight away, so status() is right before
  // the first get() and the UI can show the age of data from the last session.
  Promise.all(names.map((name) => prime(name, states.get(name)))).then((found) => {
    if (found.includes(true)) announce();
  });

  return { get, refresh, status, loading };
}
