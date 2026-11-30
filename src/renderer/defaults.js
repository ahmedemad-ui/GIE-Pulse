'use strict';
/* Built-in labels and suggestions, so the lists are never empty even before the server answers (kept in step with backend DEFAULT_SETTINGS). */
const FALLBACK = {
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
const packsOf = (s) => (s && s.packs && Object.keys(s.packs).length ? s.packs : FALLBACK.packs);
const phasesOf = (s) => (s && s.phases && Object.keys(s.phases).length ? s.phases : FALLBACK.phases);
