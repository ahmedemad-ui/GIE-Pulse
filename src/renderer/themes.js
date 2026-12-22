'use strict';
/* GIE Pulse — "My project" takes the look of the project it shows.
   Each project gets its own world: colours, page texture, card shape, type, and a drawn scene in the top band.
   Styles live in styles.css under body.pj-<key>. */

const PJ_KEYS = ['sea', 'fanni', 'mine', 'metal', 'iot', 'safeai', 'deep', 'hack', 'fin', 'nasa', 'uaeiot', 'uwr', 'pmo'];

function pjKeyOf(pr) {
  if (!pr) return '';
  const par = pr.parent && typeof projectBy === 'function' ? projectBy(pr.parent) : null;
  const n = (String(pr.name || '') + ' ' + String(pr.type || '') + ' ' + String((par && par.name) || '')).toLowerCase();
  if (/sea ?perch/.test(n)) return 'sea';
  if (/fann|mobtak|مبتكر/.test(n)) return 'fanni';
  if (/metal/.test(n)) return 'metal';
  if (/mine ?sweep|ground robotics/.test(n)) return 'mine';
  if (/\bpmo\b/.test(n)) return 'pmo';
  if (/nasa|space apps/.test(n)) return 'nasa';
  if (/\buwr\b|underwater robotics/.test(n)) return 'uwr';
  if (/\buae\b/.test(n) && /\biot\b|internet of things/.test(n)) return 'uaeiot';
  if (/\biot\b|internet of things/.test(n)) return 'iot';
  if (/safe ai/.test(n)) return 'safeai';
  if (/deep ?tech/.test(n)) return 'deep';
  if (/hackathon/.test(n)) return 'hack';
  if (/fintech|fin tech/.test(n)) return 'fin';
  return '';
}

// Colours and motifs taken from each competition's own website (Dec 2026):
// seaperchnorthafrica.org · fannimobtaker.com · landminefree.org · metal-monsters.com · egypt.arabiotai.org
// safeaicup.com · egypt.deeptechmea.org · fintechallenge.org · spaceappschallenge.org · uae.arabiotai.org · uwrchallenges.org
// tag line in the band, top colour for the phone bar, colour of the line under the title; light = light band
const PJ_META = {
  sea: { tag: 'UNDERWATER ROBOTICS CHALLENGE', bar: '#0B3F6B', line: '#62BB46' },
  fanni: { tag: 'أصل الصنعة · ASL EL SAN3A', bar: '#FFF6E6', line: '#EE495E', light: true },
  mine: { tag: 'TOWARDS A LANDMINE-FREE WORLD', bar: '#14292A', line: '#4AC1C1' },
  metal: { tag: 'ROBOT FIGHT LEAGUE · ANCIENT INVASION', bar: '#0B0B0C', line: '#C62121' },
  iot: { tag: 'CONNECTING THE TECH WORLD', bar: '#0B2A8F', line: '#BFE9FF' },
  safeai: { tag: 'GENERATIVE AI IN EDUCATION', bar: '#F7F8F6', line: '#0CBCED', light: true },
  deep: { tag: 'DEEP TECH GEEKS CHALLENGE', bar: '#0D0718', line: '#BC7DFF' },
  hack: { tag: '$ build --ship-it', bar: '#0B0C0B', line: '#4BF08A' },
  fin: { tag: 'DRIVING THE FUTURE OF FINANCE', bar: '#052628', line: '#51F5C3' },
  nasa: { tag: 'NASA INTERNATIONAL SPACE APPS CHALLENGE', bar: '#1B2B85', line: '#E7F434' },
  uaeiot: { tag: 'UAE AI & IoT CHALLENGE · 8TH EDITION', bar: '#0F719A', line: '#19CDD1' },
  uwr: { tag: 'MORE THAN A CHALLENGE…', bar: '#1F1E55', line: '#FFFFFF' },
  pmo: { tag: 'PMO TASKS · KEEP THEM MOVING', bar: '#E9DDC3', line: '#E8590C', light: true }
};

