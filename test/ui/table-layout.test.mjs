// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
// Run: npm install --no-save playwright && npx playwright install chromium
//      npm run test:ui
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cardTap, close, figmaPlayers, fixture, lobby, open, openSettingsTool, phone, requested, screenCalls, screenStub, until } from './helpers.mjs';

for (const [width, height] of [[667, 375], [844, 390], [1280, 720]]) {
  test(`Figma landscape table fits your turn with six players at ${width}x${height}`, async t => {
    const { page, room, requests, errors } = await fixture(t, { width, height }, false, { players: figmaPlayers(), round: 3 });
    await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
    await page.locator('[data-card="drawn"]').click(cardTap);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    for (const selector of ['.deck-area [data-draw="stock"]', '[data-draw="discard"]', '.hand-scroll', '.show-zone', '[data-action="discard"]', '[data-action="declare"]', '[data-action="drop"]', '.control-bar', '.control-bar .table-tab', '.control-bar .add-table', '.table-header-info', '[data-home]', '[data-action="refresh"]', '.side-button[data-panel="settings"]', '.side-button[data-panel="chat"]', '[data-panel="hand"]', '[data-action="sort"]']) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box && box.width > 0 && box.y >= 0 && box.y + box.height <= height + 1 && box.x >= 0 && box.x + box.width <= width + 1, `${selector} in view: ${JSON.stringify(box)}`);
    }
    // Every hand card's exposed edge is on screen and inside the hand row.
    const hand = await page.locator('.hand-scroll').boundingBox();
    for (const box of await page.locator('.hand-scroll [data-card]').evaluateAll(cards => cards.map(c => { const b = c.getBoundingClientRect(); return { x: b.x, y: b.y }; })))
      assert.ok(box.x >= hand.x - 1 && box.x + 8 <= hand.x + hand.width + 1 && box.y >= 0, `card in hand row: ${JSON.stringify(box)}`);
    // Play buttons never sit under the SHOW HERE zone or the decks.
    const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    const zone = await page.locator('.show-zone').boundingBox();
    for (const action of ['discard', 'declare', 'drop']) assert.equal(overlap(await page.locator(`[data-action="${action}"]`).boundingBox(), zone), false, `${action} clear of SHOW HERE`);
    // The bar is yours alone; each opponent's total, round score and status sit on their seat.
    assert.equal(await page.locator('.control-bar [data-player-seat]').count(), 1);
    assert.match(await page.locator('.control-bar .player-pill[data-player-seat="me"]').innerText(), /Current : 0[\s\S]*Total : 98/);
    assert.equal(await page.locator('.player-pills').count(), 0);
    assert.match(await page.locator('.table-header-info').innerText(), /Table ABCDEF123456[\s\S]*Round 3[\s\S]*10,000 pts/);
    assert.doesNotMatch(await page.locator('#app').innerText(), /₹/);
    assert.match(await page.locator('.seat[data-player-seat="third"] .pill-bubble').innerText(), /Player away/i);
    assert.match(await page.locator('.seat[data-player-seat="fourth"] .seat-current').innerText(), /Current : 20/);
    assert.match(await page.locator('.seat[data-player-seat="fourth"] .seat-score').innerText(), /66 Pts/);
    // A live opponent's hand value stays hidden until the round ends; only a drop shows a number.
    assert.match(await page.locator('.seat[data-player-seat="third"] .seat-current').innerText(), /Current : –/);
    // Only ← Home and Refresh in the top bar: no invite, leave, profile, How to play or left tool column.
    for (const selector of ['.room-heading [data-action="invite"]', '[data-action="leave"]', '.tool-standings', '.tool-info', '.tool-learn'])
      assert.equal(await page.locator(`#app ${selector}`).count(), 0, `${selector} left the table`);
    for (const selector of ['#profile-button', '#rules-button']) assert.equal(await page.locator(selector).isVisible(), false, `${selector} hidden`);
    assert.match(await page.locator('.timer-ring[data-timer="me"]').innerText(), /^\d+s$/);
    assert.equal(await page.locator('.timer-ring[data-timer="other"]').innerText(), '');
    assert.match(await page.locator('[data-player-seat="other"] .seat-plate').innerText(), /Friend\s*50 Pts/);
    assert.equal(await page.locator('.sidebar').evaluate(el => el.getBoundingClientRect().width <= 1), true);
    // Side buttons reuse the existing chat and settings sheets; Refresh asks for a fresh snapshot.
    await page.locator('.side-button[data-panel="chat"]').click();
    assert.equal(await page.locator('#game-panel-title').innerText(), 'Table talk'); await close(page);
    await page.locator('.side-button[data-panel="settings"]').click();
    assert.equal(await page.locator('#game-panel-title').innerText(), 'Your display settings'); await close(page);
    const polls = await page.evaluate(() => performance.getEntriesByType('resource').filter(e => e.name.includes('/api/tables')).length);
    await page.locator('[data-action="refresh"]').click();
    await page.waitForFunction(count => performance.getEntriesByType('resource').filter(e => e.name.includes('/api/tables')).length > count, polls);
    assert.equal(requests.filter(r => r.action !== 'draw').length, 0); assert.deepEqual(errors, []);
  });
}

