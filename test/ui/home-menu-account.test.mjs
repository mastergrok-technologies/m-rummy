// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
// Run: npm install --no-save playwright && npx playwright install chromium
//      npm run test:ui
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountFixture, close, fixture, lobby, open, openAccount, page, phone, settingsFixture, until, waitingScreenshot } from './helpers.mjs';

for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }]) {
  test(`Figma home cards, bottom tabs and dock fit ${viewport.width}px with 44px targets`, async t => {
    const { page, room, rooms, errors } = await fixture(t, viewport, true);
    rooms.get('BBBBBB123456').turn = 'other';
    await page.locator('[data-home]').click();
    await page.waitForFunction(() => document.querySelectorAll('.home-table').length === 2);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // Cards: your-turn table first, seats filled out of six, Play for a round in progress.
    const first = page.locator('.home-table').first();
    assert.match(await first.getAttribute('class'), /home-table-urgent/);
    assert.equal(await first.locator('h3').innerText(), 'Table 1');
    assert.equal(await first.locator('.home-seats i').count(), 6);
    assert.equal(await first.locator('.home-seats i.occupied').count(), 2);
    assert.equal(await first.locator(`[data-switch-table="${room.code}"]`).innerText(), 'Play');
    await page.waitForFunction(code => /Your turn · \d+s/.test(document.querySelector(`[data-table-clock="${code}"]`)?.textContent), room.code);
    // The tab bar is pinned to the bottom edge, with Create/Join right above it.
    const tabs = await page.locator('.home-tabs').boundingBox(), actions = await page.locator('.home-actions').boundingBox();
    assert.ok(Math.abs(tabs.y + tabs.height - viewport.height) <= 1, `tab bar at the bottom: ${JSON.stringify(tabs)}`);
    assert.ok(actions.y + actions.height <= tabs.y + 1, 'actions sit above the tabs');
    for (const selector of ['[data-home-tab="points"]', '[data-home-tab="joined"]', '[data-home-entry="create"]', '[data-home-entry="join"]', '.home-balance', '.home-avatar', '[data-home-rules]', `[data-switch-table="${room.code}"]`, '[data-home-filter="all"]', '[data-home-filter="your-turn"]', '[data-attention-table]']) {
      const box = await page.locator(selector).first().boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44, `${selector} is at least 44px: ${JSON.stringify(box)}`);
    }
    // Scrolled to the end, the dock never covers the last card.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    const last = await page.locator('.home-table').last().boundingBox(), dock = await page.locator('.home-dock').boundingBox();
    assert.ok(last.y + last.height <= dock.y, `last card clear of the dock: ${JSON.stringify({ last, dock })}`);
    // Tabs switch in place.
    await page.locator('[data-home-tab="points"]').click();
    await page.locator('.home-stats').waitFor();
    assert.equal(await page.locator('[data-home-tab="points"]').getAttribute('aria-current'), 'page');
    assert.equal(await page.locator('[data-home-tab="joined"]').getAttribute('aria-current'), 'false');
    assert.equal(await page.locator('.home-filters').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator('[data-home-tab="joined"]').click();
    await page.locator('.home-filters').waitFor();
    assert.equal(await page.locator('[data-home-tab="joined"]').getAttribute('aria-current'), 'page');
    assert.equal(await page.locator('.home-stats').count(), 0);
    assert.doesNotMatch(await page.locator('.home-page').innerText(), /₹/);
    await waitingScreenshot(page, `home-figma-joined-${viewport.width}`);
    assert.deepEqual(errors, []);
  });
}

