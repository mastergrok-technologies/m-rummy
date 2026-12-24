// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
// Run: npm install --no-save playwright && npx playwright install chromium
//      npm run test:ui
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authFixture, browser, cardTap, close, fixture, lobby, open, page, until, waitingScreenshot } from './helpers.mjs';

for (const viewport of [{width:320,height:640},{width:390,height:844},{width:1280,height:800}]) {
  test(`Game Details cards show ranks, the winner, dropped strips and public cards at ${viewport.width}px`, async t => {
    const hand = ids => ids.map(([id, rank, suit]) => ({ id, rank, suit }));
    const result = { winner:'me', winnerName:'Me', reason:'declaration', groups:[{type:'pure',ids:['a','b','c']}], pointsAward:{eligible:true,winner:'me',amount:100},
      scores:[{id:'me',name:'Me',penalty:0,total:15,dropped:false,hand:hand([['a',3,'H'],['b',4,'H'],['c',5,'H']])},{id:'other',name:'Friend',penalty:20,total:50,dropped:true,hand:hand([['x',9,'S'],['y',2,'D']])}] };
    const {page,errors}=await fixture(t,viewport,false,{status:'finished',result});
    await page.locator('.game-details').waitFor();
    const players = page.locator('.game-player');
    assert.equal(await players.count(), 2);
    assert.match(await players.nth(0).innerText(), /^1\.\s*Me/);
    assert.equal(await players.nth(0).locator('[aria-label="Round winner"]').count(), 1);
    assert.equal(await players.nth(1).locator('.game-player-dropped').innerText(), 'Dropped');
    assert.equal(await players.nth(0).locator('.mini-card').count(), 3);
    assert.equal(await players.nth(1).locator('.mini-card').count(), 2);
    // Only the finished result's hands are shown: the live hand fixture (13 hearts) never appears here.
    assert.equal(await page.locator('.game-details .mini-card').count(), 5 + 1, 'five result cards plus the joker');
    assert.equal(await page.locator('.game-details-bar .game-joker-label').innerText().then(text => text.toUpperCase()), 'JOKER');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), true);
    const strip = await players.nth(1).locator('.game-player-dropped').boundingBox(), card = await players.nth(1).boundingBox();
    assert.ok(Math.abs(strip.y + strip.height - (card.y + card.height)) < 2, 'the dropped strip sits on the card edge');
    assert.deepEqual(errors,[]);
  });
}

