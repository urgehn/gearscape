// Keeps what GearScape saw of the Grand Exchange slots, as lines that are only ever added: ge-notes/<account>.<yyyy-mm>.jsonl in
// `dir`. What a line says is settled in shared/exchange/notes.js. Nobody can enter these again, so:
//   - a line that cannot be written waits, in its order, and is tried again until it is on disk;
//   - a line that was torn by a crash costs itself alone, and nothing that is there is ever written over;
//   - an account that was known by its name first keeps its files, under other names, and only where the two are one player.

import { appendFileSync, mkdirSync, statSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { normaliseRsn } from '../../shared/account.js';
import { again, answer, lastLook, monthOf, note, readNotes } from '../../shared/exchange/notes.js';
import { fileNameOf } from '../accountFiles.js';
import { inLog } from '../inLog.js';

export const NOTES_FOLDER = 'ge-notes';

const RSN_PREFIX = 'rsn:';
const REST_OF_NAME = /^\d{4}-\d{2}(?:\.(\d+))?\.jsonl$/;
// A file of notes: what fileNameOf() makes of an account, the month, and a number where it was moved there.
const NOTES_FILE = /^([A-Za-z0-9_-]+)\.(\d{4}-\d{2})(?:\.\d+)?\.jsonl$/;

const isTime = (at) => Number.isFinite(at) && !Number.isNaN(new Date(at).getTime());
// The month before that of a time, written as monthOf() writes one.
function monthBefore(at) {
  const day = new Date(at);
  return monthOf(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() - 1));
}

// What a drive says that has no flush, as some shares have none. The lines are written all the same.
const NO_FLUSH = ['EINVAL', 'ENOTSUP', 'ENOSYS', 'EPERM', 'EISDIR'];

// Adds to a file, and gets it to the disk itself where the system can. A write that fails throws.
// → the error where only the flush failed, else null: the lines may be there or not.
async function add(file, textFor) {
  const handle = await fs.open(file, 'a');
  try {
    await handle.appendFile(textFor((await handle.stat()).size));
    return await handle.sync().then(() => null, (error) => (NO_FLUSH.includes(error.code) ? null : error));
  } finally {
    await handle.close().catch(() => {});
  }
}

