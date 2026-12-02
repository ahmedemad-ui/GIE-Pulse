// After `cap add android`: version, signing, Google sign-in client id, icons, status bar colour.
const fs = require('fs'); const path = require('path');
const A = path.join(__dirname, 'android'); const V = process.env.VERSION || '0.0.0';
const code = V.split('.').reduce((a, x) => a * 100 + Number(x || 0), 0);
const g = path.join(A, 'app', 'build.gradle'); let s = fs.readFileSync(g, 'utf8');
s = s.replace(/versionCode \d+/, 'versionCode ' + code).replace(/versionName "[^"]*"/, 'versionName "' + V + '"');
s = s.replace(/buildTypes \{/, `signingConfigs {
        release {
            storeFile file(System.getenv("KEYSTORE_FILE"))
            storePassword System.getenv("KEYSTORE_PASSWORD")
            keyAlias "giepulse"
            keyPassword System.getenv("KEYSTORE_PASSWORD")
        }
    }
    buildTypes {`).replace(/release \{\s*minifyEnabled false/, 'release {\n            signingConfig signingConfigs.release\n            minifyEnabled false');
fs.writeFileSync(g, s);
const strings = path.join(A, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
let x = fs.readFileSync(strings, 'utf8');
if (!/server_client_id/.test(x)) x = x.replace('</resources>', `    <string name="server_client_id">${process.env.WEB_CLIENT_ID}</string>\n</resources>`);
fs.writeFileSync(strings, x);
// launcher icons
const res = path.join(A, 'app', 'src', 'main', 'res');
fs.rmSync(path.join(res, 'mipmap-anydpi-v26'), { recursive: true, force: true });
for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
  const from = path.join(__dirname, 'icons', d + '.png'); const dir = path.join(res, 'mipmap-' + d);
  fs.mkdirSync(dir, { recursive: true });
  for (const n of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) fs.copyFileSync(from, path.join(dir, n));
}
// dark status bar to match the app band
const styles = path.join(res, 'values', 'styles.xml'); let st = fs.readFileSync(styles, 'utf8');
st = st.replace(/(<style name="AppTheme.NoActionBar"[^>]*>)/, '$1\n        <item name="android:statusBarColor">#0E1817</item>\n        <item name="android:navigationBarColor">#0E1817</item>');
fs.writeFileSync(styles, st);
// Pulse Voice: microphone
const man = path.join(A, 'app', 'src', 'main', 'AndroidManifest.xml'); let mf = fs.readFileSync(man, 'utf8');
for (const pm of ['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS']) if (!mf.includes(pm)) mf = mf.replace('</manifest>', `    <uses-permission android:name="${pm}" />\n</manifest>`);
fs.writeFileSync(man, mf);
console.log('android patched', V, code);
