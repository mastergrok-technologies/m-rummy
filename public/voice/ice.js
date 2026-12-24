/** Relay (TURN) credentials for one voice client: kept current through a long call. */
import { ICE_REFRESH_MS, warn } from './support.js';

/**
 * post sends a voice action for the current call; generation() changes whenever the call is torn down,
 * so a refresh that returns after a leave is ignored; peers holds the live RTCPeerConnections.
 */
export function createIceCredentials({ post, generation, peers }) {
  // expiresAt is when shared-secret relay credentials stop working; 0 means they never expire.
  let servers = [], expiresAt = 0, refresh = null;
  function use(result) {
    servers = Array.isArray(result?.iceServers) ? result.iceServers : [];
    const ttl = Number(result?.iceTtl);
    expiresAt = Number.isFinite(ttl) && ttl > 0 ? Date.now() + ttl * 1000 : 0;
  }
  /**
   * A long call outlives its relay login: before building or restarting a connection, swap in fresh
   * credentials if the current ones expire soon. Concurrent callers share one request, and a failure
   * keeps the old credentials (they may still work), so this never rejects.
   */
  function fresh() {
    if (!expiresAt || Date.now() < expiresAt - ICE_REFRESH_MS) return Promise.resolve();
    if (refresh) return refresh;
    const g = generation();
    const pending = post({ op: 'ice' }).then(result => {
      if (g !== generation() || !Array.isArray(result?.iceServers)) return;
      use(result);
      for (const p of peers.values()) {
        try { p.pc.setConfiguration({ iceServers: servers }); } catch (e) { warn('setConfiguration', e); }
      }
    }, e => warn('ice refresh', e)).finally(() => { if (refresh === pending) refresh = null; });
    refresh = pending;
    return pending;
  }
  return { use, fresh, servers: () => servers, reset() { refresh = null; } };
}
