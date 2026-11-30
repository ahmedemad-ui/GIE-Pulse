# GIE Pulse — handoff (state on 30 Nov 2026)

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
- PMs: Mohammad Essam (SeaPerch, Deep Tech, Ground Robotics) · Youssef Khater (UAE Hackathon, Fanny Mobtaker) · Ahmad Abd El-Kader a.kader@gie.ae (IoT) · Mohamed Fahmy (Safe AI Cup) · Esraa Elmaghraby (Ground Robotics with Essam; also coordinator).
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
