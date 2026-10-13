// Main process entry: app lifecycle, the one window, the guards that keep the
// renderer on the app's own page, and the wiring of the services behind
// window.gearscape. This is the only main module that imports electron; every
// service gets what it needs from here as an argument. Started with --smoke the
// app checks its own health, prints one verdict line and exits (see ./smoke.js).
import { execFile } from 'node:child_process';
import { rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { app, BrowserWindow, ipcMain, Menu, nativeImage, net, session, shell } from 'electron';
import squirrelStartup from 'electron-squirrel-startup';
// The bundler copies the two icon files next to the main bundle; each import
// is the file name of the copy.
import iconIco from '../../assets/icon.ico';
import iconPng from '../../assets/icon.png';
// The curated tables of the Setup Advisor. This is the one place the app imports them; the
// engines get them as an argument.
import { tables } from '../shared/data/index.js';
import { createCache } from './cache.js';
import { createEngines } from './engines.js';
import { createHttp, userAgent } from './http.js';
import { eventChannel, registerIpc } from './ipc.js';
import { createSettings } from './settings.js';
import { READY_CHANNEL, createSmokeCheck, isSmokeRun, smokeReport } from './smoke.js';
import { createAccountStore } from './sync/accountStore.js';
import { createSync } from './sync/index.js';
import { detectRuneliteWindows } from './sync/windowTitle.js';
import { DATASETS, createDatasets } from './wiki/index.js';

// Spec 5.1: one hiscores request at a time, each given 15 seconds.
const HISCORES_TIMEOUT_MS = 15000;

// What the title bar and the taskbar show for the window. Windows gets the
// .ico: it holds an image for every size Windows asks for, and the small ones
// are the emblem alone. The .png is the whole logo, 512 pixels wide, and is
// what Linux takes. __dirname is the folder of the main bundle.
const WINDOW_ICON = path.join(__dirname, process.platform === 'win32' ? iconIco : iconPng);

let mainWindow = null;
let smokeCheck = null;
let services = null; // { sync, datasets, engines } once the app is ready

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
}

// One honest User-Agent for every request the app makes, set before any window exists.
app.userAgentFallback = userAgent(app.getVersion());

// Forge defines the entry as a dev-server URL in development and a file URL when packaged.
const entryUrl = new URL(MAIN_WINDOW_WEBPACK_ENTRY).href;

function isAppEntry(url) {
  try {
    const target = new URL(url);
    target.hash = '';
    return target.href === entryUrl;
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

// What the services use to reach beyond the app's own folder. A smoke run gets
// stand-ins, so its verdict does not depend on the network or on the RuneLite
// installation and the accounts of whoever runs it.
function outsideWorld() {
  if (smokeCheck) {
    return {
      // The throwaway profile holds no .runelite folder: "RuneLite not found".
      homedir: app.getPath('userData'),
      fetchImpl: async () => {
        throw new Error('the network is switched off in a smoke run');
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

// Local state that cannot be read must not keep the app from starting: it
// carries on with the defaults, or without stored accounts.
async function loadOrCarryOn(what, load) {
  try {
    await load();
  } catch (error) {
    console.error(`Could not load ${what}:`, error.code ?? error.message);
  }
}

// Builds every service and registers the IPC handlers. Settings and accounts
// are loaded before anything can ask for them.
async function createServices() {
  const userData = app.getPath('userData');
  const { homedir, fetchImpl, detectWindows } = outsideWorld();
  const agent = userAgent(app.getVersion());

  const settings = createSettings(path.join(userData, 'settings.json'));
  await loadOrCarryOn('the settings', () => settings.load());
  const store = createAccountStore(path.join(userData, 'accounts'));
  await loadOrCarryOn('the stored accounts', () => store.load());

  const datasets = createDatasets({
    http: createHttp({ fetchImpl, userAgent: agent }),
    // The wiki's own API is asked one request at a time. The app asks for every dataset at
    // start, and through the shared client two of those requests would be under way at once.
    wikiHttp: createHttp({ fetchImpl, userAgent: agent, maxConcurrent: 1 }),
    // Not 'cache': Chromium keeps its own 'Cache' folder in userData, and on
    // Windows and macOS that would be the same folder.
    cache: createCache(path.join(userData, 'wiki-cache')),
    emit: sendToWindow,
  });
  const sync = createSync({
    settings,
    store,
    // A client of its own, so a slow hiscores answer never holds up a wiki download.
    http: createHttp({ fetchImpl, userAgent: agent, timeoutMs: HISCORES_TIMEOUT_MS, maxConcurrent: 1 }),
    homedir,
    detectWindows,
    emit: sendToWindow,
  });
  const engines = createEngines({ datasets, store, settings, tables });

  // Sync announces a switch to another account. New data for the account on
  // screen is announced here, under the same event, so views reload on both.
  store.onChange((account) => {
    if (account.id === sync.state().activeId) sendToWindow('account-changed', { activeId: account.id });
  });

  registerIpc({
    ipcMain,
    isTrustedSender,
    sync,
    store,
    datasets,
    engines,
    settings,
    openExternal: (url) => shell.openExternal(url),
  });

  return { sync, datasets, engines };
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
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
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

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.loadURL(MAIN_WINDOW_WEBPACK_ENTRY);
}

async function onReady() {
  // The app needs no camera, microphone, location or notification permission.
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  // The default menu offers Reload and DevTools, which are development tools.
  if (app.isPackaged) Menu.setApplicationMenu(null);

  // The handlers are registered before the window exists, so the page's first call is answered.
  services = await createServices();
  createWindow();
  // Runs one cycle now and then one every 20 seconds.
  services.sync.start();
  // The wiki data is fetched in the background so the first view does not
  // wait for it. Offline each get() gives the cached copy or null.
  const requests = Object.keys(DATASETS).map((name) => services.datasets.get(name).catch(() => {}));
  // Once every dataset has answered, what the boss list needs of them is built ahead of the
  // first look at it. Not awaited: warm() works in the background and never rejects.
  Promise.all(requests).then(() => services.engines.warm());

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

function start() {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  if (smokeCheck) {
    ipcMain.on(READY_CHANNEL, (event) => {
      if (isTrustedSender(event)) smokeCheck.ready();
    });
  }

  app.whenReady().then(onReady).catch((error) => {
    // Without a window the process would stay behind, invisible, and hold the
    // single-instance lock, so the app could not be started again.
    console.error('GearScape could not start:', error);
    if (smokeCheck) smokeCheck.problem(`main: startup failed: ${error.stack || error}`);
    else app.exit(1);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('will-quit', () => {
    if (services) services.sync.stop();
  });
}

// Squirrel starts the app with install and uninstall arguments on Windows;
// electron-squirrel-startup handles them and the app must then quit at once.
// A second copy of the app quits too and leaves the first one in charge.
if (squirrelStartup || !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  start();
}
