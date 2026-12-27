// Where each account plays and whose save its files show, as GearScape concluded it: one file an account in <dir>/market
// (shared/market/file.js says what is in it), kept as the other files of an account are (accountFiles.js), and a copy of
// each in memory that answers at once.
//
// Memory leads here and the files follow, the other way round than in accountFiles.js: what was concluded holds for this
// run also where the disk says no, since every price of the account hangs on it.
//   - What is new is written at once. What only grew (the last proof of a period, the experience of the save, the last
//     judgement, when a name last wrote its file, the newest sight of another save, how long a clock was wrong) is written
//     with the first use of the account from ten minutes after the last write on, and at the end of the app. Nothing here
//     writes by itself, so a crash costs what only grew since.
//   - A file that cannot be written is tried again with the next change.
//   - The copy beside a file says the same as the file, other than with the other files of an account. The write before the
//     last can be the one that the player corrected, and a damaged file must not bring that back.
//   - A file that is there and cannot be read is never written over, and neither is one of a newer version. Nothing is
//     known of such an account, and nothing is never the main game.
//   - A damaged file of which no copy can be read is a lost one: the time of that is noted in the new file, at once, and at
//     the next start where that could not be done. So it is where the file could be read but not one of its periods, or not
//     the time of an earlier loss. Else the next sight would say its market of all the past.
// Whoever changes a file is told whether it was saved, so a write that failed is logged only at the end of the app,
// where nobody is left to tell.

import { randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync, writeSync } from 'node:fs';
import path from 'node:path';
import {
  MARKET_VERSION, cleanMarket, contradicts, emptyMarket, hidesLoss, isWholeMarket, joinMarkets, marketNow,
} from '../../shared/market/file.js';
import { lacksSkill } from '../../shared/portfolio/save.js';
import { AccountFileError, createAccountFiles, fileNameOf, namedIdOf } from '../accountFiles.js';
import { inLog } from '../inLog.js';

const WHAT = 'market';
// For how long after a write what only grew is left waiting.
const WAIT_MS = 10 * 60 * 1000;

// The fields of a market file in their order. Nothing else of what a change gives back is written.
const FIELDS = Object.keys(emptyMarket());
const pack = (file) => Object.fromEntries(FIELDS.map((field) => [field, file[field]]));
const documentOf = (accountId, file) => ({ version: MARKET_VERSION, accountId, ...pack(file) });
// Whether two files would be written alike.
const isSame = (a, b) => a === b || JSON.stringify(pack(a)) === JSON.stringify(pack(b));

function frozen(value) {
  if (value !== null && typeof value === 'object') Object.values(value).forEach(frozen);
  return Object.freeze(value);
}

// What is held of an account of which nothing is known. It is handed out, so nobody can fill it by mistake.
const NOTHING = frozen(emptyMarket());

// What gives the prices of an account another footing beside its market. Nothing does yet.
const stampOfFile = () => '';

// A file that fails leaves what it failed for undone. Anything else is a mistake in the code.
function unlessOfAFile(error) {
  if (!(error instanceof AccountFileError)) throw error;
}

// All of a file that has to be on disk at once when it changes: everything but the six things that only grow. Of those
// only whether they are there yet, since the first of each is new. A time of a wrong clock is known by its beginning.
function weightOf(file) {
  return {
    ...file,
    periods: file.periods.map((period) => ({ ...period, last: period.last !== null })),
    save: (file.save ?? null) !== null,
    names: Object.entries(file.names).map(([name, said]) => [name, { ...said, last: said.last !== null }]),
    strangeAt: file.strangeAt > 0,
    judgedAt: (file.judgedAt ?? null) !== null,
    clockOff: file.clockOff.map(({ after }) => after),
  };
}

const grew = (before, after) => before === after || (after !== null && (before === null || after >= before));

// A save with less than before, in all or in a single skill, is another one than was thought.
const saveGrew = (before, after) =>
  after === null || (after.xp >= before.xp && !lacksSkill(before.skills, after.skills) && grew(before.other, after.other));

// Whether a change can wait for its file: nothing of weight is new, and what grows did not get smaller. A proof that is
// taken back is as new as one that was never there.
function isSlight(before, after) {
  if (JSON.stringify(weightOf(before)) !== JSON.stringify(weightOf(after))) return false;
  return (
    after.periods.every((period, index) => grew(before.periods[index].last, period.last))
    && saveGrew(before.save, after.save)
    && grew(before.judgedAt, after.judgedAt)
    && after.strangeAt >= before.strangeAt
    && Object.entries(after.names).every(([name, said]) => grew(before.names[name].last, said.last))
    && after.clockOff.every((span, index) => span.by >= before.clockOff[index].by)
  );
}

