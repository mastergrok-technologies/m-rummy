import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountFixture, modeShot, noOverflow } from './helpers.mjs';

// ---------- Quick Play (server/quickplay.php, docs/QUICK_PLAY.md) ----------
for (const [width, height] of [[390, 844], [320, 640]]) {
  test(`quick play picks a mode, seats you and counts down to the deal at ${width}px`, async t => {
    const { page, errors, room, rooms } = await accountFixture(t, { width, height });
    const asked = [];
    await page.route('http://rummy.test/api/quickplay', async route => {
      const body = route.request().postDataJSON(); asked.push(body);
      await new Promise(r => setTimeout(r, 120));
      const next = { ...structuredClone(room), code: 'EEEEEE123456', status: 'lobby', round: 0, hand: [], messages: [], players: [room.players[0]],
        host: room.players[0].id, mode: body.mode, target: body.target, game: null, result: null, quick: true, quickStartAt: Date.now() + 12000 };
      rooms.set(next.code, next);
      return route.fulfill({ json: { ...next, serverTime: Date.now() } });
    });
    await page.locator('[data-home]').click(); await page.locator('.home-dock').waitFor();
    await page.locator('[data-home-tab="points"]').click();
    await page.locator('[data-quick-play]').waitFor();
    assert.equal(await page.locator('[data-quick-mode="points-0"]').getAttribute('aria-pressed'), 'true');
    await page.locator('[data-quick-mode="pool-101"]').click();
    assert.equal(await page.locator('[data-quick-mode="pool-101"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => localStorage.getItem('mr-quick-mode')), 'pool-101');
    assert.equal(await noOverflow(page), true);
    if (width === 390) await modeShot(page, 'quick-play-card', page.locator('.quick-play'));
    await page.locator('[data-quick-play]').click();
    await page.locator('.quick-banner').waitFor();
    assert.deepEqual(asked, [{ mode: 'pool', target: 101 }]);
    assert.match(await page.locator('.quick-banner').innerText(), /Quick Play\s*First deal in 1[12] s · practice bots fill empty seats/);
    const first = Number(await page.locator('[data-quick-countdown]').innerText());
    await page.waitForFunction(start => Number(document.querySelector('[data-quick-countdown]')?.textContent) < start, first, { timeout: 4000 });
    assert.equal(await page.locator('[data-room-mode]').count(), 0, 'Quick tables keep their mode.');
    await page.waitForFunction(() => new URLSearchParams(location.search).get('room') === 'EEEEEE123456');
    assert.equal(await noOverflow(page), true);
    if (width === 390) await modeShot(page, 'quick-play-waiting');
    assert.deepEqual(errors, []);
  });
}
