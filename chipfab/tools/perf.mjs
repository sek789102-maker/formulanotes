// วัดเวลาต่อเฟรมจริง (เรียก world.frame แล้วรอ GPU เสร็จ): node tools/perf.mjs [ไฟล์ html] [กว้าง สูง dpr]
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const [, , file = process.cwd() + '/dist/index.html', w = 900, h = 400, dpr = 1] = process.argv;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr }); p.on('pageerror', e => console.log('ERR', e.message));
await p.goto('file://' + file); await p.waitForFunction(() => window.__game?.sim, null, { timeout: 60000 });
console.log(await p.evaluate(async () => {
  const G = __game, W = G.world; W.auto = false; W.govern = () => { }; W.scl = 1; G.A.free(); W.offset = [0, 0];
  const raf = window.requestAnimationFrame; window.requestAnimationFrame = () => 0; await new Promise(r => setTimeout(r, 300)); // หยุดลูปของเกมระหว่างวัด
  const gl = W.r.getContext(), px = new Uint8Array(4), sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); W.r.resetState?.(); }, med = a => a.sort((x, y) => x - y)[a.length >> 1], o = {};
  const run = (n, step) => { const a = [], c = []; for (let i = 0; i < n; i++) { step(i); sync(); const t = performance.now(); G.sim.step(.016); W.frame(G.sim, .016); const t1 = performance.now(); sync(); a.push(performance.now() - t); c.push(t1 - t); } return med(a).toFixed(0) + ' ms'; };
  for (const [k, v] of [['ภาพรวม', { x: 5, z: 2, d: 40, el: .7, az: .2, y: 1 }], ['ใกล้เครื่อง', { x: 20, z: -2, d: 15, el: .4, az: -.2, y: 1.5 }]]) { const set = az => { for (const n in v) W.g[n] = W.c[n] = v[n]; W.g.az = W.c.az = v.az + az; }; set(0); run(4, () => { }); o[k + ' กล้องนิ่ง'] = run(15, () => { }); o[k + ' กล้องขยับ'] = run(9, i => set(i * .01)); }
  o.buffer = gl.drawingBufferWidth + 'x' + gl.drawingBufferHeight; W.r.info.reset?.(); W.g.az += .1; W.frame(G.sim, .016); o.calls = W.r.info.render.calls; o.tris = W.r.info.render.triangles; window.requestAnimationFrame = raf; return JSON.stringify(o, null, 1);
})); await b.close();
