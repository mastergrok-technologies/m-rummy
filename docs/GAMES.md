# Games besides rummy

Every game shares accounts, friends, invites, tables (code, password, host, seats), chat, voice, presence, alerts and the
admin page. Rummy keeps its own code; the others plug into one small layer. Built so far: **Tic Tac Toe**,
**Ludo**, **Tambola**, **Teen Patti**, **Mafia** and **Antakshari**.

Only rummy and
Teen Patti use play points; in Antakshari the other players vote on whether a song counts.

## How a table knows its game

A room with a `kind` (`tictactoe`) belongs to `server/games.php`; a room without one is rummy. `play` holds the game's own
state. The usual functions (`rummy_start`, `rummy_tick`, `rummy_leave`, `rummy_public`, `rummy_settle`, `rummy_capacity`)
hand such a room over on their first line, so polls, the admin page and account deletion need no special cases.

| Request | For a game |
|---|---|
| `POST /api/create {game, password?, invite?, bot?}` | `bot` (`easy`, `medium`, `hard`) seats a practice bot, or `bots` of them, and starts at once |
| `POST /api/action {action: "move", …}` | The move. Tic Tac Toe: `cell` 0–8, row by row. Ludo: `roll: true`, then `token` 0–3. Tambola: `claim` (`five`, `top`, `middle`, `bottom`, `house`). Teen Patti: `move` (`see`, `pack`, `bet`, `raise`, `show`, `side`, `accept`, `decline`). Mafia: `pick` (a player, at night), `ready: true` (by day), `vote` (a player or `none`). Antakshari: `letter` (the song ended on it) or `pass: true`, then `vote` (true or false) from the others |
| `start`, `addBot`, `removeBot`, `leave`, `chat`, `voice` | As in rummy. After the first game anyone seated can start the next |

Moves need the current `version`, like every table action, except in a game without turns (`together` in `GAMES`), where several
players act at once, or a move that never waits for a turn (`KIND_free`), such as looking at your cards. Turn time is the admin's turn-time setting; a missed turn is
played automatically. After two missed turns in a row a player's turns last 8 seconds until they move again. Leaving during a game gives it up.

**Older clients.** Each request names the games the client can draw in an `X-Games` header. Tables and invites of any other
game are left out, and joining one by code asks the player to update. So a phone app from before a game never meets it.

**Records.** `users[id].games[kind]` counts played, won and drawn, for games with at least two accounts at the start. It is
apart from rummy's wins, badges and leaderboard. A game with fewer than two accounts is not counted. Play points move only in a game with a
`KIND_settle`, which runs once per finished round under the storage lock. So far that is Teen Patti.

## Adding a game

1. `server/KIND.php` with the five functions listed at the top of `server/games.php` (and the optional ones), and a line in `GAMES`.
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

## Teen Patti

Three to six players, three cards each from one pack. Everyone puts in 10 to start.

- On your turn: pack, bet, or raise (double the stake). A blind player pays the stake, a player who has looked pays double. The stake starts at 10 and stops at 80.
- Looking at your cards is free and allowed at any time. Until you look, the server does not send them, not even to you.
- Ranking: trail, pure sequence, sequence, colour, pair, high card. A-K-Q is the best sequence, A-2-3 the second. Suits never decide.
- Show: with two left, either pays their bet and both show. On equal hands the player who asked loses.
- Side show: with three or more left, a player who has looked may pay their bet and ask the player before them, if that player has looked too.
  They can decline. The lower hand packs, the asker on a tie. Only those two see the cards.
- The pot stops at 1,000. The bet that fills it, or a bet with a player's last points, makes everyone left show; equal hands share the pot.
- Time running out packs (or declines a side show). Leaving packs, and what was put in stays in the pot. The last player in wins without showing.

**Play points.** Only when everyone at the table is a person with an account. With a bot it is pretend chips, 1,000 a round each, so
nobody can earn points from bots. Nobody puts in more than they held when the round started, and a player with fewer than 10 sits it out.
Points move once, at the end: each pays what they put in (never more than they still hold) and the winners get exactly that. The entries
are `teenpatti:<roundId>:<account>` in the points history, with `kind`. They do not count for the leaderboard.

Bots look only at their own cards, and only after choosing to look. Easy is careless; medium guesses its chances roughly; hard weighs them against the pot.

## Mafia

Five to twelve players, people or bots, each with a secret role: one Mafia, two from 8 players, three with 12; one Doctor, one Detective, the rest Villagers.

- **Night** (40 s): the Mafia choose whom to kill and must agree, or one of their choices is drawn when the time is up. The Doctor saves one player, not the same one
  two nights running. The Detective checks one player and learns at once whether they are Mafia. The night ends early once every person with a job has acted.
- **Day** (90 s): talk. The vote starts early once more than half of the people alive are ready.
- **Vote** (40 s): open votes, for a player or for nobody. The most votes go out; on equal votes nobody does. It ends early once every person has voted.
- A player who is killed, voted out or leaves shows their role. The town wins without Mafia, the Mafia once it is half of those alive. The whole side wins, its dead too.
- The chat is closed at night and for players who are out (`mafia_hush`). Voice goes straight between the players, so there it is only a rule of the game.
- `mafia_public` sends a player their own role, and the Mafia their partners and choices. Roles of others come only once out or at the end. Players who are out are told no more than before.
- Bots never keep anyone waiting: they act when the phase ends. Nights with no person on duty last 9 seconds, and every phase 4 once no person is alive.
  A detective bot votes for the Mafia it found; other bots often follow the votes so far, hard ones most.

## Antakshari

Three to ten people, never bots (`people` in `GAMES`). They sing on voice or in one room; the server only keeps the letter, the turns and the votes.

- **Sing** (90 s): the singer starts from the letter shown and taps the letter the song ended on (A to Z without Q and X), or passes. The first letter is an easy one by chance.
- **Vote** (20 s): everyone else says whether it counts. It is decided as soon as more votes cannot change it; equal votes, or none, are in the singer's favour.
- A song that counts is a point and hands on its last letter. Otherwise the next player gets the same letter.
- Everyone has three turns (`ANTAKSHARI_TURNS`). The most songs win, and equal singers share it. If no song counted nobody wins.
- In the vote it is nobody's turn (`game_turnless`), so it costs the singer no missed turn and calls nobody back. A singer who leaves hands on the letter.
- Nothing about a song is stored except its letters, who sang and the votes.

## Tests

`test/games.php` (seats, records, old clients, Tic Tac Toe), `test/ludo.php`, `test/tambola.php`, `test/teenpatti.php`, `test/mafia.php`, `test/antakshari.php`, `test/ui-modules/games.test.mjs`, `test/ui/games.test.mjs`.
