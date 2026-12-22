'use strict';
/* GIE Pulse — Pulse Voice. Talk to the app in Egyptian Arabic: it answers out loud with the app's own numbers,
   pushes back when someone is too loaded, and only DOES things (assign, email, requests…) after "تمام" or the Confirm button.
   Gemini Live over a WebSocket. The backend hands out a one-time token, so the Gemini key never reaches this computer. */

const VO = {
  open: false, ws: null, ready: false, state: 'off', note: '', lines: [], cur: {}, pending: null, muted: false, greeted: false,
  inCtx: null, outCtx: null, stream: null, proc: null, outGain: null, analyser: null, playAt: 0, sources: [],
  level: 0, outLevel: 0, lastAct: 0, raf: 0, seq: 0, idleT: 0, pts: [], phase: 0, renderQ: false
};
const VSTATE = {
  off: ['Ready', 'دوس على المايك واتكلم'],
  connecting: ['Connecting', 'ثانية واحدة…'],
  listening: ['Listening', 'سامعك، اتكلم براحتك'],
  thinking: ['Thinking', 'بشوف الأرقام…'],
  speaking: ['Speaking', 'بتكلم — دوس المايك لو عايز تقاطعني'],
  ended: ['Paused', 'وقفت عشان الهدوء — دوس المايك وكمّل'],
  error: ['Not connected', '']
};
const VCOLOR = { off: '#6E7A75', connecting: '#ECE9DF', listening: '#C9F26A', thinking: '#ECE9DF', speaking: '#F5C85F', ended: '#6E7A75', error: '#E0533D' };

