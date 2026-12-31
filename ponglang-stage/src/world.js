import * as THREE from 'three';
import * as X from './textures.js';
import { rnd } from './textures.js';
import { lam, std, add, box, cyl, group, rod, lathe, ribbon, truss, bake } from './kit.js';

export const TOP = 1.4;            // ความสูงพื้นเวที
export const HALL = { hw: 40, back: 62, front: -14, h: 25, ow: 27, oh: 20, rear: -39 };
export const STAGE = { hw: 25.4, z0: -36, z1: -15 };
const LED = { w: 31, h: 11.625, y: TOP + .9, z: -34.6 };
export const colliders = [];       // {x0,x1,z0,z1,top}
const solid = (x, z, w, d, top) => colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, top });
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const S2 = [-1, 1];

export const U = { t: { value: 0 }, led: { value: 1 }, up: { value: new THREE.Color('#ffd9a0') }, upA: { value: .2 }, strip: { value: new THREE.Color('#58b6ff') } };
// เติมโค้ดลง shader ของวัสดุ: vWp = ตำแหน่งในโลก
function patch(mat, uniforms, chunk, code, head = '') {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = 'varying vec3 vWp;\n' + head + s.fragmentShader.replace(chunk, chunk + '\n' + code);
  };
  mat.customProgramCacheKey = () => head + code; return mat;
}

