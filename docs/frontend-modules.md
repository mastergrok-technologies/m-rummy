# Frontend module boundaries

The browser entry point is `public/app.js`. It only installs the controller modules in `public/app/` (in a fixed order, because some listeners share a target), starts polling and boots the session. Those modules own session state, networking, timers, DOM events and coordination between views. UI markup that does not need those mutable dependencies belongs in `public/ui/`.

**Size rule:** no source or test file goes over 400 lines. When one grows past that, split it by feature into a sibling module (see the tables below) instead of adding to it.

## Controller modules (`public/app/`)

Shared, changing state lives in one object, `S` in `app/core.js`, read and written as `S.state`, `S.account`, `S.busy` and so on (ES module bindings cannot be reassigned by importers). Everything else a module declares at the top level is exported and imported by name. A module with listeners exports `install()`; `app.js` calls them in this order: core, table, events, drag, panels, home, account, account-security, social, dialogs.

| Module | Responsibility |
| --- | --- |
| `app/core.js` | `S` (shared state), formatting (`esc`, `number`, `card`), toasts, `request`, preferences, sound cues, full screen |
| `app/home.js` | Landing, home lobby, account figures on every screen, daily bonus, Create / Join table sheet |
| `app/account.js` | Sign-in forms, My Account and avatar, sign out, Learn Rummy, side menu, account pages |
| `app/account-security.js` | Change password and Delete account forms ([ACCOUNT_SECURITY.md](ACCOUNT_SECURITY.md)) |
| `app/games.js`, `ui/games/` | Games besides rummy: picker, table and boards ([GAMES.md](GAMES.md)) |
| `app/table.js` | Waiting room and game board rendering, clocks, table switching, confirmations, chat read state |
| `app/panels.js` | Table dialog panels (hand, declaration, standings, chat, settings, information, last deal) and the tutorial |
| `app/sync.js` | Presence, control state, table actions, voice wiring, the polling loop |
| `app/events.js` | Click, keyboard and form handling on the main view |
| `app/drag.js` | Card dragging (pointer and touch) |
| `app/card-motion.js` | The lifted card copy, and the glides that answer a draw or discard at once |
| `app/social.js` | Friends and table invites, leaderboard, My rounds |
| `app/dialogs.js` | Dialog focus trapping, close buttons, confirm and invite-copy buttons |

`public/voice.js` keeps the WebRTC call state; its stateless helpers live in `public/voice/support.js`, relay credentials in `public/voice/ice.js` and opt-in console hooks in `public/voice/debug.js`.

## View modules

