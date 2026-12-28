// Sync orchestrator. Runs the account providers in a fixed order, hands what they report to the
// account store, decides which account the app shows, and tells the rest of the app through `emit`.
//
// One cycle:
//   1 RuneLite directory status       4 RuneLite window titles
//   2 RuneLite config file            5 who is logged in, and the active account
//   3 Account Data Exporter files     6 hiscores for the active account, and once for others that are played
//                                       or whose snapshot waits for them
// Steps 1 to 5 read local files and are cheap, so they run on every cycle. Step 6 is the only
// network access and is rate limited here. Each provider is isolated: its failure is recorded in
// `providers.<name>.error` and the cycle carries on with the next one.
//
// Between two cycles the exporter files are looked at every five seconds, while a RuneLite window
// is open: step 3 alone, then who is logged in and the active account. That is what shows a new
// Slayer task while the player still stands at the Slayer master.
//
// Whose save it is comes first (judge.js). A League, another character and a player who had the
// name before all write to the file of one name, and two characters can stand under one name on two
// tables of the hiscores. So the judge hears what RuneLite's settings say of the names before
// anything of them is stored, and is asked of every snapshot and every answer of the hiscores. Only
// what it lets through goes to the store. A snapshot it refuses or holds is offered to it again with
// every look at the files: a word of the player, newer settings or an answer of the hiscores can
// make it say something else.
//
// An account the user removed from GearScape is hidden (settings.hiddenAccountIds): nothing that
// RuneLite, the exporter or the hiscores report of it is stored, it is never made the active
// account and never counted as online. RuneLite and the exporter go on naming every account that
// was ever logged in, so a removed snapshot alone would be back within one cycle. A hidden account
// renamed in the game is known by its new name as soon as RuneLite's config names its hash with
// it, so the exporter's snapshot under that name stays out as well (hiddenRenames).
//
// A name is never enough to take one account for another. Two accounts of one name, a numbered one
// and one known by the name alone, become one where the judge has proof that they are one player,
// and then all that was noted of either is kept (joinProved). Two of which nothing is proved stay
// two, whether one of them is hidden or not.

import { stat } from 'node:fs/promises';
import { normaliseRsn } from '../../shared/account.js';
import { inLog } from '../inLog.js';
import { resolveActiveAccount } from './activeAccount.js';
import { readExporterSnapshots } from './exporter.js';
import { experienceOf, fetchHiscores, isListedThere, probeMode } from './hiscores.js';
import { createPace } from './pace.js';
import { readRuneliteConfig } from './runeliteConfig.js';
import { defaultRuneliteDir, findRsProfileFile, runeliteStatus } from './runeliteDir.js';
import { createSnapshotOrder } from './snapshotOrder.js';

const POLL_MS = 20_000;
// How often the exporter files are looked at between two cycles. The plugin writes within about
// three seconds of a change, so a change is on screen some eight seconds after it happened.
const CHECK_MS = 5_000;
// The plugin stops writing a file when its account logs out or the client closes, and that file
// keeps saying LOGGED_IN for ever. So a snapshot counts as "logged in now" only while it is under
// two and a half minutes old. Not two: the plugin rewrites the file of a player who stands idle
// only every two minutes, a few seconds late (it looks about every three seconds), so a window
// of two minutes would end exactly where the next write is due, and the cycle that falls just
// before that write would show a logged-in player as logged out. The half minute on top is more
// than one sync cycle. Within the window the window titles decide, where they can be read: see
// whoIsOnline().
const ONLINE_MS = 150_000;
const HISCORES_MAX_AGE_MS = 15 * 60_000;
// How long the timer waits before it repeats a lookup that failed. Where the hiscores themselves said no it can be longer
// (pace.js), and then nobody goes past it.
const HISCORES_RETRY_MS = 60_000;
const NOT_FOUND = 'not found on hiscores';
// A snapshot that is held for one of these is of the one account its name means. That one is there to be asked about, also
// where nothing of it was ever stored. Where the name could mean another one, or is an old one, none is made for it.
const HELD_FOR_ITS_ACCOUNT = new Set(['first-sight', 'in-doubt', 'not-asked', 'no-experience']);
const JUDGE_PARTS = ['settings', 'accountOf', 'take', 'heard', 'mayJoin', 'areApart', 'waiting', 'isOther', 'keptOut', 'ownSaid', 'claim', 'unclaim'];

const RSN_MAX_LENGTH = 12;
const RSN_PATTERN = /^[A-Za-z0-9 _-]+$/;
const RSN_ID_PREFIX = 'rsn:';
const ACCOUNT_ID_SETTINGS = ['selectedAccountId', 'defaultAccountId', 'lastActiveAccountId'];
// The accounts the user chose; a hidden account is taken out of them. The account that was active
// last needs no such care: the next account made active takes its place.
const CHOSEN_ID_SETTINGS = ['selectedAccountId', 'defaultAccountId'];
// The longest name kept with a hidden account, and how many accounts may be hidden (settings.js).
const MAX_HIDDEN_NAME = 64;
const MAX_HIDDEN = 500;

const messageOf = (error) => (error instanceof Error ? error.message : String(error));
// One account id or a list of them, as hide() and show() take them; anything else is none.
const idsOf = (value) => (Array.isArray(value) ? value : [value]).filter((id) => typeof id === 'string' && id !== '');

// How to name `account` to store.apply so that data fetched for it lands on exactly that account:
// by its id, because two accounts can carry the same name, after a name change or where a name
// alone was somebody else, and a name alone reaches the numbered one of them. The hash goes along
// where it has one, and its own spelling of the name, so the name on screen does not change.
function addressOf(account) {
  const address = { accountId: account.id, rsn: account.rsn };
  if (!account.id.startsWith(RSN_ID_PREFIX)) address.accountHash = account.id;
  return address;
}

