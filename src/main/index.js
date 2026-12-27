// Main process entry: app lifecycle, the one window, the guards that keep the
// renderer on the app's own page, and the wiring of the services behind
// window.gearscape. This is the only main module that imports electron; every
// service gets what it needs from here as an argument. Started with --smoke the
// app checks its own health, prints one verdict line and exits (see ./smoke.js).
// The first import on purpose: it watches over the loading of all the others.
import { loaded } from './loadGuard.js';
import { execFile } from 'node:child_process';
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { autoUpdater, Provider } from 'electron-updater';
import { app, BrowserWindow, clipboard, ipcMain, Menu, nativeImage, net, Notification, session, shell } from 'electron';
// The bundler copies the two icon files next to the main bundle; each import
// is the file name of the copy.
import iconIco from '../../assets/icon.ico';
import iconPng from '../../assets/icon.png';
import { BUILD } from '../shared/build.js';
// The curated tables of the Setup Advisor. This is the one place the app imports them; the
// engines get them as an argument.
import { tables } from '../shared/data/index.js';
import { readPortfolioSettings } from '../shared/portfolio/settings.js';
// The rules of Next steps, which a seeded smoke run holds the steps to (smoke.js imports nothing).
import { checkProgress } from '../shared/progress/check.js';
import { createCache } from './cache.js';
import { isInstalledBuild, profileReport, useDevProfile } from './devProfile.js';
import { createEngines } from './engines.js';
import { createExchangeNotes } from './exchange/notes.js';
import { createExchangeWatch } from './exchange/watch.js';
import { createHttp, userAgent } from './http.js';
import { createLicensing } from './licensing.js';
import { inLog } from './inLog.js';
import { noteInstalled } from './installed.js';
import { eventChannel, registerIpc } from './ipc.js';
import { createPortfolioAlerts } from './portfolio/alerts.js';
import { createPortfolioFiles } from './portfolio/files.js';
import { createPastPrices } from './portfolio/past.js';
import { createGearWatch } from './portfolio/watch.js';
import { createProgressWatch } from './progressWatch.js';
import { createReleases } from './releases.js';
import { createSettings, defaultChannelForVersion } from './settings.js';
import { createSlayerWatch } from './slayerWatch.js';
import { createUpdater } from './updater.js';
import {
  READY_CHANNEL,
  SMOKE_PIXEL_PNG,
  createSmokeCheck,
  isSmokeRun,
  registerSmokeSteps,
  seededRunProblems,
  smokeAnswerFile,
  smokeReport,
  smokeSeedDir,
} from './smoke.js';
import { createAccountStore } from './sync/accountStore.js';
import { createSync } from './sync/index.js';
import { defaultRuneliteDir } from './sync/runeliteDir.js';
import { detectRuneliteWindows } from './sync/windowTitle.js';
import { createTrades } from './trades.js';
import { createTradeAlerts } from './trading/alerts.js';
import { createNotifier } from './trading/notifier.js';
import { createDatasets, createTimeseriesCache, datasetDefinitions } from './wiki/index.js';

// Spec 5.1: one hiscores request at a time, each given 15 seconds.
const HISCORES_TIMEOUT_MS = 15000;

// The public GitHub repository the releases are published to, for the update check (releases.js), and the address the hiscores
// are given.
const UPDATE_REPO = 'urgehn/gearscape';
const UPDATE_TIMEOUT_MS = 15000;

// The licence check asks Gumroad's API for one small JSON answer.
const LICENSE_TIMEOUT_MS = 15000;
// The product_id of the GearScape product on Gumroad (urge.gumroad.com/l/gearscape).
const GUMROAD_PRODUCT_ID = 'XUK3C9lDF1rCYpgwE_Fpog==';
// The sha256 (hex) of the owner passphrase; never the passphrase itself.
const OWNER_HASH = '91b0a0e78395eb3462c0b7474d24cf93005f715089ed2bd07376a32cee6288a1';
// The app secret the licence and owner-override signatures are bound to (licensing.js). It stops a
// hand-edited settings file from carrying a valid signature. Public in the source — it raises the
// bar against casual tampering, it is not a defence against someone who recompiles the app.
const LICENSE_SECRET = 'd6a5889615552504de595c5e60d13c403bdaeb79f1a8923b45a27dfcba0a3f14';

