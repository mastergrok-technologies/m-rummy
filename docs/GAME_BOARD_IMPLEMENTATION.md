# Game board implementation tracking

Follow-up: multi-table support is implemented in [MULTIPLE_TABLES.md](MULTIPLE_TABLES.md).
Follow-up: advisory player presence is implemented in [PLAYER_PRESENCE.md](PLAYER_PRESENCE.md).
Follow-up: the table was redesigned from a second, readable Figma file; see [Figma table redesign](#figma-table-redesign).
The audit and verified-delivery sections below describe the original milestone
and its engine constraints at that point in time.

Source: M-Rummy_Dev_Implementation_Brief.md (5 November 2026), Figma file
TdUDKIqWOlKTXIEnFEW05x, Game Board page 11:60547.

## Audit and scope

The existing stack is dependency-free JavaScript/HTML/CSS with a PHP polling API.
Reuse its card renderer, server game engine, profile points, native dialogs and
responsive styles. Figma context and screenshot requests still return the Starter
plan call limit. Exact visual tokens/assets/layout cannot be verified; this work
implements the brief's supported interactions using existing components.

| Design nodes | Current implementation | Decision / acceptance |
| --- | --- | --- |
| 11:74043, 11:73650 | public/index.html loading; app.js boot/landing/renderRoom | Reuse entry and private waiting room; no public matchmaking service exists |
| 11:73776, 11:73864 | server/game.php rummy_start/rummy_public; app.js renderRoom/updateClock | Reuse immediate server deal and deadline; no invented countdown |
| Cards / actions | app.js card/groupView/action; server/bootstrap.php version guard | Extend pending/connection guard and robust local grouping; preserve unique card IDs |
| 11:74045, 11:75234 | app.js toast/poll | Extend durable connection status, resync before commands after network uncertainty |
| 11:75402, 11:65466 | server/game.php drop/declaration; app.js action | Dropped state exists; add declaration rejection dialog with retry guidance; no presence API |
| 11:74211 | app.js hand/result renderers | Add own-hand inspection; only show opponents' revealed result hands |
| 11:82833, 11:82996 | app.js chat form/sidebar | Reuse table-scoped chat inside native dialog; preserve draft across polls and failures |
| 11:83159 | existing responsive UI and reduced-motion CSS | Add real local display preferences only; exact Figma controls remain unknown |
| 11:65148 | public players' total penalty scores | Add table standings, lower penalties first; no global leaderboard endpoint |
| 11:65307 | room snapshot + existing rules dialog | Add table information from current snapshot |
| 11:65625 | No matching action or financial service | Deferred: ambiguous bet/declaration intent; no cash behavior introduced |
| 11:78780–11:80108 | bootstrap.php rummy_current, create/join guards | Deferred: engine explicitly permits one table per account; requires API/session/rules design |
| 11:84354–11:84853 | rules dialog | Add six-step tutorial using current engine rules and static examples |

## Engine contracts

- Private 13-card Indian rummy, 2–6 players; bots between rounds only.
- One table per account; version-checked commands, no automatic command replay.
- Polling every 1.2 seconds, or 0.5 seconds while another player is playing (`pollDelay` in `board-state.js`); serverTime/deadline supplied by rummy_public.
- 60-second human turns; bot deadlines differ. Recalculate using server clock offset.
- Declaration validates immediately and settles result; invalid declaration preserves
  the hand/turn. No 30-second opponent response phase exists.
- No away heartbeat, financial stakes, wallet, entry fee, pool mode or global rankings.
- Opponents' hands remain private until results. No backend rule changes in this work.

## Milestones

1. Audit and code/node mapping (this document).
2. Connection recovery, command pending guards, deadline behavior, local card state.
3. Shared game dialogs: chat, preferences, hand inspection, standings, information,
   and declaration rejection feedback.
4. Six-step tutorial, keyboard/responsive checks and regression coverage.

Each milestone is committed and pushed to feat/m-rummy-game-board-figma.
Reference-size visual acceptance and unsupported engine features remain explicitly
pending; this branch must not be described as a pixel-perfect Figma implementation.

### Milestone 2 validation

Added round-scoped local grouping with malformed/duplicate/stale card filtering,
server-offset deadline helpers, persistent reconnect/resync status, immediate
pending guards, and no automatic replay after an uncertain request. Returning
from background or a network change requires a fresh snapshot before commands.
Node syntax and three focused presentation tests pass. PHP is not installed in
the editing environment; the repository workflow supplies PHP for full regression.

### Milestone 3 validation

Added native table panels for own cards, revealed result hands, table penalty
standings (including ties), live table facts, local display preferences and chat.
Chat drafts survive polling/failures; all text is escaped. A rejected declaration
shows review/auto-group guidance without replaying the move. Native dialog labels,
Escape handling and focus restoration are included. Added seven deterministic
Chromium tests for privacy, pending guards, reconnect, chat, keyboard and four
viewport sizes; CI installs the pinned browser test dependency and runs them.
Local syntax/helper tests pass. Local Chromium cannot launch because this execution
environment disallows its socket; browser and PHP regression results are checked
through GitHub Actions.

### Milestone 4 validation

Added a reusable six-step tutorial covering welcome, pure/impure sequences, sets,
penalties and declaration rules. Static examples do not inherit live wild-card
markings. Back/next/finish/revisit and optional completion storage are supported.
CI's new keyboard checks exposed a dialog Tab-wrap escape; explicit Tab/Shift+Tab
wrapping now complements native modal behavior. Added tutorial and round/stale
snapshot regressions. Local JavaScript syntax and helper tests pass; final complete
workflow results are recorded below after the pushed milestone is checked.

## Verified delivery

[GitHub Actions run 42027142648](https://github.com/mastergrok-technologies/m-rummy/actions/runs/42027142648)
validated implementation commit a4b0c6b4361fe9d0db6eb39660a8c62cb0b04699:

- `npm run check`: JavaScript/PHP syntax and deployment shell checks pass.
- `npm test`: all presentation helper, existing PHP rules/account/deployment and
  HTTP multiplayer/reconnect regression checks pass.
- `npm run test:ui`: 9/9 Chromium tests pass, including 390×844, 768×1024,
  1024×768 and 1920×1080; keyboard modal containment, privacy, chat escaping,
  pending action guards, reconnect draft retention, tutorial navigation and
  round/stale-snapshot handling are covered.
- Hostinger upload ZIP and verified SSH release are both built successfully.
- Local and pushed source trees were compared and match.

This completes supported functional milestones. Exact Figma styling/assets,
reference-image comparison, multi-table play, a declaration response phase,
server presence, and the ambiguous bet modal are not implemented. They remain
blocked by missing design evidence or explicit engine capability gaps listed
above. No production merge or deployment is included in this branch delivery.

## Figma table redesign

Source: the community Figma file "Game App | Rummy" (`V4RziZLTtwavK7vX4fXko1`),
page Game Board, frame 11:75402 (1920×1080 landscape). Front end only; the art is
CSS and inline SVG. Layout and breakpoints are described in
[frontend-modules.md](frontend-modules.md); the spec is
[2026-12-22-figma-table-design.md](superpowers/specs/2026-12-22-figma-table-design.md).

What matches the frame:

- the green felt oval with a wooden rim on a navy page
- opponents on the upper rim with avatar, name plate and points plate
- the "Stars" closed deck with the wild joker tucked under it
- the open pile with View cards beside it
- your hand in groups along the bottom of the felt
- the bottom bar is yours (frame 11:79205): joined tables as chips with a mini timer ring and a
  your-turn cue, a round + (Add table), your avatar with the turn ring and Current/Total, then Drop
  (navy outline), Declare (green) and Discard (red, trash icon)
- opponents keep their total on the seat plate; their round score, the turn ring and the "Player away"
  / "Wrong declare" bubbles sit on their seat
- your hand as separate fanned groups with a clear gap, Sort at the hand's left edge
- square Settings and Chat tabs on the right edge; Home, Refresh and the header strip on top

Deliberate differences:

- No money or ₹. The header shows Table, Round and your play points (pts).
- No dealer badge: the room snapshot has no dealer data.
- Phones up to 700px wide, held upright, get an adapted tall layout. Every other size (sideways
  phones, tablets either way up, desktop) uses the Figma grid board.
- Invite, Leave, Standings, How to play and Learn rummy moved off the table into the Settings sheet
  (same data attributes and handlers). The site header (profile, How to play) is hidden during play.
- The hand tools are Sort, Arrange and Group, as light keys that stand out from the felt. Group is always there
  and works once two or more cards are selected.
- Cards can be dragged: within a fan, between groups, to Ungrouped, to a new group, and onto Discard or
  the open pile to discard (see "Drag, sound and vibration" below).
- The sidebar is hidden in landscape and on phones. Chat and settings open from
  side buttons.
- Figma's one SHOW HERE box is two places (`styles/11-play-zones.css`): Declare (`.show-zone`) on the left and
  Discard (`.discard-zone`) on the right. They flank the decks, or sit side by side under them on upright phones.
  Tap Discard with one card selected, or drop a card on it.
- Declare works exactly like the Declare button, including the confirmation.
  Tap it with one card selected, or drop a card on it: the dropped card becomes your
  one selected card and the same confirmation opens. Before you have drawn, the drop
  only selects the card and says why you cannot show yet.
- On short screens (sideways phones) and upright phones the table chips are 44px rings with the
  table number inside and a gold dot on your turn.
- The best-declaration panel keeps its arrange action.

## Drag, sound and vibration

Front end only: no server, API or rule changes. The drag code and the cue wiring live in `public/app.js`;
`public/sound.js` is a controller-side helper (Web Audio and `navigator.vibrate`, no rendering) whose
lifetime app.js owns; the pure helpers are in `public/board-state.js` and unit-tested.

Drag (Pointer Events, so touch, mouse and pen):

- Mouse and pen: the drag starts once the card has moved more than 8px. A press without movement is a tap.
- Touch on the game table: a card lifts after 8px with no hold, because the page never scrolls there. Only when
  the hand is wider than the screen (no `.fits` class, set by `markHandFit`) is a quick sideways swipe a scroll
  (`touch-action: pan-x`, otherwise `none`). For that sideways case, and on every other page, hold the card for
  180ms (it is outlined, "armed"), then move it. A quick tap, or a hold released without moving, selects as before. Once a card is armed, its
  own `touchmove` listener and the app's stop the page from scrolling under the finger.
- While dragging, a lifted copy (`.drag-ghost`, fixed and moved by `transform`) follows the pointer and a
  `.drop-marker` bar shows the insertion point. Work happens in one `requestAnimationFrame` per move:
  reads (hit test, card rects) first, then transform writes, so the hand never reflows. Near either end of
  an overflowing hand it auto-scrolls. With reduced motion (system setting or Reduce motion) the lifted card
  is not tilted or scaled and a cancelled drop does not glide back.
- Drops: before or after the card under the pointer, in any group or Ungrouped (`insertionIndex` splits each
  fanned card at the middle of its visible strip); the `+` zone makes a new group; Declare keeps its
  existing flow (it selects the card and opens the same confirmation). Escape, a cancelled pointer,
  a hidden page, rotation or resize cancel the drag; a drop that changes nothing snaps back.
- Drag to discard: during your discard phase Discard, Declare and the open pile light up (`.discard-ready`) only when that
  card may be discarded now: the Discard button's rule for one selected card (`gameplayGuidance`), plus the
  pending-action and connection guards. Dropping there sends exactly the Discard button's request,
  `action('discard', { cardId })`. At any other time the card snaps back, and a drop on Discard says why.
  Declare and Discard also catch a card let go within 32px (`DROP_REACH`), except over your hand or the decks.
- `app/card-motion.js` answers a play before the server does: a discarded card leaves the hand and glides to the
  open pile at once (it comes back if the table refuses), and a drawn card glides from its pile into the hand.
- Order is stored. Groups were already ordered id lists; the manual order of Ungrouped cards is stored
  beside them (`mr-loose-<code>-<round>` in sessionStorage, written by `saveGroups`). `looseCardIds`
  rebuilds Ungrouped as the stored order first, then any other ungrouped card in hand order (a draw lands at
  the end), dropping ids that left the hand. `moveCardInHand` applies a drop. It names the neighbouring
  card rather than an index, so a drop measured on a slightly stale hand still lands beside the right card,
  and a missing neighbour falls back to the end of the named group. Sort clears the manual order.
- Polls during a drag: `renderRoom` still redraws the table, but puts the existing hand panel back in place
  of the fresh one, so the held card element (and touch delivery to it) survives. The fresh hand is drawn
  when the drag ends. A change of table, round or screen cancels the drag instead.
- Keyboard and screen-reader users keep the button flow (tap or Enter to select, then Discard, Group, Sort
  or Arrange). Drag adds nothing to the accessibility tree; the lifted copy is `aria-hidden`.

Sound and vibration:

- Cues: your turn starts (two-note chime), you draw (soft filtered-noise flick), you discard (lower flick),
  a table action fails (short low buzz), you win a round or a game (rising arpeggio), and one tick a second
  through the last 10 seconds of your own turn. Each is synthesised with oscillators and envelopes, at most
  about 400ms, at a modest volume. No audio files.
- The AudioContext is created or resumed on your first pointer press or key press (autoplay rules). If Web
  Audio is missing or blocked, nothing plays and nothing throws.
- `feedbackCues(previous, next)` decides the turn and win cues from accepted snapshots of the table already
  shown. A turn is identified by `code:round:deadline` (the server resets the deadline only when a turn
  starts), so re-renders, repeated polls, a draw within your turn, a reload, or switching to a table where it
  is already your turn play nothing.
- Vibration (`navigator.vibrate`, where supported; not iOS Safari): a short pattern when your turn starts and
  one pulse at 10 seconds left.
- Settings has **Sound** and **Vibration** toggles, on by default, saved in `mr-preferences` in
  localStorage like the display preferences. Vibration is hidden where the browser cannot vibrate. **Test
  sound** plays the turn chime.
- Test hook: when a page sets `window.__soundLog = []` before the app loads, every cue that plays is pushed
  onto it (`public/sound.js`). The Playwright suite uses this; normal pages never set it.

