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
// Pulse Voice: microphone + notifications
const man = path.join(A, 'app', 'src', 'main', 'AndroidManifest.xml'); let mf = fs.readFileSync(man, 'utf8');
for (const pm of ['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS', 'android.permission.POST_NOTIFICATIONS']) if (!mf.includes(pm)) mf = mf.replace('</manifest>', `    <uses-permission android:name="${pm}" />\n</manifest>`);
fs.writeFileSync(man, mf);
// Optional Firebase google-services.json for background FCM push notifications
let hasFcm = false;
if (process.env.GOOGLE_SERVICES_JSON_B64) {
  try {
    const rawGs = process.env.GOOGLE_SERVICES_JSON_B64.trim();
    const gsBuf = rawGs.startsWith('{') ? Buffer.from(rawGs, 'utf8') : Buffer.from(rawGs, 'base64');
    const gsObj = JSON.parse(gsBuf.toString('utf8'));
    if (!gsObj || !gsObj.project_info || !Array.isArray(gsObj.client)) throw new Error('invalid google-services.json');
    fs.writeFileSync(path.join(A, 'app', 'google-services.json'), gsBuf);
    const ag = fs.readFileSync(g, 'utf8');
    if (!ag.includes('com.google.gms.google-services')) fs.writeFileSync(g, ag + "\napply plugin: 'com.google.gms.google-services'\n");
    const rootG = path.join(A, 'build.gradle'); const rg = fs.readFileSync(rootG, 'utf8');
    if (!rg.includes('com.google.gms:google-services')) fs.writeFileSync(rootG, rg.replace(/dependencies\s*\{/, "dependencies {\n        classpath 'com.google.gms:google-services:4.4.2'"));
    hasFcm = true;
    console.log('Firebase google-services.json configured');
  } catch (e) { console.log('google-services skip', e.message); }
}
try {
  const cfgPath = path.join(__dirname, 'www', 'config.js');
  if (fs.existsSync(cfgPath)) {
    const raw = fs.readFileSync(cfgPath, 'utf8').replace(/^window\.PULSE_MOBILE\s*=\s*/, '').replace(/;\s*$/, '');
    const obj = JSON.parse(raw); obj.has_fcm = hasFcm;
    fs.writeFileSync(cfgPath, 'window.PULSE_MOBILE = ' + JSON.stringify(obj) + ';\n');
  }
} catch (e) { console.log('config has_fcm skip', e.message); }
console.log('android patched', V, code);

// ---------- home-screen widget: your load + a mic that opens Pulse Voice ----------
const W = (rel, body) => { const f = path.join(A, 'app', 'src', 'main', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
W('res/drawable/pulse_widget_bg.xml', `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="#0E1817"/><corners android:radius="22dp"/><stroke android:width="1dp" android:color="#3352603A"/>
</shape>`);
W('res/drawable/pulse_widget_mic_bg.xml', `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="oval"><solid android:color="#C9F26A"/></shape>`);
const micPath = 'M12,14a3,3 0,0 0,3 -3V5a3,3 0,0 0,-6 0v6a3,3 0,0 0,3 3zM17.3,11c0,3 -2.5,5.1 -5.3,5.1S6.7,14 6.7,11H5c0,3.4 2.7,6.2 6,6.7V21h2v-3.3c3.3,-0.5 6,-3.3 6,-6.7h-1.7z';
W('res/drawable/pulse_widget_mic.xml', `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
  <path android:fillColor="#0E1817" android:pathData="${micPath}"/></vector>`);
// small white icon for reminder notifications
W('res/drawable/ic_stat_pulse.xml', `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
  <path android:fillColor="#FFFFFFFF" android:pathData="${micPath}"/></vector>`);
W('res/layout/pulse_widget.xml', `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android" android:id="@+id/pw_root" android:layout_width="match_parent" android:layout_height="match_parent"
  android:orientation="horizontal" android:gravity="center_vertical" android:background="@drawable/pulse_widget_bg" android:padding="12dp">
  <ImageView android:id="@+id/pw_mic" android:layout_width="48dp" android:layout_height="48dp" android:background="@drawable/pulse_widget_mic_bg"
    android:src="@drawable/pulse_widget_mic" android:padding="12dp" android:contentDescription="Talk to Pulse"/>
  <LinearLayout android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:orientation="vertical" android:paddingStart="12dp" android:paddingEnd="8dp">
    <TextView android:id="@+id/pw_title" android:layout_width="wrap_content" android:layout_height="wrap_content" android:text="GIE PULSE" android:textColor="#C9F26A" android:textSize="11sp" android:textStyle="bold" android:letterSpacing="0.18"/>
    <TextView android:id="@+id/pw_sub" android:layout_width="wrap_content" android:layout_height="wrap_content" android:text="Talk to Pulse · كلّمني" android:textColor="#ECE9DF" android:textSize="14sp" android:maxLines="1" android:ellipsize="end"/>
  </LinearLayout>
  <TextView android:id="@+id/pw_load" android:layout_width="wrap_content" android:layout_height="wrap_content" android:text="" android:textColor="#C9F26A" android:textSize="26sp" android:textStyle="bold"/>
</LinearLayout>`);
W('res/xml/pulse_widget_info.xml', `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android" android:minWidth="250dp" android:minHeight="56dp"
  android:targetCellWidth="4" android:targetCellHeight="1" android:updatePeriodMillis="1800000" android:initialLayout="@layout/pulse_widget"
  android:resizeMode="horizontal" android:widgetCategory="home_screen" android:description="@string/app_name"/>`);
const J = 'java/xyz/gie/pulse/';
W(J + 'PulseWidget.java', `package xyz.gie.pulse;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class PulseWidget extends AppWidgetProvider {
  @Override
  public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
    for (int id : ids) draw(ctx, mgr, id);
  }

  static void draw(Context ctx, AppWidgetManager mgr, int id) {
    RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.pulse_widget);
    try {
      SharedPreferences sp = ctx.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
      String raw = sp.getString("pulse_widget", null);
      if (raw != null) {
        JSONObject o = new JSONObject(raw);
        int load = o.optInt("load", -1);
        String name = o.optString("name", "");
        if (load >= 0) {
          v.setTextViewText(R.id.pw_load, load + "%");
          v.setTextColor(R.id.pw_load, Color.parseColor(load > 100 ? "#E0533D" : load >= 85 ? "#F5C85F" : "#C9F26A"));
          v.setTextViewText(R.id.pw_sub, (name.isEmpty() ? "" : name + " · ") + "your week");
        } else {
          v.setTextViewText(R.id.pw_load, "");
          v.setTextViewText(R.id.pw_sub, "Talk to Pulse · كلّمني");
        }
      }
    } catch (Exception e) { /* first run: defaults */ }
    int f = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    Intent open = new Intent(ctx, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
    v.setOnClickPendingIntent(R.id.pw_root, PendingIntent.getActivity(ctx, 1, open, f));
    Intent voice = new Intent(ctx, MainActivity.class).setAction(MainActivity.VOICE);
    v.setOnClickPendingIntent(R.id.pw_mic, PendingIntent.getActivity(ctx, 2, voice, f));
    mgr.updateAppWidget(id, v);
  }

  static void refreshAll(Context ctx) {
    AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
    int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, PulseWidget.class));
    for (int id : ids) draw(ctx, mgr, id);
  }
}
`);
W(J + 'MainActivity.java', `package xyz.gie.pulse;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  static final String VOICE = "xyz.gie.pulse.VOICE";
  private boolean wantVoice = false;
  private int tap = 0;

  @Override
  public void onCreate(Bundle state) {
    super.onCreate(state);
    check(getIntent());
    try {
      if (getBridge() != null && getBridge().getWebView() != null) {
        getBridge().getWebView().addJavascriptInterface(new Object() {
          @android.webkit.JavascriptInterface
          public boolean fcmReady() {
            try {
              int resId = getResources().getIdentifier("google_app_id", "string", getPackageName());
              if (resId == 0) return false;
              Class<?> cls = Class.forName("com.google.firebase.FirebaseApp");
              Object apps = cls.getMethod("getApps", android.content.Context.class).invoke(null, MainActivity.this);
              return apps instanceof java.util.List && !((java.util.List<?>) apps).isEmpty();
            } catch (Throwable t) {
              return false;
            }
          }
        }, "PulseNative");
      }
    } catch (Throwable t) { /* ignore */ }
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    check(intent);
  }

  private void check(Intent i) {
    if (i != null && VOICE.equals(i.getAction())) { wantVoice = true; i.setAction(Intent.ACTION_MAIN); }
  }

  @Override
  public void onResume() {
    super.onResume();
    if (!wantVoice || getBridge() == null) return;
    wantVoice = false;
    final WebView wv = getBridge().getWebView();
    final int n = ++tap;
    // the page may still be loading on a cold start: try a few times, run once
    final String js = "if(window.__pvLast!==" + n + "){if(window.__pulseVoiceFromWidget){window.__pvLast=" + n + ";window.__pulseVoiceFromWidget();}}";
    for (int ms : new int[] { 700, 2000, 4500, 8000 }) wv.postDelayed(() -> wv.evaluateJavascript(js, null), ms);
  }

  @Override
  public void onPause() {
    super.onPause();
    try { PulseWidget.refreshAll(this); } catch (Exception e) { /* no widget */ }
  }
}
`);
let mf2 = fs.readFileSync(man, 'utf8');
if (!/PulseWidget/.test(mf2)) mf2 = mf2.replace('</application>', `    <receiver android:name=".PulseWidget" android:exported="false" android:label="GIE Pulse">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/pulse_widget_info" />
        </receiver>
    </application>`);
fs.writeFileSync(man, mf2);
console.log('widget added');

// ---------- Google sign-in plugin: real token refresh on Android ----------
// The plugin's refresh() returned the OLD id token (getLastSignedInAccount) and an access token for "profile email" only,
// so after ~1 hour every backend call failed (bad_token → shown as "offline") and Gmail/Calendar/Chat lost their scopes.
// Now: refresh() asks Google silently for a fresh account (new id token), and the access token carries all the app's scopes.
(() => {
  const ga = path.join(__dirname, 'node_modules', '@codetrix-studio', 'capacitor-google-auth', 'android', 'src', 'main', 'java', 'com', 'codetrixstudio', 'capacitor', 'GoogleAuth', 'GoogleAuth.java');
  if (!fs.existsSync(ga)) { console.log('google-auth patch: plugin source not found', ga); return; }
  let j = fs.readFileSync(ga, 'utf8');
  if (j.includes('gpFreshAccount')) { console.log('google-auth patch: already applied'); return; }
  const scopes = require('./capacitor.config.json').plugins.GoogleAuth.scopes.join(' ');
  const n1 = (j.match(/"oauth2:profile email"/g) || []).length;
  j = j.replace(/"oauth2:profile email"/g, JSON.stringify('oauth2:' + scopes));
  const n2 = (j.match(/GoogleSignIn\.getLastSignedInAccount\(getContext\(\)\)/g) || []).length;
  j = j.replace(/GoogleSignIn\.getLastSignedInAccount\(getContext\(\)\)/g, 'gpFreshAccount()');
  const helper = `
    // GIE Pulse: a fresh account (new id token) without any screen; falls back to the last one.
    private GoogleSignInAccount gpFreshAccount() {
        try {
            if (googleSignInClient != null) return com.google.android.gms.tasks.Tasks.await(googleSignInClient.silentSignIn(), 20, java.util.concurrent.TimeUnit.SECONDS);
        } catch (Throwable e) { /* use the last account */ }
        return GoogleSignIn.getLastSignedInAccount(getContext());
    }
}
`;
  const end = j.lastIndexOf('}');
  j = j.slice(0, end) + helper.slice(0, -2) + '\n}\n';
  fs.writeFileSync(ga, j);
  console.log('google-auth patch: scopes in getAuthToken ×' + n1 + ', fresh account ×' + n2);
})();