// The answers of the wiki's API are large: the gear tables are 2.7 MB in one answer and a batch
// of pages 1.1 to 1.5 MB. With the 20 seconds every other request gets, a connection below
// about 135 kB/s would time out on every try and the setups would never arrive.
const WIKI_API_TIMEOUT_MS = 60000;

// The wiki datasets the app asks for: those of the registry, the quest list, whose points are held
// to the table of quest names (stage 3b part 1, D9), and the travel pages, whose titles are a table
// the app ships with (Getting there, D18). Their first load (18 requests of text,
// about 6 MB) and their weekly revision check (18 small requests) rest this long between two
// requests: the download runs in the background (no view waits for it), the wiki gets no burst,
// and a view's own request to the wiki's one lane goes between two of them.
const TRAVEL_PAGES_PAUSE_MS = 1500;
const DATASET_DEFS = datasetDefinitions({ travelTitles: tables.travelPages, questNames: tables.questNames, pauseMs: TRAVEL_PAGES_PAUSE_MS });

// What the title bar and the taskbar show for the window. Windows gets the
// .ico: it holds an image for every size Windows asks for, and the small ones
// are the emblem alone. The .png is the whole logo, 512 pixels wide, and is
// what Linux takes. __dirname is the folder of the main bundle.
const WINDOW_ICON = path.join(__dirname, process.platform === 'win32' ? iconIco : iconPng);

let mainWindow = null;
let smokeCheck = null;
let services = null; // what createServices() gives, once the app is ready

if (isSmokeRun(process.argv, process.env)) {
  // A smoke run gets a throwaway profile: it must not touch the real one, and
  // must not be turned away by the single-instance lock of a running app.
  const smokeProfile = path.join(app.getPath('temp'), 'gearscape-smoke');
  try {
    rmSync(smokeProfile, { recursive: true, force: true });
  } catch {
    // Files left over from an earlier run are harmless.
  }
  app.setPath('userData', smokeProfile);

  smokeCheck = createSmokeCheck({
    onDone: (result) => {
      process.stdout.write(`${smokeReport(result)}\n`);
      app.exit(result.ok ? 0 : 1);
    },
  });
  process.on('uncaughtException', (error) => smokeCheck.problem(`main: ${error.stack || error}`));
  process.on('unhandledRejection', (reason) => smokeCheck.problem(`main: unhandled rejection: ${reason}`));

  // A seeded run starts on a profile that holds datasets, an account and settings (see
  // scripts/smoke-profile.mjs), so its views have something to show. Such a profile shows
  // item icons; an empty one shows no picture of the wiki at all.
  const seed = smokeSeedDir(process.env);
  if (seed !== null) {
    try {
      cpSync(seed, smokeProfile, { recursive: true });
    } catch (error) {
      smokeCheck.problem(`the seeded profile could not be copied: ${error.code ?? error.message}`);
    }
  }
  smokeCheck.expectImages(seed === null ? 'none' : 'some');

  // A window that opens behind another one is not painted, and a picture in it is never
  // decoded: the renderer would wait for its logo until the run times out. Whether the window
  // is covered depends on what else is on the screen, which must not decide the verdict.
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
}

// The profile of a development run (devProfile.js; __dirname is dist/main). Settled here, before
// anything reads a path of the app and before the single-instance lock at the end of this file.
let profileRefused = false;
if (smokeCheck === null) {
  try {
    const dir = useDevProfile({ app, env: process.env, homedir: os.homedir(), sourceDir: path.resolve(__dirname, '../..') });
    if (!isInstalledBuild(app)) console.log(profileReport({ app, dir }));
  } catch (error) {
    console.error(error.message);
    profileRefused = true;
  }
}
loaded();

// One honest User-Agent for every request the app makes, set before any window exists.
app.userAgentFallback = userAgent(app.getVersion());

