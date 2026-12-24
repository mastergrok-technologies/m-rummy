// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
// Run: npm install --no-save playwright && npx playwright install chromium
//      npm run test:ui
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cardTap, close, fixture, lobby, open, typeSidebarDraft, waitingPlayer, waitingScreenshot } from './helpers.mjs';

test('full waiting table keeps long names contained across viewports', async t => {
  const f = await fixture(t, { width: 1024, height: 768 }, false, { status: 'lobby', round: 0, hand: [], players: [waitingPlayer('me', 'Me'), ...Array.from({ length: 5 }, (_, i) => waitingPlayer(`friend-${i}`, 'AveryLongNameWithoutSpaces', { bot: i === 4 }))] });
  const { page } = f;
  assert.equal(await page.locator('.waiting-seat-open').count(), 0);
  assert.equal(await page.getByRole('progressbar', { name: 'Seats filled' }).getAttribute('aria-valuenow'), '6');
  assert.equal(await page.locator('[data-action="addBot"]').isDisabled(), true);
  assert.equal(await page.locator('[data-action="start"]').isEnabled(), true);
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1024, height: 768 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
    const overflow = await page.locator('.waiting-seat').evaluateAll(els => els.some(el => el.scrollWidth > el.clientWidth));
    assert.equal(overflow, false);
  }
  await waitingScreenshot(page, 'waiting-full-mobile');
  assert.deepEqual(f.errors, []);
});

for (const [width, height] of [[390, 844], [768, 1024], [1024, 768], [1920, 1080]]) {
  test(`source-styled active board fits six players at ${width}x${height}`, async t => {
    const players = [waitingPlayer('me', 'Me', { count: 13, total: 20 }),
      waitingPlayer('other', 'Friend', { count: 13, total: 40 }),
      waitingPlayer('third', 'LongPlayerNameWithNoSpaces', { count: 13 }),
      waitingPlayer('fourth', 'Away friend', { count: 13, presence: 'away' }),
      waitingPlayer('fifth', 'Dropped friend', { count: 0, dropped: true, total: 20 }),
      waitingPlayer('sixth', 'Practice bot', { count: 13, bot: true })];
    const { page, room, errors } = await fixture(t, { width, height }, false, { players, turn: 'other' });
    await page.locator('.gameplay-page img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    assert.equal(await page.locator('.seats .seat').count(), 5);
    assert.equal(await page.locator('.seat.active .seat-turn').innerText(), 'Playing now');
    assert.match(await page.locator('[data-player-seat="other"] .seat-score').innerText(), /40 Pts/);
    assert.match(await page.locator('.self-score').innerText(), /20 total penalty pts/);
    assert.equal(await page.locator('.hand-scroll [data-card]').count(), 13);
    assert.equal(await page.locator('.seats [data-card]').count(), 0);
    assert.equal(await page.locator('[data-draw="stock"]').isDisabled(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.locator('.seat, .control-bar .button').evaluateAll(els => els.every(el => {
      const b = el.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.width > 0 && b.height > 0;
    })), true);
    for (const action of ['discard', 'declare']) {
      const box = await page.locator(`[data-action="${action}"] img`).boundingBox();
      assert.ok(box.width >= 18 && box.width === box.height, `${action} icon is square and at least 18px: ${JSON.stringify(box)}`);
    }
    assert.match(await page.locator('.felt-table').evaluate(el => getComputedStyle(el).backgroundImage), /radial-gradient/);
    if (process.env.UI_SCREENSHOT_DIR) {
      await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `gameplay-${width}.png`), fullPage: true });
    }
    room.turn = 'me'; room.version++;
    await page.waitForFunction(() => !document.querySelector('[data-draw="stock"]').disabled);
    assert.equal(await page.locator('.seat.active').count(), 0);
    await page.locator('[data-draw="stock"]').click();
    await page.locator('[data-card="drawn"]').waitFor();
    await page.locator('[data-card="drawn"]').click(cardTap);
    assert.equal(await page.locator('[data-action="discard"]').isDisabled(), false);
    await page.locator('[data-action="discard"]').click();
    await page.waitForFunction(() => !!document.querySelector('[data-player-seat="other"].active'));
    assert.equal(await page.locator('.hand-scroll [data-card]').count(), 13);
    assert.deepEqual(errors, []);
  });
}

