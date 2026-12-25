import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileGroups, remainingSeconds, tableStandings, presencePresentation } from '../public/board-state.js';
test('deadline recomputes after suspension and respects server clock offset', () => {
  assert.equal(remainingSeconds(61000, 1000, 1000), 59);
  assert.equal(remainingSeconds(61000, 1000, 59001), 1);
  assert.equal(remainingSeconds(61000, 1000, 120000), 0);
});
test('saved groups reject malformed data, duplicates and missing cards without merging physical copies', () => {
  const hand = [{ id: 'deck1-7H' }, { id: 'deck2-7H' }, { id: 'deck1-8H' }];
  assert.deepEqual(reconcileGroups({ ids: [] }, hand), []);
  const groups = reconcileGroups([null, { ids: 'bad' }, { ids: ['deck1-7H', 'deck1-7H', 'missing'], title: 'Old' }, { ids: ['deck1-7H', 'deck2-7H'] }], hand);
  assert.deepEqual(groups, [{ ids: ['deck1-7H'], title: 'Group' }, { ids: ['deck2-7H'], title: 'Group' }]);
});
test('standings preserve tied ranks and do not mutate player seat order', () => {
  const players = [{ name: 'Z', total: 30 }, { name: 'B', total: 10 }, { name: 'A', total: 10 }];
  assert.deepEqual(tableStandings(players).map(p => [p.name, p.place]), [['A', 1], ['B', 1], ['Z', 3]]);
  assert.equal(players[0].name, 'Z');
});

test('presence labels use an allowlist and fall back for absent or unexpected server values', () => {
  assert.deepEqual(presencePresentation('away'), { status: 'away', label: 'Away' });
  assert.deepEqual(presencePresentation('online'), { status: 'online', label: 'Connected' });
  for (const value of [undefined, null, '__proto__', '<script>', 'bad-status']) assert.equal(presencePresentation(value).status, 'unknown');
});

test('turn guidance follows draw, selection, forbidden open pick and real turn ownership', async () => {
  const { gameplayGuidance } = await import('../public/board-state.js');
  const room = { status:'playing',phase:'draw',me:'me',turn:'me',hand:[{id:'a',rank:7,suit:'H'},{id:'b',rank:1,suit:'S'}],players:[{id:'me',name:'Me'},{id:'other',name:'Friend'}] };
  assert.equal(gameplayGuidance(room,new Set()).step,'draw');
  room.phase='discard'; assert.equal(gameplayGuidance(room,new Set()).step,'select');
  assert.equal(gameplayGuidance(room,new Set(['a','b'])).canDiscard,false);
  assert.equal(gameplayGuidance(room,new Set(['a'])).canDiscard,true);
  assert.match(gameplayGuidance(room,new Set(['a'])).title,/7 of hearts/);
  room.drawnOpen='a'; assert.equal(gameplayGuidance(room,new Set(['a'])).step,'blocked');
  assert.equal(gameplayGuidance(room,new Set(['a'])).canDiscard,false);
  assert.equal(gameplayGuidance(room,new Set(['b','missing'])).canDiscard,true);
  room.turn='other'; assert.equal(gameplayGuidance(room,new Set(['b'])).step,'waiting');
  room.players[0].dropped=true; assert.equal(gameplayGuidance(room,new Set(['b'])).step,'watching');
  room.players[0].late=true; assert.match(gameplayGuidance(room,new Set()).title,/join at the next deal/);
  room.status='finished'; assert.equal(gameplayGuidance(room,new Set()).step,'finished');
});

test('hand identity is tied to physical card IDs, not their order', async () => {
  const { handIdentity } = await import('../public/board-state.js');
  const hand=[{id:'deck1-7H'},{id:'deck2-7H'}];
  assert.equal(handIdentity(hand),handIdentity([...hand].reverse()));
  assert.notEqual(handIdentity(hand),handIdentity([hand[0]]));
});

test('recent chat attention tracks message IDs, sender identity and retained history only',async()=>{
  const {recentChatState}=await import('../public/board-state.js');
  const messages=[{id:'old',playerId:'other',name:'Me'}];
  const baseline=recentChatState(null,messages,'me'); assert.deepEqual(baseline.unread,[]);
  const next=recentChatState(baseline,[...messages,{id:'mine',playerId:'me'},{id:'new',playerId:'other',name:'Me'}],'me');
  assert.deepEqual(next.unread,['new']); assert.deepEqual(baseline.unread,[]);
  assert.deepEqual(recentChatState(next,[{id:'new',playerId:'other'}],'me').unread,['new']);
  assert.deepEqual(recentChatState(next,[{id:'mine',playerId:'me'}],'me').unread,[]);
  assert.deepEqual(recentChatState(next,[{id:'new',playerId:'other'}],'me',true).unread,[]);
});

