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

/** Call bar for the table. Numbers are coerced so no arbitrary string reaches the markup. */
export function voiceBarMarkup(v, esc) {
  if (!v.enabled) return '';
  if (!v.inCall) {
    return v.joining
      ? '<button type="button" class="button secondary small voice-join" data-voice="join" aria-pressed="false" disabled>Connecting…</button>'
      : '<button type="button" class="button secondary small voice-join" data-voice="join" aria-pressed="false">🎙 Join voice</button>';
  }
  const members = Number(v.members) || 0;
  const talking = Number(v.talking) || 0;
  const failed = Number(v.failed) || 0;
  const muted = Boolean(v.muted);
  return `<div class="voice-bar" role="group" aria-label="Voice chat"><button type="button" class="button secondary small" data-voice="mute" aria-pressed="${muted}">${muted ? 'Unmute' : 'Mute'}</button><span class="voice-count">${esc(members)} in call${talking ? ` · ${esc(talking)} talking` : ''}</span>${failed > 0 ? `<span class="voice-warning">${esc(failed)} can't connect</span>` : ''}<button type="button" class="button secondary small" data-voice="leave">Leave voice</button></div>`;
}
