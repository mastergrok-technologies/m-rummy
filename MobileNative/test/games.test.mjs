import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameKinds } from '../../public/ui/games/catalog.js';

test('this app has a board for every game it tells the server it can show', () => {
  const source = readFileSync(new URL('../src/games/boards.js', import.meta.url), 'utf8');
  assert.deepEqual(source.match(/boards = \{ ([^}]*) \}/)[1].split(',').map(name => name.trim()), gameKinds);
});
