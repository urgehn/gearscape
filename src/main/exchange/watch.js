// Reads the exporter's files for the notes of the Grand Exchange offers (exchange/notes.js), apart from the sync. The sync looks
// every five seconds, not at all while the hiscores are asked, and tells of an account only once they were: it sees about six
// in ten of the files. An offer that is placed, filled and collected in between would be in no note. The plugin writes at most
// every three seconds, so a look every two sees each file. One that did not change is not read again.
//
// What it read is kept for the sync, which takes in what it missed itself (missed()).
//
// It only ever reads, and changes nothing of what the app knows of an account.

import { normaliseRsn } from '../../shared/account.js';
import { inLog } from '../inLog.js';
import { readExporterSnapshots } from '../sync/exporter.js';
import { createSnapshotOrder } from '../sync/snapshotOrder.js';

export const LOOK_MS = 2_000;
// How many snapshots of one name are kept for the sync: five minutes of them. It comes for them within seconds.
const KEPT = 100;

// dir(): the RuneLite folder. accountOf(snapshot): the account that what it shows is written down for, { id, rsn }, or null while
// that is not known: the same snapshot is asked for again at the next look. notes: from createExchangeNotes().
export function createExchangeWatch({ dir, accountOf, notes, setIntervalImpl = setInterval, clearIntervalImpl = clearInterval }) {
  for (const [name, given] of Object.entries({ dir, accountOf, seen: notes?.seen })) {
    if (typeof given !== 'function') throw new TypeError(`createExchangeWatch: ${name} must be a function`);
  }
  const files = new Map(); // what readExporterSnapshots() remembers of the files
  const order = createSnapshotOrder();
  const readOrder = createSnapshotOrder();
  const kept = new Map(); // name → the snapshots the sync has not come for, the oldest first
  let looking = null;
  let timer = null;
  let isStopped = false;

  const report = (error) => console.error('A look at the Grand Exchange offers failed:', inLog(error));

  function keep(name, snapshot) {
    if (!readOrder.isNext(name, snapshot.timestamp)) return;
    readOrder.took(name, snapshot.timestamp);
    // None that is later than this one: the clock of the computer was set back since.
    const earlier = (kept.get(name) ?? []).filter(({ timestamp }) => timestamp < snapshot.timestamp);
    kept.set(name, [...earlier, snapshot].slice(-KEPT));
  }

  // name: normalised. → the snapshots of that name from before that time which no call has given yet, the oldest first. Later
  // ones wait: whoever asks has read a file, and the plugin may have written the next one since.
  function missed(name, before) {
    const snapshots = kept.get(name) ?? [];
    kept.set(name, snapshots.filter(({ timestamp }) => timestamp > before));
    return snapshots.filter(({ timestamp }) => timestamp < before);
  }

  async function lookOnce() {
    const { snapshots } = await readExporterSnapshots(dir(), { cache: files });
    if (isStopped) return;
    for (const snapshot of snapshots) keep(normaliseRsn(snapshot.rsn), snapshot);
    for (const snapshot of snapshots.filter(({ loggedIn }) => loggedIn)) {
      const name = normaliseRsn(snapshot.rsn);
      // An account that is not there yet is made by the sync within seconds, and its snapshot waits for that.
      const account = accountOf(snapshot);
      if (account === null || !order.isNext(name, snapshot.timestamp)) continue;
      order.took(name, snapshot.timestamp);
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

  return { start, stop, look, missed };
}
