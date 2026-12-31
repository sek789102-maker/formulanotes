// ตัวช่วยสร้างวัตถุ + รวม geometry ให้วาดน้อยครั้งบนมือถือ
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const lam = (color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });
export const std = (color, roughness, metalness = 0, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });

export function add(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m;
}
export const box = (p, m, w, h, d, x, y, z, rx, ry, rz) => add(p, new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz);
export const cyl = (p, m, r1, r2, h, x, y, z, rx, ry, rz, seg = 14) => add(p, new THREE.CylinderGeometry(r1, r2, h, seg), m, x, y, z, rx, ry, rz);
export function group(p, x = 0, y = 0, z = 0, ry = 0) { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g); return g; }
export function rod(p, m, a, b, r = .03, seg = 7) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const o = cyl(p, m, r, r, d.length(), 0, 0, 0, 0, 0, 0, seg);
  o.position.copy(A).addScaledVector(d, .5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return o;
}
export const lathe = (p, m, pts, x, y, z, seg = 24) => add(p, new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(q[0], q[1])), seg), m, x, y, z);
export function ribbon(p, m, pts, w = .05) {
  const c = new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q))), n = 14, pos = [], idx = [], uv = [];
  for (let i = 0; i <= n; i++) { const q = c.getPoint(i / n); pos.push(q.x - w / 2, q.y, q.z, q.x + w / 2, q.y, q.z + Math.sin(i) * .012); uv.push(0, 0, 0, 0); if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return add(p, g, m);
}
export function truss(p, m, a, b, s = .36) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
  const g = group(p); g.position.copy(A); g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), B.clone().sub(A).normalize());
  const h = s / 2; [[h, h], [h, -h], [-h, h], [-h, -h]].forEach(([y, z]) => rod(g, m, [0, y, z], [len, y, z], .026, 6));
  const n = Math.max(2, Math.round(len / (s * 1.5)));
  for (let i = 0; i < n; i++) {
    const x0 = len * i / n, x1 = len * (i + 1) / n, f = i % 2 ? 1 : -1;
    [h, -h].forEach(k => { rod(g, m, [x0, -h * f, k], [x1, h * f, k], .014, 4); rod(g, m, [x0, k, -h * f], [x1, k, h * f], .014, 4); });
  }
}
export function bake(root, scene, cast) {
  root.updateMatrixWorld(true);
  const by = new Map();
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(o.matrixWorld);
    (by.get(o.material) || by.set(o.material, []).get(o.material)).push(g);
  });
  by.forEach((list, mat) => {
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.castShadow = cast && !mat.transparent; m.receiveShadow = !mat.isMeshBasicMaterial; m.matrixAutoUpdate = false; scene.add(m);
  });
}
