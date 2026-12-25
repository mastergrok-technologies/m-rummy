// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
// Run: npm install --no-save playwright && npx playwright install chromium
//      npm run test:ui
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardTap, accountFixture, cardPoint, center, dragShot, fixture, groupEnd, groupIds, liftCard, lobby, makeGroup, modeShot, nextPoll, noOverflow, open, touchDrag } from './helpers.mjs';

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
    return route.fulfill({ json: { friends: [{ username: 'priya', name: 'Priya Sharma', avatar: 2, presence: 'online', invited: posts.length ? [room.code] : [] }, { username: 'ravi', name: 'Ravi', avatar: null, presence: 'away' }], requests: [], invites: [], ...(posts.length ? { invited: true } : {}) } });
  });
  await page.locator('[data-action="invite"]').first().click();
  await page.locator('#invite-friends-list [data-friend-invite="priya"]').waitFor();
  assert.match(await page.locator('#invite-content .invite-friends').innerText(), /Invite a friend[^]*Priya Sharma[^]*Online[^]*Ravi[^]*Away/);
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

test('a touch tap selects without dragging, and a sideways swipe scrolls a hand wider than the screen', async t => {
  const { page, requests, errors } = await fixture(t, { width: 390, height: 844 }, false, {}, { touch: true });
  await page.touchscreen.tap(...Object.values(await cardPoint(page, 'card-3')));
  await page.locator('[data-card="card-3"][aria-pressed="true"]').waitFor();
  assert.equal(await page.locator('#player-hand-panel.dragging').count(), 0);
  // With roomy cards the hand is wider than the screen, so a quick sideways swipe stays a scroll.
  await page.evaluate(() => { document.documentElement.classList.add('roomy-cards'); dispatchEvent(new Event('resize')); });
  assert.equal(await page.locator('.hand-scroll.fits').count(), 0);
  const from = await cardPoint(page, 'card-4');
  // The page's clock stands still for the swipe, so a busy computer never turns it into a hold.
  await page.clock.install(); await page.clock.pauseAt(Date.now() + 1000);
  const swipe = await touchDrag(page, from, { x: from.x - 60, y: from.y }, { hold: 20 });
  assert.equal(await page.locator('#player-hand-panel.dragging, .drag-ghost').count(), 0);
  await swipe.end(); await page.clock.resume();
  assert.equal(await page.locator('[data-card="card-4"]').getAttribute('aria-pressed'), 'false');
  await page.evaluate(() => { document.documentElement.classList.remove('roomy-cards'); dispatchEvent(new Event('resize')); });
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

for (const [width, height] of [[390, 844], [844, 390], [1280, 800]]) {
  test(`a quick flick with no hold drags a card to Discard on the right, and it never jumps back, at ${width}x${height}`, async t => {
    const f = await fixture(t, { width, height }, false, {}, { touch: true }), { page, requests, errors } = f;
    await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
    const declare = await page.locator('.show-zone').boundingBox(), discard = await page.locator('.discard-zone').boundingBox();
    assert.ok(declare.x + declare.width < discard.x, 'Declare left, Discard right');
    // Let go 20px outside the place: it still catches the card.
    const drag = await touchDrag(page, await cardPoint(page, 'card-5'), { x: discard.x + discard.width / 2, y: discard.y - 20 }, { hold: 0 });
    assert.equal(await page.locator('.discard-zone.discard-ready.drop-target').count(), 1);
    f.hold(); await drag.end();
    // While the server is still answering, the card is out of the hand, not back in it.
    await page.waitForTimeout(300);
    assert.equal(await page.locator('[data-card="card-5"]').evaluate(el => getComputedStyle(el).opacity), '0');
    f.release(); await page.waitForFunction(() => !document.querySelector('[data-card="card-5"], .drag-settle, .drag-ghost'));
    assert.deepEqual(requests.map(r => r.action), ['draw', 'discard']); assert.equal(requests[1].cardId, 'card-5'); assert.deepEqual(errors, []);
  });
}

test('Discard takes a tap with one card selected, and a card it cannot take comes back with the reason', async t => {
  const { page, requests, errors } = await fixture(t, { width: 1280, height: 800 });
  await liftCard(page, 'card-2'); const place = await center(page.locator('.discard-zone'));
  await page.mouse.move(place.x, place.y, { steps: 6 });
  assert.equal(await page.locator('.discard-zone.drop-target, .discard-zone.discard-ready').count(), 0);
  await page.mouse.up();
  assert.match(await page.locator('#toast').innerText(), /Draw a card before you discard/); assert.deepEqual(requests, []);
  await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').click(cardTap);
  await page.locator('.discard-zone').click();
  await page.waitForFunction(() => !document.querySelector('[data-card="drawn"], .drag-settle'));
  assert.deepEqual(requests.map(r => r.action), ['draw', 'discard']); assert.deepEqual(errors, []);
});

test('a refused discard puts the card back in the hand', async t => {
  const { page, errors } = await fixture(t, { width: 1280, height: 800 }, false, { phase: 'discard' });
  await page.route('http://rummy.test/api/action', route => route.fulfill({ status: 400, json: { error: 'Not now.' } }));
  await page.locator('[data-card="card-3"]').click(cardTap); await page.locator('.bar-actions [data-action="discard"]').click();
  await page.locator('#toast', { hasText: 'Not now.' }).waitFor();
  await page.waitForFunction(() => !document.querySelector('.in-flight, .drag-settle, .drag-return, .drag-ghost'));
  assert.equal(await page.locator('[data-card="card-3"]').evaluate(el => getComputedStyle(el).opacity), '1'); assert.deepEqual(errors, []);
});
