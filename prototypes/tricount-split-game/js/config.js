// Campaign setup. In live mode the server holds the real version of this
// (and the promo code inventory). The browser copy only drives the UI.
// Promo codes are NEVER stored in this file.

export const CAMPAIGN = {
  id: 'split-game-2026',

  // 'demo' = simulated backend in this browser, fake labelled codes.
  // 'live' = calls apiBase (see README for the endpoints it must provide).
  mode: 'demo',
  apiBase: '',

  passingScore: 260,        // out of 400 (4 levels x 100)
  rewardAvailable: true,
  startsAt: '2026-11-01',
  endsAt: '2027-01-31',
  maxAttemptsPerEmail: 3,   // full plays allowed per email
  oneRewardPerEmail: true,

  // Demo only: how many simulated codes the fake inventory holds.
  demoCodeInventory: 25,

  downloadUrl: 'https://www.tricount.com/',
};