// Upright phones get the same Figma language; every size keeps your whole turn on one screen.
for (const [width, height] of [[360, 740], [390, 844], [412, 915], [667, 375], [844, 390]]) {
  test(`figma table fits phones at ${width}x${height}`, async t => {
    const { page, room, errors } = await fixture(t, { width, height }, false, { players: figmaPlayers(), round: 3 });
    await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
    await page.locator('[data-card="drawn"]').click(cardTap);
    assert.equal(await page.locator('.hand-scroll [data-card]').count(), 14);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no horizontal page overflow');
    const inView = box => box && box.width > 0 && box.height > 0 && box.y >= 0 && box.y + box.height <= height + 1 && box.x >= 0 && box.x + box.width <= width + 1;
    const portrait = height > width;
    const always = ['.deck-area [data-draw="stock"]', '[data-draw="discard"]', '#player-hand-panel .hand-scroll', '[data-action="discard"]', '[data-action="declare"]'];
    const upright = ['.table-header-info', '[data-home]', '[data-action="refresh"]', '.show-zone', '[data-action="sort"]', '[data-panel="chat"]', '[data-panel="settings"]', '[data-panel="hand"]', '[data-action="drop"]', '.control-bar .table-tab', '.control-bar .add-table', '.player-pill[data-player-seat="me"] .timer-ring'];
    for (const selector of [...always, ...(portrait ? upright : [])])
      assert.ok(inView(await page.locator(selector).boundingBox()), `${selector} in view: ${JSON.stringify(await page.locator(selector).boundingBox())}`);
    // Every opponent is on screen, or inside a strip that scrolls sideways.
    const seats = await page.locator('.seats [data-player-seat]').evaluateAll(els => els.map(el => {
      const b = el.getBoundingClientRect();
      let strip = el.parentElement; const style = getComputedStyle(strip);
      const scrollable = /auto|scroll/.test(style.overflowX) && strip.scrollWidth > strip.clientWidth;
      return { id: el.dataset.playerSeat, visible: b.width > 0 && b.height > 0 && b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, scrollable };
    }));
    assert.equal(seats.length, room.players.length - 1);
    for (const seat of seats) assert.ok(seat.visible || seat.scrollable, `seat ${seat.id} visible or in a scrollable strip`);
    if (portrait) {
      // Figma plates, wooden rim, centre row and a pill strip that shows the turn ring.
      assert.equal(await page.locator('[data-player-seat="other"] .seat-plate').evaluate(el => getComputedStyle(el).display), 'grid');
      assert.match(await page.locator('[data-player-seat="other"] .seat-plate').innerText(), /Friend\s*50 Pts/);
      assert.match(await page.locator('.felt-table').evaluate(el => getComputedStyle(el).backgroundImage), /linear-gradient\(rgb\(183, 122, 69\)/);
      assert.match(await page.locator('.table-header-info').innerText(), /Table ABCDEF123456[\s\S]*Round 3/);
      assert.match(await page.locator('.timer-ring[data-timer="me"]').innerText(), /^\d+s$/);
      assert.equal(await page.locator('.control-bar').evaluate(el => el.scrollWidth <= el.clientWidth), true, 'the control bar fits');
      assert.equal(await page.locator('.seat .pill-bubble').first().evaluate(el => getComputedStyle(el).pointerEvents), 'none');
      // One slim top row: ← Home, the header strip and Refresh share it; nothing else sits up there.
      const home = await page.locator('[data-home]').boundingBox(), header = await page.locator('.table-header-info').boundingBox(), refresh = await page.locator('[data-action="refresh"]').boundingBox();
      for (const box of [header, refresh]) assert.ok(Math.abs((box.y + box.height / 2) - (home.y + home.height / 2)) <= 2, `top row is one line: ${JSON.stringify(box)}`);
      const felt = await page.locator('.felt-table').boundingBox();
      assert.ok(felt.y > home.y + home.height, 'the felt starts under the top row');
      // Declare is on the left and Discard on the right, in one row under the decks and clear of your hand.
      const stock = await page.locator('.deck-area [data-draw="stock"]').boundingBox(), zone = await page.locator('.show-zone').boundingBox();
      const discardPlace = await page.locator('.discard-zone').boundingBox(), tools = await page.locator('.hand-tools').boundingBox();
      assert.ok(zone.y >= stock.y + stock.height, 'Declare under the decks'); assert.ok(zone.x + zone.width < discardPlace.x, 'Declare left of Discard');
      assert.ok(Math.abs(zone.y - discardPlace.y) < 1 && discardPlace.y + discardPlace.height <= tools.y, 'Declare and Discard share a row above your hand');
      // Play buttons never sit under the SHOW HERE zone.
      const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      for (const action of ['discard', 'declare', 'drop']) assert.equal(overlap(await page.locator(`[data-action="${action}"]`).boundingBox(), zone), false, `${action} clear of SHOW HERE`);
      // Controls that were 44px+ keep a 44px target: real height for play buttons and tabs, a hit area for round tools.
      if (width <= 390) {
        for (const selector of ['[data-action="drop"]', '[data-action="discard"]', '[data-action="declare"]', '.table-tab', '.table-switcher .add-table', '.side-button[data-panel="settings"]', '.side-button[data-panel="chat"]'])
          assert.ok((await page.locator(selector).boundingBox()).height >= 44, `${selector} at least 44px tall`);
        const round = ['[data-home]', '[data-action="refresh"]', '.table-tab', '.table-switcher .add-table'];
        for (const selector of round) {
          const misses = await page.locator(selector).evaluate(el => { const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
            return [[x - 21, y], [x + 21, y], [x, y - 21], [x, y + 21]].filter(([px, py]) => !el.contains(document.elementFromPoint(px, py))).map(p => p.map(Math.round).join(',')); });
          assert.deepEqual(misses, [], `${selector} takes taps 21px from its centre`);
        }
      }
      // "+ Add table" is a compact round + (its full name stays accessible), never text cut mid-word.
      const add = page.locator('.table-switcher .add-table');
      assert.match(await add.evaluate(el => el.textContent), /\+ Add table \(1\/3\)/);
      assert.equal(await add.evaluate(el => getComputedStyle(el).fontSize), '0px');
      const addBox = await add.boundingBox(); assert.ok(addBox.x + addBox.width <= (await page.locator('.control-bar .player-pill').boundingBox()).x, '+ fully visible before your pill');
      // Settings and Chat are tabs on the right edge, clear of the centre row's SHOW HERE.
      for (const tab of ['settings', 'chat']) {
        const box = await page.locator(`.side-button[data-panel="${tab}"]`).boundingBox();
        assert.ok(Math.abs(box.x + box.width - width) <= 1, `${tab} tab on the right edge`);
        assert.equal(overlap(box, zone), false, `${tab} tab clear of SHOW HERE`);
      }
      // Away seats are never gold: gold marks only the seat whose turn it is.
      const ring = await page.locator('[data-player-seat="third"] > .avatar').evaluate(el => { const c = getComputedStyle(el); return { color: c.borderTopColor, style: c.borderTopStyle }; });
      assert.notEqual(ring.color, 'rgb(255, 213, 74)'); assert.notEqual(ring.color, 'rgb(245, 165, 36)'); assert.equal(ring.style, 'dashed');
      // Small floating side buttons still open the existing sheets.
      await page.locator('.side-button[data-panel="chat"]').click();
      assert.equal(await page.locator('#game-panel-title').innerText(), 'Table talk'); await close(page);
      await page.locator('.side-button[data-panel="settings"]').click();
      assert.equal(await page.locator('#game-panel-title').innerText(), 'Your display settings'); await close(page);
    }
    if (process.env.UI_SCREENSHOT_DIR) { await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true }); await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `figma-phone-${width}x${height}.png`) }); }
    assert.deepEqual(errors, []);
  });
}

