'use strict';
/* GIE Pulse — time off, event final days, requests (head of PMO), notifications. Loaded before reports.js (which boots the app). */

const LEAVE_TYPES = {
  ot: { en: 'Overtime leave', ar: 'إجازة بدل أوفر تايم / إكسترا أورز', icon: '⏱', note: 'Time back for extra hours you already worked.' },
  annual: { en: 'Annual leave', ar: 'إجازة سنوية', icon: '🌴', note: 'Planned days off. Submit at least 3 days ahead.' },
  casual: { en: 'Casual leave', ar: 'إجازة عارضة', icon: '☕', note: 'Short notice. 7 days a year.' },
  event: { en: 'Event final days', ar: 'أيام الإيفنت الأخيرة', icon: '🔥', note: 'The rush days before and during an event. Counted as long days.' } // work, added from tasks — not a leave type
};
const STATUS = {
  pending: ['Waiting for approval', 'var(--work-t)', 'var(--work-bg)'], approved: ['Approved · confirm to notify HR', 'var(--calm-t)', 'var(--calm-bg)'],
  confirmed: ['Approved · HR notified', 'var(--calm-t)', 'var(--calm-bg)'], rejected: ['Not approved', 'var(--over-t)', 'var(--over-bg)'],
  recorded: ['Recorded', '#A63A26', '#FFE9DC'], cancelled: ['Cancelled', 'var(--muted)', '#EFEEE8']
};
const ymd = (d) => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const todayYmd = () => ymd(new Date());
function workDays(a, b) { if (!a) return 0; let n = 0; const e = new Date((b || a) + 'T00:00:00'); for (let d = new Date(a + 'T00:00:00'); d <= e; d.setDate(d.getDate() + 1)) if (d.getDay() <= 4) n++; return n; }
const leadDays = (start) => Math.round((new Date(start + 'T00:00:00') - new Date(todayYmd() + 'T00:00:00')) / 86400000);
const dRange = (l) => fmtDate(l.start) + (l.end && l.end !== l.start ? ' → ' + fmtDate(l.end) : '');
const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); if (!isFinite(m)) return ''; if (m < 1) return 'just now'; if (m < 60) return m + ' min ago'; if (m < 1440) return Math.round(m / 60) + ' h ago'; return Math.round(m / 1440) + ' d ago'; };
const waveD = (amp = 10, n = 6) => { let d = 'M0 40'; for (let i = 0; i < n; i++) { const x = i * 400; d += ` C${x + 100} ${40 - amp},${x + 300} ${40 + amp},${x + 400} 40`; } return d; };