// app: the version of GearScape. isKnown(id): whether the account store has that account now.
// mayJoin(id, namedId) → true where the account known by name alone, `rsn:` and the name, is the same player as the numbered
//   one of that name. Two characters can have had one name. Anything but true is a no, and it is asked again with the next look.
export function createExchangeNotes({ dir, app, isKnown, mayJoin = () => true, retryMs = 5_000 }) {
  if (typeof dir !== 'string' || typeof app !== 'string') throw new TypeError('createExchangeNotes: dir and app must be texts');
  if (typeof isKnown !== 'function') throw new TypeError('createExchangeNotes: isKnown must be a function');
  if (typeof mayJoin !== 'function') throw new TypeError('createExchangeNotes: mayJoin must be a function');
  const folder = path.join(dir, NOTES_FOLDER);

  // account id → { held: as shared/exchange/notes.js gives it, early: an answer about a look that is still to come, or null,
  //   name: the one under which files were last looked for }
  const accounts = new Map();
  // name of a file → { name, id, rows: the lines that wait, isBegun: this run has written to it, endsWhole: its last write went
  //   through, isUnflushed: its last flush failed, isInDoubt: so the lines before may not be there, isMoving: see moves, isTold: its error was logged, turn: settles when the
  //   write before is done }. A line that waits is { text, held }, held as it was with that line.
  const files = new Map();
  // What is still to be renamed: [{ from, to: account ids, files: those of `files` that go with it, isTold }]. Whoever has the
  // name `from` now waits until that is done.
  const moves = [];
  let moving = Promise.resolve();
  let timer = null;
  let isClosed = false;

  function accountFor(id) {
    if (!accounts.has(id)) accounts.set(id, { held: null, early: null, name: null });
    return accounts.get(id);
  }

  function fileFor(id, month) {
    const name = `${fileNameOf(id)}.${month}.jsonl`;
    if (!files.has(name)) {
      files.set(name, { name, id, rows: [], isBegun: false, endsWhole: false, isUnflushed: false, isInDoubt: false, isMoving: false, isTold: false, turn: Promise.resolve() });
    }
    return files.get(name);
  }

  const rowOf = ({ held, line }) => ({ text: JSON.stringify(line), held });
  const textOf = (file) => `${file.rows.map(({ text }) => text).join('\n')}\n`;

  // Takes what shared/exchange/notes.js answered. → the file its line waits for, null where there is no line.
  function keep(id, { held, line }) {
    accountFor(id).held = held;
    if (line === null) return null;
    const file = fileFor(id, monthOf(held.notedAt));
    file.rows.push(rowOf({ held, line }));
    return file;
  }

  // The file was deleted while GearScape ran, or is there again with nothing in it, or its drive said twice that it lost the lines
  // before. So what waits has nothing to go on from. Each look that waits gets a line that stands by itself, with the answer that
  // waits behind it.
  function beginAgain(file) {
    const last = file.rows.at(-1).held;
    const looks = file.rows.map(({ held }) => held).filter(({ at }, index, all) => at !== all[index + 1]?.at);
    file.rows.splice(0, file.rows.length, ...looks.map((held) => rowOf(again(held))));
    // The next line of the account goes on from the last of these, unless it has begun another file since.
    const account = accounts.get(file.id);
    const goesOn = ['n', 'notedAt', 'from'].every((key) => account?.held?.[key] === last[key]);
    if (goesOn) account.held = { ...account.held, n: 0, notedAt: last.at, wholeAt: last.at, wasOutside: last.outside === true };
  }

  // The names of the files are the accounts', so only the code of an error is logged, and once until it is over.
  function failed(what, error) {
    if (typeof error?.code !== 'string') throw error; // no file error, but a mistake in the code
    if (!what.isTold) console.error('The notes of Grand Exchange offers could not be written:', error.code);
    what.isTold = true;
    if (timer !== null || isClosed) return;
    timer = setTimeout(() => {
      timer = null;
      writeAll().catch((mistake) => console.error('The notes of Grand Exchange offers stopped:', inLog(mistake)));
    }, retryMs);
    timer.unref?.();
  }

  async function write(file) {
    const isInTheWay = !file.isMoving && moves.some(({ from }) => from === file.id);
    if (isClosed || isInTheWay || file.rows.length === 0) return;
    let count = 0;
    const textFor = (size) => {
      // Where the app ended meanwhile, close() has written them all.
      if (((size === 0 && file.isBegun) || file.isInDoubt) && file.rows.length > 0) beginAgain(file);
      count = file.rows.length;
      return `${size === 0 || file.endsWhole ? '' : '\n'}${textOf(file)}`;
    };
    const target = path.join(folder, file.name);
    try {
      const unflushed = await add(target, textFor).catch(async (error) => {
        if (error.code !== 'ENOENT') throw error;
        await fs.mkdir(folder, { recursive: true });
        return add(target, textFor);
      });
      // The lines are written once more then, and no oftener: with a drive that always says so the file would grow for ever.
      const isFirst = !file.isUnflushed;
      file.isUnflushed = unflushed !== null;
      if (unflushed !== null && isFirst) throw unflushed;
    } catch (error) {
      file.endsWhole = false;
      throw error;
    }
    file.rows.splice(0, count);
    Object.assign(file, { isBegun: true, endsWhole: !file.isUnflushed, isTold: false, isInDoubt: file.isUnflushed });
  }

  // One write at a time for each file.
  function flush(file) {
    const run = file.turn.then(() => write(file)).catch((error) => failed(file, error));
    file.turn = run.catch(() => {});
    return run;
  }

  // An account that was known by its name first has files under that name. Those stay whole, and are found beside its own as
  // <account>.<yyyy-mm>.<number>.jsonl. What waits for them is written first.
  async function move({ from, to, files: own }) {
    for (const file of own) {
      await file.turn;
      await write(file);
    }
    const names = new Set(await fs.readdir(folder).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    }));
    const [prefix, newPrefix] = [`${fileNameOf(from)}.`, `${fileNameOf(to)}.`];
    const found = [...names].filter((name) => name.startsWith(prefix))
      .map((name) => ({ name, rest: REST_OF_NAME.exec(name.slice(prefix.length)) }))
      .filter(({ rest }) => rest !== null)
      .sort((a, b) => Number(a.rest[1] ?? Infinity) - Number(b.rest[1] ?? Infinity) || 0);
    for (const { name, rest } of found) {
      const start = `${newPrefix}${rest[0].slice(0, 7)}`;
      let number = 1;
      while (names.has(`${start}.${number}.jsonl`)) number += 1;
      await fs.rename(path.join(folder, name), path.join(folder, `${start}.${number}.jsonl`));
      names.add(`${start}.${number}.jsonl`);
    }
  }

  async function moveAll() {
    for (const one of [...moves]) {
      if (isClosed) return;
      try {
        await move(one);
        moves.splice(moves.indexOf(one), 1);
      } catch (error) {
        failed(one, error);
      }
    }
  }

  async function writeAll() {
    const run = moving.then(moveAll);
    moving = run.catch(() => {});
    await run;
    await Promise.all([...files.values()].map(flush));
  }

  // → whether there is something to move now.
  function findNamed({ id, rsn }, account) {
    const name = id.startsWith(RSN_PREFIX) ? '' : normaliseRsn(rsn);
    const from = `${RSN_PREFIX}${name}`;
    if (name === '' || name === account.name || isKnown(from)) return false;
    // The name is not noted as looked for, so that the question comes again.
    if (mayJoin(id, from) !== true) return false;
    account.name = name;
    // It is one player, who was being looked at all the while.
    account.held ??= accounts.get(from)?.held ?? null;
    accounts.delete(from);
    const own = [...files.values()].filter((file) => file.id === from);
    for (const file of own) {
      file.isMoving = true;
      files.delete(file.name);
    }
    moves.push({ from, to: id, files: own, isTold: false });
    return true;
  }

  // One snapshot. account: { id, rsn } as the store has it. snapshot: as parseExporterSnapshot() gives it (sync/exporter.js).
  // Snapshots of one account have to come in their order. → a promise, settled once all that could be written is. It rejects
  // only with a mistake in the code.
  async function seen({ id, rsn }, { timestamp: at, live }) {
    if (isClosed || live.offers === null) return;
    const account = accountFor(id);
    const isToMove = findNamed({ id, rsn }, account);
    const { world, outside, xp, offers } = live;
    const written = [keep(id, note(account.held, { at, app, id, world, outside, xp, offers }))];
    if (account.early !== null && account.held !== null && account.early.at <= account.held.at) {
      written.push(keep(id, answer(account.held, account.early)));
      account.early = null;
    }
    if (isToMove) await writeAll();
    else await Promise.all([...new Set(written)].filter((file) => file !== null).map(flush));
  }

  // Whose save the snapshot of that time was of: { at, own, by } as shared/exchange/notes.js has it. It may come before the
  // snapshot does, and then waits for it.
  async function answered(id, { at, own, by }) {
    if (isClosed || own === null || (!accounts.has(id) && !isKnown(id))) return;
    const account = accountFor(id);
    if (account.held === null || at > account.held.at) {
      account.early = { at, own, by };
      return;
    }
    const file = keep(id, answer(account.held, { at, own, by }));
    if (file !== null) await flush(file);
  }

  // For the end of the app, which waits for nobody: what still waits, and until when GearScape looked, in one go. A line that
  // is being written at this moment can be there twice then, which its reader knows.
  function close() {
    if (isClosed) return;
    isClosed = true;
    clearTimeout(timer);
    for (const [id, { held }] of accounts) keep(id, lastLook(held));
    for (const file of [...moves.flatMap((one) => one.files), ...files.values()]) {
      if (file.rows.length === 0) continue;
      const target = path.join(folder, file.name);
      try {
        mkdirSync(folder, { recursive: true });
        if (file.isInDoubt || (file.isBegun && !statSync(target, { throwIfNoEntry: false })?.size)) beginAgain(file);
        appendFileSync(target, `\n${textOf(file)}`);
        file.rows.length = 0;
      } catch (error) {
        failed(file, error);
      }
    }
  }

  // What the notes hold around the time between two moments, for whoever holds it against the game
  // (shared/exchange/checkFile.js). from, to: the two moments. → { accounts: [{ id, sights }], unread }: of each account that
  // has any the sights of readNotes(), the oldest first, and how many lines of the files could not be read.
  //
  // What waits to be written is written first. A line that cannot be written now is not in it. The files of the months of
  // the two moments are read, and the month before the first as well: what stood in the slots at the first moment is what the
  // last look before it saw. So there are sights from outside the two moments, and the caller picks. The files that begin
  // with the same account are one account, also those it had under its name before it got its number: such a file is named
  // after the number, and its lines still carry the name. Nothing is changed or made, and without the folder there is
  // nothing. A file that cannot be read rejects, with an error that names the file: of that only the code may be logged.
  async function read({ from, to } = {}) {
    if (!isTime(from) || !isTime(to) || from > to) throw new TypeError('read: expected two times, the first not after the second');
    await writeAll();
    const names = await fs.readdir(folder).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const [first, last] = [monthBefore(from), monthOf(to)];
    const found = names.sort().map((name) => NOTES_FILE.exec(name)).filter((match) => match !== null && match[2] >= first && match[2] <= last);
    const sightsOf = new Map(); // what the name of a file begins with → the sights of all such files
    let unread = 0;
    for (const [name, start] of found) {
      const { sights, broken } = readNotes(await fs.readFile(path.join(folder, name), 'utf8'));
      unread += broken;
      sightsOf.set(start, [...(sightsOf.get(start) ?? []), ...sights]);
    }
    const accounts = [...sightsOf].filter(([, sights]) => sights.length > 0).map(([start, sights]) => ({
      // The account the files are named after. Where no line says it, they are named after a number, which is the account.
      id: sights.findLast(({ id }) => fileNameOf(id) === start)?.id ?? start,
      sights: sights.toSorted((a, b) => a.at - b.at),
    }));
    return { accounts, unread };
  }

  return { seen, answered, read, close };
}