const PJ_STAR = 'M0 -24 L7 -17 L17 -17 L17 -7 L24 0 L17 7 L17 17 L7 17 L0 24 L-7 17 L-17 17 L-17 7 L-24 0 L-17 -7 L-17 -17 L-7 -17 Z';
const PJ_SCENES = {
  sea: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice">
    <g class="rays" fill="#CFF4FF"><polygon points="180,0 260,0 420,360 230,360" opacity=".06"/><polygon points="900,0 980,0 1180,360 980,360" opacity=".07"/><polygon points="1220,0 1260,0 1380,360 1270,360" opacity=".05"/></g>
    <g class="rov" transform="translate(1040 120)">
      <path d="M60 -120 C 64 -80 40 -50 58 -14" fill="none" stroke="#E8FFF9" stroke-width="1.2" stroke-dasharray="3 5" opacity=".55"/>
      <g fill="none" stroke="#F4F7FA" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M0 0 H120 V46 H0 Z"/><path d="M20 0 V46 M100 0 V46"/></g>
      <rect x="44" y="8" width="32" height="18" rx="4" fill="#105388" stroke="#E8FFF9" stroke-width="1.5"/>
      <g fill="#062C4C" stroke="#62BB46" stroke-width="2"><rect x="-22" y="14" width="22" height="16" rx="5"/><rect x="120" y="14" width="22" height="16" rx="5"/><rect x="49" y="46" width="22" height="14" rx="5"/></g>
      <circle cx="60" cy="17" r="3" fill="#62BB46"/>
    </g>
    <g fill="none" stroke="#CFF4FF" stroke-width="1.2" class="bubbles"><circle cx="1012" cy="260" r="4"/><circle cx="1026" cy="280" r="2.5"/><circle cx="1180" cy="270" r="3"/><circle cx="720" cy="300" r="3"/></g>
    <path class="swoosh" d="M-40 330 C 220 250 460 360 760 300 C 1020 250 1180 320 1480 250 L1480 360 L-40 360 Z" fill="#11B5D6" opacity=".55"/>
    <path class="swoosh s2" d="M-40 345 C 260 300 520 372 820 330 C 1080 296 1260 340 1480 300 L1480 360 L-40 360 Z" fill="#62BB46"/>
    <path d="M-40 356 C 300 330 600 372 900 352 C 1160 336 1320 356 1480 340 L1480 360 L-40 360 Z" fill="#0A3A60"/>
  </svg>`,
  fanni: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice">
    <g transform="translate(470 110) scale(.66)">
    <path d="M880 40 C 980 -10 1120 30 1190 20 C 1290 6 1400 60 1420 150 C 1440 240 1370 330 1250 330 C 1150 330 1120 300 1030 320 C 930 342 840 300 830 220 C 822 160 800 80 880 40 Z" fill="#0A6FB3"/>
    <g fill="#0A6FB3"><circle cx="830" cy="60" r="9"/><circle cx="812" cy="96" r="5"/><circle cx="1430" cy="300" r="7"/><path d="M1120 330 l-6 28 l14 -2 Z"/><path d="M960 322 l-10 22 l12 2 Z"/></g>
    <circle cx="1350" cy="70" r="46" fill="#F9C21C"/><circle cx="1350" cy="70" r="46" fill="none" stroke="#1B1B1B" stroke-width="2" stroke-dasharray="4 6" opacity=".25"/>
    <g transform="translate(980 110)" class="spin slower"><path fill="#FFFFFF" d="M-8 -46 H8 L10 -34 L22 -29 L32 -37 L43 -26 L35 -16 L40 -4 L52 -2 V14 L40 16 L35 28 L43 38 L32 49 L22 41 L10 46 L8 58 H-8 L-10 46 L-22 41 L-32 49 L-43 38 L-35 28 L-40 16 L-52 14 V-2 L-40 -4 L-35 -16 L-43 -26 L-32 -37 L-22 -29 L-10 -34 Z" transform="translate(0 -6)"/><circle r="14" fill="#0A6FB3"/></g>
    <g transform="translate(1150 200) rotate(-28)"><rect x="-70" y="-9" width="120" height="18" rx="9" fill="#EE495E"/><path d="M50 -22 a22 22 0 1 1 0 44 l0 -12 a10 10 0 1 0 0 -20 Z" fill="#EE495E"/></g>
    <g transform="translate(880 150)"><path d="M0 -40 C -22 -40 -34 -22 -34 -6 C -34 12 -18 20 -16 36 H16 C 18 20 34 12 34 -6 C 34 -22 22 -40 0 -40 Z" fill="#FFFFFF"/><rect x="-14" y="40" width="28" height="10" rx="3" fill="#F9C21C"/><path d="M-8 30 V8 L0 0 L8 8 V30" fill="none" stroke="#0A6FB3" stroke-width="3"/></g>
    <g fill="#5EBC6B"><path d="M760 300 l8 -20 l8 20 l20 8 l-20 8 l-8 20 l-8 -20 l-20 -8 Z"/></g>
    <g fill="#F9C21C"><path d="M700 60 l6 -14 l6 14 l14 6 l-14 6 l-6 14 l-6 -14 l-14 -6 Z"/></g>
    </g>
  </svg>`,
  mine: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice" fill="none">
    <path d="M-20 300 C 200 270 380 320 600 290 C 820 262 1000 300 1200 280 C 1320 268 1400 276 1460 270 L1460 360 L-20 360 Z" fill="#3B2F22" opacity=".85"/>
    <path d="M-20 330 C 260 300 520 350 800 322 C 1060 298 1260 330 1460 310 L1460 360 L-20 360 Z" fill="#2A2118"/>
    <g stroke="#4AC1C1" stroke-width="1" opacity=".18"><path d="M-20 240 C 160 200 300 260 480 220 C 640 186 760 240 940 206 C 1100 176 1260 216 1460 186"/><path d="M-20 200 C 140 160 280 220 460 180 C 620 140 740 200 920 164"/></g>
    <g transform="translate(1180 170)"><g class="spin"><path d="M0 0 L120 0 A120 120 0 0 0 85 -85 Z" fill="#4AC1C1" opacity=".18"/><path d="M0 0 L120 0" stroke="#4AC1C1" stroke-width="1.5" opacity=".85"/></g></g>
    <g stroke="#4AC1C1" stroke-width="1.2" opacity=".6" transform="translate(1180 170)"><circle r="40"/><circle r="80"/><circle r="120"/><path d="M-140 0 H-50 M50 0 H140 M0 -140 V-50 M0 50 V140"/><circle r="6" fill="#4AC1C1"/></g>
    <g class="mines"><g transform="translate(1110 130)"><circle r="7" fill="#E9C27A"/><circle r="14" stroke="#E9C27A" opacity=".6"/></g><g transform="translate(1250 220)"><circle r="6" fill="#E9C27A"/><circle r="13" stroke="#E9C27A" opacity=".6"/></g></g>
    <g font-family="JetBrains Mono, monospace" font-size="10" fill="#4AC1C1" opacity=".6"><text x="1300" y="300">N 30°02'</text><text x="1300" y="315">E 31°14'</text></g>
  </svg>`,
  metal: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice">
    <defs><pattern id="pjPlate" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect x="6" y="11" width="16" height="5" rx="2.5" fill="#FFFFFF" opacity=".04"/></pattern><radialGradient id="pjGlow"><stop offset="0" stop-color="#C62121" stop-opacity=".55"/><stop offset="1" stop-color="#C62121" stop-opacity="0"/></radialGradient></defs>
    <rect width="1440" height="360" fill="url(#pjPlate)"/>
    <circle cx="1160" cy="170" r="230" fill="url(#pjGlow)"/>
    <g transform="translate(1160 170)"><g class="spin slow"><path fill="#1A1A1C" stroke="#8E8E93" stroke-width="2" d="M0 -110 L18 -96 L36 -104 L46 -86 L66 -86 L70 -66 L88 -58 L84 -38 L100 -24 L90 -6 L102 12 L88 26 L92 46 L72 54 L68 74 L48 76 L38 94 L18 88 L0 102 L-16 88 L-36 96 L-46 78 L-66 76 L-70 56 L-90 48 L-86 28 L-100 14 L-90 -4 L-100 -22 L-84 -36 L-88 -56 L-68 -64 L-64 -84 L-44 -86 L-34 -104 L-16 -96 Z"/><circle r="26" fill="#0B0B0C" stroke="#C62121" stroke-width="4"/><circle r="7" fill="#C62121"/></g></g>
    <g stroke="#FF5A36" stroke-width="2" stroke-linecap="round" class="sparks"><path d="M1040 230 l-40 22"/><path d="M1046 244 l-30 34"/><path d="M1034 222 l-52 6" stroke="#C62121"/><path d="M1050 252 l-12 40" stroke="#FFB27A"/></g>
  </svg><div class="hazard" aria-hidden="true"></div>`,
  iot: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice" fill="none">
    <g stroke="#BFE9FF" stroke-width="1.2" class="ripples" transform="translate(1180 330)"><circle r="60" opacity=".5"/><circle r="120" opacity=".38"/><circle r="180" opacity=".28"/><circle r="240" opacity=".2"/><circle r="300" opacity=".14"/><circle r="360" opacity=".08"/></g>
    <g stroke="#FFFFFF" stroke-width="1.5" opacity=".7"><path d="M1060 110 L1180 70 L1300 120 L1240 200 L1110 190 Z M1180 70 L1240 200 M1060 110 L1240 200"/></g>
    <g class="nodes" fill="#FFFFFF"><circle cx="1060" cy="110" r="6"/><circle cx="1180" cy="70" r="7"/><circle cx="1300" cy="120" r="6"/><circle cx="1240" cy="200" r="8"/><circle cx="1110" cy="190" r="5"/></g>
    <g transform="translate(1240 200)"><rect x="-26" y="-26" width="52" height="52" rx="12" fill="#FFFFFF"/><rect x="-12" y="-12" width="24" height="24" rx="4" fill="#0A6FD0"/></g>
  </svg>`,
  safeai: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice">
    <defs><pattern id="pjStar" width="72" height="72" patternUnits="userSpaceOnUse"><g transform="translate(36 36)"><path d="${PJ_STAR}" fill="none" stroke="#C9D3DC" stroke-width="1.2"/><path d="M-24 0 L0 -24 L24 0 L0 24 Z" fill="none" stroke="#DCE3E9" stroke-width="1"/></g></pattern>
      <linearGradient id="pjArch" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0CBCED"/><stop offset="1" stop-color="#0A65A9"/></linearGradient></defs>
    <rect x="700" width="740" height="360" fill="url(#pjStar)" opacity=".9"/>
    <g transform="translate(-170 0)"><path d="M1020 360 V170 C 1020 100 1090 60 1160 30 C 1230 60 1300 100 1300 170 V360 Z" fill="url(#pjArch)"/>
    <path d="M1060 360 V180 C 1060 128 1110 96 1160 74 C 1210 96 1260 128 1260 180 V360" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".55"/>
    <g transform="translate(1160 200)" class="spin slower"><path d="${PJ_STAR}" transform="scale(2.2)" fill="none" stroke="#FFFFFF" stroke-width=".9"/></g>
    <circle cx="1160" cy="200" r="16" fill="#FFFFFF"/><circle cx="1160" cy="200" r="7" fill="#0A65A9"/></g>
  </svg>`,
  deep: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice" fill="none">
    <defs><radialGradient id="pjPurp"><stop offset="0" stop-color="#8400FF" stop-opacity=".5"/><stop offset="1" stop-color="#8400FF" stop-opacity="0"/></radialGradient></defs>
    <circle cx="1150" cy="175" r="260" fill="url(#pjPurp)"/>
    <g fill="#E9D9FF" opacity=".7"><circle cx="880" cy="90" r="1.3"/><circle cx="1360" cy="300" r="1"/><circle cx="1400" cy="60" r="1"/><circle cx="960" cy="290" r="1"/></g>
    <g transform="translate(1150 175)" stroke="#BC7DFF" stroke-width="1.4"><ellipse rx="150" ry="44" opacity=".7"/><ellipse rx="150" ry="44" transform="rotate(60)" opacity=".7"/><ellipse rx="150" ry="44" transform="rotate(-60)" opacity=".7"/><circle r="13" fill="#8400FF" stroke="#E9D9FF"/><g class="spin"><circle cx="150" cy="0" r="5" fill="#FFFFFF" stroke="none"/></g></g>
  </svg>`,
  hack: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice" font-family="JetBrains Mono, monospace">
    <g fill="#4BF08A" opacity=".16" font-size="13"><text x="900" y="70">const team = await build(idea);</text><text x="900" y="96">if (!team.slept) ship(team.demo);</text><text x="900" y="122">// 36:00:00 left</text><text x="900" y="148">git push origin final-final-v3</text><text x="900" y="174">npm run pitch</text></g>
    <text x="1210" y="300" fill="none" stroke="#4BF08A" stroke-width="1.5" font-size="190" opacity=".5">{ }</text>
    <rect class="caret" x="1096" y="160" width="10" height="18" fill="#4BF08A"/>
  </svg>`,
  fin: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice" fill="none">
    <g fill="#51F5C3" class="dots">${Array.from({ length: 9 }, (_, r) => Array.from({ length: 34 }, (_, c) => { const x = 760 + c * 20; const y = 150 + r * 22 + Math.sin(c / 4 + r / 2) * 26; return `<circle cx="${x}" cy="${y.toFixed(1)}" r="${(1.6 - r * 0.12).toFixed(2)}" opacity="${(0.75 - r * 0.07).toFixed(2)}"/>`; }).join('')).join('')}</g>
    <g stroke-width="2"><g stroke="#28C990"><path d="M1060 200 V120"/><rect x="1052" y="140" width="16" height="45" fill="#28C990"/><path d="M1240 150 V70"/><rect x="1232" y="90" width="16" height="40" fill="#28C990"/></g><g stroke="#9FB8B2"><path d="M1120 180 V110"/><rect x="1112" y="125" width="16" height="40" fill="#9FB8B2"/></g><g stroke="#51F5C3"><path d="M1180 170 V100"/><rect x="1172" y="115" width="16" height="35" fill="#51F5C3"/></g></g>
    <path class="trend" d="M980 230 C 1040 210 1080 190 1120 175 C 1170 158 1200 150 1250 110 C 1300 80 1360 84 1420 50" stroke="#51F5C3" stroke-width="2.5"/>
  </svg>`,
  nasa: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice" fill="none">
    <defs><radialGradient id="pjEarth" cx=".38" cy=".34" r=".75"><stop offset="0" stop-color="#2491FF"/><stop offset=".6" stop-color="#0050D8"/><stop offset="1" stop-color="#1B2B85"/></radialGradient></defs>
    <g fill="#FFFFFF" class="stars">${Array.from({ length: 46 }, (_, i) => `<circle cx="${(620 + (i * 173) % 820)}" cy="${(14 + (i * 97) % 330)}" r="${i % 7 === 0 ? 1.6 : 0.9}" opacity="${0.25 + (i % 5) * 0.1}"/>`).join('')}</g>
    <g class="orbit" stroke="#2491FF" stroke-width="1.2" opacity=".7"><ellipse cx="1180" cy="190" rx="250" ry="70" transform="rotate(-14 1180 190)" stroke-dasharray="2 7"/><ellipse cx="1180" cy="190" rx="200" ry="150" transform="rotate(32 1180 190)" opacity=".45"/></g>
    <circle cx="1180" cy="190" r="118" fill="url(#pjEarth)"/>
    <g stroke="#FFFFFF" stroke-width="1" opacity=".22"><ellipse cx="1180" cy="190" rx="118" ry="40"/><ellipse cx="1180" cy="190" rx="118" ry="84"/><ellipse cx="1180" cy="190" rx="44" ry="118"/><ellipse cx="1180" cy="190" rx="88" ry="118"/></g>
    <g fill="#E52207" class="nodes"><circle cx="1130" cy="140" r="4.5"/><circle cx="1212" cy="168" r="4"/><circle cx="1160" cy="222" r="5"/><circle cx="1240" cy="236" r="3.5"/><circle cx="1098" cy="200" r="3.5"/><circle cx="1262" cy="130" r="3"/></g>
    <g transform="translate(1412 112) rotate(-14)"><rect x="-9" y="-6" width="18" height="12" rx="2" fill="#E7F434"/><rect x="-34" y="-3" width="20" height="6" fill="#FFFFFF" opacity=".85"/><rect x="14" y="-3" width="20" height="6" fill="#FFFFFF" opacity=".85"/></g>
    <g fill="#E7F434"><path d="M900 70 l4 -10 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 Z"/><path d="M1000 300 l3 -7 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 Z" opacity=".8"/></g>
  </svg>`,
  uaeiot: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice" fill="none">
    <g fill="#19CDD1" class="dots" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="14">${Array.from({ length: 22 }, (_, c) => Array.from({ length: 13 }, (_, r) => `<text x="${700 + c * 34}" y="${22 + r * 27}" opacity="${(0.08 + ((c * 7 + r * 3) % 9) * 0.035).toFixed(2)}">${(c * 5 + r * 3) % 3 ? '1' : '0'}</text>`).join('')).join('')}</g>
    <path d="M940 360 C 1040 300 1320 300 1440 340 L1440 360 Z" fill="#0EAFC8" opacity=".35"/>
    <g transform="translate(1250 170) scale(.7)"><path fill-rule="evenodd" d="M0 -128 C 96 -128 150 -62 150 8 C 150 82 92 130 0 130 C -92 130 -150 82 -150 8 C -150 -62 -96 -128 0 -128 Z M0 -60 C 52 -60 74 -30 74 6 C 74 44 46 66 0 66 C -46 66 -74 44 -74 6 C -74 -30 -52 -60 0 -60 Z" fill="#19CDD1" fill-opacity=".14" stroke="#FFFFFF" stroke-width="2.2"/>
      <g stroke="#FFFFFF" stroke-width="1.1" opacity=".5"><path d="M-128 -30 C -80 -54 -40 -20 0 -40 C 40 -60 86 -24 128 -44"/><path d="M-140 40 C -96 18 -56 56 -10 34 C 34 12 90 52 140 30"/><path d="M-96 96 C -50 76 -10 104 30 88 C 64 74 92 92 112 84"/></g></g>
    <path d="M1150 276 C 1200 268 1300 268 1350 276" stroke="#19CDD1" stroke-width="2"/>
  </svg>`,
  // PMO Tasks: a living Kanban wall — a note travels To do → Doing → Done, gets a ✓ stamp, confetti and DONE +1; jokes float over it (pmoWords)
  pmo: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice" fill="none"><text x="770" y="30" fill="#5C4A2A" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="12" font-weight="700" letter-spacing="3">TO DO</text><line x1="760" y1="42" x2="955" y2="42" stroke="#5C4A2A" stroke-width="1.5" opacity=".35"/><text x="990" y="30" fill="#5C4A2A" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="12" font-weight="700" letter-spacing="3">DOING</text><line x1="980" y1="42" x2="1175" y2="42" stroke="#5C4A2A" stroke-width="1.5" opacity=".35"/><text x="1210" y="30" fill="#5C4A2A" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="12" font-weight="700" letter-spacing="3">DONE</text><line x1="1200" y1="42" x2="1395" y2="42" stroke="#5C4A2A" stroke-width="1.5" opacity=".35"/><g class="kn-dot" fill="#5C4A2A"><circle cx="1068" cy="26" r="2"/><circle cx="1076" cy="26" r="2"/><circle cx="1084" cy="26" r="2"/></g><g class="kn-idle" style="animation-delay:-1s"><g transform="translate(776 150) rotate(2)"><rect width="150" height="72" rx="4" fill="#000" opacity=".08" transform="translate(4 5)"/><rect width="150" height="72" rx="4" fill="#8CE99A"/><rect x="14" y="16" width="90" height="7" rx="3" fill="#2B2B2B" opacity=".32"/><rect x="14" y="31" width="60" height="7" rx="3" fill="#2B2B2B" opacity=".18"/><circle cx="75" cy="-1" r="5" fill="#C92A2A"/></g></g><g class="kn-idle" style="animation-delay:-2s"><g transform="translate(770 250) rotate(-2)"><rect width="150" height="72" rx="4" fill="#000" opacity=".08" transform="translate(4 5)"/><rect width="150" height="72" rx="4" fill="#74C0FC"/><rect x="14" y="16" width="110" height="7" rx="3" fill="#2B2B2B" opacity=".32"/><rect x="14" y="31" width="70" height="7" rx="3" fill="#2B2B2B" opacity=".18"/><circle cx="75" cy="-1" r="5" fill="#C92A2A"/></g></g><g class="kn-idle" style="animation-delay:-0.5s"><g transform="translate(996 150) rotate(3)"><rect width="150" height="72" rx="4" fill="#000" opacity=".08" transform="translate(4 5)"/><rect width="150" height="72" rx="4" fill="#FFA8A8"/><rect x="14" y="16" width="100" height="7" rx="3" fill="#2B2B2B" opacity=".32"/><rect x="14" y="31" width="50" height="7" rx="3" fill="#2B2B2B" opacity=".18"/><circle cx="75" cy="-1" r="5" fill="#C92A2A"/></g></g><g class="kn-idle" style="animation-delay:-1.7s"><g transform="translate(990 250) rotate(-1)"><rect width="150" height="72" rx="4" fill="#000" opacity=".08" transform="translate(4 5)"/><rect width="150" height="72" rx="4" fill="#FFD43B"/><rect x="14" y="16" width="80" height="7" rx="3" fill="#2B2B2B" opacity=".32"/><rect x="14" y="31" width="90" height="7" rx="3" fill="#2B2B2B" opacity=".18"/><circle cx="75" cy="-1" r="5" fill="#C92A2A"/></g></g><g class="kn-idle" style="animation-delay:-0.8s"><g transform="translate(1216 230) rotate(-2)"><rect width="150" height="72" rx="4" fill="#000" opacity=".08" transform="translate(4 5)"/><rect width="150" height="72" rx="4" fill="#B197FC"/><rect x="14" y="16" width="100" height="7" rx="3" fill="#2B2B2B" opacity=".32"/><rect x="14" y="31" width="60" height="7" rx="3" fill="#2B2B2B" opacity=".18"/><path d="M118 50 l7 7 l13 -15" stroke="#2B8A3E" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="75" cy="-1" r="5" fill="#C92A2A"/></g></g><g class="kn-move"><g class="" style="animation-delay:0s"><g transform="translate(776 56) rotate(-3)"><rect width="150" height="72" rx="4" fill="#000" opacity=".08" transform="translate(4 5)"/><rect width="150" height="72" rx="4" fill="#FFD43B"/><rect x="14" y="16" width="104" height="7" rx="3" fill="#2B2B2B" opacity=".32"/><rect x="14" y="31" width="66" height="7" rx="3" fill="#2B2B2B" opacity=".18"/><circle cx="75" cy="-1" r="5" fill="#C92A2A"/></g></g></g><g class="kn-stamp"><circle cx="1365" cy="105" r="17" fill="#2B8A3E"/><path d="M1357 105 l6 6 l10 -12" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></g><g class="kn-conf"><rect x="1290" y="150" width="7" height="12" rx="2" fill="#FF6B6B" style="--dx:90px;--dy:-30px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#4DABF7" style="--dx:83px;--dy:-3px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#51CF66" style="--dx:64px;--dy:19px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#FCC419" style="--dx:34px;--dy:35px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#CC5DE8" style="--dx:0px;--dy:40px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#FF922B" style="--dx:-34px;--dy:35px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#20C997" style="--dx:-64px;--dy:19px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#748FFC" style="--dx:-83px;--dy:-3px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#F06595" style="--dx:-90px;--dy:-30px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#94D82D" style="--dx:-83px;--dy:-57px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#FF6B6B" style="--dx:-64px;--dy:-79px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#4DABF7" style="--dx:-34px;--dy:-95px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#51CF66" style="--dx:0px;--dy:-100px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#FCC419" style="--dx:34px;--dy:-95px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#CC5DE8" style="--dx:64px;--dy:-79px"/><rect x="1290" y="150" width="7" height="12" rx="2" fill="#FF922B" style="--dx:83px;--dy:-57px"/></g><g class="kn-badge"><rect x="1222" y="318" width="96" height="26" rx="13" fill="#2B8A3E"/><text x="1270" y="336" text-anchor="middle" fill="#fff" font-family="Inter,system-ui,sans-serif" font-size="12" font-weight="800">DONE +1</text></g></svg>`,
  uwr: `<svg viewBox="0 0 1440 360" preserveAspectRatio="xMaxYMid slice" fill="none">
    <g class="rays" fill="#FFFFFF"><polygon points="840,0 900,0 1060,360 900,360" opacity=".05"/><polygon points="1180,0 1220,0 1340,360 1250,360" opacity=".06"/></g>
    <path class="trend" d="M760 150 C 820 70 880 70 920 150 C 960 230 1020 230 1060 150 C 1100 70 1160 70 1200 150 C 1240 230 1300 230 1340 150 C 1370 96 1410 90 1440 110" stroke="#FFFFFF" stroke-width="2.2" opacity=".85"/>
    <g fill="#1F1E55" stroke="#FFFFFF" stroke-width="2.2" class="nodes"><circle cx="890" cy="96" r="7"/><circle cx="1030" cy="206" r="7"/><circle cx="1170" cy="96" r="7"/><circle cx="1310" cy="206" r="7"/></g>
    <g transform="translate(1000 268)"><g class="sub"><path d="M0 0 H150 C 172 0 182 10 182 16 C 182 22 172 32 150 32 H0 C -10 32 -14 24 -14 16 C -14 8 -10 0 0 0 Z" fill="#E8EAF6"/><rect x="40" y="4" width="34" height="24" rx="4" fill="#3533A4"/><path d="M-14 16 L-34 2 V30 Z" fill="#CC3366"/><circle cx="168" cy="16" r="5" fill="#1F1E55"/></g></g>
    <g fill="none" stroke="#FFFFFF" stroke-width="1.2" class="bubbles" opacity=".7"><circle cx="1196" cy="250" r="4"/><circle cx="1210" cy="232" r="2.5"/><circle cx="1224" cy="214" r="3"/></g>
    <g fill="#3533A4"><path d="M720 360 C 730 320 748 300 760 330 C 770 300 790 290 792 330 C 800 310 816 316 812 360 Z"/><path d="M1330 360 C 1336 310 1356 286 1370 320 C 1380 296 1402 292 1406 326 C 1416 306 1436 312 1440 360 Z"/></g>
    <path d="M-40 352 C 300 330 700 372 1060 346 C 1260 332 1380 350 1480 340 L1480 360 L-40 360 Z" fill="#14133F"/>
  </svg>`
};

