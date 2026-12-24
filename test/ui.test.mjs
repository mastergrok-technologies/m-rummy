// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
// Run: npm install --no-save playwright && npx playwright install chromium
//      npm run test:ui
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function fixture(t, viewport = { width: 1920, height: 1080 }, multi = false, initial = {}, entry = {}) {
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport, ...(entry.touch ? { hasTouch: true } : {}) });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  if (entry.init) await page.addInitScript(entry.init, entry.initArg);
  const hand = Array.from({ length: 13 }, (_, i) => ({ id: `card-${i}`, rank: i + 1, suit: 'H' }));
  const room = { code: 'ABCDEF123456', version: 1, round: 1, status: 'playing', phase: 'draw', me: 'me', host: 'me', turn: 'me', deadline: Date.now() + 60000, hand,
    players: [{ id: 'me', name: 'Me', total: 0, turns: 0, count: 13 }, { id: 'other', name: 'Friend', total: 10, count: 13 }],
    indicator: { id: 'wild', rank: 5, suit: 'C' }, wildRank: 5, stockCount: 70, topDiscard: { id: 'discard', rank: 6, suit: 'S' }, messages: [], activity: [], history: [], account: { name: 'Me', points: 10000 } };
  Object.assign(room, initial);
  const rooms = new Map(entry.empty ? [] : [[room.code, room]]);
  if (multi) rooms.set('BBBBBB123456', { ...structuredClone(room), code: 'BBBBBB123456', deadline: Date.now() + 45000, hand: hand.map(c => ({ ...c, suit: 'S' })), messages: [] });
  const requests = [];
  let offline = false, hold = false, held, holdPoll = false, pollStarted, releasePoll, rejectChat = false;
  await page.route('http://rummy.test/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith('/api/')) {
      if (offline) return route.abort();
      if (path === '/api/session') return route.fulfill({ json: { csrf: 'test', room: room.code, rooms: [...rooms.keys()], tableLimit: 3, account: room.account } });
      if (path === '/api/tables') {
        const active = rooms.get(new URL(route.request().url()).searchParams.get('code'));
        const tables = [...rooms.values()].map(r => ({ code: r.code, version: r.version, round: r.round, status: r.status, phase: r.phase, deadline: r.deadline, yourTurn: r.turn === r.me, dropped: false, playerCount: r.players.length }));
        const payload = structuredClone({ tables, active: active ? { ...active, serverTime: Date.now() } : null, account: room.account, tableLimit: 3, serverTime: Date.now() });
        if (holdPoll) { holdPoll = false; pollStarted?.(); await new Promise(r => { releasePoll = r; }); }
        return route.fulfill({ json: payload });
      }
      if (path === '/api/create' || path === '/api/join') {
        const input = route.request().postDataJSON();
        if (path === '/api/join' && input.password !== 'friends') return route.fulfill({ status: 400, json: { error: 'Incorrect room password.' } });
        const code = path === '/api/join' ? input.code : 'CCCCCC123456';
        if (rooms.size >= 3) return route.fulfill({ status: 400, json: { error: 'You can join up to 3 tables.' } });
        const next = { ...structuredClone(room), code, status: 'lobby', phase: 'draw', round: 0, version: 1, hand: [], messages: [], players: [room.players[0]], mode: input.mode || 'points', target: input.target || 0, game: null };
        if (path === '/api/create') requests.push({ create: input });
        rooms.set(code, next); return route.fulfill({ json: { ...next, serverTime: Date.now() } });
      }
      if (path === '/api/action') {
        const input = route.request().postDataJSON(); requests.push(input);
        if (hold) await new Promise(r => { held = r; });
        const target = rooms.get(input.code);
        if (input.action === 'leave') { rooms.delete(input.code); return route.fulfill({ json: { left: true } }); }
        if (input.action === 'chat' && rejectChat) { rejectChat = false; return route.fulfill({ status: 400, json: { error: 'Chat is temporarily unavailable.' } }); }
        if (input.action === 'declare') return route.fulfill({ status: 400, json: { error: 'Your hand needs a pure sequence.' } });
        // Arrange is read-only on the server: a grouping of your own hand, no version change.
        if (input.action === 'arrange') return route.fulfill({ json: entry.arrange || { valid: false, deadwood: 0, groups: [{ type: 'pure', ids: ['card-0', 'card-1', 'card-2'] }, { type: 'sequence', ids: ['card-3', 'card-4', 'card-5', 'card-6'] }, { type: 'set', ids: ['card-7', 'card-8', 'card-9'] }], loose: ['card-10', 'card-11', 'card-12'] } });
        if (input.action === 'setMode') { target.mode = input.mode; target.target = input.target; }
        if (input.action === 'newGame') { target.status = 'lobby'; target.game = null; target.result = null; target.hand = []; target.players.forEach(p => { p.total = 0; p.eliminated = 0; }); }
        if (input.action === 'addBot') target.players.push({ id: `bot-${target.players.length}`, name: 'Practice bot', bot: true, level: input.level, total: 0, count: 0, turns: 0 });
        if (input.action === 'removeBot') target.players = target.players.filter(p => p.id !== input.playerId);
        if (input.action === 'start') { target.status = 'playing'; target.round = (target.round || 0) + 1; target.result = null; target.phase = 'draw'; target.drawnOpen = null; target.deadline = Date.now() + 60000; target.hand = hand; }
        if (input.action === 'draw') { const drawn = input.source === 'discard' ? target.topDiscard : { id: 'drawn', rank: 2, suit: 'S' }; target.phase = 'discard'; target.drawnOpen = input.source === 'discard' ? drawn.id : null; target.hand = [...target.hand, drawn]; }
        if (input.action === 'discard') { target.hand = target.hand.filter(c => c.id !== input.cardId); target.turn = 'other'; target.phase = 'draw'; target.deadline = Date.now() + 60000; }
        if (input.action === 'chat') target.messages.push({ id: `m${requests.length}`, name: 'Me', playerId: target.me, text: input.text, time: Date.now() });
        target.version++;
        return route.fulfill({ json: { ...target, serverTime: Date.now() } });
      }
      return route.fulfill({ json: { ...room, serverTime: Date.now() } });
    }
    try {
      const file = path === '/' ? 'index.html' : path.slice(1);
      const contentType = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.png') ? 'image/png' : 'text/html';
      return route.fulfill({ body: await readFile(resolve('public', file)), contentType });
    } catch { return route.fulfill({ status: 404 }); }
  });
  await page.goto(`http://rummy.test/${entry.invite ? `?room=${entry.invite}` : ''}`);
  await page.locator(entry.empty ? '.home-page' : '#connection').waitFor();
  return { page, room, rooms, requests, errors, rejectNextChat: () => { rejectChat = true; }, holdNextPoll: () => { holdPoll = true; return new Promise(r => { pollStarted = r; }); }, releasePoll: () => releasePoll?.(), setOffline: value => { offline = value; }, hold: () => { hold = true; }, release: () => { hold = false; held?.(); } };
}
// During play the Figma table keeps only Home, Refresh, View cards, Settings and Chat on screen; the other
// table tools are rows in the Settings sheet. open() taps the on-screen button, or goes through Settings.
const settingsTools = { 'Standings': '[data-settings-panel="standings"]', 'Table info': '[data-settings-panel="information"]', 'Learn rummy': '[data-action="tutorial"]',
  'How to play': '[data-action="rules"]', 'My account': '[data-action="account"]', 'Invite friends': '[data-action="invite"]', 'Leave table': '[data-action="leave"]' };
const openSettingsTool = async (page, name) => { await page.locator('.side-button[data-panel="settings"]').click(); await page.locator(`#game-dialog ${settingsTools[name]}`).click(); };
// The profile badge leaves the table during play; My account is in Settings there.
const openAccount = async page => (await page.locator('#profile-button').isVisible()) ? page.locator('#profile-button').click() : openSettingsTool(page, 'My account');
const open = async (page, name) => {
  const direct = page.getByRole('button', { name, exact: true });
  if (settingsTools[name] && !(await direct.count())) return openSettingsTool(page, name);
  return direct.click();
};
// Phone hands fan cards so only each card's left edge is exposed; tap there like a player would.
const cardTap = { position: { x: 8, y: 24 } };
// Phones keep the hand on screen during play, so the shortcut is hidden there.
// Phones hide the sidebar during play (chat opens from the toolbar); its draft state must still be kept.
const typeSidebarDraft = async (page, text) => { const input = page.locator('#chat-input'); if (await input.isVisible()) await input.fill(text); else await input.evaluate((el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); }, text); };
const showHand = async page => { const button = page.locator('[data-action="show-hand"]'); if (await button.isVisible()) await button.click(); };
const close = page => page.getByRole('button', { name: 'Close table panel' }).click();

test('table panels show private hand, real standings, settings and safe chat', async t => {
  const { page, room, errors } = await fixture(t);
  assert.equal(await page.locator('.hand-panel').getAttribute('aria-labelledby'), 'player-hand-title');
  assert.equal(await page.locator('.hand-tools').getAttribute('aria-label'), 'Arrange your cards');
  assert.equal(await page.locator('.hand-scroll').getAttribute('tabindex'), '0');
  assert.equal(await page.locator('.sidebar').getAttribute('aria-label'), 'Table conversation and activity');
  assert.equal(await page.locator('.sidebar #messages').getAttribute('role'), 'log');
  await open(page, 'View cards'); assert.equal(await page.locator('#game-dialog .card').count(), 13); await close(page);
  await open(page, 'Standings'); assert.equal(await page.locator('.standings-table-wrap').getAttribute('aria-label'), 'Table standings and penalties'); assert.match(await page.locator('#game-dialog').innerText(), /Friend/); assert.equal(await page.locator('#game-dialog .card').count(), 0); await close(page);
  await open(page, 'Table info'); assert.equal(await page.locator('.info-overview').getAttribute('role'), 'group'); assert.match(await page.locator('#game-dialog').innerText(), /Free play/); await close(page);
  await open(page, 'Settings'); assert.match(await page.locator('.settings-accessibility-note').innerText(), /saved locally/i); await page.getByLabel('Spread out hand cards').check();
  assert.match(await page.locator('html').getAttribute('class'), /roomy-cards/); await close(page);
  await open(page, 'Chat'); assert.equal(await page.locator('.chat-suggestions').getAttribute('aria-label'), 'Message suggestions'); await page.locator('#dialog-chat-input').fill('<img src=x onerror=alert(1)>');
  await page.locator('#dialog-chat-send').click();
  await page.locator('#game-dialog .message').waitFor();
  assert.equal(room.messages[0].text, '<img src=x onerror=alert(1)>');
  assert.equal(await page.locator('#game-dialog .message img').count(), 0);
  await page.keyboard.press('Escape'); assert.equal(await page.locator('#game-dialog').evaluate(d => d.open), false);
  assert.deepEqual(errors, []);
});

test('pending moves cannot be repeated and rejected declaration preserves hand', async t => {
  const f = await fixture(t); const { page, requests } = f;
  f.hold(); await page.getByRole('button', { name: 'Draw from closed deck' }).click();
  await page.waitForFunction(() => document.querySelector('[data-draw="stock"]').disabled);
  assert.equal(await page.locator('[data-draw="discard"]').isDisabled(), true);
  assert.equal(requests.length, 1); f.release();
  await page.locator('[data-card="drawn"]').waitFor(); await page.locator('[data-card="drawn"]').click(cardTap);
  await page.locator('[data-action="declare"]').click(); await page.locator('#confirm-yes').click();
  await page.locator('#game-dialog[data-panel="declaration"] .invalid-declaration-state').waitFor();
  assert.match(await page.locator('#game-dialog .declaration-feedback').innerText(), /pure sequence/i);
  assert.equal(await page.locator('.hand-scroll [data-card]').count(), 14);
  assert.match(await page.locator('#game-dialog').innerText(), /pure sequence/);
  await page.waitForFunction(() => !document.querySelector('[data-panel-action="arrange"]').disabled);
  await close(page); assert.equal(await page.locator('[data-action="declare"]').isDisabled(), false);
  assert.deepEqual(f.errors, []);
});

test('network uncertainty gates commands until an authoritative snapshot returns', async t => {
  const f = await fixture(t); const { page } = f;
  f.setOffline(true); await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  assert.equal(await page.locator('[data-draw="stock"]').isDisabled(), true);
  assert.equal(await page.locator('#connection-banner').isVisible(), true);
  await open(page, 'Chat'); await page.locator('#dialog-chat-input').fill('Keep my draft');
  assert.equal(await page.locator('#dialog-chat-send').isDisabled(), true);
  f.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForFunction(() => !document.querySelector('[data-draw="stock"]').disabled);
  assert.equal(await page.locator('#dialog-chat-input').inputValue(), 'Keep my draft');
  assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, []);
});

for (const [width, height] of [[390, 844], [768, 1024], [1024, 768], [1920, 1080]]) {
  test(`table tools fit ${width}x${height} and keyboard focus stays inside dialog`, async t => {
    const { page, errors } = await fixture(t, { width, height });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await open(page, 'Settings');
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => !!document.activeElement.closest('#game-dialog')), true);
    }
    assert.equal(await page.locator('#game-dialog').evaluate(d => d.scrollWidth <= d.clientWidth), true);
    assert.deepEqual(errors, []);
  });
}

