// Google sign-in (loopback + PKCE) and Google API calls. Runs in the main process.
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { app, shell, safeStorage } = require('electron');

// { client_id, client_secret, backend_url } — written by CI from repo secrets (local: copy oauth.example.json)
let cfg;
try { cfg = require('./oauth.json'); } catch (e) { cfg = { client_id: '', client_secret: '', backend_url: '' }; }
const ALLOWED_DOMAINS = ['gie.xyz', 'gie.ae', 'dsqr.xyz'];
const SCOPES = [
  'openid', 'email', 'profile',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly', // Pulse Voice: "إيه أهم الإيميلات؟" / who mentioned me in a Doc or Sheet
  'https://www.googleapis.com/auth/drive', // upload task files + check/fix who can edit a linked Doc/Sheet/Slides (internal app)
  // email suggestions while typing an address (like Gmail): your contacts, people you emailed, and the company directory
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/contacts.other.readonly',
  'https://www.googleapis.com/auth/directory.readonly',
  // daily check-in / check-out posted to the team's Google Chat space, from your own account
  'https://www.googleapis.com/auth/chat.messages.create',
  // Pulse Voice: "إيه آخر حاجة اتقالت في الجروب؟" — read the Chat spaces you are in (read only)
  'https://www.googleapis.com/auth/chat.messages.readonly',
  'https://www.googleapis.com/auth/chat.spaces.readonly'
];
const CHAT_SCOPES = ['https://www.googleapis.com/auth/chat.messages.create', 'https://www.googleapis.com/auth/chat.messages.readonly', 'https://www.googleapis.com/auth/chat.spaces.readonly'];

// Every Google API call goes through this. If Google says the access token is no longer valid (401 —
// e.g. the sign-in was revoked by another app using the same Google client), get a NEW token right away
// and try once more, instead of reusing the dead token until it expires. If Google refuses the refresh too,
// the error says "signin_needed" so the app and Pulse Voice ask for "Sign in again" (never "no permission").
const _fetch = global.fetch;
async function fetch(url, opts = {}) {
  const h = opts.headers || {};
  const bearer = typeof h.Authorization === 'string' && h.Authorization.startsWith('Bearer ');
  let r = await _fetch(url, opts);
  if (r.status !== 401 || !bearer || !tokens || !tokens.refresh_token) return r;
  tokens.expires_at = 0;
  let t;
  try { t = await freshTokens(); } catch (e) { throw new Error('signin_needed: ' + (e.message || 'google')); }
  r = await _fetch(url, { ...opts, headers: { ...h, Authorization: 'Bearer ' + t.access_token } });
  if (r.status === 401) { tokens = null; save(); throw new Error('signin_needed: Google refused the sign-in'); }
  return r;
}

let tokens = null; // { access_token, refresh_token, id_token, expires_at, email, name }

const tokenFile = () => path.join(app.getPath('userData'), 'session.bin');
function save() {
  if (!tokens) { try { fs.unlinkSync(tokenFile()); } catch {} return; }
  const raw = JSON.stringify(tokens);
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(raw) : Buffer.from(raw);
  fs.writeFileSync(tokenFile(), data);
}
function load() {
  try {
    const buf = fs.readFileSync(tokenFile());
    tokens = JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString());
  } catch { tokens = null; }
}

const b64url = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function decodeJwt(jwt) {
  try { return JSON.parse(Buffer.from(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString()); } catch { return {}; }
}
const domainOk = (email) => ALLOWED_DOMAINS.includes(String(email || '').split('@')[1]?.toLowerCase());

async function tokenRequest(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cfg.client_id, client_secret: cfg.client_secret, ...params })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Google no longer accepts this sign-in (revoked, expired, password changed, or the OAuth client changed):
    // forget it and say so plainly, so the app shows "Sign in again" — never "No internet".
    if (/^(invalid_grant|invalid_client|unauthorized_client|deleted_client)$/.test(json.error || '') && params.grant_type === 'refresh_token') {
      tokens = null; save();
      throw new Error('signin_needed: ' + (json.error_description || json.error));
    }
    throw new Error(json.error_description || json.error || 'token_error');
  }
  return json;
}

function applyTokenResponse(t) {
  const claims = t.id_token ? decodeJwt(t.id_token) : {};
  tokens = {
    ...tokens,
    access_token: t.access_token,
    refresh_token: t.refresh_token || tokens?.refresh_token,
    id_token: t.id_token || tokens?.id_token,
    expires_at: Date.now() + (t.expires_in - 60) * 1000,
    email: claims.email || tokens?.email,
    name: claims.name || tokens?.name,
    picture: claims.picture || tokens?.picture,
    scope: t.scope || tokens?.scope || ''
  };
}

