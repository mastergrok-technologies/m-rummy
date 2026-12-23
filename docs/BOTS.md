# Practice bots: easy, medium and hard

The host chooses a level for each practice bot with the **Bot level** control beside **+ Practice bot** (waiting room, empty table and round results). The choice is remembered on that device (`localStorage` `mr-bot-level`, default Medium). Bot seats read "Practice bot · Hard".

## What each level does (`server/bots.php`)

| | Easy | Medium | Hard |
| --- | --- | --- | --- |
| Draw | Always the closed deck | Takes the open card when it lands in a group without adding deadwood | Same as Medium |
| Discard | Its highest card outside a pure sequence, even from a set or impure sequence | Its highest ungrouped card | Scores ungrouped cards: points − 4 per nearby card (same rank, or same suit within two) − 6 per card related to what the next player picked up from the open pile this round; throws the highest score |
| Drop | Never | Never | On its first turn, with no pure sequence, under two jokers, under two same-suit sequence starts and a hand worth 60+ |
| Declare | As soon as a valid declaration exists | Same | Same |

Bots never see the stock order or another player's hand. They read only their own cards, the wild rank, the open pile and `room.pickups`: open-pile draws this round, which everyone at the table sees happen. Open jokers are never picked up (the rules forbid it).

`rummy_tick` hands an expired bot turn to `rummy_bot_turn`, which may drop, draw, declare or discard. `addBot` accepts `level` (`easy`, `medium`, `hard`; default `medium`). Bots added before levels existed play as Medium. A bot turn costs roughly one or two hand analyses (about 13 ms each in CI).

## Tests

`test/bots.php` fixes the bot's 13 cards, the open card and the next closed card, so each decision is deterministic: open picks by level, useless and joker open cards left alone, Easy breaking a set, Hard keeping near-groups and starving the next player, Hard's first-turn drop, every level declaring, the pickup log, and all-bot tables playing out at every level. `test/ui-modules.test.mjs` and `test/ui.test.mjs` cover the picker, captions and the `level` sent with `addBot`.
