import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountFixture, modeShot, noOverflow } from './helpers.mjs';

// ---------- Stats & badges (server/stats.php, docs/STATS.md) ----------
for (const [width, height] of [[390, 844], [320, 640]]) {
  test(`stats and badges open from the menu and My Account at ${width}px`, async t => {
    const { page, errors, profile } = await accountFixture(t, { width, height });
    const badges = [['first_win', 'First win', 1], ['streak_5', 'On a roll', 1], ['wins_25', 'Seasoned', 0], ['lightning', 'Lightning', 0], ['big_pot', 'Big pot', 1],
      ['bot_breaker', 'Bot breaker', 0], ['all_rounder', 'All-rounder', 0], ['champion', 'Champion', 0], ['regular', 'Regular', 1], ['friendly', 'Friendly', 0]]
      .map(([key, title, earned]) => ({ key, title, detail: `How to earn ${title}.`, earnedAt: earned ? Date.now() - 86400000 : null }));
    const stats = { since: Date.now() - 7 * 86400000, played: 42, won: 21, winRate: 50, dropped: 4, declared: 15, streak: 3, bestStreak: 6, lowestPenalty: 2, biggestWin: 175, gamesWon: 1,
      modes: { points: { played: 30, won: 15 }, pool: { played: 8, won: 4 }, deals: { played: 4, won: 2 } }, badges };
    await page.route('http://rummy.test/api/profile*', route => route.fulfill({ json: { ...profile, history: [], historyTotal: 0, historyAllTotal: 0, historyFilter: 'all', historyOffset: 0, stats } }));
    await page.locator('[data-home]').click(); await page.locator('.home-dock').waitFor();
    await page.locator('[data-home-menu]').click(); await page.locator('[data-menu="stats"]').click();
    await page.locator('#profile-dialog[open] .stats-page').waitFor();
    assert.equal(await page.locator('#profile-page-title').innerText(), 'Stats & badges');
    assert.match(await page.locator('[data-stat="winRate"]').innerText(), /50%/);
    assert.match(await page.locator('.stats-badges h3').innerText(), /4 of 10/);
    assert.equal(await page.locator('.badge.earned').count(), 4);
    assert.equal(await noOverflow(page), true);
    if (width === 390) await modeShot(page, 'stats-page');
    await page.locator('#profile-dialog .page-head [data-profile-view="account"]').click();
    await page.locator('#profile-content .profile-identity').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.profileView), 'stats', 'Back returns to the Stats & badges row.');
    await page.locator('#profile-content [data-profile-view="stats"]').click();
    await page.locator('.stats-page').waitFor();
    assert.deepEqual(errors, []);
  });
}
