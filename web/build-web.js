// Builds web-dist/ for the Web App + iPhone PWA (Add to Home Screen, $0).
// env: VERSION, BACKEND_URL, WEB_CLIENT_ID, VAPID_PUBLIC_KEY (optional)
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = path.join(root, 'src', 'renderer');
const mob = path.join(root, 'mobile');
const out = path.join(root, 'web-dist');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const f of fs.readdirSync(src)) {
  if (f !== 'splash.html') fs.cpSync(path.join(src, f), path.join(out, f), { recursive: true }); // fonts/ is a folder
}
// Web copy of the bridge gets the lasting sign-in (backend keeps the Google refresh token), so mobile/bridge.js (Android) stays as it is.
// It stays off until the backend says it is ready (WEB_CLIENT_SECRET set); until then the web signs in exactly as before.
{
  let b = fs.readFileSync(path.join(mob, 'bridge.js'), 'utf8');
  const edit = (from, to) => { if (!b.includes(from)) throw new Error('bridge.js changed, web patch needs updating: ' + from.slice(0, 60)); b = b.replace(from, to); };
  edit("  async function webSignIn(interactive) {\n    await loadGis();\n",
    "  let codeOk = false;\n" +
    "  const wsPost = (action, payload) => window.fetch(CFG.backend_url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, payload }) }).then((r) => r.json()).then((j) => { if (!j.ok) throw new Error(j.error || 'backend_error'); return j.data; });\n" +
    "  const readyP = (!GA && CFG.backend_url) ? wsPost('web_code_ready', {}).then((d) => { codeOk = !!(d && d.ready); }).catch(() => {}) : Promise.resolve();\n" +
    // iPhone / iPad: Google's sign-in popup ends on a Google 400 page there, so they sign in with a full-page redirect instead (same lasting session).
    "  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);\n" +
    "  const RETURN_URI = location.origin + location.pathname.replace(/index\\.html$/, '');\n" +
    "  let backCode = null;\n" +
    "  { const q = new URLSearchParams(location.search); if (!GA && q.get('state') === 'pulse_web' && (q.get('code') || q.get('error'))) { backCode = q.get('code') || null; history.replaceState(null, '', RETURN_URI); } }\n" +
    "  async function webRefresh() {\n" +
    "    const d = await wsPost('web_refresh', { session: T.session });\n" +
    "    T.accessToken = d.accessToken; T.idToken = d.accessToken; T.at = Date.now(); save(); return T;\n" +
    "  }\n" +
    "  async function webCodeSignIn() {\n" +
    "    const code = await new Promise((res, rej) => {\n" +
    "      try {\n" +
    "        window.google.accounts.oauth2.initCodeClient({ client_id: CFG.web_client_id, scope: (CFG.scopes || ['openid', 'email', 'profile']).join(' '), ux_mode: 'popup', select_account: true,\n" +
    "          callback: (r) => (r && r.code ? res(r.code) : rej(new Error((r && r.error) || 'signin_cancelled'))),\n" +
    "          error_callback: (e) => rej(new Error((e && e.type) || 'signin_cancelled')) }).requestCode();\n" +
    "      } catch (e) { rej(e); }\n" +
    "    });\n" +
    "    return finishCode(code, '');\n" +
    "  }\n" +
    "  async function finishCode(code, redirectUri) {\n" +
    "    const d = await wsPost('web_code', redirectUri ? { code, redirect_uri: redirectUri } : { code });\n" +
    "    const info = d.email ? d : await window.fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + d.accessToken } }).then((r) => r.json());\n" +
    "    T = { accessToken: d.accessToken, idToken: d.accessToken, session: d.session || '', email: String(info.email || '').toLowerCase(), name: info.name || info.email, picture: info.picture || '', at: Date.now() };\n" +
    "    save(); return T;\n" +
    "  }\n" +
    "  async function webSignIn(interactive) {\n    await loadGis();\n" +
    "    if (interactive && IOS) { await readyP; if (codeOk && window.google && window.google.accounts && window.google.accounts.oauth2.initCodeClient) { window.google.accounts.oauth2.initCodeClient({ client_id: CFG.web_client_id, scope: (CFG.scopes || ['openid', 'email', 'profile']).join(' '), ux_mode: 'redirect', redirect_uri: RETURN_URI, state: 'pulse_web', select_account: true }).requestCode(); return new Promise(() => {}); } }\n" +
    "    if (interactive && codeOk && window.google && window.google.accounts && window.google.accounts.oauth2.initCodeClient) return webCodeSignIn();\n");
  edit("      if (Date.now() - T.at < 45 * 60000) return T;\n      try { return await webSignIn(); }",
    "      if (Date.now() - T.at < 45 * 60000) return T;\n      if (T.session) { try { return await webRefresh(); } catch (e) { if (/session_gone/.test(e.message)) { T.session = ''; save(); } } }\n      try { return await webSignIn(); }");
  edit("        if (!j.ok && /^bad_token|^no_token/.test(j.error || '') && !payload.__again) { T.at = 0; T.idToken = ''; save();",
    "        if (!j.ok && /^bad_token|^no_token/.test(j.error || '') && !payload.__again) { T.at = 0; T.idToken = ''; save(); if (!GA && T.session) { try { await webRefresh(); return backend(action, Object.assign({}, payload, { __again: true })); } catch (e) { /* sign in below */ } }");
  edit("      status: async () => (T && T.idToken ? { signedIn: true, email: T.email, name: T.name, picture: T.picture } : { signedIn: false }),",
    "      status: async () => { if (backCode) { const c = backCode; backCode = null; try { await finishCode(c, RETURN_URI); if (!ALLOWED.includes(String(T.email).split('@')[1])) { T = null; save(); } else registerPush().catch(() => {}); } catch (e) { /* the sign-in screen shows */ } } return (T && T.idToken ? { signedIn: true, email: T.email, name: T.name, picture: T.picture } : { signedIn: false }); },");
  edit("      signOut: async () => { if (GA) {",
    "      signOut: async () => { if (!GA && T && T.session) wsPost('web_signout', { session: T.session }).catch(() => {}); if (GA) {");
  fs.writeFileSync(path.join(out, 'bridge.js'), b);
}
fs.copyFileSync(path.join(mob, 'mobile.css'), path.join(out, 'mobile.css'));
fs.copyFileSync(path.join(__dirname, 'sw.js'), path.join(out, 'sw.js'));
fs.copyFileSync(path.join(__dirname, 'sw-register.js'), path.join(out, 'sw-register.js'));
fs.copyFileSync(path.join(mob, 'icons', 'xxxhdpi.png'), path.join(out, 'icon-192.png'));
fs.copyFileSync(path.join(root, 'build', 'icon-1024.png'), path.join(out, 'icon-512.png'));