test('round outcome requires server settlement and separates winner, penalties and profile reward',async()=>{
  const {roundOutcome}=await import('../public/board-state.js');
  const state={status:'playing',me:'me',result:{winner:'other',scores:[{id:'me',penalty:20,total:40,dropped:true}],pointsAward:{winner:'other',eligible:true,amount:100}}};
  assert.equal(roundOutcome(state),null);
  state.status='finished'; assert.deepEqual(roundOutcome(state),{won:false,dropped:true,penalty:20,total:40,reward:0});
  state.result.winner='me';state.result.pointsAward.winner='me';assert.equal(roundOutcome(state).reward,100);
  state.result.pointsAward.eligible=false;assert.equal(roundOutcome(state).reward,0);
  state.result.scores=[];assert.equal(roundOutcome(state).penalty,null);
});

test('moveCardToGroup moves, creates and ignores no-op targets', async () => {
  const { moveCardToGroup } = await import('../public/board-state.js');
  const groups = [{ ids: ['a', 'b'], title: 'Mine' }, { ids: ['c'] }];
  assert.deepEqual(moveCardToGroup(groups, 'a', 1), [{ ids: ['b'], title: 'Mine' }, { ids: ['c', 'a'] }]);
  assert.deepEqual(moveCardToGroup(groups, 'a', 'new'), [{ ids: ['b'], title: 'Mine' }, { ids: ['c'] }, { ids: ['a'] }]);
  assert.deepEqual(moveCardToGroup(groups, 'c', 0), [{ ids: ['a', 'b', 'c'], title: 'Mine' }]);
  assert.deepEqual(moveCardToGroup(groups, 'a', 'loose'), [{ ids: ['b'], title: 'Mine' }, { ids: ['c'] }]);
  assert.deepEqual(moveCardToGroup(groups, 'z', 0), [{ ids: ['a', 'b', 'z'], title: 'Mine' }, { ids: ['c'] }]);
  assert.deepEqual(groups, [{ ids: ['a', 'b'], title: 'Mine' }, { ids: ['c'] }]);
  for (const [id, target] of [['a', 0], ['a', 99], ['a', -1], ['a', 1.5], ['a', 'x'], ['a', null], ['z', 'loose'], ['c', 'new']]) assert.equal(moveCardToGroup(groups, id, target), groups);
});

test('moveCardInHand reorders within a group, moves across groups, to ungrouped and to a new group', async () => {
  const { moveCardInHand } = await import('../public/board-state.js');
  const groups = [{ ids: ['a', 'b', 'c'], title: 'Mine' }, { ids: ['d', 'e'] }], loose = ['x', 'y'];
  // Within a group: before a neighbour, after a neighbour, and to the end by index.
  assert.deepEqual(moveCardInHand(groups, loose, 'a', { group: 0, before: 'c', after: 'b' }), { groups: [{ ids: ['b', 'a', 'c'], title: 'Mine' }, { ids: ['d', 'e'] }], loose });
  assert.deepEqual(moveCardInHand(groups, loose, 'c', { group: 0, before: 'a', after: null }).groups[0].ids, ['c', 'a', 'b']);
  assert.deepEqual(moveCardInHand(groups, loose, 'a', { group: 0, before: null, after: 'c' }).groups[0].ids, ['b', 'c', 'a']);
  // Across groups at a position, keeping titles; an emptied group disappears.
  assert.deepEqual(moveCardInHand(groups, loose, 'b', { group: 1, before: 'e', after: 'd' }).groups, [{ ids: ['a', 'c'], title: 'Mine' }, { ids: ['d', 'b', 'e'] }]);
  assert.deepEqual(moveCardInHand([{ ids: ['a'] }, { ids: ['d'] }], [], 'a', { group: 1, after: 'd' }).groups, [{ ids: ['d', 'a'] }]);
  // To Ungrouped at a position, and from Ungrouped into a group or a new group.
  assert.deepEqual(moveCardInHand(groups, loose, 'd', { group: 'loose', before: 'y', after: 'x' }), { groups: [groups[0], { ids: ['e'] }], loose: ['x', 'd', 'y'] });
  assert.deepEqual(moveCardInHand(groups, loose, 'd', { group: 'loose' }).loose, ['x', 'y', 'd']);
  assert.deepEqual(moveCardInHand(groups, loose, 'y', { group: 'loose', before: 'x' }).loose, ['y', 'x']);
  assert.deepEqual(moveCardInHand(groups, loose, 'x', { group: 0, before: 'a' }), { groups: [{ ids: ['x', 'a', 'b', 'c'], title: 'Mine' }, { ids: ['d', 'e'] }], loose: ['y'] });
  assert.deepEqual(moveCardInHand(groups, loose, 'x', { group: 'new' }), { groups: [...groups, { ids: ['x'] }], loose: ['y'] });
  assert.deepEqual(moveCardInHand(groups, loose, 'a', { group: 'new' }).groups, [{ ids: ['b', 'c'], title: 'Mine' }, { ids: ['d', 'e'] }, { ids: ['a'] }]);
  // Inputs are never mutated.
  assert.deepEqual(groups, [{ ids: ['a', 'b', 'c'], title: 'Mine' }, { ids: ['d', 'e'] }]); assert.deepEqual(loose, ['x', 'y']);
});

