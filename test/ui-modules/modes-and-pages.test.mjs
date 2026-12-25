import { informationPanelMarkup } from '../../public/ui/panels/information.js';
import { settingsPanelMarkup } from '../../public/ui/panels/settings.js';
import { gameplayMarkup } from '../../public/ui/gameplay.js';
import { waitingRoomMarkup } from '../../public/ui/waiting-room.js';
import { profileMarkup } from '../../public/ui/profile.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
// Game modes, arrange and leaderboard (docs/GAME_MODES.md).
import { modePickerMarkup, modeFromKey, normalizeMode, modeLabel, modeBadgeMarkup, gameSummaryMarkup } from '../../public/ui/game-modes.js';
import { leaderboardMarkup } from '../../public/ui/leaderboard.js';
import { arrangedGroups, dropCost } from '../../public/board-state.js';
// ---------- My rounds (round history) ----------
import { roundHistoryMarkup, roundDetailMarkup, roundTitle, roundOutcomeText } from '../../public/ui/round-history.js';
import { eventRoundId } from '../../public/ui/profile.js';
import { esc, gameplayHelpers, gameplayState, numberIN, roundNumber, savedRound } from './helpers.mjs';

test('Learn Rummy offers three tutorial cards and the rules, with no video or money', async () => {
  const { learnMarkup, learnSteps } = await import('../../public/ui/learn.js');
  const { tutorialSteps } = await import('../../public/tutorial.js');
  const html = learnMarkup();
  assert.deepEqual([...html.matchAll(/data-learn-step="(\d+)"/g)].map(m => Number(m[1])), [learnSteps.scoring, learnSteps.tutorial, learnSteps.sequences]);
  assert.match(tutorialSteps[learnSteps.scoring].title, /penalty/i); assert.match(tutorialSteps[learnSteps.sequences].title, /sequence/i);
  assert.match(html, /data-learn-rules/); assert.doesNotMatch(html, /video|₹|watch/i);
});

test('mode picker: four Figma pills, deals sub-choice and safe normalisation', () => {
  const points = modePickerMarkup({ mode: 'points', target: 0 });
  assert.deepEqual([...points.matchAll(/data-game-mode="([a-z0-9-]+)" aria-pressed="(true|false)"/g)].map(m => `${m[1]}:${m[2]}`), ['points:true', 'pool-101:false', 'pool-201:false', 'deals:false']);
  assert.match(points, /class="fg-segment game-mode-pills" role="group" aria-labelledby="game-mode-label"/);
  assert.doesNotMatch(points, /data-game-deals/);
  const deals = modePickerMarkup({ mode: 'deals', target: 6 });
  assert.deepEqual([...deals.matchAll(/data-game-deals="(\d)" aria-pressed="(true|false)"/g)].map(m => `${m[1]}:${m[2]}`), ['2:false', '3:false', '6:true']);
  assert.match(deals, /Play 6 deals/);
  const room = modePickerMarkup({ mode: 'pool', target: 201 }, 'room');
  assert.match(room, /data-room-mode="pool-201" aria-pressed="true"/); assert.doesNotMatch(room, /data-game-mode/);
  assert.match(room, /Drops cost 20 or 40/);
  assert.deepEqual(modeFromKey('pool-201'), { mode: 'pool', target: 201 });
  assert.deepEqual(modeFromKey('deals', { mode: 'deals', target: 6 }), { mode: 'deals', target: 6 });
  assert.deepEqual(modeFromKey('deals', { mode: 'points', target: 0 }), { mode: 'deals', target: 3 });
  assert.deepEqual(normalizeMode('pool', '150'), { mode: 'points', target: 0 });
  assert.deepEqual(normalizeMode('deals', '2'), { mode: 'deals', target: 2 });
  assert.deepEqual(['points', 'pool', 'pool', 'deals', 'x'].map((m, i) => modeLabel(m, [0, 101, 201, 3, 5][i])), ['Points', 'Pool 101', 'Pool 201', 'Deals · 3', 'Points']);
});

