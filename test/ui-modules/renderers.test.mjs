import { lastDealPanelMarkup } from '../../public/ui/panels/last-deal.js';
import { bestDeclarationPanelMarkup, declarationPanelMarkup } from '../../public/ui/panels/declaration.js';
import { handPanelMarkup } from '../../public/ui/panels/hand.js';
import { standingsPanelMarkup } from '../../public/ui/panels/standings.js';
import { chatPanelMarkup } from '../../public/ui/panels/chat.js';
import { informationPanelMarkup } from '../../public/ui/panels/information.js';
import { settingsPanelMarkup } from '../../public/ui/panels/settings.js';
import { gameplayMarkup } from '../../public/ui/gameplay.js';
import { waitingRoomMarkup } from '../../public/ui/waiting-room.js';
import { profileMarkup, avatarSheetMarkup } from '../../public/ui/profile.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountFormMarkup } from '../../public/ui/account.js';
import { joinedTablesMarkup, tablePickerMarkup } from '../../public/ui/tables.js';
import { esc, gameplayHelpers, gameplayState } from './helpers.mjs';

test('account forms preserve separate registration and login requirements', () => {
  const register = accountFormMarkup(true);
  const login = accountFormMarkup(false);
  assert.match(register, /id="account-confirm"/);
  assert.match(register, /autocomplete="new-password"/);
  assert.match(login, /autocomplete="current-password"/);
  assert.doesNotMatch(login, /id="account-confirm"/);
  assert.match(login, /id="auth-form"/);
});

test('table switcher marks active and urgent tables and escapes room codes', () => {
  const html = joinedTablesMarkup([{ code: 'ABC123', yourTurn: true }, { code: '<script>', yourTurn: false }], 'ABC123', 3, esc);
  assert.match(html, /aria-current="page"/);
  assert.match(html, /Your turn/);
  assert.match(html, /&lt;script>/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Add table \(2\/3\)/);
  // Each chip carries a mini timer ring that app.js fills from the table's deadline.
  assert.match(html, /data-switch-table="ABC123"[^>]*><span class="table-tab-ring" data-table-ring="ABC123" aria-hidden="true"><\/span>/);
  assert.match(html, /data-table-ring="&lt;script>"/);
});

test('table picker includes live connection notice and table count', () => {
  const html = tablePickerMarkup(2, 3, '<div role="status">Connected</div>');
  assert.match(html, /2 of 3 available tables/);
  assert.match(html, /role="status"/);
});

test('profile view shows player stats and safely escapes identity', () => {
  const profile = { name: '<Alice>', username: 'alice', points: 10100, wins: 2, roundsPlayed: 4, historyTotal: 1, history: [{ type: 'signup', time: '2026-11-01T10:00:00Z', amount: 10000, balance: 10000 }] };
  const html = profileMarkup(profile, 0, esc, n => Number(n).toLocaleString('en-US'));
  assert.match(html, /&lt;Alice>/);
  assert.doesNotMatch(html, /<Alice>/);
  assert.match(html, /data-profile-view="history"[^>]*>[^]*Points history/);
  assert.match(html, /data-avatar-sheet[^>]*aria-label="Change avatar"/);
  assert.match(html, /data-account-view="username" aria-label="Edit username">Edit</);
  assert.match(html, /data-learn/); assert.match(html, /data-account-view="feedback"/);
  assert.match(html, /id="sign-out"/);
  assert.doesNotMatch(html, /₹|Add Money|Withdraw|Wallet balance|data-history=/i);
  const passbook = profileMarkup(profile, 0, esc, n => Number(n).toLocaleString('en-US'), 'all', 'history');
  assert.match(passbook, /Welcome bonus/);
  assert.match(passbook, /data-history="0" disabled/);
  assert.doesNotMatch(passbook, /id="sign-out"/);
});

test('profile history renders page offsets and escapes room names', () => {
  const profile = { name: 'Alice', username: 'alice', points: 10000, wins: 0, roundsPlayed: 0, historyTotal: 42, history: [{ type: 'win', round: 3, time: '2026-11-01T10:00:00Z', room: '<room>', amount: 50, balance: 10050 }] };
  const html = profileMarkup(profile, 20, esc, String, 'all', 'history');
  assert.match(html, /data-history="0"/);
  assert.match(html, /data-history="40"/);
  assert.match(html, /&lt;room>/);
  assert.doesNotMatch(html, /<room>/);
});

