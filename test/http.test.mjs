import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, rm, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import net from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

async function availablePort() {
  const server = net.createServer(); await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port; await new Promise(r => server.close(r)); return port;
}

test('HTTP multiplayer, isolation, CSRF, competing moves, reconnect, and durable state', async t => {
  const data = await mkdtemp(join(tmpdir(), 'mr-http-'));
  const port = await availablePort(), base = `http://127.0.0.1:${port}`;
  let processPHP;
  let stderr = '';
  async function start() {
    processPHP = spawn(process.env.PHP_BIN || 'php', ['-S', `127.0.0.1:${port}`, '-t', 'public', 'public/router.php'], { cwd: resolve('.'), env: { ...process.env, RUMMY_DEV: '1', RUMMY_TEST_DATA_DIR: data }, stdio: ['ignore', 'ignore', 'pipe'] });
    processPHP.stderr.on('data', chunk => { stderr += chunk; });
    for (let i = 0; i < 80; i++) {
      try { const response = await fetch(base); await response.text(); if (response.ok) return; } catch { /* Startup only. */ }
      await delay(50);
    }
    throw new Error(`PHP failed to start: ${stderr}`);
  }
  async function stop() { if (processPHP.exitCode === null) { processPHP.kill(); await new Promise(r => processPHP.once('exit', r)); } }
  t.after(async () => { await stop(); await rm(data, { recursive: true, force: true }); });
  await start();
  const theme = await fetch(`${base}/design-system.css`); assert.equal(theme.status,200); assert.match(theme.headers.get('content-type'),/css/); assert.equal(await theme.text(),await readFile('public/design-system.css','utf8'));
  for (const font of ['rozha-one-latin.woff2', 'onest-latin-variable.woff2']) {
    const response = await fetch(`${base}/fonts/${font}`); assert.equal(response.status, 200, `${font} must be served by the PHP router`);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile(`public/fonts/${font}`));
  }
  for (const file of ['offline.js', 'app.js', 'board-state.js', 'tutorial.js', 'ui/gameplay.js', 'ui/waiting-room.js', 'ui/panels/chat.js', 'ui/profile.js', 'ui/avatars.js', 'ui/account-pages.js', 'ui/round-results.js', 'ui/tutorial.js', 'ui/invite.js', 'ui/table-flows.js', 'app/core.js', 'app/sync.js', 'app/social.js', 'voice.js', 'voice/support.js', 'voice/ice.js', 'voice/debug.js']) {
    const module = await fetch(`${base}/${file}`); assert.equal(module.status, 200, `${file} must be served by the PHP router`);
    assert.match(module.headers.get('content-type'), /javascript/);
    // Drain and verify full source; leaving a large response unread can pause
    // Node's fetch parser while the PHP development server closes the socket.
    assert.equal(await module.text(), await readFile(`public/${file}`, 'utf8'));
  }
  // Screen styles are split into ordered files under styles/.
  for (const file of ['styles/01-shell-cards-landing-table.css', 'styles/09-features.css']) {
    const sheet = await fetch(`${base}/${file}`); assert.equal(sheet.status, 200, `${file} must be served`);
    assert.match(sheet.headers.get('content-type'), /css/); assert.equal(await sheet.text(), await readFile(`public/${file}`, 'utf8'));
  }
  assert.equal((await fetch(`${base}/styles/missing.css`)).status, 404);
  for (const file of ['assets/figma/waiting-table.png', 'assets/figma/avatar-2.svg', 'assets/figma/home/pattern.png']) {
    const asset = await fetch(`${base}/${file}`);
    assert.equal(asset.status, 200, `${file} must be served`);
    assert.match(asset.headers.get('content-type'), /^image\//);
    assert.deepEqual(Buffer.from(await asset.arrayBuffer()), await readFile(`public/${file}`));
  }
  for (const path of ['/ui/missing.js', '/assets/figma/missing.svg', '/ui/profile.php', '/ui/%2e%2e/server/accounts.php']) {
    assert.equal((await fetch(`${base}${path}`)).status, 404, `${path} must not be served`);
  }
  async function user() {
    const response = await fetch(`${base}/api/session`); const cookie = response.headers.get('set-cookie').split(';')[0];
    assert.match(response.headers.get('set-cookie'), /HttpOnly/i); assert.match(response.headers.get('set-cookie'), /SameSite=Strict/i);
    const session = await response.json(); assert.ok(session.csrf); return { cookie, ...session };
  }
  async function request(user, route, input, headers = {}) {
    const response = await fetch(`${base}/api/${route}`, { method: input === undefined ? 'GET' : 'POST', headers: { Cookie: user?.cookie || '', ...(input !== undefined ? { 'Content-Type': 'application/json', 'X-CSRF-Token': user?.csrf || '', Origin: base } : {}), ...headers }, body: input === undefined ? undefined : JSON.stringify(input) });
    const result = await response.json();
    const cookie = response.headers.get('set-cookie'); if (cookie && user) user.cookie = cookie.split(';')[0];
    if (response.ok && ['register', 'login', 'logout', 'session'].includes(route) && user) Object.assign(user, result);
    return { status: response.status, body: result };
  }
  const a = await user(), b = await user(), outsider = await user();
  // A deploy lock gives a retryable maintenance response; releasing it keeps
  // the original session intact instead of initializing replacement state.
  const lockOwner = spawn(process.env.PHP_BIN || 'php', ['-r', '$f=fopen(".deploy.lock","c");flock($f,LOCK_EX);echo "locked\\n";fflush(STDOUT);fgets(STDIN);flock($f,LOCK_UN);'], { stdio: ['pipe', 'pipe', 'ignore'] });
  t.after(() => { if (lockOwner.exitCode === null) lockOwner.kill(); });
  await new Promise((resolve, reject) => { lockOwner.stdout.once('data', resolve); lockOwner.once('error', reject); });
  const duringDeploy = await fetch(`${base}/api/session`, { headers: { Cookie: a.cookie } });
  assert.equal(duringDeploy.status, 503); assert.equal(duringDeploy.headers.get('retry-after'), '10');
  lockOwner.stdin.end('\n'); await new Promise(r => lockOwner.once('exit', r));
  assert.equal((await request(a, 'session')).body.id, a.id);
  assert.equal((await request(a, 'create', { name: 'Sunil' })).status, 401);
  const guestCookie = a.cookie;
  const signup = await request(a, 'register', { username: 'sunil_test', name: 'Sunil', password: 'password-for-test-only' });
  assert.equal(signup.status, 200); assert.equal(signup.body.account.points, 10000); assert.notEqual(a.cookie, guestCookie);
  assert.equal((await request({ ...a, cookie: guestCookie }, 'session')).body.account, null);
  assert.equal((await request(b, 'register', { username: 'friend_test', name: 'Friend', password: 'password-for-test-only' })).status, 200);
  assert.equal((await request(outsider, 'register', { username: 'SUNIL_TEST', name: 'Duplicate', password: 'password-for-test-only' })).status, 400);
  assert.equal((await request(outsider, 'profile')).status, 401);
  assert.equal((await request(outsider, 'profile', { avatar: 2 })).status, 401);
  assert.equal((await request(a, 'profile', { avatar: 2 }, { 'X-CSRF-Token': 'bad' })).status, 403);
  assert.equal((await request(a, 'profile', { avatar: 2 }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await request(a, 'profile', { avatar: 6 })).status, 400);
  assert.equal((await request(a, 'profile', { avatar: 2, points: 999999 })).status, 400);
  const updatedProfile = await request(a, 'profile', { avatar: 2 });
  assert.equal(updatedProfile.status, 200); assert.equal(updatedProfile.body.avatar, 2); assert.equal(updatedProfile.body.points, 10000);
  assert.equal((await request(a, 'session')).body.account.avatar, 2);
  assert.equal((await request(b, 'profile')).body.avatar, null);
  assert.equal((await request(a, 'profile?filter=invalid')).status, 400);
  assert.equal((await request(a, 'profile?filter=win')).body.historyTotal, 0);
  const created = await request(a, 'create', { name: 'Sunil', password: 'friends' }); assert.equal(created.status, 200);
  const code = created.body.code; assert.match(code, /^[1-9]\d{4}$/);
  assert.equal(created.body.players.find(p => p.id === a.id).avatar, 2);
  const voiceOff = await request(a, 'action', { code, action: 'voice', op: 'join' });
  assert.equal(voiceOff.status, 400); assert.equal(voiceOff.body.error, 'Voice chat is not set up on this server.');
  const joinedTables = await request(a, `tables?code=${code}`);
  assert.equal(joinedTables.status, 200); assert.equal(joinedTables.body.active.code, code);
  assert.equal(joinedTables.body.tables[0].code, code); assert.equal(joinedTables.body.tableLimit, 1);
  assert.deepEqual((await request(outsider, `tables?code=${code}`)).body.tables, []);
  assert.equal((await request(b, 'join', { code, name: 'Friend', password: 'wrong' })).status, 400);
  const joined = await request(b, 'join', { code, name: 'Friend', password: 'friends' }); assert.equal(joined.status, 200);
  const blocked = await request(outsider, `room?code=${code}`); assert.equal(blocked.status, 400); assert.equal(blocked.body.hand, undefined);
  const state = (await request(a, `room?code=${code}`)).body;
  assert.equal((await request(a, 'profile', { avatar: 3 })).status, 200);
  const avatarView = (await request(a, `room?code=${code}`)).body;
  assert.equal(avatarView.players.find(p => p.id === a.id).avatar, 3);
  assert.equal(avatarView.version, state.version); assert.equal(avatarView.deadline, state.deadline);
  const heartbeat = (user, client, visible, sequence) => request(user, `tables?code=${code}&client=${client.repeat(32)}&visible=${visible}&sequence=${sequence}`);
  const live = await heartbeat(a, 'a', 1, 1); assert.equal(live.status, 200);
  assert.equal(live.body.active.players.find(p => p.id === a.id).presence, 'online');
  assert.equal(live.body.active.version, state.version); assert.equal(live.body.active.deadline, state.deadline);
  await heartbeat(b, 'b', 0, 1);
  const observed = (await request(a, `room?code=${code}`)).body;
  assert.equal(observed.players.find(p => p.id === b.id).presence, 'away');
  assert.equal(observed.version, state.version);
  for (const secret of ['presenceClients', 'presenceSeen', 'seenAt', 'sequence', a.cookie.split('=')[1]]) assert.ok(!JSON.stringify(observed).includes(secret));
  assert.equal((await request(a, `tables?code=${code}&client=bad&visible=1&sequence=2`)).status, 400);
  assert.equal((await request(a, `tables?code=${code}`)).body.active.version, state.version);

  assert.equal((await request(a, 'action', { code, action: 'award', amount: 1000000, version: state.version })).status, 400);
  assert.equal((await request(a, 'profile')).body.points, 10000);
  assert.equal((await request(a, 'action', { code, action: 'start', version: state.version }, { 'X-CSRF-Token': 'bad' })).status, 403);
  assert.equal((await request(a, 'action', { code, action: 'start', version: state.version }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await request(b, 'action', { code, action: 'start', version: state.version })).status, 400);
  const started = await request(a, 'action', { code, action: 'start', version: state.version }); assert.equal(started.body.status, 'playing');
  assert.equal(started.body.hand.length, 13); assert.ok(started.body.players.every(p => !('hand' in p)));
  assert.equal(started.body.stock, undefined); assert.equal(started.body.passwordHash, undefined);
  // Bearer cookies are distinct from public player IDs.
  assert.ok(!JSON.stringify(started.body).includes(a.cookie.split('=')[1]));
  const duplicate = await Promise.all([1, 2].map(() => request(a, 'action', { code, action: 'draw', source: 'stock', version: started.body.version })));
  assert.deepEqual(duplicate.map(r => r.status).sort(), [200, 409]);
  const drawn = duplicate.find(r => r.status === 200).body;
  assert.equal(drawn.hand.length, 14);
  const rejected = await request(a, 'action', { code, action: 'discard', cardId: 'not-my-card', version: drawn.version }); assert.equal(rejected.status, 400);
  const discarded = await request(a, 'action', { code, action: 'discard', cardId: drawn.hand.at(-1).id, version: drawn.version }); assert.equal(discarded.status, 200); assert.equal(discarded.body.turn, b.id);
  const friend = (await request(b, `room?code=${code}`)).body;
  assert.equal(friend.hand.length, 13); assert.ok(!friend.hand.some(c => discarded.body.hand.some(d => d.id === c.id)));
  // Arrange: read-only grouping of the caller's own hand, out of turn and without a version.
  const arranged = await request(a, 'action', { code, action: 'arrange' });
  assert.equal(arranged.status, 200);
  assert.deepEqual(Object.keys(arranged.body).sort(), ['counts', 'deadwood', 'groups', 'loose', 'valid']);
  const arrangedIds = [...arranged.body.groups.flatMap(g => g.ids), ...arranged.body.loose].sort();
  assert.deepEqual(arrangedIds, discarded.body.hand.map(c => c.id).sort());
  assert.ok(arranged.body.groups.every(g => ['pure', 'sequence', 'set'].includes(g.type)));
  assert.equal((await request(a, `room?code=${code}`)).body.version, friend.version);
  assert.equal((await request(outsider, 'action', { code, action: 'arrange' })).status, 400);
  const chat = await request(b, 'action', { code, action: 'chat', text: '<script>alert(1)</script>', version: friend.version }); assert.equal(chat.status, 200);
  assert.equal(chat.body.messages.at(-1).text, '<script>alert(1)</script>');
  assert.equal(chat.body.messages.at(-1).playerId, b.id);
  // Escaping is exercised by the chat renderer/browser tests. The entry point
  // delegates markup to UI modules, which are verified as served above.
  // Path and private-storage access cannot serve files.
  assert.equal((await fetch(`${base}/server/config.php`)).status, 404);
  assert.equal((await fetch(`${base}/data/state.json`)).status, 404);
  const storage = JSON.parse(await readFile(join(data, 'state.json'), 'utf8'));
  assert.ok(storage.rooms[code].passwordHash); assert.ok(!JSON.stringify(storage).includes('"password":"friends"'));
  await stop(); await start();
  const resumed = await request(a, 'session'); assert.equal(resumed.body.id, a.id); assert.equal(resumed.body.room, code);
  const saved = (await request(a, `room?code=${code}`)).body;
  assert.equal(saved.version, chat.body.version); assert.deepEqual(saved.hand, discarded.body.hand); assert.equal(saved.turn, b.id);
  assert.equal(saved.messages.at(-1).text, '<script>alert(1)</script>');
  const finished = await request(b, 'action', { code, action: 'drop', version: saved.version }); assert.equal(finished.body.status, 'finished'); assert.equal(finished.body.result.winner, a.id);
  assert.equal(finished.body.result.pointsAward.amount, 20); assert.equal(finished.body.result.pointsAward.deltas[b.id], -20); assert.equal(finished.body.result.pointsAward.eligible, true);
  // The winner never opened the room after the win: the plain home poll must already carry the new balance.
  const homePoll = (await request(a, 'tables')).body;
  assert.equal(homePoll.active, null); assert.equal(homePoll.account.points, 10020);
  assert.equal(homePoll.account.wins, 1); assert.equal(homePoll.account.roundsPlayed, 1); assert.equal(homePoll.account.id, a.id);
  assert.equal(homePoll.account.history, undefined); assert.equal(homePoll.account.passwordHash, undefined);
  const loserPoll = (await request(b, 'tables')).body;
  assert.equal(loserPoll.account.points, 9980); assert.equal(loserPoll.account.wins, 0); assert.equal(loserPoll.account.roundsPlayed, 1);
  assert.equal((await request(outsider, 'tables')).body.account, null);
  // Leaderboard: accounts only, earned win points, no private fields.
  assert.equal((await request(outsider, 'leaderboard?period=week')).status, 401);
  assert.equal((await request(a, 'leaderboard?period=year')).status, 400);
  assert.equal((await request(a, 'leaderboard', { period: 'week' })).status, 405);
  for (const period of ['week', 'all']) {
    const board = await request(b, `leaderboard?period=${period}`);
    assert.equal(board.status, 200); assert.equal(board.body.period, period);
    assert.deepEqual(board.body.entries, [{ rank: 1, name: 'Sunil', avatar: 3, earned: 20, wins: 1, you: false }]);
    assert.deepEqual(board.body.me, { rank: null, name: 'Friend', avatar: null, earned: 0, wins: 0, you: true });
    for (const secret of ['sunil_test', 'friend_test', 'passwordHash', a.id, b.id]) assert.ok(!JSON.stringify(board.body).includes(secret));
  }
  assert.equal((await request(a, 'leaderboard')).body.me.rank, 1);
  assert.equal((await request(a, 'profile')).body.points, 10020);
  assert.equal((await request(b, 'profile')).body.points, 9980);
  // Repeated polls and rejected duplicate drops must not pay the same win again.
  await request(a, `room?code=${code}`); await request(b, `room?code=${code}`);
  assert.equal((await request(b, 'action', { code, action: 'drop', version: finished.body.version })).status, 400);
  assert.equal((await request(a, 'profile')).body.wins, 1);
  const c = await user();
  assert.equal((await request(c, 'login', { username: 'sunil_test', password: 'incorrect-password' })).status, 400);
  const crossDevice = await request(c, 'login', { username: 'SUNIL_TEST', password: 'password-for-test-only' });
  assert.equal(crossDevice.body.id, a.id); assert.equal(crossDevice.body.room, code); assert.equal(crossDevice.body.account.points, 10020);
  await heartbeat(a, 'a', 0, 2); await heartbeat(c, 'c', 1, 1);
  assert.equal((await request(b, `room?code=${code}`)).body.players.find(p => p.id === a.id).presence, 'online');

  const authenticatedCookie = c.cookie;
  await request(c, 'logout', { logout: true });
  assert.equal((await request({ ...c, cookie: authenticatedCookie }, 'profile')).status, 401);
  await request(c, 'login', { username: 'sunil_test', password: 'password-for-test-only' });
  assert.equal(c.account.points, 10020);
  await stop(); await start();
  const retained = (await request(c, 'profile')).body;
  assert.equal(retained.points, 10020); assert.equal(retained.historyTotal, 2); assert.equal(retained.wins, 1);
  const rematch = await request(a, 'action', { code, action: 'start', version: finished.body.version }); assert.equal(rematch.body.round, 2); assert.equal(rematch.body.hand.length, 13);
  // One game at a time, and the seat survives a process restart; another account cannot open that table.
  assert.equal((await request(a, 'create', { password: '' })).status, 400); assert.equal((await request(a, 'quickplay', { mode: 'points' })).status, 400);
  const mine = (await request(a, `tables?code=${code}`)).body;
  assert.equal(mine.tables.length, 1); assert.ok(mine.tables.every(t => !('hand' in t) && !('messages' in t)));
  assert.equal((await request(c, `tables?code=99999`)).body.active, null);
  await stop(); await start();
  assert.deepEqual((await request(a, 'session')).body.rooms, [code]);
  assert.equal((await request(a, `tables?code=${code}`)).body.active.hand.length, 13);

});

test('Existing guest deployment upgrades with a private backup and can save its seat as an account', async t => {
  const data = await mkdtemp(join(tmpdir(), 'mr-upgrade-'));
  const port = await availablePort(), base = `http://127.0.0.1:${port}`;
  const token = 'a'.repeat(64), csrf = 'b'.repeat(48), php = process.env.PHP_BIN || 'php';
  const room = JSON.parse(execFileSync(php, ['-r', 'require "server/game.php"; echo json_encode(rummy_create("legacy-seat", "Old guest"));'], { encoding: 'utf8' }));
  const original = { sessions: { [token]: { id: 'legacy-seat', csrf, expires: Date.now() + 3600000 } }, rooms: { [room.code]: room }, limits: {}, cleanedAt: 0 };
  const originalBytes = JSON.stringify(original);
  await writeFile(join(data, 'state.json'), originalBytes, { mode: 0o600 });
  const server = spawn(php, ['-S', `127.0.0.1:${port}`, '-t', 'public', 'public/router.php'], { env: { ...process.env, RUMMY_DEV: '1', RUMMY_TEST_DATA_DIR: data }, stdio: 'ignore' });
  t.after(async () => { if (server.exitCode === null) { server.kill(); await new Promise(r => server.once('exit', r)); } await rm(data, { recursive: true, force: true }); });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(base)).ok) break; } catch {} await delay(50); }
  const sessionResponse = await fetch(`${base}/api/session`, { headers: { Cookie: `mr_session=${token}` } });
  const guest = await sessionResponse.json(); assert.equal(guest.id, 'legacy-seat'); assert.equal(guest.room, room.code); assert.equal(guest.account, null);
  const backups = (await readdir(data)).filter(name => name.includes('.backup.json')); assert.equal(backups.length, 1);
  assert.equal(await readFile(join(data, backups[0]), 'utf8'), originalBytes);
  const migrated = JSON.parse(await readFile(join(data, 'state.json'), 'utf8')); assert.equal(migrated.schemaVersion, 2); assert.deepEqual(migrated.rooms[room.code], room);
  const signup = await fetch(`${base}/api/register`, { method: 'POST', headers: { Cookie: `mr_session=${token}`, Origin: base, 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ username: 'old_guest', name: 'Saved Player', password: 'test-upgrade-password' }) });
  assert.equal(signup.status, 200); const account = await signup.json(); assert.equal(account.id, 'legacy-seat'); assert.equal(account.room, room.code); assert.equal(account.account.points, 10000);
  const cookie = signup.headers.get('set-cookie').split(';')[0];
  const resumed = await (await fetch(`${base}/api/room?code=${room.code}`, { headers: { Cookie: cookie } })).json();
  assert.equal(resumed.players[0].name, 'Saved Player'); assert.equal(resumed.account.points, 10000);
  await fetch(`${base}/api/session`, { headers: { Cookie: cookie } });
  assert.equal((await readdir(data)).filter(name => name.includes('.backup.json')).length, 1);
});


