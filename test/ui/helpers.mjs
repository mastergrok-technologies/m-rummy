/** Shared fixtures and helpers for the ui tests. */
// Deterministic browser fixtures exercise presentation only. PHP/HTTP tests cover rules.
// Run: npm install --no-save playwright && npx playwright install chromium
//      npm run test:ui
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

export const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
export async function fixture(t, viewport = { width: 1920, height: 1080 }, multi = false, initial = {}, entry = {}) {
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport, ...(entry.touch ? { hasTouch: true } : {}) });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  if (entry.init) await page.addInitScript(entry.init, entry.initArg);
  const hand = Array.from({ length: 13 }, (_, i) => ({ id: `card-${i}`, rank: i + 1, suit: 'H' }));
  const room = { code: 'ABCDEF123456', version: 1, round: 1, status: 'playing', phase: 'draw', me: 'me', host: 'me', turn: 'me', deadline: Date.now() + 60000, hand,
    players: [{ id: 'me', name: 'Me', total: 0, turns: 0, count: 13 }, { id: 'other', name: 'Friend', total: 10, count: 13 }],
    indicator: { id: 'wild', rank: 5, suit: 'C' }, wildRank: 5, stockCount: 70, topDiscard: { id: 'discard', rank: 6, suit: 'S' }, messages: [], activity: [], history: [], account: { name: 'Me', points: 10000 } };
  Object.assign(room, initial);
  const rooms = new Map(entry.empty ? [] : [[room.code, room]]);
  if (multi) rooms.set('BBBBBB123456', { ...structuredClone(room), code: 'BBBBBB123456', deadline: Date.now() + 45000, hand: hand.map(c => ({ ...c, suit: 'S' })), messages: [] });
  const requests = [];
  let offline = false, hold = false, held, holdPoll = false, pollStarted, releasePoll, rejectChat = false;
  await page.route('http://rummy.test/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith('/api/')) {
      if (offline) return route.abort();
      if (path === '/api/session') return route.fulfill({ json: { csrf: 'test', room: room.code, rooms: [...rooms.keys()], tableLimit: 3, account: room.account } });
      if (path === '/api/tables') {
        const active = rooms.get(new URL(route.request().url()).searchParams.get('code'));
        const tables = [...rooms.values()].map(r => ({ code: r.code, version: r.version, round: r.round, status: r.status, phase: r.phase, deadline: r.deadline, yourTurn: r.turn === r.me, dropped: false, playerCount: r.players.length }));
        const payload = structuredClone({ tables, active: active ? { ...active, serverTime: Date.now() } : null, account: room.account, tableLimit: 3, serverTime: Date.now() });
        if (holdPoll) { holdPoll = false; pollStarted?.(); await new Promise(r => { releasePoll = r; }); }
        return route.fulfill({ json: payload });
      }
      if (path === '/api/create' || path === '/api/join') {
        const input = route.request().postDataJSON();
        if (path === '/api/join' && input.password !== 'friends') return route.fulfill({ status: 400, json: { error: 'Incorrect room password.' } });
        const code = path === '/api/join' ? input.code : 'CCCCCC123456';
        if (rooms.size >= 3) return route.fulfill({ status: 400, json: { error: 'You can join up to 3 tables.' } });
        const next = { ...structuredClone(room), code, status: 'lobby', phase: 'draw', round: 0, version: 1, hand: [], messages: [], players: [room.players[0]], mode: input.mode || 'points', target: input.target || 0, game: null };
        if (path === '/api/create') requests.push({ create: input });
        rooms.set(code, next); return route.fulfill({ json: { ...next, serverTime: Date.now() } });
      }
      if (path === '/api/action') {
        const input = route.request().postDataJSON(); requests.push(input);
        if (hold) await new Promise(r => { held = r; });
        const target = rooms.get(input.code);
        if (input.action === 'leave') { rooms.delete(input.code); return route.fulfill({ json: { left: true } }); }
        if (input.action === 'chat' && rejectChat) { rejectChat = false; return route.fulfill({ status: 400, json: { error: 'Chat is temporarily unavailable.' } }); }
        if (input.action === 'declare') return route.fulfill({ status: 400, json: { error: 'Your hand needs a pure sequence.' } });
        // Arrange is read-only on the server: a grouping of your own hand, no version change.
        if (input.action === 'arrange') return route.fulfill({ json: entry.arrange || { valid: false, deadwood: 0, groups: [{ type: 'pure', ids: ['card-0', 'card-1', 'card-2'] }, { type: 'sequence', ids: ['card-3', 'card-4', 'card-5', 'card-6'] }, { type: 'set', ids: ['card-7', 'card-8', 'card-9'] }], loose: ['card-10', 'card-11', 'card-12'] } });
        if (input.action === 'setMode') { target.mode = input.mode; target.target = input.target; }
        if (input.action === 'newGame') { target.status = 'lobby'; target.game = null; target.result = null; target.hand = []; target.players.forEach(p => { p.total = 0; p.eliminated = 0; }); }
        if (input.action === 'addBot') target.players.push({ id: `bot-${target.players.length}`, name: 'Practice bot', bot: true, level: input.level, total: 0, count: 0, turns: 0 });
        if (input.action === 'removeBot') target.players = target.players.filter(p => p.id !== input.playerId);
        if (input.action === 'start') { target.status = 'playing'; target.round = (target.round || 0) + 1; target.result = null; target.phase = 'draw'; target.drawnOpen = null; target.deadline = Date.now() + 60000; target.hand = hand; }
        if (input.action === 'draw') { const drawn = input.source === 'discard' ? target.topDiscard : { id: 'drawn', rank: 2, suit: 'S' }; target.phase = 'discard'; target.drawnOpen = input.source === 'discard' ? drawn.id : null; target.hand = [...target.hand, drawn]; }
        if (input.action === 'discard') { target.hand = target.hand.filter(c => c.id !== input.cardId); target.turn = 'other'; target.phase = 'draw'; target.deadline = Date.now() + 60000; }
        if (input.action === 'chat') target.messages.push({ id: `m${requests.length}`, name: 'Me', playerId: target.me, text: input.text, time: Date.now() });
        target.version++;
        return route.fulfill({ json: { ...target, serverTime: Date.now() } });
      }
      return route.fulfill({ json: { ...room, serverTime: Date.now() } });
    }
    try {
      const file = path === '/' ? 'index.html' : path.slice(1);
      const contentType = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.png') ? 'image/png' : 'text/html';
      return route.fulfill({ body: await readFile(resolve('public', file)), contentType });
    } catch { return route.fulfill({ status: 404 }); }
  });
  await page.goto(`http://rummy.test/${entry.invite ? `?room=${entry.invite}` : ''}`);
  await page.locator(entry.empty ? '.home-page' : '#connection').waitFor();
  return { page, room, rooms, requests, errors, rejectNextChat: () => { rejectChat = true; }, holdNextPoll: () => { holdPoll = true; return new Promise(r => { pollStarted = r; }); }, releasePoll: () => releasePoll?.(), setOffline: value => { offline = value; }, hold: () => { hold = true; }, release: () => { hold = false; held?.(); } };
}
// During play the Figma table keeps only Home, Refresh, View cards, Settings and Chat on screen; the other
// table tools are rows in the Settings sheet. open() taps the on-screen button, or goes through Settings.
export const settingsTools = { 'Standings': '[data-settings-panel="standings"]', 'Table info': '[data-settings-panel="information"]', 'Learn rummy': '[data-action="tutorial"]',
  'How to play': '[data-action="rules"]', 'My account': '[data-action="account"]', 'Invite friends': '[data-action="invite"]', 'Leave table': '[data-action="leave"]' };
