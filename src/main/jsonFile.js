// Atomic JSON files for everything the app keeps in userData: settings, account
// snapshots and the dataset cache. A reader sees either the previous document or
// the new one, never a half-written file, and a damaged file reads as "not there".

import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const RENAME_RETRIES = 3;
const RETRY_DELAY_MS = 50;

// How Windows reports a target that antivirus or the search indexer holds open.
const LOCK_CODES = new Set(['EPERM', 'EBUSY']);

// Last queued write per target path. Writes to one file share one temp file, so
// they run one at a time; the queue also guarantees that the last call wins.
const queues = new Map();

/**
 * Reads a JSON file.
 * Resolves to the parsed value, or to null when the file is missing, empty or
 * not valid JSON. Any other I/O error (permissions, a directory at that path)
 * is thrown, so a real fault is not mistaken for "no data yet".
 */
export async function readJson(file) {
  let text;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Replaces `file` with the JSON form of `value`, creating parent directories.
 * The document is written to `<file>.<pid>.tmp` and renamed over the target.
 * Rejects when the value cannot be serialised or the file cannot be written;
 * in both cases the previous file is left as it was.
 */
export async function writeJsonAtomic(file, value) {
  // Serialise before queueing, so the file holds the value as it was at the call.
  const text = JSON.stringify(value);
  if (text === undefined) {
    throw new TypeError(`Cannot write ${typeof value} as JSON to ${file}`);
  }

  const target = path.resolve(file);
  const previous = queues.get(target) ?? Promise.resolve();
  const write = previous.then(() => replaceFile(target, text));
  const tail = write.catch(() => {}); // a failed write must not block the ones behind it
  queues.set(target, tail);
  try {
    await write;
  } finally {
    if (queues.get(target) === tail) queues.delete(target);
  }
}

async function replaceFile(target, text) {
  const tmp = `${target}.${process.pid}.tmp`;
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    const handle = await fs.open(tmp, 'w');
    try {
      await handle.writeFile(text, 'utf8');
      // Flush first: a rename that reaches the disk before the data would
      // leave an empty file under the real name after a power cut.
      await handle.sync();
    } finally {
      await handle.close();
    }
    await renameWithRetry(tmp, target);
  } catch (err) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

// One attempt plus up to RENAME_RETRIES more, waiting a little longer each time.
async function renameWithRetry(from, to) {
  for (let retry = 0; ; retry += 1) {
    try {
      await fs.rename(from, to);
      return;
    } catch (err) {
      if (retry >= RENAME_RETRIES || !LOCK_CODES.has(err.code)) throw err;
      await delay(RETRY_DELAY_MS * (retry + 1));
    }
  }
}
