/* Web sign-in that lasts. Web / iPhone only. Kept in its own file, loaded after Code.gs.
   The browser signs in once with Google's code popup; this backend keeps the refresh token
   (script properties, never sent to the browser) and hands the browser a fresh 1-hour Google token whenever it asks,
   so the phone no longer asks to sign in every hour. Off until the script property WEB_CLIENT_SECRET exists. */
var WEB_SESSION_ACTIONS = {
web_code_ready: function () { return { ready: !!webSecret_() }; },
web_code: function (p) {
var t = webToken_({ grant_type: 'authorization_code', code: String(p.code || ''), redirect_uri: p.redirect_uri === 'https://ahmedemad-ui.github.io/GIE-Pulse/' ? p.redirect_uri : 'postmessage' });
var who = verify_(t.access_token);
var props = PropertiesService.getScriptProperties();
if (t.refresh_token) props.setProperty('wrt:' + who.email, t.refresh_token);
if (!props.getProperty('wrt:' + who.email)) return { accessToken: t.access_token, expiresIn: t.expires_in, session: '' };
var session = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
props.setProperty('wss:' + webHash_(session), who.email);
return { accessToken: t.access_token, expiresIn: t.expires_in, session: session, email: who.email, name: who.name, picture: who.picture };
},
web_refresh: function (p) {
var props = PropertiesService.getScriptProperties();
var email = props.getProperty('wss:' + webHash_(String(p.session || '')));
var rt = email && props.getProperty('wrt:' + email);
if (!rt) throw new Error('session_gone');
var t;
try { t = webToken_({ grant_type: 'refresh_token', refresh_token: rt }); } catch (e) {
if (/invalid_grant/.test(String(e.message))) { props.deleteProperty('wrt:' + email); props.deleteProperty('wss:' + webHash_(String(p.session))); throw new Error('session_gone'); }
throw e;
}
var who = verify_(t.access_token);
if (who.email !== email) throw new Error('session_gone');
return { accessToken: t.access_token, expiresIn: t.expires_in };
},
web_signout: function (p) { if (p.session) PropertiesService.getScriptProperties().deleteProperty('wss:' + webHash_(String(p.session))); return true; }
};
function webSecret_() { return PropertiesService.getScriptProperties().getProperty('WEB_CLIENT_SECRET') || ''; }
function webHash_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s)).slice(0, 43); }
function webToken_(params) {
var secret = webSecret_();
if (!secret) throw new Error('code_flow_off');
var id = String(PropertiesService.getScriptProperties().getProperty('WEB_CLIENT_ID') || '359356555489-25l1jcrts47dntsp17h2n0ob0261oa3p.apps.googleusercontent.com');
var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', muteHttpExceptions: true, payload: Object.assign({ client_id: id, client_secret: secret }, params) });
var j = JSON.parse(res.getContentText() || '{}');
if (res.getResponseCode() !== 200 || !j.access_token) throw new Error('google_' + (j.error || res.getResponseCode()));
return j;
}
var doPostMain_ = doPost;
doPost = function (e) {
var body = {};
try { body = JSON.parse(e.postData.contents || '{}'); } catch (x) {}
var fn = Object.prototype.hasOwnProperty.call(WEB_SESSION_ACTIONS, body.action) && WEB_SESSION_ACTIONS[body.action];
if (!fn) return doPostMain_(e);
try { return json_({ ok: true, data: fn(body.payload || {}) }); } catch (err) { return json_({ ok: false, error: String(err.message || err) }); }
};