// PMO Tasks: light-hearted lines from the team floating over the Kanban wall, one after another (Ahmed, 22 Dec: "جمل هزار").
const PMO_WORDS = ['يا جدعان نفسي أنام 😴', 'تعبت والله 😮‍💨', 'تاسك كمان وأروّح… وعد', 'مين اللي فتح تاسكات تاني؟! 😂', 'القهوة التالتة النهارده ☕', 'الديدلاين بكرة… إحنا بخير 🙂', 'هو إحنا مش كنا قفلناها؟ 🤔', 'محدش يكلمني غير لما أخلّص 🎧', 'Check out إمتى يا رب؟ 🙏', 'إحنا التيم اللي بيخلّص 💪'];
let PMO_WORDS_T = null;
function pmoWords(sc) {
  clearInterval(PMO_WORDS_T);
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div'); box.className = 'pmo-words'; sc.appendChild(box);
  const spots = [[30, 40], [36, 54], [27, 47]]; // right %, top % — kept left of the buttons and clear of the nav
  let i = Math.floor(Math.random() * PMO_WORDS.length);
  const tick = () => {
    if (!document.body.classList.contains('pj-pmo') || !box.isConnected) { clearInterval(PMO_WORDS_T); return; }
    const w = document.createElement('span'); const sp = spots[i % spots.length];
    w.textContent = PMO_WORDS[i % PMO_WORDS.length]; w.style.right = sp[0] + '%'; w.style.top = sp[1] + '%';
    box.appendChild(w); setTimeout(() => w.remove(), 4200); i++; // one line on screen at a time
  };
  tick(); PMO_WORDS_T = setInterval(tick, 4500);
}

