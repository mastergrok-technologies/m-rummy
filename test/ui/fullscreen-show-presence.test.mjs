// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
// Run: npm install --no-save playwright && npx playwright install chromium
//      npm run test:ui
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browser, cardTap, dragTo, figmaPlayers, fixture, groupIds, hitMisses, joinVoice, lobby, makeGroup, open, overlaps, page, path, phone, pressCard, release, requested, screenCalls, screenStub, voiceFit, voiceShot, voiceTable } from './helpers.mjs';

test('the toggle off skips full screen', async t => {
  const { page, errors } = await fixture(t, phone, false, {}, { init: screenStub });
  await open(page, 'Settings');
  assert.equal(await page.getByLabel('Full screen during play').isChecked(), true);
  await page.locator('#fullscreen-setting').uncheck();
  assert.equal(await page.evaluate(() => localStorage.getItem('mr-fullscreen')), 'off');
  assert.match(await page.locator('#settings-save-status').innerText(), /Saved on this browser/);
  await page.keyboard.press('Escape'); await page.reload(); await page.locator('#connection').waitFor();
  await page.locator('[data-card="card-0"]').click(cardTap);
  assert.deepEqual(await screenCalls(page), []);
  await open(page, 'Settings');
  assert.equal(await page.locator('#fullscreen-setting').isChecked(), false);
  await page.locator('#fullscreen-setting').check();
  assert.notEqual(await page.evaluate(() => localStorage.getItem('mr-fullscreen')), 'off');
  assert.deepEqual(errors, []);
});

test('a stored full-screen opt-out also covers dealing', async t => {
  const { page, errors } = await fixture(t, phone, false, lobby(), { init: screenStub, initArg: { stored: 'off' } });
  await page.locator('[data-action="start"]').click();
  await page.locator('.hand-panel').waitFor();
  assert.deepEqual(await screenCalls(page), []);
  assert.deepEqual(errors, []);
});

test('the first table tap asks for full screen once per entry and going home ends it', async t => {
  const { page, room, errors } = await fixture(t, phone, true, {}, { init: screenStub });
  assert.deepEqual(await screenCalls(page), []);
  await page.locator('[data-card="card-0"]').click(cardTap);
  assert.deepEqual(await screenCalls(page), requested);
  await page.evaluate(() => window.leaveFullscreen());
  await page.locator('[data-card="card-1"]').click(cardTap);
  assert.deepEqual(await screenCalls(page), requested);
  await page.locator('[data-home]').click();
  await page.locator('.home-page').waitFor();
  await page.evaluate(() => { window.screenCalls.length = 0; });
  // Opening a playing table is a new entry, and Home then leaves full screen.
  await page.locator(`[data-switch-table="${room.code}"]`).click();
  await page.locator('.hand-panel').waitFor();
  assert.deepEqual(await screenCalls(page), requested);
  await page.locator('[data-home]').click();
  await page.locator('.home-page').waitFor();
  assert.deepEqual(await screenCalls(page), [...requested, 'unlock', 'exit']);
  assert.deepEqual(errors, []);
});

test('tapping Home first does not ask for full screen', async t => {
  const { page, errors } = await fixture(t, phone, false, {}, { init: screenStub });
  await page.locator('[data-home]').click();
  await page.locator('.home-page').waitFor();
  assert.equal((await screenCalls(page)).includes('fullscreen'), false);
  assert.deepEqual(errors, []);
});

test('joining asks for full screen and a refused join or leaving ends it', async t => {
  const { page, errors } = await fixture(t, phone, false, {}, { empty: true, init: screenStub });
  await page.locator('[data-home-tab="joined"]').click();
  await page.locator('[data-home-entry="join"]').click();
  await page.locator('#new-table-code').fill('DDDDDD123456');
  await page.locator('#new-table-password').fill('wrong');
  await page.evaluate(() => { window.screenCalls.length = 0; });
  await page.locator('#table-entry-submit').click();
  await page.waitForFunction(() => window.screenCalls.includes('exit'));
  assert.deepEqual(await screenCalls(page), [...requested, 'unlock', 'exit']);
  await page.locator('#new-table-password').fill('friends');
  await page.evaluate(() => { window.screenCalls.length = 0; });
  await page.locator('#table-entry-submit').click();
  await page.waitForURL('**/?room=DDDDDD123456');
  assert.deepEqual(await screenCalls(page), requested);
  await page.locator('[data-action="leave"]').click(); await page.locator('#confirm-yes').click();
  await page.locator('.home-page').waitFor();
  assert.deepEqual(await screenCalls(page), [...requested, 'unlock', 'exit']);
  assert.deepEqual(errors, []);
});