test('six-step tutorial supports back, finish, revisit and keyboard close', async t => {
  const { page, errors } = await fixture(t, { width: 390, height: 844 });
  await open(page, 'Learn rummy');
  assert.equal(await page.locator('#tutorial-back').isDisabled(), true);
  assert.equal(await page.locator('#tutorial-dialog').getAttribute('data-step'), '1');
  assert.equal(await page.locator('.tutorial-welcome-flow strong').allTextContents().then(values => values.join(',')), '13,+1,−1');
  assert.equal(await page.locator('#tutorial-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  for (let step = 1; step <= 6; step++) {
    assert.equal(await page.locator('#tutorial-progress').textContent(), `Step ${step} of 6`);
    if (step === 2) {
      assert.equal(await page.locator('#tutorial-dialog').getAttribute('data-step'), '2');
      assert.match(await page.locator('.tutorial-pure-intro').innerText(), /No substitute joker/i);
      assert.equal(await page.locator('.tutorial-pure-cards .card').count(), 3);
      assert.equal(await page.locator('#tutorial-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    }
    if (step === 6) {
      assert.equal(await page.locator('#tutorial-dialog').getAttribute('data-step'), '6');
      assert.equal(await page.locator('.tutorial-declare-intro li').count(), 4);
      assert.match(await page.locator('.tutorial-declare-intro').innerText(), /server validation/i);
      assert.equal(await page.locator('#tutorial-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    }
    if (step === 5) {
      assert.equal(await page.locator('#tutorial-dialog').getAttribute('data-step'), '5');
      assert.match(await page.locator('.tutorial-scoring-intro').innerText(), /King \+ Queen \+ Five = 25 points/);
      assert.deepEqual(await page.locator('.tutorial-scoring-breakdown b').allTextContents(), ['10', '10', '5', '25']);
      assert.equal(await page.locator('.tutorial-scoring-cards .card').count(), 3);
      assert.equal(await page.locator('#tutorial-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    }
    if (step === 4) {
      assert.equal(await page.locator('#tutorial-dialog').getAttribute('data-step'), '4');
      assert.match(await page.locator('.tutorial-set-intro').innerText(), /Same rank\. Different suits\./);
      assert.equal(await page.locator('.tutorial-set-cards .card').count(), 3);
      assert.equal(await page.locator('#tutorial-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    }
    if (step === 3) {
      assert.equal(await page.locator('#tutorial-dialog').getAttribute('data-step'), '3');
      assert.match(await page.locator('.tutorial-joker-intro').innerText(), /Joker \(as 9♠\)/);
      assert.equal(await page.locator('.tutorial-joker-cards .card').count(), 3);
      assert.equal(await page.locator('#tutorial-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
      await page.locator('#tutorial-back').click();
      assert.equal(await page.locator('#tutorial-progress').textContent(), 'Step 2 of 6');
      await page.locator('#tutorial-next').click();
    }
    await page.locator('#tutorial-next').click();
  }
  assert.equal(await page.locator('#tutorial-dialog').evaluate(d => d.open), false);
  assert.equal(await page.evaluate(() => localStorage.getItem('mr-tutorial-complete')), 'true');
  await open(page, 'How to play'); await page.locator('#tutorial-button').click();
  assert.equal(await page.locator('#tutorial-progress').textContent(), 'Step 1 of 6');
  await page.keyboard.press('Escape'); assert.equal(await page.locator('#tutorial-dialog').evaluate(d => d.open), false);
  assert.deepEqual(errors, []);
});

test('round changes reset local groups and older snapshots cannot roll back the hand', async t => {
  const { page, room } = await fixture(t);
  await page.locator('[data-card="card-0"]').click(cardTap); await page.locator('[data-card="card-1"]').click(cardTap); await page.locator('[data-card="card-2"]').click(cardTap);
  await page.locator('[data-action="group"]').click(); assert.equal(await page.locator('.ungroup').count(), 1);
  room.version++; room.round++;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForFunction(() => document.querySelectorAll('.ungroup').length === 0);
  room.version = 0; room.hand = [];
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForFunction(() => document.querySelector('#connection-banner').hidden);
  assert.equal(await page.locator('.hand-scroll [data-card]').count(), 13);
});

test('switching tables preserves per-table selection, groups and chat drafts with colliding card IDs', async t => {
  const { page, room, errors } = await fixture(t, { width: 390, height: 844 }, true);
  for (let i = 0; i < 3; i++) await page.locator(`[data-card="card-${i}"]`).click(cardTap);
  await page.locator('[data-action="group"]').click();
  await page.locator('[data-card="card-4"]').click(cardTap);
  await typeSidebarDraft(page, 'Draft at first table');
  await page.locator('[data-switch-table="BBBBBB123456"]').click();
  await page.waitForURL('**/?room=BBBBBB123456');
  assert.equal(await page.locator('.hand-scroll .selected').count(), 0);
  assert.equal(await page.locator('.ungroup').count(), 0);
  assert.equal(await page.locator('#chat-input').inputValue(), '');
  await page.locator('[data-card="card-5"]').click(cardTap);
  await typeSidebarDraft(page, 'Draft at second table');
  await page.locator(`[data-switch-table="${room.code}"]`).click();
  await page.waitForURL(`**/?room=${room.code}`);
  assert.equal(await page.locator('[data-card="card-4"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-card="card-5"]').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('.ungroup').count(), 1);
  assert.equal(await page.locator('#chat-input').inputValue(), 'Draft at first table');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator('[data-switch-table="BBBBBB123456"]').click();
  await page.waitForURL('**/?room=BBBBBB123456');
  await page.reload();
  await page.locator('[data-switch-table="BBBBBB123456"][aria-current="page"]').waitFor();
  assert.deepEqual(errors, []);
});

test('pending actions prevent table switching and commands use the selected table', async t => {
  const f = await fixture(t, undefined, true); const { page } = f;
  await page.locator('[data-switch-table="BBBBBB123456"]').click(); await page.waitForURL('**/?room=BBBBBB123456');
  f.hold(); await page.locator('[data-draw="stock"]').click();
  assert.equal(await page.locator(`[data-switch-table="${f.room.code}"]`).isDisabled(), true);
  assert.equal(await page.locator('[data-add-table]').isDisabled(), true);
  f.release(); await page.locator('[data-card="drawn"]').waitFor();
  assert.equal(f.requests[0].code, 'BBBBBB123456'); assert.equal(f.room.hand.length, 13);
  await page.locator(`[data-switch-table="${f.room.code}"]`).click(); await page.waitForURL(`**/?room=${f.room.code}`);
  assert.equal(await page.locator('.hand-scroll [data-card]').count(), 13);
  assert.match(await page.locator('[data-table-clock="BBBBBB123456"]').innerText(), /Your turn/);
  assert.deepEqual(f.errors, []);
});

test('create and leave affect only one table, and the cap disables Add table', async t => {
  const { page, room, rooms, errors } = await fixture(t, undefined, true);
  await page.locator('[data-add-table]').click(); await page.locator('#table-entry-submit').click();
  await page.waitForURL('**/?room=CCCCCC123456');
  assert.equal(rooms.size, 3); assert.equal(await page.locator('[data-add-table]').isDisabled(), true);
  await page.locator('[data-action="leave"]').click(); await page.locator('#confirm-yes').click();
  await page.getByRole('heading', { name: 'Joined tables' }).waitFor();
  assert.equal(rooms.size, 2); assert.equal(await page.locator('[data-add-table]').isDisabled(), false);
  await page.locator(`[data-switch-table="${room.code}"]`).click(); await page.waitForURL(`**/?room=${room.code}`);
  assert.equal(await page.locator('.hand-scroll [data-card]').count(), 13);
  assert.deepEqual(errors, []);
});

test('joining reports password failures in place and retains existing tables', async t => {
  const { page, rooms, errors } = await fixture(t);
  await page.locator('[data-add-table]').click(); await page.locator('[data-table-mode="join"]').click();
  await page.locator('#new-table-code').fill('DDDDDD123456'); await page.locator('#new-table-password').fill('wrong');
  await page.locator('#table-entry-submit').click();
  await page.waitForFunction(() => document.querySelector('#table-entry-error').textContent.includes('Incorrect'));
  assert.equal(rooms.size, 1); assert.equal(await page.locator('#new-table-code').inputValue(), 'DDDDDD123456');
  await page.locator('#new-table-password').fill('friends'); await page.locator('#table-entry-submit').click();
  await page.waitForURL('**/?room=DDDDDD123456'); assert.equal(rooms.size, 2); assert.deepEqual(errors, []);
});

test('expiration removes selected table without silently switching or replaying actions', async t => {
  const { page, room, rooms, requests, errors } = await fixture(t, undefined, true);
  rooms.delete(room.code); await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.getByRole('heading', { name: 'Joined tables' }).waitFor();
  assert.equal(await page.locator('.hand-scroll [data-card]').count(), 0);
  await page.locator('[data-switch-table="BBBBBB123456"]').click(); await page.waitForURL('**/?room=BBBBBB123456');
  assert.equal(requests.length, 0); assert.deepEqual(errors, []);
});

test('an older in-flight aggregate poll cannot roll back turn indicators after a command', async t => {
  const f = await fixture(t, undefined, true); const { page, room } = f;
  await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
  await f.holdNextPoll();
  await page.locator('[data-card="drawn"]').click(cardTap); await page.locator('[data-action="discard"]').click();
  await page.waitForFunction(code => document.querySelector(`[data-table-clock="${code}"]`).textContent.startsWith('Playing'), room.code);
  const response = page.waitForResponse(r => r.url().includes('/api/tables'));
  f.releasePoll(); await (await response).finished(); await page.evaluate(() => new Promise(requestAnimationFrame));
  assert.equal(await page.locator('.hand-scroll [data-card]').count(), 13);
  assert.match(await page.locator(`[data-table-clock="${room.code}"]`).innerText(), /^Playing/);
  assert.deepEqual(f.errors, []);
});

test('presence-only snapshots update seat badges without replacing cards or chat input', async t => {
  // The sidebar chat input is hidden during play (chat opens as a sheet) but still holds the draft.
  const { page, room, requests, errors } = await fixture(t, { width: 768, height: 1024 });
  await page.locator('[data-card="card-4"]').click(cardTap);
  await typeSidebarDraft(page, 'Draft remains'); await page.locator('[data-card="card-4"]').focus();
  await page.evaluate(() => { window.cardBeforePresence = document.querySelector('[data-card="card-4"]'); window.chatBeforePresence = document.querySelector('#chat-input'); });
  const version = room.version, deadline = room.deadline;
  room.players[0].presence = 'online'; room.players[1].presence = 'away';
  await page.locator('[data-presence-player="other"][data-presence="away"]').waitFor();
  assert.equal(await page.locator('[data-presence-player="other"]').innerText(), 'Away');
  assert.equal(await page.evaluate(() => window.cardBeforePresence === document.querySelector('[data-card="card-4"]') && window.chatBeforePresence === document.querySelector('#chat-input')), true);
  assert.equal(await page.locator('[data-card="card-4"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#chat-input').inputValue(), 'Draft remains');
  assert.equal(await page.locator('[data-card="card-4"]').evaluate(e => e === document.activeElement), true);
  room.players[1].presence = 'offline';
  await page.locator('[data-presence-player="other"][data-presence="offline"]').waitFor();
  room.players[1].presence = 'online';
  await page.locator('[data-presence-player="other"][data-presence="online"]').waitFor();
  assert.equal(room.version, version); assert.equal(room.deadline, deadline); assert.equal(requests.length, 0); assert.deepEqual(errors, []);
});

test('each page sends visibility and ordered heartbeats, with a fresh client after reload', async t => {
  const { page, errors } = await fixture(t);
  const visibleRequest = page.waitForRequest(r => r.url().includes('/api/tables') && new URL(r.url()).searchParams.get('visible') === '1');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  const first = new URL((await visibleRequest).url());
  assert.match(first.searchParams.get('client'), /^[a-f0-9]{32}$/);
  await page.waitForFunction(() => document.querySelector('#connection-banner').hidden);
  const hiddenRequest = page.waitForRequest(r => r.url().includes('/api/tables') && new URL(r.url()).searchParams.get('visible') === '0');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  const hidden = new URL((await hiddenRequest).url());
  assert.equal(hidden.searchParams.get('client'), first.searchParams.get('client'));
  assert.ok(Number(hidden.searchParams.get('sequence')) > Number(first.searchParams.get('sequence')));
  const foregroundRequest = page.waitForRequest(r => r.url().includes('/api/tables') && new URL(r.url()).searchParams.get('visible') === '1');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  const foreground = new URL((await foregroundRequest).url());
  assert.ok(Number(foreground.searchParams.get('sequence')) > Number(hidden.searchParams.get('sequence')));
  // The outgoing document can send a final hidden heartbeat during navigation.
  const reloadRequest = page.waitForRequest(r => r.url().includes('/api/tables') && new URL(r.url()).searchParams.get('client') !== first.searchParams.get('client'));
  await page.reload(); const reloaded = new URL((await reloadRequest).url());
  assert.notEqual(reloaded.searchParams.get('client'), first.searchParams.get('client')); assert.deepEqual(errors, []);
});

test('local network loss marks self reconnecting and treats remote presence as unknown until resync', async t => {
  const f = await fixture(t); const { page, room } = f;
  room.players.forEach(p => { p.presence = 'online'; });
  await page.locator('[data-presence-player="other"][data-presence="online"]').waitFor();
  f.setOffline(true); await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  assert.equal(await page.locator('[data-presence-player="me"]').innerText(), 'Reconnecting');
  assert.equal(await page.locator('[data-presence-player="other"]').innerText(), 'Status unknown');
  f.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.locator('[data-presence-player="other"][data-presence="online"]').waitFor();
  assert.equal(await page.locator('[data-presence-player="me"]').innerText(), 'Connected'); assert.deepEqual(f.errors, []);
});

 test('Figma splash stays visible during startup and clears after session recovery', async t => {
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
t.after(() => browser.close());
const page = await browser.newPage({viewport:{width:1920,height:1080}});
let release;const gate=new Promise(r=>release=r);
await page.route('http://rummy.test/**',async route=>{
const path=new URL(route.request().url()).pathname;
if(path==='/api/session'){await gate;return route.fulfill({json:{csrf:'test',rooms:[],account:null}});}
if(path.startsWith('/api/'))return route.fulfill({json:{tables:[],tableLimit:3}});
const file=path==='/'?'index.html':path.slice(1);
try{return route.fulfill({body:await readFile('public/'+file),contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':'text/html'});}catch{return route.fulfill({status:404});}
});
await page.goto('http://rummy.test/',{waitUntil:'domcontentloaded'});
await page.locator('.splash-art').evaluate(img=>img.decode());
assert.equal(await page.locator('.site-header').isVisible(),false);
assert.equal(await page.locator('.splash-art').evaluate(el=>el.getBoundingClientRect().width),640);

await page.setViewportSize({width:390,height:844});
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);

release();await page.locator('.landing').waitFor();
assert.equal(await page.locator('body').getAttribute('class'),'');
assert.equal(await page.locator('#app').getAttribute('aria-busy'),null);


});

const waitingPlayer = (id, name, extra = {}) => ({ id, name, total: 0, count: 0, turns: 0, presence: 'online', ...extra });
async function waitingScreenshot(page, name) {
  await page.locator('.waiting-page img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
  if (!process.env.UI_SCREENSHOT_DIR) return;
  await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `${name}.png`), fullPage: true });
}
test('waiting host sees six seats, invite flow and guarded bot/deal actions', async t => {
  const f = await fixture(t, { width: 1920, height: 1080 }, false, { status: 'lobby', round: 0, hand: [], players: [waitingPlayer('me', 'Me')] });
  const { page, requests } = f;
  assert.equal(await page.locator('.waiting-seat').count(), 6);
  assert.equal(await page.locator('.waiting-seats').getAttribute('role'), 'group');
  assert.equal(await page.locator('.waiting-invite').getAttribute('aria-labelledby'), 'waiting-invite-title');
  assert.equal(await page.locator('#messages').getAttribute('role'), 'log');
  assert.equal(await page.getByRole('progressbar', { name: 'Seats filled' }).getAttribute('aria-valuenow'), '1');
  assert.equal(await page.locator('.waiting-seat-open').count(), 5);
  assert.equal(await page.locator('.waiting-seat-self').innerText().then(s => s.includes('Me (you)')), true);
  assert.equal(await page.locator('[data-action="start"]').isDisabled(), true);
  assert.equal(await page.locator('.hand-panel').count(), 0);
  await waitingScreenshot(page, 'waiting-host-desktop');
  await page.getByRole('button', { name: 'Invite a friend to seat 2', exact: true }).click();
  assert.equal(await page.locator('#invite-url').inputValue(), 'http://rummy.test/?room=ABCDEF123456');
  await page.keyboard.press('Escape');
  f.hold(); await page.locator('[data-action="addBot"]').click();
  assert.equal(await page.locator('[data-action="addBot"]').isDisabled(), true);
  f.release(); await page.getByRole('button', { name: 'Remove Practice bot', exact: true }).waitFor();
  assert.equal(await page.locator('[data-action="start"]').isDisabled(), false);
  await page.getByRole('button', { name: 'Remove Practice bot', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('.waiting-seat-open').length === 5);
  assert.equal(await page.locator('[data-action="start"]').isDisabled(), true);
  await page.locator('[data-action="addBot"]').click();
  await page.waitForFunction(() => !document.querySelector('[data-action="start"]').disabled);
  await page.locator('[data-action="start"]').click();
  await page.locator('.hand-panel').waitFor();
  assert.equal(await page.locator('.waiting-table').count(), 0);
  assert.equal(requests.filter(r => r.action === 'start').length, 1);
  assert.deepEqual(f.errors, []);
});
test('waiting guest retains chat, handles host changes and cannot use host controls', async t => {
  const f = await fixture(t, { width: 390, height: 844 }, false, { status: 'lobby', round: 0, hand: [], host: 'other', hasPassword: true, players: [waitingPlayer('me', 'Me'), waitingPlayer('other', '<script>Host</script>')] });
  const { page, room } = f;
  assert.equal(await page.locator('[data-action="start"], [data-action="addBot"], [data-remove]').count(), 0);
  assert.equal(await page.locator('.waiting-host-status').innerText(), 'Waiting for the host');
  assert.equal(await page.locator('.waiting-seat script').count(), 0);
  assert.match(await page.locator('.waiting-invite').innerText(), /Share its password separately/);
  await page.locator('#chat-input').fill('See you at the table');
  room.version++; room.host = 'me';
  await page.locator('[data-action="start"]').waitFor();
  assert.equal(await page.locator('#chat-input').inputValue(), 'See you at the table');
  assert.equal(await page.locator('#chat-input').evaluate(el => el === document.activeElement), true);
  await page.locator('#chat-form button').click();
  await page.locator('#messages .message').waitFor();
  assert.equal(room.messages[0].text, 'See you at the table');
  await waitingScreenshot(page, 'waiting-mobile');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  f.setOffline(true); await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  assert.equal(await page.locator('[data-action="start"]').isDisabled(), true);
  assert.equal(await page.locator('[data-action="addBot"]').isDisabled(), true);
  assert.equal(await page.locator('#connection-banner').isVisible(), true);
  assert.deepEqual(f.errors, []);
});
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

test('the side menu opens from the hamburger, traps focus, closes on Esc and backdrop and returns focus', async t => {
  const { page, errors } = await accountFixture(t, { width: 390, height: 844 });
  await page.locator('[data-home]').click(); await page.locator('.home-dock').waitFor();
  const burger = page.locator('[data-home-menu]');
  assert.equal(await burger.getAttribute('aria-expanded'), 'false');
  await burger.click();
  await page.locator('#menu-dialog[open]').waitFor();
  assert.equal(await burger.getAttribute('aria-expanded'), 'true');
  assert.match(await page.locator('.menu-identity').innerText(), /^Me\s*@/);
  assert.deepEqual(await page.locator('[data-menu]').evaluateAll(rows => rows.map(row => row.dataset.menu)), ['account', 'friends', 'history', 'rounds', 'leaderboard', 'learn', 'rules', 'feedback', 'phone', 'sign-out']);
  assert.doesNotMatch(await page.locator('#menu-dialog').innerText(), /₹|Refer|Premium|Wallet|Responsible/i);
  for (const box of await page.locator('#menu-dialog button').evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect().height))) assert.ok(box >= 44, `menu target ${box}px`);
  // Tab from the last control wraps to the first, and Shift+Tab from the first wraps back.
  await page.locator('[data-menu="sign-out"]').focus(); await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.close), 'menu-dialog');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.menu), 'sign-out');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#menu-dialog').evaluate(d => d.open), false);
  // The close event is dispatched after Escape returns; wait for it rather than racing it.
  await page.waitForFunction(() => document.querySelector('[data-home-menu]').getAttribute('aria-expanded') === 'false');
  assert.equal(await page.evaluate(() => document.activeElement.hasAttribute('data-home-menu')), true);
  await burger.click(); await page.locator('#menu-dialog[open]').waitFor();
  await page.mouse.click(380, 400);
  assert.equal(await page.locator('#menu-dialog').evaluate(d => d.open), false);
  await burger.click(); await page.locator('[data-menu="account"]').click();
  await page.locator('.profile-identity').waitFor();
  assert.equal(await page.locator('#menu-dialog').evaluate(d => d.open), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
});

test('the side menu signs out through the same flow as the profile', async t => {
  const { page, errors } = await accountFixture(t, { width: 390, height: 844 });
  await page.locator('[data-home]').click(); await page.locator('[data-home-menu]').click();
  await page.locator('[data-menu="sign-out"]').click();
  await page.locator('#toast', { hasText: 'Signed out' }).waitFor();
  assert.equal(await page.locator('#menu-dialog').evaluate(d => d.open), false);
  assert.deepEqual(errors, []);
});

test('the Joined badge is hidden with no tables', async t => {
  const { page, errors } = await fixture(t, { width: 390, height: 844 }, false, {}, { empty: true });
  assert.equal(await page.locator('[data-home-tab="joined"] span').isVisible(), false);
  assert.deepEqual(errors, []);
});

for (const viewport of [{width:390,height:844},{width:1280,height:800}]) {
  test(`Learn Rummy cards open the tutorial steps and the rules at ${viewport.width}px`, async t => {
    const { page, errors } = await accountFixture(t, viewport);
    await page.locator('[data-home]').click(); await page.locator('[data-home-menu]').click();
    await page.locator('[data-menu="learn"]').click();
    await page.locator('#learn-dialog[open]').waitFor();
    assert.equal(await page.locator('.learn-card-tile').count(), 3);
    assert.doesNotMatch(await page.locator('#learn-dialog').innerText(), /video|watch|₹/i);
    for (const [button, step] of [['Learn penalty scoring', '5'], ['Start the How to play tutorial', '1'], ['Try sets and sequences', '2']]) {
      await page.getByRole('button', { name: button, exact: true }).click();
      await page.locator('#tutorial-dialog[open]').waitFor();
      assert.equal(await page.locator('#tutorial-dialog').getAttribute('data-step'), step);
      await page.getByRole('button', { name: 'Close tutorial', exact: true }).click();
      // Closing the tutorial returns to Learn Rummy, which stayed open underneath.
      assert.equal(await page.locator('#learn-dialog').evaluate(d => d.open), true);
    }
    for (const box of await page.locator('#learn-dialog button').evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect().height))) assert.ok(box >= 44, `learn target ${box}px`);
    await page.locator('[data-learn-rules]').click(); await page.locator('#rules-dialog[open]').waitFor();
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    assert.equal(await page.locator('#learn-dialog').evaluate(d => d.open), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
  });
}

test('menu, sheets and account pages never overflow sideways at 320px', async t => {
  const { page, errors } = await accountFixture(t, { width: 320, height: 640 });
  const fits = async (id, label) => {
    await page.locator(`#${id}[open]`).waitFor();
    const result = await page.evaluate(id => { const d = document.getElementById(id); return { doc: document.documentElement.scrollWidth <= innerWidth, dialog: d.scrollWidth <= d.clientWidth + 1, right: d.getBoundingClientRect().right <= innerWidth + 0.5 }; }, id);
    assert.deepEqual(result, { doc: true, dialog: true, right: true }, label);
  };
  await page.locator('[data-home]').click(); await page.locator('.home-dock').waitFor();
  await page.locator('[data-home-menu]').click(); await fits('menu-dialog', 'menu'); await page.keyboard.press('Escape');
  for (const entry of ['create', 'join']) { await page.locator(`[data-home-entry="${entry}"]`).click(); await fits('tables-dialog', entry); await page.keyboard.press('Escape'); }
  await page.locator('[data-home-rules]').click(); await fits('learn-dialog', 'learn'); await page.keyboard.press('Escape');
  await page.locator('.home-avatar').click(); await page.locator('.profile-identity').waitFor(); await fits('profile-dialog', 'my account');
  await page.locator('[data-avatar-sheet]').click(); await fits('avatar-dialog', 'avatar'); await page.keyboard.press('Escape');
  await page.locator('#profile-content [data-account-view="username"]').click(); await fits('account-pages-dialog', 'username'); await page.keyboard.press('Escape');
  await page.locator('#profile-content [data-profile-view="history"]').click(); await page.locator('.profile-event').first().waitFor();
  await page.locator('.profile-event summary').first().click(); await fits('profile-dialog', 'passbook');
  await page.locator('#profile-content [data-history-filter="all"]').waitFor();
  await page.getByRole('button', { name: 'Back to My Account', exact: true }).click(); await page.locator('#profile-content [data-account-view="feedback"]').click();
  await fits('account-pages-dialog', 'suggestion');
  assert.deepEqual(errors, []);
});

test('home dock opens the create and join flows, the i opens Learn Rummy and the avatar the profile', async t => {
  const { page, errors } = await accountFixture(t, { width: 390, height: 844 });
  await page.locator('[data-home]').click();
  await page.locator('.home-dock').waitFor();
  await page.locator('[data-home-entry="create"]').click();
  await page.locator('#tables-dialog[open]').waitFor();
  assert.equal(await page.locator('#table-setup-summary').isVisible(), true);
  assert.equal(await page.locator('#new-table-code-row').isVisible(), false);
  await page.keyboard.press('Escape');
  await page.locator('[data-home-entry="join"]').click();
  await page.locator('#tables-dialog[open]').waitFor();
  assert.equal(await page.locator('#new-table-code-row').isVisible(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'new-table-code');
  await page.keyboard.press('Escape');
  await page.locator('[data-home-rules]').click();
  await page.locator('#learn-dialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.home-avatar').click();
  await page.locator('.profile-identity').waitFor();
  assert.match(await page.locator('.home-balance').innerText(), /12,100/);
  assert.deepEqual(errors, []);
});

test('invite links prefill the shared join form from an empty lobby', async t => {
  const { page } = await fixture(t, undefined, false, {}, { empty: true, invite: 'DDDDDD123456' });
  await page.locator('#tables-dialog[open]').waitFor();
  assert.equal(await page.locator('#new-table-code').inputValue(), 'DDDDDD123456');
  assert.notEqual(await page.locator('#new-table-code').getAttribute('required'), null);
});

test('home respects the table cap and resynchronizes before actions after disconnection', async t => {
  const f = await fixture(t, undefined, true); const { page } = f;
  await page.locator('[data-home]').click();
  await page.locator('[data-home-entry="create"]').click();
  await page.locator('#table-entry-submit').click();
  await page.waitForURL('**/?room=CCCCCC123456');
  await page.locator('[data-home]').click();
  assert.equal(await page.locator('[data-home-entry="join"]').isDisabled(), true);
  assert.equal(await page.locator('[data-home-entry="create"]').isDisabled(), true);
  f.setOffline(true); await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  assert.equal(await page.locator('[data-switch-table]').first().isDisabled(), true);
  f.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForFunction(() => !document.querySelector('[data-switch-table]').disabled);
  assert.equal(await page.locator('[data-home-entry="create"]').isDisabled(), true);
  assert.equal(await page.locator('.home-table').count(), 3);
});

async function accountFixture(t, viewport) {
  const f = await fixture(t, viewport);
  const profile = { ...f.room.account, id: 'me', username: 'me', avatar: null, wins: 21, roundsPlayed: 21, points: 12100 };
  // Polls carry the same account the profile endpoint serves, as the server does.
  f.room.account = { ...profile };
  const events = Array.from({ length: 21 }, (_, i) => ({ id: `event-${i}`, type:'win', round:21-i, room:f.room.code, time:Date.now()-i*1000, amount:100, balance:12100-i*100, opponents:1, match:{winner:'Me',penalty:0,totalPenalty:20,reason:'last-player'} }));
  let failSave = false;
  await f.page.route('http://rummy.test/api/profile*', async route => {
    if (route.request().method() === 'POST') {
      if (failSave) { failSave = false; return route.fulfill({ status:400, json:{error:'Please try another avatar.'} }); }
      profile.avatar = route.request().postDataJSON().avatar;
      f.room.account = { ...profile }; f.room.players[0].avatar = profile.avatar;
    }
    const params = new URL(route.request().url()).searchParams;
    const filter = params.get('filter') || 'all', offset = Number(params.get('offset') || 0);
    const filtered = ['all','win'].includes(filter) ? events : [];
    return route.fulfill({ json:{...profile, history:filtered.slice(offset,offset+20),historyTotal:filtered.length,historyAllTotal:events.length,historyFilter:filter,historyOffset:offset} });
  });
  return { ...f, profile, failSave: () => { failSave = true; } };
}

for (const viewport of [{width:390,height:844}, {width:768,height:1024}, {width:1920,height:1080}]) {
  test(`account avatar and round history stay usable at ${viewport.width}px`, async t => {
    const { page, profile, errors } = await accountFixture(t, viewport);
    await openAccount(page);
    await page.locator('.profile-identity').waitFor();
    assert.equal(await page.locator('#profile-page-title').innerText(), 'My Account');
    // Change Avatar is a sheet over My Account with a live preview.
    await page.getByRole('button', {name:'Change avatar',exact:true}).click();
    await page.locator('#avatar-dialog[open]').waitFor();
    await page.getByLabel('Avatar 3', {exact:true}).check();
    assert.match(await page.locator('.avatar-preview').getAttribute('src'), /avatar-3.svg$/);
    await page.getByRole('button', {name:'Update avatar',exact:true}).click();
    await page.waitForFunction(() => document.querySelector('#avatar-status').textContent.includes('saved to your account'));
    assert.equal(profile.avatar, 3);
    assert.equal(await page.locator('#avatar-dialog').evaluate(d => d.open), false);
    await page.locator('#toast.success', {hasText:'Avatar updated successfully'}).waitFor();
    assert.match(await page.locator('.profile-portrait').getAttribute('src'), /avatar-3.svg$/);
    // Points history is the Passbook page inside the same dialog; its back arrow returns to My Account.
    await page.locator('[data-profile-view="history"]').first().click();
    await page.locator('[data-history-filter="win"]').waitFor();
    assert.equal(await page.locator('#profile-page-title').innerText(), 'Points history');
    assert.ok(await page.locator('.passbook-date').count() >= 1, 'entries sit under date headers');
    assert.match(await page.locator('.event-amount').first().innerText(), /^\+100/);
    await page.locator('[data-history-filter="win"]').click();
    await page.waitForFunction(() => document.querySelector('[data-history-filter="win"]').getAttribute('aria-current') === 'page');
    await page.locator('[data-profile-page="older"]').click();
    await page.waitForFunction(() => document.querySelector('.history-pages').textContent.includes('21–21'));
    await page.locator('.profile-event summary').click();
    assert.match(await page.locator('.profile-event-detail').innerText(), /Your round penalty/);
    assert.equal(await page.locator('#profile-dialog [data-card]').count(), 0);
    assert.equal(await page.locator('#profile-dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
    await page.locator('#profile-dialog img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    await waitingScreenshot(page, `account-avatar-history-${viewport.width}`);
    await page.locator('[data-history-filter="loss"]').click();
    await page.getByText('No activity in this category yet. Your completed rounds will appear here.').waitFor();
    assert.match(await page.locator('.history-pages').innerText(), /0–0 of 0/);
    await page.getByRole('button', {name:'Back to My Account',exact:true}).click();
    await page.locator('.profile-identity').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.profileView), 'history');
    await page.locator('[data-close="profile-dialog"]').click();
    assert.match(await page.locator('[data-avatar-player="me"]').first().getAttribute('src'), /avatar-3.svg$/);
    await page.reload(); await page.locator('#connection').waitFor();
    await openAccount(page);
    await page.locator('.profile-identity').waitFor();
    assert.match(await page.locator('.profile-portrait').getAttribute('src'), /avatar-3.svg$/);
    assert.deepEqual(errors, []);
  });
}

test('a tables poll updates the home balance and profile button in place after a win elsewhere', async t => {
  const f = await fixture(t, { width: 390, height: 844 }, false, {}, { empty: true }); const { page } = f;
  await page.locator('.home-balance').waitFor();
  assert.match(await page.locator('.home-balance').innerText(), /10,000/);
  assert.match(await page.locator('#profile-button').innerText(), /10,000 pts/);
  await page.evaluate(() => { document.querySelector('.home-heading h1').dataset.sentinel = 'kept'; });
  // A win settles at a table this player is not looking at; only the poll can tell them.
  f.room.account = { ...f.room.account, points: 10100, wins: 1, roundsPlayed: 1 };
  await page.waitForFunction(() => document.querySelector('.home-balance [data-account-figure="points"]').textContent === '10,100');
  await page.waitForFunction(() => document.querySelector('#profile-button').textContent.includes('10,100 pts'));
  // Patched in place: the page itself was not re-rendered.
  assert.equal(await page.locator('.home-heading h1').getAttribute('data-sentinel'), 'kept');
  assert.deepEqual(f.errors, []);
});

test('the table header balance follows polls without a new table version', async t => {
  const f = await fixture(t); const { page } = f;
  await page.locator('.table-header-info').waitFor({ state: 'attached' });
  assert.match(await page.locator('.table-header-info').textContent(), /10,000 pts/);
  const version = f.room.version;
  f.room.account = { ...f.room.account, points: 10300 };
  await page.waitForFunction(() => document.querySelector('.table-header-info').textContent.includes('10,300 pts'));
  assert.match(await page.locator('#profile-button').innerText(), /10,300 pts/);
  assert.equal(f.room.version, version); assert.deepEqual(f.errors, []);
});

test('an open profile refreshes its balance, stats and history once when a win settles', async t => {
  const f = await accountFixture(t, { width: 390, height: 844 }); const { page, profile } = f;
  let profileLoads = 0; page.on('request', request => { if (new URL(request.url()).pathname === '/api/profile' && request.method() === 'GET') profileLoads++; });
  await openAccount(page);
  await page.locator('.profile-identity').waitFor();
  assert.match(await page.locator('.points-total strong').innerText(), /12,100/);
  await page.waitForTimeout(1500); assert.equal(profileLoads, 1);
  Object.assign(profile, { points: 12200, wins: 22, roundsPlayed: 22 }); f.room.account = { ...profile };
  await page.waitForFunction(() => document.querySelector('.points-total strong').textContent === '12,200');
  await page.waitForFunction(() => document.querySelector('[data-account-figure="wins"]').textContent === '22');
  assert.equal(await page.locator('[data-account-figure="earned"]').innerText(), '2,200');
  await page.waitForTimeout(3000);
  // One history refresh for the new balance, not one per poll.
  assert.equal(profileLoads, 2); assert.equal(await page.locator('#profile-dialog').evaluate(d => d.open), true);
  assert.deepEqual(f.errors, []);
});

test('rejected avatar saves keep the selection and allow a deliberate retry', async t => {
  const f = await accountFixture(t); const {page, profile} = f;
  await openAccount(page); await page.locator('.profile-identity').waitFor();
  await page.getByRole('button', {name:'Change avatar',exact:true}).click();
  await page.getByLabel('Avatar 4', {exact:true}).check();
  f.failSave(); await page.getByRole('button', {name:'Update avatar',exact:true}).click();
  await page.waitForFunction(() => document.querySelector('#avatar-status').textContent.includes('Could not confirm'));
  assert.equal(profile.avatar, null);
  assert.equal(await page.locator('#avatar-dialog').evaluate(d => d.open), true);
  await page.locator('#toast.error').waitFor();
  assert.equal(await page.getByLabel('Avatar 4', {exact:true}).isChecked(), true);
  assert.equal(await page.getByRole('button', {name:'Update avatar',exact:true}).isEnabled(), true);
  await page.getByRole('button', {name:'Update avatar',exact:true}).click();
  await page.waitForFunction(() => document.querySelector('#avatar-status').textContent.includes('saved to your account'));
  assert.equal(profile.avatar, 4);
});

async function settingsFixture(t, viewport) {
  const f = await accountFixture(t, viewport);
  const receipts = new Map(), submissions = [];
  let uncertain = false;
  await f.page.route('http://rummy.test/api/username', async route => {
    const input = route.request().postDataJSON();
    if (input.currentPassword !== 'test-password-long') return route.fulfill({status:400,json:{error:'Incorrect username or password.'}});
    f.profile.username = input.username.toLowerCase(); f.room.account = {...f.profile};
    return route.fulfill({json:f.profile});
  });
  await f.page.route('http://rummy.test/api/feedback*', async route => {
    if (route.request().method() === 'GET') {
      const receipt = receipts.get(new URL(route.request().url()).searchParams.get('id'));
      return receipt ? route.fulfill({json:receipt}) : route.fulfill({status:404,json:{error:'Submission not found.'}});
    }
    const input = route.request().postDataJSON(); submissions.push(input);
    if (!receipts.has(input.id)) receipts.set(input.id, {...input,time:Date.now(),status:'received'});
    if (uncertain) { uncertain = false; return route.abort(); }
    return route.fulfill({json:receipts.get(input.id)});
  });
  return {...f,receipts,submissions,uncertainSave:()=>{uncertain=true;}};
}

for (const viewport of [{width:360,height:800},{width:768,height:1024},{width:1920,height:1080}]) {
  test(`next account pages support username, suggestions and confirmation at ${viewport.width}px`, async t => {
    const {page,receipts,profile,errors}=await settingsFixture(t,viewport);
    await openAccount(page); await page.locator('.profile-identity').waitFor();
    await page.locator('[data-account-view="username"]').click();
    await page.getByRole('heading',{name:'Change Username',exact:true}).waitFor();
    // Change Username is a sheet over My Account, which stays open underneath.
    assert.equal(await page.locator('#profile-dialog').evaluate(d => d.open), true);
    await page.locator('#new-username').fill('updated_name');
    await page.locator('#rename-password').fill('wrong-password');
    await page.getByRole('button',{name:'Save username',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#account-page-status').textContent.includes('Incorrect'));
    assert.equal(await page.locator('#new-username').inputValue(),'updated_name');
    assert.equal(await page.locator('#rename-password').inputValue(),'');
    await page.locator('#rename-password').fill('test-password-long');
    await page.getByRole('button',{name:'Save username',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#account-page-status').textContent.includes('Username saved'));
    assert.equal(profile.username,'updated_name');
    assert.equal(await page.locator('#account-pages-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await waitingScreenshot(page,`username-${viewport.width}`);
    await page.locator('#toast.success',{hasText:'Username updated successfully'}).waitFor();
    await page.locator('[data-close="account-pages-dialog"]').click();
    await page.locator('.profile-handle').filter({hasText:'@updated_name'}).waitFor();
    await page.waitForFunction(()=>document.activeElement?.dataset.accountView==='username');
    await page.locator('[data-account-view="feedback"]').click();
    await page.getByRole('heading',{name:'Suggestion Box',exact:true}).waitFor();
    await page.locator('#feedback-category').selectOption('issue');
    await page.locator('#feedback-message').fill('<script>alert(1)</script> Improve the table layout.');
    await waitingScreenshot(page,`suggestion-form-${viewport.width}`);
    await page.getByRole('button',{name:'Submit suggestion',exact:true}).click();
    await page.getByRole('heading',{name:'We heard you!',exact:true}).waitFor();
    assert.equal(receipts.size,1);
    assert.match(await page.locator('.feedback-receipt blockquote').innerText(),/<script>alert\(1\)<\/script>/);
    assert.equal(await page.locator('.feedback-receipt script').count(),0);
    assert.equal(await page.locator('#account-pages-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await waitingScreenshot(page,`suggestion-confirmation-${viewport.width}`);
    await page.locator('[data-feedback-new]').click();
    assert.equal(await page.locator('#feedback-message').inputValue(),'');
    await page.locator('[data-feedback-last]').click();
    await page.getByRole('heading',{name:'We heard you!',exact:true}).waitFor();
    assert.equal(receipts.size,1); assert.deepEqual(errors,[]);
  });
}

test('the Suggestion Box opens from the menu and its thank-you state offers another suggestion or home',async t=>{
  const {page,receipts,errors}=await settingsFixture(t,{width:390,height:844});
  await page.locator('[data-home]').click(); await page.locator('[data-home-menu]').click();
  await page.locator('[data-menu="feedback"]').click();
  await page.getByRole('heading',{name:'We’d love to hear from you!',exact:true}).waitFor();
  assert.equal(await page.locator('#feedback-message').getAttribute('placeholder'),'Write your message here');
  // Opened directly, Back closes the page instead of opening My Account.
  assert.equal(await page.locator('.account-page-back').getAttribute('aria-label'),'Back');
  await page.locator('.account-page-back').click();
  assert.equal(await page.locator('#account-pages-dialog').evaluate(d=>d.open),false);
  assert.equal(await page.locator('#profile-dialog').evaluate(d=>d.open),false);
  await page.locator('[data-home-menu]').click(); await page.locator('[data-menu="feedback"]').click();
  await page.locator('#feedback-message').fill('More table themes, please.');
  await page.getByRole('button',{name:'Submit suggestion',exact:true}).click();
  await page.getByRole('heading',{name:'We heard you!',exact:true}).waitFor();
  assert.equal(receipts.size,1);
  assert.match(await page.locator('.feedback-receipt').innerText(),/More table themes, please\./);
  for (const box of await page.locator('.account-page-actions button').evaluateAll(buttons=>buttons.map(b=>b.getBoundingClientRect().height))) assert.ok(box>=44);
  await page.getByRole('button',{name:'Send another suggestion',exact:true}).click();
  assert.equal(await page.locator('#feedback-message').inputValue(),'');
  await page.locator('[data-feedback-last]').click();
  await page.getByRole('button',{name:'Go to home',exact:true}).click();
  assert.equal(await page.locator('#account-pages-dialog').evaluate(d=>d.open),false);
  await page.locator('.home-page').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
});

test('uncertain suggestion save retains the draft and recovers the same receipt on explicit retry',async t=>{
  const {page,receipts,submissions,uncertainSave}=await settingsFixture(t);
  await openAccount(page); await page.locator('.profile-identity').waitFor();
  await page.locator('[data-account-view="feedback"]').click();
  await page.locator('#feedback-message').fill('A better table layout.');
  uncertainSave(); await page.getByRole('button',{name:'Submit suggestion',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#account-page-status').textContent.includes('Could not confirm'));
  assert.equal(await page.locator('#feedback-message').inputValue(),'A better table layout.');
  await page.waitForFunction(()=>!document.querySelector('#feedback-form button[type="submit"]').disabled);
  await page.getByRole('button',{name:'Submit suggestion',exact:true}).click();
  await page.getByRole('heading',{name:'We heard you!',exact:true}).waitFor();
  assert.equal(receipts.size,1); assert.equal(submissions.length,2); assert.equal(submissions[0].id,submissions[1].id);
});

test('local groups stay scoped to a table and Group appears only for two or more selected cards', async t => {
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844},true);
  assert.equal(await page.locator('.hand-tools button').count(),2);
  for (const action of ['undo-arrangement','clear-selection']) assert.equal(await page.locator(`[data-action="${action}"]`).count(),0);
  await page.locator('[data-card="card-0"]').click(cardTap);
  assert.equal(await page.locator('[data-action="group"]').count(),0);
  for(const id of ['card-1','card-2']) await page.locator(`[data-card="${id}"]`).click(cardTap);
  assert.equal(await page.locator('[data-action="group"]').innerText(),'Group (3)');
  await page.locator('[data-action="group"]').click();
  assert.equal(await page.locator('.ungroup').count(),1);
  assert.equal(await page.locator('.hand-scroll .selected').count(),0);
  await page.locator('[data-switch-table="BBBBBB123456"]').click();
  await page.waitForURL('**/?room=BBBBBB123456');
  assert.equal(await page.locator('.ungroup').count(),0);
  await page.locator(`[data-switch-table="${room.code}"]`).click();
  await page.waitForURL(`**/?room=${room.code}`);
  assert.equal(await page.locator('.ungroup').count(),1);
  // Tapping a selected card again unselects it; there is no separate clear button.
  for(const id of ['card-5','card-6']) await page.locator(`[data-card="${id}"]`).click(cardTap);
  assert.equal(await page.locator('[data-action="group"]').innerText(),'Group (2)');
  await page.locator('[data-card="card-6"]').click(cardTap);
  assert.equal(await page.locator('[data-action="group"]').count(),0);
  await page.locator('[data-card="card-5"]').click(cardTap);
  assert.equal(await page.locator('.hand-scroll .selected').count(),0);
  await page.locator('[data-action="sort"]').click();
  assert.deepEqual(await page.locator('.hand-group').evaluateAll(els=>els.map(el=>el.dataset.group)),['0']);
  await page.locator('[data-draw="stock"]').click();
  await page.locator('[data-card="drawn"]').waitFor();
  assert.deepEqual(requests.map(r=>r.action),['draw']); assert.deepEqual(errors,[]);
});

const groupIds = (page, key) => page.locator(`.hand-scroll [data-group="${key}"] [data-card]`).evaluateAll(els => els.map(el => el.dataset.card));
const center = async locator => { const box = await locator.boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
const pressCard = async (page, id) => { const box = await page.locator(`[data-card="${id}"]`).boundingBox(); await page.mouse.move(box.x + cardTap.position.x, box.y + cardTap.position.y); await page.mouse.down(); };
// A mouse drag starts once the card has moved more than 8px.
const liftCard = async (page, id) => { const box = await page.locator(`[data-card="${id}"]`).boundingBox(); await pressCard(page, id); await page.mouse.move(box.x + cardTap.position.x, box.y + cardTap.position.y - 14, { steps: 2 }); };
const makeGroup = async (page, ids) => { for (const id of ids) await page.locator(`[data-card="${id}"]`).click(cardTap); await page.locator('[data-action="group"]').click(); };

test('dragging a card onto another group moves it', async t => {
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844});
  await makeGroup(page,['card-0','card-1','card-2']); await makeGroup(page,['card-3','card-4']);
  assert.deepEqual(await groupIds(page,'0'),['card-0','card-1','card-2']);
  // Pull the card out of the fan, then carry it to group 1.
  await liftCard(page,'card-0');
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),1);
  assert.equal(await page.locator('body > .drag-ghost').count(),1);
  assert.equal(await page.locator('.new-group-zone').isVisible(),true);
  const target=await center(page.locator('[data-group="1"]'));
  await page.mouse.move(target.x,target.y,{steps:6});
  assert.equal(await page.locator('[data-group="1"].drop-target').count(),1);
  await page.mouse.up();
  assert.deepEqual(await groupIds(page,'0'),['card-1','card-2']);
  // The card lands where the marker was: between the two cards under the pointer.
  assert.deepEqual(await groupIds(page,'1'),['card-3','card-0','card-4']);
  assert.equal(await page.locator('.drag-ghost').count(),0);
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),0);
  assert.equal(await page.locator('.new-group-zone').isVisible(),false);
  assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'),'false');
  assert.match(await page.evaluate(code=>sessionStorage.getItem(`mr-groups-${code}-1`),room.code),/"card-3","card-0","card-4"/);
  // A quick vertical pull starts a drag without waiting; the trailing zone makes a new group.
  await pressCard(page,'card-5');
  const box=await page.locator('[data-card="card-5"]').boundingBox();
  await page.mouse.move(box.x+cardTap.position.x,box.y+cardTap.position.y-30,{steps:3});
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),1);
  const zone=await center(page.locator('.new-group-zone'));
  await page.mouse.move(zone.x,zone.y,{steps:6}); await page.mouse.up();
  assert.deepEqual(await groupIds(page,'2'),['card-5']);
  assert.equal(await page.locator('.ungroup').count(),3);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(requests.length,0); assert.deepEqual(errors,[]);
});

test('a short tap selects, and a sideways mouse pull drags instead of selecting', async t => {
  const {page,requests,errors}=await fixture(t,{width:390,height:844});
  await open(page,'Settings'); await page.getByLabel('Spread out hand cards').check(); await close(page);
  const hand=page.locator('.hand-scroll');
  assert.equal(await hand.evaluate(el=>el.scrollWidth>el.clientWidth),true);
  await page.locator('[data-card="card-0"]').click(cardTap);
  assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),0);
  // A held mouse press without movement is still a tap.
  await pressCard(page,'card-2'); await page.waitForTimeout(300);
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),0);
  await page.mouse.up();
  assert.equal(await page.locator('[data-card="card-2"]').getAttribute('aria-pressed'),'true');
  await page.locator('[data-card="card-2"]').click(cardTap);
  // A sideways pull of more than 8px lifts the card (touch scrolls the hand instead; see the touch tests).
  await pressCard(page,'card-2');
  const box=await page.locator('[data-card="card-2"]').boundingBox();
  await page.mouse.move(box.x+cardTap.position.x+12,box.y+cardTap.position.y+2,{steps:3});
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),1);
  await page.keyboard.press('Escape'); await page.mouse.up();
  assert.equal(await page.locator('.drag-ghost').count(),0);
  assert.equal(await page.locator('[data-card="card-2"]').getAttribute('aria-pressed'),'false');
  assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.ungroup').count(),0);
  assert.equal(requests.length,0); assert.deepEqual(errors,[]);
});

test('a drag lost to a hidden page or a cancelled pointer is aborted and a new drag still works', async t => {
  const {page,requests,errors}=await fixture(t,{width:390,height:844});
  await makeGroup(page,['card-0','card-1','card-2']); await makeGroup(page,['card-3','card-4']);
  const unchanged=async()=>{
    assert.deepEqual(await groupIds(page,'0'),['card-0','card-1','card-2']); assert.deepEqual(await groupIds(page,'1'),['card-3','card-4']);
    assert.equal(await page.locator('.drag-ghost').count(),0); assert.equal(await page.locator('#player-hand-panel.dragging').count(),0);
  };
  // The page is hidden mid-drag; the release never arrives.
  await liftCard(page,'card-0');
  const target=await center(page.locator('[data-group="1"]'));
  await page.mouse.move(target.x,target.y,{steps:6});
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),1);
  await page.evaluate(()=>{ Object.defineProperty(document,'hidden',{configurable:true,get:()=>true}); document.dispatchEvent(new Event('visibilitychange')); });
  await unchanged();
  await page.evaluate(()=>{ delete document.hidden; });
  await page.mouse.up(); await unchanged();
  // A cancelled pointer mid-drag also cleans up.
  await liftCard(page,'card-1');
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),1);
  await page.evaluate(()=>window.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1,pointerType:'mouse',bubbles:true})));
  await unchanged();
  await page.mouse.up(); await unchanged();
  // A drag left over from another pointer is dropped, not completed, when a new pointer starts.
  await liftCard(page,'card-2');
  await page.evaluate(()=>document.querySelector('[data-card="card-5"]').dispatchEvent(new PointerEvent('pointerdown',{pointerId:77,pointerType:'touch',bubbles:true,clientX:1,clientY:1})));
  assert.equal(await page.locator('.drag-ghost').count(),0);
  await page.evaluate(()=>window.dispatchEvent(new PointerEvent('pointercancel',{pointerId:77,pointerType:'touch',bubbles:true})));
  await page.mouse.up(); await unchanged();
  // A fresh drag still starts and completes.
  await page.waitForTimeout(400);
  await liftCard(page,'card-0');
  await page.mouse.move(target.x,target.y,{steps:6}); await page.mouse.up();
  assert.deepEqual(await groupIds(page,'1'),['card-3','card-0','card-4']);
  assert.equal(requests.length,0); assert.deepEqual(errors,[]);
});

