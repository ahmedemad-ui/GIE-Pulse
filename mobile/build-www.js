// Copies the desktop renderer into www/ and turns it into the Android app (same screens, same code).
// env: VERSION, BACKEND_URL, WEB_CLIENT_ID
const fs = require('fs'); const path = require('path');
const src = path.join(__dirname, '..', 'src', 'renderer'); const out = path.join(__dirname, 'www');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(src)) if (f !== 'splash.html') fs.cpSync(path.join(src, f), path.join(out, f), { recursive: true }); // fonts/ is a folder
fs.copyFileSync(path.join(__dirname, 'bridge.js'), path.join(out, 'bridge.js'));
fs.copyFileSync(path.join(__dirname, 'mobile.css'), path.join(out, 'mobile.css'));
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'capacitor.config.json'), 'utf8'));
const conf = { version: process.env.VERSION, backend_url: process.env.BACKEND_URL, web_client_id: process.env.WEB_CLIENT_ID, scopes: cfg.plugins.GoogleAuth.scopes };
fs.writeFileSync(path.join(out, 'config.js'), 'window.PULSE_MOBILE = ' + JSON.stringify(conf) + ';\n');
let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; img-src \'self\' https: data:; style-src \'self\' \'unsafe-inline\'; script-src \'self\'; connect-src \'self\' https: wss: capacitor:; media-src \'self\' blob:; frame-src \'self\' data: about:">')
  .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">')
  .replace('<link rel="stylesheet" href="styles.css">', '<link rel="stylesheet" href="styles.css">\n<link rel="stylesheet" href="mobile.css">')
  .replace('<script src="app.js"></script>', '<script src="capacitor.js"></script>\n  <script src="config.js"></script>\n  <script src="bridge.js"></script>\n  <script src="app.js"></script>');
fs.writeFileSync(path.join(out, 'index.html'), html);
cfg.plugins.GoogleAuth.serverClientId = process.env.WEB_CLIENT_ID;
fs.writeFileSync(path.join(__dirname, 'capacitor.config.json'), JSON.stringify(cfg, null, 2));
console.log('www ready', conf.version);
