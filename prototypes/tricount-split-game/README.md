# The Split Game (Tricount concept)

A student concept: a branded browser game about splitting money with friends. Not made by or affiliated with Tricount or bunq. It lives in `prototypes/`, so it is **not** published on my site.

## Run it

Start the `split-game` preview in Claude, or run this in this folder:

```
python -m http.server 8790
```

Then open http://localhost:8790. The admin view is at http://localhost:8790/admin.html.

## Share it (no server needed)

`share/the-split-game.html` is the whole game in one file. Send it by email or USB; the other person double-clicks it to play. After changing the game, rebuild it with:

```
node build-share.mjs
```

## What's where

| File | What it does |
|---|---|
| `index.html`, `styles.css` | The page and the look |
| `js/logic.js` | Game rules and scoring only. No screen code |
| `js/app.js` | Screens, drag and drop, animations |
| `js/api.js` | Backend adapter: demo mode now, live mode later |
| `js/config.js` | Campaign setup: passing score, dates, tries, reward on/off |
| `admin.html` | Demo funnel numbers and campaign settings |

## Levels

1. **Split the Chaos**: drag dishes to the right friend using clues; shared items go on the table.
2. **The Weekend Budget**: build a trip plan within €600; a surprise tourist tax lands when you lock it in. Many valid plans.
3. **Who Owes Whom?**: draw payments between friends until everyone is square. Best is 3 payments.
4. **The Unexpected Expense**: five event cards; choices change the pot, mood, fairness and which events come next.

Every drag also works with tap-then-tap and with the keyboard (Tab + Enter). Reduced-motion settings turn the animations off.

## Demo mode (now)

- A yellow banner says it's a demo.
- Emails stay in this browser only. Codes look like `DEMO-XXXX-XXXX` and are stamped "not valid".
- Campaign rules still apply: tries per email, one reward per email, a limited code stock, campaign dates.

## Going live (what a real backend needs)

Set `mode: 'live'` and `apiBase` in `js/config.js`. The server must provide:

- `POST /api/register` `{ email, marketingConsent, campaign }` → `{ sessionId, attemptsLeft, alreadyRewarded, campaignOpen }`
- `POST /api/finish` `{ sessionId, scores, moves }` → `{ total, passed, reward, reason, attemptsLeft }`. It should re-score from `moves`, not trust `scores`.
- `POST /api/retry` `{ sessionId }` → same shape as register
- `POST /api/track` `{ event, campaign }`: funnel counts only, no personal data

Real promo codes, emails and the passing score live on the server, never in this folder.
