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
// Web copy of the bridge gets the web-only sign-in renewal here, so mobile/bridge.js (Android) stays as it is.
{
  let b = fs.readFileSync(path.join(mob, 'bridge.js'), 'utf8');
  const edit = (from, to) => { if (!b.includes(from)) throw new Error('bridge.js changed, web patch needs updating: ' + from.slice(0, 60)); b = b.replace(from, to); };
  edit("  if (!GA) loadGis().catch(() => {}); // preload so clicking Sign In keeps the browser user-gesture intact for the popup\n",
    "  if (!GA) loadGis().catch(() => {}); // preload so clicking Sign In keeps the browser user-gesture intact for the popup\n" +
    "  // Web: the Google token lasts 1 hour and iPhone Safari blocks a sign-in popup no tap started, so renew on the first tap after 40 minutes.\n" +
    "  let webRenew = null, webQuickFailed = false;\n" +
    "  if (!GA) document.addEventListener('pointerdown', () => {\n" +
    "    if (!T || !T.email || webRenew || Date.now() - T.at < 40 * 60000) return;\n" +
    "    webRenew = webSignIn().catch(() => {}).finally(() => { webRenew = null; });\n" +
    "  }, true);\n");
  edit("      if (Date.now() - T.at < 45 * 60000) return T;\n      try { return await webSignIn(); }",
    "      if (webRenew) { try { await webRenew; } catch (e) { /* fall through */ } }\n      if (Date.now() - T.at < 45 * 60000) return T;\n      try { return await webSignIn(); }");
  edit("        if (!GA) {\n          await webSignIn(true);",
    "        if (!GA) {\n          // Same account again: quick path first (no account picker), the full one on the next tap if that fails.\n" +
    "          if (T && T.email && !webQuickFailed) { try { await webSignIn(false); } catch (e) { webQuickFailed = true; throw e; } } else { await webSignIn(true); webQuickFailed = false; }");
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
