// A stand-in for the PHP server, for trying the app on an emulator without PHP or real accounts: npm run practice
// It copies the API's shapes and checks (cookie, CSRF, version, whose turn), NOT the full rules: the hand is always the
// same, one card short of a win, and only that winning hand can be declared. Any username and password signs in.
//   POST /dev/fail {"times":3} makes the next moves fail; /dev/say {"text":"Hi"} speaks as a bot; /dev/invite sends an invite; /dev/notice shows an admin message;
//   /dev/declare makes the next player declare, so you can arrange and submit your cards;
//   /dev/join seats a friend, and a friends table deals when it is full.
//   http://localhost:3177/dev/caller opens a second player in a browser, who joins the table and its voice call.
//   WAIT=800 adds a delay to every reply; TURN=900000 gives long turns.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { samplePage } from './sample-pages.mjs';
const port = Number(process.env.PORT || 3177), wait = Number(process.env.WAIT || 0), TURN = Number(process.env.TURN || 60000);
const sessions = new Map(); let room = null, failures = 0;
const bonus = { available: true, streak: 2, day: 3, amount: 300, nextAmount: 400, capDay: 7, resetsAt: Date.now() + 3600000 };
let points = 1000, avatar = null, invites = [];
let friends = [{ username: 'priya', name: 'Priya', avatar: 2, presence: 'online' }, { username: 'ravi_k', name: 'Ravi Kumar', avatar: 4, presence: 'offline' }], requests = [{ username: 'meena', name: 'Meena', avatar: 3 }], people = ['Anita', 'Farhan', 'Joseph'].map((name, i) => ({ key: name, name, avatar: i + 5, asked: false }));
const hex = bytes => randomBytes(bytes).toString('hex'), card = (suit, rank, pack = 0) => ({ id: `${pack}-${suit}-${rank}`, suit, rank });
const groups = [['pure', [card('S', 4), card('S', 5), card('S', 6)]], ['pure', [card('H', 9), card('H', 10), card('H', 11), card('H', 12)]],
  ['set', [card('C', 7), card('D', 7), card('H', 7)]], ['sequence', [card('D', 2), { id: '0-J', suit: 'J', rank: 0 }, card('D', 4)]]];
