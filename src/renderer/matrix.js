'use strict';
/* ---------- Eisenhower matrix: every task lands in one of four boxes ----------
   Pulse reads the task (title, description, project, due date, hours) and picks the box with AI;
   anyone adding the task can change it with one tap. Hover / tap a box to see what it means, with examples. */

// What each box means, in words a coordinator uses every day, with real PMO examples.
const PRIO_HELP = {
  do: {
    what: 'لو متعملتش النهارده أو بكرة، هتأثر على الإيفنت أو الفرق أو العميل. اعملها الأول.',
    act: 'اعملها دلوقتي',
    ex: ['تأكيد القاعة أو الأتوبيس قبل الإيفنت بيومين', 'راعي أو شريك مستني رد النهارده', 'فورم التسجيل واقف والفرق مش عارفة تسجّل', 'تسليم مطلوب من الإدارة بكرة']
  },
  plan: {
    what: 'بتفرق جامد في نجاح المشروع، بس لسه فيه وقت. حدّدلها يوم في الأسبوع قبل ما تبقى عاجلة. أغلب الشغل المهم هنا.',
    act: 'حدّدلها وقت',
    ex: ['خطة اللوجستيات لإيفنت الشهر الجاي', 'كتابة الـ Rules أو الـ Judging criteria للمسابقة', 'تجهيز محتوى ورشة الأسبوع الجاي', 'متابعة أسبوعية مع الفرق']
  },
  quick: {
    what: 'مطلوبة بسرعة، بس تأثيرها صغير. خلّصها في وقت قصير من غير ما تاخد أحسن وقتك، أو اطلب حد يساعدك فيها.',
    act: 'خلّصها بسرعة أو اطلب مساعدة',
    ex: ['طباعة الشهادات أو الباجات', 'إرسال تذكير بالمعاد للفرق', 'حجز أوضة اجتماع', 'رد على سؤال روتيني على الإيميل']
  },
  later: {
    what: 'مش هتأثر لو اتأجلت. اعملها لما تفضى، أو اسأل الأول: محتاجينها أصلاً؟',
    act: 'لما تفضى',
    ex: ['ترتيب فولدرات الدرايف القديمة', 'تحديث قالب عرض مش مستخدم دلوقتي', 'فكرة لتحسين شكل شيت داخلي']
  }
};
const MX_ORDER = ['do', 'plan', 'quick', 'later']; // grid: urgent+important, important, urgent, neither

