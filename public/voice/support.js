/** Voice chat support: timing constants and stateless helpers shared by voice.js and voice/ice.js. */
export const ICE_WAIT_MS = 4000; // non-trickle: send the SDP once gathering completes or this elapses
export const CONNECT_TIMEOUT_MS = 15000; // offerer restarts once if not connected by then
export const SPEAK_INTERVAL_MS = 200;
export const SPEAK_THRESHOLD = 0.02; // RMS of the float time-domain signal
export const SPEAK_HOLD_MS = 600; // keeps the ring steady between syllables
export const JOIN_GRACE_MS = 4000; // ignore stale poll payloads that were in flight while joining
export const REJOIN_GAP_MS = 5000;
export const DISCONNECT_GRACE_MS = 5000; // offerer restarts ICE if a dropped link has not come back by then
export const ICE_REFRESH_MS = 10 * 60000; // fetch new relay credentials this long before they expire
export const BUSY_RETRY_MS = 3000; // a full server signal queue drains as peers poll; retry the offer soon after
// The server prunes a member after 25 s without a poll. Vanishing sooner after being listed means
// we were removed on purpose (this account joined voice on another device), so don't fight it.
export const MOVED_WINDOW_MS = 20000;
export const MIC = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false };

export const warn = (...args) => { try { console.warn('[voice]', ...args); } catch { /* no console */ } };
export const guard = fn => { try { fn(); } catch (e) { warn(e); } };
export const upper = value => String(value ?? '').toUpperCase();
export const fingerprint = sdp => ((/^a=fingerprint:(.+)$/m.exec(sdp || '') || [])[1] || '').trim();
export const sameSet = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

/** Waits for ICE gathering to finish (or ICE_WAIT_MS) so one complete SDP can be sent. */
export function gathered(pc) {
  return new Promise(resolve => {
    let timer = 0;
    const done = () => { clearTimeout(timer); pc.removeEventListener('icegatheringstatechange', check); resolve(); };
    function check() { if (pc.iceGatheringState === 'complete' && /a=candidate/.test(pc.localDescription?.sdp || '')) done(); }
    pc.addEventListener('icegatheringstatechange', check);
    timer = setTimeout(done, ICE_WAIT_MS);
    check();
  });
}


/** The hidden element that holds every peer's <audio>; created on first use. */
export function audioRoot() {
  let root = document.getElementById('voice-audio');
  if (!root) { root = document.createElement('div'); root.id = 'voice-audio'; root.hidden = true; document.body.appendChild(root); }
  return root;
}
/** A level meter on a media stream, or null without an audio context. */
export function createMeter(ctx, source) {
  if (!ctx) return null;
  try {
    const node = ctx.createMediaStreamSource(source), analyser = ctx.createAnalyser();
    analyser.fftSize = 512; node.connect(analyser);
    return { node, analyser, buf: new Float32Array(analyser.fftSize), loudAt: 0 };
  } catch (e) { warn('meter', e); return null; }
}
export const unmeter = m => { try { m?.node.disconnect(); } catch { /* already gone */ } };
/** Whether a meter heard speech recently; a loud sample refreshes its hold. */
export function speaking(m, now) {
  m.analyser.getFloatTimeDomainData(m.buf);
  let sum = 0; for (const v of m.buf) sum += v * v;
  if (Math.sqrt(sum / m.buf.length) > SPEAK_THRESHOLD) m.loudAt = now;
  return now - m.loudAt < SPEAK_HOLD_MS;
}
/** Tells the server we left, even while the page is being unloaded. */
export function leaveBeacon(code, csrf) {
  fetch('/api/action', {
    method: 'POST', keepalive: true, credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf() || '' },
    body: JSON.stringify({ code, action: 'voice', op: 'leave' }),
  }).catch(() => {});
}
/** The voice roster in a poll: members in order, their IDs, and who is muted. */
export function roster(voice) {
  const list = Array.isArray(voice?.members) ? voice.members : [];
  return { list, ids: new Set(list.map(m => String(m.id))), muted: new Set(list.filter(m => m.muted).map(m => String(m.id))) };
}
/** Signals newer than the last acknowledged one, oldest first. */
export const newSignals = (voice, ack) => (Array.isArray(voice?.signals) ? voice.signals : []).filter(s => Number(s.seq) > ack).sort((a, b) => Number(a.seq) - Number(b.seq));
/** Same certificate on a settled connection: an offer for it is an ICE restart, not a new peer. */
export const sameConnection = (pc, sdp) => pc.signalingState === 'stable' && !!pc.remoteDescription && fingerprint(pc.remoteDescription.sdp) === fingerprint(sdp);
/** Swaps a reopened microphone track into every live peer. */
export function replaceAudioTrack(peers, track) {
  for (const p of peers.values()) for (const sender of p.pc.getSenders()) {
    if (sender.track?.kind === 'audio') sender.replaceTrack(track).catch(e => warn('replaceTrack', e));
  }
}
