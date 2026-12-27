// Sync orchestrator. Runs the account providers in a fixed order, hands what they report to the
// account store, decides which account the app shows, and tells the rest of the app through `emit`.
//
// One cycle:
//   1 RuneLite directory status       4 RuneLite window titles
//   2 RuneLite config file            5 who is logged in, and the active account
//   3 Account Data Exporter files     6 hiscores for the active account, and once for others that are played
// Steps 1 to 5 read local files and are cheap, so they run on every cycle. Step 6 is the only
// network access and is rate limited here. Each provider is isolated: its failure is recorded in
// `providers.<name>.error` and the cycle carries on with the next one.
//
// Between two cycles the exporter files are looked at every five seconds, while a RuneLite window
// is open: step 3 alone, then who is logged in and the active account. That is what shows a new
// Slayer task while the player still stands at the Slayer master.
//
// An account the user removed from GearScape is hidden (settings.hiddenAccountIds): nothing that
// RuneLite, the exporter or the hiscores report of it is stored, it is never made the active
// account and never counted as online. RuneLite and the exporter go on naming every account that
// was ever logged in, so a removed snapshot alone would be back within one cycle. A hidden account
// renamed in the game is known by its new name as soon as RuneLite's config names its hash with
// it, so the exporter's snapshot under that name stays out as well (hiddenRenames).

import { stat } from 'node:fs/promises';
import { normaliseRsn } from '../../shared/account.js';
import { inLog } from '../inLog.js';
import { resolveActiveAccount } from './activeAccount.js';
import { readExporterSnapshots } from './exporter.js';
import { experienceOf, fetchHiscores, probeMode } from './hiscores.js';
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

