// Dataset cache on disk: one JSON file per dataset in a single directory. It
// keeps the last good copy of each persisted wiki dataset together with the time
// it was fetched. Which datasets are persisted, and whether a copy is still
// fresh, is decided by the caller.

import fs from 'node:fs/promises';
import path from 'node:path';
import { readJson, writeJsonAtomic } from './jsonFile.js';

// A name becomes a file name, so it must not be able to leave the directory.
const NAME_PATTERN = /^[a-z0-9-]+$/;

function isEntry(data) {
  return (
    data !== null &&
    typeof data === 'object' &&
    Number.isFinite(data.fetchedAt) &&
    Object.hasOwn(data, 'value')
  );
}

/**
 * Creates a cache stored in `dir`. The directory is created on the first set().
 * get(name) resolves to { value, fetchedAt } or to null when nothing usable is
 * stored. set(name, value, fetchedAt) replaces the stored copy; fetchedAt is
 * epoch milliseconds. remove(name) deletes the stored copy, with whatever an
 * unfinished write of it left behind; a missing or undeletable file is no error.
 * All three reject with a TypeError for an invalid name.
 */
export function createCache(dir) {
  function fileFor(name) {
    if (typeof name !== 'string' || !NAME_PATTERN.test(name)) {
      throw new TypeError('Cache name must match /^[a-z0-9-]+$/');
    }
    return path.join(dir, `${name}.json`);
  }

  return {
    async get(name) {
      const data = await readJson(fileFor(name));
      // A damaged or foreign file is the same as no file: the dataset is fetched again.
      if (!isEntry(data)) return null;
      return { value: data.value, fetchedAt: data.fetchedAt };
    },

    async set(name, value, fetchedAt) {
      const file = fileFor(name);
      // Either of these would be written as a file that get() can never read back.
      if (!Number.isFinite(fetchedAt)) throw new TypeError('Cache fetchedAt must be a finite number');
      if (value === undefined) throw new TypeError('Cache value must not be undefined');
      await writeJsonAtomic(file, { fetchedAt, value });
    },

    async remove(name) {
      const file = fileFor(name);
      await fs.rm(file, { force: true }).catch(() => {});
      // writeJsonAtomic writes <file>.<pid>.tmp first; a crash can leave that with the data in it.
      const prefix = `${path.basename(file)}.`;
      const left = await fs.readdir(dir).catch(() => []);
      await Promise.all(
        left
          .filter((entry) => entry.startsWith(prefix) && entry.endsWith('.tmp'))
          .map((entry) => fs.rm(path.join(dir, entry), { force: true }).catch(() => {})),
      );
    },
  };
}