test('moveCardInHand handles missing cards, stale neighbours and no-op drops', async () => {
  const { moveCardInHand } = await import('../public/board-state.js');
  const groups = [{ ids: ['a', 'b'] }, { ids: ['c'] }], loose = ['x'];
  // A card that is not in your hand any more does nothing.
  assert.equal(moveCardInHand(groups, loose, 'gone', { group: 0 }), null);
  // A neighbour that left the hand falls back to the end of the named group; a bad group is ignored.
  assert.deepEqual(moveCardInHand(groups, loose, 'x', { group: 1, before: 'gone' }).groups[1].ids, ['c', 'x']);
  assert.equal(moveCardInHand(groups, loose, 'x', { group: 7, before: 'gone' }), null);
  assert.equal(moveCardInHand(groups, loose, 'x', { group: 'x' }), null);
  // A neighbour wins over a stale group index.
  assert.deepEqual(moveCardInHand(groups, loose, 'x', { group: 0, before: 'c' }).groups[1].ids, ['x', 'c']);
  // Dropping where the card already is, or a lone card onto a new group, changes nothing.
  assert.equal(moveCardInHand(groups, loose, 'a', { group: 0, before: 'b' }), null);
  assert.equal(moveCardInHand(groups, loose, 'b', { group: 0, after: 'a' }), null);
  assert.equal(moveCardInHand(groups, loose, 'c', { group: 'new' }), null);
  assert.equal(moveCardInHand(groups, loose, 'x', { group: 'loose' }), null);
});

test('reconcileGroups keeps stored order and looseCardIds keeps a manual ungrouped order', async () => {
  const { looseCardIds } = await import('../public/board-state.js');
  const hand = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({ id }));
  // Stored order inside a group survives a poll, and a discarded card leaves without reordering the rest.
  assert.deepEqual(reconcileGroups([{ ids: ['c', 'a', 'b'], title: 'Run' }], hand), [{ ids: ['c', 'a', 'b'], title: 'Run' }]);
  assert.deepEqual(reconcileGroups([{ ids: ['c', 'z', 'a'], title: 'Run' }], hand), [{ ids: ['c', 'a'], title: 'Group' }]);
  // Ungrouped: manual order first, then new cards (a draw) in hand order; grouped, missing and repeated ids drop out.
  assert.deepEqual(looseCardIds(hand, [{ ids: ['a', 'b'] }], ['f', 'd', 'gone', 'a', 'f']), ['f', 'd', 'c', 'e']);
  assert.deepEqual(looseCardIds(hand, [], undefined), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(looseCardIds([...hand, { id: 'drawn' }], [{ ids: ['a'] }], ['e', 'b']), ['e', 'b', 'c', 'd', 'f', 'drawn']);
});

