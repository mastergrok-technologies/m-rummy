import { lastDealPanelMarkup } from '../../public/ui/panels/last-deal.js';
import { handPanelMarkup } from '../../public/ui/panels/hand.js';
import { informationPanelMarkup } from '../../public/ui/panels/information.js';
import { gameplayMarkup } from '../../public/ui/gameplay.js';
import { profileMarkup, passbookDay } from '../../public/ui/profile.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountFormMarkup } from '../../public/ui/account.js';
import { shouldOffer, seatVoiceState, voiceBarMarkup } from '../../public/ui/voice.js';
import { esc, gameplayHelpers, gameplayState } from './helpers.mjs';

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
  const {accountValidation}=await import('../../public/ui/account.js');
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
  const {inviteCode}=await import('../../public/ui/invite.js');
  const origin='https://rummy.example';
  assert.equal(inviteCode(' 48213 ',origin),'48213');assert.equal(inviteCode(`${origin}/?room=48213`,origin),'48213');
  assert.equal(inviteCode(' abcdef123456 ',origin),'ABCDEF123456');
  assert.equal(inviteCode(`${origin}/?room=abcdef123456&password=ignored`,origin),'ABCDEF123456');
  for(const value of ['', 'short','4821','482135','4821a','abcdef12345g','https://other.example/?room=abcdef123456',`${origin}/other?room=abcdef123456`,'javascript:alert(1)','https://user:secret@rummy.example/?room=abcdef123456','//rummy.example/?room=abcdef123456']) assert.equal(inviteCode(value,origin),'',value);
});

test('table setup and invite summaries disclose access without revealing passwords',async()=>{
  const {setupSummary,inviteMarkup}=await import('../../public/ui/table-flows.js');
  assert.match(setupSummary(true),/separately/);assert.match(setupSummary(false),/Anyone with the link/);
  const html=inviteMarkup({code:'ABCDEF123456',players:[],hasPassword:true},'https://rummy.test',esc);
  assert.match(html,/id="invite-code-value" readonly value="ABCDEF123456"/);
  assert.match(html,/https:\/\/rummy.test\/\?room=ABCDEF123456/);assert.doesNotMatch(html,/password=/);
  assert.match(inviteMarkup({code:'<bad>'},'https://rummy.test',esc),/&lt;bad>/);
});

test('confirmation snapshots reject changed turns and penalties but tolerate chat updates',async()=>{
  const {confirmationIntent,confirmationProblem,confirmationDetails}=await import('../../public/ui/table-flows.js');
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
  const {handMatchesFilter}=await import('../../public/ui/panels/hand.js');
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
  const {recoveryPath}=await import('../../public/offline.js');
  assert.equal(recoveryPath('?room=abcdef123456&next=https://evil.test&password=secret'),'/?room=ABCDEF123456');
  for(const search of ['', '?room=invalid','?next=https://evil.test','?room=%3Cscript%3E'])assert.equal(recoveryPath(search),'/');
});

test('offline service worker caches recovery assets but never API responses or hands',async()=>{
  const {readFile,readdir}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
  const handlers={},added=[],matched=[];
  runInNewContext(await readFile(new URL('../../public/sw.js',import.meta.url),'utf8'),{URL,self:{location:{origin:'https://rummy.test'},addEventListener:(name,callback)=>{handlers[name]=callback;}},caches:{open:async()=>({addAll:async paths=>added.push(...paths)}),match:async path=>{matched.push(path);return 'offline';}},fetch:async()=>{throw new Error('offline');}});
  let ready;handlers.install({waitUntil:promise=>{ready=promise;}});await ready;
  const styles=(await readdir(new URL('../../public/styles/',import.meta.url))).filter(n=>n.endsWith('.css')).sort().map(n=>`/styles/${n}`);
  assert.deepEqual(added,['/offline.html','/offline.js',...styles,'/design-system.css']);
  let response;handlers.fetch({request:{method:'GET',mode:'navigate',url:'https://rummy.test/?room=ABCDEF123456'},respondWith:promise=>{response=promise;}});assert.equal(await response,'offline');
  for(const [method,url] of [['GET','https://rummy.test/api/tables'],['POST','https://rummy.test/api/action'],['GET','https://other.test/offline.js']])handlers.fetch({request:{method,mode:'cors',url},respondWith:()=>{assert.fail('Non-recovery request must use the network');}});
  assert.deepEqual(matched,['/offline.html']);
});

