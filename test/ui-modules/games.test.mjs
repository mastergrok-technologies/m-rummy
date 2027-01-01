import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { esc } from './helpers.mjs';
import { gameKey, gameKinds, games, rummy } from '../../public/ui/games/catalog.js';
import { dieFace, ludoBoard, ludoMotion, ludoPoint, ludoTokens } from '../../public/ui/games/ludo.js';
import { markedNumbers, prizeStates, spokenCall, ticketNumbers } from '../../public/ui/games/tambola.js';
import { pattiActions, pattiChange, pattiHands } from '../../public/ui/games/teenpatti.js';
import { songLetters, songNews, songPart, songPrompt } from '../../public/ui/games/antakshari.js';
import { mafiaActions, mafiaNews, mafiaPrompt, mafiaTown } from '../../public/ui/games/mafia.js';
import { passbookMarkup } from '../../public/ui/profile.js';
import { gameHomeMarkup, gameGuideMarkup, gamePickerMarkup } from '../../public/ui/games/home.js';
import { gameRoomMarkup, gameStatus } from '../../public/ui/games/room.js';
import { homeMarkup, homeTablesMarkup } from '../../public/ui/home.js';
import { inviteWords, tableInviteMarkup } from '../../public/ui/friends.js';
import { feedbackCues, leaveConsequence, pollDelay } from '../../public/board-state.js';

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

