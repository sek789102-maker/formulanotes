// จัดวงโปงลางบนเวทีด้วยโมเดล GLB
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { colliders, TOP } from './world.js';
import { lam, box, cyl } from './kit.js';
import * as A from './audio.js';

const K = .5, V = (x, y, z) => new THREE.Vector3(x, y, z);
export const BAND_Z = -24.2, RISER = .4;

// รวมชิ้นที่ไม่ขยับในเครื่องดนตรีเดียวกัน แยกเฉพาะลูกโปงลาง
function assemble(src, only) {
  const g = new THREE.Group(), by = new Map(), bars = []; src.updateMatrixWorld(true);
  src.traverse(o => {
    if (!o.isMesh || (only && !only(o))) return;
    if (/^Bar_/.test(o.name)) { const m = new THREE.Mesh(o.geometry, o.material); o.matrixWorld.decompose(m.position, m.quaternion, m.scale); m.castShadow = m.receiveShadow = true; m.userData.bar = +o.name.slice(4) - 1; g.add(m); bars[m.userData.bar] = { m, p: m.position.clone(), v: 0 }; return; }
    const q = o.geometry.clone().applyMatrix4(o.matrixWorld); (by.get(o.material) || by.set(o.material, []).get(o.material)).push(q);
  });
  by.forEach((l, mat) => { const m = new THREE.Mesh(l.length > 1 ? mergeGeometries(l) : l[0], mat); m.castShadow = m.receiveShadow = true; g.add(m); });
  return { g, bars };
}

