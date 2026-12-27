import * as THREE from 'three'; import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'; import { Dragon, DragonAsset } from '../src/dragon.js';
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(1400, 700); r.toneMapping = THREE.ACESFilmicToneMapping; document.body.appendChild(r.domElement);
const s = new THREE.Scene(); s.background = new THREE.Color(0x8899aa); s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment()).texture; const d = new THREE.DirectionalLight(0xffffff, 3); d.position.set(1, 2, 1); s.add(d);
const c = new THREE.PerspectiveCamera(40, 2, .1, 1000);
(async () => {
  const A = await DragonAsset.load('dragon', 'assets'), B = await DragonAsset.load('drake', 'assets'), D = new Dragon(A), K = new Dragon(B, { skin: 'shadow' }), Z = new Dragon(A, { skin: 'shadow' }); s.add(D.root, K.root, Z.root);
  window.run = (mode, o) => { D.visible = mode != 'drake' && mode != 'boss'; K.visible = mode == 'drake'; Z.visible = mode == 'boss';
    const X = mode == 'drake' ? K : mode == 'boss' ? Z : D; X.jaw = X.jawT = o.jaw ?? .15; X.u.uGlow.value = o.glow || 0; X.u.uDissolve.value = o.dis || 0;
    if (mode == 'coil') { X.coil(new THREE.Vector3(), 0, .016); }
    else if (mode == 'straight') { X.wave = 0; X.reset(new THREE.Vector3(), new THREE.Vector3(0, 0, 1)); X.pose(.016); }
    else { X.wave = 1; X.reset(new THREE.Vector3(o.R || 14, 5, 0), new THREE.Vector3(0, 0, 1)); const w = .8, R = o.R || 14, q = new THREE.Vector3(), t = new THREE.Vector3(); for (let i = 0; i < 400; i++) { const a = i * .02 * w; q.set(Math.cos(a) * R, 5 + Math.sin(a * 2) * 3, Math.sin(a) * R); t.set(-Math.sin(a) * R, Math.cos(a * 2) * 6, Math.cos(a) * R).normalize(); X.drive(q, t, .02, { bank: -.4 }); X.pose(.02); } }
    const h = o.head ? X.headPos : new THREE.Vector3(...(o.at || [0, 5, 0])); c.position.copy(h).add(new THREE.Vector3(...o.cam)); c.lookAt(h.x, h.y, h.z); r.render(s, c); };
  window.ready = 1;
})().catch(e => console.log('FAIL', e.stack));