/* ---------- TIME OFF (everyone) ---------- */
function renderLeave() {
  const d = S.data; const st = d.settings; const L = S.lv || (S.lv = { type: '', start: '', end: '', reason: '', otDate: '', otApprover: '', projectId: '' });
  const casualLeft = Math.max((st.casualPerYear || 7) - (d.casualUsed || 0), 0);
  $('#titlebar').innerHTML = `<div><p>Rest is part of the work · <span class="ar" dir="rtl">الراحة جزء من الشغل</span></p><h1>Time off</h1></div>
    <div class="leavebal"><span><b>${casualLeft}</b> of ${st.casualPerYear || 7}</span><small>casual days left this year</small></div>`;
  const approvers = (d.users || []).filter((u) => (u.roles || []).some((r) => r === 'head' || r === 'pm' || r === 'superadmin')).sort((a, b) => ((b.roles || []).includes('head') ? 1 : 0) - ((a.roles || []).includes('head') ? 1 : 0));
  if (!L.otApprover && approvers.length) L.otApprover = approvers[0].email;
  const days = workDays(L.start, L.end || L.start);
  const late = (L.type === 'annual' || L.type === 'ot') && L.start && leadDays(L.start) < (st.leaveNoticeDays || 3);
  const t = LEAVE_TYPES[L.type];
  const form = !L.type ? '' : `<section class="card float stack leaveform ${L.type === 'event' ? 'fire' : ''}" style="gap:14px">
      <div class="between"><div><span class="label">${t.icon} ${esc(t.en)}</span><div class="ar muted" dir="rtl" style="font-size:13px">${esc(t.ar)}</div></div><button class="btn link" type="button" id="lvClose">Change type</button></div>
      <div class="row" style="gap:12px;flex-wrap:wrap">
        <label class="stack" style="gap:6px;flex:1;min-width:160px"><span class="label">From</span><input class="field" type="date" id="lvStart" value="${esc(L.start)}" min="${L.type === 'event' ? '' : todayYmd()}"></label>
        <label class="stack" style="gap:6px;flex:1;min-width:160px"><span class="label">To</span><input class="field" type="date" id="lvEnd" value="${esc(L.end || L.start)}" min="${esc(L.start || todayYmd())}"></label>
        <div class="daysbox"><b>${days}</b><span>working day${days === 1 ? '' : 's'}</span></div>
      </div>
      ${late ? `<div class="note" style="background:var(--work-bg);color:var(--work-t)">Less than ${st.leaveNoticeDays || 3} days' notice — this will count as <b>casual leave</b> (${casualLeft} left). <span dir="rtl">هتتحسب من العارضة.</span></div>` : ''}
      ${L.type === 'ot' ? `<div class="row" style="gap:12px;flex-wrap:wrap">
          <label class="stack" style="gap:6px;flex:1;min-width:160px"><span class="label">When did you work the extra hours?</span><input class="field" type="date" id="lvOtDate" value="${esc(L.otDate)}" max="${todayYmd()}"></label>
          <label class="stack" style="gap:6px;flex:1;min-width:200px"><span class="label">Who approved the extra hours?</span><select class="field" id="lvAppr">${approvers.map((u) => `<option value="${esc(u.email)}" ${L.otApprover === u.email ? 'selected' : ''}>${esc(u.name)}${(u.roles || []).includes('head') ? ' · Head of PMO' : ''}</option>`).join('')}</select></label></div>` : ''}
      ${L.type === 'event' ? `<label class="stack" style="gap:6px"><span class="label">Which event?</span><select class="field" id="lvProj"><option value="">Choose a project</option>${d.projects.filter((p) => !d.projects.some((c) => String(c.parent) === String(p.id))).map((p) => `<option value="${esc(p.id)}" ${String(L.projectId) === String(p.id) ? 'selected' : ''}>${esc(projectLabel(p.id))}</option>`).join('')}</select></label>` : ''}
      <label class="stack" style="gap:6px"><span class="label">${L.type === 'ot' ? 'What were the extra hours for?' : L.type === 'event' ? 'Note (optional)' : 'Reason (optional)'}</span><textarea class="field" id="lvReason" dir="auto" rows="2" placeholder="${L.type === 'ot' ? 'مثلاً: تجهيز القاعة يوم الجمعة لنهائي SeaPerch' : ''}">${esc(L.reason)}</textarea></label>
      <div class="row" style="justify-content:space-between;align-items:center"><span class="muted" style="font-size:12.5px">${L.type === 'event' ? 'Each event day counts as a long day (' + (st.eventHoursPerDay || 10) + ' h). No approval needed.' : 'Goes to the head of PMO for approval. You\'ll get a notification and an email.'}</span>
        <button class="btn dark" type="button" id="lvSubmit">${L.type === 'event' ? 'Add event days' : 'Send request'}</button></div>
    </section>`;
  const pick = L.type ? '' : `<div class="leavegrid">${['ot', 'annual', 'casual'].map((k) => { const x = LEAVE_TYPES[k]; return `<button type="button" class="leavecard ${k === 'event' ? 'fire' : ''}" data-lt="${k}"><span class="ico" aria-hidden="true">${x.icon}</span><b>${esc(x.en)}</b><span class="ar" dir="rtl">${esc(x.ar)}</span><small>${k === 'casual' ? casualLeft + ' of ' + (st.casualPerYear || 7) + ' days left' : esc(x.note)}</small></button>`; }).join('')}</div>`;
  const mine = (d.myLeaves || []).filter((l) => l.status !== 'cancelled');
  const list = `<section class="stack" style="gap:10px"><h3 class="sec">My requests</h3>${mine.length ? mine.map((l) => { const s = STATUS[l.status] || STATUS.pending; const x = LEAVE_TYPES[l.type] || {}; return `<div class="card leaverow ${l.type === 'event' ? 'fire' : ''}"><span class="ico" aria-hidden="true">${x.icon || ''}</span><div style="flex:1;min-width:0"><b>${esc(x.en || l.type)}</b>${String(l.late).toUpperCase() === 'TRUE' ? ' <span class="muted" style="font-size:12px">· late notice</span>' : ''}<div class="muted" style="font-size:13px">${esc(dRange(l))} · ${esc(l.days)} day${Number(l.days) === 1 ? '' : 's'}${l.reason ? ' · <span dir="auto">' + esc(l.reason) + '</span>' : ''}</div>${l.note ? `<div class="muted" style="font-size:12.5px" dir="auto">“${esc(l.note)}”</div>` : ''}</div>
      <span class="chipst" style="color:${s[1]};background:${s[2]}">${esc(s[0])}</span>
      ${l.status === 'approved' ? `<button class="btn dark small" type="button" data-confirm="${esc(l.id)}" title="Sends a formal email to HR and the head of PMO">✓ Confirm</button>` : ''}
      ${l.status === 'pending' || l.status === 'recorded' ? `<button class="btn link" type="button" data-cancel="${esc(l.id)}">Cancel</button>` : ''}</div>`; }).join('') : '<div class="card empty">No requests yet.</div>'}</section>`;
  $('#view').innerHTML = `<div class="stack" style="gap:22px">${pick}${form}${list}</div>`;

  $('#view').querySelectorAll('[data-lt]').forEach((b) => (b.onclick = () => { S.lv = { type: b.dataset.lt, start: '', end: '', reason: '', otDate: '', otApprover: '', projectId: '' }; render(); }));
  const on = (id, k, rerender) => { const el = $(id); if (el) el.oninput = el.onchange = () => { L[k] = el.value; if (k === 'start' && (!L.end || L.end < L.start)) L.end = L.start; if (rerender) { renderLeave(); if (k === 'start') lateNotice(L); } }; };
  on('#lvStart', 'start', true); on('#lvEnd', 'end', true); on('#lvOtDate', 'otDate'); on('#lvAppr', 'otApprover'); on('#lvProj', 'projectId'); on('#lvReason', 'reason');
  const close = $('#lvClose'); if (close) close.onclick = () => { S.lv = null; render(); };
  const sub = $('#lvSubmit'); if (sub) sub.onclick = () => submitLeave(L);
  $('#view').querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = async () => { await call('cancelLeave', { id: b.dataset.cancel }); await refresh(); }));
  $('#view').querySelectorAll('[data-confirm]').forEach((b) => (b.onclick = () => confirmLeave(b.dataset.confirm)));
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
  if (!L.start) return toast('Pick the dates first');
  if (!workDays(L.start, L.end || L.start)) return toast('Those dates have no working days (Sun–Thu)');
  if (L.type === 'ot' && (!L.otDate || !L.reason.trim())) return toast('Add the reason and the day you worked the extra hours');
  if (L.type === 'event' && !L.projectId) return toast('Choose the event');
  const res = await call('submitLeave', { type: L.type, start: L.start, end: L.end || L.start, reason: L.reason.trim(), otDate: L.otDate, otApprover: L.type === 'ot' ? L.otApprover : '', projectId: L.projectId });
  const lv = res.leave; const x = LEAVE_TYPES[lv.type];
  // short heads-up email to the head of PMO, from your own Gmail
  if (lv.type !== 'event' && !S.viewAs && res.heads && res.heads.length) {
    const me = S.data.me;
    const html = `<div style="font-family:Segoe UI,Arial,sans-serif;color:#14201E"><p><b>${esc(me.name)}</b> sent a leave request in GIE Pulse.</p>
      <table style="border-collapse:collapse;font-size:14px">${[['Type', x.en + ' · ' + x.ar], ['Dates', dRange(lv)], ['Working days', lv.days], lv.reason ? ['Reason', lv.reason] : null, lv.otDate ? ['Extra hours worked on', fmtDate(lv.otDate)] : null, res.late ? ['Note', 'Less than 3 days\' notice — counted as casual leave'] : null].filter(Boolean).map(([k, v]) => `<tr><td style="padding:4px 18px 4px 0;color:#6E7874">${esc(k)}</td><td style="padding:4px 0" dir="auto">${esc(String(v))}</td></tr>`).join('')}</table>
      <p style="margin-top:16px">Open GIE Pulse → <b>Requests</b> to approve or decline.</p></div>`;
    window.pulse.sendReport({ to: res.heads.join(','), subject: 'Leave request · ' + me.name + ' · ' + dRange(lv), html }).catch(() => {});
  }
  S.lv = null;
  toast(lv.type === 'event' ? '🔥 Event days added' : res.late ? 'Sent — counted as casual leave (short notice)' : 'Request sent to the head of PMO');
  await refresh();
}

// After approval: one click sends a polite formal email to HR + head of PMO, from the person's own Gmail
async function confirmLeave(id) {
  const res = await call('confirmLeave', { id });
  const l = res.leave; const me = S.data.me; const x = LEAVE_TYPES[l.type];
  const enType = { annual: 'annual leave', casual: 'casual leave', ot: 'overtime compensation leave' }[l.type] || x.en.toLowerCase();
  const n = Number(l.days); const daysEn = n === 1 ? 'one working day' : n + ' working days';
  const when = l.end && l.end !== l.start ? `from <b>${esc(fmtDate(l.start))}</b> to <b>${esc(fmtDate(l.end))}</b>` : `on <b>${esc(fmtDate(l.start))}</b>`;
  const html = `<div style="font-family:'Segoe UI',Arial,sans-serif;color:#14201E;line-height:1.7;font-size:15px">
    <p>Dear Ms. Hasnaa Salah and Mr. ${esc(res.decidedByName)},</p>
    <p>I would like to inform you that I will be taking <b>${esc(enType)}</b> for ${esc(daysEn)}, ${when}.</p>
    ${l.type === 'ot' ? `<p>This leave is in compensation for extra working hours completed on <b>${esc(fmtDate(l.otDate))}</b>${res.approverName ? `, approved by ${esc(res.approverName)}` : ''}${l.reason ? ` — ${esc(l.reason)}` : ''}.</p>` : l.reason ? `<p>Reason: ${esc(l.reason)}.</p>` : ''}
    <p>This leave has been approved by <b>${esc(res.decidedByName)}</b>, Head of the PMO.</p>
    <p>Kindly note this in my records. Thank you for your kind understanding.</p>
    <p>Best regards,<br><b>${esc(me.name)}</b><br><span style="color:#6E7874">${esc(me.email)}</span></p>
    <table style="border-collapse:collapse;font-size:13px;margin-top:10px;color:#3F4B48">${[['Type', x.en], ['Dates', dRange(l)], ['Working days', l.days], l.otDate ? ['Overtime worked on', fmtDate(l.otDate)] : null, l.otDate && res.approverName ? ['Overtime approved by', res.approverName] : null, ['Leave approved by', res.decidedByName]].filter(Boolean).map(([k, v]) => `<tr><td style="padding:3px 16px 3px 0;color:#6E7874">${esc(k)}</td><td>${esc(String(v))}</td></tr>`).join('')}</table></div>`;
  if (S.viewAs) toast('Demo view — email not sent');
  else {
    try { await window.pulse.sendReport({ to: [res.hr, res.decidedBy].filter(Boolean).join(','), subject: 'Leave notice · ' + me.name + ' · ' + dRange(l), html }); toast('✓ HR and the head of PMO were notified'); }
    catch (e) { toast('Confirmed, but the email did not send: ' + (e.message || e)); }
  }
  await refresh();
}

/* ---------- REQUESTS (head of PMO) ---------- */
async function renderRequests() {
  $('#titlebar').innerHTML = `<div><p>Leave requests and event days from the whole team</p><h1>Requests</h1></div>`;
  if (!S.req) { $('#view').innerHTML = '<div class="card empty">Loading requests…</div>'; try { S.req = await call('leaveRequests'); } catch (e) { S.req = { list: [] }; } if (S.view !== 'requests') return; }
  const st = S.data.settings; const list = S.req.list || [];
  const pending = list.filter((l) => l.status === 'pending');
  const today = todayYmd();
  const offNow = list.filter((l) => ['approved', 'confirmed', 'recorded'].includes(l.status) && l.start <= ymd(Date.now() + 6 * 86400000) && (l.end || l.start) >= today);
  const card = (l) => { const x = LEAVE_TYPES[l.type] || {}; const lateTxt = String(l.late).toUpperCase() === 'TRUE'; return `<article class="card float reqcard"><div class="row" style="gap:12px;align-items:flex-start">${avatar({ name: l.name, photo: l.photo })}
      <div style="flex:1;min-width:0"><div class="between"><b>${esc(l.name)}</b><span class="muted" style="font-size:12px">${esc(ago(l.createdAt))}</span></div>
        <div style="margin-top:2px">${x.icon || ''} ${esc(x.en || l.type)} <span class="ar muted" dir="rtl" style="font-size:12.5px">· ${esc(x.ar || '')}</span></div>
        <div class="muted" style="font-size:13px;margin-top:2px">${esc(dRange(l))} · <b>${esc(l.days)}</b> working day${Number(l.days) === 1 ? '' : 's'}${l.type === 'casual' ? ` · ${esc(l.casualUsed)} of ${st.casualPerYear || 7} casual used` : ''}</div>
        ${lateTxt ? '<div class="note" style="background:var(--work-bg);color:var(--work-t);margin-top:8px;font-size:12.5px">Short notice — counted as casual leave</div>' : ''}
        ${l.type === 'ot' ? `<div class="otbox"><div><span>Extra hours on</span><b>${esc(fmtDate(l.otDate))}</b></div><div><span>Approved by</span><b>${esc(l.approverName || '—')}</b></div></div>` : ''}
        ${l.reason ? `<p class="desc open" dir="auto" style="margin:8px 0 0">${esc(l.reason)}</p>` : ''}
        <input class="field" id="note_${esc(l.id)}" placeholder="Note to ${esc(String(l.name).split(' ')[0])} (optional)" style="margin-top:10px;min-height:36px">
        <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" type="button" data-dec="reject" data-id="${esc(l.id)}">Decline</button><button class="btn dark" type="button" data-dec="approve" data-id="${esc(l.id)}">Approve</button></div></div></div></article>`; };
  const row = (l) => { const x = LEAVE_TYPES[l.type] || {}; const s = STATUS[l.status] || STATUS.pending; return `<tr><td>${esc(l.name)}</td><td>${x.icon || ''} ${esc(x.en || l.type)}</td><td>${esc(dRange(l))}</td><td class="num">${esc(l.days)}</td><td><span class="chipst" style="color:${s[1]};background:${s[2]}">${esc(s[0].split(' ·')[0])}</span></td></tr>`; };
  $('#view').innerHTML = `<div class="stack" style="gap:22px">
    <section class="stack" style="gap:12px"><h3 class="sec">Waiting for you <span class="count">${pending.length}</span></h3>${pending.length ? `<div class="reqgrid">${pending.map(card).join('')}</div>` : '<div class="card empty">Nothing waiting. 👌</div>'}</section>
    <section class="stack" style="gap:12px"><h3 class="sec">Off or at an event this week</h3>${offNow.length ? `<div class="atts">${offNow.map((l) => `<span class="att ${l.type === 'event' ? 'firechip' : ''}">${(LEAVE_TYPES[l.type] || {}).icon || ''} <span>${esc(l.name)} · ${esc(dRange(l))}</span></span>`).join('')}</div>` : '<div class="muted">Everyone is in.</div>'}</section>
    <section class="card float stack" style="gap:8px"><h3>History</h3><table class="tbl"><thead><tr><th>Person</th><th>Type</th><th>Dates</th><th class="num">Days</th><th>Status</th></tr></thead><tbody>${list.filter((l) => l.status !== 'pending').slice(0, 40).map(row).join('') || '<tr><td colspan="5" class="muted">—</td></tr>'}</tbody></table></section></div>`;
  $('#view').querySelectorAll('[data-dec]').forEach((b) => (b.onclick = () => decide(b.dataset.id, b.dataset.dec)));
}
async function decide(id, decision) {
  const note = ($('#note_' + id) || {}).value || '';
  const res = await call('decideLeave', { id, decision, note });
  const l = res.leave; const x = LEAVE_TYPES[l.type] || {}; const ok = decision === 'approve';
  if (!S.viewAs) {
    const html = `<div style="font-family:Segoe UI,Arial,sans-serif;color:#14201E"><p>${ok ? '✓ Your leave was <b>approved</b>.' : 'Your leave request was <b>not approved</b>.'}</p>
      <p>${esc(x.en || '')} · ${esc(dRange(l))} · ${esc(l.days)} working day${Number(l.days) === 1 ? '' : 's'}</p>${note ? `<p dir="auto">“${esc(note)}”</p>` : ''}
      ${ok ? '<p>Open GIE Pulse → <b>Time off</b> and press <b>✓ Confirm</b> to notify HR.</p>' : ''}<p style="color:#6E7874">— ${esc(S.data.me.name)}</p></div>`;
    window.pulse.sendReport({ to: res.email, subject: (ok ? 'Leave approved' : 'Leave not approved') + ' · ' + dRange(l), html }).catch(() => {});
  }
  toast(ok ? 'Approved — they were notified' : 'Declined — they were notified');
  S.req = null; await refresh();
}

