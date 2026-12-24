/**
 * Table voice chat: an audio-only WebRTC full mesh (at most 5 peers) signalled over the
 * app's existing /api/tables poll. This is the only stateful voice module; app.js feeds it
 * poll payloads and renders its snapshot() through the pure ui/voice.js renderers.
 */
import { shouldOffer } from './ui/voice.js';
import { BUSY_RETRY_MS, CONNECT_TIMEOUT_MS, DISCONNECT_GRACE_MS, JOIN_GRACE_MS, MIC, MOVED_WINDOW_MS, REJOIN_GAP_MS, SPEAK_INTERVAL_MS, audioRoot as pageAudio, createMeter, gathered, guard, leaveBeacon, newSignals, replaceAudioTrack, roster, sameConnection, sameSet, speaking, unmeter, upper, warn } from './voice/support.js';
import { createIceCredentials } from './voice/ice.js';
import { installDebugHooks } from './voice/debug.js';
/**
 * @param {{request: (path: string, body?: object) => Promise<any>, csrf?: () => string,
 *   onChange?: (snapshot: object) => void, myId: string | (() => string)}} options (the phone app also passes stand-ins for the page)
 */
export function createVoice({ request, csrf = () => '', onChange = () => {}, myId, document = globalThis.document, audioRoot = pageAudio,
  addEventListener = globalThis.addEventListener, removeEventListener = globalThis.removeEventListener }) {
  const me = () => String(typeof myId === 'function' ? myId() : myId);
  let code = null, inCall = false, joining = false, muted = false, ack = 0, gen = 0;
  let stream = null, ctx = null, localMeter = null, speakTimer = 0;
  let joinedAt = 0, rejoining = false, lastRejoin = 0, listedAt = 0, notice = null, refreshing = null;
  // Polls are serialized: `sent` tags the one in flight with when it left and which call it was for.
  // `shownAt` is when the page last came back from hidden (a phone lock stops polling meanwhile).
  let sent = null, shownAt = 0;
  let members = new Set(), mutedIds = new Set(), talking = new Set(), failed = new Set();
  let chains = new Map();
  let sessions = new Map(); // id -> roster joinedAt; a change means that member rejoined
  const peers = new Map(); // id -> {pc, offerer, restarted, timer, blip, audio, meter}

  // `notice` is set only for the one emit that reports why a call ended by itself: 'moved'
  // (this account joined voice elsewhere) or 'mic-lost' (the microphone could not be reopened).
  const snapshot = () => ({ code, inCall, joining, muted, notice, members: new Set(members), mutedIds: new Set(mutedIds), talking: new Set(talking), failed: new Set(failed) });
  const emit = () => { try { onChange(snapshot()); } catch (e) { warn('onChange', e); } };
  const notify = kind => { notice = kind; emit(); notice = null; };
  const post = body => request('/api/action', { code, action: 'voice', ...body });
  const ice = createIceCredentials({ post, generation: () => gen, peers });

  /** Serializes work per peer so offers/answers for one peer never interleave. */
  function run(id, fn) {
    const g = gen;
    const next = (chains.get(id) || Promise.resolve()).then(() => (g === gen ? fn() : undefined)).catch(e => warn('peer', id, e));
    chains.set(id, next);
    return next;
  }

  const meter = source => createMeter(ctx, source);

  function speakTick() {
    guard(() => {
      const now = Date.now(), next = new Set();
      const check = (id, m, silent) => { if (m && !silent && speaking(m, now)) next.add(id); };
      check(me(), localMeter, muted);
      for (const [id, p] of peers) check(id, p.meter, mutedIds.has(id));
      if (!sameSet(next, talking)) { talking = next; emit(); }
    });
  }

  function closePeer(id) {
    const p = peers.get(id);
    if (!p) return;
    peers.delete(id); clearTimeout(p.timer); clearTimeout(p.blip); unmeter(p.meter); talking.delete(id);
    try { p.pc.ontrack = null; p.pc.onconnectionstatechange = null; p.pc.close(); } catch { /* closed */ }
    if (p.audio) { p.audio.srcObject = null; p.audio.remove(); }
  }

  function markFailed(id) { if (!failed.has(id)) { failed.add(id); emit(); } }

  function recover(id, p) {
    if (peers.get(id) !== p) return;
    clearTimeout(p.timer); clearTimeout(p.blip); p.blip = 0;
    if (p.restarted) { markFailed(id); return; }
    p.restarted = true;
    run(id, () => sendOffer(id, p, true));
  }

  function armTimer(id, p, ms = CONNECT_TIMEOUT_MS) {
    clearTimeout(p.timer);
    p.timer = setTimeout(() => guard(() => {
      if (peers.get(id) === p && p.pc.connectionState !== 'connected') recover(id, p);
    }), ms);
  }

  function newPeer(id, offerer) {
    closePeer(id);
    let pc;
    // A bad ICE server entry (or a browser without WebRTC) throws here: show that peer as
    // unreachable instead of retrying it on every poll. The caller's run() chain logs the error.
    try { pc = new RTCPeerConnection({ iceServers: ice.servers() }); }
    catch (e) { markFailed(id); throw e; }
    const p = { pc, offerer, restarted: false, timer: 0, blip: 0, audio: null, meter: null };
    peers.set(id, p);
    for (const track of stream?.getAudioTracks() ?? []) pc.addTrack(track, stream);
    pc.ontrack = event => guard(() => {
      if (peers.get(id) !== p) return;
      const remote = event.streams[0] || new MediaStream([event.track]);
      if (p.audio?.srcObject === remote) return;
      if (!p.audio) {
        p.audio = document.createElement('audio');
        p.audio.autoplay = true; p.audio.playsInline = true; p.audio.setAttribute('playsinline', '');
        p.audio.dataset.peer = id; audioRoot().appendChild(p.audio);
      }
      p.audio.srcObject = remote;
      p.audio.play?.()?.catch?.(() => {});
      unmeter(p.meter); p.meter = meter(remote);
    });
    pc.onconnectionstatechange = () => guard(() => {
      if (peers.get(id) !== p) return;
      const state = pc.connectionState;
      // One ICE restart per outage: a recovered connection earns a fresh retry for the next blip.
      if (state === 'connected') { clearTimeout(p.timer); clearTimeout(p.blip); p.blip = 0; p.restarted = false; failed.delete(id); }
      else if (state === 'failed') { clearTimeout(p.blip); p.blip = 0; if (p.offerer) recover(id, p); else failed.add(id); }
      else if (state === 'disconnected' && p.offerer && !p.blip) {
        // Browsers may sit in 'disconnected' for a long time without reaching 'failed' (e.g. the
        // other phone changed network). Restart ICE if the link has not come back on its own.
        p.blip = setTimeout(() => guard(() => {
          p.blip = 0;
          if (peers.get(id) === p && pc.connectionState === 'disconnected') recover(id, p);
        }), DISCONNECT_GRACE_MS);
      }
      emit();
    });
    if (offerer) armTimer(id, p);
    return p;
  }

  async function sendOffer(id, p, restart) {
    const g = gen;
    // Also reaches a just-built peer: setConfiguration applies before its first gathering starts.
    await ice.fresh();
    if (g !== gen || peers.get(id) !== p) return;
    if (restart) {
      if (p.pc.signalingState === 'stable' && p.pc.remoteDescription) { p.pc.restartIce(); armTimer(id, p); }
      else { p = newPeer(id, true); p.restarted = true; } // never answered: start over
    }
    await p.pc.setLocalDescription(await p.pc.createOffer());
    await gathered(p.pc);
    if (g !== gen || peers.get(id) !== p) return;
    try { await post({ op: 'signal', to: id, kind: 'offer', sdp: p.pc.localDescription.sdp }); }
    catch (e) {
      // Refused (e.g. the server's signal queue is full) or lost: a failed attempt for this peer.
      // Retry soon through the usual one-restart path; a second failure shows "can't connect".
      warn('offer not sent', id, e);
      if (g === gen && peers.get(id) === p) armTimer(id, p, BUSY_RETRY_MS);
    }
  }

  async function handleSignal(s) {
    const id = String(s.from), g = gen;
    if (s.kind === 'offer') {
      await ice.fresh();
      if (g !== gen) return;
      let p = peers.get(id);
      // Same certificate means an ICE restart of the live connection; anything else is a fresh peer.
      const inPlace = p && sameConnection(p.pc, s.sdp);
      if (!inPlace) p = newPeer(id, false);
      try { await p.pc.setRemoteDescription({ type: 'offer', sdp: s.sdp }); }
      catch (e) {
        if (!inPlace || g !== gen) throw e;
        p = newPeer(id, false); await p.pc.setRemoteDescription({ type: 'offer', sdp: s.sdp });
      }
      await p.pc.setLocalDescription(await p.pc.createAnswer());
      await gathered(p.pc);
      if (g !== gen || peers.get(id) !== p) return;
      if (failed.delete(id)) emit();
      await post({ op: 'signal', to: id, kind: 'answer', sdp: p.pc.localDescription.sdp });
    } else if (s.kind === 'answer') {
      const p = peers.get(id);
      if (!p || p.pc.signalingState !== 'have-local-offer') return;
      try { await p.pc.setRemoteDescription({ type: 'answer', sdp: s.sdp }); }
      catch (e) {
        // The answerer rebuilt its connection (e.g. reloaded): offer afresh on a new one.
        warn('answer rejected, re-offering', id, e);
        if (g !== gen || peers.get(id) !== p) return;
        const fresh = newPeer(id, true); fresh.restarted = p.restarted;
        return sendOffer(id, fresh, false);
      }
      if (failed.delete(id)) emit();
    }
  }

  function closePeers() { for (const id of [...peers.keys()]) closePeer(id); chains = new Map(); sessions = new Map(); }

  /** Drops all call state locally. Invalidates in-flight async work through `gen`. */
  function teardown() {
    gen++;
    closePeers();
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null; unmeter(localMeter); localMeter = null;
    clearInterval(speakTimer); speakTimer = 0;
    code = null; inCall = false; joining = false; rejoining = false; muted = false; listedAt = 0;
    ice.reset();
    members = new Set(); mutedIds = new Set(); talking = new Set(); failed = new Set();
  }

  const micEnded = () => (stream?.getAudioTracks() ?? []).some(track => track.readyState === 'ended');
  function watchMic(media) {
    for (const track of media.getAudioTracks()) {
      track.addEventListener('ended', () => guard(() => {
        // A phone lock or another app can take the mic away. Reopen it once we're visible again.
        if (inCall && stream === media && document.visibilityState === 'visible') refreshMic();
      }));
    }
  }
  /** Reopens an ended microphone and swaps it into live peers. Resolves false if the call ended. */
  function refreshMic() {
    if (refreshing) return refreshing;
    const g = gen;
    refreshing = (async () => {
      let media;
      try { media = await navigator.mediaDevices.getUserMedia(MIC); }
      catch (e) {
        warn('mic', e);
        if (g === gen) {
          const left = code;
          teardown(); notify('mic-lost');
          if (left) request('/api/action', { code: left, action: 'voice', op: 'leave' }).catch(err => warn('leave', err));
        }
        return false;
      }
      if (g !== gen) { for (const track of media.getTracks()) track.stop(); return false; }
      const old = stream;
      stream = media; watchMic(media);
      for (const track of media.getAudioTracks()) track.enabled = !muted;
      for (const track of old?.getTracks() ?? []) track.stop();
      ctx?.resume?.()?.catch?.(() => {});
      unmeter(localMeter); localMeter = meter(media);
      replaceAudioTrack(peers, media.getAudioTracks()[0]);
      return true;
    })().finally(() => { refreshing = null; });
    return refreshing;
  }

  /** The server pruned us (e.g. the phone slept past 25s): join again once, keeping the mic. */
  function rejoin() {
    if (rejoining || Date.now() - lastRejoin < REJOIN_GAP_MS) return;
    rejoining = true; lastRejoin = Date.now();
    const g = gen;
    // A long phone lock can end the capture track; reopen it first or the peers would get silence.
    (micEnded() ? refreshMic() : Promise.resolve(true)).then(ok => {
      if (!ok || g !== gen) return;
      return post({ op: 'join' }).then(result => {
        if (g !== gen) return;
        if (Array.isArray(result?.iceServers)) ice.use(result);
        closePeers(); members = new Set([me()]); mutedIds = new Set(muted ? [me()] : []); failed = new Set();
        joinedAt = Date.now(); listedAt = 0;
        if (muted) post({ op: 'mute', muted: true }).catch(e => warn('mute after rejoin', e));
        emit();
      }, e => {
        if (g !== gen) return;
        warn('rejoin', e);
        if (e?.status >= 400 && e.status < 500 && e.status !== 429) { teardown(); emit(); }
      });
    }).finally(() => { if (g === gen) rejoining = false; });
  }

  /** This account took the call over on another device: end it here without telling the server. */
  function movedAway() { teardown(); notify('moved'); }

  function accept(voice) {
    guard(() => {
      const poll = sent; sent = null;
      if (!inCall || !code) return;
      // A response to a poll sent for an earlier call (before a leave + join) says nothing about this one.
      if (!poll || poll.gen !== gen) return;
      const { list, ids, muted: mutedNow } = roster(voice);
      if (Date.now() - joinedAt < JOIN_GRACE_MS && !ids.has(me())) return; // stale, sent before join
      if (!voice) { teardown(); emit(); return; } // no longer seated: the server dropped us
      if (upper(voice.code) !== code) return;
      if (!ids.has(me())) {
        // listedAt is when the server last saw us (the poll's send time). A page hidden since then
        // stopped polling and may simply have been pruned, so rejoin rather than give up.
        const hiddenSince = document.visibilityState === 'hidden' || shownAt >= listedAt;
        if (listedAt && !rejoining && !hiddenSince && Date.now() - listedAt < MOVED_WINDOW_MS) movedAway();
        else rejoin();
        return;
      }
      if (rejoining) return;
      // Our own session changed without us rejoining: another device of this account joined here.
      const mine = list.find(m => String(m.id) === me()), mySession = sessions.get(me());
      if (mySession !== undefined && mySession !== (Number(mine.joinedAt) || 0)) { movedAway(); return; }
      listedAt = poll.sentAt;
      members = ids;
      mutedIds = mutedNow;
      // A new joinedAt is a new session for that player (leave+join, rejoin or reload landed
      // between two polls): drop the old connection as if they left; the offer loop rebuilds it.
      for (const m of list) {
        const id = String(m.id), at = Number(m.joinedAt) || 0, before = sessions.get(id);
        sessions.set(id, at);
        if (id !== me() && before !== undefined && before !== at) { closePeer(id); failed.delete(id); }
      }
      for (const id of [...sessions.keys()]) if (!ids.has(id)) sessions.delete(id);
      for (const s of newSignals(voice, ack)) {
        ack = Math.max(ack, Number(s.seq));
        if (ids.has(String(s.from))) run(String(s.from), () => handleSignal(s));
      }
      for (const id of [...peers.keys()]) if (!ids.has(id)) closePeer(id);
      for (const id of [...failed]) if (!ids.has(id)) failed.delete(id);
      for (const id of ids) {
        // failed without a peer means the connection could not even be created: don't retry every poll.
        if (id === me() || peers.has(id) || failed.has(id) || !shouldOffer(me(), id)) continue;
        run(id, () => (peers.has(id) || !members.has(id) ? undefined : sendOffer(id, newPeer(id, true), false)));
      }
      emit();
    });
  }

  /** Hangs up. silent: tear down locally only, when the server has already dropped us (we left the table). */
  async function leave({ silent = false } = {}) {
    const left = code, active = inCall || joining;
    teardown(); emit();
    if (!left || !active || silent) return;
    try { await request('/api/action', { code: left, action: 'voice', op: 'leave' }); } catch (e) { warn('leave', e); }
  }

  async function join(next) {
    next = upper(next);
    if (joining) { if (code === next) return; throw new Error('voice-busy'); }
    if (inCall && code === next) return;
    if (inCall) leave(); // the server also drops us from the old call on join
    const g = ++gen;
    joining = true; code = next; muted = false; ack = 0; listedAt = 0;
    // Everything audio-related must start inside the tap for iOS.
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!ctx && Context) { try { ctx = new Context(); } catch (e) { warn('AudioContext', e); } }
    ctx?.resume?.()?.catch?.(() => {});
    audioRoot();
    emit();
    const fail = () => { if (g === gen) { joining = false; code = null; emit(); } };
    let media;
    try {
      media = await navigator.mediaDevices.getUserMedia(MIC);
    } catch (e) {
      fail();
      throw new Error(['NotAllowedError', 'SecurityError'].includes(e?.name) ? 'mic-denied' : 'mic-unavailable');
    }
    // The permission prompt can outlast the tap's audio unlock; ask again now it has closed.
    ctx?.resume?.()?.catch?.(() => {});
    const drop = () => { for (const track of media.getTracks()) track.stop(); };
    if (g !== gen) { drop(); return; } // left while the prompt was open
    let result;
    try { result = await request('/api/action', { code: next, action: 'voice', op: 'join' }); }
    catch (e) { drop(); fail(); throw e; }
    if (g !== gen) { // left while the join was in flight
      drop();
      request('/api/action', { code: next, action: 'voice', op: 'leave' }).catch(e => warn('leave', e));
      return;
    }
    stream = media; watchMic(media);
    ice.use(result);
    inCall = true; joining = false; joinedAt = Date.now();
    members = new Set([me()]); mutedIds = new Set(); failed = new Set(); talking = new Set();
    localMeter = meter(stream);
    if (ctx) speakTimer = setInterval(speakTick, SPEAK_INTERVAL_MS);
    emit();
  }

  /** Sound a browser held back until the player touched the page. */
  const wake = () => { ctx?.resume?.()?.catch?.(() => {}); for (const p of peers.values()) if (p.audio?.paused) p.audio.play?.()?.catch?.(() => {}); };
  async function setMuted(value) {
    muted = Boolean(value); wake();
    for (const track of stream?.getAudioTracks() ?? []) track.enabled = !muted;
    if (muted) { mutedIds.add(me()); talking.delete(me()); } else mutedIds.delete(me());
    emit();
    if (!inCall) return;
    try { await post({ op: 'mute', muted }); } catch (e) { warn('mute', e); }
  }

  function pollParams() {
    if (!inCall || !code) { sent = null; return ''; }
    sent = { sentAt: Date.now(), gen };
    return `&voice=${encodeURIComponent(code)}&voiceAck=${ack}`;
  }

  const onPageHide = () => guard(() => {
    if (!inCall && !joining) return;
    const left = code;
    teardown(); emit();
    leaveBeacon(left, csrf);
  });
  const onVisibility = () => guard(() => {
    if (document.visibilityState === 'visible') shownAt = Date.now();
    if (document.visibilityState !== 'visible' || !inCall) return;
    wake();
    if (micEnded()) refreshMic();
  });
  addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibility);

  const removeDebugHooks = installDebugHooks(peers, recover);

  function destroy() {
    removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibility);
    const done = leave();
    try { ctx?.close?.(); } catch { /* closed */ }
    ctx = null;
    removeDebugHooks();
    return done;
  }

  return { join, leave, setMuted, pollParams, accept, snapshot, destroy };
}
