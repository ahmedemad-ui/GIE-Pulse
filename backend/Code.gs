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
  Users: ['email', 'name', 'roles', 'bdShare', 'photo', 'lastSeen', 'hashtagsOff', 'active', 'title'],
  Projects: ['id', 'name', 'type', 'start', 'end', 'managers', 'teams', 'participants', 'partners', 'judges', 'active', 'parent'],
  Tasks: ['id', 'projectId', 'title', 'size', 'hours', 'assignee', 'createdBy', 'createdAt', 'due', 'status', 'actualHours', 'reason', 'note', 'doneAt', 'week', 'desc', 'attachments', 'priority', 'pack', 'packWeek', 'taskDate'],
  TimeRequests: ['id', 'taskId', 'requester', 'kind', 'fromHours', 'toHours', 'reason', 'note', 'status', 'decidedBy', 'decidedAt', 'createdAt'],
  ExtraWork: ['id', 'email', 'type', 'hours', 'projectId', 'date', 'week'],
  Meetings: ['email', 'week', 'hours', 'count', 'recurringHours', 'syncedAt'],
  EstimateLog: ['taskId', 'from', 'to', 'by', 'reason', 'at'],
  Reports: ['id', 'scope', 'target', 'from', 'to', 'createdBy', 'createdAt'],
  Leaves: ['id', 'email', 'type', 'start', 'end', 'days', 'reason', 'otDate', 'otApprover', 'projectId', 'late', 'status', 'decidedBy', 'decidedAt', 'note', 'createdAt', 'confirmedAt'],
  Notifications: ['id', 'email', 'title', 'body', 'kind', 'refId', 'createdAt', 'read'],
  // extra hours a person worked (logged by them, approved by the head of PMO) -> a balance they can take back as overtime leave
  ExtraHours: ['id', 'email', 'workDate', 'hours', 'reason', 'projectId', 'status', 'decidedBy', 'decidedAt', 'note', 'createdAt', 'leaveId'],
  // Check in / Check out times (the "timer"). A work day runs 3 AM to 3 AM Cairo; extra = check in at 6 PM or later.
  CheckIns: ['id', 'email', 'workDate', 'inAt', 'outAt', 'extra', 'projects', 'createdAt', 'overtime'],
  PushTokens: ['email', 'kind', 'token', 'updatedAt'],
  VoiceSamples: ['email', 'mime', 'audio', 'updatedAt', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6'],
  MeetingsLog: ['id', 'title', 'projectId', 'recordedBy', 'recordedAt', 'attendees', 'guests', 'summary', 'decisions', 'statusUpdates', 'actionItems', 'guestCommitments'],
  // My projects + Evaluation (HR & Time off): the written story of a person's quarter, one row per person and quarter
  Records: ['email', 'quarter', 'hash', 'ai', 'edited', 'updatedAt'],
  Settings: ['key', 'value']
};

const DEFAULT_SETTINGS = {
  hoursPerDay: 8,
  workDays: 5,
  weekStartsOn: 0, // 0 = Sunday
  sizes: { easy: 1, medium: 3, hard: 6, veryLarge: 10, grandDay: 16 }, // grandDay = the event day itself
  reasonsLonger: ['Partner changes', 'Team delays', 'Technical issue', 'Task grew', 'Other'],
  reasonsNotDone: ['Waiting for reply', 'Other tasks', 'Need data', 'Postponed by PM', 'Other'],
  extraTypes: ['Call', 'Urgent', 'Other'],
  hashtags: {
    near: ['#الفنجان_قرب_يفيض', '#ركّز_يا_بطل'],
    over: ['#محتاج_قهوة_دبل', '#الإيميلات_بتجري_ورايا'],
    critical: ['#SOS_بس_بأدب', '#ارحموا_من_في_الأرض'],
    twoWeeks: ['#بقالي_أسبوعين_مشفتش_الشمس'],
    back: ['#رجعنا_نتنفس'],
    chill: ['#في_الرايق']
  },
  tagline: 'Every hour, accounted for.',
  hrEmail: 'hasnaa.salah@gie.xyz',
  casualPerYear: 7,
  leaveNoticeDays: 3,
  eventHoursPerDay: 12, // each event final day counts as a long day
  alerts: { pmWhenOver: 100, headWhenOver: 120, headWhenWeeksOver: 2, headWhenPmOver: 100 },
  // Weekly packages: one label = a whole week of work for one project, assigned in one go.
  // [task, hours, what it means (Arabic)]. Sized so two packages fill a coordinator's week next to meetings.
  packs: {
    kickoff: { name: 'Kick-off', ar: 'البداية', color: '#2F9E74', tasks: [
      ['Kick-off meeting with partners', 3, 'اجتماع البداية مع الشركاء: الهدف، الجمهور، المواعيد، ومين مسؤول عن إيه. ابعت محضر الاجتماع في نفس اليوم.'],
      ['Project timeline & milestones', 3, 'خطة زمنية للمشروع بالمراحل والمواعيد المهمة على شيت واحد، ومتشيرة مع الفريق والمانجر.'],
      ['Stakeholders & contacts sheet', 2, 'شيت فيه كل الشركاء والرعاة والحكام: الاسم، الدور، الإيميل، الموبايل، وآخر تواصل.'],
      ['Registration form setup', 2, 'فورم التسجيل: البيانات المطلوبة، شروط المشاركة، ورسالة التأكيد اللي بتوصل للفرق.'],
      ['Project folder on Drive', 1, 'فولدر المشروع على الدرايف بتقسيمة ثابتة (Docs / Media / Finance / Teams) ومتشير مع الفريق.'],
      ['Announcement draft (AR/EN)', 2, 'مسودة إعلان المسابقة بالعربي والإنجليزي، تتراجع مع المانجر قبل النشر.'],
      ['Weekly check-in with PM', 1, 'نص ساعة لساعة مع المانجر آخر الأسبوع: إيه اللي خلص، إيه اللي واقف، وإيه اللي جاي.']
    ] },
    prep: { name: 'Preparation', ar: 'التجهيز', color: '#3D7DD8', tasks: [
      ['Rules & judging guide', 4, 'كتابة قواعد المسابقة ومعايير التحكيم وتوزيع الدرجات، ومراجعتها مع المانجر.'],
      ['Mentors & judges list', 3, 'ترشيح المنتورز والحكام، التواصل معاهم، وتأكيد المواعيد اللي تناسبهم.'],
      ['Sponsor & partner outreach', 3, 'إيميلات ومكالمات للرعاة والشركاء، ومتابعة الردود في شيت التواصل.'],
      ['Social media plan', 2, 'خطة البوستات والمواعيد لحد يوم الإيفنت، مع الفريق المسؤول عن السوشيال.'],
      ['Budget items & quotations', 2, 'تحديد بنود الصرف وجمع عروض أسعار (تلاتة على الأقل لكل بند كبير).'],
      ['Teams welcome pack', 1, 'ملف ترحيب للفرق: المواعيد، القواعد باختصار، ووسيلة التواصل.'],
      ['Weekly check-in with PM', 1, 'متابعة آخر الأسبوع مع المانجر.']
    ] },
    followup: { name: 'Teams follow-up', ar: 'متابعة الفرق', color: '#7A5CC7', tasks: [
      ['Follow-up calls with teams', 3, 'مكالمة أو رسالة لكل فريق: وصلوا لفين، محتاجين إيه، وفي أي مشكلة؟'],
      ['Registration data check', 1.5, 'مراجعة بيانات التسجيل: الأسماء، المدارس/الجامعات، أرقام التواصل، والناقص.'],
      ['Reminders & deadlines', 1.5, 'تذكير الفرق بالمواعيد الجاية قبلها بيومين على الأقل.'],
      ['Mentor sessions scheduling', 1.5, 'ترتيب مواعيد السيشنز بين المنتورز والفرق وإرسال الدعوات.'],
      ['Issues log', 1, 'تسجيل أي مشكلة ظهرت وإيه اللي اتعمل فيها، عشان مفيش حاجة تقع.'],
      ['Weekly progress summary to PM', 1, 'ملخص قصير للمانجر: عدد الفرق النشطة، المتأخرين، وأهم المشاكل.'],
      ['Weekly check-in with PM', 0.5, 'متابعة آخر الأسبوع مع المانجر.']
    ] },
    logistics: { name: 'Logistics', ar: 'اللوجستيات', color: '#D98A1E', tasks: [
      ['Venue booking & setup plan', 4, 'حجز المكان، زيارة، ورسم توزيع القاعة (المسرح، الفرق، الحكام، التسجيل).'],
      ['Kits & materials', 3, 'تجهيز الكيتس والمواد، الجرد، وخطة التسليم للفرق.'],
      ['Transport & catering', 2, 'المواصلات والأكل: العدد، المواعيد، والموردين.'],
      ['Certificates & trophies', 2, 'تصميم وطباعة الشهادات وتجهيز الجوايز بالأسماء الصح.'],
      ['AV & internet checklist', 1.5, 'صوت، شاشات، بروجيكتور، نت، ووصلات احتياطي، وتجربتهم قبلها بيوم.'],
      ['Badges & signage', 1, 'البادجات واللافتات والاتجاهات داخل المكان.'],
      ['Weekly check-in with PM', 0.5, 'متابعة آخر الأسبوع مع المانجر.']
    ] },
    event: { name: 'Event week', ar: 'أسبوع الإيفنت', color: '#D9573F', tasks: [
      ['Run-of-show (minute by minute)', 4, 'جدول يوم الإيفنت دقيقة بدقيقة ومين مسؤول عن كل فقرة، ويتبعت لكل الفريق.'],
      ['Final teams list & schedule', 2, 'القايمة النهائية للفرق ومواعيد العرض أو التحكيم لكل فريق.'],
      ['Volunteers & roles sheet', 2, 'المتطوعين وتوزيع الأدوار والأماكن، ورقم تواصل لكل مسؤول.'],
      ['Judge briefing', 2, 'تعريف الحكام بالقواعد وشيت التقييم وطريقة حساب الدرجات.'],
      ['Rehearsal / walk-through', 3, 'بروفة في المكان: الدخول، التسجيل، المسرح، والصوت.'],
      ['Day-before checklist', 2, 'مراجعة كل حاجة قبلها بيوم: المطبوعات، الكيتس، الأكل، المواصلات، والنت.'],
      ['Quick debrief after the event', 1, 'نص ساعة بعد الإيفنت: إيه اللي مشي كويس وإيه اللي نعدله المرة الجاية.']
    ] },
    closing: { name: 'Closing', ar: 'التقفيل', color: '#5F6B68', tasks: [
      ['Results & winners announcement', 2, 'إعلان النتائج والفايزين على الموقع والسوشيال وبالإيميل للفرق.'],
      ['Feedback survey', 1, 'استبيان قصير للفرق والشركاء بعد الإيفنت وتجميع الردود.'],
      ['Sponsor thank-you pack', 1.5, 'رسايل وشهادات شكر للرعاة والشركاء، ومعاها صور من اليوم.'],
      ['Photos & media archive', 1.5, 'تجميع الصور والفيديوهات وترتيبها على الدرايف بالأسماء والتاريخ.'],
      ['Budget reconciliation', 2, 'مطابقة المصروفات مع الميزانية وتجميع الفواتير.'],
      ['Final report', 3, 'التقرير النهائي: الأرقام، الإنجازات، والدروس المستفادة.'],
      ['Lessons learned session', 1, 'جلسة مع الفريق والمانجر لتسجيل اللي نكمله واللي نغيره.']
    ] }
  },
  // Suggested tasks: [name, size, Arabic description]. Sizes give the suggested time.
  phases: {
    Prepare: [
      ['Competition website', 'veryLarge', 'تجهيز موقع المسابقة: الصفحات، المحتوى، والتحديثات أول بأول'],
      ['Partnership agreement / MoU draft', 'hard', 'مسودة اتفاقية الشراكة: الأدوار، الالتزامات، والمواعيد'],
      ['Call for applications campaign', 'medium', 'حملة فتح باب التقديم: الرسايل، الأماكن، والمتابعة اليومية للأعداد'],
      ['Info session for schools / universities', 'hard', 'سيشن تعريفية للمدارس أو الجامعات عن المسابقة وطريقة الاشتراك'],
      ['Prizes & awards plan', 'medium', 'خطة الجوايز: الفئات، القيمة، والراعي المسؤول عن كل جايزة'],
      ['Branding & visual identity brief', 'medium', 'بريف للهوية البصرية: اللوجو، الألوان، والمطبوعات المطلوبة'],
      ['Risk & backup plan', 'medium', 'خطة بديلة لأهم المخاطر: المكان، الكهربا، النت، غياب حد مهم']
    ],
    Execute: [
      ['Budget', 'hard', 'بادجت المشروع: البنود، التكلفة المتوقعة، والموافقة عليها ومتابعة الصرف'],
      ['Workshop / training session', 'hard', 'تجهيز وتنفيذ ورشة أو سيشن تدريب للفرق'],
      ['Technical support desk for teams', 'hard', 'مكتب دعم فني للفرق: الأسئلة، المشاكل التقنية، والحلول'],
      ['Mid-point teams review', 'medium', 'مراجعة نص المدة: مستوى كل فريق ومين محتاج مساعدة'],
      ['Media coverage & press release', 'medium', 'بيان صحفي ودعوة الإعلام وتنسيق التغطية'],
      ['Guests & VIP invitations', 'medium', 'دعوات الضيوف وكبار الزوار وتأكيد الحضور'],
      ['Live streaming setup', 'hard', 'تجهيز البث المباشر: الكاميرات، المنصة، والتجربة قبلها'],
      ['Event day (Grand day)', 'grandDay', 'يوم الإيفنت نفسه: التشغيل والمتابعة من أول اليوم لآخره']
    ],
    Close: [
      ['Winners showcase / success stories', 'medium', 'قصص نجاح الفايزين: بوستات وفيديوهات قصيرة'],
      ['Impact numbers dashboard', 'medium', 'أرقام الأثر: عدد المشاركين، المحافظات، المدارس، والنسب'],
      ['Partners renewal meeting', 'medium', 'اجتماع مع الشركاء لتجديد الشراكة في النسخة الجاية'],
      ['Next edition plan', 'hard', 'خطة النسخة الجاية: اللي هنكمله واللي هنغيره والمواعيد'],
      ['Alumni community follow-up', 'easy', 'متابعة مجتمع المشاركين القدام: جروب، أخبار، وفرص جديدة']
    ]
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
  ['Fanni Mobtaker', 'Innovation', 'youssef.khater@gie.xyz'],
  ['Safe AI Cup', 'AI', 'mohamed.fahmy@gie.xyz']
];

/* ------------------------------------------------------------------ My projects + Evaluation */
// Calendar quarters, like HR's sheet (Q2 = April to June).
function quarterOf_(ymd) { const y = String(ymd).slice(0, 4); const m = Number(String(ymd).slice(5, 7)) || 1; return y + '-Q' + Math.ceil(m / 3); }
function quarterMonths_(q) { const y = q.slice(0, 4); const n = Number(q.slice(-1)); return [0, 1, 2].map((i) => y + '-' + String((n - 1) * 3 + 1 + i).padStart(2, '0')); }
// The person's own tasks (open, done or still running; never cancelled or only proposed), each with the quarter it belongs to.
function recordTasks_(email) {
  const today = Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd');
  const ymd = (v) => { const x = String(v || ''); return /^\d{4}-\d{2}-\d{2}/.test(x) ? x.slice(0, 10) : ''; };
  return rows_('Tasks').filter((t) => String(t.assignee).toLowerCase() === email && ['done', 'longer', 'open', 'notdone'].indexOf(String(t.status)) >= 0).map((t) => {
    const done = t.status === 'done' || t.status === 'longer';
    const doneDay = done ? (ymd(t.doneAt) || ymd(t.week)) : '';
    const start = ymd(t.taskDate) || ymd(t.createdAt) || doneDay || today;
    const end = done ? (doneDay || start) : (ymd(t.due) || start);
    const day = done ? (doneDay || start) : start;
    const status = done ? 'Done' : ((t.status === 'notdone' || (ymd(t.due) && ymd(t.due) < today)) ? 'Delayed' : 'In progress');
    return { id: String(t.id), projectId: String(t.projectId || ''), title: String(t.title || '').slice(0, 200), desc: String(t.desc || '').replace(/\s+/g, ' ').slice(0, 220),
      hours: Math.round((Number(done ? (t.actualHours || t.hours) : t.hours) || 0) * 10) / 10, start: start < day ? start : day, end: end > day ? end : day, day, status, q: quarterOf_(day) };
  }).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}
function recordProjects_(tasks) {
  const pr = rows_('Projects'); const by = (id) => pr.find((x) => String(x.id) === String(id)) || null;
  const name = (id) => { const p = by(id); if (!p) return 'Other'; const par = p.parent ? by(p.parent) : null; return par ? par.name + ' · ' + p.name : String(p.name); };
  const g = {};
  tasks.forEach((t) => {
    const k = t.projectId || '-';
    const o = g[k] || (g[k] = { id: k, name: name(k), hours: 0, count: 0, done: 0, start: t.start, end: t.end, tasks: [] });
    o.hours = Math.round((o.hours + t.hours) * 10) / 10; o.count++; if (t.status === 'Done') o.done++;
    if (t.start < o.start) o.start = t.start; if (t.end > o.end) o.end = t.end;
    o.tasks.push({ id: t.id, title: t.title, desc: t.desc, hours: t.hours, start: t.start, end: t.end, day: t.day, status: t.status });
  });
  return Object.keys(g).map((k) => g[k]).sort((a, b) => b.hours - a.hours || b.count - a.count);
}
function recordHash_(tasks) {
  const raw = tasks.map((t) => [t.id, t.status, t.hours, t.title, t.day].join('|')).join('\n');
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw)).slice(0, 16);
}
function recordRow_(email, q) {
  if (!sheet_('Records')) return null;
  return rows_('Records').find((r) => String(r.email).toLowerCase() === email && String(r.quarter) === q) || null;
}
function recordSave_(email, q, hash, ai, edited) {
  ensureTab_('Records', TABS.Records); delete MEMO.Records;
  const row = { email, quarter: q, hash, ai: JSON.stringify(ai), edited: !!edited, updatedAt: new Date().toISOString() };
  const c = recordRow_(email, q);
  if (c) update_('Records', c._row, row); else append_('Records', row);
}
const RECORD_IMPACT = ['Outstanding', 'Exceeds Requirements', 'Meets Requirements', 'Needs Improvement', 'Unsatisfactory'];
const RECORD_STATUS = ['Done', 'In progress', 'Delayed'];
// One Gemini call: the Arabic story per project (My projects) + the English text for HR's sheet (Evaluation).
function recordWrite_(user, q, projects, think) {
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!key) throw new Error('ai_not_set');
  const months = quarterMonths_(q);
  const mname = (m) => ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(m.slice(5)) - 1];
  // Keep the request small even with a full year of tasks: per project only the task titles (no descriptions),
  // the 60 biggest ones in time order, and at most 400 in all; the counts and hours always cover everything.
  let budget = 400;
  const data = projects.map((p) => {
    const t = p.tasks.slice().sort((a, b) => b.hours - a.hours).slice(0, Math.min(60, Math.max(budget, 0))).sort((a, b) => (a.day < b.day ? -1 : 1)); budget -= t.length;
    return { projectId: p.id, project: p.name, hours: p.hours, tasksInAll: p.count, done: p.done, from: p.start, to: p.end, tasks: t.map((x) => [x.day, x.title, x.status === 'Done' ? '' : x.status].filter(Boolean).join(' · ')) };
  }).filter((p) => p.tasks.length);
  const prompt = [
    'You write a staff member\'s quarterly record from their REAL task list. Person: ' + user.name + ', ' + titleOf_(user) + ', PMO department at GIE (an organisation that runs competitions and programmes: SeaPerch, robotics, AI & IoT, FinTech, hackathons, NASA Space Apps).',
    'Quarter: ' + q + ' (months: ' + months.map(mname).join(', ') + ').',
    'Hard rules:',
    '- Use ONLY facts from the tasks below. Never invent numbers, names, partners, results or dates. If a number is not in the tasks, do not write one.',
    '- Write achievements, not chores. Group many small tasks into the piece of work they were part of. Bad: "Sent WhatsApp messages", "Sent the registration email". Good: "Led the early registration phase: outreach to every team and the sales follow-up".',
    '- Plain, direct, specific sentences. No buzzwords, no internet/CV filler: never use "leveraged", "synergy", "spearheaded", "dynamic", "passionate", "cutting-edge", "seamless", "seamlessly", "robust", "fostered", "showcased", "ensure", "streamline", "comprehensive", "various", "efficiently". It must read like the person wrote it about their own work.',
    '- My projects text (story) is in plain, correct, simple English: short words, no idioms, no filler, past tense, as the person would say it about their own work.',
    // Ahmed's own accepted Q2 2026 sheet: the style and length to copy (never its content)
    "- STYLE TO COPY (Ahmed's real accepted sheet for another quarter; copy the shape, tone and length exactly, never its facts): Rows: \"Minesweepers 2026, rule book\" — \"Wrote the Minesweeper 2026 rule book for the Junior and Scout categories as coordinator, and answered the rule questions from teams, schools and training centres. One rule book for the season. No per-team clarification.\" || \"Minesweepers and Metal Monsters 2026, team recruitment\" — \"Sold the subscriptions and convinced teams to register: outreach to schools, universities and training centres, follow-up on every lead, through to registration. 30 to 35 teams out of a pool of 80. The season closed at 74 teams and 377 students.\" || \"Safe AI Cup 2026, team registration and qualification\" — \"Coordinated the participant pipeline: registration, qualification review of every submitted project, and follow-up with schools, supervisors and mentors. 46 teams from submission to qualification.\" || \"Safe AI Cup 2026, judges and volunteers\" — \"Coordinated the judging panel and volunteers: judges records, the 5 May orientation session, the briefing on scoring and conduct. Panel and volunteers ready before the exhibition.\" || \"Safe AI Cup 2026, exhibition and awarding ceremony\" — \"Coordinated the 3 June exhibition and awarding ceremony: invitations, run of show, participant communications, pre-ceremony confirmations. Delivered on schedule for 46 teams.\" || \"Safe AI Cup 2026, participant communications\" — \"Coordinated the participant, supervisor, judge and volunteer communications, and took the final templates for all four audiences through approval. One set of templates for four audiences, used to the end of the cycle.\" || \"Safe AI Cup 2026, certificates and post-event summary\" — \"Handled the certificates and the post-event summary: issued the certificates, cleared the requests after the ceremony, compiled the event numbers for the partner. Certificates to every team. Post-event numbers to the partner.\" || \"Minesweepers and Metal Monsters 2026, subscriptions and kit payments\" — \"Handled team subscriptions and kit payments for the Junior and Scout categories. Every team's subscription and kit recorded. No payment query left open at quarter end.\". Quarterly Summary: Top Achievements: \"Coordinator on the Safe AI Cup, 46 teams from registration to the closing ceremony. Sales point for the subscriptions, 30 to 35 teams convinced to register out of a pool of 80. Wrote the rule book both categories ran on.\" || Key Contributions: \"Two competitions at once: the Safe AI Cup pipeline, judging and ceremony, and the robotics rule book, recruitment, subscriptions and kit payments.\" || Challenges Faced: \"46 teams in the Safe AI Cup, submissions arriving late. Robotics registrations, subscriptions and payments tracked by hand.\" || Solutions Provided: \"One list for participants, one place for robotics registrations and payments. Every status, qualification and payment question answered from there.\" || Key Learnings: \"The closing work, the certificates and the partner reporting, belongs in the plan from day one, not after the ceremony.\". Development goals: \"Lead a portfolio of large projects in parallel, not one at a time. A coordinator who can hold several large projects at once, which is what a season with the FinTech Challenge, two robotics categories and SeaPerch needs.\" || \"Present results and impact to management and partners. Partners and management hear the results from the person who delivered them. That is where sponsorship and renewal conversations start.\"",
    'Return JSON with:',
    '- Summarise, never list tasks. Small steps (sending a PDF, an email, a WhatsApp, a call, uploading a file) are never mentioned on their own; they only show as part of the bigger piece of work they served.',
    '1) "story": one entry per project (use its projectId). "points" = the phases or main pieces of work, in time order: 1 to 4 for a big project, 1 for a small one. Each point, in English: "title" = a short, clear heading of that phase (at most 10 words, e.g. "Ran the first registration phase and team outreach"), "detail" = two or three short, simple sentences that sum up what was done in that phase and what it moved, not task by task.',
    '2) "months": exactly 3 entries, months ' + months.join(', ') + '. Each has "rows" for HR\'s sheet, in English, SHORT: "projectId", "project" = "<project name>, <piece of work>" (e.g. "Safe AI Cup 2026, judges and volunteers"), "description" = like the style: a verb and the piece of work, a colon, the concrete parts done, then one short sentence with the result (2 short sentences, about 25 to 40 words), "start"/"end" = yyyy-mm-dd from the tasks, "impact" one of ' + RECORD_IMPACT.join(' / ') + ' (judge honestly from the work: delivered on time and large = Outstanding), "status" one of ' + RECORD_STATUS.join(' / ') + '. One row per main piece of work, never one per task: 1 to 3 rows per busy month. A month with no tasks gets an empty rows array.',
    '3) "summary" in English: "top" (Top Achievements), "contributions" (Key Contributions), "challenges" (Challenges Faced, only what the tasks show: e.g. many tasks late, many projects at once), "solutions" (Solutions Provided), "learnings" (Key Learnings). one or two short sentences each, like the style (real numbers from the tasks only, no filler).',
    '4) "development": exactly 2 goals in English for the next quarter, grounded in this quarter\'s real work (what they grew into / should grow into next). Each: "goal" = like the style: the goal in one short sentence, then one short sentence on why it matters, and "impact" (one of ' + RECORD_IMPACT.join(' / ') + ').',
    'Tasks by project (JSON):',
    JSON.stringify(data)
  ].join('\n');
  const S = 'STRING';
  const schema = { type: 'OBJECT', required: ['story', 'months', 'summary', 'development'], properties: {
    story: { type: 'ARRAY', items: { type: 'OBJECT', required: ['projectId', 'points'], properties: { projectId: { type: S }, points: { type: 'ARRAY', items: { type: 'OBJECT', required: ['title', 'detail'], properties: { title: { type: S }, detail: { type: S } } } } } } },
    months: { type: 'ARRAY', items: { type: 'OBJECT', required: ['month', 'rows'], properties: { month: { type: S }, rows: { type: 'ARRAY', items: { type: 'OBJECT', required: ['project', 'description', 'start', 'end', 'impact', 'status'], properties: { projectId: { type: S }, project: { type: S }, description: { type: S }, start: { type: S }, end: { type: S }, impact: { type: S, enum: RECORD_IMPACT }, status: { type: S, enum: RECORD_STATUS } } } } } } },
    summary: { type: 'OBJECT', required: ['top', 'contributions', 'challenges', 'solutions', 'learnings'], properties: { top: { type: S }, contributions: { type: S }, challenges: { type: S }, solutions: { type: S }, learnings: { type: S } } },
    development: { type: 'ARRAY', items: { type: 'OBJECT', required: ['goal', 'impact'], properties: { goal: { type: S }, impact: { type: S, enum: RECORD_IMPACT } } } }
  } };
  const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, responseMimeType: 'application/json', responseSchema: schema } };
  // best models first; when they are busy (503), the latest flash, then the light one
  const models = textModels_(key).filter((m) => !/lite/i.test(m)).slice(0, 3).concat(['models/gemini-flash-latest', 'models/gemini-flash-lite-latest']).filter((m, i, a) => m && a.indexOf(m) === i).slice(0, 5);
  const cache = CacheService.getScriptCache(); const okModel = cache.get('record_model_ok');
  if (okModel && models.indexOf(okModel) > 0) { models.splice(models.indexOf(okModel), 1); models.unshift(okModel); } // the one that answered last time goes first (the newest ones are often busy, 503)
  let ans = null; let err = '';
  // Thinking stays as the model's default: on 22 Dec the "think a little" setting (think === 'low') was slower,
  // not faster (normal 8 s, low over 3 min, Ahmed's real quarter). The slow Rewrites came from Gemini being busy (503).
  const thinkCfg = (m) => (think !== 'low' ? null : /gemini-3/i.test(m) ? { thinkingLevel: 'low' } : /2\.5-flash(?!-lite)/i.test(m) ? { thinkingBudget: 0 } : null);
  for (let i = 0; i < models.length && !ans; i++) {
    const call = (cfg) => { const b = JSON.parse(JSON.stringify(body)); if (cfg) b.generationConfig.thinkingConfig = cfg;
      return UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/' + models[i] + ':generateContent', { method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key }, payload: JSON.stringify(b) }); };
    const cfg = thinkCfg(models[i]); const t0 = Date.now();
    let res = call(cfg);
    if (cfg && res.getResponseCode() === 400) res = call(null);
    console.log('record writer ' + models[i].replace('models/', '') + ' ' + res.getResponseCode() + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
    if (res.getResponseCode() !== 200) { err += ' | ' + models[i].replace('models/', '') + ' ' + res.getResponseCode(); continue; }
    try { const j = JSON.parse(res.getContentText()); ans = JSON.parse(j.candidates[0].content.parts.map((x) => x.text || '').join('')); cache.put('record_model_ok', models[i], 6 * 3600); } catch (e) { err += ' | parse'; }
  }
  if (!ans) throw new Error('ai_busy' + err);
  // keep only what is valid: known projects and tasks, the quarter's 3 months, allowed values
  const ids = {}; projects.forEach((p) => { ids[p.id] = p; });
  // trims to n characters at the end of a sentence (or a word), never mid-word
  const clean = (v, n) => { const t = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); n = n || 300; if (t.length <= n) return t;
    const cut = t.slice(0, n); const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('، '), cut.lastIndexOf('؛ ')); return (end > n * 0.5 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : n)).trim(); };
  const day = (v, d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : d);
  const story = (ans.story || []).filter((x) => ids[x.projectId]).map((x) => ({ projectId: x.projectId, points: (x.points || []).slice(0, 4).map((pt) => ({ title: clean(pt.title, 110), detail: clean(pt.detail, 360) })).filter((pt) => pt.title) }));
  const monthsOut = months.map((m) => { const f = (ans.months || []).find((x) => String(x.month).slice(0, 7) === m) || { rows: [] };
    return { month: m, rows: (f.rows || []).slice(0, 4).map((r) => ({ projectId: ids[r.projectId] ? r.projectId : '', project: clean(r.project, 110), description: clean(r.description, 300), start: day(r.start, m + '-01'), end: day(r.end, m + '-28'),
      impact: RECORD_IMPACT.indexOf(r.impact) >= 0 ? r.impact : 'Meets Requirements', status: RECORD_STATUS.indexOf(r.status) >= 0 ? r.status : 'Done' })).filter((r) => r.project) }; });
  const sm = ans.summary || {};
  return { story, months: monthsOut, summary: { top: clean(sm.top, 300), contributions: clean(sm.contributions, 300), challenges: clean(sm.challenges, 300), solutions: clean(sm.solutions, 300), learnings: clean(sm.learnings, 300) },
    development: (ans.development || []).slice(0, 2).map((d) => ({ goal: clean(d.goal, 300), impact: RECORD_IMPACT.indexOf(d.impact) >= 0 ? d.impact : 'Outstanding' })), at: new Date().toISOString() };
}

