import { readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCache } from '../../../src/main/cache.js';
import { createHttp } from '../../../src/main/http.js';
import { WikiError } from '../../../src/main/wiki/api.js';
import { DEFAULT_LIMITS as BOSS_LIMITS, isCurrentCombatAchievements, loadBossPages, loadCombatAchievements, loadMoneyMaking } from '../../../src/main/wiki/bossSources.js';
import { EQUIPMENT_URLS } from '../../../src/main/wiki/equipment.js';
import { DEFAULT_LIMITS as GEAR_LIMITS, loadGearTables } from '../../../src/main/wiki/gearTables.js';
import { DATASETS, QUEST_LIST_TTL_MS, createDatasets, createTimeseriesCache, datasetDefinitions } from '../../../src/main/wiki/index.js';
import { DEFAULT_LIMITS as ITEM_LIMITS, loadItemIndex } from '../../../src/main/wiki/itemIndex.js';
import { DEFAULT_LIMITS as MONSTER_LIMITS, isCurrentMonsters, loadMonsters } from '../../../src/main/wiki/monsters.js';
import { PRICES_BASE, parseLatest } from '../../../src/main/wiki/prices.js';
import { loadProgressPages, loadQuests } from '../../../src/main/wiki/progressSources.js';
import { DEFAULT_LIMITS as TASK_LIMITS, loadSlayerTasks } from '../../../src/main/wiki/slayerTasks.js';
import { TRAVEL_PAGES_TTL_MS, travelPageTitles } from '../../../src/main/wiki/travelPages.js';
import {
  GOLDEN,
  bossWikitext,
  ladderWikitext,
  rawBucketRows,
  rawCombatAchievements,
  rawItemRows,
  rawMoneyMaking,
  rawMonsterRows,
  rawPage,
  taskList,
  taskPages,
} from '../../shared/setup/data.js';
import { questListMarkup } from '../../shared/progress/data.js';
import { fakeWiki } from './fakeWiki.js';

const T0 = 1_800_000_000_000;
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

const WIKI_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src/main/wiki');
// The two tables the app hands datasetDefinitions(), as src/main/index.js does.
const travelList = () => JSON.parse(readFileSync(path.join(WIKI_DIR, '../../shared/data/travel-pages.json'), 'utf8'));
const questNames = () => JSON.parse(readFileSync(path.join(WIKI_DIR, '../../shared/data/quest-names.json'), 'utf8'));
// The seven datasets that come from the wiki's own API, in the order of the registry.
const WIKI_NAMES = ['gear-tables', 'item-index', 'monsters', 'boss-pages', 'money-making', 'combat-achievements', 'slayer-tasks'];

// Same shape as createCache() in src/main/cache.js, kept in memory.
function fakeCache(initial = {}) {
  const files = new Map(Object.entries(initial));
  return {
    files,
    get: vi.fn(async (name) => files.get(name) ?? null),
    set: vi.fn(async (name, value, fetchedAt) => {
      files.set(name, { value, fetchedAt });
    }),
    remove: vi.fn(async (name) => {
      files.delete(name);
    }),
  };
}

function setup({ cached = {}, cache = fakeCache(cached), defs, wikiHttp } = {}) {
  const clock = { now: T0 };
  const http = { getJson: vi.fn() };
  const emit = vi.fn();
  const useDefs = defs ?? {
    alpha: { ttlMs: 1000, load: vi.fn(async () => 'alpha-new') },
    beta: { ttlMs: 5000, load: vi.fn(async () => 'beta-new') },
  };
  const datasets = createDatasets({ http, wikiHttp, cache, now: () => clock.now, defs: useDefs, emit });
  return { clock, http, wikiHttp, cache, emit, defs: useDefs, datasets };
}

// createDatasets() starts reading the disk cache at once; this lets that finish. It also lets a
// download that get() left running in the background run to its end.
const settle = () => new Promise((resolve) => setImmediate(resolve));

// One dataset, alpha, whose download stays open until the test ends it with release(value).
function setupHeld({ cached = {} } = {}) {
  let finish;
  const load = vi.fn(() => new Promise((resolve) => {
    finish = resolve;
  }));
  return { ...setup({ cached, defs: { alpha: { ttlMs: 1000, load } } }), load, release: (value) => finish(value) };
}

