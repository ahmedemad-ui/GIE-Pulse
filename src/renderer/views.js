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
    const role = roleTitle(p);
    const projects = p.byProject.filter((x) => x.hours > 0).map((x) => x.name);
    return `<div class="card lift ${t} stack personcard" style="gap:12px;border:2px solid ${open ? 'var(--ink)' : 'var(--line)'}" data-profile="${esc(p.email)}" role="button" tabindex="0" aria-label="Open ${esc(p.name)}'s profile">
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
      <div class="row"><button class="btn small" type="button" style="flex:1" data-profile="${esc(p.email)}">Open profile ›</button>
        ${opts.report !== false ? `<button class="btn small dark" type="button" style="flex:1" data-report="${esc(p.email)}">PDF report</button>` : ''}</div>
    </div>`;
  }).join('');
}
function wirePeople(root) {
  root.querySelectorAll('[data-profile]').forEach((b) => {
    b.onclick = (e) => { if (e.target.closest('[data-report]')) return; e.stopPropagation(); openProfile(b.dataset.profile); };
    b.onkeydown = (e) => { if (e.key === 'Enter') openProfile(b.dataset.profile); };
  });
  root.querySelectorAll('[data-report]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); S.report.scope = 'person'; S.report.targets = [b.dataset.report]; S.report.preview = null; go('reports'); }));
}

/* ---------- MY PROJECT ---------- */
function renderProject() {
  const d = S.data; const ids = (d.managedProjectIds || []).map(String);
  const all = d.projects.filter((p) => ids.includes(String(p.id)));
  const kids = (id) => all.filter((p) => String(p.parent) === String(id));
  // top row = projects; a project with tracks (Ground Robotics) opens its tracks in a row right under it
  const top = all.filter((p) => !p.parent || !ids.includes(String(p.parent)));
  if (!top.length) { $('#titlebar').innerHTML = '<div><h1>My project</h1></div>'; $('#view').innerHTML = '<div class="card empty">You are not managing a project yet.</div>'; if (typeof clearProjectTheme === 'function') clearProjectTheme(); return; }
  const leafOf = (id) => { const k = kids(id); return k.length ? String(k[0].id) : String(id); };
  if (!S.proj || !all.some((p) => String(p.id) === String(S.proj))) S.proj = leafOf(top[0].id);
  if (kids(S.proj).length) S.proj = leafOf(S.proj);
  const pr = projectBy(S.proj);
  const parent = pr.parent && ids.includes(String(pr.parent)) ? projectBy(pr.parent) : null;
  const activeTop = parent ? String(parent.id) : String(pr.id);
  const tracks = parent ? kids(parent.id) : [];
  const n = top.length;
  $('#titlebar').innerHTML = `<div><p>${esc(pr.type || 'Project')}${pr.start ? ' · ' + esc(fmtDate(pr.start)) + ' – ' + esc(fmtDate(pr.end)) : ''} · you manage ${n} project${n > 1 ? 's' : ''}</p><h1>${parent ? `<span style="opacity:.55;font-weight:400">${esc(parent.name)} / </span>` : ''}${esc(pr.name)}</h1>
      <div class="projnav"><div class="seg" style="display:inline-flex;flex-wrap:wrap">${top.map((p) => `<button type="button" class="${String(p.id) === activeTop ? 'on' : ''}" data-proj="${esc(p.id)}">${typeof pjDot === 'function' ? pjDot(p.id) : ''}${esc(p.name)}${kids(p.id).length ? ' <span aria-hidden="true" style="font-size:10px">▾</span>' : ''}</button>`).join('')}</div>
      ${tracks.length ? `<div class="subseg" role="group" aria-label="${esc(parent.name)} tracks"><span class="subhead">${esc(parent.name)}</span>${tracks.map((t) => `<button type="button" class="${String(t.id) === String(S.proj) ? 'on' : ''}" data-proj="${esc(t.id)}">${esc(t.name)}</button>`).join('')}</div>` : ''}</div></div>
    <div class="row" style="gap:8px;flex-wrap:wrap">${isRealSuperAdmin() ? '<button class="btn ghostlight" type="button" id="btnAccess">Project access</button>' : ''}<button class="btn light" type="button" id="btnAdd">+ Add task</button></div>`;
  $('#titlebar').querySelectorAll('[data-proj]').forEach((b) => (b.onclick = () => { const to = leafOf(b.dataset.proj); if (to !== String(S.proj)) pushNav(); S.proj = to; render(); }));
  $('#btnAdd').onclick = () => openAddTask();
  const ba = $('#btnAccess'); if (ba) ba.onclick = openProjectAccess;
  if (typeof applyProjectTheme === 'function') applyProjectTheme(pr);

  const tasks = d.managedTasks.filter((t) => String(t.projectId) === String(S.proj));
  const isCoord = (p) => (p.roles || []).includes('coordinator') && !(p.roles || []).includes('pm') && !(p.roles || []).includes('head');
  const teamEmails = [...new Set(tasks.map((t) => String(t.assignee).toLowerCase()))];
  const people = S.dash ? S.dash.people.filter((p) => teamEmails.includes(p.email) && (has('head') || has('superadmin') || isCoord(p))) : [];
  const reqs = d.pendingRequests.filter((r) => tasks.some((t) => t.id === r.taskId));
  const s = d.settings;
  if (!S.marsad && !S.marsadP) loadMarsad(false);
  const mp = marsadForProject(pr);
  const marsadStrip = mp ? `
    <div class="card float proj-marsad" style="padding:16px 20px">
      <div class="proj-marsad-stats">
        ${[[marsadPaidBased(mp) ? 'Paid teams' : 'Registered teams', mp.teams], ['Members in teams', mp.people || '—'], ['Girls among members', mp.girlsPct != null ? mp.girlsPct + '%' : '—']].concat(marsadPaidBased(mp) ? [['Teams registered, not paid yet', mp.pending || 0]] : []).map(([l, v]) => `<div class="proj-stat"><div class="mono" style="font-size:24px;font-weight:700">${esc(v)}</div><div style="font-size:12.5px;color:var(--ink-2)">${l}</div></div>`).join('')}
      </div>
      <div class="proj-marsad-cta">
        <div><b>Kits, filtration &amp; full details</b><span class="muted" style="display:block;font-size:12px">Open or download MARSAD</span></div>
        <button class="btn small dark" type="button" id="projMarsad">Open MARSAD ↗</button>
      </div>
    </div>` : '';
  const projBar = '';

  const pStat = (t) => (t.status === 'done' || t.status === 'longer' ? 'done' : t.status === 'notdone' ? 'canceled' : 'open');
  const cntDone = tasks.filter((t) => pStat(t) === 'done').length;
  const cntOpen = tasks.filter((t) => pStat(t) === 'open').length;
  const cntCanc = tasks.filter((t) => pStat(t) === 'canceled').length;
  const donePct = tasks.length ? Math.round(cntDone / tasks.length * 100) : 0;
  const ptF = S.ptFilter || 'all'; const ptW = S.ptWho || '';
  const assignees = [...new Set(tasks.map((t) => String(t.assignee).toLowerCase()).filter(Boolean))];
  const shownTasks = tasks
    .filter((t) => (ptF === 'all' || pStat(t) === ptF) && (!ptW || String(t.assignee).toLowerCase() === ptW))
    .slice().sort((a, b) => order(a) - order(b) || PRIO[prioOf(a)].rank - PRIO[prioOf(b)].rank || String(a.due || '9999-12-31').localeCompare(String(b.due || '9999-12-31')));
  const stPill = (t) => {
    const s1 = pStat(t);
    if (s1 === 'done') return '<span class="pill" style="background:var(--calm-bg);color:var(--calm-t)">✓ Done</span>';
    if (s1 === 'canceled') return `<span class="pill" style="background:var(--over-bg);color:var(--over-t)">Canceled${t.reason ? ' · ' + esc(t.reason) : ''}</span>`;
    if (t.status === 'proposed') return '<span class="pill" style="background:#FFFBF0;color:#87570A">Proposed</span>';
    return '<span class="pill" style="background:var(--work-bg);color:var(--work-t)">Open</span>';
  };

  $('#view').innerHTML = `${projBar}${marsadStrip}
    <div class="between" ${marsadStrip || projBar ? '' : 'style="margin-top:68px"'}><h2 style="margin:0;font-size:20px">Your team this week</h2><span class="muted" style="font-size:13px">Hours from every project · task details only for your projects</span></div>
    <div class="grid g3" id="team">${people.length ? peopleCards(people, { report: has('pm') }) : '<div class="card empty">Assign tasks to see your team here.</div>'}</div>
    <section class="card stack tracker">
      <div class="between" style="flex-wrap:wrap;gap:10px">
        <div><h3 style="margin:0">Team task tracker · ${esc(pr.name)}</h3><div class="muted" style="font-size:12.5px">${cntDone} done · ${cntOpen} open${cntCanc ? ' · ' + cntCanc + ' canceled' : ''} (${donePct}% complete)</div></div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <div class="seg mini">${[['all', 'All (' + tasks.length + ')'], ['open', 'Open (' + cntOpen + ')'], ['done', 'Done (' + cntDone + ')'], ['canceled', 'Canceled (' + cntCanc + ')']].map(([k, l]) => `<button type="button" class="${ptF === k ? 'on' : ''}" data-ptf="${k}">${l}</button>`).join('')}</div>
          ${assignees.length > 1 ? `<select class="field" id="ptWho" style="min-height:34px;width:auto;font-size:12.5px"><option value="">Everyone</option>${assignees.map((em) => `<option value="${esc(em)}" ${ptW === em ? 'selected' : ''}>${esc(cleanName(userBy(em).name))}</option>`).join('')}</select>` : ''}
        </div>
      </div>
      <div class="pkprog" style="margin:0"><i style="width:${donePct}%;background:var(--calm)"></i></div>
      ${shownTasks.length ? `<div class="stack" style="gap:6px">${shownTasks.map((t) => `<div class="trk-row">
        <span class="sgbar" style="background:${sizeColor[t.size] || '#B9B6AD'}"></span>
        <div class="trk-main">
          <div class="row" style="gap:6px;flex-wrap:wrap"><b dir="auto">${esc(t.title)}</b>${prioChip(t)}${parseAtt(t.attachments).length ? `<span class="muted" style="font-size:12px">📎 ${parseAtt(t.attachments).length}</span>` : ''}</div>
          <div class="muted" style="font-size:12px">${esc(userBy(t.assignee).name)}${typeof seenMark === 'function' ? seenMark(t) : ''}${t.due ? ' · Due ' + esc(fmtDate(t.due)) : ''}${t.taskDate ? ' · ' + esc(fmtDate(t.taskDate)) : ''}</div>
        </div>
        <div class="row" style="gap:10px;flex-wrap:wrap;justify-content:flex-end">
          <span class="mono" style="font-size:13px;font-weight:600">${r1(impactUnits(t))} IU · ${r1(t.actualHours || t.hours)} h</span>
          ${stPill(t)}
          ${canEdit(t) && t.status === 'open' ? `<button type="button" class="btn link editbtn" data-edit="${esc(t.id)}" title="Edit">✏️</button>` : ''}
          ${canEdit(t) || has('admin') ? `<button type="button" class="btn link editbtn" data-del="${esc(t.id)}" title="Delete task · امسح التاسك">🗑️</button>` : ''}
        </div>
      </div>`).join('')}</div>` : '<p class="muted" style="margin:4px 0 0">No tasks in this view.</p>'}
    </section>
    <div class="grid g2">
      <section class="card stack">
        <h3>Needs your approval <span class="pill" style="background:var(--work-bg);color:var(--work-t);margin-left:6px">${reqs.length}</span></h3>
        ${reqs.length ? reqs.map((r) => { const t = tasks.find((x) => x.id === r.taskId); return `<div style="background:#F7F6F2;border-radius:16px;padding:14px 16px" class="between">
          <div><div class="muted" style="font-size:12px">${esc(userBy(r.requester).name)} · ${r.kind === 'low' ? 'Time too low' : 'Took longer'}${r.reason ? ' · ' + esc(r.reason) : ''}</div><div style="font-weight:600;margin-top:2px">${esc(t ? t.title : '')}</div><div class="mono" style="margin-top:4px">${esc(r.fromHours)} h → <span style="color:var(--work-t)">${esc(r.toHours)} h</span></div>${r.note ? `<div class="muted" style="font-size:12px;margin-top:4px">“${esc(r.note)}”</div>` : ''}</div>
          <div class="row" style="gap:6px"><button class="btn small dark" type="button" data-dec="approve" data-id="${r.id}">Approve</button><button class="btn small" type="button" data-dec="edit" data-id="${r.id}">Edit</button><button class="btn small" type="button" data-dec="reject" data-id="${r.id}">Reject</button></div></div>`; }).join('') : '<p class="muted" style="margin:0">Nothing waiting. 👌</p>'}
      </section>
      <section class="card stack">
        <div class="between"><h3 class="row" style="gap:10px"><span style="width:8px;height:8px;border-radius:50%;background:var(--work);animation:blip 2.2s infinite"></span>Suggested tasks</h3><span class="muted" style="font-size:12px">tap + to add</span></div>
        <div class="sugglist" style="max-height:420px">${suggRows(s)}</div>
      </section>
    </div>`;
  const pmBtn = $('#projMarsad'); if (pmBtn) pmBtn.onclick = openMarsadApp;
  $('#view').querySelectorAll('[data-proj]').forEach((b) => (b.onclick = () => { const to = leafOf(b.dataset.proj); if (to !== String(S.proj)) pushNav(); S.proj = to; render(); }));
  $('#view').querySelectorAll('[data-ptf]').forEach((b) => (b.onclick = () => { S.ptFilter = b.dataset.ptf; render(); }));
  const ptw = $('#ptWho'); if (ptw) ptw.onchange = () => { S.ptWho = ptw.value; render(); };
  $('#view').querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => openEditTask(b.dataset.edit)));
  $('#view').querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => deleteTaskAsk(b.dataset.del)));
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
  $('#view').querySelectorAll('[data-sg]').forEach((b) => (b.onclick = () => { const [ph, i] = b.dataset.sg.split('|'); const [title, size, desc] = phasesOf(s)[ph][i]; openAddTask({ title, size, desc }); }));
}

