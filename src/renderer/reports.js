/* GIE Pulse — renderer part 3: reports, dates, start */
'use strict';

/* ---------- REPORTS ---------- */
function renderReports() {
  const R = S.report; const d = S.data;
  const people = S.dash ? S.dash.people : d.users.filter((u) => !(u.roles || []).every((r) => r === 'head')).map((u) => ({ email: String(u.email).toLowerCase(), name: u.name, roles: u.roles, title: u.title, photo: u.photo }));
  if (!R.targets) R.targets = R.target ? [R.target] : [];
  if (!R.targets.length && people.length) R.targets = [people[0].email];
  $('#titlebar').innerHTML = `<div><p>People you pick, a group, or the whole team · ready as a PDF</p><h1>Reports</h1></div>`;
  const scopes = [['person', 'Pick people', 'One, two, three… your choice'], ['team', 'Whole team', 'Everyone in the PMO'], ['managers', 'Managers only', 'Project managers'], ['coordinators', 'Coordinators only', 'All coordinators']];
  $('#view').innerHTML = `<div class="grid g2" style="align-items:start">
    <section class="card float stack" style="gap:18px">
      <span class="label">1 · Who is this report for?</span>
      <div class="grid g2" style="gap:8px">${scopes.map(([k, l, s]) => `<button type="button" class="card" data-scope="${k}" style="text-align:left;padding:12px;border:2px solid ${R.scope === k ? 'var(--ink)' : 'var(--line)'};border-radius:14px"><div style="font-weight:700">${l}</div><div class="muted" style="font-size:12px">${s}</div></button>`).join('')}</div>
      ${R.scope === 'person' ? `<div class="between"><span class="muted" style="font-size:12px">${R.targets.length} selected · tap to add or remove</span>${R.targets.length > 1 ? '<button class="btn link" type="button" id="rClear" style="font-size:12px">Clear</button>' : ''}</div><div class="stack" style="gap:6px;max-height:300px;overflow:auto">${people.map((p) => { const on = R.targets.includes(p.email); return `<button type="button" class="row card" data-person="${esc(p.email)}" aria-pressed="${on}" style="padding:6px 10px;border-radius:12px;border:2px solid ${on ? 'var(--ink)' : 'var(--line)'};text-align:left">${avatar(p, 'sm')}<span style="flex:1;font-weight:600">${esc(p.name)}</span><span class="muted" style="font-size:12px">${esc(roleTitle(p).replace(' + coordinator', ''))}</span><span style="width:20px;height:20px;border-radius:6px;display:grid;place-items:center;font-size:13px;${on ? 'background:var(--ink);color:#C9F26A' : 'border:1.5px solid var(--line)'}">${on ? '✓' : ''}</span></button>`; }).join('')}</div>` : ''}
      <span class="label">2 · Period</span>
      <div class="seg">${[[2, 'Last 2 weeks'], [4, 'Last 4 weeks']].map(([k, l]) => `<button type="button" class="${R.weeks === k ? 'on' : ''}" data-weeks="${k}" style="flex:1">${l}</button>`).join('')}</div>
      <span class="label">3 · Note <span class="muted" style="font-weight:400;text-transform:none;letter-spacing:0">· optional — added at the bottom of the PDF</span></span>
      <textarea class="field rnote" id="rNote" dir="auto" placeholder="Anything you want management to read… (leave empty to skip)">${esc(R.note || '')}</textarea>
      <span class="label">4 · Send</span>
      <button class="btn dark" type="button" id="rDownload" style="min-height:50px">Download PDF</button>
      <div class="row" style="align-items:flex-start"><input class="field" id="rTo" type="text" placeholder="Type a name or email…" value="${esc(R.to)}" aria-label="Send to"><button class="btn" type="button" id="rEmail">Email</button></div>
      <p class="muted" style="margin:0;font-size:12px">Suggestions come from your Gmail contacts as you type. The email goes from your own Gmail: a short written summary, with the PDF attached.</p>
    </section>
    <div class="stack" style="gap:18px">
    ${has('head') ? `<section class="card float stack" style="gap:10px"><div class="between"><span class="label">Weekly summary · to the head of PMO</span><span class="pill">Every Wednesday · 8 PM</span></div>
      <p style="margin:0;line-height:1.55;color:var(--ink-2)">One clear PDF: the whole team on one table, then each person — load (hours of hours available), projects and tasks, % done and a short summary. Every person also gets an email with their own week. It goes automatically; send it now if you need it earlier or want to try it.</p>
      <div class="row" style="gap:8px"><button class="btn dark" type="button" id="wsNow">Send now to ${esc(((S.data.users || []).filter((u) => (u.roles || []).includes('head')).map((u) => cleanName(u.name).split(' ')[0]).join(' & ')) || 'Head of PMO')}</button></div></section>` : ''}
    <section class="card float stack previewcard"><div class="between"><span class="label">Live preview</span><span class="row" style="gap:8px"><button class="btn small" type="button" id="rPreview">Refresh</button></span></div>
      ${R.preview ? `<div class="pvframe"><div class="pvwrap"><iframe title="Report preview" scrolling="no" srcdoc="${esc(R.preview)}"></iframe></div></div>`
        : `<div class="pvframe empty"><div class="pvghost"><i></i><i></i><i></i><i></i><i></i></div><p>${R.scope === 'person' && !R.targets.length ? 'Pick at least one person to see the report.' : 'Preparing the preview…'}</p></div>`}
      <p class="muted" style="margin:0;font-size:12px">No rankings and no hashtags in reports — people are listed by role and name, with plain words like “Has room” or “Full”.</p></section>
    </div>
  </div>`;
  const v = $('#view');
  const again = () => { R.preview = null; render(); };
  v.querySelectorAll('[data-scope]').forEach((b) => (b.onclick = () => { R.scope = b.dataset.scope; again(); }));
  v.querySelectorAll('[data-person]').forEach((b) => (b.onclick = () => { const e = b.dataset.person; const box = v.querySelector('.stack[style*="max-height:300px"]'); R.scroll = box ? box.scrollTop : 0; R.targets = R.targets.includes(e) ? R.targets.filter((x) => x !== e) : R.targets.concat([e]); again(); }));
  { const box = v.querySelector('.stack[style*="max-height:300px"]'); if (box && R.scroll) box.scrollTop = R.scroll; }
  const rc = $('#rClear'); if (rc) rc.onclick = () => { R.targets = []; again(); };
  // the preview fills itself in (no empty space, no extra click)
  fitPreview(v.querySelector('.previewcard .pvframe'));
  if (!R.preview && !(R.scope === 'person' && !R.targets.length)) { clearTimeout(S.pvT); S.pvT = setTimeout(() => { if (S.view === 'reports' && !R.preview) makeReport('preview', true); }, 450); }
  $('#rNote').oninput = (e) => { R.note = e.target.value; };
  const ws = async (test) => {
    const b = $('#wsNow'); b.disabled = true; b.textContent = 'Sending…';
    try { const r = await call('sendWeeklySummary', { test }); toast('Weekly summary sent to ' + r.sentTo.map((x) => userBy(x).name).join(', ') + (r.personal ? ' · ' + r.personal + ' personal ' + (r.personal === 1 ? 'copy' : 'copies') : '')); }
    catch (e) { /* toast shown */ } finally { render(); }
  };
  const wn = $('#wsNow'); if (wn) wn.onclick = () => ws(false);
  v.querySelectorAll('[data-weeks]').forEach((b) => (b.onclick = () => { R.weeks = Number(b.dataset.weeks); again(); }));
  emailSuggest($('#rTo'), (val) => { R.to = val; });
  $('#rDownload').onclick = () => makeReport('save');
  $('#rPreview').onclick = () => { R.preview = null; makeReport('preview'); };
  $('#rEmail').onclick = () => { const to = String(R.to || '').split(',').map((x) => x.trim()).filter(Boolean); if (!to.length) return toast('Add an email address'); if (to.some((x) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x))) return toast('Check the email address'); R.to = to.join(', '); makeReport('email'); };
}