/* ---------- the field inside the task forms ---------- */
// f.priority = the box; f.prioBy = 'ai' | 'manual' | ''; f.prioWhy = Pulse's one-line reason
function matrixField(f, id) {
  const cur = PRIO[f.priority] ? f.priority : '';
  const cell = (k) => { const p = PRIO[k]; return `<button type="button" class="mxcell${cur === k ? ' on' : ''}" data-mx="${k}" style="--pc:${p.c};--pb:${p.bg}" aria-pressed="${cur === k}" title="${esc(PRIO_HELP[k].act)}">
      <b dir="rtl">${esc(p.ar)}</b><small>${esc(p.en)}</small>${cur === k && f.prioBy === 'ai' ? '<i class="mxai" aria-label="Chosen by Pulse">✨</i>' : ''}</button>`; };
  const state = f.prioBusy ? '<span class="mxstate busy">✨ Pulse is reading the task…</span>'
    : f.prioBy === 'ai' ? '<span class="mxstate">✨ Pulse picked it · tap to change</span>'
      : f.prioBy === 'manual' ? `<button type="button" class="mxstate link" data-mxask="1">✨ Ask Pulse</button>` : '<span class="mxstate">Write the task — Pulse places it</span>';
  return `<div class="mxf" id="${id}">
    <div class="between"><span class="label">Eisenhower matrix · <span dir="rtl">مصفوفة أيزنهاور</span></span>${state}</div>
    <div class="mxwrap"><span class="mxax top">عاجل</span><span class="mxax top r">مش عاجل</span><span class="mxax side">مهم</span><span class="mxax side b">مش مهم</span>
      <div class="mxgrid">${MX_ORDER.map(cell).join('')}</div></div>
    <div class="mxhelp" dir="rtl">${mxHelpHtml(cur || 'plan', f.prioWhy && cur ? f.prioWhy : '')}</div>
  </div>`;
}
function mxHelpHtml(k, why) {
  const h = PRIO_HELP[k]; const p = PRIO[k];
  return `${why ? `<div class="mxwhy"><span>✨</span> ${esc(why)}</div>` : ''}<div><b style="color:${p.c}">${esc(p.ar)}</b> — ${esc(h.what)}</div>
    <div class="mxex"><span>أمثلة:</span> ${h.ex.map(esc).join(' · ')}</div>`;
}
// Clicks, hover help and the automatic AI pick. read() gives { title, desc, project, due, hours } from the form.
function bindMatrix(dlg, f, id, read) {
  const root = () => dlg.querySelector('#' + id);
  const redrawField = () => { const r = root(); if (!r) return; r.outerHTML = matrixField(f, id); wire(); };
  const wire = () => {
    const r = root(); if (!r) return;
    const help = r.querySelector('.mxhelp');
    r.querySelectorAll('[data-mx]').forEach((b) => {
      b.onclick = () => { f.priority = b.dataset.mx; f.prioBy = 'manual'; f.prioWhy = ''; redrawField(); };
      b.onmouseenter = b.onfocus = () => { help.innerHTML = mxHelpHtml(b.dataset.mx, b.dataset.mx === f.priority ? f.prioWhy : ''); };
      b.onmouseleave = b.onblur = () => { help.innerHTML = mxHelpHtml(f.priority || 'plan', f.prioWhy || ''); };
    });
    const ask = r.querySelector('[data-mxask]'); if (ask) ask.onclick = () => { f.prioBy = ''; run(true); };
  };
  let timer = null;
  const run = async (force) => {
    if (f.prioBy === 'manual' && !force) return;
    const t = read(); const key = [t.title, t.desc, t.due, t.project].join('¦');
    if (String(t.title || '').trim().length < 4) return;
    if (!force && key === f.prioKey) return;
    f.prioKey = key; f.prioBusy = true; redrawField();
    const [res] = await mxClassify([t]);
    if (f.prioKey !== key || f.prioBy === 'manual') { f.prioBusy = false; redrawField(); return; } // typed again / chose by hand meanwhile
    f.prioBusy = false; f.priority = res.q; f.prioWhy = res.why; f.prioBy = 'ai'; redrawField();
    mxBubble(root(), res);
  };
  f.mxRun = run;
  wire();
  const watch = (sel) => { const el = dlg.querySelector(sel); if (el) el.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 1400); }); };
  ['#fTitle', '#fDesc', '#fDue', '#mTitle', '#mNote', '#mDue', '#fProj', '#mProj'].forEach(watch);
  if (!f.prioBy) setTimeout(run, 300); // a suggested task was picked, or the form opened with a title
}
// The little popup next to the matrix: where Pulse put the task and why.
function mxBubble(anchor, res) {
  if (!anchor) return;
  document.querySelectorAll('.mxbubble').forEach((x) => x.remove());
  const p = PRIO[res.q]; const b = document.createElement('div');
  b.className = 'mxbubble'; b.setAttribute('role', 'status'); b.style.setProperty('--pc', p.c);
  b.innerHTML = `<b>✨ Pulse: <span dir="rtl">${esc(p.ar)}</span></b><span dir="rtl">${esc(res.why || PRIO_HELP[res.q].act)}</span><small>${res.ai ? 'tap another box to change it' : 'quick guess (AI busy) · tap to change'}</small>`;
  anchor.appendChild(b);
  setTimeout(() => { b.classList.add('out'); setTimeout(() => b.remove(), 400); }, 6500);
}

/* ---------- classify: the AI on the server, with a careful local guess if it can't answer ---------- */
const MX_CACHE = {};
async function mxClassify(list) {
  const items = list.map((t) => ({ title: String(t.title || '').trim().slice(0, 200), desc: String(t.desc || '').trim().slice(0, 600), project: t.project || '', due: t.due || '', hours: Number(t.hours) || 0 }));
  const out = new Array(items.length); const ask = [];
  items.forEach((t, i) => { const k = JSON.stringify(t); if (MX_CACHE[k]) out[i] = MX_CACHE[k]; else ask.push(i); });
  if (ask.length) {
    let ai = null;
    // the AI gets 12 seconds; after that the careful quick guess is used (the server still finishes and remembers the answer)
    try { ai = await Promise.race([api('classifyTasks', { tasks: ask.map((i) => items[i]), today: todayYmd() }), new Promise((r) => setTimeout(() => r(null), 12000))]); } catch (e) { ai = null; }
    ask.forEach((i, j) => {
      const r = ai && ai[j] && PRIO[ai[j].q] ? { q: ai[j].q, why: String(ai[j].why || ''), ai: true } : Object.assign(mxGuess(items[i]), { ai: false });
      if (r.ai) MX_CACHE[JSON.stringify(items[i])] = r;
      out[i] = r;
    });
  }
  return out;
}
// Working days (Sun–Thu) from today until a date; negative = late.
function mxDaysTo(due) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(due || ''))) return null;
  const a = new Date(todayYmd() + 'T00:00:00'); const b = new Date(due + 'T00:00:00');
  if (b < a) return -1;
  let n = 0; for (const d = new Date(a); d < b; d.setDate(d.getDate() + 1)) { const w = d.getDay(); if (w !== 5 && w !== 6) n++; }
  return n;
}
function mxGuess(t) {
  const txt = (t.title + ' ' + t.desc).toLowerCase();
  const days = mxDaysTo(t.due);
  const urgent = (days !== null && days <= 2) || /عاجل|ضروري|النهارده|النهاردة|حالا|حالاً|فورا|فوراً|بكرة|بكره|urgent|asap|today|tomorrow|now/.test(txt);
  const important = /إيفنت|ايفنت|event|final|نهائي|مسابقة|competition|راعي|sponsor|شريك|partner|عميل|client|وزارة|ministry|تسجيل|registration|فرق|teams|جدول|agenda|rules|judg|تحكيم|ميزانية|budget|عقد|contract|تقرير|report|إدارة|management|قاعة|venue|أمان|safety|launch|kick|ورشة|workshop|تسليم|deliver/.test(txt) || Number(t.hours) >= 6;
  const q = urgent && important ? 'do' : important ? 'plan' : urgent ? 'quick' : 'later';
  const why = (days !== null && days < 0 ? 'معادها عدّى' : days !== null && days <= 2 ? 'معادها قريب' : urgent ? 'مكتوب إنها مستعجلة' : 'مفيش معاد قريب') + ' · ' + (important ? 'وليها أثر على المشروع' : 'وتأثيرها محدود');
  return { q, why };
}

