// Reads the exporter's files for the notes of the Grand Exchange offers (exchange/notes.js), apart from the sync. The sync looks
// every five seconds, not at all while the hiscores are asked, and tells of an account only once they were: it sees about six
// in ten of the files. An offer that is placed, filled and collected in between would be in no note. The plugin writes at most
// every three seconds, so a look every two sees each file. One that did not change is not read again.
//
// It only ever reads, and changes nothing of what the app knows of an account.

import { normaliseRsn } from '../../shared/account.js';
import { readExporterSnapshots } from '../sync/exporter.js';

export const LOOK_MS = 2_000;

// dir(): the RuneLite folder. accountOf(rsn): the account that is shown under that name, { id, rsn }, or null. notes: from
// createExchangeNotes().
export function createExchangeWatch({ dir, accountOf, notes, setIntervalImpl = setInterval, clearIntervalImpl = clearInterval }) {
  for (const [name, given] of Object.entries({ dir, accountOf, seen: notes?.seen })) {
    if (typeof given !== 'function') throw new TypeError(`createExchangeWatch: ${name} must be a function`);
  }
  const files = new Map(); // what readExporterSnapshots() remembers of the files
  // normalised name → { at: the time of the snapshot handed over last, earlier: that of one from before it that was passed over }
  const seen = new Map();
  let looking = null;
  let timer = null;
  let isStopped = false;

  // The messages of file errors name the account.
  const report = (error) => console.error('A look at the Grand Exchange offers failed:', error?.code ?? error?.message);

  // Whether a snapshot is the next one of its account. One that is older than the last is what an older file still says while
  // the newer is being replaced. Only where such ones go on is it the clock that was set back.
  function isNext(name, at) {
    const last = seen.get(name);
    if (last === undefined || at > last.at) return true;
    if (at === last.at) return false;
    if (last.earlier !== null && at > last.earlier) return true;
    last.earlier = at;
    return false;
  }

  async function lookOnce() {
    const { snapshots } = await readExporterSnapshots(dir(), { cache: files });
    if (isStopped) return;
    for (const snapshot of snapshots.filter(({ loggedIn }) => loggedIn)) {
      const name = normaliseRsn(snapshot.rsn);
      // An account that is not there yet is made by the sync within seconds, and its snapshot waits for that.
      const account = accountOf(snapshot.rsn);
      if (account === null || !isNext(name, snapshot.timestamp)) continue;
      seen.set(name, { at: snapshot.timestamp, earlier: null });
      // Not waited for: a slow disk must not keep it from looking. The notes keep the order themselves.
      notes.seen(account, snapshot).catch(report);
    }
  }

  // One at a time. Never rejects.
  function look() {
    looking ??= lookOnce().catch(report).finally(() => { looking = null; });
    return looking;
  }

  function start() {
    if (timer !== null || isStopped) return;
    timer = setIntervalImpl(look, LOOK_MS);
    look();
  }

  // For the end of the app: nothing is handed over from here on.
  function stop() {
    isStopped = true;
    if (timer !== null) clearIntervalImpl(timer);
    timer = null;
  }

  return { start, stop, look };
}
