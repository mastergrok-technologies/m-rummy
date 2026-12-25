// The website's voice code asks a browser's sound analyser how loud each caller is. A phone has none, but the call
// itself measures every microphone and voice, so this stands in for the analyser and answers with those levels.
const lines = new Set(), levels = new Map();

/** Remembers each line of the call, so its sound levels can be read. */
export const measured = Line => class extends Line {
  constructor(...args) { super(...args); lines.add(this); }
  close() { lines.delete(this); super.close(); }
};
let reading = false;
export async function readLevels() {
  if (reading) return;
  reading = true;
  try {
    const heard = new Map();
    await Promise.all([...lines].map(async line => {
      const report = await line.getStats().catch(() => new Map());
      for (const one of report.values()) if (one.trackIdentifier && Number.isFinite(one.audioLevel)) heard.set(one.trackIdentifier, one.audioLevel);
    }));
    levels.clear(); for (const [track, level] of heard) levels.set(track, level);
  } finally { reading = false; }
}
/** Stands in for the browser's AudioContext: only the parts createMeter and speaking (public/voice/support.js) use. */
export class LevelMeter {
  timer = setInterval(() => { if (lines.size) readLevels(); }, 250);
  createAnalyser() { return { stream: null, getFloatTimeDomainData(samples) { samples.fill(levels.get(this.stream?.getAudioTracks()[0]?.id) || 0); } }; }
  createMediaStreamSource(stream) { return { connect(analyser) { analyser.stream = stream; }, disconnect() {} }; }
  close() { clearInterval(this.timer); levels.clear(); }
}
