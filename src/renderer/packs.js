'use strict';
/* GIE Pulse — priorities, weekly packages (one label = a week of work), the load check before assigning, and editing a task. */

const PRIO = {
  urgent: { en: 'Urgent', ar: 'عاجل', c: '#C2412D', bg: '#FCE6E1', rank: 0 },
  high: { en: 'Important', ar: 'مهم', c: '#A8650B', bg: '#FBEFD9', rank: 1 },
  normal: { en: 'Normal', ar: 'عادي', c: '#5F6B68', bg: '#EEEDE7', rank: 2 }
};
const prioOf = (t) => PRIO[t && t.priority] ? t.priority : 'normal';
const prioChip = (t) => { const k = prioOf(t); if (k === 'normal') return ''; const p = PRIO[k]; return `<span class="prio" style="color:${p.c};background:${p.bg}"><i style="background:${p.c}"></i>${p.en} · <span dir="rtl">${p.ar}</span></span>`; };
const prioPicker = (val, id) => `<div class="stack" style="gap:6px"><span class="label">Priority</span><div class="chips" id="${id}">${Object.keys(PRIO).map((k) => `<button type="button" class="chip prio-chip${(val || 'normal') === k ? ' on' : ''}" data-prio="${k}" style="--pc:${PRIO[k].c}"><i></i>${PRIO[k].en} · <span dir="rtl">${PRIO[k].ar}</span></button>`).join('')}</div></div>`;
const nextWeekStart = (w) => { const d = new Date(w + 'T00:00:00'); d.setDate(d.getDate() + 7); return ymd(d); };
const thursdayOf = (w) => { const d = new Date(w + 'T00:00:00'); d.setDate(d.getDate() + 4); return ymd(d); };
const sizeFor = (h) => (h <= 1 ? 'easy' : h <= 3 ? 'medium' : h <= 6 ? 'hard' : 'veryLarge');

/* ---------- the load check: a clear popup when someone would reach 85%+ ---------- */
// Draws over the open dialog; resolves true (go ahead) or false (choose someone else).
function loadGuard(dlg, { email, hours, cap, loadOf, onPick }) {
  const now = loadOf(email); const before = Math.round(now / cap * 100); const after = Math.round((now + hours) / cap * 100);
  if (after < 85) return Promise.resolve(true);
  const name = cleanName(userBy(email).name);
  const room = (S.data.users || []).filter((u) => u.roles.some((r) => /coordinator|pm/.test(r)) && String(u.email).toLowerCase() !== email && !/\.demo@/.test(u.email) === !/\.demo@/.test(email))
    .map((u) => ({ u, pc: Math.round(loadOf(String(u.email).toLowerCase()) / cap * 100) })).filter((x) => Math.round((loadOf(String(x.u.email).toLowerCase()) + hours) / cap * 100) < 85)
    .sort((a, b) => a.pc - b.pc).slice(0, 3);
  return new Promise((resolve) => {
    const g = document.createElement('div'); g.className = 'guard';
    const over = after > 100;
    g.innerHTML = `<div class="guardcard ${over ? 'over' : 'near'}" role="alertdialog" aria-label="Load check">
      <div class="gtop"><span class="gico" aria-hidden="true">${over ? '⚠️' : '⏳'}</span><div><b>${esc(name)} ${over ? 'would go over a full week' : 'is getting close to a full week'}</b>
        <span dir="rtl">${over ? 'التاسك دي هتخليه فوق طاقته الأسبوع ده' : 'التاسك دي هتقربه من آخر طاقته الأسبوع ده'}</span></div></div>
      <div class="gbar"><div class="gnow" style="width:${Math.min(before, 130) / 1.3}%"></div><div class="gadd" style="left:${Math.min(before, 130) / 1.3}%;width:${Math.max(Math.min(after, 130) - Math.min(before, 130), 0) / 1.3}%"></div><span class="g100" style="left:${100 / 1.3}%"></span></div>
      <div class="gnums"><span>Now <b>${before}%</b></span><span>With this <b>${after}%</b> · +${r1(hours)} h</span></div>
      ${room.length ? `<div class="groom"><span class="label">Has room this week</span>${room.map((x) => `<button type="button" class="gpick" data-gp="${esc(String(x.u.email).toLowerCase())}">${avatar(x.u, 'sm')}<span>${esc(cleanName(x.u.name))}</span><b>${x.pc}%</b></button>`).join('')}</div>` : ''}
      <div class="row" style="justify-content:flex-end;gap:8px;margin-top:4px"><button class="btn" type="button" data-g="no">Choose someone else</button><button class="btn ${over ? 'danger' : 'dark'}" type="button" data-g="yes">Assign anyway</button></div></div>`;
    document.body.appendChild(g);
    const done = (v) => { g.remove(); resolve(v); };
    g.querySelector('[data-g="yes"]').onclick = () => done(true);
    g.querySelector('[data-g="no"]').onclick = () => done(false);
    g.querySelectorAll('[data-gp]').forEach((b) => (b.onclick = () => { onPick && onPick(b.dataset.gp); done(false); }));
  });
}

