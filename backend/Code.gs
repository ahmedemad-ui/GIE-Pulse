/**
 * GIE Pulse — backend (Google Apps Script Web App)
 * Deploy: Execute as "Me" (sheet owner) · Who has access: "Anyone".
 * Every request carries the user's Google ID token; this script verifies it,
 * looks the user up in the Users tab and enforces permissions here (not only in the UI).
 *
 * First run: set Script property CLIENT_ID (Desktop OAuth client id), then run setup() once.
 */

const ALLOWED_DOMAINS = ['gie.xyz', 'gie.ae', 'dsqr.xyz'];
const SUPER_ADMIN = 'ahmed.emad@gie.xyz';

const TABS = {
  Users: ['email', 'name', 'roles', 'bdShare', 'photo', 'lastSeen', 'hashtagsOff', 'active'],
  Projects: ['id', 'name', 'type', 'start', 'end', 'managers', 'teams', 'participants', 'partners', 'judges', 'active', 'parent'],
  Tasks: ['id', 'projectId', 'title', 'size', 'hours', 'assignee', 'createdBy', 'createdAt', 'due', 'status', 'actualHours', 'reason', 'note', 'doneAt', 'week'],
  TimeRequests: ['id', 'taskId', 'requester', 'kind', 'fromHours', 'toHours', 'reason', 'note', 'status', 'decidedBy', 'decidedAt', 'createdAt'],
  ExtraWork: ['id', 'email', 'type', 'hours', 'projectId', 'date', 'week'],
  Meetings: ['email', 'week', 'hours', 'count', 'recurringHours', 'syncedAt'],
  EstimateLog: ['taskId', 'from', 'to', 'by', 'reason', 'at'],
  Reports: ['id', 'scope', 'target', 'from', 'to', 'createdBy', 'createdAt'],
  Settings: ['key', 'value']
};

const DEFAULT_SETTINGS = {
  hoursPerDay: 8,
  workDays: 5,
  weekStartsOn: 0, // 0 = Sunday
  sizes: { easy: 1, medium: 3, hard: 6, veryLarge: 12 },
  reasonsLonger: ['Partner changes', 'Team delays', 'Technical issue', 'Task grew', 'Other'],
  reasonsNotDone: ['Waiting for reply', 'Other tasks', 'Need data', 'Postponed by PM', 'Other'],
  extraTypes: ['Call', 'Urgent', 'Other'],
  hashtags: {
    near: ['#الفنجان_قرب_يفيض', '#ركّز_يا_بطل'],
    over: ['#محتاج_قهوة_دبل', '#الإيميلات_بتجري_ورايا'],
    critical: ['#SOS_بس_بأدب', '#ارحموا_من_في_الأرض'],
    twoWeeks: ['#بقالي_أسبوعين_مشفتش_الشمس'],
    back: ['#رجعنا_نتنفس']
  },
  tagline: 'Every hour, accounted for.',
  alerts: { pmWhenOver: 100, headWhenOver: 120, headWhenWeeksOver: 2, headWhenPmOver: 100 },
  phases: {
    Prepare: [['Competition website', 'veryLarge'], ['Rules & judging guide', 'hard'], ['Registration forms', 'medium'], ['Partner & sponsor outreach', 'hard']],
    Execute: [['Weekly team follow-ups', 'hard'], ['Venue & logistics', 'veryLarge'], ['Judge briefing', 'medium']],
    Close: [['Budget plan reconciliation', 'hard'], ['Final report', 'hard'], ['Sponsor thank-you pack', 'easy']]
  }
};