// dir: the folder of the app's files. The market files are in `market` under it.
// mayJoin(id, namedId) → true where what was concluded under the name of an account is of that account. It is asked at
//   every use and has to answer at once. Without it nothing is joined: two characters can have had one name.
// onChange(accountId, { isNewMarket, isNewStamp }): after a change, and only where one of the two is true.
// now() → the time. newId() → an id for a new period or event.
export function createMarketStore({ dir, mayJoin = () => false, onChange = () => {}, now = Date.now, newId = randomUUID } = {}) {
  if (typeof dir !== 'string' || dir === '') throw new TypeError(`${WHAT}: expected the folder of the files`);
  if (typeof mayJoin !== 'function' || typeof onChange !== 'function') throw new TypeError(`${WHAT}: expected functions`);
  const folder = path.join(dir, WHAT);

  // account id -> what is known of it. There is none while its file cannot be read or is of a newer version.
  //   file: what holds for this run. stored: what its file holds, the very object accountFiles.js has of it.
  //   weighty: how many changes of it had to be written at once. saved: how many of those are on disk.
  //   wroteAt: when its file was last written, or read. isLossDue: whether its file has yet to say that something was lost.
  //   joined: what stood under its name when memory took that in. alone: { before, after }, what was held without that and
  //   with it, until the files followed.
  const entries = new Map();
  const partly = new Set(); // the accounts whose file holds more than was understood, until it is written with a copy kept
  const lost = new Set(); // the accounts of which a file, or a part of its past, could not be read, until memory says so
  const unread = new Set(); // the accounts whose file was there and could not be read so far
  const joining = new Map(); // account id -> the id of its name, where the last answer to a join was yes
  let isClosed = false;

  const isLoaded = (id) => entries.has(id);
  const held = (id) => entries.get(id)?.file ?? NOTHING;
  const marketOf = (id) => marketNow(held(id));
  const stampOf = (id) => stampOfFile(held(id));

  // Memory takes in what is held under the name of an account, once: what the player takes back afterwards stays taken back.
  // Only where something more is noted under the name before the files could follow is all of it taken in again, and with it
  // what was taken back meanwhile.
  function takeNamed(id, entry, namedId) {
    const named = held(namedId);
    if (entry.joined === named) return;
    entry.joined = named;
    const { file, alone } = entry;
    take(id, entry, joinMarkets(file, named));
    if (entry.file !== file) entry.alone = { before: alone?.after === file ? alone.before : file, after: entry.file };
  }

  // The answer became no before the files could follow, so the account is what it was without its name. Where more was noted
  // of it since, nobody can tell any more what of it is its own, and it stays as it is.
  function takeApart(id) {
    const entry = entries.get(id);
    const alone = entry?.alone ?? null;
    if (alone === null) return;
    entry.alone = null;
    if (entry.file !== alone.after) return;
    entry.joined = null;
    take(id, entry, alone.before);
  }

  // Whether nothing in the two files keeps them apart. The fold goes by what the files say, so a loss has to be on disk.
  function canBeOne(id, namedId) {
    if (!isLoaded(id) || !isLoaded(namedId) || entries.get(id).isLossDue || entries.get(namedId).isLossDue) return false;
    return !contradicts(held(id), held(namedId)) && !hidesLoss(held(id), held(namedId));
  }

  // Both are known here, nothing in them keeps them apart, and whoever judges whose save a file shows says yes: only
  // then are two files one. It is asked from inside the queue of both files, so everything is answered from memory.
  // With a yes the two are one in memory at once, whatever the disk makes of it: the files follow, now or at a later use.
  function canJoin(id, namedId) {
    const isOne = canBeOne(id, namedId) && mayJoin(id, namedId) === true;
    if (isOne) {
      joining.set(id, namedId);
      takeNamed(id, entries.get(id), namedId);
    } else {
      joining.delete(id);
      takeApart(id);
    }
    return isOne;
  }

  const files = createAccountFiles({
    dir: folder,
    what: WHAT,
    version: MARKET_VERSION,
    empty: emptyMarket,
    // A file that names another version, or none, is not read as one of this version.
    isWhole: (raw) => raw.version === MARKET_VERSION && isWholeMarket(raw),
    clean: (raw) => {
      const cleaned = cleanMarket(raw);
      if (cleaned.dropped === 0) return cleaned;
      partly.add(raw.accountId);
      const isPeriodLost = raw.periods?.length > cleaned.value.periods.length;
      const isTimeLost = (raw.lostAt ?? null) !== null && cleaned.value.lostAt === null;
      if (isPeriodLost || isTimeLost) lost.add(raw.accountId);
      return cleaned;
    },
    pack,
    merge: joinMarkets,
    now,
    newId,
    mayJoin: canJoin,
    onAside: (id) => lost.add(id),
    hasSameCopy: true,
  });

  function idOf(account) {
    const id = account?.id;
    if (typeof id !== 'string' || id === '') throw new TypeError(`${WHAT}: expected an account`);
    return id;
  }

  // Whoever is told neither holds up nor breaks what is done here.
  function tell(id, news) {
    const failed = (error) => console.error('A change of market was not passed on:', inLog(error));
    try {
      Promise.resolve(onChange(id, news)).catch(failed);
    } catch (error) {
      failed(error);
    }
  }

  // Tells what became of the prices of an account, where anything did. before, file: what was held of it, and what is.
  function tellNews(id, before, file) {
    const news = {
      isNewMarket: marketNow(file) !== marketNow(before),
      isNewStamp: stampOfFile(file) !== stampOfFile(before),
    };
    if (news.isNewMarket || news.isNewStamp) tell(id, news);
  }

  // Memory takes what a change gave, at once, whatever the disk says afterwards.
  function take(id, entry, file) {
    const before = entry.file;
    if (file === before) return;
    if (!isSlight(before, file)) entry.weighty += 1;
    entry.file = file;
    tellNews(id, before, file);
  }

  // What was sent to the file of an account is on disk. sent: { file, weighty }.
  function landed(id, entry, sent) {
    Object.assign(entry, { stored: sent.file, saved: sent.weighty, wroteAt: now(), isLossDue: false });
    partly.delete(id);
  }

  // The file of an account was written since: what stood under its name was folded into it, with a copy kept where that was
  // needed. Memory took that in before the file did. Where it is ahead of the file it stays as it is, since the file can
  // still say what was taken back meanwhile. Where the file says all that memory says, it is the file's own that is held
  // from here on, so that nothing is left to write.
  function takeIn(id, entry, value) {
    const isAhead = entry.file !== entry.stored && !isSame(entry.file, value);
    entry.stored = value;
    partly.delete(id);
    if (!isAhead) take(id, entry, value);
  }

  function isDue(id, entry) {
    if (entry.file === entry.stored) return false;
    const time = now();
    // A clock that was set back would make the file wait for as long as it was set back. A file that holds more than was
    // understood needs a copy first, for which there is no time at the end of the app.
    return entry.saved < entry.weighty || isClosed || partly.has(id) || time < entry.wroteAt || time - entry.wroteAt >= WAIT_MS;
  }

  // Replaces one file in one go without waiting for anything. Throws where that fails, with the file as it was.
  function replaceNow(target, text) {
    const temp = `${target}.${process.pid}.end.tmp`;
    try {
      const handle = openSync(temp, 'w');
      try {
        writeSync(handle, text);
        fsyncSync(handle);
      } finally {
        closeSync(handle);
      }
      renameSync(temp, target);
    } catch (error) {
      try {
        rmSync(temp, { force: true });
      } catch {
        // What is left of a write that failed is in nobody's way.
      }
      throw error;
    }
  }

  // Writes what waits for one account without waiting for anything, as the end of the app needs it. A file that holds
  // more than was understood is left alone, since no copy of it could be kept. → the error where something was not written,
  // null where all of it was.
  function writeNow(id, entry) {
    if (entry.file === entry.stored) return null;
    if (partly.has(id)) return new AccountFileError(WHAT, 'no-copy');
    const target = path.join(folder, `${fileNameOf(id)}.json`);
    const text = JSON.stringify(documentOf(id, entry.file));
    try {
      mkdirSync(folder, { recursive: true });
      replaceNow(target, text);
      if (entry.saved < entry.weighty) {
        // The copy beside it is from before a change of weight. It goes first: none is better than one that undoes that.
        rmSync(`${target}.bak`, { force: true });
        replaceNow(`${target}.bak`, text);
      }
      return null;
    } catch (error) {
      return error;
    }
  }

  // Lets the files follow memory for one account: what stands under its name is folded into its file where that may be,
  // and what has to be written now is written. → whether all of that went through. A file that cannot be written leaves
  // memory as it is, and is tried again at the next use.
  async function follow(account, entry) {
    const { id } = account;
    const namedId = namedIdOf(account);
    let sent = null;
    let isElsewhere = false;
    try {
      await files.change(account, (value) => {
        // What was held under this name went into the account of its number, this change with it. Nothing is written
        // here any more, and whether the file over there followed is not known here.
        isElsewhere = entries.get(id) !== entry;
        if (isElsewhere) return { value };
        if (namedId !== null && joining.get(id) === namedId) {
          // The fold is done, and nothing stands under the name any more. What was noted there meanwhile comes along.
          takeNamed(id, entry, namedId);
          entry.alone = null;
          entries.set(namedId, entryOf(NOTHING));
        }
        if (value !== entry.stored) takeIn(id, entry, value);
        if (entry.file === entry.stored) entry.saved = entry.weighty;
        if (!isDue(id, entry)) return { value };
        sent = { file: entry.file, weighty: entry.weighty };
        return { value: sent.file };
      });
      if (sent !== null) landed(id, entry, sent);
      // A write that was on its way at the end of the app is older than what the end wrote, and must not stay.
      if (isClosed && !isElsewhere) writeNow(id, entry);
      return !isElsewhere;
    } catch (error) {
      unlessOfAFile(error);
      return false;
    }
  }

  const entryOf = (file) =>
    ({ file, stored: file, weighty: 0, saved: 0, wroteAt: now(), isLossDue: false, joined: null, alone: null });

  // The file of one account alone, as it was found. An account whose file could not be read is kept in mind.
  async function firstRead(id) {
    try {
      return (await files.change({ id }, (file) => ({ value: file }))).value;
    } catch (error) {
      unread.add(id);
      throw error;
    }
  }

  // Reads the file of one account by itself, at the first use. Rejects with an AccountFileError while the file is there
  // and cannot be read, and for one of a newer version ('newer-file'): nothing is kept of it then, and the next use asks
  // again. Reading a file is no change of it, but whoever asked while it could not be read was told that nothing is known.
  async function read(id) {
    if (!entries.has(id)) {
      const value = await firstRead(id);
      // Another reader can have been faster.
      if (!entries.has(id)) {
        entries.set(id, entryOf(value));
        if (unread.delete(id)) tellNews(id, NOTHING, value);
      }
    }
    const entry = entries.get(id);
    if (lost.delete(id)) {
      entry.isLossDue = true;
      take(id, entry, { ...entry.file, lostAt: now() });
    }
    if (entry.isLossDue) await follow({ id }, entry);
  }

  // The files follow memory, with the file under the name of the account read first: whether the two are one is asked
  // of what is known of both. → whether the files followed.
  async function settle(account, entry) {
    const namedId = namedIdOf(account);
    // The file under the name can fail by itself. The account is known without it, and the two stay apart.
    if (namedId !== null) await read(namedId).catch(unlessOfAFile);
    return follow(account, entry);
  }

  // account: { id, rsn }. Reads what is known of it where that is not done, and takes in what stands under its name where
  // that may be. → whether it is known now. false while its file cannot be read or is of a newer version: its market is
  // unknown then, and the next call tries again.
  async function know(account) {
    const id = idOf(account);
    try {
      await read(id);
      await settle(account, entries.get(id));
    } catch (error) {
      unlessOfAFile(error);
    }
    return isLoaded(id);
  }

  // The files of all accounts, at the start. One that cannot be read does not keep the others out.
  async function load(accounts) {
    await Promise.all(accounts.map((account) => know(account)));
  }

  // One change: fn(file, { newId }) → the file as it is now, the same object where nothing changed. fn is pure and does
  // not wait. → { file, isSaved }: what is held now, and whether the files followed, with all of the change on disk that
  // could not wait. Memory has changed in both cases, and for an account that is known it has before this function gives
  // its promise back. One that is not known yet is read first, but by itself: fn sees what stands under its name only once
  // the account is known (know).
  // Rejects, with nothing changed, with what fn throws, with a TypeError where fn gives no file back, and with an
  // AccountFileError while the file cannot be read or is of a newer version ('newer-file').
  async function change(account, fn) {
    if (typeof fn !== 'function') throw new TypeError(`${WHAT}: a change has to be a function`);
    const id = idOf(account);
    if (!entries.has(id)) await read(id);
    const entry = entries.get(id);
    const file = fn(entry.file, { newId });
    // A file on disk can leave out the two lists that came last. One that is held has them, since every reader relies on it.
    const isFile = isWholeMarket(file) && Array.isArray(file.cuts) && Array.isArray(file.clockOff);
    if (!isFile) throw new TypeError(`${WHAT}: a change has to give the file back`);
    take(id, entry, file);
    // After the end of the app nothing waits: the app can be gone before the turn of this change comes.
    if (isClosed) writeNow(id, entry);
    const isSaved = await settle(account, entry);
    return { file: entry.file, isSaved };
  }

  // For the end of the app, which waits for nobody: what still waits is written at once, each file in one go. From here
  // on nothing waits any more. Only the code of an error is logged, and once: the names of the files are the accounts'.
  function close() {
    isClosed = true;
    const errors = [...entries].map(([id, entry]) => writeNow(id, entry)).filter((error) => error !== null);
    if (errors.length > 0) console.error('What is known of a market could not be written at the end:', inLog(errors[0]));
  }

  return { load, know, isLoaded, held, change, marketOf, stampOf, close };
}