test('table banner, home cards, waiting room and table info show the mode', async () => {
  const pool = { ...gameplayState(), mode: 'pool', target: 101, game: { deal: 2, over: false, eliminations: [] }, players: [{ id: 'me', name: 'Me', total: 101, eliminated: 1, spectator: true, dropped: true }, { id: 'f', name: 'F', total: 20, eliminated: 0 }, { id: 'g', name: 'G', total: 40, eliminated: 0 }] };
  const badge = modeBadgeMarkup(pool, esc);
  assert.match(badge, /data-mode="pool"><strong>Pool 101<\/strong><span>Deal 2 · 2 still in<\/span>/);
  assert.match(badge, /You’re out · watching/);
  assert.match(modeBadgeMarkup({ ...gameplayState(), mode: 'deals', target: 3, game: { deal: 3, tiebreak: true } }, esc), /Deals · 3<\/strong><span>Tie-break deal/);
  assert.match(modeBadgeMarkup(gameplayState(), esc), /data-mode="points"><strong>Points<\/strong><span>Round 1/);
  const { homeTablesMarkup } = await import('../../public/ui/home.js');
  const home = homeTablesMarkup([{ code: 'A', status: 'finished', mode: 'pool', target: 201, gameOver: true, playerCount: 2 }, { code: 'B', status: 'lobby', playerCount: 2 }], esc);
  assert.match(home, /home-table-mode" data-table-mode-label>Pool 201</); assert.match(home, /Game over/);
  assert.match(home, /data-table-mode-label>Points</);
  const lobby = { ...gameplayState(), status: 'lobby', mode: 'deals', target: 2, players: [{ id: 'me', name: 'Me' }, { id: 'f', name: 'F' }] };
  assert.match(waitingRoomMarkup(lobby, '', '', esc, () => 'A'), /data-room-mode="deals" aria-pressed="true"[^]*data-room-deals="2" aria-pressed="true"/);
  const guest = waitingRoomMarkup({ ...lobby, host: 'f' }, '', '', esc, () => 'A');
  assert.doesNotMatch(guest, /data-room-mode/); assert.match(guest, /waiting-mode-label"><strong>Deals · 2</);
  const info = informationPanelMarkup({ ...pool, dropPenalties: [25, 50], target: 201 }, { esc, number: String });
  assert.match(info, /Game mode<\/dt><dd>Pool 201/); assert.match(info, /First drop<\/dt><dd>25 penalty points/); assert.match(info, /Middle drop<\/dt><dd>50 penalty points/);
  assert.match(info, /Paid to the game winner when the game ends/);
  assert.equal(dropCost({ dropPenalties: [25, 50] }, 0), 25); assert.equal(dropCost({ dropPenalties: [25, 50] }, 2), 50); assert.equal(dropCost({}, 1), 40);
  assert.match(gameplayMarkup({ ...gameplayState(), dropPenalties: [25, 50] }, [], new Set(), '', '', gameplayHelpers), /Drop · 25/);
});

test('pool round results defer points; game over shows winner, standings and eliminations', async () => {
  const { roundResultsMarkup } = await import('../../public/ui/round-results.js');
  const players = [{ id: 'me', name: 'Me', total: 30, eliminated: 0 }, { id: 'f', name: '<F>', total: 104, eliminated: 2 }, { id: 'g', name: 'G', total: 60, eliminated: 0 }];
  const scores = [{ id: 'me', name: 'Me', penalty: 0, total: 30, hand: [] }, { id: 'f', name: '<F>', penalty: 44, total: 104, hand: [] }, { id: 'g', name: 'G', penalty: 20, total: 60, dropped: true, hand: [] }];
  const running = { ...gameplayState(), status: 'finished', mode: 'pool', target: 101, players, round: 5,
    game: { deal: 2, over: false, eliminations: [{ id: 'f', name: '<F>', deal: 2, total: 104 }] },
    result: { winner: 'me', winnerName: 'Me', reason: 'declaration', groups: [], scores, pointsAward: { winner: 'me', amount: 0, eligible: true, deferred: true } } };
  const mid = roundResultsMarkup(running, gameplayHelpers);
  assert.match(mid, /data-points-award="deferred">Play points move when the game ends: every player pays their final total to the winner\./);
  assert.match(mid, /data-points-deferred><span>Your play points<\/span><strong>Paid at game end/);
  assert.match(mid, /Pool 101 · Deal 2 · Valid declaration/);
  assert.match(mid, /&lt;F> reached 101 and is out of the game\./); assert.doesNotMatch(mid, /<F>/);
  assert.match(mid, /game-player-out">Out of the game at 104/);
  assert.match(mid, /data-action="start"[^>]*>Deal next round →/); assert.doesNotMatch(mid, /data-action="newGame"|data-action="addBot"/);
  const over = { ...running, game: { deal: 3, over: true, winner: 'me', winnerName: 'Me', reason: 'last-standing',
    standings: [{ id: 'me', name: 'Me', total: 30, eliminated: 0 }, { id: 'g', name: 'G', total: 110, eliminated: 3 }, { id: 'f', name: '<F>', total: 104, eliminated: 2 }],
    eliminations: [{ id: 'f', name: '<F>', deal: 2, total: 104 }, { id: 'g', name: 'G', deal: 3, total: 110 }], award: { winner: 'me', amount: 100, eligible: true, game: true } },
    result: { ...running.result, pointsAward: { winner: 'me', amount: 100, eligible: true, perOpponent: 100, game: true } } };
  const end = roundResultsMarkup(over, gameplayHelpers);
  assert.match(end, /data-game-over>[^]*Game over after 3 deals[^]*Me wins the game[^]*as the last player standing/);
  assert.deepEqual([...end.matchAll(/data-game-standing="([a-z]+)"/g)].map(m => m[1]), ['me', 'g', 'f']);
  assert.match(end, /Out in deal 3[^]*Out in deal 2/);
  assert.match(end, /&lt;F>: out in deal 2 at 104 · G: out in deal 3 at 110/);
  assert.match(end, /Me collects \+100 play points: each player pays their final total\./);
  assert.match(end, /data-action="newGame">Start a new game →/); assert.doesNotMatch(end, /data-action="start"/);
  assert.match(roundResultsMarkup({ ...over, host: 'g' }, gameplayHelpers), /Waiting for G to start a new game/);
  const practice = roundResultsMarkup({ ...running, result: { ...running.result, pointsAward: { winner: 'me', amount: 0, eligible: false, deferred: true } } }, gameplayHelpers);
  assert.match(practice, /data-points-award="practice">Practice game/);
  // Points mode keeps its round wording.
  const points = roundResultsMarkup({ ...gameplayState(), status: 'finished', result: { ...running.result, pointsAward: { winner: 'me', amount: 100, eligible: true } } }, gameplayHelpers);
  assert.match(points, /Round 1 · Valid declaration/); assert.match(points, /Deal another round →/); assert.doesNotMatch(points, /data-game-over|data-game-progress/);
});

test('deals tie results name the tied players and the extra deal', () => {
  const state = { ...gameplayState(), status: 'finished', mode: 'deals', target: 3,
    players: [{ id: 'me', name: 'Me', total: 40 }, { id: 'f', name: 'F', total: 40 }, { id: 'g', name: 'G', total: 70, sitOut: true }],
    game: { deal: 3, over: false, tiebreak: true, tied: ['me', 'f'], eliminations: [] } };
  const html = gameSummaryMarkup(state, gameplayHelpers);
  assert.match(html, /game-progress game-tiebreak/); assert.match(html, /Deals · 3 · Tie-break deal/);
  assert.match(html, /Tie on the lowest total: Me and F play an extra deal\. Everyone else sits it out\./);
  assert.match(gameSummaryMarkup({ ...state, game: { deal: 1, over: false, eliminations: [] } }, gameplayHelpers), /2 of 3 deals left/);
  assert.equal(gameSummaryMarkup(gameplayState(), gameplayHelpers), '');
});

test('arrange suggestion keeps only own cards, orders runs and summarises the toast', () => {
  const hand = [{ id: 'k', rank: 13, suit: 'S' }, { id: 'a', rank: 1, suit: 'S' }, { id: 'q', rank: 12, suit: 'S' }, { id: 'h7', rank: 7, suit: 'H' }, { id: 'd7', rank: 7, suit: 'D' }, { id: 'c7', rank: 7, suit: 'C' }, { id: 'x', rank: 2, suit: 'C' }];
  const { groups, message, counts } = arrangedGroups({ valid: false, groups: [{ type: 'pure', ids: ['k', 'a', 'q'] }, { type: 'set', ids: ['h7', 'd7', 'c7', 'not-mine'] }], loose: ['x'] }, hand);
  assert.deepEqual(groups, [{ ids: ['q', 'k', 'a'], title: 'Pure sequence' }, { ids: ['h7', 'd7', 'c7'], title: 'Set' }]);
  assert.deepEqual(counts, { pure: 1, sequences: 1, sets: 1, loose: 1 });
  assert.equal(message, 'Arranged: 1 sequence, 1 set, 1 to place');
  assert.equal(arrangedGroups({ groups: [{ type: 'pure', ids: ['k', 'a', 'q'] }, { type: 'sequence', ids: ['x'] }] }, hand).message, 'Arranged: 2 sequences (1 pure), 0 sets, 3 to place');
  assert.deepEqual(arrangedGroups(null, hand).groups, []);
});

test('leaderboard page: tabs, medals, own row, outside rank, loading, empty and error states', () => {
  const entries = [1, 2, 3, 4].map(rank => ({ rank, name: rank === 2 ? '<Two>' : `P${rank}`, avatar: rank === 1 ? 2 : null, earned: 1000 * (5 - rank), wins: 5 - rank, you: rank === 3 }));
  const ready = leaderboardMarkup({ period: 'week', status: 'ready', data: { entries, me: entries[2] } }, esc, numberIN);
  assert.match(ready, /data-leaderboard-period="week" aria-current="page">This week[^]*data-leaderboard-period="all" aria-current="false">All time/);
  assert.deepEqual([...ready.matchAll(/medal-(gold|silver|bronze)/g)].map(m => m[1]), ['gold', 'silver', 'bronze']);
  assert.match(ready, /leaderboard-row leaderboard-top leaderboard-bronze leaderboard-you" aria-current="true"/);
  assert.equal((ready.match(/aria-current="true"/g) || []).length, 1);
  assert.match(ready, /&lt;Two>/); assert.doesNotMatch(ready, /<Two>/);
  assert.match(ready, /src="\/assets\/figma\/avatar-2.svg"/); assert.match(ready, /\+4,000/); assert.match(ready, /4 wins/); assert.match(ready, /1 win</);
  assert.doesNotMatch(ready, /leaderboard-own/);
  const outside = leaderboardMarkup({ period: 'all', status: 'ready', data: { entries: entries.map(entry => ({ ...entry, you: false })), me: { rank: 31, name: 'Me', avatar: null, earned: 100, wins: 1, you: true } } }, esc, numberIN);
  assert.match(outside, /data-leaderboard-period="all" aria-current="page"/);
  assert.match(outside, /leaderboard-own[^]*data-leaderboard-rank="31"[^]*Rank 31/);
  const unranked = leaderboardMarkup({ period: 'week', status: 'ready', data: { entries: [], me: { rank: null, name: 'Me', earned: 0, wins: 0, you: true } } }, esc, numberIN);
  assert.match(unranked, /No wins this week yet/); assert.match(unranked, /Not ranked this week/);
  assert.match(leaderboardMarkup({ period: 'week', status: 'loading' }, esc, numberIN), /aria-busy="true"[^]*role="status"[^]*leaderboard-skeleton/);
  const error = leaderboardMarkup({ period: 'week', status: 'error', error: '<down>' }, esc, numberIN);
  assert.match(error, /role="alert"[^]*&lt;down>[^]*data-leaderboard-retry/);
  assert.doesNotMatch(ready + outside, /username|userId|@/);
});

test('spectator guidance explains elimination and tie-break sit-outs', async () => {
  const { gameplayGuidance } = await import('../../public/board-state.js');
  const base = { status: 'playing', me: 'me', turn: 'f', hand: [], phase: 'draw' };
  assert.equal(gameplayGuidance({ ...base, players: [{ id: 'me', dropped: true, spectator: true, eliminated: 2 }, { id: 'f', name: 'F' }] }, new Set()).title, 'You’re out of this game');
  assert.equal(gameplayGuidance({ ...base, players: [{ id: 'me', dropped: true, spectator: true, eliminated: 0 }, { id: 'f', name: 'F' }] }, new Set()).title, 'Sitting out this tie-break');
  assert.equal(gameplayGuidance({ ...base, players: [{ id: 'me', dropped: true }, { id: 'f', name: 'F' }] }, new Set()).title, 'You are watching this round');
});

test('drop confirmation copy follows the mode: a pool drop can knock you out', async () => {
  const { dropConsequence } = await import('../../public/board-state.js');
  const { confirmationDetails } = await import('../../public/ui/table-flows.js');
  const me = (total, turns = 0) => ({ id: 'me', total, turns });
  const pool = (total, turns) => ({ me: 'me', mode: 'pool', target: 101, dropPenalties: [20, 40], players: [me(total, turns)] });
  assert.equal(dropConsequence({ me: 'me', players: [me(70)] }), 'You’ll take 20 points and rejoin the next deal.');
  assert.equal(dropConsequence(pool(60, 0)), 'You’ll take 20 points (80 of 101) and play the next deal.');
  assert.equal(dropConsequence(pool(61, 2)), 'You’ll take 40 points, reach 101 of 101 and be out of this game.');
  assert.equal(dropConsequence({ ...pool(180, 0), target: 201, dropPenalties: [25, 50] }), 'You’ll take 25 points, reach 205 of 201 and be out of this game.');
  assert.equal(dropConsequence({ me: 'me', mode: 'deals', target: 3, players: [me(10)] }), 'You’ll take 20 points and rejoin the next deal.');
  const details = confirmationDetails({ code: 'A', round: 2, ...pool(90, 1) }, 'drop', null, esc);
  assert.match(details, /40 penalty points/); assert.match(details, /out of this game/); assert.doesNotMatch(details, /until the next deal/);
  assert.match(confirmationDetails({ code: 'A', round: 2, me: 'me', players: [me(10)] }, 'drop', null, esc), /watch until the next deal/);
});

test('arranged runs only count an ace as high next to a natural king', () => {
  const ace = { id: 'a', rank: 1, suit: 'S' }, two = { id: 'two', rank: 2, suit: 'S' }, wildKing = { id: 'kd', rank: 13, suit: 'D' };
  const queen = { id: 'q', rank: 12, suit: 'S' }, king = { id: 'k', rank: 13, suit: 'S' };
  // K♦ is the wild joker here, filling in for 3♠: the run is A-2-(3), not K-A.
  assert.deepEqual(arrangedGroups({ groups: [{ type: 'sequence', ids: ['kd', 'two', 'a'] }] }, [ace, two, wildKing], 13).groups[0].ids, ['a', 'two', 'kd']);
  assert.deepEqual(arrangedGroups({ groups: [{ type: 'pure', ids: ['a', 'k', 'q'] }] }, [ace, queen, king], 5).groups[0].ids, ['q', 'k', 'a']);
  // In a pure run the wild rank plays naturally: Q-K-A with kings wild is still ace high.
  assert.deepEqual(arrangedGroups({ groups: [{ type: 'pure', ids: ['a', 'k', 'q'] }] }, [ace, queen, king], 13).groups[0].ids, ['q', 'k', 'a']);
  const joker = { id: 'j', rank: 0, suit: 'J' };
  assert.deepEqual(arrangedGroups({ groups: [{ type: 'sequence', ids: ['j', 'a', 'q'] }] }, [ace, queen, joker], 5).groups[0].ids, ['q', 'a', 'j']);
});

test('in-game seats show Out with the total for knocked-out players and Sitting out for tie-break sit-outs', () => {
  const state = { ...gameplayState(), mode: 'pool', target: 101, game: { deal: 3, over: false, tiebreak: false } };
  state.players.push({ id: 'gone', name: 'Gone', total: 104, penalty: 0, count: 0, dropped: true, spectator: true, eliminated: 2 });
  state.players.push({ id: 'drop', name: 'Dropper', total: 40, penalty: 20, count: 0, dropped: true });
  const html = gameplayMarkup(state, [], new Set(), '', '', gameplayHelpers);
  const seat = id => html.match(new RegExp(`<div data-player-seat="${id}"[\\s\\S]*?<span class="player-presence"`))[0];
  assert.match(seat('gone'), /class="seat-current seat-status" data-seat-status="out"[^>]*>Out · 104</);
  assert.match(seat('gone'), /· Out · 104<\/span>/);
  assert.doesNotMatch(seat('gone'), /Dropped|Current :/);
  assert.match(seat('gone'), /class="seat [^"]*\bout"/);
  // An ordinary drop keeps its round score and its Dropped label.
  assert.match(seat('drop'), /Current : 20/); assert.match(seat('drop'), /· Dropped</);
  const deals = { ...gameplayState(), mode: 'deals', target: 2, game: { deal: 3, over: false, tiebreak: true } };
  deals.players.push({ id: 'wait', name: 'Waiter', total: 90, penalty: 0, count: 0, dropped: true, spectator: true, sitOut: true });
  const tie = gameplayMarkup(deals, [], new Set(), '', '', gameplayHelpers);
  const waitSeat = tie.match(/<div data-player-seat="wait"[\s\S]*?<span class="player-presence"/)[0];
  assert.match(waitSeat, /data-seat-status="sitting-out"[^>]*>Sitting out</);
  assert.doesNotMatch(waitSeat, /Dropped/);
});

test('the table banner names the mode and the control bar Drop shows the mode cost', () => {
  const pool = { ...gameplayState(), mode: 'pool', target: 201, dropPenalties: [25, 50], game: { deal: 3, over: false, tiebreak: false } };
  const html = gameplayMarkup(pool, [], new Set(), '', '', gameplayHelpers);
  assert.match(html, /<div class="table-header-info"[^>]*>[\s\S]*?<span class="header-mode" data-header-mode>Pool 201 · Deal 3<\/span>/);
  assert.match(html, /<section class="control-bar"[\s\S]*data-action="drop"[^>]*>Drop · 25</);
  const deals = gameplayMarkup({ ...gameplayState(), mode: 'deals', target: 3, game: { deal: 2, over: false } }, [], new Set(), '', '', gameplayHelpers);
  assert.match(deals, /data-header-mode>Deals 2 of 3</);
  const points = gameplayMarkup(gameplayState(), [], new Set(), '', '', gameplayHelpers);
  assert.doesNotMatch(points, /data-header-mode/); assert.match(points, /<span>Round \d+<\/span>/);
  // Your own seat says when you are only watching.
  const out = { ...pool, players: pool.players.map(p => p.id === pool.me ? { ...p, dropped: true, spectator: true, eliminated: 2, total: 210 } : p) };
  assert.match(gameplayMarkup(out, [], new Set(), '', '', gameplayHelpers), /<span class="pill-watching" role="status" data-spectator-note>Out · watching<\/span>/);
});

test('settings panel offers Sound, Vibration where supported, and Test sound', () => {
  const on = settingsPanelMarkup({ code: 'ABC' }, false, { vibrationSupported: true }, '', { esc });
  assert.match(on, /data-preference="sound"[^>]*checked/);
  assert.match(on, /data-preference="vibration"[^>]*checked/);
  assert.match(on, /data-action="test-sound"/);
  const off = settingsPanelMarkup({ code: 'ABC' }, false, { sound: false, vibration: false, vibrationSupported: true }, '', { esc });
  assert.doesNotMatch(off, /data-preference="sound"[^>]*checked/);
  assert.doesNotMatch(off, /data-preference="vibration"[^>]*checked/);
  assert.doesNotMatch(settingsPanelMarkup({ code: 'ABC' }, false, {}, '', { esc }), /data-preference="vibration"/);
});

test('gameplay renders ungrouped cards in the stored manual order', () => {
  const hand = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, rank: i + 2, suit: 'S' }));
  const state = { code: 'ABC', round: 1, status: 'playing', phase: 'draw', me: 'me', host: 'me', turn: 'me', hand, players: [{ id: 'me', name: 'Me', total: 0 }], indicator: { id: 'w', rank: 5, suit: 'C' }, wildRank: 5, stockCount: 1, topDiscard: null, messages: [], activity: [], history: [] };
  const card = c => `<button data-card="${c.id}"></button>`;
  const html = gameplayMarkup(state, [{ ids: ['b'] }], new Set(), '', '', { esc, number: String, card, seatAvatar: () => '', turnText: () => '', ranks: {}, looseOrder: ['d', 'a'] });
  const loose = html.slice(html.indexOf('data-group="loose"'));
  assert.deepEqual([...loose.matchAll(/data-card="(\w)"/g)].map(m => m[1]).slice(0, 3), ['d', 'a', 'c']);
});

test('round titles name the points round or the game deal', () => {
  assert.equal(roundTitle(savedRound(), roundNumber), 'Round 4');
  assert.equal(roundTitle(savedRound({ mode: 'pool', target: 101, deal: 3 }), roundNumber), 'Pool 101 · Deal 3');
  assert.equal(roundTitle(savedRound({ mode: 'deals', target: 2, deal: 1 }), roundNumber), 'Deals · 2 · Deal 1');
  assert.equal(roundOutcomeText(savedRound(), roundNumber), '34 penalty');
  assert.equal(roundOutcomeText(savedRound({ won: true, penalty: 0 }), roundNumber), 'You won');
  assert.equal(roundOutcomeText(savedRound({ dropped: true, penalty: 20 }), roundNumber), 'Dropped · 20 penalty');
  assert.equal(roundOutcomeText(savedRound({ won: true, wonGame: true }), roundNumber), 'You won the game');
});

test('the round list escapes names, tags practice and pages by 20', () => {
  const rounds = [savedRound(), savedRound({ id: 'b'.repeat(32), won: true, earned: 200, penalty: 0 }), savedRound({ id: 'c'.repeat(32), practice: true })];
  const html = roundHistoryMarkup({ page: 'list', status: 'ready', list: { rounds, total: 45, offset: 20 } }, esc, roundNumber);
  assert.equal((html.match(/data-round-id=/g) || []).length, 3);
  assert.match(html, /Priya &lt;b> won/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(html, /\+200/);
  assert.match(html, /round-row-tag">Practice/);
  assert.match(html, /data-rounds-page="0" >← Newer/);
  assert.match(html, /21–23 of 45/);
  assert.match(html, /data-rounds-page="40" >Older/);
  const last = roundHistoryMarkup({ page: 'list', status: 'ready', list: { rounds, total: 23, offset: 20 } }, esc, roundNumber);
  assert.match(last, /data-rounds-page="40" disabled>Older/);
  assert.match(roundHistoryMarkup({ page: 'list', status: 'ready', list: { rounds: [], total: 0, offset: 0 } }, esc, roundNumber), /No rounds yet/);
  assert.match(roundHistoryMarkup({ page: 'list', status: 'loading' }, esc, roundNumber), /aria-busy="true"/);
  const failed = roundHistoryMarkup({ page: 'detail', status: 'error', error: 'Gone <now>' }, esc, roundNumber);
  assert.match(failed, /role="alert"[^]*Gone &lt;now>[^]*data-rounds-retry[^]*data-rounds-back/);
});

test('a saved round shows every hand, the winner as declared and you marked', () => {
  const hand = spec => spec.split(' ').map((c, i) => ({ id: `${c}-${i}`, suit: c[0], rank: Number(c.slice(1)) }));
  const winnerHand = hand('S1 S2 S3 H4 H5 H6 D7 C7 H7 S9 S10 S11 S12');
  const round = savedRound({ indicator: { id: 'x', suit: 'C', rank: 5 },
    groups: [{ type: 'pure', ids: winnerHand.slice(0, 3).map(c => c.id) }, { type: 'set', ids: winnerHand.slice(6, 9).map(c => c.id) }],
    scores: [
      { name: 'Me', you: true, winner: false, bot: false, penalty: 34, total: 52, dropped: false, hand: hand('H1 H3 D9 D11 C2 C4 C6 S5 S7 H8 H10 D13 C12') },
      { name: 'Priya <b>', you: false, winner: true, bot: false, penalty: 0, total: 10, dropped: false, hand: winnerHand },
      { name: 'Bot 1', you: false, winner: false, bot: true, penalty: 20, total: 20, dropped: true, hand: hand('S4 S6 S8') },
    ] });
  const html = roundDetailMarkup(round, esc, roundNumber);
  const names = [...html.matchAll(/<strong>([^<]*(?:&lt;b>)?)<\/strong>/g)].map(m => m[1]);
  assert.deepEqual(names.slice(-3), ['Priya &lt;b>', 'Bot 1', 'Me'], 'Winner first, then by penalty.');
  assert.match(html, /aria-label="Pure sequence: A of spades, 2 of spades, 3 of spades"/);
  assert.match(html, /aria-label="Set: 7 of diamonds, 7 of clubs, 7 of hearts"/);
  assert.equal((html.match(/aria-current="true"/g) || []).length, 1);
  assert.match(html, /<small>Bot<\/small>/);
  assert.match(html, /game-player-dropped">Dropped/);
  assert.match(html, /Priya &lt;b> won/);
  assert.match(html, /Joker<\/span><span class="mini-card"><b>5/);
  assert.match(html, /No change/);
  assert.match(roundDetailMarkup(savedRound({ scores: [], earned: 300, won: true }), esc, roundNumber), /\+300 play points/);
  assert.match(roundDetailMarkup(savedRound({ scores: [], practice: true }), esc, roundNumber), /Practice · no play points/);
  assert.match(roundDetailMarkup(savedRound({ scores: [], mode: 'pool', target: 101, deal: 4, gameOver: true, gameWinnerName: 'Rahul' }), esc, roundNumber), /ended the game\. Rahul won it/);
});

test('points-history rounds link to their saved hands', () => {
  assert.equal(eventRoundId({ id: `round:${'f'.repeat(32)}:me` }), 'f'.repeat(32));
  assert.equal(eventRoundId({ id: 'game:abc:me' }), null);
  assert.equal(eventRoundId({ id: 'signup:me' }), null);
  const profile = { name: 'Me', username: 'me', avatar: null, points: 10100, wins: 1, roundsPlayed: 1, historyFilter: 'all', historyTotal: 1,
    history: [{ id: `round:${'f'.repeat(32)}:me`, type: 'win', round: 2, room: 'ABCDEF123456', time: Date.now(), amount: 100, balance: 10100, opponents: 1, match: { winner: 'Me', penalty: 0, totalPenalty: 0, reason: 'declaration' } }] };
  assert.match(profileMarkup(profile, 0, esc, roundNumber, 'all', 'history'), new RegExp(`data-open-round="${'f'.repeat(32)}"`));
  assert.match(profileMarkup(profile, 0, esc, roundNumber, 'all', 'account'), /data-open-rounds>/);
});

test('play-point deltas: signed for every player, older awards pay only the winner', async () => {
  const { pointsDelta } = await import('../../public/board-state.js');
  const { signedPoints } = await import('../../public/ui/round-results.js');
  const { currentScore } = await import('../../public/ui/gameplay.js');
  const award = { winner: 'w', amount: 65, eligible: true, deltas: { a: -45, b: -20, w: 65 } };
  assert.deepEqual(['a', 'b', 'w', 'x'].map(id => pointsDelta(award, id)), [-45, -20, 65, 0]);
  assert.equal(pointsDelta({ winner: 'w', amount: 100, eligible: true }, 'w'), 100);
  assert.equal(pointsDelta({ winner: 'w', amount: 100, eligible: true }, 'a'), 0);
  assert.equal(pointsDelta({ ...award, eligible: false }, 'a'), 0);
  assert.equal(pointsDelta({ winner: 'w', amount: 0, eligible: true, deferred: true }, 'w'), 0);
  assert.deepEqual([signedPoints(40, String), signedPoints(-20, String), signedPoints(0, String)], ['+40', '−20', '0']);
  const me = { id: 'me', dropped: false, penalty: 0 };
  assert.equal(currentScore({ status: 'playing', handValue: 37 }, me), 37);
  assert.equal(currentScore({ status: 'playing', handValue: null }, me), 0);
  assert.equal(currentScore({ status: 'playing', handValue: 37 }, { ...me, dropped: true, penalty: 20 }), 20);
  assert.equal(currentScore({ status: 'finished', handValue: 37 }, { ...me, penalty: 52 }), 52);
});

test('passbook names a daily bonus, with no round details', async () => {
  const { passbookMarkup } = await import('../../public/ui/profile.js');
  const html = passbookMarkup({ history: [{ id: 'daily:me:1', type: 'daily', amount: 300, balance: 10300, time: 1798000000000 }], historyTotal: 1 }, 0, String, String);
  assert.match(html, /profile-event-signup.*<strong>Daily bonus<\/strong>/); assert.match(html, /Your daily bonus\./); assert.doesNotMatch(html, /Round 0|Round undefined|Not recorded/);
});
test('passbook and round history show payments as a red minus', async () => {
  const { passbookAmount } = await import('../../public/ui/profile.js');
  assert.match(passbookAmount(-45, String), /event-amount debit">−45/);
  assert.match(passbookAmount(30, String), /event-amount credit">\+30/);
  assert.match(passbookAmount(0, String), /event-amount none">0/);
  const { roundHistoryMarkup, roundDelta } = await import('../../public/ui/round-history.js');
  assert.equal(roundDelta({ delta: -12, earned: 0 }), -12); assert.equal(roundDelta({ earned: 100 }), 100);
  const list = roundHistoryMarkup({ page: 'list', status: 'ready', list: { rounds: [{ id: 'a'.repeat(32), time: 0, room: 'R', round: 1, mode: 'points', target: 0, deal: 0, winnerName: 'W', reason: 'declaration', won: false, players: 2, practice: false, penalty: 12, total: 12, dropped: false, delta: -12, earned: 0 }], total: 1, offset: 0 } }, esc, String);
  assert.match(list, /event-amount debit">−12/);
});

test('daily bonus card: claimable, claimed and capped states', async () => {
  const { dailyBonusMarkup, homeMarkup } = await import('../../public/ui/home.js');
  const n = v => Number(v).toLocaleString('en-IN');
  assert.equal(dailyBonusMarkup(undefined, n), '');
  const ready = dailyBonusMarkup({ available: true, streak: 2, day: 3, amount: 300, nextAmount: 400, capDay: 7 }, n);
  assert.match(ready, /home-bonus ready/); assert.match(ready, /data-claim-bonus>Claim \+300/); assert.match(ready, /2-day streak/);
  assert.equal((ready.match(/bonus-step done/g) || []).length, 2); assert.match(ready, /bonus-step today"><span aria-hidden="true">3/);
  assert.match(ready, /aria-label="Day 3 of your streak/);
  const done = dailyBonusMarkup({ available: false, streak: 3, day: 3, amount: 300, nextAmount: 400, capDay: 7 }, n);
  assert.doesNotMatch(done, /data-claim-bonus/); assert.match(done, /\+300 claimed today[^]*Come back tomorrow for \+400/);
  assert.equal((done.match(/bonus-step done/g) || []).length, 3); assert.doesNotMatch(done, /today"/);
  const fresh = dailyBonusMarkup({ available: true, streak: 0, day: 1, amount: 100, nextAmount: 200, capDay: 7 }, n);
  assert.match(fresh, /Start a streak today/); assert.equal((fresh.match(/bonus-step done/g) || []).length, 0);
  const long = dailyBonusMarkup({ available: true, streak: 12, day: 13, amount: 700, nextAmount: 700, capDay: 7 }, n);
  assert.equal((long.match(/bonus-step done/g) || []).length, 7); assert.match(long, /12-day streak/); assert.match(long, /Claim \+700/);
  const account = { name: 'Me', avatar: null, points: 10000, wins: 0, roundsPlayed: 0, bonus: { available: true, streak: 0, day: 1, amount: 100, nextAmount: 200, capDay: 7 } };
  assert.match(homeMarkup(account, [], 3, 'points', esc, n), /id="home-bonus"><section class="home-bonus/);
  assert.doesNotMatch(homeMarkup(account, [], 3, 'joined', esc, n), /home-bonus/);
});

test('bot level picker and seat captions', async () => {
  const { botLevelMarkup, botSeatLabel, botLevelName } = await import('../../public/ui/game-modes.js');
  const pressed = html => [...html.matchAll(/data-bot-level="([a-z]+)" aria-pressed="(true|false)"/g)].map(m => `${m[1]}:${m[2]}`);
  assert.deepEqual(pressed(botLevelMarkup('hard')), ['easy:false', 'medium:false', 'hard:true']);
  assert.deepEqual(pressed(botLevelMarkup('<x>')), ['easy:false', 'medium:true', 'hard:false']);
  assert.deepEqual(pressed(botLevelMarkup()), ['easy:false', 'medium:true', 'hard:false']);
  assert.equal(botSeatLabel({ bot: true, level: 'easy' }), 'Practice bot · Easy');
  assert.equal(botSeatLabel({ bot: true }), 'Practice bot · Medium', 'Bots added before levels show as medium.');
  assert.equal(botLevelName('hard'), 'Hard');
  const { waitingRoomMarkup } = await import('../../public/ui/waiting-room.js');
  const state = { code: 'ABCDEF123456', host: 'me', me: 'me', status: 'lobby', mode: 'points', target: 0, messages: [], hasPassword: false,
    players: [{ id: 'me', name: 'Me' }, { id: 'bot-1', name: 'Bot 1', bot: true, level: 'hard' }] };
  const html = waitingRoomMarkup(state, '', '', esc, () => '', 'easy');
  assert.match(html, /Practice bot · Hard/); assert.match(html, /data-bot-level="easy" aria-pressed="true"/);
  assert.doesNotMatch(waitingRoomMarkup({ ...state, host: 'other' }, '', '', esc, () => '', 'easy'), /data-bot-level/, 'Guests never see the picker.');
  // A friends table waits for everyone, except in Pool, where the host may start and late friends join.
  const friends = { ...state, seats: 4, players: [{ id: 'me', name: 'Me' }, { id: 'f', name: 'Fay' }] }, start = html => html.match(/<button[^>]*data-action="start"[^>]*>[^<]*/)[0];
  assert.match(start(waitingRoomMarkup(friends, '', '', esc, () => '')), /disabled/);
  assert.match(start(waitingRoomMarkup({ ...friends, mode: 'pool', target: 101 }, '', '', esc, () => '')), /waiting-help" >Start with 2 players/);
  assert.match(start(waitingRoomMarkup({ ...friends, mode: 'pool', target: 101, players: friends.players.slice(0, 1) }, '', '', esc, () => '')), /disabled/);
  assert.doesNotMatch(waitingRoomMarkup({ ...state, players: Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, name: `P${i}` })) }, '', '', esc, () => '', 'easy'), /data-bot-level/, 'A full table hides it.');
});
