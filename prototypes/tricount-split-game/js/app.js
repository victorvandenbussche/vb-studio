// Presentation: screens, drag and drop, animation. Rules live in logic.js.
import { CAMPAIGN } from './config.js';
import { api, isDemo, EMAIL_RE } from './api.js';
import * as G from './logic.js';

const app = document.getElementById('app');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SAVE_KEY = 'splitgame:progress:' + CAMPAIGN.id;
const euro = G.euro;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- state + saving ---------------- */

function blankLevels() {
  return {
    l1: { placed: {}, mistakes: 0, last: null },
    l2: { plan: [], event: false, adjustments: 0 },
    l3: { transfers: [], from: null, pending: null },
    l4: { state: JSON.parse(JSON.stringify(G.L4_START)), step: 0, picked: null, choices: [] },
  };
}
function fresh() {
  return { v: 1, screen: 'landing', sessionId: null, attemptsLeft: null, alreadyRewarded: false, campaignOpen: true,
    level: 0, scores: {}, moves: {}, l: blankLevels(), done: null, result: null, tracked: {} };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    return s && s.v === 1 ? s : null;
  } catch { return null; }
}
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch { /* private mode: fine */ } }

let S = load() || fresh();
// A game in progress needs a session. Without one, start over.
if (S.screen !== 'landing' && S.screen !== 'register' && !S.sessionId) S = fresh();

function trackOnce(event) {
  if (S.tracked[event]) return;
  S.tracked[event] = true; save();
  api.track(event);
}

/* ---------------- rendering ---------------- */

let lastKey = '';
const prevBars = {};

function render() {
  const key = S.screen + ':' + S.level;
  const entering = key !== lastKey;
  lastKey = key;
  const el = document.createElement('div');
  el.className = 'screen' + (entering ? ' enter' : '');
  const fn = SCREENS[S.screen] || SCREENS.landing;
  const scrollY = window.scrollY;
  fn(el);
  app.replaceChildren(el);
  if (entering) {
    window.scrollTo(0, 0);
    el.querySelector('[tabindex="-1"]')?.focus({ preventScroll: true });
    countUp(el);
  } else {
    window.scrollTo(0, scrollY);
  }
  animateBars(el);
  drawLines();
}
function go(screen) { S.screen = screen; save(); render(); }

function animateBars(root) {
  root.querySelectorAll('[data-bar]').forEach((el) => {
    const k = el.dataset.bar, to = +el.dataset.w;
    const from = prevBars[k] ?? (reduced ? to : 0);
    el.style.width = from + '%';
    prevBars[k] = to;
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.width = to + '%'; }));
  });
}
function countUp(root) {
  root.querySelectorAll('[data-count]').forEach((el) => {
    const to = +el.dataset.count;
    if (reduced) { el.textContent = to; return; }
    const t0 = performance.now(), d = 1000;
    (function f(t) {
      const k = Math.min(1, (t - t0) / d);
      el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(f);
    })(t0);
  });
}

let toastTimer;
function toast(msg, kind = '') {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, 2600);
}
function floatText(text, pt) {
  if (!pt || reduced) return;
  const d = document.createElement('div');
  d.className = 'floatxp'; d.textContent = text;
  d.style.left = pt.x - 24 + 'px'; d.style.top = pt.y - 24 + 'px';
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 1000);
}
function confetti(n = 160) {
  if (reduced) return;
  const c = document.getElementById('confetti'), ctx = c.getContext('2d');
  const dpr = devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr; ctx.scale(dpr, dpr);
  const colors = ['#2F6BFF', '#16181D', '#11A05A', '#FF8A3D', '#A9C0FF', '#FFD166'];
  const ps = Array.from({ length: n }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 240, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 15 - 4,
    r: Math.random() * 7 + 5, c: colors[(Math.random() * colors.length) | 0], a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3,
  }));
  const t0 = performance.now();
  (function frame(t) {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of ps) {
      p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c;
      ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
    }
    if (t - t0 < 3200) requestAnimationFrame(frame); else ctx.clearRect(0, 0, innerWidth, innerHeight);
  })(t0);
}

/* ---------------- drag, tap and keyboard placing ---------------- */
// Cards: [data-card]. Drop targets: [data-zone].
// click: 'select' = tap a card, then tap a zone (also keyboard)
//        'direct' = tapping a card places it right away
//        'none'   = drag only (the level gives its own buttons)
function pickPlace(root, { onPlace, click = 'select' }) {
  let selected = null, suppress = false;
  const clear = () => {
    selected = null; root.classList.remove('picking');
    root.querySelectorAll('[data-card][aria-pressed="true"]').forEach((c) => c.setAttribute('aria-pressed', 'false'));
  };
  const centre = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  root.addEventListener('click', (e) => {
    if (suppress) { suppress = false; return; }
    if (e.target.closest('[data-remove],[data-act],[data-choice]')) return;
    const card = e.target.closest('[data-card]');
    if (card) {
      if (click === 'direct') { onPlace(card.dataset.card, null, centre(card), 'click'); return; }
      if (click !== 'select') return;
      const same = selected === card.dataset.card;
      clear();
      if (!same) { selected = card.dataset.card; card.setAttribute('aria-pressed', 'true'); root.classList.add('picking'); }
      return;
    }
    const zone = e.target.closest('[data-zone]');
    if (zone && selected) { const id = selected; clear(); onPlace(id, zone.dataset.zone, centre(zone), 'click'); }
  });
  root.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-zone][role="button"]')) { e.preventDefault(); e.target.click(); }
    if (e.key === 'Escape') clear();
  });
  root.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('[data-card]');
    if (!card || e.button !== 0) return;
    const sx = e.clientX, sy = e.clientY, rect = card.getBoundingClientRect();
    const ox = sx - rect.left, oy = sy - rect.top;
    let ghost = null, over = null;
    const move = (ev) => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 7) return;
        clear();
        ghost = card.cloneNode(true);
        ghost.classList.add('drag-ghost'); ghost.removeAttribute('data-card');
        ghost.style.width = rect.width + 'px'; ghost.style.margin = '0';
        document.body.appendChild(ghost);
        card.classList.add('dragging');
      }
      ev.preventDefault();
      ghost.style.left = ev.clientX - ox + 'px'; ghost.style.top = ev.clientY - oy + 'px';
      const z = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-zone]');
      const target = z && root.contains(z) ? z : null;
      if (target !== over) { over?.classList.remove('over'); target?.classList.add('over'); over = target; }
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (!ghost) return;
      ghost.remove(); card.classList.remove('dragging'); over?.classList.remove('over');
      suppress = true; setTimeout(() => { suppress = false; }, 0);
      if (over && ev.type === 'pointerup') onPlace(card.dataset.card, over.dataset.zone, { x: ev.clientX, y: ev.clientY }, 'drag');
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });
}