async function freshTokens() {
  if (!tokens) load();
  if (!tokens?.refresh_token) throw new Error('not_signed_in');
  if (Date.now() < tokens.expires_at) return tokens;
  applyTokenResponse(await tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token }));
  save();
  return tokens;
}

function signIn() {
  return new Promise((resolve, reject) => {
    const verifier = b64url(crypto.randomBytes(32));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname !== '/callback') { res.writeHead(404); return res.end(); }
      const done = (ok, msg) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<html><body style="font-family:sans-serif;background:#F3F1EC;color:#17171B;display:flex;align-items:center;justify-content:center;height:100vh"><div><h2>${ok ? 'You are signed in to GIE Pulse.' : 'Sign-in failed'}</h2><p>${msg}</p></div></body></html>`);
        server.close();
      };
      try {
        if (url.searchParams.get('state') !== state) throw new Error('state_mismatch');
        const code = url.searchParams.get('code');
        if (!code) throw new Error(url.searchParams.get('error') || 'no_code');
        const port = server.address().port;
        const t = await tokenRequest({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: `http://127.0.0.1:${port}/callback` });
        const claims = decodeJwt(t.id_token);
        if (!claims.email_verified || !domainOk(claims.email)) {
          tokens = null; save();
          done(false, 'Only @gie.xyz, @gie.ae and @dsqr.xyz accounts can use GIE Pulse.');
          return reject(new Error('domain_not_allowed'));
        }
        tokens = null; applyTokenResponse(t); save();
        done(true, 'You can close this tab and go back to the app.');
        resolve(status());
      } catch (e) { done(false, e.message); reject(e); }
    });
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      auth.search = new URLSearchParams({
        client_id: cfg.client_id, redirect_uri: `http://127.0.0.1:${port}/callback`, response_type: 'code',
        scope: SCOPES.join(' '), code_challenge: challenge, code_challenge_method: 'S256', state,
        access_type: 'offline', prompt: 'consent', hd: '*'
      }).toString();
      shell.openExternal(auth.toString());
    });
    setTimeout(() => { try { server.close(); } catch {} reject(new Error('timeout')); }, 5 * 60 * 1000);
  });
}

function status() {
  if (!tokens) load();
  return tokens ? { signedIn: true, email: tokens.email, name: tokens.name, picture: tokens.picture } : { signedIn: false };
}

async function signOut() {
  // Only forget the sign-in on this device. Never call Google's /revoke: revoking one token ends the WHOLE grant
  // for this OAuth client — every other app or device signed in with the same client (another GIE app, the same
  // app on a second computer) would lose its sign-in too ("Token has been expired or revoked").
  tokens = null; save();
  return { signedIn: false };
}

// Apps Script backend: every request carries the Google ID token.
// Reads are retried quietly (Google sometimes answers a busy moment with an error page instead of JSON).
const SAFE_READS = ['load', 'getDashboard', 'reportData', 'leaveRequests', 'loadAll', 'marsadSummary', 'marsadDetails'];
async function callBackend(action, payload = {}) {
  const t = await freshTokens();
  if (!t.id_token || decodeJwt(t.id_token).exp * 1000 < Date.now() + 60000) {
    applyTokenResponse(await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token })); save();
  }
  const tries = SAFE_READS.includes(action) ? 3 : 1;
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(cfg.backend_url, {
        method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ idToken: tokens.id_token, action, payload })
      });
      const text = await res.text();
      let json; try { json = JSON.parse(text); } catch (e) { throw Object.assign(new Error('busy'), { retry: true }); }
      if (!json.ok) throw Object.assign(new Error(json.error || 'backend_error'), { retry: /timed out|Service|busy|Exceeded|try again/i.test(json.error || '') });
      return json.data;
    } catch (e) {
      last = e;
      if (i < tries - 1 && (e.retry || e.name === 'TypeError')) { await new Promise((r) => setTimeout(r, 700 * (i + 1) * (i + 1))); continue; }
      throw e;
    }
  }
  throw last;
}

