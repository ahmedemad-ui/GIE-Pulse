# GIE Pulse — handoff (state on 7 Dec 2026)

Read this first in a new chat. Reply to Ahmed in **Egyptian Arabic (Arabic script)** always.

## What it is
Internal Windows desktop app (Electron) for GIE's PMO. Turns workload into numbers using agreed task sizes (no timers):
Easy 1 h · Medium 3 h · Hard 6 h · Very large 12 h, plus custom hours. Capacity = 8 h × 5 days = 40 h/week.
Load = done task hours + outside work + meetings (Google Calendar) + business development (25% = 10 h/week for PMs and Ahmed).
Colors: < 70 calm · 70–100 work · > 100 over.

## Where everything lives
| Thing | Where |
|---|---|
| Code (private) | github.com/ahmedemad-ui/GIE-Pulse (branch `main`) |
| Installers (public) | github.com/ahmedemad-ui/GIE-Pulse-downloads/releases |
| Direct download | https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/latest/download/GIE-Pulse-Setup.exe |
| Data | Google Sheet **"GIE Pulse — Data"** on ahmed.emad@gie.xyz Drive (id `1SZZQIgGHfTt83yvzhfjObc3hjSjl_oWInEGUm_vpvNw`) |
| Backend | Apps Script project **"GIE Pulse Backend"** bound to that sheet (script id `1z9tA0Js7vJ800loUd5ZhHppQIelH3KGR2-8ub0qCtRp6xcOQSlcslbn0`) — Web app, Execute as Me, access Anyone; same URL across versions (edit deployment → New version) |
| Backend URL | `https://script.google.com/macros/s/AKfycbzeXGro8ABG68doXo_Nje8PSEa5IJqmeLTFKmVs1rfCBljfGxC_X4Aabdc5C_fKYqXo/exec` |
| Google Cloud | project `gie-pulse`, OAuth consent **Internal**, Desktop client "GIE Pulse Desktop" (client id `359356555489-euk7u96vrnko9qp8k3gh2bje1dpp2j3d.apps.googleusercontent.com`). Scopes: openid, email, profile, calendar.readonly, gmail.send. Calendar + Gmail APIs enabled |
| Script property | `CLIENT_ID` = the client id above; `ATTACH_FOLDER` = Drive folder for task files (created on first use) |
| GitHub secrets (GIE-Pulse) | `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `BACKEND_URL`, `RELEASE_TOKEN` (fine-grained PAT, Contents R/W on both repos, no expiry) |

## Release flow
Bump `version` in `package.json` on `main` → GitHub Action builds the Windows installer and publishes to GIE-Pulse-downloads. Installed apps auto-update (check on start + hourly).
Pushing: Claude uploads files through github.com's "Upload files" page in Chrome (the Composio GitHub API gets blocked by a WAF on large files).
Backend: edit Code.gs in the Apps Script editor (Monaco: `monaco.editor.getModels()[0]`), Save, run a function if needed, then Deploy → Manage deployments → Edit → **New version**.
Security rule: Claude never types passwords, tokens or secrets; Ahmed pastes those himself and clicks Allow on Google prompts.

## People & roles
- Super admin: Ahmed Emad (ahmed.emad@gie.xyz) — also PM (SeaPerch with Essam, Arab FinTech) and coordinator.
- Head of PMO: Mohamed El Katatny (mkatatny@gie.xyz).
- PMs: Mohammad Essam (SeaPerch, Deep Tech, Ground Robotics) · Youssef Khater (UAE Hackathon, Fanni Mobtaker) · Ahmad Abd El-Kader a.kader@gie.ae (IoT) · Mohamed Fahmy (Safe AI Cup) · Esraa Elmaghraby (Ground Robotics with Essam; also coordinator).
- Coordinators: Ali Hamed, Mohamed Hagag, Ziad Aboelsaoud, Mohamed Sobhi (+ Esraa, Ahmed). Coordinators are not tied to one project.
- Ground Robotics has two tracks: **Minesweeper** and **Metal Monster** (rows in Projects with `parent` = Ground Robotics id `71789433`). In "My project" the tracks show directly in the project list.
- Allowed sign-in domains: gie.xyz, gie.ae, dsqr.xyz.

## Popups
Head gets a popup when someone is > 120%, > 100% two weeks in a row, or a PM is > 100% (once a day per person unless it gets worse). A PM gets a popup when a team member goes > 100%.

## Versions
- **0.1.0** first release.
- **0.2.0** fixes: Sheets turned numeric ids/dates into numbers/Dates (Ground Robotics didn't open, meetings showed 0 in Department) — now normalised as text. Theme "Midnight & Ivory" (deep ink band, ivory paper, lime accent #C9F26A, Bahnschrift for numbers). New one-page management report (volume in hours + full working weeks, where the time went, capacity map with words not rankings, delivery, "worth a look" notes) + live preview in Reports. Report/email footer: "Every hour, accounted for." Hashtags kept funny (Ahmed's choice) and never appear in management reports/emails; "#رجعنا_نتنفس" only shows after a heavy week.
- **0.3.0** (never released on its own; folded into 0.4.0): top update bar ("Restart & update"); task description (Arabic OK, 2 lines, click to expand); attachments as small chips; super-admin **View as** switch (preview as anyone; never syncs your calendar into theirs); demo data.
- **0.4.0**:
  - Ground Robotics: click it → Minesweeper / Metal Monster open in a row right under the project list.
  - Attachments: uploads go to the **uploader's own Drive** (My Drive, no forced folder — they can move files anywhere; scope `drive.file`), auto-shared View/Edit (chosen in the task form) with the assignee + the uploader's domain. Pasted links show a reminder popup to set sharing. Nothing lands on Ahmed's Drive.
  - **Time off** tab (everyone), calm "holiday" theme: Overtime leave (reason + date worked + who approved, Katatny selectable), Annual, Casual (7/year, balance shown).
  - **Event final days** 🔥 are WORK, not leave (0.4.2): a size option when a PM adds a task (for someone on their project) and in **+ Add my task** (anyone, for themselves). From/To dates; each working day counts 10 h (`eventHoursPerDay`). Shown as a fire card in My tasks. Stored in the `Leaves` sheet as type `event` (shares the date logic).
  - **+ Add my task** (0.4.2): anyone adds a task for themselves — project, size or event days, optional note.
  - **Meetings card** (0.4.2): lists this week's meetings (day, time, title) with **Join** for Meet/Zoom links; titles stay on the computer, only totals go to the backend.
  - **Drive editor check** (0.4.2): linked Docs/Sheets/Slides are checked for the assignee; if not Editor, a popup fixes it in one click (scope `drive`, internal app).
  - **Mac** (0.4.1+): built as universal .dmg; update bar with "Download update" (same as Wasel — no Apple certificate, so no silent self-update). Rule: annual/overtime need ≥ 3 days' notice, otherwise counted as casual (popup with X at date pick).
  - **Requests** tab (head of PMO): approve/decline with a note → in-app notification + email to the person (from the head's Gmail). Person then presses **✓ Confirm** → formal Arabic email from their Gmail to HR (hasnaa.salah@gie.xyz) + the head (mkatatny@gie.xyz).
  - Leave submit also emails the head (from the requester's Gmail). Bell with notifications in the header; popups on open.
  - Approved leave lowers that week's capacity (8 h/day, Sun–Thu); event days add hours. Reports include "Event final days" in where-the-time-went.
  - Weekly heads-up email (Sunday ~9:00 Cairo) to the head listing anyone ≥ 100% last week: run `installDigest()` once in Apps Script.
  - Floating splash: transparent window, glowing pulse + rotating encouraging lines (EN/AR) + "DEVELOPED BY AHMED EMAD". "Developed by Ahmed Emad" also under the user name in the header.
  - New sheet tabs: `Leaves`, `Notifications` (created by `setup()`).

## Demo accounts (for presentations)
Not real Google accounts — demo people in the sheet, seen through **View as**:
- Sara Adel (demo) · sara.demo@gie.xyz — busy coordinator (SeaPerch, Minesweeper, Metal Monster; some tasks ran long; one not done).
- Omar Nabil (demo) · omar.demo@gie.xyz — light coordinator (IoT, Safe AI Cup).
Create with `seedDemo()` in the Apps Script editor; delete everything with `removeDemo()`.

## Next big step
**Android APK** after the feature set settles — plan: reuse the same renderer (HTML/CSS/JS) in a Capacitor shell; the backend is already web-based, so only sign-in (Google on Android) and the Calendar/Gmail/Drive calls move to the mobile side.
Must keep the same identity on Android:
- Opening (splash): the floating pulse + rotating encouraging lines (EN/AR) + **DEVELOPED BY AHMED EMAD**, on a transparent/ink background (Android 12+ splash API for the icon, then the animated screen until data loads).
- Inside the app: "Developed by **Ahmed Emad**" under the user's name (profile/menu), name in the accent color.

## Open ideas (not built)
Forecast load for the next 2 weeks · approval reminders after 48 h · weekly lock · Windows notifications · pilot on one project · edit a task after creating it.

## 0.4.3 → 0.5.0 (30 Nov 2026)
- **Tabs by position**: Head = Department · Requests · Reports (+ "Assign task" with project picker, no own tasks/time off). PM = My tasks · My project · Team load · Reports · Time off. Coordinator = My tasks · Time off.
- **Sizes** (code-managed in `DEFAULT_SETTINGS`, forced in `settings_()`): easy 1, medium 3, hard 6, **veryLarge 10**, **grandDay 16** (the event day itself). Each event final day = **12 h**.
- **Suggested tasks** (`phases`): `[name, size, Arabic description]`. Assign-task modal opens on the list (+ per row, scroll) with "Write a task yourself" on top.
- **Person profile** (`renderPerson`, views.js): click any person card → summary, 4-week load, delivered on plan, coaching points, going well, took longer, stuck & open, done. Data = `reportData` with `noLog`.
- **Reports**: pick any number of people (scope `people` + `targets`), optional **Note** printed at the bottom of the PDF. Management PDF shows volume/load only (no "not done" section).
- **Weekly summary** `weeklySummary_()` → PDF (HTML→PDF via `Utilities.getAs`) emailed to heads every **Wednesday 20:00 Cairo**. Trigger auto-created by `ensureSummaryTrigger_()` on super admin load, or via `installDigest()`. "Send now" / "Send me a test copy" in Reports (head/admin). Demo users excluded.
- **Hashtags**: new `chill` = `#في_الرايق` when load < 50%.
- **Demo**: 4 people (Sara ~90%, Omar ~22%, Mona ~120% + event day, Karim ~110% two weeks). Re-run `seedDemo()` any week.
- **Speed**: Done / Not done / Undo change the card instantly; saves queue in the background.
- **Splash**: stays at least 2.6 s so it is always seen.
- Backend deployed as Version 5 (needs Ahmed to approve the new permission once).

## 0.6.0 (30 Nov 2026, evening)
- **My Extra Hours** tab inside Time off (night-sky + gold theme): log day, hours, reason → `ExtraHours` sheet, approval by head (Requests → Extra hours tab, its own popup/email/notification kind `extra`/`extraDecision`). Balance = approved − overtime-leave days × 8 h.
- Overtime leave: day of extra hours + reason are required first (also enforced in backend).
- Dates: type the number of working days → end date filled, Fri/Sat skipped.
- Titles: `title` column in Users (`setTitles()`): Ahmad Abd El-Kader + Mohammad Essam = Program Manager (same roles).
- Weekly summary: grouped by project with ✓/○/!; "Send me a test copy" includes the 4 demo people; email "Dear …" from GIE Pulse.
- All emails rewritten (Dear name, full text, one-page PDF record attached): leave request, decision, HR notice (cc head), extra-hours request/decision, report to management. View-as sends a marked test copy to the super admin instead.
- Email field suggests Gmail contacts (People API enabled; scopes contacts.readonly, contacts.other.readonly, directory.readonly → users press Connect once).
- Speed: head's requests come inside `load`; decisions optimistic; quiet refresh every 90 s / on focus; View-as cache cleared after any change; reads retried 3×; Team load keeps last good copy.
- Splash 5.2 s. PDF note titled "Note". Pulse line has its own lane in the band. Reports preview fills itself.
- Backend deployed as Version 6. Script property CLIENT_ID now = desktop id + Android web id (comma separated).
- **Android**: `mobile/` (Capacitor 6, `bridge.js` gives the same `window.pulse`, `mobile.css`). Sign-in via @codetrix-studio/capacitor-google-auth: Web client "GIE Pulse Android (sign-in)" 359356555489-25l1jcrts47dntsp17h2n0ob0261oa3p + Android client (package xyz.gie.pulse, SHA-1 F1:86:23:6A:91:9F:79:9F:8C:49:71:8F:4D:70:A9:81:B8:6E:89:47). Signing key in repo secrets ANDROID_KEYSTORE_B64 / ANDROID_KEYSTORE_PASSWORD. Workflows: `android.yml` (test build → artifact), Release job attaches GIE-Pulse.apk to the GitHub release.
- Pushing now works with plain `git push` from the Claude session (repo attached with push access). Apps Script code: copy from the GitHub raw page and paste into the editor; Deploy → New version is pressed by Ahmed.

