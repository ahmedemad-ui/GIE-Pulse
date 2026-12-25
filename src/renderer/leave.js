'use strict';
/* GIE Pulse — time off, my extra hours, event final days, requests (head of PMO), notifications. Loaded before reports.js (which boots the app). */

const LEAVE_TYPES = {
  ot: { en: 'Overtime leave', ar: 'إجازة بدل أوفر تايم / إكسترا أورز', icon: '⏱', note: 'Take back extra hours you already worked.' },
  annual: { en: 'Annual leave', ar: 'إجازة سنوية', icon: '🌴', note: 'Planned days off. Submit at least 3 days ahead.' },
  casual: { en: 'Casual leave', ar: 'إجازة عارضة', icon: '☕', note: 'Short notice. 7 days a year.' },
  event: { en: 'Event final tasks', ar: 'شغل آخر أيام قبل الإيفنت', icon: '🔥', note: 'The rush days before and during an event. Counted as long days.' } // work, added from tasks — not a leave type
};
const STATUS = {
  pending: ['Waiting for approval', 'var(--work-t)', 'var(--work-bg)'], approved: ['Approved', 'var(--calm-t)', 'var(--calm-bg)'],
  confirmed: ['Approved', 'var(--calm-t)', 'var(--calm-bg)'], rejected: ['Not approved', 'var(--over-t)', 'var(--over-bg)'],
  recorded: ['Recorded', '#A63A26', '#FFE9DC'], cancelled: ['Cancelled', 'var(--muted)', '#EFEEE8']
};
const XSTATUS = { pending: ['Waiting for approval', '#8A6A12', '#FBF1D6'], approved: ['Approved · added to balance', '#1F6B52', '#E2F3EC'], rejected: ['Not approved', '#A63A26', '#FBE6E0'] };
const ymd = (d) => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const todayYmd = () => ymd(new Date());
// Working days are Sunday–Thursday (Friday and Saturday are the weekend).
function workDays(a, b) { if (!a) return 0; let n = 0; const e = new Date((b || a) + 'T00:00:00'); for (let d = new Date(a + 'T00:00:00'); d <= e; d.setDate(d.getDate() + 1)) if (d.getDay() <= 4) n++; return n; }
// "I need 5 days" from the start date -> the end date on the calendar, skipping Fridays and Saturdays
function addWorkDays(start, n) {
  n = Math.max(1, Math.min(Math.round(Number(n) || 1), 60));
  const d = new Date(start + 'T00:00:00'); let c = d.getDay() <= 4 ? 1 : 0;
  while (c < n) { d.setDate(d.getDate() + 1); if (d.getDay() <= 4) c++; }
  return ymd(d);
}
const leadDays = (start) => Math.round((new Date(start + 'T00:00:00') - new Date(todayYmd() + 'T00:00:00')) / 86400000);
const dRange = (l) => fmtDate(l.start) + (l.end && l.end !== l.start ? ' → ' + fmtDate(l.end) : '');
const dRangeLong = (l) => (l.end && l.end !== l.start ? 'from ' + fmtLong(l.start) + ' to ' + fmtLong(l.end) : 'on ' + fmtLong(l.start));
const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); if (!isFinite(m)) return ''; if (m < 1) return 'just now'; if (m < 60) return m + ' min ago'; if (m < 1440) return Math.round(m / 60) + ' h ago'; return Math.round(m / 1440) + ' d ago'; };
const waveD = (amp = 10, n = 6) => { let d = 'M0 40'; for (let i = 0; i < n; i++) { const x = i * 400; d += ` C${x + 100} ${40 - amp},${x + 300} ${40 + amp},${x + 400} 40`; } return d; };
const leafProjects = () => S.data.projects.filter((p) => !S.data.projects.some((c) => String(c.parent) === String(p.id)));
const headNames = () => (S.data.users || []).filter((u) => (u.roles || []).includes('head')).map((u) => cleanName(u.name));

// A small "From / To / N days" block. Type the number of days and the end date is worked out on the calendar.
function datesBlock(E, opts = {}) {
  const n = workDays(E.start, E.end || E.start);
  return `<div class="row dates" style="gap:12px;flex-wrap:wrap;align-items:flex-end">
      <label class="stack" style="gap:6px;flex:1;min-width:150px"><span class="label">From</span><input class="field" type="date" id="${opts.p || 'lv'}Start" value="${esc(E.start)}" ${opts.min ? `min="${opts.min}"` : ''}></label>
      <label class="stack" style="gap:6px;flex:1;min-width:150px"><span class="label">To</span><input class="field" type="date" id="${opts.p || 'lv'}End" value="${esc(E.end || E.start)}" min="${esc(E.start || opts.min || '')}"></label>
      <label class="daysbox in" title="Type how many working days you need — the end date fills itself (Friday and Saturday are skipped)"><input type="number" id="${opts.p || 'lv'}Days" min="1" max="60" value="${n || ''}" placeholder="–" ${E.start ? '' : 'disabled'} aria-label="Working days"><span>${opts.unit ? opts.unit(n) : 'working day' + (n === 1 ? '' : 's')}</span></label>
    </div>
    <span class="muted hint">${E.start ? 'Type the number of days and the end date fills in · Fri &amp; Sat are skipped' : 'Pick the first day, then type how many days you need'} <span dir="rtl">· الجمعة والسبت مش بيتحسبوا</span></span>`;
}
function bindDates(root, E, p, redraw) {
  const later = redraw; redraw = (why) => setTimeout(() => later(why), 0); // never redraw in the middle of a blur/change
  const a = root.querySelector('#' + p + 'Start'); const b = root.querySelector('#' + p + 'End'); const n = root.querySelector('#' + p + 'Days');
  if (a) a.onchange = () => { E.start = a.value; const keep = workDays(E.start ? E.start : '', E.end) && E.end >= E.start; if (!keep) E.end = E.start; redraw('start'); };
  if (b) b.onchange = () => { E.end = b.value < E.start ? E.start : b.value; redraw('end'); };
  if (n) {
    n.oninput = () => { if (!E.start || !n.value) return; E.end = addWorkDays(E.start, n.value); if (b) b.value = E.end; };
    n.onchange = () => redraw('days');
    n.onkeydown = (e) => { if (e.key === 'Enter') { n.blur(); } };
  }
}