// Email suggestions (like Gmail): contacts + people you emailed + company directory. -> [{ name, email }]
const CONTACT_SCOPES = ['https://www.googleapis.com/auth/contacts.other.readonly'];
let warmed = false;
async function contactsSearch(q) {
  const t = await freshTokens();
  if (t.scope && !CONTACT_SCOPES.every((x) => t.scope.split(' ').includes(x))) throw new Error('needs_contacts');
  const auth = { Authorization: 'Bearer ' + t.access_token };
  const get = async (url) => { const r = await fetch(url, { headers: auth }); const j = await r.json().catch(() => ({})); if (r.status === 403 && /scope|insufficient/i.test(JSON.stringify(j))) throw new Error('needs_contacts'); return r.ok ? j : {}; };
  const query = encodeURIComponent(String(q || '').trim());
  if (!warmed) { // Google asks for one empty search first to warm its cache
    warmed = true;
    await Promise.all([get('https://people.googleapis.com/v1/otherContacts:search?query=&readMask=names,emailAddresses'), get('https://people.googleapis.com/v1/people:searchContacts?query=&readMask=names,emailAddresses')]).catch(() => {});
  }
  if (!query) return [];
  const [other, mine, dir] = await Promise.all([
    get(`https://people.googleapis.com/v1/otherContacts:search?query=${query}&readMask=names,emailAddresses&pageSize=15`).catch(() => ({})),
    get(`https://people.googleapis.com/v1/people:searchContacts?query=${query}&readMask=names,emailAddresses&pageSize=15`).catch(() => ({})),
    get(`https://people.googleapis.com/v1/people:searchDirectoryPeople?query=${query}&readMask=names,emailAddresses&sources=DIRECTORY_SOURCE_TYPE_DOMAIN_PROFILE&sources=DIRECTORY_SOURCE_TYPE_DOMAIN_CONTACT&pageSize=15`).catch(() => ({}))
  ]);
  const out = []; const seen = new Set();
  const add = (p) => { const name = (p.names && p.names[0] && p.names[0].displayName) || ''; (p.emailAddresses || []).forEach((e) => { const em = String(e.value || '').toLowerCase(); if (em && !seen.has(em)) { seen.add(em); out.push({ name, email: em }); } }); };
  [mine.results, dir.people && dir.people.map((p) => ({ person: p })), other.results].forEach((list) => (list || []).forEach((r) => add(r.person || {})));
  return out.slice(0, 12);
}

// Calendar: only time + duration, accepted/organized, not private, overlaps merged.
async function calendarEvents(fromIso, toIso) {
  const t = await freshTokens();
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.search = new URLSearchParams({ timeMin: fromIso, timeMax: toIso, singleEvents: 'true', orderBy: 'startTime', maxResults: '500',
    fields: 'items(id,summary,start,end,visibility,eventType,transparency,recurringEventId,organizer/self,attendees(self,responseStatus),hangoutLink,htmlLink,location,conferenceData(entryPoints(entryPointType,uri)))' }).toString();
  const res = await fetch(url, { headers: { Authorization: 'Bearer ' + t.access_token } });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || 'calendar_error');
  const counted = (json.items || []).filter((e) => {
    if (!e.start?.dateTime || !e.end?.dateTime) return false;          // skip all-day
    if (e.visibility === 'private' || e.eventType === 'outOfOffice' || e.eventType === 'focusTime') return false;
    const me = (e.attendees || []).find((a) => a.self);
    if (me) return me.responseStatus === 'accepted';
    return !!e.organizer?.self;                                         // created by me, no attendees list
  }).map((e) => {
    const video = e.hangoutLink || (e.conferenceData?.entryPoints || []).find((p) => p.entryPointType === 'video')?.uri || (/^https:\/\//.test(e.location || '') ? e.location : '');
    return { id: e.id, title: e.summary || '', start: e.start.dateTime, end: e.end.dateTime, recurring: !!e.recurringEventId, join: video || '', open: e.htmlLink || '' };
  });
  // merge overlaps so parallel meetings count once
  const merged = (list) => {
    const spans = list.map((e) => [Date.parse(e.start), Date.parse(e.end)]).sort((a, b) => a[0] - b[0]);
    let minutes = 0, cur = null;
    for (const s of spans) {
      if (!cur || s[0] > cur[1]) { if (cur) minutes += (cur[1] - cur[0]) / 60000; cur = [...s]; }
      else cur[1] = Math.max(cur[1], s[1]);
    }
    if (cur) minutes += (cur[1] - cur[0]) / 60000;
    return Math.round(minutes / 6) / 10;
  };
  // titles and links are shown only on this computer; the backend receives time + duration totals only
  return { events: counted, totalHours: merged(counted), recurringHours: merged(counted.filter((e) => e.recurring)) };
}

