import { tr } from './i18n.js';
// ตัววาดภาพ 3 มิติ: ฉากนิ่งวาดใหม่เฉพาะตอนกล้องหรือฉากเปลี่ยน แล้วซ้อนด้วยของที่ขยับทุกเฟรม
import * as T from 'three';
import { Builder, Dyn, beam, chamfer, merge, mergeDecals } from './geo.js';
import * as TX from './textures.js';
import { mats, U, setMode, MODES, luts } from './shade.js';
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

export class World {
  constructor(canvas) {
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false }); r.autoClear = false; r.outputColorSpace = T.LinearSRGBColorSpace; r.info.autoReset = false;
    this.cam = new T.PerspectiveCamera(40, 1, .3, 420); this.c = { x: -20, z: 1, y: 1, d: 62, az: 0, el: .8 }; this.g = { ...this.c }; this.time = 0; this.walk = null; this.st = new T.Scene(); this.rf = new T.Scene(); this.rf.scale.y = -1; this.dy = new T.Scene(); this.m = mats(); for (const k in this.m) this.m[k].name = k; this.mode = 'dusk'; setMode(this.mode); this.mm = new Map();
    this.boxes = []; this.lives = new Map(); this.mm = new Map(); this.carr = new Map(); this.trucks = []; this.pads = []; this.geos = {}; this.big = []; this.auto = true; this.scl = 1; this.ver = 1; this.done = 0; this.rest = 0; this.fr = new T.Frustum(); this.pm = new T.Matrix4(); this.last = new T.Matrix4(); this.ray = new T.Raycaster(); this.sph = new T.Sphere(); this.q = 1; this.gov = { n: 0, s: 0, hold: 0, from: 0, dt: 0 }; this.ratio = 1; this.T = 1 / 60;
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
    this.comp = new T.Mesh(new T.PlaneGeometry(2, 2), this.m.comp); this.comp.frustumCulled = false; this.comp.renderOrder = -10; this.dy.add(this.comp);
    this.resize(); await step(.9);
    // คอมไพล์ shader ทุกตัวตั้งแต่หน้าโหลด จะได้ไม่สะดุดตอนรถหรือแสงโผล่มาครั้งแรก
    { const S = new T.Scene(), I = this.dyn.geos.box, F = this.dyn.geos.flare; for (const k in this.m) { const m = this.m[k], i = m.vertexShader.includes('instanceMatrix') && (m.vertexShader.includes('#define INST') || !m.vertexShader.includes('#ifdef INST')), x = i ? new T.InstancedMesh(m.vertexShader.includes('position.xy') ? F : I, m, 1) : new T.Mesh(I, m); if (i) x.setColorAt(0, new T.Color()); S.add(x); } this.r.compile(S, this.cam); }
    await step(1);
  }
  setTime(k) { this.mode = k; setMode(k); this.ver++; }
  resize() {
    const w = innerWidth, h = innerHeight; this.ratio = Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(2.3e6 / (w * h))) * this.q; this.r.setPixelRatio(this.ratio); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.fov(); const s = this.r.getDrawingBufferSize(new T.Vector2()); this.W = s.x; this.H = s.y;
    this.rt?.dispose(); this.rt?.depthTexture.dispose(); this.rr?.dispose(); const o = { minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false }; const d = new T.DepthTexture(s.x, s.y, T.UnsignedIntType); this.rt = new T.WebGLRenderTarget(s.x, s.y, { ...o, samples: 4, depthTexture: d }); const rw = Math.max(64, Math.round(s.x / 3)), rh = Math.max(64, Math.round(s.y / 3)); this.rr = new T.WebGLRenderTarget(rw, rh, { ...o, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true, samples: 0 }); U.uCol.value = this.rt.texture; U.uDep.value = d; U.uRef.value = this.rr.texture; this.ver++;
  }
  fov() { const p = innerWidth < innerHeight; this.cam.near = this.walk ? .12 : .3; this.cam.fov = this.walk ? (p ? 74 : 60) : p ? 54 : 40; this.cam.updateProjectionMatrix(); }

  // ---------- เรขาคณิต ----------
  bake(t, k) { const a = this.sec(k, 0), g = k[0] === 'm' && this.sec(k, 2), n = t.p.length / 3; if (!a || a.length !== n) { console.warn('แสงที่อบไว้ไม่ตรงกับโมเดล', k, n, a?.length); for (let i = 0; i < n; i++) t.b[i * 4] = 150 + 90 * clamp(t.p[i * 3 + 1] / 2, 0, 1) * (t.n[i * 3 + 1] * .3 + .7); return t; } for (let i = 0; i < n; i++) { t.b[i * 4] = a[i]; if (g) t.b[i * 4 + 1] = g[i]; } return t; }
  geo(type) {
    if (this.geos[type]) return this.geos[type]; const t = template(type); this.bake(t.o, 'm:' + type); const op = merge([{ t: t.o }]), G = this.geos[type] = { op, lod: this.lods('m:' + type, op)[0], glow: [], dec: mergeDecals([{ t: t.d }], this.uv), gls: t.g && merge([{ t: t.g }]) };
    if (GLOW[type]) { G.gc = new T.Color(GLOW[type].c); G.tile = this.gl.indexOf(type); }
    t.o = t.g = t.d = null; return G;
  }
  // ส่วนของเครื่องที่โดนแสงเรือง แยกตามระดับโมเดลให้ผิวทับกันพอดี
  glowOf(G, l) {
    if (G.glow[l]) return G.glow[l]; const op = G.op, I = G.lod[l].index.array, B = op.attributes.aB.array, M = op.attributes.aM.array, o = []; for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], d = I[i + 2]; if (M[a * 4 + 2] < 200 && Math.max(B[a * 4 + 1], B[b * 4 + 1], B[d * 4 + 1]) > 20) o.push(a, b, d); }
    const x = new T.InstancedMesh(share(op, new T.BufferAttribute(new Uint32Array(o), 1)), this.m.glowlit, 6); x.setColorAt(0, new T.Color()); x.frustumCulled = false; x.renderOrder = 1; x.count = 0; x.visible = false; this.dy.add(x); return G.glow[l] = x;
  }
  // อ่านโมเดลหลายระดับที่เตรียมไว้ คืน [ช่วง][ระดับ]
  lods(k, g, base) {
    const n = g.attributes.position.count; base ||= [g]; const E = k[0] === 'm' ? ERRM : ERR; return base.map((b, i) => [b, ...E.slice(1).map((_, l) => { const a = this.sec('L:' + k, l * base.length + i); if (!a) return b; const o = []; let p = 0, v = 0, s = 0; for (const c of a) { v |= (c & 127) << s; if (c > 127) s += 7; else { p += v & 1 ? -(v + 1) / 2 : v / 2; o.push(p); v = s = 0; } } if (o.some(i => i >= n)) return b; const q = share(g, new T.BufferAttribute(new Uint32Array(o), 1)); q.boundingSphere = b.boundingSphere; return q; })]);
  }
  level(px, thr, E = ERR) { let l = E.length - 1; while (l && E[l] * px > thr) l--; return l; } // px = พิกเซลต่อเมตรที่ระยะนั้น
  mesh(g, m, scene = this.st, o = 0) { const x = new T.Mesh(g, m); x.matrixAutoUpdate = false; x.renderOrder = o || m.userData.order || 0; if (scene === this.st && ['solidIn', 'solidOut', 'floor', 'ceil'].includes(m.name)) x.layers.enable(1); scene.add(x); return x; }
  // แบ่งฉากใหญ่เป็นช่วงตามแกน x เพื่อตัดส่วนที่อยู่นอกจอ
  chunks(g, m, xs, zs, scenes, k) {
    const P = g.attributes.position.array, I = g.index.array, B = Array.from({ length: (xs.length + 1) * (zs.length + 1) }, () => []); for (let i = 0; i < I.length; i += 3) B[SC.binOf(xs, zs, (P[I[i] * 3] + P[I[i + 1] * 3] + P[I[i + 2] * 3]) / 3, (P[I[i] * 3 + 2] + P[I[i + 1] * 3 + 2] + P[I[i + 2] * 3 + 2]) / 3)].push(I[i], I[i + 1], I[i + 2]);
    const G = B.map(o => { const s = share(g, new T.BufferAttribute(new Uint32Array(o), 1)), bx = s.userData = { box: new T.Box3() }, v = new T.Vector3(); const cs = new Set(), K = 4; for (const i of o) { bx.box.expandByPoint(v.fromArray(P, i * 3)); cs.add(Math.floor(v.x / K) + ',' + Math.floor(v.y / K) + ',' + Math.floor(v.z / K)); } bx.cells = Float32Array.from([...cs].flatMap(c => c.split(',').map(q => +q * K))); s.boundingSphere = bx.box.getBoundingSphere(new T.Sphere()); return s; });
    return this.lods(k, g, G).flatMap((L, i) => B[i].length ? scenes.map(S => { const x = this.mesh(L[1], S === this.rf ? this.m.solidMir : m, S); this.big.push({ x, L, cells: G[i].userData.cells, rf: S === this.rf, rail: k === 'rail' }); return x; }) : []);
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
  px() { const k = this.vk || 1; return [Math.round(this.W * k), Math.round(this.H * k)]; }
  outside() {
    const t = SC.tplOut(), M = this.m; this.bake(t.o, 'out'); this.chunks(merge([{ t: t.o }]), M.solidOut, SC.XOUT, SC.ZOUT, [this.st], 'out'); this.mesh(mergeDecals([{ t: t.d }], this.uv), M.decal); const lm = this.mesh(SC.leaves(), M.leaf); M.leaf.uniforms.uWaf = { value: this.leafT }; const s = this.mesh(new T.SphereGeometry(1, 32, 20), M.sky, this.st, 9); s.frustumCulled = false; this.tower = SC.TOWER.flatMap(([x, z]) => [[x - 2.05, 5.2, z], [x + 2.05, 5.2, z]]);
  }
  dynGeos() {
    const one = (g, mat = 'matte') => { const b = new Builder(); b.tint = 1; b.add(g, mat, 0xffffff); return merge([{ t: b.build(0).o }]); }, w = one(new T.CylinderGeometry(1, 1, .02, 56)), p = w.attributes.position, u = w.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) * .5 + .5, p.getZ(i) * .5 + .5);
    const ing = one(new T.LatheGeometry([[0, -.5], [.12, -.49], [.36, -.44], [.5, -.36], [.5, .36], [.42, .42], [.16, .47], [.07, .5], [0, .5]].map(a => new T.Vector2(...a)), 40)), pad = new T.PlaneGeometry(1, 1); pad.rotateX(-PI / 2); const rib = new T.BufferGeometry(); rib.setAttribute('position', new T.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); rib.setIndex([0, 1, 2, 0, 2, 3]); const ring = new T.TorusGeometry(.5, .022, 8, 48); ring.rotateX(PI / 2);
    const g = { box: one(chamfer(1, 1, 1, .05)), cyl: one(new T.CylinderGeometry(.5, .5, 1, 32)), sphere: one(new T.SphereGeometry(.5, 18, 12)), ring: one(ring), wafer: w, ingot: ing, ribbon: rib, flare: new T.PlaneGeometry(1, 1), pad }; for (const k in SC.actors) g[k] = SC.actorGeo(k);
    // รุ่นย่อสำหรับชิ้นที่อยู่ไกล พร้อมค่าผิดพลาดของรุ่นย่อ
    const L = (k, e, ...l) => { const a = [g[k], ...l], s = g[k].boundingSphere; g[k].userData.lod = a; g[k].userData.err = [0, ...e]; g[k].userData.rad = s.center.length() + s.radius; }, lw = (n) => { const g = one(new T.CylinderGeometry(1, 1, .02, n)), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) * .5 + .5, p.getZ(i) * .5 + .5); return g; }, tr = (a, b) => { const r = new T.TorusGeometry(.5, .022, a, b); r.rotateX(PI / 2); return one(r); };
    L('cyl', [.017], one(new T.CylinderGeometry(.5, .5, 1, 12))); L('sphere', [.038], one(new T.SphereGeometry(.5, 8, 6))); L('wafer', [.012], lw(20)); L('ring', [.013], tr(4, 20)); L('box', [.02], one(new T.BoxGeometry(1, 1, 1))); L('ingot', []); for (const k of SC.HEAVY) if (g[k]) L(k, ERR.slice(1), ...this.lods('a:' + k, g[k])[0].slice(1)); const B = g.truck.attributes.aB.array; for (let i = 1; i < B.length; i += 4) B[i] = 255; return g;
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
      const G = this.geo(m.type), M = this.m, o = { G, p, op: this.mesh(G.lod[0], M.solidIn), rf: this.mesh(G.lod[2], M.solidMir, this.rf), dec: G.dec && this.mesh(G.dec, M.decal), gls: G.gls && this.mesh(G.gls, M.glass, this.dy) }, s = MACH[m.type].size; for (const k of ['op', 'rf', 'dec', 'gls']) if (o[k]) { o[k].position.set(p.x, 0, p.z); o[k].updateMatrix(); }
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
  setWalk(on) { this.walk = on ? { x: clamp(this.c.x, MAT_X0 + 2, FAB_X1 - 2), z: 7.5, yaw: 0, pitch: -.04, mx: 0, mz: 0, bob: 0 } : null; this.fov(); }
  moveWalk(dt) {
    const w = this.walk, s = Math.sin(w.yaw), c = Math.cos(w.yaw), v = 3.4 * dt, dx = (w.mx * c + w.mz * s) * v, dz = (-w.mx * s + w.mz * c) * v, hit = (x, z) => { if (x < MAT_X0 + .5 || x > FAB_X1 - .5 || Math.abs(z) > HALF_D - .8) return true; for (const b of this.boxes) if (b.id && x > b.b.min.x - .35 && x < b.b.max.x + .35 && z > b.b.min.z - .35 && z < b.b.max.z + .35) return true; for (const wx of [SC.PX, Y0, Y1]) if (Math.abs(x - wx) < .45 && Math.abs(z) > 1.5) return true; return false; };
    if (!hit(w.x + dx, w.z) || hit(w.x, w.z)) w.x = clamp(w.x + dx, MAT_X0 + .6, FAB_X1 - .6); if (!hit(w.x, w.z + dz) || hit(w.x, w.z)) w.z = clamp(w.z + dz, -HALF_D + .9, HALF_D - .9);
    w.bob += Math.hypot(dx, dz) * 2.1; this.cam.position.set(w.x, 1.66 + Math.sin(w.bob * 2) * .025, w.z); this.cam.rotation.set(w.pitch, w.yaw, 0, 'YXZ');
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
  // เตรียมฉากนิ่งสำหรับมุมกล้องนี้: ระดับโมเดล และเงาสะท้อนบนพื้น
  prep(w, h, thr) {
    const r = this.r, C = this.cam, c = this.c, P = C.position; U.uRes.value.set(w, h); U.uFoc.value.set(c.x, c.y, c.z, this.walk || c.d > 24 ? 0 : 2);
    // เลือกระดับโมเดล: กล้องนิ่งยอมผิดได้ .4 พิกเซล ระหว่างขยับ 1 พิกเซล ในเงาสะท้อน (ภาพหนึ่งในสาม และเบลอ) 4 พิกเซล
    const ppm = h / (2 * Math.tan(C.fov * PI / 360)); for (const o of this.mm.values()) { const s = MACH[o.l.type].size, px = ppm / Math.max(.6, Math.hypot(Math.max(0, Math.abs(o.p.x - P.x) - s[0] / 2), Math.max(0, P.y - s[1]), Math.max(0, Math.abs(o.p.z - P.z) - s[2] / 2 - .4))); o.lv = this.level(px, thr, ERRM); o.op.geometry = o.G.lod[o.lv]; o.rf.geometry = o.G.lod[this.level(px, 4, ERRM)]; }
    for (const b of this.big) b.x.geometry = b.L[this.level(ppm / Math.max(.6, near(b.cells, P.x, b.rf ? -P.y : P.y, P.z)), b.rf ? 4 : thr)];
    const cut = U.uFoc.value.w > 0; if (cut !== this.cut) { this.cut = cut; for (const b of this.big) if (b.rail && !b.rf) { b.x.material = cut ? this.m.rail : this.m.solidIn; cut ? b.x.layers.disable(1) : b.x.layers.enable(1); } } // ตัดรางเฉพาะตอนดูใกล้
    U.uCam.value.set(P.x, -P.y, P.z); r.setClearColor(0, 0); r.setRenderTarget(this.rr); r.clear(); r.render(this.rf, C); U.uCam.value.copy(P);
  }
  // วาดความลึกก่อนหนึ่งรอบ แล้วค่อยคิดแสง ทุกพิกเซลจึงถูกคิดแสงครั้งเดียว ไม่เสียแรงกับของที่โดนบัง
  opaque() { const r = this.r, C = this.cam; r.clear(); this.st.overrideMaterial = this.m.pre; C.layers.set(1); r.render(this.st, C); C.layers.set(0); this.st.overrideMaterial = null; r.render(this.st, C); }
  // กล้องนิ่ง: เก็บภาพฉากไว้ในเท็กซ์เจอร์ เฟรมต่อไปวาดแค่ของที่ขยับ
  still() { this.prep(this.W, this.H, .4); this.r.setRenderTarget(this.rt); this.opaque(); this.r.setRenderTarget(null); }
  // ขนาดภาพที่วาดจริงบนผืนผ้าใบ ส่วนที่เล็กกว่าให้ตัวประกอบภาพของเครื่องขยาย
  view(k) { const w = Math.round(this.W * k), h = Math.round(this.H * k); this.r.setViewport(0, 0, w / this.ratio, h / this.ratio); if (this.vk !== k) { this.vk = k; this.r.domElement.style.transform = k < 1 ? `scale(${this.W / w},${this.H / h})` : ''; } return [w, h]; }
  frame(sim, dt) {
    this.time += dt; const c = this.c, g = this.g, k = 1 - Math.exp(-dt * 7), C = this.cam; U.uTime.value = this.time;
    if (this.walk) this.moveWalk(dt); else { for (const n of ['x', 'z', 'y', 'd', 'az', 'el']) { const e = g[n] - c[n]; c[n] = Math.abs(e) < (n === 'az' || n === 'el' ? 2e-4 : 2e-4 * c.d) ? g[n] : c[n] + e * k; } const r = c.d * Math.cos(c.el); C.position.set(c.x + Math.sin(c.az) * r, c.y + c.d * Math.sin(c.el), c.z + Math.cos(c.az) * r); { const y = C.position.y, m = -HALF_D + .5 - Math.max(0, y - 8.4) * 4; if (C.position.z < m && c.z > m) { const k = Math.max(.12, (c.z - m) / (c.z - C.position.z)); C.position.set(lerp(c.x, C.position.x, k), lerp(c.y, y, Math.max(k, .5)), lerp(c.z, C.position.z, k)); } } /* ไม่ให้กล้องทะลุผนังหลัง */ C.lookAt(c.x, c.y, c.z); }
    if (this.offset) { const [ox, oy] = this.offset, X = this.walk ? 0 : ox, Y = this.walk ? 0 : oy; if (this.ox !== X || this.oy !== Y || this.ow !== innerWidth) { this.ox = X; this.oy = Y; this.ow = innerWidth; } C.setViewOffset(innerWidth, innerHeight, X, Y, innerWidth, innerHeight); }
    C.updateMatrixWorld(); this.pm.multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse); const same = this.pm.elements.every((v, i) => Math.abs(v - this.last.elements[i]) < 1e-6); this.fr.setFromProjectionMatrix(this.pm); U.uCam.value.copy(C.position); this.r.info.reset();
    if (this.clear()) { this.shadow(); this.ver++; }
    // กล้องขยับ: วาดตรงลงจอในรอบเดียว ชิปมือถือลบรอยหยักให้ในหน่วยความจำบนชิป ไม่ต้องส่งภาพใหญ่ 4 เท่าออกไปแล้วอ่านกลับ
    // กล้องนิ่ง: วาดเก็บครั้งเดียวที่ความคมเต็ม
    const slow = !this.walk && ['x', 'z', 'y', 'd', 'az', 'el'].every(n => Math.abs(g[n] - c[n]) < (n === 'az' || n === 'el' ? .006 : .006 * c.d)), direct = !same; this.calm = slow ? (this.calm || 0) + dt : 0; this.last.copy(this.pm); const vk = direct && this.calm < .1 ? this.scl : 1; let vs;
    if (direct) { vs = this.view(vk); this.prep(...vs, 1); this.done = 0; } else { this.view(1); if (this.done !== this.ver) { this.still(); this.done = this.ver; } }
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
    const pm = this.H * vk / (2 * Math.tan(C.fov * PI / 360)), pl = this.fr.planes, cp = C.position; this.dyn.flush((R, x, y, z, s, E) => { const r = R * s; for (let i = 0; i < 6; i++) { const p = pl[i], n = p.normal; if (n.x * x + n.y * y + n.z * z + p.constant < -r) return -1; } const px = pm * s / Math.max(.5, Math.hypot(x - cp.x, y - cp.y, z - cp.z) - r); let l = E.length - 1; while (l && E[l] * px > .5) l--; return l; }); this.comp.visible = !direct; this.r.setRenderTarget(null); if (direct) this.opaque(); else this.r.clear(true, true, false); this.r.render(this.dy, C); this.govern(dt, vk < 1 || direct && this.calm < .1);
  }
  // ตอนกล้องเคลื่อน ถ้าเครื่องวาดไม่ทันจะลดความละเอียดเฉพาะช่วงที่ขยับ หยุดเมื่อไรกลับมาคมเต็มทันที
  // คุมความลื่นตอนขยับกล้อง: วาดไม่ทันจึงลดขนาดภาพชั่วคราว จำค่าที่พอดีไว้ใช้ครั้งต่อไป หยุดขยับแล้วกลับมาคมเต็มเสมอ
  govern(dt, move) {
    const G = this.gov, t = this.T; if (!this.auto || dt > .25) return; if (G.hold > 0) G.hold -= dt; if (!move) { G.n = G.s = 0; return; } if (G.skip > 0) { G.skip--; return; } G.n++; G.s += dt; if (G.n < 12) return; const a = G.s / G.n, s0 = this.scl; G.n = G.s = 0;
    if (a > t * 1.18 && G.lock !== 1) { if (G.from && a > G.dt * .94) { if (++G.bad > 1) { this.scl = G.top; G.lock = 1; G.hold = 25; G.from = 0; } } else G.bad = 0; if (G.lock !== 1 && this.scl > .6) { if (!G.from) G.top = this.scl; G.from = this.scl; G.dt = a; G.max = Math.min(G.max || 1, this.scl - .03); this.scl = Math.max(.6, this.scl * clamp(Math.sqrt(t / a) * .98, .74, .94)); if (G.hold <= 0) G.hold = 15; } } // ลดแล้วไม่เร็วขึ้น แปลว่าจอถูกจำกัดเฟรม ไม่ใช่วาดช้า จึงคืนความคมเต็ม
    else if (a < t * 1.07) { G.from = 0; if (G.hold <= 0) { G.max = 1; G.lock = 0; } this.scl = Math.max(this.scl, Math.min(G.max || 1, this.scl + .04)); } else if (G.hold <= 0) G.lock = 0;
    if (this.scl !== s0) { G.skip = 3; this.onScl?.(this.scl); }
  }
}
