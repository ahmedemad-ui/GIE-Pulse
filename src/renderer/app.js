/* GIE Pulse — renderer (plain JS, no framework) */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

const S = {
  data: null, dash: null, view: 'tasks', panel: null,
  dashPeriod: 'week', dashGroup: 'all', open: null, proj: null,
  report: { scope: 'person', target: null, weeks: 2, to: '' },
  meet: { hours: 0, count: 0, recurring: 0, added: 0, syncedAt: null, syncing: false, newText: '' },
  log: { type: 'Call', hours: 0.5, projectId: '' }
};

/* ---------- helpers ---------- */
function ecgPath(mid, amp, periods, w) {
  let d = `M0 ${mid} `;
  for (let i = 0; i < periods; i++) {
    const o = i * w;
    d += `L${o + 110} ${mid} L${o + 122} ${mid} L${o + 130} ${mid - amp * 0.2} L${o + 138} ${mid} L${o + 150} ${mid} L${o + 158} ${mid - amp} L${o + 168} ${mid + amp * 0.55} L${o + 176} ${mid} L${o + 190} ${mid} Q${o + 205} ${mid - amp * 0.25} ${o + 220} ${mid} L${o + w} ${mid} `;
  }
  return d;
}
const tone = (p) => (p > 100 ? 'over' : p >= 70 ? 'work' : 'calm');
const toneLabel = (p) => (p > 100 ? 'over capacity' : p >= 70 ? 'at full capacity' : 'comfortable');
const toneColor = { calm: '#2F9E6E', work: '#E3A21A', over: '#E0533D' };
// Management (e.g. Tarek Salah): sees the department, numbers and reports like the head of PMO, read-only.
// They are not part of the team: no tasks, no time off, no requests to approve, and they never show up in team lists.
function isMgmt() {
  const r = (S.data && S.data.me.roles) || [];
  return r.includes('management') && !r.some((x) => ['superadmin', 'head', 'pm', 'coordinator'].includes(x));
}
function has(role) {
  const r = (S.data && S.data.me.roles) || [];
  if (role === 'head' && isMgmt()) return true;
  return r.includes(role) || (role !== 'superadmin' && r.includes('superadmin'));
}
// Polite tags: only when there is something worth saying. "back" only after a heavy week.
function hashtag(pct, twoWeeks, off, prevPct) {
  if (off) return '';
  const h = (S.data && S.data.settings.hashtags) || {};
  const pick = (a) => (a && a.length ? a[(new Date().getDate()) % a.length] : '');
  if (pct > 115) return pick(h.critical);
  if (twoWeeks) return pick(h.twoWeeks);
  if (pct > 100) return pick(h.over);
  if (pct >= 90) return pick(h.near);
  if (prevPct > 100 && pct <= 85) return pick(h.back);
  if (pct > 0 && pct < 50) return pick(h.chill); // light week
  return '';
}
function avatar(user, cls = '') {
  const name = (user && user.name) || '?';
  if (user && user.photo) return `<img class="avatar ${cls}" src="${esc(user.photo)}" alt="${esc(name)}" referrerpolicy="no-referrer">`;
  const ini = name.split(' ').map((x) => x[0]).slice(0, 2).join('');
  return `<span class="avatar ${cls}" role="img" aria-label="${esc(name)}">${esc(ini)}</span>`;
}
const userBy = (email) => (S.data.users || []).find((u) => String(u.email).toLowerCase() === String(email).toLowerCase()) || { name: email, email };
const projectBy = (id) => (S.data.projects || []).find((p) => String(p.id) === String(id)) || { name: 'Project' };
// "Ground Robotics · Minesweeper" for tracks, plain name otherwise
const projectLabel = (id) => { const p = projectBy(id); return p.parent ? projectBy(p.parent).name + ' · ' + p.name : p.name; };
function toast(text, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  t.hidden = false;
  if (action) t.querySelector('button').onclick = () => { t.hidden = true; action.run(); };
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, action ? 12000 : 3500);
}
function modal(html, onMount) {
  const root = $('#modalRoot');
  root.innerHTML = `<div class="modal"><div class="dialog" role="dialog" aria-modal="true">${html}<button class="x" type="button" aria-label="Close" data-close><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 3 L13 13 M13 3 L3 13"/></svg></button></div></div>`;
  const close = () => { root.innerHTML = ''; if (modal.onClose) { const f = modal.onClose; modal.onClose = null; f(); } };
  root.querySelectorAll('[data-close]').forEach((b) => (b.onclick = close));
  if (onMount) onMount(root.querySelector('.dialog'), close);
  return close;
}
// Every backend call goes through here, so "View as" (super admin, for demos) applies everywhere.
function api(action, payload = {}) {
  // thin progress line at the top while the backend works, so every click shows it was heard
  S.busy = (S.busy || 0) + 1; document.body.classList.add('busy');
  const done = () => { S.busy = Math.max((S.busy || 1) - 1, 0); if (!S.busy) document.body.classList.remove('busy'); };
  const p = window.pulse.api(action, S.viewAs ? Object.assign({}, payload, { _viewAs: S.viewAs }) : payload);
  p.then(done, done);
  return p;
}
const saveCache = (data) => (S.viewAs ? Promise.resolve() : window.pulse.cache.set(Object.assign({}, data, { _savedAt: Date.now() })));
// Changes come back WITH the fresh page data in the same request — one round trip instead of two.
const READ_ONLY = ['load', 'getDashboard', 'reportData', 'leaveRequests', 'loadAll', 'markNotificationsRead', 'markSeen'];
// queued: a status change from the task list. While more of those are still waiting to save, the page data that
// comes back is NOT put on screen (it would not have the later ones yet, so tasks just closed would show open again).
async function call(action, payload = {}, queued = false) {
  try {
    if (READ_ONLY.includes(action)) return await api(action, payload);
    const r = await api(action, Object.assign({}, payload, { _withLoad: true }));
    if (action !== 'syncMeetings') { S.writeAt = Date.now(); if (S.allLoads) S.allLoads = {}; } // a change was made: cached "View as" pages are old now
    if (r && r.load && queued && S.qn > 1) return r.result;
    if (r && r.load) { S.data = r.load; S._fresh = Date.now(); S.loadedAt = Date.now(); saveCache(S.data); if (S.viewAs && S.allLoads) S.allLoads[S.viewAs] = r.load; return r.result; }
    return r;
  }
  catch (e) {
    const m = String((e && e.message) || e);
    if (S.offline || /failed to fetch|networkerror|ERR_INTERNET_DISCONNECTED|ENOTFOUND/i.test(m)) toast('No internet · this change was not saved. Try again when the internet is back · مفيش نت، التعديل متحفظش');
    else if (!/^leave_overlap\|/.test(m)) toast('Something went wrong: ' + m);
    throw e;
  } // the leave screen explains an overlap itself
}
function weekRange() {
  const start = new Date(S.data.week + 'T00:00:00');
  const end = new Date(start); end.setDate(start.getDate() + 7);
  return [start.toISOString(), end.toISOString()];
}
const once = (key) => { const k = 'gp_once_' + key; if (localStorage.getItem(k)) return false; localStorage.setItem(k, '1'); return true; };

/* ---------- boot ---------- */
async function boot() {
  $('#ecgPath').setAttribute('d', ecgPath(100, 54, 8, 300));
  $('#bandEcg').setAttribute('d', ecgPath(50, 38, 8, 300));
  const v = await window.pulse.version();
  $('#ver').textContent = 'v' + v;
  const av = $('#appVer'); if (av) { av.textContent = 'v' + v + ' · by Ahmed Emad'; av.title = 'Developed by Ahmed Emad'; }
  const access = $('#access');
  access.onmouseenter = () => { $('#signin').classList.add('hot'); $('#readout').textContent = '118 BPM · READY'; $('#ecgPath').setAttribute('d', ecgPath(100, 92, 8, 300)); };
  access.onmouseleave = () => { $('#signin').classList.remove('hot'); $('#readout').textContent = '72 BPM · IDLE'; $('#ecgPath').setAttribute('d', ecgPath(100, 54, 8, 300)); };
  $('#btnSignIn').onclick = signIn;
  $('#btnSignOut').onclick = async () => { await window.pulse.auth.signOut(); await window.pulse.cache.set(null); location.reload(); };
  window.pulse.onUpdateAvailable((ver) => updateBar('downloading', ver));
  window.pulse.onUpdateReady((ver) => updateBar('ready', ver));
  if (window.pulse.onManualUpdate) window.pulse.onManualUpdate((u) => updateBar('manual', u.version, u.url));

  const st = await window.pulse.auth.status();
  if (!st.signedIn) { $('#signin').hidden = false; return; }
  window.pulse.splashStatus('Loading your tasks…');
  await startApp();
}

async function signIn() {
  const b = $('#btnSignIn'); const err = $('#signinError');
  b.disabled = true; err.hidden = true;
  try { await window.pulse.auth.signIn(); $('#signin').hidden = true; await startApp(); }
  catch (e) {
    err.textContent = e.message === 'domain_not_allowed' ? 'Only @gie.xyz, @gie.ae and @dsqr.xyz accounts can use GIE Pulse.'
      : e.message === 'popup_failed_to_open' ? 'Pop-up was blocked. Allow pop-ups and tap Continue with Google again.'
      : 'Sign-in did not finish. Try again.';
    err.hidden = false;
  } finally { b.disabled = false; }
}

