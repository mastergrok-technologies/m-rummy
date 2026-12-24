// Writes the table sounds as small WAV files, with the same notes as the website's public/sound.js.
//   node scripts/make-sounds.mjs      (only needed after changing a sound)
import { writeFileSync } from 'node:fs';
const RATE = 22050;
const envelope = (t, length, peak) => { const rise = Math.min(0.015, length / 4); return t < 0 || t > length ? 0 : t < rise ? peak * (t / rise) : peak * Math.pow(0.0001 / peak, (t - rise) / (length - rise)); };
const shapes = { sine: p => Math.sin(p * 2 * Math.PI), triangle: p => 1 - 4 * Math.abs((p % 1) - 0.5), square: p => (p % 1 < 0.5 ? 1 : -1) };
const tone = (frequency, start, length, type = 'sine', peak = 0.16) => t => shapes[type](Math.max(0, t - start) * frequency) * envelope(t - start, length, peak);
// A soft brush of noise for paper: white noise smoothed by a falling low-pass filter.
const flick = (length, frequency, peak) => { let low = 0, seed = 7; return t => { seed = (seed * 16807) % 2147483647; const a = Math.min(1, 2 * Math.PI * frequency * (1 - 0.4 * t / length) / RATE); low += a * (seed / 1073741823.5 - 1 - low); return low * envelope(t, length, peak); }; };
const cues = {
  turn: [0.42, tone(659.25, 0, 0.2), tone(987.77, 0.13, 0.26)], draw: [0.1, flick(0.09, 2600, 0.3)], discard: [0.13, flick(0.12, 1100, 0.45)],
  error: [0.28, tone(146.83, 0, 0.18, 'square', 0.05), tone(138.59, 0.09, 0.16, 'square', 0.04)],
  win: [0.42, ...[523.25, 659.25, 783.99, 1046.5].map((f, i) => tone(f, i * 0.07, 0.18, 'triangle', 0.14))],
  tick: [0.06, tone(1320, 0, 0.045, 'triangle', 0.09)], chat: [0.16, tone(880, 0, 0.08, 'sine', 0.08), tone(1174.66, 0.06, 0.09, 'sine', 0.08)],
};
for (const [name, [seconds, ...parts]] of Object.entries(cues)) {
  const count = Math.ceil(seconds * RATE), wav = Buffer.alloc(44 + count * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + count * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, parts.reduce((sum, part) => sum + part(i / RATE), 0) * 1.6)) * 32767), 44 + i * 2);
  writeFileSync(new URL(`../assets/sounds/${name}.wav`, import.meta.url), wav);
}
