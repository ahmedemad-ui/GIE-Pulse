'use strict';
/* GIE Pulse — Pulse speaks first. A small bubble above the voice button when something needs you:
   the morning brief, a meeting about to start, requests waiting, someone over a full week, or a reminder you asked for.
   Tap it and Pulse opens already talking about it. Each nudge shows once (per day, per thing). */

const NU = { q: [], shown: null, t: 0, started: false };
const nKey = () => 'gp_nudged_' + String((S.realMe || S.data.me).email).toLowerCase();
const nRemKey = () => 'gp_rem_' + String((S.realMe || S.data.me).email).toLowerCase();
function nSeen() { try { const o = JSON.parse(localStorage.getItem(nKey()) || '{}'); return o.day === todayYmd() ? o : { day: todayYmd(), k: {} }; } catch (e) { return { day: todayYmd(), k: {} }; } }
function nMark(k) { const o = nSeen(); o.k[k] = 1; try { localStorage.setItem(nKey(), JSON.stringify(o)); } catch (e) { /* full */ } }
const nWas = (k) => !!nSeen().k[k];
const nWhen = (at) => { const d = new Date(at); const t = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); return ymd(d) === todayYmd() ? 'Today ' + t : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + t; };

/* ---------- reminders ("فكّرني…") ---------- */
function nRemList() { try { return (JSON.parse(localStorage.getItem(nRemKey()) || '[]') || []).filter((r) => !r.done).sort((a, b) => a.at - b.at); } catch (e) { return []; } }
function nRemSave(list) { try { localStorage.setItem(nRemKey(), JSON.stringify(list.slice(-60))); } catch (e) { /* full */ } }
function nRemAdd(text, at) {
  const all = (() => { try { return JSON.parse(localStorage.getItem(nRemKey()) || '[]') || []; } catch (e) { return []; } })();
  const r = { id: Math.floor(Math.random() * 2e9), text, at, done: false };
  all.push(r); nRemSave(all);
  // the phone shows it even when the app is closed
  if (window.pulse.notifyAt) window.pulse.notifyAt({ id: r.id, title: '⏰ GIE Pulse', body: text, at, extra: { reminder: text } }).catch(() => {});
  return r;
}
function nRemCancel(words) {
  const all = (() => { try { return JSON.parse(localStorage.getItem(nRemKey()) || '[]') || []; } catch (e) { return []; } })();
  const w = String(words || '').trim().toLowerCase(); let n = 0;
  all.forEach((r) => { if (!r.done && (w === 'all' || w === 'كله' || String(r.text).toLowerCase().includes(w))) { r.done = true; n++; if (window.pulse.notifyCancel) window.pulse.notifyCancel(r.id).catch(() => {}); } });
  nRemSave(all); return n;
}

/* ---------- the bubble ---------- */
function nLink(url) { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
function nPush(n) { if (nWas(n.key) || NU.q.some((x) => x.key === n.key) || (NU.shown && NU.shown.key === n.key)) return; NU.q.push(n); nShow(); }
function nShow() {
  if (NU.shown || !NU.q.length || VO.open || !$('#vBtn')) return;
  if (String($('#modalRoot').innerHTML).trim() || document.querySelector('.guard')) { clearTimeout(NU.waitT); NU.waitT = setTimeout(nShow, 4000); return; } // never over a form
  const n = NU.q.shift(); NU.shown = n; nMark(n.key);
  const el = document.createElement('div'); el.className = 'vnudge' + (n.tone ? ' ' + n.tone : ''); el.id = 'vNudge'; el.setAttribute('role', 'status');
  el.innerHTML = `<span class="vn-ic" aria-hidden="true">${n.icon || '🎙️'}</span><div class="vn-tx" dir="rtl"><b>${esc(n.title)}</b>${n.sub ? `<span>${esc(n.sub)}</span>` : ''}</div>
    <button type="button" class="vn-go">${n.go || 'اسمعه'}</button><button type="button" class="vn-x" aria-label="Later">×</button>`;
  document.body.appendChild(el); requestAnimationFrame(() => el.classList.add('in'));
  const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 200); NU.shown = null; setTimeout(nShow, 1500); };
  el.querySelector('.vn-go').onclick = () => { close(); if (n.action) return n.action(); if (n.onGo) nLink(n.onGo); vOpen(n.intent); };
  el.querySelector('.vn-x').onclick = close;
  clearTimeout(NU.hideT); NU.hideT = setTimeout(() => { if (NU.shown === n) close(); }, n.stay || 60000);
  // not looking at the app → a system notification too
  if (document.hidden && typeof Notification !== 'undefined' && !window.pulse.notifyAt) {
    try { const sys = new Notification('GIE Pulse · ' + n.title, { body: n.sub || '', silent: false }); sys.onclick = () => { window.focus(); close(); vOpen(n.intent); }; } catch (e) { /* not allowed */ }
  }
}