function fitPreview(box) {
  if (!box) return;
  const wrap = box.querySelector('.pvwrap'); const frame = box.querySelector('iframe');
  if (!wrap || !frame) return;
  if (box.clientWidth < 100) { requestAnimationFrame(() => fitPreview(box)); return; }
  const w = Math.max(200, box.clientWidth - 2);
  const sc = Math.min(0.68, Math.max(0.25, w / 794));
  wrap.style.width = Math.round(794 * sc) + 'px';
  wrap.style.height = Math.round(1123 * sc) + 'px';
  frame.style.transform = 'scale(' + sc + ')';
}
if (!window._pvResize) { window._pvResize = true; window.addEventListener('resize', () => { if (S.view === 'reports') fitPreview(document.querySelector('.previewcard .pvframe')); }); }

async function makeReport(mode, quiet) {
  const R = S.report;
  if (R.scope === 'person' && !R.targets.length) return toast('Pick at least one person');
  const key = JSON.stringify([R.scope, R.targets, R.weeks]);
  if (mode === 'preview') R.previewing = true;
  else toast(mode === 'email' ? 'Writing the email…' : 'Preparing the report…');
  let data;
  try { data = await call('reportData', { scope: R.scope === 'person' && R.targets.length > 1 ? 'people' : R.scope, target: R.targets[0], targets: R.targets, weeks: R.weeks, noLog: mode === 'preview' }); }
  catch (e) { R.previewing = false; return; }
  if (mode === 'preview' && key !== JSON.stringify([R.scope, R.targets, R.weeks])) return; // the choice changed meanwhile
  const { html, title, fileName, stats } = reportHTML(data);
  if (mode === 'preview') {
    R.preview = html; R.previewing = false;
    // paint only the preview, so typing in the note or the email box is never interrupted
    const box = S.view === 'reports' && document.querySelector('.previewcard .pvframe');
    if (box) { box.classList.remove('empty'); box.innerHTML = `<div class="pvwrap"><iframe title="Report preview" scrolling="no" srcdoc="${esc(html)}"></iframe></div>`; fitPreview(box); }
    return;
  }
  if (mode === 'save') { const res = await window.pulse.reportPdf({ html, fileName, action: 'save' }); if (res && res.saved) toast('Saved: ' + res.saved); return; }
  const res = await window.pulse.reportPdf({ html, fileName, action: 'base64' });
  const to = R.to.split(',').map((x) => x.trim()).filter(Boolean);
  const body = reportLetter(stats, to, R.note, fileName);
  await sendMail({ to: to.join(','), subject: 'Workload report · ' + stats.title + ' · ' + stats.period, html: body, pdfBase64: res.base64, pdfName: fileName });
  toast(S.viewAs ? 'Demo view — a test copy came to your inbox' : 'Sent to ' + to.map(nameForEmail).join(', '));
}

