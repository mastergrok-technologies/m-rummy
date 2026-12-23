# Daily bonus and streak

A free play-points bonus, claimed once per day from the **Daily bonus** card on the home screen's Play tab. It helps players recover now that Points rummy losses take play points.

## Rules

- One claim per India calendar day. The day turns over at midnight IST, the same for every player.
- Day *n* of an unbroken streak pays 100 × *n*: +100, +200, … +700. From day 7 on, each day pays +700 for as long as the streak continues.
- Claiming on consecutive days keeps the streak. Missing a whole day starts again at day 1 (+100).
- Daily bonuses appear in Points history under **Bonus** (with the welcome bonus). They never count on the leaderboard, which ranks points won from other players.

## Server (`server/accounts.php`)

- `rummy_bonus_status($user, $now)` returns `{ available, streak, day, amount, nextAmount, capDay, resetsAt }`. It is part of every account summary, so the card updates with the normal ~1.2 s poll (and on other devices).
- `rummy_claim_bonus` pays through `rummy_credit` with event ID `daily:<userId>:<YYYY-MM-DD>`, type `daily`, and stores `bonusDay` and `bonusStreak` on the user. A second claim the same day is refused, so double taps and two devices never pay twice. The profile never returns `bonusDay`/`bonusStreak`.
- Route: `POST /api/bonus` with exactly `{ "claim": true }`. It needs a signed-in account (401), POST only (405), and is rate limited to 10 a minute. It returns `{ claimed, streak, account }`.
- Constants: `RUMMY_DAILY_STEP` (100), `RUMMY_DAILY_CAP_DAY` (7), `RUMMY_IST_OFFSET_MS`.

## Client

`dailyBonusMarkup` in `public/ui/home.js` renders the card: a 7-step streak track (gold for days claimed, an outlined step for today), a **Claim +N** button or "+N claimed today · Come back tomorrow for +M". `app.js` patches `#home-bonus` when the account summary changes, claims with one request, plays the win sound and shows a toast. A refused claim shows the server's message and the next poll restores the true state.

## Tests

`test/accounts.php` (IST day boundary, amounts and cap, once per day, streak reset, history tab, leaderboard exclusion, privacy), `test/rounds.php` (route method and body), `test/ui-modules.test.mjs` (card states) and `test/ui.test.mjs` (claim, figures, refused claim at 390 px and 320 px).
