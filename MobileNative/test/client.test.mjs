import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createClient, newerRoom, newId } from '../src/client.js';

// The practice server makes the same cookie, CSRF, presence and version checks as server/bootstrap.php.
const server = 'http://127.0.0.1:3199'; let child, cookie = '';
const phoneFetch = async (url, options) => {
  const response = await fetch(url, { ...options, headers: { ...options.headers, cookie } });
  cookie = response.headers.get('set-cookie')?.split(';')[0] || cookie; return response;
};
before(async () => {
  child = spawn(process.execPath, [fileURLToPath(new URL('../dev/practice-server.mjs', import.meta.url))], { env: { ...process.env, PORT: '3199' } });
  await new Promise(resolve => child.stdout.once('data', resolve));
});
after(() => child.kill());

test('signs in, plays a turn and declares', async () => {
  const api = createClient({ server, fetch: phoneFetch });
  assert.equal((await api.session()).account, null);
  await assert.rejects(api.login('asha', 'short'), { status: 400, message: 'Incorrect username or password.' });
  assert.equal((await api.login('asha', 'long-enough-pw')).account.name, 'asha');
  let room = await api.create({ mode: 'points', target: 0 });
  room = await api.action(room, 'addBot', { level: 'easy' }); room = await api.action(room, 'start');
  assert.equal((await api.tables(room.code)).active.hand.length, 13);
  const stale = room; room = await api.action(room, 'draw', { source: 'stock' });
  await assert.rejects(api.action(stale, 'draw', { source: 'stock' }), error => error.status === 409 && error.state.version === room.version);
  const groups = (await api.action(room, 'arrange')), extra = groups.loose[0];
  await assert.rejects(api.action(room, 'declare', { cardId: groups.groups[0].ids[0] }), /Not a valid declaration/);
  room = await api.action(room, 'declare', { cardId: extra });
  assert.equal(room.status, 'finished'); assert.equal(room.result.winner, room.me);
});
test('friends, invites, chat, Quick Play and the daily bonus', async () => {
  const api = createClient({ server, fetch: phoneFetch }); await api.session();
  assert.deepEqual((await api.friends()).requests.map(person => person.username), ['meena']);
  assert.equal((await api.changeFriends('accept', { username: 'meena' })).friends.length, 3);
  await fetch(`${server}/dev/invite`, { method: 'POST' });
  const [invite] = (await api.friends()).invites, joined = await api.join(invite.code, { invite: invite.id });
  assert.equal(joined.players[0].name, 'Priya');
  const talk = await api.action(joined, 'chat', { text: ' Hello ' }); assert.equal(talk.messages.at(-1).text, 'Hello');
  assert.ok((await api.quickPlay('points', 0)).quickStartAt > Date.now());
  assert.equal((await api.claimBonus()).account.points, 1300); await assert.rejects(api.claimBonus(), /already claimed/);
});
test('a lost connection is told apart from a refusal', async () => {
  const api = createClient({ server, fetch: () => Promise.reject(new TypeError('Network request failed')) });
  await assert.rejects(api.session(), { status: 0 });
});
test('an older picture of the table never replaces a newer one', () => {
  const now = { code: 'A', version: 5 };
  assert.equal(newerRoom(now, { code: 'A', version: 4 }), now);
  assert.equal(newerRoom(now, { code: 'B', version: 1 }).code, 'B');
  assert.equal(newerRoom(now, null), now);
});

test('the You pages, a new username and feedback', async () => {
  const api = createClient({ server, fetch: phoneFetch });
  await api.session();
  assert.equal((await api.read.leaderboard('week')).me.you, true);
  assert.ok((await api.read.leaderboard('week', true)).entries.length < (await api.read.leaderboard('week')).entries.length);
  const first = await api.read.rounds(0), last = await api.read.rounds(20);
  assert.deepEqual([first.rounds.length, last.rounds.length, first.total], [20, 7, 27]);
  assert.equal((await api.read.round(first.rounds[0].id)).scores.length, 3);
  assert.ok((await api.read.profile(0, 'win')).history.every(event => event.type === 'win'));
  await assert.rejects(api.changeUsername('new_name', 'wrong-password'), /Incorrect current password/);
  assert.equal((await api.changeUsername('New_Name', 'long-enough-pw')).username, 'new_name');
  assert.deepEqual(await api.alerts('a-phone-address-0123456789', true), { ok: true }); assert.ok((await api.away()).serverTime);
  assert.equal((await api.sendFeedback({ id: newId(), category: 'idea', message: 'More tables' })).status, 'received');
});
test('plays Tic Tac Toe against a bot, and tells the server which games this app knows', async () => {
  let games = '';
  const api = createClient({ server, fetch: (url, options) => { games = options.headers['X-Games']; return phoneFetch(url, options); } });
  await api.session(); await api.login('asha', 'long-enough-pw'); assert.equal(games, 'tictactoe,ludo,tambola,teenpatti,mafia,antakshari');
  let room = await api.create({ game: 'tictactoe', bot: 'hard' }); assert.deepEqual([room.kind, room.status, room.turn], ['tictactoe', 'playing', room.me]);
  room = await api.action(room, 'move', { cell: 4 }); assert.equal(room.play.cells[4], 'X'); await assert.rejects(api.action(room, 'move', { cell: 0 }), /Wait for your turn/);
  while (room.turn !== room.me) { await new Promise(resolve => setTimeout(resolve, 200)); room = (await api.tables(room.code)).active; }
  assert.equal(room.play.cells[0], 'O'); assert.equal((await api.tables(room.code)).tables[0].kind, 'tictactoe'); await api.action(room, 'leave');
});
test('a new password keeps this phone signed in, and deleting the account signs it out', async () => {
  const api = createClient({ server, fetch: phoneFetch }), before = cookie;
  await api.session();
  await assert.rejects(api.changePassword('wrong-password', 'a-better-password'), /Incorrect current password/);
  assert.ok((await api.changePassword('long-enough-pw', 'a-better-password')).account); assert.notEqual(cookie, before);
  assert.equal((await api.setAvatar(3)).avatar, 3); // The next request carries the new token.
  await assert.rejects(api.deleteAccount('wrong-password'), /Incorrect current password/);
  assert.equal((await api.deleteAccount('a-better-password')).account, null);
  await assert.rejects(api.friends(), { status: 401 });
});