test('shared design text and action tokens meet normal-text contrast requirements',async()=>{
  const {readFile}=await import('node:fs/promises');
  const css=await readFile(new URL('../../public/design-system.css',import.meta.url),'utf8');
  const tokens=Object.fromEntries([...css.matchAll(/(--ui-[a-z-]+):\s*(#[0-9a-f]{6});/g)].map(match=>[match[1],match[2]]));
  const luminance=hex=>{const rgb=hex.slice(1).match(/../g).map(value=>parseInt(value,16)/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;};
  const contrast=(a,b)=>{const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (values[0]+.05)/(values[1]+.05);};
  for(const [fg,bg] of [['--ui-text','--ui-surface'],['--ui-muted','--ui-surface'],['--ui-muted','--ui-surface-soft'],['--ui-on-primary','--ui-primary'],['--ui-danger','--ui-danger-soft'],['--ui-disabled-text','--ui-disabled']])assert.ok(contrast(tokens[fg],tokens[bg])>=4.5,`${fg} on ${bg}`);
  assert.ok(contrast(tokens['--ui-focus'],tokens['--ui-surface'])>=3);
});

test('main and offline entry points load the shared design after screen geometry',async()=>{
  const {readFile}=await import('node:fs/promises');
  for(const page of ['index.html','offline.html']){
    const html=await readFile(new URL(`../../public/${page}`,import.meta.url),'utf8');
    assert.ok(html.indexOf('href="/design-system.css"')>html.lastIndexOf('href="/styles/'));
    const order=[...html.matchAll(/href="\/styles\/([^"]+)"/g)].map(m=>m[1]); assert.deepEqual(order,[...order].sort()); assert.ok(order.length>=2);
  }
  const html=await readFile(new URL('../../public/index.html',import.meta.url),'utf8');
  assert.match(html,/class="skip-link" href="#app"/);assert.match(html,/<main id="app" tabindex="-1"/);
});

test('hand toolbar always shows Sort, Arrange and Group; Group waits for two selected cards', () => {
  for (const picked of [[], ['c0']]) {
    const html = gameplayMarkup(gameplayState(), [], new Set(picked), '', '', gameplayHelpers);
    assert.match(html, /data-action="sort"/);
    assert.match(html, /<button type="button" class="text-button arrange-button" data-action="arrange" >[^]*Arrange<\/button>/);
    assert.match(html, /data-action="group" disabled/);
    for (const action of ['undo-arrangement', 'clear-selection']) assert.doesNotMatch(html, new RegExp(`data-action="${action}"`));
  }
  assert.match(gameplayMarkup({ ...gameplayState(), status: 'lobby' }, [], new Set(), '', '', gameplayHelpers), /data-action="arrange" disabled/);
  const two = gameplayMarkup(gameplayState(), [], new Set(['c0', 'c1']), '', '', gameplayHelpers);
  assert.match(two, /data-action="group" >Group \(2\)</);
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

test('Declare and Discard are separate places on the felt; Discard says why it cannot be used', () => {
  const zone = html => html.match(/<button[^>]*class="discard-zone"[^>]*>/)?.[0] || '';
  const drawn = () => { const s = gameplayState(); s.phase = 'discard'; s.hand = [...s.hand, { id: 'c13', rank: 2, suit: 'S' }]; return s; };
  const ready = zone(gameplayMarkup(drawn(), [], new Set(['c13']), '', '', gameplayHelpers));
  assert.match(ready, /data-action="discard-zone"/); assert.doesNotMatch(ready, /aria-disabled/);
  assert.match(zone(gameplayMarkup(gameplayState(), [], new Set(['c1']), '', '', gameplayHelpers)), /aria-disabled="true" title="Draw a card before you discard\."/);
  assert.match(zone(gameplayMarkup(drawn(), [], new Set(), '', '', gameplayHelpers)), /title="Drag a card here, or select one card first\."/);
  const other = drawn(); other.turn = 'friend';
  assert.match(zone(gameplayMarkup(other, [], new Set(['c1']), '', '', gameplayHelpers)), /title="You can discard on your turn\."/);
  const same = drawn(); same.drawnOpen = 'c13';
  assert.match(zone(gameplayMarkup(same, [], new Set(['c13']), '', '', gameplayHelpers)), /title="You just picked this card/);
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
  const {homeTablesMarkup}=await import('../../public/ui/home.js');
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
  const {homeMarkup,homeTablesMarkup,homeAvatarMarkup}=await import('../../public/ui/home.js');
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
  const { menuMarkup } = await import('../../public/ui/menu.js');
  const html = menuMarkup({ name: '<Me>', username: 'me"x', avatar: 2 }, esc);
  assert.match(html, /&lt;Me>/); assert.doesNotMatch(html, /<Me>/); assert.match(html, /@me&quot;x/);
  assert.match(html, /src="\/assets\/figma\/avatar-2.svg"/);
  assert.deepEqual([...html.matchAll(/data-menu="([a-z-]+)"/g)].map(m => m[1]), ['account', 'friends', 'stats', 'history', 'rounds', 'leaderboard', 'learn', 'rules', 'feedback', 'phone', 'sign-out']);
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
  const { roundResultsMarkup, resultHandGroups, resultStandings } = await import('../../public/ui/round-results.js');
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
