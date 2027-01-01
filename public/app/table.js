/** The table views: waiting room, game board, clocks, table switching, confirmations and chat read state. */
import { confirmationDetails, confirmationIntent, confirmationProblem } from '../ui/table-flows.js';
import { quickSeconds } from '../ui/quick-play.js';
import { modeBadgeMarkup } from '../ui/game-modes.js';
import { avatarSource } from '../ui/avatars.js';
import { syncWaitingFriends } from './invites.js';
import { waitingRoomMarkup } from '../ui/waiting-room.js';
import { gameplayMarkup } from '../ui/gameplay.js';
import { arranging, gameplayGuidance, remainingSeconds } from '../board-state.js';
import { gameName } from '../ui/games/catalog.js';
import { isRoomCode } from '../ui/invite.js';
import { joinedTablesMarkup, tablePickerMarkup } from '../ui/tables.js';
import { action, poll, setConnection, submitCards, syncControls, syncVoice } from './sync.js';
import { S, app, card, chatAttention, enterTableFullscreen, esc, exitTableFullscreen, feedback, label, number, ranks, request, saveGroups, tableUi, toast, turnWarnings } from './core.js';
import { dragDiscardLegal, endCardDrag, markDropPlaces, markHandFit, scheduleDragFrame } from './drag.js';
import { renderGameRoom } from './games.js';
import { accept, landing, refreshHomeTables, refreshOpenProfile, setAccount, showHome } from './home.js';