// Run from the editor: writes Ahmed's own current quarter (My projects + Evaluation) and logs it, to check the wording.
function recordSelfTest() {
  MEMO = {}; const u = getUser_(SUPER_ADMIN, { name: '', picture: '' });
  const r = ACTIONS.myRecordAi(u, {}); console.log(JSON.stringify(r.ai, null, 1));
}
// Run from the editor: writes Ahmed's current quarter twice (model thinks normally / thinks a little), times both,
// and keeps both results in Records under the rows "test-normal" and "test-low" (never shown in the app).
function recordSpeedTest() {
  MEMO = {}; const u = getUser_(SUPER_ADMIN, { name: '', picture: '' });
  const q = quarterOf_(Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd'));
  const projects = recordProjects_(recordTasks_(u.email).filter((t) => t.q === q));
  ['normal', 'low'].forEach((k) => {
    const t0 = Date.now(); let ai = null; let e = '';
    try { ai = recordWrite_(u, q, projects, k); } catch (x) { e = String(x.message || x); }
    const ms = Date.now() - t0; console.log(k + ': ' + ms + ' ms ' + e);
    recordSave_(u.email, 'test-' + k, ms + ' ms' + (e ? ' ' + e : ''), ai || {}, false);
  });
}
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
  MEMO = {};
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
  MEMO = {}; // fresh per request
  try {
    const body = JSON.parse(e.postData.contents);
    const who = verify_(body.idToken);
    // the devices ask every minute "anything new for me?" — answered from the cache only, never the sheet
    if (body.action === 'ping') return json_({ ok: true, data: ringSince_(who.email, Number((body.payload || {}).since) || 0) });
    let user = getUser_(who.email, who);
    user._idToken = body.idToken;
    if (body.action === 'load' && user.is('superadmin')) ensureSummaryTrigger_();
    // super admin can preview the app as someone else (demo / presentations). Never creates users.
    const as = body.payload && body.payload._viewAs;
    if (as && user.is('superadmin')) {
      const target = rows_('Users').find((r) => String(r.email).toLowerCase() === String(as).toLowerCase());
      if (!target) throw new Error('view_as_unknown');
      user = getUser_(String(target.email).toLowerCase(), { name: target.name, picture: '' });
    }
    const fn = ACTIONS[body.action];
    if (!fn) throw new Error('unknown_action');
    const payload = body.payload || {};
    let data = fn(user, payload);
    if (body.action === 'load' && data && typeof data === 'object') { data.seenTasks = seenMap_(user.email); data.ringSeq = ringGet_(user.email).seq; }
    if (payload._withLoad && body.action !== 'load') data = { result: data, load: ACTIONS.load(user) };
    return json_({ ok: true, data });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}
function doGet(e) {
  // ?voicetest=1 — a protocol check page for the voice assistant, only for the super admin (opened from the editor's test URL)
  if (e && e.parameter && e.parameter.voicelab && String(Session.getActiveUser().getEmail()).toLowerCase() === SUPER_ADMIN) return HtmlService.createHtmlOutput(VOICE_LAB_HTML).setTitle('Pulse voice lab');
  if (e && e.parameter && e.parameter.voicetest && String(Session.getActiveUser().getEmail()).toLowerCase() === SUPER_ADMIN) return HtmlService.createHtmlOutput(VOICE_TEST_HTML).setTitle('Pulse voice test');
  return json_({ ok: true, app: 'GIE Pulse backend' });
}
// Used only by the voice test page: a one-time Live token (never shown on the page).
function voiceTestToken() {
  if (String(Session.getActiveUser().getEmail()).toLowerCase() !== SUPER_ADMIN) throw new Error('not_allowed');
  return ACTIONS.voiceSession({ email: SUPER_ADMIN });
}
const VOICE_TEST_HTML = '<!doctype html><meta charset="utf-8"><body style="font:13px monospace;padding:16px"><h3>Pulse voice protocol test</h3><pre id="o"></pre><script>'
  + 'var o=document.getElementById("o");function log(x){o.textContent+=x+"\\n";}'
  + 'google.script.run.withFailureHandler(function(e){log("TOKEN ERROR "+e.message);}).withSuccessHandler(function(s){log("model "+s.model);'
  + 'var ws=new WebSocket(s.url+"?access_token="+encodeURIComponent(s.token));var said="",heard="",audio=0;'
  + 'ws.onopen=function(){log("open");ws.send(JSON.stringify({setup:{model:s.model,generationConfig:{responseModalities:["AUDIO"],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:s.voice}}}},'
  + 'systemInstruction:{parts:[{text:"You are a voice assistant. Reply in Egyptian Arabic, one short sentence. Always use the tool for workload numbers."}]},'
  + 'tools:[{functionDeclarations:[{name:"team_load",description:"Workload of each person this week",parameters:{type:"OBJECT",properties:{week:{type:"STRING",enum:["this","last"]}}}}]}],'
  + 'inputAudioTranscription:{},outputAudioTranscription:{},realtimeInputConfig:{automaticActivityDetection:{startOfSpeechSensitivity:"START_SENSITIVITY_HIGH",endOfSpeechSensitivity:"END_SENSITIVITY_HIGH",prefixPaddingMs:20,silenceDurationMs:600}}}}));};'
  + 'ws.onmessage=function(ev){(typeof ev.data==="string"?Promise.resolve(ev.data):ev.data.text()).then(function(t){var m=JSON.parse(t);var k=Object.keys(m).join(",");'
  + 'if(m.setupComplete){log("setupComplete");ws.send(JSON.stringify({clientContent:{turns:[{role:"user",parts:[{text:"مين مضغوط الأسبوع ده؟"}]}],turnComplete:true}}));return;}'
  + 'if(m.toolCall){log("toolCall "+JSON.stringify(m.toolCall));var f=m.toolCall.functionCalls[0];ws.send(JSON.stringify({toolResponse:{functionResponses:[{id:f.id,name:f.name,response:{people:[{name:"Sara",pct:112},{name:"Omar",pct:40}]}}]}}));return;}'
  + 'var sc=m.serverContent;if(sc){if(sc.modelTurn)(sc.modelTurn.parts||[]).forEach(function(p){if(p.inlineData){audio++;if(audio===1)log("audio mime "+p.inlineData.mimeType);}if(p.text)log("text "+p.text);});'
  + 'if(sc.outputTranscription)said+=sc.outputTranscription.text||"";if(sc.inputTranscription)heard+=sc.inputTranscription.text||"";'
  + 'if(sc.turnComplete){log("turnComplete audioChunks="+audio+" said="+said+" heard="+heard);if(audio>0)ws.close();}return;}log("msg "+k+" "+t.slice(0,200));});};'
  + 'ws.onclose=function(e){log("close "+e.code+" "+e.reason);};ws.onerror=function(){log("ws error");};'
  + '}).voiceTestToken();</script></body>';
// ?voicelab=1 — compares Live models and settings with the app's real setup (super admin only; test page, changes nothing).
const VOICE_LAB_HTML = '<!doctype html><meta charset="utf-8"><body style="font:12px monospace;padding:12px"><pre id="o" style="white-space:pre-wrap"></pre><script>' + "var o=document.getElementById('o');function log(x){o.textContent+=x+\"\\n\";}\nvar SYS=\"The user is Ahmed Emad at GIE. Say names in Arabic: Ahmed Emad = \u0623\u062d\u0645\u062f \u0639\u0645\u0627\u062f, GIE = \u062c\u064a \u0622\u064a \u0625\u064a, Sara = \u0633\u0627\u0631\u0629, Omar = \u0639\u0645\u0631, Mona = \u0645\u0646\u0649. You are Pulse, a voice assistant in a PMO workload app in Egypt. ALWAYS speak Egyptian Arabic (\u0639\u0627\u0645\u064a\u0629 \u0645\u0635\u0631\u064a\u0629), short: 1-3 sentences. Never answer in another language. Speak only words: no emoji, symbols, letters or abbreviations. Use the team_load tool for any workload numbers.\";\nvar TOOLS=[{functionDeclarations:[{name:\"team_load\",description:\"Workload of each person this week\",parameters:{type:\"OBJECT\",properties:{week:{type:\"STRING\",enum:[\"this\",\"last\"]}}}}]}];\nvar RT={automaticActivityDetection:{startOfSpeechSensitivity:\"START_SENSITIVITY_HIGH\",endOfSpeechSensitivity:\"END_SENSITIVITY_LOW\",prefixPaddingMs:300,silenceDurationMs:650}};\nvar FULL={sessionResumption:{},contextWindowCompression:{slidingWindow:{}}};\nvar CASES=[\n {n:\"4 final A\",m:\"models/gemini-4-live\",x:FULL},\n {n:\"4 final B\",m:\"models/gemini-4-live\",x:FULL},\n {n:\"4 final C\",m:\"models/gemini-4-live\",x:FULL},\n {n:\"4 RESUME\",m:\"models/gemini-4-live\",x:FULL,resume:1},\n {n:\"3.8 fallback\",m:\"models/gemini-3.8-live\",x:FULL}\n];\nvar Q=[\"\u0635\u0628\u0627\u062d \u0627\u0644\u0641\u0644\u060c \u0645\u064a\u0646 \u0645\u0636\u063a\u0648\u0637 \u0627\u0644\u0623\u0633\u0628\u0648\u0639 \u062f\u0647\u061f\",\"\u0637\u0628 \u0645\u064a\u0646 \u0641\u0627\u0636\u064a \u064a\u0627\u062e\u062f \u062a\u0627\u0633\u0643 \u062a\u0642\u064a\u0644\u0629\u061f \u0648\u0642\u0648\u0644\u064a \u0627\u0633\u0645\u064a \u0648\u0627\u0633\u0645 \u0627\u0644\u0634\u0631\u0643\u0629\"];\nfunction run(i){ if(i>=CASES.length){log(\"ALL DONE\");return;} var c=CASES[i];\n google.script.run.withFailureHandler(function(e){log(\"[\"+c.n+\"] TOKEN ERROR \"+e.message);run(i+1);}).withSuccessHandler(function(s){\n  var hv=\"\",t0=performance.now(),ws=new WebSocket(s.url+\"?access_token=\"+encodeURIComponent(s.token)),q=0,tq=0,first=0,tool=0,said=\"\",res=[],done=false,handle=0,goaway=0,empties=0;\n  function fin(why){if(done)return;done=true;log(\"[\"+c.n+\"] \"+why+\" | \"+res.join(\" || \")+(handle?\" | resumeHandle ok\":\"\")+(goaway?\" | goAway\":\"\")+\" | emptyMsgs=\"+empties);try{ws.close();}catch(e){}setTimeout(function(){run(i+1);},800);}\n  var to=setTimeout(function(){fin(\"TIMEOUT\");},45000);\n  ws.onopen=function(){var setup={model:c.m,generationConfig:{responseModalities:[\"AUDIO\"],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:s.voice}}}},systemInstruction:{parts:[{text:SYS}]},tools:TOOLS,inputAudioTranscription:{},outputAudioTranscription:{},realtimeInputConfig:RT};for(var k in c.x)setup[k]=c.x[k];ws.send(JSON.stringify({setup:setup}));};\n  function ask(){tq=performance.now();first=0;said=\"\";ws.send(JSON.stringify({clientContent:{turns:[{role:\"user\",parts:[{text:Q[q]}]}],turnComplete:true}}));}\n  ws.onmessage=function(ev){(typeof ev.data===\"string\"?Promise.resolve(ev.data):ev.data.text()).then(function(t){var m=JSON.parse(t);\n   if(m.setupComplete){res.push(\"setup \"+Math.round(performance.now()-t0)+\"ms\");ask();return;}\n   if(m.sessionResumptionUpdate){if(m.sessionResumptionUpdate.newHandle){handle=1;hv=m.sessionResumptionUpdate.newHandle;}return;}\n   if(m.goAway){goaway=1;return;}\n   if(m.toolCall){tool=Math.round(performance.now()-tq);var f=m.toolCall.functionCalls[0];setTimeout(function(){ws.send(JSON.stringify({toolResponse:{functionResponses:[{id:f.id,name:f.name,response:{people:[{name:\"Sara\",pct:112},{name:\"Omar\",pct:40},{name:\"Mona\",pct:95}]}}]}}));},0);return;}\n   var sc=m.serverContent;if(!sc){if(t.length<12)empties++;return;}\n   if(sc.modelTurn)(sc.modelTurn.parts||[]).forEach(function(p){if(p.inlineData&&!first)first=Math.round(performance.now()-tq);});\n   if(sc.outputTranscription)said+=sc.outputTranscription.text||\"\";\n   if(sc.turnComplete&&first){var ar=(said.match(/[\u0600-\u06ff]/g)||[]).length,lat=(said.match(/[A-Za-z]/g)||[]).length,oth=(said.match(/[^\u0600-\u06ff\\sA-Za-z0-9.,!?\u060c\u061f%\\-'\"\u2026]/g)||[]).length;\n     res.push(\"Q\"+(q+1)+\": firstAudio \"+first+\"ms\"+(tool?\" (tool@\"+tool+\")\":\"\")+\" arabic=\"+ar+\" latin=\"+lat+\" other=\"+oth+\" said: \"+said.slice(0,90));tool=0;q++;if(q<Q.length)ask();else if(c.resume&&!c.did&&hv){c.did=1;clearTimeout(to);done=true;try{ws.close();}catch(e){}log(\"[\"+c.n+\"] part1 \"+res.join(\" || \"));resumeTest(hv,c,i);}else{clearTimeout(to);fin(\"OK\");}}\n  });};\n  ws.onclose=function(e){if(!done){clearTimeout(to);fin(\"CLOSED \"+e.code+\" \"+e.reason);}};\n }).voiceTestToken();}\nlog(\"Pulse voice lab\");run(0);\n\nfunction resumeTest(h,c,i){google.script.run.withFailureHandler(function(e){log(\"[RESUME] TOKEN ERROR \"+e.message);run(i+1);}).withSuccessHandler(function(s){\n var t0=performance.now(),ws=new WebSocket(s.url+\"?access_token=\"+encodeURIComponent(s.token)),said=\"\",first=0,tq=0,ok=false;\n var to=setTimeout(function(){log(\"[RESUME] TIMEOUT\");try{ws.close();}catch(e){}run(i+1);},30000);\n ws.onopen=function(){var setup={model:c.m,generationConfig:{responseModalities:[\"AUDIO\"],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:s.voice}}}},systemInstruction:{parts:[{text:SYS}]},tools:TOOLS,inputAudioTranscription:{},outputAudioTranscription:{},realtimeInputConfig:RT,sessionResumption:{handle:h},contextWindowCompression:{slidingWindow:{}}};ws.send(JSON.stringify({setup:setup}));};\n ws.onmessage=function(ev){(typeof ev.data===\"string\"?Promise.resolve(ev.data):ev.data.text()).then(function(t){var m=JSON.parse(t);\n  if(m.setupComplete){log(\"[RESUME] setup \"+Math.round(performance.now()-t0)+\"ms\");tq=performance.now();ws.send(JSON.stringify({clientContent:{turns:[{role:\"user\",parts:[{text:\"\u0623\u0646\u0627 \u0643\u0646\u062a \u0633\u0623\u0644\u062a\u0643 \u0639\u0646 \u0645\u064a\u0646 \u0645\u0636\u063a\u0648\u0637\u061f \u0642\u0648\u0644\u064a \u062a\u0627\u0646\u064a \u0628\u0627\u062e\u062a\u0635\u0627\u0631\"}]}],turnComplete:true}}));return;}\n  if(m.toolCall){var f=m.toolCall.functionCalls[0];log(\"[RESUME] (called tool again)\");ws.send(JSON.stringify({toolResponse:{functionResponses:[{id:f.id,name:f.name,response:{people:[{name:\"Sara\",pct:112},{name:\"Omar\",pct:40},{name:\"Mona\",pct:95}]}}]}}));return;}\n  var sc=m.serverContent;if(!sc)return;if(sc.modelTurn)(sc.modelTurn.parts||[]).forEach(function(p){if(p.inlineData&&!first)first=Math.round(performance.now()-tq);});\n  if(sc.outputTranscription)said+=sc.outputTranscription.text||\"\";\n  if(sc.turnComplete&&first&&!ok){ok=true;clearTimeout(to);log(\"[RESUME] OK firstAudio \"+first+\"ms said: \"+said.slice(0,120));try{ws.close();}catch(e){}setTimeout(function(){run(i+1);},800);}\n });};\n ws.onclose=function(e){if(!ok){clearTimeout(to);log(\"[RESUME] CLOSED \"+e.code+\" \"+e.reason);run(i+1);}};\n}).voiceTestToken();}\n" + '</script></body>';
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function verify_(idToken) {
  if (!idToken) throw new Error('no_token');
  const cache = CacheService.getScriptCache();
  const key = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken)).slice(0, 40);
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const isAt = /^ya29\./.test(idToken);
  const url = isAt ? 'https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(idToken) : 'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken);
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('bad_token');
  const t = JSON.parse(res.getContentText());
  const clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  const allowed = clientId ? String(clientId).split(',').map((x) => x.trim()) : [];
  const aud = t.aud || t.azp || '';
  if (!allowed.length || (allowed.indexOf(aud) < 0 && allowed.indexOf(t.azp || '') < 0)) throw new Error('wrong_audience');
  if (String(t.email_verified) !== 'true') throw new Error('email_not_verified');
  const domain = String(t.email).split('@')[1].toLowerCase();
  if (ALLOWED_DOMAINS.indexOf(domain) < 0) throw new Error('domain_not_allowed');
  const out = { email: String(t.email).toLowerCase(), name: t.name || '', picture: t.picture || '' };
  cache.put(key, JSON.stringify(out), 300);
  return out;
}

/* ------------------------------------------------------------------ sheet helpers */