test('waiting room keeps host deal guarded until two players are seated', () => {
  const base = { me: 'me', host: 'me', code: 'ABC123', hasPassword: false, players: [{ id: 'me', name: 'Me' }], messages: [] };
  const avatar = () => 'M';
  const one = waitingRoomMarkup(base, '', '<header>Room</header>', esc, avatar);
  assert.match(one, /Deal the first round[^<]*<span aria-hidden="true">/);
  assert.match(one, /data-action="start" aria-describedby="waiting-help" disabled/);
  assert.match(one, /Invite a friend to seat 2/);
  assert.match(one, /<header>Room<\/header>/);
  const two = waitingRoomMarkup({ ...base, players: [...base.players, { id: 'friend', name: 'Friend' }] }, '', '', esc, avatar);
  assert.match(two, /data-action="start" aria-describedby="waiting-help" >/);
});

test('waiting room hides host controls from guests and escapes player messages', () => {
  const state = { me: 'guest', host: 'host', code: 'ROOM42', hasPassword: true, players: [{ id: 'host', name: '<Host>' }, { id: 'guest', name: 'Guest' }], messages: [{ name: '<Eve>', text: '<script>alert(1)</script>', time: '2026-11-01T10:00:00Z' }] };
  const html = waitingRoomMarkup(state, '<draft>', '', esc, () => 'A');
  assert.doesNotMatch(html, /data-action="start"/);
  assert.doesNotMatch(html, /data-action="addBot"/);
  assert.match(html, /&lt;Host>/);
  assert.match(html, /&lt;script>alert\(1\)&lt;\/script>/);
  assert.match(html, /value="&lt;draft>"/);
  assert.match(html, /Share its password separately/);
});

test('gameplay renderer keeps turn controls, cards and safe player names', () => {
  const html = gameplayMarkup(gameplayState(), [], new Set(), '', '', gameplayHelpers);
  assert.match(html, /Draw from closed deck/);
  assert.match(html, /Your hand/);
  assert.match(html, /data-action="discard" disabled/);
  assert.match(html, /&lt;Friend>/);
  assert.doesNotMatch(html, /<Friend>/);
});

test('gameplay renderer shows completed round scores and rematch controls', () => {
  const state = gameplayState();
  state.status = 'finished';
  state.result = { reason: 'last-player', winner: 'me', winnerName: 'Me', scores: [{ id: 'me', name: 'Me', penalty: 0, total: 0 }], groups: [] };
  const html = gameplayMarkup(state, [], new Set(), '', '', gameplayHelpers);
  assert.match(html, /Round results and player penalties/);
  assert.match(html, /Deal another round/);
  assert.match(html, /Me wins/);
});

test('chat panel renders private messages safely and keeps draft', () => {
  const state = { code: 'ABC', players: [{ id: 'me' }], messages: [{ name: '<Alice>', text: '<script>alert(1)</script>', time: '2026-11-01T10:00:00Z' }] };
  const html = chatPanelMarkup(state, 'hello', 'replies', false, 'connected', { esc, chatEmojis: [], chatReplies: ['Hi'] });
  assert.match(html, /&lt;Alice>/);
  assert.match(html, /&lt;script>alert\(1\)&lt;\/script>/);
  assert.doesNotMatch(html, /<script\b/i);
  assert.match(html, /value="hello"/);
  assert.match(html, /Table message history/);
});

test('information panel describes rules and room safely', () => {
  const state = { code: '<room>', players: [{ id: 'me' }], status: 'playing', round: 2, hasPassword: true };
  const html = informationPanelMarkup(state, { esc, number: String });
  assert.match(html, /&lt;room>/);
  assert.match(html, /Password protected/);
  assert.match(html, /A valid declaration/);
});

test('settings panel reflects available last deal and local preferences', () => {
  const state = { code: 'ABC' };
  const html = settingsPanelMarkup(state, false, { roomyCards: true, quietMotion: false }, 'Saved', { esc });
  assert.match(html, /data-settings-panel="lastDeal"/);
  assert.match(html, /data-preference="roomyCards"[^>]*checked/);
  assert.match(html, /Saved/);
});

