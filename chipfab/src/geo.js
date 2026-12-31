// เรขาคณิต: สร้างโมเดลจากชิ้นส่วน รวมเป็นก้อนเดียว พร้อมค่าวัสดุและแสงที่อบไว้ต่อจุดยอด
import * as T from 'three';
const _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3(1, 1, 1), _c = new T.Color(), _v = new T.Vector3(), _n = new T.Vector3();

// วัสดุ: [โลหะ, ความหยาบ, เรืองแสง, ชั้นลายพื้นผิว]
export const LAY = { paint: 0, brush: 1, conc: 2, tile: 3, panel: 4, asph: 5, grass: 6, noise: 7, facade: 8 };
// ขนาดลายของแต่ละชั้น (คูณไว้ในพิกัดลายตั้งแต่ตอนสร้าง จะได้ไม่ต้องคิดซ้ำทุกจุดยอด)
export const LSC = [1.4, 1, .22, .833, .833, .5, .35, .1, .0385];
export const MATS = {
  paint: [0, .36, 0, 0], gloss: [0, .14, 0, 0], matte: [0, .82, 0, 0], metal: [1, .45, 0, 1], dark: [1, .5, 0, 1], chrome: [1, .16, 0, 7], mirror: [1, .04, 0, 7], wall: [0, .5, 0, 4], conc: [0, .74, 0, 2],
  asph: [0, .9, 0, 5], grass: [0, 1, 0, 6], tile: [0, .3, 0, 3], glow: [0, 1, 1, 7], facade: [0, .35, 0, 8], plain: [0, .6, 0, 7],
};

