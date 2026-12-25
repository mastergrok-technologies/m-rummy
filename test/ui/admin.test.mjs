import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, modeShot, noOverflow } from './helpers.mjs';

for (const [width, height] of [[1366, 900], [390, 844]]) test(`admin page and the message players see at ${width}px`, async t => {
  const { page, errors } = await fixture(t, { width, height }, false, {}, { empty: true });
  const notice = { id: 'n1', title: 'Diwali table <b>tonight</b>', body: 'Join us at 8.', time: Date.now(), phones: 3 };
  await page.route('http://rummy.test/api/tables*', async route => { const response = { tables: [], active: null, tableLimit: 1, serverTime: Date.now(), account: { name: 'Me', points: 10000 }, notice }; await route.fulfill({ json: response }); });
  await page.locator('#notice').waitFor(); assert.match(await page.locator('#notice').innerText(), /<b>tonight<\/b>/); assert.equal(await noOverflow(page), true); await modeShot(page, `notice-${width}`);
  await page.locator('[data-notice-close]').click(); await page.waitForTimeout(3000); assert.equal(await page.locator('#notice').isVisible(), false);

  let view = { signedIn: true, csrf: 'c', settings: { signups: true, newTables: true, quickPlay: false, pointValue: 2, maxRooms: 100 }, notices: [], showing: null, alerts: true, counts: { players: 24, tables: 5, playing: 2, phones: 3 } };
  const sent = []; let signedIn = false;
  await page.route('http://rummy.test/api/admin', async route => {
    const input = route.request().postDataJSON(); if (!input) return route.fulfill({ json: signedIn ? view : { signedIn: false } });
    sent.push(input); if (input.action === 'login') { if (input.password !== 'right') return route.fulfill({ status: 401, json: { error: 'Incorrect username or password.' } }); signedIn = true; }
    if (input.action === 'notify') view = { ...view, notices: [notice], showing: 'n1' }; if (input.action === 'settings') view = { ...view, settings: input.settings };
    return route.fulfill({ json: view });
  });
  await page.goto('http://rummy.test/admin.html'); await page.locator('#login').waitFor(); await modeShot(page, `admin-login-${width}`);
  await page.fill('#login [name=username]', 'boss'); await page.fill('#login [name=password]', 'wrong'); await page.click('#login > button');
  await page.getByText('Incorrect username').waitFor(); await page.fill('#login [name=password]', 'right'); await page.click('#login > button'); await page.locator('#portal').waitFor();
  assert.equal(await page.locator('[data-count=players]').innerText(), '24'); assert.equal(await page.locator('[name=quickPlay]').isChecked(), false);
  await page.fill('[name=pointValue]', '4');
  await page.fill('#notify [name=title]', 'Hello'); await page.fill('#notify [name=body]', 'All'); await page.click('#notify > button'); await page.getByText('Remove from the website').waitFor();
  assert.equal(await page.inputValue('[name=pointValue]'), '4', 'Sending a message keeps unsaved settings.');
  await page.locator('#settings .switch', { hasText: 'Quick Play' }).click(); await page.click('#settings > button'); await page.getByText('Settings saved.').waitFor();
  assert.deepEqual(sent.at(-1).settings, { signups: true, newTables: true, quickPlay: true, pointValue: 4, maxRooms: 100 });
  assert.equal(await page.locator('#notices b').count(), 0); assert.equal(await noOverflow(page), true); await modeShot(page, `admin-${width}`); assert.deepEqual(errors, []);
});