const hand = spec => spec.split(' ').map(c => ({ suit: c[0], rank: Number(c.slice(1)) }));
const pattiPlay = play => ({ pot: 60, limit: 1000, stake: 20, real: true, put: { me: 10, you: 50 }, seen: {}, packed: {}, dealt: true, hand: null, handName: null, left: 990, compared: {}, side: null, last: null, options: { pack: true, bet: 20, raise: 40 }, ...play });
const pattiState = (play, extra) => ({ ...state(), kind: 'teenpatti', min: 3, max: 6, play: pattiPlay(play), ...extra });
const pattiRoom = (play, extra) => gameRoomMarkup(pattiState(play, extra), '', { esc, seatAvatar: () => '', botLevel: 'medium', chatDraft: '' });
test('Teen Patti offers what the server allows, with the price, and shows backs until you look', () => {
  assert.deepEqual(pattiActions(pattiState()).map(one => one.label), ['Pack', 'Raise · 40', 'Blind · 20']);
  const blind = pattiRoom(); assert.equal(blind.match(/patti-back"/g).length, 3); assert.match(blind, /\{"move":"see"\}/); assert.match(blind, /You have 990 play points left/); assert.doesNotMatch(blind, / style=/);
  const seen = { seen: { me: true }, hand: hand('S1 H12 D5'), handName: 'High card', options: { pack: true, bet: 40, show: 40 } }, html = pattiRoom(seen);
  assert.match(html, /aria-label="ace of spades"/); assert.match(html, /patti-red" role="img" aria-label="queen of hearts"/); assert.doesNotMatch(html, /"move":"see"|patti-back"/); assert.match(html, /Chaal · 40/); assert.match(html, /Show · 40/);
  assert.deepEqual(pattiActions(pattiState({ options: { pack: true, bet: 0, all: true } })).map(one => one.label), ['Pack', 'Everyone shows · 0']); assert.deepEqual(pattiActions(pattiState({ options: {} })), []);
});
test('a side show is asked, answered, and its cards named', () => {
  const asked = { side: { from: 'you', to: 'me' }, options: { answer: true } }; assert.deepEqual(pattiActions(pattiState(asked)).map(one => one.move), ['decline', 'accept']); assert.equal(gameStatus(pattiState(asked)), '<b>You</b> asks you for a side show'); assert.doesNotMatch(pattiRoom(asked), /<b>You<\/b>/);
  const after = { packed: { you: true }, compared: { you: hand('S2 H2 D3') }, options: {} }; assert.deepEqual(pattiHands(pattiState(after)).map(one => [one.id, one.rank]), [['you', 'Side show']]); assert.match(pattiRoom(after), /<b>Packed<\/b> 50/);
});
test('the end names the winner, shows the hands, and says what it did to my points', () => {
  const result = { winner: 'you', winners: ['you'], names: ['Ann'], winnerName: 'Ann', reason: 'show', pot: 1100, real: true, hands: { you: { cards: hand('S7 H7 D7'), name: 'Trail' }, me: { cards: hand('S2 H2 D3'), name: 'Pair' } }, deltas: { me: -60, you: 60 } };
  const over = more => pattiState({ options: {} }, { status: 'finished', turn: null, result: { ...result, ...more } });
  assert.equal(gameStatus(over()), 'Ann wins the pot of 1,100'); assert.equal(pattiChange(over()), '−60 play points'); assert.equal(pattiChange(over({ real: false })), 'Pretend chips: no play points moved.'); assert.equal(pattiHands(over()).length, 2);
  assert.equal(gameStatus(over({ winners: ['me', 'you'], names: ['Me', 'Ann'] })), 'You share the pot'); assert.match(pattiRoom({ options: {} }, { status: 'finished', turn: null, result }), /Trail · wins/);
});
test('the home page says what Teen Patti is played for and offers enough bots', () => {
  const html = gameHomeMarkup('teenpatti', { games: {} }, 'medium', String, 1); assert.match(html, /data-bot-count="2" aria-pressed="true"/); assert.match(html, /With friends the pot is play points/); assert.doesNotMatch(html, /Just for fun/); assert.match(gameHomeMarkup('tambola', { games: {} }, 'medium', String, 5), /data-bot-count="1" aria-pressed="true"/);
});
test('points history names the game and the pot', () => {
  const html = passbookMarkup({ history: [{ id: 'teenpatti:1:me', kind: 'teenpatti', type: 'loss', amount: -60, balance: 40, round: 2, room: '12345', time: 1, match: { winner: '<i>Ann', pot: 110, penalty: null } }], historyTotal: 1 }, 0, esc, String);
  assert.match(html, /Teen Patti played/); assert.match(html, /Paid into the pot/); assert.match(html, /<dd>110<\/dd>/); assert.match(html, /&lt;i>Ann/); assert.doesNotMatch(html, /round penalty<|NaN|undefined/);
});

const person = (id, name, role = null, out = null) => ({ id, name, role, out });
const mafiaState = (play, extra) => ({ ...state(), kind: 'mafia', min: 5, max: 12, turn: null, phase: 'night', play: { day: 1, role: 'mafia', mafia: 2, town: [person('me', 'Me', 'mafia'), person('you', '<b>Ann</b>'), person('bob', 'Bob', 'mafia'), person('cat', 'Cat'), person('dan', 'Dan', 'villager', 'killed')], targets: ['you', 'cat'], picks: {}, checks: {}, ready: [], need: 3, votes: {}, news: [], ...play }, ...extra });
const mafiaRoom = (play, extra) => gameRoomMarkup(mafiaState(play, extra), '', { esc, seatAvatar: () => '', botLevel: 'medium', chatDraft: '' });
test('at night a role sees its own choice and only what it may know', () => {
  const html = mafiaRoom({ picks: { me: 'you', bob: 'cat' } }); assert.equal(html.match(/&quot;pick&quot;/g).length, 2); assert.match(html, /mafia-night/); assert.match(html, /Bob chose/); assert.match(html, /must agree/); assert.match(html, /&lt;b>Ann/); assert.doesNotMatch(html, / style=|<b>Ann/);
  assert.equal(mafiaPrompt(mafiaState()), 'Choose someone to kill'); assert.match(mafiaPrompt(mafiaState({ role: 'villager', targets: [] })), /asleep/);
  const detective = mafiaState({ role: 'detective', targets: [], picks: { me: 'cat' }, checks: { cat: true, bob: false }, town: [person('me', 'Me', 'detective'), person('bob', 'Bob'), person('cat', 'Cat')] });
  assert.equal(mafiaPrompt(detective), 'Cat is Mafia!'); assert.deepEqual(mafiaTown(detective).map(one => one.tag), ['Detective', 'Not Mafia', 'Mafia, you found out']);
});
test('the talk and the vote count people, and the dead only watch', () => {
  assert.equal(mafiaActions(mafiaState({ ready: ['you'], targets: [] }, { phase: 'day' }))[0].label, 'Ready to vote · 1 of 3'); assert.equal(mafiaActions(mafiaState({ ready: ['me'] }, { phase: 'day' }))[0].on, true);
  const voting = { votes: { me: 'cat', you: 'cat', bob: 'none' } }, vote = mafiaState(voting, { phase: 'vote' }); assert.deepEqual(mafiaTown(vote)[3].votes, ['You', '<b>Ann</b>']); assert.equal(mafiaTown(vote)[3].chosen, true); assert.equal(mafiaActions(vote)[0].label, 'Nobody · 1 vote'); assert.match(mafiaRoom(voting, { phase: 'vote' }), /2 votes: You, &lt;b>Ann/);
  const dead = mafiaState({ town: [person('me', 'Me', 'doctor', 'killed')], targets: [] }, { phase: 'vote' }); assert.match(mafiaPrompt(dead), /You are out/); assert.deepEqual(mafiaActions(dead), []);
});
test('the news and the end of Mafia are put in words, and the whole side hears the win', () => {
  assert.equal(mafiaNews(mafiaState(), { what: 'killed', id: 'me', name: 'Me', role: 'doctor' }), 'You (Doctor) were killed in the night.'); assert.equal(mafiaNews(mafiaState(), { what: 'voted', id: 'bob', name: 'Bob', role: 'mafia' }), 'Bob (Mafia) was voted out.');
  const over = mafiaState({ targets: [] }, { status: 'finished', version: 2, result: { winner: null, winners: ['me', 'bob'], names: ['Me', 'Bob'], reason: 'mafia' } });
  assert.equal(gameStatus(over), 'The Mafia win. So do you!'); assert.equal(gameStatus({ ...over, me: 'you' }), 'The Mafia win'); assert.deepEqual(feedbackCues({ ...mafiaState(), version: 1 }, over), ['win']); assert.deepEqual(feedbackCues({ ...mafiaState(), version: 1, me: 'you' }, { ...over, me: 'you' }), []);
  assert.equal(mafiaState() && gameStatus(mafiaState()), 'Night 1'); assert.equal(mafiaRoom({ targets: [] }, { status: 'finished', turn: null, result: over.result }).match(/game-seat-won/g).length, 1);
});

const songState = (play, extra) => ({ ...state(), kind: 'antakshari', min: 3, max: 10, phase: 'sing', play: { letter: 'M', next: null, singer: 'me', turns: { me: 1, you: 0 }, songs: { me: 1, you: 0 }, of: 3, votes: {}, news: [], ...play }, ...extra });
const songRoom = (play, extra) => gameRoomMarkup(songState(play, extra), '', { esc, seatAvatar: () => '', botLevel: 'medium', chatDraft: '' });
test('the page and the server take the same letters', () => {
  assert.equal(readFileSync(new URL('../../server/antakshari.php', import.meta.url), 'utf8').match(/ANTAKSHARI_LETTERS = '(\w+)'/)[1], songLetters.join(''));
});
test('the singer picks the last letter, and only the others vote', () => {
  const html = songRoom(); assert.equal(html.match(/"letter":/g).length, 24); assert.match(html, /Turn 2 of 3/); assert.match(html, /1 song</); assert.match(html, /Your turn to sing/); assert.doesNotMatch(html, / style=|"vote":/);
  const voting = { singer: 'you', next: 'K', votes: {} }, vote = songState(voting, { phase: 'vote', turn: null }); assert.equal(songPart(vote), 'vote'); assert.equal(songPrompt(vote), 'Did <b>You</b> sing a song from M, ending on K?'); assert.match(songRoom(voting, { phase: 'vote' }), /Did &lt;b>You/);
  assert.match(songPrompt(songState({ ...voting, votes: { me: false } }, { phase: 'vote' })), /You voted no/); assert.equal(songPart(songState({ next: 'K' }, { phase: 'vote' })), ''); assert.equal(songPart(songState({ singer: 'you' })), '');
});
test('results and the end of Antakshari are put in words', () => {
  const item = { what: 'song', id: 'you', name: 'Ann', from: 'M', to: 'K', yes: 2, no: 1 }; assert.equal(songNews(songState(), item), 'Ann sang from M. It counts (2 yes, 1 no), next letter K.'); assert.equal(songNews(songState(), { ...item, id: 'me', what: 'late', yes: 0, no: 0 }), 'You ran out of time on M.');
  const over = result => gameStatus(songState({ singer: null }, { status: 'finished', result })); assert.equal(over({ winners: ['me'], names: ['Me'], reason: 'songs' }), 'You win with 1 song!'); assert.equal(over({ winners: ['you'], names: ['Ann'], reason: 'songs' }), 'Ann wins with 0 songs'); assert.equal(over({ winners: [], reason: 'nobody' }), 'No song counted, so nobody wins');
});
test('a game for people only offers no bots', () => {
  assert.match(songRoom({}, { status: 'lobby', round: 0 }), /Voice is not switched on here/); assert.match(songRoom({}, { status: 'lobby', round: 0, voiceEnabled: true }), /Join voice before you start, or/); assert.doesNotMatch(songRoom(), /one room\.<\/p>/);
  const html = gameHomeMarkup('antakshari', { games: {} }, 'medium', String, 1); assert.doesNotMatch(html, /data-play-bot|data-bot/); assert.match(html, /data-home-entry="create"/); assert.doesNotMatch(songRoom({}, { status: 'lobby', round: 0 }), /addBot/); assert.match(gameHomeMarkup('ludo', { games: {} }, 'medium', String, 1), /data-play-bot/);
});
