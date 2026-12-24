// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
// Run: npm install --no-save playwright && npx playwright install chromium
//      npm run test:ui
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cardTap, close, fixture, lobby, open, until, waitingPlayer, waitingScreenshot } from './helpers.mjs';

test('information facts refresh without losing close-button focus and Settings return navigation works', async t => {
  const f = await fixture(t); const { page, room } = f;
  await open(page, 'Settings'); await page.locator('[data-settings-panel="information"]').click();
  await page.getByRole('button', { name: 'Close table panel', exact: true }).focus();
  room.players.push(waitingPlayer('newcomer', 'New friend', { count: 13 })); room.round = 2; room.hasPassword = true; room.version++;
  await page.waitForFunction(() => [...document.querySelectorAll('.info-fact')].some(el => el.querySelector('dt').textContent === 'Players' && el.querySelector('dd').textContent === '3 / 6'));
  assert.match(await page.locator('.info-facts').innerText(), /Round 2/);
  assert.match(await page.locator('.info-facts').innerText(), /Password protected/);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Close table panel');
  await page.getByRole('button', { name: 'Back to settings', exact: true }).click();
  assert.equal(await page.locator('#game-dialog').getAttribute('data-panel'), 'settings');
  assert.equal(await page.getByLabel('Reduce motion', { exact: true }).isVisible(), true);
  await page.keyboard.press('Escape'); await open(page, 'Chat');
  assert.equal(await page.locator('#game-dialog').getAttribute('data-panel'), 'chat');
  assert.equal(await page.locator('.info-facts').count(), 0);
  assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
});

test('information follows the selected table and its waiting state', async t => {
  const f = await fixture(t, { width: 390, height: 844 }, true, { hasPassword: true }); const { page, rooms } = f;
  const second = rooms.get('BBBBBB123456'); second.hasPassword = false; second.status = 'lobby'; second.round = 0; second.hand = []; second.version++;
  await open(page, 'Table info');
  assert.match(await page.locator('.info-room-summary').innerText(), /ABCDEF123456/);
  assert.match(await page.locator('.info-facts').innerText(), /Password protected/);
  await page.keyboard.press('Escape');
  await page.locator('[data-switch-table="BBBBBB123456"]').click(); await page.locator('.waiting-page').waitFor();
  await open(page, 'Table info');
  assert.match(await page.locator('.info-room-summary').innerText(), /BBBBBB123456/);
  assert.equal(await page.locator('#info-status').innerText(), 'Waiting for players');
  assert.match(await page.locator('.info-facts').innerText(), /Not started/);
  assert.doesNotMatch(await page.locator('#game-panel-content').innerText(), /ABCDEF123456|Password protected/);
  assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
});

for (const [width, height] of [[390, 844], [768, 1024], [1024, 768], [1920, 1080]]) {
  test(`standings fit six seats at ${width}px with tied ranks and public totals only`, async t => {
    const players = [waitingPlayer('me', 'Me', { total: 20, count: 13 }),
      waitingPlayer('other', 'Alpha', { total: 0, count: 13 }),
      waitingPlayer('third', 'Beta', { total: 0, count: 13 }),
      waitingPlayer('fourth', 'VeryLongUnbrokenPlayerDisplayName', { total: 80, count: 13 }),
      waitingPlayer('fifth', 'Practice bot', { total: 40, bot: true, count: 13 }),
      waitingPlayer('sixth', '<script>Friend</script>', { total: 25, count: 13 })];
    const f = await fixture(t, { width, height }, false, { players }); const { page } = f;
    await open(page, 'Standings');
    await page.locator('#game-dialog img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    const places = await page.locator('[data-standing-player] .standing-place>span').allTextContents();
    assert.deepEqual(places, ['1', '1', '3', '4', '5', '6']);
    assert.equal(await page.locator('.standing-place small').count(), 2);
    assert.match(await page.locator('[data-standing-player="me"]').innerText(), /You/);
    assert.equal(await page.locator('#game-dialog .card, #game-dialog script').count(), 0);
    assert.equal(await page.locator('.standing-winner').count(), 0);
    assert.equal(await page.locator('.standing-rank-badge').count(), 6);
    assert.equal(await page.locator('.standings-table tr[aria-current="true"]').count(), 1);
    assert.equal(await page.locator('.standings-table .standing-top-1').count() >= 1, true);
    assert.equal(await page.locator('.standing-round [aria-label="Not settled"]').count(), 6);
    assert.match(await page.locator('[data-standing-player="sixth"]').innerText(), /<script>Friend<\/script>/);
    assert.equal(await page.locator('#game-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    assert.equal(await page.locator('.standings-table-wrap').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const icon = await page.getByRole('button',{name:'Close table panel',exact:true}).boundingBox();
    assert.equal(icon.width, 44); assert.equal(icon.height, 44);
    if (process.env.UI_SCREENSHOT_DIR) {
      await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `standings-${width}.png`), fullPage: true });
    }
    await page.locator('#standings-back').scrollIntoViewIfNeeded(); await page.locator('#standings-back').click();
    assert.equal(await page.locator('#game-dialog').evaluate(el => el.open), false);
    assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
  });
}

