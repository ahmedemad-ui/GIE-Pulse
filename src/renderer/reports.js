/* GIE Pulse — renderer part 3: reports, dates, start */
'use strict';

/* ---------- REPORTS ---------- */
function renderReports() {
  const R = S.report; const d = S.data;
  const people = S.dash ? S.dash.people : d.users.map((u) => ({ email: String(u.email).toLowerCase(), name: u.name, roles: u.roles, photo: u.photo }));
  if (!R.target && people.length) R.target = people[0].email;
  $('#titlebar').innerHTML = `<div><p>One person, a group, or the whole team · ready as a PDF</p><h1>Reports</h1></div>`;
  const scopes = [['person', 'One person', 'Coordinator or manager'], ['team', 'Whole team', 'Everyone in the PMO'], ['managers', 'Managers only', 'Project managers'], ['coordinators', 'Coordinators only', 'All coordinators']];
  $('#view').innerHTML = `<div class="grid g2" style="align-items:start">
    <section class="card float stack" style="gap:18px">
      <span class="label">1 · Who is this report for?</span>
      <div class="grid g2" style="gap:8px">${scopes.map(([k, l, s]) => `<button type="button" class="card" data-scope="${k}" style="text-align:left;padding:12px;border:2px solid ${R.scope === k ? 'var(--ink)' : 'var(--line)'};border-radius:14px"><div style="font-weight:700">${l}</div><div class="muted" style="font-size:12px">${s}</div></button>`).join('')}</div>
      ${R.scope === 'person' ? `<div class="stack" style="gap:6px;max-height:300px;overflow:auto">${people.map((p) => `<button type="button" class="row card" data-person="${esc(p.email)}" style="padding:6px 10px;border-radius:12px;border:2px solid ${R.target === p.email ? 'var(--ink)' : 'var(--line)'};text-align:left">${avatar(p, 'sm')}<span style="flex:1;font-weight:600">${esc(p.name)}</span><span class="muted" style="font-size:12px">${p.roles.includes('pm') ? 'Manager' : 'Coordinator'}</span></button>`).join('')}</div>` : ''}
      <span class="label">2 · Period</span>
      <div class="seg">${[[2, 'Last 2 weeks'], [4, 'Last 4 weeks']].map(([k, l]) => `<button type="button" class="${R.weeks === k ? 'on' : ''}" data-weeks="${k}" style="flex:1">${l}</button>`).join('')}</div>
      <span class="label">3 · Send</span>
      <button class="btn dark" type="button" id="rDownload" style="min-height:50px">Download PDF</button>
      <div class="row"><input class="field" id="rTo" type="email" placeholder="management@… (comma for several)" value="${esc(R.to)}" aria-label="Send to"><button class="btn" type="button" id="rEmail">Email</button></div>
      <p class="muted" style="margin:0;font-size:12px">The email goes from your own Gmail, with the PDF attached.</p>
    </section>
    <section class="card float stack"><span class="label">What's inside</span>
      <p style="margin:0;line-height:1.6;color:var(--ink-2)">Load per week · hours worked vs capacity · tasks finished (planned vs actual) · tasks not done and why · why tasks took longer · meetings from Google Calendar · business development time for managers · workload size (teams, partners, projects).</p>
      <div class="note" style="background:var(--paper);font-weight:500">Hashtags stay out of reports — numbers only for management.</div></section>
  </div>`;
  const v = $('#view');
  v.querySelectorAll('[data-scope]').forEach((b) => (b.onclick = () => { R.scope = b.dataset.scope; render(); }));
  v.querySelectorAll('[data-person]').forEach((b) => (b.onclick = () => { R.target = b.dataset.person; render(); }));
  v.querySelectorAll('[data-weeks]').forEach((b) => (b.onclick = () => { R.weeks = Number(b.dataset.weeks); render(); }));
  $('#rTo').oninput = (e) => { R.to = e.target.value; };
  $('#rDownload').onclick = () => makeReport('save');
  $('#rEmail').onclick = () => { if (!R.to) return toast('Add an email address'); makeReport('email'); };
}