describe('createDatasets: get', () => {
  it('returns a cached value younger than its ttl without loading', async () => {
    const { datasets, defs, cache } = setup({ cached: { alpha: { value: 'alpha-old', fetchedAt: T0 - 999 } } });

    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-old', fetchedAt: T0 - 999 });
    expect(defs.alpha.load).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
  });

  it('loads when nothing is cached and stores the value with the time of the fetch', async () => {
    const { datasets, defs, cache, http } = setup();

    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    expect(defs.alpha.load).toHaveBeenCalledExactlyOnceWith(http, { previous: null });
    expect(cache.set).toHaveBeenCalledExactlyOnceWith('alpha', 'alpha-new', T0);
  });

  // A view must not wait for the network while a copy is at hand: on a connection that fails
  // slowly it would sit on "Loading" for as long as the HTTP client waits, after every start.
  it('answers at once with a copy that has reached its ttl and refreshes it in the background', async () => {
    const stale = { value: 'alpha-old', fetchedAt: T0 - 1000 };
    const { datasets, emit, cache, release, load } = setupHeld({ cached: { alpha: stale } });

    const answer = await Promise.race([datasets.get('alpha'), settle().then(() => 'still waiting for the download')]);

    expect(answer).toEqual(stale);
    expect(load).toHaveBeenCalledTimes(1);
    expect(datasets.status()).toEqual([{ name: 'alpha', fetchedAt: T0 - 1000, ttlMs: 1000, error: null, stale: true }]);
    emit.mockClear();

    // The download ends: the event tells the views, and the next call gets the new copy.
    release('alpha-new');
    await settle();
    const fresh = [{ name: 'alpha', fetchedAt: T0, ttlMs: 1000, error: null, stale: false }];
    expect(emit).toHaveBeenCalledExactlyOnceWith('data-status', fresh);
    expect(datasets.status()).toEqual(fresh);
    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    expect(cache.files.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps one background refresh in flight, whoever asks meanwhile', async () => {
    const stale = { value: 'alpha-old', fetchedAt: T0 - 1000 };
    const { datasets, release, load } = setupHeld({ cached: { alpha: stale } });

    expect(await datasets.get('alpha')).toEqual(stale);
    expect(await datasets.get('alpha')).toEqual(stale);
    const refreshing = datasets.refresh('alpha');
    await settle();
    expect(load).toHaveBeenCalledTimes(1);

    release('alpha-new');
    await refreshing;
    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('waits for the download only when there is no copy at all', async () => {
    const { datasets, release, load } = setupHeld();

    const getting = datasets.get('alpha');
    expect(await Promise.race([getting, settle().then(() => 'waiting')])).toBe('waiting');
    expect(load).toHaveBeenCalledTimes(1);

    release('alpha-new');
    expect(await getting).toEqual({ value: 'alpha-new', fetchedAt: T0 });
  });

  // A caller that has something to show without the dataset (Getting there and travel-pages,
  // the largest download, asked for last at start) does not wait for its first copy.
  it('a caller that does not wait gets what is held now, and the download it starts runs on', async () => {
    const { datasets, release, load, emit } = setupHeld();

    expect(await datasets.get('alpha', { wait: false })).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
    // Asked again meanwhile, by a caller that waits or one that does not: the same download.
    const waiting = datasets.get('alpha');
    expect(await datasets.get('alpha', { wait: false })).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);

    release('alpha-new');
    expect(await waiting).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    // The event of its arrival makes the views ask again; they get the copy.
    expect(emit).toHaveBeenCalledWith('data-status', datasets.status());
    expect(await datasets.get('alpha', { wait: false })).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  // A caller to whom an old copy is of no use (the 5-minute averages of GE Trading): it waits for the
  // running download, with or without a copy at hand, but not for longer than it says.
  describe('a caller that waits for a while', () => {
    const old = { value: 'alpha-old', fetchedAt: T0 - 1000 };
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([['an old copy', { alpha: old }, old], ['no copy', {}, null]])('gets the new copy where it comes in time, over %s', async (_label, cached) => {
      const { datasets, release, load } = setupHeld({ cached });
      const getting = datasets.get('alpha', { waitAtMostMs: 4000 });
      await vi.advanceTimersByTimeAsync(3999);
      release('alpha-new');

      expect(await getting).toEqual({ value: 'alpha-new', fetchedAt: T0 });
      expect(load).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it.each([['an old copy', { alpha: old }, old], ['no copy', {}, null]])('gets what is held where it does not, over %s, and the download runs on', async (_label, cached, held) => {
      const { datasets, release, load } = setupHeld({ cached });
      const getting = datasets.get('alpha', { waitAtMostMs: 4000 });
      await vi.advanceTimersByTimeAsync(4000);
      expect(await getting).toEqual(held);

      release('alpha-new');
      await vi.advanceTimersByTimeAsync(0);
      expect(await datasets.get('alpha', { waitAtMostMs: 4000 })).toEqual({ value: 'alpha-new', fetchedAt: T0 });
      expect(load).toHaveBeenCalledTimes(1);
    });

    it('does not wait for a copy that is fresh, nor in the pause after a failure', async () => {
      const load = vi.fn().mockResolvedValueOnce('good').mockRejectedValue(new Error('offline'));
      const { datasets, clock } = setup({ defs: { alpha: { ttlMs: 1000, load } } });
      const good = { value: 'good', fetchedAt: T0 };
      expect(await datasets.get('alpha', { waitAtMostMs: 4000 })).toEqual(good);
      expect(await datasets.get('alpha', { waitAtMostMs: 4000 })).toEqual(good);
      clock.now = T0 + 1000;
      expect(await datasets.get('alpha', { waitAtMostMs: 4000 })).toEqual(good);
      expect(await datasets.get('alpha', { waitAtMostMs: 4000 })).toEqual(good);
      expect(load).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it('loading(name) says whether a download of the dataset runs now, so a view can say it is still downloading', async () => {
    const { datasets, release } = setupHeld();
    expect(datasets.loading('alpha')).toBe(false);
    expect(await datasets.get('alpha', { wait: false })).toBeNull();
    expect(datasets.loading('alpha')).toBe(true);
    release('alpha-new');
    // Done once the copy is stored and announced.
    await vi.waitFor(() => expect(datasets.loading('alpha')).toBe(false));
    expect(await datasets.get('alpha', { wait: false })).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    expect(() => datasets.loading('no such dataset')).toThrow(RangeError);
  });

  it('a caller that does not wait still gets the copy of the disk cache', async () => {
    const { datasets, load } = setupHeld({ cached: { alpha: { value: 'alpha-old', fetchedAt: T0 - 10 } } });

    expect(await datasets.get('alpha', { wait: false })).toEqual({ value: 'alpha-old', fetchedAt: T0 - 10 });
    expect(load).not.toHaveBeenCalled();
  });

  it('does not take a cached value dated in the future for fresh, and serves it while it fetches a new one', async () => {
    const ahead = { value: 'alpha-old', fetchedAt: T0 + MINUTE };
    const { datasets, defs } = setup({ cached: { alpha: ahead } });
    await settle();
    expect(datasets.status()[0].stale).toBe(true);

    expect(await datasets.get('alpha')).toEqual(ahead);
    await settle();

    expect(defs.alpha.load).toHaveBeenCalledTimes(1);
    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 });
  });

  // D9 of the Wilderness plan: a definition may say which copies are of the current form. A copy
  // a build before this one wrote (an item index without values) is not, however young it is.
  // A dataset `alpha` that is current from version 2 on; the tests' copies lie within its ttl.
  const versioned = (load = vi.fn(async () => ({ version: 2 }))) => ({ alpha: { ttlMs: DAY, load, current: (value) => value?.version === 2 } });

  it('datasets: a copy that is not current is answered at once and fetched again', async () => {
    let finish;
    const load = vi.fn(() => new Promise((resolve) => {
      finish = resolve;
    }));
    const old = { value: { version: 1 }, fetchedAt: T0 - 10 };
    const { datasets, cache, emit } = setup({ cached: { alpha: old }, defs: versioned(load) });

    // At once, without waiting for the download, which runs in the background.
    const answer = await Promise.race([datasets.get('alpha'), settle().then(() => 'still waiting for the download')]);
    expect(answer).toEqual(old);
    expect(load).toHaveBeenCalledExactlyOnceWith(expect.anything(), { previous: { version: 1 } });
    // Asked again meanwhile: the same download.
    expect(await datasets.get('alpha')).toEqual(old);
    expect(load).toHaveBeenCalledTimes(1);
    emit.mockClear();

    finish({ version: 2 });
    await settle();
    expect(emit).toHaveBeenCalledExactlyOnceWith('data-status', [{ name: 'alpha', fetchedAt: T0, ttlMs: DAY, error: null, stale: false }]);
    expect(cache.files.get('alpha')).toEqual({ value: { version: 2 }, fetchedAt: T0 });
    // The new copy is current and young: nothing more is fetched.
    expect(await datasets.get('alpha')).toEqual({ value: { version: 2 }, fetchedAt: T0 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('datasets: a current copy within its time is not fetched', async () => {
    const { datasets, defs, clock } = setup({ cached: { alpha: { value: { version: 2 }, fetchedAt: T0 - 10 } }, defs: versioned() });

    expect(await datasets.get('alpha')).toEqual({ value: { version: 2 }, fetchedAt: T0 - 10 });
    await settle();
    expect(defs.alpha.load).not.toHaveBeenCalled();
    // Past its ttl it is fetched as any copy is.
    clock.now = T0 - 10 + DAY;
    await datasets.get('alpha');
    await settle();
    expect(defs.alpha.load).toHaveBeenCalledTimes(1);

    // A definition without the test judges a copy by its age alone, as before.
    const plain = setup({ cached: { alpha: { value: 'alpha-old', fetchedAt: T0 - 10 } } });
    expect(await plain.datasets.get('alpha')).toEqual({ value: 'alpha-old', fetchedAt: T0 - 10 });
    expect(plain.defs.alpha.load).not.toHaveBeenCalled();
  });

  it('datasets: status calls a copy that is not current stale', async () => {
    const throwing = { ttlMs: DAY, load: vi.fn(async () => 'beta-new'), current: () => { throw new Error('no such field'); } };
    const { datasets } = setup({
      cached: { alpha: { value: { version: 1 }, fetchedAt: T0 - 10 }, beta: { value: 'beta-old', fetchedAt: T0 - 10 } },
      defs: { ...versioned(vi.fn(() => new Promise(() => {}))), beta: throwing },
    });
    await settle();

    // Before the first get() as after it: the copy in use is past its time. A test that throws
    // calls a copy not current.
    expect(datasets.status()).toEqual([
      { name: 'alpha', fetchedAt: T0 - 10, ttlMs: DAY, error: null, stale: true },
      { name: 'beta', fetchedAt: T0 - 10, ttlMs: DAY, error: null, stale: true },
    ]);
    await datasets.get('alpha');
    expect(datasets.status()[0].stale).toBe(true);
  });

  it('datasets: a download that is not current is refused, keeps the copy at hand and waits an hour', async () => {
    // A loader that answers in the old form would otherwise be asked again by every view: the
    // copy it stored would be past its time at once.
    const load = vi.fn(async () => ({ version: 1 }));
    const old = { value: { version: 1 }, fetchedAt: T0 - 10 };
    const { datasets, cache, clock } = setup({ cached: { alpha: old }, defs: versioned(load) });

    expect(await datasets.get('alpha')).toEqual(old);
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
    expect(cache.set).not.toHaveBeenCalled();
    expect(datasets.status()).toEqual([
      { name: 'alpha', fetchedAt: T0 - 10, ttlMs: DAY, error: 'the downloaded copy of alpha lacks what this version of GearScape reads', stale: true },
    ]);

    clock.now = T0 + 59 * MINUTE;
    expect(await datasets.get('alpha')).toEqual(old);
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
    clock.now = T0 + 60 * MINUTE;
    await datasets.get('alpha');
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('serves the value from memory and reads the disk copy only once', async () => {
    const { datasets, cache } = setup({ cached: { alpha: { value: 'alpha-old', fetchedAt: T0 } } });

    await datasets.get('alpha');
    await datasets.get('alpha');
    expect(cache.get.mock.calls.filter(([name]) => name === 'alpha')).toHaveLength(1);
  });

  it('returns the last good value and records the error when the load fails', async () => {
    const stale = { value: 'alpha-old', fetchedAt: T0 - 5000 };
    const { datasets, defs, cache, emit } = setup({ cached: { alpha: stale } });
    defs.alpha.load.mockRejectedValueOnce(new Error('HTTP 503'));

    expect(await datasets.get('alpha')).toEqual(stale);
    await settle(); // the refresh in the background fails
    expect(datasets.status()[0]).toEqual({ name: 'alpha', fetchedAt: T0 - 5000, ttlMs: 1000, error: 'HTTP 503', stale: true });
    expect(emit).toHaveBeenLastCalledWith('data-status', datasets.status());
    expect(cache.set).not.toHaveBeenCalled();
    expect(cache.files.get('alpha')).toEqual(stale);
    expect(await datasets.get('alpha')).toEqual(stale);
  });

  it('returns null when the load fails and nothing is cached', async () => {
    const { datasets, defs } = setup();
    defs.alpha.load.mockRejectedValueOnce(new Error('offline'));

    expect(await datasets.get('alpha')).toBeNull();
    expect(datasets.status()[0]).toEqual({ name: 'alpha', fetchedAt: null, ttlMs: 1000, error: 'offline', stale: false });
  });

  it('records a failure that is not an Error object', async () => {
    const { datasets, defs } = setup();
    defs.alpha.load.mockRejectedValueOnce('boom');

    await datasets.get('alpha');
    expect(datasets.status()[0].error).toBe('boom');
  });

  it('waits one minute before get() retries a failed load', async () => {
    const old = { value: 'alpha-old', fetchedAt: T0 - 5000 };
    const { datasets, defs, clock } = setup({ cached: { alpha: old } });
    defs.alpha.load.mockRejectedValueOnce(new Error('offline'));
    await datasets.get('alpha');
    await settle();
    expect(defs.alpha.load).toHaveBeenCalledTimes(1);

    clock.now = T0 + MINUTE - 1;
    expect(await datasets.get('alpha')).toEqual(old);
    await settle();
    expect(defs.alpha.load).toHaveBeenCalledTimes(1);

    clock.now = T0 + MINUTE;
    expect(await datasets.get('alpha')).toEqual(old);
    await settle();
    expect(defs.alpha.load).toHaveBeenCalledTimes(2);
    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 + MINUTE });
    expect(datasets.status()[0].error).toBeNull();
  });

  it('waits that minute too when there is no copy, and answers null at once meanwhile', async () => {
    const { datasets, defs, clock } = setup();
    defs.alpha.load.mockRejectedValueOnce(new Error('offline'));
    expect(await datasets.get('alpha')).toBeNull();

    clock.now = T0 + MINUTE - 1;
    expect(await datasets.get('alpha')).toBeNull();
    expect(defs.alpha.load).toHaveBeenCalledTimes(1);

    clock.now = T0 + MINUTE;
    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 + MINUTE });
  });

  it('doubles the pause after every failure in a row', async () => {
    // A dataset of the wiki's API: up to nine requests and several megabytes for one try.
    const load = vi.fn(async () => {
      throw new Error('offline');
    });
    const { datasets, clock } = setup({ defs: { big: { ttlMs: DAY, load } } });
    const at = async (minutes) => {
      clock.now = T0 + minutes * MINUTE;
      await datasets.get('big');
      await settle();
      return load.mock.calls.length;
    };

    expect(await at(0)).toBe(1);
    // One minute after the first failure, two after the second, four after the third, eight
    // after the fourth: tries at 0, 1, 3, 7 and 15 minutes.
    expect(await at(1) - 0).toBe(2);
    expect(await at(2.99)).toBe(2);
    expect(await at(3)).toBe(3);
    expect(await at(6.99)).toBe(3);
    expect(await at(7)).toBe(4);
    expect(await at(14.99)).toBe(4);
    expect(await at(15)).toBe(5);
  });

  it('a view that asks every 20 seconds starts 4 downloads in ten minutes, not 10', async () => {
    const load = vi.fn(async () => {
      throw new Error('Could not reach oldschool.runescape.wiki');
    });
    const { datasets, clock } = setup({ defs: { big: { ttlMs: DAY, load } } });

    // The sync polls every 20 s, and every account-changed event makes the views ask again.
    for (let second = 0; second <= 600; second += 20) {
      clock.now = T0 + second * 1000;
      await datasets.get('big');
      await settle();
    }
    // At 0, 1, 3 and 7 minutes. With a pause of one minute each time it would be 10.
    expect(load).toHaveBeenCalledTimes(4);

    // And over a whole day of the app standing open: the pauses grow to four hours and stay
    // there. 0, 1, 3, 7, 15, 31, 63, 127 minutes (8 tries), then every 240 minutes.
    for (let second = 620; second <= 24 * 3600; second += 20) {
      clock.now = T0 + second * 1000;
      await datasets.get('big');
      await settle();
    }
    // 127 + 240·k minutes below 1440: k = 0 … 5, so 8 + 5 = 13 tries.
    expect(load).toHaveBeenCalledTimes(13);
  });

  it('waits an hour after an answer the wiki gave and the loader refused', async () => {
    // Asking again cannot change such an answer: a renamed item anchor, a count under its
    // minimum, an error field. The loader has by then downloaded everything once.
    for (const kind of ['invalid', 'refused']) {
      const load = vi.fn(async () => {
        throw new WikiError('oldschool.runescape.wiki sent too few rows', kind);
      });
      const { datasets, clock } = setup({ defs: { big: { ttlMs: DAY, load } } });
      for (let second = 0; second < 3600; second += 20) {
        clock.now = T0 + second * 1000;
        await datasets.get('big');
        await settle();
      }
      expect(load, kind).toHaveBeenCalledTimes(1);
      expect(datasets.status()[0].error, kind).toBe('oldschool.runescape.wiki sent too few rows');

      clock.now = T0 + 60 * MINUTE;
      await datasets.get('big');
      await settle();
      expect(load, kind).toHaveBeenCalledTimes(2);
      // The next pause is the longer of the two rules: still an hour (the doubling gives 2 minutes).
      clock.now = T0 + 119 * MINUTE;
      await datasets.get('big');
      await settle();
      expect(load, kind).toHaveBeenCalledTimes(2);
      clock.now = T0 + 120 * MINUTE;
      await datasets.get('big');
      await settle();
      expect(load, kind).toHaveBeenCalledTimes(3);
    }
  });

  it('starts the pauses again at one minute after a download that worked', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce('big-1')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue('big-2');
    const { datasets, clock } = setup({ defs: { big: { ttlMs: 10 * MINUTE, load } } });
    const at = async (minutes) => {
      clock.now = T0 + minutes * MINUTE;
      const entry = await datasets.get('big');
      await settle();
      return [load.mock.calls.length, entry?.value ?? null];
    };

    expect(await at(0)).toEqual([1, null]);
    expect(await at(1)).toEqual([2, null]);
    // Two minutes after the second failure the third try works.
    expect(await at(3)).toEqual([3, 'big-1']);
    // Ten minutes later the copy is past its ttl; the refresh fails, and the next try comes
    // after one minute, not after four.
    expect(await at(13)).toEqual([4, 'big-1']);
    expect(await at(13.99)).toEqual([4, 'big-1']);
    expect((await at(14))[0]).toBe(5);
    expect(await at(14.01)).toEqual([5, 'big-2']);
  });

  it('never pauses longer than four hours, nor longer than a copy of the dataset stays fresh', async () => {
    const failing = () => vi.fn(async () => {
      throw new Error('offline');
    });
    const defs = { big: { ttlMs: 7 * DAY, load: failing() }, prices: { ttlMs: 5 * MINUTE, load: failing() } };
    const { datasets, clock } = setup({ defs });
    const triedAt = { big: [], prices: [] };
    // Asked every 20 seconds for three days.
    for (let second = 0; second <= 3 * 24 * 3600; second += 20) {
      clock.now = T0 + second * 1000;
      for (const name of ['big', 'prices']) {
        const before = defs[name].load.mock.calls.length;
        await datasets.get(name);
        if (defs[name].load.mock.calls.length > before) triedAt[name].push(second / 60);
      }
    }
    const gaps = (times) => times.slice(1).map((time, i) => time - times[i]);

    // 1, 2, 4, … 128 minutes, then four hours each time.
    expect(gaps(triedAt.big).slice(0, 8)).toEqual([1, 2, 4, 8, 16, 32, 64, 128]);
    expect(new Set(gaps(triedAt.big).slice(8))).toEqual(new Set([240]));
    // The prices are fresh for five minutes: 1, 2, 4, then every five minutes.
    expect(gaps(triedAt.prices).slice(0, 3)).toEqual([1, 2, 4]);
    expect(new Set(gaps(triedAt.prices).slice(3))).toEqual(new Set([5]));
  });

  it('tries the hourly figures every five minutes: they are never on the disk, and nothing is chosen without them', async () => {
    const load = vi.fn(async () => { throw new Error('offline'); });
    const { datasets, clock } = setup({ defs: { hourly: { ...DATASETS['prices-1h'], load } } });
    const triedAt = [];
    for (let second = 0; second <= 3600; second += 20) {
      clock.now = T0 + second * 1000;
      const before = load.mock.calls.length;
      await datasets.get('hourly');
      if (load.mock.calls.length > before) triedAt.push(second / 60);
    }
    expect(triedAt.slice(0, 6)).toEqual([0, 1, 3, 7, 12, 17]);
    expect(triedAt.at(-1)).toBeGreaterThanOrEqual(55);
  });

  it('shares one load between concurrent calls', async () => {
    let release;
    const load = vi.fn(() => new Promise((resolve) => {
      release = resolve;
    }));
    const { datasets } = setup({ defs: { alpha: { ttlMs: 1000, load } } });

    const first = datasets.get('alpha');
    const second = datasets.get('alpha');
    await settle();
    expect(load).toHaveBeenCalledTimes(1);

    release('alpha-new');
    expect(await first).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    expect(await second).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('starts a new load once the previous one has finished', async () => {
    const { datasets, defs, clock } = setup();
    await datasets.get('alpha');

    clock.now = T0 + 1000;
    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    await settle();
    expect(defs.alpha.load).toHaveBeenCalledTimes(2);
    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 + 1000 });
  });

  it('keeps serving a loaded value that could not be saved', async () => {
    const { datasets, cache, defs } = setup();
    cache.set.mockRejectedValueOnce(new Error('ENOSPC'));

    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    expect(datasets.status()[0].error).toBe('could not save to the cache: ENOSPC');
    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    expect(defs.alpha.load).toHaveBeenCalledTimes(1);
  });

  it('treats an unreadable cache as empty', async () => {
    const cache = fakeCache();
    cache.get.mockRejectedValue(new Error('EACCES'));
    const { datasets } = setup({ cache });

    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    expect(datasets.status()[0].error).toBeNull();
  });

  it('rejects with a RangeError for an unknown name', async () => {
    const { datasets } = setup();

    await expect(datasets.get('monsters')).rejects.toBeInstanceOf(RangeError);
    await expect(datasets.get('monsters')).rejects.toThrow('unknown dataset: monsters');
  });
});

describe('createDatasets: refresh', () => {
  it('loads the named dataset even when its cached value is fresh', async () => {
    const { datasets, defs } = setup({ cached: { alpha: { value: 'alpha-old', fetchedAt: T0 } } });

    await datasets.refresh('alpha');
    expect(defs.alpha.load).toHaveBeenCalledTimes(1);
    expect(defs.beta.load).not.toHaveBeenCalled();
    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 });
  });

  it('loads every dataset when no name is given', async () => {
    const { datasets, defs, cache } = setup();

    await datasets.refresh();
    expect(defs.alpha.load).toHaveBeenCalledTimes(1);
    expect(defs.beta.load).toHaveBeenCalledTimes(1);
    expect(cache.files.get('beta')).toEqual({ value: 'beta-new', fetchedAt: T0 });
  });

  it('resolves when a load fails and keeps the last good value', async () => {
    const { datasets, defs } = setup({ cached: { alpha: { value: 'alpha-old', fetchedAt: T0 } } });
    defs.alpha.load.mockRejectedValueOnce(new Error('HTTP 500'));

    await expect(datasets.refresh()).resolves.toBeUndefined();
    expect(datasets.status()).toEqual([
      { name: 'alpha', fetchedAt: T0, ttlMs: 1000, error: 'HTTP 500', stale: false },
      { name: 'beta', fetchedAt: T0, ttlMs: 5000, error: null, stale: false },
    ]);
    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-old', fetchedAt: T0 });
  });

  it('retries at once after a failure, without the one minute wait', async () => {
    const { datasets, defs } = setup();
    defs.alpha.load.mockRejectedValueOnce(new Error('offline'));
    await datasets.get('alpha');

    await datasets.refresh('alpha');
    expect(defs.alpha.load).toHaveBeenCalledTimes(2);
    expect(datasets.status()[0]).toEqual({ name: 'alpha', fetchedAt: T0, ttlMs: 1000, error: null, stale: false });
  });

  it('is the way past a long pause: "Refresh data" tries at once, also after a refused answer', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new WikiError('oldschool.runescape.wiki sent too few rows', 'invalid'))
      .mockRejectedValueOnce(new WikiError('oldschool.runescape.wiki sent too few rows', 'invalid'))
      .mockResolvedValue('big-new');
    const { datasets, clock } = setup({ defs: { big: { ttlMs: DAY, load } } });
    await datasets.get('big');
    clock.now = T0 + 5 * MINUTE;
    await datasets.get('big');
    expect(load).toHaveBeenCalledTimes(1);

    // The user presses the button: a try, whatever the pause. It fails again, and get() goes
    // on waiting, an hour from this failure.
    await datasets.refresh('big');
    expect(load).toHaveBeenCalledTimes(2);
    clock.now = T0 + 64 * MINUTE;
    await datasets.get('big');
    expect(load).toHaveBeenCalledTimes(2);
    // Pressed once more, it works; nothing is paused after that.
    await datasets.refresh('big');
    expect(load).toHaveBeenCalledTimes(3);
    expect(datasets.status()[0]).toMatchObject({ fetchedAt: T0 + 64 * MINUTE, error: null });
  });

  it('joins a download that get() has already started', async () => {
    let release;
    const load = vi.fn(() => new Promise((resolve) => {
      release = resolve;
    }));
    const { datasets } = setup({ defs: { alpha: { ttlMs: 1000, load } } });

    const getting = datasets.get('alpha');
    await settle();
    const refreshing = datasets.refresh('alpha');
    await settle();
    release('alpha-new');

    await refreshing;
    expect(await getting).toEqual({ value: 'alpha-new', fetchedAt: T0 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('waits for the disk read, so an old copy cannot replace a newer download', async () => {
    const cache = fakeCache();
    let finishRead;
    cache.get.mockImplementation((name) => (name === 'alpha'
      ? new Promise((resolve) => {
        finishRead = () => resolve({ value: 'alpha-old', fetchedAt: T0 - 10 });
      })
      : Promise.resolve(null)));
    const { datasets, defs } = setup({ cache });

    const refreshing = datasets.refresh('alpha');
    await settle();
    expect(defs.alpha.load).not.toHaveBeenCalled();

    finishRead();
    await refreshing;
    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 });
  });

  it('rejects with a RangeError for an unknown name and loads nothing', async () => {
    const { datasets, defs } = setup();

    await expect(datasets.refresh('monsters')).rejects.toBeInstanceOf(RangeError);
    expect(defs.alpha.load).not.toHaveBeenCalled();
    expect(defs.beta.load).not.toHaveBeenCalled();
  });
});

describe('createDatasets: status and events', () => {
  it('knows what the disk cache holds before the first get()', async () => {
    const { datasets, emit } = setup({ cached: { beta: { value: 'beta-old', fetchedAt: T0 - 10 } } });
    await settle();

    const expected = [
      { name: 'alpha', fetchedAt: null, ttlMs: 1000, error: null, stale: false },
      { name: 'beta', fetchedAt: T0 - 10, ttlMs: 5000, error: null, stale: false },
    ];
    expect(datasets.status()).toEqual(expected);
    expect(emit).toHaveBeenCalledExactlyOnceWith('data-status', expected);
  });

  // `stale` is worked out when status() is called, so it turns true by the clock alone.
  it('reports a copy as stale from the moment it reaches its ttl, and never a dataset without a copy', async () => {
    const { datasets, clock } = setup({ cached: { beta: { value: 'beta-old', fetchedAt: T0 } } });
    await settle();
    const stale = () => datasets.status().map((entry) => entry.stale);

    clock.now = T0 + 4999;
    expect(stale()).toEqual([false, false]);
    clock.now = T0 + 5000;
    expect(stale()).toEqual([false, true]);
    // A clock that was set back: the copy is dated in the future and does not count as fresh.
    clock.now = T0 - 1;
    expect(stale()).toEqual([false, true]);
  });

  it('says in the event of a failed background refresh that the copy in use is stale', async () => {
    const { datasets, defs, emit } = setup({ cached: { beta: { value: 'beta-old', fetchedAt: T0 - 5000 } } });
    defs.beta.load.mockRejectedValueOnce(new Error('offline'));
    await settle();
    emit.mockClear();

    await datasets.get('beta');
    await settle();

    expect(emit).toHaveBeenCalledExactlyOnceWith('data-status', [
      { name: 'alpha', fetchedAt: null, ttlMs: 1000, error: null, stale: false },
      { name: 'beta', fetchedAt: T0 - 5000, ttlMs: 5000, error: 'offline', stale: true },
    ]);
  });

  it('emits nothing at start when the disk cache is empty', async () => {
    const { emit } = setup();
    await settle();

    expect(emit).not.toHaveBeenCalled();
  });

  it('does not emit for the disk read when it found nothing, even if a download finished first', async () => {
    const cache = fakeCache();
    let finishBetaRead;
    cache.get.mockImplementation((name) => (name === 'beta'
      ? new Promise((resolve) => {
        finishBetaRead = () => resolve(null);
      })
      : Promise.resolve(null)));
    const { datasets, emit } = setup({ cache });

    await datasets.get('alpha');
    expect(emit).toHaveBeenCalledTimes(1);

    finishBetaRead();
    await settle();
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('emits data-status after every load attempt, successful or not', async () => {
    const { datasets, defs, emit } = setup();
    defs.beta.load.mockRejectedValueOnce(new Error('offline'));
    await settle();

    await datasets.get('alpha');
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenLastCalledWith('data-status', [
      { name: 'alpha', fetchedAt: T0, ttlMs: 1000, error: null, stale: false },
      { name: 'beta', fetchedAt: null, ttlMs: 5000, error: null, stale: false },
    ]);

    await datasets.get('beta');
    expect(emit).toHaveBeenCalledTimes(2);
    expect(emit).toHaveBeenLastCalledWith('data-status', [
      { name: 'alpha', fetchedAt: T0, ttlMs: 1000, error: null, stale: false },
      { name: 'beta', fetchedAt: null, ttlMs: 5000, error: 'offline', stale: false },
    ]);
  });

  it('does not emit for a cache hit', async () => {
    const { datasets, emit } = setup({ cached: { alpha: { value: 'alpha-old', fetchedAt: T0 } } });
    await settle();
    emit.mockClear();

    await datasets.get('alpha');
    expect(emit).not.toHaveBeenCalled();
  });

  it('survives a listener that throws', async () => {
    const { datasets, emit } = setup();
    emit.mockImplementation(() => {
      throw new Error('Object has been destroyed');
    });

    expect(await datasets.get('alpha')).toEqual({ value: 'alpha-new', fetchedAt: T0 });
  });

  it('uses the built-in datasets when no defs are given', () => {
    const datasets = createDatasets({ http: { getJson: vi.fn() }, cache: fakeCache(), now: () => T0 });

    expect(datasets.status()).toEqual([
      { name: 'mapping', fetchedAt: null, ttlMs: DAY, error: null, stale: false },
      { name: 'prices', fetchedAt: null, ttlMs: 5 * MINUTE, error: null, stale: false },
      { name: 'prices-5m', fetchedAt: null, ttlMs: 5 * MINUTE, error: null, stale: false },
      { name: 'prices-1h', fetchedAt: null, ttlMs: 15 * MINUTE, error: null, stale: false },
      { name: 'equipment', fetchedAt: null, ttlMs: DAY, error: null, stale: false },
      { name: 'aliases', fetchedAt: null, ttlMs: DAY, error: null, stale: false },
      { name: 'gear-tables', fetchedAt: null, ttlMs: DAY, error: null, stale: false },
      { name: 'item-index', fetchedAt: null, ttlMs: 7 * DAY, error: null, stale: false },
      { name: 'monsters', fetchedAt: null, ttlMs: DAY, error: null, stale: false },
      { name: 'boss-pages', fetchedAt: null, ttlMs: DAY, error: null, stale: false },
      { name: 'money-making', fetchedAt: null, ttlMs: DAY, error: null, stale: false },
      { name: 'combat-achievements', fetchedAt: null, ttlMs: DAY, error: null, stale: false },
      { name: 'slayer-tasks', fetchedAt: null, ttlMs: DAY, error: null, stale: false },
      { name: 'quests', fetchedAt: null, ttlMs: DAY, error: null, stale: false },
      { name: 'progress-pages', fetchedAt: null, ttlMs: DAY, error: null, stale: false },
    ]);
  });
});

describe('registry', () => {
  it('a loader receives the last good value as previous', async () => {
    const load = vi.fn().mockResolvedValueOnce('first').mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('third').mockResolvedValueOnce('fourth');
    const { datasets, http } = setup({ defs: { alpha: { ttlMs: 1000, load } } });

    for (let turn = 0; turn < 4; turn += 1) await datasets.refresh('alpha');

    expect(load.mock.calls).toEqual([
      [http, { previous: null }],
      [http, { previous: 'first' }],
      // The second load failed: the last good value is still the first.
      [http, { previous: 'first' }],
      [http, { previous: 'third' }],
    ]);
  });

  it('a loader receives the copy of the disk cache as previous, also one that is past its ttl', async () => {
    const { datasets, defs, http } = setup({ cached: { alpha: { value: 'alpha-old', fetchedAt: T0 - 5000 } } });

    await datasets.get('alpha');
    await settle();

    expect(defs.alpha.load).toHaveBeenCalledExactlyOnceWith(http, { previous: 'alpha-old' });
  });

  it("a definition with client 'wiki' gets the wiki client, the others the shared one", async () => {
    const defs = () => ({
      alpha: { ttlMs: 1000, load: vi.fn(async () => 'alpha-new') },
      gamma: { ttlMs: 1000, client: 'wiki', load: vi.fn(async () => 'gamma-new') },
    });

    const two = setup({ defs: defs(), wikiHttp: { getJson: vi.fn() } });
    await two.datasets.refresh();
    expect(two.wikiHttp).not.toBe(two.http);
    expect(two.defs.alpha.load).toHaveBeenCalledExactlyOnceWith(two.http, { previous: null });
    expect(two.defs.gamma.load).toHaveBeenCalledExactlyOnceWith(two.wikiHttp, { previous: null });

    // Without a wiki client both kinds get the shared one.
    const one = setup({ defs: defs() });
    await one.datasets.refresh();
    expect(one.defs.alpha.load).toHaveBeenCalledExactlyOnceWith(one.http, { previous: null });
    expect(one.defs.gamma.load).toHaveBeenCalledExactlyOnceWith(one.http, { previous: null });
  });

  // The app asks for every dataset at start, and the wiki's API is to be asked one request at
  // a time. The two tests below start the seven real loaders at once over the fixtures, with
  // limits that fit them: the thirteen golden pages with their 61 bucket rows, the item slice
  // (3543 rows, 3549 ids, 3543 rows with a value) and the monster slice (289 rows, 35 categories); the tests of those
  // two loaders show how the figures come about. The Boss pages, the money making guides and
  // the Combat Achievements are whole. The wiki lists the 85 Slayer task pages and holds nine
  // of them: the eight of the fixtures, of which "Slayer task/Dragons" has no Slayer infobox,
  // and the golden page "Slayer task/Trolls" (7 + 1 pages with the infobox).
  const LOADERS = {
    'gear-tables': (http, context) => loadGearTables(http, context, { ...GEAR_LIMITS, minTables: 61, minPages: 13, minAligned: 13 }),
    'item-index': (http, context) => loadItemIndex(http, context, { ...ITEM_LIMITS, minRows: 3543, minIds: 3549, minValues: 3543 }),
    monsters: (http, context) => loadMonsters(http, context, { ...MONSTER_LIMITS, minRows: 289, minCategories: 35 }),
    'boss-pages': (http, context) => loadBossPages(http, context, BOSS_LIMITS),
    'money-making': (http, context) => loadMoneyMaking(http, context, BOSS_LIMITS),
    'combat-achievements': (http, context) => loadCombatAchievements(http, context, BOSS_LIMITS),
    'slayer-tasks': (http, context) => loadSlayerTasks(http, context, { ...TASK_LIMITS, minTitles: 85, minInfobox: 8 }),
  };
  const fixtureWiki = () => fakeWiki({
    listed: taskList(),
    buckets: {
      recommended_equipment: rawBucketRows(),
      infobox_item: rawItemRows(),
      infobox_monster: rawMonsterRows(),
      money_making_guide: rawMoneyMaking(),
      combat_achievement: rawCombatAchievements(),
    },
    pages: [
      ...GOLDEN.map((title, i) => ({ ...rawPage(title), revid: 500 + i })),
      { title: 'Boss', revid: 601, timestamp: '2026-10-11T08:00:00Z', content: bossWikitext() },
      { title: 'Guide:Bossing Ladder', revid: 602, timestamp: '2026-10-09T19:30:00Z', content: ladderWikitext() },
      ...taskPages().map((page, i) => ({ ...page, revid: 700 + i })),
    ],
  });

  // A fetch that answers from the fake wiki after a moment and counts the calls that overlap.
  function countingFetch(wiki) {
    const seen = { inFlight: 0, most: 0 };
    const fetchImpl = async (url) => {
      seen.inFlight += 1;
      seen.most = Math.max(seen.most, seen.inFlight);
      await settle();
      const body = JSON.stringify(wiki.answer(url));
      seen.inFlight -= 1;
      return { ok: true, status: 200, headers: { get: () => 'application/json; charset=utf-8' }, text: async () => body };
    };
    return { seen, fetchImpl };
  }

  async function loadAll(maxConcurrent) {
    const wiki = fixtureWiki();
    const { seen, fetchImpl } = countingFetch(wiki);
    const shared = { getJson: vi.fn() };
    const datasets = createDatasets({
      http: shared,
      wikiHttp: createHttp({ fetchImpl, userAgent: 'GearScape/2.0.0 (OSRS account helper)', maxConcurrent }),
      cache: fakeCache(),
      now: () => T0,
      defs: Object.fromEntries(WIKI_NAMES.map((name) => [name, { ...DATASETS[name], load: LOADERS[name] }])),
    });
    // All seven at once, as the app asks for them at start.
    const entries = await Promise.all(WIKI_NAMES.map((name) => datasets.get(name)));
    return { wiki, seen, shared, datasets, values: Object.fromEntries(WIKI_NAMES.map((name, i) => [name, entries[i]?.value ?? null])) };
  }

  it('the seven wiki datasets never have two requests in flight', async () => {
    const { wiki, seen, shared, datasets, values } = await loadAll(1);

    expect(seen.most).toBe(1);
    expect(shared.getJson).not.toHaveBeenCalled();
    expect(datasets.status().map((entry) => [entry.name, entry.error])).toEqual(WIKI_NAMES.map((name) => [name, null]));
    // The gear bucket and its thirteen pages are two requests; the list of the Slayer task pages
    // and its 85 titles, 50 to a request, are three; each other dataset is one: 2 + 3 + 5.
    expect(wiki.urls).toHaveLength(10);
    expect(wiki.urls.every((url) => url.startsWith('https://oldschool.runescape.wiki/api.php?'))).toBe(true);

    expect(values['gear-tables'].order).toHaveLength(13);
    expect(Object.values(values['gear-tables'].pages).every((page) => page.aligned)).toBe(true);
    expect(values['item-index'].rows).toHaveLength(3543);
    // Downloaded with its values, so the copy is current and is not asked for again.
    expect(DATASETS['item-index'].current(values['item-index'])).toBe(true);
    expect(datasets.status().find((entry) => entry.name === 'item-index').stale).toBe(false);
    expect(values.monsters.attributesFrom).toBe('bucket');
    expect(DATASETS.monsters.current(values.monsters)).toBe(true);
    expect(Object.keys(values['boss-pages'])).toEqual(['boss', 'ladder']);
    expect(Object.keys(values['money-making'])).toHaveLength(642);
    expect(values['combat-achievements'].tasks).toHaveLength(655);
    expect(values['slayer-tasks'].titles).toHaveLength(85);
    // The nine pages the wiki holds have their text; the other 76 are pages without one.
    expect(Object.values(values['slayer-tasks'].pages).filter((page) => page.content !== null)).toHaveLength(9);
  });

  // The same start through a client that sends two at a time, as the shared one does: the
  // count above is able to see an overlap.
  it('would have two requests in flight through a client that allows two', async () => {
    const { seen } = await loadAll(2);

    expect(seen.most).toBe(2);
  });

  it('slayer-tasks is a wiki dataset with a ttl of a day', () => {
    expect(DATASETS['slayer-tasks']).toEqual({ ttlMs: DAY, client: 'wiki', load: loadSlayerTasks });
    // The newest datasets stand last: the table of the Settings view keeps its order.
    expect(Object.keys(DATASETS).slice(-3)).toEqual(['slayer-tasks', 'quests', 'progress-pages']);
  });

  it('index: quests, quest-list and progress-pages are registered with 24 h, 7 d and 24 h', async () => {
    expect(DATASETS.quests).toEqual({ ttlMs: DAY, client: 'wiki', load: loadQuests });
    expect(DATASETS['progress-pages']).toEqual({ ttlMs: DAY, client: 'wiki', load: loadProgressPages });
    // The quest list reads the table of quest names, so it stands among the definitions of the app.
    const defs = datasetDefinitions({ travelTitles: travelList(), questNames: questNames() });
    expect(Object.hasOwn(DATASETS, 'quest-list')).toBe(false);
    expect(defs['quest-list']).toEqual({ ttlMs: 7 * DAY, client: 'wiki', load: expect.any(Function) });
    expect(QUEST_LIST_TTL_MS).toBe(7 * DAY);
    // combat-achievements keeps its day and now says which copies are current: one without the
    // tasks' ids, types and words is not.
    expect(DATASETS['combat-achievements']).toEqual({ ttlMs: DAY, client: 'wiki', load: loadCombatAchievements, current: isCurrentCombatAchievements });

    // The loader of the quest list counts Recipe for Disaster once, by the table it was given: its
    // ten parts at 1 and 320 points of 159 invented quests are 330, the quest's own 10 left out.
    // Counted twice they would be 340; 319 invented points are 329 and refused.
    const rfd = [['Recipe for Disaster', 10], ...questNames().rows.filter((row) => row.parent === 'Recipe for Disaster').map((row) => [row.page, 1])];
    const invented = (points) => Array.from({ length: 159 }, (_, i) => [`Test Quest ${i + 1}`, i === 158 ? points - 2 * 158 : 2]);
    const listOf = (points) => fakeWiki({ rendered: { 'Quests/List': questListMarkup([...rfd, ...invented(points)]) } }).http;
    await expect(defs['quest-list'].load(listOf(320), { previous: null })).resolves.toEqual({ html: questListMarkup([...rfd, ...invented(320)]) });
    await expect(defs['quest-list'].load(listOf(319), { previous: null })).rejects.toThrow('the quests of the quest list are worth 329 quest points, expected at least 330');
  });

  it('the fifteen datasets and their refresh intervals', () => {
    expect(Object.entries(DATASETS).map(([name, def]) => [name, def.ttlMs, def.client ?? 'shared'])).toEqual([
      ['mapping', DAY, 'shared'],
      ['prices', 5 * MINUTE, 'shared'],
      ['prices-5m', 5 * MINUTE, 'shared'],
      ['prices-1h', 15 * MINUTE, 'shared'],
      ['equipment', DAY, 'shared'],
      ['aliases', DAY, 'shared'],
      ['gear-tables', DAY, 'wiki'],
      ['item-index', 7 * DAY, 'wiki'],
      ['monsters', DAY, 'wiki'],
      ['boss-pages', DAY, 'wiki'],
      ['money-making', DAY, 'wiki'],
      ['combat-achievements', DAY, 'wiki'],
      ['slayer-tasks', DAY, 'wiki'],
      ['quests', DAY, 'wiki'],
      ['progress-pages', DAY, 'wiki'],
    ]);
    expect(Object.keys(DATASETS).filter((name) => DATASETS[name].client === 'wiki')).toEqual([...WIKI_NAMES, 'quests', 'progress-pages']);
    for (const def of Object.values(DATASETS)) expect(def.load).toBeTypeOf('function');
    // The item index says which copies are current, one without values is not (D9), the
    // Combat Achievements, one without the tasks' ids, types and words is not (stage 3b part 1),
    // and the monsters, one whose rows lack what they attack with is not (the prayer rulings, P1).
    // The latest prices do too: a copy without the times of the trades is not.
    expect(Object.keys(DATASETS).filter((name) => Object.hasOwn(DATASETS[name], 'current'))).toEqual(['prices', 'item-index', 'monsters', 'combat-achievements']);
    expect(DATASETS['item-index'].current).toBeTypeOf('function');
    expect(DATASETS.monsters).toEqual({ ttlMs: DAY, client: 'wiki', load: loadMonsters, current: isCurrentMonsters });
  });

  it('wiki index: datasetDefinitions holds every dataset of DATASETS, quest-list and travel-pages, fresh for seven days', async () => {
    // The list the app ships with (Getting there, 5.2), as src/main/index.js hands it over.
    const list = travelList();
    const defs = datasetDefinitions({ travelTitles: list, questNames: questNames() });

    // Every dataset of DATASETS as it is, then quest-list, and travel-pages last: the table of the
    // Settings view keeps the order of the registry.
    expect(Object.keys(defs)).toEqual([...Object.keys(DATASETS), 'quest-list', 'travel-pages']);
    for (const name of Object.keys(DATASETS)) expect(defs[name], name).toBe(DATASETS[name]);
    expect(Object.hasOwn(DATASETS, 'travel-pages')).toBe(false);
    expect(defs['travel-pages']).toEqual({ ttlMs: 7 * DAY, client: 'wiki', load: expect.any(Function) });
    expect(TRAVEL_PAGES_TTL_MS).toBe(7 * DAY);

    // Its loader asks for the titles of the list: places, then Konar's areas, then monster pages,
    // each once, 50 to a request. A wiki without those pages answers every title as missing, so
    // the load fails after its first round, and that round shows what it asks for.
    const titles = travelPageTitles(list);
    expect(titles).toEqual([...new Set([...list.places, ...list.konarAreas, ...list.monsterPages])]);
    // As built after Q1 (her page saved): 288 places, 61 areas of Konar's, 56 of them places as
    // well, 578 monster pages (637 offered, 59 of them of no main-game place and not asked for: 33
    // gone, 2 of Deadman Mode, 10 of the PvM Arena, 13 of the Nightmare Zone, 1 of a League; review
    // of 2026-10-15 after Q1, finding 5); Araxxor and Vet'ion are a place and a monster page:
    // 288 + (61 - 56) + 578 - 2 = 869 titles, in 18 requests (17 of 50 and one of 19).
    expect(titles).toHaveLength(869);
    const wiki = fakeWiki();
    await expect(defs['travel-pages'].load(wiki.http, { previous: null })).rejects.toThrow(WikiError);
    expect(wiki.pageRequests()).toHaveLength(18);
    expect(wiki.pageRequests().every((request) => request.content)).toBe(true);
    expect(wiki.pageRequests().flatMap((request) => request.titles)).toEqual(titles);
    expect(wiki.pageRequests().map((request) => request.titles.length)).toEqual([...Array(17).fill(50), 19]);

    // Without the list there is nothing to ask for: the app cannot start that way.
    // The app's definitions rest between two requests of travel-pages (TRAVEL_PAGES_PAUSE_MS of
    // src/main/index.js); without pauseMs they do not.
    const rested = [];
    const two = { ...list, places: Array.from({ length: 60 }, (_, i) => `Test place ${String(i).padStart(2, '0')}`), monsterPages: [], konarAreas: [] };
    await expect(datasetDefinitions({ travelTitles: two, questNames: questNames(), pauseMs: 1200, sleep: (ms) => { rested.push(ms); return Promise.resolve(); } })['travel-pages'].load(fakeWiki().http, { previous: null })).rejects.toThrow(WikiError);
    expect(rested).toEqual([1200]);
    expect(() => datasetDefinitions()).toThrow(TypeError);
    expect(() => datasetDefinitions({ travelTitles: null, questNames: questNames() })).toThrow(TypeError);
    expect(() => datasetDefinitions({ travelTitles: { places: [] }, questNames: questNames() })).toThrow(TypeError);
    // Nor without the table of quest names: the quest list would count Recipe for Disaster twice.
    expect(() => datasetDefinitions({ travelTitles: list })).toThrow(TypeError);
    expect(() => datasetDefinitions({ travelTitles: list, questNames: { rows: null } })).toThrow(TypeError);
  });

  it('wiki index: the registry asks for travel-pages through the wiki client, and keeps it for seven days', async () => {
    const wiki = fakeWiki({ pages: [{ title: 'Test Dungeon', revid: 1, timestamp: '2026-10-15T00:00:00Z', content: '==Transportation==\n* Walk.\n' }] });
    const shared = { getJson: vi.fn() };
    const clock = { now: T0 };
    const list = { generatedAt: '2026-10-15', places: ['Test Dungeon'], monsterPages: [], konarAreas: [] };
    const datasets = createDatasets({ http: shared, wikiHttp: wiki.http, cache: fakeCache(), now: () => clock.now, defs: datasetDefinitions({ travelTitles: list, questNames: questNames() }) });

    const entry = await datasets.get('travel-pages');

    expect(shared.getJson).not.toHaveBeenCalled();
    expect(wiki.pageRequests()).toEqual([{ content: true, titles: ['Test Dungeon'] }]);
    // The registry hands a loader its last good value and no clock: the pages are checked at the
    // time of the machine, as the gear pages are.
    expect(entry).toEqual({
      fetchedAt: T0,
      value: {
        pages: { 'Test Dungeon': { title: 'Test Dungeon', asked: ['Test Dungeon'], revid: 1, timestamp: '2026-10-15T00:00:00Z', section: { heading: 'Transportation', body: '\n* Walk.\n' }, locLines: [] } },
        order: ['Test Dungeon'],
        checkedAt: expect.any(Number),
      },
    });
    expect(datasets.status().map((status) => status.name)).toEqual([...Object.keys(DATASETS), 'quest-list', 'travel-pages']);

    // Six days on the copy is fresh and nothing is asked; on the seventh the revision check runs.
    clock.now = T0 + 7 * DAY - 1;
    await datasets.get('travel-pages');
    expect(wiki.pageRequests()).toHaveLength(1);
    clock.now = T0 + 7 * DAY;
    await datasets.get('travel-pages');
    await vi.waitFor(() => expect(wiki.pageRequests()).toEqual([{ content: true, titles: ['Test Dungeon'] }, { content: false, titles: ['Test Dungeon'] }]));
  });

  it('the wiki datasets load through the client they are handed, with the limits of their loaders', async () => {
    // An empty wiki refuses every bucket, has no page and lists none: each loader fails at its
    // first request.
    const wiki = fakeWiki();
    const shared = { getJson: vi.fn() };
    const datasets = createDatasets({ http: shared, wikiHttp: wiki.http, cache: fakeCache(), now: () => T0 });

    await Promise.all(WIKI_NAMES.map((name) => datasets.refresh(name)));

    expect(shared.getJson).not.toHaveBeenCalled();
    expect(datasets.status().filter((entry) => WIKI_NAMES.includes(entry.name)).map((entry) => [entry.name, entry.error])).toEqual([
      ['gear-tables', 'oldschool.runescape.wiki refused the bucket query'],
      ['item-index', 'oldschool.runescape.wiki refused the bucket query'],
      ['monsters', 'oldschool.runescape.wiki refused the bucket query'],
      ['boss-pages', 'oldschool.runescape.wiki has no text for the page Boss'],
      ['money-making', 'oldschool.runescape.wiki refused the bucket query'],
      ['combat-achievements', 'oldschool.runescape.wiki refused the bucket query'],
      ['slayer-tasks', 'oldschool.runescape.wiki lists 0 Slayer task pages, expected at least 70'],
    ]);
  });
});

describe('shell', () => {
  // The registry imports every loader. A loader that imported the registry back would close a
  // circle, in which one of the two sees the other half-built.
  it('no file under src/main/wiki imports ./index.js', () => {
    const files = readdirSync(WIKI_DIR).filter((name) => name.endsWith('.js')).sort();
    const specifiers = (file) => [...readFileSync(path.join(WIKI_DIR, file), 'utf8').matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
    const reachesIndex = (specifier) => specifier.startsWith('.')
      && [WIKI_DIR, path.join(WIKI_DIR, 'index'), path.join(WIKI_DIR, 'index.js')].includes(path.resolve(WIKI_DIR, specifier));

    expect(files).toEqual(['api.js', 'bossSources.js', 'equipment.js', 'gearTables.js', 'index.js', 'itemIndex.js', 'monsters.js', 'prices.js', 'progressSources.js', 'slayerTasks.js', 'travelPages.js']);
    // The scan finds imports, and knows every way of writing the registry's path.
    expect(specifiers('index.js')).toContain('./api.js');
    expect(['./index.js', './index', '.', './', '../wiki/index.js', '../wiki'].every(reachesIndex)).toBe(true);
    expect(reachesIndex('./itemIndex.js')).toBe(false);
    expect(files.flatMap((file) => specifiers(file).filter(reachesIndex).map((specifier) => `${file} imports ${specifier}`))).toEqual([]);
  });

  // Only a smoke run starts src/main/index.js, and a smoke run has no network: nothing else
  // would notice the wiki datasets going back to the client that sends two requests at a time.
  it('src/main/index.js hands the registry a wiki client that sends one request at a time', () => {
    const main = readFileSync(path.join(WIKI_DIR, '../index.js'), 'utf8');

    // One request at a time, and a minute for each: the gear tables are 2.7 MB in one answer, and the
    // 20 seconds of the shared client would end every try on a slow connection.
    expect(main).toMatch(/\bconst WIKI_API_TIMEOUT_MS = 60000;/);
    expect(main).toMatch(/\bwikiHttp:\s*createHttp\(\{\s*fetchImpl,\s*userAgent:\s*agent,\s*onServerTime,\s*timeoutMs:\s*WIKI_API_TIMEOUT_MS,\s*maxConcurrent:\s*1\s*\}\)/);
    // Prices and the calculator files keep the shared client.
    expect(main).toMatch(/\bconst http = createHttp\(\{\s*fetchImpl,\s*userAgent:\s*agent,\s*onServerTime\s*\}\);/);
    expect(main).toMatch(/\bcreateDatasets\(\{\s*http,/);
    // The price history of single items shares it too.
    expect(main).toMatch(/\bcreateTimeseriesCache\(\{\s*http\s*\}\)/);
  });
});

describe('DATASETS', () => {
  const mappingRows = Array.from({ length: 3000 }, (_, i) => ({ id: i + 1, name: `Item ${i + 1}`, icon: 'Item.png', members: true, limit: 8, highalch: 60 }));
  const equipmentRows = Array.from({ length: 4000 }, (_, i) => ({ id: i + 1, name: `Item ${i + 1}`, slot: 'ring' }));
  const aliasEntries = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [String(10000 + i), i + 1]));
  // A price answer with `size` priced items, in the shape of the API.
  const latest = (size) => ({
    data: Object.fromEntries(Array.from({ length: size }, (_, i) => [String(i + 1), { high: 800 + i, highTime: 1, low: 700 + i, lowTime: 2 }])),
  });
  const [equipmentCdn, equipmentMirror] = EQUIPMENT_URLS.equipment;
  const [aliasesCdn, aliasesMirror] = EQUIPMENT_URLS.aliases;

  it('loads the item mapping from the prices API', async () => {
    const http = { getJson: vi.fn(async () => mappingRows) };

    const mapping = await DATASETS.mapping.load(http);
    expect(http.getJson).toHaveBeenCalledExactlyOnceWith(`${PRICES_BASE}/mapping`);
    expect(mapping[1]).toEqual({ id: 1, name: 'Item 1', icon: 'Item.png', members: true, limit: 8, highalch: 60 });
  });

  it('loads the latest prices from the prices API', async () => {
    const http = { getJson: vi.fn(async () => latest(1000)) };

    const prices = await DATASETS.prices.load(http);
    expect(Object.keys(prices)).toHaveLength(1000);
    expect(prices[1]).toEqual({ high: 800, low: 700, highTime: 1, lowTime: 2 });
    expect(http.getJson).toHaveBeenCalledExactlyOnceWith(`${PRICES_BASE}/latest`, { noStore: true });
  });

  it.each([
    ['an empty answer', { data: {} }, 0],
    ['an answer one item short of the minimum', latest(999), 999],
    // 2,000 entries, of which only the first 500 carry a price: what counts is the priced ones.
    ['an answer whose entries are mostly without a price', { data: { ...latest(500).data, ...Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [String(5000 + i), { high: null, low: null }])) } }, 500],
  ])('rejects %s as a price answer', async (_label, answer, counted) => {
    const http = { getJson: vi.fn(async () => answer) };

    await expect(DATASETS.prices.load(http)).rejects.toHaveProperty(
      'message',
      `latest prices: ${counted} priced items, expected at least 1000`,
    );
  });

  // Spec section 6: a parser checks a minimum row count before the cache is replaced, and a
  // failed or invalid refresh keeps the last good copy.
  it('rejects a price answer with too few rows and keeps the last good copy', async () => {
    const good = { value: { 4151: { high: 800, low: 700 } }, fetchedAt: T0 - 10 * MINUTE };
    const cache = fakeCache({ prices: good });
    const http = { getJson: vi.fn(async () => ({ data: {} })) };
    const emit = vi.fn();
    const datasets = createDatasets({ http, cache, now: () => T0, emit });

    // Ten minutes old, so get() answers with it and asks the API in the background. That answer is refused.
    expect(await datasets.get('prices')).toEqual(good);
    await settle();

    expect(http.getJson).toHaveBeenCalledExactlyOnceWith(`${PRICES_BASE}/latest`, { noStore: true });
    expect(cache.set).not.toHaveBeenCalled();
    expect(cache.files.get('prices')).toEqual(good);
    expect(datasets.status().find((entry) => entry.name === 'prices')).toEqual({
      name: 'prices',
      fetchedAt: T0 - 10 * MINUTE,
      ttlMs: 5 * MINUTE,
      error: 'latest prices: 0 priced items, expected at least 1000',
      stale: true,
    });

    // The same through the Refresh data button.
    await datasets.refresh('prices');
    expect((await datasets.get('prices')).value).toBe(good.value);
    expect(cache.set).not.toHaveBeenCalled();
  });

  // Builds before the trading assistant stored { high, low } alone. Such a copy says nothing of when
  // an item was traded, so it is asked for again however young it is.
  describe('a copy of the latest prices without the times of the trades', () => {
    const legacy = Object.fromEntries(Object.entries(latest(1000).data).map(([id, { high, low }]) => [id, { high, low }]));
    const young = { value: legacy, fetchedAt: T0 - MINUTE };
    const priceStatus = (datasets) => datasets.status().find((entry) => entry.name === 'prices');
    const start = (cached, getJson) => {
      const http = { getJson: vi.fn(getJson) };
      const cache = fakeCache(cached);
      return { http, cache, datasets: createDatasets({ http, cache, now: () => T0, defs: { mapping: DATASETS.mapping, prices: DATASETS.prices } }) };
    };

    it('is stale while it is young, and asked for again at once', async () => {
      const { datasets, http } = start({ prices: young }, () => new Promise(() => {}));

      expect(await datasets.get('prices')).toEqual(young);
      expect(http.getJson).toHaveBeenCalledExactlyOnceWith(`${PRICES_BASE}/latest`, { noStore: true });
      expect(priceStatus(datasets)).toMatchObject({ fetchedAt: T0 - MINUTE, stale: true });
    });

    it('is replaced in memory and on disk by the live answer', async () => {
      const { datasets, cache } = start({ prices: young }, async () => latest(1000));

      await datasets.get('prices');
      await settle();

      const live = { value: parseLatest(latest(1000)), fetchedAt: T0 };
      expect(await datasets.get('prices')).toEqual(live);
      expect(cache.files.get('prices')).toEqual(live);
      expect(priceStatus(datasets)).toMatchObject({ error: null, stale: false });
    });

    it('stays stale, with the error, where the download fails, and is not written again', async () => {
      const { datasets, cache } = start({ prices: young }, async () => {
        throw new Error('offline');
      });

      await datasets.get('prices');
      await settle();

      // The last good copy is still there for what only needs a price.
      expect(await datasets.get('prices')).toEqual(young);
      expect(priceStatus(datasets)).toMatchObject({ fetchedAt: T0 - MINUTE, error: 'offline', stale: true });
      expect(cache.set).not.toHaveBeenCalled();
    });

    it('leaves a copy that has the times, and the other datasets, as they are', async () => {
      const mapping = { value: { 2: { id: 2, name: 'Cannonball' } }, fetchedAt: T0 - MINUTE };
      const prices = { value: parseLatest(latest(1000)), fetchedAt: T0 - MINUTE };
      const { datasets, http, cache } = start({ mapping, prices }, async () => latest(1000));

      expect(await datasets.get('prices')).toEqual(prices);
      expect(await datasets.get('mapping')).toEqual(mapping);
      expect(priceStatus(datasets).stale).toBe(false);

      // Beside a legacy copy of the prices the item list is left alone just the same.
      const beside = start({ mapping, prices: young }, async () => latest(1000));
      await beside.datasets.get('prices');
      expect(await beside.datasets.get('mapping')).toEqual(mapping);
      await settle();
      expect(beside.http.getJson.mock.calls).toEqual([[`${PRICES_BASE}/latest`, { noStore: true }]]);
      expect(http.getJson).not.toHaveBeenCalled();
      expect(cache.set).not.toHaveBeenCalled();
    });
  });

  it('loads equipment from the CDN with the content-type check on', async () => {
    const http = { getJson: vi.fn(async () => equipmentRows) };

    expect(await DATASETS.equipment.load(http)).toBe(equipmentRows);
    expect(http.getJson).toHaveBeenCalledExactlyOnceWith(equipmentCdn, { anyContentType: false });
  });

  it('falls back to the GitHub mirror, accepting text/plain, when the CDN request fails', async () => {
    const http = { getJson: vi.fn().mockRejectedValueOnce(new Error('tools.runescape.wiki answered HTTP 503')).mockResolvedValueOnce(equipmentRows) };

    expect(await DATASETS.equipment.load(http)).toBe(equipmentRows);
    expect(http.getJson).toHaveBeenNthCalledWith(1, equipmentCdn, { anyContentType: false });
    expect(http.getJson).toHaveBeenNthCalledWith(2, equipmentMirror, { anyContentType: true });
  });

  it('falls back to the mirror when the CDN file does not validate', async () => {
    const http = { getJson: vi.fn().mockResolvedValueOnce(equipmentRows.slice(0, 10)).mockResolvedValueOnce(equipmentRows) };

    expect(await DATASETS.equipment.load(http)).toBe(equipmentRows);
    expect(http.getJson).toHaveBeenCalledTimes(2);
  });

  it('fails with the reason from each host when every URL fails', async () => {
    // The HTTP client's messages name the host already; a validation message gets it added.
    const http = { getJson: vi.fn().mockRejectedValueOnce(new Error('tools.runescape.wiki answered HTTP 503')).mockResolvedValueOnce([]) };

    await expect(DATASETS.equipment.load(http)).rejects.toHaveProperty(
      'message',
      'tools.runescape.wiki answered HTTP 503; raw.githubusercontent.com: equipment: 0 rows, expected at least 4000',
    );
  });

  it('loads aliases the same way: CDN first, then the mirror', async () => {
    const http = { getJson: vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(aliasEntries) };

    const aliases = await DATASETS.aliases.load(http);
    expect(aliases[10000]).toBe(1);
    expect(http.getJson).toHaveBeenNthCalledWith(1, aliasesCdn, { anyContentType: false });
    expect(http.getJson).toHaveBeenNthCalledWith(2, aliasesMirror, { anyContentType: true });
  });

});

// An answer of /5m or /1h with `size` items, in the shape of the API.
const averaged = (size, price = 100) => ({
  timestamp: Math.floor(Date.now() / 1000) - 480,
  data: Object.fromEntries(Array.from({ length: size }, (_, i) => [String(i + 1), { avgHighPrice: price + i, highPriceVolume: 3, avgLowPrice: price - 0.5, lowPriceVolume: 0 }])),
});

// The clock of this computer has no say in whether the averages are current.
describe('DATASETS: prices-5m and the time of its block', () => {
  const load = (startedAgo, sentAt) => DATASETS['prices-5m'].load({
    getJson: async (_url, { onDate }) => {
      onDate(sentAt);
      return { ...averaged(100), timestamp: (sentAt - startedAgo) / 1000 };
    },
  });

  it('takes a current block on a computer whose clock is hours off', async () => {
    for (const off of [-3, 1, 3]) expect(Object.keys(await load(8 * MINUTE, Date.now() - off * 60 * MINUTE))).toHaveLength(100);
  });

  it('refuses an old block on a computer whose clock is as far behind', async () => {
    await expect(load(60 * MINUTE, Date.now() + 60 * MINUTE)).rejects.toThrow('5m prices: the newest averages began 60 minutes ago');
  });
});

// Asked for without a time, the wiki answers with an hour that ended up to an hour and a half ago.
describe('DATASETS: prices-1h and the hour it is of', () => {
  const HOUR = 60 * MINUTE;
  const lastHour = (at) => (Math.floor(at / HOUR) - 1) * 3600;
  // sentAt: what the server says the time is. answers: by the hour asked for, else the plain one.
  const load = async ({ sentAt = Date.now(), empty = [] } = {}) => {
    const asked = [];
    const value = await DATASETS['prices-1h'].load({
      getJson: async (url, { noStore, onDate }) => {
        asked.push(url.slice(PRICES_BASE.length));
        expect(noStore).toBe(true);
        onDate?.(sentAt);
        return empty.includes(asked.length) ? { data: {}, timestamp: 1 } : averaged(100, asked.length * 1000);
      },
    });
    return { asked, from: value[1].avgHighPrice / 1000 };
  };

  it('asks for the last whole hour by its time', async () => {
    const wanted = lastHour(Date.now());
    expect(await load()).toEqual({ asked: [`/1h?timestamp=${wanted}`], from: 1 });
  });

  it('takes the newest the wiki has where that hour is not worked out yet', async () => {
    const { asked, from } = await load({ empty: [1] });
    expect(asked).toEqual([expect.stringMatching(/^\/1h\?timestamp=\d+$/), '/1h']);
    expect(from).toBe(2);
  });

  it('does the same on a computer whose clock names another hour than that of the server', async () => {
    for (const off of [-3, 2]) expect(await load({ sentAt: Date.now() + off * HOUR })).toMatchObject({ asked: [expect.anything(), '/1h'], from: 2 });
  });

  it('is asked for again well within the hour', () => {
    expect(DATASETS['prices-1h'].ttlMs).toBe(15 * MINUTE);
  });
});

describe.each([
  ['prices-5m', '/5m', 5 * MINUTE, '5m prices'],
  ['prices-1h', '/1h?timestamp=', 15 * MINUTE, '1h prices'],
])('DATASETS: %s', (name, path_, ttlMs, label) => {
  const make = (http, cache = fakeCache()) => createDatasets({ http, wikiHttp: { getJson: vi.fn() }, cache, now: () => T0, defs: { [name]: DATASETS[name] } });

  it('loads the averaged prices through the shared client and shows in status()', async () => {
    const http = { getJson: vi.fn(async () => averaged(100)) };
    const datasets = make(http);

    const entry = await datasets.get(name);

    expect(http.getJson).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(`${PRICES_BASE}${path_}`), { noStore: true, onDate: expect.any(Function) });
    expect(Object.keys(entry.value)).toHaveLength(100);
    expect(entry.value[1]).toEqual({ avgHighPrice: 100, avgLowPrice: 99.5, highPriceVolume: 3, lowPriceVolume: 0 });
    expect(datasets.status()).toEqual([{ name, fetchedAt: T0, ttlMs, error: null, stale: false }]);
    expect(Object.hasOwn(DATASETS[name], 'client')).toBe(false);
  });

  it('keeps the last good copy, held in memory, when the load throws', async () => {
    const cache = fakeCache();
    const datasets = make({ getJson: vi.fn().mockResolvedValueOnce(averaged(100)).mockResolvedValue({ data: {} }) }, cache);
    const good = await datasets.get(name);

    await datasets.refresh(name);

    expect(await datasets.get(name)).toEqual(good);
    expect(cache.set).not.toHaveBeenCalled();
    expect(datasets.status()[0].error).toBe(`${label}: 0 priced items, expected at least 100`);
  });
});

// The averaged prices and volumes live in memory only. The latest prices and the item list keep
// the one copy on disk they always had.
describe('createDatasets: memory-only datasets', () => {
  const MARKET = ['prices-5m', 'prices-1h'];
  const DISK = ['mapping', 'prices'];
  const stored = { value: 'from-disk', fetchedAt: T0 - 1 };

  // The registry's own definitions, so their policy is the one under test, over loads that answer at
  // once. What they answer with stands for a value, so no definition judges its form.
  const defsOf = (load = async () => 'downloaded') => Object.fromEntries([...DISK, ...MARKET].map((name) => [name, { ...DATASETS[name], load, current: undefined }]));
  const calledFor = (spy) => spy.mock.calls.map(([name]) => name).sort();

  it('are the two averaged price datasets and no other', () => {
    expect(Object.keys(DATASETS).filter((name) => DATASETS[name].persist === false)).toEqual(MARKET);
    const defs = datasetDefinitions({ travelTitles: travelList(), questNames: questNames() });
    expect(Object.keys(defs).filter((name) => defs[name].persist === false)).toEqual(MARKET);
  });

  // Chromium keeps answers on disk as well, in a cache of its own under the app's one: a request
  // has to say no-store, or what is held in memory here is written there. The latest prices and the
  // mapping are stored by the app itself and are asked for as before.
  // The latest prices as well: their one copy on disk is that of the app itself, and an answer sure to come from the server
  // tells the time (main/clock.js).
  it('are asked for with no-store, as the latest prices and the price history of an item are', async () => {
    const sent = new Map();
    const fetchImpl = vi.fn(async (url, init) => {
      sent.set(url.slice(PRICES_BASE.length + 1).split('?')[0], init.cache);
      throw new Error('offline');
    });
    const http = createHttp({ fetchImpl, userAgent: 'GearScape/test' });
    const datasets = createDatasets({ http, cache: fakeCache(), defs: Object.fromEntries([...DISK, ...MARKET].map((name) => [name, DATASETS[name]])) });

    await datasets.refresh();
    await createTimeseriesCache({ http }).get(4151, '24h').catch(() => {});

    expect(Object.fromEntries(sent)).toEqual({ mapping: undefined, latest: 'no-store', '5m': 'no-store', '1h': 'no-store', timeseries: 'no-store' });
    // The fetch the clients are given in a normal run hands on what they asked for.
    expect(readFileSync(path.join(WIKI_DIR, '../index.js'), 'utf8')).toMatch(/net\.fetch\(url, \{ \.\.\.init,/);
  });

  it('are never written to the cache after a download or a refresh, while the others are', async () => {
    const { datasets, cache } = setup({ defs: defsOf() });

    for (const name of [...DISK, ...MARKET]) await datasets.get(name);
    await datasets.refresh();

    expect(calledFor(cache.set)).toEqual(['mapping', 'mapping', 'prices', 'prices']);
    expect([...cache.files.keys()].sort()).toEqual(DISK);
    for (const name of MARKET) expect(await datasets.get(name)).toEqual({ value: 'downloaded', fetchedAt: T0 });
    expect(datasets.status().map(({ error }) => error)).toEqual([null, null, null, null]);
  });

  it('are never read from the cache, at start or later, while the others are', async () => {
    const { datasets, cache } = setup({ defs: defsOf() });
    await settle();
    for (const name of [...DISK, ...MARKET]) await datasets.get(name);
    await datasets.refresh();

    expect(calledFor(cache.get)).toEqual(DISK);
  });

  it('have a copy left on disk removed once, at start', async () => {
    const cached = Object.fromEntries([...DISK, ...MARKET].map((name) => [name, stored]));
    const { datasets, cache } = setup({ cached, defs: defsOf() });
    await settle();

    expect(calledFor(cache.remove)).toEqual([...MARKET].sort());
    expect([...cache.files.keys()].sort()).toEqual(DISK);

    for (const name of MARKET) await datasets.get(name);
    await datasets.refresh();
    expect(calledFor(cache.remove)).toEqual([...MARKET].sort());
  });

  // A restart: nothing in memory, and a copy on disk that an earlier build left there.
  it('after a restart hold nothing until a download, whatever the disk holds', async () => {
    let release;
    const answer = new Promise((resolve) => {
      release = resolve;
    });
    const cached = Object.fromEntries([...DISK, ...MARKET].map((name) => [name, stored]));
    // A disk that could not be cleared: the copy still must not be read.
    const cache = fakeCache(cached);
    cache.remove.mockRejectedValue(new Error('EPERM'));
    const { datasets, emit } = setup({ cache, defs: defsOf(() => answer) });
    await settle();

    const held = Object.fromEntries(datasets.status().map(({ name, fetchedAt }) => [name, fetchedAt]));
    expect(held).toEqual({ mapping: T0 - 1, prices: T0 - 1, 'prices-5m': null, 'prices-1h': null });
    expect(emit).toHaveBeenCalledWith('data-status', datasets.status());
    for (const name of MARKET) expect(await datasets.get(name, { wait: false })).toBeNull();

    release('downloaded');
    await settle();
    for (const name of MARKET) expect(await datasets.get(name)).toEqual({ value: 'downloaded', fetchedAt: T0 });
    expect(cache.set).not.toHaveBeenCalled();
    expect(cache.get.mock.calls.map(([name]) => name)).not.toEqual(expect.arrayContaining([expect.stringMatching(/^prices-/)]));
  });

  it.each(MARKET)('%s: over the real cache, a restart neither reads nor writes a file', async (name) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-memory-only-'));
    try {
      await createCache(dir).set(name, 'from-disk', T0 - 1);
      await createCache(dir).set('prices', 'from-disk', T0 - 1);
      const load = vi.fn(async () => 'downloaded');
      const start = () => createDatasets({ http: {}, cache: createCache(dir), now: () => T0, defs: { prices: { ...DATASETS.prices, load, current: undefined }, [name]: { ...DATASETS[name], load } } });

      const datasets = start();
      expect(await datasets.get(name)).toEqual({ value: 'downloaded', fetchedAt: T0 });
      expect(await datasets.get('prices')).toEqual({ value: 'from-disk', fetchedAt: T0 - 1 });
      expect(await readdir(dir)).toEqual(['prices.json']);

      // And again: the download of the session before is not there either.
      const restarted = start();
      expect(await restarted.get(name, { wait: false })).toBeNull();
      await settle();
      expect(await readdir(dir)).toEqual(['prices.json']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it.each(MARKET)('%s: a failed download keeps the copy in memory, says so and backs off', async (name) => {
    const load = vi.fn().mockResolvedValueOnce('good').mockRejectedValue(new Error('offline'));
    const { datasets, clock, cache, emit } = setup({ defs: { [name]: { ...DATASETS[name], load } } });
    const { ttlMs } = DATASETS[name];
    await datasets.get(name);

    clock.now = T0 + ttlMs;
    emit.mockClear();
    expect(await datasets.get(name)).toEqual({ value: 'good', fetchedAt: T0 });
    await settle();
    expect(datasets.status()).toEqual([{ name, fetchedAt: T0, ttlMs, error: 'offline', stale: true }]);
    expect(emit).toHaveBeenCalledExactlyOnceWith('data-status', datasets.status());

    // Within the pause no new try; after it, one.
    clock.now = T0 + ttlMs + MINUTE - 1;
    await datasets.get(name);
    expect(load).toHaveBeenCalledTimes(2);
    clock.now = T0 + ttlMs + MINUTE;
    await datasets.get(name);
    await settle();
    expect(load).toHaveBeenCalledTimes(3);

    load.mockResolvedValue('recovered');
    await datasets.refresh(name);
    expect(datasets.status()).toEqual([{ name, fetchedAt: clock.now, ttlMs, error: null, stale: false }]);
    expect(cache.set).not.toHaveBeenCalled();
    expect(cache.get).not.toHaveBeenCalled();
  });
});

describe('createTimeseriesCache', () => {
  const answer = { timestep: 300, data: [{ timestamp: 10, avgHighPrice: 5, avgLowPrice: null, highPriceVolume: 1, lowPriceVolume: 0 }] };
  const series = { timestep: 300, points: answer.data };
  const url = (id, lookback) => `${PRICES_BASE}/timeseries?id=${id}&lookback=${lookback}`;

  function make(options = {}) {
    const clock = { now: T0 };
    const http = { getJson: vi.fn(async () => answer) };
    return { clock, http, cache: createTimeseriesCache({ http, now: () => clock.now, ...options }) };
  }
  const asked = (http) => http.getJson.mock.calls.map(([called]) => called);

  it('asks with id and lookback and returns the parsed series', async () => {
    const { cache, http } = make();

    expect(await cache.get(4151, '24h')).toEqual(series);
    expect(asked(http)).toEqual([url(4151, '24h')]);
  });

  it('answers a second get of the same key without asking again, and keys by both parts', async () => {
    const { cache, http } = make();

    await cache.get(4151, '24h');
    expect(await cache.get(4151, '24h')).toEqual(series);
    expect(http.getJson).toHaveBeenCalledTimes(1);
    await cache.get(4151, '7d');
    await cache.get(2, '24h');
    expect(asked(http)).toEqual([url(4151, '24h'), url(4151, '7d'), url(2, '24h')]);
  });

  it('sends one request for two callers of the same key', async () => {
    const { cache, http } = make();

    await Promise.all([cache.get(2, '6h'), cache.get(2, '6h')]);
    expect(http.getJson).toHaveBeenCalledTimes(1);
  });

  it('asks again once the copy is past its ttl, or dated in the future', async () => {
    const { cache, http, clock } = make();

    await cache.get(2, '6h');
    clock.now = T0 + 5 * MINUTE - 1;
    await cache.get(2, '6h');
    expect(http.getJson).toHaveBeenCalledTimes(1);
    clock.now = T0 + 5 * MINUTE;
    await cache.get(2, '6h');
    expect(http.getJson).toHaveBeenCalledTimes(2);
    clock.now = T0;
    await cache.get(2, '6h');
    expect(http.getJson).toHaveBeenCalledTimes(3);
  });

  it('takes an older copy from a caller that says how old it may be', async () => {
    const { cache, http, clock } = make();

    await cache.get(2, '24h');
    clock.now = T0 + 10 * MINUTE - 1;
    expect(await cache.get(2, '24h', { maxAgeMs: 10 * MINUTE })).toEqual(series);
    expect(http.getJson).toHaveBeenCalledTimes(1);
    clock.now = T0 + 10 * MINUTE;
    await cache.get(2, '24h', { maxAgeMs: 10 * MINUTE });
    expect(http.getJson).toHaveBeenCalledTimes(2);
  });

  it('says what it holds without asking for it', async () => {
    const { cache, http } = make({ max: 1 });
    expect(cache.held(2, '24h')).toBeNull();

    const loading = cache.get(2, '24h');
    expect(cache.held(2, '24h')).toBeNull(); // on its way
    await loading;
    expect(cache.held(2, '24h')).toEqual(series);
    expect(cache.held(2, '6h')).toBeNull();

    await cache.get(3, '24h');
    expect(cache.held(2, '24h')).toBeNull(); // evicted
    http.getJson.mockRejectedValueOnce(new Error('offline'));
    await expect(cache.get(4, '24h')).rejects.toThrow('offline');
    expect(cache.held(4, '24h')).toBeNull();
    expect(http.getJson).toHaveBeenCalledTimes(3);
  });

  it('goes on holding the earlier copy while a newer one is on its way, and where it does not come', async () => {
    const { cache, http, clock } = make();
    await cache.get(2, '24h');
    clock.now = T0 + 6 * MINUTE;
    const newer = { timestep: 300, data: [{ ...answer.data[0], timestamp: 20 }] };
    let settle;
    http.getJson.mockImplementationOnce(() => new Promise((resolve, reject) => { settle = { resolve, reject }; }));
    const failing = cache.get(2, '24h');
    expect(cache.held(2, '24h')).toEqual(series);
    settle.reject(new Error('offline'));
    await expect(failing).rejects.toThrow('offline');
    expect(cache.held(2, '24h')).toEqual(series);
    // The failed answer is not taken for a copy: who wants a newer one asks again, who does not gets the old one.
    expect(await cache.get(2, '24h', { maxAgeMs: 10 * MINUTE })).toEqual(series);
    expect(http.getJson).toHaveBeenCalledTimes(2);
    http.getJson.mockResolvedValueOnce(newer);
    expect((await cache.get(2, '24h')).points[0].timestamp).toBe(20);
    expect(cache.held(2, '24h').points[0].timestamp).toBe(20);
  });

  it('holds a copy for a caller that says how old it may be no longer than that', async () => {
    const { cache, http, clock } = make();
    await cache.get(2, '24h');
    clock.now = T0 + 20 * MINUTE - 1;
    expect(cache.held(2, '24h', { maxAgeMs: 20 * MINUTE })).toEqual(series);
    clock.now = T0 + 20 * MINUTE;
    expect(cache.held(2, '24h', { maxAgeMs: 20 * MINUTE })).toBeNull();
    expect(cache.held(2, '24h')).toEqual(series);
    // A request that fails does not make the copy it was to replace any younger.
    http.getJson.mockRejectedValueOnce(new Error('offline'));
    const failing = cache.get(2, '24h');
    expect(cache.held(2, '24h', { maxAgeMs: 20 * MINUTE })).toBeNull();
    await expect(failing).rejects.toThrow('offline');
    expect(cache.held(2, '24h', { maxAgeMs: 20 * MINUTE })).toBeNull();
  });

  it('evicts the least recently used entry past max', async () => {
    const { cache, http } = make({ max: 2 });

    await cache.get(1, '6h');
    await cache.get(2, '6h');
    await cache.get(1, '6h'); // 2 is now the least recently used
    await cache.get(3, '6h');
    http.getJson.mockClear();

    await cache.get(1, '6h');
    await cache.get(3, '6h');
    expect(http.getJson).not.toHaveBeenCalled();
    await cache.get(2, '6h');
    expect(asked(http)).toEqual([url(2, '6h')]);
  });

  it('holds fifty answers at the most where nothing else is said, as the app has it', async () => {
    const { cache, http } = make();
    for (let id = 1; id <= 51; id += 1) await cache.get(id, '6h');
    http.getJson.mockClear();

    for (let id = 2; id <= 51; id += 1) await cache.get(id, '6h');
    expect(http.getJson).not.toHaveBeenCalled();
    await cache.get(1, '6h');
    expect(asked(http)).toEqual([url(1, '6h')]);
  });

  it('does not keep a failed or unusable answer', async () => {
    const { cache, http } = make();
    http.getJson.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({});

    await expect(cache.get(2, '6h')).rejects.toThrow('offline');
    await expect(cache.get(2, '6h')).rejects.toThrow('timeseries: missing data');
    expect(await cache.get(2, '6h')).toEqual(series);
    expect(http.getJson).toHaveBeenCalledTimes(3);
  });
});