test('standings distinguish the round winner from cumulative rank and clear revealed cards on a new round', async t => {
  const hands = Array.from({ length: 2 }, (_, p) => Array.from({ length: 13 }, (_, i) => ({ id: `revealed-${p}-${i}`, suit: p ? 'S' : 'H', rank: i + 1 })));
  const result = { winner: 'other', winnerName: 'Friend', reason: 'last-player', groups: [], scores: [
    { id: 'me', name: 'Me', penalty: 20, total: 20, hand: hands[0] },
    { id: 'other', name: 'Friend', penalty: 0, total: 50, hand: hands[1] },
  ] };
  const players = [waitingPlayer('me', 'Me', { total: 20, count: 13 }), waitingPlayer('other', 'Friend', { total: 50, count: 13 })];
  const f = await fixture(t, { width: 1920, height: 1080 }, false, { players, status: 'finished', deadline: 0, result, hand: hands[0] }); const { page, room } = f;
  await open(page, 'Standings');
  assert.equal(await page.locator('[data-standing-player="me"] .standing-place>span').innerText(), '1');
  assert.equal(await page.locator('[data-standing-player="other"] .standing-place>span').innerText(), '2');
  assert.equal(await page.locator('[data-standing-player="other"] .standing-round').innerText(), '0');
  assert.equal(await page.locator('[data-standing-player="other"] .standing-winner').innerText(), 'Round winner');
  assert.equal(await page.locator('[data-standing-player="me"] .standing-winner').count(), 0);
  await page.locator('#standings-reveal-toggle').click();
  assert.equal(await page.locator('.standings-revealed .card').count(), 26);
  room.messages.push({ id: 'update', name: 'Me', text: 'Round reviewed', time: Date.now() }); room.version++;
  await page.waitForFunction(() => document.querySelector('#game-dialog .standings-revealed')?.open && document.querySelector('#messages')?.textContent.includes('Round reviewed'));
  assert.equal(await page.locator('.standings-revealed').evaluate(el => el.open), true);
  if (process.env.UI_SCREENSHOT_DIR) {
    await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, 'standings-revealed-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, 'standings-revealed-mobile.png'), fullPage: true });
  }
  room.status = 'playing'; room.result = null; room.round = 2; room.version++; room.deadline = Date.now() + 60000;
  await page.waitForFunction(() => !document.querySelector('#game-dialog .standings-revealed'));
  assert.equal(await page.locator('#game-dialog .card').count(), 0);
  assert.equal(await page.locator('.standing-winner').count(), 0);
  assert.match(await page.locator('.standings-footer').innerText(), /Round 2 in progress/);
  assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
});

