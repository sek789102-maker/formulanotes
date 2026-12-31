import { tr } from './i18n.js';
// ตัววาดภาพ 3 มิติ: ฉากนิ่งวาดใหม่เฉพาะตอนกล้องหรือฉากเปลี่ยน แล้วซ้อนด้วยของที่ขยับทุกเฟรม
import * as T from 'three';
import { Builder, Dyn, beam, chamfer, merge, mergeDecals } from './geo.js';
import * as TX from './textures.js';
import { mats, faceMat, U, setMode, MODES, luts } from './shade.js';
import { FLOOR, GND } from './dims.js';
import { template, GLOW, LAMP } from './models.js';
import { live } from './live.js';
import * as SC from './scene.js';
import { HEAD, DATA } from './baked.js';
import { MACH, ORDER, BAY, ROWS, HALF_D, MAT_X0, MAT_X1, FAB_X0, FAB_X1, NODES, CUST, slotPos, portPos } from './data.js';
const PI = Math.PI, RAIL = SC.RAIL, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t), Y0 = SC.Y0, Y1 = SC.Y1;
// ห้องกระบวนการมีไฟแรงใกล้ผนังมาก ลดกำลังให้เห็นรายละเอียด
const GAIN = { dep: .7, etch: .8 };
// ความเพี้ยนสูงสุด (เมตร) ของโมเดลแต่ละระดับ ต้องตรงกับ tools/lod.mjs
// ระยะจากกล้องถึงช่อง 4 เมตรที่ใกล้ที่สุดที่มีของอยู่จริง
const near = (c, x, y, z) => { let m = 1e9; for (let i = 0; i < c.length; i += 3) { const a = Math.max(c[i] - x, 0, x - c[i] - 4), b = Math.max(c[i + 1] - y, 0, y - c[i + 1] - 4), d = Math.max(c[i + 2] - z, 0, z - c[i + 2] - 4); m = Math.min(m, a * a + b * b + d * d); } return Math.sqrt(m); };
const ERR = [0, .008, .025, .07, .2], ERRM = [0, .003, .01, .03, .08, .2];
// มุมกล้องที่เห็นข้างในเครื่องชัดที่สุด [หมุน, ก้ม, ระยะ]
const VIEW = { dep: [-.62, .56, 1.05], etch: [.62, .56, 1.05], track: [-.2, .46, 1], implant: [-.3, .5, 1], metal: [-.25, .55, 1], saw: [.25, .5, 1], pack: [-.2, .5, .95], metro: [-.25, .34, 1], arc: [-.3, .36, 1], cz: [-.3, .26, .95] };
// ใช้จุดยอดชุดเดียวกัน แต่วาดคนละช่วง
const share = (g, index, start, count) => { const n = new T.BufferGeometry(); for (const k in g.attributes) n.setAttribute(k, g.attributes[k]); n.setIndex(index || g.index); if (count !== undefined) n.setDrawRange(start, count); n.boundingSphere = g.boundingSphere; n.userData = g.userData; return n; };

// เรียงจุดยอดของโมเดลหนึ่งชิ้นใหม่: ระดับหยาบสุดอยู่หน้า ระดับละเอียดต่อท้าย ทุกระดับจึงใช้ช่วงที่ติดกันพอดี
// ชิปมือถือ (Mali) กันหน่วยความจำตามช่วงเลขจุดยอดที่คำสั่งวาดอ้างถึง ไม่ใช่ตามจำนวนที่ใช้จริง ถ้าเลขกระจายจะล้นและต้องวาดซ้ำหลายเที่ยว (วัด: tools/verts.mjs)
// พร้อมกันนั้นเรียงสามเหลี่ยม (ทีละกลุ่มเล็ก) จากด้านที่กล้องมักมองเข้ามาไปด้านหลัง ของที่โดนบังจึงถูกทิ้งก่อนคิดแสง
const front = (P, I) => {
  const N = 12 * 3, n = Math.ceil(I.length / N), k = new Float32Array(n), o = new Uint32Array(n), J = new Uint32Array(I.length); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = i * N; j < Math.min(I.length, i * N + N); j++, c++) { const v = I[j] * 3; s += P[v + 1] * .55 + P[v + 2] * .83; } k[i] = s / c; o[i] = i; }
  o.sort((a, b) => k[b] - k[a]); let w = 0; for (const i of o) for (let j = i * N; j < Math.min(I.length, i * N + N); j++) J[w++] = I[j]; return J;
};
function pack(L) {
  const A = L[0].attributes, map = new Int32Array(A.position.count).fill(-1), ord = [], seen = new Map(), at = {};
  for (const g of L) if (!g.srt) { g.srt = 1; g.setIndex(new T.BufferAttribute(front(A.position.array, g.index.array), 1)); }
  for (let l = L.length - 1; l >= 0; l--) { const I = L[l].index.array; for (let i = 0; i < I.length; i++) if (map[I[i]] < 0) { map[I[i]] = ord.length; ord.push(I[i]); } }
  for (const k in A) { const a = A[k], z = a.itemSize, o = new a.array.constructor(ord.length * z); for (let i = 0, j = 0; i < ord.length; i++) for (let q = 0; q < z; q++) o[j++] = a.array[ord[i] * z + q]; at[k] = new T.BufferAttribute(o, z, a.normalized); }
  return L.map(g => { if (seen.has(g)) return seen.get(g); const n = new T.BufferGeometry(), I = g.index.array, J = new (ord.length < 65535 ? Uint16Array : Uint32Array)(I.length); for (let i = 0; i < I.length; i++) J[i] = map[I[i]]; for (const k in at) n.setAttribute(k, at[k]); n.setIndex(new T.BufferAttribute(J, 1)); n.boundingSphere = g.boundingSphere; n.userData = g.userData; seen.set(g, n); return n; });
}
const FACEK = 1.06, SIDES = [[0, 0], [PI / 2, 0], [PI, 0], [-PI / 2, 0], [0, PI / 2], [0, -PI / 2]]; // ภาพรอบตัว: หน้า ซ้าย หลัง ขวา บน ล่าง
const tiles = (w, h) => new T.WebGLRenderTarget(w, h, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, generateMipmaps: false, depthTexture: new T.DepthTexture(w, h, T.UnsignedIntType) });
const mesh2 = (nx, ny) => {
  const a = new Float32Array((nx + 1) * (ny + 1) * 3), I = new Uint16Array(nx * ny * 6); let k = 0; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { a[k++] = i; a[k++] = j; a[k++] = 0; } k = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const p = j * (nx + 1) + i, q = p + nx + 1; I[k++] = p; I[k++] = p + 1; I[k++] = q; I[k++] = q; I[k++] = p + 1; I[k++] = q + 1; }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3)); g.setIndex(new T.BufferAttribute(I, 1)); return g;
};
const turned = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.dot(b))));
const LK = ['yaw', 'pitch'], AX = ['x', 'z', 'y', 'd', 'az', 'el'], CELL = 8, LOOK = 24, STRIPS = 6, TASKS = STRIPS + 1, _q = new T.Quaternion(), _v = new T.Vector3(), _w = new T.Vector3(), _a = new T.Matrix4(), _e = new T.Euler(), eqM = (a, b) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-6);

