/* ---------- HR & Time off: My projects + Evaluation ----------
   My projects: every project the person worked on in a quarter, with short bold points (what they achieved),
   each opening to what was done in that phase and the tasks behind it.
   Evaluation: HR's quarterly sheet (Hasnaa's), the two tabs the person fills (Monthly Achievements + Quarterly
   Summary, Development Plan), written from the real tasks, editable here, then generated as the same .xlsx
   in the person's own Drive (private). Only ever the signed-in person's own work. */

const REC_IMPACT = ['Outstanding', 'Exceeds Requirements', 'Meets Requirements', 'Needs Improvement', 'Unsatisfactory'];
const REC_STATUS = ['Done', 'In progress', 'Delayed'];
const REC_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const recQLabel = (q) => (q ? q.slice(-2) + ' ' + q.slice(0, 4) : '');
const recMonthName = (m) => REC_MONTHS[Number(String(m).slice(5, 7)) - 1] || m;

const REC_SCRIPTS = {};
function recScript(src) {
  if (!REC_SCRIPTS[src]) REC_SCRIPTS[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { delete REC_SCRIPTS[src]; rej(new Error('Could not load ' + src)); }; document.head.appendChild(s); });
  return REC_SCRIPTS[src];
}

function recState() { return S.rec || (S.rec = { q: '', data: null, ai: null, loading: false, aiBusy: false, open: {}, saved: '', err: '' }); }
async function recLoad(q) {
  const R = recState(); if (R.loading) return;
  R.loading = true; R.err = ''; render();
  try {
    const d = await api('myRecord', { q: q || '' });
    R.data = d; R.q = d.q; R.ai = d.ai ? JSON.parse(JSON.stringify(d.ai)) : null; R.open = {};
    R.forEmail = S.viewAs || (S.data && S.data.me && S.data.me.email);
  } catch (e) { R.err = e.message || String(e); }
  R.loading = false; render();
  if (R.data && !R.ai && R.data.projects.length && !R.err) recWrite(false);
}
async function recWrite(ask) {
  const R = recState(); if (R.aiBusy || !R.data) return;
  if (ask && R.data.edited && !confirm('Rewrite from your tasks? The edits you made here will be replaced.\nتكتبه تاني من تاسكاتك؟ التعديلات اللي عملتها هنا هتتمسح.')) return;
  R.aiBusy = true; R.err = ''; render();
  const q = R.q;
  try {
    const d = await api('myRecordAi', { q });
    if (R.q === q) { R.ai = d.ai; R.data.ai = d.ai; R.data.aiHash = d.aiHash; R.data.edited = false; }
  } catch (e) { R.err = /no_tasks/.test(e.message) ? 'No tasks in this quarter yet.' : /ai_busy|ai_not_set/.test(e.message) ? 'The writer is busy right now. Try again in a minute. · مشغول دلوقتي، جرّب كمان دقيقة.' : (e.message || String(e)); }
  R.aiBusy = false; render();
}
// edits on the Evaluation page are saved a moment after the last change
function recEdited() {
  const R = recState(); R.saved = 'Saving…'; const s = $('#recSaved'); if (s) s.textContent = R.saved;
  clearTimeout(recEdited._t);
  recEdited._t = setTimeout(async () => {
    try { await api('myRecordSave', { q: R.q, ai: R.ai }); R.data.edited = true; R.saved = 'Saved'; } catch (e) { R.saved = 'Not saved: ' + (e.message || e); }
    const el = $('#recSaved'); if (el) el.textContent = R.saved;
  }, 1200);
}