test('Round Results show the credited award and explain a practice round that paid nothing',async t=>{
  const scores=[{id:'me',name:'Me',penalty:0,total:0,hand:[]},{id:'bot-1',name:'Bot 1',penalty:40,total:40,hand:[]}];
  const {page,errors}=await fixture(t,{width:390,height:844},false,{status:'finished',players:[{id:'me',name:'Me',total:0,turns:0,count:13},{id:'bot-1',name:'Bot 1',bot:true,total:40,count:13}],
    result:{winner:'me',winnerName:'Me',reason:'last-player',groups:[],scores,pointsAward:{eligible:false,winner:'me',amount:0}}});
  await page.locator('.win-points').waitFor();
  assert.match(await page.locator('.win-points').innerText(),/Practice round: no play points/);
  assert.match(await page.locator('.personal-round').innerText(),/Your play points\s*No change/);
  assert.equal(await page.locator('.personal-round').innerText().then(text=>/Play points won/.test(text)),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
});

for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1920,height:1080}]){
  test(`Learn Rummy topics and practice preserve the live hand at ${viewport.width}px`,async t=>{
    const {page,requests,errors}=await fixture(t,viewport);
    await page.locator('[data-card="card-0"]').click(cardTap);
    await open(page,'Learn rummy');
    await page.locator('[data-tutorial-topic="3"]').click();
    assert.equal(await page.locator('#tutorial-progress').textContent(),'Step 4 of 6');
    assert.match(await page.locator('#tutorial-live-note').textContent(),/timers keep running/);
    await page.locator('[data-tutorial-answer="1"]').click();
    assert.match(await page.locator('#tutorial-practice-feedback').textContent(),/Try another answer/);
    await page.locator('[data-tutorial-answer="0"]').click();
    assert.match(await page.locator('#tutorial-practice-feedback').textContent(),/Correct/);
    await page.locator('[data-tutorial-topic="1"]').click();
    await page.locator('[data-tutorial-topic="3"]').click();
    assert.equal(await page.locator('[data-tutorial-answer="0"]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#tutorial-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await waitingScreenshot(page,`learn-topics-${viewport.width}`);
    await page.getByRole('button',{name:'Close tutorial',exact:true}).click();
    assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'),'true');
    assert.equal(requests.length,0);assert.deepEqual(errors,[]);
  });

  test(`Last Deal browses settled rounds without jumping on new results at ${viewport.width}px`,async t=>{
    const deal=round=>({round,winner:`Winner ${round}`,scores:[{name:'Same',penalty:0,total:round*10},{name:'Same',penalty:40,total:round*20}]});
    const {page,room,requests,errors}=await fixture(t,viewport,false,{history:[deal(3),deal(2),deal(1)]});
    await open(page,'Settings');await page.locator('[data-settings-panel="lastDeal"]').click();
    assert.equal(await page.locator('#last-deal-round').inputValue(),'3');
    assert.equal(await page.locator('#last-deal-newer').isDisabled(),true);
    await page.locator('#last-deal-older').click();
    assert.equal(await page.locator('#last-deal-round').inputValue(),'2');
    room.history.unshift(deal(4));room.version++;
    await page.getByText('2 newer completed rounds are available.',{exact:false}).waitFor();
    assert.equal(await page.locator('#last-deal-round').inputValue(),'2');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'last-deal-round');
    assert.match(await page.locator('.last-deal-summary').textContent(),/Winner 2/);
    assert.equal(await page.locator('#game-dialog .card').count(),0);
    await page.locator('#last-deal-round').selectOption('1');
    assert.equal(await page.locator('#last-deal-older').isDisabled(),true);
    await page.locator('#last-deal-latest').click();
    assert.equal(await page.locator('#last-deal-round').inputValue(),'4');
    assert.equal(await page.locator('#game-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await waitingScreenshot(page,`last-deal-browser-${viewport.width}`);
    await page.locator('#last-deal-return').click();
    assert.equal(await page.locator('#game-dialog').evaluate(el=>el.open),false);
    assert.equal(requests.length,0);assert.deepEqual(errors,[]);
  });
}

test('declaration recovery updates turn context and returns focus to the real hand',async t=>{
  const f=await fixture(t,{width:390,height:844});const {page,room,requests,errors}=f;
  await page.locator('[data-draw="stock"]').click();await page.locator('[data-card="drawn"]').click(cardTap);
  await page.locator('[data-action="declare"]').click();await page.locator('#confirm-yes').click();
  await page.locator('#declaration-turn-status').waitFor();
  assert.match(await page.locator('#declaration-turn-status').textContent(),/Selected:/);
  assert.equal(await page.locator('[data-declaration-clock]').isVisible(),true);
  f.setOffline(true);await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
  assert.match(await page.locator('#declaration-turn-status').textContent(),/fresh snapshot/);
  assert.equal(await page.locator('#declaration-arrange').isDisabled(),true);
  f.setOffline(false);await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await page.waitForFunction(()=>!document.querySelector('#declaration-arrange').disabled);
  await page.locator('#declaration-guide').click();
  await page.getByRole('dialog',{name:'Best Possible Declaration',exact:true}).waitFor();
  room.turn='other';room.phase='draw';room.hand=room.hand.filter(c=>c.id!=='drawn');room.version++;
  await page.waitForFunction(()=>document.querySelector('#declaration-turn-status').textContent.includes('another player'));
  assert.equal(await page.locator('[data-declaration-clock]').count(),0);
  await page.locator('#declaration-guide-back').click();
  room.status='finished';room.version++;
  await page.waitForFunction(()=>document.querySelector('#declaration-turn-status').textContent.includes('not active'));
  assert.equal(await page.locator('#declaration-arrange').isDisabled(),true);
  assert.doesNotMatch(await page.locator('#game-dialog').innerText(),/Your turn is still active/);
  await waitingScreenshot(page,'declaration-live-context-mobile');
  await page.locator('#declaration-review').click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'player-hand-title');
  assert.equal(await page.locator('.hand-scroll [data-card]').count(),13);
  assert.deepEqual(requests.map(r=>r.action),['draw','declare']);assert.deepEqual(errors,[]);
});

test('Last Deal resets to the selected table history and falls back when a round expires',async t=>{
  const deal=(round,winner)=>({round,winner,scores:[{name:winner,penalty:0,total:10}]});
  const {page,room,rooms,requests,errors}=await fixture(t,undefined,true,{history:[deal(2,'First table'),deal(1,'Old winner')]});
  rooms.get('BBBBBB123456').history=[deal(7,'Second table')];
  await open(page,'Settings');await page.locator('[data-settings-panel="lastDeal"]').click();
  await page.locator('#last-deal-round').selectOption('1');
  room.history=[deal(3,'Newest'),deal(2,'First table')];room.version++;
  await page.waitForFunction(()=>document.querySelector('#last-deal-round').value==='3');
  await close(page);await page.locator('[data-switch-table="BBBBBB123456"]').click();
  await page.waitForURL('**/?room=BBBBBB123456');
  await open(page,'Settings');await page.locator('[data-settings-panel="lastDeal"]').click();
  assert.equal(await page.locator('#last-deal-round').inputValue(),'7');
  assert.equal(await page.locator('#last-deal-round option').count(),1);
  assert.match(await page.locator('.last-deal-summary').textContent(),/Second table/);
  assert.equal(requests.length,0);assert.deepEqual(errors,[]);
});

for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1920,height:1080}]){
  test(`Create Account validates confirmation and clears secrets after signup at ${viewport.width}px`,async t=>{
    const f=await authFixture(t,viewport);const {page,requests,errors}=f;
    await page.locator('#account-name').fill('Player');await page.locator('#account-username').fill('player_test');
    await page.locator('#account-password').fill('safe-password-123');await page.locator('#account-confirm').fill('wrong-password-123');
    await page.locator('#auth-form [type="submit"]').click();
    assert.match(await page.locator('#auth-error').textContent(),/do not match/);assert.equal(requests.length,0);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'account-confirm');
    await page.locator('[data-password-toggle="account-password"]').click();
    assert.equal(await page.locator('#account-password').getAttribute('type'),'text');
    await page.locator('#account-confirm').fill('safe-password-123');
    assert.match(await page.locator('#account-password-match').textContent(),/Passwords match/);
    await waitingScreenshot(page,`create-account-${viewport.width}`);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    f.allow();await page.locator('#auth-form [type="submit"]').click();await page.locator('.home-page').waitFor();
    assert.equal(requests.length,1);assert.equal(requests[0].path,'/api/register');assert.equal('confirmPassword' in requests[0].data,false);
    assert.equal(await page.locator('#account-password').count(),0);
    assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('safe-password-123')),false);assert.deepEqual(errors,[]);
  });
}

