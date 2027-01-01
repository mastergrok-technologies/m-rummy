import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { esc } from './helpers.mjs';
import { gameKey, gameKinds, games, rummy } from '../../public/ui/games/catalog.js';
import { dieFace, ludoBoard, ludoMotion, ludoPoint, ludoTokens } from '../../public/ui/games/ludo.js';
import { markedNumbers, prizeStates, spokenCall, ticketNumbers } from '../../public/ui/games/tambola.js';
import { gameHomeMarkup, gameGuideMarkup, gamePickerMarkup } from '../../public/ui/games/home.js';
import { gameRoomMarkup, gameStatus } from '../../public/ui/games/room.js';
import { homeMarkup, homeTablesMarkup } from '../../public/ui/home.js';
import { inviteWords, tableInviteMarkup } from '../../public/ui/friends.js';
import { leaveConsequence, pollDelay } from '../../public/board-state.js';

const state = extra => ({ kind: 'tictactoe', code: '12345', host: 'me', me: 'me', status: 'playing', round: 1, turn: 'me', min: 2, max: 2, messages: [], result: null,
  players: [{ id: 'me', name: 'Me', bot: false, total: 1 }, { id: 'you', name: '<b>You</b>', bot: false, total: 0 }], play: { cells: ['X', '', '', '', 'O', '', '', '', ''], marks: { me: 'X', you: 'O' }, last: 4 }, ...extra });
const room = extra => gameRoomMarkup(state(extra), '', { esc, seatAvatar: () => '', botLevel: 'medium', chatDraft: '<draft>' });

