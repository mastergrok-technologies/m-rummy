import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickPlayMarkup, quickSeconds, quickBannerMarkup, quickKey } from '../../public/ui/quick-play.js';
import { homeMarkup } from '../../public/ui/home.js';
import { waitingRoomMarkup } from '../../public/ui/waiting-room.js';
import { esc } from './helpers.mjs';

const n = v => Number(v).toLocaleString('en-IN');

test('quick play card: four modes, the chosen one pressed, one Play now button', () => {
  const html = quickPlayMarkup({ mode: 'pool', target: 201 });
  assert.deepEqual([...html.matchAll(/data-quick-mode="([^"]+)" aria-pressed="(true|false)"/g)].map(m => `${m[1]}:${m[2]}`), ['points-0:false', 'pool-101:false', 'pool-201:true', 'deals-2:false']);
  assert.equal((html.match(/data-quick-play/g) || []).length, 1);
  assert.equal(quickKey('points', 999), 'points-0');
  const account = { name: 'Me', avatar: null, points: 10000, wins: 0, roundsPlayed: 0 };
  assert.match(homeMarkup(account, [], 3, 'points', esc, n), /class="quick-play"[^]*data-quick-mode="points-0" aria-pressed="true"/);
  assert.doesNotMatch(homeMarkup(account, [], 3, 'joined', esc, n), /quick-play/);
});

test('quick banner counts down to the deal and only shows on quick tables between rounds', () => {
  assert.equal(quickSeconds(10_500, 0), 11); assert.equal(quickSeconds(1000, 5000), 0); assert.equal(quickSeconds(null, 0), null);
  const state = { quick: true, status: 'lobby', quickStartAt: 12_000, players: [{ id: 'me' }] };
  assert.match(quickBannerMarkup(state, 0), /Quick Play[^]*First deal in <strong data-quick-countdown>12<\/strong> s · practice bots fill empty seats/);
  assert.match(quickBannerMarkup({ ...state, status: 'finished', players: [{ id: 'me' }, { id: 'x' }] }, 0), /Next deal in <strong data-quick-countdown>12/);
  assert.doesNotMatch(quickBannerMarkup({ ...state, players: [{ id: 'me' }, { id: 'x' }] }, 0), /practice bots/);
  assert.match(quickBannerMarkup({ ...state, quickStartAt: null }, 0), /starts when the table is ready/);
  assert.equal(quickBannerMarkup({ ...state, status: 'playing' }, 0), '');
  assert.equal(quickBannerMarkup({ ...state, quick: false, quickStartAt: null }, 0), '');
  const points = quickBannerMarkup({ ...state, quick: false, status: 'finished', quickStartAt: 20_000 }, 0);
  assert.match(points, /Next deal in <strong data-quick-countdown>20/); assert.doesNotMatch(points, /Quick Play/);
});

test('the waiting room of a quick table shows the countdown and no mode picker', () => {
  const state = { code: 'ABCDEF123456', host: 'me', me: 'me', status: 'lobby', mode: 'pool', target: 101, messages: [], hasPassword: false, quick: true, quickStartAt: 9000,
    players: [{ id: 'me', name: 'Me' }] };
  const html = waitingRoomMarkup(state, '', '', esc, () => '', 'medium', 0);
  assert.match(html, /quick-banner[^]*First deal in <strong data-quick-countdown>9/);
  assert.match(html, /Quick Play table/);
  assert.doesNotMatch(html, /data-room-mode/);
  assert.match(waitingRoomMarkup({ ...state, quick: false }, '', '', esc, () => '', 'medium', 0), /data-room-mode/);
});

test('a friends table shows its own seats, who is missing and the points value, and offers no bots', async () => {
  const { waitingRoomMarkup } = await import('../../public/ui/waiting-room.js');
  const html = waitingRoomMarkup({ code: '48213', me: 'me', host: 'me', status: 'lobby', mode: 'points', target: 0, seats: 3, value: 5, messages: [], players: [{ id: 'me', name: 'Me' }] }, '', '', String, () => '');
  assert.match(html, /1 \/ 3 seated/); assert.match(html, /Waiting for 2 more friends/); assert.match(html, /losing with 30 costs 150/);
  assert.equal(html.match(/waiting-seat-open/g).length, 2); assert.doesNotMatch(html, /data-action="addBot"|data-bot-level/); assert.match(html, /data-action="start"[^>]*disabled/);
});

test('after a declaration the table offers Submit cards in place of the play buttons', async () => {
  const { gameplayMarkup } = await import('../../public/ui/gameplay.js'), { gameplayState, gameplayHelpers } = await import('./helpers.mjs');
  const state = gameplayState(), other = state.players.find(p => p.id !== state.me), draw = waiting => gameplayMarkup({ ...state, status: 'playing', phase: 'arrange', turn: other.id, showdown: { id: other.id, name: other.name, waiting } }, [], new Set(), '', '', gameplayHelpers);
  assert.match(draw([state.me]), /data-action="submit">Submit cards/); assert.doesNotMatch(draw([state.me]), /data-action="drop"/); assert.doesNotMatch(draw([]), /data-action="submit"/);
});

test('a friends table keeps everyone in the call: Mute only, no Leave voice', async () => {
  const { voiceBarMarkup } = await import('../../public/ui/voice.js'), call = { enabled: true, inCall: true, muted: true, members: 2 };
  assert.match(voiceBarMarkup({ ...call, fixed: true }, String), /Unmute/); assert.doesNotMatch(voiceBarMarkup({ ...call, fixed: true }, String), /data-voice="leave"/); assert.match(voiceBarMarkup(call, String), /data-voice="leave"/);
});