// The email that carries the PDF: a short letter, the key figures, and each person's load — clear enough to read without opening the file.
function reportLetter(st, to, note, fileName) {
  const cell = 'padding:7px 10px;border:1px solid #E3E1DA;vertical-align:top';
  const kpi = (label, big, small) => `<td style="${cell};width:25%"><div style="font-size:11px;color:#6B7370;text-transform:uppercase;letter-spacing:.04em">${label}</div><div style="font-size:20px;font-weight:bold;color:#14201E;margin:2px 0">${big}</div><div style="font-size:12px;color:#4A524F">${small}</div></td>`;
  const delivered = st.done ? (st.done - st.longer) + ' of ' + st.done + ' tasks' : 'no tasks delivered';
  const kpis = `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:640px;margin:4px 0 6px;font-family:Calibri,'Segoe UI',Arial,sans-serif"><tr>
    ${kpi('Utilization', st.used + '%', esc(st.hours) + ' h worked of ' + esc(st.capAll) + ' h available')}
    ${kpi('Impact delivered', st.iu + ' IU', st.done + ' task' + (st.done === 1 ? '' : 's') + ' · ' + (st.done ? esc(st.onPlan) + '% on plan' : '—'))}
    ${kpi('Within planned hours', st.done ? st.onPlan + '%' : '—', delivered)}
    ${kpi('Outside planned tasks', st.unseen + '%', 'meetings + unplanned work')}</tr></table>`;
  const people = st.rows.length > 1 || !st.person ? `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:640px;font-family:Calibri,'Segoe UI',Arial,sans-serif;font-size:13.5px">
    <tr>${['Person', 'Hours worked / available', 'Impact', 'Utilization', 'Status'].map((h, i) => `<th style="text-align:${i ? 'right' : 'left'};padding:6px 10px;border-bottom:2px solid #14201E;font-size:11.5px;color:#4A524F;text-transform:uppercase;letter-spacing:.04em">${h}</th>`).join('')}</tr>
    ${st.rows.map((r) => `<tr><td style="padding:6px 10px;border-bottom:1px solid #E3E1DA"><b>${esc(r.name)}</b><br><span style="color:#6B7370;font-size:12px">${esc(r.role)}</span></td><td style="padding:6px 10px;border-bottom:1px solid #E3E1DA;text-align:right">${esc(r.hours)} / ${esc(r.cap)} h</td><td style="padding:6px 10px;border-bottom:1px solid #E3E1DA;text-align:right;font-weight:bold">${esc(r.iu)} IU</td><td style="padding:6px 10px;border-bottom:1px solid #E3E1DA;text-align:right;font-weight:bold">${r.pc}%</td><td style="padding:6px 10px;border-bottom:1px solid #E3E1DA;text-align:right;color:${r.word[1]};font-weight:bold">${r.word[0]}</td></tr>`).join('')}</table>` : '';
  const lead = st.person
    ? `Please find attached, as a PDF, the workload report for <b>${esc(st.person)}</b> covering <b>${esc(st.period)}</b> (${plural(st.weeks, 'week')}). ${esc(firstName(st.person))} worked <b>${esc(st.hours)} of ${esc(st.capAll)} available hours (${st.used}%)</b> — <span style="color:${st.usedWord[1]};font-weight:bold">${st.usedWord[0].toLowerCase()}</span>.`
    : `Please find attached, as a PDF, the workload report for <b>${esc(st.title)}</b> covering <b>${esc(st.period)}</b> (${plural(st.weeks, 'week')}). Together they worked <b>${esc(st.hours)} of ${esc(st.capAll)} available hours (${st.used}%)</b>, about ${esc(st.fte)} full working weeks.`;
  return letterHtml([
    esc(dear(to)),
    lead,
    'Key figures:' + kpis,
    people ? 'Load per person:' + people : '',
    (note || '').trim() ? `<span dir="auto" style="white-space:pre-wrap">${esc(note.trim())}</span>` : '',
    `<span style="color:#4A524F;font-size:13px">How the figures are calculated: utilization = hours worked ÷ hours available (8 h × working days, minus approved leave). Hours worked = agreed task sizes (easy 1 h, medium 3 h, hard 6 h, very large 10 h; actual hours when a task ran longer) + meetings from Google Calendar + logged unplanned work + business development time. Status: has room under 70%, well loaded 70–89%, full 90–100%, overloaded above 100%.</span>`,
    `The attached PDF (<i>${esc(fileName)}</i>) has the full picture on one page: where the hours went, load per person, the weekly trend and hours by project. I am happy to walk you through it.`
  ]);
}