for (const [width, height] of [[360, 740], [390, 844], [412, 915], [667, 375], [844, 390]]) {
  test(`hand drag keeps the phone table in view at ${width}x${height}`, async t => {
    const {page,errors}=await fixture(t,{width,height});
    await makeGroup(page,['card-0','card-1','card-2']);
    await liftCard(page,'card-4');
    assert.equal(await page.locator('#player-hand-panel.dragging').count(),1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    for (const selector of ['.deck-area [data-draw="stock"]','.hand-scroll','.new-group-zone','[data-action="discard"]','[data-action="declare"]']) {
      const box=await page.locator(selector).boundingBox();
      assert.ok(box && box.y>=0 && box.y+box.height<=height+1 && box.x>=0 && box.x+box.width<=width+1, `${selector} in view: ${JSON.stringify(box)}`);
    }
    await page.keyboard.press('Escape'); await page.mouse.up();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
  });
}

test('drop outside or on own group leaves arrangement intact', async t => {
  const {page,requests,errors}=await fixture(t,{width:390,height:844});
  await makeGroup(page,['card-0','card-1','card-2']);
  const before=async()=>{assert.deepEqual(await groupIds(page,'0'),['card-0','card-1','card-2']);assert.equal(await groupIds(page,'loose').then(ids=>ids.length),10);};
  // Dropped on the decks.
  await liftCard(page,'card-1');
  const deck=await center(page.locator('.deck-area'));
  await page.mouse.move(deck.x,deck.y,{steps:6}); await page.mouse.up(); await before();
  // Held and released in place: no move, and the release is a slow tap that selects the card.
  await pressCard(page,'card-1'); await page.waitForTimeout(300); await page.mouse.up(); await before();
  assert.equal(await page.locator('[data-card="card-1"]').getAttribute('aria-pressed'),'true');
  // Escape aborts while over another group.
  await liftCard(page,'card-1');
  const loose=await center(page.locator('[data-group="loose"]'));
  await page.mouse.move(loose.x,loose.y,{steps:6}); await page.keyboard.press('Escape');
  assert.equal(await page.locator('.drag-ghost').count(),0);
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),0);
  await page.mouse.up(); await before();
  assert.equal(requests.length,0); assert.deepEqual(errors,[]);
});