function recQuarterBar() {
  const R = recState(); const qs = (R.data && R.data.quarters) || [];
  if (qs.length < 2) return '';
  return `<div class="seg mini recq" role="group" aria-label="Quarter">${qs.map((q) => `<button type="button" class="${q === R.q ? 'on' : ''}" data-recq="${esc(q)}">${esc(recQLabel(q))}</button>`).join('')}</div>`;
}
function recBindQuarter() {
  $('#view').querySelectorAll('[data-recq]').forEach((b) => (b.onclick = () => { if (b.dataset.recq !== recState().q) recLoad(b.dataset.recq); }));
}
// shared top of both pages: loading, errors, the writer at work, "new tasks since"
function recGate() {
  const R = recState(); const me = S.viewAs || (S.data && S.data.me && S.data.me.email);
  if (!R.data && !R.loading && !R.err) { recLoad(''); return '<div class="card empty">Loading your quarter… <span class="ar" dir="rtl">بجيب شغل الكوارتر…</span></div>'; }
  if (R.data && R.forEmail !== me && !R.loading) { recLoad(''); return '<div class="card empty">Loading…</div>'; }
  if (R.loading) return '<div class="card empty">Loading your quarter… <span class="ar" dir="rtl">بجيب شغل الكوارتر…</span></div>';
  if (!R.data) return `<div class="card empty">${esc(R.err || 'Could not load.')}<div style="margin-top:12px"><button class="btn small dark" type="button" id="recRetry">Try again</button></div></div>`;
  return '';
}
function recStatusLine() {
  const R = recState(); const d = R.data;
  if (R.aiBusy) return `<div class="recnote busy"><span class="recspin" aria-hidden="true"></span><span>Writing your quarter from your tasks… <span class="ar" dir="rtl">بكتب الكوارتر من تاسكاتك… ثواني</span></span></div>`;
  if (R.err) return `<div class="recnote err"><span>${esc(R.err)}</span><button class="btn small" type="button" data-recwrite>Try again</button></div>`;
  if (R.ai && d.aiHash && d.aiHash !== d.hash) return `<div class="recnote"><span>New or changed tasks since this was written. <span class="ar" dir="rtl">فيه تاسكات جديدة من آخر مرة.</span></span><button class="btn small dark" type="button" data-recwrite>Update</button></div>`;
  return '';
}
function recBindCommon() {
  const r = $('#recRetry'); if (r) r.onclick = () => recLoad(recState().q);
  $('#view').querySelectorAll('[data-recwrite]').forEach((b) => (b.onclick = () => recWrite(true)));
  recBindQuarter();
}

/* ---------- My projects ---------- */
function renderWork() {
  const R = recState(); const gate = recGate();
  if (gate) { $('#view').innerHTML = gate; return recBindCommon(); }
  const d = R.data; const ai = R.ai;
  const story = (pid) => ((ai && ai.story) || []).find((x) => String(x.projectId) === String(pid));
  const taskRow = (t) => `<li><span class="rt">${esc(t.title)}</span><span class="rm">${esc(fmtDate(t.day))} · ${r1(t.hours)} h${t.status !== 'Done' ? ' · ' + esc(t.status) : ''}</span></li>`;
  const cards = d.projects.map((p) => {
    const st = story(p.id); const pts = (st && st.points) || [];
    const used = {}; pts.forEach((pt) => (pt.taskIds || []).forEach((id) => { used[id] = 1; }));
    const rest = p.tasks.filter((t) => !used[t.id]);
    const ptHtml = pts.map((pt, i) => {
      const key = p.id + ':' + i; const on = !!R.open[key];
      const ts = (pt.taskIds || []).map((id) => p.tasks.find((t) => t.id === id)).filter(Boolean);
      return `<div class="recpt ${on ? 'on' : ''}"><button type="button" class="recpthead" data-recpt="${esc(key)}" aria-expanded="${on}"><b class="ar" dir="rtl">${esc(pt.title)}</b><span class="chev" aria-hidden="true">›</span></button>
        ${on ? `<div class="recdet"><p class="ar" dir="rtl">${esc(pt.detail)}</p>${ts.length ? `<ul class="rectasks">${ts.map(taskRow).join('')}</ul>` : ''}</div>` : ''}</div>`;
    }).join('');
    const restKey = p.id + ':rest'; const restOn = !!R.open[restKey];
    const restHtml = rest.length ? `<div class="recpt rest ${restOn ? 'on' : ''}"><button type="button" class="recpthead" data-recpt="${esc(restKey)}" aria-expanded="${restOn}"><span>${pts.length ? 'Other tasks' : 'Tasks'} (${rest.length})</span><span class="chev" aria-hidden="true">›</span></button>
      ${restOn ? `<div class="recdet"><ul class="rectasks">${rest.map(taskRow).join('')}</ul></div>` : ''}</div>` : '';
    return `<div class="card recproj"><div class="rechead">${typeof pjDot === 'function' ? pjDot(p.id) : ''}<h3>${esc(p.name)}</h3>
      <span class="recmeta">${r1(p.hours)} h · ${p.count} task${p.count === 1 ? '' : 's'} · ${esc(fmtDate(p.start))} – ${esc(fmtDate(p.end))}</span></div>
      ${!pts.length && R.aiBusy ? '<div class="recghost"></div><div class="recghost short"></div>' : ''}${ptHtml}${restHtml}</div>`;
  }).join('');
  const total = d.projects.reduce((a, p) => a + p.hours, 0);
  $('#view').innerHTML = `<div class="stack" style="gap:14px">
    <div class="row rectop">${recQuarterBar()}<span class="muted">${d.projects.length} project${d.projects.length === 1 ? '' : 's'} · ${r1(total)} h in ${esc(recQLabel(d.q))}</span>
      ${ai && !R.aiBusy ? '<button class="btn small link" type="button" data-recwrite>Rewrite</button>' : ''}</div>
    ${recStatusLine()}
    ${d.projects.length ? cards : `<div class="card empty">No tasks in ${esc(recQLabel(d.q))} yet. <span class="ar" dir="rtl">مفيش تاسكات في الكوارتر ده لسه.</span></div>`}
  </div>`;
  recBindCommon();
  $('#view').querySelectorAll('[data-recpt]').forEach((b) => (b.onclick = () => { R.open[b.dataset.recpt] = !R.open[b.dataset.recpt]; renderWork(); }));
}

