// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
// Run: npm install --no-save playwright && npx playwright install chromium
//      npm run test:ui
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardTap, center, close, fixture, groupIds, liftCard, lobby, makeGroup, open, openAccount, page, phone, pressCard, release, settingsFixture, showHand, waitingScreenshot } from './helpers.mjs';

test('the Suggestion Box opens from the menu and its thank-you state offers another suggestion or home',async t=>{
  const {page,receipts,errors}=await settingsFixture(t,{width:390,height:844});
  await page.locator('[data-home]').click(); await page.locator('[data-home-menu]').click();
  await page.locator('[data-menu="feedback"]').click();
  await page.getByRole('heading',{name:'We’d love to hear from you!',exact:true}).waitFor();
  assert.equal(await page.locator('#feedback-message').getAttribute('placeholder'),'Write your message here');
  // Opened directly, Back closes the page instead of opening My Account.
  assert.equal(await page.locator('.account-page-back').getAttribute('aria-label'),'Back');
  await page.locator('.account-page-back').click();
  assert.equal(await page.locator('#account-pages-dialog').evaluate(d=>d.open),false);
  assert.equal(await page.locator('#profile-dialog').evaluate(d=>d.open),false);
  await page.locator('[data-home-menu]').click(); await page.locator('[data-menu="feedback"]').click();
  await page.locator('#feedback-message').fill('More table themes, please.');
  await page.getByRole('button',{name:'Submit suggestion',exact:true}).click();
  await page.getByRole('heading',{name:'We heard you!',exact:true}).waitFor();
  assert.equal(receipts.size,1);
  assert.match(await page.locator('.feedback-receipt').innerText(),/More table themes, please\./);
  for (const box of await page.locator('.account-page-actions button').evaluateAll(buttons=>buttons.map(b=>b.getBoundingClientRect().height))) assert.ok(box>=44);
  await page.getByRole('button',{name:'Send another suggestion',exact:true}).click();
  assert.equal(await page.locator('#feedback-message').inputValue(),'');
  await page.locator('[data-feedback-last]').click();
  await page.getByRole('button',{name:'Go to home',exact:true}).click();
  assert.equal(await page.locator('#account-pages-dialog').evaluate(d=>d.open),false);
  await page.locator('.home-page').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
});

test('uncertain suggestion save retains the draft and recovers the same receipt on explicit retry',async t=>{
  const {page,receipts,submissions,uncertainSave}=await settingsFixture(t);
  await openAccount(page); await page.locator('.profile-identity').waitFor();
  await page.locator('[data-account-view="feedback"]').click();
  await page.locator('#feedback-message').fill('A better table layout.');
  uncertainSave(); await page.getByRole('button',{name:'Submit suggestion',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#account-page-status').textContent.includes('Could not confirm'));
  assert.equal(await page.locator('#feedback-message').inputValue(),'A better table layout.');
  await page.waitForFunction(()=>!document.querySelector('#feedback-form button[type="submit"]').disabled);
  await page.getByRole('button',{name:'Submit suggestion',exact:true}).click();
  await page.getByRole('heading',{name:'We heard you!',exact:true}).waitFor();
  assert.equal(receipts.size,1); assert.equal(submissions.length,2); assert.equal(submissions[0].id,submissions[1].id);
});

test('local groups stay scoped to a table and Group appears only for two or more selected cards', async t => {
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844},true);
  assert.equal(await page.locator('.hand-tools button').count(),2);
  for (const action of ['undo-arrangement','clear-selection']) assert.equal(await page.locator(`[data-action="${action}"]`).count(),0);
  await page.locator('[data-card="card-0"]').click(cardTap);
  assert.equal(await page.locator('[data-action="group"]').count(),0);
  for(const id of ['card-1','card-2']) await page.locator(`[data-card="${id}"]`).click(cardTap);
  assert.equal(await page.locator('[data-action="group"]').innerText(),'Group (3)');
  await page.locator('[data-action="group"]').click();
  assert.equal(await page.locator('.ungroup').count(),1);
  assert.equal(await page.locator('.hand-scroll .selected').count(),0);
  await page.locator('[data-switch-table="BBBBBB123456"]').click();
  await page.waitForURL('**/?room=BBBBBB123456');
  assert.equal(await page.locator('.ungroup').count(),0);
  await page.locator(`[data-switch-table="${room.code}"]`).click();
  await page.waitForURL(`**/?room=${room.code}`);
  assert.equal(await page.locator('.ungroup').count(),1);
  // Tapping a selected card again unselects it; there is no separate clear button.
  for(const id of ['card-5','card-6']) await page.locator(`[data-card="${id}"]`).click(cardTap);
  assert.equal(await page.locator('[data-action="group"]').innerText(),'Group (2)');
  await page.locator('[data-card="card-6"]').click(cardTap);
  assert.equal(await page.locator('[data-action="group"]').count(),0);
  await page.locator('[data-card="card-5"]').click(cardTap);
  assert.equal(await page.locator('.hand-scroll .selected').count(),0);
  await page.locator('[data-action="sort"]').click();
  assert.deepEqual(await page.locator('.hand-group').evaluateAll(els=>els.map(el=>el.dataset.group)),['0']);
  await page.locator('[data-draw="stock"]').click();
  await page.locator('[data-card="drawn"]').waitFor();
  assert.deepEqual(requests.map(r=>r.action),['draw']); assert.deepEqual(errors,[]);
});