test('insertionIndex splits fanned cards at the middle of their visible strip', async () => {
  const { insertionIndex } = await import('../public/board-state.js');
  const fan = [{ left: 0, width: 60 }, { left: 20, width: 60 }, { left: 40, width: 60 }];
  assert.deepEqual([-5, 9, 11, 29, 31, 69, 71, 200].map(x => insertionIndex(fan, x)), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(insertionIndex([], 50), 0);
});

test('feedback preferences default on and parse only an explicit false as off', async () => {
  const { feedbackPreferences } = await import('../public/board-state.js');
  assert.deepEqual(feedbackPreferences({}), { sound: true, vibration: true });
  assert.deepEqual(feedbackPreferences(null), { sound: true, vibration: true });
  assert.deepEqual(feedbackPreferences('junk'), { sound: true, vibration: true });
  assert.deepEqual(feedbackPreferences({ sound: false, vibration: 'no' }), { sound: false, vibration: true });
  assert.deepEqual(feedbackPreferences({ sound: true, vibration: false }), { sound: true, vibration: false });
});

test('feedbackCues fire the turn chime once per real turn start and the win cue once', async () => {
  const { feedbackCues } = await import('../public/board-state.js');
  const room = (extra = {}) => ({ code: 'T', version: 1, round: 1, status: 'playing', me: 'me', turn: 'other', deadline: 1000, phase: 'draw', players: [{ id: 'me' }, { id: 'other' }], ...extra });
  const mine = room({ version: 2, turn: 'me', deadline: 2000 });
  assert.deepEqual(feedbackCues(room(), mine), ['turn']);
  // First load or reload, a repeated poll, a draw within the same turn, another table: nothing.
  assert.deepEqual(feedbackCues(null, mine), []);
  assert.deepEqual(feedbackCues(mine, { ...mine }), []);
  assert.deepEqual(feedbackCues(mine, { ...mine, version: 3, phase: 'discard' }), []);
  assert.deepEqual(feedbackCues(room({ code: 'U' }), mine), []);
  assert.deepEqual(feedbackCues(mine, room({ version: 1, turn: 'me', deadline: 3000 })), []);
  // Back to you after a bot played within one response, a new round, and not while dropped.
  assert.deepEqual(feedbackCues(mine, room({ version: 4, turn: 'me', deadline: 3000 })), ['turn']);
  assert.deepEqual(feedbackCues(room({ status: 'finished' }), room({ round: 2, version: 5, turn: 'me', deadline: 4000 })), ['turn']);
  assert.deepEqual(feedbackCues(room(), room({ version: 2, turn: 'me', deadline: 2000, players: [{ id: 'me', dropped: true }] })), []);
  // Wins: the round you declared, or the game; someone else's win is silent.
  assert.deepEqual(feedbackCues(mine, room({ version: 3, status: 'finished', result: { winner: 'me' } })), ['win']);
  assert.deepEqual(feedbackCues(mine, room({ version: 3, status: 'finished', result: { winner: 'other' } })), []);
  assert.deepEqual(feedbackCues(room({ status: 'finished', game: { over: false } }), room({ version: 3, status: 'finished', game: { over: true, winner: 'me' } })), ['win']);
  const won = room({ version: 3, status: 'finished', result: { winner: 'me' } });
  assert.deepEqual(feedbackCues(won, { ...won, version: 4 }), []);
});

test('after a declaration the guide asks only the players still to submit',async()=>{
  const {gameplayGuidance,arranging,turnKey}=await import('../public/board-state.js');
  const room={code:'1',round:1,deadline:9,status:'playing',phase:'arrange',turn:'a',hand:[],players:[{id:'a',name:'Asha'},{id:'b',name:'Bo'}],showdown:{id:'a',name:'Asha',waiting:['b']}};
  const as=me=>({...room,me});
  assert.equal(gameplayGuidance(as('b'),new Set()).title,'Asha declared. Arrange your cards');assert.equal(arranging(as('b')),true);assert.equal(turnKey(as('b')),'1:1:9');
  assert.match(gameplayGuidance(as('a'),new Set()).title,/You declared/);assert.equal(turnKey(as('a')),'');
  assert.equal(gameplayGuidance({...as('b'),showdown:{...room.showdown,waiting:['c']}},new Set()).title,'Waiting for the others');
});
test('the page asks for news faster while another player is playing', async () => {
  const { pollDelay } = await import('../public/board-state.js'), room = { status: 'playing', me: 'a', turn: 'b' };
  assert.deepEqual([room, { ...room, turn: 'a' }, { ...room, status: 'lobby' }, null].map(pollDelay), [500, 1200, 1200, 1200]);
});
test('leaving during a round says what it costs', async () => {
  const { leaveConsequence } = await import('../public/board-state.js'), room = { status: 'playing', me: 'a', players: [{ id: 'a', turns: 0 }] };
  assert.match(leaveConsequence(room), /take 20 points/); assert.match(leaveConsequence({ ...room, players: [{ id: 'a', turns: 2 }] }), /take 40 points/);
  assert.match(leaveConsequence({ ...room, status: 'finished' }), /seat will be released/); assert.match(leaveConsequence({ ...room, showdown: { id: 'b' } }), /scored/);
});
