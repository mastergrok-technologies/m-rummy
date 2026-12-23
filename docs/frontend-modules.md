# Frontend module boundaries

The browser entry point is `public/app.js`. It owns session state, networking, timers, DOM events, and coordination between views. UI markup that does not need those mutable dependencies belongs in `public/ui/`.

| Module | Responsibility | Dependencies |
| --- | --- | --- |
| `public/app.js` | State, requests, polling, event handlers, view orchestration | UI modules, board-state, tutorial |
| `public/ui/home.js` | Private-table lobby, Points/Joined navigation, live membership cards and empty state | Caller-provided account, memberships and formatting helpers |
| `public/ui/menu.js` | Side-menu drawer markup: identity header, rows for real features only, Sign out | Caller-provided account and escaping helper |
| `public/ui/learn.js` | Learn Rummy page: scoring, tutorial and sets-and-sequences cards (each opens a tutorial step) and a link to the house rules | Tutorial step indexes only |
| `public/ui/account.js` | Registration/sign-in form markup and password confirmation/byte-limit feedback | None |
| `public/ui/table-flows.js` | Table setup text, invite markup and confirmation snapshot checks | board-state and caller-provided snapshots/escaping |
| `public/ui/invite.js` | Same-site invite link/code normalization without network access | URL API |
| `public/ui/tables.js` | Joined-table navigation and multi-table picker markup | Caller-provided data and HTML escape function |
| `public/ui/account-pages.js` | Change Username, Suggestion Box and receipt views | Caller-provided account/draft/receipt and escaping helper |
| `public/ui/avatars.js` | Strict IDs and paths for the five bundled account avatars | None |
| `public/ui/profile.js` | My Account page, Change Avatar sheet, Passbook (filtered points history grouped by date, round details) |  Caller-provided profile, offset and formatting functions |
| `public/ui/waiting-room.js` | Waiting-room seats, host controls, invite and chat markup | Room snapshot, draft and caller-provided helpers |
| `public/ui/gameplay.js` | In-game table, cards and sidebar markup | Room snapshot, local hand grouping, draft and helper functions |
| `public/ui/round-results.js` | Finished-round personal summary, Game Details player cards (rank, trophy, round - total, public grouped cards, Dropped strip, joker bar) and next-round actions | Server results, board-state and caller-provided helpers |
| `public/ui/panels/chat.js` | Private table chat dialog markup | Messages, composer state and helpers |
| `public/ui/panels/information.js` | Game information, rule topics and room rules dialog markup | Room snapshot and formatting helpers |
| `public/ui/panels/settings.js` | Display settings dialog markup | Preferences, last-deal availability and save status |
| `public/board-state.js` | Pure table state calculations, phase guidance and hand-bound arrangement snapshots | None |
| `public/tutorial.js` | Tutorial content and optional practice questions | None |
| `public/ui/tutorial.js` | Tutorial topic navigation and practice feedback | Tutorial content and escaping helper |

`public/voice.js` is a stateful controller (microphone, peer connections, audio) owned and called only by `app.js`; `public/ui/voice.js` is pure markup and helpers.

## Rules for further extraction

1. Keep state mutations, event listeners, requests and timers in the controller until they can be moved with focused tests.
2. Export pure rendering functions accepting explicit inputs rather than importing mutable globals from `app.js`.
3. Escape untrusted values before interpolating HTML; pass the existing escaping helper to renderers when needed.
4. Preserve existing DOM IDs, data attributes and event delegation contracts so the browser UI and API remain compatible.
5. Add focused Node tests for extracted pure functions; keep Playwright regression tests for browser behavior.
6. Extend `npm run check` for every new browser module. No bundler is required: native ES modules work with the current deployment.

## Suggested follow-up phases

- Profile and points-history presentation: extracted in phase 2.
- Waiting-room markup: extracted in phase 3. Gameplay markup: extracted in phase 4; next split it into smaller components while preserving existing DOM contracts.
- Game panel renderers: chat, information and settings extracted in phase 5; standings, hand, last-deal and declarations remain for subsequent phases.
- Move event handling and state synchronization to dedicated controllers after regression coverage is in place.

This PR starts the modularization without changing backend routes or deployment artifacts.