test('Account settings routes preserve identity and store private idempotent feedback', async t => {
  const data = await mkdtemp(join(tmpdir(), 'mr-settings-http-'));
  const port = await availablePort(), base = `http://127.0.0.1:${port}`;
  const php = spawn(process.env.PHP_BIN || 'php', ['-S', `127.0.0.1:${port}`, '-t', 'public', 'public/router.php'], {env:{...process.env,RUMMY_DEV:'1',RUMMY_TEST_DATA_DIR:data},stdio:['ignore','ignore','ignore']});
  t.after(async()=>{if(php.exitCode===null){php.kill();await new Promise(r=>php.once('exit',r));}await rm(data,{recursive:true,force:true});});
  for(let i=0;i<80;i++){try{const ready=await fetch(base);await ready.text();break;}catch{await delay(50);}}
  let cookie='', csrf='';
  const call=async(route,input,override={})=>{
    const response=await fetch(`${base}/api/${route}`,{method:input===undefined?'GET':'POST',headers:{Cookie:cookie,...(input===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':csrf,Origin:base}),...override},body:input===undefined?undefined:JSON.stringify(input)});
    if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
    const body=await response.json();if(body.csrf)csrf=body.csrf;return {status:response.status,body};
  };
  await call('session');
  assert.equal((await call('feedback',{id:'a'.repeat(32),category:'idea',message:'Idea'})).status,401);
  const registered=await call('register',{username:'original_name',name:'Player',password:'test-password-long'});
  const identity=registered.body.id;
  assert.equal((await call('username',{username:'updated_name',currentPassword:'wrong-password'})).status,400);
  const updated=await call('username',{username:'updated_name',currentPassword:'test-password-long'});
  assert.equal(updated.status,200);assert.equal(updated.body.id,identity);assert.equal(updated.body.points,10000);
  const input={id:'a'.repeat(32),category:'idea',message:'<script>alert(1)</script>'};
  assert.equal((await call('feedback',input,{'X-CSRF-Token':'bad'})).status,403);
  const saved=await call('feedback',input);assert.equal(saved.status,200);
  assert.deepEqual((await call('feedback',input)).body,saved.body);
  assert.deepEqual((await call(`feedback?id=${input.id}`)).body,saved.body);
  const state=JSON.parse(await readFile(join(data,'state.json'),'utf8'));assert.equal(Object.keys(state.feedback).length,1);
  assert.ok(!JSON.stringify(state.feedback).includes('test-password-long'));
  await call('logout',{logout:true});
  assert.equal((await call(`feedback?id=${input.id}`)).status,401);
  assert.equal((await call('login',{username:'original_name',password:'test-password-long'})).status,400);
  assert.equal((await call('login',{username:'updated_name',password:'test-password-long'})).status,200);
  assert.deepEqual((await call(`feedback?id=${input.id}`)).body,saved.body);
  const elsewhere=cookie;cookie='';await call('session');await call('login',{username:'updated_name',password:'test-password-long'});
  const changed=await call('password',{currentPassword:'test-password-long',newPassword:'a-better-password'});
  assert.equal(changed.status,200);assert.equal(changed.body.account.points,10000);assert.equal((await call('profile')).status,200);
  assert.equal((await fetch(`${base}/api/tables`,{headers:{Cookie:elsewhere}})).status,401);
  assert.equal((await call('deleteaccount',{currentPassword:'test-password-long',confirm:true})).status,400);
  const deleted=await call('deleteaccount',{currentPassword:'a-better-password',confirm:true});
  assert.equal(deleted.status,200);assert.equal(deleted.body.account,null);assert.equal((await call('profile')).status,401);
  assert.equal((await call('login',{username:'updated_name',password:'a-better-password'})).status,400);
});

// A server with relay settings forced on, plus three registered players seated at one table.
async function voiceTable(t) {
  const data = await mkdtemp(join(tmpdir(), 'mr-voice-http-'));
  const port = await availablePort(), base = `http://127.0.0.1:${port}`;
  const php = spawn(process.env.PHP_BIN || 'php', ['-S', `127.0.0.1:${port}`, '-t', 'public', 'public/router.php'], { env: { ...process.env, RUMMY_DEV: '1', RUMMY_TEST_DATA_DIR: data, RUMMY_TEST_VOICE: '1' }, stdio: ['ignore', 'ignore', 'ignore'] });
  t.after(async () => { if (php.exitCode === null) { php.kill(); await new Promise(r => php.once('exit', r)); } await rm(data, { recursive: true, force: true }); });
  for (let i = 0; i < 80; i++) { try { const ready = await fetch(base); await ready.text(); break; } catch { await delay(50); } }
  async function request(user, route, input) {
    const response = await fetch(`${base}/api/${route}`, { method: input === undefined ? 'GET' : 'POST', headers: { Cookie: user.cookie || '', ...(input === undefined ? {} : { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf, Origin: base }) }, body: input === undefined ? undefined : JSON.stringify(input) });
    if (response.headers.get('set-cookie')) user.cookie = response.headers.get('set-cookie').split(';')[0];
    const body = await response.json(); if (body.csrf) user.csrf = body.csrf;
    return { status: response.status, body };
  }
  const players = [];
  for (const username of ['voice_a', 'voice_b', 'voice_c']) {
    const user = {}; await request(user, 'session');
    const registered = await request(user, 'register', { username, name: username, password: 'password-for-test-only' });
    assert.equal(registered.status, 200, registered.body.error); user.id = registered.body.id; players.push(user);
  }
  const [a, b, c] = players;
  const created = await request(a, 'create', { password: '' }); assert.equal(created.status, 200, created.body.error);
  const code = created.body.code;
  for (const user of [b, c]) assert.equal((await request(user, 'join', { code, password: '' })).status, 200);
  const voice = (user, op, extra = {}, table = code) => request(user, 'action', { code: table, action: 'voice', op, ...extra });
  const poll = (user, ack = 0) => request(user, `tables?code=${code}&voice=${code}&voiceAck=${ack}`);
  return { request, voice, poll, a, b, c, code };
}

test('voice signaling delivers offers only to the addressee and survives until acked', async t => {
  const { request, voice, poll, a, b, c, code } = await voiceTable(t);
  const before = (await request(a, `room?code=${code}`)).body;
  assert.equal(before.voiceEnabled, true); assert.deepEqual(before.voice, []);
  for (const user of [a, b, c]) {
    const joined = await voice(user, 'join'); assert.equal(joined.status, 200, joined.body.error);
    assert.ok(joined.body.iceServers.some(server => [server.urls].flat().some(url => url.startsWith('turn:'))));
  }
  const sdp = 'v=0\r\n' + 'a'.repeat(8995);
  const sent = await voice(a, 'signal', { to: b.id, kind: 'offer', sdp });
  assert.equal(sent.status, 200, sent.body.error); assert.deepEqual(sent.body, { ok: true });

  const other = await poll(c);
  assert.equal(other.body.voice.code, code); assert.deepEqual(other.body.voice.signals, []);
  const first = await poll(b), second = await poll(b);
  assert.equal(first.body.voice.signals.length, 1); assert.deepEqual(second.body.voice.signals, first.body.voice.signals);
  const [signal] = first.body.voice.signals;
  assert.deepEqual(signal, { seq: signal.seq, from: a.id, kind: 'offer', sdp });
  assert.deepEqual((await poll(b, signal.seq)).body.voice.signals, []);
  assert.deepEqual((await poll(b)).body.voice.signals, []);
  assert.deepEqual(first.body.voice.members.map(m => m.id).sort(), [a.id, b.id, c.id].sort());
  assert.equal(first.body.active.voice.length, 3);

  assert.deepEqual((await voice(c, 'mute', { muted: true })).body, { ok: true });
  assert.equal((await poll(a)).body.voice.members.find(m => m.id === c.id).muted, true);
  assert.deepEqual((await voice(c, 'leave')).body, { ok: true });
  assert.equal((await voice(a, 'signal', { to: c.id, kind: 'offer', sdp })).status, 400);
  const after = (await request(a, `room?code=${code}`)).body;
  assert.equal(after.version, before.version);
  assert.deepEqual(after.voice.map(m => m.id).sort(), [a.id, b.id].sort());

  // Wrong-typed values are rejected cleanly, and only actions get the larger body.
  for (const [op, extra] of [['mute', { muted: 'yes' }], ['signal', { to: 5, kind: 'offer', sdp }], ['signal', { to: b.id, kind: 1, sdp }], ['signal', { to: b.id, kind: 'offer', sdp: ['v=0'] }], ['shout', {}]]) {
    assert.equal((await voice(a, op, extra)).status, 400, `${op} ${Object.keys(extra)}`);
  }
  for (const query of ['voice=bad', 'voice=', `voice=${code}&voiceAck=-1`, `voice=${code}&voiceAck=abc`]) {
    assert.equal((await request(a, `tables?${query}`)).status, 400, query);
  }
  assert.equal((await request(a, 'join', { code, password: '', padding: 'a'.repeat(9000) })).status, 413);
  assert.equal((await voice(a, 'signal', { to: b.id, kind: 'offer', sdp: 'v=0' + 'a'.repeat(17000) })).status, 413);
  const outsider = {}; await request(outsider, 'session');
  assert.equal((await poll(outsider)).body.voice, null);

  // Joining voice at another table leaves the first one.
  const next = (await request(a, 'create', { password: '' })).body.code;
  assert.equal((await voice(a, 'join', {}, next)).status, 200);
  assert.deepEqual((await request(b, `room?code=${code}`)).body.voice.map(m => m.id), [b.id]);
});

test('voice ice refresh returns relay settings to call members only', async t => {
  const { request, voice, a, c, code } = await voiceTable(t);
  const before = (await request(a, `room?code=${code}`)).body;
  const joined = await voice(a, 'join'); assert.equal(joined.status, 200, joined.body.error);
  const fresh = await voice(a, 'ice');
  assert.equal(fresh.status, 200, fresh.body.error);
  // Static relay settings (the test server's mode) have no expiry to report.
  assert.deepEqual(fresh.body, { iceServers: joined.body.iceServers });
  const outsider = await voice(c, 'ice');
  assert.equal(outsider.status, 400); assert.equal(outsider.body.error, 'That player is not in voice.');
  const after = (await request(a, `room?code=${code}`)).body;
  assert.equal(after.version, before.version);
  assert.deepEqual(after.voice.map(m => m.id), [a.id]);
});

test('voice actions keep the table version so a pending discard still succeeds', async t => {
  const { request, voice, a, b, code } = await voiceTable(t);
  const lobby = (await request(a, `room?code=${code}`)).body;
  const started = await request(a, 'action', { code, action: 'start', version: lobby.version });
  assert.equal(started.status, 200, started.body.error);
  for (const user of [a, b]) assert.equal((await voice(user, 'join')).status, 200);
  assert.equal((await voice(a, 'mute', { muted: true })).status, 200);
  const drawn = await request(a, 'action', { code, action: 'draw', source: 'stock', version: started.body.version });
  assert.equal(drawn.status, 200, drawn.body.error);
  assert.equal((await voice(b, 'mute', { muted: true })).status, 200);
  const discarded = await request(a, 'action', { code, action: 'discard', cardId: drawn.body.hand.at(-1).id, version: drawn.body.version });
  assert.equal(discarded.status, 200, discarded.body.error);
});
