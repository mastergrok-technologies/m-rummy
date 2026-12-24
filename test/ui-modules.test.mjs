import { lastDealPanelMarkup } from '../public/ui/panels/last-deal.js';
import { bestDeclarationPanelMarkup, declarationPanelMarkup } from '../public/ui/panels/declaration.js';
import { handPanelMarkup } from '../public/ui/panels/hand.js';
import { standingsPanelMarkup } from '../public/ui/panels/standings.js';
import { chatPanelMarkup } from '../public/ui/panels/chat.js';
import { informationPanelMarkup } from '../public/ui/panels/information.js';
import { settingsPanelMarkup } from '../public/ui/panels/settings.js';
import { gameplayMarkup } from '../public/ui/gameplay.js';
import { waitingRoomMarkup } from '../public/ui/waiting-room.js';
import { profileMarkup, avatarSheetMarkup, passbookDay } from '../public/ui/profile.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountFormMarkup } from '../public/ui/account.js';
import { joinedTablesMarkup, tablePickerMarkup } from '../public/ui/tables.js';
import { shouldOffer, seatVoiceState, voiceBarMarkup } from '../public/ui/voice.js';

const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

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


const gameplayHelpers = {
  esc,
  number: String,
  card: c => `<span class="card">${c?.id || ''}</span>`,
  seatAvatar: () => 'A',
  turnText: () => 'Your turn',
  ranks: { 5: '5' }
};
const gameplayState = () => ({
  status: 'playing', phase: 'draw', me: 'me', host: 'me', turn: 'me', code: 'ABC123', round: 1,
  hand: Array.from({ length: 13 }, (_, i) => ({ id: `c${i}`, rank: i + 1, suit: 'H' })),
  players: [{ id: 'me', name: 'Me', total: 0, turns: 0, count: 13 }, { id: 'friend', name: '<Friend>', total: 5, count: 13 }],
  indicator: { id: 'joker', rank: 5, suit: 'C' }, wildRank: 5, stockCount: 70,
  topDiscard: { id: 'discard', rank: 7, suit: 'S' }, messages: [], activity: [], history: []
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
  assert.match(html, /Between rounds only/);
  assert.doesNotMatch(settingsPanelMarkup({ code: 'ABC', status: 'lobby' }, false, {}, '', { esc }), /Between rounds only/);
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
  const { homeMarkup } = await import('../public/ui/home.js');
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
  const { homeMarkup, homeTablesMarkup } = await import('../public/ui/home.js');
  const empty = homeMarkup({ name: 'Me', points: 10000 }, [], 3, 'points', esc, String);
  assert.match(empty, /No joined tables/);
  assert.match(empty, /data-home-entry="create" >/);
  assert.match(empty, /data-home-tab="points" aria-current="page"/);
  const html = homeTablesMarkup([{code: 'A', status: 'lobby', playerCount: 2}, {code: 'B', status: 'playing', dropped: true, playerCount: 6}, {code: 'C', status: 'finished', playerCount: 3}], esc);
  for (const label of ['Waiting for players', 'Watching', 'Round complete']) assert.ok(html.includes(label));
});

test('profile avatars use a strict local asset allowlist', async () => {
  const { avatarSource } = await import('../public/ui/avatars.js');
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
  const { accountPageMarkup } = await import('../public/ui/account-pages.js');
  const html = accountPageMarkup('username', { username:'<bad>' }, esc);
  assert.match(html, /&lt;bad>/); assert.doesNotMatch(html, /<bad>/);
  assert.match(html, /type="password" autocomplete="current-password"/);
  assert.doesNotMatch(html, /name="currentPassword"[^>]*value=/);
  assert.match(html, /Save username/);
});

test('suggestion and receipt views escape draft/result text and expose actual server receipt', async () => {
  const { accountPageMarkup } = await import('../public/ui/account-pages.js');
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
  const {homeTablesMarkup,homeAttentionMarkup}=await import('../public/ui/home.js');
  const tables=[{code:'WAIT',status:'lobby',playerCount:2},{code:'PLAY',status:'playing',yourTurn:true,playerCount:3}];
  const all=homeTablesMarkup(tables,esc);assert.ok(all.indexOf('Table 2')<all.indexOf('Table 1'));
  const waiting=homeTablesMarkup(tables,esc,'lobby');assert.match(waiting,/WAIT/);assert.doesNotMatch(waiting,/PLAY/);
  assert.match(homeTablesMarkup(tables,esc,'finished'),/No tables match/);
  assert.match(homeAttentionMarkup(tables,esc),/data-attention-table="PLAY"/);
});

test('round results show own settled outcome and guard next-round actions',async()=>{
  const {roundResultsMarkup}=await import('../public/ui/round-results.js');
  const state=gameplayState();state.result={winner:'me',winnerName:'<Winner>',reason:'last-player',groups:[],scores:[{id:'me',name:'Me',penalty:0,total:30}],pointsAward:{winner:'me',eligible:true,amount:100}};
  assert.equal(roundResultsMarkup(state,gameplayHelpers),'');
  state.status='finished';const html=roundResultsMarkup(state,gameplayHelpers);
  assert.match(html,/Your round penalty/);assert.match(html,/Play points won<\/span><strong>\+100/);assert.match(html,/&lt;Winner>/);assert.doesNotMatch(html,/<Winner>/);
  state.players=[state.players[0]];assert.match(roundResultsMarkup(state,gameplayHelpers),/data-action="start" disabled/);
  state.host='other';assert.doesNotMatch(roundResultsMarkup(state,gameplayHelpers),/data-action="start"/);
});