for (const [width, height] of [[390, 844], [1920, 1080]]) {
  test(`connection notice preserves the hand and retries one snapshot at ${width}px`, async t => {
    const f = await fixture(t, { width, height }); const { page, room } = f;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('[data-card="card-0"]').click(cardTap);
    await typeSidebarDraft(page, 'Unsent message');
    f.setOffline(true); await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.locator('#connection-banner').waitFor();
    await page.waitForFunction(() => !document.querySelector('#connection-retry').disabled);
    await page.locator('#connection-banner img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    assert.match(await page.locator('#connection-detail').innerText(), /Server timers keep running/);
    assert.equal(await page.locator('[data-draw="stock"]').isDisabled(), true);
    assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#chat-input').inputValue(), 'Unsent message');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    for (const [name, expectedSize] of [['connection-lost', 44], ['connection-loading', 28]]) {
      const dimensions = await page.locator(`#connection-banner img[src$="${name}.svg"]`).evaluate(el => ({ width: el.offsetWidth, height: el.offsetHeight }));
      // The notice is a compact banner at every width so it never pushes the hand out of view.
      assert.equal(dimensions.width, expectedSize); assert.equal(dimensions.height, expectedSize);
    }
    if (process.env.UI_SCREENSHOT_DIR) {
      await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `connection-lost-${width}.png`), fullPage: true });
    }
    assert.equal(await page.locator('.connection-progress img').evaluate(el => getComputedStyle(el).animationName), 'none');
    const started = f.holdNextPoll(); f.setOffline(false);
    await page.evaluate(() => { const retry = document.querySelector('#connection-retry'); retry.focus(); retry.click(); retry.click(); retry.click(); });
    await started;
    assert.equal(await page.locator('#connection-retry').isDisabled(), true);
    assert.match(await page.locator('#connection-title').innerText(), /Refreshing/);
    assert.equal(await page.locator('[data-draw="stock"]').isDisabled(), true);
    f.releasePoll();
    await page.waitForFunction(() => document.querySelector('#connection-banner').hidden);
    assert.equal(await page.locator('[data-draw="stock"]').isDisabled(), false);
    assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#chat-input').inputValue(), 'Unsent message');
    assert.equal(f.requests.length, 0);
    // Presence-only snapshots restyle the existing seat without replacing cards or chat input.
    const input = await page.locator('#chat-input').elementHandle();
    room.players[1].presence = 'away';
    await page.locator('[data-player-seat="other"][data-player-presence="away"]').waitFor();
    assert.equal(await input.evaluate(el => el === document.querySelector('#chat-input')), true);
    if (process.env.UI_SCREENSHOT_DIR) await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `player-away-${width}.png`), fullPage: true });
    room.players[1].presence = 'offline';
    await page.locator('[data-player-seat="other"][data-player-presence="offline"]').waitFor();
    assert.equal(await page.locator('[data-presence-player="other"]').innerText(), 'Not responding');
    assert.deepEqual(f.errors, []);
  });
}

test('declaration feedback uses source styling and settings remain independent', async t => {
  const { page, room, errors } = await fixture(t, { width: 390, height: 844 });
  await page.locator('[data-draw="stock"]').click();
  await page.locator('[data-card="drawn"]').click(cardTap);
  await page.locator('[data-action="declare"]').click();
  await page.locator('#confirm-yes').click();
  await page.locator('#game-dialog.declaration-notice').waitFor();
  assert.match(await page.locator('.declaration-feedback').innerText(), /pure sequence/);
  assert.equal(room.hand.length, 14);
  assert.equal(await page.locator('#game-dialog').evaluate(d => d.scrollWidth <= d.clientWidth), true);
  if (process.env.UI_SCREENSHOT_DIR) {
    await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, 'declaration-feedback-mobile.png'), fullPage: true });
  }
  await page.keyboard.press('Escape'); await open(page, 'Settings');
  assert.equal(await page.locator('#game-dialog').evaluate(d => d.classList.contains('declaration-notice')), false);
  await page.keyboard.press('Escape'); assert.deepEqual(errors, []);
});

