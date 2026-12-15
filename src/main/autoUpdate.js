// One-click updates. The GitHub-release check (update.js) is the notifier — it tells the window a
// newer release is out. This is the engine that, on the player's "Update now", downloads that
// release and relaunches into it, using Electron's Squirrel autoUpdater fed by the free official
// update.electronjs.org service. Every failure is quiet and surfaces as an 'update-status' of
// 'error', so the banner can fall back to the download-page link; the engine never throws to its
// caller and never installs anything the player did not ask for.
//
// index.js builds this only in a packaged build, with the real autoUpdater; a development or smoke
// run never constructs it, so it never reaches the network. The autoUpdater is injected, so a test
// drives a fake.

// The update.electronjs.org feed for a repo: it serves the Squirrel files of the repo's releases.
export function feedUrlFor(repo, platform, arch, version) {
  return `https://update.electronjs.org/${repo}/${platform}-${arch}/${version}`;
}

// autoUpdater: Electron's module (or a fake). currentVersion: app.getVersion(). repo: "owner/name".
// platform/arch: process.platform / process.arch. emit(event, payload): sends to the window;
// 'update-status' carries { state: 'downloading' | 'ready' | 'none' | 'error', version? }.
// watchdogMs: how long after a requested check to wait before giving up and reporting 'error', so a
// silent stall (the feed never answers, no event ever fires) still falls back to the download link
// instead of leaving the banner stuck on "updating" forever. setTimeoutImpl/clearTimeoutImpl are
// injectable for tests.
// → { arm, install }.
export function createAutoUpdate({
  autoUpdater,
  currentVersion,
  repo,
  platform,
  arch,
  emit,
  logger = console,
  watchdogMs = 2 * 60 * 1000,
  setTimeoutImpl = setTimeout,
  clearTimeoutImpl = clearTimeout,
}) {
  const feedUrl = feedUrlFor(repo, platform, arch, currentVersion);
  let armed = false;
  let downloaded = false;
  let installRequested = false;
  let watchdog = null;

  const status = (state, extra) => emit('update-status', { state, ...extra });

  const clearWatchdog = () => {
    if (watchdog !== null) {
      clearTimeoutImpl(watchdog);
      watchdog = null;
    }
  };

  const tryInstall = () => {
    try {
      autoUpdater.quitAndInstall();
    } catch (error) {
      logger.error('The update could not be installed:', error);
      status('error');
    }
  };

  function arm() {
    if (armed) return;
    armed = true;
    try {
      autoUpdater.setFeedURL({ url: feedUrl });
    } catch (error) {
      logger.error('The update feed could not be set:', error);
      status('error');
      return;
    }

    autoUpdater.on('error', (error) => {
      clearWatchdog();
      logger.error('The updater reported an error:', error);
      status('error');
    });
    // A check found nothing. After a request that is a failure the player should see (so the banner
    // falls back); without one it is just the quiet all-clear.
    autoUpdater.on('update-not-available', () => {
      clearWatchdog();
      status(installRequested ? 'error' : 'none');
    });
    // Squirrel downloads an available update by itself, then fires this. Install only what the
    // player asked for; otherwise report that it is ready.
    autoUpdater.on('update-downloaded', (_event, _notes, name) => {
      clearWatchdog();
      downloaded = true;
      if (installRequested) tryInstall();
      else status('ready', { version: String(name ?? '').replace(/^v/, '') || undefined });
    });
  }

  // "Update now". Downloads the newer release (if not already) and relaunches into it.
  function install() {
    installRequested = true;
    if (downloaded) {
      tryInstall();
      return;
    }
    status('downloading');
    try {
      autoUpdater.checkForUpdates();
    } catch (error) {
      logger.error('The update check could not be started:', error);
      status('error');
      return;
    }
    // Fall back if the check neither succeeds nor errors within the window. Any resolving event
    // (error, update-not-available, update-downloaded) clears this first.
    clearWatchdog();
    watchdog = setTimeoutImpl(() => {
      watchdog = null;
      logger.error('The update timed out with no response from the feed.');
      status('error');
    }, watchdogMs);
  }

  return { arm, install };
}