function shakeCard(id) {
  const c = app.querySelector(`[data-card="${id}"]`);
  if (!c) return;
  c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
}

/* ---------------- shared pieces ---------------- */

const brand = () => `<span class="brand" aria-label="tricount by bunq">tricount <small>by bunq</small></span>`;

const avatar = (p, size = '') => `<span class="avatar" style="background:${G.PEOPLE[p].color}${size}" aria-hidden="true">${G.PEOPLE[p].name[0]}</span>`;

function hud() {
  const steps = G.LEVELS.map((L, i) => {
    const done = S.scores[L.key] != null;
    const cur = !done && i === S.level && S.screen === 'level';
    return `<div class="step ${done ? 'done' : ''}" aria-hidden="true"><i style="width:${cur ? 40 : done ? 100 : 0}%"></i></div>`;
  }).join('');
  const xp = G.totalScore(S.scores);
  const doneCount = Object.keys(S.scores).length;
  return `<header class="hud">${brand()}
    <div class="steps" role="progressbar" aria-label="Levels completed" aria-valuemin="0" aria-valuemax="4" aria-valuenow="${doneCount}">${steps}</div>
    <span class="xp" aria-label="Score ${xp} points">★ ${xp} pts</span></header>`;
}
function levelHead(L, goal) {
  return `<div class="level-head"><div><p class="eyebrow">Level ${L.n} of 4 · ${L.verb}</p><h2 tabindex="-1">${L.title}</h2></div>
    <p class="goal"><span aria-hidden="true">🎯</span><span>${goal}</span></p></div>`;
}
function finishLevel(key, score, lines, badge, moves) {
  S.scores[key] = score;
  S.moves[key] = moves;
  const L = G.LEVELS.find((x) => x.key === key);
  S.done = { n: L.n, title: L.title, score, lines, badge };
  trackOnce('level_' + L.n + '_complete');
  go('levelDone');
}

/* ---------------- hero art (all drawn here, no outside images) ---------------- */

const ART = {
  receipt: `<svg viewBox="0 0 200 260"><defs><linearGradient id="rp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#EFE8D6"/></linearGradient></defs>
    <path d="M20 10h160v228l-13.3 12-13.3-12-13.4 12-13.3-12-13.4 12-13.3-12-13.3 12-13.4-12-13.3 12-13.4-12-13.3 12-13.3-12z" fill="url(#rp)"/>
    <text x="100" y="44" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="20" fill="#1A1F3D">DINNER × 4</text>
    <g fill="#C9C2AE"><rect x="38" y="64" width="80" height="8" rx="4"/><rect x="38" y="86" width="64" height="8" rx="4"/><rect x="38" y="108" width="90" height="8" rx="4"/><rect x="38" y="130" width="54" height="8" rx="4"/></g>
    <g fill="#1A1F3D" font-family="DM Sans" font-weight="700" font-size="13" text-anchor="end"><text x="164" y="72">€24</text><text x="164" y="94">€15</text><text x="164" y="116">€19</text><text x="164" y="138">€28</text></g>
    <line x1="36" y1="158" x2="166" y2="158" stroke="#C9C2AE" stroke-width="3" stroke-dasharray="6 6"/>
    <g><circle cx="58" cy="194" r="15" fill="#4F7BFF"/><circle cx="86" cy="194" r="15" fill="#A374FF"/><circle cx="114" cy="194" r="15" fill="#FF8A3D"/><circle cx="142" cy="194" r="15" fill="#22D3A6"/></g>
    <text x="100" y="228" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="15" fill="#2B55F0">÷ 4 = ?</text></svg>`,
  coin: `<svg viewBox="0 0 100 100"><defs><radialGradient id="cg" cx="35%" cy="30%"><stop offset="0" stop-color="#FFF1C2"/><stop offset=".55" stop-color="#FFC93D"/><stop offset="1" stop-color="#E09200"/></radialGradient></defs>
    <ellipse cx="50" cy="57" rx="44" ry="40" fill="#B06A00"/><ellipse cx="50" cy="50" rx="44" ry="40" fill="url(#cg)"/>
    <ellipse cx="50" cy="50" rx="33" ry="30" fill="none" stroke="#E8A200" stroke-width="3"/>
    <text x="50" y="65" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="42" fill="#A35D00">€</text></svg>`,
  card: `<svg viewBox="0 0 160 104"><defs><linearGradient id="cc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6C8DFF"/><stop offset=".6" stop-color="#7B4DFF"/><stop offset="1" stop-color="#3A1FA8"/></linearGradient></defs>
    <rect x="2" y="2" width="156" height="100" rx="14" fill="url(#cc)"/><rect x="18" y="30" width="28" height="22" rx="5" fill="#FFD166"/>
    <circle cx="122" cy="76" r="12" fill="#FF8A3D" opacity=".9"/><circle cx="138" cy="76" r="12" fill="#FFD166" opacity=".85"/>
    <g fill="#fff" opacity=".7"><rect x="18" y="70" width="22" height="6" rx="3"/><rect x="46" y="70" width="22" height="6" rx="3"/><rect x="74" y="70" width="22" height="6" rx="3"/></g></svg>`,
  suitcase: `<svg viewBox="0 0 120 130"><rect x="40" y="6" width="40" height="22" rx="10" fill="none" stroke="#9A3F00" stroke-width="7"/>
    <rect x="8" y="24" width="104" height="96" rx="20" fill="#FF8A3D"/><rect x="8" y="24" width="104" height="96" rx="20" fill="url(#sg)"/>
    <defs><linearGradient id="sg" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    <rect x="30" y="24" width="10" height="96" fill="#D9601A"/><rect x="80" y="24" width="10" height="96" fill="#D9601A"/>
    <circle cx="28" cy="124" r="6" fill="#2A2F55"/><circle cx="92" cy="124" r="6" fill="#2A2F55"/></svg>`,
  pizza: `<svg viewBox="0 0 120 120"><path d="M14 22 Q60 2 106 22 L60 112 Z" fill="#FFC85C"/><path d="M14 22 Q60 2 106 22 L100 34 Q60 16 20 34 Z" fill="#D9892B"/>
    <circle cx="48" cy="46" r="9" fill="#E8453C"/><circle cx="72" cy="52" r="8" fill="#E8453C"/><circle cx="60" cy="78" r="7" fill="#E8453C"/><circle cx="62" cy="38" r="3" fill="#3BA55C"/><circle cx="52" cy="64" r="3" fill="#3BA55C"/></svg>`,
  drink: `<svg viewBox="0 0 80 120"><path d="M8 14h64L44 62v38h16v8H20v-8h16V62z" fill="#A374FF" opacity=".95"/><path d="M14 20h52L40 50z" fill="#FF8A3D"/>
    <circle cx="58" cy="16" r="10" fill="#22D3A6"/><rect x="50" y="2" width="4" height="40" rx="2" transform="rotate(25 52 22)" fill="#fff"/></svg>`,
};

