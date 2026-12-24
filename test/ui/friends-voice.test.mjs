import { test } from 'node:test';
import assert from 'node:assert/strict';
import { until, voiceTable } from './helpers.mjs';

test('at a friends table everyone joins the voice call by themselves, muted, with only a Mute button', async t => {
  const table = await voiceTable(t, { extra: { seats: 2 }, viewport: { width: 844, height: 390 } });
  const a = await table.seat('alice'), b = await table.seat('bob');
  await until(() => table.requests.filter(r => r.op === 'mute' && r.muted).length === 2);
  assert.deepEqual(table.requests.filter(r => r.op === 'join').map(r => r.from).sort(), ['alice', 'bob']);
  await a.page.waitForFunction(() => window.__voicePeers?.().bob === 'connected', null, { timeout: 20000 });
  assert.equal(await a.page.locator('[data-voice="leave"], [data-voice="join"]').count(), 0);
  if (process.env.UI_SHOTS) await a.page.screenshot({ path: `${process.env.UI_SHOTS}/autovoice.png` });
  await a.page.locator('[data-voice="mute"]').click();
  await b.page.locator('[data-player-seat="alice"][data-voice="in"], [data-player-seat="alice"][data-voice="talking"]').waitFor();
  assert.equal(table.requests.filter(r => r.op === 'join').length, 2);
});
test('other tables never open the microphone by themselves', async t => {
  const table = await voiceTable(t), a = await table.seat('alice');
  await a.page.locator('[data-voice="join"]').waitFor(); await a.page.waitForTimeout(1500);
  assert.equal(table.requests.filter(r => r.action === 'voice').length, 0);
});
test('the Mute button stays between rounds', async t => {
  const scores = ['alice', 'bob'].map((id, i) => ({ id, name: id, penalty: i * 20, total: i * 20, dropped: false, hand: [] }));
  const table = await voiceTable(t, { status: 'finished', extra: { seats: 2, result: { winner: 'alice', winnerName: 'Alice', reason: 'last-player', groups: [], scores } } }), a = await table.seat('alice');
  await until(() => table.requests.some(r => r.op === 'mute')); await a.page.getByRole('button', { name: 'Unmute' }).click();
  await until(() => table.requests.some(r => r.op === 'mute' && !r.muted));
  if (process.env.UI_SHOTS) await a.page.screenshot({ path: `${process.env.UI_SHOTS}/voiceresults.png` });
  assert.deepEqual(a.errors ?? [], []);
});
