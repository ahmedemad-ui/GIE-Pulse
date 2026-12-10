'use strict';
/* GIE Pulse — priorities, weekly packages (one label = a week of work), the load check before assigning, and editing a task. */

// Eisenhower matrix (the old Urgent / Important / Normal still read correctly: urgent → do, high/normal → plan)
const PRIO = {
  do: { en: 'Do first', ar: 'عاجل ومهم', c: '#C2412D', bg: '#FCE6E1', rank: 0 },
  quick: { en: 'Quick win', ar: 'عاجل · غير مهم', c: '#B26A0C', bg: '#FBEFD9', rank: 1 },
  plan: { en: 'Schedule', ar: 'مهم · غير عاجل', c: '#2E7D57', bg: '#E1F2E8', rank: 2 },
  later: { en: 'Later', ar: 'لاحقاً', c: '#66706D', bg: '#ECEBE5', rank: 3 }
};
const PRIO_OLD = { urgent: 'do', high: 'plan', normal: 'plan' };
const prioOf = (t) => { const p = t && t.priority; return PRIO[p] ? p : PRIO_OLD[p] || 'plan'; };
const prioChip = (t) => { const k = prioOf(t); const p = PRIO[k]; return `<span class="prio" style="color:${p.c};background:${p.bg}" title="${esc(typeof PRIO_HELP !== 'undefined' ? PRIO_HELP[k].what : '')}"><i style="background:${p.c}"></i><span dir="rtl">${p.ar}</span></span>`; };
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

/* ---------- task sizes: smallest to biggest, each with its colour; Grand day gets the fire ---------- */
function sizeChips(cur, s) {
  const list = Object.keys(s.sizes).map((k) => ({ k, h: Number(s.sizes[k]), label: sizeName[k] || k, sub: s.sizes[k] + ' IU · ' + s.sizes[k] + ' h', note: k === 'grandDay' ? 'event day' : '' }))
    .sort((a, b) => a.h - b.h);
  const top = list.reduce((a, x) => (x.h > a.h ? x : a), list[0]).k;
  return `<div class="sizes">${list.map((x) => `<button type="button" class="szchip sz-${x.k}${cur === x.k ? ' on' : ''}${x.k === top ? ' fire' : ''}" data-size="${x.k}" title="${x.note ? esc(x.note) : ''}">
      <span class="szname">${x.k === top ? '<span aria-hidden="true">🔥</span> ' : ''}${esc(x.label)}</span><span class="szh">${esc(x.sub)}</span>${x.note ? `<span class="sznote">${esc(x.note)}</span>` : ''}</button>`).join('')}</div>`;
}

/* ---------- suggested tasks inside the daily tab: the label tasks, one at a time ---------- */
function suggestBox(f, s) {
  const P = packsOf(s); const open = f.open.sugg; const og = f.open.group || '';
  return `<div class="fold sugg${open ? ' open' : ''}"><button type="button" class="foldhead" data-sugg="1"><span>Suggested tasks</span><small>pick one task from a label · اختار تاسك واحدة</small><i aria-hidden="true"></i></button>
    ${open ? `<div class="sgg">${Object.keys(P).map((k) => { const p = P[k]; return `<div class="sggroup${og === k ? ' open' : ''}" style="--pk:${p.color}"><button type="button" class="sgghead" data-sgg="${k}"><span class="pkdot"></span><b>${esc(p.name)}</b><span dir="rtl" class="ar">${esc(p.ar)}</span><small>${p.tasks.length}</small><i aria-hidden="true"></i></button>
      ${og === k ? p.tasks.map(([n, h, ar], i) => `<button type="button" class="sgtask" data-sgt="${k}|${i}"><span><b>${esc(n)}</b><span dir="rtl">${esc(ar)}</span></span><span class="sghrs">${r1(h)} IU</span></button>`).join('') : ''}</div>`; }).join('')}</div>` : ''}</div>`;
}
function bindSuggest(dlg, f, s, redraw) {
  const P = packsOf(s);
  dlg.querySelectorAll('[data-sugg]').forEach((b) => (b.onclick = () => { f.open.sugg = !f.open.sugg; redraw(); }));
  dlg.querySelectorAll('[data-sgg]').forEach((b) => (b.onclick = () => { f.open.group = f.open.group === b.dataset.sgg ? '' : b.dataset.sgg; redraw(); }));
  dlg.querySelectorAll('[data-sgt]').forEach((b) => (b.onclick = () => {
    const [k, i] = b.dataset.sgt.split('|'); const [n, h, ar] = P[k].tasks[Number(i)];
    Object.assign(f, { title: n, desc: ar, size: sizeFor(Number(h)), hours: Number(s.sizes[sizeFor(Number(h))]) === Number(h) ? '' : h });
    f.open.sugg = false; f.open.desc = true; redraw(); toast('“' + n + '” filled in — adjust anything you like');
  }));
}