/* ---------- TIME OFF + MY EXTRA HOURS (everyone) ---------- */
function renderLeave() {
  const tab = S.leaveTab || 'off';
  const d = S.data; const st = d.settings;
  const casualLeft = Math.max((st.casualPerYear || 7) - (d.casualUsed || 0), 0);
  const bal = d.extraBalance || { balance: 0, approved: 0, pending: 0, used: 0 };
  const tabs = `<div class="lvtabs" role="tablist">${[['off', 'Time off', '🌴'], ['extra', 'My Extra Hours', '⏱'], ['work', 'My projects', '📁'], ['eval', 'Evaluation', '📝']].map(([k, l, i]) => `<button type="button" role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-ltab="${k}"><span aria-hidden="true">${i}</span>${l}</button>`).join('')}</div>`;
  if (tab === 'work' || tab === 'eval') {
    $('#titlebar').innerHTML = tab === 'work'
      ? `<div><p>Everything you worked on, project by project · <span class="ar" dir="rtl">كل اللي اشتغلت عليه، مشروع مشروع</span></p><h1>My projects</h1>${tabs}</div>`
      : `<div><p>HR's quarterly sheet, written from your real work · <span class="ar" dir="rtl">شيت التقييم من شغلك الحقيقي</span></p><h1>Evaluation</h1>${tabs}</div>`;
    $('#titlebar').querySelectorAll('[data-ltab]').forEach((b) => (b.onclick = () => { if (S.leaveTab !== b.dataset.ltab) { pushNav(); S.leaveTab = b.dataset.ltab; render(); } }));
    return tab === 'work' ? renderWork() : renderEval();
  }
  $('#titlebar').innerHTML = tab === 'extra'
    ? `<div><p>Every extra hour is on record · <span class="ar" dir="rtl">كل ساعة زيادة محفوظة لك</span></p><h1>My Extra Hours</h1>${tabs}</div>
      <div class="leavebal xb"><span><b>${r1(bal.balance)}</b> h</span><small>your balance · ${r1(bal.balance / (st.hoursPerDay || 8))} working day${r1(bal.balance / (st.hoursPerDay || 8)) === 1 ? '' : 's'}</small></div>`
    : `<div><p>Rest is part of the work · <span class="ar" dir="rtl">الراحة جزء من الشغل</span></p><h1>Time off</h1>${tabs}</div>
      <div class="leavebal"><span><b>${casualLeft}</b> of ${st.casualPerYear || 7}</span><small>casual days left this year</small></div>`;
  $('#titlebar').querySelectorAll('[data-ltab]').forEach((b) => (b.onclick = () => { if (S.leaveTab !== b.dataset.ltab) { pushNav(); S.leaveTab = b.dataset.ltab; render(); } }));
  if (tab === 'extra') return renderExtra();

  const L = S.lv || (S.lv = { type: '', start: '', end: '', reason: '', otDate: '', otApprover: '', projectId: '' });
  const approvers = (d.users || []).filter((u) => (u.roles || []).some((r) => r === 'head' || r === 'pm' || r === 'superadmin')).sort((a, b) => ((b.roles || []).includes('head') ? 1 : 0) - ((a.roles || []).includes('head') ? 1 : 0));
  if (!L.otApprover && approvers.length) L.otApprover = approvers[0].email;
  const late = (L.type === 'annual' || L.type === 'ot') && L.start && leadDays(L.start) < (st.leaveNoticeDays || 3);
  const t = LEAVE_TYPES[L.type];
  // overtime leave: pick one or more of your approved extra hours (each used once), or write the project and reason
  const approvedX = (d.myExtra || []).filter((x) => x.status === 'approved' && !x.leaveId);
  L.otIds = (L.otIds || []).filter((id) => approvedX.some((x) => x.id === id));
  const otPicked = approvedX.filter((x) => L.otIds.includes(x.id));
  const otHave = otPicked.reduce((a, x) => a + (Number(x.hours) || 0), 0);
  const otNeed = (L.start ? workDays(L.start, L.end || L.start) || 1 : 1) * (st.hoursPerDay || 8);
  const otManual = !approvedX.length || S.lvOtOther;
  const otMissing = L.type === 'ot' && !otPicked.length && (!L.otDate || !String(L.reason).trim());
  const form = !L.type ? '' : `<section class="card float stack leaveform" style="gap:14px">
      <div class="between"><div><span class="label">${t.icon} ${esc(t.en)}</span><div class="ar muted" dir="rtl" style="font-size:13px">${esc(t.ar)}</div></div><button class="btn small" type="button" id="lvClose">← Change type</button></div>
      ${L.type === 'ot' ? `<div class="otreq ${otMissing && S.lvTried ? 'bad' : ''}">
          <div class="between"><span class="label">Your extra hours first <span class="req">*</span></span><span class="xbal">Balance <b>${r1(bal.balance)} h</b></span></div>
          ${approvedX.length ? `<div class="stack otpick" style="gap:8px">
            ${otPicked.map((x) => `<div class="otrow"><input type="checkbox" checked disabled aria-label="Used for this leave"><b class="mono">${esc(r1(x.hours))} h</b><span class="muted">${esc(fmtDate(x.workDate))}</span>${x.projectId ? `<span class="pill">${esc(projectLabel(x.projectId))}</span>` : ''}<span class="ottask" dir="auto">${esc(xTask(x))}</span><button class="btn link" type="button" data-otdel="${esc(x.id)}" aria-label="Remove">✕</button></div>`).join('')}
            ${approvedX.length > otPicked.length ? `<select class="field" id="lvOtAdd"><option value="">+ ${otPicked.length ? 'Add more extra hours' : 'Choose from your extra hours'}…</option>${approvedX.filter((x) => !L.otIds.includes(x.id)).map((x) => `<option value="${esc(x.id)}">${esc(fmtDate(x.workDate))} · ${esc(r1(x.hours))} h${x.projectId ? ' · ' + esc(projectLabel(x.projectId)) : ''} · ${esc(xTask(x).slice(0, 40))}</option>`).join('')}</select>` : ''}
            ${otPicked.length ? `<span class="otsum ${otHave >= otNeed ? 'ok' : ''}" dir="rtl">اخترت <b>${esc(r1(otHave))}</b> من <b>${esc(r1(otNeed))}</b> ساعة${otHave >= otNeed ? ' ✓' : '، ضيف كمان من الـ +'}</span>` : ''}
            ${!otPicked.length ? `<button class="btn link" type="button" id="lvOtManual" style="align-self:flex-start;font-size:12.5px">${S.lvOtOther ? '↑ Choose from my extra hours instead' : 'Or write the project and reason instead'}</button>` : ''}
          </div>` : ''}
          ${otManual && !otPicked.length ? `<div class="row" style="gap:12px;flex-wrap:wrap">
            <label class="stack" style="gap:6px;flex:1;min-width:170px"><span class="label">When did you work the extra hours? <span class="req">*</span></span>
              <input class="field" type="date" id="lvOtDate" value="${esc(L.otDate)}" max="${todayYmd()}" required></label>
            <label class="stack" style="gap:6px;flex:1;min-width:170px"><span class="label">Project</span><select class="field" id="lvOtProj"><option value="">—</option>${leafProjects().map((p) => `<option value="${esc(p.id)}" ${String(L.projectId) === String(p.id) ? 'selected' : ''}>${esc(projectLabel(p.id))}</option>`).join('')}</select></label>
            <label class="stack" style="gap:6px;flex:1;min-width:200px"><span class="label">Who approved the extra hours?</span><select class="field" id="lvAppr">${approvers.map((u) => `<option value="${esc(u.email)}" ${L.otApprover === u.email ? 'selected' : ''}>${esc(u.name)}${(u.roles || []).includes('head') ? ' · Head of PMO' : ''}</option>`).join('')}</select></label></div>
          <label class="stack" style="gap:6px"><span class="label">What were the extra hours for? <span class="req">*</span></span><textarea class="field" id="lvReason" dir="auto" rows="2" placeholder="مثلاً: تجهيز القاعة يوم الجمعة لنهائي SeaPerch" required>${esc(L.reason)}</textarea></label>` : ''}
          ${otMissing ? `<span class="reqnote">Choose your extra hours, or fill in the day and the reason, before choosing your leave dates. <span dir="rtl">اختار من الـ Extra hours بتاعتك، أو اكتب اليوم والسبب، الأول.</span></span>` : ''}
          ${!approvedX.length ? `<span class="muted" style="font-size:12px">Tip: log your extra hours in <button class="btn link" type="button" data-ltab2="extra" style="font-size:12px">My Extra Hours</button> so they're approved and counted in your balance.</span>` : ''}
        </div>` : ''}
      <div class="${otMissing ? 'locked' : ''}">${datesBlock(L, { min: todayYmd() })}</div>
      ${late ? `<div class="note" style="background:var(--work-bg);color:var(--work-t)">Less than ${st.leaveNoticeDays || 3} days' notice — this will count as <b>casual leave</b> (${casualLeft} left). <span dir="rtl">هتتحسب من العارضة.</span></div>` : ''}
      ${L.type !== 'ot' ? `<label class="stack" style="gap:6px"><span class="label">Reason (optional)</span><textarea class="field" id="lvReason" dir="auto" rows="2">${esc(L.reason)}</textarea></label>` : ''}
      <div class="row" style="justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><span class="muted" style="font-size:12.5px">Goes to ${esc(headNames().join(' & ') || 'the head of PMO')} for approval, with an email and the request form attached.</span>
        <button class="btn dark" type="button" id="lvSubmit" ${otMissing || !L.start ? 'aria-disabled="true"' : ''}>Send request</button></div>
    </section>`;
  const pick = L.type ? '' : `<div class="leavegrid">${['ot', 'annual', 'casual'].map((k) => { const x = LEAVE_TYPES[k]; return `<button type="button" class="leavecard" data-lt="${k}"><span class="ico" aria-hidden="true">${x.icon}</span><b>${esc(x.en)}</b><span class="ar" dir="rtl">${esc(x.ar)}</span><small>${k === 'casual' ? casualLeft + ' of ' + (st.casualPerYear || 7) + ' days left' : k === 'ot' ? `${esc(x.note)} Balance: <b>${r1(bal.balance)} h</b>` : esc(x.note)}</small></button>`; }).join('')}</div>`;
  const mine = (d.myLeaves || []).filter((l) => l.status !== 'cancelled');
  const list = `<section class="stack" style="gap:10px"><h3 class="sec">My requests</h3>${mine.length ? mine.map((l) => { const s = STATUS[l.status] || STATUS.pending; const x = LEAVE_TYPES[l.type] || {}; return `<div class="card leaverow"><span class="ico" aria-hidden="true">${x.icon || ''}</span><div style="flex:1;min-width:0"><b>${esc(x.en || l.type)}</b>${String(l.late).toUpperCase() === 'TRUE' ? ' <span class="muted" style="font-size:12px">· late notice</span>' : ''}<div class="muted" style="font-size:13px">${esc(dRange(l))} · ${esc(l.days)} day${Number(l.days) === 1 ? '' : 's'}${l.reason ? ' · <span dir="auto">' + esc(l.reason) + '</span>' : ''}</div>${l.note ? `<div class="muted" style="font-size:12.5px" dir="auto">“${esc(l.note)}”</div>` : ''}</div>
      <span class="chipst" style="color:${s[1]};background:${s[2]}">${esc(s[0])}</span>
      ${l.status === 'pending' || l.status === 'recorded' ? `<button class="btn link" type="button" data-cancel="${esc(l.id)}">Cancel</button>` : ''}</div>`; }).join('') : '<div class="card empty">No requests yet.</div>'}</section>`;
  $('#view').innerHTML = `<div class="stack" style="gap:22px">${pick}${form}${list}</div>`;

  $('#view').querySelectorAll('[data-lt]').forEach((b) => (b.onclick = () => { pushNav(); S.lvTried = false; S.lvOtOther = false; S.lv = { type: b.dataset.lt, start: '', end: '', reason: '', otDate: '', otApprover: '', projectId: '' }; render(); }));
  $('#view').querySelectorAll('[data-ltab2]').forEach((b) => (b.onclick = () => { pushNav(); S.leaveTab = 'extra'; render(); }));
  const keep = (id) => { const el = $(id); return el && document.activeElement === el ? { id, pos: el.selectionStart } : null; };
  const on = (id, k, rerender) => { const el = $(id); if (el) el.oninput = el.onchange = (e) => { L[k] = el.value; if (rerender && (e.type === 'change' || k === 'reason')) { const f = keep(id); if (e.type === 'change') return setTimeout(renderLeave, 0); renderLeave(); if (f) { const n = $(f.id); if (n) { n.focus(); try { n.setSelectionRange(f.pos, f.pos); } catch (er) { /* date */ } } } } }; };
  on('#lvOtDate', 'otDate', true); on('#lvAppr', 'otApprover'); on('#lvReason', 'reason', L.type === 'ot');
  const oa = $('#lvOtAdd'); if (oa) oa.onchange = () => { if (oa.value) { L.otIds = (L.otIds || []).concat(oa.value); S.lvOtOther = false; } renderLeave(); };
  $('#view').querySelectorAll('[data-otdel]').forEach((b) => (b.onclick = () => { L.otIds = (L.otIds || []).filter((id) => id !== b.dataset.otdel); renderLeave(); }));
  const om = $('#lvOtManual'); if (om) om.onclick = () => { S.lvOtOther = !S.lvOtOther; renderLeave(); };
  on('#lvOtProj', 'projectId');
  bindDates($('#view'), L, 'lv', (why) => { renderLeave(); if (why === 'start') lateNotice(L); });
  const close = $('#lvClose'); if (close) close.onclick = () => goBack();
  const sub = $('#lvSubmit'); if (sub) sub.onclick = () => submitLeave(L);
  $('#view').querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = async () => { await call('cancelLeave', { id: b.dataset.cancel }); await refresh(); }));
}

// The 3-day rule, as a popup the moment the date is picked
function lateNotice(L) {
  const st = S.data.settings;
  if (!(L.type === 'annual' || L.type === 'ot') || !L.start || leadDays(L.start) >= (st.leaveNoticeDays || 3)) return;
  const left = Math.max((st.casualPerYear || 7) - (S.data.casualUsed || 0), 0);
  modal(`<div class="row" style="gap:12px;align-items:flex-start"><span style="font-size:28px" aria-hidden="true">⏳</span><div><h2 style="margin:0">Less than ${st.leaveNoticeDays || 3} days' notice</h2>
    <p class="muted" style="margin:6px 0 0;line-height:1.6">Leave has to be requested at least ${st.leaveNoticeDays || 3} days before it starts. Otherwise it counts as <b>casual leave</b> — ${st.casualPerYear || 7} days a year, <b>${left}</b> left.</p>
    <p class="muted" dir="rtl" style="margin:8px 0 0;line-height:1.7">الإجازة لازم تتقدم قبل ميعادها بـ${st.leaveNoticeDays || 3} أيام على الأقل، وإلا هتتحسب من الإجازات العارضة (${st.casualPerYear || 7} أيام في السنة — فاضلك ${left}).</p></div></div>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" type="button" id="lnChange">Change dates</button><button class="btn dark" type="button" data-close>OK, count as casual</button></div>`,
  (dlg, close) => { dlg.querySelector('#lnChange').onclick = () => { L.start = ''; L.end = ''; close(); renderLeave(); }; });
}

