import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc } from './helpers.mjs';

test('friends page, home invites, menu badge and invite list', async () => {
  const { friendsPageMarkup, homeInvitesMarkup, socialCount, inviteFriendsMarkup, pickFriendsMarkup, freshInvite, inviteWords, tableInviteMarkup } = await import('../../public/ui/friends.js');
  const { menuMarkup } = await import('../../public/ui/menu.js');
  const now = 1_800_000_000_000;
  const invite = { id: 'a1b2c3d4e5f60718', fromName: 'Priya <b>', code: 'ABCDEF123456', mode: 'pool', target: 101, time: now - 60000, expiresAt: now + 14 * 60000 };
  assert.match(tableInviteMarkup(invite, esc, now), /Priya &lt;b><\/strong> invited you to a Pool 101 table<\/span><small>Expires in 14 min/);
  assert.match(tableInviteMarkup(invite, esc, now), /data-invite-join="a1b2c3d4e5f60718" data-invite-code="ABCDEF123456">Join/);
  assert.equal(homeInvitesMarkup({ requests: 0, invites: [] }, esc, now), '');
  assert.equal(homeInvitesMarkup({ invites: [{ ...invite, expiresAt: now - 1 }] }, esc, now), '', 'Expired invites never show.');
  assert.match(homeInvitesMarkup({ invites: [invite] }, esc, now), /aria-label="Table invites from friends"/);
  assert.equal(socialCount({ requests: 2, invites: [invite] }), 3); assert.equal(socialCount(undefined), 0);
  const account = { name: 'Me', username: 'me_1', avatar: null, social: { requests: 2, invites: [invite] } };
  assert.match(menuMarkup(account, esc), /data-menu="friends">[^]*Friends<\/span><span class="menu-badge" aria-label="3 new">3</);
  assert.doesNotMatch(menuMarkup({ ...account, social: { requests: 0, invites: [] } }, esc), /menu-badge/);
  const data = { friends: [{ username: 'priya', name: 'Priya', avatar: 2, presence: 'online' }, { username: 'ravi', name: 'Ravi', avatar: null, presence: 'offline' }],
    requests: [{ username: 'sam_x', name: 'Sam <i>', avatar: null }], invites: [invite] };
  const page = friendsPageMarkup({ status: 'ready', data }, account, esc, { tableCode: 'ABCDEF123456', now });
  assert.match(page, /Your username is <strong>@me_1<\/strong>/);
  assert.match(page, /Table invites[^]*Friend requests <span class="friends-count">1[^]*Friends <span class="friends-count">2<\/span><small>1 online/);
  assert.match(page, /Sam &lt;i>[^]*data-friend-accept="sam_x"[^]*data-friend-decline="sam_x"/);
  assert.match(page, /friend-online[^]*Online/); assert.match(page, /friend-offline[^]*Offline/);
  assert.equal((page.match(/data-friend-invite=/g) || []).length, 2);
  assert.equal((friendsPageMarkup({ status: 'ready', data }, account, esc, { now }).match(/data-friend-invite=/g) || []).length, 0, 'No table, no Invite buttons.');
  assert.match(friendsPageMarkup({ status: 'ready', data: { friends: [], requests: [], invites: [] } }, account, esc, { now }), /No friends yet/);
  assert.match(friendsPageMarkup({ status: 'error', error: 'Down <x>' }, account, esc), /role="alert"[^]*Down &lt;x>[^]*data-friends-retry/);
  assert.match(friendsPageMarkup({ status: 'loading' }, account, esc), /id="friend-add-form"[^]*Loading your friends/);
  const asked = { ...data, friends: data.friends.map(friend => friend.username === 'ravi' ? { ...friend, invited: ['48213'] } : friend) };
  const list = inviteFriendsMarkup({ status: 'ready', data: asked }, esc, { code: '48213', players: [{}] });
  assert.match(list, /data-friend-invite="priya"[^>]*" >Invite/); assert.match(list, /data-friend-invite="ravi"[^>]* disabled>Invited/);
  assert.match(inviteFriendsMarkup({ status: 'ready', data: { friends: [] } }, esc), /data-open-friends>Add friends/);
  assert.match(inviteFriendsMarkup({ status: 'ready', data: { friends: [{ username: 'ravi', name: 'Ravi', seated: ['48213'] }] } }, esc, { code: '48213', players: [{}, {}] }), /At the table/);
  assert.doesNotMatch(inviteFriendsMarkup({ status: 'ready', data: asked }, esc, { code: '99999', seats: 2, players: [{}, {}] }), /" >Invite/, 'A full table asks nobody.');
  const picks = pickFriendsMarkup({ status: 'ready', data }, esc, new Set(['ravi'])); assert.equal((picks.match(/type="checkbox"/g) || []).length, 2); assert.match(picks, /value="ravi" checked/);
  assert.match(pickFriendsMarkup({ status: 'ready', data }, esc, new Set(['1', '2', '3', '4', 'ravi'])), /value="priya"  disabled/, 'Five friends fill the table.');
  assert.equal(freshInvite([invite], null, now), null, 'Invites from before the page opened never pop up.'); assert.equal(freshInvite([invite], new Set(), now), invite);
  assert.equal(freshInvite([invite], new Set([invite.id]), now), null); assert.equal(freshInvite([{ ...invite, expiresAt: now }], new Set(), now), null);
  assert.deepEqual(inviteWords(invite, now), { title: 'Priya <b> invited you to play', text: 'Pool 101 table. You don’t need a code. The invite ends in 14 minutes.' });
});
test('the Players list offers Add, or says the request is sent', async () => {
  const { friendsPageMarkup } = await import('../../public/ui/friends.js');
  const page = friendsPageMarkup({ status: 'ready', data: { people: [{ key: 'k1', name: '<b>Asha', avatar: null, asked: false }, { key: 'k2', name: 'Ravi', avatar: 1, asked: true }] } }, { username: 'me' }, value => String(value).replace(/</g, '&lt;'));
  assert.match(page, /Players <span class="friends-count">2</); assert.match(page, /&lt;b>Asha/); assert.equal((page.match(/data-friend-add=/g) || []).length, 1); assert.match(page, /Request sent/);
});
test('the shared points list names, totals, who is out and play points, and nothing private', async () => {
  const { scoreSummary } = await import('../../public/ui/score-summary.js');
  const seat = (id, name, total, more) => ({ id, name, total, ...more }), hand = [{ id: '0-S-9', suit: 'S', rank: 9 }];
  const state = { code: '48213', mode: 'pool', target: 101, status: 'finished', round: 3, history: [{ round: 3, winner: 'Ravi' }], game: { over: false }, hand,
    players: [seat('a', 'Anu', 30), seat('b', 'Meena', 104, { eliminated: 3 }), seat('c', 'Ravi', 1), seat('d', 'Dev', 30, { late: true })],
    result: { winner: 'c', scores: [{ id: 'a', name: 'Anu', total: 30, hand }, { id: 'x', name: 'Priya', total: 80, hand }], pointsAward: { deferred: true } } };
  assert.equal(scoreSummary(state), 'M Rummy, Pool 101\nRound 3: Ravi won\n\n1. Ravi: 1 point\n2. Anu: 30 points\n3. Meena: 104 points (out)\nPriya: 80 points (left)\n\nFewer points is better.');
  const over = scoreSummary({ ...state, game: { over: true, winnerName: 'Ravi' }, result: { ...state.result, pointsAward: { deltas: { c: 134, a: -30, b: -104, z: 0 } } } });
  assert.match(over, /\nRavi won the game\n/); assert.match(over, /\nPlay points: Ravi \+134, Anu −30, Meena −104$/);
  assert.equal(scoreSummary({ mode: 'points', status: 'playing', history: [], players: [seat('a', 'Anu', 0), seat('b', 'Ravi', 0)] }), 'M Rummy, Points\n\n1. Anu: 0 points\n1. Ravi: 0 points\n\nFewer points is better.');
});
