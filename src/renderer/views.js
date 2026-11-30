/* GIE Pulse — renderer part 2: team, project and department views */
'use strict';

/* ---------- people from dashboard ---------- */
function peopleCards(list, opts = {}) {
  const wk = S.dashPeriod === 'week';
  const cap = S.data.settings.hoursPerDay * S.data.settings.workDays;
  return list.map((p) => {
    const w = p.weeks; const now = w[w.length - 1];
    const hrs = wk ? now.total : r1(w.reduce((a, x) => a + x.total, 0));
    const capN = wk ? cap : cap * w.length;
    const pct = Math.round(hrs / capN * 100); const t = tone(pct);
    const two = w.length >= 2 && w[w.length - 1].pct > 100 && w[w.length - 2].pct > 100;
    const tag = hashtag(pct, two, p.hashtagsOff, wk && w.length >= 2 ? w[w.length - 2].pct : 0);
    const isPM = p.roles.includes('pm');
    const bdShare = isPM && hrs ? Math.min((wk ? now.bd : w.reduce((a, x) => a + x.bd, 0)) / hrs, 1) : 0;
    const open = S.open === p.email;
    const role = p.roles.includes('pm') ? (p.roles.includes('coordinator') ? 'Project manager + coordinator' : 'Project manager') : 'Coordinator';
    const projects = p.byProject.filter((x) => x.hours > 0).map((x) => x.name);
    return `<div class="card lift ${t} stack" style="gap:12px;border:2px solid ${open ? 'var(--ink)' : 'var(--line)'}">
      <div class="row" style="gap:12px">${avatar(p, '')}<div style="flex:1;min-width:0"><div style="font-weight:700">${esc(p.name)}</div><div class="muted" style="font-size:12px">${esc(role)}${projects.length ? ' · ' + esc([...new Set(projects)].join(' · ')) : ''}</div></div><span class="pill tone-bg tone-t">${pct}%</span></div>
      ${tag ? `<span class="tag tone-bg tone-t">${esc(tag)}</span>` : ''}
      <div class="row" style="align-items:baseline"><span class="mono" style="font-size:30px;font-weight:700">${r1(hrs)} h</span><span style="font-size:14px;color:var(--ink-2)">of ${capN} h ${wk ? 'this week' : 'in ' + w.length + ' weeks'}</span></div>
      <div class="bar"><div style="display:flex;width:${Math.min(pct / 125 * 100, 100)}%"><span class="tone-c" style="flex:${1 - bdShare}"></span><span style="flex:${bdShare};background:var(--ink)"></span></div><span class="cap" style="left:80%"></span></div>
      ${isPM ? `<div class="row" style="gap:12px;font-size:11px;color:var(--ink-2)"><span class="row" style="gap:5px"><span class="tone-c" style="width:10px;height:6px;border-radius:2px"></span>Projects &amp; meetings</span><span class="row" style="gap:5px"><span style="width:10px;height:6px;border-radius:2px;background:var(--ink)"></span>Business development</span></div>` : ''}
      <div class="weeks">${w.map((x) => `<div><div class="col"><span class="${tone(x.pct)} tone-c" style="height:${Math.min(x.pct / 115 * 100, 100)}%"></span></div>${esc(fmtShort(x.week))}<b>${r1(x.total)} h</b></div>`).join('')}</div>
      ${open ? `<div class="stack" style="background:#F7F6F2;border-radius:14px;padding:10px 12px;gap:6px;font-size:13px">
        ${p.byProject.map((x) => `<div class="between"><span style="color:var(--ink-2)">${esc(x.name)}</span><b class="mono">${r1(x.hours)} h</b></div>`).join('')}
        <div class="between"><span style="color:var(--ink-2)">Meetings</span><b class="mono">${r1(now.meetings)} h</b></div>
        <div class="between"><span style="color:var(--ink-2)">Outside tasks</span><b class="mono">${r1(now.extra)} h</b></div>
        ${now.bd ? `<div class="between"><span style="color:var(--ink-2)">Business development</span><b class="mono">${r1(now.bd)} h</b></div>` : ''}</div>` : ''}
      <div class="row"><button class="btn small" type="button" style="flex:1" data-open="${esc(p.email)}">${open ? 'Hide details' : 'Details'}</button>
        ${opts.report !== false ? `<button class="btn small dark" type="button" style="flex:1" data-report="${esc(p.email)}">PDF report</button>` : ''}</div>
    </div>`;
  }).join('');
}
function wirePeople(root) {
  root.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { S.open = S.open === b.dataset.open ? null : b.dataset.open; render(); }));
  root.querySelectorAll('[data-report]').forEach((b) => (b.onclick = () => { S.report.scope = 'person'; S.report.target = b.dataset.report; go('reports'); }));
}