/* ---------- notifications bell ---------- */
function bell() {
  const box = $('#bell'); if (!box) return;
  const list = S.data.notifications || []; const unread = list.filter((n) => !n.read).length;
  box.innerHTML = `<button type="button" class="bellbtn" id="bellBtn" aria-label="Notifications${unread ? ', ' + unread + ' new' : ''}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>${unread ? `<span class="badge">${unread}</span>` : ''}</button>
    ${S.bellOpen ? `<div class="bellpop" role="dialog" aria-label="Notifications"><div class="between" style="padding:4px 4px 8px"><b>Notifications</b></div>${list.length ? list.slice(0, 12).map((n) => `<button type="button" class="nitem ${n.read ? '' : 'new'}" data-nk="${esc(n.kind)}"><b>${esc(n.title)}</b><span dir="auto">${esc(n.body)}</span><small>${esc(ago(n.createdAt))}</small></button>`).join('') : '<div class="muted" style="padding:10px">Nothing yet.</div>'}</div>` : ''}`;
  $('#bellBtn').onclick = async (e) => {
    e.stopPropagation(); S.bellOpen = !S.bellOpen; bell();
    if (S.bellOpen && unread) { list.forEach((n) => (n.read = true)); call('markNotificationsRead').catch(() => {}); }
  };
  box.querySelectorAll('[data-nk]').forEach((b) => (b.onclick = () => { S.bellOpen = false; bell(); go(b.dataset.nk === 'leave' || b.dataset.nk === 'event' ? (has('head') ? 'requests' : 'leave') : 'leave'); }));
}
document.addEventListener('click', (e) => { if (S.bellOpen && !e.target.closest('#bell')) { S.bellOpen = false; bell(); } });