// The page and the preload are the sibling bundles webpack emits under dist/,
// resolved by __dirname so the paths hold the same unpacked in development and
// inside app.asar. loadURL needs a file URL; webPreferences.preload a path.
const RENDERER_URL = pathToFileURL(path.join(__dirname, '../renderer/index.html')).href;
const PRELOAD_PATH = path.join(__dirname, '../preload/index.js');

function isAppEntry(url) {
  try {
    const target = new URL(url);
    target.hash = '';
    return target.href === RENDERER_URL;
  } catch {
    return false;
  }
}

// IPC is answered for the app's own window only.
function isTrustedSender(event) {
  return mainWindow !== null && event.sender === mainWindow.webContents;
}

// Events from the services to the renderer. Without a window there is nobody
// to tell; a view that opens later asks for the current state itself.
function sendToWindow(event, payload) {
  const channel = eventChannel(event);
  if (channel === null || mainWindow === null || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

// Brings the window to the front, out of the taskbar if it was minimised.
function raiseWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
}

// What the services use to reach beyond the app's own folder. A smoke run gets
// stand-ins, so its verdict does not depend on the network or on the RuneLite
// installation and the accounts of whoever runs it.
function outsideWorld() {
  if (smokeCheck) {
    const seed = smokeSeedDir(process.env);
    return {
      // An empty profile holds no .runelite folder: "RuneLite not found". A seeded one holds a snapshot of the
      // exporter in it, which is read as one of the game would be (scripts/smoke-gear.mjs).
      homedir: app.getPath('userData'),
      fetchImpl: async (url) => {
        const file = seed === null ? null : smokeAnswerFile(url);
        if (file === null) throw new Error('the network is switched off in a smoke run');
        return new Response(readFileSync(path.join(seed, file)), { headers: { 'content-type': 'application/json' } });
      },
      detectWindows: async () => ({ running: false, rsns: [] }),
    };
  }
  const execFileAsync = promisify(execFile);
  return {
    homedir: os.homedir(),
    // Chromium's network stack, which follows the system proxy settings. By
    // default it would also keep and send cookies; the app has no use for them.
    fetchImpl: (url, init) => net.fetch(url, { ...init, credentials: 'omit' }),
    detectWindows: () => detectRuneliteWindows({ execFileImpl: execFileAsync, platform: process.platform }),
  };
}

// In a smoke run no request of the page leaves the machine. The services are cut off above;
// this covers what the page asks for by itself, which is the pictures of items and skills.
// A wiki image is answered here with a picture of one pixel, under the wiki's own address,
// so the page and its Content Security Policy see what they see in production. Anything
// else that is not the page's own is refused, and the smoke check counts it as a problem.
function answerRequestsInside() {
  const pixel = Buffer.from(SMOKE_PIXEL_PNG, 'base64');
  const { protocol, webRequest } = session.defaultSession;

  protocol.handle('https', (request) => {
    const kind = smokeCheck.request(request.url);
    if (kind === 'image') return new Response(pixel, { headers: { 'content-type': 'image/png' } });
    if (kind === 'local') return net.fetch(request, { bypassCustomProtocolHandlers: true });
    return Response.error();
  });
  // The schemes the handler above does not see. The dev server of `electron-forge start`
  // is asked over http and ws on this machine, which passes.
  webRequest.onBeforeRequest({ urls: ['http://*/*', 'ws://*/*', 'wss://*/*'] }, (details, callback) => {
    callback({ cancel: smokeCheck.request(details.url) === 'outbound' });
  });
}

// Local state that cannot be read must not keep the app from starting: it
// carries on with the defaults, or without stored accounts.
async function loadOrCarryOn(what, load) {
  try {
    await load();
  } catch (error) {
    console.error(`Could not load ${what}:`, inLog(error));
  }
}

// Builds every service and registers the IPC handlers. Settings and accounts
// are loaded before anything can ask for them.
async function createServices() {
  const userData = app.getPath('userData');
  const { homedir, fetchImpl, detectWindows } = outsideWorld();
  const agent = userAgent(app.getVersion());
  // Whoever runs the hiscores can see what asks them, and where to say so.
  const hiscoresAgent = userAgent(app.getVersion(), { contact: `https://github.com/${UPDATE_REPO}` });

  // A fresh install follows the channel of the build it is (beta build → beta, stable build →
  // stable); a stored choice still wins once load() reads it.
  const settings = createSettings(path.join(userData, 'settings.json'), {
    defaultUpdateChannel: defaultChannelForVersion(app.getVersion()),
  });
  await loadOrCarryOn('the settings', () => settings.load());
  await loadOrCarryOn('which build ran last', () => noteInstalled(settings, BUILD));
  const store = createAccountStore(path.join(userData, 'accounts'));
  await loadOrCarryOn('the stored accounts', () => store.load());

  // One client for the datasets and the price history of single items, which then share its limit
  // on requests under way.
  const http = createHttp({ fetchImpl, userAgent: agent });
  const datasets = createDatasets({
    http,
    // The wiki's own API is asked one request at a time. The app asks for every dataset at
    // start, and through the shared client two of those requests would be under way at once.
    wikiHttp: createHttp({ fetchImpl, userAgent: agent, timeoutMs: WIKI_API_TIMEOUT_MS, maxConcurrent: 1 }),
    // Not 'cache': Chromium keeps its own 'Cache' folder in userData, and on
    // Windows and macOS that would be the same folder.
    cache: createCache(path.join(userData, 'wiki-cache')),
    defs: DATASET_DEFS,
    emit: sendToWindow,
  });
  // The watcher of the Slayer task is shown the active account after everything that can have
  // changed it or its task: every event of the sync and every store change of that account.
  // What it has to say it sends to the window itself. It only ever sends an event: the window
  // is never raised, focused or flashed for a new task.
  const slayerWatch = createSlayerWatch({ settings, emit: sendToWindow });
  // Sends 'progress-completed' when the active account finishes a quest, a diary tier or a Combat
  // Achievement task. The renderer answers it with a short sound, unless the sound is muted.
  const progressWatch = createProgressWatch({ emit: sendToWindow });
  const lookAtTask = () => {
    const state = sync.state();
    const account = store.get(state.activeId);
    slayerWatch.observe(account, state);
    progressWatch.observe(account, state);
  };
  // Writes down every offer that is seen in the Grand Exchange slots, from the exporter's files as they come.
  const exchangeNotes = createExchangeNotes({ dir: userData, app: app.getVersion(), isKnown: (id) => store.get(id) !== null });
  const exchangeWatch = createExchangeWatch({
    dir: () => settings.get().runeliteDir || defaultRuneliteDir(homedir),
    accountOf: (rsn) => {
      const account = store.findByRsn(rsn);
      return account === null || settings.get().hiddenAccountIds.includes(account.id) ? null : account;
    },
    notes: exchangeNotes,
  });
  // Writes down what every snapshot shows of the gear: the offers for it and the days it was used. It asks the
  // engines below what is gear, and they ask it in turn what the newest snapshot said.
  const portfolioFiles = createPortfolioFiles({ dir: userData });
  const gearWatch = createGearWatch({
    files: portfolioFiles,
    isGear: () => engines.isGear(),
    isOn: () => readPortfolioSettings(settings.get()).watch,
    isKnown: (id) => store.get(id) !== null,
    onSettled: exchangeNotes.answered,
  });
  const sync = createSync({
    settings,
    store,
    // A client of its own, so a slow hiscores answer never holds up a wiki download.
    http: createHttp({ fetchImpl, userAgent: hiscoresAgent, timeoutMs: HISCORES_TIMEOUT_MS, maxConcurrent: 1 }),
    homedir,
    detectWindows,
    // The sync sends 'sync-status' and 'account-changed'. The window hears of them first.
    emit: (event, payload) => {
      sendToWindow(event, payload);
      lookAtTask();
    },
    onSnapshot: gearWatch.seen,
  });
  // The licence (licensing.js) decides what the engines withhold. A smoke run has none and stays
  // fully unlocked, and reaches no network: no licence check is built outside a normal run.
  const licensing = smokeCheck
    ? null
    : createLicensing({
        http: createHttp({ fetchImpl, userAgent: agent, timeoutMs: LICENSE_TIMEOUT_MS, maxConcurrent: 1 }),
        productId: GUMROAD_PRODUCT_ID,
        settings,
        ownerHash: OWNER_HASH,
        secret: LICENSE_SECRET,
        now: () => Date.now(),
      });
  const timeseries = createTimeseriesCache({ http });
  // The trades the player records, in a folder of their own beside the accounts.
  const trades = createTrades({ dir: path.join(userData, 'trades') });
  const engines = createEngines({
    datasets,
    store,
    settings,
    tables,
    isUnlocked: licensing?.isUnlocked ?? (() => true),
    timeseries,
    trades,
    emit: sendToWindow,
    portfolioFiles,
    pastPrices: createPastPrices({ http }),
    gearWatch,
  });
  // Shows an alert, and sends the page `event` when it is clicked. A smoke run shows none.
  const notifierFor = (event) => (smokeCheck
    ? async () => false
    : createNotifier({
        Notification,
        icon: WINDOW_ICON,
        onClick: (alert) => {
          raiseWindow();
          sendToWindow(event, alert);
        },
      }));
  const activeId = () => sync.state().activeId ?? null;
  // Trade alerts, which the player turns on in GE Trading, and those of the gear, turned on in Bank.
  const tradeAlerts = createTradeAlerts({
    settings,
    activeId,
    look: engines.trading.look,
    notify: notifierFor('trading-open'),
  });
  const portfolioAlerts = createPortfolioAlerts({
    settings,
    activeId,
    desk: engines.portfolio,
    notify: notifierFor('portfolio-open'),
  });

  // Sync announces a switch to another account. New data for the account on
  // screen is announced here, under the same event, so views reload on both.
  store.onChange((account) => {
    if (account.id !== sync.state().activeId) return;
    sendToWindow('account-changed', { activeId: account.id });
    lookAtTask();
  });

  // Updates (updater.js), around electron-updater. Built only in a packaged build; development and
  // smoke runs have none, so install and check are no-ops there and nothing reaches the network.
  // onReady starts it. Both of its events travel the one window transport.
  const updater = app.isPackaged && !smokeCheck
    ? createUpdater({
        autoUpdater,
        Provider,
        // A client of its own, so a check neither waits for a wiki download nor holds one up.
        releases: createReleases({
          http: createHttp({ fetchImpl, userAgent: agent, timeoutMs: UPDATE_TIMEOUT_MS, maxConcurrent: 1 }),
          repo: UPDATE_REPO,
        }),
        settings,
        currentVersion: app.getVersion(),
        repo: UPDATE_REPO,
        emit: sendToWindow,
        isThere: existsSync,
      })
    : null;

  registerIpc({
    ipcMain,
    isTrustedSender,
    sync,
    store,
    datasets,
    engines,
    settings,
    openExternal: (url) => shell.openExternal(url),
    copyText: (text) => clipboard.writeText(text),
    licensing,
    testAlert: tradeAlerts.test,
    installUpdate: updater?.install,
    checkUpdate: updater?.checkNow,
  });

  return { sync, datasets, engines, store, settings, updater, licensing, tradeAlerts, portfolioAlerts, exchangeNotes, exchangeWatch };
}

// The end of the app: nothing is looked at any more, and the notes that wait go to the disk at once.
function endServices() {
  if (!services) return;
  services.sync.stop();
  services.tradeAlerts.stop();
  services.portfolioAlerts.stop();
  services.exchangeWatch.stop();
  services.exchangeNotes.close();
}

function createWindow() {
  // A file that is not there gives an empty image and no error, so the window
  // would go without its icon and nobody would be told. A smoke run reports it.
  const icon = nativeImage.createFromPath(WINDOW_ICON);
  if (smokeCheck && icon.isEmpty()) smokeCheck.problem(`window icon could not be read: ${WINDOW_ICON}`);

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    backgroundColor: '#0f1117',
    title: 'GearScape',
    icon,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // App arguments do not reach the renderer process by themselves. With
      // the flag the preload reports window.gearscape.smoke, and the renderer
      // then opens every view once before it reports ready.
      additionalArguments: smokeCheck ? ['--smoke'] : [],
    },
  });

  const { webContents } = mainWindow;
  // The window only ever shows the app's own page. External links are opened
  // by the main process on request, never by navigating or opening a window.
  webContents.on('will-navigate', (event) => {
    if (!isAppEntry(event.url)) event.preventDefault();
  });
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  if (smokeCheck) smokeCheck.watch(webContents);

  // Windows shuts down or signs the player out: the app is ended without 'will-quit'.
  mainWindow.on('session-end', endServices);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.loadURL(RENDERER_URL);
}