for (const [width, height] of [[390, 844], [768, 1024], [1024, 768], [1920, 1080]]) {
  test(`chat drawer fits ${width}px and composes quick replies and emoji without sending`, async t => {
    const messages = [
      { id: 'hello', name: 'Friend', text: 'Good luck, everyone!', time: 1793901600000 },
      { id: 'long', name: 'FriendWithALongUnbrokenDisplayName', text: '<img src=x onerror=alert(1)> ' + 'LongMessage'.repeat(15), time: 1793901660000 },
    ];
    const f = await fixture(t, { width, height }, false, { messages }); const { page } = f;
    await page.locator('[data-card="card-0"]').click(cardTap);
    await open(page, 'Chat');
    await page.locator('#game-dialog img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    assert.equal(await page.locator('.chat-quick-replies button').count(), 6);
    assert.equal(await page.locator('#dialog-chat-send').isDisabled(), true);
    assert.equal(await page.locator('#game-dialog .message img').count(), 0);
    assert.match(await page.locator('#game-dialog .message').last().innerText(), /<img src=x/);
    assert.equal(await page.locator('#game-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const bounds = await page.locator('#game-dialog').boundingBox();
    assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= width + 1 && bounds.y + bounds.height <= height + 1);
    // Chat closes with the shared × control like every other table panel.
    const close = await page.getByRole('button', { name: 'Close table panel', exact: true }).boundingBox();
    assert.equal(close.width, 44); assert.equal(close.height, 44);
    for (const [asset, size] of [['chat-emoji', 40], ['chat-send', 40]]) {
      const box = await page.locator(`#game-dialog img[src$="${asset}.svg"]`).boundingBox();
      assert.equal(box.width, size); assert.equal(box.height, size);
    }
    if (process.env.UI_SCREENSHOT_DIR) {
      await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `chat-replies-${width}.png`), fullPage: true });
    }
    await page.getByRole('button', { name: 'Well played!', exact: true }).click();
    assert.equal(await page.locator('#dialog-chat-input').inputValue(), 'Well played!');
    assert.equal(f.requests.length, 0);
    await page.locator('#dialog-chat-input').fill('Hello ');
    await page.getByRole('button', { name: 'Choose emoji' }).click();
    assert.equal(await page.locator('.chat-emoji-grid button').count(), 8);
    await page.getByRole('button', { name: 'Insert thumbs up' }).click();
    assert.equal(await page.locator('#dialog-chat-input').inputValue(), 'Hello 👍');
    assert.equal(await page.locator('#dialog-chat-count').innerText(), '8/240');
    assert.equal(f.requests.length, 0);
    if (process.env.UI_SCREENSHOT_DIR) await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `chat-emoji-${width}.png`), fullPage: true });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#chat-input').inputValue(), 'Hello 👍');
    assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'), 'true');
    await open(page, 'Settings');
    assert.equal(await page.locator('#game-dialog').getAttribute('data-panel'), 'settings');
    await page.keyboard.press('Escape'); assert.deepEqual(f.errors, []);
  });
}

test('chat insertion respects cursor selection and length limit; incoming messages preserve draft and history position', async t => {
  const messages = Array.from({ length: 30 }, (_, i) => ({ id: `old-${i}`, name: 'Friend', text: `Earlier message ${i}`, time: 1793901600000 + i * 60000 }));
  const f = await fixture(t, { width: 390, height: 844 }, false, { messages }); const { page, room } = f;
  await open(page, 'Chat');
  assert.equal(await page.locator('#dialog-messages').evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop < 2), true);
  await page.locator('#dialog-chat-input').fill('Hello friend');
  await page.locator('#dialog-chat-input').evaluate(el => el.setSelectionRange(6, 12));
  await page.getByRole('button', { name: 'Choose emoji' }).click();
  await page.getByRole('button', { name: 'Insert thumbs up' }).click();
  assert.equal(await page.locator('#dialog-chat-input').inputValue(), 'Hello 👍');
  await page.locator('#dialog-chat-input').fill('x'.repeat(240));
  await page.getByRole('button', { name: 'Insert heart' }).click();
  assert.equal((await page.locator('#dialog-chat-input').inputValue()).length, 240);
  assert.match(await page.locator('#toast').innerText(), /240/);
  await page.locator('#dialog-chat-input').fill('A draft while reading');
  await page.locator('#dialog-chat-input').evaluate(el => el.setSelectionRange(2, 7));
  await page.locator('#dialog-messages').evaluate(el => { el.scrollTop = 0; });
  room.messages.push({ id: 'incoming', name: 'Friend', text: 'Incoming update', time: 1793903500000 }); room.version++;
  await page.locator('#dialog-messages').getByText('Incoming update', { exact: true }).waitFor({ state: 'attached' });
  assert.equal(await page.locator('#dialog-chat-input').inputValue(), 'A draft while reading');
  assert.deepEqual(await page.locator('#dialog-chat-input').evaluate(el => [el.selectionStart, el.selectionEnd]), [2, 7]);
  assert.equal(await page.locator('#dialog-messages').evaluate(el => el.scrollTop), 0);
  assert.equal(await page.locator('#chat-emoji-toggle').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'dialog-chat-input');
  assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
});

