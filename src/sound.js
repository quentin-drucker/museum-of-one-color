// Every sound is made here from sine waves and filtered noise; there are no audio files.
let ctx, out, hall, noise;
let volume = 0.7;

export function wake() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new AudioContext();
  out = ctx.createGain(); out.gain.value = volume;
  const squeeze = ctx.createDynamicsCompressor(); squeeze.threshold.value = -16;
  out.connect(squeeze).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // The long, soft echo of a large empty gallery
  const tail = ctx.createBuffer(2, ctx.sampleRate * 2.2, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const x = tail.getChannelData(c);
    let low = 0;
    for (let i = 0; i < x.length; i++) { low += (Math.random() * 2 - 1 - low) * 0.35; x[i] = low * (1 - i / x.length) ** 4; }
  }
  hall = ctx.createConvolver(); hall.buffer = tail;
  const wet = ctx.createGain(); wet.gain.value = 0.5;
  hall.connect(wet).connect(out);
}
export function setVolume(v) { volume = v; if (ctx) out.gain.setTargetAtTime(v, ctx.currentTime, 0.03); }
const ready = () => ctx && ctx.state === 'running' && volume > 0;

function brush(hz, to, start, time, gain, q = 0.8) {
  const t = ctx.currentTime + start, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; s.loop = true;
  f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(hz, t); f.frequency.exponentialRampToValueAtTime(to, t + time);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + time * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + time);
  s.connect(f).connect(g); g.connect(out); g.connect(hall);
  s.start(t, Math.random()); s.stop(t + time + 0.05);
}
function tone(hz, start, time, gain, attack = 0.005, type = 'sine') {
  const t = ctx.currentTime + start, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = hz;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + time);
  o.connect(g); g.connect(out); g.connect(hall);
  o.start(t); o.stop(t + time + 0.05);
}
// Hue picks the note, lightness the octave, so neighboring colors sound like neighbors.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
const noteFor = ({ L, h }) => 110 * 2 ** (SCALE[Math.floor(h / 30) % 12] / 12) * (L > 0.7 ? 2 : L > 0.42 ? 1.5 : 1);

export function sweep(lch) { // a loaded brush crossing the walls
  if (!ready()) return;
  for (let i = 0; i < 7; i++) brush(900 + Math.random() * 1500, 380 + Math.random() * 300, i * 0.17 + Math.random() * 0.05, 0.34, 0.16 * (1 - i / 9));
  chord(lch, 0.05);
}
export function chord(lch, gain = 0.03) {
  if (!ready()) return;
  const f = noteFor(lch);
  [1, 1.5, 2, 2.5].forEach((r, i) => tone(f * r, 0.1 + i * 0.09, 3.2, gain / (1 + i * 0.4), 0.5));
}
export function dab(lch) { if (ready()) { tone(noteFor(lch) * 2, 0, 0.35, 0.05); brush(1800, 1100, 0, 0.07, 0.06); } }
export function step(soft = 1) { if (ready()) { tone(74 + Math.random() * 14, 0, 0.1, 0.13 * soft); brush(420 + Math.random() * 120, 240, 0, 0.07, 0.09 * soft, 1.2); } }
let lastHang = 0;
export function hangUp() {
  if (!ready() || ctx.currentTime - lastHang < 0.07) return;
  lastHang = ctx.currentTime;
  tone(190 + Math.random() * 60, 0, 0.12, 0.05); brush(1500, 700, 0, 0.12, 0.05);
}
export function chime() { if (ready()) for (const [r, g] of [[1, 0.1], [2.4, 0.05], [3.0, 0.03], [4.5, 0.02]]) tone(196 * r, 0, 3 / r + 0.6, g, 0.003); }
export function ting() { if (ready()) for (const [r, g] of [[1, 0.06], [2.76, 0.03], [5.4, 0.012]]) tone(880 * r, 0, 1.6 / r + 0.2, g, 0.002); }
export function knock() { if (ready()) for (const d of [0, 0.16]) { tone(140, d, 0.09, 0.16); brush(700, 400, d, 0.05, 0.1); } }