// Pulse Voice "اجتماعاتي": full details for the user's own ears (title, what it is about, time, who, where, link). Not sent to the backend.
async function calendarDetails(fromIso, toIso) {
  const t = await freshTokens();
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.search = new URLSearchParams({ timeMin: fromIso, timeMax: toIso, singleEvents: 'true', orderBy: 'startTime', maxResults: '100', fields: 'items(summary,description,location,start,end,visibility,eventType,recurringEventId,organizer(self,email,displayName),attendees(self,email,displayName,responseStatus,resource),hangoutLink,conferenceData(entryPoints(entryPointType,uri)))' }).toString();
  const res = await fetch(url, { headers: { Authorization: 'Bearer ' + t.access_token } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j.error && j.error.message) || 'calendar_error');
  return (j.items || []).filter((e) => e.start && e.end && e.eventType !== 'outOfOffice' && e.eventType !== 'focusTime' && e.eventType !== 'workingLocation' && !((e.attendees || []).find((a) => a.self && a.responseStatus === 'declined')))
    .map((e) => {
      const me = (e.attendees || []).find((a) => a.self) || {};
      const people = (e.attendees || []).filter((a) => !a.self && !a.resource).map((a) => a.displayName || String(a.email || '').split('@')[0]);
      const video = e.hangoutLink || ((e.conferenceData && e.conferenceData.entryPoints) || []).filter((p) => p.entryPointType === 'video').map((p) => p.uri)[0] || '';
      const about = String(e.description || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/https?:\/\/\S+/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 400);
      return { title: e.summary || '(no title)', start: e.start.dateTime || e.start.date, end: e.end.dateTime || e.end.date, all_day: !e.start.dateTime,
        about, where: (e.location && !/^https?:/.test(e.location)) ? e.location : '', online: !!video, join: video,
        organizer: (e.organizer && (e.organizer.self ? 'me' : (e.organizer.displayName || e.organizer.email))) || '', people: people.slice(0, 10), people_count: people.length,
        my_answer: me.responseStatus || (e.organizer && e.organizer.self ? 'organizer' : ''), recurring: !!e.recurringEventId, private: e.visibility === 'private' };
    });
}