async function submitLeave(L) {
  const ids = L.type === 'ot' ? (L.otIds || []) : [];
  if (L.type === 'ot' && !ids.length && (!L.otDate || !String(L.reason).trim())) { S.lvTried = true; renderLeave(); return toast('First: choose your extra hours, or the day you worked them and what they were for'); }
  if (!L.start) return toast('Pick the dates first');
  if (!workDays(L.start, L.end || L.start)) return toast('Those dates have no working days (Sun–Thu)');
  const b = $('#lvSubmit'); if (b) { b.disabled = true; b.textContent = 'Sending…'; }
  let res;
  try { res = await call('submitLeave', { type: L.type, start: L.start, end: L.end || L.start, reason: String(L.reason).trim(), otDate: L.otDate, otApprover: L.type === 'ot' && !ids.length ? L.otApprover : '', projectId: L.projectId, extraIds: ids, noOverlap: true }); }
  catch (e) {
    if (b) { b.disabled = false; b.textContent = 'Send request'; }
    const ov = String((e && e.message) || e).match(/^leave_overlap\|([\d-]+)\|([\d-]+)/); // a leave already sent covers some of these days
    if (ov) toast('You already sent a leave for ' + fmtDate(ov[1]) + (ov[2] !== ov[1] ? ' – ' + fmtDate(ov[2]) : '') + '. Pick other days · عندك طلب إجازة في الأيام دي');
    return;
  }
  const lv = res.leave;
  S.lv = null; S.lvTried = false;
  toast(res.late ? 'Sent — counted as casual leave (short notice)' : 'Request sent to the head of PMO');
  render();
  if (res.heads && res.heads.length) leaveRequestEmail(lv, res).catch((e) => toast('Request saved, but the email did not send: ' + (e.message || e)));
  refresh().catch(() => {});
}

