/** Asking friends to a table without a code: Create table, the waiting room, and the popup (public/app/invites.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, modeShot, noOverflow } from './helpers.mjs';

const invite = (id, code = '48213') => ({ id, fromName: 'Priya <b>', code, mode: 'pool', target: 101, time: Date.now(), expiresAt: Date.now() + 900000 });
/** Friends come from this book; asking one marks them invited, as the server does. */
async function friendsBook(page) {
  const book = { friends: [['priya', 'Priya Sharma', 'online'], ['ravi', 'Ravi', 'away'], ['sam', 'Sam', 'offline']].map(([username, name, presence]) => ({ username, name, presence, avatar: null, invited: [], seated: [] })), posts: [] };
  await page.route('http://rummy.test/api/friends', route => {
    const body = route.request().postDataJSON(); if (body) book.posts.push(body);
    if (body?.op === 'invite') book.friends.find(one => one.username === body.username).invited.push(body.code);
    return route.fulfill({ json: { friends: book.friends, requests: [], people: [], invites: [] } });
  });
  return book;
}
for (const [width, height] of [[1366, 900], [390, 844]]) {
  test(`friends are picked in Create table and asked from the waiting room at ${width}px`, async t => {
    const { page, errors, requests, rooms } = await fixture(t, { width, height }, false, {}, { empty: true }), book = await friendsBook(page);
    await page.locator('[data-home-entry="create"]').first().click(); await page.locator('#tables-dialog [data-pick-friend]').first().waitFor();
    for (const name of ['priya', 'ravi']) await page.locator(`[data-pick-friend][value=${name}]`).check();
    assert.equal(await page.inputValue('#new-table-seats'), '3', 'Everyone asked gets a seat.');
    await page.locator('#tables-dialog fieldset').scrollIntoViewIfNeeded(); assert.equal(await noOverflow(page), true); await modeShot(page, `invite-pick-${width}`);
    for (const name of ['priya', 'ravi']) book.friends.find(one => one.username === name).invited.push('CCCCCC123456');
    await page.locator('#table-entry-submit').click(); await page.locator('.waiting-friends .friend-row').first().waitFor();
    assert.deepEqual(requests.find(one => one.create).create.invite, ['priya', 'ravi']);
    assert.match(await page.locator('.waiting-friends').innerText(), /Priya Sharma[^]*Invited[^]*Ravi[^]*Invited[^]*Sam[^]*Invite/);
    await page.locator('.waiting-friends [data-friend-invite=sam]').click(); await page.locator('.waiting-friends [data-friend-invite=sam]:disabled', { hasText: 'Invited' }).waitFor();
    assert.deepEqual(book.posts, [{ op: 'invite', username: 'sam', code: 'CCCCCC123456' }]); assert.match(await page.locator('.toast-text').innerText(), /without the code/);
    // Priya sits down: the poll redraws the room, and the list follows.
    book.friends[0].seated.push('CCCCCC123456'); const room = rooms.get('CCCCCC123456'); room.players = [...room.players, { id: 'p', name: 'Priya', total: 0, count: 0, turns: 0 }]; room.version++;
    await page.locator('.waiting-friends .friend-asked', { hasText: 'At the table' }).waitFor();
    assert.equal(await noOverflow(page), true); await page.locator('.waiting-friends').scrollIntoViewIfNeeded(); await modeShot(page, `invite-waiting-${width}`); assert.deepEqual(errors, []);
  });
  test(`an invite pops up over any home page, and Join needs no code at ${width}px`, async t => {
    const { page, room, rooms, errors } = await fixture(t, { width, height }, false, {}, { empty: true }); await friendsBook(page);
    const old = invite('a'.repeat(16)), next = invite('b'.repeat(16)), last = invite('c'.repeat(16)), joins = [], dialog = page.locator('#invited-dialog');
    const social = (...invites) => { room.account = { ...room.account, username: 'me', social: { requests: 0, invites } }; };
    await page.route('http://rummy.test/api/join', route => { joins.push(route.request().postDataJSON()); const joined = { ...structuredClone(room), code: '48213', status: 'lobby', round: 0, hand: [], game: null }; rooms.set('48213', joined); social(); return route.fulfill({ json: { ...joined, serverTime: Date.now() } }); });
    social(old); await page.locator('.home-invites .table-invite').waitFor(); await page.waitForTimeout(1500); assert.equal(await dialog.isVisible(), false, 'An invite already waiting stays a banner.');
    await page.locator('[data-home-menu]').first().click(); await page.locator('#menu-dialog[open]').waitFor();
    social(next, old); await dialog.waitFor(); assert.match(await dialog.innerText(), /Priya <b> invited you to play[^]*Pool 101 table\. You don’t need a code/); assert.equal(await noOverflow(page), true); await modeShot(page, `invite-popup-${width}`);
    social(old); await dialog.waitFor({ state: 'hidden' }); // The table filled up or closed.
    social(last, old); await dialog.waitFor(); await dialog.locator('[data-invited=join]').click(); await page.locator('.waiting-page').waitFor();
    assert.deepEqual(joins, [{ code: '48213', invite: last.id }]); assert.equal(await page.locator('dialog[open]').count(), 0); assert.deepEqual(errors, []);
  });
}
test('at a table an invite is only a short message', async t => {
  const { page, room, errors } = await fixture(t, { width: 390, height: 844 }); await page.waitForTimeout(1500);
  const social = (...invites) => { room.account = { ...room.account, social: { requests: 0, invites } }; };
  social(); await page.waitForTimeout(2600); social(invite('b'.repeat(16)));
  await page.locator('.toast-text', { hasText: 'invited you to play. Leave your table first' }).waitFor(); assert.equal(await page.locator('#invited-dialog').isVisible(), false); assert.deepEqual(errors, []);
});
