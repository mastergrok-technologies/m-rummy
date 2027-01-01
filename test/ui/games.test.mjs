// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountFixture, modeShot, noOverflow } from './helpers.mjs';

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
  test(`choosing and playing Tic Tac Toe at ${viewport.width}px`, async t => {
    const { page, errors } = await accountFixture(t, viewport), sent = [], headers = [];
    const room = { kind: 'tictactoe', code: '12345', version: 1, round: 1, status: 'playing', phase: 'play', me: 'me', host: 'me', turn: 'me', min: 2, max: 2, deadline: Date.now() + 60000, turnSeconds: 60, hand: [], history: [], messages: [], activity: [], result: null,
      players: [{ id: 'me', name: 'Me', bot: false, total: 0, presence: 'online' }, { id: 'bot-1', name: 'Bot 1', bot: true, level: 'medium', total: 0, presence: 'bot' }], play: { cells: Array(9).fill(''), marks: { me: 'X', 'bot-1': 'O' }, last: null }, account: { id: 'me', name: 'Me', points: 12100, wins: 21, roundsPlayed: 21, games: {} } };
    const view = () => ({ ...room, serverTime: Date.now() });
    await page.locator('[data-home]').click(); await page.locator('[data-home-tab="points"]').click();
    await page.route('http://rummy.test/api/**', call => {
      const path = new URL(call.request().url()).pathname, input = call.request().method() === 'POST' ? call.request().postDataJSON() : null; headers.push(call.request().headers()['x-games']);
      if (input) sent.push([path, input]);
      if (path === '/api/tables') return call.fulfill({ json: { tables: [{ code: room.code, kind: room.kind, max: 2, version: room.version, round: 1, status: room.status, phase: 'play', deadline: room.deadline, yourTurn: room.turn === 'me', dropped: false, playerCount: 2 }], active: view(), account: room.account, tableLimit: 1, serverTime: Date.now() } });
      if (path === '/api/action' && input.action === 'move') {
        room.version++; room.play.cells[input.cell] = 'X'; room.play.last = input.cell;
        if (input.cell === 2) Object.assign(room, { status: 'finished', turn: null, result: { winner: 'me', winnerName: 'Me', reason: 'line', line: [0, 1, 2] } });
      }
      return call.fulfill({ json: path === '/api/friends' ? { friends: [], people: [], requests: [], invites: [] } : view() });
    });
    await page.locator('[data-pick-game="tictactoe"]').click(); await page.locator('[data-play-bot]').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.pickGame), 'tictactoe'); assert.equal(await noOverflow(page), true); await modeShot(page, `games-home-${viewport.width}`);
    await page.locator('[data-play-bot]').click(); await page.locator('.ttt-board').waitFor();
    assert.deepEqual(sent[0], ['/api/create', { game: 'tictactoe', bot: 'medium' }]); assert.ok(headers.every(value => value === 'tictactoe'));
    assert.equal(await page.evaluate(() => !!document.fullscreenElement), false); assert.equal(await noOverflow(page), true);
    for (const cell of await page.locator('.ttt-cell').all()) { const box = await cell.boundingBox(); assert.ok(box.width >= 44 && Math.abs(box.width - box.height) < 1, JSON.stringify(box)); }
    await page.locator('.ttt-cell').nth(0).focus(); await page.keyboard.press('Enter'); await page.locator('.ttt-cell.ttt-X').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'game-status'); // The square taken is disabled now.
    await page.locator('.ttt-cell').nth(1).click(); await page.locator('.ttt-cell').nth(2).click(); await page.locator('#game-status', { hasText: 'You win!' }).waitFor();
    assert.equal(await page.locator('.ttt-win').count(), 3); await modeShot(page, `games-won-${viewport.width}`);
    await page.locator('[data-panel="settings"]').click(); assert.equal(await page.locator('#game-panel-content [data-settings-panel]').count(), 0); assert.equal(await page.locator('#game-panel-content [data-preference="sound"]').count(), 1);
    assert.deepEqual(errors, []);
  });
}
