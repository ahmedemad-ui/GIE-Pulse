# GIE Pulse — Design system & web app rules

Read this before touching any screen. It is the contract every person **and every AI tool** follows, so the app keeps one look on desktop (Electron), Android (Capacitor) and the Web/iPhone PWA — all three run the **same files in `src/renderer/`**.

Ahmed's taste in one line: **bold, calm, human-made — never "AI-looking".** No purple/blue gradient blobs, no gradient text, no emoji-as-icons in new UI, no generic centered hero + three identical cards.

---

## 1. Where the web app comes from
- There is **one** UI: `src/renderer/` (HTML + CSS + plain JS, no framework, no bundler).
- `web/build-web.js` copies `src/renderer/` (sub-folders too) into `web-dist/`, adds `mobile/bridge.js` + `mobile/mobile.css`, `manifest.webmanifest`, `sw.js`, icons, and the viewport/iOS meta tags. `pages.yml` publishes it to GitHub Pages: https://ahmedemad-ui.github.io/GIE-Pulse/
- `mobile/build-www.js` does the same for Android.
- **Never** edit `web-dist/` or `mobile/www/` — they are rebuilt every push.
- Anything only for phones goes in `mobile/mobile.css` (under `@media (max-width:760px)` or `html.mobile`). Everything else in `src/renderer/styles.css`.
- New sub-folders in `src/renderer/` (like `fonts/`, `logos/`) are fine: the build scripts copy recursively (`fs.cpSync`).
- CSP is `default-src 'self'`: **no Google Fonts / CDN links**. Fonts and images must be files inside `src/renderer/`.

## 2. Tokens (the last `:root` in styles.css wins)
| Token | Value | Use |
|---|---|---|
| `--night` | `#0E1817` | top band, dark surfaces |
| `--night-txt` / `--night-muted` | `#EEF1E9` / `#93A19C` | text on the band |
| `--paper` | `#F4F2EB` | page background |
| `--card` | `#FFFFFF` | cards |
| `--ink` / `--ink-2` / `--muted` | `#14201E` / `#3F4B48` / `#6E7874` | text |
| `--line` / `--line-2` | `#E5E3DB` / `#D5D3CA` | borders |
| `--accent` (= `--pulse`) | `#C9F26A` | the one sharp accent: primary buttons, active tab, heartbeat line |
| `--calm` / `--work` / `--over` | green / amber / red (+ `-t` text, `-bg` tint) | load status only: Has room · Well loaded / Full · Overloaded |
| fonts | `--sans` Segoe UI Variable · `--num`/`--mono` Bahnschrift · `--ar` Readex Pro / Tahoma | numbers always in `--num` |

Rules: one dominant (night/paper) + one accent (lime). Status colours mean load, nothing else. Arabic text gets `dir="rtl"`, no letter-spacing, line-height ≥ 1.6.

## 3. Page anatomy (every tab)
1. **Band** (`.band`, dark): topbar (brand + version "· by Ahmed Emad", View-as, bell, name, avatar) → glass nav pill (`.nav`, 8 tabs, scrolls sideways when narrow) → titlebar (small line, big title, actions on the right). Heartbeat `.ecg` runs behind at low opacity (≤ .3) — texture, never over text.
2. **Content** (`.content`): pulls up under the band (`margin-top:-56px`), max 1240 px, cards in grids (`.grid g2/g3`), `gap:24px`, **`padding-bottom:180px`** so the floating voice bar never covers the last card.
3. **Floating layer**, fixed: bottom-left = voice bar (Talk to Pulse / Meeting) + Pulse bubble (`.vnudge`) above it; top-right under the header = cheer toast (`.cheer`). **One message at a time**: cheers wait while a nudge, modal, load-guard or check-in spotlight is open.
4. Modes: Time off / Requests use their own band colour (`body.mode-leave`, `mode-extra`) on purpose.

## 4. Components (reuse, don't reinvent)
`.card` (white, radius 16–20, soft shadow) · `.card.float` (cards that overlap the band) · `.btn` / `.btn.dark` / `.btn.light` (lime) / `.btn.ghostlight` (on band) / `.btn.link` · `.seg` + `.seg button.on` (segmented tabs) · `.pill` · `.prio` chips (`prioChip`) · `.trk-row` (task rows) · `.note` · `modal()` for every form · `toast()` for confirmations · `.empty` for empty states (always English + Egyptian Arabic line).

## 5. My project themes (0.9.31+)
- `src/renderer/themes.js` + `body.pj-<key>` blocks in styles.css. Keys: `sea fanni mine metal iot safeai deep hack fin`, picked by `pjKeyOf(project)` from the project/parent name.
- Colours, logos (`logos/<key>.png`) and fonts (`fonts/`, SIL OFL) come **from each competition's own website** — keep them that way when a site rebrands.
- Each theme sets only CSS variables + band background + scene; layout never changes. Scene SVG is capped at 400 px high (`.pjscene svg`) so a tall band never blows it up.
- Light themes (`pj-light`: Fanni, Safe AI) must also recolour header controls (select, bell, back, version).
- Project switcher (`.projnav .seg`) always sits on a frosted panel so it reads over any scene.
- Leaving My project calls `clearProjectTheme()` — the rest of the app stays Pulse green.
- Adding a competition: add a key in `pjKeyOf`, `PJ_META`, `PJ_SCENES`, `PJ_DOT`, a `body.pj-<key>` block, its logo and font. Test both dark and light bands.

## 6. Check before shipping any UI change
- Look at it, don't guess: desktop 1440 px, laptop 1280, phone 390 (Chrome device mode) — **with the voice bar and a Pulse bubble visible**.
- Nothing fixed covers content at the end of the page; nothing over the title or buttons.
- Text contrast AA on every themed band (light and dark).
- `npm run check` passes. New renderer JS file → add it to `index.html` **and** to the `check` script in package.json.
- `prefers-reduced-motion` turns animations off.
- Write what changed in `HANDOFF.md` (version section) — Ahmed works from several AI tools; the handoff is how they stay in sync.

## 7. Building a similar web app elsewhere (portable recipe)
1. Plain HTML/CSS/JS screens in one folder; one stylesheet with tokens on `:root`; no framework needed.
2. Backend = Google Apps Script web app on a Google Sheet (Execute as me, Anyone), every request carries the Google ID token, permissions checked on the server.
3. Same folder → Electron (desktop, auto-update via electron-updater + a public "downloads" repo), Capacitor (Android), and a PWA (GitHub Pages + manifest + service worker) through tiny copy scripts.
4. Release = bump `version` in package.json and push; GitHub Actions builds every platform.
5. Design: dark band + light paper + one lime accent, numbers in a DIN-like face, Egyptian Arabic secondary lines, floating voice/assistant bottom-left, toasts top-right, generous bottom padding.