for (const [width, height] of [[844, 390], [667, 375]]) {
  test(`sideways phones keep joined-table tabs with a your-turn cue at ${width}x${height}`, async t => {
    const { page, rooms, errors } = await fixture(t, { width, height }, true, { players: figmaPlayers(), round: 3, turn: 'other' });
    rooms.get('BBBBBB123456').turn = 'me';
    await page.waitForFunction(() => document.querySelectorAll('.table-switcher .table-tab').length === 2);
    const other = page.locator('[data-switch-table="BBBBBB123456"]');
    await page.locator('[data-switch-table="BBBBBB123456"].your-turn').waitFor();
    // Both tabs and + are on screen and take taps across 44px.
    for (const selector of ['[data-switch-table="ABCDEF123456"]', '[data-switch-table="BBBBBB123456"]', '.table-switcher .add-table']) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box && box.width > 0 && box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `${selector} in view: ${JSON.stringify(box)}`);
      assert.deepEqual(await hitMisses(page.locator(selector)), [], `${selector} takes taps 21px from its centre`);
    }
    // The other table shows its "your turn" cue.
    const alert = await other.locator('.table-tab-alert').boundingBox();
    assert.ok(alert && alert.width >= 6 && alert.height >= 6, `your-turn cue visible: ${JSON.stringify(alert)}`);
    assert.match(await other.getAttribute('aria-label'), /your turn/);
    // The chips sit in your control bar and never cover the felt, your pill, the play buttons or the top bar.
    const strip = await page.locator('.table-switcher').boundingBox(), bar = await page.locator('.control-bar').boundingBox();
    assert.ok(strip.y >= bar.y && strip.y + strip.height <= bar.y + bar.height + 1, 'chips inside the control bar');
    for (const selector of ['.deck-area [data-draw="stock"]', '[data-draw="discard"]', '.show-zone', '.hand-scroll', '[data-action="discard"]', '[data-action="declare"]', '[data-action="drop"]', '[data-action="sort"]', '.control-bar .player-pill', '.table-header-info', '[data-home]', '[data-action="refresh"]', '.side-button[data-panel="settings"]', '.side-button[data-panel="chat"]'])
      assert.equal(overlaps(strip, await page.locator(selector).boundingBox()), false, `tabs clear of ${selector}`);
    for (const seat of await page.locator('.seats [data-player-seat]').all()) assert.equal(overlaps(strip, await seat.boundingBox()), false, 'tabs clear of the seats');
    if (process.env.UI_SCREENSHOT_DIR) { await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true }); await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `figma-${width}x${height}-2tables.png`) }); }
    await other.click();
    await page.locator('[data-switch-table="BBBBBB123456"][aria-current="page"]').waitFor();
    assert.deepEqual(errors, []);
  });
}

test('dropping a card on SHOW HERE opens the declare confirm', async t => {
  const { page, requests, errors } = await fixture(t, { width: 844, height: 390 });
  await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
  await dragTo(page, 'drawn', page.locator('.show-zone'));
  assert.equal(await page.locator('.show-zone.drop-target').count(), 1);
  await page.mouse.up();
  await page.locator('#confirm-dialog[open]').waitFor();
  assert.equal(await page.locator('[data-card="drawn"]').getAttribute('aria-pressed'), 'true');
  assert.equal(requests.some(r => r.action === 'declare'), false, 'the confirm is never skipped');
  await page.locator('#confirm-yes').click();
  await page.waitForFunction(() => document.querySelector('#game-dialog[open]'));
  const declares = requests.filter(r => r.action === 'declare');
  assert.equal(declares.length, 1); assert.equal(declares[0].cardId, 'drawn');
  assert.deepEqual(errors, []);
});

test('dropping a card on SHOW HERE before drawing sends nothing and says why', async t => {
  const { page, requests, errors } = await fixture(t, { width: 844, height: 390 });
  await dragTo(page, 'card-3', page.locator('.show-zone'));
  await page.mouse.up();
  await page.waitForTimeout(200);
  assert.equal(await page.locator('#confirm-dialog').evaluate(d => d.open), false);
  assert.match(await page.locator('#toast').innerText(), /Draw a card before you show/);
  assert.equal(await page.locator('[data-card="card-3"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.drag-ghost').count(), 0);
  assert.deepEqual(requests, []); assert.deepEqual(errors, []);
});