test('dragging a card onto another group moves it', async t => {
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844});
  await makeGroup(page,['card-0','card-1','card-2']); await makeGroup(page,['card-3','card-4']);
  assert.deepEqual(await groupIds(page,'0'),['card-0','card-1','card-2']);
  // Pull the card out of the fan, then carry it to group 1.
  await liftCard(page,'card-0');
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),1);
  assert.equal(await page.locator('body > .drag-ghost').count(),1);
  assert.equal(await page.locator('.new-group-zone').isVisible(),true);
  const target=await center(page.locator('[data-group="1"]'));
  await page.mouse.move(target.x,target.y,{steps:6});
  assert.equal(await page.locator('[data-group="1"].drop-target').count(),1);
  await page.mouse.up();
  assert.deepEqual(await groupIds(page,'0'),['card-1','card-2']);
  // The card lands where the marker was: between the two cards under the pointer.
  assert.deepEqual(await groupIds(page,'1'),['card-3','card-0','card-4']);
  assert.equal(await page.locator('.drag-ghost').count(),0);
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),0);
  assert.equal(await page.locator('.new-group-zone').isVisible(),false);
  assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'),'false');
  assert.match(await page.evaluate(code=>sessionStorage.getItem(`mr-groups-${code}-1`),room.code),/"card-3","card-0","card-4"/);
  // A quick vertical pull starts a drag without waiting; the trailing zone makes a new group.
  await pressCard(page,'card-5');
  const box=await page.locator('[data-card="card-5"]').boundingBox();
  await page.mouse.move(box.x+cardTap.position.x,box.y+cardTap.position.y-30,{steps:3});
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),1);
  const zone=await center(page.locator('.new-group-zone'));
  await page.mouse.move(zone.x,zone.y,{steps:6}); await page.mouse.up();
  assert.deepEqual(await groupIds(page,'2'),['card-5']);
  assert.equal(await page.locator('.ungroup').count(),3);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(requests.length,0); assert.deepEqual(errors,[]);
});

