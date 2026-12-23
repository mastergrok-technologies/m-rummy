# My rounds (round history)

Players can reopen any of their last 50 finished rounds or deals, after the table is gone, and see every player's final hand, the winner's declared groups, penalties, totals and the play points the round paid.

## Where it opens

- Side menu → **My rounds**.
- My Account → **My rounds**.
- Points history → open a round entry → **See every hand** (rounds whose event ID is `round:<roundId>:<account>`; pool and deals game entries cover several deals and have no single round).

## Server (`server/round-log.php`)

- `rummy_record_round` runs inside `rummy_settle`, in the same lock and commit that marks a finished round settled, so each round is saved exactly once (keyed by `roundId`). Points rounds are saved after their award is known; pool and deals deals are saved as they finish, and the game's award is added to the final deal by `rummy_record_award`.
- `store.roundLog[roundId]` holds the public result: scores with hands (hands are public once a round ends), the winner's groups, the joker indicator, mode, target and deal, and `owners`: the registered players dealt in. Bots and spectators (players out of a pool game or outside a deals tie) are never owners.
- Each user keeps `users[id].roundLog`, newest first, capped at `RUMMY_ROUND_LOG_KEEP` (50). A record is deleted when its last owner drops it. `rummy_profile` never returns this list.
- `GET /api/rounds?offset=N` lists 20 summaries (no hands). `GET /api/rounds?id=<roundId>` returns one round, only to a player who owns it. Both replace account IDs with `you`, `winner` and `bot` flags, so the history never reveals which account sat where. Rate limit: 60 a minute.
- No schema bump: `rummy_migrate` defaults `roundLog` to an empty map. Rounds finished before this change were not saved.

## Client

`public/ui/round-history.js` renders the list, paging and the round detail; the detail reuses the Game Details card layout and helpers from `public/ui/round-results.js`. `app.js` owns `#rounds-dialog`, its requests (stale replies ignored), focus (the round heading on open, the same row on Back) and returning to My Account when it was opened from there.

## Tests

`test/rounds.php` (saving, owners, cap and cleanup, pool awards, privacy of IDs, route validation), `test/ui-modules.test.mjs` (markup) and `test/ui.test.mjs` (list, paging, detail, errors and entry points at 390×844 and 844×390).