export function confirm(title, text, action, kind, cardId) {
  document.querySelector('#confirm-title').textContent = title;
  document.querySelector('#confirm-text').textContent = text;
  S.confirmAction = action; S.confirmIntent = confirmationIntent(S.state,kind,cardId);
  document.querySelector('#confirm-details').innerHTML = confirmationDetails(S.state,kind,cardId,esc);
  document.querySelector('#confirm-yes').textContent = kind === 'drop' ? 'Drop this round' : kind === 'leave' ? 'Leave table' : 'Submit declaration';
  document.querySelector('#confirm-dialog').showModal(); syncFlowControls();
}
export function syncFlowControls() {
  if (document.querySelector('#confirm-dialog').open) {
    const problem = confirmationProblem(S.confirmIntent,S.state);
    const status = problem || (S.connection !== 'connected' ? 'Refreshing your table. Wait for a fresh snapshot before confirming.' : S.busy ? 'Wait for the current action to finish.' : '');
    const output = document.querySelector('#confirm-status'); if (output.textContent !== status) output.textContent = status;
    document.querySelector('#confirm-yes').disabled = !!status;
  }
  if (document.querySelector('#invite-dialog').open && (!S.state || S.state.code !== document.querySelector('#invite-room-code').textContent)) {
    document.querySelector('#invite-status').textContent = 'This table is no longer selected. Close the invite and check your joined tables.';
    for (const copy of document.querySelectorAll('.invite-copy-actions button')) copy.disabled = true;
  } else if (document.querySelector('#invite-dialog').open && S.state) {
    const seats = S.state.max || 6, openSeats = seats - S.state.players.length;
    document.querySelector('#invite-seat-summary').textContent = openSeats < 1 ? `${seats} / ${seats} seated · Table full` : `${openSeats} open ${openSeats === 1 ? 'seat' : 'seats'}`;
    document.querySelector('#invite-access-note').textContent = S.state.hasPassword ? 'Password protected. Send the room password separately; it is never included in this link.' : 'No room password. Share this private link only with people you want to invite.';
  }
}
export function turnText() {
  if (S.state.status === 'lobby') return 'The table is yours. Invite your people.';
  if (S.state.status === 'finished') return `${S.state.result.winnerName} takes the round.`;
  if (S.state.showdown) return `${gameplayGuidance(S.state, new Set()).title}.`;
  const p = S.state.players.find(p => p.id === S.state.turn);
  return S.state.turn === S.state.me ? S.state.phase === 'draw' ? 'Your turn. Pick a card.' : 'Select a discard. Make your move.' : `${p.name} is ${S.state.phase === 'draw' ? 'drawing' : 'choosing a discard'}…`;
}
export function connectionNotice() {
  return `<section id="connection-banner" class="connection-banner connection-notice" role="status" aria-live="polite" aria-atomic="true" hidden><div class="connection-notice-heading"><img src="/assets/figma/connection-lost.svg" alt="" width="86" height="86"><div><span class="connection-kicker">Network status · your table is safe</span><h2 id="connection-title">Connection interrupted</h2><p id="connection-detail"></p></div></div><div class="connection-notice-footer"><span class="connection-progress"><img src="/assets/figma/connection-loading.svg" alt="" width="56" height="56"><span id="connection-progress">Connecting…</span></span><button type="button" class="button" id="connection-retry">Reconnect now</button></div></section>`;
}
export function updateConnectionNotice() {
  const notice = document.querySelector('#connection-banner');
  if (!notice) return;
  const returningFocus = document.activeElement?.id === 'connection-retry';
  notice.setAttribute('aria-busy', S.connection === 'syncing' ? 'true' : 'false');
  notice.hidden = S.connection === 'connected';
  if (notice.hidden) {
    if (returningFocus) (document.querySelector('#connection') || document.querySelector('[data-switch-table]'))?.focus();
    return;
  }
  notice.dataset.connection = S.connection;
  const texts = {
    'connection-title': S.connection === 'syncing' ? 'Refreshing your table' : 'Internet connection lost',
    'connection-detail': S.state ? 'Reconnecting automatically. Your hand and groups stay here. Server timers keep running; game actions resume after the table is refreshed.' : 'Reconnecting to your tables automatically. Server timers keep running; no game actions will be replayed.',
    'connection-progress': S.connection === 'syncing' ? 'Verifying the latest table snapshot…' : 'Waiting for network · retrying automatically…',
  };
  for (const [id, text] of Object.entries(texts)) {
    const element = document.getElementById(id);
    if (element.textContent !== text) element.textContent = text;
  }
  const retry = document.querySelector('#connection-retry');
  retry.disabled = S.busy || S.polling;
  retry.textContent = S.polling ? 'Checking…' : 'Reconnect now';
}
// Small inline icons for the Figma table chrome (decorative; each button keeps its text label).
export const svgIcon = body => `<svg class="tool-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
export const toolIcon = {
  home: svgIcon('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  refresh: svgIcon('<path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/>'),
  settings: svgIcon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  chat: svgIcon('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01" stroke-width="3"/>'),
  view: svgIcon('<path d="M6 7l5 5-5 5M13 7l5 5-5 5"/>'),
  standings: svgIcon('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'),
  info: svgIcon('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>'),
  invite: svgIcon('<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>'),
  learn: svgIcon('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01"/>'),
};
/** Table chrome. During play the Figma table keeps only Home, Refresh, View cards, Settings and Chat on screen:
 * Invite, Leave, Standings, How to play and Learn rummy live in the Settings sheet (ui/panels/settings.js), and the
 * joined tables and the call bar's slot move into the gameplay markup (control bar and hand panel). */
export function roomChrome(playing = false) {
  return `<div class="room-heading"><div><div class="eyebrow">Your private club <span class="connection" id="connection" tabindex="-1">● Connected</span></div><h1>The friends’ table<span class="round-badge">${S.state.round ? `Round ${S.state.round}` : 'Waiting room'}</span></h1><div class="mode-badges" data-room-game-mode>${modeBadgeMarkup(S.state, esc)}</div></div>${playing ? '' : `<div class="button-row"><button class="button secondary small" data-action="invite">${toolIcon.invite}<span class="tool-label">Invite friends</span> <span class="tool-arrow">↗</span></button><button class="icon-button leave-button" data-action="leave" aria-label="Leave table" title="Leave table">${S.state.status === 'lobby' ? '<img src="/assets/figma/arrow-left.svg" alt="" width="24" height="24">' : '⇥'}</button></div>`}</div>
  ${playing ? '' : '<div id="table-switcher"></div>'}<nav class="board-toolbar" aria-label="Table tools"><button type="button" class="button secondary small" data-home>${toolIcon.home}<span class="tool-label">Home</span></button>${playing ? '' : `<button class="button secondary small tool-learn" data-action="tutorial">${toolIcon.learn}<span class="tool-label">Learn rummy</span></button>`}<button class="button secondary small side-button" data-panel="chat" aria-label="Chat" aria-describedby="chat-unread-description">${toolIcon.chat}<span class="tool-label">Chat</span> <span id="chat-unread-count" class="chat-unread-count" aria-hidden="true" hidden></span></button><span id="chat-unread-description" class="sr-only" role="status" aria-live="polite"></span><button class="button secondary small tool-view-cards" data-panel="hand" ${!S.state.hand.length ? 'disabled' : ''}>${toolIcon.view}<span class="tool-label">View cards</span></button>${playing ? '' : `<button class="button secondary small tool-standings" data-panel="standings">${toolIcon.standings}<span class="tool-label">Standings</span></button><button class="button secondary small tool-info" data-panel="information">${toolIcon.info}<span class="tool-label">Table info</span></button>`}<button class="button secondary small side-button" data-panel="settings">${toolIcon.settings}<span class="tool-label">Settings</span></button><button type="button" class="button secondary small tool-refresh" data-action="refresh"><span class="tool-label">Refresh</span>${toolIcon.refresh}</button></nav>${playing ? '' : '<div id="voice-slot" class="voice-slot"></div>'}
  ${connectionNotice()}<div id="command-status" class="sr-only" role="status"></div>