test('live standings reorder without losing close focus and stay scoped when switching tables', async t => {
  const f = await fixture(t, { width: 390, height: 844 }, true); const { page, room, rooms } = f;
  await open(page, 'Standings'); await page.getByRole('button', { name: 'Close table panel', exact: true }).focus();
  room.players[0].total = 40; room.players[1].total = 10; room.version++;
  await page.waitForFunction(() => document.querySelector('[data-standing-player]')?.dataset.standingPlayer === 'other');
  assert.equal(await page.locator('[data-standing-player="me"] .standing-total').innerText(), '40');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Close table panel');
  await page.keyboard.press('Escape');
  const second = rooms.get('BBBBBB123456'); second.players[0].total = 5; second.players[1].total = 60; second.version++;
  await page.locator('[data-switch-table="BBBBBB123456"]').click(); await open(page, 'Standings');
  assert.match(await page.locator('.standings-summary').innerText(), /BBBBBB123456/);
  assert.equal(await page.locator('[data-standing-player="me"] .standing-total').innerText(), '5');
  assert.doesNotMatch(await page.locator('.standings-summary').innerText(), /ABCDEF123456/);
  await page.keyboard.press('Escape'); await open(page, 'Settings');
  assert.equal(await page.locator('#game-dialog').getAttribute('data-panel'), 'settings');
  assert.equal(await page.locator('.standings-table').count(), 0);
  assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
});

for (const [width, height] of [[320, 740], [390, 844], [768, 1024], [1920, 1080]]) {
  test(`private View Cards at ${width}px shows all 14 faces without overlap or horizontal scroll`, async t => {
    const hand = Array.from({ length: 14 }, (_, i) => ({ id: `inspect-${i}`, rank: i === 13 ? 0 : i + 1, suit: i === 13 ? 'J' : 'D' }));
    const f = await fixture(t, { width, height }, false, { hand, phase: 'discard' }); const { page } = f;
    await open(page, 'View cards');
    assert.equal(await page.locator('#game-dialog .card').count(), 14);
    assert.equal(await page.locator('#game-dialog button[data-card]').count(), 0);
    assert.equal(await page.locator('#game-dialog .joker').count(), 1);
    assert.equal(await page.locator('#game-dialog .wild-badge').count(), 1);
    assert.match(await page.locator('.hand-view-summary').innerText(), /14 cards/);
    assert.doesNotMatch(await page.locator('#game-panel-title').evaluate(el => getComputedStyle(el).fontFamily), /Georgia/);
    assert.match(await page.locator('#hand-view-note').innerText(), /timer keeps running/);
    assert.equal(await page.locator('#game-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const boxes = await page.locator('.hand-view-groups .card').evaluateAll(cards => cards.map(c => {
      const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    }));
    for (const [i, a] of boxes.entries()) {
      assert.equal(a.width, width <= 600 ? 57 : 72); assert.equal(a.height, width <= 600 ? 82 : 104);
      for (const b of boxes.slice(i + 1)) assert.ok(a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y);
    }
    if (process.env.UI_SCREENSHOT_DIR) {
      await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `view-cards-${width}.png`), fullPage: true });
    }
    await page.locator('#hand-view-back').scrollIntoViewIfNeeded();
    if (process.env.UI_SCREENSHOT_DIR && width <= 390) await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `view-cards-bottom-${width}.png`), fullPage: true });
    await page.locator('#hand-view-back').click();
    assert.equal(await page.locator('#game-dialog').evaluate(d => d.open), false);
    assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
  });
}