const cfg = JSON.parse(fs.readFileSync(path.join(mob, 'capacitor.config.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const conf = {
  version: process.env.VERSION || pkg.version,
  backend_url: process.env.BACKEND_URL || '',
  web_client_id: process.env.WEB_CLIENT_ID || '359356555489-25l1jcrts47dntsp17h2n0ob0261oa3p.apps.googleusercontent.com',
  vapid_public_key: process.env.VAPID_PUBLIC_KEY || '',
  scopes: cfg.plugins.GoogleAuth.scopes
};
fs.writeFileSync(path.join(out, 'config.js'), 'window.PULSE_MOBILE = ' + JSON.stringify(conf) + ';\n');

const manifest = {
  name: 'GIE Pulse',
  short_name: 'GIE Pulse',
  description: 'GIE Pulse — Make the invisible work visible.',
  start_url: './',
  display: 'standalone',
  background_color: '#0E1817',
  theme_color: '#0E1817',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }
  ]
};
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));

let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
html = html
  .replace('<html lang="en">', '<html lang="en" style="background:#0E1817">')
  .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; img-src \'self\' https: data:; style-src \'self\' \'unsafe-inline\'; script-src \'self\' https://accounts.google.com; connect-src \'self\' https: wss:; media-src \'self\' blob:; frame-src \'self\' https://accounts.google.com data: about:">')
  .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">\n<meta name="apple-mobile-web-app-title" content="GIE Pulse">\n<meta name="theme-color" content="#0E1817">\n<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="icon-192.png">')
  .replace('<link rel="stylesheet" href="styles.css">', '<link rel="stylesheet" href="styles.css">\n<link rel="stylesheet" href="mobile.css">')
  .replace('<script src="app.js"></script>', '<script src="sw-register.js"></script>\n  <script src="config.js"></script>\n  <script src="bridge.js"></script>\n  <script src="app.js"></script>');
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('web-dist ready', conf.version);

// App-shell list + content hash for the service worker cache (web only).
{
  const crypto = require('crypto');
  const files = [];
  const walk = (d, rel) => { for (const n of fs.readdirSync(d).sort()) { const f = path.join(d, n), r = rel ? rel + '/' + n : n; if (fs.statSync(f).isDirectory()) walk(f, r); else if (!/^(sw\.js|sw-shell\.js|CNAME|\.nojekyll)$/.test(r) && !r.startsWith('.')) files.push(r); } };
  walk(out, '');
  const h = crypto.createHash('sha1');
  for (const r of files) { h.update(r); h.update(fs.readFileSync(path.join(out, r))); }
  const v = h.digest('hex').slice(0, 12);
  fs.writeFileSync(path.join(out, 'sw-shell.js'), 'self.PULSE_SHELL = ' + JSON.stringify({ v, files: ['./'].concat(files.map((r) => './' + r)) }) + ';\n');
  fs.appendFileSync(path.join(out, 'sw.js'), '\n// shell ' + v + '\n');
  console.log('sw shell', v, files.length, 'files');
}