test('picked open card explains the restriction before an invalid discard or declaration is sent',async t=>{
  const {page,requests}=await fixture(t,undefined,false,{topDiscard:{id:'drawn',rank:6,suit:'S'}});
  await page.locator('[data-draw="discard"]').click(); await page.locator('[data-card="drawn"]').waitFor();
  await page.locator('[data-card="drawn"]').click(cardTap);
  await page.getByRole('heading',{name:'Choose a different discard',exact:true}).waitFor();
  assert.equal(await page.locator('[data-action="discard"]').isDisabled(),true);
  assert.equal(await page.locator('[data-action="declare"]').isDisabled(),true);
  assert.match(await page.locator('#hand-action-hint').innerText(),/open deck/);
  await page.locator('[data-card="drawn"]').click(cardTap);
  await page.locator('[data-card="card-0"]').click(cardTap);
  assert.equal(await page.locator('[data-action="discard"]').isEnabled(),true);
  await page.locator('[data-action="discard"]').click();
  await page.waitForFunction(()=>document.querySelector('#turn-guide-title').textContent.includes('Friend'));
  assert.deepEqual(requests.map(r=>r.action),['draw','discard']);
});

test('mobile hand position and keyboard focus survive selection and incoming snapshots',async t=>{
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844});
  await open(page,'Settings');await page.getByLabel('Spread out hand cards').check();await close(page);
  await showHand(page);
  const position=await page.locator('.hand-scroll').evaluate(el=>{el.scrollLeft=120;return el.scrollLeft;});
  assert.ok(position>0);
  const visible=await page.locator('.hand-scroll').evaluate(el=>{
    const box=el.getBoundingClientRect();return [...el.querySelectorAll('[data-card]')].find(card=>{const r=card.getBoundingClientRect();return r.left>=box.left+8&&r.right<=box.right-8;}).dataset.card;
  });
  await page.locator(`[data-card="${visible}"]`).click(cardTap);
  assert.ok(Math.abs(await page.locator('.hand-scroll').evaluate(el=>el.scrollLeft)-position)<=1);
  const pageY=await page.evaluate(()=>scrollY);
  room.messages.push({name:'Friend',text:'Still here.',time:Date.now()});room.version++;
  await page.getByText('Still here.',{exact:true}).first().waitFor({state:'attached'});
  assert.ok(Math.abs(await page.locator('.hand-scroll').evaluate(el=>el.scrollLeft)-position)<=1);
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.card),visible);
  assert.ok(Math.abs(await page.evaluate(()=>scrollY)-pageY)<=2);
  assert.equal(requests.length,0); assert.deepEqual(errors,[]);
});

for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1920,height:1080}]){
  test(`turn guide and hand actions remain readable at ${viewport.width}px`,async t=>{
    const f=await fixture(t,viewport,false,{deadline:Date.now()+9000});const {page}=f;
    assert.match(await page.locator('#turn-guide-title').innerText(),/Draw one card/);
    // Your ring in the control bar counts your turn down; the hand footer keeps the same clock for screen readers.
    assert.ok(Number((await page.locator('.control-bar .timer-ring[data-timer="me"]').innerText()).replace('s',''))<=10);
    assert.ok(Number(await page.locator('#turn-progress').getAttribute('value'))<=10);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    f.hold();await page.locator('[data-draw="stock"]').click();
    await page.waitForFunction(()=>document.querySelector('#turn-guide-title').textContent.includes('Sending your action'));
    assert.equal(await page.locator('[data-action="sort"]').isDisabled(),true);
    f.release();await page.locator('[data-card="drawn"]').waitFor();
    await showHand(page);
    await page.locator('[data-card="card-0"]').click(cardTap);
    assert.match(await page.locator('.selection-summary strong').innerText(),/Ace of hearts/);
    await waitingScreenshot(page,`playing-experience-${viewport.width}`);
    f.setOffline(true);await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
    assert.equal(await page.locator('[data-action="discard"]').isDisabled(),true);
    assert.match(await page.locator('#hand-action-hint').innerText(),/fresh snapshot/);
    f.setOffline(false);await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await page.waitForFunction(()=>!document.querySelector('[data-action="discard"]').disabled);
  });
}

test('Joined filters retain table numbers and turn attention opens the right game', async t => {
  const {page,room,rooms,requests,errors}=await fixture(t,{width:390,height:844},true);
  const waiting=rooms.get('BBBBBB123456'); waiting.status='lobby'; waiting.round=0; waiting.hand=[]; waiting.turn=null; waiting.version++;
  await page.locator('[data-home]').click();
  await page.locator('[data-home-tab="joined"]').click();
  await page.waitForFunction(()=>document.querySelector('.home-table-state')?.textContent==='Your turn'&&document.querySelectorAll('.home-table-state')[1]?.textContent==='Waiting for players');
  await page.locator('[data-home-filter="lobby"]').click();
  assert.deepEqual(await page.locator('.home-table h3').allTextContents(),['Table 2']);
  await page.locator('[data-home-filter="finished"]').click();
  await page.getByText('No tables match this filter',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Show all tables',exact:true}).click();
  assert.equal(await page.locator('.home-table').count(),2);
  await page.locator('[data-home-filter="your-turn"]').click();
  assert.deepEqual(await page.locator('.home-table h3').allTextContents(),['Table 1']);
  await waitingScreenshot(page,'joined-turn-filter-mobile');
  await page.locator(`[data-attention-table="${room.code}"]`).click();
  await page.locator('[data-card="card-0"]').waitFor();
  // The control bar's chips: the playing table's ring counts down, the waiting table's stays empty.
  await page.waitForFunction(code=>/^\d+s$/.test(document.querySelector(`[data-table-ring="${code}"]`)?.textContent||''),room.code);
  assert.equal(await page.locator('[data-table-ring="BBBBBB123456"]').textContent(),'');
  assert.equal(requests.length,0); assert.deepEqual(errors,[]);
});

test('new chat messages respect reading position and count peers with the same name',async t=>{
  const messages=Array.from({length:30},(_,i)=>({id:`baseline-${i}`,playerId:'other',name:'Me',text:`History ${i}`,time:Date.now()+i}));
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844},false,{messages});
  await open(page,'Chat');
  await page.locator('#dialog-messages').evaluate(el=>{el.scrollTop=0;el.dispatchEvent(new Event('scroll'));});
  await page.locator('#dialog-chat-input').fill('Keep this draft');
  await page.locator('#dialog-chat-input').evaluate(el=>el.setSelectionRange(2,7));
  room.messages.push({id:'peer-update',playerId:'other',name:'Me',text:'New peer message',time:Date.now()});room.version++;
  await page.locator('#dialog-messages').getByText('New peer message',{exact:true}).waitFor({state:'attached'});
  assert.equal(await page.locator('#dialog-messages').evaluate(el=>el.scrollTop),0);
  assert.deepEqual(await page.locator('#dialog-chat-input').evaluate(el=>[el.selectionStart,el.selectionEnd]),[2,7]);
  assert.equal(await page.locator('#chat-unread-count').textContent(),'1');
  await page.locator('#dialog-chat-latest').click();
  await page.waitForFunction(()=>document.querySelector('#chat-unread-count').hidden);
  assert.equal(await page.locator('#dialog-messages').evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop<2),true);
  assert.equal(await page.locator('#dialog-chat-input').inputValue(),'Keep this draft');
  await waitingScreenshot(page,'chat-latest-mobile');
  assert.equal(requests.length,0);assert.deepEqual(errors,[]);
});

test('sidebar chat keeps its draft selection and older history through an update',async t=>{
  const messages=Array.from({length:30},(_,i)=>({id:`sidebar-${i}`,playerId:'other',name:'Friend',text:`Sidebar history ${i}`,time:Date.now()+i}));
  // The sidebar shows in the waiting room; during play every size opens chat from the Chat tab instead.
  const {page,room,errors}=await fixture(t,{width:768,height:1024},false,{messages,status:'lobby',round:0,hand:[]});
  await page.locator('#chat-input').fill('Keep selected words');
  await page.locator('#chat-input').evaluate(el=>el.setSelectionRange(5,13));
  await page.locator('#messages').evaluate(el=>{el.scrollTop=0;el.dispatchEvent(new Event('scroll'));});
  room.messages.push({id:'sidebar-new',playerId:'other',name:'Friend',text:'Sidebar new message',time:Date.now()});room.version++;
  await page.locator('#messages').getByText('Sidebar new message',{exact:true}).waitFor({state:'attached'});
  assert.equal(await page.locator('#messages').evaluate(el=>el.scrollTop),0);
  assert.deepEqual(await page.locator('#chat-input').evaluate(el=>[el.selectionStart,el.selectionEnd]),[5,13]);
  await page.locator('#sidebar-chat-latest').click();
  assert.equal(await page.locator('#messages').evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop<2),true);
  assert.equal(await page.locator('#chat-input').inputValue(),'Keep selected words');assert.deepEqual(errors,[]);
});

for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1920,height:1080}]){
  test(`Round Results explain personal penalties and allow a rematch at ${viewport.width}px`,async t=>{
    const result={winner:'me',winnerName:'Me',reason:'declaration',groups:[],scores:[{id:'me',name:'Me',penalty:0,total:15,hand:[]},{id:'other',name:'Friend',penalty:40,total:50,hand:[]}],pointsAward:{eligible:true,winner:'me',amount:100}};
    const {page,requests,errors}=await fixture(t,viewport,false,{status:'finished',result});
    await page.getByRole('region',{name:'Your round summary',exact:true}).waitFor();
    assert.match(await page.locator('.personal-round').innerText(),/You won this round/);
    assert.match(await page.locator('.personal-round').innerText(),/Play points won\s*\+100/);
    assert.match(await page.locator('.win-points').innerText(),/Me collects \+100 play points/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await waitingScreenshot(page,`round-results-${viewport.width}`);
    await page.locator('[data-review-round]').click();
    await page.getByRole('dialog',{name:'Table standings',exact:true}).waitFor();await close(page);
    await page.locator('[data-results-home]').click();await page.locator('.home-page').waitFor();
    await page.locator('[data-home-filter="finished"]').click();
    await page.locator('[data-switch-table="ABCDEF123456"]').click();
    // Hand cards stay visible after a finished round, so wait for the results to clear instead.
    await page.locator('[data-action="start"]').click();await page.locator('.personal-round').waitFor({state:'detached'});
    await page.locator('[data-card="card-0"]').waitFor();
    assert.equal(await page.locator('.personal-round').count(),0);
    assert.deepEqual(requests.map(r=>r.action),['start']);assert.deepEqual(errors,[]);
  });
}

for (const viewport of [{width:320,height:640},{width:390,height:844},{width:1280,height:800}]) {
  test(`Game Details cards show ranks, the winner, dropped strips and public cards at ${viewport.width}px`, async t => {
    const hand = ids => ids.map(([id, rank, suit]) => ({ id, rank, suit }));
    const result = { winner:'me', winnerName:'Me', reason:'declaration', groups:[{type:'pure',ids:['a','b','c']}], pointsAward:{eligible:true,winner:'me',amount:100},
      scores:[{id:'me',name:'Me',penalty:0,total:15,dropped:false,hand:hand([['a',3,'H'],['b',4,'H'],['c',5,'H']])},{id:'other',name:'Friend',penalty:20,total:50,dropped:true,hand:hand([['x',9,'S'],['y',2,'D']])}] };
    const {page,errors}=await fixture(t,viewport,false,{status:'finished',result});
    await page.locator('.game-details').waitFor();
    const players = page.locator('.game-player');
    assert.equal(await players.count(), 2);
    assert.match(await players.nth(0).innerText(), /^1\.\s*Me/);
    assert.equal(await players.nth(0).locator('[aria-label="Round winner"]').count(), 1);
    assert.equal(await players.nth(1).locator('.game-player-dropped').innerText(), 'Dropped');
    assert.equal(await players.nth(0).locator('.mini-card').count(), 3);
    assert.equal(await players.nth(1).locator('.mini-card').count(), 2);
    // Only the finished result's hands are shown: the live hand fixture (13 hearts) never appears here.
    assert.equal(await page.locator('.game-details .mini-card').count(), 5 + 1, 'five result cards plus the joker');
    assert.equal(await page.locator('.game-details-bar .game-joker-label').innerText().then(text => text.toUpperCase()), 'JOKER');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), true);
    const strip = await players.nth(1).locator('.game-player-dropped').boundingBox(), card = await players.nth(1).boundingBox();
    assert.ok(Math.abs(strip.y + strip.height - (card.y + card.height)) < 2, 'the dropped strip sits on the card edge');
    assert.deepEqual(errors,[]);
  });
}

test('Round Results show the credited award and explain a practice round that paid nothing',async t=>{
  const scores=[{id:'me',name:'Me',penalty:0,total:0,hand:[]},{id:'bot-1',name:'Bot 1',penalty:40,total:40,hand:[]}];
  const {page,errors}=await fixture(t,{width:390,height:844},false,{status:'finished',players:[{id:'me',name:'Me',total:0,turns:0,count:13},{id:'bot-1',name:'Bot 1',bot:true,total:40,count:13}],
    result:{winner:'me',winnerName:'Me',reason:'last-player',groups:[],scores,pointsAward:{eligible:false,winner:'me',amount:0}}});
  await page.locator('.win-points').waitFor();
  assert.match(await page.locator('.win-points').innerText(),/Practice round: no play points/);
  assert.match(await page.locator('.personal-round').innerText(),/Your play points\s*No change/);
  assert.equal(await page.locator('.personal-round').innerText().then(text=>/Play points won/.test(text)),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
});

for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1920,height:1080}]){
  test(`Learn Rummy topics and practice preserve the live hand at ${viewport.width}px`,async t=>{
    const {page,requests,errors}=await fixture(t,viewport);
    await page.locator('[data-card="card-0"]').click(cardTap);
    await open(page,'Learn rummy');
    await page.locator('[data-tutorial-topic="3"]').click();
    assert.equal(await page.locator('#tutorial-progress').textContent(),'Step 4 of 6');
    assert.match(await page.locator('#tutorial-live-note').textContent(),/timers keep running/);
    await page.locator('[data-tutorial-answer="1"]').click();
    assert.match(await page.locator('#tutorial-practice-feedback').textContent(),/Try another answer/);
    await page.locator('[data-tutorial-answer="0"]').click();
    assert.match(await page.locator('#tutorial-practice-feedback').textContent(),/Correct/);
    await page.locator('[data-tutorial-topic="1"]').click();
    await page.locator('[data-tutorial-topic="3"]').click();
    assert.equal(await page.locator('[data-tutorial-answer="0"]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#tutorial-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await waitingScreenshot(page,`learn-topics-${viewport.width}`);
    await page.getByRole('button',{name:'Close tutorial',exact:true}).click();
    assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'),'true');
    assert.equal(requests.length,0);assert.deepEqual(errors,[]);
  });

  test(`Last Deal browses settled rounds without jumping on new results at ${viewport.width}px`,async t=>{
    const deal=round=>({round,winner:`Winner ${round}`,scores:[{name:'Same',penalty:0,total:round*10},{name:'Same',penalty:40,total:round*20}]});
    const {page,room,requests,errors}=await fixture(t,viewport,false,{history:[deal(3),deal(2),deal(1)]});
    await open(page,'Settings');await page.locator('[data-settings-panel="lastDeal"]').click();
    assert.equal(await page.locator('#last-deal-round').inputValue(),'3');
    assert.equal(await page.locator('#last-deal-newer').isDisabled(),true);
    await page.locator('#last-deal-older').click();
    assert.equal(await page.locator('#last-deal-round').inputValue(),'2');
    room.history.unshift(deal(4));room.version++;
    await page.getByText('2 newer completed rounds are available.',{exact:false}).waitFor();
    assert.equal(await page.locator('#last-deal-round').inputValue(),'2');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'last-deal-round');
    assert.match(await page.locator('.last-deal-summary').textContent(),/Winner 2/);
    assert.equal(await page.locator('#game-dialog .card').count(),0);
    await page.locator('#last-deal-round').selectOption('1');
    assert.equal(await page.locator('#last-deal-older').isDisabled(),true);
    await page.locator('#last-deal-latest').click();
    assert.equal(await page.locator('#last-deal-round').inputValue(),'4');
    assert.equal(await page.locator('#game-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await waitingScreenshot(page,`last-deal-browser-${viewport.width}`);
    await page.locator('#last-deal-return').click();
    assert.equal(await page.locator('#game-dialog').evaluate(el=>el.open),false);
    assert.equal(requests.length,0);assert.deepEqual(errors,[]);
  });
}

test('declaration recovery updates turn context and returns focus to the real hand',async t=>{
  const f=await fixture(t,{width:390,height:844});const {page,room,requests,errors}=f;
  await page.locator('[data-draw="stock"]').click();await page.locator('[data-card="drawn"]').click(cardTap);
  await page.locator('[data-action="declare"]').click();await page.locator('#confirm-yes').click();
  await page.locator('#declaration-turn-status').waitFor();
  assert.match(await page.locator('#declaration-turn-status').textContent(),/Selected:/);
  assert.equal(await page.locator('[data-declaration-clock]').isVisible(),true);
  f.setOffline(true);await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
  assert.match(await page.locator('#declaration-turn-status').textContent(),/fresh snapshot/);
  assert.equal(await page.locator('#declaration-arrange').isDisabled(),true);
  f.setOffline(false);await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await page.waitForFunction(()=>!document.querySelector('#declaration-arrange').disabled);
  await page.locator('#declaration-guide').click();
  await page.getByRole('dialog',{name:'Best Possible Declaration',exact:true}).waitFor();
  room.turn='other';room.phase='draw';room.hand=room.hand.filter(c=>c.id!=='drawn');room.version++;
  await page.waitForFunction(()=>document.querySelector('#declaration-turn-status').textContent.includes('another player'));
  assert.equal(await page.locator('[data-declaration-clock]').count(),0);
  await page.locator('#declaration-guide-back').click();
  room.status='finished';room.version++;
  await page.waitForFunction(()=>document.querySelector('#declaration-turn-status').textContent.includes('not active'));
  assert.equal(await page.locator('#declaration-arrange').isDisabled(),true);
  assert.doesNotMatch(await page.locator('#game-dialog').innerText(),/Your turn is still active/);
  await waitingScreenshot(page,'declaration-live-context-mobile');
  await page.locator('#declaration-review').click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'player-hand-title');
  assert.equal(await page.locator('.hand-scroll [data-card]').count(),13);
  assert.deepEqual(requests.map(r=>r.action),['draw','declare']);assert.deepEqual(errors,[]);
});

test('Last Deal resets to the selected table history and falls back when a round expires',async t=>{
  const deal=(round,winner)=>({round,winner,scores:[{name:winner,penalty:0,total:10}]});
  const {page,room,rooms,requests,errors}=await fixture(t,undefined,true,{history:[deal(2,'First table'),deal(1,'Old winner')]});
  rooms.get('BBBBBB123456').history=[deal(7,'Second table')];
  await open(page,'Settings');await page.locator('[data-settings-panel="lastDeal"]').click();
  await page.locator('#last-deal-round').selectOption('1');
  room.history=[deal(3,'Newest'),deal(2,'First table')];room.version++;
  await page.waitForFunction(()=>document.querySelector('#last-deal-round').value==='3');
  await close(page);await page.locator('[data-switch-table="BBBBBB123456"]').click();
  await page.waitForURL('**/?room=BBBBBB123456');
  await open(page,'Settings');await page.locator('[data-settings-panel="lastDeal"]').click();
  assert.equal(await page.locator('#last-deal-round').inputValue(),'7');
  assert.equal(await page.locator('#last-deal-round option').count(),1);
  assert.match(await page.locator('.last-deal-summary').textContent(),/Second table/);
  assert.equal(requests.length,0);assert.deepEqual(errors,[]);
});

async function authFixture(t,viewport={width:390,height:844}) {
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});t.after(()=>browser.close());
  const page=await browser.newPage({viewport});const errors=[],requests=[];page.on('pageerror',error=>errors.push(error.message));
  let account=null,allow=false,hold=false,release;
  await page.route('http://rummy.test/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/api/session')return route.fulfill({json:{csrf:'test',rooms:[],account}});
    if(path==='/api/tables')return route.fulfill({json:{tables:[],tableLimit:3,serverTime:Date.now(),active:null}});
    if(['/api/register','/api/login'].includes(path)){
      requests.push({path,data:route.request().postDataJSON()});
      if(hold)await new Promise(resolve=>{release=resolve;});
      if(!allow)return route.fulfill({status:400,json:{error:path==='/api/login'?'Incorrect username or password.':'That username is taken. Choose another.'}});
      account={name:'Player',username:'player_test',points:10000};return route.fulfill({json:{csrf:'test',rooms:[],account}});
    }
    if(path.startsWith('/api/'))return route.fulfill({status:404,json:{error:'Not found.'}});
    const file=path==='/'?'index.html':path.slice(1);
    try{return route.fulfill({body:await readFile(resolve('public',file)),contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.png')?'image/png':'text/html'});}catch{return route.fulfill({status:404});}
  });
  await page.goto('http://rummy.test/');await page.locator('#auth-form').waitFor();
  return {page,requests,errors,allow:()=>{allow=true;},hold:()=>{hold=true;},release:()=>{hold=false;release?.();}};
}

for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1920,height:1080}]){
  test(`Create Account validates confirmation and clears secrets after signup at ${viewport.width}px`,async t=>{
    const f=await authFixture(t,viewport);const {page,requests,errors}=f;
    await page.locator('#account-name').fill('Player');await page.locator('#account-username').fill('player_test');
    await page.locator('#account-password').fill('safe-password-123');await page.locator('#account-confirm').fill('wrong-password-123');
    await page.locator('#auth-form [type="submit"]').click();
    assert.match(await page.locator('#auth-error').textContent(),/do not match/);assert.equal(requests.length,0);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'account-confirm');
    await page.locator('[data-password-toggle="account-password"]').click();
    assert.equal(await page.locator('#account-password').getAttribute('type'),'text');
    await page.locator('#account-confirm').fill('safe-password-123');
    assert.match(await page.locator('#account-password-match').textContent(),/Passwords match/);
    await waitingScreenshot(page,`create-account-${viewport.width}`);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    f.allow();await page.locator('#auth-form [type="submit"]').click();await page.locator('.home-page').waitFor();
    assert.equal(requests.length,1);assert.equal(requests[0].path,'/api/register');assert.equal('confirmPassword' in requests[0].data,false);
    assert.equal(await page.locator('#account-password').count(),0);
    assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('safe-password-123')),false);assert.deepEqual(errors,[]);
  });
}

