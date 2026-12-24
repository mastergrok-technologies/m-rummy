# Player accounts and persistent play points

## What a player sees

Create an account with a display name, a unique username, and a password. Usernames are case-insensitive and contain 3–24 letters/numbers/underscores. Passwords must be at least 10 characters and at most 128 UTF-8 bytes. The app asks for password confirmation before signup. Keep the username/password safe; this private app does not provide email verification or self-service forgotten-password recovery.

Every new account starts with **10,000 play points**, granted once. The header shows the current balance; tap it to open the profile with wins, human rounds played, points earned, and paginated points history. The balance stays current on every screen: the table list that every open page polls about every 1.2 seconds carries the account's balance and stats, so the header, the home balance, the table header and an open profile update within a couple of seconds of a win at any table, including a round settled at another table (by an opponent's drop or a practice bot's declaration) while you are elsewhere: another table, the home page or a second device. An open profile reloads its history once when a new round settles, waiting while you have a history entry expanded. Signing out or using another device does not reset anything: sign in to the same account. Profile data has no automatic expiry, even after the 30-day session or 24-hour room expiry. Its durability depends on preserving and backing up the private server data directory.

## How play points move (Points rummy rules)

Play points move like real Points rummy: **each loser pays their round penalty to the winner.**

| Event | Profile balance |
| --- | --- |
| New account | +10,000 once |
| Win a Points round against two registered humans holding 45 and 80 penalty points | +125 |
| Lose a Points round with a 45-point hand | −45 |
| Drop before your first turn / later | −20 / −40 (Pool 201: −25 / −50) |
| Beat only practice bots | No change |
| A practice bot wins | Each registered player loses what they owe; nobody receives it. Bot-only practice never changes profile wins or rounds |
| Win a Pool or Deals game | + the sum of every other registered player's final total |
| Lose a Pool or Deals game, or leave it early | − your final total, once, when the game ends |
| Rounds inside a Pool or Deals game | No change until the game ends |

- **Who pays.** Only registered humans captured when the round (Points) or the game's first deal (Pool, Deals) was dealt pay or are paid. Bots never pay or receive: when a bot wins, the humans still pay and the points are gone, and a bot's penalty pays nobody.
- **Never below zero.** A loser pays at most what they hold, and the winner receives exactly what was paid (`rummy_payouts` in `server/accounts.php`).
- **Point value.** Each penalty point is worth `point_value` play points (`server/config.php`, 1–100, default 1). The value is captured when the round or game is dealt. Rooms dealt before this change settle at 1. The old `win_points_per_opponent` setting is accepted but no longer used.
- **Pool and Deals** pay once per game. Players who leave a game early still pay the total they had when they left (`game.departed`). Event IDs are `game:<gameId>:<userId>`; Points rounds use `round:<roundId>:<userId>`, so repeated polls never move points twice.
- **Results** say who collected how much and why ("Priya collects +125 play points: each player pays their round penalty."), and your own card shows "Play points won +125" or "Play points paid −45". Practice and bot-won rounds say so.
- **Passbook** shows wins in green (+125), payments in red (−45) and rounds that moved nothing as a grey 0.

These are **play points with no cash value**. Players cannot buy, transfer, redeem or withdraw them.

**At the table**, "Current" on your own seat is what your 13-card hand would cost if the round ended now (computed by the server and sent only to you). Opponents show "Current : –" until the round ends, so their hand values never leak; a dropped player shows their drop penalty. After the round, every seat shows its real round penalty.

The server records both the winner's credit and every eligible human's round/win statistics once. The points history includes the signup bonus, wins with positive amounts, and losses with negative (or zero) amounts. All history remains in private storage; the profile displays 20 entries per page.

## Upgrading from the guest-only release

**No database migration command or MySQL setup is required.**

1. Finish current rounds if possible. Back up `server/config.php` and the complete private `data/` directory through Hostinger File Manager.
2. Upload all public/server files from the new release together. In particular, include the changed `public_html/.htaccess`, browser files, and new `server/accounts.php`. Keep your existing private configuration and data.
3. Optionally add `'point_value' => 1` to `server/config.php`. Configurations without it use 1.
4. Open the hosted site. The first API request locks storage, copies the original `state.json` to a private `state.v1.<timestamp>.<random>.backup.json`, and upgrades to schema version 2. If backup or save fails, the API reports an error instead of resetting your games.
5. Existing rooms, seats, hands, room history, and sessions remain. A guest can use **Create your profile**, register, and retain the same seat. Login to a different existing account requires leaving a legacy guest table first. Guest-only rounds already dealt before the upgrade receive no retroactive rewards. New rounds capture registered participants normally.
6. Verify signup grants exactly 10,000. Play a two-account round and drop the losing player before their first turn: the winner should show 10,020, and the loser 9,980. Refresh several times to verify the credit does not repeat. Sign out and back in, including on a second browser/device, to verify the balance and seat survive.

The migration is idempotent: subsequent requests do not create new bonuses or repeat the upgrade. The application refuses to open a save marked with a newer schema version. Do not roll back to the old guest-only server code on upgraded data; restore matching old code and the complete pre-upgrade state backup while the site is stopped. That rollback discards all accounts/progress created since the backup, so prefer fixing forward.

## Security and backups

Account passwords are hashed server-side using PHP's password hashing API with a fixed-length SHA-256 prehash; plaintext passwords are never saved. Authentication rotates the browser's random bearer cookie and CSRF token. Login/signup are rate-limited. Profile endpoints always return the authenticated account's data and do not accept another player's account ID. Balances and award amounts cannot be set by browser requests.

The existing separate file lock and atomic temporary-file rename cover account changes, round settlement, and saved game state. The same round's immutable event IDs prevent duplicate rewards and stats on retries or polling. Rooms and sessions may expire, but accounts and point-event history are retained.

Protect and back up the entire private `data/` directory, including `state.json`. It now contains password hashes, session credentials, and the authoritative points ledger as well as live hands. Keep it outside the document root; never publish it, upload it into `public_html`, or commit it to Git. Keep all migration backups private too. This remains a single-server friends-and-family app; large public deployments and multi-server state sharing need a database and additional account/abuse controls.

## Account avatar and round details

The profile now includes five bundled avatar choices, stored on the account and
shown in the header and at joined tables. Save does not change game versions,
timers, credentials or points. History filters show All activity, Wins, Other
rounds or the Welcome bonus, with 20 entries per page. Expand a row for its facts.
Newly settled human rounds retain your own penalty summary after room expiry;
older rows explicitly identify unavailable details. See [ACCOUNT_UI.md](ACCOUNT_UI.md)
for endpoint contracts, compatibility, privacy and reference-design limitations.