export function buildBand(scene, models) {
  const items = [], keyed = [];
  const put = (name, kind, x, z, ry, { y = TOP, s = K, r = .7, src = models[name], only, h = 2 } = {}) => {
    const { g, bars } = assemble(src, only); g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(s); scene.add(g); g.updateMatrixWorld(true);
    const it = { name, kind, g, bars, s, x, z, v: 0, n: 0 }; g.traverse(o => { o.userData.item = it; }); items.push(it);
    if (r) colliders.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, top: y + h });
    if (bars.length) { // แกนของแผงลูก ใช้จัดกล้องตี
      const a = g.localToWorld(bars[0].p.clone()), b = g.localToWorld(bars[bars.length - 1].p.clone()), right = b.clone().sub(a), side = V(1, 0, 0).applyQuaternion(g.quaternion);
      const n = right.clone().normalize().cross(side).normalize(); if (n.y < 0) n.negate();
      it.view = { c: a.clone().add(b).multiplyScalar(.5), n, right: right.clone().normalize(), w: right.length() }; keyed.push(it);
    }
    return it;
  };
  const F = Math.PI; // หน้าเครื่องหันหาคนดู
  // แถวหน้า
  put('PongLang', 'pong', -3.7, -18.6, F - .5); put('PongLang', 'pong', 3.7, -18.6, F + .5); put('SteelPongLang', 'steel', 0, -19.8, F);
  put('Phin', 'phin', -7.3, -18.6, F - .15, { r: .4 }); put('Phin', 'phin', -9.2, -19.2, F - .25, { r: .4 });
  // เบสพิณไม่มีขามาในไฟล์ จึงใช้ขาตั้งจากโมเดลพิณ
  { const box3 = (o, n) => { const b = new THREE.Box3(); o.updateMatrixWorld(true); o.traverse(q => { if (q.isMesh && n(q.name)) b.expandByObject(q); }); return b; };
    const pb = box3(models.Phin, n => n === 'Body'), bb = box3(models.PhinBass, n => n === 'Body'), w = new THREE.Group(), b = models.PhinBass.clone(true), k = .86; b.scale.setScalar(k); b.position.set((pb.min.x + pb.max.x) / 2 - (bb.min.x + bb.max.x) / 2 * k, pb.min.y - bb.min.y * k + .04, (pb.min.z + pb.max.z) / 2 - (bb.min.z + bb.max.z) / 2 * k);
    // เอนตามขาตั้งเหมือนพิณ
    const st = models.Phin.getObjectByName('Stand').clone(); w.add(b, st); put('PhinBass', 'bass', -11.1, -20.2, F - .35, { src: w, r: .4 }); }
  put('Wot', 'wot', 7.6, -18.8, F + .2, { r: .6 });
  // ยกพื้นแถวหลัง
  const deck = lam('#24262e'), edge = new THREE.MeshBasicMaterial({ color: '#ffcf57', toneMapped: false }), cloth = lam('#1459b0'), gold = lam('#f0c04a');
  const b = box(scene, deck, 12.4, RISER, 4.2, 0, TOP + RISER / 2, BAND_Z); b.receiveShadow = true; box(scene, edge, 12.44, .04, .04, 0, TOP + RISER - .03, BAND_Z + 2.12); [-1, 1].forEach(s => box(scene, edge, .04, .04, 4.2, s * 6.22, TOP + RISER - .03, BAND_Z));
  colliders.push({ x0: -6.2, x1: 6.2, z0: BAND_Z - 2.1, z1: BAND_Z + 2.1, top: TOP + RISER });
  const R = TOP + RISER; put('KlongHang', 'klong', -2.9, BAND_Z + .3, F, { y: R, r: 1.25, h: 1.6 }); put('Rammana', 'ram', 2.1, BAND_Z, F, { y: R, r: .5, h: 1.4 });
  // โต๊ะเครื่องกำกับจังหวะ
  { const x = 4.75, z = BAND_Z + .2; [[2.5, .78, .95, .39, cloth], [2.6, .05, 1.05, .8, cloth]].forEach(([w, h, d, y, m]) => { const o = box(scene, m, w, h, d, x, R + y, z); o.castShadow = o.receiveShadow = true; }); box(scene, gold, 2.52, .07, .97, x, R + .7, z); box(scene, gold, 2.52, .05, .97, x, R + .07, z);
    for (let i = 0; i < 7; i++) box(scene, gold, .22, .22, .02, x - 1.02 + i * .34, R + .38, z + .475, 0, 0, Math.PI / 4);
    colliders.push({ x0: x - 1.3, x1: x + 1.3, z0: z - .55, z1: z + .55, top: R + .85 });
    const lift = n => { const q = new THREE.Box3().setFromObject(models[n]); return -q.min.y; }; const t = R + .826;
    put('ChapYai', 'yai', x - .55, z, F, { y: t + lift('ChapYai') * .4, s: .4, r: 0 }); put('ChapLek', 'lek', x + .42, z + .05, F, { y: t + lift('ChapLek') * .5, s: .5, r: 0 }); put('Ching', 'ching', x + .98, z + .1, F, { y: t + lift('Ching') * .5, s: .5, r: 0 }); }

  const skins = [-1.9, -.66, .66, 1.9];
  const strike = (it, i, v = 1) => { it.bars[i].v = v; it.kind === 'steel' ? A.steel(i, v) : A.bar(i, v); };
  const play = (it, hit) => {
    it.v = 1; const k = it.n++;
    if (it.bars.length) { const i = hit.object.userData.bar ?? [5, 6, 8, 10][k % 4]; it.v = 0; strike(it, i); }
    else if (it.kind === 'klong') { const x = it.g.worldToLocal(hit.point.clone()).x; let j = 0; skins.forEach((s, q) => { if (Math.abs(s - x) < Math.abs(skins[j] - x)) j = q; }); A.drum(4 - j, 1.1); }
    else if (it.kind === 'ram') A.drum(0, 1.2);
    else if (it.kind === 'phin') [0, 1, 2, 3].forEach(q => A.phin([5, 6, 7, 8, 9, 8, 7][(k + q) % 7], 1, A.now() + q * .1));
    else if (it.kind === 'bass') A.bass([0, 3, 1, 2][k % 4], 1.2);
    else if (it.kind === 'wot') [8, 9, 10, 9].forEach((n, q) => A.wot(n - k % 3, 1.2, A.now() + q * .13));
    else if (it.kind === 'yai') A.chap(2, 0, true, 3200, 1.3); else if (it.kind === 'lek') A.chap(1.5, 0, true, 5600, .6); else if (it.kind === 'ching') A.ching(1.2, 0, k % 2 === 0);
  };
  const note = (kind, n) => { if (kind === 'bar') { items[n % 2].bars[n].v = .9; if (n % 3 === 0) items[2].bars[n].v = .5; } else items.forEach(o => { if ((n === 0 && o.kind === 'ram') || (n > 0 && o.kind === 'klong')) o.v = .8; }); };
  const update = dt => items.forEach(it => {
    it.bars.forEach(b => { if (b.v < .004) return; b.v *= Math.exp(-dt * 6); b.m.position.set(b.p.x, b.p.y - Math.sin(b.v * 11) * .07 * b.v, b.p.z + Math.sin(b.v * 13) * .05 * b.v); });
    if (it.v > .004) { it.v *= Math.exp(-dt * 7); it.g.scale.setScalar(it.s * (1 + Math.sin(it.v * 9) * .02 * it.v)); }
  });
  return { items, keyed, play, strike, note, update };
}