test('round results explain credited, practice and bot-won play points plainly',async()=>{
  const {roundResultsMarkup,pointsLine}=await import('../public/ui/round-results.js');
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
  const {homeMarkup}=await import('../public/ui/home.js');
  assert.match(homeMarkup({name:'Me',points:10100},[],3,'points',esc,String),/<span data-account-figure="points">10100<\/span><small class="visually-hidden">play points/);
  const profile=profileMarkup({name:'Me',username:'me',points:10100,wins:1,roundsPlayed:2,history:[],historyTotal:0},0,esc,String);
  for(const [figure,value] of [['points','10100'],['wins','1'],['roundsPlayed','2'],['earned','100']]) assert.match(profile,new RegExp(`data-account-figure="${figure}">${value}<`));
  const state=gameplayState();state.account={points:10100};
  assert.match(gameplayMarkup(state,[],new Set(),'','',gameplayHelpers),/data-account-figure="points" data-figure-suffix=" pts">10100 pts</);
});

test('tutorial topics cover all steps and practice feedback stays independent of live cards', async () => {
  const {tutorialTopicsMarkup,tutorialPracticeMarkup}=await import('../public/ui/tutorial.js');
  const {tutorialSteps,tutorialQuestions}=await import('../public/tutorial.js');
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
  const {declarationStatus}=await import('../public/ui/panels/declaration.js');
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

test('last-deal browsing exposes only recorded history and keeps historical totals explicit',()=>{
  const history=[{round:3,winner:'<Alice>',scores:[{name:'Same',penalty:0,total:80},{name:'Same',penalty:20,total:40}]},{round:2,winner:'Bob',scores:[{name:'Bob',penalty:0,total:20}]}];
  const html=lastDealPanelMarkup(history[1],{esc,number:String},history);
  assert.match(html,/value="2" selected/);assert.match(html,/1 newer completed round is available/);
  assert.match(html,/id="last-deal-older" data-deal-round="" disabled/);
  assert.match(html,/id="last-deal-newer" data-deal-round="3"/);
  assert.match(html,/Totals reflect that point in time/);assert.doesNotMatch(html,/data-card|You<|winner-row/);
  const latest=lastDealPanelMarkup(history[0],{esc,number:String},history);
  assert.match(latest,/&lt;Alice>/);assert.match(latest,/id="last-deal-newer" data-deal-round="" disabled/);
  assert.match(latest,/Showing the latest completed round/);
});

test('account forms expose keyboard tabs and password controls without rendering secrets',async()=>{
  const {accountValidation}=await import('../public/ui/account.js');
  const register=accountFormMarkup(true),login=accountFormMarkup(false);
  assert.match(register,/id="account-register-tab"[^>]*tabindex="0"/);
  assert.match(login,/id="account-login-tab"[^>]*tabindex="0"/);
  assert.match(register,/role="tabpanel" aria-labelledby="account-register-tab"/);
  assert.match(register,/data-password-toggle="account-confirm"/);
  assert.doesNotMatch(login,/account-confirm|Passwords match/);
  assert.match(login,/id="auth-error"[^>]*role="alert"/);
  assert.equal(accountValidation({password:'long-secret-123',confirmPassword:'long-secret-123'},true),null);
  assert.equal(accountValidation({password:'long-secret-123',confirmPassword:'different-123'},true).field,'account-confirm');
  assert.equal(accountValidation({password:'🂡'.repeat(33)},false).field,'account-password');
  assert.equal(accountValidation({password:'a'.repeat(128)},false),null);
});

test('invite codes accept same-site links and reject unrelated or malformed URLs',async()=>{
  const {inviteCode}=await import('../public/ui/invite.js');
  const origin='https://rummy.example';
  assert.equal(inviteCode(' abcdef123456 ',origin),'ABCDEF123456');
  assert.equal(inviteCode(`${origin}/?room=abcdef123456&password=ignored`,origin),'ABCDEF123456');
  for(const value of ['', 'short','abcdef12345g','https://other.example/?room=abcdef123456',`${origin}/other?room=abcdef123456`,'javascript:alert(1)','https://user:secret@rummy.example/?room=abcdef123456','//rummy.example/?room=abcdef123456']) assert.equal(inviteCode(value,origin),'',value);
});

test('table setup and invite summaries disclose access without revealing passwords',async()=>{
  const {setupSummary,inviteMarkup}=await import('../public/ui/table-flows.js');
  assert.match(setupSummary(true),/separately/);assert.match(setupSummary(false),/Anyone with the link/);
  const html=inviteMarkup({code:'ABCDEF123456',players:[],hasPassword:true},'https://rummy.test',esc);
  assert.match(html,/id="invite-code-value" readonly value="ABCDEF123456"/);
  assert.match(html,/https:\/\/rummy.test\/\?room=ABCDEF123456/);assert.doesNotMatch(html,/password=/);
  assert.match(inviteMarkup({code:'<bad>'},'https://rummy.test',esc),/&lt;bad>/);
});

test('confirmation snapshots reject changed turns and penalties but tolerate chat updates',async()=>{
  const {confirmationIntent,confirmationProblem,confirmationDetails}=await import('../public/ui/table-flows.js');
  const state={code:'ABCDEF123456',round:1,status:'playing',me:'me',turn:'me',phase:'discard',deadline:1234,hand:[{id:'a',rank:3,suit:'S'}],players:[{id:'me',turns:0}]};
  const declare=confirmationIntent(state,'declare','a');assert.equal(confirmationProblem(declare,state),'');
  assert.equal(confirmationProblem(declare,{...state,version:99,messages:[{text:'new'}]}),'');
  for(const patch of [{deadline:5555},{turn:'other'},{round:2},{hand:[]},{drawnOpen:'a'},{status:'finished'},{code:'BBBBBB123456'}])assert.notEqual(confirmationProblem(declare,{...state,...patch}),'');
  const drawing={...state,phase:'draw'},drop=confirmationIntent(drawing,'drop');assert.equal(confirmationProblem(drop,drawing),'');
  assert.notEqual(confirmationProblem(drop,{...drawing,players:[{id:'me',turns:1}]}),'');
  assert.notEqual(confirmationProblem(drop,state),'');
  const lobby={...state,status:'lobby'},leave=confirmationIntent(lobby,'leave');assert.equal(confirmationProblem(leave,lobby),'');assert.notEqual(confirmationProblem(leave,state),'');
  assert.match(confirmationDetails(drawing,'drop',null,esc),/20 penalty points/);assert.match(confirmationDetails(lobby,'leave',null,esc),/other joined tables remain/);
});

test('private hand filters count jokers and preserve physical groups without exposing other hands',async()=>{
  const {handMatchesFilter}=await import('../public/ui/panels/hand.js');
  const state={code:'ABCDEF123456',round:1,status:'playing',me:'me',wildRank:5,players:[{id:'me'},{id:'other',hand:[{id:'secret',rank:7,suit:'C'}]}],hand:[{id:'a',rank:5,suit:'H'},{id:'b',rank:0,suit:'J'},{id:'c',rank:2,suit:'S'}]};
  const groups=[{title:'Saved group',ids:['a','c','stale']}],original=structuredClone(groups);
  const helpers={esc,number:String,ranks:{5:'5'},card:card=>`<i data-face="${card.id}"></i>`};
  assert.equal(handMatchesFilter(state.hand[0],'jokers',5),true);assert.equal(handMatchesFilter(state.hand[1],'jokers',5),true);assert.equal(handMatchesFilter(state.hand[2],'jokers',5),false);
  const html=handPanelMarkup(state,groups,helpers,'jokers');
  assert.match(html,/Showing 2 of 3 cards/);assert.match(html,/data-face="a"/);assert.match(html,/data-face="b"/);assert.doesNotMatch(html,/data-face="c"|secret|stale/);assert.deepEqual(groups,original);
  assert.match(handPanelMarkup(state,groups,helpers,'D'),/No cards match this filter/);
  assert.match(handPanelMarkup(state,groups,helpers,'unknown'),/Showing 3 of 3 cards/);
});

test('information topics explain server-supported joker and drop choices without private cards',()=>{
  const state={code:'<room>',round:1,status:'playing',players:[{id:'me'}],hasPassword:true,hand:[{id:'private-card'}]};
  const html=informationPanelMarkup(state,{esc,number:String});
  assert.match(html,/data-info-topic="info-jokers-title"/);assert.match(html,/Discard before dropping/);assert.match(html,/printed cut joker makes aces wild/);assert.doesNotMatch(html,/private-card|<room>/);
});

test('offline recovery preserves only a valid room code and never an arbitrary destination',async()=>{
  const {recoveryPath}=await import('../public/offline.js');
  assert.equal(recoveryPath('?room=abcdef123456&next=https://evil.test&password=secret'),'/?room=ABCDEF123456');
  for(const search of ['', '?room=invalid','?next=https://evil.test','?room=%3Cscript%3E'])assert.equal(recoveryPath(search),'/');
});

test('offline service worker caches recovery assets but never API responses or hands',async()=>{
  const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
  const handlers={},added=[],matched=[];
  runInNewContext(await readFile(new URL('../public/sw.js',import.meta.url),'utf8'),{URL,self:{location:{origin:'https://rummy.test'},addEventListener:(name,callback)=>{handlers[name]=callback;}},caches:{open:async()=>({addAll:async paths=>added.push(...paths)}),match:async path=>{matched.push(path);return 'offline';}},fetch:async()=>{throw new Error('offline');}});
  let ready;handlers.install({waitUntil:promise=>{ready=promise;}});await ready;
  assert.deepEqual(added,['/offline.html','/offline.js','/style.css','/design-system.css']);
  let response;handlers.fetch({request:{method:'GET',mode:'navigate',url:'https://rummy.test/?room=ABCDEF123456'},respondWith:promise=>{response=promise;}});assert.equal(await response,'offline');
  for(const [method,url] of [['GET','https://rummy.test/api/tables'],['POST','https://rummy.test/api/action'],['GET','https://other.test/offline.js']])handlers.fetch({request:{method,mode:'cors',url},respondWith:()=>{assert.fail('Non-recovery request must use the network');}});
  assert.deepEqual(matched,['/offline.html']);
});

test('shared design text and action tokens meet normal-text contrast requirements',async()=>{
  const {readFile}=await import('node:fs/promises');
  const css=await readFile(new URL('../public/design-system.css',import.meta.url),'utf8');
  const tokens=Object.fromEntries([...css.matchAll(/(--ui-[a-z-]+):\s*(#[0-9a-f]{6});/g)].map(match=>[match[1],match[2]]));
  const luminance=hex=>{const rgb=hex.slice(1).match(/../g).map(value=>parseInt(value,16)/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;};
  const contrast=(a,b)=>{const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (values[0]+.05)/(values[1]+.05);};
  for(const [fg,bg] of [['--ui-text','--ui-surface'],['--ui-muted','--ui-surface'],['--ui-muted','--ui-surface-soft'],['--ui-on-primary','--ui-primary'],['--ui-danger','--ui-danger-soft'],['--ui-disabled-text','--ui-disabled']])assert.ok(contrast(tokens[fg],tokens[bg])>=4.5,`${fg} on ${bg}`);
  assert.ok(contrast(tokens['--ui-focus'],tokens['--ui-surface'])>=3);
});

test('main and offline entry points load the shared design after screen geometry',async()=>{
  const {readFile}=await import('node:fs/promises');
  for(const page of ['index.html','offline.html']){
    const html=await readFile(new URL(`../public/${page}`,import.meta.url),'utf8');
    assert.ok(html.indexOf('href="/design-system.css"')>html.indexOf('href="/style.css"'));
  }
  const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(html,/class="skip-link" href="#app"/);assert.match(html,/<main id="app" tabindex="-1"/);
});

test('hand toolbar shows Sort and Arrange, and Group only with two or more selected', () => {
  for (const picked of [[], ['c0']]) {
    const html = gameplayMarkup(gameplayState(), [], new Set(picked), '', '', gameplayHelpers);
    assert.match(html, /data-action="sort"/);
    assert.match(html, /<button type="button" class="text-button arrange-button" data-action="arrange" >[^]*Arrange<\/button>/);
    for (const action of ['group', 'undo-arrangement', 'clear-selection']) assert.doesNotMatch(html, new RegExp(`data-action="${action}"`));
  }
  assert.match(gameplayMarkup({ ...gameplayState(), status: 'lobby' }, [], new Set(), '', '', gameplayHelpers), /data-action="arrange" disabled/);
  const two = gameplayMarkup(gameplayState(), [], new Set(['c0', 'c1']), '', '', gameplayHelpers);
  assert.match(two, /data-action="group"/);
});

test('hand groups carry drop targets and a trailing new-group zone', () => {
  const html = gameplayMarkup(gameplayState(), [{ ids: ['c0', 'c1'], title: 'Mine' }, { ids: ['c2'] }], new Set(), '', '', gameplayHelpers);
  assert.match(html, /class="hand-group" data-group="0"/);
  assert.match(html, /class="hand-group" data-group="1"/);
  assert.match(html, /class="hand-group" data-group="loose"/);
  assert.match(html, /<div class="new-group-zone" data-group="new" aria-hidden="true">/);
  assert.ok(html.indexOf('data-group="loose"') < html.indexOf('data-group="new"'));
  const empty = gameplayState(); empty.hand = [];
  assert.doesNotMatch(gameplayMarkup(empty, [], new Set(), '', '', gameplayHelpers), /data-group=/);
});

test('table header shows table, round and points without currency', () => {
  const state = gameplayState(); state.code = 'ABC123'; state.round = 3; state.account = { points: 12100 };
  const html = gameplayMarkup(state, [], new Set(), '', '', gameplayHelpers);
  const header = html.match(/<div class="table-header-info"[\s\S]*?<\/div>/)?.[0] || '';
  assert.match(header, /Table ABC/);
  assert.match(header, /Round 3/);
  assert.match(header, /12100 pts/);
  assert.doesNotMatch(html, /₹/);
  delete state.account;
  assert.doesNotMatch(gameplayMarkup(state, [], new Set(), '', '', gameplayHelpers).match(/<div class="table-header-info"[\s\S]*?<\/div>/)[0], /pts/);
});

test('show zone is enabled only on your turn after drawing with one card selected', () => {
  const zone = html => html.match(/<button[^>]*class="show-zone"[^>]*>/)?.[0] || '';
  const drawn = () => { const s = gameplayState(); s.phase = 'discard'; s.hand = [...s.hand, { id: 'c13', rank: 2, suit: 'S' }]; return s; };
  const ready = zone(gameplayMarkup(drawn(), [], new Set(['c13']), '', '', gameplayHelpers));
  assert.match(ready, /data-action="show"/);
  assert.doesNotMatch(ready, /aria-disabled/);
  const before = zone(gameplayMarkup(gameplayState(), [], new Set(['c1']), '', '', gameplayHelpers));
  const many = zone(gameplayMarkup(drawn(), [], new Set(['c1', 'c2']), '', '', gameplayHelpers));
  const other = drawn(); other.turn = 'friend';
  const waiting = zone(gameplayMarkup(other, [], new Set(['c1']), '', '', gameplayHelpers));
  for (const html of [before, many, waiting]) {
    assert.match(html, /data-action="show"/);
    assert.match(html, /aria-disabled="true"/);
    assert.match(html, /title="[^"]+"/);
  }
});

test('the control bar is yours: table switcher slot, your ring and scores, then Drop, Discard and Declare', () => {
  const state = gameplayState();
  state.players[0].penalty = 0; state.players[0].total = 98; state.players[1].presence = 'away';
  state.players.push({ id: 'drop', name: 'Dropper', total: 40, penalty: 20, count: 0, dropped: true });
  const html = gameplayMarkup(state, [], new Set(), '', '', gameplayHelpers);
  const bar = html.match(/<section class="control-bar"[\s\S]*?<\/section>/)?.[0] || '';
  assert.match(bar, /^<section class="control-bar"[^>]*><div id="table-switcher" class="bar-tables"><\/div>/);
  // Only you: opponents' Current/Total left the bottom bar.
  assert.equal((bar.match(/data-player-seat="/g) || []).length, 1);
  assert.match(bar, /class="player-pill self[^"]*" data-player-seat="me"/);
  assert.match(bar, /<span class="timer-ring" data-timer="me"/);
  assert.match(bar, /Current : 0<\/span><span>Total : 98/);
  for (const action of ['drop', 'discard', 'declare']) assert.match(bar, new RegExp(`data-action="${action}"`));
  assert.match(bar, /data-action="discard" disabled/);
  assert.doesNotMatch(html, /class="player-pills"/);
  assert.doesNotMatch(bar, /₹/);
  // The hand footer no longer repeats the play buttons during play.
  assert.equal((html.match(/data-action="drop"/g) || []).length, 1);
  const wrong = gameplayMarkup(state, [], new Set(), '', '', { ...gameplayHelpers, wrongDeclare: 'me' });
  assert.match(wrong.match(/<section class="control-bar"[\s\S]*?<\/section>/)[0], /Wrong declare/);
});

test('opponent seats carry their turn ring, round score and status bubble during play only', () => {
  const state = gameplayState();
  state.players[1].presence = 'away';
  state.players.push({ id: 'drop', name: 'Dropper', total: 40, penalty: 20, count: 0, dropped: true });
  const html = gameplayMarkup(state, [], new Set(), '', '', gameplayHelpers);
  const seat = id => html.match(new RegExp(`<div data-player-seat="${id}"[\\s\\S]*?<span class="player-presence"`))[0];
  assert.match(seat('friend'), /<span class="timer-ring" data-timer="friend"><\/span>/);
  assert.match(seat('friend'), /<span class="pill-bubble">Player away<\/span>/);
  assert.match(seat('drop'), /Current : 20/);
  assert.doesNotMatch(seat('drop'), /pill-bubble/);
  const finished = { ...gameplayState(), status: 'finished', result: { reason: 'last-player', winner: 'me', winnerName: 'Me', scores: [{ id: 'me', name: 'Me', penalty: 0, total: 0 }], groups: [] } };
  const after = gameplayMarkup(finished, [], new Set(), '', '', gameplayHelpers);
  assert.doesNotMatch(after, /control-bar|data-timer=|seat-current/);
  // After the round the play buttons stay in the hand footer.
  assert.match(after, /<div class="hand-footer">[\s\S]*data-action="drop"/);
});

test('opponent seats carry name plates and no invented dealer badge', () => {
  const html = gameplayMarkup(gameplayState(), [], new Set(), '', '', gameplayHelpers);
  assert.match(html, /<div data-player-seat="friend"[^>]*>[\s\S]*?<div class="seat-plate"><strong>&lt;Friend><\/strong><span class="seat-score" aria-label="[^"]*">5 Pts/);
  assert.doesNotMatch(html, /dealer-badge/);
});

test('voice bar renders join, in-call and failure states without unescaped input', () => {
  assert.equal(voiceBarMarkup({ enabled: false }, esc), '');
  const join = voiceBarMarkup({ enabled: true, inCall: false, joining: false }, esc);
  assert.match(join, /data-voice="join"/);
  assert.match(join, /Join voice/);
  const joining = voiceBarMarkup({ enabled: true, inCall: false, joining: true }, esc);
  assert.match(joining, /disabled/);
  assert.match(joining, /Connecting…/);
  const inCall = voiceBarMarkup({ enabled: true, inCall: true, muted: true, members: 3, talking: 1, failed: 1 }, esc);
  assert.match(inCall, /aria-pressed="true"/);
  assert.match(inCall, /Unmute/);
  assert.match(inCall, /3 in call · 1 talking/);
  assert.match(inCall, /1 can't connect/);
  assert.match(inCall, /data-voice="leave"/);
  const hostile = voiceBarMarkup({ enabled: true, inCall: true, members: '<img src=x>', talking: 0, failed: 0 }, esc);
  assert.doesNotMatch(hostile, /<img/);
  assert.doesNotMatch(hostile, /voice-warning/);
});

test('voice bar keeps Mute and Leave when voice is switched off mid-call', () => {
  const inCall = voiceBarMarkup({ enabled: false, inCall: true, muted: false, members: 2, talking: 0, failed: 0 }, esc);
  assert.match(inCall, /data-voice="mute"/);
  assert.match(inCall, /data-voice="leave"/);
  assert.match(inCall, /2 in call/);
  assert.equal(voiceBarMarkup({ enabled: false, inCall: false, joining: false }, esc), '');
  assert.equal(voiceBarMarkup({ enabled: false, inCall: false, joining: true }, esc), '');
});

test('offer role and seat voice state are deterministic', () => {
  assert.equal(shouldOffer('a', 'b'), true);
  assert.equal(shouldOffer('b', 'a'), false);
  assert.equal(seatVoiceState(['x'], ['x'], ['x'], 'x'), 'muted');
  assert.equal(seatVoiceState(new Set(['x']), new Set(), new Set(['x']), 'x'), 'talking');
  assert.equal(seatVoiceState(['x'], [], [], 'x'), 'in');
  assert.equal(seatVoiceState(['x'], [], [], 'y'), '');
});

test('home cards show seats, status, clock hook and a Play or Open action',async()=>{
  const {homeTablesMarkup}=await import('../public/ui/home.js');
  const html=homeTablesMarkup([{code:'<a"b>',status:'playing',yourTurn:true,playerCount:5},{code:'LOBBY',status:'lobby',playerCount:2},{code:'DROP',status:'playing',dropped:true,playerCount:9}],esc);
  const cards=html.split('<article').slice(1);
  assert.equal(cards.length,3);
  assert.match(cards[0],/home-table-urgent/);assert.match(cards[0],/>Play<\/button>/);assert.match(cards[0],/5\/6/);
  assert.equal((cards[0].match(/class="occupied"/g)||[]).length,5);
  assert.match(cards[0],/data-table-clock="&lt;a&quot;b>"/);assert.match(cards[0],/data-switch-table="&lt;a&quot;b>"/);
  assert.doesNotMatch(html,/<a"b>/);
  assert.match(cards[1],/>Open<\/button>/);assert.match(cards[1],/Waiting for players/);assert.doesNotMatch(cards[1],/home-table-urgent/);
  // Seat counts are clamped to the six-seat bar; a dropped player watches, so the card is not urgent.
  assert.equal((cards[2].match(/class="occupied"/g)||[]).length,6);assert.match(cards[2],/Watching/);assert.match(cards[2],/>Open<\/button>/);
  assert.match(cards[2],/aria-label="Open table 3, DROP"/);
});

test('home empty state, play record and top bar stay truthful and escaped',async()=>{
  const {homeMarkup,homeTablesMarkup,homeAvatarMarkup}=await import('../public/ui/home.js');
  const empty=homeTablesMarkup([],esc);
  assert.match(empty,/home-empty-none/);assert.match(empty,/<svg[^>]*aria-hidden="true"/);assert.match(empty,/No joined tables/);
  const html=homeMarkup({name:'<b>Ann</b>',points:10100,wins:3,roundsPlayed:11,avatar:2},[],3,'points',esc,String);
  for(const [figure,value] of [['points','10100'],['wins','3'],['roundsPlayed','11']]) assert.match(html,new RegExp(`data-account-figure="${figure}">${value}<`));
  assert.match(html,/Points have no cash value/);
  assert.doesNotMatch(html,/₹|win big|prize|deposit|add money/i);
  assert.doesNotMatch(html,/<b>Ann/);assert.match(html,/&lt;b>Ann/);
  assert.match(html,/class="home-avatar" data-home-profile[^>]*><img src="\/assets\/figma\/avatar-2.svg"/);
  assert.match(html,/data-home-rules aria-haspopup="dialog" aria-label="Learn Rummy"/);
  assert.match(html,/data-home-menu aria-label="Open menu" aria-haspopup="dialog" aria-controls="menu-dialog" aria-expanded="false"/);
  assert.match(html,/Joined <span hidden>0<\/span>/);
  assert.match(homeAvatarMarkup({name:'<x',avatar:'../evil'},esc),/^<span>&lt;<\/span>$/);
  // The joined tab has no play-record strip or guide; both tabs keep one tab bar with the live count.
  const joined=homeMarkup({name:'Me',points:1},[{code:'A',status:'lobby',playerCount:1}],3,'joined',esc,String);
  assert.doesNotMatch(joined,/home-stats|home-guide/);
  assert.match(joined,/data-home-tab="joined" aria-current="page">[^]*Joined <span>1<\/span>/);
  assert.equal((joined.match(/data-home-tab=/g)||[]).length,2);
});

test('side menu lists only real features, escapes identity and wires sign out', async () => {
  const { menuMarkup } = await import('../public/ui/menu.js');
  const html = menuMarkup({ name: '<Me>', username: 'me"x', avatar: 2 }, esc);
  assert.match(html, /&lt;Me>/); assert.doesNotMatch(html, /<Me>/); assert.match(html, /@me&quot;x/);
  assert.match(html, /src="\/assets\/figma\/avatar-2.svg"/);
  assert.deepEqual([...html.matchAll(/data-menu="([a-z-]+)"/g)].map(m => m[1]), ['account', 'friends', 'history', 'rounds', 'leaderboard', 'learn', 'rules', 'feedback', 'phone', 'sign-out']);
  assert.match(html, /data-menu="leaderboard"><svg[^]*?<span>Leaderboard<\/span>/);
  assert.match(html, /data-close="menu-dialog" aria-label="Close menu"/);
  assert.doesNotMatch(html, /₹|Refer|Premium|Wallet|KYC|Responsible/i);
  assert.match(menuMarkup({ name: 'Ann', username: 'ann', avatar: 99 }, esc), /<span>A<\/span>/);
});

test('passbook groups entries under date headers with green credits, grey zeros and no minus amounts', () => {
  const at = (day, hour) => new Date(2026, 10, day, hour).getTime();
  const history = [
    { type: 'win', round: 4, room: 'R1', time: at(14, 20), amount: 100, balance: 10300, opponents: 1 },
    { type: 'loss', round: 3, room: 'R1', time: at(14, 9), amount: 0, balance: 10200, opponents: 1 },
    { type: 'signup', time: at(12, 8), amount: 10000, balance: 10000 },
  ];
  const html = profileMarkup({ name: 'Me', username: 'me', points: 10300, wins: 1, roundsPlayed: 2, history, historyTotal: 3 }, 0, esc, n => Number(n).toLocaleString('en-US'), 'all', 'history');
  const headers = [...html.matchAll(/<h4 class="passbook-date">([^<]+)<\/h4>/g)].map(m => m[1]);
  assert.deepEqual(headers, [passbookDay(at(14, 20)).label, passbookDay(at(12, 8)).label]);
  assert.equal((html.match(/class="passbook-day"/g) || []).length, 2);
  assert.equal((html.match(/<details class="profile-event/g) || []).length, 3);
  assert.match(html, /profile-event-win[^]*class="event-amount credit">\+100</);
  assert.match(html, /profile-event-loss[^]*class="event-amount none">0</);
  assert.match(html, /profile-event-signup[^]*class="event-amount credit">\+10,000</);
  assert.doesNotMatch(html, /class="event-amount[^"]*">[−-]|₹|Debited|Wallet/);
  assert.doesNotMatch(html.replace(/<svg[^]*?<\/svg>/g, ''), /[−-]\d/);
  // Each round row expands to its detail facts in the bordered box.
  assert.match(html, /<div class="profile-event-detail"><dl class="profile-event-facts"><dt>Table<\/dt><dd>R1/);
  assert.equal(passbookDay('not a date').label, 'Date not recorded');
});

test('game details show one card per player with rank, trophy, round - total, dropped strip and public cards only', async () => {
  const { roundResultsMarkup, resultHandGroups, resultStandings } = await import('../public/ui/round-results.js');
  const state = gameplayState(); state.status = 'finished'; state.round = 3;
  state.players = [...state.players, { id: 'gone', name: 'Gone', total: 40, count: 13 }];
  // Live hand ids must never reach the results: only result.scores hands are public.
  state.hand = [{ id: 'LIVE-1', rank: 13, suit: 'S' }];
  const winnerHand = [{ id: 'h3', rank: 3, suit: 'H' }, { id: 'h4', rank: 4, suit: 'H' }, { id: 'h5', rank: 5, suit: 'H' }, { id: 'jk', rank: 0, suit: 'J' }];
  state.result = { winner: 'me', winnerName: 'Me', reason: 'declaration', groups: [{ type: 'pure', ids: ['h3', 'h4', 'h5'] }], pointsAward: { winner: 'me', eligible: true, amount: 100 },
    scores: [
      { id: 'friend', name: '<Friend>', penalty: 20, total: 25, dropped: false, hand: [{ id: 'd9', rank: 9, suit: 'D' }, { id: 's1', rank: 1, suit: 'S' }, { id: 's12', rank: 12, suit: 'S' }] },
      { id: 'me', name: 'Me', penalty: 0, total: 0, dropped: false, hand: winnerHand },
      { id: 'gone', name: 'Gone', penalty: 20, total: 40, dropped: true },
    ] };
  const html = roundResultsMarkup(state, gameplayHelpers);
  const cards = [...html.matchAll(/<li class="game-player([^"]*)"[^>]*data-result-player="([^"]+)">([^]*?)<\/li>/g)].map(m => ({ cls: m[1], id: m[2], body: m[3] }));
  assert.deepEqual(cards.map(c => c.id), ['me', 'friend', 'gone']);
  assert.match(cards[0].cls, /winner/); assert.match(cards[0].body, /<span class="game-player-rank">1\.<\/span>/); assert.match(cards[0].body, /aria-label="Round winner"/);
  assert.match(cards[0].body, />0 - 0</); assert.match(cards[0].body, /Round penalty 0, penalty total 0/);
  assert.match(cards[1].body, /2\.<\/span> <strong>&lt;Friend><\/strong>/); assert.match(cards[1].body, />20 - 25</); assert.doesNotMatch(cards[1].body, /Round winner|Dropped/);
  assert.match(cards[2].cls, /dropped/); assert.match(cards[2].body, /2\.<\/span>/, 'equal penalties share a place');
  assert.match(cards[2].body, /<p class="game-player-dropped">Dropped<\/p>/); assert.doesNotMatch(cards[2].body, /game-player-cards/, 'no hand published, no cards');
  // Winner groups follow the declaration; leftovers trail; other hands are sorted by suit only.
  assert.match(cards[0].body, /aria-label="Pure sequence: 3 of hearts, 4 of hearts, 5 of hearts"/);
  assert.match(cards[0].body, /aria-label="Cards: printed joker"/);
  assert.deepEqual(resultHandGroups(state.result, state.result.scores[0]).map(g => g.cards.map(c => c.id)), [['s1', 's12'], ['d9']]);
  assert.deepEqual(resultHandGroups(state.result, { id: 'x' }), []);
  assert.deepEqual(resultStandings(state.result).map(s => s.rank), [1, 2, 2]);
  assert.doesNotMatch(html, /LIVE-1|<Friend>|₹/);
  assert.match(html, /class="game-details-bar"><span class="game-joker"><span class="game-joker-label">Joker<\/span>/);
  assert.match(html, /aria-label="Round results and player penalties"/);
  for (const hook of ['data-action="start"', 'data-action="addBot"', 'data-review-round', 'data-results-home', 'data-points-award="credited"']) assert.ok(html.includes(hook), hook);
});

test('Learn Rummy offers three tutorial cards and the rules, with no video or money', async () => {
  const { learnMarkup, learnSteps } = await import('../public/ui/learn.js');
  const { tutorialSteps } = await import('../public/tutorial.js');
  const html = learnMarkup();
  assert.deepEqual([...html.matchAll(/data-learn-step="(\d+)"/g)].map(m => Number(m[1])), [learnSteps.scoring, learnSteps.tutorial, learnSteps.sequences]);
  assert.match(tutorialSteps[learnSteps.scoring].title, /penalty/i); assert.match(tutorialSteps[learnSteps.sequences].title, /sequence/i);
  assert.match(html, /data-learn-rules/); assert.doesNotMatch(html, /video|₹|watch/i);
});

// Game modes, arrange and leaderboard (docs/GAME_MODES.md).
import { modePickerMarkup, modeFromKey, normalizeMode, modeLabel, modeBadgeMarkup, gameSummaryMarkup } from '../public/ui/game-modes.js';
import { leaderboardMarkup } from '../public/ui/leaderboard.js';
import { arrangedGroups, dropCost } from '../public/board-state.js';
const numberIN = value => Number(value || 0).toLocaleString('en-IN');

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
  assert.match(room, /Drops cost 25 or 50/);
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
  const { homeTablesMarkup } = await import('../public/ui/home.js');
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
  const { roundResultsMarkup } = await import('../public/ui/round-results.js');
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
  const { gameplayGuidance } = await import('../public/board-state.js');
  const base = { status: 'playing', me: 'me', turn: 'f', hand: [], phase: 'draw' };
  assert.equal(gameplayGuidance({ ...base, players: [{ id: 'me', dropped: true, spectator: true, eliminated: 2 }, { id: 'f', name: 'F' }] }, new Set()).title, 'You’re out of this game');
  assert.equal(gameplayGuidance({ ...base, players: [{ id: 'me', dropped: true, spectator: true, eliminated: 0 }, { id: 'f', name: 'F' }] }, new Set()).title, 'Sitting out this tie-break');
  assert.equal(gameplayGuidance({ ...base, players: [{ id: 'me', dropped: true }, { id: 'f', name: 'F' }] }, new Set()).title, 'You are watching this round');
});

test('drop confirmation copy follows the mode: a pool drop can knock you out', async () => {
  const { dropConsequence } = await import('../public/board-state.js');
  const { confirmationDetails } = await import('../public/ui/table-flows.js');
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

// ---------- My rounds (round history) ----------
import { roundHistoryMarkup, roundDetailMarkup, roundTitle, roundOutcomeText } from '../public/ui/round-history.js';
import { eventRoundId } from '../public/ui/profile.js';
const roundNumber = n => Number(n).toLocaleString('en-IN');
const savedRound = (extra = {}) => ({ id: 'a'.repeat(32), time: Date.UTC(2026, 11, 20, 10), room: 'ABCDEF123456', round: 4, mode: 'points', target: 0, deal: 0,
  winnerName: 'Priya <b>', reason: 'declaration', won: false, players: 3, practice: false, penalty: 34, total: 52, dropped: false, earned: 0,
  gameOver: false, gameWinnerName: '', wonGame: false, ...extra });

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
  const { pointsDelta } = await import('../public/board-state.js');
  const { signedPoints } = await import('../public/ui/round-results.js');
  const { currentScore } = await import('../public/ui/gameplay.js');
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

test('passbook and round history show payments as a red minus', async () => {
  const { passbookAmount } = await import('../public/ui/profile.js');
  assert.match(passbookAmount(-45, String), /event-amount debit">−45/);
  assert.match(passbookAmount(30, String), /event-amount credit">\+30/);
  assert.match(passbookAmount(0, String), /event-amount none">0/);
  const { roundHistoryMarkup, roundDelta } = await import('../public/ui/round-history.js');
  assert.equal(roundDelta({ delta: -12, earned: 0 }), -12); assert.equal(roundDelta({ earned: 100 }), 100);
  const list = roundHistoryMarkup({ page: 'list', status: 'ready', list: { rounds: [{ id: 'a'.repeat(32), time: 0, room: 'R', round: 1, mode: 'points', target: 0, deal: 0, winnerName: 'W', reason: 'declaration', won: false, players: 2, practice: false, penalty: 12, total: 12, dropped: false, delta: -12, earned: 0 }], total: 1, offset: 0 } }, esc, String);
  assert.match(list, /event-amount debit">−12/);
});

test('daily bonus card: claimable, claimed and capped states', async () => {
  const { dailyBonusMarkup, homeMarkup } = await import('../public/ui/home.js');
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
  const { botLevelMarkup, botSeatLabel, botLevelName } = await import('../public/ui/game-modes.js');
  const pressed = html => [...html.matchAll(/data-bot-level="([a-z]+)" aria-pressed="(true|false)"/g)].map(m => `${m[1]}:${m[2]}`);
  assert.deepEqual(pressed(botLevelMarkup('hard')), ['easy:false', 'medium:false', 'hard:true']);
  assert.deepEqual(pressed(botLevelMarkup('<x>')), ['easy:false', 'medium:true', 'hard:false']);
  assert.deepEqual(pressed(botLevelMarkup()), ['easy:false', 'medium:true', 'hard:false']);
  assert.equal(botSeatLabel({ bot: true, level: 'easy' }), 'Practice bot · Easy');
  assert.equal(botSeatLabel({ bot: true }), 'Practice bot · Medium', 'Bots added before levels show as medium.');
  assert.equal(botLevelName('hard'), 'Hard');
  const { waitingRoomMarkup } = await import('../public/ui/waiting-room.js');
  const state = { code: 'ABCDEF123456', host: 'me', me: 'me', status: 'lobby', mode: 'points', target: 0, messages: [], hasPassword: false,
    players: [{ id: 'me', name: 'Me' }, { id: 'bot-1', name: 'Bot 1', bot: true, level: 'hard' }] };
  const html = waitingRoomMarkup(state, '', '', esc, () => '', 'easy');
  assert.match(html, /Practice bot · Hard/); assert.match(html, /data-bot-level="easy" aria-pressed="true"/);
  assert.doesNotMatch(waitingRoomMarkup({ ...state, host: 'other' }, '', '', esc, () => '', 'easy'), /data-bot-level/, 'Guests never see the picker.');
  assert.doesNotMatch(waitingRoomMarkup({ ...state, players: Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, name: `P${i}` })) }, '', '', esc, () => '', 'easy'), /data-bot-level/, 'A full table hides it.');
});

test('friends page, home invites, menu badge and invite list', async () => {
  const { friendsPageMarkup, homeInvitesMarkup, socialCount, inviteFriendsMarkup, tableInviteMarkup } = await import('../public/ui/friends.js');
  const { menuMarkup } = await import('../public/ui/menu.js');
  const now = 1_800_000_000_000;
  const invite = { id: 'a1b2c3d4e5f60718', fromName: 'Priya <b>', code: 'ABCDEF123456', mode: 'pool', target: 101, time: now - 60000, expiresAt: now + 14 * 60000 };
  assert.match(tableInviteMarkup(invite, esc, now), /Priya &lt;b><\/strong> invited you to a Pool 101 table<\/span><small>Expires in 14 min/);
  assert.match(tableInviteMarkup(invite, esc, now), /data-invite-join="a1b2c3d4e5f60718" data-invite-code="ABCDEF123456">Join/);
  assert.equal(homeInvitesMarkup({ requests: 0, invites: [] }, esc, now), '');
  assert.equal(homeInvitesMarkup({ invites: [{ ...invite, expiresAt: now - 1 }] }, esc, now), '', 'Expired invites never show.');
  assert.match(homeInvitesMarkup({ invites: [invite] }, esc, now), /aria-label="Table invites from friends"/);
  assert.equal(socialCount({ requests: 2, invites: [invite] }), 3); assert.equal(socialCount(undefined), 0);
  const account = { name: 'Me', username: 'me_1', avatar: null, social: { requests: 2, invites: [invite] } };
  assert.match(menuMarkup(account, esc), /data-menu="friends">[^]*Friends<\/span><span class="menu-badge" aria-label="3 new">3</);
  assert.doesNotMatch(menuMarkup({ ...account, social: { requests: 0, invites: [] } }, esc), /menu-badge/);
  const data = { friends: [{ username: 'priya', name: 'Priya', avatar: 2, presence: 'online' }, { username: 'ravi', name: 'Ravi', avatar: null, presence: 'offline' }],
    requests: [{ username: 'sam_x', name: 'Sam <i>', avatar: null }], invites: [invite] };
  const page = friendsPageMarkup({ status: 'ready', data }, account, esc, { tableCode: 'ABCDEF123456', now });
  assert.match(page, /Your username is <strong>@me_1<\/strong>/);
  assert.match(page, /Table invites[^]*Friend requests <span class="friends-count">1[^]*Friends <span class="friends-count">2<\/span><small>1 online/);
  assert.match(page, /Sam &lt;i>[^]*data-friend-accept="sam_x"[^]*data-friend-decline="sam_x"/);
  assert.match(page, /friend-online[^]*Online/); assert.match(page, /friend-offline[^]*Offline/);
  assert.equal((page.match(/data-friend-invite=/g) || []).length, 2);
  assert.equal((friendsPageMarkup({ status: 'ready', data }, account, esc, { now }).match(/data-friend-invite=/g) || []).length, 0, 'No table, no Invite buttons.');
  assert.match(friendsPageMarkup({ status: 'ready', data: { friends: [], requests: [], invites: [] } }, account, esc, { now }), /No friends yet/);
  assert.match(friendsPageMarkup({ status: 'error', error: 'Down <x>' }, account, esc), /role="alert"[^]*Down &lt;x>[^]*data-friends-retry/);
  assert.match(friendsPageMarkup({ status: 'loading' }, account, esc), /id="friend-add-form"[^]*Loading your friends/);
  const list = inviteFriendsMarkup({ status: 'ready', data }, esc, new Set(['ravi']));
  assert.match(list, /data-friend-invite="priya" >Invite/); assert.match(list, /data-friend-invite="ravi" disabled>Invited/);
  assert.match(inviteFriendsMarkup({ status: 'ready', data: { friends: [] } }, esc), /Add friends from the menu/);
});