/* ---------- Evaluation (HR's sheet) ---------- */
function renderEval() {
  const R = recState(); const gate = recGate();
  if (gate) { $('#view').innerHTML = gate; return recBindCommon(); }
  const d = R.data; const ai = R.ai;
  if (!ai) {
    $('#view').innerHTML = `<div class="stack" style="gap:14px"><div class="row rectop">${recQuarterBar()}</div>${recStatusLine()}
      ${d.projects.length ? (R.aiBusy ? '' : `<div class="card empty">Your evaluation for ${esc(recQLabel(d.q))} is not written yet.<div style="margin-top:12px"><button class="btn dark" type="button" data-recwrite>Write it from my tasks</button></div></div>`)
        : `<div class="card empty">No tasks in ${esc(recQLabel(d.q))} yet. <span class="ar" dir="rtl">مفيش تاسكات في الكوارتر ده لسه.</span></div>`}</div>`;
    return recBindCommon();
  }
  const opt = (list, v) => list.map((x) => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const months = (ai.months || []).map((m, mi) => `<div class="recmonth"><div class="recmh">Month ${mi + 1}: ${esc(recMonthName(m.month))}</div>
      <div class="rectable" role="table">
        <div class="recrow head" role="row"><span>Project</span><span>Description</span><span>Start Date</span><span>End Date</span><span>Impact</span><span>Status</span><span></span></div>
        ${(m.rows || []).map((r, ri) => `<div class="recrow" role="row" data-m="${mi}" data-r="${ri}">
          <textarea class="field" data-k="project" rows="3" aria-label="Project">${esc(r.project)}</textarea>
          <textarea class="field" data-k="description" rows="3" aria-label="Description">${esc(r.description)}</textarea>
          <input class="field" type="date" data-k="start" value="${esc(r.start)}" aria-label="Start Date">
          <input class="field" type="date" data-k="end" value="${esc(r.end)}" aria-label="End Date">
          <select class="field" data-k="impact" aria-label="Impact">${opt(REC_IMPACT, r.impact)}</select>
          <select class="field" data-k="status" aria-label="Status">${opt(REC_STATUS, r.status)}</select>
          <button class="btn small link recdel" type="button" data-del="${mi}:${ri}" aria-label="Remove row">✕</button></div>`).join('')}
      </div><button class="btn small link" type="button" data-add="${mi}">+ Add row</button></div>`).join('');
  const sm = ai.summary || {};
  const sumRows = [['top', 'Top Achievements'], ['contributions', 'Key Contributions'], ['challenges', 'Challenges Faced'], ['solutions', 'Solutions Provided'], ['learnings', 'Key Learnings']];
  const dev = ai.development || [];
  while (dev.length < 2) dev.push({ goal: '', impact: 'Outstanding' });
  const name = (S.data.me && S.data.me.name) || '';
  $('#view').innerHTML = `<div class="stack" style="gap:14px">
    <div class="row rectop">${recQuarterBar()}<span class="muted">Written from your real tasks. Change anything, it is saved here. <span class="ar" dir="rtl">اتكتب من تاسكاتك الحقيقية، عدّل أي حاجة وبتتحفظ.</span></span>
      <span class="recsaved" id="recSaved" aria-live="polite">${esc(R.saved || '')}</span>${R.aiBusy ? '' : '<button class="btn small link" type="button" data-recwrite>Rewrite</button>'}</div>
    ${recStatusLine()}
    <div class="card recsheet"><div class="recsheet-h"><h3>Monthly Achievements</h3><span class="muted">${esc(recQLabel(d.q))}</span></div>${months}</div>
    <div class="card recsheet"><div class="recsheet-h"><h3>Quarterly Summary</h3></div>
      ${sumRows.map(([k, l]) => `<label class="recsum"><span class="label">${l}</span><textarea class="field" data-sum="${k}" rows="2">${esc(sm[k] || '')}</textarea></label>`).join('')}</div>
    <div class="card recsheet"><div class="recsheet-h"><h3>Development Plan (5%)</h3><span class="muted">Score is your manager's</span></div>
      ${dev.slice(0, 2).map((g, i) => `<div class="recdev"><textarea class="field" data-dev="${i}" rows="3" aria-label="Goal ${i + 1}" placeholder="Goal">${esc(g.goal)}</textarea><select class="field" data-devi="${i}" aria-label="Impact">${opt(REC_IMPACT, g.impact)}</select></div>`).join('')}</div>
    <div class="card recgen"><div><b>HR's sheet, filled</b><span class="muted">${esc(name)} · ${esc(recQLabel(d.q))} · the other tabs stay for your managers and HR. Saved in your own Drive, only you can see it.<br><span class="ar" dir="rtl">نفس شيت حسناء متملي، بيتحفظ في الدرايف بتاعك ومحدش غيرك يشوفه.</span></span></div>
      <button class="btn dark" type="button" id="recGen" ${R.genBusy ? 'disabled' : ''}>${R.genBusy ? 'Generating…' : 'Generate ' + esc(d.q.slice(-2)) + ' sheet'}</button></div>
  </div>`;
  recBindCommon();
  const root = $('#view');
  root.querySelectorAll('.recrow[data-m] [data-k]').forEach((el) => (el.oninput = el.onchange = () => {
    const row = el.closest('.recrow'); const r = ai.months[+row.dataset.m].rows[+row.dataset.r]; r[el.dataset.k] = el.value; recEdited();
  }));
  root.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { const [mi, ri] = b.dataset.del.split(':').map(Number); ai.months[mi].rows.splice(ri, 1); recEdited(); renderEval(); }));
  root.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => { const m = ai.months[+b.dataset.add]; m.rows.push({ projectId: '', project: '', description: '', start: m.month + '-01', end: m.month + '-01', impact: 'Outstanding', status: 'Done' }); recEdited(); renderEval(); }));
  root.querySelectorAll('[data-sum]').forEach((el) => (el.oninput = () => { ai.summary = ai.summary || {}; ai.summary[el.dataset.sum] = el.value; recEdited(); }));
  root.querySelectorAll('[data-dev]').forEach((el) => (el.oninput = () => { ai.development = dev; dev[+el.dataset.dev].goal = el.value; recEdited(); }));
  root.querySelectorAll('[data-devi]').forEach((el) => (el.onchange = () => { ai.development = dev; dev[+el.dataset.devi].impact = el.value; recEdited(); }));
  $('#recGen').onclick = () => recGenerate();
}