export const openSettingsTool = async (page, name) => { await page.locator('.side-button[data-panel="settings"]').click(); await page.locator(`#game-dialog ${settingsTools[name]}`).click(); };
// The profile badge leaves the table during play; My account is in Settings there.
export const openAccount = async page => (await page.locator('#profile-button').isVisible()) ? page.locator('#profile-button').click() : openSettingsTool(page, 'My account');
export const open = async (page, name) => {
  const direct = page.getByRole('button', { name, exact: true });
  if (settingsTools[name] && !(await direct.count())) return openSettingsTool(page, name);
  return direct.click();
};
// Phone hands fan cards so only each card's left edge is exposed; tap there like a player would.
export const cardTap = { position: { x: 8, y: 24 } };
// Phones keep the hand on screen during play, so the shortcut is hidden there.
// Phones hide the sidebar during play (chat opens from the toolbar); its draft state must still be kept.
export const typeSidebarDraft = async (page, text) => { const input = page.locator('#chat-input'); if (await input.isVisible()) await input.fill(text); else await input.evaluate((el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); }, text); };
export const showHand = async page => { const button = page.locator('[data-action="show-hand"]'); if (await button.isVisible()) await button.click(); };
export const close = page => page.getByRole('button', { name: 'Close table panel' }).click();
export const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
export const page = await browser.newPage({viewport:{width:1920,height:1080}});
export let release;const gate=new Promise(r=>release=r);
export const path=new URL(route.request().url()).pathname;
export const file=path==='/'?'index.html':path.slice(1);
export const waitingPlayer = (id, name, extra = {}) => ({ id, name, total: 0, count: 0, turns: 0, presence: 'online', ...extra });
export async function waitingScreenshot(page, name) {
  await page.locator('.waiting-page img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
  if (!process.env.UI_SCREENSHOT_DIR) return;
  await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `${name}.png`), fullPage: true });
}
export async function accountFixture(t, viewport) {
  const f = await fixture(t, viewport);
  const profile = { ...f.room.account, id: 'me', username: 'me', avatar: null, wins: 21, roundsPlayed: 21, points: 12100 };
  // Polls carry the same account the profile endpoint serves, as the server does.
  f.room.account = { ...profile };
  const events = Array.from({ length: 21 }, (_, i) => ({ id: `event-${i}`, type:'win', round:21-i, room:f.room.code, time:Date.now()-i*1000, amount:100, balance:12100-i*100, opponents:1, match:{winner:'Me',penalty:0,totalPenalty:20,reason:'last-player'} }));
  let failSave = false;
  await f.page.route('http://rummy.test/api/profile*', async route => {
    if (route.request().method() === 'POST') {
      if (failSave) { failSave = false; return route.fulfill({ status:400, json:{error:'Please try another avatar.'} }); }
      profile.avatar = route.request().postDataJSON().avatar;
      f.room.account = { ...profile }; f.room.players[0].avatar = profile.avatar;
    }
    const params = new URL(route.request().url()).searchParams;
    const filter = params.get('filter') || 'all', offset = Number(params.get('offset') || 0);
    const filtered = ['all','win'].includes(filter) ? events : [];
    return route.fulfill({ json:{...profile, history:filtered.slice(offset,offset+20),historyTotal:filtered.length,historyAllTotal:events.length,historyFilter:filter,historyOffset:offset} });
  });
  return { ...f, profile, failSave: () => { failSave = true; } };
}
export async function settingsFixture(t, viewport) {
  const f = await accountFixture(t, viewport);
  const receipts = new Map(), submissions = [];
  let uncertain = false;
  await f.page.route('http://rummy.test/api/username', async route => {
    const input = route.request().postDataJSON();
    if (input.currentPassword !== 'test-password-long') return route.fulfill({status:400,json:{error:'Incorrect username or password.'}});
    f.profile.username = input.username.toLowerCase(); f.room.account = {...f.profile};
    return route.fulfill({json:f.profile});
  });
  await f.page.route('http://rummy.test/api/feedback*', async route => {
    if (route.request().method() === 'GET') {
      const receipt = receipts.get(new URL(route.request().url()).searchParams.get('id'));
      return receipt ? route.fulfill({json:receipt}) : route.fulfill({status:404,json:{error:'Submission not found.'}});
    }
    const input = route.request().postDataJSON(); submissions.push(input);
    if (!receipts.has(input.id)) receipts.set(input.id, {...input,time:Date.now(),status:'received'});
    if (uncertain) { uncertain = false; return route.abort(); }
    return route.fulfill({json:receipts.get(input.id)});
  });
  return {...f,receipts,submissions,uncertainSave:()=>{uncertain=true;}};
}
export const groupIds = (page, key) => page.locator(`.hand-scroll [data-group="${key}"] [data-card]`).evaluateAll(els => els.map(el => el.dataset.card));
export const center = async locator => { const box = await locator.boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
export const pressCard = async (page, id) => { const box = await page.locator(`[data-card="${id}"]`).boundingBox(); await page.mouse.move(box.x + cardTap.position.x, box.y + cardTap.position.y); await page.mouse.down(); };
// A mouse drag starts once the card has moved more than 8px.
export const liftCard = async (page, id) => { const box = await page.locator(`[data-card="${id}"]`).boundingBox(); await pressCard(page, id); await page.mouse.move(box.x + cardTap.position.x, box.y + cardTap.position.y - 14, { steps: 2 }); };
export const makeGroup = async (page, ids) => { for (const id of ids) await page.locator(`[data-card="${id}"]`).click(cardTap); await page.locator('[data-action="group"]').click(); };
export async function authFixture(t,viewport={width:390,height:844}) {
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});t.after(()=>browser.close());
  const page=await browser.newPage({viewport});const errors=[],requests=[];page.on('pageerror',error=>errors.push(error.message));
  let account=null,allow=false,hold=false,release;
  await page.route('http://rummy.test/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/api/session')return route.fulfill({json:{csrf:'test',rooms:[],account}});
    if(path==='/api/tables')return route.fulfill({json:{tables:[],tableLimit:3,serverTime:Date.now(),active:null}});
    if(['/api/register','/api/login'].includes(path)){
      requests.push({path,data:route.request().postDataJSON()});
      if(hold)await new Promise(resolve=>{release=resolve;});
      if(!allow)return route.fulfill({status:400,json:{error:path==='/api/login'?'Incorrect username or password.':'That username is taken. Choose another.'}});
      account={name:'Player',username:'player_test',points:10000};return route.fulfill({json:{csrf:'test',rooms:[],account}});
    }
    if(path.startsWith('/api/'))return route.fulfill({status:404,json:{error:'Not found.'}});
    const file=path==='/'?'index.html':path.slice(1);
    try{return route.fulfill({body:await readFile(resolve('public',file)),contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.png')?'image/png':'text/html'});}catch{return route.fulfill({status:404});}
  });
  await page.goto('http://rummy.test/');await page.locator('#auth-form').waitFor();
  return {page,requests,errors,allow:()=>{allow=true;},hold:()=>{hold=true;},release:()=>{hold=false;release?.();}};
}
// Figma landscape table (frame 11:75402): SHOW HERE, player pills, header and side buttons.
export const figmaPlayers = () => [waitingPlayer('me', 'Me', { count: 13, total: 98 }), waitingPlayer('other', 'Friend', { count: 13, total: 50 }),
  waitingPlayer('third', 'Away friend', { count: 13, total: 58, presence: 'away' }), waitingPlayer('fourth', 'Dropped friend', { count: 0, dropped: true, total: 66, penalty: 20 }),
  waitingPlayer('fifth', 'Practice bot', { count: 13, bot: true, total: 74 }), waitingPlayer('sixth', 'LongPlayerNameWithNoSpaces', { count: 13, total: 82 })];
