'use strict';
/* GIE Pulse — emails and email-address suggestions.
   Every email reads like a person wrote it: "Dear …", a few clear sentences, a signature,
   and a one-page PDF attached where a record helps (requests, notices, reports). */

const HONORIFIC = { 'mkatatny@gie.xyz': 'Mr.' };
const cleanName = (n) => String(n || '').replace(/\s*\(demo\)\s*/i, '').trim();
const firstName = (n) => cleanName(n).split(' ')[0] || '';
const roleTitle = (p) => (p && p.title) || (p && p.roles && p.roles.includes('head') && !p.roles.includes('pm') ? 'Head of PMO' : p && p.roles && p.roles.includes('pm') ? (p.roles.includes('coordinator') ? 'Project manager + coordinator' : 'Project manager') : 'Coordinator');
function fmtLong(s) { if (!s) return ''; const d = new Date(String(s).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? String(s) : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
function fmtDay(s) { if (!s) return ''; const d = new Date(String(s).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? String(s) : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); }
const plural = (n, one, many) => n + ' ' + (Number(n) === 1 ? one : (many || one + 's'));
const hoursTxt = (h) => { const n = Number(h); return (n === 1 ? 'one hour' : (Number.isInteger(n) ? n : r1(n)) + ' hours'); };

// Name for an address: people in the app, then contacts we've seen, then the address itself ("john.smith" -> "John")
function nameForEmail(email) {
  const e = String(email || '').trim().toLowerCase(); if (!e) return '';
  const u = (S.data && S.data.users || []).find((x) => String(x.email).toLowerCase() === e); if (u) return cleanName(u.name);
  const k = (S.known || {})[e]; if (k) return k;
  const local = e.split('@')[0].split(/[._-]/)[0];
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : e;
}
function dear(emails) {
  const list = [].concat(emails).map((x) => String(x || '').trim()).filter(Boolean);
  if (!list.length || list.length > 2) return 'Dear all,';
  const names = list.map((e) => { const h = HONORIFIC[e.toLowerCase()]; const f = firstName(nameForEmail(e)); return h ? h + ' ' + f : f; });
  return 'Dear ' + names.join(' and ') + ',';
}
function letterHtml(paragraphs, signer) {
  const me = signer || (S.realMe && !S.viewAs ? S.realMe : S.data.me);
  return `<div style="font-family:Calibri,'Segoe UI',Arial,sans-serif;font-size:15px;line-height:1.6;color:#1F2523">${paragraphs.filter(Boolean).map((p) => `<p style="margin:0 0 13px">${p}</p>`).join('')}
    <p style="margin:18px 0 0">Best regards,<br>${esc(cleanName(me.name))}<br><span style="color:#6B7370">${esc(me.superTitle || roleTitle(me))}, PMO · GIE</span></p></div>`;
}

// One-page record in the GIE Pulse style, attached to request / notice emails.
function recordHtml({ title, subtitle, status, rows, statement, signatures }) {
  const st = status ? `<span style="display:inline-block;padding:4px 12px;border-radius:999px;font-weight:600;font-size:11px;letter-spacing:.08em;${status[1]}">${esc(status[0])}</span>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:"Segoe UI",Arial,sans-serif;color:#14201E;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .top{background:#0E1817;color:#EEF1E9;padding:26px 46px}.brand{font:600 12px Bahnschrift,Arial,sans-serif;letter-spacing:.18em;color:#C9F26A}
    h1{margin:16px 0 2px;font:600 28px Bahnschrift,Arial,sans-serif}.sub{color:#93A19C;font-size:12.5px}
    .in{padding:28px 46px}table{width:100%;border-collapse:collapse;font-size:13.5px;margin:14px 0 22px}td{padding:10px 0;border-bottom:1px solid #E8E6DF;vertical-align:top}td:first-child{width:38%;color:#6E7874}
    .st{font-size:13.5px;line-height:1.7;background:#F4F2EB;border-radius:10px;padding:14px 18px}
    .sig{display:flex;gap:40px;margin-top:56px}.sig div{flex:1;border-top:1px solid #14201E;padding-top:6px;font-size:12px;color:#3F4B48}.sig b{display:block;color:#14201E;font-size:13px}
    .foot{position:fixed;bottom:0;left:0;right:0;padding:12px 46px;border-top:1px solid #E5E3DB;font-size:10.5px;color:#6E7874;display:flex;justify-content:space-between}</style></head><body>
    <div class="top"><div class="brand">GIE · PMO</div><h1>${esc(title)}</h1><div class="sub">${esc(subtitle || '')}</div></div>
    <div class="in">${st}<table>${rows.filter(Boolean).map(([k, v]) => `<tr><td>${esc(k)}</td><td dir="auto"><b style="font-weight:600">${esc(String(v))}</b></td></tr>`).join('')}</table>
    ${statement ? `<div class="st">${statement}</div>` : ''}
    <div class="sig">${(signatures || []).map(([k, v]) => `<div><b>${esc(v || '')}</b>${esc(k)}</div>`).join('')}</div></div>
    <div class="foot"><span>Prepared with GIE Pulse · ${esc(fmtLong(todayYmd()))}</span><span>GIE PULSE</span></div></body></html>`;
}
async function pdfBase64(html) { const r = await window.pulse.reportPdf({ html, action: 'base64' }); return r && r.base64; }

// All email goes through here. In "View as" (demo) nothing reaches real people: a marked test copy comes to you instead.
async function sendMail(msg) {
  let m = msg;
  if (S.viewAs) {
    const would = [msg.to, msg.cc].filter(Boolean).join(', ');
    m = Object.assign({}, msg, { to: S.realMe.email, cc: '', threadId: '', inReplyTo: '', references: '', subject: '[Test] ' + msg.subject,
      html: `<div style="font:13px 'Segoe UI',Arial,sans-serif;background:#FFF6D6;border:1px solid #F0D58A;border-radius:8px;padding:9px 13px;margin-bottom:16px;color:#5C4800">Test copy from the demo view (${esc(cleanName(userBy(S.viewAs).name))}). In real use this email goes to <b>${esc(would)}</b>.</div>` + msg.html });
  }
  await window.pulse.sendReport(m);
  rememberRecipients([msg.to, msg.cc].join(','));
  return true;
}

/* ---------- email suggestions while typing (like Gmail) ---------- */
function rememberRecipients(str) {
  const list = String(str || '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => /@/.test(x));
  if (!list.length) return;
  try { const old = JSON.parse(localStorage.getItem('gp_recent_mail') || '[]'); localStorage.setItem('gp_recent_mail', JSON.stringify([...new Set(list.concat(old))].slice(0, 40))); } catch (e) { /* ignore */ }
}
function localPeople() {
  const out = []; const seen = new Set();
  const add = (email, name) => { const e = String(email || '').toLowerCase(); if (!e || seen.has(e)) return; seen.add(e); out.push({ email: e, name: name || '' }); };
  try { JSON.parse(localStorage.getItem('gp_recent_mail') || '[]').forEach((e) => add(e, (S.known || {})[e] || '')); } catch (e) { /* ignore */ }
  Object.keys(S.known || {}).forEach((e) => add(e, S.known[e]));
  (S.data.users || []).forEach((u) => add(u.email, cleanName(u.name)));
  return out;
}
function emailSuggest(input, onChange) {
  const wrap = document.createElement('div'); wrap.className = 'suggest';
  input.parentNode.insertBefore(wrap, input); wrap.appendChild(input);
  const pop = document.createElement('div'); pop.className = 'suggestpop'; pop.hidden = true; pop.setAttribute('role', 'listbox'); wrap.appendChild(pop);
  input.setAttribute('autocomplete', 'off'); input.setAttribute('spellcheck', 'false');
  let items = []; let sel = 0; let seq = 0;
  const token = () => { const v = input.value; const i = v.lastIndexOf(','); return v.slice(i + 1).trim().toLowerCase(); };
  const already = () => input.value.split(',').slice(0, -1).map((x) => x.trim().toLowerCase());
  const match = (p, q) => p.email.startsWith(q) || p.email.split('@')[0].split(/[._-]/).some((w) => w.startsWith(q)) || String(p.name).toLowerCase().split(' ').some((w) => w.startsWith(q)) || String(p.name).toLowerCase().startsWith(q);
  const draw = (extra) => {
    const q = token();
    if (!q) { pop.hidden = true; items = []; return; }
    const taken = already();
    const seen = new Set(); items = [];
    localPeople().concat(extra || []).forEach((p) => { if (!seen.has(p.email) && !taken.includes(p.email) && match(p, q)) { seen.add(p.email); items.push(p); } });
    items = items.slice(0, 8); if (sel >= items.length) sel = 0;
    const foot = S.contactsNeedConsent ? '<button type="button" class="sgfoot" data-consent>Show my Gmail contacts here too · <b>Connect</b></button>' : '';
    if (!items.length && !foot) { pop.hidden = true; return; }
    pop.innerHTML = items.map((p, i) => { const nm = p.name || nameForEmail(p.email); return `<button type="button" class="sgitem${i === sel ? ' on' : ''}" data-i="${i}" role="option"><span class="avatar sm">${esc(nm.split(' ').map((x) => x[0]).slice(0, 2).join('').toUpperCase())}</span><span class="sgtxt"><b>${esc(nm)}</b><small>${esc(p.email)}</small></span></button>`; }).join('') + foot;
    pop.hidden = false;
    pop.querySelectorAll('[data-i]').forEach((b) => (b.onmousedown = (e) => { e.preventDefault(); pick(items[Number(b.dataset.i)]); }));
    const c = pop.querySelector('[data-consent]'); if (c) c.onmousedown = async (e) => { e.preventDefault(); pop.hidden = true; try { await window.pulse.auth.signIn(); S.contactsNeedConsent = false; toast('Gmail contacts connected'); input.focus(); lookup(); } catch (err) { toast('Not connected'); } };
  };
  const pick = (p) => {
    if (!p) return;
    const parts = input.value.split(','); parts[parts.length - 1] = ' ' + p.email;
    input.value = parts.map((x) => x.trim()).filter(Boolean).join(', ') + ', ';
    if (p.name) (S.known = S.known || {})[p.email] = p.name;
    pop.hidden = true; sel = 0; onChange && onChange(input.value); input.focus();
  };
  const lookup = () => {
    const q = token(); const my = ++seq;
    draw();
    if (!q || !window.pulse.contacts) return;
    S.contactHits = S.contactHits || {};
    if (S.contactHits[q]) return draw(S.contactHits[q]);
    clearTimeout(lookup.t);
    lookup.t = setTimeout(() => window.pulse.contacts(q).then((r) => {
      S.contactHits[q] = r || []; (r || []).forEach((p) => { if (p.name) (S.known = S.known || {})[p.email] = p.name; });
      if (my === seq) draw(r);
    }).catch((e) => { if (/needs_contacts/.test(e.message || '')) { S.contactsNeedConsent = true; if (my === seq) draw(); } }), 120);
  };
  input.addEventListener('input', () => { sel = 0; lookup(); onChange && onChange(input.value); });
  input.addEventListener('focus', () => { if (token()) lookup(); });
  input.addEventListener('blur', () => setTimeout(() => { pop.hidden = true; }, 150));
  input.addEventListener('keydown', (e) => {
    if (pop.hidden || !items.length) return;
    if (e.key === 'ArrowDown') { sel = (sel + 1) % items.length; draw(S.contactHits && S.contactHits[token()]); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = (sel - 1 + items.length) % items.length; draw(S.contactHits && S.contactHits[token()]); e.preventDefault(); }
    else if (e.key === 'Enter' || e.key === 'Tab') { pick(items[sel]); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === 'Escape') { pop.hidden = true; e.stopPropagation(); }
  });
  // warm Google's contact search once, so the first letter already answers
  if (window.pulse.contacts && !S.contactsWarm) { S.contactsWarm = true; window.pulse.contacts('').catch((e) => { if (/needs_contacts/.test(e.message || '')) S.contactsNeedConsent = true; }); }
}