`;
}
// Use each player's stable seat index across waiting and active boards.
export function seatAvatar(player) {
  const i = S.state.players.findIndex(p => p.id === player.id) % 6; // Six pictures; bigger tables use them again.
  return player.bot ? '<span aria-hidden="true">✦</span>' : `<img data-avatar-player="${esc(player.id)}" src="${avatarSource(player.avatar) || `/assets/figma/avatar-${i + 1}.${[1, 2, 3].includes(i) ? 'svg' : 'png'}`}" alt="" width="96" height="96">`;
}
export function sidebarChatPosition() {
  const messages = document.querySelector('#messages');
  return messages ? { code: messages.dataset.table, top: messages.scrollTop, follow: messages.scrollHeight - messages.clientHeight - messages.scrollTop <= 24 } : null;
}
export function restoreSidebarChat(position) {
  const messages = document.querySelector('#messages'); if (!messages) return;
  messages.dataset.table = S.state.code;
  messages.scrollTop = position?.code === S.state.code && !position.follow ? position.top : messages.scrollHeight;
}
export function chatIsRead() {
  if (document.hidden) return false;
  const dialog = document.querySelector('#game-dialog');
  const inChat = dialog.open && S.openGamePanel === 'chat';
  if (!inChat && document.querySelector('dialog[open]')) return false;
  const messages = document.querySelector(inChat ? '#dialog-messages' : '#messages');
  // A sidebar hidden by the layout (phones, landscape play) has no boxes: nobody can be reading it.
  if (!inChat && !messages?.getClientRects().length) return false;
  if (!messages || messages.scrollHeight - messages.clientHeight - messages.scrollTop > 24) return false;
  const box = messages.getBoundingClientRect();
  return inChat || (box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth);
}
export function markChatRead() {
  const entry = S.state && chatAttention.get(S.state.code); if (entry) entry.unread = [];
}
export function syncChatIndicators() {
  if (!S.state) return;
  if (chatIsRead()) markChatRead();
  const count = chatAttention.get(S.state.code)?.unread.length || 0;
  const badge = document.querySelector('#chat-unread-count');
  if (badge) { badge.hidden = count === 0; badge.textContent = String(count); }
  const description = document.querySelector('#chat-unread-description'), text = count ? `${count} new messages at this table.` : 'No new messages at this table.';
  if (description && description.textContent !== text) description.textContent = text;
  for (const [listId,buttonId] of [['messages','sidebar-chat-latest'],['dialog-messages','dialog-chat-latest']]) {
    const list = document.getElementById(listId), button = document.getElementById(buttonId);
    if (!list || !button) continue;
    button.hidden = list.scrollHeight - list.clientHeight - list.scrollTop <= 24;
    button.textContent = count ? `Latest messages (${count} new) ↓` : 'Latest messages ↓';
  }
}
// The call bar is rebuilt by syncVoice after a room re-render, so its focus is put back afterwards.
export const focusedVoiceControl = el => (el?.closest?.('#voice-slot') && ['join', 'mute', 'leave'].includes(el.dataset.voice) ? el.dataset.voice : null);
export function restoreVoiceFocus(control) {
  if (!control) return;
  const slot = document.querySelector('#voice-slot');
  (slot?.querySelector(`[data-voice="${CSS.escape(control)}"]:not(:disabled)`) || slot?.querySelector('[data-voice]:not(:disabled)'))?.focus({ preventScroll: true });
}
export function renderWaitingRoom() {
  const focused = document.activeElement;
  const focusKey = focused?.dataset.remove || focused?.dataset.friendInvite || focused?.dataset.action;
  const cursor = focused?.selectionStart, cursorEnd = focused?.selectionEnd, chatPosition = sidebarChatPosition(), pageY = scrollY;
  const voiceControl = focusedVoiceControl(focused);
  app.className = 'room-page waiting-page';
  app.innerHTML = waitingRoomMarkup(S.state, S.chatDraft, roomChrome(), esc, seatAvatar, S.botLevel, Date.now() + S.clockOffset);
  restoreSidebarChat(chatPosition); syncWaitingFriends();
  if (focused?.id === 'chat-input') { const input = document.querySelector('#chat-input'); input.focus({preventScroll:true}); input.setSelectionRange(cursor, cursorEnd ?? cursor); }
  else if (focused?.id === 'messages') document.querySelector('#messages').focus({preventScroll:true});
  else if (focusKey) [...app.querySelectorAll('[data-remove], [data-friend-invite], [data-action]')].find(el => (el.dataset.remove || el.dataset.friendInvite || el.dataset.action) === focusKey && !el.disabled)?.focus();
  if (chatPosition?.code === S.state.code && ['messages','chat-input'].includes(focused?.id)) window.scrollTo(0,pageY);
  renderTableSwitcher(); syncControls(true); syncVoice();
  restoreVoiceFocus(voiceControl);
}
export function renderRoom() {
  if (S.state.kind) { renderGameRoom(); return; }
  // A held or dragged card keeps its hand panel through a re-render, so a poll never takes the card from under
  // the finger; the fresh hand is drawn when the drag ends. A new table, round or screen cancels the drag instead.
  const keepHand = S.cardDrag && S.cardDrag.mode !== 'scroll' && S.state.status === 'playing' && app.dataset.gameView === `${S.state.code}:${S.state.round}` ? document.querySelector('#player-hand-panel') : null;
  if (S.cardDrag && !keepHand) endCardDrag(false);
  if (S.state.status === 'lobby') { renderWaitingRoom(); return; }
  const focused = document.activeElement;
  const focus = focused?.id, focusedCard = focused?.dataset.card, focusedAction = focused?.dataset.action;
  const selectionStart = focused?.selectionStart, selectionEnd = focused?.selectionEnd;
  const sameView = app.dataset.gameView === `${S.state.code}:${S.state.round}`;
  const handScroll = sameView ? document.querySelector('.hand-scroll')?.scrollLeft || 0 : 0;
  const pageY = window.scrollY, focusInApp = app.contains(focused);
  const handFocused = focused?.classList.contains('hand-scroll');
  const voiceControl = sameView && focusInApp ? focusedVoiceControl(focused) : null;
  const chatPosition = sidebarChatPosition();
  app.className = `room-page ${S.state.status === 'playing' ? 'gameplay-page' : ''}`;
  app.innerHTML = gameplayMarkup(S.state, S.groups, S.selected, S.chatDraft, roomChrome(S.state.status === 'playing'), { esc, number, card, seatAvatar, botLevel: S.botLevel, now: Date.now() + S.clockOffset, turnText, ranks, looseOrder: S.looseOrder, watching: S.watching, wrongDeclare: S.wrongDeclare === `${S.state.code}:${S.state.round}` ? S.state.me : '' });
  const freshHand = keepHand && app.querySelector('#player-hand-panel');
  if (freshHand) {
    freshHand.replaceWith(keepHand); S.cardDrag.stale = true;
    if (S.cardDrag.mode === 'drag') { S.cardDrag.discard = dragDiscardLegal(S.cardDrag.cardId); markDropPlaces(S.cardDrag.discard); scheduleDragFrame(); }
  } else if (keepHand) endCardDrag(false);
  restoreSidebarChat(chatPosition);
  app.dataset.gameView = `${S.state.code}:${S.state.round}`;
  if (sameView && focusInApp) {
    const target = focusedCard ? app.querySelector(`[data-card="${CSS.escape(focusedCard)}"]`) : focusedAction ? app.querySelector(`[data-action="${CSS.escape(focusedAction)}"]`) : handFocused ? app.querySelector('.hand-scroll') : focus ? document.getElementById(focus) : null;
    (target && !target.disabled ? target : document.querySelector('#player-hand-title'))?.focus({ preventScroll: true });
    if (focus === 'chat-input') document.querySelector('#chat-input').setSelectionRange(selectionStart, selectionEnd ?? selectionStart);
  }
  const hand = document.querySelector('.hand-scroll'); if (hand) hand.scrollLeft = handScroll;
  markHandFit();
  renderTableSwitcher(); updateClock(); syncControls(true); syncVoice();
  restoreVoiceFocus(voiceControl);
  // Restore the page position only after the table switcher has its height back.
  if (sameView && focusInApp) window.scrollTo(0, pageY);
}
export function updateClock() {
  updateTableClocks();
  if (!S.state) return;
  for (const clock of document.querySelectorAll('[data-declaration-clock]')) clock.textContent = `${remainingSeconds(S.state.deadline, S.clockOffset)}s left on your turn`;
  const seconds = remainingSeconds(S.state.deadline, S.clockOffset);
  for (const el of document.querySelectorAll('[data-quick-countdown]')) { const left = quickSeconds(S.state.quickStartAt, Date.now() + S.clockOffset); if (left !== null && el.textContent !== String(left)) el.textContent = left; }
  for (const el of document.querySelectorAll('[data-deadline-clock]')) { const text = `${seconds} s`; if (el.textContent !== text) el.textContent = text; }
  // Player pills: only the current player's ring counts down.
  for (const ring of document.querySelectorAll('[data-timer]')) {
    const current = S.state.status === 'playing' && ring.dataset.timer === S.state.turn, text = current ? `${seconds}s` : '';
    if (ring.textContent !== text) ring.textContent = text;
    ring.style.setProperty('--progress', current ? String(Math.min(1, seconds / (S.state.turnSeconds || 60))) : '0');
    ring.classList.toggle('urgent', current && seconds <= 15);
  }
  // Time is nearly up after a declaration: send the groups as they stand.
  if (seconds <= 2 && arranging(S.state) && !S.busy) submitCards();
  const el = document.querySelector('#turn-clock'); if (!el) return;
  el.textContent = `${seconds}s`; el.classList.toggle('urgent', seconds <= 15);
  const timing = document.querySelector('#hand-turn-timing');
  if (timing && !timing.hidden) {
    document.querySelector('#hand-turn-clock').textContent = seconds ? `${seconds}s left to play` : 'Waiting for the table update…';
    document.querySelector('#turn-progress').value = Math.min(60, seconds);
    timing.classList.toggle('urgent', seconds <= 15);
    const key = `${S.state.code}:${S.state.round}:${S.state.deadline}`;
    // The last ten seconds of your own turn tick once a second; the first of them also vibrates.
    if (seconds >= 1 && seconds <= 10 && S.lastTick !== `${key}:${seconds}`) { S.lastTick = `${key}:${seconds}`; feedback('tick'); }
    if (seconds <= 10 && turnWarnings.get(S.state.code) !== key) {
      turnWarnings.set(S.state.code, key); if (seconds) feedback('hurry'); const live = document.querySelector('#turn-live');
      if (live) live.textContent = seconds ? `Your turn has ${seconds} seconds remaining.` : 'Your turn time has elapsed. Waiting for a fresh table update.';
    }
  }
}
export function stashTableUi() {
  if (!S.state) return;
  saveGroups(); tableUi.set(S.state.code, { round: S.state.round, selected: [...S.selected], chatDraft: S.chatDraft });
}
export function rememberTable(room) {
  const me = room.players.find(p => p.id === room.me);
  const summary = { code: room.code, version: room.version, round: room.round, status: room.status, phase: room.phase, deadline: room.deadline,
    yourTurn: room.status === 'playing' && room.turn === room.me && !me.dropped, dropped: !!me.dropped, playerCount: room.players.length,
    mode: room.mode, target: room.target, kind: room.kind, max: room.max };
  const index = S.tables.findIndex(t => t.code === room.code);
  if (index < 0) S.tables.push(summary); else S.tables[index] = summary;
  try { sessionStorage.setItem('mr-active-table', room.code); } catch { /* Optional recovery hint. */ }
}
export function renderTableSwitcher() {
  const root = document.querySelector('#table-switcher');
  if (!root) return;
  const focused = document.activeElement?.dataset.switchTable;
  const markup = joinedTablesMarkup(S.tables, S.state?.code, S.tableLimit, esc);
  // Preserve focus and horizontal scroll when a poll changes only deadlines.
  if (root.dataset.markup !== markup) {
    const scroll = root.querySelector('nav')?.scrollLeft || 0;
    root.innerHTML = markup; root.dataset.markup = markup;
    root.querySelector('nav').scrollLeft = scroll;
    if (focused) root.querySelector(`[data-switch-table="${CSS.escape(focused)}"]`)?.focus();
  }
  updateTableClocks();
}
export function updateTableClocks() {
  for (const progress of document.querySelectorAll('[data-table-progress]')) {
    const table = S.tables.find(t => t.code === progress.dataset.tableProgress);
    progress.hidden = !table || table.status !== 'playing' || !table.yourTurn;
    if (table) progress.value = Math.min(60, remainingSeconds(table.deadline, S.clockOffset));
  }
  // Control-bar chips: a mini ring and the seconds while a table is playing; gold on your turn, red when short.
  for (const ring of document.querySelectorAll('[data-table-ring]')) {
    const table = S.tables.find(t => t.code === ring.dataset.tableRing), live = table?.status === 'playing';
    const seconds = live ? remainingSeconds(table.deadline, S.clockOffset) : 0, text = live ? `${seconds}s` : '';
    if (ring.textContent !== text) ring.textContent = text;
    ring.style.setProperty('--progress', String(Math.min(1, seconds / 60)));
    ring.classList.toggle('urgent', live && seconds <= 15);
  }
  for (const label of document.querySelectorAll('[data-table-clock]')) {
    const table = S.tables.find(t => t.code === label.dataset.tableClock);
    if (!table) continue;
    label.textContent = table.status === 'lobby' ? `Waiting · ${table.playerCount}/${table.max || 6} seated` : table.status === 'finished' ? 'Round ended' : `${table.dropped ? 'Watching' : table.yourTurn ? 'Your turn' : 'Playing'} · ${remainingSeconds(table.deadline, S.clockOffset)}s`;
  }
}
export function acceptTableList(result) {
  S.tables = result.tables; S.tableLimit = result.tableLimit; S.clockOffset = result.serverTime - Date.now();
  for (const code of turnWarnings.keys()) if (!S.tables.some(table => table.code === code)) turnWarnings.delete(code);
  for (const code of chatAttention.keys()) if (!S.tables.some(table => table.code === code)) chatAttention.delete(code);
  // Every page polls this, so it keeps the balance current after wins at any table.
  if (result.account) { setAccount(result.account); refreshOpenProfile(); }
  renderTableSwitcher(); refreshHomeTables();
}
export function tablePicker() {
  if (S.account) { showHome('joined'); return; }
  exitTableFullscreen();
  S.state = null; S.selected.clear(); S.groups = []; S.looseOrder = []; S.chatDraft = '';
  document.querySelector('#game-dialog').close();
  if (!S.tables.length) { history.replaceState({}, '', '/'); landing(); return; }
  history.replaceState({}, '', '/'); app.className = 'room-page';
  app.innerHTML = tablePickerMarkup(S.tables.length, S.tableLimit, connectionNotice());
  renderTableSwitcher(); syncControls();
}
export async function switchTable(code) {
  if (S.busy || S.connection !== 'connected' || code === S.state?.code) return;
  if (S.tables.find(t => t.code === code)?.status === 'playing' && !gameName(S.tables.find(t => t.code === code))) enterTableFullscreen();
  else S.fullscreenOffered = false;
  stashTableUi(); S.tableEpoch++; S.busy = true; setConnection('syncing');
  document.querySelector('#game-dialog').close();
  try {
    const result = await request(`/api/tables?code=${encodeURIComponent(code)}`); acceptTableList(result);
    if (!result.active) { tablePicker(); toast('That table is no longer available. Choose another table.', true); }
    else { accept(result.active); history.replaceState({}, '', `/?room=${S.state.code}`); }
    setConnection('connected');
  } catch (e) { setConnection('reconnecting'); toast(e.message, true); }
  finally { S.busy = false; syncControls(); }
}
export async function restoreTables() {
  const invite = new URLSearchParams(location.search).get('room')?.toUpperCase();
  let preferred = invite;
  try { preferred ||= sessionStorage.getItem('mr-active-table'); } catch { /* Optional recovery hint. */ }
  const memberships = S.session.rooms || (S.session.room ? [S.session.room] : []);
  const code = memberships.includes(preferred) ? preferred : memberships[0];
  const result = await request(`/api/tables${code ? `?code=${encodeURIComponent(code)}` : ''}`); acceptTableList(result);
  if (S.account && isRoomCode(invite || '') && !memberships.includes(invite)) { landing(); return; }
  if (result.active) { accept(result.active); history.replaceState({}, '', `/?room=${S.state.code}`); }
  else if (!S.tables.length) landing();
  else tablePicker();
}

/** Listeners and start-up work for this module, run once by app.js in the original order. */
export function install() {
  document.addEventListener('scroll', event => {
    if (['messages','dialog-messages'].includes(event.target.id)) syncChatIndicators();
  }, true);
}