test('account tabs use arrows, keep identity and clear passwords before sign in',async t=>{
  const f=await authFixture(t);const {page,requests,errors}=f;
  await page.locator('#account-name').fill('My name');await page.locator('#account-username').fill('player_test');await page.locator('#account-password').fill('safe-password-123');
  await page.locator('[data-auth-mode="register"]').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('[data-auth-mode="login"]').getAttribute('aria-selected'),'true');
  assert.equal(await page.locator('#account-username').inputValue(),'player_test');assert.equal(await page.locator('#account-password').inputValue(),'');
  await page.keyboard.press('Home');assert.equal(await page.locator('#account-name').inputValue(),'My name');
  await page.keyboard.press('End');await page.locator('#account-password').fill('safe-password-123');
  const pendingLogin=page.waitForRequest('**/api/login');
  f.hold();await page.locator('#auth-form [type="submit"]').click();await pendingLogin;
  await page.waitForFunction(()=>document.querySelector('#auth-form').getAttribute('aria-busy')==='true');
  assert.equal(await page.locator('[data-auth-mode="register"]').isDisabled(),true);assert.equal(await page.locator('#account-password').isDisabled(),true);
  assert.equal(requests.length,1);f.release();
  await page.waitForFunction(()=>document.querySelector('#auth-error').textContent.includes('Incorrect username'));
  assert.equal(await page.locator('#account-password').inputValue(),'safe-password-123');assert.equal(await page.locator('#account-password').getAttribute('type'),'password');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'auth-error');
  await waitingScreenshot(page,'sign-in-inline-error-mobile');
  f.allow();await page.locator('#auth-form [type="submit"]').click();await page.locator('.home-page').waitFor();
  assert.deepEqual(requests.map(request=>request.path),['/api/login','/api/login']);assert.deepEqual(errors,[]);
});

test('Join Friends accepts full invite links and rejects unrelated links before sending',async t=>{
  const {page,rooms,errors}=await fixture(t,{width:390,height:844});const joins=[];
  page.on('request',request=>{if(new URL(request.url()).pathname==='/api/join')joins.push(request.postDataJSON());});
  await page.locator('[data-add-table]').click();await page.locator('[data-table-mode="join"]').click();
  await page.locator('#new-table-code').fill('https://other.test/?room=DDDDDD123456');await page.locator('#table-entry-submit').click();
  assert.equal(joins.length,0);assert.match(await page.locator('#table-entry-error').textContent(),/from this site/);
  await page.locator('#new-table-code').fill('http://rummy.test/?room=dddddd123456');await page.locator('#new-table-password').fill('wrong');
  await page.locator('#table-entry-submit').click();await page.waitForFunction(()=>document.querySelector('#table-entry-error').textContent.includes('Incorrect'));
  assert.equal(await page.locator('#new-table-code').inputValue(),'DDDDDD123456');assert.equal(rooms.size,1);
  await waitingScreenshot(page,'join-friends-inline-error-mobile');
  await page.locator('#new-table-password').fill('friends');await page.locator('#table-entry-submit').click();await page.waitForURL('**/?room=DDDDDD123456');
  assert.equal(joins.length,2);assert.equal(joins[1].code,'DDDDDD123456');assert.equal('accessKey' in joins[1],false);
  assert.equal(await page.locator('#new-table-password').inputValue(),'');assert.equal(rooms.size,2);assert.deepEqual(errors,[]);
});

for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1920,height:1080}]){
  test(`Create Table explains access and clears closed passwords at ${viewport.width}px`,async t=>{
    const {page,errors}=await fixture(t,viewport);
    await page.locator('[data-add-table]').click();
    assert.match(await page.locator('#table-setup-access').textContent(),/Anyone with the link/);
    await page.locator('#new-table-password').fill('room-secret');
    assert.match(await page.locator('#table-setup-access').textContent(),/Password-protected/);
    await page.locator('#table-password-toggle').click();assert.equal(await page.locator('#new-table-password').getAttribute('type'),'text');
    assert.equal(await page.locator('#tables-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await waitingScreenshot(page,`create-table-access-${viewport.width}`);
    await page.getByRole('button',{name:'Close add table',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#new-table-password').value==='');
    await page.locator('[data-add-table]').click();assert.equal(await page.locator('#new-table-password').getAttribute('type'),'password');
    await page.locator('[data-table-mode="join"]').click();assert.equal(await page.locator('#table-setup-summary').isVisible(),false);
    await page.locator('[data-table-mode="create"]').click();assert.equal(await page.locator('#table-setup-summary').isVisible(),true);
    assert.deepEqual(errors,[]);
  });
}

test('Invite Friends confirms real clipboard writes and selects the correct fallback text',async t=>{
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844},false,{hasPassword:true});
  await page.evaluate(()=>{window.copied=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied.push(text);}}});});
  await open(page, 'Invite friends');
  assert.match(await page.locator('#invite-access-note').textContent(),/Send the room password separately/);
  await page.locator('#copy-invite').click();await page.waitForFunction(()=>document.querySelector('#invite-status').textContent.includes('link copied'));
  await page.locator('#copy-invite-code').click();await page.waitForFunction(()=>document.querySelector('#invite-status').textContent.includes('code copied'));
  assert.deepEqual(await page.evaluate(()=>window.copied),[`http://rummy.test/?room=${room.code}`,room.code]);
  await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw new Error('Clipboard denied');};});
  await page.locator('#copy-invite-code').click();await page.waitForFunction(()=>document.querySelector('#invite-status').textContent.includes('Automatic copy is unavailable'));
  assert.equal(await page.evaluate(()=>document.activeElement.id),'invite-code-value');
  assert.deepEqual(await page.locator('#invite-code-value').evaluate(el=>[el.selectionStart,el.selectionEnd]),[0,12]);
  assert.equal(await page.locator('#invite-url').inputValue(),`http://rummy.test/?room=${room.code}`);
  room.players.push({id:'third',name:'Third',count:0,total:0});room.version++;
  await page.waitForFunction(()=>document.querySelector('#invite-seat-summary').textContent.includes('3 open seats'));
  await waitingScreenshot(page,'invite-copy-fallback-mobile');assert.equal(requests.length,0);assert.deepEqual(errors,[]);
});

test('Drop and leave confirmations stop when the round conditions change',async t=>{
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844});
  await page.locator('[data-action="drop"]').click();
  assert.match(await page.locator('#confirm-details').textContent(),/20 penalty points/);
  room.messages.push({id:'chat-only',name:'Friend',text:'Still here',time:Date.now()});room.version++;
  await page.locator('#messages').getByText('Still here',{exact:true}).waitFor({state:'attached'});
  assert.equal(await page.locator('#confirm-yes').isEnabled(),true);
  room.players[0].turns=1;room.version++;
  await page.waitForFunction(()=>document.querySelector('#confirm-yes').disabled);
  assert.match(await page.locator('#confirm-status').textContent(),/drop conditions changed/);
  await waitingScreenshot(page,'drop-stale-confirmation-mobile');
  await page.getByRole('button',{name:'Cancel',exact:true}).last().click();
  room.status='lobby';room.round=0;room.hand=[];room.version++;
  await page.locator('.waiting-page').waitFor();await page.locator('[data-action="leave"]').click();
  assert.match(await page.locator('#confirm-details').textContent(),/other joined tables remain/);
  room.status='playing';room.round=1;room.hand=Array.from({length:13},(_,i)=>({id:`next-${i}`,rank:i+1,suit:'H'}));room.version++;
  await page.waitForFunction(()=>document.querySelector('#confirm-yes').disabled);
  assert.equal(requests.length,0);assert.deepEqual(errors,[]);
});

test('Declaration confirmation cannot submit a changed hand',async t=>{
  const {page,room,requests,errors}=await fixture(t);
  await page.locator('[data-draw="stock"]').click();await page.locator('[data-card="drawn"]').click(cardTap);
  await page.locator('[data-action="declare"]').click();
  room.hand=room.hand.filter(card=>card.id!=='drawn');room.phase='draw';room.turn='other';room.version++;
  await page.waitForFunction(()=>document.querySelector('#confirm-yes').disabled);
  assert.match(await page.locator('#confirm-status').textContent(),/turn or cards changed/);
  assert.deepEqual(requests.map(request=>request.action),['draw']);assert.deepEqual(errors,[]);
});

for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1920,height:1080}]){
  test(`View Cards filters preserve groups and selection at ${viewport.width}px`,async t=>{
    const {page,room,requests,errors}=await fixture(t,viewport);
    room.hand.push({id:'printed',rank:0,suit:'J'});room.version++;
    await page.locator('[data-card="printed"]').waitFor();
    for(const id of ['card-0','card-1','card-2'])await page.locator(`[data-card="${id}"]`).click(cardTap);
    await page.locator('[data-action="group"]').click();await page.locator('[data-card="card-0"]').click(cardTap);
    await open(page,'View cards');await page.locator('#hand-filter-jokers').click();
    assert.equal(await page.locator('#game-dialog .card').count(),2);
    await page.locator('#hand-filter-S').click();await page.getByText('No cards match this filter. Choose All to see your hand.',{exact:true}).waitFor();
    await page.locator('#hand-filter-H').click();assert.equal(await page.locator('#game-dialog .card').count(),13);
    await page.locator('#hand-filter-jokers').click();
    room.hand=room.hand.filter(card=>card.id!=='card-4');room.version++;
    await page.waitForFunction(()=>document.querySelector('#hand-filter-summary').textContent.includes('Showing 1 of 13'));
    assert.equal(await page.locator('#hand-filter-jokers').getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'hand-filter-jokers');
    assert.equal(await page.locator('#game-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await waitingScreenshot(page,`hand-joker-filter-${viewport.width}`);
    await page.locator('#hand-view-back').click();
    assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('.ungroup').count(),1);
    assert.equal(requests.length,0);assert.deepEqual(errors,[]);
  });
}

test('Table Information topic focus survives incoming snapshots without showing cards',async t=>{
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844});
  await open(page,'Table info');await page.locator('#info-jump-jokers').click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'info-jokers-title');
  room.messages.push({id:'info-update',name:'Friend',text:'Info remains open',time:Date.now()});room.version++;
  await page.locator('#messages').getByText('Info remains open',{exact:true}).waitFor({state:'attached'});
  assert.equal(await page.evaluate(()=>document.activeElement.id),'info-jokers-title');
  assert.equal(await page.locator('#game-dialog .card').count(),0);
  await page.locator('#info-jump-details').click();assert.equal(await page.evaluate(()=>document.activeElement.id),'info-facts-heading');
  await waitingScreenshot(page,'information-topic-navigation-mobile');
  assert.equal(requests.length,0);assert.deepEqual(errors,[]);
});

test('Offline Recovery keeps the room code and waits for a deliberate return',async t=>{
  const {page,errors}=await fixture(t,{width:390,height:844});
  await page.goto('http://rummy.test/offline.html?room=abcdef123456&next=https://other.test');
  await page.getByRole('heading',{name:'Reconnect to your game.',exact:true}).waitFor();
  assert.equal(await page.locator('#offline-return').getAttribute('href'),'/?room=ABCDEF123456');
  const url=page.url();
  await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:false});window.dispatchEvent(new Event('offline'));});
  assert.match(await page.locator('#offline-status').textContent(),/no network connection/);
  await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:true});window.dispatchEvent(new Event('online'));});
  assert.match(await page.locator('#offline-status').textContent(),/reports a network connection/);assert.equal(page.url(),url);
  assert.match(await page.locator('.offline-round-note').textContent(),/seat may have changed or expired/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await waitingScreenshot(page,'offline-recovery-mobile');
  await page.locator('#offline-return').click();await page.locator('#connection').waitFor();
  assert.deepEqual(errors,[]);
});

for(const viewport of [{width:320,height:760},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1440,height:1000}]){
  test(`shared design keeps utility dialogs consistent at ${viewport.width}px`,async t=>{
    const {page,requests,errors}=await fixture(t,viewport);
    const expected=await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--ui-surface').trim());assert.equal(expected,'#ffffff');
    for(const name of ['Settings','Table info','Standings','View cards','Chat']){
      await open(page,name);
      const metrics=await page.locator('#game-dialog').evaluate(dialog=>{
        const style=getComputedStyle(dialog),title=getComputedStyle(dialog.querySelector('#game-panel-title')),close=dialog.querySelector('.dialog-head [data-close]').getBoundingClientRect();
        return {background:style.backgroundColor,text:title.color,titleImage:title.backgroundImage,width:close.width,height:close.height,overflow:dialog.scrollWidth>dialog.clientWidth};
      });
      assert.equal(metrics.background,'rgb(255, 255, 255)');assert.equal(metrics.text,'rgb(14, 47, 53)');assert.equal(metrics.titleImage,'none');assert.equal(metrics.width,44);assert.equal(metrics.height,44);assert.equal(metrics.overflow,false);
      assert.equal(await page.getByRole('button',{name:'Close table panel',exact:true}).textContent(),'×');
      await waitingScreenshot(page,`consistent-${name.toLowerCase().replaceAll(' ','-')}-${viewport.width}`);
      await close(page);
    }
    await page.locator('[data-home]').click();assert.equal(await page.evaluate(()=>document.activeElement.tagName),'H1');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.equal(requests.length,0);assert.deepEqual(errors,[]);
  });
}

// Figma landscape table (frame 11:75402): SHOW HERE, player pills, header and side buttons.
const figmaPlayers = () => [waitingPlayer('me', 'Me', { count: 13, total: 98 }), waitingPlayer('other', 'Friend', { count: 13, total: 50 }),
  waitingPlayer('third', 'Away friend', { count: 13, total: 58, presence: 'away' }), waitingPlayer('fourth', 'Dropped friend', { count: 0, dropped: true, total: 66, penalty: 20 }),
  waitingPlayer('fifth', 'Practice bot', { count: 13, bot: true, total: 74 }), waitingPlayer('sixth', 'LongPlayerNameWithNoSpaces', { count: 13, total: 82 })];

test('show zone is inert until you can declare', async t => {
  const { page, requests, errors } = await fixture(t, { width: 1280, height: 720 });
  const zone = page.locator('.show-zone[data-action="show"]');
  assert.equal(await zone.getAttribute('aria-disabled'), 'true');
  assert.match(await zone.getAttribute('title'), /Draw a card/);
  // aria-disabled keeps it focusable and tappable (Playwright treats it as disabled, so force the tap); it explains instead of acting.
  await zone.click({ force: true });
  assert.match(await page.locator('#toast').innerText(), /Draw a card before you show/);
  await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
  assert.match(await zone.getAttribute('title'), /Select one card/);
  await zone.click({ force: true });
  assert.equal(await page.locator('#confirm-dialog').evaluate(d => d.open), false);
  assert.deepEqual(requests.map(r => r.action), ['draw']); assert.deepEqual(errors, []);
});

test('tapping SHOW HERE with a selected card after drawing sends declare', async t => {
  const { page, requests, errors } = await fixture(t, { width: 1280, height: 720 });
  await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
  await page.locator('[data-card="drawn"]').click(cardTap);
  const zone = page.locator('.show-zone[data-action="show"]');
  assert.equal(await zone.getAttribute('aria-disabled'), null);
  await zone.click(); await page.locator('#confirm-yes').click();
  await page.locator('#game-dialog[open]').waitFor();
  const declare = requests.find(r => r.action === 'declare');
  assert.equal(declare.action, 'declare'); assert.equal(declare.cardId, 'drawn');
  // The fixture rejects every declaration: your pill shows the bubble.
  await page.locator('.player-pill[data-player-seat="me"] .pill-bubble').waitFor({ state: 'attached' });
  assert.match(await page.locator('.player-pill[data-player-seat="me"] .pill-bubble').textContent(), /Wrong declare/);
  assert.deepEqual(errors, []);
});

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
      // The decks, View cards and SHOW HERE share one centre row.
      const stock = await page.locator('.deck-area [data-draw="stock"]').boundingBox(), zone = await page.locator('.show-zone').boundingBox();
      assert.ok(Math.abs((stock.y + stock.height / 2) - (zone.y + zone.height / 2)) < 30, 'SHOW HERE beside the decks');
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
    assert.deepEqual(await bar.locator('.bar-actions .button').evaluateAll(els => els.map(el => el.dataset.action)), ['drop', 'discard', 'declare']);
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
  // Leaving waits for the round to end, as before; nothing is sent.
  await openSettingsTool(page, 'Leave table');
  await page.locator('#toast', { hasText: 'Leave after the round ends' }).waitFor();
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

// Headless Chrome never really goes full screen, so record the calls and play the browser's part.
const screenStub = ({ reject = '', stored = null } = {}) => {
  window.screenCalls = [];
  let element = null;
  const refused = () => Promise.reject(new TypeError('Not allowed'));
  if (stored) localStorage.setItem('mr-fullscreen', stored);
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => element });
  Element.prototype.requestFullscreen = function () {
    window.screenCalls.push('fullscreen');
    if (reject === 'fullscreen') return refused();
    element = this; return Promise.resolve();
  };
  Document.prototype.exitFullscreen = () => { window.screenCalls.push('exit'); element = null; return Promise.resolve(); };
  window.leaveFullscreen = () => { element = null; };
  screen.orientation.lock = orientation => { window.screenCalls.push(`lock:${orientation}`); return reject === 'lock' ? refused() : Promise.resolve(); };
  screen.orientation.unlock = () => { window.screenCalls.push('unlock'); };
};
const screenCalls = page => page.evaluate(() => window.screenCalls);
const requested = ['fullscreen', 'lock:landscape'];
const lobby = () => ({ status: 'lobby', round: 0, hand: [], players: [waitingPlayer('me', 'Me'), waitingPlayer('other', 'Friend')] });
const phone = { width: 390, height: 844 };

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

// --- Final review fixes ---
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
// A control takes taps 21px from its centre in every direction (a 44px target), and nothing else steals them.
const hitMisses = locator => locator.evaluate(el => { const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
  return [[x - 21, y], [x + 21, y], [x, y - 21], [x, y + 21]].filter(([px, py]) => !el.contains(document.elementFromPoint(px, py))).map(p => p.map(Math.round).join(',')); });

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