// กล่องลบมุม 44 สามเหลี่ยม ใช้จุดยอดร่วม 24 จุด ขอบจึงรับแสงนุ่ม
export function chamfer(w, h, d, b = 0.05) {
  const H = [w / 2, h / 2, d / 2]; b = Math.min(b, H[0] * .9, H[1] * .9, H[2] * .9);
  const pos = [], nor = [], idx = [], sg = i => [(i & 1) ? 1 : -1, (i & 2) ? 1 : -1, (i & 4) ? 1 : -1];
  for (let c = 0; c < 8; c++) { const s = sg(c); for (let a = 0; a < 3; a++) for (let k = 0; k < 3; k++) { pos.push(s[k] * (k === a ? H[k] : H[k] - b)); nor.push(k === a ? s[k] : 0); } }
  const V = (c, a) => c * 3 + a, tri = (i, j, k) => {
    const g = n => [pos[n * 3], pos[n * 3 + 1], pos[n * 3 + 2]], A = g(i), B = g(j), C = g(k), u = B.map((x, n) => x - A[n]), v = C.map((x, n) => x - A[n]), cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    cr[0] * (A[0] + B[0] + C[0]) + cr[1] * (A[1] + B[1] + C[1]) + cr[2] * (A[2] + B[2] + C[2]) > 0 ? idx.push(i, j, k) : idx.push(i, k, j);
  }, quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  for (let a = 0; a < 3; a++) {
    const u = 1 << ((a + 1) % 3), v = 1 << ((a + 2) % 3), A = 1 << a; for (const s of [0, A]) quad(V(s, a), V(s | u, a), V(s | u | v, a), V(s | v, a));
    const a1 = (a + 1) % 3, a2 = (a + 2) % 3; for (const su of [0, u]) for (const sv of [0, v]) { const c = su | sv; quad(V(c, a1), V(c | A, a1), V(c | A, a2), V(c, a2)); }
  }
  for (let c = 0; c < 8; c++) tri(V(c, 0), V(c, 1), V(c, 2));
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
const cache = new Map(), memo = (k, f) => { let g = cache.get(k); if (!g) cache.set(k, g = f()); return g; };
const group = () => ({ p: [], n: [], c: [], m: [], u: [], b: [], i: [[], [], []] });

export class Builder {
  constructor() { this.b = {}; this.o = new T.Matrix4(); this.st = []; this.tint = 0; this.flat = 0; }
  push(x, y, z, rx = 0, ry = 0, rz = 0) { this.st.push(this.o.clone()); this.o.multiply(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(1, 1, 1))); return this; }
  pop() { this.o = this.st.pop(); return this; }
  add(geo, mat, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const G = mat === 'glass' ? 'g' : 'o', t = this.b[G] ||= group(), base = t.p.length / 3, M = MATS[mat] || MATS.plain, P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, us = geo.userData.us;
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s).premultiply(this.o); _c.set(color); let r = 0; const uo = base * .37 % 1;
    for (let k = 0; k < P.count; k++) {
      _v.fromBufferAttribute(P, k); _n.fromBufferAttribute(N, k); r = Math.max(r, _v.length()); const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
      if (us && ay < .9) t.u.push(U.getX(k) * us[0] + uo, U.getY(k) * us[1]); else if (ay >= ax && ay >= az) t.u.push(_v.x + uo, _v.z + uo); else if (ax > az) t.u.push(_v.z + uo, _v.y + uo); else t.u.push(_v.x + uo, _v.y + uo);
      _v.applyMatrix4(_m); t.p.push(_v.x, _v.y, _v.z); _n.transformDirection(_m); t.n.push(_n.x, _n.y, _n.z);
      t.c.push(_c.r, _c.g, _c.b); t.m.push(M[0] * 255, M[1] * 255, M[2] * 255, M[3]); t.b.push(255, 0, this.tint * 255, this.flat * 255);
    }
    const L = t.i[G === 'g' || r > .4213 ? 0 : r > .1707 ? 1 : 2]; if (geo.index) for (let k = 0; k < geo.index.count; k++) L.push(base + geo.index.getX(k)); else for (let k = 0; k < P.count; k++) L.push(base + k);
    return this;
  }
  box(w, h, d, x, y, z, color, mat = 'paint', bev = 0.04, rx, ry, rz) { return this.add(memo(`b${w},${h},${d},${bev}`, () => chamfer(w, h, d, bev)), mat, color, x, y, z, rx, ry, rz); }
  cyl(rt, rb, h, x, y, z, color, mat = 'paint', seg = 22, rx, ry, rz) { return this.add(memo(`c${rt},${rb},${h},${seg}`, () => { const g = new T.CylinderGeometry(rt, rb, h, seg); g.userData.us = [Math.max(rt, rb) * 6.28, h]; return g; }), mat, color, x, y, z, rx, ry, rz); }
  tube(R, h, x, y, z, color, mat = 'glass', seg = 26, a0 = 0, a1 = Math.PI * 2) { return this.add(memo(`o${R},${h},${seg},${a0},${a1}`, () => { const g = new T.CylinderGeometry(R, R, h, seg, 1, true, a0, a1); g.userData.us = [R * 6.28, h]; return g; }), mat, color, x, y, z); }
  ring(R, r, x, y, z, color, mat = 'metal', rx = Math.PI / 2, ry, rz, arc = Math.PI * 2) { return this.add(memo(`t${R},${r},${arc}`, () => new T.TorusGeometry(R, r, 8, R > .6 ? 34 : 22, arc)), mat, color, x, y, z, rx, ry, rz); }
  dome(R, x, y, z, color, mat = 'metal', a = Math.PI / 2, rx, ry, rz) { return this.add(memo(`d${R},${a}`, () => new T.SphereGeometry(R, 28, 12, 0, Math.PI * 2, 0, a)), mat, color, x, y, z, rx, ry, rz); }
  lathe(pts, x, y, z, color, mat = 'metal', seg = 30, rx, ry, rz) { return this.add(memo('l' + pts + seg, () => { const g = new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), seg); return g; }), mat, color, x, y, z, rx, ry, rz); }
  quad(w, h, x, y, z, color, mat, rx, ry, rz) { return this.add(memo(`q${w},${h}`, () => new T.PlaneGeometry(w, h)), mat, color, x, y, z, rx, ry, rz); }
  pipe(pts, r, color, mat = 'metal', seg = 5) { const c = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p)), false, 'catmullrom', 0.1); const g = new T.TubeGeometry(c, pts.length * seg, r, r > .1 ? 12 : 8); g.userData.us = [c.getLength(), r * 6.28]; return this.add(g, mat, color); }
  bolts(R, n, x, y, z, r = .03, color = 0x59636a, plane = 'y') { for (let i = 0; i < n; i++) { const a = i / n * 6.283, c = Math.cos(a) * R, s = Math.sin(a) * R; plane === 'y' ? this.cyl(r, r, r * 1.2, x + c, y, z + s, color, 'metal', 6) : this.cyl(r, r, r * 1.2, x + c, y + s, z, color, 'metal', 6, Math.PI / 2); } return this; }
  // สติกเกอร์จากแผ่นรวมลาย: ป้าย ช่องลม จอ รอยต่อแผง
  decal(key, w, h, x, y, z, rx = 0, ry = 0, rz = 0, em = 0, color = 0xffffff) {
    const t = this.b.d ||= { p: [], n: [], c: [], k: [], e: [], i: [] }, base = t.p.length / 3; _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s).premultiply(this.o); _c.set(color);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { _v.set(a * w / 2, b * h / 2, 0).applyMatrix4(_m); _n.set(0, 0, 1).transformDirection(_m); t.p.push(_v.x, _v.y, _v.z); t.n.push(_n.x, _n.y, _n.z); t.c.push(_c.r, _c.g, _c.b); t.e.push(em); }
    t.k.push(key); t.i.push(base, base + 1, base + 2, base, base + 2, base + 3); return this;
  }
  thin(f) { this.flat = 1; f(this); this.flat = 0; return this; } // ชิ้นที่ไม่ต้องซอยผิว
  build(L = .75) { if (this.b.o && L) tess(this.b.o, L); return this.b; }
}