test('a short tap selects, and a sideways mouse pull drags instead of selecting', async t => {
  const {page,requests,errors}=await fixture(t,{width:390,height:844});
  await open(page,'Settings'); await page.getByLabel('Spread out hand cards').check(); await close(page);
  const hand=page.locator('.hand-scroll');
  assert.equal(await hand.evaluate(el=>el.scrollWidth>el.clientWidth),true);
  await page.locator('[data-card="card-0"]').click(cardTap);
  assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),0);
  // A held mouse press without movement is still a tap.
  await pressCard(page,'card-2'); await page.waitForTimeout(300);
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),0);
  await page.mouse.up();
  assert.equal(await page.locator('[data-card="card-2"]').getAttribute('aria-pressed'),'true');
  await page.locator('[data-card="card-2"]').click(cardTap);
  // A sideways pull of more than 8px lifts the card (touch scrolls the hand instead; see the touch tests).
  await pressCard(page,'card-2');
  const box=await page.locator('[data-card="card-2"]').boundingBox();
  await page.mouse.move(box.x+cardTap.position.x+12,box.y+cardTap.position.y+2,{steps:3});
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),1);
  await page.keyboard.press('Escape'); await page.mouse.up();
  assert.equal(await page.locator('.drag-ghost').count(),0);
  assert.equal(await page.locator('[data-card="card-2"]').getAttribute('aria-pressed'),'false');
  assert.equal(await page.locator('[data-card="card-0"]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.ungroup').count(),0);
  assert.equal(requests.length,0); assert.deepEqual(errors,[]);
});

test('a drag lost to a hidden page or a cancelled pointer is aborted and a new drag still works', async t => {
  const {page,requests,errors}=await fixture(t,{width:390,height:844});
  await makeGroup(page,['card-0','card-1','card-2']); await makeGroup(page,['card-3','card-4']);
  const unchanged=async()=>{
    assert.deepEqual(await groupIds(page,'0'),['card-0','card-1','card-2']); assert.deepEqual(await groupIds(page,'1'),['card-3','card-4']);
    assert.equal(await page.locator('.drag-ghost').count(),0); assert.equal(await page.locator('#player-hand-panel.dragging').count(),0);
  };
  // The page is hidden mid-drag; the release never arrives.
  await liftCard(page,'card-0');
  const target=await center(page.locator('[data-group="1"]'));
  await page.mouse.move(target.x,target.y,{steps:6});
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),1);
  await page.evaluate(()=>{ Object.defineProperty(document,'hidden',{configurable:true,get:()=>true}); document.dispatchEvent(new Event('visibilitychange')); });
  await unchanged();
  await page.evaluate(()=>{ delete document.hidden; });
  await page.mouse.up(); await unchanged();
  // A cancelled pointer mid-drag also cleans up.
  await liftCard(page,'card-1');
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),1);
  await page.evaluate(()=>window.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1,pointerType:'mouse',bubbles:true})));
  await unchanged();
  await page.mouse.up(); await unchanged();
  // A drag left over from another pointer is dropped, not completed, when a new pointer starts.
  await liftCard(page,'card-2');
  await page.evaluate(()=>document.querySelector('[data-card="card-5"]').dispatchEvent(new PointerEvent('pointerdown',{pointerId:77,pointerType:'touch',bubbles:true,clientX:1,clientY:1})));
  assert.equal(await page.locator('.drag-ghost').count(),0);
  await page.evaluate(()=>window.dispatchEvent(new PointerEvent('pointercancel',{pointerId:77,pointerType:'touch',bubbles:true})));
  await page.mouse.up(); await unchanged();
  // A fresh drag still starts and completes.
  await page.waitForTimeout(400);
  await liftCard(page,'card-0');
  await page.mouse.move(target.x,target.y,{steps:6}); await page.mouse.up();
  assert.deepEqual(await groupIds(page,'1'),['card-3','card-0','card-4']);
  assert.equal(requests.length,0); assert.deepEqual(errors,[]);
});