// popups on open: head sees waiting requests; a person sees a fresh decision
function leavePopups() {
  const d = S.data;
  if ((has('head')) && d.pendingLeaves > 0 && sessionStorage.getItem('gp_req_popup') !== String(d.pendingLeaves)) {
    sessionStorage.setItem('gp_req_popup', String(d.pendingLeaves));
    return modal(`<div class="row" style="gap:12px"><span style="font-size:28px" aria-hidden="true">🌴</span><div><h2 style="margin:0">${d.pendingLeaves} leave request${d.pendingLeaves > 1 ? 's' : ''} waiting</h2><p class="muted" style="margin:4px 0 0">Approve or decline from <b>Requests</b>.</p></div></div>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn link" type="button" data-close>Later</button><button class="btn dark" type="button" id="goReq">Open requests</button></div>`, (dlg, close) => { dlg.querySelector('#goReq').onclick = () => { close(); go('requests'); }; });
  }
  const fresh = (d.notifications || []).find((n) => !n.read && n.kind === 'decision');
  if (fresh) {
    modal(`<div class="row" style="gap:12px"><span style="font-size:28px" aria-hidden="true">${/approved/i.test(fresh.title) ? '✅' : '📝'}</span><div><h2 style="margin:0">${esc(fresh.title)}</h2><p class="muted" style="margin:4px 0 0" dir="auto">${esc(fresh.body)}</p></div></div>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn link" type="button" data-close>Close</button><button class="btn dark" type="button" id="goLv">Open time off</button></div>`, (dlg, close) => { dlg.querySelector('#goLv').onclick = () => { close(); go('leave'); }; });
    d.notifications.forEach((n) => { if (n.kind === 'decision') n.read = true; }); call('markNotificationsRead').catch(() => {});
  }
}