// Suggested tasks (project page): grouped by phase, each group closed until you tap it.
function suggRows(s) {
  const ph = phasesOf(s);
  return Object.keys(ph).map((k, gi) => `<details class="sgroup"${gi === 0 && S.sgOpen === k ? ' open' : ''}><summary><span>${esc(k)}</span><small>${ph[k].length} tasks</small></summary>` + ph[k].map(([n, size, ar], i) => `<div class="sgrow">
    <span class="sgbar" style="background:${sizeColor[size] || '#B9B6AD'}"></span>
    <div class="sgt"><b>${esc(n)}</b>${ar ? `<span dir="rtl">${esc(ar)}</span>` : ''}</div>
    <span class="sghrs" title="Suggested impact">${s.sizes[size]} IU</span>
    <button class="btn small sgadd" type="button" data-sg="${esc(k)}|${i}" aria-label="Add ${esc(n)}">+</button></div>`).join('') + '</details>').join('');
}

function openAddTask(pre = {}) {
  const d = S.data; const s = d.settings; const cap = s.hoursPerDay * s.workDays;
  const leafIds = () => { const ids = (d.managedProjectIds || []).map(String); const mine = d.projects.filter((p) => ids.includes(String(p.id))); return mine.filter((p) => !mine.some((k) => String(k.parent) === String(p.id))); };
  const f = { mode: pre.mode || 'daily', priority: pre.priority || 'plan', prioBy: 'manual', proj: pre.projectId || S.proj || '', pick: !!pre.pickProject || !(pre.projectId || S.proj), title: pre.title || '', size: pre.size || 'medium', hours: pre.hours || '', reason: '', assignee: pre.assignee || '', taskDate: todayYmd(), due: '', desc: pre.desc || '', att: [], link: '', uploading: false, access: 'edit', open: { desc: !!pre.desc, att: false, sugg: false, hrs: !!pre.hours } };
  const loadOf = (email) => { const p = S.dash && S.dash.people.find((x) => x.email === email); return p ? p.weeks[p.weeks.length - 1].total : 0; };
  const people = () => d.users.filter((u) => u.roles.some((r) => /coordinator|pm/.test(r)));
  const whoSelect = () => `<label class="stack" style="gap:6px"><span class="label">Assign to</span><select class="field" id="fWho"><option value="">Choose…</option>${people().map((u) => { const pc = Math.round(loadOf(String(u.email).toLowerCase()) / cap * 100); return `<option value="${esc(String(u.email).toLowerCase())}" ${f.assignee === String(u.email).toLowerCase() ? 'selected' : ''}>${esc(u.name)} · ${pc}%${pc >= 85 ? ' · full' : pc < 60 ? ' · has room' : ''}</option>`; }).join('')}</select></label>`;
  const projSelect = () => f.pick ? `<label class="stack" style="gap:6px"><span class="label">Project</span><select class="field" id="fProj"><option value="">Choose…</option>${leafIds().map((p) => `<option value="${esc(String(p.id))}" ${String(f.proj) === String(p.id) ? 'selected' : ''}>${esc(projectLabel(p.id))}</option>`).join('')}</select></label>` : '';
  const guard = (dlg, hrs, close) => loadGuard(dlg, { email: f.assignee, hours: hrs, cap, loadOf, onPick: (e) => { f.assignee = e; draw(dlg, close); } });
  const draw = (dlg, close) => {
    const box = dlg.closest('.dialog') || dlg; box.classList.toggle('wide', f.mode === 'weekly');
    // two ways to give work, in separate tabs: one task (daily) or a whole week under one label (weekly)
    let tabs = dlg.querySelector('#modeTabs');
    if (!tabs) { tabs = document.createElement('div'); tabs.id = 'modeTabs'; tabs.className = 'modetabs'; dlg.querySelector('#addBody').before(tabs); }
    tabs.innerHTML = [['daily', 'Daily task', 'تاسك واحدة'], ['weekly', 'Weekly package', 'شغل أسبوع كامل بليبل']].map(([k, l, a]) => `<button type="button" class="${f.mode === k ? 'on' : ''}" data-mode="${k}"><b>${l}</b><small dir="rtl">${a}</small></button>`).join('');
    tabs.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { f.mode = b.dataset.mode; draw(dlg, close); }));
    const body = dlg.querySelector('#addBody');
    if (f.mode === 'weekly') {
      body.innerHTML = weeklyBody(f, s, { projectSelect: projSelect(), assignSelect: whoSelect() });
      const sel = (id, k) => { const el = dlg.querySelector(id); if (el) el.onchange = () => { f[k] = el.value; draw(dlg, close); }; };
      sel('#fProj', 'proj'); sel('#fWho', 'assignee');
      bindWeekly(dlg, f, s, () => draw(dlg, close), async (key) => {
        if (!f.proj) return toast('Choose the project first');
        if (!f.assignee) return toast('Choose who does it');
        let list = packTasks(f, s, key); if (!list.length) return toast('Pick at least one task');
        const hrs = list.reduce((a, t) => a + t.hours, 0);
        list = await mxReview(list); if (!list) return; // Eisenhower matrix: Pulse places each task, you can change any
        if (f.wk.week === d.week && !(await guard(dlg, hrs, close))) return;
        close();
        await call('createTasks', { list });
        toast('📦 ' + packsOf(s)[key].name + ' → ' + cleanName(userBy(f.assignee).name) + ' · ' + r1(hrs) + ' h'); await refresh();
      });
      return;
    }
    const hrs = Number(f.hours) || s.sizes[f.size];
    const now = f.assignee ? loadOf(f.assignee) : 0;
    const after = Math.round((now + hrs) / cap * 100);
    const name = f.assignee ? userBy(f.assignee).name : '';
    body.innerHTML = `
      ${suggestBox(f, s)}
      ${projSelect()}
      <label class="stack" style="gap:6px"><span class="label">Task</span><input class="field" id="fTitle" value="${esc(f.title)}" placeholder="e.g. Send reminders to all teams"></label>
      <div class="fold${f.open.desc ? ' open' : ''}"><button type="button" class="foldhead" data-fold="desc"><span>Description</span><small>${f.desc ? esc(String(f.desc).slice(0, 48)) + (f.desc.length > 48 ? '…' : '') : 'optional · Arabic is fine'}</small><i aria-hidden="true"></i></button>
        ${f.open.desc ? `<textarea class="field" id="fDesc" dir="auto" rows="3" placeholder="اشرح المطلوب ببساطة… مثلاً: ابعت تذكير لكل الفرق قبل الميعاد بيومين">${esc(f.desc)}</textarea>` : ''}</div>
      <div class="fold${f.open.att ? ' open' : ''}"><button type="button" class="foldhead" data-fold="att"><span>Attachments</span><small>${f.att.length ? f.att.length + ' added' : 'links or files · optional'}</small><i aria-hidden="true"></i></button>
        ${f.open.att ? `<div class="attbox">
          ${f.att.length ? `<div class="atts">${f.att.map((a, i) => `<span class="att">${attIcon(a)}<span>${esc(a.name)}</span><button type="button" class="rm" data-rm="${i}" aria-label="Remove ${esc(a.name)}">×</button></span>`).join('')}</div>` : ''}
          <div class="row" style="gap:6px"><input class="field" id="fLink" placeholder="Paste a Drive / Sheets link" value="${esc(f.link)}" style="min-height:36px"><button class="btn small" type="button" id="fAddLink">Add</button>
            <label class="btn small upl" title="Goes to your own Google Drive (My Drive) · up to 10 MB">${f.uploading ? 'Uploading…' : 'Upload'}<input type="file" id="fFile" hidden accept=".pdf,.xlsx,.xls,.csv,.docx,.doc,.pptx,.ppt,.png,.jpg,.jpeg" ${f.uploading ? 'disabled' : ''}></label></div>
          <div class="between" style="gap:8px;flex-wrap:wrap"><span class="muted" style="font-size:12px">The person on this task can:</span>
            <div class="seg mini">${[['view', 'View'], ['edit', 'Edit']].map(([k, l]) => `<button type="button" class="${f.access === k ? 'on' : ''}" data-acc="${k}">${l}</button>`).join('')}</div></div>
          <span class="muted" style="font-size:11.5px" dir="rtl">الملف بيتحفظ على الدرايف بتاعك إنت وبيتشير تلقائي. اللينكات اتأكد إن الشير بتاعها مفتوح ${f.access === 'edit' ? 'Edit' : 'View'} لناس GIE.</span>
        </div>` : ''}</div>
      <span class="label">Difficulty &amp; Impact ${iuTip()}</span>${sizeChips(f.size, s)}
      <div class="grid g2" style="gap:10px">
        <label class="stack" style="gap:6px"><span class="label">Task date <span class="req">*</span> <span class="muted" style="font-weight:400">· تاريخ التاسك</span></span><input class="field" id="fTaskDate" type="date" value="${esc(f.taskDate)}" required></label>
        <label class="stack" style="gap:6px"><span class="label">Due date <span class="req">*</span> <span class="muted" style="font-weight:400">· آخر ميعاد للتسليم</span></span><input class="field" id="fDue" type="date" value="${esc(f.due)}" required></label>
      </div>
      <div class="fold${f.open.hrs ? ' open' : ''}"><button type="button" class="foldhead" data-fold="hrs"><span>Custom hours</span><small>${f.hours ? esc(f.hours) + ' h' : 'optional · default ' + esc(s.sizes[f.size]) + ' h'}</small><i aria-hidden="true"></i></button>
        ${f.open.hrs ? `<div class="stack" style="gap:8px;padding-top:6px"><input class="field" id="fHours" type="number" min="0.25" step="0.25" value="${esc(f.hours)}" placeholder="Hours (e.g. 2.5)">
          ${f.hours ? `<input class="field" id="fReason" value="${esc(f.reason)}" placeholder="Why a different time? (optional)">` : ''}</div>` : ''}</div>
      ${matrixField(f, 'fPrio')}
      ${whoSelect()}
      ${f.assignee ? `<div class="muted" style="font-size:12.5px">${esc(name)} · now ${Math.round(now / cap * 100)}% → <b style="color:${after > 100 ? 'var(--over-t)' : after >= 85 ? 'var(--work-t)' : 'inherit'}">${after}%</b> with this task</div>` : ''}
      ${f.assignee && after >= 85 ? (() => { const demo = /\.demo@/.test(f.assignee); const alt = (d.users || []).filter((u) => u.roles.some((r) => /coordinator|pm/.test(r)) && String(u.email).toLowerCase() !== f.assignee && /\.demo@/.test(u.email) === demo)
        .map((u) => ({ u, e: String(u.email).toLowerCase(), pc: Math.round((loadOf(String(u.email).toLowerCase()) + hrs) / cap * 100) })).filter((x) => x.pc < 85).sort((a, b) => a.pc - b.pc).slice(0, 3);
        return alt.length ? `<div class="roomtip" dir="ltr"><span>💡 Has room for it:</span>${alt.map((x) => `<button type="button" class="chip" data-alt="${esc(x.e)}">${esc(cleanName(x.u.name))} <b>→ ${x.pc}%</b></button>`).join('')}</div>` : ''; })() : ''}
      <button class="btn dark" type="button" id="fSave" style="min-height:48px">Add task</button>`;
    const bind = (id, k) => { const el = dlg.querySelector(id); if (el) el.oninput = el.onchange = () => { f[k] = el.value; if (k === 'assignee' || k === 'hours' || k === 'proj') draw(dlg, close); }; };
    bind('#fTitle', 'title'); bind('#fHours', 'hours'); bind('#fTaskDate', 'taskDate'); bind('#fDue', 'due'); bind('#fReason', 'reason'); bind('#fWho', 'assignee');
    dlg.querySelectorAll('[data-alt]').forEach((b) => (b.onclick = () => { f.assignee = b.dataset.alt; draw(dlg, close); }));
    bind('#fDesc', 'desc'); bind('#fLink', 'link'); bind('#fProj', 'proj');
    dlg.querySelectorAll('[data-fold]').forEach((b) => (b.onclick = () => { const k = b.dataset.fold; f.open[k] = !f.open[k]; draw(dlg, close); if (f.open[k]) { const t = dlg.querySelector(k === 'desc' ? '#fDesc' : '#fLink'); if (t) t.focus(); } }));
    bindSuggest(dlg, f, s, () => draw(dlg, close));
    dlg.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { f.att.splice(Number(b.dataset.rm), 1); draw(dlg, close); }));
    const addLink = dlg.querySelector('#fAddLink');
    if (addLink) addLink.onclick = () => {
      const url = f.link.trim(); if (!/^https:\/\//.test(url)) return toast('Paste a full link that starts with https://');
      const nm = /spreadsheets/.test(url) ? 'Google Sheet' : /document/.test(url) ? 'Google Doc' : /presentation/.test(url) ? 'Google Slides' : /drive\.google/.test(url) ? 'Drive file' : url.replace(/^https:\/\/(www\.)?/, '').split('/')[0];
      f.att.push({ type: 'link', name: nm, url, access: f.access }); f.link = ''; draw(dlg, close);
      if (f.assignee && isDriveLink(url)) ensureEditors([{ type: 'link', name: nm, url }], f.assignee);
      else if (!isDriveLink(url) || !f.assignee) linkReminder(f.access);
    };
    dlg.querySelectorAll('[data-acc]').forEach((b) => (b.onclick = () => { f.access = b.dataset.acc; draw(dlg, close); }));
    const file = dlg.querySelector('#fFile');
    if (file) file.onchange = (e) => {
      const fl = e.target.files[0]; if (!fl) return;
      if (fl.size > 10 * 1024 * 1024) return toast('Files up to 10 MB');
      const rd = new FileReader();
      rd.onload = async () => {
        f.uploading = true; draw(dlg, close);
        const payload = { name: fl.name, mime: fl.type, base64: String(rd.result).split(',')[1], access: f.access, shareWith: f.assignee ? [f.assignee] : [] };
        try { f.att.push(await driveUploadWithConsent(payload)); toast(fl.name + ' · shared (' + (f.access === 'edit' ? 'can edit' : 'view only') + ')'); }
        catch (err) { toast(err.message === 'needs_drive' ? 'Drive access is needed to upload files.' : 'Upload failed: ' + (err.message || err)); }
        f.uploading = false; draw(dlg, close);
      };
      rd.readAsDataURL(fl);
    };
    dlg.querySelectorAll('[data-size]').forEach((b) => (b.onclick = () => { f.size = b.dataset.size; f.hours = ''; draw(dlg, close); }));
    bindMatrix(dlg, f, 'fPrio', () => ({ title: f.title, desc: f.desc, due: f.due, hours: hrs, project: f.proj ? projectLabel(f.proj) : '' }));
    dlg.querySelector('#fSave').onclick = async () => {
      if (!f.proj) return toast('Choose the project');
      if (!String(f.title).trim() || !f.assignee) return toast('Add a task name and choose who does it');
      if (!f.taskDate) return toast('Pick the task date · حدد تاريخ التاسك');
      if (!f.due) return toast('Pick a due date · حدد آخر ميعاد للتسليم');
      if (f.uploading) return toast('Wait for the upload to finish');
      if (!(await guard(dlg, hrs, close))) return;
      close();
      if (!PRIO[f.priority]) { const [r] = await mxClassify([{ title: f.title, desc: f.desc, due: f.due, hours: hrs, project: projectLabel(f.proj) }]); f.priority = r.q; }
      await ensureEditors(f.att, f.assignee);
      await call('createTask', { projectId: f.proj, title: String(f.title).trim(), size: f.size, hours: f.hours || '', estimateReason: f.reason, assignee: f.assignee, taskDate: f.taskDate, due: f.due, desc: String(f.desc).trim(), attachments: f.att, priority: f.priority });
      toast('Task added'); await refresh();
    };
  };
  modal(`<h2>${f.pick ? 'Assign a task' : 'New task · ' + esc(projectLabel(f.proj))}</h2><div class="stack" id="addBody"></div>`, draw);
}