test('settings holds the table tools: invite, standings, how to play, learn rummy and leave', () => {
  const html = settingsPanelMarkup({ code: 'ABC', status: 'playing' }, false, {}, '', { esc });
  for (const attr of ['data-action="invite"', 'data-settings-panel="standings"', 'data-action="rules"', 'data-action="tutorial"', 'data-action="leave"', 'data-settings-panel="information"'])
    assert.match(html, new RegExp(attr));
  assert.match(html, /During a round it counts as a drop/);
  assert.doesNotMatch(settingsPanelMarkup({ code: 'ABC', status: 'lobby' }, false, {}, '', { esc }), /counts as a drop/);
});

test('settings panel offers the full-screen toggle', () => {
  const on = settingsPanelMarkup({ code: 'ABC' }, false, { fullScreen: true }, 'Saved', { esc });
  assert.match(on, /Full screen during play/);
  assert.match(on, /<input type="checkbox" id="fullscreen-setting"[^>]*checked/);
  const off = settingsPanelMarkup({ code: 'ABC' }, false, { fullScreen: false }, 'Saved', { esc });
  assert.match(off, /id="fullscreen-setting"/);
  assert.doesNotMatch(off, /id="fullscreen-setting"[^>]*checked/);
});

test('hand panel renders empty hand without exposing opponents cards', () => {
  const state = { code: 'ABC', round: 1, hand: [], me: 'me', players: [{ id: 'me', name: 'Me' }], status: 'playing', wildRank: null };
  const html = handPanelMarkup(state, [], { esc, number: String, card: () => '', ranks: {} });
  assert.match(html, /No cards in your hand/);
  assert.match(html, /Your arranged hand/);
  assert.match(html, /Return to table/);
});

test('standings panel shows ranked players without leaking cards mid-round', () => {
  const state = { code: 'ABC', me: 'me', status: 'playing', round: 1, wildRank: null, players: [{ id: 'me', name: 'Me', total: 0 }, { id: 'other', name: '<Friend>', total: 20 }] };
  const html = standingsPanelMarkup(state, false, { esc, number: String, card: () => '', seatAvatar: () => 'A', ranks: {} });
  assert.match(html, /Cumulative table penalties/);
  assert.match(html, /&lt;Friend>/);
  assert.match(html, /only after the round ends/);
});

test('last-deal panel shows an empty state before the first completed round', () => {
  assert.match(lastDealPanelMarkup(undefined, { esc, number: String }), /No completed round is available yet/);
});

test('last-deal panel escapes names and displays server-recorded penalties', () => {
  const lastDeal = { round: 2, winner: '<Alice>', scores: [{ name: '<Bob>', penalty: 20, total: 40 }] };
  const html = lastDealPanelMarkup(lastDeal, { esc, number: String });
  assert.match(html, /&lt;Alice>/);
  assert.match(html, /&lt;Bob>/);
  assert.match(html, /Last completed round penalties/);
  assert.doesNotMatch(html, /<Bob>/);
});

test('declaration guidance disables auto-group while reconnecting', () => {
  const html = bestDeclarationPanelMarkup(false, 'reconnecting');
  assert.match(html, /data-panel-action="arrange" disabled/);
  assert.match(html, /not a guaranteed winning declaration/);
});

test('declaration retry escapes server error and preserves review action', () => {
  const html = declarationPanelMarkup('<Invalid cards>', false, 'connected', esc);
  assert.match(html, /&lt;Invalid cards>/);
  assert.match(html, /Review cards &amp; retry/);
  assert.match(html, /data-panel="bestDeclaration"/);
});

test('home renders private tables, escapes identity and exposes the membership limit', async () => {
  const { homeMarkup } = await import('../../public/ui/home.js');
  const html = homeMarkup({ name: '<script>', points: 10000 }, [{ code: '<room>', playerCount: 2, status: 'playing', yourTurn: true }], 1, 'joined', esc, String);
  assert.match(html, /&lt;script>/);
  assert.match(html, /&lt;room>/);
  assert.doesNotMatch(html, /<script>|<room>/);
  assert.match(html, /Your turn/);
  assert.match(html, /data-home-entry="create" disabled/);
  assert.match(html, /data-home-entry="join" disabled/);
  assert.match(html, /data-home-tab="joined" aria-current="page"/);
  assert.doesNotMatch(html, /₹|Entry amount|deposit|cash prize/i);
});

