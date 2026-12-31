// ถ่ายภาพหน้าจอ: node tools/shot.mjs ชื่อ กว้าง สูง "โค้ดที่จะรันในหน้า" [ms]
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out, w, h, code = '', ms = '2500'] = process.argv; const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, hasTouch: true }); p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 600))); p.on('pageerror', e => console.log('PAGEERR', e.stack.slice(0, 900)));
await p.goto('file://' + process.cwd() + '/dist/index.html'); await p.waitForFunction(() => window.__game?.sim, null, { timeout: 60000 }); await p.evaluate(() => { __game.world.auto = false; });
if (code) console.log(JSON.stringify(await p.evaluate(code))); await p.waitForTimeout(+ms); await p.screenshot({ path: out, timeout: 120000 }); console.log(await p.evaluate(() => JSON.stringify(__game.world.r.info.render))); await b.close();