const SEED_USERS = [
  ['ahmed.emad@gie.xyz', 'Ahmed Emad', 'superadmin,pm,coordinator', 0.25],
  ['mkatatny@gie.xyz', 'Mohamed El Katatny', 'head', 0],
  ['mohammad.essam@gie.xyz', 'Mohammad Essam', 'pm', 0.25],
  ['youssef.khater@gie.xyz', 'Youssef Khater', 'pm', 0.25],
  ['a.kader@gie.ae', 'Ahmad Abd El-Kader', 'pm', 0.25],
  ['mohamed.fahmy@gie.xyz', 'Mohamed Fahmy', 'pm', 0.25],
  ['esraa.elmaghraby@gie.xyz', 'Esraa Elmaghraby', 'pm,coordinator', 0.25],
  ['ali.hamed@gie.xyz', 'Ali Hamed', 'coordinator', 0],
  ['mohamed.hagag@gie.xyz', 'Mohamed Hagag', 'coordinator', 0],
  ['ziad.aboelsaoud@gie.xyz', 'Ziad Aboelsaoud', 'coordinator', 0],
  ['mohamed.sobhi@gie.xyz', 'Mohamed Sobhi', 'coordinator', 0]
];
const SUB_PROJECTS = { 'Ground Robotics': ['Minesweeper', 'Metal Monster'] };
const SEED_PROJECTS = [
  ['SeaPerch', 'Robotics', 'mohammad.essam@gie.xyz,ahmed.emad@gie.xyz'],
  ['Deep Tech', 'Deep tech', 'mohammad.essam@gie.xyz'],
  ['Ground Robotics', 'Robotics', 'mohammad.essam@gie.xyz,esraa.elmaghraby@gie.xyz'],
  ['Arab FinTech Challenge', 'FinTech', 'ahmed.emad@gie.xyz'],
  ['IoT', 'IoT', 'a.kader@gie.ae'],
  ['UAE Hackathon', 'Hackathon', 'youssef.khater@gie.xyz'],
  ['Fanny Mobtaker', 'Innovation', 'youssef.khater@gie.xyz'],
  ['Safe AI Cup', 'AI', 'mohamed.fahmy@gie.xyz']
];

/* ------------------------------------------------------------------ setup */

function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(TABS).forEach((name) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) { sh.appendRow(TABS[name]); sh.setFrozenRows(1); }
    else if (sh.getLastColumn() < TABS[name].length) sh.getRange(1, 1, 1, TABS[name].length).setValues([TABS[name]]); // new columns
    sh.getRange(1, 1, sh.getMaxRows(), TABS[name].length).setNumberFormat('@'); // keep dates/weeks as plain text
  });
  const users = ss.getSheetByName('Users');
  if (users.getLastRow() === 1) SEED_USERS.forEach((u) => users.appendRow([u[0], u[1], u[2], u[3], '', '', false, true]));
  const projects = ss.getSheetByName('Projects');
  if (projects.getLastRow() === 1) SEED_PROJECTS.forEach((p) => projects.appendRow([uid_(), p[0], p[1], '', '', p[2], '', '', '', '', true]));
  // sub-projects (tracks), e.g. Ground Robotics -> Minesweeper / Metal Monster
  const plist = rows_('Projects');
  Object.keys(SUB_PROJECTS).forEach((parentName) => {
    const parent = plist.find((x) => x.name === parentName);
    if (!parent) return;
    SUB_PROJECTS[parentName].forEach((n) => {
      if (plist.some((x) => x.name === n)) return;
      append_('Projects', { id: uid_(), name: n, type: parent.type, managers: parent.managers, active: true, parent: parent.id });
    });
  });
  const settings = ss.getSheetByName('Settings');
  if (settings.getLastRow() === 1) Object.keys(DEFAULT_SETTINGS).forEach((k) => settings.appendRow([k, JSON.stringify(DEFAULT_SETTINGS[k])]));
}

/* ------------------------------------------------------------------ http */

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const who = verify_(body.idToken);
    const user = getUser_(who.email, who);
    const fn = ACTIONS[body.action];
    if (!fn) throw new Error('unknown_action');
    const data = fn(user, body.payload || {});
    return json_({ ok: true, data });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}
function doGet() { return json_({ ok: true, app: 'GIE Pulse backend' }); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function verify_(idToken) {
  if (!idToken) throw new Error('no_token');
  const cache = CacheService.getScriptCache();
  const key = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken)).slice(0, 40);
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('bad_token');
  const t = JSON.parse(res.getContentText());
  const clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  if (!clientId || t.aud !== clientId) throw new Error('wrong_audience');
  if (String(t.email_verified) !== 'true') throw new Error('email_not_verified');
  const domain = String(t.email).split('@')[1].toLowerCase();
  if (ALLOWED_DOMAINS.indexOf(domain) < 0) throw new Error('domain_not_allowed');
  const out = { email: String(t.email).toLowerCase(), name: t.name || '', picture: t.picture || '' };
  cache.put(key, JSON.stringify(out), 300);
  return out;
}