export function build(scene) {
  const ledMap = X.ledWall();
  // เงาสะท้อนจอบนพื้น คำนวณจากรังสีสะท้อนจริง
  const mirror = (mat, k, bias, soft) => patch(mat, { uLed: { value: ledMap }, uB: U.led }, '#include <emissivemap_fragment>',
    `{vec3 d=normalize(vWp-cameraPosition);float g=abs(d.y);d.y=g;if(d.z<-.02){float t=(${LED.z.toFixed(2)}-vWp.z)/d.z;vec2 h=vWp.xy+d.xy*t;vec2 q=vec2(h.x/${LED.w.toFixed(1)}+.5,(h.y-${LED.y.toFixed(2)})/${LED.h.toFixed(3)});vec2 e=smoothstep(vec2(-${soft}),vec2(${soft}),q)*smoothstep(vec2(-${soft}),vec2(${soft}),1.-q);totalEmissiveRadiance+=texture2D(uLed,clamp(q,0.,1.),${bias.toFixed(1)}).rgb*e.x*e.y*uB*${k.toFixed(2)}*(.15+pow(1.-g,3.));}}`, 'uniform sampler2D uLed;uniform float uB;\n');
  const upHead = 'uniform vec3 uU;uniform float uA;\n';
  const upLit = m => patch(m, { uU: U.up, uA: U.upA }, '#include <emissivemap_fragment>', '{float s=abs(vWp.x)>26.5&&vWp.z>-13.?vWp.z:vWp.x;float c=.5+.5*cos(s*1.0472);float w=exp(-vWp.y*.13);totalEmissiveRadiance+=uU*uA*w*(.22+pow(c,1.+vWp.y*.0+2.*w)*.9);}', upHead);
  const basic = (o) => new THREE.MeshBasicMaterial({ toneMapped: false, ...o });
  const M = {
    white: upLit(lam('#f7f3ec', { flatShading: true, side: 2, map: X.foldTex() })), wall: upLit(lam('#f3efe8')), black: lam('#121216'), dark: lam('#26262c'),
    alu: std('#c9ccd2', .35, .85), steel: std('#b4bac4', .12, 1), gold: std('#eab63c', .24, 1), lacquer: std('#0d0c0f', .16, .1), leather: std('#17171b', .42, .05), chrome: std('#dfe3e8', .15, 1),
    carpet: lam('#ffffff', { map: X.carpet() }), floor: mirror(std('#dfe4f2', .3, .05, { map: X.stageFloor() }), .75, 2, '.05'), runner: lam('#ffffff', { map: X.runner() }),
    blue: lam('#2b8be8'), blueD: lam('#1459b0'), cloth: lam('#fbfbfd'), skirt: lam('#ffffff', { map: X.skirt() }), yellow: lam('#ffd42e', { side: 2 }), green: lam('#3fa34a', { side: 2 }),
    leaf: lam('#ffffff', { map: X.leafTex(), alphaTest: .4, side: 2 }), petal: lam('#fff4c2', { side: 2 }), bulb: new THREE.MeshBasicMaterial({ color: '#fff3d0' }), spark: basic({ color: '#ffd05a' }), letter: lam('#f7f3ea', { emissive: '#3a2c14' }), strip: basic({ color: '#58b6ff' }), stripG: basic({ color: '#ffcf57' }),
  };
  M.strip.color = U.strip.value;
  const hall = new THREE.Group(), props = new THREE.Group();
  const { hw, back, front, h: H, ow, oh, rear } = HALL, midZ = (back + front) / 2, lenZ = back - front;

  // ───────── ห้องโถงสีขาว ─────────
  add(hall, new THREE.PlaneGeometry(hw * 2 + 4, back - rear + 4), M.carpet, 0, 0, (back + rear) / 2, -Math.PI / 2);
  const folded = (len, h, bands, x, y, z, ry, amp = 1.3, dz = .75) => {
    const pos = [], uv = [], n = Math.round(len / 5), bh = h / bands, yo = i => (i % 2 ? amp : -amp) * .5, c = v => Math.min(h, Math.max(0, v));
    const q = (v, ...p) => [0, 1, 2, 0, 2, 3].forEach(k => { pos.push(...p[k]); uv.push(.5, v[k]); });
    for (let j = -1; j <= bands; j++) for (let i = 0; i < n; i++) {
      const x0 = -len / 2 + len * i / n, x1 = -len / 2 + len * (i + 1) / n, b0 = c(j * bh + yo(i)), b1 = c(j * bh + yo(i + 1)), t0 = c((j + 1) * bh + yo(i)), t1 = c((j + 1) * bh + yo(i + 1));
      q([0, 0, 1, 1], [x0, b0, 0], [x1, b1, 0], [x1, t1, dz], [x0, t0, dz]); q([1, 1, 0, 0], [x0, t0, dz], [x1, t1, dz], [x1, t1, 0], [x0, t0, 0]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); add(hall, g, M.white, x, y, z, 0, ry);
  };
  S2.forEach(s => { folded(lenZ, H - 3.4, 9, s * (hw + .3), 3.4, midZ, -s * Math.PI / 2); box(hall, M.wall, .8, 3.4, lenZ, s * (hw + .1), 1.7, midZ); box(hall, M.gold, .1, .07, lenZ, s * (hw - .32), 3.4, midZ); });
  folded(hw * 2, H - 3.4, 9, 0, 3.4, back + .3, Math.PI); box(hall, M.wall, hw * 2, 3.4, .8, 0, 1.7, back + .1); box(hall, M.gold, hw * 2, .07, .1, 0, 3.4, back - .32);
  S2.forEach(s => box(hall, M.wall, hw - ow + 1, H, .8, s * (hw + ow + 1) / 2, H / 2, front - .4)); box(hall, M.wall, ow * 2, H - oh, .8, 0, (H + oh) / 2, front - .4);
  // กรอบทองรอบช่องเวที
  S2.forEach(s => { box(hall, M.gold, .3, oh, .3, s * ow, oh / 2, front + .1); box(hall, M.strip, .07, oh, .07, s * (ow + .4), oh / 2, front + .05); }); box(hall, M.gold, ow * 2 + .3, .3, .3, 0, oh, front + .1); box(hall, M.strip, ow * 2 + .9, .07, .07, 0, oh + .4, front + .05);
  folded(ow * 2, oh, 10, 0, 0, rear - .5, 0, 1.1); S2.forEach(s => folded(front - rear, oh, 10, s * (ow + .1), 0, (front + rear) / 2 - .4, -s * Math.PI / 2, 1.1, .5));
  S2.forEach(s => [10, 30, 50].forEach(z => { const x = s * (hw - .36); box(hall, M.dark, .12, 2.9, 2.8, x, 1.45, z); [-.14, .14].forEach(k => box(hall, M.gold, .18, 1.2, .05, x, 1.3, z + k)); box(hall, M.green, .16, .3, .8, x, 3.14, z); }));
  // เพดาน
  box(hall, M.black, hw * 2 + 2, .3, lenZ + 2, 0, H + .1, midZ); box(hall, M.black, ow * 2 + 1, .3, front - rear + 1, 0, oh + .1, (front + rear) / 2 - .5);
  for (let i = 0; i < 11; i++) box(hall, M.dark, .32, .6, lenZ, -35 + i * 7, H - .7, midZ);
  for (let i = 0; i < 12; i++) box(hall, M.dark, hw * 2, .4, .28, 0, H - 1.3, front + 2 + i * 6.5);
  S2.forEach(s => cyl(hall, M.dark, .8, .8, lenZ, s * 24, H - 2, midZ, Math.PI / 2));
  for (let i = 0; i < 6; i++) box(hall, M.dark, ow * 2, .26, .24, 0, oh - .6, -17 - i * 3.6);
  const bulbs = [], stars = [];
  const cluster = (x, y, z, r = .62) => {
    cyl(hall, M.dark, r + .1, r + .1, .12, x, y + .26, z, 0, 0, 0, 12); add(hall, new THREE.TorusGeometry(r + .1, .03, 5, 18), M.gold, x, y + .2, z, Math.PI / 2); rod(hall, M.dark, [x, y, z], [x, y + 1.6, z], .035, 5);
    for (let k = 0; k < 7; k++) { const a = k * Math.PI / 3, q = k < 6 ? r : 0; add(hall, new THREE.SphereGeometry(.13, 7, 5), M.bulb, x + Math.cos(a) * q, y + .1, z + Math.sin(a) * q); bulbs.push(x + Math.cos(a) * q, y, z + Math.sin(a) * q); } stars.push(x, y - .05, z);
  };
  for (let i = 0; i < 7; i++) for (let j = 0; j < 8; j++) cluster(-31.5 + i * 10.5 + (j % 2 ? 1.6 : -1.6), H - 2.4, front + 6 + j * 8.6);
  for (let i = 0; i < 7; i++) for (let j = 0; j < 2; j++) cluster(-21 + i * 7, oh - 1.3, -20 - j * 9, .5);

  // ───────── เวทีใหญ่ ─────────
  const { hw: sw, z0, z1 } = STAGE, sz = (z0 + z1) / 2, sd = z1 - z0;
  const slab = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i), p.getZ(i)); return add(props, g, M.floor, x, y, z); };
  box(props, M.blueD, sw * 2, TOP - .06, sd, 0, (TOP - .06) / 2, sz); slab(sw * 2 + .2, .06, sd + .2, 0, TOP - .03, sz); solid(0, sz, sw * 2, sd, TOP);
  const swag = (w, x, y, z, ry, h, n) => { const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setX(i, u.getX(i) * n); return add(props, g, M.skirt, x, y, z, 0, ry); };
  swag(sw * 2, 0, .66, z1 + .06, 0, 1.3, 18); S2.forEach(s => swag(sd, s * (sw + .06), .66, sz, s * Math.PI / 2, 1.3, 8));
  box(props, M.strip, sw * 2 + .3, .05, .05, 0, TOP - .03, z1 + .13); S2.forEach(s => box(props, M.strip, .05, .05, sd, s * (sw + .13), TOP - .03, sz));
  // บันไดขึ้นเวทีสองข้าง ขอบเรืองแสง
  S2.forEach(s => { for (let i = 0; i < 6; i++) { const h = TOP - (i + 1) * .2, z = z1 + .22 + i * .44, x = s * 19.7; box(props, M.cloth, 6, h, .45, x, h / 2, z); box(props, M.runner, 3, .01, .45, x, h + .008, z); box(props, M.stripG, 6, .03, .03, x, h - .02, z + .235); solid(x, z, 6, .5, h); } [-3.1, 3.1].forEach(k => { box(props, M.cloth, .22, TOP, 2.7, s * 19.7 + k, TOP / 2, z1 + 1.35); lathe(props, M.gold, [[0, .5], [.05, .4], [.14, .26], [.17, .14], [.1, .03], [.14, 0], [0, 0]], s * 19.7 + k, TOP, z1 + 2.5, 14); solid(s * 19.7 + k, z1 + 1.35, .22, 2.7, 1.9); }); });
  // ยกพื้นหลังสองชั้น
  [[34, 6.4, .35, -32.2], [30, 4.6, .7, -33]].forEach(([w, d, h, z]) => { slab(w, h, d, 0, TOP + h / 2, z); box(props, M.stripG, w, .04, .04, 0, TOP + h - .03, z + d / 2 + .02); S2.forEach(s => box(props, M.stripG, .04, .04, d, s * (w / 2 + .02), TOP + h - .03, z)); solid(0, z, w, d, TOP + h); });

  // จอหลัก: ภาพเคลื่อนไหว แสงกวาด + ประกาย
  const ledAnim = patch(basic({ map: ledMap }), { uT: U.t }, '#include <map_fragment>', `{float s=vWp.x*.55+vWp.y*.9-uT*7.;float b=pow(max(0.,cos(mod(s,64.)*.1-3.1416+.0)*-1.),60.);diffuseColor.rgb+=vec3(.16,.2,.22)*b;vec2 c=floor(vWp.xy*2.6);float r=fract(sin(dot(c,vec2(12.98,78.23)))*43758.5);vec2 f=fract(vWp.xy*2.6)-.5;float k=max(0.,1.-length(f)*7.)*step(.93,r)*pow(.5+.5*sin(uT*(1.+r*2.)+r*90.),6.);diffuseColor.rgb+=vec3(.8,.95,1.)*k;}`, 'uniform float uT;\n');
  const cy = LED.y + LED.h / 2;
  box(props, M.black, LED.w + .5, LED.h + .5, .4, 0, cy, LED.z - .24); add(props, new THREE.PlaneGeometry(LED.w, LED.h), ledAnim, 0, cy, LED.z);
  [[0, LED.h / 2 + .25, LED.w + .9, .28], [0, -LED.h / 2 - .2, LED.w + .9, .2]].forEach(([x, y, w, h]) => box(props, M.gold, w, h, .5, x, cy + y, LED.z - .1));
  // เสาทองลายไทยขนาบจอ
  S2.forEach(s => { const x = s * (LED.w / 2 + 1.05), y0 = TOP; box(props, M.cloth, 1.5, .5, 1.5, x, y0 + .25, LED.z); box(props, M.gold, 1.62, .12, 1.62, x, y0 + .54, LED.z); cyl(props, M.cloth, .5, .56, LED.h + .3, x, y0 + .6 + LED.h / 2, LED.z, 0, 0, 0, 24); for (let i = 0; i < 9; i++) add(props, new THREE.TorusGeometry(.56, .045, 6, 26), M.gold, x, y0 + 1 + i * 1.16, LED.z, Math.PI / 2); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; [y0 + LED.h + .5, y0 + 1.1].forEach((y, k) => { const p = add(props, new THREE.ConeGeometry(.15, .8, 4), M.gold, x + Math.cos(a) * .56, y + .3, LED.z + Math.sin(a) * .56); if (!k) p.rotation.set(Math.sin(a) * .35, 0, -Math.cos(a) * .35); }); } box(props, M.gold, 1.7, .22, 1.7, x, y0 + LED.h + 1.4, LED.z); solid(x, LED.z, 1.6, 1.6, 12); });
  solid(0, LED.z - .4, sw * 2, 1, 12);
  // จอข้าง
  const sideM = basic({ map: X.sideScreen() });
  S2.forEach(s => { const g = group(props, s * 21.3, TOP, -33.2, -s * .36); box(g, M.black, 7.1, 7.1, .3, 0, 4.4, -.18); add(g, new THREE.PlaneGeometry(6.8, 6.8), sideM, 0, 4.4, 0); [.75, 8.05].forEach(y => box(g, M.gold, 7.4, .2, .4, 0, y, -.1)); S2.forEach(k => box(g, M.gold, .2, 7.5, .4, k * 3.65, 4.4, -.1)); box(g, M.black, 6, .8, .5, 0, .4, -.2); solid(s * 21.3, -33.4, 7, 2.4, 9); });
  // หลังคาวิหารซ้อนมิติ
  const roof = basic({ map: X.templeRoof(), alphaTest: .5 });
  add(props, new THREE.PlaneGeometry(20, 5), roof, 0, TOP + LED.h + 3.2, LED.z + .15); const back2 = basic({ map: roof.map, alphaTest: .5 }); S2.forEach(s => add(props, new THREE.PlaneGeometry(14, 3.5), back2, s * 11, TOP + LED.h + 2.5, LED.z - 1.2));

  // ทรัสและไฟหัวเคลื่อนที่
  const beamsAt = [], head = (x, y, z, kind) => { const f = kind === 'up' ? -1 : 1; cyl(props, M.black, .22, .28, .28, x, y - .3 * f, z); cyl(props, M.black, kind === 'up' ? .17 : .23, kind === 'up' ? .23 : .17, .56, x, y - .68 * f, z); beamsAt.push({ p: [x, y - .95 * f, z], kind }); };
  [[-15.6, 17.6], [-22, 18], [-29, 18]].forEach(([z, y], r) => { truss(props, M.alu, [-24.5, y, z], [24.5, y, z], .55); if (r < 2) for (let i = 0; i < 8; i++) head(-19.6 + i * 5.6, y, z, r ? 'back' : 'front'); });
  S2.forEach(s => { truss(props, M.alu, [s * 24.4, 0, -14.6], [s * 24.4, 17.9, -14.6], .6); box(props, M.dark, 1.6, .12, 1.6, s * 24.4, .06, -14.6); solid(s * 24.4, -14.6, 1, 1, 12); for (let i = 0; i < 3; i++) { head(s * (18 + i * 2.2), TOP, -30.4 + i * .3, 'up'); solid(s * (18 + i * 2.2), -30.4 + i * .3, .5, .5, TOP + 1); } });
  S2.forEach(s => { for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) { const y = 7 + i * 1.1, x = s * (30.2 + k * 1.25); cyl(props, M.black, .3, .22, .5, x, y, front + .75, Math.PI / 2 - .4); add(props, new THREE.CircleGeometry(.25, 12), M.bulb, x, y - .13, front + 1.02, .4); bulbs.push(x, y - .13, front + 1.1); } [29.5, 33.4].forEach(x => truss(props, M.alu, [s * x, 6, front + .5], [s * x, 13.6, front + .5], .4)); });
  S2.forEach(s => { for (let i = 0; i < 12; i++) box(props, M.black, 1.7, .46, 1, s * 26, 17 - i * .48, front + 1.3 - i * i * .011, i * .035); [-.5, .5].forEach(k => rod(props, M.alu, [s * 26 + k, 17.2, front + 1.3], [s * 26 + k, H - 1, front + 1.3], .03)); for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) { box(props, M.black, 1.6, .95, 1.2, s * (26.6 + k * 1.75), .48 + j * .97, -12.4); box(props, M.dark, 1.46, .82, .04, s * (26.6 + k * 1.75), .48 + j * .97, -11.79); } solid(s * 27.5, -12.4, 3.5, 1.2, 2); [5, 12.5].forEach(x => { box(props, M.black, .8, .44, .55, s * x, TOP + .24, z1 - .7, -.5); solid(s * x, z1 - .7, .8, .5, TOP + .6); }); });

  // ธง ต้นไม้ ดอกไม้
  const thai = lam('#fff', { side: 2, map: X.flagTex([['#c8102e', 1], ['#fff', 1], ['#1c2f7c', 2], ['#fff', 1], ['#c8102e', 1]]) }), sky = lam('#4aa8ef', { side: 2 });
  S2.forEach(s => { for (let i = 0; i < 5; i++) { const x = s * (30.5 + i * 1.9) - .5, z = front + 1.6; rod(props, M.gold, [x, 0, z], [x, 4.8, z], .035); cyl(props, M.gold, .22, .28, .1, x, .05, z); lathe(props, M.gold, [[0, .22], [.07, .08], [0, 0]], x, 4.8, z, 8); const g = new THREE.PlaneGeometry(1.5, 1, 8, 1), p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(p.getX(k) * 6) * .09); add(props, g, i % 2 ? sky : thai, x + .77, 4.2, z); } solid(s * 34.3, front + 1.6, 8.6, .6, 2); });
  const plant = (x, y, z, s = 1) => { const g = group(props, x, y, z); g.scale.setScalar(s); lathe(g, M.cloth, [[0, 0], [.17, 0], [.26, .3], [.29, .36], [.25, .36], [.22, .32], [0, .32]], 0, 0, 0, 16); add(g, new THREE.TorusGeometry(.28, .018, 5, 18), M.gold, 0, .35, 0, Math.PI / 2); for (let i = 0; i < 13; i++) { const a = i * 2.4, h = group(g, 0, .32, 0, a); add(h, new THREE.PlaneGeometry(.5, .66), M.leaf, 0, .27 + (i % 3) * .09, .12 + (i % 3) * .08, .3 + (i % 3) * .28); } };
  S2.forEach(s => { [6.2, 9.6, 13].forEach((x, i) => { plant(s * x, 0, z1 + 1.5, 1.7 - (i % 2) * .25); solid(s * x, z1 + 1.5, .9, .9, 1.4); }); plant(s * 24.2, TOP, z1 - 1, 2); solid(s * 24.2, z1 - 1, .9, .9, 3); });
  const blooms = []; const bloom = (x, y, z, r, c, n = [rnd() - .5, .8, .9]) => blooms.push([x, y, z, r, c, n]);
  const FC = ['#ffffff', '#fff2b8', '#ffd23a', '#79bdf5', '#ffffff', '#ffb9cf'];
  for (let i = 0; i < 560; i++) { const x = (i / 560 * 2 - 1) * (sw - 9.2); bloom(x + rnd() * .1, .1 + rnd() * .34, z1 + .25 + rnd() * .5, .13 + rnd() * .1, FC[Math.floor(rnd() * 6)]); }
  const bouquet = (cx, y, cz, s) => { for (let i = 0; i < 90; i++) { const a = rnd() * 7, u = rnd(), r = Math.sqrt(1 - u * u) * s; bloom(cx + Math.cos(a) * r, y + u * s * 1.15, cz + Math.sin(a) * r, s * (.15 + rnd() * .09), FC[Math.floor(rnd() * 6)], [Math.cos(a) * r, u * s + .1 * s, Math.sin(a) * r]); } };
  S2.forEach(s => { [[11.6, 1.05], [14.6, .85]].forEach(([x, r]) => { lathe(props, M.gold, [[0, 0], [.4, 0], [.3, .1], [.12, .3], [.14, .5], [.42, .8], [.5, .95], [0, .95]], s * x, TOP + .35, -29.8, 20); bouquet(s * x, TOP + 1.2, -29.8, r); solid(s * x, -29.8, 1, 1, 4); }); });

  // ตัวอักษร SINSAI ใหญ่
  { const z = z1 + 3.4, W = 1.35, HH = 2.1, t = .33, L = { S: [[0, 0, 1, 0], [1, 0, 1, .5], [1, .5, 0, .5], [0, .5, 0, 1], [0, 1, 1, 1]], I: [[.5, 0, .5, 1]], N: [[0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 1]], A: [[0, 0, .5, 1], [.5, 1, 1, 0], [.2, .36, .8, .36]] };
    let x = -5.1; for (const ch of 'SINSAI') { const w = ch === 'I' ? .4 : W; L[ch].forEach(([a, b, c, d]) => { const f = v => x + (ch === 'I' ? w / 2 : v * w), x0 = f(a), x1 = f(c), y0 = .22 + b * HH, y1 = .22 + d * HH, len = Math.hypot(x1 - x0, y1 - y0); box(props, M.letter, len + t, t, .42, (x0 + x1) / 2, (y0 + y1) / 2, z, 0, 0, Math.atan2(y1 - y0, x1 - x0)); const n = Math.round(len / .2); for (let i = 0; i <= n; i++) add(props, new THREE.SphereGeometry(.052, 7, 5), M.spark, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, z + .22); }); x += w + .62; } solid(0, z, 10.8, .6, 2.4); }

  // ───────── ซุ้มโค้ง + ถ้วยรางวัล ─────────
  const archSide = basic({ map: X.arch(false), alphaTest: .5 }), archMid = basic({ map: X.arch(true), alphaTest: .5 });
  const archPanel = (p, w, h, x, z, ry, mid) => { const g = group(p, x, 0, z, ry); add(g, new THREE.PlaneGeometry(w, h), mid ? archMid : archSide, 0, h / 2, 0); box(g, M.dark, w * .7, .06, .5, 0, .03, -.28); S2.forEach(k => rod(g, M.alu, [k * w * .3, .05, -.5], [k * w * .3, h * .6, -.04])); };
  const trophy = (p, x, y, z, s, big) => {
    const g = group(p, x, y, z); g.scale.setScalar(s);
    [[.3, .12, .06], [.25, .2, .22], [.2, .16, .4]].forEach(([r, h, y]) => cyl(g, M.lacquer, r * .96, r, h, 0, y, 0, 0, Math.PI / 8, 0, 8)); box(g, M.gold, .2, .1, .01, 0, .22, .236);
    lathe(g, M.steel, [[0, 0], [.13, 0], [.13, .02], [.07, .05], [.028, .11], [.045, .15], [.026, .19], [.05, .23], [.13, .29], [.185, .38], [.2, .47], [.195, .52], [.215, .535], [.2, .55], [.17, .575], [.1, .635], [.04, .665], [.03, .69], [.045, .715], [.02, .745], [.012, .79], [0, .82]], 0, .48, 0, 30);
    S2.forEach(d => { const c = new THREE.CatmullRomCurve3([V(d * .13, .79, 0), V(d * .24, .81, 0), V(d * .31, .92, 0), V(d * .27, 1.03, 0), V(d * .19, .99, 0)]); add(g, new THREE.TubeGeometry(c, 14, .013, 6), M.steel); const a = d < 0 ? M.yellow : M.green, b = big ? M.yellow : d < 0 ? M.green : M.yellow;
      ribbon(g, M.yellow, [[d * .28, 1, .02], [d * .37, 1.1, .04], [d * .4, .99, .04], [d * .29, .98, .03]], .05); ribbon(g, a, [[d * .29, .98, .03], [d * .37, .8, .06], [d * .32, .55, .05], [d * .4, .22, .1]], .045); ribbon(g, b, [[d * .28, .98, .03], [d * .3, .74, .09], [d * .37, .45, .08], [d * .3, .12, .2]], .04); });
    ribbon(g, M.yellow, [[-.28, 1, .02], [-.12, .82, .2], [.12, .82, .2], [.28, 1, .02]], .05);
    [[0, .81, .22], ...(big ? [[-.13, .86, .19], [.13, .78, .2]] : [])].forEach(([x, y, z]) => { for (let i = 0; i < 5; i++) { const a = i * Math.PI * .4, o = add(g, new THREE.SphereGeometry(.06, 6, 5), M.petal, x + Math.cos(a) * .065, y + Math.sin(a) * .065, z); o.scale.z = .4; } add(g, new THREE.SphereGeometry(.035, 6, 5), M.yellow, x, y, z + .03); });
  };
  S2.forEach(s => {
    const zone = group(props, s * 31.5, 0, 3, -s * 1.02); archPanel(zone, 5, 7.4, 0, 0, 0, true); archPanel(zone, 4.4, 6.3, -4.5, .35, .12); archPanel(zone, 4.4, 6.3, 4.5, .35, -.12);
    zone.updateMatrixWorld(true); const W = (x, y, z) => zone.localToWorld(V(x, y, z)), cover = (x0, x1, z, r, top) => { for (let x = x0; x <= x1; x += .5) { const q = W(x, 0, z); solid(q.x, q.z, r, r, top); } };
    cover(-6.6, 6.6, 0, .7, 6);
    if (s > 0) { // แท่นขั้นบันไดสีขาวขอบทอง
      box(zone, M.cloth, 11.4, .3, 1.7, 0, .15, 2.4); box(zone, M.stripG, 11.4, .03, .03, 0, .29, 3.26); box(zone, M.cloth, 2.6, .65, 1.5, 0, .325, 2.3); box(zone, M.stripG, 2.6, .03, .03, 0, .63, 3.06);
      trophy(zone, 0, .65, 2.35, 2.1, true); S2.forEach(k => { for (let i = 0; i < 5; i++) if (k > 0 || i < 4) trophy(zone, k * (1.85 + i * .84), .3, 2.45, 1.12); }); cover(-5.6, 5.6, 2.4, 1.5, 2);
    } else { const q = [[-4.6, .9], [-2.4, .75], [2.4, .75], [4.6, .9]]; q.forEach(([x, r]) => { const w = W(x, 0, 1.6); lathe(props, M.gold, [[0, 0], [.36, 0], [.12, .3], [.42, .8], [0, .85]], w.x, 0, w.z, 18); bouquet(w.x, .7, w.z, r); solid(w.x, w.z, .9, .9, 2); }); }
  });

  // ───────── พรมทางเดิน โซฟา โต๊ะกรรมการ เก้าอี้ ─────────
  { const g = new THREE.PlaneGeometry(3.4, 70), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setY(i, u.getY(i) * 20); add(props, g, M.runner, 0, .012, 26, -Math.PI / 2); }
  const sofa = (x, z) => { const g = group(props, x, 0, z); [-.72, 0, .72].forEach(k => { box(g, M.leather, .7, .22, .76, k, .43, 0); box(g, M.leather, .7, .54, .17, k, .76, .38, .12); }); S2.forEach(q => { const k = q * 1.14; rod(g, M.chrome, [k, .02, -.38], [k, .68, -.38], .024); rod(g, M.chrome, [k, .02, .44], [k, .68, .44], .024); rod(g, M.chrome, [k, .02, -.38], [k, .02, .44], .024); box(g, M.leather, .08, .07, .84, k, .71, .02); }); rod(g, M.chrome, [-1.14, .28, -.32], [1.14, .28, -.32], .02); solid(x, z, 2.4, .95, 1); };
  S2.forEach(s => { for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) sofa(s * (3.6 + i * 2.7), 16 + r * 2.6); });
  const table = (x, z, w) => { box(props, M.cloth, w, .05, .9, x, .78, z); swag(w, x, .39, z - .46, Math.PI, .78, Math.round(w)); swag(w, x, .39, z + .46, 0, .78, Math.round(w)); S2.forEach(s => swag(.92, x + s * w / 2, .39, z, s * Math.PI / 2, .78, 1)); solid(x, z, w, .9, 1); };
  S2.forEach(s => { table(s * 9.5, 8.5, 8); for (let i = 0; i < 5; i++) { const x = s * 9.5 + (i - 2) * 1.5; bouquet(x + .5, .82, 8.4, .16); box(props, M.cloth, .24, .01, .32, x, .81, 8.55); } });
  const chair = new THREE.Group(); box(chair, M.blue, .46, .05, .44, 0, .46, 0); box(chair, M.cloth, .46, .5, .05, 0, .74, .22, .1); box(chair, M.blue, .47, .13, .07, 0, .7, .22, .1); box(chair, M.yellow, .12, .16, .02, 0, .7, .27, .1); S2.forEach(x => S2.forEach(z => box(chair, M.chrome, .025, .46, .025, x * .2, .23, z * .19)));
  const seats = []; for (let r = 0; r < 16; r++) for (let i = 0; i < 38; i++) { const k = i - 18.5, s = Math.sign(k); if (Math.abs(k) > 9 && Math.abs(k) < 10) continue; seats.push([k * .72 + s * 1.7, 23.5 + r * 1.5]); }
  const tmp = new THREE.Scene(), mtx = new THREE.Matrix4(); bake(chair, tmp, true);
  tmp.children.forEach(c => { const im = new THREE.InstancedMesh(c.geometry, c.material, seats.length); seats.forEach(([x, z], i) => im.setMatrixAt(i, mtx.makeTranslation(x, 0, z))); im.receiveShadow = im.castShadow = true; scene.add(im); });
  S2.forEach(s => { for (let r = 0; r < 16; r++) { solid(s * 4.9, 23.55 + r * 1.5, 6.3, .5, .95); solid(s * 11.75, 23.55 + r * 1.5, 6.6, .5, .95); } });
  table(-26, 52, 7); box(props, M.black, 3, .16, .8, -26.6, .94, 52, .12); for (let i = 0; i < 20; i++) box(props, M.alu, .03, .02, .45, -27.8 + i * .125, 1.03, 52, .12);
  const ban = (x, z, ry, t, s) => { const g = group(props, x, 0, z, ry); add(g, new THREE.PlaneGeometry(11, 3.44), basic({ map: X.banner(t, s) }), 0, 8, .02); [6.2, 9.8].forEach(y => box(g, M.gold, 11.3, .12, .1, 0, y, 0)); };
  ban(-38.8, 30, Math.PI / 2, 'ศิลปวัฒนธรรมอีสาน', 'งามล้ำค่า สืบสานรักษาต่อยอด'); ban(38.8, 30, -Math.PI / 2, 'มรดกถิ่นอีสาน', 'นครราชสีมา');

  // ───────── ธุงใยแมงมุมห้อยเพดาน ─────────
  const TC = [['#ffd42e', '#e8415f', '#ffffff', '#2b8be8'], ['#ff7ab0', '#ffffff', '#7a3cc0', '#ffd42e'], ['#36b37e', '#ffd42e', '#ffffff', '#1f6fd0'], ['#ffffff', '#ff9a2e', '#d62f4b', '#ffd42e']].map(c => lam('#ffffff', { map: X.tung(c), alphaTest: .5, side: 2, emissive: '#26221c' }));
  const line = lam('#e8dcc0'); const tungs = [];
  const tung = (x, y, z, n, s, i) => { const g = new THREE.Group(); g.position.set(x, y, z); rod(g, line, [0, -n * s * 1.05, 0], [0, 6, 0], .014, 4); for (let k = 0; k < n; k++) add(g, new THREE.PlaneGeometry(s * (1 - k * .07), s * (1 - k * .07)), TC[(i + k) % 4], 0, -k * s * .98, 0, 0, k % 2 ? .5 : -.2); add(g, new THREE.ConeGeometry(s * .1, s * .5, 8), TC[i % 4], 0, -n * s * .97, 0); tungs.push(g); };
  S2.forEach(s => { for (let j = 0; j < 7; j++) { tung(s * 21.5, 17 - (j % 2) * 1.6, -5 + j * 9, 6, 1.55, j + (s > 0 ? 2 : 0)); tung(s * 34.5, 17.5 + (j % 2) * 1.2, -1 + j * 9, 5, 1.3, j + 1); } });
  tungs.forEach((g, i) => { g.rotation.y = i * .7; props.add(g); });

  bake(hall, scene, false); bake(props, scene, true);
  { // ดอกไม้มีกลีบซ้อนสองชั้น + เกสรเหลือง
    const pos = [], P = (n, r, w, h, off) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + off, c = Math.cos(a), s = Math.sin(a), q = (u, v, y) => [c * u - s * v, y, s * u + c * v]; const o = [0, 0, 0], l = q(r * .62, -w, h * .6), t = q(r, 0, h), k = q(r * .62, w, h * .6), m = q(r * .6, 0, h * .25); pos.push(...o, ...m, ...l, ...l, ...m, ...t, ...t, ...m, ...k, ...k, ...m, ...o); } };
    P(6, 1, .42, .28, 0); P(5, .66, .3, .5, .4);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const core = new THREE.IcosahedronGeometry(.2, 0); core.translate(0, .22, 0);
    const o = new THREE.Object3D(), c = new THREE.Color(), up = V(0, 1, 0), petals = new THREE.InstancedMesh(g, lam('#ffffff', { side: 2, emissive: '#2a2622' }), blooms.length), cores = new THREE.InstancedMesh(core, lam('#ffc21a', { emissive: '#4a3000' }), blooms.length), spin = new THREE.Quaternion();
    blooms.forEach(([x, y, z, r, k, n], i) => { o.position.set(x, y, z); o.scale.setScalar(r); o.quaternion.setFromUnitVectors(up, V(...n).normalize()).multiply(spin.setFromAxisAngle(up, rnd() * 6)); o.updateMatrix(); petals.setMatrixAt(i, o.matrix); cores.setMatrixAt(i, o.matrix); petals.setColorAt(i, c.set(k)); });
    scene.add(petals, cores); }

  // ───────── แสง ─────────
  const hemi = new THREE.HemisphereLight('#fffdf8', '#857c74', 1), sun = new THREE.DirectionalLight('#fff0da', 1);
  sun.position.set(12, 40, 24); sun.target.position.set(0, 0, -2); scene.add(hemi, sun, sun.target); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 42, bottom: -42, near: 1, far: 100 }); sun.shadow.mapSize.set(3072, 3072); sun.shadow.bias = -.0006; sun.shadow.normalBias = .06; sun.shadow.radius = 3;
  const washes = [-13, 0, 13].map(x => { const s = new THREE.SpotLight('#fff', 0, 50, .62, .8, 1.1); s.position.set(x, 18, -8); s.target.position.set(x * .7, TOP, -27); scene.add(s, s.target); return s; });
  const glowT = X.glow(), pts = (arr, size, map, color) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); const m = new THREE.PointsMaterial({ map, size, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); scene.add(new THREE.Points(g, m)); return m; };
  const bulbGlow = pts(bulbs, 1.25, glowT, '#ffdfa6'), starGlow = pts(stars, 6.5, X.star(), '#ffe6bd'), headGlow = pts(beamsAt.flatMap(b => b.p), 2.6, glowT, '#ffffff');
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(LED.w * 1.9, LED.h * 2.6), new THREE.MeshBasicMaterial({ map: glowT, color: '#2f86ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); halo.position.set(0, cy, LED.z + 1.2); scene.add(halo);
  const LEN = 21, cone = new THREE.CylinderGeometry(.13, 1.7, LEN, 22, 1, true); cone.translate(0, -LEN / 2, 0);
  const beams = beamsAt.map(({ p, kind }, i) => {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color('#ffe9c4') }, a: { value: 0 } },
      vertexShader: `varying float y;varying vec3 n,v;void main(){y=-position.y/${LEN}.;vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;}`,
      fragmentShader: 'precision mediump float;uniform vec3 c;uniform float a;varying float y;varying vec3 n,v;void main(){float e=abs(dot(normalize(n),normalize(v)));gl_FragColor=vec4(c*a*pow(1.-y,1.5)*e*e*e,1.);}' });
    const b = new THREE.Mesh(cone, m); b.position.set(...p); b.frustumCulled = false; b.renderOrder = 5; scene.add(b); return { b, m, i, kind };
  });
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), beams.length); pools.frustumCulled = false; pools.renderOrder = 4; scene.add(pools);
  return { hemi, sun, washes, bulbGlow, starGlow, headGlow, halo, beams, pools, bright: [ledAnim, roof, archSide, archMid, sideM], roofBack: back2, bulb: M.bulb, glowT, stripG: M.stripG };
}
