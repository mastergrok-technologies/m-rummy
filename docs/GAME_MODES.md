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
- During play the mode shows in the table's top banner (`data-header-mode`, in
  place of the round: "Pool 101 · Deal 3", "Deals 2 of 3", "Deals 3 ·
  Tie-break"; Points keeps "Round N"). The room heading's `.mode-badges`
  (`data-room-game-mode`) carries it in the waiting room and after a round. It
  also shows on the home table cards (`data-table-mode-label`) and in Table info.
- The control bar's Drop button shows the mode's cost ("Drop · 25" in Pool 201).
- On the in-game seats a knocked-out player's round-score chip becomes "Out ·
  <total>" and a tie-break sit-out's becomes "Sitting out" (ordinary drops keep
  "Current" and "Dropped"). Your own pill in the control bar adds "Out ·
  watching" or "Sitting out".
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
- Drops cost 20 / 40, as in every mode. The 80 cap per deal is
  unchanged. The server sends `dropPenalties: [first, middle]`, and the Drop
  button, drop confirmation and Table info all read it. In pool, the drop
  confirmation says when the drop would take you to the limit and out of the game.
- When only one player is not eliminated, the **game is over** and that player
  wins (`reason: 'last-standing'`). The same happens between deals if
  contenders leave until only one is left. The host cannot remove practice bots
  while a game is in progress (a bot can be a contender), only between games.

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
   used for play points), `pointValue` (the configured point value), `departed` (participants who left, with their totals), and
   `eliminations`. Totals, eliminations and sit-outs are reset.
2. Each later "Deal next round" increments `game.deal`. Players who are out or
   sitting out are marked `spectator` and `dropped`, get no cards, and the first
   turn skips them. `rummy_next`, `rummy_drop`, `rummy_tick` and the bots work
   as before because spectators count as dropped. Spectators are left out of the
   round's `result.scores`.
3. `rummy_finish` calls `rummy_game_after_deal`, which handles eliminations, the
   deals count and tie-breaks, and ends the game when it is decided
   (`rummy_game_end`: `over`, `winner`, `winnerName`, `reason`, `standings`).
4. While a game is in progress nobody can join, the host cannot add or remove
   practice bots, and the mode cannot change (even if a forced deploy sent the
   table back to the waiting room). Joining between games is allowed, and anyone
   seated at the next game's first deal is in its payout list.
5. After the game ends, Deal is refused. The host taps **Start a new game**
   (`newGame` action). It resets totals, eliminations and seats, clears
   `game`, keeps the mode and returns the table to the waiting room, where the
   host can change the mode before dealing again.

`rummy_public` adds `mode`, `target`, `dropPenalties` and a public `game`
summary (`deal`, `over`, `tiebreak`, `tied`, `winner`, `winnerName`, `reason`,
`standings`, `eliminations`, `award`). The participant snapshot and the game ID
are never sent. Hands stay private as before. `rummy_tables_view` adds `mode`,
`target`, `gameDeal` and `gameOver` to each table summary.

A forced deploy (`tools/install-release.php --cancel-rounds`) returns a table
mid-deal to the waiting room. For pool and deals it also rewinds `game.deal` by
the cancelled deal, so the game never ends early; a game cancelled on its first
deal is cleared. The host deals again to replay that deal.

## Friends tables

`create` also takes `seats` (2–6, or 0 when the host deals) and `value` (1–100 play points per card point). With `seats`
set, the table holds exactly that many people, takes no bots, and the first round is dealt when the last one joins
(`rummy_table_terms`, the join route). After that a Points table deals the next round 20 seconds after each result (the host can deal sooner);
in Pool and Deals the host deals each round.

**Late friends (Pool only, `server/late-join.php`).** The host can start with two or more players instead of waiting for every
seat. A friend who joins while the game is on is seated as `late`, watches the current deal and plays from the next one,
starting with the highest total of the players still in the game at that moment. They win or pay play points like everyone else
once dealt in; if the game ends first, they were never in it. Someone who left the game cannot rejoin it, so leaving never
lowers a score.

A player who dropped or is out can watch the friends still playing: the Watch button steps through their hands (`rummy_watch`,
sent only to that player; never at Quick Play tables, and bots are left out).

If voice is set up (docs/VOICE_CHAT.md), everyone at a friends table joins the call by themselves when the cards are dealt,
muted, with only a Mute/Unmute button (`voiceCommand('auto')` in `public/app/sync.js`).

**Share points.** After a round, everyone at a friends table can share the points as a plain message
(`public/ui/score-summary.js`, used by the website and the app). It holds names and points, never cards or the table code.

## Play points

| Mode | When points are paid | Amount |
| --- | --- | --- |
| Points | Every round | Each eligible loser pays round penalty × `pointValue` to the winner |
| Pool, Deals | Once, when the game ends | Each eligible player (captured at the **first** deal, including any who left) pays final total × `pointValue` to the winner |

Payments never take a balance below zero, and the winner receives exactly what was paid. See [PROFILES.md](PROFILES.md).

- Pool and deals rounds settle with `pointsAward.deferred = true` and amount 0.
  The results say "Play points move when the game ends: every player pays their final total to the winner."
- At game end `rummy_settle_game` (in `server/accounts.php`) credits the winner
  with event ID `game:<gameId>:<userId>` and type `win`. Every other eligible
  human gets a `loss` event with the same ID pattern, for minus what they paid. `roundsPlayed`
  goes up once per game for each eligible human, and `wins` once for the winner.
  The events carry a `game` object (mode, target, deals, winner, reason, your
  final total, your elimination deal, whether you left) that the Passbook shows.
- Leaving the table settles it before anything else, so a game that ends
  because the last human leaves (a bot is left standing) still records every
  participant's game played before the empty room is removed.
- It is idempotent. `game.settled` stops repeat work, and the event IDs stop
  duplicate credits even if that flag were lost, so polls on any device or table
  can safely call `rummy_settle`.
- Bot-only games, and games with fewer than two registered humans at the first
  deal, pay no winnings. When a bot wins, every registered human still pays what
  they owe and nobody receives it; practice never changes wins or rounds played.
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

- `GET /api/leaderboard?period=week|all`, with `&friends=1` for only you and your friends (used by the phone app). This is a new route in the
  `rummy_api()` allowlist, the `.htaccess` RewriteRule and `rummy_handle()`. It
  needs a signed-in account (401 otherwise), accepts GET only (405) and is rate
  limited to 30 per minute.
- `rummy_leaderboard()` makes one pass over `pointEvents`. It counts `win`
  events with a positive amount in the period: the last 7 days (rolling) or all
  time. The signup bonus and losses (negative or zero amounts) never count. Users are ranked by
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
- Node: `test/ui-modules/` covers the mode pills, banner, labels,
  results, tie notes, arrange helper and leaderboard markup.
- Browser: `test/ui/` covers creating with a mode (390 and 320 px),
  Arrange, pool banner and game over, deals tie results, and the leaderboard
  tabs and error retry (390 and 320 px). Set `MODE_SCREENSHOT_DIR` to save phone
  screenshots.

## Known limits

- If every contender leaves between deals (for example the last two tied
  players in a deals tie-break), the game ends with no winner. Nobody is paid,
  and the remaining registered participants get a 0-amount game record.
- In Arrange, jokers (printed, or the wild rank outside a pure run) are listed
  at the end of their group, not in the gap they fill.
