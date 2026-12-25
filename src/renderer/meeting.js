'use strict';
/* GIE Pulse — Meeting Mode (offline room or direct online Meet audio).
   Records audio, asks Gemini to distinguish speakers, separates past status updates from new action items,
   writes literal tasks, and sends a draft ONLY to the manager who recorded it — with Ignore or Approve & Send. */

const MT = { rec: null, chunks: [], segments: [], segTimer: 0, stream: null, sysStream: null, ctx: null, t0: 0, timer: 0, paused: false, busy: false, draft: null, mime: '', wake: null, active: false };
const MT_GUESTS = [
  { name: 'Sondos', dept: 'Marketing' },
  { name: 'Youssef', dept: 'Marketing' },
  { name: 'Sabbagh', dept: 'Art' },
  { name: 'Abdelrahman', dept: 'IT' },
  { name: 'Kholoud', dept: 'IT' }
];
const mtDraftKey = () => 'gp_mt_draft_' + String(((S.realMe || (S.data && S.data.me) || {}).email) || 'me').toLowerCase();
function mtSaveDraft(d) { MT.draft = d; try { if (d) localStorage.setItem(mtDraftKey(), JSON.stringify(d)); else localStorage.removeItem(mtDraftKey()); } catch (e) {} }
function mtLoadDraft() { if (MT.draft) return MT.draft; try { const d = JSON.parse(localStorage.getItem(mtDraftKey()) || 'null'); if (d) MT.draft = d; return d; } catch (e) { return null; } }
async function mtWake(on) {
  MT.active = !!on;
  if (!on) { try { if (MT.wake) await MT.wake.release(); } catch (e) {} MT.wake = null; return; }
  if (navigator.wakeLock && !MT.wake) { try { MT.wake = await navigator.wakeLock.request('screen'); MT.wake.addEventListener('release', () => { MT.wake = null; }); } catch (e) {} }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && MT.active) mtWake(true); });
