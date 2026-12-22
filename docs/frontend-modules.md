# Frontend module boundaries

The browser entry point is `public/app.js`. It owns session state, networking, timers, DOM events, and coordination between views. UI markup that does not need those mutable dependencies belongs in `public/ui/`.

| Module | Responsibility | Dependencies |
| --- | --- | --- |
| `public/app.js` | State, requests, polling, event handlers, view orchestration | UI modules, board-state, tutorial |
| `public/ui/home.js` | Private-table lobby, Points/Joined navigation, live membership cards and empty state | Caller-provided account, memberships and formatting helpers |
| `public/ui/account.js` | Registration/sign-in form markup and password confirmation/byte-limit feedback | None |
| `public/ui/table-flows.js` | Table setup text, invite markup and confirmation snapshot checks | board-state and caller-provided snapshots/escaping |
| `public/ui/invite.js` | Same-site invite link/code normalization without network access | URL API |
| `public/ui/tables.js` | Joined-table navigation and multi-table picker markup | Caller-provided data and HTML escape function |
| `public/ui/account-pages.js` | Change Username, Suggestion Box and receipt views | Caller-provided account/draft/receipt and escaping helper |
| `public/ui/avatars.js` | Strict IDs and paths for the five bundled account avatars | None |
| `public/ui/profile.js` | Player profile, avatar form, filtered points history and round-detail markup | Caller-provided profile, offset and formatting functions |
| `public/ui/waiting-room.js` | Waiting-room seats, host controls, invite and chat markup | Room snapshot, draft and caller-provided helpers |
| `public/ui/gameplay.js` | In-game table, cards and sidebar markup | Room snapshot, local hand grouping, draft and helper functions |
| `public/ui/round-results.js` | Finished-round personal summary, score table and next-round actions | Server results, board-state and caller-provided helpers |
| `public/ui/panels/chat.js` | Private table chat dialog markup | Messages, composer state and helpers |
| `public/ui/panels/information.js` | Game information, rule topics and room rules dialog markup | Room snapshot and formatting helpers |
| `public/ui/panels/settings.js` | Display settings dialog markup | Preferences, last-deal availability and save status |
| `public/board-state.js` | Pure table state calculations, phase guidance and hand-bound arrangement snapshots | None |
| `public/tutorial.js` | Tutorial content and optional practice questions | None |
| `public/ui/tutorial.js` | Tutorial topic navigation and practice feedback | Tutorial content and escaping helper |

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
- Below 1100px the sidebar moves under the table.
- While a round is playing (`#app.gameplay-page`) the hand panel sticks to the bottom of the screen at every size, and the turn banner shrinks to one line. Opponent seats are compact chips (a three-column grid on phones) so seats, deck and hand fit together on a 390×844 phone or a 1440×900 laptop.
- Phones during play (≤700px wide, or sideways ≤500px tall) use a one-screen game table at the end of `style.css`. The page never scrolls: `#app.gameplay-page` fills the height under a slim site header (hidden when sideways). Hidden on phones: the footer, the table status line, the chat sidebar (chat opens from the toolbar). The turn banner stays for screen readers only. Upright phones get the Figma table (next bullets). Sideways, opponents are one swipeable strip beside the decks. The felt takes the remaining height, and the hand is a normal block at the bottom, so it never covers the decks. Hand cards fan to fit the width using `--hand-cards`/`--hand-groups` (set on `.hand-scroll` by `gameplay.js`) and container query units. Selected cards rise but stay under their neighbour, so every card edge remains tappable. Groups wrap to a second row only on upright phones at least 880px tall; shorter phones swipe the hand sideways. "Spread out hand cards" keeps its unfanned, scrollable hand. Sideways, the arrange tools and play buttons share the row under the cards. Toasts show at the top during play.
- **Landscape play (`(orientation: landscape)`, every width: sideways phones, tablets, desktop)** uses the Figma game table from the last section of `style.css` (frame 11:75402). It overrides the sideways-phone rules above. Sizes are Figma pixels times `--s` (one 1080th of the height, or one 1600th of the width if that is smaller) with pixel floors for phones. `#app.gameplay-page` is a five-row grid (top bar, seats, centre row, hand, player pills). `.game-layout`, `.table-column` and `.hand-panel` are `display: contents`, and the felt lines its rows up with the page through `subgrid`. Toolbar buttons stay in `nav.board-toolbar` but are `position: fixed` into Figma's places: Home top left, Refresh (`data-action="refresh"`, runs a poll) top right, Settings and Chat (`.side-button`) as right-edge tabs, Standings, Table info and Learn rummy as a slim left column, View cards anchored beside the open pile (CSS anchor positioning, with a right-edge fallback). The sidebar is visually hidden (chat opens from the side button) but still holds the chat draft. `gameplay.js` adds `.table-header-info` (table, round, play points; never currency), `.show-zone` (SHOW HERE, `data-action="show"`, `aria-disabled` with a `title` until you have drawn and selected one card; then it runs the Declare flow), `.seat-plate` and `.player-pills` (one `[data-player-seat]` pill per player with a `.timer-ring` that `updateClock` fills for the current player, Current/Total from `penalty`/`total`, and "Player away"/"Wrong declare" bubbles). Outside landscape those new elements are hidden and `.seat-plate` is `display: contents`.
- **Upright phone play (`(orientation: portrait) and (max-width: 700px)`)** uses the same Figma language from the final section of `style.css`, on top of the phone dock rules. A slim top bar of round buttons (Home, connection dot, Invite, Leave; profile, How to play, Refresh; all `position: fixed`, labels kept for assistive tech), the `.table-header-info` strip, then one row with the joined-table switcher and the small round tools (Learn rummy, Standings, Table info, Chat with its unread badge, Settings). The felt is a tall rounded table with the wooden rim; opponents sit on its upper rim in one arc of avatar plus `.seat-plate` (name, Pts), five fitting at 360px. The centre row is the Stars deck with the joker tucked under, the open pile, View cards (anchored to `.view-cards-slot`, or a sixth round tool without anchor positioning) and SHOW HERE. The hand panel is a grid: Sort/Group and your clock on the felt's lower edge, the fanned cards (same `--hand-cards` formula; wraps at 880px+ tall), then Drop/Discard/Declare. `.player-pills` is a three-column grid at the bottom so every timer ring stays visible; status bubbles become small tags on the pill edge with `pointer-events: none`. Tablets held upright keep the earlier board.
- Phone waiting room (same breakpoints): the table heading is one line, seats are compact three-column tiles (six across when sideways), and presence labels show only for problems (away, not responding, reconnecting). The deal bar (`.waiting-deal`) sticks to the bottom edge, so the host's Deal button is on the first screen; its sentence stays as the button's screen-reader description.
- Phone lobby (≤700px): one-line welcome title and tabs; the table filters are one swipeable row.
- Phone sign-in (≤700px): the form starts on the first screen; only the headline and one promise line stay above it (sub-copy, stats and card art are hidden), and long form buttons may wrap so the card never overflows.
- Phone round results: the result card comes first, then your hand, then the finished table; inside it, "Play another round?" follows your personal summary, ahead of the score table and winning groups. The "X declared!" banner is kept for screen readers only, and the hand's Drop/Discard/Declare row is hidden after the round.
- Phone table headings (waiting room and results match play): one row with the round badge and connection status, then Invite and Leave. "The friends' table" stays in the accessible heading only. At 400px and below, the connection label shrinks to its dot while connected; Syncing and Reconnecting show in full.
- Profile: account actions (Change username, Suggestion box, Sign out) come before the points history in the markup (`ui/profile.js`), so they are not buried under 20 history entries on a phone. On phone sheets the history filters are one swipeable row.
- `#table-switcher` is filled just after each table re-render; `renderRoom` restores the page scroll after that, and CSS reserves its height to avoid a visible jump.
- Below 640px dialogs become bottom sheets. On long sheets the main action sticks to the bottom edge, matching the sticky `.dialog-head`: Learn rummy's Back/Next (`.tutorial-navigation`) and View cards' Return to table (`.hand-view-footer`).
- Card size is 72×104 by default and 57×82 at 600px and below; the browser tests assert these sizes.
