import * as THREE from 'three'; import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'; import { Hero, loadWraith, makeWraith } from '../src/hero.js';
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(1500, 700); r.toneMapping = THREE.ACESFilmicToneMapping; document.body.appendChild(r.domElement);
const s = new THREE.Scene(); s.background = new THREE.Color(0x667788); s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment()).texture; s.environmentIntensity = .7; const d = new THREE.DirectionalLight(0xfff0dd, 3); d.position.set(1, 2, 1.5); s.add(d);
const c = new THREE.PerspectiveCamera(30, 1500 / 700, .1, 100);
(async () => {
  await loadWraith('assets'); const S = [['idle', {}, 0], ['run', { speed: 8 }, 0], ['run', { speed: 8 }, Math.PI], ['palmR', {}, 0], ['beam', { beam: 1 }, 0], ['charge', { charge: 1 }, 0], ['air', { grounded: false, speed: 5 }, .5], ['asc', { ascend: 1, grounded: false }, .5]];
  let i = 0; for (const [n, st, az] of S) { const h = (await Hero.load('assets')).add(s); h.root.position.set((i - 4) * 1.15, 0, 0); h.root.rotation.y = az || .5; if (n == 'charge') h.u.uGlow.value = .7; for (let k = 0; k < 90; k++) { if (n == 'palmR' && k == 70) h.play('palmR', .6); h.update(.016, { speed: 0, grounded: true, ...st }); } i++; }
  const w = makeWraith(); w.position.set(5, 0, 0); w.rotation.y = -.4; w.u.uDis.value = 0; s.add(w);
  window.cam = (x, y, z, tx, ty, tz, f) => { c.fov = f; c.updateProjectionMatrix(); c.position.set(x, y, z); c.lookAt(tx, ty, tz); r.render(s, c); }; window.ready = 1;
})().catch(e => console.log('FAIL', e.stack));