/* ------------------------------------------------------------------ sheet helpers */

function sheet_(name) { return SpreadsheetApp.getActive().getSheetByName(name); }
function rows_(name) {
  const sh = sheet_(name); const v = sh.getDataRange().getValues(); const head = v.shift();
  return v.map((r, i) => { const o = { _row: i + 2 }; head.forEach((h, j) => { o[h] = norm_(h, r[j]); }); return o; });
}
// Sheets turns '71789433' into a number and '2026-11-29' into a Date on append, whatever the format.
// Normalise back so ids/weeks always compare as text.
const ID_KEYS = ['id', 'projectId', 'taskId', 'parent'];
const DAY_KEYS = ['week', 'start', 'end', 'due'];
function norm_(key, v) {
  if (v instanceof Date) return DAY_KEYS.indexOf(key) >= 0 ? Utilities.formatDate(v, 'Africa/Cairo', 'yyyy-MM-dd') : v.toISOString();
  if (ID_KEYS.indexOf(key) >= 0 && v !== '' && v !== null) return String(v);
  return v;
}
function append_(name, obj) {
  // leading apostrophe keeps ids/dates as plain text in the sheet
  sheet_(name).appendRow(TABS[name].map((h) => { const v = obj[h]; if (v === undefined) return ''; return (typeof v === 'string' && (ID_KEYS.indexOf(h) >= 0 || DAY_KEYS.indexOf(h) >= 0) && v) ? "'" + v : v; }));
  return obj;
}
function update_(name, row, obj) {
  const sh = sheet_(name);
  TABS[name].forEach((h, j) => { if (obj[h] === undefined) return; const v = obj[h]; sh.getRange(row, j + 1).setValue((typeof v === 'string' && (ID_KEYS.indexOf(h) >= 0 || DAY_KEYS.indexOf(h) >= 0) && v) ? "'" + v : v); });
}
function uid_() { return 'x' + Utilities.getUuid().replace(/-/g, '').slice(0, 9); } // always has a letter
function settings_() {
  const s = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  rows_('Settings').forEach((r) => { try { s[r.key] = JSON.parse(r.value); } catch (e) { s[r.key] = r.value; } });
  s.tagline = DEFAULT_SETTINGS.tagline;
  return s;
}

function getUser_(email, who) {
  const list = rows_('Users');
  let u = list.find((r) => String(r.email).toLowerCase() === email);
  if (!u) { // first sign-in: coordinator by default
    u = append_('Users', { email, name: who.name, roles: email === SUPER_ADMIN ? 'superadmin,pm,coordinator' : 'coordinator', bdShare: 0, photo: who.picture, lastSeen: '', hashtagsOff: false, active: true });
    u._row = sheet_('Users').getLastRow();
  } else if (who.picture && u.photo !== who.picture) {
    update_('Users', u._row, { photo: who.picture }); u.photo = who.picture;
  }
  u.roleList = String(u.roles).split(',').map((s) => s.trim()).filter(String);
  if (email === SUPER_ADMIN && u.roleList.indexOf('superadmin') < 0) u.roleList.push('superadmin');
  u.is = (r) => u.roleList.indexOf(r) >= 0 || (r !== 'superadmin' && u.roleList.indexOf('superadmin') >= 0);
  u.email = email;
  return u;
}
function myProjects_(user) {
  const all = rows_('Projects').filter((p) => p.active !== false && String(p.active).toUpperCase() !== 'FALSE');
  if (user.is('head') || user.is('superadmin')) return all;
  return all.filter((p) => String(p.managers).toLowerCase().split(',').map((s) => s.trim()).indexOf(user.email) >= 0);
}
function canManageProject_(user, projectId) {
  return myProjects_(user).some((p) => p.id === projectId);
}

/* ------------------------------------------------------------------ dates & load */

