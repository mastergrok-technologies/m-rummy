# Quick Play

One tap from the home screen seats a signed-in player at a table in their chosen mode, with no codes or invites.

## What players see

- **Home → Play tab → Quick Play.** Pick Points, Pool 101, Pool 201 or Deals 2 (remembered on the device, `mr-quick-mode`) and tap **Play now**.
- You land in the waiting room of a Quick Play table. A banner counts down: "First deal in 12 s". Alone, it adds "practice bots fill empty seats".
- After each result the banner reads "Next deal in 15 s". Leave between rounds as usual.
- Quick tables keep their mode (the mode picker is hidden; `setMode` is refused). The host can still deal early, add bots or invite friends.

## Matching (`server/quickplay.php`)

- `rummy_quick_play` looks for open quick tables in the same mode and target: not playing, no game in progress, no password, fewer than 6 seats, at least one human. It joins the one with the most humans waiting. Already waiting at one in that mode? It returns that table.
- Otherwise it opens a new quick table with you as host. With a host access code configured (`create_room_key`), Quick Play can join tables but not open them.
- The usual limits apply: 3 tables per player and `max_rooms`.

## Dealing by itself

`rummy_quick_tick` runs on every poll of a quick table, after turns and settlement (`rummy_tables_view` and the room route):

| When | Deal at |
| --- | --- |
| A table opens | 20 s later (`RUMMY_QUICK_FILL_MS`) |
| A second player joins the waiting room | within 8 s (`RUMMY_QUICK_GATHER_MS`); at once when 6 are seated |
| A round or deal finishes | 15 s after the result (`RUMMY_QUICK_NEXT_MS`), scheduled once per round |

When the deal is due: a finished Pool or Deals game starts a new game; a player alone gets two Medium bots (up to 3 seats); then the host's deal runs with the configured point value. A deal that cannot start never fails the poll.

Other new tables wait for their host, with one exception: a player alone in the waiting room for 2 minutes (`RUMMY_ALONE_MS`, counted from the last thing that happened there) gets one Medium bot and the first round is dealt.

The room view and table list carry `quick`, and the room view `quickStartAt` (server time). The client counts down with the server clock offset.

## Route

`POST /api/quickplay` with `{ mode, target }`: needs an account (401), POST only (405), 10 a minute. Returns the table view.

## Tests

`test/quickplay.php` (opening, matching by mode, private and locked tables never matched, full tables skipped, bots for a lone player, two-player deal, next round after the result, new pool game, mode lock, table cap, access code, route), `test/ui-modules/quick-play.test.mjs` (card, banner, waiting room) and `test/ui/quick-play.test.mjs` (pick a mode, Play now, countdown at 390 and 320 px).