async function calendarCreate({ title, startIso, endIso, location, online, attendees, description, meEmail }) {
  const t = await freshTokens();
  let targetCalId = 'primary';
  let locText = location ? String(location) : '';
  const attList = (attendees || []).filter(Boolean);
  if (!online && locText) {
    try {
      const lr = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer', { headers: { Authorization: 'Bearer ' + t.access_token } });
      if (lr.ok) {
        const lj = await lr.json().catch(() => ({}));
        const words = locText.toLowerCase().replace(/\b(meeting|room)\b/g, '').trim().split(/\s+/).filter((w) => w.length > 1);
        const match = (lj.items || []).find((c) => {
          const s = String(c.summary || '').toLowerCase();
          return s === locText.toLowerCase() || (words.length && words.every((w) => s.includes(w)));
        });
        if (match && match.id) {
          targetCalId = match.id;
          locText = match.summary || locText;
          if (meEmail && !attList.includes(meEmail)) attList.push(meEmail);
        }
      }
    } catch (e) { /* fall back to primary */ }
  }
  const body = {
    summary: String(title || 'Team meeting').trim(),
    description: String(description || '').trim(),
    start: { dateTime: startIso, timeZone: 'Africa/Cairo' },
    end: { dateTime: endIso, timeZone: 'Africa/Cairo' },
    attendees: attList.map((email) => ({ email }))
  };
  body.conferenceData = { createRequest: { requestId: 'gp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), conferenceSolutionKey: { type: 'hangoutsMeet' } } };
  if (!online && locText) {
    body.location = locText;
  }
  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(targetCalId) + '/events?conferenceDataVersion=1&sendUpdates=all', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + t.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const j = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) throw new Error('needs_calendar_write');
  if (!res.ok) throw new Error((j.error && j.error.message) || 'calendar_create_error');
  const meetLink = j.hangoutLink || (((j.conferenceData && j.conferenceData.entryPoints) || []).find((p) => p.entryPointType === 'video') || {}).uri || '';
  return { id: j.id, title: j.summary, htmlLink: j.htmlLink || '', meetLink, start: (j.start && j.start.dateTime) || startIso, end: (j.end && j.end.dateTime) || endIso, location: j.location || '' };
}

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
async function driveApi() {
  const t = await freshTokens();
  if (t.scope && !t.scope.split(' ').includes(DRIVE_SCOPE)) throw new Error('needs_drive');
  const auth = { Authorization: 'Bearer ' + t.access_token };
  const api = async (url, opts = {}) => { const r = await fetch(url, { ...opts, headers: { ...auth, ...(opts.headers || {}) } }); const j = await r.json().catch(() => ({})); if (r.status === 403 && /scope|insufficient/i.test(JSON.stringify(j))) throw new Error('needs_drive'); if (!r.ok) throw new Error(j.error?.message || 'drive_error'); return j; };
  return { t, api };
}
// Google Docs / Sheets / Slides / Drive file id from a link
function driveId(url) {
  const m = String(url).match(/\/d\/([a-zA-Z0-9_-]{20,})/) || String(url).match(/[?&]id=([a-zA-Z0-9_-]{20,})/);
  return m ? m[1] : null;
}
const EDIT_ROLES = ['writer', 'fileOrganizer', 'organizer', 'owner'];
// Can `email` edit the file behind `url`? -> { id, name, canEdit, currentRole, canShare }
async function driveCheck({ url, email }) {
  const id = driveId(url); if (!id) return { id: null };
  const { api } = await driveApi();
  const f = await api(`https://www.googleapis.com/drive/v3/files/${id}?supportsAllDrives=true&fields=name,mimeType,capabilities(canShare)`);
  let perms = [];
  try { perms = (await api(`https://www.googleapis.com/drive/v3/files/${id}/permissions?supportsAllDrives=true&fields=permissions(type,role,emailAddress,domain)`)).permissions || []; } catch (e) { /* not allowed to read sharing */ }
  const e = String(email || '').toLowerCase(); const dom = e.split('@')[1];
  const match = perms.filter((p) => (p.type === 'user' && String(p.emailAddress).toLowerCase() === e) || (p.type === 'domain' && p.domain === dom) || p.type === 'anyone');
  const best = match.some((p) => EDIT_ROLES.includes(p.role)) ? 'editor' : match.some((p) => p.role === 'commenter') ? 'commenter' : match.length ? 'viewer' : 'none';
  return { id, name: f.name, canEdit: best === 'editor', currentRole: best, canShare: !!f.capabilities?.canShare };
}
async function driveGrant({ url, email, role }) {
  const id = driveId(url); if (!id) throw new Error('not_a_drive_link');
  const { api } = await driveApi();
  await api(`https://www.googleapis.com/drive/v3/files/${id}/permissions?supportsAllDrives=true&sendNotificationEmail=false`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'user', role: role === 'reader' ? 'reader' : 'writer', emailAddress: email }) });
  return true;
}

// Task files: uploaded to the PM's OWN Drive (My Drive, no special folder — they can move it anywhere), then shared with the assignee (+ the PM's domain with the link).
// access: 'view' | 'edit'
async function driveUpload({ name, mime, base64, access, shareWith }) {
  const { t, api } = await driveApi();
  const boundary = 'gp_' + crypto.randomBytes(8).toString('hex');
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name })}\r\n--${boundary}\r\nContent-Type: ${mime || 'application/octet-stream'}\r\n\r\n`),
    Buffer.from(base64, 'base64'), Buffer.from(`\r\n--${boundary}--`)
  ]);
  const file = await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body });
  if (access === 'private') return { type: 'file', name: file.name, url: file.webViewLink, access: 'private', shared: false }; // only the person who made it (e.g. their evaluation sheet)
  const role = access === 'edit' ? 'writer' : 'reader';
  const share = async (perm) => { try { await api(`https://www.googleapis.com/drive/v3/files/${file.id}/permissions?sendNotificationEmail=false`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(perm) }); return true; } catch (e) { return false; } };
  const domain = String(t.email).split('@')[1];
  const okDomain = await share({ type: 'domain', role, domain, allowFileDiscovery: false });
  const okUsers = [];
  for (const e of (shareWith || []).filter(Boolean)) if (await share({ type: 'user', role, emailAddress: e })) okUsers.push(e);
  return { type: 'file', name: file.name, url: file.webViewLink, access: access === 'edit' ? 'edit' : 'view', shared: okDomain || okUsers.length > 0 };
}