/* ---------- MY PROJECT ---------- */
function renderProject() {
  const d = S.data; const ids = (d.managedProjectIds || []).map(String);
  const all = d.projects.filter((p) => ids.includes(String(p.id)));
  const kids = (id) => all.filter((p) => String(p.parent) === String(id));
  // top row = projects; a project with tracks (Ground Robotics) opens its tracks in a row right under it
  const top = all.filter((p) => !p.parent || !ids.includes(String(p.parent)));
  if (!top.length) { $('#titlebar').innerHTML = '<div><h1>My project</h1></div>'; $('#view').innerHTML = '<div class="card empty">You are not managing a project yet.</div>'; return; }
  const leafOf = (id) => { const k = kids(id); return k.length ? String(k[0].id) : String(id); };
  if (!S.proj || !all.some((p) => String(p.id) === String(S.proj))) S.proj = leafOf(top[0].id);
  if (kids(S.proj).length) S.proj = leafOf(S.proj);
  const pr = projectBy(S.proj);
  const parent = pr.parent && ids.includes(String(pr.parent)) ? projectBy(pr.parent) : null;
  const activeTop = parent ? String(parent.id) : String(pr.id);
  const tracks = parent ? kids(parent.id) : [];
  const n = top.length;
  $('#titlebar').innerHTML = `<div><p>${esc(pr.type || 'Project')}${pr.start ? ' · ' + esc(fmtDate(pr.start)) + ' – ' + esc(fmtDate(pr.end)) : ''} · you manage ${n} project${n > 1 ? 's' : ''}</p><h1>${parent ? `<span style="opacity:.55;font-weight:400">${esc(parent.name)} / </span>` : ''}${esc(pr.name)}</h1>
      <div class="projnav"><div class="seg" style="display:inline-flex;flex-wrap:wrap">${top.map((p) => `<button type="button" class="${String(p.id) === activeTop ? 'on' : ''}" data-proj="${esc(p.id)}">${esc(p.name)}${kids(p.id).length ? ' <span aria-hidden="true" style="font-size:10px">▾</span>' : ''}</button>`).join('')}</div>
      ${tracks.length ? `<div class="subseg" role="group" aria-label="${esc(parent.name)} tracks"><span class="subhead">${esc(parent.name)}</span>${tracks.map((t) => `<button type="button" class="${String(t.id) === String(S.proj) ? 'on' : ''}" data-proj="${esc(t.id)}">${esc(t.name)}</button>`).join('')}</div>` : ''}</div></div>
    <button class="btn light" type="button" id="btnAdd">+ Add task</button>`;
  $('#titlebar').querySelectorAll('[data-proj]').forEach((b) => (b.onclick = () => { const to = leafOf(b.dataset.proj); if (to !== String(S.proj)) pushNav(); S.proj = to; render(); }));
  $('#btnAdd').onclick = () => openAddTask();

  const tasks = d.managedTasks.filter((t) => String(t.projectId) === String(S.proj));
  const teamEmails = [...new Set(tasks.map((t) => String(t.assignee).toLowerCase()).concat([d.me.email]))];
  const people = S.dash ? S.dash.people.filter((p) => teamEmails.includes(p.email)) : [];
  const reqs = d.pendingRequests.filter((r) => tasks.some((t) => t.id === r.taskId));
  const s = d.settings;

  $('#view').innerHTML = `
    <div class="card float grid g4" style="padding:18px 20px">
      ${[['teams', 'Teams'], ['participants', 'Participants'], ['partners', 'Partners & sponsors'], ['judges', 'Judges']].map(([k, l]) => `<div style="background:var(--paper);border-radius:16px;padding:14px 18px"><div class="mono" style="font-size:26px;font-weight:700">${esc(pr[k] || '—')}</div><div style="font-size:13px;color:var(--ink-2)">${l}</div></div>`).join('')}
    </div>
    <div class="between"><h2 style="margin:0;font-size:20px">Your team this week</h2><span class="muted" style="font-size:13px">Hours from every project · task details only for your projects</span></div>
    <div class="grid g3" id="team">${people.length ? peopleCards(people, { report: has('pm') }) : '<div class="card empty">Assign tasks to see your team here.</div>'}</div>
    <div class="grid g2">
      <section class="card stack">
        <h3>Needs your approval <span class="pill" style="background:var(--work-bg);color:var(--work-t);margin-left:6px">${reqs.length}</span></h3>
        ${reqs.length ? reqs.map((r) => { const t = tasks.find((x) => x.id === r.taskId); return `<div style="background:#F7F6F2;border-radius:16px;padding:14px 16px" class="between">
          <div><div class="muted" style="font-size:12px">${esc(userBy(r.requester).name)} · ${r.kind === 'low' ? 'Time too low' : 'Took longer'}${r.reason ? ' · ' + esc(r.reason) : ''}</div><div style="font-weight:600;margin-top:2px">${esc(t ? t.title : '')}</div><div class="mono" style="margin-top:4px">${esc(r.fromHours)} h → <span style="color:var(--work-t)">${esc(r.toHours)} h</span></div>${r.note ? `<div class="muted" style="font-size:12px;margin-top:4px">“${esc(r.note)}”</div>` : ''}</div>
          <div class="row" style="gap:6px"><button class="btn small dark" type="button" data-dec="approve" data-id="${r.id}">Approve</button><button class="btn small" type="button" data-dec="edit" data-id="${r.id}">Edit</button><button class="btn small" type="button" data-dec="reject" data-id="${r.id}">Reject</button></div></div>`; }).join('') : '<p class="muted" style="margin:0">Nothing waiting. 👌</p>'}
      </section>
      <section class="card stack">
        <div class="between"><h3 class="row" style="gap:10px"><span style="width:8px;height:8px;border-radius:50%;background:var(--work);animation:blip 2.2s infinite"></span>Suggested tasks</h3><span class="muted" style="font-size:12px">tap + to add</span></div>
        ${Object.keys(s.phases).map((ph) => s.phases[ph].map(([n, size]) => `<div class="row" style="padding:7px 0;border-bottom:1px solid #F0EEE8"><span style="font-size:11px;font-weight:700;letter-spacing:.06em;color:var(--muted);width:70px">${esc(ph.toUpperCase())}</span><span style="flex:1;font-size:14px">${esc(n)}</span><span class="mono" style="font-size:13px;color:var(--ink-2)">${s.sizes[size]} h</span><button class="btn small" type="button" data-sugg="${esc(n)}" data-size="${size}" aria-label="Add ${esc(n)}">+</button></div>`).join('')).join('')}
      </section>
    </div>
    <section class="card stack">
      <h3>All tasks in ${esc(pr.name)}</h3>
      ${tasks.length ? tasks.map((t) => `<div class="between" style="padding:8px 0;border-bottom:1px solid #F0EEE8;font-size:14px"><span class="row"><span style="width:4px;height:22px;border-radius:2px;background:${sizeColor[t.size]}"></span>${esc(t.title)}${parseAtt(t.attachments).length ? `<span class="muted" title="Attachments" style="font-size:12px">· ${parseAtt(t.attachments).length} 📎</span>` : ''}</span><span class="row" style="gap:14px"><span class="muted">${esc(userBy(t.assignee).name)}</span><span class="mono">${r1(t.actualHours || t.hours)} h</span><span class="pill">${esc(t.status === 'notdone' ? 'not done · ' + t.reason : t.status)}</span></span></div>`).join('') : '<p class="muted" style="margin:0">No tasks yet.</p>'}
    </section>`;
  wirePeople($('#view'));
  $('#view').querySelectorAll('[data-dec]').forEach((b) => (b.onclick = async () => {
    if (b.dataset.dec === 'edit') {
      modal(`<h2>Approve a different time</h2><label class="stack" style="gap:6px"><span class="label">Hours</span><input class="field" id="eHours" type="number" min="0.25" step="0.25"></label><button class="btn dark" type="button" id="eSave" style="min-height:46px">Save</button>`, (dlg, close) => {
        dlg.querySelector('#eSave').onclick = async () => { const hours = dlg.querySelector('#eHours').value; if (!hours) return; close(); await call('decideTimeChange', { requestId: b.dataset.id, decision: 'edit', hours }); await refresh(); };
      });
      return;
    }
    await call('decideTimeChange', { requestId: b.dataset.id, decision: b.dataset.dec }); await refresh();
  }));
  $('#view').querySelectorAll('[data-sugg]').forEach((b) => (b.onclick = () => openAddTask({ title: b.dataset.sugg, size: b.dataset.size })));
}

