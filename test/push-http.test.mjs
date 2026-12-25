import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { generateKeyPairSync, verify } from 'node:crypto';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const listen = server => new Promise(done => server.listen(0, '127.0.0.1', () => done(server.address().port)));
test('an alert reaches Google signed, only for the player who is away', async t => {
  const data = await mkdtemp(join(tmpdir(), 'mr-push-')), { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), calls = [];
  const google = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk;
    calls.push({ url: request.url, body, auth: request.headers.authorization });
    response.end(JSON.stringify(request.url === '/token' ? { access_token: 'pass-1', expires_in: 3600 } : { name: 'sent' }));
  });
  const fake = `http://127.0.0.1:${await listen(google)}`, spare = createServer(), port = await listen(spare); await new Promise(done => spare.close(done));
  await writeFile(join(data, 'firebase.json'), JSON.stringify({ project_id: 'club', client_email: 'club@example.test', token_uri: `${fake}/token`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }));
  const php = spawn(process.env.PHP_BIN || 'php', ['-S', `127.0.0.1:${port}`, '-t', 'public', 'public/router.php'], { cwd: resolve('.'), env: { ...process.env, RUMMY_DEV: '1', RUMMY_TEST_DATA_DIR: data, RUMMY_TEST_PUSH_URL: fake }, stdio: 'ignore' });
  t.after(async () => { php.kill(); google.close(); google.closeAllConnections(); await rm(data, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) { try { if ((await fetch(base)).ok) break; } catch { /* Starting. */ } await delay(50); }
  const player = async name => {
    const me = { cookie: '' }, send = async (route, input) => {
      const response = await fetch(`${base}/api/${route}`, { method: input ? 'POST' : 'GET', headers: { Cookie: me.cookie, Origin: base, ...(input && { 'Content-Type': 'application/json', 'X-CSRF-Token': me.csrf }) }, body: input && JSON.stringify(input) });
      me.cookie = response.headers.get('set-cookie')?.split(';')[0] || me.cookie; const body = await response.json(); if (body.csrf) me.csrf = body.csrf; return { status: response.status, body };
    };
    await send('session'); await send('register', { name, username: name, password: 'long-enough-pw' }); return send;
  };
  const asha = await player('asha'), bala = await player('bala');
  assert.equal((await (await player('guest_x'))('push', { token: 'x', on: true })).status, 400);
  assert.equal((await bala('push', { token: 'phone-of-bala-0123456789', on: true })).status, 200);
  await bala(`tables?client=${'b'.repeat(32)}&visible=0&sequence=1`);
  const { body: room } = await asha('create', { mode: 'points', target: 0, seats: 2 });
  assert.equal((await bala('join', { code: room.code })).status, 200);
  let view = (await asha(`room?code=${room.code}`)).body;
  if (view.turn !== view.me) { // Bala was dealt the first turn: play it, then come back round.
    let his = (await bala('action', { code: room.code, version: view.version, action: 'draw', source: 'stock' })).body;
    his = (await bala('action', { code: room.code, version: his.version, action: 'discard', cardId: his.hand[13].id })).body; view = (await asha(`room?code=${room.code}`)).body;
  }
  calls.splice(0, calls.length, ...calls.filter(call => call.url === '/token'));
  view = (await asha('action', { code: room.code, version: view.version, action: 'draw', source: 'stock' })).body;
  assert.equal((await asha('action', { code: room.code, version: view.version, action: 'discard', cardId: view.hand[13].id })).status, 200);
  for (let i = 0; i < 40 && !calls.some(call => call.url !== '/token'); i++) await delay(50);
  const signed = new URLSearchParams(calls.find(call => call.url === '/token').body).get('assertion').split('.');
  assert.ok(verify('sha256', Buffer.from(signed.slice(0, 2).join('.')), publicKey, Buffer.from(signed[2], 'base64url')));
  assert.equal(JSON.parse(Buffer.from(signed[1], 'base64url')).iss, 'club@example.test');
  const sent = calls.filter(call => call.url !== '/token'); assert.equal(sent.length, 1);
  assert.equal(sent[0].url, '/v1/projects/club/messages:send'); assert.equal(sent[0].auth, 'Bearer pass-1');
  const { message } = JSON.parse(sent[0].body);
  assert.deepEqual([message.token, message.notification.title, message.data.code], ['phone-of-bala-0123456789', 'It’s your turn', room.code]);
  assert.match(message.android.ttl, /^[1-9]\d?s$/);
  assert.equal(calls.filter(call => call.url === '/token').length, 1);
  assert.equal((await stat(join(data, 'firebase-access.json'))).mode & 0o777, 0o600);
  assert.doesNotMatch(await readFile(join(data, 'state.json'), 'utf8'), /pass-1/);
});