// Joined tables on upright phones: every tab and the + tool sit fully inside the switcher, never clipped.
for (const [width, height] of [[360, 740], [390, 844]]) {
  for (const count of [2, 3]) {
    test(`figma table fits ${count} joined tables on phones at ${width}x${height}`, async t => {
      const { page, room, rooms, errors } = await fixture(t, { width, height }, true, { players: figmaPlayers(), round: 3 });
      if (count === 3) rooms.set('CCCCCC123456', { ...structuredClone(room), code: 'CCCCCC123456', messages: [] });
      await page.waitForFunction(n => document.querySelectorAll('.table-switcher .table-tab').length === n, count);
      const boxes = await page.locator('.table-switcher').evaluate(nav => {
        const v = nav.getBoundingClientRect();
        return [...nav.querySelectorAll('.table-tab, .add-table')].map(el => { const b = el.getBoundingClientRect(); return { label: el.getAttribute('aria-label') || el.textContent.trim(), inside: b.left >= v.left - 0.5 && b.right <= v.right + 0.5 && b.top >= v.top - 0.5 && b.bottom <= v.bottom + 0.5 && b.height >= 44, scroll: nav.scrollWidth <= nav.clientWidth }; });
      });
      assert.equal(boxes.length, count + 1);
      for (const box of boxes) assert.ok(box.inside && box.scroll, `${box.label} fully inside the switcher`);
      // The chips share the bar's first row with your pill, never under it.
      const add = await page.locator('.control-bar .add-table').boundingBox(), pill = await page.locator('.control-bar .player-pill').boundingBox();
      assert.ok(add.x + add.width <= pill.x + 1, 'chips and + clear of your pill');
      assert.ok(Math.abs((add.y + add.height / 2) - (pill.y + pill.height / 2)) <= 2, 'chips and pill share a row');
      for (const selector of ['.deck-area [data-draw="stock"]', '#player-hand-panel .hand-scroll', '[data-action="declare"]', '[data-panel="settings"]']) {
        const box = await page.locator(selector).boundingBox();
        assert.ok(box && box.y >= 0 && box.y + box.height <= height + 1, `${selector} in view: ${JSON.stringify(box)}`);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      if (process.env.UI_SCREENSHOT_DIR) await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `figma-phone-${width}x${height}-${count}tables.png`) });
      assert.deepEqual(errors, []);
    });
  }
}