/* ---------------- screens ---------------- */

const SCREENS = {
  landing(el) {
    el.innerHTML = `
      <header class="topbar">${brand()}<button class="btn dark small" data-act="play">Play the game</button></header>
      <section class="hero-full bleed">
        <div class="stage" aria-hidden="true">
          <div class="obj o2" style="--r:-12deg">${ART.coin}</div>
          <div class="obj o3" style="--r:14deg">${ART.pizza}</div>
          <div class="obj o5" style="--r:-8deg">${ART.suitcase}</div>
          <div class="obj o4" style="--r:-10deg">${ART.card}</div>
          <div class="obj o6" style="--r:8deg">${ART.drink}</div>
          <div class="obj o1" style="--r:4deg">${ART.receipt}</div>
          <div class="bubble b1">You owe me €12!</div>
          <div class="bubble b2">All settled</div>
        </div>
        <div class="hero-inner">
          <h1 class="mega" tabindex="-1">Think you can split it?</h1>
          <p class="lead">Four challenges. Unexpected situations. One mission: prove you've got what it takes.</p>
          <button class="btn" data-act="play">Play the game</button>
          <p class="micro">Only takes a few minutes.</p>
        </div>
      </section>
      <section class="how">
        <div>
          <h2>Four challenges. One reward.</h2>
          <p class="lead">Money, friends and unexpected situations. Let's see how well you handle them.</p>
          <button class="btn dark" data-act="play">Start playing</button>
        </div>
        <ol>${[
          'Sort a messy dinner bill between four friends.',
          'Plan a weekend trip without blowing the budget.',
          'Settle the group with as few payments as possible.',
          'Keep the trip fair when surprise costs show up.',
        ].map((t, i) => `<li><span class="n">${i + 1}.</span><div><h3>${G.LEVELS[i].title}</h3><p>${t}</p></div></li>`).join('')}</ol>
      </section>
      <p class="footnote">Student concept project for a course. Not made by, or affiliated with, Tricount or bunq.</p>`;
    trackOnce('landing_visit');
    el.querySelectorAll('[data-act="play"]').forEach((b) => { b.onclick = () => { api.track('play_click'); go('register'); }; });
  },

  register(el) {
    el.innerHTML = `
      <header class="topbar">${brand()}<button class="btn ghost small" data-act="back">← Back</button></header>
      <div class="center">
        <form class="panel" novalidate>
          <span class="panel-emoji" aria-hidden="true">🎟️</span>
          <h1 class="title" tabindex="-1">Ready to play?</h1>
          <p class="lead">Enter your email to start your challenge and unlock your reward.</p>
          <div class="field">
            <label for="email">Your email</label>
            <input id="email" name="email" class="input" type="email" autocomplete="email" inputmode="email" required aria-describedby="email-err" placeholder="you@example.com">
            <div class="error" id="email-err" aria-live="assertive"></div>
          </div>
          <label class="check"><input type="checkbox" id="consent" name="consent">
            <span>Yes, send me news and offers from Tricount. <em>(Optional, you can still play without it.)</em></span></label>
          <p class="privacy">🔒 We use your email only to send your reward and to make sure each person claims it once.
            No account, no password. ${isDemo ? '<b>Demo:</b> your email stays in this browser and is never sent.' : ''}</p>
          <button class="btn" type="submit">Start game</button>
        </form>
      </div>`;
    const form = el.querySelector('form'), input = el.querySelector('#email'), err = el.querySelector('#email-err');
    const btn = form.querySelector('[type="submit"]');
    let busy = false;
    el.querySelector('[data-act="back"]').onclick = () => go('landing');
    input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); err.textContent = ''; });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;   // no double submits
      const email = input.value.trim();
      if (!EMAIL_RE.test(email)) {
        input.setAttribute('aria-invalid', 'true');
        err.textContent = email ? 'That email doesn\'t look right. Check for typos.' : 'Enter your email to play.';
        input.focus();
        return;
      }
      busy = true; btn.disabled = true; btn.textContent = 'Starting…';
      try {
        const r = await api.register(email, el.querySelector('#consent').checked);
        Object.assign(S, { sessionId: r.sessionId, attemptsLeft: r.attemptsLeft, alreadyRewarded: r.alreadyRewarded, campaignOpen: r.campaignOpen });
        api.track('email_registered');
        go('intro');
      } catch {
        err.textContent = 'We couldn\'t connect. Check your internet and try again.';
        busy = false; btn.disabled = false; btn.textContent = 'Start game';
      }
    });
  },

  intro(el) {
    let note = '';
    if (!S.campaignOpen) note = 'The reward campaign is not running right now. You can still play for fun.';
    else if (S.alreadyRewarded) note = 'You already unlocked your reward. Play again for a higher score!';
    else if (S.attemptsLeft === 0) note = 'You have used all your tries for a reward. You can still play for fun.';
    el.innerHTML = `${hud()}
      <p class="eyebrow">Four levels · one reward</p>
      <h1 class="title" tabindex="-1">Let the games begin.</h1>
      <div class="meta-row" style="margin-top:16px"><span>⏱ About 4 minutes</span><span>🎯 Score ${CAMPAIGN.passingScore}+ out of 400 to unlock your reward</span></div>
      <div class="levels">${G.LEVELS.map((L, i) => `
        <div class="lvl-tile" style="animation-delay:${i * 90}ms"><span class="num">${L.n}</span>
          <div class="ic" aria-hidden="true">${L.icon}</div><h3>${L.title}</h3><p>${L.verb}</p></div>`).join('')}
      </div>
      ${note ? `<p class="goal" style="margin-bottom:20px">ℹ️ ${note}</p>` : ''}
      <div><button class="btn" data-act="start">Start level 1 <span aria-hidden="true">→</span></button></div>`;
    el.querySelector('[data-act="start"]').onclick = () => {
      trackOnce('game_start');
      S.level = 0; go('level');
    };
  },

  level(el) {
    [renderL1, renderL2, renderL3, renderL4][S.level](el);
  },

  levelDone(el) {
    const d = S.done;
    const last = S.level >= 3;
    el.innerHTML = `${hud()}
      <section class="complete center"><div>
        <p class="eyebrow">Level ${d.n} complete</p>
        <h1 class="title" tabindex="-1">${esc(d.title)}</h1>
        <div class="score-num" data-count="${d.score}">${d.score}</div>
        <p class="micro" style="margin-top:0">points out of 100</p>
        ${d.badge ? `<div class="badge">🏅 ${esc(d.badge)}</div>` : ''}
        <div class="summary-list">${d.lines.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div>
        <div style="margin-top:28px"><button class="btn" data-act="next">${last ? 'See my results' : 'Next level'} <span aria-hidden="true">→</span></button></div>
      </div></section>`;
    if (lastKey === 'levelDone:' + S.level && d.score >= 80) setTimeout(() => confetti(90), 150);
    el.querySelector('[data-act="next"]').onclick = () => {
      if (last) { trackOnce('game_complete'); go('results'); }
      else { S.level += 1; go('level'); }
    };
  },

  results: renderResults,
};