| Module | Responsibility | Dependencies |
| --- | --- | --- |
| `public/app.js` + `public/app/*.js` | State, requests, polling, event handlers, view orchestration | UI modules, board-state, tutorial |
| `public/ui/home.js` | Private-table lobby, Points/Joined navigation, live membership cards and empty state | Caller-provided account, memberships and formatting helpers |
| `public/ui/menu.js` | Side-menu drawer markup: identity header, rows for real features only, Sign out | Caller-provided account and escaping helper |
| `public/ui/learn.js` | Learn Rummy page: scoring, tutorial and sets-and-sequences cards (each opens a tutorial step) and a link to the house rules | Tutorial step indexes only |
| `public/ui/account.js` | Registration/sign-in form markup and password confirmation/byte-limit feedback | None |
| `public/ui/table-flows.js` | Table setup text, invite markup and confirmation snapshot checks | board-state and caller-provided snapshots/escaping |
| `public/ui/invite.js` | Same-site invite link/code normalization without network access | URL API |
| `public/ui/tables.js` | Joined-table navigation and multi-table picker markup | Caller-provided data and HTML escape function |
| `public/ui/account-pages.js` | Change Username sheet, Suggestion Box page and its "We heard you!" thank-you view (Send another suggestion, Go to home) | Caller-provided account/draft/receipt and escaping helper |
| `public/ui/avatars.js` | Strict IDs and paths for the five bundled account avatars | None |
| `public/ui/profile.js` | My Account page, Change Avatar sheet, Passbook (filtered points history grouped by date, round details) |  Caller-provided profile, offset and formatting functions |
| `public/ui/waiting-room.js` | Waiting-room seats, host controls, invite and chat markup | Room snapshot, draft and caller-provided helpers |
| `public/ui/gameplay.js` | In-game table, cards and sidebar markup | Room snapshot, local hand grouping, draft and helper functions |
| `public/ui/round-results.js` | Finished-round personal summary, Game Details player cards (rank, trophy, round - total, public grouped cards, Dropped strip, joker bar) and next-round actions | Server results, board-state and caller-provided helpers |
| `public/ui/game-modes.js` | Mode labels and descriptions, the segmented mode picker (create sheet and waiting room), table-banner badge, pool/deals progress note and game-over summary | Caller-provided room snapshot and helpers |
| `public/ui/leaderboard.js` | Leaderboard page: period tabs, medal ranks, own-row highlight, own position, loading/empty/error states | Caller-provided view state, escaping and number formatting |
| `public/ui/panels/chat.js` | Private table chat dialog markup | Messages, composer state and helpers |
| `public/ui/panels/information.js` | Game information, rule topics and room rules dialog markup | Room snapshot and formatting helpers |
| `public/ui/panels/settings.js` | Display settings dialog markup | Preferences, last-deal availability and save status |
| `public/board-state.js` | Pure table state calculations, phase guidance and hand-bound arrangement snapshots | None |
| `public/tutorial.js` | Tutorial content and optional practice questions | None |
| `public/ui/tutorial.js` | Tutorial topic navigation and practice feedback | Tutorial content and escaping helper |

`public/voice.js` is a stateful controller (microphone, peer connections, audio) owned and called only by `app.js`; `public/ui/voice.js` is pure markup and helpers.

`public/sound.js` is a small controller-side helper (Web Audio cues and `navigator.vibrate`) owned and called only by `app.js`; it renders nothing. Hand drag state, listeners and frames stay in `app.js`, and its pure helpers (`moveCardInHand`, `looseCardIds`, `insertionIndex`, `feedbackCues`, `feedbackPreferences`) are in `public/board-state.js`.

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

### Palette and type (one set for every screen)

| Token | Hex | Role |
| --- | --- | --- |
| `--ink` | `#232a5c` | Text, headers, the brand |
| `--paper` | `#f5f4fa` | Page background (a cool, indigo-tinted white) |
| `--felt` | `#0e6b50` | The table, Play / Join buttons, wins (`--felt-hover`, `--felt-soft`) |
| `--marigold` | `#f0a21a` | Your turn, rewards, badges: the one bright accent (`--on-marigold` for text on it) |
| `--sindoor` | `#c33a2c` | Losses, red suits, warnings (`--sindoor-soft`) |
| `--brass` | `#9a7224` | Fine lines, earned-badge outlines |

`--ink-soft`, `--line`, `--pill` and `--surface` complete the day set; the night table chrome is an indigo evening (`--night-*`). The older `--ui-*` tokens and the Figma screens' `--hm-*` tokens are mapped onto this palette, so new rules should use the named tokens above. Labels are sentence case, never all caps. The type scale is `--fs-xs` 12 to `--fs-xxl` 34 (12, 14, 16, 20, 26, 34): Rozha One for display, Onest for everything else.

`public/design-system.css` owns tokens (day palette `--ui-*`, night table palette `--night-*`, felt and card colours), the self-hosted fonts in `public/fonts/` (Rozha One for display, Onest for text; SIL OFL licences alongside), base elements and shared controls (buttons, forms, tabs, dialogs, toast). Everything after the tokens is wrapped in `:where()` so it has zero specificity. It still loads after `style.css`, but any screen rule wins without `!important`.

`public/styles/*.css` (nine files, loaded in name order; `01-…` first) own every screen: landing, home, the night-theme table pages (`#app.room-page`), the waiting room, results, hand dock, sidebar and all dialog contents. Home and accounts use the light day theme. Any table page switches the page to the night theme through `body:has(#app.room-page)`. Dialogs always use the day theme.