test('upright: an away player whose turn it is keeps a full-strength gold ring', async t => {
  const { page, errors } = await fixture(t, { width: 390, height: 844 }, false, { players: figmaPlayers(), turn: 'third' });
  await page.locator('.seats [data-player-seat="third"].active').waitFor();
  const ring = await page.locator('.seats [data-player-seat="third"] > .avatar').evaluate(el => { const c = getComputedStyle(el); return { color: c.borderTopColor, filter: c.filter, opacity: c.opacity }; });
  assert.deepEqual(ring, { color: 'rgb(255, 213, 74)', filter: 'none', opacity: '1' });
  // The player whose turn it is wears the countdown ring on their seat.
  assert.match(await page.locator('.seats [data-player-seat="third"] .timer-ring').innerText(), /^\d+s$/);
  assert.deepEqual(errors, []);
});

test('landscape keyboard focus never lands on the hidden sidebar', async t => {
  const { page, errors } = await fixture(t, { width: 1280, height: 720 }, false, { history: [{ round: 1, winner: 'Me', scores: [] }, { round: 0, winner: 'Friend', scores: [] }] });
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => { const el = document.activeElement, b = el.getBoundingClientRect(); return { inSidebar: !!el.closest('.sidebar'), w: b.width, h: b.height, id: el.id || el.className }; });
    assert.equal(focus.inSidebar, false, `focus in sidebar: ${focus.id}`);
    assert.ok(focus.w > 1 && focus.h > 1, `focused element has a visible box: ${JSON.stringify(focus)}`);
  }
  assert.deepEqual(errors, []);
});

