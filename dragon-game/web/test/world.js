import * as THREE from 'three'; import { World } from '../src/world.js'; import { Post } from '../src/post.js'; import { Dragon, DragonAsset } from '../src/dragon.js'; import { Hero } from '../src/hero.js';
const Q = { level: 2, aniso: 4, shadow: 2048, grass: 5000, msaa: 4, fxScale: .5 }, W = 1280, H = 640, r = new THREE.WebGLRenderer({ preserveDrawingBuffer: true }); r.setSize(W, H); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; document.body.appendChild(r.domElement);
const s = new THREE.Scene(), fx = new THREE.Scene(), hz = new THREE.Scene(), c = new THREE.PerspectiveCamera(55, W / H, .3, 3000);
(async () => {
  const w = await World.load('assets', Q); w.build(s, r); const A = await DragonAsset.load('dragon', 'assets'), D = new Dragon(A); w.pedCurls.material.map = A.tex.pal; s.add(D.root); const h = (await Hero.load('assets')).add(s), P = new Post(r, Q); P.size(W, H);
  window.shot = (cx, cy, cz, tx, ty, tz, o = {}) => { w.setStorm(o.storm || 0); w.u.uBagua.value = o.bag || 0; w.update(.016, 12); c.fov = o.fov || 55; c.updateProjectionMatrix(); c.position.set(cx, cy, cz); c.lookAt(tx, ty, tz); D.jaw = D.jawT = .8; D.coil(w.altar, 0, .016); h.root.position.set(0, 0, 6); h.root.rotation.y = Math.PI; for (let i = 0; i < 30; i++) h.update(.016, { speed: 0, grounded: true }); w.focus(new THREE.Vector3(...(o.foc || [0, 0, -20])), o.fr || 40); P.render(s, fx, hz, c, o.storm || 0); const e = r.getContext().getError(); return [r.info.render.calls, r.info.render.triangles, e]; };
  window.ready = 1;
})().catch(e => console.log('FAIL', e.stack));
