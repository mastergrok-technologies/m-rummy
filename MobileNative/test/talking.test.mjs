import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeter, speaking } from '../../public/voice/support.js';
import { LevelMeter, measured, readLevels } from '../src/talking.js';

const stream = id => ({ getAudioTracks: () => [{ id }] });
test('the call’s own sound levels tell the website’s voice code who is talking', async () => {
  let priya = 0.2;
  const Line = measured(class { close() {} async getStats() { return new Map([['a', { type: 'inbound-rtp', trackIdentifier: 'priya', audioLevel: priya }], ['b', { type: 'media-source', trackIdentifier: 'me', audioLevel: 0.004 }], ['c', { type: 'candidate-pair' }]]); } });
  const line = new Line(), context = new LevelMeter(), hers = createMeter(context, stream('priya')), mine = createMeter(context, stream('me'));
  assert.equal(speaking(hers, 1000), false);
  await readLevels(); assert.equal(speaking(hers, 1000), true); assert.equal(speaking(mine, 1000), false);
  priya = 0; await readLevels(); assert.equal(speaking(hers, 1300), true, 'held between words'); assert.equal(speaking(hers, 1700), false);
  priya = 0.2; line.close(); await readLevels(); assert.equal(speaking(hers, 3000), false, 'a closed line is silent');
  context.close();
});
test('a line that cannot be measured leaves the others alone', async () => {
  const Broken = measured(class { close() {} async getStats() { throw new Error('closed'); } }), Fine = measured(class { close() {} async getStats() { return new Map([['a', { trackIdentifier: 'ravi', audioLevel: 0.3 }]]); } });
  const lines = [new Broken(), new Fine()], context = new LevelMeter(), meter = createMeter(context, stream('ravi'));
  await readLevels(); assert.equal(speaking(meter, 1000), true); lines.forEach(line => line.close()); context.close();
});