for (const [width, height] of [[390, 844], [844, 390], [667, 375]]) {
  test(`hand tools and play buttons take 44px taps at ${width}x${height}`, async t => {
    const { page, errors } = await fixture(t, { width, height }, false, { players: figmaPlayers(), round: 3 });
    await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
    await page.locator('[data-card="drawn"]').click(cardTap); await page.locator('[data-card="card-12"]').click(cardTap);
    await page.locator('[data-action="group"]').waitFor();
    for (const selector of ['[data-action="sort"]', '[data-action="group"]', '[data-action="drop"]', '[data-action="discard"]', '[data-action="declare"]'])
      assert.deepEqual(await hitMisses(page.locator(selector)), [], `${selector} takes taps 21px from its centre`);
    // The hit areas never take taps meant for a hand card.
    const stolen = await page.locator('.hand-scroll [data-card]').evaluateAll(cards => cards.filter(c => { const b = c.getBoundingClientRect(); return !c.contains(document.elementFromPoint(b.left + 8, b.top + 24)); }).map(c => c.dataset.card));
    assert.deepEqual(stolen, []);
    assert.deepEqual(errors, []);
  });
}

test('presence-only snapshots add and clear the Player away bubble', async t => {
  const { page, room, errors } = await fixture(t, { width: 844, height: 390 }, false, { players: figmaPlayers() });
  const bubble = page.locator('.seat[data-player-seat="other"] .pill-bubble');
  assert.equal(await bubble.count(), 0);
  const version = room.version;
  room.players[1].presence = 'away';
  await bubble.waitFor({ state: 'attached' });
  assert.match(await bubble.textContent(), /Player away/);
  room.players[1].presence = 'online';
  await bubble.waitFor({ state: 'detached' });
  assert.equal(room.version, version);
  assert.deepEqual(errors, []);
});

test('a slow tap with no movement still selects the card', async t => {
  const { page, requests, errors } = await fixture(t, { width: 390, height: 844 });
  await pressCard(page, 'card-4'); await page.waitForTimeout(300);
  await page.mouse.up();
  await page.locator('[data-card="card-4"][aria-pressed="true"]').waitFor();
  assert.equal(await page.locator('.drag-ghost').count(), 0);
  assert.deepEqual(requests, []); assert.deepEqual(errors, []);
});

test('rotating the phone mid-drag ends the drag without dropping', async t => {
  const { page, errors } = await fixture(t, { width: 390, height: 844 });
  await makeGroup(page, ['card-0', 'card-1']);
  await dragTo(page, 'card-0', page.locator('.new-group-zone'));
  assert.equal(await page.locator('body > .drag-ghost').count(), 1);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => !document.querySelector('.drag-ghost'));
  assert.equal(await page.locator('#player-hand-panel.dragging').count(), 0);
  await page.mouse.up();
  assert.deepEqual(await groupIds(page, '0'), ['card-0', 'card-1']);
  assert.deepEqual(errors, []);
});

test('SHOW HERE waits while an action is pending', async t => {
  const { page, release, hold, errors } = await fixture(t, { width: 844, height: 390 });
  await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
  await page.locator('[data-card="drawn"]').click(cardTap);
  hold(); await page.locator('[data-action="discard"]').click();
  await page.waitForFunction(() => document.querySelector('.show-zone')?.disabled);
  release(); await page.waitForFunction(() => !document.querySelector('.show-zone')?.disabled);
  assert.deepEqual(errors, []);
});

test('leaving before full screen settles never locks the screen', async t => {
  const slow = () => {
    window.screenCalls = []; let element = null, settle;
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => element });
    Element.prototype.requestFullscreen = function () { window.screenCalls.push('fullscreen'); return new Promise(r => { settle = () => { element = this; r(); }; }); };
    window.settleFullscreen = () => settle?.();
    Document.prototype.exitFullscreen = () => { window.screenCalls.push('exit'); element = null; return Promise.resolve(); };
    screen.orientation.lock = orientation => { window.screenCalls.push(`lock:${orientation}`); return Promise.resolve(); };
    screen.orientation.unlock = () => { window.screenCalls.push('unlock'); };
  };
  const { page, errors } = await fixture(t, phone, false, {}, { init: slow });
  await page.locator('[data-card="card-0"]').click(cardTap);
  assert.deepEqual(await screenCalls(page), ['fullscreen']);
  await page.locator('[data-home]').click(); await page.locator('.home-page').waitFor();
  await page.evaluate(() => window.settleFullscreen());
  await page.waitForFunction(() => window.screenCalls.includes('exit'));
  assert.equal((await screenCalls(page)).includes('lock:landscape'), false);
  assert.deepEqual(errors, []);
});

