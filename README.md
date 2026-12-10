# GIE Pulse

**Make the invisible work visible.** · خلّي الشغل اللي محدش شايفه.. يبان.

Desktop app (Electron) for GIE's PMO that turns workload into clear numbers: task sizes instead of timers, meetings from Google Calendar, work outside tasks, business-development time for managers, and PDF reports for one person or the whole team.

> **AI tools / agents: read [AGENT_HANDOFF.md](AGENT_HANDOFF.md) first.**

## Stack
- Electron 33 · electron-builder 25 · electron-updater 6 — plain HTML/CSS/JS in `src/renderer/`
- Sign in with Google (loopback + PKCE), only `@gie.xyz`, `@gie.ae`, `@dsqr.xyz`
- Backend: Google Apps Script web app (`backend/Code.gs`) on a Google Sheet in Ahmed's Drive — permissions are enforced there
- Scopes: `openid email profile`, `calendar.readonly`, `gmail.send`

## Run locally
1. Copy `src/oauth.example.json` to `src/oauth.json` and fill the Desktop OAuth client id/secret and the Apps Script web-app URL.
2. `npm install` → `npm start`

## Backend setup (once)
1. Create a Google Sheet "GIE Pulse — Data" → Extensions → Apps Script → paste `backend/Code.gs`.
2. Project Settings → Script properties → `CLIENT_ID` = Desktop OAuth client id.
3. Run `setup()` once (creates the tabs and seeds users, roles and projects).
4. Deploy → New deployment → Web app · Execute as **Me** · Who has access **Anyone** → copy the URL.

## Release
Bump `version` in `package.json` and push to `main`. GitHub Actions builds the Windows installer and publishes it to
[`GIE-Pulse-downloads`](https://github.com/ahmedemad-ui/GIE-Pulse-downloads/releases); installed apps update themselves.

Repository secrets needed: `RELEASE_TOKEN` (can write releases in both repos), `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `BACKEND_URL`.

Developed by Ahmed Emad · GIE
