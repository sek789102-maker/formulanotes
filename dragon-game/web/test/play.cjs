// ขับเกมจริงทีละเฟรมแบบไม่เรียลไทม์: node test/play.cjs <distdir> <outdir> <W> <H> <scenario.js> [q]
// scenario = async (h) => {...}; h.ev(js) รันในหน้า, h.step(วินาที), h.shot(ชื่อ)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [, , dir, out, W, H, sc, q = '0'] = process.argv, T = { '.html': 'text/html', '.js': 'text/javascript', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
const srv = http.createServer((r, s) => { const u = r.url.split('?')[0], f = path.join(dir, u === '/' ? 'index.html' : u); try { const b = fs.readFileSync(f); s.setHeader('content-type', T[path.extname(f)] || 'application/octet-stream'); s.end(b); } catch (e) { s.statusCode = 404; s.end(); } }).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] }), errs = [];
  const p = await b.newPage({ viewport: { width: +W, height: +H }, hasTouch: true });
  p.on('console', m => { const t = m.text(); if (/GPU stall/.test(t)) return; console.log('[c]', t.slice(0, 900)); if (m.type() === 'error') errs.push(t); }); p.on('pageerror', e => { errs.push(e.message); console.log('ERR', e.stack.slice(0, 900)); });
  await p.addInitScript(() => { window.__manual = 1; window.__noauto = 1; });
  await p.goto(`http://localhost:${srv.address().port}/?q=${q}`); const t0 = Date.now(); await p.waitForFunction('window.ready', null, { timeout: 120000 }); console.log('พร้อมใน', Date.now() - t0, 'ms');
  await p.evaluate(() => { window.stepG = (sec, dt = 1 / 30) => { const { game, fx, cam, post } = G; for (let i = 0; i < sec / dt; i++) { game.update(dt); fx.update(dt * game.slow, cam, post.scene.depthTexture, post.fx.width, post.fx.height, game.t); } }; const e = document.createElement('style'); e.textContent = '#hud,#menu,#load{transition:none!important}'; document.head.append(e); });
  const h = { p, ev: j => p.evaluate(j), step: (s, dt = 1 / 30) => p.evaluate(([s, d]) => stepG(s, d), [s, dt]), shot: async n => { await p.evaluate(() => { const { game, fx, cam, post, r } = G; game.update(1 / 60); fx.update(1 / 60, cam, post.scene.depthTexture, post.fx.width, post.fx.height, game.t); G.r.info.reset(); post.render(G.scene || game.scene, fx.scene, fx.haze, cam, game.storm); const e = r.getContext().getError(); if (e) console.error('GLERR', e); }); await p.screenshot({ path: `${out}/${n}.png` }); } };
  try { await require(path.resolve(sc))(h); } catch (e) { errs.push(e.message); console.log('FAIL', e.stack.slice(0, 900)); }
  console.log(errs.length ? `ผิดพลาด ${errs.length} จุด` : 'ไม่มีข้อผิดพลาด'); await b.close(); srv.close(); process.exit(errs.length ? 1 : 0);
});