function openAddTask(pre = {}) {
  const d = S.data; const s = d.settings; const cap = s.hoursPerDay * s.workDays;
  const leafIds = () => { const ids = (d.managedProjectIds || []).map(String); const mine = d.projects.filter((p) => ids.includes(String(p.id))); return mine.filter((p) => !mine.some((k) => String(k.parent) === String(p.id))); };
  const f = { proj: pre.projectId || S.proj || '', pick: !!pre.pickProject, title: pre.title || '', size: pre.size || 'medium', hours: '', reason: '', assignee: '', due: '', desc: '', att: [], link: '', uploading: false, access: 'edit', ev: { start: '', end: '' } };
  const loadOf = (email) => { const p = S.dash && S.dash.people.find((x) => x.email === email); return p ? p.weeks[p.weeks.length - 1].total : 0; };
  const draw = (dlg, close) => {
    const isEv = f.size === 'event';
    const hrs = isEv ? workDays(f.ev.start, f.ev.end || f.ev.start) * (s.eventHoursPerDay || 10) : Number(f.hours) || s.sizes[f.size];
    const now = f.assignee ? loadOf(f.assignee) : 0;
    const after = Math.round((now + hrs) / cap * 100);
    const name = f.assignee ? userBy(f.assignee).name : '';
    dlg.querySelector('#addBody').innerHTML = `
      ${f.pick ? `<label class="stack" style="gap:6px"><span class="label">Project</span><select class="field" id="fProj"><option value="">Choose…</option>${leafIds().map((p) => `<option value="${esc(String(p.id))}" ${String(f.proj) === String(p.id) ? 'selected' : ''}>${esc(projectLabel(p.id))}</option>`).join('')}</select></label>` : ''}
      <label class="stack" style="gap:6px"><span class="label">Task</span><input class="field" id="fTitle" value="${esc(f.title)}" placeholder="e.g. Send reminders to all teams"></label>
      <label class="stack" style="gap:6px"><span class="label">Description <span class="muted" style="font-weight:400">· optional, Arabic is fine</span></span><textarea class="field" id="fDesc" dir="auto" rows="2" placeholder="اشرح المطلوب ببساطة… مثلاً: ابعت تذكير لكل الفرق قبل الميعاد بيومين">${esc(f.desc)}</textarea></label>
      <div class="stack" style="gap:6px"><span class="label">Attachments <span class="muted" style="font-weight:400">· links or files</span></span>
        <div class="attbox">
          ${f.att.length ? `<div class="atts">${f.att.map((a, i) => `<span class="att">${attIcon(a)}<span>${esc(a.name)}</span><button type="button" class="rm" data-rm="${i}" aria-label="Remove ${esc(a.name)}">×</button></span>`).join('')}</div>` : ''}
          <div class="row" style="gap:6px"><input class="field" id="fLink" placeholder="Paste a Drive / Sheets link" value="${esc(f.link)}" style="min-height:36px"><button class="btn small" type="button" id="fAddLink">Add</button>
            <label class="btn small upl" title="Goes to your own Google Drive (My Drive) · up to 10 MB">${f.uploading ? 'Uploading…' : 'Upload'}<input type="file" id="fFile" hidden accept=".pdf,.xlsx,.xls,.csv,.docx,.doc,.pptx,.ppt,.png,.jpg,.jpeg" ${f.uploading ? 'disabled' : ''}></label></div>
          <div class="between" style="gap:8px;flex-wrap:wrap"><span class="muted" style="font-size:12px">The person on this task can:</span>
            <div class="seg mini">${[['view', 'View'], ['edit', 'Edit']].map(([k, l]) => `<button type="button" class="${f.access === k ? 'on' : ''}" data-acc="${k}">${l}</button>`).join('')}</div></div>
          <span class="muted" style="font-size:11.5px" dir="rtl">الملف بيتحفظ على الدرايف بتاعك إنت وبيتشير تلقائي. اللينكات اتأكد إن الشير بتاعها مفتوح ${f.access === 'edit' ? 'Edit' : 'View'} لناس GIE.</span>
        </div></div>
      <span class="label">Size</span><div class="chips">${Object.keys(s.sizes).map((k) => `<button type="button" class="chip${f.size === k ? ' on' : ''}" data-size="${k}">${sizeName[k]} · ${s.sizes[k]} h</button>`).join('')}<button type="button" class="chip firechip-btn${isEv ? ' on' : ''}" data-size="event">🔥 Event final days</button></div>
      ${isEv ? eventFields(f.ev) : `<div class="grid g2" style="gap:10px"><label class="stack" style="gap:6px"><span class="label">Custom hours <span class="muted" style="font-weight:400">· set your own time</span></span><input class="field" id="fHours" type="number" min="0.25" step="0.25" value="${esc(f.hours)}"></label>
        <label class="stack" style="gap:6px"><span class="label">Due</span><input class="field" id="fDue" type="date" value="${esc(f.due)}"></label></div>
      ${f.hours ? `<label class="stack" style="gap:6px"><span class="label">Why a different time?</span><input class="field" id="fReason" value="${esc(f.reason)}"></label>` : ''}`}
      <label class="stack" style="gap:6px"><span class="label">Assign to</span><select class="field" id="fWho"><option value="">Choose…</option>${d.users.filter((u) => u.roles.some((r) => /coordinator|pm/.test(r))).map((u) => { const pc = Math.round(loadOf(String(u.email).toLowerCase()) / cap * 100); return `<option value="${esc(String(u.email).toLowerCase())}" ${f.assignee === String(u.email).toLowerCase() ? 'selected' : ''}>${esc(u.name)} · ${pc}%</option>`; }).join('')}</select></label>
      ${f.assignee && after > 100 ? `<div class="note" style="background:var(--over-bg);color:#5C1F14;font-weight:500"><b>${esc(name)} is at ${Math.round(now / cap * 100)}%.</b> This task takes them to ${after}%. Sure?</div>` : ''}
      <button class="btn dark" type="button" id="fSave" style="min-height:48px">${f.assignee && after > 100 ? 'Assign anyway' : 'Add task'}</button>`;
    const bind = (id, k) => { const el = dlg.querySelector(id); if (el) el.oninput = el.onchange = () => { f[k] = el.value; if (k === 'assignee' || k === 'hours') draw(dlg, close); }; };
    bind('#fTitle', 'title'); bind('#fHours', 'hours'); bind('#fDue', 'due'); bind('#fReason', 'reason'); bind('#fWho', 'assignee');
    bind('#fDesc', 'desc'); bind('#fLink', 'link'); bind('#fProj', 'proj');
    bindEventFields(dlg, f.ev, () => draw(dlg, close));
    dlg.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { f.att.splice(Number(b.dataset.rm), 1); draw(dlg, close); }));
    dlg.querySelector('#fAddLink').onclick = () => {
      const url = f.link.trim(); if (!/^https:\/\//.test(url)) return toast('Paste a full link that starts with https://');
      const name = /spreadsheets/.test(url) ? 'Google Sheet' : /document/.test(url) ? 'Google Doc' : /presentation/.test(url) ? 'Google Slides' : /drive\.google/.test(url) ? 'Drive file' : url.replace(/^https:\/\/(www\.)?/, '').split('/')[0];
      f.att.push({ type: 'link', name, url, access: f.access }); f.link = ''; draw(dlg, close);
      if (f.assignee && isDriveLink(url)) ensureEditors([{ type: 'link', name, url }], f.assignee);
      else if (!isDriveLink(url) || !f.assignee) linkReminder(f.access);
    };
    dlg.querySelectorAll('[data-acc]').forEach((b) => (b.onclick = () => { f.access = b.dataset.acc; draw(dlg, close); }));
    dlg.querySelector('#fFile').onchange = (e) => {
      const file = e.target.files[0]; if (!file) return;
      if (file.size > 10 * 1024 * 1024) return toast('Files up to 10 MB');
      const rd = new FileReader();
      rd.onload = async () => {
        f.uploading = true; draw(dlg, close);
        const payload = { name: file.name, mime: file.type, base64: String(rd.result).split(',')[1], access: f.access, shareWith: f.assignee ? [f.assignee] : [] };
        try { f.att.push(await driveUploadWithConsent(payload)); toast(file.name + ' · shared (' + (f.access === 'edit' ? 'can edit' : 'view only') + ')'); }
        catch (err) { toast(err.message === 'needs_drive' ? 'Drive access is needed to upload files.' : 'Upload failed: ' + (err.message || err)); }
        f.uploading = false; draw(dlg, close);
      };
      rd.readAsDataURL(file);
    };
    dlg.querySelectorAll('[data-size]').forEach((b) => (b.onclick = () => { f.size = b.dataset.size; draw(dlg, close); }));
    dlg.querySelector('#fSave').onclick = async () => {
      if (!f.proj) return toast('Choose the project');
      if (!f.title || !f.assignee) return toast('Add a task name and choose who does it');
      if (f.uploading) return toast('Wait for the upload to finish');
      if (f.size === 'event' && !f.ev.start) return toast('Pick the event dates');
      close();
      if (f.size === 'event') {
        await call('addEventDays', { email: f.assignee, start: f.ev.start, end: f.ev.end || f.ev.start, projectId: f.proj, note: [f.title, f.desc.trim()].filter(Boolean).join(' — ') });
        toast('🔥 Event days added for ' + userBy(f.assignee).name); return refresh();
      }
      await ensureEditors(f.att, f.assignee);
      await call('createTask', { projectId: f.proj, title: f.title, size: f.size, hours: f.hours || '', estimateReason: f.reason, assignee: f.assignee, due: f.due, desc: f.desc.trim(), attachments: f.att });
      toast('Task added'); await refresh();
    };
  };
  modal(`<h2>${f.pick ? 'Assign a task' : 'New task · ' + esc(projectLabel(f.proj))}</h2><div class="stack" id="addBody"></div>`, draw);
}