// Headless Chrome never really goes full screen, so record the calls and play the browser's part.
export const screenStub = ({ reject = '', stored = null } = {}) => {
  window.screenCalls = [];
  let element = null;
  const refused = () => Promise.reject(new TypeError('Not allowed'));
  if (stored) localStorage.setItem('mr-fullscreen', stored);
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => element });
  Element.prototype.requestFullscreen = function () {
    window.screenCalls.push('fullscreen');
    if (reject === 'fullscreen') return refused();
    element = this; return Promise.resolve();
  };
  Document.prototype.exitFullscreen = () => { window.screenCalls.push('exit'); element = null; return Promise.resolve(); };
  window.leaveFullscreen = () => { element = null; };
  screen.orientation.lock = orientation => { window.screenCalls.push(`lock:${orientation}`); return reject === 'lock' ? refused() : Promise.resolve(); };
  screen.orientation.unlock = () => { window.screenCalls.push('unlock'); };
};
export const screenCalls = page => page.evaluate(() => window.screenCalls);
export const requested = ['fullscreen', 'lock:landscape'];
export const lobby = () => ({ status: 'lobby', round: 0, hand: [], players: [waitingPlayer('me', 'Me'), waitingPlayer('other', 'Friend')] });
export const phone = { width: 390, height: 844 };
// --- Final review fixes ---
export const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
// A control takes taps 21px from its centre in every direction (a 44px target), and nothing else steals them.
export const hitMisses = locator => locator.evaluate(el => { const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
  return [[x - 21, y], [x + 21, y], [x, y - 21], [x, y + 21]].filter(([px, py]) => !el.contains(document.elementFromPoint(px, py))).map(p => p.map(Math.round).join(',')); });