function weekStart_(d, s) {
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  const diff = (x.getDay() - (s.weekStartsOn || 0) + 7) % 7; x.setDate(x.getDate() - diff);
  return Utilities.formatDate(x, 'Africa/Cairo', 'yyyy-MM-dd');
}
function lastWeeks_(n, s) {
  const out = []; const d = new Date();
  for (let i = n - 1; i >= 0; i--) { const x = new Date(d); x.setDate(d.getDate() - i * 7); out.push(weekStart_(x, s)); }
  return out;
}
function summary_(email, week, ctx) {
  const s = ctx.settings; const cap = s.hoursPerDay * s.workDays;
  const byProject = {};
  let tasks = 0;
  ctx.tasks.forEach((t) => {
    if (String(t.assignee).toLowerCase() !== email || t.week !== week) return;
    if (t.status !== 'done' && t.status !== 'longer') return;
    const h = Number(t.actualHours || t.hours) || 0; tasks += h;
    byProject[t.projectId] = (byProject[t.projectId] || 0) + h;
  });
  let extra = 0;
  ctx.extra.forEach((x) => { if (String(x.email).toLowerCase() === email && x.week === week) { extra += Number(x.hours) || 0; if (x.projectId) byProject[x.projectId] = (byProject[x.projectId] || 0) + (Number(x.hours) || 0); } });
  const m = ctx.meetings.find((r) => String(r.email).toLowerCase() === email && r.week === week);
  const meetings = m ? Number(m.hours) || 0 : 0;
  const u = ctx.users.find((r) => String(r.email).toLowerCase() === email) || {};
  const bd = Math.round((Number(u.bdShare) || 0) * cap * 10) / 10;
  const total = Math.round((tasks + extra + meetings + bd) * 10) / 10;
  return { week, capacity: cap, tasks, extra, meetings, bd, total, pct: Math.round(total / cap * 100), byProject };
}
function context_() {
  return { settings: settings_(), tasks: rows_('Tasks'), extra: rows_('ExtraWork'), meetings: rows_('Meetings'), users: rows_('Users') };
}

/* ------------------------------------------------------------------ actions */

