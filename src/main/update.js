// Offers a newer release, the way RuneMonitor does: it asks GitHub for the latest release of the
// repository, and when that is newer than the build running it tells the window, which shows a
// banner with a link to the release page. It never downloads or installs anything — the player
// chooses. A failed check is quiet: the app works the same offline or when GitHub is unreachable.
//
// This runs only in a packaged build (index.js gates it), so a development or smoke run never
// reaches the network for it.

// A release tag or version, as "vX.Y.Z" or "X.Y.Z", to [major, minor, patch]; null for anything
// else. Only these three numbers are compared: a pre-release suffix is not expected and is ignored.
const TAG = /^v?(\d+)\.(\d+)\.(\d+)$/;
function parseVersion(version) {
  const match = TAG.exec(typeof version === 'string' ? version.trim() : '');
  return match === null ? null : [Number(match[1]), Number(match[2]), Number(match[3])];
}

// Whether `candidate` is a strictly newer version than `current` (both "X.Y.Z" or "vX.Y.Z").
// False when either cannot be read, so a tag the check does not understand never offers an update.
export function isNewer(current, candidate) {
  const a = parseVersion(current);
  const b = parseVersion(candidate);
  if (a === null || b === null) return false;
  for (let i = 0; i < 3; i += 1) {
    if (b[i] > a[i]) return true;
    if (b[i] < a[i]) return false;
  }
  return false;
}

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

// Builds the update check.
//   http: a client with getJson(url) (src/main/http.js), so a smoke run's stand-in is used and no
//     request escapes the counter.
//   currentVersion: the version of the build running (app.getVersion()).
//   repo: "owner/name" of the public GitHub repository the releases are published to.
//   emit(event, payload): sends an event to the window; 'update-available' carries { version, url }.
// The timers can be replaced for a test. → { start, stop, check }.
export function createUpdateCheck({
  http,
  currentVersion,
  repo,
  emit,
  firstDelayMs = 10_000,
  everyMs = SIX_HOURS_MS,
  setTimeoutImpl = setTimeout,
  clearTimeoutImpl = clearTimeout,
  setIntervalImpl = setInterval,
  clearIntervalImpl = clearInterval,
} = {}) {
  const url = `https://api.github.com/repos/${repo}/releases/latest`;
  let firstTimer = null;
  let interval = null;

  // Asks once. Quiet on any failure (offline, GitHub down, a body that is not the shape expected):
  // there is nothing to tell the player, and the app is unaffected.
  async function check() {
    let release;
    try {
      release = await http.getJson(url);
    } catch {
      return;
    }
    const tag = release?.tag_name;
    if (!isNewer(currentVersion, tag)) return;
    // The release page the player opens; the latest-release page is the fallback when the API
    // answer carries no html_url.
    const page = typeof release?.html_url === 'string' && release.html_url !== '' ? release.html_url : `https://github.com/${repo}/releases/latest`;
    emit('update-available', { version: String(tag).replace(/^v/, ''), url: page });
  }

  function start() {
    // A short wait after start, so the first view is not held up, then every few hours while the
    // app runs. Both fire check(), which never throws.
    firstTimer = setTimeoutImpl(() => { check(); }, firstDelayMs);
    interval = setIntervalImpl(() => { check(); }, everyMs);
  }

  function stop() {
    if (firstTimer !== null) clearTimeoutImpl(firstTimer);
    if (interval !== null) clearIntervalImpl(interval);
    firstTimer = null;
    interval = null;
  }

  return { start, stop, check };
}