/* ---------- DEPARTMENT / TEAM LOAD ---------- */
function renderDepartment() {
  const head = has('head');
  $('#titlebar').innerHTML = `<div><p>${head ? 'Everyone in the PMO' : 'People on your projects'} · week of ${esc(fmtDate(S.data.week))}</p><h1>${head ? 'PMO department' : 'Team load'}</h1></div>
    <div class="row" style="gap:8px">${head ? '<button class="btn light" type="button" id="btnAssign">+ Assign task</button>' : ''}<div class="seg">${[['week', 'This week'], ['month', 'Last 4 weeks']].map(([k, l]) => `<button type="button" class="${S.dashPeriod === k ? 'on' : ''}" data-period="${k}">${l}</button>`).join('')}</div></div>`;
  const ba = $('#btnAssign'); if (ba) ba.onclick = () => openAddTask({ pickProject: true });
  $('#titlebar').querySelectorAll('[data-period]').forEach((b) => (b.onclick = () => { S.dashPeriod = b.dataset.period; render(); }));
  if (!S.dash) { $('#view').innerHTML = `<div class="card empty">${S.dashFailed ? 'Could not load the team right now. <button class="btn small" type="button" id="dashRetry">Try again</button>' : 'Loading…'}</div>`; const r = $('#dashRetry'); if (r) r.onclick = () => { S.dashFailed = false; loadDash().then(render); }; else loadDash().then(render); return; }

  const all = S.dash.people;
  const pms = all.filter((p) => p.roles.includes('pm'));
  const cos = all.filter((p) => !p.roles.includes('pm') && p.roles.includes('coordinator'));
  const both = pms.filter((p) => p.roles.includes('coordinator')).map((p) => p.name.split(' ')[0]);
  const shown = S.dashGroup === 'pm' ? pms : S.dashGroup === 'co' ? cos : pms.concat(cos);
  const wk = S.dashPeriod === 'week';
  const cap = S.data.settings.hoursPerDay * S.data.settings.workDays;
  const pctOf = (p) => { const w = p.weeks; return wk ? w[w.length - 1].pct : Math.round(w.reduce((a, x) => a + x.total, 0) / (cap * w.length) * 100); };
  const avg = shown.length ? Math.round(shown.reduce((a, p) => a + pctOf(p), 0) / shown.length) : 0;
  const avgH = shown.length ? r1(shown.reduce((a, p) => a + (wk ? p.weeks[p.weeks.length - 1].total : p.weeks.reduce((s, x) => s + x.total, 0)), 0) / shown.length) : 0;
  const meet = r1(shown.reduce((a, p) => a + (wk ? p.weeks[p.weeks.length - 1].meetings : p.weeks.reduce((s, x) => s + x.meetings, 0)), 0));
  const over = shown.filter((p) => pctOf(p) > 100).length;
  const reasons = S.dash.reasons || {}; const rTotal = Object.values(reasons).reduce((a, b) => a + b, 0);
  const rColors = ['#E0533D', '#E3A21A', '#7FA6E0', '#7CC6A6', '#B9B6AD'];
  const projs = (S.dash.projects || []).filter((p) => p.hours > 0).sort((a, b) => b.hours - a.hours);
  const maxH = projs.length ? projs[0].hours : 1;

  $('#view').innerHTML = `
    <div class="grid g4">
      <div class="card float ${tone(avg)}"><span class="label">Average load · ${S.dashGroup === 'pm' ? 'managers' : S.dashGroup === 'co' ? 'coordinators' : 'everyone'}</span><div class="big tone-t" style="margin-top:8px">${avg}%</div><div style="font-size:13px;color:var(--ink-2)">${avgH} h per person of ${wk ? cap : cap * 4} h</div></div>
      <div class="card float"><span class="label">Over capacity</span><div class="big" style="margin-top:8px;color:var(--over-t)">${over}<span style="font-size:18px;color:var(--ink-2)"> / ${shown.length}</span></div><div style="font-size:13px;color:var(--ink-2)">people above their hours</div></div>
      ${head ? `<div class="card float"><span class="label">Took longer than planned</span><div class="big" style="margin-top:8px">${S.dash.longerShare || 0}%</div><div style="font-size:13px;color:var(--ink-2)">of finished tasks · 4 weeks</div></div>` : ''}
      <div class="card float"><span class="label">Meetings</span><div class="big" style="margin-top:8px">${meet} h</div><div style="font-size:13px;color:var(--ink-2)">${wk ? 'this week' : 'last 4 weeks'} · Google Calendar</div></div>
    </div>
    <div class="between"><div class="seg">${[['all', 'Everyone', pms.length + cos.length], ['pm', 'Project managers', pms.length], ['co', 'Coordinators', cos.length]].map(([k, l, n]) => `<button type="button" class="${S.dashGroup === k ? 'on' : ''}" data-group="${k}">${l} <span class="mono muted" style="font-size:12px">${n}</span></button>`).join('')}</div>
      <span class="muted" style="font-size:13px">${wk ? 'Hours this week · capacity ' + cap + ' h each' : 'Hours in the last 4 weeks · capacity ' + cap * 4 + ' h each'}</span></div>
    ${S.dashGroup !== 'co' && pms.length ? `<section class="stack" style="gap:14px"><div class="row"><span style="width:10px;height:10px;border-radius:3px;background:var(--ink)"></span><h2 style="margin:0;font-size:20px">Project managers</h2><span class="muted" style="font-size:13px">${pms.length} people · part of each week is business development</span></div><div class="grid g3">${peopleCards(pms)}</div></section>` : ''}
    ${S.dashGroup !== 'pm' && cos.length ? `<section class="stack" style="gap:14px"><div class="row"><span style="width:10px;height:10px;border-radius:3px;background:#7FA6E0"></span><h2 style="margin:0;font-size:20px">Coordinators</h2><span class="muted" style="font-size:13px">${cos.length} people${both.length ? ' · ' + esc(both.join(' & ')) + ' also coordinate (shown under managers, counted once)' : ''}</span></div><div class="grid g3">${peopleCards(cos)}</div></section>` : ''}
    ${head ? `<div class="grid g2">
      <section class="card stack"><h3>Hours by project · this week</h3>${projs.length ? projs.map((p) => `<div class="stack" style="gap:6px"><div class="between" style="font-size:14px"><span>${esc(p.name)}</span><b class="mono">${r1(p.hours)} h</b></div><div class="bar" style="height:10px"><span style="width:${p.hours / maxH * 100}%;background:var(--ink);border-radius:5px"></span></div></div>`).join('') : '<p class="muted" style="margin:0">No finished tasks yet this week.</p>'}</section>
      <section class="card stack"><h3>Why tasks ran long</h3>${rTotal ? `<div class="bar" style="height:14px;border-radius:7px">${Object.keys(reasons).map((k, i) => `<span style="width:${reasons[k] / rTotal * 100}%;background:${rColors[i % 5]}"></span>`).join('')}</div>${Object.keys(reasons).map((k, i) => `<div class="row" style="font-size:14px"><span style="width:10px;height:10px;border-radius:3px;background:${rColors[i % 5]}"></span><span style="flex:1">${esc(k)}</span><b class="mono">${Math.round(reasons[k] / rTotal * 100)}%</b></div>`).join('')}` : '<p class="muted" style="margin:0">No delays recorded. 👌</p>'}</section>
    </div>` : ''}`;
  $('#view').querySelectorAll('[data-group]').forEach((b) => (b.onclick = () => { S.dashGroup = b.dataset.group; render(); }));
  wirePeople($('#view'));
}