/* ---------- DEPARTMENT / TEAM LOAD ---------- */
function renderDepartment() {
  const head = has('head');
  $('#titlebar').innerHTML = `<div><p>${head ? 'Everyone in the PMO' : 'People on your projects'} · week of ${esc(fmtDate(S.data.week))}</p><h1>${head ? 'PMO department' : 'Team load'}</h1></div>
    <div class="row" style="gap:8px">${head && !isMgmt() ? '<button class="btn light" type="button" id="btnAssign">+ Assign task</button>' : ''}<div class="seg">${[['week', 'This week'], ['month', 'Last 4 weeks']].map(([k, l]) => `<button type="button" class="${S.dashPeriod === k ? 'on' : ''}" data-period="${k}">${l}</button>`).join('')}</div></div>`;
  const ba = $('#btnAssign'); if (ba) ba.onclick = () => openAddTask({ pickProject: true });
  $('#titlebar').querySelectorAll('[data-period]').forEach((b) => (b.onclick = () => { S.dashPeriod = b.dataset.period; render(); }));
  if (!S.dash) {
    $('#view').innerHTML = `<div class="card empty">${S.dashFailed ? 'Google is slow to answer right now — trying again… <button class="btn small" type="button" id="dashRetry">Try now</button>' : '<span class="loaddots">Loading the team</span>'}</div>`;
    const r = $('#dashRetry'); if (r) r.onclick = () => { S.dashFailed = false; render(); };
    if (S.dashFailed) { clearTimeout(S.dashT); S.dashT = setTimeout(() => { if (S.view === 'department' && !S.dash) { S.dashFailed = false; render(); } }, 6000); }
    else loadDash().then(() => { if (S.view === 'department') render(); });
    return;
  }
  if (S.dashStale && !S.dashP) loadDash().then(() => { if (S.view === 'department') render(); });

  const canSeePMs = has('head') || has('superadmin');
  const all = canSeePMs ? S.dash.people : S.dash.people.filter((p) => !p.roles.includes('pm') && p.roles.includes('coordinator'));
  const pms = all.filter((p) => p.roles.includes('pm'));
  const cos = all.filter((p) => !p.roles.includes('pm') && p.roles.includes('coordinator'));
  const both = pms.filter((p) => p.roles.includes('coordinator')).map((p) => p.name.split(' ')[0]);
  const shown = !canSeePMs ? cos : S.dashGroup === 'pm' ? pms : S.dashGroup === 'co' ? cos : pms.concat(cos);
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

  // under pressure for a while: over a full week two or more weeks in a row (this week included)
  const streakOf = (p) => { let n = 0; for (let i = p.weeks.length - 1; i >= 0 && p.weeks[i].pct > 100; i--) n++; return n; };
  const long = all.map((p) => ({ p, n: streakOf(p) })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n || b.p.weeks[b.p.weeks.length - 1].pct - a.p.weeks[a.p.weeks.length - 1].pct);
  const longCard = long.length ? `<section class="card stack streak"><div class="between"><div><h3 style="margin:0">Under pressure for a while</h3><span class="muted" style="font-size:13px" dir="rtl">مضغوطين أسبوعين أو أكتر ورا بعض · مش الأسبوع ده بس</span></div><span class="pill" style="background:var(--over-bg,#FBE3DE);color:var(--over-t)">${long.length} ${long.length === 1 ? 'person' : 'people'}</span></div>
      <div class="streaks">${long.map(({ p, n }) => `<button type="button" class="streakrow" data-profile="${esc(p.email)}">${avatar(p, 'sm')}<span class="sn">${esc(cleanName(p.name))}</span>
        <span class="sw">${p.weeks.map((w) => `<i title="${esc(fmtDate(w.week))} · ${w.pct}%" style="height:${Math.max(4, Math.min(w.pct, 140) / 140 * 30)}px;background:${w.pct > 100 ? 'var(--over-t)' : w.pct >= 85 ? 'var(--work-t)' : 'var(--line-2, #C9C6BC)'}"></i>`).join('')}</span>
        <b class="sx">${n === p.weeks.length ? n + '+' : n} weeks</b><span class="muted sp">${p.weeks[p.weeks.length - 1].pct}% now</span></button>`).join('')}</div></section>` : '';

  $('#view').innerHTML = `
    ${longCard}
    <div class="grid g4">
      <div class="card float ${tone(avg)}"><span class="label">Average load · ${S.dashGroup === 'pm' ? 'managers' : S.dashGroup === 'co' ? 'coordinators' : 'everyone'}</span><div class="big tone-t" style="margin-top:8px">${avg}%</div><div style="font-size:13px;color:var(--ink-2)">${avgH} h per person of ${wk ? cap : cap * 4} h</div></div>
      <div class="card float"><span class="label">Over capacity</span><div class="big" style="margin-top:8px${over ? ';color:var(--over-t)' : ''}">${over}<span style="font-size:18px;color:var(--ink-2)"> / ${shown.length}</span></div><div style="font-size:13px;color:var(--ink-2)">people above their hours</div></div>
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
  const pmBtn = $('#projMarsad'); if (pmBtn) pmBtn.onclick = openMarsadApp;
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


function marsadAllowed(m) {
  if (has('head')) return true;
  const ids = (S.data && S.data.managedProjectIds || []).map(String);
  if (!ids.length) return true; // coordinators see general dashboard
  const myNames = (S.data.projects || []).filter((p) => ids.includes(String(p.id))).map((p) => (p.name + ' ' + (p.parent ? projectBy(p.parent).name : '')).toLowerCase());
  const mn = String((m && m.name) || '').toLowerCase();
  const iotLand = (x) => (/\buae\b/.test(x) ? 'uae' : 'eg'); // Egypt AI & IoT and UAE AI & IoT are separate projects with separate managers
  if (/iot/.test(mn) && myNames.some((n) => /iot/.test(n) && iotLand(n) === iotLand(mn))) return true;
  const spRegion = (x) => (/north africa/.test(x) ? 'na' : /west asia/.test(x) ? 'wa' : '');
  if (/seaperch/.test(mn) && myNames.some((n) => /seaperch/.test(n) && (!spRegion(n) || !spRegion(mn) || spRegion(n) === spRegion(mn)))) return true;
  if (/fanni|fanny/.test(mn) && myNames.some((n) => /fann/.test(n))) return true;
  if (/hackathon/.test(mn) && myNames.some((n) => /hackathon/.test(n))) return true;
  if (/minesweeper|metal/.test(mn) && myNames.some((n) => /ground robotics|minesweeper|metal/.test(n))) return true;
  if (/safe ai/.test(mn) && myNames.some((n) => /safe ai/.test(n))) return true;
  if (/deep tech/.test(mn) && myNames.some((n) => /deep tech/.test(n))) return true;
  return myNames.some((n) => mn.includes(n) || n.includes(mn));
}
function marsadForProject(pr) {
  const list = (S.marsad && S.marsad.projects) || [];
  const nm = String((pr && pr.name) || '').toLowerCase().replace(/s$/, '');
  if (!nm) return null;
  return list.find((m) => !m.error && (m.name.toLowerCase().includes(nm) || nm.includes(m.name.toLowerCase().replace(/s$/, '')))) || null;
}
// Robotics competitions count a team once it has paid (as MARSAD does); idea competitions count every registration.
function marsadPaidBased(p) { return /^(seaperch|minesweepers|metal-monsters)/i.test(String(p.id || '')) || /seaperch|minesweeper|metal monster/i.test(String(p.name || '')); }
function renderNumbers() {
  const upd = S.marsad && S.marsad.updated ? new Date(S.marsad.updated) : null;
  const updTxt = upd && !isNaN(upd) ? ' · updated ' + upd.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  $('#titlebar').innerHTML = `<div><p>Live overview from MARSAD · main competitions${updTxt}</p><h1>Dashboard &amp; numbers</h1></div>
    <div class="row" style="gap:8px"><button class="btn ghostlight" type="button" id="numRefresh">Refresh</button><button class="btn light" type="button" id="numMore">Open more numbers ↗</button></div>`;
  $('#numRefresh').onclick = () => { S.marsad = null; loadMarsad(true); };
  $('#numMore').onclick = openMarsadApp;
  if (!S.marsad && !S.marsadP) {
    $('#view').innerHTML = '<div class="card empty"><span class="loaddots">Loading MARSAD numbers</span></div>';
    loadMarsad(false);
    return;
  }
  if (!S.marsad) { $('#view').innerHTML = '<div class="card empty"><span class="loaddots">Loading MARSAD numbers</span></div>'; return; }
  if (!S.marsad.configured) {
    $('#view').innerHTML = `<div class="card empty">MARSAD link is not configured on the backend yet.<span class="ar" dir="rtl">أضف MARSAD_API_URL في إعدادات Apps Script عشان الأرقام تظهر هنا تلقائي.</span>
      <div style="margin-top:12px"><button class="btn dark" type="button" id="numDl">Download MARSAD</button></div></div>`;
    const b = $('#numDl'); if (b) b.onclick = () => marsadDownloadModal();
    return;
  }
  if (S.marsad.error) {
    $('#view').innerHTML = `<div class="card empty">Could not read MARSAD right now: ${esc(S.marsad.error)}<span class="ar" dir="rtl">تأكد من تسجيل الدخول أو جرّب Refresh.</span></div>`;
    return;
  }
  const list = (S.marsad.projects || []).filter(marsadAllowed);
  if (!list.length) { $('#view').innerHTML = '<div class="card empty">No open MARSAD projects assigned to you right now.</div>'; return; }
  $('#view').innerHTML = `
    <div class="num-grid">${list.map((p) => {
      if (p.error) return `<article class="card lift num-card"><div class="between"><b>${esc(p.name)}</b><span class="pill">Paused</span></div><p class="muted" style="margin:8px 0 0;font-size:12.5px">Data unavailable right now.</p></article>`;
      // status as MARSAD shows it (Dec 25); an older MARSAD without a status shows none rather than a guess
      const st = numStatus(p);
      const paidB = marsadPaidBased(p);
      return `<article class="card lift num-card">
        <div class="between"><b style="font-size:16px">${esc(p.name)}</b>${st ? `<span class="pill"${st.live ? ' style="background:var(--calm-bg);color:var(--calm-t)"' : ''}>${esc(st.label)}</span>` : ''}</div>
        <div class="row" style="align-items:baseline;gap:10px;margin:12px 0 8px"><span class="mono" style="font-size:32px;font-weight:800">${p.teams}</span><span class="muted" style="font-size:13px">${paidB ? 'paid teams' : 'registered teams'}${p.weekNew && (!st || st.live) ? ` · ${p.weekNew} new team${p.weekNew === 1 ? '' : 's'} this week` : ''}</span></div>
        <div class="num-stats">
          <div><span>Girls among members</span><b>${p.girlsPct == null ? '—' : p.girlsPct + '%'}</b></div>
          <div><span>Members in teams</span><b>${p.people || '—'}</b></div>
          ${paidB ? `<div><span>Teams registered, not paid yet</span><b>${p.pending || 0}</b></div>` : ''}
        </div>
      </article>`;
    }).join('')}</div>
    <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">
      <div><b>Want kits, filtration, tracks, and team contacts?</b><div class="muted" style="font-size:13px">Open MARSAD for full details, or ask Pulse Voice anytime.</div></div>
      <button class="btn dark" type="button" id="numMore2">Open more numbers ↗</button>
    </div>`;
  const m2 = $('#numMore2'); if (m2) m2.onclick = openMarsadApp;
}
function numStatus(p) {
  const k = String(p.status || '');
  if (k === 'live') return { label: 'Open', live: true };
  if (k === 'soon') { const d = p.opens ? new Date(String(p.opens).slice(0, 10) + 'T00:00:00') : null; return { label: d && !isNaN(d) ? 'Opens ' + d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'Opens soon' }; }
  if (k === 'closed' || k === 'done') return { label: p.teams ? 'Last edition' : 'Closed' };
  return null;
}
async function loadMarsad(fresh) {
  if (!fresh && !S.marsad) {
    try { const c = JSON.parse(localStorage.getItem('gp_marsad') || 'null'); if (c && c.configured && c.projects) S.marsad = c; } catch (e) {}
  }
  if (S.marsadP) return S.marsadP;
  S.marsadP = api('marsadSummary', { fresh: !!fresh }).then((r) => {
    S.marsad = r;
    if (r && r.configured) { try { localStorage.setItem('gp_marsad', JSON.stringify(r)); } catch (e) {} }
    if (S.view === 'numbers' || S.view === 'project') render();
  }).catch((e) => {
    if (!S.marsad) S.marsad = { configured: true, error: (e && e.message) || 'connection_error', projects: [] };
    if (S.view === 'numbers' || S.view === 'project') render();
  }).finally(() => { S.marsadP = null; });
  return S.marsadP;
}
async function openMarsadApp() {
  if (window.pulse && window.pulse.openMarsad) {
    try {
      const r = await window.pulse.openMarsad();
      if (r && r.installed) return toast('Opening MARSAD…');
      return marsadDownloadModal(r);
    } catch (e) { /* fall through */ }
  }
  marsadDownloadModal();
}
function marsadDownloadModal(urls) {
  const u = urls || { win: 'https://github.com/ahmedemad-ui/MARSAD-downloads/releases/latest/download/MARSAD-Setup.exe', mac: 'https://github.com/ahmedemad-ui/MARSAD-downloads/releases/latest/download/MARSAD-mac.dmg', releases: 'https://github.com/ahmedemad-ui/MARSAD-downloads/releases' };
  modal(`<div class="stack" style="gap:12px">
    <h2 style="margin:0">لسه محمّلتش مرصاد؟ مستني إيه يا بطل! 🚀</h2>
    <p class="muted" style="margin:0;line-height:1.6" dir="rtl">أبلكيشن <b>MARSAD</b> مش متثبت على الجهاز ده. نزّله دلوقتي عشان تشوف كل تفاصيل التسجيل، الفلترة، الكيتات، والمحافظات في ثانية!</p>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <a class="btn dark" href="${esc(u.win)}" target="_blank" rel="noopener">Download for Windows</a>
      <a class="btn light" href="${esc(u.mac)}" target="_blank" rel="noopener">Download for Mac</a>
      <a class="btn" href="${esc(u.releases)}" target="_blank" rel="noopener">All releases (incl. Android)</a>
    </div>
  </div>`);
}

/* ---------- PERSON PROFILE (from Department / Team load) ---------- */
function openProfile(email) {
  S.person = email;
  S.profiles = S.profiles || {};
  go('person');
  // fill in (or refresh) quietly; the page shows what we already have right away
  call('reportData', { scope: 'person', target: email, weeks: 4, noLog: true })
    .then((d) => { S.profiles[email] = d; if (S.view === 'person' && S.person === email) render(); })
    .catch(() => {});
}
function renderPerson() {
  const email = S.person; const d = (S.profiles || {})[email];
  const base = (S.dash && S.dash.people.find((x) => x.email === email)) || (d && d.people[0]);
  const u = base || userBy(email);
  const roles = (base && base.roles) || [];
  const roleTxt = roleTitle(base || { roles, title: u.title });
  const canAssign = has('head') || has('pm');
  $('#titlebar').innerHTML = `<div class="row" style="gap:14px">${avatar(u, 'lg')}<div><p>${esc(roleTxt)} · last 4 weeks</p><h1>${esc(u.name || email)}</h1></div></div>
    <div class="row" style="gap:8px">${canAssign ? '<button class="btn light" type="button" id="pAssign">+ Assign task</button>' : ''}<button class="btn ghostlight" type="button" id="pReport">PDF report</button></div>`;
  const pa = $('#pAssign'); if (pa) pa.onclick = () => openAddTask({ pickProject: true, assignee: email });
  $('#pReport').onclick = () => { S.report.scope = 'person'; S.report.targets = [email]; S.report.preview = null; go('reports'); };
  if (!base || !d) { $('#view').innerHTML = '<div class="card empty">Loading the profile…</div>'; if (!base) return; }
  const st = S.data.settings; const cap = st.hoursPerDay * st.workDays;
  const W = base.weeks; const now = W[W.length - 1];
  const avg = Math.round(W.reduce((a, x) => a + x.pct, 0) / W.length);
  const t = tone(now.pct);
  const word = now.pct > 100 ? 'Stretched' : now.pct >= 90 ? 'Full' : now.pct >= 70 ? 'Steady' : 'Has room';
  if (!d) { $('#view').innerHTML = `<div class="card float ${t}"><span class="label">This week</span><div class="big tone-t">${now.pct}%</div></div><div class="card empty">Loading tasks…</div>`; return; }
  const pname = (id) => { const p = d.projects.find((x) => String(x.id) === String(id)); if (!p) return ''; const par = p.parent && d.projects.find((x) => String(x.id) === String(p.parent)); return par ? par.name + ' · ' + p.name : p.name; };
  const tasks = d.tasks;
  const done = tasks.filter((x) => x.status === 'done' || x.status === 'longer');
  const longer = done.filter((x) => x.status === 'longer' || Number(x.actualHours) > Number(x.hours));
  const stuck = tasks.filter((x) => x.status === 'notdone');
  const open = tasks.filter((x) => x.status === 'open');
  const onPlan = done.length ? Math.round((done.length - longer.length) / done.length * 100) : null;
  const doneH = r1(done.reduce((a, x) => a + (Number(x.actualHours || x.hours) || 0), 0));
  const doneIU = r1(done.reduce((a, x) => a + impactUnits(x), 0));
  const projH = {}; done.forEach((x) => { const k = pname(x.projectId) || 'Other'; projH[k] = (projH[k] || 0) + (Number(x.actualHours || x.hours) || 0); });
  const topProj = Object.keys(projH).sort((a, b) => projH[b] - projH[a]);
  const meet = W.reduce((a, x) => a + x.meetings, 0); const tot = W.reduce((a, x) => a + x.total, 0) || 1;
  const reasons = {}; longer.forEach((x) => { const k = x.reason || 'Other'; reasons[k] = (reasons[k] || 0) + 1; });
  const topReason = Object.keys(reasons).sort((a, b) => reasons[b] - reasons[a])[0];
  const first = (u.name || '').split(' ')[0];
  // plain-language summary
  const summary = `${esc(first)} closed <b>${done.length} task${done.length === 1 ? '' : 's'}</b> (${doneIU} IU ${iuTip()} · ${doneH} h) in the last 4 weeks${topProj.length ? ', mostly on <b>' + esc(topProj.slice(0, 2).join(' and ')) + '</b>' : ''}. This week ${esc(first)} is at <b>${now.pct}%</b> — ${word.toLowerCase()}.${stuck.length ? ` ${stuck.length} task${stuck.length > 1 ? 's are' : ' is'} stuck.` : ''}`;
  // coaching points: neutral, practical
  const coach = []; const good = [];
  if (longer.length >= 2 && onPlan !== null && onPlan < 70) coach.push(['Estimates', `${longer.length} of ${done.length} tasks took longer than planned. Sit together on sizing — the planned hours may be too small for this kind of work.`]);
  if (topReason && longer.length >= 2) coach.push(['Delays', `Most delays came from <b>${esc(topReason.toLowerCase())}</b>. ${/partner|team/i.test(topReason) ? 'That is outside their hands — help with follow-up and escalation.' : 'Worth a short talk on how to avoid it next time.'}`]);
  if (stuck.length >= 2) coach.push(['Unblock', `${stuck.length} tasks are stuck (${esc([...new Set(stuck.map((x) => x.reason).filter(Boolean))].join(', ') || 'no reason')}). A quick check-in could get them moving.`]);
  const two = W.length >= 2 && W[W.length - 1].pct > 100 && W[W.length - 2].pct > 100;
  if (two) coach.push(['Workload', 'Above capacity two weeks running. Move a task or push a deadline before it turns into burnout.']);
  if (meet / tot >= 0.3) coach.push(['Focus time', `Meetings took ${Math.round(meet / tot * 100)}% of the time. Protect a few meeting-free blocks.`]);
  if (avg < 60 && !two) coach.push(['Room to grow', `Average load is ${avg}%. Good moment to give a bigger task or a new responsibility.`]);
  if (onPlan !== null && onPlan >= 80 && done.length >= 3) good.push(`Delivers on plan — ${onPlan}% of tasks finished in the planned time.`);
  if (done.some((x) => x.size === 'veryLarge' || x.size === 'grandDay')) good.push('Closed big pieces of work: ' + esc(done.filter((x) => x.size === 'veryLarge' || x.size === 'grandDay').slice(0, 2).map((x) => x.title).join(', ')) + '.');
  if (!stuck.length && open.length <= 3) good.push('Nothing stuck right now.');
  const list = (arr, fn, empty) => arr.length ? arr.map(fn).join('') : `<p class="muted" style="margin:0">${empty}</p>`;
  const trow = (x, right) => `<div class="prow"><span class="sgbar" style="background:${sizeColor[x.size] || '#B9B6AD'}"></span><div style="flex:1;min-width:0"><div style="font-weight:600">${esc(x.title)}</div><div class="muted" style="font-size:12px">${esc(pname(x.projectId))} · ${r1(impactUnits(x))} IU · ${esc(sensOf(x).label)}</div></div>${right}</div>`;
  $('#view').innerHTML = `
    <div class="grid g4">
      <div class="card float ${t}"><span class="label">This week</span><div class="big tone-t" style="margin-top:6px">${now.pct}%</div><div style="font-size:13px;color:var(--ink-2)">${r1(now.total)} of ${now.capacity || cap} h · ${word}</div></div>
      <div class="card float"><span class="label">4-week average</span><div class="big" style="margin-top:6px">${avg}%</div><div class="weeks" style="margin-top:6px">${W.map((x) => `<div><div class="col"><span class="${tone(x.pct)} tone-c" style="height:${Math.min(x.pct / 115 * 100, 100)}%"></span></div>${esc(fmtShort(x.week))}</div>`).join('')}</div></div>
      <div class="card float"><span class="label">Delivered on plan</span><div class="big" style="margin-top:6px">${onPlan === null ? '—' : onPlan + '%'}</div><div style="font-size:13px;color:var(--ink-2)">${longer.length} of ${done.length} took longer</div></div>
      <div class="card float"><span class="label">Right now</span><div class="big" style="margin-top:6px">${open.length}<span style="font-size:18px;color:var(--ink-2)"> open</span></div><div style="font-size:13px;color:${stuck.length ? 'var(--over-t)' : 'var(--ink-2)'}">${stuck.length} stuck</div></div>
    </div>
    <section class="card stack" style="gap:8px"><span class="label">Summary</span><p style="margin:0;font-size:17px;line-height:1.55">${summary}</p></section>
    <div class="grid g2" style="align-items:start">
      <section class="card stack coach"><h3>Coaching points</h3>
        ${coach.length ? coach.map(([k, v]) => `<div class="cpt"><span class="pill">${k}</span><p>${v}</p></div>`).join('') : '<p class="muted" style="margin:0">Nothing needs coaching right now. 👌</p>'}
        ${good.length ? `<h3 style="margin-top:6px">Going well</h3>${good.map((g) => `<div class="cpt good"><span aria-hidden="true">✓</span><p>${g}</p></div>`).join('')}` : ''}
      </section>
      <section class="card stack"><h3>Took longer</h3>
        ${list(longer, (x) => trow(x, `<div style="text-align:right"><b class="mono" style="color:var(--work-t)">${r1(x.hours)} → ${r1(x.actualHours || x.hours)} h</b><div class="muted" style="font-size:12px">${esc(x.reason || '')}</div></div>`), 'Everything finished in the planned time.')}
      </section>
    </div>
    <div class="grid g2" style="align-items:start">
      <section class="card stack"><h3>Stuck &amp; open</h3>
        ${list(stuck, (x) => trow(x, `<span class="pill" style="background:var(--over-bg);color:#8E2B1B">Stuck · ${esc(x.reason || '')}</span>`), '')}
        ${list(open, (x) => trow(x, `<b class="mono">${r1(x.hours)} h</b>`), stuck.length ? '' : 'Nothing open.')}
      </section>
      <section class="card stack"><h3>Done</h3>
        ${list(done.slice().sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt))).slice(0, 12), (x) => trow(x, `<b class="mono">${r1(x.actualHours || x.hours)} h</b>`), 'No finished tasks in the last 4 weeks.')}
      </section>
    </div>`;
}

// Remove a task for good (the PM of its project, whoever made it, or the super admin). Asks once, then it leaves every list and the load.
function deleteTaskAsk(id) {
  const t = (S.data.managedTasks || []).concat(S.data.myTasks || []).find((x) => x.id === id); if (!t) return;
  const who = cleanName((userBy(t.assignee) || {}).name || t.assignee);
  modal(`<h2>Delete this task?</h2>
    <p style="margin:6px 0 2px"><b dir="auto">${esc(t.title)}</b></p>
    <p class="muted" style="margin:0 0 14px">${esc(who)} · ${esc(projectLabel(t.projectId))}${t.status === 'done' ? ' · its hours leave the load' : ''}</p>
    <p class="muted" dir="rtl" style="margin:0 0 16px">التاسك هتختفي من القوايم ومن الـ load (بتفضل في الشيت كتاريخ).</p>
    <div class="row" style="gap:8px;justify-content:flex-end"><button class="btn" type="button" data-close>Keep it · لأ</button><button class="btn dark" type="button" id="delGo">Delete · امسح</button></div>`, (dlg, close) => {
    dlg.querySelector('#delGo').onclick = async () => {
      close();
      const keep = { managed: S.data.managedTasks, my: S.data.myTasks };
      S.data.managedTasks = (S.data.managedTasks || []).filter((x) => x.id !== id); S.data.myTasks = (S.data.myTasks || []).filter((x) => x.id !== id); render();
      try { await api('setTaskStatus', { taskId: id, status: 'canceled_forever', reason: 'Deleted from the list' }); toast('Task deleted · اتمسحت'); S.dashStale = true; if (typeof loadDash === 'function') loadDash().catch(() => {}); }
      catch (e) { S.data.managedTasks = keep.managed; S.data.myTasks = keep.my; render(); toast('Could not delete: ' + String((e && e.message) || e)); }
    };
  });
}

/* ---------- PROJECT ACCESS (super admin) ---------- */
// Open any project for any project manager. On = full PM rights on it (and its tracks); off = taken back.
function isRealSuperAdmin() { return !S.viewAs && ((S.realMe || S.data.me).roles || []).includes('superadmin'); }
function openProjectAccess() {
  const mgrOf = (p) => String(p.managers || '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);
  const pms = (S.data.users || []).filter((u) => (u.roles || []).includes('pm')).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  // every project, open and closed (closed ones are not in S.data.projects), from the backend; until it answers, the open ones
  let list = null; let changed = false;
  const top = () => (list || (S.data.projects || []).map((p) => Object.assign({ active: true }, p))).filter((p) => !p.parent).sort((a, b) => (b.active - a.active) || String(a.name).localeCompare(String(b.name)));
  const dot = (p) => { const k = typeof pjKeyOf === 'function' ? pjKeyOf(p) : ''; return k ? `<i class="pjdot" style="background:${PJ_DOT[k]}" aria-hidden="true"></i>` : ''; };
  const kin = (id) => (list || S.data.projects || []).filter((x) => String(x.id) === String(id) || String(x.parent) === String(id));
  const draw = (dlg) => {
    dlg.querySelector('#paBody').innerHTML = top().map((p) => `<div class="stack paproj${p.active ? '' : ' closed'}" style="gap:6px;padding:10px 0;border-top:1px solid var(--line)">
      <div class="row" style="gap:10px;justify-content:space-between;align-items:center"><b>${dot(p)}${esc(p.name)}</b>
        <button type="button" class="pasw${p.active ? ' on' : ''}" role="switch" aria-checked="${p.active}" data-act="${esc(p.id)}" ${list ? '' : 'disabled'} title="${p.active ? 'Close the project · اقفل المشروع' : 'Open the project · افتح المشروع'}"><span class="knob" aria-hidden="true"></span><span class="t">${p.active ? 'Open' : 'Closed'}</span></button></div>
      ${p.active ? `<div class="chips">${pms.map((u) => `<button type="button" class="chip${mgrOf(p).includes(String(u.email).toLowerCase()) ? ' on' : ''}" data-pa="${esc(p.id)}" data-em="${esc(String(u.email).toLowerCase())}">${esc(cleanName(u.name))}</button>`).join('')}</div>`
        : '<span class="muted" style="font-size:12.5px" dir="rtl">مقفول: مستخبي من عند الكل، والتاسكات والتاريخ زي ما هما. افتحه يرجع كله.</span>'}</div>`).join('');
    dlg.querySelectorAll('[data-pa]').forEach((b) => (b.onclick = async () => {
      const id = b.dataset.pa; const em = b.dataset.em; const on = !b.classList.contains('on');
      const rows = kin(id).concat((S.data.projects || []).filter((x) => list && (String(x.id) === String(id) || String(x.parent) === String(id))));
      const keep = rows.map((x) => x.managers);
      rows.forEach((x) => { const m = mgrOf(x).filter((v) => v !== em); if (on) m.push(em); x.managers = m.join(', '); });
      draw(dlg);
      try { await api('setProjectManager', { projectId: id, email: em, on }); S.dashStale = true; toast(on ? 'Opened · اتفتحله' : 'Closed · اتقفل عليه'); }
      catch (e) { rows.forEach((x, i) => { x.managers = keep[i]; }); draw(dlg); toast('Could not save: ' + String((e && e.message) || e)); }
    }));
    dlg.querySelectorAll('[data-act]').forEach((b) => (b.onclick = async () => {
      const id = b.dataset.act; const p = list.find((x) => String(x.id) === String(id)); const on = !p.active;
      if (!on && !confirm(`Close ${p.name}? It is hidden from everyone until you open it again. Nothing is deleted.\nتقفل ${p.name}؟ هيستخبى من عند الكل لحد ما تفتحه تاني، ومفيش حاجة هتتمسح.`)) return;
      kin(id).forEach((x) => { x.active = on; }); draw(dlg);
      try { await api('setProjectActive', { projectId: id, on }); changed = true; S.dashStale = true; toast(on ? `${p.name} is open · اتفتح` : `${p.name} is closed · اتقفل`); }
      catch (e) { kin(id).forEach((x) => { x.active = !on; }); draw(dlg); toast('Could not save: ' + String((e && e.message) || e)); }
    }));
  };
  modal(`<h2>Project access</h2>
    <p class="muted" dir="rtl" style="margin:4px 0 8px">دوس على اسم مدير المشروع عشان تفتحله المشروع بكل صلاحياته، ودوسة تانية تقفله عليه. والسويتش اللي جنب كل مشروع بيفتح أو يقفل المشروع نفسه للكل.</p>
    <div id="paBody"></div>`, (dlg, close) => {
    draw(dlg);
    api('allProjects', {}).then((all) => { list = all; draw(dlg); }).catch((e) => toast('Could not load projects: ' + String((e && e.message) || e)));
    modal.onClose = () => { if (changed && typeof refresh === 'function') refresh(); }; // closed/opened projects show everywhere after the window closes
  });
}
