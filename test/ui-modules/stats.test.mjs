import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statsMarkup } from '../../public/ui/stats.js';
import { profileMarkup } from '../../public/ui/profile.js';
import { esc } from './helpers.mjs';

const n = v => Number(v).toLocaleString('en-IN');
const stats = { since: Date.UTC(2026, 11, 24), played: 40, won: 18, winRate: 45, dropped: 3, declared: 12, streak: 2, bestStreak: 6, lowestPenalty: 4, biggestWin: 160, gamesWon: 2,
  modes: { points: { played: 30, won: 14 }, pool: { played: 6, won: 3 }, deals: { played: 4, won: 1 } },
  badges: [{ key: 'first_win', title: 'First win', detail: 'Win any round.', earnedAt: Date.UTC(2026, 11, 24) }, { key: 'champion', title: 'Champion <b>', detail: 'Win a whole Pool or Deals game.', earnedAt: null }] };

test('stats page shows the figures, per-mode table and earned and locked badges', () => {
  const html = statsMarkup(stats, esc, n);
  assert.match(html, /data-stat="winRate"><dt>Win rate<\/dt><dd>45%/);
  assert.match(html, /data-stat="biggestWin"><dt>Biggest win<\/dt><dd>\+160/);
  assert.match(html, /<th scope="row">Pool<\/th><td>6<\/td><td>3<\/td>/);
  assert.match(html, /Badges <span>1 of 2<\/span>/);
  assert.match(html, /class="badge earned" data-badge="first_win"[^]*Earned/);
  assert.match(html, /class="badge" data-badge="champion"[^]*Champion &lt;b>[^]*Not yet/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(statsMarkup({ ...stats, lowestPenalty: null, biggestWin: 0 }, esc, n), /Lowest losing hand<\/dt><dd>—[^]*|Biggest win<\/dt><dd>—/);
  assert.match(statsMarkup(null, esc, n), /after your first finished round/);
});

test('My Account links to Stats & badges, and the profile renders the stats view', () => {
  const profile = { name: 'Me', username: 'me', avatar: null, points: 10000, wins: 0, roundsPlayed: 0, history: [], historyTotal: 0, stats };
  assert.match(profileMarkup(profile, 0, esc, n, 'all', 'account'), /data-profile-view="stats">[^]*Stats &amp; badges/);
  assert.match(profileMarkup(profile, 0, esc, n, 'all', 'stats'), /class="stats-page"/);
});