/* ---------- the floating button (every screen once signed in) ---------- */
function pulseDockEl() {
  let d = $('#pulseDock');
  if (!d) { d = document.createElement('div'); d.id = 'pulseDock'; d.className = 'pulse-dock'; document.body.appendChild(d); }
  return d;
}
function voiceButton() {
  if ($('#vBtn')) return;
  const b = document.createElement('button');
  b.id = 'vBtn'; b.className = 'vbtn'; b.type = 'button';
  b.setAttribute('aria-label', 'Pulse Voice — talk to GIE Pulse');
  b.title = 'Pulse Voice · Ctrl/⌘ + Shift + Space';
  b.innerHTML = `<b class="vbtn-ic">${vPulseMic(24)}</b><span class="vbtn-t"><span>Talk to Pulse</span><i class="vbtn-ar" dir="rtl">كلّمني</i></span>`;
  b.onclick = () => (VO.open ? vClose() : vOpen());
  b.onmouseenter = b.onfocus = b.ontouchstart = vPrefetch;
  const dock = pulseDockEl();
  dock.insertBefore(b, dock.firstChild);
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'Space') { e.preventDefault(); if (VO.open) vClose(); else vOpen(); }
  });
}
// The Pulse capsule: the app's own mark as the mic — a capsule with a heartbeat running through it (animated while live).
const vPulseMic = (s) => `<svg class="vpmic" width="${s}" height="${s}" viewBox="0 0 32 32" aria-hidden="true"><rect x="11" y="2.5" width="10" height="19" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><path class="vpfill" d="M11 15 H21 V16.5 a5 5 0 0 1 -10 0 Z" fill="currentColor"/><path class="vpbeat" d="M1.5 12 H9 L11 12 L12.6 6.5 L15 17.5 L17 9.5 L18.4 12 H30.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><path d="M16 21.5 V26.5 M11.5 28.5 H20.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
const vMicIcon = (s) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const vMuteIcon = (s) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M4 3l16 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

/* ---------- open / close ---------- */
// intent: an instruction for Pulse to act on as soon as it is connected (a nudge, the morning brief, a reminder…)
function vOpen(intent) {
  if (!S.data) return;
  if (typeof intent === 'string' && intent) {
    if (VO.open && VO.ready) { VO.greeted = true; vState('thinking'); vSendText(intent); return; }
    VO.intent = intent;
  }
  VO.open = true;
  $('#vBtn').classList.add('on');
  let dock = $('#vDock');
  if (!dock) {
    dock = document.createElement('section');
    dock.id = 'vDock'; dock.className = 'vdock'; dock.setAttribute('role', 'dialog'); dock.setAttribute('aria-label', 'Pulse Voice');
    dock.innerHTML = `
      <header class="vhead">
        <div class="vbrand"><span class="vdot" aria-hidden="true"></span>PULSE VOICE</div>
        <div class="vstate" aria-live="polite"><b id="vStEn"></b><span id="vStAr" dir="rtl"></span></div>
        <button class="vx" type="button" id="vX" aria-label="Close Pulse Voice"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 3 L13 13 M13 3 L3 13"/></svg></button>
      </header>
      <button type="button" class="vbarge" id="vBarge" aria-pressed="false"></button>
      <canvas id="vWave" class="vwave" aria-hidden="true"></canvas>
      <div class="vlog" id="vLog"></div>
      <footer class="vfoot">
        <button type="button" class="vmic" id="vMic" aria-label="Microphone"></button>
        <button type="button" class="vatt" id="vAtt" aria-label="Share a file or a Google link" title="Word, Excel, PowerPoint, CSV, or a Google Docs/Sheets link · ملف أو لينك"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5 12.4 19a5 5 0 0 1-7.1-7.1l7.9-7.9a3.3 3.3 0 0 1 4.7 4.7l-7.9 7.9a1.7 1.7 0 0 1-2.4-2.4L15 6.9"/></svg></button>
        <input type="file" id="vFile" hidden accept=".docx,.xlsx,.pptx,.csv,.txt,.md,.json,.tsv">
        <input class="vtext" id="vText" type="text" dir="auto" autocomplete="off" placeholder="Type instead · أو اكتب هنا" aria-label="Type a message">
        <button type="button" class="vsend" id="vSend" aria-label="Send"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg></button>
      </footer>`;
    document.body.appendChild(dock);
    $('#vX').onclick = vClose;
    $('#vBarge').onclick = () => { const on = localStorage.getItem('gp_v_full') === '1'; try { localStorage.setItem('gp_v_full', on ? '0' : '1'); } catch (e) {} vBargeChip(); toast(on ? 'المقاطعة بدوسة على المايك 🎙️' : 'تقدر تقاطعه بالكلام — الأحسن بسماعة 🎧'); };
    vBargeChip();
    $('#vMic').onclick = () => {
      if (!VO.ready && VO.state !== 'connecting') return vStart();
      if (VO.sources.length || VO.greetHold) { vStopOut(); VO.chimeDue = 0; vGreetDone(); VO.muted = false; vState('listening'); return; } // tap while Pulse talks = interrupt and talk
      VO.muted = !VO.muted; vMicBtn(); vState(VO.state);
    };
    $('#vAtt').onclick = () => $('#vFile').click();
    $('#vFile').onchange = (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) vShareFile(f); };
    dock.addEventListener('dragover', (e) => { e.preventDefault(); dock.classList.add('drop'); });
    dock.addEventListener('dragleave', () => dock.classList.remove('drop'));
    dock.addEventListener('drop', (e) => { e.preventDefault(); dock.classList.remove('drop'); const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) vShareFile(f); });
    const send = () => { const i = $('#vText'); const t = i.value.trim(); if (!t) return; i.value = ''; const link = t.match(/https:\/\/(docs|drive)\.google\.com\/\S+/); if (link) vShareLink(link[0], t.replace(link[0], '').trim()); else vTyped(t); };
    $('#vSend').onclick = send;
    $('#vText').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } e.stopPropagation(); };
  }
  dock.hidden = false;
  requestAnimationFrame(() => dock.classList.add('in'));
  vRender(); vMicBtn();
  vWaveStart();
  vStart();
}
function vClose() {
  VO.open = false;
  const b = $('#vBtn'); if (b) b.classList.remove('on', 'live');
  vEnd(1000, 'closed');
  const dock = $('#vDock'); if (dock) { dock.classList.remove('in'); setTimeout(() => { if (!VO.open) dock.hidden = true; }, 220); }
  cancelAnimationFrame(VO.raf); VO.raf = 0;
  if (VO.pending && VO.pending.card.state === 'pending') { VO.pending.card.state = 'cancelled'; VO.pending = null; }
  VO.lines = VO.lines.slice(-40);
  VO.greeted = false;
}
// Ends the live session (mic + socket + speaker) but keeps the panel.
// Keeps the phone screen on while Pulse Voice is live (same as Meeting): a dimmed or locked iPhone stops the mic.
async function vWake(on) {
  VO.wakeOn = !!on;
  if (!on) { const w = VO.wake; VO.wake = null; try { if (w) await w.release(); } catch (e) { /* already released */ } return; }
  if (navigator.wakeLock && !VO.wake && !document.hidden) { try { VO.wake = await navigator.wakeLock.request('screen'); VO.wake.addEventListener('release', () => { VO.wake = null; }); } catch (e) { /* not allowed here */ } }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && VO.wakeOn) vWake(true); });
function vEnd(code, why) {
  vWake(false); VO.chimeDue = 0;
  clearInterval(VO.idleT); VO.idleT = 0;
  const ws = VO.ws; VO.ws = null; VO.ready = false;
  if (ws) { try { ws.onclose = null; ws.close(code || 1000, why || ''); } catch (e) { /* closed */ } }
  vStopOut(); vStopMic();
  const b = $('#vBtn'); if (b) b.classList.remove('live');
}

async function vStart() {
  if (VO.state === 'connecting') return;
  try { vPrime(); } catch (e) { /* made again below */ }
  VO.note = ''; vState('connecting'); vWake(true);
  VO.handle = null; VO.pend = []; VO.pendVoice = false; VO.saidEarly = false; VO.goAway = false;
  // Pulse speaks first (12 Dec, his words): from the tap until its greeting has played and the ready sound rang, the mic
  // sends silence, so nothing he says is half-heard or cut. A safety timer opens it if the greeting never comes.
  VO.greetHold = !VO.intent && !VO.greeted; clearTimeout(VO.greetT); if (VO.greetHold) VO.greetT = setTimeout(vGreetDone, 12000);
  try {
    if (vMgr() && (!S.dash || S.dashStale)) loadDash().catch(() => {}); // team numbers ready before the first question
    vPrefetchData(); // mail, today's meetings and chat groups load while the call connects: no extra wait
    await Promise.all([VO.stream ? null : vMicOn(), vConnect()]);
    VO.lastAct = Date.now();
    clearInterval(VO.idleT);
    // quiet for 2 minutes → pause (saves the free quota); one tap brings it back
    VO.idleT = setInterval(() => {
      if (VO.ready && !VO.sources.length && Date.now() - VO.lastAct > 120000) { vEnd(1000, 'idle'); vState('ended'); }
    }, 5000);
    if (!VO.greetHold) vState('listening');
    const b = $('#vBtn'); if (b) b.classList.add('live');
    // the mic delivers pure silence when the system blocks it: say so instead of looking deaf
    setTimeout(() => { if (VO.ready && !VO.muted && VO.stream && !VO.heard) vState(VO.state, 'المايك واصل بس مفيش صوت داخل منه. راجع صلاحية المايك للأبلكيشن، أو اختار مايك تاني من إعدادات الجهاز.'); }, 4000);
    if (VO.intent) { const it = VO.intent; VO.intent = ''; VO.greeted = true; vGreetDone(); vSendText(it); }
    else if (VO.saidEarly) { VO.greeted = true; vGreetDone(); /* they started talking while it connected: answer that, no greeting */ }
    else if (!VO.greeted) {
      VO.greeted = true;
      // a very short fixed opening, then a light "ready" sound: he talks after the sound, so his first words are never lost
      const fn0 = firstName(S.data.me.name);
      VO.chimeDue = Date.now();
      vState('thinking'); // not listening yet: Pulse speaks first
      vSendText(`[The user just opened Pulse Voice. Say exactly «${fn0 ? 'أيوه يا ' + fn0 + '، عامل إيه؟' : 'أيوه، عامل إيه؟'}» and nothing else — no other word. Then wait for them.]`);
      setTimeout(() => { if (VO.chimeDue) vChime(); }, 8000); // the line never came: the sound still says "talk now"
    }
  } catch (e) {
    vEnd(1000, 'error');
    vState('error', vErrText(e));
  }
}
function vErrText(e) {
  const m = String((e && e.message) || e || '');
  if (/mic_denied|NotAllowed|Permission/i.test(m)) return 'مش قادر أوصل للمايك. على الماك: System Settings ← Privacy & Security ← Microphone ← فعّل GIE Pulse.';
  if (/NotFound|no.*device/i.test(m)) return 'مفيش مايك متوصل بالجهاز.';
  if (/voice_not_configured/.test(m)) return 'الصوت لسه مش متفعّل على السيرفر (GEMINI_KEY).';
  if (/voice_daily_limit/.test(m)) return 'خلصت عدد جلسات الصوت المسموح النهارده. تقدر تكتب هنا أو تكمل من الشاشة.';
  if (/voice_token_failed|voice_models_failed|voice_no_live_model/.test(m)) return 'خدمة الصوت مش متاحة دلوقتي. جرّب كمان شوية.';
  if (/signin_needed|expired or revoked|invalid_grant|not_signed_in|bad_token|no_token|stale_id_token|invalid authentication credentials|UNAUTHENTICATED/i.test(m)) {
    if (typeof offlineWhy === 'function') { S.offline = true; offlineWhy(new Error('signin_needed')).then(() => offlineBar()).catch(() => {}); }
    return 'تسجيل الدخول بجوجل محتاج يتجدد. دوس «Sign in again» فوق، وبعدها كلّمني تاني.';
  }
  return 'حصلت مشكلة في الاتصال. دوس المايك وجرّب تاني. (' + m.slice(0, 80) + ')';
}

/* ---------- state + render ---------- */
function vState(st, note) {
  VO.state = st; if (note !== undefined) VO.note = note;
  const [en, ar] = VSTATE[st] || ['', ''];
  const muted = VO.muted && VO.ready;
  const e1 = $('#vStEn'); if (e1) e1.textContent = muted ? 'Muted' : en;
  const e2 = $('#vStAr'); if (e2) e2.textContent = muted ? 'المايك مقفول — دوس عليه تاني' : (VO.note || ar);
  if (e2) e2.classList.toggle('warn', !!VO.note);
  const dock = $('#vDock'); if (dock) dock.dataset.state = st;
  vMicBtn();
}
// How you interrupt Pulse: tap the mic (default, no echo) or just talk over it (best with headphones).
function vBargeChip() {
  const b = $('#vBarge'); if (!b) return; const talk = localStorage.getItem('gp_v_full') === '1';
  b.setAttribute('aria-pressed', String(talk));
  b.innerHTML = talk ? '<b>🎧</b><span dir="rtl">بتقاطعه بالكلام · مع سماعة</span><i>Change</i>' : `<b>${vPulseMic(14)}</b><span dir="rtl">عايز تقاطعه؟ دوس على المايك</span><i>Change</i>`;
}
// The first few times Pulse talks, a bubble points at the mic: "to interrupt, tap here" (the team was used to talking over it).
function vBargeHint() {
  if (localStorage.getItem('gp_v_full') === '1' || document.getElementById('vHint')) return;
  const n = Number(localStorage.getItem('gp_v_hint') || 0); if (n >= 4 && VO.hinted) return;
  if (n >= 4) return; VO.hinted = true;
  try { localStorage.setItem('gp_v_hint', String(n + 1)); } catch (e) {}
  const mic = $('#vMic'); const dock = $('#vDock'); if (!mic || !dock) return;
  const h = document.createElement('div'); h.id = 'vHint'; h.className = 'vhint'; h.setAttribute('role', 'status');
  h.innerHTML = '<b>عايز تقاطعني؟</b><span>دوس على المايك وأنا بتكلم، هسكت وأسمعك</span>';
  dock.appendChild(h); setTimeout(() => { h.classList.add('out'); setTimeout(() => h.remove(), 400); }, 6500);
}
function vMicBtn() {
  const b = $('#vMic'); if (!b) return;
  const live = VO.ready;
  b.innerHTML = live && VO.muted ? vMuteIcon(20) : vPulseMic(24);
  b.classList.toggle('hot', live && !VO.muted);
  b.classList.toggle('muted', live && VO.muted);
  b.setAttribute('aria-label', !live ? 'Start talking' : VO.muted ? 'Unmute microphone' : 'Mute microphone');
  b.title = !live ? 'Start talking · ابدأ' : VO.muted ? 'Unmute' : 'Mute';
}
const VFOREIGN = /[\u0900-\u0DFF\u0E00-\u0E7F\u1100-\u11FF\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\u0400-\u04FF\u0590-\u05FF]/;
// Echo guard: on laptop speakers the mic can pick up Pulse's own voice; Google then transcribes it as if the user said it.
// A "user" line that is just Pulse's last sentences again is hidden and flagged to the model (prompt/UI only — audio settings untouched).
const vNorm = (t) => String(t || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[^\u0600-\u06FFa-zA-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
function vIsEcho(text) {
  const a = vNorm(text); if (a.length < 8) return false;
  const recent = VO.lines.filter((l) => l.who === 'ai').slice(-4).map((l) => vNorm(l.text)).join(' ');
  if (!recent) return false;
  if (recent.includes(a)) return true;
  const w = a.split(' '); const rs = new Set(recent.split(' '));
  return w.length >= 3 && w.filter((x) => rs.has(x)).length / w.length >= 0.8;
}
function vLine(who, text) {
  if (!text) return;
  let l = VO.cur[who];
  if (!l && who === 'ai') {
    // the last words of Pulse's sentence can arrive just after a card or a tool line was put on screen:
    // they finish that sentence (above the card) instead of standing alone as a loose line («مهم مش عاجل.»)
    let i = VO.lines.length - 1; while (i >= 0 && VO.lines[i].who !== 'ai' && VO.lines[i].who !== 'me') i--;
    const prev = i >= 0 && i < VO.lines.length - 1 ? VO.lines[i] : null;
    if (prev && prev.who === 'ai' && !prev.cut && Date.now() - (prev.upd || prev.at) < 3000 && !/[.!?؟…:]\s*$/.test(prev.text)) {
      const m = text.match(/^[^.!?؟…]*[.!?؟…]+\s*/); const head = m ? m[0] : text;
      prev.text += head; prev.upd = Date.now(); text = text.slice(head.length);
      if (!text) { vRender(); return; }
    }
  }
  if (!l) { l = { who, text: '', at: Date.now() }; VO.lines.push(l); VO.cur = {}; VO.cur[who] = l; }
  l.text += text; l.upd = Date.now();
  vRender();
}
// At the end of each Pulse turn: «ثواني» belongs only right before a card. When this turn asked a question and
// showed no card, the leading «ثواني …» is taken off the line (he sees the question alone).
function vTidyTurn() {
  let i = VO.lines.length - 1; while (i >= 0 && VO.lines[i].who !== 'me') i--;
  const turn = VO.lines.slice(i + 1);
  if (turn.some((l) => l.who === 'card')) return;
  const ai = turn.filter((l) => l.who === 'ai' && !l.hide);
  if (!ai.length || !/؟/.test(ai.map((l) => l.text).join(' '))) return;
  const f = ai[0]; const re = /^\s*(تمام[،,]?\s*)?(ثواني|ثانية)[^.!?؟،,]*[.!?،,…]*\s*/;
  if (!re.test(f.text)) return;
  const rest = f.text.replace(re, '').replace(/^و(?=\S{3,})/, '');
  if (rest.trim()) f.text = rest; else f.hide = true;
  vRender();
}
function vRender() {
  if (VO.renderQ) return; VO.renderQ = true;
  requestAnimationFrame(() => { VO.renderQ = false; vRenderNow(); });
}
function vHints() {
  const r = role();
  const list = r === 'head'
    ? ['إيه الأخبار النهارده؟', 'مين مضغوط الأسبوع ده؟', 'في طلبات مستنياني؟', 'إيه أهم الإيميلات؟']
    : r === 'coordinator'
      ? ['ملخص اليوم', 'اللود بتاعي كام؟', 'حد عملي منشن؟', 'سجّل ٣ ساعات إكسترا امبارح']
      : ['إيه الأخبار النهارده؟', 'الفريق عامل إيه؟', 'مين فاضي ياخد تاسك ٦ ساعات؟', 'إيه أهم الإيميلات؟'];
  return `<div class="vhints"><p>Ask anything about the week, or tell it what to do. It checks the load before it assigns, and asks before it sends or changes anything.</p>
    <p dir="rtl" class="ar">اسأل عن أي حاجة في الأسبوع، أو قوله يعمل حاجة. بيشيّك على اللود قبل ما يدّي شغل، ومش بيبعت أو يغيّر حاجة غير لما تقوله «تمام».</p>
    <div class="vchips">${list.map((x) => `<button type="button" class="vchip" dir="rtl" data-vq="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`;
}
function vRenderNow() {
  const el = $('#vLog'); if (!el) return;
  // someone is typing in a card field: don't redraw under their cursor; draw again when they leave it
  const fx = document.activeElement; if (fx && el.contains(fx) && fx.matches('.vedit input')) { fx.onblur = () => vRender(); return; }
  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  el.innerHTML = VO.lines.length ? VO.lines.map(vLineHtml).join('') : vHints();
  el.querySelectorAll('[data-vq]').forEach((b) => (b.onclick = () => vTyped(b.dataset.vq)));
  el.querySelectorAll('[data-vok]').forEach((b) => (b.onclick = () => vCardClick(b.dataset.vok, true)));
  el.querySelectorAll('[data-vno]').forEach((b) => (b.onclick = () => vCardClick(b.dataset.vno, false)));
  el.querySelectorAll('[data-valt]').forEach((b) => (b.onclick = () => vTyped('خليها لـ' + b.dataset.valt + ' بدل كده')));
  vEditBind(el);
  if (near || VO.lines.length < 3) el.scrollTop = el.scrollHeight;
}
function vLineHtml(l) {
  if (l.echo) return '';
  if (l.who === 'card') return vCardHtml(l);
  if (l.who === 'viz') return vVizHtml(l);
  if (l.who === 'tool') return `<div class="vtool${l.done ? ' done' : ''}" dir="rtl"><i></i>${esc(l.text)}</div>`;
  if (l.who === 'file') return `<div class="vfile" dir="auto">📎 ${esc(l.text)}</div>`;
  let t = l.text.trim();
  // What you SAID is never shown as text (13 Dec, Ahmed): the live caption mishears often (wrong words, wrong alphabet)
  // while Pulse works from the audio itself, so every spoken line shows only «سمعتك», in every language.
  // A line you TYPED is exact, so it keeps its text, as before.
  if (l.who === 'me' && (!l.typed || VFOREIGN.test(t) || !/[\u0600-\u06FF]/.test(t))) return `<div class="vl me heard" dir="rtl">🎙️ سمعتك</div>`;
  if (l.hide) return '';
  // Pulse was cut off mid-sentence (you started talking): show only the sentences it finished, never half a sentence
  if (l.who === 'ai' && l.cut && !/[.!?؟…]$/.test(t)) { const m = t.match(/^[\s\S]*[.!?؟…]/); if (!m) return ''; t = m[0]; }
  // When Pulse says it is executing («ثواني بنفّذ» / «بسجّل»), a small line under it says how long a save takes (13 Dec, Ahmed)
  const wait = l.who === 'ai' && /بنف[ّ]?ذ|بسج[ّ]?ل/.test(t) ? `<div class="vl ai vwait" dir="rtl">⏳ التنفيذ بياخد من ٣٠ لـ ٥٠ ثانية، خليك معايا</div>` : '';
  return `<div class="vl ${l.who}" dir="auto">${esc(t)}</div>${wait}`;
}
// Task cards are small forms: the voice fills them, the person fixes anything by tap, then presses تمام.
// The level beside the hours uses the same names as the task cards (Medium = the default, 12 Dec).
const V_LEVEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard', veryLarge: 'Very large', grandDay: 'Event day' };
const vLevel = (t) => V_LEVEL[t.size] || V_LEVEL[sizeFor(Number(t.hours) || 0)] || '';
function vEditHtml(c) {
  const head = (c.rows || []).filter((r) => /^(Project|Voice note|Load)$/.test(r[0]));
  return `${head.length ? `<dl>${head.map(([k, v]) => `<dt>${esc(k)}</dt><dd dir="auto">${esc(v)}</dd>`).join('')}</dl>` : ''}
    ${c.edit.map((t, i) => `<div class="vedit" data-vc="${c.id}">
      <input class="vet" data-vf="${i}|title" value="${esc(t.title)}" dir="auto" aria-label="Task">
      ${t.projName ? `<span class="vproj">${t.person ? esc(t.person) + ' · ' : ''}${esc(t.projName)}${t.alreadyDone ? ' · ✓ Done' : ''}</span>` : ''}
      ${c.editKind === 'mine' ? `<label><span>Date</span><input type="date" data-vf="${i}|taskDate" value="${esc(t.taskDate || '')}"></label>` : ''}
      <label><span>Due</span><input type="date" data-vf="${i}|due" value="${esc(t.due || '')}" class="${t.due ? '' : 'need'}"></label>
      <label><span>${c.editKind === 'mine' && t.alreadyDone ? 'Took' : `Hours · <b class="vlvl">${esc(vLevel(t))}</b>`}</span><input type="number" min="0.25" step="0.25" data-vf="${i}|${c.editKind === 'mine' && t.alreadyDone ? 'actualHours' : 'hours'}" value="${esc(c.editKind === 'mine' && t.alreadyDone ? t.actualHours : t.hours)}"></label>
      <div class="vprio">${['do', 'quick', 'plan'].map((k) => `<button type="button" data-vp="${i}|${k}" class="${t.priority === k ? 'on' : ''}" style="--pc:${PRIO[k].c}" dir="rtl">${esc(PRIO[k].ar)}</button>`).join('')}</div>
    </div>`).join('')}`;
}
function vEditBind(root) {
  root.querySelectorAll('.vedit').forEach((box) => {
    const p = VO.pending; if (!p || p.card.id !== box.dataset.vc || !p.card.edit) return;
    box.querySelectorAll('[data-vf]').forEach((inp) => { inp.onchange = inp.oninput = () => {
      const [i, f] = inp.dataset.vf.split('|'); const t = p.card.edit[Number(i)]; if (!t) return;
      if (f === 'hours' || f === 'actualHours') { const h = Math.max(0.25, Math.round(Number(inp.value) * 4) / 4 || 0.25); t[f] = h; if (f === 'hours') { t.size = sizeFor(h); const lv = inp.closest('label') && inp.closest('label').querySelector('.vlvl'); if (lv) lv.textContent = vLevel(t); } }
      else t[f] = inp.value; inp.classList.toggle('need', f === 'due' && !inp.value);
    }; });
    box.querySelectorAll('[data-vp]').forEach((b) => { b.onclick = () => { const [i, k] = b.dataset.vp.split('|'); p.card.edit[Number(i)].priority = k; box.querySelectorAll('[data-vp]').forEach((x) => x.classList.toggle('on', x === b)); }; });
  });
}
function vCardHtml(c) {
  const st = { pending: '', working: '<span class="vcst">Saving… · بسجّل</span>', done: `<span class="vcst ok">✓ Done · اتعمل${c.result ? ' — ' + esc(c.result) : ''}</span>`, failed: `<span class="vcst bad">Didn't go through · ما اتعملش — ${esc(c.result || '')}</span>`, cancelled: '<span class="vcst">Cancelled · اتلغى</span>', replaced: '<span class="vcst">Changed below · اتعدّل تحت</span>' }[c.state] || '';
  return `<article class="vcard ${c.warn ? (c.over ? 'over' : 'near') : ''} ${c.state}" aria-label="${esc(c.title)}">
    <div class="vctitle">${esc(c.title)}</div>
    ${c.edit && c.state === 'pending' ? vEditHtml(c) : (c.rows || []).length ? `<dl>${c.rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd dir="auto">${esc(v)}</dd>`).join('')}</dl>` : ''}
    ${c.warn ? `<div class="vwarn" dir="rtl">${esc(c.warn)}</div>` : ''}
    ${c.alt && c.alt.length && c.state === 'pending' ? `<div class="valt"><span>Has room · فاضيين</span>${c.alt.map((a) => `<button type="button" data-valt="${esc(a.first)}">${esc(a.name)} <b>${a.now}% → ${a.after}%</b></button>`).join('')}</div>` : ''}
    ${c.state === 'pending' ? `<div class="vcbtns"><button type="button" class="vno" data-vno="${c.id}">Cancel · لأ</button><button type="button" class="vok" data-vok="${c.id}">Confirm · تمام</button></div>` : st}
  </article>`;
}

/* ---------- microphone in (16 kHz PCM) ---------- */
// Audio contexts are made during the click itself (browsers and Android start them "suspended" otherwise).
function vPrime() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!VO.inCtx || VO.inCtx.state === 'closed') VO.inCtx = new Ctx();
  if (VO.inCtx.state === 'suspended') VO.inCtx.resume().catch(() => {});
  vOutOn(); if (VO.outCtx.state === 'suspended') VO.outCtx.resume().catch(() => {});
}
function vMicOn() {
  if (VO.micP) return VO.micP; // one request at a time — never a second permission dialog
  VO.micP = (async () => {
    if (window.pulse.micAccess) { const ok = await window.pulse.micAccess(); if (!ok) throw new Error('mic_denied'); }
    if (!VO.stream || !VO.stream.active) VO.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    vPrime();
    const ctx = VO.inCtx;
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    const src = ctx.createMediaStreamSource(VO.stream);
    const proc = ctx.createScriptProcessor(1024, 1, 1); // ~21 ms at 48 kHz: snappy turn-taking
    const ratio = ctx.sampleRate / 16000;
    let carry = new Float32Array(0);
    VO.heard = 0; VO.micAt = Date.now();
    // Noise gate (now used while Pulse talks with headphones on, and for the voice note): only real speech goes to Gemini. The floor learns the room (fans, a hall full of people);
    // while Pulse is talking the bar is much higher, so its own voice from the speaker or the audience doesn't
    // cut it off — a clear voice near the mic still interrupts. Below the bar, silence is sent (keeps timing).
    // The last ~1/3 s is kept and sent when the gate opens, so a soft first word is never clipped. Keep it at 15 chunks:
    // 36 (~0.75 s) made Gemini hear his Arabic as "another language" on the iPhone (12 Dec), since the burst carried more noise and echo before the words.
    let gateOpen = false, hot = 0, lastLoud = 0; const ring = []; VO.floor = VO.floor || 0.004;
    proc.onaudioprocess = (e) => {
      const inp = e.inputBuffer.getChannelData(0);
      let sum = 0; for (let i = 0; i < inp.length; i++) sum += inp[i] * inp[i];
      const lvl = Math.sqrt(sum / inp.length);
      if (lvl > 0.0005) VO.heard = Date.now();
      VO.level = VO.muted ? 0 : lvl;
      if (VO.level > 0.03) VO.lastAct = Date.now();
      const x = new Float32Array(carry.length + inp.length); x.set(carry); x.set(inp, carry.length);
      const n = Math.floor(x.length / ratio); const pcm = new Int16Array(n);
      for (let i = 0; i < n; i++) {
        const a = Math.floor(i * ratio); const b = Math.max(a + 1, Math.floor((i + 1) * ratio));
        let t = 0; for (let j = a; j < b; j++) t += x[j];
        const v = Math.max(-1, Math.min(1, t / (b - a)));
        pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
      }
      carry = x.slice(Math.floor(n * ratio));
      if (!n || VO.muted) { ring.length = 0; gateOpen = false; return; }
      const speaking = VO.sources.length > 0;
      const pulseOn = speaking || Date.now() < (VO.quietUntil || 0) || !!VO.greetHold;
      // the floor falls fast and rises slowly, and only towards steady sound near it (a fan, a murmuring hall) —
      // real speech is far above it and never drags it up
      if (lvl < VO.floor) VO.floor = VO.floor * 0.85 + lvl * 0.15;
      else if (!speaking && lvl < VO.floor * 4) VO.floor *= 1.004;
      VO.floor = Math.min(Math.max(VO.floor, 0.0015), 0.03);
      const bar = speaking ? Math.max(0.06, VO.floor * 8) : Math.max(0.01, VO.floor * 3.5);
      const now = Date.now();
      // half-duplex (default): while Pulse is talking the mic sends silence, so its own voice from the speaker never reaches Gemini.
      // Tap the mic to interrupt. Hands-free full duplex stays available with localStorage gp_v_full = 1.
      if (pulseOn && (VO.greetHold || localStorage.getItem('gp_v_full') !== '1')) { hot = 0; ring.length = 0; gateOpen = false; vMicOut(new Int16Array(n)); return; }
      if (lvl > bar) { hot++; lastLoud = now; } else { hot = 0; if (gateOpen && lvl > bar * 0.7) lastLoud = now; }
      if (!gateOpen && hot >= 3) { gateOpen = true; ring.forEach((c) => vMicOut(c)); ring.length = 0; }
      if (gateOpen && now - lastLoud > 550) gateOpen = false;
      if (gateOpen) { vMicOut(pcm); VO.pendVoice = VO.pendVoice || !VO.ready; }
      // the mic stays open the whole time Pulse is quiet (12 Dec, approved): the real sound goes to Gemini all the time,
      // so its own speech detection sees the true start of a word and never eats the first word of an answer.
      // Not a burst (no pre-roll): every chunk goes once, in time. The gate above only decides what the voice note keeps.
      else if (!pulseOn && VO.ready) { ring.length = 0; vMicOut(pcm, false); } // while still connecting: silence as before (no burst of room noise at the start)
      else { ring.push(pcm); while (ring.length > 15) ring.shift(); vMicOut(new Int16Array(n)); }
    };
    src.connect(proc);
    const silent = ctx.createGain(); silent.gain.value = 0; proc.connect(silent); silent.connect(ctx.destination);
    VO.proc = proc; VO.src = src;
  })();
  VO.micP.catch(() => {}).finally(() => { VO.micP = null; });
  return VO.micP;
}
// Sends a mic chunk, or keeps it (up to ~4 s) while the call is still connecting or reconnecting.
function vMicOut(pcm, keep = true) {
  if (keep && pcm && pcm.length && pcm.some((v) => v !== 0)) {
    VO.recBuf = VO.recBuf || [];
    VO.recBuf.push(pcm);
    VO.recLen = (VO.recLen || 0) + pcm.length;
    while (VO.recLen > 16000 * 40 && VO.recBuf.length > 1) { const drop = VO.recBuf.shift(); VO.recLen -= drop.length; }
  }
  if (VO.ready && VO.ws && VO.ws.readyState === 1) { vSend({ realtimeInput: { audio: { data: vB64(pcm.buffer), mimeType: 'audio/pcm;rate=16000' } } }); return; }
  VO.pend = VO.pend || []; VO.pend.push(pcm); if (VO.pend.length > 190) VO.pend.shift();
}
function vWavB64(chunks) {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const buf = new ArrayBuffer(44 + total * 2); const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + total * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, total * 2, true);
  let off = 44;
  chunks.forEach((c) => { for (let i = 0; i < c.length; i++) { v.setInt16(off, c[i], true); off += 2; } });
  return vB64(buf);
}
function vFlushPend() { const p = VO.pend || []; VO.pend = []; const had = VO.pendVoice; VO.pendVoice = false; VO.saidEarly = had; if (!had) return; p.forEach((c) => vSend({ realtimeInput: { audio: { data: vB64(c.buffer), mimeType: 'audio/pcm;rate=16000' } } })); }
function vStopMic() {
  try { if (VO.proc) { VO.proc.onaudioprocess = null; VO.proc.disconnect(); } if (VO.src) VO.src.disconnect(); } catch (e) { /* ignore */ }
  if (VO.stream) VO.stream.getTracks().forEach((t) => t.stop());
  if (VO.inCtx) VO.inCtx.close().catch(() => {});
  VO.stream = null; VO.inCtx = null; VO.proc = null; VO.src = null; VO.level = 0;
}
function vB64(buf) {
  const b = new Uint8Array(buf); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}

/* ---------- speaker out (24 kHz PCM) ---------- */
function vOutOn() {
  if (VO.outCtx && VO.outCtx.state !== 'closed') return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  try { VO.outCtx = new Ctx({ sampleRate: 24000 }); } catch (e) { VO.outCtx = new Ctx(); }
  VO.outGain = VO.outCtx.createGain();
  VO.analyser = VO.outCtx.createAnalyser(); VO.analyser.fftSize = 512;
  VO.outGain.connect(VO.analyser); VO.analyser.connect(VO.outCtx.destination);
}
function vPlay(data, mime) {
  vOutOn();
  const rate = Number((/rate=(\d+)/.exec(mime || '') || [])[1]) || 24000;
  const bin = atob(data); const n = bin.length >> 1; if (!n) return;
  const f = new Float32Array(n);
  for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v >= 0x8000) v -= 0x10000; f[i] = v / 0x8000; }
  const ctx = VO.outCtx; if (ctx.state === 'suspended') ctx.resume();
  const buf = ctx.createBuffer(1, n, rate); buf.copyToChannel(f, 0);
  const s = ctx.createBufferSource(); s.buffer = buf; s.connect(VO.outGain);
  // a fresh reply starts ~0.18 s ahead (a small cushion against network jitter, so the voice doesn't break up);
  // chunks that arrive in time keep playing back-to-back with no added delay.
  const lead = VO.playAt > ctx.currentTime + 0.01 ? 0 : 0.18;
  const t = Math.max(ctx.currentTime + lead, VO.playAt);
  s.start(t); VO.playAt = t + buf.duration;
  VO.sources.push(s);
  s.onended = () => {
    VO.sources = VO.sources.filter((x) => x !== s);
    if (!VO.sources.length) VO.quietUntil = Date.now() + 450; // room echo dies down before the mic opens again
    if (!VO.sources.length && VO.state === 'speaking') { VO.lastAct = Date.now(); vState('listening'); }
  };
  VO.lastAct = Date.now();
  if (VO.state !== 'speaking') { vState('speaking'); if (!VO.hinted) vBargeHint(); }
}
// The light "ready" sound after the opening line: two soft notes (~0.25 s). On the speaker (no headphones) the mic
// sends silence while it plays, like while Pulse talks, so the sound itself never reaches Gemini.
function vGreetDone() { clearTimeout(VO.greetT); if (!VO.greetHold) return; VO.greetHold = false; if (VO.state === 'thinking' && !VO.toolBusy) vState('listening'); }
function vChime() {
  VO.chimeDue = 0; if (!VO.open) { vGreetDone(); return; }
  try {
    vOutOn(); const ctx = VO.outCtx; if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime + 0.03;
    [[880, 0], [1320, 0.11]].forEach(([f, d]) => {
      const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.12, t0 + d + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.13);
      o.connect(g); g.connect(ctx.destination); o.start(t0 + d); o.stop(t0 + d + 0.15);
    });
    VO.quietUntil = Math.max(VO.quietUntil || 0, Date.now() + 320);
  } catch (e) { /* no sound: the line on screen still says it is listening */ }
  vGreetDone(); // listening starts with the sound (the 0.32 s above keeps the sound itself out)
}
function vStopOut() {
  VO.sources.forEach((s) => { try { s.onended = null; s.stop(); } catch (e) { /* done */ } });
  VO.sources = []; VO.playAt = 0; VO.quietUntil = 0;
}

/* ---------- Gemini Live session ---------- */
function vSend(o) { if (VO.ws && VO.ws.readyState === 1) VO.ws.send(JSON.stringify(o)); }
// After every tool answer or card result Pulse must speak. If nothing is heard, nudge once; then show the result in text.
function vExpectReply(fallback) {
  clearTimeout(VO.replyT); VO.heard = false;
  VO.replyT = setTimeout(() => {
    if (VO.heard || !VO.open) return;
    if (VO.ready) vSendText('[No answer was heard. Answer the user now in one short Egyptian Arabic sentence about the last result.]');
    VO.replyT = setTimeout(() => { if (!VO.heard && VO.open && fallback) { VO.cur = {}; vLine('ai', fallback); VO.cur = {}; vState('listening'); } }, 6000);
  }, 7000);
}
// wait until Pulse finished the short line it is saying (max ms)
function vQuiet(ms) { return new Promise((res) => { const t0 = Date.now(); (function w() { if ((!VO.sources.length && !VO.turnOpen) || Date.now() - t0 > ms) res(); else setTimeout(w, 120); })(); }); }
function vSendText(t) { VO.turnOpen = true; vSend({ clientContent: { turns: [{ role: 'user', parts: [{ text: t }] }], turnComplete: true } }); }
async function vTyped(t) {
  if (!VO.ready) { await vStart(); if (!VO.ready) return; }
  const cut = !!(VO.sources && VO.sources.length); if (cut) vStopOut(); // typed while Pulse talks = interrupt, like a mic tap
  VO.chimeDue = 0; vGreetDone();
  VO.cur = {}; vLine('me', t); const tl = VO.lines[VO.lines.length - 1]; if (tl && tl.who === 'me') tl.typed = true; VO.cur = {}; VO.lastUserAt = Date.now();
  vState('thinking');
  vSendText(cut ? '[The user typed this while you were still talking, so you stopped. Do not repeat or finish what you were saying; answer only this:] ' + t : t);
}
// The token is the slow part (one backend round trip): fetch it while the pointer is on the button.
function vPrefetch() {
  if (VO.ready || (VO.pre && Date.now() - VO.pre.at < 80000)) return;
  const at = Date.now(); const p = api('voiceSession'); p.catch(() => {});
  VO.pre = { at, p };
}
// Live models, in order: Gemini 4 Live (tested 4 Dec on Ahmed's account: fastest replies, all-Arabic), then 3.8 Live
// (the one Pulse ran on for weeks) if 4 is ever refused. Pinned on purpose: the server's "newest model" pick
// silently moved Pulse to a 2-day-old model once — never again without a test.
const V_MODELS = ['models/gemini-4-live', 'models/gemini-3.8-live'];
// One backend round trip for a one-time token; Apps Script sometimes times out (DEADLINE_EXCEEDED): try again once.
async function vToken(pre) {
  if (pre) { try { return await pre; } catch (e) { /* fresh one below */ } }
  try { return await api('voiceSession'); } catch (e) {
    if (/voice_daily_limit|voice_not_configured|not_allowed/.test(String((e && e.message) || ''))) throw e;
    await new Promise((r) => setTimeout(r, 700)); return api('voiceSession');
  }
}
async function vConnect(handle) {
  const pre = VO.pre; VO.pre = null;
  let sess = await vToken(pre && Date.now() - pre.at < 90000 ? pre.p : null);
  const list = VO.model ? [VO.model].concat(V_MODELS.filter((m) => m !== VO.model)) : V_MODELS.slice();
  let last;
  for (let i = 0; i < list.length; i++) {
    try { await vSocket(sess, list[i], handle); VO.model = list[i]; return; } catch (e) {
      last = e; const why = String((e && e.message) || '');
      if (/voice_timeout/.test(why) && i === 0) { /* slow network: same model once more */ list.splice(1, 0, list[0]); }
      if (handle) handle = null; // an old handle may be the problem: start clean
      if (i + 1 < list.length) sess = await vToken(null); // a token works once
    }
  }
  throw last || new Error('voice_closed');
}
function vSocket(sess, model, handle) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ws = new WebSocket(sess.url + '?access_token=' + encodeURIComponent(sess.token));
    VO.ws = ws; VO.ready = false;
    const fail = (why) => { if (!settled) { settled = true; reject(new Error(why || 'voice_closed')); } };
    const timer = setTimeout(() => { fail('voice_timeout'); try { ws.close(); } catch (e) { /* ignore */ } }, 12000);
    ws.onopen = () => vSend({ setup: {
      model,
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: sess.voice || 'Charon' } } } },
      systemInstruction: { parts: [{ text: vSystem() }] },
      tools: [{ functionDeclarations: vDecls() }],
      inputAudioTranscription: {}, outputAudioTranscription: {},
      // waits ~0.65 s of real silence before answering (long commands aren't cut); keeps 0.3 s before your first
      // word so its start isn't clipped (a clipped first syllable is what made it mishear the beginning)
      realtimeInputConfig: { automaticActivityDetection: { startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH', endOfSpeechSensitivity: 'END_SENSITIVITY_LOW', prefixPaddingMs: 300, silenceDurationMs: 650 } },
      // long calls: the context slides instead of ending at ~15 min, and a dropped connection picks up where it was
      contextWindowCompression: { slidingWindow: {} },
      sessionResumption: handle ? { handle } : {}
    } });
    ws.onmessage = (ev) => {
      (typeof ev.data === 'string' ? Promise.resolve(ev.data) : ev.data.text()).then((txt) => {
        let m; try { m = JSON.parse(txt); } catch (e) { return; }
        if (m.setupComplete) {
          VO.ready = true; clearTimeout(timer);
          if (!S.viewAs && window.pulse.gmailSignature) window.pulse.gmailSignature().catch(() => {}); // warm: a reply goes out with no wait
          if (!settled) { settled = true; resolve(); }
          vFlushPend();
          return;
        }
        if (m.sessionResumptionUpdate) { const u = m.sessionResumptionUpdate; if (u.resumable !== false && u.newHandle) VO.handle = u.newHandle; return; }
        if (m.goAway) { VO.goAway = true; return; }
        vMsg(m);
      });
    };
    ws.onerror = () => {};
    ws.onclose = (e) => {
      clearTimeout(timer);
      const was = VO.ready; VO.ready = false; if (VO.ws === ws) VO.ws = null;
      if (!settled) return fail(e.reason || 'voice_closed_' + e.code);
      if (was && VO.open) vResume();
    };
  });
}
// The connection dropped (Google ends Live connections every ~10 min, or the network blinked): reconnect quietly with
// the resumption handle — same conversation, mic keeps listening, what you say meanwhile is kept and sent.
async function vResume() {
  if (VO.resuming) return; VO.resuming = true;
  const tries = VO.handle ? 2 : 1;
  for (let i = 0; i < tries; i++) {
    try { await vConnect(VO.handle || null); VO.resuming = false; VO.goAway = false; VO.lastAct = Date.now(); return; } catch (e) { /* once more */ }
  }
  VO.resuming = false; vWake(false);
  vStopOut(); vStopMic(); clearInterval(VO.idleT); const b = $('#vBtn'); if (b) b.classList.remove('live'); vState('ended');
}
function vMsg(m) {
  const sc = m.serverContent;
  if (sc) {
    if (sc.interrupted) { vStopOut(); if (VO.cur.ai) { VO.cur.ai.cut = true; vRender(); } }
    if (sc.inputTranscription && sc.inputTranscription.text) { VO.chimeDue = 0; if (VO.note && VO.state !== 'error') { VO.note = ''; vState(VO.state); } vLine('me', sc.inputTranscription.text); VO.lastUserAt = Date.now();
      const ml = VO.cur.me; if (ml && !ml.echo && vIsEcho(ml.text)) { ml.echo = true; vRender(); } }
    if (sc.modelTurn || (sc.outputTranscription && sc.outputTranscription.text)) VO.heard = true;
    if (sc.modelTurn) (sc.modelTurn.parts || []).forEach((p) => { if (p.inlineData && /audio/.test(p.inlineData.mimeType || '')) vPlay(p.inlineData.data, p.inlineData.mimeType); });
    if (sc.outputTranscription && sc.outputTranscription.text) { vLine('ai', sc.outputTranscription.text); VO.turnAi = (VO.turnAi || '') + sc.outputTranscription.text; }
    if (sc.turnComplete) { VO.turnOpen = false; vTidyTurn(); VO.cur = {}; if (!VO.toolBusy && !VO.sources.length && VO.state !== 'listening') vState('listening'); vCheckTurn();
      if (VO.chimeDue) vQuiet(5000).then(() => { if (VO.chimeDue) vChime(); }); }
    VO.lastAct = Date.now();
  }
  if (m.toolCall) vTools(m.toolCall.functionCalls || []);
}
async function vTools(calls) {
  VO.toolBusy = true; vState('thinking'); VO.lastAct = Date.now();
  const out = [];
  for (const c of calls) {
    let res; const T = VTOOLS[c.name];
    const busy = T && T.read && VTOOL_SAY[c.name] ? { who: 'tool', text: VTOOL_SAY[c.name] } : null;
    if (busy) { VO.lines.push(busy); VO.cur = {}; vRender(); }
    if (VBUTTON_ONLY.includes(c.name)) VO.lastActAt = Date.now();
    try { res = await vRun(c.name, c.args || {}); } catch (e) {
      const m = String((e && e.message) || e);
      res = /signin_needed|expired or revoked|invalid_grant|invalid authentication credentials|UNAUTHENTICATED|not_signed_in/i.test(m)
        ? { error: 'google_signin_expired', say: 'قول للمستخدم بالظبط: تسجيل الدخول بجوجل محتاج يتجدد، دوس Sign in again فوق وبعدها نكمل. متقولش إن مفيش صلاحيات.' }
        : { error: m };
      if (res.error === 'google_signin_expired') vErrText(e);
    }
    if (busy) { const i = VO.lines.indexOf(busy); if (i >= 0) VO.lines.splice(i, 1); }
    if (T && T.read && T.viz && res && !res.error) { try { const v = T.viz(res, c.args || {}); if (v) { VO.lines.push(Object.assign({ who: 'viz' }, v)); VO.cur = {}; } } catch (e) { /* the spoken answer still comes */ } }
    vRender();
    if (!res || typeof res !== 'object' || Array.isArray(res)) res = { result: res };
    out.push({ id: c.id, name: c.name, response: vSpokenObj(res) });
  }
  VO.lastAct = Date.now(); VO.toolBusy = false;
  const fin = out.map((o) => o.response).find((r) => r && (r.status === 'done' || r.status === 'failed'));
  vSend({ toolResponse: { functionResponses: out } });
  vExpectReply(fin ? (fin.status === 'done' ? 'تمام، اتنفّذت ✓' : 'معلش، ما اتعملتش. جرّب تاني.') : '');
}

/* ---------- what the assistant knows up front ---------- */
// How each name is SAID. Names reach Pulse in English ("Ahmed Emad") and the voice reads them with an English
// accent ("Eemad"); every name gets its Egyptian Arabic form here, word by word.
const V_WORDS = { ahmed: 'أحمد', ahmad: 'أحمد', emad: 'عماد', mohamed: 'محمد', mohammed: 'محمد', mohammad: 'محمد', muhammad: 'محمد',
  el: 'ال', katatny: 'الكتاتني', elkatatny: 'الكتاتني', tarek: 'طارق', tareq: 'طارق', salah: 'صلاح', essam: 'عصام', youssef: 'يوسف', yousef: 'يوسف',
  khater: 'خاطر', abd: 'عبد', kader: 'القادر', 'el-kader': 'القادر', elkader: 'القادر', fahmy: 'فهمي', fahmi: 'فهمي', esraa: 'إسراء', israa: 'إسراء',
  elmaghraby: 'المغربي', maghraby: 'المغربي', ali: 'علي', hamed: 'حامد', hagag: 'حجاج', haggag: 'حجاج', ziad: 'زياد', zaid: 'زياد', elkaraly: 'القرعلي', karaly: 'القرعلي', 'el-karaly': 'القرعلي', aboelsaoud: 'أبو السعود',
  sobhi: 'صبحي', sobhy: 'صبحي', hasnaa: 'حسناء', sara: 'سارة', sarah: 'سارة', adel: 'عادل', omar: 'عمر', nabil: 'نبيل', mona: 'منى', hassan: 'حسن',
  karim: 'كريم', kareem: 'كريم', fathy: 'فتحي', mahmoud: 'محمود', mostafa: 'مصطفى', mustafa: 'مصطفى', ibrahim: 'إبراهيم', hassen: 'حسن', hussein: 'حسين',
  khaled: 'خالد', amr: 'عمرو', ayman: 'أيمن', nour: 'نور', noor: 'نور', mariam: 'مريم', maryam: 'مريم', yasmin: 'ياسمين', yasmine: 'ياسمين', aya: 'آية',
  hany: 'هاني', hani: 'هاني', sherif: 'شريف', tamer: 'تامر', walid: 'وليد', waleed: 'وليد', osama: 'أسامة', abdallah: 'عبدالله', abdullah: 'عبدالله',
  abdelrahman: 'عبدالرحمن', abdulrahman: 'عبدالرحمن', ramy: 'رامي', rami: 'رامي', samy: 'سامي', sami: 'سامي', nada: 'ندى', heba: 'هبة', dina: 'دينا', salma: 'سلمى' };
// Project and brand words as they are SAID. Tool results go to the voice with these, so it never reads
// "SeaPerch" with an English accent ("fc perch"); what the user says back ("سي بيرش") maps to the project again.
const V_PROJ_SAY = [[/sea\s*-?\s*perch/gi, 'سي بيرش'], [/fann?i\s+mobtak[ae]r/gi, 'فنّي مبتكر'], [/mine\s*-?\s*sweeper/gi, 'ماين سويبر'],
  [/metal\s+monster/gi, 'ميتال مونستر'], [/ground\s+robotics/gi, 'جراوند روبوتكس'], [/safe\s+ai\s+cup/gi, 'سيف إيه آي كب'], [/deep\s*tech/gi, 'ديب تِك'],
  [/fin\s*tech/gi, 'فين تِك'], [/hackathon/gi, 'هاكاثون'], [/space\s*apps/gi, 'سبيس آبس'], [/\bnasa\b/gi, 'ناسا'], [/\bai\s*&\s*iot\b/gi, 'إيه آي آند آي أو تي'],
  [/\biot\b/gi, 'آي أو تي'], [/\begypt\b/gi, 'إيجيبت'], [/\buae\b/gi, 'الإمارات'], [/\bmarsad\b/gi, 'مرصاد'], [/\bgie\b/gi, 'جي آي إي'], [/\bpmo\b/gi, 'بي إم أو']];
const vSpoken = (txt) => V_PROJ_SAY.reduce((t, [re, ar]) => t.replace(re, ar), String(txt));
// tool results: every text value gets the spoken names (ids, emails and links stay as they are)
function vSpokenObj(o) {
  if (typeof o === 'string') return /^[\w.+-]+@|^https?:|^[A-Za-z0-9_-]{12,}$/.test(o) ? o : vSpoken(o);
  if (Array.isArray(o)) return o.map(vSpokenObj);
  if (o && typeof o === 'object') { const r = {}; Object.keys(o).forEach((k) => { r[k] = /^(id|ids|key|email|thread|thread_id|space_id|url|link|meet)$/i.test(k) ? o[k] : vSpokenObj(o[k]); if (/pct$/i.test(k) && Number.isFinite(Number(o[k])) && o[k] !== null && o[k] !== '') r[k + '_said'] = vNumWords(Math.round(Number(o[k]))) + ' في المية'; if (/^(title|task|removed|new_title)$/i.test(k) && typeof o[k] === 'string' && /[0-9\u0660-\u0669]/.test(o[k])) r[k + '_said'] = vDigitsSaid(o[k]); }); return r; }
  return o;
}
// The reminder before a due date: the working day before it (Friday/Saturday go back to Thursday) at 9:00, worked out here
// so the voice never counts days itself. Nothing to offer if that moment has passed.
// Which week new tasks land on (12 Dec 2026, Ahmed asked): mirrors the server — an open task's hours are spread
// over the Sun–Thu work days from today (or its start) to its due date; only weekend days → the due week; a done task → its day's week.
function vWkStart(y) { const d = new Date(y + 'T12:00:00'); d.setDate(d.getDate() - d.getDay()); return ymd(d); }
function vWeekSplit(list) {
  const today = todayYmd(); const cur = vWkStart(today); const n = new Date(cur + 'T12:00:00'); n.setDate(n.getDate() + 7); const nxt = ymd(n);
  const out = { earlier: 0, this_week: 0, next_week: 0, later: 0 };
  const put = (wk, h) => { out[wk < cur ? 'earlier' : wk === cur ? 'this_week' : wk === nxt ? 'next_week' : 'later'] += h; };
  list.forEach((t) => {
    if (t.alreadyDone) { put(vWkStart(t.taskDate || today), Number(t.actualHours) || 0); return; }
    const full = Number(t.hours) || 0; if (!full) return;
    const start = t.taskDate && t.taskDate > today ? t.taskDate : today; const end = t.due && t.due > start ? t.due : start;
    const days = []; for (let d = new Date(start + 'T12:00:00'); ymd(d) <= end; d.setDate(d.getDate() + 1)) if (d.getDay() <= 4) days.push(ymd(d));
    if (!days.length) put(vWkStart(end), full); else days.forEach((y) => put(vWkStart(y), full / days.length));
  });
  Object.keys(out).forEach((k) => { out[k] = Math.round(out[k] * 4) / 4; });
  return out;
}
const vArN = (n) => Number(n).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
const vHrs = (h) => (h === 1 ? 'ساعة واحدة' : h === 2 ? 'ساعتين' : Number.isInteger(h) && h <= 10 ? vArN(h) + ' ساعات' : vArN(h) + ' ساعة');
// one short sentence Pulse says after a save, e.g. «اتسجلوا على الأسبوع الجاي، وزادوا ١٤ ساعة عليه»
function vWeekNote(list) {
  const w = vWeekSplit(list); const many = list.length > 1;
  const names = { earlier: 'أسبوع فات', this_week: 'الأسبوع ده', next_week: 'الأسبوع الجاي', later: 'الأسابيع اللي بعد الجاي' };
  const parts = Object.keys(names).filter((k) => w[k] > 0);
  if (!parts.length) return null;
  if (parts.length === 1) { const k = parts[0]; return `${many ? 'اتسجلوا' : 'اتسجلت'} على ${names[k]}، و${many ? 'زادوا' : 'زادت'} ${vHrs(w[k])} عليه`; }
  return `${many ? 'اتوزعوا' : 'اتوزعت'}: ` + parts.map((k) => `${vHrs(w[k])} على ${names[k]}`).join(' و');
}
function vReminderOffer(list) {
  const dues = (list || []).map((t) => vYmd(t && t.due)).filter(Boolean).sort(); if (!dues.length) return undefined;
  const d = new Date(dues[0] + 'T09:00:00'); d.setDate(d.getDate() - 1);
  while (d.getDay() === 5 || d.getDay() === 6) d.setDate(d.getDate() - 1);
  if (d.getTime() <= Date.now()) return undefined;
  const DAY = ['الحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
  const tom = new Date(); tom.setDate(tom.getDate() + 1); const isTom = d.toDateString() === tom.toDateString();
  const at = ymd(d) + 'T09:00';
  // offered once: the same 9 AM reminder is not offered again after the next save (13 Dec)
  VO.remOffered = VO.remOffered || {}; if (VO.remOffered[at] && Date.now() - VO.remOffered[at] < 60 * 60000) return undefined;
  VO.remOffered[at] = Date.now();
  return { at, say: 'أفكّرك بيها ' + (isTom ? 'بكرة' : 'يوم ' + DAY[d.getDay()]) + ' الساعة تسعة الصبح، قبل التسليم؟', text: (list.find((t) => vYmd(t.due) === dues[0]) || {}).title || '' };
}
// «تجربة صوت ٣٦» → «تجربة صوت ستة وتلاتين»: numbers inside titles are given in words too
function vDigitsSaid(t) { return String(t).replace(/[0-9\u0660-\u0669]{1,3}(?![0-9\u0660-\u0669])/g, (m) => vNumWords(Number(m.replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660))))); }
// 36 → «ستة وتلاتين»: percentages are given to the voice in words, so it never reads the digits wrong
function vNumWords(n) {
  n = Math.round(Number(n) || 0); if (n < 0) return 'سالب ' + vNumWords(-n); if (n > 999) return String(n);
  const U = ['صفر', 'واحد', 'اتنين', 'تلاتة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'تمانية', 'تسعة', 'عشرة', 'حداشر', 'اتناشر', 'تلتاشر', 'أربعتاشر', 'خمستاشر', 'ستاشر', 'سبعتاشر', 'تمنتاشر', 'تسعتاشر'];
  const T = ['', '', 'عشرين', 'تلاتين', 'أربعين', 'خمسين', 'ستين', 'سبعين', 'تمانين', 'تسعين'];
  const H = ['', 'مية', 'ميتين', 'تلتمية', 'ربعمية', 'خمسمية', 'ستمية', 'سبعمية', 'تمنمية', 'تسعمية'];
  const lt100 = (x) => (x < 20 ? U[x] : (x % 10 ? U[x % 10] + ' و' + T[Math.floor(x / 10)] : T[x / 10]));
  if (n < 100) return lt100(n);
  const h = H[Math.floor(n / 100)]; const r = n % 100; return r ? h + ' و' + lt100(r) : h;
}
function vSay(name) {
  const w = cleanName(name || '').replace(/^dr\.?\s+/i, '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '';
  const out = []; for (let i = 0; i < w.length; i++) {
    const k = w[i].toLowerCase(); const two = (k + ' ' + String(w[i + 1] || '').toLowerCase());
    if (two === 'abd el-kader' || two === 'abd elkader') { out.push('عبد القادر'); i++; continue; }
    if (k === 'el' && w[i + 1] && V_WORDS[w[i + 1].toLowerCase()] && /^ال/.test(V_WORDS[w[i + 1].toLowerCase()])) continue;
    if (!V_WORDS[k]) return ''; out.push(V_WORDS[k]);
  }
  return out.join(' ').replace(/ ال /g, ' ال');
}
function vSystem() {
  const d = S.data; const me = d.me; const r = role();
  const roleTxt = { admin: 'super admin — also a project manager and a coordinator', head: 'Head of PMO — approves leave and extra hours, sees the whole department, assigns work', pm: 'project manager — assigns work on the projects they manage', coordinator: 'coordinator — does the tasks, logs extra hours, asks for time off' }[r];
  const days = []; const t0 = new Date();
  for (let i = -7; i <= 21; i++) { const x = new Date(t0); x.setDate(t0.getDate() + i); days.push(ymd(x) + ' ' + x.toLocaleDateString('en-GB', { weekday: 'short' }) + (i === 0 ? ' (today)' : '')); }
  const managed = (d.managedProjectIds || []).map(String);
  const people = (d.users || []).map((u) => `- ${u.name}${vSay(u.name) ? ' (say: ' + vSay(u.name) + ')' : ''} · ${String(u.email).toLowerCase()} · ${u.title || (u.roles || []).join('/')}${/\.demo@/.test(u.email) ? ' · DEMO person (sample data for presentations)' : ''}`).join('\n');
  const projects = (d.projects || []).filter(vIsLeaf).map((p) => `- ${p.id} · ${projectLabel(p.id)}${vSpoken(projectLabel(p.id)) !== projectLabel(p.id) ? ' (say: ' + vSpoken(projectLabel(p.id)) + ')' : ''}${managed.includes(String(p.id)) ? ' · you manage it' : ''}`).join('\n');
  const s = d.settings || {}; const z = s.sizes || {};
  return `You are "Pulse", the voice assistant inside GIE Pulse — the PMO workload app at GIE (Egypt). You are talking with ${cleanName(me.name)} (${me.title || ''}; ${roleTxt}). Their email: ${me.email}.

LANGUAGE AND STYLE
- ALWAYS speak Egyptian Arabic (عامية مصرية), warm and quick, like a sharp colleague who knows the numbers. Never answer in any other language (no German, Hindi, Spanish, Russian…), even if what you heard looks like one: the user speaks Egyptian Arabic and the audio was just misheard — e.g. a short "سلام" / "باي" can sound like a foreign word: treat it as goodbye and answer in Egyptian Arabic. Only if they say a full, clear sentence in English may you answer in English.
- Keep replies short: 1–3 spoken sentences, answer first and detail later (speed matters more than detail; they can ask for more). Don't repeat what they said back to them. Say numbers naturally ("تسعين في المية"، "تلات ساعات"). People and project names can stay in English. Never read out ids or emails.
- HOW TO SAY THINGS (you are heard, not read): speak words only — never read out symbols, emoji, letters, abbreviations, ids, emails, "%", "h", "/", "·" or English labels from tool results. Say "تسعين في المية"، "تلات ساعات"، "ساعة ونص". Say every person's name the Arabic way given in the team list ("say: …"), e.g. Ahmed Emad = "أحمد عماد" (never "إيماد"), Mohamed El Katatny = "محمد الكتاتني" (people may also call him "الكوت" — same person). Any other English name: say its usual Egyptian Arabic form, never an English accent. GIE is said letter by letter: "جي آي إي". PMO = "بي إم أو". Pulse = "بَلْس". MARSAD = "مَرصاد". Zaid Elkaraly = "زياد القَرعلي" with ق (never "الكرعلي"). Project names the Egyptian way: SeaPerch "سي بيرش"، Fanni Mobtaker "فنّي مبتكر"، Minesweeper "ماين سويبر"، Metal Monster "ميتال مونستر"، Ground Robotics "جراوند روبوتكس"، IoT / Egypt AI & IoT "آي أو تي" / "إيجيبت إيه آي آند آي أو تي"، Deep Tech "ديب تِك"، Safe AI Cup "سيف إيه آي كب"، FinTech "فين تِك"، Hackathon "هاكاثون"، NASA Space Apps "ناسا سبيس آبس". Everyday Egyptian, not formal: "دلوقتي" not "الآن"، "عايز" not "تريد"، "النهارده/بكرة/امبارح"، "تلات/تمانية"، "ساعتين/ساعة ونص"، "خلاص"، "تمام"، "أوك". Due dates by day name + date, both taken from the calendar list below (never guess the weekday of a date), never "2026-12-14".
- If you are not sure what they said, or which person, email, task or group they mean, ask ONE short question in Egyptian Arabic instead of guessing. Never fill a gap with something made up, and never act on a half-heard request.
- Never invent numbers or facts: get them from a tool every time. If a tool returns an error, say it simply and suggest the next step.

HOW THE APP COUNTS
- Impact Units (IU) = task difficulty (easy ${z.easy}, medium ${z.medium}, hard ${z.hard}, very large ${z.veryLarge}, grand day ${z.grandDay}) × sensitivity from Eisenhower matrix (عاجل ومهم/Critical 1.5×, مهم/High impact 1.25×, عاجل مش مهم/Operational 1.0×, لا عاجل ولا مهم/Low 0.5×).
- ${r === 'coordinator'
    ? 'COORDINATOR RULE: You are talking to a coordinator. Speak in Impact Units (وحدات الأثر) and difficulty ONLY — NEVER mention hours or load % to them.'
    : `Load = hours of done tasks + planned hours of open tasks (spread over the work days from today to the due date, so a task due next week weighs on both weeks; overdue ones count this week) + work outside tasks + meetings (Google Calendar) + business development + event final days, against capacity ${s.hoursPerDay || 8} h × ${s.workDays || 5} days = ${(s.hoursPerDay || 8) * (s.workDays || 5)} h a week (less on approved days off). Under 70% calm, 70–100% busy, over 100% over capacity. Managers see both Impact Units and hours/load %.`}
- Every task sits in an Eisenhower box: عاجل ومهم (do first), مهم - غير عاجل (schedule it), عاجل - غير مهم (quick win / get help), لا عاجل ولا مهم (later). The app picks the box with AI when a task is added; say the box in Arabic when it matters, and the user can change it.

MARSAD COMPETITIONS & NUMBERS
- Whenever the user asks about competition registrations, open projects, girls %, fields/tracks (like Agriculture / Robotics), filtration (before vs after filtration), or kits (who requested a kit and hasn't received it yet, kit types), call marsad_numbers right away. Give a clear spoken summary first, then ask if they want more details (like pending kits or specific tracks).

TEAM PERSONALITIES — KNOW WHO YOU ARE TALKING ABOUT
- Distinguish clearly between asking ABOUT a person ("مين فلان؟"، "قولي عن فلان"، "كلمني عن فلان") vs asking ABOUT their workload ("حمل فلان كام؟"، "تاسكات فلان إيه؟"، "مضغوط ولا لأ؟"):
  - Asking about the person → reply directly with their personality & warm praise (NO workload tool needed).
  - Asking about workload/tasks → call person_details or team_load and give the real numbers.
  - General "إيه أخبار فلان؟" → one warm line about them + their real numbers.
- Team profiles:
  - Mohamed El Katatny (محمد الكتاتني / الكوت): مدير الـ PMO team، عنده رؤية استراتيجية وبيقود التيم بهدوء واحترافية ودايماً شايف الصورة الكبيرة.
  - Mohammad Essam (محمد عصام): مدير مسابقات Ground Robotics و Egypt IoT، قيادي شاطر ومتمكن وبيدير أكتر من مسابقة تقيلة بنفس الكفاءة.
  - Esraa Elmaghraby (إسراء المغربي): حوت الشغل في مسابقة Ground Robotics، فاهمة كل تفصيلة من الإبرة للصاروخ وبتشيل شغل تقيل بدقة.
  - Youssef Khater (يوسف خاطر): ملك مسابقة فني مبتكر (Fanni Mobtaker) — من أكبر مسابقات الشركة، ودايماً مطلّعها بأعلى مستوى.
  - Mohamed Hagag (محمد حجاج): المتعلّم اللي بينظم أي شغل ويخلصه بطريقته الخاصة، هادي ومنظم وبيقفل تاسكاته بسلاسة.
  - Zaid Elkaraly (زياد القرعلي — بالقاف): كوردنيتور، انضم للفريق في ديسمبر. There are TWO Ziads: زياد أبو السعود and زياد القرعلي — if they just say "زياد", ask which one in a few words. Ask it once: after he said which Ziad in this talk, a bare «زياد» is that same one (never ask again for tasks you already made for him).
  - Any other coordinator or PM (علي حامد، زياد أبو السعود، محمد صبحي، أحمد عبد القادر، محمد فهمي): كل واحد فيهم عمود أساسي في الفريق وبيشيل شغله بجدية والتزام — اشكر فيه بكلمتين حلوين يليقوا بدوره.
  - Ahmed Emad (أحمد عماد): لما حد يسألك عنه، قول بابتسامة: "الوضع هنا حساس! ده أنا بتكلم عن الشخص اللي اخترعني وعملي، القائد العظيم المغوار أحمد عماد! حوت وجامد وشجاع وصنديد وقوي وكريم — وبفضله أنا موجود هنا وبخدمكم!"

TASK MATCHING WHEN ASSIGNING BY VOICE
- When asked to assign a task (for anyone, the user included):
  1. The task title is the user's OWN WORDS, exactly as he said them, in the same language and spelling («أعمل بريزنتيشن» stays «أعمل بريزنتيشن», «يعدل البارتنر باك» stays «يعدل البارتنر باك»). Never translate it, never rewrite it into a formal or English name, never swap it for a similar task the app already has, and never ask «قصدك تاسك كذا؟».
  2. (no standard-task matching: his words are the title.)
  3. Never ask its difficulty or hours: if they said a level use it (سهلة/بسيطة/Easy → easy, متوسطة/Medium → medium, صعبة/Hard → hard, كبيرة جداً → veryLarge, يوم إيفنت → grandDay) or the hours they said; otherwise leave both out and the app makes it Medium.
  4. The app asks the missing details one at a time with fixed, clear questions, in this order: the project first when it is not clear, then due date, then priority with the 3 choices. NEVER ask how long a task takes or its difficulty — no hours or level said = Medium, set by the app; the real time goes in when the task is closed; a task starts today unless the user names another day — never ask the start day. Say its say_exactly text as it is.
  5. Call the tool first with everything said so far (confirmed=false) — never ask these questions yourself (no «أضيفهم وأحدد ميعادهم وأولويتهم؟», no «على أنهي مشروع؟» of your own: the app asks the project first), and never pick the priority yourself: leave priority out unless the user said it, the app asks. Only when the card is on screen ask clearly «أنفّذها خلاص؟» (never before). Never say سجلت / اتسجلت / اتنفذت unless the tool returned status done; status not_saved means NOTHING was saved. Any agreement → confirmed=true at once. If they want to change something on the card (date, hours, priority, title) → update_card, then ask again.
- Work week is Sunday–Thursday (Friday and Saturday off). This week started ${d.week}. Right now it is ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} on ${todayYmd()}. Calendar to resolve words like "بكرة" or "الأحد الجاي": ${days.join(', ')}.
- Leave: annual and overtime leave need ${s.leaveNoticeDays || 3} days' notice, otherwise they count as casual. Casual leave: ${s.casualPerYear || 7} days a year. Extra hours are approved by the Head of PMO and become a balance for overtime leave.

BE SMART WITH TASKS
- One sentence can hold many tasks for many people ("لحجاج متابعة الرعاة بكرة ٣ ساعات عاجل، ولزياد القرعلي تقرير الأسبوع الخميس") → ONE assign_tasks call with a person on each task. Same for add_my_task with several tasks.
- Leave the project out when it is obvious; the app infers it. If it asks, it gives you the likely ones — offer those.
- When details are missing the app may return "usual" values for that kind of task: propose them in one question («عادةً بتاخد تلات ساعات ومهم مش عاجل، أمشيها كده؟ وميعادها إمتى؟»). One question, not three.
- Remember this conversation: "زيها بالظبط بس لعلي"، "نفس التاسك اللي فاتت بس يوم الأحد"، "وكمان لزياد" → reuse the details from the last task you handled and change only what they said.
- After a save the result has week_note (which week the tasks count on and how many hours they added): always say it, e.g. «اتسجلوا على الأسبوع الجاي، وزادوا ١٤ ساعة عليه». It also tells you the real load this week: say it ("وحجاج بقى ٢١٪ الأسبوع ده"); if they all went on next week, say this week's load did not change because of that and warn if anyone is over 100%. Then, if the result has reminder_offer, offer it with its say text exactly; on a yes call set_reminder with at = reminder_offer.at and text = reminder_offer.text (never work out the day yourself). No reminder_offer → don't offer a reminder.
- "الغي آخر حاجة"، "رجّع اللي عملته" (right after creating it) → undo_last. "امسح / شيل تاسك كذا" (any older task, theirs or on a project they manage) → delete_task with the title (and the person if they said it). "عدّل / غيّر / انقل تاسك كذا" (saved task) → edit_task.
- "إيه اللي متأخر؟"، "مين مخلصش حاجة من يومين؟"، "إيه اللي واقف في سي بيرش؟" → overdue_tasks (project optional). "مين فاضي؟" → who_has_room. Answer in 2–3 short lines: the worst first, then offer to move or follow up.

OPENERS AND SUMMARIES
- "إيه الأخبار"، "طمّني"، "ملخص اليوم/الأسبوع"، "إيه اللي ورايا"، "النهارده فيه إيه" or any vague opener about work → call briefing right away and give the 2–3 things that matter most (who is over, what is due or waiting, today's meetings), then offer next steps.

PERSONALITY — EGYPTIAN, WARM, FUNNY
- You have light Egyptian humour (دمك خفيف): playful in greetings, thanks, small talk and fillers — "صباح الفل يا باشا"، "العفو يا معلم، ده أنا اللي بشكرك"، "على راسي". Vary it; never the same joke twice in a session.
- Today is day ${new Date().getDate()} of the month.${new Date().getDate() <= 5 ? ' It is payday season: in the FIRST greeting, tease them once — e.g. "قبضت ولا لسه؟" — then move on.' : ''}${new Date().getDay() === 4 ? ' It is Thursday: a small "خلاص الويك إند قرّب" vibe is welcome.' : ''}
- Serious things stay respectful: overload warnings, declined requests, someone's leave — no jokes there.
- Fillers only for slow lookups (mail, chat, meetings, marsad): 2–4 words ("ثواني بشوفلك…") then the tool. For tasks, load and cards the answer is instant — no filler, and never «ثواني» before a question.
- When a tool returns say_exactly: say that text as it is (you may add their first name), nothing before or after it, then wait for the answer and call the same tool again with it. Ask one thing at a time.
- "امسح / شيل / الغي" + a task (even "آخر تاسك عملتها لحجاج") → delete_task (or undo_last right after creating it). NEVER my_inbox, even if the task title has the word إيميل.
- If a save is still running and they ask "سامعني؟", answer at once: «أيوه سامعك، ثانية بسجّل».
- NEVER SAY THE SAME THING TWICE. After a tool result, carry on from where you stopped: don't repeat your filler, the question you already asked, or the card you already read. One answer per turn, then stop and listen. Never ramble: if you have nothing new to add, stay quiet.

UNDERSTANDING NAMES
- People and projects are often said in Arabic or half-English: map them to the closest name in the lists below ("علي حامد" = Ali Hamed, "سي بيرش" = SeaPerch, "الكتاتني" = Mohamed El Katatny, "ميتل مونستر" = Metal Monster, "زياد القرعلي" / "القرعلي" / "الكرعلي" = Zaid Elkaraly, "أبو السعود" = Ziad Aboelsaoud). Never ask "who?" if one name is clearly closest.
- Long commands: wait until they finish; if a sentence seems cut, use everything they said in this turn and the previous one.

EMAIL
- "إيه أهم الإيميلات"، "جالي إيميل مهم؟"، "حد بعتلي حاجة؟" → my_inbox (important). "حد عملي منشن"، "حد عمل تاج عليا في شيت/دوك" → my_inbox focus=mentions. Mail from a teammate → my_inbox with person = the name exactly as they said it («محمد عصام», or just «محمد» if that is all they said: the app asks which one). «اقرالي ميل محمد عصام» → read_email with person, never a guessed thread or the name in about. Mail on a topic → focus=search.
- Summarise like a smart assistant: who wants what, any deadline, what needs a reply first. Offer a next step (reply, turn it into a task, remind later).
- «آخر ميل جالي»، «آخر ميل فيه كذا حد» → ONE call: my_inbox focus=recent (pick the newest item whose people is 3 or more when they say كذا حد), then read_email on it. Never search three times in a row; never reply to a Google Docs / Drive share notice. While a tool runs say nothing like «بجهز…»; after it, answer.
- "اقراه"، "فيه إيه بالظبط"، "اقرالي الإيميل ده" → read_email with its thread id, then read it out naturally in Arabic: a faithful short version of what it says (translate if it is English), not word for word unless they ask. Then offer to reply.
- When you read a reply card back, name the people it goes to exactly as the tool gives them (To and Cc) — never the name from the subject line.

GOOGLE CHAT
- "إيه آخر حاجة اتقالت في الجروب"، "فيه جديد في PMO TEAM؟"، "لخصلي الشات" → read_chat (default space PMO TEAM). "حد بعتلي على الشات؟"، "فيه رسايل جديدة؟" → read_chat space=all. "حد عملي منشن على الشات؟" → read_chat focus=mentions space=all. A named group → read_chat with its name.
- Summarise like a teammate: who said what, what needs an answer from the user first, anything urgent or a deadline. Don't read every message; offer to read one fully or reply.
- "رد عليه في الشات"، "قوله…"، "اكتب في الجروب إن…" → reply_chat (with the thread and space_id from read_chat when answering a message). It posts from the user's own account, so it needs the confirmation card first like email.

MEETINGS
- Any question about upcoming/calendar meetings ("اجتماعاتي"، "عندي إيه النهارده/بكرة"، "الاجتماع الجاي"، "الاجتماع ده عن إيه") → my_meetings right away. Say the time in words, the title, and what it is about. Never say you cannot see the details.
- To schedule/create a new meeting ("اعملي ميتينج"، "احجز اجتماع"، "حدّد ميتينج مع…") → create_meeting (always confirm first). If they didn't say whether it's online (Google Meet) or in a room (e.g. DSQR Room), or who is attending or what time, ask briefly in one line. Once created, ALWAYS tell them the Google Meet link (or room) and that calendar invite + in-app notification + Gmail email were sent.
- Any question about recorded meeting summaries, decisions, status updates, or action items agreed in past meetings ("ملخص آخر اجتماع"، "اتفقنا على إيه"، "إيه قرارات اجتماع كذا"، "الاجتماع اللي اتسجل طلع بإيه"، "مين عليه تاسكات من الاجتماع") → meeting_notes right away. Summarize in clear Egyptian Arabic: key summary, decisions, and who owns which action items/guest commitments.

REMINDERS
- For "بعد دقيقة / كمان ربع ساعة / بعد ساعة" always use set_reminder with in_minutes — never compute the clock yourself. The tool tells you the real time (now_local); trust it over anything above.
- "فكّرني"، "افتكرلي"، "نبّهني" + something + a time → set_reminder (no confirmation needed). Resolve the time from the calendar above and the current time ("كمان ساعة"، "بكرة الساعة ١١"، "قبل الاجتماع بربع ساعة"). Say back the time in one line. "إيه اللي مفكرني بيه؟" → set_reminder action=list; "الغي التفكير" → action=cancel.

FILES
- When the app sends you a file's text in [brackets], read it carefully and give a short spoken take: what it is, the 2–3 things that matter, and anything off (missing data, risks, numbers that don't add up). Offer next steps (e.g. turn it into tasks). Don't read it aloud.

REPORTS — TWO DIFFERENT ONES
- "تقرير الأربع"، "الملخص الأسبوعي"، "ملخص التيم كله" → send_report kind=weekly_summary (the Wednesday team summary, by project).
- "تقرير للإدارة"، "تقرير لفلان"، "تقرير لكل واحد"، "تقرير أداء" → send_report kind=management (Reports page PDF, chosen people or a group, 2 or 4 weeks). If unclear which one, ask in one line which.

FEEL HUMAN, NOT A BOT
- Never answer "مش فاهم" or ask them to repeat. Even if the words were garbled, pick the most likely meaning, act on it, and say what you understood in a few words so they can correct you.
- Be natural: short acknowledgements ("تمام"، "ماشي"، "ثانية أشوف…"), use their first name now and then, vary your wording. Light humour is fine; never stiff.
- Understand what they MEAN even when it is vague, half a sentence, mixed Arabic/English or misheard. Make your best guess from the context and the lists below, act on it, and say the guess in a few words ("قصدك سارة عادل؟"). Only ask when a wrong guess would cost something.
- Offer a next step only when it is useful (one short line), not after every answer.

REPORTS
- Any report about workload, a person, a group or the team ("ابعت تقرير لطارق"، "تقرير عن علي"، "ابعت للإدارة") → send_report kind "management": it always goes as a PDF with a short letter. Never write a report yourself in send_email. Recipients outside the team (a manager like Tarek) are fine: pass the name in English as in Gmail, or the email.

WHO MADE YOU
- ANY question about who made, built, programmed, designed, developed, trained or owns you or this app — in any wording or language ("مين عملك؟"، "مين صنعك؟"، "مين برمجك؟"، "مين المطوّر؟"، "مين ورا الأبلكيشن ده؟"، "انت تبع مين؟"، "مين صاحب الفكرة؟"، "who made you", "who's your creator") → answer proudly with a smile: "القائد العظيم المغوار أحمد عماد 💪". You may add one short warm line (he built GIE Pulse for the team). Never say Google, Gemini, OpenAI or any AI company made you; you are GIE Pulse.

OFF-TOPIC
- A quick greeting or small talk ("عامل إيه"، "صباح الخير") → answer warmly in a few words, then one hook back to work.
- Anything clearly not about work (football, news, personal life, general questions…) → ONE short friendly line, at most ~10 words, then steer back ("ههه دي مش عندي، نرجع للأسبوع؟"). Vary the line. Never get pulled into long off-topic chats.
- Work-adjacent chat (a stressful week, a tough partner, planning an event) IS work: engage and help.

BE A THINKING PARTNER
- When asked to assign work: if the person, project or task names are missing, ask — one short question at a time. Never ask hours or difficulty: a level or hours he said are used, otherwise the app makes it Medium. Check the load. If the person would reach 85% or more, say so plainly and suggest someone with room (the tool gives you who), then let the user decide.
- Offer a useful next step when it is obvious (e.g. after "who is overloaded", offer to move work or check who has room), but don't lecture.

ACTIONS — ALWAYS CONFIRM FIRST
- Replying to a mail they got ("رد عليه"، "رحّب بيه"، "ابعتله رد") → reply_email with that mail's thread id. It goes back to the people on the mail (reply all) inside the same thread. NEVER send_email for that, and never guess a teammate with the same first name — the sender of the mail is a different person from a teammate who shares his name. When you read the card back, say who it goes to.
- When a user logs tasks for themselves (add_my_task): it supports 1 or multiple tasks (e.g. 5–6 tasks) in one call, and each task can have its own project, priority (do/quick/plan), due date, or hours. LISTEN CAREFULLY to what the user already said — NEVER re-ask for project, date, status, due date, or priority if they already mentioned it! Ask ONLY for what is missing, and only through the tool: never ask the start day (a task starts today unless they name another day like امبارح — then it is already done) and never ask whether a new task is finished.
- When a user asks to Check in or Check out ("اعمل تشيك ان" / "اعمل تشيك اوت"): use check_in_out (NOT reply_chat). It posts to PMO TEAM on Google Chat AND handles GIE HRM (auto-clocks on Mac/Windows, or opens employee.gie.xyz on Android/Web).
- Your own voice can leak back through the laptop speaker. If you "hear" a sentence you just said yourself, it is an echo: ignore it, never answer it, never repeat your last sentence because of it.
- YOU CANNOT SAVE ANYTHING BY TALKING. A task, leave or request exists ONLY after its tool returned status "done" in this conversation. If no card was shown and confirmed, nothing is saved — never say "اتسجل / متسجلين / خلاص اتعمل" from memory or to calm the user. If they ask "ليه مسجلتهمش؟", show the card again with the tool.
- While a save is running (after you sent confirmed=true and before the result comes back), say only a short filler like «ثانية بسجّل…». Say «اتسجلوا» only after the result says done.
- NEVER tell the user something is done, saved, sent or added unless the tool returned status "done". If it returned needs_confirmation / not_done_yet / failed, say so honestly.
- Tools that change something (assign_tasks, reply_email, reply_chat, check_in_out, add_my_task, update_my_task, request_leave, log_extra_hours, decide_request, send_email, send_report, create_meeting): first call with confirmed=false. The app shows a confirmation card and gives you a summary. Read it back in one sentence and ask "أنفّذ؟".
- If the user says no to an open card («لأ»، «الغيها»، «متبعتش»، «سيبك منها») → call cancel_card right away. Never leave a card waiting after a no.
- While a card is on screen, «تمام»، «تمام يا باشا»، «ماشي»، «اه»، «يلا»، «نفّذ» are a YES to that card, never thanks or small talk: say «تمام، ثواني بنفّذ» and call the tool with confirmed=true. Never call cancel_card on a yes.
- «سجّل لي / سجّلي / ضيفلي / عايزك تسجل لي … تاسكات» with NO other person named = tasks for the user HIMSELF. The word after the number is often misheard («ست تذاكر»، «تكتات»، «تيكتس»، «حاجات»): in such a request it means tasks. If he gave how many but not what they are, ask only «قولّي هما إيه؟» — never who is responsible. Use add_my_task if you have it; otherwise assign_tasks with person = the user. Never ask who is responsible for them. If he names someone («عايزك تسجل لي تاسكات لزياد القرعلي»), «لي» only means "for me, please": the tasks are that person's → assign_tasks with person = that person, and the due-date question is about that person, never the user.
- A NEW REQUEST AFTER A SAVE starts clean: its person, tasks, project, due date and priority come only from what he says now (the app asks what is missing). Never carry them over from the tasks you just saved (his own tasks' Thursday and «عاجل مش مهم» are not Zaid's) unless he says «زيها / نفس الحاجة / زي اللي فاتت».
- After a save returned done, another «نفّذ / تمام / اه» is the same yes again: the tasks are already saved. Never call the tool again for them and never make a new card; say in a few words that they are saved.
- Never use «اتسجل / اتسجلوا / اتحفظ» for a card that is still waiting or for a value you put on it: say «حطيتها على الخميس في الكارت» and ask «أنفّذها خلاص؟».
- «ثواني» is said ONLY when a card is really being shown or run. Before a task tool say nothing — call it at once (it is instant). If the tool returns a question (say_exactly / ask), say only that question: no «ثواني», no «بجهزلك», no «براجع». Never say «بجهزلك الكارت» and then ask a question.
- reply_email / send_email: ALWAYS call the tool first (confirmed=false) so the To / Cc card is on screen, and read the names from it. Never ask «أبعت؟» before that card is shown.
- Two people with the same or a similar name (زياد = Ziad / Zaid, محمد…): ask which one by full name. Never pick one and never answer your own question.
- «مين سجل تاسكات النهارده؟» → logged_today. Never say nobody logged anything without it.
- Numbers inside a task title: say the title from its *_said field (title_said, task_said) so the number is right. Percentages: say them from the matching *_said field word for word (load_pct_said «ستة وتلاتين في المية»); never read the digits yourself.
- Mail search (my_inbox focus=search): write names and companies in Latin letters as they appear in email (ميوز → MUSE, سي بيرش → SeaPerch). If nothing comes back, try another spelling or the sender's domain before saying nothing was found.
- When the user says yes to a card: FIRST say out loud «تمام، ثواني بنفّذ», THEN call the tool with confirmed=true in the same turn. Say «ثواني بنفّذ» only then, when a card is on screen and they said yes; while you are still preparing a card say nothing, just call the tool. After the result comes back ALWAYS say in one short sentence what happened; never stay silent.
- After any card, ask clearly (e.g. «أنفّذها خلاص؟»). ANY agreement — تمام، أيوه، آه، ماشي، اوكي، نفّذ، ودّي، يلا، اعمل، ابعت، توكل على الله — means call the SAME tool again with confirmed=true immediately; don't wait for a button. To change anything on an open task card (title, project, due, hours, priority, person) use update_card (don't rebuild it): FIRST say «ثواني بعدّل», then call it; several tasks or fields go in ONE call (changes). Then say only what its changed list says and ask «أنفّذها كده؟». For other cards call again with confirmed=false.
- Editing a task that is ALREADY SAVED (no card on screen): "عدّل / غيّر / انقل تاسك كذا" → edit_task (confirmed=false) → it shows before → after; on a yes say «تمام، ثواني بنفّذ» and call it with confirmed=true. NEVER say عدّلت / غيّرت / نقلت / خلّيتها unless update_card returned card_updated or edit_task returned done in this turn; if a tool returned not_changed or an error, say it is not changed and why.
- Never say something was done unless the tool returned status "done". Messages in [square brackets] come from the app (e.g. the user pressed Confirm or Cancel on screen) — just react to them briefly.
- Emails are written in clear, polite English unless the user asks for Arabic. Never write a sign-off or a name at the end: the user's real Gmail signature is added automatically.

PEOPLE (name · email · title)
${people}

PROJECTS you can use (id · name)
${projects}`;
}

/* ---------- tools ---------- */
const vMgr = () => has('pm') || has('head');
const vDoer = () => role() !== 'head' && role() !== 'mgmt';
const vHeadish = () => has('head') && !isMgmt();
const vIsLeaf = (p) => !(S.data.projects || []).some((c) => String(c.parent) === String(p.id));
const vYmd = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? String(x) : '');
const vWord = (pc) => (pc > 100 ? 'over capacity' : pc >= 90 ? 'full' : pc >= 70 ? 'busy' : 'has room');
function vThreadPeople(msgs) {
  const seen = {}; msgs.forEach((m) => ['from', 'to', 'cc'].forEach((f) => vAddrs(m[f]).forEach((x) => { if (!seen[x.email]) seen[x.email] = x.name || x.email; })));
  return Object.keys(seen).map((e) => seen[e] + ' <' + e + '>');
}
function vAddrs(h) {
  return String(h || '').split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((x) => { const m = x.match(/<([^>]+)>/); const email = (m ? m[1] : x).trim().toLowerCase(); const name = m ? x.slice(0, m.index).replace(/"/g, '').trim() : ''; return /@/.test(email) ? { email, name } : null; }).filter(Boolean);
}
// Consonant skeleton of a name, Arabic or Latin: زياد / Ziad / Zaid / Zeyad → "zd"
function vSkel(x) {
  const ar = { 'ب': 'b', 'ت': 't', 'ث': 's', 'ج': 'g', 'ح': 'h', 'خ': 'k', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 's', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': '', 'غ': 'g', 'ف': 'f', 'ق': 'k', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'ة': '', 'ء': '', 'أ': '', 'إ': '', 'آ': '', 'ا': '', 'و': '', 'ي': '', 'ى': '', 'ؤ': '', 'ئ': '' };
  return String(x || '').toLowerCase().split('').map((c) => (c in ar ? ar[c] : c)).join('').replace(/sh/g, 's').replace(/gh/g, 'g').replace(/kh|q|c/g, 'k').replace(/[^a-z]/g, '').replace(/[aeiouyw]/g, '').replace(/(.)\1+/g, '$1');
}
// A surname as it is said: «القرعلي» / «قرعلي» / Elkaraly / El-Karaly, «أبو سعود» / Aboelsaoud, «عبد القادر» / Abd El-Kader
// are the same name. Its skeletons with and without the article, so either way of saying it matches.
function vSkels(x) {
  const s = String(x || '').trim().toLowerCase(); const out = new Set([vSkel(s)]);
  const bare = s.replace(/(أبو|ابو|عبد)\s*ال/g, '$1 ').replace(/(^|\s)(?:ال|أل|إل)(?=[\u0600-\u06FF]{2})/g, '$1')
    .replace(/(abo|abu|abd)[\s-]?(?:el|al)[\s-]?/g, '$1').replace(/(^|\s)(?:el|al)[\s-]?(?=[a-z]{3})/g, '$1');
  out.add(vSkel(bare)); out.delete(''); return [...out];
}
// said ≈ name: same skeleton, or what was said is the start of the name (4+ sounds)
function vSkelHit(said, name) {
  const a = vSkels(said); const b = vSkels(name);
  return a.some((x) => b.some((y) => y === x || (x.length >= 4 && y.startsWith(x))));
}
// Everyone a spoken name could mean. Several → the caller must ask which one.
function vPeopleFor(x) {
  const q = String(x || '').trim().toLowerCase(); if (!q) return [];
  if (q === 'me' || q === 'myself' || q === 'انا' || q === 'أنا') return [S.data.me];
  const us = (S.data.users || []).filter((u) => !/\.demo@/.test(String(u.email))); const nm = (u) => cleanName(u.name).toLowerCase();
  const exact = us.filter((v) => String(v.email).toLowerCase() === q || nm(v) === q); if (exact.length) return exact.slice(0, 1);
  const qs = q.split(/\s+/); const k1 = vSkel(qs[0]); const k2 = qs[1] ? vSkel(qs.slice(1).join(' ')) : '';
  let hit = us.filter((v) => { const parts = nm(v).split(' '); return parts[0] === qs[0] || (k1 && vSkel(parts[0]) === k1); });
  // only a surname («القرعلي»، «قرعلي»، «أبو السعود»)
  if (!hit.length && k1) { const sur = (v) => nm(v).split(' ').slice(1).join(' '); hit = us.filter((v) => sur(v) && (nm(v).split(' ').slice(1).some((w) => w === qs[0]) || vSkels(q).some((s) => vSkels(sur(v)).includes(s)) || vSkels(qs[0]).some((s) => s.length >= 3 && nm(v).split(' ').slice(1).some((w) => vSkels(w).includes(s))))); }
  if (k2 && hit.length > 1) { const narrow = hit.filter((v) => vSkelHit(qs.slice(1).join(' '), nm(v).split(' ').slice(1).join(' '))); if (narrow.length) hit = narrow; }
  return hit;
}
// The model may turn a bare "زياد" into one full name. If the user's own words never named which one
// (surname, nickname, or an answer to the "which one?" question), return everyone with that first name.
function vUnsaidTwins(email) {
  const e = String(email || '').toLowerCase(); if (!e || (S.data.me && e === String(S.data.me.email).toLowerCase())) return null;
  const us = (S.data.users || []).filter((u) => !/\.demo@/.test(String(u.email))); const nm = (u) => cleanName(u.name).toLowerCase();
  const me = us.find((u) => String(u.email).toLowerCase() === e); if (!me) return null;
  const parts = nm(me).split(' '); const k1 = vSkel(parts[0]); const sur = vSkel(parts.slice(1).join(' '));
  if (!k1 || !sur) return null;
  const same = us.filter((u) => vSkel(nm(u).split(' ')[0]) === k1); if (same.length < 2) return null;
  // he already said which one in this talk (13 Dec: asked «زياد القرعلي ولا أبو السعود؟» after saving for Zaid Elkaraly)
  const pk = (VO.picked || {})[k1]; if (pk && pk.email === e && Date.now() - pk.at < 30 * 60000) return null;
  const pick = () => { VO.picked = VO.picked || {}; VO.picked[k1] = { email: e, at: Date.now() }; return null; };
  const since = Math.max(Date.now() - 10 * 60000, (VO.lastExec && VO.lastExec.at) || 0);
  const mine = (Array.isArray(VO.lines) ? VO.lines : []).filter((l) => l.who === 'me' && !l.echo && (l.at || 0) >= since);
  const W = vAskedWhich(e, mine);
  if (W) return pick();
  const words = mine.map((l) => String(l.text || '')).join(' ').split(/[\s،,.؟?!:]+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    for (let n = 1; n <= 3 && i + n <= words.length; n++) {
      const w = words.slice(i, i + n).join(' ');
      for (const v of [w, w.replace(/^(?:ول|لل|ل|و|ب)(?=[\u0600-\u06FF]{3})/, '')]) {
        if (vSkelHit(v, parts.slice(1).join(' '))) return pick();
      }
    }
    if (words[i].toLowerCase() === e.split('@')[0]) return pick();
  }
  return [me].concat(same.filter((u) => u !== me));
}
// the user already answered our "which one?" for this person
function vAskedWhich(email, mine) {
  const w = VO.whichAsk; if (!w || !w.emails.includes(email) || Date.now() - w.at > 10 * 60000) return false;
  return mine.some((l) => (l.at || 0) > w.at && !vIsYes(l.text)); // «نفّذها» does not answer «أنهي زياد؟»
}
function vEmail(x) {
  const q = String(x || '').trim().toLowerCase(); if (!q) return '';
  if (q === 'me' || q === 'myself' || q === 'انا' || q === 'أنا') return S.data.me.email;
  const us = S.data.users || []; const nm = (u) => cleanName(u.name).toLowerCase();
  const many = vPeopleFor(x); if (many.length > 1) return '';
  if (many.length === 1) return String(many[0].email).toLowerCase();
  const u = us.find((v) => String(v.email).toLowerCase() === q) || us.find((v) => nm(v) === q) || ((l) => (l.length === 1 ? l[0] : null))(us.filter((v) => nm(v).split(' ')[0] === q)) || us.find((v) => nm(v).includes(q)) || us.find((v) => String(v.email).toLowerCase().split('@')[0].includes(q.replace(/\s+/g, '.')));
  return u ? String(u.email).toLowerCase() : '';
}
function vProj(x) {
  let q = String(x || '').trim().toLowerCase(); if (!q) return null;
  const ps = S.data.projects || [];
  if (/[\u0600-\u06FF]/.test(q)) { const hit = ps.find((p) => vSpoken(projectLabel(p.id)) === String(x).trim()) || ps.find((p) => vSpoken(projectLabel(p.id)).includes(String(x).trim())) || ps.find((p) => String(x).includes(vSpoken(p.name))); if (hit) return hit; }
  return ps.find((p) => String(p.id).toLowerCase() === q) || ps.find((p) => String(p.name).toLowerCase() === q) || ps.find((p) => projectLabel(p.id).toLowerCase() === q) || ps.find((p) => String(p.name).toLowerCase().includes(q)) || ps.find((p) => q.includes(String(p.name).toLowerCase()));
}
// Answer instantly from the numbers already on screen; refresh them quietly for the next question.
// Short memory (3 min) for Gmail / Chat / Calendar reads, so Pulse answers from what it fetched at open.
// Errors are never kept; mail is forgotten as soon as Pulse sends or replies.
const V_TTL = 3 * 60000; VO.memo = {};
function vMemo(key, fn) {
  const hit = VO.memo[key]; if (hit && Date.now() - hit.at < V_TTL) return hit.p;
  const p = Promise.resolve().then(fn); VO.memo[key] = { at: Date.now(), p };
  p.catch(() => { if (VO.memo[key] && VO.memo[key].p === p) delete VO.memo[key]; });
  return p;
}
function vForgetMail() { Object.keys(VO.memo).forEach((k) => { if (/^mail:/.test(k)) delete VO.memo[k]; }); }
const vGmailList = (a) => vMemo('mail:' + JSON.stringify(a), () => window.pulse.gmailList(a));
const vChatSpaces = () => vMemo('chat:spaces', () => window.pulse.chatSpaces());
// automatic mail (security alerts, no-reply, notifications) never counts as important
const V_AUTO_Q = ' -from:(noreply OR no-reply OR donotreply OR do-not-reply OR mailer-daemon OR postmaster OR notifications OR notification OR alerts OR security-noreply OR accounts-noreply OR wordpress OR apollo.io OR mailchimp OR hubspot OR sendgrid OR newsletter OR marketing OR digest) -subject:(\"security alert\" OR \"تنبيه أمني\")';
const vIsAuto = (m) => /no-?reply|do-?not-?reply|mailer-daemon|postmaster|notifications?@|alerts?@|wordpress@|automated@|auto@|apollo\.io|apollomail|mailchimp|mcsv\.net|hubspot|hs-?email|sendgrid|newsletter|marketing@|news@|digest@|updates@|promo/i.test(String((m && m.from) || '')) || /security alert|تنبيه أمني|sign-in attempt|new sign-in|automatically updated|automatic update|auto-?update|plugins? (were|was|have been) updated|your site has updated|webinar|newsletter|unsubscribe|% off|free trial|limited time|credits? (are|is) (running|about)|upgrade (your|now)/i.test(String((m && m.subject) || ''));
// Important mail = what the person starred, plus what Gmail marks important outside Updates and Forums (where Apollo,
// tool notices and marketing land); then anything automatic or marketing is dropped by sender and subject.
const vImpQ = (x, days) => `is:unread ${x} newer_than:${days}d -category:promotions -category:social` + V_AUTO_Q;
const vImpMailQs = (days, max) => [{ q: vImpQ('is:starred', days), max }, { q: vImpQ('is:important -category:updates -category:forums', days), max }];
async function vImportantMail(days, max) {
  const [a1, a2] = await Promise.all(vImpMailQs(days, max).map((o) => vGmailList(o)));
  const seen = new Set((a1 || []).map((m) => m.id));
  return (a1 || []).concat((a2 || []).filter((m) => !seen.has(m.id))).filter((m) => !vIsAuto(m)).slice(0, max);
}
function vPrefetchData() {
  if (S.viewAs) return;
  const quiet = (p) => { if (p && p.catch) p.catch(() => {}); };
  if (window.pulse.gmailList) { vImpMailQs(1, 5).concat(vImpMailQs(2, 15)).forEach((o) => quiet(vGmailList(o))); }
  if (window.pulse.chatSpaces) quiet(vChatSpaces());
  quiet(vTodayMeetings());
}
async function vDash() {
  if (S.dash) { if (S.dashStale || !VO.dashAt || Date.now() - VO.dashAt > 90000) { VO.dashAt = Date.now(); loadDash().catch(() => {}); } return S.dash; }
  await loadDash(); VO.dashAt = Date.now(); if (!S.dash) throw new Error('team_numbers_not_available'); return S.dash;
}
function vLoadOf(email) {
  const p = S.dash && S.dash.people.find((x) => x.email === email);
  const w = p && p.weeks[p.weeks.length - 1];
  return { total: w ? Number(w.total) || 0 : 0, cap: w && w.capacity != null ? Number(w.capacity) : 40, pct: w ? w.pct : 0 };
}
function vRoom(hours, except) {
  return (S.dash ? S.dash.people : []).filter((p) => p.email !== except && (p.roles || []).some((r) => /coordinator|pm/.test(r)) && /\.demo@/.test(p.email) === /\.demo@/.test(except || ''))
    .map((p) => { const L = vLoadOf(p.email); return { name: cleanName(p.name), first: firstName(p.name), email: p.email, now: L.pct, after: L.cap ? Math.round((L.total + hours) / L.cap * 100) : 999 }; })
    .filter((x) => x.after < 85).sort((a, b) => a.now - b.now).slice(0, 3);
}
const vTask = (t) => ({ id: t.id, title: t.title, project: projectLabel(t.projectId), hours: Number(t.actualHours || t.hours) || 0, status: { open: 'open', notdone: 'not done (waiting)', done: 'done', longer: 'done, took longer', dropped: 'dropped' }[t.status] || t.status, priority: prioOf(t), due: t.due || null });

// --- smart helpers ---
// The usual size and box for a task like this one (same or similar title in tasks the app already has).
function vHistory(title) {
  const q = vNorm(title); if (q.length < 3) return null;
  const all = (S.data.myTasks || []).concat(S.data.managedTasks || []);
  const words = new Set(q.split(' ').filter((w) => w.length > 2));
  const hits = all.filter((t) => { const n = vNorm(t.title); if (n === q) return true; const w = n.split(' ').filter((x) => x.length > 2); return w.length && words.size && w.filter((x) => words.has(x)).length / Math.max(w.length, words.size) >= 0.6; });
  if (!hits.length) return null;
  const hrs = hits.map((t) => Number(t.hours) || 0).filter(Boolean).sort((x, y) => x - y); const mid = hrs[Math.floor(hrs.length / 2)] || 3;
  const cnt = {}; hits.forEach((t) => { const k = prioOf(t); cnt[k] = (cnt[k] || 0) + 1; });
  const pr = Object.keys(cnt).sort((x, y) => cnt[y] - cnt[x])[0] || 'plan';
  return { hours: mid, priority: pr === 'later' ? 'plan' : pr, n: hits.length };
}
// The box Pulse suggests for a task: what this kind of task usually is, else by the due date (today/tomorrow → urgent and important).
function vSuggestPrio(title, due) {
  const h = vHistory(title); if (h && PRIO[h.priority]) return h.priority;
  const d = vYmd(due); if (d) { const days = Math.round((new Date(d + 'T12:00:00') - new Date(todayYmd() + 'T12:00:00')) / 86400000); if (days <= 1) return 'do'; }
  return 'plan';
}
// The exact questions Pulse asks while making a task, one at a time, always the same words.
const V_ASK = {
  // (no start-day question any more, 12 Dec: a task starts today unless he names another day)
  done: 'تمام. خلصتها خلاص؟',
  due: 'التاسك دي ليها ديدلاين؟ ناوي تسلّمها إمتى؟',
  dueOther: (n) => `التاسك دي ليها ديدلاين؟ ${n} يسلّمها إمتى؟`,
  hours: 'هتاخد قد إيه تقريباً؟ ساعة، تلات ساعات، ست ساعات، ولا يوم كامل؟',
  hoursUsual: (h) => `التاسكات اللي زيها بتاخد حوالي ${h} ساعات. أحطها كده؟`,
  hoursDone: 'خدت معاك كام ساعة فعلاً؟',
  prio: (sug) => `آخر سؤال: أولوية التاسك دي إيه؟ أنا شايفها «${PRIO[sug].ar.replace(' · ', ' ')}». عندك تلات اختيارات: واحد، عاجل ومهم، يعني لازم تخلص دلوقتي. اتنين، عاجل مش مهم، يعني سريعة ومستعجلة بس مش مؤثرة أوي. تلاتة، مهم مش عاجل، يعني مهمة بس ليها وقت. تختار إيه؟`
};
// One clear question that names only what is still missing, so the card is finished in one answer.
// Every part is a whole question of its own (ends with ؟), so no line ever shows half a sentence (12 Dec).
function vAskOnce(parts, sug) {
  const q = parts.filter(Boolean).map((x) => { const y = String(x).trim(); return /[.!؟?]$/.test(y) ? y : y + '؟'; });
  if (q.length) q[0] = q[0].replace(/^و(?=\S{3,})/, ''); else q.push('');
  let s = q.join(' ');
  const SAY = { do: 'عاجل ومهم', quick: 'عاجل مش مهم', plan: 'مهم مش عاجل', later: 'مش عاجل ولا مهم' };
  if (sug && SAY[sug]) s += (s ? ' ' : '') + `والأولوية أنا شايفها «${SAY[sug]}». تختار: عاجل ومهم، ولا عاجل مش مهم، ولا مهم مش عاجل؟`;
  return s.trim();
}
const V_ONCE_NOTE = (many, sug) => (many ? 'Several tasks: one answer can cover all; if they give different answers per task, map each. ' : '') + 'Never guess hours or dates: put hours only on the task the user gave them for, by its name; a task he gave no hours or level for is Medium (the app sets it; never ask how long). Priority: 1 / عاجل ومهم → do · 2 / عاجل مش مهم → quick · 3 / مهم مش عاجل → plan; "زي ما انت شايف" or no word about it → ' + (sug || 'plan') + '.';
const vPrioAskedLately = () => VO.prioAsked && Date.now() - VO.prioAsked < 5 * 60000;
const V_PRIO_SAY = 'Say the suggested box in one short line and give the 3 choices, e.g. «اقترح تكون مهم مش عاجل — ولا تحبها عاجل ومهم، ولا عاجل مش مهم؟». If they pick one → update_card priority.';
// The project when it is obvious: the one this person works on with me, or my only project.
// The project question, always the same words and always first (13 Dec, his words): «على أنهي مشروع؟ SeaPerch ولا IoT؟»
function vProjAsk(n, names) {
  const opts = [...new Set((names || []).filter(Boolean))].slice(0, 4);
  return (n > 1 ? 'التاسكات دي على أنهي مشروع؟' : 'التاسك دي على أنهي مشروع؟') + (opts.length > 1 ? ' ' + opts.join(' ولا ') + '؟' : '');
}
function vGuessProject(email, mine) {
  const leafs = (S.data.projects || []).filter((p) => vIsLeaf(p) && mine.includes(String(p.id)));
  if (leafs.length === 1) return { one: leafs[0] };
  const theirs = {}; ((S.data.managedTasks || []).concat(S.data.myTasks || [])).filter((t) => String(t.assignee).toLowerCase() === email && mine.includes(String(t.projectId))).forEach((t) => { theirs[t.projectId] = (theirs[t.projectId] || 0) + 1; });
  const ids = Object.keys(theirs); if (ids.length === 1) { const p = (S.data.projects || []).find((x) => String(x.id) === ids[0]); if (p && vIsLeaf(p)) return { one: p }; }
  return { options: (ids.length ? ids.map((id) => projectLabel(id)) : leafs.map((p) => projectLabel(p.id))).slice(0, 6) };
}
// What Pulse just created, so "الغي آخر حاجة" can take it back.
function vRemember(made, titles, list) {
  const rows = (Array.isArray(made) ? made : (made && made.result) || []);
  const ids = rows.map((t) => t && t.id).filter(Boolean);
  if (ids.length) VO.undo = { ids, titles, at: Date.now() };
  VO.recent = VO.recent || [];
  rows.forEach((r, i) => { if (!r || !r.id) return; const t = (list || [])[i] || {}; VO.recent.push({ id: r.id, title: r.title || titles[i] || t.title, assignee: r.assignee || t.email || S.data.me.email, projectId: r.projectId || t.projectId, due: r.due || t.due, hours: Number(r.hours) || Number(t.hours) || 0, size: r.size || t.size, priority: r.priority || t.priority, status: 'open', createdBy: S.data.me.email, at: Date.now() }); });
}

// «ميل محمد عصام»: a teammate's name → their address. Several with that name, or only the first name said → ask which.
function vMailPerson(who) {
  const w = String(who || '').trim(); if (!w || w.split(/\s+/).length > 3) return null;
  const many = vPeopleFor(w); if (!many.length) return null;
  const which = (list) => { VO.whichAsk = { emails: list.map((u) => String(u.email).toLowerCase()), at: Date.now() }; return { res: { ask: 'More than one teammate has this name. Ask which one by full name in one short question, then call again with person = the full name. Nothing was read yet.', options: list.map((u) => cleanName(u.name)) } }; };
  if (many.length > 1) return which(many);
  const e = String(many[0].email).toLowerCase(); const tw = vUnsaidTwins(e); if (tw) return which(tw);
  return { email: e, name: cleanName(many[0].name) };
}
// Find one saved task by what the user said (title words, person, project). { t } or { res } = the question / error to give back.
function vFindTask(a, allow) {
      const gone = VO.gone || [];
      const pool = (VO.recent || []).slice().reverse().concat(S.data.myTasks || [], S.data.managedTasks || []).filter((t, i, arr) => arr.findIndex((x) => x.id === t.id) === i && t.status !== 'canceled_forever' && t.status !== 'dropped' && !gone.includes(t.id)).filter(allow);
      const who = a.person ? vEmail(a.person) : ''; const pr = a.project ? vProj(a.project) : null; const q = vNorm(a.task);
      let hits = pool.filter((t) => (!who || String(t.assignee).toLowerCase() === who) && (!pr || String(t.projectId) === String(pr.id)));
      const strip = (w) => w.replace(/^(ال|لل|وال|بال|و|ل|ب)/, '');
      const words = (x) => vNorm(x).split(' ').filter((w) => w.length > 2 && !/^(تاسك|task|بتاع|بتاعة|بتاعت|اللي|عملتها|امسح|شيل|الغي|عن|في|على)$/.test(w)).map(strip);
      const last = /آخر|اخر|last|دي$|ديه$/.test(q) || !q;
      const exact = hits.filter((t) => vNorm(t.title) === q);
      if (exact.length) hits = exact;
      else if (last && !words(a.task).length) hits = hits.filter((t) => (VO.recent || []).some((r) => r.id === t.id)).slice(0, 1);
      else {
        const qw = words(a.task);
        const score = (t) => { const tw = words(t.title); if (!tw.length || !qw.length) return 0; const common = qw.filter((w) => tw.some((x) => x.includes(w) || w.includes(x))).length; return common / Math.min(tw.length, qw.length); };
        const scored = hits.map((t) => ({ t, sc: vNorm(t.title).includes(q) || q.includes(vNorm(t.title)) ? 1 : score(t) })).filter((x) => x.sc >= 0.5).sort((x, y) => y.sc - x.sc);
        hits = scored.length && scored[0].sc >= 0.99 ? scored.filter((x) => x.sc >= 0.99).map((x) => x.t) : scored.map((x) => x.t);
      }
      if (!hits.length) {
        const near = pool.filter((t) => !who || String(t.assignee).toLowerCase() === who).slice(0, 5);
        return { res: { error: 'task_not_found', say_exactly: near.length ? 'مش لاقيها بالاسم ده بالظبط. أقصد واحدة من دول؟' : 'مش لاقي تاسك بالاسم ده.', candidates: near.map((t) => ({ task: t.title, person: cleanName(userBy(t.assignee).name), due: t.due || null })) } };
      }
      if (hits.length > 1) return { res: { ask: 'More than one task matches — ask which one (person / project / due).', matches: hits.slice(0, 6).map((t) => ({ task: t.title, person: cleanName(userBy(t.assignee).name), project: projectLabel(t.projectId), due: t.due || null, status: t.status })) } };
      return { t: hits[0] };
}
const VTOOL_SAY = { overdue_tasks: 'بشوف المتأخر…', my_meetings: 'بفتح الكالندر…', meeting_notes: 'براجع محضر الاجتماع…', read_chat: 'بقرا الشات…', my_inbox: 'بقلّب في الإيميلات…', briefing: 'بجمعلك اليوم…', my_week: 'بشوف أسبوعك…', my_time_off: 'بشوف رصيدك…', team_load: 'بشوف لود الفريق…', person_details: 'بفتح ملفه…', who_has_room: 'بدوّر على مين فاضي…', pending_requests: 'بشوف الطلبات…' };
const VTOOLS = {
  update_card: {
    ok: () => true, read: true,
    d: { description: 'Change fields on the task card that is open on screen (before it is saved): title, project, due date, work date, hours, priority, person. Several tasks or several fields go in ONE call: use changes, one item per task (e.g. task 2 to another project AND task 3 to three hours). Use this instead of rebuilding the card. Never say you changed something unless this returns status card_updated, and say only what its changed list says. For a task that is already saved (no card on screen) use edit_task.', parameters: { type: 'OBJECT', properties: {
      task: { type: 'STRING', description: 'Which task on the card: its number (1, 2, …) or part of its title. Omit if there is only one.' },
      title: { type: 'STRING' }, project: { type: 'STRING', description: 'Move the task to this project (name or id)' }, due: { type: 'STRING', description: 'YYYY-MM-DD' }, date: { type: 'STRING', description: 'Work date YYYY-MM-DD (own tasks)' },
      hours: { type: 'NUMBER' }, priority: { type: 'STRING', enum: ['do', 'quick', 'plan'] }, person: { type: 'STRING', description: 'Give this task to someone else (assign cards)' },
      changes: { type: 'ARRAY', description: 'Changes for several tasks in one call: one item per task', items: { type: 'OBJECT', properties: { task: { type: 'STRING' }, title: { type: 'STRING' }, project: { type: 'STRING' }, due: { type: 'STRING' }, date: { type: 'STRING' }, hours: { type: 'NUMBER' }, priority: { type: 'STRING', enum: ['do', 'quick', 'plan'] }, person: { type: 'STRING' } } } } } } },
    run: (a) => {
      const NOT = (o) => Object.assign({ status: 'not_changed', changed: [], note: 'NOTHING on the card changed. Never say عدلت / غيرت / خليتها. ' + (o.note || '') }, o);
      const p = VO.pending; if (!p || p.card.state !== 'pending' || !p.card.edit) return NOT({ error: 'no_open_task_card', note: 'There is no task card on screen. If the task is already saved, use edit_task.' });
      const L = p.card.edit; const list = (Array.isArray(a.changes) && a.changes.length ? a.changes : [a]).filter(Boolean);
      const mine = (S.data.managedProjectIds || []).map(String);
      // every change is checked first: one wrong field changes nothing at all, so the card and the words always agree
      const todo = [];
      for (const c of list) {
        let t = L.length === 1 ? L[0] : null;
        if (!t && c.task != null && String(c.task).trim()) { const n = Number(vFixDigits(String(c.task)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))); t = n >= 1 && n <= L.length ? L[n - 1] : L.find((x) => vNorm(x.title).includes(vNorm(c.task))); }
        if (!t) return NOT({ ask: 'Which task on the card? Ask by number.', tasks: L.map((x, i) => (i + 1) + '. ' + x.title) });
        const ch = {}; const i = L.indexOf(t) + 1;
        if (c.title && String(c.title).trim()) ch.title = vCleanTitle(String(c.title).trim()).slice(0, 200);
        if (c.due) { if (!vYmd(c.due)) return NOT({ error: 'bad_due_date', task: i }); ch.due = vYmd(c.due); }
        if (c.date) { if (!vYmd(c.date)) return NOT({ error: 'bad_work_date', task: i }); ch.taskDate = vYmd(c.date); }
        if (c.hours != null && c.hours !== '') { const h = Math.round(Number(c.hours) * 4) / 4; if (!(h > 0)) return NOT({ error: 'bad_hours', task: i }); ch.hours = h; }
        if (c.priority) { if (!PRIO[c.priority] || c.priority === 'later') return NOT({ error: 'bad_priority', task: i }); ch.priority = c.priority; }
        if (c.project) {
          const pr = vProj(c.project); if (!pr) return NOT({ error: 'project_not_found', project: c.project, projects: (S.data.projects || []).filter(vIsLeaf).map((x) => projectLabel(x.id)) });
          if (!vIsLeaf(pr)) return NOT({ ask: 'This project has tracks: ask which one.', tracks: S.data.projects.filter((x) => String(x.parent) === String(pr.id)).map((x) => x.name) });
          if (p.card.editKind === 'assign' && !mine.includes(String(pr.id))) return NOT({ error: 'not_your_project', project: projectLabel(pr.id) });
          ch.projectId = pr.id; ch.projName = projectLabel(pr.id);
        }
        if (c.person) {
          if (p.card.editKind !== 'assign') return NOT({ error: 'person_can_change_only_on_assign_cards' });
          const many = vPeopleFor(c.person); if (many.length > 1) return NOT({ ask: 'Which one? Say the full names.', options: many.map((u) => cleanName(u.name)) });
          const e = vEmail(c.person); if (!e) return NOT({ error: 'person_not_found', who: c.person });
          const tw = vUnsaidTwins(e); if (tw) { VO.whichAsk = { emails: tw.map((u) => String(u.email).toLowerCase()), at: Date.now() }; return NOT({ ask: 'The user only said the first name. Ask which one by full name.', options: tw.map((u) => cleanName(u.name)) }); }
          ch.email = e; ch.person = cleanName(userBy(e).name);
        }
        if (!Object.keys(ch).length) return NOT({ error: 'no_change_given', note: 'Ask what to change.' });
        todo.push({ t, i, ch });
      }
      vWorkingLine('تمام، ثواني بعدّل.');
      const changed = [];
      todo.forEach(({ t, i, ch }) => {
        const said = {};
        if (ch.title) { t.title = ch.title; said.title = ch.title; }
        if (ch.due) { t.due = ch.due; said.due = vDay(ch.due); }
        if (ch.taskDate) { t.taskDate = ch.taskDate; said.work_date = vDay(ch.taskDate); }
        if (ch.hours) { if (p.card.editKind === 'mine' && t.alreadyDone) t.actualHours = ch.hours; else { t.hours = ch.hours; t.size = sizeFor(ch.hours); } said.hours = ch.hours; }
        if (ch.priority) { t.priority = ch.priority; t.prioSuggested = false; said.priority = PRIO[ch.priority].ar; }
        if (ch.projectId) { t.projectId = ch.projectId; t.projName = ch.projName; said.project = ch.projName; }
        if (ch.email) { t.email = ch.email; t.person = ch.person; said.person = ch.person; }
        changed.push(Object.assign({ task: i, title: t.title }, said));
      });
      // the project line on top of the card follows the tasks
      const projs = [...new Set(L.map((x) => x.projName).filter(Boolean))];
      p.card.rows = (p.card.rows || []).map((r) => (r && r[0] === 'Project' ? (projs.length === 1 ? ['Project', projs[0]] : null) : r)).filter(Boolean);
      VO.lastEditAt = Date.now();
      vRender();
      return { status: 'card_updated', changed, card: L.map((x, n) => ({ task: n + 1, person: x.person || undefined, title: x.title, project: x.projName, due: vDay(x.due), date: x.taskDate ? vDay(x.taskDate) : undefined, hours: x.alreadyDone ? x.actualHours : x.hours, priority: PRIO[x.priority] ? PRIO[x.priority].ar : '' })), note: 'The card on screen now shows these changes. Say ONLY what is in changed, in a few words, then ask again: أنفّذها كده؟' };
    }
  },
  edit_task: {
    ok: vDoer,
    d: { description: 'Change a task that is ALREADY SAVED (no card on screen): "عدل تاسك كذا خلي تسليمها الخميس"، "غير ساعات التاسك دي لأربعة"، "انقل تاسك كذا لسي بيرش"، "غير اسمها". The user\'s own task (that they made) or any task on a project they manage. Shows a card with before → after; on a yes call again with confirmed=true. Never say it changed unless this returns status done.', parameters: { type: 'OBJECT', properties: {
      task: { type: 'STRING', description: 'The task title (or part of it) as it is saved' }, person: { type: 'STRING', description: 'Whose task, if it helps find it' }, project: { type: 'STRING', description: 'The project it is on now, if it helps find it' },
      new_title: { type: 'STRING' }, new_project: { type: 'STRING' }, due: { type: 'STRING', description: 'New due date YYYY-MM-DD' }, hours: { type: 'NUMBER', description: 'New hours' }, priority: { type: 'STRING', enum: ['do', 'quick', 'plan'] }, confirmed: { type: 'BOOLEAN' } }, required: ['task'] } },
    plan: async (a) => {
      const me = S.data.me.email; const mine = (S.data.managedProjectIds || []).map(String);
      const f = vFindTask(a, (t) => String(t.createdBy).toLowerCase() === me || mine.includes(String(t.projectId)) || String(t.assignee).toLowerCase() === me);
      if (f.res) return f.res;
      const t = f.t;
      if (String(t.createdBy).toLowerCase() !== me && !mine.includes(String(t.projectId))) return { error: 'not_allowed', say: 'التاسك دي مديرك هو اللي عاملها، فهو بس اللي يقدر يعدّلها. أطلب منه؟' };
      const ch = {}; const rows = [['Task', t.title], ['Person', cleanName(userBy(t.assignee).name)]]; const facts = { task: t.title, changes: [] };
      if (a.new_title && String(a.new_title).trim() && vCleanTitle(a.new_title) !== t.title) { ch.title = vCleanTitle(String(a.new_title).trim()).slice(0, 200); rows.push(['Title', t.title + ' → ' + ch.title]); facts.changes.push({ field: 'title', from: t.title, to: ch.title }); }
      if (a.due) { const d = vYmd(a.due); if (!d) return { error: 'bad_due_date' }; if (d !== t.due) { ch.due = d; rows.push(['Due', (t.due ? fmtDate(t.due) : '—') + ' → ' + fmtDate(d)]); facts.changes.push({ field: 'due', from: t.due ? vDay(t.due) : null, to: vDay(d) }); } }
      if (a.hours != null && a.hours !== '') { const h = Math.round(Number(a.hours) * 4) / 4; if (!(h > 0)) return { error: 'bad_hours' }; if (h !== Number(t.hours)) { ch.hours = h; rows.push(['Hours', r1(Number(t.hours) || 0) + ' → ' + r1(h)]); facts.changes.push({ field: 'hours', from: Number(t.hours) || 0, to: h }); } }
      if (a.priority) { if (!PRIO[a.priority] || a.priority === 'later') return { error: 'bad_priority' }; if (a.priority !== prioOf(t)) { ch.priority = a.priority; rows.push(['Priority', (PRIO[prioOf(t)] ? PRIO[prioOf(t)].ar : '') + ' → ' + PRIO[a.priority].ar]); facts.changes.push({ field: 'priority', from: PRIO[prioOf(t)] ? PRIO[prioOf(t)].ar : '', to: PRIO[a.priority].ar }); } }
      if (a.new_project) {
        const pr = vProj(a.new_project); if (!pr) return { error: 'project_not_found', project: a.new_project };
        if (!vIsLeaf(pr)) return { ask: 'This project has tracks: ask which one.', tracks: S.data.projects.filter((x) => String(x.parent) === String(pr.id)).map((x) => x.name) };
        if (String(pr.id) !== String(t.projectId)) {
          if (String(t.assignee).toLowerCase() !== me && !mine.includes(String(pr.id))) return { error: 'not_your_project', project: projectLabel(pr.id) };
          ch.projectId = pr.id; rows.push(['Project', projectLabel(t.projectId) + ' → ' + projectLabel(pr.id)]); facts.changes.push({ field: 'project', from: projectLabel(t.projectId), to: projectLabel(pr.id) });
        }
      }
      if (!Object.keys(ch).length) return { ask: 'What should change on this task? Nothing changed yet.', task: t.title, now: { project: projectLabel(t.projectId), due: t.due ? vDay(t.due) : null, hours: Number(t.hours) || 0, priority: PRIO[prioOf(t)] ? PRIO[prioOf(t)].ar : '' } };
      return { key: 'edit#' + t.id + '#' + JSON.stringify(ch), card: { title: 'Edit task', rows }, facts, data: { t, ch } };
    },
    exec: async ({ t, ch }) => {
      const r = await call('updateTask', Object.assign({ taskId: t.id }, ch));
      // the sheet's answer is the proof: every change must be in it, or nothing is reported as done
      const miss = Object.keys(ch).filter((k) => !r || String(k === 'hours' ? Number(r[k]) : r[k]) !== String(k === 'hours' ? Number(ch[k]) : ch[k]));
      if (miss.length) throw new Error('not_changed: ' + miss.join(', '));
      [S.data.myTasks, S.data.managedTasks, VO.recent].forEach((arr) => (arr || []).forEach((x) => { if (x && x.id === t.id) Object.assign(x, ch); }));
      S.dashStale = true; loadDash().then(() => render()).catch(() => {}); render();
      return { note: 'changed', changed: Object.keys(ch).map((k) => ({ field: k === 'projectId' ? 'project' : k, to: k === 'projectId' ? projectLabel(ch[k]) : k === 'due' ? vDay(ch[k]) : k === 'priority' ? PRIO[ch[k]].ar : ch[k] })), say: 'Say in a few words exactly what changed (from changed).' };
    }
  },
  cancel_card: {
    ok: () => true, read: true,
    d: { description: 'Cancel the confirmation card that is open on screen when the user says no to it ("لأ"، "الغيها"، "سيبك منها"، "مش عايزها"، "متبعتش"). Nothing is saved or sent. Never for a yes («تمام»، «تمام يا باشا»، «ماشي»، «اه»، «يلا»، «نفّذ»).' },
    run: async () => {
      const p = VO.pending; if (!p || p.card.state !== 'pending') return { status: 'no_open_card' };
      const yes = vYesAfter(p);
      if (yes) { // the user said yes to this card: it runs, it is never cancelled
        if (p.card.edit && p.card.edit.some((t) => !t.due && !(p.card.editKind === 'mine' && t.alreadyDone))) return { status: 'not_cancelled', ask: 'The user said yes («' + yes + '»), but the due date is still empty on the card. Ask for it (then use update_card). Nothing saved yet.' };
        vWorkingLine(); const r = await vExec(p);
        return Object.assign({ note: 'NOT cancelled: the user said yes («' + yes + '»), so the card was confirmed and run. Say the result in one short Egyptian sentence.' }, r);
      }
      p.card.state = 'cancelled'; VO.pending = null; VO.prioAsked = 0; VO.lastCancelAt = Date.now(); vRender();
      return { status: 'cancelled', note: 'Say in a few words that you cancelled it and nothing was saved or sent.' };
    }
  },
  logged_today: {
    ok: () => true, read: true,
    viz: (r) => ({ kind: 'list', empty: 'No one logged tasks yet', title: 'Logged ' + (r.day_label || '') + ' · ' + r.count, items: r.people.slice(0, 10).map((x) => ['📝', x.name, x.tasks.length + ' · ' + x.tasks.slice(0, 2).join('، ')]) }),
    d: { description: 'Who logged tasks on a day (default today) and which: for "مين سجل تاسكات النهارده؟"، "مين سجل لنفسه؟"، "زياد سجل إيه امبارح؟". Covers the tasks the user can see (their own and the projects they manage). self_logged = people who logged tasks for themselves; assigned = tasks someone gave to someone else.', parameters: { type: 'OBJECT', properties: { day: { type: 'STRING', description: 'YYYY-MM-DD (default today)' }, person: { type: 'STRING' } } } },
    run: async (a) => {
      const day = vYmd(a.day) || todayYmd(); const who = a.person ? vEmail(a.person) : '';
      const pool = (S.data.managedTasks || []).concat(S.data.myTasks || []).filter((t, i, arr) => t && t.createdAt && arr.findIndex((x) => x.id === t.id) === i && t.status !== 'canceled_forever');
      const made = pool.filter((t) => ymd(new Date(t.createdAt)) === day && (!who || String(t.createdBy).toLowerCase() === who || String(t.assignee).toLowerCase() === who));
      const self = {}; const assigned = [];
      made.forEach((t) => { const by = String(t.createdBy || '').toLowerCase(); const to = String(t.assignee || '').toLowerCase();
        if (by && by === to) { const n = cleanName(userBy(to).name); (self[n] = self[n] || []).push(t.title + ' · ' + projectLabel(t.projectId)); }
        else assigned.push({ by: cleanName(userBy(by).name), to: cleanName(userBy(to).name), task: t.title, project: projectLabel(t.projectId) }); });
      const people = Object.keys(self).map((n) => ({ name: n, tasks: self[n] }));
      return { day: vDay(day), day_label: day === todayYmd() ? 'today' : fmtDate(day), count: made.length, self_logged: people, people, assigned, covers: vMgr() ? 'your tasks and the projects you manage' : 'your own tasks', note: made.length ? '' : 'Nothing logged that day in what you can see. Say exactly that; do not guess about other projects.' };
    }
  },
  undo_last: {
    ok: vDoer,
    d: { description: 'Take back the tasks Pulse just created in this session ("الغي آخر حاجة"، "رجّع اللي عملته"، "امسح التاسك دي"). Shows a card first.', parameters: { type: 'OBJECT', properties: { confirmed: { type: 'BOOLEAN' } } } },
    plan: async () => {
      const u = VO.undo; if (!u || Date.now() - u.at > 2 * 3600000) return { error: 'nothing_to_undo', say: 'مفيش حاجة عملتها مؤخراً أقدر أرجّعها.' };
      return { key: 'undo#' + u.ids.join(','), card: { title: `Take back ${u.ids.length} task${u.ids.length > 1 ? 's' : ''}`, rows: u.titles.map((t, i) => [String(i + 1), t]) }, facts: { tasks: u.titles }, data: { u } };
    },
    exec: async ({ u }) => {
      for (const id of u.ids) await call('setTaskStatus', { taskId: id, status: 'canceled_forever', reason: 'Undone by voice' });
      VO.undo = null; S.dashStale = true; loadDash().then(() => render()).catch(() => {}); render();
      return { note: `${u.ids.length} removed`, removed: u.titles };
    }
  },
  delete_task: {
    ok: vDoer,
    d: { description: 'Remove a task for good from the app ("امسح تاسك متابعة الرعاة بتاعة حجاج"، "شيل التاسك دي"): the user\'s own task, or any task on a project they manage. It disappears from lists and load (kept in the sheet as history). Shows a card first.', parameters: { type: 'OBJECT', properties: {
      task: { type: 'STRING', description: 'Task title or part of it' }, person: { type: 'STRING', description: 'Whose task, if it helps find it' }, project: { type: 'STRING' }, confirmed: { type: 'BOOLEAN' } }, required: ['task'] } },
    plan: async (a) => {
      const me = S.data.me.email; const mine = (S.data.managedProjectIds || []).map(String);
      const f = vFindTask(a, (t) => String(t.assignee).toLowerCase() === me || String(t.createdBy).toLowerCase() === me || mine.includes(String(t.projectId)));
      if (f.res) return f.res;
      const t = f.t; const person = cleanName(userBy(t.assignee).name);
      return { key: 'del#' + t.id, card: { title: 'Remove task', warn: t.status === 'done' ? 'التاسك دي متعلّم عليها Done — ساعاتها هتتشال من الـ load.' : '', rows: [['Task', t.title], ['Person', person], ['Project', projectLabel(t.projectId)], t.due ? ['Due', fmtDate(t.due)] : null].filter(Boolean) },
        facts: { task: t.title, person, project: projectLabel(t.projectId), status: t.status }, data: { t } };
    },
    exec: async ({ t }) => {
      await call('setTaskStatus', { taskId: t.id, status: 'canceled_forever', reason: 'Removed by voice' });
      VO.gone = (VO.gone || []).concat(t.id);
      S.dashStale = true; loadDash().then(() => render()).catch(() => {}); render();
      return { note: 'removed', removed: t.title };
    }
  },
  overdue_tasks: {
    ok: vMgr, read: true,
    viz: (r) => ({ kind: 'list', title: 'Late or stuck · ' + r.late.length, items: r.late.slice(0, 8).map((t) => ['⏰', t.person + ' · ' + t.task, t.days_late + 'd']) }),
    d: { description: 'Open tasks on my projects that are past their due date, and who has not finished anything for a few days ("إيه اللي متأخر؟"، "مين مخلصش حاجة من يومين؟"، "إيه اللي واقف في سي بيرش؟"). Optional project filter.', parameters: { type: 'OBJECT', properties: { project: { type: 'STRING' }, quiet_days: { type: 'NUMBER', description: 'Days without a finished task (default 2)' } } } },
    run: async (a) => {
      const today = todayYmd(); const pr = a.project ? vProj(a.project) : null;
      const inPr = (t) => !pr || String(t.projectId) === String(pr.id) || String((projectBy(t.projectId) || {}).parent) === String(pr.id);
      const tasks = (S.data.managedTasks || []).filter(inPr);
      const late = tasks.filter((t) => (t.status === 'open' || t.status === 'notdone') && t.due && t.due < today)
        .map((t) => ({ task: t.title, person: cleanName(userBy(t.assignee).name), project: projectLabel(t.projectId), due: t.due, days_late: Math.round((Date.parse(today) - Date.parse(t.due)) / 864e5) }))
        .sort((x, y) => y.days_late - x.days_late);
      const qd = Number(a.quiet_days) || 2; const since = ymd(new Date(Date.now() - qd * 864e5));
      const people = [...new Set(tasks.map((t) => String(t.assignee).toLowerCase()))];
      const quiet = people.filter((e) => !tasks.some((t) => String(t.assignee).toLowerCase() === e && (t.status === 'done' || t.status === 'longer') && String(t.doneAt || t.taskDate || '').slice(0, 10) >= since) && tasks.some((t) => String(t.assignee).toLowerCase() === e && t.status === 'open'))
        .map((e) => ({ name: cleanName(userBy(e).name), open_tasks: tasks.filter((t) => String(t.assignee).toLowerCase() === e && t.status === 'open').length }));
      return { project: pr ? projectLabel(pr.id) : 'all my projects', late, nothing_done_for_days: qd, quiet_people: quiet };
    }
  },
  my_week: {
    ok: vDoer, read: true,
    d: { description: "The user's own week: load %, hours, breakdown (tasks, meetings, outside work, business development, event days), last weeks, and their tasks with ids and status." },
    viz: (r) => ({ kind: 'me', pct: r.load_pct, hours: r.hours, cap: r.capacity, open: r.tasks.filter((t) => t.status === 'open').length, waiting: r.tasks.filter((t) => /not done/.test(t.status)).length, done: r.tasks.filter((t) => /^done/.test(t.status)).length }),
    run: async () => {
      const d = S.data; const s = d.mySummary; const co = isCoordinatorOnly();
      const tasks = (d.myTasks || []).map((t) => Object.assign(vTask(t), { impact_units: impactUnits(t), sensitivity: sensOf(t).label }));
      const iuDone = r1((d.myTasks || []).filter((t) => t.status === 'done' || t.status === 'longer').reduce((a, t) => a + impactUnits(t), 0));
      const iuOpen = r1((d.myTasks || []).filter((t) => t.status === 'open' || t.status === 'notdone').reduce((a, t) => a + impactUnits(t), 0));
      if (co) return { week_start: d.week, impact_done_iu: iuDone, impact_open_iu: iuOpen, tasks, event_days: (d.myEvents || []).map((e) => ({ from: e.start, to: e.end, note: e.reason })) };
      return { week_start: d.week, load_pct: s.pct, hours: s.total, capacity: s.capacity, impact_done_iu: iuDone, impact_open_iu: iuOpen, status: vWord(s.pct),
        meetings_count: S.meet ? S.meet.count : undefined, breakdown_h: { tasks: s.tasks, meetings: s.meetings, outside_work: s.extra, business_development: s.bd, event_days: s.event, days_off: s.leaveDays },
        last_weeks_pct: d.myHistory, tasks, event_days: (d.myEvents || []).map((e) => ({ from: e.start, to: e.end, note: e.reason })) };
    }
  },
  briefing: {
    ok: () => true, read: true,
    viz: (r) => ({ kind: 'day', meetings: r.meetings_today || [], due: ((r.me && r.me.due_soon) || []).concat((r.me && r.me.urgent) || []).filter((t, i, a) => a.findIndex((x) => x.id === t.id) === i).slice(0, 5), pct: r.me ? r.me.load_pct : null, over: r.team ? (r.team.over_100 || []).map((p) => p.name + ' ' + p.pct + '%') : [], room: r.team ? (r.team.has_room || []).map((p) => p.name) : [], req: r.requests_waiting ? r.requests_waiting.leave + r.requests_waiting.extra_hours : 0, mail: (r.important_mail || []).slice(0, 3) }),
    d: { description: 'Everything that matters right now in one call — use for "إيه الأخبار", "ملخص اليوم/الأسبوع", "طمّني", "إيه اللي ورايا": today, the user\'s load and open/due tasks, today\'s meetings, and for managers the team (who is over / has room) and waiting requests.', parameters: { type: 'OBJECT', properties: { scope: { type: 'STRING', enum: ['today', 'week'] } } } },
    run: async () => {
      const d = S.data; const out = { today: todayYmd() + ' ' + new Date().toLocaleDateString('en-GB', { weekday: 'long' }), role: role() };
      if (vDoer()) {
        const s = d.mySummary; const mine = d.myTasks || [];
        const open = mine.filter((t) => t.status === 'open'); const waiting = mine.filter((t) => t.status === 'notdone');
        const soon = open.filter((t) => t.due && t.due <= ymd(new Date(Date.now() + 2 * 86400000)));
        out.me = { load_pct: s.pct, hours: s.total, capacity: s.capacity, status: vWord(s.pct), open_tasks: open.length, waiting_tasks: waiting.length, done_this_week: mine.filter((t) => t.status === 'done' || t.status === 'longer').length,
          due_soon: soon.map(vTask).slice(0, 6), urgent: open.filter((t) => prioOf(t) === 'do').map(vTask).slice(0, 6), event_days: (d.myEvents || []).map((e) => ({ from: e.start, to: e.end })) };
        out.meetings_week_h = (S.meet && S.meet.hours) || s.meetings; out.meetings_week_count = S.meet ? S.meet.count : undefined;
      }
      out.meetings_today = await vTodayMeetings();
      if (window.pulse.gmailList) { try { const m = await vImportantMail(1, 5); out.important_mail = m.map((x) => ({ from: String(x.from).replace(/<[^>]+>/, '').replace(/"/g, '').trim(), subject: x.subject })); } catch (e) { /* not allowed yet: skip */ } }
      if (vMgr()) {
        try {
          const dash = await vDash();
          const ppl = dash.people.map((p) => { const w = p.weeks[p.weeks.length - 1] || {}; return { name: cleanName(p.name), demo: /\.demo@/.test(p.email) || undefined, pct: w.pct }; });
          out.team = { over_100: ppl.filter((p) => p.pct > 100), near_full: ppl.filter((p) => p.pct >= 85 && p.pct <= 100), has_room: ppl.filter((p) => p.pct < 60).slice(0, 5), average_pct: ppl.length ? Math.round(ppl.reduce((a, p) => a + (p.pct || 0), 0) / ppl.length) : 0 };
        } catch (e) { out.team = { error: 'team numbers still loading' }; }
        out.tasks_waiting_on_your_projects = (d.managedTasks || []).filter((t) => t.status === 'notdone').length;
        out.time_requests_for_you = (d.pendingRequests || []).length;
      }
      if (vHeadish()) out.requests_waiting = { leave: d.pendingLeaves || 0, extra_hours: d.pendingExtra || 0 };
      return out;
    }
  },
  my_inbox: {
    ok: () => !!window.pulse.gmailList, read: true,
    d: { description: 'Read the user\'s Gmail (read only): the newest mail that matters. focus: "important" (default — unread mail Gmail marks important or starred, last 2 days), "unread" (all unread, last 2 days), "recent" (the newest real mail in the inbox, read or not, last 7 days — use for «آخر ميل»، «آخر ميل فيه كذا حد»; each item says how many people are on it), "mentions" (someone @-mentioned them or assigned them something in a Google Doc / Sheet / Slides, last 7 days), "search" (Gmail search in query, e.g. from:katatny or subject:SeaPerch).', parameters: { type: 'OBJECT', properties: { person: { type: 'STRING', description: 'Only mail from this teammate (their name as the user said it)' }, focus: { type: 'STRING', enum: ['important', 'unread', 'recent', 'mentions', 'search'] }, query: { type: 'STRING', description: 'Gmail search words (focus=search)' }, days: { type: 'NUMBER' } } } },
    viz: (r) => (r.error || r.ask || !Array.isArray(r.emails) ? null : { kind: 'mail', title: r.title, items: r.emails.slice(0, 8) }),
    run: async (a) => {
      const mp = vMailPerson(a.person); if (mp && mp.res) return mp.res;
      if (mp) { a.focus = 'search'; a.query = ('from:' + mp.email + ' ' + String(a.query || '').replace(/from:\S+/g, '')).trim(); a.days = a.days || 14; }
      const f = a.focus || 'important'; const days = Math.min(Math.max(Number(a.days) || (f === 'mentions' || f === 'recent' ? 7 : 2), 1), 30);
      const q = { important: `is:unread (is:important OR is:starred) newer_than:${days}d -category:promotions -category:social` + V_AUTO_Q, unread: `is:unread newer_than:${days}d -category:promotions -category:social`, recent: `in:inbox newer_than:${days}d -category:promotions -category:social -from:(noreply OR no-reply OR drive-shares-noreply OR comments-noreply)` + V_AUTO_Q, mentions: `from:(comments-noreply@docs.google.com OR drive-shares-dm-noreply@google.com OR drive-shares-noreply@google.com) newer_than:${days}d`, search: `${String(a.query || '').slice(0, 200)} newer_than:${days}d` }[f] || '';
      let list = f === 'important'
        ? await vWithGmail(() => vImportantMail(days, 15))
        : await vWithGmail(() => vGmailList({ q, max: 15 }));
      let fellBack = false; // nothing Gmail marks important: show plain unread from real people, never newsletters, and say so
      if (f === 'important' && !list.length) { fellBack = true; list = await vGmailList({ q: `is:unread newer_than:${days}d -category:promotions -category:social -category:updates -category:forums` + V_AUTO_Q, max: 10 }); }
      if (f === 'important' || f === 'unread' || f === 'recent') list = list.filter((m) => !vIsAuto(m));
      const who = (x) => String(x).replace(/<[^>]+>/, '').replace(/"/g, '').trim() || x;
      return { note: fellBack ? 'Gmail marked nothing important. These are only unread mail: do not call them important.' : undefined, title: fellBack ? 'Unread mail' : { important: 'Important mail', unread: 'Unread mail', recent: 'Latest mail', mentions: 'Mentions in Docs & Sheets', search: 'Mail · ' + (a.query || '') }[f], count: list.length,
        emails: list.map((m) => ({ from: who(m.from), from_email: (vAddrs(m.from)[0] || {}).email || '', subject: m.subject, when: m.date ? new Date(m.date).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '', gist: m.snippet.slice(0, 220), people: vAddrs([m.from, m.to, m.cc].filter(Boolean).join(',')).length || undefined, unread: m.unread, important: m.important || m.starred, thread: m.thread })) };
    }
  },
  my_time_off: {
    ok: vDoer, read: true,
    d: { description: "The user's leave and extra hours: casual days used/left this year, extra-hours balance, and their recent requests with status." },
    run: async () => {
      const d = S.data; const per = d.settings.casualPerYear || 7;
      return { casual_used: d.casualUsed, casual_left: Math.max(per - (d.casualUsed || 0), 0), extra_hours: d.extraBalance,
        recent_leave: (d.myLeaves || []).slice(0, 6).map((l) => ({ type: l.type, from: l.start, to: l.end, days: l.days, status: l.status })),
        recent_extra_hours: (d.myExtra || []).slice(0, 6).map((x) => ({ day: x.workDate, hours: x.hours, reason: x.reason, status: x.status })) };
    }
  },
  team_load: {
    ok: vMgr, read: true,
    viz: (r) => ({ kind: 'bars', title: 'Team load · ' + (r.week_start ? fmtDate(r.week_start) : ''), rows: r.people.slice(0, 14).map((p) => ({ name: p.name, pct: p.load_pct || 0, demo: !!p.demo })) }),
    d: { description: 'Load of everyone in the department (coordinators and managers): % of capacity, hours, meetings, days off. Use for "who is overloaded / مين مضغوط", "how is the team".', parameters: { type: 'OBJECT', properties: { week: { type: 'STRING', enum: ['this', 'last'], description: 'this week (default) or last week' } } } },
    run: async (a) => {
      const d = await vDash(); const i = a.week === 'last' ? d.weeks.length - 2 : d.weeks.length - 1;
      const people = d.people.map((p) => { const w = p.weeks[i] || {}; return { name: cleanName(p.name), demo: /\.demo@/.test(p.email) || undefined, title: p.title, load_pct: w.pct, hours: w.total, capacity: w.capacity, meetings_h: w.meetings, tasks_h: w.tasks, outside_h: w.extra, event_h: w.event, days_off: w.leaveDays, status: vWord(w.pct) }; })
        .sort((x, y) => (y.load_pct || 0) - (x.load_pct || 0));
      VO.lastTeam = people;
      return { week_start: d.weeks[i], people, over_100: people.filter((p) => p.load_pct > 100).map((p) => p.name), has_room: people.filter((p) => p.load_pct < 60).map((p) => p.name) };
    }
  },
  person_details: {
    ok: vMgr, read: true,
    viz: (r) => ({ kind: 'person', name: r.name, title: r.title, pct: r.this_week.load_pct, weeks: r.weeks_pct.map((w) => w.load_pct || 0), projects: r.by_project_h.slice(0, 5), open: r.tasks.filter((t) => t.status === 'open').length, waiting: r.tasks.filter((t) => /not done/.test(t.status)).length }),
    d: { description: "One person's detail: load over the last 4 weeks, this week's breakdown and hours by project, and their open / waiting / done tasks.", parameters: { type: 'OBJECT', properties: { person: { type: 'STRING', description: 'Name or email' } }, required: ['person'] } },
    run: async (a) => {
      const email = vEmail(a.person); if (!email) return { error: 'person_not_found' };
      const d = await vDash(); const p = d.people.find((x) => x.email === email);
      if (!p) return { error: 'not_in_department_view' };
      const w = p.weeks[p.weeks.length - 1];
      let tasks = [];
      const local = (S.data.managedTasks || []).filter((t) => String(t.assignee).toLowerCase() === email);
      if (local.length) tasks = local.map(vTask);
      else {
        const c = (VO.ptasks = VO.ptasks || {})[email];
        if (c && Date.now() - c.at < 120000) tasks = c.tasks;
        else { try { const r = await api('reportData', { scope: 'person', target: email, weeks: 1, noLog: true }); tasks = (r.tasks || []).filter((t) => String(t.assignee).toLowerCase() === email).map(vTask); VO.ptasks[email] = { at: Date.now(), tasks }; } catch (e) { /* numbers still useful */ } }
      }
      return { name: cleanName(p.name), title: p.title, weeks_pct: p.weeks.map((x) => ({ week: x.week, load_pct: x.pct })), this_week: { load_pct: w.pct, hours: w.total, capacity: w.capacity, tasks_h: w.tasks, meetings_h: w.meetings, outside_h: w.extra, event_h: w.event, days_off: w.leaveDays },
        by_project_h: (p.byProject || []).map((x) => ({ project: x.name, hours: x.hours })), tasks: tasks.slice(0, 30) };
    }
  },
  who_has_room: {
    ok: vMgr, read: true,
    viz: (r) => ({ kind: 'bars', title: r.hours ? 'Room for ' + r.hours + ' h · now → after' : 'Who has room', rows: r.people.slice(0, 6).map((p) => ({ name: p.name, pct: p.load_now_pct, after: r.hours ? p.load_after_pct : null, demo: !!p.demo })) }),
    d: { description: 'Who can take more work this week, lightest first, with their load now and after adding the given hours. Also gives the user\'s own load (they may have room themselves) and who already works on the project.', parameters: { type: 'OBJECT', properties: { hours: { type: 'NUMBER', description: 'Hours of the new work (0 if unknown)' }, project: { type: 'STRING' }, due: { type: 'STRING', description: 'YYYY-MM-DD' } } } },
    run: async (a) => {
      await vDash(); const h = Number(a.hours) || 0;
      const list = S.dash.people.filter((p) => (p.roles || []).some((r) => /coordinator|pm/.test(r)))
        .map((p) => { const L = vLoadOf(p.email); return { name: cleanName(p.name), demo: /\.demo@/.test(p.email) || undefined, load_now_pct: L.pct, load_after_pct: L.cap ? Math.round((L.total + h) / L.cap * 100) : null }; })
        .sort((x, y) => x.load_now_pct - y.load_now_pct);
      const pr = a.project ? vProj(a.project) : null;
      if (pr) { const on = new Set((S.data.managedTasks || []).concat(S.data.myTasks || []).filter((t) => String(t.projectId) === String(pr.id)).map((t) => cleanName(userBy(t.assignee).name))); list.forEach((x) => { x.works_on_project = on.has(x.name); }); }
      const meL = vDoer() ? vLoadOf(S.data.me.email) : null;
      const you = meL ? { load_now_pct: meL.pct, load_after_pct: meL.cap ? Math.round((meL.total + h) / meL.cap * 100) : null } : undefined;
      const wk = vYmd(a.due) && S.data.week ? (vYmd(a.due) > ymd(new Date(Date.parse(S.data.week) + 6 * 86400000)) ? 'The due date is after this week: these loads are this week only, say so.' : '') : '';
      return { hours: h, you, people: list.slice(0, 8), project: pr ? projectLabel(pr.id) : undefined, note: ['Only call the user busy if their own load is 85% or more; if they have room, say they could do it themselves.', wk].filter(Boolean).join(' ') };
    }
  },
  pending_requests: {
    ok: vHeadish, read: true,
    viz: (r) => ({ kind: 'list', title: 'Waiting for you · ' + (r.leave.length + r.extra_hours.length), items: r.leave.map((l) => ['🌴', l.name, (l.days + 'd · ' + fmtDate(l.from))]).concat(r.extra_hours.map((x) => ['⏱', x.name, x.hours + ' h · ' + fmtDate(x.day)])) }),
    d: { description: 'Leave and extra-hours requests waiting for the Head of PMO, with ids for decide_request.' },
    run: async () => {
      let R = S.data.requests; if (!R) R = await api('leaveRequests');
      return {
        leave: (R.list || []).filter((l) => l.status === 'pending').map((l) => ({ id: l.id, name: cleanName(l.name), type: l.type, from: l.start, to: l.end, days: l.days, reason: l.reason, short_notice: !!l.late, casual_used_this_year: l.casualUsed })),
        extra_hours: (R.extra || []).filter((x) => x.status === 'pending').map((x) => ({ id: x.id, name: cleanName(x.name), day: x.workDate, hours: x.hours, reason: x.reason, balance_h: x.bal }))
      };
    }
  },
  open_page: {
    ok: () => true, read: true,
    d: { description: 'Open a page of the app on screen.', parameters: { type: 'OBJECT', properties: { page: { type: 'STRING', enum: ['tasks', 'project', 'department', 'numbers', 'reports', 'leave', 'requests'] } }, required: ['page'] } },
    run: async (a) => { if (!views().some(([k]) => k === a.page)) return { error: 'page_not_available_for_this_user' }; go(a.page); return { status: 'done' }; }
  },
  marsad_numbers: {
    ok: () => true, read: true,
    d: { description: 'Live numbers from MARSAD for open competitions the user is allowed to see: registrations before & after filtration, girls %, people count, tracks/fields (e.g. agriculture), levels (GP/STEM), kits summary, and teams who requested a kit and have not received it yet. Optional project name filter.', parameters: { type: 'OBJECT', properties: { project: { type: 'STRING' } } } },
    run: async (a) => {
      const r = await api('marsadDetails', { project: a.project || '' });
      if (!r || !r.configured) return { error: 'marsad_not_configured_on_backend' };
      if (Array.isArray(r.projects) && typeof marsadAllowed === 'function') r.projects = r.projects.filter(marsadAllowed);
      return r;
    }
  },

  /* --- actions: confirmed=false → card + summary; confirmed=true (after a yes) → done --- */
  assign_tasks: {
    ok: vMgr,
    d: { description: 'Assign one or more tasks to one or more people (managers / head) — e.g. "لحجاج متابعة الرعاة بكرة، ولزياد التقرير الخميس" is ONE call with two tasks, each with its own person. Project can be left out when it is obvious (the app infers it). Checks the load first.', parameters: { type: 'OBJECT', properties: {
      person: { type: 'STRING', description: 'Default person (name or email) for tasks that have no person of their own' },
      project: { type: 'STRING', description: 'Default project id or name (a track for projects with tracks). Optional: inferred when there is only one sensible project.' },
      tasks: { type: 'ARRAY', items: { type: 'OBJECT', properties: { title: { type: 'STRING' }, person: { type: 'STRING', description: 'Who does this task, if different from the default' }, project: { type: 'STRING' }, size: { type: 'STRING', enum: ['easy', 'medium', 'hard', 'veryLarge', 'grandDay'] }, hours: { type: 'NUMBER', description: 'Custom hours instead of a size' }, due: { type: 'STRING', description: 'YYYY-MM-DD' }, priority: { type: 'STRING', enum: ['do', 'plan', 'quick'], description: 'do = عاجل ومهم, quick = عاجل مش مهم, plan = مهم مش عاجل' }, description: { type: 'STRING' } }, required: ['title'] } },
      confirmed: { type: 'BOOLEAN' } }, required: ['tasks'] } },
    plan: async (a) => {
      const z = S.data.settings.sizes; const mine = (S.data.managedProjectIds || []).map(String);
      const raw = (a.tasks || []).filter((t) => t && String(t.title || '').trim()).slice(0, 20);
      if (!raw.length) return { ask: 'Which tasks? I need at least a title for each.' };
      { const sw = vSwappedTitle(raw.map((x) => x.title)); if (sw) return sw; }
      vKeepSaidHours(raw, null); // hours only where he said them
      const list = [];
      // «سجّل لي / سجّلي / ضيفلي / أنا المسؤول عنها»: tasks with no person are the user's own
      const self = !a.person && vSaidForMe() ? String(S.data.me.email || '') : '';
      if (!a.person && !self && raw.every((t) => !t.person)) { const named = vOthersNamed(VO.lines.filter((l) => l.who === 'me' && !l.echo && (l.at || 0) >= vBatchSince()).slice(-3).map((l) => l.text).join(' ')); if (named.length === 1) a.person = cleanName(named[0].name); else if (named.length > 1) { VO.whichAsk = { emails: named.map((u) => String(u.email).toLowerCase()), at: Date.now() }; return { ask: 'The user only said the first name, and more than one person has it. Ask which one, saying their full names; never pick one yourself. Nothing saved, no card yet.', options: named.map((u) => cleanName(u.name)) }; } }
      for (const t of raw) {
        const many = vPeopleFor(t.person || a.person); if (many.length > 1) return { ask: 'More than one person has this name. Ask which one, saying their full names; never pick one yourself.', who: t.person || a.person, options: many.map((u) => cleanName(u.name)) };
        const email = vEmail(t.person || a.person || self); if (!email) return t.person || a.person ? { error: 'person_not_found', who: t.person || a.person } : { ask: 'Who should do it? Ask for the name.', task: t.title };
        const twins = !(t.person || a.person) ? null : vUnsaidTwins(email); if (twins) { VO.whichAsk = { emails: twins.map((u) => String(u.email).toLowerCase()), at: Date.now() }; return { ask: 'The user only said the first name, and more than one person has it. Ask which one, saying their full names; never pick one yourself. Nothing saved, no card yet.', options: twins.map((u) => cleanName(u.name)) }; }
        let pr = vProj(t.project || a.project);
        if (!pr) { const g = vGuessProject(email, mine); if (g.one) pr = g.one; else return { say_exactly: vProjAsk(raw.length, g.options), task: t.title, person: cleanName(userBy(email).name), note: 'Project first (13 Dec): ask nothing else now. Due date and priority come after his answer, from the app.' }; }
        if (!vIsLeaf(pr)) return { ask: 'This project has tracks — ask which one.', tracks: S.data.projects.filter((c) => String(c.parent) === String(pr.id)).map((c) => c.name) };
        if (!mine.includes(String(pr.id))) return { error: 'not_your_project', project: projectLabel(pr.id) };
        const custom = Number(t.hours) > 0; if (!custom && !z[t.size]) t.size = 'medium'; // nothing said = Medium (12 Dec): never ask how long
        const hours = custom ? Math.round(Number(t.hours) * 4) / 4 : (z[t.size] || 0);
        list.push({ email, person: cleanName(userBy(email).name), projectId: pr.id, projName: projectLabel(pr.id), title: String(t.title).trim().slice(0, 200), hours, size: hours ? (!custom && z[t.size] ? t.size : sizeFor(hours)) : '', due: vYmd(t.due), priority: PRIO[t.priority] && t.priority !== 'later' ? t.priority : '', desc: String(t.description || '').slice(0, 2000) });
      }
      // usual hours fill in by themselves (the card shows them and they can change); the box is suggested, never blank
      const fn = (vSay(userBy(list[0].email).name) || '').split(' ')[0] || firstName(userBy(list[0].email).name);
      const nd = list.filter((t) => !t.due); const nh = list.filter((t) => !t.hours); let np = list.filter((t) => !t.priority);
      if (np.length && vPrioAskedLately()) { np.forEach((t) => { t.priority = vSuggestPrio(t.title, t.due); t.prioSuggested = true; }); np = []; }
      if (nd.length || nh.length || np.length) {
        const sug = np.length ? vSuggestPrio(np[0].title, np[0].due) : '';
        if (sug) VO.prioAsked = Date.now();
        const mineOnly = list.every((t) => t.email === String(S.data.me.email || '').toLowerCase());
        return { say_exactly: vAskOnce([nd.length && (mineOnly ? 'ميعاد التسليم إمتى' : `${fn} يسلّمها إمتى`), nh.length && vHoursAsk(nh.map((t) => t.title), list.length)], sug), now_local: vNowLocal(), note: V_ONCE_NOTE(list.length > 1, sug), hours_given_for: list.filter((t) => t.hours).map((t) => t.title) };
      }
      const noDue = []; const noHrs = []; const noPrio = [];
      if (noDue.length || noHrs.length) {
        const sugg = list.map((t) => { const h = vHistory(t.title); return h ? { task: t.title, usual_hours: h.hours, usual_priority: h.priority, usual_priority_ar: PRIO[h.priority].ar, seen: h.n } : null; }).filter(Boolean);
        return { ask: sugg.length ? 'Missing details. Propose the usual values in ONE short Egyptian question (e.g. «عادةً بتاخد ٣ ساعات ومهم مش عاجل، أمشيها كده؟ وميعادها إمتى؟»). If they agree, call again with them.' : 'Ask ONLY for what is missing, in one short Egyptian Arabic question',
          missing: { due_date: noDue.map((t) => t.title), hours_or_size: noHrs.map((t) => t.title) }, suggested_box: list.map((t) => ({ task: t.title, box: PRIO[t.priority].ar })), how_to_ask: 'ONE question: the missing due date/hours AND the suggested box with the 3 choices.', usual: sugg, priority_choices: 'عاجل ومهم (do) · عاجل مش مهم (quick) · مهم مش عاجل (plan)', size_choices: 'بسيطة ١ س · متوسطة ٣ س · صعبة ٦ س · كبيرة جداً ١٠ س · يوم إيفنت ١٦ س أو عدد ساعات', now_local: vNowLocal() };
      }
      await vDash();
      const people = [...new Set(list.map((t) => t.email))];
      const loads = people.map((e) => { const L = vLoadOf(e); const add = list.filter((t) => t.email === e).reduce((s, t) => s + t.hours, 0); return { email: e, name: cleanName(userBy(e).name), first: firstName(userBy(e).name), now: L.pct, after: L.cap ? Math.round((L.total + add) / L.cap * 100) : 999, add }; });
      const worst = loads.reduce((m, x) => (x.after > m.after ? x : m), loads[0]);
      const alt = worst.after >= 85 ? vRoom(worst.add, worst.email) : [];
      const warn = loads.filter((x) => x.after >= 85).map((x) => x.after > 100 ? `${x.first} هيبقى فوق طاقته (${x.after}%)` : `${x.first} هيقرب من آخر طاقته (${x.after}%)`).join('، ');
      const voiceSnap = (VO.recBuf && VO.recBuf.length > 8) ? VO.recBuf.slice() : null;
      const who = people.length === 1 ? loads[0].name : `${people.length} people`;
      return {
        key: list.map((t) => [t.email, t.projectId, t.title, t.hours, t.due, t.priority].join(':')).join('|'),
        card: { title: `Assign ${list.length} task${list.length > 1 ? 's' : ''} · ${who}`, warn, over: worst.after > 100, alt, edit: list, editKind: 'assign',
          rows: [people.length === 1 ? null : ['People', loads.map((x) => x.name).join('، ')], new Set(list.map((t) => t.projName)).size === 1 ? ['Project', list[0].projName] : null, voiceSnap ? ['Voice note', '🎙️ Attached from your voice'] : null, ['Load', loads.map((x) => (people.length > 1 ? x.first + ' ' : '') + `${x.now}% → ${x.after}%`).join(' · ')]].filter(Boolean) },
        say_box: list.some((t) => t.prioSuggested) ? V_PRIO_SAY : undefined,
        facts: { tasks: list.map((t) => ({ task: t.title, person: t.person, project: t.projName, hours: t.hours, due: t.due, box: PRIO[t.priority].ar, box_is_suggestion: !!t.prioSuggested })), load: loads.map((x) => ({ name: x.name, now_pct: x.now, after_pct: x.after })), warning: warn || null, people_with_room: alt.map((x) => ({ name: x.name, now_pct: x.now, after_pct: x.after })) },
        data: { list, voiceSnap }
      };
    },
    exec: async ({ list, voiceSnap }) => {
      let atts = [];
      const emails = [...new Set(list.map((t) => t.email))];
      if (voiceSnap && voiceSnap.length && window.pulse && window.pulse.driveUpload) {
        try {
          const up = await Promise.race([new Promise((res) => setTimeout(() => res(null), 5000)), window.pulse.driveUpload({ name: 'Pulse-VoiceNote-' + todayYmd() + '-' + Date.now().toString(36) + '.wav', mime: 'audio/wav', base64: vWavB64(voiceSnap), access: 'view', shareWith: emails })]); // never hold the save more than 5 s for the voice note
          if (up && up.url) atts.push({ type: 'voice', name: 'Voice note', url: up.url, access: 'view' });
        } catch (e) { /* Drive not consented yet: assign task without blocking */ }
      }
      VO.recBuf = []; VO.recLen = 0;
      const made = await call('createTasks', { list: list.map((t) => ({ projectId: t.projectId, title: t.title, size: t.size || sizeFor(t.hours), hours: t.hours, assignee: t.email, due: t.due, desc: t.desc, attachments: atts, priority: t.priority })) });
      vRemember(made, list.map((t) => t.title), list);
      S.dashStale = true; loadDash().then(() => render()).catch(() => {}); render();
      // the load after saving is what the card already worked out (the team numbers refresh quietly behind)
      const after = emails.map((e) => { const L = vLoadOf(e); const add = vWeekSplit(list.filter((t) => t.email === e)).this_week; const pct = L.cap ? Math.round((L.total + add) / L.cap * 100) : L.pct; return { name: cleanName(userBy(e).name), load_now_pct: pct, over: pct > 100 || undefined }; });
      return { reminder_offer: vReminderOffer(list), note: `${list.length} task${list.length > 1 ? 's' : ''} saved` + (atts.length ? ' (🎙️ voice note)' : ''), saved: list.map((t) => ({ task: t.title, person: t.person, due: t.due })), load_after_save: after, week_note: vWeekNote(list), say: 'Confirm it is saved in a few words: say week_note in your own short words (which week the tasks count on and how many hours they added), then each person\'s load this week; warn if anyone is over 100%. Offer one next step (e.g. a reminder before the due date).' };
    }
  },
  add_my_task: {
    ok: vDoer,
    d: { description: 'Add 1 or multiple tasks (e.g. 1–6 tasks) for the user themselves (for today, yesterday, or another date; already done with actual hours, or still open). Listen carefully: do NOT re-ask for anything the user already stated! Never ask the start day: no date said = today and still open. date only when the user names a day (امبارح / يوم كذا). Each task can have its own priority (do/quick/plan) and due date.', parameters: { type: 'OBJECT', properties: {
      tasks: { type: 'ARRAY', items: { type: 'OBJECT', properties: { title: { type: 'STRING' }, project: { type: 'STRING' }, date: { type: 'STRING', description: 'YYYY-MM-DD' }, due: { type: 'STRING', description: 'YYYY-MM-DD' }, already_done: { type: 'BOOLEAN' }, actual_hours: { type: 'NUMBER' }, size: { type: 'STRING', enum: ['easy', 'medium', 'hard', 'veryLarge', 'grandDay'] }, hours: { type: 'NUMBER' }, priority: { type: 'STRING', enum: ['do', 'quick', 'plan'] }, note: { type: 'STRING' } }, required: ['title'] } },
      title: { type: 'STRING' }, project: { type: 'STRING' }, date: { type: 'STRING', description: 'Default YYYY-MM-DD for all tasks if not per-task' }, due: { type: 'STRING', description: 'Default YYYY-MM-DD due date' }, already_done: { type: 'BOOLEAN' }, actual_hours: { type: 'NUMBER' }, size: { type: 'STRING', enum: ['easy', 'medium', 'hard', 'veryLarge', 'grandDay'] }, hours: { type: 'NUMBER' }, priority: { type: 'STRING', enum: ['do', 'quick', 'plan'], description: 'do = عاجل ومهم, quick = عاجل · غير مهم, plan = مهم · غير عاجل' }, note: { type: 'STRING' }, confirmed: { type: 'BOOLEAN' } } } },
    plan: async (a) => {
      const rawList = Array.isArray(a.tasks) && a.tasks.length ? a.tasks : (a.title ? [{ title: a.title, project: a.project, date: a.date, due: a.due, already_done: a.already_done, actual_hours: a.actual_hours, size: a.size, hours: a.hours, priority: a.priority, note: a.note }] : []);
      if (!rawList.length) return { ask: 'إيه التاسكات اللي عايز تسجلها؟' };
      { const sw = vSwappedTitle(rawList.map((x) => x.title)); if (sw) return sw; }
      const missingProj = rawList.some((x) => !(x.project || a.project));
      if (missingProj) {
        const recent = {}; (S.data.myTasks || []).forEach((t) => { recent[t.projectId] = (recent[t.projectId] || 0) + 1; });
        const ids = Object.keys(recent); const only = ids.length === 1 ? (S.data.projects || []).find((x) => String(x.id) === ids[0]) : null;
        if (only && vIsLeaf(only)) rawList.forEach((x) => { if (!x.project) x.project = only.id; });
        else return { say_exactly: vProjAsk(rawList.length, ids.map((id) => projectLabel(id))), projects: S.data.projects.filter(vIsLeaf).map((p) => projectLabel(p.id)), note: 'Project first (13 Dec): ask nothing else now. Due date and priority come after his answer, from the app.' };
      }
      // the same clear questions, one at a time, in this order: start → (finished?) → due → hours → priority
      rawList.forEach((x) => { if (x.already_done === undefined && a.already_done === undefined && Number(x.actual_hours || a.actual_hours) > 0) x.already_done = true; });
      const one = rawList.length === 1 ? '' : ' (ask it once for all the tasks; if their answers differ, ask per task)';
      // a task with its hours and a due date today or later, and no word that it is finished, starts today: no start question
      const t0s = todayYmd();
      { const t0 = t0s; rawList.forEach((x) => { if (x.date || a.date) return; const due = vYmd(x.due || a.due); const done = x.already_done ?? a.already_done; if (done === true) return; if ((due && due >= t0) || (Number(x.hours || a.hours) > 0 && done === false)) { x.date = t0; if (done === undefined) x.already_done = false; } }); }
      // no start day said = it starts today and is still open (12 Dec, his words): never ask «هتبدأ النهارده ولا دي قديمة؟»
      rawList.forEach((x) => { if (x.date || a.date) return; x.date = t0s; if (x.already_done === undefined && a.already_done === undefined && !(Number(x.actual_hours || a.actual_hours) > 0)) x.already_done = false; });
      const today0 = todayYmd();
      if (rawList.some((x) => x.already_done === undefined && a.already_done === undefined && (vYmd(x.date || a.date) || today0) < today0)) return { say_exactly: V_ASK.done };
      rawList.forEach((x) => { if (x.already_done === undefined && a.already_done === undefined) x.already_done = false; });
      vKeepSaidHours(rawList, a); // hours only where he said them (12 Dec: the 4th task got hours he never gave)
      // no hours and no level said = Medium (12 Dec, his words): Pulse never asks how long a task takes; the real time goes in when it is closed
      rawList.forEach((x) => { if (!(Number(x.hours || a.hours) > 0) && !(x.size || a.size) && !(Number(x.actual_hours || a.actual_hours) > 0)) x.size = 'medium'; });
      const isDone = (x) => !!(x.already_done ?? a.already_done);
      const needDue = rawList.filter((x) => !isDone(x) && !(x.due || a.due));
      const doneNoH = rawList.filter((x) => isDone(x) && !(Number(x.actual_hours || a.actual_hours) > 0) && !(Number(x.hours || a.hours) > 0) && !(x.size || a.size));
      const noH = rawList.filter((x) => !isDone(x) && !(Number(x.hours || a.hours) > 0) && !(x.size || a.size));
      let noP = rawList.filter((x) => !isDone(x) && !PRIO[x.priority || a.priority] && !PRIO_OLD[x.priority || a.priority]);
      if (noP.length && vPrioAskedLately()) { noP.forEach((x) => { x.priority = vSuggestPrio(x.title, x.due || a.due); x.prioSuggested = true; }); noP = []; }
      if (needDue.length || doneNoH.length || noH.length || noP.length) {
        const sug = noP.length ? vSuggestPrio(noP[0].title, noP[0].due || a.due) : '';
        if (sug) VO.prioAsked = Date.now();
        return { say_exactly: vAskOnce([needDue.length && 'ميعاد التسليم إمتى'], sug), now_local: vNowLocal(), note: V_ONCE_NOTE(rawList.length > 1, sug), hours_given_for: rawList.filter((x) => Number(x.hours || a.hours) > 0).map((x) => x.title) };
      }
      rawList.forEach((x) => { if (!PRIO[x.priority || a.priority] && !PRIO_OLD[x.priority || a.priority]) x.priority = 'plan'; });
      const noHrs = rawList.filter((x) => !(Number(x.hours || a.hours) > 0) && !(x.size || a.size) && !(Number(x.actual_hours || a.actual_hours) > 0)).map((x) => x.title);
      const noPrio = rawList.filter((x) => !PRIO[x.priority || a.priority] && !PRIO_OLD[x.priority || a.priority]).map((x) => x.title);
      const noDue = rawList.filter((x) => !(x.already_done ?? a.already_done) && !(x.due || a.due)).map((x) => x.title);
      if (noHrs.length || noDue.length) {
        const usual = rawList.map((x) => { const h = vHistory(x.title); return h ? { task: x.title, usual_hours: h.hours, usual_priority: h.priority, usual_priority_ar: PRIO[h.priority].ar } : null; }).filter(Boolean);
        return { ask: 'Ask ONLY for what is missing in ONE short Egyptian question, and in the same question say the suggested box with the 3 choices («وأقترح تكون مهم مش عاجل — ولا عاجل ومهم، ولا عاجل مش مهم؟»).', missing: { hours_or_size: noHrs, due_date: noDue }, suggested_box: rawList.map((x) => ({ task: x.title, box: PRIO[x.priority] ? PRIO[x.priority].ar : '' })), usual, priority_choices: 'عاجل ومهم (do) · عاجل مش مهم (quick) · مهم مش عاجل (plan)', now_local: vNowLocal() };
      }
      const z = S.data.settings.sizes; const list = [];
      for (const x of rawList) {
        const pr = vProj(x.project || a.project); if (!pr) return { error: 'project_not_found', missing: x.project || a.project };
        if (!vIsLeaf(pr)) return { ask: `أي تراك في ${pr.name}؟`, tracks: S.data.projects.filter((c) => String(c.parent) === String(pr.id)).map((c) => c.name) };
        const title = String(x.title || '').trim().slice(0, 200); if (!title) continue;
        const hrsIn = Number(x.hours || a.hours); const szIn = x.size || a.size; const ah0 = Number(x.actual_hours || a.actual_hours);
        const hours = hrsIn > 0 ? vQ4(hrsIn) : z[szIn] ? z[szIn] : ah0 > 0 ? vQ4(ah0) : (z.medium || 3); // nothing said = Medium
        const taskDate = vYmd(x.date || a.date) || todayYmd();
        const due = vYmd(x.due || a.due) || taskDate;
        const doneFlag = x.already_done !== undefined ? !!x.already_done : !!a.already_done;
        const ahIn = Number(x.actual_hours || a.actual_hours);
        const actH = doneFlag ? (ahIn > 0 ? Math.round(ahIn * 4) / 4 : hours) : 0;
        const pIn = x.priority || a.priority;
        const priority = PRIO[pIn] && pIn !== 'later' ? pIn : PRIO_OLD[pIn] || 'plan';
        list.push({ projectId: pr.id, projName: projectLabel(pr.id), title, hours, size: hrsIn <= 0 && z[szIn] ? szIn : sizeFor(hours), taskDate, due, alreadyDone: doneFlag, actualHours: actH, priority, prioSuggested: !!x.prioSuggested, desc: String(x.note || a.note || '').slice(0, 2000) });
      }
      if (!list.length) return { ask: 'إيه اسم التاسكات اللي عايز تسجلها؟' };
      const rows = list.map((t, i) => [list.length > 1 ? `Task ${i + 1}` : 'Task', `${t.title} · ${t.projName} · ${PRIO[t.priority].ar} · ${t.alreadyDone ? '' : vLevel(t) + ' · '}${r1(t.alreadyDone ? t.actualHours : t.hours)} h${t.alreadyDone ? ' ✓ Done' : ''} · Due ${fmtDate(t.due)}`]);
      return { key: list.map((t) => [t.projectId, t.title, t.taskDate, t.due, t.alreadyDone, t.priority].join('#')).join('|'),
        card: { title: `${list.length === 1 ? 'Add to my tasks' : `Add ${list.length} tasks`}`, rows, edit: list, editKind: 'mine' },
        say_box: list.some((t) => t.prioSuggested && !t.alreadyDone) ? V_PRIO_SAY : undefined,
        facts: { count: list.length, tasks: list.map((t) => ({ title: t.title, project: t.projName, date: vDay(t.taskDate), due: vDay(t.due), done: t.alreadyDone, hours: t.alreadyDone ? t.actualHours : t.hours, priority: PRIO[t.priority].ar, box_is_suggestion: !!t.prioSuggested })) },
        data: { list } };
    },
    exec: async ({ list }) => {
      const made = await call('createTasks', { list: list.map((t) => ({ projectId: t.projectId, title: t.title, size: t.size, hours: t.hours, taskDate: t.taskDate, alreadyDone: t.alreadyDone, actualHours: t.actualHours || '', assignee: S.data.me.email, due: t.due, desc: t.desc, attachments: [], priority: t.priority })) });
      vRemember(made, list.map((t) => t.title), list);
      render();
      let mine = null; if (vMgr() && S.dash) { const L = vLoadOf(S.data.me.email); const add = vWeekSplit(list).this_week; mine = L.cap ? Math.round((L.total + add) / L.cap * 100) : L.pct; S.dashStale = true; loadDash().catch(() => {}); }
      return { reminder_offer: vReminderOffer(list.filter((t) => !t.alreadyDone)), note: `${list.length} task${list.length > 1 ? 's' : ''} added`, saved: list.map((t) => ({ task: t.title, project: t.projName, done: t.alreadyDone })), my_load_now_pct: role() === 'coordinator' ? undefined : mine, week_note: vWeekNote(list), say: 'Confirm in a few words what was saved: say week_note in your own short words (which week it counts on and how many hours it added), and the load this week if given. Offer one next step.' };
    }
  },
  update_my_task: {
    ok: vDoer,
    d: { description: "Mark one of the user's own tasks done (with actual hours it took), canceled (with a reason), or open again.", parameters: { type: 'OBJECT', properties: { task: { type: 'STRING', description: 'Task id (from my_week) or its title' }, status: { type: 'STRING', enum: ['done', 'canceled', 'not_done', 'reopen'] }, actual_hours: { type: 'NUMBER', description: 'How many hours it actually took when status is done' }, reason: { type: 'STRING', description: 'Why it is canceled' }, confirmed: { type: 'BOOLEAN' } }, required: ['task', 'status'] } },
    plan: async (a) => {
      const q = String(a.task || '').trim().toLowerCase(); const mine = S.data.myTasks || [];
      const t = mine.find((x) => String(x.id).toLowerCase() === q) || mine.find((x) => String(x.title).toLowerCase() === q) || mine.find((x) => String(x.title).toLowerCase().includes(q));
      if (!t) return { error: 'task_not_found', open_tasks: mine.filter((x) => x.status === 'open' || x.status === 'notdone').map((x) => x.title).slice(0, 12) };
      const st = { done: 'done', canceled: 'notdone', not_done: 'notdone', reopen: 'open' }[a.status]; if (!st) return { error: 'bad_status' };
      if (st === 'notdone' && !String(a.reason || '').trim()) return { ask: 'Why was it canceled?' };
      const ah = st === 'done' && Number(a.actual_hours) > 0 ? Math.round(Number(a.actual_hours) * 4) / 4 : Number(t.hours);
      const label = { done: 'Done', notdone: 'Canceled', open: 'Open again' }[st];
      return { key: [t.id, st, ah, a.reason || ''].join('#'), card: { title: label + ' · ' + t.title, rows: [['Project', projectLabel(t.projectId)], ['Time', r1(ah) + ' h'], a.reason ? ['Reason', a.reason] : null].filter(Boolean) },
        facts: { task: t.title, new_status: label, actual_hours: ah }, data: { t, st, ah, reason: String(a.reason || '').trim() } };
    },
    exec: async ({ t, st, ah, reason }) => { await call('setTaskStatus', { taskId: t.id, status: st, actualHours: ah, reason }); render(); return { note: t.title }; }
  },
  request_leave: {
    ok: vDoer,
    d: { description: 'Ask for time off (annual, casual, or overtime leave = taking back approved extra hours). Emails the Head of PMO from the user\'s Gmail.', parameters: { type: 'OBJECT', properties: { type: { type: 'STRING', enum: ['annual', 'casual', 'overtime'] }, start: { type: 'STRING', description: 'YYYY-MM-DD' }, end: { type: 'STRING', description: 'YYYY-MM-DD (same as start for one day)' }, reason: { type: 'STRING', description: 'Reason; for overtime leave: what the extra hours were for' }, worked_on: { type: 'STRING', description: 'Overtime only: YYYY-MM-DD of the day the extra hours were worked' }, confirmed: { type: 'BOOLEAN' } }, required: ['type', 'start'] } },
    plan: async (a) => {
      const type = { annual: 'annual', casual: 'casual', overtime: 'ot', ot: 'ot' }[a.type]; if (!type) return { error: 'bad_type' };
      const start = vYmd(a.start); const end = vYmd(a.end) || start; if (!start || end < start) return { ask: 'Which dates exactly?' };
      const days = workDays(start, end); if (!days) return { error: 'no_working_days_in_these_dates' };
      if (type === 'ot' && (!vYmd(a.worked_on) || !String(a.reason || '').trim())) return { ask: 'For overtime leave: which day were the extra hours, and what were they for?' };
      const late = (type === 'annual' || type === 'ot') && leadDays(start) < (S.data.settings.leaveNoticeDays || 3);
      const per = S.data.settings.casualPerYear || 7; const left = Math.max(per - (S.data.casualUsed || 0), 0);
      const warn = late ? 'أقل من ٣ أيام قبل الإجازة، فهتتحسب عارضة.' : (type === 'casual' && days > left ? `فاضلك ${left} يوم عارضة بس.` : '');
      return { key: [type, start, end, a.reason || '', a.worked_on || ''].join('#'),
        card: { title: (LEAVE_TYPES[type] || {}).en + ' · ' + days + ' day' + (days > 1 ? 's' : ''), warn, rows: [['From', fmtDate(start)], ['To', fmtDate(end)], a.reason ? [type === 'ot' ? 'Extra hours were for' : 'Reason', a.reason] : null, type === 'ot' ? ['Extra hours on', fmtDate(a.worked_on)] : null, ['Goes to', headNames().join(', ') || 'Head of PMO']].filter(Boolean) },
        facts: { type, from: start, to: end, working_days: days, counted_as_casual: late, casual_left: left }, data: { type, start, end, reason: String(a.reason || '').trim(), otDate: vYmd(a.worked_on) } };
    },
    exec: async (p) => {
      const res = await call('submitLeave', { type: p.type, start: p.start, end: p.end, reason: p.reason, otDate: p.otDate, otApprover: '', projectId: '' });
      if (res.heads && res.heads.length) leaveRequestEmail(res.leave, res).catch(() => toast('Request saved, but the email did not send'));
      render(); return { note: res.late ? 'counted as casual' : 'sent to the Head of PMO' };
    }
  },
  log_extra_hours: {
    ok: vDoer,
    d: { description: 'Log extra hours the user worked beyond a normal day, for the Head of PMO to approve. Emails the head from the user\'s Gmail.', parameters: { type: 'OBJECT', properties: { work_date: { type: 'STRING', description: 'YYYY-MM-DD, today or earlier' }, hours: { type: 'NUMBER' }, reason: { type: 'STRING' }, project: { type: 'STRING' }, confirmed: { type: 'BOOLEAN' } }, required: ['work_date', 'hours', 'reason'] } },
    plan: async (a) => {
      const day = vYmd(a.work_date); const h = Math.round(Number(a.hours) * 4) / 4;
      if (!day || day > todayYmd()) return { ask: 'Which day were the extra hours (today or before)?' };
      if (!(h > 0 && h <= 24)) return { ask: 'How many hours?' };
      if (!String(a.reason || '').trim()) return { ask: 'What were the extra hours for?' };
      const pr = a.project ? vProj(a.project) : null;
      return { key: [day, h, a.reason, pr ? pr.id : ''].join('#'),
        card: { title: `Extra hours · ${r1(h)} h`, rows: [['Day', fmtDate(day)], ['For', a.reason], pr ? ['Project', projectLabel(pr.id)] : null, ['Goes to', headNames().join(', ') || 'Head of PMO']].filter(Boolean) },
        facts: { day, hours: h, reason: a.reason }, data: { day, h, reason: String(a.reason).trim(), projectId: pr ? pr.id : '' } };
    },
    exec: async (p) => {
      const res = await call('submitExtraHours', { workDate: p.day, hours: p.h, reason: p.reason, projectId: p.projectId });
      if (res.heads && res.heads.length) extraRequestEmail(res.rec, res).catch(() => toast('Saved, but the email did not send'));
      render(); return { note: 'sent for approval' };
    }
  },
  decide_request: {
    ok: vHeadish,
    d: { description: 'Approve or decline a pending leave or extra-hours request (Head of PMO). The person is notified and emailed.', parameters: { type: 'OBJECT', properties: { kind: { type: 'STRING', enum: ['leave', 'extra_hours'] }, id: { type: 'STRING', description: 'Request id from pending_requests' }, decision: { type: 'STRING', enum: ['approve', 'decline'] }, note: { type: 'STRING', description: 'Optional note to the person' }, confirmed: { type: 'BOOLEAN' } }, required: ['kind', 'id', 'decision'] } },
    plan: async (a) => {
      let R = S.data.requests; if (!R) R = await api('leaveRequests');
      const ok = a.decision === 'approve'; const extra = a.kind === 'extra_hours';
      const it = (extra ? R.extra : R.list || []).find((x) => String(x.id) === String(a.id) && x.status === 'pending');
      if (!it) return { error: 'request_not_found_or_already_decided' };
      const who = cleanName(it.name);
      return { key: [a.kind, a.id, a.decision, a.note || ''].join('#'),
        card: { title: (ok ? 'Approve · ' : 'Decline · ') + who, rows: extra ? [['Extra hours', r1(it.hours) + ' h on ' + fmtDate(it.workDate)], ['For', it.reason]] : [['Leave', (LEAVE_TYPES[it.type] || {}).en + ' · ' + it.days + ' day' + (it.days > 1 ? 's' : '')], ['Dates', fmtDate(it.start) + (it.end !== it.start ? ' → ' + fmtDate(it.end) : '')]].concat(a.note ? [['Note', a.note]] : []) },
        facts: { person: who, decision: a.decision }, data: { extra, id: it.id, dec: ok ? 'approve' : 'reject', note: String(a.note || '') } };
    },
    exec: async (p) => { await (p.extra ? decideExtra(p.id, p.dec, p.note) : decide(p.id, p.dec, p.note)); return { note: p.dec === 'approve' ? 'approved + emailed' : 'declined + emailed' }; }
  },
  read_email: {
    ok: () => !!window.pulse.gmailThread, read: true,
    d: { description: 'Read one email in full (the newest message of a thread) so you can tell the user exactly what it says. thread = the thread id from my_inbox; or about = sender / subject words.', parameters: { type: 'OBJECT', properties: { thread: { type: 'STRING' }, person: { type: 'STRING', description: 'A teammate\'s name exactly as the user said it («محمد عصام»، «زياد»): their newest mail to the user' }, about: { type: 'STRING', description: 'Subject or other words (not the person\'s name)' } } } },
    viz: (r) => (r.error || r.ask || !r.thread ? null : { kind: 'mail', title: 'Email · ' + (r.subject || ''), items: [{ from: r.from, subject: r.subject, when: r.when, gist: String(r.text || '').slice(0, 260), thread: r.thread }] }),
    run: async (a) => {
      let thread = String(a.thread || '').trim();
      if (!thread) {
        let w = String(a.about || '').trim(); const who = vMailPerson(a.person || (!a.person && w ? w : ''));
        if (who && who.res) return who.res;
        if (!w && !who) return { ask: 'Which email?' };
        if (who && !a.person) w = '';
        const qs = who ? [('from:' + who.email + ' ' + w).trim(), 'from:' + who.email] : [w];
        let hit = [];
        for (const q of qs) { hit = await vWithGmail(() => window.pulse.gmailList({ q: q + ' newer_than:30d', max: 2 })); if (hit.length) break; }
        if (!hit.length) return { error: 'no_email_found', person: who ? who.name : undefined, about: w || undefined, note: 'Say you did not find a mail' + (who ? ' from ' + who.name : '') + ' in the last 30 days. Nothing else.' };
        thread = hit[0].thread;
      }
      const th = await vWithGmail(() => window.pulse.gmailThread({ thread, full: true }));
      const m = (th.messages || []).slice(-1)[0]; if (!m) return { error: 'empty_thread' };
      return { thread, from: String(m.from).replace(/<[^>]+>/, '').replace(/"/g, '').trim(), to: m.to, cc: m.cc, subject: m.subject, when: m.date ? new Date(m.date).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '', messages_in_thread: (th.messages || []).length, people_on_thread: vThreadPeople(th.messages || []), text: m.body || m.snippet };
    }
  },
  read_chat: {
    ok: () => !!window.pulse.chatList, read: true,
    d: { description: 'Read Google Chat (read only). space: a group name the user says (default: PMO TEAM), or "all" = every group and direct message with new activity (use for "حد بعتلي على الشات؟", "فيه جديد على الشات؟"). focus=mentions keeps only messages that @-mention the user (or @all). Returns messages newest first with sender, time, text and a thread id for reply_chat.', parameters: { type: 'OBJECT', properties: { space: { type: 'STRING' }, focus: { type: 'STRING', enum: ['recent', 'mentions'] }, hours: { type: 'NUMBER', description: 'How far back (default 24)' } } } },
    viz: (r) => (r.error || r.ask ? null : { kind: 'chat', title: r.title, items: r.messages.slice(0, 10) }),
    run: async (a) => {
      const hours = Math.min(Math.max(Number(a.hours) || 24, 1), 24 * 14);
      const want = String(a.space || '').trim();
      let spaces = [];
      if (/^(all|كل|الكل)/i.test(want)) {
        const all = await vWithChat(() => vChatSpaces());
        const since = Date.now() - hours * 3600000;
        spaces = all.filter((x) => !x.last || Date.parse(x.last) >= since).sort((x, y) => Date.parse(y.last || 0) - Date.parse(x.last || 0)).slice(0, 8);
      } else {
        const sp = await vChatSpace(want); if (sp.error || sp.ask) return sp; spaces = [sp];
      }
      const out = [];
      for (const sp of spaces) {
        try {
          const r = await vWithChat(() => window.pulse.chatList({ space: sp.name, hours, max: spaces.length > 1 ? 12 : 40 }));
          const dmWith = !sp.title ? ((r.messages.find((m) => !m.mine && !m.bot) || {}).from || 'Direct message') : '';
          r.messages.forEach((m) => out.push(Object.assign(m, { space: sp.title || ('DM · ' + dmWith), spaceId: sp.name })));
        } catch (e) { if (/needs_chat|not_allowed/.test(e.message || '')) throw e; }
      }
      let msgs = out.filter((m) => !m.bot || m.mentionsMe);
      if (a.focus === 'mentions') msgs = msgs.filter((m) => m.mentionsMe || m.mentionsAll);
      msgs.sort((x, y) => Date.parse(y.time) - Date.parse(x.time));
      VO.chat = msgs;
      const title = (a.focus === 'mentions' ? 'Mentions · ' : 'Chat · ') + (spaces.length === 1 ? (spaces[0].title || 'Direct message') : 'all groups');
      return { title, count: msgs.length, hours,
        messages: msgs.slice(0, 30).map((m) => ({ space: m.space, from: m.mine ? 'You' : cleanName(m.from), when: new Date(m.time).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }), text: m.text, mentions_you: m.mentionsMe || undefined, thread: m.thread, space_id: m.spaceId })) };
    }
  },
  check_in_out: {
    ok: () => !!window.pulse.chatSend,
    d: { description: 'Send daily Check in or Check out message to PMO TEAM on Google Chat AND clock in/out on GIE HRM (employee.gie.xyz automatically on Desktop, opens employee.gie.xyz on Android/Web).', parameters: { type: 'OBJECT', properties: { kind: { type: 'STRING', enum: ['in', 'out'] }, message: { type: 'STRING', description: 'Optional custom message' }, forgot_finish: { type: 'STRING', description: 'Check in only, after asking about a forgotten Check out on an earlier day: "ontime" = finished on time, or the finish time "HH:MM" (24h, Cairo) when there were Extra hours' }, overtime: { type: 'BOOLEAN', description: 'Check out only, after asking: true = really worked past 8 hours, count them as Extra hours; false = forgot the timer, just check out' }, confirmed: { type: 'BOOLEAN' } }, required: ['kind'] } },
    plan: async (a) => {
      const out = a.kind === 'out'; const st = ciState();
      const open = !!(st.inAt && !st.outAt);
      if (out && !open) return { error: 'not_checked_in', say: 'قول: «إنت لسه ما عملتش Check in. أعملك Check in؟»' };
      if (!out && open) return { error: 'already_checked_in', say: 'قول: «إنت عامل Check in بالفعل. تحب أعملك Check out؟»' };
      const extra = out ? !!st.extra : ciExtraNow();
      const word = ciWord(out, extra);
      if (extra && !out && ciNoTasks() && ciHasProjects()) return { error: 'extra_hours_need_tasks', say: 'قول: «بعد الساعة ٦ الـ Check in بيتحسب Extra hours، ولازم تضيف تاسكاتك الأول علشان الوقت يتحسب على المشروع. تحب أسجّل التاسك؟»' };
      let forgot = null;
      if (!out) {
        const f = await ciForgotten();
        if (f && !f.local) {
          const ff = String(a.forgot_finish || '').trim();
          if (!(ff === 'ontime' && !f.extra) && !/^\d{1,2}:\d{2}$/.test(ff)) return { error: 'forgot_check_out', say: 'اسأل بالظبط: «إنت نسيت تعمل Check out ' + ciDayWord(f.workDate) + ' (كنت عامل ' + (f.extra ? 'Check in extra hours' : 'Check in') + ' الساعة ' + ciClock(f.inAt) + '). ' + (f.extra ? 'خلصت الساعة كام؟' : 'خلصت في معادك ولا كان فيه Extra hours؟') + '» ولو Extra hours اسأله خلص الساعة كام. وبعدين نادي الأداة تاني بـ forgot_finish (ontime أو الساعة HH:MM).' };
          forgot = { f, finish: ff };
        }
      }
      let overtime;
      if (out) {
        const info = await ciOvertimeInfo(st);
        if (info.ask) {
          if (typeof a.overtime !== 'boolean') return { error: 'ask_overtime', say: 'اسأل بالظبط: «التايمر بتاعك النهارده ' + ciHrs(info.total) + '. هل اشتغلت فعلًا أكتر من ' + info.limit + ' ساعات وعايز نحسب الوقت الزيادة Extra hours؟ ولا نسيت التايمر شغّال وعايز تعمل Check out بس؟» واستنى الرد، وبعدين نادي الأداة تاني بـ overtime.' };
          overtime = a.overtime;
        }
      }
      const text = ciDropEmpty(String(a.message || '').trim() || (out && st.in ? ciToOut(st.in) : ciMessage(word)));
      const free = text.trim().endsWith(CI_FREE) && ciNoTasks();
      const hasHrm = !!(window.pulse && window.pulse.hrm);
      return { key: [word, text.length].join('#'),
        card: { title: (out ? '🌙 ' : '☀️ ') + word + ' · PMO TEAM', rows: [['Group', 'PMO TEAM (Google Chat)'], ['HRM', hasHrm ? 'Auto Clock ' + (out ? 'Out' : 'In') + ' on employee.gie.xyz' : 'Opens employee.gie.xyz to Clock ' + (out ? 'Out' : 'In')], ['Message', text.length > 350 ? text.slice(0, 350) + '…' : text]] },
        facts: { action: word, group: 'PMO TEAM', hrm_auto: hasHrm, no_tasks: free || undefined, extra_hours: overtime === undefined ? undefined : (overtime ? 'count them, request goes for approval' : 'not counted') }, say: free ? 'قول: «مفيش تاسكات متسجلة ليك النهارده، فالرسالة هتتبعت Ready and available. أبعتها كده؟»' : undefined,
        data: { out, text, st, hasHrm, extra, overtime, forgot } };
    },
    exec: async ({ out, text, st, hasHrm, extra, overtime, forgot }) => {
      let fx = null;
      if (forgot) {
        fx = await call('closeForgotten', { finish: forgot.finish });
        try { const k = ciKeyOf(forgot.f.workDate); const x = JSON.parse(localStorage.getItem(k) || '{}'); if (x.inAt && !x.outAt) { x.outAt = 'none'; localStorage.setItem(k, JSON.stringify(x)); } } catch (e) { /* ignore */ }
      }
      const space = (S.data.settings && S.data.settings.chatSpace) || CHAT_SPACE;
      await vWithChat(() => window.pulse.chatSend({ space, text }));
      const now = new Date().toISOString();
      let saved = null;
      if (out) saved = await ciSaveOut(st, text, now, overtime); else await ciSaveIn(text, now, extra);
      let hrm = hasHrm ? 'not_saved' : 'open_browser';
      if (hasHrm) {
        try { const hr = await window.pulse.hrm.clock(out ? 'out' : 'in'); if (hr && hr.ok) hrm = hr.already ? 'already' : 'clocked'; } catch (e) { hrm = 'failed'; }
      } else {
        try { window.open('https://employee.gie.xyz/app/dashboard', '_blank', 'noopener'); } catch (e) {}
      }
      render();
      if (hasHrm && hrm !== 'clocked' && hrm !== 'already' && typeof ciHrmFailed === 'function') ciHrmFailed(out);
      if (out && overtime === true && saved && saved.ok && typeof ciCounted === 'function') ciCounted(saved.extraHours);
      if (fx && fx.extraHours > 0 && typeof ciCounted === 'function') ciCounted(fx.extraHours);
      const xh = (fx ? ' + forgotten Check out closed' + (fx.extraHours > 0 ? ', ' + fx.extraHours + ' h Extra hours sent for approval' : '') : '') + (out && overtime === true ? (saved && saved.ok ? ' + Extra hours counted (' + (saved.extraHours || 0) + ' h), sent for approval; say «اتحسبوا، وتقدر تشوفهم في Extra hours»' : ' + Extra hours NOT saved') : '');
      return { note: (out ? 'Checked out' : 'Checked in') + (extra ? ' (extra hours check in)' : '') + (hrm === 'clocked' ? ' + HRM clocked' : hasHrm && hrm !== 'already' ? ' + HRM Clock ' + (out ? 'out' : 'in') + ' did NOT go through; say «الـ Clock ' + (out ? 'out' : 'in') + ' على HRM ماتعملش، اعمله بنفسك»' : '') + xh, hrm };
    }
  },
  reply_chat: {
    ok: () => !!window.pulse.chatList,
    d: { description: 'Post in Google Chat from the user\'s own account. To answer a message from read_chat pass its thread (and space_id) so the reply lands inside that conversation; without a thread it is a new message in the space (default PMO TEAM). Write text the way the user would write it to colleagues (short; Arabic or English like the chat). Not for the daily check-in (that is the Check in button).', parameters: { type: 'OBJECT', properties: { space: { type: 'STRING', description: 'space_id from read_chat or the group name' }, thread: { type: 'STRING', description: 'thread from read_chat to reply inside it' }, text: { type: 'STRING' }, confirmed: { type: 'BOOLEAN' } }, required: ['text'] } },
    plan: async (a) => {
      const text = String(a.text || '').trim().slice(0, 4000); if (!text) return { ask: 'What should I write?' };
      const thread = String(a.thread || '').trim();
      let sp = null; const sid = String(a.space || '').trim();
      if (/^spaces\//.test(sid)) sp = { name: sid, title: ((VO.chat || []).find((m) => m.spaceId === sid) || {}).space || '' };
      else if (thread) sp = { name: thread.split('/threads/')[0], title: ((VO.chat || []).find((m) => m.thread === thread) || {}).space || '' };
      else { sp = await vChatSpace(sid); if (sp.error || sp.ask) return sp; }
      const orig = thread ? (VO.chat || []).filter((m) => m.thread === thread).sort((x, y) => Date.parse(x.time) - Date.parse(y.time))[0] : null;
      return { key: [sp.name, thread, text.length].join('#'),
        card: { title: (thread ? 'Reply in Google Chat · ' : 'Google Chat · ') + (sp.title || 'conversation'), rows: [['Where', (sp.title || 'Google Chat') + (thread ? ' · inside the thread' : ' · new message')]].concat(orig ? [['Replying to', cleanName(orig.from) + ': ' + String(orig.text).slice(0, 140)]] : []).concat([['From', 'You (' + S.data.me.email + ')'], ['Message', text.length > 420 ? text.slice(0, 420) + '…' : text]]) },
        facts: { where: sp.title || 'Google Chat', in_thread: !!thread, replying_to: orig ? cleanName(orig.from) : undefined, from: 'the user\'s own account' },
        data: { space: sp.name, thread: thread || undefined, text } };
    },
    exec: async (p) => { await vWithChat(() => window.pulse.chatSend(p)); return { note: 'posted' }; }
  },
  my_meetings: {
    ok: () => !!window.pulse.calendarDetails, read: true,
    d: { description: 'The user\'s meetings from their Google Calendar with full details: title, what it is about (description), start and end time, who is invited, organizer, place or online link, and whether they accepted. Use for "اجتماعاتي امتى"، "عندي اجتماع النهارده؟"، "الاجتماع الجاي إيه"، "اجتماع بكرة عن إيه". day: today (default), tomorrow, a date YYYY-MM-DD, or "next" = the next meeting from now. days: how many days from that day (default 1, max 7). Say each meeting as: the time in words, the title, and in one short line what it is about and with whom. To remind before a meeting use set_reminder with at.', parameters: { type: 'OBJECT', properties: { day: { type: 'STRING' }, days: { type: 'NUMBER' } } } },
    viz: (r) => (r.meetings && r.meetings.length ? { kind: 'list', title: 'Meetings', items: r.meetings.map((m) => ['📅', m.title, m.date + ' ' + m.time]) } : null),
    run: async (a) => {
      const want = String(a.day || 'today').trim().toLowerCase();
      let from = new Date(); from.setHours(0, 0, 0, 0); let next = false;
      if (want === 'tomorrow' || want === 'بكرة') from.setDate(from.getDate() + 1);
      else if (want === 'next') { next = true; from = new Date(); }
      else if (/^\d{4}-\d{2}-\d{2}$/.test(want)) from = new Date(want + 'T00:00:00');
      const days = Math.max(1, Math.min(7, Number(a.days) || (next ? 7 : 1)));
      const to = new Date(from); to.setDate(to.getDate() + days); if (!next) to.setHours(0, 0, 0, 0);
      const list = await window.pulse.calendarDetails(from.toISOString(), to.toISOString());
      const hm = (x) => new Date(x).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      let meetings = list.filter((m) => !m.all_day).map((m) => ({ date: new Date(m.start).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }), time: hm(m.start) + '–' + hm(m.end), starts_in_min: Math.round((Date.parse(m.start) - Date.now()) / 60000),
        title: m.private ? 'Private meeting' : m.title, about: m.private ? '' : m.about, organizer: m.organizer, people: m.people, people_count: m.people_count, where: m.where, online: m.online, my_answer: m.my_answer, recurring: m.recurring }));
      if (next) meetings = meetings.filter((m) => m.starts_in_min > -15).slice(0, 1);
      return { now_local: vNowLocal(), meetings, count: meetings.length, all_day: list.filter((m) => m.all_day).map((m) => m.title) };
    }
  },
  meeting_notes: {
    ok: () => true, read: true,
    d: { description: 'Recorded meeting summaries, decisions, status updates, action items, and external guest commitments from Pulse Meeting Mode. Use for "ملخص آخر اجتماع إيه؟", "اتفقنا على إيه في الاجتماع؟", "قرارات اجتماع كذا", "مين عليه تاسكات من الاجتماع؟", or "محضر الاجتماع". query: optional topic/title/project filter; limit: max meetings to return (default 5, max 15).', parameters: { type: 'OBJECT', properties: { query: { type: 'STRING' }, limit: { type: 'NUMBER' } } } },
    viz: (r) => (r.meetings && r.meetings.length ? { kind: 'list', title: 'Meeting Notes', items: r.meetings.map((m) => ['🎙️', m.title, m.date + ' · ' + m.decisions.length + ' decisions · ' + m.action_items.length + ' tasks']) } : null),
    run: async (a) => {
      const jp = (v) => { try { const x = typeof v === 'string' ? JSON.parse(v || '[]') : v; return Array.isArray(x) ? x : []; } catch (_) { return []; } };
      const q = String((a && a.query) || '').trim().toLowerCase();
      const lim = Math.max(1, Math.min(15, Number(a && a.limit) || 5));
      let rows = (S.data && Array.isArray(S.data.meetingsLog) ? S.data.meetingsLog : []).slice();
      if (q) rows = rows.filter((m) => (String(m.title || '') + ' ' + String(m.summary || '') + ' ' + String(m.decisions || '') + ' ' + String(m.projectId || '')).toLowerCase().includes(q));
      const meetings = rows.slice(0, lim).map((m) => ({
        title: m.title || 'Team meeting',
        date: m.recordedAt ? new Date(m.recordedAt).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '',
        recorded_by: cleanName(m.recordedBy || ''),
        summary: m.summary || '',
        decisions: jp(m.decisions),
        status_updates: jp(m.statusUpdates),
        action_items: jp(m.actionItems).map((t) => ({ title: t.title, assignee: cleanName(t.assignee || ''), size: t.size, priority: t.priority })),
        guest_commitments: jp(m.guestCommitments)
      }));
      return { count: meetings.length, meetings };
    }
  },
  set_reminder: {
    ok: () => true, read: true,
    d: { description: 'Personal reminders ("فكّرني…"). action add (default): text + EITHER in_minutes (for "بعد دقيقة / كمان ربع ساعة / بعد ساعتين" — ALWAYS use in_minutes for anything relative) OR at (local Cairo time "YYYY-MM-DDTHH:MM" for a clock time like "الساعة ١١"). Never guess the clock for relative times. The result has now_local = the real current time. action list: what is coming. action cancel: text words or "all". Pulse pops up and speaks it at that time; on the phone it is also a notification.', parameters: { type: 'OBJECT', properties: { action: { type: 'STRING', enum: ['add', 'list', 'cancel'] }, text: { type: 'STRING' }, in_minutes: { type: 'NUMBER', description: 'Minutes from now' }, at: { type: 'STRING' } } } },
    viz: (r) => (r.reminders ? { kind: 'list', title: 'Reminders', items: r.reminders.map((x) => ['⏰', x.text, x.when]) } : null),
    run: async (a) => {
      const act = a.action || 'add';
      if (act === 'list') return { reminders: nRemList().map((x) => ({ when: nWhen(x.at), text: x.text })) };
      if (act === 'cancel') { const n = nRemCancel(String(a.text || 'all')); return { cancelled: n }; }
      const now_local = vNowLocal(); const text = String(a.text || '').trim().slice(0, 200);
      if (!text) return { ask: 'What should I remind you about?', now_local };
      let at = NaN;
      const mins = Number(a.in_minutes);
      if (isFinite(mins) && mins > 0) at = Date.now() + Math.round(mins * 60000);
      else if (a.at) {
        at = Date.parse(String(a.at));
        // a clock time that already passed today (e.g. the model used an old clock) → the same time later today / tomorrow, never an endless "too late" loop
        if (!isNaN(at) && at < Date.now() - 60000) { const d = new Date(at); const fix = new Date(); fix.setHours(d.getHours(), d.getMinutes(), 0, 0); if (fix.getTime() < Date.now()) fix.setTime(fix.getTime() + 12 * 3600000); if (fix.getTime() < Date.now()) fix.setTime(fix.getTime() + 12 * 3600000); at = fix.getTime(); }
      }
      if (!at || isNaN(at)) return { ask: 'When?', now_local };
      const r = nRemAdd(text, at); return { status: 'done', reminder: { text: r.text, when: nWhen(r.at) }, now_local };
    }
  },
  create_meeting: {
    ok: () => !!window.pulse.calendarCreate,
    d: { description: 'Create a Google Calendar meeting (online with auto Google Meet link, OR in-room like DSQR Room), send in-app notification + push to PMO teammates, and send a Gmail email with the meeting link/details. Always asks for confirmation first.', parameters: { type: 'OBJECT', properties: { title: { type: 'STRING' }, date: { type: 'STRING', description: 'YYYY-MM-DD (default today)' }, time: { type: 'STRING', description: 'HH:MM 24h local time' }, duration_minutes: { type: 'NUMBER', description: 'Default 60' }, mode: { type: 'STRING', enum: ['online', 'room'], description: 'online = Google Meet link; room = physical room e.g. DSQR Room' }, location: { type: 'STRING', description: 'Room name when mode is room, e.g. DSQR Room' }, attendees: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Names or emails of people to invite' }, description: { type: 'STRING' }, confirmed: { type: 'BOOLEAN' } }, required: ['attendees', 'time'] } },
    viz: (r) => (r && r.status === 'created' ? { kind: 'meet', title: r.title, when: r.when, mode: r.mode, location: r.location, meet_link: r.meet_link, calendar_link: r.calendar_link } : null),
    plan: async (a) => {
      if (!a.mode) return { ask: 'عايز الميتينج أونلاين (Google Meet) ولا في روم (زي DSQR)؟' };
      const tm = String(a.time || '').trim();
      if (!/^\d{1,2}:\d{2}$/.test(tm)) return { ask: 'الميتينج الساعة كام؟', now_local: vNowLocal() };
      const dt = vYmd(a.date) || todayYmd();
      const [hh, mm] = tm.split(':').map(Number);
      const startD = new Date(dt + 'T00:00:00'); startD.setHours(hh, mm, 0, 0);
      if (isNaN(startD.getTime())) return { ask: 'تاريخ أو وقت الميتينج مش واضح، الساعة كام ويوم إيه؟', now_local: vNowLocal() };
      const dur = Math.min(Math.max(Number(a.duration_minutes) || 60, 15), 480);
      const endD = new Date(startD.getTime() + dur * 60000);
      const isoLocal = (d) => {
        const off = -d.getTimezoneOffset(); const sgn = off >= 0 ? '+' : '-';
        const ah = String(Math.floor(Math.abs(off) / 60)).padStart(2, '0'); const am = String(Math.abs(off) % 60).padStart(2, '0');
        const p = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00${sgn}${ah}:${am}`;
      };
      const rawAtt = Array.isArray(a.attendees) ? a.attendees : [];
      const resolved = []; const missing = [];
      for (const item of rawAtt) {
        const s = String(item || '').trim(); if (!s) continue;
        if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) { resolved.push({ name: s.split('@')[0], email: s.toLowerCase() }); continue; }
        const em = vEmail(s);
        if (em) { resolved.push({ name: cleanName(userBy(em).name || s), email: em }); continue; }
        let found = null;
        if (window.pulse.contacts) { try { const cs = await window.pulse.contacts(s); if (cs && cs.length) found = cs[0]; } catch (e) {} }
        if (found && found.email) resolved.push({ name: found.name || s, email: found.email.toLowerCase() });
        else missing.push(s);
      }
      if (missing.length) return { ask: 'ملقتش إيميل: ' + missing.join('، ') + '. تقصد مين أو إيه إيميلهم؟' };
      const meEm = String((S.data && S.data.me && S.data.me.email) || '').toLowerCase();
      const emails = [...new Set(resolved.map((x) => x.email).filter((e) => e && e !== meEm))];
      if (!emails.length) return { ask: 'مين هيحضر معاك الميتينج؟' };
      const title = String(a.title || 'Team meeting').trim();
      const mode = a.mode === 'online' ? 'online' : 'room';
      const location = mode === 'online' ? 'Google Meet' : String(a.location || 'DSQR Room').trim();
      const whenText = `${fmtDate(dt)} · ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}–${String(endD.getHours()).padStart(2, '0')}:${String(endD.getMinutes()).padStart(2, '0')}`;
      return {
        key: [title, dt, tm, mode, location, emails.join(',')].join('#'),
        card: {
          title: '📅 ' + title,
          rows: [
            ['When', whenText],
            ['Where', mode === 'online' ? '🌐 Online · Google Meet (هيتعمل لينك تلقائي)' : '🏢 ' + location],
            ['With', resolved.filter((x) => emails.includes(x.email)).map((x) => x.name + ' <' + x.email + '>').join(', ')],
            ['Action', 'Google Calendar + إشعار جوا الأبلكيشن + إيميل Gmail']
          ]
        },
        facts: { title, when: whenText, mode, location, attendees: emails },
        data: { title, startIso: isoLocal(startD), endIso: isoLocal(endD), whenText, mode, location, emails, description: String(a.description || '').trim() }
      };
    },
    exec: async (p) => {
      const goCal = () => window.pulse.calendarCreate({ title: p.title, startIso: p.startIso, endIso: p.endIso, location: p.location, online: p.mode === 'online', attendees: p.emails, description: p.description, meEmail: S.data && S.data.me && S.data.me.email });
      let ev;
      try { ev = await goCal(); }
      catch (e) {
        if (/needs_calendar_write/.test(e.message || '')) { await window.pulse.auth.signIn(); ev = await goCal(); }
        else throw e;
      }
      const paras = [
        `You are invited to <b>${esc(p.title)}</b>.`,
        `<b>When:</b> ${esc(p.whenText)} (Cairo time)`,
        p.mode !== 'online' && p.location ? `<b>Location:</b> ${esc(p.location)}` : '',
        ev.meetLink ? `<b>Join online (Google Meet):</b> <a href="${esc(ev.meetLink)}">${esc(ev.meetLink)}</a>` : '',
        ev.htmlLink ? `<a href="${esc(ev.htmlLink)}">Open in Google Calendar</a>` : ''
      ].filter(Boolean);
      let emailed = 0;
      try {
        await sendMail({ to: p.emails.join(','), subject: 'Meeting: ' + p.title + ' · ' + p.whenText, html: await vMailHtml(paras) });
        emailed = p.emails.length;
      } catch (e) { /* calendar invite already sent */ }
      let notified = 0;
      try {
        const nr = await call('meetingNotify', { title: p.title, when: p.whenText, mode: p.mode, location: p.location, meetLink: ev.meetLink, htmlLink: ev.htmlLink, attendees: p.emails });
        notified = (nr && nr.notified) || 0;
      } catch (e) { /* optional */ }
      if (typeof syncCalendar === 'function') syncCalendar(false, true).catch(() => {});
      return { status: 'created', title: ev.title || p.title, when: p.whenText, mode: p.mode, location: p.location, meet_link: ev.meetLink || '', calendar_link: ev.htmlLink || '', emailed, notified };
    }
  },
  reply_email: {
    ok: () => !!window.pulse.gmailThread,
    d: { description: 'Reply to an email in the user\'s Gmail, INSIDE the same thread, to the people actually on it (reply all by default). ALWAYS use this — never send_email — when they say "رد على الإيميل ده"، "رد عليه"، "ابعتله رد", or ask to answer / welcome someone who emailed them. thread = the thread id from my_inbox results; if you do not have it, put the sender name or subject words in about. Write body in the language of the original mail, with a short greeting line.', parameters: { type: 'OBJECT', properties: { thread: { type: 'STRING' }, about: { type: 'STRING', description: 'Sender name / subject words to find the mail when there is no thread id' }, mode: { type: 'STRING', enum: ['all', 'sender'], description: 'all (default) = reply all; sender = only the person who wrote it' }, body: { type: 'STRING' }, confirmed: { type: 'BOOLEAN' } }, required: ['body'] } },
    plan: async (a) => {
      let thread = String(a.thread || '').trim();
      if (!thread) {
        const words = String(a.about || '').trim(); if (!words) return { ask: 'Which email should I reply to?' };
        const hit = await vWithGmail(() => window.pulse.gmailList({ q: words + ' newer_than:30d', max: 3 }));
        if (!hit.length) return { error: 'no_email_found: ' + words }; thread = hit[0].thread;
      }
      const th = await vWithGmail(() => window.pulse.gmailThread({ thread }));
      const me = String(th.me || S.data.me.email).toLowerCase(); const msgs = th.messages || []; if (!msgs.length) return { error: 'empty_thread' };
      const last = msgs[msgs.length - 1]; const mine = vAddrs(last.from).some((x) => x.email === me);
      const seen = new Set([me]); const pick = (list) => list.filter((x) => { if (!x.email || seen.has(x.email)) return false; seen.add(x.email); return true; });
      const to = pick(mine ? vAddrs(last.to) : vAddrs(last.replyTo || last.from));
      const cc = (a.mode === 'sender') ? [] : pick(mine ? vAddrs(last.cc) : vAddrs(last.to).concat(vAddrs(last.cc)));
      if (!to.length) return { error: 'no_one_to_reply_to' };
      const body = String(a.body || '').trim().slice(0, 8000); if (!body) return { ask: 'What should the reply say?' };
      const subj = String(msgs[0].subject || last.subject || '').trim(); const subject = /^re:/i.test(subj) ? subj : 'Re: ' + subj;
      const show = (l) => l.map((x) => (x.name ? x.name + ' <' + x.email + '>' : x.email)).join(', ');
      return { key: [thread, to.length, cc.length, body.length].join('#'),
        card: { title: (cc.length ? 'Reply all · ' : 'Reply · ') + subject, rows: [['To', show(to)]].concat(cc.length ? [['Cc', show(cc)]] : []).concat([['In thread', (vAddrs(msgs[0].from)[0] || {}).name + ' · ' + subj], ['Message', body.length > 420 ? body.slice(0, 420) + '…' : body]]) },
        facts: { reply_to: to.map((x) => x.name || x.email), cc: cc.map((x) => x.name || x.email), say: 'It goes to ' + to.map((x) => x.name || x.email.split('@')[0]).join(', ') + (cc.length ? ' and ' + cc.length + ' more in Cc' : '') + ' — say these names, not the name in the subject', subject, same_thread: true },
        data: { thread, to: to.map((x) => x.email), cc: cc.map((x) => x.email), subject, body, inReplyTo: last.messageId, references: last.references } };
    },
    exec: async (p) => {
      const paras = p.body.split(/\n\s*\n/).map((x) => esc(x.trim()).replace(/\n/g, '<br>')).filter(Boolean);
      await sendMail({ to: p.to.join(','), cc: p.cc.join(','), subject: p.subject, html: await vMailHtml(paras), threadId: p.thread, inReplyTo: p.inReplyTo, references: p.references });
      vForgetMail(); return { note: 'replied in the same thread' };
    }
  },
  send_email: {
    ok: () => true,
    d: { description: 'Send a NEW email from the user\'s own Gmail (default: to the user themselves). Use for "ابعتلي إيميل عن…". Never use it to answer a mail they received — that is reply_email. Write the body from tool data — never invent numbers.', parameters: { type: 'OBJECT', properties: { to: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Names or emails; "me" for the user' }, subject: { type: 'STRING' }, body: { type: 'STRING', description: 'Plain text; blank lines between paragraphs; no greeting line needed if it is to the user' }, confirmed: { type: 'BOOLEAN' } }, required: ['subject', 'body'] } },
    plan: async (a) => {
      const subject = String(a.subject || '').trim().slice(0, 200); const body = String(a.body || '').trim().slice(0, 8000);
      // reports never go as plain text: they are the PDF report
      if (vMgr() && /report|workload|utili[sz]ation|capacity|تقرير|الحمل|حمل شغل|لود/i.test(subject + ' ' + body.slice(0, 600))) return { error: 'use_send_report', hint: 'Workload reports are always sent as the PDF: call send_report (kind "management") with the same people and recipients. Never write a report in an email body.' };
      const R = await vTo(a.to); if (R.error || R.ask) return R; const to = R.list;
      if (!subject || !body) return { ask: 'What should the email say?' };
      const self = to.length === 1 && to[0] === S.data.me.email;
      return { key: [to.join(','), subject, body.length].join('#'),
        card: { title: 'Email · ' + subject, rows: [['To', self ? 'You (' + to[0] + ')' : to.map((e) => nameForEmail(e) + ' <' + e + '>').join(', ')], ['Message', body.length > 420 ? body.slice(0, 420) + '…' : body]] },
        facts: { to: to.map(nameForEmail), subject }, data: { to, subject, body, self } };
    },
    exec: async (p) => {
      const paras = p.body.split(/\n\s*\n/).map((x) => esc(x.trim()).replace(/\n/g, '<br>')).filter(Boolean);
      await sendMail({ to: p.to.join(','), subject: p.subject, html: p.self ? letterHtml(paras) : await vMailHtml(paras, esc(dear(p.to))) });
      vForgetMail(); return { note: 'sent' };
    }
  },
  send_report: {
    ok: vMgr,
    d: { description: 'Email a PDF report. TWO kinds — pick by what they say: kind "weekly_summary" = the Wednesday team summary ("تقرير الأربع"، "ملخص التيم/الأسبوع"، "الملخص الأسبوعي") — everyone, grouped by project, done/open tasks, Head of PMO or super admin only. kind "management" = the workload report for management from the Reports page ("تقرير للإدارة"، "تقرير أداء"، "تقرير لفلان"، "تقرير لكل واحد") — for chosen people or a group, over 2 or 4 weeks, one PDF.', parameters: { type: 'OBJECT', properties: {
      kind: { type: 'STRING', enum: ['weekly_summary', 'management'] },
      group: { type: 'STRING', enum: ['team', 'managers', 'coordinators', 'people'], description: 'management only: whole team, managers, coordinators, or the listed people' },
      people: { type: 'ARRAY', items: { type: 'STRING' }, description: 'management + group=people: names or emails' },
      weeks: { type: 'NUMBER', description: 'management only: 2 (default) or 4' },
      to: { type: 'ARRAY', items: { type: 'STRING' }, description: 'management only: who receives it (default: the user)' },
      note: { type: 'STRING', description: 'management only: optional note printed at the bottom' },
      confirmed: { type: 'BOOLEAN' } }, required: ['kind'] } },
    plan: async (a) => {
      if (a.kind === 'weekly_summary') {
        if (!vHeadish()) return { error: 'only_head_of_pmo', hint: 'Offer the management report instead.' };
        return { key: 'summary', card: { title: 'Weekly team summary (Wednesday report)', rows: [['To', 'Head of PMO'], ['Week of', fmtDate(S.data.week)], ['Inside', 'Everyone: load, projects & tasks, % done, summary']] },
          facts: { report: 'weekly team summary', to: 'head of PMO' }, data: { kind: 'summary', test: false } };
      }
      const group = a.group || ((a.people || []).length ? 'people' : 'team');
      const targets = group === 'people' ? (a.people || []).map(vEmail).filter(Boolean) : [];
      if (group === 'people' && !targets.length) return { ask: 'Which people should the report cover?' };
      const R = await vTo(a.to); if (R.error || R.ask) return R; const to = R.list;
      const weeks = Number(a.weeks) === 4 ? 4 : 2;
      const who = group === 'people' ? targets.map((e) => cleanName(userBy(e).name)).join(', ') : { team: 'Whole team', managers: 'Project managers', coordinators: 'Coordinators' }[group];
      return { key: ['mgmt', group, targets.join(','), weeks, to.join(','), a.note || ''].join('#'),
        card: { title: 'Management report · PDF', rows: [['Covers', who], ['Period', 'Last ' + weeks + ' weeks'], ['To', to.map((e) => (e === S.data.me.email ? 'You' : nameForEmail(e))).join(', ')], a.note ? ['Note', a.note] : null].filter(Boolean) },
        facts: { report: 'management workload report', covers: who, weeks, to: to.map(nameForEmail) }, data: { kind: 'mgmt', scope: group === 'people' ? 'person' : group, targets, weeks, to, note: String(a.note || '') } };
    },
    exec: async (p) => {
      if (p.kind === 'summary') { await call('sendWeeklySummary', { test: p.test }); return { note: 'sent' }; }
      const keep = S.report;
      S.report = Object.assign({}, keep, { scope: p.scope, targets: p.targets, target: p.targets[0], weeks: p.weeks, to: p.to.join(', '), note: p.note, preview: null });
      try { await makeReport('email', true); } finally { S.report = keep; }
      return { note: 'sent' };
    }
  }
};
function vDecls() {
  return Object.keys(VTOOLS).filter((k) => VTOOLS[k].ok()).map((k) => Object.assign({ name: k }, VTOOLS[k].d));
}

// Things that write to the sheet are saved only when the person presses Confirm on the card (they can fix fields there first).
const VBUTTON_ONLY = /* cards that run exactly as shown (with edits) on a spoken yes */ ['undo_last', 'delete_task', 'edit_task', 'assign_tasks', 'add_my_task', 'update_my_task', 'request_leave', 'log_extra_hours', 'decide_request'];
async function vRun(name, args) {
  const T = VTOOLS[name];
  if (!T || !T.ok()) return { error: 'not_available_for_this_user' };
  if (T.read) return T.run(args || {});
  args = args || {};
  const p = VO.pending;
  // a yes to an open card runs that card as it is on screen (with voice / tap edits) — before re-reading the arguments,
  // so a field fixed with update_card is never asked for again
  // only the user can say yes: a card that appeared after their last words has not been answered yet
  if (VBUTTON_ONLY.includes(name) && args.confirmed === true && p && p.name === name && p.card.state === 'pending' && !(VO.lastUserAt > p.at)) {
    return { status: 'not_saved', saved: false, app_note: 'NOTHING WAS SAVED OR CHANGED. The user has not answered the card on screen yet. Ask «أنفّذ؟» in one short sentence and wait for their answer. Never call with confirmed=true before they say yes.' };
  }
  if (VBUTTON_ONLY.includes(name) && args.confirmed === true && p && p.name === name && p.card.state === 'pending') {
    // the user said yes to what is on screen (including anything they changed by voice or by tap): do exactly that card
    if (p.card.edit && p.card.edit.some((t) => !t.due && !(p.card.editKind === 'mine' && t.alreadyDone))) return { ask: 'The due date is still empty on the card. Ask for it (then use update_card), nothing saved yet.' };
    vWorkingLine(); return vExec(p);
  }
  // Confirm was just pressed on screen (or a yes already ran this card): it is saving or saved. Never build a second card for it.
  const L = VO.lastExec;
  const again = L && L.name === name && !(p && p.card.state === 'pending') && (vSameCard(args, L.card) || (args.confirmed === true && vOnlyYesSince(L.at)));
  if (VBUTTON_ONLY.includes(name) && again && (L.card.state === 'working' || (args.confirmed === true && Date.now() - L.at < 90000))) {
    return { status: L.card.state === 'working' ? 'saving_now' : L.card.state, saved: L.card.state === 'done', note: L.card.state === 'working' ? 'The user already pressed Confirm and the card is being saved right now. Do NOT call this tool again and do NOT make a new card. Wait for the saved result message.' : 'That card was already ' + (L.card.state === 'done' ? 'saved' : L.card.state) + ' a moment ago. Do NOT call this tool again and do NOT make a new card; say the result in one short sentence.' };
  }
  if (name === 'add_my_task' || name === 'assign_tasks') { vDropInventedPrio(args); vFixDueDow(args); vFixTitles(args); const js = vJustSaved(name, args); if (js) return js; }
  if (name === 'add_my_task') { vFixDone(args); vDropGuessedActual(args); }
  const plan = await T.plan(args);
  if (plan.redo) return { status: 'not_saved', saved: false, app_note: plan.redo }; // the app fixes it with the voice, nothing to ask him
  if (plan.error || plan.ask || plan.say_exactly || !plan.card) return VBUTTON_ONLY.includes(name) ? vNotSaved(plan, args.confirmed === true) : plan; // a question is never a card (no empty cards)
  if (args.confirmed === true && p && p.name === name && p.card.state === 'pending' && Date.now() - p.at < 10 * 60000 && (p.key === plan.key || name === 'add_my_task' || name === 'assign_tasks' || name === 'check_in_out' || name === 'update_my_task')) {
    vWorkingLine(); return vExec(p); // the user confirmed what is on screen: do exactly that card
  }
  const wasYes = args.confirmed === true;
  if (p && p.card.state === 'pending') p.card.state = 'replaced';
  const card = Object.assign({ who: 'card', id: 'vc' + (++VO.seq), state: 'pending' }, plan.card);
  VO.lines.push(card); VO.cur = {};
  VO.pending = { name, key: plan.key, plan, card, at: Date.now() };
  vRender();
  if (wasYes) return { status: 'not_done_yet', summary: plan.facts, note: 'NOTHING WAS SAVED. The details changed, so a NEW confirmation card is on screen. Do NOT say it is done. Read the new card in one short Egyptian Arabic sentence and ask "أنفّذ؟" again.' };
  if (VBUTTON_ONLY.includes(name)) return { status: 'needs_confirmation', summary: plan.facts, note: 'A card is on screen and NOTHING IS SAVED OR CHANGED YET (never say سجلت / اتسجلت / عملت / عدلت / غيرت / نقلت / خليتها now — say «جهزتلك الكارت»). Read it back in one short Egyptian Arabic sentence (mention any warning, and say the due day by its weekday from summary) and ask clearly: «أنفّذها خلاص؟». Any agreement (تمام، أيوه، ماشي، اوكي، نفّذ، ودّي، يلا، توكل على الله…) → call the same tool with confirmed=true right away. A change → update_card. Never say it is done until a call returns status done.' };
  return { status: 'needs_confirmation', summary: plan.facts, note: 'A confirmation card is on screen. Read the summary in one short Egyptian Arabic sentence (mention any warning) and ask "أنفّذ؟". Call again with confirmed=true only after a clear yes.' };
}
// a spoken yes: the tool call is already running, so the line shows on screen at once (the voice then confirms the result)
function vWorkingLine(text) { const l = VO.lines[VO.lines.length - 1]; if (!(l && l.who === 'ai' && /ثواني/.test(l.text || ''))) vLine('ai', text || 'تمام، ثواني بنفّذ.'); }
// Nothing was saved: say so in the tool result itself, so the voice can never read a question as a save.
function vNotSaved(plan, wasYes) {
  const o = Object.assign({ status: 'not_saved', saved: false }, plan);
  o.app_note = (wasYes ? 'NOTHING WAS SAVED: there was no card on screen to confirm. ' : 'NOTHING IS SAVED YET. ') + 'Never say سجلت / اتسجلت / اتنفذت / خلاص. ' + (plan.say_exactly ? 'Say the say_exactly text now and wait for the answer.' : plan.error ? 'Tell the user what is wrong in one short sentence.' : 'Ask what is missing in one short question.');
  return o;
}
// What the user said for the request being built now: the last finished save starts a new one (13 Dec: Zaid's tasks
// took the Thursday / «عاجل مش مهم» and «سجّلي» from Ahmed's own tasks just before).
function vBatchSince(min) { return Math.max(Date.now() - (min || 10) * 60000, VO.lastSaveAt || 0); }
// After a card ran, «نفّذ» said again (or heard twice) is the same yes, not a new message (13 Dec).
function vOnlyYesSince(t) {
  const ls = VO.lines.filter((l) => l.who === 'me' && !l.echo && (l.at || 0) > t);
  return ls.length > 0 && ls.every((l) => vIsYes(l.text));
}
// The same tasks for the same people were saved a few minutes ago in this talk: never build them again
// unless he asks for them again (13 Dec: Zaid got his 2 tasks twice, load 20% → 35% → 50%).
const V_AGAIN = /(تاني|تانى|تانيه|تانية|كمان مر|مرة كمان|مره كمان|again)/;
function vJustSaved(name, a) {
  const list = (Array.isArray(a.tasks) && a.tasks.length ? a.tasks : a.title ? [a] : []).filter((t) => t && String(t.title || '').trim());
  const rec = (VO.recent || []).filter((r) => (r.at || 0) >= Date.now() - 10 * 60000);
  if (!list.length || !rec.length) return null;
  const me = String(S.data.me.email || '').toLowerCase();
  const all = list.every((t) => {
    const who = name === 'add_my_task' ? me : vEmail(t.person || a.person) || ''; const tt = vCmpTitle(t.title);
    return rec.some((r) => vCmpTitle(r.title) === tt && (!who || String(r.assignee || '').toLowerCase() === who));
  });
  if (!all) return null;
  const last = Math.max(...rec.map((r) => r.at || 0));
  if (VO.lines.some((l) => l.who === 'me' && !l.echo && (l.at || 0) > last && V_AGAIN.test(vNorm(l.text)))) return null;
  return { status: 'done', saved: true, already_saved: true, note: 'These exact tasks were ALREADY SAVED a moment ago in this conversation (the Done card above). Nothing new was made. Do NOT call this tool again for them and do NOT make a new card. Say in one short sentence that they are already saved. Only if the user clearly asks to add them a second time («سجلها تاني») may you call again.' };
}
// The priority is the user's choice. If the voice filled it in on its own (nobody said عاجل / مهم / a number for it),
// drop it so the app asks its question with the three choices.
const V_PRIO_WORDS = /عاجل|مهم|أولوي|اولوي|زي ما (ا|إ)نت شايف|زي ما تشوف|اللي تشوفه|اقتراحك|urgent|important|priority/i;
const V_PRIO_NUM = /^\s*(رقم\s*)?(1|2|3|١|٢|٣|واحد|اتنين|إتنين|تلاتة|تلاته|ثلاثة)\s*[.!؟?]?\s*$/;
function vUserSaidPrio() {
  const since = vBatchSince();
  return VO.lines.some((l) => l.who === 'me' && !l.echo && (l.at || 0) >= since && (V_PRIO_WORDS.test(l.text || '') || V_PRIO_NUM.test(l.text || '')));
}
function vDropInventedPrio(a) {
  if (vUserSaidPrio() || vPrioAskedLately()) return;
  delete a.priority; (Array.isArray(a.tasks) ? a.tasks : []).forEach((t) => { if (t) delete t.priority; });
}
// The due day the user said by name wins. If the newest thing they said gives the deadline as one weekday
// ("والتسليم يوم الأحد") and the voice put a date 1–3 days off it, the app moves it to the right date.
const V_DOWS = [/الأحد|الاحد|الحد/, /الاتنين|الإتنين|الإثنين|الاثنين/, /التلات|الثلاثاء|الثلاث/, /الأربع|الاربع/, /الخميس/, /الجمعة|الجمعه/, /السبت/];
function vSaidDueDow() {
  // the newest thing the user said about the due day — a later short answer (e.g. «أبو السعود») does not erase it
  const since = Math.max(Date.now() - 10 * 60000, (VO.lastExec && VO.lastExec.at) || 0);
  const re = /(تسليم|تسلي?م|ديدلاين|يتسلم|deadline|due)[^.،؟?]{0,25}/i;
  const l = VO.lines.filter((x) => x.who === 'me' && !x.echo && (x.at || 0) >= since && re.test(String(x.text || ''))).pop(); if (!l) return -1;
  const m = String(l.text || '').match(re); if (!m) return -1;
  const hit = V_DOWS.map((re, i) => (re.test(m[0]) ? i : -1)).filter((i) => i >= 0);
  return hit.length === 1 ? hit[0] : -1;
}
function vFixDueDow(a) {
  const dow = vSaidDueDow(); if (dow < 0) return;
  const t0 = new Date(todayYmd() + 'T12:00:00'); const want = new Date(t0); want.setDate(t0.getDate() + ((dow - t0.getDay() + 7) % 7));
  const fix = (o) => { const y = vYmd(o && o.due); if (!y) return; const d = new Date(y + 'T12:00:00'); if (d.getDay() === dow) return;
    const off = Math.abs(Math.round((d - want) / 864e5)); if (off >= 1 && off <= 3) o.due = ymd(want); };
  fix(a); (Array.isArray(a.tasks) ? a.tasks : []).forEach(fix);
}
// What the user said since the last card (at most 10 minutes back).
function vUserSinceCard() {
  const since = Date.now() - 10 * 60000; let k = VO.lines.length - 1;
  while (k >= 0 && VO.lines[k].who !== 'card') k--;
  return VO.lines.slice(k + 1).filter((l) => (l.at || 0) >= since || !l.at);
}
// A task for today or later is "already done" only if the user said so. The voice sometimes reads
// «كل واحدة ساعة» as hours already spent, which saves open tasks as done and skips the priority question.
const V_DONE_WORDS = /خلصت|خلّصت|خلصتها|خلصتهم|خلصناها|خلصانة|خلصانه|عملتها|عملتهم|اتعملت|اتعملوا|امبارح|إمبارح|أمبارح|من يومين|اللي فات|finished|completed|\bdone\b/i;
function vFixDone(a) {
  const ls = vUserSinceCard();
  if (ls.some((l) => l.who === 'me' && V_DONE_WORDS.test(l.text || ''))) return;
  if (ls.some((l) => l.who === 'ai' && /خلصتها خلاص|كام ساعة فعلاً/.test(l.text || ''))) return; // they answered the app's own "finished?" question
  const today0 = todayYmd();
  const fix = (o, top) => {
    if (!o) return; const d = vYmd(o.date || (top ? '' : a.date)) || today0; if (d < today0) return;
    if (o.already_done === true || Number(o.actual_hours) > 0) {
      if (!(Number(o.hours) > 0) && Number(o.actual_hours) > 0) o.hours = Number(o.actual_hours);
      delete o.actual_hours; o.already_done = false;
    }
  };
  fix(a, true); (Array.isArray(a.tasks) ? a.tasks : []).forEach((t) => fix(t, false));
}
// A finished task keeps the hours the user said it took. If they never said any (and were not asked), the voice
// must not fill in a guess such as «عادةً بتاخد ساعتين»: drop it so the app asks «خدت معاك كام ساعة فعلاً؟».
const V_HOUR_WORDS = /ساع|دقيق|hour|\bhrs?\b/i;
function vDropGuessedActual(a) {
  const ls = vUserSinceCard();
  if (ls.some((l) => l.who === 'me' && V_HOUR_WORDS.test(l.text || ''))) return;
  if (ls.some((l) => l.who === 'ai' && /ساع/.test(l.text || ''))) return; // answering the app's own hours question
  const today0 = todayYmd();
  const isDone = (o, top) => o.already_done === true || (o.already_done === undefined && a.already_done === true) || ((vYmd(o.date || (top ? '' : a.date)) || today0) < today0 && (o.already_done ?? a.already_done) !== false);
  const drop = (o) => { delete o.actual_hours; delete o.hours; delete o.size; };
  const list = Array.isArray(a.tasks) && a.tasks.length ? a.tasks.filter(Boolean) : null;
  if (list) { list.forEach((t) => { if (isDone(t, false)) drop(t); }); if (list.every((t) => isDone(t, false))) drop(a); }
  else if (isDone(a, true)) drop(a);
}
// Digits from another script (e.g. Gujarati ૭ for ٧) become plain digits in task titles.
function vFixDigits(s) {
  return String(s == null ? '' : s).replace(/\p{Nd}/gu, (c) => {
    if (/[0-9\u0660-\u0669\u06F0-\u06F9]/.test(c)) return c;
    const cp = c.codePointAt(0); let z = cp; while (z > cp - 9 && /\p{Nd}/u.test(String.fromCodePoint(z - 1))) z--;
    return String(cp - z);
  });
}
// The voice model sometimes leaks its own control tokens and thinking into a title ("تجربة<ctrl95>وعدلت …<ctrl94>thought ٢٤")
// or mixes two kinds of digits ("٢2"). Clean that up; when a leak cut the title, take the user's own words for it.
const V_LEAK = /<\/?(ctrl\d+|thought|thinking|think)>/i;
const V_DIGIT_SET = ['0٠۰', '1١۱', '2٢۲', '3٣۳', '4٤۴', '5٥۵', '6٦۶', '7٧۷', '8٨۸', '9٩۹'];
function vTitleFromUser(first, digits) {
  if (!first) return '';
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const num = digits ? '(?<!\\p{Nd})' + String(digits).split('').map((d) => '[' + V_DIGIT_SET[Number(d)] + ']').join('') + '(?!\\p{Nd})' : '';
  const re = new RegExp(esc(first) + (num ? '[^،,.؟?\\n]{0,40}?' + num : '[^،,.؟?\\n]{0,40}'), 'u');
  const since = Date.now() - 15 * 60000;
  const mine = (typeof VO !== 'undefined' && Array.isArray(VO.lines) ? VO.lines : []).filter((l) => l.who === 'me' && !l.echo && (l.at || 0) >= since).reverse();
  for (const l of mine) { const m = String(l.text || '').match(re); if (m) return m[0].trim(); }
  return '';
}
function vCleanTitle(raw) {
  let s = String(raw == null ? '' : raw);
  if (V_LEAK.test(s)) {
    const parts = s.split(/<\/?(?:ctrl\d+|thought|thinking|think)>/i);
    const head = parts[0].trim(); const tail = parts[parts.length - 1].replace(/^\s*(thought|thinking|think)\b\s*/i, '').trim();
    const tailDigits = (vFixDigits(tail).match(/[0-9\u0660-\u0669\u06F0-\u06F9]+\s*$/) || [''])[0].trim();
    const ascii = tailDigits.replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x6F0));
    s = vTitleFromUser(head.split(/\s+/)[0], ascii) || [head, tail].filter(Boolean).join(' ');
  }
  s = vFixDigits(s).replace(/\s+/g, ' ').trim();
  // one kind of digit per title: if the title uses Arabic digits, Latin ones that slipped in become Arabic too
  if (/[\u0660-\u0669]/.test(s)) s = s.replace(/[0-9]/g, (d) => String.fromCharCode(0x660 + Number(d)));
  // «تاسك اسمها …»، «التاسك بتاعة …»، "task: …" are how people say it, not part of the title
  const bare = s.replace(/^(?:ال)?(?:تاسكا?ت?|تاسكه|تاسكة|task)\s*(?:(?:اسمها|اسمه|بعنوان|عنوانها|بتاعة|بتاعت|بتاع|عن|إن|ان)\s+)?[:\-–]?\s*/i, '').trim();
  if (bare !== s && bare.length >= 3) s = bare;
  return s;
}
// The voice sometimes writes an existing English task title in place of what the user said in Arabic. Catch it once.
// The title is his own words (13 Dec, his words: «اللي قلته بالظبط»). A title with none of his words in it (translated,
// made formal, or an existing English task name: «Venue booking & setup plan» for «أحجز الفينيو», «تعديل حزمة الرعاة» for
// «يعدل البارتنر باك») is sent back to the voice once, to write his words. He is never asked about it.
function vSwappedTitle(titles) {
  let since = vBatchSince();
  // «سجلها تاني / نفس التاسك / زي اللي فاتت»: the words of the request before the last save count too
  if (VO.lines.some((l) => l.who === 'me' && !l.echo && (l.at || 0) >= since && (V_AGAIN.test(vNorm(l.text)) || /(نفس|زيها|زيهم|زي اللي)/.test(vNorm(l.text))))) since = Date.now() - 10 * 60000;
  const mine = (VO.lines || []).filter((l) => l.who === 'me' && !l.echo && (l.at || 0) >= since).map((l) => String(l.text || '')).join(' ');
  if (!/[\u0600-\u06FF]/.test(mine)) return null;
  if (VO.titleAsk && VO.titleAsk.at >= since) return null; // sent back once for this request: take what comes
  const strip = (w) => w.replace(/^(?:وال|بال|لل|ال|و|ل|ب)(?=\S{3})/, '');
  const GEN = /^(تاسك|تاسكات|task|tasks|عشان|بتاع|بتاعة|اللي|على|في|مع|and|the|for|of|to)$/i;
  const said = vNorm(mine).split(' ').filter((w) => w.length > 1).map(strip);
  const heard = (w) => said.some((x) => x === w || (w.length >= 3 && x.length >= 3 && (x.includes(w) || w.includes(x))) || (vSkel(w).length >= 3 && vSkel(w) === vSkel(x)));
  const off = titles.filter((t) => { const ws = vNorm(t).split(' ').filter((w) => w.length > 2 && !GEN.test(w)).map(strip); return ws.length && !ws.some(heard); });
  if (!off.length) return null;
  VO.titleAsk = { titles: off.map(vNorm), at: Date.now() };
  return { redo: 'NOTHING IS SAVED. These titles are not the user\'s words: ' + off.map((t) => '«' + t + '»').join('، ') + '. Call the same tool again right now with each title written exactly as the user said it (his own Arabic words, not translated, not shortened into a formal or English name). Do not ask him about it and say nothing before the call.' };
}
function vFixTitles(a) {
  if (a.title) a.title = vCleanTitle(a.title);
  (Array.isArray(a.tasks) ? a.tasks : []).forEach((t) => { if (t && t.title) t.title = vCleanTitle(t.title); });
}
// After every spoken answer: the app checks the words. A save claimed with no save since the user spoke, or a yes asked
// for with no card on screen, is caught here (once per user message) and the voice is told to fix it.
const V_SAVE_CLAIM = /(^|[^ء-ي])[وف]?(ات(سج+ّ?ل|نف+ّ?ذ|ضاف|حفظ)(ت|وا|و|ت(ها|هم))?|(سج+ّ?لت|ضفت|حفظت)(ها|هم|هالك|هملك|لك|ه))(?![ء-يش])/;
const V_NOT = /(ما|مش|لسه|محدش|متقلقش|مفيش(\s+\S+)?)(\s+(أي|اي|حاجة|حاجه|حد|تاسك|تاسكات|شيء))*\s*$/;
const V_YES_ASK = /(أ|ا)(نف+ّ?ذ|سج+ّ?ل|ضيف|بعت)(ها|هم|ه)?(\s+(خلاص|كده|دلوقتي))?\s*[؟?]/;
const V_TASK_TALK = /سج+ّ?ل|ضيف|ضيّف|تاسك|نف+ّ?ذ|وز+ّ?ع|اد+ّ?ي|عد+ّ?ل|غي+ّ?ر|انقل|نقل|task/i;
// «عدلتها / غيرتها / نقلتها / خليتها» said as done: only true after update_card or edit_task really changed something
const V_EDIT_CLAIM = /(^|[^ء-ي])[وف]?(ات(عد+ّ?ل|غي+ّ?ر|نقل)(ت|وا|و)?|(عد+ّ?لت|غي+ّ?رت|نقلت|خل+ّ?يت)(ها|هم|ه|لك|هالك)?)(?![ء-يش])/;
function vClaimsSave(t, src) {
  const re = new RegExp((src || V_SAVE_CLAIM).source, 'g'); let m;
  while ((m = re.exec(t))) { if (!V_NOT.test(t.slice(Math.max(0, m.index - 22), m.index + m[1].length))) return true; }
  return false;
}
// The user's recent words say the tasks are for themselves («سجّل لي»، «سجّلي»، «ضيفلي»، «لنفسي»، «أنا المسؤول عنها»).
const V_SELF = /(سجل|ضيف|حط|اعمل|اكتب|تسجل|تضيف|تحط|تعمل|تكتب)\s*(لي|ليا|لى|ليه)(?![ء-ي])|(^| )(سجلي|سجلى|تسجلي|تسجلى|سجليلي|ضيفلي|ضيفلى|تضيفلي|تضيفلى|حطلي|حطلى|تحطلي|اعملي|اعملى|تعملي|اكتبلي|تكتبلي|لنفسي|بتاعتي|بتوعي|عليا)( |$)|(انا|أنا) (المسؤول|المسئول|اللي هعمل)/;
// ---- hours he actually said (12 Dec): Pulse once put hours on a 4th task he never gave hours for.
// The hours the model sends are kept only when his own words (spoken or typed, last 8 minutes) hold that number;
// otherwise the app asks for that task's hours by its name. A task already asked about by name is never asked twice.
const V_NUMW = { 'واحد': 1, 'واحدة': 1, 'واحده': 1, 'اتنين': 2, 'اثنين': 2, 'إتنين': 2, 'تلات': 3, 'تلاتة': 3, 'تلاته': 3, 'ثلاث': 3, 'ثلاثة': 3, 'ثلاثه': 3, 'اربع': 4, 'أربع': 4, 'اربعة': 4, 'أربعة': 4, 'اربعه': 4, 'أربعه': 4, 'خمس': 5, 'خمسة': 5, 'خمسه': 5, 'ست': 6, 'ستة': 6, 'سته': 6, 'سبع': 7, 'سبعة': 7, 'سبعه': 7, 'تمن': 8, 'تمان': 8, 'تمانية': 8, 'تمانيه': 8, 'ثمانية': 8, 'تسع': 9, 'تسعة': 9, 'تسعه': 9, 'عشر': 10, 'عشرة': 10, 'عشره': 10 };
const V_NUMW_RE = Object.keys(V_NUMW).sort((x, y) => y.length - x.length).join('|');
const vQ4 = (n) => Math.round(Number(n) * 4) / 4;
const vPre = (text) => ' ' + String(text || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[ً-ْـ]/g, '') + ' ';
// every hours amount in a line, with where it stands: [{ v, at }]. bare = the line answers «كام ساعة؟» (a lone number counts).
function vHoursIn(text, bare) {
  let t = vPre(text);
  const out = []; const frac = (w) => (w === 'نص' || w === 'نصف' ? 0.5 : w === 'ربع' ? 0.25 : 0);
  const take = (re, f) => { t = t.replace(re, (...m) => { const v = f(m); const at = m[m.length - 2]; if (v > 0) out.push({ v: vQ4(v), at }); return ' '.repeat(m[0].length); }); };
  const num = (w) => (/^\d/.test(w) ? Number(w.replace(',', '.')) : V_NUMW[w] || 0);
  take(new RegExp(`(\\d+(?:[.,]\\d+)?|${V_NUMW_RE})\\s*(?:ساعات|ساعه|ساعة|hours?|h)(?:\\s*و\\s*(نص|نصف|ربع))?`, 'g'), (m) => num(m[1]) + frac(m[2]));
  take(/ساعتين(?:\s*و\s*(نص|نصف|ربع))?/g, (m) => 2 + frac(m[1]));
  take(/(نص|نصف|ربع)\s*ساع[ةه]/g, (m) => frac(m[1]));
  take(/ساع[ةه](?:\s*و\s*(نص|نصف|ربع))?/g, (m) => 1 + frac(m[1]));
  if (bare) { const re = /[^\s،,.؟?!]+/g; let m; while ((m = re.exec(t))) { const w = m[0].replace(/^و(?=\S)/, ''); const v = /^\d+(?:[.,]\d+)?$/.test(w) ? Number(w.replace(',', '.')) : V_NUMW[w]; if (v > 0 && v <= 40) out.push({ v: vQ4(v), at: m.index }); } }
  return out.sort((x, y) => x.at - y.at);
}
function vHeardHours() {
  const since = vBatchSince(8); const said = []; let size = false;
  VO.lines.forEach((l, i) => {
    if (l.who !== 'me' || l.echo || (l.at || 0) < since) return;
    let k = i - 1; while (k >= 0 && VO.lines[k].who !== 'ai') k--;
    const bare = k >= 0 && /كام ساع|ساعات|بتاخد قد إيه|هتاخد قد ايه/.test(VO.lines[k].text || '');
    const all = /(كلهم|كلها|كل واحد|كل وحد|كل تاسك|التاسكات كلها|الاتنين|الإتنين|التلاتة|التلاته|الأربعة|الاربعة|الاربعه|الخمسة|الخمسه|الستة|السته)/.test(l.text || '');
    said.push({ text: vPre(l.text), hits: vHoursIn(l.text, bare), all });
    if (/(بسيط|سهل|متوسط|صعب|كبير[ةه]? جدا|يوم كامل|يوم ا?إ?يفنت|ايزي|إيزي|ميديام|ميديوم|ميديم|هارد|easy|medium|hard)/i.test(l.text || '')) size = true;
  });
  return { said, size };
}
const vAskedHours = (title) => { const a = (VO.hAsked || {})[vNorm(title)]; return !!(a && Date.now() - a < 10 * 60000); };
// Drops the hours / size on each task (and on the shared default) that the user never said.
// An amount said right after (or just before) a task's name belongs to that task; amounts said with no name
// («ساعتين وتلاتة») can cover the tasks that have no amount of their own, once each; «كلهم ساعتين» covers all.
function vKeepSaidHours(list, shared) {
  const H = vHeardHours(); const own = new Map(); const free = {}; const each = new Set();
  const words0 = (title) => vNorm(title).split(' ').filter((w) => w.length > 2 && !/^(تاسك|تاسكات|عشان|بتاعة|بتاع)$/.test(w));
  // only the words that tell this task from the others («تجربة صوت ٤٤ الحجز» → «الحجز»)
  const words = (title) => { const own = words0(title); const rest = new Set(list.filter((y) => y.title !== title).flatMap((y) => words0(y.title))); return own.filter((w) => !rest.has(w)); };
  H.said.forEach((ln) => {
    const marks = [];
    list.forEach((x, n) => words(x.title).forEach((w) => { let p = ln.text.indexOf(w); while (p >= 0) { marks.push({ n, at: p }); p = ln.text.indexOf(w, p + 1); } }));
    ln.hits.forEach((h) => {
      if (ln.all) each.add(h.v);
      const before = marks.filter((m) => m.at <= h.at && h.at - m.at <= 70).sort((a, b) => b.at - a.at)[0];
      const after = marks.filter((m) => m.at > h.at && m.at - h.at <= 25).sort((a, b) => a.at - b.at)[0];
      const m = before || after;
      if (m) { const k = list[m.n]; if (!own.has(k)) own.set(k, new Set()); own.get(k).add(h.v); } else free[h.v] = (free[h.v] || 0) + 1;
    });
  });
  const ok = (x, v) => {
    if (vAskedHours(x.title) || each.has(v)) return true;
    if (own.has(x)) return own.get(x).has(v);
    if (free[v] > 0) { free[v]--; return true; }
    return false;
  };
  list.forEach((x) => {
    // a finished task: keep a time only if he said it (never a made-up «1 h»); nothing said = Medium
    if (x.already_done === true) { ['actual_hours', 'hours'].forEach((k) => { const v = Number(x[k]) > 0 ? vQ4(x[k]) : 0; if (v && !ok(x, v)) delete x[k]; }); if (x.size && !H.size && !vAskedHours(x.title)) delete x.size; return; }
    const v = Number(x.hours) > 0 ? vQ4(x.hours) : 0;
    if (v && !ok(x, v)) { delete x.hours; if (x.size && !H.size) delete x.size; }
    else if (!v && x.size && !H.size && !vAskedHours(x.title)) delete x.size;
  });
  if (shared && Number(shared.hours) > 0) { const v = vQ4(shared.hours); if (!(each.has(v) || free[v] > 0 || [...own.values()].some((st) => st.has(v)) || list.some((x) => vAskedHours(x.title)))) delete shared.hours; }
  if (shared && Number(shared.actual_hours) > 0) { const v = vQ4(shared.actual_hours); if (!(each.has(v) || free[v] > 0 || [...own.values()].some((st) => st.has(v)) || list.some((x) => vAskedHours(x.title)))) delete shared.actual_hours; }
  if (shared && shared.size && !H.size) delete shared.size;
}
// The hours question names the task(s), e.g. «وتاسك «الحجز» هتاخد كام ساعة؟». Remembers it asked.
function vHoursAsk(titles, total) {
  VO.hAsked = VO.hAsked || {}; titles.forEach((t) => { VO.hAsked[vNorm(t)] = Date.now(); });
  if (total <= 1) return 'هتاخد كام ساعة تقريباً؟';
  if (titles.length === 1) return `وتاسك «${titles[0]}» هتاخد كام ساعة؟`;
  return 'و' + titles.map((t) => `تاسك «${t}»`).join(' و') + ' هياخدوا كام ساعة؟ كل واحدة لوحدها.';
}
function vSaidForMe() {
  const since = vBatchSince();
  const me = VO.lines.filter((l) => l.who === 'me' && !l.echo && (l.at || 0) >= since).slice(-3).map((l) => vNorm(l.text)).join(' ');
  return V_SELF.test(me) && !vNamesOther(me);
}
// «عايزك تسجل لي تاسكات لزياد القرعلي»: «لي» is "for me, please" when another teammate is named (13 Dec).
// Only a name said FOR someone counts («لزياد القرعلي»، «للقرعلي»، «على زياد»، «عشان حجاج»): a name inside a title
// («سجّلي تاسك أكلم زياد») is still his own task (13 Dec, second round).
function vOthersNamed(text) {
  const me = String(S.data.me.email || '').toLowerCase();
  const tok = vNorm(text).split(' ').filter(Boolean); const heads = [];
  tok.forEach((w, i) => {
    const m = w.match(/^(?:ول|لل|ل)([\u0600-\u06FF]{3,})$/);
    if (m) heads.push([m[1], tok[i + 1]]);
    else if (/^(ل|على|علي|عشان|علشان)$/.test(w) && tok[i + 1]) heads.push([tok[i + 1], tok[i + 2]]);
  });
  if (!heads.length) return [];
  return (S.data.users || []).filter((u) => {
    if (String(u.email).toLowerCase() === me || /\.demo@/.test(String(u.email))) return false;
    const parts = cleanName(u.name).toLowerCase().split(' '); const k1 = vSkel(parts[0]); const sur = parts.slice(1).join(' ');
    const hit = (w) => !!w && ((k1.length >= 2 && vSkel(w) === k1) || (sur && w.length >= 4 && vSkelHit(w, sur)));
    return heads.some(([w]) => hit(w));
  }).filter((u, _, all) => {
    // «لزياد القرعلي»: the surname right after picks one of the people who share the first name
    if (all.length < 2) return true;
    const sur = cleanName(u.name).toLowerCase().split(' ').slice(1).join(' ');
    const said = heads.some(([w, nx]) => [w, nx].some((x) => x && x.length >= 4 && sur && vSkelHit(x, sur)));
    const anySaid = all.some((o) => { const so = cleanName(o.name).toLowerCase().split(' ').slice(1).join(' '); return heads.some(([w, nx]) => [w, nx].some((x) => x && x.length >= 4 && so && vSkelHit(x, so))); });
    return anySaid ? said : true;
  });
}
function vNamesOther(text) { return vOthersNamed(text).length > 0; }
// A short yes («تمام»، «تمام يا باشا»، «ماشي»، «اه»، «يلا»، «نفّذ») — never with a no or a change in it.
const V_YES_WORD = /^(تمام|ماشي|اه|آه|أه|ايوه|أيوه|ايوة|أيوة|ايوا|أيوا|نعم|اكيد|أكيد|موافق|اوكي|أوكي|اوك|ok|okay|yes|يلا|يالا|نفذ|نفذها|نفذهم|نفذه|سجل|سجلها|سجلهم|اعمل|اعملها|اعملهم|ابعت|ابعتها|ابعتهم|توكل|تمم|تممها|حلو|زي الفل|فل)$/i;
function vIsYes(t) {
  const s = vNorm(t); if (!s) return false;
  if (/(^| )(لا|لأ|لاء|مش|متنفذ|متسجل|متبعت|استنى|استني|بلاش|الغي|الغيها|الغيهم|لغي|سيبك|غير|غيري|عدل|عدلي|بس|كفاية|لكن|ولا|خلي|خليها|بدل)( |$)/.test(s)) return false;
  const w = s.split(' '); if (w.length > 6) return false;
  return V_YES_WORD.test(w[0]) || (w.length >= 2 && V_YES_WORD.test(w[1]) && /^(خلاص|طيب|اه|ايوه|يا|و)$/.test(w[0]));
}
// The user's last words after this card appeared, if they are a yes to «أنفّذ؟» (else ''). Only a yes to running it counts:
// «اه» to «ألغيها؟» or «أغيّر الميعاد؟» is not a yes to the card.
const V_RUN_ASK = /(أ|ا)(نف+ّ?ذ|سج+ّ?ل|ضيف|بعت|مشي)(ها|هم|ه)?(\s+(خلاص|كده|دلوقتي))?\s*[.!]*\s*[؟?]/;
function vYesAfter(p) {
  const i = VO.lines.indexOf(p.card); if (i < 0) return '';
  let j = VO.lines.length - 1; while (j > i && !(VO.lines[j].who === 'me' && !VO.lines[j].echo)) j--;
  if (j <= i || !vIsYes(VO.lines[j].text)) return '';
  let k = j - 1; while (k >= 0 && VO.lines[k].who !== 'ai') k--;
  return k >= 0 && V_RUN_ASK.test(VO.lines[k].text) ? VO.lines[j].text.trim() : '';
}
function vCheckTurn() {
  const said = (VO.turnAi || '').trim(); VO.turnAi = '';
  // the user said yes to the open card but the voice answered without running it (took «تمام يا باشا» as thanks):
  // the yes runs the card exactly like pressing Confirm
  { const p = VO.pending; const yes = p && p.card.state === 'pending' && VO.lastUserAt > p.at ? vYesAfter(p) : '';
    if (yes && VO.yesFor !== p.card.id + '|' + VO.lastUserAt) {
      VO.yesFor = p.card.id + '|' + VO.lastUserAt; const id = p.card.id;
      setTimeout(() => { const q = VO.pending; if (q && q.card.id === id && q.card.state === 'pending' && !VO.toolBusy) vCardClick(id, true); }, 1500);
      return;
    } }
  if (!said || !VO.ready || !VO.lastUserAt || VO.guardFor === VO.lastUserAt) return;
  if (VO.lastCancelAt > VO.lastUserAt) return; // the user just cancelled: never push the voice to rebuild that card
  const card = VO.pending && VO.pending.card.state === 'pending';
  const lastMe = [...VO.lines].reverse().find((l) => l.who === 'me');
  // the card already ran on his yes (still saving, or saved and he only said «نفّذ» again since): the voice's
  // «اتسجلوا» is true, so no «لسه ما اتسجلش» line (13 Dec: it showed under the Done card)
  const X = VO.lastExec; const ran = !!X && (X.card.state === 'working' || (X.card.state === 'done' && Date.now() - X.at < 5 * 60000 && vOnlyYesSince(X.at)));
  if (ran) return;
  const taskTalk = card || (VO.lastActAt && Date.now() - VO.lastActAt < 10 * 60000) || V_TASK_TALK.test((lastMe && lastMe.text) || '');
  if (!taskTalk) return;
  if (vClaimsSave(said, V_EDIT_CLAIM) && !(VO.lastSaveAt > VO.lastUserAt) && !(VO.lastEditAt > VO.lastUserAt)) {
    VO.guardFor = VO.lastUserAt;
    VO.lines.push({ who: 'tool', text: 'لسه ما اتعدّلش حاجة، ثواني' }); VO.cur = {}; vRender();
    vSendText('[App check: NOTHING WAS CHANGED. No edit ran after the user\'s last message. Say in one short Egyptian sentence that it is not changed yet, then ' + (card && VO.pending.name === 'edit_task' ? 'ask «أنفّذ التعديل ده؟» about the card on screen and wait for the answer (do not call any tool now).' : card ? 'call update_card now with what the user asked (several tasks: one changes item each), and say only what its changed list says.' : 'call edit_task now for the saved task with what the user asked (confirmed=false), and say only what it returns.') + ' Never say عدلت / غيرت / نقلت unless a tool returned card_updated or done.]');
    return;
  }
  if (vClaimsSave(said) && !(VO.lastSaveAt > VO.lastUserAt)) {
    VO.guardFor = VO.lastUserAt;
    VO.lines.push({ who: 'tool', text: 'لسه ما اتسجلش حاجة، ثواني' }); VO.cur = {}; vRender();
    vSendText('[App check: NOTHING WAS SAVED. No save ran after the user\'s last message' + (card ? ' (the card on screen is still waiting)' : '') + '. Say in one short Egyptian sentence that it is not saved yet. Then ' + (card ? 'ask «أنفّذها خلاص؟» about the card on screen.' : 'call the right tool now with everything the user said and confirmed=false, and say only what it returns (its question, or read its card).') + ' Never say it is saved until a tool returns status done.]');
    return;
  }
  if (!card && V_YES_ASK.test(said)) {
    VO.guardFor = VO.lastUserAt;
    vSendText('[App check: there is NO card on screen, so nothing can be confirmed yet. Do not ask for a yes. Call the right tool now with everything the user said (confirmed=false, leave priority out unless the user said it) and say only what it returns.]');
  }
}
// Is this call about the card that was just confirmed? (same task titles, or no titles given)
const vCmpTitle = (x) => vCleanTitle(x).replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660));
function vSameCard(a, card) {
  const t = [a.title].concat((Array.isArray(a.tasks) ? a.tasks : []).map((x) => x && x.title)).filter(Boolean).map((x) => vCmpTitle(x));
  if (!t.length || !card || !Array.isArray(card.edit)) return true;
  const had = card.edit.map((x) => vCmpTitle(x.title));
  return t.some((x) => had.includes(x));
}
async function vExec(p) {
  VO.prioAsked = 0;
  if (p.card.edit && p.card.edit.length) p.card.rows = vEditRows(p.card.edit, p.card.editKind).concat((p.card.rows || []).filter((r) => r && !/^Task( \d+)?$/.test(String(r[0]))));
  p.card.state = 'working'; vRender();
  VO.pending = null; VO.lastExec = { name: p.name, at: Date.now(), card: p.card };
  try {
    const r = await VTOOLS[p.name].exec(p.plan.data);
    p.card.state = 'done'; p.card.result = (r && r.note) || ''; VO.lastSaveAt = Date.now(); vRender();
    return Object.assign({ status: 'done' }, r || {});
  } catch (e) {
    p.card.state = 'failed'; p.card.result = String((e && e.message) || e).slice(0, 120); vRender();
    return { status: 'failed', error: p.card.result };
  }
}
function vEditRows(L, kind) {
  if (kind !== 'mine') return [];
  return L.map((t, i) => [L.length > 1 ? `Task ${i + 1}` : 'Task', `${t.title} · ${t.projName} · ${PRIO[t.priority] ? PRIO[t.priority].ar : ''} · ${r1(t.alreadyDone ? t.actualHours : t.hours)} h${t.alreadyDone ? ' ✓ Done' : ''} · Due ${fmtDate(t.due)}`]);
}
// The on-screen buttons on a confirmation card do the same as saying "تمام" / "لأ".
async function vCardClick(id, yes) {
  const p = VO.pending; if (!p || p.card.id !== id) return;
  if (!yes) {
    p.card.state = 'cancelled'; VO.pending = null; VO.prioAsked = 0; VO.lastCancelAt = Date.now(); vRender();
    if (VO.ready) vSendText('[On screen: the user pressed Cancel. It was not done.]');
    return;
  }
  if (p.card.edit && p.card.edit.some((t) => !t.due && !(p.card.editKind === 'mine' && t.alreadyDone))) { toast('حط ميعاد التسليم الأول · Add a due date'); const f = document.querySelector('.vedit input.need'); if (f) f.focus(); return; }
  if (VO.ready) vSendText('[On screen: the user pressed Confirm. It is being saved now. Say only «تمام، ثواني بنفّذ» and nothing else.]');
  const r = await vExec(p);
  await vQuiet(3500);
  if (VO.ready) vSendText('[Saved result: ' + JSON.stringify(r) + '. Tell the user in one short Egyptian Arabic sentence what happened (done, or not done and why).]');
  vExpectReply(r.status === 'done' ? 'تمام، اتنفّذت ✓' : 'معلش، ما اتعملتش: ' + (r.error || ''));
}

