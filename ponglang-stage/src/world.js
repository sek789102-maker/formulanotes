import * as THREE from 'three';
import * as X from './textures.js';
import { rnd } from './textures.js';
import { lam, std, add, box, cyl, group, rod, lathe, ribbon, truss, bake } from './kit.js';

export const TOP = 1.1;            // ความสูงพื้นเวที
export const colliders = [];       // {x0,x1,z0,z1,top}
export const instruments = [];     // {kind, hit, index, pulse}
export const ponglangs = [];
const solid = (x, z, w, d, top) => colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, top });
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function build(scene) {
  const M = {
    white: lam('#f4f1ec', { flatShading: true, side: 2 }), wall: lam('#f1eee9'), black: lam('#121216'), dark: lam('#26262c'),
    alu: std('#c9ccd2', .35, .85), steel: std('#b4bac4', .14, 1), gold: std('#e8b23a', .28, 1), lacquer: std('#0d0c0f', .16, .1),
    leather: std('#17171b', .42, .05), chrome: std('#dfe3e8', .15, 1), carpet: lam('#ffffff', { map: X.carpet() }),
    floor: std('#ffffff', .3, .05, { map: X.stageFloor() }), wood: lam('#ffffff', { map: X.wood() }), frame: lam('#ffffff', { map: X.wood('#5a2a16') }),
    bamboo: lam('#d8b25e'), bamboo2: lam('#b98a3c'), rope: lam('#e9dcc0'), blue: lam('#2b8be8'), blueD: lam('#1459b0'), whiteCloth: lam('#fbfbfd'),
    skirt: lam('#ffffff', { map: X.skirt() }), yellow: lam('#ffd42e', { side: 2 }), green: lam('#3fa34a', { side: 2 }), clay: lam('#8d5136'), red: lam('#b3202f'),
    leaf: lam('#ffffff', { map: X.leafTex(), alphaTest: .4, side: 2 }), petal: lam('#fff4c2', { side: 2 }), drum: lam('#ffffff', { map: X.drumHead() }), bulb: new THREE.MeshBasicMaterial({ color: '#fff3d0' }), spark: new THREE.MeshBasicMaterial({ color: '#ffc93a' }), letter: lam('#f7f3ea', { emissive: '#3a2c14' }),
  };
  const hall = new THREE.Group(), props = new THREE.Group();

  // ───────── ห้องโถงสีขาว ─────────
  add(hall, new THREE.PlaneGeometry(56, 62), M.carpet, 0, 0, 5, -Math.PI / 2);
  // ผนังพับเป็นลอนคลื่นแนวนอนเหมือนในฮอลล์
  const folded = (len, h, bands, x, y, z, ry, amp = .9) => {
    const pos = [], uv = [], n = Math.round(len / 3.5), bh = h / bands;
    const yo = i => (i % 2 ? amp : -amp) * .5;
    for (let j = -1; j <= bands; j++) for (let i = 0; i < n; i++) {
      const x0 = -len / 2 + len * i / n, x1 = -len / 2 + len * (i + 1) / n;
      const c = v => Math.min(h, Math.max(0, v));
      const b0 = c(j * bh + yo(i)), b1 = c(j * bh + yo(i + 1)), t0 = c((j + 1) * bh + yo(i)), t1 = c((j + 1) * bh + yo(i + 1));
      const dz = .46;
      const q = (...p) => { [0, 1, 2, 0, 2, 3].forEach(k => pos.push(...p[k])); for (let k = 0; k < 6; k++) uv.push(0, 0); };
      q([x0, b0, 0], [x1, b1, 0], [x1, t1, dz], [x0, t0, dz]);
      q([x0, t0, dz], [x1, t1, dz], [x1, t1, 0], [x0, t0, 0]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    add(hall, g, M.white, x, y, z, 0, ry);
  };
  folded(46, 13, 8, -26.5, 3, 13, Math.PI / 2); folded(46, 13, 8, 26.5, 3, 13, -Math.PI / 2);
  folded(53, 13, 8, 0, 3, 35.6, Math.PI);
  box(hall, M.wall, .5, 3.1, 46, -26.4, 1.55, 13); box(hall, M.wall, .5, 3.1, 46, 26.4, 1.55, 13); box(hall, M.wall, 53, 3.1, .5, 0, 1.55, 35.5);
  // กรอบเวทีขาว + ช่องเวที
  box(hall, M.wall, 11, 16, .6, -21.5, 8, -10.3); box(hall, M.wall, 11, 16, .6, 21.5, 8, -10.3); box(hall, M.wall, 32, 3.4, .6, 0, 14.3, -10.3);
  folded(32, 12, 9, 0, 0, -24.4, 0, .8); folded(14.2, 12, 9, -16, 0, -17.4, Math.PI / 2, .7); folded(14.2, 12, 9, 16, 0, -17.4, -Math.PI / 2, .7);
  // ประตูทางเข้า
  [-26.1, 26.1].forEach(x => [4, 26].forEach(z => { box(hall, M.dark, .12, 2.7, 2.2, x, 1.35, z); box(hall, M.alu, .16, 1, .05, x, 1.2, z - .12); box(hall, M.alu, .16, 1, .05, x, 1.2, z + .12); box(hall, M.green, .16, .28, .7, x, 2.95, z); }));
  // เพดานดำ โครงเหล็ก ท่อลม
  box(hall, M.black, 56, .3, 50, 0, 16.1, 14.5); box(hall, M.black, 33, .3, 15, 0, 12.1, -17.6);
  for (let i = 0; i < 9; i++) box(hall, M.dark, .28, .5, 46, -24 + i * 6, 15.5, 12.8);
  for (let i = 0; i < 10; i++) box(hall, M.dark, 53, .36, .24, 0, 15.1, -8 + i * 4.8);
  [-15, 15].forEach(x => cyl(hall, M.dark, .55, .55, 45, x, 14.7, 13, Math.PI / 2));
  for (let i = 0; i < 5; i++) box(hall, M.dark, 31, .22, .2, 0, 11.6, -12 - i * 2.8);
  // ดวงโคมเป็นช่อ
  const bulbs = [];
  const cluster = (x, y, z) => {
    cyl(hall, M.dark, .5, .5, .1, x, y + .22, z, 0, 0, 0, 10); rod(hall, M.dark, [x, y, z], [x, y + 1.2, z], .03, 5);
    for (let k = 0; k < 7; k++) { const a = k * Math.PI / 3, r = k < 6 ? .42 : 0; add(hall, new THREE.SphereGeometry(.1, 8, 6), M.bulb, x + Math.cos(a) * r, y + .1, z + Math.sin(a) * r); bulbs.push(x + Math.cos(a) * r, y + .02, z + Math.sin(a) * r); }
  };
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) cluster(-20 + i * 8 + (j % 2 ? 1.2 : -1.2), 14.2, -4.5 + j * 7);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) cluster(-12.5 + i * 5, 11, -13.4 - j * 5.4);

  // ───────── เวที ─────────
  box(props, M.blueD, 26, TOP - .06, 13, 0, (TOP - .06) / 2, -15.5);
  { const g = new THREE.BoxGeometry(26.2, .06, 13.1); const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i), p.getZ(i)); add(props, g, M.floor, 0, TOP - .03, -15.5); }
  solid(0, -15.5, 26, 13, TOP);
  const swag = (w, x, y, z, ry, h = 1.02, n = Math.round(w / 2)) => { const g = new THREE.PlaneGeometry(w, h); const u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setX(i, u.getX(i) * n); return add(props, g, M.skirt, x, y, z, 0, ry); };
  swag(26, 0, .52, -8.93, 0); swag(13, 13.07, .52, -15.5, Math.PI / 2); swag(13, -13.07, .52, -15.5, -Math.PI / 2);
  [-10.8, 10.8].forEach(x => { for (let i = 0; i < 4; i++) { const h = TOP - (i + 1) * .22; box(props, M.dark, 2.2, h, .42, x, h / 2, -8.72 + i * .42 + .03); box(props, M.alu, 2.2, .03, .05, x, h, -8.52 + i * .42 + .03); solid(x, -8.72 + i * .42, 2.2, .46, h); } });

  // จอฉากหลัง + หลังคาวิหาร
  const led = new THREE.MeshBasicMaterial({ map: X.ledWall(), toneMapped: false });
  box(props, M.black, 22.4, 6.9, .3, 0, TOP + 3.75, -21.35); add(props, new THREE.PlaneGeometry(22, 6.6), led, 0, TOP + 3.75, -21.18);
  box(props, M.black, 22.4, .5, .6, 0, TOP + .22, -21.2);
  const roof = new THREE.MeshBasicMaterial({ map: X.templeRoof(), alphaTest: .5, toneMapped: false });
  add(props, new THREE.PlaneGeometry(12.4, 3.1), roof, 0, TOP + 8.55, -21.3);
  solid(0, -21.4, 26, 1.1, 9);
  const archSide = new THREE.MeshBasicMaterial({ map: X.arch(false), alphaTest: .5, toneMapped: false }), archMid = new THREE.MeshBasicMaterial({ map: X.arch(true), alphaTest: .5, toneMapped: false });
  const archW = lam('#dfe9f7', { side: 2 });
  const archPanel = (p, w, h, x, z, ry, mid) => { const g = group(p, x, 0, z, ry); add(g, new THREE.PlaneGeometry(w, h), mid ? archMid : archSide, 0, h / 2, 0); box(g, M.dark, w * .7, .06, .5, 0, .03, -.28); rod(g, M.alu, [-w * .3, .05, -.5], [-w * .3, h * .6, -.04]); rod(g, M.alu, [w * .3, .05, -.5], [w * .3, h * .6, -.04]); return g; };
  [-1, 1].forEach(s => { const g = archPanel(props, 2.7, 4.1, s * 11.75, -19.9, -s * .32, false); g.position.y = TOP; });

  // โครงทรัส
  [[-10.2, 9.6], [-16.5, 10.2]].forEach(([z, y]) => truss(props, M.alu, [-13.4, y, z], [13.4, y, z]));
  [-13.8, 13.8].forEach(x => { truss(props, M.alu, [x, 0, -8.2], [x, 10.2, -8.2], .42); box(props, M.dark, 1.2, .1, 1.2, x, .05, -8.2); solid(x, -8.2, .8, .8, 9); });
  const spots = [];
  const head = (x, y, z) => { cyl(props, M.black, .16, .2, .2, x, y - .26, z); cyl(props, M.black, .17, .13, .42, x, y - .55, z); spots.push([x, y - .75, z]); };
  for (let i = 0; i < 8; i++) head(-11.2 + i * 3.2, 9.6, -10.2);
  for (let i = 0; i < 6; i++) head(-10 + i * 4, 10.2, -16.5);
  // ไฟพาร์สีข้างเสา
  [-1, 1].forEach(s => { for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) { const y = 5.4 + i * .75, x = s * (17.4 + k * .8); cyl(props, M.black, .2, .16, .4, x, y, -9.55, Math.PI / 2 - .4); add(props, new THREE.CircleGeometry(.17, 12), M.bulb, x, y - .1, -9.34, .4); bulbs.push(x, y - .1, -9.3); } truss(props, M.alu, [s * 17, 5, -9.75], [s * 17, 9, -9.75], .3); truss(props, M.alu, [s * 18.6, 5, -9.75], [s * 18.6, 9, -9.75], .3); });
  // ลำโพงไลน์อาร์เรย์ + ซับ
  [-1, 1].forEach(s => { for (let i = 0; i < 8; i++) box(props, M.black, 1.25, .36, .75, s * 15.4, 9.6 - i * .38, -8.9 - i * i * .012, i * .045); rod(props, M.alu, [s * 15.4, 9.8, -8.9], [s * 15.4, 15, -8.9], .025); box(props, M.black, 1.4, .8, 1, s * 16.2, .4, -8.6); box(props, M.dark, 1.3, .7, .04, s * 16.2, .4, -8.08); box(props, M.black, 1.4, .8, 1, s * 16.2, 1.21, -8.6); box(props, M.dark, 1.3, .7, .04, s * 16.2, 1.21, -8.08); solid(s * 16.2, -8.6, 1.4, 1, 1.6);
    [4.3, 7.6].forEach(x => { const m = box(props, M.black, .62, .36, .42, s * x, TOP + .18, -9.4, -.5); m.position.y = TOP + .2; solid(s * x, -9.4, .6, .4, TOP + .5); }); });

  // ธงสองข้าง
  const thai = lam('#fff', { side: 2, map: X.flagTex([['#c8102e', 1], ['#fff', 1], ['#1c2f7c', 2], ['#fff', 1], ['#c8102e', 1]]) }), sky = lam('#4aa8ef', { side: 2 });
  [-1, 1].forEach(s => { for (let i = 0; i < 5; i++) { const x = s * (18.4 + i * 1.5), z = -8.9; rod(props, M.gold, [x, 0, z], [x, 3.6, z], .025); cyl(props, M.gold, .16, .2, .08, x, .04, z); lathe(props, M.gold, [[0, .16], [.05, .06], [0, 0]], x, 3.6, z, 8); const g = new THREE.PlaneGeometry(1.15, .78, 8, 1), p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(p.getX(k) * 7) * .07); add(props, g, i % 2 ? sky : thai, x + .59, 3.1, z); } solid(s * 21.4, -8.9, 6.4, .5, 2); });

  // ต้นไม้ + ช่อดอกไม้
  const plant = (x, y, z, s = 1) => { const g = group(props, x, y, z); g.scale.setScalar(s); cyl(g, M.whiteCloth, .24, .17, .36, 0, .18, 0); for (let i = 0; i < 11; i++) { const a = i * 2.4, t = .35 + (i % 3) * .28; const h = group(g, 0, .32, 0, a); add(h, new THREE.PlaneGeometry(.5, .62), M.leaf, 0, .27 + (i % 3) * .07, .12 + (i % 3) * .08, t); } };
  const blossom = (p, x, y, z, s = 1) => { for (let i = 0; i < 5; i++) { const a = i * Math.PI * .4; const o = add(p, new THREE.SphereGeometry(.055 * s, 6, 5), M.petal, x + Math.cos(a) * .06 * s, y + Math.sin(a) * .06 * s, z); o.scale.z = .4; } add(p, new THREE.SphereGeometry(.03 * s, 6, 5), M.yellow, x, y, z + .025 * s); };
  [-8.6, -6.9, 6.9, 8.6].forEach((x, i) => plant(x, 0, -8.2, 1.15 + (i % 2) * .15)); [-12.4, 12.4].forEach(x => { plant(x, TOP, -9.6, 1.3); solid(x, -9.6, .5, .5, 2); });
  [-1, 1].forEach(s => { solid(s * 7.75, -8.2, 2.4, .5, 1); [-19.8, -18.6].forEach((z, i) => { plant(s * (12.2 - i * .1), TOP, z, 1.2); }); });

  // ตัวอักษร SINSAI มีหลอดไฟ
  { const g = group(props, 0, 0, -7.35), W = .78, H = 1.25, t = .2, L = { S: [[0, 0, 1, 0], [1, 0, 1, .5], [1, .5, 0, .5], [0, .5, 0, 1], [0, 1, 1, 1]], I: [[.5, 0, .5, 1]], N: [[0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 1]], A: [[0, 0, .5, 1], [.5, 1, 1, 0], [.2, .36, .8, .36]] };
    let x = -3.05; for (const ch of 'SINSAI') { const w = ch === 'I' ? .3 : W; L[ch].forEach(([a, b, c, d]) => { const x0 = x + (ch === 'I' ? w / 2 : a * w), x1 = x + (ch === 'I' ? w / 2 : c * w), y0 = .15 + b * H, y1 = .15 + d * H, len = Math.hypot(x1 - x0, y1 - y0); box(g, M.letter, len + t, t, .26, (x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, Math.atan2(y1 - y0, x1 - x0)); const n = Math.round(len / .15); for (let i = 0; i <= n; i++) add(g, new THREE.SphereGeometry(.036, 6, 5), M.spark, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, .14); }); x += w + .38; } solid(0, -7.35, 6.6, .4, 1.4); }

  // ───────── ถ้วยรางวัล + ซุ้มโค้ง ─────────
  const trophy = (p, x, z, s, big) => {
    const g = group(p, x, 0, z); g.scale.setScalar(s);
    [[.3, .12, .06], [.25, .2, .22], [.2, .16, .4]].forEach(([r, h, y]) => cyl(g, M.lacquer, r * .96, r, h, 0, y, 0, 0, Math.PI / 8, 0, 8));
    box(g, M.gold, .2, .1, .01, 0, .22, .236);
    lathe(g, M.steel, [[0, 0], [.13, 0], [.13, .02], [.07, .05], [.028, .11], [.045, .15], [.026, .19], [.05, .23], [.13, .29], [.185, .38], [.2, .47], [.195, .52], [.215, .535], [.2, .55], [.17, .575], [.1, .635], [.04, .665], [.03, .69], [.045, .715], [.02, .745], [.012, .79], [0, .82]], 0, .48, 0, 28);
    [-1, 1].forEach(d => { const c = new THREE.CatmullRomCurve3([V(d * .13, .79, 0), V(d * .24, .81, 0), V(d * .31, .92, 0), V(d * .27, 1.03, 0), V(d * .19, .99, 0)]); add(g, new THREE.TubeGeometry(c, 14, .013, 6), M.steel);
      const a = d < 0 ? M.yellow : M.green, b = big ? M.yellow : d < 0 ? M.green : M.yellow;
      ribbon(g, M.yellow, [[d * .28, 1, .02], [d * .37, 1.1, .04], [d * .4, .99, .04], [d * .29, .98, .03]], .05);
      ribbon(g, a, [[d * .29, .98, .03], [d * .37, .8, .06], [d * .32, .55, .05], [d * .4, .22, .1]], .045); ribbon(g, b, [[d * .28, .98, .03], [d * .3, .74, .09], [d * .37, .45, .08], [d * .3, .12, .2]], .04); });
    ribbon(g, M.yellow, [[-.28, 1, .02], [-.12, .82, .2], [.12, .82, .2], [.28, 1, .02]], .05); blossom(g, 0, .81, .22, 1.25); if (big) { blossom(g, -.13, .86, .19, 1.1); blossom(g, .13, .78, .2, 1.1); }
  };
  const zone = group(props, 19.6, 0, 3.5, -1.05);
  archPanel(zone, 3.3, 4.9, 0, 0, 0, true); archPanel(zone, 2.9, 4.15, -2.95, .22, .12, false); archPanel(zone, 2.9, 4.15, 2.95, .22, -.12, false);
  trophy(zone, 0, 1.75, 1.55, true);
  [-1, 1].forEach(s => { for (let i = 0; i < 5; i++) if (s > 0 || i < 4) trophy(zone, s * (1.05 + i * .62), 1.75 + i * .03, .82, false); });
  box(zone, std('#d9f2ff', .05, .1, { transparent: true, opacity: .35 }), .42, .5, .04, -.5, .28, 2.15);
  zone.updateMatrixWorld(true);
  for (let i = -8; i <= 8; i++) { const q = zone.localToWorld(V(i * .5, 0, 0)); solid(q.x, q.z, .6, .6, 4); if (Math.abs(i) < 8) { const r = zone.localToWorld(V(i * .5, 0, 1.75)); solid(r.x, r.z, .6, .6, 1.2); } }

  // ───────── โซฟา VIP โต๊ะกรรมการ เก้าอี้ผู้ชม (ว่างทั้งหมด) ─────────
  const sofa = (x, z) => { const g = group(props, x, 0, z); [-.66, 0, .66].forEach(k => { box(g, M.leather, .64, .2, .72, k, .42, 0); box(g, M.leather, .64, .5, .16, k, .72, .36, .12); [-.11, .11].forEach(u => box(g, M.lacquer, .012, .012, .7, k + u, .523, 0)); box(g, M.lacquer, .62, .012, .17, k, .72, .352, .12); }); [-1.04, 1.04].forEach(k => { rod(g, M.chrome, [k, .02, -.36], [k, .66, -.36], .022); rod(g, M.chrome, [k, .02, .42], [k, .66, .42], .022); rod(g, M.chrome, [k, .66, -.36], [k, .66, .42], .022); rod(g, M.chrome, [k, .02, -.36], [k, .02, .42], .022); box(g, M.leather, .07, .06, .72, k, .69, .02); }); rod(g, M.chrome, [-1.04, .28, -.3], [1.04, .28, -.3], .02); solid(x, z, 2.2, .9, 1); };
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 2.5 + (i > 2 ? .9 : -.9); sofa(x, 5); }
  const table = (x, z, w) => { box(props, M.whiteCloth, w, .05, .8, x, .76, z); swag(w, x, .38, z - .41, Math.PI, .76, Math.round(w)); swag(w, x, .38, z + .41, 0, .76, Math.round(w)); swag(.82, x - w / 2, .38, z, -Math.PI / 2, .76, 1); swag(.82, x + w / 2, .38, z, Math.PI / 2, .76, 1); solid(x, z, w, .8, 1); };
  [-7, 7].forEach(x => { table(x, .8, 4.4); [-1.4, 0, 1.4].forEach(k => { rod(props, M.black, [x + k, .79, .7], [x + k, 1.08, .58], .012); cyl(props, M.black, .03, .03, .09, x + k, 1.1, .56, 1.1); box(props, M.black, .1, .02, .14, x + k, .8, .7); box(props, M.whiteCloth, .22, .01, .3, x + k + .3, .79, .85); }); });
  const cg = new THREE.Group(); { box(cg, M.blue, .46, .05, .44, 0, .46, 0); box(cg, M.blue, .46, .42, .04, 0, .76, .22, .1); [[-.2, -.18], [.2, -.18], [-.2, .2], [.2, .2]].forEach(([x, z]) => rod(cg, M.chrome, [x, 0, z], [x, .46, z], .014, 5)); box(cg, M.whiteCloth, .47, .12, .055, 0, .9, .235, .1); }
  const spotsC = []; for (let r = 0; r < 8; r++) for (let i = 0; i < 24; i++) { if (i === 11 || i === 12) continue; spotsC.push([(i - 11.5) * .64, 9 + r * 1.25]); }
  cg.children.slice().forEach(ch => { ch.updateMatrix(); ch.geometry.applyMatrix4(ch.matrix); });
  const byM = new Map(); cg.children.forEach(c => (byM.get(c.material) || byM.set(c.material, []).get(c.material)).push(c.geometry));
  const mtx = new THREE.Matrix4();
  byM.forEach((gs, mat) => gs.forEach(g => { const im = new THREE.InstancedMesh(g, mat, spotsC.length); spotsC.forEach(([x, z], i) => im.setMatrixAt(i, mtx.makeTranslation(x, 0, z))); im.receiveShadow = true; im.castShadow = true; scene.add(im); im.computeBoundingSphere(); }));
  [-1, 1].forEach(s => { for (let r = 0; r < 8; r++) solid(s * 4.15, 9.05 + r * 1.25, 7, .5, .95); });
  // บูธคุมเสียง
  table(-14.5, 27, 5); box(props, M.black, 2.2, .14, .7, -15.2, .9, 27, .12); for (let i = 0; i < 16; i++) box(props, M.alu, .03, .02, .4, -16.1 + i * .12, .985, 27, .12); box(props, M.black, .7, .45, .04, -13.4, 1.1, 27, .1); [-1, 1].forEach(s => { box(props, M.black, .8, 1.5, .8, -14.5 + s * 3.2, .75, 27.6); solid(-14.5 + s * 3.2, 27.6, .8, .8, 1.5); });
  const ban = (x, z, ry, t, s) => { const g = group(props, x, 0, z, ry); add(g, new THREE.PlaneGeometry(7, 2.2), new THREE.MeshBasicMaterial({ map: X.banner(t, s), toneMapped: false }), 0, 5, .02); box(g, M.dark, 7.1, .08, .06, 0, 6.12, 0); };
  ban(-25.6, 12, Math.PI / 2, 'สืบสานเสียงโปงลาง', 'ดนตรีพื้นบ้านอีสาน'); ban(25.6, 16, -Math.PI / 2, 'มรดกถิ่นอีสาน', 'พิณ แคน โหวด โปงลาง');

  // ───────── เครื่องดนตรี ─────────
  const proxy = new THREE.MeshBasicMaterial();
  const inst = (kind, index, x, y, z, w, h, d, extra) => { const m = add(scene, new THREE.BoxGeometry(w, h, d), proxy, x, y, z); m.visible = false; const o = { kind, index, hit: m, pos: m.position, ...extra }; m.userData.inst = o; instruments.push(o); return o; };

  const naga = (p, x, y, z, d, s) => { // หัวหงส์ประดับราง
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(.02, .22, .2, .22, .16, .44); sh.quadraticCurveTo(.2, .52, .36, .5); sh.quadraticCurveTo(.3, .6, .2, .6); sh.quadraticCurveTo(.16, .78, .02, .88); sh.quadraticCurveTo(.06, .7, .02, .58); sh.bezierCurveTo(-.08, .4, -.02, .3, -.16, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: .06, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 1, curveSegments: 8 }); const m = add(p, g, M.gold, x, y, z - .03); m.scale.set(d * s, s, s);
  };
  const ponglang = (x, z) => {
    const g = group(props, x, TOP, z), bars = [];
    // รางเอียง ลูกใหญ่ (เสียงต่ำ) อยู่ด้าน +X
    const hx = 1.02, lx = -1.0, yH = 1.38, yL = .74;
    [-.34, .34].forEach(k => { rod(g, M.frame, [hx, yH + .06, k], [lx, yL + .02, k * .72], .035); rod(g, M.frame, [hx + .02, 0, k], [hx - .02, yH + .12, k], .05); rod(g, M.frame, [lx, 0, k * .85], [lx, yL + .06, k * .8], .045); rod(g, M.frame, [hx, .22, k], [lx, .22, k * .85], .032); });
    [.22, 1].forEach(y => rod(g, M.frame, [hx, y, -.36], [hx, y, .36], .03)); rod(g, M.frame, [lx, .22, -.3], [lx, .22, .3], .03); rod(g, M.frame, [hx, yH + .1, -.42], [hx, yH + .1, .42], .045);
    naga(g, hx, yH + .06, -.4, 1, .55); naga(g, hx, yH + .06, .4, 1, .55); naga(g, lx - .02, yL, -.3, -1, .32); naga(g, lx - .02, yL, .3, -1, .32);
    // แผงลายฝั่งคนดู
    box(g, M.blueD, 1.9, .34, .02, 0, .42, .31); for (let i = 0; i < 6; i++) box(g, i % 2 ? M.gold : M.yellow, .17, .17, .025, -.78 + i * .31, .42, .315, 0, 0, Math.PI / 4);
    const slope = Math.atan2(yH - yL, hx - lx);
    for (let i = 0; i < 12; i++) {
      const t = i / 11, len = 1.02 - t * .5, r = .062 - t * .014, mat = lam('#ffffff', { map: M.wood.map, emissive: '#000000' });
      mat.color.set(i % 2 ? '#b98a66' : '#e2b48a');
      const geo = new THREE.LatheGeometry([[0, -.5], [r * .9, -.5], [r, -.485], [r, -.3], [r * .74, -.12], [r * .7, 0], [r * .74, .12], [r, .3], [r, .485], [r * .9, .5], [0, .5]].map(p => new THREE.Vector2(p[0], p[1] * len)), 12); geo.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
      m.position.set(x + .86 - t * 1.72, TOP + yL + .13 + (yH - yL) * (1 - t) * .9, z); m.rotation.z = slope; m.userData.bar = i; scene.add(m); bars.push({ m, y: m.position.y, v: 0, hint: 0 });
      [-1, 1].forEach(s => { const c = add(g, new THREE.TorusGeometry(r + .008, .008, 5, 10), M.rope, m.position.x - x, m.position.y - TOP, s * len * .32); c.rotation.z = slope; });
    }
    [-1, 1].forEach(s => rod(g, M.rope, [.98, yH + .08, s * .3], [-.98, yL + .1, s * .17], .009, 5));
    [[.3, -.62], [.6, -.62]].forEach(([a, b]) => { rod(g, M.bamboo, [a, .24, b + .3], [a + .1, .24, b + .62], .012, 6); });
    solid(x, z, 2.2, .85, TOP + 1.3);
    const o = { x, z, bars }; ponglangs.push(o); return o;
  };
  ponglang(-1.75, -12.2); ponglang(1.75, -12.2);
  ponglangs.forEach((o, i) => inst('ponglang', i, o.x, TOP + .85, o.z, 2.2, 1.3, 1.1));

  // ยกพื้นกลอง
  box(props, M.dark, 9, .4, 2.6, 0, TOP + .2, -18); swag(9, 0, TOP + .2, -16.68, 0, .4, 8); solid(0, -18, 9, 2.6, TOP + .4); solid(-3.9, -16.5, 1, .4, TOP + .2); box(props, M.dark, 1, .2, .4, -3.9, TOP + .1, -16.48);
  const R = TOP + .4;
  const dynDrum = [];
  const drumTall = (x, z, r, h, k) => { // กลองหาง
    lathe(props, M.wood, [[r * .85, .0], [r * .5, h * .2], [r * .42, h * .36], [r * .8, h * .62], [r, h * .82], [r * .96, h]], x, R, z, 20); add(props, new THREE.CylinderGeometry(r * .98, r * .98, .03, 22), M.drum, x, R + h, z);
    add(props, new THREE.TorusGeometry(r * .98, .022, 6, 22), M.rope, x, R + h - .02, z, Math.PI / 2); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; rod(props, M.rope, [x + Math.cos(a) * r, R + h - .03, z + Math.sin(a) * r], [x + Math.cos(a + .2) * r * .82, R + h * .6, z + Math.sin(a + .2) * r * .82], .008, 4); }
    for (let i = 0; i < 3; i++) box(props, i % 2 ? M.yellow : M.blue, r * 1.1, .04, .01, x, R + h * .25 + i * .05, z + r * .55);
    solid(x, z, r * 2, r * 2, R + h); dynDrum.push(inst('drum', k, x, R + h / 2, z, r * 2.3, h + .3, r * 2.3));
  };
  drumTall(-1.95, -17.7, .24, 1.0, 1); drumTall(-1.25, -17.7, .22, 1.02, 2); drumTall(-.6, -17.7, .2, 1.04, 3); drumTall(0, -17.7, .18, 1.06, 4);
  // กลองตุ้ม/รำมะนาใหญ่ บนขาตั้ง
  { const x = 1.8, z = -17.8, g = group(props, x, R, z); cyl(g, M.red, .62, .46, .5, 0, .78, 0, Math.PI / 2 - .25, 0, 0, 28); cyl(g, M.drum, .6, .6, .02, 0, .84, .25, Math.PI / 2 - .25, 0, 0, 28); add(g, new THREE.TorusGeometry(.61, .035, 8, 28), M.gold, 0, .84, .25, -.25); [-1, 1].forEach(s => { rod(g, M.frame, [s * .5, 0, .34], [s * .42, .62, .1], .035); rod(g, M.frame, [s * .5, 0, -.4], [s * .42, .62, -.1], .035); }); rod(g, M.frame, [-.5, .1, .3], [.5, .1, .3], .03); solid(x, z, 1.3, .9, R + 1.4); inst('drum', 0, x, R + .8, z, 1.4, 1.4, 1); }
  // ฉาบ
  { const x = 3.4, z = -17.7; rod(props, M.chrome, [x, R, z], [x, R + 1.15, z], .014); [0, 2.1, 4.2].forEach(a => rod(props, M.chrome, [x, R + .3, z], [x + Math.cos(a) * .28, R, z + Math.sin(a) * .28], .012)); lathe(props, M.gold, [[0, .05], [.05, .045], [.09, .01], [.28, -.015]], x, R + 1.15, z); lathe(props, M.gold, [[0, .05], [.05, .045], [.09, .01], [.24, -.01]], x, R + 1.03, z); solid(x, z, .5, .5, R + 1.2); inst('chap', 0, x, R + .8, z, .8, 1.3, .8); }

  // พิณ
  const phin = (x, z, k, col) => { const g = group(props, x, TOP, z, -.12 * k); rod(g, M.black, [-.18, 0, .16], [0, .55, 0], .014); rod(g, M.black, [.18, 0, .16], [0, .55, 0], .014); rod(g, M.black, [0, 0, -.28], [0, .75, -.05], .014);
    const b = group(g, 0, .3, .05); b.rotation.x = -.16; const body = add(b, new THREE.SphereGeometry(.17, 16, 12), col, 0, .2, 0); body.scale.set(1, 1.3, .32); box(b, M.frame, .055, .74, .04, 0, .72, .01); for (let i = 0; i < 9; i++) box(b, M.bamboo, .056, .008, .02, 0, .42 + i * .065, .035); cyl(b, M.black, .045, .045, .01, 0, .24, .055, Math.PI / 2); [-.012, 0, .012].forEach(q => rod(b, M.chrome, [q, .1, .062], [q, 1.1, .04], .0022, 3)); naga(b, .02, 1.05, .01, 1, .4); [-1, 1].forEach(s => rod(b, M.frame, [0, 1.12, .01], [s * .08, 1.14, .01], .008, 5)); solid(x, z, .5, .5, TOP + 1.2); inst('phin', k, x, TOP + .75, z, .7, 1.5, .6); };
  phin(-5, -11.6, 0, M.red); phin(-6.1, -11.9, 1, M.wood); phin(-7.2, -12.3, 2, M.blueD);
  // แคน
  const khaen = (x, z, k) => { const g = group(props, x, TOP, z, .2); rod(g, M.black, [0, 0, 0], [0, .6, 0], .018); cyl(g, M.black, .22, .24, .03, 0, .015, 0); box(g, M.black, .3, .03, .14, 0, .6, 0); const b = group(g, 0, .3, .02); b.rotation.x = -.1; for (let i = 0; i < 8; i++) [-1, 1].forEach(s => { const h = 1.55 - Math.abs(i - 2) * .11; cyl(b, i % 2 ? M.bamboo : M.bamboo2, .0125, .0125, h, -.1 + i * .029, h / 2, s * .02, 0, 0, 0, 7); }); const w = add(b, new THREE.SphereGeometry(.075, 12, 10), M.frame, 0, .55, 0); w.scale.set(1.9, .8, 1.1); [.25, .95].forEach(y => box(b, M.rope, .25, .03, .075, 0, y, 0)); solid(x, z, .5, .5, TOP + 1.5); inst('khaen', k, x, TOP + 1, z, .6, 1.9, .5); };
  khaen(5, -11.6, 0); khaen(6, -11.9, 1);
  // โหวด
  { const x = 7, z = -12.2, g = group(props, x, TOP, z); rod(g, M.black, [0, 0, 0], [0, .85, 0], .016); cyl(g, M.black, .2, .22, .03, 0, .015, 0); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, h = .56 - i * .026; cyl(g, i % 2 ? M.bamboo : M.bamboo2, .02, .02, h, Math.cos(a) * .055, 1.36 - h / 2, Math.sin(a) * .055, 0, 0, 0, 8); } add(g, new THREE.SphereGeometry(.06, 10, 8), M.black, 0, 1.36, 0); cyl(g, M.rope, .08, .08, .04, 0, 1.18, 0); solid(x, z, .4, .4, TOP + 1.3); inst('wot', 0, x, TOP + .95, z, .6, 1.2, .5); }
  // ไหซอง
  { const z = -14.4; box(props, M.frame, 3.2, .1, .5, 7, TOP + .1, z); [-1.5, 1.5].forEach(k => box(props, M.frame, .12, .1, .5, 7 + k, TOP + .05, z)); for (let i = 0; i < 4; i++) { const s = 1 - i * .13, x = 5.9 + i * .74; lathe(props, M.clay, [[.14, 0], [.24, .12], [.29, .32], [.25, .5], [.14, .6], [.13, .65], [.17, .69], [.13, .69], [.1, .6]].map(p => [p[0] * s, p[1] * s]), x, TOP + .15, z, 20); rod(props, M.lacquer, [x - .14 * s, TOP + .15 + .7 * s, z], [x + .14 * s, TOP + .15 + .7 * s, z], .01, 5); add(props, new THREE.TorusGeometry(.15 * s, .02, 6, 18), M.yellow, x, TOP + .15 + .61 * s, z, Math.PI / 2); inst('hai', i, x, TOP + .5, z, .66, .95, .7); } solid(7, z, 3.3, .6, TOP + .9); }
  // ไมค์
  [[-5, -10.7], [-6.1, -11], [-7.2, -11.4], [5, -10.7], [6, -11], [7, -11.3], [0, -10.2]].forEach(([x, z]) => { cyl(props, M.black, .14, .15, .025, x, TOP + .013, z); rod(props, M.chrome, [x, TOP, z], [x, TOP + 1.25, z], .009, 5); rod(props, M.black, [x, TOP + 1.25, z], [x, TOP + 1.4, z - .22], .009, 5); cyl(props, M.black, .02, .014, .14, x, TOP + 1.42, z - .27, 1); add(props, new THREE.SphereGeometry(.03, 8, 6), M.alu, x, TOP + 1.46, z - .33); });

  bake(hall, scene, false); bake(props, scene, true);

  // ───────── แสง ─────────
  const hemi = new THREE.HemisphereLight('#fffdf8', '#7d766f', 1), sun = new THREE.DirectionalLight('#fff4e2', 1);
  sun.position.set(7, 22, 12); sun.target.position.set(0, 0, -4); scene.add(sun.target);
  sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 24, bottom: -24, near: 1, far: 60 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .04; sun.shadow.radius = 3;
  const washes = [[-7, '#ff4fa0'], [0, '#ffd34a'], [7, '#36a0ff']].map(([x, c]) => { const s = new THREE.SpotLight(c, 0, 30, .55, .7, 1.2); s.position.set(x, 10, -5); s.target.position.set(x * .55, TOP, -14); scene.add(s, s.target); return s; });
  scene.add(hemi, sun);

  const glowT = X.glow();
  const pts = (arr, size) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); const m = new THREE.PointsMaterial({ map: glowT, size, color: '#ffe2ad', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); const p = new THREE.Points(g, m); scene.add(p); return m; };
  const bulbGlow = pts(bulbs, 1.0), headGlow = pts(spots.flat(), 1.8);

  // ลำแสง
  const cone = new THREE.CylinderGeometry(.1, 1.25, 13, 20, 1, true); cone.translate(0, -6.5, 0);
  const beams = spots.map((p, i) => {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color() }, a: { value: 0 } },
      vertexShader: 'varying float y;varying vec3 n,v;void main(){y=-position.y/13.;vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;}',
      fragmentShader: 'precision mediump float;uniform vec3 c;uniform float a;varying float y;varying vec3 n,v;void main(){float e=abs(dot(normalize(n),normalize(v)));gl_FragColor=vec4(c*a*pow(1.-y,1.6)*e*e,1.);}' });
    const b = new THREE.Mesh(cone, m); b.position.set(...p); b.frustumCulled = false; b.renderOrder = 5; scene.add(b); return { b, m, i, back: i >= 8 };
  });
  const bright = [led, roof, archSide, archMid];
  return { hemi, sun, washes, bulbGlow, headGlow, beams, bright, bulb: M.bulb, glowT };
}