for (const [width, height] of [[360, 740], [390, 844], [412, 915], [667, 375], [844, 390]]) {
  test(`hand drag keeps the phone table in view at ${width}x${height}`, async t => {
    const {page,errors}=await fixture(t,{width,height});
    await makeGroup(page,['card-0','card-1','card-2']);
    await liftCard(page,'card-4');
    assert.equal(await page.locator('#player-hand-panel.dragging').count(),1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    for (const selector of ['.deck-area [data-draw="stock"]','.hand-scroll','.new-group-zone','[data-action="discard"]','[data-action="declare"]']) {
      const box=await page.locator(selector).boundingBox();
      assert.ok(box && box.y>=0 && box.y+box.height<=height+1 && box.x>=0 && box.x+box.width<=width+1, `${selector} in view: ${JSON.stringify(box)}`);
    }
    await page.keyboard.press('Escape'); await page.mouse.up();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
  });
}

test('drop outside or on own group leaves arrangement intact', async t => {
  const {page,requests,errors}=await fixture(t,{width:390,height:844});
  await makeGroup(page,['card-0','card-1','card-2']);
  const before=async()=>{assert.deepEqual(await groupIds(page,'0'),['card-0','card-1','card-2']);assert.equal(await groupIds(page,'loose').then(ids=>ids.length),10);};
  // Dropped on the decks.
  await liftCard(page,'card-1');
  const deck=await center(page.locator('.deck-area'));
  await page.mouse.move(deck.x,deck.y,{steps:6}); await page.mouse.up(); await before();
  // Held and released in place: no move, and the release is a slow tap that selects the card.
  await pressCard(page,'card-1'); await page.waitForTimeout(300); await page.mouse.up(); await before();
  assert.equal(await page.locator('[data-card="card-1"]').getAttribute('aria-pressed'),'true');
  // Escape aborts while over another group.
  await liftCard(page,'card-1');
  const loose=await center(page.locator('[data-group="loose"]'));
  await page.mouse.move(loose.x,loose.y,{steps:6}); await page.keyboard.press('Escape');
  assert.equal(await page.locator('.drag-ghost').count(),0);
  assert.equal(await page.locator('#player-hand-panel.dragging').count(),0);
  await page.mouse.up(); await before();
  assert.equal(requests.length,0); assert.deepEqual(errors,[]);
});

test('picked open card explains the restriction before an invalid discard or declaration is sent',async t=>{
  const {page,requests}=await fixture(t,undefined,false,{topDiscard:{id:'drawn',rank:6,suit:'S'}});
  await page.locator('[data-draw="discard"]').click(); await page.locator('[data-card="drawn"]').waitFor();
  await page.locator('[data-card="drawn"]').click(cardTap);
  await page.getByRole('heading',{name:'Choose a different discard',exact:true}).waitFor();
  assert.equal(await page.locator('[data-action="discard"]').isDisabled(),true);
  assert.equal(await page.locator('[data-action="declare"]').isDisabled(),true);
  assert.match(await page.locator('#hand-action-hint').innerText(),/open deck/);
  await page.locator('[data-card="drawn"]').click(cardTap);
  await page.locator('[data-card="card-0"]').click(cardTap);
  assert.equal(await page.locator('[data-action="discard"]').isEnabled(),true);
  await page.locator('[data-action="discard"]').click();
  await page.waitForFunction(()=>document.querySelector('#turn-guide-title').textContent.includes('Friend'));
  assert.deepEqual(requests.map(r=>r.action),['draw','discard']);
});

test('mobile hand position and keyboard focus survive selection and incoming snapshots',async t=>{
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844});
  await open(page,'Settings');await page.getByLabel('Spread out hand cards').check();await close(page);
  await showHand(page);
  const position=await page.locator('.hand-scroll').evaluate(el=>{el.scrollLeft=120;return el.scrollLeft;});
  assert.ok(position>0);
  const visible=await page.locator('.hand-scroll').evaluate(el=>{
    const box=el.getBoundingClientRect();return [...el.querySelectorAll('[data-card]')].find(card=>{const r=card.getBoundingClientRect();return r.left>=box.left+8&&r.right<=box.right-8;}).dataset.card;
  });
  await page.locator(`[data-card="${visible}"]`).click(cardTap);
  assert.ok(Math.abs(await page.locator('.hand-scroll').evaluate(el=>el.scrollLeft)-position)<=1);
  const pageY=await page.evaluate(()=>scrollY);
  room.messages.push({name:'Friend',text:'Still here.',time:Date.now()});room.version++;
  await page.getByText('Still here.',{exact:true}).first().waitFor({state:'attached'});
  assert.ok(Math.abs(await page.locator('.hand-scroll').evaluate(el=>el.scrollLeft)-position)<=1);
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.card),visible);
  assert.ok(Math.abs(await page.evaluate(()=>scrollY)-pageY)<=2);
  assert.equal(requests.length,0); assert.deepEqual(errors,[]);
});