## 0.7.0 (30 Nov 2026, night)
- **Assign a task** has two tabs: **Daily task** (one task) and **Weekly package** (one label = a week of work for one project). Labels in `DEFAULT_SETTINGS.packs` (code-managed): Kick-off 14 h, Preparation 16 h, Teams follow-up 10 h, Logistics 14 h, Event week 16 h, Closing 12 h — each with 7 tasks + Arabic descriptions; untick/edit hours/add tasks before sending; this week or next week. About two labels fill a coordinator's week.
- Packages show in My tasks as one card with a checklist (tick = done), progress, and "Move to this week / Not needed" when left open after their week (`carryPack`). Tasks columns: `priority`, `pack`, `packWeek`.
- **Priority** on every task: Urgent / Important / Normal (عاجل/مهم/عادي); tasks sort by it.
- **Load check popup** when the person reaches 85%+ with the new work: now → after bar, people with room to pick instead, "Assign anyway".
- **Edit a task** (✏️) for its creator or a manager of the project (`updateTask`).
- Backend code pasted (Version 7 pending Ahmed's Deploy click); `setup()` run for the new columns.

## 0.8.0 — Pulse Voice (2 Dec 2026)
- **Voice button** bottom-left on every screen (or Ctrl/⌘ + Shift + Space). Dark panel with an ECG line that follows your voice (lime) and its voice (gold), the conversation as text, and a box to type instead.
- **Gemini Live** (`models/gemini-3.8-live`, free tier, no daily limit) over a WebSocket from the renderer. Backend action `voiceSession` mints a one-time token (`v1alpha/auth_tokens`); the key stays in Script property `GEMINI_KEY`. Optional properties: `GEMINI_LIVE_MODEL` (force a model), `GEMINI_VOICE` (default Charon), `VOICE_DAILY` (sessions per person per day, default 80).
- **Tools** (`src/renderer/voice.js`, filtered by role): my_week, my_time_off, team_load, person_details, who_has_room, pending_requests, open_page; actions assign_tasks (load check + who has room), add_my_task, update_my_task, request_leave, log_extra_hours, decide_request, send_email, send_weekly_summary.
- **Every action needs a yes**: first call shows a confirmation card; it runs only after "تمام" (same tool, confirmed=true, same plan) or the Confirm button. Emails/requests reuse the existing letters and PDFs.
- Pauses after 2 quiet minutes; one tap resumes. Mic: macOS asks once (NSMicrophoneUsageDescription); Android gets RECORD_AUDIO.
- Editor helpers: `voiceSelfTest()` (lists Live models, checks the token); test page `<dev URL>?voicetest=1` (super admin only).
- **0.8.1**: snappier turn-taking (VAD: high sensitivity, 600 ms silence; 64 ms mic frames), token prefetched on hover, team numbers preloaded; personality rules (human tone, best-guess on vague requests, always 2–3 options; off-topic → one short friendly line then back to work). Release workflow Mac runner → `macos-15-intel`.
- Windows: mic follows Windows Settings → Privacy → Microphone ("Let desktop apps access"). Android: RECORD_AUDIO, the app asks on first use.
- **0.8.2**: Mac kept asking for the microphone and heard nothing — the .app was unsigned, so macOS (TCC) could not remember the permission. Now **ad-hoc signed** (`mac.identity "-"`, hardened runtime, `build/entitlements.mac.plist` with `device.audio-input` + `disable-library-validation`). Each new Mac version asks for the mic once (ad-hoc signatures change per build). Main process asks at most once per run. Mic path: one getUserMedia at a time, audio contexts created inside the click (Android/Chromium start them suspended otherwise), native rate → 16 kHz in code, 21 ms frames, warning in the panel if the mic sends pure silence. VAD silence 500 ms. New `briefing` tool for "إيه الأخبار / ملخص اليوم"; the model never says "مش فاهم" — best guess + says what it understood.
- **0.8.3**: electron-builder 25 skipped ad-hoc signing ("no valid identity with this name") → upgraded to electron-builder 26, which supports `identity "-"`. Check the Mac job log for a signing line, not "skipped macOS application code signing".
- **0.8.4**: electron-builder 26 could not create the GitHub release ("Published releases must have a valid tag") → builds now run with `--publish never` and the workflow creates the release + uploads the files with `gh`.
- **0.8.5** (Ahmed's Mac test: works, but long commands felt "garbled" and captions came out in Hindi/Chinese letters): VAD now END_SENSITIVITY_LOW + 750 ms silence so long commands are not cut; captions in a foreign alphabet show "🎙️ سمعتك" instead of gibberish (the model itself heard fine). Personality: Egyptian humour in greetings/thanks/fillers, payday tease on days 1–5, spoken filler before lookups ("ثواني بشوفلك يا باشا"), Arabic→English name mapping (علي حامد = Ali Hamed, سي بيرش = SeaPerch). Instant answers from the numbers already loaded (refresh in background), person tasks from managedTasks / 2-min cache, spinner line while looking. **On-screen visuals** in the panel: team bars, person card with 4-week spark, who-has-room now→after, requests list, "Today" card (meetings from Calendar for everyone incl. the head, due/urgent tasks, over/room). **Files**: 📎 button / drag & drop / paste a Google link → Word, Excel, PowerPoint, CSV, text parsed in the app (small zip reader) or Google Docs/Sheets/Slides via Drive export (`drive:read`, also on Android) → the model gives a spoken take. **Reports**: `send_report` kind weekly_summary (Wednesday team summary, head/admin) vs kind management (Reports page PDF for chosen people/group, 2/4 weeks, via makeReport). Bigger lime "TALK TO PULSE · كلّمني" button with a breathing glow.
- **0.8.6**: Gmail (read only) for Pulse Voice — new scope `gmail.readonly` (desktop SCOPES + Android capacitor.config). Tool `my_inbox` (focus important / unread / mentions = Docs/Sheets/Slides comment & assignment mails / search), mail card with links into Gmail; briefing adds today's important unread mail if already allowed. People who signed in before get a one-time "Let Pulse read your inbox" → Continue → Google consent. Only sender, subject and Gmail's short snippet are read.

## 0.8.7
- Voice charts (team load, who has room, briefing) now include demo people, tagged "demo" (Mona, Karim were missing while Pulse talked about them).
- A user caption with no Arabic letters (e.g. a German "nach Feierabend", "sale" for سلام) shows as 🎙️ سمعتك; the model still heard correctly.

## 0.8.8 — email replies fixed (incident)
- Incident: "reply to Youssef's welcome mail" used send_email, which resolved "Youssef" to teammate youssef.khater and sent a NEW mail to him alone.
- New tool reply_email: reads the thread (gmailThread in google.js / bridge.js, ipc gmail:thread), replies inside the same thread (threadId + In-Reply-To/References), reply-all to the people on the last message by default (mode "sender" for just the sender). Card shows To/Cc with real addresses.
- send_email is for NEW mail only; the prompt forbids it for replies. vEmail first-name match must be unique. my_inbox returns from_email.
- Demo view strips thread fields from the test copy.

## 0.9.0 — Pulse speaks first
- nudge.js (new): bubble above the voice button + system notification when the app is hidden. Morning brief (first open on a work day), meeting in ≤10 min (button opens the Meet link), requests waiting (head), people over 100% (managers), reminders. Tapping opens Pulse Voice with an instruction (vOpen(intent)).
- Voice: set_reminder (add/list/cancel, stored per user in localStorage; on Android also a LocalNotification at that time), read_email (full text of the newest message: gmailThread {full:true} → mailText()), reply cards name the real recipients, Egyptian-Arabic-only rule (misheard short words like "سلام" no longer get foreign replies), VAD silence 650 ms, current time in the prompt.
- Ctrl/⌘+Shift+Space is a global shortcut on desktop (main.js globalShortcut → 'voice:toggle').
- Department page: "Under pressure for a while" — people over 100% two or more weeks in a row (from getDashboard weeks).
- Assign form: when the person would reach 85%+, chips with who has room (click = reassign).
- Offline bar: last saved copy + time; refreshes when the connection is back.
- Android: @capacitor/local-notifications + @capacitor/preferences; home-screen widget (PulseWidget.java, load % + mic that opens Pulse Voice via MainActivity VOICE intent) written by patch-android.js.
- Not done on purpose (Ahmed): automatic monthly report, hiding people at 0%.

## 0.9.2
- Voice emails (reply_email, send_email to others) end with the person's real Gmail signature (users.settings.sendAs, primary address; works with gmail.readonly). "Best regards," is added only when the signature has no closing of its own. The app's own sign-off stays as the fallback.

## 0.9.3 — Google Chat in Pulse Voice
- New scopes: chat.messages.readonly + chat.spaces.readonly (with chat.messages.create). Existing users see Google's Allow once (on the next Check in, or the first time Pulse reads the chat).
- `read_chat`: a group by name (default PMO TEAM), space=all (every group/DM with new activity), focus=mentions. Sender names come from the People API (users/N = people/N). `reply_chat`: posts from the person's own account, inside the thread when answering a message — confirmation card first.
- Check in / Check out already post as the person (user auth). Google Chat always shows the app name ("GIE Pulse") next to the person's name for API messages; that label is the Chat app name in Google Cloud → Google Chat API → Configuration, not something the code controls.

## 0.9.4 (3 Dec 2026)
- **Eisenhower matrix** replaces Urgent/Important/Normal (`do`, `plan`, `quick`, `later`; old values still read: urgent→do, high/normal→plan). `matrix.js`: 2×2 field with hover help + examples, AI pick (`classifyTasks` → `eisenhower_`, Gemini text model, cached; the app waits 12 s, then uses a local guess), bubble popup, review popup for weekly packages, My tasks tabs per box. Due today/tomorrow/overdue is always urgent. Fast path: `gemini-flash-lite-latest` (~6 s); a model that fails is skipped 30 min. Editor check: `eisenhowerSelfTest()`.
- **Weekly summary (Wed 20:00)** rewritten: team table + one section per person (load incl. tasks still planned, hours of available, % tasks done, last week, where the hours went, projects & tasks, written summary). Each person also gets their own email. Bars are coloured block characters because the Apps Script PDF converter drops every background colour.
- **Management report**: Utilization / Within planned hours / Load per person (hours ÷ available, line = full week) / How to read this report. Status words everywhere: Has room / Well loaded / Full / Overloaded.
- **Android**: Google sign-in plugin patched at build (real token refresh + all scopes); expired token → sign in again instead of "offline"; the bar now says no internet vs server vs sign-in, with the error text.
- Pulse Voice: "who made you" → "القائد العظيم المغوار أحمد عماد".
- Backend deployed as Version 10. Pushing backend code: the browser carries the GitHub raw text over in `window.name`, checked by SHA-256 before `monaco…setValue`.

## 0.9.5 (3 Dec 2026)
- Management report email: short letter + key figures + load per person table; PDF always attached (clear file name).
- Pulse Voice: reports always go via send_report (PDF); send_email refuses report content; recipients resolve from team, recent recipients and Gmail contacts (managers outside the team, e.g. Tarek).
- 0.9.6: management PDF in consulting style — header with scope / period / prepared by / prepared for, numbered sections, executive summary, healthy-range band (70–90%), observations + recommended actions, source line.
- 0.9.7: no "Prepared by" in the management PDF; demo tools removed from Reports (no test copy; "Send now" goes to the head of PMO, also by voice). Demo people stay in the data as a guide for the team (excluded from the real Wednesday emails).
- Backend Version 11 (3 Dec, 22:21): weekly summary sender name "Ahmed Emad · GIE Pulse", Ahmed in CC of the head copy; personal emails use the same sender name.

## 0.9.8 (3 Dec 2026, night) — real signature on voice emails, smoother voice
- Signature: the Gmail API's `sendAs.signature` can be empty or an old one when Gmail uses several signatures, so the app fell back to its own "Best regards, name, title". Now `gmailSignature()` (desktop `src/google.js`, Android `mobile/bridge.js`) takes the signature block (`<div dir=… class="gmail_signature">`) from the newest mail Ahmed wrote in Gmail itself (last 120 days, quoted history ignored), then `sendAs` of the From address, then the app sign-off. Mails sent by Pulse carry `X-GIE-Pulse: 1` and are skipped, so a wrong signature can never copy itself. Cache per account, 30 min; warmed when a voice session starts.
- `vNoSignOff` drops a sign-off the model writes itself ("Best regards, Ahmed", "Thanks, Ahmed") before the real signature is added.
- Voice playback: each new run of audio starts 0.18 s ahead (was 0.04 s), so small network jitter no longer breaks the voice; back-to-back chunks get no added delay.
- Checked from Ahmed's machine (3 Dec 22:55): Google ≈45 ms, Gemini API ≈100 ms, backend ≈1.3–2.1 s per call (normal for Apps Script).

## 0.9.9 (4 Dec 2026) — Pulse Voice, final hardening (tested on Ahmed's account)
**Model.** Google released Gemini 4 Live on 2 Dec; the backend's "newest model" pick (`liveModel_`) moved Pulse onto it silently. The app now pins the model itself: `V_MODELS = ['models/gemini-4-live', 'models/gemini-3.8-live']` (4 first; 3.8 only if 4 is refused). Free: the key (project gie-pulse) shows **Billing tier: Free tier** in AI Studio, billing not set up → nothing can be charged.
**Voice lab** (backend, super admin only): `<dev URL>?voicelab=1` — runs the app's real setup against each model and prints setup time, time to first audio, Arabic/Latin/other character counts, and a resume test. Results 4 Dec (Gemini 4, final config, 3 runs): setup 1.0–1.2 s; first audio 0.86–1.06 s incl. a tool call, 0.51–0.69 s plain; 0 Latin / 0 stray characters; says "أحمد عماد" and "جي آي إي"; resume after a dropped connection kept the conversation (setup 0.7 s, answer 0.5 s). 3.8 fallback works with the same config (slower: 1.3 s / 0.77 s).
**Connection.** `vToken` retries the one-time token once (Apps Script sometimes fails with DEADLINE_EXCEEDED — a cause of "stuck on connecting"). `contextWindowCompression: slidingWindow` (no 15-min end) + `sessionResumption`: when the socket drops (Google closes Live connections ~every 10 min) `vResume` reconnects with the handle, same conversation, no greeting.
**Mic.** Speech said while connecting/reconnecting is kept (≤4 s) and sent on ready (`vMicOut`/`vFlushPend`), and the greeting is skipped if they already spoke. `prefixPaddingMs` 40 → 300 (first syllable no longer clipped). **Noise/echo gate** in `vMicOn`: adaptive floor (falls fast, rises slowly only towards steady noise); bar = max(0.01, floor×3.5), while Pulse speaks max(0.06, floor×8); opens after 3 loud chunks, holds 550 ms, sends the last 0.3 s on opening; below the bar it sends silence. Simulated: quiet room 0 chunks sent; normal and soft speech pass; steady hall murmur passes ~1 s then is blocked; speaker echo while Pulse talks blocked; loud interrupt passes; 6 s sentence with dips passes whole.
**Speech.** Pronunciation dictionary `V_WORDS`/`vSay` → every team member is listed with "(say: …)" in the prompt (أحمد عماد، محمد الكتاتني — also "الكوت"، محمد عصام، يوسف خاطر، محمد فهمي، محمد صبحي، علي حامد…). Rules: words only (no symbols, emoji, letters, ids, "%", "h"), GIE = "جي آي إي", PMO = "بي إم أو". Emoji removed from the prompt. Ask one short question when unsure; never act on a half-heard request.
**Prefetch.** While connecting: important mail, today's meetings, Chat groups (`vPrefetchData`, `vMemo` 3 min, errors not kept, mail forgotten after send/reply).
**Demo tip.** Speakers at moderate volume or a headset; a loud speaker right next to the mic is the one thing that can still make it interrupt itself.

## 0.9.10 (4 Dec 2026, evening) — sign-in fix + the ring · backend Version 12
**Sign-in ("No internet" that wasn't).** Google answered the Mac's token refresh with `invalid_grant: Token has been expired or revoked` (15:38). Most likely cause: MARSAD's desktop sign-out (copied from Pulse) called Google `/revoke`, which ends the grant for EVERY app/device on the same OAuth client. Fixes: refresh errors `invalid_grant|invalid_client|unauthorized_client|deleted_client` → session cleared + `signin_needed:` → "🔑 Sign in again" bar (never "No internet"); `signOut()` never revokes (Pulse + MARSAD commit 24b9487); preload strips Electron's "Error invoking remote method…" prefix; CSP lets the internet check reach gstatic/google (it was blocked, so every failure looked like no internet); Pulse Voice says sign in again; Android tags a failed silent re-sign-in as `signin_needed`. Rule for every GIE app: never `/revoke`; `invalid_grant` = sign in again; ideally one OAuth client per app.
**The ring (pending changes 1, 3, 4, 5, 6 — desktop + Android while running).** Backend: `ringAdd_` (per person, last 15, Script Properties + Cache) on task assigned to someone else, every `notify_` (leave/extra request → heads, decision → requester, event tasks), and `dueTomorrowRing` (daily 9:05 trigger, installed by `ensureSummaryTrigger_` on super-admin load). `ping` action answers in `doPost` before any sheet read. `tasksSeen` + `seenMap_` → load returns `seenTasks` / `ringSeq`. App: `src/renderer/ring.js` polls every minute, groups ("عندك ٣ تاسكات جديدة"), our own two-note ring (Web Audio), waits while Pulse Voice talks, bubble via `nPush` (`action` support added to nudge), system notification when hidden. Quiet Fri/Sat and outside 9–17 → held, rings once at the start of the working day. 👁 "seen" mark in My project lists. Mute: tray menu + bell panel (🔔/🔕).
**Desktop tray (1, 2).** X hides to tray; only Quit (tray / Cmd·Ctrl+Q) ends it; starts at login hidden; `backgroundThrottling: false`. Updates while in the tray: Windows downloads silently and shows a system notification "click to restart and update"; Mac shows a notification that opens the new dmg. `quitting` flag so quitAndInstall works.
**No automatic mail (8).** `V_AUTO_Q` (no-reply, notifications, mailer-daemon, "security alert"…) added to important/briefing Gmail queries + `vIsAuto` filter.
**Not done yet (next):** Android ring when the app is fully closed (Firebase Cloud Messaging, free Spark — needs Firebase added to project gie-pulse, `google-services.json`, `firebase.messaging` scope) and Android notification buttons "تمام / عندي سؤال" (7, needs native code + FCM).

## 0.9.12 (7 Dec 2026) — Impact Units, Voice Notes, MARSAD Dashboard & Voice, iPhone PWA + Push
- **Impact Units (IU) & Sensitivity:** `impactUnits(t) = size/hours × sensitivity` (`do` Critical = 1.5×, `plan` High impact = 1.25×, `quick` Operational = 1.0×, `later` Low impact = 0.5×).
  - Size labels (`sizeChips` in `packs.js`, suggested tasks in `views.js`/`packs.js`) show difficulty + `IU` without hours.
  - **Coordinators** (`isCoordinatorOnly()`): see `Your impact (IU)` and difficulty/sensitivity ONLY (no hours, no load % on cards, summary, or coordinator Wednesday email; `voice.js` also speaks in `IU` only for coordinators).
  - **Managers / Head / Admin:** see Hours + Load % + `IU` everywhere.
  - **`!` Explainer (`iuTip()`):** hover/click `!` badge in dashboards, task forms, person profiles, and package cards opens a modal explaining the formula and why it is used.
- **PDF Reports (`reports.js` & `backend/Code.gs`):**
  - Management PDF (`reports.js`): shows `Impact delivered (IU)` KPI, `Impact` column in Load per person, and a **Projects & tasks** section per person (for both single-person and multi-person/team reports) listing ✓ done / ○ open / ! waiting tasks with difficulty, sensitivity badge, `IU`, and hours, plus the IU explanation in `How to read this report`.
  - Weekly Summary (`Code.gs`): team table + `personBlock_` show `IU` and task sensitivity badges alongside hours for Head/PMs; coordinator personal Wednesday emails show `IU` only.
- **Pulse Voice (`voice.js`):**
  - **Voice Note on voice-assigned tasks:** rolling 40s 16kHz speech buffer (`VO.recBuf` / `vWavB64`) uploads a `.wav` to the manager's Google Drive (`driveUpload`, shared View with assignee) on `assign_tasks` confirmation; shows `🎙️ Voice note` button on the task card (`app.js`) and `🎙️` in the ring notification (`Code.gs`).
  - **Team personalities (`WHO IS WHO`):** profiles for Katatny, Mohammad Essam, Esraa Elmaghraby, Youssef Khater, Mohamed Hagag, coordinators, and Ahmed Emad; prompt separates personal bio questions from workload queries (`person_details`/`team_load`).
  - **Task matching:** standard tasks (`phases` + `packs`) injected into `vSystem()`; asks whether to use the matching standard task or exact spoken task, asks difficulty level if new, and always confirms before executing.
- **MARSAD Integration (`Dashboard & numbers` + `Open more numbers` + Voice):**
  - `backend/Code.gs`: `marsadSummary` & `marsadDetails` actions forward the user's `idToken` to `MARSAD_API_URL` (Script Property), dynamically reading all open projects in MARSAD (registrations, before/after filtration funnel, girls %, tracks/fields, levels, kits & pending kit teams).
  - `views.js` + `app.js` + `styles.css`: `Dashboard & numbers` tab shows clean, compact summary cards per open project; `Open more numbers ↗` (`main.js` `app:openMarsad`) launches installed MARSAD on Windows/Mac or shows a friendly download modal (`MARSAD-downloads/releases`).
  - `voice.js`: `marsad_numbers` tool answers detailed voice questions about MARSAD projects, filtration, girls %, fields (e.g. agriculture), and pending kits.
- **Web App / iPhone PWA ($0) & Background Push:**
  - `web/build-web.js` + `web/sw.js` + `.github/workflows/pages.yml`: builds `web-dist/` with `manifest.webmanifest`, Apple PWA meta tags, and GIS web sign-in fallback in `mobile/bridge.js`, deploying to GitHub Pages.
  - `mobile/package.json` + `mobile/patch-android.js` + `mobile/bridge.js` + `backend/Code.gs`: `@capacitor/push-notifications` + `PushTokens` tab + `savePushToken` + `sendPush_` (FCM v1 via `FCM_SERVICE_ACCOUNT` + Web Push via `PUSH_WEBHOOK_URL`).
- **Completed after 0.9.12 push (7 Dec 2026):**
  1. `backend/Code.gs` deployed as **Version 13** on `GIE Pulse Backend`; `MARSAD_API_URL` Script Property set to MARSAD Backend `/exec` URL.
  2. `MARSAD Backend` `CLIENT_ID` Script Property updated to include both Desktop + Web/Android Client IDs (`...euk7u96vrnko9qp8k3gh2bje1dpp2j3d` + `...25l1jcrts47dntsp17h2n0ob0261oa3p`).
  3. GitHub Pages enabled (`Source: GitHub Actions`) and live at `https://ahmedemad-ui.github.io/GIE-Pulse/`; `https://ahmedemad-ui.github.io` added to Authorized JavaScript origins on `GIE Pulse Android (sign-in)` in Google Cloud Console.
  4. Firebase added to `gie-pulse` (free **Spark** plan), Android app `xyz.gie.pulse` registered with SHA-1 `F1:86:23:6A:91:9F:79:9F:8C:49:71:8F:4D:70:A9:81:B8:6E:89:47`, Cloud Messaging API (V1) enabled, and `google-services.json` + `gie-pulse-firebase-adminsdk-*.json` downloaded to Ahmed's Downloads folder.
- **Remaining manual secret pastes (Ahmed pastes secrets himself):**
  1. GitHub Secrets (`GIE-Pulse`): add `ANDROID_GOOGLE_SERVICES_JSON_B64` (base64 of `google-services.json`), then re-run `Release` workflow (or bump version) to bundle `google-services.json` into `GIE-Pulse.apk`.
  2. `GIE Pulse Backend` Script Properties: add `FCM_SERVICE_ACCOUNT` (contents of `gie-pulse-firebase-adminsdk-*.json`) for Android background push when app is killed.
  3. (Optional for iPhone PWA push when killed): generate VAPID keys + host a tiny Web Push relay, then set `VAPID_PUBLIC_KEY` (GitHub Secret) + `PUSH_WEBHOOK_URL` (Apps Script Property).

## 0.9.13 (7 Dec 2026) — Meeting Mode, Voice Prints, Bilingual Meetings Tab & Firebase Push Ready
- **Meeting Mode (`src/renderer/meeting.js` + `backend/Code.gs` `analyzeMeeting`):**
  - Available to **everyone** (Managers, Head, Admin, and Coordinators) via the `🎙️ Meeting` button in the topbar.
  - Works directly for **offline room meetings** (mic) and **online Google Meet calls** (optional system/tab audio mix via `getDisplayMedia` + `AudioContext`, no Meet settings/bot needed).
  - **Google Calendar auto-detection (`mtCalDetect`):** automatically pre-fills meeting topic and selects matching team members from today's Calendar invite.
  - **Open 9s Voice Print (`saveVoiceSample` → `VoiceSamples` tab):** any team member can record 9 seconds once (free speech or suggested sample sentence); `analyzeMeeting` passes labeled reference voice clips to Gemini 2.5 Flash to distinguish speakers.
  - **External Guests (`Marketing / Art / IT`):** quick chips (`Sondos · Marketing`, `Youssef · Marketing`, `Sabbagh · Art`, `Abdelrahman · IT`, `Kholoud · IT`) + custom guest input; logs commitments in `guest_commitments` without requiring voice prints or Pulse accounts.
  - **Strict separation & literal tasks:** Gemini separates past `status_updates` (never turned into tasks) from genuine new `action_items` (written literally with exact numbers, dates, and deliverables), and drafts go ONLY to the recorder first with **Ignore meeting** or **Approve, Save & Send**. Coordinators recording a meeting only see/approve their own tasks.
- **Bilingual `Meetings` Tab & Coordinator Task Approval (`app.js`, `meeting.js`, `Code.gs`):**
  - `Meetings` tab (`MeetingsLog` sheet) stores approved minutes in bilingual EN + AR cards/tables (`Summary & Decisions`, `PMO Tasks`, `External Guests`, `Status Updates`) with **Save PDF**.
  - Meeting-assigned tasks arrive to coordinators as `status: 'proposed'` with **`✓ Accept · موافق`** (single or **Accept all**) and **`✕ Decline · رفض`** (notifies creator with reason).
- **Firebase Android Push (`patch-android.js`):** accepts either raw JSON or base64 in `ANDROID_GOOGLE_SERVICES_JSON_B64` secret. `FCM_SERVICE_ACCOUNT` + `ANDROID_GOOGLE_SERVICES_JSON_B64` saved; new Android signing keystore generated via `gen-keystore.yml` (SHA-1 `02:86:8D:35:DA:6C:18:A9:34:93:AD:0A:46:E6:D1:87:FD:2B:C5:54`) and added to Google Cloud + Firebase.

## 0.9.14 (7 Dec 2026) — Topbar, Theme, MARSAD Speed, Meeting Mode & Reports Polish
- **Desktop/Laptop Topbar & Theme (`styles.css` + `mobile.css`):** wrapped `.nav` cleanly to row 2 below `1420px` (keeping `.me`, avatar, and `Sign out` pinned inside the right edge on 1280px–1366px laptop screens); kept `#btnSignOut` visible on mobile/PWA; refreshed Midnight & Ivory/Lime theme (`#0B1311 → #12201C` header gradient, `#C9F26A` active tab/button, prominent `.mt-btn`).
- **Web App / iPhone PWA Auth (`backend/Code.gs` `verify_`):** supports Google `ya29.` OAuth access tokens (`tokeninfo?access_token=`) alongside JWT ID tokens so Web/Safari PWA sign-in works seamlessly.
- **Meeting Mode, Gemini Fix & Voice Connection (`backend/Code.gs` `analyzeMeeting`, `meeting.js`, `voice.js`):**
  - Deployed **Version 16** of `GIE Pulse Backend`: replaced hardcoded `gemini-2.5-flash` (404) with dynamic `textModels_(key)` (picks `models/gemini-3.8-flash` + fallback to `3.7-flash` / `3.6-flash` / `gemini-flash-latest`), and sharpened Egyptian multi-speaker group audio + story/chat vs real-task filtering.
  - Added explicit **🏢 Offline / 💻 Online** mode cards and optional voice print label in `meeting.js`.
  - Connected **Pulse Voice** (`voice.js`) to `MeetingsLog` via `meeting_notes` tool so voice users can ask about past meeting summaries, decisions, action items, and guest commitments.
- **MARSAD Speed & Diagnostics (`views.js`, `app.js`, `google.js`, `bridge.js`, `Code.gs`):** added `localStorage` + background prefetch for `marsadSummary` & `loadDash`, 5-min server cache, `viewAs: 'team'` (open projects only), `SAFE_READS` retry, real error display, and `marsadSelfTest()`.
- **Management PDF & Calendar (`reports.js`, `app.js`):**
  - Management PDF (`reports.js`): keeps 1-person reports with `<= 4` tasks on 1 page; for `> 4` tasks or multi-person reports, places `Why some tasks took longer`, `How to read this report` (printed once), and `Observations & recommended actions` on Page 1 and starts `Projects & tasks` cleanly on Page 2.
  - Calendar (`app.js`): past meetings show `✓ Done`, active show `● Live`.

## 0.9.15 – 0.9.21 (7–8 Dec 2026) — Two-Tier Header, Dual Pulse Dock, MARSAD Auth Fix, Voice Print Diarization & GIE HRM Clock-In
- **Two-Tier Header + Dual Pulse Dock + Liquid Glass (`index.html`, `styles.css`, `mobile.css`, `voice.js`, `meeting.js`):**
  - Split `.topbar` (brand left; `View As`, bell, user name/role + `Developed by Ahmed Emad`, avatar, `Sign out` right) from `.navrow` (single-line scrollable pill nav; never wraps onto 2 lines).
  - Moved `#mtBtn` out of `.topbar` into a shared floating `#pulseDock` (`TALK TO PULSE | MEETING`) at bottom-left with Liquid Glass (`backdrop-filter: blur + saturate`), hover lift, and live pulsing recording dot.
  - Clicking `#meAvatar` / `.me .who` opens **My Profile** (`openProfileModal`) with direct access to the user's own Voice Print test.
- **Mobile / iPhone PWA Fixes (`mobile.css`, `bridge.js`, `app.js`):**
  - Fixed white safe-area bars at top/bottom of `.signin` & `.band` (`html.mobile` dark `#0D0E0C` background until `#app` is visible, `env(safe-area-inset-top)` moved onto `.band` and `.signin`).
  - Preloaded Google Identity Services (`loadGis()`) at startup on Web/PWA so clicking `Continue with Google` preserves user gesture on first tap, added `error_callback` + `try/catch` so `#btnSignIn` never hangs disabled, and forced `prompt: 'select_account consent'` for interactive sign-in (`webSignIn(true)`) so users can switch from `@gmail.com` to their GIE work account (using `hint: T.email` on silent refreshes).
- **MARSAD Integration (`MARSAD/apps-script/Code.gs`, `views.js`):**
  - Updated `MARSAD Backend` (`apps-script/Code.gs` -> deployed **Version 6**): `verify_()` now supports both `id_token` and `ya29.` `access_token` (for iPhone/Web PWA), checks both `t.aud` and `t.azp`, and includes MARSAD's own client ID alongside Pulse's Desktop + Web/Android `CLIENT_ID`s (fixing `Wrong app.` and `Session expired`).
  - Replaced the empty `—` 4-box strip in `My project` (`views.js` `renderProject`) with live MARSAD metrics (`Teams`, `People`, `Girls %`, `Pending`) + `Open MARSAD ↗` when the project exists in MARSAD (hidden otherwise). Kept `Dashboard & numbers` tab for Head & Coordinators.
- **Voice Print & 2-Hour Meeting Mode (`meeting.js`, `main.js`, `styles.css`, `backend/Code.gs`):**
  - Deployed **Version 20** of `GIE Pulse Backend`: removed any daily attendance table (`Attendance` was briefly added in 0.9.19 and explicitly removed per Ahmed).
  - Fixed `voice_sample_invalid_size` and Sheets 50,000-char cell cap: `openVoicePrintModal()` uses dedicated screen with live timer, mic level meter, **preview playback (`<audio controls>`)**, and **✓ OK · Save**, recording at `24 kbps` Opus (`channelCount: 1, sampleRate: 16000`), and `saveVoiceSample` chunks >45k base64 chars across `VoiceSamples` columns (`c1..c6`, up to `350,000` chars).
  - Stripped `;codecs=...` from `mimeType` (`cleanAudioMime`), added resilient JSON fence stripping in `analyzeMeeting`, and added `session.defaultSession.setDisplayMediaRequestHandler` (`audio: 'loopback'`) in `src/main.js` so **Online Meeting** actually captures Meet/Zoom system audio on Mac & Windows.
  - Added 18-minute `MT.segments` rotation at `24 kbps` Opus (~3.2 MB/segment) so 1.5–2+ hour PMO meetings analyze and merge cleanly without hitting Gemini's 20 MB limit.
  - Replaced the cluttered team-name wall inside `Meeting Mode` with a compact `My Voice Print` card + collapsible `Optional: Attendees & External Guests` (`👥`) summary; `analyzeMeeting` performs acoustic diarization first (`speakers_heard` + `absent_invited`, `temperature: 0.1`), attaches only `[IN MEETING]` voice clips when Calendar/user tagged attendees, and warns Gemini never to misattribute speech to absent Calendar invitees.
  - Fixed `.modal` / `.dialog` centering and overflow clipping in `styles.css`.
- **GIE HRM (`employee.gie.xyz`) Clock In/Out Sync (`src/main.js`, `src/preload.js`, `src/renderer/packs.js`):**
  - Desktop (Mac/Windows): `hrm:clock` uses a persistent hidden `BrowserWindow` (`partition: 'persist:hrm'`) + optional OS-encrypted local credentials (`safeStorage` → `userData/hrm.bin`) so clicking **Send check in / check out** posts to Google Chat AND automatically clicks `Clock In / Clock Out` on `https://employee.gie.xyz/app/dashboard` (auto-logging in whenever `Remember Me` expires).
  - Web / iPhone PWA / Android: `Check in / Check out` offers `☑ Open employee.gie.xyz to Clock In/Out` + a 12-second toast action button `🕒 Clock In/Out ↗`.
- **State at handoff (`v0.9.21`, commit `0337695`):**
  - All `v0.9.21` releases (`GIE-Pulse-mac.dmg`, `GIE-Pulse-Setup.exe`, `GIE-Pulse.apk`, Web/iPhone PWA) built and published.
  - `GIE Pulse Backend` is on **Version 20**; `MARSAD Backend` is on **Version 6**.
  - **Next chat focus:** Ahmed is opening a new chat specifically to troubleshoot **remaining issues on Web App & Android**.

---

## 0.9.22 – 0.9.27 (8 Dec 2026) — Launch Reset, Google Meet Links, Flexible Done Hours, Auto-Overtime (>8h/day), Team & MARSAD Scoping
- **Production Launch Reset (`resetForLaunch` in `backend/Code.gs`):**
  - Cleared all test `Tasks`, `TimeRequests`, `Leaves`, `ExtraHours`, `BusinessDev`, and `EventDays` while preserving `Users`, `Settings`, `Projects`, `MeetingsLog`, and `VoiceSamples`. **No longer in demo mode — app is live in production.**
- **Google Calendar Meet Links (`src/google.js`):**
  - Fixed room booking location picker and ensured every created Calendar meeting requests `conferenceDataVersion: 1` (`hangoutsMeet`) so a Google Meet link is always generated.
- **Hours + IU Displayed Everywhere (`app.js`, `packs.js`):**
  - Coordinators and managers both see hours alongside `IU` on task cards, weekly packs, and modals (stopped hiding hours for coordinators).
- **Required `Task date` & `Due date` (`app.js`, `views.js`, `backend/Code.gs`):**
  - Added `taskDate` column to `TABS.Tasks` (`backend/Code.gs`), allowing users to log missed tasks from today, yesterday, or earlier days, with required `Due date` (`آخر ميعاد للتسليم`).
  - `+ Add my task` supports `alreadyDone` + `actualHours` directly.
- **Automatic Daily >8h Overtime (`syncDailyOvertime_` in `backend/Code.gs`):**
  - Any user whose completed (`Done`) task hours on a given `workDate` (`taskDate` / `doneAt` in `Africa/Cairo`) exceed `8 h/day` automatically gets the excess logged/updated in `ExtraHours` day-by-day.
- **Team & Project Ownership Updates (`setupTeamFixes()` in `backend/Code.gs`, deployed as Version 23):**
  - Added coordinator **Zaid Elkaraly** (`ziad.elkaraly@gie.xyz`, display name `Zaid Elkaraly`).
  - Moved **Mohammad Essam** (`mohammad.essam@gie.xyz`) from `Deep Tech` to `IoT`.
  - **PM project restriction (`views.js`):** PMs can only select their own `managedProjectIds` when assigning tasks.
  - **Per-PM MARSAD filtering (`views.js` `marsadAllowed()`, `voice.js` `marsad_numbers`):**
    - **Youssef Khater:** Fanni Mobtaker + UAE Hackathon only.
    - **Mohammad Essam:** SeaPerch + IoT (Egypt & UAE) only.
    - **Esraa Elmaghraby:** SeaPerch North Africa + Ground Robotics (Minesweepers/Metal Monsters) only.
- **Pulse Voice (`voice.js`):**
  - `add_my_task` asks whether the task is for today or yesterday (or which date) and whether it is already `Done` (and how many hours) or still open.
  - `update_my_task` supports `done` (with `actual_hours`), `canceled`, and `reopen`.
- **UI & Terminology:**
  - Removed `"Eisenhower"` / `"أيزنهاور"` wording and removed `"لا عاجل ولا مهم"` (`later`) from priority pickers.
  - Removed `Event final tasks` chip (`event`), kept `Grand day 🔥` (`grandDay`).
  - Renamed `Not done` / `Waiting` -> `Canceled` in UI.
  - Upgraded `Team task tracker` in `My project` with progress bar, status filters (`All`/`Open`/`Done`/`Canceled`), assignee filter, priority, due date, IU, and hours.
- **Note on `v0.9.27` Web App:**
  - `v0.9.27` Mac (`.dmg`), Windows (`.exe`), and Android (`.apk`) built and published on `GIE-Pulse-downloads/releases/tag/v0.9.27`, **but** GitHub Pages deploy step (`actions/deploy-pages@v4` in run `48108710333`) failed transiently, so `https://ahmedemad-ui.github.io/GIE-Pulse/` remained on `0.9.26` until next push (`0.9.28`).

---

## 0.9.28 (8 Dec 2026 — Deployed & Live)
All code edits below are **completed, verified** (`npm run check && node --check mobile/bridge.js && node web/build-web.js`), **deployed to Apps Script (`Version 24`)**, and **live on GitHub Pages Web App (`0.9.28`) & `v0.9.28` Release**:

1. **No-Pressure Coordinator `Done` + `Cancel forever` (`src/renderer/app.js`, `backend/Code.gs`):**
   - Removed **`Took longer`** and **`Send to PM`** button/flow from `taskCard()` so coordinators never feel watched or need PM approval to finish a task. Clicking **`Done`** opens quick hour chips + custom number input and closes the task immediately.
   - Added **`Cancel forever · إلغاء نهائي (إخفاء من القائمة)`** checkbox in the `Canceled` panel (`app.js` `taskCard` / `taskAction`), sending `status: 'canceled_forever'` to `backend/Code.gs` (`setTaskStatus`). Permanently canceled tasks stay in Google Sheets `Tasks` for history and are filtered out of active `myTasks` & `managedTasks`.
   - *(Note: `Done` tasks remain in Google Sheets forever and show in `Reports` for 2–4 weeks, rolling off `My tasks` / `My project` when a new week starts; `Open` and regular `Canceled` tasks never disappear across weeks until closed or canceled forever.)*

2. **Priority Order, No `All الكل`, Unified Pack+Task Sorting & Default `مهم · غير عاجل` (`src/renderer/matrix.js`, `src/renderer/packs.js`, `src/renderer/app.js`, `src/renderer/views.js`):**
   - Priority order updated everywhere (`MX_ORDER` & `PRIO.rank`):
     1. **`عاجل ومهم`** (`do`, rank `0`)
     2. **`عاجل · غير مهم`** (`quick`, rank `1`)
     3. **`مهم · غير عاجل`** (`plan`, rank `2`)
   - Removed **`All الكل`** tab from `mxTabs()`. Clicking an active priority tab again toggles back to showing all tasks.
   - Merged **weekly packs and individual tasks** into one sorted list (`renderWork()` in `app.js`), sorted by highest priority first (`do` -> `quick` -> `plan`) and breaking ties by **nearest `due` date ascending** (fixing `Preparation` pack appearing above `عاجل ومهم` tasks).
   - Default priority for all new tasks (`openAddTask` in `views.js`, `openMyTask` in `app.js`, `matrixField` in `matrix.js`) is now **`مهم · غير عاجل`** (`plan`).
   - Decluttered `New task` form (`views.js`): placed `Custom hours` in a collapsible fold and shortened `.mxhelp` to a single clean line.

3. **Project Header, Coordinator-Only Load for Managers, Liquid Glass Nav & Time Off Fix (`src/renderer/views.js`, `src/renderer/styles.css`):**
   - Removed duplicate `Your projects · مشاريعك` card in `renderProject()` (the top header `.projnav` already switches projects cleanly without Arabic clutter).
   - Filtered `Your team this week` (`renderProject`) and `Team load` (`renderDepartment`) so **managers only see coordinators' load** (not themselves or other managers); `head` and `superadmin` still see everyone.
   - Removed the blurry yellow sun dot (`body.mode-leave .band:after`) that overlapped the `Time off` tab.
   - Upgraded `.nav` bar to a full **Liquid Glass** pill (`backdrop-filter: blur(26px) saturate(200%)`, translucent gradient border, inner highlight).

4. **Hide Past One-Time Meetings (`src/renderer/app.js`):**
   - `meetingList()` now filters out non-recurring (`!e.recurring`) meetings that are done/past and whose date is before today (`ymd(new Date(e.end)) < todayYmd()`).

5. **Reports Clarity & PDF Pagination Fix (`src/renderer/reports.js`):**
   - Renamed **`Send now to Mohamed`** button to **`Send now to El Katatny`** (still sends to `mkatatny@gie.xyz` with `cc: SUPER_ADMIN` as Ahmed confirmed; note that this box is `has('head')`-gated so it only appears for Head/Admin, not when using `View As` on a PM/Coordinator).
   - Fixed PDF CSS (`display: block` on `.page`/`.in` instead of `flex` which broke Chromium pagination, `break-inside: avoid` on `.two`/`.tiles`/`.notes`/`.howto`/`tr`, full-width 2-column `How to read this report` to eliminate left-side blank gaps, and renamed `waiting` -> `canceled`).

### Deployed State & Live Links (`0.9.28`):
- **Apps Script (`GIE Pulse Backend`):** Deployed **Version 24** (includes `canceled_forever`, `taskDate`, `syncDailyOvertime_`, `setupTeamFixes` already executed).
- **Web App / iPhone PWA (`0.9.28`):** `https://ahmedemad-ui.github.io/GIE-Pulse/` (verified live `config.js` `"version":"0.9.28"`).
- **Android APK (`v0.9.28`):** `https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/download/v0.9.28/GIE-Pulse.apk`
- **Windows EXE (`v0.9.28`):** `https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/download/v0.9.28/GIE-Pulse-Setup.exe`
- **Mac DMG (`v0.9.28`):** `https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/download/v0.9.28/GIE-Pulse-mac.dmg`
- **Release page:** `https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/tag/v0.9.28`

---

## 0.9.29 (8 Dec 2026 — Deployed & Verified Live Across All Platforms)
- **Weekly Package Priority Picker (`packs.js`, `matrix.js`):** added a 3-option priority selector (`عاجل ومهم` · `عاجل · غير مهم` · `مهم · غير عاجل`) directly inside `weeklyBody()` so managers can choose the urgency of the weekly pack before assigning, and `mxReview()` preserves that choice.
- **Single-Card Full-Width Alignment (`app.js`):** when a task group has only 1 standalone card in a row (`buf.length === 1`), `renderWork()` renders it full-width (`.stack`) instead of 50% width inside `.grid.g2`, aligning cleanly with full-width pack cards below it.
- **Clean Slate (`resetForLaunch`):** executed `resetForLaunch()` on `GIE Pulse Backend` (`Version 24`, `11:24 PM`) so all test/existing tasks are cleared across the system while preserving `Users`, `Projects`, `Settings`, `MeetingsLog`, and `VoiceSamples`.
- **iOS Safari Date Input CSS Fix (`src/renderer/styles.css`, commit `2c14bed`):** added `max-width:100%;min-width:0;box-sizing:border-box` on `.field` and `-webkit-appearance:none;appearance:none;display:flex;align-items:center;text-align:left;line-height:38px` on `input[type="date"].field` so date inputs stay inside modal bounds and left-aligned on iPhone Safari/PWA across all future builds.
- **Verified Live Links (`v0.9.29` — all 4 platforms live):**
  - Web App / iPhone PWA (`config.js` `"version":"0.9.29"`): `https://ahmedemad-ui.github.io/GIE-Pulse/`
  - Android APK: `https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/download/v0.9.29/GIE-Pulse.apk`
  - Windows EXE: `https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/download/v0.9.29/GIE-Pulse-Setup.exe`
  - Mac DMG: `https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/download/v0.9.29/GIE-Pulse-mac.dmg`
  - Release page: `https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/tag/v0.9.29`

---

## 0.9.30 (9 Dec 2026 — Deployed & Verified Live Across All Platforms)
- **Flexible Multi-Task `add_my_task` (`src/renderer/voice.js`):**
  - Supports **1 or multiple tasks** (`tasks` array, e.g. 5–6 tasks) in a single voice command, where each task can have its own `project`, `priority` (`do`/`quick`/`plan`), `due` date, `date`, `already_done`, `actual_hours`, or `hours`.
  - **Smart, non-repetitive questioning:** `vSystem()` and `add_my_task.plan` only ask for what is actually missing (project if missing, today/yesterday/date if missing, done vs still open if missing) and never re-ask for details already spoken.
  - **Reliable confirmation (`vRun`):** `confirmed: true` executes the pending card reliably without failing on minor parameter differences, and all tasks are created in one `createTasks` batch.
- **Voice `check_in_out` (`src/renderer/voice.js`):**
  - Added dedicated `check_in_out` tool that posts the daily Check in / Check out message to **PMO TEAM** on Google Chat AND handles GIE HRM (`window.pulse.hrm.clock` automatically on Mac/Windows, and opens `https://employee.gie.xyz/app/dashboard` on Android/Web where mobile browsers block cross-origin background session control).
- **Verified Live Links (`v0.9.30` — all 4 platforms live, Apps Script `Version 26`):**
  - **Multi-domain GIE Identity Unification (`backend/Code.gs` `getUser_()` + `cleanupDuplicateDomainUsers()`, `Version 26`):** users signing in from any allowed GIE domain (`@gie.xyz`, `@gie.ae`, `@dsqr.xyz`) automatically resolve to their canonical GIE profile by local-part OR normalized full name (preserving PM/Admin roles, projects, Google photo, and all logged tasks/leaves/extra hours/voice samples). Executed `cleanupDuplicateDomainUsers()` which merged `youssef.khater@dsqr.xyz -> youssef.khater@gie.xyz` and `mohamed.fahmy@dsqr.xyz -> mohamed.fahmy@gie.xyz` with zero app update needed.
  - Web App / iPhone PWA (`config.js` `"version":"0.9.30"`): `https://ahmedemad-ui.github.io/GIE-Pulse/`
  - Android APK: `https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/download/v0.9.30/GIE-Pulse.apk`
  - Windows EXE: `https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/download/v0.9.30/GIE-Pulse-Setup.exe`
  - Mac DMG: `https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/download/v0.9.30/GIE-Pulse-mac.dmg`
  - Release page: `https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases/tag/v0.9.30`


## 0.9.31 (10 Dec 2026)
- **Check in / Check out (`src/renderer/packs.js`):** `ciGroups()` = open + canceled (`notdone`) + done **today** (work date = `taskDate`, else `doneAt`). `ciRecentProjects(7)`: projects touched in the last 7 days show by name even with no tasks, so a check in is never empty. Check out = the morning check in text + `ciMerge(text, tidy)` adds tasks added/finished since, under their project; tidy drops project names still empty and the lone `* `. `ciState()` returns the merged `in` (voice `check_in_out` gets the same); `ciButton` uses `ciRaw()`.
- **Check in spotlight:** `ciSpotlight()` runs after every render; first open of the day with no check in (Sun–Thu, once per session/day via sessionStorage) dims the page, rings `#btnCheck`, bubble "ابدأ يومك.. اعمل Check in من هنا"; closes after 9 s.
- **Project themes (`src/renderer/themes.js` + styles.css `body.pj-<key>`):** My project takes the look of the competition: sea, fanni, mine, metal, iot, safeai, deep, hack, fin (key from project/parent name, `pjKeyOf`). Colours/motifs from each site (seaperchnorthafrica.org, fannimobtaker.com, landminefree.org, metal-monsters.com, egypt.arabiotai.org, safeaicup.com, egypt.deeptechmea.org, fintechallenge.org). Animated SVG scene in the band, official logo (`src/renderer/logos/`), tag line, competition font (`src/renderer/fonts/`, SIL OFL: Saira, Changa, Jost, Montserrat, Sora, Chakra Petch). Fanni + Safe AI use a light band (`pj-light`). Cleared when leaving My project. `pjDot(projectId)` = brand colour dot next to project names (task cards, pack cards, project switcher).
- `web/build-web.js` and `mobile/build-www.js` now copy renderer sub-folders (`fs.cpSync` recursive) — needed for fonts/ and logos/.
- Project renamed **Fanni Mobtaker** (sheet Projects!B8 + seed in Code.gs + voice prompt). Backend not redeployed (no runtime change).

## After 0.9.31 — web app design fixes (10 Dec 2026, live on the web, desktop/Android with the next version bump)
- New **`DESIGN.md`** (design system, page anatomy, floating-layer rules, project themes, ship checklist, portable recipe) and **`CLAUDE.md` / `AGENTS.md` / `GEMINI.md`** (rules for every AI tool). Read them before any change.
- `.content` padding-bottom 180px so the voice bar / Pulse bubble never cover the last card; cheers moved top-right and wait while a Pulse bubble, modal, guard or check-in spotlight is open.
- Header: "Developed by" hidden in the corner, shown as `v0.9.x · by Ahmed Emad` next to the version. Nav scrolls sideways on narrow widths. Band heartbeat opacity .28. Sign-in access card is solid.
- Project themes on the web: scene capped at 400px high (tall band no longer blows it up); project switcher on a frosted panel (dark) / white panel (light themes); light themes recolour View-as select, bell, version, back; brand dots get a white ring.
- Check in: if a person has no tasks in the last 7 days and nothing open, the projects they manage are listed by name (Ahmed's empty check in).

## Voice fix — tasks said "تمام" but were never saved (10 Dec 2026, web live; desktop/Android with next version)
- Cause: `assign_tasks` only ran when the confirmed call's `key` matched the card exactly (titles/hours/due/priority). If Gemini re-sent slightly different args with `confirmed=true`, a new card replaced the old one and nothing was saved, but the model still said "تمام". Youssef Khater had 0 rows in Tasks.
- Fix (`vRun` in voice.js): `assign_tasks` joins `add_my_task` / `check_in_out` / `update_my_task` — a yes runs the card that is on screen. Any other confirmed call that doesn't match returns `status: not_done_yet` ("NOTHING WAS SAVED"). Prompt rule: never say done unless the tool returned `done`. Voice settings untouched.
- **Echo guard** (same day): on laptop speakers Pulse's own sentence came back as a "user" line ("توكلنا على الله، تم اعتماد التاسكات فوراً" in Ahmed's screenshot) and the model looped. `vIsEcho()` compares each user transcription with Pulse's last 4 lines (Arabic-normalised, substring or ≥80% word overlap); an echo line is hidden and a silent context note (`turnComplete:false`) tells the model to ignore it. Prompt rule added. No change to VAD / gate / audio settings.

## Pulse Voice — interaction redo (10 Dec 2026, on the web first for Ahmed's test; desktop/Android in 0.9.32)
- **Half-duplex** (`vMicOn` onaudioprocess): while Pulse audio plays, plus 450 ms after (`VO.quietUntil`), the mic sends silence → its own voice never reaches Gemini (no echo, no talking to itself). Tap the mic while it talks = interrupt (`vStopOut`). Hands-free full duplex: `localStorage.gp_v_full = '1'`. VAD / gate thresholds / model / audio settings unchanged.
- **Asks instead of guessing**: `assign_tasks` and `add_my_task` return `ask` with `missing: {due_date, hours_or_size, priority}`; no more silent default priority/hours.
- **Task card = form** (`vEditHtml` / `vEditBind`): title, work date (own tasks), due (red when empty), hours, priority chips. Redraw pauses while a field is focused.
- **Edit by voice**: new tool `update_card` (task #/title + title/due/date/hours/priority) patches the open card.
- **Spoken yes runs it**: for `VBUTTON_ONLY` tools (assign/add/update task, leave, extra hours, decide) a `confirmed=true` runs the on-screen card (with edits) before the arguments are re-planned; blocked only if a due date is empty. Pulse asks «أنفّذها خلاص؟»; any agreement word executes. Confirm button still works.
- **New mic mark** `vPulseMic`: the Pulse capsule with a heartbeat (animated while live; gold and faster while speaking).
- **Interrupt hint** (same day): chip under the voice header (`#vBarge`) says how to interrupt — "دوس على المايك" (default) or "بتقاطعه بالكلام · مع سماعة" (`gp_v_full=1`); tap to switch. The first 4 sessions show a gold bubble at the mic the first time Pulse speaks (`vBargeHint`, counter `gp_v_hint`). Same on every platform (shared renderer).

## Pulse Voice — smarter (10 Dec 2026, web first; desktop/Android in 0.9.32)
- **Pronunciation**: Zaid Elkaraly = "زياد القرعلي" (ق, never الكرعلي) in `V_WORDS` (zaid, elkaraly) + prompt; two Ziads → Pulse asks which. Project names and everyday Egyptian words (دلوقتي، عايز، تلات…) spelled out in HOW TO SAY THINGS; due dates spoken as day + date.
- **assign_tasks rewritten**: many tasks for many people in one call (`person` per task), project optional (`vGuessProject`: my only project, or the one this person works on with me), missing due/hours/priority → `ask` with `usual` values from similar past tasks (`vHistory`), multi-person load + warnings, after save returns each person's real load (`load_after_save`).
- **add_my_task**: project inferred from my recent tasks; `usual` suggestions; returns my load after save.
- **undo_last**: takes back the tasks Pulse just created (`VO.undo` via `vRemember`, status `canceled_forever`), card + spoken yes.
- **overdue_tasks**: late open tasks on my projects (days late) + people with open work and nothing finished for N days; list viz.
- Prompt section "BE SMART WITH TASKS": session memory ("زيها بس لعلي"), one question with usual values, say the result after save, offer a reminder the day before the due (set_reminder).
- **delete_task** (same day): "امسح تاسك كذا بتاعة فلان" removes any task the user owns/created or that sits on a project they manage (`setTaskStatus` → `canceled_forever`, kept in the sheet). Finds by title (+ person/project), asks when several match, warns when the task is Done (its hours leave the load). Card + spoken yes.

## 0.9.32 released (10 Dec 2026)
Everything above since 0.9.31 (web design fixes, DESIGN.md + AI-tool rules, check-in fallback to managed projects, voice: half-duplex, interrupt chip/hint, editable task card + update_card, spoken yes runs the card, asks for missing details with usual values, multi-person assign, undo_last, delete_task, overdue_tasks, Zaid القرعلي pronunciation, Pulse capsule mic). Theme/project renames + UAE AI & IoT + NASA Space Apps are still pending (see project doc pending-changes).

## After 0.9.32 — voice save honesty + speed (10 Dec 2026, web first)
- Ahmed's test: Pulse claimed "متسجلين" before any card, then after "نفّذ" said "اتسجلوا خلاص" while the card still showed Working (the save did land at 10:04:30Z). Fixes: prompt rule "YOU CANNOT SAVE ANYTHING BY TALKING" + only a «ثانية بسجّل…» filler while a save runs; card state text "Saving… · بسجّل".
- Speed: assign_tasks / add_my_task no longer wait for the whole team dashboard (`loadDash`) after saving — the load after is computed from the card's numbers and the dashboard refreshes in the background.

## Load counts open tasks (10 Dec 2026 · backend Version 27)
- Ahmed's decision: a task adds to load as soon as it exists. `summary_()` now adds `planned` = hours of **open** tasks in the week they are due (no due → taskDate / createdAt week; overdue and still open → current week). Done tasks keep counting their actual hours in their work week. Canceled (`notdone`), proposed, dropped and canceled_forever don't count.
- `total`/`pct` include `planned` → My tasks, Department, person pages, voice, weekly summary, management PDF all follow. Weekly report `weekHours` = `sum.total` (no double count).
- Client: My tasks card shows "Tasks X h done · Y h open"; the instant local update counts open → done as (actual − planned).

## Voice: names, no repeats, suggested box, fewer questions (10 Dec 2026, web first)
- Tool results reach Gemini through `vSpokenObj()`: project/brand words become their spoken Arabic (SeaPerch → سي بيرش …, `V_PROJ_SAY`); ids/emails/links untouched. `vProj()` maps the Arabic forms back. Fixes "fc perch".
- Echo detection only hides the line now (the old system note made Pulse talk again → repeats).
- Prompt: never say the same thing twice; fillers only for slow lookups; next-step offers only when useful.
- Tasks (assign + add_my_task): box is never asked blank — `vSuggestPrio()` (usual box for this task, else due today/tomorrow → عاجل ومهم, else مهم مش عاجل) goes on the card and Pulse says it with the 3 choices. Usual hours fill in from history. add_my_task: no date → today, not said done → open. Only due date (or unknown hours) is asked, in one question → card comes 2–3 turns sooner.

## Open tasks spread to their due date (10 Dec 2026 · backend Version 28)
- Ahmed: a task due next Monday must weigh on this week AND next week. `summary_()` now spreads an open task's hours evenly over the work days (Sun–Thu) from today (or its later start date) to its due date; each week gets its share. Overdue / no due → all today (this week). Done replaces it with actual hours in its work week.

## Voice: fixed clear questions + delete finds new tasks (10 Dec 2026, web)
- Task questions come from the app as `say_exactly` (`V_ASK`), one at a time, same words every time: start (today, or an old task you forgot?) → finished + hours (old only) → deadline → hours (usual value offered) → priority with the 3 choices explained, the suggested one named. Same for assign (deadline → hours → priority).
- `delete_task` now sees tasks made in this session (`VO.recent`, before lists refresh), matches by words ("إرسال إيميل للشركاء" finds "إيميل للشركاء عن المنتج الجديد"), "آخر تاسك" = the last one made, and offers candidates when nothing matches. Prompt: delete words never go to my_inbox; "سامعني؟" during a save gets an instant answer.

## Delete team tasks from the list (10 Dec 2026)
- My project task list: 🗑️ on each task for its PM, its creator, or the super admin → confirm modal → `setTaskStatus canceled_forever` (backend already allows managers/head/superadmin). Removed locally at once, rolls back on error. `deleteTaskAsk()` in views.js.

## Check in composer — structured, the message is built (10 Dec 2026)
- Root fix for empty project names in the group: the Check in / out dialog is no longer a free textarea. Each project is a block (tasks + typed lines with checkboxes, "+ add" field, "+ Another project"); `ciModel()` builds the blocks (today's tasks, recent or managed projects as empty blocks, meetings), `ciBuild()` writes the message from checked lines only — an empty project never goes out, same format for everyone. Live preview under it. Send is disabled until there is at least one line.
- Check out = morning text parsed back (`ciParse`) + new/done tasks. "✎ Edit as text" still allows free text (cleaned with `ciDropEmpty` on send). Voice check_in_out uses the same builder and asks «بتشتغل على إيه النهارده؟» when nothing is written.
- Also on My project: 🗑️ delete team tasks (PM / creator / super admin).

## Check in back to the simple text box + clear rules (10 Dec 2026 · backend Version 29)
- Ahmed rejected the block composer: the dialog is the old editable text again.
- Rules (`ciGroups`/`ciMessage`): **open** tasks appear every day until closed; **done** and **canceled** appear only on the day they were closed (canceled now stamps `doneAt` in `setTaskStatus` + locally). Only projects with tasks are written — no recent/managed project names any more.
- No tasks at all → `Check in:\nReady and available` (`CI_FREE`), and the dialog shows a notice with "+ Add my task". Check out same rule; morning "Ready and available" is replaced if tasks were added later.
- On send `ciDropEmpty()` removes any project name with nothing under it. Voice check_in_out uses the same text and says it will go as Ready and available.

## Dec 12, 2026 — iPhone keeps the lasting web sign-in (full-page Google sign-in)
- What: on iPhone/iPad the web app signs in with Google as a full-page redirect instead of the popup; the backend exchanges that code with the return address. Desktop/Android web unchanged (popup).
- Where: `web/build-web.js` (web copy of the bridge only; `mobile/bridge.js` untouched), `backend/WebSession.gs` (`web_code` accepts that return address), AGENT_HANDOFF rule 14.
- Why: the popup ends on Google's "400 … malformed" page inside the iPhone home-screen app, so the iPhone could not get a lasting session. Sign-in code was byte-identical between Dec 11 and 0.9.37; the 0.9.36/0.9.37 changes were not the cause.
- Needs before it works: backend new deployment version; `https://ahmedemad-ui.github.io/GIE-Pulse/` as an Authorized redirect URI on the Web client (Ahmed, Google Cloud). No app version bump.

## 12 Dec — Pulse Voice: never says "saved" when nothing was saved (voice.js only)
- **What happened:** by voice, Pulse asked the task questions itself, picked the priority itself («عاجل ومهم»), asked «أنفّذها خلاص؟» with no card on screen, and then said «اتسجلوا» although no row was written (checked in the Tasks sheet).
- **Fix, all in `src/renderer/voice.js`:**
  - `vRun`: when an action tool answers with a question or an error, the result now carries `status: 'not_saved', saved: false` and a clear note (`vNotSaved`).
  - `vDropInventedPrio`: for `add_my_task` / `assign_tasks`, a priority the user never said (no عاجل / مهم / a 1-2-3 answer in the last 10 minutes) is removed, so the app's priority question with the three choices is always asked.
  - `vCheckTurn` (runs at the end of each spoken answer): if the voice claims a save (اتسجلت / اتنفذت / سجلتهالك…) and no save finished since the user's last message, the screen shows «لسه ما اتسجلش حاجة، ثواني» and the voice is told to say it's not saved and call the tool. If it asks for a yes («أنفّذها؟») with no card on screen, it is told to call the tool so the card shows. Once per user message.
  - Prompt, task step 5: call the tool first, never pick the priority, ask «أنفّذها خلاص؟» only when the card is on screen.
- **Not touched:** sign-in (`mobile/bridge.js`, `web/build-web.js`, `backend/WebSession.gs`), backend, Gemini settings. Web/PWA only, no version bump.

## 12 Dec — Pulse Voice: the due weekday the user says wins (voice.js only)
- Found live: «والتسليم يوم الأحد» on Sat 12 Dec gave due 2026-12-14 (Monday). The prompt's example line anchored "الأحد الجاي" to 14 Dec, which is a Monday in 2026.
- Prompt: the example no longer carries a date; due day name and date both come from the calendar list in the prompt.
- App guard `vFixDueDow` (run in vRun for add_my_task / assign_tasks, after vDropInventedPrio): when the user's newest line (last 10 min) names exactly one weekday right after a deadline word (تسليم/ديدلاين/deadline/due), and the voice's due is 1–3 days off that weekday, the due moves to the next date on that weekday (today counts). Other dates are left alone.
- Not touched: sign-in (WebSession.gs, build-web.js, bridge.js), Gemini model/VAD/audio, backend. No version bump (web only).

## 12 Dec — Pulse Voice: open tasks never saved as done; odd digits in titles (voice.js only)
- Found live: «سجلي خمس تاسكات ليا … النهارده، كل واحدة ساعة» came back as 5 tasks marked ✓ Done with "Took 1 h" (the voice put the hours in actual_hours), which also skipped the priority question. Task 7's title had a Gujarati ૭.
- `vFixDone` (add_my_task, in vRun): for a task dated today or later, if nothing the user said since the last card (max 10 min) says it is finished (خلصت/عملتها/امبارح/done…) and the app did not just ask «خلصتها خلاص؟», already_done becomes false and actual_hours moves to hours. Old tasks (date before today) are left alone.
- `vFixDigits` / `vFixTitles`: digits from other scripts in task titles (also in update_card) become plain digits. Arabic-Indic and Latin digits stay as typed.
- Not touched: sign-in files, backend, Gemini settings. No version bump.

## 12 Dec — Pulse Voice: a finished task asks how long it really took
- Found live (plan item A8): «سجلي تاسك … خلصتها امبارح» with no hours. The voice filled in a guess («عادةً بتاخد ساعتين») as the hours it took, instead of asking.
- `vDropGuessedActual` (voice.js, runs after `vFixDone` for `add_my_task`): for a finished task (already_done, or dated before today), when the user said no hours since the last card and the app did not ask about hours, the voice's hours / actual_hours / size are dropped, so the app asks «خدت معاك كام ساعة فعلاً؟».
- Prompt: «ثواني بنفّذ» only when a card is on screen and the user said yes; while preparing a card, «ثواني» only (it was saying «بنفّذ» before any card existed).
- Not touched: sign-in files (bridge.js, build-web.js, WebSession.gs), backend, voice model/audio. No version bump.

## 12 Dec — Pulse Voice: clean leaked tokens and mixed digits out of task titles
- Live test (5 tasks for 3 people): the voice model put its own control tokens and thinking into a title («تجربة<ctrl95>…<ctrl94>thought ٢٤») and mixed digits («٢2»).
- `vCleanTitle` (voice.js, used by `vFixTitles` and `update_card`): strips `<ctrlNN>` / thought tags and, when they cut the title, takes the title from the user's own words in the last 15 minutes (first word + the same number); if a title has Arabic digits, Latin digits in it become Arabic too.
- Sign-in code (WebSession.gs, build-web.js, bridge.js) not touched.

## 12 Dec — Pulse Voice: no second card after Confirm is pressed
- Live test: after pressing Confirm on a 5-task card, the voice called `assign_tasks` again with confirmed=true while it was saving; the app built a second, identical pending card and told the voice "nothing was saved" (a yes on it would have made duplicates).
- `vExec` keeps `VO.lastExec`; `vRun` now answers `saving_now` / `done` (no new card) when the same card (`vSameCard`, same titles) is being saved or was saved in the last 90 s.

## 12 Dec — Pulse Voice: ask which Ziad (or Mohamed) when only the first name was said
- Live test: «سجل لزياد تاسك…» built a card for Zaid Elkaraly without asking, though the prompt says to ask. The model turned the bare first name into one full name, so `vPeopleFor` saw an exact match.
- New `vUnsaidTwins(email)` in voice.js: if more than one teammate shares the assignee's first name and the user's own words (last 10 min, since the last saved card) never said the surname or a nickname prefix (e.g. «الكوت»), `assign_tasks` returns an ask with the full names; no card. Arabic prefixes ل/لل/و/ب are stripped. Once the user answers that question, the pick is accepted (`VO.whichAsk`).
- Only assign_tasks changed. Sign-in files untouched.

## 12 Dec — Pulse Voice: due weekday survives a follow-up answer
- Live test: «…التسليم الأحد» then the answer «أبو السعود» → card due Mon 14 while Pulse said Sunday. `vSaidDueDow` only read the newest user line, so the short answer hid the day.
- Now it takes the newest user line since the last saved card (max 10 min) that mentions the due (تسليم/ديدلاين/due). Only voice.js changed.

## 12 Dec — Pulse Voice: no false "not saved" nudge right after a cancel
- Bug: after the user cancelled a card, Pulse said «مفيش أي حاجة اتسجلت». The save-claim guard read that as a save claim (negation only allowed one word after مفيش, 12-char window), then pushed the model to "call the right tool", so it rebuilt the cancelled card. Nothing was saved, but the card came back.
- Fix (voice.js only): V_NOT accepts filler words (أي/حاجة/حد/تاسك…) between the negation and the verb; window widened to 22 chars; `VO.lastCancelAt` is set on both cancel paths (cancel tool + Cancel button) and vCheckTurn skips the guard when the user's last action was a cancel.
- Unit-checked: real claims («اتسجلوا يا ريس», «التاسك اتسجلت لزياد») still caught; negated lines not.
- Sign-in code untouched (WebSession.gs, build-web.js, bridge.js).

## 12 Dec — Pulse Voice: unread newsletters no longer called "important mail"
- Bug: «إيه أهم الإيميلات النهارده؟» with nothing Gmail-important fell back to plain unread, still titled "Important mail", so a marketing mail (Apollo) was read out as important.
- Fix (voice.js read_mail tool only): the fallback also drops Updates/Forums categories, is titled "Unread mail", and returns a note telling the model not to call them important.

## Pulse Voice: important mail skips Gmail's Updates/Forums (Dec 12)
- Live test: «إيه أهم الإيميلات النهارده؟» listed an Apollo product mail as important. Gmail itself labels it IMPORTANT but files it in Updates.
- my_inbox focus=important now merges two searches: unread starred mail (any tab) + unread important mail outside Updates/Forums. The fallback to plain unread already skips Updates/Forums.
- Only voice.js changed. Sign-in files untouched.

## 12 Dec — Pulse Voice: fixes from the hands-on review (web only, no version bump)
- **Honest edits.** `update_card` rewritten: takes `project` and a `changes` array (several tasks in one call), checks every field first (one bad field changes nothing), refreshes the card's Project row, shows «تمام، ثواني بعدّل.» and returns `status: card_updated` with a `changed` list, or `not_changed` / `no_open_task_card`. New card tool `edit_task` (in `VBUTTON_ONLY`) edits a task that is already saved through the backend `updateTask` (creator or project manager); the card shows before → after; exec checks the returned row and throws if a field did not change. Shared matcher `vFindTask` (used by delete_task and edit_task). New `V_EDIT_CLAIM` guard in `vCheckTurn`: «عدلتها / غيرت / نقلت / خليتها» with no edit or save since the user spoke → the app tells the model it is not changed and to call the right tool. `vWorkingLine(text)` takes its line.
- **Names.** `vSkels` / `vSkelHit`: names match with and without «ال» / «El», «أبو السعود» = «أبو سعود», gh = غ; partial match needs 4+ sounds. Bare «زياد» / «محمد» still asks which one.
- **Mail by person.** `vMailPerson`; `my_inbox` and `read_email` take `person`. Several matches or a bare first name → ask which one; one teammate → `from:` their address.
- **Daily summary mail.** `vImportantMail(days,max)` (starred + important outside Updates/Forums, automatic/marketing senders dropped) is used by briefing, my_inbox and prefetch. `V_AUTO_Q` and `vIsAuto` also drop Apollo, Mailchimp, HubSpot, SendGrid, newsletter/marketing senders and webinar/unsubscribe/upgrade subjects.
- **Start question.** add_my_task: no date + due today or later (or hours with already_done false) → starts today, no «تبدأ إمتى» question.
- **Titles.** `vCleanTitle` strips a leading «تاسك / التاسك (اسمها / بعنوان / عن)» / "task:". `vSwappedTitle` asks once when the model writes an existing English task title the user never said.
- **Percent.** `vSpokenObj` adds `<key>_said` in Egyptian words (`vNumWords`, 0–999) next to every `*pct` number; prompt says to read those.
- **Reminder.** `vReminderOffer(list)`: the working day before the earliest due date (Fri/Sat → Thu) at 09:00, with a ready say line; returned as `reminder_offer` by assign_tasks and add_my_task; the prompt uses it instead of counting days.
- **Mic.** Pre-roll ring 15 → 36 chunks (~0.75 s). Thresholds, VAD, rates, half-duplex untouched.
- Only `src/renderer/voice.js` changed. Sign-in files untouched (WebSession.gs, build-web.js, bridge.js); sign-in re-tested on the web after the deploy.
- Follow-up after the live test: (a) a card tool called with confirmed=true is refused when the user has said nothing since the card appeared (`VO.lastUserAt > p.at`), so an app check or the model itself can never confirm a card the user did not answer; (b) the needs_confirmation note also forbids «عدلت / غيرت / نقلت / خليتها»; (c) with an edit_task card on screen, the edit guard asks «أنفّذ التعديل ده؟» instead of calling a tool; (d) numbers inside task titles get a `title_said` / `task_said` in words (`vDigitsSaid`), because «تجربة صوت ٣٦» was read as 33.
- 12 Dec (later): `my_inbox` / `read_email` no longer draw an empty "(no subject)" mail card when they return a question (which person) instead of mail. Text typed while Pulse is still talking now stops Pulse's audio first (like a mic tap) and tells the model not to repeat what it was saying; before, the model re-read its whole last answer before answering the typed line.

## 12 Dec, 9 PM — Pulse Voice: mic pre-roll back to 1/3 s (web only, no version bump)
- On the iPhone web app, right after the 1 s pre-roll change (33bb034), Gemini heard his Arabic as "another language" (transcript not Arabic, answer «الصوت وصلني كأنه لغة تانية»).
- Cause (most likely): when the gate opens, the ring is sent in one burst. 36 chunks (~0.75 s) carried more room noise and the tail of Pulse's own voice ahead of his words. Back to 15 chunks (~1/3 s), the value that worked before. Nothing else in Rule 6 changed.
- Language: Pulse's answers are forced to Egyptian Arabic by the system text. The connection has no language setting for what it hears: `inputAudioTranscription.languageCodes` is documented only for the transcribe-live model, and an unsupported field can stop the voice from opening, so it was not added.
- Sign-in code untouched.

## 12 Dec, 9:30 PM — Pulse Voice: 4 fixes from the iPhone test (web only, no version bump)
- Screen stays on: `vWake()` holds a screen wake lock while Talk to Pulse is live (same as Meeting), takes it again when the app comes back to the front, and lets go on close, idle pause or a failed reconnect.
- «سجّل لي…» from a head: assign_tasks with no person now defaults to the user when his last words say the tasks are his (`V_SELF`: سجل لي، سجّلي، ضيفلي، أنا المسؤول…). Before, the tool answered "Who should do it?" right after the voice said it was preparing the card. Prompt lines added for the same.
- A yes is never a cancel: `vIsYes` + `vYesAfter` (a short yes, with no no/change words in it, right after Pulse asked «أنفّذ؟»). cancel_card on such a yes runs the card instead; and if the voice ends its turn without running it (it took «تمام يا باشا» as thanks), the yes presses Confirm after 1.5 s. Prompt line: on an open card تمام/ماشي/اه/يلا/نفّذ are a yes, never small talk.
- Transcript: the end of Pulse's sentence that arrives just after a card now joins its sentence (was a loose «مهم مش عاجل.»); a line cut off when you talk ends with «…» («مساء الفل يا…»); Pulse lines take the full width so short ones sit on the same side as the long ones (`.vl.ai`).
- Sign-in code untouched. Rule 6 audio settings untouched.

## 12 Dec, 10:45 PM — Pulse Voice: the 5 approved fixes (web only, no version bump)
- **Opening + mic open.** vStart no longer asks the model for a warm greeting (slow, and it talked over his first words). It sends a fixed line: say exactly «أيوه يا {first name}». When that turn ends and its audio has played, `vChime()` plays a soft two-note "ready" sound (~0.25 s, 880 → 1320 Hz). Fallback: the sound plays after 8 s if the line never comes. Anything he says first cancels the sound (`VO.chimeDue`). On the speaker, `quietUntil` covers the sound so it never reaches Gemini.
- **Mic open the whole session (approved by him 12 Dec).** While Pulse is quiet and the call is ready, the real mic audio goes to Gemini all the time (before: silence until the gate opened, so the first word was lost, e.g. «بشائر العمرانية», «يا أمير»). Gemini's own speech detection now sees the real start of a word. It is not a pre-roll: every chunk goes once, in time, with no burst. Unchanged: silence while Pulse talks on the speaker (half-duplex echo protection) and for 450 ms after; the gate while Pulse talks with headphones (barge-in); silence while still connecting. The gate still decides what the voice note keeps (`vMicOut(pcm, keep)`). VAD, rates, thresholds, ring of 15: untouched. Risk to watch: in a loud hall, room noise now reaches Gemini's detection between turns.
- **No start-day question.** add_my_task: a task with no date starts today and is open (`already_done=false`). The «هتبدأ النهارده ولا دي تاسك قديمة؟» question is gone (V_ASK.start removed; prompt and tool text say never ask it). A day he names (امبارح…) still works, and «خلصتها؟» is asked only for a past day.
- **«ثواني» only before a card.** Prompt: no filler before task tools; if the tool returns a question, say only the question. `vTidyTurn()` (at turn end): if the turn asked a question and showed no card, a leading «ثواني …» clause is taken off the line on screen.
- **No half lines.** `vAskOnce` builds whole questions that each end in ؟ (no «عشان أكمّل الكارت:» lead). A Pulse line cut off by his voice now shows only the sentences it finished; a line with no finished sentence is not shown (was shown with «…»).
- **Hours never made up.** `vKeepSaidHours` (task names are matched only by the words that tell one task from the others) (both add_my_task and assign_tasks): hours or size the model sends stay only when his own words in the last 8 minutes hold that amount. An amount said next to a task's name belongs to that task; amounts with no name cover tasks with no amount of their own, once each; «كلهم ساعتين» covers all. A task with no said hours gets the question by name: `vHoursAsk` → «وتاسك «الحجز» هتاخد كام ساعة؟». A task already asked by name is accepted on the next call, so no loop. The «اللي زيها بتاخد حوالي X ساعات» proposal and the `|| 3` fallback are gone (no card until every task has hours he gave).
- Only `src/renderer/voice.js` changed. Sign-in files untouched (WebSession.gs, build-web.js, bridge.js).

## 12 Dec, 11:05 PM — Pulse Voice: edit card "before" hours (web only, no version bump)
- Found in the re-test: editing a task made a minute earlier by voice showed «Hours 0 → 2» although it had 1 h. Pulse keeps just-made tasks in `VO.recent` (looked up first by `vFindTask`), and those entries had no hours, size or priority.
- Fix: `vRemember` now stores `hours`, `size` and `priority` too. The save itself was always right; only the "before" value on the card was wrong.
- Sign-in files untouched.

## 12 Dec, 11:30 PM — Pulse Voice: no hours question (Medium default) + Pulse speaks first (web only, no version bump)
- His words: never ask how long a task takes. No hours and no level said = Medium (settings.sizes: Easy 1, Medium 3, Hard 6, the same as the task cards). Hours or a level he says himself still win (Arabic or English words: سهلة/بسيطة/Easy, متوسطة/Medium, صعبة/Hard). The voice card shows the level next to Hours ("Hours · Medium").
- add_my_task and assign_tasks no longer ask hours (vHoursAsk is no longer reached); an old task he says he already finished gets Medium as its time too (editable on the card), and the "finished?" question no longer asks hours.
- Closing a task (Done on the card, or by voice) already saves the real time as actualHours, and the load already uses actualHours for done tasks and the planned hours for open ones. Nothing changed there.
- Opening: VO.greetHold. From the tap until the greeting «أيوه يا أحمد، عامل إيه؟» has played and the ready sound rang, the mic sends silence (also in full-duplex mode), so his first words are never half-heard. Ends early on a mic tap or a typed message; safety timer 12 s. Existing silence handling (half-duplex, 450 ms quiet, ring 15) unchanged.
- Sign-in files untouched.
- Follow-up (same night): a task he says he already finished no longer gets a made-up time (the model sent «1 h» on its own). vKeepSaidHours now drops actual_hours/hours on done tasks unless he said them; nothing said = Medium (3 h), editable on the card.

## 12 Dec, 11:50 PM — Pulse Voice: says which week new tasks count on (web only, no version bump)
- Ahmed asked (after «٥ تاسكات بس الحمل زي ما هو»): after saving tasks by voice, Pulse says which week they count on and how many hours they added, e.g. «اتسجلوا على الأسبوع الجاي، وزادوا ١٤ ساعة عليه».
- `voice.js`: new `vWeekSplit(list)` mirrors the server's spread in `summary_()` (open task hours spread over Sun–Thu work days from today/start to due; only weekend days → the due week; done task → its day's week). `vWeekNote(list)` builds the sentence; `add_my_task` and `assign_tasks` results now carry `week_note`, and the "load now" after a save adds only this week's share.
- Not done (on purpose): no server change, no next-week load %. Sign-in files untouched.

## 13 Dec — Pulse Voice: the 5 problems from the Zaid voice test (web only, no version bump: merged to main 13 Dec 03:09 Cairo on Ahmed's word, web deploy succeeded on 5e89cd9; no desktop release)
- Reproduced on a local test copy of `voice.js` with fake users and fake saves (no real Pulse data touched, nobody messaged). Only `src/renderer/voice.js` changed.
- 1+2+3 (double save, «لسه ما اتسجلش حاجة» after a save, «أنهي زياد؟» asked again): one chain. His second «نفّذ» after the save counted as a new message, so the save-claim check in `vCheckTurn` said nothing was saved and told the voice to call the tool again; `vUnsaidTwins` then asked which Ziad again, and `vAskedWhich` took «نفّذها» as the answer, so a second card was built and saved. Fixes: `vCheckTurn` skips its checks when a card is saving or was saved and he only said yes since (`vOnlyYesSince`); `vRun` treats a repeated confirmed call after a save as the same yes; new `vJustSaved` returns `already_saved` for the same tasks + same people saved in the last 10 minutes (unless he says تاني / مرة كمان); the which-Ziad answer is remembered (`VO.picked`, 30 min) and a bare yes never answers it.
- 3b: `vReminderOffer` offers the same reminder time once an hour (`VO.remOffered`).
- 4 (titles renamed to English / formal names): the prompt's "standard tasks" matching and «قصدك تاسك كذا؟» rule are gone; the title is his own words. `vSwappedTitle` no longer asks him: a title with none of his words is sent back to the model once to be rewritten in his words (`plan.redo`, nothing saved).
- 5 (own tasks then Zaid's in one talk): «عايزك تسجل لي تاسكات لزياد» was read as his own tasks («أحمد يسلّمها إمتى؟»). `vSaidForMe` now only reads lines since the last save and ignores «لي» when another person is named (`vNamesOther`); the prompt says the same. Priority, hours and title checks (`vUserSaidPrio`, `vHeardHours`, `vSwappedTitle`) look only at the request since the last save (`vBatchSince`), so the first batch no longer leaks into the second.
- Not done: no version bump, no desktop release, no Drive. Audio/model/VAD settings and sign-in files untouched. The duplicate 2 tasks on Zaid Elkaraly from the real test are still in the data; Ahmed decides.

## 13 Dec (2nd round) — Pulse Voice: project asked first + «سجّل لي» on every profile (branch `claude/pulse-voice-project-first`, merged to main 13 Dec on Ahmed's word, released in 0.9.38)
- Ahmed's test after the 5 fixes went live: (1) with no project said, Pulse asked its own «أضيفهم وأحدد ميعادهم وأولويتهم؟» and then the project in odd words; (2) «عايزك تسجل لي ست تاسكات» was transcribed «ست تذاكر» and Pulse asked who is responsible.
- Project first: the app already checked the project before due date and priority, but handed the model a free-form "Which project?" to word itself. Now both `assign_tasks` and `add_my_task` return a fixed `say_exactly` from new `vProjAsk()` («التاسك/التاسكات دي على أنهي مشروع؟ SeaPerch ولا IoT؟»). The prompt states the order (project → due → priority) and forbids asking those questions itself.
- «سجّل لي»: prompt says a misheard word after the count (تذاكر / تكتات / حاجات) still means tasks, and with a count but no titles Pulse asks only «قولّي هما إيه؟», never who is responsible. `vNamesOther` is now `vOthersNamed`: only a name said for someone counts («لزياد القرعلي»، «للقرعلي»، «على زياد»، «عشان حجاج»), so «سجّلي تاسك أكلم زياد» stays his own. When the model leaves the person out of `assign_tasks` and he named exactly one teammate that way, that teammate is used; two (زياد alone) → ask which by full name. His own due question is «ميعاد التسليم إمتى؟» instead of «أحمد يسلّمها إمتى؟».
- Tested in the sandbox as four profiles (superadmin+pm, pm+coordinator, pm only, coordinator) with fake data; the earlier 5 scenarios still pass.
- 241% load (Ahmed, week of 13 Dec): checked read-only against the sheet. The number is right: 84 h of open tasks on him this week (many repeats from voice tests, e.g. «أكلم البارتنرز» ×3, the 6 new tasks = 2 titles on 3 projects) + 2.5 h meetings + 10 h BD = 96.5 / 40.
- Transcript: unchanged. Arabic speech is shown as Google's transcription; only non-Arabic noise shows «🎙️ سمعتك» (`vLine` render). The model works from the audio, not from that text.
- Not done: no merge, no web deploy, no version bump, no Drive. Sign-in files and audio settings untouched.

### 3rd round (same branch, 13 Dec, still not merged, not on web)
- «سجّلي / تسجّلي / عايزك تسجلي / تضيفلي / تحطلي / تكتبلي / سجليلي» now count as tasks for himself (`V_SELF` in voice.js). Before, «عايزك تسجلي» did not match, so Pulse asked who is responsible. Checked on 3 profiles with 14 «for me» wordings and 5 «for someone else» wordings (fake data harness): all right.
- Spoken lines are no longer shown as text: every line he SAID shows only «🎙️ سمعتك», in every language (Ahmed's call: the caption mishears, Pulse works from the audio). A line he TYPED keeps its text (`typed` flag set in `vTyped`). `vLineHtml` only.
- When Pulse says «بنفّذ» / «بسجّل», a small grey line under it says «⏳ التنفيذ بياخد من ٣٠ لـ ٥٠ ثانية، خليك معايا» (`.vl.ai.vwait` in styles.css). The 30–50 s is Ahmed's figure; a real save was not timed from here.

## 0.9.38 released (13 Dec 2026, on Ahmed's word)
- Contents: the 13 Dec Pulse Voice rounds (5 fixes from the Zaid test, project asked first, «سجّل لي / تسجلي» = his own tasks on every profile, spoken lines shown as «سمعتك», 30–50 s note under «بنفّذ»).
- Data: the 40 open voice-test tasks Ahmed had created (28 on himself, 12 on Zaid Elkaraly) set to canceled_forever, reason "Voice test cleanup". Tasks made by anyone else untouched.
- Builds: Release workflow → GIE-Pulse-downloads v0.9.38 (exe, dmg, apk); web via pages.yml.
- Drive: builds go to "Apps - Developed by Ahmed Emad" → GIE Pulse on the GIE Drive (never the AFC drive). Ahmed's rule from 13 Dec: every uploaded file carries its upload date in the name (e.g. `GIE-Pulse-0.9.38-2026-12-13-Setup.exe`); older Pulse builds in that folder go to trash.
- Not touched: sign-in files, backend, Gemini model/VAD/audio settings.


## 13 Dec — Web: reload once when a new version takes over (merged to main 13 Dec on Ahmed's word, web only, still 0.9.38)
- Why: Ahmed's iPhone kept showing 0.9.37 behaviour after 0.9.38 went live (spoken text instead of «سمعتك», no 30–50 s line). The service worker is cache-first and nothing reloaded the page, so an app left in the background kept the old code.
- `web/sw-register.js` only: when a new service worker takes over (`controllerchange`, not on the very first install) the page reloads once, and only when Pulse Voice is closed (`VO.open`), no meeting is recording (`MT.rec/active/busy`), nothing is being typed and the page is visible; otherwise it retries every 3 s. When the app comes back from the background it asks for a new version (`registration.update()`).
- Web only: sw-register.js is copied by build-web.js; the desktop (Electron) and Android builds don't load it. No version bump and no new desktop/Android builds needed.
- Tested outside the repo (stubbed browser): first install no reload; idle → one reload; voice open / meeting / typing → waits, then reloads; back from background → update check. `npm run check` and `node web/build-web.js` pass. Not touched: sign-in files (build-web.js, bridge.js, WebSession.gs), sw.js, backend, voice.

## 13 Dec — Check in / out: no star, extra hours after 6 PM (branch `claude/pulse-checkin-extra-hours`, NOT merged, NOT released)
- `src/renderer/packs.js` (+ the voice `check_in_out` tool in `voice.js`). Nothing else touched; no backend change.
- Task lines in the Chat message start with `• ` instead of `* ` (Google Chat showed the star as text). Texts saved earlier with `* ` still merge and tidy the same way.
- A check in at 18:00 Cairo time or later is an extra-hours check in: header `Check in extra hours:` with the tasks under it; its check out says `Check out extra hours:`.
- It needs tasks: Send is blocked (and the voice tool refuses) until the person adds a task. The projects of those tasks are saved with the check in (`extra`, `day`, `xproj` in the `gp_ci_*` localStorage entry).
- On check out, the time from check in to check out goes to the existing `submitExtraHours` action (ExtraHours tab, pending, the head approves), one row per project, split by the hours of the tasks (equal split when no task has hours). Tasks added during the extra hours count too. No email is sent (the manual Extra hours form sends one).
- Open: a check in before 18:00 that runs past 18:00 stays normal; a check out after midnight lands on a new day key, so the button shows Check in again (old behaviour).
- Test: `/home/claude/harness/citest.js` (fake data, 18 checks).

### Same branch, 2nd pass (Ahmed's answers, 13 Dec)
- Two buttons: `☀️ Check in` (`#btnCheck`) and `🌙 Check out` (`#btnCheckOut`, new binding in `app.js`). Only the one that applies is active. Voice refuses a second check in / a check out without a check in.
- 8-hour rule (company rule): a normal check out logs only the time past `hoursPerDay` (8) today as extra hours, counting earlier check ins of the same day; the message stays normal. A check in at 18:00+ (after a check out, or the first of the day) is all extra, as before.
- After midnight: until 06:00, a check in from yesterday with no check out is still the current one, so Check out works and the time goes on the check in's day. After 06:00 a forgotten one is dropped (old behaviour).
- Split over projects is done in quarter hours so the parts add up to the total.
- Watch: the backend also makes automatic approved overtime from done task hours over 8 a day (`syncDailyOvertime_`). Both can count the same day; not changed, Ahmed to decide.
- Tests: `/home/claude/harness/citest.js` (text, 14) and `citest2.js` (buttons, 8 h, midnight, 13).

### Same branch, 3rd pass — extra hours worked out on the server at 3 AM
- Work day = 3 AM to 3 AM Cairo. A check in at 18:00–03:00 is an extra-hours check in.
- New tab `CheckIns` (id, email, workDate, inAt, outAt, extra, projects, createdAt) and actions `checkIn` / `checkOut` (times are the server's). The app calls them right after the Chat message goes out; the local `gp_ci_*` entry still drives the buttons.
- `closeWorkDay()` runs daily ~03:05 Cairo (trigger added by `installCloseWorkDay()`, also on the super admin's first open): per person, extra check ins count whole + other check ins count past `hoursPerDay`; one pending ExtraHours row per project (`timer_<email>_<day>_<projectId>`, split by task hours, quarter hours), one notification to the head of PMO. Decided rows are never changed; re-running changes nothing.
- A check out after the day was closed (still working at 3 AM) recomputes that day at once. Until 08:00 the app still offers Check out for an open check in from the day before. A check in left open is marked `none` at the next check in and never counted.
- The old automatic overtime from task hours (`syncDailyOvertime_`) is off unless Settings `taskOvertime` = true, so a day is not counted twice.
- Pop-up on top of the Check in / Check out window each time it opens (Arabic text, "تمام" to close).
- Client no longer sends extra hours itself. Backend needs a paste + Deploy (New version) by Ahmed, then `setup()` is not needed (tabs are made on first use).
- Tests: `/home/claude/harness/betest.js` (13), `citest.js` (14).

### Same branch, 4th pass — overtime leave paid with picked extra hours
- ExtraHours gets a `leaveId` column (header added on first use by `xhCols_`). One row = one extra-hours entry (its total hours, project, task), not one row per hour.
- My Extra Hours list: each entry shows hours, project, task (the "Check in timer on …:" prefix is hidden) and a read-only tick "Taken as leave".
- Overtime leave form: pick one or more approved, unused entries ("+ Add more extra hours…"), shows "اخترت X من Y ساعة" (Y = working days × hoursPerDay); or "Or write the project and reason instead" (day, project, approver, reason as before).
- `submitLeave` takes `extraIds`: only the person's own approved unused entries; fills otDate / reason / approver from them and sets their `leaveId`. A cancelled or declined leave clears it; an approved one keeps it. Picking less than a full day is allowed (the head decides).
- Tests: `/home/claude/harness/betest2.js` (8), `uitest.js` (12, needs linkedom in harness/dom).

### 13 Dec — Check in / Check out, 5th pass (one pop-up, no projects)

- Message with tasks: normal, lines start with "• " (main still had "* "; removed on this branch).
- No tasks: "Check in:\nReady and available" (existed on main as CI_FREE; kept).
- After 6 PM: someone with no projects at all (`ciHasProjects()` = managed projects or tasks in the last 30 days) is not blocked; their message is "Check in extra hours:\nReady and available". Someone with projects must add tasks first (Send and the voice tool refuse).
- One pop-up (`ciPopup`) every time the Check in or Check out window opens, with both reasons in one message: the tasks go in the message, and they put the time on the right project for Extra hours (morning: "if you pass 8 hours today"; after 6: "counts as Extra hours"). With no tasks it adds "+ Add my task", and the no-projects line. Never two pop-ups; the morning spotlight closes before the window opens.
- Test: harness citest3.js (10 PASS). No release, no version change.
- Later the same pass: no "*" anywhere in a Check in / Check out message, in every case. `ciNoStar` runs before the text is shown (`ciState`) and before it is sent (`ciDropEmpty`, used by the button and the voice tool): a "* " line start (old saved texts, typed or from voice) becomes "• ", any other "*" (like **bold**) is dropped. Test: harness citest4.js (4 PASS).
- Pop-up wording made clearer (Ahmed): "… علشان تظهر في رسالة الجروب، ولو اشتغلت أكتر من ٨ ساعات النهارده، الساعات الزيادة تتحفظلك Extra hours." / after 6: "… وعلشان الوقت ده يتحفظلك Extra hours على المشروع الصح."

### 13 Dec — Check out: Yes / No for extra hours (6th pass)

Ahmed doesn't want to restrict the team, so nothing counts as extra hours by itself any more.
- On Send check out, the app asks the server (`checkOutAsk`) for the day's timer so far (all of today's check ins + this one up to now). If it is past `hoursPerDay` (8), or this was a check in after 6 PM, a Yes / No pop-up shows:
  «التايمر بتاعك النهارده X. هل اشتغلت فعلًا أكتر من 8 ساعات وعايز نحسب الوقت الزيادة (Y) Extra hours؟ ولا نسيت التايمر شغّال وعايز تعمل Check out بس؟» — buttons «أيوه، احسبهم» / «لأ، Check out بس» / «رجوع».
  After 6 with under 8 h: «الـ Check in ده كان بعد الساعة ٦، والتايمر بتاعه Y. هل اشتغلت فعلًا الوقت ده وعايز نحسبه Extra hours؟ …».
- Yes: the usual check out (group message, HRM Clock Out), then `checkOut` with `overtime: true` sends the Extra hours request to the head of PMO at once (`closeDayFor_`), then a pop-up: «اتحسبوا Y، وتقدر تشوفهم في Extra hours. الطلب راح للموافقة.» with "افتح Extra hours".
- No: the usual check out (group message, HRM Clock Out), `overtime: false`, nothing sent. The real check out time is kept on the row, it just never counts.
- Back: nothing is sent, still checked in. Server unreachable: the app counts on the device (`doneHours` keeps earlier check ins of the same work day).
- Voice: `check_in_out` returns `ask_overtime` with the same question; the model asks and calls again with `overtime`.
- Backend: CheckIns gets an `overtime` column ('yes' / 'no' / ''), added to the header by `ciCols_`. `closeDayFor_` counts a day only when the latest answer that day is Yes. The 3 AM run only brings a Yes day's request up to date (same ids, pending only); it sends nothing for No or no answer.
- Never checked out by 3 AM: nothing is sent. When they check out later (even after 3 AM) they get the question for that day; if they check in the next day instead, the old one is dropped (outAt 'none').
- Tests: harness betest3.js (12 PASS), citest5.js (7 PASS: question, Yes/No both keep group message + HRM, Back sends nothing, under 8 h no question). betest.js (old automatic behaviour) retired as betest_old_auto.js.
- Ahmed's answers (08:19): (1) the taken-as-leave tick goes on as soon as the leave request is sent (already so). (2) Under 8 hours: normal check out, no question. (3) Over 8 hours: ask, then everything goes out as normal. (4) A check in after 6 PM is a different case: Extra hours by itself, no question; sent at 3 AM (or at check out when that is after 3 AM). `checkOutAsk` now asks only for a normal check in; `closeDayFor_` always counts after-6 check ins whole and counts the over-8 part only after a Yes. (5) Change nothing else.
- Not asked for by Ahmed, waiting on his word: the old automatic extra hours from task hours (`syncDailyOvertime_`) is off unless the setting `taskOvertime` is true (to avoid counting a day twice); a check in left open is dropped when the person checks in again (outAt 'none'); the 3 AM trigger installs itself the first time the super admin opens the app after the Deploy.

### 13 Dec — 7th pass: forgotten Check out, greyed buttons

- Old automatic extra hours from task hours (`syncDailyOvertime_`) stays off (Ahmed: «نوقف الحساب القديم»).
- Forgotten Check out (Ahmed approved): at the next Check in, the app asks the server (`checkOutAsk` now returns `stale`, `inAt`). If a check in from an earlier work day is still open, a pop-up asks «إنت نسيت تعمل Check out امبارح (كنت عامل Check in الساعة ٩:٠٠ ص). خلصت في معادك ولا كان فيه Extra hours؟»
  - «خلصت في معادي»: closed with no Extra hours (`closeForgotten` finish 'ontime' → outAt 'none', overtime 'no').
  - «كان فيه Extra hours»: «خلصت الساعة كام؟» → `closeForgotten` finish 'HH:MM' (before 3 AM = the night after; must be after the check in and not in the future). Hours past 8 go to the head of PMO now, then «اتحسبوا …» shows.
  - An after-6 check in that was left open: only «خلصت الساعة كام؟» (it is extra anyway).
  - «رجوع»: nothing changes, no Check in. Then the usual Check in window opens. Voice asks the same (`forgot_finish`).
- The greyed-out button can still be pressed and says why: Check in while checked in → «انت عامل Check in من الساعة ٩:٠٠ ص، اعمل Check out الأول»; Check out before a check in → «انت لسه ما عملتش Check in».
- Tests: betest3.js (20 PASS), citest6.js (5 PASS).

## 13 Dec (8th pass) — Check in pop-up wording + HRM failure line (branch `claude/pulse-checkin-extra-hours`, not released)
- Pop-up on top of the Check in / Check out window (`ciPopup`), wording approved by Ahmed: title «سجّل تاسكاتك الأول» (check out: «راجع تاسكاتك قبل الـ Check out»), «لازم تسجّل تاسكاتك ومشروعك علشان:» with two bullets (group message; past 8 hours the extra time counts on the right project — after 6: «الوقت ده كله هيتحسب Extra hours على المشروع اللي هتسجّله»), then «لو مسجّلتش تاسكات، الرسالة هتطلع «Ready and available» ومش هنقدر نسجّلك أي Extra hours.» (after 6 with projects and no tasks: «بعد الساعة ٦ لازم تضيف تاسكاتك الأول.»). Under it the person's tasks by project, then «+ Add my task» and «Check in» / «Check out» (closes the pop-up; Send in the window still sends).
- HRM: the app still clocks in/out on HRM by itself. Only when that really fails (error, timeout, closed window, not signed in) a toast says «الـ Clock In/Out على HRM ماتعملش، اعمله بنفسك» with a button that opens employee.gie.xyz. Same in voice `check_in_out`. Web is unchanged (it opens HRM as before).
- Web release needs the backend first: main's live Code.gs has no checkIn / checkOut / checkOutAsk / closeForgotten, so paste this branch's backend/Code.gs and Deploy → New version before merging, then the super admin opens Pulse once (3 AM job installs itself).

## 13 Dec — Check in / out + extra hours released on the web (on Ahmed's word, web only, still 0.9.38)
- Backend: this branch's backend/Code.gs pasted into the live Apps Script project "GIE Pulse Backend" (Code.gs only; WebSession.gs untouched) and deployed on the existing web app deployment (same id, same Execute as / access) as **Version 32**, description "0.9.38 web - check in/out, extra hours, overtime leave". No new permission screen.
- Web: branch `claude/pulse-checkin-extra-hours` fast-forwarded into main and pushed, so pages.yml publishes the web. package.json version unchanged (0.9.38), so no desktop/Android builds and nothing new on Drive.
- The 3 AM `closeWorkDay` trigger installs itself the first time the super admin opens Pulse (or run `installCloseWorkDay()` once from the editor).
- Desktop/Android still carry the 0.9.38 builds from before this work; they get it at the next version bump, only on Ahmed's word.

## 0.9.39 released (13 Dec 2026, on Ahmed's word)
- Contents vs 0.9.38: web auto-refresh when a new version takes over; Check in / Check out as two buttons with one task pop-up, no star in the messages, extra hours after 6 PM, Yes/No past 8 hours at check out (Yes → request to the head of PMO + HRM check out), forgotten check-out question, greyed buttons say why, HRM-failure warning; Extra hours page with leave tick and overtime leave from extra entries; old task-hours auto overtime off. Backend Version 32 (already live).
- Builds: Release workflow → GIE-Pulse-downloads v0.9.39 (exe, dmg, apk). Drive: GIE Drive "Apps - Developed by Ahmed Emad/GIE Pulse" with -2026-12-13 in the names; 0.9.38 builds to trash.

## 16 Dec — Project access for the super admin, new project themes, Minesweeper title (on Ahmed's word)
- **Project access** (super admin only, not in View as): button on My project → one row per project with a chip per project manager. A chip on = that PM is in the project's `managers` (and its tracks'), which gives every PM right on it (assign, edit, delete, its numbers); off = taken back. Backend action `setProjectManager` (super admin only) → new deployment version.
- **Themes** for NASA Space Apps (`nasa`, spaceappschallenge.org: navy/lemon/NASA red, Fira Sans ExtraBold bundled, OFL), UAE AI & IoT (`uaeiot`, uae.arabiotai.org: teal/cyan, binary + torus scene, Chakra Petch), UWR Challenges (`uwr`, uwrchallenges.org: navy/indigo, wave with nodes + AUV). Logos in `logos/` from each site at 112 px high. `pjKeyOf`: "uae" + "iot" → uaeiot before iot.
- **Minesweeper title**: Saira `font-stretch` 62.5% → 87.5%; `Ground Robotics /` now gold, 600, .85 opacity.
- MARSAD filter: SeaPerch North Africa / West Asia numbers only go to that edition's managers (`marsadAllowed`).
- **Weekly summary (Wed 20:00)**: only the head of PMO gets it (Ahmed in CC). The personal "Your week" email to every person is gone (Ahmed, 16 Dec: he got his own and Fahmy got his).
- **Data moves (sheet, 16 Dec)**: SeaPerch → "SeaPerch North Africa" (Essam + Ahmed); new projects SeaPerch West Asia + UWR (Esraa), NASA Space Apps + UAE AI & IoT (Fahmy). Esraa's 6 own SeaPerch tasks → SeaPerch West Asia. Fahmy's and Sobhi's tasks on IoT → UAE AI & IoT, with their 16 Dec check-in project lines and Sobhi's pending extra-hours row (id + projectId). Sobhi's 2 SeaPerch tasks left as they are.
- Release of the app / web waits for Thursday (Ahmed: updates go out on Thursdays only).
- **Daily approvals email (17 Dec, Ahmed's word)**: `pendingDigest` ~10:00 Cairo, Sun–Thu, one email to the head of PMO listing every pending extra-hours request (the automatic Check in / Check out ones too, which before only rang inside the app) and pending leave; nothing pending = no email. `pendingDigestTest()` sends the same to Ahmed marked [Test]. Trigger: `installPendingDigest()` (also added on the super admin's next load).

## 0.9.40 released (22 Dec 2026, on Ahmed's word) · backend Version 35
- Contents vs 0.9.39: Project access for the super admin (any PM on any project); new projects and themes (NASA Space Apps, UAE AI & IoT, UWR, SeaPerch West Asia, PMO Tasks with the Kanban wall and joke lines); readable Minesweeper title; MARSAD numbers split by edition (SeaPerch NA/WA, Egypt/UAE AI & IoT); weekly summary to the head of PMO only; daily approvals email at 10:00; Budget suggested task (Execute, 6 h); PMO Tasks open to everyone (give a task to anyone there from "My task"); management role (Department, numbers, reports, read-only, never listed as team) for tarek.salah@gie.xyz and m.aboud@gie.xyz; closing several tasks quickly no longer shows the first ones open again.
- Backend: Code.gs from commit 41b759e deployed on the existing web app deployment as **Version 35**.
- MARSAD and Wasel unchanged (MARSAD already has Tarek and Abood as management viewers; Wasel stays as is, Ahmed 22 Dec).

## 0.9.41 (22 Dec 2026, on Ahmed's word) — HR & Time off: My projects + Evaluation · backend Version 36
- Nav "Time off" is now **HR & Time off** (pm, coordinator, admin). Tabs: Time off · My Extra Hours · **My projects** · **Evaluation** (`leave.js` → `record.js`).
- **My projects**: quarter chips (calendar quarters, like HR: Q2 = Apr–Jun). One card per project the person worked on (hours, tasks, dates), 1–5 bold Arabic points (first person, Egyptian professional tone), each opening to what was done in that phase + its tasks; tasks not in any point under "Other tasks".
- **Evaluation**: HR's quarterly sheet (Hasnaa's) — Monthly Achievements (3 months: Project · Description · Start · End · Impact · Status) + Quarterly Summary (5 lines) + Development Plan (2 goals). Written from the real tasks, everything editable, edits saved (`myRecordSave`). **Generate Qn sheet** fills HR's .xlsx client-side (`vendor/eval-template.js` = HR's file blanked of Ahmed's own data, `vendor/jszip.min.js` MIT) and saves it in the person's own Drive, **private** (`driveUpload` access `'private'` skips sharing, in `src/google.js` and `mobile/bridge.js`). Other tabs (Employee Info except name/position/quarter, Projects 70%, Competencies, Manager Feedback) are left for managers and HR.
- Backend: `myRecord` (quarters, own tasks grouped by project, cached text), `myRecordAi` (one Gemini call, JSON schema, only facts from the tasks, banned filler words, then cleaned: known projects/tasks only, 3 months, allowed Impact/Status), `myRecordSave`. Cache tab **Records** (email, quarter, hash, ai, edited, updatedAt); a changed task list shows "Update". `recordSelfTest()` runs it for Ahmed from the editor.
- Tests: backend harness 20 PASS (own tasks only, quarters, cancelled/other people excluded, cache/edit/hash). Front end checked on desktop and phone sizes; generated .xlsx opened with openpyxl and LibreOffice next to HR's original: same tabs, colours, merges, dropdowns, formulas.

## Mac build when GitHub has no Mac runner (22 Dec 2026)
- GitHub could not get a Mac runner all day (macos-15-intel and macos-15 queued, then cancelled). The release matrix now uses `macos-15` (the app is universal, same output).
- 0.9.41 for Mac was built on Ahmed's Mac (clone, sign-in settings taken from the installed app's `app.asar` `src/oauth.json`, `electron-builder --mac --publish never`), checked (version 0.9.41, oauth.json present, new screens inside), put on Drive by Ahmed, and attached to release v0.9.41 with the new **Attach Mac build** workflow (`.github/workflows/attach-mac.yml`): the dist files go in parts to a temporary branch `mac-upload-<v>` of GIE-Pulse-downloads, the workflow joins them, checks sha512 and size against `latest-mac.yml`, uploads, and deletes the branch. Release v0.9.41 now has exe, apk, dmg, zip and both latest files, so the update bar shows on every platform.

## Open / close a project (super admin) — web only, 23 Dec 2026 · backend Version 37
- **My project → Project access**: each project now has an **Open / Closed** switch beside its name (super admin only). Closing asks once, then hides the project and its tracks from everyone (`Projects.active = FALSE`); tasks and history are never touched, and opening it again brings everything back. Closed projects stay listed (greyed, at the bottom) so they can be reopened.
- Backend: `allProjects` (every project with `active`, super admin only) and `setProjectActive` (project + its tracks). `load` already hid inactive projects.
- Ahmed asked for **web only** (no new desktop/Android/iPhone build): committed with `[skip ci]` and only the "Deploy Web App & iPhone PWA" workflow was run by hand. Installed apps (0.9.41) keep their screens until the next version; the switch shows on the web now.
- Tests: backend harness 27 PASS (super admin only, tracks follow, nothing deleted, reopen); screen checked on desktop and phone.

## My projects + Evaluation: short, by phase, light, English (24 Dec 2026) · backend Version 38 · web only
- Ahmed: My projects must not list tasks (no "sent a PDF"); per project only its phases: a polished Arabic heading + two or three lines. HR's sheet was too wordy.
- Screen (`record.js`): each project card = its phases (heading + 2–3 lines), no task lists, no "Other tasks". `myRecord` now sends the screen counts and hours only (`tasks: []`), so a full year stays light; 0.9.41 apps keep working with it.
- Writer (`recordWrite_`): only task titles go to the model (no descriptions), the 60 biggest per project and 400 in all; story = 1–4 phases per project (heading ≤ 10 words, 2–3 lines), no task ids; sheet = 1–3 rows a month, one sentence ≤ 20 words; summary and goals one sentence ≤ 25 words; text is trimmed at a sentence end.
- Web only, like 23 Dec: `[skip ci]` + the web workflow by hand. Tests: harnesses 21/24/28 PASS; screen on desktop and phone.
- Same day: My projects is written in plain, simple English (Ahmed). HR's sheet copies the shape of Ahmed's accepted Q2 2026 sheet (all its rows, summary and goals go in the prompt as the style; its facts never). The writer logs each model's time and tries first the model that answered last (cache `record_model_ok`, 6 h), since the newest flash models often answer 503. Real test on Ahmed's quarter: 3.8-flash 503 in 4 s, 3.7-flash 200 in 69 s; text checked.
- **4 AM writer** (Ahmed, 24 Dec): `recordNightly` runs every night at 4:00 Cairo (`installRecordNightly`, installed from `ensureSummaryTrigger_` too). For every active pm/coordinator with tasks in the current quarter whose tasks changed since the last text, it writes My projects + Evaluation while Gemini is quiet, so the page opens ready in the morning. Text edited by hand is never overwritten (the page shows "Update" instead). Past 4 minutes it schedules a one-off `recordNightlyMore` a minute later and goes on. Harness 25 PASS.

## Dec 25 — fixes from the Dec 24 review (Ahmed approved; voice files untouched)
- Backend (`backend/Code.gs`, deployed as a new version, see AGENT_HANDOFF): a task marked done counts in the week it was finished (a task added after its date keeps its date) · MARSAD numbers saved per person (`marsad:sum:<email>`, `marsad:det:<email>:…`) · `submitLeave` refuses an overlapping leave only when the leave screen sends `noOverlap` (voice does not, so voice works as before) · `createTasks`/`saveMeeting` check every task first and write nothing if one is refused; `saveMeeting` with the same `reqId` saves once · `marsadSummary` passes MARSAD's `status`/`opens`.
- Web/desktop (`app.js`, `views.js`, `leave.js`, `meeting.js`, `styles.css`): an old saved copy (>10 min) opens faded under "Updating your tasks…" · offline banner and toast say a change is not saved without internet · numbers page: status as MARSAD shows it (Open / Opens 25 Dec / Last edition / Closed), labels say what each number counts, "not paid yet" only for robotics · extra-hours popup "+N more in Requests" · open task past its due date shows "Due date passed" · leave screen explains an overlap.
- Tests: /home/user/tests/pulse2.test.js (8 pass), pulse.test.js (10 pass).
