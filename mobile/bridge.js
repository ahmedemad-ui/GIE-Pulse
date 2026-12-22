'use strict';
/* GIE Pulse — Android bridge. Gives the same window.pulse the desktop app has, using
   native Google sign-in (Capacitor) + direct Google API calls. The rest of the app is identical. */
(function () {
  const CFG = window.PULSE_MOBILE || {};
  const Cap = window.Capacitor; const P = (Cap && Cap.Plugins) || {};
  const GA = P.GoogleAuth;
  const ALLOWED = ['gie.xyz', 'gie.ae', 'dsqr.xyz'];
  document.documentElement.classList.add('mobile');

  let T = null; // { accessToken, idToken, email, name, picture, at }
  try { T = JSON.parse(localStorage.getItem('gp_m_tokens') || 'null'); } catch (e) { T = null; }
  const save = () => { try { localStorage.setItem('gp_m_tokens', JSON.stringify(T)); } catch (e) { /* ignore */ } };
  const jwt = (t) => { try { return JSON.parse(decodeURIComponent(escape(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return {}; } };
  let ready = null;
  const init = () => ready || (ready = GA ? GA.initialize({ clientId: CFG.web_client_id, scopes: CFG.scopes, grantOfflineAccess: false }).catch((e) => { ready = null; throw e; }) : Promise.resolve());
  // Web / iPhone PWA Google Identity Services fallback when Capacitor native GoogleAuth is absent
  let gisLoad = null;
  function loadGis() {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
    if (gisLoad) return gisLoad;
    gisLoad = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = res; s.onerror = () => { gisLoad = null; rej(new Error('gis_load_failed')); }; document.head.appendChild(s);
    });
    return gisLoad;
  }
  if (!GA) loadGis().catch(() => {}); // preload so clicking Sign In keeps the browser user-gesture intact for the popup
  async function webSignIn(interactive) {
    await loadGis();
    if (!CFG.web_client_id) throw new Error('missing_web_client_id');
    const accessToken = await new Promise((res, rej) => {
      try {
        const tc = window.google.accounts.oauth2.initTokenClient({
          client_id: CFG.web_client_id, scope: (CFG.scopes || ['openid', 'email', 'profile']).join(' '),
          hint: (!interactive && T && T.email) ? T.email : undefined,
          callback: (r) => (r && r.access_token ? res(r.access_token) : rej(new Error((r && r.error) || 'signin_cancelled'))),
          error_callback: (e) => rej(new Error((e && e.type) || 'signin_cancelled'))
        });
        tc.requestAccessToken({ prompt: interactive ? 'select_account consent' : (T ? '' : 'select_account consent') });
      } catch (e) { rej(e); }
    });
    const info = await _fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + accessToken } }).then((r) => r.json());
    T = { accessToken, idToken: accessToken, email: String(info.email || '').toLowerCase(), name: info.name || info.email, picture: info.picture || '', at: Date.now() };
    save();
    return T;
  }

  function take(r) {
    const a = r.authentication || r;
    const c = jwt(a.idToken || '');
    T = { accessToken: a.accessToken, idToken: a.idToken, email: (r.email || c.email || (T && T.email) || '').toLowerCase(), name: r.name || r.displayName || c.name || (T && T.name), picture: r.imageUrl || c.picture || (T && T.picture), at: Date.now() };
    save();
  }
  let refreshing = null;
  async function fresh() {
    if (!T) throw new Error('not_signed_in');
    if (!GA) {
      if (Date.now() - T.at < 45 * 60000) return T;
      try { return await webSignIn(); } catch (e) { throw Object.assign(new Error('signin_needed'), { auth: true }); }
    }
    const exp = (jwt(T.idToken).exp || 0) * 1000;
    if (exp - Date.now() > 120000 && Date.now() - T.at < 45 * 60000) return T;
    await init();
    // refresh() gives a fresh id token now (patched plugin); if it still comes back expired, sign in again (no loop of "offline")
    const stale = (t) => ((jwt(t || '').exp || 0) * 1000) - Date.now() < 60000;
    if (!refreshing) refreshing = GA.refresh().then((r) => { T.accessToken = r.accessToken || T.accessToken; if (r.idToken) T.idToken = r.idToken; T.at = Date.now(); save(); if (stale(T.idToken)) throw new Error('stale_id_token'); })
      .catch(async () => { try { const r = await GA.signIn(); take(r); } catch (e) { throw Object.assign(new Error('signin_needed: ' + ((e && e.message) || 'google')), { auth: true }); } }).finally(() => { refreshing = null; });
    await refreshing; return T;
  }
  const auth = async () => ({ Authorization: 'Bearer ' + (await fresh()).accessToken });
  // Google said the token is dead (401): get a new one and try once more, instead of failing until it expires.
  const _fetch = window.fetch.bind(window);
  const fetch = async (url, opts) => {
    opts = opts || {}; const h = opts.headers || {};
    let r = await _fetch(url, opts);
    if (r.status !== 401 || typeof h.Authorization !== 'string' || !T) return r;
    T.at = 0; T.idToken = ''; save();
    let t; try { t = await fresh(); } catch (e) { throw Object.assign(new Error('signin_needed'), { auth: true }); }
    r = await _fetch(url, Object.assign({}, opts, { headers: Object.assign({}, h, { Authorization: 'Bearer ' + t.accessToken }) }));
    if (r.status === 401) throw Object.assign(new Error('signin_needed'), { auth: true });
    return r;
  };

  async function backend(action, payload) {
    const t = await fresh();
    const safe = ['load', 'getDashboard', 'reportData', 'leaveRequests', 'loadAll', 'marsadSummary', 'marsadDetails'].includes(action);
    for (let i = 0; i < (safe ? 3 : 1); i++) {
      try {
        const res = await fetch(CFG.backend_url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ idToken: t.idToken, action, payload }) });
        const txt = await res.text(); let j; try { j = JSON.parse(txt); } catch (e) { throw Object.assign(new Error('busy'), { retry: true }); }
        if (!j.ok && /^bad_token|^no_token/.test(j.error || '') && !payload.__again) { T.at = 0; T.idToken = ''; save(); try { if (GA) { await init(); take(await GA.signIn()); } else { await webSignIn(true); } } catch (e) { throw Object.assign(new Error('signin_needed'), { auth: true }); } return backend(action, Object.assign({}, payload, { __again: true })); }
        if (!j.ok) throw Object.assign(new Error(j.error || 'backend_error'), { retry: /timed out|Service|busy|Exceeded/i.test(j.error || ''), auth: /^bad_token|^no_token|wrong_audience/.test(j.error || '') });
        return j.data;
      } catch (e) { if (safe && i < 2 && (e.retry || e.name === 'TypeError')) { await new Promise((r) => setTimeout(r, 700 * (i + 1) * (i + 1))); continue; } throw e; }
    }
  }
  const b64 = (str) => btoa(unescape(encodeURIComponent(str)));
  const b64url = (str) => b64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  async function calendarDetails(fromIso, toIso) {
    const u = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
    u.search = new URLSearchParams({ timeMin: fromIso, timeMax: toIso, singleEvents: 'true', orderBy: 'startTime', maxResults: '100', fields: 'items(summary,description,location,start,end,visibility,eventType,recurringEventId,organizer(self,email,displayName),attendees(self,email,displayName,responseStatus,resource),hangoutLink,conferenceData(entryPoints(entryPointType,uri)))' }).toString();
    const r = await fetch(u, { headers: await auth() }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && j.error.message) || 'calendar_error');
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
  async function calendar(fromIso, toIso) {
    const u = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
    u.search = new URLSearchParams({ timeMin: fromIso, timeMax: toIso, singleEvents: 'true', orderBy: 'startTime', maxResults: '500' }).toString();
    const r = await fetch(u, { headers: await auth() }); const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || 'calendar_error');
    const list = (j.items || []).filter((e) => { if (!e.start || !e.start.dateTime || !e.end || !e.end.dateTime) return false; if (e.visibility === 'private' || e.eventType === 'outOfOffice' || e.eventType === 'focusTime') return false; const me = (e.attendees || []).find((a) => a.self); if (me) return me.responseStatus === 'accepted'; return !!(e.organizer && e.organizer.self); })
      .map((e) => { const v = e.hangoutLink || ((e.conferenceData && e.conferenceData.entryPoints) || []).filter((p) => p.entryPointType === 'video').map((p) => p.uri)[0] || (/^https:\/\//.test(e.location || '') ? e.location : ''); return { id: e.id, title: e.summary || '', start: e.start.dateTime, end: e.end.dateTime, recurring: !!e.recurringEventId, join: v || '', open: e.htmlLink || '' }; });
    const merged = (l) => { const s = l.map((e) => [Date.parse(e.start), Date.parse(e.end)]).sort((a, b) => a[0] - b[0]); let m = 0, c = null; for (const x of s) { if (!c || x[0] > c[1]) { if (c) m += (c[1] - c[0]) / 60000; c = x.slice(); } else c[1] = Math.max(c[1], x[1]); } if (c) m += (c[1] - c[0]) / 60000; return Math.round(m / 6) / 10; };
    return { events: list, totalHours: merged(list), recurringHours: merged(list.filter((e) => e.recurring)) };
  }
  async function calendarCreate({ title, startIso, endIso, location, online, attendees, description, meEmail }) {
    let targetCalId = 'primary';
    let locText = location ? String(location) : '';
    const attList = (attendees || []).filter(Boolean);
    if (!online && locText) {
      try {
        const lr = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer', { headers: await auth() });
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
    const r = await fetch('https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(targetCalId) + '/events?conferenceDataVersion=1&sendUpdates=all', {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, await auth()), body: JSON.stringify(body)
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 403) throw new Error('needs_calendar_write');
    if (!r.ok) throw new Error((j.error && j.error.message) || 'calendar_create_error');
    const meetLink = j.hangoutLink || (((j.conferenceData && j.conferenceData.entryPoints) || []).find((p) => p.entryPointType === 'video') || {}).uri || '';
    return { id: j.id, title: j.summary, htmlLink: j.htmlLink || '', meetLink, start: (j.start && j.start.dateTime) || startIso, end: (j.end && j.end.dateTime) || endIso, location: j.location || '' };
  }
  async function sendMail({ to, cc, subject, html, pdfBase64, pdfName, threadId, inReplyTo, references }) {
    const t = await fresh(); const bd = 'gp_' + Math.random().toString(36).slice(2);
    const lines = ['From: =?UTF-8?B?' + b64(t.name || t.email) + '?= <' + t.email + '>', 'To: ' + to, 'X-GIE-Pulse: 1'].concat(cc ? ['Cc: ' + cc] : []).concat(inReplyTo ? ['In-Reply-To: ' + inReplyTo, 'References: ' + (references ? references + ' ' : '') + inReplyTo] : []).concat(['Subject: =?UTF-8?B?' + b64(subject) + '?=', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="' + bd + '"', '', '--' + bd, 'Content-Type: text/html; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', b64(html)]);
    if (pdfBase64) lines.push('--' + bd, 'Content-Type: application/pdf; name="' + (pdfName || 'report.pdf') + '"', 'Content-Transfer-Encoding: base64', 'Content-Disposition: attachment; filename="' + (pdfName || 'report.pdf') + '"', '', pdfBase64);
    lines.push('--' + bd + '--');
    const raw = btoa(lines.join('\r\n').split('').map((c) => (c.charCodeAt(0) > 255 ? '?' : c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, await auth()), body: JSON.stringify(threadId ? { raw, threadId } : { raw }) });
    if (!r.ok) throw new Error(((await r.json()).error || {}).message || 'gmail_error');
    return true;
  }
  const driveId = (u) => { const m = String(u).match(/\/d\/([a-zA-Z0-9_-]{20,})/) || String(u).match(/[?&]id=([a-zA-Z0-9_-]{20,})/); return m ? m[1] : null; };
  async function dapi(url, opts = {}) { const r = await fetch(url, Object.assign({}, opts, { headers: Object.assign({}, await auth(), opts.headers || {}) })); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && j.error.message) || 'drive_error'); return j; }
  async function driveUpload({ name, mime, base64, access, shareWith }) {
    const bd = 'gp_' + Math.random().toString(36).slice(2);
    const bin = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const body = new Blob(['--' + bd + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify({ name }) + '\r\n--' + bd + '\r\nContent-Type: ' + (mime || 'application/octet-stream') + '\r\n\r\n', bin, '\r\n--' + bd + '--']);
    const f = await dapi('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + bd }, body });
    if (access === 'private') return { type: 'file', name: f.name, url: f.webViewLink, access: 'private', shared: false }; // only the person who made it (e.g. their evaluation sheet)
    const role = access === 'edit' ? 'writer' : 'reader';
    const share = (perm) => dapi('https://www.googleapis.com/drive/v3/files/' + f.id + '/permissions?sendNotificationEmail=false', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(perm) }).then(() => true).catch(() => false);
    const okD = await share({ type: 'domain', role, domain: T.email.split('@')[1], allowFileDiscovery: false });
    let okU = 0; for (const e of (shareWith || []).filter(Boolean)) if (await share({ type: 'user', role, emailAddress: e })) okU++;
    return { type: 'file', name: f.name, url: f.webViewLink, access: access === 'edit' ? 'edit' : 'view', shared: okD || okU > 0 };
  }
  async function driveCheck({ url, email }) {
    const id = driveId(url); if (!id) return { id: null };
    const f = await dapi('https://www.googleapis.com/drive/v3/files/' + id + '?supportsAllDrives=true&fields=name,capabilities(canShare)');
    let perms = []; try { perms = (await dapi('https://www.googleapis.com/drive/v3/files/' + id + '/permissions?supportsAllDrives=true&fields=permissions(type,role,emailAddress,domain)')).permissions || []; } catch (e) { /* no rights */ }
    const e = String(email || '').toLowerCase(); const dom = e.split('@')[1];
    const m = perms.filter((p) => (p.type === 'user' && String(p.emailAddress).toLowerCase() === e) || (p.type === 'domain' && p.domain === dom) || p.type === 'anyone');
    const best = m.some((p) => ['writer', 'fileOrganizer', 'organizer', 'owner'].includes(p.role)) ? 'editor' : m.some((p) => p.role === 'commenter') ? 'commenter' : m.length ? 'viewer' : 'none';
    return { id, name: f.name, canEdit: best === 'editor', currentRole: best, canShare: !!(f.capabilities && f.capabilities.canShare) };
  }
  async function driveGrant({ url, email, role }) { const id = driveId(url); await dapi('https://www.googleapis.com/drive/v3/files/' + id + '/permissions?supportsAllDrives=true&sendNotificationEmail=false', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'user', role: role === 'reader' ? 'reader' : 'writer', emailAddress: email }) }); return true; }
  async function driveRead({ url }) {
    const id = driveId(url); if (!id) throw new Error('not_a_drive_link');
    const f = await dapi('https://www.googleapis.com/drive/v3/files/' + id + '?supportsAllDrives=true&fields=name,mimeType,size');
    const X = { 'application/vnd.google-apps.document': 'text/plain', 'application/vnd.google-apps.spreadsheet': 'text/csv', 'application/vnd.google-apps.presentation': 'text/plain' };
    const h = await auth();
    if (X[f.mimeType]) { const r = await fetch('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=' + encodeURIComponent(X[f.mimeType]), { headers: h }); if (!r.ok) throw new Error('drive_export_failed'); return { name: f.name, mime: f.mimeType, text: (await r.text()).slice(0, 120000) }; }
    if (Number(f.size || 0) > 15 * 1024 * 1024) throw new Error('file_too_big');
    const r = await fetch('https://www.googleapis.com/drive/v3/files/' + id + '?alt=media&supportsAllDrives=true', { headers: h }); if (!r.ok) throw new Error('drive_download_failed');
    const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return { name: f.name, mime: f.mimeType, base64: btoa(s) };
  }
  // Google Chat (same shapes as the desktop app)
  async function chatFetch(url, opts) {
    opts = opts || {}; const r = await fetch(url, Object.assign({}, opts, { headers: Object.assign({}, await auth(), opts.headers || {}) })); const j = await r.json().catch(() => ({}));
    if (r.status === 403 || r.status === 401) throw new Error('needs_chat'); if (!r.ok) throw new Error((j.error && j.error.message) || 'chat_error'); return j;
  }
  const chatNames = {}; let chatMe = '';
  async function chatList({ space, hours, max }) {
    const since = new Date(Date.now() - Math.min(Math.max(Number(hours) || 24, 1), 24 * 14) * 3600000).toISOString();
    const j = await chatFetch('https://chat.googleapis.com/v1/' + space + '/messages?pageSize=' + Math.min(Number(max) || 30, 100) + '&orderBy=' + encodeURIComponent('createTime desc') + '&filter=' + encodeURIComponent('createTime > "' + since + '"'));
    const msgs = j.messages || []; const h = await auth();
    if (!chatMe) { try { const r = await fetch('https://people.googleapis.com/v1/people/me?personFields=names', { headers: h }); chatMe = String((await r.json()).resourceName || '').replace('people/', 'users/'); } catch (e) { /* ignore */ } }
    const ids = []; msgs.forEach((m) => { if (m.sender && m.sender.type !== 'BOT') ids.push(m.sender.name); (m.annotations || []).forEach((a) => { if (a.userMention && a.userMention.user) ids.push(a.userMention.user.name); }); });
    const need = [...new Set(ids)].filter((x) => x && !(x in chatNames));
    for (let i = 0; i < need.length; i += 50) {
      const part = need.slice(i, i + 50);
      try { const r = await fetch('https://people.googleapis.com/v1/people:batchGet?personFields=names,emailAddresses&' + part.map((x) => 'resourceNames=' + encodeURIComponent(x.replace('users/', 'people/'))).join('&'), { headers: h }); const jj = await r.json();
        (jj.responses || []).forEach((x) => { const p = x.person || {}; chatNames[String(x.requestedResourceName || '').replace('people/', 'users/')] = { name: (p.names && p.names[0] && p.names[0].displayName) || '', email: ((p.emailAddresses && p.emailAddresses[0] && p.emailAddresses[0].value) || '').toLowerCase() }; }); } catch (e) { /* names are a nicety */ }
      part.forEach((x) => { if (!(x in chatNames)) chatNames[x] = { name: '', email: '' }; });
    }
    return { me: chatMe, messages: msgs.map((m) => { const s = m.sender || {}; const n = chatNames[s.name] || {}; const men = (m.annotations || []).filter((a) => a.userMention && a.userMention.user).map((a) => a.userMention.user.name);
      return { name: m.name, thread: m.thread && m.thread.name, from: s.displayName || n.name || (s.type === 'BOT' ? 'App' : 'Someone'), fromEmail: n.email || '', mine: s.name === chatMe, bot: s.type === 'BOT', time: m.createTime, text: String(m.text || m.formattedText || (m.attachment && m.attachment.length ? '[attachment]' : '') || (m.cardsV2 ? '[card]' : '')).slice(0, 1500), mentionsMe: !!chatMe && men.includes(chatMe), mentionsAll: men.includes('users/all'), replies: m.threadReply || false }; }) };
  }
  async function gmailList({ q, max }) {
    const h = await auth();
    const get = async (u) => { const r = await fetch(u, { headers: h }); const j = await r.json().catch(() => ({})); if (r.status === 403 || r.status === 401) throw new Error('needs_gmail'); if (!r.ok) throw new Error((j.error && j.error.message) || 'gmail_error'); return j; };
    const list = await get('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=' + Math.min(Number(max) || 15, 25) + '&q=' + encodeURIComponent(q || 'is:unread newer_than:2d'));
    const msgs = await Promise.all((list.messages || []).map((m) => get('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + m.id + '?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Date').catch(() => null)));
    return msgs.filter(Boolean).map((m) => { const hd = (n) => { const x = ((m.payload && m.payload.headers) || []).find((y) => y.name === n); return x ? x.value : ''; }; const L = m.labelIds || []; return { id: m.id, thread: m.threadId, from: hd('From'), to: hd('To'), cc: hd('Cc'), subject: hd('Subject'), date: hd('Date'), snippet: m.snippet || '', unread: L.includes('UNREAD'), important: L.includes('IMPORTANT'), starred: L.includes('STARRED') }; });
  }
  const u8text = (d) => { const b = atob(String(d).replace(/-/g, '+').replace(/_/g, '/')); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new TextDecoder().decode(a); };
  function mailText(p) {
    const find = (x, type) => { if (!x) return ''; if (x.mimeType === type && x.body && x.body.data) return u8text(x.body.data); for (const c of x.parts || []) { const v = find(c, type); if (v) return v; } return ''; };
    let s = find(p, 'text/plain');
    if (!s) s = find(p, 'text/html').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&quot;/g, "'");
    return s.split(/\n(?:On .{5,200}wrote:|-----Original Message-----|From: .+\nSent: )/)[0].replace(/\n{3,}/g, '\n\n').trim();
  }
  async function gmailThread({ thread, full }) {
    const h = await auth(); const hs = ['From', 'To', 'Cc', 'Reply-To', 'Subject', 'Message-ID', 'References', 'Date'].map((n) => 'metadataHeaders=' + n).join('&');
    const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/threads/' + encodeURIComponent(thread) + '?format=' + (full ? 'full' : 'metadata&' + hs), { headers: h }); const j = await r.json().catch(() => ({}));
    if (r.status === 403 || r.status === 401) throw new Error('needs_gmail'); if (!r.ok) throw new Error((j.error && j.error.message) || 'gmail_error');
    const msgs = (j.messages || []).map((m) => { const hd = (n) => { const x = ((m.payload && m.payload.headers) || []).find((y) => y.name.toLowerCase() === n.toLowerCase()); return x ? x.value : ''; }; return { from: hd('From'), to: hd('To'), cc: hd('Cc'), replyTo: hd('Reply-To'), subject: hd('Subject'), messageId: hd('Message-ID'), references: hd('References'), date: hd('Date'), snippet: m.snippet || '', sent: (m.labelIds || []).includes('SENT'), body: full ? mailText(m.payload).slice(0, 6000) : undefined }; });
    return { thread: j.id, me: T.email, messages: msgs };
  }
  let sigCache = null;
  function sigBlock(html) {
    const m = /<div\s+dir="(?:ltr|rtl|auto)"\s+class="gmail_signature"[^>]*>/i.exec(html || ''); if (!m) return '';
    let depth = 1; const re = /<\/?div\b[^>]*>/gi; re.lastIndex = m.index + m[0].length;
    for (let t; (t = re.exec(html));) { depth += t[0][1] === '/' ? -1 : 1; if (!depth) return html.slice(m.index, t.index + t[0].length); }
    return '';
  }
  async function sentSignature(h) {
    const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=12&q=' + encodeURIComponent('in:sent newer_than:120d'), { headers: h });
    const j = await r.json().catch(() => ({})); if (!r.ok) return '';
    for (const m of j.messages || []) {
      const r2 = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + m.id + '?format=full', { headers: h }); if (!r2.ok) continue;
      const x = await r2.json().catch(() => ({})); const p = x.payload || {};
      if ((p.headers || []).some((y) => /^x-gie-pulse$/i.test(y.name))) continue;
      const find = (q) => { if (!q) return ''; if (q.mimeType === 'text/html' && q.body && q.body.data) return u8text(q.body.data); for (const c of q.parts || []) { const v = find(c); if (v) return v; } return ''; };
      const sig = sigBlock(find(p).split(/<div class="gmail_quote/i)[0]); if (sig && sig.replace(/<[^>]+>|&nbsp;|\s/g, '')) return sig;
    }
    return '';
  }
  async function gmailSignature() {
    const h = await auth(); const em = String((T && T.email) || '').toLowerCase();
    if (sigCache && sigCache.email === em && Date.now() - sigCache.at < 30 * 60000) return sigCache.html;
    let html = await sentSignature(h).catch(() => '');
    if (!html) {
      const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/settings/sendAs', { headers: h }); const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((j.error && j.error.message) || 'gmail_error');
      const list = j.sendAs || [];
      const me = list.find((x) => String(x.sendAsEmail).toLowerCase() === em && x.signature) || list.find((x) => x.isPrimary && x.signature) || list.find((x) => x.isDefault && x.signature) || list.find((x) => x.signature) || {};
      html = me.signature || '';
    }
    sigCache = { at: Date.now(), email: em, html }; return html;
  }
  let warmed = false;
  async function contacts(q) {
    const h = await auth(); const get = (u) => fetch(u, { headers: h }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    if (!warmed) { warmed = true; await Promise.all([get('https://people.googleapis.com/v1/otherContacts:search?query=&readMask=names,emailAddresses'), get('https://people.googleapis.com/v1/people:searchContacts?query=&readMask=names,emailAddresses')]); }
    q = encodeURIComponent(String(q || '').trim()); if (!q) return [];
    const [o, m, d] = await Promise.all([get('https://people.googleapis.com/v1/otherContacts:search?pageSize=15&readMask=names,emailAddresses&query=' + q), get('https://people.googleapis.com/v1/people:searchContacts?pageSize=15&readMask=names,emailAddresses&query=' + q), get('https://people.googleapis.com/v1/people:searchDirectoryPeople?pageSize=15&readMask=names,emailAddresses&sources=DIRECTORY_SOURCE_TYPE_DOMAIN_PROFILE&query=' + q)]);
    const out = []; const seen = new Set();
    const add = (p) => { const n = (p.names && p.names[0] && p.names[0].displayName) || ''; (p.emailAddresses || []).forEach((e) => { const x = String(e.value || '').toLowerCase(); if (x && !seen.has(x)) { seen.add(x); out.push({ name: n, email: x }); } }); };
    [m.results, (d.people || []).map((p) => ({ person: p })), o.results].forEach((l) => (l || []).forEach((r) => add(r.person || {})));
    return out.slice(0, 12);
  }
  // PDFs: made by the backend (no print-to-PDF on the phone); "save" opens the share sheet
  async function reportPdf({ html, fileName, action }) {
    const r = await backend('pdf', { html });
    if (action === 'base64') return { base64: r.base64 };
    const FS = P.Filesystem; const SH = P.Share;
    const w = await FS.writeFile({ path: fileName || 'GIE-Pulse-report.pdf', data: r.base64, directory: 'CACHE' });
    if (SH) await SH.share({ title: fileName, url: w.uri, dialogTitle: 'Save or send the PDF' }).catch(() => {});
    return { saved: fileName };
  }
  // open links outside the app (Drive, Meet, …)
  document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href^="http"]'); if (!a) return; e.preventDefault(); (P.Browser ? P.Browser.open({ url: a.href }) : window.open(a.href, '_system')); }, true);

  // updates: a newer APK on GitHub -> the top bar offers it
  const cbs = {};
  async function checkUpdate() {
    try {
      const r = await fetch('https://api.github.com/repos/ahmedemad-ui/GIE-Pulse-downloads/releases/latest'); if (!r.ok) return; const rel = await r.json();
      const latest = String(rel.tag_name || '').replace(/^v/, ''); const a = latest.split('.').map(Number); const c = String(CFG.version).split('.').map(Number);
      let newer = false; for (let k = 0; k < 3; k++) { if ((a[k] || 0) !== (c[k] || 0)) { newer = (a[k] || 0) > (c[k] || 0); break; } }
      const apk = (rel.assets || []).find((x) => /\.apk$/.test(x.name));
      if (newer && apk && cbs.manual) cbs.manual({ version: latest, url: apk.browser_download_url });
    } catch (e) { /* offline */ }
  }
  if (GA) setTimeout(checkUpdate, 6000);

  window.pulse = {
    auth: {
      status: async () => (T && T.idToken ? { signedIn: true, email: T.email, name: T.name, picture: T.picture } : { signedIn: false }),
      signIn: async () => {
        if (!GA) {
          await webSignIn(true);
          if (!ALLOWED.includes(String(T.email).split('@')[1])) { T = null; save(); throw new Error('domain_not_allowed'); }
          registerPush().catch(() => {});
          return { signedIn: true, email: T.email };
        }
        await init(); const r = await GA.signIn(); take(r);
        if (!ALLOWED.includes(String(T.email).split('@')[1])) { T = null; save(); try { await GA.signOut(); } catch (e) { /* ignore */ } throw new Error('domain_not_allowed'); }
        registerPush().catch(() => {});
        return { signedIn: true, email: T.email };
      },
      signOut: async () => { if (GA) { try { await init(); await GA.signOut(); } catch (e) { /* ignore */ } } T = null; save(); return { signedIn: false }; }
    },
    chatSend: async ({ space, text, thread }) => { const j = await chatFetch('https://chat.googleapis.com/v1/' + space + '/messages' + (thread ? '?messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD' : ''), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ text }, thread ? { thread: { name: thread } } : {})) }); return { name: j.name }; },
    chatSpaces: async () => { const j = await chatFetch('https://chat.googleapis.com/v1/spaces?pageSize=200'); return (j.spaces || []).map((x) => ({ name: x.name, title: x.displayName || '', type: x.spaceType || x.type || '', last: x.lastActiveTime || '' })); },
    chatList,
    api: backend, calendar, calendarDetails, calendarCreate, sendReport: sendMail, driveUpload, driveCheck, driveGrant, driveRead, gmailList, gmailThread, gmailSignature, contacts, reportPdf,
    cache: { get: async () => { try { return JSON.parse(localStorage.getItem('gp_m_cache') || 'null'); } catch (e) { return null; } }, set: async (d) => { try { localStorage.setItem('gp_m_cache', JSON.stringify(d)); } catch (e) { /* full */ } return true; } },
    splashStatus: async (t) => { const s = document.getElementById('mSplashStatus'); if (s) s.textContent = t; },
    version: async () => CFG.version,
    onUpdateReady() {}, onUpdateAvailable() {}, onManualUpdate: (cb) => { cbs.manual = cb; },
    downloadUpdate: (url) => (P.Browser ? P.Browser.open({ url }) : window.open(url, '_system')),
    installUpdate() {},
    // Pulse Voice reminders: a real notification at that time, even when the app is closed
    notifyAt: async ({ id, title, body, at, extra }) => {
      const LN = P.LocalNotifications; if (!LN) return false;
      try { const p = await LN.checkPermissions(); if (p.display !== 'granted') { const q = await LN.requestPermissions(); if (q.display !== 'granted') return false; } } catch (e) { return false; }
      await LN.schedule({ notifications: [{ id: Number(id) % 2147483647, title, body, schedule: { at: new Date(at), allowWhileIdle: true }, extra: extra || {}, smallIcon: 'ic_stat_pulse', iconColor: '#C9F26A' }] });
      return true;
    },
    notifyCancel: async (id) => { const LN = P.LocalNotifications; if (LN) await LN.cancel({ notifications: [{ id: Number(id) % 2147483647 }] }); return true; },
    onNotifyTap: (cb) => { const LN = P.LocalNotifications; if (LN) LN.addListener('localNotificationActionPerformed', (e) => cb((e && e.notification && e.notification.extra) || {})); },
    // the ring: a notification with sound for something new (while the app is running or in the background)
    ring: {
      muted: async () => { try { return localStorage.getItem('gp_ring_muted') === '1'; } catch (e) { return false; } },
      setMuted: async (v) => { try { localStorage.setItem('gp_ring_muted', v ? '1' : '0'); } catch (e) { /* ignore */ } return !!v; },
      visible: async () => document.visibilityState === 'visible',
      notify: async (n) => {
        const LN = P.LocalNotifications;
        if (!LN) {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification(String(n.title || 'GIE Pulse'), { body: String(n.body || ''), icon: 'icon-192.png' });
            return true;
          }
          return false;
        }
        try { const q = await LN.checkPermissions(); if (q.display !== 'granted') { const r = await LN.requestPermissions(); if (r.display !== 'granted') return false; } } catch (e) { return false; }
        await LN.schedule({ notifications: [{ id: (Date.now() % 2000000000), title: String(n.title || 'GIE Pulse').slice(0, 120), body: String(n.body || '').slice(0, 240), extra: { ringRef: n.ref || '' }, smallIcon: 'ic_stat_pulse', iconColor: '#C9F26A' }] });
        return true;
      },
      onMuted: () => {},
      onOpen: (cb) => { const LN = P.LocalNotifications; if (LN) LN.addListener('localNotificationActionPerformed', (e) => { const x = (e && e.notification && e.notification.extra) || {}; if (x.ringRef !== undefined) cb(x.ringRef); }); }
    },
    // the home-screen widget reads these (Android SharedPreferences "CapacitorStorage")
    widgetData: async (d) => { const PR = P.Preferences; if (!PR) return false; await PR.set({ key: 'pulse_widget', value: JSON.stringify(d) }); return true; }
  };
  // Background push notifications: FCM on Android (Capacitor), Web Push on iPhone/Web PWA
  let pushReg = false;
  window.__pulseCanAskWebPush = () => !P.PushNotifications && 'serviceWorker' in navigator && typeof Notification !== 'undefined' && Notification.permission === 'default';
  window.__pulseAskWebPush = async () => {
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') await Notification.requestPermission().catch(() => {});
      pushReg = false; await registerPush();
    } catch (e) { /* ignore */ }
  };
  async function registerPush() {
    if (pushReg || !T) return; pushReg = true;
    const PN = P.PushNotifications;
    if (PN) {
      try {
        if (!CFG.has_fcm) return;
        if (window.PulseNative && typeof window.PulseNative.fcmReady === 'function' && !window.PulseNative.fcmReady()) return;
        const perm = await PN.checkPermissions();
        if (perm.receive !== 'granted') { const r = await PN.requestPermissions(); if (r.receive !== 'granted') return; }
        PN.addListener('registration', (tok) => { if (tok && tok.value) backend('savePushToken', { kind: 'fcm', token: tok.value }).catch(() => {}); });
        await PN.register();
      } catch (e) { /* ignore */ }
      return;
    }
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.register('./sw.js');
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') await Notification.requestPermission().catch(() => {});
        if (CFG.vapid_public_key && reg.pushManager && Notification.permission === 'granted') {
          const pad = '='.repeat((4 - CFG.vapid_public_key.length % 4) % 4);
          const raw = atob((CFG.vapid_public_key + pad).replace(/-/g, '+').replace(/_/g, '/'));
          const key = Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
          const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
          if (sub) backend('savePushToken', { kind: 'webpush', token: sub.toJSON() }).catch(() => {});
        }
      } catch (e) { /* ignore */ }
    }
  }
  if (T) setTimeout(() => registerPush().catch(() => {}), 7500);

  // the widget's mic button opens the app straight into Pulse Voice (MainActivity calls this)
  window.__pulseVoiceFromWidget = () => { if (window.__pulseOpenVoice) window.__pulseOpenVoice(); else window.__pulseVoicePending = true; };

  // opening screen: the floating pulse + encouraging lines + DEVELOPED BY AHMED EMAD (same as desktop)
  const lines = [['You\'ve got this.', 'إنت قدّها.'], ['Small steps, big weeks.', 'خطوة صغيرة كل يوم.. تعمل أسبوع كبير.'], ['Your effort counts.', 'تعبك محسوب ومتشاف.'], ['One task at a time.', 'تاسك ورا تاسك.. وهتخلص.'], ['Good things are on the way.', 'الحلو جاي.']];
  const sp = document.createElement('div'); sp.id = 'mSplash';
  sp.innerHTML = '<div class="orb"><svg viewBox="0 0 96 56"><path class="line" d="M2 30 H28 L34 30 L40 8 L50 50 L56 22 L62 30 H94"/></svg></div><div class="msg" id="mSplashMsg"></div><div class="by">DEVELOPED BY <em>AHMED EMAD</em></div><div id="mSplashStatus">Opening GIE Pulse…</div>';
  const first = !localStorage.getItem('gp_m_seen'); try { localStorage.setItem('gp_m_seen', '1'); } catch (e) { /* ignore */ }
  if (first) sp.classList.add('first'); // the very first open after installing: the developer's name, big and clear
  const mount = () => {
    document.body.appendChild(sp);
    let i = Math.floor(Math.random() * lines.length); const el = document.getElementById('mSplashMsg');
    const show = () => { el.innerHTML = '<b>' + lines[i][0] + '</b><span dir="rtl">' + lines[i][1] + '</span>'; }; show();
    const t = setInterval(() => { el.style.opacity = 0; setTimeout(() => { i = (i + 1) % lines.length; show(); el.style.opacity = 1; }, 350); }, 2000);
    setTimeout(() => { sp.classList.add('out'); setTimeout(() => { clearInterval(t); sp.remove(); }, 500); }, first ? 7000 : 5200);
    if (P.SplashScreen) P.SplashScreen.hide().catch(() => {});
  };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
