// Main process entry: app lifecycle, the one window, and the guards that keep
// the renderer on the app's own page. Started with --smoke it checks its own
// health, prints one verdict line and exits (see ./smoke.js).
import { rmSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, ipcMain, Menu, session } from 'electron';
import squirrelStartup from 'electron-squirrel-startup';
import { READY_CHANNEL, createSmokeCheck, isSmokeRun, smokeReport } from './smoke.js';

let mainWindow = null;
let smokeCheck = null;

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
app.userAgentFallback = `GearScape/${app.getVersion()} (OSRS account helper)`;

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

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    backgroundColor: '#0f1117',
    title: 'GearScape',
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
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

function start() {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  if (smokeCheck) {
    ipcMain.on(READY_CHANNEL, (event) => {
      if (mainWindow && event.sender === mainWindow.webContents) smokeCheck.ready();
    });
  }

  app.whenReady().then(() => {
    // The app needs no camera, microphone, location or notification permission.
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
    // The default menu offers Reload and DevTools, which are development tools.
    if (app.isPackaged) Menu.setApplicationMenu(null);
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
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
