// GIE Pulse — main process
// Splash first, main window loads hidden, then fades in. Single instance. Auto-update.
const { app, BrowserWindow, ipcMain, shell, dialog, systemPreferences, globalShortcut, Tray, Menu, Notification, nativeImage, session, desktopCapturer, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const google = require('./google');

let splash = null;
let win = null;
let tray = null;
let quitting = false;
const startHidden = process.argv.includes('--hidden') || (process.platform === 'darwin' && (() => { try { return app.getLoginItemSettings().wasOpenedAsHidden; } catch { return false; } })()); // the window's X only hides it; the app ends only from Quit (tray menu or Cmd/Ctrl+Q)

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWin());
}

function createSplash() {
  // no frame, no background: just the pulse floating over the desktop
  splash = new BrowserWindow({
    width: 460, height: 300, frame: false, resizable: false, show: true, transparent: true, hasShadow: false,
    backgroundColor: '#00000000', alwaysOnTop: true, skipTaskbar: true, focusable: false,
    webPreferences: { contextIsolation: true, sandbox: true }
  });
  splash.loadFile(path.join(__dirname, 'renderer', 'splash.html'));
  splashAt = Date.now();
}
let splashAt = 0;
const SPLASH_MIN = 5200; // twice as long as before: the pulse and two encouraging lines, even when the app is ready instantly

function setSplashStatus(text) {
  if (splash && !splash.isDestroyed()) {
    splash.webContents.executeJavaScript(`window.setStatus && window.setStatus(${JSON.stringify(text)})`).catch(() => {});
  }
}

