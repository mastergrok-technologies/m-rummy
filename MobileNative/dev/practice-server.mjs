// A stand-in for the PHP server, for trying the app on an emulator without PHP or real accounts: npm run practice
// It copies the API's shapes and checks (cookie, CSRF, version, whose turn), NOT the full rules: the hand is always the
// same, one card short of a win, and only that winning hand can be declared. Any username and password signs in.
//   OFFLINE switch: POST /dev/fail {"times":3} makes the next moves fail.  WAIT=800 adds a delay to every reply.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
const port = Number(process.env.PORT || 3177), wait = Number(process.env.WAIT || 0), TURN = Number(process.env.TURN || 60000);
const sessions = new Map(); let room = null, failures = 0;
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
class Refused extends Error { constructor(message, status = 400, state) { super(message); this.status = status; this.state = state; } }
const need = (ok, message, status) => { if (!ok) throw new Refused(message, status); };
const player = (id, name, bot) => ({ id, name, bot, hand: [], dropped: false, penalty: 0, total: 0, turns: 0, spectator: false, eliminated: 0, sitOut: false });
const next = () => { do room.turn = (room.turn + 1) % room.players.length; while (room.players[room.turn].dropped); room.phase = 'draw'; room.drawnOpen = null; room.deadline = Date.now() + TURN; room.botAt = Date.now() + 1500; };
const finish = (winner, reason) => {
  const scores = room.players.map(p => { p.penalty = p === winner ? 0 : p.dropped ? p.penalty : 42; p.total += p.penalty; return { id: p.id, name: p.name, penalty: p.penalty, total: p.total, dropped: p.dropped, hand: p.hand }; });
  Object.assign(room, { status: 'finished', deadline: 0, result: { winner: winner.id, winnerName: winner.name, reason, scores, groups: reason === 'declaration' ? groups.map(([type, cards]) => ({ type, ids: cards.map(c => c.id) })) : [] } });
};
const tick = () => {
  if (room?.status !== 'playing') return;
  const p = room.players[room.turn];
  if (p.bot && Date.now() > room.botAt) { room.discard.push(room.stock.pop()); p.turns++; next(); room.version++; }
  else if (!p.bot && Date.now() > room.deadline) { p.dropped = true; p.penalty = p.turns ? 40 : 20; finish(room.players.find(q => !q.dropped), 'last-player'); room.version++; }
};
const view = id => {
  if (!room) return null;
  const me = room.players.find(p => p.id === id), turn = room.players[room.turn]?.id ?? null;
  return { code: room.code, host: room.host, status: room.status, round: room.round, version: room.version, me: id, hand: me.hand, handValue: me.hand.length === 13 ? 10 : null,
    players: room.players.map(({ hand, ...p }) => ({ ...p, count: hand.length, presence: p.bot ? 'bot' : 'online', avatar: null })), stockCount: room.stock.length, topDiscard: room.discard.at(-1) ?? null,
    indicator: room.indicator, wildRank: room.indicator?.rank ?? 0, turn, phase: room.phase, deadline: room.deadline, serverTime: Date.now(), drawnOpen: turn === id ? room.drawnOpen : null,
    result: room.result, history: [], activity: [], messages: [], hasPassword: false, mode: 'points', target: 0, dropPenalties: [20, 40], game: null, quick: false, quickStartAt: null };
};
const actions = {
  addBot() { need(room.players.length < 6, 'This table is full.'); room.players.push(player(`bot-${hex(8)}`, `Bot ${room.players.length}`, true)); },
  start() {
    need(room.players.length > 1, 'At least 2 players are needed.');
    const rest = deck(); room.players.forEach(p => { p.hand = p.bot ? rest.splice(0, 13) : [...winning.filter(c => c !== wanted), rest.pop()].sort(() => Math.random() - 0.5); Object.assign(p, { dropped: false, penalty: 0, turns: 0 }); });
    const indicator = rest.splice(rest.findIndex(c => c.rank === 1), 1)[0];
    Object.assign(room, { status: 'playing', round: room.round + 1, result: null, indicator, turn: 0, phase: 'draw', drawnOpen: null, deadline: Date.now() + TURN, discard: [rest.splice(rest.findIndex(c => c.rank !== 1), 1)[0]], stock: [...rest, wanted] });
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
  drop(me) { need(room.phase === 'draw', 'Discard before dropping.'); me.dropped = true; me.penalty = me.turns ? 40 : 20; finish(room.players.find(p => !p.dropped), 'last-player'); },
};
const sessionView = s => ({ id: s.id, csrf: s.csrf, room: room?.code ?? null, rooms: room ? [room.code] : [], tableLimit: 3, account: s.name ? { name: s.name, username: s.name, points: 1000 } : null });
async function handle(request, response, body) {
  const url = new URL(request.url, 'http://x'), route = url.pathname.replace('/api/', '');
  if (url.pathname === '/dev/fail') { failures = body.times ?? 1; return { ok: true }; }
  let token = /mr_session=(\w+)/.exec(request.headers.cookie || '')?.[1], session = sessions.get(token);
  const open = data => { sessions.delete(token); token = hex(32); session = { csrf: hex(24), ...data }; sessions.set(token, session); response.setHeader('Set-Cookie', `mr_session=${token}; Max-Age=2592000; Path=/; HttpOnly; SameSite=Strict`); return sessionView(session); };
  if (route === 'session') return session ? sessionView(session) : open({ id: hex(16) });
  need(session, 'Your session expired. Reload this page.', 401);
  if (request.method === 'POST') need(!request.headers.origin && request.headers['x-csrf-token'] === session.csrf, 'Request verification failed. Reload the page.', 403);
  if (route === 'login') { need(body.password?.length >= 10, 'Incorrect username or password.'); return open({ id: session.id, name: body.username }); }
  if (route === 'register') { need(body.password?.length >= 10, 'Use a password with 10–128 bytes.'); return open({ id: session.id, name: body.name }); }
  if (route === 'logout') return open({ id: hex(16) });
  need(session.name, 'Create an account or sign in to play.', 401);
  tick();
  const mine = room?.players.find(p => p.id === session.id);
  if (route === 'tables') {
    need(/^[a-f0-9]{32}$/.test(url.searchParams.get('client')), 'Invalid presence update.');
    return { tables: mine ? [{ code: room.code, status: room.status, round: room.round, yourTurn: room.players[room.turn]?.id === session.id && room.status === 'playing', playerCount: room.players.length, mode: 'points', target: 0 }] : [],
      active: mine && url.searchParams.get('code') === room.code ? view(session.id) : null, account: { points: 1000 }, tableLimit: 3, serverTime: Date.now() };
  }
  if (route === 'create') { room = { code: hex(6).toUpperCase(), host: session.id, status: 'lobby', round: 0, version: 0, players: [player(session.id, session.name, false)], stock: [], discard: [], indicator: null, turn: 0, phase: 'draw', deadline: 0, result: null }; return view(session.id); }
  need(room && (body.code || '').toUpperCase() === room.code && mine, 'Room not found or expired. Check the invite code.', 404);
  if (route === 'join') return view(session.id);
  if (failures > 0) { failures--; throw new Refused('Practice server: this move was refused on purpose.'); }
  if (body.action === 'arrange') {
    const held = new Set(mine.hand.map(c => c.id)), found = groups.filter(([, cards]) => cards.every(c => held.has(c.id))).map(([type, cards]) => ({ type, ids: cards.map(c => c.id) })), placed = new Set(found.flatMap(g => g.ids));
    return { groups: found, loose: mine.hand.filter(c => !placed.has(c.id)).map(c => c.id), valid: false, deadwood: 0, counts: {} };
  }
  if (body.version !== room.version) throw new Refused('The table changed. Your hand has been refreshed; try again.', 409, view(session.id));
  if (body.action === 'leave') { need(room.status !== 'playing', 'You can leave after the round ends. Drop to sit this round out.'); room = null; return { left: true }; }
  need(actions[body.action], 'Unknown table action.');
  if (['draw', 'discard', 'declare'].includes(body.action)) need(room.players[room.turn].id === session.id, 'It is not your turn.');
  actions[body.action](mine, body); room.version++; return view(session.id);
}
createServer(async (request, response) => {
  let text = ''; for await (const chunk of request) text += chunk;
  let status = 200, result;
  try { result = await handle(request, response, text ? JSON.parse(text) : {}); }
  catch (error) { status = error.status || 500; result = { error: error.message, ...(error.state && { state: error.state }) }; if (status === 500) console.error(error); }
  if (request.method === 'POST') console.log(request.url, text.replace(/"password":"[^"]*"/, '"password":"…"').slice(0, 160), status);
  setTimeout(() => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(result)); }, wait);
}).listen(port, '127.0.0.1', () => console.log(`Practice server on http://localhost:${port}`));