// Figma 11:79205: the bottom bar is yours. Joined tables and + on the left, your ring and scores, then the play buttons.
for (const [width, height] of [[1280, 720], [844, 390], [390, 844]]) {
  test(`the control bar holds your tables, your ring and scores, and the play buttons at ${width}x${height}`, async t => {
    const { page, requests, errors } = await fixture(t, { width, height }, false, { players: figmaPlayers(), round: 3 });
    const bar = page.locator('.control-bar');
    assert.equal(await bar.locator('[data-switch-table]').count(), 1);
    assert.equal(await bar.locator('[data-add-table]').count(), 1);
    assert.match(await bar.locator('.player-pill[data-player-seat="me"]').innerText(), /Current : 0[\s\S]*Total : 98/);
    assert.match(await bar.locator('.timer-ring[data-timer="me"]').innerText(), /^\d+s$/);
    assert.match(await bar.locator('[data-table-ring="ABCDEF123456"]').textContent(), /^\d+s$/);
    assert.deepEqual(await bar.locator('.bar-actions .button').evaluateAll(els => els.map(el => el.dataset.action)), ['drop', 'declare', 'discard']);
    // Same legality as before: Discard and Declare wait for a drawn card and one selection.
    assert.equal(await bar.locator('[data-action="discard"]').isDisabled(), true);
    assert.equal(await bar.locator('[data-action="declare"]').isDisabled(), true);
    const barBox = await bar.boundingBox();
    assert.ok(barBox.y + barBox.height <= height + 1 && barBox.x >= 0 && barBox.x + barBox.width <= width + 1, `bar in view: ${JSON.stringify(barBox)}`);
    // The bar never covers a hand card's tappable edge.
    const covered = await page.locator('.hand-scroll [data-card]').evaluateAll(cards => cards.filter(c => { const b = c.getBoundingClientRect(); return !c.contains(document.elementFromPoint(b.left + 8, b.top + 24)); }).map(c => c.dataset.card));
    assert.deepEqual(covered, []);
    await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
    await page.locator('[data-card="drawn"]').click(cardTap);
    assert.equal(await bar.locator('[data-action="discard"]').isDisabled(), false);
    assert.equal(await bar.locator('[data-action="declare"]').isDisabled(), false);
    await bar.locator('[data-action="declare"]').click();
    await page.locator('#confirm-dialog[open]').waitFor(); await page.getByRole('button', { name: 'Cancel', exact: true }).last().click();
    await bar.locator('[data-action="discard"]').click();
    await page.waitForFunction(() => document.querySelector('[data-player-seat="other"].active'));
    assert.deepEqual(requests.map(r => r.action), ['draw', 'discard']);
    assert.deepEqual(errors, []);
  });
}

test('table chips in the control bar switch tables, show their turn, and + is disabled at the cap', async t => {
  const { page, room, rooms, errors } = await fixture(t, { width: 1280, height: 720 }, true, { players: figmaPlayers(), round: 3, turn: 'other' });
  rooms.get('BBBBBB123456').turn = 'me';
  const chips = page.locator('.control-bar [data-switch-table]');
  await page.waitForFunction(() => document.querySelectorAll('.control-bar [data-switch-table]').length === 2);
  await page.locator('.control-bar [data-switch-table="BBBBBB123456"].your-turn').waitFor();
  assert.equal(await page.locator('.control-bar [data-switch-table="ABCDEF123456"]').getAttribute('aria-current'), 'page');
  assert.match(await page.locator('[data-table-ring="BBBBBB123456"]').innerText(), /^\d+s$/);
  assert.equal(await page.locator('.control-bar .add-table').isDisabled(), false);
  await page.locator('.control-bar [data-switch-table="BBBBBB123456"]').click();
  await page.locator('.control-bar [data-switch-table="BBBBBB123456"][aria-current="page"]').waitFor();
  await page.locator('.hand-scroll [data-card]').first().waitFor();
  assert.match(await page.locator('.hand-scroll').innerText(), /♠/);
  rooms.set('CCCCCC123456', { ...structuredClone(room), code: 'CCCCCC123456', messages: [] });
  await page.waitForFunction(() => document.querySelectorAll('.control-bar [data-switch-table]').length === 3);
  await page.waitForFunction(() => document.querySelector('.control-bar .add-table').disabled);
  assert.match(await page.locator('.control-bar .add-table').textContent(), /Add table \(3\/3\)/);
  assert.equal(await chips.count(), 3);
  assert.deepEqual(errors, []);
});