test('the empty joined tab shows the clock state and hides filters until a table exists', async t => {
  const { page, errors } = await fixture(t, { width: 390, height: 844 }, false, {}, { empty: true });
  await page.locator('[data-home-tab="joined"]').click();
  await page.locator('.home-empty-none svg').waitFor();
  assert.equal(await page.locator('.home-empty-none strong').innerText(), 'No joined tables');
  assert.equal(await page.locator('.home-filters').isVisible(), false);
  assert.equal(await page.locator('#home-turn-attention').isVisible(), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
});

test('the side menu opens from the hamburger, traps focus, closes on Esc and backdrop and returns focus', async t => {
  const { page, errors } = await accountFixture(t, { width: 390, height: 844 });
  await page.locator('[data-home]').click(); await page.locator('.home-dock').waitFor();
  const burger = page.locator('[data-home-menu]');
  assert.equal(await burger.getAttribute('aria-expanded'), 'false');
  await burger.click();
  await page.locator('#menu-dialog[open]').waitFor();
  assert.equal(await burger.getAttribute('aria-expanded'), 'true');
  assert.match(await page.locator('.menu-identity').innerText(), /^Me\s*@/);
  assert.deepEqual(await page.locator('[data-menu]').evaluateAll(rows => rows.map(row => row.dataset.menu)), ['account', 'friends', 'history', 'rounds', 'leaderboard', 'learn', 'rules', 'feedback', 'phone', 'sign-out']);
  assert.doesNotMatch(await page.locator('#menu-dialog').innerText(), /₹|Refer|Premium|Wallet|Responsible/i);
  for (const box of await page.locator('#menu-dialog button').evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect().height))) assert.ok(box >= 44, `menu target ${box}px`);
  // Tab from the last control wraps to the first, and Shift+Tab from the first wraps back.
  await page.locator('[data-menu="sign-out"]').focus(); await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.close), 'menu-dialog');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.menu), 'sign-out');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#menu-dialog').evaluate(d => d.open), false);
  // The close event is dispatched after Escape returns; wait for it rather than racing it.
  await page.waitForFunction(() => document.querySelector('[data-home-menu]').getAttribute('aria-expanded') === 'false');
  assert.equal(await page.evaluate(() => document.activeElement.hasAttribute('data-home-menu')), true);
  await burger.click(); await page.locator('#menu-dialog[open]').waitFor();
  await page.mouse.click(380, 400);
  assert.equal(await page.locator('#menu-dialog').evaluate(d => d.open), false);
  await burger.click(); await page.locator('[data-menu="account"]').click();
  await page.locator('.profile-identity').waitFor();
  assert.equal(await page.locator('#menu-dialog').evaluate(d => d.open), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
});

test('the side menu signs out through the same flow as the profile', async t => {
  const { page, errors } = await accountFixture(t, { width: 390, height: 844 });
  await page.locator('[data-home]').click(); await page.locator('[data-home-menu]').click();
  await page.locator('[data-menu="sign-out"]').click();
  await page.locator('#toast', { hasText: 'Signed out' }).waitFor();
  assert.equal(await page.locator('#menu-dialog').evaluate(d => d.open), false);
  assert.deepEqual(errors, []);
});

test('the Joined badge is hidden with no tables', async t => {
  const { page, errors } = await fixture(t, { width: 390, height: 844 }, false, {}, { empty: true });
  assert.equal(await page.locator('[data-home-tab="joined"] span').isVisible(), false);
  assert.deepEqual(errors, []);
});

for (const viewport of [{width:390,height:844},{width:1280,height:800}]) {
  test(`Learn Rummy cards open the tutorial steps and the rules at ${viewport.width}px`, async t => {
    const { page, errors } = await accountFixture(t, viewport);
    await page.locator('[data-home]').click(); await page.locator('[data-home-menu]').click();
    await page.locator('[data-menu="learn"]').click();
    await page.locator('#learn-dialog[open]').waitFor();
    assert.equal(await page.locator('.learn-card-tile').count(), 3);
    assert.doesNotMatch(await page.locator('#learn-dialog').innerText(), /video|watch|₹/i);
    for (const [button, step] of [['Learn penalty scoring', '5'], ['Start the How to play tutorial', '1'], ['Try sets and sequences', '2']]) {
      await page.getByRole('button', { name: button, exact: true }).click();
      await page.locator('#tutorial-dialog[open]').waitFor();
      assert.equal(await page.locator('#tutorial-dialog').getAttribute('data-step'), step);
      await page.getByRole('button', { name: 'Close tutorial', exact: true }).click();
      // Closing the tutorial returns to Learn Rummy, which stayed open underneath.
      assert.equal(await page.locator('#learn-dialog').evaluate(d => d.open), true);
    }
    for (const box of await page.locator('#learn-dialog button').evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect().height))) assert.ok(box >= 44, `learn target ${box}px`);
    await page.locator('[data-learn-rules]').click(); await page.locator('#rules-dialog[open]').waitFor();
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    assert.equal(await page.locator('#learn-dialog').evaluate(d => d.open), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
  });
}