async function recGenerate() {
  const R = recState(); if (R.genBusy || !R.ai) return;
  R.genBusy = true; renderEval();
  try {
    const me = S.data.me || {};
    const b64 = await recBuildXlsx(R.ai, { name: me.name || '', title: (R.data.me && R.data.me.title) || me.title || '', q: R.q });
    const fname = `${(me.name || 'GIE').replace(/[\\/:*?"<>|]/g, '')} - ${String((R.data.me && R.data.me.title) || me.title || '').replace(/[\\/:*?"<>|]/g, '')} - Performance Report ${R.q.slice(-2)} ${R.q.slice(0, 4)}.xlsx`;
    const f = await driveUploadWithConsent({ name: fname, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', base64: b64, access: 'private' });
    R.genBusy = false; renderEval();
    modal(`<h2>Your sheet is ready</h2><p class="muted" style="margin:6px 0 0;line-height:1.6">${esc(f.name)}<br>Saved in your own Google Drive (My Drive). Only you can see it. <span class="ar" dir="rtl">اتحفظ في الدرايف بتاعك، ومحدش غيرك يشوفه.</span></p>
      <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn link" type="button" data-close>Close</button><button class="btn dark" type="button" id="recOpen">Open it</button></div>`,
    (dlg, close) => { dlg.querySelector('#recOpen').onclick = () => { nLink(f.url); close(); }; });
  } catch (e) { R.genBusy = false; renderEval(); if (!/needs_drive/.test(e.message || '')) toast('Could not make the sheet: ' + (e.message || e)); }
}

/* ---------- the .xlsx: HR's template, two tabs filled ---------- */
const recX = (v) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const recStr = (ref, s, v) => (String(v == null ? '' : v) === '' ? `<c r="${ref}" s="${s}"/>` : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${recX(v)}</t></is></c>`);
function recSerial(ymd) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '')); if (!m) return null; return (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000; }
const recDate = (ref, s, ymd) => { const n = recSerial(ymd); return n == null ? `<c r="${ref}" s="${s}"/>` : `<c r="${ref}" s="${s}"><v>${n}</v></c>`; };
// put a value in a cell that the template already has (keeps its style)
function recSet(xml, ref, value) {
  const re = new RegExp(`<c r="${ref}"( s="\\d+")?[^>]*?(?:/>|>[\\s\\S]*?</c>)`);
  const m = re.exec(xml); if (!m) return xml;
  const s = (m[1] || ' s="0"').match(/\d+/)[0];
  return xml.replace(re, recStr(ref, s, value));
}
function recMonthlySheet(xml, ai) {
  const rows = {}; const put = (r, cell) => { (rows[r] = rows[r] || []).push(cell); };
  const merges = ['A1:F1', 'I1:J1'];
  // Quarterly Summary (I/J, rows 1–7), as in the template
  const sm = ai.summary || {};
  [['top', 'Top Achievements'], ['contributions', 'Key Contributions'], ['challenges', 'Challenges Faced'], ['solutions', 'Solutions Provided'], ['learnings', 'Key Learnings']].forEach(([k, l], i) => {
    const r = 3 + i; const odd = i % 2 === 0;
    put(r, { c: 'I', x: recStr('I' + r, odd ? 10 : 16, l) }); put(r, { c: 'J', x: recStr('J' + r, odd ? 11 : 19, sm[k] || '') });
  });
  put(1, { c: 'A', x: recStr('A1', 1, 'Monthly Achievements') }); ['B', 'C', 'D', 'E'].forEach((c) => put(1, { c, x: `<c r="${c}1" s="2"/>` })); put(1, { c: 'F', x: '<c r="F1" s="3"/>' });
  put(1, { c: 'I', x: recStr('I1', 5, 'Quarterly Summary') }); put(1, { c: 'J', x: '<c r="J1" s="3"/>' });
  put(2, { c: 'I', x: recStr('I2', 8, 'Category') }); put(2, { c: 'J', x: recStr('J2', 8, 'Description') });
  const dateRefs = []; const impRefs = []; const stRefs = [];
  let r = 2;
  (ai.months || []).forEach((m, mi) => {
    put(r, { c: 'A', x: recStr('A' + r, 7, `Month ${mi + 1}: ${recMonthName(m.month)}`) }); ['B', 'C', 'D', 'E'].forEach((c) => put(r, { c, x: `<c r="${c}${r}" s="2"/>` })); put(r, { c: 'F', x: `<c r="F${r}" s="3"/>` });
    merges.push(`A${r}:F${r}`);
    const h = r + 1;
    [['A', 9, 'Project '], ['B', 8, 'Description'], ['C', 9, 'Start Date'], ['D', 9, 'End Date'], ['E', 8, 'Impact'], ['F', 8, 'Status']].forEach(([c, s, v]) => put(h, { c, x: recStr(c + h, s, v) }));
    const list = (m.rows || []).filter((x) => String(x.project || x.description || '').trim());
    const n = Math.max(list.length, 3); const first = h + 1;
    for (let i = 0; i < n; i++) {
      const rr = first + i; const x = list[i] || {}; const odd = i % 2 === 0;
      const st = odd ? { A: 12, B: 11, C: 14, D: 14, E: 11, F: 11 } : { A: 21, B: 19, C: 25, D: 25, E: 19, F: 19 };
      put(rr, { c: 'A', x: recStr('A' + rr, st.A, x.project || '') });
      put(rr, { c: 'B', x: recStr('B' + rr, st.B, x.description || '') });
      put(rr, { c: 'C', x: recDate('C' + rr, st.C, x.project ? x.start : '') });
      put(rr, { c: 'D', x: recDate('D' + rr, st.D, x.project ? x.end : '') });
      put(rr, { c: 'E', x: recStr('E' + rr, st.E, x.project ? x.impact : '') });
      put(rr, { c: 'F', x: recStr('F' + rr, st.F, x.project ? x.status : '') });
    }
    const last = first + n - 1;
    dateRefs.push(`C${first}:D${last}`); impRefs.push(`E${first}:E${last}`); stRefs.push(`F${first}:F${last}`);
    r = last + 1; // the next month starts right under, as in HR's sheet
  });
  const order = 'ABCDEFGHIJ';
  const sheetData = '<sheetData>' + Object.keys(rows).map(Number).sort((a, b) => a - b).map((n) =>
    `<row r="${n}">${rows[n].sort((a, b) => order.indexOf(a.c) - order.indexOf(b.c)).map((x) => x.x).join('')}</row>`).join('') + '</sheetData>';
  let out = xml.replace(/<sheetData>[\s\S]*?<\/sheetData>|<sheetData\/>/, sheetData);
  out = out.replace(/<mergeCells[\s\S]*?<\/mergeCells>/, `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`);
  // the Impact / Status lists and the date check follow the new rows
  let k = 0; const sq = [dateRefs.join(' '), impRefs.join(' '), stRefs.join(' ')];
  out = out.replace(/(<dataValidation [^>]*?sqref=")[^"]*(")/g, (all, a, b) => (k < 3 ? a + sq[k++] + b : all));
  return out;
}
async function recBuildXlsx(ai, meta) {
  await recScript('vendor/jszip.min.js'); await recScript('vendor/eval-template.js');
  const zip = await window.JSZip.loadAsync(window.EVAL_TPL, { base64: true });
  const f1 = 'xl/worksheets/sheet1.xml'; const f2 = 'xl/worksheets/sheet2.xml'; const f5 = 'xl/worksheets/sheet5.xml';
  let s1 = await zip.file(f1).async('string');
  s1 = recSet(s1, 'B1', meta.name); s1 = recSet(s1, 'B2', meta.title); s1 = recSet(s1, 'B6', meta.q.slice(-2) + ' -' + meta.q.slice(0, 4));
  zip.file(f1, s1);
  zip.file(f2, recMonthlySheet(await zip.file(f2).async('string'), ai));
  let s5 = await zip.file(f5).async('string'); const dev = ai.development || [];
  s5 = recSet(s5, 'A2', (dev[0] || {}).goal || ''); s5 = recSet(s5, 'B2', (dev[0] || {}).goal ? (dev[0].impact || '') : '');
  s5 = recSet(s5, 'A3', (dev[1] || {}).goal || ''); s5 = recSet(s5, 'B3', (dev[1] || {}).goal ? (dev[1].impact || '') : '');
  zip.file(f5, s5);
  return zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
}
