// One-click updates, as an 8-state machine around electron-updater's autoUpdater. The states are
// 'idle' (before anything runs), 'checking', 'update-available', 'downloading', 'downloaded',
// 'up-to-date', 'error' and 'installing'. Each is sent to the window as an 'update-status' event,
// and an 'update-available' event carries { version, url } when a newer build is found, so the
// banner can offer the releases page. Every failure is quiet: a throwing or silent check lands in
// 'error' with the releases page as the fallback link, and the engine never throws to its caller.
//
// index.js builds this only in a packaged build, with the real autoUpdater; a development or smoke
// run never constructs it, so it never reaches the network. The autoUpdater and the settings store
// are injected, so a test drives fakes.

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

// Which setting value selects the beta channel; anything else (including an absent value) is the
// stable 'latest' channel.
function channelFor(settings) {
  let value;
  try {
    value = settings.get()?.updateChannel;
  } catch {
    value = undefined;
  }
  return value === 'beta' ? 'beta' : 'latest';
}

// autoUpdater: electron-updater's module (or a fake). settings: the store from settings.js
// (settings.get().updateChannel picks the channel). currentVersion: app.getVersion(). repo:
// "owner/name", for the releases-page fallback. emit(event, payload): sends to the window.
// autoDownload: whether electron-updater downloads an available update by itself. watchdogMs: how
// long after a requested check to wait before giving up and reporting 'error', so a silent stall
// (the feed never answers, no event ever fires) still falls back to the releases link instead of
// leaving the banner stuck. firstDelayMs/everyMs: when the first and the repeating background checks
// run. The timer functions are injectable for tests. → { start, checkNow, install, state }.
export function createUpdater({
  autoUpdater,
  settings,
  currentVersion,
  repo,
  emit,
  logger = console,
  autoDownload = true,
  watchdogMs = 2 * 60 * 1000,
  firstDelayMs = 10_000,
  everyMs = SIX_HOURS_MS,
  setTimeoutImpl = setTimeout,
  clearTimeoutImpl = clearTimeout,
}) {
  const releasesUrl = `https://github.com/${repo}/releases`;
  let currentState = 'idle';
  // The newest version electron-updater has named this cycle, retained so a guarded checkNow() can
  // re-announce the download offer in full (see checkNow) rather than a bare state.
  let latestVersion = null;
  let wired = false;
  let watchdog = null;
  let firstTimer = null;
  let periodicTimer = null;

  const status = (state, extra = {}) => {
    currentState = state;
    emit('update-status', { state, ...extra });
  };

  const clearWatchdog = () => {
    if (watchdog !== null) {
      clearTimeoutImpl(watchdog);
      watchdog = null;
    }
  };

  // Assigning autoUpdater.channel has a side effect: it turns allowDowngrade on. So the channel is
  // set FIRST, then the safety flags are forced: never downgrade, and offer prereleases only on the
  // beta channel. allowPrerelease must be set every time, not left at its default — electron-updater
  // defaults it to true when the running build itself carries a prerelease tag (our first beta
  // build is 2.4.2-beta.1), which would otherwise offer prereleases to a stable player.
  function applyChannel() {
    const channel = channelFor(settings);
    autoUpdater.channel = channel;
    autoUpdater.allowDowngrade = false;
    autoUpdater.allowPrerelease = channel === 'beta';
  }

  function wireEvents() {
    if (wired) return;
    wired = true;

    autoUpdater.on('checking-for-update', () => {
      status('checking');
    });
    autoUpdater.on('update-available', (info) => {
      clearWatchdog();
      const version = info?.version;
      if (version) latestVersion = version;
      status('update-available', version ? { version } : {});
      emit('update-available', { version, url: releasesUrl });
    });
    autoUpdater.on('update-not-available', () => {
      clearWatchdog();
      status('up-to-date');
    });
    autoUpdater.on('download-progress', (info) => {
      clearWatchdog();
      const raw = Number(info?.percent);
      const percent = Number.isFinite(raw) ? Math.floor(raw) : 0;
      status('downloading', { percent });
    });
    autoUpdater.on('update-downloaded', (info) => {
      clearWatchdog();
      const version = info?.version;
      if (version) latestVersion = version;
      status('downloaded', version ? { version } : {});
    });
    autoUpdater.on('error', (error) => {
      clearWatchdog();
      logger.error('The updater reported an error:', error);
      status('error', { url: releasesUrl });
    });
  }

  function armWatchdog() {
    clearWatchdog();
    watchdog = setTimeoutImpl(() => {
      watchdog = null;
      logger.error('The update check timed out with no response from the feed.');
      status('error', { url: releasesUrl });
    }, watchdogMs);
  }

  // Applies the current channel (so an in-session channel change takes effect), announces the check
  // and asks electron-updater to look. A throwing call (offline) lands in 'error' at once; otherwise
  // the watchdog guards against a silent stall. Never throws to its caller.
  //
  // A check already in flight or finished starts no new one: once we are 'downloading', 'downloaded'
  // or 'installing' there is nothing new to learn from the feed, and re-running the check would
  // clobber the "Restart to update" prompt with a fresh 'checking'. But the manual Settings "Check
  // for updates" button optimistically shows 'checking' in the UI the instant it is pressed, so a
  // silent return here would leave that banner stuck on "Checking…" forever. Instead, re-announce the
  // real state (with the known version, so the 'downloaded' offer is rebuilt in full) and return
  // without touching the network. This guards both the 6-hourly timer and the manual button.
  function checkNow() {
    if (currentState === 'downloading' || currentState === 'downloaded' || currentState === 'installing') {
      status(currentState, latestVersion ? { version: latestVersion, url: releasesUrl } : {});
      return;
    }
    wireEvents();
    applyChannel();
    status('checking');
    try {
      autoUpdater.checkForUpdates();
    } catch (error) {
      logger.error('The update check could not be started:', error);
      status('error', { url: releasesUrl });
      return;
    }
    armWatchdog();
  }

  function schedulePeriodic() {
    periodicTimer = setTimeoutImpl(() => {
      periodicTimer = null;
      checkNow();
      schedulePeriodic();
    }, everyMs);
  }

  // Configures electron-updater, wires its events and schedules a first check shortly after start
  // (so the first view is not held up) and a repeating one every few hours. Never throws: an early
  // failure is logged and surfaced as 'error', and the deferred checks are guarded by checkNow.
  function start() {
    try {
      applyChannel();
      autoUpdater.autoDownload = autoDownload;
      autoUpdater.autoInstallOnAppQuit = true;
      wireEvents();
      firstTimer = setTimeoutImpl(() => {
        firstTimer = null;
        checkNow();
        schedulePeriodic();
      }, firstDelayMs);
    } catch (error) {
      logger.error('The updater could not start:', error);
      status('error', { url: releasesUrl });
    }
  }

  // "Restart to update": install the downloaded build and relaunch into it. quitAndInstall is called
  // with BOTH flags true. isSilent=true runs the NSIS installer with /S, so the update installs
  // WITHOUT showing the assisted-installer wizard — the build stays oneClick:false for an ordinary
  // first install, and /S silences only this update run. isForceRunAfter=true relaunches the app once
  // the install finishes; electron-updater only honours isForceRunAfter when isSilent is true, so
  // both must be set. Only a 'downloaded' update can be installed, so a request in any other state —
  // a stray IPC call, or a second click once we are already 'installing' — is ignored and leaves the
  // state as it is, rather than announcing 'installing' and asking electron-updater to quit with
  // nothing staged. A synchronous throw is caught here and surfaced as 'error' with the releases
  // link; an install that fails asynchronously arrives on the wired 'error' event and lands in the
  // same 'error' state, so a failed update is never reported as success.
  function install() {
    if (currentState !== 'downloaded') {
      logger.error(`Ignoring an install request while the updater is '${currentState}', not 'downloaded'.`);
      return;
    }
    status('installing');
    try {
      autoUpdater.quitAndInstall(true, true);
    } catch (error) {
      logger.error('The update could not be installed:', error);
      status('error', { url: releasesUrl });
    }
  }

  return {
    start,
    checkNow,
    install,
    state: () => currentState,
  };
}