// one brand colour per competition, used as a small dot next to the project name across the app
const PJ_DOT = { sea: '#11B5D6', fanni: '#EE495E', mine: '#12909C', metal: '#C62121', iot: '#2B4BDB', safeai: '#0A65A9', deep: '#8400FF', hack: '#1B1D1B', fin: '#009E5F', nasa: '#0050D8', uaeiot: '#0EAFC8', uwr: '#3533A4', pmo: '#E8590C' };
function pjDot(projectId) {
  const pr = typeof projectBy === 'function' ? projectBy(projectId) : null; const k = pjKeyOf(pr);
  return k ? `<i class="pjdot" style="background:${PJ_DOT[k]}" aria-hidden="true"></i>` : '';
}

function clearProjectTheme() {
  const b = document.body;
  if (!b.classList.contains('pj')) return;
  b.classList.remove('pj', 'pj-light', ...PJ_KEYS.map((k) => 'pj-' + k));
  const sc = document.querySelector('.band .pjscene'); if (sc) sc.remove();
  const tg = document.querySelector('.titlebar .pjhead'); if (tg) tg.remove();
}

function applyProjectTheme(pr) {
  const key = pjKeyOf(pr);
  const b = document.body; const band = document.querySelector('.band');
  const was = PJ_KEYS.find((k) => b.classList.contains('pj-' + k)) || '';
  if (!key || !band) { clearProjectTheme(); return; }
  if (was !== key) {
    b.classList.remove(...PJ_KEYS.map((k) => 'pj-' + k));
    b.classList.add('pj', 'pj-' + key); b.classList.toggle('pj-light', !!PJ_META[key].light);
    let sc = band.querySelector('.pjscene');
    if (!sc) { sc = document.createElement('div'); sc.className = 'pjscene'; sc.setAttribute('aria-hidden', 'true'); band.insertBefore(sc, band.firstChild); }
    sc.innerHTML = PJ_SCENES[key];
    if (key === 'pmo') pmoWords(sc);
    // a short entrance so the switch is felt
    b.classList.remove('pj-enter'); void b.offsetWidth; b.classList.add('pj-enter');
    clearTimeout(applyProjectTheme.t); applyProjectTheme.t = setTimeout(() => b.classList.remove('pj-enter'), 900);
  }
  if (key === 'pmo' && !band.dataset.pmoMove) { // the planning board follows the pointer a little
    band.dataset.pmoMove = '1';
    band.addEventListener('pointermove', (e) => { if (!document.body.classList.contains('pj-pmo')) return; const r = band.getBoundingClientRect(); band.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3)); band.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3)); });
    band.addEventListener('pointerleave', () => { band.style.setProperty('--px', 0); band.style.setProperty('--py', 0); });
  }
  const m = PJ_META[key];
  const tb = document.querySelector('#titlebar > div');
  if (tb && !tb.querySelector('.pjtag')) tb.insertAdjacentHTML('afterbegin', `<div class="pjhead">${!['hack', 'pmo'].includes(key) ? `<img class="pjlogo" src="logos/${key}.png" alt="">` : ''}<span class="pjtag">${esc(m.tag)}</span></div>`);
  const ecg = document.getElementById('bandEcg'); if (ecg) ecg.setAttribute('stroke', m.line);
  const mk = document.getElementById('markFill'); if (mk) mk.setAttribute('fill', m.line);
  const tm = document.querySelector('meta[name="theme-color"]'); if (tm) tm.setAttribute('content', m.bar);
}