/* ---------------- Level 1: Split the Chaos ---------------- */

function renderL1(el) {
  const st = S.l.l1;
  const items = G.L1.items;
  const remaining = items.filter((i) => !st.placed[i.id]);
  const { shares, shared } = G.l1Shares(st.placed);
  const total = items.reduce((s, i) => s + i.price, 0);
  const placedIn = (z) => items.filter((i) => st.placed[i.id] === z)
    .map((i) => `<span class="chip ${st.last === i.id ? 'pop' : ''}">${i.emoji} ${euro(i.price)}</span>`).join('');
  const card = (i) => `<button class="item" data-card="${i.id}" aria-pressed="false">
      <span class="em" aria-hidden="true">${i.emoji}</span>
      <span><span class="nm">${i.label}</span>${i.note ? `<span class="sub" style="display:block">${i.note}</span>` : ''}</span>
      <span class="pr">${euro(i.price)}</span></button>`;

  el.innerHTML = `${hud()}
    ${levelHead(G.LEVELS[0], 'Read the clues. Drag each dish to <b>who ate it</b>. Shared things go <b>on the table</b>.')}
    <section class="l1" data-pp>
      <div class="receipt">
        <h3>La Tavola · Table 4</h3>
        <p style="text-align:center;margin:4px 0 0;font-size:13px;color:var(--muted)">${remaining.length} of ${items.length} left to sort</p>
        <div class="dash"></div>
        <div class="stack">${remaining.length ? remaining.map(card).join('') : '<p class="empty">All sorted 🎉</p>'}</div>
        <div class="dash"></div>
        <div style="display:flex;justify-content:space-between;font-weight:800"><span>Total</span><span>${euro(total)}</span></div>
      </div>
      <div class="table-area">
        ${G.PEOPLE_IDS.map((p) => `
          <div class="person zone" data-zone="${p}" role="button" tabindex="0" aria-label="Give to ${G.PEOPLE[p].name}. Clue: ${G.L1.clues[p]}. Share so far ${euro(shares[p])}">
            <div class="person-top">${avatar(p)}<strong>${G.PEOPLE[p].name}</strong><span class="total">${euro(shares[p])}</span></div>
            <div class="clue">${G.L1.clues[p]}</div>
            <div class="chips">${placedIn(p)}</div>
          </div>`).join('')}
        <div class="shared-zone zone" data-zone="shared" role="button" tabindex="0" aria-label="Put on the table, shared by all four">
          <span style="font-size:34px" aria-hidden="true">🍽️</span>
          <div><strong>On the table</strong><div class="micro" style="margin:0">Split four ways · ${euro(shared / 4)} each</div></div>
          <div class="chips">${placedIn('shared')}</div>
        </div>
      </div>
    </section>
    <p class="micro">No mouse? Tab to a dish, press Enter, then Tab to a person and press Enter.</p>`;

  pickPlace(el.querySelector('[data-pp]'), {
    onPlace(id, zone, pt) {
      if (G.l1Check(id, zone)) {
        st.placed[id] = zone; st.last = id; save(); render();
        floatText('+✓', pt);
        if (G.l1Done(st.placed)) {
          setTimeout(() => {
            const sh = G.l1Shares(st.placed).shares;
            finishLevel('chaos', G.l1Score(st.mistakes),
              [...G.PEOPLE_IDS.map((p) => [`${G.PEOPLE[p].name}'s share`, euro(sh[p])]), ['Mistakes', String(st.mistakes)]],
              st.mistakes === 0 ? 'Perfect sort: zero mistakes' : null,
              { placed: st.placed, mistakes: st.mistakes });
          }, 700);
        }
      } else {
        st.mistakes += 1; save();
        shakeCard(id);
        const item = G.L1.items.find((i) => i.id === id);
        toast(item.owner === 'shared' ? 'Everyone had some of that. Put it on the table.'
          : zone === 'shared' ? 'Only one person ordered that. Check the clues.'
          : `That doesn't match ${G.PEOPLE[zone].name}'s clue.`, 'bad');
      }
    },
  });
}

/* ---------------- Level 2: The Weekend Budget ---------------- */

