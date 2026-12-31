// สังเคราะห์เสียงเครื่องดนตรีอีสานทั้งหมดด้วย WebAudio
let ctx, out, wet, noiseBuf;
// ลา โด เร มี ซอล ไล่จากลูกใหญ่ไปลูกเล็ก 14 ลูก
export const FREQ = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88].map(m => 440 * 2 ** ((m - 69) / 12));
export function start() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  const comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
  out = ctx.createGain(); out.gain.value = .75; out.connect(comp);
  const n = ctx.sampleRate * 1.7, ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2; }
  const conv = ctx.createConvolver(); conv.buffer = ir; wet = ctx.createGain(); wet.gain.value = .22; wet.connect(conv); conv.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export const now = () => ctx ? ctx.currentTime : 0;
export const suspend = () => ctx && ctx.suspend();
export const resume = () => ctx && ctx.resume();
function env(t, peak, dur, att = .002) { const g = ctx.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + att); g.gain.exponentialRampToValueAtTime(.0001, t + dur); g.connect(out); g.connect(wet); return g; }
function osc(t, f, type, g, dur, f2) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur * .5); o.connect(g); o.start(t); o.stop(t + dur + .05); return o; }
function noise(t, peak, dur, type, f, q = 1) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b); b.connect(env(t, peak, dur)); s.start(t, Math.random() * .5, dur + .05); }
const T = t => Math.max(t || 0, ctx.currentTime);
export function bar(i, v = 1, t) {
  if (!ctx) return; t = T(t); const f = FREQ[i];
  osc(t, f, 'sine', env(t, .5 * v, .75 - i * .03), .8); osc(t, f * 3.93, 'sine', env(t, .16 * v, .14), .2); osc(t, f * 2, 'triangle', env(t, .07 * v, .25), .3);
  noise(t, .22 * v, .03, 'bandpass', 1900 + i * 160, 1.4);
}
export function drum(k, v = 1, t) {
  if (!ctx) return; t = T(t); const f = [58, 96, 118, 142, 170][k];
  osc(t, f * 1.7, 'sine', env(t, .85 * v, k ? .38 : .62), .7, f); noise(t, .2 * v, .05, 'lowpass', k ? 1500 : 600);
}
export function phin(i, v = 1, t) {
  if (!ctx) return; t = T(t); const g = env(t, .17 * v, .8), l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(5200, t); l.frequency.exponentialRampToValueAtTime(700, t + .5); l.connect(g);
  osc(t, FREQ[i], 'sawtooth', l, .8); osc(t, FREQ[i] * 1.003, 'square', l, .8);
}
export function khaen(list, dur = .5, v = 1, t) {
  if (!ctx) return; t = T(t); const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.055 * v, t + .05); g.gain.setValueAtTime(.055 * v, t + dur * .8); g.gain.linearRampToValueAtTime(0, t + dur);
  const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = 2600; l.connect(g); g.connect(out); g.connect(wet);
  list.forEach(i => { osc(t, FREQ[i], 'sawtooth', l, dur); osc(t, FREQ[i] * 2.004, 'square', l, dur); });
}
export function steel(i, v = 1, t) { if (!ctx) return; t = T(t); const f = FREQ[i]; [[1, .34, 1.9], [2.76, .13, 1.1], [5.4, .06, .5], [8.9, .03, .2]].forEach(([k, g, d]) => osc(t, f * k, 'sine', env(t, g * v, d), d)); noise(t, .1 * v, .02, 'highpass', 4000); }
export function bass(i, v = 1, t) { if (!ctx) return; t = T(t); const f = FREQ[i] / 4, g = env(t, .55 * v, 1.1), l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(1500, t); l.frequency.exponentialRampToValueAtTime(260, t + .5); l.connect(g); osc(t, f, 'sawtooth', l, 1.1); osc(t, f * 2, 'triangle', l, 1.1); }
export function wot(i, v = 1, t) { if (!ctx) return; t = T(t); osc(t, FREQ[i] * 2, 'sine', env(t, .22 * v, .4, .03), .45); noise(t, .06 * v, .3, 'bandpass', FREQ[i] * 2, 6); }
export function ching(v = 1, t, open) { if (!ctx) return; t = T(t); const d = open ? 1.8 : .12; [[2650, .16], [2668, .12], [5480, .07], [8900, .03]].forEach(([f, g]) => osc(t, f, 'sine', env(t, g * v, d), d)); }
export function chap(v = 1, t, open, cut = 6500, dur = .55) { if (!ctx) return; t = T(t); noise(t, .16 * v, open ? dur : .07, 'highpass', cut); osc(t, 3150, 'square', env(t, .025 * v, open ? .5 : .06), .5); }
export function whoosh() { if (!ctx) return; const t = ctx.currentTime; noise(t, .35, 1.6, 'highpass', 2400); noise(t, .5, .5, 'lowpass', 240); drum(0, 1.2, t); chap(1.4, t, true); }

// ทำนองแต่งใหม่ในบันไดเสียงลายใหญ่
export const TUNE = [5,3,5,6,7,6,5,3, 5,3,5,6,8,7,6,5, 8,7,8,9,8,7,6,5, 7,6,5,3,4,3,5,-1, 10,9,8,7,8,9,10,8, 7,8,6,7,5,6,3,5, 2,3,5,3,2,1,0,3, 5,6,7,6,4,3,5,-1];
let timer, step, next, onNote = () => {};
export const playing = () => !!timer;
export function stopMusic() { clearInterval(timer); timer = 0; }
export function playMusic(cb) {
  start(); stopMusic(); onNote = cb; step = 0; next = ctx.currentTime + .15;
  const e = 60 / 126 / 2;
  timer = setInterval(() => {
    if (ctx.state !== 'running') return;
    if (next < ctx.currentTime - .3) next = ctx.currentTime + .1;
    while (next < ctx.currentTime + .18) {
      const s = step % 64, b = s % 8, loop = step >> 6, n = TUNE[s], t = next, w = (t - ctx.currentTime) * 1000;
      if (n >= 0 && step >= 8) { bar(n, .85, t); if (loop % 2) bar(Math.max(0, n - 5), .3, t); if (loop) phin(n, .8, t); setTimeout(onNote, w, 'bar', n); }
      if (n >= 0 && loop && b % 2 === 0) bar(n, .4, t + e / 2);
      if (b === 0 || b === 5) { drum(0, .85, t); setTimeout(onNote, w, 'drum', 0); }
      if ([2, 4, 7].includes(b)) { drum(1 + s % 4, .5, t); setTimeout(onNote, w, 'drum', 1 + s % 4); }
      if (b % 2) chap(.6, t, b === 7);
      if (b % 4 === 0) bass(b ? 3 : 0, .6, t);
      if (b === 2 || b === 6) ching(.35, t, b === 6);
      if (b === 0 && loop % 3 !== 2) khaen(s % 32 < 16 ? [0, 3, 5] : [1, 4, 6], e * 7.6, .75, t);
      next += e; step++;
    }
  }, 40);
}