test('View Cards preserves real groups and selection while live snapshots remove stale cards', async t => {
  const f = await fixture(t); const { page, room } = f;
  for (const id of ['card-0', 'card-1', 'card-2']) await page.locator(`[data-card="${id}"]`).click(cardTap);
  await page.locator('[data-action="group"]').click();
  await page.locator('[data-card="card-3"]').click(cardTap);
  await open(page, 'View cards');
  assert.deepEqual(await page.locator('.hand-view-group-heading h3').allTextContents(), ['Your group', 'Ungrouped']);
  assert.deepEqual(await page.locator('.hand-view-group-heading>span').allTextContents(), ['3 cards', '10 cards']);
  await page.locator('#hand-view-back').focus();
  room.hand = room.hand.filter(c => c.id !== 'card-0'); room.version++;
  await page.waitForFunction(() => document.querySelectorAll('#game-dialog .card').length === 12);
  assert.deepEqual(await page.locator('.hand-view-group-heading>span').allTextContents(), ['2 cards', '10 cards']);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hand-view-back');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('[data-card="card-3"]').getAttribute('aria-pressed'), 'true');
  assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
});

test('View Cards follows empty hands, rematches and table privacy without carrying stale cards', async t => {
  const f = await fixture(t, { width: 390, height: 844 }, true); const { page, room } = f;
  await open(page, 'View cards');
  room.hand = []; room.version++;
  await page.locator('.hand-view-empty').waitFor();
  assert.equal(await page.locator('#game-dialog .card').count(), 0);
  assert.match(await page.locator('.hand-view-summary').innerText(), /0 cards/);
  room.round = 2; room.hand = [{ id: 'new-round-card', rank: 12, suit: 'C' }]; room.wildRank = 12; room.players[0].dropped = true; room.version++;
  await page.waitForFunction(() => document.querySelector('.hand-view-summary')?.textContent.includes('Round 2'));
  assert.equal(await page.locator('#game-dialog .card').count(), 1);
  assert.equal(await page.locator('#game-dialog .card').getAttribute('aria-label'), 'Q clubs');
  assert.match(await page.locator('.hand-view-summary').innerText(), /Dropped/);
  assert.equal(await page.locator('#game-dialog .wild-badge').count(), 1);
  await page.keyboard.press('Escape');
  await page.locator('[data-switch-table="BBBBBB123456"]').click(); await open(page, 'View cards');
  assert.match(await page.locator('.hand-view-summary').innerText(), /BBBBBB123456/);
  assert.equal(await page.locator('#game-dialog .card').count(), 13);
  assert.equal(await page.locator('#game-dialog .red').count(), 0);
  assert.doesNotMatch(await page.locator('#game-dialog').innerText(), /Dropped/);
  await page.keyboard.press('Escape'); await open(page, 'Settings');
  assert.equal(await page.locator('.hand-view-groups').count(), 0);
  assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
});