function renderL2(el) {
  const st = S.l.l2;
  const s = G.l2Status(st.plan, st.event);
  const pct = clamp((s.spent / G.L2.budget) * 100, 0, 100);
  const stars = (n) => '★'.repeat(n);
  const opt = (o) => {
    const inPlan = st.plan.includes(o.id);
    return `<button class="item ${inPlan ? 'in-plan' : ''}" data-card="${o.id}" aria-pressed="${inPlan}" aria-label="${o.label}, ${euro(o.cost)}, fun ${o.vibe} of 5${inPlan ? ', in your plan' : ''}">
      <span class="em" aria-hidden="true">${o.emoji}</span>
      <span><span class="nm">${o.label}</span><span class="vibe" style="display:block" aria-hidden="true">${stars(o.vibe)}</span></span>
      <span class="pr">${o.cost ? euro(o.cost) : 'Free'}</span></button>`;
  };
  let status;
  if (s.missing.length) status = `Still need: <b>${s.missing.join(', ')}</b>`;
  else if (s.over) status = `<b style="color:var(--red)">${euro(-s.left)} over budget.</b> Swap something cheaper.`;
  else if (!st.event) status = 'Looks good. Lock it in!';
  else status = 'Back on budget. Confirm when you\'re happy.';

  el.innerHTML = `${hud()}
    ${levelHead(G.LEVELS[1], `Plan a weekend for 4 with <b>${euro(G.L2.budget)}</b>. Pick a stay, transport, food and fun. Make it fun, stay on budget.`)}
    <section class="l2" data-pp>
      <div class="shop">
        ${G.L2.categories.map((c) => `<h3>${c.label}${c.max > 1 ? ' <span style="text-transform:none;letter-spacing:0">(up to ' + c.max + ')</span>' : ''}</h3>
          <div class="row">${G.L2.options.filter((o) => o.cat === c.id).map(opt).join('')}</div>`).join('')}
        <p class="micro">Tap a card to add or remove it, or drag it into your plan.</p>
      </div>
      <aside class="plan zone" data-zone="plan" aria-label="Your weekend plan">
        <p class="eyebrow" style="margin:0">Left to spend</p>
        <div class="meter-big ${s.over ? 'over' : ''}" aria-live="polite">${euro(s.left)}</div>
        <div class="bar ${s.over ? 'over' : ''}"><i data-bar="l2" data-w="${pct}"></i></div>
        <div style="display:flex;justify-content:space-between" class="micro"><span>Spent ${euro(s.spent)} of ${euro(G.L2.budget)}</span><span>Fun <b class="vibe" style="font-size:14px">${stars(s.vibe) || '–'}</b></span></div>
        <div class="slots">${G.L2.categories.map((c) => {
          const chosen = st.plan.filter((id) => G.l2Option(id).cat === c.id);
          return `<div class="slot ${chosen.length >= c.min ? 'ok' : ''}"><span class="lab">${c.label}</span>
            ${chosen.map((id) => { const o = G.l2Option(id); return `<button class="pchip pop" data-remove="${id}" aria-label="Remove ${o.label}">${o.emoji} ${o.label} <span class="x" aria-hidden="true">✕</span></button>`; }).join('')}</div>`;
        }).join('')}</div>
        ${st.event ? `<div class="event-pop" role="alert"><b>⚡ Surprise: ${G.L2.event.label} +${euro(G.L2.event.cost)}</b><div>${G.L2.event.detail}</div></div>` : ''}
        <p style="margin:14px 0 0">${status}</p>
        <button class="btn dark" style="width:100%;margin-top:12px" data-act="${st.event ? 'confirm' : 'lock'}" ${(st.event ? s.valid : s.valid) ? '' : 'disabled'}>
          ${st.event ? 'Confirm plan' : 'Lock in plan'}</button>
      </aside>
    </section>`;

  const root = el.querySelector('[data-pp]');
  const change = (fn) => {
    const before = st.plan.join();
    st.plan = fn(st.plan);
    if (st.plan.join() !== before && st.event) st.adjustments += 1;
    save(); render();
  };
  pickPlace(root, {
    click: 'direct',
    onPlace(id, zone, pt, via) {
      if (via === 'click' && st.plan.includes(id)) return change((p) => G.l2Remove(p, id));
      if (via === 'drag' && zone !== 'plan') return;
      const o = G.l2Option(id);
      change((p) => G.l2Add(p, id));
      floatText(o.cost ? '−' + euro(o.cost) : 'Free!', pt);
    },
  });
  root.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-remove]');
    if (rm) change((p) => G.l2Remove(p, rm.dataset.remove));
  });
  el.querySelector('[data-act="lock"]')?.addEventListener('click', () => {
    st.event = true; save(); render();
    toast('Plot twist! A surprise cost just landed.', 'bad');
  });
  el.querySelector('[data-act="confirm"]')?.addEventListener('click', () => {
    const fin = G.l2Status(st.plan, true);
    finishLevel('budget', G.l2Score(fin.vibe, st.adjustments),
      [['Spent', euro(fin.spent)], ['Left over', euro(fin.left)], ['Fun level', '★'.repeat(fin.vibe)], ['Changes after the surprise', String(st.adjustments)]],
      fin.vibe >= 12 ? 'Party planner' : fin.left >= 150 ? 'Money saver' : null,
      { plan: st.plan, adjustments: st.adjustments });
  });
}

/* ---------------- Level 3: Who Owes Whom? ---------------- */

const POS = { alex: [24, 25], sarah: [76, 25], tom: [24, 75], emma: [76, 75] };