// onSnapshot(account, snapshot, { hiscores }): told of every snapshot of a logged-in account, once, after the store took it and
// after the hiscores were asked for the account in this run. They are for the one on screen and for those that are played;
// the newest snapshot of any other waits until it is one of them. snapshot: as parseExporterSnapshot() gives it (exporter.js).
// hiscores: { xp, skills, at }, the experience they last gave for the account in all and in each ranked skill, and when that
// answer came. The account has had at least that much since. null where they gave none.
export function createSync({
  settings,
  store,
  http,
  homedir,
  now = Date.now,
  detectWindows,
  emit,
  onSnapshot = () => {},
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
  let configSeen = null; // { file, mtimeMs, size, hiddenChanges } of the RuneLite config as last applied
  let hiddenChanges = 0; // how often the hidden accounts changed in this run
  const exporterFiles = new Map(); // what readExporterSnapshots() remembers of the files it has read
  const snapshotOrder = createSnapshotOrder(); // of the exporter snapshots that were applied, by normalised rsn
  let exporterNames = new Set(); // normalised rsns the exporter folder holds a snapshot for
  let exporterFresh = []; // { id, at }[]: accounts whose snapshot says LOGGED_IN and is younger than ONLINE_MS
  let exporterOnline = []; // those of them that count as logged in now, see whoIsOnline()
  let windowsSeen = false; // the last window detection found at least one RuneLite window
  let windowOnline = []; // ids of accounts named in a RuneLite window title
  const lookups = new Map(); // account id -> { askedAt, okAt, error, retryAt, hiscores }: last hiscores lookup of this run
  const probes = new Map(); // account id -> { done, error }: last mode probe of this run
  const pace = createPace({ now }); // for how long the hiscores are to be left alone, whoever wants to ask them
  let refusal = null; // what they last said no with, for an account that has to wait because of it
  const untold = new Map(); // account id -> its newest snapshot, taken by the store and not told to onSnapshot yet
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
  async function follow(account, snapshot, hiscores) {
    try {
      await onSnapshot(account, snapshot, { hiscores });
    } catch (error) {
      console.error('A snapshot was not followed:', inLog(error));
    }
  }

  function keepUntold(id, snapshot) {
    if (snapshot.timestamp >= (untold.get(id)?.timestamp ?? 0)) untold.set(id, snapshot);
  }

  // Tells of the snapshots taken since the last time, of each account the hiscores were asked for in this run. The others
  // wait: the first save that is seen would be taken for the account's own, and it may be a League's.
  function tellSnapshots() {
    for (const [id, snapshot] of untold) {
      if (!lookups.has(id)) continue;
      untold.delete(id);
      follow(store.get(id), snapshot, lookups.get(id).hiscores);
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
    if (untold.has(from)) keepUntold(to, untold.get(from));
    untold.delete(from);
    if (current.activeId === from) {
      current.activeId = to;
      send('account-changed', { activeId: to });
    }
    const saved = settings.get();
    const moved = ACCOUNT_ID_SETTINGS.filter((key) => saved[key] === from).map((key) => [key, to]);
    if (moved.length > 0) await saveSettings(Object.fromEntries(moved));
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

  // Whether `partial` is data of a hidden account, by the rules the store goes by to find its
  // account. An id or a hash names one account for certain, and an account first known by name only
  // is folded into the numbered account of that name. A name alone goes to the stored account of
  // that name; where none is stored, to the hidden account that went by it, whose snapshot is gone.
  // The same holds for an account named by `rsn:` and its name that is not stored.
  function isHiddenPartial(partial) {
    const hidden = hiddenAccounts();
    if (hidden.ids.size === 0) return false;
    const name = normaliseRsn(partial?.rsn);
    const id = typeof partial?.accountId === 'string' ? partial.accountId : '';
    if (id.startsWith(RSN_ID_PREFIX)) return hidden.ids.has(id) || (store.get(id) === null && hidden.names.has(name));
    if (id !== '') return hidden.ids.has(id) || (name !== '' && hidden.ids.has(`${RSN_ID_PREFIX}${name}`));
    const hash = typeof partial?.accountHash === 'string' ? partial.accountHash.trim() : '';
    if (hash !== '') return hidden.ids.has(hash) || (name !== '' && hidden.ids.has(`${RSN_ID_PREFIX}${name}`));
    const stored = name === '' ? null : store.findByRsn(name);
    return stored === null ? hidden.names.has(name) : hidden.ids.has(stored.id);
  }

  // Resolves to what the store answers, or to null for data of a hidden account, which is not
  // stored: asked for before the account was hidden (the hiscores) or read since (RuneLite, the exporter).
  async function applyToStore(partial) {
    if (isHiddenPartial(partial)) return null;
    const result = await store.apply(partial);
    if (result.absorbedId) await followMerge(result.absorbedId, result.account.id);
    return result;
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

  // An account first known by name only (an `rsn:` id) under the name a hidden account goes by now
  // is that hidden account, by the rule the store folds such accounts by. It was made from the
  // exporter's snapshot under the new name: the plugin writes within seconds of a login, RuneLite
  // saves its config only every few minutes. So it goes, with a choice that names it, and the
  // hidden account gets that snapshot anew once it is shown again.
  async function dropRenamed() {
    for (const name of new Set([...hiddenRenames.values()].map(normaliseRsn))) {
      const id = `${RSN_ID_PREFIX}${name}`;
      const saved = settings.get();
      if (store.get(id) === null || saved.hiddenAccountIds.includes(id)) continue;
      const chosen = CHOSEN_ID_SETTINGS.filter((key) => saved[key] === id).map((key) => [key, null]);
      if (chosen.length > 0) await saveSettings(Object.fromEntries(chosen));
      await forgetStored(id, [name]);
    }
  }

  async function syncConfig(dir) {
    const file = await findRsProfileFile(dir);
    if (file === null) {
      // No RuneLite or no profile yet. `runelite` in the state says so; it is not an error.
      configSeen = null;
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
    if (!unchanged) {
      const config = await readRuneliteConfig(file);
      const accounts = config?.accounts ?? [];
      // Taken before anything is applied, so a name-only partial of this read is checked against it too.
      if (config !== null) hiddenRenames = renamesOf(accounts);
      let failure = null;
      for (const { partial } of accounts) {
        // One account that cannot be saved must not keep the others out.
        try {
          await applyToStore(partial);
        } catch (error) {
          failure ??= error;
        }
      }
      if (config !== null) await dropRenamed();
      if (failure) throw failure;
      // Remembered only now, so a cycle that failed is repeated. `seen` was taken before the
      // read: if the file changed in between, the next cycle sees a newer one and reads again.
      configSeen = config === null ? null : seen;
    }
    current.providers.runelite = { at: now(), error: null };
  }

  // tally.applied counts the snapshots handed to the store, also when the step ends in a failure.
  async function syncExporter(dir, tally = { applied: 0 }) {
    exporterNames = new Set();
    exporterFresh = [];
    if (!current.runelite.hasExporter) {
      current.providers.exporter.error = null; // the plugin is optional: nothing to report
      return;
    }
    // A file is read only when it changed since it was last read, by a cycle or by a check.
    const { snapshots, schemaError } = await readExporterSnapshots(dir, { cache: exporterFiles });
    let failure = null;
    for (const snapshot of snapshots) {
      const name = normaliseRsn(snapshot.rsn);
      exporterNames.add(name);
      // The plugin rewrites its files every few seconds and the store counts a newer capture time
      // as a change, so a snapshot is applied once per timestamp, and an older file is no news.
      if (!snapshotOrder.isNext(name, snapshot.timestamp)) continue;
      try {
        // One of a hidden account is not counted as seen, so it is applied once the account is shown again.
        const taken = await applyToStore(snapshot.partial);
        if (taken === null) continue;
        snapshotOrder.took(name, snapshot.timestamp);
        tally.applied += 1;
        if (snapshot.loggedIn) keepUntold(taken.account.id, snapshot);
      } catch (error) {
        failure ??= error;
      }
    }
    const time = now();
    for (const snapshot of snapshots) {
      if (!snapshot.loggedIn || time - snapshot.timestamp >= ONLINE_MS) continue;
      const account = store.findByRsn(snapshot.rsn);
      if (account) exporterFresh.push({ id: account.id, at: snapshot.timestamp });
    }
    if (failure) throw failure;
    // A file of an unsupported schema is reported while the files that can be read are still used.
    current.providers.exporter = { at: time, error: schemaError };
  }

  async function syncWindows() {
    // "Cannot tell" (not Windows, PowerShell failed) is treated as "no RuneLite window".
    windowsSeen = false;
    windowOnline = [];
    try {
      const { running, rsns } = await detectWindows();
      windowsSeen = running === true;
      // Any window titled "RuneLite - <text>" is reported; only names of known accounts count.
      windowOnline = rsns.map((rsn) => store.findByRsn(rsn)?.id).filter((id) => id !== undefined);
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

  // Runs synchronously up to the event, so a select() that arrives in the middle of a cycle and
  // the cycle itself each compare against the latest answer and announce a switch exactly once.
  async function resolveActive() {
    const saved = settings.get();
    const resolved = resolveActiveAccount({
      selectedId: saved.selectedAccountId,
      exporterOnline,
      windowOnline,
      currentId: current.activeId,
      lastActiveId: saved.lastActiveAccountId,
      defaultId: saved.defaultAccountId,
      knownIds: new Set(store.list().map((account) => account.id)),
      hiddenIds: new Set(saved.hiddenAccountIds),
    });
    const changed = resolved.id !== current.activeId;
    current.activeId = resolved.id;
    current.mode = resolved.mode;
    current.reason = resolved.reason;
    current.online = resolved.online;
    current.providers.hiscores = hiscoresStatus();
    if (!changed) return;
    send('account-changed', { activeId: resolved.id });
    await saveSettings({ lastActiveAccountId: resolved.id });
  }

  // What the hiscores say of the experience in an answer that came right now, or null.
  function heardIn(partial) {
    const experience = partial === null ? null : experienceOf(partial);
    return experience === null ? null : { ...experience, at: now() };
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
  // minutes old, or when a snapshot waits for the first answer of this run (tellSnapshots()). The
  // timer (`onDemand` false) also waits after an attempt that left nothing to store: a minute after
  // a failure, 15 minutes after an answer. A refresh the user asked for does not wait, unless the
  // hiscores said no: then nobody asks before their time, and the account counts as asked, so that
  // nothing waits for an answer that is not coming. Resolves to true when the hiscores were asked,
  // or count as asked from now on.
  async function lookUp(account, onDemand) {
    const time = now();
    const last = lookups.get(account.id);
    const stored = account.sections.activities;
    // A time in the future (the clock was set back) does not count as fresh, nor as one to wait after.
    const fresh = stored !== undefined && time >= stored.at && time - stored.at < HISCORES_MAX_AGE_MS;
    const waiting = !onDemand && last !== undefined && time >= last.askedAt && time < last.retryAt;
    if ((fresh && !untold.has(account.id)) || waiting) return false;

    const result = { askedAt: time, okAt: last?.okAt ?? null, error: null, retryAt: time + HISCORES_RETRY_MS, hiscores: last?.hiscores ?? null };
    const leftAlone = pace.waitMs();
    if (leftAlone > 0) {
      lookups.set(account.id, { ...result, error: refusal, retryAt: time + leftAlone });
      return true;
    }
    try {
      const partial = await askHiscores(() => fetchHiscores(http, account.rsn, time));
      result.hiscores = heardIn(partial) ?? result.hiscores;
      result.retryAt = time + HISCORES_MAX_AGE_MS; // the hiscores answered
      if (partial === null) {
        result.error = NOT_FOUND;
      } else if ((await applyToStore({ ...partial, ...addressOf(account) })) !== null) {
        result.okAt = time;
      }
    } catch (error) {
      result.error = messageOf(error);
    }
    // An account hidden or removed while the hiscores were asked keeps no lookup: shown again, it
    // is asked at once, and nothing says it holds hiscores that were never stored.
    if (store.get(account.id) !== null && !settings.get().hiddenAccountIds.includes(account.id)) lookups.set(account.id, result);
    return true;
  }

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
  // this run: its snapshots wait for that (tellSnapshots()). Whether a window names it, so that it counts as logged in, does
  // not matter: a title can lack the name. Resolves to true when the hiscores were asked.
  async function syncHiscores(onDemand) {
    const { activeId } = current;
    const hasAnswered = (id) => lookups.has(id) && [null, NOT_FOUND].includes(lookups.get(id).error);
    const hidden = settings.get().hiddenAccountIds;
    const others = exporterFresh.map(({ id }) => id).filter((id) => id !== activeId && !hidden.includes(id) && !hasAnswered(id));
    let asked = false;
    const account = store.get(activeId);
    if (account && account.rsn !== '') {
      asked = await lookUp(account, onDemand);
      if (await probe(account, onDemand)) asked = true;
    }
    for (const id of others) {
      const other = store.get(id);
      if (other !== null && (await lookUp(other, false))) asked = true;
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
    await guarded('exporter', () => syncExporter(dir));
    await syncWindows();
    whoIsOnline();
    await resolveActive();
    tellSnapshots();
    current.cycles += 1;
    // The local results go out before the network is asked, which can take many seconds.
    send('sync-status', state());
    if (await syncHiscores(onDemand)) {
      tellSnapshots();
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
    const shown = current.activeId;
    const tally = { applied: 0 };
    await guarded('exporter', () => syncExporter(current.runelite.dir, tally));
    whoIsOnline();
    await resolveActive();
    tellSnapshots();
    if (tally.applied > 0 || current.activeId !== shown) send('sync-status', state());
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
      partial = await askHiscores(() => fetchHiscores(http, name, time));
    } catch {
      return { ok: false, error: 'network' };
    }
    if (partial === null) return { ok: false, error: 'not-found' };
    const hiscores = heardIn(partial);

    // The hiscores were asked alongside whatever else was going on. The account is made, and
    // the active account settled, between two checks.
    return betweenChecks(async () => {
      // The user asked for this account by name: one that was hidden under that name is shown again.
      const saved = settings.get();
      const wanted = normaliseRsn(name);
      await unhide(saved.hiddenAccountIds.filter((id) => hiddenNamesOf(id, saved).has(wanted)));
      // A name the app already has an account for adds to that account, under its spelling.
      const known = store.findByRsn(name);
      const { account } = await applyToStore(known ? { ...partial, ...addressOf(known) } : partial);
      lookups.set(account.id, { askedAt: time, okAt: time, error: null, retryAt: time + HISCORES_MAX_AGE_MS, hiscores });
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
    if (ids.length === 0) return;
    const saved = settings.get();
    const hidden = saved.hiddenAccountIds.filter((id) => !ids.includes(id));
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

  // Shows hidden accounts again: `ids` is one id or a list. What RuneLite and the exporter hold
  // of them is stored again by the next cycle, which follows at once while the timer runs. One
  // that was removed is made anew at once, under the name it goes by (shownName), so it is listed
  // whatever the next cycle finds: an account added by name, or one whose RuneLite profile and
  // exporter file are gone, has nothing else that would make it again. Once it is the account
  // shown, its hiscores fill it.
  async function show(ids) {
    const wanted = idsOf(ids).filter((id) => settings.get().hiddenAccountIds.includes(id));
    if (wanted.length === 0) return state();
    return betweenChecks(async () => {
      const saved = settings.get();
      const names = new Map(wanted.map((id) => [id, shownName(id, saved)]));
      await unhide(wanted);
      for (const id of wanted) {
        if (store.get(id) !== null) continue;
        const rsn = names.get(id);
        const partial = id.startsWith(RSN_ID_PREFIX) ? { rsn, sections: {} } : { accountHash: id, ...(rsn === '' ? {} : { rsn }), sections: {} };
        try {
          await applyToStore(partial);
        } catch (error) {
          console.error('Could not make an account shown again anew:', inLog(error));
        }
      }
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
    for (const name of names) snapshotOrder.forget(name);
    lookups.delete(id);
    untold.delete(id);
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

  return { start, stop, refresh, select, addByRsn, hide, show, remove, state };
}
