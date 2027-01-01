/** Games besides rummy: the chosen game on the home page, their table, and their moves. Markup is in ui/games/. */
import { botCount, gameKey, gameName, games } from '../ui/games/catalog.js';
import { spokenCall, ticketNumbers } from '../ui/games/tambola.js';
import { gameRoomMarkup } from '../ui/games/room.js';
import { S, app, esc, feedback, request, toast } from './core.js';
import { accept, showHome } from './home.js';
import { syncWaitingFriends } from './invites.js';
import { action, setConnection, syncControls, syncVoice } from './sync.js';
import { connectionNotice, focusedVoiceControl, renderTableSwitcher, restoreSidebarChat, restoreVoiceFocus, seatAvatar, sidebarChatPosition, stashTableUi, toolIcon, updateClock } from './table.js';

function chrome() {
  const tool = (attrs, icon, label, more = '') => `<button type="button" class="button secondary small" ${attrs}>${toolIcon[icon]}<span class="tool-label">${label}</span>${more}</button>`;
  return `<div class="room-heading"><div><div class="eyebrow">Your private table <span class="connection" id="connection" tabindex="-1">● Connected</span></div><h1>${esc(gameName(S.state))}<span class="round-badge">${S.state.round ? `<span class="game-phone-name">${esc(gameName(S.state))} · </span>Game ${S.state.round}` : '<span class="game-phone-name">' + esc(gameName(S.state)) + ' · </span>Waiting room'}</span></h1></div><div class="button-row"><button type="button" class="icon-button leave-button" data-action="leave" aria-label="Leave table" title="Leave table">⇥</button></div></div>
  <div id="table-switcher" ${S.tableLimit > 1 ? '' : 'hidden'}></div><nav class="board-toolbar" aria-label="Table tools">${tool('data-home', 'home', 'Home')}${tool('data-panel="chat" aria-describedby="chat-unread-description"', 'chat', 'Chat', ' <span id="chat-unread-count" class="chat-unread-count" aria-hidden="true" hidden></span>')}<span id="chat-unread-description" class="sr-only" role="status" aria-live="polite"></span>${tool('data-panel="settings"', 'settings', 'Settings')}</nav><div id="voice-slot" class="voice-slot"></div>
  ${connectionNotice()}<div id="command-status" class="sr-only" role="status"></div>`;
}
/** Puts each piece in its place, then lets the ones that moved since the last picture walk there. Set from script: the page's
 * security policy allows no style attributes. */
