# Games besides rummy

Every game shares accounts, friends, invites, tables (code, password, host, seats), chat, voice, presence, alerts and the
admin page. Rummy keeps its own code; the others plug into one small layer. Built so far: **Tic Tac Toe**, **Ludo** and **Tambola**.

Planned, in this order: Teen Patti, Mafia (Werewolf), Antakshari. Decided so far: only rummy and
Teen Patti use play points; in Antakshari the other players vote on whether a song counts.

## How a table knows its game

A room with a `kind` (`tictactoe`) belongs to `server/games.php`; a room without one is rummy. `play` holds the game's own
state. The usual functions (`rummy_start`, `rummy_tick`, `rummy_leave`, `rummy_public`, `rummy_settle`, `rummy_capacity`)
hand such a room over on their first line, so polls, the admin page and account deletion need no special cases.

| Request | For a game |
|---|---|
| `POST /api/create {game, password?, invite?, bot?}` | `bot` (`easy`, `medium`, `hard`) seats a practice bot, or `bots` of them, and starts at once |
| `POST /api/action {action: "move", …}` | The move. Tic Tac Toe: `cell` 0–8, row by row. Ludo: `roll: true`, then `token` 0–3. Tambola: `claim` (`five`, `top`, `middle`, `bottom`, `house`) |
| `start`, `addBot`, `removeBot`, `leave`, `chat`, `voice` | As in rummy. After the first game anyone seated can start the next |

Moves need the current `version`, like every table action, except in a game without turns (`together` in `GAMES`), where several
players act at once. Turn time is the admin's turn-time setting; a missed turn is
played automatically. After two missed turns in a row a player's turns last 8 seconds until they move again. Leaving during a game gives it up.

**Older clients.** Each request names the games the client can draw in an `X-Games` header. Tables and invites of any other
game are left out, and joining one by code asks the player to update. So a phone app from before a game never meets it.

**Records.** `users[id].games[kind]` counts played, won and drawn, for games with at least two accounts at the start. It is
apart from rummy's wins, badges and leaderboard. Games with bots are not counted, and no play points move.

## Adding a game

1. `server/KIND.php` with the five functions listed at the top of `server/games.php`, and a line in `GAMES`.
   `KIND_public` must never include what a player may not see.
2. `public/ui/games/KIND.js` (name, players, lead, rules, `board`, `badge`) and a line in `catalog.js`. Any button with
   `data-game-move='{…}'` sends that move. Pieces use `data-piece`, `data-x` and `data-y` (percent): `app/games.js` places and
   moves them, because the site's security policy blocks `style` attributes. Board styles go in `styles/12-games.css`.
3. Phone app: a `Board` and `Badge` in `MobileNative/src/games/`, listed in `boards.js`. Names, rules and the status line come
   from the website's files.
4. The server and website files in the `check` script. `test/ui-modules/games.test.mjs` and the app's `test/games.test.mjs` fail until the
   lists agree.

## Tic Tac Toe

Two players. X opens, and the opening turn changes hands every game. Bots: easy plays anywhere, medium wins or blocks when
it can, hard never loses.

## Ludo

Two to four players, people or bots in any mix; two sit opposite. The server rolls.

- A six brings a token out. A six, a capture or a token reaching home rolls again. Three sixes in a row lose the turn.
- Landing on another player's token sends it to its yard, except on the eight safe squares (four starts, four stars). There are no blocks.
- Home needs the exact number. The first player with four tokens home wins and the game ends.
- When only one move is possible it is made at once. A player who leaves takes their tokens along; the last one left wins.
- Bots: easy moves anything; medium captures, gets home and brings tokens out; hard also stays out of reach.

Places count from each player's own start: -1 yard, 0–50 track, 51–55 home path, 56 home. `server/ludo.php` and
`public/ui/games/ludo.js` share that numbering.

## Tambola

Two to ten players, people or bots, one ticket each: 15 numbers, five in a row, one to three in a column.

- A number is called every 6 seconds while anyone has the table open. The server draws it at that moment, so the saved state never holds the order.
- Prizes: Early Five, Top, Middle and Bottom Line, Full House. The server checks each claim against the numbers called.
- Players who claim the same prize before the next number share it; a first claim holds the next number back at least 4 seconds.
- A wrong claim is announced, and that player waits for the next number before claiming again.
- Full House ends the game. After the 90th number there are 20 seconds left to claim.
- Each player sees only their own ticket. Marks stay on the device (`sessionStorage`); "Mark for me" does it automatically. "Read numbers aloud"
  uses the device's own voice.
- Bots notice numbers late: hard at once, medium 2 numbers, easy 4.

## Tests

`test/games.php` (seats, records, old clients, Tic Tac Toe), `test/ludo.php`, `test/tambola.php`, `test/ui-modules/games.test.mjs`, `test/ui/games.test.mjs`.
