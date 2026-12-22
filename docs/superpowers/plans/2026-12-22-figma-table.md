# Figma Game Table Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the game table to match the Figma Game Board in landscape and in an upright adaptation. Add auto full screen in landscape, and reduce hand tools to Sort plus touch grouping (tap-select + Group, and drag between groups).

**Architecture:** Front end only.
- Pure markup changes go in `public/ui/gameplay.js` and the panels. They are unit-tested in `test/ui-modules.test.mjs`.
- Behaviour (pointer drag, full screen, declare zone) goes in `public/app.js`.
- The look goes in a new orientation-scoped section at the end of `public/style.css`.
- Browser tests go in `test/ui.test.mjs`.

**Tech Stack:** Native ES modules, CSS (container queries, orientation media queries, `:has()`), Pointer Events, the Fullscreen API, the Screen Orientation API, Node `node:test`, and Playwright (local Chrome).

**Spec:** `docs/superpowers/specs/2026-12-22-figma-table-design.md`

**Visual reference:** `/private/tmp/claude-501/s/040777812820/scratchpad/figma/game-board-11-75402.png` (Figma frame 11:75402, 1920×1080, page background `#17162E`). The Figma file is also open in the owner's Chrome. Recreate the art in CSS or SVG and **do not download/export files from Figma**.

## Global Constraints

- **Runtime:** no dependencies, no build step, and no external URLs. CSP is `default-src 'self'`.
- **Purity:** `public/ui/**` stays pure: it takes an escape helper, escapes untrusted values, and has no DOM access or listeners. `app.js` owns listeners, timers and requests.
- **DOM contract:** preserve DOM IDs and `data-action` values except the ones this plan removes (`arrange`, `undo-arrangement`, `clear-selection` buttons). Keep `[data-player-seat="<id>"]` on every opponent seat element, because the voice branch merges onto it.
- **No money:** no ₹, currency or wallet text anywhere. The header shows `Table <code>`, `Round N` and your play points (`account.points` when present).
- **Phone fit:** at 360×740, 390×844, 412×915, 667×375 and 844×390 there is no horizontal page overflow, and the closed deck, open pile, the whole hand row, and the Discard and Declare buttons are inside the viewport during your turn.
- **Drag:** drag starts only after a 250 ms long-press, or after more than 8px of movement whose vertical part is larger than its horizontal part. Otherwise a pointer gesture is a tap (select) or a horizontal scroll.
- **Full screen:** request it only inside a user-tap handler. Call `screen.orientation.lock('landscape')` only after full screen resolves. Swallow every rejection. The setting is stored under the `localStorage` key `mr-fullscreen` (`'off'` disables it; the default is on).
- **Caching:** bump the `public/sw.js` CACHE name if a cached file changes.

## Review Focus

1. **A tap on a card while the hand is scrolled sideways.** It must select, not start a drag or jump the scroll. Test: T1 "a short tap selects and a horizontal swipe scrolls without dragging".
2. **Dropping a card on its own group, or outside any group.** The arrangement is unchanged and no card is lost or duplicated. Test: T1 "drop outside or on own group leaves arrangement intact".
3. **Fullscreen or orientation lock rejected (iPhone, desktop).** The tap still deals or joins and no error toast appears. Test: T4 "rejected fullscreen still deals".
4. **SHOW HERE tapped before drawing, or not on your turn.** Nothing is sent, and the zone explains why. Test: T2 "show zone is inert until you can declare".
5. **6 players on an upright 360px phone.** All opponent seats are visible or reachable and nothing overflows. Test: T3 phone-fit check with 6 players.

---

### Task 1: Hand tools: Sort only, contextual Group, drag to regroup

**Files:**
- Modify: `public/ui/gameplay.js` (the hand toolbar markup, and a new-group drop zone)
- Modify: `public/app.js` (pointer drag; remove the arrange, undo and clear handlers if they become unreferenced)
- Modify: `public/style.css`
- Test: `test/ui-modules.test.mjs`, `test/ui.test.mjs`

**Interfaces (produces):**
- Each hand group element carries `data-group="<index>"` (0-based, in the order of `groups`). Loose cards sit in an element with `data-group="loose"`.
- A trailing `<div class="new-group-zone" data-group="new" aria-hidden="true">` is rendered only while a drag is active. `app.js` toggles the `.dragging` class on `#player-hand-panel`, so the zone can always be rendered and shown with CSS.
- `moveCardToGroup(groups, cardId, target)` is a pure helper exported from `public/board-state.js`.
  - `target` is an index number, `'new'` or `'loose'`.
  - It returns a new groups array with the card removed from its old group and appended to the target. Empty groups are dropped.
  - Moving a card onto its own group, or to an invalid target, returns the input unchanged (the same reference).