function staleBar(on) {
  document.body.classList.toggle('is-stale', !!on);
  let b = $('#staleBar');
  if (!on) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('div'); b.id = 'staleBar'; b.className = 'offbar stale'; b.setAttribute('role', 'status'); document.body.prepend(b); }
  b.innerHTML = '<span>↻ Updating your tasks…</span><span dir="rtl">بنحدّث، اللي ظاهر دلوقتي نسخة قديمة</span>';
}
/* ---------- no internet: show the last saved copy, say so, and catch up when it comes back ---------- */
function offlineBar() {
  let b = $('#offBar');
  const off = S.offline; // only a real failed call counts (Android's navigator.onLine is not reliable)
  if (!off) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('div'); b.id = 'offBar'; b.className = 'offbar'; b.setAttribute('role', 'status'); document.body.prepend(b); } // first in the page, so on a phone it sits above the top bar instead of over it
  const at = S.data && S.data._savedAt ? new Date(S.data._savedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  const why = S.offWhy || 'nonet';
  const T = {
    nonet: ['📴 No internet · showing your last saved copy' + (at ? ' (' + at + ')' : ''), 'مفيش نت — الواي فاي أو الداتا متوصلين بس مفيش إنترنت فعلاً. أي تعديل دلوقتي مش هيتحفظ، فاستنى لحد ما النت يرجع.', 'Try again'],
    server: ['🌐 Internet works, but GIE Pulse can\'t reach its server' + (at ? ' · last copy ' + at : ''), 'النت شغال، بس سيرفر Pulse مش بيرد أو محجوب على الشبكة دي. جرّب تاني أو جرّب شبكة تانية.', 'Try again'],
    auth: ['🔑 Your sign-in needs a refresh' + (at ? ' · last copy ' + at : ''), 'النت شغال — بس تسجيل الدخول محتاج يتجدد. دوس "Sign in again".', 'Sign in again']
  }[why] || [];
  b.className = 'offbar ' + why;
  b.innerHTML = `<span>${T[0]}</span><span dir="rtl">${T[1]}</span><button type="button" class="offgo">${T[2]}</button>${S.offErr ? `<small class="offerr" title="${esc(S.offErr)}">${esc(String(S.offErr).slice(0, 40))}</small>` : ''}`;
  b.querySelector('.offgo').onclick = async (ev) => {
    const btn = ev.currentTarget; btn.disabled = true; btn.textContent = '…';
    try { if (why === 'auth') await window.pulse.auth.signIn(); S.data = await api('load'); S.loadedAt = Date.now(); S.offline = false; S.offWhy = ''; S.offErr = ''; await saveCache(S.data); offlineBar(); render(); }
    catch (e) { await offlineWhy(e); offlineBar(); }
  };
}
// Why the app could not reach the server: no internet at all, internet but no server, or an expired sign-in.
async function offlineWhy(e) {
  const m = String((e && e.message) || e || '');
  S.offErr = m;
  if ((e && e.auth) || /signin_needed|bad_token|no_token|not_signed_in|wrong_audience|stale_id_token|canceled the sign-in|expired or revoked|invalid_grant|invalid_client|deleted_client|unauthorized_client/i.test(m)) { S.offWhy = 'auth'; return S.offWhy; }
  const ping = (u) => Promise.race([fetch(u, { mode: 'no-cors', cache: 'no-store' }).then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), 6000))]);
  const net = (await ping('https://www.gstatic.com/generate_204')) || (await ping('https://www.google.com/generate_204'));
  S.offWhy = net ? 'server' : 'nonet';
  return S.offWhy;
}
window.addEventListener('offline', () => { if (!S.data) return; offlineWhy(new Error('device says offline')).then((w) => { if (w === 'nonet') { S.offline = true; offlineBar(); } }); });
window.addEventListener('online', () => { S.offline = false; offlineBar(); if (S.data) refresh().catch(() => {}); });

async function startApp() {
  const cached = await window.pulse.cache.get();
  // An old saved copy (more than 10 minutes, Dec 25) is shown faded under "Updating…", so nobody takes old tasks for today's.
  const old = !!(cached && cached.me && (!cached._savedAt || Date.now() - cached._savedAt > 600000));
  if (cached && cached.me) { S.data = cached; showApp(); if (old) staleBar(true); }
  try { S.data = await api('load'); S.loadedAt = Date.now(); S.offline = false; await saveCache(S.data); staleBar(false); }
  catch (e) {
    staleBar(false);
    if (S.data) { S.offline = true; await offlineWhy(e); offlineBar(); }
    if (!S.data) { const w = await offlineWhy(e); $('#signin').hidden = false; $('#signinError').textContent = { nonet: 'No internet — مفيش نت. Check Wi-Fi / data.', server: 'Internet works, but the GIE Pulse server did not answer: ', auth: 'Please sign in again — سجّل دخول تاني. ' }[w] + (w === 'nonet' ? '' : e.message); $('#signinError').hidden = false; return; }
  }
  showApp();
  setTimeout(afterVisible, 600);
}

async function refresh() {
  // after a change, call() already brought the new data back; only fetch if it didn't
  if (!(S._fresh && Date.now() - S._fresh < 2000)) { S.data = await call('load'); S.loadedAt = Date.now(); await saveCache(S.data); }
  S._fresh = 0;
  if (S.view === 'requests') S.req = null;
  render();
  // team numbers refresh quietly in the background; the page never waits for them
  if ((has('pm') || has('head')) && (S.view === 'project' || S.view === 'department' || S.dash)) loadDash().then(() => { if (S.view === 'project' || S.view === 'department') render(); });
}
// Quiet refresh: keeps statuses current (e.g. a leave just approved) without anyone pressing anything.
async function quietRefresh(force) {
  if (!S.data || S.quiet) return;
  if (S.qn > 0) return; // saves still waiting: a refresh now would show tasks just closed as open again
  if (!force && S.loadedAt && Date.now() - S.loadedAt < 20000) return;
  S.quiet = true;
  const who = S.viewAs;
  try {
    const fresh = await api('load');
    if (S.viewAs !== who) return;
    S.data = fresh; S.loadedAt = Date.now(); S.req = null;
    if (S.offline) { S.offline = false; offlineBar(); }
    if (typeof nWidget === 'function') nWidget();
    if (S.viewAs) (S.allLoads = S.allLoads || {})[S.viewAs] = fresh; else saveCache(fresh);
    // never redraw under someone's fingers: skip while typing or with a popup open
    const a = document.activeElement; const typing = a && /INPUT|TEXTAREA|SELECT/.test(a.tagName);
    if (!typing && !$('#modalRoot').innerHTML && !S.panel) render();
  } catch (e) { if (S.data && !S.offline) { S.offline = true; await offlineWhy(e); offlineBar(); } } finally { S.quiet = false; }
}

async function loadDash() {
  if (!(has('pm') || has('head'))) return;
  if (S.dashP) return S.dashP; // already loading: share it
  const who = S.viewAs; // ignore an answer that arrives after switching "View as"
  const key = 'gp_dash_' + (who || 'me');
  if (!S.dash) { try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && c.people) { S.dash = c; S.dashStale = true; } } catch (e) { /* ignore */ } }
  const p = (async () => {
    for (let i = 0; i < 3; i++) {
      try { const d = await api('getDashboard', { weeks: 4 }); if (S.viewAs === who) { S.dash = d; S.dashFailed = false; S.dashStale = false; try { localStorage.setItem(key, JSON.stringify(d)); } catch (e) { /* full */ } } break; }
      catch (e) { if (i < 2) { await new Promise((r) => setTimeout(r, 1200 * (i + 1))); continue; } if (S.viewAs === who && !S.dash) S.dashFailed = true; }
    }
    if (S.dashP === p) S.dashP = null;
  })();
  S.dashP = p;
  return S.dashP;
}

function showApp() {
  $('#signin').hidden = true; $('#app').hidden = false;
  if (!views().some(([k]) => k === S.view)) S.view = views()[0][0];
  const me = S.data.me;
  $('#meName').textContent = me.name || me.email;
  $('#meRole').textContent = me.roles.includes('superadmin') && !S.viewAs ? 'Super admin' : roleTitle(me);
  $('#meAvatar').innerHTML = avatar(me);
  const openProf = () => (typeof openProfileModal === 'function' ? openProfileModal() : null);
  const whoEl = $('.me .who');
  if (whoEl) { whoEl.style.cursor = 'pointer'; whoEl.title = 'My profile & voice print'; whoEl.onclick = openProf; }
  $('#meAvatar').style.cursor = 'pointer'; $('#meAvatar').title = 'My profile & voice print'; $('#meAvatar').onclick = openProf;
  viewAsBar();
  render();
  if (typeof voiceButton === 'function') voiceButton();
  if (typeof nStart === 'function') nStart();
  if (typeof rgStart === 'function') rgStart();
  if (typeof nWidget === 'function') nWidget();
  offlineBar();
}

/* ---------- update bar (top of the window) ---------- */
function updateBar(state, ver, url) {
  const b = $('#updateBar'); b.hidden = false;
  if (state === 'manual') { // Mac / Android manual download
    b.innerHTML = `<span class="dot"></span><span><b>GIE Pulse ${esc(ver)}</b> is out · <span class="ar" dir="rtl">في نسخة جديدة</span></span><button type="button" id="updNow">Download update</button><button type="button" class="later" id="updLater">Later</button>`;
    $('#updNow').onclick = () => {
      window.pulse.downloadUpdate(url);
      b.innerHTML = window.Capacitor
        ? '<span class="dot"></span><span>Open the downloaded APK file to install the update. <span class="ar" dir="rtl">افتح ملف الـ APK اللي نزل عشان تثبت التحديث.</span></span><button type="button" class="later" id="updLater">OK</button>'
        : '<span class="dot"></span><span>Open the downloaded file and drag GIE Pulse to Applications (Replace). <span class="ar" dir="rtl">افتح الملف واسحب الأبلكيشن لـ Applications.</span></span><button type="button" class="later" id="updLater">OK</button>';
      $('#updLater').onclick = () => { b.hidden = true; };
    };
    $('#updLater').onclick = () => { b.hidden = true; };
    return;
  }
  b.innerHTML = state === 'ready'
    ? `<span class="dot"></span><span><b>GIE Pulse ${esc(ver)}</b> is ready · <span class="ar" dir="rtl">في تحديث جديد جاهز</span></span><button type="button" id="updNow">Restart &amp; update</button><button type="button" class="later" id="updLater">Later</button>`
    : `<span class="dot pulse"></span><span>Downloading GIE Pulse ${esc(ver)}… <span class="ar" dir="rtl">بننزّل التحديث</span></span>`;
  const now = $('#updNow'); if (now) now.onclick = () => window.pulse.installUpdate();
  const later = $('#updLater'); if (later) later.onclick = () => { b.hidden = true; };
}