test('rejected and pending chat sends retain drafts and do not send twice', async t => {
  const f = await fixture(t); const { page, requests, room } = f;
  await open(page, 'Chat');
  await page.locator('#dialog-chat-input').fill('Retry this draft');
  f.rejectNextChat(); await page.locator('#dialog-chat-send').click();
  await page.locator('#toast.error').waitFor();
  await page.waitForFunction(() => document.querySelector('#dialog-chat-input').value === 'Retry this draft' && !document.querySelector('#dialog-chat-send').disabled);
  assert.equal(await page.locator('#dialog-chat-count').innerText(), '16/240');
  assert.equal(requests.length, 1); assert.equal(room.messages.length, 0);
  f.hold(); await page.locator('#dialog-chat-send').click();
  await page.waitForFunction(() => document.querySelector('#dialog-chat-send').disabled);
  await page.locator('#dialog-chat-send').evaluate(el => { el.click(); el.click(); });
  assert.equal(requests.length, 2);
  await page.locator('#dialog-chat-input').fill('Newer draft');
  f.release(); await page.waitForFunction(() => !document.querySelector('#dialog-chat-send').disabled);
  assert.equal(await page.locator('#dialog-chat-input').inputValue(), 'Newer draft');
  assert.equal(room.messages.length, 1); assert.equal(room.messages[0].text, 'Retry this draft');
  assert.equal(requests.length, 2); assert.deepEqual(f.errors, []);
});

for (const [width, height] of [[390, 844], [768, 1024], [1024, 768], [1920, 1080]]) {
  test(`source settings fit ${width}px and display preferences persist after reload`, async t => {
    const f = await fixture(t, { width, height }); const { page } = f;
    await open(page, 'Settings');
    await page.locator('#game-dialog img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    assert.equal(await page.locator('[data-settings-panel="lastDeal"]').isDisabled(), true);
    // Sound and Vibration, then the three display preferences.
    assert.equal(await page.getByRole('checkbox').count(), 5);
    assert.match(await page.locator('.settings-option-unavailable').innerText(), /Game Music.*not available/s);
    for (const asset of ['settings-info', 'settings-music', 'settings-cards']) {
      const box = await page.locator(`#game-dialog img[src$="${asset}.svg"]`).boundingBox();
      assert.equal(box.width, 40); assert.equal(box.height, 40);
    }
    const back = await page.getByRole('button',{name:'Close table panel',exact:true}).boundingBox();
    assert.equal(back.width, 44); assert.equal(back.height, 44);
    assert.equal(await page.locator('#game-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (process.env.UI_SCREENSHOT_DIR) {
      await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `settings-${width}.png`), fullPage: true });
    }
    await page.getByLabel('Spread out hand cards', { exact: true }).check();
    await page.getByLabel('Reduce motion', { exact: true }).check();
    assert.match(await page.locator('#settings-save-status').innerText(), /Saved on this browser/);
    assert.equal(await page.locator('html').evaluate(el => el.classList.contains('roomy-cards') && el.classList.contains('quiet-motion')), true);
    await page.keyboard.press('Escape'); await page.reload(); await page.locator('#connection').waitFor();
    await open(page, 'Settings');
    assert.equal(await page.getByLabel('Spread out hand cards', { exact: true }).isChecked(), true);
    assert.equal(await page.getByLabel('Reduce motion', { exact: true }).isChecked(), true);
    assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
  });
}