/* ---------- weekly package tab inside "Assign a task" ---------- */
function weeklyBody(f, s, opts) {
  const P = s.packs || {};
  const W = f.wk || (f.wk = { key: '', week: S.data.week, items: [], open: {} });
  if (!W.key) {
    return `<p class="muted" style="margin:0;font-size:13px">One label = the whole week's work on a project. The person opens the app once, sees the full list, and ticks things off. <span dir="rtl">ليبل واحد = شغل أسبوع كامل على مشروع.</span></p>
      <div class="packgrid">${Object.keys(P).map((k) => { const p = P[k]; const h = p.tasks.reduce((a, t) => a + Number(t[1]), 0); return `<button type="button" class="packpick" data-pk="${k}" style="--pk:${p.color}"><span class="pkdot"></span><b>${esc(p.name)}</b><span dir="rtl" class="ar">${esc(p.ar)}</span><small>${p.tasks.length} tasks · <b>${r1(h)} h</b></small></button>`; }).join('')}</div>`;
  }
  const p = P[W.key];
  const total = W.items.filter((x) => x.on).reduce((a, x) => a + (Number(x.hours) || 0), 0);
  return `<div class="packhead" style="--pk:${p.color}"><button type="button" class="btn link" id="wkBack" style="padding:0">← Labels</button><div><span class="pkdot"></span><b>${esc(p.name)}</b> <span dir="rtl" class="ar">· ${esc(p.ar)}</span></div><span class="pktotal"><b>${r1(total)}</b> h</span></div>
    ${opts.projectSelect}
    <div class="seg mini" role="tablist">${[[S.data.week, 'This week'], [nextWeekStart(S.data.week), 'Next week']].map(([w, l]) => `<button type="button" class="${W.week === w ? 'on' : ''}" data-wkw="${w}">${l} · ${esc(fmtDate(w))}</button>`).join('')}</div>
    <div class="packlist">${W.items.map((x, i) => `<div class="pkrow${x.on ? '' : ' off'}">
        <label class="pkcheck"><input type="checkbox" data-wi="${i}" ${x.on ? 'checked' : ''} aria-label="Include ${esc(x.title)}"><span></span></label>
        <div class="pkt"><input class="pktitle" data-wt="${i}" value="${esc(x.title)}" aria-label="Task name"><button type="button" class="pkdesc${W.open[i] ? ' open' : ''}" data-wo="${i}" dir="rtl">${esc(x.desc)}</button></div>
        <label class="pkh"><input type="number" min="0.5" max="40" step="0.5" data-wh="${i}" value="${esc(x.hours)}" aria-label="Hours"><span>h</span></label></div>`).join('')}
      <button type="button" class="btn link" id="wkAdd" style="align-self:flex-start">+ Add a task to this label</button></div>
    ${prioPicker(W.priority, 'wkPrio')}
    ${opts.assignSelect}
    <button class="btn dark" type="button" id="wkSave" style="min-height:48px">Assign the week · ${W.items.filter((x) => x.on).length} tasks · ${r1(total)} h</button>`;
}
function bindWeekly(dlg, f, s, redraw, save) {
  const W = f.wk;
  dlg.querySelectorAll('[data-pk]').forEach((b) => (b.onclick = () => { const p = s.packs[b.dataset.pk]; W.key = b.dataset.pk; W.items = p.tasks.map(([title, hours, desc]) => ({ title, hours, desc, on: true })); W.open = {}; redraw(); }));
  const back = dlg.querySelector('#wkBack'); if (back) back.onclick = () => { W.key = ''; redraw(); };
  dlg.querySelectorAll('[data-wkw]').forEach((b) => (b.onclick = () => { W.week = b.dataset.wkw; redraw(); }));
  dlg.querySelectorAll('[data-wi]').forEach((c) => (c.onchange = () => { W.items[Number(c.dataset.wi)].on = c.checked; redraw(); }));
  dlg.querySelectorAll('[data-wh]').forEach((c) => (c.onchange = () => { W.items[Number(c.dataset.wh)].hours = Math.max(Number(c.value) || 0.5, 0.5); redraw(); }));
  dlg.querySelectorAll('[data-wt]').forEach((c) => (c.oninput = () => { W.items[Number(c.dataset.wt)].title = c.value; }));
  dlg.querySelectorAll('[data-wo]').forEach((b) => (b.onclick = () => { const i = Number(b.dataset.wo); W.open[i] = !W.open[i]; b.classList.toggle('open'); }));
  const add = dlg.querySelector('#wkAdd'); if (add) add.onclick = () => { W.items.push({ title: '', hours: 1, desc: '', on: true }); redraw(); const ins = dlg.querySelectorAll('[data-wt]'); if (ins.length) ins[ins.length - 1].focus(); };
  const pr = dlg.querySelector('#wkPrio'); if (pr) pr.querySelectorAll('[data-prio]').forEach((b) => (b.onclick = () => { W.priority = b.dataset.prio; redraw(); }));
  const sv = dlg.querySelector('#wkSave'); if (sv) sv.onclick = save;
}
function packTasks(f, s) {
  const W = f.wk; const p = s.packs[W.key];
  return W.items.filter((x) => x.on && String(x.title).trim()).map((x) => ({ projectId: f.proj, title: String(x.title).trim(), size: sizeFor(Number(x.hours)), hours: Number(x.hours), assignee: f.assignee, due: thursdayOf(W.week), desc: x.desc || '', attachments: [], priority: W.priority || 'normal', pack: W.key, packWeek: W.week, estimateReason: '' })).concat([]).map((t) => Object.assign(t, { packName: p.name }));
}