function showWin() { if (!win || win.isDestroyed()) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

// ---------- tray + ring settings ----------
const prefFile = () => path.join(app.getPath('userData'), 'prefs.json');
const prefs = () => { try { return JSON.parse(fs.readFileSync(prefFile(), 'utf8')); } catch { return {}; } };
const setPref = (k, v) => { const p = prefs(); p[k] = v; try { fs.writeFileSync(prefFile(), JSON.stringify(p)); } catch { /* ignore */ } };
function trayMenu() {
  return Menu.buildFromTemplate([
    { label: 'Open GIE Pulse · افتح', click: showWin },
    { label: 'Mute the ring · اكتم الرنة', type: 'checkbox', checked: !!prefs().ringMuted, click: (m) => { setPref('ringMuted', m.checked); if (win) win.webContents.send('ring:muted', m.checked); } },
    { type: 'separator' },
    { label: 'Quit GIE Pulse · اقفل خالص', click: () => { quitting = true; app.quit(); } }
  ]);
}
function createTray() {
  try {
    const img = nativeImage.createFromPath(path.join(__dirname, 'tray.png'));
    tray = new Tray(img.resize({ width: process.platform === 'darwin' ? 18 : 16, height: process.platform === 'darwin' ? 18 : 16 }));
    tray.setToolTip('GIE Pulse');
    tray.setContextMenu(trayMenu());
    if (process.platform !== 'darwin') tray.on('click', showWin);
  } catch (e) { /* no tray on this system: the window just stays */ }
}
ipcMain.handle('ring:muted', () => !!prefs().ringMuted);
ipcMain.handle('ring:setMuted', (_e, v) => { setPref('ringMuted', !!v); if (tray) tray.setContextMenu(trayMenu()); return !!v; });
// A system notification from the ring; clicking it brings the app back and opens what it is about.
ipcMain.handle('ring:notify', (_e, n) => {
  try {
    if (!Notification.isSupported()) return false;
    const x = new Notification({ title: String(n.title || 'GIE Pulse').slice(0, 120), body: String(n.body || '').slice(0, 240), silent: true });
    x.on('click', () => { showWin(); if (win) win.webContents.send('ring:open', n.ref || ''); });
    x.show(); return true;
  } catch (e) { return false; }
});
ipcMain.handle('app:visible', () => !!(win && win.isVisible() && !win.isMinimized()));

// GIE HRM (employee.gie.xyz): OS-encrypted local login (Keychain / Windows DPAPI) + automatic Clock In / Clock Out.
const hrmFile = () => path.join(app.getPath('userData'), 'hrm.bin');
function saveHrmCreds(u, p) {
  const raw = JSON.stringify({ u: String(u || '').trim(), p: String(p || '') });
  const buf = (safeStorage && safeStorage.isEncryptionAvailable()) ? safeStorage.encryptString(raw) : Buffer.from(raw, 'utf8');
  fs.writeFileSync(hrmFile(), buf);
}
function loadHrmCreds() {
  try {
    const buf = fs.readFileSync(hrmFile());
    const txt = (safeStorage && safeStorage.isEncryptionAvailable()) ? safeStorage.decryptString(buf) : buf.toString('utf8');
    const j = JSON.parse(txt);
    return (j && j.u && j.p) ? j : null;
  } catch { return null; }
}
ipcMain.handle('hrm:status', () => { const c = loadHrmCreds(); return { saved: !!c, user: c ? c.u : '' }; });
ipcMain.handle('hrm:save', (_e, { user, pass }) => { if (!user || !pass) return false; saveHrmCreds(user, pass); return true; });
ipcMain.handle('hrm:clear', () => { try { fs.unlinkSync(hrmFile()); } catch {} return true; });

ipcMain.handle('hrm:clock', (_e, kind) => new Promise((resolve) => {
  const wantOut = kind === 'out';
  let done = false;
  let timer = null;
  const creds = loadHrmCreds();
  const hw = new BrowserWindow({
    width: 480, height: 660, show: false, parent: (win && !win.isDestroyed()) ? win : undefined,
    title: 'GIE HRM — Sign in once (Remember Me)',
    webPreferences: { partition: 'persist:hrm', contextIsolation: true, sandbox: true, nodeIntegration: false }
  });
  hw.removeMenu();
  const finish = (res) => {
    if (done) return;
    done = true;
    clearInterval(timer);
    try { if (!hw.isDestroyed()) hw.close(); } catch (e) {}
    resolve(res);
  };
  hw.on('closed', () => finish({ ok: false, reason: 'cancelled' }));
  let ticks = 0;
  let needsLogin = false;
  let autoTried = false;
  let autoAt = 0;
  const poll = async () => {
    if (done || hw.isDestroyed()) return;
    ticks++;
    try {
      const url = hw.webContents.getURL() || '';
      if (/\/login/i.test(url)) {
        if (creds && !autoTried) {
          const filled = await hw.webContents.executeJavaScript(`(() => {
            const u = document.querySelector('input[type="text"], input[type="email"]');
            const p = document.querySelector('input[type="password"]');
            const b = Array.from(document.querySelectorAll('button')).find((x) => /sign\\s*in/i.test(x.textContent || ''));
            if (!u || !p || !b) return false;
            const setVal = (el, val) => {
              const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
              if (d && d.set) d.set.call(el, val); else el.value = val;
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            };
            setVal(u, ${JSON.stringify(creds.u)});
            setVal(p, ${JSON.stringify(creds.p)});
            const cb = document.querySelector('input[type="checkbox"]');
            if (cb && !cb.checked) cb.click();
            setTimeout(() => b.click(), 120);
            return true;
          })()`, true);
          if (filled) { autoTried = true; autoAt = Date.now(); return; }
        }
        if (autoTried && Date.now() - autoAt < 5000) return; // give auto-login 5s to redirect
        if (!needsLogin) { needsLogin = true; hw.show(); hw.focus(); }
        return;
      }
      if (!needsLogin && ticks > 40) return finish({ ok: false, reason: 'timeout' });
      const res = await hw.webContents.executeJavaScript(`(() => {
        const btns = Array.from(document.querySelectorAll('button, a'));
        const b = btns.find((x) => /^\\s*Clock\\s*(In|Out)\\s*$/i.test(x.textContent || ''));
        if (!b) return { wait: true };
        const txt = (b.textContent || '').trim();
        const isIn = /^Clock\\s*In$/i.test(txt);
        const isOut = /^Clock\\s*Out$/i.test(txt);
        const wantOut = ${wantOut ? 'true' : 'false'};
        if ((wantOut && isIn) || (!wantOut && isOut)) return { already: true };
        b.click();
        return { clicked: wantOut ? 'clocked_out' : 'clocked_in' };
      })()`, true);
      if (res && res.already) return finish({ ok: true, already: true });
      if (res && res.clicked) {
        clearInterval(timer);
        setTimeout(() => finish({ ok: true, action: res.clicked }), 1500);
      }
    } catch (e) { /* SPA still loading */ }
  };
  hw.webContents.on('did-fail-load', () => finish({ ok: false, reason: 'network' }));
  hw.webContents.on('did-finish-load', () => { if (!timer) timer = setInterval(poll, 450); poll(); });
  hw.loadURL('https://employee.gie.xyz/app/dashboard');
}));

function createMain() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 980, minHeight: 640, show: false,
    backgroundColor: '#F3F1EC', title: 'GIE Pulse',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      autoplayPolicy: 'no-user-gesture-required', // Pulse Voice plays its answer right away
      backgroundThrottling: false // keeps asking for new tasks every minute while it sits in the tray
    }
  });
  win.removeMenu();
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } }); // X = keep running in the tray

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.once('ready-to-show', () => setTimeout(revealMain, Math.max(0, SPLASH_MIN - (Date.now() - splashAt))));
}
function revealMain() {
  {
    if (!startHidden) win.show();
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
  }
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
ipcMain.handle('calendar:details', async (_e, fromIso, toIso) => google.calendarDetails(fromIso, toIso));
ipcMain.handle('calendar:create', async (_e, opts) => google.calendarCreate(opts));
ipcMain.handle('gmail:sendReport', async (_e, msg) => google.sendMail(msg));
ipcMain.handle('drive:upload', async (_e, f) => google.driveUpload(f));
ipcMain.handle('drive:check', async (_e, q) => google.driveCheck(q));
ipcMain.handle('drive:grant', async (_e, q) => google.driveGrant(q));
ipcMain.handle('drive:read', async (_e, q) => google.driveRead(q));
ipcMain.handle('gmail:list', async (_e, q) => google.gmailList(q));
ipcMain.handle('gmail:thread', async (_e, q) => google.gmailThread(q));
ipcMain.handle('gmail:signature', async () => google.gmailSignature());
ipcMain.handle('contacts:search', async (_e, q) => google.contactsSearch(q));
ipcMain.handle('chat:send', async (_e, q) => google.chatSend(q));
ipcMain.handle('chat:spaces', async () => google.chatSpaces());
ipcMain.handle('chat:list', async (_e, q) => google.chatList(q));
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
ipcMain.handle('app:openMarsad', async () => {
  const { spawn } = require('child_process');
  const winExe = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', 'marsad', 'MARSAD.exe') : '';
  const macApp = '/Applications/MARSAD.app';
  const urls = { win: 'https://github.com/ahmedemad-ui/MARSAD-downloads/releases/latest/download/MARSAD-Setup.exe', mac: 'https://github.com/ahmedemad-ui/MARSAD-downloads/releases/latest/download/MARSAD-mac.dmg', releases: 'https://github.com/ahmedemad-ui/MARSAD-downloads/releases' };
  if (process.platform === 'darwin' && fs.existsSync(macApp)) { spawn('open', [macApp], { detached: true, stdio: 'ignore' }).unref(); return { installed: true }; }
  if (process.platform === 'win32' && winExe && fs.existsSync(winExe)) { spawn(winExe, [], { detached: true, stdio: 'ignore' }).unref(); return { installed: true }; }
  return Object.assign({ installed: false }, urls);
});
// Pulse Voice: macOS asks once for the microphone (Windows uses its own privacy switch).
// Asked at most once per run, so the system dialog can never repeat.
let micAsk = null;
ipcMain.handle('voice:mic', async () => {
  if (process.platform !== 'darwin') return true;
  const st = systemPreferences.getMediaAccessStatus('microphone');
  if (st === 'granted') return true;
  if (st === 'denied' || st === 'restricted') return false;
  if (!micAsk) micAsk = systemPreferences.askForMediaAccess('microphone').finally(() => { setTimeout(() => { micAsk = null; }, 3000); });
  return micAsk;
});

// ---------- auto update ----------
let macNoted = '';
function sysNote(title, body, onClick) { try { if (!Notification.isSupported()) return; const n = new Notification({ title, body }); if (onClick) n.on('click', onClick); n.show(); } catch (e) { /* ignore */ } }
async function checkMacUpdate() {
  try {
    const r = await fetch('https://api.github.com/repos/ahmedemad-ui/GIE-Pulse-downloads/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return;
    const rel = await r.json();
    const latest = String(rel.tag_name || '').replace(/^v/, '');
    const a = latest.split('.').map(Number); const c = app.getVersion().split('.').map(Number);
    let newer = false; for (let k = 0; k < 3; k++) { if ((a[k] || 0) !== (c[k] || 0)) { newer = (a[k] || 0) > (c[k] || 0); break; } }
    const dmg = (rel.assets || []).find((x) => x.name.endsWith('.dmg'));
    if (newer && dmg && win) {
      win.webContents.send('update:manual', { version: latest, url: dmg.browser_download_url });
      if (macNoted !== latest) { macNoted = latest; sysNote('GIE Pulse ' + latest + ' is out · نسخة جديدة', 'Click to download · دوس عشان تنزّلها', () => shell.openExternal(dmg.browser_download_url)); }
    }
  } catch (e) { /* offline */ }
}
ipcMain.handle('update:download', (_e, url) => { if (/^https:\/\/github\.com\/ahmedemad-ui\/GIE-Pulse-downloads\//.test(url)) shell.openExternal(url); });

function setupUpdater() {
  if (!app.isPackaged) return;
  // Mac: without an Apple developer certificate macOS refuses silent self-updates (same as Wasel),
  // so we check GitHub ourselves and show the top bar with a one-click download of the new version.
  if (process.platform === 'darwin') { setTimeout(checkMacUpdate, 5000); setInterval(checkMacUpdate, 60 * 60 * 1000); return; }
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.allowPrerelease = app.getVersion().includes('-');
  autoUpdater.on('update-available', (info) => { if (win) win.webContents.send('update:available', info.version); });
  autoUpdater.on('update-downloaded', (info) => {
    if (win) win.webContents.send('update:ready', info.version);
    // it lives in the tray now and rarely quits: say so even when the window is hidden; a click restarts into the new version
    sysNote('GIE Pulse ' + info.version + ' is ready · نسخة جديدة جاهزة', 'Click to restart and update · دوس عشان يتحدّث', () => { quitting = true; autoUpdater.quitAndInstall(); });
  });
  autoUpdater.on('error', () => {});
  autoUpdater.checkForUpdates().catch(() => {});
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 60 * 60 * 1000);
  ipcMain.removeHandler('update:install');
  ipcMain.handle('update:install', () => { quitting = true; autoUpdater.quitAndInstall(); });
}

// Pulse Voice from anywhere: Ctrl/⌘ + Shift + Space brings the app to the front and opens (or closes) the voice panel.
function voiceShortcut() {
  try {
    globalShortcut.register('CommandOrControl+Shift+Space', () => {
      if (!win || win.isDestroyed()) return;
      if (win.isMinimized()) win.restore();
      win.show(); win.focus();
      win.webContents.send('voice:toggle');
    });
  } catch (e) { /* another app owns it: the in-app shortcut still works */ }
}
app.on('before-quit', () => { quitting = true; }); // Cmd+Q, the Dock's Quit, shutdown, an update
app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch (e) { /* ignore */ } });

app.whenReady().then(() => {
  // Online Meeting mode: let getDisplayMedia capture system/Meet audio + screen loopback on Mac & Windows
  try {
    session.defaultSession.setDisplayMediaRequestHandler((_req, cb) => {
      desktopCapturer.getSources({ types: ['screen'] }).then((sources) => {
        if (sources && sources.length) cb({ video: sources[0], audio: 'loopback' });
        else cb({});
      }).catch(() => cb({}));
    });
  } catch (e) { /* older platform */ }
  voiceShortcut();
  createTray();
  // starts with the computer (hidden in the tray when started that way)
  if (app.isPackaged) { try { app.setLoginItemSettings({ openAtLogin: true, openAsHidden: true, args: ['--hidden'] }); } catch (e) { /* ignore */ } }
  if (!startHidden) createSplash();
  createMain();
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (win && !win.isDestroyed()) showWin(); else if (BrowserWindow.getAllWindows().length === 0) createMain(); });