function renderL3(el) {
  const st = S.l.l3;
  const b = G.l3Balances(st.transfers);
  const settled = G.l3Settled(b);
  const balText = (v) => (Math.abs(v) < 0.01 ? 'square ✓' : v > 0 ? 'gets ' + euro(v) : 'owes ' + euro(-v));
  const name = (p) => G.PEOPLE[p].name;

  el.innerHTML = `${hud()}
    ${levelHead(G.LEVELS[2], `Everyone should pay <b>${euro(G.L3_SHARE)}</b>. Drag from someone who <b>owes</b> to someone who <b>gets</b> money. Use as few payments as you can.`)}
    <section class="l3">
      <div class="board" data-board>
        <svg class="lines" aria-hidden="true"><defs><marker id="ah" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#2F6BFF"/></marker></defs>
          <g data-lines></g><line data-temp stroke="#2F6BFF" stroke-width="3" stroke-dasharray="6 6" visibility="hidden"/></svg>
        ${G.PEOPLE_IDS.map((p) => {
          const v = b[p];
          const cls = Math.abs(v) < 0.01 ? 'settled' : v > 0 ? 'owed' : 'owes';
          return `<button class="node ${cls} ${st.from === p ? 'from' : ''}" data-node="${p}" style="left:${POS[p][0]}%;top:${POS[p][1]}%"
            aria-label="${name(p)} paid ${euro(G.L3.paid[p])}, ${balText(v)}${st.from === p ? ', selected as payer' : ''}">
            ${avatar(p)}<strong>${name(p)}</strong><span class="paid">paid ${euro(G.L3.paid[p])}</span><span class="bal">${balText(v)}</span></button>`;
        }).join('')}
      </div>
      <aside class="side">
        ${st.pending ? `<div class="card pending">
          <p style="margin:0;font-size:18px"><b>${name(st.pending.from)}</b> pays <b>${name(st.pending.to)}</b></p>
          <div class="stepper"><button data-step="-10" aria-label="10 euro less">−</button>
            <input type="number" min="1" max="500" step="1" value="${st.pending.amount}" data-amount aria-label="Amount in euro">
            <button data-step="10" aria-label="10 euro more">+</button></div>
          <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn dark small" data-act="addtx">Add payment</button><button class="btn ghost small" data-act="canceltx">Cancel</button></div>
        </div>` : ''}
        <div class="card">
          <div class="counter"><b>${st.transfers.length}</b><span>payment${st.transfers.length === 1 ? '' : 's'} · aim for ${G.L3.par}</span></div>
          <div class="tx-list">${st.transfers.length ? st.transfers.map((t, i) => `
            <div class="tx">${avatar(t.from, ';width:28px;height:28px;font-size:13px')} → ${avatar(t.to, ';width:28px;height:28px;font-size:13px')}
              <span>${name(t.from)} pays ${name(t.to)} <b>${euro(t.amount)}</b></span>
              ${settled ? '' : `<button data-del="${i}" aria-label="Remove this payment">✕</button>`}</div>`).join('')
            : '<p class="micro" style="margin:0">No payments yet.</p>'}</div>
        </div>
        <div class="card micro" style="margin:0">Trip total ${euro(G.L3_TOTAL)} · ${euro(G.L3_SHARE)} each.<br>
          <span class="legend"><span style="color:var(--red)">Red</span> owes · <span style="color:var(--green)">green</span> gets money · green card = square.</span><br>
          No mouse? Tab to a person, Enter, then another person, Enter.</div>
      </aside>
    </section>`;

  if (settled) return;
  const board = el.querySelector('[data-board]');
  let suppress = false;

  const setPair = (from, to) => {
    st.from = null;
    st.pending = { from, to, amount: G.l3Suggest(b, from, to) };
    save(); render();
    app.querySelector('[data-amount]')?.focus();
  };
  board.addEventListener('click', (e) => {
    if (suppress) { suppress = false; return; }
    const n = e.target.closest('[data-node]');
    if (!n) return;
    const p = n.dataset.node;
    if (!st.from) { st.from = p; st.pending = null; save(); render(); app.querySelector(`[data-node="${p}"]`)?.focus(); }
    else if (st.from === p) { st.from = null; save(); render(); }
    else setPair(st.from, p);
  });
  board.addEventListener('pointerdown', (e) => {
    const n = e.target.closest('[data-node]');
    if (!n || e.button !== 0) return;
    const from = n.dataset.node, sx = e.clientX, sy = e.clientY;
    const temp = board.querySelector('[data-temp]');
    let dragging = false;
    const br = board.getBoundingClientRect(), nr = n.getBoundingClientRect();
    const cx = nr.left - br.left + nr.width / 2, cy = nr.top - br.top + nr.height / 2;
    const move = (ev) => {
      if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
      dragging = true; ev.preventDefault();
      temp.setAttribute('x1', cx); temp.setAttribute('y1', cy);
      temp.setAttribute('x2', ev.clientX - br.left); temp.setAttribute('y2', ev.clientY - br.top);
      temp.setAttribute('visibility', 'visible');
      board.querySelectorAll('.node').forEach((x) => x.classList.toggle('target', x.contains(document.elementFromPoint(ev.clientX, ev.clientY)) && x !== n));
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      temp.setAttribute('visibility', 'hidden');
      if (!dragging) return;
      suppress = true; setTimeout(() => { suppress = false; }, 0);
      const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-node]');
      if (t && t.dataset.node !== from && ev.type === 'pointerup') setPair(from, t.dataset.node);
      else render();
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });

  const amountInput = el.querySelector('[data-amount]');
  el.querySelectorAll('[data-step]').forEach((btn) => btn.addEventListener('click', () => {
    const v = clamp((parseFloat(amountInput.value) || 0) + +btn.dataset.step, 1, 500);
    amountInput.value = v; st.pending.amount = v; save();
  }));
  amountInput?.addEventListener('input', () => { st.pending.amount = parseFloat(amountInput.value) || 0; save(); });
  amountInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.querySelector('[data-act="addtx"]').click(); });
  el.querySelector('[data-act="canceltx"]')?.addEventListener('click', () => { st.pending = null; save(); render(); });
  el.querySelector('[data-act="addtx"]')?.addEventListener('click', () => {
    const amount = Math.round((parseFloat(amountInput.value) || 0) * 100) / 100;
    if (!(amount > 0) || amount > 500) { toast('Pick an amount between €1 and €500.', 'bad'); return; }
    const { from, to } = st.pending;
    st.transfers.push({ from, to, amount });
    st.pending = null; save(); render();
    const nb = G.l3Balances(st.transfers);
    if (G.l3Settled(nb)) {
      toast('Everyone is square! 🎉', 'good');
      const n = st.transfers.length;
      setTimeout(() => finishLevel('owes', G.l3Score(n),
        [['Payments used', String(n)], ['Best possible', String(G.L3.par)], ['Everyone paid', euro(G.L3_SHARE)]],
        n <= G.L3.par ? 'Minimum payments' : null, { transfers: st.transfers }), 1100);
    } else if (Object.values(nb).some((v, i) => (G.L3.paid[G.PEOPLE_IDS[i]] - G.L3_SHARE) * v < 0)) {
      toast('Someone flipped sides. Remove a payment or balance it out.', 'bad');
    }
  });
  el.querySelectorAll('[data-del]').forEach((btn) => btn.addEventListener('click', () => {
    st.transfers.splice(+btn.dataset.del, 1); save(); render();
  }));
}