let shown = null;
function placePieces() {
  const before = shown, calm = S.preferences.quietMotion === true || matchMedia('(prefers-reduced-motion: reduce)').matches; shown = S.state;
  const pieces = new Map([...app.querySelectorAll('[data-piece]')].map(el => { el.style.left = `${el.dataset.x}%`; el.style.top = `${el.dataset.y}%`; return [el.dataset.piece, el]; }));
  if (calm || document.hidden || !before || before.code !== S.state.code || before.round !== S.state.round || before.version === S.state.version) return;
  let wait = 0;
  for (const { key, points, sentBack } of games[S.state.kind].motion?.(before, S.state) || []) {
    const el = pieces.get(key), last = { left: el?.style.left, top: el?.style.top }; if (!el) continue;
    const frames = [...points.slice(0, -1).map(([x, y]) => ({ left: `${x / 0.15}%`, top: `${y / 0.15}%` })), last], duration = Math.min(900, 110 * points.length);
    // A token that is sent back waits for the one that lands on it.
    el.animate(frames, { duration: sentBack ? 300 : duration, delay: sentBack ? wait : 0, fill: 'backwards', easing: 'linear' }); if (!sentBack) wait = Math.max(wait, duration);
  }
}
/** What this player marked and chose, on this device only: marks for one round of one table, the two switches for good. */
const local = { key: '', marks: new Set(), auto: false, aloud: false, heard: 0 };
function syncLocal() {
  const key = `mr-marks-${S.state.code}-${S.state.round}`, called = S.state.play?.called || [];
  if (local.key !== key) {
    local.key = key; local.heard = called.length; local.marks = new Set();
    try { local.marks = new Set(JSON.parse(sessionStorage.getItem(key) || '[]')); } catch { /* Marked again by hand. */ }
  }
  // Only a number called while you look on is read out, not the ones you missed.
  if (called.length > local.heard) { if (local.aloud && S.state.status === 'playing') say(spokenCall(called.at(-1))); local.heard = called.length; }
}
function say(text) {
  if (!('speechSynthesis' in window)) return;
  try { speechSynthesis.cancel(); const words = new SpeechSynthesisUtterance(text); words.lang = 'en-IN'; speechSynthesis.speak(words); } catch { /* The number is on screen. */ }
}
function mark(number) {
  if (!S.state.play.called.includes(number)) { feedback('error'); toast(`${number} has not been called yet.`, true); return; }
  if (!local.marks.delete(number)) { local.marks.add(number); feedback('discard'); }
  try { sessionStorage.setItem(local.key, JSON.stringify([...local.marks])); } catch { /* Kept until the page closes. */ }
  renderGameRoom();
}
function toggleLocal(name) {
  local[name] = !local[name]; try { localStorage.setItem(`mr-tambola-${name}`, local[name] ? 'on' : 'off'); } catch { /* Optional preference. */ }
  // Numbers marked for you stay marked when you take over.
  if (name === 'auto' && !local.auto) { const called = new Set(S.state.play.called); for (const number of ticketNumbers(S.state)) if (called.has(number)) local.marks.add(number); }
  if (name === 'aloud' && local.aloud) say('Reading the numbers'); else if (name === 'aloud' && 'speechSynthesis' in window) speechSynthesis.cancel();
  renderGameRoom();
}
const focusKey = el => el?.dataset.gameMove || el?.dataset.mark || el?.dataset.localToggle || el?.dataset.remove || el?.dataset.friendInvite || el?.dataset.botLevel || el?.dataset.action || '';
export function renderGameRoom() {
  const focused = app.contains(document.activeElement) ? document.activeElement : null, key = focusKey(focused), voice = focusedVoiceControl(focused);
  const start = focused?.selectionStart, end = focused?.selectionEnd, chat = sidebarChatPosition(), pageY = scrollY;
  const opened = new Map([...app.querySelectorAll('details[data-keep]')].map(el => [el.dataset.keep, el.open])), seatScroll = app.querySelector('.game-seats')?.scrollLeft || 0, sameView = app.dataset.gameView === `${S.state.code}:${S.state.status}`;
  app.className = 'room-page game-page'; app.dataset.gameView = `${S.state.code}:${S.state.status}`;
  if (games[S.state.kind].usesLocal) syncLocal();
  app.innerHTML = gameRoomMarkup(S.state, chrome(), { esc, seatAvatar, botLevel: S.botLevel, chatDraft: S.chatDraft, local });
  placePieces();
  if (sameView) { for (const el of app.querySelectorAll('details[data-keep]')) if (opened.has(el.dataset.keep)) el.open = opened.get(el.dataset.keep); app.querySelector('.game-seats').scrollLeft = seatScroll; }
  restoreSidebarChat(chat); syncWaitingFriends(); renderTableSwitcher(); updateClock(); syncControls(true); syncVoice();
  if (focused?.id === 'chat-input') { const input = document.querySelector('#chat-input'); input.focus({ preventScroll: true }); input.setSelectionRange(start, end ?? start); }
  else if (focused?.id === 'messages') document.querySelector('#messages').focus({ preventScroll: true });
  else if (key || focused?.id === 'game-status') ([...app.querySelectorAll('button')].find(el => key && focusKey(el) === key && !el.disabled) || document.querySelector('#game-status')).focus({ preventScroll: true });
  restoreVoiceFocus(voice);
  if (focused) window.scrollTo(0, pageY);
}
/** The game chosen on the home page, remembered on this device. */
export function pickGame(key) {
  S.homeGame = gameKey(key);
  try { localStorage.setItem('mr-game', S.homeGame); } catch { /* Optional preference. */ }
  showHome('points'); document.querySelector(`[data-pick-game="${S.homeGame}"]`)?.focus({ preventScroll: true });
}
async function playBot(button) {
  if (S.busy || !S.account || S.connection !== 'connected') return;
  const label = button.textContent; stashTableUi(); S.tableEpoch++; S.busy = true; syncControls(); button.textContent = 'Setting up…';
  try { const room = await request('/api/create', { game: S.homeGame, bot: S.botLevel, ...(games[S.homeGame].manyBots && { bots: botCount(games[S.homeGame], S.botCount) }) }); accept(room); history.replaceState({}, '', `/?room=${room.code}`); }
  catch (e) { if (!e.status || e.status >= 500) setConnection('reconnecting'); toast(e.message, true); button.textContent = label; }
  finally { S.busy = false; syncControls(); }
}
export function install() {
  try { for (const name of ['auto', 'aloud']) local[name] = localStorage.getItem(`mr-tambola-${name}`) === 'on'; } catch { /* Optional preference. */ }
  try { const saved = Number(localStorage.getItem('mr-bot-count')); if (Number.isInteger(saved) && saved > 0) S.botCount = saved; } catch { /* Optional preference. */ }
  try { S.homeGame = gameKey(localStorage.getItem('mr-game')); } catch { /* Optional preference. */ }
  app.addEventListener('click', async event => {
    const button = event.target.closest('button'); if (!button || button.disabled) return;
    if (button.dataset.botCount) {
      S.botCount = Number(button.dataset.botCount); try { localStorage.setItem('mr-bot-count', S.botCount); } catch { /* Optional preference. */ }
      for (const one of app.querySelectorAll('[data-bot-count]')) one.setAttribute('aria-pressed', String(one === button));
    } else if (button.dataset.pickGame) { if (!S.busy) pickGame(button.dataset.pickGame); }
    else if (button.dataset.mark) mark(Number(button.dataset.mark));
    else if (button.dataset.localToggle) toggleLocal(button.dataset.localToggle);
    else if (button.hasAttribute('data-play-bot')) playBot(button);
    else if (button.dataset.gameMove) {
      // Every square is disabled while the move is sent, so the focus waits on the line that says whose turn it is.
      document.querySelector('#game-status').focus({ preventScroll: true });
      if (await action('move', JSON.parse(button.dataset.gameMove)) && S.state?.status === 'playing') feedback('discard');
    }
  });
}