function reportHTML(data) {
  const R = S.report; const st = S.data.settings; const cap = st.hoursPerDay * st.workDays;
  const weeks = data.weeks; const n = weeks.length; const people = data.people;
  const person = R.scope === 'person' && people.length === 1 ? people[0] : null;
  const title = person ? person.name : R.scope === 'person' ? people.map((p) => p.name.split(' ')[0]).join(people.length > 2 ? ', ' : ' & ') : { team: 'PMO department', managers: 'Project managers', coordinators: 'Coordinators' }[R.scope];
  const period = fmtDate(weeks[0]) + ' – ' + fmtDate(addDays(weeks[n - 1], 6));
  const span = (p) => p.weeks.slice(-n);
  const sum = (p, k) => r1(span(p).reduce((a, x) => a + (Number(x[k]) || 0), 0));
  const tot = (k) => r1(people.reduce((a, p) => a + sum(p, k), 0));
  const hours = tot('total'); const capAll = cap * n * Math.max(people.length, 1);
  const parts = [['Planned tasks', tot('tasks'), '#14201E'], ['Meetings (calendar)', tot('meetings'), '#5B8DB8'], ['Unplanned work', tot('extra'), '#D99A26'], ['Business development', tot('bd'), '#9DB86A'], ['Event days', tot('event'), '#E8603C']].filter((x) => x[1] > 0);
  const partSum = parts.reduce((a, x) => a + x[1], 0) || 1;
  const used = Math.round(hours / capAll * 100);
  const fte = r1(hours / cap);
  const done = data.tasks.filter((t) => t.status === 'done' || t.status === 'longer');
  const longer = done.filter((t) => t.status === 'longer');
  const onPlan = done.length ? Math.round((done.length - longer.length) / done.length * 100) : 0;
  // management reports show volume and load only — nothing about unfinished tasks
  const mixO = {}; done.forEach((t) => { const k = t.size || 'medium'; mixO[k] = mixO[k] || [k, 0, 0]; mixO[k][1]++; mixO[k][2] += Number(t.actualHours || t.hours) || 0; });
  const mix = ['grandDay', 'veryLarge', 'hard', 'medium', 'easy'].filter((k) => mixO[k]).map((k) => mixO[k]).concat(Object.keys(mixO).filter((k) => !sizeName[k]).map((k) => mixO[k]));
  const mixMax = mix.reduce((a, x) => Math.max(a, x[2]), 0) || 1;
  const rs = {}; longer.forEach((t) => { rs[t.reason || 'Other'] = (rs[t.reason || 'Other'] || 0) + 1; });
  const rsTop = Object.keys(rs).sort((a, b) => rs[b] - rs[a]);
  const pname = (id) => { const p = data.projects.find((x) => String(x.id) === String(id)); if (!p) return 'Other'; const par = p.parent && data.projects.find((x) => String(x.id) === String(p.parent)); return par ? par.name + ' · ' + p.name : p.name; };
  const projH = {}; const projIU = {};
  done.forEach((t) => { const k = pname(t.projectId); projH[k] = (projH[k] || 0) + (Number(t.actualHours || t.hours) || 0); projIU[k] = (projIU[k] || 0) + impactUnits(t); });
  const projList = Object.keys(projH).sort((a, b) => projH[b] - projH[a]).slice(0, 7); const projMax = projList.length ? projH[projList[0]] : 1;
  const doneIU = r1(done.reduce((a, t) => a + impactUnits(t), 0));
  const iuOf = (p) => r1(done.filter((t) => String(t.assignee).toLowerCase() === String(p.email).toLowerCase()).reduce((a, t) => a + impactUnits(t), 0));
  const personTasksHtml = (p) => {
    const em = String(p.email).toLowerCase();
    const list = data.tasks.filter((t) => String(t.assignee).toLowerCase() === em);
    if (!list.length) return '<div style="color:#6E7874;font-size:11px">No tasks recorded in this period.</div>';
    const orderS = { open: 0, notdone: 1, longer: 2, done: 3 };
    const sortedT = list.slice().sort((a, b) => (orderS[a.status] ?? 4) - (orderS[b.status] ?? 4) || (Number(b.hours) || 0) - (Number(a.hours) || 0));
    const stIcon = (t) => t.status === 'done' || t.status === 'longer' ? '<span style="color:#21684F;font-weight:700">✓</span>' : t.status === 'notdone' ? '<span style="color:#A63A26;font-weight:700">!</span>' : '<span style="color:#6E7874">○</span>';
    return `<table><tr><th>Task</th><th>Project</th><th>Difficulty &amp; Sensitivity</th><th class="n">Impact</th><th class="n">Hours</th></tr>${sortedT.slice(0, 18).map((t) => {
      const s = sensOf(t); const iu = impactUnits(t);
      return `<tr><td>${stIcon(t)} ${esc(t.title)}</td><td>${esc(pname(t.projectId))}</td><td><span style="font-weight:600">${esc(sizeName[t.size] || t.size || 'Medium')}</span> · <span style="font-size:9.5px;font-weight:600;padding:1px 6px;border-radius:999px;color:${s.c};background:${s.bg}">${esc(s.label)}</span></td><td class="n"><b>${r1(iu)} IU</b></td><td class="n" style="color:${Number(t.actualHours) > Number(t.hours) ? '#A63A26' : '#14201E'}">${r1(t.actualHours || t.hours)} h</td></tr>`;
    }).join('')}${sortedT.length > 18 ? `<tr><td colspan="5" style="color:#6E7874">+${sortedT.length - 18} more tasks</td></tr>` : ''}</table>`;
  };
  const hidden = Math.round(((tot('meetings') + tot('extra')) / (hours || 1)) * 100);
  const word = (pc) => (pc > 100 ? ['Overloaded', '#A63A26', '#FBE6E0'] : pc >= 90 ? ['Full', '#87570A', '#FAF0DA'] : pc >= 70 ? ['Well loaded', '#21684F', '#E3F2EA'] : ['Has room', '#3F4B48', '#EFEEE8']);
  const pcOf = (p) => Math.round(sum(p, 'total') / (cap * n) * 100);
  const weekLoad = weeks.map((w, i) => { const t = people.reduce((a, p) => a + ((span(p)[i] || {}).total || 0), 0); return Math.round(t / (cap * Math.max(people.length, 1)) * 100); });
  // gentle, neutral observations — never a ranking
  const notes = [];
  if (hidden >= 25) notes.push(`<b>${hidden}%</b> of the time went to meetings and outside tasks — work that never appears as a task.`);
  const twoOver = people.filter((p) => { const w = span(p); return w.length >= 2 && w[w.length - 1].pct > 100 && w[w.length - 2].pct > 100; });
  if (twoOver.length) notes.push(person ? 'Above capacity two weeks running — a good moment to rebalance.' : `<b>${twoOver.length}</b> ${twoOver.length === 1 ? 'person has' : 'people have'} been above capacity two weeks running — a good moment to rebalance.`);
  if (rsTop.length && longer.length >= 2) notes.push(`Most delays came from <b>${esc(rsTop[0].toLowerCase())}</b> (${Math.round(rs[rsTop[0]] / longer.length * 100)}% of tasks that ran long).`);
  const room = people.filter((p) => pcOf(p) < 70).length;
  if (!person && room) notes.push(`<b>${room}</b> ${room === 1 ? 'person has' : 'people have'} room to take on more.`);
  if (!notes.length) notes.push('A balanced period — nothing stands out.');
  const roleOf = (p) => roleTitle(p);
  // Executive summary: three or four plain statements a manager can act on
  const overP = people.filter((p) => pcOf(p) > 100); const roomP = people.filter((p) => pcOf(p) < 70);
  const band = (u) => (u > 100 ? 'above full capacity' : u >= 90 ? 'at the top of the healthy range (70–90%)' : u >= 70 ? 'within the healthy range (70–90%)' : 'below the healthy range (70–90%)');
  const keys = [];
  keys.push(`<b>Utilization ${used}%</b> — ${hours} of ${capAll} available hours were worked, ${band(used)}.`);
  if (!person) keys.push(overP.length || roomP.length ? `${overP.length ? `<b>${overP.length} of ${people.length} overloaded</b> (above 100%): ${overP.map((p) => esc(p.name) + ' ' + pcOf(p) + '%').join(', ')}. ` : 'Nobody is above 100%. '}${roomP.length ? `<b>${roomP.length} with spare capacity</b> (under 70%): ${roomP.map((p) => esc(p.name) + ' ' + pcOf(p) + '%').join(', ')}.` : ''}` : `Load is evenly spread: everyone is between 70% and 100%.`);
  else keys.push(`Week by week: ${span(person).map((w) => esc(fmtShort(w.week)) + ' <b>' + w.pct + '%</b>').join(' · ')}.`);
  keys.push(done.length ? `<b>${done.length} task${done.length === 1 ? '' : 's'} delivered</b>, ${onPlan}% within planned hours${longer.length && rsTop.length ? `; main cause of overruns: ${esc(rsTop[0].toLowerCase())}` : ''}.` : 'No tasks were delivered in this period; the hours went to meetings and other work.');
  keys.push(`<b>${hidden}% of hours</b> went to meetings and unplanned work, outside the planned tasks.`);
  const actions = [];
  if (!person && overP.length && roomP.length) { const extra = r1(overP.reduce((a, p) => a + Math.max(sum(p, 'total') - cap * n, 0), 0)); actions.push(`Rebalance about <b>${extra} h</b> from ${overP.map((p) => esc(p.name.split(' ')[0])).join(', ')} to ${roomP.map((p) => esc(p.name.split(' ')[0])).join(', ')}.`); }
  if (person && pcOf(person) > 100) actions.push('Reduce or re-assign part of the planned work for the coming week.');
  if (hidden >= 30) actions.push('Review recurring meetings: they take a large share of available hours.');
  if (longer.length >= 2 && rsTop.length) actions.push(`Address the main cause of overruns (${esc(rsTop[0].toLowerCase())}) at planning time.`);
  const forNames = String(R.to || '').split(',').map((x) => x.trim()).filter((x) => /@/.test(x)).map(nameForEmail);
  const me = S.realMe && !S.viewAs ? S.realMe : S.data.me;
  const sorted = people.slice().sort((a, b) => (a.roles.includes('pm') === b.roles.includes('pm') ? a.name.localeCompare(b.name) : a.roles.includes('pm') ? -1 : 1));
  const ecg = ecgPath(40, 26, 3, 266);
  const pw = person ? word(pcOf(person)) : word(used);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:"Segoe UI",Arial,sans-serif;color:#14201E;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-size:12px}
    .num{font-family:Bahnschrift,"Segoe UI",sans-serif}
    .page{width:210mm;min-height:297mm;display:flex;flex-direction:column}
    .top{background:#0E1817;color:#EEF1E9;padding:26px 40px 30px;position:relative;overflow:hidden}
    .top:before{content:"";position:absolute;right:-120px;top:-140px;width:420px;height:320px;background:radial-gradient(closest-side,rgba(201,242,106,.18),transparent)}
    .top svg.e{position:absolute;left:0;bottom:4px;width:100%;height:44px;opacity:.35}
    .brand{display:flex;align-items:center;gap:9px;font:600 13px Bahnschrift,sans-serif;letter-spacing:.16em}
    .meta{font:11px Bahnschrift,sans-serif;letter-spacing:.12em;color:#93A19C}
    h1{margin:20px 0 2px;font:600 30px Bahnschrift,sans-serif}.sub{color:#93A19C;font-size:12.5px}
    .in{padding:20px 40px 10px;display:flex;flex-direction:column;gap:16px;flex:1}
    .lead{font:400 21px Bahnschrift,sans-serif;line-height:1.3}.lead b{font-weight:600}.lead small{display:block;font:12.5px "Segoe UI",sans-serif;color:#6E7874;margin-top:4px}
    .tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
    .tile{border:1px solid #E5E3DB;border-radius:12px;padding:10px 12px}.tile span{display:block;font-size:10.5px;color:#6E7874;text-transform:uppercase;letter-spacing:.06em}
    .tile b{display:block;font:600 22px Bahnschrift,sans-serif;margin:3px 0 1px}.tile i{font-style:normal;font-size:11px;color:#3F4B48}
    .h{font:600 12px Bahnschrift,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#3F4B48;margin:0 0 8px;display:flex;justify-content:space-between}
    .stack{display:flex;height:16px;border-radius:8px;overflow:hidden;background:#EEECE4}
    .legend{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:8px}.legend div{display:flex;gap:6px;align-items:flex-start}.legend s{width:9px;height:9px;border-radius:2px;margin-top:3px;flex:none;text-decoration:none}
    .legend b{display:block;white-space:nowrap;font:600 14px Bahnschrift,sans-serif}.legend span{color:#6E7874;font-size:10.5px}
    .two{display:grid;grid-template-columns:1fr 1fr;gap:22px}
    .row{display:grid;grid-template-columns:150px 1fr 74px 58px 40px 84px;gap:10px;align-items:center;padding:5px 0;border-bottom:1px solid #EFEDE6}
    .row.rh{border-bottom:1px solid #14201E;font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;color:#6E7874;padding:2px 0}.row.rh>span:nth-child(2){position:relative}.row.rh>span:nth-child(2) b{position:absolute;top:0;transform:translateX(-50%);font-weight:600;color:#14201E}.row.rh>span:nth-child(2) b:last-child{transform:translateX(-100%);color:#6E7874;font-weight:400}
    .row .hh{font-size:11px;color:#3F4B48;white-space:nowrap}.row b.n{font:600 13px Bahnschrift,sans-serif}
    .scale{font-size:10px;color:#6E7874;margin-top:6px}.hs{letter-spacing:0;text-transform:none;font:400 10.5px "Segoe UI",sans-serif;color:#6E7874}
    .wd{font:600 10px "Segoe UI",sans-serif;font-style:normal;border-radius:999px;padding:2px 7px;vertical-align:middle}
    .bars{position:relative}.bars small{font:400 9px "Segoe UI",sans-serif;color:#6E7874}.ref{position:absolute;left:0;right:0;bottom:${100 / 1.2}%;border-top:1.5px dashed #14201E;text-decoration:none;z-index:1}.ref em{position:absolute;right:0;top:-14px;font:600 9px "Segoe UI",sans-serif;font-style:normal;color:#14201E;background:#fff;padding:0 3px}
    .howto{background:#F4F2EB;border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:4px;font-size:10.5px;line-height:1.5;color:#3F4B48}.howto .h{margin:0 0 2px}
    .row .nm b{display:block;font-weight:600;font-size:12px}.row .nm span{font-size:10px;color:#6E7874}
    .track{position:relative;height:8px;border-radius:4px;background:#EEECE4}.track i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:#14201E}.track u{position:absolute;top:-3px;bottom:-3px;width:2px;background:#14201E;text-decoration:none}
    .w{font-size:10px;font-weight:600;border-radius:999px;padding:2px 8px;text-align:center}
    .bars{display:flex;gap:10px;align-items:flex-end;height:112px;border-bottom:1px solid #D5D3CA}.bars div{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px;height:100%;font:600 10.5px Bahnschrift,sans-serif}.bars i{display:block;width:100%;border-radius:5px 5px 0 0;flex:none}
    .pbar{display:grid;grid-template-columns:1fr 46px;gap:8px;align-items:center;margin:5px 0}.pbar div{display:flex;flex-direction:column;gap:3px}.pbar em{font-style:normal;font-size:11px}.pbar s{display:block;height:6px;border-radius:3px;background:#14201E;text-decoration:none}
    .notes{background:#F4F2EB;border-radius:12px;padding:12px 16px;display:flex;flex-direction:column;gap:6px;font-size:12px;line-height:1.45}.notes>div:not(.h):before{content:"→ ";color:#7FA02F;font-weight:700}
    table{width:100%;border-collapse:collapse;font-size:11.5px}th{text-align:left;font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;color:#6E7874;border-bottom:1px solid #14201E;padding:4px 0}td{padding:5px 0;border-bottom:1px solid #EFEDE6}.n{text-align:right;font-family:Bahnschrift,sans-serif}
    .hm{position:relative;margin-top:12px;border-collapse:collapse;width:100%}.hm td{padding:0 18px 0 0;font-size:11.5px;color:#EEF1E9;vertical-align:top}.hm td span{display:block;font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:#93A19C;margin-bottom:2px}
    .exec ol{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:12.5px;line-height:1.5}.exec li::marker{font-weight:700;color:#3F4B48}
    .track b.hb{position:absolute;top:0;bottom:0;left:${70 / 1.3}%;width:${20 / 1.3}%;background:rgba(58,155,120,.16);border-radius:2px}
    .notes>div.act:before{content:"Action → ";color:#21684F;font-weight:700}
    .foot{padding:12px 40px;border-top:1px solid #E5E3DB;display:flex;justify-content:space-between;font-size:10.5px;color:#6E7874}
    section{break-inside:avoid}
  </style></head><body><div class="page">
    <div class="top">
      <div style="display:flex;justify-content:space-between;align-items:center;position:relative"><div class="brand"><svg width="22" height="22" viewBox="0 0 32 32"><rect x="10" y="2.5" width="12" height="27" rx="6" fill="none" stroke="#EEF1E9" stroke-width="1.6"/><path d="M10.8 19 H21.2 V23.5 a5.2 5.2 0 0 1 -10.4 0 Z" fill="#C9F26A"/><path d="M1 18 H10 L12.5 18 L14.5 7 L17.5 27 L19.5 15 L21.5 18 H31" fill="none" stroke="#EEF1E9" stroke-width="1.8"/></svg>GIE PULSE</div><div class="meta">WORKLOAD &amp; CAPACITY REPORT · INTERNAL</div></div>
      <h1 style="position:relative">${esc(title)}</h1>
      <table class="hm"><tr><td><span>Scope</span>${person ? esc(roleOf(person)) : people.length + ' people'}</td><td><span>Period</span>${esc(period)} · ${n} weeks</td><td><span>${forNames.length ? 'Prepared for' : 'Issued'}</span>${forNames.length ? esc(forNames.join(', ')) : esc(fmtDate(new Date().toISOString()))}</td></tr></table></div>
    <div class="in">
      <section class="exec"><div class="h"><span>1 · Executive summary</span></div><ol>${keys.map((k) => `<li>${k}</li>`).join('')}</ol></section>
      <section class="tiles">
        <div class="tile"><span>Utilization</span><b>${used}% <em class="wd" style="color:${pw[1]};background:${pw[2]}">${pw[0]}</em></b><i>${hours} h worked ÷ ${capAll} h available</i></div>
        <div class="tile"><span>Within planned hours</span><b>${done.length ? onPlan + '%' : '—'}</b><i>${done.length - longer.length} of ${done.length} delivered tasks</i></div>
        <div class="tile"><span>Tasks &amp; impact</span><b>${doneIU} IU</b><i>${done.length} delivered · ${r1(done.reduce((a, t) => a + (Number(t.actualHours || t.hours) || 0), 0))} h</i></div>
        <div class="tile"><span>Outside planned tasks</span><b>${hidden}%</b><i>of hours: meetings + unplanned work</i></div>
      </section>
      <section><div class="h"><span>2 · Where the hours went</span><span class="num" style="letter-spacing:0">${hours} h worked in total</span></div>
        <div class="stack">${parts.map((x) => `<i style="width:${x[1] / partSum * 100}%;background:${x[2]}"></i>`).join('')}</div>
        <div class="legend">${parts.map((x) => `<div><s style="background:${x[2]}"></s><div><b>${r1(x[1])} h</b><span>${x[0]} · ${Math.round(x[1] / partSum * 100)}%</span></div></div>`).join('')}</div></section>
      ${person ? `
      <div class="two"><section><div class="h"><span>3 · Load week by week</span><span class="hs">% of available hours</span></div><div class="bars"><u class="ref"><em>100% · full week</em></u>${span(person).map((w) => `<div>${w.pct}%<small>${r1(w.total)} h</small><i style="height:${Math.min(w.pct / 120 * 100, 100)}%;background:${w.pct > 100 ? '#D9573F' : w.pct >= 90 ? '#D99A26' : '#14201E'}"></i></div>`).join('')}</div>
          <div style="display:flex;gap:10px;font-size:10px;color:#6E7874;margin-top:4px">${span(person).map((w) => `<span style="flex:1;text-align:center">${esc(fmtShort(w.week))}</span>`).join('')}</div></section>
        <section><div class="h"><span>Hours by project</span><span class="hs">finished tasks</span></div>${projList.length ? projList.map((k) => `<div class="pbar"><div><em>${esc(k)}</em><s style="width:${projH[k] / projMax * 100}%"></s></div><b class="n">${r1(projH[k])} h · ${r1(projIU[k])} IU</b></div>`).join('') : '<div style="color:#6E7874">No finished tasks in this period.</div>'}</section></div>` : `
      <section><div class="h"><span>3 · Load per person</span><span class="hs">hours worked ÷ hours available · black line = a full week (${cap * n} h)</span></div>
        <div class="row rh"><span>Person</span><span>0%<b style="left:${100 / 1.3}%">100%</b><b style="left:100%">130%</b></span><span class="n">Hours</span><span class="n">Impact</span><span class="n">Load</span><span>Status</span></div>
        ${sorted.map((p) => { const pc = pcOf(p); const wd = word(pc); const capP = r1(span(p).reduce((a, x) => a + (Number(x.capacity) || cap), 0)); return `<div class="row"><div class="nm"><b>${esc(p.name)}</b><span>${esc(roleOf(p))}</span></div><div class="track"><b class="hb"></b><i style="width:${Math.min(pc / 130 * 100, 100)}%;background:${pc > 100 ? '#D9573F' : pc >= 90 ? '#D99A26' : pc >= 70 ? '#3A9B78' : '#4F86A6'}"></i><u style="left:${100 / 1.3}%"></u></div><span class="n hh">${sum(p, 'total')} / ${capP} h</span><b class="n">${iuOf(p)} IU</b><b class="n">${pc}%</b><span class="w" style="color:${wd[1]};background:${wd[2]}">${wd[0]}</span></div>`; }).join('')}
        <div class="scale">Shaded band = healthy range 70–90%. Status: <b>Has room</b> under 70% · <b>Well loaded</b> 70–89% · <b>Full</b> 90–100% · <b>Overloaded</b> above 100% of available hours.</div></section>
      <div class="two"><section><div class="h"><span>4 · Team utilization by week</span><span class="hs">% of available hours</span></div><div class="bars"><u class="ref"><em>100% · full week</em></u>${weekLoad.map((pc) => `<div>${pc}%<i style="height:${Math.min(pc / 120 * 100, 100)}%;background:${pc > 100 ? '#D9573F' : pc >= 90 ? '#D99A26' : '#14201E'}"></i></div>`).join('')}</div>
          <div style="display:flex;gap:10px;font-size:10px;color:#6E7874;margin-top:4px">${weeks.map((w) => `<span style="flex:1;text-align:center">${esc(fmtShort(w))}</span>`).join('')}</div></section>
        <section><div class="h"><span>Hours by project</span><span class="hs">finished tasks</span></div>${projList.length ? projList.map((k) => `<div class="pbar"><div><em>${esc(k)}</em><s style="width:${projH[k] / projMax * 100}%"></s></div><b class="n">${r1(projH[k])} h · ${r1(projIU[k])} IU</b></div>`).join('') : '<div style="color:#6E7874">No finished tasks in this period.</div>'}</section></div>`}
      ${person && data.tasks.length <= 4 ? `<section><div class="h"><span>4 · Projects &amp; tasks</span><span style="letter-spacing:0;text-transform:none;font-family:'Segoe UI'">✓ done · ○ open · ! waiting · sensitivity &amp; Impact Units</span></div>${personTasksHtml(person)}</section>` : ''}
      <div class="two"><section><div class="h"><span>Why some tasks took longer</span><span class="hs">share of overruns</span></div>${rsTop.length ? rsTop.slice(0, 4).map((k) => `<div class="pbar"><div><em>${esc(k)}</em><s style="width:${rs[k] / rs[rsTop[0]] * 100}%;background:#D99A26"></s></div><b class="n">${Math.round(rs[k] / longer.length * 100)}%</b></div>`).join('') : '<div style="color:#6E7874">Everything finished on plan.</div>'}</section>
        <section class="howto"><div class="h"><span>How to read this report</span></div>
          <div><b>Utilization</b> = hours worked ÷ hours available. Available = 8 h × working days (Sun–Thu), minus approved leave.</div>
          <div><b>Hours worked</b> = agreed task sizes (easy 1 h · medium 3 h · hard 6 h · very large 10 h; actual hours if a task ran longer) + meetings from Google Calendar + logged unplanned work + business development time + event days.</div>
          <div><b>Impact Units (IU)</b> = task difficulty (Easy 1 · Medium 3 · Hard 6 · Very large 10 · Grand day 16) × sensitivity (Critical 1.5× · High impact 1.25× · Operational 1.0× · Low 0.5×). We use Impact Units to reflect real value and criticality — so high-stakes tasks carry more weight than routine work, rather than counting hours alone.</div>
          <div><b>Within planned hours</b> = delivered tasks that did not exceed their planned size.</div>
          <div>No timers are used; people are listed by role and name, never ranked.</div></section></div>
      <section class="notes"><div class="h" style="margin:0 0 2px"><span>Observations &amp; recommended actions</span></div>${notes.slice(0, 3).map((x) => `<div>${x}</div>`).join('')}${actions.map((x) => `<div class="act">${x}</div>`).join('')}</section>
      ${(R.note || '').trim() ? `<section style="border-left:3px solid #C9F26A;padding:6px 0 6px 14px"><div class="h" style="margin:0 0 4px"><span>Note</span></div><div dir="auto" style="font-size:12.5px;line-height:1.55;white-space:pre-wrap">${esc(R.note.trim())}</div></section>` : ''}
      ${person && data.tasks.length > 4 ? `<section style="page-break-before:always;padding-top:26px"><div class="h"><span>4 · Projects &amp; tasks</span><span style="letter-spacing:0;text-transform:none;font-family:'Segoe UI'">✓ done · ○ open · ! waiting · sensitivity &amp; Impact Units</span></div>${personTasksHtml(person)}</section>` : ''}
      ${!person ? `<section style="page-break-before:always;padding-top:26px"><div class="h"><span>5 · Projects &amp; tasks by person</span><span class="hs">✓ done · ○ open · ! waiting · sensitivity &amp; Impact Units</span></div>
        ${sorted.map((p) => `<div style="margin-top:10px;break-inside:avoid"><div style="font-weight:700;font-size:12px;margin-bottom:4px">${esc(p.name)} <span style="font-weight:400;color:#6E7874">· ${esc(roleOf(p))} · ${iuOf(p)} IU delivered</span></div>${personTasksHtml(p)}</div>`).join('')}</section>` : ''}
    </div>
    <div class="foot"><span>Source: GIE Pulse — agreed task sizes, Google Calendar, logged work · Internal use · Generated ${esc(fmtDate(new Date().toISOString()))}</span><span class="num" style="letter-spacing:.14em">GIE PULSE</span></div>
  </div></body></html>`;
  const fileName = 'GIE-Pulse_Workload-Report_' + title.replace(/[^A-Za-z0-9\u0600-\u06FF]+/g, '-').replace(/^-|-$/g, '') + '_' + weeks[0] + '_to_' + addDays(weeks[n - 1], 6) + '.pdf';
  const rows = sorted.map((p) => { const pc = pcOf(p); return { name: p.name, role: roleOf(p), hours: sum(p, 'total'), cap: r1(span(p).reduce((a, x) => a + (Number(x.capacity) || cap), 0)), iu: iuOf(p), pc, word: word(pc) }; });
  return { html, title: title + ' · ' + period, fileName, stats: { title, period, person: person ? person.name : '', hours, capAll, fte, used, usedWord: pw, iu: doneIU, done: done.length, longer: longer.length, onPlan, unseen: hidden, weeks: n, rows } };
}

/* ---------- dates ---------- */
function fmtDate(s) { if (!s) return ''; const d = new Date(String(s).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? String(s) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
function fmtShort(s) { return fmtDate(s); }
function addDays(s, n) { const d = new Date(String(s).slice(0, 10) + 'T00:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }
function timeAgo(t) { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m + ' min ago'; }

boot();