function managerAlerts() {
  if (!S.dash) return;
  const a = S.data.settings.alerts; const me = S.data.me.email;
  const today = new Date().toISOString().slice(0, 10);
  const people = S.dash.people.filter((p) => p.email !== me);
  let list = [];
  if (has('head')) {
    list = people.map((p) => {
      const w = p.weeks; const now = w[w.length - 1].pct; const prev = w.length > 1 ? w[w.length - 2].pct : 0;
      if (now > a.headWhenOver) return { p, pct: now, why: 'Above ' + a.headWhenOver + '% this week', two: false };
      if (now > 100 && prev > 100) return { p, pct: now, why: 'Over 100% for 2 weeks in a row', two: true };
      if (p.roles.includes('pm') && now > a.headWhenPmOver) return { p, pct: now, why: 'Project manager over capacity', two: false };
      return null;
    }).filter(Boolean);
  } else if (has('pm')) {
    const team = new Set(S.data.managedTasks.map((t) => String(t.assignee).toLowerCase()));
    list = people.filter((p) => team.has(p.email)).map((p) => {
      const w = p.weeks; const now = w[w.length - 1].pct; const prev = w.length > 1 ? w[w.length - 2].pct : 0;
      return now > a.pmWhenOver ? { p, pct: now, why: (now > 100 && prev > 100 ? '2nd week over capacity · ' : '') + r1(w[w.length - 1].total) + ' h this week', two: now > 100 && prev > 100 } : null;
    }).filter(Boolean);
  }
  list = list.filter((x) => once(today + '_' + x.p.email + '_' + Math.floor(x.pct / 10)));
  if (!list.length) return;
  modal(`<div class="row" style="gap:12px"><span class="avatar" style="border-radius:14px;width:44px;height:44px;background:var(--over);font-family:var(--mono)">${list.length}</span>
      <div><h2>${list.length === 1 ? esc(list[0].p.name) + ' needs attention' : 'People need your attention'}</h2><p class="muted" style="margin:2px 0 0;font-size:13px">Week of ${esc(fmtDate(S.data.week))}</p></div></div>
    ${list.map((x) => `<div class="card row" style="border-radius:16px;padding:12px 14px">${avatar(x.p)}<div style="flex:1;min-width:0"><div style="font-weight:700">${esc(x.p.name)} <span class="mono" style="color:var(--over-t)">${x.pct}%</span></div><div style="font-size:12px;color:var(--ink-2)">${esc(x.why)}</div>${hashtag(x.pct, x.two, x.p.hashtagsOff, 0) ? `<div class="ar" dir="rtl" style="font-size:12px;color:var(--over-t);text-align:left">${esc(hashtag(x.pct, x.two, x.p.hashtagsOff, 0))}</div>` : ''}</div><button class="btn small" type="button" data-view="${esc(x.p.email)}">View</button></div>`).join('')}
    <button class="btn dark" type="button" data-close style="min-height:48px">Got it</button>`, (dlg, close) => {
    dlg.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { close(); S.open = b.dataset.view; S.dashGroup = 'all'; go('department'); }));
  });
}