export class World {
  constructor(canvas) {
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: true }); r.autoClear = false; r.outputColorSpace = T.LinearSRGBColorSpace; r.info.autoReset = false;
    this.cam = new T.PerspectiveCamera(40, 1, .3, 420); this.c = { x: -20, z: 1, y: 1, d: 62, az: 0, el: .8 }; this.g = { ...this.c }; this.time = 0; this.walk = null; this.st = new T.Scene(); this.rf = new T.Scene(); this.rf.scale.y = -1; this.dy = new T.Scene(); for (const s of [this.st, this.rf, this.dy]) { s.updateMatrix(); s.matrixAutoUpdate = false; } /* ของนิ่งไม่ต้องคำนวณตำแหน่งซ้ำทุกเฟรม */ this.m = mats(); for (const k in this.m) this.m[k].name = k; this.mode = 'dusk'; setMode(this.mode); this.mm = new Map();
    this.boxes = []; this.lives = new Map(); this.mm = new Map(); this.carr = new Map(); this.trucks = []; this.pads = []; this.geos = {}; this.big = []; this.auto = true; this.n = 2; this.vp = new T.Vector3(); this.vw = new T.Vector3(); this.vg = {}; this.g0 = {}; this.fd = 1 / 60; this.ver = 1; this.fr = new T.Frustum(); this.pm = new T.Matrix4(); this.last = new T.Matrix4(); this.ray = new T.Raycaster(); this.sph = new T.Sphere(); this.q = 1; this.gov = { n: 0, s: 0, hold: 0, from: 0, bad: 0 }; this.ratio = 1; this.T = 1 / 60;
  }
  // โหลดแสงที่อบไว้ สร้างฉาก  (step ใช้แจ้งความคืบหน้า)
  async init(step = async () => { }) {
    await step(.05); const bin = Uint8Array.from(atob(DATA), c => c.charCodeAt(0)); this.baked = new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); const sec = this.sec = (k, i) => { const h = HEAD[k]?.[i]; return h && this.baked.subarray(h[0], h[0] + h[1]); };
    await step(.2); luts(); [U.uDet.value, U.uFlT.value] = TX.detail(); await step(.4); const dc = TX.decals(); U.uDec.value = dc.tex; this.uv = dc.uv; U.uWaf.value = TX.waferTex(); this.leafT = TX.leafTex(); await step(.5);
    const G = GND, n = G.w * G.h, a = new Uint8Array(n * 4), [ga, gb, gc] = [0, 1, 2].map(i => sec('gnd', i)); for (let i = 0; i < n; i++) { const x = i % G.w, y = i / G.w | 0, e = Math.min(1, Math.min(x, G.w - 1 - x, y, G.h - 1 - y) / 26); a[i * 4] = lerp(250, ga[i], e); a[i * 4 + 1] = lerp(255, gb[i], e); a[i * 4 + 2] = gc[i]; a[i * 4 + 3] = 255; }
    const tex = (d, w, h, f, mip) => { const t = new T.DataTexture(d, w, h, f); t.minFilter = mip ? T.LinearMipmapLinearFilter : T.LinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = !!mip; t.unpackAlignment = 1; t.needsUpdate = true; if (mip) t.anisotropy = 4; return t; }; U.uGnd.value = tex(a, G.w, G.h, T.RGBAFormat, 1);
    this.flo = new Uint8Array(FLOOR.w * FLOOR.h); this.floBase = sec('inf', 0); this.flo.set(this.floBase); U.uFlo.value = tex(this.flo, FLOOR.w, FLOOR.h, T.RedFormat);
    this.gl = Object.keys(GLOW); const sp = new Uint8Array(1024 * 64); this.gl.forEach((k, i) => { const s = sec('m:' + k, 3); if (s) for (let y = 0; y < 64; y++) sp.set(s.subarray(y * 64, y * 64 + 64), y * 1024 + i * 64); }); U.uSpill.value = tex(sp, 1024, 64, T.RedFormat);
    await step(.6); this.building(); await step(.8); this.outside(); await step(.9);
    this.dyn = new Dyn(this.dy, this.dynGeos(), this.m); this.sel = this.dyn.make('pad', 'pad', 0xffffff, { y: .05, on: false, tile: 1 }); this.steam = Array.from({ length: 36 }, (_, i) => ({ h: this.dyn.make('flare', 'smoke', 0xffffff), p: i / 36, n: i % 4 })); this.workers = this.makeWorkers();
    this.comp = new T.Mesh(new T.PlaneGeometry(2, 2), this.m.comp); this.comp.frustumCulled = false; this.comp.renderOrder = -10; this.dy.add(this.comp); this.quad = this.comp.clone(); this.net = new T.Mesh(undefined, this.m.warp); this.net.matrixAutoUpdate = this.comp.matrixAutoUpdate = this.quad.matrixAutoUpdate = this.net.frustumCulled = false; this.net.renderOrder = -11; this.net.visible = false; this.dy.add(this.net); this.net2 = new T.Mesh(this.net.geometry, this.m.warp2); this.net2.matrixAutoUpdate = this.net2.frustumCulled = this.net2.visible = false; this.net2.renderOrder = -12; this.dy.add(this.net2); this.back = [this.net2];
    this.resize(); await step(.9);
    // คอมไพล์ shader ทุกตัวตั้งแต่หน้าโหลด จะได้ไม่สะดุดตอนรถหรือแสงโผล่มาครั้งแรก
    { const S = new T.Scene(), I = this.dyn.geos.box, F = this.dyn.geos.flare; for (const k in this.m) { const m = this.m[k], i = m.vertexShader.includes('instanceMatrix') && (m.vertexShader.includes('#define INST') || !m.vertexShader.includes('#ifdef INST')), x = i ? new T.InstancedMesh(m.vertexShader.includes('position.xy') ? F : I, m, 1) : new T.Mesh(I, m); if (i) x.setColorAt(0, new T.Color()); S.add(x); } this.r.compile(S, this.cam); }
    await step(1);
  }
  setTime(k) { this.mode = k; setMode(k); this.ver++; }
  resize() {
    const w = innerWidth, h = innerHeight; this.ratio = Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(2.3e6 / (w * h))) * this.q; this.r.setPixelRatio(this.ratio); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.fov(); const s = this.r.getDrawingBufferSize(new T.Vector2()); this.W = s.x; this.H = s.y;
    for (const t of [this.rs, this.rr, ...(this.fb || [])]) { t?.dispose(); t?.depthTexture?.dispose(); }
    const o = { minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false }, D = (w, h) => new T.DepthTexture(w, h, T.UnsignedIntType), sw = this.sw = Math.ceil(s.x / STRIPS / 16) * 16;
    this.rs = new T.WebGLRenderTarget(sw, s.y, { ...o, samples: 4, depthTexture: D(sw, s.y) }); this.fb = [0, 1].map(() => new T.WebGLRenderTarget(s.x, s.y, { ...o, depthTexture: D(s.x, s.y) })); this.m.copy.uniforms.uCol.value = this.rs.texture; this.m.copy.uniforms.uDep.value = this.rs.depthTexture;
    this.rr = new T.WebGLRenderTarget(Math.max(64, Math.round(s.x / 3)), Math.max(64, Math.round(s.y / 3)), { ...o, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true }); U.uRef.value = this.rr.texture; U.uRes.value.copy(s); this.grid(s.x, s.y); this.front = this.job = null; this.ver++;
  }
  // ตาข่ายที่ใช้เลื่อนภาพ: ช่องละ CELL พิกเซล ขอบนอกยืดออกไปกันเห็นขอบภาพ
  grid(w, h) {
    const nx = Math.ceil(w / CELL), ny = Math.ceil(h / CELL), g = mesh2(nx, ny); this.net.geometry.dispose(); this.net.geometry = this.net2.geometry = g; for (const t of this.tn || []) { t.dispose(); t.depthTexture.dispose(); } this.tn = [0, 1].map(() => tiles(nx, ny)); for (const k of ['warp', 'warp2']) { const u = this.m[k].uniforms; u.uGrid.value.set(nx, ny, w, h); u.uSpan.value.set(0, nx, 1); } this.nx = nx; this.hook();
  }
  // ผูกภาพหน้า (ครบแล้ว) และภาพหลัง (กำลังวาด) เข้ากับวัสดุ
  hook() { ['warp', 'warp2'].forEach((k, i) => { const u = this.m[k].uniforms, B = this.fb[i]; u.uCol.value = B.texture; u.uDep.value = B.depthTexture; u.uTile.value = this.tn[i].depthTexture; }); U.uCol.value = this.fb[0].texture; U.uDep.value = this.fb[0].depthTexture; this.m.tile.uniforms.uDep.value = this.fb[1].depthTexture; }
  // ภาพรอบตัวกล้อง: 6 ด้านแบบลูกเต๋าในภาพเดียว ด้านละ S พิกเซล กว้างกว่า 90 องศานิดหน่อยให้รอยต่อเกยกัน
  dice() {
    const S = clamp(Math.round(this.W * .28 / 16) * 16, 256, 640); if (this.sur?.S === S) return; const o = { minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false }, D = (w, h) => new T.DepthTexture(w, h, T.UnsignedIntType), old = this.sur;
    if (old) { for (const t of [old.ms, old.at, old.mr, old.tn]) { t.dispose(); t.depthTexture?.dispose(); } for (const f of old.F) { this.dy.remove(f.m); f.m.material.dispose(); } old.F[0].m.geometry.dispose(); this.dy.remove(old.dome); }
    const s = this.sur = { S, K: new T.PerspectiveCamera(2 * Math.atan(FACEK) * 180 / PI, 1, .12, 420), ms: new T.WebGLRenderTarget(S, S, { ...o, samples: 4, depthTexture: D(S, S) }), at: new T.WebGLRenderTarget(S * 3, S * 2, { ...o, depthTexture: D(S * 3, S * 2) }), mr: new T.WebGLRenderTarget(S / 2, S / 2, { ...o, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true }), tn: tiles(S * 3 / CELL, S * 2 / CELL), turn: 0 }, n = S / CELL, g = mesh2(n, n);
    const u = this.m.fcopy.uniforms; u.uCol.value = s.ms.texture; u.uDep.value = s.ms.depthTexture; this.m.ftile.uniforms.uDep.value = s.at.depthTexture; this.m.ftile.uniforms.uRes.value.set(S * 3, S * 2);
    s.F = SIDES.map(([yaw, pitch], i) => { const q = new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, 0, 'YXZ')), a = new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(q)), mt = faceMat(), x = new T.Mesh(g, mt), v = mt.uniforms; v.uCol.value = s.at.texture; v.uDep.value = s.at.depthTexture; v.uTile.value = s.tn.depthTexture; v.uAt.value.set(i % 3 * S, (i / 3 | 0) * S, S, S * 3); x.matrixAutoUpdate = x.frustumCulled = x.visible = false; x.renderOrder = -10.6; this.dy.add(x); const e = a.elements; for (let j = 6; j < 9; j++) e[j] = -e[j]; return { q, a, d: new T.Vector3(e[6], e[7], e[8]), P: new T.Vector3(1e6, 0, 0), vp: new T.Matrix4(), ver: -1, m: x }; });
    s.dome = new T.Mesh(this.comp.geometry, this.m.dome); s.dome.matrixAutoUpdate = s.dome.frustumCulled = s.dome.visible = false; s.dome.renderOrder = -10.5; this.dy.add(s.dome); const d = this.m.dome.uniforms; d.uCol.value = s.at.texture; d.uAx.value = s.F.map(f => f.a); d.uK.value = FACEK; this.back = [this.net2, ...s.F.map(f => f.m), s.dome];
  }
  // วาดด้านหนึ่งของภาพรอบตัว ณ จุดที่ยืน
  side(f) {
    const s = this.sur, S = s.S, K = s.K, r = this.r, P = this.cam.position, i = s.F.indexOf(f), x = i % 3 * S, y = (i / 3 | 0) * S, ref = U.uRef.value; K.position.copy(P); K.quaternion.copy(f.q); K.updateMatrixWorld(); r.setClearColor(0, 0); this.lod({ P: P.clone(), ppm: S / 2 / FACEK, thr: 1, rt: 3 });
    if (i !== 4) { U.uCam.value.set(P.x, -P.y, P.z); r.setRenderTarget(s.mr); r.clear(); r.render(this.rf, K); } // มองขึ้นไม่เห็นพื้น ไม่ต้องมีเงาสะท้อน
    U.uCam.value.copy(P); U.uOff.value.set(0, 0); U.uRes.value.set(S, S); U.uRef.value = s.mr.texture; r.setRenderTarget(s.ms); r.clear(); r.render(this.st, K); U.uRef.value = ref; U.uRes.value.set(this.W, this.H);
    this.m.fcopy.uniforms.uOff.value.set(x, y); this.blit(s.at, this.m.fcopy, x, y, S, S); this.blit(s.tn, this.m.ftile, x / CELL, y / CELL, S / CELL, S / CELL);
    f.P.copy(P); f.vp.multiplyMatrices(K.projectionMatrix, K.matrixWorldInverse); f.ver = this.ver; if (this.job) this.lod(this.job.L);
  }
  // วาดเต็มกรอบ x y w h ของภาพปลายทาง โดยไม่แตะส่วนอื่น
  blit(t, mat, x, y, w, h) { t.viewport.set(x, y, w, h); t.scissor.set(x, y, w, h); t.scissorTest = true; this.r.setRenderTarget(t); this.quad.material = mat; mat.uniformsNeedUpdate = true; this.r.render(this.quad, this.K || this.cam); }
  reach() { return this.walk ? 1 : this.c.d * .3; } // เดินได้ไกลแค่ไหนก่อนภาพรอบตัวจะเริ่มเพี้ยน ของยิ่งไกลยิ่งทนได้มาก
  // ด้านที่ควรวาดใหม่ที่สุด: ห่างจากจุดที่ยืนตอนวาด หรือฉากเปลี่ยนไปแล้ว ด้านข้างของสายตามาก่อน เพราะเป็นด้านที่จะเห็นเมื่อหัน
  stale(min) { let b = null, m = min; const v = _w.set(0, 0, -1).applyQuaternion(this.cam.quaternion), R = this.reach(); for (const f of this.sur.F) { const c = f.d.dot(v), s = (Math.min(5, f.P.distanceTo(this.cam.position) / R) + (f.ver < 0 ? 5 : f.ver !== this.ver ? this.walk ? 5 : .6 : 0)) * (c > .88 || c < -.6 ? .5 : 1) * (Math.abs(f.d.y) > .5 ? .6 : 1); if (s > m) { m = s; b = f; } } this.sur.due = m; return b; }
  // มุมจอเลยขอบภาพนี้ไปกี่เท่า (ไม่เกิน 1 = คลุมทั้งจอ) ดูทั้งของใกล้และของไกล
  beyond(F) { const e = _a.copy(this.pm).invert().premultiply(F.vp).elements, p = this.cam.projectionMatrix.elements, zn = p[14] / Math.max(.5, this.walk ? 0 : this.c.d * .4) - p[10]; let m = 0; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [zn, 1]) { const w = e[3] * x + e[7] * y + e[11] * z + e[15]; if (w <= 0) return 9; m = Math.max(m, Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) / w, Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) / w); } return m; }
  fov() { const p = innerWidth < innerHeight; this.cam.near = this.walk ? .12 : .3; this.cam.fov = this.walk ? (p ? 74 : 60) : p ? 54 : 40; this.cam.updateProjectionMatrix(); }

  // ---------- เรขาคณิต ----------
  bake(t, k) { const a = this.sec(k, 0), g = k[0] === 'm' && this.sec(k, 2), n = t.p.length / 3; if (!a || a.length !== n) { console.warn('แสงที่อบไว้ไม่ตรงกับโมเดล', k, n, a?.length); for (let i = 0; i < n; i++) t.b[i * 4] = 150 + 90 * clamp(t.p[i * 3 + 1] / 2, 0, 1) * (t.n[i * 3 + 1] * .3 + .7); return t; } for (let i = 0; i < n; i++) { t.b[i * 4] = a[i]; if (g) t.b[i * 4 + 1] = g[i]; } return t; }
  geo(type) {
    if (this.geos[type]) return this.geos[type]; const t = template(type); this.bake(t.o, 'm:' + type); const op = merge([{ t: t.o }]), G = this.geos[type] = { lod: pack(this.lods('m:' + type, op)[0]), glow: [], dec: mergeDecals([{ t: t.d }], this.uv), gls: t.g && merge([{ t: t.g }]) };
    if (GLOW[type]) { G.gc = new T.Color(GLOW[type].c); G.tile = this.gl.indexOf(type); }
    t.o = t.g = t.d = null; return G;
  }
  // ส่วนของเครื่องที่โดนแสงเรือง แยกตามระดับโมเดลให้ผิวทับกันพอดี
  glowOf(G, l) {
    if (G.glow[l]) return G.glow[l]; const op = G.lod[l], I = op.index.array, B = op.attributes.aB.array, M = op.attributes.aM.array, o = []; for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], d = I[i + 2]; if (M[a * 4 + 2] < 200 && Math.max(B[a * 4 + 1], B[b * 4 + 1], B[d * 4 + 1]) > 20) o.push(a, b, d); }
    const x = new T.InstancedMesh(share(op, new T.BufferAttribute(new Uint32Array(o), 1)), this.m.glowlit, 6); x.setColorAt(0, new T.Color()); x.matrixAutoUpdate = x.frustumCulled = false; x.renderOrder = 1; x.count = 0; x.visible = false; this.dy.add(x); return G.glow[l] = x;
  }
  // อ่านโมเดลหลายระดับที่เตรียมไว้ คืน [ช่วง][ระดับ]
  lods(k, g, base) {
    const n = g.attributes.position.count; base ||= [g]; const E = k[0] === 'm' ? ERRM : ERR; return base.map((b, i) => [b, ...E.slice(1).map((_, l) => { const a = this.sec('L:' + k, l * base.length + i); if (!a) return b; const o = []; let p = 0, v = 0, s = 0; for (const c of a) { v |= (c & 127) << s; if (c > 127) s += 7; else { p += v & 1 ? -(v + 1) / 2 : v / 2; o.push(p); v = s = 0; } } if (o.some(i => i >= n)) return b; const q = share(g, new T.BufferAttribute(new Uint32Array(o), 1)); q.boundingSphere = b.boundingSphere; return q; })]);
  }
  level(px, thr, E = ERR) { let l = E.length - 1; while (l && E[l] * px > thr) l--; return l; } // px = พิกเซลต่อเมตรที่ระยะนั้น
  mesh(g, m, scene = this.st, o = 0) { const x = new T.Mesh(g, m); x.matrixAutoUpdate = false; x.matrixWorldNeedsUpdate = true; x.renderOrder = o || m.userData.order || 0; scene.add(x); return x; }
  // แบ่งฉากใหญ่เป็นช่วงตามแกน x เพื่อตัดส่วนที่อยู่นอกจอ
  chunks(g, m, xs, zs, scenes, k) {
    const P = g.attributes.position.array, I = g.index.array, B = Array.from({ length: (xs.length + 1) * (zs.length + 1) }, () => []); for (let i = 0; i < I.length; i += 3) B[SC.binOf(xs, zs, (P[I[i] * 3] + P[I[i + 1] * 3] + P[I[i + 2] * 3]) / 3, (P[I[i] * 3 + 2] + P[I[i + 1] * 3 + 2] + P[I[i + 2] * 3 + 2]) / 3)].push(I[i], I[i + 1], I[i + 2]);
    const G = B.map(o => { const s = share(g, new T.BufferAttribute(new Uint32Array(o), 1)), bx = s.userData = { box: new T.Box3() }, v = new T.Vector3(); const cs = new Set(), K = 4; for (const i of o) { bx.box.expandByPoint(v.fromArray(P, i * 3)); cs.add(Math.floor(v.x / K) + ',' + Math.floor(v.y / K) + ',' + Math.floor(v.z / K)); } bx.cells = Float32Array.from([...cs].flatMap(c => c.split(',').map(q => +q * K))); s.boundingSphere = bx.box.getBoundingSphere(new T.Sphere()); return s; });
    return this.lods(k, g, G).map((L, i) => B[i].length ? pack(L) : L).flatMap((L, i) => B[i].length ? scenes.map(S => { const x = this.mesh(L[1], S === this.rf ? this.m.solidMir : m, S); this.big.push({ x, L, cells: G[i].userData.cells, rf: S === this.rf, rail: k === 'rail' }); return x; }) : []);
  }
  building() {
    const t = SC.tplIn(), M = this.m; this.bake(t.o, 'in'); this.chunks(merge([{ t: t.o }]), M.solidIn, SC.XIN, [], [this.st, this.rf], 'in'); this.mesh(merge([{ t: t.g }]), M.glass); this.mesh(mergeDecals([{ t: t.d }], this.uv), M.decal);
    this.chunks(SC.railGeo(), M.rail, SC.XIN, [], [this.st, this.rf], 'rail'); this.mesh(merge([{ t: SC.floorGeo().build(0).o }]), M.floor);
    const b = new Builder(), w = FAB_X1 - MAT_X0, x = (MAT_X0 + FAB_X1) / 2; b.add(new T.PlaneGeometry(w, 2 * HALF_D), 'plain', 0xffffff, x, SC.H, 0, PI / 2); this.mesh(merge([{ t: b.build(0).o }]), M.ceil); const f = new Builder(); f.tint = 0; f.add(new T.PlaneGeometry(w, SC.H - 3.3), 'wall', 0xeef1f0, x, 3.3 + (SC.H - 3.3) / 2, HALF_D + .1, 0, PI); f.add(new T.PlaneGeometry(w, .5), 'wall', 0x2f9a94, x, 3.2, HALF_D + .09, 0, PI); for (let i = -52; i < 64; i += 4) f.add(new T.PlaneGeometry(.2, 2.2), 'wall', 0xdfe4e4, i, 2.2, HALF_D + .09, 0, PI); const fo = f.build(0).o; for (let i = 0; i < fo.b.length; i += 4) fo.b[i] = 170; this.mesh(merge([{ t: fo }]), M.solidIn);
    this.signs();
  }
  // ป้ายชื่อบนผนัง พื้น และข้างรถ เปลี่ยนภาษาเมื่อไรก็สร้างใหม่เฉพาะส่วนนี้
  signs() {
    const M = this.m;
    const L = ORDER.map(k => ({ key: k, text: MACH[k].short, color: MACH[k].zone === 'mat' ? '#f0ead8' : '#1f474b' })); L.push({ key: 'sign', text: tr('โรงงานผลิตชิป', 'Chip Factory'), color: '#1d3a40', fs: 96 }); CUST.forEach((c, i) => L.push({ key: 'c' + i, text: c.name, color: '#fff', fs: 88 })); L.push({ key: 'sup', text: tr('วัตถุดิบ', 'Materials'), color: '#fff', fs: 88 });
    this.lab = TX.labels(L); M.text.uniforms.uMap = { value: this.lab.tex }; const P = [], V = [], I = [], q = (k, x, y, z, h, flat) => { const l = this.lab.uv[k], w = h * l.asp, b = P.length / 3; for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { P.push(x - w / 2 + a * w, flat ? y : y + c * h, flat ? z - c * h : z); V.push(lerp(l.u0, l.u1, a), lerp(l.v0, l.v1, c)); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    for (const k of ORDER) { const a = this.lab.uv[k].asp, w = MACH[k].w - 1.4; q(k, BAY[k].x, -.318, HALF_D + 1.75, Math.min(1.25, w / a), true); q(k, BAY[k].x, MACH[k].zone === 'mat' ? 2.45 : 5.45, MACH[k].zone === 'mat' ? -HALF_D - .06 : -HALF_D + .015, Math.min(.78, w / a)); } q('sign', MAT_X0 - 1, .05, 21.47, .95);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(V, 2)); g.setIndex(I); g.computeBoundingSphere(); this.sig = this.mesh(g, M.text);
  }
  relabel() {
    const dc = TX.decals(); U.uDec.value.dispose(); U.uDec.value = dc.tex; this.st.remove(this.sig); this.sig.geometry.dispose(); this.lab.tex.dispose(); this.signs(); for (const k of this.trucks) { this.dy.remove(k.lab); k.lab.geometry.dispose(); k.lab = this.tag(k.lk); } this.ver++;
  }
  tag(key) { const l = this.lab.uv[key], h = Math.min(1.35, 5 / l.asp), g = new T.PlaneGeometry(h * l.asp, h), u = g.attributes.uv; [[0, 1], [1, 1], [0, 0], [1, 0]].forEach(([x, y], i) => u.setXY(i, lerp(l.u0, l.u1, x), lerp(l.v0, l.v1, y))); return this.mesh(g, this.m.text, this.dy); }
  px() { return [this.W, this.H, this.n]; }
  outside() {
    const t = SC.tplOut(), M = this.m; this.bake(t.o, 'out'); this.chunks(merge([{ t: t.o }]), M.solidOut, SC.XOUT, SC.ZOUT, [this.st], 'out'); this.mesh(mergeDecals([{ t: t.d }], this.uv), M.decal); const lm = this.mesh(SC.leaves(), M.leaf); M.leaf.uniforms.uWaf = { value: this.leafT }; const s = this.mesh(new T.SphereGeometry(1, 32, 20), M.sky, this.st, 9); s.frustumCulled = false; this.tower = SC.TOWER.flatMap(([x, z]) => [[x - 2.05, 5.2, z], [x + 2.05, 5.2, z]]);
  }
  dynGeos() {
    const one = (g, mat = 'matte') => { const b = new Builder(); b.tint = 1; b.add(g, mat, 0xffffff); return merge([{ t: b.build(0).o }]); }, w = one(new T.CylinderGeometry(1, 1, .02, 56)), p = w.attributes.position, u = w.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) * .5 + .5, p.getZ(i) * .5 + .5);
    const ing = one(new T.LatheGeometry([[0, -.5], [.12, -.49], [.36, -.44], [.5, -.36], [.5, .36], [.42, .42], [.16, .47], [.07, .5], [0, .5]].map(a => new T.Vector2(...a)), 40)), pad = new T.PlaneGeometry(1, 1); pad.rotateX(-PI / 2); const rib = new T.BufferGeometry(); rib.setAttribute('position', new T.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); rib.setIndex([0, 1, 2, 0, 2, 3]); const ring = new T.TorusGeometry(.5, .022, 8, 48); ring.rotateX(PI / 2);
    const g = { box: one(chamfer(1, 1, 1, .05)), cyl: one(new T.CylinderGeometry(.5, .5, 1, 32)), sphere: one(new T.SphereGeometry(.5, 18, 12)), ring: one(ring), wafer: w, ingot: ing, ribbon: rib, flare: new T.PlaneGeometry(1, 1), pad }; for (const k in SC.actors) g[k] = SC.actorGeo(k);
    // รุ่นย่อสำหรับชิ้นที่อยู่ไกล พร้อมค่าผิดพลาดของรุ่นย่อ
    const L = (k, e, ...l) => { const a = [g[k], ...l], s = g[k].boundingSphere; g[k].userData.lod = a; g[k].userData.err = [0, ...e]; g[k].userData.rad = s.center.length() + s.radius; }, lw = (n) => { const g = one(new T.CylinderGeometry(1, 1, .02, n)), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) * .5 + .5, p.getZ(i) * .5 + .5); return g; }, tr = (a, b) => { const r = new T.TorusGeometry(.5, .022, a, b); r.rotateX(PI / 2); return one(r); };
    L('cyl', [.017], one(new T.CylinderGeometry(.5, .5, 1, 12))); L('sphere', [.038], one(new T.SphereGeometry(.5, 8, 6))); L('wafer', [.012], lw(20)); L('ring', [.013], tr(4, 20)); L('box', [.02], one(new T.BoxGeometry(1, 1, 1))); L('ingot', []); for (const k of SC.HEAVY) if (g[k]) { const P = pack(this.lods('a:' + k, g[k])[0]); g[k] = P[0]; L(k, ERR.slice(1), ...P.slice(1)); } const B = g.truck.attributes.aB.array; for (let i = 1; i < B.length; i += 4) B[i] = 255; return g;
  }
  makeWorkers() {
    const out = []; for (let i = 0; i < 15; i++) {
      const mat = i < 4, z = mat ? [.3, 7.5, -7.6, -.4][i] : [.45, -.5, 7.6, -7.6, 7.4, .2, -7.4, 13.95, 7.7, -.2, 7.5][i - 4], [a, b] = mat ? [MAT_X0 + 2, MAT_X1 - 2] : [FAB_X0 + 2, FAB_X1 - 2], suit = mat ? [0x2f5f86, 0x4a5a3c][i % 2] : [0xf4f7f8, 0xf4f7f8, 0xcfe2ee][i % 3], D = (g, c = suit) => this.dyn.make(g, 'multi', c);
      out.push({ z, a, b, x: a + (b - a) * ((i * .37) % 1), dir: i % 2 ? 1 : -1, ry: i % 2 ? 0 : PI, sp: .85 + (i % 3) * .2, wait: 0, body: D(mat ? 'worker' : 'body'), l: [D('leg'), D('leg')], ar: [D('arm'), D('arm')], sh: this.dyn.make('pad', 'shade', 0xffffff, { y: .022, sx: .95, sz: .8, i: .9 }), ph: i });
    } return out;
  }

  // ---------- ซิงก์กับสถานะเกม ----------
  syncMachines(ms) {
    const now = new Set(), used = new Map(); this.boxes = []; this.byId = new Map();
    for (const m of ms) {
      const key = m.id + '|' + m.type + '|' + m.slot, p = slotPos(m.type, m.slot); now.add(key); used.set(m.type + m.slot, m.id); this.byId.set(m.id, key); if (this.mm.has(key)) continue;           // คีย์รวมชนิดและช่อง กันเครื่องจากเซฟอื่นค้าง
      const G = this.geo(m.type), M = this.m, o = { G, p, op: this.mesh(G.lod[0], M.solidIn, this.st, -1), rf: this.mesh(G.lod[2], M.solidMir, this.rf), dec: G.dec && this.mesh(G.dec, M.decal), gls: G.gls && this.mesh(G.gls, M.glass, this.dy) }, s = MACH[m.type].size; for (const k of ['op', 'rf', 'dec', 'gls']) if (o[k]) { o[k].position.set(p.x, 0, p.z); o[k].updateMatrix(); }
      o.l = live(m.type, this.dyn, p.x, p.z); o.r = Math.hypot(...s) / 2 + .8; o.sp = G.gc && this.dyn.make('pad', 'spill', GLOW[m.type].c, { x: p.x, z: p.z, y: .028, sx: s[0] + 5, sz: s[2] + 5, tile: G.tile, i: 0 }); this.mm.set(key, o);
    }
    for (const [k, o] of this.mm) if (!now.has(k)) { this.st.remove(o.op); this.rf.remove(o.rf); o.dec && this.st.remove(o.dec); o.gls && this.dy.remove(o.gls); o.l.free(); o.sp && this.dyn.free(o.sp); this.mm.delete(k); }
    this.pads.forEach(h => this.dyn.free(h)); this.pads = []; for (const k of ORDER) for (let i = 0; i < MACH[k].slots; i++) { const p = slotPos(k, i), s = MACH[k].size, id = used.get(k + i) || 0; this.boxes.push({ type: k, slot: i, id, b: new T.Box3(new T.Vector3(p.x - s[0] / 2, 0, p.z - s[2] / 2), new T.Vector3(p.x + s[0] / 2, id ? s[1] : .1, p.z + s[2] / 2 + (id ? .6 : 0))) }); if (!id) this.pads.push(this.dyn.make('pad', 'pad', 0xffffff, { x: p.x, z: p.z, y: .035, sx: s[0], sz: s[2], i: .8 })); }
    this.shadow(); this.ver++;
  }
  shadow() { // เงาใต้เครื่องลงบนพื้น
    const F = FLOOR, A = this.flo, kx = F.w / (F.x1 - F.x0), kz = F.h / (F.z1 - F.z0); A.set(this.floBase); for (const o of this.mm.values()) { if (o.hide) continue; const t = o.l.type, s = MACH[t].size, a = this.sec('m:' + t, 1), hw = s[0] + 5, hd = s[2] + 5, w = Math.ceil(hw * kx), h = Math.ceil(hd * kz); if (!a || a.length !== w * h) continue; const X = (o.p.x - hw / 2 - F.x0) * kx, Z = (o.p.z - hd / 2 - F.z0) * kz, x0 = Math.ceil(X), z0 = Math.ceil(Z); for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const x = x0 + i, z = z0 + j; if (x < 0 || z < 0 || x >= F.w || z >= F.h) continue; const e = Math.min(1, Math.min(i, j, w - 2 - i, h - 2 - j) / 7), q = z * F.w + x; A[q] = A[q] * lerp(255, a[j * w + i], e) / 255; } } U.uFlo.value.needsUpdate = true;
  }
  select(type, slot) { const h = this.sel; if (type === undefined) { h.on = false; this.tgt = null; return; } const p = slotPos(type, slot), s = MACH[type].size; Object.assign(h, { on: true, x: p.x, z: p.z + .2, sx: s[0] + 1.2, sz: s[2] + 1.8 }); }
  path(it, to) {
    const a = [it.fx, it.fz], p = portPos(to.type, to.slot), L = SC.lane, la = L[it.ft] ?? a[0], lb = L[to.type];
    const P = [[a[0], .8, a[1]], [a[0], RAIL - 1, a[1]], [la, RAIL - 1, a[1]]]; if (la !== lb) P.push([la, RAIL - 1, 0], [lb, RAIL - 1, 0]); P.push([lb, RAIL - 1, p.z], [p.x, RAIL - 1, p.z], [p.x, .8, p.z]); return P;
  }
  carriers(sim, dt) {
    const seen = new Set(), wait = {}, D = this.dyn;
    for (const it of sim.s.items) {
      seen.add(it.id); let c = this.carr.get(it.id);
      if (!c) { const lot = it.kind === 'lot', col = lot ? NODES[it.node].color : { mg: 0x8a8078, poly: 0xa4b3c4, ingot: 0xb4bfc8 }[it.kind]; c = { b: it.kind === 'ingot' ? D.make('ingot', 'metal', col, { rz: PI / 2, sx: .5, sz: .5, sy: .95 }) : D.make(lot ? 'foup' : 'billet', 'multi', col), v: D.make('oht', 'multi', 0xffffff), h: D.make('hoist', 'multi', 0xffffff), w: [-.13, .13].map(o => ({ o, h: D.make('box', 'metal', 0x9aa5aa, { sx: .012, sz: .05 }) })), s: D.make('pad', 'shade', 0xffffff, { sx: 1.1, sz: 1, i: .5 }), to: 0, ry: 0 }; this.carr.set(it.id, c); }
      const m = it.to && sim.mach(it.to), mv = m && it.tt < it.td, oy = it.kind === 'ingot' ? .27 : 0;
      if (mv) {
        if (c.to !== it.to || !c.P) { c.to = it.to; c.P = this.path(it, m); c.L = [0]; for (let i = 1; i < c.P.length; i++) c.L.push(c.L[i - 1] + Math.hypot(c.P[i][0] - c.P[i - 1][0], (c.P[i][1] - c.P[i - 1][1]) * 1.6, c.P[i][2] - c.P[i - 1][2])); }
        const d = ease(it.tt / it.td) * .35 * c.L.at(-1) + it.tt / it.td * .65 * c.L.at(-1); let i = 1; while (i < c.L.length - 1 && c.L[i] < d) i++; const u = clamp((d - c.L[i - 1]) / (c.L[i] - c.L[i - 1] || 1), 0, 1), A = c.P[i - 1], B = c.P[i]; c.x = lerp(A[0], B[0], u); c.y = lerp(A[1], B[1], u); c.z = lerp(A[2], B[2], u); const tr = Math.abs(B[2] - A[2]) > .1 ? PI / 2 : Math.abs(B[0] - A[0]) > .1 ? 0 : c.ry; c.ry += (tr - c.ry) * Math.min(1, dt * 7);
        c.v.on = c.h.on = c.b.on = true;
      } else { c.v.on = c.h.on = false; if (m) { const n = it.busy ? 0 : (wait[m.id] = (wait[m.id] || 0) + 1), p = portPos(m.type, m.slot); c.x = p.x + (n ? (n % 2 ? 1 : -1) * Math.ceil(n / 2) * .95 : 0) - (n ? .475 * (n % 2 ? 1 : -1) : 0); c.y = .8; c.z = p.z - .25; c.b.on = n < 4 && !(it.busy && it.kind !== 'lot'); } else { c.x = it.x; c.y = .8; c.z = it.z - .25; } }
      const V = c.v, up = RAIL + .02; c.b.x = V.x = c.h.x = c.s.x = c.x; c.b.z = V.z = c.h.z = c.s.z = c.z; c.b.y = c.y + oy; V.y = up; V.ry = c.ry; c.h.y = c.y + .7; for (const w of c.w) { w.h.on = mv && c.y < RAIL - 1.1; w.h.x = c.x + w.o; w.h.z = c.z; w.h.y = (c.y + .7 + up - .2) / 2; w.h.sy = Math.max(.02, up - .2 - c.y - .7); } c.s.y = .024; c.s.on = mv; c.s.i = .5 * (1 - (c.y - .8) / 5);
    }
    for (const [id, c] of this.carr) if (!seen.has(id)) { for (const h of [c.b, c.v, c.h, c.s, ...c.w.map(w => w.h)]) D.free(h); this.carr.delete(id); }
  }
  truck(kind, ci) {
    if (this.trucks.length > 3) return; const col = kind === 'in' ? 0xd9861c : CUST[ci].color, D = this.dyn, lk = kind === 'in' ? 'sup' : 'c' + ci, lab = this.tag(lk);
    this.trucks.push({ b: D.make('truck', 'multiOut', col), s: D.make('pad', 'shade', 0xffffff, { y: -.3, sx: 10.5, sz: 4.4, i: 1.1 }), hl: [-1, 1].flatMap(s => [D.make('flare', 'halo', 0xffe6b8, { sx: 1.7, sy: 1.7, o: [-4.1, 1.08, s * .82] }), D.make('flare', 'halo', 0xff3018, { sx: .8, sy: .8, o: [3.95, 1, s] })]), lab, lk, t: -this.trucks.length * 1.8, sx: kind === 'in' ? BAY.arc.x : BAY.pack.x });
  }
  moveTrucks(dt) {
    for (const k of [...this.trucks]) { k.t += dt; const t = k.t, IN = 4.2, ST = 3, OUT = 4.2; let x, z; if (t < IN) { const u = 1 - (1 - clamp(t / IN, 0, 1)) ** 2; x = k.sx + (1 - u) * 95; z = lerp(27.8, 19.2, ease(clamp((u - .72) / .28, 0, 1))); } else if (t < IN + ST) { x = k.sx; z = 19.2; } else { const u = clamp((t - IN - ST) / OUT, 0, 1) ** 2; x = k.sx - u * 105; z = lerp(19.2, 27.8, ease(clamp(u / .28, 0, 1))); }
      const dz = k.pz === undefined ? 0 : z - k.pz, dx = k.px === undefined ? -1 : x - k.px; k.pz = z; k.px = x; const ry = Math.abs(dx) > 1e-4 ? clamp(Math.atan2(dz, -dx), -.4, .4) : 0; k.ry = lerp(k.ry || 0, ry, .15); const c = Math.cos(k.ry), s = Math.sin(k.ry), y = -.34, n = U.uNight.value; Object.assign(k.b, { x, y, z, ry: k.ry }); Object.assign(k.s, { x: x + .4, z: z - .2, ry: k.ry }); for (const h of k.hl) { const [a, b, d] = h.o; h.x = x + a * c + d * s; h.y = y + b; h.z = z - a * s + d * c; h.i = .12 + n * .8; } k.lab.position.set(x + .95 * c + 1.262 * s, y + 2.4, z - .95 * s + 1.262 * c); k.lab.rotation.y = k.ry; k.lab.updateMatrix();
      if (t > IN + ST + OUT) { for (const h of [k.b, k.s, ...k.hl]) this.dyn.free(h); this.dy.remove(k.lab); k.lab.geometry.dispose(); this.trucks.splice(this.trucks.indexOf(k), 1); } }
  }

  // ---------- กล้อง ----------
  focus(type, slot, close) { this.tgt = close ? type + '|' + slot : null; const s = MACH[type].size, p = slot === undefined ? { x: BAY[type].x, z: 0 } : slotPos(type, slot), wide = innerWidth > innerHeight; const V = VIEW[type] || [-.24, .3, 1]; this.g.az = close ? V[0] : 0; this.g.el = close ? V[1] : .74; this.g.d = close ? Math.max(s[0] * (wide ? 1.42 * (this.fit || 1) : 2.4), s[1] * 2.1, 8.5) * V[2] : wide ? 32 : 46; this.g.y = close ? s[1] * .44 : 1; this.g.x = p.x; this.g.z = p.z; }
  pan(dx, dy) { const k = this.g.d * (innerWidth < innerHeight ? 1.02 : .73) / innerHeight, c = Math.cos(this.g.az), s = Math.sin(this.g.az), v = dy / Math.max(.45, Math.sin(this.g.el)); this.g.x -= (dx * c + v * s) * k; this.g.z -= (-dx * s + v * c) * k; this.bound(); }
  bound() { const g = this.g; g.x = clamp(g.x, MAT_X0 - 6, FAB_X1 + 8); g.z = clamp(g.z, -HALF_D - 4, HALF_D + 7); g.d = clamp(g.d, 4.5, 95); g.el = clamp(g.el, .1, 1.45); if (g.d > 24) g.y = lerp(g.y, 1, .1); }
  zoom(f) { this.g.d *= f; this.bound(); } turn(a, e) { this.g.az += a; this.g.el += e; this.bound(); }
  setWalk(on) { this.g0 = {}; this.vg = {}; this.walk = on ? { x: clamp(this.c.x, MAT_X0 + 2, FAB_X1 - 2), z: 7.5, yaw: 0, pitch: -.04, mx: 0, mz: 0, bob: 0 } : null; this.fov(); }
  moveWalk(dt) {
    const w = this.walk, k = dt > 0 && w.y !== undefined ? 1 - Math.exp(-dt * LOOK) : 1; for (const [a, t] of [['y', 'yaw'], ['p', 'pitch']]) { const e = w[t] - (w[a] ?? 0); w[a] = k === 1 || Math.abs(e) < 8e-4 ? w[t] : w[a] + e * k; } // หันตามนิ้วแบบนุ่ม เพราะจอสัมผัสส่งตำแหน่งมาไม่เท่ากันทุกเฟรม
    const s = Math.sin(w.y), c = Math.cos(w.y), v = 3.4 * dt, dx = (w.mx * c + w.mz * s) * v, dz = (-w.mx * s + w.mz * c) * v, hit = (x, z) => { if (x < MAT_X0 + .5 || x > FAB_X1 - .5 || Math.abs(z) > HALF_D - .8) return true; for (const b of this.boxes) if (b.id && x > b.b.min.x - .35 && x < b.b.max.x + .35 && z > b.b.min.z - .35 && z < b.b.max.z + .35) return true; for (const wx of [SC.PX, Y0, Y1]) if (Math.abs(x - wx) < .45 && Math.abs(z) > 1.5) return true; return false; };
    if (!hit(w.x + dx, w.z) || hit(w.x, w.z)) w.x = clamp(w.x + dx, MAT_X0 + .6, FAB_X1 - .6); if (!hit(w.x, w.z + dz) || hit(w.x, w.z)) w.z = clamp(w.z + dz, -HALF_D + .9, HALF_D - .9);
    w.bob += Math.hypot(dx, dz) * 2.1; this.cam.position.set(w.x, 1.66 + Math.sin(w.bob * 2) * .025, w.z); this.cam.rotation.set(w.p, w.y, 0, 'YXZ');
  }
  pick(px, py) { this.ray.setFromCamera(new T.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), this.cam); let best = null, bd = 1e9; const v = new T.Vector3(); for (const b of this.boxes) if (this.ray.ray.intersectBox(b.b, v)) { const d = v.distanceTo(this.ray.ray.origin); if (d < bd) { bd = d; best = b; } } return best; }
  project(x, y, z) { const v = new T.Vector3(x, y, z).project(this.cam); return v.z > 1 ? null : [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }

  // ---------- วาด ----------
  // เครื่องที่บังเครื่องที่กำลังดูอยู่จะหลบให้ชั่วคราว
  clear() {
    let ch = false; const P = this.cam.position, q = new T.Vector3(), d = new T.Vector3(), t = this.tgt && !this.walk && this.c.d < 26 ? this.tgt : null, [tt, ts] = t ? t.split('|') : []; const tp = t && slotPos(tt, +ts), s = t && MACH[tt].size;
    for (const [k, o] of this.mm) { let hide = false; if (t && !k.endsWith('|' + t)) { const e = MACH[o.l.type].size; this.bx ||= new T.Box3(); this.bx.min.set(o.p.x - e[0] / 2 - .2, 0, o.p.z - e[2] / 2); this.bx.max.set(o.p.x + e[0] / 2 + .2, e[1], o.p.z + e[2] / 2 + .6); for (const [a, b] of [[0, .4], [-.42, .25], [.42, .25], [-.42, .9], [.42, .9], [0, .05]]) { q.set(tp.x + a * s[0], b * s[1], tp.z + s[2] * .5); d.copy(q).sub(P); const L = d.length(); this.ray.ray.origin.copy(P); this.ray.ray.direction.copy(d.divideScalar(L)); const h = this.ray.ray.intersectBox(this.bx, q); if (h && h.distanceTo(P) < L || this.bx.containsPoint(P)) { hide = true; break; } } } if (hide !== !!o.hide) { o.hide = hide; ch = true; for (const n of ['op', 'rf', 'dec', 'gls']) if (o[n]) o[n].visible = !hide; } }
    return ch;
  }
  // ฉากนิ่ง (อาคาร เครื่องจักร พื้น) ไม่ได้วาดใหม่ทุกเฟรม แต่วาดเก็บเป็นภาพพร้อมความลึก แล้วทุกเฟรมเลื่อนภาพนั้นให้ตรงกับกล้อง (m.warp)
  // ภาพใหม่แบ่งวาดเป็น 7 งานย่อย: เงาสะท้อน 1 และแถบแนวตั้ง 6 เฟรมหนึ่งทำแค่ this.n งาน ครบแล้วจึงสลับภาพ แต่ละเฟรมจึงเบาเท่ากันไม่ว่ากล้องจะขยับหรือไม่
  // exact = ตรงกับกล้องตอนนี้พอดี ไม่ใช่ก็วาดล่วงหน้าไปที่มุมที่กล้องกำลังจะไปถึง และเผื่อขอบไว้
  begin(exact, dt) {
    const C = this.cam, c = this.c, fine = exact && !this.moving, J = this.job = { exact, fine, ver: this.ver, step: 0, P: C.position.clone(), q: C.quaternion.clone(), vp: new T.Matrix4(), mx: 1, my: 1, D: this.walk ? 5 : c.d }, K = this.K ||= new T.PerspectiveCamera();
    if (!exact) {
      // ภาพนี้จะเสร็จในอีก F วินาที และถูกใช้ต่ออีก F วินาที จึงวาดที่มุมของช่วงกลาง (1.5F)
      const F = (Math.ceil(TASKS / this.n) - 1) * this.fd, t = 1.5 * F, hy = C.fov * PI / 360, hx = Math.atan(Math.tan(hy) * C.aspect); let ax, ay;
      if (this.walk) {
        const w = this.walk, at = (n, a, t) => { const v = this.vg[n] || 0, u = v / LOOK; return w[n] + v * t - u + (w[a] - w[n] + u) * Math.exp(-LOOK * t); }, y = clamp(at('yaw', 'y', t / 2) - w.y, -.7, .7), p = clamp(at('pitch', 'p', t / 2) - w.p, -.7, .7); // แถบที่เสร็จขึ้นจอทันที จึงเดาไปข้างหน้าแค่ครึ่งเดียว ค่าจูนด้วย tools/turn.mjs
        _v.copy(this.vp).applyQuaternion(_q.copy(C.quaternion).invert()).divideScalar(J.D); ax = (Math.abs(at('yaw', 'y', 2 * F) - at('yaw', 'y', F)) + Math.abs(_v.x) * F) * .7; ay = (Math.abs(at('pitch', 'p', 2 * F) - at('pitch', 'p', F)) + Math.abs(_v.z) * .4 * F) * .7;
        J.P.add(_v.copy(this.vp).multiplyScalar(t).clampLength(0, .5)); J.q.setFromEuler(_e.set(clamp(w.p + p, -1.3, 1.3), w.y + y, 0, 'YXZ'));
      } else {
        // กล้องไล่ตามเป้า g ด้วยอัตรา 7 ต่อวินาที จึงคำนวณมุมในอนาคตได้ตรง ไม่ต้องเดาจากความเร็ว
        const at = (n, t) => { const v = this.vg[n] || 0, u = v / 7; return this.g[n] + v * t - u + (c[n] - this.g[n] + u) * Math.exp(-7 * t); }, p = {}, D = {}; for (const n of AX) { p[n] = at(n, t); D[n] = Math.abs(at(n, 2 * F) - at(n, F)); }
        p.el = clamp(p.el, .02, 1.5); p.d = Math.max(1, p.d); this.orbit(K, p); J.P.copy(K.position); J.q.copy(K.quaternion); J.D = p.d; ax = (D.az + Math.hypot(D.x, D.z) / p.d) * .7; ay = (D.el + (D.d + D.y + D.z) / p.d * .5) * .7;
      }
      J.mx = 1.012 + clamp(ax / hx, 0, .3); J.my = 1.012 + clamp(ay / hy, 0, .3);
    }
    K.near = C.near; K.far = C.far; K.fov = C.fov; K.position.copy(J.P); K.quaternion.copy(J.q); K.updateMatrixWorld(); J.proj = new T.Matrix4().makeScale(1 / J.mx, 1 / J.my, 1).multiply(C.projectionMatrix); J.vp.multiplyMatrices(J.proj, K.matrixWorldInverse);
    // เลือกระดับโมเดล: ภาพตอนกล้องนิ่งยอมผิดได้ .4 พิกเซล ระหว่างขยับ 1 พิกเซล ในเงาสะท้อน (ภาพหนึ่งในสาม และเบลอ) 4 พิกเซล
    U.uFoc.value.set(c.x, c.y, c.z, this.walk || c.d > 24 ? 0 : 2); this.lod(J.L = { P: J.P, ppm: this.H / (2 * Math.tan(C.fov * PI / 360)), thr: fine ? .4 : 1, rt: 4 }, true);
    const cut = U.uFoc.value.w > 0; if (cut !== this.cut) { this.cut = cut; for (const b of this.big) if (b.rail && !b.rf) b.x.material = cut ? this.m.rail : this.m.solidIn; } // ตัดรางเฉพาะตอนดูใกล้
  }
  lod({ P, ppm, thr, rt }, set) {
    for (const o of this.mm.values()) { const s = MACH[o.l.type].size, px = ppm / Math.max(.6, Math.hypot(Math.max(0, Math.abs(o.p.x - P.x) - s[0] / 2), Math.max(0, P.y - s[1]), Math.max(0, Math.abs(o.p.z - P.z) - s[2] / 2 - .4))), l = this.level(px, thr, ERRM); if (set) o.nl = l; o.op.geometry = o.G.lod[l]; o.rf.geometry = o.G.lod[this.level(px, rt, ERRM)]; }
    for (const b of this.big) b.x.geometry = b.L[this.level(ppm / Math.max(.6, near(b.cells, P.x, b.rf ? -P.y : P.y, P.z)), b.rf ? rt : thr)];
  }
  // ทำงานย่อยหนึ่งชิ้น คืน true เมื่อได้ภาพใหม่ครบ
  task() {
    const J = this.job, r = this.r, K = this.K, i = J.back && J.step ? STRIPS - J.step++ : J.step++ - 1; r.setClearColor(0, 0);
    if (i < 0) { K.projectionMatrix.copy(J.proj); U.uCam.value.set(J.P.x, -J.P.y, J.P.z); r.setRenderTarget(this.rr); r.clear(); r.render(this.rf, K); return false; }
    const x = i * this.sw, w = Math.min(this.sw, this.W - x), B = this.fb[1], k = this.W / w; if (w > 0) {
      K.projectionMatrix.set(k, 0, 0, -(2 * x + w) / w + k, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1).multiply(J.proj); U.uCam.value.copy(J.P); U.uOff.value.set(x, 0); this.rs.viewport.set(0, 0, w, this.H); r.setRenderTarget(this.rs); r.clear(); r.render(this.st, K);
      this.blit(B, this.m.copy, x, 0, w, this.H); this.blit(this.tn[1], this.m.tile, x / CELL, 0, Math.ceil(w / CELL), Math.ceil(this.H / CELL)); // คัดลอกแถบนี้ (สีและความลึก) ลงภาพใหม่
    }
    if (J.step < TASKS) return false; this.fb.reverse(); this.tn.reverse(); this.hook(); this.front = J; this.job = null; for (const o of this.mm.values()) o.lv = o.nl || 0; return true;
  }
  // ตัดสินใจว่าเฟรมนี้ต้องวาดฉากนิ่งแค่ไหน  โหมดเดินพอหยุดหันจะเร่งวาดภาพคมให้ครบเร็วขึ้น
  scenery(dt) {
    const C = this.cam, F = this.front, w = !!this.walk, move = w ? this.moving || this.rest < .05 && this.auto : this.moving, n = !this.auto ? TASKS : w && !move ? Math.max(this.n, Math.min(TASKS - 1, this.n + 2)) : this.n, P = C.position; this.dice(); if (F && F.exact && (F.fine || move) && F.ver === this.ver && eqM(F.vp, this.pm)) { this.job = null; if (this.auto) this.around(.25); return; }
    const far = !F || F.walk !== !!this.walk || P.distanceTo(F.P) > (w ? 6 : Math.max(1.5, F.D * .6)) || !w && turned(C.quaternion, F.q) > .9; // โหมดเดินหันเร็วแค่ไหนก็ไม่ต้องวาดรวดเดียว เพราะมีภาพรอบตัวรองอยู่
    if (far) { this.vp.set(0, 0, 0); this.vw.set(0, 0, 0); this.vg = {}; } // ย้ายมุมทันที ไม่ใช่การเคลื่อนที่
    if (far || n >= TASKS) { this.begin(true, dt); while (!this.task()); this.front.walk = !!this.walk; return; } // ย้ายมุมทันที หรือเครื่องแรงพอ: วาดครบในเฟรมเดียว
    const J = this.job; if (J && (J.ver !== this.ver || !move && !(J.fine && eqM(J.vp, this.pm)) || w && !this.redo && turned(C.quaternion, J.q) > 1.1)) { this.redo = 1; this.job = null; } let i = 0; const s = this.sur; if (w || this.over > 1.3 || !move) { const f = this.stale(.5); if ((s.turn += n) >= 4 && f || s.due > 1.4) { this.side(f); s.turn = 0; i = 1; } } // ด้านที่ยังไม่เคยวาดหรือเก่ามากวาดก่อน  มุมบนใช้น้อย จึงวาดเพิ่มเฉพาะตอนกำลังต้องใช้
    for (let k = i; i < n; i++) { if (!this.job) { if (i > k) break; this.begin(!move, dt); { _v.set(0, 0, -1).applyQuaternion(this.job.exact ? C.quaternion : this.job.q).applyQuaternion(_q.copy(F.q).invert()); this.job.back = _v.x > 0; } } if (this.task()) { this.front.walk = w; this.redo = 0; break; } }
  }
  // วาดภาพรอบตัวเพิ่มหนึ่งด้านถ้าเก่าเกินไป
  around(min) { const f = this.stale(min); if (f) this.side(f); return !!f; }
  // วางภาพที่เก็บไว้ลงจอ  ตอนหันจนเลยขอบภาพหลัก ซ้อนกันสี่ชั้น: แถบใหม่ที่วาดเสร็จแล้ว ภาพหลัก ภาพรอบตัว และสีตามทิศ จึงไม่มีจุดว่างไม่ว่าจะหันเร็วแค่ไหน
  place() {
    const F = this.front, J = this.job, s = this.sur, C = this.cam, u = this.m.warp.uniforms, on = !(F.exact && eqM(F.vp, this.pm)), over = this.over = on ? this.beyond(F) : 0, open = over > 1, part = over > (this.walk ? 1 : 1.3) && J && J.step > 1; this.comp.visible = !on; this.net.visible = on; this.net2.visible = !!part; s.dome.visible = open; if (on) { u.uFwd.value.multiplyMatrices(this.pm, _a.copy(F.vp).invert()); u.uSpan.value.z = this.walk ? 1 : 1.7; }
    if (part) { const p = this.m.warp2.uniforms, k = (J.step - 1) * this.sw / CELL; p.uFwd.value.multiplyMatrices(this.pm, _a.copy(J.vp).invert()); p.uSpan.value.set(J.back ? Math.max(0, STRIPS * this.sw / CELL - k) : 0, J.back ? this.nx : Math.min(this.nx, k), 1); }
    if (open) this.m.dome.uniforms.uInv.value.copy(this.pm).invert(); _w.set(0, 0, -1).applyQuaternion(C.quaternion); const R = this.reach() * 4;
    for (const f of s.F) if (f.m.visible = open && f.d.dot(_w) > -.4) { if (f.ver < 0 || f.P.distanceTo(C.position) > R) this.side(f); f.m.material.uniforms.uFwd.value.multiplyMatrices(this.pm, _a.copy(f.vp).invert()); }
  }
  // วางกล้องรอบจุดที่มอง ไม่ให้ทะลุผนังหลัง
  orbit(C, c) {
    const r = c.d * Math.cos(c.el); C.position.set(c.x + Math.sin(c.az) * r, c.y + c.d * Math.sin(c.el), c.z + Math.cos(c.az) * r); const y = C.position.y, m = -HALF_D + .5 - Math.max(0, y - 8.4) * 4; if (C.position.z < m && c.z > m) { const k = Math.max(.12, (c.z - m) / (c.z - C.position.z)); C.position.set(lerp(c.x, C.position.x, k), lerp(c.y, y, Math.max(k, .5)), lerp(c.z, C.position.z, k)); } C.lookAt(c.x, c.y, c.z);
  }
  frame(sim, dt) {
    this.time += dt; const c = this.c, g = this.g, k = 1 - Math.exp(-dt * 7), C = this.cam; U.uTime.value = this.time;
    if (this.walk) this.moveWalk(dt); else { for (const n of AX) { const e = g[n] - c[n]; c[n] = Math.abs(e) < (n === 'az' || n === 'el' ? 2e-4 : 2e-4 * c.d) ? g[n] : c[n] + e * k; } this.orbit(C, c); }
    if (this.offset) { const [ox, oy] = this.offset, X = this.walk ? 0 : ox, Y = this.walk ? 0 : oy; if (this.ox !== X || this.oy !== Y || this.ow !== innerWidth) { this.ox = X; this.oy = Y; this.ow = innerWidth; } C.setViewOffset(innerWidth, innerHeight, X, Y, innerWidth, innerHeight); }
    C.updateMatrixWorld(); this.pm.multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse); this.moving = !eqM(this.pm, this.last); this.last.copy(this.pm); this.fr.setFromProjectionMatrix(this.pm); this.r.info.reset();
    if (this.clear()) { this.shadow(); this.ver++; }
    // ความเร็วของกล้อง ใช้เดามุมล่วงหน้า
    { const L = this.pose ||= { P: C.position.clone(), q: C.quaternion.clone() }, a = this.moving ? 1 - Math.exp(-dt * 14) : 1; if (dt > 0) { _v.copy(C.position).sub(L.P).divideScalar(dt); this.vp.lerp(_v, a); _q.copy(L.q).invert().premultiply(C.quaternion); if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w); const s = Math.hypot(_q.x, _q.y, _q.z); _w.set(_q.x, _q.y, _q.z).multiplyScalar(s > 1e-7 ? 2 * Math.atan2(s, _q.w) / s / dt : 0); this.vw.lerp(_w, a); const b = 1 - Math.exp(-dt * 22); const G = this.walk || g; for (const n of this.walk ? LK : AX) this.vg[n] = lerp(this.vg[n] || 0, (G[n] - (this.g0[n] ?? G[n])) / dt, b); this.fd = lerp(this.fd, Math.min(dt, .06), .15); } for (const n of AX) this.g0[n] = g[n]; if (this.walk) for (const n of LK) this.g0[n] = this.walk[n]; this.rest = this.moving ? 0 : (this.rest || 0) + dt; L.P.copy(C.position); L.q.copy(C.quaternion); }
    this.scenery(dt); this.place(); U.uCam.value.copy(C.position);
    // เครื่องที่อยู่ในจอเท่านั้นที่ต้องขยับ
    for (const k in this.geos) for (const x of this.geos[k].glow) if (x) x.count = 0;
    if (sim) for (const m of sim.s.machines) {
      const o = this.mm.get(this.byId?.get(m.id)); if (!o) continue; const l = o.l, run = this.demo || m.st === 'run' ? 1 : 0, pr = this.demo ? (this.time * .045 + m.id * .37) % 1 : run ? m.prog / m.dur : 0; l.run += (run - l.run) * Math.min(1, dt * (run ? 4 : MACH[m.type].litho ? .3 : 2)); this.sph.center.set(o.p.x, 1.5, o.p.z); this.sph.radius = o.r + 1.5; const v = !o.hide && this.fr.intersectsSphere(this.sph); l.show(v); l.t += dt * (.25 + .75 * l.run); if (o.sp) o.sp.vis = v; if (!v) continue;
      const bl = this.time % 1 < .5; l.lamps(run ? 2 : m.st === 'block' ? 0 : m.st === 'pm' ? 1 : 1, !run && m.st === 'block' ? +bl : run ? 1 : m.st === 'pm' ? +(this.time % .6 < .3) : .8); const gi = (l.f(l.t, dt, l.run, pr) ?? l.run) * (GAIN[m.type] || 1), G = o.G; if (o.sp) o.sp.i = gi; if (G.gc && gi > .02) { const x = this.glowOf(G, o.lv || 0), i = x.count++, a = x.instanceMatrix.array, q = x.instanceColor.array; a.fill(0, i * 16, i * 16 + 16); a[i * 16] = a[i * 16 + 5] = a[i * 16 + 10] = a[i * 16 + 15] = 1; a[i * 16 + 12] = o.p.x; a[i * 16 + 14] = o.p.z; q[i * 3] = G.gc.r * gi; q[i * 3 + 1] = G.gc.g * gi; q[i * 3 + 2] = G.gc.b * gi; }
    }
    for (const k in this.geos) for (const x of this.geos[k].glow) { if (x) { x.visible = x.count > 0; if (x.count) x.instanceMatrix.needsUpdate = x.instanceColor.needsUpdate = true; } }
    if (sim) this.carriers(sim, dt); this.moveTrucks(dt);
    for (const w of this.workers) {
      if (w.wait > 0) w.wait -= dt; else { w.x += w.dir * w.sp * dt; w.ph += dt * w.sp * 5.4; if (w.x > w.b || w.x < w.a) { w.dir *= -1; w.x = clamp(w.x, w.a, w.b); } if (Math.random() < dt * .06) { w.wait = 1.5 + Math.random() * 5; w.look = (Math.random() - .5) * 2.4 + (Math.random() < .5 ? PI / 2 : -PI / 2); } } const idle = w.wait > 0, tr = idle ? w.look : w.dir > 0 ? 0 : PI; let e = tr - w.ry; e = Math.atan2(Math.sin(e), Math.cos(e)); w.ry += e * Math.min(1, dt * 6); w.am = lerp(w.am || 0, idle ? 0 : 1, Math.min(1, dt * 6)); const s = Math.sin(w.ph) * .5 * w.am, y = Math.abs(Math.cos(w.ph)) * .025 * w.am, cs = Math.cos(w.ry), sn = Math.sin(w.ry), B = w.body; B.x = w.x; B.z = w.z; B.y = y; B.ry = w.ry; w.sh.x = w.x; w.sh.z = w.z;
      w.l.forEach((h, i) => { const o = i ? .095 : -.095; h.x = w.x + sn * o; h.z = w.z + cs * o; h.y = .8 + y; h.ry = w.ry; h.rz = i ? s : -s; h.rx = 0; }); w.ar.forEach((h, i) => { const o = i ? .25 : -.25; h.x = w.x + sn * o; h.z = w.z + cs * o; h.y = 1.4 + y; h.ry = w.ry; h.rz = (i ? -s : s) * .8 + (idle && i ? .9 : 0); });
    }
    for (const s of this.steam) { s.p = (s.p + dt * .085) % 1; const t = this.tower[s.n]; Object.assign(s.h, { x: t[0] + s.p * s.p * 7 + Math.sin(s.p * 7 + s.n * 2) * .5, y: t[1] + s.p * 11, z: t[2] - s.p * 1.5, sx: 2.6 + s.p * 8, sy: 2.6 + s.p * 8, tile: s.n * .23 + s.p * .1, i: Math.sin(Math.min(1, s.p * 5) * PI / 2) * (1 - s.p) * 1.5 }); }
    if (this.sel.on) this.sel.i = .8 + Math.sin(this.time * 4) * .2;
    const pm = this.H / (2 * Math.tan(C.fov * PI / 360)), pl = this.fr.planes, cp = C.position; this.dyn.flush((R, x, y, z, s, E) => { const r = R * s; for (let i = 0; i < 6; i++) { const p = pl[i], n = p.normal; if (n.x * x + n.y * y + n.z * z + p.constant < -r) return -1; } const px = pm * s / Math.max(.5, Math.hypot(x - cp.x, y - cp.y, z - cp.z) - r); let l = E.length - 1; while (l && E[l] * px > .5) l--; return l; }); this.r.setRenderTarget(null); this.r.clear(); this.r.render(this.dy, C); this.govern(dt, this.moving);
  }
  // คุมความลื่นตอนขยับกล้อง: วัดเวลาต่อเฟรมจริง ช้าไปก็แบ่งงานฉากนิ่งให้บางลง เร็วพอก็ทำต่อเฟรมมากขึ้น ความละเอียดภาพไม่เปลี่ยน  แบ่งบางเกินไปภาพจะตามกล้องไม่ทัน จึงยอมช้านิดหน่อยก่อนลดต่ำกว่า 3 งาน
  govern(dt, move) {
    const G = this.gov, t = this.T; if (!this.auto || dt > .25) return; if (G.hold > 0) G.hold -= dt; if (!move) { G.n = G.s = 0; return; } if (G.skip > 0) { G.skip--; return; } G.n++; G.s += dt; if (G.n < 14) return; const a = G.s / G.n, n0 = this.n; G.n = G.s = 0;
    if (a > t * (this.n > 3 ? 1.15 : this.n > 2 ? 1.35 : 1.6)) { if (G.lock) { if (G.hold <= 0) G.lock = 0; } else if (G.from && a > G.at * .92 && ++G.bad > 1) { this.n = G.top; G.lock = 1; G.hold = 20; G.from = G.bad = 0; } else if (this.n > 1) { if (!G.from) { G.top = this.n; G.at = a; } G.from = this.n; this.n = Math.max(1, Math.min(this.n - 1, Math.round(this.n * t / a))); G.max = this.n; G.hold = 12; } } // ลดงานแล้วไม่เร็วขึ้นเลย แปลว่าติดอย่างอื่น (จอจำกัดเฟรม หรือ CPU) จึงคืนค่าเดิม
    else if (a < t * (this.n > 1 ? 1.07 : 1.25)) { G.from = G.bad = 0; if (G.hold <= 0) G.max = TASKS; this.n = Math.min(this.n + 1, G.max || TASKS); }
    if (this.n !== n0) { G.skip = 4; this.onN?.(this.n); }
  }
}
