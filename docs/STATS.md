# Stats and badges

Players see how they play and collect badges for milestones. **Side menu → Stats & badges**, or **My Account → Stats & badges** (a page inside the profile dialog, `data-view="stats"`).

## Stats (`server/stats.php`)

`users[id].stats` is updated once for every finished round or deal a registered player is dealt into, practice rounds included (from `rummy_record_round`, which already runs once per round), and once per won Pool/Deals game (from `rummy_record_award`).

| Field | Meaning |
| --- | --- |
| `played`, `won`, `winRate` | Rounds and deals played and won; the rate is a whole percent |
| `streak`, `bestStreak` | Current and best run of round wins; any loss or drop resets the current one |
| `declared` | Wins by a valid declaration (not last player standing) |
| `dropped` | Rounds you dropped |
| `lowestPenalty` | Your lowest penalty in a round you lost without dropping |
| `biggestWin` | Most play points collected in one win (a Points round or a Pool/Deals game) |
| `gamesWon` | Pool and Deals games won |
| `modes` | `{ points, pool, deals }` rounds played and won |

Players who existed before stats are seeded once by `rummy_migrate` from their `roundsPlayed` and `wins`; `since` records when counting began.

## Badges

`users[id].badges` maps a badge to the time it was first earned (`rummy_check_badges`, after each round, game award, daily bonus claim and new friendship). They are never taken away.

| Key | Title | Earned by |
| --- | --- | --- |
| `first_win` | First win | Winning any round |
| `streak_5` | On a roll | 5 round wins in a row |
| `wins_25` | Seasoned | 25 round wins |
| `lightning` | Lightning | Winning by declaration within your first 3 turns |
| `big_pot` | Big pot | Collecting 150+ play points in one win |
| `bot_breaker` | Bot breaker | Winning a round with a Hard practice bot at the table |
| `all_rounder` | All-rounder | Winning a round in Points, Pool and Deals |
| `champion` | Champion | Winning a whole Pool or Deals game |
| `regular` | Regular | A 7-day daily bonus streak |
| `friendly` | Friendly | Your first friend |

The profile response carries `stats` (`rummy_stats_view`: the figures, `modes` and every badge with `earnedAt` or null). Raw `stats` and `badges` fields are never returned.

## Tests

`test/stats.php` (seeding, counting, streak reset, lowest penalty, each badge, idempotent settlement, profile shape), `test/ui-modules/stats.test.mjs` (page markup) and `test/ui/stats.test.mjs` (menu and My Account entry, back focus, at 390 and 320 px).
