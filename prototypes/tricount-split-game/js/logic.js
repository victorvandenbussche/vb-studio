// Game rules only. No DOM in this file, so it can be tested or moved to a server.

export const PEOPLE = {
  alex:  { name: 'Alex',  color: '#2F6BFF' },
  sarah: { name: 'Sarah', color: '#8A5CF6' },
  tom:   { name: 'Tom',   color: '#E46F1F' },
  emma:  { name: 'Emma',  color: '#0E8F86' },
};
export const PEOPLE_IDS = Object.keys(PEOPLE);

export const LEVELS = [
  { n: 1, key: 'chaos',  title: 'Split the Chaos',        verb: 'Drag & drop',   icon: '🧾' },
  { n: 2, key: 'budget', title: 'The Weekend Budget',     verb: 'Plan & balance', icon: '🧳' },
  { n: 3, key: 'owes',   title: 'Who Owes Whom?',         verb: 'Connect',       icon: '🔗' },
  { n: 4, key: 'twist',  title: 'The Unexpected Expense', verb: 'Decide',        icon: '⚡' },
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const euro = (v) => {
  const a = Math.round(Math.abs(v) * 100) / 100;
  return (v < 0 ? '−' : '') + '€' + a.toLocaleString('en-IE', { minimumFractionDigits: a % 1 ? 2 : 0, maximumFractionDigits: 2 });
};

/* ---------------- Level 1: Split the Chaos ---------------- */

export const L1 = {
  clues: {
    alex:  'Vegan. Nothing from an animal.',
    sarah: 'The biggest plate on the menu.',
    tom:   'Melted cheese or nothing.',
    emma:  'Fish, every single time.',
  },
  items: [
    { id: 'curry',  label: 'Veggie curry',   emoji: '🍛', price: 15, owner: 'alex' },
    { id: 'steak',  label: 'Ribeye steak',   emoji: '🥩', price: 24, owner: 'sarah' },
    { id: 'pizza',  label: 'Margherita',     emoji: '🍕', price: 13, owner: 'tom' },
    { id: 'salmon', label: 'Grilled salmon', emoji: '🐟', price: 19, owner: 'emma' },
    { id: 'wine',   label: 'Bottle of wine', emoji: '🍷', price: 28, owner: 'shared', note: 'for the table' },
    { id: 'bread',  label: 'Bread basket',   emoji: '🥖', price: 8,  owner: 'shared', note: 'for the table' },
  ],
};

export function l1Check(itemId, zone) {
  const item = L1.items.find((i) => i.id === itemId);
  return !!item && item.owner === zone;
}

// placed: { itemId: zone }
export function l1Shares(placed) {
  const shares = Object.fromEntries(PEOPLE_IDS.map((p) => [p, 0]));
  let shared = 0;
  for (const item of L1.items) {
    const z = placed[item.id];
    if (!z) continue;
    if (z === 'shared') shared += item.price;
    else shares[z] += item.price;
  }
  for (const p of PEOPLE_IDS) shares[p] += shared / PEOPLE_IDS.length;
  return { shares, shared };
}

export const l1Done = (placed) => L1.items.every((i) => placed[i.id]);
export const l1Score = (mistakes) => clamp(100 - mistakes * 12, 40, 100);

/* ---------------- Level 2: The Weekend Budget ---------------- */

export const L2 = {
  budget: 600,
  event: { label: 'City tourist tax', detail: '€6 per person per night, 4 people, 2 nights', cost: 48 },
  categories: [
    { id: 'stay',      label: 'Stay',      min: 1, max: 1 },
    { id: 'transport', label: 'Transport', min: 1, max: 1 },
    { id: 'food',      label: 'Food',      min: 1, max: 2 },
    { id: 'fun',       label: 'Fun',       min: 1, max: 2 },
  ],
  options: [
    { id: 'hostel',  cat: 'stay',      label: 'Hostel dorm',     emoji: '🛏️', cost: 120, vibe: 1 },
    { id: 'airbnb',  cat: 'stay',      label: 'Cosy apartment',  emoji: '🏠', cost: 240, vibe: 3 },
    { id: 'hotel',   cat: 'stay',      label: 'Boutique hotel',  emoji: '🏨', cost: 380, vibe: 4 },
    { id: 'bus',     cat: 'transport', label: 'Night bus',       emoji: '🚌', cost: 80,  vibe: 1 },
    { id: 'train',   cat: 'transport', label: 'Train',           emoji: '🚆', cost: 160, vibe: 3 },
    { id: 'flight',  cat: 'transport', label: 'Flights',         emoji: '✈️', cost: 260, vibe: 4 },
    { id: 'picnic',  cat: 'food',      label: 'Market picnic',   emoji: '🧺', cost: 40,  vibe: 1 },
    { id: 'tapas',   cat: 'food',      label: 'Tapas night',     emoji: '🍤', cost: 110, vibe: 3 },
    { id: 'seafood', cat: 'food',      label: 'Seafood feast',   emoji: '🦞', cost: 180, vibe: 4 },
    { id: 'walk',    cat: 'fun',       label: 'Free walking tour', emoji: '🚶', cost: 0, vibe: 2 },
    { id: 'drinks',  cat: 'fun',       label: 'Rooftop drinks',  emoji: '🍹', cost: 90,  vibe: 3 },
    { id: 'surf',    cat: 'fun',       label: 'Surf lesson',     emoji: '🏄', cost: 140, vibe: 4 },
    { id: 'boat',    cat: 'fun',       label: 'Sunset boat',     emoji: '⛵', cost: 200, vibe: 5 },
  ],
};

export const l2Option = (id) => L2.options.find((o) => o.id === id);

// plan: array of option ids. Returns the new plan (pure).
export function l2Add(plan, id) {
  const opt = l2Option(id);
  if (!opt || plan.includes(id)) return plan;
  const cat = L2.categories.find((c) => c.id === opt.cat);
  let next = [...plan];
  const inCat = next.filter((x) => l2Option(x).cat === opt.cat);
  if (inCat.length >= cat.max) next = next.filter((x) => x !== inCat[0]);
  return [...next, id];
}
export const l2Remove = (plan, id) => plan.filter((x) => x !== id);

export function l2Status(plan, eventActive) {
  const spent = plan.reduce((s, id) => s + l2Option(id).cost, 0) + (eventActive ? L2.event.cost : 0);
  const vibe = plan.reduce((s, id) => s + l2Option(id).vibe, 0);
  const missing = L2.categories.filter((c) => plan.filter((x) => l2Option(x).cat === c.id).length < c.min).map((c) => c.label);
  const left = L2.budget - spent;
  return { spent, left, vibe, missing, over: left < 0, complete: missing.length === 0, valid: missing.length === 0 && left >= 0 };
}
export const l2Score = (vibe, adjustments) => clamp(30 + vibe * 5 -Math.max(0, adjustments - 2) * 5, 40, 100);

/* ---------------- Level 3: Who Owes Whom? ---------------- */

export const L3 = {
  paid: { alex: 150, sarah: 90, tom: 30, emma: 10 },
  par: 3,
};
export const L3_TOTAL = Object.values(L3.paid).reduce((a, b) => a + b, 0);
export const L3_SHARE = L3_TOTAL / PEOPLE_IDS.length;

// Positive = is owed money. Negative = owes money.
export function l3Balances(transfers) {
  const b = Object.fromEntries(PEOPLE_IDS.map((p) => [p, L3.paid[p] - L3_SHARE]));
  for (const t of transfers) { b[t.from] += t.amount; b[t.to] -= t.amount; }
  for (const p of PEOPLE_IDS) b[p] = Math.round(b[p] * 100) / 100;
  return b;
}
export const l3Settled = (balances) => PEOPLE_IDS.every((p) => Math.abs(balances[p]) < 0.01);
export function l3Suggest(balances, from, to) {
  const owe = -balances[from], owed = balances[to];
  if (owe > 0 && owed > 0) return Math.min(owe, owed);
  return 10;
}
export function l3Score(count) {
  if (count <= L3.par) return 100;
  if (count === L3.par + 1) return 75;
  return 55;
}

/* ---------------- Level 4: The Unexpected Expense ---------------- */

export const L4_START = { kitty: 400, harmony: 60, fairness: 60, flags: {} };

const EVENTS = [
  {
    id: 'car', icon: '🚗', title: 'The rental car costs more',
    text: 'At the desk, insurance adds €60 to the price.',
    choices: [
      { label: 'Pay from the group pot and log it', fx: { kitty: -60, harmony: 5, fairness: 10 }, out: 'Logged in the group. Everyone sees where the €60 went.' },
      { label: 'Skip the insurance', fx: { harmony: 5 }, flag: 'noInsurance', out: 'You saved €60. Fingers crossed nothing happens.' },
      { label: 'Alex pays, sort it out later', fx: { harmony: -5, fairness: -15 }, out: 'Nobody wrote it down. Alex will be wondering about it all week.' },
    ],
  },
  {
    id: 'wallet', icon: '👛', title: 'Tom forgot his wallet',
    text: 'Dinner is tonight. Tom has no cards and no cash.',
    choices: [
      { label: 'Cover him and log what he owes', fx: { harmony: 10, fairness: 10 }, flag: 'tomOwes', out: 'Tom eats, and his share is on record. No awkward maths later.' },
      { label: 'Everyone chips in, no record', fx: { harmony: 5, fairness: -10 }, out: 'Kind, but nobody remembers who gave what.' },
      { label: 'Tom skips dinner', fx: { harmony: -20 }, out: 'Tom eats crisps at the apartment. The mood drops.' },
    ],
  },
  {
    id: 'bill', icon: '🧾', title: 'The bill is higher than planned',
    text: 'You expected €140. It came to €180, mostly Sarah\'s extra wine.',
    choices: [
      { label: 'Split it evenly', fx: { kitty: -180, fairness: -10 }, out: 'Quick, but Emma just paid for wine she didn\'t drink.' },
      { label: 'Sarah covers her €40 wine, rest evenly', fx: { kitty: -140, harmony: 5, fairness: 15 }, out: 'Fair and fast. Sarah even laughs about it.' },
      { label: 'Each pays exactly what they ordered', fx: { kitty: -180, harmony: -5, fairness: 10 }, out: 'Precise, but ten minutes with a calculator at the table.' },
    ],
  },
  {
    id: 'scratch', icon: '💥', title: 'A scratch on the rental car',
    when: (s) => s.flags.noInsurance,
    text: 'No insurance, so the damage is yours: €150.',
    choices: [
      { label: 'Pay from the group pot', fx: { kitty: -150, harmony: 5 }, out: 'The pot takes the hit. Skipping insurance cost more than it saved.' },
      { label: 'The driver pays alone', fx: { harmony: -15, fairness: -10 }, out: 'Sarah was driving. She is not happy.' },
      { label: 'Split it four ways and log it', fx: { kitty: -150, fairness: 10 }, out: '€37.50 each, on record. Lesson learned.' },
    ],
  },
  {
    id: 'boat', icon: '⛵', title: 'A sunset boat tour opens up',
    when: (s) => !s.flags.noInsurance,
    text: 'Last-minute spots: €120 for the whole group.',
    choices: [
      { label: 'Book it for everyone', fx: { kitty: -120, harmony: 15 }, out: 'Best photos of the trip.' },
      { label: 'Only those who want to go, logged separately', fx: { kitty: -60, harmony: 10, fairness: 10 }, out: 'Two go, two nap. Everyone pays for their own choice.' },
      { label: 'Skip it', fx: { harmony: -5 }, out: 'Money saved, but Emma really wanted to go.' },
    ],
  },
  {
    id: 'home', icon: '🏡', title: 'Back home',
    text: (s) => s.flags.tomOwes ? 'Tom wants to pay you back for dinner.' : 'Who owes what after the weekend?',
    choices: [
      { label: 'Settle up now, in one go', fx: { harmony: 5, fairness: 15 }, out: 'Everyone is square in two taps. Friendship intact.' },
      { label: 'Let it slide', fx: { harmony: -5, fairness: -15 }, out: 'It slides... until someone brings it up in March.' },
    ],
  },
];

export function l4Events(state) {
  return EVENTS.filter((e) => !e.when || e.when(state));
}
export function l4Next(state, step) {
  // Events after "car" can depend on earlier choices, so rebuild each time.
  return l4Events(state)[step] || null;
}
export function l4Apply(state, choice) {
  const fx = choice.fx || {};
  return {
    kitty: state.kitty + (fx.kitty || 0),
    harmony: clamp(state.harmony + (fx.harmony || 0), 0, 100),
    fairness: clamp(state.fairness + (fx.fairness || 0), 0, 100),
    flags: choice.flag ? { ...state.flags, [choice.flag]: true } : state.flags,
  };
}
export function l4Score(state) {
  const base = (state.harmony + state.fairness) / 2;
  return Math.round(clamp(base + (state.kitty >= 0 ? 10 : -20), 0, 100));
}
export const eventText = (e, s) => (typeof e.text === 'function' ? e.text(s) : e.text);

/* ---------------- Overall ---------------- */

export const totalScore = (scores) => Object.values(scores).reduce((a, b) => a + (b || 0), 0);
export function achievement(total) {
  if (total >= 370) return { title: 'Split Master', icon: '🏆', line: 'Fair, fast and the group still likes you.' };
  if (total >= 300) return { title: 'Group Hero', icon: '🌟', line: 'You keep the trip fun and the maths honest.' };
  if (total >= 220) return { title: 'Fair Friend', icon: '🤝', line: 'Solid instincts. A few euros wandered off.' };
  return { title: 'Rookie Splitter', icon: '🌱', line: 'Group money is tricky. That\'s why apps exist.' };
}