const dragTo = async (page, id, target) => {
  await liftCard(page, id);
  const point = await center(target); await page.mouse.move(point.x, point.y, { steps: 6 });
};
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
// Voice chat: one Chrome with fake media; each page is a seated player. The route mocks share an
// in-memory relay that mirrors server/voice.php (roster, queued signals acknowledged by voiceAck).
const voiceShot = async (page, name) => {
  if (!process.env.UI_SCREENSHOT_DIR) return;
  await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `${name}.png`) });
};
async function voiceTable(t, { ids = ['alice', 'bob'], viewport = { width: 1280, height: 900 }, roster = [], status = 'playing', second = false, slowLeave = false, busySignals = 0, iceTtl } = {}) {
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--unsafely-treat-insecure-origin-as-secure=http://rummy.test'] });
  t.after(() => browser.close());
  const code = 'ABCDEF123456', codes = second ? [code, 'BBBBBB123456'] : [code];
  const hand = Array.from({ length: 13 }, (_, i) => ({ id: `card-${i}`, rank: i + 1, suit: 'H' }));
  const players = ids.map(id => ({ id, name: id[0].toUpperCase() + id.slice(1), total: 0, turns: 0, count: 13 }));
  const base = { code, version: 1, round: 1, status, phase: 'draw', host: ids[0], turn: ids[0], deadline: Date.now() + 600000, hand, players,
    indicator: { id: 'wild', rank: 5, suit: 'C' }, wildRank: 5, stockCount: 70, topDiscard: { id: 'discard', rank: 6, suit: 'S' }, messages: [], activity: [], history: [],
    account: { name: 'Me', points: 10000 }, voiceEnabled: true };
  const relay = { members: new Map(roster.map(m => [m.id, { joinedAt: 1, muted: false, ...m }])), signals: [], seq: 0, busy: busySignals };
  const members = () => [...relay.members.values()].map(m => ({ id: m.id, muted: m.muted, joinedAt: m.joinedAt }));
  // Only the first table has a call; a second table (when asked for) is the same game, call-free.
  const view = (me, at = code) => ({ ...structuredClone(base), code: at, me, voice: at === code ? members() : [], serverTime: Date.now() });
  const requests = [];
  async function seat(me, init) {
    const context = await browser.newContext({ viewport });
    await context.addInitScript(() => localStorage.setItem('voiceDebug', '1'));
    if (init) await context.addInitScript(init);
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.route('http://rummy.test/**', async route => {
      const url = new URL(route.request().url()), path = url.pathname;
      if (path === '/api/session') return route.fulfill({ json: { csrf: 'test', room: code, rooms: codes, tableLimit: 3, account: base.account } });
      if (path === '/api/logout') { requests.push({ from: me, action: 'logout' }); return route.fulfill({ json: { csrf: 'signed-out', account: null } }); }
      if (path === '/api/profile') return route.fulfill({ json: { ...base.account, id: me, username: me, avatar: null, wins: 0, roundsPlayed: 0, history: [], historyTotal: 0, historyAllTotal: 0, historyFilter: 'all', historyOffset: 0 } });
      if (path === '/api/tables') {
        const at = (url.searchParams.get('code') || code).toUpperCase();
        const payload = { tables: codes.map(c => ({ code: c, version: 1, round: 1, status, phase: 'draw', deadline: base.deadline, yourTurn: base.turn === me, dropped: false, playerCount: players.length })),
          active: codes.includes(at) ? view(me, at) : null, tableLimit: 3, serverTime: Date.now() };
        if (url.searchParams.has('voice')) {
          const ack = Number(url.searchParams.get('voiceAck')) || 0;
          relay.signals = relay.signals.filter(s => s.to !== me || s.seq > ack);
          payload.voice = { code: url.searchParams.get('voice').toUpperCase(), members: members(), signals: relay.signals.filter(s => s.to === me).map(({ seq, from, kind, sdp }) => ({ seq, from, kind, sdp })) };
        }
        return route.fulfill({ json: payload });
      }
      if (path === '/api/action') {
        const input = route.request().postDataJSON();
        // A slow relay answers a voice leave late, so a later request can be seen overtaking it.
        if (input.action === 'voice' && input.op === 'leave' && slowLeave) await new Promise(done => setTimeout(done, 400));
        requests.push({ from: me, ...input });
        // Like the server, leaving the table also drops you from its call.
        if (input.action === 'leave') { relay.members.delete(me); relay.signals = relay.signals.filter(s => s.to !== me && s.from !== me); return route.fulfill({ json: { left: true } }); }
        if (input.action !== 'voice') return route.fulfill({ json: view(me, input.code) });
        // Shared-secret relays report how long their credentials last; static ones report nothing.
        const ice = { iceServers: [], ...(iceTtl ? { iceTtl } : {}) };
        if (input.op === 'join') { relay.members.set(me, { id: me, muted: false, joinedAt: Date.now() }); return route.fulfill({ json: ice }); }
        if (input.op === 'ice') return route.fulfill({ json: ice });
        if (input.op === 'leave') { relay.members.delete(me); relay.signals = relay.signals.filter(s => s.to !== me && s.from !== me); }
        if (input.op === 'mute' && relay.members.has(me)) relay.members.get(me).muted = !!input.muted;
        // Like the server's queue caps, a full relay refuses a signal instead of dropping old ones.
        if (input.op === 'signal' && relay.busy > 0) { relay.busy--; return route.fulfill({ status: 400, json: { error: 'Voice is busy. Try again in a moment.' } }); }
        if (input.op === 'signal') relay.signals.push({ seq: ++relay.seq, from: me, to: input.to, kind: input.kind, sdp: input.sdp });
        return route.fulfill({ json: { ok: true } });
      }
      try {
        const file = path === '/' ? 'index.html' : path.slice(1);
        const contentType = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.png') ? 'image/png' : file.endsWith('.woff2') ? 'font/woff2' : 'text/html';
        return route.fulfill({ body: await readFile(resolve('public', file)), contentType });
      } catch { return route.fulfill({ status: 404 }); }
    });
    await page.goto('http://rummy.test/');
    await page.locator('#connection').waitFor();
    return { page, errors };
  }
  return { seat, relay, requests, base };
}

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

// Everything the call controls must stay clear of on the Figma table, upright and sideways.
const voiceObstacles = ['.table-header-info', '#table-switcher .table-tab', '#table-switcher .add-table', '.board-toolbar .button', '.room-heading .button',
  '.room-heading .leave-button', '.site-header .profile-button', '#rules-button', '.seat', '.deck-area .card-back', '.open-pile', '.show-zone', '.hand-scroll',
  '.hand-tools .text-button', '[data-action="discard"]', '[data-action="declare"]', '[data-action="drop"]', '.control-bar'];
/** Problems with the call controls' placement: off screen, under 44px, or overlapping another control or the table. */
const voiceFit = page => page.evaluate(obstacles => {
  const problems = [], box = el => el.getBoundingClientRect();
  const shown = el => { const r = box(el); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const controls = [...document.querySelectorAll('[data-voice]:not([data-player-seat])')].filter(shown);
  if (!controls.length) problems.push('no voice controls are shown');
  for (const control of controls) {
    const r = box(control), name = control.dataset.voice;
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) problems.push(`${name} is off screen: ${JSON.stringify(r)}`);
    if (r.width < 44 || r.height < 44) problems.push(`${name} is a ${r.width}x${r.height} target`);
    for (const selector of obstacles) for (const other of document.querySelectorAll(selector)) {
      if (!shown(other) || other.contains(control)) continue;
      const o = box(other);
      if (r.left < o.right && o.left < r.right && r.top < o.bottom && o.top < r.bottom) problems.push(`${name} ${JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round))} overlaps ${selector} ${JSON.stringify([o.left, o.top, o.right, o.bottom].map(Math.round))}`);
    }
  }
  const root = document.documentElement;
  if (root.scrollWidth > innerWidth) problems.push(`page is ${root.scrollWidth}px wide`);
  if (root.scrollHeight > innerHeight) problems.push(`page is ${root.scrollHeight}px tall`);
  return problems;
}, voiceObstacles);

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

const voiceLeaves = (table, who) => table.requests.filter(r => r.from === who && r.action === 'voice' && r.op === 'leave').length;
async function until(check, message) {
  for (let i = 0; i < 200 && !check(); i++) await new Promise(done => setTimeout(done, 50));
  assert.ok(check(), message);
}
async function joinVoice(page) {
  await page.getByRole('button', { name: /Join voice/ }).click();
  await page.locator('.voice-bar').waitFor();
}

test('going Home or switching tables ends your voice call', async t => {
  const table = await voiceTable(t, { second: true });
  const a = await table.seat('alice'), b = await table.seat('bob');
  await joinVoice(b.page); await joinVoice(a.page);
  await b.page.locator('.voice-count', { hasText: '2 in call' }).waitFor();
  await a.page.locator('[data-home]').click();
  await a.page.locator('.home-page').waitFor();
  await until(() => voiceLeaves(table, 'alice') === 1, 'Home sends one voice leave');
  await b.page.locator('.voice-count', { hasText: '1 in call' }).waitFor();
  await a.page.locator('[data-switch-table="ABCDEF123456"]').first().click();
  await a.page.getByRole('button', { name: /Join voice/ }).waitFor();
  await joinVoice(a.page);
  await b.page.locator('.voice-count', { hasText: '2 in call' }).waitFor();
  await a.page.locator('[data-switch-table="BBBBBB123456"]').click();
  await a.page.waitForURL('**/?room=BBBBBB123456');
  await until(() => voiceLeaves(table, 'alice') === 2, 'switching tables sends a voice leave');
  await a.page.getByRole('button', { name: /Join voice/ }).waitFor();
  await b.page.locator('.voice-count', { hasText: '1 in call' }).waitFor();
  assert.equal(table.relay.members.has('alice'), false);
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
});

test('leaving the table or signing out ends your voice call', async t => {
  const table = await voiceTable(t, { status: 'lobby', slowLeave: true });
  const a = await table.seat('alice'), b = await table.seat('bob');
  await joinVoice(a.page); await joinVoice(b.page);
  await a.page.locator('[data-action="leave"]').click(); await a.page.locator('#confirm-yes').click();
  // The server drops you from the call as you leave the table; a voice leave after that would only fail.
  await until(() => table.requests.some(r => r.from === 'alice' && r.action === 'leave'), 'Leave table is sent');
  await a.page.waitForFunction(() => !document.querySelector('.voice-bar'));
  await new Promise(done => setTimeout(done, 700)); // longer than the slow relay's 400ms
  assert.equal(voiceLeaves(table, 'alice'), 0, 'no voice leave after the table leave');
  await b.page.locator('#profile-button').click();
  await b.page.locator('#sign-out').click();
  await until(() => voiceLeaves(table, 'bob') === 1, 'Sign out sends a voice leave');
  await b.page.locator('#toast', { hasText: 'Signed out' }).waitFor();
  // The voice leave finishes before the logout request, so it is still sent with this session.
  const order = table.requests.filter(r => r.from === 'bob' && (r.action === 'logout' || r.op === 'leave')).map(r => r.action === 'logout' ? 'logout' : 'voice leave');
  assert.deepEqual(order, ['voice leave', 'logout']);
  assert.equal(table.relay.members.size, 0);
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
});

test('voice ends quietly when this account joins the call on another device', async t => {
  const table = await voiceTable(t);
  const a = await table.seat('alice');
  await joinVoice(a.page);
  await a.page.waitForTimeout(4500); // past the join grace, with polls listing alice
  // Another device joined voice at another table: the server removed this one.
  table.relay.members.delete('alice');
  await a.page.locator('#toast', { hasText: 'Voice moved to another device' }).waitFor();
  await a.page.getByRole('button', { name: /Join voice/ }).waitFor();
  // Another device joined this same table's call: our session changed under us.
  await joinVoice(a.page);
  await a.page.waitForTimeout(4500);
  table.relay.members.get('alice').joinedAt += 1;
  await a.page.getByRole('button', { name: /Join voice/ }).waitFor();
  await a.page.waitForTimeout(2000);
  assert.equal(table.requests.filter(r => r.op === 'join').length, 2, 'no automatic rejoin fights the other device');
  assert.equal(voiceLeaves(table, 'alice'), 0, 'no leave that would drop the other device');
  assert.deepEqual(a.errors, []);
});

test('voice reopens an ended microphone, or ends the call with a reconnect hint', async t => {
  const table = await voiceTable(t);
  const a = await table.seat('alice', () => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.__mic = { calls: 0, stream: null, deny: false };
    navigator.mediaDevices.getUserMedia = async constraints => {
      window.__mic.calls++;
      if (window.__mic.deny) throw new DOMException('Busy', 'NotReadableError');
      return (window.__mic.stream = await original(constraints));
    };
  });
  const { page } = a;
  await joinVoice(page);
  const endTrack = () => page.evaluate(() => window.__mic.stream.getAudioTracks()[0].dispatchEvent(new Event('ended')));
  await endTrack();
  await page.waitForFunction(() => window.__mic.calls === 2);
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.voice-bar').count(), 1, 'the call continues on the reopened microphone');
  await page.evaluate(() => { window.__mic.deny = true; });
  await endTrack();
  await page.locator('#toast', { hasText: 'Tap Join voice to reconnect' }).waitFor();
  await page.getByRole('button', { name: /Join voice/ }).waitFor();
  await until(() => voiceLeaves(table, 'alice') === 1, 'a lost microphone also leaves the call on the server');
  assert.deepEqual(a.errors, []);
});

test('voice rejoins after a phone-lock prune instead of reporting a move', async t => {
  const table = await voiceTable(t);
  const a = await table.seat('alice'), { page } = a;
  await joinVoice(page);
  await page.waitForTimeout(4500); // past the join grace, with polls listing alice
  const setHidden = hidden => page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (value ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await setHidden(true);
  await page.waitForTimeout(1500);
  // The phone slept past the server's 25 s: it pruned alice. The page wakes to find itself gone.
  table.relay.members.delete('alice');
  await setHidden(false);
  await until(() => table.requests.filter(r => r.from === 'alice' && r.op === 'join').length === 2, 'the controller rejoins by itself');
  await until(() => table.relay.members.has('alice'), 'alice is back in the call');
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('#toast', { hasText: 'Voice moved to another device' }).count(), 0);
  assert.equal(await page.locator('.voice-bar').count(), 1);
  assert.deepEqual(a.errors, []);
});

test('keyboard focus stays on the call controls when a move re-renders the table', async t => {
  const table = await voiceTable(t);
  const a = await table.seat('alice'), { page } = a;
  // A move bumps the table version; the next poll rebuilds the whole room, call bar included.
  const move = async () => {
    await page.evaluate(() => { document.querySelector('#voice-slot').dataset.stale = '1'; });
    table.base.version++;
    await page.waitForFunction(() => !document.querySelector('#voice-slot[data-stale]'), null, { timeout: 5000 });
  };
  const focused = () => page.evaluate(() => document.activeElement?.dataset.voice || document.activeElement?.id || document.activeElement?.tagName);
  await page.locator('[data-voice="join"]').focus();
  await move();
  assert.equal(await focused(), 'join', 'Join voice keeps focus');
  await joinVoice(page);
  for (const control of ['mute', 'leave']) {
    await page.locator(`[data-voice="${control}"]`).focus();
    await move();
    assert.equal(await focused(), control, `${control} keeps focus`);
  }
  assert.deepEqual(a.errors, []);
});

test('a signal refused by a full voice queue is retried quietly and the call still connects', async t => {
  const table = await voiceTable(t, { busySignals: 1 });
  const a = await table.seat('alice'), b = await table.seat('bob');
  await joinVoice(a.page); await joinVoice(b.page);
  await until(() => table.relay.busy === 0, 'the first signal is refused');
  // Retried within seconds, well before the 15 s connect timeout would have noticed.
  await a.page.waitForFunction(() => window.__voicePeers?.().bob === 'connected', null, { timeout: 12000 });
  await b.page.waitForFunction(() => window.__voicePeers?.().alice === 'connected', null, { timeout: 12000 });
  const offers = table.requests.filter(r => r.op === 'signal' && r.kind === 'offer');
  assert.ok(offers.length >= 2, 'the refused offer was sent again');
  for (const { page } of [a, b]) {
    assert.equal(await page.locator('#toast.show').count(), 0, 'no error toast');
    assert.equal(await page.locator('.voice-warning').count(), 0, 'no can\'t-connect warning once connected');
  }
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
});

test('an ICE restart fetches fresh relay credentials when the old ones are about to expire', async t => {
  const table = await voiceTable(t, { iceTtl: 60 });
  const a = await table.seat('alice'), b = await table.seat('bob');
  await joinVoice(a.page); await joinVoice(b.page);
  await a.page.waitForFunction(() => window.__voicePeers?.().bob === 'connected', null, { timeout: 30000 });
  await b.page.waitForFunction(() => window.__voicePeers?.().alice === 'connected', null, { timeout: 30000 });
  const restarted = (await a.page.evaluate(() => window.__voiceRestart('bob'))) ? 'alice' : (await b.page.evaluate(() => window.__voiceRestart('alice'))) ? 'bob' : null;
  assert.ok(restarted, 'one side offers and can restart');
  const from = table.requests.length;
  await until(() => table.requests.slice(from).some(r => r.from === restarted && r.op === 'signal' && r.kind === 'offer'), 'the restart sends a new offer');
  const after = table.requests.slice(from).filter(r => r.from === restarted && ['ice', 'signal'].includes(r.op)).map(r => r.op);
  assert.equal(after[0], 'ice', 'credentials are refreshed before the restart offer');
  assert.equal(after.filter(op => op === 'ice').length, 1, 'one refresh request');
  await a.page.waitForFunction(() => window.__voicePeers?.().bob === 'connected', null, { timeout: 30000 });
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
});

// Game modes, Arrange and the leaderboard (docs/GAME_MODES.md).
const modeShots = process.env.MODE_SCREENSHOT_DIR;
const modeShot = async (page, name, locator) => { if (modeShots) { await mkdir(modeShots, { recursive: true }); await (locator || page).screenshot({ path: resolve(modeShots, `${name}.png`), ...(locator ? {} : { fullPage: false }) }); } };
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('dialog[open]')].every(d => d.scrollWidth <= d.clientWidth + 1));