**Steps:**
- [ ] **Step 1: Write the failing unit tests**
  - `hand toolbar shows only Sort, and Group only with two or more selected`:
    - `gameplayMarkup` with 0 or 1 selected contains `data-action="sort"`, and does not contain `data-action="group"`, `data-action="arrange"`, `data-action="undo-arrangement"` or `data-action="clear-selection"`.
    - With 2 selected it contains `data-action="group"`.
  - `moveCardToGroup moves, creates and ignores no-op targets`:
    - `[{ids:['a','b']},{ids:['c']}]`, moving `'a'` to `1`, gives `[{ids:['b']},{ids:['c','a']}]`.
    - Moving to `'new'` appends `{ids:['a']}`.
    - Moving `'c'` (the only card in its group) to `0` gives `[{ids:['a','b','c']}]`.
    - Moving to its own group or to `99` returns the same reference (`assert.equal`).
  Keep any other fields on a group object, such as a title, when moving.
- [ ] **Step 2:** Run `node --test test/ui-modules.test.mjs`. It should FAIL.
- [ ] **Step 3: Implement the markup, the helper and the CSS.**
- [ ] **Step 4: Write the failing browser tests**
  - `dragging a card onto another group moves it`: long-press the first card of group 0 with `page.mouse` (down, wait 300 ms, move to group 1, up). Then group 1 contains that card's `data-card-id` (or whichever attribute cards carry; check `card()` in app.js).
  - `a short tap selects and a horizontal swipe scrolls without dragging`
  - `drop outside or on own group leaves arrangement intact`
- [ ] **Step 5:** Update the existing tests that use arrange, undo or clear (about 15 references; `grep -n 'arrange\|undo-arrangement\|clear-selection' test/ui.test.mjs`). Replace each flow with Sort, Group or drag, keeping what the test was about.
- [ ] **Step 6: Implement pointer drag in `app.js`**
  - Use Pointer Events on `#player-hand-panel`, with `setPointerCapture`.
  - The drag shows a floating clone `.drag-ghost` on `document.body`. Find the drop target with `document.elementFromPoint(...).closest('[data-group]')`.
  - Escape or `pointercancel` aborts.
  - On a drop, call `moveCardToGroup`, then the existing save/render path that Group uses.
- [ ] **Step 7:** Run `CHROMIUM_PATH=... node --test --test-name-pattern="drag|tap|group|sort|arrange" test/ui.test.mjs` and the unit tests. They should PASS.
- [ ] **Step 8:** Commit `feat(table): sort-only hand tools and drag to regroup`.

### Task 2: Landscape Figma table

**Files:**
- Modify: `public/ui/gameplay.js` (header info, seat plates, centre row with the SHOW HERE zone, player pills strip, side buttons)
- Modify: `public/app.js` (SHOW HERE handler, timer ring update in `updateClock`)
- Modify: `public/style.css`
- Test: `test/ui-modules.test.mjs`, `test/ui.test.mjs`