Responsive behaviour worth knowing before editing:
- Below 1100px the sidebar moves under the table (during play it is hidden at every size; chat opens from the Chat tab).
- While a round is playing (`#app.gameplay-page`) the hand panel sticks to the bottom of the screen at every size, and the turn banner shrinks to one line. Opponent seats are compact chips (a three-column grid on phones) so seats, deck and hand fit together on a 390×844 phone or a 1440×900 laptop.
- Phones during play (≤700px wide, or sideways ≤500px tall) use a one-screen game table in `styles/04-phones.css`. The page never scrolls: `#app.gameplay-page` fills the height under a slim site header (hidden when sideways). Hidden on phones: the footer, the table status line, the chat sidebar (chat opens from the toolbar). The turn banner stays for screen readers only. Upright phones and every sideways screen get the Figma table (next bullets). The felt takes the remaining height, and the hand is a normal block at the bottom, so it never covers the decks. Hand cards fan to fit the width using `--hand-cards`/`--hand-groups` (set on `.hand-scroll` by `gameplay.js`) and container query units. Selected cards rise but stay under their neighbour, so every card edge remains tappable. Groups wrap to a second row only on upright phones at least 880px tall; shorter phones swipe the hand sideways. "Spread out hand cards" keeps its unfanned, scrollable hand. Toasts show at the top during play.
- **Figma grid board (`(orientation: landscape), (min-width: 701px)`: sideways phones, tablets either way up, desktop)** uses the Figma game table (frames 11:79205 and 11:75402) from the "Figma game table" section of `style.css`. It overrides the sideways-phone rules above. Sizes are Figma pixels times `--s` (one 1080th of the height, or one 1600th of the width if smaller; upright tablets use an 1100th) with pixel floors for phones; the control bar scales by `--b` (at most a 1920th of the width). `#app.gameplay-page` is a five-row grid (top bar, seats, centre row, hand, control bar). `.game-layout`, `.table-column` and `.hand-panel` are `display: contents`, and the felt lines its rows up with the page through `subgrid`. During play `roomChrome(true)` renders only Home, Chat, View cards, Settings and Refresh in `nav.board-toolbar`; they are `position: fixed` into Figma's places: Home top left, Refresh (`data-action="refresh"`, runs a poll) top right, Settings and Chat (`.side-button`) as right-edge tabs, View cards anchored beside the open pile (CSS anchor positioning, with a right-edge fallback). The room heading, turn banner, hand heading and hand footer stay for screen readers only; the site header is hidden. The sidebar is hidden (chat opens from the side tab) but still holds the chat draft. `gameplay.js` adds `.table-header-info` (table, round, play points; never currency), `.discard-zone` (Discard, `data-action="discard-zone"`) on the right of the decks and `.show-zone` on their left (Declare, `data-action="show"`, `aria-disabled` with a `title` until you have drawn and selected one card; then it runs the Declare flow), `.seat-plate`, and on each opponent seat a `.timer-ring` (shown on the active seat), `.seat-current` (this round's score) and the `.pill-bubble`. `.control-bar` is yours: `#table-switcher` (chips from `ui/tables.js`, each with a `[data-table-ring]` that `updateTableClocks` fills, and the round + `[data-add-table]`), your `.player-pill` (`data-player-seat`, `.timer-ring` that `updateClock` fills, Current/Total) and `.bar-actions` with Drop, Declare and Discard. After the round the play buttons return to the hand footer. Outside play those new elements are absent or hidden and `.seat-plate` is `display: contents`.
- **Settings sheet during play** (`ui/panels/settings.js`) starts with the table tools: Invite friends (`data-action="invite"`), Standings (`data-settings-panel="standings"`, with Back to settings), How to play (`data-action="rules"`), Learn rummy (`data-action="tutorial"`) and Leave table (`data-action="leave"`). The `#game-dialog` click handler closes the sheet and calls `tableTool()` in `app.js`, the same handler the table chrome uses between rounds. The sheet's content is cleared on close so its tools never duplicate the table's own controls.
- **Upright phone play (`(orientation: portrait) and (max-width: 700px)`)** uses the same Figma language from `styles/06-figma-table-upright.css`, on top of the phone dock rules. One slim top row: ← Home, the `.table-header-info` strip and Refresh. The felt is a tall rounded table with the wooden rim; opponents sit on its upper rim in one arc of avatar plus `.seat-plate` (name, Pts) and the round score, five fitting at 360px. The centre row is the Stars deck with the joker tucked under, the open pile, and View cards (anchored to `.view-cards-slot`), with Declare and Discard side by side under it (`styles/11-play-zones.css`); Settings and Chat are right-edge tabs anchored beside the decks (`anchor-name: --deck-row`, with a 50% fallback). The hand panel is Sort/Arrange/Group on the felt's lower edge, then the fanned groups (same `--hand-cards` formula; wraps at 880px+ tall). The control bar is two rows: table chips and + beside your pill, then Drop/Declare/Discard.
- Touch targets on upright phones are 44px for Home, Refresh, the side tabs, the table chips, the + and Drop/Discard/Declare. Sort and Group are 32px tall and take taps across 44px through a `::after`. On short landscape screens every control is at least 44px.
- `.pill-bubble` ("Player away", "Wrong declare") must keep `pointer-events: none`: it overlaps the felt, cards and buttons and would otherwise swallow taps and drag starts. `updatePresence` patches bubbles on every `.bubble-host[data-player-seat]` (opponent seats during play and your pill).
- A sidebar hidden by the layout (phones, landscape play) still has `#messages` in the DOM. `chatIsRead` in `app.js` treats a list with no client rects as unread, so the Chat badge keeps counting; only the open chat dialog marks messages read there.