test('account tabs use arrows, keep identity and clear passwords before sign in',async t=>{
  const f=await authFixture(t);const {page,requests,errors}=f;
  await page.locator('#account-name').fill('My name');await page.locator('#account-username').fill('player_test');await page.locator('#account-password').fill('safe-password-123');
  await page.locator('[data-auth-mode="register"]').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('[data-auth-mode="login"]').getAttribute('aria-selected'),'true');
  assert.equal(await page.locator('#account-username').inputValue(),'player_test');assert.equal(await page.locator('#account-password').inputValue(),'');
  await page.keyboard.press('Home');assert.equal(await page.locator('#account-name').inputValue(),'My name');
  await page.keyboard.press('End');await page.locator('#account-password').fill('safe-password-123');
  const pendingLogin=page.waitForRequest('**/api/login');
  f.hold();await page.locator('#auth-form [type="submit"]').click();await pendingLogin;
  await page.waitForFunction(()=>document.querySelector('#auth-form').getAttribute('aria-busy')==='true');
  assert.equal(await page.locator('[data-auth-mode="register"]').isDisabled(),true);assert.equal(await page.locator('#account-password').isDisabled(),true);
  assert.equal(requests.length,1);f.release();
  await page.waitForFunction(()=>document.querySelector('#auth-error').textContent.includes('Incorrect username'));
  assert.equal(await page.locator('#account-password').inputValue(),'safe-password-123');assert.equal(await page.locator('#account-password').getAttribute('type'),'password');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'auth-error');
  await waitingScreenshot(page,'sign-in-inline-error-mobile');
  f.allow();await page.locator('#auth-form [type="submit"]').click();await page.locator('.home-page').waitFor();
  assert.deepEqual(requests.map(request=>request.path),['/api/login','/api/login']);assert.deepEqual(errors,[]);
});

