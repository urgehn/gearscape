// Sync orchestrator. Runs the account providers in a fixed order, hands what they report to the
// account store, decides which account the app shows, and tells the rest of the app through `emit`.
//
// One cycle:
//   1 RuneLite directory status       4 RuneLite window titles
//   2 RuneLite config file            5 who is logged in, and the active account
//   3 Account Data Exporter files     6 hiscores for the active account
// Steps 1 to 5 read local files and are cheap, so they run on every cycle. Step 6 is the only
// network access and is rate limited here. Each provider is isolated: its failure is recorded in
// `providers.<name>.error` and the cycle carries on with the next one.

import { stat } from 'node:fs/promises';
import { normaliseRsn } from '../../shared/account.js';
import { resolveActiveAccount } from './activeAccount.js';
import { readExporterSnapshots } from './exporter.js';
import { fetchHiscores, probeMode } from './hiscores.js';
import { readRuneliteConfig } from './runeliteConfig.js';
import { defaultRuneliteDir, findRsProfileFile, runeliteStatus } from './runeliteDir.js';

const POLL_MS = 20_000;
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
// How long the timer waits before it repeats a lookup that failed.
const HISCORES_RETRY_MS = 60_000;
const NOT_FOUND = 'not found on hiscores';

const RSN_MAX_LENGTH = 12;
const RSN_PATTERN = /^[A-Za-z0-9 _-]+$/;
const RSN_ID_PREFIX = 'rsn:';
const ACCOUNT_ID_SETTINGS = ['selectedAccountId', 'defaultAccountId', 'lastActiveAccountId'];

const messageOf = (error) => (error instanceof Error ? error.message : String(error));

// How to name `account` to store.apply so that data fetched for it lands on exactly that account:
// by hash when it has one, because two accounts can carry the same name after a name change. Its
// own spelling of the name goes along, so the name on screen does not change.
function addressOf(account) {
  const address = { rsn: account.rsn };
  if (!account.id.startsWith(RSN_ID_PREFIX)) address.accountHash = account.id;
  return address;
}