for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1920,height:1080}]){
  test(`turn guide and hand actions remain readable at ${viewport.width}px`,async t=>{
    const f=await fixture(t,viewport,false,{deadline:Date.now()+9000});const {page}=f;
    assert.match(await page.locator('#turn-guide-title').innerText(),/Draw one card/);
    // Your ring in the control bar counts your turn down; the hand footer keeps the same clock for screen readers.
    assert.ok(Number((await page.locator('.control-bar .timer-ring[data-timer="me"]').innerText()).replace('s',''))<=10);
    assert.ok(Number(await page.locator('#turn-progress').getAttribute('value'))<=10);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    f.hold();await page.locator('[data-draw="stock"]').click();
    await page.waitForFunction(()=>document.querySelector('#turn-guide-title').textContent.includes('Sending your action'));
    assert.equal(await page.locator('[data-action="sort"]').isDisabled(),true);
    f.release();await page.locator('[data-card="drawn"]').waitFor();
    await showHand(page);
    await page.locator('[data-card="card-0"]').click(cardTap);
    assert.match(await page.locator('.selection-summary strong').innerText(),/Ace of hearts/);
    await waitingScreenshot(page,`playing-experience-${viewport.width}`);
    f.setOffline(true);await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
    assert.equal(await page.locator('[data-action="discard"]').isDisabled(),true);
    assert.match(await page.locator('#hand-action-hint').innerText(),/fresh snapshot/);
    f.setOffline(false);await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await page.waitForFunction(()=>!document.querySelector('[data-action="discard"]').disabled);
  });
}

test('Joined filters retain table numbers and turn attention opens the right game', async t => {
  const {page,room,rooms,requests,errors}=await fixture(t,{width:390,height:844},true);
  const waiting=rooms.get('BBBBBB123456'); waiting.status='lobby'; waiting.round=0; waiting.hand=[]; waiting.turn=null; waiting.version++;
  await page.locator('[data-home]').click();
  await page.locator('[data-home-tab="joined"]').click();
  await page.waitForFunction(()=>document.querySelector('.home-table-state')?.textContent==='Your turn'&&document.querySelectorAll('.home-table-state')[1]?.textContent==='Waiting for players');
  await page.locator('[data-home-filter="lobby"]').click();
  assert.deepEqual(await page.locator('.home-table h3').allTextContents(),['Table 2']);
  await page.locator('[data-home-filter="finished"]').click();
  await page.getByText('No tables match this filter',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Show all tables',exact:true}).click();
  assert.equal(await page.locator('.home-table').count(),2);
  await page.locator('[data-home-filter="your-turn"]').click();
  assert.deepEqual(await page.locator('.home-table h3').allTextContents(),['Table 1']);
  await waitingScreenshot(page,'joined-turn-filter-mobile');
  await page.locator(`[data-attention-table="${room.code}"]`).click();
  await page.locator('[data-card="card-0"]').waitFor();
  // The control bar's chips: the playing table's ring counts down, the waiting table's stays empty.
  await page.waitForFunction(code=>/^\d+s$/.test(document.querySelector(`[data-table-ring="${code}"]`)?.textContent||''),room.code);
  assert.equal(await page.locator('[data-table-ring="BBBBBB123456"]').textContent(),'');
  assert.equal(requests.length,0); assert.deepEqual(errors,[]);
});

test('new chat messages respect reading position and count peers with the same name',async t=>{
  const messages=Array.from({length:30},(_,i)=>({id:`baseline-${i}`,playerId:'other',name:'Me',text:`History ${i}`,time:Date.now()+i}));
  const {page,room,requests,errors}=await fixture(t,{width:390,height:844},false,{messages});
  await open(page,'Chat');
  await page.locator('#dialog-messages').evaluate(el=>{el.scrollTop=0;el.dispatchEvent(new Event('scroll'));});
  await page.locator('#dialog-chat-input').fill('Keep this draft');
  await page.locator('#dialog-chat-input').evaluate(el=>el.setSelectionRange(2,7));
  room.messages.push({id:'peer-update',playerId:'other',name:'Me',text:'New peer message',time:Date.now()});room.version++;
  await page.locator('#dialog-messages').getByText('New peer message',{exact:true}).waitFor({state:'attached'});
  assert.equal(await page.locator('#dialog-messages').evaluate(el=>el.scrollTop),0);
  assert.deepEqual(await page.locator('#dialog-chat-input').evaluate(el=>[el.selectionStart,el.selectionEnd]),[2,7]);
  assert.equal(await page.locator('#chat-unread-count').textContent(),'1');
  await page.locator('#dialog-chat-latest').click();
  await page.waitForFunction(()=>document.querySelector('#chat-unread-count').hidden);
  assert.equal(await page.locator('#dialog-messages').evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop<2),true);
  assert.equal(await page.locator('#dialog-chat-input').inputValue(),'Keep this draft');
  await waitingScreenshot(page,'chat-latest-mobile');
  assert.equal(requests.length,0);assert.deepEqual(errors,[]);
});

