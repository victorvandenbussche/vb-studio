// Backend adapter. The game only talks to these functions.
// - demo: a simulated backend inside this browser (localStorage). Clearly fake.
// - live: real HTTP calls. The server must store emails, re-check scores,
//         enforce campaign rules and hand out codes from its own inventory.

import { CAMPAIGN } from './config.js';

export const isDemo = CAMPAIGN.mode !== 'live';

const DB_KEY = 'splitgame:demo-db';
const AN_KEY = 'splitgame:demo-analytics';

// If the browser blocks storage (private window, school laptop, opened as a
// file), keep the demo data in memory so the game still works to the end.
const memory = {};
function safeGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw != null) return JSON.parse(raw) ?? fallback;
  } catch { /* blocked: use memory */ }
  return key in memory ? JSON.parse(memory[key]) : fallback;
}
function safeSet(key, value) {
  memory[key] = JSON.stringify(value);
  try { localStorage.setItem(key, memory[key]); } catch { /* blocked: memory only */ }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const randomId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function campaignOpen(now = new Date()) {
  const start = new Date(CAMPAIGN.startsAt + 'T00:00:00');
  const end = new Date(CAMPAIGN.endsAt + 'T23:59:59');
  return now >= start && now <= end;
}

/* ---------------- demo backend ---------------- */

const demo = {
  async register(email, marketingConsent) {
    await wait(450);
    const db = safeGet(DB_KEY, { players: {}, sessions: {}, codesIssued: 0 });
    const key = email.trim().toLowerCase();
    // Same email again = same player (no duplicates).
    const player = db.players[key] || { attempts: 0, rewarded: false, createdAt: new Date().toISOString() };
    player.marketingConsent = !!marketingConsent;
    db.players[key] = player;
    const sessionId = randomId();
    db.sessions[sessionId] = { email: key, finished: false };
    safeSet(DB_KEY, db);
    return {
      sessionId,
      attemptsLeft: Math.max(0, CAMPAIGN.maxAttemptsPerEmail - player.attempts),
      alreadyRewarded: player.rewarded,
      campaignOpen: campaignOpen(),
    };
  },

  async finish(sessionId, scores) {
    await wait(500);
    const db = safeGet(DB_KEY, null);
    const s = db?.sessions[sessionId];
    if (!s) return { error: 'unknown-session' };
    const player = db.players[s.email];
    if (!s.finished) { player.attempts += 1; s.finished = true; }
    const total = Object.values(scores).reduce((a, b) => a + b, 0);
    s.total = total;
    const passed = total >= CAMPAIGN.passingScore;
    const inventoryLeft = CAMPAIGN.demoCodeInventory - db.codesIssued;
    let reward = null;
    let reason = null;
    if (!passed) reason = 'score';
    else if (!CAMPAIGN.rewardAvailable || !campaignOpen()) reason = 'closed';
    else if (CAMPAIGN.oneRewardPerEmail && player.rewarded) { reason = 'claimed'; reward = player.code; }
    else if (inventoryLeft <= 0) reason = 'sold-out';
    else {
      // Fake code, visibly marked. A live server would take one from its inventory.
      const code = 'DEMO-' + Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
      player.rewarded = true; player.code = code; db.codesIssued += 1;
      reward = code;
    }
    safeSet(DB_KEY, db);
    return {
      total, passed, reward, reason,
      attemptsLeft: Math.max(0, CAMPAIGN.maxAttemptsPerEmail - player.attempts),
      demo: true,
    };
  },

  async retry(oldSessionId) {
    await wait(300);
    const db = safeGet(DB_KEY, null);
    const old = db?.sessions[oldSessionId];
    if (!old) return { error: 'unknown-session' };
    const player = db.players[old.email];
    const left = CAMPAIGN.maxAttemptsPerEmail - player.attempts;
    if (left <= 0) return { error: 'no-attempts', attemptsLeft: 0 };
    const sessionId = randomId();
    db.sessions[sessionId] = { email: old.email, finished: false };
    safeSet(DB_KEY, db);
    return { sessionId, attemptsLeft: left, alreadyRewarded: player.rewarded, campaignOpen: campaignOpen() };
  },

  track(event) {
    const a = safeGet(AN_KEY, {});
    a[event] = (a[event] || 0) + 1;
    safeSet(AN_KEY, a);
  },
};

/* ---------------- live backend ---------------- */

async function post(path, body) {
  const res = await fetch(CAMPAIGN.apiBase + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Server said ' + res.status);
  return res.json();
}

const live = {
  register: (email, marketingConsent) => post('/api/register', { email, marketingConsent, campaign: CAMPAIGN.id }),
  // The server should re-check the level results, not just trust the numbers.
  finish: (sessionId, scores, moves) => post('/api/finish', { sessionId, scores, moves }),
  retry: (sessionId) => post('/api/retry', { sessionId }),
  track: (event) => {
    try { navigator.sendBeacon?.(CAMPAIGN.apiBase + '/api/track', JSON.stringify({ event, campaign: CAMPAIGN.id })); } catch { /* ignore */ }
  },
};

const backend = isDemo ? demo : live;

export const api = {
  register: (email, consent) => backend.register(email, consent),
  finish: (sessionId, scores, moves) => backend.finish(sessionId, scores, moves),
  retry: (sessionId) => backend.retry(sessionId),
  // Funnel events only: counts, no personal data.
  track: (event) => backend.track(event),
  readDemoAnalytics: () => safeGet(AN_KEY, {}),
  readDemoDb: () => safeGet(DB_KEY, { players: {}, sessions: {}, codesIssued: 0 }),
  resetDemo: () => { try { localStorage.removeItem(DB_KEY); localStorage.removeItem(AN_KEY); } catch { /* ignore */ } },
};