// Gmail send: { to, cc?, subject, html, pdfBase64?, pdfName? } — goes from the signed-in person's own Gmail, written as a normal email.
// Pulse Voice: read a Google Doc / Sheet / Slides as text (or a Word/Excel/CSV file kept in Drive as raw bytes).
const GEXPORT = { 'application/vnd.google-apps.document': 'text/plain', 'application/vnd.google-apps.spreadsheet': 'text/csv', 'application/vnd.google-apps.presentation': 'text/plain' };
async function driveRead({ url }) {
  const id = driveId(url); if (!id) throw new Error('not_a_drive_link');
  const { t, api } = await driveApi();
  const f = await api(`https://www.googleapis.com/drive/v3/files/${id}?supportsAllDrives=true&fields=name,mimeType,size`);
  const auth = { Authorization: 'Bearer ' + t.access_token };
  if (GEXPORT[f.mimeType]) {
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=${encodeURIComponent(GEXPORT[f.mimeType])}`, { headers: auth });
    if (!r.ok) throw new Error('drive_export_failed');
    return { name: f.name, mime: f.mimeType, text: (await r.text()).slice(0, 120000) };
  }
  if (Number(f.size || 0) > 15 * 1024 * 1024) throw new Error('file_too_big');
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`, { headers: auth });
  if (!r.ok) throw new Error('drive_download_failed');
  return { name: f.name, mime: f.mimeType, base64: Buffer.from(await r.arrayBuffer()).toString('base64') };
}

// Pulse Voice: the newest mail that matters (sender, subject, a short snippet) — read only, nothing is changed.
const GMAIL_READ = 'https://www.googleapis.com/auth/gmail.readonly';
async function gmailList({ q, max }) {
  const t = await freshTokens();
  if (t.scope && !t.scope.split(' ').includes(GMAIL_READ)) throw new Error('needs_gmail');
  const h = { Authorization: 'Bearer ' + t.access_token };
  const get = async (u) => { const r = await fetch(u, { headers: h }); const j = await r.json().catch(() => ({})); if (r.status === 403 && /scope|insufficient/i.test(JSON.stringify(j))) throw new Error('needs_gmail'); if (!r.ok) throw new Error(j.error?.message || 'gmail_error'); return j; };
  const list = await get(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${Math.min(Number(max) || 15, 25)}&q=${encodeURIComponent(q || 'is:unread newer_than:2d')}`);
  const msgs = await Promise.all((list.messages || []).map((m) => get(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Date`).catch(() => null)));
  return msgs.filter(Boolean).map((m) => { const hd = (n) => ((m.payload && m.payload.headers) || []).find((x) => x.name === n)?.value || ''; return { id: m.id, thread: m.threadId, from: hd('From'), to: hd('To'), cc: hd('Cc'), subject: hd('Subject'), date: hd('Date'), snippet: m.snippet || '', unread: (m.labelIds || []).includes('UNREAD'), important: (m.labelIds || []).includes('IMPORTANT'), starred: (m.labelIds || []).includes('STARRED') }; });
}

// Pulse Voice replies: who is on the newest message of a thread, so a reply goes back to the real people, inside the same thread.
// Plain text of a Gmail message: text/plain when there is one, else the HTML with tags stripped; quoted history cut off.
function mailText(p) {
  const find = (x, type) => { if (!x) return ''; if (x.mimeType === type && x.body && x.body.data) return Buffer.from(x.body.data, 'base64').toString('utf8'); for (const c of x.parts || []) { const v = find(c, type); if (v) return v; } return ''; };
  let s = find(p, 'text/plain');
  if (!s) s = find(p, 'text/html').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&quot;/g, "'");
  return s.split(/\n(?:On .{5,200}wrote:|-----Original Message-----|From: .+\nSent: )/)[0].replace(/\n{3,}/g, '\n\n').trim();
}