export const dragTo = async (page, id, target) => {
  await liftCard(page, id);
  const point = await center(target); await page.mouse.move(point.x, point.y, { steps: 6 });
};
// Voice chat: one Chrome with fake media; each page is a seated player. The route mocks share an
// in-memory relay that mirrors server/voice.php (roster, queued signals acknowledged by voiceAck).
export const voiceShot = async (page, name) => {
  if (!process.env.UI_SCREENSHOT_DIR) return;
  await mkdir(process.env.UI_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: resolve(process.env.UI_SCREENSHOT_DIR, `${name}.png`) });
};
export async function voiceTable(t, { ids = ['alice', 'bob'], viewport = { width: 1280, height: 900 }, roster = [], status = 'playing', second = false, slowLeave = false, busySignals = 0, iceTtl } = {}) {
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--unsafely-treat-insecure-origin-as-secure=http://rummy.test'] });
  t.after(() => browser.close());
  const code = 'ABCDEF123456', codes = second ? [code, 'BBBBBB123456'] : [code];
  const hand = Array.from({ length: 13 }, (_, i) => ({ id: `card-${i}`, rank: i + 1, suit: 'H' }));
  const players = ids.map(id => ({ id, name: id[0].toUpperCase() + id.slice(1), total: 0, turns: 0, count: 13 }));
  const base = { code, version: 1, round: 1, status, phase: 'draw', host: ids[0], turn: ids[0], deadline: Date.now() + 600000, hand, players,
    indicator: { id: 'wild', rank: 5, suit: 'C' }, wildRank: 5, stockCount: 70, topDiscard: { id: 'discard', rank: 6, suit: 'S' }, messages: [], activity: [], history: [],
    account: { name: 'Me', points: 10000 }, voiceEnabled: true };
  const relay = { members: new Map(roster.map(m => [m.id, { joinedAt: 1, muted: false, ...m }])), signals: [], seq: 0, busy: busySignals };
  const members = () => [...relay.members.values()].map(m => ({ id: m.id, muted: m.muted, joinedAt: m.joinedAt }));
  // Only the first table has a call; a second table (when asked for) is the same game, call-free.
  const view = (me, at = code) => ({ ...structuredClone(base), code: at, me, voice: at === code ? members() : [], serverTime: Date.now() });
  const requests = [];
  async function seat(me, init) {
    const context = await browser.newContext({ viewport });
    await context.addInitScript(() => localStorage.setItem('voiceDebug', '1'));
    if (init) await context.addInitScript(init);
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.route('http://rummy.test/**', async route => {
      const url = new URL(route.request().url()), path = url.pathname;
      if (path === '/api/session') return route.fulfill({ json: { csrf: 'test', room: code, rooms: codes, tableLimit: 3, account: base.account } });
      if (path === '/api/logout') { requests.push({ from: me, action: 'logout' }); return route.fulfill({ json: { csrf: 'signed-out', account: null } }); }
      if (path === '/api/profile') return route.fulfill({ json: { ...base.account, id: me, username: me, avatar: null, wins: 0, roundsPlayed: 0, history: [], historyTotal: 0, historyAllTotal: 0, historyFilter: 'all', historyOffset: 0 } });
      if (path === '/api/tables') {
        const at = (url.searchParams.get('code') || code).toUpperCase();
        const payload = { tables: codes.map(c => ({ code: c, version: 1, round: 1, status, phase: 'draw', deadline: base.deadline, yourTurn: base.turn === me, dropped: false, playerCount: players.length })),
          active: codes.includes(at) ? view(me, at) : null, tableLimit: 3, serverTime: Date.now() };
        if (url.searchParams.has('voice')) {
          const ack = Number(url.searchParams.get('voiceAck')) || 0;
          relay.signals = relay.signals.filter(s => s.to !== me || s.seq > ack);
          payload.voice = { code: url.searchParams.get('voice').toUpperCase(), members: members(), signals: relay.signals.filter(s => s.to === me).map(({ seq, from, kind, sdp }) => ({ seq, from, kind, sdp })) };
        }
        return route.fulfill({ json: payload });
      }
      if (path === '/api/action') {
        const input = route.request().postDataJSON();
        // A slow relay answers a voice leave late, so a later request can be seen overtaking it.
        if (input.action === 'voice' && input.op === 'leave' && slowLeave) await new Promise(done => setTimeout(done, 400));
        requests.push({ from: me, ...input });
        // Like the server, leaving the table also drops you from its call.
        if (input.action === 'leave') { relay.members.delete(me); relay.signals = relay.signals.filter(s => s.to !== me && s.from !== me); return route.fulfill({ json: { left: true } }); }
        if (input.action !== 'voice') return route.fulfill({ json: view(me, input.code) });
        // Shared-secret relays report how long their credentials last; static ones report nothing.
        const ice = { iceServers: [], ...(iceTtl ? { iceTtl } : {}) };
        if (input.op === 'join') { relay.members.set(me, { id: me, muted: false, joinedAt: Date.now() }); return route.fulfill({ json: ice }); }
        if (input.op === 'ice') return route.fulfill({ json: ice });
        if (input.op === 'leave') { relay.members.delete(me); relay.signals = relay.signals.filter(s => s.to !== me && s.from !== me); }
        if (input.op === 'mute' && relay.members.has(me)) relay.members.get(me).muted = !!input.muted;
        // Like the server's queue caps, a full relay refuses a signal instead of dropping old ones.
        if (input.op === 'signal' && relay.busy > 0) { relay.busy--; return route.fulfill({ status: 400, json: { error: 'Voice is busy. Try again in a moment.' } }); }
        if (input.op === 'signal') relay.signals.push({ seq: ++relay.seq, from: me, to: input.to, kind: input.kind, sdp: input.sdp });
        return route.fulfill({ json: { ok: true } });
      }
      try {
        const file = path === '/' ? 'index.html' : path.slice(1);
        const contentType = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.png') ? 'image/png' : file.endsWith('.woff2') ? 'font/woff2' : 'text/html';
        return route.fulfill({ body: await readFile(resolve('public', file)), contentType });
      } catch { return route.fulfill({ status: 404 }); }
    });
    await page.goto('http://rummy.test/');
    await page.locator('#connection').waitFor();
    return { page, errors };
  }
  return { seat, relay, requests, base };
}
// Everything the call controls must stay clear of on the Figma table, upright and sideways.
export const voiceObstacles = ['.table-header-info', '#table-switcher .table-tab', '#table-switcher .add-table', '.board-toolbar .button', '.room-heading .button',
  '.room-heading .leave-button', '.site-header .profile-button', '#rules-button', '.seat', '.deck-area .card-back', '.open-pile', '.show-zone', '.hand-scroll',
  '.hand-tools .text-button', '[data-action="discard"]', '[data-action="declare"]', '[data-action="drop"]', '.control-bar'];