// ซอยผิวใหญ่ให้ละเอียดพอจะเก็บแสงเงาต่อจุดยอด (แบ่งครึ่งขอบที่ยาวเกิน จึงไม่มีรอยแยก)
export function tess(t, L) {
  const len = (a, b) => (t.p[a * 3] - t.p[b * 3]) ** 2 + (t.p[a * 3 + 1] - t.p[b * 3 + 1]) ** 2 + (t.p[a * 3 + 2] - t.p[b * 3 + 2]) ** 2, L2 = L * L + 1.7e-4;
  for (let q = 0; q < 2; q++) for (let pass = 0; pass < 9; pass++) {
    const I = t.i[q], O = [], mid = new Map(); let any = false; const md = (a, b) => { const k = a < b ? a * 4194304 + b : b * 4194304 + a; let m = mid.get(k); if (m === undefined) { m = t.p.length / 3; mid.set(k, m); for (const [A, s] of [[t.p, 3], [t.c, 3], [t.m, 4], [t.u, 2], [t.b, 4]]) for (let j = 0; j < s; j++) A.push((A[a * s + j] + A[b * s + j]) / 2); const n = [0, 1, 2].map(j => t.n[a * 3 + j] + t.n[b * 3 + j]), l = Math.hypot(...n) || 1; t.n.push(n[0] / l, n[1] / l, n[2] / l); } return m; };
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i], b = I[i + 1], c = I[i + 2]; if (t.m[a * 4 + 2] > 200 || t.b[a * 4 + 3] > 200) { O.push(a, b, c); continue; } const ab = len(a, b) > L2, bc = len(b, c) > L2, ca = len(c, a) > L2;
      if (!ab && !bc && !ca) { O.push(a, b, c); continue; } any = true; const x = ab && md(a, b), y = bc && md(b, c), z = ca && md(c, a);
      if (ab && bc && ca) O.push(a, x, z, x, b, y, z, y, c, x, y, z); else if (ab && bc) O.push(x, b, y, a, x, y, a, y, c); else if (bc && ca) O.push(y, c, z, a, b, y, a, y, z); else if (ca && ab) O.push(z, a, x, z, x, b, z, b, c); else if (ab) O.push(a, x, c, x, b, c); else if (bc) O.push(a, b, y, a, y, c); else O.push(a, b, z, z, b, c);
    }
    t.i[q] = O; if (!any) break;
  }
}
export function merge(list) { // list: [{t, x, y, z}] -> ก้อนเดียว เรียงชิ้นใหญ่ก่อน
  let nv = 0, ni = 0; for (const { t } of list) { nv += t.p.length / 3; ni += t.i[0].length + t.i[1].length + t.i[2].length; }
  const p = new Float32Array(nv * 3), n = new Int8Array(nv * 4), c = new Uint8Array(nv * 4), m = new Uint8Array(nv * 4), u = new Float32Array(nv * 2), b = new Uint8Array(nv * 4), I = new Uint32Array(ni); let o = 0; const bs = [];
  for (const { t, x = 0, y = 0, z = 0 } of list) { const k = t.p.length / 3; bs.push(o); for (let i = 0; i < k; i++) { const j = o + i; p[j * 3] = t.p[i * 3] + x; p[j * 3 + 1] = t.p[i * 3 + 1] + y; p[j * 3 + 2] = t.p[i * 3 + 2] + z; for (let q = 0; q < 3; q++) { n[j * 4 + q] = Math.round(t.n[i * 3 + q] * 127); c[j * 4 + q] = Math.round(Math.sqrt(t.c[i * 3 + q]) * 255); } const ls = LSC[t.m[i * 4 + 3]]; u[j * 2] = t.u[i * 2] * ls; u[j * 2 + 1] = t.u[i * 2 + 1] * ls; for (let q = 0; q < 4; q++) { m[j * 4 + q] = t.m[i * 4 + q]; b[j * 4 + q] = t.b[i * 4 + q]; } } o += k; }
  let w = 0; for (let q = 0; q < 3; q++) { list.forEach(({ t }, li) => { const s = t.i[q], a = bs[li]; for (let i = 0; i < s.length; i++) I[w++] = s[i] + a; }); }
  const g = new T.BufferGeometry(), A = (k, a, s, nz) => g.setAttribute(k, new T.BufferAttribute(a, s, nz)); A('position', p, 3); A('normal', n, 4, true); A('color', c, 4, true); A('aM', m, 4, false); A('uv', u, 2); A('aB', b, 4, true); g.setIndex(new T.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
}
export function mergeDecals(list, uvOf) {
  const P = [], N = [], C = [], U = [], E = [], I = []; for (const { t, x = 0, y = 0, z = 0 } of list) { if (!t) continue; const b = P.length / 3; for (let i = 0; i < t.p.length; i += 3) P.push(t.p[i] + x, t.p[i + 1] + y, t.p[i + 2] + z); N.push(...t.n); C.push(...t.c); E.push(...t.e); for (const k of t.k) { const r = uvOf(k); U.push(r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]); } for (const i of t.i) I.push(i + b); }
  if (!P.length) return null; const g = new T.BufferGeometry(), A = (k, a, s) => g.setAttribute(k, new T.Float32BufferAttribute(a, s)); A('position', P, 3); A('normal', N, 3); A('color', C, 3); A('uv', U, 2); A('aE', E, 1); g.setIndex(I); g.computeBoundingSphere(); return g;
}
export const toGeometry = b => merge([{ t: b.build(0).o }]);