// Email to the head of PMO, from the person's own Gmail, with the request form attached
async function leaveRequestEmail(lv, res) {
  const me = S.data.me; const x = LEAVE_TYPES[lv.type];
  const kind = { annual: 'annual leave', casual: 'casual leave', ot: 'overtime leave (time back for extra hours)' }[lv.type] || x.en.toLowerCase();
  const days = plural(lv.days, 'working day');
  const html = letterHtml([
    esc(dear(res.heads)),
    `I would like to request <b>${esc(kind)}</b> for ${esc(days)}, ${esc(dRangeLong(lv))}.${lv.reason && lv.type !== 'ot' ? ' The reason is ' + esc(String(lv.reason).replace(/\.$/, '')) + '.' : ''}`,
    lv.type === 'ot' ? `This is in return for the extra hours I worked on ${esc(fmtLong(lv.otDate))}${res.approverName ? ', which were approved by ' + esc(cleanName(res.approverName)) : ''}. The extra time was for <span dir="auto">${esc(String(lv.reason).replace(/\.$/, ''))}</span>. My approved extra-hours balance before this request was ${esc(hoursTxt((res.extraBalance && res.extraBalance.approved) || 0))}.` : '',
    res.late ? `As this is less than three days before the leave starts, I understand it will be counted as casual leave.` : '',
    `I have attached the request form for your records. You can approve or decline it from the Requests page in GIE Pulse.`,
    `Thank you.`
  ]);
  const rec = recordHtml({ title: 'Leave request', subtitle: cleanName(me.name) + ' · ' + roleTitle(me), status: ['WAITING FOR APPROVAL', 'background:#FAF0DA;color:#87570A'],
    rows: [['Employee', cleanName(me.name)], ['Email', me.email], ['Type of leave', x.en + (res.late ? ' (counted as casual, short notice)' : '')], ['First day', fmtLong(lv.start)], ['Last day', fmtLong(lv.end || lv.start)], ['Working days', lv.days],
      lv.type === 'ot' ? ['Extra hours worked on', fmtLong(lv.otDate)] : null, lv.type === 'ot' && res.approverName ? ['Extra hours approved by', cleanName(res.approverName)] : null, lv.reason ? [lv.type === 'ot' ? 'Extra hours were for' : 'Reason', lv.reason] : null, ['Submitted', fmtLong(todayYmd())]],
    statement: 'Working days are Sunday to Thursday. Friday and Saturday are not counted.', signatures: [['Employee', cleanName(me.name)], ['Head of PMO', '']] });
  const pdf = await pdfBase64(rec);
  await sendMail({ to: res.heads.join(','), subject: 'Leave request · ' + cleanName(me.name) + ' · ' + dRange(lv), html, pdfBase64: pdf, pdfName: 'Leave-request_' + cleanName(me.name).replace(/\s+/g, '-') + '_' + lv.start + '.pdf' });
}