/* ---------- view as (super admin only: preview the app as someone else) ---------- */
function viewAsBar() {
  const box = $('#viewAs');
  if (!S.realMe) S.realMe = S.data.me;
  const admin = (S.realMe.roles || []).includes('superadmin');
  if (!admin) { box.hidden = true; return; }
  box.hidden = false;
  const users = (S.data.users || []).filter((u) => String(u.email).toLowerCase() !== S.realMe.email);
  box.innerHTML = `<label class="va"><span>View as</span><select id="vaSel" aria-label="View the app as"><option value="">Me</option>${users.map((u) => `<option value="${esc(String(u.email).toLowerCase())}" ${S.viewAs === String(u.email).toLowerCase() ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>`;
  $('#vaSel').onchange = async (e) => {
    if (!S.viewAs) S.ownData = S.data; // remember your own view for an instant way back
    S.viewAs = e.target.value || null; S.nav = []; S.dash = null; S.proj = null; S.open = null; S.panel = null;
    document.body.classList.toggle('viewing-as', !!S.viewAs);
    toast(S.viewAs ? 'Viewing as ' + userBy(S.viewAs).name : 'Back to your own view');
    // instant: use the prefetched view, then refresh it quietly
    const cached = S.viewAs ? (S.allLoads || {})[S.viewAs] : S.ownData;
    if (cached) { S.data = cached; } else { S.data = await api('load'); }
    S.loadedAt = 0;
    if (!views().some(([k]) => k === S.view)) S.view = views()[0][0];
    showApp();
    const who = S.viewAs; S.req = null; S.dashP = null;
    quietRefresh(true);
    if (has('pm') || has('head')) loadDash().then(() => { if (S.view === 'project' || S.view === 'department') render(); });
  };
}

async function afterVisible() {
  const d = S.data;
  if (d.newTasks && d.newTasks.length) showNewTasks(d.newTasks);
  else call('markSeen').catch(() => {});
  setTimeout(leavePopups, 900);
  if (typeof mtRestore === 'function') setTimeout(mtRestore, 1400);
  // everything else warms up in the background so clicks later are instant
  if (role() !== 'head' && role() !== 'mgmt') { syncCalendar(true); setInterval(() => syncCalendar(false), 30 * 60 * 1000); }
  if (has('pm') || has('head')) loadDash().then(() => { if (!isMgmt()) managerAlerts(); if (S.view === 'department' || S.view === 'project') render(); });
  if ((S.realMe || d.me).roles.includes('superadmin')) setTimeout(prefetchAll, 8000);
  // statuses stay fresh: every 90 s while the app is open, and right when you come back to it
  setInterval(() => { if (!document.hidden) quietRefresh(); }, 90000);
  startCheers();
  window.addEventListener('focus', () => quietRefresh());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) quietRefresh(); });
}
function prefetchAll() { const at = Date.now(); return api('loadAll').then((m) => { if (!S.writeAt || S.writeAt < at) S.allLoads = m; }).catch(() => {}); }

/* ---------- navigation ---------- */
// Tabs follow each person's position:
//   Head of PMO   → Department · Requests · Reports (he approves; he has no tasks or time off here)
//   Project mgr   → My tasks · My project · Team load · Reports · Time off
//   Coordinator   → My tasks · Time off
//   Super admin   → everything
function role() {
  const r = (S.data && S.data.me.roles) || [];
  if (r.includes('superadmin')) return 'admin';
  if (isMgmt()) return 'mgmt';
  if (r.includes('head') && !r.includes('pm') && !r.includes('coordinator')) return 'head';
  if (r.includes('pm')) return 'pm';
  return 'coordinator';
}
function views() {
  const nReq = S.data ? (S.data.pendingLeaves || 0) + (S.data.pendingExtra || 0) : 0;
  const badge = nReq ? ` <span class="navbadge">${nReq}</span>` : '';
  return {
    mgmt: [['department', 'Department'], ['numbers', 'Dashboard & numbers'], ['reports', 'Reports']],
    head: [['department', 'Department'], ['meetings', 'Meetings'], ['numbers', 'Dashboard & numbers'], ['requests', 'Requests' + badge], ['reports', 'Reports']],
    pm: [['tasks', 'My tasks'], ['project', 'My project'], ['department', 'Team load'], ['meetings', 'Meetings'], ['numbers', 'Dashboard & numbers'], ['reports', 'Reports'], ['leave', 'HR & Time off']],
    coordinator: [['tasks', 'My tasks'], ['meetings', 'Meetings'], ['numbers', 'Dashboard & numbers'], ['leave', 'HR & Time off']],
    admin: [['tasks', 'My tasks'], ['project', 'My project'], ['department', 'Department'], ['meetings', 'Meetings'], ['numbers', 'Dashboard & numbers'], ['reports', 'Reports'], ['leave', 'HR & Time off'], ['requests', 'Requests' + badge]]
  }[role()];
}
/* ---------- navigation with Back ---------- */
// Every move (tab, project, leave type…) remembers where you were, so "← Back" (or Esc / Alt+← / mouse back) returns there.
function snapshot() { return { view: S.view, lv: S.lv ? JSON.parse(JSON.stringify(S.lv)) : null, proj: S.proj, report: S.report ? Object.assign({}, S.report, { preview: null }) : S.report }; }
function pushNav() { S.nav = S.nav || []; S.nav.push(snapshot()); if (S.nav.length > 30) S.nav.shift(); }
function goBack() {
  if (S.bellOpen) { S.bellOpen = false; return bell(); }
  if ($('#modalRoot').innerHTML) { const x = $('#modalRoot').querySelector('[data-close]'); if (x) x.click(); return; }
  const prev = (S.nav || []).pop(); if (!prev) return;
  S.view = prev.view; S.lv = prev.lv; S.proj = prev.proj; if (prev.report) S.report = prev.report; S.panel = null;
  render();
}
function go(view) {
  if (view !== S.view) pushNav();
  S.view = view; S.panel = null;
  render(); // show the page right away; data fills in when it arrives
  if (view === 'leave' || view === 'requests' || view === 'tasks') quietRefresh();
  if ((view === 'project' || view === 'department') && !S.dash) loadDash().then(() => { if (S.view === view) render(); });
}
document.addEventListener('keydown', (e) => {
  const typing = /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '');
  if (e.key === 'Escape' || (e.altKey && e.key === 'ArrowLeft') || (e.key === 'Backspace' && !typing)) { if (e.key !== 'Escape' || !$('#modalRoot').innerHTML || true) { goBack(); e.preventDefault(); } }
});
window.addEventListener('mouseup', (e) => { if (e.button === 3) { e.preventDefault(); goBack(); } });
function render() {
  if (!S.data) return;
  const nav = $('#nav');
  nav.innerHTML = views().map(([k, l]) => `<button type="button" class="${S.view === k ? 'on' : ''}" data-go="${k}">${l}</button>`).join('');
  nav.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)));
  const p = S.data.mySummary.pct;
  const extraMode = (S.view === 'leave' && S.leaveTab === 'extra') || (S.view === 'requests' && S.reqTab === 'extra');
  const recMode = S.view === 'leave' && (S.leaveTab === 'work' || S.leaveTab === 'eval'); // My projects / Evaluation: the normal look
  const leaveMode = (S.view === 'leave' || S.view === 'requests') && !extraMode && !recMode;
  document.body.classList.toggle('mode-leave', leaveMode); // calmer "holiday" look for time off
  document.body.classList.toggle('mode-extra', extraMode); // night-sky + gold for extra hours: it should never look like a leave
  const tm = document.querySelector('meta[name="theme-color"]');
  if (tm) tm.setAttribute('content', extraMode ? '#0B1230' : leaveMode ? '#0F2F38' : '#0E1817');
  const col = extraMode ? '#F5C85F' : leaveMode ? '#F6D58E' : S.view === 'tasks' ? toneColor[tone(p)] : '#C9F26A';
  $('#bandEcg').setAttribute('d', leaveMode ? waveD(9, 6) : ecgPath(50, 38, 8, 300));
  document.body.classList.toggle('stale', !!S.dashStale && (S.view === 'department' || S.view === 'project'));
  $('#bandEcg').setAttribute('stroke', col); $('#markFill').setAttribute('fill', col);
  bell();
  if (typeof mtButton === 'function') mtButton();
  if ((has('pm') || has('head')) && !S.dash && !S.dashP) setTimeout(() => { if (!S.dash && !S.dashP) loadDash().catch(() => {}); }, 1200);
  if (typeof loadMarsad === 'function' && !S.marsad && !S.marsadP) setTimeout(() => { if (!S.marsad && !S.marsadP) loadMarsad(false).catch(() => {}); }, 1800);
  const bb = $('#backBtn'); if (bb) { bb.hidden = !(S.nav && S.nav.length); bb.onclick = goBack; }
  if (S.view !== 'project' && typeof clearProjectTheme === 'function') clearProjectTheme();
  ({ tasks: renderTasks, project: renderProject, department: renderDepartment, meetings: renderMeetings, numbers: renderNumbers, reports: renderReports, leave: renderLeave, requests: renderRequests, person: renderPerson }[S.view] || renderTasks)();
  if (typeof ciSpotlight === 'function') ciSpotlight();
}

/* ---------- MY TASKS ---------- */
function renderTasks() {
  const d = S.data; const sum = d.mySummary; const p = sum.pct; const t = tone(p);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const first = (d.me.name || '').split(' ')[0];
  $('#titlebar').innerHTML = `<div><p>${greet}, ${esc(first)} · Week of ${esc(fmtDate(d.week))}</p><h1>Your week at a glance</h1></div>
    <div class="row" style="gap:8px;flex-wrap:wrap">${ciButton()}<button class="btn light" type="button" id="btnMine">+ Add my task</button><button class="btn ghostlight" type="button" id="btnLog">+ Outside work</button></div>`;
  const bc = $('#btnCheck'); if (bc) bc.onclick = () => openCheck('in');
  const bo = $('#btnCheckOut'); if (bo) bo.onclick = () => openCheck('out');
  $('#btnLog').onclick = openLogExtra;
  $('#btnMine').onclick = () => openMyTask();

  const hist = d.myHistory || [];
  const two = hist.length >= 2 && hist[hist.length - 1] > 100 && hist[hist.length - 2] > 100;
  const tag = hashtag(p, two, d.me.hashtagsOff, hist.length >= 2 ? hist[hist.length - 2] : 0);
  const ring = (251.3 * (1 - Math.min(p, 100) / 100)).toFixed(1);
  const tasks = d.myTasks.slice().sort((a, b) => order(a) - order(b) || PRIO[prioOf(a)].rank - PRIO[prioOf(b)].rank || String(a.due || '9999-12-31').localeCompare(String(b.due || '9999-12-31')));
  const proposed = tasks.filter((x) => x.status === 'proposed');
  const packed = tasks.filter((x) => x.pack); const single = tasks.filter((x) => !x.pack);
  const doneN = tasks.filter((x) => x.status === 'done' || x.status === 'longer').length;
  const blocked = tasks.filter((x) => x.status === 'notdone').length;
  const open = tasks.filter((x) => x.status === 'open').length;
  const coOnly = isCoordinatorOnly();
  const iuDone = r1(tasks.filter((x) => x.status === 'done' || x.status === 'longer').reduce((a, x) => a + impactUnits(x), 0));
  const iuOpen = r1(tasks.filter((x) => x.status === 'open' || x.status === 'notdone').reduce((a, x) => a + impactUnits(x), 0));
  const iuTotal = r1(iuDone + iuOpen);
  const iuPct = iuTotal ? Math.round(iuDone / iuTotal * 100) : 0;
  const mxOn = !!(S.mxTab && S.mxTab !== 'all');
  const shown = tasks.filter((x) => {
    if (mxOn && prioOf(x) !== S.mxTab) return false;
    if (S.taskFilter) return S.taskFilter === 'done' ? (x.status === 'done' || x.status === 'longer') : x.status === S.taskFilter;
    return true;
  });
  const packGroups = {};
  shown.filter((x) => x.pack).forEach((t) => { const k = t.pack + '|' + t.packWeek + '|' + t.projectId; (packGroups[k] = packGroups[k] || []).push(t); });
  const workItems = Object.values(packGroups).map((list) => ({
    kind: 'pack', list,
    rank: Math.min(...list.map((t) => PRIO[prioOf(t)].rank)),
    due: list.map((t) => t.due || '9999-12-31').sort()[0]
  })).concat(shown.filter((x) => !x.pack).map((t) => ({
    kind: 'task', t,
    rank: PRIO[prioOf(t)].rank,
    due: t.due || '9999-12-31'
  }))).sort((a, b) => a.rank - b.rank || String(a.due).localeCompare(String(b.due)));
  const renderWork = () => {
    if (!workItems.length) {
      return mxOn ? '<div class="card empty">Nothing in this box right now. <span class="ar" dir="rtl">مفيش حاجة هنا دلوقتي</span></div>'
        : S.taskFilter ? '<div class="card empty">Nothing here right now.</div>'
          : `<div class="card empty">No tasks yet. As soon as you start, your work shows up here.<span class="ar" dir="rtl">لسه مفيش تاسكات.. أول ما تبدأ هيبان شغلك هنا</span></div>`;
    }
    const out = []; let buf = [];
    const flush = () => { if (buf.length) { out.push(buf.length === 1 ? `<div class="stack">${buf.map(taskCard).join('')}</div>` : `<div class="grid g2">${buf.map(taskCard).join('')}</div>`); buf = []; } };
    workItems.forEach((it) => { if (it.kind === 'pack') { flush(); out.push(packCards(it.list)); } else buf.push(it.t); });
    flush();
    return out.join('');
  };
  const m = S.meet;

  $('#view').innerHTML = `
    <div class="grid g3">
      <div class="card float ${t} tone-bg" style="position:relative">
        <div class="ring">
          <svg width="96" height="96" viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="40" fill="none" stroke="rgba(28,29,26,.08)" stroke-width="10"/><circle class="v" cx="48" cy="48" r="40" fill="none" stroke="${toneColor[t]}" stroke-width="10" stroke-linecap="round" stroke-dasharray="251.3" stroke-dashoffset="${ring}"/></svg>
          <div class="stack" style="gap:4px">
            <span class="label">Your load &amp; impact ${iuTip()}</span>
            <span class="big tone-t">${p}%</span>
            <span style="font-size:13px;color:var(--ink-2)">${r1(sum.total)} of ${sum.capacity} h · ${toneLabel(p)}</span>
            <span style="font-size:12.5px;color:var(--ink-2)">Impact: <b>${iuDone} IU</b> done${iuOpen ? ` · ${iuOpen} IU open` : ''}</span>
            ${tag ? `<span class="tag" style="background:rgba(255,255,255,.7)"><span class="tone-t">${esc(tag)}</span></span>` : ''}
          </div>
        </div>
        <div id="floater"></div>
      </div>
      <div class="card float stack" style="justify-content:space-between">
        <span class="label">Tasks this week</span>
        <div class="row counters" style="gap:10px;align-items:stretch">
          ${[['done', doneN, 'done', ''], ['open', open, 'open', ''], ['notdone', blocked, 'canceled', 'color:var(--over-t)']].map(([k, n, l, c]) => `<button type="button" class="counter${S.taskFilter === k ? ' on' : ''}" data-tfilter="${k}" title="Show ${l} tasks"><span class="big" style="${c}">${n}</span><span class="muted" style="font-size:13px">${l} ›</span></button>`).join('')}
        </div>
        <div style="font-size:12px;color:var(--ink-2)">Tasks ${r1(sum.tasks)} h done${sum.planned ? ` · ${r1(sum.planned)} h open` : ''} · <b>${iuDone} IU</b> · outside ${r1(sum.extra)} h${sum.bd ? ` · BD ${r1(sum.bd)} h` : ''}</div>
      </div>
      <div class="card float stack">
        <div class="between"><span class="label">Meetings · Google Calendar</span>
          <button class="btn small" type="button" id="btnSync" aria-label="Refresh meetings"><svg class="${m.syncing ? 'spin' : ''}" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M13.5 8 A5.5 5.5 0 1 1 11.8 4"/><path d="M12 1 V4.2 H8.8"/></svg></button></div>
        <div class="row" style="align-items:baseline"><span class="big">${r1(m.hours || sum.meetings)} h</span><span class="muted" style="font-size:13px">this week · ${m.count} meetings</span></div>
        <div class="between" style="font-size:13px"><span style="color:var(--ink-2)">Recurring (same time every day/week)</span><b class="mono">${r1(m.recurring)} h</b></div>
        <div class="between" style="font-size:13px"><span style="color:var(--ink-2)">Added during the week</span><b class="mono">${r1(m.added)} h</b></div>
        ${m.newText ? `<div class="note" style="background:var(--calm-bg);color:var(--calm-t);font-size:12px;padding:8px 10px">${esc(m.newText)}</div>` : ''}
        ${meetingList(m.events)}
        <span class="muted" style="font-size:11px">${m.syncing ? 'Checking your calendar…' : m.syncedAt ? 'Synced ' + timeAgo(m.syncedAt) + ' · checks every 30 min' : 'Connect happens on first sync'}</span>
      </div>
    </div>
    ${(d.myEvents || []).length ? `<div class="stack" style="gap:10px">${d.myEvents.map(eventCard).join('')}</div>` : ''}
    ${proposed.length ? `<div class="card" style="background:#FFFBF0;border:1.5px solid #E8B04B;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><b>📋 ${proposed.length} proposed task${proposed.length > 1 ? 's' : ''} from a meeting</b><div class="muted" style="font-size:12.5px" dir="rtl">راجعهم تحت: وافق على الكل أو تاسك تاسك، أو ارفض اللي مش تبعك.</div></div>${proposed.length > 1 ? '<button class="btn dark small" type="button" id="btnAccAll">✓ Accept all · موافقة على الكل</button>' : ''}</div>` : ''}
    <div class="between" id="taskList"><h2 style="margin:8px 0 0;font-size:20px">${{ done: 'Done this week', open: 'Open tasks', notdone: 'Canceled tasks' }[S.taskFilter] || 'To do this week'}</h2>${S.taskFilter || mxOn ? '<button class="btn small" type="button" data-tfilter="">Show all</button>' : ''}</div>
    ${tasks.length ? mxTabs(tasks) : ''}
    ${renderWork()}`;

  $('#btnSync').onclick = () => syncCalendar(false, true);
  $('#view').querySelectorAll('[data-mdone]').forEach((b) => (b.onclick = () => {
    const m = meetDoneMap(); const k = b.dataset.mdone;
    if (m[k]) delete m[k]; else m[k] = 1;
    meetDoneSave(m); render();
  }));
  const accAll = $('#btnAccAll'); if (accAll) accAll.onclick = async () => { await call('respondMeetingTask', { ids: proposed.map((x) => x.id), decision: 'accept' }); toast('✓ Accepted all meeting tasks'); await refresh(); };
  bindMxTabs();
  $('#view').querySelectorAll('[data-tfilter]').forEach((b) => (b.onclick = () => { const k = b.dataset.tfilter; if (!k) { S.taskFilter = ''; S.mxTab = ''; } else S.taskFilter = S.taskFilter === k ? '' : k; render(); if (S.taskFilter) { const el = $('#taskList'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }));
  $('#view').querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => taskAction(b.dataset.id, b.dataset.act, b)));
  $('#view').querySelectorAll('.desc').forEach((p) => (p.onclick = () => p.classList.toggle('open')));
  $('#view').querySelectorAll('[data-evcancel]').forEach((b) => (b.onclick = async () => { await call('cancelLeave', { id: b.dataset.evcancel }); toast('Event days removed'); await refresh(); }));
  $('#view').querySelectorAll('[data-opt]').forEach((b) => (b.onclick = () => { S.panel.opt = Number(b.dataset.opt); render(); }));
  $('#view').querySelectorAll('[data-why]').forEach((b) => (b.onclick = () => { S.panel.why = b.dataset.why; render(); }));
  const ph = $('#panelHours'); if (ph) ph.oninput = () => { S.panel.opt = Number(ph.value) || 0; };
  const pf = $('#panelForever'); if (pf) pf.onchange = () => { S.panel.forever = !!pf.checked; render(); };
  const note = $('#panelNote'); if (note) note.oninput = () => { S.panel.note = note.value; };
  bindPacks($('#view'));
}
const order = (t) => ({ proposed: 0, open: 1, notdone: 2, longer: 3, done: 4 }[t.status] ?? 5);
const sizeColor = { easy: '#7CC6A6', medium: '#7FA6E0', hard: '#E8B04B', veryLarge: '#E07A5F', grandDay: '#C2410C' };
const sizeName = { easy: 'Easy', medium: 'Medium', hard: 'Hard', veryLarge: 'Very large', grandDay: 'Grand day' };
const IMP_MULT = { do: 1.5, plan: 1.25, quick: 1.0, later: 0.5 };
const SENS_META = {
  do: { label: 'Critical', ar: 'حساسية عالية', c: '#B23A26', bg: '#FCE6E1' },
  plan: { label: 'High impact', ar: 'تأثير قوي', c: '#1F6B47', bg: '#E3F3EA' },
  quick: { label: 'Operational', ar: 'تشغيلي', c: '#8A5D00', bg: '#FBF0D9' },
  later: { label: 'Low impact', ar: 'أثر محدود', c: '#5B5A54', bg: '#EFEEE9' }
};
const isCoordinatorOnly = () => role() === 'coordinator';
function sensOf(t) { const k = typeof prioOf === 'function' ? prioOf(t) : (PRIO[t && t.priority] ? t.priority : 'plan'); return Object.assign({ key: k, mult: IMP_MULT[k] || 1 }, SENS_META[k] || SENS_META.plan); }
function impactUnits(t) { const h = Number(t && (t.actualHours || t.hours)) || 0; const k = typeof prioOf === 'function' ? prioOf(t) : 'plan'; return Math.round(h * (IMP_MULT[k] || 1) * 10) / 10; }
const IU_TIP_TEXT = 'Impact Units (IU) = Difficulty (Easy 1 · Medium 3 · Hard 6 · Very large 10 · Grand day 16) × Sensitivity (Critical 1.5× · High impact 1.25× · Operational 1.0× · Low 0.5×). Measures real value & criticality, not just time.';
function iuTip() { return `<button type="button" class="iu-info" data-iutip="1" title="${esc(IU_TIP_TEXT)}" aria-label="How Impact Units are calculated">!</button>`; }
if (!window._iuBound) {
  window._iuBound = true;
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-iutip]');
    if (!b) return;
    e.stopPropagation();
    modal(`<h2>Impact Units (IU)</h2>
      <p class="muted" style="margin:4px 0 12px">How we measure real work impact — without turning your day into a clock.</p>
      <div class="stack" style="gap:10px;font-size:13.5px;line-height:1.6">
        <div class="note" style="background:var(--paper);color:var(--ink)"><b>Formula:</b> <code>Impact Units = Difficulty × Sensitivity</code><br>
          <span class="muted" style="font-size:12px">Difficulty: Easy (1) · Medium (3) · Hard (6) · Very large (10) · Grand day (16)</span><br>
          <span class="muted" style="font-size:12px">Sensitivity: Critical (1.5×) · High impact (1.25×) · Operational (1.0×) · Low impact (0.5×)</span></div>
        <div class="note" style="background:var(--calm-bg);color:var(--calm-t)" dir="rtl"><b>ليه بنحسبها كده؟</b><br>عشان نقيس <b>القيمة والأثر الحقيقي</b> للشغل مش مجرد عدد ساعات. التاسك الحساسة اللي بتأثر على نجاح الإيفنت أو العميل ليها وزن وأثر أكبر بكتير من الشغل الروتيني، وفي نفس الوقت تشتغل بمرونة من غير إحساس عدّاد الوقت.</div>
      </div>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn dark" type="button" data-close>Got it</button></div>`);
  });
}

