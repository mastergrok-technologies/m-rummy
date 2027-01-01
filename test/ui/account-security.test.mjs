// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountFixture, modeShot, noOverflow } from './helpers.mjs';

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`changing the password and deleting the account at ${viewport.width}px`, async t => {
    const { page, errors } = await accountFixture(t, viewport), sent = [];
    for (const route of ['password', 'deleteaccount']) await page.route(`http://rummy.test/api/${route}`, call => {
      const input = call.request().postDataJSON(); sent.push([route, input]);
      if (input.currentPassword === 'wrong-password') return call.fulfill({ status: 400, json: { error: 'Incorrect current password.' } });
      return call.fulfill({ json: { id: 'me', csrf: 'fresh', rooms: [], account: route === 'password' ? { username: 'me' } : null } });
    });
    await page.locator('[data-home]').click(); await page.locator('[data-home-menu]').click(); await page.locator('[data-menu="account"]').click();
    await page.locator('#profile-dialog [data-account-view="password"]').click(); await page.locator('#password-form').waitFor();
    const fill = async (current, next, again) => { await page.locator('#password-current').fill(current); await page.locator('#password-new').fill(next); await page.locator('#password-again').fill(again); await page.locator('#password-form [type=submit]').click(); };
    assert.equal(await noOverflow(page), true); await modeShot(page, `account-password-${viewport.width}`);
    await page.locator('[data-password-toggle="password-new"]').click(); assert.equal(await page.locator('#password-new').getAttribute('type'), 'text');
    await fill('old-password', 'a-better-password', 'another-password'); assert.match(await page.locator('#account-page-status').innerText(), /do not match/); assert.equal(sent.length, 0);
    await fill('wrong-password', 'a-better-password', 'a-better-password'); await page.locator('#account-page-status', { hasText: 'Incorrect current password.' }).waitFor();
    for (const id of ['current', 'new', 'again']) assert.equal(await page.locator(`#password-${id}`).inputValue(), '');
    await fill('old-password', 'a-better-password', 'a-better-password'); await page.locator('#toast', { hasText: 'Password changed' }).waitFor();
    assert.deepEqual(sent.at(-1), ['password', { currentPassword: 'old-password', newPassword: 'a-better-password' }]);
    await page.waitForFunction(() => document.activeElement?.dataset.accountView === 'password');

    await page.locator('#profile-dialog [data-account-view="delete"]').click(); await page.locator('#delete-account-form').waitFor();
    assert.equal(await noOverflow(page), true); await modeShot(page, `account-delete-${viewport.width}`);
    await page.locator('#delete-password').fill('a-better-password'); await page.locator('.delete-account-button').click(); assert.equal(sent.length, 2); // The box is not ticked.
    await page.locator('#delete-account-form [name=confirm]').check(); await page.locator('.delete-account-button').click();
    await page.locator('#auth-form').waitFor(); await page.locator('#toast', { hasText: 'Your account is deleted.' }).waitFor();
    assert.deepEqual(sent.at(-1), ['deleteaccount', { currentPassword: 'a-better-password', confirm: true }]);
    assert.equal(await page.locator('dialog[open]').count(), 0); assert.deepEqual(errors, []);
  });
}