/* ---------- MY EXTRA HOURS ---------- */
// The task part of an extra-hours entry (entries from Check in / Check out start with "Check in timer on <day>: ").
const xTask = (x) => String(x.reason || '').replace(/^Check in timer on \d{4}-\d{2}-\d{2}:\s*/, '');
function renderExtra() {
  const d = S.data; const st = d.settings; const per = st.hoursPerDay || 8;
  const bal = d.extraBalance || { balance: 0, approved: 0, pending: 0, used: 0 };
  const X = S.xh || (S.xh = { workDate: '', hours: 2, custom: '', projectId: '', reason: '' });
  const hrs = Number(X.custom || X.hours) || 0;
  const ok = X.workDate && hrs > 0 && String(X.reason).trim();
  const list = (d.myExtra || []);
  const pct = Math.min(bal.balance / per, 1);
  const globe = `<svg class="globe" viewBox="0 0 120 120" aria-hidden="true"><defs><radialGradient id="gg" cx="40%" cy="35%"><stop offset="0" stop-color="#3A4A8C"/><stop offset="1" stop-color="#121A3D"/></radialGradient></defs>
    <circle cx="60" cy="60" r="52" fill="url(#gg)" stroke="rgba(245,200,95,.55)" stroke-width="1"/>
    <g fill="none" stroke="rgba(245,200,95,.35)" stroke-width=".8"><ellipse cx="60" cy="60" rx="52" ry="18"/><ellipse cx="60" cy="60" rx="52" ry="36"/><line x1="8" y1="60" x2="112" y2="60"/>
    <ellipse class="mer m1" cx="60" cy="60" rx="20" ry="52"/><ellipse class="mer m2" cx="60" cy="60" rx="38" ry="52"/><line x1="60" y1="8" x2="60" y2="112"/></g>
    <circle cx="60" cy="60" r="57" fill="none" stroke="rgba(245,200,95,.9)" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="${(358 * pct).toFixed(1)} 400" transform="rotate(-90 60 60)"/></svg>`;
  $('#view').innerHTML = `<div class="stack xstack" style="gap:22px">
    <section class="xhero">
      ${globe}
      <div class="xmain"><span class="xlabel">EXTRA HOURS BALANCE</span><div class="xbig">${r1(bal.balance)}<small> h</small></div>
        <span class="xsub">≈ ${r1(bal.balance / per)} working day${r1(bal.balance / per) === 1 ? '' : 's'} you can take back as overtime leave</span></div>
      <div class="xstats">${[['Approved', bal.approved], ['Waiting', bal.pending], ['Taken as leave', bal.used]].map(([k, v]) => `<div><b>${r1(v)} h</b><span>${k}</span></div>`).join('')}
        <button type="button" class="xuse" id="xUse" ${bal.balance <= 0 ? 'disabled' : ''}>Use as overtime leave →</button></div>
    </section>
    <section class="card float stack xform" style="gap:14px">
      <div class="between"><div><span class="label">Log extra hours</span><div class="muted" style="font-size:12.5px">Hours you worked beyond your normal day · <span dir="rtl">ساعات اشتغلتها زيادة عن يومك العادي</span></div></div><span class="xtag">Needs approval</span></div>
      <div class="row" style="gap:12px;flex-wrap:wrap;align-items:flex-end">
        <label class="stack" style="gap:6px;flex:1;min-width:170px"><span class="label">Day <span class="req">*</span></span><input class="field" type="date" id="xDate" value="${esc(X.workDate)}" max="${todayYmd()}"></label>
        <label class="stack" style="gap:6px;flex:1;min-width:200px"><span class="label">Project <span class="muted" style="font-weight:400">· optional</span></span><select class="field" id="xProj"><option value="">—</option>${leafProjects().map((p) => `<option value="${esc(p.id)}" ${String(X.projectId) === String(p.id) ? 'selected' : ''}>${esc(projectLabel(p.id))}</option>`).join('')}</select></label>
      </div>
      <span class="label">How many hours? <span class="req">*</span></span>
      <div class="chips">${[1, 2, 3, 4, 6, 8].map((h) => `<button type="button" class="chip${!X.custom && X.hours === h ? ' on' : ''}" data-xh="${h}">${h} h</button>`).join('')}<input class="field xcustom" id="xCustom" type="number" min="0.5" max="24" step="0.5" placeholder="Other" value="${esc(X.custom)}" aria-label="Other number of hours"></div>
      <label class="stack" style="gap:6px"><span class="label">What were they for? <span class="req">*</span></span><textarea class="field" id="xReason" dir="auto" rows="2" placeholder="e.g. Setting up the venue on Friday for the SeaPerch finals · مثلاً: تجهيز القاعة يوم الجمعة">${esc(X.reason)}</textarea></label>
      <div class="row" style="justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><span class="muted" style="font-size:12.5px">${esc(headNames().join(' & ') || 'The head of PMO')} gets it for approval, with an email. Approved hours go into your balance.</span>
        <button class="btn xbtn" type="button" id="xSend" ${ok ? '' : 'aria-disabled="true"'}>Send for approval · ${r1(hrs)} h</button></div>
    </section>
    <section class="stack" style="gap:10px"><h3 class="sec">My extra hours</h3>
      ${list.length ? list.map((x) => { const s = XSTATUS[x.status] || XSTATUS.pending; return `<div class="card xrow"><label class="xused" title="${x.leaveId ? 'Used for overtime leave' : 'Not used for leave yet'}"><input type="checkbox" ${x.leaveId ? 'checked' : ''} disabled><span>${x.leaveId ? 'Taken as leave' : 'Not taken'}</span></label><div class="xdate"><b>${esc(new Date(x.workDate + 'T00:00:00').getDate())}</b><span>${esc(new Date(x.workDate + 'T00:00:00').toLocaleDateString('en-GB', { month: 'short' }))}</span></div>
        <div style="flex:1;min-width:0"><div><b class="mono">${esc(r1(x.hours))} h</b>${x.projectId ? ` <span class="pill" style="margin-left:6px">${esc(projectLabel(x.projectId))}</span>` : ''}</div><div class="muted" style="font-size:13px" dir="auto">${esc(xTask(x))}</div>${x.note ? `<div class="muted" style="font-size:12.5px" dir="auto">“${esc(x.note)}”</div>` : ''}</div>
        <span class="chipst" style="color:${s[1]};background:${s[2]}">${esc(s[0])}</span>${x.status === 'pending' ? `<button class="btn link" type="button" data-xcancel="${esc(x.id)}">Cancel</button>` : ''}</div>`; }).join('') : '<div class="card empty">Nothing logged yet. When you stay late or work a weekend, log it here so it counts.</div>'}
    </section></div>`;
  const v = $('#view');
  const set = (k, val, redraw) => { X[k] = val; if (redraw) renderExtra(); else { const b = $('#xSend'); const okNow = X.workDate && (Number(X.custom || X.hours) > 0) && String(X.reason).trim(); b.setAttribute('aria-disabled', okNow ? 'false' : 'true'); b.textContent = 'Send for approval · ' + r1(Number(X.custom || X.hours) || 0) + ' h'; } };
  $('#xDate').onchange = (e) => set('workDate', e.target.value, false);
  $('#xProj').onchange = (e) => set('projectId', e.target.value, false);
  $('#xReason').oninput = (e) => set('reason', e.target.value, false);
  $('#xCustom').oninput = (e) => { X.custom = e.target.value; v.querySelectorAll('[data-xh]').forEach((c) => c.classList.toggle('on', !X.custom && Number(c.dataset.xh) === X.hours)); set('custom', e.target.value, false); };
  v.querySelectorAll('[data-xh]').forEach((b) => (b.onclick = () => { X.custom = ''; set('hours', Number(b.dataset.xh), true); }));
  $('#xUse').onclick = () => { pushNav(); S.leaveTab = 'off'; S.lvTried = false; S.lv = { type: 'ot', start: '', end: '', reason: '', otDate: '', otApprover: '', projectId: '' }; render(); };
  $('#xSend').onclick = () => submitExtra(X);
  v.querySelectorAll('[data-xcancel]').forEach((b) => (b.onclick = async () => { await call('cancelExtraHours', { id: b.dataset.xcancel }); await refresh(); }));
}

async function submitExtra(X) {
  const hours = Number(X.custom || X.hours);
  if (!X.workDate) return toast('Pick the day you worked the extra hours');
  if (!(hours > 0)) return toast('How many hours?');
  if (!String(X.reason).trim()) return toast('Write what the extra hours were for');
  const b = $('#xSend'); b.disabled = true; b.textContent = 'Sending…';
  let res;
  try { res = await call('submitExtraHours', { workDate: X.workDate, hours, reason: String(X.reason).trim(), projectId: X.projectId }); }
  catch (e) { b.disabled = false; b.textContent = 'Send for approval'; return; }
  S.xh = null; toast('⏱ Sent for approval'); render();
  if (res.heads && res.heads.length) extraRequestEmail(res.rec, res).catch((e) => toast('Saved, but the email did not send: ' + (e.message || e)));
  refresh().catch(() => {});
}
async function extraRequestEmail(x, res) {
  const me = S.data.me;
  const proj = x.projectId ? projectLabel(x.projectId) : '';
  const html = letterHtml([
    esc(dear(res.heads)),
    `I worked <b>${esc(hoursTxt(x.hours))}</b> beyond my normal working day on ${esc(fmtLong(x.workDate))}${proj ? ', on ' + esc(proj) : ''}. The extra time was for ${esc(String(x.reason).replace(/\.$/, ''))}.`,
    `Could you please review and approve these hours in GIE Pulse? Once approved, they are added to my extra-hours balance, which I can later take as overtime leave. My approved balance at the moment is ${esc(hoursTxt((res.balance && res.balance.balance) || 0))}.`,
    `The details are in the attached form.`,
    `Thank you.`
  ]);
  const rec = recordHtml({ title: 'Extra hours request', subtitle: cleanName(me.name) + ' · ' + roleTitle(me), status: ['WAITING FOR APPROVAL', 'background:#ECEBFA;color:#3B3A8C'],
    rows: [['Employee', cleanName(me.name)], ['Email', me.email], ['Day worked', fmtLong(x.workDate)], ['Extra hours', r1(x.hours) + ' h'], proj ? ['Project', proj] : null, ['What they were for', x.reason], ['Approved balance before this request', r1((res.balance && res.balance.balance) || 0) + ' h'], ['Submitted', fmtLong(todayYmd())]],
    statement: 'Approved extra hours are added to the employee\'s balance and can be taken later as overtime leave (one working day = ' + (S.data.settings.hoursPerDay || 8) + ' hours).', signatures: [['Employee', cleanName(me.name)], ['Head of PMO', '']] });
  const pdf = await pdfBase64(rec);
  await sendMail({ to: res.heads.join(','), subject: 'Extra hours for approval · ' + cleanName(me.name) + ' · ' + r1(x.hours) + ' h on ' + fmtDate(x.workDate), html, pdfBase64: pdf, pdfName: 'Extra-hours_' + cleanName(me.name).replace(/\s+/g, '-') + '_' + x.workDate + '.pdf' });
}

