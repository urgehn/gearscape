// Smoke check: decides whether one run of the app was healthy.
// It collects everything that counts as a failure (renderer console errors,
// a dead renderer, a failed load, a preload error, main-process exceptions,
// a request that would have left the machine) and reports once: a short while
// after the renderer says it is ready and the checks of the main process are
// through, or when one of the two never happens. It also holds the rule for
// what a smoke run does with a request of the page, and what a run that was
// started on a seeded profile must show. No Electron import, so it runs in tests.

export const READY_CHANNEL = 'gs:ready';
// A seeded run opens every view with data in it and checks every setup of the
// fixtures in the main process, which takes longer than the first screen of an
// empty profile.
export const SMOKE_TIMEOUT_MS = 30000;
export const SMOKE_SETTLE_MS = 1000;

// The bosses of the hiscores, each of which has a row in the boss table. A
// seeded run must account for every one of them.
export const SMOKE_BOSS_COUNT = 71;

// A transparent picture of one pixel, as base64 of a PNG file. A smoke run
// answers every request for a wiki image with it.
export const SMOKE_PIXEL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII=';

// Where the page takes its pictures of items and skills from.
const WIKI_HOST = 'oldschool.runescape.wiki';
const WIKI_IMAGE_PATH = '/images/';
// Addresses that name nothing outside the machine, whatever follows the scheme.
const LOCAL_SCHEMES = new Set(['file:', 'data:', 'blob:', 'about:', 'devtools:', 'chrome-extension:']);
const NETWORK_SCHEMES = new Set(['http:', 'https:', 'ws:', 'wss:']);
// The page itself and, under `electron-forge start`, its dev server.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const IMAGE_EXPECTATIONS = ['none', 'some'];

const messageOf = (error) => (error instanceof Error ? error.message : String(error));

export function isSmokeRun(argv, env) {
  return argv.includes('--smoke') || env.GEARSCAPE_SMOKE === '1';
}

// The folder a seeded smoke run copies into its profile before the app starts,
// or null for a run on an empty profile.
export function smokeSeedDir(env) {
  const dir = env.GEARSCAPE_SMOKE_SEED;
  return typeof dir === 'string' && dir !== '' ? dir : null;
}

// What a smoke run does with a request of the page:
//   'image'     a picture of the wiki; answered inside the app with SMOKE_PIXEL_PNG
//   'local'     the page's own files and its dev server; passes
//   'outbound'  everything else, and an address that cannot be read; cancelled
export function smokeRequestRule(url) {
  let target;
  try {
    target = new URL(url);
  } catch {
    return 'outbound';
  }
  // `host` holds the port, so the wiki under another port is not the wiki.
  if (target.protocol === 'https:' && target.host === WIKI_HOST && target.pathname.startsWith(WIKI_IMAGE_PATH)) return 'image';
  if (LOCAL_SCHEMES.has(target.protocol)) return 'local';
  if (NETWORK_SCHEMES.has(target.protocol) && LOCAL_HOSTS.has(target.hostname)) return 'local';
  return 'outbound';
}

// The host of an address and nothing else of it: a path can hold a player's name.
function hostOf(url) {
  try {
    return new URL(url).host || 'an address without a host';
  } catch {
    return 'an address that cannot be read';
  }
}

