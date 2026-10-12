const { app, BrowserWindow, ipcMain, session } = require('electron');
const https = require('https');
const path = require('node:path');

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (require('electron-squirrel-startup')) {
  app.quit();
}

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#0f1117',
    title: 'GearScape - OSRS DPS Calculator',
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.loadURL(MAIN_WINDOW_WEBPACK_ENTRY);
};

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Allow external images (OSRS Wiki CDN) — remove CSP header from dev server
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...details.responseHeaders };
    // Strip headers that block iframe embedding and external content
    delete headers['content-security-policy'];
    delete headers['Content-Security-Policy'];
    delete headers['x-frame-options'];
    delete headers['X-Frame-Options'];
    // Allow renderer fetch() to call OSRS Hiscores — endpoint has no CORS headers
    if (details.url.includes('secure.runescape.com')) {
      headers['access-control-allow-origin'] = ['*'];
      headers['access-control-allow-methods'] = ['GET'];
    }
    callback({ responseHeaders: headers });
  });

  // Add Referer + User-Agent so OSRS Wiki serves images and map tiles correctly
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const url = details.url;
    if (url.includes('oldschool.runescape.wiki') || url.includes('maps.runescape.wiki')) {
      details.requestHeaders['User-Agent'] = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
      details.requestHeaders['Referer'] = 'https://oldschool.runescape.wiki/';
    }
    callback({ requestHeaders: details.requestHeaders });
  });

  createWindow();

  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('osrs-hiscores', async (_, username) => {
  return new Promise((resolve) => {
    const url = `https://secure.runescape.com/m=hiscore_oldschool/index_lite.ws?player=${encodeURIComponent(username)}`;
    https.get(url, { headers: { 'User-Agent': 'OSRS-Gear-Advisor/1.0' } }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ ok: true, data }));
    }).on('error', (err) => resolve({ ok: false, error: err.message }));
  });
});

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and import them here.
