import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { esc } from './helpers.mjs';
import { gameKey, gameKinds, games, rummy } from '../../public/ui/games/catalog.js';
import { gameHomeMarkup, gameGuideMarkup, gamePickerMarkup } from '../../public/ui/games/home.js';
import { gameRoomMarkup, gameStatus } from '../../public/ui/games/room.js';
import { homeMarkup, homeTablesMarkup } from '../../public/ui/home.js';
import { inviteWords, tableInviteMarkup } from '../../public/ui/friends.js';
import { leaveConsequence } from '../../public/board-state.js';

const state = extra => ({ kind: 'tictactoe', code: '12345', host: 'me', me: 'me', status: 'playing', round: 1, turn: 'me', min: 2, max: 2, messages: [], result: null,
  players: [{ id: 'me', name: 'Me', bot: false, total: 1 }, { id: 'you', name: '<b>You</b>', bot: false, total: 0 }], play: { cells: ['X', '', '', '', 'O', '', '', '', ''], marks: { me: 'X', you: 'O' }, last: 4 }, ...extra });
const room = extra => gameRoomMarkup(state(extra), '', { esc, seatAvatar: () => '', botLevel: 'medium', chatDraft: '<draft>' });

test('the website and the server list the same games', () => {
  const server = [...readFileSync(new URL('../../server/games.php', import.meta.url), 'utf8').match(/const GAMES = \[(.*)\];/)[1].matchAll(/'(\w+)' => \['name' => '([^']+)'/g)].map(([, key, name]) => [key, name]);
  assert.deepEqual(gameKinds.map(key => [key, games[key].name]), server);
  for (const value of ['constructor', '', null, 'chess']) assert.equal(gameKey(value), 'rummy');
});
test('rummy comes first in the picker and the chosen game is marked', () => {
  const html = gamePickerMarkup('tictactoe'); assert.ok(html.indexOf(`data-pick-game="${rummy.key}"`) < html.indexOf('data-pick-game="tictactoe"'));
  assert.match(html, /data-pick-game="tictactoe" aria-pressed="true"/); assert.equal(html.match(/aria-pressed="true"/g).length, 1);
});
test('the home page follows the chosen game', () => {
  const account = { name: 'Me', points: 10, wins: 0, roundsPlayed: 0, games: { tictactoe: { played: 7, won: 4, drawn: 1 } } };
  const home = game => homeMarkup(account, [], 1, 'points', esc, String, 'all', undefined, game);
  assert.match(home('rummy'), /data-quick-play/); assert.doesNotMatch(home('rummy'), /data-play-bot/);
  assert.match(home('tictactoe'), /data-play-bot/); assert.doesNotMatch(home('tictactoe'), /data-quick-play|pure/); assert.match(home('tictactoe'), /<dt>Won<\/dt><dd>4<\/dd>/);
  assert.match(gameHomeMarkup('tictactoe', { games: [] }, 'hard', String), /<dd>0<\/dd>/); assert.match(gameGuideMarkup('tictactoe'), /Three in a row/);
});
test('only empty squares can be played, and only on my turn', () => {
  assert.equal(room().match(/class="ttt-cell[^>]*(?<!disabled)>/g).length, 7); assert.equal(room({ turn: 'you' }).match(/ttt-cell[^>]* disabled>/g).length, 9);
  assert.match(room(), /aria-label="Row 2, column 2: O"/); assert.match(room(), /data-game-move='\{"cell":1\}'/); assert.doesNotMatch(room(), /<b>You|value="<draft>/);
  assert.doesNotMatch(room({ play: { cells: ['<i>', '', '', '', '', '', '', '', ''], marks: {} } }), /<i>/);
});
test('the line above the board says whose turn it is and who won', () => {
  assert.equal(gameStatus(state()), 'Your turn'); assert.equal(gameStatus(state({ turn: 'you' })), '<b>You</b> is thinking…'); assert.match(room({ turn: 'you' }), /&lt;b>You&lt;\/b> is thinking/);
  const over = result => state({ status: 'finished', turn: null, result });
  assert.equal(gameStatus(over({ winner: 'me', winnerName: 'Me', reason: 'line' })), 'You win!'); assert.equal(gameStatus(over({ winner: null, reason: 'draw' })), 'It’s a draw!'); assert.match(gameStatus(over({ winner: 'me', winnerName: 'Me', reason: 'left' })), /left/);
  assert.equal(gameStatus(state({ status: 'lobby', players: [state().players[0]] })), 'Waiting for 1 more player');
});
test('anyone can ask for another game, only the host opens the first and adds bots', () => {
  const guest = { host: 'you' }, over = { status: 'finished', turn: null, result: { winner: 'you', winnerName: 'You', reason: 'line', line: [0, 1, 2] } };
  assert.match(room({ ...guest, ...over }), /data-action="start" >Play again/); assert.equal(room(over).match(/ttt-win/g).length, 3);
  assert.doesNotMatch(room({ ...guest, status: 'lobby', round: 0, play: null }), /data-action="start"/);
  const alone = { status: 'lobby', round: 0, play: null, turn: null, players: [state().players[0]] };
  assert.match(room(alone), /data-action="addBot"/); assert.match(room(alone), /data-action="start" disabled/); assert.match(room(alone), /data-invite-friends="table"/);
});
test('lists and invites name the game', () => {
  const html = homeTablesMarkup([{ code: '12345', kind: 'tictactoe', max: 2, playerCount: 1, status: 'lobby', mode: 'points' }], esc);
  assert.match(html, /Tic Tac Toe/); assert.match(html, />1\/2</); assert.match(homeTablesMarkup([{ code: '12345', playerCount: 1, status: 'lobby', mode: 'points' }], esc), />1\/6</);
  const invite = { id: 'a', fromName: 'Ann', code: '12345', mode: 'points', target: 0, kind: 'tictactoe', expiresAt: 60000 };
  assert.match(tableInviteMarkup(invite, esc, 0), /invited you to play Tic Tac Toe/); assert.match(inviteWords(invite, 0).text, /^Tic Tac Toe table/); assert.match(leaveConsequence(state()), /give up this game/);
});