const ACTIONS = {
  load(user) {
    const ctx = context_(); const s = ctx.settings; const week = weekStart_(new Date(), s);
    const projects = rows_('Projects').filter((p) => p.active !== false && String(p.active).toUpperCase() !== 'FALSE');
    const mine = myProjects_(user).map((p) => p.id);
    const myTasks = ctx.tasks.filter((t) => String(t.assignee).toLowerCase() === user.email && (t.status === 'open' || t.status === 'notdone' || t.week === week));
    const managed = ctx.tasks.filter((t) => mine.indexOf(t.projectId) >= 0);
    const reqs = rows_('TimeRequests').filter((r) => r.status === 'pending' && managed.some((t) => t.id === r.taskId));
    const myReqs = rows_('TimeRequests').filter((r) => String(r.requester).toLowerCase() === user.email && r.status === 'pending');
    const newTasks = myTasks.filter((t) => t.status === 'open' && (!user.lastSeen || new Date(t.createdAt) > new Date(user.lastSeen)));
    return {
      me: { email: user.email, name: user.name, roles: user.roleList, photo: user.photo, bdShare: Number(user.bdShare) || 0, hashtagsOff: user.hashtagsOff === true || String(user.hashtagsOff).toUpperCase() === 'TRUE' },
      settings: s, week, projects, managedProjectIds: mine,
      users: ctx.users.filter((u) => u.active !== false && String(u.active).toUpperCase() !== 'FALSE').map((u) => ({ email: u.email, name: u.name, roles: String(u.roles).split(',').map((x) => x.trim()), photo: u.photo })),
      myTasks, managedTasks: managed.filter((t) => t.status !== 'done' || t.week === week), pendingRequests: reqs, myRequests: myReqs,
      mySummary: summary_(user.email, week, ctx),
      myHistory: lastWeeks_(4, s).map((w) => summary_(user.email, w, ctx).pct),
      newTasks
    };
  },

  markSeen(user) { update_('Users', user._row, { lastSeen: new Date().toISOString() }); return true; },

  createProject(user, p) {
    if (!(user.is('pm') || user.is('head'))) throw new Error('not_allowed');
    const managers = user.is('head') && p.managers ? p.managers : user.email;
    return append_('Projects', { id: uid_(), name: p.name, type: p.type, start: p.start, end: p.end, managers, teams: p.teams, participants: p.participants, partners: p.partners, judges: p.judges, active: true });
  },

  createTask(user, t) {
    if (!canManageProject_(user, t.projectId)) throw new Error('not_your_project');
    const s = settings_();
    const hours = Number(t.hours) || s.sizes[t.size] || 3;
    const task = append_('Tasks', { id: uid_(), projectId: t.projectId, title: t.title, size: t.size, hours, assignee: String(t.assignee).toLowerCase(), createdBy: user.email, createdAt: new Date().toISOString(), due: t.due || '', status: 'open', actualHours: '', reason: '', note: '', doneAt: '', week: '' });
    if (t.estimateReason) append_('EstimateLog', { taskId: task.id, from: s.sizes[t.size], to: hours, by: user.email, reason: t.estimateReason, at: new Date().toISOString() });
    return task;
  },

  setTaskStatus(user, p) {
    const t = rows_('Tasks').find((r) => r.id === p.taskId);
    if (!t) throw new Error('task_not_found');
    const own = String(t.assignee).toLowerCase() === user.email;
    if (!own && !canManageProject_(user, t.projectId)) throw new Error('not_allowed');
    const s = settings_(); const now = new Date();
    if (p.status === 'done') update_('Tasks', t._row, { status: 'done', actualHours: t.hours, doneAt: now.toISOString(), week: weekStart_(now, s) });
    else if (p.status === 'longer') {
      const to = Number(t.hours) + Number(p.extraHours || 0);
      update_('Tasks', t._row, { status: 'longer', actualHours: t.hours, reason: p.reason, note: p.note || '', doneAt: now.toISOString(), week: weekStart_(now, s) });
      append_('TimeRequests', { id: uid_(), taskId: t.id, requester: user.email, kind: 'longer', fromHours: t.hours, toHours: to, reason: p.reason, note: p.note || '', status: 'pending', createdAt: now.toISOString() });
    } else if (p.status === 'notdone') update_('Tasks', t._row, { status: 'notdone', reason: p.reason, note: p.note || '' });
    else if (p.status === 'open') update_('Tasks', t._row, { status: 'open', reason: '', note: '', week: '', doneAt: '' });
    return true;
  },

  requestTimeChange(user, p) {
    const t = rows_('Tasks').find((r) => r.id === p.taskId);
    if (!t || String(t.assignee).toLowerCase() !== user.email) throw new Error('not_allowed');
    return append_('TimeRequests', { id: uid_(), taskId: t.id, requester: user.email, kind: 'low', fromHours: t.hours, toHours: Number(p.toHours), reason: p.reason || '', note: p.note || '', status: 'pending', createdAt: new Date().toISOString() });
  },

  decideTimeChange(user, p) {
    const r = rows_('TimeRequests').find((x) => x.id === p.requestId);
    if (!r) throw new Error('request_not_found');
    const t = rows_('Tasks').find((x) => x.id === r.taskId);
    if (!canManageProject_(user, t.projectId)) throw new Error('not_your_project');
    const to = p.decision === 'edit' ? Number(p.hours) : Number(r.toHours);
    update_('TimeRequests', r._row, { status: p.decision === 'reject' ? 'rejected' : p.decision === 'edit' ? 'edited' : 'approved', decidedBy: user.email, decidedAt: new Date().toISOString(), toHours: to });
    if (p.decision !== 'reject') {
      if (r.kind === 'longer') update_('Tasks', t._row, { actualHours: to });
      else update_('Tasks', t._row, { hours: to });
      append_('EstimateLog', { taskId: t.id, from: r.fromHours, to, by: user.email, reason: r.reason, at: new Date().toISOString() });
    }
    return true;
  },

  logExtraWork(user, p) {
    const s = settings_(); const now = new Date();
    return append_('ExtraWork', { id: uid_(), email: user.email, type: p.type, hours: Number(p.hours), projectId: p.projectId || '', date: now.toISOString(), week: weekStart_(now, s) });
  },

  // Calendar: the app sends only totals (time + duration), never titles or attendees.
  syncMeetings(user, p) {
    const list = rows_('Meetings');
    const r = list.find((x) => String(x.email).toLowerCase() === user.email && x.week === p.week);
    const obj = { email: user.email, week: p.week, hours: Number(p.hours), count: Number(p.count), recurringHours: Number(p.recurringHours || 0), syncedAt: new Date().toISOString() };
    if (r) update_('Meetings', r._row, obj); else append_('Meetings', obj);
    return true;
  },

  getDashboard(user, p) {
    if (!(user.is('pm') || user.is('head'))) throw new Error('not_allowed');
    const ctx = context_(); const s = ctx.settings;
    const weeks = lastWeeks_(Number(p.weeks) || 4, s);
    const projects = rows_('Projects');
    const mine = myProjects_(user).map((x) => x.id);
    const full = user.is('head') || user.is('superadmin');
    const people = ctx.users.filter((u) => u.active !== false && String(u.active).toUpperCase() !== 'FALSE' && !/^head$/.test(String(u.roles).trim())).map((u) => {
      const email = String(u.email).toLowerCase();
      const hist = weeks.map((w) => summary_(email, w, ctx));
      const now = hist[hist.length - 1];
      const byProject = Object.keys(now.byProject).map((id) => {
        const pr = projects.find((x) => x.id === id) || {};
        const visible = full || mine.indexOf(id) >= 0;
        return { projectId: id, name: visible ? pr.name : 'Other projects', hours: now.byProject[id], mine: mine.indexOf(id) >= 0 };
      });
      return { email, name: u.name, roles: String(u.roles).split(',').map((x) => x.trim()), photo: u.photo, bdShare: Number(u.bdShare) || 0, hashtagsOff: String(u.hashtagsOff).toUpperCase() === 'TRUE', weeks: hist.map((h) => ({ week: h.week, total: h.total, pct: h.pct, meetings: h.meetings, bd: h.bd, extra: h.extra, tasks: h.tasks })), byProject };
    });
    const out = { weeks, people, settings: s };
    if (full) {
      const reasons = {};
      ctx.tasks.forEach((t) => { if (t.status === 'longer' && weeks.indexOf(t.week) >= 0) reasons[t.reason] = (reasons[t.reason] || 0) + 1; });
      const done = ctx.tasks.filter((t) => (t.status === 'done' || t.status === 'longer') && weeks.indexOf(t.week) >= 0).length;
      const longer = ctx.tasks.filter((t) => t.status === 'longer' && weeks.indexOf(t.week) >= 0).length;
      const projHours = {};
      ctx.tasks.forEach((t) => { if ((t.status === 'done' || t.status === 'longer') && t.week === weeks[weeks.length - 1]) projHours[t.projectId] = (projHours[t.projectId] || 0) + (Number(t.actualHours || t.hours) || 0); });
      out.reasons = reasons; out.longerShare = done ? Math.round(longer / done * 100) : 0;
      out.projects = projects.map((x) => ({ id: x.id, name: x.name, start: x.start, end: x.end, hours: projHours[x.id] || 0 }));
    }
    return out;
  },

  reportData(user, p) {
    if (!(user.is('pm') || user.is('head'))) throw new Error('not_allowed');
    const dash = ACTIONS.getDashboard(user, { weeks: p.weeks || 2 });
    const ctx = context_();
    const weeks = dash.weeks;
    let people = dash.people;
    if (p.scope === 'person') people = people.filter((x) => x.email === String(p.target).toLowerCase());
    if (p.scope === 'managers') people = people.filter((x) => x.roles.indexOf('pm') >= 0);
    if (p.scope === 'coordinators') people = people.filter((x) => x.roles.indexOf('coordinator') >= 0);
    const emails = people.map((x) => x.email);
    const tasks = ctx.tasks.filter((t) => emails.indexOf(String(t.assignee).toLowerCase()) >= 0 && (weeks.indexOf(t.week) >= 0 || t.status === 'notdone' || t.status === 'open'));
    append_('Reports', { id: uid_(), scope: p.scope, target: p.target || '', from: weeks[0], to: weeks[weeks.length - 1], createdBy: user.email, createdAt: new Date().toISOString() });
    return { weeks, people, tasks, projects: rows_('Projects').map((x) => ({ id: x.id, name: x.name, teams: x.teams, partners: x.partners, parent: x.parent || '' })), reasons: dash.reasons || {}, longerShare: dash.longerShare || 0 };
  },

  setRole(user, p) {
    if (!(user.is('superadmin') || user.is('head'))) throw new Error('not_allowed');
    const u = rows_('Users').find((r) => String(r.email).toLowerCase() === String(p.email).toLowerCase());
    if (!u) throw new Error('user_not_found');
    update_('Users', u._row, { roles: p.roles, bdShare: p.bdShare !== undefined ? p.bdShare : u.bdShare });
    return true;
  },

  setHashtagsOff(user, p) { update_('Users', user._row, { hashtagsOff: !!p.off }); return true; }
};