## Phase 6: hand and standings dialogs

`public/ui/panels/hand.js` owns arranged-hand inspection markup. `public/ui/panels/standings.js` owns ranked scores and optional revealed hands. The app retains dialog lifecycle, state and disclosure preservation. Last-deal and declaration panels remain to be extracted in a later PR.

## Phase 7: last-deal and declaration dialogs

`public/ui/panels/last-deal.js` renders server-recorded round penalties and the empty state. `public/ui/panels/declaration.js` renders invalid-declaration retry and best-declaration guidance. The controller continues to own errors, dialog lifecycle, timers, event handling and connection status.

`public/offline.js` owns validated room-code recovery navigation and advisory network status on the cached offline page. It does not use the game controller, API, credentials or hand state.

## Shared visual foundation

`public/design-system.css` owns tokens (day palette `--ui-*`, night table palette `--night-*`, felt and card colours), the self-hosted fonts in `public/fonts/` (Rozha One for display, Onest for text; SIL OFL licences alongside), base elements and shared controls (buttons, forms, tabs, dialogs, toast). Everything after the tokens is wrapped in `:where()` so it has zero specificity. It still loads after `style.css`, but any screen rule wins without `!important`.

`public/style.css` owns every screen: landing, home, the night-theme table pages (`#app.room-page`), the waiting room, results, hand dock, sidebar and all dialog contents. Home and accounts use the light day theme. Any table page switches the page to the night theme through `body:has(#app.room-page)`. Dialogs always use the day theme.

Responsive behaviour worth knowing before editing:
- Below 1100px the sidebar moves under the table (during play, only tablets held upright show it).
- While a round is playing (`#app.gameplay-page`) the hand panel sticks to the bottom of the screen at every size, and the turn banner shrinks to one line. Opponent seats are compact chips (a three-column grid on phones) so seats, deck and hand fit together on a 390×844 phone or a 1440×900 laptop.
- Phones during play (≤700px wide, or sideways ≤500px tall) use a one-screen game table at the end of `style.css`. The page never scrolls: `#app.gameplay-page` fills the height under a slim site header (hidden when sideways). Hidden on phones: the footer, the table status line, the chat sidebar (chat opens from the toolbar). The turn banner stays for screen readers only. Upright phones and every sideways screen get the Figma table (next bullets). The felt takes the remaining height, and the hand is a normal block at the bottom, so it never covers the decks. Hand cards fan to fit the width using `--hand-cards`/`--hand-groups` (set on `.hand-scroll` by `gameplay.js`) and container query units. Selected cards rise but stay under their neighbour, so every card edge remains tappable. Groups wrap to a second row only on upright phones at least 880px tall; shorter phones swipe the hand sideways. "Spread out hand cards" keeps its unfanned, scrollable hand. Toasts show at the top during play.
- **Landscape play (`(orientation: landscape)`, every width: sideways phones, tablets, desktop)** uses the Figma game table from the last section of `style.css` (frame 11:75402). It overrides the sideways-phone rules above. Sizes are Figma pixels times `--s` (one 1080th of the height, or one 1600th of the width if that is smaller) with pixel floors for phones. `#app.gameplay-page` is a five-row grid (top bar, seats, centre row, hand, player pills). `.game-layout`, `.table-column` and `.hand-panel` are `display: contents`, and the felt lines its rows up with the page through `subgrid`. Toolbar buttons stay in `nav.board-toolbar` but are `position: fixed` into Figma's places: Home top left, Refresh (`data-action="refresh"`, runs a poll) top right, Settings and Chat (`.side-button`) as right-edge tabs, Standings, Table info and Learn rummy as a slim left column, View cards anchored beside the open pile (CSS anchor positioning, with a right-edge fallback). The sidebar is visually hidden (chat opens from the side button) but still holds the chat draft. `gameplay.js` adds `.table-header-info` (table, round, play points; never currency), `.show-zone` (SHOW HERE, `data-action="show"`, `aria-disabled` with a `title` until you have drawn and selected one card; then it runs the Declare flow), `.seat-plate` and `.player-pills` (one `[data-player-seat]` pill per player with a `.timer-ring` that `updateClock` fills for the current player, Current/Total from `penalty`/`total`, and "Player away"/"Wrong declare" bubbles). Outside landscape those new elements are hidden and `.seat-plate` is `display: contents`.
- **Upright phone play (`(orientation: portrait) and (max-width: 700px)`)** uses the same Figma language from the final section of `style.css`, on top of the phone dock rules. A slim top bar of round buttons (Home, connection dot, Invite, Leave; profile, How to play, Refresh; all `position: fixed`, labels kept for assistive tech), the `.table-header-info` strip, then one row with the joined-table switcher and the small round tools (Learn rummy, Standings, Table info, Chat with its unread badge, Settings). The felt is a tall rounded table with the wooden rim; opponents sit on its upper rim in one arc of avatar plus `.seat-plate` (name, Pts), five fitting at 360px. The centre row is the Stars deck with the joker tucked under, the open pile, View cards (anchored to `.view-cards-slot`, or a sixth round tool without anchor positioning) and SHOW HERE. The hand panel is a grid: Sort/Group and your clock on the felt's lower edge, the fanned cards (same `--hand-cards` formula; wraps at 880px+ tall), then Drop/Discard/Declare. `.player-pills` is a three-column grid at the bottom so every timer ring stays visible; status bubbles become small tags on the pill edge with `pointer-events: none`. Tablets held upright keep the earlier board.
- Which board applies during play: any landscape screen gets the landscape Figma table; portrait up to 700px gets the upright one; wider portrait (tablets) keeps the earlier board with the sidebar under the table. Rotating switches by CSS alone.
- Touch targets on upright phones are 44px for the round controls (36px circles, extended by a `::after`), the joined-table tabs, the add-table button and Drop/Discard/Declare. Sort and Group are 32px tall and take taps across 44px through a `::after`. On short landscape screens Sort, Group, Drop, Discard, Declare, the table tabs and + are 44px tall; Standings, Table info and Learn rummy keep smaller floors.
- `.pill-bubble` ("Player away", "Wrong declare") must keep `pointer-events: none`: it overlaps cards and buttons and would otherwise swallow taps and drag starts.
- Upright, one joined table shares its row with the round tools. With two or three (`.table-tab + .table-tab`), the tabs and + take the whole row and the tools move to a row beneath (`--tabs-extra`).
- A sidebar hidden by the layout (phones, landscape play) still has `#messages` in the DOM. `chatIsRead` in `app.js` treats a list with no client rects as unread, so the Chat badge keeps counting; only the open chat dialog marks messages read there.