test('menu, sheets and account pages never overflow sideways at 320px', async t => {
  const { page, errors } = await accountFixture(t, { width: 320, height: 640 });
  const fits = async (id, label) => {
    await page.locator(`#${id}[open]`).waitFor();
    const result = await page.evaluate(id => { const d = document.getElementById(id); return { doc: document.documentElement.scrollWidth <= innerWidth, dialog: d.scrollWidth <= d.clientWidth + 1, right: d.getBoundingClientRect().right <= innerWidth + 0.5 }; }, id);
    assert.deepEqual(result, { doc: true, dialog: true, right: true }, label);
  };
  await page.locator('[data-home]').click(); await page.locator('.home-dock').waitFor();
  await page.locator('[data-home-menu]').click(); await fits('menu-dialog', 'menu'); await page.keyboard.press('Escape');
  for (const entry of ['create', 'join']) { await page.locator(`[data-home-entry="${entry}"]`).click(); await fits('tables-dialog', entry); await page.keyboard.press('Escape'); }
  await page.locator('[data-home-rules]').click(); await fits('learn-dialog', 'learn'); await page.keyboard.press('Escape');
  await page.locator('.home-avatar').click(); await page.locator('.profile-identity').waitFor(); await fits('profile-dialog', 'my account');
  await page.locator('[data-avatar-sheet]').click(); await fits('avatar-dialog', 'avatar'); await page.keyboard.press('Escape');
  await page.locator('#profile-content [data-account-view="username"]').click(); await fits('account-pages-dialog', 'username'); await page.keyboard.press('Escape');
  await page.locator('#profile-content [data-profile-view="history"]').click(); await page.locator('.profile-event').first().waitFor();
  await page.locator('.profile-event summary').first().click(); await fits('profile-dialog', 'passbook');
  await page.locator('#profile-content [data-history-filter="all"]').waitFor();
  await page.getByRole('button', { name: 'Back to My Account', exact: true }).click(); await page.locator('#profile-content [data-account-view="feedback"]').click();
  await fits('account-pages-dialog', 'suggestion');
  assert.deepEqual(errors, []);
});

