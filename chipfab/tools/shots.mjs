// ถ่ายหลายภาพจากหน้าเดียว (เปิดเกมครั้งเดียว): node tools/shots.mjs โฟลเดอร์ กว้าง สูง 'ชื่อ=โค้ด' ...   ขึ้นต้นชื่อด้วย ~ = ภาพแบบตอนกล้องขยับ
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const [, , dir, w, h, ...L] = process.argv, b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, hasTouch: true }), seen = {}; p.on('console', m => { const t = m.text().slice(0, 500); if (['error', 'warning'].includes(m.type()) && !/GPU stall/.test(t) && !seen[t]) { seen[t] = 1; console.log(m.type(), t); } }); p.on('pageerror', e => console.log('PAGEERR', e.stack.slice(0, 900)));
await p.goto('file://' + process.cwd() + '/dist/index.html'); await p.waitForFunction(() => window.__game?.sim, null, { timeout: 60000 });
for (const s of L) {
  const i = s.indexOf('='), live = s[0] === '~', n = s.slice(live ? 1 : 0, i); await p.evaluate(live => { const W = __game.world; W.auto = true; W.n = 5; }, live); const r = await p.evaluate(s.slice(i + 1)); await p.waitForTimeout(900);
  const st = await p.evaluate(live => { const W = __game.world, t0 = performance.now(); let R; if (live) { W.rest = -1e9; W.front = W.job = null; const g = W.scenery; W.scenery = () => true; W.frame(__game.sim, 0); W.scenery = g; W.hold_ = 1; R = W.r.info.render; } else { W.auto = false; W.frame(__game.sim, 0); R = W.r.info.render; } return [R.calls, R.triangles, performance.now() - t0 | 0]; }, live);
  if (live) { await p.evaluate(() => { __game.freeze = __game.world.frame; __game.world.frame = () => { }; }); } await p.screenshot({ path: `${dir}/${n}.png`, timeout: 120000 }); if (live) await p.evaluate(() => { __game.world.frame = __game.freeze; }); console.log(n, r ?? '', 'calls', st[0], 'tri', st[1], st[2] + 'ms');
}
await b.close();
