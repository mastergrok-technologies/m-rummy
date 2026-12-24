/** Pure voice-chat renderers. No DOM access, no listeners; state lives in app.js. */

/** Deterministic offer role: exactly one side of a peer pair creates the offer. */
export const shouldOffer = (myId, peerId) => myId < peerId;

const toSet = value => new Set(value ?? []);

/** Seat indicator: '' (not in call), 'muted', 'talking' or 'in'. Muted beats talking. */
export function seatVoiceState(memberIds, mutedIds, talkingIds, id) {
  if (!toSet(memberIds).has(id)) return '';
  if (toSet(mutedIds).has(id)) return 'muted';
  if (toSet(talkingIds).has(id)) return 'talking';
  return 'in';
}

const icon = body => `<svg class="voice-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const mic = '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/>';
const micIcon = icon(mic);
const micOffIcon = icon(`${mic}<path d="M4 4l16 16"/>`).replace('class="voice-icon"', 'class="voice-icon voice-icon-off"');
const leaveIcon = icon('<path d="M3 14.5a13 13 0 0 1 18 0l-2.2 2.6-3.6-1.4v-2.6a9 9 0 0 0-6.4 0v2.6l-3.6 1.4z"/>');

/**
 * Call bar for the table. `fixed`: a friends table, where everyone stays in the call and can only mute. Numbers are coerced so no arbitrary string reaches the markup.
 * Each button's name is its .voice-label text (the icons are hidden from assistive tech), and app.js
 * patches .voice-label, .voice-count, .voice-badge and .voice-warning text in place.
 * .voice-badge repeats the member count for layouts that show only a badge; it is hidden from assistive tech.
 */
export function voiceBarMarkup(v, esc) {
  // A call in progress keeps Mute and Leave even if the operator turns voice off; only joining needs it on.
  if (!v.inCall) {
    if (!v.enabled) return '';
    return v.joining
      ? `<button type="button" class="button secondary small voice-join" data-voice="join" aria-pressed="false" disabled>${micIcon}<span class="voice-label">Connecting…</span></button>`
      : `<button type="button" class="button secondary small voice-join" data-voice="join" aria-pressed="false">${micIcon}<span class="voice-label">Join voice</span></button>`;
  }
  const members = Number(v.members) || 0;
  const talking = Number(v.talking) || 0;
  const failed = Number(v.failed) || 0;
  const muted = Boolean(v.muted);
  return `<div class="voice-bar" role="group" aria-label="Voice chat"><button type="button" class="button secondary small" data-voice="mute" aria-pressed="${muted}">${micIcon}${micOffIcon}<span class="voice-label">${muted ? 'Unmute' : 'Mute'}</span></button><span class="voice-badge" aria-hidden="true">${esc(members)}</span><span class="voice-count">${esc(members)} in call${talking ? ` · ${esc(talking)} talking` : ''}</span>${failed > 0 ? `<span class="voice-warning">${esc(failed)} can't connect</span>` : ''}${v.fixed ? '' : `<button type="button" class="button secondary small" data-voice="leave">${leaveIcon}<span class="voice-label">Leave voice</span></button>`}</div>`;
}