test('settings remain usable offline and a completed round unlocks last deal without replacing focused preferences', async t => {
  const f = await fixture(t); const { page, room } = f;
  await open(page, 'Settings');
  const preference = page.getByLabel('Reduce motion', { exact: true }); await preference.focus();
  const element = await preference.elementHandle();
  room.history = [{ round: 1, winner: '<img src=x onerror=alert(1)>', scores: [{ name: '<script>Friend</script>', penalty: 0, total: 20 }, { name: 'Me', penalty: 40, total: 60 }] }]; room.version++;
  await page.waitForFunction(() => !document.querySelector('[data-settings-panel="lastDeal"]').disabled);
  assert.equal(await element.evaluate(el => el === document.activeElement), true);
  await page.locator('[data-settings-panel="lastDeal"]').click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'game-panel-title');
  assert.match(await page.locator('.last-deal-summary').innerText(), /<img src=x/);
  assert.equal(await page.locator('#game-dialog .card, #game-dialog script').count(), 0);
  assert.equal(await page.locator('#game-dialog img').count(), 0);
  assert.equal(await page.locator('#game-dialog tbody tr').count(), 2);
  if (process.env.UI_SCREENSHOT_DIR) {
    await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, 'settings-last-deal-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, 'settings-last-deal-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1920, height: 1080 });
  }
  await page.getByRole('button', { name: 'Back to settings', exact: true }).click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'game-panel-title');
  await page.locator('[data-settings-panel="information"]').click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'game-panel-title');
  assert.match(await page.locator('#game-dialog').innerText(), /60 seconds/);
  await page.getByRole('button', { name: 'Back to settings', exact: true }).click();
  f.setOffline(true); await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.getByLabel('Reduce motion', { exact: true }).check();
  assert.equal(await page.getByLabel('Reduce motion', { exact: true }).isChecked(), true);
  assert.equal(f.requests.length, 0);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.connection-progress img').evaluate(el => getComputedStyle(el).animationName), 'none');
  f.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForFunction(() => document.querySelector('#connection-banner').hidden);
  assert.deepEqual(f.errors, []);
});

test('settings explain unavailable browser storage and isolate styling from other panels', async t => {
  const f = await fixture(t, { width: 390, height: 844 }); const { page } = f;
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) { if (key === 'mr-preferences') throw new DOMException('Blocked', 'QuotaExceededError'); return original.call(this, key, value); };
  });
  await open(page, 'Settings');
  await page.getByLabel('Spread out hand cards', { exact: true }).check();
  assert.match(await page.locator('#settings-save-status').innerText(), /Applied for this visit.*unavailable/);
  await page.keyboard.press('Escape'); await open(page, 'Settings');
  assert.equal(await page.getByLabel('Spread out hand cards', { exact: true }).isChecked(), true);
  assert.match(await page.locator('#settings-save-status').innerText(), /Applied for this visit/);
  await page.keyboard.press('Escape'); await open(page, 'Chat');
  assert.equal(await page.locator('#game-dialog').getAttribute('data-panel'), 'chat');
  assert.equal(await page.locator('.settings-options').count(), 0);
  await page.keyboard.press('Escape');
  assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
});

for (const [width, height] of [[390, 844], [768, 1024], [1024, 768], [1920, 1080]]) {
  test(`game information fits ${width}px and describes supported rules without exposing cards`, async t => {
    const f = await fixture(t, { width, height }, false, { hasPassword: true }); const { page } = f;
    await open(page, 'Table info');
    await page.locator('#game-dialog img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    await page.evaluate(async () => { const img = new Image(); img.src = '/assets/figma/info-title.svg'; await img.decode(); if (!img.naturalWidth || !img.naturalHeight) throw Error('Missing information title artwork'); });
    assert.equal(await page.locator('#game-dialog .card, #game-dialog [data-draw]').count(), 0);
    const facts = await page.locator('.info-fact').evaluateAll(els => Object.fromEntries(els.map(el => [el.querySelector('dt').textContent, el.querySelector('dd').textContent])));
    assert.equal(await page.locator('.info-overview > span').count(), 3);
    assert.match(await page.locator('.info-overview').innerText(), /60 seconds/);
    assert.equal(await page.locator('.info-facts').getAttribute('aria-labelledby'), 'info-facts-heading');
    assert.equal(facts['No. of decks'], '2 packs');
    assert.equal(facts['Printed jokers'], '1 per deck · 2 total');
    assert.equal(facts['Human turns'], '60 seconds · Server timed');
    assert.equal(facts['First drop'], '20 penalty points');
    assert.equal(facts['Middle drop'], '40 penalty points');
    assert.equal(facts['Maximum round penalty'], '80 points');
    assert.equal(facts['Stakes'], 'Free play · No money involved');
    assert.match(facts.Privacy, /Password protected/);
    assert.equal(await page.locator('#game-panel-title').evaluate(el => getComputedStyle(el).backgroundImage), 'none');
    const icon = await page.getByRole('button',{name:'Close table panel',exact:true}).boundingBox();
    assert.equal(icon.width, 44); assert.equal(icon.height, 44);
    assert.equal(await page.locator('#game-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (process.env.UI_SCREENSHOT_DIR) {
      await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `game-information-${width}.png`), fullPage: true });
    }
    for (let i = 0; i < 5; i++) { await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => !!document.activeElement.closest('#game-dialog')), true); }
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#game-dialog').evaluate(el => el.open), false);
    assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
  });
}