test('home dock opens the create and join flows, the i opens Learn Rummy and the avatar the profile', async t => {
  const { page, errors } = await accountFixture(t, { width: 390, height: 844 });
  await page.locator('[data-home]').click();
  await page.locator('.home-dock').waitFor();
  await page.locator('[data-home-entry="create"]').click();
  await page.locator('#tables-dialog[open]').waitFor();
  assert.equal(await page.locator('#table-setup-summary').isVisible(), true);
  assert.equal(await page.locator('#new-table-code-row').isVisible(), false);
  await page.keyboard.press('Escape');
  await page.locator('[data-home-entry="join"]').click();
  await page.locator('#tables-dialog[open]').waitFor();
  assert.equal(await page.locator('#new-table-code-row').isVisible(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'new-table-code');
  await page.keyboard.press('Escape');
  await page.locator('[data-home-rules]').click();
  await page.locator('#learn-dialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.home-avatar').click();
  await page.locator('.profile-identity').waitFor();
  assert.match(await page.locator('.home-balance').innerText(), /12,100/);
  assert.deepEqual(errors, []);
});

test('invite links prefill the shared join form from an empty lobby', async t => {
  const { page } = await fixture(t, undefined, false, {}, { empty: true, invite: 'DDDDDD123456' });
  await page.locator('#tables-dialog[open]').waitFor();
  assert.equal(await page.locator('#new-table-code').inputValue(), 'DDDDDD123456');
  assert.notEqual(await page.locator('#new-table-code').getAttribute('required'), null);
});

test('home respects the table cap and resynchronizes before actions after disconnection', async t => {
  const f = await fixture(t, undefined, true); const { page } = f;
  await page.locator('[data-home]').click();
  await page.locator('[data-home-entry="create"]').click();
  await page.locator('#table-entry-submit').click();
  await page.waitForURL('**/?room=CCCCCC123456');
  await page.locator('[data-home]').click();
  assert.equal(await page.locator('[data-home-entry="join"]').isDisabled(), true);
  assert.equal(await page.locator('[data-home-entry="create"]').isDisabled(), true);
  f.setOffline(true); await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  assert.equal(await page.locator('[data-switch-table]').first().isDisabled(), true);
  f.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForFunction(() => !document.querySelector('[data-switch-table]').disabled);
  assert.equal(await page.locator('[data-home-entry="create"]').isDisabled(), true);
  assert.equal(await page.locator('.home-table').count(), 3);
});

for (const viewport of [{width:390,height:844}, {width:768,height:1024}, {width:1920,height:1080}]) {
  test(`account avatar and round history stay usable at ${viewport.width}px`, async t => {
    const { page, profile, errors } = await accountFixture(t, viewport);
    await openAccount(page);
    await page.locator('.profile-identity').waitFor();
    assert.equal(await page.locator('#profile-page-title').innerText(), 'My Account');
    // Change Avatar is a sheet over My Account with a live preview.
    await page.getByRole('button', {name:'Change avatar',exact:true}).click();
    await page.locator('#avatar-dialog[open]').waitFor();
    await page.getByLabel('Avatar 3', {exact:true}).check();
    assert.match(await page.locator('.avatar-preview').getAttribute('src'), /avatar-3.svg$/);
    await page.getByRole('button', {name:'Update avatar',exact:true}).click();
    await page.waitForFunction(() => document.querySelector('#avatar-status').textContent.includes('saved to your account'));
    assert.equal(profile.avatar, 3);
    assert.equal(await page.locator('#avatar-dialog').evaluate(d => d.open), false);
    await page.locator('#toast.success', {hasText:'Avatar updated successfully'}).waitFor();
    assert.match(await page.locator('.profile-portrait').getAttribute('src'), /avatar-3.svg$/);
    // Points history is the Passbook page inside the same dialog; its back arrow returns to My Account.
    await page.locator('[data-profile-view="history"]').first().click();
    await page.locator('[data-history-filter="win"]').waitFor();
    assert.equal(await page.locator('#profile-page-title').innerText(), 'Points history');
    assert.ok(await page.locator('.passbook-date').count() >= 1, 'entries sit under date headers');
    assert.match(await page.locator('.event-amount').first().innerText(), /^\+100/);
    await page.locator('[data-history-filter="win"]').click();
    await page.waitForFunction(() => document.querySelector('[data-history-filter="win"]').getAttribute('aria-current') === 'page');
    await page.locator('[data-profile-page="older"]').click();
    await page.waitForFunction(() => document.querySelector('.history-pages').textContent.includes('21–21'));
    await page.locator('.profile-event summary').click();
    assert.match(await page.locator('.profile-event-detail').innerText(), /Your round penalty/);
    assert.equal(await page.locator('#profile-dialog [data-card]').count(), 0);
    assert.equal(await page.locator('#profile-dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
    await page.locator('#profile-dialog img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    await waitingScreenshot(page, `account-avatar-history-${viewport.width}`);
    await page.locator('[data-history-filter="loss"]').click();
    await page.getByText('No activity in this category yet. Your completed rounds will appear here.').waitFor();
    assert.match(await page.locator('.history-pages').innerText(), /0–0 of 0/);
    await page.getByRole('button', {name:'Back to My Account',exact:true}).click();
    await page.locator('.profile-identity').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.profileView), 'history');
    await page.locator('[data-close="profile-dialog"]').click();
    assert.match(await page.locator('[data-avatar-player="me"]').first().getAttribute('src'), /avatar-3.svg$/);
    await page.reload(); await page.locator('#connection').waitFor();
    await openAccount(page);
    await page.locator('.profile-identity').waitFor();
    assert.match(await page.locator('.profile-portrait').getAttribute('src'), /avatar-3.svg$/);
    assert.deepEqual(errors, []);
  });
}

test('a tables poll updates the home balance and profile button in place after a win elsewhere', async t => {
  const f = await fixture(t, { width: 390, height: 844 }, false, {}, { empty: true }); const { page } = f;
  await page.locator('.home-balance').waitFor();
  assert.match(await page.locator('.home-balance').innerText(), /10,000/);
  assert.match(await page.locator('#profile-button').innerText(), /10,000 pts/);
  await page.evaluate(() => { document.querySelector('.home-heading h1').dataset.sentinel = 'kept'; });
  // A win settles at a table this player is not looking at; only the poll can tell them.
  f.room.account = { ...f.room.account, points: 10100, wins: 1, roundsPlayed: 1 };
  await page.waitForFunction(() => document.querySelector('.home-balance [data-account-figure="points"]').textContent === '10,100');
  await page.waitForFunction(() => document.querySelector('#profile-button').textContent.includes('10,100 pts'));
  // Patched in place: the page itself was not re-rendered.
  assert.equal(await page.locator('.home-heading h1').getAttribute('data-sentinel'), 'kept');
  assert.deepEqual(f.errors, []);
});

test('the table header balance follows polls without a new table version', async t => {
  const f = await fixture(t); const { page } = f;
  await page.locator('.table-header-info').waitFor({ state: 'attached' });
  assert.match(await page.locator('.table-header-info').textContent(), /10,000 pts/);
  const version = f.room.version;
  f.room.account = { ...f.room.account, points: 10300 };
  await page.waitForFunction(() => document.querySelector('.table-header-info').textContent.includes('10,300 pts'));
  assert.match(await page.locator('#profile-button').innerText(), /10,300 pts/);
  assert.equal(f.room.version, version); assert.deepEqual(f.errors, []);
});

test('an open profile refreshes its balance, stats and history once when a win settles', async t => {
  const f = await accountFixture(t, { width: 390, height: 844 }); const { page, profile } = f;
  let profileLoads = 0; page.on('request', request => { if (new URL(request.url()).pathname === '/api/profile' && request.method() === 'GET') profileLoads++; });
  await openAccount(page);
  await page.locator('.profile-identity').waitFor();
  assert.match(await page.locator('.points-total strong').innerText(), /12,100/);
  await page.waitForTimeout(1500); assert.equal(profileLoads, 1);
  Object.assign(profile, { points: 12200, wins: 22, roundsPlayed: 22 }); f.room.account = { ...profile };
  await page.waitForFunction(() => document.querySelector('.points-total strong').textContent === '12,200');
  await page.waitForFunction(() => document.querySelector('[data-account-figure="wins"]').textContent === '22');
  assert.equal(await page.locator('[data-account-figure="earned"]').innerText(), '2,200');
  await page.waitForTimeout(3000);
  // One history refresh for the new balance, not one per poll.
  assert.equal(profileLoads, 2); assert.equal(await page.locator('#profile-dialog').evaluate(d => d.open), true);
  assert.deepEqual(f.errors, []);
});

test('rejected avatar saves keep the selection and allow a deliberate retry', async t => {
  const f = await accountFixture(t); const {page, profile} = f;
  await openAccount(page); await page.locator('.profile-identity').waitFor();
  await page.getByRole('button', {name:'Change avatar',exact:true}).click();
  await page.getByLabel('Avatar 4', {exact:true}).check();
  f.failSave(); await page.getByRole('button', {name:'Update avatar',exact:true}).click();
  await page.waitForFunction(() => document.querySelector('#avatar-status').textContent.includes('Could not confirm'));
  assert.equal(profile.avatar, null);
  assert.equal(await page.locator('#avatar-dialog').evaluate(d => d.open), true);
  await page.locator('#toast.error').waitFor();
  assert.equal(await page.getByLabel('Avatar 4', {exact:true}).isChecked(), true);
  assert.equal(await page.getByRole('button', {name:'Update avatar',exact:true}).isEnabled(), true);
  await page.getByRole('button', {name:'Update avatar',exact:true}).click();
  await page.waitForFunction(() => document.querySelector('#avatar-status').textContent.includes('saved to your account'));
  assert.equal(profile.avatar, 4);
});

for (const viewport of [{width:360,height:800},{width:768,height:1024},{width:1920,height:1080}]) {
  test(`next account pages support username, suggestions and confirmation at ${viewport.width}px`, async t => {
    const {page,receipts,profile,errors}=await settingsFixture(t,viewport);
    await openAccount(page); await page.locator('.profile-identity').waitFor();
    await page.locator('[data-account-view="username"]').click();
    await page.getByRole('heading',{name:'Change Username',exact:true}).waitFor();
    // Change Username is a sheet over My Account, which stays open underneath.
    assert.equal(await page.locator('#profile-dialog').evaluate(d => d.open), true);
    await page.locator('#new-username').fill('updated_name');
    await page.locator('#rename-password').fill('wrong-password');
    await page.getByRole('button',{name:'Save username',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#account-page-status').textContent.includes('Incorrect'));
    assert.equal(await page.locator('#new-username').inputValue(),'updated_name');
    assert.equal(await page.locator('#rename-password').inputValue(),'');
    await page.locator('#rename-password').fill('test-password-long');
    await page.getByRole('button',{name:'Save username',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#account-page-status').textContent.includes('Username saved'));
    assert.equal(profile.username,'updated_name');
    assert.equal(await page.locator('#account-pages-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await waitingScreenshot(page,`username-${viewport.width}`);
    await page.locator('#toast.success',{hasText:'Username updated successfully'}).waitFor();
    await page.locator('[data-close="account-pages-dialog"]').click();
    await page.locator('.profile-handle').filter({hasText:'@updated_name'}).waitFor();
    await page.waitForFunction(()=>document.activeElement?.dataset.accountView==='username');
    await page.locator('[data-account-view="feedback"]').click();
    await page.getByRole('heading',{name:'Suggestion Box',exact:true}).waitFor();
    await page.locator('#feedback-category').selectOption('issue');
    await page.locator('#feedback-message').fill('<script>alert(1)</script> Improve the table layout.');
    await waitingScreenshot(page,`suggestion-form-${viewport.width}`);
    await page.getByRole('button',{name:'Submit suggestion',exact:true}).click();
    await page.getByRole('heading',{name:'We heard you!',exact:true}).waitFor();
    assert.equal(receipts.size,1);
    assert.match(await page.locator('.feedback-receipt blockquote').innerText(),/<script>alert\(1\)<\/script>/);
    assert.equal(await page.locator('.feedback-receipt script').count(),0);
    assert.equal(await page.locator('#account-pages-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await waitingScreenshot(page,`suggestion-confirmation-${viewport.width}`);
    await page.locator('[data-feedback-new]').click();
    assert.equal(await page.locator('#feedback-message').inputValue(),'');
    await page.locator('[data-feedback-last]').click();
    await page.getByRole('heading',{name:'We heard you!',exact:true}).waitFor();
    assert.equal(receipts.size,1); assert.deepEqual(errors,[]);
  });
}