/* ---------- several tasks at once (weekly package): a popup to review every box before sending ---------- */
function mxReview(list) {
  return new Promise(async (resolve) => {
    const g = document.createElement('div'); g.className = 'guard';
    const rows = list.map((t) => ({ t, q: '', why: '', ai: false }));
    const draw = (busy) => {
      g.innerHTML = `<div class="guardcard mxreview" role="dialog" aria-label="Eisenhower matrix">
        <div class="gtop"><span class="gico" aria-hidden="true">✨</span><div><b>Eisenhower matrix · where each task goes</b>
          <span dir="rtl">مصفوفة أيزنهاور — ${busy ? 'Pulse بيقرا التاسكات ويحطها في المصفوفة…' : 'Pulse حط كل تاسك في مكانها. لو عايز تغيّر، دوس على الخانة.'}</span></div></div>
        <div class="mxlist">${rows.map((r, i) => `<div class="mxrow"><div class="mxrt"><b dir="auto">${esc(r.t.title)}</b>${r.why ? `<small dir="rtl">${r.ai ? '✨ ' : ''}${esc(r.why)}</small>` : ''}</div>
          <div class="mxchips">${MX_ORDER.map((k) => `<button type="button" class="mxchip${r.q === k ? ' on' : ''}" data-ri="${i}" data-rq="${k}" style="--pc:${PRIO[k].c};--pb:${PRIO[k].bg}" title="${esc(PRIO_HELP[k].what)}" ${busy ? 'disabled' : ''} dir="rtl">${esc(PRIO[k].ar)}</button>`).join('')}</div></div>`).join('')}</div>
        <div class="mxhelp" dir="rtl" id="mxrHelp">${mxHelpHtml('do', '')}</div>
        <div class="row" style="justify-content:flex-end;gap:8px;margin-top:4px"><button class="btn" type="button" data-r="no">Back</button><button class="btn dark" type="button" data-r="yes" ${busy ? 'disabled' : ''}>Assign ${list.length} task${list.length === 1 ? '' : 's'}</button></div></div>`;
      const help = g.querySelector('#mxrHelp');
      g.querySelectorAll('[data-rq]').forEach((b) => {
        b.onclick = () => { const r = rows[Number(b.dataset.ri)]; r.q = b.dataset.rq; r.why = ''; r.ai = false; draw(false); };
        b.onmouseenter = b.onfocus = () => { help.innerHTML = mxHelpHtml(b.dataset.rq, ''); };
      });
      g.querySelector('[data-r="no"]').onclick = () => { g.remove(); resolve(null); };
      g.querySelector('[data-r="yes"]').onclick = () => { g.remove(); resolve(list.map((t, i) => Object.assign({}, t, { priority: rows[i].q || 'plan' }))); };
    };
    document.body.appendChild(g); draw(true);
    const res = await mxClassify(list.map((t) => ({ title: t.title, desc: t.desc, project: projectLabel(t.projectId), due: t.due, hours: t.hours })));
    res.forEach((r, i) => Object.assign(rows[i], r));
    if (g.isConnected) draw(false);
  });
}

/* ---------- My tasks: the four boxes as tabs ---------- */
function mxTabs(tasks) {
  const open = tasks.filter((t) => t.status === 'open' || t.status === 'notdone');
  const n = (k) => open.filter((t) => prioOf(t) === k).length;
  const cur = S.mxTab || 'all';
  return `<div class="mxtabs" role="tablist">${[['all', 'All', 'الكل', '', open.length]].concat(MX_ORDER.map((k) => [k, PRIO[k].en, PRIO[k].ar, PRIO[k].c, n(k)])).map(([k, en, ar, c, cnt]) =>
    `<button type="button" role="tab" class="mxtab${cur === k ? ' on' : ''}" data-mxtab="${k}" style="--pc:${c || 'var(--ink)'}" aria-selected="${cur === k}" ${k !== 'all' ? `title="${esc(PRIO_HELP[k].what)}"` : ''}><span dir="rtl">${esc(ar)}</span><small>${esc(en)}</small><em>${cnt}</em></button>`).join('')}</div>`;
}
const mxFilter = (tasks) => (!S.mxTab || S.mxTab === 'all' ? tasks : tasks.filter((t) => prioOf(t) === S.mxTab));
function bindMxTabs() { document.querySelectorAll('[data-mxtab]').forEach((b) => (b.onclick = () => { S.mxTab = b.dataset.mxtab; render(); })); }