/* ---------- REQUESTS (head of PMO): time off and extra hours, each with its own look ---------- */
function renderRequests() {
  const R = S.data.requests || S.req;
  const tab = S.reqTab || 'off';
  const list = (R && R.list) || []; const xlist = (R && R.extra) || [];
  const pending = list.filter((l) => l.status === 'pending'); const xpending = xlist.filter((x) => x.status === 'pending');
  $('#titlebar').innerHTML = `<div><p>Time off and extra hours from the whole team</p><h1>Requests</h1>
    <div class="lvtabs" role="tablist">${[['off', 'Time off', '🌴', pending.length], ['extra', 'Extra hours', '⏱', xpending.length]].map(([k, l, i, n]) => `<button type="button" role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''} ${k}" data-rtab="${k}"><span aria-hidden="true">${i}</span>${l}${n ? ` <span class="navbadge ${k === 'extra' ? 'xbadge' : ''}">${n}</span>` : ''}</button>`).join('')}</div></div>`;
  $('#titlebar').querySelectorAll('[data-rtab]').forEach((b) => (b.onclick = () => { if (S.reqTab !== b.dataset.rtab) { S.reqTab = b.dataset.rtab; render(); } }));
  if (!R) { $('#view').innerHTML = '<div class="card empty">Loading requests…</div>'; api('leaveRequests').then((r) => { S.req = r; if (S.view === 'requests') render(); }).catch(() => {}); return; }
  if (tab === 'extra') return renderExtraRequests(xlist, xpending);
  const st = S.data.settings;
  const today = todayYmd();
  const offNow = list.filter((l) => ['approved', 'confirmed', 'recorded'].includes(l.status) && l.start <= ymd(Date.now() + 6 * 86400000) && (l.end || l.start) >= today);
  const card = (l) => { const x = LEAVE_TYPES[l.type] || {}; const lateTxt = String(l.late).toUpperCase() === 'TRUE'; return `<article class="card float reqcard"><div class="row" style="gap:12px;align-items:flex-start">${avatar({ name: l.name, photo: l.photo })}
      <div style="flex:1;min-width:0"><div class="between"><b>${esc(l.name)}</b><span class="muted" style="font-size:12px">${esc(ago(l.createdAt))}</span></div>
        <div style="margin-top:2px">${x.icon || ''} ${esc(x.en || l.type)} <span class="ar muted" dir="rtl" style="font-size:12.5px">· ${esc(x.ar || '')}</span></div>
        <div class="muted" style="font-size:13px;margin-top:2px">${esc(dRange(l))} · <b>${esc(l.days)}</b> working day${Number(l.days) === 1 ? '' : 's'}${l.type === 'casual' ? ` · ${esc(l.casualUsed)} of ${st.casualPerYear || 7} casual used` : ''}</div>
        ${lateTxt ? '<div class="note" style="background:var(--work-bg);color:var(--work-t);margin-top:8px;font-size:12.5px">Short notice — counted as casual leave</div>' : ''}
        ${l.type === 'ot' ? `<div class="otbox"><div><span>Extra hours on</span><b>${esc(fmtDate(l.otDate))}</b></div><div><span>Approved by</span><b>${esc(l.approverName || '—')}</b></div></div>` : ''}
        ${l.reason ? `<p class="desc open" dir="auto" style="margin:8px 0 0">${esc(l.reason)}</p>` : ''}
        <input class="field" id="note_${esc(l.id)}" placeholder="Note to ${esc(firstName(l.name))} (optional)" style="margin-top:10px;min-height:36px">
        <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" type="button" data-dec="reject" data-id="${esc(l.id)}">Decline</button><button class="btn dark" type="button" data-dec="approve" data-id="${esc(l.id)}">Approve</button></div></div></div></article>`; };
  const row = (l) => { const x = LEAVE_TYPES[l.type] || {}; const s = STATUS[l.status] || STATUS.pending; return `<tr><td>${esc(l.name)}</td><td>${x.icon || ''} ${esc(x.en || l.type)}</td><td>${esc(dRange(l))}</td><td class="num">${esc(l.days)}</td><td><span class="chipst" style="color:${s[1]};background:${s[2]}">${esc(s[0].split(' ·')[0])}</span></td></tr>`; };
  $('#view').innerHTML = `<div class="stack" style="gap:22px">
    <section class="stack" style="gap:12px"><h3 class="sec">Waiting for you <span class="count">${pending.length}</span></h3>${pending.length ? `<div class="reqgrid">${pending.map(card).join('')}</div>` : '<div class="card empty">Nothing waiting. 👌</div>'}</section>
    <section class="stack" style="gap:12px"><h3 class="sec">Off or at an event this week</h3>${offNow.length ? `<div class="atts">${offNow.map((l) => `<span class="att ${l.type === 'event' ? 'firechip' : ''}">${(LEAVE_TYPES[l.type] || {}).icon || ''} <span>${esc(l.name)} · ${esc(dRange(l))}</span></span>`).join('')}</div>` : '<div class="muted">Everyone is in.</div>'}</section>
    <section class="card float stack" style="gap:8px"><h3>History</h3><div class="tblwrap"><table class="tbl"><thead><tr><th>Person</th><th>Type</th><th>Dates</th><th class="num">Days</th><th>Status</th></tr></thead><tbody>${list.filter((l) => l.status !== 'pending').slice(0, 40).map(row).join('') || '<tr><td colspan="5" class="muted">—</td></tr>'}</tbody></table></div></section></div>`;
  $('#view').querySelectorAll('[data-dec]').forEach((b) => (b.onclick = () => decide(b.dataset.id, b.dataset.dec)));
}
function renderExtraRequests(xlist, xpending) {
  const per = S.data.settings.hoursPerDay || 8;
  const card = (x) => `<article class="card xreq"><div class="row" style="gap:12px;align-items:flex-start">${avatar({ name: x.name, photo: x.photo })}
      <div style="flex:1;min-width:0"><div class="between"><div><b>${esc(x.name)}</b><div class="muted" style="font-size:12px">${esc(x.title || '')}</div></div><span class="muted" style="font-size:12px">${esc(ago(x.createdAt))}</span></div>
        <div class="xreqmain"><div class="xh"><b>${esc(r1(x.hours))}</b><span>extra hours</span></div><div class="xd"><span>Worked on</span><b>${esc(fmtDay(x.workDate))}</b>${x.projectId ? `<span>${esc(projectLabel(x.projectId))}</span>` : ''}</div></div>
        <p class="desc open" dir="auto" style="margin:8px 0 0">${esc(x.reason)}</p>
        <div class="muted" style="font-size:12px;margin-top:6px">Balance now ${esc(r1(x.bal))} h → <b>${esc(r1(Number(x.bal) + Number(x.hours)))} h</b> if approved (≈ ${esc(r1((Number(x.bal) + Number(x.hours)) / per))} days)</div>
        <input class="field" id="xnote_${esc(x.id)}" placeholder="Note to ${esc(firstName(x.name))} (optional)" style="margin-top:10px;min-height:36px">
        <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" type="button" data-xdec="reject" data-id="${esc(x.id)}">Decline</button><button class="btn xbtn" type="button" data-xdec="approve" data-id="${esc(x.id)}">Approve hours</button></div></div></div></article>`;
  const row = (x) => { const s = XSTATUS[x.status] || XSTATUS.pending; return `<tr><td>${esc(x.name)}</td><td>${esc(fmtDate(x.workDate))}</td><td class="num">${esc(r1(x.hours))} h</td><td dir="auto" style="max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.reason)}</td><td><span class="chipst" style="color:${s[1]};background:${s[2]}">${esc(s[0].split(' ·')[0])}</span></td></tr>`; };
  $('#view').innerHTML = `<div class="stack xstack" style="gap:22px">
    <section class="stack" style="gap:12px"><h3 class="sec">Extra hours waiting for you <span class="count xcount">${xpending.length}</span></h3>${xpending.length ? `<div class="reqgrid">${xpending.map(card).join('')}</div>` : '<div class="card empty">No extra hours waiting. 👌</div>'}</section>
    <section class="card float stack" style="gap:8px"><h3>History</h3><div class="tblwrap"><table class="tbl"><thead><tr><th>Person</th><th>Day</th><th class="num">Hours</th><th>For</th><th>Status</th></tr></thead><tbody>${xlist.filter((x) => x.status !== 'pending').slice(0, 40).map(row).join('') || '<tr><td colspan="5" class="muted">—</td></tr>'}</tbody></table></div></section></div>`;
  $('#view').querySelectorAll('[data-xdec]').forEach((b) => (b.onclick = () => decideExtra(b.dataset.id, b.dataset.xdec)));
}