test('Join Friends accepts full invite links and rejects unrelated links before sending',async t=>{
  const {page,rooms,errors}=await fixture(t,{width:390,height:844});const joins=[];
  page.on('request',request=>{if(new URL(request.url()).pathname==='/api/join')joins.push(request.postDataJSON());});
  await page.locator('[data-add-table]').click();await page.locator('[data-table-mode="join"]').click();
  await page.locator('#new-table-code').fill('https://other.test/?room=DDDDDD123456');await page.locator('#table-entry-submit').click();
  assert.equal(joins.length,0);assert.match(await page.locator('#table-entry-error').textContent(),/from this site/);
  await page.locator('#new-table-code').fill('http://rummy.test/?room=dddddd123456');await page.locator('#new-table-password').fill('wrong');
  await page.locator('#table-entry-submit').click();await page.waitForFunction(()=>document.querySelector('#table-entry-error').textContent.includes('Incorrect'));
  assert.equal(await page.locator('#new-table-code').inputValue(),'DDDDDD123456');assert.equal(rooms.size,1);
  await waitingScreenshot(page,'join-friends-inline-error-mobile');
  await page.locator('#new-table-password').fill('friends');await page.locator('#table-entry-submit').click();await page.waitForURL('**/?room=DDDDDD123456');
  assert.equal(joins.length,2);assert.equal(joins[1].code,'DDDDDD123456');assert.equal('accessKey' in joins[1],false);
  assert.equal(await page.locator('#new-table-password').inputValue(),'');assert.equal(rooms.size,2);assert.deepEqual(errors,[]);
});

for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1920,height:1080}]){
  test(`Create Table explains access and clears closed passwords at ${viewport.width}px`,async t=>{
    const {page,errors}=await fixture(t,viewport);
    await page.locator('[data-add-table]').click();
    assert.match(await page.locator('#table-setup-access').textContent(),/Anyone with the link/);
    await page.locator('#new-table-password').fill('room-secret');
    assert.match(await page.locator('#table-setup-access').textContent(),/Password-protected/);
    await page.locator('#table-password-toggle').click();assert.equal(await page.locator('#new-table-password').getAttribute('type'),'text');
    assert.equal(await page.locator('#tables-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await waitingScreenshot(page,`create-table-access-${viewport.width}`);
    await page.getByRole('button',{name:'Close add table',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#new-table-password').value==='');
    await page.locator('[data-add-table]').click();assert.equal(await page.locator('#new-table-password').getAttribute('type'),'password');
    await page.locator('[data-table-mode="join"]').click();assert.equal(await page.locator('#table-setup-summary').isVisible(),false);
    await page.locator('[data-table-mode="create"]').click();assert.equal(await page.locator('#table-setup-summary').isVisible(),true);
    assert.deepEqual(errors,[]);
  });
}

test('Invite Friends confirms real clipboard writes and selects the correct fallback text',async t=>{
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844},false,{hasPassword:true});
  await page.evaluate(()=>{window.copied=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied.push(text);}}});});
  await open(page, 'Invite friends');
  assert.match(await page.locator('#invite-access-note').textContent(),/Send the room password separately/);
  await page.locator('#copy-invite').click();await page.waitForFunction(()=>document.querySelector('#invite-status').textContent.includes('link copied'));
  await page.locator('#copy-invite-code').click();await page.waitForFunction(()=>document.querySelector('#invite-status').textContent.includes('code copied'));
  assert.deepEqual(await page.evaluate(()=>window.copied),[`http://rummy.test/?room=${room.code}`,room.code]);
  await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw new Error('Clipboard denied');};});
  await page.locator('#copy-invite-code').click();await page.waitForFunction(()=>document.querySelector('#invite-status').textContent.includes('Automatic copy is unavailable'));
  assert.equal(await page.evaluate(()=>document.activeElement.id),'invite-code-value');
  assert.deepEqual(await page.locator('#invite-code-value').evaluate(el=>[el.selectionStart,el.selectionEnd]),[0,12]);
  assert.equal(await page.locator('#invite-url').inputValue(),`http://rummy.test/?room=${room.code}`);
  room.players.push({id:'third',name:'Third',count:0,total:0});room.version++;
  await page.waitForFunction(()=>document.querySelector('#invite-seat-summary').textContent.includes('3 open seats'));
  await waitingScreenshot(page,'invite-copy-fallback-mobile');assert.equal(requests.length,0);assert.deepEqual(errors,[]);
});

