// ถ่ายภาพหลายมุมในครั้งเดียว: node tools/sheet.mjs w h name1="code" ...
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const [, , w, h, ...L] = process.argv; const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, hasTouch: true }); p.on('pageerror', e => console.log('PAGEERR', e.stack.slice(0, 900))); p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600)));
await p.goto('file://' + process.cwd() + '/dist/index.html'); await p.waitForFunction(() => window.__game?.sim, null, { timeout: 60000 }); await p.evaluate(() => { __game.world.auto = false; });
for (const l of L) { const i = l.indexOf('='), n = l.slice(0, i), c = l.slice(i + 1); const r = await p.evaluate(`(()=>{const G=__game,W=G.world,A=G.A;${c}})()`); if (r !== undefined) console.log(n, JSON.stringify(r)); await p.waitForTimeout(3200); await p.screenshot({ path: `shots/${n}.png`, timeout: 120000 }); } await b.close();
