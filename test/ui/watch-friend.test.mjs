import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers.mjs';

const hand = suit => Array.from({ length: 13 }, (_, i) => ({ id: `${suit}-${i}`, rank: i + 1, suit }));
const players = [{ id: 'me', name: 'Me', total: 0, turns: 0, count: 13, dropped: true, penalty: 20 }, { id: 'priya', name: 'Priya', total: 0, count: 13 }, { id: 'asha', name: 'Asha', total: 0, count: 13 }];
const out = { turn: 'priya', players, watch: [{ id: 'priya', name: 'Priya', hand: hand('S') }, { id: 'asha', name: 'Asha', hand: hand('D') }] };
for (const viewport of [{ width: 844, height: 390 }, { width: 390, height: 844 }, { width: 1366, height: 768 }]) {
  test(`after dropping you can watch each friend's cards (${viewport.width}px)`, async t => {
    const { page, requests, errors } = await fixture(t, viewport, false, out), watch = page.locator('[data-action="watch"]'), cards = page.locator('#player-hand-panel .hand-scroll');
    assert.equal(await watch.innerText(), 'Watch Priya'); await watch.click();
    assert.match(await page.locator('.showdown-note').innerText(), /Priya’s cards/); assert.equal(await cards.locator('[aria-label*="spades"]').count(), 13); assert.equal(await cards.locator('[data-card]').count(), 0); assert.equal(await page.locator('.hand-tools [data-action="arrange"]').isDisabled(), true);
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/watch-${viewport.width}.png` });
    await watch.click(); assert.equal(await cards.locator('[aria-label*="diamonds"]').count(), 13);
    assert.equal(await watch.innerText(), 'My cards'); await watch.click(); assert.equal(await cards.locator('[data-card]').count(), 13);
    assert.deepEqual(requests, []); assert.deepEqual(errors, []);
  });
}