const winning = groups.flatMap(([, cards]) => cards), wanted = winning[2]; // the 6 of spades is on top of the closed deck
const deck = () => {
  const used = new Set(winning.map(c => c.id)), rest = [];
  for (let pack = 0; pack < 2; pack++) for (const suit of 'SHDC') for (let rank = 1; rank <= 13; rank++) if (!used.has(`${pack}-${suit}-${rank}`)) rest.push(card(suit, rank, pack));
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return rest;
};
// Voice set-up messages, passed between callers the way server/voice.php does.
let calls = new Map(), signals = [], seq = 0;
const callers = () => [...calls].map(([id, member]) => ({ id, ...member }));
const voice = (id, body) => {
  if (body.op === 'join') { calls.set(id, { muted: false, joinedAt: Date.now() }); return { iceServers: [] }; }
  if (body.op === 'leave') { calls.delete(id); signals = signals.filter(s => s.from !== id && s.to !== id); }
  if (body.op === 'mute') calls.get(id).muted = body.muted;
  if (body.op === 'signal') signals.push({ seq: ++seq, from: id, to: body.to, kind: body.kind, sdp: body.sdp });
  return { ok: true };
};
class Refused extends Error { constructor(message, status = 400, state) { super(message); this.status = status; this.state = state; } }
const invite = () => { invites = [{ id: hex(8), fromName: 'Priya', code: '48213', mode: 'points', target: 0, time: Date.now(), expiresAt: Date.now() + 900000 }]; };
const log = text => { room.activity.unshift({ id: hex(8), text, time: Date.now() }); room.activity.length = Math.min(room.activity.length, 15); };
const say = (p, text) => { room.messages.push({ id: hex(8), name: p.name, playerId: p.id, text, time: Date.now() }); room.version++; };
const account = s => ({ id: s.id, name: s.name, username: s.username || s.name.toLowerCase(), avatar, points, wins: 4, roundsPlayed: 11, bonus, social: { requests: requests.length, invites } });
const newRoom = (s, options = {}) => { room = { code: String(10000 + Math.floor(Math.random() * 90000)), host: s.id, status: 'lobby', round: 0, version: 0, players: [player(s.id, s.name, false)], stock: [], discard: [], indicator: null, turn: 0, phase: 'draw', deadline: 0, result: null, messages: [], activity: [], history: [], mode: options.mode || 'points', target: options.target || 0, quick: false, quickStartAt: null, seats: Number(options.seats) || 0, value: Number(options.value) || null }; };
let askedFriends = new Set(), notice = null; const seatedNow = f => !!room?.players.some(p => p.name === f.name);
const need = (ok, message, status) => { if (!ok) throw new Refused(message, status); };
const player = (id, name, bot) => ({ id, name, bot, hand: [], dropped: false, penalty: 0, total: 0, turns: 0, spectator: false, eliminated: 0, sitOut: false });
const next = () => { do room.turn = (room.turn + 1) % room.players.length; while (room.players[room.turn].dropped); room.phase = 'draw'; room.drawnOpen = null; room.deadline = Date.now() + TURN; room.botAt = Date.now() + 1500; };
const finish = (winner, reason) => {
  const scores = room.players.filter(p => !p.late).map(p => { p.penalty = p === winner ? 0 : p.dropped ? p.penalty : room.submitted ?? 42; p.total += p.penalty; return { id: p.id, name: p.name, penalty: p.penalty, total: p.total, dropped: p.dropped, hand: p.hand }; });
  room.history.unshift({ round: room.round, winner: winner.name, scores: scores.map(({ name, penalty, total }) => ({ name, penalty, total })) }); log(`${winner.name} won round ${room.round}.`);
  if (room.quick || room.mode === 'points') room.quickStartAt = Date.now() + 20000;
  Object.assign(room, { showdown: null, status: 'finished', deadline: 0, result: { winner: winner.id, winnerName: winner.name, reason, scores, pointsAward: { winner: winner.id, amount: 0, eligible: false, pointValue: 1, deltas: {} }, groups: reason === 'declaration' ? groups.map(([type, cards]) => ({ type, ids: cards.map(c => c.id) })) : [] } });
};
const tick = () => {
  if (room?.kind) { gameTick(); return; }
  if (room && room.status !== 'playing' && room.quickStartAt && Date.now() > room.quickStartAt) { while (room.quick && room.players.length < 3) actions.addBot(); actions.start(); room.quickStartAt = null; room.version++; }
  if (room?.status !== 'playing') return;
  if (room.showdown) { if (Date.now() > room.deadline) { finish(room.players[1], 'declaration'); room.version++; } return; }
  const p = room.players[room.turn];
  if (p.bot && Date.now() > room.botAt) { room.discard.push(room.stock.pop()); p.turns++; next(); log(`${p.name} discarded a card.`); room.version++; }
  else if (!p.bot && Date.now() > room.deadline) { p.dropped = true; p.penalty = p.turns ? 40 : 20; finish(room.players.find(q => !q.dropped), 'last-player'); room.version++; }
};
const view = id => {
  if (!room) return null;
  if (room.kind) return gameView(id);
  const me = room.players.find(p => p.id === id), turn = room.players[room.turn]?.id ?? null;
  return { code: room.code, host: room.host, status: room.status, round: room.round, version: room.version, me: id, hand: me.hand, handValue: me.hand.length === 13 ? 10 : null,
    players: room.players.map(({ hand, ...p }) => ({ ...p, count: hand.length, presence: p.bot ? 'bot' : 'online', avatar: null })), stockCount: room.stock.length, topDiscard: room.discard.at(-1) ?? null,
    indicator: room.indicator, wildRank: room.indicator?.rank ?? 0, turn, phase: room.phase, deadline: room.deadline, serverTime: Date.now(), drawnOpen: turn === id ? room.drawnOpen : null,
    result: room.result, history: room.history, activity: room.activity, messages: room.messages, hasPassword: false, mode: room.mode, target: room.target, dropPenalties: [20, 40], game: null, quick: room.quick, quickStartAt: room.quickStartAt, seats: room.seats, value: room.value, showdown: room.showdown, watch: me.dropped && room.status === 'playing' ? room.players.filter(p => !p.dropped && !p.bot).map(({ id, name, hand }) => ({ id, name, hand })) : null, voiceEnabled: true, voice: callers() };
};
const actions = {
  addBot(me, { level = 'medium' } = {}) { need(room.players.length < (room.kind ? 2 : 6), 'This table is full.'); room.players.push({ ...player(`bot-${hex(8)}`, `Bot ${room.players.length}`, true), level }); },
  removeBot(me, { playerId }) { room.players = room.players.filter(p => !(p.bot && p.id === playerId)); },
  setMode(me, { mode, target }) { need(room.status === 'lobby', 'Change the mode in the waiting room, before the first deal.'); Object.assign(room, { mode, target }); },
  move(me, { cell }) { need(room.kind, 'Unknown table action.'); place(me, cell); },
  start() {
    if (room.kind) { openGame(); return; }
    need(room.players.length > 1, 'At least 2 players are needed.');
    const rest = deck(); room.players.forEach(p => { p.hand = p.bot ? rest.splice(0, 13) : [...winning.filter(c => c !== wanted), rest.pop()].sort(() => Math.random() - 0.5); Object.assign(p, { dropped: false, penalty: 0, turns: 0, late: undefined }); });
    const indicator = rest.splice(rest.findIndex(c => c.rank === 1), 1)[0];
    Object.assign(room, { status: 'playing', round: room.round + 1, result: null, showdown: null, submitted: undefined, indicator, turn: 0, phase: 'draw', drawnOpen: null, deadline: Date.now() + TURN, discard: [rest.splice(rest.findIndex(c => c.rank !== 1), 1)[0]], stock: [...rest, wanted] });
  },
  draw(me, { source }) {
    need(room.phase === 'draw', 'Discard a card to finish your turn.');
    const pile = source === 'stock' ? room.stock : room.discard, drawn = pile.at(-1);
    need(source === 'stock' || (drawn.rank && drawn.rank !== room.indicator.rank), 'Jokers cannot be picked from the open deck.');
    me.hand.push(pile.pop()); room.phase = 'discard'; room.drawnOpen = source === 'discard' ? drawn.id : null;
  },
  discard(me, { cardId }) {
    need(room.phase === 'discard', 'Draw a card first.'); need(cardId !== room.drawnOpen, 'Choose a different discard from your hand.');
    const at = me.hand.findIndex(c => c.id === cardId); need(at >= 0, 'Choose a card from your hand.');
    room.discard.push(me.hand.splice(at, 1)[0]); me.turns++; next();
  },
  declare(me, { cardId }) {
    need(room.phase === 'discard' && cardId !== room.drawnOpen, 'Choose a different final discard.');
    const rest = me.hand.filter(c => c.id !== cardId);
    need(rest.length === 13 && winning.every(w => rest.some(c => c.id === w.id)), 'Not a valid declaration: all 13 cards need valid groups, including two sequences and one pure sequence.');
    me.hand = rest; finish(me, 'declaration');
  },
  /** The real server checks the groups; here ungrouped cards cost 5 each. */
  submit(me, { groups: sent }) { need(room.showdown, 'There is nothing to submit now.'); room.submitted = 5 * (13 - sent.filter(g => g.length > 2).flat().length); finish(room.players.find(p => p.id === room.showdown.id), 'declaration'); },
  drop(me) { need(room.phase === 'draw', 'Discard before dropping.'); me.dropped = true; me.penalty = me.turns ? 40 : 20; if (room.players.filter(p => !p.dropped).length > 1) next(); else finish(room.players.find(p => !p.dropped), 'last-player'); },
};
// Tic Tac Toe, as server/tictactoe.php plays it; the bot takes the first free square.
const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const newGame = (s, kind) => { newRoom(s); Object.assign(room, { kind, play: null }); };
const openGame = () => { need(room.players.length > 1, 'Invite a friend or add a practice bot first.'); const turn = room.round % 2; Object.assign(room, { round: room.round + 1, status: 'playing', phase: 'play', result: null, turn, deadline: Date.now() + TURN, botAt: Date.now() + 1200, play: { cells: Array(9).fill(''), marks: { [room.players[turn].id]: 'X', [room.players[1 - turn].id]: 'O' }, last: null } }); log('Tic Tac Toe started.'); };
const place = (p, cell) => {
  const { cells, marks } = room.play; need(room.status === 'playing' && room.players[room.turn] === p, 'Wait for your turn.'); need(cells[cell] === '', 'That square is taken. Choose an empty one.');
  const mark = cells[cell] = marks[p.id]; room.play.last = cell; const line = lines.find(three => three.every(i => cells[i] === mark)), over = result => { Object.assign(room, { status: 'finished', deadline: 0, result }); log('The game is over.'); };
  if (line) { p.total++; over({ winner: p.id, winnerName: p.name, reason: 'line', line }); } else if (!cells.includes('')) over({ winner: null, winnerName: '', reason: 'draw' }); else Object.assign(room, { turn: 1 - room.turn, deadline: Date.now() + TURN, botAt: Date.now() + 1200 });
  room.version++;
};
const gameTick = () => { const p = room.players[room.turn]; if (room.status === 'playing' && (p.bot ? Date.now() > room.botAt : Date.now() > room.deadline)) place(p, room.play.cells.indexOf('')); };
const gameView = id => ({ kind: room.kind, code: room.code, host: room.host, status: room.status, round: room.round, version: room.version, me: id, turn: room.status === 'playing' ? room.players[room.turn].id : null, phase: room.phase, deadline: room.deadline, serverTime: Date.now(), turnSeconds: 60, result: room.result, play: room.play, min: 2, max: 2,
  players: room.players.map(({ id, name, bot, total, level }) => ({ id, name, bot, total, level, presence: bot ? 'bot' : 'online', avatar: null })), activity: room.activity, messages: room.messages, hasPassword: false, hand: [], history: [], seats: 0, voiceEnabled: true, voice: callers() });
