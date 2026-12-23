// Table sounds and vibration. Every sound is made here with the Web Audio API (oscillators, a filtered
// noise burst and short envelopes): no audio files. app.js owns this helper: it calls unlock() from a user
// gesture (browser autoplay rules) and decides when each cue plays. Nothing here renders or throws.
//
// Test hook: when a page sets `window.__soundLog = []` before the app loads (the Playwright suite does this
// in an init script), every cue that plays is also pushed onto that array. Without it nothing is recorded.
export function createSound() {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  let context = null, master = null, noiseBuffer = null;
  function unlock() {
    try {
      if (!Context) return;
      if (!context) {
        context = new Context();
        master = context.createGain(); master.gain.value = 0.5; master.connect(context.destination);
      }
      if (context.state === 'suspended') context.resume().catch(() => { /* Retried on the next gesture. */ });
    } catch { context = null; }
  }
  function envelope(start, duration, peak) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.015, duration / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    gain.connect(master);
    return gain;
  }
  function tone(frequency, start, duration, { type = 'sine', peak = 0.16 } = {}) {
    const osc = context.createOscillator();
    osc.type = type; osc.frequency.setValueAtTime(frequency, start);
    osc.connect(envelope(start, duration, peak)); osc.start(start); osc.stop(start + duration + 0.02);
  }
  function flick(start, duration, frequency, peak = 0.22) {
    if (!noiseBuffer) {
      noiseBuffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.2), context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = context.createBufferSource(), filter = context.createBiquadFilter();
    source.buffer = noiseBuffer; filter.type = 'bandpass'; filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(frequency, start); filter.frequency.exponentialRampToValueAtTime(frequency * 0.6, start + duration);
    source.connect(filter); filter.connect(envelope(start, duration, peak)); source.start(start); source.stop(start + duration + 0.02);
  }
  // Each cue stays under about 400ms.
  const cues = {
    turn: t => { tone(659.25, t, 0.2); tone(987.77, t + 0.13, 0.26); },
    draw: t => flick(t, 0.09, 2600),
    discard: t => flick(t, 0.12, 1100, 0.26),
    error: t => { tone(146.83, t, 0.18, { type: 'square', peak: 0.05 }); tone(138.59, t + 0.09, 0.16, { type: 'square', peak: 0.04 }); },
    win: t => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, t + i * 0.07, 0.18, { type: 'triangle', peak: 0.14 })),
    tick: t => tone(1320, t, 0.045, { type: 'triangle', peak: 0.07 }),
  };
  function play(name) {
    if (!cues[name]) return false;
    if (Array.isArray(globalThis.__soundLog)) globalThis.__soundLog.push(name);
    try {
      if (!context || context.state !== 'running') return false;
      cues[name](context.currentTime + 0.01);
      return true;
    } catch { return false; }
  }
  return { unlock, play };
}
/** navigator.vibrate where the browser has it (not iOS Safari); otherwise nothing happens. */
export const canVibrate = () => typeof globalThis.navigator?.vibrate === 'function';
export function vibrate(pattern) {
  try { if (canVibrate()) globalThis.navigator.vibrate(pattern); } catch { /* Unsupported or blocked. */ }
}