/* ---------- a package in "My tasks": one card, a checklist ---------- */
function packCards(tasks) {
  const s = S.data.settings; const P = s.packs || {};
  const groups = {};
  tasks.forEach((t) => { const k = t.pack + '|' + t.packWeek + '|' + t.projectId; (groups[k] = groups[k] || []).push(t); });
  return Object.keys(groups).map((k) => {
    const list = groups[k]; const t0 = list[0]; const p = P[t0.pack] || { name: t0.pack, ar: '', color: '#5F6B68' };
    const done = list.filter((t) => t.status === 'done' || t.status === 'longer');
    const hrs = list.reduce((a, t) => a + Number(t.hours || 0), 0); const dh = done.reduce((a, t) => a + Number(t.actualHours || t.hours || 0), 0);
    const pct = hrs ? Math.round(dh / hrs * 100) : 0;
    const old = t0.packWeek && t0.packWeek < S.data.week && done.length < list.length;
    const pr = list.reduce((a, t) => (PRIO[prioOf(t)].rank < PRIO[a].rank ? prioOf(t) : a), 'normal');
    return `<article class="card lift packcard" style="--pk:${p.color}">
      <div class="pkband"><div><span class="pkdot"></span><b>${esc(p.name)}</b> <span dir="rtl" class="ar">· ${esc(p.ar)}</span></div><span class="pill">${esc(projectLabel(t0.projectId))}</span></div>
      <div class="between" style="margin:10px 0 6px"><span class="muted" style="font-size:12.5px">Week of ${esc(fmtDate(t0.packWeek))} · ${done.length} of ${list.length} done</span>${prioChip({ priority: pr })}</div>
      <div class="pkprog"><i style="width:${pct}%"></i></div>
      <div class="pkitems">${list.sort((a, b) => order(a) - order(b) || PRIO[prioOf(a)].rank - PRIO[prioOf(b)].rank).map((t) => { const ok = t.status === 'done' || t.status === 'longer'; return `<div class="pkitem${ok ? ' ok' : ''}${t.status === 'notdone' ? ' stuck' : ''}">
          <button type="button" class="pktick" data-act="${ok ? 'undo' : 'done'}" data-id="${esc(t.id)}" aria-label="${ok ? 'Mark as not done' : 'Mark as done'}: ${esc(t.title)}">${ok ? '✓' : ''}</button>
          <div class="pkt"><b>${esc(t.title)}</b>${t.desc ? `<p class="desc" dir="auto" tabindex="0">${esc(t.desc)}</p>` : ''}${t.status === 'notdone' ? `<span class="muted" style="font-size:12px;color:var(--over-t)">Waiting · ${esc(t.reason)}</span>` : ''}</div>
          <span class="mono pkhrs">${r1(t.hours)} h</span>
          ${!ok && t.status !== 'notdone' ? `<button type="button" class="btn link pkmore" data-act="not" data-id="${esc(t.id)}" title="Not done / waiting">…</button>` : ''}${canEdit(t) ? `<button type="button" class="btn link pkmore" data-edit="${esc(t.id)}" aria-label="Edit ${esc(t.title)}">✏️</button>` : ''}</div>`; }).join('')}</div>
      ${S.panel && list.some((t) => t.id === S.panel.id) ? taskCard(list.find((t) => t.id === S.panel.id)).replace(/^<article[^>]*>|<\/article>$/g, '') : ''}
      ${old ? `<div class="note pkold">From last week, ${list.length - done.length} still open. <button class="btn small dark" type="button" data-carry="${esc(t0.pack)}|${esc(t0.packWeek)}">Move to this week</button> <button class="btn small" type="button" data-drop="${esc(t0.pack)}|${esc(t0.packWeek)}">Not needed</button></div>` : ''}
      <div class="pkfoot"><span><b class="mono">${r1(dh)}</b> of ${r1(hrs)} h counted</span></div></article>`;
  }).join('');
}
function bindPacks(root) {
  root.querySelectorAll('[data-carry],[data-drop]').forEach((b) => (b.onclick = async () => {
    const [pack, packWeek] = (b.dataset.carry || b.dataset.drop).split('|');
    await call('carryPack', { pack, packWeek, drop: !!b.dataset.drop }); toast(b.dataset.drop ? 'Removed' : 'Moved to this week'); refresh();
  }));
  root.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => openEditTask(b.dataset.edit)));
}