test('Settings holds invite, standings, how to play, learn rummy and leave during play', async t => {
  const { page, requests, errors } = await fixture(t, { width: 844, height: 390 });
  await page.locator('.side-button[data-panel="settings"]').click();
  for (const name of ['Invite friends', 'Standings', 'How to play', 'Learn rummy', 'Leave table', 'Info'])
    assert.equal(await page.locator('#game-dialog .settings-option', { hasText: name }).first().isVisible(), true, `${name} in Settings`);
  await page.locator('#game-dialog [data-action="invite"]').click();
  await page.locator('#invite-dialog[open]').waitFor();
  assert.equal(await page.locator('#game-dialog').evaluate(d => d.open), false);
  await page.keyboard.press('Escape');
  await openSettingsTool(page, 'Standings');
  assert.equal(await page.locator('#game-panel-title').innerText(), 'Table standings');
  await page.locator('#game-dialog .settings-back').click();
  assert.equal(await page.locator('#game-panel-title').innerText(), 'Your display settings');
  await close(page);
  await openSettingsTool(page, 'How to play'); await page.locator('#rules-dialog[open]').waitFor(); await page.keyboard.press('Escape');
  await openSettingsTool(page, 'Learn rummy'); await page.locator('#tutorial-dialog[open]').waitFor(); await page.keyboard.press('Escape');
  // Leaving asks first and says what it costs; nothing is sent yet.
  await openSettingsTool(page, 'Leave table');
  await page.locator('dialog[open]', { hasText: 'This round counts as a drop' }).waitFor(); await page.keyboard.press('Escape');
  // Closing Settings leaves no copy of its tools behind in the page.
  assert.equal(await page.locator('[data-action="leave"]').count(), 0);
  assert.equal(requests.length, 0); assert.deepEqual(errors, []);
});

for (const [width, height] of [[1280, 720], [390, 844]]) {
  test(`hand groups are tight fans with a clear gap between them at ${width}x${height}`, async t => {
    const { page, errors } = await fixture(t, { width, height });
    for (const ids of [[0, 1, 2], [3, 4, 5]]) {
      for (const i of ids) await page.locator(`[data-card="card-${i}"]`).click(cardTap);
      await page.locator('[data-action="group"]').click();
    }
    assert.equal(await page.locator('.hand-scroll .hand-group').count(), 3);
    const groups = await page.locator('.hand-scroll .hand-group').evaluateAll(els => els.map(g => [...g.querySelectorAll('[data-card]')].map(c => { const b = c.getBoundingClientRect(); return { left: b.left, right: b.right }; })));
    for (const cards of groups) for (let i = 1; i < cards.length; i++) assert.ok(cards[i].left < cards[i - 1].right - 4, 'cards in a group overlap like a fan');
    for (let i = 1; i < groups.length; i++) assert.ok(groups[i][0].left - groups[i - 1].at(-1).right >= 8, `a clear gap between groups ${i} and ${i + 1}`);
    // Sort still works and keeps every card.
    await page.locator('[data-action="sort"]').click();
    assert.equal(await page.locator('.hand-scroll [data-card]').count(), 13);
    if (process.env.UI_SCREENSHOT_DIR) await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `groups-${width}x${height}.png`) });
    assert.deepEqual(errors, []);
  });
}