/* ---------- weekly package tab: every label closed until you tap it ---------- */
function weeklyBody(f, s, opts) {
  const P = packsOf(s);
  const W = f.wk || (f.wk = { week: S.data.week, open: '', items: {}, priority: 'plan' });
  const itemsOf = (k) => W.items[k] || (W.items[k] = P[k].tasks.map(([title, hours, desc]) => ({ title, hours, desc, on: true })));
  const pOrder = ['do', 'quick', 'plan'];
  return `<p class="muted" style="margin:0;font-size:13px">One label = the whole week's work on a project. Assign it as it is, or open it to choose the tasks and hours. <span dir="rtl">ليبل واحد = شغل أسبوع كامل.</span></p>
    <div class="grid g2" style="gap:10px">${opts.projectSelect || `<div class="stack" style="gap:6px"><span class="label">Project</span><div class="field" style="display:flex;align-items:center">${esc(projectLabel(f.proj))}</div></div>`}${opts.assignSelect}</div>
    <div class="between" style="gap:10px;flex-wrap:wrap"><div class="seg mini" role="tablist">${[[S.data.week, 'This week'], [nextWeekStart(S.data.week), 'Next week']].map(([w, l]) => `<button type="button" class="${W.week === w ? 'on' : ''}" data-wkw="${w}">${l} · ${esc(fmtDate(w))}</button>`).join('')}</div>
      <div class="seg mini" role="group" aria-label="Package priority">${pOrder.map((k) => `<button type="button" class="${(W.priority || 'plan') === k ? 'on' : ''}" data-wkp="${k}" style="${(W.priority || 'plan') === k ? `color:${PRIO[k].c};font-weight:700` : ''}" dir="rtl">${esc(PRIO[k].ar)}</button>`).join('')}</div></div>
    <div class="labels">${Object.keys(P).map((k) => {
      const p = P[k]; const open = W.open === k; const items = itemsOf(k);
      const on = items.filter((x) => x.on && String(x.title).trim()); const h = on.reduce((a, x) => a + Number(x.hours || 0), 0);
      const changed = JSON.stringify(items.map((x) => [x.title, Number(x.hours), x.on])) !== JSON.stringify(p.tasks.map(([t, hh]) => [t, Number(hh), true]));
      return `<div class="lbl${open ? ' open' : ''}" style="--pk:${p.color}">
        <div class="lblhead"><button type="button" class="lbltoggle" data-wopen="${k}" aria-expanded="${open}"><span class="pkdot"></span><span class="lblname"><b>${esc(p.name)}</b><span dir="rtl" class="ar">${esc(p.ar)}</span></span><small>${on.length} tasks${changed ? ' · edited' : ''}</small><span class="lblh">${r1(h)} h</span><i aria-hidden="true"></i></button>
          <button type="button" class="btn small lbladd" data-wsave="${k}" title="Assign this label${changed ? ' with your changes' : ' as it is'}">Assign${changed ? '' : ' as is'}</button></div>
        ${open ? `<div class="packlist">${items.map((x, i) => `<div class="pkrow${x.on ? '' : ' off'}">
            <label class="pkcheck"><input type="checkbox" data-wi="${k}|${i}" ${x.on ? 'checked' : ''} aria-label="Include ${esc(x.title)}"><span></span></label>
            <div class="pkt"><input class="pktitle" data-wt="${k}|${i}" value="${esc(x.title)}" placeholder="Task name" aria-label="Task name"><button type="button" class="pkdesc" data-wo="1" dir="rtl">${esc(x.desc || '—')}</button></div>
            <label class="pkh"><input type="number" min="0.5" max="40" step="0.5" data-wh="${k}|${i}" value="${esc(x.hours)}" aria-label="Hours"><span>h</span></label></div>`).join('')}
          <div class="between" style="padding:6px"><button type="button" class="btn link" data-wadd="${k}">+ Add a task</button><button type="button" class="btn link" data-wreset="${k}">Reset</button></div></div>` : ''}
      </div>`; }).join('')}</div>`;
}
function bindWeekly(dlg, f, s, redraw, save) {
  const W = f.wk; const P = packsOf(s);
  const at = (v) => { const [k, i] = v.split('|'); return [k, Number(i)]; };
  dlg.querySelectorAll('[data-wopen]').forEach((b) => (b.onclick = () => { W.open = W.open === b.dataset.wopen ? '' : b.dataset.wopen; redraw(); }));
  dlg.querySelectorAll('[data-wkw]').forEach((b) => (b.onclick = () => { W.week = b.dataset.wkw; redraw(); }));
  dlg.querySelectorAll('[data-wkp]').forEach((b) => (b.onclick = () => { W.priority = b.dataset.wkp; redraw(); }));
  dlg.querySelectorAll('[data-wi]').forEach((c) => (c.onchange = () => { const [k, i] = at(c.dataset.wi); W.items[k][i].on = c.checked; redraw(); }));
  dlg.querySelectorAll('[data-wh]').forEach((c) => (c.onchange = () => { const [k, i] = at(c.dataset.wh); W.items[k][i].hours = Math.max(Number(c.value) || 0.5, 0.5); redraw(); }));
  dlg.querySelectorAll('[data-wt]').forEach((c) => { c.oninput = () => { const [k, i] = at(c.dataset.wt); W.items[k][i].title = c.value; }; c.onchange = () => redraw(); });
  dlg.querySelectorAll('[data-wo]').forEach((b) => (b.onclick = () => b.classList.toggle('open')));
  dlg.querySelectorAll('[data-wadd]').forEach((b) => (b.onclick = () => { const k = b.dataset.wadd; W.items[k].push({ title: '', hours: 1, desc: '', on: true }); redraw(); const ins = dlg.querySelectorAll(`[data-wt^="${k}|"]`); if (ins.length) ins[ins.length - 1].focus(); }));
  dlg.querySelectorAll('[data-wreset]').forEach((b) => (b.onclick = () => { delete W.items[b.dataset.wreset]; redraw(); }));
  dlg.querySelectorAll('[data-wsave]').forEach((b) => (b.onclick = () => save(b.dataset.wsave)));
}
function packTasks(f, s, key) {
  const W = f.wk;
  const pr = PRIO[W.priority] && W.priority !== 'later' ? W.priority : 'plan';
  return (W.items[key] || []).filter((x) => x.on && String(x.title).trim()).map((x) => ({ projectId: f.proj, title: String(x.title).trim(), size: sizeFor(Number(x.hours)), hours: Number(x.hours), assignee: f.assignee, due: thursdayOf(W.week), desc: x.desc || '', attachments: [], priority: pr, pack: key, packWeek: W.week, estimateReason: '' }));
}