async function makeReport(mode) {
  const R = S.report;
  toast('Preparing the report…');
  const data = await call('reportData', { scope: R.scope, target: R.target, weeks: R.weeks });
  const { html, title, fileName } = reportHTML(data);
  if (mode === 'save') { const res = await window.pulse.reportPdf({ html, fileName, action: 'save' }); if (res && res.saved) toast('Saved: ' + res.saved); return; }
  const res = await window.pulse.reportPdf({ html, fileName, action: 'base64' });
  await window.pulse.sendReport({ to: R.to, subject: 'GIE Pulse · ' + title, html: `<p>Hi,</p><p>Attached is the GIE Pulse workload report: <b>${esc(title)}</b>.</p>`, pdfBase64: res.base64, pdfName: fileName });
  toast('Sent to ' + R.to);
}

function reportHTML(data) {
  const R = S.report; const cap = S.data.settings.hoursPerDay * S.data.settings.workDays;
  const weeks = data.weeks; const people = data.people; const capAll = cap * weeks.length;
  const person = R.scope === 'person' ? people[0] : null;
  const title = person ? person.name : { team: 'PMO department', managers: 'Project managers', coordinators: 'Coordinators' }[R.scope];
  const period = fmtDate(weeks[0]) + ' – ' + fmtDate(addDays(weeks[weeks.length - 1], 6));
  const sumH = (p) => r1(p.weeks.slice(-weeks.length).reduce((a, x) => a + x.total, 0));
  const totalH = r1(people.reduce((a, p) => a + sumH(p), 0));
  const avg = people.length ? Math.round(totalH / (capAll * people.length) * 100) : 0;
  const done = data.tasks.filter((t) => t.status === 'done' || t.status === 'longer');
  const longer = done.filter((t) => t.status === 'longer');
  const notDone = data.tasks.filter((t) => t.status === 'notdone');
  const meet = r1(people.reduce((a, p) => a + p.weeks.slice(-weeks.length).reduce((s, x) => s + x.meetings, 0), 0));
  const bd = r1(people.reduce((a, p) => a + p.weeks.slice(-weeks.length).reduce((s, x) => s + x.bd, 0), 0));
  const over = people.filter((p) => Math.round(sumH(p) / capAll * 100) > 100).length;
  const c = (p) => (p > 100 ? '#B23A26' : p >= 70 ? '#8A5D00' : '#1F6B47');
  const bg = (p) => (p > 100 ? '#FCE6E1' : p >= 70 ? '#FBF0D9' : '#E3F3EA');
  const weekPct = weeks.map((w, i) => { const tot = people.reduce((a, p) => a + (p.weeks.slice(-weeks.length)[i] || { total: 0 }).total, 0); return Math.round(tot / (cap * Math.max(people.length, 1)) * 100); });
  const rs = {}; longer.forEach((t) => { rs[t.reason] = (rs[t.reason] || 0) + 1; });
  const projNames = [...new Set(data.tasks.map((t) => (data.projects.find((p) => p.id === t.projectId) || {}).name).filter(Boolean))];
  const summary = person
    ? `${esc(person.name)} worked ${sumH(person)} h of ${capAll} h (${avg}%) across ${projNames.length} project${projNames.length === 1 ? '' : 's'}${projNames.length ? ' (' + esc(projNames.join(', ')) + ')' : ''}. ${done.length ? Math.round(longer.length / done.length * 100) : 0}% of finished tasks took longer than planned${longer.length ? ', mostly because of ' + esc(Object.keys(rs).sort((a, b) => rs[b] - rs[a])[0].toLowerCase()) : ''}.`
    : `${over} of ${people.length} people worked above their hours. Average load ${avg}%. ${longer.length} tasks took longer than planned.`;
  const rows = person
    ? done.slice(0, 12).map((t) => `<tr><td>${esc(t.title)}</td><td>${esc((data.projects.find((p) => p.id === t.projectId) || {}).name)}</td><td class="n">${r1(t.hours)} h</td><td class="n" style="color:${Number(t.actualHours) > Number(t.hours) ? '#B23A26' : '#1C1D1A'}">${r1(t.actualHours || t.hours)} h</td></tr>`).join('')
    : people.map((p) => { const pc = Math.round(sumH(p) / capAll * 100); return `<tr><td>${esc(p.name)}</td><td>${p.roles.includes('pm') ? 'Project manager' : 'Coordinator'}</td><td class="n">${sumH(p)} h</td><td class="n" style="color:${c(pc)};font-weight:700">${pc}%</td></tr>`; }).join('');
  const ecg = ecgPath(40, 30, 3, 266).replace(/(\d+(\.\d+)?)/g, (m) => m);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:"Segoe UI",Arial,sans-serif;color:#1C1D1A;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .page{width:210mm;min-height:297mm;display:flex;flex-direction:column}
    .top{background:#111210;color:#ECE9DF;padding:28px 40px 34px;position:relative;overflow:hidden}
    .top svg.e{position:absolute;left:0;bottom:6px;width:100%;height:48px;opacity:.5}
    .brand{display:flex;align-items:center;gap:10px;font-weight:800;letter-spacing:.04em;font-size:14px}
    .meta{font:11px Consolas,monospace;color:#A9A69C}
    h1{margin:22px 0 2px;font-size:30px}.sub{color:#A9A69C;font-size:13px}
    .in{padding:22px 40px;display:flex;flex-direction:column;gap:16px;flex:1}
    .tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.tile{border-radius:14px;padding:12px 14px;background:#F4F3EF}
    .tile b{display:block;font:700 22px Consolas,monospace;margin-top:4px}.tile span{font-size:11px;color:#45443F}
    .short{background:#F4F3EF;border-radius:14px;padding:12px 16px;font-size:13px;line-height:1.5}
    .two{display:grid;grid-template-columns:200px 1fr;gap:22px}.h{font-size:13px;font-weight:700;margin-bottom:6px}
    .bars{display:flex;gap:12px;align-items:flex-end;height:110px;border-bottom:1px solid #D9D6CE}.bars div{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px;height:100%;font:700 11px Consolas,monospace}
    .bars i{display:block;width:100%;border-radius:6px 6px 0 0}
    table{width:100%;border-collapse:collapse;font-size:12px}th{text-align:left;font-size:10px;text-transform:uppercase;color:#6B6A63;border-bottom:1px solid #1C1D1A;padding:4px 0}td{padding:5px 0;border-bottom:1px solid #EEECE6}.n{text-align:right;font-family:Consolas,monospace}
    .foot{padding:12px 40px;border-top:1px solid #E7E5DF;display:flex;justify-content:space-between;font-size:11px;color:#45443F}
  </style></head><body><div class="page">
    <div class="top"><svg class="e" viewBox="0 0 800 60" preserveAspectRatio="none"><path d="${ecg}" fill="none" stroke="#74E0A6" stroke-width="1.5"/></svg>
      <div style="display:flex;justify-content:space-between;align-items:center;position:relative"><div class="brand"><svg width="24" height="24" viewBox="0 0 32 32"><rect x="10" y="2.5" width="12" height="27" rx="6" fill="none" stroke="#ECE9DF" stroke-width="1.6"/><path d="M10.8 19 H21.2 V23.5 a5.2 5.2 0 0 1 -10.4 0 Z" fill="#74E0A6"/><path d="M1 18 H10 L12.5 18 L14.5 7 L17.5 27 L19.5 15 L21.5 18 H31" fill="none" stroke="#ECE9DF" stroke-width="1.8"/></svg>GIE PULSE</div><div class="meta">WORKLOAD REPORT · ${esc(period.toUpperCase())}</div></div>
      <h1 style="position:relative">${esc(title)}</h1><div class="sub" style="position:relative">${person ? esc(person.roles.includes('pm') ? 'Project manager' : 'Coordinator') + ' · ' : people.length + ' people · '}${weeks.length}-week report</div></div>
    <div class="in">
      <div class="tiles">
        <div class="tile" style="background:${bg(avg)}"><span>Average load</span><b style="color:${c(avg)}">${avg}%</b><span>over ${weeks.length} weeks</span></div>
        <div class="tile"><span>Hours worked</span><b>${totalH} h</b><span>of ${capAll * people.length} h capacity</span></div>
        <div class="tile"><span>${person ? 'Tasks finished' : 'Over capacity'}</span><b>${person ? done.length : over + ' / ' + people.length}</b><span>${person ? notDone.length + ' not done' : 'people above 100%'}</span></div>
        <div class="tile"><span>Took longer</span><b>${done.length ? Math.round(longer.length / done.length * 100) : 0}%</b><span>${longer.length} of ${done.length} tasks</span></div>
      </div>
      <div class="short"><b>In short: </b>${summary}</div>
      <div class="two"><div><div class="h">Load by week</div><div class="bars">${weekPct.map((p) => `<div>${p}%<i style="height:${Math.min(p / 115 * 100, 100)}%;background:${p > 100 ? '#E0533D' : p >= 70 ? '#E3A21A' : '#2F9E6E'}"></i></div>`).join('')}</div>
        <div style="display:flex;gap:12px;font-size:11px;color:#45443F;margin-top:4px">${weeks.map((w) => `<span style="flex:1;text-align:center">${esc(fmtShort(w))}</span>`).join('')}</div></div>
        <div><div class="h">${person ? 'Tasks finished' : 'People'}</div><table><tr>${person ? '<th>Task</th><th>Project</th><th class="n">Planned</th><th class="n">Actual</th>' : '<th>Name</th><th>Role</th><th class="n">Hours</th><th class="n">Load</th>'}</tr>${rows || '<tr><td colspan="4">—</td></tr>'}</table></div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:22px">
        <div><div class="h">Why tasks took longer</div>${Object.keys(rs).length ? Object.keys(rs).map((k) => `<div style="display:flex;justify-content:space-between;font-size:12px;padding:4px 0;border-bottom:1px solid #EEECE6"><span>${esc(k)}</span><b>${Math.round(rs[k] / longer.length * 100)}%</b></div>`).join('') : '<div style="font-size:12px;color:#6B6A63">None</div>'}</div>
        <div><div class="h">Not done yet</div>${notDone.length ? notDone.slice(0, 6).map((t) => `<div style="display:flex;justify-content:space-between;font-size:12px;padding:4px 0;border-bottom:1px solid #EEECE6"><span>${esc(t.title)}</span><span style="color:#B23A26">${esc(t.reason)}</span></div>`).join('') : '<div style="font-size:12px;color:#6B6A63">Nothing open</div>'}</div>
      </div>
      <div class="tiles" style="grid-template-columns:repeat(4,1fr)"><div class="tile" style="background:#fff;border:1px solid #E7E5DF"><span>Projects</span><b>${projNames.length}</b></div><div class="tile" style="background:#fff;border:1px solid #E7E5DF"><span>Meetings</span><b>${meet} h</b></div><div class="tile" style="background:#fff;border:1px solid #E7E5DF"><span>Business development</span><b>${bd} h</b></div><div class="tile" style="background:#fff;border:1px solid #E7E5DF"><span>Teams handled</span><b>${esc(projNames.map((n) => (data.projects.find((p) => p.name === n) || {}).teams).filter(Boolean).reduce((a, b) => a + Number(b), 0) || '—')}</b></div></div>
    </div>
    <div class="foot"><span>Make the invisible work visible. · <span dir="rtl">خلّي الشغل اللي محدش شايفه.. يبان.</span></span><span style="font-family:Consolas,monospace">GIE PULSE</span></div>
  </div></body></html>`;
  const fileName = 'GIE-Pulse_' + title.replace(/\s+/g, '-') + '_' + weeks[0] + '.pdf';
  return { html, title: title + ' · ' + period, fileName };
}

/* ---------- dates ---------- */
function fmtDate(s) { if (!s) return ''; const d = new Date(String(s).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? String(s) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
function fmtShort(s) { return fmtDate(s); }
function addDays(s, n) { const d = new Date(String(s).slice(0, 10) + 'T00:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }
function timeAgo(t) { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m + ' min ago'; }

boot();