for (const [width, height] of [[390, 844], [320, 640]]) {
  test(`create table with a game mode at ${width}px`, async t => {
    const { page, requests, rooms, errors } = await fixture(t, { width, height });
    await page.locator('[data-add-table]').first().click();
    await page.locator('#tables-dialog[open]').waitFor();
    assert.equal(await page.locator('[data-game-mode="points"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('[data-game-deals]').count(), 0);
    await page.locator('[data-game-mode="pool-201"]').click();
    assert.equal(await page.locator('[data-game-mode="pool-201"]').getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#game-mode-help').innerText(), /Reach 201/);
    await page.locator('[data-game-mode="deals"]').click(); await page.locator('[data-game-deals="6"]').click();
    assert.equal(await page.locator('[data-game-deals="6"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await noOverflow(page), true);
    for (const box of await page.locator('.game-mode-picker button').evaluateAll(b => b.map(x => x.getBoundingClientRect().height))) assert.ok(box >= 44, `pill ${box}px`);
    if (width === 390) await modeShot(page, 'create-sheet-mode-pills');
    // Join hides the mode choice; Create brings it back unchanged.
    await page.locator('[data-table-mode="join"]').click(); assert.equal(await page.locator('#new-table-mode-row').isHidden(), true);
    await page.locator('[data-table-mode="create"]').click(); assert.equal(await page.locator('[data-game-deals="6"]').getAttribute('aria-pressed'), 'true');
    await page.locator('#table-entry-submit').click();
    await page.locator('.waiting-page').waitFor();
    assert.deepEqual(requests.find(r => r.create).create.mode, 'deals'); assert.equal(requests.find(r => r.create).create.target, 6);
    assert.equal(rooms.get('CCCCCC123456').mode, 'deals');
    assert.match(await page.locator('.mode-badges').innerText(), /Deals · 6/);
    assert.equal(await page.locator('[data-room-deals="6"]').getAttribute('aria-pressed'), 'true');
    await page.locator('[data-room-mode="pool-101"]').click();
    await page.waitForFunction(() => document.querySelector('[data-room-mode="pool-101"]')?.getAttribute('aria-pressed') === 'true');
    assert.deepEqual(requests.filter(r => r.action === 'setMode').map(r => [r.mode, r.target]), [['pool', 101]]);
    assert.equal(await noOverflow(page), true);
    assert.deepEqual(errors, []);
  });
}

for (const [width, height] of [[390, 844], [844, 390]]) test(`Arrange applies the server suggestion to local groups at ${width}x${height}`, async t => {
  const { page, requests, errors } = await fixture(t, { width, height });
  await page.locator('[data-action="arrange"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.hand-group').length === 4);
  assert.deepEqual(await page.locator('.hand-group .group-heading span').allInnerTexts(), ['Pure sequence', 'Sequence', 'Set', 'Ungrouped']);
  assert.match(await page.locator('#toast').innerText(), /Arranged: 2 sequences \(1 pure\), 1 set, 3 to place/);
  const sent = requests.filter(r => r.action === 'arrange');
  assert.equal(sent.length, 1);
  assert.deepEqual(JSON.parse(await page.evaluate(() => sessionStorage.getItem('mr-groups-ABCDEF123456-1'))).map(g => g.title), ['Pure sequence', 'Sequence', 'Set']);
  await modeShot(page, width > height ? 'arrange-result-landscape' : 'arrange-result');
  assert.equal(await noOverflow(page), true);
  assert.deepEqual(errors, []);
});

test('sideways pool table keeps the mode banner, the Out seat, Arrange and the Drop cost on screen', async t => {
  const players = [{ id: 'me', name: 'Me', total: 30, turns: 0, count: 13, eliminated: 0 }, { id: 'other', name: 'Friend', total: 72, count: 13, eliminated: 0 }, { id: 'third', name: 'Asha', total: 214, count: 0, eliminated: 2, spectator: true, dropped: true }];
  const { page, errors } = await fixture(t, { width: 844, height: 390 }, false, { mode: 'pool', target: 201, round: 4, players, dropPenalties: [25, 50],
    game: { deal: 4, over: false, tiebreak: false, tied: [], eliminations: [{ id: 'third', name: 'Asha', deal: 2, total: 214 }], standings: [] } });
  for (const [selector, text] of [['[data-header-mode]', /^Pool 201 · Deal 4$/], ['[data-player-seat="third"] [data-seat-status="out"]', /^Out · 214$/], ['.control-bar [data-action="drop"]', /Drop · 25/], ['[data-action="arrange"]', /Arrange/]]) {
    assert.equal(await page.locator(selector).isVisible(), true, selector);
    assert.match(await page.locator(selector).innerText(), text);
  }
  assert.deepEqual(await hitMisses(page.locator('[data-action="arrange"]')), []);
  assert.equal(await noOverflow(page), true);
  await modeShot(page, 'pool-table-landscape');
  assert.deepEqual(errors, []);
});

test('pool table banner, deal progress, game-over results and Start a new game', async t => {
  const players = [{ id: 'me', name: 'Me', total: 30, turns: 0, count: 13, eliminated: 0 }, { id: 'other', name: 'Friend', total: 72, count: 13, eliminated: 0 }, { id: 'third', name: 'Asha', total: 104, count: 0, eliminated: 2, spectator: true, dropped: true }];
  const { page, room, requests, errors } = await fixture(t, { width: 390, height: 844 }, false, { mode: 'pool', target: 101, round: 3, players, dropPenalties: [20, 40],
    game: { deal: 3, over: false, tiebreak: false, tied: [], eliminations: [{ id: 'third', name: 'Asha', deal: 2, total: 104 }], standings: [] } });
  // The Figma top banner names the mode and deal; the knocked-out seat reads "Out · 104"; Drop shows its cost.
  assert.equal(await page.locator('[data-header-mode]').innerText(), 'Pool 101 · Deal 3');
  assert.equal(await page.locator('[data-header-mode]').isVisible(), true);
  assert.equal(await page.locator('[data-player-seat="third"] [data-seat-status="out"]').innerText(), 'Out · 104');
  assert.equal(await page.locator('[data-player-seat="third"] [data-seat-status="out"]').isVisible(), true);
  assert.match(await page.locator('.control-bar [data-action="drop"]').innerText(), /Drop · 20/);
  assert.equal(await page.locator('.control-bar [data-action="arrange"], .hand-tools [data-action="arrange"]').first().isVisible(), true);
  await modeShot(page, 'pool-table-banner');
  await open(page, 'Table info');
  assert.match(await page.locator('#game-dialog').innerText(), /Game mode\s+Pool 101/);
  await close(page);
  // Friend reaches 101: game over.
  Object.assign(room, { status: 'finished', version: room.version + 1, players: [players[0], { ...players[1], total: 112, eliminated: 3 }, players[2]],
    result: { winner: 'me', winnerName: 'Me', reason: 'declaration', groups: [], scores: [{ id: 'me', name: 'Me', penalty: 0, total: 30, hand: [] }, { id: 'other', name: 'Friend', penalty: 40, total: 112, hand: [] }], pointsAward: { winner: 'me', amount: 200, eligible: true, perOpponent: 100, game: true } },
    game: { deal: 3, over: true, winner: 'me', winnerName: 'Me', reason: 'last-standing', tiebreak: false, tied: [],
      standings: [{ id: 'me', name: 'Me', total: 30, eliminated: 0 }, { id: 'other', name: 'Friend', total: 112, eliminated: 3 }, { id: 'third', name: 'Asha', total: 104, eliminated: 2 }],
      eliminations: [{ id: 'third', name: 'Asha', deal: 2, total: 104 }, { id: 'other', name: 'Friend', deal: 3, total: 112 }], award: { winner: 'me', amount: 200, eligible: true, game: true } } });
  await page.locator('[data-game-over]').waitFor();
  assert.match(await page.locator('[data-game-over]').innerText(), /Me wins the game[^]*Out in deal 3[^]*Out in deal 2/);
  assert.match(await page.locator('.results').innerText(), /Me collects \+200 play points: each player pays their final total/);
  assert.equal(await page.locator('.results [data-action="start"]').count(), 0);
  assert.equal(await noOverflow(page), true);
  await page.locator('[data-game-over]').scrollIntoViewIfNeeded();
  await modeShot(page, 'pool-game-over-results', page.locator('.results'));
  await page.locator('[data-action="newGame"]').click();
  await page.locator('.waiting-page').waitFor();
  assert.ok(requests.some(r => r.action === 'newGame'));
  assert.deepEqual(errors, []);
});

test('deals tie results explain the extra deal among the tied players', async t => {
  const players = [{ id: 'me', name: 'Me', total: 40, turns: 0, count: 13 }, { id: 'other', name: 'Friend', total: 40, count: 13 }, { id: 'third', name: 'Asha', total: 75, count: 13, sitOut: true }];
  const { page, errors } = await fixture(t, { width: 390, height: 844 }, false, { mode: 'deals', target: 3, round: 3, status: 'finished', players,
    game: { deal: 3, over: false, tiebreak: true, tied: ['me', 'other'], eliminations: [], standings: [] },
    result: { winner: 'other', winnerName: 'Friend', reason: 'declaration', groups: [], scores: players.map(p => ({ id: p.id, name: p.name, penalty: p.id === 'other' ? 0 : 20, total: p.total, hand: [] })), pointsAward: { winner: 'other', amount: 0, eligible: true, deferred: true } } });
  await page.locator('[data-game-progress]').waitFor();
  assert.match(await page.locator('[data-game-progress]').innerText(), /Tie on the lowest total: Me and Friend play an extra deal/);
  assert.match(await page.locator('.results').innerText(), /Play points move when the game ends/);
  assert.match(await page.locator('.results [data-action="start"]').innerText(), /Deal next round/);
  assert.equal(await noOverflow(page), true);
  await page.locator('[data-game-progress]').scrollIntoViewIfNeeded();
  await modeShot(page, 'deals-tie-results', page.locator('.results'));
  assert.deepEqual(errors, []);
});

for (const [width, height] of [[390, 844], [320, 640]]) {
  test(`leaderboard tabs, medals and your row at ${width}px`, async t => {
    const { page, errors } = await accountFixture(t, { width, height });
    const boards = {
      week: { period: 'week', entries: [1, 2, 3, 4, 5].map(rank => ({ rank, name: ['Priya Sharma', 'Rahul', 'Me', 'Anil Kumar Venkataraman', 'Divya'][rank - 1], avatar: rank % 5 || null, earned: 1500 - rank * 200, wins: 8 - rank, you: rank === 3 })), me: { rank: 3, name: 'Me', avatar: null, earned: 900, wins: 5, you: true } },
      all: { period: 'all', entries: Array.from({ length: 20 }, (_, i) => ({ rank: i + 1, name: `Player ${i + 1}`, avatar: (i % 5) + 1, earned: 9000 - i * 300, wins: 40 - i, you: false })), me: { rank: 27, name: 'Me', avatar: null, earned: 400, wins: 2, you: true } },
    };
    const asked = []; let failNext = false;
    await page.route('http://rummy.test/api/leaderboard*', async route => {
      const period = new URL(route.request().url()).searchParams.get('period'); asked.push(period);
      if (failNext) { failNext = false; return route.fulfill({ status: 503, json: { error: 'The server is busy. Try again shortly.' } }); }
      await new Promise(r => setTimeout(r, 150));
      return route.fulfill({ json: boards[period] });
    });
    await page.locator('[data-home]').click(); await page.locator('.home-dock').waitFor();
    await page.locator('[data-home-menu]').click(); await page.locator('[data-menu="leaderboard"]').click();
    await page.locator('#leaderboard-dialog[open]').waitFor();
    await page.locator('.leaderboard-row').first().waitFor();
    assert.equal(await page.locator('[data-leaderboard-period="week"]').getAttribute('aria-current'), 'page');
    assert.deepEqual(await page.locator('.leaderboard-rank[class*=medal-]').evaluateAll(els => els.map(e => e.className.split('medal-')[1])), ['gold', 'silver', 'bronze']);
    assert.equal(await page.locator('.leaderboard-row[aria-current="true"]').count(), 1);
    assert.match(await page.locator('.leaderboard-row[aria-current="true"]').innerText(), /Me\s*You/);
    assert.equal(await noOverflow(page), true);
    if (width === 390) await modeShot(page, 'leaderboard-week');
    await page.locator('[data-leaderboard-period="all"]').click();
    await page.waitForFunction(() => document.querySelector('[data-leaderboard-period="all"]').getAttribute('aria-current') === 'page' && document.querySelectorAll('.leaderboard-list .leaderboard-row').length === 21);
    assert.match(await page.locator('.leaderboard-own').innerText(), /27[^]*Me[^]*You/);
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.leaderboardPeriod), 'all');
    assert.equal(await noOverflow(page), true);
    if (width === 390) await modeShot(page, 'leaderboard-all-time');
    failNext = true; await page.locator('[data-leaderboard-period="week"]').click();
    await page.locator('.leaderboard-error').waitFor();
    assert.match(await page.locator('.leaderboard-error').innerText(), /server is busy/);
    await page.locator('[data-leaderboard-retry]').click(); await page.locator('.leaderboard-row').first().waitFor();
    assert.deepEqual(asked, ['week', 'all', 'week', 'week']);
    await page.keyboard.press('Escape'); assert.equal(await page.locator('#leaderboard-dialog').evaluate(d => d.open), false);
    assert.deepEqual(errors, []);
  });
}

// ---------- Friends, requests and table invites (server/friends.php) ----------
for (const [width, height] of [[390, 844], [844, 390]]) {
  test(`friends: requests, adding, removing and joining a table from an invite at ${width}x${height}`, async t => {
    const { page, errors, room, rooms } = await accountFixture(t, { width, height });
    const invite = { id: 'a1b2c3d4e5f60718', fromName: 'Priya Sharma', code: 'DDDDDD123456', mode: 'points', target: 0, time: Date.now(), expiresAt: Date.now() + 900000 };
    room.account = { ...room.account, username: 'me', social: { requests: 1, invites: [invite] } };
    const book = { friends: [{ username: 'priya', name: 'Priya Sharma', avatar: 2, presence: 'online', since: 1 }], requests: [{ username: 'sam_x', name: 'Sam', avatar: null, time: 1 }] };
    const posts = [];
    const view = () => ({ friends: book.friends, requests: book.requests, invites: room.account.social.invites });
    await page.route('http://rummy.test/api/friends', async route => {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON(); posts.push(body);
        if (body.op === 'accept') { const who = book.requests.find(r => r.username === body.username); book.requests = book.requests.filter(r => r !== who); book.friends.push({ ...who, presence: 'offline' }); }
        if (body.op === 'remove') book.friends = book.friends.filter(f => f.username !== body.username);
        room.account.social = { requests: book.requests.length, invites: room.account.social.invites };
        await new Promise(r => setTimeout(r, 80));
        return route.fulfill({ json: { ...(body.op === 'request' ? { sent: true } : body.op === 'invite' ? { invited: true } : {}), ...view() } });
      }
      return route.fulfill({ json: view() });
    });
    let joined = null;
    await page.route('http://rummy.test/api/join', async route => {
      joined = route.request().postDataJSON();
      const next = { ...structuredClone(room), code: joined.code, status: 'lobby', round: 0, hand: [], messages: [], players: [room.players[0], { id: 'priya', name: 'Priya Sharma', total: 0, count: 0 }], host: 'priya', mode: 'points', target: 0, game: null };
      rooms.set(joined.code, next); room.account.social = { requests: book.requests.length, invites: [] };
      return route.fulfill({ json: { ...next, serverTime: Date.now() } });
    });
    await page.locator('[data-home]').click(); await page.locator('.home-dock').waitFor();
    await page.locator('.home-invites .table-invite').waitFor();
    assert.match(await page.locator('.home-invites').innerText(), /Priya Sharma invited you to a Points table\s*Expires in 15 min/);
    assert.equal(await noOverflow(page), true);
    if (width === 390) await modeShot(page, 'friends-home-invite', page.locator('.home-invites'));
    await page.locator('[data-home-menu]').click();
    assert.equal(await page.locator('[data-menu="friends"] .menu-badge').innerText(), '2');
    await page.locator('[data-menu="friends"]').click();
    await page.locator('#friends-dialog[open] [data-friend-accept="sam_x"]').waitFor();
    assert.match(await page.locator('#friends-content').innerText(), /@me[^]*Table invites[^]*Friend requests[^]*Sam[^]*Friends\s*1[^]*Priya Sharma[^]*Online/);
    assert.equal(await noOverflow(page), true);
    if (width === 390) await modeShot(page, 'friends-page');
    await page.locator('[data-friend-accept="sam_x"]').click();
    await page.locator('[data-friend="sam_x"]').waitFor();
    assert.equal(await page.locator('[data-friend-request]').count(), 0);
    await page.locator('#friend-username').fill('x'); await page.locator('.friend-add-send').click();
    assert.match(await page.locator('#friend-add-status').innerText(), /3–24 letters/);
    await page.locator('#friend-username').fill('@Ravi_K'); await page.locator('.friend-add-send').click();
    await page.locator('#friend-add-status', { hasText: 'Request sent to @Ravi_K' }).waitFor();
    assert.equal(await page.locator('#friend-username').inputValue(), '');
    const remove = page.locator('[data-friend-remove="sam_x"]');
    await remove.click(); assert.equal(await remove.innerText(), 'Tap to confirm');
    assert.equal(posts.filter(p => p.op === 'remove').length, 0, 'One tap never removes.');
    room.account.social = { ...room.account.social, requests: 5 }; await page.waitForTimeout(1600);   // a poll redraws the page
    assert.equal(await remove.innerText(), 'Tap to confirm', 'A refresh keeps the confirmation.');
    room.account.social = { ...room.account.social, requests: book.requests.length };
    await remove.click(); await page.locator('[data-friend="sam_x"]').waitFor({ state: 'detached' });
    assert.deepEqual(posts.map(p => [p.op, p.username]), [['accept', 'sam_x'], ['request', 'Ravi_K'], ['remove', 'sam_x']]);
    await page.locator(`#friends-content [data-invite-join="${invite.id}"]`).click();
    await page.locator('#friends-dialog').evaluate(d => new Promise(r => { const check = () => d.open ? setTimeout(check, 20) : r(); check(); }));
    assert.deepEqual(joined, { code: 'DDDDDD123456', invite: invite.id });
    await page.waitForFunction(() => new URLSearchParams(location.search).get('room') === 'DDDDDD123456');
    assert.deepEqual(errors, []);
  });
}

test('the table Invite dialog lists friends and invites one in a tap', async t => {
  const { page, errors, room } = await fixture(t, { width: 390, height: 844 }, false, { status: 'lobby', round: 0, hand: [], players: [{ id: 'me', name: 'Me', total: 0, turns: 0, count: 0 }] });
  const posts = [];
  await page.route('http://rummy.test/api/friends', async route => {
    if (route.request().method() === 'POST') { posts.push(route.request().postDataJSON()); await new Promise(r => setTimeout(r, 60)); }
    return route.fulfill({ json: { friends: [{ username: 'priya', name: 'Priya Sharma', avatar: 2, presence: 'online' }, { username: 'ravi', name: 'Ravi', avatar: null, presence: 'away' }], requests: [], invites: [], ...(posts.length ? { invited: true } : {}) } });
  });
  await page.locator('[data-action="invite"]').first().click();
  await page.locator('#invite-friends-list [data-friend-invite="priya"]').waitFor();
  assert.match(await page.locator('.invite-friends').innerText(), /Invite a friend[^]*Priya Sharma[^]*Online[^]*Ravi[^]*Away/);
  await page.locator('#invite-friends-list [data-friend-invite="priya"]').click();
  await page.locator('#invite-friends-list [data-friend-invite="priya"]:disabled', { hasText: 'Invited' }).waitFor();
  assert.match(await page.locator('#invite-status').innerText(), /Invite sent/);
  assert.deepEqual(posts, [{ op: 'invite', username: 'priya', code: room.code }]);
  assert.equal(await noOverflow(page), true);
  await modeShot(page, 'friends-table-invite', page.locator('#invite-dialog'));
  assert.deepEqual(errors, []);
});

// ---------- Practice bot levels (server/bots.php) ----------
for (const [width, height] of [[390, 844], [844, 390]]) {
  test(`the host picks a bot level that is sent, shown on the seat and remembered at ${width}x${height}`, async t => {
    const { page, errors, requests } = await fixture(t, { width, height }, false, { status: 'lobby', round: 0, hand: [], players: [{ id: 'me', name: 'Me', total: 0, turns: 0, count: 0 }] });
    await page.locator('[data-action="addBot"]').waitFor();
    assert.deepEqual(await page.locator('[data-bot-level]').evaluateAll(b => b.map(x => [x.dataset.botLevel, x.getAttribute('aria-pressed')])), [['easy', 'false'], ['medium', 'true'], ['hard', 'false']]);
    await page.locator('[data-bot-level="hard"]').click();
    assert.equal(await page.locator('[data-bot-level="hard"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => localStorage.getItem('mr-bot-level')), 'hard');
    await page.locator('[data-action="addBot"]').click();
    await page.locator('.waiting-seat', { hasText: 'Practice bot · Hard' }).waitFor();
    assert.deepEqual(requests.filter(r => r.action === 'addBot').map(r => r.level), ['hard']);
    assert.equal(await noOverflow(page), true);
    if (width === 390) await modeShot(page, 'bot-level-waiting', page.locator('.waiting-deal'));
    await page.reload(); await page.locator('[data-action="addBot"]').waitFor();
    assert.equal(await page.locator('[data-bot-level="hard"]').getAttribute('aria-pressed'), 'true', 'The choice is remembered on this device.');
    await page.locator('[data-bot-level="easy"]').click(); await page.locator('[data-action="addBot"]').click();
    await page.locator('.waiting-seat', { hasText: 'Practice bot · Easy' }).waitFor();
    assert.deepEqual(requests.filter(r => r.action === 'addBot').map(r => r.level), ['hard', 'easy']);
    assert.deepEqual(errors, []);
  });
}

// ---------- Daily bonus card on the Play tab (server/accounts.php rummy_claim_bonus) ----------
for (const [width, height] of [[390, 844], [320, 640]]) {
  test(`daily bonus claims once and the card follows the account at ${width}px`, async t => {
    const { page, errors, room } = await accountFixture(t, { width, height });
    room.account.bonus = { available: true, streak: 2, day: 3, amount: 300, nextAmount: 400, capDay: 7, resetsAt: Date.now() + 3600000 };
    let claims = 0, refuse = false;
    await page.route('http://rummy.test/api/bonus', async route => {
      claims++;
      assert.deepEqual(route.request().postDataJSON(), { claim: true });
      if (refuse) return route.fulfill({ status: 400, json: { error: 'You already claimed today’s bonus. Come back tomorrow.' } });
      await new Promise(r => setTimeout(r, 150));
      room.account = { ...room.account, points: room.account.points + 300, bonus: { ...room.account.bonus, available: false, streak: 3 } };
      return route.fulfill({ json: { claimed: 300, streak: 3, account: room.account } });
    });
    await page.locator('[data-home]').click(); await page.locator('.home-dock').waitFor();
    await page.locator('[data-home-tab="points"]').click();
    const claim = page.locator('[data-claim-bonus]');
    await claim.waitFor();
    assert.match(await page.locator('.home-bonus').innerText(), /Daily bonus[^]*2-day streak[^]*Claim \+300/);
    assert.equal(await noOverflow(page), true);
    if (width === 390) await modeShot(page, 'daily-bonus-ready', page.locator('.home-bonus'));
    const before = Number((await page.locator('[data-account-figure="points"]').first().innerText()).replace(/\D/g, ''));
    await claim.click();
    await page.locator('.bonus-done').waitFor();
    assert.match(await page.locator('.bonus-done').innerText(), /\+300 claimed today[^]*\+400/);
    assert.match(await page.locator('#toast').innerText(), /\+300 play points added · 3-day streak/);
    await page.waitForFunction(b => Number(document.querySelector('[data-account-figure="points"]').textContent.replace(/\D/g, '')) === b + 300, before);
    assert.equal(claims, 1);
    if (width === 390) await modeShot(page, 'daily-bonus-claimed', page.locator('.home-bonus'));
    // A claim refused by the server (another device was first) explains itself; the poll shows the real state.
    room.account = { ...room.account, bonus: { ...room.account.bonus, available: true } }; refuse = true;
    await page.locator('[data-claim-bonus]').waitFor();
    await page.locator('[data-claim-bonus]').click();
    await page.locator('#toast.error').waitFor();
    assert.match(await page.locator('#toast').innerText(), /already claimed/);
    assert.deepEqual(errors, []);
  });
}

// ---------- My rounds: saved rounds and one round's hands (server/round-log.php) ----------
for (const [width, height] of [[390, 844], [844, 390]]) {
  test(`my rounds list, paging and one round's hands at ${width}x${height}`, async t => {
    const { page, errors } = await accountFixture(t, { width, height });
    const id = i => i.toString(16).padStart(32, '0');
    const card = (suit, rank, i) => ({ id: `${suit}${rank}-${i}`, suit, rank });
    const winnerHand = ['S1', 'S2', 'S3', 'H4', 'H5', 'H6', 'D7', 'C7', 'H7', 'S9', 'S10', 'S11', 'S12'].map((c, i) => card(c[0], Number(c.slice(1)), i));
    const rounds = Array.from({ length: 23 }, (_, i) => ({ id: id(i + 1), time: Date.now() - i * 60000, room: 'ABCDEF123456', round: 23 - i, mode: i % 5 === 1 ? 'pool' : 'points', target: i % 5 === 1 ? 101 : 0, deal: i % 5 === 1 ? 2 : 0,
      winnerName: i % 3 === 0 ? 'Me' : 'Priya Sharma', reason: 'declaration', won: i % 3 === 0, players: 3, practice: i % 4 === 3, penalty: i % 3 === 0 ? 0 : 30 + i, total: 40 + i, dropped: i % 7 === 2, earned: i % 3 === 0 && i % 4 !== 3 ? 200 : 0, gameOver: false, gameWinnerName: '', wonGame: false }));
    const detail = { ...rounds[1], indicator: { id: 'ind', suit: 'C', rank: 5 }, groups: [{ type: 'pure', ids: winnerHand.slice(0, 3).map(c => c.id) }, { type: 'set', ids: winnerHand.slice(6, 9).map(c => c.id) }],
      scores: [{ name: 'Me', you: true, winner: false, bot: false, penalty: 31, total: 41, dropped: false, hand: ['H1', 'H3', 'D9', 'D11', 'C2', 'C4', 'C6', 'S5', 'S7', 'H8', 'H10', 'D13', 'C12'].map((c, i) => card(c[0], Number(c.slice(1)), i)) },
        { name: 'Priya Sharma', you: false, winner: true, bot: false, penalty: 0, total: 10, dropped: false, hand: winnerHand },
        { name: 'Bot 1', you: false, winner: false, bot: true, penalty: 20, total: 20, dropped: true, hand: [card('S', 4, 0), card('D', 6, 1)] }] };
    const asked = [];
    await page.route('http://rummy.test/api/rounds*', async route => {
      const params = new URL(route.request().url()).searchParams; asked.push(params.toString());
      await new Promise(r => setTimeout(r, 100));
      if (params.get('id')) return params.get('id') === detail.id ? route.fulfill({ json: detail }) : route.fulfill({ status: 400, json: { error: 'That round is no longer in your history.' } });
      const offset = Number(params.get('offset') || 0);
      return route.fulfill({ json: { rounds: rounds.slice(offset, offset + 20), total: rounds.length, offset } });
    });
    await page.locator('[data-home]').click(); await page.locator('.home-dock').waitFor();
    await page.locator('[data-home-menu]').click(); await page.locator('[data-menu="rounds"]').click();
    await page.locator('#rounds-dialog[open] .round-row').first().waitFor();
    assert.equal(await page.locator('.round-row').count(), 20);
    assert.match(await page.locator('#rounds-content .history-pages').innerText(), /1–20 of 23/);
    assert.match(await page.locator('.round-row').nth(1).innerText(), /Pool 101 · Deal 2[^]*Priya Sharma won/);
    assert.equal(await noOverflow(page), true);
    if (width === 390) await modeShot(page, 'my-rounds-list');
    await page.locator('[data-rounds-page="20"]').click();
    await page.waitForFunction(() => document.querySelectorAll('.round-row').length === 3);
    assert.match(await page.locator('#rounds-content .history-pages').innerText(), /21–23 of 23/);
    await page.locator('[data-rounds-page="0"]').click();
    await page.waitForFunction(() => document.querySelectorAll('.round-row').length === 20);
    await page.locator(`[data-round-id="${detail.id}"]`).click();
    await page.locator('.round-detail').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'round-detail-title');
    assert.deepEqual(await page.locator('.round-detail .game-player-name strong').allInnerTexts(), ['Priya Sharma', 'Bot 1', 'Me']);
    assert.equal(await page.locator('.round-detail .game-player[aria-current="true"]').count(), 1);
    assert.equal(await page.locator('.round-detail .game-player.winner .game-group').count(), 3);
    assert.match(await page.locator('.round-detail .game-player.winner .game-group').first().getAttribute('aria-label'), /^Pure sequence: A of spades/);
    assert.equal(await page.locator('.round-detail .game-player-dropped').count(), 1);
    assert.equal(await noOverflow(page), true);
    await modeShot(page, `my-rounds-detail-${width}`);
    await page.locator('[data-rounds-back]').click();
    await page.locator(`[data-round-id="${detail.id}"]`).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.roundId), detail.id);
    await page.locator(`[data-round-id="${id(3)}"]`).click();
    await page.locator('.round-history-state[role="alert"]').waitFor();
    assert.match(await page.locator('.round-history-state').innerText(), /no longer in your history/);
    await page.locator('#round-history-body [data-rounds-back]').click(); await page.locator('.round-row').first().waitFor();
    await page.keyboard.press('Escape'); assert.equal(await page.locator('#rounds-dialog').evaluate(d => d.open), false);
    assert.deepEqual(asked, ['offset=0', 'offset=20', 'offset=0', `id=${detail.id}`, 'offset=0', `id=${id(3)}`, 'offset=0']);
    assert.deepEqual(errors, []);
  });
}