function sheet_(name) { return SpreadsheetApp.getActive().getSheetByName(name); }
// Each sheet is read once per request (it used to be read several times — slow).
let MEMO = {};
function rows_(name) {
  if (MEMO[name]) return MEMO[name];
  const sh = sheet_(name); const v = sh.getDataRange().getValues(); const head = v.shift();
  return (MEMO[name] = v.map((r, i) => { const o = { _row: i + 2 }; head.forEach((h, j) => { o[h] = norm_(h, r[j]); }); return o; }));
}
// Sheets turns '71789433' into a number and '2026-11-29' into a Date on append, whatever the format.
// Normalise back so ids/weeks always compare as text.
const ID_KEYS = ['id', 'projectId', 'taskId', 'parent'];
const DAY_KEYS = ['week', 'start', 'end', 'due', 'otDate', 'workDate', 'packWeek'];
function norm_(key, v) {
  if (v instanceof Date) return DAY_KEYS.indexOf(key) >= 0 ? Utilities.formatDate(v, 'Africa/Cairo', 'yyyy-MM-dd') : v.toISOString();
  if (ID_KEYS.indexOf(key) >= 0 && v !== '' && v !== null) return String(v);
  return v;
}
function append_(name, obj) {
  delete MEMO[name];
  // leading apostrophe keeps ids/dates as plain text in the sheet
  sheet_(name).appendRow(TABS[name].map((h) => { const v = obj[h]; if (v === undefined) return ''; return (typeof v === 'string' && (ID_KEYS.indexOf(h) >= 0 || DAY_KEYS.indexOf(h) >= 0) && v) ? "'" + v : v; }));
  return obj;
}
function update_(name, row, obj) {
  delete MEMO[name];
  const sh = sheet_(name);
  TABS[name].forEach((h, j) => { if (obj[h] === undefined) return; const v = obj[h]; sh.getRange(row, j + 1).setValue((typeof v === 'string' && (ID_KEYS.indexOf(h) >= 0 || DAY_KEYS.indexOf(h) >= 0) && v) ? "'" + v : v); });
}
// The permission rule of createTask, checked for every task of a batch before anything is written (Dec 25).
function taskAllowed_(user) {
  const pmo = {}; rows_('Projects').forEach((x) => { if (String(x.type).trim().toUpperCase() === 'PMO') pmo[String(x.id)] = true; });
  return (t) => {
    const self = String((t && t.assignee) || '').toLowerCase() === user.email;
    if (!self && !pmo[String(t && t.projectId)] && !canManageProject_(user, t && t.projectId)) throw new Error('not_your_project');
  };
}
function uid_() { return 'x' + Utilities.getUuid().replace(/-/g, '').slice(0, 9); } // always has a letter
function settings_() {
  const s = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  rows_('Settings').forEach((r) => { try { s[r.key] = JSON.parse(r.value); } catch (e) { s[r.key] = r.value; } });
  ['tagline', 'hrEmail', 'casualPerYear', 'leaveNoticeDays', 'eventHoursPerDay', 'grandDayHours'].forEach((k) => { if (s[k] === undefined) s[k] = DEFAULT_SETTINGS[k]; });
  s.hashtags = s.hashtags || {}; Object.keys(DEFAULT_SETTINGS.hashtags).forEach((k) => { if (!s.hashtags[k]) s.hashtags[k] = DEFAULT_SETTINGS.hashtags[k]; });
  // task sizes, event-day hours and suggested tasks are managed here in code
  ['tagline', 'sizes', 'eventHoursPerDay', 'phases', 'packs'].forEach((k) => { s[k] = JSON.parse(JSON.stringify(DEFAULT_SETTINGS[k])); });
  return s;
}