test('Drop and leave confirmations stop when the round conditions change',async t=>{
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844});
  await page.locator('[data-action="drop"]').click();
  assert.match(await page.locator('#confirm-details').textContent(),/20 penalty points/);
  room.messages.push({id:'chat-only',name:'Friend',text:'Still here',time:Date.now()});room.version++;
  await page.locator('#messages').getByText('Still here',{exact:true}).waitFor({state:'attached'});
  assert.equal(await page.locator('#confirm-yes').isEnabled(),true);
  room.players[0].turns=1;room.version++;
  await page.waitForFunction(()=>document.querySelector('#confirm-yes').disabled);
  assert.match(await page.locator('#confirm-status').textContent(),/drop conditions changed/);
  await waitingScreenshot(page,'drop-stale-confirmation-mobile');
  await page.getByRole('button',{name:'Cancel',exact:true}).last().click();
  room.status='lobby';room.round=0;room.hand=[];room.version++;
  await page.locator('.waiting-page').waitFor();await page.locator('[data-action="leave"]').click();
  assert.match(await page.locator('#confirm-details').textContent(),/other joined tables remain/);
  room.status='playing';room.round=1;room.hand=Array.from({length:13},(_,i)=>({id:`next-${i}`,rank:i+1,suit:'H'}));room.version++;
  await page.waitForFunction(()=>document.querySelector('#confirm-yes').disabled);
  assert.equal(requests.length,0);assert.deepEqual(errors,[]);
});

test('Declaration confirmation cannot submit a changed hand',async t=>{
  const {page,room,requests,errors}=await fixture(t);
  await page.locator('[data-draw="stock"]').click();await page.locator('[data-card="drawn"]').click(cardTap);
  await page.locator('[data-action="declare"]').click();
  room.hand=room.hand.filter(card=>card.id!=='drawn');room.phase='draw';room.turn='other';room.version++;
  await page.waitForFunction(()=>document.querySelector('#confirm-yes').disabled);
  assert.match(await page.locator('#confirm-status').textContent(),/turn or cards changed/);
  assert.deepEqual(requests.map(request=>request.action),['draw']);assert.deepEqual(errors,[]);
});

for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1920,height:1080}]){
  test(`View Cards filters preserve groups and selection at ${viewport.width}px`,async t=>{
    const {page,room,requests,errors}=await fixture(t,viewport);
    room.hand.push({id:'printed',rank:0,suit:'J'});room.version++;
    await page.locator('[data-card="printed"]').waitFor();
    for(const id of ['card-0','card-1','card-2'])await page.locator(`[data-card="${id}"]`).click(cardTap);
    await page.locator('[data-action="group"]').click();await page.locator('[data-card="card-0"]').click(cardTap);
    await open(page,'View cards');await page.locator('#hand-filter-jokers').click();
    assert.equal(await page.locator('#game-dialog .card').count(),2);
    await page.locator('#hand-filter-S').click();await page.getByText('No cards match this filter. Choose All to see your hand.',{exact:true}).waitFor();
    await page.locator('#hand-filter-H').click();assert.equal(await page.locator('#game-dialog .card').count(),13);
    await page.locator('#hand-filter-jokers').click();
    room.hand=room.hand.filter(card=>card.id!=='card-4');room.version++;
    await page.waitForFunction(()=>document.querySelector('#hand-filter-summary').textContent.includes('Showing 1 of 13'));
    assert.equal(await page.locator('#hand-filter-jokers').getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'hand-filter-jokers');
    assert.equal(await page.locator('#game-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await waitingScreenshot(page,`hand-joker-filter-${viewport.width}`);
    await page.locator('#hand-view-back').click();
    assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('.ungroup').count(),1);
    assert.equal(requests.length,0);assert.deepEqual(errors,[]);
  });
}

test('Table Information topic focus survives incoming snapshots without showing cards',async t=>{
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844});
  await open(page,'Table info');await page.locator('#info-jump-jokers').click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'info-jokers-title');
  room.messages.push({id:'info-update',name:'Friend',text:'Info remains open',time:Date.now()});room.version++;
  await page.locator('#messages').getByText('Info remains open',{exact:true}).waitFor({state:'attached'});
  assert.equal(await page.evaluate(()=>document.activeElement.id),'info-jokers-title');
  assert.equal(await page.locator('#game-dialog .card').count(),0);
  await page.locator('#info-jump-details').click();assert.equal(await page.evaluate(()=>document.activeElement.id),'info-facts-heading');
  await waitingScreenshot(page,'information-topic-navigation-mobile');
  assert.equal(requests.length,0);assert.deepEqual(errors,[]);
});

