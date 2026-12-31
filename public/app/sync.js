/** Presence, control state, table actions, voice chat wiring and the polling loop. */
import { showNotice } from './notice.js';
import { avatarSource } from '../ui/avatars.js';
import { watching, arrangedGroups, gameplayGuidance, presencePresentation } from '../board-state.js';
import { declarationStatus } from '../ui/panels/declaration.js';
import { seatVoiceState, voiceBarMarkup } from '../ui/voice.js';
import { S, app, card, chatAttention, commandSelector, esc, feedback, label, request, saveGroups, tableUi, toast } from './core.js';
import { accept, openTableEntry, tableEntryMode } from './home.js';
import { acceptTableList, markChatRead, renderRoom, stashTableUi, syncChatIndicators, syncFlowControls, tablePicker, updateConnectionNotice } from './table.js';
import { syncAccountPageControls, syncAuthControls, syncProfileControls } from './account.js';
import { showGamePanel } from './panels.js';

export function updatePresence() {
  if (!S.state) return;
  for (const image of document.querySelectorAll('[data-avatar-player]')) {
    const i = S.state.players.findIndex(p => p.id === image.dataset.avatarPlayer);
    if (i < 0) continue;
    const source = avatarSource(S.state.players[i].avatar) || `/assets/figma/avatar-${i + 1}.${[1, 2, 3].includes(i) ? 'svg' : 'png'}`;
    if (image.getAttribute('src') !== source) image.src = source;
  }
  for (const badge of document.querySelectorAll('[data-presence-player]')) {
    const player = S.state.players.find(p => p.id === badge.dataset.presencePlayer);
    if (!player) continue;
    const value = player.bot ? 'bot' : S.connection !== 'connected' ? player.id === S.state.me ? 'reconnecting' : 'unknown' : player.presence;
    const { status, label } = presencePresentation(value);
    // A heartbeat changes these nodes only, preserving hand and chat focus.
    if (badge.textContent !== label) badge.textContent = label;
    badge.dataset.presence = status;
    badge.setAttribute('aria-label', `${player.name}: ${label}`);
    const seat = badge.closest('[data-player-seat]');
    if (seat) seat.dataset.playerPresence = status;
  }
  // Pill bubbles follow presence too; your own "Wrong declare" keeps priority.
  const declaredWrong = S.wrongDeclare === `${S.state.code}:${S.state.round}`;
  for (const pill of app.querySelectorAll('.bubble-host[data-player-seat]')) {
    const player = S.state.players.find(p => p.id === pill.dataset.playerSeat);
    if (!player) continue;
    const text = declaredWrong && player.id === S.state.me ? 'Wrong declare' : ['away', 'offline'].includes(player.presence) ? 'Player away' : '';
    let bubble = pill.querySelector('.pill-bubble');
    if (!text) { bubble?.remove(); continue; }
    if (!bubble) { bubble = document.createElement('span'); bubble.className = 'pill-bubble'; pill.append(bubble); }
    if (bubble.textContent !== text) bubble.textContent = text;
  }
}
export function syncControls(fresh = false) {
  for (const control of document.querySelectorAll('#table-entry-form input, #table-password-toggle, [data-table-mode]')) control.disabled = S.busy;
  document.querySelector('#table-entry-submit').textContent = S.busy ? (tableEntryMode === 'create' ? 'Creating table…' : 'Joining table…') : tableEntryMode === 'create' ? 'Create table' : 'Join table';
  syncFlowControls(); syncAuthControls(); updateConnectionNotice(); syncProfileControls(); syncAccountPageControls(); syncChatIndicators();
  for (const button of document.querySelectorAll('[data-quick-play]')) button.disabled = S.busy || S.connection !== 'connected' || S.tables.length >= S.tableLimit;
  for (const button of document.querySelectorAll('[data-switch-table], [data-attention-table], [data-add-table], [data-home-entry], #table-entry-form button[type="submit"]')) button.disabled = S.busy || S.connection !== 'connected' || ((button.hasAttribute('data-add-table') || button.hasAttribute('data-home-entry')) && S.tables.length >= S.tableLimit);
  for (const button of document.querySelectorAll('[data-home], [data-results-home], [data-home-tab], [data-home-filter]')) button.disabled = S.busy;
  if (!S.state) {
    if (S.pendingHomeInvite && !S.busy && S.connection === 'connected') {
      const invite = S.pendingHomeInvite; S.pendingHomeInvite = '';
      if (S.tables.length < S.tableLimit) openTableEntry('join', invite);
      else toast('All your table seats are in use. Leave a table between rounds before joining this invite.', true);
    }
    app.setAttribute('aria-busy', String(S.busy));
    return;
  }
  const blocked = S.busy || S.connection !== 'connected';
  app.querySelectorAll(commandSelector).forEach(button => {
    if (fresh || !button.dataset.legal) button.dataset.legal = button.disabled ? 'no' : 'yes';
    button.disabled = blocked || button.dataset.legal === 'no';
  });
  app.querySelectorAll('[data-card], [data-ungroup], [data-action="sort"], [data-action="group"]').forEach(button => {
    if (fresh || !button.dataset.legal) button.dataset.legal = button.disabled ? 'no' : 'yes';
    button.disabled = S.busy || button.dataset.legal === 'no';
  });
  updatePresence();
  const guideTitle = document.querySelector('#turn-guide-title'), guideDetail = document.querySelector('#turn-guide-detail');
  if (guideTitle) {
    const guide = gameplayGuidance(S.state, S.selected);
    guideTitle.textContent = S.busy ? 'Sending your action…' : S.connection !== 'connected' ? 'Refreshing your table…' : guide.title;
    const detail = S.connection !== 'connected' ? 'Your hand is kept here. Server timers continue; actions resume after a fresh snapshot.' : S.busy ? 'Wait for confirmation before choosing another action.' : guide.detail;
    guideDetail.textContent = detail;
    const handHint = document.querySelector('#hand-action-hint'); if (handHint) handHint.textContent = detail;
  }
  app.setAttribute('aria-busy', String(S.busy));
  const indicator = document.querySelector('#connection');
  if (indicator) {
    indicator.textContent = S.connection === 'connected' ? '● Connected' : S.connection === 'syncing' ? '● Syncing' : '● Reconnecting';
    indicator.classList.toggle('offline', S.connection !== 'connected');
  }
  const arrangeButtons = document.querySelectorAll('[data-panel-action="arrange"], [data-action="arrange"]');
  const declarationStatusEl = document.querySelector('#declaration-turn-status');
  if (declarationStatusEl) {
    const text = declarationStatus(S.state, S.selected, S.busy, S.connection);
    if (declarationStatusEl.textContent !== text) declarationStatusEl.textContent = text;
  }
  for (const arrange of arrangeButtons) arrange.disabled = blocked || !!watching(S.state, S.watching).friend || S.state.status !== 'playing' || !S.state.hand.length;
  const dialogSend = document.querySelector('#dialog-chat-send');
  if (dialogSend) dialogSend.disabled = blocked || !S.chatDraft.trim();
  const counter = document.querySelector('#dialog-chat-count');
  if (counter) { counter.textContent = `${S.chatDraft.length}/240`; counter.classList.toggle('chat-count-warning', S.chatDraft.length >= 220); }
  const dialogStatus = document.querySelector('#dialog-chat-status');
  if (dialogStatus) dialogStatus.textContent = S.connection !== 'connected' ? 'Reconnecting. Your draft is kept until you can send.' : S.busy ? 'Sending your action…' : 'Only players at this table can read these messages.';
  const status = document.querySelector('#command-status');
  if (status) status.textContent = S.busy ? 'Sending your action…' : '';
}
export function setConnection(next) { S.connection = next; syncControls(); }
/** After a declaration: score me on the groups I have on screen. */
export const submitCards = () => action('submit', { groups: S.groups.map(group => group.ids) });
export async function action(actionName, extra = {}) {
  if (S.busy || !S.state || S.connection !== 'connected') return false;
  S.tableEpoch++; S.busy = true; syncControls();
  try {
    const result = await request('/api/action', { code: S.state.code, version: S.state.version, action: actionName, ...extra });
    if (actionName === 'arrange') {
      const arranged = arrangedGroups(result, S.state.hand, S.state.wildRank);
      S.groups = arranged.groups; saveGroups(); S.selected.clear(); renderRoom();
      toast(arranged.message, false, true);
    } else if (result.left) {
      const departed = S.state.code; S.state = null;
      if (S.voice?.snapshot().code === departed) S.voice.leave({ silent: true }); // the server dropped us from its call with the seat
      tableUi.delete(departed); chatAttention.delete(departed); S.tables = S.tables.filter(t => t.code !== departed); tablePicker();
    }
    else { if (['discard', 'declare'].includes(actionName)) S.selected.clear(); accept(result); if (['draw', 'discard'].includes(actionName)) feedback(actionName); if (actionName === 'chat') { markChatRead(); syncChatIndicators(); } saveGroups(); }
    return true;
  } catch (e) {
    if (!e.status || e.status >= 500) setConnection('reconnecting');
    feedback('error');
    if (actionName === 'declare' && e.status === 400) { S.declarationError = e.message; S.wrongDeclare = `${S.state.code}:${S.state.round}`; renderRoom(); showGamePanel('declaration'); }
    toast(e.message, true); return false;
  }
  finally { S.busy = false; syncControls(); }
}
export const voiceNotices = { moved: 'Voice moved to another device.', 'mic-lost': 'The microphone stopped. Tap Join voice to reconnect.' };
/** Voice snapshots: toast why a call ended by itself, then redraw the call bar. */
export function voiceChanged(snap) {
  if (snap?.notice && voiceNotices[snap.notice]) toast(voiceNotices[snap.notice], true);
  syncVoice();
}
export const voiceErrors = { 'mic-denied': 'Microphone access is off. Allow it in your browser settings to talk.', 'mic-unavailable': 'No microphone found on this device.' };
/** Call bar for the shown table, plus in-place seat indicators. Safe to call at any time. */
export function syncVoice() {
  if (!S.voice || !S.state) return;
  const snap = S.voice.snapshot(), here = snap.code === S.state.code, live = here && snap.inCall;
  const slot = document.querySelector('#voice-slot');
  if (slot) {
    const bar = { enabled: S.state.voiceEnabled === true, inCall: live, joining: here && snap.joining, muted: snap.muted,
      members: snap.members.size, talking: snap.talking.size, failed: snap.failed.size, fixed: !!S.state.seats };
    const markup = voiceBarMarkup(bar, esc);
    // Rebuild only when the bar's structure changes. Talking counts change every 200 ms, so text and
    // pressed state are patched in place: replacing the buttons mid-click would lose a Mute tap.
    const key = `${bar.enabled}:${bar.inCall}:${bar.joining}:${bar.failed > 0}:${bar.fixed}`;
    if (slot.dataset.key !== key) {
      const focused = slot.contains(document.activeElement) ? document.activeElement.dataset.voice : null;
      slot.innerHTML = markup; slot.dataset.key = key; slot.hidden = !markup;
      if (focused) (slot.querySelector(`[data-voice="${CSS.escape(focused)}"]`) || slot.querySelector('[data-voice]'))?.focus({ preventScroll: true });
    } else if (markup) {
      const next = document.createElement('template'); next.innerHTML = markup;
      for (const selector of ['.voice-count', '.voice-badge', '.voice-warning', '[data-voice="mute"] .voice-label']) {
        const from = next.content.querySelector(selector), to = slot.querySelector(selector);
        if (from && to && to.textContent !== from.textContent) to.textContent = from.textContent;
      }
      const pressed = next.content.querySelector('[data-voice="mute"]')?.getAttribute('aria-pressed'), mute = slot.querySelector('[data-voice="mute"]');
      if (pressed && mute && mute.getAttribute('aria-pressed') !== pressed) mute.setAttribute('aria-pressed', pressed);
    }
  }
  // My own call has the freshest roster; otherwise the room view shows who is talking already.
  const roster = Array.isArray(S.state.voice) ? S.state.voice : [];
  const memberIds = live ? snap.members : roster.map(m => String(m.id));
  const mutedIds = live ? snap.mutedIds : roster.filter(m => m.muted).map(m => String(m.id));
  const talking = live ? snap.talking : [];
  for (const seat of document.querySelectorAll('[data-player-seat]:not(.player-pill)')) {
    const value = seatVoiceState(memberIds, mutedIds, talking, seat.dataset.playerSeat);
    if (value) { if (seat.dataset.voice !== value) seat.dataset.voice = value; } else seat.removeAttribute('data-voice');
  }
}
function voiceFailed(e) {
  if (e?.message === 'voice-busy') return;
  toast(voiceErrors[e?.message] || (e?.status && e.message) || "Couldn't join voice. Try again.", true);
}
export function voiceCommand(kind) {
  if (!S.voice || !S.state) return;
  // A friends table: everyone is in the call once the cards are dealt, muted until they tap the microphone.
  if (kind === 'auto') {
    const { seats, status, voiceEnabled, code } = S.state;
    if (!seats || status === 'lobby' || !voiceEnabled || S.autoVoice === code) return;
    S.autoVoice = code; if (S.voice.snapshot().code === code) return;
    S.voice.join(code).then(() => { S.voice.setMuted(true); toast('You’re in the voice call, muted. Tap Unmute to talk.'); }).catch(voiceFailed);
    return;
  }
  // join() must start inside the tap so phones allow the microphone and audio playback.
  if (kind === 'join') S.voice.join(S.state.code).catch(voiceFailed);
  else if (kind === 'mute') S.voice.setMuted(!S.voice.snapshot().muted);
  else if (kind === 'leave') S.voice.leave();
}
export async function poll() {
  if ((!S.account && !S.state && !S.tables.length) || S.polling || S.busy) return;
  S.polling = true; const code = S.state?.code, epoch = S.tableEpoch;
  if (S.connection !== 'connected') setConnection('syncing');
  // Voice signalling rides this poll only; the payload is fed back only when this URL asked for it.
  const voiceParams = S.voice?.pollParams() || '';
  try {
    const query = `${code ? `&code=${encodeURIComponent(code)}` : ''}${voiceParams}`;
    const result = await request(`/api/tables${query ? `?${query.slice(1)}` : ''}`);
    if (voiceParams) S.voice.accept(result.voice ?? null);
    if (S.busy || epoch !== S.tableEpoch || code !== S.state?.code) return;
    S.failures = 0; acceptTableList(result); showNotice(result.notice);
    if (result.active) accept(result.active);
    else if (S.state) { stashTableUi(); tableUi.delete(code); tablePicker(); toast('Your selected table closed. Choose another table.', true); }
    else if (!S.tables.length && !document.querySelector('.home-page')) tablePicker();
    setConnection('connected');
  } catch (e) {
    if (S.busy || epoch !== S.tableEpoch || code !== S.state?.code) return;
    // Signed out from somewhere else, for example by a new password: start again at the sign-in page.
    if (e.status === 401 && S.account) { location.reload(); return; }
    if (++S.failures === 2) toast('Connection interrupted. Reconnecting automatically…', true);
    setConnection('reconnecting');
  } finally { S.polling = false; syncControls(); }
}
