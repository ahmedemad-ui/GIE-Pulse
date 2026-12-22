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
const ciKeyOf = (day) => 'gp_ci_' + (S.data.me.email || '') + '_' + day;
// A work day runs 3 AM to 3 AM (before 3 AM still belongs to the day before).
const ciDay = (t) => ymd(new Date((t || Date.now()) - 3 * 36e5));
// Until 8 AM, a check in from the work day before that has no check out yet is still the current one,
// so someone who works past 3 AM on an event night can still check out.
const ciKey = () => {
  const t = ciKeyOf(ciDay());
  if (new Date().getHours() < 8 && !localStorage.getItem(t)) {
    const y = ciKeyOf(ciDay(Date.now() - 864e5));
    try { const st = JSON.parse(localStorage.getItem(y) || '{}'); if (st.inAt && !st.outAt) return y; } catch (e) { /* ignore */ }
  }
  return t;
};
const ciRaw = () => { try { return JSON.parse(localStorage.getItem(ciKey()) || '{}'); } catch (e) { return {}; } };
// Before check out, st.in comes back as the morning's check in + any task added or finished since then,
// so Check out (button or voice) = the same check in text plus what's new today.
const ciState = () => { const st = ciRaw(); if (st.in && !st.outAt) st.in = ciMerge(ciNoStar(st.in), true); return st; };
const ciSave = (st) => { try { localStorage.setItem(ciKey(), JSON.stringify(st)); } catch (e) { /* ignore */ } };
// Task lines start with "• " (Google Chat showed "* " as a literal star). Older texts saved with "* " still read as task lines.
const CI_DOT = '• ';
const ciIsItem = (l) => /^\s*[*•]\s*\S/.test(l || '');
const ciBare = (l) => { const t = String(l || '').trim(); return t === '*' || t === '•'; };
// Extra hours: a check in started at 6 PM Cairo time or later (up to 3 AM, the end of the work day).
const CI_EXTRA_FROM = 18;
const ciCairoHour = (d) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }).format(d || new Date()));
const ciExtraNow = (d) => { const h = ciCairoHour(d); return h >= CI_EXTRA_FROM || h < 3; };
// Header word: "Check in" / "Check out", plus " extra hours" when the check in was after 6 PM.
const ciWord = (out, extra) => (out ? 'Check out' : 'Check in') + (extra ? ' extra hours' : '');
const ciToOut = (text) => String(text || '').replace(/^Check in( extra hours)?:/i, (m, x) => 'Check out' + (x || '') + ':');
// My tasks for check in / out, by project: still open, canceled, and the ones done today.
function ciGroups() {
  const today = todayYmd();
  // the day the work was done: task date if set, else the day it was marked done (a task logged today for yesterday stays out)
  const doneToday = (t) => (t.status === 'done' || t.status === 'longer') && (String(t.taskDate || '').slice(0, 10) || (t.doneAt ? ymd(new Date(t.doneAt)) : '')) === today;
  // canceled: only on the day it was canceled (its doneAt); an old canceled row without a date stays out
  const canceledToday = (t) => t.status === 'notdone' && !!t.doneAt && ymd(new Date(t.doneAt)) === today;
  const groups = {};
  (S.data.myTasks || []).filter((t) => t.status === 'open' || canceledToday(t) || doneToday(t)).forEach((t) => { const k = projectLabel(t.projectId) || 'Other'; (groups[k] = groups[k] || []).push(String(t.title).trim()); });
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
function ciMerge(inText, tidy) {
  let L = String(inText || '').split('\n');
  const isItem = ciIsItem;
  const groups = ciGroups();
  Object.keys(groups).forEach((k) => {
    const have = new Set(L.map((l) => l.trim()));
    const add = groups[k].filter((x) => x && !have.has('* ' + x) && !have.has(CI_DOT + x)).map((x) => CI_DOT + x);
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
  if (L.some(isItem)) L = L.filter((l) => !ciBare(l) && l.trim() !== CI_FREE);
  if (tidy) {
    const names = new Set((S.data.projects || []).map((p) => projectLabel(p.id)).concat(['Other']));
    for (let i = L.length - 1; i > 0; i--) {
      const t = L[i].trim(); if (!t.endsWith(':') || !names.has(t.slice(0, -1))) continue;
      let j = i + 1; while (j < L.length && !L[j].trim()) j++;
      if (!isItem(L[j])) L.splice(i, j - i);
    }
    L = L.filter((l, n) => l.trim() || (n > 1 && L[n - 1].trim()));
    while (L.length > 1 && !L[L.length - 1].trim()) L.pop();
    if (L.length === 1) L.push(CI_DOT);
  }
  return L.join('\n');
}
// Same shape the team already writes: "Check in:", then each project with its tasks, then today's meetings.
// Projects worked on in the last 7 days with nothing open today still show by name.
const CI_FREE = 'Ready and available';
const ciNoTasks = () => !Object.keys(ciGroups()).length;
// Has projects: manages one, or had a task in the last 30 days. Without any, "Ready and available" is always fine.
const ciHasProjects = () => (S.data.managedProjectIds || []).length > 0 || ciRecentProjects(30).length > 0;
// On send: a project name with nothing under it never goes out (even if someone typed it by hand).
// No star anywhere in a Check in / Check out message: a "* " line start (old saved texts, typed or voice) becomes "• ",
// and any other "*" (like **bold**) is dropped. Runs on every text before it is shown or sent.
const ciNoStar = (text) => String(text || '').replace(/^(\s*)\*+(?=\s|$)/gm, '$1•').replace(/\*/g, '');
function ciDropEmpty(text) {
  let L = ciNoStar(text).split('\n');
  const names = new Set((S.data.projects || []).map((p) => projectLabel(p.id)).concat(['Other', 'Meetings']));
  const bare = (l) => { const t = String(l || '').trim(); return t.endsWith(':') && names.has(t.slice(0, -1)); };
  for (let i = L.length - 1; i > 0; i--) {
    if (!bare(L[i])) continue;
    let j = i + 1; while (j < L.length && (!L[j].trim() || ciBare(L[j]))) j++;
    if (j >= L.length || bare(L[j])) L.splice(i, j - i);
  }
  L = L.filter((l) => !ciBare(l));
  L = L.filter((l, n) => l.trim() || (n > 1 && L[n - 1].trim()));
  while (L.length > 1 && !L[L.length - 1].trim()) L.pop();
  if (L.length === 1) L.push(CI_FREE);
  return L.join('\n');
}
function ciMessage(word) {
  const groups = ciGroups();
  const today = todayYmd();
  const meets = ((S.meet && S.meet.events) || []).filter((e) => ymd(new Date(e.start)) === today).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map((e) => new Date(e.start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' – ' + (e.title || 'Meeting'));
  const parts = [word + ':'];
  Object.keys(groups).forEach((k) => parts.push(k + ':\n\n' + groups[k].map((x) => CI_DOT + x).join('\n')));
  // only projects that have tasks; nobody has tasks → "Ready and available" (the dialog says why)
  if (parts.length === 1) return word + ':\n' + CI_FREE;
  if (meets.length) parts.push('Meetings:\n\n' + meets.map((x) => CI_DOT + x).join('\n'));
  return parts[0] + '\n' + parts.slice(1).join('\n\n');
}
// Projects of my tasks in the check in (open / done / canceled today), so check out can log the time on them.
function ciTaskProjects() {
  const today = todayYmd(); const by = {};
  (S.data.myTasks || []).filter((t) => t.status === 'open' || ((t.status === 'done' || t.status === 'longer' || t.status === 'notdone') && t.doneAt && ymd(new Date(t.doneAt)) === today))
    .forEach((t) => { const k = String(t.projectId || ''); const b = by[k] = by[k] || { projectId: k, hours: 0, titles: [] }; b.hours += Number(t.hours) || 0; b.titles.push(String(t.title).trim()); });
  return Object.values(by);
}
// Projects for the time: an extra check in uses the tasks it was sent with + tasks added since; otherwise today's tasks.
function ciExtraProjects(st) {
  if (!st.extra) return ciTaskProjects();
  const have = new Map((st.xproj || []).map((x) => [x.projectId, { projectId: x.projectId, hours: Number(x.hours) || 0, titles: (x.titles || []).slice() }]));
  (S.data.myTasks || []).filter((t) => t.createdAt && Date.parse(t.createdAt) >= Date.parse(st.inAt) && t.status !== 'canceled_forever').forEach((t) => {
    const k = String(t.projectId || ''); const x = have.get(k) || { projectId: k, hours: 0, titles: [] }; const title = String(t.title).trim();
    if (!x.titles.includes(title)) { x.titles.push(title); x.hours += Number(t.hours) || 0; } have.set(k, x);
  });
  return [...have.values()];
}
// Check in / Check out are also saved on the server (the "timer"). A check in after 6 PM is Extra hours by itself (sent at 3 AM).
// At Check out of a normal check in, when the day's timer is past 8 hours, the person is asked whether they really worked it:
// Yes sends an Extra hours request to the head of PMO at once, split over the projects of the tasks; No sends nothing.
async function ciSaveIn(text, nowIso, extra) {
  const prev = ciRaw(); // checked in again the same work day: keep the hours already done, for the 8 hours question
  const done = prev.inAt && prev.outAt && prev.outAt !== 'none' ? (Number(prev.doneHours) || 0) + Math.max(0, (Date.parse(prev.outAt) - Date.parse(prev.inAt)) / 36e5) : 0;
  ciSave(Object.assign({ in: text, inAt: nowIso, day: ciDay() }, done ? { doneHours: done } : {}, extra ? { extra: true, xproj: ciTaskProjects() } : {}));
  try { await call('checkIn', { projects: ciTaskProjects() }); } catch (e) { toast('Check in sent, but the time was not saved: ' + (e.message || e)); }
}
// overtime: true = Yes (count it, request goes now), false = No (forgot the timer), undefined = not asked (under 8 hours).
async function ciSaveOut(st, text, outIso, overtime) {
  ciSave(Object.assign(st, { outAt: outIso, out: text }, overtime === undefined ? {} : { overtime }));
  const q = { projects: ciExtraProjects(st) }; if (overtime !== undefined) q.overtime = overtime;
  try { return await call('checkOut', q); } catch (e) { toast('Check out sent, but the time was not saved: ' + (e.message || e)); return null; }
}
// The day's timer before Check out: from the server (all of today's check ins), or this device's own count if it can't be reached.
async function ciOvertimeInfo(st) {
  const limit = Number(S.data.settings && S.data.settings.hoursPerDay) || 8;
  try {
    const r = await call('checkOutAsk', {});
    if (r && r.open) return { ask: !!r.ask, total: Number(r.total) || 0, over: Number(r.over) || 0, limit: Number(r.limit) || limit, extraSession: !!r.extraSession };
  } catch (e) { /* offline: count on this device */ }
  if (st.extra) return { ask: false, extraSession: true }; // after 6 PM: extra anyway, no question
  const now = Number(new Date()); const sess = Math.max(0, (now - Date.parse(st.inAt)) / 36e5); const done = Number(st.doneHours) || 0;
  const over = Math.max(0, sess + done - limit);
  const r1 = (n) => Math.round(n * 10) / 10;
  return { ask: over > 0, total: r1(sess + done), over: r1(over), limit, extraSession: false };
}
const ciHrs = (n) => { const m = Math.round((Number(n) || 0) * 60); const h = Math.floor(m / 60); const r = m % 60; return (h ? h + (h >= 3 && h <= 10 ? ' ساعات' : ' ساعة') : '') + (h && r ? ' و' : '') + (r ? r + ' دقيقة' : '') || '0 دقيقة'; };
// Yes / No before Check out. Resolves true (worked it, count it), false (forgot the timer, just check out) or null (went back).
function ciAskOvertime(info) {
  return new Promise((done) => {
    const msg = `التايمر بتاعك النهارده ${ciHrs(info.total)}. هل اشتغلت فعلًا أكتر من ${info.limit} ساعات وعايز نحسب الوقت الزيادة (${ciHrs(info.over)}) Extra hours؟ ولا نسيت التايمر شغّال وعايز تعمل Check out بس؟`;
    const el = document.createElement('div'); el.className = 'cipop'; el.setAttribute('role', 'alertdialog');
    el.innerHTML = `<div class="cipopcard" dir="rtl"><span class="ciico" aria-hidden="true">⏱</span><b>${'عدّيت ' + info.limit + ' ساعات النهارده'}</b><p>${esc(msg)}</p>
      <div class="row" style="gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn dark" type="button" data-otyes>أيوه، احسبهم</button><button class="btn" type="button" data-otno>لأ، Check out بس</button></div>
      <button class="btn link" type="button" data-otback style="font-size:12px;margin-top:6px">رجوع</button></div>`;
    const bye = (v) => { el.remove(); done(v); };
    el.querySelector('[data-otyes]').onclick = () => bye(true);
    el.querySelector('[data-otno]').onclick = () => bye(false);
    el.querySelector('[data-otback]').onclick = () => bye(null);
    document.body.appendChild(el); setTimeout(() => { const x = el.querySelector('[data-otyes]'); if (x) x.focus(); }, 50);
  });
}
// After a Yes: the hours were counted and are on My Extra Hours.
// HRM Clock in / out was tried and did not go through: one line and a button that opens HRM (only on a real failure).
function ciHrmFailed(out) {
  const w = out ? 'Out' : 'In';
  toast('الـ Clock ' + w + ' على HRM ماتعملش، اعمله بنفسك', { label: '🕒 افتح HRM ↗', run: () => window.open('https://employee.gie.xyz/app/dashboard', '_blank', 'noopener') });
}
function ciCounted(hours) {
  const el = document.createElement('div'); el.className = 'cipop'; el.setAttribute('role', 'alertdialog');
  el.innerHTML = `<div class="cipopcard" dir="rtl"><span class="ciico" aria-hidden="true">✓</span><b>Extra hours</b><p>${esc('اتحسبوا' + (hours ? ' ' + ciHrs(hours) : '') + '، وتقدر تشوفهم في Extra hours. الطلب راح للموافقة.')}</p>
    <div class="row" style="gap:8px;justify-content:center"><button class="btn dark" type="button" data-ciok>تمام</button><button class="btn" type="button" data-cixh>افتح Extra hours</button></div></div>`;
  const bye = () => el.remove();
  el.querySelector('[data-ciok]').onclick = bye; el.addEventListener('click', (e) => { if (e.target === el) bye(); });
  el.querySelector('[data-cixh]').onclick = () => { bye(); S.leaveTab = 'extra'; if (typeof go === 'function') go('leave'); else { S.view = 'leave'; render(); } };
  document.body.appendChild(el);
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
  if ((role() === 'head' || role() === 'mgmt') && !has('pm') && !has('coordinator')) return '';
  // two buttons: Check in works when you're not checked in, Check out when you are
  const st = ciRaw(); const open = !!(st.inAt && !st.outAt);
  const hm = (iso) => esc(new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
  // the one that doesn't apply looks greyed out but can still be pressed: it says why in one line
  return `<button class="btn ghostlight cibtn${open ? ' done off' : ''}" type="button" id="btnCheck" ${open ? `aria-disabled="true" title="Checked in at ${hm(st.inAt)}"` : st.outAt ? `title="Checked out at ${hm(st.outAt)} — tap to check in again"` : ''}>☀️ Check in</button>`
    + `<button class="btn ghostlight cibtn out${open ? '' : ' done off'}" type="button" id="btnCheckOut" ${open ? '' : `aria-disabled="true" title="${st.outAt ? 'Checked out at ' + hm(st.outAt) : 'Check in first'}"`}>🌙 Check out</button>`;
}
// One pop-up on top of the Check in / Check out window, every time it opens. It gives both reasons in one message:
// the tasks go in the message, and they put the time on the right project for Extra hours (after 6, or past 8 hours that day).
// Someone with no projects at all can still send "Ready and available".
function ciPopup(out, extra, noTasks, onAdd) {
  const title = out ? 'راجع تاسكاتك قبل الـ Check out' : 'سجّل تاسكاتك الأول';
  const why2 = extra ? 'الوقت ده كله هيتحسب Extra hours على المشروع اللي هتسجّله' : 'لو اشتغلت أكتر من ٨ ساعات، نحسبلك الساعات الزيادة Extra hours على المشروع الصح';
  let last = 'لو مسجّلتش تاسكات، الرسالة هتطلع «Ready and available» ومش هنقدر نسجّلك أي Extra hours.';
  if (extra && !out && noTasks && ciHasProjects()) last = 'بعد الساعة ٦ لازم تضيف تاسكاتك الأول.';
  const groups = ciGroups();
  const list = Object.keys(groups).map((k) => `<div class="cipoplist"><b>${esc(k)}</b>${groups[k].map((x) => `<span>• ${esc(x)}</span>`).join('')}</div>`).join('');
  const el = document.createElement('div'); el.className = 'cipop'; el.setAttribute('role', 'alertdialog');
  el.innerHTML = `<div class="cipopcard" dir="rtl"><span class="ciico" aria-hidden="true">${out ? '🌙' : '☀️'}</span><b>${title}</b><p>لازم تسجّل تاسكاتك ومشروعك علشان:<br>• تظهر في رسالة الجروب<br>• ${why2}</p><p>${esc(last)}</p>${list}<div class="row" style="gap:8px;justify-content:center">${onAdd ? '<button class="btn" type="button" data-ciadd>+ Add my task</button>' : ''}<button class="btn dark" type="button" data-ciok>${out ? 'Check out' : 'Check in'}</button></div></div>`;
  const bye = () => el.remove();
  el.querySelector('[data-ciok]').onclick = bye; el.addEventListener('click', (e) => { if (e.target === el) bye(); });
  const add = el.querySelector('[data-ciadd]'); if (add) add.onclick = () => { bye(); onAdd(); };
  document.body.appendChild(el); setTimeout(() => { const x = el.querySelector('[data-ciok]'); if (x) x.focus(); }, 50);
  return el;
}
// Forgot to Check out on an earlier day: found at the next Check in (on the server, or this device if it can't be reached).
async function ciForgotten() {
  try {
    const r = await call('checkOutAsk', {});
    if (r) return r.open && r.stale ? { workDate: r.workDate, inAt: r.inAt, extra: !!r.extraSession } : null;
  } catch (e) { /* offline: this device */ }
  for (let i = 1; i <= 3; i++) {
    const d = ymd(new Date(Date.now() - 3 * 36e5 - i * 864e5));
    try { const x = JSON.parse(localStorage.getItem(ciKeyOf(d)) || '{}'); if (x.inAt && !x.outAt) return { workDate: d, inAt: x.inAt, extra: !!x.extra, local: true }; } catch (e) { /* ignore */ }
  }
  return null;
}
const ciClock = (iso) => new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
const ciDayWord = (day) => (day === ymd(new Date(Date.now() - 3 * 36e5 - 864e5)) ? 'امبارح' : 'يوم ' + new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(day + 'T12:00:00')));
// Asks about it, closes it on the server, then the new Check in goes on as usual. Resolves false if the person went back.
function ciAskForgotten(f) {
  return new Promise((done) => {
    const el = document.createElement('div'); el.className = 'cipop'; el.setAttribute('role', 'alertdialog');
    const when = ciDayWord(f.workDate);
    const head = `إنت نسيت تعمل Check out ${when} (كنت عامل ${f.extra ? 'Check in extra hours' : 'Check in'} الساعة ${ciClock(f.inAt)}).`;
    const timeBox = `<label class="row" style="gap:8px;justify-content:center;margin:6px 0"><span>خلصت الساعة كام؟</span><input type="time" class="field" data-fgtime style="width:auto"></label>`;
    el.innerHTML = `<div class="cipopcard" dir="rtl"><span class="ciico" aria-hidden="true">🌙</span><b>Check out ${esc(when)}</b>
      <p>${esc(head + (f.extra ? '' : ' خلصت في معادك ولا كان فيه Extra hours؟'))}</p>
      <div data-fgstep1 class="row" style="gap:8px;justify-content:center;flex-wrap:wrap" ${f.extra ? 'hidden' : ''}><button class="btn dark" type="button" data-fgon>خلصت في معادي</button><button class="btn" type="button" data-fgx>كان فيه Extra hours</button></div>
      <div data-fgstep2 ${f.extra ? '' : 'hidden'}>${timeBox}<div class="row" style="gap:8px;justify-content:center"><button class="btn dark" type="button" data-fgsave>تمام</button></div></div>
      <button class="btn link" type="button" data-fgback style="font-size:12px;margin-top:6px">رجوع</button></div>`;
    const bye = (v) => { el.remove(); done(v); };
    const mark = () => { try { const k = ciKeyOf(f.workDate); const x = JSON.parse(localStorage.getItem(k) || '{}'); if (x.inAt && !x.outAt) { x.outAt = 'none'; localStorage.setItem(k, JSON.stringify(x)); } } catch (e) { /* ignore */ } };
    const send = async (finish) => {
      el.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try {
        const r = f.local ? null : await call('closeForgotten', { finish });
        mark(); bye(true);
        if (r && r.extraHours > 0) ciCounted(r.extraHours);
      } catch (e) {
        el.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        toast(/bad_time/.test(e.message || '') ? 'الساعة دي مش مظبوطة: لازم تكون بعد الـ Check in ومش بعد دلوقتي' : 'Not saved: ' + (e.message || e));
      }
    };
    el.querySelector('[data-fgon]').onclick = () => send('ontime');
    el.querySelector('[data-fgx]').onclick = () => { el.querySelector('[data-fgstep1]').hidden = true; el.querySelector('[data-fgstep2]').hidden = false; const t = el.querySelector('[data-fgtime]'); if (t) t.focus(); };
    el.querySelector('[data-fgsave]').onclick = () => { const v = el.querySelector('[data-fgtime]').value; if (!/^\d{1,2}:\d{2}$/.test(v || '')) return toast('اكتب الساعة اللي خلصت فيها'); send(v); };
    el.querySelector('[data-fgback]').onclick = () => bye(false);
    document.body.appendChild(el);
  });
}
async function openCheck(kind) {
  const st0 = ciState(); const open0 = !!(st0.inAt && !st0.outAt);
  if (kind === 'out' && !open0) return toast('انت لسه ما عملتش Check in');
  if (kind === 'in' && open0) return toast('انت عامل Check in من الساعة ' + ciClock(st0.inAt) + '، اعمل Check out الأول');
  if (!open0 && !S.viewAs) { const f = await ciForgotten(); if (f && !(await ciAskForgotten(f))) return; }
  const st = ciState(); const open = !!(st.inAt && !st.outAt);
  const out = open;
  const extra = out ? !!st.extra : ciExtraNow();
  const word = ciWord(out, extra);
  const needTasks = extra && !out && ciNoTasks() && ciHasProjects();
  const hasHrm = !!(window.pulse && window.pulse.hrm);
  let hrmOn = hasHrm && localStorage.getItem('gp_hrm_sync') !== '0';
  let hrmWebOn = !hasHrm && localStorage.getItem('gp_hrm_web') !== '0';
  let hrmSt = hasHrm && window.pulse.hrm.status ? await window.pulse.hrm.status().catch(() => ({ saved: false })) : { saved: false };
  let showCreds = false;
  let text = out && st.in ? ciToOut(st.in) : ciMessage(word);
  modal(`<div class="cihead ${out ? 'out' : ''}"><span class="ciico" aria-hidden="true">${out ? '🌙' : '☀️'}</span><div><h2 style="margin:0">${word}</h2><span class="muted" style="font-size:13px">Goes to <b>PMO TEAM</b> on Google Chat, from your account</span></div></div>
    ${extra && !(!out && ciNoTasks() && !needTasks) ? `<div class="cinote" dir="rtl"><span>${out ? 'الوقت من الـ Check in لحد دلوقتي هيتسجل <b>Extra hours</b> على مشاريع تاسكاتك ويروح للموافقة.' : 'بعد الساعة ٦ الـ Check in بيتحسب <b>Extra hours</b>، ولازم تكون ضايف تاسكاتك علشان الوقت يتحسب على المشروع الصح.'}</span>${needTasks ? '<button class="btn small dark" type="button" id="ciAddTask">+ Add my task</button>' : ''}</div>` : ciNoTasks() ? `<div class="cinote" dir="rtl"><span>مفيش تاسكات متسجلة ليك النهارده، علشان كده الرسالة هتتبعت <b dir="ltr">${CI_FREE}</b>. لو عندك شغل، ضيف تاسك الأول.</span><button class="btn small dark" type="button" id="ciAddTask">+ Add my task</button></div>` : ''}
    <textarea class="field citext" id="ciText" dir="auto" rows="12" aria-label="Message">${esc(text)}</textarea>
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
    <div class="between" style="gap:8px;flex-wrap:wrap"><button class="btn link" type="button" id="ciFresh">↻ Rebuild from my tasks</button>
      <div class="row" style="gap:8px"><button class="btn" type="button" data-close>Cancel</button><button class="btn dark" type="button" id="ciSend">Send ${out ? 'check out' : 'check in'}</button></div></div>`,
  (dlg, close) => {
    ciPopup(out, extra, !out && ciNoTasks(), () => { const at = dlg.querySelector('#ciAddTask'); if (at) return at.click(); close(); const m = document.getElementById('btnMine') || [...document.querySelectorAll('button')].find((x) => /Add my task/.test(x.textContent)); if (m) m.click(); });
    const ta = dlg.querySelector('#ciText'); ta.oninput = () => { text = ta.value; };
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
    const at = dlg.querySelector('#ciAddTask'); if (at) at.onclick = () => { close(); const b = document.getElementById('btnMine') || [...document.querySelectorAll('button')].find((x) => /Add my task/.test(x.textContent) && x !== at); if (b) b.click(); };
    dlg.querySelector('#ciFresh').onclick = () => { text = ciMessage(word); ta.value = text; };
    dlg.querySelector('#ciSend').onclick = async () => {
      if (needTasks) return toast('بعد الساعة ٦ لازم تضيف تاسكاتك الأول علشان الـ Extra hours تتحسب على المشروع');
      const msg = ciDropEmpty(String(ta.value).trim()).trim(); if (!msg) return toast('The message is empty');
      if (S.viewAs) { close(); return toast('Demo view — nothing was sent to the group'); }
      const b = dlg.querySelector('#ciSend'); b.disabled = true;
      // Check out past 8 hours (not a check in after 6 PM, that one is extra anyway): ask first. Both answers go on to the usual Check out (group message, HRM).
      let overtime;
      if (out) {
        b.textContent = 'Checking…';
        const info = await ciOvertimeInfo(st);
        if (info.ask) { overtime = await ciAskOvertime(info); if (overtime === null) { b.disabled = false; b.textContent = 'Send check out'; return; } }
      }
      b.textContent = 'Sending…';
      const send = () => window.pulse.chatSend({ space: (S.data.settings && S.data.settings.chatSpace) || CHAT_SPACE, text: msg });
      try { await send(); }
      catch (e) {
        if (/needs_chat/.test(e.message || '')) {
          try { toast('One-time permission for Google Chat — press Allow'); await window.pulse.auth.signIn(); await send(); }
          catch (e2) { b.disabled = false; b.textContent = 'Send'; return toast('Not sent: ' + (e2.message || e2)); }
        } else { b.disabled = false; b.textContent = 'Send'; return toast('Not sent: ' + (e.message || e)); }
      }
      const now = new Date().toISOString();
      b.textContent = 'Saving…';
      let saved = null;
      if (out) saved = await ciSaveOut(st, msg, now, overtime); else await ciSaveIn(msg, now, extra);
      let hrmMsg = ''; let hrmFail = false;
      if (hasHrm && hrmOn) {
        b.textContent = 'Clocking ' + (out ? 'out' : 'in') + '…';
        try {
          const hr = await window.pulse.hrm.clock(out ? 'out' : 'in');
          if (hr && hr.ok) hrmMsg = hr.already ? ' · GIE HRM already clocked ' + (out ? 'out' : 'in') : ' + Clocked ' + (out ? 'Out' : 'In') + ' on GIE HRM';
          else hrmFail = true;
        } catch (e) { hrmFail = true; }
      }
      close();
      const baseToast = (out ? '🌙 Checked out — see you tomorrow' : (extra ? '☀️ Checked in · extra hours' : '☀️ Checked in — have a good day')) + hrmMsg;
      if (!hasHrm && hrmWebOn) {
        const openHrm = () => window.open('https://employee.gie.xyz/app/dashboard', '_blank', 'noopener');
        const opened = openHrm();
        toast(baseToast, opened ? null : { label: '🕒 Clock ' + (out ? 'Out' : 'In') + ' ↗', run: openHrm });
      } else if (hrmFail) {
        ciHrmFailed(out); // the system tried and it did not go through: say so, with a button to do it by hand
      } else {
        toast(baseToast);
      }
      render();
      if (out && overtime === true) { if (saved && saved.ok) ciCounted(saved.extraHours); else toast('Extra hours were not saved — try again from My Extra Hours'); }
    };
  });
}
