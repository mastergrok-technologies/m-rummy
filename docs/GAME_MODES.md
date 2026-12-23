# Game modes, Arrange and the Leaderboard

M Rummy offers three ways to play 13-card rummy at a private table, a one-tap
"Arrange" helper for your own hand, and a play-points leaderboard. Every rule
below is enforced by the PHP server. The browser only shows it.

## Choosing a mode

The **Create table** sheet has a "Game mode" row of segmented pills:
**Points** (default), **Pool 101**, **Pool 201** and **Deals**. Deals adds a
second row with **2**, **3** or **6** deals.

- The create request sends `mode` (`points` | `pool` | `deals`) and `target`
  (0 for points; 101 or 201 for pool; 2, 3 or 6 for deals). `rummy_mode()` in
  `server/game.php` validates both, and anything else is rejected. Numeric strings
  such as `"101"` are accepted.
- The room stores `mode`, `target` and `game` (`null` until the first deal of a
  pool or deals game).
- In the waiting room the host can change the mode (`setMode` action) before a
  game's first deal. Guests see the chosen mode and its one-line description.
- The mode shows on the table banner (`.mode-badges` in the room heading, for
  example "Pool 101 · Deal 3 · 2 still in"), on the home table cards
  (`data-table-mode-label`), in the waiting room and in Table info.
- **Migration:** rooms saved before this feature become Points rooms. Seats get
  `spectator`, `eliminated` and `sitOut` defaults. `rummy_room_upgrade()` runs
  inside `rummy_migrate()` on every load. It only fills missing keys, so it is
  idempotent, and the schema version stays at 2 (no backup or upgrade step).

## Points (unchanged)

Each round stands alone: penalties add to the running table total as before, and
the round winner earns play points as soon as the round settles. Drops cost 20
(first) or 40 (middle), and the 80-point round cap applies.

## Pool 101 / Pool 201

- Penalty totals carry over between deals, exactly like the table total in
  Points.
- After each deal, every dealt-in player whose total is **≥ the target** is
  **eliminated** (`eliminated` = the deal number). Eliminated players stay seated
  as spectators. They are not dealt into later deals, and they may leave at any
  time, even mid-deal (the turn index is adjusted).
- Drops: Pool 101 costs 20 / 40, Pool 201 costs 25 / 50. The 80 cap per deal is
  unchanged. The server sends `dropPenalties: [first, middle]`, and the Drop
  button, drop confirmation and Table info all read it.
- When only one player is not eliminated, the **game is over** and that player
  wins (`reason: 'last-standing'`). The same happens between deals if
  contenders leave (or the host removes a bot) until only one is left.

## Deals (2, 3 or 6)

- Exactly `target` deals are played. After the last one, the lowest total wins
  (`reason: 'lowest-total'`).
- **Tie:** the tied players play one extra deal. Everyone else gets `sitOut` and
  watches. This repeats until a single player has the lowest total
  (`reason: 'tiebreak'`).
- Drops are 20 / 40, as in Points.

## Game lifecycle (pool and deals)

1. The host deals as usual. The first deal creates `room.game`: a random `id`,
   `deal` counter, `participants` (registered humans seated at that first deal,
   used for play points), `perOpponent` (the configured win points), and
   `eliminations`. Totals, eliminations and sit-outs are reset.
2. Each later "Deal next round" increments `game.deal`. Players who are out or
   sitting out are marked `spectator` and `dropped`, get no cards, and the first
   turn skips them. `rummy_next`, `rummy_drop`, `rummy_tick` and the bots work
   as before because spectators count as dropped. Spectators are left out of the
   round's `result.scores`.
3. `rummy_finish` calls `rummy_game_after_deal`, which handles eliminations, the
   deals count and tie-breaks, and ends the game when it is decided
   (`rummy_game_end`: `over`, `winner`, `winnerName`, `reason`, `standings`).
4. Nobody can join or add a bot while a game is in progress. Joining between
   games is allowed.
5. After the game ends, Deal is refused. The host taps **Start a new game**
   (`newGame` action). It resets totals, eliminations and seats, clears
   `game`, keeps the mode and returns the table to the waiting room, where the
   host can change the mode before dealing again.

`rummy_public` adds `mode`, `target`, `dropPenalties` and a public `game`
summary (`deal`, `over`, `tiebreak`, `tied`, `winner`, `winnerName`, `reason`,
`standings`, `eliminations`, `award`). The participant snapshot and the game ID
are never sent. Hands stay private as before. `rummy_tables_view` adds `mode`,
`target`, `gameDeal` and `gameOver` to each table summary.

## Play points

