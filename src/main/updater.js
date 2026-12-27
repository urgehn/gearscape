// One-click updates. releases.js finds the newest version whose files are all there, electron-updater
// downloads, checks and installs exactly that one, and this module runs the two and tells the window
// how it goes, in 'update-status' events:
//
//   checking          somebody asked for a check (the app's own checks do not say so)
//   up-to-date        there is nothing newer
//   preparing         a newer version is being published: { version }
//   update-available  it is complete, and its download begins: { version }
//   downloading       { percent }
//   downloaded        it can be installed: { version }, and failedBefore: true when it was tried before
//   installing        the app is about to quit: { version }
//   error             { reason, url }: the check, the download or the install went wrong. With `unfit` a
//                     check that reached GitHub, and found a newer version that cannot be installed
//
// An 'update-available' event carries { version, url } when an offer begins, so the banner can lead to
// the releases page. Nothing here throws to its caller.
//
// index.js builds this only in a packaged build, so a development or smoke run never reaches the
// network. The autoUpdater, the finder and the settings store are injected, so a test drives fakes.

import { compareVersions } from '../shared/versionOrder.js';
import { inLog } from './inLog.js';
import { updateProviderFor } from './updateProvider.js';
import { watchRequests } from './updateRequests.js';

const MINUTE = 60 * 1000;
const FIRST_CHECK = 10 * 1000; // after the start, so the first view is not held up
const REGULAR_CHECK = 6 * 60 * MINUTE;
// How long a check may take, and how long a download may go without a byte coming in. electron-updater
// has a time limit of its own for requests, which does not work inside Electron.
const CHECK_LIMIT = 2 * MINUTE;
const STALL_LIMIT = 10 * MINUTE;
// How long after a failure the app tries again by itself. After the last one the regular check has to do.
const CHECK_RETRIES = [2, 5, 10, 20, 30, 60].map((minutes) => minutes * MINUTE);
const DOWNLOAD_RETRIES = [5, 30].map((minutes) => minutes * MINUTE);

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

