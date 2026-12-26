// One small file per account in `dir`, { version, accountId, … }, with an in-memory copy of each that was
// used. It holds what the player recorded or what GearScape saw, which nothing else can bring back, so:
//   - before a write the content as it was goes to <file>.bak;
//   - a damaged file is set aside under another name, never overwritten, and the .bak is read;
//   - a file of a newer version is read as far as it is understood and never written over;
//   - a file that cannot be read is an error, never an empty answer.
// What a file holds and what may change in it is settled by the module it is made for (trades.js,
// portfolio/files.js). The values handed out here are shared objects: treat them as read-only.

import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { normaliseRsn } from '../shared/account.js';
import { writeJsonAtomic } from './jsonFile.js';

const RSN_PREFIX = 'rsn:';

// What the files of an account are called, as in the account store (accountStore.js). The real id is inside them.
export const fileNameOf = (id) => id.replace(/[^A-Za-z0-9_-]/g, '_');

// A file that could not be used: 'newer-file', or the code of the file error behind it. Node's own
// errors name the path, and with it the account, so they are not passed on, not even as a cause.
export class AccountFileError extends Error {
  constructor(what, code) {
    super(`The ${what} file could not be used: ${code}`);
    this.name = 'AccountFileError';
    this.code = code;
  }
}

// → the text of a file, null when there is none.
async function readText(file) {
  try {
    return await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const backupOf = (file) => `${file}.bak`;

// what: the name of the content in an error ('trades'). version: of the files written here.
// empty() → the content of an account without a file.
// isWhole(raw): whether a parsed file of this version has the outer form of one; else it is damaged.
// clean(raw) → { value, dropped }: the well-formed part of whatever a file held (null: of nothing), and how
//   much was not kept.
// pack(value) → the fields of the file beside its version and account.
// merge(own, other) → both together, `own` itself where `other` adds nothing. It has to be safe to do twice.
export function createAccountFiles({ dir, what, version, empty, isWhole, clean, pack, merge, now = Date.now, newId = randomUUID }) {
  // What is known of an account that has no file.
  const noFile = () => ({ value: empty(), stored: false, newer: false, partOf: null });
  const documentOf = (accountId, value) => ({ version, accountId, ...pack(value) });

  // account id -> { value, stored, newer, partOf }. stored: a file holds it. newer: of a newer version.
  // partOf: the file it was read from, when that holds something that was not understood.
  const memory = new Map();
  const chains = new Map(); // account id -> the last job queued for it

  async function withoutPaths(work) {
    try {
      return await work();
    } catch (error) {
      if (typeof error?.code !== 'string') throw error; // no file error, but a mistake in the code
      throw new AccountFileError(what, error.code);
    }
  }

  const fileFor = (id) => path.join(dir, `${fileNameOf(id)}.json`);

  // Runs `task` after every job already queued for these accounts.
  function enqueue(ids, task) {
    const run = Promise.all(ids.map((id) => chains.get(id))).then(task);
    const tail = run.catch(() => {}); // a failed job must not block the ones behind it
    for (const id of ids) chains.set(id, tail);
    tail.then(() => {
      for (const id of ids) if (chains.get(id) === tail) chains.delete(id);
    });
    return run;
  }

  // A name for a damaged file that no file has yet: <name>.damaged-<time>.json.
  async function asideName(file) {
    const base = file.replace(/\.json(?=$|\.bak$)/, '');
    for (let time = now(); ; time += 1) {
      const aside = `${base}.damaged-${time}.json`;
      if ((await readText(aside)) === null) return aside;
    }
  }

  // → what one file holds, null when there is none or when it was damaged and has been set aside.
  async function readFrom(file, id) {
    const text = await readText(file);
    if (text === null) return null;
    const raw = parse(text);
    const newer = Number.isFinite(raw?.version) && raw.version > version;
    const isOwn = raw?.accountId === id;
    if (!newer && !(isOwn && isWhole(raw))) {
      await fs.rename(file, await asideName(file));
      return null;
    }
    const { value, dropped } = clean(isOwn ? raw : null);
    return { value, stored: true, newer, partOf: dropped > 0 ? file : null };
  }

  // What is known of an account: from memory, or from its file at the first use. The backup is read as
  // well when there is no file at all: a crash can come between setting a file aside and the next write.
  async function load(id) {
    if (!memory.has(id)) {
      const file = fileFor(id);
      memory.set(id, (await readFrom(file, id)) ?? (await readFrom(backupOf(file), id)) ?? noFile());
    }
    return memory.get(id);
  }

  // Keeps a copy of a file that holds more than was understood, before it is written over or removed.
  async function keepWhole(entry) {
    if (entry.partOf === null) return;
    await fs.copyFile(entry.partOf, await asideName(entry.partOf));
    entry.partOf = null;
  }

  // Memory follows only when the file was written.
  async function store(id, value) {
    const file = fileFor(id);
    const entry = memory.get(id);
    await keepWhole(entry);
    if (entry.stored) await writeJsonAtomic(backupOf(file), documentOf(id, entry.value));
    await writeJsonAtomic(file, documentOf(id, value));
    memory.set(id, { ...noFile(), value, stored: true });
  }

  // Folds what was recorded while the account was known by name only into the account itself. A crash
  // or an error on the way leaves the file under the name, and the same is done again at the next use,
  // before any other change: merging twice changes nothing.
  async function fold(id, namedId) {
    const named = await load(namedId);
    const own = memory.get(id);
    if (!named.stored || named.newer || own.newer) return;
    const merged = merge(own.value, named.value);
    if (merged !== own.value) await store(id, merged);
    // The backup holds them too before their own file goes.
    if (memory.get(id).stored) await writeJsonAtomic(backupOf(fileFor(id)), documentOf(id, merged));
    await keepWhole(named);
    // The backup first: left alone it would be read, and bring back what was taken back last.
    await fs.rm(backupOf(fileFor(namedId)), { force: true });
    await fs.rm(fileFor(namedId), { force: true });
    memory.set(namedId, noFile());
  }

  // Runs task(entry) for an account whose file is loaded, with what is under its name folded in.
  function withEntry(account, task) {
    const id = account?.id;
    if (typeof id !== 'string' || id === '') throw new TypeError(`${what}: expected an account`);
    const name = id.startsWith(RSN_PREFIX) ? '' : normaliseRsn(account.rsn);
    const namedId = name === '' ? null : `${RSN_PREFIX}${name}`;
    return enqueue(namedId === null ? [id] : [id, namedId], async () => {
      await withoutPaths(async () => {
        await load(id);
        if (namedId !== null) await fold(id, namedId);
      });
      return task(memory.get(id));
    });
  }

  // account: { id, rsn }. → its content, empty for an account without a file. Rejects with an
  // AccountFileError when the file is there but cannot be read.
  async function get(account) {
    return withEntry(account, ({ value }) => value);
  }

  // One change: fn(value, { now, newId }) → { value, ...rest }, `now` being the time and newId() a new id.
  // → what fn answered, once it is on disk. Rejects, with nothing changed, with what fn throws, with an
  // AccountFileError when the file cannot be written or is of a newer version ('newer-file'), and with a
  // TypeError when fn gives no value back: that is a mistake in the code, never an account without records.
  async function change(account, fn) {
    return withEntry(account, async ({ value, newer }) => {
      if (newer) throw new AccountFileError(what, 'newer-file');
      const result = await fn(value, { now: now(), newId });
      if ((result?.value ?? null) === null) throw new TypeError(`${what}: a change has to give the content back`);
      if (result.value !== value) await withoutPaths(() => store(account.id, result.value));
      return result;
    });
  }

  return { get, change };
}
