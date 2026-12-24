/** Opt-in voice debugging (localStorage voiceDebug = 1): peer states and a forced ICE restart from the console. */
export function installDebugHooks(peers, recover) {
  let debug = false;
  try { debug = localStorage.getItem('voiceDebug') === '1'; } catch { /* storage disabled */ }
  if (!debug) return () => {};
  globalThis.__voicePeers = () => Object.fromEntries([...peers].map(([id, p]) => [id, p.pc.connectionState]));
  // Forces the offerer's ICE restart for that peer, as a dropped link would. True if one started.
  globalThis.__voiceRestart = id => { const p = peers.get(String(id)); if (!p?.offerer) return false; recover(String(id), p); return true; };
  return () => { delete globalThis.__voicePeers; delete globalThis.__voiceRestart; };
}
