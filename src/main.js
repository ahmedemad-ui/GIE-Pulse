// GIE Pulse — main process
// Splash first, main window loads hidden, then fades in. Single instance. Auto-update.
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const google = require('./google');

let splash = null;
let win = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  });
}

function createSplash() {
  // no frame, no background: just the pulse floating over the desktop
  splash = new BrowserWindow({
    width: 460, height: 300, frame: false, resizable: false, show: true, transparent: true, hasShadow: false,
    backgroundColor: '#00000000', alwaysOnTop: true, skipTaskbar: true, focusable: false,
    webPreferences: { contextIsolation: true, sandbox: true }
  });
  splash.loadFile(path.join(__dirname, 'renderer', 'splash.html'));
}

function setSplashStatus(text) {
  if (splash && !splash.isDestroyed()) {
    splash.webContents.executeJavaScript(`window.setStatus && window.setStatus(${JSON.stringify(text)})`).catch(() => {});
  }
}

function createMain() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 980, minHeight: 640, show: false,
    backgroundColor: '#F3F1EC', title: 'GIE Pulse',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false
    }
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.once('ready-to-show', () => {
    win.show();
    if (splash && !splash.isDestroyed()) {
      splash.setOpacity(1);
      let o = 1;
      const t = setInterval(() => {
        o -= 0.1;
        if (o <= 0 || splash.isDestroyed()) { clearInterval(t); if (!splash.isDestroyed()) splash.close(); splash = null; return; }
        splash.setOpacity(o);
      }, 20);
    }
    // heavy work after UI is visible
    setTimeout(setupUpdater, 4000);
  });
}

// ---------- local cache (fast open) ----------
const cacheFile = () => path.join(app.getPath('userData'), 'cache.json');
ipcMain.handle('cache:get', () => { try { return JSON.parse(fs.readFileSync(cacheFile(), 'utf8')); } catch { return null; } });
ipcMain.handle('cache:set', (_e, data) => { try { fs.writeFileSync(cacheFile(), JSON.stringify(data)); return true; } catch { return false; } });

// ---------- auth + backend ----------
ipcMain.handle('auth:status', () => google.status());
ipcMain.handle('auth:signIn', async () => google.signIn());
ipcMain.handle('auth:signOut', async () => google.signOut());
ipcMain.handle('api:call', async (_e, action, payload) => google.callBackend(action, payload));
ipcMain.handle('calendar:events', async (_e, fromIso, toIso) => google.calendarEvents(fromIso, toIso));
ipcMain.handle('gmail:sendReport', async (_e, msg) => google.sendMail(msg));
ipcMain.handle('drive:upload', async (_e, f) => google.driveUpload(f));
ipcMain.handle('drive:check', async (_e, q) => google.driveCheck(q));
ipcMain.handle('drive:grant', async (_e, q) => google.driveGrant(q));
// Reports: render the report HTML off-screen and print it to an A4 PDF.
ipcMain.handle('report:pdf', async (_e, { html, fileName, action }) => {
  const w = new BrowserWindow({ show: false, width: 794, height: 1123, webPreferences: { sandbox: true, javascript: false } });
  try {
    await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const pdf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
    if (action === 'base64') return { base64: pdf.toString('base64') };
    const res = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), fileName || 'GIE-Pulse-report.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (res.canceled || !res.filePath) return { saved: null };
    fs.writeFileSync(res.filePath, pdf);
    shell.showItemInFolder(res.filePath);
    return { saved: res.filePath };
  } finally { w.destroy(); }
});
ipcMain.handle('splash:status', (_e, text) => setSplashStatus(text));
ipcMain.handle('app:version', () => app.getVersion());

// ---------- auto update ----------
function setupUpdater() {
  if (!app.isPackaged) return;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.allowPrerelease = app.getVersion().includes('-');
  autoUpdater.on('update-available', (info) => { if (win) win.webContents.send('update:available', info.version); });
  autoUpdater.on('update-downloaded', (info) => { if (win) win.webContents.send('update:ready', info.version); });
  autoUpdater.on('error', () => {});
  autoUpdater.checkForUpdates().catch(() => {});
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 60 * 60 * 1000);
  ipcMain.removeHandler('update:install');
  ipcMain.handle('update:install', () => autoUpdater.quitAndInstall());
}

app.whenReady().then(() => {
  createSplash();
  createMain();
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createMain(); });