**Interfaces:**
- **Consumes:** T1's `data-group`.
- **Produces, markup:**
  - `.table-header-info` contains `Table ${code}` · `Round ${round}` · `${points} pts` (the points part appears only when `state.account?.points` is a number). It never contains "₹".
  - `button.show-zone[data-action="show"]`, enabled only when `myTurn`, you have drawn (hand length 14) and exactly one card is selected. Otherwise it has `aria-disabled="true"` and a `title` explaining why.
  - `.player-pills` holds one `.player-pill[data-player-seat="<id>"]` per player, containing:
    - an avatar
    - `<span class="timer-ring" data-timer="<id>">` (seconds text filled by `updateClock` for the current player only; CSS `--progress` from 0 to 1)
    - `Current : ${roundPenalty}` and `Total : ${score}`, using the fields the room view already has (check `rummy_public`; use the existing score fields and `0` when absent)
    - a `.pill-bubble` showing "Player away" for presence `away`/`offline`, or "Wrong declare" when that player has `invalidDeclare` (or whatever field exists)
  - Opponent seats along the rim keep `data-player-seat`, and get `.seat-plate` with the name and `${points} Pts`. The dealer gets a `.dealer-badge` "D" if the state names a dealer (check `rummy_public`; omit the badge if there's no field).
  - Side buttons `button.side-button[data-action="settings"]` and `[data-action="chat"]`. Reuse the existing settings and chat openers' actions or IDs if they exist; grep app.js.
- **Produces, behaviour:** `data-action="show"` calls the existing declare flow with the selected card. That is the same request the Declare button makes.

**Steps:**
- [ ] **Step 1: Write the failing unit tests**
  - `table header shows table, round and points without currency`: the markup matches `/Table ABC/`, `/Round 3/`, and has no `₹`.
  - `show zone is enabled only on your turn after drawing with one card selected`: three state variants. The disabled ones have `aria-disabled="true"` and `title`.
  - `player pills render current, total and away bubbles`: assert the `data-player-seat` count equals the players count, and that "Player away" appears for an away player.
- [ ] **Step 2:** Run them. They should FAIL. **Step 3:** Implement the markup.
- [ ] **Step 4: Write the CSS** for landscape (`@media (orientation: landscape)`, scoped to `#app.gameplay-page`):
  - a navy page `#17162E`
  - a felt oval (radial and linear gradients with fine diagonal stripes via `repeating-linear-gradient`), a wooden rim (border plus gradient)
  - seats positioned along the upper rim
  - the centre row
  - the hand groups overlapping inside the felt bottom
  - the pill strip fixed along the bottom
  - the side buttons on the right edge
  - the header bar as a trapezoid (`clip-path`)
  - the card back "Stars" in gold `#C8A400`-ish with dark text, in CSS
  Match the reference image by eye at 1280×720 and 844×390.
- [ ] **Step 5: Write the failing browser test** `show zone is inert until you can declare` and `tapping SHOW HERE with a selected card after drawing sends declare` (the route mock captures the action body; assert `action: 'declare'` and the `cardId`). **Step 6:** Implement the handler. **Step 7:** Run the related browser tests. They should PASS.
- [ ] **Step 8:** Take screenshots at 1280×720 and 844×390 into the scratchpad `shots/figma-*.png` and compare them with the reference. **Step 9:** Commit `feat(table): Figma landscape game board`.

### Task 3: Upright adaptation and phone fit

**Files:** `public/style.css` (`@media (orientation: portrait)`, scoped to `#app.gameplay-page`, merged into or replacing the PR #61 upright rules where they conflict), and `test/ui.test.mjs`.

**Steps:**
- [ ] **Step 1: Write the failing browser test** `figma table fits phones`. For each size in the Global Constraints, with 6 players during your turn after drawing:
  - `scrollWidth <= innerWidth`
  - the bounding boxes of the closed deck, the open pile, `#player-hand-panel .hand-scroll` and the `discard` and `declare` buttons lie within the viewport (`top >= 0 && bottom <= innerHeight`)
  - every opponent `[data-player-seat]` in the seats area is either visible or inside a horizontally scrollable strip
- [ ] **Step 2:** Run it. It should FAIL on at least one size. **Step 3:** Write the upright CSS:
  - a tall felt oval
  - opponents in a top arc or strip using the same plate style
  - the centre row
  - the hand fan (keep PR #61's `--hand-cards` fan formula)
  - the pills strip compact or swipeable
- [ ] **Step 4:** Run the fit test plus the full ui suite. Everything should PASS. **Step 5:** Take screenshots at 390×844 and 360×740. **Step 6:** Commit `feat(table): upright Figma table for phones`.

### Task 4: Auto rotate to full screen

**Files:**
- `public/app.js`
- `public/ui/panels/settings.js` (the toggle)
- `test/ui-modules.test.mjs`, `test/ui.test.mjs`

**Interfaces (produces):**
- `enterTableFullscreen()` and `exitTableFullscreen()` in `app.js`, following the Global Constraints rules.
- The settings panel gets a checkbox `#fullscreen-setting` labelled "Full screen during play".

**Steps:**
- [ ] **Step 1: Write the failing tests**
  - Unit: `settings panel offers the full-screen toggle`.
  - Browser `dealing requests full screen and landscape lock`: an init script stubs `document.documentElement.requestFullscreen` and `screen.orientation.lock` to record calls and resolve. Click Deal, then assert both were called, in that order.
  - Browser `rejected fullscreen still deals`: the stubs reject. The deal request is sent and no error toast is visible.
  - Browser `the toggle off skips full screen`.
- [ ] **Step 2:** Run them. They should FAIL. **Step 3:** Implement it. Call `enterTableFullscreen` from the start (Deal), join, and open-playing-table tap handlers. Call `exitTableFullscreen` on leave or home.
- [ ] **Step 4:** Run the tests. They should PASS. **Step 5:** Commit `feat(table): auto full screen and landscape lock on play`.

### Task 5: Docs and full verification

**Files:** `docs/GAME_BOARD_IMPLEMENTATION.md` (a section on the new Figma source, what matches and the deliberate differences: no money, an upright adaptation, Sort-only tools), `docs/frontend-modules.md` (the responsive rules), and `README.md` if it mentions Arrange.

- [ ] **Step 1:** Write the docs.
- [ ] **Step 2:** Run `node --test test/board-state.test.mjs test/ui-modules.test.mjs` and the full `CHROMIUM_PATH=... node --test test/ui.test.mjs`. Everything should PASS.
- [ ] **Step 3:** Commit `docs(table): Figma table notes`.