test('house rules and add-table dialogs expose clear headings and fit mobile', async t => {
  const { page, errors } = await fixture(t, { width: 390, height: 844 });
  await open(page, 'Learn rummy');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#rules-dialog').getAttribute('aria-labelledby'), 'rules-dialog-title');
  assert.match(await page.locator('.rules-lead').innerText(), /essentials/i);
  assert.equal(await page.locator('#rules-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  assert.match(await page.locator('.tables-dialog-hint').innerText(), /invite code/i);
  assert.equal(await page.locator('#tables-dialog').getAttribute('aria-labelledby'), 'tables-dialog-title');
  assert.deepEqual(errors, []);
});

test('confirmation, invitation and mobile guide dialogs have accessible headings and responsive content', async t => {
  const { page, errors } = await fixture(t, { width: 390, height: 844 });
  for (const [id, heading] of [['confirm-dialog', 'confirm-title'], ['invite-dialog', 'invite-dialog-title'], ['mobile-dialog', 'mobile-dialog-title']]) {
    assert.equal(await page.locator('#' + id).getAttribute('aria-labelledby'), heading);
  }
  assert.equal(await page.locator('#confirm-dialog').getAttribute('aria-describedby'), 'confirm-text');
  // Invite content is rendered from the live table when the dialog opens.
  await open(page, 'Invite friends');
  assert.equal(await page.locator('#invite-dialog .invite-steps > span').count(), 3);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#invite-dialog').evaluate(d => d.open), false);
  assert.equal(await page.locator('#mobile-dialog .mobile-guide-quick > span').count(), 2);
  for (const id of ['confirm-dialog', 'invite-dialog', 'mobile-dialog']) {
    const width = await page.locator('#' + id).evaluate(el => {
      const prior = el.style.display; el.style.display = 'block';
      const result = el.getBoundingClientRect().width; el.style.display = prior; return result;
    });
    assert.equal(width <= 390, true, id + ' overflows mobile viewport');
  }
  assert.deepEqual(errors, []);
});

test('profile, hand and last-deal screens expose accessible region names', async t => {
  const { page, errors } = await fixture(t, { width: 390, height: 844 });
  assert.equal(await page.locator('#profile-dialog').getAttribute('aria-label'), 'Your player profile');
  await open(page, 'View cards');
  assert.equal(await page.locator('.hand-view-groups').getAttribute('aria-label'), 'Your arranged hand');
  assert.equal(await page.locator('#game-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
});

test('account and table navigation expose accessible names on mobile', async t => {
  const { page, errors } = await fixture(t, { width: 390, height: 844 });
  assert.equal(await page.locator('.table-switcher').getAttribute('aria-label'), 'Joined tables');
  assert.equal(await page.locator('.table-switcher').getAttribute('tabindex'), '0');
  assert.equal(await page.locator('.table-switcher').evaluate(el => el.clientWidth <= 390), true);
  assert.deepEqual(errors, []);
});

test('home navigation preserves private card selection and local groups when rejoining', async t => {
  const { page, room, requests, errors } = await fixture(t, { width: 390, height: 844 }, true);
  await page.locator('[data-card="card-0"]').click(cardTap);
  await page.locator('[data-home]').click();
  await page.locator('.home-table').first().waitFor();
  assert.equal(await page.locator('[data-card]').count(), 0);
  assert.equal(await page.locator('.home-table').count(), 2);
  assert.equal(await page.locator('[data-home-tab="joined"]').getAttribute('aria-current'), 'page');
  await page.locator('[data-home-tab="points"]').click();
  await page.locator('.home-stats').waitFor();
  await waitingScreenshot(page, 'home-points-mobile');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator(`[data-switch-table="${room.code}"]`).click();
  await page.locator('[data-card="card-0"][aria-pressed="true"]').waitFor();
  assert.equal(requests.length, 0);
  assert.deepEqual(errors, []);
});

for (const viewport of [{ width: 360, height: 800 }, { width: 768, height: 1024 }, { width: 1920, height: 1080 }]) {
  test(`empty lobby supports tabs, locally bundled artwork and create/join at ${viewport.width}px`, async t => {
    const { page, rooms, errors } = await fixture(t, viewport, false, {}, { empty: true });
    await page.getByText('No joined tables', { exact: true }).waitFor();
    await waitingScreenshot(page, `home-points-empty-${viewport.width}`);
    await page.locator('[data-home-tab="joined"]').click();
    assert.equal(await page.locator('.home-table').count(), 0);
    await waitingScreenshot(page, `home-joined-empty-${viewport.width}`);
    assert.equal(await page.locator('[data-home-entry="join"]').isEnabled(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    for (const img of await page.locator('.home-tabs img').all()) {
      assert.equal(await img.evaluate(el => el.decode().then(() => el.naturalWidth > 0)), true);
    }
    await page.locator('[data-home-entry="join"]').click();
    await page.locator('#new-table-code').fill('DDDDDD123456');
    await page.locator('#new-table-password').fill('wrong');
    await page.locator('#table-entry-submit').click();
    await page.waitForFunction(() => document.querySelector('#table-entry-error').textContent.includes('Incorrect'));
    assert.equal(await page.locator('#new-table-code').inputValue(), 'DDDDDD123456');
    await page.locator('#new-table-password').fill('friends');
    await page.locator('#table-entry-submit').click();
    await page.waitForURL('**/?room=DDDDDD123456');
    assert.equal(rooms.size, 1);
    await page.locator('[data-home]').click();
    await page.locator('[data-home-entry="create"]').click();
    await page.locator('#table-entry-submit').click();
    await page.waitForURL('**/?room=CCCCCC123456');
    assert.equal(rooms.size, 2);
    assert.deepEqual(errors, []);
  });
}

for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }]) {
  test(`Figma home cards, bottom tabs and dock fit ${viewport.width}px with 44px targets`, async t => {
    const { page, room, rooms, errors } = await fixture(t, viewport, true);
    rooms.get('BBBBBB123456').turn = 'other';
    await page.locator('[data-home]').click();
    await page.waitForFunction(() => document.querySelectorAll('.home-table').length === 2);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // Cards: your-turn table first, seats filled out of six, Play for a round in progress.
    const first = page.locator('.home-table').first();
    assert.match(await first.getAttribute('class'), /home-table-urgent/);
    assert.equal(await first.locator('h3').innerText(), 'Table 1');
    assert.equal(await first.locator('.home-seats i').count(), 6);
    assert.equal(await first.locator('.home-seats i.occupied').count(), 2);
    assert.equal(await first.locator(`[data-switch-table="${room.code}"]`).innerText(), 'Play');
    await page.waitForFunction(code => /Your turn · \d+s/.test(document.querySelector(`[data-table-clock="${code}"]`)?.textContent), room.code);
    // The tab bar is pinned to the bottom edge, with Create/Join right above it.
    const tabs = await page.locator('.home-tabs').boundingBox(), actions = await page.locator('.home-actions').boundingBox();
    assert.ok(Math.abs(tabs.y + tabs.height - viewport.height) <= 1, `tab bar at the bottom: ${JSON.stringify(tabs)}`);
    assert.ok(actions.y + actions.height <= tabs.y + 1, 'actions sit above the tabs');
    for (const selector of ['[data-home-tab="points"]', '[data-home-tab="joined"]', '[data-home-entry="create"]', '[data-home-entry="join"]', '.home-balance', '.home-avatar', '[data-home-rules]', `[data-switch-table="${room.code}"]`, '[data-home-filter="all"]', '[data-home-filter="your-turn"]', '[data-attention-table]']) {
      const box = await page.locator(selector).first().boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44, `${selector} is at least 44px: ${JSON.stringify(box)}`);
    }
    // Scrolled to the end, the dock never covers the last card.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    const last = await page.locator('.home-table').last().boundingBox(), dock = await page.locator('.home-dock').boundingBox();
    assert.ok(last.y + last.height <= dock.y, `last card clear of the dock: ${JSON.stringify({ last, dock })}`);
    // Tabs switch in place.
    await page.locator('[data-home-tab="points"]').click();
    await page.locator('.home-stats').waitFor();
    assert.equal(await page.locator('[data-home-tab="points"]').getAttribute('aria-current'), 'page');
    assert.equal(await page.locator('[data-home-tab="joined"]').getAttribute('aria-current'), 'false');
    assert.equal(await page.locator('.home-filters').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator('[data-home-tab="joined"]').click();
    await page.locator('.home-filters').waitFor();
    assert.equal(await page.locator('[data-home-tab="joined"]').getAttribute('aria-current'), 'page');
    assert.equal(await page.locator('.home-stats').count(), 0);
    assert.doesNotMatch(await page.locator('.home-page').innerText(), /₹/);
    await waitingScreenshot(page, `home-figma-joined-${viewport.width}`);
    assert.deepEqual(errors, []);
  });
}

test('the empty joined tab shows the clock state and hides filters until a table exists', async t => {
  const { page, errors } = await fixture(t, { width: 390, height: 844 }, false, {}, { empty: true });
  await page.locator('[data-home-tab="joined"]').click();
  await page.locator('.home-empty-none svg').waitFor();
  assert.equal(await page.locator('.home-empty-none strong').innerText(), 'No joined tables');
  assert.equal(await page.locator('.home-filters').isVisible(), false);
  assert.equal(await page.locator('#home-turn-attention').isVisible(), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
});