function mtDb() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no_idb'));
    const req = indexedDB.open('gp_meeting_db', 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('pend')) req.result.createObjectStore('pend'); };
    req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error);
  });
}
async function mtSavePending(data) { try { const db = await mtDb(); const tx = db.transaction('pend', 'readwrite'); tx.objectStore('pend').put(data, mtDraftKey()); } catch (e) {} }
async function mtGetPending() { try { const db = await mtDb(); return await new Promise((res) => { const r = db.transaction('pend', 'readonly').objectStore('pend').get(mtDraftKey()); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); } catch (e) { return null; } }
async function mtClearPending() { try { const db = await mtDb(); db.transaction('pend', 'readwrite').objectStore('pend').delete(mtDraftKey()); } catch (e) {} }
function mtRestore() {
  if (!S.data) return;
  const d = mtLoadDraft();
  if (d) {
    if (typeof nPush === 'function') nPush({ key: 'mt_draft_' + (d._at || '1'), icon: '🎙️', title: 'ملخص الميتينج جاهز للمراجعة', sub: (d.action_items || []).length + ' تاسك مقترحة · راجع واعتمد أو تجاهل', go: 'مراجعة', tone: 'gold', stay: 300000, action: () => showMeetingDraft(d) });
    return;
  }
  mtGetPending().then((p) => {
    if (p && p.segs && p.segs.length && typeof nPush === 'function') {
      nPush({ key: 'mt_pend_' + (p.at || '1'), icon: '🎙️', title: 'في تسجيل ميتينج لسه متلخصش', sub: 'اضغط هنا عشان نكمل تلخيصه من غير ما يضيع', go: 'تلخيص', tone: 'gold', stay: 300000, action: () => mtProcessPending(p) });
    }
  });
}

function mtButton() {
  if (!S.data) { const old = $('#mtBtn'); if (old) old.remove(); return; }
  if ($('#mtBtn')) return;
  const b = document.createElement('button');
  b.id = 'mtBtn'; b.type = 'button'; b.className = 'mt-btn';
  b.title = 'Meeting Mode — record & summarize offline or online meetings';
  b.innerHTML = '<span class="mt-dot" aria-hidden="true"></span><span class="mt-t"><span>Meeting</span><i dir="rtl">تسجيل اجتماع</i></span>';
  b.onclick = openMeetingModal;
  let dock = $('#pulseDock');
  if (!dock) { dock = document.createElement('div'); dock.id = 'pulseDock'; dock.className = 'pulse-dock'; document.body.appendChild(dock); }
  dock.appendChild(b);
}

async function mtCalDetect(users) {
  if (!window.pulse || !window.pulse.calendarDetails) return null;
  try {
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const to = new Date(from); to.setDate(to.getDate() + 1);
    const list = await window.pulse.calendarDetails(from.toISOString(), to.toISOString());
    const now = Date.now();
    const cur = list.filter((m) => !m.all_day).map((m) => ({ m, diff: Math.abs(Date.parse(m.start) - now) }))
      .filter((x) => Date.parse(x.m.end) >= now - 30 * 60000 && Date.parse(x.m.start) <= now + 60 * 60000)
      .sort((a, b) => a.diff - b.diff)[0];
    if (!cur) return null;
    const names = (cur.m.people || []).map((p) => String(p).toLowerCase());
    const matched = users.filter((u) => {
      const nm = cleanName(u.name).toLowerCase(); const first = nm.split(' ')[0];
      return names.some((n) => n.includes(nm) || nm.includes(n) || (first.length > 2 && n.includes(first)));
    }).map((u) => String(u.email).toLowerCase());
    return { title: cur.m.private ? '' : (cur.m.title || ''), matched };
  } catch (e) { return null; }
}

function cleanAudioMime(m) {
  const base = String(m || 'audio/webm').split(';')[0].trim().toLowerCase();
  return base === 'audio/x-m4a' ? 'audio/mp4' : (base || 'audio/webm');
}

/* ---------- DEDICATED VOICE PRINT SCREEN (record freely, preview & press OK to save) ---------- */
function openVoicePrintModal(onDone) {
  if (!S.data) return;
  const me = S.data.me || {};
  const meEmail = String(me.email || '').toLowerCase();
  const first = cleanName(me.name || '').split(' ')[0] || 'أنا';
  const hasVp = (S.data.voiceSamplesReady || []).map((x) => String(x).toLowerCase()).includes(meEmail);
  let state = 'idle'; // idle | rec | preview | saving
  let rec = null; let stream = null; let chunks = []; let t0 = 0; let timer = 0;
  let actx = null; let raf = 0; let maxT = 0; let pendingBlob = null; let previewUrl = '';

  const stopTracks = () => {
    clearInterval(timer); clearTimeout(maxT); cancelAnimationFrame(raf);
    timer = 0; maxT = 0; raf = 0;
    try { if (stream) stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
    try { if (actx) actx.close().catch(() => {}); } catch (e) {}
    stream = null; actx = null;
  };
  const dropPreview = () => { if (previewUrl) { try { URL.revokeObjectURL(previewUrl); } catch (e) {} previewUrl = ''; } pendingBlob = null; };

  modal(`<h2>🎤 My Voice Print · بصمة صوتي</h2>
    <p class="muted" style="margin:0;font-size:13px" dir="rtl">سجّل صوتك مرة واحدة عشان الذكاء الاصطناعي يعرف صوتك في أي اجتماع ويكتبلك تاسكاتك باسمك بدقة.</p>
    <div id="vpBody" class="stack" style="gap:12px"></div>`, (dlg, close) => {
    const finishRec = async () => {
      if (state !== 'rec' || !rec) return;
      if (Date.now() - t0 < 2500) return toast('اتكلم على الأقل 3 ثواني عشان الصوت يكون واضح');
      await new Promise((res) => { rec.onstop = res; if (rec.state !== 'inactive') rec.stop(); else res(); });
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      stopTracks(); rec = null; chunks = [];
      if (blob.size < 800) { state = 'idle'; draw(); return toast('مفيش صوت اتسجل — تأكد إن المايك شغال'); }
      dropPreview();
      pendingBlob = blob;
      previewUrl = URL.createObjectURL(blob);
      state = 'preview';
      draw();
    };
    const saveVoice = async () => {
      if (!pendingBlob) return;
      const blob = pendingBlob;
      state = 'saving'; draw();
      try {
        const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
        await call('saveVoiceSample', { audioBase64: b64, mimeType: cleanAudioMime(blob.type) });
        if (!S.data.voiceSamplesReady) S.data.voiceSamplesReady = [];
        if (!S.data.voiceSamplesReady.map((x) => String(x).toLowerCase()).includes(meEmail)) S.data.voiceSamplesReady.push(meEmail);
        dropPreview();
        modal.onClose = null; close();
        toast('✓ تم حفظ بصمة صوتك بنجاح');
        if (typeof onDone === 'function') onDone();
      } catch (e) {
        state = 'preview'; draw();
        toast('تعذر حفظ الصوت: ' + (e.message || e));
      }
    };

    const draw = () => {
      const box = dlg.querySelector('#vpBody');
      if (!box) return;
      if (state === 'saving') {
        box.innerHTML = `<div class="card" style="text-align:center;padding:28px;background:var(--paper)"><div style="font-weight:700;font-size:15px">جاري حفظ بصمة صوتك…</div></div>`;
        return;
      }
      if (state === 'preview') {
        box.innerHTML = `
          <div class="card stack" style="padding:18px;background:var(--paper);gap:10px">
            <div style="font-weight:700;font-size:14px" dir="rtl">اسمع تسجيلك الأول للتأكد إنه واضح، وبعدها دوس <b>OK</b>:</div>
            <audio controls src="${previewUrl}" style="width:100%"></audio>
          </div>
          <div class="row" style="gap:8px;justify-content:space-between">
            <button class="btn" type="button" id="vpRetry">🔄 إعادة التسجيل</button>
            <button class="btn dark" type="button" id="vpOk" style="flex:1;min-height:46px">✓ OK · حفظ بصمة الصوت</button>
          </div>`;
        box.querySelector('#vpRetry').onclick = () => { dropPreview(); state = 'idle'; draw(); };
        box.querySelector('#vpOk').onclick = saveVoice;
        return;
      }
      if (state === 'rec') {
        box.innerHTML = `
          <div class="note" style="background:var(--paper);font-size:13px;line-height:1.6" dir="rtl">
            اتكلم براحتك أي كلام طبيعي (من 4 لـ 10 ثواني)، أو اقرا الجملة دي:<br>
            <b>"أهلاً، أنا ${esc(first)} من فريق GIE، بنراجع النهارده التاسكات والـ deadline."</b>
          </div>
          <div class="card stack" style="text-align:center;padding:22px;background:var(--paper);gap:10px">
            <div class="mono" id="vpClock" style="font-size:34px;font-weight:800;color:var(--over-t)">00:00</div>
            <div class="vp-meter"><i id="vpLvl"></i></div>
            <div class="muted" style="font-size:12px" dir="rtl">بتسجل دلوقتي… لما تخلص كلامك دوس <b>خلصت · معاينة</b></div>
          </div>
          <div class="row" style="gap:8px;justify-content:space-between">
            <button class="btn" type="button" id="vpCancel">إلغاء</button>
            <button class="btn dark" type="button" id="vpStop" style="flex:1;min-height:46px">⏹ خلصت كلام · معاينة وحفظ</button>
          </div>`;
        box.querySelector('#vpCancel').onclick = () => {
          try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {}
          stopTracks(); rec = null; chunks = []; state = 'idle'; draw();
        };
        box.querySelector('#vpStop').onclick = finishRec;
        return;
      }
      box.innerHTML = `
        <div class="vp-card">
          <div>
            <b>${esc(cleanName(me.name || meEmail))}</b>
            <div class="muted" style="font-size:12px">${hasVp ? '✓ بصمة صوتك متسجلة وجاهزة' : 'لسه مسجلتش بصمة صوتك'}</div>
          </div>
          <span class="pill" style="background:${hasVp ? 'var(--calm-bg)' : 'var(--work-bg)'};color:${hasVp ? 'var(--calm-t)' : 'var(--work-t)'}">${hasVp ? 'Ready' : 'Not set'}</span>
        </div>
        <div class="note" style="background:var(--paper);font-size:13px;line-height:1.6" dir="rtl">
          لما تدوس <b>ابدأ التسجيل</b>، هتتكلم براحتك 4–10 ثواني وبعدها تسمع صوتك وتدوس <b>OK</b>:<br>
          <b>"أهلاً، أنا ${esc(first)} من فريق GIE، بنراجع النهارده التاسكات والـ deadline."</b>
        </div>
        <button class="btn dark" type="button" id="vpGo" style="min-height:48px">🎙️ ابدأ تسجيل بصمة الصوت</button>`;
      box.querySelector('#vpGo').onclick = async () => {
        try {
          if (window.pulse && window.pulse.micAccess) { const ok = await window.pulse.micAccess(); if (!ok) return toast('Microphone permission needed'); }
          stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, sampleRate: 16000, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
          const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
          const opts = Object.assign({ audioBitsPerSecond: 24000 }, mime ? { mimeType: mime } : {});
          rec = new MediaRecorder(stream, opts);
          chunks = []; t0 = Date.now();
          rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
          rec.start(250);
          state = 'rec'; draw();
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (Ctx) {
            actx = new Ctx();
            if (actx.state === 'suspended') await actx.resume();
            const an = actx.createAnalyser(); an.fftSize = 256;
            actx.createMediaStreamSource(stream).connect(an);
            const buf = new Uint8Array(an.frequencyBinCount);
            const tickLvl = () => {
              const bar = $('#vpLvl');
              if (!bar || state !== 'rec') return;
              an.getByteTimeDomainData(buf);
              let max = 0; for (let i = 0; i < buf.length; i++) max = Math.max(max, Math.abs(buf[i] - 128));
              bar.style.width = Math.min(100, Math.max(8, Math.round((max / 64) * 100))) + '%';
              raf = requestAnimationFrame(tickLvl);
            };
            raf = requestAnimationFrame(tickLvl);
          }
          timer = setInterval(() => {
            const c = $('#vpClock');
            if (c) { const s = Math.floor((Date.now() - t0) / 1000); c.textContent = '00:' + String(s).padStart(2, '0'); }
          }, 250);
          maxT = setTimeout(() => { if (state === 'rec') finishRec(); }, 12000);
        } catch (e) { stopTracks(); state = 'idle'; draw(); toast('تعذر فتح المايك: ' + (e.message || e)); }
      };
    };

    modal.onClose = () => {
      try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {}
      stopTracks(); dropPreview();
    };
    draw();
  });
}

function openProfileModal() {
  if (!S.data) return;
  const me = S.data.me || {};
  const meEmail = String(me.email || '').toLowerCase();
  const hasVp = (S.data.voiceSamplesReady || []).map((x) => String(x).toLowerCase()).includes(meEmail);
  modal(`<h2>👤 My Profile</h2>
    <div class="row" style="gap:12px;align-items:center">
      ${avatar(me)}
      <div><div style="font-weight:700;font-size:16px">${esc(me.name || meEmail)}</div>
        <div class="muted" style="font-size:12.5px">${esc(meEmail)} · ${esc(me.roles.includes('superadmin') && !S.viewAs ? 'Super admin' : roleTitle(me))}</div></div>
    </div>
    <div class="vp-card">
      <div><b>🎤 Voice Print · بصمة صوتي</b><div class="muted" style="font-size:12px" dir="rtl">${hasVp ? '✓ متسجلة — الذكاء الاصطناعي بيميز صوتك في الميتينج' : 'سجّل صوتك مرة واحدة للتيست والتعرف عليك في الاجتماعات'}</div></div>
      <button class="btn small ${hasVp ? '' : 'dark'}" type="button" id="profVp">${hasVp ? 'اختبار / تحديث' : 'سجّل صوتك'}</button>
    </div>`, (dlg, close) => {
    dlg.querySelector('#profVp').onclick = () => { close(); openVoicePrintModal(); };
  });
}

async function openMeetingModal() {
  if (!S.data) return;
  if (mtLoadDraft()) return showMeetingDraft(MT.draft);
  if (MT.rec && MT.rec.state !== 'inactive') return showMeetingRecording();
  const pend = await mtGetPending();
  if (pend && pend.segs && pend.segs.length) {
    return modal(`<h2>🎙️ Unfinished Meeting Summary</h2>
      <p class="muted" style="margin:0;font-size:13px" dir="rtl">في تسجيل ميتينج محفوظ على جهازك لسه متلخصش (بسبب قفل الشاشة أو انقطاع النت).</p>
      <div class="row" style="gap:8px;justify-content:space-between;margin-top:8px">
        <button class="btn" type="button" id="mtPendDrop" style="color:var(--over-t)">تجاهل ومسح</button>
        <button class="btn dark" type="button" id="mtPendGo" style="flex:1;min-height:44px">🔄 استكمال التلخيص دلوقتي</button>
      </div>`, (dlg, close) => {
      dlg.querySelector('#mtPendDrop').onclick = async () => { await mtClearPending(); close(); openMeetingModal(); };
      dlg.querySelector('#mtPendGo').onclick = () => { close(); mtProcessPending(pend); };
    });
  }

  const users = (S.data.users || []).filter((u) => !/\.demo@/.test(u.email));
  const leaf = (S.data.projects || []).filter((p) => !(S.data.projects || []).some((c) => String(c.parent) === String(p.id)));
  const meEmail = String((S.data.me || {}).email || '').toLowerCase();
  const sel = new Set([meEmail]);
  const readySet = new Set((S.data.voiceSamplesReady || []).map((x) => String(x).toLowerCase()));
  const guestSel = new Set(); const customGuests = [];
  let title = ''; let projId = ''; let mixOnline = false; let calNote = ''; let calChecked = false; let gName = ''; let gDept = 'Marketing';

  const draw = (dlg, close) => {
    const hasMyVp = readySet.has(meEmail);
    const allGuests = MT_GUESTS.concat(customGuests);
    const pickedNames = users.filter((u) => sel.has(String(u.email).toLowerCase())).map((u) => cleanName(u.name).split(' ')[0]);
    const guestCount = guestSel.size;
    dlg.querySelector('#mtBody').innerHTML = `
      ${calNote ? `<div class="note" style="background:var(--calm-bg);color:var(--calm-t);font-size:12px;padding:7px 10px">📅 ${esc(calNote)}</div>` : ''}
      ${document.documentElement.classList.contains('mobile') ? '' : `<div class="grid g2" style="gap:8px">
        <button type="button" class="mt-mode${!mixOnline ? ' on' : ''}" data-mtm="0"><b>🏢 Offline Meeting</b><span>قاعة / مكتب · مايك الجهاز</span></button>
        <button type="button" class="mt-mode${mixOnline ? ' on' : ''}" data-mtm="1"><b>💻 Online Meeting</b><span>Meet / Zoom · صوت الاجتماع + المايك</span></button>
      </div>`}
      <label class="stack" style="gap:6px"><span class="label">Meeting topic <span class="muted" style="font-weight:400">· optional</span></span>
        <input class="field" id="mtTitle" value="${esc(title)}" placeholder="e.g. SeaPerch weekly sync" dir="auto"></label>
      <label class="stack" style="gap:6px"><span class="label">Main project <span class="muted" style="font-weight:400">· optional</span></span>
        <select class="field" id="mtProj"><option value="">Mixed / Auto-detect</option>${leaf.map((p) => `<option value="${esc(p.id)}" ${String(projId) === String(p.id) ? 'selected' : ''}>${esc(projectLabel(p.id))}</option>`).join('')}</select></label>
      <div class="vp-card">
        <div>
          <b style="font-size:13px">🎤 بصمة صوتي (لتمييز صوتك)</b>
          <div class="muted" style="font-size:12px" dir="rtl">${hasMyVp ? '✓ بصمتك متسجلة وجاهزة' : 'سجّل صوتك مرة واحدة قبل الاجتماع'}</div>
        </div>
        <button type="button" class="btn small ${hasMyVp ? '' : 'dark'}" id="mtVp">${hasMyVp ? 'تحديث / تيست' : 'تسجيل صوتي'}</button>
      </div>
      <details class="mt-fold">
        <summary><span>👥 الحضور والضيوف · ${esc(pickedNames.join('، ') || 'أنت فقط')}${guestCount ? ' + ' + guestCount + ' ضيف' : ''}</span><span>تعديل ▾</span></summary>
        <div class="stack" style="gap:10px;padding-top:10px">
          <div class="muted" style="font-size:11.5px" dir="rtl">فريق PMO اللي في الميتينج (بيسحبهم تلقائي من Google Calendar لو موجودين):</div>
          <div class="chips">${users.map((u) => {
            const em = String(u.email).toLowerCase();
            return `<button type="button" class="chip${sel.has(em) ? ' on' : ''}" data-mtwho="${esc(em)}">${readySet.has(em) ? '🎤 ' : ''}${esc(cleanName(u.name))}</button>`;
          }).join('')}</div>
          <div class="muted" style="font-size:11.5px" dir="rtl">ضيوف من أقسام تانية (Marketing / Art / IT — بالأسامي عشان AI يفرّق التزامات كل واحد):</div>
          <div class="chips">${allGuests.map((g, idx) => {
            const k = g.name + '|' + g.dept;
            return `<button type="button" class="chip${guestSel.has(k) ? ' on' : ''}" data-mtg="${idx}">${esc(g.name)} · ${esc(g.dept)}</button>`;
          }).join('')}</div>
          <div class="row" style="gap:6px;flex-wrap:wrap"><input class="field" id="mtGn" value="${esc(gName)}" placeholder="Add guest name" style="min-height:34px;flex:1;min-width:120px" dir="auto"><input class="field" id="mtGd" value="${esc(gDept)}" placeholder="Dept" style="min-height:34px;width:105px"><button class="btn small" type="button" id="mtGadd">+ Add</button></div>
        </div>
      </details>
      <div class="note" style="background:var(--calm-bg);color:var(--calm-t);font-size:12.5px" dir="rtl">
        ${isCoordinatorOnly() ? 'الملخص والتاسكات اللي تخصك بس بيوصلولك للمراجعة الأول — تقدر تعدّل أو تتجاهل المحضر قبل ما ينزل في تاسكاتك.' : 'الملخص والتاسكات المقترحة بيوصلولك <b>إنت كمسودة للمراجعة الأول</b> — ولما تعتمدها بتتحفظ في تابة <b>Meetings</b> وتتبعت للتيم للموافقة.'}
      </div>
      <button class="btn dark" type="button" id="mtStart" style="min-height:48px">${mixOnline ? '💻 Start Online Meeting' : '🎙️ Start Offline Meeting'}</button>`;
    dlg.querySelectorAll('[data-mtm]').forEach((b) => (b.onclick = () => { mixOnline = b.dataset.mtm === '1'; draw(dlg, close); }));
    dlg.querySelector('#mtTitle').oninput = (e) => { title = e.target.value; };
    dlg.querySelector('#mtProj').onchange = (e) => { projId = e.target.value; };
    dlg.querySelector('#mtGn').oninput = (e) => { gName = e.target.value; };
    dlg.querySelector('#mtGd').oninput = (e) => { gDept = e.target.value; };
    dlg.querySelector('#mtGadd').onclick = () => { if (!gName.trim()) return; const g = { name: gName.trim(), dept: gDept.trim() || 'External' }; customGuests.push(g); guestSel.add(g.name + '|' + g.dept); gName = ''; draw(dlg, close); };
    dlg.querySelectorAll('[data-mtg]').forEach((b) => (b.onclick = () => { const g = allGuests[Number(b.dataset.mtg)]; const k = g.name + '|' + g.dept; if (guestSel.has(k)) guestSel.delete(k); else guestSel.add(k); draw(dlg, close); }));
    dlg.querySelectorAll('[data-mtwho]').forEach((b) => (b.onclick = () => {
      const em = b.dataset.mtwho; if (sel.has(em)) sel.delete(em); else sel.add(em); draw(dlg, close);
    }));
    dlg.querySelector('#mtVp').onclick = () => { close(); openVoicePrintModal(() => openMeetingModal()); };
    dlg.querySelector('#mtStart').onclick = async () => {
      const guests = allGuests.filter((g) => guestSel.has(g.name + '|' + g.dept));
      close();
      await startMeetingRecording({ title: title.trim(), projId, attendees: [...sel], guests, mixOnline });
    };
    if (!calChecked) {
      calChecked = true;
      mtCalDetect(users).then((c) => {
        if (!c || !dlg.isConnected) return;
        if (c.title && !title) title = c.title;
        (c.matched || []).forEach((em) => sel.add(em));
        calNote = 'Auto-filled from your Google Calendar' + (c.title ? ': ' + c.title : '');
        draw(dlg, close);
      }).catch(() => {});
    }
  };
  modal('<h2>🎙️ Meeting Mode</h2><p class="muted" style="margin:0;font-size:13px">Works directly for offline room meetings or online Google Meet calls.</p><div class="stack" id="mtBody"></div>', draw);
}

async function startMeetingRecording(opts) {
  try {
    if (window.pulse && window.pulse.micAccess) { const ok = await window.pulse.micAccess(); if (!ok) return toast('Microphone permission needed'); }
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, sampleRate: 16000, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    MT.stream = mic; MT.sysStream = null; MT.ctx = null;
    let recordStream = mic;

    if (opts.mixOnline && navigator.mediaDevices.getDisplayMedia) {
      try {
        const sys = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
        sys.getVideoTracks().forEach((t) => t.stop());
        if (sys.getAudioTracks().length) {
          MT.sysStream = sys;
          const Ctx = window.AudioContext || window.webkitAudioContext;
          const ctx = new Ctx(); MT.ctx = ctx;
          if (ctx.state === 'suspended') await ctx.resume();
          const dest = ctx.createMediaStreamDestination();
          ctx.createMediaStreamSource(mic).connect(dest);
          ctx.createMediaStreamSource(sys).connect(dest);
          recordStream = dest.stream;
        }
      } catch (e) { toast('Continuing with microphone only'); }
    }

    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
    MT.mime = cleanAudioMime(mime || 'audio/webm');
    MT.chunks = []; MT.segments = []; MT.paused = false; MT.t0 = Date.now(); MT.opts = opts;
    const recOpts = Object.assign({ audioBitsPerSecond: 24000 }, mime ? { mimeType: mime } : {});
    const spawnRec = () => {
      const r = new MediaRecorder(recordStream, recOpts);
      r.ondataavailable = (e) => { if (e.data && e.data.size > 0) MT.chunks.push(e.data); };
      r.start(1000);
      MT.rec = r;
    };
    spawnRec();
    // For 1.5-2h+ meetings: rotate cleanly into valid audio segments every 10 minutes (24 kbps -> ~1.8 MB/segment, faster Gemini analysis)
    clearInterval(MT.segTimer);
    MT.segTimer = setInterval(async () => {
      if (!MT.rec || MT.rec.state !== 'recording') return;
      const prev = MT.rec;
      await new Promise((res) => { prev.onstop = res; try { prev.stop(); } catch (e) { res(); } });
      if (MT.chunks.length) {
        MT.segments.push(new Blob(MT.chunks, { type: MT.mime || 'audio/webm' }));
        MT.chunks = [];
      }
      if (MT.stream) spawnRec();
    }, 10 * 60 * 1000);
    mtWake(true);
    const btn = $('#mtBtn'); if (btn) btn.classList.add('live');
    showMeetingRecording();
  } catch (e) {
    stopMeetingStreams();
    toast('Could not start meeting mic: ' + (e.message || e));
  }
}

function stopMeetingStreams() {
  clearInterval(MT.timer); MT.timer = 0;
  clearInterval(MT.segTimer); MT.segTimer = 0;
  mtWake(false);
  try { if (MT.stream) MT.stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
  try { if (MT.sysStream) MT.sysStream.getTracks().forEach((t) => t.stop()); } catch (e) {}
  try { if (MT.ctx) MT.ctx.close().catch(() => {}); } catch (e) {}
  MT.stream = null; MT.sysStream = null; MT.ctx = null; MT.rec = null;
  const btn = $('#mtBtn'); if (btn) btn.classList.remove('live');
}

function showMeetingRecording() {
  const fmtT = (ms) => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  modal(`<h2>🎙️ Recording meeting…</h2>
    <p class="muted" style="margin:0;font-size:13px">${esc((MT.opts && MT.opts.title) || 'Listening for decisions, updates & action items')}</p>
    <div class="card" style="text-align:center;padding:24px;background:var(--paper)">
      <div class="mono" id="mtClock" style="font-size:36px;font-weight:800">${fmtT(Date.now() - MT.t0)}</div>
      <div class="muted" id="mtRecSt" style="font-size:12.5px;margin-top:4px">${MT.paused ? 'Paused' : 'Listening… speak naturally'}</div>
    </div>
    <div class="row" style="gap:8px;justify-content:space-between;flex-wrap:wrap">
      <button class="btn" type="button" id="mtPause">${MT.paused ? 'Resume' : 'Pause'}</button>
      <button class="btn" type="button" id="mtDiscard" style="color:var(--over-t)">Ignore &amp; Cancel</button>
      <button class="btn dark" type="button" id="mtStop" style="flex:1;min-height:44px">Finish &amp; Summarize ✨</button>
    </div>`, (dlg, close) => {
    clearInterval(MT.timer);
    MT.timer = setInterval(() => { const el = $('#mtClock'); if (el && !MT.paused) el.textContent = fmtT(Date.now() - MT.t0); }, 500);
    modal.onClose = () => { clearInterval(MT.timer); };
    dlg.querySelector('#mtPause').onclick = () => {
      if (!MT.rec) return;
      if (MT.paused) { MT.rec.resume(); MT.paused = false; } else { MT.rec.pause(); MT.paused = true; }
      dlg.querySelector('#mtPause').textContent = MT.paused ? 'Resume' : 'Pause';
      dlg.querySelector('#mtRecSt').textContent = MT.paused ? 'Paused' : 'Listening… speak naturally';
    };
    dlg.querySelector('#mtDiscard').onclick = () => {
      try { if (MT.rec && MT.rec.state !== 'inactive') MT.rec.stop(); } catch (e) {}
      stopMeetingStreams(); MT.chunks = []; modal.onClose = null; close();
      toast('Meeting discarded — nothing saved');
    };
    dlg.querySelector('#mtStop').onclick = async () => {
      const rec = MT.rec; if (!rec) return;
      dlg.querySelector('#mtStop').disabled = true;
      dlg.querySelector('#mtStop').textContent = 'Analyzing meeting…';
      await new Promise((res) => { rec.onstop = res; if (rec.state !== 'inactive') rec.stop(); else res(); });
      const segs = MT.segments.slice();
      if (MT.chunks.length) segs.push(new Blob(MT.chunks, { type: MT.mime || 'audio/webm' }));
      const opts = MT.opts || {};
      stopMeetingStreams(); MT.chunks = []; MT.segments = [];
      const totalSize = segs.reduce((a, b) => a + b.size, 0);
      if (totalSize < 1200) { modal.onClose = null; close(); return toast('Recording was too short'); }
      const pend = { segs, mime: MT.mime, opts, at: Date.now() };
      await mtSavePending(pend);
      modal.onClose = null; close();
      await mtProcessPending(pend);
    };
  });
}

async function mtProcessPending(pend) {
  const segs = pend.segs || []; const opts = pend.opts || {}; const defMime = pend.mime || 'audio/webm';
  const toB64 = (bl) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(bl); });
  mtWake(true);
  let statusEl = null;
  const closeWait = modal(`<h2>⏳ Analyzing meeting…</h2>
    <p class="muted" style="margin:0;font-size:13px" dir="rtl">بنلخّص الاجتماع ونفرّق التاسكات… خلي الشاشة مفتوحة لحظات (لو قفلت، التسجيل محفوظ وهيكمل).</p>
    <div class="card" style="text-align:center;padding:24px;background:var(--paper)"><div id="mtAnaSt" style="font-weight:700">Uploading &amp; analyzing audio…</div></div>`);
  statusEl = $('#mtAnaSt');
  try {
    let result;
    if (segs.length === 1 && segs[0].size <= 13 * 1024 * 1024) {
      const b64 = await toB64(segs[0]);
      result = await call('analyzeMeeting', { audioBase64: b64, mimeType: cleanAudioMime(segs[0].type || defMime), attendees: opts.attendees || [], guests: opts.guests || [], projectHint: opts.projId || '', title: opts.title || '' });
    } else {
      const merged = { speakers_heard: [], absent_invited: [], summary: [], decisions: [], status_updates: [], action_items: [], guest_commitments: [] };
      for (let i = 0; i < segs.length; i++) {
        const bl = segs[i]; if (bl.size < 800 || bl.size > 14 * 1024 * 1024) continue;
        if (statusEl) statusEl.textContent = 'Analyzing part ' + (i + 1) + '/' + segs.length + '…';
        const part = await call('analyzeMeeting', { audioBase64: await toB64(bl), mimeType: cleanAudioMime(bl.type || defMime), attendees: opts.attendees || [], guests: opts.guests || [], projectHint: opts.projId || '', title: (opts.title || 'Meeting') + ' (Part ' + (i + 1) + '/' + segs.length + ')' });
        if (Array.isArray(part.speakers_heard)) merged.speakers_heard.push(...part.speakers_heard);
        if (Array.isArray(part.absent_invited)) merged.absent_invited.push(...part.absent_invited);
        if (part.summary) merged.summary.push(part.summary);
        if (Array.isArray(part.decisions)) merged.decisions.push(...part.decisions);
        if (Array.isArray(part.status_updates)) merged.status_updates.push(...part.status_updates);
        if (Array.isArray(part.action_items)) merged.action_items.push(...part.action_items);
        if (Array.isArray(part.guest_commitments)) merged.guest_commitments.push(...part.guest_commitments);
      }
      const seenSp = new Set();
      const uniqSp = merged.speakers_heard.filter((s) => { const k = String((s && (s.email || s.name)) || '').toLowerCase(); if (!k || seenSp.has(k)) return false; seenSp.add(k); return true; });
      const uniqAbs = [...new Set(merged.absent_invited)].filter((n) => !uniqSp.some((s) => String(s.name || '').toLowerCase() === String(n || '').toLowerCase()));
      result = { speakers_heard: uniqSp, absent_invited: uniqAbs, summary: merged.summary.join(' — '), decisions: merged.decisions, status_updates: merged.status_updates, action_items: merged.action_items, guest_commitments: merged.guest_commitments };
    }
    result._meta = { title: opts.title || 'Team meeting', projectId: opts.projId || '', attendees: opts.attendees || [], guests: opts.guests || [] };
    result._at = Date.now();
    await mtClearPending();
    mtSaveDraft(result);
    closeWait();
    if (typeof rgSound === 'function') rgSound();
    if (typeof nPush === 'function') nPush({ key: 'mt' + Date.now(), icon: '🎙️', title: 'ملخص الميتينج جاهز للمراجعة', sub: (result.action_items || []).length + ' تاسك مقترحة · راجع واعتمد أو تجاهل', go: 'مراجعة', tone: 'gold', stay: 300000, action: () => showMeetingDraft(MT.draft) });
    showMeetingDraft(MT.draft);
  } catch (e) {
    closeWait();
    if (typeof nPush === 'function') nPush({ key: 'mt_err_' + Date.now(), icon: '⚠️', title: 'فشل تلخيص الميتينج — التسجيل لسه محفوظ', sub: 'اضغط هنا لما النت يظبط عشان نكمل التلخيص', go: 'إعادة المحاولة', tone: 'gold', stay: 300000, action: () => mtProcessPending(pend) });
    toast('Meeting analysis failed (saved locally): ' + (e.message || e));
  } finally {
    mtWake(false);
  }
}

function showMeetingDraft(draft) {
  if (!draft) return;
  const coOnly = isCoordinatorOnly();
  const meEmail = String((S.data.me || {}).email || '').toLowerCase();
  const users = (S.data.users || []).filter((u) => !/\.demo@/.test(u.email));
  const leaf = (S.data.projects || []).filter((p) => !(S.data.projects || []).some((c) => String(c.parent) === String(p.id)));
  const rawItems = draft.action_items || [];
  const items = (coOnly ? rawItems.filter((x) => String(x.assignee_email || '').toLowerCase() === meEmail) : rawItems).map((x) => Object.assign({ on: true }, x));
  const updates = draft.status_updates || [];
  const guests = draft.guest_commitments || [];
  const speakers = Array.isArray(draft.speakers_heard) ? draft.speakers_heard : [];
  const absent = Array.isArray(draft.absent_invited) ? draft.absent_invited : [];
  const meta = draft._meta || {};

  const draw = (dlg, close) => {
    dlg.querySelector('#mtDraft').innerHTML = `
      ${(speakers.length || absent.length) ? `<div class="note" style="background:var(--paper);font-size:12px;line-height:1.5" dir="auto">
        ${speakers.length ? `<div><b>🎤 Present &amp; heard:</b> ${speakers.map((s) => `${esc(s.name || s.email || '')}${s.method === 'voice_print' ? ' (🎤 voice)' : ''}`).join(' · ')}</div>` : ''}
        ${absent.length ? `<div style="margin-top:3px;color:var(--muted)"><b>Invited, didn't speak:</b> ${absent.map((n) => esc(n)).join(' · ')}</div>` : ''}
      </div>` : ''}
      <div class="note" style="background:var(--paper);color:var(--ink);font-size:13.5px;line-height:1.6" dir="auto">
        <b>Summary · الملخص:</b> ${esc(draft.summary || '—')}
        ${(draft.decisions || []).length ? `<div style="margin-top:6px"><b>Decisions · القرارات:</b><ul style="margin:4px 0 0;padding-inline-start:18px">${draft.decisions.map((d) => `<li>${esc(d)}</li>`).join('')}</ul></div>` : ''}
      </div>
      ${updates.length ? `<div class="note" style="background:var(--calm-bg);color:var(--calm-t);font-size:12.5px;line-height:1.5" dir="auto">
        <b>Status updates · ما تم إنجازه (ليست تاسكات جديدة):</b>
        <ul style="margin:4px 0 0;padding-inline-start:18px">${updates.map((u) => `<li><b>${esc(u.who || '')}:</b> ${esc(u.what || '')}</li>`).join('')}</ul>
      </div>` : ''}
      ${guests.length ? `<div class="note" style="background:#F3F0FA;color:#3F2A6B;font-size:12.5px;line-height:1.5" dir="auto">
        <b>External guests · التزامات الفرق التانية:</b>
        <ul style="margin:4px 0 0;padding-inline-start:18px">${guests.map((g) => `<li><b>${esc(g.who || '')} (${esc(g.dept || '')}):</b> ${esc(g.what || '')}</li>`).join('')}</ul>
      </div>` : ''}
      <div class="stack" style="gap:8px">
        <div class="between"><span class="label">Proposed PMO tasks (${items.filter((x) => x.on).length} selected)</span><span class="muted" style="font-size:11.5px">Review &amp; edit before sending</span></div>
        ${items.length ? items.map((it, i) => {
          const isMe = String(it.assignee_email || '').toLowerCase() === meEmail;
          return `<div class="card" style="padding:10px 12px;border:1px solid var(--line);border-radius:12px;opacity:${it.on ? '1' : '.5'}">
          <div class="between" style="gap:8px;margin-bottom:4px">
            <span class="pill" style="font-size:11px;background:${isMe ? 'var(--calm-bg)' : 'var(--paper)'};color:${isMe ? 'var(--calm-t)' : 'var(--ink)'}">${isMe ? 'Assign to my tasks' : 'Assign to ' + esc(cleanName(userBy(it.assignee_email).name || it.assignee_name || it.assignee_email))}</span>
            <button type="button" class="btn link" data-mtrm="${i}" style="color:var(--over-t);padding:0 6px" title="Remove">✕</button>
          </div>
          <div class="between" style="gap:8px;margin-bottom:6px">
            <label class="row" style="gap:8px;cursor:pointer;flex:1"><input type="checkbox" data-mton="${i}" ${it.on ? 'checked' : ''}><input class="field" data-mtt="${i}" value="${esc(it.title)}" style="min-height:32px;font-weight:600" dir="auto"></label>
          </div>
          <textarea class="field" rows="2" data-mtd="${i}" dir="auto" style="font-size:12.5px;margin-bottom:6px">${esc(it.desc || '')}</textarea>
          <div class="grid g2" style="gap:6px">
            <select class="field" data-mtu="${i}" style="min-height:32px;font-size:12px" ${coOnly ? 'disabled' : ''}>${users.map((u) => `<option value="${esc(String(u.email).toLowerCase())}" ${String(it.assignee_email).toLowerCase() === String(u.email).toLowerCase() ? 'selected' : ''}>${esc(cleanName(u.name))}</option>`).join('')}</select>
            <select class="field" data-mtp="${i}" style="min-height:32px;font-size:12px">${leaf.map((p) => `<option value="${esc(p.id)}" ${String(it.project_id) === String(p.id) ? 'selected' : ''}>${esc(projectLabel(p.id))}</option>`).join('')}</select>
            <select class="field" data-mts="${i}" style="min-height:32px;font-size:12px">${['easy', 'medium', 'hard', 'veryLarge', 'grandDay'].map((s) => `<option value="${s}" ${it.size === s ? 'selected' : ''}>${esc(sizeName[s] || s)} · ${S.data.settings.sizes[s] || ''} IU</option>`).join('')}</select>
            <select class="field" data-mtq="${i}" style="min-height:32px;font-size:12px">${['do', 'plan', 'quick', 'later'].map((q) => `<option value="${q}" ${it.priority === q ? 'selected' : ''}>${esc(PRIO[q].ar)}</option>`).join('')}</select>
          </div>
        </div>`; }).join('') : '<div class="muted" style="font-size:13px">No new PMO tasks were assigned in this meeting.</div>'}
      </div>
      <div class="row" style="gap:8px;justify-content:space-between;margin-top:6px">
        <button class="btn" type="button" id="mtIgnore" style="color:var(--over-t)">Ignore meeting · تجاهل</button>
        <button class="btn dark" type="button" id="mtApprove">${coOnly ? 'Save to Meetings &amp; My Tasks' : 'Approve, Save &amp; Send Tasks'}</button>
      </div>`;

    dlg.querySelectorAll('[data-mton]').forEach((c) => (c.onchange = () => { items[Number(c.dataset.mton)].on = c.checked; draw(dlg, close); }));
    dlg.querySelectorAll('[data-mtrm]').forEach((b) => (b.onclick = () => { items.splice(Number(b.dataset.mtrm), 1); draw(dlg, close); }));
    dlg.querySelectorAll('[data-mtt]').forEach((el) => (el.oninput = () => { items[Number(el.dataset.mtt)].title = el.value; }));
    dlg.querySelectorAll('[data-mtd]').forEach((el) => (el.oninput = () => { items[Number(el.dataset.mtd)].desc = el.value; }));
    dlg.querySelectorAll('[data-mtu]').forEach((el) => (el.onchange = () => { items[Number(el.dataset.mtu)].assignee_email = el.value; draw(dlg, close); }));
    dlg.querySelectorAll('[data-mtp]').forEach((el) => (el.onchange = () => { items[Number(el.dataset.mtp)].project_id = el.value; }));
    dlg.querySelectorAll('[data-mts]').forEach((el) => (el.onchange = () => { items[Number(el.dataset.mts)].size = el.value; }));
    dlg.querySelectorAll('[data-mtq]').forEach((el) => (el.onchange = () => { items[Number(el.dataset.mtq)].priority = el.value; }));

    dlg.querySelector('#mtIgnore').onclick = () => { mtSaveDraft(null); close(); toast('Meeting ignored — nothing sent'); };
    dlg.querySelector('#mtApprove').onclick = async () => {
      const chosen = items.filter((x) => x.on && String(x.title || '').trim() && x.assignee_email && x.project_id);
      dlg.querySelector('#mtApprove').disabled = true;
      dlg.querySelector('#mtApprove').textContent = 'Saving…';
      draft._req = draft._req || ('m' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)); // pressing Save again saves the meeting once
      try {
        await call('saveMeeting', {
          reqId: draft._req, title: meta.title || 'Team meeting', projectId: meta.projectId || '', attendees: meta.attendees || [], guests: meta.guests || [],
          summary: draft.summary || '', decisions: draft.decisions || [], status_updates: updates, guest_commitments: guests,
          tasks: chosen.map((x) => ({ projectId: x.project_id, title: String(x.title).trim(), size: x.size || 'medium', hours: S.data.settings.sizes[x.size] || 3, assignee: x.assignee_email, due: x.due || '', desc: String(x.desc || '').trim(), attachments: [], priority: x.priority || 'plan' }))
        });
        mtSaveDraft(null); close();
        toast('Meeting saved' + (chosen.length ? ' · ' + chosen.length + ' task(s) sent' : ''));
        await refresh();
      } catch (e) {
        dlg.querySelector('#mtApprove').disabled = false;
        dlg.querySelector('#mtApprove').textContent = coOnly ? 'Save to Meetings & My Tasks' : 'Approve, Save & Send Tasks';
        toast('Error: ' + (e.message || e));
      }
    };
  };
  modal('<h2>📋 Meeting Draft Review</h2><p class="muted" style="margin:0;font-size:12.5px">Only visible to you until you approve.</p><div class="stack" id="mtDraft"></div>', draw);
}