// Decisions feel instant: the card leaves right away, the save and the email happen in the background.
async function decide(id, decision, noteArg) {
  const note = noteArg != null ? noteArg : (($('#note_' + id) || {}).value || '');
  const R = S.data.requests || S.req; const item = R && R.list.find((l) => l.id === id);
  if (item) { item.status = decision === 'approve' ? 'approved' : 'rejected'; if (S.data.pendingLeaves) S.data.pendingLeaves--; render(); }
  const ok = decision === 'approve';
  toast(ok ? 'Approved — they will be notified' : 'Declined — they will be notified');
  let res;
  try { res = await call('decideLeave', { id, decision, note }); }
  catch (e) { if (item) item.status = 'pending'; render(); return; }
  S.req = S.data.requests || S.req; if (S.view === 'requests') render();
  const l = res.leave; const x = LEAVE_TYPES[l.type] || {};
  const kind = { annual: 'annual leave', casual: 'casual leave', ot: 'overtime leave' }[l.type] || (x.en || 'leave').toLowerCase();
  const html = letterHtml(ok ? [
    esc(dear(res.email)),
    `I have approved your ${esc(kind)} for ${esc(plural(l.days, 'working day'))}, ${esc(dRangeLong(l))}.`,
    note ? `A note from my side: <span dir="auto">${esc(note)}</span>` : '',
    `This is the internal PMO approval, so you can go ahead with the usual request on the HR system.`,
    `Enjoy your time off.`
  ] : [
    esc(dear(res.email)),
    `Thank you for your request. Unfortunately I am not able to approve your ${esc(kind)} ${esc(dRangeLong(l))} at this time.`,
    note ? `<span dir="auto">${esc(note)}</span>` : '',
    `If you would like to look at other dates, I am happy to talk about it.`
  ]);
  sendMail({ to: res.email, subject: (ok ? 'Leave approved · ' : 'Leave request · not approved · ') + dRange(l), html }).catch(() => {});
}
async function decideExtra(id, decision, noteArg) {
  const note = noteArg != null ? noteArg : (($('#xnote_' + id) || {}).value || '');
  const R = S.data.requests || S.req; const item = R && (R.extra || []).find((x) => x.id === id);
  if (item) { item.status = decision === 'approve' ? 'approved' : 'rejected'; if (S.data.pendingExtra) S.data.pendingExtra--; render(); }
  const ok = decision === 'approve';
  toast(ok ? '⏱ Hours approved — they will be notified' : 'Declined — they will be notified');
  let res;
  try { res = await call('decideExtraHours', { id, decision, note }); }
  catch (e) { if (item) item.status = 'pending'; render(); return; }
  S.req = S.data.requests || S.req; if (S.view === 'requests') render();
  const x = res.rec;
  const html = letterHtml(ok ? [
    esc(dear(res.email)),
    `I have approved the ${esc(hoursTxt(x.hours))} of extra work you did on ${esc(fmtLong(x.workDate))}. Thank you for the extra effort.`,
    note ? `<span dir="auto">${esc(note)}</span>` : '',
    `Your approved balance is now ${esc(hoursTxt(res.balance.balance))}. You can take it as overtime leave from the Time off page in GIE Pulse whenever it suits the work.`
  ] : [
    esc(dear(res.email)),
    `I have reviewed the ${esc(hoursTxt(x.hours))} you logged for ${esc(fmtLong(x.workDate))}, and I am not able to approve them as extra hours.`,
    note ? `<span dir="auto">${esc(note)}</span>` : '',
    `If anything is missing from the details, please let me know and we can look at it again.`
  ]);
  sendMail({ to: res.email, subject: (ok ? 'Extra hours approved · ' : 'Extra hours · not approved · ') + r1(x.hours) + ' h on ' + fmtDate(x.workDate), html }).catch(() => {});
}