export function createSync({
  settings,
  store,
  http,
  homedir,
  now = Date.now,
  detectWindows,
  emit,
  setIntervalImpl = setInterval,
  clearIntervalImpl = clearInterval,
}) {
  // Checked here because inside a cycle these mistakes would be swallowed as provider errors.
  if (typeof homedir !== 'string' || homedir === '') {
    throw new TypeError('createSync: homedir must be the path of the home directory');
  }
  if (typeof detectWindows !== 'function') throw new TypeError('createSync: detectWindows must be a function');
  if (typeof emit !== 'function') throw new TypeError('createSync: emit must be a function');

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
  };
  const state = () => structuredClone(current);

  let running = null; // the cycle in flight
  let queued = null; // one more cycle that follows it, for a refresh asked for while it ran
  let started = false;
  let timer = null;
  let configSeen = null; // { file, mtimeMs, size } of the RuneLite config as last applied
  const snapshotSeen = new Map(); // normalised rsn -> timestamp of the exporter snapshot last applied
  let exporterNames = new Set(); // normalised rsns the exporter folder holds a snapshot for
  let exporterFresh = []; // { id, at }[]: accounts whose snapshot says LOGGED_IN and is younger than ONLINE_MS
  let exporterOnline = []; // those of them that count as logged in now, see whoIsOnline()
  let windowsSeen = false; // the last window detection found at least one RuneLite window
  let windowOnline = []; // ids of accounts named in a RuneLite window title
  const lookups = new Map(); // account id -> { okAt, error, retryAt }: last hiscores lookup of this run
  const probes = new Map(); // account id -> { done, error }: last mode probe of this run

  // A listener that throws (a window that is closing) must not break a cycle.
  function send(event, payload) {
    try {
      emit(event, payload);
    } catch (error) {
      console.error(`Sync event ${event} was not delivered:`, messageOf(error));
    }
  }

  // settings.set() keeps a change in memory even when the file cannot be written, so a failed
  // save costs the next start its memory, not this session its state.
  async function saveSettings(patch) {
    try {
      await settings.set(patch);
    } catch (error) {
      console.error('Could not save settings:', messageOf(error));
    }
  }

  // The store folds an account first known by name only (id `rsn:<name>`) into the account RuneLite
  // identifies by hash, and the old id stops existing. Everything that points at it moves along.
  async function followMerge(from, to) {
    if (current.activeId === from) {
      current.activeId = to;
      send('account-changed', { activeId: to });
    }
    const saved = settings.get();
    const moved = ACCOUNT_ID_SETTINGS.filter((key) => saved[key] === from).map((key) => [key, to]);
    if (moved.length > 0) await saveSettings(Object.fromEntries(moved));
  }

  async function applyToStore(partial) {
    const result = await store.apply(partial);
    if (result.absorbedId) await followMerge(result.absorbedId, result.account.id);
    return result;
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
    const seen = await stat(file).then(
      ({ mtimeMs, size }) => ({ file, mtimeMs, size }),
      () => null,
    );
    const unchanged =
      seen !== null &&
      configSeen !== null &&
      seen.file === configSeen.file &&
      seen.mtimeMs === configSeen.mtimeMs &&
      seen.size === configSeen.size;
    if (!unchanged) {
      const config = await readRuneliteConfig(file);
      let failure = null;
      for (const { partial } of config?.accounts ?? []) {
        // One account that cannot be saved must not keep the others out.
        try {
          await applyToStore(partial);
        } catch (error) {
          failure ??= error;
        }
      }
      if (failure) throw failure;
      // Remembered only now, so a cycle that failed is repeated. `seen` was taken before the
      // read: if the file changed in between, the next cycle sees a newer one and reads again.
      configSeen = config === null ? null : seen;
    }
    current.providers.runelite = { at: now(), error: null };
  }

  async function syncExporter(dir) {
    exporterNames = new Set();
    exporterFresh = [];
    if (!current.runelite.hasExporter) {
      current.providers.exporter.error = null; // the plugin is optional: nothing to report
      return;
    }
    const { snapshots, schemaError } = await readExporterSnapshots(dir);
    let failure = null;
    for (const snapshot of snapshots) {
      const name = normaliseRsn(snapshot.rsn);
      exporterNames.add(name);
      // The plugin rewrites its files every few seconds and the store counts a newer capture time
      // as a change, so a snapshot is applied once per timestamp.
      if (snapshotSeen.get(name) === snapshot.timestamp) continue;
      try {
        await applyToStore(snapshot.partial);
        snapshotSeen.set(name, snapshot.timestamp);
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

  // Fetches skills and kill counts for `account` when its stored activities are missing or 15
  // minutes old. The timer (`onDemand` false) also waits after an attempt that left nothing to
  // store: a minute after a failure, 15 minutes after an answer. A refresh the user asked for
  // does not wait. Resolves to true when the hiscores were asked.
  async function lookUp(account, onDemand) {
    const time = now();
    const last = lookups.get(account.id);
    const stored = account.sections.activities;
    // A capture time in the future (the clock was set back) does not count as fresh.
    const fresh = stored !== undefined && time >= stored.at && time - stored.at < HISCORES_MAX_AGE_MS;
    const waiting = !onDemand && last !== undefined && time < last.retryAt;
    if (fresh || waiting) return false;

    const result = { okAt: last?.okAt ?? null, error: null, retryAt: time + HISCORES_RETRY_MS };
    try {
      const partial = await fetchHiscores(http, account.rsn, time);
      result.retryAt = time + HISCORES_MAX_AGE_MS; // the hiscores answered
      if (partial === null) {
        result.error = NOT_FOUND;
      } else {
        await applyToStore({ ...partial, ...addressOf(account) });
        result.okAt = time;
      }
    } catch (error) {
      result.error = messageOf(error);
    }
    lookups.set(account.id, result);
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

    const result = { done: false, error: null };
    probes.set(id, result);
    try {
      const mode = await probeMode(http, rsn);
      result.done = true; // answered: not asked again in this run, whatever the store makes of it
      await applyToStore({ ...addressOf(account), mode, modeSource: 'hiscores', sections: {} });
    } catch (error) {
      result.error = messageOf(error);
    }
    return true;
  }

  // Hiscores for the active account only. Resolves to true when the hiscores were asked.
  async function syncHiscores(onDemand) {
    const account = store.get(current.activeId);
    if (!account || account.rsn === '') return false;
    const lookedUp = await lookUp(account, onDemand);
    const probed = await probe(account, onDemand);
    return lookedUp || probed;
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
    const dir = settings.get().runeliteDir || defaultRuneliteDir(homedir);
    current.runelite = await runeliteStatus(dir);
    await guarded('runelite', () => syncConfig(dir));
    await guarded('exporter', () => syncExporter(dir));
    await syncWindows();
    whoIsOnline();
    await resolveActive();
    // The local results go out before the network is asked, which can take many seconds.
    send('sync-status', state());
    if (await syncHiscores(onDemand)) {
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
        console.error('Sync cycle failed:', messageOf(error));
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

  function start() {
    if (started) return;
    started = true;
    // While a cycle is in flight a tick joins it, which makes the tick a no-op. The callback
    // returns the cycle so that a test can wait for it; a real timer ignores the value.
    timer = setIntervalImpl(() => run(false), POLL_MS);
    run(true);
  }

  function stop() {
    if (!started) return;
    started = false;
    clearIntervalImpl(timer);
    timer = null;
  }

  async function select(id) {
    const known = id === null || (typeof id === 'string' && store.get(id) !== null);
    if (known) {
      await saveSettings({ selectedAccountId: id });
      // Decided from what the last cycle detected; nothing is read or fetched here, so the
      // stored snapshot of the chosen account is on screen at once.
      await resolveActive();
      send('sync-status', state());
      // While the timer runs, a cycle follows right away to bring that account up to date.
      if (started) run(true);
    }
    return state();
  }

  async function addByRsn(rsn) {
    const name = typeof rsn === 'string' ? rsn.trim() : '';
    if (name === '' || name.length > RSN_MAX_LENGTH || !RSN_PATTERN.test(name)) {
      return { ok: false, error: 'invalid' };
    }
    const time = now();
    let partial;
    try {
      partial = await fetchHiscores(http, name, time);
    } catch {
      return { ok: false, error: 'network' };
    }
    if (partial === null) return { ok: false, error: 'not-found' };

    // A name the app already has an account for adds to that account, under its spelling.
    const known = store.findByRsn(name);
    const { account } = await applyToStore(known ? { ...partial, ...addressOf(known) } : partial);
    lookups.set(account.id, { okAt: time, error: null, retryAt: time + HISCORES_MAX_AGE_MS });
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
  }

  return { start, stop, refresh, select, addByRsn, state };
}