/* ---------- MEETINGS TAB (bilingual EN + AR archive & PDF export) ---------- */
function mtJson(v) { try { const a = typeof v === 'string' ? JSON.parse(v || '[]') : v; return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function meetingHtmlDoc(m) {
  const dec = mtJson(m.decisions); const upd = mtJson(m.statusUpdates); const act = mtJson(m.actionItems); const gst = mtJson(m.guestCommitments);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:"Segoe UI",Arial,sans-serif;color:#14201E;margin:28px;font-size:12.5px}
    h1{margin:0 0 4px;font-size:22px}.meta{color:#6E7874;font-size:11.5px;margin-bottom:16px}
    .box{background:#F4F2EB;border-radius:10px;padding:12px 14px;margin-bottom:14px;line-height:1.6}
    table{width:100%;border-collapse:collapse;margin-bottom:16px}th{text-align:left;font-size:10.5px;color:#45443F;border-bottom:2px solid #14201E;padding:6px 4px}
    td{padding:6px 4px;border-bottom:1px solid #E5E3DB;vertical-align:top}
  </style></head><body>
    <h1>${esc(m.title || 'Team meeting')}</h1>
    <div class="meta">Recorded by · تم التسجيل بواسطة: ${esc(cleanName(userBy(m.recordedBy).name || m.recordedBy))} · ${esc(fmtDate(m.recordedAt))}</div>
    <div class="box" dir="auto"><b>Summary · الملخص:</b> ${esc(m.summary || '—')}
      ${dec.length ? `<div style="margin-top:6px"><b>Decisions · القرارات:</b><ul>${dec.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</div>
    ${act.length ? `<table><tr><th>Owner · المسؤول</th><th>Project · المشروع</th><th>Task · التاسك</th><th>Difficulty · الصعوبة</th></tr>
      ${act.map((a) => `<tr><td>${esc(cleanName(userBy(a.assignee).name || a.assignee))}</td><td>${esc(projectLabel(a.projectId))}</td><td dir="auto">${esc(a.title)}</td><td>${esc(sizeName[a.size] || a.size || '')}</td></tr>`).join('')}</table>` : ''}
    ${gst.length ? `<table><tr><th>Guest · الضيف</th><th>Team · القسم</th><th>Commitment · المطلوب</th></tr>
      ${gst.map((g) => `<tr><td>${esc(g.who || '')}</td><td>${esc(g.dept || '')}</td><td dir="auto">${esc(g.what || '')}</td></tr>`).join('')}</table>` : ''}
    ${upd.length ? `<div class="box" dir="auto"><b>Status updates · ما تم إنجازه:</b><ul>${upd.map((u) => `<li><b>${esc(u.who || '')}:</b> ${esc(u.what || '')}</li>`).join('')}</ul></div>` : ''}
  </body></html>`;
}
function renderMeetings() {
  const list = (S.data && S.data.meetingsLog) || [];
  $('#titlebar').innerHTML = `<div><p>Saved meeting minutes, decisions &amp; commitments · ملخصات الاجتماعات</p><h1>Meetings</h1></div>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn ghost" type="button" id="btnMtVp">🎤 My voice print</button><button class="btn light" type="button" id="btnNewMt">🎙️ Record meeting</button></div>`;
  $('#btnNewMt').onclick = openMeetingModal;
  $('#btnMtVp').onclick = () => openVoicePrintModal(() => render());
  if (!list.length) {
    $('#view').innerHTML = '<div class="card empty">No saved meetings yet. Tap 🎙️ Meeting to record one.<span class="ar" dir="rtl">لسه مفيش اجتماعات محفوظة.. ابدأ اجتماع جديد من زرار المايك.</span></div>';
    return;
  }
  $('#view').innerHTML = `<div class="stack" style="gap:14px">${list.map((m, idx) => {
    const dec = mtJson(m.decisions); const upd = mtJson(m.statusUpdates); const act = mtJson(m.actionItems); const gst = mtJson(m.guestCommitments);
    return `<article class="card stack" style="gap:10px">
      <div class="between" style="gap:10px;flex-wrap:wrap">
        <div><h3 style="margin:0;font-size:17px" dir="auto">${esc(m.title || 'Team meeting')}</h3>
          <div class="muted" style="font-size:12px">Recorded by · بواسطة <b>${esc(cleanName(userBy(m.recordedBy).name || m.recordedBy))}</b> · ${esc(fmtDate(m.recordedAt))}${m.projectId ? ' · ' + esc(projectLabel(m.projectId)) : ''}</div></div>
        ${window.pulse && window.pulse.reportPdf ? `<button class="btn small" type="button" data-mtpdf="${idx}">Save PDF · حفظ</button>` : ''}
      </div>
      <div class="note" style="background:var(--paper);color:var(--ink);font-size:13px;line-height:1.6" dir="auto">
        <b>Summary · الملخص:</b> ${esc(m.summary || '—')}
        ${dec.length ? `<div style="margin-top:6px"><b>Decisions · القرارات:</b><ul style="margin:4px 0 0;padding-inline-start:18px">${dec.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
      </div>
      ${act.length ? `<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:12.5px">
        <tr><th style="text-align:left;border-bottom:1.5px solid var(--ink);padding:5px 4px">Owner · المسؤول</th><th style="text-align:left;border-bottom:1.5px solid var(--ink);padding:5px 4px">Project · المشروع</th><th style="text-align:left;border-bottom:1.5px solid var(--ink);padding:5px 4px">Task · التاسك</th><th style="text-align:left;border-bottom:1.5px solid var(--ink);padding:5px 4px">Difficulty · الصعوبة</th></tr>
        ${act.map((a) => `<tr><td style="padding:5px 4px;border-bottom:1px solid var(--line)">${esc(cleanName(userBy(a.assignee).name || a.assignee))}</td><td style="padding:5px 4px;border-bottom:1px solid var(--line)">${esc(projectLabel(a.projectId))}</td><td style="padding:5px 4px;border-bottom:1px solid var(--line)" dir="auto">${esc(a.title)}</td><td style="padding:5px 4px;border-bottom:1px solid var(--line)">${esc(sizeName[a.size] || a.size || '')}</td></tr>`).join('')}
      </table></div>` : ''}
      ${gst.length ? `<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:12.5px">
        <tr><th style="text-align:left;border-bottom:1.5px solid #5B4391;padding:5px 4px">Guest · الضيف</th><th style="text-align:left;border-bottom:1.5px solid #5B4391;padding:5px 4px">Team · القسم</th><th style="text-align:left;border-bottom:1.5px solid #5B4391;padding:5px 4px">Commitment · المطلوب</th></tr>
        ${gst.map((g) => `<tr><td style="padding:5px 4px;border-bottom:1px solid var(--line)">${esc(g.who || '')}</td><td style="padding:5px 4px;border-bottom:1px solid var(--line)">${esc(g.dept || '')}</td><td style="padding:5px 4px;border-bottom:1px solid var(--line)" dir="auto">${esc(g.what || '')}</td></tr>`).join('')}
      </table></div>` : ''}
      ${upd.length ? `<div class="note" style="background:var(--calm-bg);color:var(--calm-t);font-size:12px;line-height:1.5" dir="auto"><b>Status updates · ما تم إنجازه:</b> ${upd.map((u) => esc(u.who || '') + ': ' + esc(u.what || '')).join(' · ')}</div>` : ''}
    </article>`;
  }).join('')}</div>`;
  $('#view').querySelectorAll('[data-mtpdf]').forEach((b) => (b.onclick = async () => {
    const m = list[Number(b.dataset.mtpdf)]; if (!m) return;
    const res = await window.pulse.reportPdf({ html: meetingHtmlDoc(m), fileName: 'GIE-Pulse_Meeting_' + (m.id || 'notes') + '.pdf', action: 'save' });
    if (res && res.saved) toast('Saved: ' + res.saved);
  }));
}
