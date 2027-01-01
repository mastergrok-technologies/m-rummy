import test from 'node:test';
import assert from 'node:assert/strict';
import { esc } from './helpers.mjs';
import { accountPageMarkup, passwordProblem } from '../../public/ui/account-pages.js';
import { profileMarkup } from '../../public/ui/profile.js';

test('the password and delete sheets escape the username, start empty and say what happens', () => {
  const password = accountPageMarkup('password', { username: '<me>' }, esc), remove = accountPageMarkup('delete', { username: '<me>', atTable: true }, esc);
  for (const html of [password, remove]) { assert.doesNotMatch(html, /<me>/); assert.doesNotMatch(html, /type="password"[^>]*value=/); assert.match(html, /id="account-page-status" role="status"/); }
  assert.equal(password.match(/autocomplete="new-password"/g).length, 2); assert.match(password, /Every other phone or browser is signed out/);
  assert.match(remove, /cannot be undone/); assert.match(remove, /name="confirm" required/); assert.match(remove, /You leave your table now/);
  assert.doesNotMatch(accountPageMarkup('delete', { username: 'me', atTable: false }, esc), /You leave your table/);
});
test('password problems are found before anything is sent', () => {
  const form = { currentPassword: 'old-password', newPassword: 'new-password', confirmPassword: 'new-password' };
  assert.equal(passwordProblem(form), ''); assert.match(passwordProblem({ ...form, confirmPassword: 'other-password' }), /do not match/);
  assert.match(passwordProblem({ ...form, newPassword: 'old-password', confirmPassword: 'old-password' }), /different/); assert.match(passwordProblem({ ...form, newPassword: '😀'.repeat(33), confirmPassword: '😀'.repeat(33) }), /shorter/);
});
test('My Account links to both', () => {
  const html = profileMarkup({ name: 'Me', username: 'me', points: 10000, wins: 0, roundsPlayed: 0, history: [], historyTotal: 0 }, 0, esc, String);
  assert.match(html, /data-account-view="password"/); assert.match(html, /data-account-view="delete">Delete account</);
});