function getUser_(email, who) {
  const list = rows_('Users');
  let u = list.find((r) => String(r.email).toLowerCase() === email);
  if (!u) {
    const parts = String(email || '').toLowerCase().split('@');
    if (parts.length === 2 && ALLOWED_DOMAINS.indexOf(parts[1]) >= 0) {
      const whoName = String((who && who.name) || '').toLowerCase().replace(/\s+/g, ' ').trim();
      // Same person on another company domain (same part before the @). Only one clear match counts.
      // A match by display name alone never opens a head / PM / admin account, and two matches mean "not sure": a new account.
      const byLocal = list.filter((r) => {
        const rp = String(r.email || '').toLowerCase().split('@');
        return rp.length === 2 && ALLOWED_DOMAINS.indexOf(rp[1]) >= 0 && rp[0] === parts[0];
      });
      const byName = whoName ? list.filter((r) => {
        const rp = String(r.email || '').toLowerCase().split('@');
        const rn = String(r.name || '').toLowerCase().replace(/\s+/g, ' ').trim();
        return rp.length === 2 && ALLOWED_DOMAINS.indexOf(rp[1]) >= 0 && rn && rn === whoName;
      }) : [];
      if (byLocal.length === 1) u = byLocal[0];
      else if (!byLocal.length && byName.length === 1 && !/superadmin|head|pm/.test(String(byName[0].roles))) u = byName[0];
    }
  }
  if (!u) { // first sign-in: coordinator by default
    u = append_('Users', { email, name: who.name, roles: email === SUPER_ADMIN ? 'superadmin,pm,coordinator' : 'coordinator', bdShare: 0, photo: who.picture, lastSeen: '', hashtagsOff: false, active: true });
    u._row = sheet_('Users').getLastRow();
  } else if (who.picture && u.photo !== who.picture) {
    update_('Users', u._row, { photo: who.picture }); u.photo = who.picture;
  }
  const canonEmail = String(u.email || email).toLowerCase();
  u.roleList = String(u.roles).split(',').map((s) => s.trim()).filter(String);
  if ((email === SUPER_ADMIN || canonEmail === SUPER_ADMIN) && u.roleList.indexOf('superadmin') < 0) u.roleList.push('superadmin');
  u.is = (r) => u.roleList.indexOf(r) >= 0 || (r !== 'superadmin' && u.roleList.indexOf('superadmin') >= 0);
  u.email = canonEmail;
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
// Working days are Sunday–Thursday. Returns the yyyy-MM-dd days of [start,end] that fall inside the week starting `week`.
function workDaysIn_(start, end, week) {
  const out = []; const w0 = new Date(week + 'T00:00:00'); const a = new Date(start + 'T00:00:00'); const b = new Date((end || start) + 'T00:00:00');
  for (let i = 0; i < 7; i++) { const d = new Date(w0); d.setDate(w0.getDate() + i); if (d >= a && d <= b && d.getDay() <= 4) out.push(d); }
  return out.length;
}
function workDayKeysIn_(start, end, week) {
  const out = []; const w0 = new Date(week + 'T00:00:00'); const a = new Date(start + 'T00:00:00'); const b = new Date((end || start) + 'T00:00:00');
  for (let i = 0; i < 7; i++) { const d = new Date(w0); d.setDate(w0.getDate() + i); if (d >= a && d <= b && d.getDay() <= 4) out.push(d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate()); }
  return out;
}
function countWorkDays_(start, end) {
  let n = 0; const a = new Date(start + 'T00:00:00'); const b = new Date((end || start) + 'T00:00:00');
  for (let d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) if (d.getDay() <= 4) n++;
  return n;
}
function summary_(email, week, ctx) {
  const s = ctx.settings;
  // approved time off lowers this week's capacity; event final days add long days
  // each day counts once, even if two requests cover it; cancelled event days don't count
  const offDays = {}; const evDays = {};
  (ctx.leaves || []).forEach((l) => {
    if (String(l.email).toLowerCase() !== email) return;
    if (l.type === 'event') { if (l.status !== 'cancelled') workDayKeysIn_(l.start, l.end, week).forEach((k) => { evDays[k] = 1; }); }
    else if (l.status === 'approved' || l.status === 'confirmed') workDayKeysIn_(l.start, l.end, week).forEach((k) => { offDays[k] = 1; });
  });
  const leaveDays = Object.keys(offDays).length; const eventDays = Object.keys(evDays).length;
  const cap = Math.max(s.hoursPerDay * (s.workDays - leaveDays), 0);
  const event = eventDays * (Number(s.eventHoursPerDay) || 10);
  const byProject = {};
  let tasks = 0; let planned = 0;
  // open tasks count too (Dec 2026): an open task is spread over the work days from today (or its start date) to its due date,
  // so a task due next Monday weighs on this week and next week. Overdue / no due date → all of it this week.
  // Done hours replace it when ticked.
  const curWeek = ctx._curWeek || (ctx._curWeek = weekStart_(new Date(), s));
  const today = ctx._today || (ctx._today = Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd'));
  const isYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
  ctx.tasks.forEach((t) => {
    if (String(t.assignee).toLowerCase() !== email) return;
    if (t.status === 'done' || t.status === 'longer') {
      if (t.week !== week) return;
      const h = Number(t.actualHours || t.hours) || 0; tasks += h;
      byProject[t.projectId] = (byProject[t.projectId] || 0) + h;
    } else if (t.status === 'open') {
      const full = Number(t.hours) || 0; if (!full) return;
      const start = isYmd(t.taskDate) && String(t.taskDate) > today ? String(t.taskDate) : today;
      const end = isYmd(t.due) && String(t.due) > start ? String(t.due) : start;
      const n = countWorkDays_(start, end);
      let h;
      if (!n) h = weekStart_(new Date(end + 'T12:00:00'), s) === week ? full : 0; // only weekend days: it sits in the due week
      else h = full * workDaysIn_(start, end, week) / n;
      if (!h) return;
      planned += h;
      byProject[t.projectId] = (byProject[t.projectId] || 0) + h;
    }
  });
  let extra = 0;
  ctx.extra.forEach((x) => { if (String(x.email).toLowerCase() === email && x.week === week) { extra += Number(x.hours) || 0; if (x.projectId) byProject[x.projectId] = (byProject[x.projectId] || 0) + (Number(x.hours) || 0); } });
  const m = ctx.meetings.find((r) => String(r.email).toLowerCase() === email && r.week === week);
  const meetings = m ? Number(m.hours) || 0 : 0;
  const u = ctx.users.find((r) => String(r.email).toLowerCase() === email) || {};
  const bd = (Number(u.bdShare) || 0) * s.hoursPerDay * s.workDays;
  const bdH = cap ? bd * cap / (s.hoursPerDay * s.workDays) : 0; // no BD time on days off
  const total = Math.round((tasks + planned + extra + meetings + bdH + event) * 10) / 10;
  return { week, capacity: cap, tasks, planned: Math.round(planned * 10) / 10, extra, meetings, bd: Math.round(bdH * 10) / 10, event, leaveDays, eventDays, total, pct: cap ? Math.round(total / cap * 100) : 0, byProject };
}
function context_() {
  return { settings: settings_(), tasks: rows_('Tasks'), extra: rows_('ExtraWork'), meetings: rows_('Meetings'), users: rows_('Users'), leaves: rows_('Leaves') };
}
// Job title shown everywhere (e.g. "Program Manager"); permissions still come from roles.
function titleOf_(u) {
  if (u && String(u.title || '').trim()) return String(u.title).trim();
  const r = String((u && u.roles) || '');
  if (/(^|,)\s*head/.test(r)) return 'Head of PMO';
  if (/(^|,)\s*pm/.test(r)) return /coordinator/.test(r) ? 'Project manager + coordinator' : 'Project manager';
  return 'Coordinator';
}
const isTrue_ = (v) => v === true || String(v).toUpperCase() === 'TRUE';
const active_ = (u) => u.active !== false && String(u.active).toUpperCase() !== 'FALSE';
// Extra hours balance: approved hours minus overtime-leave days already asked for (each day = one working day of hours).
function extraBalance_(email, s) {
  const list = (sheet_('ExtraHours') ? rows_('ExtraHours') : []).filter((x) => String(x.email).toLowerCase() === email);
  const approved = list.filter((x) => x.status === 'approved').reduce((a, x) => a + (Number(x.hours) || 0), 0);
  const pending = list.filter((x) => x.status === 'pending').reduce((a, x) => a + (Number(x.hours) || 0), 0);
  const used = rows_('Leaves').filter((l) => String(l.email).toLowerCase() === email && l.type === 'ot' && ['pending', 'approved', 'confirmed'].indexOf(l.status) >= 0)
    .reduce((a, l) => a + (Number(l.days) || 0) * (Number(s.hoursPerDay) || 8), 0);
  return { approved: Math.round(approved * 10) / 10, pending: Math.round(pending * 10) / 10, used: Math.round(used * 10) / 10, balance: Math.round((approved - used) * 10) / 10 };
}
function nameOf_(email) { const u = rows_('Users').find((x) => String(x.email).toLowerCase() === String(email).toLowerCase()); return u ? u.name : email; }
function leaveList_() {
  const users = rows_('Users'); const leaves = rows_('Leaves').filter((l) => l.status !== 'cancelled');
  const by = (e) => users.find((u) => String(u.email).toLowerCase() === String(e).toLowerCase()) || {};
  return leaves.map((l) => Object.assign({}, l, { _row: undefined, name: by(l.email).name || l.email, photo: by(l.email).photo || '', approverName: l.otApprover ? (by(l.otApprover).name || l.otApprover) : '', casualUsed: casualUsed_(String(l.email).toLowerCase(), leaves) }))
    .sort((a, b) => (a.status === 'pending') === (b.status === 'pending') ? String(b.createdAt).localeCompare(String(a.createdAt)) : a.status === 'pending' ? -1 : 1).slice(0, 120);
}
function extraList_(s) {
  if (!sheet_('ExtraHours')) return [];
  const users = rows_('Users');
  const by = (e) => users.find((u) => String(u.email).toLowerCase() === String(e).toLowerCase()) || {};
  return rows_('ExtraHours').filter((x) => x.status !== 'cancelled')
    .map((x) => Object.assign({}, x, { _row: undefined, name: by(x.email).name || x.email, photo: by(x.email).photo || '', title: titleOf_(by(x.email)), bal: extraBalance_(String(x.email).toLowerCase(), s).balance }))
    .sort((a, b) => (a.status === 'pending') === (b.status === 'pending') ? String(b.createdAt).localeCompare(String(a.createdAt)) : a.status === 'pending' ? -1 : 1).slice(0, 120);
}

/* ------------------------------------------------------------------ actions */

const ACTIONS = {
  load(user) {
    const ctx = context_(); const s = ctx.settings; const week = weekStart_(new Date(), s);
    const projects = rows_('Projects').filter((p) => p.active !== false && String(p.active).toUpperCase() !== 'FALSE');
    const mine = myProjects_(user).map((p) => p.id);
    const myTasks = ctx.tasks.filter((t) => String(t.assignee).toLowerCase() === user.email && (t.status === 'open' || t.status === 'notdone' || t.status === 'proposed' || t.week === week));
    const managed = ctx.tasks.filter((t) => mine.indexOf(t.projectId) >= 0);
    const reqs = rows_('TimeRequests').filter((r) => r.status === 'pending' && managed.some((t) => t.id === r.taskId));
    const myReqs = rows_('TimeRequests').filter((r) => String(r.requester).toLowerCase() === user.email && r.status === 'pending');
    const newTasks = myTasks.filter((t) => t.status === 'open' && (!user.lastSeen || new Date(t.createdAt) > new Date(user.lastSeen)));
    return {
      me: { email: user.email, name: user.name, roles: user.roleList, title: titleOf_(user), photo: user.photo, bdShare: Number(user.bdShare) || 0, hashtagsOff: user.hashtagsOff === true || String(user.hashtagsOff).toUpperCase() === 'TRUE' },
      settings: s, week, projects, managedProjectIds: mine,
      users: ctx.users.filter((u) => u.active !== false && String(u.active).toUpperCase() !== 'FALSE' && !/^management$/.test(String(u.roles).trim())).map((u) => ({ email: u.email, name: u.name, roles: String(u.roles).split(',').map((x) => x.trim()), title: titleOf_(u), photo: u.photo })),
      myTasks, managedTasks: managed.filter((t) => t.status !== 'canceled_forever' && t.status !== 'dropped' && (t.status !== 'done' || t.week === week)), pendingRequests: reqs, myRequests: myReqs,
      mySummary: summary_(user.email, week, ctx),
      myHistory: lastWeeks_(4, s).map((w) => summary_(user.email, w, ctx).pct),
      newTasks,
      myEvents: ctx.leaves.filter((l) => String(l.email).toLowerCase() === user.email && l.type === 'event' && l.status === 'recorded' && String(l.end || l.start) >= week).sort((a, b) => String(a.start).localeCompare(String(b.start))),
      myLeaves: ctx.leaves.filter((l) => String(l.email).toLowerCase() === user.email && l.type !== 'event').sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 30),
      casualUsed: casualUsed_(user.email, ctx.leaves),
      notifications: rows_('Notifications').filter((n) => String(n.email).toLowerCase() === user.email).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 25)
        .map((n) => ({ id: n.id, title: n.title, body: n.body, kind: n.kind, refId: n.refId, createdAt: n.createdAt, read: n.read === true || String(n.read).toUpperCase() === 'TRUE' })),
      pendingLeaves: (user.is('head') || user.is('superadmin')) ? ctx.leaves.filter((l) => l.status === 'pending').length : 0,
      // extra hours: my log + balance; the head gets both request lists in the same answer, so Requests opens instantly
      myExtra: (sheet_('ExtraHours') ? rows_('ExtraHours') : []).filter((x) => String(x.email).toLowerCase() === user.email && x.status !== 'cancelled').sort((a, b) => String(b.workDate).localeCompare(String(a.workDate))).slice(0, 40).map((x) => Object.assign({}, x, { _row: undefined })),
      extraBalance: extraBalance_(user.email, s),
      pendingExtra: (user.is('head') || user.is('superadmin')) && sheet_('ExtraHours') ? rows_('ExtraHours').filter((x) => x.status === 'pending').length : 0,
      requests: (user.is('head') || user.is('superadmin')) ? { list: leaveList_(), extra: extraList_(s) } : null,
      voiceSamplesReady: sheet_('VoiceSamples') ? rows_('VoiceSamples').map((v) => String(v.email || '').toLowerCase()).filter(Boolean) : [],
      meetingsLog: sheet_('MeetingsLog') ? rows_('MeetingsLog').slice(-20).reverse().map((m) => Object.assign({}, m, { _row: undefined })) : []
    };
  },

  // Super admin "View as": everyone's view in one request, so switching people is instant.
  loadAll(user) {
    if (!user.is('superadmin')) throw new Error('not_allowed');
    const out = {};
    rows_('Users').filter((u) => u.active !== false && String(u.active).toUpperCase() !== 'FALSE').forEach((u) => {
      const e = String(u.email).toLowerCase(); if (e === user.email) return;
      try { out[e] = ACTIONS.load(getUser_(e, { name: u.name, picture: '' })); } catch (err) { /* skip */ }
    });
    return out;
  },

  // The person opened their tasks: the one who assigned them sees a small "seen" mark.
  tasksSeen(user, p) {
    const ids = (Array.isArray(p.ids) ? p.ids : []).slice(0, 60).map(String); if (!ids.length) return 0;
    const mine = rows_('Tasks').filter((t) => ids.indexOf(String(t.id)) >= 0 && String(t.assignee).toLowerCase() === user.email && String(t.createdBy).toLowerCase() !== user.email);
    const by = {}; mine.forEach((t) => { const c = String(t.createdBy).toLowerCase(); (by[c] = by[c] || []).push(t.id); });
    Object.keys(by).forEach((c) => seenAdd_(c, by[c]));
    return mine.length;
  },

  markSeen(user) { update_('Users', user._row, { lastSeen: new Date().toISOString() }); return true; },

  createProject(user, p) {
    if (!(user.is('pm') || user.is('head'))) throw new Error('not_allowed');
    const managers = user.is('head') && p.managers ? p.managers : user.email;
    return append_('Projects', { id: uid_(), name: p.name, type: p.type, start: p.start, end: p.end, managers, teams: p.teams, participants: p.participants, partners: p.partners, judges: p.judges, active: true });
  },

  // Super admin opens or closes a project for a project manager (its tracks follow).
  // Being in `managers` gives every PM right on that project: assign, edit, delete, its numbers.
  // Super admin: every project, open or closed (closed ones are hidden from everyone else).
  allProjects(user) {
    if (!user.is('superadmin')) throw new Error('not_allowed');
    return rows_('Projects').map((x) => ({ id: String(x.id), name: x.name, type: x.type, parent: x.parent ? String(x.parent) : '', managers: x.managers,
      active: x.active !== false && String(x.active).toUpperCase() !== 'FALSE' }));
  },
  // Super admin: open or close a project (its tracks follow). Closing only hides it; tasks and history stay, and reopening brings it all back.
  setProjectActive(user, p) {
    if (!user.is('superadmin')) throw new Error('not_allowed');
    const all = rows_('Projects');
    const pr = all.find((x) => String(x.id) === String(p.projectId));
    if (!pr) throw new Error('no_project');
    const on = !!p.on;
    all.filter((x) => String(x.id) === String(pr.id) || String(x.parent) === String(pr.id)).forEach((x) => update_('Projects', x._row, { active: on }));
    return true;
  },
  setProjectManager(user, p) {
    if (!user.is('superadmin')) throw new Error('not_allowed');
    const email = String(p.email || '').trim().toLowerCase();
    if (!email) throw new Error('no_email');
    const all = rows_('Projects');
    const pr = all.find((x) => String(x.id) === String(p.projectId));
    if (!pr) throw new Error('no_project');
    const on = !!p.on;
    all.filter((x) => String(x.id) === String(pr.id) || String(x.parent) === String(pr.id)).forEach((x) => {
      const m = String(x.managers || '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);
      const next = on ? (m.indexOf(email) >= 0 ? m : m.concat([email])) : m.filter((v) => v !== email);
      if (next.join(', ') !== m.join(', ')) update_('Projects', x._row, { managers: next.join(', ') });
    });
    return true;
  },

  createTask(user, t) {
    // PMs assign on their projects; anyone can add a task for themselves (with an optional note)
    const self = String(t.assignee || '').toLowerCase() === user.email;
    // PMO Tasks (type PMO) is open to the whole team: anyone may give a task there to anyone (Ahmed, 17 Dec)
    const openProj = rows_('Projects').some((x) => String(x.id) === String(t.projectId) && String(x.type).trim().toUpperCase() === 'PMO');
    if (!self && !openProj && !canManageProject_(user, t.projectId)) throw new Error('not_your_project');
    const s = settings_();
    const hours = Number(t.hours) || s.sizes[t.size] || 3;
    const att = cleanAttachments_(t.attachments);
    const prio = PRIO_KEYS.indexOf(t.priority) >= 0 ? t.priority : 'plan';
    const todayD = Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd');
    const taskDate = /^\d{4}-\d{2}-\d{2}$/.test(String(t.taskDate || '')) ? String(t.taskDate) : todayD;
    const isDone = !!(t.alreadyDone && self);
    const st = isDone ? 'done' : (t.proposed && !self ? 'proposed' : 'open');
    const actH = isDone ? (Number(t.actualHours) > 0 ? Math.round(Number(t.actualHours) * 4) / 4 : hours) : '';
    const doneAt = isDone ? new Date().toISOString() : '';
    const wk = isDone ? weekStart_(new Date(taskDate + 'T12:00:00'), s) : '';
    const task = append_('Tasks', { id: uid_(), projectId: t.projectId, title: t.title, size: t.size, hours, assignee: String(t.assignee).toLowerCase(), createdBy: user.email, createdAt: new Date().toISOString(), due: t.due || '', status: st, actualHours: actH, reason: '', note: '', doneAt, week: wk, desc: String(t.desc || '').slice(0, 2000), attachments: att.length ? JSON.stringify(att) : '', priority: prio, pack: t.pack || '', packWeek: t.packWeek || '', taskDate });
    if (t.estimateReason) append_('EstimateLog', { taskId: task.id, from: s.sizes[t.size], to: hours, by: user.email, reason: t.estimateReason, at: new Date().toISOString() });
    if (isDone) { try { syncDailyOvertime_(user.email, taskDate); } catch (e) {} }
    if (!self) { try { const hasV = att.some((a) => a.type === 'voice'); ringAdd_(task.assignee, { kind: 'task', title: user.name + (st === 'proposed' ? ' (Meeting)' : ''), body: (hasV ? '🎙️ ' : '') + task.title, ref: task.id }); } catch (e) { /* extra */ } }
    return task;
  },

  // A whole weekly package in one request (one label = several tasks for one person, one project, one week)
  createTasks(user, p) {
    const list = Array.isArray(p.list) ? p.list.slice(0, 20) : [];
    if (!list.length) throw new Error('nothing_to_add');
    list.forEach(taskAllowed_(user)); // all or nothing (Dec 25): a task that would be refused stops the save before any task is written
    return list.map((t) => ACTIONS.createTask(user, t));
  },

  // Edit a task after creating it: the person who created it, or a manager of the project.
  updateTask(user, p) {
    const t = rows_('Tasks').find((r) => r.id === p.taskId);
    if (!t) throw new Error('task_not_found');
    if (String(t.createdBy).toLowerCase() !== user.email && !canManageProject_(user, t.projectId)) throw new Error('not_allowed');
    const ch = {};
    if (p.title !== undefined && String(p.title).trim()) ch.title = String(p.title).trim().slice(0, 200);
    if (p.desc !== undefined) ch.desc = String(p.desc).slice(0, 2000);
    if (p.due !== undefined) ch.due = /^\d{4}-\d{2}-\d{2}$/.test(String(p.due)) ? p.due : '';
    if (p.priority !== undefined && PRIO_KEYS.indexOf(p.priority) >= 0) ch.priority = p.priority;
    if (p.hours !== undefined && Number(p.hours) > 0 && Number(p.hours) !== Number(t.hours)) {
      ch.hours = Math.round(Number(p.hours) * 4) / 4;
      if (t.status === 'done') ch.actualHours = ch.hours;
      append_('EstimateLog', { taskId: t.id, from: t.hours, to: ch.hours, by: user.email, reason: 'Edited', at: new Date().toISOString() });
    }
    if (p.projectId && String(p.projectId) !== String(t.projectId) && (String(t.assignee).toLowerCase() === user.email || canManageProject_(user, p.projectId))) ch.projectId = p.projectId;
    update_('Tasks', t._row, ch);
    return Object.assign({}, t, ch, { _row: undefined });
  },

  // A package left open after its week: move what's left to this week, or drop it.
  carryPack(user, p) {
    const s = settings_(); const week = weekStart_(new Date(), s);
    const thu = new Date(week + 'T00:00:00'); thu.setDate(thu.getDate() + 4);
    const due = Utilities.formatDate(thu, 'Africa/Cairo', 'yyyy-MM-dd');
    let n = 0;
    rows_('Tasks').filter((t) => t.pack === p.pack && t.packWeek === p.packWeek && String(t.assignee).toLowerCase() === user.email && (t.status === 'open' || t.status === 'notdone'))
      .forEach((t) => { update_('Tasks', t._row, p.drop ? { status: 'dropped', reason: 'Dropped' } : { packWeek: week, due, status: 'open' }); n++; });
    return { moved: n };
  },

  setTaskStatus(user, p) {
    const t = rows_('Tasks').find((r) => r.id === p.taskId);
    if (!t) throw new Error('task_not_found');
    const own = String(t.assignee).toLowerCase() === user.email;
    if (!own && !canManageProject_(user, t.projectId)) throw new Error('not_allowed');
    const s = settings_(); const now = new Date();
    const workDay = /^\d{4}-\d{2}-\d{2}$/.test(String(t.taskDate || '')) ? String(t.taskDate) : (t.doneAt ? Utilities.formatDate(new Date(t.doneAt), 'Africa/Cairo', 'yyyy-MM-dd') : Utilities.formatDate(now, 'Africa/Cairo', 'yyyy-MM-dd'));
    // The day the hours count on when a task is closed (Dec 25): the day it was finished, so a task planned on Thursday and
    // finished on Sunday counts in Sunday's week and stays in My tasks. A task added after its date (logged for a past day) keeps its date.
    const todayC = Utilities.formatDate(now, 'Africa/Cairo', 'yyyy-MM-dd');
    const madeDay = t.createdAt ? Utilities.formatDate(new Date(t.createdAt), 'Africa/Cairo', 'yyyy-MM-dd') : '';
    const tDay = /^\d{4}-\d{2}-\d{2}$/.test(String(t.taskDate || '')) ? String(t.taskDate) : (t.taskDate && !isNaN(new Date(t.taskDate)) ? Utilities.formatDate(new Date(t.taskDate), 'Africa/Cairo', 'yyyy-MM-dd') : '');
    const backDated = !!(tDay && madeDay && madeDay > tDay);
    const finishDay = backDated ? tDay : todayC;
    if (p.status === 'done') {
      const ah = Number(p.actualHours) > 0 ? Math.round(Number(p.actualHours) * 4) / 4 : Number(t.hours);
      update_('Tasks', t._row, { status: 'done', actualHours: ah, note: p.note !== undefined ? String(p.note || '').slice(0, 400) : t.note, doneAt: now.toISOString(), week: weekStart_(new Date(finishDay + 'T12:00:00'), s) });
      try { syncDailyOvertime_(String(t.assignee).toLowerCase(), finishDay); } catch (e) {}
    } else if (p.status === 'longer') {
      const to = Number(t.hours) + Number(p.extraHours || 0);
      update_('Tasks', t._row, { status: 'longer', actualHours: t.hours, reason: p.reason, note: p.note || '', doneAt: now.toISOString(), week: weekStart_(now, s) });
      append_('TimeRequests', { id: uid_(), taskId: t.id, requester: user.email, kind: 'longer', fromHours: t.hours, toHours: to, reason: p.reason, note: p.note || '', status: 'pending', createdAt: now.toISOString() });
    } else if (p.status === 'notdone' || p.status === 'canceled_forever') {
      update_('Tasks', t._row, { status: p.status, reason: p.reason || '', note: p.note || '', doneAt: (p.status === 'canceled_forever' || p.status === 'notdone') ? now.toISOString() : '', week: '' });
      try { syncDailyOvertime_(String(t.assignee).toLowerCase(), workDay); } catch (e) {}
    } else if (p.status === 'open') {
      update_('Tasks', t._row, { status: 'open', reason: '', note: '', week: '', doneAt: '' });
      try { syncDailyOvertime_(String(t.assignee).toLowerCase(), workDay); } catch (e) {}
    }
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

  // ---------- Check in / Check out timer ----------
  // Check in at 6 PM or later: counts as Extra hours whole, sent at 3 AM (or at Check out if that is after 3 AM).
  // Over 8 hours in the day: the person is asked at Check out; Yes sends the request to the head of PMO at once, No sends nothing.
  checkIn(user, p) {
    if (!sheet_('CheckIns')) ensureTab_('CheckIns', TABS.CheckIns);
    ciCols_(); delete MEMO.CheckIns;
    const now = new Date();
    rows_('CheckIns').filter((r) => String(r.email).toLowerCase() === user.email && !r.outAt).forEach((r) => update_('CheckIns', r._row, { outAt: 'none' })); // a forgotten one is never counted
    return append_('CheckIns', { id: uid_(), email: user.email, workDate: workDay_(now), inAt: now.toISOString(), outAt: '', extra: extraTime_(now), projects: JSON.stringify(ciProjects_(p.projects)), createdAt: now.toISOString() });
  },
  // Before Check out: the day's timer so far (this session up to now included), so the app can ask about extra hours.
  checkOutAsk(user) {
    if (!sheet_('CheckIns')) return { open: false };
    delete MEMO.CheckIns;
    const open = ciOpen_(user.email); if (!open) return { open: false };
    const now = new Date(); const limit = Number(settings_().hoursPerDay) || 8;
    const day = String(open.workDate);
    const list = rows_('CheckIns').filter((r) => String(r.email).toLowerCase() === user.email && String(r.workDate) === day && r.outAt && r.outAt !== 'none')
      .concat([Object.assign({}, open, { outAt: now.toISOString() })]);
    const h = ciDayHours_(list, limit);
    // a check in after 6 PM is extra anyway: no question
    return { open: true, workDate: day, inAt: open.inAt, stale: day < workDay_(now), limit, total: r1_(h.normal.reduce((a, r) => a + ciLen_(r), 0)), over: r1_(h.normalOver), extraSession: ciIsX_(open), ask: !ciIsX_(open) && h.normalOver > 0 };
  },
  // Forgot to Check out on an earlier day, asked at the next Check in.
  // finish 'ontime': closed with no Extra hours. finish 'HH:MM' (Cairo, before 3 AM = the night after): closed at that time;
  // a normal check in counts its hours past 8 (as a Yes), an after-6 check in counts whole. The request goes now.
  closeForgotten(user, p) {
    if (!sheet_('CheckIns')) return { ok: false };
    ciCols_(); delete MEMO.CheckIns;
    const open = ciOpen_(user.email); const now = new Date();
    if (!open || String(open.workDate) >= workDay_(now)) return { ok: false };
    const day = String(open.workDate);
    if (p.finish === 'ontime') { update_('CheckIns', open._row, { outAt: 'none', overtime: 'no' }); return { ok: true, workDate: day, extraHours: 0 }; }
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(p.finish || '')); if (!m) throw new Error('bad_time');
    const hh = Number(m[1]), mm = Number(m[2]); if (hh > 23 || mm > 59) throw new Error('bad_time');
    const base = new Date(day + 'T12:00:00Z'); if (hh < 3) base.setUTCDate(base.getUTCDate() + 1);
    const ymdOut = Utilities.formatDate(base, 'UTC', 'yyyy-MM-dd');
    const off = Utilities.formatDate(new Date(ymdOut + 'T12:00:00Z'), 'Africa/Cairo', 'XXX'); // +02:00 / +03:00
    const out = new Date(ymdOut + 'T' + String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + ':00' + off);
    if (!(out > new Date(open.inAt)) || out > now) throw new Error('bad_time');
    update_('CheckIns', open._row, { outAt: out.toISOString(), overtime: ciIsX_(open) ? '' : 'yes' });
    let sent = 0; try { sent = closeDayFor_(user.email, day); } catch (e) {}
    return { ok: true, workDate: day, extraHours: sent };
  },
  // overtime: true (Yes, count it) sends the Extra hours request now; false (No, forgot the timer) sends nothing.
  checkOut(user, p) {
    if (!sheet_('CheckIns')) return { ok: false };
    ciCols_(); delete MEMO.CheckIns;
    const open = ciOpen_(user.email);
    if (!open) return { ok: false };
    const now = new Date();
    const projects = ciMergeProjects_(ciParse_(open.projects), ciProjects_(p.projects));
    const overtime = p.overtime === true ? 'yes' : p.overtime === false ? 'no' : '';
    update_('CheckIns', open._row, { outAt: now.toISOString(), projects: JSON.stringify(projects), overtime });
    let sent = 0;
    // Yes: send now. Checked out after that day was already closed at 3 AM: work it out now.
    if (overtime === 'yes' || String(open.workDate) < workDay_(now)) { try { sent = closeDayFor_(user.email, String(open.workDate)); } catch (e) {} }
    return { ok: true, workDate: open.workDate, extraHours: sent };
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
    if (!(user.is('pm') || user.is('head') || user.is('management'))) throw new Error('not_allowed');
    const ctx = context_(); const s = ctx.settings;
    const weeks = lastWeeks_(Number(p.weeks) || 4, s);
    const projects = rows_('Projects');
    const mine = myProjects_(user).map((x) => x.id);
    const full = user.is('head') || user.is('superadmin') || user.is('management'); // management: read-only view of the whole department
    const people = ctx.users.filter((u) => u.active !== false && String(u.active).toUpperCase() !== 'FALSE' && !/^(head|management)$/.test(String(u.roles).trim())).map((u) => {
      const email = String(u.email).toLowerCase();
      const hist = weeks.map((w) => summary_(email, w, ctx));
      const now = hist[hist.length - 1];
      const byProject = Object.keys(now.byProject).map((id) => {
        const pr = projects.find((x) => x.id === id) || {};
        const visible = full || mine.indexOf(id) >= 0;
        return { projectId: id, name: visible ? pr.name : 'Other projects', hours: now.byProject[id], mine: mine.indexOf(id) >= 0 };
      });
      return { email, name: u.name, roles: String(u.roles).split(',').map((x) => x.trim()), title: titleOf_(u), photo: u.photo, bdShare: Number(u.bdShare) || 0, hashtagsOff: String(u.hashtagsOff).toUpperCase() === 'TRUE', weeks: hist.map((h) => ({ week: h.week, total: h.total, pct: h.pct, meetings: h.meetings, bd: h.bd, extra: h.extra, tasks: h.tasks, event: h.event, leaveDays: h.leaveDays, capacity: h.capacity })), byProject };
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
    if (!(user.is('pm') || user.is('head') || user.is('management'))) throw new Error('not_allowed');
    const dash = ACTIONS.getDashboard(user, { weeks: p.weeks || 2 });
    const ctx = context_();
    const weeks = dash.weeks;
    let people = dash.people;
    const targets = (Array.isArray(p.targets) && p.targets.length ? p.targets : [p.target]).map((x) => String(x || '').toLowerCase());
    if (p.scope === 'person' || p.scope === 'people') people = people.filter((x) => targets.indexOf(x.email) >= 0);
    if (p.scope === 'managers') people = people.filter((x) => x.roles.indexOf('pm') >= 0);
    if (p.scope === 'coordinators') people = people.filter((x) => x.roles.indexOf('coordinator') >= 0);
    const emails = people.map((x) => x.email);
    const tasks = ctx.tasks.filter((t) => emails.indexOf(String(t.assignee).toLowerCase()) >= 0 && (weeks.indexOf(t.week) >= 0 || t.status === 'notdone' || t.status === 'open'));
    if (!p.noLog) append_('Reports', { id: uid_(), scope: p.scope, target: targets.join(','), from: weeks[0], to: weeks[weeks.length - 1], createdBy: user.email, createdAt: new Date().toISOString() });
    return { weeks, people, tasks, projects: rows_('Projects').map((x) => ({ id: x.id, name: x.name, teams: x.teams, partners: x.partners, parent: x.parent || '' })), reasons: dash.reasons || {}, longerShare: dash.longerShare || 0 };
  },

  // Wednesday summary: send it now (to the head of PMO), or a test copy to yourself.
  sendWeeklySummary(user, p) {
    if (!(user.is('head') || user.is('superadmin'))) throw new Error('not_allowed');
    const to = p.test ? [user.email] : heads_();
    return weeklySummary_(to, user.name, !!p.test);
  },

  marsadSummary(user, p) {
    const url = PropertiesService.getScriptProperties().getProperty('MARSAD_API_URL');
    if (!url) return { configured: false, projects: [] };
    const cache = CacheService.getScriptCache();
    const skey = 'marsad:sum:' + String(user.email || '').toLowerCase(); // one saved copy per person: MARSAD answers each person with what they may see (Dec 25)
    if (!(p && p.fresh)) { const hit = cache.get(skey); if (hit) return JSON.parse(hit); }
    const res = marsadPost_(url, user._idToken, { action: 'summary', fresh: !!(p && p.fresh) });
    const raw = res.projects || {};
    const list = Object.keys(raw).map((id) => {
      const d = raw[id] || {};
      return { id, name: marsadName_(id), error: d.error || '', status: d.status || '', opens: d.opens || '', teams: d.teams || 0, pending: d.pending || 0, people: d.people || 0, girlsPct: d.girlsPct, weekNew: d.weekNew || 0, prevWeekNew: d.prevWeekNew || 0, byTrack: d.byTrack || null, byLevel: d.byLevel || null };
    });
    const out = { configured: true, projects: list, updated: new Date().toISOString() };
    cache.put(skey, JSON.stringify(out), 300);
    return out;
  },

  marsadDetails(user, p) {
    const url = PropertiesService.getScriptProperties().getProperty('MARSAD_API_URL');
    if (!url) return { configured: false, projects: [] };
    const cache = CacheService.getScriptCache();
    const want = String((p && p.project) || '').trim().toLowerCase();
    const ckey = 'marsad:det:' + String(user.email || '').toLowerCase() + ':' + (want || 'all'); // per person (Dec 25)
    if (!(p && p.fresh)) { const hit = cache.get(ckey); if (hit) return JSON.parse(hit); }
    const sum = marsadPost_(url, user._idToken, { action: 'summary', fresh: !!(p && p.fresh) });
    const ids = Object.keys(sum.projects || {}).filter((id) => !want || id.toLowerCase() === want || marsadName_(id).toLowerCase().indexOf(want) >= 0);
    const projects = ids.slice(0, 8).map((id) => {
      try {
        const d = marsadPost_(url, user._idToken, { action: 'project', id, fresh: !!(p && p.fresh) }).project || {};
        const teams = (d.lists && d.lists.teams) || [];
        const pendingKits = teams.filter((t) => t.paid && t.kit && t.kit !== 'Has a kit' && !t.shipped).slice(0, 25).map((t) => ({ team: t.team, kit: t.kit, track: t.track || '' }));
        return { id, name: marsadName_(id), registered_or_paid: d.teams || 0, pending_or_unpaid: d.pending || 0, target: d.target || null, target_range: d.targetRange || null, last_year: d.lastYear || null, people: d.people || null, girls_pct: d.girlsPct, week_new: d.weekNew || 0, by_track: d.byTrack || null, by_level: d.byLevel || null, funnel_before_after_filtration: d.funnel || null, kits_summary: d.kits || null, kit_shipping: d.kitShipping || null, pending_kits_not_shipped: pendingKits };
      } catch (e) { return { id, name: marsadName_(id), error: String(e.message || e) }; }
    });
    const out = { configured: true, projects };
    cache.put(ckey, JSON.stringify(out), 90);
    return out;
  },

  savePushToken(user, p) {
    const kind = String((p && p.kind) || 'fcm');
    const tok = typeof (p && p.token) === 'string' ? p.token : JSON.stringify((p && p.token) || '');
    if (!tok) return false;
    const sh = sheet_('PushTokens') || ensureTab_('PushTokens', TABS.PushTokens);
    const rows = sh.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).toLowerCase() === user.email && String(rows[i][1]) === kind && String(rows[i][2]) === tok) {
        sh.getRange(i + 1, 4).setValue(new Date().toISOString());
        return true;
      }
    }
    sh.appendRow([user.email, kind, tok, new Date().toISOString()]);
    return true;
  },

  meetingNotify(user, p) {
    const list = (p && Array.isArray(p.attendees) ? p.attendees : []).map((x) => String(x || '').toLowerCase()).filter(Boolean);
    const users = read_('Users').map((u) => String(u.email || '').toLowerCase());
    const title = String((p && p.title) || 'Team meeting');
    const when = String((p && p.when) || '');
    const where = (p && p.mode === 'online') ? 'Online · Google Meet' : String((p && p.location) || 'DSQR Room');
    const ref = String((p && (p.meetLink || p.htmlLink)) || '');
    let count = 0;
    list.forEach((em) => {
      if (em === user.email || /\.demo@/.test(em) || !users.includes(em)) return;
      notify_(em, 'meeting', user.name + ' حدد ميتينج', title + ' · ' + when + ' · ' + where, ref);
      count++;
    });
    return { notified: count };
  },

  saveVoiceSample(user, p) {
    const b64 = String((p && p.audioBase64) || '');
    const rawMime = String((p && p.mimeType) || 'audio/webm').split(';')[0].trim().toLowerCase();
    const mime = rawMime === 'audio/x-m4a' ? 'audio/mp4' : (rawMime || 'audio/webm');
    if (!b64 || b64.length > 350000) throw new Error('voice_sample_invalid_size');
    const chunks = b64.match(/.{1,45000}/g) || [b64];
    if (chunks.length > 7) throw new Error('voice_sample_invalid_size');
    const sh = sheet_('VoiceSamples') || ensureTab_('VoiceSamples', TABS.VoiceSamples);
    if (sh.getLastColumn() < TABS.VoiceSamples.length) sh.getRange(1, 1, 1, TABS.VoiceSamples.length).setValues([TABS.VoiceSamples]);
    const now = new Date().toISOString();
    const tail = [chunks[0] || '', now, chunks[1] || '', chunks[2] || '', chunks[3] || '', chunks[4] || '', chunks[5] || '', chunks[6] || ''];
    const rows = sh.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).toLowerCase() === user.email) {
        sh.getRange(i + 1, 2, 1, 9).setValues([[mime].concat(tail)]);
        return true;
      }
    }
    sh.appendRow([user.email, mime].concat(tail));
    return true;
  },

  analyzeMeeting(user, p) {
    const isMgr = user.is('pm') || user.is('head') || user.is('superadmin');
    const key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
    if (!key) throw new Error('gemini_not_configured');
    const b64 = String((p && p.audioBase64) || '');
    if (!b64) throw new Error('missing_audio');
    const users = rows_('Users').filter((u) => active_(u) && !/\.demo@/.test(String(u.email)));
    const att = Array.isArray(p.attendees) && p.attendees.length ? p.attendees.map((x) => String(x).toLowerCase()) : [];
    const whoList = users.map((u) => '- ' + u.name + ' (' + u.email + ', ' + titleOf_(u) + ')' + (att.indexOf(String(u.email).toLowerCase()) >= 0 ? ' [IN MEETING]' : '')).join('\n');
    const projs = rows_('Projects').filter((x) => active_(x));
    const leafProjs = projs.filter((x) => !projs.some((c) => String(c.parent) === String(x.id)));
    const projList = leafProjs.map((x) => '- ' + x.id + ': ' + x.name + (x.parent ? ' (parent ' + x.parent + ')' : '')).join('\n');
    const guests = Array.isArray(p.guests) ? p.guests.filter((g) => g && g.name) : [];
    const guestList = guests.length ? '\nEXTERNAL GUESTS (NOT in Pulse — log their commitments in guest_commitments):\n' + guests.map((g) => '- ' + g.name + ' (' + (g.dept || 'External') + ')').join('\n') : '';
    const prompt = 'You are GIE Pulse Meeting Analyst listening to an Egyptian Arabic / English PMO meeting at GIE.\n'
      + (p.title ? 'Meeting topic: ' + p.title + '\n' : '')
      + (p.projectHint ? 'Main project id hint: ' + p.projectHint + '\n' : '')
      + 'TEAM MEMBERS (PMO Pulse users):\n' + whoList + guestList + '\n\nPROJECTS:\n' + projList + '\n\n'
      + 'INSTRUCTIONS:\n'
      + '1. ACOUSTIC SPEAKER DIARIZATION FIRST: Before extracting tasks, analyze WHO actually spoke in the recording. Compare each voice timbre and phonetic profile against the labeled reference voice clips provided below. Note: [IN MEETING] comes from Calendar invites, so someone invited might actually be ABSENT today — NEVER attribute speech to an invited person unless their voice genuinely matches their reference clip or they are clearly introduced/addressed in the audio. List who actually spoke in "speakers_heard" and list any [IN MEETING] people whose voice was NOT heard in "absent_invited". Any speaker NOT matching a present PMO voice clip belongs to EXTERNAL GUESTS (identify which guest by spoken names and department like Marketing/Art/IT).\n'
      + '2. EGYPTIAN ARABIC FLUENCY: Understand natural Egyptian Arabic (عامية مصرية), mixed English/Franco PMO terms, side remarks, and context. Write summary and decisions in clear, organized Egyptian Arabic.\n'
      + '3. STRICT FILTER — STORY/CHAT vs REAL TASK: People in Egyptian meetings tell stories ("كان حصل كذا..."), vent, brainstorm loosely ("ممكن نبقى...", "يا ريت لو..."), joke, or give progress updates ("خلصت كذا", "كلمت فلان"). NEVER turn casual talk, storytelling, hypothetical ideas, or past/ongoing STATUS UPDATES into action items! Put past/current progress only into "status_updates".\n'
      + '4. Only extract an "action_item" when there is a CLEAR, AGREED commitment or explicit assignment to a PMO TEAM MEMBER (e.g., "أنا هعمل كذا", "فلان هيتابع كذا", "لازم تبعت كذا يوم...") under the exact assignee_email.\n'
      + '5. Put commitments/deliverables for EXTERNAL GUESTS (Marketing, Art, IT, etc.) into "guest_commitments" ({who, dept, what, project_id}).\n'
      + '6. Write each action item title and desc LITERALLY with exact numbers, deliverables, names, and dates mentioned (never vague).\n'
      + '7. Pick project_id from PROJECTS, size from [easy, medium, hard, veryLarge, grandDay], priority from [do, plan, quick, later].\n'
      + 'Return pure JSON with keys: speakers_heard (array of {name, email, method, note} where method is voice_print|named_in_audio|guest), absent_invited (array of names), summary (string), decisions (array of strings), status_updates (array of {who, what}), action_items (array of {assignee_email, assignee_name, project_id, title, desc, size, priority, due}), guest_commitments (array of {who, dept, what, project_id}).';
    const parts = [{ text: prompt }];
    // Attach saved voice prints: when Calendar/user tagged >1 attendee, ONLY attach [IN MEETING] attendees so absent members cannot cause false voice matches
    const vs = sheet_('VoiceSamples') ? rows_('VoiceSamples') : [];
    const vsUse = att.length > 1
      ? vs.filter((r) => att.indexOf(String(r.email || '').toLowerCase()) >= 0 && r.audio)
      : vs.filter((r) => r.audio);
    vsUse.slice(0, 8).forEach((r) => {
      const u = users.find((x) => String(x.email).toLowerCase() === String(r.email).toLowerCase());
      if (!u) return;
      const fullAudio = [r.audio, r.c1, r.c2, r.c3, r.c4, r.c5, r.c6].map((x) => String(x || '')).join('');
      const vm = String(r.mime || 'audio/webm').split(';')[0].trim().toLowerCase();
      parts.push({ text: 'Acoustic reference voice clip for PMO member "' + u.name + '" (email: ' + u.email + ', role: ' + titleOf_(u) + ', Calendar RSVP: ' + (att.indexOf(String(u.email).toLowerCase()) >= 0 ? 'IN MEETING' : 'NOT TAGGED') + '). Match this timbre and speech cadence:' });
      parts.push({ inlineData: { mimeType: vm === 'audio/x-m4a' ? 'audio/mp4' : (vm || 'audio/webm'), data: fullAudio } });
    });
    const mtMime = String((p && p.mimeType) || 'audio/webm').split(';')[0].trim().toLowerCase();
    parts.push({ text: 'Now perform speaker diarization and analyze this full meeting recording:' });
    parts.push({ inlineData: { mimeType: mtMime === 'audio/x-m4a' ? 'audio/mp4' : (mtMime || 'audio/webm'), data: b64 } });
    const models = textModels_(key).concat(['models/gemini-flash-latest']).filter((m, i, a) => m && a.indexOf(m) === i).slice(0, 4);
    const body = { contents: [{ parts: parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.1 } };
    let res = null; let code = 0;
    for (let mi = 0; mi < models.length; mi++) {
      res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/' + models[mi] + ':generateContent', { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, payload: JSON.stringify(body), muteHttpExceptions: true });
      code = res.getResponseCode();
      if (code === 200) break;
    }
    if (code !== 200) throw new Error('gemini_error_' + code + ' ' + String(res ? res.getContentText() : '').slice(0, 120));
    const j = JSON.parse(res.getContentText() || '{}');
    const txt = (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.map((x) => x.text || '').join('');
    const cleaned = txt.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    let parsed;
    try { parsed = JSON.parse(cleaned); } catch (e) {
      const m = cleaned.match(/\{[\s\S]*\}/);
      if (m) { try { parsed = JSON.parse(m[0]); } catch (e2) { throw new Error('meeting_parse_failed'); } }
      else throw new Error('meeting_parse_failed');
    }
    if (!isMgr && Array.isArray(parsed.action_items)) {
      parsed.action_items = parsed.action_items.filter((it) => String(it.assignee_email || '').toLowerCase() === user.email);
    }
    return parsed;
  },

  // ---- My projects + Evaluation (in "HR & Time off") — only ever the signed-in person's own work ----
  myRecord(user, p) {
    const all = recordTasks_(user.email);
    const cur = quarterOf_(Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd'));
    const quarters = all.map((t) => t.q).concat([cur]).filter((q, i, a) => a.indexOf(q) === i).sort().reverse();
    const q = /^\d{4}-Q[1-4]$/.test(String(p.q || '')) ? String(p.q) : cur;
    const tasks = all.filter((t) => t.q === q);
    const c = recordRow_(user.email, q);
    let ai = null; try { ai = c && c.ai ? JSON.parse(c.ai) : null; } catch (e) { ai = null; }
    return { quarters, q, months: quarterMonths_(q), projects: recordProjects_(tasks).map((x) => Object.assign({}, x, { tasks: [] })), hash: recordHash_(tasks), ai, aiHash: c ? String(c.hash || '') : '', edited: !!(c && (c.edited === true || String(c.edited).toUpperCase() === 'TRUE')),
      me: { name: user.name, title: titleOf_(user) } };
  },
  // Writes (or rewrites) the story and the evaluation text from the quarter's real tasks.
  myRecordAi(user, p) {
    const q = /^\d{4}-Q[1-4]$/.test(String(p.q || '')) ? String(p.q) : quarterOf_(Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd'));
    const tasks = recordTasks_(user.email).filter((t) => t.q === q);
    if (!tasks.length) throw new Error('no_tasks_in_quarter');
    const projects = recordProjects_(tasks);
    const ai = recordWrite_(user, q, projects);
    const hash = recordHash_(tasks);
    recordSave_(user.email, q, hash, ai, false);
    return { ai, aiHash: hash, edited: false };
  },
  // The person's own edits to the evaluation text (kept, so a later visit shows them).
  myRecordSave(user, p) {
    const q = String(p.q || ''); if (!/^\d{4}-Q[1-4]$/.test(q)) throw new Error('bad_quarter');
    const ai = p.ai || {}; const txt = JSON.stringify(ai);
    if (txt.length > 45000) throw new Error('too_long');
    const c = recordRow_(user.email, q);
    recordSave_(user.email, q, c ? String(c.hash || '') : '', ai, true);
    return { ok: true };
  },

  saveMeeting(user, p) {
    ensureTab_('MeetingsLog', TABS.MeetingsLog);
    // The same meeting sent twice (Save pressed again after an error or a slow answer) is saved once (Dec 25).
    const once = p.reqId ? 'mtg:' + user.email + ':' + String(p.reqId).slice(0, 40) : '';
    if (once) { const hit = CacheService.getScriptCache().get(once); if (hit) return JSON.parse(hit); }
    const id = uid_();
    const list = Array.isArray(p.tasks) ? p.tasks.slice(0, 20) : [];
    list.forEach(taskAllowed_(user)); // all or nothing: checked before any task or the meeting is written
    const created = list.map((t) => ACTIONS.createTask(user, Object.assign({}, t, { proposed: String(t.assignee || '').toLowerCase() !== user.email })));
    const rec = append_('MeetingsLog', {
      id,
      title: String(p.title || 'Team meeting').slice(0, 160),
      projectId: String(p.projectId || ''),
      recordedBy: user.email,
      recordedAt: new Date().toISOString(),
      attendees: JSON.stringify(p.attendees || []),
      guests: JSON.stringify(p.guests || []),
      summary: String(p.summary || '').slice(0, 4000),
      decisions: JSON.stringify(p.decisions || []),
      statusUpdates: JSON.stringify(p.status_updates || []),
      actionItems: JSON.stringify(list.map((t) => ({ title: t.title, assignee: t.assignee, projectId: t.projectId, size: t.size, priority: t.priority }))),
      guestCommitments: JSON.stringify(p.guest_commitments || [])
    });
    const out = { meeting: rec, created: created.length };
    if (once) { try { CacheService.getScriptCache().put(once, JSON.stringify(out), 1800); } catch (e) {} }
    return out;
  },

  respondMeetingTask(user, p) {
    const ids = Array.isArray(p.ids) ? p.ids.map(String) : [String(p.taskId || '')];
    const accept = p.decision === 'accept';
    const reason = String(p.reason || '').trim().slice(0, 300);
    const rows = rows_('Tasks');
    let count = 0;
    ids.forEach((id) => {
      const t = rows.find((r) => String(r.id) === id && String(r.assignee).toLowerCase() === user.email && r.status === 'proposed');
      if (!t) return;
      update_('Tasks', t._row, { status: accept ? 'open' : 'declined', reason: accept ? '' : reason });
      if (!accept && t.createdBy && String(t.createdBy).toLowerCase() !== user.email) {
        try { notify_(String(t.createdBy).toLowerCase(), user.name + ' declined meeting task', t.title + (reason ? ' — ' + reason : ''), 'meetingDecline', t.id); } catch (e) {}
      }
      count++;
    });
    return { count, accept };
  },

  setRole(user, p) {
    if (!(user.is('superadmin') || user.is('head'))) throw new Error('not_allowed');
    const u = rows_('Users').find((r) => String(r.email).toLowerCase() === String(p.email).toLowerCase());
    if (!u) throw new Error('user_not_found');
    update_('Users', u._row, { roles: p.roles, bdShare: p.bdShare !== undefined ? p.bdShare : u.bdShare });
    return true;
  },

  setHashtagsOff(user, p) { update_('Users', user._row, { hashtagsOff: !!p.off }); return true; },

  // ---------- time off & event days ----------
  submitLeave(user, p) {
    const s = settings_();
    const types = ['annual', 'casual', 'ot'];
    if (types.indexOf(p.type) < 0) throw new Error('bad_type');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.start)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.end || p.start))) throw new Error('bad_dates');
    const end = p.end || p.start; if (end < p.start) throw new Error('bad_dates');
    const days = countWorkDays_(p.start, end);
    if (!days) throw new Error('no_work_days');
    if (p.noOverlap) { // from the leave screen only (Dec 25): a leave that overlaps one still pending or approved is refused
      const clash = rows_('Leaves').find((x) => String(x.email).toLowerCase() === user.email && ['pending', 'approved', 'confirmed'].indexOf(x.status) >= 0 && x.type !== 'event' && String(x.start).slice(0, 10) <= end && String(x.end || x.start).slice(0, 10) >= p.start);
      if (clash) throw new Error('leave_overlap|' + clash.start + '|' + (clash.end || clash.start));
    }
    // overtime leave can be paid with the person's own approved extra hours (several entries, each used once)
    const picked = p.type === 'ot' ? xhPick_(user.email, p.extraIds) : [];
    if (picked.length) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.otDate || ''))) p.otDate = picked.map((x) => String(x.workDate)).sort()[0];
      if (!String(p.reason || '').trim()) p.reason = picked.map((x) => r1_(x.hours) + ' h on ' + x.workDate + ' · ' + String(x.reason).slice(0, 80)).join(' | ');
      if (!p.otApprover) p.otApprover = String(picked[0].decidedBy || '');
    }
    if (p.type === 'ot' && (!String(p.reason || '').trim() || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.otDate || '')))) throw new Error('ot_details_needed');
    let type = p.type; let late = false;
    const today = Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd');
    const lead = Math.round((new Date(p.start + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
    if ((type === 'annual' || type === 'ot') && lead < (Number(s.leaveNoticeDays) || 3)) { type = 'casual'; late = true; }
    if (type === 'ot' && (!p.reason || !p.otDate)) throw new Error('ot_details_needed');
    const rec = append_('Leaves', { id: uid_(), email: user.email, type, start: p.start, end, days, reason: String(p.reason || '').slice(0, 600), otDate: p.otDate || '', otApprover: p.otApprover || '', projectId: p.projectId || '', late, status: type === 'event' ? 'recorded' : 'pending', decidedBy: '', decidedAt: '', note: '', createdAt: new Date().toISOString(), confirmedAt: '' });
    if (type === 'ot') picked.forEach((x) => update_('ExtraHours', x._row, { leaveId: rec.id })); // ticked as used (cleared if the leave is cancelled or declined)
    const label = { annual: 'Annual leave', casual: 'Casual leave', ot: 'Overtime leave', event: 'Event final tasks' }[type];
    heads_().forEach((h) => notify_(h, type === 'event' ? '🔥 ' + user.name + ' · event final days' : 'Leave request · ' + user.name, label + ' · ' + days + ' day' + (days > 1 ? 's' : '') + ' · ' + p.start + (end !== p.start ? ' → ' + end : ''), type === 'event' ? 'event' : 'leave', rec.id));
    return { leave: rec, late, heads: heads_(), headNames: heads_().map(nameOf_), approverName: p.otApprover ? nameOf_(p.otApprover) : '', title: titleOf_(user), extraBalance: extraBalance_(user.email, s) };
  },

  // Event final days are WORK, not leave: a PM adds them for someone on their project, or anyone adds them for themselves.
  // Stored with the time-off rows only because they share dates; each working day counts eventHoursPerDay (10 h).
  addEventDays(user, p) {
    const email = String(p.email || user.email).toLowerCase();
    if (email !== user.email && !canManageProject_(user, p.projectId)) throw new Error('not_your_project');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.start))) throw new Error('bad_dates');
    const end = p.end || p.start; if (end < p.start) throw new Error('bad_dates');
    const days = countWorkDays_(p.start, end); if (!days) throw new Error('no_work_days');
    const rec = append_('Leaves', { id: uid_(), email, type: 'event', start: p.start, end, days, reason: String(p.note || '').slice(0, 600), otDate: '', otApprover: '', projectId: p.projectId || '', late: false, status: 'recorded', decidedBy: user.email, decidedAt: new Date().toISOString(), note: '', createdAt: new Date().toISOString(), confirmedAt: '' });
    if (email !== user.email) notify_(email, '🔥 Event final tasks · ' + p.start + (end !== p.start ? ' → ' + end : ''), 'Added by ' + user.name + ' · ' + days + ' long day' + (days > 1 ? 's' : ''), 'event', rec.id);
    return rec;
  },

  cancelLeave(user, p) {
    const l = rows_('Leaves').find((x) => x.id === p.id);
    const mine = l && String(l.email).toLowerCase() === user.email;
    if (l && l.type === 'event' && l.status === 'recorded' && (mine || String(l.decidedBy).toLowerCase() === user.email)) { update_('Leaves', l._row, { status: 'cancelled' }); return true; }
    if (!l || !mine || l.status !== 'pending') throw new Error('not_allowed');
    update_('Leaves', l._row, { status: 'cancelled' });
    xhRelease_(l.id);
    return true;
  },

  leaveRequests(user) {
    if (!(user.is('head') || user.is('superadmin'))) throw new Error('not_allowed');
    return { list: leaveList_(), extra: extraList_(settings_()) };
  },

  decideLeave(user, p) {
    if (!(user.is('head') || user.is('superadmin'))) throw new Error('not_allowed');
    const l = rows_('Leaves').find((x) => x.id === p.id);
    if (!l || l.status !== 'pending') throw new Error('already_decided');
    const ok = p.decision === 'approve';
    update_('Leaves', l._row, { status: ok ? 'approved' : 'rejected', decidedBy: user.email, decidedAt: new Date().toISOString(), note: String(p.note || '').slice(0, 400) });
    if (!ok) xhRelease_(l.id);
    notify_(l.email, ok ? '✓ Leave approved' : 'Leave not approved', (ok ? 'Approved by ' : 'Declined by ') + user.name + ' · ' + l.start + (l.end !== l.start ? ' → ' + l.end : '') + (p.note ? ' · ' + p.note : ''), 'decision', l.id);
    return { leave: Object.assign({}, l, { _row: undefined, status: ok ? 'approved' : 'rejected' }), email: l.email, name: nameOf_(l.email), title: titleOf_(user) };
  },

  confirmLeave(user, p) {
    const l = rows_('Leaves').find((x) => x.id === p.id);
    if (!l || String(l.email).toLowerCase() !== user.email || l.status !== 'approved') throw new Error('not_allowed');
    update_('Leaves', l._row, { status: 'confirmed', confirmedAt: new Date().toISOString() });
    const s = settings_(); const users = rows_('Users');
    const dec = users.find((u) => String(u.email).toLowerCase() === String(l.decidedBy).toLowerCase()) || {};
    const appr = users.find((u) => String(u.email).toLowerCase() === String(l.otApprover).toLowerCase()) || {};
    const hr = users.find((u) => String(u.email).toLowerCase() === String(s.hrEmail).toLowerCase());
    return { leave: Object.assign({}, l, { _row: undefined }), hr: s.hrEmail, hrName: (hr && hr.name) || s.hrName || 'Hasnaa Salah', decidedBy: l.decidedBy, decidedByName: dec.name || l.decidedBy, approverName: appr.name || l.otApprover, title: titleOf_(user) };
  },

  // ---------- extra hours (logged by the person, approved by the head of PMO) ----------
  submitExtraHours(user, p) {
    if (!sheet_('ExtraHours')) setup();
    const s = settings_();
    const hours = Number(p.hours);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.workDate))) throw new Error('bad_dates');
    const today = Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd');
    if (String(p.workDate) > today) throw new Error('future_date');
    if (!(hours > 0 && hours <= 24)) throw new Error('bad_hours');
    if (!String(p.reason || '').trim()) throw new Error('reason_needed');
    const rec = append_('ExtraHours', { id: uid_(), email: user.email, workDate: p.workDate, hours: Math.round(hours * 4) / 4, reason: String(p.reason).slice(0, 600), projectId: p.projectId || '', status: 'pending', decidedBy: '', decidedAt: '', note: '', createdAt: new Date().toISOString() });
    heads_().forEach((h) => notify_(h, 'Extra hours · ' + user.name, rec.hours + ' h on ' + p.workDate + ' · ' + String(p.reason).slice(0, 80), 'extra', rec.id));
    return { rec, heads: heads_(), headNames: heads_().map(nameOf_), title: titleOf_(user), balance: extraBalance_(user.email, s) };
  },
  cancelExtraHours(user, p) {
    const x = rows_('ExtraHours').find((r) => r.id === p.id);
    if (!x || String(x.email).toLowerCase() !== user.email || x.status !== 'pending') throw new Error('not_allowed');
    update_('ExtraHours', x._row, { status: 'cancelled' });
    return true;
  },
  decideExtraHours(user, p) {
    if (!(user.is('head') || user.is('superadmin'))) throw new Error('not_allowed');
    const x = rows_('ExtraHours').find((r) => r.id === p.id);
    if (!x || x.status !== 'pending') throw new Error('already_decided');
    const ok = p.decision === 'approve';
    update_('ExtraHours', x._row, { status: ok ? 'approved' : 'rejected', decidedBy: user.email, decidedAt: new Date().toISOString(), note: String(p.note || '').slice(0, 400) });
    notify_(x.email, ok ? 'Extra hours approved · ' + x.hours + ' h' : 'Extra hours not approved', (ok ? 'Approved by ' : 'Declined by ') + user.name + ' · ' + x.workDate + (p.note ? ' · ' + p.note : ''), 'extraDecision', x.id);
    return { rec: Object.assign({}, x, { _row: undefined, status: ok ? 'approved' : 'rejected' }), email: x.email, name: nameOf_(x.email), title: titleOf_(user), balance: extraBalance_(String(x.email).toLowerCase(), settings_()) };
  },
  // HTML -> PDF on the server (used by the phone app, which has no print-to-PDF)
  pdf(user, p) {
    const html = String(p.html || ''); if (!html || html.length > 900000) throw new Error('bad_html');
    const blob = Utilities.newBlob(html, 'text/html', 'doc.html').getAs('application/pdf');
    return { base64: Utilities.base64Encode(blob.getBytes()) };
  },

  // ---------- Eisenhower matrix: Pulse reads tasks and places each one (Gemini, key stays here) ----------
  // tasks: [{ title, desc, project, due, hours }] → [{ q: do|plan|quick|later, why }]
  classifyTasks(user, p) {
    const list = (Array.isArray(p.tasks) ? p.tasks : []).slice(0, 20).map((t) => ({ title: String(t.title || '').slice(0, 200), desc: String(t.desc || '').slice(0, 600), project: String(t.project || '').slice(0, 80), due: /^\d{4}-\d{2}-\d{2}$/.test(String(t.due || '')) ? t.due : '', hours: Number(t.hours) || 0 }));
    if (!list.length) return [];
    return eisenhower_(list);
  },

  // ---------- voice assistant (Gemini Live) ----------
  // One short-lived token for one Live session. The Gemini key (Script property GEMINI_KEY) never leaves this script.
  voiceSession(user) {
    const props = PropertiesService.getScriptProperties();
    const key = props.getProperty('GEMINI_KEY');
    if (!key) throw new Error('voice_not_configured');
    voiceQuota_(user.email);
    const model = liveModel_(key);
    const now = Date.now();
    const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1alpha/auth_tokens', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key },
      payload: JSON.stringify({ uses: 1, expireTime: new Date(now + 30 * 60000).toISOString(), newSessionExpireTime: new Date(now + 2 * 60000).toISOString() })
    });
    if (res.getResponseCode() !== 200) throw new Error('voice_token_failed ' + res.getResponseCode() + ' ' + String(res.getContentText()).slice(0, 180));
    const t = JSON.parse(res.getContentText());
    return {
      token: t.name, model,
      url: 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained',
      voice: props.getProperty('GEMINI_VOICE') || 'Charon'
    };
  },

  markNotificationsRead(user) {
    rows_('Notifications').forEach((n) => { if (String(n.email).toLowerCase() === user.email && !(n.read === true || String(n.read).toUpperCase() === 'TRUE')) update_('Notifications', n._row, { read: true }); });
    return true;
  }
};

