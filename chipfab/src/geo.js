// ตัวช่วยสร้างเรขาคณิต: รวมชิ้นส่วนเป็นก้อนเดียวต่อวัสดุ เพื่อลดจำนวน draw call บนมือถือ
import * as T from 'three';
const _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3(1, 1, 1), _c = new T.Color(), _v = new T.Vector3();

// กล่องลบมุม 44 สามเหลี่ยม ขอบรับแสงสวยโดยใช้จุดยอดแค่ 24 จุด
export function chamfer(w, h, d, b = 0.05) {
  const H = [w / 2, h / 2, d / 2]; b = Math.min(b, H[0] * .9, H[1] * .9, H[2] * .9);
  const pos = [], nor = [], idx = [], sg = i => [(i & 1) ? 1 : -1, (i & 2) ? 1 : -1, (i & 4) ? 1 : -1];
  for (let c = 0; c < 8; c++) { const s = sg(c); for (let a = 0; a < 3; a++) { for (let k = 0; k < 3; k++) { pos.push(s[k] * (k === a ? H[k] : H[k] - b)); nor.push(k === a ? s[k] : 0); } } }
  const V = (c, a) => c * 3 + a;
  const tri = (i, j, k) => {
    const g = n => [pos[n * 3], pos[n * 3 + 1], pos[n * 3 + 2]], A = g(i), B = g(j), C = g(k);
    const u = B.map((x, n) => x - A[n]), v = C.map((x, n) => x - A[n]);
    const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const d = cr[0] * (A[0] + B[0] + C[0]) + cr[1] * (A[1] + B[1] + C[1]) + cr[2] * (A[2] + B[2] + C[2]);
    d > 0 ? idx.push(i, j, k) : idx.push(i, k, j);
  };
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  for (let a = 0; a < 3; a++) {
    const u = 1 << ((a + 1) % 3), v = 1 << ((a + 2) % 3), A = 1 << a;
    for (const s of [0, A]) quad(V(s, a), V(s | u, a), V(s | u | v, a), V(s | v, a));
    const a1 = (a + 1) % 3, a2 = (a + 2) % 3;                       // ขอบที่ขนานแกน a
    for (const su of [0, u]) for (const sv of [0, v]) { const c = su | sv; quad(V(c, a1), V(c | A, a1), V(c | A, a2), V(c, a2)); }
  }
  for (let c = 0; c < 8; c++) tri(V(c, 0), V(c, 1), V(c, 2));
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

const cache = new Map();
const memo = (k, f) => { let g = cache.get(k); if (!g) cache.set(k, g = f()); return g; };

export class Builder {
  constructor() { this.b = {}; this.o = new T.Matrix4(); this.st = []; }
  push(x, y, z, rx = 0, ry = 0, rz = 0) { this.st.push(this.o.clone()); this.o.multiply(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(1, 1, 1))); return this; }
  pop() { this.o = this.st.pop(); return this; }
  add(geo, mat, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const t = this.b[mat] ||= { p: [], n: [], c: [], i: [], u: [] }, base = t.p.length / 3;
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s).premultiply(this.o);
    const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv; _c.set(color);
    for (let k = 0; k < P.count; k++) {
      _v.fromBufferAttribute(P, k).applyMatrix4(_m); t.p.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(N, k).transformDirection(_m); t.n.push(_v.x, _v.y, _v.z);
      t.c.push(_c.r, _c.g, _c.b); t.u.push(U ? U.getX(k) : 0, U ? U.getY(k) : 0);
    }
    if (geo.index) for (let k = 0; k < geo.index.count; k++) t.i.push(base + geo.index.getX(k)); else for (let k = 0; k < P.count; k++) t.i.push(base + k);
    return this;
  }
  box(w, h, d, x, y, z, color, mat = 'paint', bev = 0.05, rx, ry, rz) { return this.add(memo(`b${w},${h},${d},${bev}`, () => chamfer(w, h, d, bev)), mat, color, x, y, z, rx, ry, rz); }
  cyl(rt, rb, h, x, y, z, color, mat = 'paint', seg = 20, rx, ry, rz) { return this.add(memo(`c${rt},${rb},${h},${seg}`, () => new T.CylinderGeometry(rt, rb, h, seg)), mat, color, x, y, z, rx, ry, rz); }
  ring(R, r, x, y, z, color, mat = 'metal', rx = Math.PI / 2, ry, rz, arc = Math.PI * 2) { return this.add(memo(`t${R},${r},${arc}`, () => new T.TorusGeometry(R, r, 8, 24, arc)), mat, color, x, y, z, rx, ry, rz); }
  dome(R, x, y, z, color, mat = 'metal', a = Math.PI / 2, rx, ry, rz) { return this.add(memo(`d${R},${a}`, () => new T.SphereGeometry(R, 22, 10, 0, Math.PI * 2, 0, a)), mat, color, x, y, z, rx, ry, rz); }
  quad(w, h, x, y, z, color, mat, rx, ry, rz) { return this.add(memo(`q${w},${h}`, () => new T.PlaneGeometry(w, h)), mat, color, x, y, z, rx, ry, rz); }
  pipe(pts, r, color, mat = 'metal') {
    const c = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p)), false, 'catmullrom', 0.12);
    return this.add(new T.TubeGeometry(c, pts.length * 5, r, 7), mat, color);
  }
  build() { return this.b; }
}
export function toGeometry(t) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(t.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(t.n, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(t.c, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(t.u, 2));
  g.setIndex(t.p.length / 3 > 65535 ? new T.Uint32BufferAttribute(t.i, 1) : new T.Uint16BufferAttribute(t.i, 1)); return g;
}
export function appendAt(dst, src, x, y, z) {
  for (const k in src) {
    const s = src[k], t = dst[k] ||= { p: [], n: [], c: [], i: [], u: [] }, base = t.p.length / 3;
    for (let i = 0; i < s.p.length; i += 3) t.p.push(s.p[i] + x, s.p[i + 1] + y, s.p[i + 2] + z);
    for (const v of s.n) t.n.push(v); for (const v of s.c) t.c.push(v); for (const v of s.u) t.u.push(v); for (const v of s.i) t.i.push(v + base);
  }
}

// ชิ้นส่วนเคลื่อนไหวทั้งหมดของเกม ใช้ InstancedMesh ร่วมกัน
export class Dyn {
  constructor(scene, geos, mats) { this.scene = scene; this.geos = geos; this.mats = mats; this.k = {}; this.d = new T.Object3D(); this.col = new T.Color(); }
  make(geo, mat, color = 0xffffff, o = {}) {
    const key = geo + '|' + mat, b = this.k[key] ||= { geo, mat, list: [], cap: 0, mesh: null };
    this.col.set(color); const h = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, r: this.col.r, g: this.col.g, b: this.col.b, i: 1, on: true, key, ...o };
    b.list.push(h); return h;
  }
  free(h) { const l = this.k[h.key].list, i = l.indexOf(h); if (i >= 0) { l[i] = l[l.length - 1]; l.pop(); } }
  flush(cam) {
    const d = this.d;
    for (const key in this.k) {
      const b = this.k[key];
      if (b.cap < b.list.length) {
        if (b.mesh) { this.scene.remove(b.mesh); b.mesh.dispose(); }
        b.cap = Math.ceil(b.list.length * 1.5) + 4; const m = b.mesh = new T.InstancedMesh(this.geos[b.geo], this.mats[b.mat], b.cap);
        m.frustumCulled = false; m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.setColorAt(0, this.col); m.instanceColor.setUsage(T.DynamicDrawUsage); m.renderOrder = b.mat === 'add' || b.mat === 'halo' ? 5 : b.mat === 'smoke' ? 6 : 0; this.scene.add(m);
      }
      const M = b.mesh; if (!M) continue; let n = 0; const C = M.instanceColor.array;
      for (const h of b.list) {
        if (!h.on) continue; d.position.set(h.x, h.y, h.z);
        if (b.geo === 'flare') d.quaternion.copy(cam.quaternion); else if (h.quat) d.quaternion.copy(h.quat); else d.rotation.set(h.rx, h.ry, h.rz);
        d.scale.set(h.sx, h.sy, h.sz); d.updateMatrix(); d.matrix.toArray(M.instanceMatrix.array, n * 16);
        C[n * 3] = h.r * h.i; C[n * 3 + 1] = h.g * h.i; C[n * 3 + 2] = h.b * h.i; n++;
      }
      M.count = n; M.visible = n > 0; M.instanceMatrix.needsUpdate = true; M.instanceColor.needsUpdate = true;
    }
  }
}
const _a = new T.Vector3(), _b = new T.Vector3(), UP = new T.Vector3(0, 1, 0);
// วางทรงกระบอกหน่วยเดียวให้เป็นลำแสงจาก a ไป b
export function beam(h, ax, ay, az, bx, by, bz, w) {
  _a.set(ax, ay, az); _b.set(bx, by, bz); h.x = (ax + bx) / 2; h.y = (ay + by) / 2; h.z = (az + bz) / 2; h.sy = _a.distanceTo(_b); h.sx = h.sz = w;
  h.quat ||= new T.Quaternion(); h.quat.setFromUnitVectors(UP, _b.sub(_a).normalize());
}