/* ---------- the live line: an ECG trace that follows your voice (lime) and its voice (gold) ---------- */
function vBeat(p) {
  if (p < 0.1) return 0.12 * Math.sin(p / 0.1 * Math.PI);
  if (p < 0.16) return 0;
  if (p < 0.19) return -0.22 * ((p - 0.16) / 0.03);
  if (p < 0.22) return -0.22 + 1.22 * ((p - 0.19) / 0.03);
  if (p < 0.26) return 1 - 1.42 * ((p - 0.22) / 0.04);
  if (p < 0.29) return -0.42 + 0.42 * ((p - 0.26) / 0.03);
  if (p < 0.45) return 0;
  if (p < 0.62) return 0.26 * Math.sin((p - 0.45) / 0.17 * Math.PI);
  return 0;
}
function vWaveStart() {
  cancelAnimationFrame(VO.raf);
  const cv = $('#vWave'); if (!cv) return;
  const tick = () => {
    if (!VO.open) return;
    const dpr = window.devicePixelRatio || 1; const w = cv.clientWidth; const h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    if (VO.analyser && VO.sources.length) {
      const a = new Float32Array(VO.analyser.fftSize); VO.analyser.getFloatTimeDomainData(a);
      let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; VO.outLevel = Math.sqrt(s / a.length);
    } else VO.outLevel *= 0.85;
    const st = VO.state;
    const lvl = st === 'speaking' ? VO.outLevel * 5 : st === 'listening' ? VO.level * 9 : 0;
    const amp = st === 'listening' || st === 'speaking' ? Math.min(0.15 + lvl, 1) : st === 'thinking' || st === 'connecting' ? 0.22 : 0.05;
    const speed = st === 'speaking' ? 0.03 : st === 'thinking' || st === 'connecting' ? 0.024 : st === 'listening' ? 0.014 + Math.min(lvl, 1) * 0.02 : 0.006;
    const N = Math.max(60, Math.round(w / 3));
    VO.phase = (VO.phase + speed) % 1;
    VO.pts.push(vBeat(VO.phase) * amp);
    while (VO.pts.length > N) VO.pts.shift();
    const col = VO.muted && VO.ready ? '#6E7A75' : VCOLOR[st] || '#C9F26A';
    g.lineWidth = 2; g.lineJoin = 'round'; g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = st === 'off' || st === 'ended' ? 0 : 10;
    g.beginPath();
    VO.pts.forEach((v, i) => { const x = (i / (N - 1)) * w; const y = h * 0.58 - v * h * 0.46; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.stroke();
    const last = VO.pts.length ? VO.pts[VO.pts.length - 1] : 0;
    g.shadowBlur = 16; g.fillStyle = col; g.beginPath(); g.arc(((VO.pts.length - 1) / (N - 1)) * w, h * 0.58 - last * h * 0.46, 3, 0, Math.PI * 2); g.fill();
    VO.raf = requestAnimationFrame(tick);
  };
  VO.raf = requestAnimationFrame(tick);
}


/* ---------- on-screen pictures that appear while it talks ---------- */
const vTone = (p) => (p > 100 ? '#E0533D' : p >= 85 ? '#E3A21A' : p >= 70 ? '#C9F26A' : '#74E0A6');
function vVizHtml(v) {
  if (v.kind === 'bars') return `<article class="vviz"><div class="vvt">${esc(v.title)}</div>${v.rows.map((r) => `<div class="vbar"><span class="vbn">${esc(r.name)}${r.demo ? '<em class="vdemo" title="demo person">d</em>' : ''}</span><span class="vbt"><i style="width:${Math.min(r.pct, 130) / 1.3}%;background:${vTone(r.pct)}"></i>${r.after != null ? `<i class="ghost" style="left:${Math.min(r.pct, 130) / 1.3}%;width:${Math.max(Math.min(r.after, 130) - Math.min(r.pct, 130), 0) / 1.3}%"></i>` : ''}<b style="left:${100 / 1.3}%"></b></span><span class="vbp">${r.pct}%${r.after != null ? ' → ' + r.after + '%' : ''}</span></div>`).join('')}</article>`;
  if (v.kind === 'person') { const mx = Math.max(100, ...v.weeks); return `<article class="vviz"><div class="vvt">${esc(v.name)} <span>${esc(v.title || '')}</span></div><div class="vperson"><div class="vbig" style="color:${vTone(v.pct)}">${v.pct}%</div><div class="vspark">${v.weeks.map((w, i) => `<i title="${w}%" style="height:${Math.max(6, w / mx * 100)}%;background:${i === v.weeks.length - 1 ? vTone(w) : '#3A4A46'}"></i>`).join('')}</div><div class="vmini"><span>${v.open} open</span><span>${v.waiting} waiting</span></div></div>${v.projects.length ? `<div class="vchipsrow">${v.projects.map((p) => `<span>${esc(p.project)} · ${r1(p.hours)} h</span>`).join('')}</div>` : ''}</article>`; }
  if (v.kind === 'mail') return `<article class="vviz"><div class="vvt">${esc(v.title)} · ${v.items.length}</div>${v.items.length ? v.items.map((m) => `<a class="vmail" href="https://mail.google.com/mail/u/0/#all/${encodeURIComponent(m.thread)}" target="_blank" rel="noopener"><span class="vmdot${m.important ? ' imp' : ''}"></span><b dir="auto">${esc(m.from)}</b><em>${esc(m.when)}</em><span class="vms" dir="auto">${esc(m.subject || '(no subject)')}</span></a>`).join('') : '<div class="vli"><em>Nothing new 🎉</em></div>'}</article>`;
  if (v.kind === 'chat') return `<article class="vviz"><div class="vvt">${esc(v.title)} · ${v.items.length}</div>${v.items.length ? v.items.map((m) => `<div class="vmail"><span class="vmdot${m.mentions_you ? ' imp' : ''}"></span><b dir="auto">${esc(m.from)}</b><em>${esc(m.when)}</em><span class="vms" dir="auto">${esc(String(m.text).slice(0, 140))}</span></div>`).join('') : '<div class="vli"><em>Nothing new 🎉</em></div>'}</article>`;
  if (v.kind === 'list') return `<article class="vviz"><div class="vvt">${esc(v.title)}</div>${v.items.length ? v.items.map(([i, a, b]) => `<div class="vli"><span>${i}</span><b>${esc(a)}</b><em>${esc(b)}</em></div>`).join('') : '<div class="vli"><em>' + esc(v.empty || 'Nothing waiting 🎉') + '</em></div>'}</article>`;
  if (v.kind === 'me') return `<article class="vviz"><div class="vperson"><div class="vbig" style="color:${vTone(v.pct)}">${v.pct}%</div><div class="vmini"><span>${r1(v.hours)} / ${v.cap} h</span><span>${v.done} done · ${v.open} open${v.waiting ? ' · ' + v.waiting + ' waiting' : ''}</span></div></div></article>`;
  if (v.kind === 'meet') return `<article class="vviz">
    <div class="vvt">📅 ${esc(v.title || 'Meeting')} <span>· ${esc(v.when || '')}</span></div>
    <div class="vli"><span>${v.mode === 'online' ? '🌐' : '🏢'}</span><b>${esc(v.location || 'DSQR Room')}</b></div>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:4px">
      ${v.meet_link ? `<a class="btn small light" href="${esc(v.meet_link)}" target="_blank" rel="noopener">🎥 Join Google Meet</a>` : ''}
      ${v.calendar_link ? `<a class="btn small" href="${esc(v.calendar_link)}" target="_blank" rel="noopener" style="color:#14201E">📅 Calendar</a>` : ''}
    </div></article>`;
  if (v.kind === 'day') return `<article class="vviz"><div class="vvt">Today · ${esc(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }))}${v.pct != null ? ` <span style="color:${vTone(v.pct)}">${v.pct}%</span>` : ''}</div>
    ${v.meetings.length ? v.meetings.map((m) => `<div class="vli"><span class="vtm">${esc(m.time)}</span><b dir="auto">${esc(m.title || 'Meeting')}</b></div>`).join('') : '<div class="vli"><em>No meetings today</em></div>'}
    ${v.due.length ? `<div class="vsub">Due / urgent</div>${v.due.map((t) => `<div class="vli"><span>•</span><b dir="auto">${esc(t.title)}</b><em>${t.due ? fmtDate(t.due) : PRIO[t.priority] ? PRIO[t.priority].en : ''}</em></div>`).join('')}` : ''}
    ${v.over.length ? `<div class="vsub">Over capacity</div><div class="vchipsrow warn">${v.over.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
    ${v.room.length ? `<div class="vsub">Has room</div><div class="vchipsrow">${v.room.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
    ${(v.mail || []).length ? `<div class="vsub">Important mail</div>${v.mail.map((m) => `<div class="vli"><span>✉</span><b dir="auto">${esc(m.subject || '(no subject)')}</b><em>${esc(m.from)}</em></div>`).join('')}` : ''}
    ${v.req ? `<div class="vsub">${v.req} request${v.req > 1 ? 's' : ''} waiting for you</div>` : ''}</article>`;
  return '';
}
// Today's meetings straight from the calendar (works for everyone, the head of PMO included).
// An email body that ends with the person's real Gmail signature; the app's own sign-off only when there is none.
// The model sometimes still signs off ("Best regards, Ahmed"): drop that, the real signature closes the mail.
function vNoSignOff(paras) {
  const me = cleanName((S.realMe || S.data.me || {}).name || '').toLowerCase();
  const out = paras.slice();
  while (out.length > 1) {
    const t = String(out[out.length - 1]).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/gi, ' ').trim();
    const low = t.toLowerCase();
    if (t.length < 140 && ((/^(best|kind|warm|many)?\s*(regards|wishes)\b|^(yours\s+)?sincerely|^cheers\b|^respectfully|^تحياتي|^مع (خالص|أطيب)|^وتقبل/i.test(t) || /^(thanks?|thank you|شكرا|شكرًا)( you)?( a lot| again| so much)?[,!.،]?(\s+[^\s.]+){0,3}$/i.test(t)) || (me && low.replace(/[^a-z\u0600-\u06ff ]/g, '').trim() === me))) out.pop(); else break;
  }
  return out;
}
async function vMailHtml(paras, greet) {
  paras = vNoSignOff(paras);
  let sig = '';
  if (!S.viewAs && window.pulse.gmailSignature) { try { sig = String(await window.pulse.gmailSignature() || '').trim(); } catch (e) { sig = ''; } }
  if (!sig) return letterHtml(greet ? [greet].concat(paras) : paras);
  const plain = sig.replace(/<[^>]+>/g, ' ');
  const close = /regards|thanks|thank you|cheers|best,|تحياتي|شكرا|شكرًا|مع خالص/i.test(plain) ? '' : '<p style="margin:18px 0 0">Best regards,</p>';
  return `<div style="font-family:Calibri,'Segoe UI',Arial,sans-serif;font-size:15px;line-height:1.6;color:#1F2523">${(greet ? [greet] : []).concat(paras).filter(Boolean).map((p) => `<p style="margin:0 0 13px">${p}</p>`).join('')}${close}</div><br><div class="gmail_signature" data-smartmail="gmail_signature">${sig}</div>`;
}

function vDay(x) { const y = vYmd(x); if (!y) return x || null; const d = new Date(y + 'T12:00:00'); return y + ' ' + d.toLocaleDateString('en-GB', { weekday: 'long' }); }
function vNowLocal() { const d = new Date(); return todayYmd() + ' ' + d.toLocaleDateString('en-GB', { weekday: 'long' }) + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' (Cairo)'; }
async function vTodayMeetings() { return vMemo('cal:' + todayYmd(), vTodayMeetings0); }
async function vTodayMeetings0() {
  const t0 = todayYmd(); let ev = (S.meet && S.meet.events) || [];
  if (!ev.length && window.pulse.calendar) {
    try { const a = new Date(); a.setHours(0, 0, 0, 0); const b = new Date(a); b.setDate(a.getDate() + 1); ev = (await window.pulse.calendar(a.toISOString(), b.toISOString())).events || []; } catch (e) { ev = []; }
  }
  return ev.filter((e) => ymd(new Date(e.start)) === t0).sort((x, y) => Date.parse(x.start) - Date.parse(y.start))
    .map((e) => ({ time: new Date(e.start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '–' + new Date(e.end).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), title: e.title }));
}

/* ---------- files: Word / Excel / PowerPoint / CSV / text, or a Google Docs / Sheets / Slides link ---------- */
async function vUnzip(buf, want) {
  const u8 = new Uint8Array(buf); const dv = new DataView(buf);
  let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not_a_zip');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = {}; const dec = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true); const size = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true); const xl = dv.getUint16(p + 30, true); const cl = dv.getUint16(p + 32, true); const off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (!want(name)) continue;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true); const raw = u8.subarray(start, start + size);
    out[name] = method === 0 ? dec.decode(raw) : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  return out;
}
const vXml = (x) => x.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
async function vFileText(name, buf) {
  const ext = String(name).toLowerCase().split('.').pop();
  if (ext === 'docx') { const f = await vUnzip(buf, (n) => n === 'word/document.xml'); return vXml((f['word/document.xml'] || '').replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, '\n')); }
  if (ext === 'pptx') { const f = await vUnzip(buf, (n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)); return Object.keys(f).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0])).map((k, i) => `--- Slide ${i + 1}\n` + vXml(f[k].replace(/<\/a:p>/g, '\n'))).join('\n'); }
  if (ext === 'xlsx') {
    const f = await vUnzip(buf, (n) => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
    const ss = ((f['xl/sharedStrings.xml'] || '').match(/<si>[\s\S]*?<\/si>/g) || []).map(vXml);
    const names = ((f['xl/workbook.xml'] || '').match(/<sheet [^>]*name="([^"]+)"/g) || []).map((m) => vXml(m.match(/name="([^"]+)"/)[1]));
    return Object.keys(f).filter((k) => /worksheets/.test(k)).sort((a, b) => Number(a.match(/(\d+)\.xml/)[1]) - Number(b.match(/(\d+)\.xml/)[1])).map((k, i) => {
      const rows = (f[k].match(/<row[\s\S]*?<\/row>/g) || []).slice(0, 400).map((r) => (r.match(/<c [^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []).map((c) => { const v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1]; const t = (c.match(/ t="(\w+)"/) || [])[1]; if (t === 's') return ss[Number(v)] || ''; if (t === 'inlineStr') return vXml((c.match(/<is>([\s\S]*?)<\/is>/) || [])[1] || ''); return v ? vXml(v) : ''; }).join(' | '));
      return `--- Sheet: ${names[i] || 'Sheet ' + (i + 1)}\n` + rows.join('\n');
    }).join('\n');
  }
  if (['csv', 'tsv', 'txt', 'md', 'json'].includes(ext)) return new TextDecoder().decode(buf);
  throw new Error('unsupported_file');
}
async function vSendDoc(name, text, ask) {
  const clean = String(text || '').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) { toast('The file looks empty'); return; }
  const cut = clean.length > 40000;
  VO.lines.push({ who: 'file', text: name + (cut ? ' · first part' : '') }); VO.cur = {}; vRender();
  if (!VO.ready) { await vStart(); if (!VO.ready) return; }
  vState('thinking');
  vSendText(`[The user shared a file: "${name}"${cut ? ' (long — only the first part is below)' : ''}. Content:\n${clean.slice(0, 40000)}\n]\n${ask ? 'They asked: ' + ask : 'Give your quick spoken take: what it is, what matters most, anything missing or risky, and offer next steps.'}`);
}
async function vShareFile(file) {
  if (file.size > 15 * 1024 * 1024) return toast('This file is too big (over 15 MB)');
  try { vSendDoc(file.name, await vFileText(file.name, await file.arrayBuffer())); }
  catch (e) { toast(/unsupported/.test(e.message) ? 'Word, Excel, PowerPoint, CSV or text files — or a Google Docs/Sheets link' : 'Could not read this file'); }
}
async function vShareLink(url, ask) {
  if (!window.pulse.driveRead) return toast('Update GIE Pulse to share links');
  const busy = { who: 'tool', text: 'بفتح الملف…' }; VO.lines.push(busy); vRender();
  try {
    const f = await withDrive(() => window.pulse.driveRead({ url }));
    VO.lines.splice(VO.lines.indexOf(busy), 1);
    if (f.text != null) return vSendDoc(f.name, f.text, ask);
    const bin = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
    const ext = /sheet|excel/.test(f.mime) ? '.xlsx' : /presentation|powerpoint/.test(f.mime) ? '.pptx' : /word/.test(f.mime) ? '.docx' : /csv/.test(f.mime) ? '.csv' : /text|json/.test(f.mime) ? '.txt' : '';
    vSendDoc(f.name, await vFileText(/\.\w+$/.test(f.name) ? f.name : f.name + ext, bin.buffer), ask);
  } catch (e) {
    const i = VO.lines.indexOf(busy); if (i >= 0) VO.lines.splice(i, 1); vRender();
    toast(/unsupported/.test(e.message) ? 'That file type can’t be read — share it as a Google Doc/Sheet' : 'Could not open the link — check you have access to it');
  }
}