function taskCard(t) {
  const d = S.data; const pr = { name: projectLabel(t.projectId) };
  const pend = (d.myRequests || []).find((r) => r.taskId === t.id);
  const isNew = (d.newTasks || []).some((n) => n.id === t.id);
  const p = S.panel && S.panel.id === t.id ? S.panel : null;
  const chip = (on) => `chip${on ? ' on' : ''}`;
  const coOnly = isCoordinatorOnly();
  const iu = impactUnits(t); const sens = sensOf(t);
  const voiceAtt = parseAtt(t.attachments).find((a) => a.type === 'voice');
  let foot = '';
  if (p) {
    const s = d.settings;
    const opts = p.kind === 'done'
      ? [...new Set([0.5, 1, 2, 3, 6, 8, Number(t.hours) || 1])].sort((a, b) => a - b)
      : p.kind === 'low' ? [t.hours + 2, t.hours + 4, t.hours * 2] : p.kind === 'longer' ? [1, 2, 6, 12] : [];
    const fmt = (v) => (p.kind === 'done' ? (v < 1 ? Math.round(v * 60) + ' min' : v + ' h') : p.kind === 'low' ? v + ' h' : v === 6 ? '+1 day' : v === 12 ? '+2 days' : '+' + v + ' h');
    const whys = p.kind === 'not' ? s.reasonsNotDone : s.reasonsLonger;
    foot = `<div class="panel">
      <span class="label">${p.kind === 'done' ? 'How long did it take? · <span dir="rtl">خلصتها في قد إيه؟</span>' : p.kind === 'low' ? 'How many hours does it really need?' : p.kind === 'not' ? 'Why was it canceled?' : 'How much longer did it take?'}</span>
      ${opts.length ? `<div class="chips">${opts.map((v) => `<button type="button" class="${chip(Number(p.opt) === Number(v))}" data-opt="${v}">${fmt(v)}</button>`).join('')}</div>` : ''}
      ${p.kind === 'done' ? `<div class="row" style="gap:8px"><input class="field" id="panelHours" type="number" min="0.25" step="0.25" value="${esc(p.opt || t.hours)}" style="width:110px" aria-label="Actual hours"><span class="muted" style="font-size:12.5px">hours · تقدر تكتب أي وقت</span></div>` : ''}
      ${p.kind === 'not' ? `<span class="label">Reason</span><div class="chips">${whys.map((w) => `<button type="button" class="${chip(p.why === w)}" data-why="${esc(w)}">${esc(w)}</button>`).join('')}</div><label class="row" style="gap:8px;font-size:13px;cursor:pointer"><input type="checkbox" id="panelForever" ${p.forever ? 'checked' : ''}><span>Cancel forever · <span dir="rtl">إلغاء نهائي (إخفاء من القائمة)</span></span></label>` : ''}
      <input class="field" id="panelNote" type="text" placeholder="Note (optional)" aria-label="Note" value="${esc(p.note || '')}">
      <div class="row" style="justify-content:flex-end"><button class="btn link" type="button" data-act="cancel" data-id="${t.id}">Cancel</button><button class="btn dark" type="button" data-act="submit" data-id="${t.id}">${p.kind === 'done' ? '✓ Confirm Done' : p.kind === 'not' ? (p.forever ? 'Cancel forever' : 'Save') : 'Send to PM'}</button></div>
    </div>`;
  } else if (t.status === 'proposed') {
    foot = `<div class="note" style="background:#FFFBF0;color:#87570A;margin-bottom:6px">📋 Proposed from meeting · by ${esc(userBy(t.createdBy).name)}</div>
      <div class="actions"><button class="btn dark" type="button" data-act="accept" data-id="${t.id}">✓ Accept · موافق</button><button class="btn" type="button" data-act="decline" data-id="${t.id}" style="color:var(--over-t)">✕ Decline · رفض</button></div>`;
  } else if (t.status === 'open') {
    foot = `<div class="actions"><button class="btn dark" type="button" data-act="done" data-id="${t.id}">Done</button><button class="btn" type="button" data-act="not" data-id="${t.id}">Canceled</button></div>`;
  } else if (t.status === 'done') {
    foot = `<div class="note" style="background:var(--calm-bg);color:var(--calm-t)">✓ Done · ${r1(iu)} IU (${r1(t.actualHours || t.hours)} h) counted <button class="btn link" type="button" data-act="undo" data-id="${t.id}" style="margin-left:8px">Undo</button></div>`;
  } else if (t.status === 'longer') {
    foot = `<div class="note" style="background:var(--calm-bg);color:var(--calm-t)">✓ Done · extra effort sent to your PM${pend ? ' — waiting' : ''}</div>`;
  } else if (t.status === 'notdone') {
    foot = `<div class="note" style="background:var(--over-bg);color:#8E2B1B">Canceled · ${esc(t.reason)} <button class="btn link" type="button" data-act="reopen" data-id="${t.id}" style="margin-left:8px">Reopen</button></div>`;
  }
  if (pend && pend.kind === 'low' && !p) foot = `<div class="note" style="background:var(--work-bg);color:var(--work-t)">Asked PM for ${esc(pend.toHours)} h · waiting</div>` + (t.status === 'open' ? foot : '');
  return `<article class="card lift task ${t.status === 'done' || t.status === 'longer' ? 'done' : ''}">
    <div class="stripe" style="background:${sizeColor[t.size] || '#B9B6AD'}"></div>
    <div class="body">
      <div class="between"><span class="row" style="gap:6px;flex-wrap:wrap"><span class="pill">${typeof pjDot === 'function' ? pjDot(t.projectId) : ''}${esc(pr.name)}</span>${prioChip(t)}<span class="sens-badge" style="color:${sens.c};background:${sens.bg}">${esc(sens.label)}</span></span><span class="row" style="gap:8px">${voiceAtt ? `<a class="voice-badge" href="${esc(voiceAtt.url)}" target="_blank" rel="noopener" title="Listen to the voice note">🎙️ Voice note</a>` : ''}${isNew ? '<span class="new-badge">NEW</span>' : ''}${t.due && t.status === 'open' && String(t.due).slice(0, 10) < todayYmd() ? `<span style="font-size:12px;font-weight:600;color:var(--work-t)" title="The due date has passed">Due date passed · ${esc(fmtDate(t.due))}</span>` : `<span class="muted" style="font-size:12px">${t.due ? 'Due ' + esc(fmtDate(t.due)) : ''}</span>`}${canEdit(t) && t.status === 'open' ? `<button type="button" class="btn link editbtn" data-edit="${esc(t.id)}" aria-label="Edit task" title="Edit">✏️</button>` : ''}</span></div>
      <h4>${esc(t.title)}</h4>
      ${t.desc ? `<p class="desc" dir="auto" tabindex="0" title="Click to read all">${esc(t.desc)}</p>` : ''}
      ${attachChips(t.attachments)}
      <div class="row" style="align-items:baseline;gap:10px"><span class="mono" style="font-size:24px;font-weight:700">${r1(iu)} <small style="font-size:13px;font-weight:600">IU</small></span><span class="muted" style="font-size:13px">${esc(sizeName[t.size] || '')} · ${r1(t.actualHours || t.hours)} h</span>
        ${t.status === 'open' && !p && !pend ? `<button class="btn link" type="button" data-act="low" data-id="${t.id}" style="margin-left:auto;font-size:13px">Time too low?</button>` : ''}</div>
      ${foot}
    </div></article>`;
}