/** Problems with the call controls' placement: off screen, under 44px, or overlapping another control or the table. */
export const voiceFit = page => page.evaluate(obstacles => {
  const problems = [], box = el => el.getBoundingClientRect();
  const shown = el => { const r = box(el); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const controls = [...document.querySelectorAll('[data-voice]:not([data-player-seat])')].filter(shown);
  if (!controls.length) problems.push('no voice controls are shown');
  for (const control of controls) {
    const r = box(control), name = control.dataset.voice;
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) problems.push(`${name} is off screen: ${JSON.stringify(r)}`);
    if (r.width < 44 || r.height < 44) problems.push(`${name} is a ${r.width}x${r.height} target`);
    for (const selector of obstacles) for (const other of document.querySelectorAll(selector)) {
      if (!shown(other) || other.contains(control)) continue;
      const o = box(other);
      if (r.left < o.right && o.left < r.right && r.top < o.bottom && o.top < r.bottom) problems.push(`${name} ${JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round))} overlaps ${selector} ${JSON.stringify([o.left, o.top, o.right, o.bottom].map(Math.round))}`);
    }
  }
  const root = document.documentElement;
  if (root.scrollWidth > innerWidth) problems.push(`page is ${root.scrollWidth}px wide`);
  if (root.scrollHeight > innerHeight) problems.push(`page is ${root.scrollHeight}px tall`);
  return problems;
}, voiceObstacles);
export const voiceLeaves = (table, who) => table.requests.filter(r => r.from === who && r.action === 'voice' && r.op === 'leave').length;
export async function until(check, message) {
  for (let i = 0; i < 200 && !check(); i++) await new Promise(done => setTimeout(done, 50));
  assert.ok(check(), message);
}
export async function joinVoice(page) {
  await page.getByRole('button', { name: /Join voice/ }).click();
  await page.locator('.voice-bar').waitFor();
}
// Game modes, Arrange and the leaderboard (docs/GAME_MODES.md).
export const modeShots = process.env.MODE_SCREENSHOT_DIR;
export const modeShot = async (page, name, locator) => { if (modeShots) { await mkdir(modeShots, { recursive: true }); await (locator || page).screenshot({ path: resolve(modeShots, `${name}.png`), ...(locator ? {} : { fullPage: false }) }); } };
export const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('dialog[open]')].every(d => d.scrollWidth <= d.clientWidth + 1));
// ---------- Drag to arrange and discard, sound and vibration ----------
export const dragShots = process.env.DRAG_SCREENSHOT_DIR;
export const dragShot = async (page, name) => { if (dragShots) { await mkdir(dragShots, { recursive: true }); await page.screenshot({ path: resolve(dragShots, `${name}.png`) }); } };
// Real touch input through the DevTools protocol: Chrome turns it into touch and pointer events, and scrolls natively.
export async function touchDrag(page, from, to, { hold = 260, steps = 8 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: Math.round(p.x), y: Math.round(p.y) }] : [] });
  await touch('touchStart', from); await page.waitForTimeout(hold);
  let at = from;
  const moveTo = async target => { for (let i = 1; i <= steps; i++) await touch('touchMove', { x: at.x + (target.x - at.x) * i / steps, y: at.y + (target.y - at.y) * i / steps }); at = target; };
  if (to) await moveTo(to);
  return { moveTo, end: () => touch('touchEnd'), cancel: () => touch('touchCancel') };
}
export const cardPoint = async (page, id, dx = cardTap.position.x, dy = cardTap.position.y) => { const box = await page.locator(`.hand-scroll [data-card="${id}"]`).boundingBox(); return { x: box.x + dx, y: box.y + dy }; };
// The right-hand edge of a group's last card: a drop there lands after it.
export const groupEnd = async (page, key) => { const box = await page.locator(`.hand-scroll [data-group="${key}"] [data-card]`).last().boundingBox(); return { x: box.x + box.width - 6, y: box.y + box.height / 2 }; };
export const nextPoll = async (page, room, change = () => {}) => { change(); room.version++; await page.waitForTimeout(1500); };
