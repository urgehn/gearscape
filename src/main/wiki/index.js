// Dataset registry: which wiki datasets exist, how long each stays fresh, and
// the one place that chooses between the cached copy and a new download.
// A failed or invalid download never replaces the last good copy, and a caller
// never waits for the network while a copy is at hand.

import { EQUIPMENT_URLS, validateAliases, validateEquipment } from './equipment.js';
import { PRICES_BASE, parseLatest, parseMapping } from './prices.js';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

// After a failed download, get() answers with what it has (the last good copy,
// or null) for this long before it tries again. Without it an offline app
// would start a download every time a view asks for data, and a view with no
// copy to show would wait for each of them. refresh() ignores it.
const RETRY_AFTER_MS = MINUTE_MS;

const GITHUB_RAW = 'https://raw.githubusercontent.com/';

const messageOf = (err) => (err instanceof Error ? err.message : String(err));

// Tries each URL in order and returns the first response that validates.
// A response that fails validation counts as a failed URL, so a broken CDN
// file still falls through to the mirror.
async function loadFirstValid(http, urls, validate) {
  const failures = [];
  for (const url of urls) {
    try {
      // GitHub raw serves JSON as text/plain, so only that host skips the content-type check.
      const json = await http.getJson(url, { anyContentType: url.startsWith(GITHUB_RAW) });
      return validate(json);
    } catch (err) {
      // HTTP errors already name their host; validation errors do not.
      const host = new URL(url).host;
      const message = messageOf(err);
      failures.push(message.includes(host) ? message : `${host}: ${message}`);
    }
  }
  throw new Error(failures.join('; '));
}

export const DATASETS = {
  mapping: {
    ttlMs: DAY_MS,
    load: async (http) => parseMapping(await http.getJson(`${PRICES_BASE}/mapping`)),
  },
  prices: {
    ttlMs: 5 * MINUTE_MS,
    // parseLatest throws on an answer with too few prices, which keeps the last good copy.
    load: async (http) => parseLatest(await http.getJson(`${PRICES_BASE}/latest`)),
  },
  equipment: {
    ttlMs: DAY_MS,
    load: (http) => loadFirstValid(http, EQUIPMENT_URLS.equipment, validateEquipment),
  },
  aliases: {
    ttlMs: DAY_MS,
    load: (http) => loadFirstValid(http, EQUIPMENT_URLS.aliases, validateAliases),
  },
};

export function createDatasets({ http, cache, now = Date.now, defs = DATASETS, emit = () => {} }) {
  const names = Object.keys(defs);
  // entry:    the newest good copy this session knows, { value, fetchedAt } or null
  // error:    message of the last failed attempt, cleared by a success
  // failedAt: when that attempt failed, for the retry pause
  // primed:   promise of the one read of the disk cache
  // loading:  promise of the download in flight, shared by concurrent callers
  const states = new Map(
    names.map((name) => [name, { entry: null, error: null, failedAt: null, primed: null, loading: null }]),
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

  // The disk copy is read once; after that the copy in memory is the truth.
  function prime(name, state) {
    state.primed ??= readCache(name, state);
    return state.primed;
  }

  // A negative age means the clock was set back; such a copy is not trusted as fresh.
  function isFresh(name, state) {
    if (!state.entry) return false;
    const age = now() - state.entry.fetchedAt;
    return age >= 0 && age < defs[name].ttlMs;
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
      value = await defs[name].load(http);
    } catch (err) {
      state.error = messageOf(err);
      state.failedAt = now();
      announce();
      return;
    }

    const fetchedAt = now();
    state.entry = { value, fetchedAt };
    state.error = null;
    state.failedAt = null;
    try {
      await cache.set(name, value, fetchedAt);
    } catch (err) {
      // The data is good and stays in memory; only the next start loses it.
      state.error = `could not save to the cache: ${messageOf(err)}`;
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
    return since >= 0 && since < RETRY_AFTER_MS;
  }

  async function get(name) {
    const state = stateOf(name);
    await prime(name, state);
    if (!isFresh(name, state) && !isPausedAfterFailure(state)) {
      const loading = load(name, state);
      // A copy that is past its ttl is still answered at once, and the download
      // goes on in the background: its data-status event tells the views to ask
      // again. Waiting here would hold a view on "Loading" for as long as a
      // failing network takes to give up. Only a caller with nothing to show
      // waits. `loading` never rejects, so leaving it alone is safe.
      if (!state.entry) await loading;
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

  // Read what the disk already holds straight away, so status() is right before
  // the first get() and the UI can show the age of data from the last session.
  Promise.all(names.map((name) => prime(name, states.get(name)))).then((found) => {
    if (found.includes(true)) announce();
  });

  return { get, refresh, status };
}