async function taskAction(id, act) {
  const t = S.data.myTasks.find((x) => x.id === id);
  if (act === 'accept') { await call('respondMeetingTask', { taskId: id, decision: 'accept' }); toast('✓ Added to your tasks'); return refresh(); }
  if (act === 'decline') {
    modal(`<h2>Decline meeting task</h2><p class="muted" style="margin:4px 0 10px">${esc(t.title)}</p>
      <input class="field" id="decWhy" placeholder="Reason (optional) · السبب باختصار" dir="auto">
      <div class="row" style="justify-content:flex-end;gap:8px;margin-top:12px"><button class="btn link" type="button" data-close>Cancel</button><button class="btn dark" type="button" id="decGo">Decline &amp; Notify</button></div>`, (dlg, close) => {
      dlg.querySelector('#decGo').onclick = async () => { const reason = dlg.querySelector('#decWhy').value.trim(); close(); await call('respondMeetingTask', { taskId: id, decision: 'decline', reason }); toast('Declined'); await refresh(); };
    });
    return;
  }
  if (act === 'done') { S.panel = { id, kind: 'done', opt: Number(t.hours) || 1, note: '' }; return render(); }
  if (act === 'longer') { S.panel = { id, kind: 'longer', opt: 1, why: S.data.settings.reasonsLonger[0], note: '' }; return render(); }
  if (act === 'not') { S.panel = { id, kind: 'not', why: S.data.settings.reasonsNotDone[0], note: '' }; return render(); }
  if (act === 'low') { S.panel = { id, kind: 'low', opt: t.hours + 2, note: '' }; return render(); }
  if (act === 'cancel') { S.panel = null; return render(); }
  // Instant: the card changes right away, the save happens in the background (in order).
  const p = act === 'submit' ? S.panel : null; S.panel = null;
  let payload = null; let local = null;
  if (p && p.kind === 'done') {
    const ah = Math.max(0.25, Math.round((Number(p.opt) || Number(t.hours) || 1) * 4) / 4);
    payload = ['setTaskStatus', { taskId: id, status: 'done', actualHours: ah, note: p.note }];
    local = { status: 'done', actualHours: ah };
    float('+' + r1(ah) + ' h · +' + r1(impactUnits(Object.assign({}, t, { actualHours: ah }))) + ' IU');
  }
  if (act === 'undo' || act === 'reopen') { payload = ['setTaskStatus', { taskId: id, status: 'open' }]; local = { status: 'open', reason: '' }; }
  if (p && p.kind === 'longer') { payload = ['setTaskStatus', { taskId: id, status: 'longer', extraHours: p.opt, reason: p.why, note: p.note }]; local = { status: 'longer', actualHours: t.hours, reason: p.why }; float('+' + r1(t.hours) + ' h · +' + r1(impactUnits(t)) + ' IU'); }
  if (p && p.kind === 'not') {
    const st = p.forever ? 'canceled_forever' : 'notdone';
    payload = ['setTaskStatus', { taskId: id, status: st, reason: p.why, note: p.note }];
    if (p.forever) S.data.myTasks = S.data.myTasks.filter((x) => x.id !== id);
    else local = { status: 'notdone', reason: p.why };
  }
  if (p && p.kind === 'low') { payload = ['requestTimeChange', { taskId: id, toHours: p.opt, note: p.note }]; S.data.myRequests = (S.data.myRequests || []).concat([{ taskId: id, kind: 'low', toHours: p.opt }]); toast('Sent to your PM for approval'); }
  if (!payload) return render();
  const before = Object.assign({}, t);
  if (local) {
    // what a task adds to this week's load: done → the hours it took, open → its planned hours, canceled → nothing
    const counts = (x) => (x.status === 'done' || x.status === 'longer' ? Number(x.actualHours || x.hours) || 0 : x.status === 'open' ? Number(x.hours) || 0 : 0);
    const prevH = counts(t);
    Object.assign(t, local); if (local.status === 'notdone' && !t.doneAt) t.doneAt = new Date().toISOString();
    const sum = S.data.mySummary; const dh = counts(t) - prevH;
    if (dh && sum) { sum.total = r1(sum.total + dh); sum.pct = sum.capacity ? Math.round(sum.total / sum.capacity * 100) : 0; }
  }
  render();
  S.qn = (S.qn || 0) + 1;
  S.writeQ = (S.writeQ || Promise.resolve()).then(() => call(payload[0], payload[1], true))
    .then(() => { S.qn--; S._fresh = Date.now(); if (!S.qn && !S.panel) render(); })
    .catch(() => { S.qn--; Object.assign(t, before); render(); });
}
// Upload to the PM's own Drive. The first time, Google asks the PM to allow Drive access.
async function driveUploadWithConsent(payload) { return withDrive(() => window.pulse.driveUpload(payload)); }
async function withDrive(fn) {
  try { return await fn(); }
  catch (e) {
    if (!/needs_drive/.test(e.message || '')) throw e;
    const ok = await new Promise((res) => modal(`<h2>Allow Drive access</h2><p class="muted" style="margin:6px 0 0;line-height:1.6">To attach files, GIE Pulse saves them in <b>your own</b> Google Drive (My Drive — move them to any folder you like) and shares them with the person on the task. Google will ask you once.</p><p class="muted" dir="rtl" style="margin:6px 0 0">الملفات بتتحفظ على الدرايف بتاعك وبتتشير للي عليه التاسك. جوجل هتسألك مرة واحدة بس.</p>
      <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn link" type="button" data-close>Not now</button><button class="btn dark" type="button" id="goDrive">Continue</button></div>`, (dlg, close) => { modal.onClose = () => res(false); dlg.querySelector('#goDrive').onclick = () => { modal.onClose = null; close(); res(true); }; }));
    if (!ok) throw new Error('needs_drive');
    await window.pulse.auth.signIn();
    return fn();
  }
}