/* ---------- what is worth saying ---------- */
async function nCheck() {
  if (!S.data || S.viewAs) return;
  const now = Date.now(); const me = firstName(S.data.me.name) || '';
  // reminders that are due
  const all = (() => { try { return JSON.parse(localStorage.getItem(nRemKey()) || '[]') || []; } catch (e) { return []; } })();
  let changed = false;
  all.forEach((r) => { if (!r.done && r.at <= now + 15000) { r.done = true; changed = true; nPush({ key: 'rem' + r.id, icon: '⏰', title: r.text, sub: 'فكّرتك زي ما طلبت', go: 'تمام', tone: 'gold', stay: 300000,
    intent: `[Reminder the user asked for, due now: "${r.text}". Tell them in one short friendly Egyptian line, and offer one useful next step if there is an obvious one.]` }); } });
  if (changed) nRemSave(all);
  // the morning brief: the first time the app is open on a working day
  const h = new Date().getHours(); const dow = new Date().getDay();
  if (dow !== 5 && dow !== 6 && !nWas('morning')) {
    nPush({ key: 'morning', icon: h < 13 ? '☀️' : '📋', title: h < 13 ? `صباح الفل يا ${me} · ملخص الصبح جاهز` : `يا ${me}، ملخص النهارده جاهز`, sub: 'اجتماعاتك، المهم النهارده، ومين مضغوط · ١٥ ثانية',
      intent: `[The user tapped the morning brief. Greet ${me} in a few warm Egyptian words (payday tease only if it is payday season), then call briefing at once and give a 15-second spoken summary: today's meetings, the one most important thing due, who is over capacity, and requests waiting for them. End with one suggestion.]` });
  }
  // a meeting about to start (10 minutes)
  const ev = (S.meet && S.meet.events) || [];
  ev.forEach((e) => { const st = Date.parse(e.start); if (st - now > 0 && st - now <= 10 * 60000) {
    const at = new Date(st).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    nPush({ key: 'meet' + e.id + st, icon: '📅', title: `${e.title} · ${at}`, sub: 'الاجتماع كمان ' + Math.max(1, Math.round((st - now) / 60000)) + ' دقايق', go: e.join ? 'افتح اللينك' : 'تمام', tone: 'gold', stay: 9 * 60000,
      intent: e.join ? `[Pulse noticed the meeting "${e.title}" starts at ${at}. Tell them in one line; offer to help prepare. The app opened the meeting link for them.]` : `[Pulse noticed the meeting "${e.title}" starts at ${at}. Tell them in one line and offer to help prepare.]`,
      onGo: e.join });
  } });
  // requests waiting for the head
  const reqs = (S.data.pendingLeaves || 0) + (S.data.pendingExtra || 0);
  if (has('head') && !isMgmt() && reqs > 0) nPush({ key: 'req' + reqs, icon: '📨', title: reqs === 1 ? 'فيه طلب مستنيك' : `فيه ${reqs} طلبات مستنياك`, sub: 'إجازات وساعات إضافية · توافق أو ترفض بصوتك',
    intent: '[The user tapped the waiting-requests nudge. Call pending_requests, say them briefly one by one, and offer to approve or decline each by voice (decide_request, with confirmation).]' });
  // someone over a full week (managers)
  if ((has('pm') || has('head')) && S.dash && S.dash.people) {
    const over = S.dash.people.map((p) => ({ n: cleanName(p.name), pc: (p.weeks[p.weeks.length - 1] || {}).pct || 0 })).filter((p) => p.pc > 100).sort((a, b) => b.pc - a.pc);
    if (over.length) nPush({ key: 'over' + over.map((p) => p.n).join(','), icon: '🔥', title: over.length === 1 ? `${over[0].n} وصل ${over[0].pc}%` : `${over[0].n} و${over.length - 1 === 1 ? over[1].n : (over.length - 1) + ' كمان'} فوق طاقتهم`, sub: 'تحب أشوف مين فاضي ياخد من شغلهم؟', tone: 'red',
      intent: '[The user tapped the overload nudge. Call team_load, say who is over capacity, then who_has_room, and suggest moving work — the user decides.]' });
  }
  nShow();
}

function nStart() {
  if (NU.started) return; NU.started = true;
  setTimeout(nCheck, 4000);
  NU.t = setInterval(nCheck, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) nCheck(); });
  // Ctrl/⌘ + Shift + Space from anywhere on the computer (the app comes to the front)
  if (window.pulse.onVoiceToggle) window.pulse.onVoiceToggle(() => (VO.open ? vClose() : vOpen()));
  // the phone: tapping a reminder notification or the home-screen widget's mic
  if (window.pulse.onNotifyTap) window.pulse.onNotifyTap((x) => vOpen(x && x.reminder ? `[The user tapped the reminder notification: "${x.reminder}". Remind them in one short friendly Egyptian line and offer a next step.]` : undefined));
  window.__pulseOpenVoice = () => vOpen();
  if (window.__pulseVoicePending) { window.__pulseVoicePending = false; setTimeout(() => vOpen(), 600); }
  // keep the phone's reminders in sync after a reinstall / sign-in on a new phone
  if (window.pulse.notifyAt) nRemList().forEach((r) => { if (r.at > Date.now()) window.pulse.notifyAt({ id: r.id, title: '⏰ GIE Pulse', body: r.text, at: r.at, extra: { reminder: r.text } }).catch(() => {}); });
  nWidget();
}
// The Android home-screen widget shows your load; it reads what the app last saved.
function nWidget() {
  if (!window.pulse.widgetData || !S.data || S.viewAs) return;
  const s = S.data.mySummary || {}; window.pulse.widgetData({ load: role() === 'head' ? -1 : (s.pct || 0), name: firstName(S.data.me.name) || '', at: Date.now() }).catch(() => {});
}