## Full screen during play

`enterTableFullscreen()` in `app.js` requests full screen on `document.documentElement`, then locks landscape once that request resolves. Browsers require a user gesture, so call it only from a tap or submit handler, before any `await`: Deal, joining a table, switching to a playing table. Unsupported or rejected calls are swallowed and play continues in the page. `exitTableFullscreen()` unlocks and exits; it runs on going home, the table picker, sign-out and a failed join from outside a table.

Guests never tap Deal (polling turns their table to play), so the first tap inside the gameplay page also requests it, except on Home, a table tab or Leave. This happens once per table entry (`fullscreenOffered`): if the player or browser leaves full screen, it is not requested again until the next entry.

"Full screen during play" in Settings is on by default and stored in `localStorage` as `mr-fullscreen` (`on`/`off`). Turning it off does not leave a full screen that is already active.
- Phone waiting room (same breakpoints): the table heading is one line, seats are compact three-column tiles (six across when sideways), and presence labels show only for problems (away, not responding, reconnecting). The deal bar (`.waiting-deal`) sticks to the bottom edge, so the host's Deal button is on the first screen; its sentence stays as the button's screen-reader description.
- Home (signed-in lobby, `ui/home.js`, "Home (Figma lobby)" section in `styles/04-phones.css`) follows the Figma "Rummy Home Page" frames, adapted for play points: the site header is hidden there and the page has its own white top bar (avatar and play-point chip, both `data-home-profile`), a play-record strip in place of Figma's promo banner (`data-account-figure` points/wins/roundsPlayed, patched by polls), white list cards (seat count pill, status tag, code, `data-table-clock`, six seat segments, Play/Open on `data-switch-table`; red when it is your turn), and the "i" (`data-home-rules`) opening Learn Rummy (`#learn-dialog`), whose cards open the tutorial at the scoring, first or pure-sequence step over it and whose last row opens the house rules. `.home-dock` holds the tab bar (`data-home-tab`) and Create/Join (`data-home-entry`). Phones and tablets fix the dock to the bottom edge and pad `body` by `--home-dock` so it never covers the last card; sideways phones (≤500px tall) put tabs and actions in one slim bar; desktop (≥1024px) moves the dock under the top bar and the guide beside the tables. Cards go two a row from 760px. The page pattern is `assets/figma/home/suits-pattern.svg` (Figma's own pattern has ₹ marks, so it is not used). The joined filters are one swipeable row on phones and are hidden with no tables (`.home-empty-none`).
- Side menu (`#menu-dialog`, `ui/menu.js`): the home top bar's hamburger (`data-home-menu`, `aria-expanded`) opens a modal drawer from the left. It is a native `<dialog>`, so Esc closes it and the shared dialog code traps Tab and returns focus to the hamburger; a click on the backdrop closes it too. Rows (`data-menu`) are My Account, Points history, Leaderboard (opens `#leaderboard-dialog`, a `.fg-page` with period tabs; see GAME_MODES.md), Learn Rummy, Rules, Suggestion Box, Add to home screen and a red Sign out that runs the same `signOut()` as the profile. The Joined tab badge is hidden at 0.
- Phone sign-in (≤700px): the form starts on the first screen; only the headline and one promise line stay above it (sub-copy, stats and card art are hidden), and long form buttons may wrap so the card never overflows.
- Round results use the Figma Game Details layout as a light card sheet over the night table (`#app .results`): one white card per player (`.game-player`, `data-result-player`) ranked by round penalty with the winner first, a trophy for the winner, `round - total` penalties, and that player's cards from `result.scores[].hand` (the winner's in their declared groups, other hands sorted by suit). Live hands are never read. A red `.game-player-dropped` strip sits under dropped players and `.game-details-bar` shows the joker. The points line, personal summary and next-step buttons keep their hooks.
- Phone round results: the result card comes first, then your hand, then the finished table; inside it, "Play another round?" follows your personal summary, ahead of the score table and winning groups. The "X declared!" banner is kept for screen readers only, and the hand's Drop/Discard/Declare row is hidden after the round.
- Phone table headings (waiting room and results match play): one row with the round badge and connection status, then Invite and Leave. "The friends' table" stays in the accessible heading only. At 400px and below, the connection label shrinks to its dot while connected; Syncing and Reconnecting show in full.
- Profile (`#profile-dialog`, `ui/profile.js`): one dialog with two pages, My Account and the Passbook (`profileView` in `app.js`, `data-view` on the dialog, `data-profile-view` buttons). Up to 640px wide it fills the screen as a page with a back header (`.fg-page`); wider it is a 480px dialog. My Account shows the avatar with a pencil (`data-avatar-sheet`, opens the Change Avatar sheet `#avatar-dialog`), the name, the username field with Edit (`data-account-view="username"`, opens Change Username as a sheet over My Account), the play-points card (`data-account-figure`), rows for Points history, Learn Rummy and Suggestion Box, and a red Sign out (`#sign-out`). The Passbook keeps the four history filters (as underlined tabs, one swipeable row) and Newer/Older paging; entries sit under local-date headers (`passbookDay`), with a type icon (win, round played, welcome bonus) and the amount: green `+100` for credits, grey `0` for rounds that paid nothing, never a minus. Each entry is a `<details>` whose bordered box holds the saved round facts and the balance after. `#account-pages-dialog` is a sheet for Change Username and a page (back header) for the Suggestion Box; Back reopens My Account only when the page was opened from it (`accountPageOrigin`). Success messages use the green snackbar: `toast(text, false, true)`. The toast is a manual popover, re-shown on each message so it sits above open dialogs; it has a × to dismiss.
- `#table-switcher` is filled just after each table re-render; `renderRoom` restores the page scroll after that, and CSS reserves its height to avoid a visible jump.
- Below 640px dialogs become bottom sheets. On long sheets the main action sticks to the bottom edge, matching the sticky `.dialog-head`: Learn rummy's Back/Next (`.tutorial-navigation`) and View cards' Return to table (`.hand-view-footer`).
- Card size is 72×104 by default and 57×82 at 600px and below; the browser tests assert these sizes.