// Before a task goes out: make sure the person on it can EDIT every linked Google Doc / Sheet / Slides / Drive file.
// If not, one popup lists them and fixes the sharing in one click (needs edit/share rights on the file).
const isDriveLink = (u) => /^(https:\/\/)(docs|drive)\.google\.com\//.test(String(u));
async function ensureEditors(atts, email) {
  const links = (atts || []).filter((a) => a.type === 'link' && isDriveLink(a.url));
  if (!email || !links.length) return true;
  const who = userBy(email).name || email;
  let checks;
  try { checks = await withDrive(() => Promise.all(links.map((a) => window.pulse.driveCheck({ url: a.url, email }).then((r) => ({ a, r })).catch((e) => ({ a, r: { error: e.message } }))))); }
  catch (e) { return true; } // no Drive access: keep the reminder only
  const missing = checks.filter((c) => c.r && c.r.id && !c.r.canEdit);
  const unknown = checks.filter((c) => c.r && c.r.error);
  if (!missing.length && !unknown.length) return true;
  return new Promise((res) => modal(`<div class="row" style="gap:12px;align-items:flex-start"><span style="font-size:26px" aria-hidden="true">🔐</span><div style="flex:1"><h2 style="margin:0">${esc(who)} can't edit ${missing.length + unknown.length === 1 ? 'this file' : 'these files'}</h2>
      <p class="muted" style="margin:6px 0 10px" dir="rtl">${esc(who)} مش واخد صلاحية Editor على الملفات دي. تحب نحوّلها له دلوقتي من هنا؟</p>
      <div class="stack" style="gap:6px">${missing.map((c) => `<div class="att" style="max-width:none">${attIcon(c.a)}<span>${esc(c.r.name || c.a.name)}</span><i class="acc">${esc(c.r.currentRole === 'none' ? 'no access' : c.r.currentRole)}</i></div>`).join('')}
      ${unknown.map((c) => `<div class="att" style="max-width:none">${attIcon(c.a)}<span>${esc(c.a.name)}</span><i class="acc">can't check</i></div>`).join('')}</div>
      ${missing.some((c) => !c.r.canShare) ? '<p class="muted" style="font-size:12.5px;margin:8px 0 0">Some files can only be shared by their owner — you may need to ask them.</p>' : ''}</div></div>
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn link" type="button" id="edSkip">Send anyway</button><button class="btn dark" type="button" id="edFix">Make ${esc(String(who).split(' ')[0])} an editor</button></div>`,
  (dlg, close) => {
    modal.onClose = () => res(true);
    dlg.querySelector('#edSkip').onclick = () => { modal.onClose = null; close(); res(true); };
    dlg.querySelector('#edFix').onclick = async () => {
      const b = dlg.querySelector('#edFix'); b.disabled = true; b.textContent = 'Updating…';
      const results = await Promise.all(missing.map((c) => window.pulse.driveGrant({ url: c.a.url, email, role: 'writer' }).then(() => true).catch(() => false)));
      const ok = results.filter(Boolean).length;
      toast(ok === missing.length ? '✓ ' + who + ' can edit now' : ok + ' of ' + missing.length + ' updated — ask the file owner for the rest');
      modal.onClose = null; close(); res(true);
    };
  }));
}
function linkReminder(access) {
  modal(`<div class="row" style="gap:12px;align-items:flex-start"><span style="font-size:26px" aria-hidden="true">🔗</span><div><h2 style="margin:0">Check who can open it</h2>
    <p class="muted" style="margin:6px 0 0;line-height:1.6">Open the link → <b>Share</b> → General access → <b>GIE</b> (or the person) as <b>${access === 'edit' ? 'Editor' : 'Viewer'}</b>. Otherwise the person on the task will get “Request access”.</p>
    <p class="muted" dir="rtl" style="margin:6px 0 0;line-height:1.6">افتح اللينك ← Share ← خلّيه ${access === 'edit' ? 'Editor' : 'Viewer'} لناس GIE أو للشخص، عشان يقدر يفتحه من غير ما يطلب صلاحية.</p></div></div>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn dark" type="button" data-close>Got it</button></div>`);
}