test('Offline Recovery keeps the room code and waits for a deliberate return',async t=>{
  const {page,errors}=await fixture(t,{width:390,height:844});
  await page.goto('http://rummy.test/offline.html?room=abcdef123456&next=https://other.test');
  await page.getByRole('heading',{name:'Reconnect to your game.',exact:true}).waitFor();
  assert.equal(await page.locator('#offline-return').getAttribute('href'),'/?room=ABCDEF123456');
  const url=page.url();
  await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:false});window.dispatchEvent(new Event('offline'));});
  assert.match(await page.locator('#offline-status').textContent(),/no network connection/);
  await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:true});window.dispatchEvent(new Event('online'));});
  assert.match(await page.locator('#offline-status').textContent(),/reports a network connection/);assert.equal(page.url(),url);
  assert.match(await page.locator('.offline-round-note').textContent(),/seat may have changed or expired/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await waitingScreenshot(page,'offline-recovery-mobile');
  await page.locator('#offline-return').click();await page.locator('#connection').waitFor();
  assert.deepEqual(errors,[]);
});

for(const viewport of [{width:320,height:760},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1440,height:1000}]){
  test(`shared design keeps utility dialogs consistent at ${viewport.width}px`,async t=>{
    const {page,requests,errors}=await fixture(t,viewport);
    const expected=await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--ui-surface').trim());assert.equal(expected,'#ffffff');
    for(const name of ['Settings','Table info','Standings','View cards','Chat']){
      await open(page,name);
      const metrics=await page.locator('#game-dialog').evaluate(dialog=>{
        const style=getComputedStyle(dialog),title=getComputedStyle(dialog.querySelector('#game-panel-title')),close=dialog.querySelector('.dialog-head [data-close]').getBoundingClientRect();
        return {background:style.backgroundColor,text:title.color,titleImage:title.backgroundImage,width:close.width,height:close.height,overflow:dialog.scrollWidth>dialog.clientWidth};
      });
      assert.equal(metrics.background,'rgb(255, 255, 255)');assert.equal(metrics.text,'rgb(14, 47, 53)');assert.equal(metrics.titleImage,'none');assert.equal(metrics.width,44);assert.equal(metrics.height,44);assert.equal(metrics.overflow,false);
      assert.equal(await page.getByRole('button',{name:'Close table panel',exact:true}).textContent(),'×');
      await waitingScreenshot(page,`consistent-${name.toLowerCase().replaceAll(' ','-')}-${viewport.width}`);
      await close(page);
    }
    await page.locator('[data-home]').click();assert.equal(await page.evaluate(()=>document.activeElement.tagName),'H1');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.equal(requests.length,0);assert.deepEqual(errors,[]);
  });
}

test('show zone is inert until you can declare', async t => {
  const { page, requests, errors } = await fixture(t, { width: 1280, height: 720 });
  const zone = page.locator('.show-zone[data-action="show"]');
  assert.equal(await zone.getAttribute('aria-disabled'), 'true');
  assert.match(await zone.getAttribute('title'), /Draw a card/);
  // aria-disabled keeps it focusable and tappable (Playwright treats it as disabled, so force the tap); it explains instead of acting.
  await zone.click({ force: true });
  assert.match(await page.locator('#toast').innerText(), /Draw a card before you show/);
  await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
  assert.match(await zone.getAttribute('title'), /Select one card/);
  await zone.click({ force: true });
  assert.equal(await page.locator('#confirm-dialog').evaluate(d => d.open), false);
  assert.deepEqual(requests.map(r => r.action), ['draw']); assert.deepEqual(errors, []);
});

test('tapping SHOW HERE with a selected card after drawing sends declare', async t => {
  const { page, requests, errors } = await fixture(t, { width: 1280, height: 720 });
  await page.locator('[data-draw="stock"]').click(); await page.locator('[data-card="drawn"]').waitFor();
  await page.locator('[data-card="drawn"]').click(cardTap);
  const zone = page.locator('.show-zone[data-action="show"]');
  assert.equal(await zone.getAttribute('aria-disabled'), null);
  await zone.click(); await page.locator('#confirm-yes').click();
  await page.locator('#game-dialog[open]').waitFor();
  const declare = requests.find(r => r.action === 'declare');
  assert.equal(declare.action, 'declare'); assert.equal(declare.cardId, 'drawn');
  // The fixture rejects every declaration: your pill shows the bubble.
  await page.locator('.player-pill[data-player-seat="me"] .pill-bubble').waitFor({ state: 'attached' });
  assert.match(await page.locator('.player-pill[data-player-seat="me"] .pill-bubble').textContent(), /Wrong declare/);
  assert.deepEqual(errors, []);
});