test('sidebar chat keeps its draft selection and older history through an update',async t=>{
  const messages=Array.from({length:30},(_,i)=>({id:`sidebar-${i}`,playerId:'other',name:'Friend',text:`Sidebar history ${i}`,time:Date.now()+i}));
  // The sidebar shows in the waiting room; during play every size opens chat from the Chat tab instead.
  const {page,room,errors}=await fixture(t,{width:768,height:1024},false,{messages,status:'lobby',round:0,hand:[]});
  await page.locator('#chat-input').fill('Keep selected words');
  await page.locator('#chat-input').evaluate(el=>el.setSelectionRange(5,13));
  await page.locator('#messages').evaluate(el=>{el.scrollTop=0;el.dispatchEvent(new Event('scroll'));});
  room.messages.push({id:'sidebar-new',playerId:'other',name:'Friend',text:'Sidebar new message',time:Date.now()});room.version++;
  await page.locator('#messages').getByText('Sidebar new message',{exact:true}).waitFor({state:'attached'});
  assert.equal(await page.locator('#messages').evaluate(el=>el.scrollTop),0);
  assert.deepEqual(await page.locator('#chat-input').evaluate(el=>[el.selectionStart,el.selectionEnd]),[5,13]);
  await page.locator('#sidebar-chat-latest').click();
  assert.equal(await page.locator('#messages').evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop<2),true);
  assert.equal(await page.locator('#chat-input').inputValue(),'Keep selected words');assert.deepEqual(errors,[]);
});

for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1920,height:1080}]){
  test(`Round Results explain personal penalties and allow a rematch at ${viewport.width}px`,async t=>{
    const result={winner:'me',winnerName:'Me',reason:'declaration',groups:[],scores:[{id:'me',name:'Me',penalty:0,total:15,hand:[]},{id:'other',name:'Friend',penalty:40,total:50,hand:[]}],pointsAward:{eligible:true,winner:'me',amount:100}};
    const {page,requests,errors}=await fixture(t,viewport,false,{status:'finished',result});
    await page.getByRole('region',{name:'Your round summary',exact:true}).waitFor();
    assert.match(await page.locator('.personal-round').innerText(),/You won this round/);
    assert.match(await page.locator('.personal-round').innerText(),/Play points won\s*\+100/);
    assert.match(await page.locator('.win-points').innerText(),/Me collects \+100 play points/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await waitingScreenshot(page,`round-results-${viewport.width}`);
    await page.locator('[data-review-round]').click();
    await page.getByRole('dialog',{name:'Table standings',exact:true}).waitFor();await close(page);
    await page.locator('[data-results-home]').click();await page.locator('.home-page').waitFor();
    await page.locator('[data-home-filter="finished"]').click();
    await page.locator('[data-switch-table="ABCDEF123456"]').click();
    // Hand cards stay visible after a finished round, so wait for the results to clear instead.
    await page.locator('[data-action="start"]').click();await page.locator('.personal-round').waitFor({state:'detached'});
    await page.locator('[data-card="card-0"]').waitFor();
    assert.equal(await page.locator('.personal-round').count(),0);
    assert.deepEqual(requests.map(r=>r.action),['start']);assert.deepEqual(errors,[]);
  });
}
