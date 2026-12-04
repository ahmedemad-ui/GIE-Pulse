'use strict';
/* GIE Pulse — the ring. Every minute the app asks the server "anything new for me?" (answered from a cache, fast):
   a task someone gave you, a leave / extra-hours request (head), a decision on your request, a task due tomorrow.
   New things → a short two-note ring + a bubble (+ a system notification when the app is hidden or in the tray).
   Quiet outside working time (Sun–Thu 9:00–17:00): what arrives then rings once at the start of the next working day.
   Several at once = one ring. Waits while Pulse Voice is talking. Mute from the tray menu or the bell. */

const RG = { t: 0, busy: false, started: false };
const RG_WORK = { from: 9, to: 17 }; // Cairo working hours, Sunday–Thursday
const rgKey = (k) => 'gp_ring_' + k + '_' + String((S.realMe || S.data.me).email).toLowerCase();
const rgGet = (k, d) => { try { const v = localStorage.getItem(rgKey(k)); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const rgSet = (k, v) => { try { localStorage.setItem(rgKey(k), JSON.stringify(v)); } catch (e) { /* full */ } };
function rgQuiet(d) { d = d || new Date(); const dow = d.getDay(); const h = d.getHours(); return dow === 5 || dow === 6 || h < RG_WORK.from || h >= RG_WORK.to; }

// A short ring of our own: two soft notes, under a second.
function rgSound() {
  try {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ctx = RG.ctx || (RG.ctx = new C()); if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t0 = ctx.currentTime + 0.02;
    [[880, 0, 0.16], [1318.5, 0.18, 0.26]].forEach(([f, at, len]) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(0.22, t0 + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
      o.connect(g); g.connect(ctx.destination); o.start(t0 + at); o.stop(t0 + at + len + 0.02);
    });
  } catch (e) { /* no audio */ }
}

// What the bubble / notification says for a batch of new things.
function rgText(items) {
  const tasks = items.filter((i) => i.kind === 'task'); const other = items.filter((i) => i.kind !== 'task');
  if (items.length === 1) {
    const i = items[0];
    if (i.kind === 'task') return { title: `${cleanName(i.title)} إدالك تاسك جديدة`, body: i.body, ref: i.ref, icon: '📌' };
    if (i.kind === 'due') return { title: 'تاسك ميعادها بكرة', body: i.body, ref: i.ref, icon: '⏳' };
    return { title: i.title, body: i.body, ref: '', icon: /decision|Decision/.test(i.kind) ? '✅' : '📨' };
  }
  if (tasks.length === items.length) return { title: `عندك ${tasks.length} تاسكات جديدة`, body: tasks.slice(0, 3).map((t) => t.body).join(' · '), ref: '', icon: '📌' };
  return { title: `عندك ${items.length} حاجات جديدة`, body: (tasks.length ? tasks.length + ' تاسك · ' : '') + other.slice(0, 2).map((o) => o.title).join(' · '), ref: '', icon: '🔔' };
}

async function rgRing(items) {
  if (!items.length) return;
  // never over Pulse Voice while it is talking
  if (typeof VO !== 'undefined' && VO.open && VO.sources && VO.sources.length) { setTimeout(() => rgRing(items), 3000); return; }
  const m = window.pulse.ring ? await window.pulse.ring.muted().catch(() => false) : false;
  const x = rgText(items);
  if (!m) rgSound();
  if (typeof nPush === 'function') nPush({ key: 'ring' + items[items.length - 1].n + '_' + items.length, icon: x.icon, title: x.title, sub: x.body, go: 'افتح', tone: 'gold', stay: 120000, action: () => rgOpen(x.ref) });
  const visible = window.pulse.ring ? await window.pulse.ring.visible().catch(() => !document.hidden) : !document.hidden;
  if (!visible && window.pulse.ring) window.pulse.ring.notify({ title: x.title, body: x.body, ref: x.ref || 'tasks' }).catch(() => {});
  if (typeof quietRefresh === 'function') quietRefresh();
}
function rgOpen() { if (typeof go === 'function') go('tasks'); if (typeof quietRefresh === 'function') quietRefresh(); }

async function rgPoll() {
  if (RG.busy || !S.data || S.viewAs) return; RG.busy = true;
  try {
    let since = rgGet('seq', null);
    if (since === null) { since = Number(S.data.ringSeq) || 0; rgSet('seq', since); } // first run on this device: nothing old rings
    const r = await window.pulse.api('ping', { since });
    if (r && r.items && r.items.length) {
      const held = rgGet('held', []).concat(r.items).slice(-30);
      rgSet('seq', r.seq);
      if (rgQuiet()) rgSet('held', held); // outside working time: keep, ring once later
      else { rgSet('held', []); rgRing(held); }
    } else if (rgGet('held', []).length && !rgQuiet()) { const held = rgGet('held', []); rgSet('held', []); rgRing(held); }
    rgSeen();
  } catch (e) { /* offline or signed out: the app's own bar says so */ } finally { RG.busy = false; }
}

// "Seen": when I look at My tasks, the people who gave me those tasks see a small mark.
function rgSeen() {
  if (document.hidden || S.view !== 'tasks' || !S.data || S.viewAs) return;
  const me = String(S.data.me.email).toLowerCase(); const done = rgGet('seenSent', []);
  const ids = (S.data.myTasks || []).filter((t) => String(t.createdBy || '').toLowerCase() !== me && done.indexOf(t.id) < 0).map((t) => t.id).slice(0, 60);
  if (!ids.length) return;
  window.pulse.api('tasksSeen', { ids }).then(() => rgSet('seenSent', done.concat(ids).slice(-400))).catch(() => {});
}
function seenMark(t) {
  const m = S.data && S.data.seenTasks; const me = S.data && String(S.data.me.email).toLowerCase();
  if (!m || !m[t.id] || String(t.assignee).toLowerCase() === me) return '';
  return `<span class="seenmark" title="Seen ${esc(new Date(m[t.id]).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }))}" aria-label="Seen">👁</span>`;
}

function rgStart() {
  if (RG.started || !S.data) return; RG.started = true;
  setTimeout(rgPoll, 8000);
  RG.t = setInterval(rgPoll, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { rgPoll(); } });
  if (window.pulse.ring) {
    window.pulse.ring.onOpen(() => rgOpen());
    window.pulse.ring.muted().then((m) => { S.ringMuted = !!m; }).catch(() => {});
    window.pulse.ring.onMuted((m) => { S.ringMuted = !!m; if (typeof bell === 'function') bell(); });
  }
}
