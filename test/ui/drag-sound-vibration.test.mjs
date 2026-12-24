// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
// Run: npm install --no-save playwright && npx playwright install chromium
//      npm run test:ui
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardPoint, cardTap, dragShot, fixture, groupEnd, groupIds, liftCard, makeGroup, nextPoll, open, touchDrag } from './helpers.mjs';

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
  // The browser takes a while to open, so compare with the time really left instead of a fixed count.
  const deadline = Date.now() + 16000, { page, errors } = await fixture(t, { width: 390, height: 844 }, false, { deadline }, { init });
  await page.waitForTimeout(Math.max(0, deadline - 5500 - Date.now()));
  const { ticks, left } = await page.evaluate(end => ({ ticks: window.__soundLog.filter(cue => cue === 'tick').length, left: Math.ceil((end - Date.now()) / 1000) }), deadline);
  assert.ok(ticks >= 2 && Math.abs(ticks - (10 - left)) <= 1, `${ticks} ticks with ${left} s left`);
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
