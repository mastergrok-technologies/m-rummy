import test from 'node:test';
import assert from 'node:assert/strict';
import { eventDetail, eventTitle, passwordIssue } from '../src/you/words.js';
import { samplePage } from '../dev/sample-pages.mjs';

test('points history says what each line was for', () => {
  const page = samplePage('profile', new URLSearchParams(), 'Asha'), of = type => page.history.find(event => event.type === type);
  assert.equal(eventTitle(of('daily')), 'Daily bonus'); assert.equal(eventDetail(of('daily')), '');
  assert.equal(eventTitle(of('win')), 'Round 27 won'); assert.equal(eventDetail(of('win')), 'Table 48213');
  assert.equal(eventDetail(of('loss')), 'Priya won, you had 20 penalty points');
  assert.equal(eventTitle({ type: 'signup' }), 'Welcome bonus');
  const gift = { type: 'daily', admin: true, note: 'Diwali prize' }; assert.equal(eventTitle(gift), 'From the M Rummy team'); assert.equal(eventDetail(gift), 'Diwali prize');
  const game = { type: 'loss', room: '1', round: 6, game: { mode: 'pool', target: 101, winner: 'Ravi', totalPenalty: 84 } };
  assert.equal(eventTitle(game), 'Pool 101 game played'); assert.equal(eventDetail(game), 'Ravi won, you had 84 penalty points');
  assert.equal(eventDetail({ type: 'loss', round: 2, match: { winner: 'Ravi', penalty: null, totalPenalty: null } }), 'Ravi won');
});
test('a new password is checked on the phone first', () => {
  assert.match(passwordIssue('', 'a-better-password', 'a-better-password'), /current/); assert.match(passwordIssue('old-password', 'short', 'short'), /10/);
  assert.match(passwordIssue('old-password', 'a-better-password', 'another-one'), /match/); assert.match(passwordIssue('old-password', 'old-password', 'old-password'), /different/);
  assert.equal(passwordIssue('old-password', 'a-better-password', 'a-better-password'), '');
});
test('a Teen Patti round is named with its pot', () => {
  const event = { kind: 'teenpatti', type: 'win', amount: 80, round: 2, room: '12345', match: { winner: 'Asha', pot: 170, penalty: null } };
  assert.equal(eventTitle(event), 'Teen Patti won'); assert.equal(eventDetail(event), 'Asha won the pot of 170'); assert.equal(eventTitle({ ...event, type: 'loss' }), 'Teen Patti played');
});