const sessionView = s => ({ id: s.id, csrf: s.csrf, room: room?.code ?? null, rooms: room ? [room.code] : [], tableLimit: 1, account: s.name ? { name: s.name, username: s.username || s.name.toLowerCase(), points, avatar, bonus, social: { requests: requests.length, invites } } : null });
async function handle(request, response, body) {
  const url = new URL(request.url, 'http://x'), route = url.pathname.replace('/api/', '');
  if (url.pathname === '/dev/code') return { code: room?.code };
  if (url.pathname === '/dev/fail') { failures = body.times ?? 1; return { ok: true }; }
  if (url.pathname === '/dev/say') { say(room.players.find(p => p.bot), body.text); return { ok: true }; }
  if (url.pathname === '/dev/join') { room.players.push(player(`friend-${hex(4)}`, ['Priya', 'Ravi', 'Meena'][room.players.length - 1] || 'Friend', false)); if (room.round) Object.assign(room.players.at(-1), { late: true, dropped: room.status === 'playing', total: Math.max(...room.players.map(p => p.total)) }); else if (room.seats === room.players.length) actions.start(); room.version++; return { ok: true }; }
  if (url.pathname === '/dev/declare') { const p = room.players[1]; Object.assign(room, { phase: 'arrange', deadline: Date.now() + (body.ms ?? 60000), showdown: { id: p.id, name: p.name, waiting: [room.players[0].id] } }); room.version++; return { ok: true }; }
  if (url.pathname === '/dev/invite') { invite(); return { ok: true }; }
  if (url.pathname === '/dev/notice') { notice = { id: hex(8), title: 'Diwali table tonight', body: 'Join us at 8 for a Pool 101 game.', time: Date.now() }; return { ok: true }; }
  let token = /mr_session=(\w+)/.exec(request.headers.cookie || '')?.[1], session = sessions.get(token);
  const open = data => { sessions.delete(token); token = hex(32); session = { csrf: hex(24), ...data }; sessions.set(token, session); response.setHeader('Set-Cookie', `mr_session=${token}; Max-Age=2592000; Path=/; HttpOnly; SameSite=Strict`); return sessionView(session); };
  if (route === 'session') return session ? sessionView(session) : open({ id: hex(16) });
  need(session, 'Your session expired. Reload this page.', 401);
  if (request.method === 'POST') need([undefined, `http://localhost:${port}`].includes(request.headers.origin) && request.headers['x-csrf-token'] === session.csrf, 'Request verification failed. Reload the page.', 403);
  if (route === 'login') { need(body.password?.length >= 10, 'Incorrect username or password.'); return open({ id: session.id, name: body.username }); }
  if (route === 'register') { need(body.password?.length >= 10, 'Use a password with 10–128 bytes.'); return open({ id: session.id, name: body.name }); }
  if (route === 'logout') return open({ id: hex(16) });
  need(session.name, 'Create an account or sign in to play.', 401);
  tick();
  if (route === 'join' && room?.code === body.code && !room.players.some(p => p.id === session.id)) { room.players.push(player(session.id, session.name, false)); if (room.seats === room.players.length) actions.start(); room.version++; }
  const mine = room?.players.find(p => p.id === session.id);
  if (route === 'tables') {
    need(/^[a-f0-9]{32}$/.test(url.searchParams.get('client')), 'Invalid presence update.');
    const ack = Number(url.searchParams.get('voiceAck')); signals = signals.filter(s => s.to !== session.id || s.seq > ack);
    return { ...(url.searchParams.has('voice') && { voice: { code: room?.code, members: callers(), signals: signals.filter(s => s.to === session.id) } }), tables: mine ? [{ code: room.code, status: room.status, round: room.round, yourTurn: room.players[room.turn]?.id === session.id && room.status === 'playing', deadline: room.deadline, dropped: mine.dropped, playerCount: room.players.length, mode: room.mode, target: room.target, quick: room.quick, kind: room.kind || 'rummy', max: room.kind ? 2 : 6 }] : [],
      active: mine && url.searchParams.get('code') === room.code ? view(session.id) : null, account: account(session), notice, tableLimit: 1, serverTime: Date.now() };
  }
  if (route === 'bonus') { need(bonus.available, 'You already claimed today’s bonus. Come back tomorrow.'); points += bonus.amount; Object.assign(bonus, { available: false, streak: 3 }); return { claimed: bonus.amount, streak: 3, account: account(session) }; }
  if (request.method === 'GET' && ['profile', 'rounds', 'leaderboard'].includes(route)) return samplePage(route, url.searchParams, session.name);
  if (route === 'username') { need(body.currentPassword !== 'wrong-password', 'Incorrect current password.'); session.username = body.username.toLowerCase(); return { username: session.username }; }
  if (route === 'password' || route === 'deleteaccount') {
    need(body.currentPassword !== 'wrong-password', 'Incorrect current password.');
    if (route === 'password') { need(body.newPassword?.length >= 10, 'Use a password with 10–128 bytes.'); return open({ id: session.id, name: session.name, username: session.username }); }
    need(body.confirm === true, 'Confirm that you want to delete your account.'); if (mine) room = null; return open({ id: hex(16) });
  }
  if (route === 'push') { need(/^[\w:-]{20,400}$/.test(body.token) && typeof body.on === 'boolean', 'Invalid phone for alerts.'); return { ok: true }; }
  if (route === 'feedback') { need(/^[a-f0-9]{32}$/.test(body.id) && body.message, 'Use a message of 1–1,000 characters.'); return { ...body, time: Date.now(), status: 'received' }; }
  if (route === 'profile') { avatar = body.avatar; return account(session); }
  if (route === 'friends') {
    const { op, username } = body, asked = requests.find(r => r.username === username);
    if (op === 'accept') friends.push({ ...asked, presence: 'online' });
    if (op === 'accept' || op === 'decline') { need(asked, 'That friend request is no longer waiting.'); requests = requests.filter(r => r !== asked); }
    if (op === 'remove') friends = friends.filter(f => f.username !== username);
    if (op === 'request') people = people.map(p => p.key === body.player ? { ...p, asked: true } : p);
    if (op === 'dismiss') invites = [];
    if (op === 'invite') askedFriends.add(username);
    return { friends: friends.map(f => ({ ...f, invited: room && askedFriends.has(f.username) && !seatedNow(f) ? [room.code] : [], seated: seatedNow(f) ? [room.code] : [] })), people, requests, invites };
  }
  if (route === 'create' && body.game) { need(body.game === 'tictactoe', 'The practice server has only Tic Tac Toe and rummy. Use the website’s own server: npm run dev in the main folder.'); newGame(session, body.game); if (body.bot) { actions.addBot(null, { level: body.bot }); openGame(); } askedFriends = new Set(body.invite); return view(session.id); }
  if (route === 'create') { newRoom(session, body); askedFriends = new Set(body.invite); return view(session.id); }
  if (route === 'quickplay') { newRoom(session, body); Object.assign(room, { quick: true, quickStartAt: Date.now() + 8000 }); return view(session.id); }
  if (route === 'join' && body.invite) { need(invites.some(i => i.id === body.invite && i.code === body.code), 'That invite has expired. Ask your friend to invite you again.'); invites = []; newRoom(session); room.players.unshift(player('friend-priya', 'Priya', false)); room.host = 'friend-priya'; return view(session.id); }
  need(room && (body.code || '').toUpperCase() === room.code && mine, 'Room not found or expired. Check the invite code.', 404);
  if (route === 'join') return view(session.id);
  if (body.action === 'voice') return voice(session.id, body);
  if (failures > 0) { failures--; throw new Refused('Practice server: this move was refused on purpose.'); }
  if (body.action === 'arrange') {
    const held = new Set(mine.hand.map(c => c.id)), found = groups.filter(([, cards]) => cards.every(c => held.has(c.id))).map(([type, cards]) => ({ type, ids: cards.map(c => c.id) })), placed = new Set(found.flatMap(g => g.ids));
    return { groups: found, loose: mine.hand.filter(c => !placed.has(c.id)).map(c => c.id), valid: false, deadwood: 0, counts: {} };
  }
  if (body.version !== room.version) throw new Refused('The table changed. Your hand has been refreshed; try again.', 409, view(session.id));
  if (body.action === 'leave') { room = null; return { left: true }; }
  if (body.action === 'chat') { say(mine, body.text.trim()); return view(session.id); }
  need(actions[body.action], 'Unknown table action.');
  if (['draw', 'discard', 'declare'].includes(body.action)) need(room.players[room.turn].id === session.id, 'It is not your turn.');
  actions[body.action](mine, body); if (['draw', 'discard'].includes(body.action)) log(body.action === 'draw' ? `${mine.name} drew from the ${body.source === 'stock' ? 'closed' : 'open'} deck.` : `${mine.name} discarded a card.`); room.version++; return view(session.id);
}
createServer(async (request, response) => {
  const file = request.method === 'GET' && (request.url === '/dev/caller' ? new URL('caller.html', import.meta.url) : /^\/(ui\/)?voice(\/\w+)?\.js$/.test(request.url) && new URL(`../../public${request.url}`, import.meta.url));
  if (file) { response.writeHead(200, { 'Content-Type': request.url.endsWith('.js') ? 'text/javascript' : 'text/html' }); response.end(await readFile(file)); return; }
  let text = ''; for await (const chunk of request) text += chunk;
  let status = 200, result;
  try { result = await handle(request, response, text ? JSON.parse(text) : {}); }
  catch (error) { status = error.status || 500; result = { error: error.message, ...(error.state && { state: error.state }) }; if (status === 500) console.error(error); }
  if (request.method === 'POST') console.log(request.url, text.replace(/"password":"[^"]*"/, '"password":"…"').slice(0, 160), status);
  setTimeout(() => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(result)); }, wait);
}).listen(port, '127.0.0.1', () => console.log(`Practice server on http://localhost:${port}`));
