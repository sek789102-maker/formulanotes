import * as THREE from 'three';
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const TAU = Math.PI * 2;
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export function rndDir(v, up = false) { const z = up ? Math.random() : rnd(-1, 1), a = rnd(TAU), r = Math.sqrt(1 - z * z); return v.set(r * Math.cos(a), z, r * Math.sin(a)); }
export function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const TY = { f4: Float32Array, u1: Uint8Array, i1: Int8Array, u2: Uint16Array, u4: Uint32Array, i2: Int16Array };
/** อ่านไฟล์ .bin ที่ tools/meshbin.py เขียน -> { extra, geo: {ชื่อ: BufferGeometry} } */
export async function loadBin(url) {
  const b = await (await fetch(url)).arrayBuffer(), n = new DataView(b).getUint32(4, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))), o = 8 + n, geo = {};
  for (const m of h.meshes) {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(m.attrs)) {
      const arr = new TY[a.t](b, o + a.o, a.n);
      if (k === 'index') g.setIndex(new THREE.BufferAttribute(arr, 1)); else g.setAttribute(k, new THREE.BufferAttribute(arr, a.c, a.norm));
    }
    geo[m.name] = g;
  }
  return { extra: h.extra, geo };
}
const tl = new THREE.TextureLoader();
export function loadTex(url, { srgb = false, repeat = false, aniso = 4, mips = true, flipY = false } = {}) {
  return new Promise((ok, no) => tl.load(url, t => {
    t.flipY = flipY; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso; t.generateMipmaps = mips; if (!mips) t.minFilter = THREE.LinearFilter; t.needsUpdate = true; ok(t);
  }, undefined, () => no(new Error('โหลดไม่ได้: ' + url))));
}