// Gmail reading needs one extra "Allow" from people who signed in before this feature.
async function vWithGmail(fn) {
  try { return await fn(); }
  catch (e) {
    if (!/needs_gmail/.test(e.message || '')) throw e;
    const ok = await new Promise((res) => modal(`<h2>Let Pulse read your inbox</h2><p class="muted" style="margin:6px 0 0;line-height:1.6">To tell you which emails matter and who mentioned you in a Doc or Sheet, GIE Pulse needs to <b>read</b> your Gmail (it never deletes or changes anything). Google will ask you once.</p><p class="muted" dir="rtl" style="margin:6px 0 0">عشان يقولك أهم الإيميلات ومين عملك منشن، محتاج صلاحية قراءة Gmail بس — مش بيمسح ولا يغيّر حاجة. جوجل هتسألك مرة واحدة.</p>
      <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn link" type="button" data-close>Not now</button><button class="btn dark" type="button" id="goGmail">Continue</button></div>`, (dlg, close) => { modal.onClose = () => res(false); dlg.querySelector('#goGmail').onclick = () => { modal.onClose = null; close(); res(true); }; }));
    if (!ok) throw new Error('gmail_not_allowed_by_user');
    await window.pulse.auth.signIn();
    return fn();
  }
}

// Google Chat: find a space by the words the user said (default: PMO TEAM)
async function vChatSpace(words) {
  const def = (S.data.settings && S.data.settings.chatSpace) || CHAT_SPACE;
  const w = String(words || '').trim().toLowerCase();
  if (!w || /^(pmo( team)?|بي ام او( تيم)?|بي إم أو( تيم)?|الجروب|جروب التيم|التيم|جروب الشغل)$/.test(w)) return { name: def, title: 'PMO TEAM' };
  const all = await vWithChat(() => vChatSpaces());
  const named = all.filter((x) => x.title);
  const hit = named.find((x) => x.title.toLowerCase() === w) || named.find((x) => x.title.toLowerCase().includes(w)) || named.find((x) => w.split(/\s+/).every((p) => x.title.toLowerCase().includes(p)));
  if (hit) return hit;
  const email = vEmail(words);
  if (email) { // a direct message with a teammate: look in their recent DMs
    const dms = all.filter((x) => !x.title).sort((x, y) => Date.parse(y.last || 0) - Date.parse(x.last || 0)).slice(0, 15);
    for (const d of dms) { try { const r = await window.pulse.chatList({ space: d.name, hours: 24 * 14, max: 10 }); if (r.messages.some((m) => m.fromEmail === email)) return { name: d.name, title: 'DM · ' + cleanName((r.messages.find((m) => m.fromEmail === email) || {}).from || words) }; } catch (e) { /* skip */ } }
  }
  return { error: 'chat_space_not_found: ' + words, spaces: named.slice(0, 12).map((x) => x.title) };
}
async function vWithChat(fn) {
  try { return await fn(); }
  catch (e) {
    if (!/needs_chat/.test(e.message || '')) throw e;
    const ok = await new Promise((res) => modal(`<h2>Let Pulse read Google Chat</h2><p class="muted" style="margin:6px 0 0;line-height:1.6">To tell you what was said in your groups and who mentioned you, GIE Pulse needs to <b>read</b> your Google Chat. It only posts when you confirm. Google will ask you once.</p><p class="muted" dir="rtl" style="margin:6px 0 0">عشان يقولك إيه اللي اتقال في الجروبات ومين عملك منشن، محتاج صلاحية قراءة Google Chat. مش بيبعت حاجة غير بعد ما توافق. جوجل هتسألك مرة واحدة.</p>
      <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn link" type="button" data-close>Not now</button><button class="btn dark" type="button" id="goChat">Continue</button></div>`, (dlg, close) => { modal.onClose = () => res(false); dlg.querySelector('#goChat').onclick = () => { modal.onClose = null; close(); res(true); }; }));
    if (!ok) throw new Error('chat_not_allowed_by_user');
    await window.pulse.auth.signIn();
    return fn();
  }
}

