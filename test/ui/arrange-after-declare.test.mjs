import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, makeGroup, until } from './helpers.mjs';

const shots = process.env.UI_SHOTS;
const showdown = { phase: 'arrange', turn: 'other', showdown: { id: 'other', name: 'Friend', waiting: ['me'] } };
for (const viewport of [{ width: 844, height: 390 }, { width: 390, height: 844 }, { width: 1366, height: 768 }]) {
  test(`after a declaration you group your cards and submit them (${viewport.width}px)`, async t => {
    const { page, requests, errors } = await fixture(t, viewport, false, showdown);
    await makeGroup(page, ['card-0', 'card-1', 'card-2']); await page.locator('.hand-group[data-group="0"]').waitFor();
    if (shots) await page.screenshot({ path: `${shots}/arrange-${viewport.width}.png` });
    assert.match(await page.locator('.showdown-note').innerText(), /Friend declared\s+Group your cards, then submit/);
    assert.equal(await page.locator('[data-action="drop"], [data-action="declare"]').count(), 0);
    await page.locator('[data-action="submit"]').click();
    await until(() => requests.some(r => r.action === 'submit'));
    assert.deepEqual(requests.find(r => r.action === 'submit').groups[0], ['card-0', 'card-1', 'card-2']); assert.deepEqual(errors, []);
  });
}
test('when the time to arrange runs out your groups are sent once, by themselves', async t => {
  const { page, requests, rooms, errors } = await fixture(t, undefined, false, { ...showdown, deadline: Date.now() + 5000 });
  await until(() => requests.some(r => r.action === 'submit'));
  const room = [...rooms.values()][0]; room.showdown = { ...room.showdown, waiting: [] }; room.version++;
  const sent = requests.length; await page.waitForTimeout(2500);
  assert.ok(requests.length - sent <= 1); assert.deepEqual(errors, []);
});
test('Create table sends the number of players and the points value', async t => {
  const { page, requests, errors } = await fixture(t, { width: 390, height: 844 }, false, {}, { empty: true });
  await page.locator('[data-home-entry="create"]').first().click(); await page.locator('#new-table-seats').selectOption('4'); await page.locator('#new-table-value').selectOption('5');
  if (shots) await page.screenshot({ path: `${shots}/create.png` });
  await page.locator('#table-entry-submit').click(); await until(() => requests.some(r => r.create));
  const { create } = requests.find(r => r.create); assert.deepEqual([create.seats, create.value], ['4', '5']); assert.deepEqual(errors, []);
});