## Full screen during play

`enterTableFullscreen()` in `app.js` requests full screen on `document.documentElement`, then locks landscape once that request resolves. Browsers require a user gesture, so call it only from a tap or submit handler, before any `await`: Deal, joining a table, switching to a playing table. Unsupported or rejected calls are swallowed and play continues in the page. `exitTableFullscreen()` unlocks and exits; it runs on going home, the table picker, sign-out and a failed join from outside a table.

Guests never tap Deal (polling turns their table to play), so the first tap inside the gameplay page also requests it, except on Home, a table tab or Leave. This happens once per table entry (`fullscreenOffered`): if the player or browser leaves full screen, it is not requested again until the next entry.

"Full screen during play" in Settings is on by default and stored in `localStorage` as `mr-fullscreen` (`on`/`off`). Turning it off does not leave a full screen that is already active.
- Phone waiting room (same breakpoints): the table heading is one line, seats are compact three-column tiles (six across when sideways), and presence labels show only for problems (away, not responding, reconnecting). The deal bar (`.waiting-deal`) sticks to the bottom edge, so the host's Deal button is on the first screen; its sentence stays as the button's screen-reader description.
- Home (signed-in lobby, `ui/home.js`, "Home (Figma lobby)" section at the end of `style.css`) follows the Figma "Rummy Home Page" frames, adapted for play points: the site header is hidden there and the page has its own white top bar (avatar and play-point chip, both `data-home-profile`), a play-record strip in place of Figma's promo banner (`data-account-figure` points/wins/roundsPlayed, patched by polls), white list cards (seat count pill, status tag, code, `data-table-clock`, six seat segments, Play/Open on `data-switch-table`; red when it is your turn), and the "i" (`data-home-rules`) opening Learn Rummy (`#learn-dialog`), whose cards open the tutorial at the scoring, first or pure-sequence step over it and whose last row opens the house rules. `.home-dock` holds the tab bar (`data-home-tab`) and Create/Join (`data-home-entry`). Phones and tablets fix the dock to the bottom edge and pad `body` by `--home-dock` so it never covers the last card; sideways phones (≤500px tall) put tabs and actions in one slim bar; desktop (≥1024px) moves the dock under the top bar and the guide beside the tables. Cards go two a row from 760px. The page pattern is `assets/figma/home/suits-pattern.svg` (Figma's own pattern has ₹ marks, so it is not used). The joined filters are one swipeable row on phones and are hidden with no tables (`.home-empty-none`).
- Side menu (`#menu-dialog`, `ui/menu.js`): the home top bar's hamburger (`data-home-menu`, `aria-expanded`) opens a modal drawer from the left. It is a native `<dialog>`, so Esc closes it and the shared dialog code traps Tab and returns focus to the hamburger; a click on the backdrop closes it too. Rows (`data-menu`) are My Account, Points history, Learn Rummy, Rules, Suggestion Box, Add to home screen and a red Sign out that runs the same `signOut()` as the profile. The Joined tab badge is hidden at 0.
- Phone sign-in (≤700px): the form starts on the first screen; only the headline and one promise line stay above it (sub-copy, stats and card art are hidden), and long form buttons may wrap so the card never overflows.
- Round results use the Figma Game Details layout as a light card sheet over the night table (`#app .results`): one white card per player (`.game-player`, `data-result-player`) ranked by round penalty with the winner first, a trophy for the winner, `round - total` penalties, and that player's cards from `result.scores[].hand` (the winner's in their declared groups, other hands sorted by suit). Live hands are never read. A red `.game-player-dropped` strip sits under dropped players and `.game-details-bar` shows the joker. The points line, personal summary and next-step buttons keep their hooks.
- Phone round results: the result card comes first, then your hand, then the finished table; inside it, "Play another round?" follows your personal summary, ahead of the score table and winning groups. The "X declared!" banner is kept for screen readers only, and the hand's Drop/Discard/Declare row is hidden after the round.
- Phone table headings (waiting room and results match play): one row with the round badge and connection status, then Invite and Leave. "The friends' table" stays in the accessible heading only. At 400px and below, the connection label shrinks to its dot while connected; Syncing and Reconnecting show in full.
- Profile (`#profile-dialog`, `ui/profile.js`): one dialog with two pages, My Account and the Passbook (`profileView` in `app.js`, `data-view` on the dialog, `data-profile-view` buttons). Up to 640px wide it fills the screen as a page with a back header (`.fg-page`); wider it is a 480px dialog. My Account shows the avatar with a pencil (`data-avatar-sheet`, opens the Change Avatar sheet `#avatar-dialog`), the name, the username field with Edit (`data-account-view="username"`, opens Change Username as a sheet over My Account), the play-points card (`data-account-figure`), rows for Points history, Learn Rummy and Suggestion Box, and a red Sign out (`#sign-out`). The Passbook keeps the four history filters (as underlined tabs, one swipeable row) and Newer/Older paging; entries sit under local-date headers (`passbookDay`), with a type icon (win, round played, welcome bonus) and the amount: green `+100` for credits, grey `0` for rounds that paid nothing, never a minus. Each entry is a `<details>` whose bordered box holds the saved round facts and the balance after. Success messages use the green snackbar: `toast(text, false, true)`. The toast is a manual popover, re-shown on each message so it sits above open dialogs; it has a × to dismiss.
- `#table-switcher` is filled just after each table re-render; `renderRoom` restores the page scroll after that, and CSS reserves its height to avoid a visible jump.
- Below 640px dialogs become bottom sheets. On long sheets the main action sticks to the bottom edge, matching the sticky `.dialog-head`: Learn rummy's Back/Next (`.tutorial-navigation`) and View cards' Return to table (`.hand-view-footer`).
- Card size is 72×104 by default and 57×82 at 600px and below; the browser tests assert these sizes.