/* ---------- notifications bell ---------- */
const NKIND = { leave: ['🌴', 'nk-leave'], decision: ['✅', 'nk-leave'], event: ['🔥', 'nk-fire'], extra: ['⏱', 'nk-extra'], extraDecision: ['⏱', 'nk-extra'], meeting: ['📅', ''] };
function bell() {
  const box = $('#bell'); if (!box) return;
  const list = S.data.notifications || []; const unread = list.filter((n) => !n.read).length;
  const canWebPush = typeof window.__pulseCanAskWebPush === 'function' && window.__pulseCanAskWebPush();
  box.innerHTML = `<button type="button" class="bellbtn" id="bellBtn" aria-label="Notifications${unread ? ', ' + unread + ' new' : ''}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>${unread ? `<span class="badge">${unread}</span>` : ''}</button>
    ${S.bellOpen ? `<div class="bellpop" role="dialog" aria-label="Notifications"><div class="between" style="padding:4px 4px 8px"><b>Notifications</b>${window.pulse.ring ? `<button type="button" class="btn link" id="ringMute" style="font-size:12.5px">${S.ringMuted ? '🔕 الرنة مكتومة' : '🔔 الرنة شغالة'}</button>` : ''}</div>${canWebPush ? `<button type="button" class="btn small light" id="askWebPush" style="width:100%;margin-bottom:8px">🔔 تفعيل إشعارات الآيفون / الويب</button>` : ''}${list.length ? list.slice(0, 14).map((n) => { const k = NKIND[n.kind] || ['•', '']; return `<button type="button" class="nitem ${k[1]} ${n.read ? '' : 'new'}" data-nk="${esc(n.kind)}"><span class="nico" aria-hidden="true">${k[0]}</span><span class="ntxt"><b>${esc(n.title)}</b><span dir="auto">${esc(n.body)}</span><small>${esc(ago(n.createdAt))}</small></span></button>`; }).join('') : '<div class="muted" style="padding:10px">Nothing yet.</div>'}</div>` : ''}`;
  const awp = $('#askWebPush'); if (awp) awp.onclick = async (e) => { e.stopPropagation(); await window.__pulseAskWebPush(); bell(); };
  const rm = $('#ringMute'); if (rm) rm.onclick = async (e) => { e.stopPropagation(); S.ringMuted = !S.ringMuted; await window.pulse.ring.setMuted(S.ringMuted); bell(); };
  $('#bellBtn').onclick = async (e) => {
    e.stopPropagation(); S.bellOpen = !S.bellOpen; bell();
    if (S.bellOpen && unread) { list.forEach((n) => (n.read = true)); call('markNotificationsRead').catch(() => {}); }
  };
  box.querySelectorAll('[data-nk]').forEach((b) => (b.onclick = () => {
    S.bellOpen = false; bell(); const k = b.dataset.nk;
    if ((k === 'leave' || k === 'extra') && has('head') && !isMgmt()) { S.reqTab = k === 'extra' ? 'extra' : 'off'; return go('requests'); }
    S.leaveTab = k === 'extraDecision' || k === 'extra' ? 'extra' : 'off'; go('leave');
  }));
}
document.addEventListener('click', (e) => { if (S.bellOpen && !e.target.closest('#bell')) { S.bellOpen = false; bell(); } });

// popups on open: the head sees waiting requests (time off and extra hours look different); a person sees a fresh decision
function leavePopups() {
  const d = S.data;
  if (has('head') && !isMgmt() && d.pendingLeaves > 0 && sessionStorage.getItem('gp_req_popup') !== String(d.pendingLeaves)) {
    sessionStorage.setItem('gp_req_popup', String(d.pendingLeaves));
    modal.onClose = () => setTimeout(extraPopup, 300);
    return modal(`<div class="row" style="gap:12px"><span style="font-size:28px" aria-hidden="true">🌴</span><div><h2 style="margin:0">${d.pendingLeaves} leave request${d.pendingLeaves > 1 ? 's' : ''} waiting</h2><p class="muted" style="margin:4px 0 0">Approve or decline from <b>Requests → Time off</b>.</p></div></div>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn link" type="button" data-close>Later</button><button class="btn dark" type="button" id="goReq">Open requests</button></div>`, (dlg, close) => { dlg.querySelector('#goReq').onclick = () => { S.reqTab = 'off'; close(); go('requests'); }; });
  }
  if (extraPopup()) return;
  const fresh = (d.notifications || []).find((n) => !n.read && (n.kind === 'decision' || n.kind === 'extraDecision'));
  if (fresh) {
    const isX = fresh.kind === 'extraDecision';
    modal(`<div class="${isX ? 'xpop' : ''}"><div class="row" style="gap:12px"><span style="font-size:28px" aria-hidden="true">${isX ? '⏱' : /approved/i.test(fresh.title) ? '✅' : '📝'}</span><div><h2 style="margin:0">${esc(fresh.title)}</h2><p class="muted" style="margin:4px 0 0" dir="auto">${esc(fresh.body)}</p></div></div></div>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn link" type="button" data-close>Close</button><button class="btn ${isX ? 'xbtn' : 'dark'}" type="button" id="goLv">${isX ? 'Open my extra hours' : 'Open time off'}</button></div>`, (dlg, close) => { dlg.querySelector('#goLv').onclick = () => { S.leaveTab = isX ? 'extra' : 'off'; close(); go('leave'); }; });
    d.notifications.forEach((n) => { if (n.kind === 'decision' || n.kind === 'extraDecision') n.read = true; }); call('markNotificationsRead').catch(() => {});
  }
}
// Extra hours waiting: its own look (indigo + gold), so it never feels like a leave request
function extraPopup() {
  const d = S.data;
  if (!has('head') || isMgmt() || !(d.pendingExtra > 0) || sessionStorage.getItem('gp_x_popup') === String(d.pendingExtra) || $('#modalRoot').innerHTML) return false;
  sessionStorage.setItem('gp_x_popup', String(d.pendingExtra));
  const xs = ((d.requests && d.requests.extra) || []).filter((x) => x.status === 'pending');
  modal(`<div class="xpop"><div class="row" style="gap:14px"><span class="xpopico" aria-hidden="true">⏱</span><div><span class="xlabel">EXTRA HOURS</span><h2 style="margin:2px 0 0">${d.pendingExtra} ${d.pendingExtra > 1 ? 'entries' : 'entry'} to approve</h2></div></div>
      ${xs.slice(0, 4).map((x) => `<div class="xpoprow"><b>${esc(cleanName(x.name))}</b><span>${esc(r1(x.hours))} h · ${esc(fmtDate(x.workDate))}</span></div>`).join('')}${Math.max(d.pendingExtra, xs.length) > Math.min(4, xs.length) ? `<div class="xpoprow muted">+${Math.max(d.pendingExtra, xs.length) - Math.min(4, xs.length)} more in Requests</div>` : ''}</div>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn link" type="button" data-close>Later</button><button class="btn xbtn" type="button" id="goX">Review extra hours</button></div>`, (dlg, close) => { dlg.querySelector('#goX').onclick = () => { S.reqTab = 'extra'; close(); go('requests'); }; });
  return true;
}

/* ---------- event final days (work, added from tasks) ---------- */
function eventFields(E) {
  const per = S.data.settings.eventHoursPerDay || 12;
  return `<div class="firebox">${datesBlock(E, { p: 'ev', unit: (n) => 'working day' + (n === 1 ? '' : 's') + ' · ' + n * per + ' h' })}
    <span class="muted" style="font-size:12px">The heavy work in the last days before an event — workload, not leave. Each day counts ${per} h. <span dir="rtl">ضغط آخر أيام قبل الإيفنت: شغل مش إجازة، وكل يوم بيتحسب ${per} ساعة.</span></span></div>`;
}
function bindEventFields(root, E, redraw) { bindDates(root, E, 'ev', () => redraw()); }
function eventCard(l) {
  const per = (S.data.settings.eventHoursPerDay || 12);
  return `<article class="card evcard"><span class="ico" aria-hidden="true">🔥</span><div style="flex:1;min-width:0"><b class="firetxt">Event final tasks</b>${l.projectId ? ` <span class="pill" style="margin-left:6px">${esc(projectLabel(l.projectId))}</span>` : ''}
    <div class="muted" style="font-size:13px">${esc(dRange(l))} · ${esc(l.days)} long day${Number(l.days) === 1 ? '' : 's'} · <b>${Number(l.days) * per} h</b> on your load</div>${l.reason ? `<div class="muted" style="font-size:12.5px" dir="auto">${esc(l.reason)}</div>` : ''}</div>
    <button class="btn link" type="button" data-evcancel="${esc(l.id)}">Remove</button></article>`;
}