test('the website and the server list the same games', () => {
  const server = [...readFileSync(new URL('../../server/games.php', import.meta.url), 'utf8').match(/const GAMES = \[([\s\S]*?)\n\];/)[1].matchAll(/'(\w+)' => \['name' => '([^']+)'/g)].map(([, key, name]) => [key, name]);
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

const ludoState = extra => ({ ...state(), kind: 'ludo', max: 4, phase: 'roll', play: { colors: { me: 0, you: 2 }, tokens: { me: [-1, 5, 5, 56], you: [0, 52, -1, -1] }, dice: null, rolls: { you: 3 }, last: null, moves: [] }, ...extra });
const ludoRoom = extra => gameRoomMarkup(ludoState(extra), '', { esc, seatAvatar: () => '', botLevel: 'medium', chatDraft: '' });
test('the Ludo board has 52 shared squares, each a step from the last, and every colour walks home', () => {
  const squares = new Set();
  for (const color of [0, 1, 2, 3]) for (let place = 0; place < 56; place++) {
    const [x, y] = ludoPoint(color, 0, place); if (place <= 50) squares.add(`${x},${y}`);
    if (place) { const [a, b] = ludoPoint(color, 0, place - 1); assert.ok(Math.max(Math.abs(a - x), Math.abs(b - y)) === 1, `${color}:${place}`); }
  }
  assert.equal(squares.size, 52); assert.doesNotMatch(ludoBoard, /NaN|undefined|style=/);
  // The same square for both, as server/ludo.php counts: 13 apart.
  assert.deepEqual(ludoPoint(0, 0, 13), ludoPoint(1, 0, 0)); assert.deepEqual(ludoPoint(2, 0, 30), ludoPoint(0, 0, 4));
});
test('tokens that share a square stand side by side', () => {
  const tokens = ludoTokens(ludoState()), pair = tokens.filter(one => one.place === 5);
  assert.equal(tokens.length, 8); assert.ok(pair.every(one => one.crowded)); assert.notDeepEqual(pair[0].point, pair[1].point); assert.ok(!tokens.find(one => one.place === 52).crowded);
});
test('I can roll on my turn, then choose only among the tokens that can move', () => {
  assert.match(ludoRoom(), /ludo-die-ready" data-game-move='\{"roll":true\}'/); assert.match(ludoRoom({ turn: 'you' }), /data-game-move='\{"roll":true\}'[^>]* disabled/);
  const choose = ludoState({ phase: 'move' }); choose.play = { ...choose.play, dice: 6, moves: [0, 1] };
  const html = gameRoomMarkup(choose, '', { esc, seatAvatar: () => '', botLevel: 'medium', chatDraft: '' });
  assert.equal(html.match(/ludo-movable/g).length, 2); assert.match(html, /data-game-move='\{"token":0\}' aria-label="Move Red token 1, yours: in the yard"/); assert.match(html, /You rolled 6\. Choose a token/); assert.match(html, /"roll":true\}'[^>]* disabled/);
  assert.doesNotMatch(gameRoomMarkup({ ...choose, turn: 'you' }, '', { esc, seatAvatar: () => '', botLevel: 'medium', chatDraft: '' }), /ludo-movable/); assert.doesNotMatch(html, /<b>You| style=/);
});
test('the note says what just happened', () => {
  const note = last => { const one = ludoState(); one.players[1].name = 'Ann'; one.play.last = last; return games.ludo.note(one); };
  assert.equal(note({ id: 'you', dice: 4, what: 'none' }), 'Ann rolled 4: no move'); assert.equal(note({ id: 'you', dice: 2, what: 'hit', hit: ['me'] }), 'Ann rolled 2 and sent you back');
  assert.equal(note({ id: 'me', dice: 6, what: 'sixes' }), 'You rolled a third six and lost the turn'); assert.equal(note(null), ''); assert.equal(dieFace(0), ''); assert.equal(dieFace(6).match(/<circle/g).length, 6);
});
test('a token walks through every square, and one sent back goes straight to its yard, last', () => {
  const before = ludoState(), after = ludoState(); after.play = { ...after.play, tokens: { me: [-1, 9, 5, 56], you: [-1, 52, -1, -1] } };
  const moves = ludoMotion(before, after); assert.deepEqual(moves.map(one => [one.key, one.points.length, one.sentBack]), [['me:1', 5, false], ['you:0', 2, true]]); assert.deepEqual(ludoMotion(before, before), []); assert.deepEqual(ludoMotion({}, after), []);
});
test('Ludo offers one to three bots and has no draws', () => {
  const html = gameHomeMarkup('ludo', { games: {} }, 'medium', String, 3); assert.match(html, /data-bot-count="3" aria-pressed="true"/); assert.match(html, /Play against bots/); assert.doesNotMatch(html, /Drawn/); assert.doesNotMatch(gameHomeMarkup('tictactoe', {}, 'medium', String), /data-bot-count/);
  assert.match(gameStatus(ludoState({ status: 'finished', turn: null, result: { winner: 'me', reason: 'left' } })), /everyone else left/);
});

const ticket = [[1, 0, 20, 0, 40, 0, 60, 0, 80], [0, 11, 0, 31, 0, 51, 0, 71, 81], [2, 12, 0, 32, 0, 52, 61, 0, 0]], none = () => ({ marks: new Set(), auto: false, aloud: false });
const tambolaState = (play, extra) => ({ ...state(), kind: 'tambola', max: 10, turn: null, play: { ticket, called: [5, 20, 1], wins: {}, last: null, open: ['five', 'top', 'middle', 'bottom', 'house'], waiting: false, ...play }, ...extra });
const tambolaRoom = (play, local = none(), extra) => gameRoomMarkup(tambolaState(play, extra), '', { esc, seatAvatar: () => '', botLevel: 'medium', chatDraft: '', local });
test('a Tambola ticket shows its 15 numbers and only marks what was called', () => {
  const one = tambolaState(); assert.equal(ticketNumbers(one).length, 15); assert.deepEqual([...markedNumbers(one, { marks: new Set([20, 40]), auto: false })], [20]); assert.deepEqual([...markedNumbers(one, { marks: new Set(), auto: true })], [1, 20]);
  const html = tambolaRoom({}, { ...none(), marks: new Set([20]) }); assert.equal(html.match(/data-mark=/g).length, 15); assert.equal(html.match(/tambola-blank/g).length, 12); assert.match(html, /tambola-marked" data-mark="20" aria-pressed="true"/); assert.match(html, /data-mark="1" aria-pressed="false"/);
  // Nothing hints that 1 has been called too: noticing it is the game.
  assert.equal(html.match(/tambola-marked/g).length, 1); assert.match(tambolaRoom({}, { ...none(), auto: true }), /data-mark="1" aria-pressed="true" disabled/); assert.doesNotMatch(html, / style=/);
});
test('prizes can be claimed while open, shared on the same number, and name their winners', () => {
  const win = (ids, names) => ({ wins: { top: { at: 3, ids, names } } });
  assert.match(tambolaRoom(), /data-game-move='\{"claim":"house"\}'>/); assert.equal(tambolaRoom({ waiting: true }).match(/"claim":"\w+"\}' disabled/g).length, 5);
  assert.match(tambolaRoom(win(['you'], ['<i>Ann'])), /Share with &lt;i>Ann/); assert.match(tambolaRoom({ ...win(['you'], ['Ann']), open: ['five'] }), /tambola-taken" data-game-move='\{"claim":"top"\}' disabled/);
  assert.deepEqual(prizeStates(tambolaState({ ...win(['me', 'you'], ['Me', 'Ann']), open: [] }))[1].names, ['You', 'Ann']); assert.match(tambolaRoom(win(['me'], ['Me'])), /aria-label="1 prize this game"/);
});
test('the caller, the result and the wrong claim are put in words', () => {
  const over = (result, me = 'me') => gameStatus(tambolaState({}, { status: 'finished', me, result }));
  assert.equal(gameStatus(tambolaState()), 'Number 1'); assert.equal(gameStatus(tambolaState({ called: [] })), 'Get ready…'); assert.equal(over({ winner: 'me', winners: ['me'], names: ['Me'], reason: 'house' }), 'Full House! You win'); assert.match(over({ winner: 'me', winners: ['me', 'you'], names: ['Me', 'Ann'], reason: 'house' }), /share/);
  assert.equal(over({ winner: 'me', winners: ['me'], names: ['Me'], reason: 'house' }, 'you'), 'Full House for Me'); assert.equal(over({ winner: null, reason: 'unclaimed' }), 'Nobody claimed Full House'); assert.match(over({ winner: 'me', reason: 'left' }), /everyone else left/);
  assert.equal(games.tambola.note(tambolaState({ last: { what: 'wrong', id: 'you', name: 'Ann', prize: 'house' } })), 'Ann claimed Full House too early'); assert.equal(spokenCall(7), 'Single number 7'); assert.equal(spokenCall(45), '45');
});
test('a big table shows one open seat, and a game without turns is polled at the calm pace', () => {
  assert.equal(tambolaRoom({}, none(), { status: 'lobby', play: null }).match(/game-seat-open/g).length, 1); assert.equal(pollDelay(tambolaState()), 1200); assert.equal(pollDelay(state({ turn: 'you' })), 500);
});