test('home covers waiting, watching, completed and empty memberships', async () => {
  const { homeMarkup, homeTablesMarkup } = await import('../../public/ui/home.js');
  const empty = homeMarkup({ name: 'Me', points: 10000 }, [], 3, 'points', esc, String);
  assert.match(empty, /No joined tables/);
  assert.match(empty, /data-home-entry="create" >/);
  assert.match(empty, /data-home-tab="points" aria-current="page"/);
  const html = homeTablesMarkup([{code: 'A', status: 'lobby', playerCount: 2}, {code: 'B', status: 'playing', dropped: true, playerCount: 6}, {code: 'C', status: 'finished', playerCount: 3}], esc);
  for (const label of ['Waiting for players', 'Watching', 'Round complete']) assert.ok(html.includes(label));
});

test('profile avatars use a strict local asset allowlist', async () => {
  const { avatarSource } = await import('../../public/ui/avatars.js');
  for (const bad of [null, 0, 6, '2', '../other', '<img>', 1.1]) assert.equal(avatarSource(bad), null);
  assert.equal(avatarSource(3), '/assets/figma/avatar-3.svg');
  const profile = {name: 'Me', username: 'me', avatar: 3, points:10000, wins:0, roundsPlayed:0, history:[], historyTotal:0};
  const sheet = avatarSheetMarkup(profile);
  assert.match(sheet, /value="3" checked/); assert.match(sheet, /class="avatar-preview" src="\/assets\/figma\/avatar-3.svg"/);
  assert.match(sheet, /Update avatar/); assert.equal((sheet.match(/type="radio"/g) || []).length, 5);
  assert.match(avatarSheetMarkup(profile, 5), /value="5" checked/);
  assert.match(avatarSheetMarkup({ ...profile, avatar: '<x>' }), /value="1" checked/);
  assert.match(profileMarkup(profile, 0, esc, String), /class="profile-portrait" src="\/assets\/figma\/avatar-3.svg"/);
  const html = profileMarkup(profile, 0, esc, String, 'all', 'history');
  assert.match(html, /0–0 of 0/);
  assert.match(html, /No activity in this category/);
});

test('profile history escapes saved match details and keeps filtered pagination', () => {
  const html = profileMarkup({name:'Me',username:'me',points:10100,wins:1,roundsPlayed:2,historyFilter:'win',historyTotal:21,history:[{type:'win',round:2,room:'<room>',time:0,amount:100,balance:10100,opponents:1,match:{winner:'<winner>',penalty:0,totalPenalty:20,reason:'last-player'}}]}, 20, esc, String, 'win', 'history');
  assert.match(html, /&lt;winner>/);
  assert.match(html, /&lt;room>/);
  assert.doesNotMatch(html, /<winner>|<room>/);
  assert.match(html, /Last player standing/);
  assert.match(html, /data-history-filter="win" aria-current="page"/);
  assert.match(html, /21–21 of 21/);
});

test('username page escapes current handle and requires a fresh current password', async () => {
  const { accountPageMarkup } = await import('../../public/ui/account-pages.js');
  const html = accountPageMarkup('username', { username:'<bad>' }, esc);
  assert.match(html, /&lt;bad>/); assert.doesNotMatch(html, /<bad>/);
  assert.match(html, /type="password" autocomplete="current-password"/);
  assert.doesNotMatch(html, /name="currentPassword"[^>]*value=/);
  assert.match(html, /Save username/);
});

test('suggestion and receipt views escape draft/result text and expose actual server receipt', async () => {
  const { accountPageMarkup } = await import('../../public/ui/account-pages.js');
  const form = accountPageMarkup('feedback', {draft:{message:'<script>',category:'idea'},lastId:'receipt'}, esc);
  assert.match(form, /&lt;script>/); assert.match(form, /maxlength="1000"/); assert.match(form, /View last submission/);
  const html = accountPageMarkup('feedback-receipt', {receipt:{id:'abc',message:'<script>alert(1)</script>',category:'idea',time:0}}, esc);
  assert.match(html, /Reference/); assert.match(html, /Your suggestion is saved/);
  assert.doesNotMatch(html, /<script\b/); assert.match(html, /for the host to review/);
  assert.match(html, /We heard you!/); assert.match(html, /data-feedback-new>Send another suggestion</); assert.match(html, /data-account-home>Go to home</);
  assert.match(form, /We’d love to hear from you!/); assert.match(form, /placeholder="Write your message here"/); assert.match(form, /Submit suggestion/);
});