const V = new Float32Array(10), W3 = new Float32Array(3), up = (at, n) => { at.clearUpdateRanges(); at.addUpdateRange(0, n); at.needsUpdate = true; };
// ชิ้นส่วนเคลื่อนไหวทั้งเกม ใช้ InstancedMesh ร่วมกัน อัปโหลดเฉพาะที่มองเห็น
export class Dyn {
  constructor(scene, geos, mats) { this.scene = scene; this.geos = geos; this.mats = mats; this.k = {}; this.d = new T.Object3D(); this.col = new T.Color(); }
  make(geo, mat, color = 0xffffff, o = {}) {
    const key = geo + '|' + mat, b = this.k[key] ||= { geo, mat, list: [], cap: 0, mesh: null }; this.col.set(color);
    const h = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, r: this.col.r, g: this.col.g, b: this.col.b, i: 1, on: true, vis: true, tile: 0, key, ...o }; b.list.push(h); return h;
  }
  free(h) { const l = this.k[h.key].list, i = l.indexOf(h); if (i >= 0) { l[i] = l[l.length - 1]; l.pop(); } }
  // pick(รัศมี, x, y, z, ขนาด, ค่าผิดพลาดแต่ละระดับ) คืนระดับที่ควรใช้ หรือ -1 เมื่ออยู่นอกจอ
  flush(pick) {
    const d = this.d;
    for (const key in this.k) {
      const b = this.k[key], g0 = this.geos[b.geo], L = g0.userData.lod || [g0], E = g0.userData.err, R = g0.userData.rad, mt = this.mats[b.mat], add = mt.userData.add; b.ms ||= L.map(() => null);
      if (b.cap < b.list.length) { b.cap = Math.ceil(b.list.length * 1.5) + 4; b.ms = b.ms.map(m => { if (m) { this.scene.remove(m); m.dispose(); } return null; }); }
      const N = b.n ||= L.map(() => 0), DM = b.dm ||= L.map(() => 0), DC = b.dc ||= L.map(() => 0); N.fill(0); DM.fill(0); DC.fill(0);
      for (const h of b.list) {
        if (!h.on || !h.vis || add && h.i < .012) continue; let l = 0; if (E) { l = pick(R, h.x, h.y, h.z, Math.max(Math.abs(h.sx), Math.abs(h.sy), Math.abs(h.sz)), E); if (l < 0) continue; }
        let M = b.ms[l]; if (!M) { M = b.ms[l] = new T.InstancedMesh(L[l], mt, b.cap); M.matrixAutoUpdate = M.frustumCulled = false; M.instanceMatrix.setUsage(T.DynamicDrawUsage); M.setColorAt(0, this.col); M.instanceColor.setUsage(T.DynamicDrawUsage); M.renderOrder = mt.userData.order || 0; this.scene.add(M); }
        const n = N[l]++, o = n * 16, C = M.instanceColor.array, A = M.instanceMatrix.array;
        const Q = h.q ||= new Float32Array(26); // [0-9] ค่าที่ใช้คำนวณครั้งก่อน [10-25] เมทริกซ์ที่ได้ ของที่ไม่ขยับจึงไม่ต้องคิดซ้ำ
        if (b.geo === 'ribbon') { Q[10] = h.ax; Q[11] = h.ay; Q[12] = h.az; Q[13] = h.w0; Q[14] = h.bx; Q[15] = h.by; Q[16] = h.bz; Q[17] = h.w1; Q[25] = 1; }
        else if (b.geo === 'flare') { Q[10] = h.sx; Q[15] = h.sy; Q[22] = h.x; Q[23] = h.y; Q[24] = h.z; Q[13] = h.tile; Q[25] = 1; }
        else { V[0] = h.x; V[1] = h.y; V[2] = h.z; V[3] = h.rx; V[4] = h.ry; V[5] = h.rz; V[6] = h.sx; V[7] = h.sy; V[8] = h.sz; V[9] = h.tile + 1; let k = 0; while (k < 10 && V[k] === Q[k]) k++; if (k < 10) { Q.set(V); d.position.set(h.x, h.y, h.z); d.rotation.set(h.rx, h.ry, h.rz); d.scale.set(h.sx, h.sy, h.sz); d.updateMatrix(); d.matrix.toArray(Q, 10); Q[13] = h.tile; } }
        for (let k = 0; k < 16; k++) if (A[o + k] !== Q[k + 10]) { A[o + k] = Q[k + 10]; DM[l] = 1; }
        W3[0] = h.r * h.i; W3[1] = h.g * h.i; W3[2] = h.b * h.i; for (let k = 0, c = n * 3; k < 3; k++) if (C[c + k] !== W3[k]) { C[c + k] = W3[k]; DC[l] = 1; }
      }
      b.ms.forEach((M, l) => { if (!M) return; const n = N[l]; M.count = n; M.visible = n > 0; if (!n) return; if (DM[l]) up(M.instanceMatrix, n * 16); if (DC[l]) up(M.instanceColor, n * 3); });
    }
  }
}
// ลำแสงจาก a ไป b กว้าง w0 -> w1
export function beam(h, ax, ay, az, bx, by, bz, w0, w1 = w0) { h.ax = ax; h.ay = ay; h.az = az; h.bx = bx; h.by = by; h.bz = bz; h.w0 = w0; h.w1 = w1; }