async function gmailThread({ thread, full }) {
  const t = await freshTokens();
  if (t.scope && !t.scope.split(' ').includes(GMAIL_READ)) throw new Error('needs_gmail');
  const hs = ['From', 'To', 'Cc', 'Reply-To', 'Subject', 'Message-ID', 'References', 'Date'].map((n) => 'metadataHeaders=' + n).join('&');
  const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(thread)}?format=${full ? 'full' : 'metadata&' + hs}`, { headers: { Authorization: 'Bearer ' + t.access_token } });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error?.message || 'gmail_error');
  const msgs = (j.messages || []).map((m) => { const hd = (n) => ((m.payload && m.payload.headers) || []).find((x) => x.name.toLowerCase() === n.toLowerCase())?.value || ''; return { from: hd('From'), to: hd('To'), cc: hd('Cc'), replyTo: hd('Reply-To'), subject: hd('Subject'), messageId: hd('Message-ID'), references: hd('References'), date: hd('Date'), snippet: m.snippet || '', sent: (m.labelIds || []).includes('SENT'), body: full ? mailText(m.payload).slice(0, 6000) : undefined }; });
  return { thread: j.id, me: t.email, messages: msgs };
}

// The person's own Gmail signature, exactly as their hand-written mail ends.
// 1) the signature block of their newest mail written in Gmail itself (catches the new multi-signature setup,
//    where the API's sendAs.signature can be empty or an old one); Pulse's own mails are skipped.
// 2) Settings → Signature of the address the mail goes out from (sendAs). 3) nothing → the app's sign-off.
let sigCache = null;
function sigBlock(html) {
  const m = /<div\s+dir="(?:ltr|rtl|auto)"\s+class="gmail_signature"[^>]*>/i.exec(html || ''); if (!m) return '';
  let i = m.index + m[0].length, depth = 1; const re = /<\/?div\b[^>]*>/gi; re.lastIndex = i;
  for (let t; (t = re.exec(html));) { depth += t[0][1] === '/' ? -1 : 1; if (!depth) return html.slice(m.index, t.index + t[0].length); }
  return '';
}
async function sentSignature(t) {
  const h = { Authorization: 'Bearer ' + t.access_token };
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=12&q=' + encodeURIComponent('in:sent newer_than:120d'), { headers: h });
  const j = await r.json().catch(() => ({})); if (!r.ok) return '';
  for (const m of j.messages || []) {
    const r2 = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=full`, { headers: h }); if (!r2.ok) continue;
    const x = await r2.json().catch(() => ({})); const p = x.payload || {};
    if ((p.headers || []).some((y) => /^x-gie-pulse$/i.test(y.name))) continue; // sent by Pulse
    const find = (q) => { if (!q) return ''; if (q.mimeType === 'text/html' && q.body && q.body.data) return Buffer.from(q.body.data, 'base64').toString('utf8'); for (const c of q.parts || []) { const v = find(c); if (v) return v; } return ''; };
    const html = find(p).split(/<div class="gmail_quote/i)[0]; // only their own text, not the quoted history
    const sig = sigBlock(html); if (sig && sig.replace(/<[^>]+>|&nbsp;|\s/g, '')) return sig;
  }
  return '';
}
async function gmailSignature() {
  const t = await freshTokens();
  if (sigCache && sigCache.email === t.email && Date.now() - sigCache.at < 30 * 60000) return sigCache.html;
  let html = await sentSignature(t).catch(() => '');
  if (!html) {
    const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/settings/sendAs', { headers: { Authorization: 'Bearer ' + t.access_token } });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error?.message || 'gmail_error');
    const list = j.sendAs || []; const em = String(t.email || '').toLowerCase();
    const me = list.find((x) => String(x.sendAsEmail).toLowerCase() === em && x.signature) || list.find((x) => x.isPrimary && x.signature) || list.find((x) => x.isDefault && x.signature) || list.find((x) => x.signature) || {};
    html = me.signature || '';
  }
  sigCache = { at: Date.now(), email: t.email, html };
  return html;
}

async function sendMail({ to, cc, subject, html, pdfBase64, pdfName, threadId, inReplyTo, references }) {
  const t = await freshTokens();
  const boundary = 'gp_' + crypto.randomBytes(8).toString('hex');
  const from = t.name ? `=?UTF-8?B?${Buffer.from(t.name).toString('base64')}?= <${t.email}>` : t.email;
  const parts = [
    `From: ${from}`, `To: ${to}`, 'X-GIE-Pulse: 1'].concat(cc ? [`Cc: ${cc}`] : []).concat(inReplyTo ? [`In-Reply-To: ${inReplyTo}`, `References: ${(references ? references + ' ' : '') + inReplyTo}`] : []).concat([`Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`, 'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`, '',
    `--${boundary}`, 'Content-Type: text/html; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', Buffer.from(html).toString('base64')
  ]);
  if (pdfBase64) parts.push(`--${boundary}`, `Content-Type: application/pdf; name="${pdfName || 'report.pdf'}"`, 'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${pdfName || 'report.pdf'}"`, '', pdfBase64);
  parts.push(`--${boundary}--`);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST', headers: { Authorization: 'Bearer ' + t.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({ raw: b64url(Buffer.from(parts.join('\r\n'))) }, threadId ? { threadId } : {}))
  });
  if (!res.ok) throw new Error((await res.json()).error?.message || 'gmail_error');
  return true;
}