/* ------------------------------------------------------------------ Eisenhower matrix (AI) */
const PRIO_KEYS = ['do', 'plan', 'quick', 'later', 'urgent', 'high', 'normal'];
// Working days (Sun–Thu, Cairo) from today to a date; -1 = already late.
function workDaysTo_(due) {
  if (!due) return null;
  const today = Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd');
  if (due < today) return -1;
  let n = 0; const d = new Date(today + 'T12:00:00Z'); const end = new Date(due + 'T12:00:00Z');
  while (d < end) { const w = d.getUTCDay(); if (w !== 5 && w !== 6) n++; d.setUTCDate(d.getUTCDate() + 1); }
  return n;
}
function eisenhower_(list) {
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!key) throw new Error('ai_not_configured');
  const cache = CacheService.getScriptCache();
  const today = Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd EEEE');
  const ck = (t) => 'mx3_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(t) + today.slice(0, 10))).slice(0, 40);
  const out = list.map((t) => { const h = cache.get(ck(t)); return h ? JSON.parse(h) : null; });
  const ask = list.map((t, i) => i).filter((i) => !out[i]);
  if (ask.length) {
    const items = ask.map((i, j) => { const t = list[i]; const wd = workDaysTo_(t.due); return { n: j + 1, task: t.title, details: t.desc || undefined, project: t.project || undefined, due: t.due || 'none', working_days_left: wd === null ? 'no due date' : wd < 0 ? 'OVERDUE' : wd, hours_of_work: t.hours || undefined }; });
    const prompt = [
      'You sort tasks for the PMO team at GIE (Egypt). GIE runs STEM programs, robotics and tech competitions, hackathons and events (e.g. SeaPerch, Ground Robotics: Minesweeper & Metal Monster, Safe AI Cup, IoT, Arab FinTech, Deep Tech, UAE Hackathon). The team are project managers and coordinators: logistics, venues, teams/participants, sponsors and partners, judges, certificates, reports to management.',
      'Place every task in ONE box of the Eisenhower matrix. Decide two things separately, carefully:',
      'URGENT = it must be done within about 2 working days (Sun–Thu week): the due date is today/tomorrow/overdue or working_days_left <= 2, or the words say now/today/ASAP/عاجل/النهارده/بكرة, or someone (a team, a partner, an event happening this week) is blocked waiting for it right now. A far due date with no pressure is NOT urgent. No due date and no pressure words = not urgent.',
      'IMPORTANT = it moves the project\'s real goals or prevents real damage: the success of an event or competition, participants/teams, sponsors/partners/clients/government, judging and rules, venue/transport/safety, money or contracts, commitments to management, deliverables others depend on, or a big piece of work. NOT important = routine admin, tidying, nice-to-have, reminders and printing anyone could do, small favours, things nobody would miss if they slipped a week.',
      'Boxes: "do" = urgent AND important. "plan" = important, not urgent. "quick" = urgent, not important. "later" = neither. Most real project work is "plan"; use "do" only when both are clearly true.',
      'Tasks may be in Arabic (Egyptian) or English. "why": ONE short Egyptian Arabic sentence (max 14 words) that names the reason for both axes, e.g. "معادها بكرة والإيفنت مستنيها" or "مهمة للمسابقة بس لسه قدامها أسبوعين".',
      'Today is ' + today + '. Tasks (JSON):',
      JSON.stringify(items)
    ].join('\n');
    const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: { type: 'ARRAY', items: { type: 'OBJECT', properties: { n: { type: 'INTEGER' }, urgent: { type: 'BOOLEAN' }, important: { type: 'BOOLEAN' }, q: { type: 'STRING', enum: ['do', 'plan', 'quick', 'later'] }, why: { type: 'STRING' } }, required: ['n', 'urgent', 'important', 'q', 'why'] } } } };
    let ans = null; let lastErr = '';
    // Fast first: the model that answered last time, then the light models; a model that just failed is skipped for 30 min.
    // UrlFetchApp has no timeout, so at most 3 tries per request (the app shows its own quick guess after 12 s anyway).
    const good = cache.get('mx_good_model');
    const order = [good].concat(['models/gemini-flash-lite-latest', 'models/gemini-flash-latest'], textModels_(key))
      .filter((m, i, a) => m && a.indexOf(m) === i && !cache.get('mx_bad_' + m)).slice(0, 3);
    for (let ti = 0; ti < order.length && !ans; ti++) {
      const model = order[ti]; const t0 = Date.now();
      const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/' + model + ':generateContent', { method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key }, payload: JSON.stringify(body) });
      const code = res.getResponseCode();
      console.log('eisenhower ' + model + ' → ' + code + ' in ' + (Date.now() - t0) + ' ms');
      if (code !== 200) { lastErr += ' | ' + model.replace('models/', '') + ' ' + code + ' ' + String(res.getContentText()).replace(/\s+/g, ' ').slice(0, 140); cache.put('mx_bad_' + model, '1', 1800); continue; }
      try { const j = JSON.parse(res.getContentText()); ans = JSON.parse(j.candidates[0].content.parts.map((x) => x.text || '').join('')); cache.put('mx_good_model', model, 21600); }
      catch (e) { lastErr += ' | parse'; }
      if (Date.now() - t0 > 20000) cache.put('mx_bad_' + model, '1', 900); // answered, but too slow to try first next time
    }
    if (!ans) throw new Error('ai_busy ' + lastErr);
    ask.forEach((i, j) => {
      const a = ans.find((x) => Number(x.n) === j + 1) || ans[j] || {};
      let urgent = !!a.urgent; const important = !!a.important;
      const wd = workDaysTo_(list[i].due);
      let why = String(a.why || '').slice(0, 140);
      if (wd !== null && wd <= 1 && !urgent) { urgent = true; why = (wd < 0 ? 'معادها عدّى' : 'معادها بكرة') + ' · ' + why; } // overdue or due today/tomorrow is urgent, whatever the wording
      const q = urgent && important ? 'do' : important ? 'plan' : urgent ? 'quick' : 'later';
      out[i] = { q, why };
      cache.put(ck(list[i]), JSON.stringify(out[i]), 21600);
    });
  }
  return out;
}
// Text models this key can use, best first (Script property GEMINI_TEXT_MODEL to force one).
function textModels_(key) {
  const fixed = PropertiesService.getScriptProperties().getProperty('GEMINI_TEXT_MODEL');
  if (fixed) return [fixed.indexOf('models/') === 0 ? fixed : 'models/' + fixed];
  const cache = CacheService.getScriptCache();
  const hit = cache.get('text_models'); if (hit) return JSON.parse(hit);
  let list = [];
  try {
    const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { muteHttpExceptions: true, headers: { 'x-goog-api-key': key } });
    const ver = (n) => { const m = String(n).match(/(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : 0; };
    list = (JSON.parse(res.getContentText()).models || []).filter((m) => (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0).map((m) => m.name)
      .filter((n) => /flash/i.test(n) && !/live|tts|image|audio|embedding|thinking|8b|robotics|computer/i.test(n))
      .sort((a, b) => (/preview|exp/i.test(a) - /preview|exp/i.test(b)) || (ver(b) - ver(a)) || (/lite/i.test(a) - /lite/i.test(b)) || a.length - b.length).slice(0, 3);
  } catch (e) { list = []; }
  list = list.concat(['models/gemini-flash-latest', 'models/gemini-flash-lite-latest']).filter((x, i, a) => a.indexOf(x) === i).slice(0, 4);
  cache.put('text_models', JSON.stringify(list), 21600);
  return list;
}
// Run from the editor: shows which model answers and how it sorts a few sample tasks.
function eisenhowerSelfTest() {
  const c = CacheService.getScriptCache(); c.remove('text_models'); c.remove('mx_good_model');
  console.log('Models: ' + textModels_(PropertiesService.getScriptProperties().getProperty('GEMINI_KEY')).join(', '));
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return Utilities.formatDate(x, 'Africa/Cairo', 'yyyy-MM-dd'); };
  const sample = [
    { title: 'تأكيد حجز القاعة لنهائيات SeaPerch', project: 'SeaPerch', due: d(1), hours: 1 },
    { title: 'Write the judging rubric for Metal Monster', project: 'Ground Robotics › Metal Monster', due: d(20), hours: 6 },
    { title: 'Print team badges', project: 'SeaPerch', due: d(2), hours: 1 },
    { title: 'ترتيب فولدرات الدرايف القديمة', project: 'IoT', due: '', hours: 1 }
  ];
  eisenhower_(sample).forEach((r, i) => console.log(sample[i].title + ' → ' + r.q + ' · ' + r.why));
}

/* ------------------------------------------------------------------ voice helpers */
// Fair use on the free tier: a daily number of voice sessions per person (Script property VOICE_DAILY, default 80).
function voiceQuota_(email) {
  const cache = CacheService.getScriptCache();
  const k = 'vq_' + Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyyMMdd') + '_' + email;
  const n = Number(cache.get(k) || 0);
  const max = Number(PropertiesService.getScriptProperties().getProperty('VOICE_DAILY') || 80);
  if (n >= max) throw new Error('voice_daily_limit');
  cache.put(k, String(n + 1), 21600);
}
// The newest Live (real-time voice) model this key can use. Script property GEMINI_LIVE_MODEL overrides it.
function liveModel_(key) {
  const fixed = PropertiesService.getScriptProperties().getProperty('GEMINI_LIVE_MODEL');
  if (fixed) return fixed.indexOf('models/') === 0 ? fixed : 'models/' + fixed;
  const cache = CacheService.getScriptCache();
  const hit = cache.get('live_model'); if (hit) return hit;
  const list = liveModels_(key);
  if (!list.length) throw new Error('voice_no_live_model');
  cache.put('live_model', list[0], 21600);
  return list[0];
}
function liveModels_(key) {
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { muteHttpExceptions: true, headers: { 'x-goog-api-key': key } });
  if (res.getResponseCode() !== 200) throw new Error('voice_models_failed ' + res.getResponseCode());
  const ver = (n) => { const m = String(n).match(/(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : 0; };
  return (JSON.parse(res.getContentText()).models || [])
    .filter((m) => (m.supportedGenerationMethods || []).indexOf('bidiGenerateContent') >= 0)
    .map((m) => m.name)
    .filter((n) => !/translate|transcribe|embedding|tts|image|music|lyria|robotics/i.test(n))
    // newest version first; plain Live before "thinking" (faster answers); stable before preview
    .sort((a, b) => (ver(b) - ver(a)) || (/think/i.test(a) - /think/i.test(b)) || (/preview|exp/i.test(a) - /preview|exp/i.test(b)) || a.length - b.length);
}
// Run once from the editor after setting GEMINI_KEY: lists the Live models and checks a token can be made.
function voiceSelfTest() {
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!key) { console.log('GEMINI_KEY is missing in Script properties'); return; }
  CacheService.getScriptCache().remove('live_model');
  const list = liveModels_(key);
  console.log('Live models: ' + (list.join(', ') || 'none'));
  console.log('Chosen: ' + liveModel_(key));
  const now = Date.now();
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1alpha/auth_tokens', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key },
    payload: JSON.stringify({ uses: 1, expireTime: new Date(now + 30 * 60000).toISOString(), newSessionExpireTime: new Date(now + 2 * 60000).toISOString() })
  });
  console.log('Token: ' + res.getResponseCode() + (res.getResponseCode() === 200 ? ' OK' : ' ' + String(res.getContentText()).slice(0, 300)));
}

