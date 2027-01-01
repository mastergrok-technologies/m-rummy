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
    assert.deepEqual(sent[0], ['/api/create', { game: 'tictactoe', bot: 'medium' }]); assert.ok(headers.every(value => value === 'tictactoe,ludo,tambola,teenpatti,mafia,antakshari'));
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

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
  test(`rolling and moving in Ludo at ${viewport.width}px`, async t => {
    const { page, errors } = await accountFixture(t, viewport), moves = [];
    const room = { kind: 'ludo', code: '12345', version: 1, round: 1, status: 'playing', phase: 'roll', me: 'me', host: 'me', turn: 'me', min: 2, max: 4, deadline: Date.now() + 60000, turnSeconds: 60, hand: [], history: [], messages: [], activity: [], result: null,
      players: ['me', 'b1', 'b2', 'b3'].map((id, i) => ({ id, name: i ? `Practice Bot ${i}` : 'Me', bot: !!i, level: 'medium', total: 0, presence: i ? 'bot' : 'online' })),
      play: { colors: { me: 0, b1: 1, b2: 2, b3: 3 }, tokens: { me: [3, -1, 10, -1], b1: [5, 5, -1, -1], b2: [0, -1, -1, -1], b3: [56, 56, 56, 40] }, dice: null, sixes: 0, rolls: { b1: 2, b2: 6, b3: 4 }, last: { id: 'b3', dice: 4, what: 'move' }, moves: [] }, account: { id: 'me', name: 'Me', points: 12100, wins: 21, roundsPlayed: 21, games: {} } };
    const view = () => ({ ...room, serverTime: Date.now() });
    await page.locator('[data-home]').click(); await page.locator('[data-home-tab="points"]').click();
    await page.route('http://rummy.test/api/**', call => {
      const path = new URL(call.request().url()).pathname, input = call.request().method() === 'POST' ? call.request().postDataJSON() : null;
      if (path === '/api/tables') return call.fulfill({ json: { tables: [], active: view(), account: room.account, tableLimit: 1, serverTime: Date.now() } });
      if (path === '/api/create') moves.push(input);
      if (path === '/api/action') { moves.push(input); room.version++; if (input.roll) Object.assign(room, { phase: 'move', play: { ...room.play, dice: 6, moves: [0, 1, 2, 3] } }); else Object.assign(room, { phase: 'roll', play: { ...room.play, dice: null, moves: [], tokens: { ...room.play.tokens, me: [9, -1, 10, -1] }, last: { id: 'me', dice: 6, what: 'move' } } }); }
      return call.fulfill({ json: path === '/api/friends' ? { friends: [], people: [], requests: [], invites: [] } : view() });
    });
    await page.locator('[data-pick-game="ludo"]').click(); await page.locator('[data-bot-count="3"]').click(); await page.locator('[data-play-bot]').click(); await page.locator('.ludo-board').waitFor();
    assert.deepEqual(moves[0], { game: 'ludo', bot: 'medium', bots: 3 }); assert.equal(await noOverflow(page), true);
    const board = await page.locator('.ludo-board').boundingBox(); assert.ok(Math.abs(board.width - board.height) < 1 && board.width >= 280, JSON.stringify(board));
    // Every token is inside the board, on its own spot.
    const spots = await page.locator('.ludo-token').evaluateAll(all => all.map(el => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), r.width]; })); assert.equal(spots.length, 16); assert.equal(new Set(spots.map(([x, y]) => `${x},${y}`)).size, 16);
    for (const [x, y] of spots) assert.ok(x >= board.x - 2 && y >= board.y - 2 && x < board.x + board.width && y < board.y + board.height);
    for (const name of await page.locator('.game-seat-name small').all()) assert.ok((await name.boundingBox()).height < 22);
    await page.locator('.ludo-die-ready').click(); await page.locator('#game-status', { hasText: 'You rolled 6' }).waitFor(); assert.equal(await page.locator('.ludo-movable').count(), 4); await modeShot(page, `ludo-${viewport.width}`);
    const box = await page.locator('.ludo-movable').first().boundingBox(); await page.mouse.click(box.x + box.width / 2, box.y + box.height + 7); // Just beside the token still counts.
    await page.locator('#game-status', { hasText: 'Roll the dice' }).waitFor(); assert.equal(moves.at(-1).token, 0); assert.deepEqual(errors, []);
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
  test(`marking and claiming in Tambola at ${viewport.width}px`, async t => {
    const { page, errors } = await accountFixture(t, viewport), moves = [];
    await page.addInitScript(() => { window.said = []; speechSynthesis.speak = words => window.said.push(words.text); }); await page.evaluate(() => { window.said = []; speechSynthesis.speak = words => window.said.push(words.text); });
    const room = { kind: 'tambola', code: '12345', version: 1, round: 1, status: 'playing', phase: 'play', me: 'me', host: 'me', turn: null, min: 2, max: 10, deadline: Date.now() + 6000, turnSeconds: 60, hand: [], history: [], messages: [], activity: [], result: null,
      players: Array.from({ length: 10 }, (_, i) => ({ id: i ? `p${i}` : 'me', name: i ? `Player number ${i}` : 'Me', bot: false, total: 0, presence: 'online' })),
      play: { ticket: [[1, 0, 20, 0, 40, 0, 60, 0, 80], [0, 11, 0, 31, 0, 51, 0, 71, 81], [2, 12, 0, 32, 0, 52, 61, 0, 90]].map((row, i) => i === 2 ? [2, 12, 0, 32, 0, 52, 0, 0, 90] : row), called: [5, 20], wins: {}, last: null, open: ['five', 'top', 'middle', 'bottom', 'house'], waiting: false }, account: { id: 'me', name: 'Me', points: 12100, wins: 21, roundsPlayed: 21, games: {} } };
    const view = () => ({ ...room, serverTime: Date.now() });
    await page.locator('[data-home]').click(); await page.locator('[data-home-tab="points"]').click();
    await page.route('http://rummy.test/api/**', call => {
      const path = new URL(call.request().url()).pathname, input = call.request().method() === 'POST' ? call.request().postDataJSON() : null;
      if (path === '/api/tables') return call.fulfill({ json: { tables: [], active: view(), account: room.account, tableLimit: 1, serverTime: Date.now() } });
      if (path === '/api/action') { moves.push(input); room.version++; if (input.claim === 'house') Object.assign(room, { status: 'finished', result: { winner: 'me', winners: ['me', 'p1'], names: ['Me', 'Player number 1'], winnerName: 'Me', reason: 'house' } }); else room.play = { ...room.play, waiting: true, last: { what: 'wrong', id: 'me', name: 'Me', prize: input.claim } }; }
      return call.fulfill({ json: path === '/api/friends' ? { friends: [], people: [], requests: [], invites: [] } : view() });
    });
    await page.locator('[data-pick-game="tambola"]').click(); await page.locator('[data-play-bot]').click(); await page.locator('.tambola-ticket').waitFor(); assert.equal(await noOverflow(page), true);
    for (const number of await page.locator('.tambola-number').all()) { const box = await number.boundingBox(); assert.ok(box.width >= 32 && box.height >= 44, JSON.stringify(box)); }
    await page.locator('[data-mark="40"]').click(); await page.locator('#toast', { hasText: '40 has not been called yet' }).waitFor(); await page.locator('[data-mark="20"]').focus(); await page.keyboard.press('Enter');
    assert.equal(await page.locator('.tambola-marked').count(), 1); assert.equal(await page.evaluate(() => document.activeElement.dataset.mark), '20'); assert.equal(moves.length, 0); // Marks stay on this device.
    await page.locator('[data-local-toggle="aloud"]').click(); await page.locator('.tambola-all summary').click();
    room.play = { ...room.play, called: [5, 20, 7] }; room.version++; await page.locator('#game-status', { hasText: 'Number 7' }).waitFor(); assert.equal(await page.evaluate(() => said.at(-1)), 'Single number 7'); assert.equal(await page.locator('.tambola-all').evaluate(el => el.open), true); await modeShot(page, `tambola-${viewport.width}`);
    await page.locator('.tambola-prize').nth(1).click(); await page.locator('.game-note', { hasText: 'You claimed Top Line too early' }).waitFor(); assert.equal(await page.locator('.tambola-prize:not([disabled])').count(), 0);
    room.play = { ...room.play, waiting: false }; room.version++; await page.locator('.tambola-prize:not([disabled])').last().click(); await page.locator('#game-status', { hasText: 'You share the win' }).waitFor(); assert.equal(await page.locator('[data-action="start"]').isEnabled(), true); assert.deepEqual(errors, []);
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
  test(`looking, betting and a show in Teen Patti at ${viewport.width}px`, async t => {
    const { page, errors } = await accountFixture(t, viewport), moves = [], ids = ['me', 'p1', 'p2', 'p3', 'p4', 'p5'], each = value => Object.fromEntries(ids.map(id => [id, value]));
    const room = { kind: 'teenpatti', code: '12345', version: 1, round: 1, status: 'playing', phase: 'bet', me: 'me', host: 'me', turn: 'me', min: 3, max: 6, deadline: Date.now() + 60000, turnSeconds: 60, hand: [], history: [], messages: [], activity: [], result: null,
      players: ids.map((id, i) => ({ id, name: i ? `Player number ${i}` : 'Me', bot: false, total: 0, presence: 'online' })),
      play: { pot: 60, limit: 1000, stake: 10, real: true, put: each(10), seen: {}, packed: {}, dealt: true, hand: null, handName: null, left: 990, compared: {}, side: null, last: null, options: { pack: true, bet: 10, raise: 20 } }, account: { id: 'me', name: 'Me', points: 1000, wins: 0, roundsPlayed: 0, games: {} } };
    const hand = [{ suit: 'S', rank: 1 }, { suit: 'H', rank: 1 }, { suit: 'D', rank: 10 }], view = () => ({ ...room, serverTime: Date.now() }), move = name => page.locator(`[data-game-move='{"move":"${name}"}']`);
    await page.locator('[data-home]').click(); await page.locator('[data-home-tab="points"]').click();
    await page.route('http://rummy.test/api/**', call => {
      const path = new URL(call.request().url()).pathname, input = call.request().method() === 'POST' ? call.request().postDataJSON() : null;
      if (path === '/api/tables') return call.fulfill({ json: { tables: [], active: view(), account: room.account, tableLimit: 1, serverTime: Date.now() } });
      if (path === '/api/create') moves.push(input);
      if (path === '/api/action') {
        moves.push(input.move); room.version++;
        if (input.move === 'see') room.play = { ...room.play, hand, handName: 'Pair', seen: { me: true }, options: { pack: true, bet: 20, raise: 40, side: 20 } };
        else Object.assign(room, { status: 'finished', turn: null, play: { ...room.play, options: {} }, result: { winner: 'me', winners: ['me'], names: ['Me'], winnerName: 'Me', reason: 'limit', pot: 1000, real: true, hands: Object.fromEntries(ids.map(id => [id, { cards: hand, name: 'Pair' }])), deltas: { me: 800 } } });
      }
      return call.fulfill({ json: path === '/api/friends' ? { friends: [], people: [], requests: [], invites: [] } : view() });
    });
    await page.locator('[data-pick-game="teenpatti"]').click(); await page.locator('[data-bot-count="5"]').click(); await page.locator('[data-play-bot]').click(); await page.locator('.patti-mine').waitFor(); assert.equal(moves[0].bots, 5);
    assert.equal(await page.locator('.patti-back').count(), 3); assert.equal(await noOverflow(page), true); await move('see').click(); await page.locator('[aria-label="ace of spades"]').waitFor(); assert.equal(await move('see').count(), 0);
    for (const button of await page.locator('.patti-actions button').all()) { const box = await button.boundingBox(); assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= viewport.width, JSON.stringify(box)); }
    for (const badge of await page.locator('.patti-badge').all()) { const box = await badge.boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= viewport.width, 'every player stays in view'); }
    await modeShot(page, `teenpatti-${viewport.width}`); await move('bet').focus(); await page.keyboard.press('Enter'); await page.locator('#game-status', { hasText: 'You win the pot of 1,000' }).waitFor();
    assert.equal(await page.locator('.patti-hands li').count(), 6); assert.equal(await page.locator('.patti-change').innerText(), '+800 play points'); assert.equal(await noOverflow(page), true); assert.deepEqual(moves.slice(1), ['see', 'bet']); assert.deepEqual(errors, []);
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
  test(`a night, the talk and a vote in Mafia at ${viewport.width}px`, async t => {
    const { page, errors } = await accountFixture(t, viewport), moves = [], ids = ['me', ...Array.from({ length: 11 }, (_, i) => `p${i + 1}`)], others = ids.slice(1);
    const room = { kind: 'mafia', code: '12345', version: 1, round: 1, status: 'playing', phase: 'night', me: 'me', host: 'me', turn: null, min: 5, max: 12, deadline: Date.now() + 40000, turnSeconds: 60, hand: [], history: [], messages: [], activity: [], result: null,
      players: ids.map((id, i) => ({ id, name: i ? `Player number ${i}` : 'Me', bot: false, total: 0, presence: 'online' })),
      play: { day: 1, role: 'detective', mafia: 3, town: ids.map((id, i) => ({ id, name: i ? `Player number ${i}` : 'Me', out: null, role: i ? null : 'detective' })), targets: others, picks: {}, checks: {}, ready: [], need: 7, votes: {}, news: [] }, account: { id: 'me', name: 'Me', points: 1000, wins: 0, roundsPlayed: 0, games: {} } };
    const view = () => ({ ...room, serverTime: Date.now() }), change = (play, more) => { room.play = { ...room.play, ...play }; Object.assign(room, more); room.version++; };
    await page.locator('[data-home]').click(); await page.locator('[data-home-tab="points"]').click();
    await page.route('http://rummy.test/api/**', call => {
      const path = new URL(call.request().url()).pathname, input = call.request().method() === 'POST' ? call.request().postDataJSON() : null;
      if (path === '/api/tables') return call.fulfill({ json: { tables: [], active: view(), account: room.account, tableLimit: 1, serverTime: Date.now() } });
      if (path === '/api/action') { const { pick, ready, vote } = input; moves.push(pick || vote || 'ready'); if (pick) change({ picks: { me: pick }, checks: { [pick]: true }, targets: [] }); if (ready) change({ ready: ['me'] }); if (vote) change({ votes: { me: vote, p2: 'p3' } }); }
      return call.fulfill({ json: path === '/api/friends' ? { friends: [], people: [], requests: [], invites: [] } : view() });
    });
    await page.locator('[data-pick-game="mafia"]').click(); await page.locator('[data-play-bot]').click(); await page.locator('.mafia-night').waitFor(); assert.equal(await noOverflow(page), true); assert.equal(await page.locator('.game-seats').isVisible(), false);
    for (const button of await page.locator('button.mafia-person').all()) assert.ok((await button.boundingBox()).height >= 44); await modeShot(page, `mafia-night-${viewport.width}`);
    await page.locator('.mafia-role summary').click(); await page.locator('button.mafia-person').nth(2).focus(); await page.keyboard.press('Enter'); await page.locator('.mafia-prompt', { hasText: 'Player number 3 is Mafia!' }).waitFor(); assert.equal(await page.locator('.mafia-role').evaluate(el => el.open), false); // A hidden role stays hidden.
    change({ news: [{ day: 1, what: 'killed', id: 'p1', name: 'Player number 1', role: 'villager', votes: {} }], picks: {}, town: room.play.town.map(one => one.id === 'p1' ? { ...one, out: 'killed', role: 'villager' } : one) }, { phase: 'day' });
    await page.locator('.game-note', { hasText: 'Player number 1 (Villager) was killed' }).waitFor(); await page.getByRole('button', { name: 'Ready to vote' }).click(); await page.getByRole('button', { name: 'Waiting to vote · 1 of 7' }).waitFor();
    change({ targets: [...others.slice(1), 'none'], ready: [] }, { phase: 'vote' }); await page.locator('#game-status', { hasText: 'Time to vote' }).waitFor(); await page.locator('button.mafia-person', { hasText: 'number 3' }).click(); await page.locator('.mafia-votes', { hasText: '2 votes: You, Player number 2' }).waitFor(); await modeShot(page, `mafia-vote-${viewport.width}`);
    change({ targets: [] }, { status: 'finished', result: { winner: null, winners: ['me'], names: ['Me'], reason: 'town' } }); await page.locator('#game-status', { hasText: 'The town wins. So do you!' }).waitFor(); assert.equal(await page.locator('.game-seats').isVisible(), true); assert.equal(await noOverflow(page), true); assert.deepEqual(moves, ['p3', 'ready', 'p3']); assert.deepEqual(errors, []);
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
  test(`singing and voting in Antakshari at ${viewport.width}px`, async t => {
    const { page, errors } = await accountFixture(t, viewport), moves = [], ids = ['me', ...Array.from({ length: 9 }, (_, i) => `p${i + 1}`)], each = value => Object.fromEntries(ids.map(id => [id, value]));
    const room = { kind: 'antakshari', code: '12345', version: 1, round: 1, status: 'playing', phase: 'sing', me: 'me', host: 'me', turn: 'me', min: 3, max: 10, deadline: Date.now() + 90000, turnSeconds: 60, hand: [], history: [], messages: [], activity: [], result: null,
      players: ids.map((id, i) => ({ id, name: i ? `Player number ${i}` : 'Me', bot: false, total: 0, presence: 'online' })),
      play: { letter: 'M', next: null, singer: 'me', turns: each(1), songs: each(1), of: 3, votes: {}, news: [] }, account: { id: 'me', name: 'Me', points: 1000, wins: 0, roundsPlayed: 0, games: {} } };
    const view = () => ({ ...room, serverTime: Date.now() }), change = (play, more) => { room.play = { ...room.play, ...play }; Object.assign(room, more); room.version++; };
    await page.locator('[data-home]').click(); await page.locator('[data-home-tab="points"]').click(); await page.locator('[data-pick-game="antakshari"]').click(); assert.equal(await page.locator('[data-play-bot]').count(), 0); assert.equal(await page.locator('.game-intro [data-home-entry="create"]').isVisible(), true);
    await page.route('http://rummy.test/api/**', call => {
      const path = new URL(call.request().url()).pathname, input = call.request().method() === 'POST' ? call.request().postDataJSON() : null;
      if (path === '/api/tables') return call.fulfill({ json: { tables: [], active: view(), account: room.account, tableLimit: 1, serverTime: Date.now() } });
      if (path === '/api/action') { moves.push(input.letter ?? input.vote); if (input.letter) change({ next: input.letter }, { phase: 'vote', turn: null }); else change({ votes: { me: input.vote } }); }
      return call.fulfill({ json: path === '/api/friends' ? { friends: [], people: [], requests: [], invites: [] } : view() });
    });
    await page.goto('http://rummy.test/?room=12345'); await page.locator('#table-entry-submit').click({ timeout: 2500 }).catch(() => {}); await page.locator('.song-letter').waitFor(); assert.equal(await noOverflow(page), true);
    for (const key of await page.locator('.song-keys button').all()) { const box = await key.boundingBox(); assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box)); }
    assert.equal(await page.locator('.game-seat-avatar img').evaluateAll(all => all.every(img => /avatar-[1-6]\.(png|svg)$/.test(img.src))), true); // Six pictures for ten seats.
    if (viewport.width > 700) for (const badge of await page.locator('.song-badge').all()) { const box = await badge.boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= viewport.width, 'every score stays in view'); } await modeShot(page, `song-sing-${viewport.width}`);
    await page.getByRole('button', { name: 'Ended on K' }).click(); await page.locator('#game-status', { hasText: 'Your song is being judged' }).waitFor(); assert.equal(await page.locator('.song-keys, .song-vote').count(), 0);
    change({ letter: 'K', next: 'T', singer: 'p1', votes: {}, news: [{ what: 'song', id: 'me', name: 'Me', from: 'M', to: 'K', yes: 8, no: 1 }] }); await page.locator('#game-status', { hasText: 'Does it count?' }).waitFor(); await page.getByRole('button', { name: 'Yes, it counts' }).focus(); await page.keyboard.press('Enter');
    await page.locator('.song-prompt', { hasText: 'You voted yes' }).waitFor(); assert.equal(await page.getByRole('button', { name: 'Yes, it counts' }).getAttribute('aria-pressed'), 'true'); await modeShot(page, `song-vote-${viewport.width}`);
    change({ singer: null }, { status: 'finished', result: { winner: 'me', winners: ['me', 'p1'], names: ['Me', 'Player number 1'], reason: 'songs' } }); await page.locator('#game-status', { hasText: 'You share the win' }).waitFor(); assert.equal(await noOverflow(page), true); assert.deepEqual(moves, ['K', true]); assert.deepEqual(errors, []);
  });
}
