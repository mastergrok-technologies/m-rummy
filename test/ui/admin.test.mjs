import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, modeShot, noOverflow } from './helpers.mjs';

const settings = { signups: true, newTables: true, quickPlay: false, pointValue: 2, maxRooms: 100, turnSeconds: 60, arrangeSeconds: 60, signupPoints: 10000, dailyBonus: 100 };
for (const [width, height] of [[1366, 900], [390, 844]]) test(`admin page and the message players see at ${width}px`, async t => {
  const { page, errors } = await fixture(t, { width, height }, false, {}, { empty: true });
  const now = Date.now(), notice = { id: 'n1', title: 'Diwali table <b>tonight</b>', body: 'Join us at 8.', time: now, phones: 3 };
  await page.route('http://rummy.test/api/tables*', route => route.fulfill({ json: { tables: [], active: null, tableLimit: 1, serverTime: now, account: { name: 'Me', points: 10000 }, notice } }));
  await page.locator('#notice').waitFor(); assert.match(await page.locator('#notice').innerText(), /<b>tonight<\/b>/); assert.equal(await noOverflow(page), true); await modeShot(page, `notice-${width}`);
  await page.locator('[data-notice-close]').click(); await page.waitForTimeout(3000); assert.equal(await page.locator('#notice').isVisible(), false);

  let view = { signedIn: true, csrf: 'c', settings, notices: [], showing: null, alerts: true, counts: { players: 24, tables: 1, playing: 1, phones: 3 } };
  const asha = { name: 'Asha <i>', username: 'asha', points: 10250, online: true, blocked: false }, sent = []; let signedIn = false;
  const pages = { players: () => ({ total: 1, players: asha.deleted ? [] : [asha] }), log: () => ({ log: [{ time: now, text: 'Signed in.' }] }),
    player: () => ({ player: { ...asha, wins: 4, roundsPlayed: 9, createdAt: now, friends: 2, phones: 1, tables: ['12345'], events: [{ type: 'admin', amount: 250, balance: 10250, time: now, note: 'Prize' }] } }),
    tables: () => ({ tables: [{ code: '12345', mode: 'pool', target: 101, status: 'playing', round: 3, quick: false, updatedAt: now, players: [{ name: asha.name, username: 'asha', bot: false, host: true, total: 40 }, { name: 'Bot 1', username: null, bot: true, host: false, total: 12 }] }] }),
    suggestions: () => ({ total: 1, suggestions: [{ id: 'f', category: 'idea', message: 'Bigger cards', time: now, done: false, name: 'Asha', username: 'asha' }] }) };
  await page.route('http://rummy.test/api/admin*', async route => {
    const input = route.request().postDataJSON(), wanted = new URL(route.request().url()).searchParams.get('view'); if (!input) return route.fulfill({ json: signedIn ? { ...view, ...pages[wanted]?.() } : { signedIn: false } });
    sent.push(input); if (input.action === 'login') { if (input.password !== 'right') return route.fulfill({ status: 401, json: { error: 'Incorrect username or password.' } }); signedIn = true; }
    if (input.action === 'notify') view = { ...view, notices: [notice], showing: 'n1' }; if (input.action === 'settings') view = { ...view, settings: input.settings }; if (input.action === 'block') asha.blocked = true; if (input.action === 'deletePlayer') asha.deleted = true;
    return route.fulfill({ json: view });
  });
  const tab = name => page.locator(`[data-tab=${name}]`).click(), said = text => page.locator('#status', { hasText: text }).waitFor(), shot = async name => { assert.equal(await noOverflow(page), true, name); await modeShot(page, `admin-${name}-${width}`); };
  await page.goto('http://rummy.test/admin.html'); await page.locator('#login').waitFor();
  await page.fill('#login [name=username]', 'boss'); await page.fill('#login [name=password]', 'wrong'); await page.click('#login > button');
  await said('Incorrect username'); await page.fill('#login [name=password]', 'right'); await page.click('#login > button'); await page.locator('#portal').waitFor();
  assert.equal(await page.locator('[data-count=players]').innerText(), '24');
  await tab('settings'); assert.equal(await page.locator('[name=quickPlay]').isChecked(), false); await page.fill('[name=turnSeconds]', '45');
  await tab('messages'); await page.fill('#notify [name=title]', 'Hello'); await page.fill('#notify [name=body]', 'All'); await page.click('#notify > button'); await page.getByText('Remove from the website').waitFor(); assert.equal(await page.locator('#notices b').count(), 0);
  await tab('settings'); assert.equal(await page.inputValue('[name=turnSeconds]'), '45', 'Sending a message keeps unsaved settings.');
  await page.locator('#settings .switch', { hasText: 'Quick Play' }).click(); await page.click('#settings > button'); await said('Settings saved.'); assert.deepEqual(sent.at(-1).settings, { ...settings, quickPlay: true, turnSeconds: 45 }); await shot('settings');
  await tab('players'); await page.locator('#players-list .row').waitFor(); await shot('players'); await page.locator('#players-list .row').click(); await page.locator('#player h2').waitFor();
  assert.equal(await page.locator('#player h2').innerText(), 'Asha <i>'); await shot('player');
  await page.fill('#player [name=amount]', '-50'); await page.fill('#player [name=note]', 'Mistake'); await page.getByRole('button', { name: 'Change points' }).click(); await said('points were changed'); assert.deepEqual(sent.at(-1), { action: 'points', username: 'asha', amount: -50, note: 'Mistake' });
  const before = sent.length; await page.getByRole('button', { name: 'Block', exact: true }).click(); await page.locator('#ask[open]').waitFor(); await shot('ask'); await page.getByRole('button', { name: 'Cancel' }).click(); assert.equal(sent.length, before, 'Cancel does nothing.');
  await page.getByRole('button', { name: 'Block', exact: true }).click(); await page.locator('#ask-yes').click(); await said('is blocked'); await page.getByRole('button', { name: 'Unblock' }).waitFor();
  await tab('tables'); await page.getByRole('heading', { name: 'Table 12345' }).waitFor(); await shot('tables'); await page.getByRole('button', { name: 'Close this table' }).click(); await page.locator('#ask-yes').click(); await said('is closed'); assert.deepEqual(sent.at(-1), { action: 'closeTable', code: '12345' });
  await tab('suggestions'); await page.getByText('Bigger cards').waitFor(); await page.getByRole('button', { name: 'Mark as done' }).click(); await said('Marked as done'); await shot('suggestions');
  await page.locator('#suggestions-list').getByRole('button', { name: 'Asha' }).click(); await page.getByRole('button', { name: 'Delete player' }).click(); await page.locator('#ask-yes').click(); await said('was deleted'); await page.getByText('Nobody matches that.').waitFor();
  await tab('log'); await page.getByText('Signed in.').waitFor(); await shot('log'); assert.deepEqual(errors, []);
});