function heads_() { return rows_('Users').filter((u) => /(^|,)\s*head\s*(,|$)/.test(String(u.roles))).map((u) => String(u.email).toLowerCase()); }
function notify_(email, title, body, kind, refId) {
  append_('Notifications', { id: uid_(), email: String(email).toLowerCase(), title, body, kind, refId: refId || '', createdAt: new Date().toISOString(), read: false });
  try { ringAdd_(email, { kind: kind || 'note', title, body, ref: refId || '' }); } catch (e) { /* the ring is extra, never block */ }
}
function casualUsed_(email, leaves) {
  const y = new Date().getFullYear();
  return leaves.filter((l) => String(l.email).toLowerCase() === email && l.type === 'casual' && ['pending', 'approved', 'confirmed'].indexOf(l.status) >= 0 && String(l.start).slice(0, 4) === String(y))
    .reduce((a, l) => a + (Number(l.days) || 0), 0);
}

/* ------------------------------------------------------------------ weekly heads-up to the head of PMO */
// Run installDigest() once from the editor. Every Sunday ~9:00 Cairo, one short email lists anyone at/over 100% last week.
function installDigest() {
  ScriptApp.getProjectTriggers().forEach((t) => { if (t.getHandlerFunction() === 'weeklyDigest' || t.getHandlerFunction() === 'weeklySummary') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('weeklyDigest').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(9).inTimezone('Africa/Cairo').create();
  ScriptApp.newTrigger('weeklySummary').timeBased().onWeekDay(ScriptApp.WeekDay.WEDNESDAY).atHour(20).nearMinute(0).inTimezone('Africa/Cairo').create();
}
// Makes sure the Wednesday trigger exists (added automatically the first time the super admin opens the app).
// ---------- Ring: "something new for you" (a task given to you, a request, a decision, a task due tomorrow) ----------
// Kept per person (last 15) in Script Properties + Cache; devices ask with 'ping' every minute and ring.
function ringGet_(email) {
  const key = 'ring_' + String(email).toLowerCase(); const c = CacheService.getScriptCache();
  const hit = c.get(key); if (hit) { try { return JSON.parse(hit); } catch (e) { /* fall through */ } }
  let st = null; try { st = JSON.parse(PropertiesService.getScriptProperties().getProperty(key) || 'null'); } catch (e) { st = null; }
  st = st || { seq: 0, items: [] }; c.put(key, JSON.stringify(st), 21600); return st;
}
function ringAdd_(email, ev) {
  email = String(email || '').toLowerCase(); if (!email) return;
  const lock = LockService.getScriptLock(); try { lock.waitLock(8000); } catch (e) { /* go on */ }
  try {
    const key = 'ring_' + email; let st = null;
    try { st = JSON.parse(PropertiesService.getScriptProperties().getProperty(key) || 'null'); } catch (e) { st = null; }
    st = st || { seq: 0, items: [] }; st.seq++;
    st.items.push({ n: st.seq, at: new Date().toISOString(), kind: ev.kind || 'note', title: String(ev.title || '').slice(0, 120), body: String(ev.body || '').slice(0, 160), ref: String(ev.ref || '') });
    st.items = st.items.slice(-15);
    const txt = JSON.stringify(st); PropertiesService.getScriptProperties().setProperty(key, txt); CacheService.getScriptCache().put(key, txt, 21600);
    try { sendPush_(email, ev.title || 'GIE Pulse', ev.body || '', ev.ref || ''); } catch (e) { /* push optional */ }
  } finally { try { lock.releaseLock(); } catch (e) { /* ignore */ } }
}
const MARSAD_NAMES_ = { 'seaperch-na': 'SeaPerch North Africa', minesweepers: 'Minesweepers', 'metal-monsters': 'Metal Monsters', fanni: 'Fanni Mobtaker', deeptech: 'Deep Tech Geeks Egypt', 'iot-eg': 'Egypt AI & IoT', 'iot-ae': 'UAE AI & IoT Challenge' };
function marsadName_(id) { return MARSAD_NAMES_[id] || String(id || '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()); }
function marsadPost_(url, idToken, payload) {
  const res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(Object.assign({ idToken: idToken || '', viewAs: 'team' }, payload)), muteHttpExceptions: true });
  const txt = res.getContentText() || '{}';
  let j; try { j = JSON.parse(txt); } catch (e) { throw new Error('marsad_http_' + res.getResponseCode()); }
  if (!j.ok) throw new Error(j.error || 'marsad_error');
  return j;
}
function marsadSelfTest() {
  const url = PropertiesService.getScriptProperties().getProperty('MARSAD_API_URL');
  Logger.log('MARSAD_API_URL=' + (url ? 'SET' : 'MISSING'));
  if (!url) return 'MISSING';
  const res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ action: 'summary', idToken: '' }), muteHttpExceptions: true });
  Logger.log('HTTP=' + res.getResponseCode() + ' BODY=' + res.getContentText().slice(0, 300));
  return res.getResponseCode();
}
function ensureTab_(name, head) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(); let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(head); sh.setFrozenRows(1); }
  return sh;
}
function fcmToken_(sa) {
  const cache = CacheService.getScriptCache(); const hit = cache.get('fcm:tok'); if (hit) return hit;
  const now = Math.floor(Date.now() / 1000);
  const enc = (o) => Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, '');
  const claim = enc({ alg: 'RS256', typ: 'JWT' }) + '.' + enc({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3500 });
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(claim, sa.private_key)).replace(/=+$/, '');
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: claim + '.' + sig }, muteHttpExceptions: true });
  const j = JSON.parse(res.getContentText() || '{}');
  if (!j.access_token) return '';
  cache.put('fcm:tok', j.access_token, 3000);
  return j.access_token;
}
function sendPush_(email, title, body, ref) {
  const sh = sheet_('PushTokens'); if (!sh) return;
  const toks = sh.getDataRange().getValues().slice(1).filter((r) => String(r[0]).toLowerCase() === email);
  if (!toks.length) return;
  const props = PropertiesService.getScriptProperties();
  const saRaw = props.getProperty('FCM_SERVICE_ACCOUNT');
  const hook = props.getProperty('PUSH_WEBHOOK_URL');
  if (saRaw) {
    try {
      const sa = JSON.parse(saRaw); const at = fcmToken_(sa);
      if (at && sa.project_id) {
        toks.filter((r) => r[1] === 'fcm').forEach((r) => {
          UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/' + sa.project_id + '/messages:send', {
            method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + at }, muteHttpExceptions: true,
            payload: JSON.stringify({ message: { token: r[2], notification: { title: String(title || 'GIE Pulse'), body: String(body || '') }, android: { priority: 'high' }, data: { ringRef: String(ref || 'tasks') } } })
          });
        });
      }
    } catch (e) { /* ignore */ }
  }
  if (hook) {
    const subs = toks.filter((r) => r[1] === 'webpush').map((r) => { try { return JSON.parse(r[2]); } catch (e) { return null; } }).filter(Boolean);
    if (subs.length) {
      try { UrlFetchApp.fetch(hook, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ title: String(title || 'GIE Pulse'), body: String(body || ''), ref: String(ref || 'tasks'), subscriptions: subs }) }); } catch (e) { /* ignore */ }
    }
  }
}
function pushSelfTest() {
  const props = PropertiesService.getScriptProperties();
  const saRaw = props.getProperty('FCM_SERVICE_ACCOUNT');
  const hook = props.getProperty('PUSH_WEBHOOK_URL');
  const sh = sheet_('PushTokens');
  const rows = sh ? sh.getDataRange().getValues().slice(1) : [];
  let tokOk = false;
  if (saRaw) { try { tokOk = !!fcmToken_(JSON.parse(saRaw)); } catch (e) { Logger.log('FCM err: ' + e.message); } }
  Logger.log('FCM_SERVICE_ACCOUNT=' + (saRaw ? 'SET' : 'MISSING') + ' fcmToken=' + tokOk + ' PUSH_WEBHOOK_URL=' + (hook ? 'SET' : 'MISSING') + ' tokens=' + rows.length);
  return { fcm: !!saRaw, tokOk, hook: !!hook, tokens: rows.length };
}
function ringSince_(email, since) { const st = ringGet_(email); return { seq: st.seq, items: st.items.filter((i) => i.n > since) }; }
function seenMap_(creator) { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('seen_' + String(creator).toLowerCase()) || '{}'); } catch (e) { return {}; } }
function seenAdd_(creator, ids) {
  const key = 'seen_' + String(creator).toLowerCase(); const m = seenMap_(creator); const now = new Date().toISOString(); let ch = false;
  ids.forEach((id) => { if (!m[id]) { m[id] = now; ch = true; } });
  if (!ch) return; const keys = Object.keys(m); if (keys.length > 300) keys.sort((a, b) => (m[a] < m[b] ? -1 : 1)).slice(0, keys.length - 300).forEach((k) => delete m[k]);
  PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(m));
}
// Every working-day morning: a ring for each open task due tomorrow.
function dueTomorrowRing() {
  const tz = 'Africa/Cairo'; const now = new Date(); const dow = Number(Utilities.formatDate(now, tz, 'u')) % 7; // 0 = Sunday
  if (dow === 5 || dow === 6) return;
  const tomorrow = Utilities.formatDate(new Date(now.getTime() + 86400000), tz, 'yyyy-MM-dd');
  rows_('Tasks').filter((t) => (t.status === 'open' || t.status === 'notdone') && String(t.due).slice(0, 10) === tomorrow)
    .forEach((t) => ringAdd_(t.assignee, { kind: 'due', title: 'ميعادها بكرة', body: t.title, ref: t.id }));
}
function ensureSummaryTrigger_() {
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty('dueTrigger') !== 'v1') {
      if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'dueTomorrowRing'))
        ScriptApp.newTrigger('dueTomorrowRing').timeBased().everyDays(1).atHour(9).nearMinute(5).inTimezone('Africa/Cairo').create();
      props.setProperty('dueTrigger', 'v1');
    }
  } catch (e) { /* run dueTomorrowRing setup from the editor */ }
  try { if (PropertiesService.getScriptProperties().getProperty('closeDayTrigger') !== 'v1') installCloseWorkDay(); } catch (e) { /* run installCloseWorkDay() from the editor */ }
  try { if (PropertiesService.getScriptProperties().getProperty('pendingDigestTrigger') !== 'v1') installPendingDigest(); } catch (e) { /* run installPendingDigest() from the editor */ }
  try { if (PropertiesService.getScriptProperties().getProperty('recordNightlyTrigger') !== 'v1') installRecordNightly(); } catch (e) { /* run installRecordNightly() from the editor */ }
  ensureSummaryTrigger0_();
}
function ensureSummaryTrigger0_() {
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty('summaryTrigger') === 'v1') return;
    if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'weeklySummary'))
      ScriptApp.newTrigger('weeklySummary').timeBased().onWeekDay(ScriptApp.WeekDay.WEDNESDAY).atHour(20).nearMinute(0).inTimezone('Africa/Cairo').create();
    props.setProperty('summaryTrigger', 'v1');
  } catch (e) { /* run installDigest() from the editor instead */ }
}
function weeklySummary() { weeklySummary_(heads_(), '', false); }
// One email a day (~10:00 Cairo, work days only) to the head of PMO with every request still waiting for him:
// extra hours (also the automatic ones from Check in / Check out, which otherwise only ring inside the app) and leave.
// Nothing waiting = no email. He approves or declines inside GIE Pulse.
function pendingDigest() { pendingDigest_(heads_(), false); }
// Same email to Ahmed only, marked [Test] (run from the editor).
function pendingDigestTest() { pendingDigest_([SUPER_ADMIN], true); }
function pendingDigest_(to, test) {
  const dow = Number(Utilities.formatDate(new Date(), 'Africa/Cairo', 'u')); // 1 Mon … 7 Sun
  if (!test && (dow === 5 || dow === 6)) return; // Friday, Saturday
  const projects = rows_('Projects'); const pn = (id) => { const p = projects.find((x) => String(x.id) === String(id)); return p ? p.name : ''; };
  const fmt = (d) => { const x = new Date(String(d).slice(0, 10) + 'T12:00:00'); return isNaN(x) ? String(d || '') : Utilities.formatDate(x, 'Africa/Cairo', 'EEE d MMM'); };
  const esc = (t) => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const xh = (sheet_('ExtraHours') ? rows_('ExtraHours') : []).filter((x) => x.status === 'pending')
    .map((x) => ({ who: nameOf_(x.email), what: 'Extra hours', when: fmt(x.workDate), amount: Number(x.hours) + ' h', project: pn(x.projectId), why: /^Automatic/.test(String(x.note)) ? 'From Check in / Check out' : String(x.reason || ''), at: String(x.createdAt || x.workDate) }));
  const label = { annual: 'Annual leave', casual: 'Casual leave', ot: 'Overtime leave', event: 'Event final tasks' };
  const lv = (sheet_('Leaves') ? rows_('Leaves') : []).filter((l) => l.status === 'pending')
    .map((l) => ({ who: nameOf_(l.email), what: label[l.type] || 'Leave', when: fmt(l.start) + (String(l.end) && String(l.end) !== String(l.start) ? ' – ' + fmt(l.end) : ''), amount: Number(l.days) + (Number(l.days) === 1 ? ' day' : ' days'), project: pn(l.projectId), why: String(l.reason || ''), at: String(l.createdAt || l.start) }));
  const all = xh.concat(lv).sort((a, b) => a.at.localeCompare(b.at));
  if (!all.length) return;
  const td = 'padding:7px 14px 7px 0;border-bottom:1px solid #E6E3DC;vertical-align:top';
  const html = (h) => '<div style="font-family:Segoe UI,Arial,sans-serif;color:#14201E;font-size:14px;line-height:1.6"><p>Dear ' + esc(String(nameOf_(h)).split(' ')[0]) + ',</p>'
    + '<p>' + (all.length === 1 ? 'One request is' : all.length + ' requests are') + ' waiting for your approval in GIE Pulse:</p>'
    + '<table style="border-collapse:collapse;font-size:13.5px"><tr style="color:#6E7874;text-align:left"><th style="' + td + '">Who</th><th style="' + td + '">Request</th><th style="' + td + '">Date</th><th style="' + td + '">Amount</th><th style="' + td + '">Project</th><th style="' + td + '">Reason</th></tr>'
    + all.map((r) => '<tr><td style="' + td + '"><b>' + esc(r.who) + '</b></td><td style="' + td + '">' + esc(r.what) + '</td><td style="' + td + ';white-space:nowrap">' + esc(r.when) + '</td><td style="' + td + ';white-space:nowrap">' + esc(r.amount) + '</td><td style="' + td + '">' + esc(r.project) + '</td><td style="' + td + ';color:#4A5551">' + esc(String(r.why).slice(0, 140)) + '</td></tr>').join('')
    + '</table><p>Please open <a href="https://ahmedemad-ui.github.io/GIE-Pulse/" style="color:#0B6E4F">GIE Pulse</a> → <b>Requests</b> to approve or decline. Each person is notified as soon as you decide.</p>'
    + '<p>Best regards,<br>GIE Pulse<br><span style="color:#6E7874">PMO · GIE</span></p></div>';
  to.forEach((h) => MailApp.sendEmail({ to: h, subject: (test ? '[Test] ' : '') + 'Waiting for your approval · ' + all.length + (all.length === 1 ? ' request' : ' requests'), htmlBody: html(h), name: 'GIE Pulse' }));
}
// Run once from the editor (or it is added the first time the super admin opens the app).
// 4 AM Cairo, every night: writes My projects + Evaluation for everyone whose tasks changed, while Gemini is quiet,
// so in the morning the page opens ready (no waiting on Rewrite). A text the person edited by hand is never overwritten.
function installRecordNightly() {
  ScriptApp.getProjectTriggers().forEach((t) => { if (t.getHandlerFunction() === 'recordNightly') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('recordNightly').timeBased().everyDays(1).atHour(4).nearMinute(0).inTimezone('Africa/Cairo').create();
  PropertiesService.getScriptProperties().setProperty('recordNightlyTrigger', 'v1');
}
function recordNightly() {
  const t0 = Date.now(); MEMO = {};
  // one-off follow-up runs (when one night is not enough) remove themselves
  ScriptApp.getProjectTriggers().forEach((t) => { if (t.getHandlerFunction() === 'recordNightlyMore') ScriptApp.deleteTrigger(t); });
  // at most 6 runs a night; the follow-up is set first, so it still runs if Google stops this one at 6 minutes
  const props = PropertiesService.getScriptProperties(); const day = Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd');
  const runsWas = String(props.getProperty('recordNightlyRuns') || '').split('|'); const runs = (runsWas[0] === day ? Number(runsWas[1]) || 0 : 0) + 1;
  props.setProperty('recordNightlyRuns', day + '|' + runs);
  const more = runs < 6 ? ScriptApp.newTrigger('recordNightlyMore').timeBased().after(7 * 60 * 1000).create() : null;
  const q = quarterOf_(Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd'));
  const people = rows_('Users').filter((u) => u.active !== false && String(u.active).toUpperCase() !== 'FALSE' && /(^|,)\s*(pm|coordinator)\s*(,|$)/i.test(String(u.roles || '')));
  let left = 0;
  for (let i = 0; i < people.length; i++) {
    if (Date.now() - t0 > 3 * 60 * 1000) { left = people.length - i; break; } // Apps Script stops at 6 minutes and one AI answer can take over a minute: finish in a follow-up run
    const email = String(people[i].email).toLowerCase();
    try {
      const tasks = recordTasks_(email).filter((t) => t.q === q); if (!tasks.length) continue;
      const hash = recordHash_(tasks); const c = recordRow_(email, q);
      if (c && (String(c.hash) === hash || c.edited === true || String(c.edited).toUpperCase() === 'TRUE')) continue; // up to date, or edited by hand
      const u = getUser_(email, { name: '', picture: '' });
      recordSave_(email, q, hash, recordWrite_(u, q, recordProjects_(tasks)), false);
      console.log('record written for ' + email);
    } catch (e) { console.log('record skipped for ' + email + ': ' + (e.message || e)); }
  }
  if (!left && more) ScriptApp.deleteTrigger(more);
}
function recordNightlyMore() { recordNightly(); }
function installPendingDigest() {
  ScriptApp.getProjectTriggers().forEach((t) => { if (t.getHandlerFunction() === 'pendingDigest') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('pendingDigest').timeBased().everyDays(1).atHour(10).nearMinute(0).inTimezone('Africa/Cairo').create();
  PropertiesService.getScriptProperties().setProperty('pendingDigestTrigger', 'v1');
}


// One calm PDF for the head of PMO: every manager and coordinator, their projects, what they closed and what is left.
// The test copy ("Send me a test copy") also includes the demo people, so a full week can be seen before it goes out.
function weeklySummary_(to, sentBy, includeDemo) {
  MEMO = {};
  const ctx = context_(); const s = ctx.settings; const week = weekStart_(new Date(), s);
  const prevWeek = lastWeeks_(2, s)[0];
  const projects = rows_('Projects');
  const pname = (id) => { const p = projects.find((x) => x.id === id); if (!p) return 'Other work'; const par = p.parent && projects.find((x) => x.id === p.parent); return par ? par.name + ' · ' + p.name : p.name; };
  const e_ = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
  const fmt = (d) => Utilities.formatDate(new Date(d + 'T12:00:00'), 'Africa/Cairo', 'd MMM');
  const people = ctx.users.filter((u) => active_(u) && !/^(head|management)$/.test(String(u.roles).trim()) && (includeDemo || !/\.demo@/.test(String(u.email))))
    .map((u) => weeklyPerson_(u, week, prevWeek, ctx, pname))
    .sort((a, b) => (a.pm === b.pm ? a.name.localeCompare(b.name) : a.pm ? -1 : 1));
  const avg = people.length ? Math.round(people.reduce((a, p) => a + p.weekPct, 0) / people.length) : 0;
  const overL = people.filter((p) => p.weekPct > 100); const roomL = people.filter((p) => p.weekPct < 60);
  const doneN = people.reduce((a, p) => a + p.done.length, 0); const plateN = people.reduce((a, p) => a + p.open.length + p.stuck.length, 0);
  const hoursAll = r1(people.reduce((a, p) => a + p.sum.total, 0));
  const notes = [];
  if (overL.length) notes.push('<b>Over a full week:</b> ' + overL.map((p) => e_(p.name) + ' (' + p.weekPct + '%)').join(', ') + '.');
  const twice = people.filter((p) => p.weekPct > 100 && p.prevPct > 100);
  if (twice.length) notes.push('<b>Two weeks in a row above 100%:</b> ' + twice.map((p) => e_(p.name)).join(', ') + ' — worth moving some work.');
  if (roomL.length) notes.push('<b>Room for more work:</b> ' + roomL.map((p) => e_(p.name) + ' (' + p.weekPct + '%)').join(', ') + '.');
  const stuckN = people.reduce((a, p) => a + p.stuck.length, 0);
  if (stuckN) notes.push('<b>' + stuckN + ' task' + (stuckN > 1 ? 's are' : ' is') + ' waiting</b> on a reply, data or another task.');
  if (!notes.length) notes.push('A balanced week. Nobody is over a full week.');
  const today = Utilities.formatDate(new Date(), 'Africa/Cairo', 'EEEE d MMMM yyyy');
  // ---- team table: one row per person, the numbers the head reads first
  const teamRows = people.map((p) => '<tr>'
    + '<td style="padding:7px 8px 7px 0;border-bottom:1px solid #ECEAE3"><b style="font-size:12px">' + e_(p.name) + '</b>' + (p.demo ? ' <span style="font-size:8.5px;color:#8A928F">demo</span>' : '') + '<div style="font-size:9.5px;color:#6E7874">' + e_(p.title) + '</div></td>'
    + '<td style="padding:7px 8px;border-bottom:1px solid #ECEAE3;width:34%">' + loadBar_(p.weekPct) + '</td>'
    + '<td style="padding:7px 8px;border-bottom:1px solid #ECEAE3;text-align:right;white-space:nowrap"><b style="font-size:14px">' + p.weekPct + '%</b><div style="font-size:9.5px;color:#6E7874">' + r1(p.weekHours) + ' of ' + r1(p.sum.capacity) + ' h · ' + r1(p.iuDone) + ' IU</div></td>'
    + '<td style="padding:7px 8px;border-bottom:1px solid #ECEAE3;text-align:right;white-space:nowrap"><b style="font-size:13px">' + (p.assigned ? p.donePct + '%' : '—') + '</b><div style="font-size:9.5px;color:#6E7874">' + p.done.length + ' of ' + p.assigned + ' tasks</div></td>'
    + '<td style="padding:7px 0 7px 8px;border-bottom:1px solid #ECEAE3;text-align:right">' + statusChip_(p.weekPct) + '</td></tr>').join('');
  const html = '<html><head><meta charset="utf-8"></head><body style="font-family:Arial,sans-serif;color:#14201E;margin:0">'
    + '<div style="padding:22px 30px 12px;border-bottom:3px solid #9CC43A"><div style="font-size:10.5px;letter-spacing:3px;color:#5E7F12;font-weight:bold">GIE PULSE · WEEKLY SUMMARY</div>'
    + '<div style="font-size:24px;font-weight:bold;margin-top:6px;color:#14201E">PMO team · week of ' + fmt(week) + '</div><div style="font-size:11px;color:#6E7874;margin-top:2px">' + today + ' · ' + people.length + ' people</div></div>'
    + '<div style="padding:16px 30px 6px">'
    + '<table style="width:100%;border-collapse:collapse;margin-bottom:12px"><tr>'
    + [['Average load this week', avg + '%', 'hours of work ÷ hours available'], ['Over a full week', overL.length + ' of ' + people.length, 'people above 100%'], ['Tasks done', doneN, 'closed this week'], ['Still on the plate', plateN, 'open or waiting']].map((x) => '<td style="border:1px solid #E5E3DB;padding:8px 10px;width:25%;vertical-align:top"><div style="font-size:9px;color:#6E7874;letter-spacing:.5px">' + x[0].toUpperCase() + '</div><div style="font-size:20px;font-weight:bold;margin:2px 0">' + x[1] + '</div><div style="font-size:9px;color:#8A928F">' + x[2] + '</div></td>').join('<td style="width:8px"></td>')
    + '</tr></table>'
    + '<table width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin-bottom:14px"><tr><td bgcolor="#F4F2EB" style="background:#F4F2EB;border:1px solid #E1DED4;padding:9px 14px;font-size:11px;line-height:1.65"><b style="font-size:9.5px;letter-spacing:1.5px;color:#3F4B48">WORTH A LOOK</b>' + notes.map((n) => '<div>&#8594; ' + n + '</div>').join('') + '</td></tr></table>'
    + '<div style="font-size:10px;letter-spacing:1.5px;font-weight:bold;color:#3F4B48;margin-bottom:4px">THE TEAM AT A GLANCE</div>'
    + '<table style="width:100%;border-collapse:collapse"><tr>' + ['Person', 'Load this week', 'Load', 'Tasks done', 'Status'].map((h, i) => '<th style="text-align:' + (i > 1 ? 'right' : 'left') + ';font-size:8.5px;letter-spacing:1px;color:#6E7874;border-bottom:1.5px solid #14201E;padding:4px ' + (i ? '8px' : '0') + '">' + h.toUpperCase() + '</th>').join('') + '</tr>' + teamRows + '</table>'
    + legend_()
    + people.map((p) => '<div style="page-break-inside:avoid;margin-top:18px">' + personBlock_(p, false) + '</div>').join('')
    + '</div><div style="padding:10px 30px;font-size:9.5px;color:#8A928F;border-top:1px solid #E5E3DB">' + e_(s.tagline || 'Every hour, accounted for.') + '  ·  GIE PULSE</div></body></html>';
  const pdf = Utilities.newBlob(html, 'text/html', 'summary.html').getAs('application/pdf').setName('PMO-weekly-summary_' + week + '.pdf');
  const first = (e) => String(nameOf_(e)).split(' ')[0];
  const and = (a) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const test = !!includeDemo;
  to.forEach((h) => {
    const lines = [];
    lines.push('<p>Dear ' + e_(first(h)) + ',</p>');
    if (test) lines.push('<p>This is a test copy of the weekly summary that goes to ' + e_(heads_().map(nameOf_).join(' and ') || 'the head of PMO') + ' every Wednesday at 8 PM. It also includes the demo people, so you can see how a full week reads.</p>');
    lines.push('<p>Please find attached the PMO summary for the week of ' + fmt(week) + '.</p>');
    lines.push('<p>Counting the work already done and the tasks still planned, the team is at <b>' + avg + '%</b> of a full week on average. '
      + (overL.length ? overL.length === 1 ? e_(overL[0].name) + ' is above a full week (' + overL[0].weekPct + '%). ' : overL.length + ' people are above a full week: ' + and(overL.map((p) => e_(p.name + ' (' + p.weekPct + '%)'))) + '. ' : 'Nobody is above a full week. ')
      + (roomL.length ? (roomL.length === 1 ? e_(roomL[0].name) + ' has' : and(roomL.map((p) => e_(p.name))) + ' have') + ' room to take on more. ' : '') + '</p>');
    lines.push('<p>' + doneN + ' task' + (doneN === 1 ? ' was' : 's were') + ' closed so far and ' + plateN + ' ' + (plateN === 1 ? 'is' : 'are') + ' still on the plate. The attached file starts with the whole team on one table, then one section per person: hours, projects, tasks and a short summary.</p>');
    lines.push('<p>Best regards,<br>GIE Pulse<br><span style="color:#6E7874">PMO workload tracker · GIE</span></p>');
    MailApp.sendEmail({ to: h, cc: test || h === SUPER_ADMIN ? '' : SUPER_ADMIN, subject: (test ? '[Test] ' : '') + 'PMO weekly summary · week of ' + fmt(week), htmlBody: '<div style="font-family:Calibri,Segoe UI,Arial,sans-serif;color:#1F2523;font-size:15px;line-height:1.6">' + lines.join('') + '</div>', attachments: [pdf], name: 'Ahmed Emad · GIE Pulse' });
  });
  // Only the head of PMO gets the summary (Ahmed in CC). The personal "Your week" emails to each person were stopped on 16 Dec, Ahmed's word.
  return { sentTo: to, people: people.length, personal: 0 };
}
// One person's week, worked out once for the PDF and the personal email.
function weeklyPerson_(u, week, prevWeek, ctx, pname) {
  const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
  const email = String(u.email).toLowerCase(); const roles = String(u.roles);
  const sum = summary_(email, week, ctx); const prev = summary_(email, prevWeek, ctx);
  const mine = ctx.tasks.filter((t) => String(t.assignee).toLowerCase() === email);
  const done = mine.filter((t) => (t.status === 'done' || t.status === 'longer') && t.week === week);
  const open = mine.filter((t) => t.status === 'open');
  // canceled tasks count only in the week they were canceled, not forever
  const stuck = mine.filter((t) => t.status === 'notdone' && t.doneAt && weekStart_(new Date(t.doneAt), ctx.settings) === week);
  const plannedLeft = r1(sum.planned); // this week's share of open tasks, the same hours the load % counts
  const weekHours = r1(sum.total); // open tasks are already counted in the week they are due
  const weekPct = sum.capacity ? Math.round(weekHours / sum.capacity * 100) : 0;
  const assigned = done.length + open.length + stuck.length;
  const donePct = assigned ? Math.round(done.length / assigned * 100) : 0;
  const longer = done.filter((t) => t.status === 'longer');
  const byProj = {};
  done.concat(open, stuck).forEach((t) => { const k = pname(t.projectId); (byProj[k] = byProj[k] || { tasks: [], hours: 0, iu: 0 }).tasks.push(t); byProj[k].hours += Number(t.actualHours || t.hours) || 0; byProj[k].iu += impactUnits_(t); });
  const iuDone = r1(done.reduce((a, t) => a + impactUnits_(t), 0));
  const iuOpen = r1(open.concat(stuck).reduce((a, t) => a + impactUnits_(t), 0));
  const name = String(u.name).replace(/\s*\(demo\)\s*/i, '');
  return { email, name, first: name.split(' ')[0], demo: /\.demo@/.test(email), title: titleOf_(u), pm: /(^|,)\s*pm/.test(roles), sum, prevPct: prev.capacity ? Math.round(prev.total / prev.capacity * 100) : 0,
    done, open, stuck, longer, plannedLeft, weekHours, weekPct, assigned, donePct, byProj, iuDone, iuOpen };
}
const IMP_MULT_ = { do: 1.5, plan: 1.25, quick: 1.0, later: 0.5 };
const SENS_META_ = { do: ['Critical', '#B23A26', '#FCE6E1'], plan: ['High impact', '#1F6B47', '#E3F3EA'], quick: ['Operational', '#8A5D00', '#FBF0D9'], later: ['Low impact', '#5B5A54', '#EFEEE9'] };
const SIZE_NAME_ = { easy: 'Easy', medium: 'Medium', hard: 'Hard', veryLarge: 'Very large', grandDay: 'Grand day' };
function impactUnits_(t) { const k = IMP_MULT_[t && t.priority] ? t.priority : 'plan'; return Math.round((Number(t && (t.actualHours || t.hours)) || 0) * IMP_MULT_[k] * 10) / 10; }
const loadColor_ = (pc) => (pc > 100 ? '#D9573F' : pc >= 90 ? '#D99A26' : pc >= 70 ? '#2F8F6A' : '#4F86A6');
function statusChip_(pc) {
  const w = pc > 100 ? ['Overloaded', '#A63A26', '#FBE6E0'] : pc >= 90 ? ['Full', '#87570A', '#FAF0DA'] : pc >= 70 ? ['Well loaded', '#21684F', '#E3F2EA'] : ['Has room', '#3F4B48', '#EFEEE8'];
  return '<span style="font-size:9.5px;font-weight:bold;color:' + w[1] + ';background:' + w[2] + ';border:1px solid ' + w[1] + ';padding:2px 8px;border-radius:9px;white-space:nowrap">' + w[0] + '</span>';
}
// Bars are drawn with coloured block characters: the Apps Script PDF converter drops every background colour,
// but keeps text colour, so this looks the same in the PDF and in Gmail.
function blocks_(segs, size) {
  return '<span style="font-family:Arial,sans-serif;font-size:' + (size || 11) + 'px;line-height:1;letter-spacing:0;white-space:nowrap">'
    + segs.filter((x) => x[0] > 0).map((x) => '<span style="color:' + x[1] + '">' + new Array(x[0] + 1).join(x[2] || '&#9608;') + '</span>').join('') + '</span>';
}
// Load bar: 26 slots of 5% (0–130%), with a black mark at 100% (a full week).
function loadBar_(pc) {
  const n = Math.round(Math.max(0, Math.min(pc, 130)) / 5); const c = loadColor_(pc);
  const mark = [1, '#14201E', '&#9616;'];
  return blocks_(n <= 20 ? [[n, c], [20 - n, '#F1EFE9'], mark, [6, '#F8F7F3']] : [[20, c], mark, [n - 20, c], [26 - n, '#F8F7F3']], 10);
}
function legend_(coOnly) {
  if (coOnly) return '<div style="font-size:9.5px;color:#6E7874;margin-top:8px;line-height:1.6"><b>How to read it:</b> Impact Units (IU) = task difficulty × sensitivity (Critical 1.5× · High impact 1.25× · Operational 1.0× · Low 0.5×) — used to reflect real value and task criticality rather than counting hours alone. &#10003; done · &#9675; open · ! waiting.</div>';
  return '<div style="font-size:9.5px;color:#6E7874;margin-top:8px;line-height:1.6">'
    + '<b>How to read it:</b> load = hours of work this week ÷ hours available (8 h × working days, minus approved days off). The black line on each bar is a full week (100%). '
    + 'Impact Units (IU) = task size × sensitivity (Critical 1.5× · High impact 1.25× · Operational 1.0× · Low 0.5×) — used to reflect real value and task criticality rather than counting hours alone. '
    + 'Status: <b>Has room</b> under 70% · <b>Well loaded</b> 70–89% · <b>Full</b> 90–100% · <b>Overloaded</b> above 100%. &#10003; done · &#9675; open · ! waiting.</div>';
}
// One person's section: numbers, where the hours went, projects & tasks, and a written summary.
function personBlock_(p, you, coOnly) {
  const e_ = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
  const s = p.sum;
  const parts = [['Tasks done', s.tasks, '#14201E'], ['Meetings', s.meetings, '#5B8DB8'], ['Outside tasks', s.extra, '#D99A26'], ['Business development', s.bd, '#9DB86A'], ['Event days', s.event, '#E8603C'], ['Still planned', p.plannedLeft, '#B9B5A8']].filter((x) => x[1] > 0);
  const tot = parts.reduce((a, x) => a + x[1], 0) || 1;
  const scale = Math.max(tot, s.capacity || 1);
  // 40 slots = the hours available (or the hours worked, if more)
  let used = 0; const segs = parts.map((x) => { const k = Math.round(x[1] / scale * 40); used += k; return [k, x[2]]; });
  const stack = blocks_(segs.concat([[Math.max(40 - used, 0), '#F1EFE9']]), 12);
  const mark = (t) => t.status === 'done' ? '<span style="color:#2F7A5B;font-weight:bold">&#10003;</span>'
    : t.status === 'longer' ? '<span style="color:#87570A;font-weight:bold">&#10003;</span>'
    : t.status === 'notdone' ? '<span style="color:#A63A26;font-weight:bold">!</span>' : '<span style="color:#8A928F">&#9675;</span>';
  const tline = (t) => {
    const sm = SENS_META_[t.priority] || SENS_META_.plan;
    const sz = SIZE_NAME_[t.size] || t.size || 'Medium';
    const iu = impactUnits_(t);
    return '<div style="margin:3px 0">' + mark(t) + '&nbsp; ' + e_(t.title)
      + ' <span style="font-size:9px;color:#3F4B48;font-weight:bold">[' + e_(sz) + ']</span>'
      + ' <span style="font-size:8.5px;color:' + sm[1] + ';font-weight:bold">' + e_(sm[0]) + '</span>'
      + '<span style="color:#6E7874"> · ' + r1(iu) + ' IU' + (coOnly ? '' : ' · ' + r1(t.actualHours || t.hours) + ' h')
      + (!coOnly && t.status === 'longer' ? ' (planned ' + r1(t.hours) + ' h)' : '') + (t.status === 'notdone' ? ' · waiting: ' + e_(String(t.reason || 'reply').toLowerCase().replace(/^waiting( on| for)?\s*/, '')) : '') + (t.status === 'open' ? ' · open' : '') + '</span></div>';
  };
  const keys = Object.keys(p.byProj).sort((a, b) => p.byProj[b].hours - p.byProj[a].hours);
  const projHtml = keys.length ? keys.map((k) => '<div style="margin:0 0 8px"><div style="font-weight:bold;font-size:11.5px">' + e_(k) + ' <span style="color:#6E7874;font-weight:normal">· ' + r1(p.byProj[k].iu) + ' IU' + (coOnly ? '' : ' · ' + r1(p.byProj[k].hours) + ' h') + '</span></div>'
    + p.byProj[k].tasks.slice(0, 8).map(tline).join('') + (p.byProj[k].tasks.length > 8 ? '<div style="color:#8A928F">+' + (p.byProj[k].tasks.length - 8) + ' more</div>' : '') + '</div>').join('')
    : '<div style="color:#8A928F">No tasks this week.</div>';
  const stat = (label, big, small) => '<td style="border:1px solid #E5E3DB;padding:7px 9px;vertical-align:top;width:25%"><div style="font-size:8.5px;color:#6E7874;letter-spacing:.5px">' + label.toUpperCase() + '</div><div style="font-size:17px;font-weight:bold;margin:1px 0">' + big + '</div><div style="font-size:9px;color:#8A928F">' + small + '</div></td>';
  if (coOnly) {
    return '<table style="width:100%;border-collapse:collapse"><tr><td style="padding:0 0 6px"><span style="font-size:15px;font-weight:bold">' + e_(p.name) + '</span>'
      + ' <span style="font-size:10.5px;color:#6E7874">· ' + e_(p.title) + '</span></td></tr></table>'
      + '<table style="width:100%;border-collapse:collapse"><tr>'
      + stat('Impact delivered', r1(p.iuDone) + ' IU', p.done.length + ' of ' + p.assigned + ' tasks') + '<td style="width:6px"></td>'
      + stat('Active impact', r1(p.iuOpen) + ' IU', (p.open.length + p.stuck.length) + ' open or waiting') + '<td style="width:6px"></td>'
      + stat('Tasks done', p.assigned ? p.donePct + '%' : '—', p.done.length + ' closed') + '<td style="width:6px"></td>'
      + stat('Total this week', r1(p.iuDone + p.iuOpen) + ' IU', 'combined impact') + '</tr></table>'
      + '<div style="margin:10px 0 4px;font-size:9.5px;letter-spacing:1px;font-weight:bold;color:#3F4B48">PROJECTS &amp; TASKS</div><div style="font-size:10.5px;line-height:1.5">' + projHtml + '</div>';
  }
  return '<table style="width:100%;border-collapse:collapse"><tr><td style="padding:0 0 6px"><span style="font-size:15px;font-weight:bold">' + e_(p.name) + '</span>'
    + (p.demo ? ' <span style="font-size:9px;color:#8A928F">demo</span>' : '') + ' <span style="font-size:10.5px;color:#6E7874">· ' + e_(p.title) + '</span></td><td style="text-align:right;padding:0 0 6px">' + statusChip_(p.weekPct) + '</td></tr></table>'
    + '<table style="width:100%;border-collapse:collapse"><tr>'
    + stat('Load this week', p.weekPct + '%', r1(p.weekHours) + ' of ' + r1(s.capacity) + ' h available') + '<td style="width:6px"></td>'
    + stat('Impact delivered', r1(p.iuDone) + ' IU', '+ ' + r1(p.iuOpen) + ' IU still open') + '<td style="width:6px"></td>'
    + stat('Tasks done', p.assigned ? p.donePct + '%' : '—', p.done.length + ' of ' + p.assigned + ' tasks') + '<td style="width:6px"></td>'
    + stat('Last week', p.prevPct + '%', 'load last week') + '</tr></table>'
    + '<div style="margin:9px 0 3px;font-size:9.5px;letter-spacing:1px;font-weight:bold;color:#3F4B48">WHERE THE HOURS WENT <span style="font-weight:normal;letter-spacing:0;color:#8A928F">· full bar = ' + r1(s.capacity) + ' h available</span></div>' + stack
    + '<div style="font-size:9.5px;color:#3F4B48;margin-top:4px;line-height:1.7">' + parts.map((x) => '<span style="white-space:nowrap;margin-right:10px"><span style="color:' + x[2] + ';font-size:12px">&#9632;</span> ' + x[0] + ' <b>' + r1(x[1]) + ' h</b></span>').join('')
    + (s.leaveDays ? '<span style="white-space:nowrap">· ' + s.leaveDays + ' day' + (s.leaveDays > 1 ? 's' : '') + ' off (available hours lowered)</span>' : '') + '</div>'
    + '<div style="margin:10px 0 4px;font-size:9.5px;letter-spacing:1px;font-weight:bold;color:#3F4B48">PROJECTS &amp; TASKS</div><div style="font-size:10.5px;line-height:1.5">' + projHtml + '</div>'
    + '<table width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin-top:4px"><tr><td bgcolor="' + loadColor_(p.weekPct) + '" width="4" style="width:4px;background:' + loadColor_(p.weekPct) + ';font-size:1px">&nbsp;</td><td bgcolor="#F4F2EB" style="background:#F4F2EB;border:1px solid #E1DED4;border-left:3px solid ' + loadColor_(p.weekPct) + ';padding:8px 12px;font-size:11.5px;line-height:1.6"><b style="font-size:9.5px;letter-spacing:1px;color:#3F4B48">SUMMARY</b><div>' + narrative_(p, you) + '</div></td></tr></table>';
}
// Plain-language summary of the week (no AI guessing: every sentence comes from the numbers).
function narrative_(p, you) {
  const e_ = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
  const S = you ? 'You' : e_(p.first); const has = you ? 'have' : 'has'; const is = you ? 'are' : 'is'; const her = you ? 'your' : e_(p.first) + '\'s';
  const out = [];
  out.push(S + ' ' + has + ' worked <b>' + r1(p.sum.total - p.plannedLeft) + ' h</b> of ' + r1(p.sum.capacity) + ' h available so far' + (p.plannedLeft ? ', with ' + r1(p.plannedLeft) + ' h of tasks still planned this week' : '') + ' — <b>' + p.weekPct + '% of a full week</b>'
    + (p.prevPct ? (p.weekPct > p.prevPct + 10 ? ', up from ' + p.prevPct + '% last week' : p.weekPct < p.prevPct - 10 ? ', down from ' + p.prevPct + '% last week' : ', about the same as last week') : '') + '.');
  if (p.assigned) {
    let d = S + ' closed <b>' + p.done.length + ' of ' + p.assigned + ' tasks (' + p.donePct + '%)</b>';
    if (p.done.length) d += p.longer.length ? ', ' + (p.done.length - p.longer.length) + ' within the planned hours and ' + p.longer.length + ' that took longer' + (p.longer[0].reason ? ' (' + e_(String(p.longer[0].reason).toLowerCase()) + ')' : '') : ', all within the planned hours';
    out.push(d + '.');
  } else out.push('No tasks were assigned this week' + (p.sum.meetings ? '; the time went to meetings and other work' : '') + '.');
  const keys = Object.keys(p.byProj).sort((a, b) => p.byProj[b].hours - p.byProj[a].hours);
  if (keys.length) out.push('Most of ' + her + ' time went to <b>' + e_(keys[0]) + '</b> (' + r1(p.byProj[keys[0]].hours) + ' h)' + (keys.length > 1 ? ', then ' + keys.slice(1, 3).map(e_).join(' and ') : '') + '.');
  if (p.sum.meetings >= 0.25 * (p.sum.capacity || 40)) out.push('Meetings took ' + r1(p.sum.meetings) + ' h — a big share of the week.');
  if (p.stuck.length) out.push(p.stuck.length + ' task' + (p.stuck.length > 1 ? 's are' : ' is') + ' waiting: ' + p.stuck.slice(0, 2).map((t) => e_(t.title)).join(', ') + '.');
  out.push(p.weekPct > 100 && p.prevPct > 100 ? (you ? 'This is the second week above a full load — tell your manager so work can be moved.' : 'Second week above a full load — worth moving some of the work.')
    : p.weekPct > 100 ? S + ' ' + is + ' over a full week; ' + (you ? 'flag it early if something has to wait.' : 'keep an eye before adding more.')
      : p.weekPct >= 70 ? 'A well-loaded week.' : (you ? 'You have room this week for more work.' : S + ' has room for more work this week.'));
  return out.join(' ');
}
function weeklyDigest() {
  const ctx = context_(); const s = ctx.settings;
  const w = lastWeeks_(2, s)[0]; // the week that just ended
  const rows = ctx.users.filter((u) => u.active !== false && String(u.active).toUpperCase() !== 'FALSE' && !/^(head|management)$/.test(String(u.roles).trim()))
    .filter((u) => !/\.demo@/.test(String(u.email))).map((u) => ({ u, name: u.name, roles: String(u.roles), sum: summary_(String(u.email).toLowerCase(), w, ctx) }))
    .filter((x) => x.sum.pct >= 100).sort((a, b) => b.sum.pct - a.sum.pct);
  if (!rows.length) return;
  const html = (h) => '<div style="font-family:Segoe UI,Arial,sans-serif;color:#14201E;font-size:14px;line-height:1.6"><p>Dear ' + String(nameOf_(h)).split(' ')[0] + ',</p><p>Last week (starting ' + w + ') ' + (rows.length === 1 ? 'one person was' : rows.length + ' people were') + ' at or above a full week of work:</p><table style="border-collapse:collapse;font-size:13.5px">'
    + rows.map((x) => '<tr><td style="padding:4px 16px 4px 0"><b>' + x.name + '</b></td><td style="padding:4px 16px 4px 0;color:#6E7874">' + titleOf_(x.u) + '</td><td style="padding:4px 0">' + x.sum.total + ' h, ' + x.sum.pct + '%' + (x.sum.eventDays ? ' (event days)' : '') + '</td></tr>').join('')
    + '</table><p>It may be worth checking in with them before this week fills up.</p><p>Best regards,<br>GIE Pulse<br><span style="color:#6E7874">PMO · GIE</span></p></div>';
  heads_().forEach((h) => MailApp.sendEmail({ to: h, subject: 'Workload heads-up · ' + rows.length + (rows.length === 1 ? ' person' : ' people') + ' over a full week', htmlBody: html(h), name: 'GIE Pulse' }));
}

function cleanAttachments_(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((a) => a && /^https:\/\//.test(String(a.url))).slice(0, 10)
    .map((a) => ({ type: a.type === 'file' ? 'file' : 'link', name: String(a.name || a.url).slice(0, 120), url: String(a.url).slice(0, 500) }));
}

/* ------------------------------------------------------------------ demo data (for presentations) */
// Run seedDemo() once from the editor; run removeDemo() to clean everything up.
const DEMO = [
  ['sara.demo@gie.xyz', 'Sara Adel (demo)', 'coordinator', 0],      // ~90% this week  → near
  ['omar.demo@gie.xyz', 'Omar Nabil (demo)', 'coordinator', 0],     // ~25% this week  → #في_الرايق
  ['mona.demo@gie.xyz', 'Mona Hassan (demo)', 'coordinator', 0],    // ~120% + event day → critical
  ['karim.demo@gie.xyz', 'Karim Fathy (demo)', 'pm,coordinator', 0.25] // ~105% two weeks → over / two weeks
];
// Demo data is laid out around THIS week, so the four people always show four different loads.
// Run seedDemo() again any week to refresh it.
function seedDemo() {
  setup();
  removeDemo();
  const users = sheet_('Users');
  DEMO.forEach((u) => users.appendRow([u[0], u[1], u[2], u[3], '', '', false, true]));
  MEMO = {};
  const s = settings_(); const weeks = lastWeeks_(4, s);
  const P = {}; rows_('Projects').forEach((p) => { P[p.name] = p.id; });
  const pm = 'ahmed.emad@gie.xyz';
  const add = (who, proj, title, size, w, status, extra) => { const hours = s.sizes[size]; return append_('Tasks', Object.assign({ id: uid_(), projectId: P[proj] || '', title, size, hours, assignee: who, createdBy: pm, createdAt: weeks[w] + 'T08:00:00.000Z', due: '', status, actualHours: status === 'open' || status === 'notdone' ? '' : hours, reason: '', note: '', doneAt: status === 'done' || status === 'longer' ? weeks[w] + 'T14:00:00.000Z' : '', week: status === 'done' || status === 'longer' ? weeks[w] : '', desc: '', attachments: '' }, extra || {})); };
  const [sa, om, mo, ka] = DEMO.map((u) => u[0]);
  // Sara — busy, close to full (SeaPerch + Ground Robotics)
  add(sa, 'SeaPerch', 'Team registration follow-up', 'hard', 0, 'done');
  add(sa, 'SeaPerch', 'Judges schedule', 'medium', 0, 'done');
  add(sa, 'Minesweeper', 'Arena layout & materials list', 'veryLarge', 1, 'longer', { actualHours: 16, reason: 'Partner changes' });
  add(sa, 'Minesweeper', 'Rules booklet (Arabic)', 'hard', 1, 'done');
  add(sa, 'Metal Monster', 'Venue visit & logistics', 'veryLarge', 2, 'longer', { actualHours: 14, reason: 'Team delays' });
  add(sa, 'SeaPerch', 'Kit delivery tracking', 'hard', 2, 'done');
  add(sa, 'Minesweeper', 'Sponsor deck update', 'hard', 3, 'done');
  add(sa, 'SeaPerch', 'Weekly team calls', 'hard', 3, 'done');
  add(sa, 'Metal Monster', 'Mentors briefing', 'hard', 3, 'done');
  add(sa, 'Minesweeper', 'Final judging sheet', 'hard', 3, 'open', { desc: 'جهّزي شيت التحكيم النهائي بنفس معايير السنة اللي فاتت، وضيفي خانة للملاحظات.', attachments: JSON.stringify([{ type: 'link', name: 'Judging criteria', url: 'https://docs.google.com/spreadsheets/' }]) });
  add(sa, 'Metal Monster', 'Teams certificates', 'medium', 3, 'notdone', { reason: 'Waiting for reply' });
  // Omar — light week (IoT + Safe AI Cup)
  add(om, 'IoT', 'Workshop invitations', 'medium', 0, 'done');
  add(om, 'Safe AI Cup', 'Registration form', 'medium', 1, 'done');
  add(om, 'Safe AI Cup', 'Social posts calendar', 'hard', 2, 'done');
  add(om, 'IoT', 'Lab booking', 'easy', 3, 'done');
  add(om, 'IoT', 'Mentors list', 'medium', 3, 'done');
  add(om, 'Safe AI Cup', 'Partner outreach emails', 'hard', 3, 'open', { desc: 'ابعت إيميل تعريفي لكل شريك في الشيت المرفق، واستخدم القالب الموحد.' });
  // Mona — event week: very full, one event final day (12 h)
  add(mo, 'Deep Tech', 'Speakers list', 'medium', 0, 'done');
  add(mo, 'Deep Tech', 'Run-of-show & agenda', 'hard', 1, 'done');
  add(mo, 'Deep Tech', 'Venue & logistics', 'veryLarge', 2, 'longer', { actualHours: 14, reason: 'Partner changes' });
  add(mo, 'Deep Tech', 'Kits & materials delivery', 'hard', 2, 'done');
  add(mo, 'Deep Tech', 'Competition website', 'veryLarge', 3, 'done');
  add(mo, 'Deep Tech', 'Judge briefing', 'medium', 3, 'done');
  add(mo, 'Deep Tech', 'Teams certificates', 'medium', 3, 'done');
  add(mo, 'Deep Tech', 'Workshop / training session', 'hard', 3, 'done');
  add(mo, 'Deep Tech', 'Event day (Grand day)', 'grandDay', 3, 'open', { desc: 'يوم الإيفنت نفسه: التشغيل والمتابعة من أول اليوم لآخره' });
  const ev = new Date(weeks[3] + 'T00:00:00'); ev.setDate(ev.getDate() + 1); const evDay = Utilities.formatDate(ev, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  append_('Leaves', { id: uid_(), email: mo, type: 'event', start: evDay, end: evDay, days: 1, reason: 'Deep Tech final day', otDate: '', otApprover: '', projectId: P['Deep Tech'] || '', late: false, status: 'recorded', decidedBy: pm, decidedAt: new Date().toISOString(), note: '', createdAt: new Date().toISOString(), confirmedAt: '' });
  // Karim — manager + coordinator, above capacity two weeks running
  add(ka, 'Arab FinTech Challenge', 'Partner & sponsor outreach', 'hard', 0, 'done');
  add(ka, 'Arab FinTech Challenge', 'Budget plan', 'hard', 1, 'done');
  add(ka, 'Arab FinTech Challenge', 'Rules & judging guide', 'hard', 2, 'done');
  add(ka, 'Arab FinTech Challenge', 'Mentors & judges list', 'medium', 2, 'done');
  add(ka, 'Arab FinTech Challenge', 'Workshop / training session', 'hard', 2, 'longer', { actualHours: 9, reason: 'Task grew' });
  add(ka, 'Arab FinTech Challenge', 'Competition website', 'veryLarge', 3, 'done');
  add(ka, 'Arab FinTech Challenge', 'Social media & announcement plan', 'medium', 3, 'done');
  add(ka, 'Arab FinTech Challenge', 'Weekly team follow-ups', 'hard', 3, 'done');
  add(ka, 'Arab FinTech Challenge', 'Final report', 'hard', 3, 'open');
  // meetings + outside work, week by week (oldest → this week)
  [[sa, [9, 10, 11, 12]], [om, [4, 5, 5, 3]], [mo, [6, 8, 10, 10]], [ka, [8, 9, 12, 12]]].forEach(([who, hrs]) => weeks.forEach((w, i) => append_('Meetings', { email: who, week: w, hours: hrs[i], count: Math.round(hrs[i] / 1.5), recurringHours: Math.min(hrs[i], 4), syncedAt: new Date().toISOString() })));
  [[sa, [3, 5, 6, 6]], [om, [1, 0, 2, 2]], [mo, [2, 3, 4, 4]], [ka, [2, 3, 4, 3]]].forEach(([who, hrs]) => weeks.forEach((w, i) => { if (hrs[i]) append_('ExtraWork', { id: uid_(), email: who, type: 'Urgent', hours: hrs[i], projectId: '', date: w + 'T10:00:00.000Z', week: w }); }));
  // extra hours: some approved (a balance), one waiting for the head of PMO
  const day = (w, k) => { const d = new Date(weeks[w] + 'T00:00:00'); d.setDate(d.getDate() + k); return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'); };
  [[sa, 1, 5, 6, 'Setting up the SeaPerch pool test on Friday', 'approved'], [mo, 2, 5, 8, 'Deep Tech venue setup the day before the event', 'approved'], [ka, 2, 4, 3, 'Late call with Arab FinTech partners', 'approved'], [mo, 3, 0, 4, 'Stayed after hours to finish the run-of-show', 'pending'], [ka, 3, 1, 2.5, 'Sponsor deck changes requested the same evening', 'pending']]
    .forEach(([who, w, k, h, why, st]) => append_('ExtraHours', { id: uid_(), email: who, workDate: day(w, k), hours: h, reason: why, projectId: '', status: st, decidedBy: st === 'approved' ? 'mkatatny@gie.xyz' : '', decidedAt: st === 'approved' ? new Date().toISOString() : '', note: '', createdAt: new Date().toISOString() }));
}

// Job titles that differ from the role (same permissions). Run once from the editor.
function setTitles() {
  const T = { 'a.kader@gie.ae': 'Program Manager', 'mohammad.essam@gie.xyz': 'Program Manager' };
  setup(); MEMO = {};
  rows_('Users').forEach((u) => { const t = T[String(u.email).toLowerCase()]; if (t) update_('Users', u._row, { title: t }); });
}
function removeDemo() {
  const emails = DEMO.map((u) => u[0]);
  [['Users', 'email'], ['Tasks', 'assignee'], ['Meetings', 'email'], ['ExtraWork', 'email'], ['TimeRequests', 'requester'], ['Leaves', 'email'], ['Notifications', 'email'], ['ExtraHours', 'email']].forEach(([tab, key]) => {
    if (!sheet_(tab)) return;
    const list = rows_(tab).filter((r) => emails.indexOf(String(r[key]).toLowerCase()) >= 0).map((r) => r._row).sort((a, b) => b - a);
    list.forEach((row) => sheet_(tab).deleteRow(row));
    delete MEMO[tab];
  });
}
function syncDailyOvertime_(email, workDate) {
  // Extra hours now come from the Check in / Check out timer (closeWorkDay). The old count from task hours stays off
  // unless the setting taskOvertime is true, so a day is never counted twice.
  if (!isTrue_(settings_().taskOvertime)) return;
  email = String(email || '').toLowerCase();
  if (!email || !/^\d{4}-\d{2}-\d{2}$/.test(String(workDate || ''))) return;
  const s = settings_();
  const limit = Number(s.hoursPerDay) || 8;
  delete MEMO.Tasks;
  const dayHours = rows_('Tasks').filter((t) => {
    if (String(t.assignee).toLowerCase() !== email) return false;
    if (t.status !== 'done' && t.status !== 'longer') return false;
    const td = /^\d{4}-\d{2}-\d{2}$/.test(String(t.taskDate || ''))
      ? String(t.taskDate)
      : (t.doneAt ? Utilities.formatDate(new Date(t.doneAt), 'Africa/Cairo', 'yyyy-MM-dd') : '');
    return td === workDate;
  }).reduce((a, t) => a + (Number(t.actualHours || t.hours) || 0), 0);
  const over = Math.round((dayHours - limit) * 4) / 4;
  if (!sheet_('ExtraHours')) ensureTab_('ExtraHours', TABS.ExtraHours);
  delete MEMO.ExtraHours;
  const autoId = 'auto_' + email + '_' + workDate;
  const existing = rows_('ExtraHours').find((r) => r.id === autoId);
  if (over > 0) {
    const reason = 'Auto overtime (' + Math.round(dayHours * 10) / 10 + ' h logged on ' + workDate + ')';
    if (existing) update_('ExtraHours', existing._row, { hours: over, reason, status: 'approved', decidedBy: 'auto', decidedAt: new Date().toISOString() });
    else append_('ExtraHours', { id: autoId, email, workDate, hours: over, reason, projectId: '', status: 'approved', decidedBy: 'auto', decidedAt: new Date().toISOString(), note: 'Automatic >8h/day', createdAt: new Date().toISOString() });
  } else if (existing && existing.status !== 'cancelled') {
    update_('ExtraHours', existing._row, { status: 'cancelled' });
  }
}

function resetForLaunch() {
  removeDemo();
  ['Tasks', 'TimeRequests', 'ExtraWork', 'EstimateLog', 'Reports', 'Leaves', 'ExtraHours', 'Notifications', 'MeetingsLog'].forEach((tab) => {
    const sh = sheet_(tab);
    if (sh && sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
    delete MEMO[tab];
  });
  const props = PropertiesService.getScriptProperties();
  const all = props.getProperties();
  Object.keys(all).forEach((k) => { if (/^(ring_|seen_)/.test(k)) props.deleteProperty(k); });
  Logger.log('resetForLaunch completed');
  return 'ok';
}
function setupTeamFixes() {
  setup();
  delete MEMO.Users; delete MEMO.Projects;
  const users = rows_('Users');
  if (!users.some((u) => String(u.email).toLowerCase() === 'ziad.elkaraly@gie.xyz')) {
    append_('Users', { email: 'ziad.elkaraly@gie.xyz', name: 'Zaid Elkaraly', roles: 'coordinator', bdShare: 0, photo: '', lastSeen: '', hashtagsOff: 'FALSE', active: 'TRUE', title: 'Coordinator' });
  }
  const essam = 'mohammad.essam@gie.xyz';
  rows_('Projects').forEach((p) => {
    const nm = String(p.name || '').toLowerCase();
    const mgrs = String(p.managers || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (/deep\s*tech/.test(nm) && mgrs.indexOf(essam) >= 0) {
      update_('Projects', p._row, { managers: mgrs.filter((x) => x !== essam).join(', ') });
    }
    if (/\biot\b/.test(nm) && mgrs.indexOf(essam) < 0) {
      update_('Projects', p._row, { managers: mgrs.concat([essam]).join(', ') });
    }
  });
  Logger.log('setupTeamFixes completed');
  return 'ok';
}
function cleanupDuplicateDomainUsers() {
  MEMO = {};
  const users = rows_('Users');
  const groups = [];
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const seen = {};
  users.forEach((u) => {
    const em = String(u.email || '').toLowerCase().trim();
    const parts = em.split('@');
    if (parts.length !== 2 || ALLOWED_DOMAINS.indexOf(parts[1]) < 0) return;
    const nm = norm(u.name);
    let grp = groups.find((g) => g.some((x) => String(x.email).toLowerCase().split('@')[0] === parts[0] || (nm && norm(x.name) === nm)));
    if (!grp) { grp = []; groups.push(grp); }
    if (!seen[u._row]) { seen[u._row] = true; grp.push(u); }
  });
  const delRows = [];
  const merged = [];
  groups.forEach((grp) => {
    if (grp.length < 2) return;
    const primary = grp.find((u) => /superadmin|head|pm/.test(String(u.roles))) || grp.find((u) => /@gie\.xyz$/.test(String(u.email).toLowerCase())) || grp[0];
    const pEmail = String(primary.email).toLowerCase().trim();
    grp.forEach((u) => {
      if (u._row === primary._row) return;
      if (!primary.photo && u.photo) { update_('Users', primary._row, { photo: u.photo }); primary.photo = u.photo; }
      const dEmail = String(u.email).toLowerCase().trim();
      ['Tasks', 'Leaves', 'ExtraHours', 'BD', 'VoiceSamples', 'MeetingsLog', 'TimeRequests'].forEach((tab) => {
        if (!sheet_(tab)) return;
        rows_(tab).forEach((r) => {
          const ch = {};
          if (r.email && String(r.email).toLowerCase() === dEmail) ch.email = pEmail;
          if (r.assignee && String(r.assignee).toLowerCase() === dEmail) ch.assignee = pEmail;
          if (r.createdBy && String(r.createdBy).toLowerCase() === dEmail) ch.createdBy = pEmail;
          if (Object.keys(ch).length) update_(tab, r._row, ch);
        });
      });
      delRows.push(u._row);
      merged.push(dEmail + ' -> ' + pEmail);
    });
  });
  if (delRows.length) {
    const sh = sheet_('Users');
    delRows.sort((a, b) => b - a).forEach((row) => sh.deleteRow(row));
  }
  Logger.log('cleanupDuplicateDomainUsers: ' + (merged.length ? merged.join(', ') : 'none'));
  return merged;
}


/* ------------------------------------------------------------------ extra hours from the Check in timer */
// Work day: 3 AM to 3 AM Cairo time (before 3 AM belongs to the day before).
function workDay_(d) { return Utilities.formatDate(new Date(new Date(d).getTime() - 3 * 3600000), 'Africa/Cairo', 'yyyy-MM-dd'); }
// A check in at 6 PM or later (up to 3 AM) is an extra-hours check in.
function extraTime_(d) { const h = Number(Utilities.formatDate(new Date(d), 'Africa/Cairo', 'H')); return h >= 18 || h < 3; }
function ciParse_(v) { try { const x = JSON.parse(v || '[]'); return Array.isArray(x) ? x : []; } catch (e) { return []; } }
function ciProjects_(list) {
  return (Array.isArray(list) ? list : []).slice(0, 30).map((x) => ({ projectId: String(x.projectId || ''), hours: Number(x.hours) || 0, titles: (Array.isArray(x.titles) ? x.titles : []).slice(0, 30).map((t) => String(t).slice(0, 200)) }))
    .filter((x) => x.titles.length);
}
function ciMergeProjects_(a, b) {
  const by = {};
  a.concat(b).forEach((x) => { const k = x.projectId; const y = by[k] = by[k] || { projectId: k, hours: 0, titles: [] };
    x.titles.forEach((t) => { if (y.titles.indexOf(t) < 0) y.titles.push(t); }); y.hours = Math.max(y.hours, Number(x.hours) || 0); }); // same project twice: keep the larger task total
  return Object.keys(by).map((k) => by[k]);
}
// Split hours over projects by the hours of their tasks (equal when none), in quarter hours that add up to the total.
function ciSplit_(projects, total) {
  const list = projects.filter((x) => x.titles && x.titles.length);
  const units = Math.round(total * 4);
  if (units <= 0) return [];
  if (!list.length) return [{ projectId: '', hours: units / 4, titles: [] }];
  const sum = list.reduce((a, x) => a + (Number(x.hours) || 0), 0);
  const raw = list.map((x) => units * (sum > 0 ? (Number(x.hours) || 0) / sum : 1 / list.length));
  const got = raw.map(Math.floor); let left = units - got.reduce((a, x) => a + x, 0);
  raw.map((r, i) => [r - got[i], i]).sort((x, y) => y[0] - x[0]).forEach((p) => { if (left > 0) { got[p[1]]++; left--; } });
  return list.map((x, i) => ({ projectId: x.projectId, hours: got[i] / 4, titles: x.titles })).filter((x) => x.hours > 0);
}
function ciCols_() {
  const sh = sheet_('CheckIns'); if (!sh) return;
  if (sh.getLastColumn() < TABS.CheckIns.length) { sh.getRange(1, 1, 1, TABS.CheckIns.length).setValues([TABS.CheckIns]); delete MEMO.CheckIns; }
}
function ciOpen_(email) {
  return rows_('CheckIns').filter((r) => String(r.email).toLowerCase() === String(email).toLowerCase() && !r.outAt).sort((a, b) => String(b.inAt).localeCompare(String(a.inAt)))[0];
}
const ciIsX_ = (r) => r.extra === true || String(r.extra).toUpperCase() === 'TRUE';
const ciLen_ = (r) => Math.max(0, (Date.parse(r.outAt) - Date.parse(r.inAt)) / 3600000);
// The day's timer: total, and what counts as extra (check ins at 6 PM or later whole, the others past hoursPerDay).
function ciDayHours_(list, limit) {
  const normal = list.filter((r) => !ciIsX_(r)); const extra = list.filter(ciIsX_);
  const over = Math.max(0, normal.reduce((a, r) => a + ciLen_(r), 0) - limit);
  const late = extra.reduce((a, r) => a + ciLen_(r), 0);
  return { total: list.reduce((a, r) => a + ciLen_(r), 0), over: over + late, normalOver: over, late, normal, extra };
}
// One person, one work day: check ins at 6 PM or later always count whole; the others count past hoursPerDay (8)
// only when the latest answer at Check out was Yes (a No, forgot the timer, or no answer: that part counts nothing).
// Each project gets one pending Extra hours request for the head of PMO; a request already decided is never changed.
function closeDayFor_(email, day) {
  email = String(email).toLowerCase();
  if (!sheet_('ExtraHours')) ensureTab_('ExtraHours', TABS.ExtraHours);
  delete MEMO.CheckIns; delete MEMO.ExtraHours;
  const s = settings_(); const limit = Number(s.hoursPerDay) || 8;
  const list = rows_('CheckIns').filter((r) => String(r.email).toLowerCase() === email && String(r.workDate) === day && r.outAt && r.outAt !== 'none');
  const said = list.filter((r) => !ciIsX_(r) && (r.overtime === 'yes' || r.overtime === 'no')).sort((a, b) => String(b.outAt).localeCompare(String(a.outAt)))[0];
  const h = ciDayHours_(list, limit);
  const normal = h.normal; const extra = h.extra; const over = said && said.overtime === 'yes' ? h.normalOver : 0; const late = h.late;
  const proj = (rs) => rs.reduce((a, r) => ciMergeProjects_(a, ciParse_(r.projects)), []);
  const parts = {};
  ciSplit_(proj(normal), over).concat(ciSplit_(proj(extra), late)).forEach((x) => {
    const y = parts[x.projectId] = parts[x.projectId] || { hours: 0, titles: [] }; y.hours += x.hours;
    x.titles.forEach((t) => { if (y.titles.indexOf(t) < 0) y.titles.push(t); });
  });
  const total = Math.round(Object.keys(parts).reduce((a, k) => a + parts[k].hours, 0) * 100) / 100;
  const now = new Date().toISOString(); let changed = false;
  const mine = rows_('ExtraHours').filter((r) => String(r.id).indexOf('timer_' + email + '_' + day + '_') === 0);
  Object.keys(parts).forEach((pid) => {
    const id = 'timer_' + email + '_' + day + '_' + (pid || 'none'); const x = parts[pid];
    const reason = 'Check in timer on ' + day + (x.titles.length ? ': ' + x.titles.join(', ') : '');
    const ex = mine.find((r) => r.id === id);
    if (ex) { if (ex.status === 'pending' && Number(ex.hours) !== x.hours) { update_('ExtraHours', ex._row, { hours: x.hours, reason: reason.slice(0, 600) }); changed = true; } }
    else { append_('ExtraHours', { id, email, workDate: day, hours: x.hours, reason: reason.slice(0, 600), projectId: pid, status: 'pending', decidedBy: '', decidedAt: '', note: 'Automatic from Check in / Check out', createdAt: now }); changed = true; }
  });
  if (changed && total > 0) heads_().forEach((h) => notify_(h, 'Extra hours · ' + nameOf_(email), total + ' h on ' + day + ' · from Check in / Check out', 'extra', 'timer_' + email + '_' + day));
  return total;
}
// Runs every night at ~3 AM Cairo: closes the work day that just ended for everyone who checked in
// (check ins after 6 PM, plus the over-8 hours of anyone who said Yes).
function closeWorkDay() {
  if (!sheet_('CheckIns')) return;
  delete MEMO.CheckIns;
  const day = workDay_(new Date(Date.now() - 3600000));
  const emails = {};
  rows_('CheckIns').filter((r) => String(r.workDate) === day).forEach((r) => { emails[String(r.email).toLowerCase()] = true; });
  Object.keys(emails).forEach((e) => { try { closeDayFor_(e, day); } catch (err) { console.log('closeWorkDay ' + e + ': ' + err); } });
}
// Run once from the editor (or it is added the first time the super admin opens the app).
function installCloseWorkDay() {
  ScriptApp.getProjectTriggers().forEach((t) => { if (t.getHandlerFunction() === 'closeWorkDay') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('closeWorkDay').timeBased().everyDays(1).atHour(3).nearMinute(5).inTimezone('Africa/Cairo').create();
  PropertiesService.getScriptProperties().setProperty('closeDayTrigger', 'v1');
}


/* ------------------------------------------------------------------ extra hours used for overtime leave */
const r1_ = (n) => Math.round((Number(n) || 0) * 10) / 10;
// The ExtraHours tab gets its new leaveId column the first time it is needed.
function xhCols_() {
  const sh = sheet_('ExtraHours'); if (!sh) return;
  if (sh.getLastColumn() < TABS.ExtraHours.length) { sh.getRange(1, 1, 1, TABS.ExtraHours.length).setValues([TABS.ExtraHours]); delete MEMO.ExtraHours; }
}
// The person's own approved entries that are not used yet, from the ids they picked.
function xhPick_(email, ids) {
  if (!Array.isArray(ids) || !ids.length || !sheet_('ExtraHours')) return [];
  xhCols_();
  const want = ids.map(String);
  const list = rows_('ExtraHours').filter((x) => want.indexOf(String(x.id)) >= 0);
  if (list.length !== want.length || list.some((x) => String(x.email).toLowerCase() !== email || x.status !== 'approved' || x.leaveId)) throw new Error('extra_hours_not_available');
  return list;
}
// A cancelled or declined overtime leave gives its extra hours back.
function xhRelease_(leaveId) {
  if (!sheet_('ExtraHours')) return;
  xhCols_();
  rows_('ExtraHours').filter((x) => String(x.leaveId) === String(leaveId)).forEach((x) => update_('ExtraHours', x._row, { leaveId: '' }));
}