test('gameplay guidance exposes selection recovery and blocks the just-picked open card', () => {
  const state=gameplayState(); state.phase='discard'; state.drawnOpen='c0';
  const blocked=gameplayMarkup(state,[],new Set(['c0']),'','',gameplayHelpers);
  assert.match(blocked,/Choose a different discard/);
  assert.match(blocked,/data-action="discard" disabled/);
  assert.match(blocked,/data-action="declare" disabled/);
  const ready=gameplayMarkup(state,[],new Set(['c1']),'','',gameplayHelpers);
  assert.match(ready,/data-action="discard" >/);
  assert.match(ready,/2 of hearts/);
  assert.match(ready,/Seconds remaining in your turn/);
  state.turn='friend'; state.players[1].name='<script>alert(1)</script>';
  const waiting=gameplayMarkup(state,[],new Set(),'','',gameplayHelpers);
  assert.match(waiting,/&lt;script>alert/); assert.doesNotMatch(waiting,/<script\b/);
});

test('joined table filters prioritize turns while preserving stable table numbers',async()=>{
  const {homeTablesMarkup,homeAttentionMarkup}=await import('../../public/ui/home.js');
  const tables=[{code:'WAIT',status:'lobby',playerCount:2},{code:'PLAY',status:'playing',yourTurn:true,playerCount:3}];
  const all=homeTablesMarkup(tables,esc);assert.ok(all.indexOf('Table 2')<all.indexOf('Table 1'));
  const waiting=homeTablesMarkup(tables,esc,'lobby');assert.match(waiting,/WAIT/);assert.doesNotMatch(waiting,/PLAY/);
  assert.match(homeTablesMarkup(tables,esc,'finished'),/No tables match/);
  assert.match(homeAttentionMarkup(tables,esc),/data-attention-table="PLAY"/);
});

test('round results show own settled outcome and guard next-round actions',async()=>{
  const {roundResultsMarkup}=await import('../../public/ui/round-results.js');
  const state=gameplayState();state.result={winner:'me',winnerName:'<Winner>',reason:'last-player',groups:[],scores:[{id:'me',name:'Me',penalty:0,total:30}],pointsAward:{winner:'me',eligible:true,amount:100}};
  assert.equal(roundResultsMarkup(state,gameplayHelpers),'');
  state.status='finished';const html=roundResultsMarkup(state,gameplayHelpers);
  assert.match(html,/Your round penalty/);assert.match(html,/Play points won<\/span><strong>\+100/);assert.match(html,/&lt;Winner>/);assert.doesNotMatch(html,/<Winner>/);
  state.players=[state.players[0]];assert.match(roundResultsMarkup(state,gameplayHelpers),/data-action="start" disabled/);
  state.host='other';assert.doesNotMatch(roundResultsMarkup(state,gameplayHelpers),/data-action="start"/);
});

test('round results explain credited, practice and bot-won play points plainly',async()=>{
  const {roundResultsMarkup,pointsLine}=await import('../../public/ui/round-results.js');
  const state=gameplayState();state.status='finished';
  const finish=(winner,award)=>{state.result={winner,winnerName:winner==='me'?'Me':'<Bot>',reason:'last-player',groups:[],scores:[{id:'me',name:'Me',penalty:0,total:30}],pointsAward:award};return roundResultsMarkup(state,gameplayHelpers);};
  let html=finish('me',{winner:'me',eligible:true,amount:100});
  assert.match(html,/data-points-award="credited"/);assert.match(html,/Me collects \+100 play points: each player pays their round penalty\./);assert.doesNotMatch(html,/data-points-unchanged/);
  html=finish('me',{winner:'me',eligible:false,amount:0});
  assert.match(html,/data-points-award="practice"/);assert.match(html,/Practice round: no play points/);assert.match(html,/Your play points<\/span><strong>No change/);
  assert.doesNotMatch(html,/data-points-delta/);
  state.players=[...state.players,{id:'bot-1',name:'<Bot>',bot:true}];
  html=finish('bot-1',{winner:'bot-1',eligible:true,amount:0});
  assert.match(html,/data-points-award="none"/);assert.match(html,/a practice bot won/);assert.doesNotMatch(html,/<Bot>/);
  state.players=state.players.filter(p=>p.id!=='bot-1');html=finish('bot-1',{winner:'bot-1',eligible:true,amount:0});
  assert.match(html,/a practice bot won/,'still explained after the host removes the winning bot');
  html=finish('other',{winner:'other',eligible:true,amount:100});
  assert.match(html,/&lt;Bot> collects \+100/);assert.match(html,/Your play points<\/span><strong>No change/);
  html=finish('other',{winner:'other',eligible:true,amount:45,pointValue:3,deltas:{me:-45,other:45}});
  assert.match(html,/collects \+45 play points: each player pays their round penalty × 3\./);
  assert.match(html,/data-points-delta="loss"><span>Play points paid<\/span><strong>−45/);
  state.result.pointsAward=undefined;assert.equal(pointsLine(state,esc,String),'');
});