async function onReady() {
  // The app needs no camera, microphone, location or notification permission.
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  // The default menu offers Reload and DevTools, which are development tools.
  if (app.isPackaged) Menu.setApplicationMenu(null);

  // The handlers are registered before the window exists, so the page's first call is answered.
  services = await createServices();
  if (smokeCheck) {
    answerRequestsInside();
    // What the page says of the last update hangs on this; nothing else would fail without it.
    if (services.settings.get().installed?.version !== BUILD.version) smokeCheck.problem('main: the build that runs was not noted in the settings');
    // On a seeded profile the verdict also waits for the Slayer task, the boss list, every setup,
    // the progress views and the portfolio of the seeded account to be built and checked here, next to what
    // the renderer shows of them, Next steps held to its rules (checkProgress). The page then drives two
    // task changes through the store, the watcher and its own subscription (plan D37); only such a
    // run answers the channel it asks for them over.
    if (smokeSeedDir(process.env) !== null) {
      registerSmokeSteps({ ipcMain, isTrustedSender, sync: services.sync, store: services.store, settings: services.settings });
      smokeCheck.hold(seededRunProblems({ ...services, checkProgress }).then((problems) => problems.forEach(smokeCheck.problem)));
    }
  }
  createWindow();
  // Runs one cycle now and then one every 20 seconds. Between two cycles it looks at the
  // exporter files every five seconds while a RuneLite window is open.
  services.sync.start();
  services.exchangeWatch.start();
  if (!smokeCheck) {
    services.tradeAlerts.start();
    services.portfolioAlerts.start();
  }
  // Only a packaged build checks GitHub for a newer release; a development run never does. The
  // check is built only outside a smoke run, so this is also off in a packaged smoke run.
  if (app.isPackaged) {
    // Starts the update state machine (sets the channel, wires the events, checks soon and then
    // regularly). A newer build downloads on its own in the background; the player only chooses when
    // it is installed — "Restart to update", or otherwise the next time the app is quit.
    services.updater?.start();
    // Re-check the cached licence against Gumroad (licensing.js): a fake, refunded or revoked key is
    // dropped, a good one resets its offline grace. Background, never awaited, never throws.
    Promise.resolve(services.licensing?.refresh()).catch(() => {});
  }
  // The wiki data is fetched in the background so the first view does not
  // wait for it. Offline each get() gives the cached copy or null.
  const requests = Object.keys(DATASET_DEFS).map((name) => services.datasets.get(name).catch(() => {}));
  // Once every dataset has answered, what the boss list needs of them is built ahead of the
  // first look at it. Not awaited: warm() works in the background and never rejects.
  Promise.all(requests).then(() => services.engines.warm());

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

function start() {
  app.on('second-instance', raiseWindow);

  if (smokeCheck) {
    ipcMain.on(READY_CHANNEL, (event) => {
      if (isTrustedSender(event)) smokeCheck.ready();
    });
  }

  // One Start-menu and taskbar identity, matching the installer's appId.
  app.setAppUserModelId('com.gearscape.app');

  app.whenReady().then(onReady).catch((error) => {
    // Without a window the process would stay behind, invisible, and hold the
    // single-instance lock, so the app could not be started again.
    console.error('GearScape could not start:', app.isPackaged ? inLog(error) : error);
    if (smokeCheck) smokeCheck.problem(`main: startup failed: ${error.stack || error}`);
    else app.exit(1);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('will-quit', endServices);
}

// Only one running copy at a time: a second quits at once and leaves the first
// in charge. (NSIS, unlike Squirrel, passes no install/uninstall arguments that
// the app would otherwise have to handle and quit for.)
if (profileRefused) {
  // At once, before Chromium opens the normal profile.
  app.exit(1);
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  start();
}