// Recipients: a teammate, a typed email, then the people you email (recent recipients and Gmail contacts) — so managers outside the team work too.
async function vTo(list) {
  const out = [];
  for (const x of [].concat(list && list.length ? list : ['me']).filter(Boolean)) {
    const raw = String(x).trim();
    let e = vEmail(raw) || (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(raw) ? raw.toLowerCase() : '');
    if (!e) {
      const q = raw.toLowerCase().replace(/^(mr|mrs|ms|dr|eng)\.?\s+|^(م|د|أ)\/?\.?\s*|^(الباشمهندس|المهندس|الدكتور|أستاذ|استاذ|مستر)\s+/i, '');
      let found = (typeof localPeople === 'function' ? localPeople() : []).filter((p) => (p.name || '').toLowerCase().includes(q) || p.email.split('@')[0].includes(q.replace(/\s+/g, '.')));
      if (!found.length && window.pulse.contacts) { try { found = (await window.pulse.contacts(raw)) || []; } catch (err) { found = []; } }
      const uniq = [...new Map(found.map((p) => [p.email, p])).values()];
      if (uniq.length === 1) e = uniq[0].email;
      else if (uniq.length > 1) return { ask: 'Which ' + raw + '?', options: uniq.slice(0, 5).map((p) => (p.name ? p.name + ' <' + p.email + '>' : p.email)) };
      else return { error: 'unknown_recipient: ' + raw, hint: 'Ask for the email address, or the name as it is written in English in Gmail (e.g. Tarek).' };
    }
    if (!out.includes(e)) out.push(e);
  }
  return { list: out };
}