// Attachments: one quiet row of chips. Opens in the browser (Drive / Sheets / files).
function parseAtt(v) { try { const a = typeof v === 'string' ? JSON.parse(v || '[]') : v; return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function attIcon(a) {
  if (a.type === 'voice') return '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><rect x="6" y="1.5" width="4" height="8" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  const n = String(a.name || a.url).toLowerCase(); const u = String(a.url);
  if (/spreadsheets|\.xlsx?$|\.csv$/.test(n + ' ' + u)) return '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="1.5" width="12" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 6h12M2 10h12M7 6v8.5" stroke="currentColor" stroke-width="1.2"/></svg>';
  if (/\.pdf$/.test(n)) return '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5h5.5L13 5v9.5H4z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6 9h5M6 11.5h3.5" stroke="currentColor" stroke-width="1.2"/></svg>';
  if (a.type === 'file') return '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5h5.5L13 5v9.5H4z" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
  return '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 9.5l3-3M7 4.5l1.2-1.2a2.6 2.6 0 0 1 3.7 3.7L10.7 8.2M9 11.5l-1.2 1.2a2.6 2.6 0 0 1-3.7-3.7L5.3 7.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
}
function attachChips(v, max = 3) {
  const list = parseAtt(v); if (!list.length) return '';
  const shown = list.slice(0, max); const more = list.length - shown.length;
  return `<div class="atts">${shown.map((a) => `<a class="att" href="${esc(a.url)}" target="_blank" rel="noopener" title="${esc(a.url)}">${attIcon(a)}<span>${esc(a.name || 'Link')}</span>${a.access ? `<i class="acc">${a.access === 'edit' ? 'edit' : 'view'}</i>` : ''}</a>`).join('')}${more > 0 ? `<span class="att more">+${more}</span>` : ''}</div>`;
}

function float(text) { setTimeout(() => { const f = $('#floater'); if (f) f.innerHTML = `<span class="floater tone-t">${esc(text)}</span>`; }, 50); }

function showNewTasks(list) {
  const coOnly = isCoordinatorOnly();
  const hours = list.reduce((a, t) => a + Number(t.hours || 0), 0);
  const iuSum = r1(list.reduce((a, t) => a + impactUnits(t), 0));
  const p = S.data.mySummary.pct; const t = tone(p);
  modal(`<div class="row" style="gap:12px"><span class="avatar" style="border-radius:14px;width:44px;height:44px;background:var(--ink);font-family:var(--mono)">${list.length}</span>
      <div><h2>New tasks for you</h2><p class="muted" style="margin:2px 0 0;font-size:13px">Assigned since you last opened GIE Pulse</p></div></div>
    ${list.map((x) => `<div class="card" style="padding:0;display:flex;overflow:hidden;border-radius:16px"><span style="width:6px;background:${sizeColor[x.size] || '#B9B6AD'}"></span>
      <div class="between" style="flex:1;padding:12px 14px"><div><div style="font-weight:600">${esc(x.title)}</div><div class="muted" style="font-size:12px">${esc(projectLabel(x.projectId))}${x.due ? ' · Due ' + esc(fmtDate(x.due)) : ''} · from ${esc(userBy(x.createdBy).name)}</div></div><b class="mono" style="font-size:18px">${r1(impactUnits(x))} IU</b></div></div>`).join('')}
    <div class="note ${t} tone-bg" style="font-weight:500;color:var(--ink)">These add <b>${r1(hours)} h</b> (${iuSum} IU) to your week · you are at <b>${p}%</b> now</div>
    <button class="btn dark" type="button" data-close style="min-height:48px">See my tasks</button>`);
  modal.onClose = () => call('markSeen').catch(() => {});
}

// This week's meetings from Google Calendar: day, time, title, and a Join button for Meet/Zoom links.
function meetDoneKey() { return 'gp_mdone_' + String(((S.data && S.data.me && S.data.me.email) || 'me')).toLowerCase(); }
function meetDoneMap() { try { return JSON.parse(localStorage.getItem(meetDoneKey()) || '{}'); } catch (e) { return {}; } }
function meetDoneSave(m) { try { localStorage.setItem(meetDoneKey(), JSON.stringify(m)); } catch (e) {} }
function meetingList(events) {
  if (!events || !events.length) return '';
  const now = Date.now(); const today = todayYmd(); const doneMap = meetDoneMap();
  const list = events.filter((e) => {
    const mk = (e.id || e.title || '') + '|' + (e.start || '');
    const pastDay = e.end && ymd(new Date(e.end)) < today;
    const isDone = Date.parse(e.end) < now || !!doneMap[mk];
    return !(!e.recurring && isDone && pastDay);
  }).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const tm = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `<div class="meetlist" role="list">${list.map((e) => {
    const mk = (e.id || e.title || '') + '|' + (e.start || '');
    const manualDone = !!doneMap[mk];
    const timePast = Date.parse(e.end) < now;
    const past = timePast || manualDone;
    const live = !past && Date.parse(e.start) <= now + 10 * 60000 && Date.parse(e.end) >= now;
    return `<div class="mrow ${past ? 'past' : ''} ${live ? 'live' : ''}" role="listitem"><div class="mwhen"><b>${esc(day(e.start))}</b><span>${esc(tm(e.start))}–${esc(tm(e.end))}</span></div>
      <div class="mtitle" dir="auto" title="${esc(e.title)}">${esc(e.title || 'Meeting')}${e.recurring ? ' <i class="rec" title="Recurring">↻</i>' : ''}</div>
      ${past ? (manualDone && !timePast ? `<button type="button" class="mdone mdone-undo" data-mdone="${esc(mk)}" title="Undo finished">✓ Done</button>` : '<span class="mdone">✓ Done</span>')
        : live ? `<span class="row" style="gap:4px"><a class="join" href="${esc(e.join || e.open || '#')}" target="_blank" rel="noopener">● Live</a><button type="button" class="mdone-btn" data-mdone="${esc(mk)}" title="Mark meeting as finished" aria-label="Mark meeting as finished">✓</button></span>`
        : e.join ? `<a class="join" href="${esc(e.join)}" target="_blank" rel="noopener">Join</a>` : e.open ? `<a class="openev" href="${esc(e.open)}" target="_blank" rel="noopener" aria-label="Open in Google Calendar">↗</a>` : ''}</div>`; }).join('')}</div>`;
}

// A task for yourself: title, project, size, assigned task date (today or yesterday), required due date, and optional already-done hours.
function openMyTask() {
  const d = S.data; const st = d.settings;
  const leaf = d.projects.filter((p) => !d.projects.some((c) => String(c.parent) === String(p.id)));
  const f = { title: '', projectId: leaf[0] ? String(leaf[0].id) : '', size: 'medium', hours: '', taskDate: todayYmd(), due: todayYmd(), alreadyDone: false, actualHours: '', note: '', priority: 'plan', prioBy: 'manual', who: d.me.email };
  // PMO Tasks (type PMO) is open to everyone: there you can also give the task to someone else
  const openProj = () => { const p = d.projects.find((x) => String(x.id) === String(f.projectId)); return !!p && String(p.type || '').trim().toUpperCase() === 'PMO'; };
  const team = () => (d.users || []).filter((u) => (u.roles || []).some((r) => /coordinator|pm/.test(r)));
  const draw = (dlg, close) => {
    if (!openProj()) f.who = d.me.email;
    const forMe = f.who === d.me.email; if (!forMe) f.alreadyDone = false;
    dlg.querySelector('#myBody').innerHTML = `
      <label class="stack" style="gap:6px"><span class="label">Task</span><input class="field" id="mTitle" value="${esc(f.title)}" placeholder="e.g. Prepare certificates"></label>
      <label class="stack" style="gap:6px"><span class="label">Project</span><select class="field" id="mProj">${leaf.map((p) => `<option value="${esc(p.id)}" ${String(f.projectId) === String(p.id) ? 'selected' : ''}>${esc(projectLabel(p.id))}</option>`).join('')}</select></label>
      ${openProj() ? `<label class="stack" style="gap:6px"><span class="label">For <span class="muted" style="font-weight:400">· PMO Tasks: you can give it to anyone · لنفسك أو لأي حد</span></span><select class="field" id="mWho">${team().map((u) => `<option value="${esc(u.email)}" ${f.who === u.email ? 'selected' : ''}>${esc(u.email === d.me.email ? 'Me · أنا' : cleanName(u.name))}</option>`).join('')}</select></label>` : ''}
      <span class="label">Difficulty &amp; Impact ${iuTip()}</span>${sizeChips(f.size, st)}
      <div class="grid g2" style="gap:10px">
        <label class="stack" style="gap:6px"><span class="label">Task date <span class="req">*</span> <span class="muted" style="font-weight:400">· تاريخ التنفيذ (اليوم/امبارح)</span></span><input class="field" id="mDate" type="date" value="${esc(f.taskDate)}" required></label>
        <label class="stack" style="gap:6px"><span class="label">Due date <span class="req">*</span> <span class="muted" style="font-weight:400">· آخر ميعاد للتسليم</span></span><input class="field" id="mDue" type="date" value="${esc(f.due)}" required></label>
      </div>
      <div class="grid g2" style="gap:10px">
        <label class="stack" style="gap:6px"><span class="label">Custom hours <span class="muted" style="font-weight:400">· optional</span></span><input class="field" id="mHours" type="number" min="0.25" step="0.25" value="${esc(f.hours)}"></label>
        <label class="row" style="gap:8px;align-self:end;min-height:40px;padding:0 12px;border-radius:10px;background:var(--paper);cursor:pointer${forMe ? '' : ';display:none'}"><input type="checkbox" id="mDone" ${f.alreadyDone ? 'checked' : ''}><span style="font-size:13px;font-weight:600">✓ خلصتها فعلاً (Done)</span></label>
      </div>
      ${f.alreadyDone ? `<label class="stack" style="gap:6px"><span class="label">خلصتها في كام ساعة؟ <span class="muted" style="font-weight:400">· actual hours</span></span><input class="field" id="mActH" type="number" min="0.25" step="0.25" value="${esc(f.actualHours || f.hours || st.sizes[f.size])}" placeholder="${esc(st.sizes[f.size])}"></label>` : ''}
      ${matrixField(f, 'mPrio')}
      <label class="stack" style="gap:6px"><span class="label">Note <span class="muted" style="font-weight:400">· optional</span></span><textarea class="field" id="mNote" dir="auto" rows="2" placeholder="أي ملاحظة لنفسك… (مش إجباري)">${esc(f.note)}</textarea></label>
      <button class="btn dark" type="button" id="mSave" style="min-height:48px">${f.alreadyDone ? '✓ Save as Done' : forMe ? 'Add to my tasks' : 'Give the task'}</button>`;
    const bind = (id, k) => { const el = dlg.querySelector(id); if (el) el.oninput = el.onchange = () => { f[k] = el.value; }; };
    bind('#mTitle', 'title');
    const mp = dlg.querySelector('#mProj'); if (mp) mp.onchange = () => { f.projectId = mp.value; draw(dlg, close); };
    const mw = dlg.querySelector('#mWho'); if (mw) mw.onchange = () => { f.who = mw.value; draw(dlg, close); }; bind('#mHours', 'hours'); bind('#mDate', 'taskDate'); bind('#mDue', 'due'); bind('#mNote', 'note'); bind('#mActH', 'actualHours');
    const md = dlg.querySelector('#mDone'); if (md) md.onchange = () => { f.alreadyDone = md.checked; draw(dlg, close); };
    dlg.querySelectorAll('[data-size]').forEach((b) => (b.onclick = () => { f.size = b.dataset.size; draw(dlg, close); }));
    bindMatrix(dlg, f, 'mPrio', () => ({ title: f.title, desc: f.note, due: f.due, hours: Number(f.hours) || st.sizes[f.size], project: projectLabel(f.projectId) }));
    dlg.querySelector('#mSave').onclick = async () => {
      if (!f.title.trim()) return toast('Give the task a name');
      if (!f.taskDate) return toast('Pick the task date · حدد تاريخ التاسك');
      if (!f.due) return toast('Pick the due date · حدد آخر ميعاد للتسليم');
      close();
      if (!PRIO[f.priority]) { const [r] = await mxClassify([{ title: f.title, desc: f.note, due: f.due, hours: Number(f.hours) || st.sizes[f.size], project: projectLabel(f.projectId) }]); f.priority = r.q; }
      const actH = f.alreadyDone ? (Number(f.actualHours) || Number(f.hours) || st.sizes[f.size]) : '';
      await call('createTask', { projectId: f.projectId, title: f.title.trim(), size: f.size, hours: f.hours || '', taskDate: f.taskDate, alreadyDone: f.alreadyDone, actualHours: actH, assignee: f.who || d.me.email, due: f.due, desc: f.note.trim(), attachments: [], priority: f.priority });
      toast(f.alreadyDone ? '✓ Logged as done' : f.who && f.who !== d.me.email ? 'Task given to ' + cleanName(userBy(f.who).name) : 'Added to your tasks'); await refresh();
    };
  };
  modal(`<h2>My task</h2><p class="muted" style="margin:0;font-size:13px">Something you'll do or already did — counts in your hours &amp; impact.</p><div class="stack" id="myBody"></div>`, draw);
}

function openLogExtra() {
  const d = S.data; const L = S.log;
  const draw = (dlg, close) => {
    dlg.querySelector('#logBody').innerHTML = `
      <span class="label">What was it?</span><div class="chips">${d.settings.extraTypes.map((x) => `<button type="button" class="chip${L.type === x ? ' on' : ''}" data-t="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <span class="label">How long?</span><div class="chips">${[[0.25, '15 min'], [0.5, '30 min'], [1, '1 h'], [2, '2 h'], [4, 'Half day']].map(([v, l]) => `<button type="button" class="chip${L.hours === v ? ' on' : ''}" data-h="${v}">${l}</button>`).join('')}</div>
      <label class="stack" style="gap:6px;font-size:13px"><span class="label">Project (optional)</span><select class="field" id="logProj"><option value="">None</option>${d.projects.filter((p) => !d.projects.some((c) => String(c.parent) === String(p.id))).map((p) => `<option value="${esc(p.id)}" ${String(L.projectId) === String(p.id) ? 'selected' : ''}>${esc(projectLabel(p.id))}</option>`).join('')}</select></label>
      <button class="btn dark" type="button" id="logSave" style="min-height:48px">Add to my week</button>`;
    dlg.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { L.type = b.dataset.t; draw(dlg, close); }));
    dlg.querySelectorAll('[data-h]').forEach((b) => (b.onclick = () => { L.hours = Number(b.dataset.h); draw(dlg, close); }));
    dlg.querySelector('#logProj').onchange = (e) => { L.projectId = e.target.value; };
    dlg.querySelector('#logSave').onclick = async () => { close(); await call('logExtraWork', { type: L.type, hours: L.hours, projectId: L.projectId }); float('+' + L.hours + ' h'); await refresh(); };
  };
  modal(`<h2>Work outside tasks</h2><p class="muted" style="margin:0;font-size:13px">Calls, urgent things, anything that took your time.</p><div class="stack" id="logBody"></div>`, draw);
}

/* ---------- calendar ---------- */
async function syncCalendar(first, manual) {
  if (!S.data) return;
  S.meet.syncing = true; if (S.view === 'tasks') render();
  try {
    const [from, to] = weekRange();
    const res = await window.pulse.calendar(from, to);
    const key = 'gp_meet_' + S.data.week;
    const known = JSON.parse(localStorage.getItem(key) || 'null');
    const ids = res.events.map((e) => e.id);
    let text = '';
    if (known) {
      const fresh = res.events.filter((e) => !known.includes(e.id));
      if (fresh.length) {
        const h = r1(fresh.reduce((a, e) => a + (Date.parse(e.end) - Date.parse(e.start)) / 3600000, 0));
        text = `+${fresh.length} new meeting${fresh.length > 1 ? 's' : ''} found · ${h} h`;
        if (!first) toast(text);
      } else if (manual) toast('No new meetings');
    }
    localStorage.setItem(key, JSON.stringify(ids));
    S.meet = { events: res.events, hours: res.totalHours, count: res.events.length, recurring: res.recurringHours, added: r1(res.totalHours - res.recurringHours), syncedAt: Date.now(), syncing: false, newText: text || S.meet.newText };
    if (!S.viewAs) { // your calendar never overwrites someone else's numbers
      await call('syncMeetings', { week: S.data.week, hours: res.totalHours, count: res.events.length, recurringHours: res.recurringHours }); // brings fresh data back
    }
  } catch (e) {
    S.meet.syncing = false;
    if (manual) toast('Calendar sync failed: ' + (e.message || e));
  }
  if (S.view === 'tasks') render();
}

