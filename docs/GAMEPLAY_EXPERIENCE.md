# Playing experience improvements

The active board now explains the player's next step: draw, select exactly one
discard, or use the selected card to discard/declare. Waiting and dropped players
see their actual role. A just-picked open-deck card explains why it cannot be the
final discard; Discard and Declare stay disabled for that selection, matching the
existing server rule. The hand footer names the selected card, offers Clear
Selection, and keeps the action buttons at a minimum 46px height. Go to my cards
moves to the hand heading without submitting a move.

A countdown and progress indicator beside the hand use the existing server-offset
clock. Human turns use the existing 60-second scale; this adds no grace period,
match countdown or new phase. At ten seconds or less, a polite announcement runs
once per active turn per table. The number itself has no live-region ticking.
Pending/reconnecting guidance states that actions are waiting for confirmation or
a fresh snapshot. The server remains authoritative for elapsed turns and legality.

## Arrangement and position

The hand toolbar has only Sort. Group appears once two or more cards are selected;
tapping a selected card again unselects it. To regroup by touch, hold a card for
250 ms or pull it up or down more than 8px, then drop it on another group, on the
loose cards, or on the "+" zone that appears at the end of the hand to start a new
group. A quick tap still selects, and a sideways swipe scrolls the hand (a mouse
swipe scrolls it too). Escape, a cancelled touch, or a drop outside the hand
leaves the groups unchanged. Groups are saved per table and round in
sessionStorage, as card IDs and titles only. The Best declaration panel still
offers the server's best arrangement; there is no local undo.

Within the same table and round, a markup refresh restores horizontal hand scroll,
focused card/control and page position. This applies to local selection and new
server snapshots. A removed/disabled control falls back to the hand heading. The
selection handler uses preventScroll to avoid jumping back to the start of a
long mobile hand. Leaving releases its cached table UI instead of recreating it.

The implementation composes existing cards, source artwork and native controls.
No asset replacements, API, game-rule, score or deployment changes are required.
No automatic game actions, sounds, vibration or browser notifications are added.

## Validation

Presentation tests cover actual phase/ownership, multi-selection, picked-open
restrictions, dropped/finished states, escaped player names, physical-ID hand identity and
the pure `moveCardToGroup` helper. Browser regressions cover per-table groups,
drag to another group or a new group, tap versus swipe, aborted drops, open-deck restrictions without rejected commands,
mobile scroll/focus retention on selection and polling, pending/reconnect guards,
and turn guidance/countdown at 390/768/1920. CI publishes three gameplay screenshots.