test('my rounds opens from My Account and from a points-history round', async t => {
  const { page, errors } = await accountFixture(t, { width: 390, height: 844 });
  const rid = 'e'.repeat(32), asked = [];
  await page.route('http://rummy.test/api/rounds*', route => { asked.push(new URL(route.request().url()).search); return route.fulfill({ json: new URL(route.request().url()).searchParams.get('id')
    ? { id: rid, time: Date.now(), room: 'ABCDEF123456', round: 21, mode: 'points', target: 0, deal: 0, winnerName: 'Me', reason: 'last-player', won: true, players: 2, practice: false, penalty: 0, total: 20, dropped: false, earned: 100, gameOver: false, gameWinnerName: '', wonGame: false, indicator: null, groups: [], scores: [{ name: 'Me', you: true, winner: true, bot: false, penalty: 0, total: 20, dropped: false, hand: [] }, { name: 'Friend', you: false, winner: false, bot: false, penalty: 80, total: 90, dropped: false, hand: [] }] }
    : { rounds: [], total: 0, offset: 0 } }); });
  await page.route('http://rummy.test/api/profile*', async route => {
    return route.fulfill({ json: { id: 'me', avatar: null, name: 'Me', username: 'me', points: 12100, wins: 21, roundsPlayed: 21, historyFilter: 'all', historyTotal: 1, historyAllTotal: 1, historyOffset: 0,
      history: [{ id: `round:${rid}:me`, type: 'win', round: 21, room: 'ABCDEF123456', time: Date.now(), amount: 100, balance: 12100, opponents: 1, match: { winner: 'Me', penalty: 0, totalPenalty: 20, reason: 'last-player' } }] } });
  });
  await page.locator('[data-home]').click(); await page.locator('.home-dock').waitFor();
  await page.locator('.home-avatar').click(); await page.locator('#profile-content [data-open-rounds]').click();
  await page.locator('#rounds-dialog[open] .round-history-state', { hasText: 'No rounds yet' }).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#profile-dialog').evaluate(d => d.open), true, 'Closing My rounds returns to My Account.');
  await page.locator('#profile-content [data-profile-view="history"]').click(); await page.locator('.profile-event summary').first().click();
  await page.locator(`[data-open-round="${rid}"]`).click();
  await page.locator('.round-detail').waitFor();
  assert.match(await page.locator('#round-detail-title').innerText(), /You won/);
  assert.match(await page.locator('.round-detail-facts').innerText(), /\+100 play points/);
  assert.deepEqual(asked, ['?offset=0', `?id=${rid}`]);
  assert.deepEqual(errors, []);
});

// ---------- Drag to arrange and discard, sound and vibration ----------
const dragShots = process.env.DRAG_SCREENSHOT_DIR;
const dragShot = async (page, name) => { if (dragShots) { await mkdir(dragShots, { recursive: true }); await page.screenshot({ path: resolve(dragShots, `${name}.png`) }); } };
// Real touch input through the DevTools protocol: Chrome turns it into touch and pointer events, and scrolls natively.
async function touchDrag(page, from, to, { hold = 260, steps = 8 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: Math.round(p.x), y: Math.round(p.y) }] : [] });
  await touch('touchStart', from); await page.waitForTimeout(hold);
  let at = from;
  const moveTo = async target => { for (let i = 1; i <= steps; i++) await touch('touchMove', { x: at.x + (target.x - at.x) * i / steps, y: at.y + (target.y - at.y) * i / steps }); at = target; };
  if (to) await moveTo(to);
  return { moveTo, end: () => touch('touchEnd'), cancel: () => touch('touchCancel') };
}
const cardPoint = async (page, id, dx = cardTap.position.x, dy = cardTap.position.y) => { const box = await page.locator(`.hand-scroll [data-card="${id}"]`).boundingBox(); return { x: box.x + dx, y: box.y + dy }; };
// The right-hand edge of a group's last card: a drop there lands after it.
const groupEnd = async (page, key) => { const box = await page.locator(`.hand-scroll [data-group="${key}"] [data-card]`).last().boundingBox(); return { x: box.x + box.width - 6, y: box.y + box.height / 2 }; };
const nextPoll = async (page, room, change = () => {}) => { change(); room.version++; await page.waitForTimeout(1500); };

for (const [width, height] of [[390, 844], [844, 390]]) {
  test(`touch drag reorders a group and the order survives a poll and a reload at ${width}x${height}`, async t => {
    const { page, room, requests, errors } = await fixture(t, { width, height }, false, {}, { touch: true });
    await makeGroup(page, ['card-0', 'card-1', 'card-2']);
    assert.deepEqual(await groupIds(page, '0'), ['card-0', 'card-1', 'card-2']);
    // Hold card-0 and lift it, then carry it past card-2: the lifted card follows and the marker sits after card-2.
    // Targets are measured after the lift, once the + zone for a new group has appeared.
    const from = await cardPoint(page, 'card-0'), drag = await touchDrag(page, from, { x: from.x, y: from.y - 16 }, { steps: 2 });
    await drag.moveTo(await groupEnd(page, '0'));
    assert.equal(await page.locator('#player-hand-panel.dragging').count(), 1);
    assert.equal(await page.locator('body > .drag-ghost').count(), 1);
    assert.equal(await page.locator('.drop-marker:not([hidden])').count(), 1);
    await dragShot(page, `mid-drag-${width}x${height}`);
    await drag.end();
    assert.deepEqual(await groupIds(page, '0'), ['card-1', 'card-2', 'card-0']);
    assert.equal(await page.locator('.drag-ghost, .drop-marker').count(), 0);
    // A poll with a new table version redraws the hand in the same order, and so does a reload.
    await nextPoll(page, room, () => room.messages.push({ id: 'p1', name: 'Friend', playerId: 'other', text: 'hi', time: Date.now() }));
    assert.deepEqual(await groupIds(page, '0'), ['card-1', 'card-2', 'card-0']);
    await page.reload(); await page.locator('#connection').waitFor(); await page.locator('.hand-scroll [data-group="0"]').waitFor();
    assert.deepEqual(await groupIds(page, '0'), ['card-1', 'card-2', 'card-0']);
    assert.equal(requests.length, 0); assert.deepEqual(errors, []);
  });

  test(`touch drag to the open pile discards that card once during your discard phase at ${width}x${height}`, async t => {
    const { page, requests, errors } = await fixture(t, { width, height }, false, {}, { touch: true });
    await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
    const pile = await center(page.locator('.open-pile'));
    const drag = await touchDrag(page, await cardPoint(page, 'card-5'), pile);
    assert.equal(await page.locator('.open-pile.discard-ready.drop-target').count(), 1);
    await dragShot(page, `discard-target-${width}x${height}`);
    await drag.end();
    await page.waitForFunction(() => !document.querySelector('[data-card="card-5"]'));
    const discards = requests.filter(r => r.action === 'discard');
    assert.equal(discards.length, 1); assert.equal(discards[0].cardId, 'card-5');
    assert.deepEqual(requests.map(r => r.action), ['draw', 'discard']);
    assert.equal(await page.locator('.drag-ghost, .drag-return, .discard-ready').count(), 0);
    assert.deepEqual(errors, []);
  });
}

test('a touch tap selects without dragging, and an early touch move scrolls instead of lifting the card', async t => {
  const { page, requests, errors } = await fixture(t, { width: 390, height: 844 }, false, {}, { touch: true });
  await page.touchscreen.tap(...Object.values(await cardPoint(page, 'card-3')));
  await page.locator('[data-card="card-3"][aria-pressed="true"]').waitFor();
  assert.equal(await page.locator('#player-hand-panel.dragging').count(), 0);
  // Moving at once (no hold) never lifts the card.
  const from = await cardPoint(page, 'card-6');
  const swipe = await touchDrag(page, from, { x: from.x - 60, y: from.y }, { hold: 20 });
  assert.equal(await page.locator('#player-hand-panel.dragging, .drag-ghost').count(), 0);
  await swipe.end();
  assert.equal(await page.locator('[data-card="card-6"]').getAttribute('aria-pressed'), 'false');
  // A hold released without moving is a tap.
  const hold = await touchDrag(page, await cardPoint(page, 'card-7'), null, { hold: 300 });
  assert.equal(await page.locator('[data-card="card-7"].drag-armed').count(), 1);
  await hold.end();
  await page.locator('[data-card="card-7"][aria-pressed="true"]').waitFor();
  assert.equal(await page.locator('[data-card="card-3"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.drag-ghost, .drag-armed').count(), 0);
  assert.equal(requests.length, 0); assert.deepEqual(errors, []);
});

test('drag moves a card into another group at a position and out to Ungrouped, which keeps its order', async t => {
  const { page, room, requests, errors } = await fixture(t, { width: 1280, height: 900 });
  await makeGroup(page, ['card-0', 'card-1', 'card-2']); await makeGroup(page, ['card-3', 'card-4']);
  // Into group 1, before card-3.
  await liftCard(page, 'card-1');
  const before = await cardPoint(page, 'card-3', 2, 30);
  await page.mouse.move(before.x, before.y, { steps: 8 });
  assert.equal(await page.locator('[data-group="1"].drop-target').count(), 1);
  await page.mouse.up();
  assert.deepEqual(await groupIds(page, '0'), ['card-0', 'card-2']);
  assert.deepEqual(await groupIds(page, '1'), ['card-1', 'card-3', 'card-4']);
  // Out to Ungrouped, at the front.
  await liftCard(page, 'card-4');
  const front = await cardPoint(page, 'card-5', 2, 30);
  await page.mouse.move(front.x, front.y, { steps: 8 }); await page.mouse.up();
  assert.deepEqual(await groupIds(page, '1'), ['card-1', 'card-3']);
  assert.deepEqual((await groupIds(page, 'loose')).slice(0, 3), ['card-4', 'card-5', 'card-6']);
  // Reordering Ungrouped sticks through a poll and a reload.
  await liftCard(page, 'card-5');
  const late = await cardPoint(page, 'card-12', 2, 30);
  await page.mouse.move(late.x, late.y, { steps: 10 }); await page.mouse.up();
  const loose = ['card-4', 'card-6', 'card-7', 'card-8', 'card-9', 'card-10', 'card-11', 'card-5', 'card-12'];
  assert.deepEqual(await groupIds(page, 'loose'), loose);
  await nextPoll(page, room);
  assert.deepEqual(await groupIds(page, 'loose'), loose);
  await page.reload(); await page.locator('.hand-scroll [data-group="loose"]').waitFor();
  assert.deepEqual(await groupIds(page, 'loose'), loose);
  assert.deepEqual(await groupIds(page, '1'), ['card-1', 'card-3']);
  assert.equal(requests.length, 0); assert.deepEqual(errors, []);
});

test('a drag to the open pile when discarding is not legal sends nothing and the card snaps back', async t => {
  const { page, room, requests, errors } = await fixture(t, { width: 390, height: 844 }, false, {}, { touch: true });
  const pile = await center(page.locator('.open-pile'));
  // Your turn, but you have not drawn yet.
  let drag = await touchDrag(page, await cardPoint(page, 'card-2'), pile);
  assert.equal(await page.locator('.open-pile.discard-ready, .open-pile.drop-target').count(), 0);
  await drag.end();
  assert.equal(await page.locator('.drag-ghost').count(), 0);
  assert.equal(await page.locator('[data-card="card-2"]').count(), 1);
  // Not your turn.
  await nextPoll(page, room, () => { room.turn = 'other'; room.phase = 'discard'; });
  drag = await touchDrag(page, await cardPoint(page, 'card-2'), pile);
  assert.equal(await page.locator('.open-pile.discard-ready').count(), 0);
  await drag.end();
  // The card you just took from the open pile cannot go straight back.
  await nextPoll(page, room, () => { room.turn = 'me'; room.phase = 'discard'; room.drawnOpen = 'card-2'; });
  drag = await touchDrag(page, await cardPoint(page, 'card-2'), pile);
  assert.equal(await page.locator('.open-pile.discard-ready').count(), 0);
  await drag.end();
  assert.deepEqual(await page.locator('.hand-scroll [data-card]').evaluateAll(els => els.map(el => el.dataset.card)), room.hand.map(c => c.id));
  assert.deepEqual(requests, []); assert.deepEqual(errors, []);
});

test('a poll arriving mid-drag keeps the lifted card and the drag still drops', async t => {
  const { page, room, requests, errors } = await fixture(t, { width: 390, height: 844 });
  await makeGroup(page, ['card-0', 'card-1', 'card-2']); await makeGroup(page, ['card-3', 'card-4']);
  await liftCard(page, 'card-0');
  await page.evaluate(() => { document.querySelector('.hand-scroll [data-card="card-0"]').dataset.marked = 'yes'; });
  const end = await groupEnd(page, '1');
  await page.mouse.move(end.x, end.y, { steps: 4 });
  // A new table version arrives (chat and the turn passes) while the card is still held.
  await nextPoll(page, room, () => { room.turn = 'other'; room.messages.push({ id: 'mid', name: 'Friend', playerId: 'other', text: 'still here', time: Date.now() }); });
  assert.equal(await page.locator('body > .drag-ghost').count(), 1);
  assert.equal(await page.locator('#player-hand-panel.dragging').count(), 1);
  assert.equal(await page.locator('.hand-scroll [data-card="card-0"].drag-source[data-marked="yes"]').count(), 1, 'the held card is the same element');
  assert.match(await page.locator('#turn-guide-title').innerText(), /Friend is playing/, 'the rest of the table updated');
  await page.mouse.move(end.x + 1, end.y, { steps: 2 }); await page.mouse.up();
  assert.deepEqual(await groupIds(page, '1'), ['card-3', 'card-4', 'card-0']);
  assert.equal(await page.locator('[data-marked]').count(), 0, 'the hand is redrawn after the drop');
  assert.equal(await page.locator('.drag-ghost, #player-hand-panel.dragging').count(), 0);
  assert.equal(requests.length, 0); assert.deepEqual(errors, []);
});

test('Sound and Vibration toggles persist and Test sound plays', async t => {
  const init = () => { window.__soundLog = []; };
  const { page, errors } = await fixture(t, { width: 390, height: 844 }, false, {}, { init });
  await open(page, 'Settings');
  const soundBox = page.getByLabel('Sound', { exact: true }), vibrationBox = page.getByLabel('Vibration', { exact: true });
  assert.equal(await soundBox.isChecked(), true); assert.equal(await vibrationBox.isChecked(), true);
  await page.locator('[data-action="test-sound"]').click();
  assert.deepEqual(await page.evaluate(() => window.__soundLog), ['turn']);
  await dragShot(page, 'settings-sound-vibration');
  await soundBox.uncheck(); await vibrationBox.uncheck();
  await page.reload(); await page.locator('#connection').waitFor();
  await open(page, 'Settings');
  assert.equal(await page.getByLabel('Sound', { exact: true }).isChecked(), false);
  assert.equal(await page.getByLabel('Vibration', { exact: true }).isChecked(), false);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('mr-preferences'))), { sound: false, vibration: false });
  assert.deepEqual(errors, []);
});

test('the Vibration toggle is hidden where the browser cannot vibrate', async t => {
  const { page, errors } = await fixture(t, { width: 390, height: 844 }, false, {}, { init: () => { delete Navigator.prototype.vibrate; } });
  await open(page, 'Settings');
  assert.equal(await page.getByLabel('Sound', { exact: true }).count(), 1);
  assert.equal(await page.locator('[data-preference="vibration"]').count(), 0);
  assert.deepEqual(errors, []);
});

test('the turn-start chime and vibration fire once per real turn start, never on polls, reloads or switches', async t => {
  const init = () => { window.__soundLog = []; window.__vibrations = []; Navigator.prototype.vibrate = function (p) { window.__vibrations.push(p); return true; }; };
  const { page, room, errors } = await fixture(t, { width: 390, height: 844 }, true, { turn: 'other' }, { init });
  const log = () => page.evaluate(() => window.__soundLog.filter(cue => cue !== 'tick'));
  await page.waitForTimeout(1500);
  assert.deepEqual(await log(), []);
  // Your turn starts: one chime and one vibration, and repeated polls add nothing.
  await nextPoll(page, room, () => { room.turn = 'me'; room.deadline = Date.now() + 60000; });
  assert.deepEqual(await log(), ['turn']);
  assert.deepEqual(await page.evaluate(() => window.__vibrations), [[40, 60, 40]]);
  await page.waitForTimeout(1300);
  await nextPoll(page, room);
  assert.deepEqual(await log(), ['turn']);
  // Drawing is a card flick, not another turn start; discarding passes the turn.
  await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
  await page.locator('[data-card="card-0"]').click(cardTap); await page.locator('[data-action="discard"]').click();
  await page.waitForFunction(() => !document.querySelector('[data-card="card-0"]'));
  assert.deepEqual(await log(), ['turn', 'draw', 'discard']);
  // Switching to a table where it is already your turn, and back, plays nothing.
  await page.locator('[data-switch-table="BBBBBB123456"]').click(); await page.waitForURL('**/?room=BBBBBB123456');
  await page.locator(`[data-switch-table="${room.code}"]`).click(); await page.waitForURL(`**/?room=${room.code}`);
  await page.waitForTimeout(1300);
  assert.deepEqual(await log(), ['turn', 'draw', 'discard']);
  // The next real turn start chimes again; a reload while it is your turn does not.
  await nextPoll(page, room, () => { room.turn = 'me'; room.phase = 'draw'; room.deadline = Date.now() + 60000; });
  assert.deepEqual(await log(), ['turn', 'draw', 'discard', 'turn']);
  await page.reload(); await page.locator('#connection').waitFor(); await page.waitForTimeout(1500);
  assert.deepEqual(await log(), []);
  // With Sound off, a turn start is silent.
  await page.evaluate(() => localStorage.setItem('mr-preferences', JSON.stringify({ sound: false })));
  await page.reload(); await page.locator('#connection').waitFor();
  await nextPoll(page, room, () => { room.turn = 'other'; });
  await nextPoll(page, room, () => { room.turn = 'me'; room.deadline = Date.now() + 60000; });
  assert.deepEqual(await log(), []);
  assert.deepEqual(errors, []);
});

test('the last ten seconds of your turn tick once a second and vibrate once', async t => {
  const init = () => { window.__soundLog = []; window.__vibrations = []; Navigator.prototype.vibrate = function (p) { window.__vibrations.push(p); return true; }; };
  const { page, errors } = await fixture(t, { width: 390, height: 844 }, false, { deadline: Date.now() + 13000 }, { init });
  await page.waitForTimeout(6000);
  const ticks = await page.evaluate(() => window.__soundLog.filter(cue => cue === 'tick').length);
  assert.ok(ticks >= 2 && ticks <= 4, `ticks in the last seconds: ${ticks}`);
  assert.deepEqual(await page.evaluate(() => window.__vibrations), [[90]]);
  assert.deepEqual(errors, []);
});

test('a poll arriving mid touch drag keeps the held card and the page does not scroll under it', async t => {
  const { page, room, requests, errors } = await fixture(t, { width: 390, height: 844 }, false, {}, { touch: true });
  await makeGroup(page, ['card-0', 'card-1', 'card-2']); await makeGroup(page, ['card-3', 'card-4']);
  const from = await cardPoint(page, 'card-1'), drag = await touchDrag(page, from, { x: from.x, y: from.y - 16 }, { steps: 2 });
  const scrollY = await page.evaluate(() => scrollY);
  await nextPoll(page, room, () => { room.messages.push({ id: 'mid', name: 'Friend', playerId: 'other', text: 'hello', time: Date.now() }); });
  assert.equal(await page.locator('body > .drag-ghost').count(), 1);
  await drag.moveTo(await groupEnd(page, '1'));
  assert.equal(await page.locator('[data-group="1"].drop-target').count(), 1);
  assert.equal(await page.evaluate(() => scrollY), scrollY);
  await drag.end();
  assert.deepEqual(await groupIds(page, '0'), ['card-0', 'card-2']);
  assert.deepEqual(await groupIds(page, '1'), ['card-3', 'card-4', 'card-1']);
  assert.equal(await page.locator('.drag-ghost, #player-hand-panel.dragging').count(), 0);
  assert.equal(requests.length, 0); assert.deepEqual(errors, []);
});