test('unchecking Full screen during play leaves full screen', async t => {
  const { page, errors } = await fixture(t, phone, false, {}, { init: screenStub });
  await page.locator('[data-card="card-0"]').click(cardTap);
  assert.deepEqual(await screenCalls(page), requested);
  await open(page, 'Settings'); await page.locator('#fullscreen-setting').uncheck();
  assert.deepEqual(await screenCalls(page), [...requested, 'unlock', 'exit']);
  assert.deepEqual(errors, []);
});

test('two players join voice, connect and see each other\'s mute state', async t => {
  const table = await voiceTable(t);
  const a = await table.seat('alice'), b = await table.seat('bob');
  await a.page.getByRole('button', { name: /Join voice/ }).click();
  await b.page.getByRole('button', { name: /Join voice/ }).click();
  await a.page.waitForFunction(() => window.__voicePeers?.().bob === 'connected', null, { timeout: 30000 });
  await b.page.waitForFunction(() => window.__voicePeers?.().alice === 'connected', null, { timeout: 30000 });
  await b.page.locator('.voice-count', { hasText: '2 in call' }).waitFor();
  await b.page.locator('[data-player-seat="alice"][data-voice]').waitFor();
  assert.equal(table.requests.filter(r => r.op === 'ice').length, 0, 'static relay settings are never refreshed');
  // The bar's buttons survive talking-count updates (fake audio beeps) and mute toggles.
  const muteButton = await a.page.evaluateHandle(() => document.querySelector('[data-voice="mute"]'));
  const leaveButton = await b.page.evaluateHandle(() => document.querySelector('[data-voice="leave"]'));
  const counts = await b.page.evaluate(() => new Promise(done => {
    const seen = new Set(), count = document.querySelector('.voice-count');
    const watch = new MutationObserver(() => seen.add(count.textContent)); watch.observe(count, { childList: true, characterData: true, subtree: true });
    setTimeout(() => { watch.disconnect(); done([...seen]); }, 1500);
  }));
  await a.page.locator('[data-voice="mute"]').click();
  assert.equal(await a.page.locator('[data-voice="mute"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await a.page.locator('[data-voice="mute"]').textContent(), 'Unmute');
  await b.page.locator('[data-player-seat="alice"][data-voice="muted"]').waitFor();
  await a.page.locator('[data-voice="mute"]').click();
  await b.page.waitForFunction(() => document.querySelector('[data-player-seat="alice"]').dataset.voice !== 'muted');
  assert.equal(await muteButton.evaluate(el => el.isConnected), true);
  assert.equal(await leaveButton.evaluate(el => el.isConnected), true, `bar rebuilt while counts went ${JSON.stringify(counts)}`);
  await a.page.locator('[data-voice="mute"]').click();
  await b.page.locator('[data-player-seat="alice"][data-voice="muted"]').waitFor();
  await a.page.locator('[data-voice="leave"]').click();
  await a.page.getByRole('button', { name: /Join voice/ }).waitFor();
  await b.page.locator('.voice-count', { hasText: '1 in call' }).waitFor();
  await b.page.waitForFunction(() => !document.querySelector('[data-player-seat="alice"]').hasAttribute('data-voice'));
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
});

test('denied microphone shows a toast and sends no voice join', async t => {
  const table = await voiceTable(t);
  const a = await table.seat('alice', () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')) } });
  });
  await a.page.getByRole('button', { name: /Join voice/ }).click();
  await a.page.locator('#toast.error', { hasText: 'Microphone access is off' }).waitFor();
  await a.page.getByRole('button', { name: /Join voice/ }).waitFor();
  assert.equal(table.requests.filter(r => r.action === 'voice' && r.op === 'join').length, 0);
  assert.deepEqual(a.errors, []);
});

test('voice buttons keep 44px touch targets on upright tablets', async t => {
  const viewport = { width: 820, height: 1180 };
  const table = await voiceTable(t, { ids: ['alice', 'bob'], viewport, roster: [] });
  const { page, errors } = await table.seat('alice');
  const join = page.getByRole('button', { name: 'Join voice' });
  await join.waitFor();
  assert.ok((await join.boundingBox()).height >= 44, 'Join voice is under 44px');
  await join.click();
  await page.getByRole('button', { name: 'Mute', exact: true }).waitFor();
  for (const name of ['Mute', 'Leave voice']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    assert.ok(box.height >= 44, `${name} is ${box.height}px high`);
  }
  assert.deepEqual(errors, []);
});

for (const viewport of [{ width: 360, height: 740 }, { width: 390, height: 844 }, { width: 667, height: 375 }, { width: 844, height: 390 }, { width: 1280, height: 720 }]) {
  test(`voice bar fits phones at ${viewport.width}x${viewport.height}`, async t => {
    const table = await voiceTable(t, { ids: ['alice', 'bob', 'carol'], viewport, roster: [{ id: 'bob', muted: true }, { id: 'carol' }] });
    const a = await table.seat('alice'), { page } = a;
    // Others' call state shows from the room roster before you join.
    await page.locator('[data-player-seat="bob"][data-voice="muted"]').waitFor();
    await page.locator('[data-player-seat="carol"][data-voice="in"]').waitFor();
    const join = page.getByRole('button', { name: 'Join voice' });
    await join.waitFor();
    assert.deepEqual(await voiceFit(page), [], 'Join voice');
    await voiceShot(page, `voice-join-${viewport.width}x${viewport.height}`);
    await join.click();
    await page.locator('.voice-bar').waitFor();
    // The call's state stays available: visible text or a badge plus the same text for assistive tech.
    await page.locator('.voice-count', { hasText: '3 in call' }).waitFor({ state: 'attached' });
    await page.getByRole('button', { name: 'Mute', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Leave voice' }).waitFor();
    assert.deepEqual(await voiceFit(page), [], 'in a call');
    await page.getByRole('button', { name: 'Mute', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Unmute' }).getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await voiceFit(page), [], 'muted');
    // Muted reads at a glance: the pressed Mute is filled with the accent colour, even under the pointer.
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-voice="mute"]')).backgroundColor === 'rgb(242, 163, 27)', null, { timeout: 2000 });
    await voiceShot(page, `voice-${viewport.width}x${viewport.height}`);
    assert.deepEqual(a.errors, []);
  });
}

test('Join voice is not the tap that takes the table full screen', async t => {
  const table = await voiceTable(t, { viewport: { width: 390, height: 844 } });
  const a = await table.seat('alice', screenStub), { page } = a;
  await joinVoice(page);
  assert.deepEqual(await screenCalls(page), [], 'the microphone prompt is not raced by full screen');
  await page.locator('[data-action="sort"]').click();
  await page.waitForFunction(() => window.screenCalls.includes('fullscreen'));
  assert.deepEqual(a.errors, []);
});

for (const viewport of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
  test(`a talking seat shows its ring on the Figma table at ${viewport.width}x${viewport.height}`, async t => {
    const table = await voiceTable(t, { ids: ['alice', 'bob', 'carol'], viewport, roster: [{ id: 'bob' }, { id: 'carol' }] });
    const a = await table.seat('alice'), { page } = a;
    await page.locator('[data-player-seat="carol"].seat[data-voice="in"]').waitFor();
    // Set the states and read the styles in one task, so a poll cannot repaint in between.
    const look = await page.evaluate(() => {
      const seat = id => document.querySelector(`.seat[data-player-seat="${id}"]`);
      const ring = el => { const s = getComputedStyle(el.querySelector('.avatar')); return { outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, shadow: s.boxShadow }; };
      const bob = seat('bob'), carol = seat('carol');
      bob.dataset.voice = 'in'; carol.dataset.voice = 'talking';
      const silent = ring(bob), talking = ring(carol);
      bob.classList.add('active'); carol.classList.add('active');
      const activeSilent = ring(bob), activeTalking = ring(carol);
      return { silent, talking, activeSilent, activeTalking };
    });
    assert.notEqual(look.talking.outline, look.silent.outline, `talking ring: ${JSON.stringify(look)}`);
    // Talking and the gold turn ring compose: the turn's box-shadow stays and the talking outline is added.
    assert.equal(look.activeTalking.shadow, look.activeSilent.shadow);
    assert.notEqual(look.activeTalking.outline, look.activeSilent.outline);
    assert.deepEqual(a.errors, []);
  });
}