// Google Chat, as the signed-in person. Chat shows their name, with the app's name next to it (Google always adds that).
async function chatFetch(url, opts = {}) {
  const t = await freshTokens();
  if (t.scope && !CHAT_SCOPES.every((x) => t.scope.split(' ').includes(x))) throw new Error('needs_chat');
  const r = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + t.access_token, ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if ((r.status === 403 || r.status === 401) && /scope|insufficient|PERMISSION/i.test(JSON.stringify(j))) throw new Error('needs_chat');
  if (!r.ok) throw new Error((j.error && j.error.message) || 'chat_error');
  return j;
}
// { space: 'spaces/XXXX', text, thread?: 'spaces/X/threads/Y' } — with a thread it replies inside it
async function chatSend({ space, text, thread }) {
  const q = thread ? '?messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD' : '';
  const j = await chatFetch('https://chat.googleapis.com/v1/' + space + '/messages' + q, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ text }, thread ? { thread: { name: thread } } : {})) });
  return { name: j.name };
}
async function chatSpaces() {
  const j = await chatFetch('https://chat.googleapis.com/v1/spaces?pageSize=200');
  return (j.spaces || []).map((x) => ({ name: x.name, title: x.displayName || '', type: x.spaceType || x.type || '', last: x.lastActiveTime || '' }));
}
// Names for Chat senders: users/123 = people/123 in the People API (company directory)
const chatNames = {};
let chatMe = '';
async function chatWho(ids) {
  const t = await freshTokens(); const h = { Authorization: 'Bearer ' + t.access_token };
  if (!chatMe) { try { const r = await fetch('https://people.googleapis.com/v1/people/me?personFields=names', { headers: h }); const j = await r.json(); chatMe = String(j.resourceName || '').replace('people/', 'users/'); } catch {} }
  const need = [...new Set(ids)].filter((x) => x && !(x in chatNames));
  for (let i = 0; i < need.length; i += 50) {
    const part = need.slice(i, i + 50);
    try {
      const r = await fetch('https://people.googleapis.com/v1/people:batchGet?personFields=names,emailAddresses&' + part.map((x) => 'resourceNames=' + encodeURIComponent(x.replace('users/', 'people/'))).join('&'), { headers: h });
      const j = await r.json();
      (j.responses || []).forEach((x) => { const p = x.person || {}; const id = String(x.requestedResourceName || '').replace('people/', 'users/'); chatNames[id] = { name: (p.names && p.names[0] && p.names[0].displayName) || '', email: ((p.emailAddresses && p.emailAddresses[0] && p.emailAddresses[0].value) || '').toLowerCase() }; });
    } catch {}
    part.forEach((x) => { if (!(x in chatNames)) chatNames[x] = { name: '', email: '' }; });
  }
  return { me: chatMe, names: chatNames };
}
// Newest messages of one space (newest first): { space, hours, max }
async function chatList({ space, hours, max }) {
  const since = new Date(Date.now() - Math.min(Math.max(Number(hours) || 24, 1), 24 * 14) * 3600000).toISOString();
  const j = await chatFetch('https://chat.googleapis.com/v1/' + space + '/messages?pageSize=' + Math.min(Number(max) || 30, 100) + '&orderBy=' + encodeURIComponent('createTime desc') + '&filter=' + encodeURIComponent('createTime > "' + since + '"'));
  const msgs = j.messages || [];
  const ids = []; msgs.forEach((m) => { if (m.sender && m.sender.type !== 'BOT') ids.push(m.sender.name); (m.annotations || []).forEach((a) => { if (a.userMention && a.userMention.user) ids.push(a.userMention.user.name); }); });
  const who = await chatWho(ids);
  return { me: who.me, messages: msgs.map((m) => {
    const s = m.sender || {}; const n = who.names[s.name] || {};
    const mentions = (m.annotations || []).filter((a) => a.userMention && a.userMention.user).map((a) => a.userMention.user.name);
    return { name: m.name, thread: m.thread && m.thread.name, from: s.displayName || n.name || (s.type === 'BOT' ? 'App' : 'Someone'), fromEmail: n.email || '', mine: s.name === who.me, bot: s.type === 'BOT', time: m.createTime, text: String(m.text || m.formattedText || (m.attachment && m.attachment.length ? '[attachment]' : '') || (m.cardsV2 ? '[card]' : '')).slice(0, 1500), mentionsMe: !!who.me && mentions.includes(who.me), mentionsAll: mentions.includes('users/all'), replies: m.threadReply || false };
  }) };
}

module.exports = { signIn, signOut, status, callBackend, calendarEvents, calendarDetails, calendarCreate, sendMail, driveUpload, driveCheck, driveGrant, driveRead, gmailList, gmailThread, gmailSignature, contactsSearch, chatSend, chatSpaces, chatList, ALLOWED_DOMAINS };