| Mode | When points are paid | Amount |
| --- | --- | --- |
| Points | Every round, as before | `winPointsPerOpponent` × (eligible humans dealt in − 1) |
| Pool, Deals | Once, when the game ends | `winPointsPerOpponent` × (eligible humans at the game's **first** deal − 1) |

- Pool and deals rounds settle with `pointsAward.deferred = true` and amount 0.
  The results say "Points are paid when the game ends."
- At game end `rummy_settle_game` (in `server/accounts.php`) credits the winner
  with event ID `game:<gameId>:<userId>` and type `win`. Every other eligible
  human gets a 0-amount `loss` event with the same ID pattern. `roundsPlayed`
  goes up once per game for each eligible human, and `wins` once for the winner.
  The events carry a `game` object (mode, target, deals, winner, reason, your
  final total, your elimination deal) that the Passbook shows.
- It is idempotent. `game.settled` stops repeat work, and the event IDs stop
  duplicate credits even if that flag were lost, so polls on any device or table
  can safely call `rummy_settle`.
- Bot-only games, and games with fewer than two registered humans at the first
  deal, earn nothing ("Practice game: no play points"). A bot winner earns
  nothing, and the humans still get their 0-amount game record.
- Results reuse the `pointsLine` patterns: credited, practice, a bot won, or no
  change.

## Arrange ("Arrange for me")

- The **Arrange** button sits next to Sort in the hand tools
  (`data-action="arrange"`, grid-and-sparkle icon). It is enabled during a round
  when you hold cards and are connected.
- It posts `action: 'arrange'` on the existing `/api/action` route.
  `rummy_arrange()` runs `rummy_analyze` on the requester's own hand only and
  returns `{ groups: [{type, ids}], loose, valid, deadwood, counts }`. It needs no
  version, changes no state and does not bump the version. Its own rate limit is
  12 per minute, on top of the normal limits.
- `arrangedGroups()` in `board-state.js` keeps only ids from your current hand,
  orders runs (ace high after a king), titles them Pure sequence, Sequence or Set,
  and builds the toast, for example "Arranged: 2 sequences (1 pure), 1 set, 3 to
  place". `app.js` saves the result through the existing groups mechanism
  (`saveGroups`, sessionStorage, `reconcileGroups`). Leftover cards show as
  "Ungrouped".

## Leaderboard

- `GET /api/leaderboard?period=week|all`. This is a new route in the
  `rummy_api()` allowlist, the `.htaccess` RewriteRule and `rummy_handle()`. It
  needs a signed-in account (401 otherwise), accepts GET only (405) and is rate
  limited to 30 per minute.
- `rummy_leaderboard()` makes one pass over `pointEvents`. It counts `win`
  events with a positive amount in the period: the last 7 days (rolling) or all
  time. The signup bonus and 0-amount losses never count. Users are ranked by
  earned points, with wins breaking ties. Exact ties share a rank.
- The response is `{ period, since, entries: [≤20 × {rank, name, avatar, earned,
  wins, you}], me, ranked }`. `me` is your own entry even outside the top 20
  (rank `null` when you have no wins in the period). Usernames, IDs, password
  hashes and balances are never included.
- On the client, the side menu has a Leaderboard row with a trophy icon. The page
  (`#leaderboard-dialog`, `ui/leaderboard.js`) follows the account pages: back
  header, white cards, navy text, green accents. It has "This week" / "All time"
  tabs, gold/silver/bronze rank badges, a green highlight on your row, a "Your
  position" card when you are outside the list, and loading (skeleton), empty
  and error (with Try again) states. Stale replies are ignored.

## Tests

- PHP: `test/modes.php` covers mode validation and migration, pool eliminations
  at exactly 101/201, spectators not dealt in, drop penalties, last player
  standing, deals end and tie-breaks, spectator turns with timeouts and bots,
  game payout once and idempotent, no per-round payout, Points unchanged, new
  game reset, arrange privacy and version, and leaderboard ranking, window,
  outside rank and privacy.
- HTTP: `test/http.test.mjs` covers the arrange action and the leaderboard's
  auth and response shape.
- Node: `test/ui-modules.test.mjs` covers the mode pills, banner, labels,
  results, tie notes, arrange helper and leaderboard markup.
- Browser: `test/ui.test.mjs` covers creating with a mode (390 and 320 px),
  Arrange, pool banner and game over, deals tie results, and the leaderboard
  tabs and error retry (390 and 320 px). Set `MODE_SCREENSHOT_DIR` to save phone
  screenshots.

## Known limits

- Eliminated or sitting-out players are still labelled "Dropped" on the in-game
  seats (`gameplay.js`), which another branch is reworking. The banner shows
  "You're out · watching", and Standings shows "Out of the game".
- A game whose contenders all leave ends without a winner and pays nothing.