function drawLines() {
  const board = app.querySelector('[data-board]');
  if (!board) return;
  const g = board.querySelector('[data-lines]');
  const br = board.getBoundingClientRect();
  const box = (p) => {
    const r = board.querySelector(`[data-node="${p}"]`).getBoundingClientRect();
    return { x: r.left - br.left + r.width / 2, y: r.top - br.top + r.height / 2, rx: r.width / 2, ry: r.height / 2 };
  };
  const merged = {};
  for (const t of S.l.l3.transfers) {
    const k = t.from + '>' + t.to;
    merged[k] = (merged[k] || 0) + t.amount;
  }
  let html = '';
  for (const [k, amount] of Object.entries(merged)) {
    const [f, t] = k.split('>');
    const a = box(f), c = box(t);
    const dx = c.x - a.x, dy = c.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    const edge = (n) => Math.min(Math.abs(ux) > 1e-6 ? n.rx / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-6 ? n.ry / Math.abs(uy) : Infinity);
    const s1 = edge(a) + 6, s2 = edge(c) + 10;
    const x1 = a.x + ux * s1, y1 = a.y + uy * s1, x2 = c.x - ux * s2, y2 = c.y - uy * s2;
    // Nudge sideways so two opposite arrows don't sit on top of each other.
    const ox = -uy * 8, oy = ux * 8;
    const mx = (x1 + x2) / 2 + ox, my = (y1 + y2) / 2 + oy;
    const label = euro(amount);
    html += `<line x1="${x1 + ox}" y1="${y1 + oy}" x2="${x2 + ox}" y2="${y2 + oy}" stroke="#2F6BFF" stroke-width="4" stroke-linecap="round" marker-end="url(#ah)"/>
      <rect x="${mx - 28}" y="${my - 14}" width="56" height="28" rx="14" fill="#FFFFFF" stroke="#2F6BFF" stroke-width="2"/>
      <text x="${mx}" y="${my + 5}" text-anchor="middle" fill="#2F6BFF" font-family="Space Grotesk" font-weight="700" font-size="15">${label}</text>`;
  }
  g.innerHTML = html;
}
window.addEventListener('resize', drawLines);

/* ---------------- Level 4: The Unexpected Expense ---------------- */

function renderL4(el) {
  const st = S.l.l4;
  const events = G.l4Events(st.state);
  const ev = events[st.step];
  const total = events.length;
  const s = st.state;
  const picked = st.picked != null ? ev.choices[st.picked] : null;
  const deltaChips = (fx = {}) => {
    const out = [];
    if (fx.kitty) out.push(`<span class="delta ${fx.kitty > 0 ? 'up' : 'down'}">💰 ${fx.kitty > 0 ? '+' : '−'}${euro(Math.abs(fx.kitty))} pot</span>`);
    if (fx.harmony) out.push(`<span class="delta ${fx.harmony > 0 ? 'up' : 'down'}">😊 ${fx.harmony > 0 ? '+' : ''}${fx.harmony} mood</span>`);
    if (fx.fairness) out.push(`<span class="delta ${fx.fairness > 0 ? 'up' : 'down'}">⚖️ ${fx.fairness > 0 ? '+' : ''}${fx.fairness} fairness</span>`);
    if (!out.length) out.push('<span class="delta up">No change</span>');
    return out.join('');
  };
  const meter = (cls, label, value, shown, pct) => `<div class="meter ${cls}"><label><span>${label}</span><b>${shown}</b></label>
    <div class="bar"><i data-bar="m-${cls}" data-w="${clamp(pct, 0, 100)}"></i></div></div>`;
  const last = st.step >= total - 1;

  el.innerHTML = `${hud()}
    ${levelHead(G.LEVELS[3], 'Things go wrong on the trip. Keep the <b>mood</b> up, the split <b>fair</b> and the pot <b>above zero</b>.')}
    <section class="l4" data-pp>
      <div class="deck">
        <div style="position:relative">
          ${!last ? '<div class="event-card behind" aria-hidden="true"></div>' : ''}
          <article class="event-card ${picked ? "" : "deal"}" ${picked ? '' : 'data-card="event"'} aria-live="polite">
            <span class="tag">Event ${st.step + 1} / ${total}</span>
            <div class="big" aria-hidden="true">${ev.icon}</div>
            <h3>${ev.title}</h3>
            <p>${G.eventText(ev, s)}</p>
          </article>
        </div>
        ${picked ? `<div class="outcome" role="status">
            <p>${picked.out}</p><div class="deltas">${deltaChips(picked.fx)}</div>
            <button class="btn dark small" data-act="next4">${last ? 'Finish level' : 'Next event →'}</button></div>`
          : `<p class="micro" style="margin:0">Drag the card onto your choice, or just tap one.</p>
            <div class="choices">${ev.choices.map((c, i) => `<button class="choice zone" data-zone="${i}" data-choice="${i}"><span class="k" aria-hidden="true">${'ABC'[i]}</span>${c.label}</button>`).join('')}</div>`}
      </div>
      <aside class="card meters" aria-label="Trip status">
        ${meter('kitty', '💰 Group pot', s.kitty, euro(s.kitty), (s.kitty / G.L4_START.kitty) * 100)}
        ${meter('harmony', '😊 Group mood', s.harmony, s.harmony + '/100', s.harmony)}
        ${meter('fairness', '⚖️ Fairness', s.fairness, s.fairness + '/100', s.fairness)}
        <p class="micro" style="margin:0">Your choices change what happens next.</p>
      </aside>
    </section>`;

  const choose = (i, pt) => {
    if (st.picked != null) return;
    const c = ev.choices[i];
    st.state = G.l4Apply(st.state, c);
    st.picked = i;
    st.choices.push(ev.id + ':' + i);
    save(); render();
    const good = (c.fx?.fairness || 0) + (c.fx?.harmony || 0) > 0;
    floatText(good ? '👍' : '😬', pt);
    app.querySelector('[data-act="next4"]')?.focus({ preventScroll: true });
  };
  pickPlace(el.querySelector('[data-pp]'), { click: 'none', onPlace: (id, zone, pt) => choose(+zone, pt) });
  el.querySelectorAll('[data-choice]').forEach((b) => b.addEventListener('click', () => {
    const r = b.getBoundingClientRect();
    choose(+b.dataset.choice, { x: r.left + r.width / 2, y: r.top });
  }));
  el.querySelector('[data-act="next4"]')?.addEventListener('click', () => {
    if (last) {
      const f = st.state;
      finishLevel('twist', G.l4Score(f),
        [['Group pot left', euro(f.kitty)], ['Group mood', f.harmony + '/100'], ['Fairness', f.fairness + '/100']],
        f.fairness >= 90 ? 'Fairness champion' : f.harmony >= 90 ? 'Good vibes keeper' : null,
        { choices: st.choices });
      return;
    }
    st.step += 1; st.picked = null; save(); render();
  });
}