/* ---------- event final days (work, added from tasks) ---------- */
// Small shared form piece: from / to + live "N long days · H h" counter.
function eventFields(E) {
  const st = S.data.settings; const n = workDays(E.start, E.end || E.start); const per = st.eventHoursPerDay || 10;
  return `<div class="firebox"><div class="row" style="gap:10px;flex-wrap:wrap">
      <label class="stack" style="gap:6px;flex:1;min-width:140px"><span class="label">From</span><input class="field" type="date" id="evStart" value="${esc(E.start)}"></label>
      <label class="stack" style="gap:6px;flex:1;min-width:140px"><span class="label">To</span><input class="field" type="date" id="evEnd" value="${esc(E.end || E.start)}" min="${esc(E.start)}"></label>
      <div class="daysbox"><b>${n * per} h</b><span>${n} long day${n === 1 ? '' : 's'}</span></div></div>
    <span class="muted" style="font-size:12px">Each event day counts ${per} h — the rush is real. <span dir="rtl">كل يوم إيفنت بيتحسب ${per} ساعات.</span></span></div>`;
}
function bindEventFields(root, E, redraw) {
  const a = root.querySelector('#evStart'); const b = root.querySelector('#evEnd');
  if (a) a.onchange = () => { E.start = a.value; if (!E.end || E.end < E.start) E.end = E.start; redraw(); };
  if (b) b.onchange = () => { E.end = b.value; redraw(); };
}
function eventCard(l) {
  const per = (S.data.settings.eventHoursPerDay || 10);
  return `<article class="card evcard"><span class="ico" aria-hidden="true">🔥</span><div style="flex:1;min-width:0"><b class="firetxt">Event final days</b>${l.projectId ? ` <span class="pill" style="margin-left:6px">${esc(projectLabel(l.projectId))}</span>` : ''}
    <div class="muted" style="font-size:13px">${esc(dRange(l))} · ${esc(l.days)} long day${Number(l.days) === 1 ? '' : 's'} · <b>${Number(l.days) * per} h</b> on your load</div>${l.reason ? `<div class="muted" style="font-size:12.5px" dir="auto">${esc(l.reason)}</div>` : ''}</div>
    <button class="btn link" type="button" data-evcancel="${esc(l.id)}">Remove</button></article>`;
}
