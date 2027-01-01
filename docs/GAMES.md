# Games besides rummy

Every game shares accounts, friends, invites, tables (code, password, host, seats), chat, voice, presence, alerts and the
admin page. Rummy keeps its own code; the others plug into one small layer. **Tic Tac Toe** is the first.

Planned, in this order: Ludo, Tambola (Housie), Teen Patti, Mafia (Werewolf), Antakshari. Decided so far: only rummy and
Teen Patti use play points; in Antakshari the other players vote on whether a song counts.

## How a table knows its game

A room with a `kind` (`tictactoe`) belongs to `server/games.php`; a room without one is rummy. `play` holds the game's own
state. The usual functions (`rummy_start`, `rummy_tick`, `rummy_leave`, `rummy_public`, `rummy_settle`, `rummy_capacity`)
hand such a room over on their first line, so polls, the admin page and account deletion need no special cases.

| Request | For a game |
|---|---|
| `POST /api/create {game, password?, invite?, bot?}` | `bot` (`easy`, `medium`, `hard`) seats a practice bot and starts at once |
| `POST /api/action {action: "move", …}` | The move. Tic Tac Toe: `cell` 0–8, row by row |
| `start`, `addBot`, `removeBot`, `leave`, `chat`, `voice` | As in rummy. After the first game anyone seated can start the next |

Moves need the current `version`, like every table action. Turn time is the admin's turn-time setting; a missed turn is
played automatically. Leaving during a game gives it up.

**Older clients.** Each request names the games the client can draw in an `X-Games` header. Tables and invites of any other
game are left out, and joining one by code asks the player to update. So a phone app from before a game never meets it.

**Records.** `users[id].games[kind]` counts played, won and drawn, for games with at least two accounts at the start. It is
apart from rummy's wins, badges and leaderboard. Games with bots are not counted, and no play points move.

## Adding a game

1. `server/KIND.php` with the five functions listed at the top of `server/games.php`, and a line in `GAMES`.
   `KIND_public` must never include what a player may not see.
2. `public/ui/games/KIND.js` (name, players, lead, rules, `board`, `badge`) and a line in `catalog.js`. Any button with
   `data-game-move='{…}'` sends that move. Board styles go in `styles/12-games.css`.
3. Phone app: a `Board` and `Badge` in `MobileNative/src/games/`, listed in `boards.js`. Names, rules and the status line come
   from the website's files.
4. The server and website files in the `check` script. `test/ui-modules/games.test.mjs` and the app's `test/games.test.mjs` fail until the
   lists agree.

## Tic Tac Toe

Two players. X opens, and the opening turn changes hands every game. Bots: easy plays anywhere, medium wins or blocks when
it can, hard never loses.

## Tests

`test/games.php` (rules, seats, records, old clients), `test/ui-modules/games.test.mjs`, `test/ui/games.test.mjs`.
