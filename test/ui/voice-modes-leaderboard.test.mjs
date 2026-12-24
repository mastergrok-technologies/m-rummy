// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
// Run: npm install --no-save playwright && npx playwright install chromium
//      npm run test:ui
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountFixture, close, fixture, hitMisses, joinVoice, lobby, modeShot, noOverflow, open, phone, until, voiceLeaves, voiceTable } from './helpers.mjs';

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
  // Offered after a wrong declaration; the table itself has only Sort and Group.
  await page.evaluate(async () => { const { action } = await import('/app/sync.js'); action('arrange'); });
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

test('sideways pool table keeps the mode banner, the Out seat, Sort and the Drop cost on screen', async t => {
  const players = [{ id: 'me', name: 'Me', total: 30, turns: 0, count: 13, eliminated: 0 }, { id: 'other', name: 'Friend', total: 72, count: 13, eliminated: 0 }, { id: 'third', name: 'Asha', total: 214, count: 0, eliminated: 2, spectator: true, dropped: true }];
  const { page, errors } = await fixture(t, { width: 844, height: 390 }, false, { mode: 'pool', target: 201, round: 4, players, dropPenalties: [25, 50],
    game: { deal: 4, over: false, tiebreak: false, tied: [], eliminations: [{ id: 'third', name: 'Asha', deal: 2, total: 214 }], standings: [] } });
  for (const [selector, text] of [['[data-header-mode]', /^Pool 201 · Deal 4$/], ['[data-player-seat="third"] [data-seat-status="out"]', /^Out · 214$/], ['.control-bar [data-action="drop"]', /Drop · 25/]]) {
    assert.equal(await page.locator(selector).isVisible(), true, selector);
    assert.match(await page.locator(selector).innerText(), text);
  }
  assert.deepEqual(await hitMisses(page.locator('.hand-tools [data-action="sort"]')), []);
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
  assert.equal(await page.locator('.hand-tools [data-action="group"]').isVisible(), true);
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