test('balance figures carry patch hooks on home, profile and table header',async()=>{
  const {homeMarkup}=await import('../../public/ui/home.js');
  assert.match(homeMarkup({name:'Me',points:10100},[],3,'points',esc,String),/<span data-account-figure="points">10100<\/span><small class="visually-hidden">play points/);
  const profile=profileMarkup({name:'Me',username:'me',points:10100,wins:1,roundsPlayed:2,history:[],historyTotal:0},0,esc,String);
  for(const [figure,value] of [['points','10100'],['wins','1'],['roundsPlayed','2'],['earned','100']]) assert.match(profile,new RegExp(`data-account-figure="${figure}">${value}<`));
  const state=gameplayState();state.account={points:10100};
  assert.match(gameplayMarkup(state,[],new Set(),'','',gameplayHelpers),/data-account-figure="points" data-figure-suffix=" pts">10100 pts</);
});

test('tutorial topics cover all steps and practice feedback stays independent of live cards', async () => {
  const {tutorialTopicsMarkup,tutorialPracticeMarkup}=await import('../../public/ui/tutorial.js');
  const {tutorialSteps,tutorialQuestions}=await import('../../public/tutorial.js');
  assert.equal(tutorialQuestions.length,tutorialSteps.length);
  for (let i=0;i<tutorialSteps.length;i++) {
    const topics=tutorialTopicsMarkup(i,esc);
    assert.equal((topics.match(/aria-current="step"/g)||[]).length,1);
    assert.match(topics,new RegExp(`data-tutorial-topic="${i}" aria-current="step"`));
    assert.match(tutorialPracticeMarkup(i,undefined,esc),/Choose an answer/);
    assert.match(tutorialPracticeMarkup(i,tutorialQuestions[i].correct,esc),/Correct\./);
    assert.match(tutorialPracticeMarkup(i,1-tutorialQuestions[i].correct,esc),/Try another answer/);
    assert.doesNotMatch(tutorialPracticeMarkup(i,0,esc),/data-card=|data-action=|data-panel-action=/);
  }
});

test('declaration recovery follows turn, drop and round transitions without validating groups',async()=>{
  const {declarationStatus}=await import('../../public/ui/panels/declaration.js');
  const state={status:'playing',phase:'draw',me:'me',turn:'me',hand:Array.from({length:13},(_,i)=>({id:`c${i}`,rank:2,suit:'H'})),players:[{id:'me',name:'Me'},{id:'other',name:'<Friend>'}]};
  assert.match(declarationStatus(state),/Draw one card/);
  state.phase='discard';state.hand.push({id:'drawn',rank:3,suit:'S'});state.drawnOpen='drawn';
  assert.match(declarationStatus(state,new Set(['drawn'])),/different discard/);
  assert.match(declarationStatus(state,new Set(['c0'])),/Selected:/);
  state.turn='other';assert.match(declarationStatus(state),/another player/);
  state.players[0].dropped=true;assert.match(declarationStatus(state),/watching/);
  state.status='finished';assert.match(declarationStatus(state),/not active/);
  assert.match(declarationStatus(state,new Set(),false,'reconnecting'),/fresh snapshot/);
  assert.match(declarationStatus(state,new Set(),true),/confirm/);
  assert.match(bestDeclarationPanelMarkup(false,'connected',state),/data-panel-action="arrange" disabled/);
  const html=declarationPanelMarkup('<bad>',false,'connected',esc,state);
  assert.doesNotMatch(html,/Your turn is still active/);assert.match(html,/&lt;bad>/);assert.match(html,/data-declaration-review/);
});