for (const [width, height] of [[768, 1024], [820, 1180]]) {
  test(`upright tablets use the Figma board, not the old panels, at ${width}x${height}`, async t => {
    const { page, errors } = await fixture(t, { width, height }, false, { players: figmaPlayers(), round: 3 });
    assert.match(await page.locator('.felt-table').evaluate(el => getComputedStyle(el).backgroundImage), /linear-gradient\(rgb\(183, 122, 69\)/);
    assert.equal(await page.locator('[data-player-seat="other"] .seat-plate').evaluate(el => getComputedStyle(el).display), 'grid');
    for (const selector of ['.sidebar', '.hand-identity', '.turn-guide', '.room-heading', '.site-header'])
      assert.ok(await page.locator(selector).evaluate(el => { const b = el.getBoundingClientRect(); return b.width <= 1 || b.height <= 1; }), `${selector} is not shown`);
    for (const selector of ['.control-bar', '.table-header-info', '.show-zone', '.side-button[data-panel="settings"]', '.side-button[data-panel="chat"]', '[data-home]', '[data-action="refresh"]'])
      assert.equal(await page.locator(selector).isVisible(), true, `${selector} shown`);
    assert.equal(await page.locator('#app [data-panel="standings"], #app [data-action="tutorial"]').count(), 0);
    assert.deepEqual(errors, []);
  });
}

for (const [width, height] of [[320, 640], [390, 844], [844, 390], [768, 1024]]) {
  test(`the table never overflows at ${width}x${height}`, async t => {
    const { page, errors } = await fixture(t, { width, height }, true, { players: figmaPlayers(), round: 3 });
    await page.waitForFunction(() => document.querySelectorAll('.control-bar [data-switch-table]').length === 2);
    assert.deepEqual(await page.evaluate(() => ({ x: document.documentElement.scrollWidth <= innerWidth, y: document.documentElement.scrollHeight <= innerHeight })), { x: true, y: true });
    const off = await page.locator('.control-bar .button, .control-bar .table-tab, .control-bar .player-pill, .board-toolbar .button, .table-header-info, .deck-area, .show-zone, .seat-plate').evaluateAll(els => els
      .filter(el => el.getClientRects().length).map(el => [el.className, el.getBoundingClientRect()]).filter(([, b]) => b.left < -1 || b.right > innerWidth + 1 || b.top < -1 || b.bottom > innerHeight + 1).map(([name, b]) => `${name} ${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}`));
    assert.deepEqual(off, []);
    if (process.env.UI_SCREENSHOT_DIR) await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `table-fit-${width}x${height}.png`) });
    assert.deepEqual(errors, []);
  });
}

test('status bubbles let taps through to what lies beneath', async t => {
  const players = figmaPlayers();
  const { page, errors } = await fixture(t, { width: 844, height: 390 }, false, { players });
  const bubble = page.locator('.seat[data-player-seat="third"] .pill-bubble');
  const box = await bubble.boundingBox();
  assert.equal(await bubble.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
  const hit = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.pill-bubble'), [box.x + box.width / 2, box.y + box.height / 2]);
  assert.equal(hit, false, 'the bubble never takes the tap');
  assert.deepEqual(errors, []);
});

for (const [width, height] of [[1280, 720], [390, 844]]) {
  test(`unread chat is counted while the sidebar is hidden at ${width}x${height}`, async t => {
    const { page, room, errors } = await fixture(t, { width, height });
    room.messages.push({ id: 'peer-hidden', playerId: 'other', name: 'Friend', text: 'Your move!', time: Date.now() }); room.version++;
    await page.locator('#messages').getByText('Your move!', { exact: true }).waitFor({ state: 'attached' });
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#chat-unread-count').isVisible(), true);
    assert.equal(await page.locator('#chat-unread-count').textContent(), '1');
    assert.equal(await page.locator('#chat-unread-description').textContent(), '1 new messages at this table.');
    await page.locator('[data-panel="chat"]').click();
    await page.waitForFunction(() => document.querySelector('#chat-unread-count').hidden);
    assert.deepEqual(errors, []);
  });
}

test('dealing requests full screen and landscape lock', async t => {
  const { page, errors } = await fixture(t, phone, false, lobby(), { init: screenStub });
  await page.locator('[data-action="addBot"]').click();
  assert.deepEqual(await screenCalls(page), []);
  await page.locator('[data-action="start"]').click();
  await page.locator('.hand-panel').waitFor();
  await page.locator('[data-card="card-0"]').click(cardTap);
  assert.deepEqual(await screenCalls(page), requested);
  assert.deepEqual(errors, []);
});

for (const reject of ['fullscreen', 'lock']) {
  test(`rejected fullscreen still deals (${reject} refused)`, async t => {
    const { page, requests, errors } = await fixture(t, phone, false, lobby(), { init: screenStub, initArg: { reject } });
    await page.locator('[data-action="start"]').click();
    await page.locator('.hand-panel').waitFor();
    assert.equal(requests.filter(r => r.action === 'start').length, 1);
    assert.deepEqual(await screenCalls(page), reject === 'lock' ? requested : ['fullscreen']);
    assert.equal(await page.locator('#toast.error').count(), 0);
    assert.deepEqual(errors, []);
  });
}