// autoUpdater, Provider: electron-updater's. releases: createReleases (or a fake). settings: the store
// from settings.js. currentVersion: app.getVersion(). repo: "owner/name". emit(event, payload): sends
// to the window. isThere(file): whether a file is on the disk. → { start, checkNow, install, state }.
export function createUpdater({ autoUpdater, Provider, releases, settings, currentVersion, repo, emit, logger = console, isThere }) {
  const releasesUrl = `https://github.com/${repo}/releases`;
  // What the window was told last.
  let shown = { state: 'idle' };
  // The check under way: { asked, handing }. asked: somebody waits for it. handing: electron-updater has the version.
  let check = null;
  // The version electron-updater has taken on, from 'update-available' until it fails:
  // { version, file, downloaded, quitting, cancel }.
  let offer = null;
  let checkLimit = null;
  let stallLimit = null;
  // The one automatic retry that waits, and how many of them were used up.
  let retry = null;
  let checkRetries = 0;
  let downloadRetries = { version: null, used: 0 };
  let publishing = null; // the version that was being published at the last check

  function say(state, extra = {}) {
    shown = { state, ...extra };
    emit('update-status', shown);
  }

  function clearTimers() {
    clearTimeout(checkLimit);
    clearTimeout(stallLimit);
    clearTimeout(retry);
  }

  function tryAgain(delays, used, onUse) {
    clearTimeout(retry);
    if (used >= delays.length) return;
    retry = setTimeout(() => {
      onUse();
      look({ asked: false });
    }, delays[used]);
  }
  const checkAgain = () => tryAgain(CHECK_RETRIES, checkRetries, () => { checkRetries += 1; });

  // Every way a check can end goes through here first. From then on its late answers count for nothing.
  function endCheck() {
    check = null;
    clearTimers();
  }

  function checkFailed(error) {
    endCheck();
    logger.error('The update check failed:', inLog(error));
    // "Could not reach github.com" alone would not tell a certificate or a proxy from a mistake of our own.
    if (error?.cause) logger.error('What was behind it:', inLog(error.cause));
    say('error', { reason: 'check', url: releasesUrl, ...(error?.unfit === true ? { unfit: true } : {}) });
    checkAgain();
  }

  function upToDate() {
    endCheck();
    checkRetries = 0;
    publishing = null;
    say('up-to-date');
  }

  function isBeingPublished(version) {
    endCheck();
    if (version !== publishing) checkRetries = 0;
    publishing = version;
    say('preparing', { version });
    checkAgain();
  }

  function downloadFailed(error) {
    const { version } = offer;
    offer = null;
    clearTimers();
    logger.error(`The download of ${version} failed:`, inLog(error));
    say('error', { reason: 'download', url: releasesUrl });
    if (downloadRetries.version !== version) downloadRetries = { version, used: 0 };
    tryAgain(DOWNLOAD_RETRIES, downloadRetries.used, () => { downloadRetries.used += 1; });
  }

  // No retry: what kept the installer from starting would do so again.
  function installFailed(error) {
    offer = null;
    logger.error('The update could not be installed:', inLog(error));
    say('error', { reason: 'install', url: releasesUrl });
  }

  function watchForStall() {
    clearTimeout(stallLimit);
    stallLimit = setTimeout(() => {
      const { cancel } = offer;
      const error = new Error(`Nothing came in for ${STALL_LIMIT / MINUTE} minutes`);
      downloadFailed(error);
      // The download has to end before the next one can begin. Cancelled first, so that electron-updater does
      // not go on to the whole installer. The next one gets new connections, as those of this one may be dead.
      cancel();
      requests.end(error);
      Promise.resolve(autoUpdater.netSession?.closeAllConnections()).catch((error) => logger.error('The connections of the download could not be closed:', inLog(error)));
    }, STALL_LIMIT);
  }

  // Every byte that comes in is a sign of life. 'download-progress' is none for some answers.
  const requests = watchRequests(autoUpdater.httpExecutor, () => {
    if (offer !== null && !offer.downloaded) watchForStall();
  });

  // Assigning autoUpdater.channel has a side effect: it turns allowDowngrade on. So the channel is
  // set FIRST, then the safety flags are forced: never downgrade, and prereleases only on the beta
  // channel. electron-updater defaults allowPrerelease to true when the running build is a beta.
  function applyChannel(channel) {
    autoUpdater.channel = channel;
    autoUpdater.allowDowngrade = false;
    autoUpdater.allowPrerelease = channel === 'beta';
  }

  // An event counts only where it belongs. A download that has failed can go on telling its progress for
  // a while, and electron-updater has one 'error' event for whatever goes wrong.
  function listen() {
    autoUpdater.on('update-available', ({ version }) => {
      if (offer !== null) return;
      endCheck();
      checkRetries = 0;
      publishing = null;
      offer = { version, file: null, downloaded: false, quitting: false, cancel: () => {} };
      say('update-available', { version });
      emit('update-available', { version, url: releasesUrl });
      watchForStall();
    });
    autoUpdater.on('update-not-available', () => {
      if (check?.handing) upToDate();
    });
    autoUpdater.on('download-progress', (info) => {
      if (offer === null || offer.downloaded) return;
      const percent = Number(info?.percent);
      say('downloading', { percent: Number.isFinite(percent) ? Math.floor(percent) : 0 });
    });
    autoUpdater.on('update-downloaded', (info) => {
      if (offer === null || offer.downloaded) return;
      clearTimers();
      offer.downloaded = true;
      offer.file = info?.downloadedFile ?? null;
      const failedBefore = settings.get().updateInstalling === offer.version;
      say('downloaded', { version: offer.version, ...(failedBefore ? { failedBefore } : {}) });
    });
    autoUpdater.on('error', (error) => {
      if (check?.handing) checkFailed(error);
      else if (offer?.quitting) installFailed(error);
      else if (offer !== null && !offer.downloaded) downloadFailed(error);
      else logger.error('The updater reported an error:', inLog(error));
    });
  }

  // electron-updater is given a source of updates that knows this one version, so it cannot come to
  // another answer than the finder did.
  async function handOver(mine, channel, info) {
    mine.handing = true;
    applyChannel(channel);
    autoUpdater.setFeedURL({ provider: 'custom', updateProvider: updateProviderFor(Provider, { info, repo }) });
    logger.info(`Update check: ${info.version} is complete and is handed to the updater.`);
    const answer = await autoUpdater.checkForUpdates();
    // What goes wrong from here on is told by the 'error' event.
    answer?.downloadPromise?.catch(() => {});
    if (offer !== null && !offer.downloaded) offer.cancel = () => answer?.cancellationToken?.cancel();
    if (check === mine) throw new Error('electron-updater gave no answer');
  }

  async function run(mine) {
    try {
      for (;;) {
        const channel = channelFor(settings);
        let found = null;
        let failure = null;
        try {
          found = await releases.newest({ current: currentVersion, channel });
        } catch (error) {
          failure = error;
        }
        if (check !== mine) return;
        // The player has chosen the other channel meanwhile, so this is no answer to their question.
        if (channelFor(settings) !== channel) continue;
        if (failure !== null) throw failure;
        if (found.state === 'ready') await handOver(mine, channel, found.info);
        else if (found.state === 'preparing') isBeingPublished(found.version);
        else upToDate();
        return;
      }
    } catch (error) {
      if (check === mine) checkFailed(error);
    }
  }

  // Starts a check, unless one is under way or a version is already on its way. asked: by somebody who
  // now waits for an answer.
  function look({ asked }) {
    if (offer !== null) {
      // With all the page needs to show the offer again: the button in Settings has just put "Checking…"
      // in its place, and it may have been dismissed.
      emit('update-status', { ...shown, version: offer.version, url: releasesUrl });
      return;
    }
    if (check !== null) {
      if (asked && !check.asked) say('checking');
      check.asked ||= asked;
      return;
    }
    clearTimers();
    check = { asked, handing: false };
    if (asked) say('checking');
    checkLimit = setTimeout(() => checkFailed(new Error(`No answer within ${CHECK_LIMIT / MINUTE} minutes`)), CHECK_LIMIT);
    run(check);
  }

  function checkRegularly() {
    look({ asked: false });
    setTimeout(checkRegularly, REGULAR_CHECK);
  }

  // The note of an installation (see install) has done its work once that version, or a newer one, runs.
  async function forgetInstalled() {
    const { updateInstalling } = settings.get();
    if (updateInstalling && compareVersions(currentVersion, updateInstalling) >= 0) await settings.set({ updateInstalling: null });
  }

  // electron-updater writes out where it keeps the installer, which names the user of the computer.
  const theirs = autoUpdater.logger;
  if (theirs) autoUpdater.logger = Object.fromEntries(['info', 'warn', 'error'].map((level) => [level, (text) => theirs[level](inLog(text))]));

  listen();

  function start() {
    try {
      applyChannel(channelFor(settings));
      autoUpdater.autoDownload = true;
      autoUpdater.autoInstallOnAppQuit = true;
    } catch (error) {
      logger.error('The updater could not be set up:', inLog(error));
    }
    forgetInstalled().catch((error) => logger.error('The note of the last update could not be cleared:', inLog(error)));
    setTimeout(checkRegularly, FIRST_CHECK);
  }

  // "Restart to update": installs what was downloaded and starts the new version. quitAndInstall gets
  // both flags: isSilent=true runs the installer with /S, so the update shows no wizard (the build stays
  // oneClick:false for a first install), and isForceRunAfter=true starts the app again afterwards, which
  // electron-updater only does after a silent install. Only a version that is ready can be installed; a
  // stray request or a second click is ignored.
  //
  // electron-updater starts the installer and quits the app without looking whether it runs. So this
  // looks first whether the installer is still there, and notes which version it installs. When an older
  // version still runs at a later start, that installation has failed.
  async function install() {
    if (shown.state !== 'downloaded') {
      logger.error(`Ignoring an install request while the updater is '${shown.state}', not 'downloaded'.`);
      return;
    }
    const { version, file } = offer;
    if (file !== null && !isThere(file)) {
      installFailed(new Error('The downloaded installer is gone'));
      return;
    }
    say('installing', { version });
    try {
      await settings.set({ updateInstalling: version });
    } catch (error) {
      logger.error('The installation of the update could not be noted:', inLog(error));
    }
    offer.quitting = true;
    try {
      autoUpdater.quitAndInstall(true, true);
    } catch (error) {
      installFailed(error);
    }
  }

  return {
    start,
    checkNow: () => look({ asked: true }),
    install,
    state: () => shown.state,
  };
}