/* ---------- a package in "My tasks": one card, a checklist ---------- */
function packCards(tasks) {
  const s = S.data.settings; const P = packsOf(s); const coOnly = isCoordinatorOnly();
  const groups = {};
  tasks.forEach((t) => { const k = t.pack + '|' + t.packWeek + '|' + t.projectId; (groups[k] = groups[k] || []).push(t); });
  return Object.keys(groups).map((k) => {
    const list = groups[k]; const t0 = list[0]; const p = P[t0.pack] || { name: t0.pack, ar: '', color: '#5F6B68' };
    const done = list.filter((t) => t.status === 'done' || t.status === 'longer');
    const hrs = list.reduce((a, t) => a + Number(t.hours || 0), 0); const dh = done.reduce((a, t) => a + Number(t.actualHours || t.hours || 0), 0);
    const iuAll = r1(list.reduce((a, t) => a + impactUnits(t), 0));
    const iuDone = r1(done.reduce((a, t) => a + impactUnits(t), 0));
    const pct = hrs ? Math.round(dh / hrs * 100) : 0;
    const old = t0.packWeek && t0.packWeek < S.data.week && done.length < list.length;
    const pr = list.reduce((a, t) => (PRIO[prioOf(t)].rank < PRIO[a].rank ? prioOf(t) : a), 'later');
    return `<article class="card lift packcard" style="--pk:${p.color}">
      <div class="pkband"><div><span class="pkdot"></span><b>${esc(p.name)}</b> <span dir="rtl" class="ar">· ${esc(p.ar)}</span></div><span class="pill">${typeof pjDot === 'function' ? pjDot(t0.projectId) : ''}${esc(projectLabel(t0.projectId))}</span></div>
      <div class="between" style="margin:10px 0 6px"><span class="muted" style="font-size:12.5px">Week of ${esc(fmtDate(t0.packWeek))} · ${done.length} of ${list.length} done</span>${prioChip({ priority: pr })}</div>
      <div class="pkprog"><i style="width:${pct}%"></i></div>
      <div class="pkitems">${list.sort((a, b) => order(a) - order(b) || PRIO[prioOf(a)].rank - PRIO[prioOf(b)].rank || String(a.due || '9999-12-31').localeCompare(String(b.due || '9999-12-31'))).map((t) => { const ok = t.status === 'done' || t.status === 'longer'; const iu = impactUnits(t); return `<div class="pkitem${ok ? ' ok' : ''}${t.status === 'notdone' ? ' stuck' : ''}">
          <button type="button" class="pktick" data-act="${ok ? 'undo' : 'done'}" data-id="${esc(t.id)}" aria-label="${ok ? 'Reopen' : 'Mark as done'}: ${esc(t.title)}">${ok ? '✓' : ''}</button>
          <div class="pkt"><b>${esc(t.title)}</b>${t.desc ? `<p class="desc" dir="auto" tabindex="0">${esc(t.desc)}</p>` : ''}${t.status === 'notdone' ? `<span class="muted" style="font-size:12px;color:var(--over-t)">Canceled · ${esc(t.reason)}</span>` : ''}</div>
          <span class="mono pkhrs">${r1(iu)} IU · ${r1(t.actualHours || t.hours)} h</span>
          ${!ok && t.status !== 'notdone' ? `<button type="button" class="btn link pkmore" data-act="not" data-id="${esc(t.id)}" title="Canceled">…</button>` : ''}${canEdit(t) ? `<button type="button" class="btn link pkmore" data-edit="${esc(t.id)}" aria-label="Edit ${esc(t.title)}">✏️</button>` : ''}</div>`; }).join('')}</div>
      ${S.panel && list.some((t) => t.id === S.panel.id) ? taskCard(list.find((t) => t.id === S.panel.id)).replace(/^<article[^>]*>|<\/article>$/g, '') : ''}
      ${old ? `<div class="note pkold">From last week, ${list.length - done.length} still open. <button class="btn small dark" type="button" data-carry="${esc(t0.pack)}|${esc(t0.packWeek)}">Move to this week</button> <button class="btn small" type="button" data-drop="${esc(t0.pack)}|${esc(t0.packWeek)}">Not needed</button></div>` : ''}
      <div class="pkfoot"><span><b class="mono">${iuDone}</b> of ${iuAll} IU ${iuTip()} · <b class="mono">${r1(dh)}</b> of ${r1(hrs)} h</span></div></article>`;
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
  const f = { title: t.title, hours: t.hours, due: t.due || '', desc: t.desc || '', priority: prioOf(t), prioBy: 'manual', projectId: String(t.projectId) };
  const leaf = S.data.projects.filter((p) => !S.data.projects.some((c) => String(c.parent) === String(p.id)));
  const coOnly = isCoordinatorOnly();
  const draw = (dlg, close) => {
    dlg.querySelector('#edBody').innerHTML = `
      <label class="stack" style="gap:6px"><span class="label">Task</span><input class="field" id="eTitle" value="${esc(f.title)}"></label>
      <label class="stack" style="gap:6px"><span class="label">Project</span><select class="field" id="eProj">${leaf.map((p) => `<option value="${esc(p.id)}" ${f.projectId === String(p.id) ? 'selected' : ''}>${esc(projectLabel(p.id))}</option>`).join('')}</select></label>
      <div class="grid g2" style="gap:10px"><label class="stack" style="gap:6px"><span class="label">Hours</span><input class="field" id="eHours" type="number" min="0.25" step="0.25" value="${esc(f.hours)}"></label>
        <label class="stack" style="gap:6px"><span class="label">Due date</span><input class="field" id="eDue" type="date" value="${esc(f.due)}"></label></div>
      ${matrixField(f, 'ePrio')}
      <label class="stack" style="gap:6px"><span class="label">Description</span><textarea class="field" id="eDesc" dir="auto" rows="3">${esc(f.desc)}</textarea></label>
      <div class="row" style="justify-content:flex-end"><button class="btn link" type="button" data-close>Cancel</button><button class="btn dark" type="button" id="eSave">Save changes</button></div>`;
    const bind = (sel, k) => { const el = dlg.querySelector(sel); if (el) el.oninput = el.onchange = () => { f[k] = el.value; }; };
    bind('#eTitle', 'title'); bind('#eProj', 'projectId'); bind('#eHours', 'hours'); bind('#eDue', 'due'); bind('#eDesc', 'desc');
    bindMatrix(dlg, f, 'ePrio', () => ({ title: f.title, desc: f.desc, due: f.due, hours: f.hours, project: projectLabel(f.projectId) }));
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

/* ---------- a fresh line of encouragement every 2–3 minutes, whatever page is open ---------- */
const CHEERS = [
  ['Progress, not perfection.', 'المهم تتحرك، مش لازم تبقى كامل.'], ['One task at a time — that\'s how weeks get done.', 'تاسك ورا تاسك.. كده الأسبوع بيخلص.'],
  ['Your effort is seen, even on quiet days.', 'تعبك متشاف، حتى في الأيام الهادية.'], ['Small wins add up fast.', 'المكاسب الصغيرة بتتجمع بسرعة.'],
  ['Breathe. You\'ve handled harder weeks.', 'خد نفس.. عدّيت أسابيع أصعب من كده.'], ['Done is a beautiful word.', 'كلمة "خلصت" دي أحلى كلمة.'],
  ['Good teams lift each other.', 'الفريق الحلو بيشيل بعضه.'], ['Clear the next small thing.', 'خلّص الحاجة الصغيرة اللي جاية.'],
  ['You\'re building something people will remember.', 'إنت بتبني حاجة الناس هتفتكرها.'], ['A short break makes the next hour better.', 'بريك صغير يحسّن الساعة الجاية.'],
  ['Focus beats rush.', 'التركيز أحسن من الكلفتة.'], ['The event day is made in days like this.', 'يوم الإيفنت بيتعمل في أيام زي النهارده.'],
  ['Ask for help early — it\'s a strength.', 'اطلب مساعدة بدري.. دي قوة مش ضعف.'], ['Your pace is fine. Keep it steady.', 'سرعتك كويسة.. خليك ثابت.'],
  ['Every hour here counts.', 'كل ساعة هنا محسوبة.'], ['Write it down, then let it go.', 'اكتبها وسيبها من دماغك.'],
  ['You make the hard parts look easy.', 'إنت بتخلّي الصعب يبان سهل.'], ['Tick one box. Then another.', 'علّم على واحدة.. وبعدين التانية.'],
  ['Calm is a skill. You\'ve got it.', 'الهدوء مهارة.. وإنت عندك منها.'], ['Teams remember who showed up.', 'الفرق بتفتكر مين كان موجود.'],
  ['Great things are mostly follow-ups.', 'أغلب الحاجات العظيمة متابعة ورا متابعة.'], ['Today\'s effort is next week\'s ease.', 'تعب النهارده راحة الأسبوع الجاي.'],
  ['Keep going — you\'re closer than it feels.', 'كمّل.. إنت أقرب مما إنت فاكر.'], ['Be proud of the quiet work too.', 'افتخر بالشغل اللي محدش شايفه كمان.'],
  ['A clear message saves an hour.', 'رسالة واضحة بتوفر ساعة.'], ['You don\'t have to do it all today.', 'مش لازم تخلّص كل حاجة النهارده.'],
  ['Kind words to a team go a long way.', 'كلمة حلوة للفريق بتفرق كتير.'], ['Start with the one you\'ve been avoiding.', 'ابدأ باللي بتأجله.'],
  ['Done is better than perfect.', 'المنجز أحسن من المثالي.'], ['Stretch, water, back to it.', 'اتمطّع، اشرب مية، وارجع.'],
  ['Your future self says thank you.', 'إنت بكرة هتشكرك على النهارده.'], ['Little by little, the week takes shape.', 'واحدة واحدة.. الأسبوع بيتشكّل.'],
  ['Good planning is half the event.', 'التخطيط الكويس نص الإيفنت.'], ['Smile — the hard part is already moving.', 'ابتسم.. الصعب ابتدا يتحرك.'],
  ['You belong in this work.', 'إنت مكانك هنا.'], ['Make it simple, then make it great.', 'خليها بسيطة.. وبعدين خليها عظيمة.'],
  ['Every message answered is a door opened.', 'كل رد بتبعته باب بيتفتح.'], ['Rest is part of the plan.', 'الراحة جزء من الخطة.'],
  ['Strong finish starts now.', 'النهاية القوية بتبدأ دلوقتي.'], ['Your consistency is your superpower.', 'استمرارك هو قوتك.'],
  ['Mistakes are just early drafts.', 'الغلطة مجرد مسودة أولى.'], ['Someone is learning because of your work.', 'في حد بيتعلم بسبب شغلك.'],
  ['Check one thing off and enjoy it.', 'خلّص حاجة واستمتع بيها.'], ['A tidy list is a calm mind.', 'قايمة مترتبة = دماغ رايقة.'],
  ['You\'re doing better than you think.', 'إنت ماشي أحسن مما إنت متخيل.'], ['Keep the pulse steady.', 'خلي النبض ثابت.'],
  ['Behind every great event is someone like you.', 'ورا كل إيفنت حلو حد زيك.'], ['Five focused minutes can unlock the day.', 'خمس دقايق تركيز ممكن يفتحوا اليوم.'],
  ['Celebrate the small yes.', 'احتفل بالـ"تمام" الصغيرة.'], ['Today counts. So do you.', 'النهارده محسوب.. وإنت كمان.']
];
function startCheers() {
  if (S.cheering) return; S.cheering = true;
  let order; try { order = JSON.parse(localStorage.getItem('gp_cheer_order') || 'null'); } catch (e) { order = null; }
  if (!order || order.length !== CHEERS.length) { order = CHEERS.map((_, i) => i).sort(() => Math.random() - 0.5); }
  let pos = Number(localStorage.getItem('gp_cheer_pos') || 0) % CHEERS.length;
  const show = () => {
    // busy (a popup is open or the window is hidden)? try again in 15 s instead of skipping a whole round
    if (document.hidden || String($('#modalRoot').innerHTML).trim() || document.querySelector('.guard, #vNudge, .cispot')) { clearTimeout(S.cheerRetry); S.cheerRetry = setTimeout(show, 15000); return; }
    const [en, ar] = CHEERS[order[pos]]; pos = (pos + 1) % CHEERS.length;
    if (pos === 0) order = order.sort(() => Math.random() - 0.5);
    try { localStorage.setItem('gp_cheer_order', JSON.stringify(order)); localStorage.setItem('gp_cheer_pos', String(pos)); } catch (e) { /* ignore */ }
    const old = document.querySelector('.cheer'); if (old) old.remove();
    const c = document.createElement('div'); c.className = 'cheer'; c.setAttribute('role', 'status');
    c.innerHTML = `<svg viewBox="0 0 64 24" aria-hidden="true"><path d="M2 12 H20 L25 12 L29 3 L35 21 L39 9 L43 12 H62"/></svg><div><b>${esc(en)}</b><span dir="rtl">${esc(ar)}</span></div><button type="button" aria-label="Close">×</button>`;
    document.body.appendChild(c);
    const bye = () => { c.classList.add('out'); setTimeout(() => c.remove(), 450); };
    c.querySelector('button').onclick = bye; setTimeout(bye, 8000);
  };
  const next = () => setTimeout(() => { show(); next(); }, (120 + Math.random() * 60) * 1000);
  setTimeout(show, 8000); next();
}

/* ---------- daily Check in / Check out to the PMO TEAM space on Google Chat ---------- */
const CHAT_SPACE = 'spaces/AAAAzIYr9vI'; // PMO TEAM
const ciKey = () => 'gp_ci_' + (S.data.me.email || '') + '_' + todayYmd();
const ciRaw = () => { try { return JSON.parse(localStorage.getItem(ciKey()) || '{}'); } catch (e) { return {}; } };
// Before check out, st.in comes back as the morning's check in + any task added or finished since then,
// so Check out (button or voice) = the same check in text plus what's new today.
const ciState = () => { const st = ciRaw(); if (st.in && !st.outAt) st.in = ciMerge(st.in, true); return st; };
const ciSave = (st) => { try { localStorage.setItem(ciKey(), JSON.stringify(st)); } catch (e) { /* ignore */ } };
// My tasks for check in / out, by project: still open, canceled, and the ones done today.
function ciGroups() {
  const today = todayYmd();
  // the day the work was done: task date if set, else the day it was marked done (a task logged today for yesterday stays out)
  const doneToday = (t) => (t.status === 'done' || t.status === 'longer') && (String(t.taskDate || '').slice(0, 10) || (t.doneAt ? ymd(new Date(t.doneAt)) : '')) === today;
  const groups = {};
  (S.data.myTasks || []).filter((t) => t.status === 'open' || t.status === 'notdone' || doneToday(t)).forEach((t) => { const k = projectLabel(t.projectId) || 'Other'; (groups[k] = groups[k] || []).push(String(t.title).trim()); });
  return groups;
}
// Projects the person touched in the last few days (any task status), newest first — so a check in is never empty.
function ciRecentProjects(days) {
  const since = ymd(new Date(Date.now() - days * 864e5)); const seen = [];
  (S.data.myTasks || []).slice().sort((x, y) => String(y.taskDate || y.createdAt || '').localeCompare(String(x.taskDate || x.createdAt || '')))
    .forEach((t) => { const d = String(t.taskDate || t.createdAt || t.doneAt || '').slice(0, 10); const k = projectLabel(t.projectId) || 'Other'; if (d && d >= since && !seen.includes(k)) seen.push(k); });
  return seen;
}
// Adds to a check in text every task it doesn't have yet, under its project (new project → new block before Meetings).
// tidy (check out): drop project names that still have no tasks, and the empty "* ".
// On send: a project name left with nothing under it is dropped, as long as something else in the message has content
// (someone typed their work under one project; the other projects they manage shouldn't go out empty).
function ciDropEmpty(text) {
  let L = String(text || '').split('\n');
  const names = new Set((S.data.projects || []).map((p) => projectLabel(p.id)).concat(['Other', 'Meetings']));
  const bare = (l) => { const t = String(l || '').trim(); return t.endsWith(':') && names.has(t.slice(0, -1)); };
  const body = L.slice(1).filter((l) => l.trim() && !bare(l) && l.trim() !== '*');
  if (!body.length) return L.join('\n');
  for (let i = L.length - 1; i > 0; i--) {
    if (!bare(L[i])) continue;
    let j = i + 1; while (j < L.length && (!L[j].trim() || L[j].trim() === '*')) j++;
    if (j >= L.length || bare(L[j])) L.splice(i, j - i);
  }
  L = L.filter((l, n) => l.trim() || (n > 1 && L[n - 1].trim()));
  while (L.length > 1 && !L[L.length - 1].trim()) L.pop();
  return L.join('\n');
}
// The check in as blocks: [{ name, items:[{t, on}] }] + meetings. The message is always BUILT from these,
// so an empty project can never go out and the format is the same for everyone.
function ciParse(text) {
  const names = new Set((S.data.projects || []).map((p) => projectLabel(p.id)).concat(['Other']));
  const blocks = []; let cur = null; let meet = false; const meets = [];
  String(text || '').split('\n').slice(1).forEach((raw) => {
    const l = raw.trim(); if (!l) return;
    const m = /^([^:*][^:]{0,80}):\s*(.*)$/.exec(l);
    if (m && (names.has(m[1].trim()) || m[1].trim() === 'Meetings')) {
      meet = m[1].trim() === 'Meetings'; if (meet) { cur = null; return; }
      cur = blocks.find((b) => b.name === m[1].trim()) || (blocks.push({ name: m[1].trim(), items: [] }), blocks[blocks.length - 1]);
      if (m[2].trim()) cur.items.push({ t: m[2].trim(), on: true });
      return;
    }
    const it = l.replace(/^\*\s*/, '').trim(); if (!it) return;
    if (meet) { meets.push(it); return; }
    if (!cur) { cur = { name: 'Other', items: [] }; blocks.push(cur); }
    cur.items.push({ t: it, on: true });
  });
  return { blocks, meets };
}
function ciModel(word, prevText) {
  const groups = ciGroups(); const base = prevText ? ciParse(prevText) : { blocks: [], meets: [] };
  const blocks = base.blocks;
  const add = (name, t) => { let b = blocks.find((x) => x.name === name); if (!b) { b = { name, items: [] }; blocks.push(b); } if (t && !b.items.some((x) => vNormCi(x.t) === vNormCi(t))) b.items.push({ t, on: true }); };
  Object.keys(groups).forEach((k) => groups[k].forEach((t) => add(k, t)));
  // projects worked on lately (or managed, when nothing lately) are offered as empty blocks — they only go out if something is written in them
  let offer = ciRecentProjects(7);
  if (!offer.length) { const mine = (S.data.managedProjectIds || []).map(String); const all = S.data.projects || []; offer = all.filter((p) => mine.includes(String(p.id)) && !all.some((c) => String(c.parent) === String(p.id))).map((p) => projectLabel(p.id)).slice(0, 6); }
  offer.forEach((k) => add(k));
  const today = todayYmd();
  const meets = ((S.meet && S.meet.events) || []).filter((e) => ymd(new Date(e.start)) === today).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map((e) => new Date(e.start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' – ' + (e.title || 'Meeting'));
  return { word, blocks, meets: meets.length ? meets : base.meets, meetOn: true };
}
const vNormCi = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
function ciBuild(M) {
  const parts = [M.word + ':'];
  M.blocks.forEach((b) => { const on = b.items.filter((x) => x.on && x.t.trim()); if (on.length) parts.push(b.name + ':\n\n' + on.map((x) => '* ' + x.t.trim()).join('\n')); });
  if (M.meetOn && M.meets.length) parts.push('Meetings:\n\n' + M.meets.map((x) => '* ' + x).join('\n'));
  return parts.length === 1 ? '' : parts[0] + '\n' + parts.slice(1).join('\n\n');
}
const ciCount = (M) => M.blocks.reduce((n, b) => n + b.items.filter((x) => x.on && x.t.trim()).length, 0);
function ciMerge(inText, tidy) {
  let L = String(inText || '').split('\n');
  const isItem = (l) => /^\s*\*\s*\S/.test(l || '');
  const groups = ciGroups();
  Object.keys(groups).forEach((k) => {
    const have = new Set(L.map((l) => l.trim()));
    const add = groups[k].filter((x) => x && !have.has('* ' + x)).map((x) => '* ' + x);
    if (!add.length) return;
    const i = L.findIndex((l, n) => n > 0 && l.trim() === k + ':');
    if (i >= 0) {
      let j = i + 1;
      while (j < L.length && (isItem(L[j]) || (!L[j].trim() && j === i + 1 && isItem(L[j + 1])))) j++;
      if (j === i + 1) L.splice(i + 1, 0, '', ...add); else L.splice(j, 0, ...add);
      return;
    }
    const block = [k + ':', '', ...add];
    const m = L.findIndex((l, n) => n > 0 && l.trim() === 'Meetings:');
    if (m >= 0) L.splice(m, 0, ...(m > 1 && L[m - 1].trim() ? [''] : []), ...block, '');
    else { while (L.length > 1 && !L[L.length - 1].trim()) L.pop(); L.push(...(L.length > 1 ? [''] : []), ...block); }
  });
  if (L.some(isItem)) L = L.filter((l) => l.trim() !== '*');
  if (tidy) {
    const names = new Set((S.data.projects || []).map((p) => projectLabel(p.id)).concat(['Other']));
    for (let i = L.length - 1; i > 0; i--) {
      const t = L[i].trim(); if (!t.endsWith(':') || !names.has(t.slice(0, -1))) continue;
      let j = i + 1; while (j < L.length && !L[j].trim()) j++;
      if (!isItem(L[j])) L.splice(i, j - i);
    }
    L = L.filter((l, n) => l.trim() || (n > 1 && L[n - 1].trim()));
    while (L.length > 1 && !L[L.length - 1].trim()) L.pop();
    if (L.length === 1) L.push('* ');
  }
  return L.join('\n');
}
// Same shape the team already writes: "Check in:", then each project with its tasks, then today's meetings.
// Projects worked on in the last 7 days with nothing open today still show by name.
function ciMessage(word) {
  const groups = ciGroups();
  const today = todayYmd();
  const meets = ((S.meet && S.meet.events) || []).filter((e) => ymd(new Date(e.start)) === today).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map((e) => new Date(e.start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' – ' + (e.title || 'Meeting'));
  const parts = [word + ':'];
  Object.keys(groups).forEach((k) => parts.push(k + ':\n\n' + groups[k].map((x) => '* ' + x).join('\n')));
  let recent = ciRecentProjects(7);
  // nothing in the last 7 days (e.g. a PM who only assigns): use the projects they manage, so the check in still names their work
  if (!recent.length && !Object.keys(groups).length) {
    const mine = (S.data.managedProjectIds || []).map(String); const all = S.data.projects || [];
    recent = all.filter((p) => mine.includes(String(p.id)) && !all.some((c) => String(c.parent) === String(p.id))).map((p) => projectLabel(p.id));
  }
  recent.filter((k) => !groups[k]).forEach((k) => parts.push(k + ':'));
  if (meets.length) parts.push('Meetings:\n\n' + meets.map((x) => '* ' + x).join('\n'));
  if (parts.length === 1) parts.push('* ');
  return parts[0] + '\n' + parts.slice(1).join('\n\n');
}
// First open of the day without a check in: dim the page, ring the Check in button, point at it, then get out of the way.
function ciSpotlight() {
  if (S.ciSpot || S.viewAs) return;
  const b = document.getElementById('btnCheck'); if (!b) return;
  const st = ciRaw(); const dow = new Date().getDay();
  if (st.inAt || dow === 5 || dow === 6) return;
  try { if (sessionStorage.getItem('gp_cispot') === todayYmd()) return; } catch (e) { /* ignore */ }
  S.ciSpot = true;
  setTimeout(() => {
    const btn = document.getElementById('btnCheck');
    if (!btn || document.hidden || String($('#modalRoot').innerHTML).trim()) { S.ciSpot = false; return; }
    try { sessionStorage.setItem('gp_cispot', todayYmd()); } catch (e) { /* ignore */ }
    btn.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => {
      const r = btn.getBoundingClientRect(); const pad = 8;
      const sp = document.createElement('div'); sp.className = 'cispot';
      sp.innerHTML = `<div class="cihole" style="left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px"></div>
        <div class="citip${r.left + r.width / 2 > innerWidth / 2 ? '' : ' start'}" style="top:${r.bottom + 18}px;${r.left + r.width / 2 > innerWidth / 2 ? 'right:' + Math.max(12, innerWidth - r.right) + 'px' : 'left:' + Math.max(12, r.left) + 'px'}" role="dialog" aria-label="Check in">
          <b>Start your day here ☀️</b><span dir="rtl">ابدأ يومك.. اعمل Check in من هنا</span>
          <div class="row" style="gap:8px;margin-top:10px"><button type="button" class="btn small dark" data-cigo>Check in now</button><button type="button" class="btn small" data-cibye>Later</button></div></div>`;
      document.body.appendChild(sp);
      const bye = () => { if (!sp.isConnected) return; sp.classList.add('out'); setTimeout(() => sp.remove(), 350); removeEventListener('resize', bye); };
      sp.querySelector('[data-cigo]').onclick = () => { bye(); openCheck(); };
      sp.querySelector('[data-cibye]').onclick = bye;
      sp.querySelector('.cihole').onclick = () => { bye(); openCheck(); };
      sp.addEventListener('click', (e) => { if (e.target === sp) bye(); });
      addEventListener('resize', bye); setTimeout(bye, 9000);
    }, 350);
  }, 1200);
}
function ciButton() {
  if (role() === 'head' && !has('pm') && !has('coordinator')) return '';
  const st = ciRaw();
  if (st.outAt) return `<button class="btn ghostlight cibtn" type="button" id="btnCheck" title="Checked out at ${esc(new Date(st.outAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }))} — tap to check in again">✓ Checked out · ☀️ Check in</button>`;
  return st.inAt ? '<button class="btn ghostlight cibtn out" type="button" id="btnCheck">🌙 Check out</button>' : '<button class="btn ghostlight cibtn" type="button" id="btnCheck">☀️ Check in</button>';
}
async function openCheck() {
  const st = ciState(); const out = !!(st.inAt && !st.outAt);
  const word = out ? 'Check out' : 'Check in';
  const hasHrm = !!(window.pulse && window.pulse.hrm);
  let hrmOn = hasHrm && localStorage.getItem('gp_hrm_sync') !== '0';
  let hrmWebOn = !hasHrm && localStorage.getItem('gp_hrm_web') !== '0';
  let hrmSt = hasHrm && window.pulse.hrm.status ? await window.pulse.hrm.status().catch(() => ({ saved: false })) : { saved: false };
  let showCreds = false;
  const M = ciModel(word, out && st.in ? st.in : '');
  let raw = null; // set when they switch to free text
  const leafs = (S.data.projects || []).filter((p) => !(S.data.projects || []).some((c) => String(c.parent) === String(p.id))).map((p) => projectLabel(p.id));
  modal(`<div class="cihead ${out ? 'out' : ''}"><span class="ciico" aria-hidden="true">${out ? '🌙' : '☀️'}</span><div><h2 style="margin:0">${word}</h2><span class="muted" style="font-size:13px">Goes to <b>PMO TEAM</b> on Google Chat, from your account</span></div></div>
    <div id="ciEd" class="cied"></div>
    <textarea class="field citext" id="ciText" dir="auto" rows="12" aria-label="Message" hidden></textarea>
    ${hasHrm ? `<div class="stack" style="gap:6px;background:var(--paper);padding:10px 12px;border-radius:12px">
      <div class="between" style="gap:8px;flex-wrap:wrap">
        <label class="row" style="gap:8px;font-size:13px;cursor:pointer"><input type="checkbox" id="ciHrm" ${hrmOn ? 'checked' : ''}><span>Also <b>Clock ${out ? 'Out' : 'In'}</b> on <b>employee.gie.xyz</b></span></label>
        <button class="btn link" type="button" id="ciHrmCreds" style="font-size:11.5px">${hrmSt.saved ? '✓ Auto-login saved (' + esc(hrmSt.user) + ') · Change' : 'Save HRM login (auto)'}</button>
      </div>
      <div id="ciHrmBox" hidden class="row" style="gap:6px;flex-wrap:wrap;padding-top:4px">
        <input class="field" id="hrmU" placeholder="Email or Username" value="${esc(hrmSt.user || '')}" style="min-height:34px;flex:1;min-width:130px">
        <input class="field" id="hrmP" type="password" placeholder="Password" style="min-height:34px;flex:1;min-width:120px">
        <button class="btn small dark" type="button" id="hrmSave">Save</button>
      </div>
    </div>` : `<div class="between" style="gap:8px;flex-wrap:wrap;background:var(--paper);padding:9px 12px;border-radius:12px;font-size:13px">
      <label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" id="ciHrmWeb" ${hrmWebOn ? 'checked' : ''}><span>Open <b>employee.gie.xyz</b> to Clock ${out ? 'Out' : 'In'}</span></label>
      <a href="https://employee.gie.xyz/app/dashboard" target="_blank" rel="noopener" style="color:var(--ink);font-weight:600;font-size:12px">Open now ↗</a>
    </div>`}
    <div class="between" style="gap:8px;flex-wrap:wrap"><button class="btn link" type="button" id="ciFresh">✎ Edit as text</button>
      <div class="row" style="gap:8px"><button class="btn" type="button" data-close>Cancel</button><button class="btn dark" type="button" id="ciSend">Send ${out ? 'check out' : 'check in'}</button></div></div>`,
  (dlg, close) => {
    const ta = dlg.querySelector('#ciText'); const ed = dlg.querySelector('#ciEd'); const sendB = dlg.querySelector('#ciSend');
    ta.oninput = () => { raw = ta.value; };
    const sync = () => { const n = ciCount(M); sendB.disabled = !n; sendB.title = n ? '' : 'Write at least one thing'; const pv = ed.querySelector('.cipv'); if (pv) pv.textContent = ciBuild(M) || '—'; };
    const draw = () => {
      ed.innerHTML = `${M.blocks.map((b, bi) => { const n = b.items.filter((x) => x.on && x.t.trim()).length; return `<section class="cib ${n ? '' : 'empty'}">
          <div class="between"><b class="row" style="gap:7px">${typeof pjDot === 'function' ? pjDot((S.data.projects || []).find((p) => projectLabel(p.id) === b.name)?.id) : ''}${esc(b.name)}</b><span class="muted" style="font-size:11.5px">${n ? n + ' in the message' : 'not in the message · مش هتتبعت'}</span></div>
          ${b.items.map((x, ii) => `<label class="cii"><input type="checkbox" data-on="${bi}|${ii}" ${x.on ? 'checked' : ''}><input class="ciit" dir="auto" data-t="${bi}|${ii}" value="${esc(x.t)}"><button type="button" class="btn link" data-rm="${bi}|${ii}" aria-label="Remove">✕</button></label>`).join('')}
          <input class="field ciadd" dir="auto" data-add="${bi}" placeholder="+ What are you doing on ${esc(b.name)}? · اكتب واضغط Enter">
        </section>`; }).join('')}
        <div class="row" style="gap:8px;flex-wrap:wrap"><select class="field" id="ciAddP" style="min-height:34px;width:auto"><option value="">+ Another project</option>${leafs.filter((n) => !M.blocks.some((b) => b.name === n)).map((n) => `<option>${esc(n)}</option>`).join('')}</select>
          ${M.meets.length ? `<label class="row" style="gap:6px;font-size:13px"><input type="checkbox" id="ciMeet" ${M.meetOn ? 'checked' : ''}> Today's meetings (${M.meets.length})</label>` : ''}</div>
        <div class="muted" style="font-size:11.5px;margin-top:4px">What the group will see</div><pre class="cipv"></pre>`;
      ed.querySelectorAll('[data-on]').forEach((c) => (c.onchange = () => { const [b, i] = c.dataset.on.split('|'); M.blocks[b].items[i].on = c.checked; draw(); }));
      ed.querySelectorAll('[data-t]').forEach((c) => (c.oninput = () => { const [b, i] = c.dataset.t.split('|'); M.blocks[b].items[i].t = c.value; sync(); }));
      ed.querySelectorAll('[data-rm]').forEach((c) => (c.onclick = (e) => { e.preventDefault(); const [b, i] = c.dataset.rm.split('|'); M.blocks[b].items.splice(i, 1); draw(); }));
      ed.querySelectorAll('[data-add]').forEach((c) => (c.onkeydown = (e) => { if (e.key !== 'Enter' || !c.value.trim()) return; e.preventDefault(); M.blocks[c.dataset.add].items.push({ t: c.value.trim(), on: true }); const k = c.dataset.add; draw(); const nx = ed.querySelector(`[data-add="${k}"]`); if (nx) nx.focus(); }));
      const ap = ed.querySelector('#ciAddP'); if (ap) ap.onchange = () => { if (ap.value) { M.blocks.push({ name: ap.value, items: [] }); const k = M.blocks.length - 1; draw(); const nx = ed.querySelector(`[data-add="${k}"]`); if (nx) nx.focus(); } };
      const mc = ed.querySelector('#ciMeet'); if (mc) mc.onchange = () => { M.meetOn = mc.checked; sync(); };
      sync();
    };
    draw();
    const hcb = dlg.querySelector('#ciHrm');
    if (hcb) hcb.onchange = () => { hrmOn = hcb.checked; try { localStorage.setItem('gp_hrm_sync', hrmOn ? '1' : '0'); } catch (e) {} };
    const hwcb = dlg.querySelector('#ciHrmWeb');
    if (hwcb) hwcb.onchange = () => { hrmWebOn = hwcb.checked; try { localStorage.setItem('gp_hrm_web', hrmWebOn ? '1' : '0'); } catch (e) {} };
    const hb = dlg.querySelector('#ciHrmCreds');
    const hbox = dlg.querySelector('#ciHrmBox');
    if (hb && hbox) {
      hb.onclick = () => { showCreds = !showCreds; hbox.hidden = !showCreds; };
      dlg.querySelector('#hrmSave').onclick = async () => {
        const u = dlg.querySelector('#hrmU').value.trim();
        const p = dlg.querySelector('#hrmP').value;
        if (!u || !p) return toast('Enter your GIE HRM username/email & password');
        await window.pulse.hrm.save({ user: u, pass: p });
        hrmSt = { saved: true, user: u };
        hb.textContent = '✓ Auto-login saved (' + u + ') · Change';
        hbox.hidden = true; showCreds = false;
        toast('✓ Saved securely — HRM will auto-login whenever Remember Me expires');
      };
    }
    dlg.querySelector('#ciFresh').onclick = (e) => {
      if (raw === null) { raw = ciBuild(M) || (word + ':\n'); ta.value = raw; ta.hidden = false; ed.hidden = true; e.target.textContent = '☰ Back to the list'; sendB.disabled = false; }
      else { const P = ciParse(raw); M.blocks = P.blocks; raw = null; ta.hidden = true; ed.hidden = false; e.target.textContent = '✎ Edit as text'; draw(); }
    };
    dlg.querySelector('#ciSend').onclick = async () => {
      const msg = (raw !== null ? ciDropEmpty(String(ta.value).trim()) : ciBuild(M)).trim();
      if (!msg || msg.split('\n').filter((l) => l.trim()).length < 2) return toast('Write at least one thing you are working on · اكتب حاجة واحدة على الأقل');
      if (S.viewAs) { close(); return toast('Demo view — nothing was sent to the group'); }
      const b = dlg.querySelector('#ciSend'); b.disabled = true; b.textContent = 'Sending…';
      const send = () => window.pulse.chatSend({ space: (S.data.settings && S.data.settings.chatSpace) || CHAT_SPACE, text: msg });
      try { await send(); }
      catch (e) {
        if (/needs_chat/.test(e.message || '')) {
          try { toast('One-time permission for Google Chat — press Allow'); await window.pulse.auth.signIn(); await send(); }
          catch (e2) { b.disabled = false; b.textContent = 'Send'; return toast('Not sent: ' + (e2.message || e2)); }
        } else { b.disabled = false; b.textContent = 'Send'; return toast('Not sent: ' + (e.message || e)); }
      }
      const now = new Date().toISOString();
      ciSave(out ? Object.assign(st, { outAt: now, out: msg }) : { in: msg, inAt: now });
      let hrmMsg = '';
      if (hasHrm && hrmOn) {
        b.textContent = 'Clocking ' + (out ? 'out' : 'in') + '…';
        try {
          const hr = await window.pulse.hrm.clock(out ? 'out' : 'in');
          if (hr && hr.ok) hrmMsg = hr.already ? ' · GIE HRM already clocked ' + (out ? 'out' : 'in') : ' + Clocked ' + (out ? 'Out' : 'In') + ' on GIE HRM';
        } catch (e) { /* skip silently if HRM unreachable */ }
      }
      close();
      const baseToast = (out ? '🌙 Checked out — see you tomorrow' : '☀️ Checked in — have a good day') + hrmMsg;
      if (!hasHrm && hrmWebOn) {
        const openHrm = () => window.open('https://employee.gie.xyz/app/dashboard', '_blank', 'noopener');
        const opened = openHrm();
        toast(baseToast, opened ? null : { label: '🕒 Clock ' + (out ? 'Out' : 'In') + ' ↗', run: openHrm });
      } else {
        toast(baseToast);
      }
      render();
    };
  });
}