// markets: the market files (market/store.js), loaded for the accounts of the store.
// judge: createJudge() (judge.js), over the same store and market files.
// tableOf(accountId) → the table of the hiscores that lists the account, a key of HISCORE_TABLES (hiscores.js).
// wantsListed(accountId) → whether the player is about to be asked where that account plays, so that it is of use to know
// whether the table of Hardcore Worlds lists it (listedOf()).
// onSnapshot(account, snapshot, verdict): told of every snapshot of a logged-in account the store has, once for each verdict of
// the judge, and of one that is taken after the store took it. snapshot: as parseExporterSnapshot() gives it (exporter.js).
// missed(name, before) → the snapshots of that normalised name from before that time that somebody who looks more often has read
// since the last call, the oldest first (exchange/watch.js). Those between two looks of the sync are taken in like its own.
export function createSync({
  settings,
  store,
  markets,
  judge,
  tableOf,
  http,
  homedir,
  now = Date.now,
  detectWindows,
  emit,
  onSnapshot = () => {},
  missed = () => [],
  wantsListed = () => false,
  setIntervalImpl = setInterval,
  clearIntervalImpl = clearInterval,
}) {
  // Checked here because inside a cycle these mistakes would be swallowed as provider errors.
  if (typeof homedir !== 'string' || homedir === '') {
    throw new TypeError('createSync: homedir must be the path of the home directory');
  }
  if (typeof detectWindows !== 'function') throw new TypeError('createSync: detectWindows must be a function');
  if (typeof emit !== 'function') throw new TypeError('createSync: emit must be a function');
  if (typeof onSnapshot !== 'function') throw new TypeError('createSync: onSnapshot must be a function');
  if (typeof missed !== 'function') throw new TypeError('createSync: missed must be a function');
  if (typeof wantsListed !== 'function') throw new TypeError('createSync: wantsListed must be a function');
  if (typeof tableOf !== 'function') throw new TypeError('createSync: tableOf must be a function');
  if (typeof markets?.know !== 'function' || typeof markets.held !== 'function') throw new TypeError('createSync: expected the market files');
  const lacks = JUDGE_PARTS.find((part) => typeof judge?.[part] !== 'function');
  if (lacks !== undefined) throw new TypeError(`createSync: judge must have ${lacks}()`);

  const current = {
    activeId: null,
    mode: 'auto',
    reason: 'none',
    online: [],
    runelite: { dir: null, exists: false, hasProfiles: false, hasExporter: false },
    providers: {
      hiscores: { at: null, error: null },
      runelite: { at: null, error: null },
      exporter: { at: null, error: null },
    },
    // Of the active account: whether RuneLite shows another save than its own (isOther() of the judge), the sections of its
    // newest snapshot that were kept out as older than another save, and the name for which the player said that it is its own.
    otherSave: false,
    leftOut: [],
    ownSaid: null,
    // Cycles of this run whose local part (steps 1 to 5) is done. While it is 0 the accounts
    // show what an earlier run stored, which nothing may be compared with yet.
    cycles: 0,
  };
  const state = () => structuredClone(current);

  let running = null; // the cycle in flight
  let queued = null; // one more cycle that follows it, for a refresh asked for while it ran
  let started = false;
  let timer = null;
  let checkTimer = null;
  let checking = null; // the five-second exporter check in flight
  let deciding = 0; // calls of select() and addByRsn() that are settling the active account right now
  let stepping = Promise.resolve(); // the end of the last look at the exporter files, which the next one waits for
  let configSeen = null; // { file, mtimeMs, size, hiddenChanges } of the RuneLite config as last applied
  let configSaid = null; // { savedAt, accounts } of that config, as the judge was told it
  let hiddenChanges = 0; // how often the hidden accounts changed in this run
  const exporterFiles = new Map(); // what readExporterSnapshots() remembers of the files it has read
  const snapshotOrder = createSnapshotOrder(); // of the exporter snapshots that were applied, by normalised rsn
  const lookedAt = new Map(); // normalised rsn -> the time of the last snapshot that was looked at, whatever came of it
  let exporterNames = new Set(); // normalised rsns the exporter folder holds a snapshot for
  let exporterFresh = []; // { id, at }[]: accounts whose snapshot says LOGGED_IN and is younger than ONLINE_MS
  let exporterOnline = []; // those of them that count as logged in now, see whoIsOnline()
  let windowsSeen = false; // the last window detection found at least one RuneLite window
  let windowOnline = []; // ids of accounts named in a RuneLite window title
  // Account id -> { table, askedAt, okAt, error, retryAt, hiscores }: the last hiscores lookup of this run. hiscores: the
  // experience the table last gave (experienceOf()), null where it does not know the name.
  const lookups = new Map();
  const listed = new Map(); // account id -> whether the table of Hardcore Worlds lists it, null where there was no answer
  const probes = new Map(); // account id -> { done, error }: last mode probe of this run
  const pace = createPace({ now }); // for how long the hiscores are to be left alone, whoever wants to ask them
  let refusal = null; // what they last said no with, for an account that has to wait because of it
  const judged = new Map(); // normalised rsn -> { id, live }: whose its newest snapshot is and what that shows, id null for nobody's
  const told = new Map(); // normalised rsn -> the last verdict that onSnapshot was told, or would have been
  // Hidden account id -> the name RuneLite's config gives its hash, as of the last read of the
  // config: the name a hidden account was renamed to in the game, which nothing kept with it says.
  let hiddenRenames = new Map();

  // A listener that throws (a window that is closing) must not break a cycle.
  function send(event, payload) {
    try {
      emit(event, payload);
    } catch (error) {
      console.error(`Sync event ${event} was not delivered:`, inLog(error));
    }
  }

  // Never waited for, and never rejects: what follows an account from snapshot to snapshot can write
  // files, and must neither break a cycle nor hold it up.
  async function follow(account, snapshot, verdict) {
    try {
      await onSnapshot(account, snapshot, verdict);
    } catch (error) {
      console.error('A snapshot was not followed:', inLog(error));
    }
  }

  // settings.set() keeps a change in memory even when the file cannot be written, so a failed
  // save costs the next start its memory, not this session its state.
  async function saveSettings(patch) {
    try {
      await settings.set(patch);
    } catch (error) {
      console.error('Could not save settings:', inLog(error));
    }
  }

  // The store folds an account first known by name only (id `rsn:<name>`) into the account RuneLite
  // identifies by hash, and the old id stops existing. Everything that points at it moves along.
  async function followMerge(from, to) {
    if (lookups.has(from) && !lookups.has(to)) lookups.set(to, lookups.get(from));
    lookups.delete(from);
    if (listed.has(from) && !listed.has(to)) listed.set(to, listed.get(from));
    listed.delete(from);
    // A snapshot that was taken is not judged again, so what it said of who is playing moves along.
    for (const one of judged.values()) if (one.id === from) one.id = to;
    if (current.activeId === from) {
      current.activeId = to;
      send('account-changed', { activeId: to });
    }
    const saved = settings.get();
    const moved = ACCOUNT_ID_SETTINGS.filter((key) => saved[key] === from).map((key) => [key, to]);
    if (moved.length > 0) await saveSettings(Object.fromEntries(moved));
    await unhide([from]);
  }

  // The names a hidden account goes by, normalised: the one kept with it, the one of its snapshot
  // while that is stored, the one in an `rsn:` id, and the one RuneLite's config gives it now.
  function hiddenNamesOf(id, saved) {
    const names = new Set();
    if (Object.hasOwn(saved.hiddenAccountNames, id)) names.add(normaliseRsn(saved.hiddenAccountNames[id]));
    names.add(normaliseRsn(store.get(id)?.rsn));
    if (id.startsWith(RSN_ID_PREFIX)) names.add(id.slice(RSN_ID_PREFIX.length));
    names.add(normaliseRsn(hiddenRenames.get(id)));
    names.delete('');
    return names;
  }

  // The name to make a hidden account anew under, as it is shown again: the one RuneLite's config
  // gives it now, else the one kept with it, else the one in an `rsn:` id, else none ('').
  function shownName(id, saved) {
    if (hiddenRenames.has(id)) return hiddenRenames.get(id);
    if (Object.hasOwn(saved.hiddenAccountNames, id)) return saved.hiddenAccountNames[id];
    return id.startsWith(RSN_ID_PREFIX) ? id.slice(RSN_ID_PREFIX.length) : '';
  }

  function hiddenAccounts() {
    const saved = settings.get();
    const ids = new Set(saved.hiddenAccountIds);
    const names = new Set([...ids].flatMap((id) => [...hiddenNamesOf(id, saved)]));
    return { ids, names };
  }

  // Whether `partial`, which names its account by id or hash, is data of a hidden account. An account
  // that is stored and not hidden is one the player sees, so its data is always its own. One that is
  // not stored would be a new one on the page, and it stays out while it can be a hidden account under
  // its other id: the one known by name alone that RuneLite has a number for by now, unless the two
  // are proved to be two characters, or a hidden one that goes by that name.
  function isHiddenPartial({ accountId, accountHash, rsn }) {
    const id = accountId || accountHash;
    const hidden = hiddenAccounts();
    if (hidden.ids.has(id)) return true;
    if (hidden.ids.size === 0 || store.get(id) !== null) return false;
    const name = normaliseRsn(rsn);
    if (id.startsWith(RSN_ID_PREFIX)) return hidden.names.has(name);
    const namedId = `${RSN_ID_PREFIX}${name}`;
    return hidden.ids.has(namedId) && judge.areApart(id, namedId) !== true;
  }

  // Resolves to what the store answers, or to null for data of a hidden account, which is not
  // stored: asked for before the account was hidden (the hiscores) or read since (RuneLite, the exporter).
  async function applyToStore(partial) {
    // Of an account that is not stored, what is known of it says whether it is another one than the hidden one of its name.
    await knowMarkets(partial);
    return isHiddenPartial(partial) ? null : storeIt(partial);
  }

  async function storeIt(partial) {
    const result = await store.apply(partial);
    if (result.absorbedId) await followMerge(result.absorbedId, result.account.id);
    return result;
  }

  // Reads the market file of an account the store does not have yet, and that of its name with it. A removed account leaves its
  // market file behind, and nothing else would read that again. Whether two accounts are one player is asked of these files.
  async function knowMarkets({ accountId, accountHash, rsn }) {
    const id = accountId || accountHash || `${RSN_ID_PREFIX}${normaliseRsn(rsn)}`;
    if (store.get(id) === null) await markets.know({ id, rsn: rsn ?? '' });
  }

  // The partial of an account the settings give no number, with the account its name means by all that is known. null where
  // that cannot be told, or for an old name: its data is then of nobody.
  function placed(partial) {
    if (typeof partial.accountHash === 'string') return partial;
    const meant = judge.accountOf(partial.rsn);
    return meant === null ? null : { ...partial, ...addressOf(meant) };
  }

  // The name the config gives each hidden account it names by hash (RuneLite's own accounts, as
  // readRuneliteConfig() lists them). The partial of such an account is not stored; its name is
  // kept for the run, until the next read of the config.
  function renamesOf(accounts) {
    const hidden = new Set(settings.get().hiddenAccountIds);
    const renames = new Map();
    for (const { accountHash, rsn } of accounts) {
      if (typeof accountHash === 'string' && hidden.has(accountHash) && typeof rsn === 'string' && rsn !== '') renames.set(accountHash, rsn);
    }
    return renames;
  }

  // The numbered account that an account known by name alone is proved to be, as { id, rsn }, null where nothing is proved:
  // one that is stored under that name, or a hidden one that RuneLite's config gives it.
  function provedNumber(namedId) {
    const name = namedId.slice(RSN_ID_PREFIX.length);
    const numbered = [...store.list(), ...[...hiddenRenames].map(([id, rsn]) => ({ id, rsn }))];
    return numbered.find(({ id, rsn }) =>
      !id.startsWith(RSN_ID_PREFIX) && normaliseRsn(rsn) === name && judge.mayJoin(id, namedId) === true) ?? null;
  }

  // Makes one of two accounts that are proved to be one player, with every cycle, whatever brought the
  // proof and whether or not anything new was read of them. The store keeps all the player noted of
  // either. The number of it can be hidden: the exporter's snapshot makes an account under the new name
  // within seconds of a login, while RuneLite saves its config only every few minutes, and by that the
  // account is seen to be the hidden one. Then it is hidden from here on, and a choice that names it goes.
  async function joinProved() {
    for (const { id: namedId } of store.list()) {
      if (!namedId.startsWith(RSN_ID_PREFIX)) continue;
      const number = provedNumber(namedId);
      if (number === null) continue;
      const partial = { ...addressOf(number), sections: {} };
      if (!settings.get().hiddenAccountIds.includes(number.id)) {
        await storeIt(partial);
        continue;
      }
      const saved = settings.get();
      const chosen = CHOSEN_ID_SETTINGS.filter((key) => saved[key] === namedId).map((key) => [key, null]);
      if (chosen.length > 0) await saveSettings(Object.fromEntries(chosen));
      await store.apply(partial);
      await unhide([namedId]);
    }
  }

  async function syncConfig(dir) {
    const file = await findRsProfileFile(dir);
    if (file === null) {
      // No RuneLite or no profile yet. `runelite` in the state says so; it is not an error.
      configSeen = null;
      configSaid = { savedAt: null, accounts: [] };
      await judge.settings(configSaid);
      current.providers.runelite.error = null;
      return;
    }
    // Stat on every cycle, read only when the file changed. RuneLite replaces the file when it
    // saves; if that happens right now the stat fails and the reader, which retries, takes over.
    // Read again as well once the hidden accounts changed: an account shown again gets back what
    // the file holds of it without waiting for RuneLite to save. Counted before the read, so a
    // change during it is not taken for one the read has seen.
    const changes = hiddenChanges;
    const seen = await stat(file).then(
      ({ mtimeMs, size }) => ({ file, mtimeMs, size, hiddenChanges: changes }),
      () => null,
    );
    const unchanged =
      seen !== null &&
      configSeen !== null &&
      seen.file === configSeen.file &&
      seen.mtimeMs === configSeen.mtimeMs &&
      seen.size === configSeen.size &&
      seen.hiddenChanges === configSeen.hiddenChanges;
    if (unchanged) {
      // Market files that could not be read are tried again with that, and it looks at the clock.
      await judge.settings(configSaid);
      await joinProved();
    } else {
      const config = await readRuneliteConfig(file);
      const accounts = config?.accounts ?? [];
      // Before anything of these accounts is stored: the store still has the names from before.
      configSaid = { savedAt: config?.mtimeMs ?? null, accounts };
      await judge.settings(configSaid);
      // Taken before anything is applied, so a name-only partial of this read is checked against it too.
      if (config !== null) hiddenRenames = renamesOf(accounts);
      let failure = null;
      for (const { partial } of accounts) {
        // One account that cannot be saved must not keep the others out.
        try {
          const own = placed(partial);
          if (own !== null) await applyToStore(own);
        } catch (error) {
          failure ??= error;
        }
      }
      if (config !== null) await joinProved();
      if (failure) throw failure;
      // Remembered only now, so a cycle that failed is repeated. `seen` was taken before the
      // read: if the file changed in between, the next cycle sees a newer one and reads again.
      configSeen = config === null ? null : seen;
    }
    current.providers.runelite = { at: now(), error: null };
  }

  // Has the judge say whose save a snapshot shows, stores it where it is the account's own, and tells of it. → whether anything
  // came of it. One of a hidden account is not so much as judged, since the judge writes down what it sees, and it is not
  // counted as seen, so it is judged once the account is shown again.
  async function takeSnapshot(name, snapshot) {
    const meant = judge.accountOf(snapshot.rsn);
    if (meant !== null && isHiddenPartial(addressOf(meant))) return false;
    const verdict = await judge.take(snapshot);
    const { use, why, accountId } = verdict;
    // Where the name may be somebody else's, it does not say who is playing.
    judged.set(name, { id: why === 'two-names' ? null : accountId, live: snapshot.live });
    if (use === 'take') {
      if ((await applyToStore(verdict.partial)) === null) return false;
      snapshotOrder.took(name, snapshot.timestamp);
    } else if (told.get(name) === verdict) {
      return false;
    } else if (accountId !== null && HELD_FOR_ITS_ACCOUNT.has(why) && store.get(accountId) === null) {
      await applyToStore({ ...addressOf({ id: accountId, rsn: snapshot.rsn }), sections: {} });
    }
    told.set(name, verdict);
    const account = accountId === null ? null : store.get(accountId);
    if (snapshot.loggedIn && account !== null) follow(account, snapshot, verdict);
    return true;
  }

  // The snapshots of that name from between the last one that was looked at and the one of now. The judge is never shown one
  // from before what it has seen, not even where that one was held: it goes by what the last one left behind.
  function missedBefore(name, at) {
    const last = lookedAt.get(name) ?? -Infinity;
    return missed(name, at).filter(({ timestamp }) => timestamp > last);
  }

  // tally.news counts the snapshots something came of, also when the step ends in a failure.
  async function syncExporter(dir, tally = { news: 0 }) {
    const [names, fresh] = [new Set(), []];
    // What is known of who is playing is replaced in one go: whoever asks meanwhile gets what the last look gave.
    const done = () => { [exporterNames, exporterFresh] = [names, fresh]; };
    if (!current.runelite.hasExporter) {
      current.providers.exporter.error = null; // the plugin is optional: nothing to report
      done();
      return;
    }
    let failure = null;
    try {
      // A file is read only when it changed since it was last read, by a cycle or by a check.
      const { snapshots, schemaError } = await readExporterSnapshots(dir, { cache: exporterFiles });
      for (const snapshot of snapshots) {
        const name = normaliseRsn(snapshot.rsn);
        names.add(name);
        // The plugin rewrites its files every few seconds and the store counts a newer capture time
        // as a change, so a snapshot is applied once per timestamp, and an older file is no news.
        if (!snapshotOrder.isNext(name, snapshot.timestamp)) continue;
        for (const one of [...missedBefore(name, snapshot.timestamp), snapshot]) {
          lookedAt.set(name, one.timestamp);
          try {
            if (await takeSnapshot(name, one)) tally.news += 1;
          } catch (error) {
            failure ??= error;
          }
        }
      }
      const time = now();
      for (const snapshot of snapshots) {
        if (!snapshot.loggedIn || time - snapshot.timestamp >= ONLINE_MS) continue;
        const id = judged.get(normaliseRsn(snapshot.rsn))?.id ?? null;
        if (id !== null) fresh.push({ id, at: snapshot.timestamp });
      }
      if (failure === null) current.providers.exporter = { at: time, error: schemaError };
    } finally {
      done();
    }
    if (failure) throw failure;
  }

  // The exporter step, one at a time: a look the player asked for can fall into a cycle, and side by side the two would hand
  // one snapshot over twice.
  function lookAtSnapshots(dir, tally) {
    const step = stepping.then(() => guarded('exporter', () => syncExporter(dir, tally)));
    stepping = step;
    return step;
  }

  // The account the title of a window means, null where the judge cannot tell, or where the file of that name may be somebody
  // else's: the title would then make an account active that the file does not.
  function accountOfTitle(rsn) {
    if (judged.get(normaliseRsn(rsn))?.id === null) return null;
    return judge.accountOf(rsn)?.id ?? null;
  }

  async function syncWindows() {
    // "Cannot tell" (not Windows, PowerShell failed) is treated as "no RuneLite window".
    windowsSeen = false;
    windowOnline = [];
    try {
      const { running, rsns } = await detectWindows();
      windowsSeen = running === true;
      // Any window titled "RuneLite - <text>" is reported; only names of known accounts count.
      windowOnline = rsns.map(accountOfTitle).filter((id) => id !== null);
    } catch {
      // Both stay as set above.
    }
  }

  // Decides which fresh exporter snapshots stand for an account that is logged in now. A fresh
  // snapshot alone does not say so: after a logout, or a relog as another account in the same
  // client, the file of the old account goes on counting as fresh until ONLINE_MS has passed.
  // RuneLite puts the name of the logged-in player in its window title, so where a RuneLite
  // window was found, a snapshot counts only when a window carries its account's name. Without
  // such a window (not Windows, PowerShell failed, or the client is gone) the age of the
  // snapshot is all there is.
  function whoIsOnline() {
    exporterOnline = windowsSeen ? exporterFresh.filter((entry) => windowOnline.includes(entry.id)) : exporterFresh;
  }

  // The hiscores status describes the account that is shown: when its data was last fetched (in
  // this run, else the age of what an earlier run stored) and what the last attempt ran into.
  function hiscoresStatus() {
    const account = store.get(current.activeId);
    if (!account) return { at: null, error: null };
    const lookup = lookups.get(account.id);
    return {
      at: lookup?.okAt ?? account.sections.activities?.at ?? null,
      error: lookup?.error ?? probes.get(account.id)?.error ?? null,
    };
  }

  // What the page is to know of the save RuneLite shows of the active account.
  function saveShown(id) {
    if (id === null) return { otherSave: false, leftOut: [], ownSaid: null };
    return { otherSave: judge.isOther(id), leftOut: [...judge.keptOut(id)], ownSaid: judge.ownSaid(id) };
  }

  // Runs synchronously up to the event, so a select() that arrives in the middle of a cycle and
  // the cycle itself each compare against the latest answer and announce a switch exactly once.
  // Another save than the own one changes nothing of an account, so nobody else would say that it
  // is shown, or no longer: that is announced the same way.
  async function resolveActive() {
    const saved = settings.get();
    const resolved = resolveActiveAccount({
      selectedId: saved.selectedAccountId,
      exporterOnline,
      windowOnline,
      currentId: current.activeId,
      lastActiveId: saved.lastActiveAccountId,
      defaultId: saved.defaultAccountId,
      knownIds: new Set(idsInStore()),
      hiddenIds: new Set(saved.hiddenAccountIds),
    });
    const changed = resolved.id !== current.activeId;
    const { otherSave, leftOut, ownSaid } = current;
    const save = saveShown(resolved.id);
    const isNews = changed || JSON.stringify(save) !== JSON.stringify({ otherSave, leftOut, ownSaid });
    Object.assign(current, save);
    current.activeId = resolved.id;
    current.mode = resolved.mode;
    current.reason = resolved.reason;
    current.online = resolved.online;
    current.providers.hiscores = hiscoresStatus();
    if (isNews) send('account-changed', { activeId: resolved.id });
    if (changed) await saveSettings({ lastActiveAccountId: resolved.id });
  }

  // Which table gave the hiscores that are stored of an account, null where none are. One that has no note of it, or newer
  // ones than the note is of, had them from a version that asked the main table alone.
  function storedTable({ id, sections }) {
    const times = Object.values(sections).filter(({ source }) => source === 'hiscores').map(({ at }) => at);
    if (times.length === 0) return null;
    const { heard } = markets.held(id);
    return heard !== null && heard.at >= Math.max(...times) ? heard.table : 'main';
  }

  // Drops what another table gave than the one that lists the account now. A name can be another player on each, and a name
  // that is not on the new one would keep the kills of the old one for good. → whether anything was dropped.
  async function dropOtherTables() {
    let isAny = false;
    for (const account of store.list().map(({ id }) => store.get(id))) {
      const table = account === null ? null : storedTable(account);
      if (table === null || table === tableOf(account.id)) continue;
      isAny = true;
      try {
        await store.dropSource(account.id, 'hiscores');
      } catch (error) {
        console.error('Could not drop the hiscores of another table:', inLog(error)); // tried again with the next look
      }
    }
    return isAny;
  }

  // One request to the hiscores, or the row of them that one question takes. Rejects as `request` does. What comes of it
  // sets the pace. That the hiscores do not know a name is an answer.
  async function askHiscores(request) {
    try {
      const answer = await request();
      pace.answered();
      return answer;
    } catch (error) {
      pace.failed(error);
      if (pace.waitMs() > 0) refusal = messageOf(error);
      throw error;
    }
  }

  // Fetches skills and kill counts for `account` when its stored activities are missing or 15
  // minutes old, or when a snapshot waits for the first answer of this run (judge.waiting()). The
  // timer (`onDemand` false) also waits after an attempt that left nothing to store: a minute after
  // a failure, 15 minutes after an answer. A refresh the user asked for does not wait, unless the
  // hiscores said no: then nobody asks before their time, and the account counts as asked, so that
  // nothing waits for an answer that is not coming. Resolves to true when the hiscores were asked,
  // or count as asked from now on. The judge hears of each of these, and only what it lets through of
  // an answer is stored: the name can be another character's by now.
  async function lookUp(account, onDemand) {
    const time = now();
    const table = tableOf(account.id);
    // What another table said, or when it was asked, says nothing of this one.
    const last = lookups.get(account.id)?.table === table ? lookups.get(account.id) : undefined;
    const stored = account.sections.activities;
    // A time in the future (the clock was set back) does not count as fresh, nor as one to wait after.
    const fresh = stored !== undefined && time >= stored.at && time - stored.at < HISCORES_MAX_AGE_MS;
    const waiting = !onDemand && last !== undefined && time >= last.askedAt && time < last.retryAt;
    const isAwaited = judge.waiting().includes(account.id) || (last === undefined && wantsListed(account.id));
    if ((fresh && !isAwaited) || waiting) return false;

    const result = { table, askedAt: time, okAt: last?.okAt ?? null, error: null, retryAt: time + HISCORES_RETRY_MS, hiscores: last?.hiscores ?? null };
    const leftAlone = pace.waitMs();
    if (leftAlone > 0) {
      await judge.heard(account, null, table);
      lookups.set(account.id, { ...result, error: refusal, retryAt: time + leftAlone });
      return true;
    }
    let partial = null;
    try {
      partial = await askHiscores(() => fetchHiscores(http, account.rsn, time, table));
      result.hiscores = partial === null ? null : experienceOf(partial);
      result.retryAt = time + HISCORES_MAX_AGE_MS; // the hiscores answered
    } catch (error) {
      result.error = messageOf(error);
    }
    try {
      const { partial: own } = await judge.heard(account, partial, table);
      // Meanwhile the player can have said that it plays in the other market, whose table this is not.
      if (result.error === null && own === null) result.error = NOT_FOUND;
      else if (own !== null && tableOf(account.id) === table && (await applyToStore({ ...own, ...addressOf(account) })) !== null) result.okAt = time;
    } catch (error) {
      result.error = messageOf(error);
    }
    // An account hidden or removed while the hiscores were asked keeps no lookup: shown again, it
    // is asked at once, and nothing says it holds hiscores that were never stored.
    if (store.get(account.id) !== null && !settings.get().hiddenAccountIds.includes(account.id)) lookups.set(account.id, result);
    return true;
  }

  // Asks the table of Hardcore Worlds whether it lists an account of which the player is about to be asked where it plays, once
  // in a run. The answer stands beside that question and proves nothing, so it is stored nowhere. It is held against what the
  // main table said and what the newest snapshot shows. Resolves to true when the hiscores were asked.
  async function askListed({ id, rsn }) {
    const lookup = lookups.get(id);
    const live = [...judged.values()].findLast((one) => one.id === id)?.live;
    const hasMain = lookup?.table === 'main' && [null, NOT_FOUND].includes(lookup.error);
    if (listed.has(id) || !hasMain || live === undefined || pace.waitMs() > 0 || !wantsListed(id)) return false;
    listed.set(id, null);
    try {
      const there = await askHiscores(() => fetchHiscores(http, rsn, now(), 'hardcoreWorlds'));
      listed.set(id, there !== null && isListedThere(experienceOf(there), lookup.hiscores, live));
    } catch {
      // It was asked, and nothing is known of it. The next start asks again.
    }
    return true;
  }

  const listedOf = (id) => listed.get(id) ?? null;

  // Asks the ironman tables which mode an account has when nothing else says. A probe is up to
  // three requests, so the timer tries it once per run; one that failed is tried again when the
  // user refreshes. Resolves to true when the hiscores were asked.
  async function probe(account, onDemand) {
    const { id, rsn } = account;
    // An account with an exporter snapshot gets its mode from there, or not at all.
    if (account.mode !== 'unknown' || exporterNames.has(normaliseRsn(rsn))) return false;
    const earlier = probes.get(id);
    if (earlier !== undefined && (earlier.done || !onDemand)) return false;
    // On the mode tables "not listed" reads as "main", and a player the main table does not list
    // is on none of them. So only a player the hiscores are known to list is probed: found by
    // this run's last lookup, or by an earlier run. The latter is what a missing lookup means,
    // because lookUp() skips an account only while it holds fresh hiscores data.
    const lookup = lookups.get(id);
    if (lookup !== undefined && lookup.error !== null) return false;
    if (pace.waitMs() > 0) return false;

    const result = { done: false, error: null };
    probes.set(id, result);
    try {
      const mode = await askHiscores(() => probeMode(http, rsn));
      result.done = true; // answered: not asked again in this run, whatever the store makes of it
      await applyToStore({ ...addressOf(account), mode, modeSource: 'hiscores', sections: {} });
    } catch (error) {
      result.error = messageOf(error);
    }
    return true;
  }

  // Hiscores for the active account, and for each other one with a live snapshot, until they have answered for it once in
  // this run. Whether a window names it, so that it counts as logged in, does not matter: a title can lack the name. And for
  // each one whose snapshot waits for them, however old that is: it would stay out until somebody chooses the account.
  // Resolves to true when the hiscores were asked.
  async function syncHiscores(onDemand) {
    const { activeId } = current;
    const hasAnswered = (id) => lookups.has(id) && [null, NOT_FOUND].includes(lookups.get(id).error);
    const hidden = settings.get().hiddenAccountIds;
    const isPlayed = exporterFresh.map(({ id }) => id).filter((id) => !hasAnswered(id));
    // One that is among both is asked for once: the second time it is no longer due.
    const others = [...isPlayed, ...judge.waiting()].filter((id) => id !== activeId && !hidden.includes(id));
    let asked = false;
    const account = store.get(activeId);
    if (account && account.rsn !== '') {
      asked = await lookUp(account, onDemand);
      if (await probe(account, onDemand)) asked = true;
      if (await askListed(account)) asked = true;
    }
    for (const id of others) {
      const other = store.get(id);
      if (other !== null && other.rsn !== '' && (await lookUp(other, false))) asked = true;
    }
    return asked;
  }

  async function guarded(name, work) {
    try {
      await work();
    } catch (error) {
      // The time of the last good run stays, so the UI can say how old the data is.
      current.providers[name].error = messageOf(error);
    }
  }

  async function cycle(onDemand) {
    // A check in flight ends first: side by side the two would hand one snapshot to the store twice.
    if (checking !== null) await checking;
    const dir = settings.get().runeliteDir || defaultRuneliteDir(homedir);
    current.runelite = await runeliteStatus(dir);
    await guarded('runelite', () => syncConfig(dir));
    await lookAtSnapshots(dir);
    await dropOtherTables();
    await syncWindows();
    whoIsOnline();
    await resolveActive();
    current.cycles += 1;
    // The local results go out before the network is asked, which can take many seconds.
    send('sync-status', state());
    const isAwaited = judge.waiting().length > 0;
    if (await syncHiscores(onDemand)) {
      // What waited for them is judged right away, and not with the next look at the files.
      if (isAwaited) {
        await lookAtSnapshots(dir);
        whoIsOnline();
        await resolveActive();
      }
      current.providers.hiscores = hiscoresStatus();
      send('sync-status', state());
    }
    return state();
  }

  // The promise never rejects: whatever a cycle did not foresee is logged and answered with the
  // state as it stands.
  function launch(onDemand) {
    running = cycle(onDemand)
      .catch((error) => {
        console.error('Sync cycle failed:', inLog(error));
        return state();
      })
      .finally(() => {
        running = null;
      });
    return running;
  }

  // Runs after the cycle in flight has ended. Whoever was waiting for that cycle may have started
  // the next one already; then this waits for that one too.
  function runQueued() {
    if (running !== null) return running.then(runQueued);
    queued = null;
    return launch(true);
  }

  // Starts a cycle when none is in flight. Otherwise a tick of the timer joins the one in flight.
  // A caller who asked for a refresh does not: that cycle may have read the settings and the
  // files before the request was made, and a timer cycle does not retry the hiscores. So one more
  // cycle follows it, shared by everyone who asks until it starts, and the caller gets that one.
  function run(onDemand) {
    if (running === null) return launch(onDemand);
    if (!onDemand) return running;
    queued ??= running.then(runQueued);
    return queued;
  }

  function refresh() {
    return run(true);
  }

  // The exporter step between two cycles, in the folder the last cycle found. The windows are
  // not looked for again: who is logged in is worked out from the titles of the last cycle and
  // the snapshots of now. The state is announced only when something came of it. A check that
  // found nothing new is silent, and the next cycle carries the time it looked.
  async function exporterCheck() {
    const { activeId, otherSave, leftOut, ownSaid } = current;
    const tally = { news: 0 };
    await lookAtSnapshots(current.runelite.dir, tally);
    whoIsOnline();
    await resolveActive();
    const isShownAnew = JSON.stringify([current.activeId, current.otherSave, current.leftOut, current.ownSaid])
      !== JSON.stringify([activeId, otherSave, leftOut, ownSaid]);
    if (tally.news > 0 || isShownAnew) send('sync-status', state());
  }

  // Looks at the exporter files at once, for whoever changed something the judge goes by: the player said that a save is the
  // account's own, or where it plays. What lies in the files is then judged anew without waiting for the next check. Hiscores
  // of a table that is no longer the account's go as well, and a cycle asks the other one. Resolves once the files were
  // looked at, and never rejects.
  async function look() {
    try {
      await betweenChecks(exporterCheck);
      if ((await dropOtherTables()) && started) run(false);
    } catch (error) {
      console.error('A look at the files of RuneLite failed:', inLog(error));
    }
  }

  // A tick of the five-second timer. It starts a check only while the sync runs, nothing is under
  // way that reads the files or settles the active account, and the last cycle found a RuneLite
  // window and the exporter folder: without a window nobody is playing, and the files do not
  // change. Resolves when the check has ended and never rejects; null when none was started.
  function check() {
    if (!started || running !== null || checking !== null || deciding > 0) return null;
    if (!windowsSeen || !current.runelite.hasExporter) return null;
    checking = exporterCheck()
      .catch((error) => {
        console.error('Exporter check failed:', inLog(error));
      })
      .finally(() => {
        checking = null;
      });
    return checking;
  }

  // Runs `work`, which settles the active account for select() or addByRsn(), once a check in
  // flight has ended, and keeps the next check from starting until it is done. An account is
  // never made active in the middle of a check: the check may be handing a snapshot of the
  // account on screen to the store, and whoever listens for changes of that account (the watcher
  // of the Slayer task) would not hear of it once another account is the active one.
  async function betweenChecks(work) {
    deciding += 1;
    try {
      if (checking !== null) await checking;
      return await work();
    } finally {
      deciding -= 1;
    }
  }

  function start() {
    if (started) return;
    started = true;
    // While a cycle is in flight a tick joins it, which makes the tick a no-op. The callback
    // returns the cycle so that a test can wait for it; a real timer ignores the value.
    timer = setIntervalImpl(() => run(false), POLL_MS);
    // A timer of its own, so the cycle and the pace of the hiscores stay as they are.
    checkTimer = setIntervalImpl(check, CHECK_MS);
    run(true);
  }

  function stop() {
    if (!started) return;
    started = false;
    clearIntervalImpl(timer);
    clearIntervalImpl(checkTimer);
    timer = null;
    checkTimer = null;
  }

  async function select(id) {
    const known = id === null || (typeof id === 'string' && store.get(id) !== null && !settings.get().hiddenAccountIds.includes(id));
    if (!known) return state();
    return betweenChecks(async () => {
      await saveSettings({ selectedAccountId: id });
      // Decided from what the last cycle detected; nothing is read or fetched here, so the
      // stored snapshot of the chosen account is on screen at once.
      await resolveActive();
      send('sync-status', state());
      // While the timer runs, a cycle follows right away to bring that account up to date.
      if (started) run(true);
      return state();
    });
  }

  async function addByRsn(rsn) {
    const name = typeof rsn === 'string' ? rsn.trim() : '';
    if (name === '' || name.length > RSN_MAX_LENGTH || !RSN_PATTERN.test(name)) {
      return { ok: false, error: 'invalid' };
    }
    if (pace.waitMs() > 0) return { ok: false, error: 'busy' };
    const time = now();
    let partial;
    try {
      // Always the main table, by which every account is known at first.
      partial = await askHiscores(() => fetchHiscores(http, name, time));
    } catch {
      return { ok: false, error: 'network' };
    }
    if (partial === null) return { ok: false, error: 'not-found' };

    // The hiscores were asked alongside whatever else was going on. The account is made, and
    // the active account settled, between two checks.
    return betweenChecks(async () => {
      // The user asked for this account by name: one that was hidden under that name is shown again.
      const saved = settings.get();
      const wanted = normaliseRsn(name);
      await showAgain(saved.hiddenAccountIds.filter((id) => hiddenNamesOf(id, saved).has(wanted)));
      // A name the app already has an account for adds to that account, under its spelling.
      const meant = judge.accountOf(name);
      const known = (meant === null ? null : store.get(meant.id)) ?? store.findByRsn(name);
      const address = addressOf(known ?? { id: `${RSN_ID_PREFIX}${wanted}`, rsn: name });
      // One that was removed can have left what was known of it. By that the judge says whether the answer is of this character.
      await markets.know({ id: address.accountId, rsn: address.rsn });
      const isItsTable = tableOf(address.accountId) === 'main';
      const own = isItsTable ? (await judge.heard({ id: address.accountId, rsn: address.rsn }, partial, 'main')).partial : null;
      const { account } = await applyToStore({ ...(own ?? { sections: {} }), ...address });
      if (isItsTable) {
        lookups.set(account.id, {
          table: 'main', askedAt: time, okAt: own === null ? null : time, error: own === null ? NOT_FOUND : null,
          retryAt: time + HISCORES_MAX_AGE_MS, hiscores: experienceOf(partial),
        });
      }
      // Resolved first, and only then asked whether an account is shown. Until the first cycle of
      // a run has got that far, `current.activeId` is still null although the app is about to show
      // an account, the one it showed last: an account added in that moment would otherwise be
      // made the default and push that one aside.
      await resolveActive();
      // Only while no account is on screen: that is the first account of a machine without RuneLite,
      // which this makes appear. An account added next to one that is shown changes no setting.
      if (current.activeId === null && settings.get().defaultAccountId === null) {
        await saveSettings({ defaultAccountId: account.id });
        await resolveActive();
      }
      send('sync-status', state());
      return { ok: true, id: account.id };
    });
  }

  // Adds `ids` to the hidden accounts, each with the name it goes by now, and takes them out of
  // the accounts the user chose. Settles nothing: the caller resolves the active account. The
  // settings refuse a list past MAX_HIDDEN as a whole and without a word, so such a change is
  // refused here, before anything is saved; and when the list is not what they keep afterwards,
  // this throws as well, so the caller deletes nothing of an account that is not hidden.
  async function conceal(ids) {
    const saved = settings.get();
    const hidden = new Set([...saved.hiddenAccountIds, ...ids]);
    if (hidden.size > MAX_HIDDEN) throw new RangeError(`GearScape keeps at most ${MAX_HIDDEN} hidden accounts`);
    const names = { ...saved.hiddenAccountNames };
    for (const id of ids) {
      const rsn = store.get(id)?.rsn;
      if (typeof rsn === 'string' && rsn !== '' && rsn.length <= MAX_HIDDEN_NAME) names[id] = rsn;
    }
    const patch = { hiddenAccountIds: [...hidden], hiddenAccountNames: names };
    for (const key of CHOSEN_ID_SETTINGS) if (hidden.has(saved[key])) patch[key] = null;
    await saveSettings(patch);
    hiddenChanges += 1;
    const kept = new Set(settings.get().hiddenAccountIds);
    if (!ids.every((id) => kept.has(id))) throw new Error('The settings did not keep the hidden accounts');
  }

  // Takes `ids` out of the hidden accounts, with their names. Settles nothing either.
  async function unhide(ids) {
    const saved = settings.get();
    const hidden = saved.hiddenAccountIds.filter((id) => !ids.includes(id));
    if (hidden.length === saved.hiddenAccountIds.length) return;
    const names = Object.fromEntries(Object.entries(saved.hiddenAccountNames).filter(([id]) => hidden.includes(id)));
    await saveSettings({ hiddenAccountIds: hidden, hiddenAccountNames: names });
    hiddenChanges += 1;
  }

  // What follows a change of the hidden accounts: the account shown is settled again, which
  // announces a switch, and the state goes out. The menu and the views reload on the two events.
  async function settle() {
    await resolveActive();
    send('sync-status', state());
    return state();
  }

  // Hides accounts the store knows: `ids` is one id or a list. Resolves to the new state.
  async function hide(ids) {
    const wanted = idsOf(ids).filter((id) => store.get(id) !== null);
    if (wanted.length === 0) return state();
    return betweenChecks(async () => {
      await conceal(wanted);
      return settle();
    });
  }

  const idsInStore = () => store.list().map(({ id }) => id);

  // Those of `ids` that are the same player as the account `id`, by proof: the number of one known by name alone, and the
  // other way round.
  function twinsOf(id, ids) {
    const isNamed = id.startsWith(RSN_ID_PREFIX);
    return ids.filter((other) => other.startsWith(RSN_ID_PREFIX) !== isNamed
      && judge.mayJoin(isNamed ? other : id, isNamed ? id : other) === true);
  }

  // Takes accounts out of the hidden ones, with the hidden ones that are the same player: one of the
  // two would keep the other out, and the two are one account from here on. One that was removed is made anew at
  // once, under the name it goes by (shownName), so it is listed whatever the next cycle finds: an
  // account added by name, or one whose RuneLite profile and exporter file are gone, has nothing
  // else that would make it again. The player asked for that very account, so another hidden one of
  // its name does not keep it out. One that is known by its name alone is not made beside its own number. Settles nothing.
  async function showAgain(ids) {
    const saved = settings.get();
    const wanted = [...new Set(ids.flatMap((id) => [id, ...twinsOf(id, saved.hiddenAccountIds)]))];
    const names = new Map(wanted.map((id) => [id, shownName(id, saved)]));
    await unhide(wanted);
    for (const id of wanted) {
      if (store.get(id) !== null || (id.startsWith(RSN_ID_PREFIX) && twinsOf(id, [...wanted, ...idsInStore()]).length > 0)) continue;
      const partial = { ...addressOf({ id, rsn: names.get(id) }), sections: {} };
      try {
        await knowMarkets(partial);
        // The player can have hidden it again while the ones before it were made.
        if (settings.get().hiddenAccountIds.includes(id)) continue;
        await storeIt(partial);
      } catch (error) {
        console.error('Could not make an account shown again anew:', inLog(error));
      }
    }
  }

  // Shows hidden accounts again: `ids` is one id or a list. What RuneLite and the exporter hold
  // of them is stored again by the next cycle, which follows at once while the timer runs. Once
  // one is the account shown, its hiscores fill it.
  async function show(ids) {
    const wanted = idsOf(ids).filter((id) => settings.get().hiddenAccountIds.includes(id));
    if (wanted.length === 0) return state();
    return betweenChecks(async () => {
      await showAgain(wanted);
      const answer = await settle();
      if (started) run(true);
      return answer;
    });
  }

  // Deletes the snapshot of `id` and what this run remembers of it, so that, shown again, it
  // starts from nothing: its exporter snapshot (by any of `names`) is applied anew, its hiscores
  // asked anew. A snapshot that cannot be deleted is logged. The files of its purchases, its trades
  // and its days of use are no part of it and stay on purpose: nobody could enter them again.
  async function forgetStored(id, names) {
    try {
      await store.remove(id);
    } catch (error) {
      console.error('Could not delete the snapshot of a removed account:', inLog(error));
    }
    forget(id, names);
  }

  // What this run remembers of an account that is gone from the store, and of the snapshots under `names`.
  function forget(id, names) {
    for (const name of names) {
      snapshotOrder.forget(name);
      judged.delete(name);
      told.delete(name);
    }
    lookups.delete(id);
    listed.delete(id);
    probes.delete(id);
  }

  // "Remove from GearScape": hides the account, then deletes its snapshot. Hidden first, so that
  // nothing read of it from here on is stored again; an account the settings did not keep hidden
  // keeps its snapshot (conceal throws). The account on screen can be removed too: the next rule
  // of the order is then shown. A snapshot that cannot be deleted is logged; the account is
  // hidden all the same.
  async function remove(id) {
    const wanted = typeof id === 'string' ? id : null;
    if (wanted === null || (store.get(wanted) === null && !settings.get().hiddenAccountIds.includes(wanted))) return state();
    return betweenChecks(async () => {
      const names = hiddenNamesOf(wanted, settings.get());
      await conceal([wanted]);
      await forgetStored(wanted, names);
      return settle();
    });
  }

  // The player says that the save RuneLite shows is that of the account, or takes that back. The files are gone through at once,
  // so what waited enters the account with that press, and not with the next look. → whether it could be done (judge.js)
  const withLook = (say) => async (id) => {
    const isTaken = await say(id);
    if (isTaken) await look();
    return isTaken;
  };

  return {
    start, stop, refresh, look, listedOf, select, addByRsn, hide, show, remove, state,
    // Whether what is known of { id, rsn } is of an account the player hid, or can be: one known by the name alone is, where a
    // hidden one goes by that name.
    isHidden: ({ id, rsn }) => isHiddenPartial({ accountId: id, rsn }),
    claim: withLook(judge.claim), unclaim: withLook(judge.unclaim),
  };
}