/* ---------------- Results + reward ---------------- */

let finishing = false;
function renderResults(el) {
  if (!S.result) {
    el.innerHTML = `<header class="topbar">${brand()}</header><div class="center"><div style="text-align:center">
      <h1 class="title" tabindex="-1">Counting your points…</h1>
      <p class="micro" data-err></p></div></div>`;
    if (!finishing) {
      finishing = true;
      api.finish(S.sessionId, S.scores, S.moves)
        .then((r) => {
          finishing = false;
          if (r.error) throw new Error(r.error);
          S.result = r; save();
          if (r.passed) trackOnce('reward_eligible');
          if (r.reward && r.reason !== 'claimed') trackOnce('promo_claimed');
          render();
          if (r.passed) setTimeout(() => confetti(), 300);
        })
        .catch(() => {
          finishing = false;
          const e = app.querySelector('[data-err]');
          if (e) e.innerHTML = 'We couldn\'t reach the server. <button class="btn small" data-act="retryfinish">Try again</button>';
          app.querySelector('[data-act="retryfinish"]')?.addEventListener('click', render);
        });
    }
    return;
  }

  const r = S.result;
  const total = G.totalScore(S.scores);
  const ach = G.achievement(total);
  const rows = G.LEVELS.map((L) => `<div class="lvl-score"><span aria-hidden="true" style="font-size:24px">${L.icon}</span>
    <div><div style="font-weight:700;font-size:14px">${L.title}</div><div class="bar"><i data-bar="res-${L.key}" data-w="${S.scores[L.key] || 0}"></i></div></div>
    <b>${S.scores[L.key] || 0}</b></div>`).join('');

  let side;
  if (r.reward) {
    side = `<div class="reward">
      <p class="eyebrow">${r.reason === 'claimed' ? 'Already unlocked' : 'Reward'}</p>
      <h3>${r.reason === 'claimed' ? 'You already have your code.' : 'Your reward is unlocked.'}</h3>
      ${r.demo ? '<span class="demo-stamp">DEMO CODE · NOT VALID</span>' : ''}
      <div class="code-box"><code>${esc(r.reward)}</code><button class="btn small" data-act="copy">Copy</button></div>
      <ol><li>Copy your code.</li><li>Download or open Tricount.</li><li>Redeem it with the steps in your reward email. Valid until ${new Date(CAMPAIGN.endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.</li></ol>
      ${r.demo ? '<p class="micro">This is a demo. No email was sent and this code does nothing.</p>' : ''}
      <a class="btn white" href="${CAMPAIGN.downloadUrl}" target="_blank" rel="noopener" data-act="download">Get Tricount</a>
    </div>`;
  } else {
    const need = CAMPAIGN.passingScore - total;
    let msg;
    if (r.reason === 'score') msg = `<h3 style="font-size:30px">So close!</h3><p class="lead">You need <b>${need}</b> more points for the reward. Most people get it on the second try.</p>`;
    else if (r.reason === 'closed') msg = '<h3 style="font-size:30px">Thanks for playing!</h3><p class="lead">The reward campaign isn\'t running right now, so there\'s no code this time.</p>';
    else msg = '<h3 style="font-size:30px">All rewards are gone</h3><p class="lead">Every code in this campaign has been claimed. Thanks for playing!</p>';
    const canRetry = r.reason === 'score' && r.attemptsLeft > 0;
    side = `<div class="card" style="padding:28px">${msg}
      ${canRetry ? `<button class="btn" data-act="retry" style="margin-top:18px">Try again <span class="micro" style="margin:0;color:inherit">(${r.attemptsLeft} left)</span></button>`
        : r.reason === 'score' ? '<p class="micro">You have used all your tries for this campaign.</p>' : ''}
      <div style="margin-top:14px"><a class="btn ghost small" href="${CAMPAIGN.downloadUrl}" target="_blank" rel="noopener" data-act="download">Discover Tricount</a></div></div>`;
  }

  el.innerHTML = `<header class="topbar">${brand()}<span class="xp">★ ${total} pts</span></header>
    <section class="results">
      <div>
        <p class="eyebrow">All four levels done</p>
        <h1 class="mega" style="font-size:clamp(56px,9vw,112px)" tabindex="-1">You did it!</h1>
        <div class="counter" style="margin-top:12px"><b data-count="${total}" style="font-size:64px">${total}</b><span>/ 400 points</span></div>
        <div class="badge"><span aria-hidden="true">${ach.icon}</span> ${ach.title}</div>
        <p class="lead" style="margin-top:10px">${ach.line}</p>
        <div class="lvl-scores">${rows}</div>
      </div>
      <div>${side}
        <p class="micro" style="text-align:center"><button class="btn ghost small" data-act="restart">Start over</button></p></div>
    </section>`;

  el.querySelector('[data-act="copy"]')?.addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(r.reward); e.target.textContent = 'Copied ✓'; toast('Code copied', 'good'); }
    catch { toast('Couldn\'t copy. Select the code and copy it by hand.', 'bad'); }
    api.track('code_copied');
  });
  el.querySelectorAll('[data-act="download"]').forEach((a) => a.addEventListener('click', () => api.track('download_click')));
  el.querySelector('[data-act="retry"]')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      const n = await api.retry(S.sessionId);
      if (n.error) throw new Error(n.error);
      Object.assign(S, { sessionId: n.sessionId, attemptsLeft: n.attemptsLeft, alreadyRewarded: n.alreadyRewarded, campaignOpen: n.campaignOpen,
        level: 0, scores: {}, moves: {}, l: blankLevels(), done: null, result: null });
      S.tracked = { landing_visit: true };
      go('intro');
    } catch { e.target.disabled = false; toast('Couldn\'t start a new try. Please try again.', 'bad'); }
  });
  el.querySelector('[data-act="restart"]').addEventListener('click', () => {
    S = fresh(); S.tracked = { landing_visit: true }; go('landing');
  });
}

/* ---------------- start ---------------- */

if (isDemo) document.getElementById('demo-banner').hidden = false;
render();