export function createSmokeCheck({ onDone, timeoutMs = SMOKE_TIMEOUT_MS, settleMs = SMOKE_SETTLE_MS }) {
  const problems = [];
  const counts = { images: 0, outbound: 0 };
  const outboundHosts = new Set();
  let images = null; // 'none' | 'some' once the run says what it expects
  let done = false;
  let ready = false;
  let settled = false; // the settle period after `ready` is over
  let holds = 0; // promises the verdict still waits for
  let settleTimer = null;

  const problem = (reason) => {
    if (!done) problems.push(String(reason));
  };

  const finish = () => {
    if (done) return;
    // Counted over the whole run, so this is asked last.
    if (images === 'none' && counts.images > 0) {
      problem(`${counts.images} wiki ${counts.images === 1 ? 'image was' : 'images were'} asked for where none is shown`);
    }
    if (images === 'some' && counts.images === 0) problem('no item icon was asked for');
    done = true;
    clearTimeout(timeoutTimer);
    clearTimeout(settleTimer);
    onDone({ ok: problems.length === 0, problems: [...problems], counts: { ...counts } });
  };

  const timeoutTimer = setTimeout(() => {
    problem(
      ready
        ? `the checks of the main process did not finish within ${timeoutMs} ms`
        : `renderer did not send ${READY_CHANNEL} within ${timeoutMs} ms`,
    );
    finish();
  }, timeoutMs);

  return {
    problem,

    // webContents: anything with on(event, listener), i.e. Electron's WebContents.
    watch(webContents) {
      webContents.on('console-message', (event) => {
        if (event.level !== 'error') return;
        problem(`console error: ${event.message} (${event.sourceId}:${event.lineNumber})`);
      });
      webContents.on('render-process-gone', (_event, details) => {
        problem(`render process gone: ${details.reason}`);
      });
      webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
        problem(`did-fail-load: ${errorCode} ${errorDescription} ${validatedURL}`);
      });
      webContents.on('preload-error', (_event, preloadPath, error) => {
        problem(`preload error: ${error.message} (${preloadPath})`);
      });
    },

    // The renderer is up. Errors often arrive just after first paint, so the
    // verdict waits settleMs before it is given.
    ready() {
      if (done || ready) return;
      ready = true;
      settleTimer = setTimeout(() => {
        settled = true;
        if (holds === 0) finish();
      }, settleMs);
    },

    // The verdict also waits until `promise` has settled; the timeout still
    // ends a run in which it never does. A rejection is a problem of the run.
    hold(promise) {
      if (done) return;
      holds += 1;
      Promise.resolve(promise)
        .catch((error) => problem(messageOf(error)))
        .finally(() => {
          holds -= 1;
          if (settled && holds === 0) finish();
        });
    },

    // One request of the page. → 'image' | 'local' | 'outbound', which tells
    // the caller what to do with it (see smokeRequestRule). Images are counted;
    // an outbound request is counted and is a problem, named once per host.
    request(url) {
      const kind = smokeRequestRule(url);
      if (done) return kind;
      if (kind === 'image') counts.images += 1;
      if (kind === 'outbound') {
        counts.outbound += 1;
        const host = hostOf(url);
        if (!outboundHosts.has(host)) problem(`outbound request to ${host}`);
        outboundHosts.add(host);
      }
      return kind;
    },

    // Whether the run must ask for wiki images: 'none' for a profile that shows
    // no picture, 'some' for one that shows items. Checked when the verdict is
    // given, so a stand-in that never saw the page's pictures fails the run
    // instead of letting them load from the wiki unnoticed.
    expectImages(kind) {
      if (!IMAGE_EXPECTATIONS.includes(kind)) throw new RangeError(`expectImages: 'none' or 'some', got ${String(kind)}`);
      images = kind;
    },
  };
}

// What a run on the seeded profile must show once the services are built: an
// active account, a boss list that accounts for every boss and holds one with a
// setup, and setups that keep their rules.
// sync: the sync service ({ refresh() → state }). engines: the engines
// ({ bosses(id), selfCheck(id) }). → [string]: the problems, [] for a sound run.
// Rejects when a service does.
export async function seededRunProblems({ sync, engines }) {
  const { activeId } = await sync.refresh();
  if (!activeId) return ['the seeded run has no active account'];
  const list = await engines.bosses(activeId);
  if (!list) return ['the seeded run has no boss list for its account'];

  const problems = [];
  const listed = list.rows.length + list.errors;
  if (!list.rows.some((row) => row.hasSetup)) problems.push('the seeded run shows no boss with a setup');
  if (list.errors > 0) problems.push(`${list.errors} ${list.errors === 1 ? 'boss' : 'bosses'} could not be built`);
  if (listed !== SMOKE_BOSS_COUNT) problems.push(`the boss list accounts for ${listed} of ${SMOKE_BOSS_COUNT} bosses`);
  // A boss whose row threw and a setup whose build threw are lines of the self check.
  return [...problems, ...(await engines.selfCheck(activeId))];
}

// One line, so a wrapper script can find the verdict by scanning stdout lines.
export function smokeReport(result) {
  if (result.ok) {
    const { counts } = result;
    return counts ? `SMOKE OK (images ${counts.images}, outbound ${counts.outbound})` : 'SMOKE OK';
  }
  const reasons = result.problems.map((p) => p.replace(/\s*\r?\n\s*/g, ' | '));
  return `SMOKE FAIL: ${reasons.join('; ')}`;
}