/* ---------- editing a task after it was added ---------- */
function canEdit(t) { const me = S.data.me.email; return String(t.createdBy).toLowerCase() === me || (S.data.managedProjectIds || []).map(String).includes(String(t.projectId)); }
function openEditTask(id) {
  const all = (S.data.myTasks || []).concat(S.data.managedTasks || []);
  const t = all.find((x) => x.id === id); if (!t) return;
  const f = { title: t.title, hours: t.hours, due: t.due || '', desc: t.desc || '', priority: prioOf(t), projectId: String(t.projectId) };
  const leaf = S.data.projects.filter((p) => !S.data.projects.some((c) => String(c.parent) === String(p.id)));
  const draw = (dlg, close) => {
    dlg.querySelector('#edBody').innerHTML = `
      <label class="stack" style="gap:6px"><span class="label">Task</span><input class="field" id="eTitle" value="${esc(f.title)}"></label>
      <label class="stack" style="gap:6px"><span class="label">Project</span><select class="field" id="eProj">${leaf.map((p) => `<option value="${esc(p.id)}" ${f.projectId === String(p.id) ? 'selected' : ''}>${esc(projectLabel(p.id))}</option>`).join('')}</select></label>
      <div class="grid g2" style="gap:10px"><label class="stack" style="gap:6px"><span class="label">Hours</span><input class="field" id="eHours" type="number" min="0.25" step="0.25" value="${esc(f.hours)}"></label>
        <label class="stack" style="gap:6px"><span class="label">Due</span><input class="field" id="eDue" type="date" value="${esc(f.due)}"></label></div>
      ${prioPicker(f.priority, 'ePrio')}
      <label class="stack" style="gap:6px"><span class="label">Description</span><textarea class="field" id="eDesc" dir="auto" rows="3">${esc(f.desc)}</textarea></label>
      <div class="row" style="justify-content:flex-end"><button class="btn link" type="button" data-close>Cancel</button><button class="btn dark" type="button" id="eSave">Save changes</button></div>`;
    const bind = (sel, k) => { const el = dlg.querySelector(sel); if (el) el.oninput = el.onchange = () => { f[k] = el.value; }; };
    bind('#eTitle', 'title'); bind('#eProj', 'projectId'); bind('#eHours', 'hours'); bind('#eDue', 'due'); bind('#eDesc', 'desc');
    dlg.querySelectorAll('#ePrio [data-prio]').forEach((b) => (b.onclick = () => { f.priority = b.dataset.prio; draw(dlg, close); }));
    dlg.querySelector('[data-close]').onclick = close;
    dlg.querySelector('#eSave').onclick = async () => {
      if (!String(f.title).trim()) return toast('The task needs a name');
      close();
      Object.assign(t, { title: f.title.trim(), hours: Number(f.hours) || t.hours, due: f.due, desc: f.desc, priority: f.priority, projectId: f.projectId }); render();
      try { await call('updateTask', { taskId: id, title: f.title.trim(), hours: Number(f.hours), due: f.due, desc: f.desc, priority: f.priority, projectId: f.projectId }); toast('Task updated'); } catch (e) { refresh(); }
    };
  };
  modal(`<h2>Edit task</h2><div class="stack" id="edBody"></div>`, draw);
}
