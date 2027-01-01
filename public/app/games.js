/** Games besides rummy: the chosen game on the home page, their table, and their moves. Markup is in ui/games/. */
import { gameKey, gameName } from '../ui/games/catalog.js';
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
const focusKey = el => el?.dataset.gameMove || el?.dataset.remove || el?.dataset.friendInvite || el?.dataset.botLevel || el?.dataset.action || '';
export function renderGameRoom() {
  const focused = app.contains(document.activeElement) ? document.activeElement : null, key = focusKey(focused), voice = focusedVoiceControl(focused);
  const start = focused?.selectionStart, end = focused?.selectionEnd, chat = sidebarChatPosition(), pageY = scrollY;
  const rules = app.querySelector('.game-rules')?.open, sameView = app.dataset.gameView === `${S.state.code}:${S.state.status}`;
  app.className = 'room-page game-page'; app.dataset.gameView = `${S.state.code}:${S.state.status}`;
  app.innerHTML = gameRoomMarkup(S.state, chrome(), { esc, seatAvatar, botLevel: S.botLevel, chatDraft: S.chatDraft });
  if (sameView && rules !== undefined) app.querySelector('.game-rules').open = rules;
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
  try { const room = await request('/api/create', { game: S.homeGame, bot: S.botLevel }); accept(room); history.replaceState({}, '', `/?room=${room.code}`); }
  catch (e) { if (!e.status || e.status >= 500) setConnection('reconnecting'); toast(e.message, true); button.textContent = label; }
  finally { S.busy = false; syncControls(); }
}
export function install() {
  try { S.homeGame = gameKey(localStorage.getItem('mr-game')); } catch { /* Optional preference. */ }
  app.addEventListener('click', async event => {
    const button = event.target.closest('button'); if (!button || button.disabled) return;
    if (button.dataset.pickGame) { if (!S.busy) pickGame(button.dataset.pickGame); }
    else if (button.hasAttribute('data-play-bot')) playBot(button);
    else if (button.dataset.gameMove) {
      // Every square is disabled while the move is sent, so the focus waits on the line that says whose turn it is.
      document.querySelector('#game-status').focus({ preventScroll: true });
      if (await action('move', JSON.parse(button.dataset.gameMove)) && S.state?.status === 'playing') feedback('discard');
    }
  });
}
