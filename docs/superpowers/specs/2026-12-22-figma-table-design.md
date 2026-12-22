# Figma game table: design

Date: 2026-12-22 · Status: approved for planning · Branch: `feat/figma-table` (from `feat/mobile-playable-ui`, PR #61)

## Intent

The game table should look and feel like the community Rummy UI kit the owner chose, and play well on phones, which most players use. The current table works on phones (PR #61) but does not look like the design.

Design source: Figma file `V4RziZLTtwavK7vX4fXko1` ("Game App | Rummy | Supports Light & Dark Mode | Mobile Screens | Variables (Community)"), page **Game Board**. Main reference frame: `11:75402` "Game Board - Different States of User", 1920×1080 landscape. Its sibling frames cover Cards Deal, Internet Lost, Game Declared by Other, View Cards Modal, Message Notification, Message Input/Modal, Setting Modal, and the Learn Rummy Tutorial and Modals sections. The file opens in the owner's Chrome, so exact colours, sizes and icon shapes can be read there.

## Goals

- **Landscape** (phones held sideways, tablets, desktop) matches the Figma Game Board closely:
  - a dark navy page
  - a green felt oval with a wooden rim
  - opponents seated around the upper rim: avatar circle, a name plate, points underneath, and a "D" dealer badge
  - centre row: the closed deck ("Stars" back) with the wild joker tucked under it, the open-pile card with a "View Cards" chevron button beside it, and a dashed "SHOW HERE" declare zone
  - your hand in its groups along the bottom of the felt
  - a bottom strip with one pill per player: avatar with a timer ring (seconds), "Current : N" and "Total : N"; status bubbles above a pill: "Player Away!", "Wrong Declare!"
  - a top header bar
  - "← Home" at top left and "Refresh" at top right
  - settings and chat as square buttons on the right edge
- **Upright** phones get the same visual language adapted: a tall felt oval, opponents along the top, the centre row in the middle, and your hand plus action buttons at the bottom. It still fits one screen with no page scroll, like PR #61's phone rules.
- **Auto rotate to full screen.** On a user tap that enters play (Deal, Join, or opening a playing table), the app requests full screen on `document.documentElement` and then calls `screen.orientation.lock('landscape')`.
  - Where either call is unsupported or rejected (iPhone Safari), nothing breaks and the upright layout is used.
  - Full screen ends when you leave the table or go home, or when the browser exits it.
  - Turning the device switches layouts at any time through CSS orientation queries.
- **Hand controls are minimal.**
  - The only always-visible hand tool is **Sort**.
  - Tap cards to select them. A **Group** button appears only while 2 or more cards are selected.
  - **Drag a card** with a finger or mouse onto another group to move it there, or onto the empty space after the last group to start a new group.
  - Turn actions (Drop, Discard, Declare) appear only when they are allowed, as today.

## Non-goals

- Money of any kind. Where Figma shows ₹ entry fee, prize or wallet, the header instead shows table information from the existing state: table name or code, round number and your play points. "201 Pool Rummy" variants are not implemented.
- The light-mode variant. The table stays dark (the night theme), per Figma's dark game board.
- New game rules or server changes. This is front end only: `public/**` and `test/ui.test.mjs`.
- Lobby, home, account and tutorial restyles beyond what the table chrome touches.

## Anti-goals

- Breaking one-screen play on phones. Deck, open pile, hand and Discard/Declare must stay fully visible at 360×740, 390×844, 412×915, 667×375 and 844×390.
- A drag that fights scrolling. Horizontal hand scrolling (on short upright phones) must still work. Drag starts only after a long-press (about 250 ms) or more than 8px of mostly-vertical movement on a card.
- Losing accessibility. Every action stays reachable by keyboard and screen reader. Moving a card has a non-drag path: select it, then use Group (into a new group) or the existing arrangement logic.
- External assets. Everything is self-hosted (CSP `default-src 'self'`). No runtime fetches from Figma.

## Constraints

- Runtime is PHP 8.2+ and static ES modules, with no dependencies and no build step.
- `app.js` owns state, listeners, requests and timers. `public/ui/**` stays pure and returns HTML strings.
- Preserve the DOM IDs and `data-action` values the app and tests rely on.
- Exported Figma assets go under `public/assets/figma/` (already allowlisted in `public/router.php`). Prefer CSS (gradients, borders) for the felt and rim, and SVG for icons. Use PNG only where the art is raster (avatars already exist).
- The voice-chat branch (`feat/voice-chat`) is being built in parallel and touches `app.js`, `style.css` and seat markup. It adds `#voice-slot` in the table chrome and `data-voice` on seat elements. This branch should keep seat elements identifiable, e.g. via `[data-player-seat]`, so that merge is mechanical. The owner merges or rebases later.
- Bump the `sw.js` CACHE name if cached files change.

## Approaches considered

1. **Landscape only, with "rotate your phone" when upright.** The closest match to Figma, but iPhone players must rotate by hand. Rejected: upright play was just made to work, and the owner wants both.
2. **Landscape matching Figma plus an upright adaptation (chosen).** The owner picked it. It costs a second layout, but keeps every phone playable.

## Design

- **Layout.** Keep the existing table markup structure where possible (`ui/gameplay.js` and the panels). Restyle it in a new section of `style.css`, scoped to `#app.gameplay-page`, with the orientation media queries `(orientation: landscape)` and `(orientation: portrait)`. Markup changes are allowed where Figma needs new elements: a "SHOW HERE" zone, timer-ring player pills, and the header info. Old elements Figma has no place for (e.g. the sidebar) stay reachable through the settings and chat side buttons or existing dialogs.
- **Declare zone.** "SHOW HERE" is a real control. Tapping it, or dropping a selected or dragged card on it during your turn after drawing, triggers the existing `declare` flow with that card as the final discard. Otherwise it is inert, with an explanatory `aria-disabled`.
- **Timer pills.** The ring shows the current player's remaining seconds, from the existing `deadline`/`serverTime`. Others' pills show their avatar. Status bubbles come from existing presence (`away`/`offline`) and the last invalid-declare result.
- **Full screen.** One small helper in `app.js`, `enterTableFullscreen()`, is called inside the tap handlers for start, join and opening a playing table. It is a no-op when already full screen or unsupported, and swallows rejections. `exitTableFullscreen()` is called when leaving or going home. A setting toggle ("Full screen during play", on by default, stored in `localStorage`) lives in the existing settings panel.
- **Hand tools.** Remove the Arrange, Undo-arrangement and Clear-selection buttons from the toolbar. Sort stays, and Group renders only when 2 or more cards are selected. Keep the underlying functions only if still referenced. Update the Playwright tests that use them.
- **Drag to regroup.** Use pointer events in `app.js`: `pointerdown` on `.card`, a long-press or a vertical-move threshold, then a floating clone that follows the pointer. The drop target is a group container (`data-group` index) or a new-group zone. The drop updates the existing local arrangement state (the same state Group and Sort use) and re-renders. Escape or `pointercancel` aborts. Taps keep the current select behaviour.

## Testing

- **Node (`test/ui-modules.test.mjs`):** new and changed pure markup: the declare zone, player pills with timer seconds, the header without currency, and a toolbar showing only Sort (Group only with 2+ selected).
- **Browser (`test/ui.test.mjs`):**
  - existing tests updated for the removed buttons
  - new: drag a card from group 1 into group 2 and assert the grouping changed
  - new: long-press-drag doesn't break horizontal hand scroll
  - new: tapping SHOW HERE with a selected card after drawing sends `declare`
  - new: full-screen request attempted on Deal (stub `requestFullscreen` and `screen.orientation.lock` and assert they were called; when they reject, the app still works)
  - layout checks at the five phone sizes above: no horizontal overflow, and deck, open pile, hand, Discard and Declare in the viewport
- **Screenshots** at landscape 1280×720, 844×390 and portrait 390×844, compared side by side with the Figma frame by eye.

## Left to the builder

- Exact spacing and type sizes read from Figma, within the one-screen phone constraint.
- Whether the felt is CSS or an exported SVG.
- The card back art: the Figma "Stars" back as SVG or CSS.
- The animation details for deal and drag.
